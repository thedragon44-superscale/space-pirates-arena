package spacePiratesArena

import (
	crand "crypto/rand"
	"encoding/binary"
	"log"
	"math"
	"math/rand"
	"net/http"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"space-pirates-arena-server/internal/auth"
	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/diagnostics"
	"space-pirates-arena-server/internal/game/spacePiratesArena/practice"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// --- THREAD-SAFE ROOM REGISTRY ---

var (
	roomsMu     sync.Mutex
	activeRooms = make(map[string]*ArenaRoom)
)

const (
	// Auto-reap abandoned rooms that remain at 0 connected clients (e.g. REST room-create without WS join).
	idleEmptyRoomMaxTicks uint64 = 120 * TickRateHz
	// Tighter grace window for REST-created PvP rooms whose host never connects over WebSocket.
	pvpHostJoinGraceTicks uint64 = 15 * TickRateHz
	// Reconnect grace window for solo PvE rooms when the host's WS drops transiently (Wi-Fi/tunnel hiccup).
	pveHostReconnectGraceTicks uint64 = 15 * TickRateHz
)

func init() {
	diagnostics.RegisterRoomMetricsProvider(SnapshotRoomMetrics)
}

func phaseLabel(p SpacePiratesArena.MatchPhase) string {
	switch p {
	case SpacePiratesArena.MatchPhaseLobby:
		return "lobby"
	case SpacePiratesArena.MatchPhaseCountdown:
		return "countdown"
	case SpacePiratesArena.MatchPhaseActive:
		return "active"
	case SpacePiratesArena.MatchPhaseFinished:
		return "finished"
	default:
		return "unknown"
	}
}

// SnapshotRoomMetrics returns live tick, simulation, encoding, payload, and drop stats for all active rooms.
func SnapshotRoomMetrics() []diagnostics.RoomMetricsSnapshot {
	roomsMu.Lock()
	rooms := make([]*ArenaRoom, 0, len(activeRooms))
	for _, r := range activeRooms {
		rooms = append(rooms, r)
	}
	roomsMu.Unlock()

	now := time.Now()
	out := make([]diagnostics.RoomMetricsSnapshot, 0, len(rooms))
	for _, r := range rooms {
		r.mu.Lock()
		p := &r.perf
		effHz := p.effectiveTickHz
		bcHz := p.broadcastHz
		avgTickMs := p.avgTickMs
		p95TickMs := p.p95TickMs
		maxTickMs := p.maxTickMs
		avgSimMs := p.avgSimMs
		maxSimMs := p.maxSimMs
		avgEncMs := p.avgEncodeMs
		maxEncMs := p.maxEncodeMs

		// Before the first 2s window completes, compute live figures from the current window.
		if effHz == 0 && p.windowTicks > 0 && !p.windowStart.IsZero() {
			elapsed := now.Sub(p.windowStart).Seconds()
			if elapsed > 0.05 {
				effHz = float64(p.windowTicks) / elapsed
				bcHz = float64(p.windowBroadcasts) / elapsed
			}
			avgTickMs = float64(p.tickTotalNs) / float64(p.windowTicks) / 1e6
			p95TickMs = p.computeP95TickMsLocked()
			maxTickMs = float64(p.tickMaxNs) / 1e6
			avgSimMs = float64(p.simTotalNs) / float64(p.windowTicks) / 1e6
			maxSimMs = float64(p.simMaxNs) / 1e6
			if p.encodeCount > 0 {
				avgEncMs = float64(p.encodeTotalNs) / float64(p.encodeCount) / 1e6
				maxEncMs = float64(p.encodeMaxNs) / 1e6
			}
		}

		wsQueueDepth := 0
		for c := range r.clients {
			wsQueueDepth += c.queuedCount()
		}
		var wsAvgWriteMs float64
		if wc := r.wsWriteCount.Load(); wc > 0 {
			wsAvgWriteMs = float64(r.wsWriteTotalNs.Load()) / float64(wc) / 1e6
		}
		wsMaxWriteMs := float64(r.wsWriteMaxNs.Load()) / 1e6

		snap := diagnostics.RoomMetricsSnapshot{
			RoomID:           r.roomID,
			MatchMode:        r.matchMode,
			Phase:            phaseLabel(r.phase),
			Clients:          len(r.clients),
			Units:            len(r.units),
			Projectiles:      len(r.projectiles),
			Tick:             r.tick,
			ConfiguredTickHz: TickRateHz,
			EffectiveTickHz:  math.Round(effHz*10) / 10,
			AvgTickMs:        math.Round(avgTickMs*100) / 100,
			P95TickMs:        math.Round(p95TickMs*100) / 100,
			MaxTickMs:        math.Round(maxTickMs*100) / 100,
			AvgSimMs:         math.Round(avgSimMs*100) / 100,
			MaxSimMs:         math.Round(maxSimMs*100) / 100,
			AvgEncodeMs:      math.Round(avgEncMs*100) / 100,
			MaxEncodeMs:      math.Round(maxEncMs*100) / 100,
			TickOverruns:     p.tickOverruns,
			LastPayloadBytes: p.lastPayloadBytes,
			MaxPayloadBytes:  p.maxPayloadBytes,
			BroadcastHz:      math.Round(bcHz*10) / 10,
			DroppedFrames:    r.droppedFrames.Load(),
			WSQueueDepth:     wsQueueDepth,
			WSAvgWriteMs:     math.Round(wsAvgWriteMs*100) / 100,
			WSMaxWriteMs:     math.Round(wsMaxWriteMs*100) / 100,
			WSWriteErrors:    r.wsWriteErrors.Load(),
		}
		r.mu.Unlock()
		out = append(out, snap)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].RoomID < out[j].RoomID })
	return out
}

func sanitizeRoomID(raw string) string {
	raw = strings.TrimSpace(strings.ToLower(raw))
	var sb strings.Builder
	for _, ch := range raw {
		if (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '-' || ch == '_' {
			sb.WriteRune(ch)
		}
		if sb.Len() >= 40 {
			break
		}
	}
	return sb.String()
}

// BuildPracticeConfigSnapshot clones SPACache and optionally overlays an author's active sandbox drafts.
// Must ALWAYS be called outside room locks (runs DB queries when sandboxAuthorID > 0).
func BuildPracticeConfigSnapshot(sandboxAuthorID int) (models.SPAConfigSnapshot, string) {
	cfg := db.SnapshotSPAConfig()
	cfg.Ruleset.Tuning = models.NormalizeSPATuningConfig(cfg.Ruleset.Tuning)
	if sandboxAuthorID <= 0 {
		return cfg, ""
	}
	bundle, err := db.LoadPracticeSandboxBundle(sandboxAuthorID)
	if err != nil || bundle == nil {
		return cfg, ""
	}
	db.ApplyPracticeSandboxBundle(&cfg, bundle)
	cfg.Ruleset.Tuning = models.NormalizeSPATuningConfig(cfg.Ruleset.Tuning)
	return cfg, bundle.AuthorUsername
}

// CreateRoomForHost spawns and registers a new ArenaRoom owned by hostPlayerID.
// When hostPlayerID > 0, the host cannot be transferred and disconnecting closes the room.
func CreateRoomForHost(roomID, matchMode string, hostPlayerID int, hostUsername string) *ArenaRoom {
	return CreateRoomForHostWithSandbox(roomID, matchMode, hostPlayerID, hostUsername, 0)
}

// CreateRoomForHostWithSandbox spawns and registers an ArenaRoom, applying a room-local
// sandbox draft overlay ONLY when matchMode == ModePractice and sandboxAuthorID > 0.
func CreateRoomForHostWithSandbox(roomID, matchMode string, hostPlayerID int, hostUsername string, sandboxAuthorID int) *ArenaRoom {
	roomsMu.Lock()
	if room, ok := activeRooms[roomID]; ok && !room.stopped {
		roomsMu.Unlock()
		return room
	}
	roomsMu.Unlock()

	// Hard invariant: non-Practice rooms NEVER receive sandbox overlays.
	if matchMode != ModePractice {
		sandboxAuthorID = 0
	}

	// Construct room and hydrate initial map world outside roomsMu so PostgreSQL reads never block other rooms.
	var (
		cfgSnap        models.SPAConfigSnapshot
		sandboxAuthorU string
	)
	if sandboxAuthorID > 0 {
		cfgSnap, sandboxAuthorU = BuildPracticeConfigSnapshot(sandboxAuthorID)
	} else {
		cfgSnap = db.SnapshotSPAConfig()
	}
	room := NewArenaRoom(roomID, matchMode, cfgSnap)
	room.hostPlayerID = hostPlayerID
	room.hostUsername = strings.TrimSpace(hostUsername)
	if sandboxAuthorID > 0 {
		room.sandboxAuthorID = sandboxAuthorID
		room.sandboxAuthorUsername = sandboxAuthorU
	}

	roomsMu.Lock()
	if existing, ok := activeRooms[roomID]; ok && !existing.stopped {
		roomsMu.Unlock()
		return existing
	}
	activeRooms[roomID] = room
	roomsMu.Unlock()

	go room.Run()
	if sandboxAuthorID > 0 {
		log.Printf("⚔️ Spawned Practice Sandbox room %q (host=%d, sandboxAuthor=%d @%s)", roomID, hostPlayerID, sandboxAuthorID, sandboxAuthorU)
	} else {
		log.Printf("⚔️ Spawned Space Pirate's Arena room %q (%s, host=%d)", roomID, matchMode, hostPlayerID)
	}
	return room
}

// SandboxAuthorInfo returns the room's active sandbox author ID and username (0, "" for Live Baseline).
func (r *ArenaRoom) SandboxAuthorInfo() (int, string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.sandboxAuthorID, r.sandboxAuthorUsername
}

// GetRoom returns the live ArenaRoom for roomID, or nil if it does not exist.
func GetRoom(roomID string) *ArenaRoom {
	roomsMu.Lock()
	defer roomsMu.Unlock()
	return activeRooms[roomID]
}

// IsPlayerInRoomWithMap reports whether authenticated playerID is currently connected to a live
// (non-stopped) ArenaRoom identified by roomID whose active map is mapID.
func IsPlayerInRoomWithMap(playerID int, roomID string, mapID int) bool {
	if playerID <= 0 || mapID <= 0 {
		return false
	}
	r := GetRoom(sanitizeRoomID(roomID))
	if r == nil {
		return false
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.stopped || r.mapID != mapID {
		return false
	}
	for c := range r.clients {
		if c.authPlayerID == playerID {
			return true
		}
	}
	return false
}

// GetOrCreateRoom returns the live ArenaRoom for roomID, spawning and starting it on first access.
func GetOrCreateRoom(roomID, matchMode string) *ArenaRoom {
	return CreateRoomForHost(roomID, matchMode, 0, "")
}

// CloseRoomByHost tears down roomID if playerID is its authoritative host.
func CloseRoomByHost(roomID string, playerID int) bool {
	roomID = sanitizeRoomID(roomID)
	if roomID == "" || playerID <= 0 {
		return false
	}
	roomsMu.Lock()
	r, ok := activeRooms[roomID]
	if !ok || r == nil {
		roomsMu.Unlock()
		return false
	}
	r.mu.Lock()
	allowed := r.hostPlayerID == playerID ||
		(r.hostPlayerID == 0 && r.hostSeat >= 0 && r.seats[r.hostSeat].PlayerID == playerID)
	if !allowed {
		r.mu.Unlock()
		roomsMu.Unlock()
		return false
	}
	evicted, didStop := r.closeRoomLocked()
	r.mu.Unlock()
	roomsMu.Unlock()

	for _, c := range evicted {
		c.closeWithReason(WSCloseCodeRoomClosed, "room_closed_by_host")
	}
	if didStop {
		r.Stop()
		log.Printf("🧹 Arena[%s] room closed via API (host=%d, evicted %d)", roomID, playerID, len(evicted))
	}
	return didStop
}

// PlayerPresence describes a currently connected authenticated player's live Arena room activity.
type PlayerPresence struct {
	RoomID string
	Phase  string
}

// SnapshotOnlinePlayers returns a map of playerID -> live room presence across all active Arena rooms.
func SnapshotOnlinePlayers() map[int]PlayerPresence {
	roomsMu.Lock()
	rooms := make([]*ArenaRoom, 0, len(activeRooms))
	for _, r := range activeRooms {
		rooms = append(rooms, r)
	}
	roomsMu.Unlock()

	out := make(map[int]PlayerPresence)
	for _, r := range rooms {
		r.mu.Lock()
		phase := phaseLabel(r.phase)
		for c := range r.clients {
			if c.authPlayerID > 0 {
				out[c.authPlayerID] = PlayerPresence{RoomID: r.roomID, Phase: phase}
			}
		}
		r.mu.Unlock()
	}
	return out
}

// ListOpenPvPRooms returns joinable PvP lobby rooms for the Arena room browser.
func ListOpenPvPRooms() []models.SPARoomSummary {
	roomsMu.Lock()
	rooms := make([]*ArenaRoom, 0, len(activeRooms))
	for _, r := range activeRooms {
		rooms = append(rooms, r)
	}
	roomsMu.Unlock()

	out := make([]models.SPARoomSummary, 0, len(rooms))
	for _, r := range rooms {
		r.mu.Lock()
		if r.stopped || r.matchMode != "pvp" || r.phase != SpacePiratesArena.MatchPhaseLobby || !r.roomOpen || (r.hostPlayerID > 0 && r.hostClient == nil) {
			r.mu.Unlock()
			continue
		}
		sum := models.SPARoomSummary{
			RoomID:       r.roomID,
			MatchMode:    r.matchMode,
			Phase:        "lobby",
			MapID:        r.mapID,
			HostUsername: r.hostUsername,
		}
		seatMask := r.world.AvailableSeatMask()
		for i := 0; i < MaxSeats; i++ {
			s := &r.seats[i]
			switch {
			case s.Occupied && s.Kind == SpacePiratesArena.SeatKindHuman:
				sum.HumanCount++
				if int8(i) == r.hostSeat && s.Username != "" {
					sum.HostUsername = s.Username
				}
			case s.Occupied && s.Kind == SpacePiratesArena.SeatKindAI:
				sum.AICount++
			case seatMask[i] && !s.Occupied && s.Kind == SpacePiratesArena.SeatKindHuman:
				sum.OpenSlots++
			}
		}
		r.mu.Unlock()
		if sum.OpenSlots > 0 {
			out = append(out, sum)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].RoomID < out[j].RoomID })
	return out
}

// HandleArenaWS upgrades /ws/arena/space-pirates?roomId=...&mode=pve|pvp&token=...
// Requires a valid auth session token and an already-created live room (never implicitly creates rooms).
func HandleArenaWS(w http.ResponseWriter, req *http.Request) {
	roomID := sanitizeRoomID(req.URL.Query().Get("roomId"))
	if roomID == "" {
		http.Error(w, "missing roomId", http.StatusBadRequest)
		return
	}
	if !db.IsSPACacheLoaded() {
		http.Error(w, "Space Pirate's Arena config not loaded (run migration 014)", http.StatusServiceUnavailable)
		return
	}
	claims, vErr := auth.VerifyToken(auth.ExtractToken(req))
	if vErr != nil || claims == nil || claims.PlayerID <= 0 {
		log.Printf("⚠️ Arena[%s] WS token rejected for %s: %v", roomID, req.RemoteAddr, vErr)
		http.Error(w, "Unauthorized: valid session token required", http.StatusUnauthorized)
		return
	}
	if db.Conn != nil {
		if _, activeErr := db.VerifyActiveSession(claims.PlayerID, claims.TokenVersion); activeErr != nil {
			http.Error(w, "Unauthorized: session inactive or revoked", http.StatusForbidden)
			return
		}
	}
	room := GetRoom(roomID)
	if room == nil {
		http.Error(w, "Room not found or already closed", http.StatusNotFound)
		return
	}
	room.mu.Lock()
	stopped := room.stopped
	isNonHost := room.hostPlayerID > 0 && claims.PlayerID != room.hostPlayerID
	practiceGuestFull := room.matchMode == ModePractice && isNonHost &&
		room.seats[practiceGuestSeat].Occupied &&
		room.seats[practiceGuestSeat].Kind == SpacePiratesArena.SeatKindHuman &&
		room.seats[practiceGuestSeat].PlayerID != claims.PlayerID &&
		room.seatConn[practiceGuestSeat] != nil
	privateDenied := (room.matchMode == "pve" &&
		(isNonHost || (room.campaignPlayerID > 0 && claims.PlayerID != room.campaignPlayerID))) ||
		(room.matchMode == ModePractice &&
			((isNonHost && (!room.roomOpen || room.hostClient == nil)) ||
				(room.campaignPlayerID > 0 && claims.PlayerID != room.campaignPlayerID)))
	waitingForHost := room.matchMode == "pvp" && room.hostPlayerID > 0 && room.hostClient == nil && claims.PlayerID != room.hostPlayerID
	lockedOut := (room.matchMode == "pvp" && !room.roomOpen && claims.PlayerID != room.hostPlayerID) || practiceGuestFull
	room.mu.Unlock()
	if stopped {
		http.Error(w, "Room not found or already closed", http.StatusNotFound)
		return
	}
	if privateDenied {
		http.Error(w, "Forbidden: private room belongs to another player", http.StatusForbidden)
		return
	}
	if waitingForHost {
		http.Error(w, "Room is waiting for its host", http.StatusForbidden)
		return
	}
	if lockedOut {
		http.Error(w, "Room is closed to new players", http.StatusForbidden)
		return
	}
	room.HandleWSWithAuth(w, req, claims.PlayerID, claims.Username)
}

// --- ROOM ---

type roomPerfStats struct {
	windowStart      time.Time
	windowTicks      uint64
	windowBroadcasts uint64
	tickTotalNs      int64
	tickMaxNs        int64
	tickSamples      [128]int64
	tickScratch      [128]int64
	tickSampleLen    int
	tickSampleIdx    int
	simTotalNs       int64
	simMaxNs         int64
	encodeTotalNs    int64
	encodeMaxNs      int64
	encodeCount      uint64
	lastPayloadBytes int
	maxPayloadBytes  int

	effectiveTickHz float64
	broadcastHz     float64
	avgTickMs       float64
	p95TickMs       float64
	maxTickMs       float64
	avgSimMs        float64
	maxSimMs        float64
	avgEncodeMs     float64
	maxEncodeMs     float64
	tickOverruns    uint64
}

func (p *roomPerfStats) computeP95TickMsLocked() float64 {
	n := p.tickSampleLen
	if n == 0 {
		return 0
	}
	copy(p.tickScratch[:n], p.tickSamples[:n])
	for i := 1; i < n; i++ {
		key := p.tickScratch[i]
		j := i - 1
		for j >= 0 && p.tickScratch[j] > key {
			p.tickScratch[j+1] = p.tickScratch[j]
			j--
		}
		p.tickScratch[j+1] = key
	}
	idx := int(math.Ceil(0.95*float64(n))) - 1
	if idx < 0 {
		idx = 0
	}
	if idx >= n {
		idx = n - 1
	}
	return float64(p.tickScratch[idx]) / 1e6
}

func (p *roomPerfStats) recordTickLocked(now time.Time, tickNs, simNs, encodeNs int64, broadcasted bool, payloadBytes int) {
	if p.windowStart.IsZero() {
		p.windowStart = now
	}
	p.windowTicks++
	p.tickTotalNs += tickNs
	p.tickSamples[p.tickSampleIdx] = tickNs
	p.tickSampleIdx = (p.tickSampleIdx + 1) % len(p.tickSamples)
	if p.tickSampleLen < len(p.tickSamples) {
		p.tickSampleLen++
	}
	if tickNs > p.tickMaxNs {
		p.tickMaxNs = tickNs
	}
	if tickNs > 16_667_000 { // > 16.67ms 60Hz tick budget
		p.tickOverruns++
	}
	p.simTotalNs += simNs
	if simNs > p.simMaxNs {
		p.simMaxNs = simNs
	}
	if broadcasted {
		p.windowBroadcasts++
		p.encodeCount++
		p.encodeTotalNs += encodeNs
		if encodeNs > p.encodeMaxNs {
			p.encodeMaxNs = encodeNs
		}
		p.lastPayloadBytes = payloadBytes
		if payloadBytes > p.maxPayloadBytes {
			p.maxPayloadBytes = payloadBytes
		}
	}

	elapsed := now.Sub(p.windowStart).Seconds()
	if elapsed >= 2.0 {
		p.effectiveTickHz = float64(p.windowTicks) / elapsed
		p.broadcastHz = float64(p.windowBroadcasts) / elapsed
		if p.windowTicks > 0 {
			p.avgTickMs = float64(p.tickTotalNs) / float64(p.windowTicks) / 1e6
			p.p95TickMs = p.computeP95TickMsLocked()
			p.maxTickMs = float64(p.tickMaxNs) / 1e6
			p.avgSimMs = float64(p.simTotalNs) / float64(p.windowTicks) / 1e6
			p.maxSimMs = float64(p.simMaxNs) / 1e6
		}
		if p.encodeCount > 0 {
			p.avgEncodeMs = float64(p.encodeTotalNs) / float64(p.encodeCount) / 1e6
			p.maxEncodeMs = float64(p.encodeMaxNs) / 1e6
		} else {
			p.avgEncodeMs = 0
			p.maxEncodeMs = 0
		}
		p.windowStart = now
		p.windowTicks = 0
		p.windowBroadcasts = 0
		p.tickTotalNs = 0
		p.tickMaxNs = 0
		p.tickSampleLen = 0
		p.tickSampleIdx = 0
		p.simTotalNs = 0
		p.simMaxNs = 0
		p.encodeTotalNs = 0
		p.encodeMaxNs = 0
		p.encodeCount = 0
	}
}

// ArenaRoom is the authoritative 60Hz game server for one Space Pirate's Arena match.
type ArenaRoom struct {
	roomID       string
	matchMode    string
	skirmishMode SpacePiratesArena.SkirmishMode
	gameModeKey  string
	mapID        int
	bgmTrack     string
	config       models.SPAConfigSnapshot

	mu                sync.Mutex
	tick              uint64
	world             *WorldState
	codec             *Codec
	clients           map[*arenaClient]bool
	seats             [MaxSeats]Seat
	seatConn          [MaxSeats]*arenaClient
	hostSeat          int8
	hostPlayerID      int
	hostUsername      string
	hostClient        *arenaClient
	hostEverConnected bool
	roomOpen          bool

	phase                 SpacePiratesArena.MatchPhase
	countdownTicks        int
	matchStartTick        uint64
	finalElapsedTicks     uint64
	winnerSeat            int8
	winnerTeamID          uint8
	winReason             SpacePiratesArena.WinReason
	roundNumber           uint16
	mapChangedInFinished  bool
	readyTimerEndTick     uint64
	lastReadyCountdownSec uint16

	units               map[string]*Unit
	projectiles         []*Projectile
	activeBeams         []ActiveBeam
	fxEvents            []CombatFxEvent
	events              []ArenaEvent
	commsEvents         []CommsEvent
	sepScratch           []*Unit
	sepRadiiScratch      []float64
	sepInvMassScratch    []float64
	sepMovedScratch      []bool
	unitsBySeatScratch   [MaxSeats][]*Unit
	aiScratch            *aiTickScratch
	rng                  *rand.Rand
	skillEmittersScratch []*Unit
	envPresentScratch    map[uint32]bool
	stateDirty           bool
	staticVersion       uint64
	unitTypeTable       []string
	unitTypeIndex       map[string]uint16
	ticksSinceBroadcast int
	broadcastEnvIDs     map[uint32]bool
	nextUnitSeq         uint64
	nextProjSeq         uint64
	nextEventID         uint64
	nextCommsID         uint64

	// Campaign Mission & Dual-Mode Narrative Engine state
	campaignMission       *models.CampaignMission
	campaignMissionID     int
	campaignPlayerID      int
	campaignAllowedUnits  map[string]bool
	campaignCustomLoadout *models.SPAPlayerLoadout
	campaignResult        *models.CompleteMissionResult
	barkArbiter           *BarkArbiter
	first5WDeployed       bool
	flagshipCritSent      [MaxSeats]bool
	timerMilestoneIdx     int

	// Practice Mode isolated controller (nil for PvE / PvP / Campaign rooms)
	practiceCtrl          *practice.Controller
	sandboxAuthorID       int
	sandboxAuthorUsername string

	stopCh         chan struct{}
	stopped        bool
	stopOnce       sync.Once
	emptyTicks     uint64
	perf           roomPerfStats
	droppedFrames  atomic.Uint64
	wsWriteCount   atomic.Uint64
	wsWriteTotalNs atomic.Int64
	wsWriteMaxNs   atomic.Int64
	wsWriteErrors  atomic.Uint64
}

// NewArenaRoom constructs an ArenaRoom with an immutable config snapshot (never re-queries PostgreSQL during ticks).
func NewArenaRoom(roomID, matchMode string, cfg models.SPAConfigSnapshot) *ArenaRoom {
	cfg.Ruleset.Tuning = models.NormalizeSPATuningConfig(cfg.Ruleset.Tuning)
	rs := cfg.Ruleset
	var world *WorldState
	initialMapID := 0
	if rs.DefaultArenaMapID > 0 {
		initialMapID = rs.DefaultArenaMapID
		world = NewWorldStateForArenaMap(initialMapID, rs.ArenaWidth, rs.ArenaHeight, cfg.Resources)
	} else {
		world = NewWorldState(rs.ArenaWidth, rs.ArenaHeight, rs.TargetClusterCount, cfg.Resources)
	}
	var arbiter *BarkArbiter
	if db.IsCampaignCacheLoaded() {
		campSnap := db.SnapshotCampaignAdmin()
		loreSnap := db.SnapshotLoreAI(false)
		arbiter = NewBarkArbiterWithFleetCommanders(campSnap.Barks, campSnap.Characters, loreSnap.Commanders, cfg.PilotCatalog, loreSnap.Nations)
	}
	initialModeKey := "base_defense"
	initialSkirmish := SpacePiratesArena.SkirmishModeBaseDefense
	if len(cfg.GameModes) > 0 {
		firstMode := cfg.GameModes[0]
		initialModeKey = firstMode.ModeKey
		if !firstMode.Rules.SpawnBase {
			initialSkirmish = SpacePiratesArena.SkirmishModeFlagshipBattle
		}
	}
	r := &ArenaRoom{
		roomID:               roomID,
		matchMode:            matchMode,
		skirmishMode:         initialSkirmish,
		gameModeKey:          initialModeKey,
		mapID:                initialMapID,
		bgmTrack:             models.NormalizeSPABgmTrack(rs.BGMTrack, "none"),
		config:               cfg,
		world:                world,
		codec:                NewCodec(),
		clients:              make(map[*arenaClient]bool),
		hostSeat:             -1,
		roomOpen:             true,
		phase:                SpacePiratesArena.MatchPhaseLobby,
		winnerSeat:           -1,
		units:                make(map[string]*Unit, 128),
		projectiles:          make([]*Projectile, 0, MaxBroadcastProjectiles),
		activeBeams:          make([]ActiveBeam, 0, MaxBroadcastBeams),
		fxEvents:             make([]CombatFxEvent, 0, MaxBroadcastFxEvents),
		aiScratch:            newAITickScratch(),
		rng:                  newRoomPRNG(roomID),
		skillEmittersScratch: make([]*Unit, 0, 16),
		envPresentScratch:    make(map[uint32]bool, 24),
		staticVersion:        1,
		broadcastEnvIDs:      make(map[uint32]bool, 24),
		barkArbiter:          arbiter,
		stopCh:               make(chan struct{}),
	}
	if matchMode == ModePractice {
		r.practiceCtrl = practice.NewController()
	}
	r.rebuildUnitTypeTableLocked()
	r.resetSeatsLocked()
	r.enforceMapSeatMaskLocked()
	return r
}

func newRoomPRNG(roomID string) *rand.Rand {
	var seed int64
	var b [8]byte
	if _, err := crand.Read(b[:]); err == nil {
		seed = int64(binary.LittleEndian.Uint64(b[:]))
	} else {
		seed = time.Now().UnixNano()
		for i := 0; i < len(roomID); i++ {
			seed = seed*31 + int64(roomID[i])
		}
	}
	return rand.New(rand.NewSource(seed))
}

func (r *ArenaRoom) rngIntnLocked(n int) int {
	if n <= 1 {
		return 0
	}
	if r.rng == nil {
		r.rng = rand.New(rand.NewSource(int64(r.tick+1)*6364136223846793005 + 1))
	}
	return r.rng.Intn(n)
}

func (r *ArenaRoom) Run() {
	ticker := time.NewTicker(time.Second / TickRateHz)
	defer ticker.Stop()
	for {
		select {
		case <-r.stopCh:
			return
		case <-ticker.C:
			r.stepTick()
		}
	}
}

func (r *ArenaRoom) Stop() {
	r.stopOnce.Do(func() { close(r.stopCh) })
}

// closeRoomLocked marks the room stopped, removes it from activeRooms, and returns all connected
// clients to evict. Caller MUST hold roomsMu followed by r.mu.
func (r *ArenaRoom) closeRoomLocked() ([]*arenaClient, bool) {
	if r.stopped {
		return nil, false
	}
	r.stopped = true
	r.roomOpen = false
	r.hostClient = nil
	if activeRooms[r.roomID] == r {
		delete(activeRooms, r.roomID)
	}
	evicted := make([]*arenaClient, 0, len(r.clients))
	for c := range r.clients {
		evicted = append(evicted, c)
	}
	r.clients = make(map[*arenaClient]bool)
	return evicted, true
}

// closeRoom enforces canonical lock order (roomsMu -> r.mu), removes the room, evicts all clients
// with the specified WebSocket close code/reason, and stops the 60Hz tick goroutine.
func (r *ArenaRoom) closeRoom(reason string, closeCode int) {
	roomsMu.Lock()
	r.mu.Lock()
	evicted, didStop := r.closeRoomLocked()
	r.mu.Unlock()
	roomsMu.Unlock()

	for _, c := range evicted {
		c.closeWithReason(closeCode, reason)
	}
	if didStop {
		r.Stop()
		log.Printf("🧹 Arena[%s] room closed (%s, evicted %d)", r.roomID, reason, len(evicted))
	}
}

func (r *ArenaRoom) maxEmptyTicksLocked() uint64 {
	if (r.matchMode == "pve" || r.matchMode == ModePractice) && r.hostPlayerID > 0 && r.hostEverConnected {
		return pveHostReconnectGraceTicks
	}
	if r.matchMode == "pvp" && r.hostPlayerID > 0 && !r.hostEverConnected {
		return pvpHostJoinGraceTicks
	}
	return idleEmptyRoomMaxTicks
}

// reapIfStillEmpty enforces canonical lock order (roomsMu -> r.mu) to safely evict an abandoned 0-client room.
func (r *ArenaRoom) reapIfStillEmpty() {
	roomsMu.Lock()
	r.mu.Lock()
	maxEmpty := r.maxEmptyTicksLocked()
	shouldStop := len(r.clients) == 0 && !r.stopped && r.emptyTicks >= maxEmpty
	if shouldStop {
		_, shouldStop = r.closeRoomLocked()
	}
	r.mu.Unlock()
	roomsMu.Unlock()

	if shouldStop {
		r.Stop()
		log.Printf("🧹 Arena[%s] idle room auto-reaped (0 clients for %ds)", r.roomID, maxEmpty/TickRateHz)
	}
}

// --- 60Hz TICK ---

func (r *ArenaRoom) stepTick() {
	tickStart := time.Now()
	r.mu.Lock()
	r.tick++

	prevPhase := r.phase
	simStart := time.Now()
	detached := r.world.Step()

	switch r.phase {
	case SpacePiratesArena.MatchPhaseLobby:
		if r.readyTimerEndTick > 0 {
			if r.countHumansLocked() < 2 {
				r.readyTimerEndTick = 0
				r.lastReadyCountdownSec = 0
				r.markStaticDirtyLocked()
			} else if r.tick >= r.readyTimerEndTick || r.allHumansReadyLocked() {
				// On expiry, unready players launch with their last explicitly saved loadout
				// (already held in r.seats[i].Loadout; unsaved lobby edits never reach the room).
				r.readyTimerEndTick = 0
				r.lastReadyCountdownSec = 0
				r.startMatchLocked()
				r.markStaticDirtyLocked()
			} else if curSec := r.readyCountdownSecLocked(); curSec != r.lastReadyCountdownSec {
				r.lastReadyCountdownSec = curSec
				r.markStaticDirtyLocked()
			}
		}
	case SpacePiratesArena.MatchPhaseCountdown:
		r.countdownTicks--
		if r.countdownTicks <= 0 {
			r.phase = SpacePiratesArena.MatchPhaseActive
			r.matchStartTick = r.tick
		}
	case SpacePiratesArena.MatchPhaseActive:
		r.stepActiveLocked(detached)
	}

	if r.phase != prevPhase {
		r.markStaticDirtyLocked()
	}

	r.pruneEventsLocked()
	simDurNs := time.Since(simStart).Nanoseconds()

	// Skip FlatBuffers encoding completely when no clients are connected.
	// Decouple authoritative 60Hz simulation from configurable network broadcast rate (default 20Hz Active/Countdown, 10Hz Lobby/Finished).
	// Reset ticksSinceBroadcast on immediate stateDirty flushes (DeploySquad, SetFlagshipNav, etc.) to prevent back-to-back double-frame spikes.
	clientCount := len(r.clients)
	if clientCount == 0 {
		r.stateDirty = false
		r.ticksSinceBroadcast = 0
		r.fxEvents = r.fxEvents[:0]
		r.emptyTicks++
		shouldReap := !r.stopped && r.emptyTicks >= r.maxEmptyTicksLocked()
		now := time.Now()
		r.perf.recordTickLocked(now, now.Sub(tickStart).Nanoseconds(), simDurNs, 0, false, 0)
		r.mu.Unlock()
		if shouldReap {
			r.reapIfStillEmpty()
		}
		return
	}
	r.emptyTicks = 0

	r.ticksSinceBroadcast++
	hasUnsynced := false
	for c := range r.clients {
		if c.syncedStaticVer != r.staticVersion {
			hasUnsynced = true
			break
		}
	}

	shouldBroadcast := r.stateDirty || hasUnsynced
	if !shouldBroadcast {
		if r.phase == SpacePiratesArena.MatchPhaseActive || r.phase == SpacePiratesArena.MatchPhaseCountdown {
			shouldBroadcast = r.ticksSinceBroadcast >= r.activeBroadcastDividerLocked()
		} else {
			shouldBroadcast = r.ticksSinceBroadcast >= 6
		}
	}
	if !shouldBroadcast {
		now := time.Now()
		r.perf.recordTickLocked(now, now.Sub(tickStart).Nanoseconds(), simDurNs, 0, false, 0)
		r.mu.Unlock()
		return
	}
	r.stateDirty = false
	r.ticksSinceBroadcast = 0

	var fullTargets []*arenaClient
	var deltaTargets []*arenaClient
	for c := range r.clients {
		if c.syncedStaticVer != r.staticVersion {
			fullTargets = append(fullTargets, c)
		} else {
			deltaTargets = append(deltaTargets, c)
		}
	}

	encStart := time.Now()
	var deltaPayload []byte
	var fullPayload []byte
	hasEnvMutation := false

	if len(deltaTargets) > 0 {
		newEnvObjs, removedEnvIDs := r.diffEnvObjectsLocked()
		hasEnvMutation = len(newEnvObjs) > 0 || len(removedEnvIDs) > 0
		deltaPayload = r.encodeDeltaLocked(newEnvObjs, removedEnvIDs)
	}
	if len(fullTargets) > 0 {
		fullPayload = r.encodeLocked()
		r.syncEnvIDsForFullLocked()
		for _, c := range fullTargets {
			c.syncedStaticVer = r.staticVersion
		}
	}
	// Drain transient combat FX events once broadcast for this frame.
	r.fxEvents = r.fxEvents[:0]
	encDurNs := time.Since(encStart).Nanoseconds()

	reportedBytes := len(deltaPayload)
	if reportedBytes == 0 {
		reportedBytes = len(fullPayload)
	}
	broadcastTick := r.tick
	now := time.Now()
	r.perf.recordTickLocked(now, now.Sub(tickStart).Nanoseconds(), simDurNs, encDurNs, true, reportedBytes)
	r.mu.Unlock()

	var resyncClients []*arenaClient
	for _, c := range fullTargets {
		if dropped, _ := c.enqueue(fullPayload, broadcastTick, true, false); dropped {
			r.droppedFrames.Add(1)
		}
	}
	for _, c := range deltaTargets {
		dropped, needsResync := c.enqueue(deltaPayload, broadcastTick, false, hasEnvMutation)
		if dropped {
			r.droppedFrames.Add(1)
		}
		if needsResync {
			resyncClients = append(resyncClients, c)
		}
	}
	if len(resyncClients) > 0 {
		r.mu.Lock()
		for _, c := range resyncClients {
			if r.clients[c] {
				c.syncedStaticVer = 0
			}
		}
		r.mu.Unlock()
	}
}

// NewRoomCode generates a short random PvP room code (e.g. "pvp-7k3q").
func NewRoomCode(prefix string) string {
	const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
	var buf [8]byte
	_, _ = crand.Read(buf[:])
	n := binary.LittleEndian.Uint64(buf[:])
	code := make([]byte, 4)
	for i := range code {
		code[i] = alphabet[n%uint64(len(alphabet))]
		n /= uint64(len(alphabet))
	}
	return prefix + "-" + string(code)
}
