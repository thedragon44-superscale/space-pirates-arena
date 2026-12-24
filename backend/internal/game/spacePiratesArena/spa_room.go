package spacePiratesArena

import (
	crand "crypto/rand"
	"encoding/binary"
	"fmt"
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
	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"

	"github.com/gorilla/websocket"
)

var arenaUpgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 16384,
	CheckOrigin:     func(r *http.Request) bool { return true },
}

// --- THREAD-SAFE ROOM REGISTRY ---

var (
	roomsMu     sync.Mutex
	activeRooms = make(map[string]*ArenaRoom)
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

// CreateRoomForHost spawns and registers a new ArenaRoom owned by hostPlayerID.
// When hostPlayerID > 0, the host cannot be transferred and disconnecting closes the room.
func CreateRoomForHost(roomID, matchMode string, hostPlayerID int, hostUsername string) *ArenaRoom {
	roomsMu.Lock()
	defer roomsMu.Unlock()
	if room, ok := activeRooms[roomID]; ok && !room.stopped {
		return room
	}
	room := NewArenaRoom(roomID, matchMode, db.SnapshotSPAConfig())
	room.hostPlayerID = hostPlayerID
	room.hostUsername = strings.TrimSpace(hostUsername)
	go room.Run()
	activeRooms[roomID] = room
	log.Printf("⚔️ Spawned Space Pirate's Arena room %q (%s, host=%d)", roomID, matchMode, hostPlayerID)
	return room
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
	if !db.SPACache.Loaded {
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
	privateDenied := room.matchMode == "pve" &&
		((room.hostPlayerID > 0 && claims.PlayerID != room.hostPlayerID) ||
			(room.campaignPlayerID > 0 && claims.PlayerID != room.campaignPlayerID))
	waitingForHost := room.matchMode == "pvp" && room.hostPlayerID > 0 && room.hostClient == nil && claims.PlayerID != room.hostPlayerID
	lockedOut := room.matchMode == "pvp" && !room.roomOpen && claims.PlayerID != room.hostPlayerID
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

// --- CLIENT ---

const (
	// Application-level flow control tiers for proxied TCP/Cloudflare Tunnel links:
	// - Healthy (lead <= max(36, rttTicks+24)): full room broadcast rate (e.g. 20-30Hz) without false step-downs on 100-250ms WAN RTT
	// - Active high-RTT / elevated lag (lastAckAt < 2s): soft ~13Hz pacing (75ms min spacing) driven by writePump's paceTimer
	//   so links stay smooth instead of stalling to 100ms or collapsing to 1Hz probes
	// - Stalled / backgrounded tab (lastAckAt >= 2s OR runaway lead > 180 ticks / 3s): 750ms probe gate until SyncAck resumes
	softStepDownLeadTicks  uint64 = 36
	softPacingInterval            = 75 * time.Millisecond
	maxUnackedLeadTicks    uint64 = 40
	maxAdaptiveLeadTicks   uint64 = 180
	ackLivenessTimeout            = 2 * time.Second
	congestedProbeInterval        = 750 * time.Millisecond

	// WebSocket transport liveness timers to evict half-open Wi-Fi / tunnel connections cleanly.
	wsWriteWait        = 5 * time.Second
	wsPongWait         = 35 * time.Second
	wsPingInterval     = 15 * time.Second
	wsInitialPingDelay = 1 * time.Second
	wsReadLimit        = 64 * 1024

	// Auto-reap abandoned rooms that remain at 0 connected clients (e.g. REST room-create without WS join).
	idleEmptyRoomMaxTicks uint64 = 120 * TickRateHz
	// Tighter grace window for REST-created PvP rooms whose host never connects over WebSocket.
	pvpHostJoinGraceTicks uint64 = 15 * TickRateHz
	// Reconnect grace window for solo PvE rooms when the host's WS drops transiently (Wi-Fi/tunnel hiccup).
	pveHostReconnectGraceTicks uint64 = 15 * TickRateHz

	// Application-level WebSocket close codes (4000-4999) so clients distinguish terminal closes from transient drops.
	WSCloseCodeRoomClosed      = 4001
	WSCloseCodeSessionReplaced = 4002
	WSCloseCodeRoomLocked      = 4003
)

type arenaClient struct {
	conn             *websocket.Conn
	room             *ArenaRoom
	authPlayerID     int
	authUsername     string
	mu               sync.Mutex
	pendingFull      []byte // Full Sync or critical env-mutation frame (never overwritten by routine Delta)
	pendingDelta     []byte // Latest routine Delta frame (O(1) drop-oldest coalescing)
	pendingDeltaTick uint64
	hasAcked         bool
	lastAckTick      uint64
	lastAckAt        time.Time
	lastDeltaSentAt  time.Time
	lastPingSentAt   time.Time
	smoothedRttTicks uint64
	notify           chan struct{}
	closed           bool
	closeCode        int
	closeReason      string
	syncedStaticVer  uint64 // Guarded by ArenaRoom.mu
}

// deltaMinIntervalLocked returns the minimum pacing interval required before sending
// a routine Delta at tick (0 = full room broadcast rate).
func (c *arenaClient) deltaMinIntervalLocked(tick uint64) time.Duration {
	if !c.hasAcked {
		return 0
	}
	softLead := softStepDownLeadTicks
	if rttSoft := c.smoothedRttTicks + 24; rttSoft > softLead {
		softLead = rttSoft
	}
	if softLead > maxAdaptiveLeadTicks-30 {
		softLead = maxAdaptiveLeadTicks - 30
	}
	if tick <= c.lastAckTick+softLead {
		return 0
	}

	hardLead := maxUnackedLeadTicks
	if rttHard := c.smoothedRttTicks + 30; rttHard > hardLead {
		hardLead = rttHard
	}
	if hardLead > maxAdaptiveLeadTicks {
		hardLead = maxAdaptiveLeadTicks
	}

	// Distinguish an active high-RTT client (still sending SyncAck) from a stalled/backgrounded tab.
	ackSilent := !c.lastAckAt.IsZero() && time.Since(c.lastAckAt) >= ackLivenessTimeout
	if (ackSilent && tick > c.lastAckTick+hardLead) || tick > c.lastAckTick+maxAdaptiveLeadTicks {
		return congestedProbeInterval
	}
	return softPacingInterval
}

func (c *arenaClient) recordPingSent(now time.Time) {
	c.mu.Lock()
	c.lastPingSentAt = now
	c.mu.Unlock()
}

func (c *arenaClient) recordPong(now time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.lastPingSentAt.IsZero() || now.Before(c.lastPingSentAt) {
		return
	}
	rttMs := now.Sub(c.lastPingSentAt).Milliseconds()
	if rttMs < 0 {
		rttMs = 0
	}
	sampleTicks := uint64((rttMs * TickRateHz) / 1000)
	if sampleTicks > maxAdaptiveLeadTicks {
		sampleTicks = maxAdaptiveLeadTicks
	}
	if c.smoothedRttTicks == 0 {
		c.smoothedRttTicks = sampleTicks
	} else {
		c.smoothedRttTicks = (c.smoothedRttTicks*3 + sampleTicks) / 4
	}
}

func (c *arenaClient) deltaWaitLocked(tick uint64) time.Duration {
	minInterval := c.deltaMinIntervalLocked(tick)
	if minInterval == 0 || c.lastDeltaSentAt.IsZero() {
		return 0
	}
	elapsed := time.Since(c.lastDeltaSentAt)
	if elapsed >= minInterval {
		return 0
	}
	return minInterval - elapsed
}

func (c *arenaClient) canSendDeltaNowLocked(tick uint64) bool {
	return c.deltaWaitLocked(tick) == 0
}

func (c *arenaClient) signalNotifyLocked() {
	if c.notify != nil && !c.closed {
		select {
		case c.notify <- struct{}{}:
		default:
		}
	}
}

// recordAck advances the client's acknowledged server tick (or flushes immediately when ackTick==0 on tab resume).
func (c *arenaClient) recordAck(ackTick uint64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return
	}
	if ackTick == 0 {
		// Explicit resume probe (e.g. browser tab returned to foreground): flush latest state immediately.
		c.lastDeltaSentAt = time.Time{}
		if c.pendingFull != nil || c.pendingDelta != nil {
			c.signalNotifyLocked()
		}
		return
	}
	c.hasAcked = true
	c.lastAckAt = time.Now()
	if ackTick > c.lastAckTick || (c.pendingDeltaTick > 0 && ackTick <= c.pendingDeltaTick && c.lastAckTick > c.pendingDeltaTick) {
		c.lastAckTick = ackTick
	}
	if c.pendingDelta != nil && c.canSendDeltaNowLocked(c.pendingDeltaTick) {
		c.signalNotifyLocked()
	}
}

// enqueue delivers payload to the client's non-blocking send slots.
// Full Sync frames supersede any stale queued frames and are never overwritten by routine Delta frames.
// If an env-mutation Delta arrives while a prior Full/env-mutation frame is still unsent, needsResync=true
// signals the room to send a fresh Full Sync on the next broadcast so the slow client never drifts.
func (c *arenaClient) enqueue(payload []byte, tick uint64, isFull bool, hasEnvMutation bool) (dropped bool, needsResync bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return false, false
	}
	if tick < c.lastAckTick {
		c.lastAckTick = 0
	}
	shouldNotify := true
	if isFull {
		if c.pendingFull != nil || c.pendingDelta != nil {
			dropped = true
		}
		c.pendingFull = payload
		c.pendingDelta = nil
		c.pendingDeltaTick = 0
	} else if hasEnvMutation {
		if c.pendingFull == nil {
			if c.pendingDelta != nil {
				dropped = true
			}
			c.pendingFull = payload
			c.pendingDelta = nil
			c.pendingDeltaTick = 0
		} else {
			dropped = true
			needsResync = true
		}
	} else {
		if c.pendingDelta != nil && c.deltaWaitLocked(c.pendingDeltaTick) == 0 {
			// Only count overwrites of unpaced frames as backpressure drops;
			// intentional pacing coalescing (e.g. soft pacing or backgrounded tab probe) is expected.
			dropped = true
		}
		c.pendingDelta = payload
		c.pendingDeltaTick = tick
	}
	if shouldNotify {
		c.signalNotifyLocked()
	}
	return dropped, needsResync
}

func (c *arenaClient) popNextPayloadWithWait() ([]byte, bool, time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.pendingFull != nil {
		p := c.pendingFull
		c.pendingFull = nil
		return p, true, 0
	}
	if c.pendingDelta != nil {
		if wait := c.deltaWaitLocked(c.pendingDeltaTick); wait > 0 {
			return nil, false, wait
		}
		p := c.pendingDelta
		c.pendingDelta = nil
		c.pendingDeltaTick = 0
		c.lastDeltaSentAt = time.Now()
		return p, true, 0
	}
	return nil, false, 0
}

func (c *arenaClient) popNextPayload() ([]byte, bool) {
	p, ok, _ := c.popNextPayloadWithWait()
	return p, ok
}

func (c *arenaClient) queuedCount() int {
	c.mu.Lock()
	n := 0
	if c.pendingFull != nil {
		n++
	}
	if c.pendingDelta != nil {
		n++
	}
	c.mu.Unlock()
	return n
}

func (c *arenaClient) closeSend() {
	c.closeWithReason(0, "")
}

func (c *arenaClient) closeWithReason(code int, reason string) {
	c.mu.Lock()
	if !c.closed {
		c.closed = true
		c.closeCode = code
		c.closeReason = reason
		if c.notify != nil {
			close(c.notify)
		}
	}
	c.mu.Unlock()
}

func (c *arenaClient) writePump() {
	pingTicker := time.NewTicker(wsPingInterval)
	initialPingTimer := time.NewTimer(wsInitialPingDelay)
	paceTimer := time.NewTimer(time.Hour)
	if !paceTimer.Stop() {
		select {
		case <-paceTimer.C:
		default:
		}
	}
	paceActive := false
	stopPaceTimer := func() {
		if !paceActive {
			return
		}
		if !paceTimer.Stop() {
			select {
			case <-paceTimer.C:
			default:
			}
		}
		paceActive = false
	}
	armPaceTimer := func(d time.Duration) {
		if d < time.Millisecond {
			d = time.Millisecond
		}
		stopPaceTimer()
		paceTimer.Reset(d)
		paceActive = true
	}
	defer func() {
		pingTicker.Stop()
		if !initialPingTimer.Stop() {
			select {
			case <-initialPingTimer.C:
			default:
			}
		}
		stopPaceTimer()
		if c.conn != nil {
			_ = c.conn.Close()
		}
	}()

	flushPending := func() bool {
		stopPaceTimer()
		for {
			payload, hasPayload, wait := c.popNextPayloadWithWait()
			if !hasPayload {
				if wait > 0 {
					armPaceTimer(wait)
				}
				return true
			}
			writeStart := time.Now()
			_ = c.conn.SetWriteDeadline(writeStart.Add(wsWriteWait))
			err := c.conn.WriteMessage(websocket.BinaryMessage, payload)
			if c.room != nil {
				durNs := time.Since(writeStart).Nanoseconds()
				c.room.wsWriteCount.Add(1)
				c.room.wsWriteTotalNs.Add(durNs)
				for {
					prev := c.room.wsWriteMaxNs.Load()
					if durNs <= prev || c.room.wsWriteMaxNs.CompareAndSwap(prev, durNs) {
						break
					}
				}
				if err != nil {
					c.room.wsWriteErrors.Add(1)
				}
			}
			if err != nil {
				return false
			}
		}
	}

	sendPing := func() bool {
		c.recordPingSent(time.Now())
		_ = c.conn.SetWriteDeadline(time.Now().Add(wsWriteWait))
		return c.conn.WriteMessage(websocket.PingMessage, nil) == nil
	}

	for {
		select {
		case _, ok := <-c.notify:
			if !ok {
				c.mu.Lock()
				code, reason := c.closeCode, c.closeReason
				c.mu.Unlock()
				if code > 0 && c.conn != nil {
					_ = c.conn.SetWriteDeadline(time.Now().Add(time.Second))
					_ = c.conn.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(code, reason))
				}
				return
			}
			if !flushPending() {
				return
			}
		case <-paceTimer.C:
			paceActive = false
			if !flushPending() {
				return
			}
		case <-initialPingTimer.C:
			if !sendPing() {
				return
			}
		case <-pingTicker.C:
			if !sendPing() {
				return
			}
		}
	}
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

	mu       sync.Mutex
	tick     uint64
	world    *WorldState
	codec    *Codec
	clients  map[*arenaClient]bool
	seats             [MaxSeats]Seat
	seatConn          [MaxSeats]*arenaClient
	hostSeat          int8
	hostPlayerID      int
	hostUsername      string
	hostClient        *arenaClient
	hostEverConnected bool
	roomOpen          bool

	phase                SpacePiratesArena.MatchPhase
	countdownTicks       int
	matchStartTick       uint64
	finalElapsedTicks    uint64
	winnerSeat           int8
	winReason            SpacePiratesArena.WinReason
	roundNumber           uint16
	mapChangedInFinished  bool
	readyTimerEndTick     uint64
	lastReadyCountdownSec uint16

	units              map[string]*Unit
	projectiles        []*Projectile
	events             []ArenaEvent
	commsEvents        []CommsEvent
	sepScratch         []*Unit
	sepRadiiScratch    []float64
	sepInvMassScratch  []float64
	sepMovedScratch    []bool
	unitsBySeatScratch [MaxSeats][]*Unit
	stateDirty          bool
	staticVersion       uint64
	unitTypeTable       []string
	unitTypeIndex       map[string]uint16
	ticksSinceBroadcast int
	broadcastEnvIDs     map[uint32]bool
	nextUnitSeq         uint64
	nextProjSeq        uint64
	nextEventID        uint64
	nextCommsID        uint64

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

	stopCh        chan struct{}
	stopped       bool
	stopOnce      sync.Once
	emptyTicks    uint64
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
	if db.CampaignCache.Loaded {
		campSnap := db.SnapshotCampaignAdmin()
		loreSnap := db.SnapshotLoreAI(false)
		arbiter = NewBarkArbiter(campSnap.Barks, campSnap.Characters, loreSnap.Commanders)
	}
	r := &ArenaRoom{
		roomID:          roomID,
		matchMode:       matchMode,
		gameModeKey:     "base_defense",
		mapID:           initialMapID,
		bgmTrack:        models.NormalizeSPABgmTrack(rs.BGMTrack, "none"),
		config:          cfg,
		world:           world,
		codec:           NewCodec(),
		clients:         make(map[*arenaClient]bool),
		hostSeat:        -1,
		roomOpen:        true,
		phase:           SpacePiratesArena.MatchPhaseLobby,
		winnerSeat:      -1,
		units:           make(map[string]*Unit, 128),
		staticVersion:   1,
		broadcastEnvIDs: make(map[uint32]bool, 24),
		barkArbiter:     arbiter,
		stopCh:          make(chan struct{}),
	}
	r.rebuildUnitTypeTableLocked()
	r.resetSeatsLocked()
	return r
}

func (r *ArenaRoom) rebuildUnitTypeTableLocked() {
	keys := make([]string, 0, len(r.config.Units)+2)
	seen := make(map[string]bool, len(r.config.Units)+2)
	for cls := range r.config.Units {
		if cls != "" && !seen[cls] {
			seen[cls] = true
			keys = append(keys, cls)
		}
	}
	sort.Strings(keys)
	r.unitTypeTable = keys
	r.unitTypeIndex = make(map[string]uint16, len(keys))
	for i, cls := range keys {
		r.unitTypeIndex[cls] = uint16(i)
	}
}

func (r *ArenaRoom) ensureUnitTypeIndexedLocked(unitClass string) {
	if unitClass == "" {
		return
	}
	if r.unitTypeIndex == nil {
		r.rebuildUnitTypeTableLocked()
	}
	if _, ok := r.unitTypeIndex[unitClass]; ok {
		return
	}
	r.unitTypeIndex[unitClass] = uint16(len(r.unitTypeTable))
	r.unitTypeTable = append(r.unitTypeTable, unitClass)
	r.markStaticDirtyLocked()
}

func (r *ArenaRoom) markStaticDirtyLocked() {
	r.staticVersion++
	r.stateDirty = true
	clear(r.broadcastEnvIDs)
}

func (r *ArenaRoom) activeBroadcastDividerLocked() int {
	hz := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning).BroadcastHz
	if hz <= 0 {
		hz = 30
	}
	div := int(math.Round(float64(TickRateHz) / float64(hz)))
	if div < 2 {
		div = 2
	} else if div > 6 {
		div = 6
	}
	return div
}

func (r *ArenaRoom) syncEnvIDsForFullLocked() {
	clear(r.broadcastEnvIDs)
	if r.world == nil || r.world.Env == nil {
		return
	}
	for _, obj := range r.world.Env.Objects {
		if obj != nil {
			r.broadcastEnvIDs[obj.ID] = true
		}
	}
}

func (r *ArenaRoom) diffEnvObjectsLocked() (newObjs []*envphysics.ActiveEnvObject, removedIDs []uint32) {
	if r.world == nil || r.world.Env == nil {
		if len(r.broadcastEnvIDs) > 0 {
			for id := range r.broadcastEnvIDs {
				removedIDs = append(removedIDs, id)
			}
			clear(r.broadcastEnvIDs)
		}
		return nil, removedIDs
	}
	present := make(map[uint32]bool, len(r.world.Env.Objects))
	for _, obj := range r.world.Env.Objects {
		if obj == nil {
			continue
		}
		present[obj.ID] = true
		if !r.broadcastEnvIDs[obj.ID] {
			newObjs = append(newObjs, obj)
			r.broadcastEnvIDs[obj.ID] = true
		}
	}
	for id := range r.broadcastEnvIDs {
		if !present[id] {
			removedIDs = append(removedIDs, id)
			delete(r.broadcastEnvIDs, id)
		}
	}
	return newObjs, removedIDs
}

func (r *ArenaRoom) resetSeatsLocked() {
	for i := 0; i < MaxSeats; i++ {
		r.seats[i] = Seat{SeatIndex: int8(i), Kind: SpacePiratesArena.SeatKindHuman}
	}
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
	if r.matchMode == "pve" && r.hostPlayerID > 0 && r.hostEverConnected {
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

// --- WEBSOCKET LIFECYCLE ---

func (r *ArenaRoom) HandleWS(w http.ResponseWriter, req *http.Request) {
	claims, vErr := auth.VerifyToken(auth.ExtractToken(req))
	if vErr != nil || claims == nil || claims.PlayerID <= 0 {
		http.Error(w, "Unauthorized: valid session token required", http.StatusUnauthorized)
		return
	}
	if db.Conn != nil {
		if _, activeErr := db.VerifyActiveSession(claims.PlayerID, claims.TokenVersion); activeErr != nil {
			http.Error(w, "Unauthorized: session inactive or revoked", http.StatusForbidden)
			return
		}
	}
	r.HandleWSWithAuth(w, req, claims.PlayerID, claims.Username)
}

func (r *ArenaRoom) HandleWSWithAuth(w http.ResponseWriter, req *http.Request, authPlayerID int, authUsername string) {
	conn, err := arenaUpgrader.Upgrade(w, req, nil)
	if err != nil {
		log.Printf("⚠️ Arena[%s] WS upgrade failed: %v", r.roomID, err)
		return
	}
	client := &arenaClient{
		conn:         conn,
		room:         r,
		authPlayerID: authPlayerID,
		authUsername: authUsername,
		notify:       make(chan struct{}, 1),
	}

	var replacedClients []*arenaClient
	r.mu.Lock()
	if r.stopped {
		r.mu.Unlock()
		_ = conn.SetWriteDeadline(time.Now().Add(time.Second))
		_ = conn.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(WSCloseCodeRoomClosed, "room_closed"))
		_ = conn.Close()
		return
	}
	if r.matchMode == "pve" &&
		((r.hostPlayerID > 0 && authPlayerID != r.hostPlayerID) ||
			(r.campaignPlayerID > 0 && authPlayerID != r.campaignPlayerID)) {
		r.mu.Unlock()
		_ = conn.SetWriteDeadline(time.Now().Add(time.Second))
		_ = conn.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(WSCloseCodeRoomLocked, "room_locked"))
		_ = conn.Close()
		return
	}
	if r.matchMode == "pvp" && authPlayerID != r.hostPlayerID && (!r.roomOpen || (r.hostPlayerID > 0 && r.hostClient == nil)) {
		reason := "room_locked"
		if r.roomOpen {
			reason = "waiting_for_host"
		}
		r.mu.Unlock()
		_ = conn.SetWriteDeadline(time.Now().Add(time.Second))
		_ = conn.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(WSCloseCodeRoomLocked, reason))
		_ = conn.Close()
		return
	}
	// Replace any existing live/half-open connection for the same authenticated player (host or guest)
	// so reconnects and second tabs seamlessly transfer seat ownership without ghost input blackholes
	// or delayed auto-forfeits when the stale socket eventually times out.
	if authPlayerID > 0 {
		for existing := range r.clients {
			if existing != client && existing.authPlayerID == authPlayerID {
				replacedClients = append(replacedClients, existing)
				delete(r.clients, existing)
				for i := 0; i < MaxSeats; i++ {
					if r.seatConn[i] == existing {
						r.seatConn[i] = client
					}
				}
				if r.hostClient == existing {
					r.hostClient = client
				}
			}
		}
		// Rebind any retained seat belonging to a reconnecting player within the grace window.
		for i := 0; i < MaxSeats; i++ {
			if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindHuman && r.seats[i].PlayerID == authPlayerID && r.seatConn[i] == nil {
				r.seatConn[i] = client
			}
		}
	}
	if r.hostPlayerID > 0 && authPlayerID == r.hostPlayerID {
		if r.hostClient != nil && r.hostClient != client {
			alreadyListed := false
			for _, rc := range replacedClients {
				if rc == r.hostClient {
					alreadyListed = true
					break
				}
			}
			if !alreadyListed {
				replacedClients = append(replacedClients, r.hostClient)
			}
			for i := 0; i < MaxSeats; i++ {
				if r.seatConn[i] == r.hostClient {
					r.seatConn[i] = client
				}
			}
		}
		r.hostClient = client
		r.hostEverConnected = true
		if r.hostUsername == "" && authUsername != "" {
			r.hostUsername = authUsername
		}
	}
	r.clients[client] = true
	r.emptyTicks = 0
	r.stateDirty = true
	r.mu.Unlock()
	for _, oldClient := range replacedClients {
		oldClient.closeWithReason(WSCloseCodeSessionReplaced, "replaced_by_new_session")
	}
	go client.writePump()

	defer func() {
		roomsMu.Lock()
		r.mu.Lock()
		if r.stopped || !r.clients[client] {
			r.mu.Unlock()
			roomsMu.Unlock()
			client.closeSend()
			return
		}
		delete(r.clients, client)
		isDisconnectingHost := r.hostPlayerID > 0 && r.hostClient == client
		retainPvEHostGrace := isDisconnectingHost && r.matchMode == "pve" && len(r.clients) == 0
		if retainPvEHostGrace {
			// Keep solo PvE room & host seat alive during transient WS drops; reapIfStillEmpty reclaims after grace.
			r.hostClient = nil
			for i := 0; i < MaxSeats; i++ {
				if r.seatConn[i] == client {
					r.seatConn[i] = nil
				}
			}
			r.emptyTicks = 0
		} else if seatIdx := r.findSeatByClientLocked(client); seatIdx >= 0 {
			r.vacateSeatLocked(seatIdx, "disconnect")
			if r.phase == SpacePiratesArena.MatchPhaseLobby {
				r.resetLobbyReadyLocked()
			}
			r.markStaticDirtyLocked()
		}
		var evicted []*arenaClient
		var shouldStop bool
		closeReason := "empty"
		if isDisconnectingHost && !retainPvEHostGrace {
			closeReason = "host_left"
			evicted, shouldStop = r.closeRoomLocked()
		} else if !retainPvEHostGrace {
			humans := 0
			for i := 0; i < MaxSeats; i++ {
				if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindHuman {
					humans++
				}
			}
			if len(r.clients) == 0 && humans == 0 {
				evicted, shouldStop = r.closeRoomLocked()
			}
		}
		r.mu.Unlock()
		roomsMu.Unlock()

		client.closeSend()
		for _, c := range evicted {
			if c != client {
				c.closeWithReason(WSCloseCodeRoomClosed, closeReason)
			}
		}
		if shouldStop {
			r.Stop()
			log.Printf("🧹 Arena[%s] room shut down (%s, evicted %d)", r.roomID, closeReason, len(evicted))
		}
	}()

	conn.SetReadLimit(wsReadLimit)
	_ = conn.SetReadDeadline(time.Now().Add(wsPongWait))
	conn.SetPongHandler(func(string) error {
		client.recordPong(time.Now())
		return conn.SetReadDeadline(time.Now().Add(wsPongWait))
	})

	for {
		msgType, payload, err := conn.ReadMessage()
		if err != nil {
			break
		}
		_ = conn.SetReadDeadline(time.Now().Add(wsPongWait))
		if msgType != websocket.BinaryMessage {
			continue
		}
		act, err := DecodeClientAction(payload)
		if err != nil {
			continue
		}
		r.handleAction(client, act)
	}
}

// handleAction runs on the client's read goroutine. Any PostgreSQL reads (loadouts) happen here,
// OUTSIDE the room lock, so the 60Hz tick loop never blocks on the database.
func (r *ArenaRoom) handleAction(client *arenaClient, act DecodedClientAction) {
	switch act.Action {
	case SpacePiratesArena.ClientActionTypeJoinSeat:
		if client.authPlayerID <= 0 {
			return
		}
		r.mu.Lock()
		cfgSnap := r.config
		r.mu.Unlock()
		loadout, _, _ := r.resolvePlayerLoadoutForConfig(client.authPlayerID, act.LoadoutSlot, cfgSnap)
		// Warm player's cosmetic entitlements & loadouts off-tick so 60Hz snapshots stay zero-SQL
		_, _ = db.WarmPlayerCosmeticsCache(client.authPlayerID)
		r.mu.Lock()
		if r.handleJoinSeatLocked(client, act.SeatIndex, act.LoadoutSlot, loadout) {
			if r.phase == SpacePiratesArena.MatchPhaseLobby {
				r.resetLobbyReadyLocked()
			}
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeLeaveSeat:
		r.mu.Lock()
		if idx := r.findSeatByClientLocked(client); idx >= 0 {
			r.vacateSeatLocked(idx, "leave_seat")
			if r.phase == SpacePiratesArena.MatchPhaseLobby {
				r.resetLobbyReadyLocked()
			}
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSelectLoadout:
		if client.authPlayerID <= 0 {
			return
		}
		r.mu.Lock()
		cfgSnap := r.config
		r.mu.Unlock()
		loadout, _, fetchFailed := r.resolvePlayerLoadoutForConfig(client.authPlayerID, act.LoadoutSlot, cfgSnap)
		r.mu.Lock()
		if idx := r.findSeatByClientLocked(client); idx >= 0 &&
			(r.phase == SpacePiratesArena.MatchPhaseLobby || r.phase == SpacePiratesArena.MatchPhaseFinished) {
			if !fetchFailed || len(r.seats[idx].Loadout.Squads) == 0 {
				prevSlot := r.seats[idx].LoadoutSlot
				r.applyLoadoutLocked(idx, act.LoadoutSlot, loadout)
				if r.phase == SpacePiratesArena.MatchPhaseLobby && (prevSlot != act.LoadoutSlot || !r.seatHasConfiguredFleetLocked(idx)) {
					r.seats[idx].IsReady = false
				}
			}
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeConfigureSeat:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby {
			myIdx := r.findSeatByClientLocked(client)
			isSelfHumanCharPick := myIdx >= 0 && myIdx == act.SeatIndex && act.SeatKind == SpacePiratesArena.SeatKindHuman
			if r.canControlRoomLocked(client) || isSelfHumanCharPick {
				r.handleConfigureSeatLocked(client, act)
				if !isSelfHumanCharPick {
					r.resetLobbyReadyLocked()
				}
				r.markStaticDirtyLocked()
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetMap:
		r.mu.Lock()
		canChange := r.canControlRoomLocked(client) &&
			(r.phase == SpacePiratesArena.MatchPhaseLobby || r.phase == SpacePiratesArena.MatchPhaseFinished)
		rs := r.config.Ruleset
		resCopy := r.config.Resources
		r.mu.Unlock()
		if !canChange {
			return
		}
		var newWorld *WorldState
		if act.MapID > 0 {
			if !db.CanPlayerAccessMap(client.authPlayerID, act.MapID) {
				return
			}
			newWorld = NewWorldStateForArenaMap(act.MapID, rs.ArenaWidth, rs.ArenaHeight, resCopy)
		} else {
			newWorld = NewWorldState(rs.ArenaWidth, rs.ArenaHeight, rs.TargetClusterCount, resCopy)
		}
		r.mu.Lock()
		if r.canControlRoomLocked(client) &&
			(r.phase == SpacePiratesArena.MatchPhaseLobby || r.phase == SpacePiratesArena.MatchPhaseFinished) {
			r.mapID = act.MapID
			r.world = newWorld
			r.enforceMapSeatMaskLocked()
			if r.phase == SpacePiratesArena.MatchPhaseLobby {
				r.resetLobbyReadyLocked()
			}
			if r.phase == SpacePiratesArena.MatchPhaseFinished {
				r.mapChangedInFinished = true
			}
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetSkirmishMode:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby && r.canControlRoomLocked(client) {
			if act.SkirmishMode == SpacePiratesArena.SkirmishModeBaseDefense ||
				act.SkirmishMode == SpacePiratesArena.SkirmishModeFlagshipBattle {
				if r.skirmishMode != act.SkirmishMode {
					r.skirmishMode = act.SkirmishMode
					if act.SkirmishMode == SpacePiratesArena.SkirmishModeFlagshipBattle {
						r.gameModeKey = "flagship_battle"
					} else {
						r.gameModeKey = "base_defense"
					}
					r.resetLobbyReadyLocked()
					r.markStaticDirtyLocked()
				}
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetGameMode:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby && r.canControlRoomLocked(client) {
			if m, ok := r.findGameModeLocked(act.GameModeKey); ok && m.IsEnabled {
				if r.gameModeKey != m.ModeKey {
					r.gameModeKey = m.ModeKey
					if m.Rules.SpawnBase {
						r.skirmishMode = SpacePiratesArena.SkirmishModeBaseDefense
					} else {
						r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
					}
					r.resetLobbyReadyLocked()
					r.markStaticDirtyLocked()
				}
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetBgmTrack:
		r.mu.Lock()
		if (r.phase == SpacePiratesArena.MatchPhaseLobby || r.phase == SpacePiratesArena.MatchPhaseFinished) &&
			r.canControlRoomLocked(client) {
			nextTrack := models.NormalizeSPABgmTrack(act.BGMTrack, "none")
			if nextTrack != r.bgmTrack {
				r.bgmTrack = nextTrack
				r.markStaticDirtyLocked()
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetReady:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby {
			if idx := r.findSeatByClientLocked(client); idx >= 0 && r.seats[idx].Occupied && r.seats[idx].Kind == SpacePiratesArena.SeatKindHuman {
				if act.Ready && !r.seatHasConfiguredFleetLocked(idx) {
					r.mu.Unlock()
					return
				}
				if r.seats[idx].IsReady != act.Ready {
					r.seats[idx].IsReady = act.Ready
					if r.readyTimerEndTick > 0 && r.allHumansReadyLocked() && r.allOccupiedSeatsHaveFleetLocked() {
						r.readyTimerEndTick = 0
						r.lastReadyCountdownSec = 0
						r.startMatchLocked()
					}
					r.markStaticDirtyLocked()
				}
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeStartReadyTimer:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby && r.canControlRoomLocked(client) && r.countHumansLocked() >= 2 && r.allOccupiedSeatsHaveFleetLocked() {
			if r.allHumansReadyLocked() {
				r.readyTimerEndTick = 0
				r.lastReadyCountdownSec = 0
				r.startMatchLocked()
			} else if r.readyTimerEndTick == 0 {
				tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
				sec := tuning.MultiplayerReadyTimerSec
				if sec < 5 {
					sec = 5
				}
				r.readyTimerEndTick = r.tick + uint64(sec)*TickRateHz
				r.lastReadyCountdownSec = uint16(sec)
			}
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeStartMatch:
		r.mu.Lock()
		if r.canControlRoomLocked(client) && r.allHumansReadyLocked() && r.allOccupiedSeatsHaveFleetLocked() {
			r.readyTimerEndTick = 0
			r.lastReadyCountdownSec = 0
			r.startMatchLocked()
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeResetMatch:
		r.mu.Lock()
		if r.canControlRoomLocked(client) && r.phase != SpacePiratesArena.MatchPhaseLobby {
			r.resetToLobbyLocked()
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeRematch:
		r.handleRematch(client)

	case SpacePiratesArena.ClientActionTypeDeployUnit:
		// Individual unit deployment is disabled — players and bots deploy strictly via configured squads (1..8).
		return

	case SpacePiratesArena.ClientActionTypeDeploySquad:
		r.mu.Lock()
		if idx := r.findSeatByClientLocked(client); idx >= 0 {
			if r.deploySquadLocked(idx, int(act.CompID)) {
				r.stateDirty = true
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeDeployBattalion:
		// Legacy battalion action disabled — Battalions I & II are deployed via their 8 squad slots (1..8).
		return

	case SpacePiratesArena.ClientActionTypeSetFlagshipNav:
		// Human flagships are piloted manually via SetFlagshipInput; AI stances come from commander nav configs.
		return

	case SpacePiratesArena.ClientActionTypeSetFlagshipInput:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseActive || r.phase == SpacePiratesArena.MatchPhaseCountdown {
			if idx := r.findSeatByClientLocked(client); idx >= 0 &&
				r.seats[idx].Kind == SpacePiratesArena.SeatKindHuman &&
				!r.seats[idx].Eliminated &&
				(r.seats[idx].FlagshipAlive || (r.phase == SpacePiratesArena.MatchPhaseCountdown && r.seats[idx].BaseAlive)) {
				s := &r.seats[idx]
				fwd := float64(act.MoveForward)
				strafe := float64(act.MoveStrafe)
				if !math.IsNaN(fwd) && !math.IsInf(fwd, 0) && !math.IsNaN(strafe) && !math.IsInf(strafe, 0) {
					fwd = clampFloat(fwd, -1.0, 1.0)
					strafe = clampFloat(strafe, -1.0, 1.0)
					if mag := math.Hypot(fwd, strafe); mag > 1.0 {
						fwd /= mag
						strafe /= mag
					}
					if r.phase == SpacePiratesArena.MatchPhaseActive {
						changed := math.Abs(s.ManualMoveForward-fwd) > 0.01 ||
							math.Abs(s.ManualMoveStrafe-strafe) > 0.01 ||
							s.ManualFire != act.ManualFire
						s.ManualMoveForward = fwd
						s.ManualMoveStrafe = strafe
						s.ManualFire = act.ManualFire
						if changed {
							r.stateDirty = true
						}
					} else {
						s.ManualMoveForward = 0
						s.ManualMoveStrafe = 0
						s.ManualFire = false
					}
					s.ManualLastInputTick = r.tick
				}
				if act.HasAim {
					ax := float64(act.AimX)
					ay := float64(act.AimY)
					if !math.IsNaN(ax) && !math.IsInf(ax, 0) && !math.IsNaN(ay) && !math.IsInf(ay, 0) {
						// Allow generous off-arena margin so aiming into letterboxed margins near edges
						// preserves the exact heading angle instead of distorting toward the wall.
						s.ManualAimX = clampFloat(ax, -r.world.ArenaWidth, r.world.ArenaWidth*2.0)
						s.ManualAimY = clampFloat(ay, -r.world.ArenaHeight, r.world.ArenaHeight*2.0)
						s.ManualHasAim = true
					}
				}
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSyncAck:
		client.recordAck(act.AckTick)

	case SpacePiratesArena.ClientActionTypeSetRoomOpen:
		r.mu.Lock()
		if r.matchMode == "pvp" && r.phase == SpacePiratesArena.MatchPhaseLobby && r.isHostLocked(client) {
			if r.roomOpen != act.RoomOpen {
				r.roomOpen = act.RoomOpen
				r.markStaticDirtyLocked()
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeCloseRoom:
		r.mu.Lock()
		allowed := r.isHostLocked(client)
		r.mu.Unlock()
		if allowed {
			r.closeRoom("room_closed_by_host", WSCloseCodeRoomClosed)
		}
	}
}

// resolvePlayerLoadoutForConfig loads a saved Arena Garage slot (1..5) and overlays the player's
// 40-slot spa_player_fleet_pilots roster (strictly outside the 60Hz tick loop).
// Unsaved slots return an empty loadout (no default fleet fallback).
// fetchFailed is true only when a PostgreSQL lookup returned an actual error (not when a slot is simply unsaved).
func (r *ArenaRoom) resolvePlayerLoadoutForConfig(playerID int, slot uint8, cfg models.SPAConfigSnapshot) (models.SPAPlayerLoadout, bool, bool) {
	_ = cfg
	loadout := models.SPAPlayerLoadout{SlotIndex: int(slot)}
	hasSaved := false
	fetchFailed := false
	if slot >= 1 && slot <= 5 {
		if l, err := db.GetPlayerSPALoadoutSlot(playerID, int(slot)); err == nil && l != nil && len(l.Squads) > 0 {
			loadout = *l
			hasSaved = true
		} else if err != nil {
			fetchFailed = true
			log.Printf("⚠️ Arena[%s] loadout fetch failed for player %d slot %d: %v", r.roomID, playerID, slot, err)
		}
	}
	// If the chosen Barracks loadout slot already carries per-loadout PilotIDs, respect them directly;
	// otherwise fall back to the player's legacy spa_player_fleet_pilots table (only for a saved slot, outside 60Hz tick).
	hasEmbeddedPilots := false
	for _, sq := range loadout.Squads {
		for _, pid := range sq.PilotIDs {
			if pid > 0 {
				hasEmbeddedPilots = true
				break
			}
		}
		if hasEmbeddedPilots {
			break
		}
	}
	if hasSaved && !hasEmbeddedPilots && playerID > 0 && db.Conn != nil {
		if fleetSlots, err := db.GetPlayerFleetPilots(playerID); err == nil && len(fleetSlots) > 0 {
			overlayPlayerFleetPilots(&loadout, fleetSlots)
		}
	}
	return loadout, hasSaved, fetchFailed
}

// resolvePlayerLoadoutWithSaved loads a saved Arena Garage slot (1..5) without any default fleet fallback.
func (r *ArenaRoom) resolvePlayerLoadoutWithSaved(playerID int, slot uint8) (models.SPAPlayerLoadout, bool) {
	loadout, hasSaved, _ := r.resolvePlayerLoadoutForConfig(playerID, slot, r.config)
	return loadout, hasSaved
}

// overlayPlayerFleetPilots projects spa_player_fleet_pilots (2 battalions x 4 squads x 5 ships)
// onto Loadout.Squads (IDs 1..8) so deploySquadLocked hydrates each ship's PilotBrainRuntime.
func overlayPlayerFleetPilots(loadout *models.SPAPlayerLoadout, slots []models.PlayerFleetPilotSlot) {
	bySquad := make(map[int][]models.PlayerFleetPilotSlot, 8)
	for _, s := range slots {
		sqID := int(s.BattalionIndex-1)*4 + int(s.SquadSlot)
		if sqID < 1 || sqID > 8 {
			continue
		}
		bySquad[sqID] = append(bySquad[sqID], s)
	}
	if len(bySquad) == 0 {
		return
	}

	existingByID := make(map[int]*models.SPASquadComp, len(loadout.Squads))
	for i := range loadout.Squads {
		existingByID[loadout.Squads[i].ID] = &loadout.Squads[i]
	}

	for sqID := 1; sqID <= 8; sqID++ {
		sqSlots, ok := bySquad[sqID]
		if !ok || len(sqSlots) == 0 {
			continue
		}
		var units [5]string
		var pilots [5]int
		maxIdx := -1
		for _, s := range sqSlots {
			if s.ShipIndex >= 0 && s.ShipIndex < 5 {
				units[s.ShipIndex] = s.UnitClass
				pilots[s.ShipIndex] = s.PilotID
				if int(s.ShipIndex) > maxIdx {
					maxIdx = int(s.ShipIndex)
				}
			}
		}
		compactUnits := make([]string, 0, maxIdx+1)
		compactPilots := make([]int, 0, maxIdx+1)
		for i := 0; i <= maxIdx; i++ {
			if units[i] != "" {
				compactUnits = append(compactUnits, units[i])
				compactPilots = append(compactPilots, pilots[i])
			}
		}
		if len(compactUnits) == 0 {
			continue
		}
		if sq, exists := existingByID[sqID]; exists {
			sq.Units = compactUnits
			sq.PilotIDs = compactPilots
		} else {
			loadout.Squads = append(loadout.Squads, models.SPASquadComp{
				ID:       sqID,
				Name:     fmt.Sprintf("Squad %d", sqID),
				Units:    compactUnits,
				PilotIDs: compactPilots,
			})
		}
	}
}

// resolvePlayerLoadout loads a saved Arena Garage slot (1..5) without any default fleet fallback.
func (r *ArenaRoom) resolvePlayerLoadout(playerID int, slot uint8) models.SPAPlayerLoadout {
	l, _ := r.resolvePlayerLoadoutWithSaved(playerID, slot)
	return l
}

func loadoutHasConfiguredFleet(l models.SPAPlayerLoadout) bool {
	for _, sq := range l.Squads {
		if len(sq.Units) > 0 {
			return true
		}
	}
	return false
}

func (r *ArenaRoom) seatHasConfiguredFleetLocked(seatIdx int8) bool {
	if seatIdx < 0 || seatIdx >= MaxSeats {
		return false
	}
	return loadoutHasConfiguredFleet(r.seats[seatIdx].Loadout)
}

func (r *ArenaRoom) allOccupiedSeatsHaveFleetLocked() bool {
	seatMask := r.world.AvailableSeatMask()
	for i := int8(0); i < MaxSeats; i++ {
		if r.seats[i].Occupied && seatMask[i] && !r.seatHasConfiguredFleetLocked(i) {
			return false
		}
	}
	return true
}

func (r *ArenaRoom) resetLobbyReadyLocked() {
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Kind == SpacePiratesArena.SeatKindHuman {
			r.seats[i].IsReady = false
		}
	}
	r.readyTimerEndTick = 0
	r.lastReadyCountdownSec = 0
}

func (r *ArenaRoom) countHumansLocked() int {
	n := 0
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindHuman {
			n++
		}
	}
	return n
}

func (r *ArenaRoom) allHumansReadyLocked() bool {
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindHuman && !r.seats[i].IsReady {
			return false
		}
	}
	return true
}

func (r *ArenaRoom) readyCountdownSecLocked() uint16 {
	if r.phase != SpacePiratesArena.MatchPhaseLobby || r.readyTimerEndTick == 0 || r.tick >= r.readyTimerEndTick {
		return 0
	}
	remTicks := r.readyTimerEndTick - r.tick
	sec := (remTicks + TickRateHz - 1) / TickRateHz
	if sec > 65535 {
		return 65535
	}
	return uint16(sec)
}

func (r *ArenaRoom) findGameModeLocked(modeKey string) (models.SPAGameMode, bool) {
	key := strings.TrimSpace(modeKey)
	if key == "" {
		return models.SPAGameMode{}, false
	}
	for _, m := range r.config.GameModes {
		if m.ModeKey == key {
			return m, true
		}
	}
	for _, m := range models.DefaultSPAGameModes() {
		if m.ModeKey == key {
			return m, true
		}
	}
	return models.SPAGameMode{}, false
}

// activeGameModeLocked resolves the room's active data-driven game mode (falling back to built-ins).
func (r *ArenaRoom) activeGameModeLocked() models.SPAGameMode {
	if r.gameModeKey != "" && r.gameModeKey != "base_defense" && r.gameModeKey != "flagship_battle" {
		if m, ok := r.findGameModeLocked(r.gameModeKey); ok {
			return m
		}
	}
	wantKey := "base_defense"
	if r.skirmishMode == SpacePiratesArena.SkirmishModeFlagshipBattle {
		wantKey = "flagship_battle"
	}
	if m, ok := r.findGameModeLocked(wantKey); ok {
		return m
	}
	return models.DefaultSPAGameModes()[0]
}

func (r *ArenaRoom) isConfiguredGameModeLocked(modeKey string) bool {
	for _, m := range r.config.GameModes {
		if m.ModeKey == modeKey {
			return true
		}
	}
	return false
}

// effectiveWinConditionsLocked returns the active mode's win conditions when backed by
// configured GameModes (DB/custom), falling back to Ruleset flags in minimal unit tests.
func (r *ArenaRoom) effectiveWinConditionsLocked(mode models.SPAGameMode) models.SPAGameModeWinConditions {
	if r.isConfiguredGameModeLocked(mode.ModeKey) {
		return mode.WinConditions
	}
	rs := r.config.Ruleset
	return models.SPAGameModeWinConditions{
		EnableBaseDestructionVictory:     rs.EnableBaseDestructionVictory,
		EnableFlagshipEliminationVictory: mode.WinConditions.EnableFlagshipEliminationVictory,
		EnableCapitalVictory:             rs.EnableCapitalVictory,
		EnableBankruptcyElimination:      rs.EnableBankruptcyElimination,
	}
}

// effectiveRulesLocked returns the active mode's explicit rules when backed by configured
// GameModes (with minimal safety guards for omitted fields), falling back to legacy Ruleset
// fields in minimal unit tests where cfg.GameModes is empty.
func (r *ArenaRoom) effectiveRulesLocked(mode models.SPAGameMode) models.SPAGameModeRules {
	rs := r.config.Ruleset
	tuning := models.NormalizeSPATuningConfig(rs.Tuning)
	out := mode.Rules
	if r.isConfiguredGameModeLocked(mode.ModeKey) {
		if out.StartingResource <= 0 {
			out.StartingResource = rs.StartingResource
		}
		if out.MaxResourceMeter <= 0 {
			out.MaxResourceMeter = rs.MaxResourceMeter
		}
		if out.MaxActiveUnitsPerSeat <= 0 {
			out.MaxActiveUnitsPerSeat = rs.MaxActiveUnitsPerSeat
		}
		if out.TiebreakerMode == "" {
			out.TiebreakerMode = rs.TiebreakerMode
		}
		if out.CargoBoxColorHex == "" {
			out.CargoBoxColorHex = tuning.CargoBoxColorHex
		}
		return out
	}
	out.StartingResource = rs.StartingResource
	out.MaxResourceMeter = rs.MaxResourceMeter
	out.PassiveCapitalPerSec = rs.PassiveCapitalPerSec
	out.MaxActiveUnitsPerSeat = rs.MaxActiveUnitsPerSeat
	out.MatchTimeLimitSec = rs.MatchTimeLimitSec
	out.TiebreakerMode = rs.TiebreakerMode
	out.BasePointDefenseEnabled = rs.BasePointDefenseEnabled
	out.BaseSafeZoneRadius = rs.BaseSafeZoneRadius
	out.BaseRaidDamagePerDrop = tuning.BaseRaidDamagePerDrop
	out.BaseRaidCargoValue = tuning.BaseRaidCargoValue
	out.CargoBoxColorHex = tuning.CargoBoxColorHex
	return out
}

func (r *ArenaRoom) effectiveMinPlayersLocked() int {
	mode := r.activeGameModeLocked()
	if r.isConfiguredGameModeLocked(mode.ModeKey) && mode.MinSeats > 0 {
		return mode.MinSeats
	}
	if r.config.Ruleset.MinPlayersToStart > 0 {
		return r.config.Ruleset.MinPlayersToStart
	}
	return 2
}

func (r *ArenaRoom) effectiveMaxResourceMeterLocked() int32 {
	return r.effectiveRulesLocked(r.activeGameModeLocked()).MaxResourceMeter
}

func (r *ArenaRoom) effectiveMaxUnitsLocked() int {
	return r.effectiveRulesLocked(r.activeGameModeLocked()).MaxActiveUnitsPerSeat
}

func (r *ArenaRoom) effectiveMatchTimeLimitSecLocked() int {
	return r.effectiveRulesLocked(r.activeGameModeLocked()).MatchTimeLimitSec
}

// PrimaryAnchorLocked returns the seat's dynamic faction anchor: Flagship while alive,
// automatically falling back to the faction's Base when the Flagship is destroyed.
func (r *ArenaRoom) PrimaryAnchorLocked(seatIdx int8) *Unit {
	if seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return nil
	}
	s := &r.seats[seatIdx]
	if s.FlagshipUnitID != "" {
		if u := r.units[s.FlagshipUnitID]; u != nil && !u.IsDestroyed {
			return u
		}
	}
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == seatIdx && u.IsBase && u.UnitType == "flagship" {
			return u
		}
	}
	if s.BaseUnitID != "" {
		if u := r.units[s.BaseUnitID]; u != nil && !u.IsDestroyed {
			return u
		}
	}
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == seatIdx && u.IsBase {
			return u
		}
	}
	return nil
}

// PrimaryAnchor safely returns the seat's current PrimaryAnchor (Flagship -> Base fallback).
func (r *ArenaRoom) PrimaryAnchor(seatIdx int8) *Unit {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.PrimaryAnchorLocked(seatIdx)
}

func (r *ArenaRoom) findSeatByClientLocked(client *arenaClient) int8 {
	for i := 0; i < MaxSeats; i++ {
		if r.seatConn[i] == client && r.seats[i].Occupied {
			return int8(i)
		}
	}
	return -1
}

func (r *ArenaRoom) isHostLocked(client *arenaClient) bool {
	if client == nil {
		return false
	}
	if r.hostPlayerID > 0 {
		return client.authPlayerID == r.hostPlayerID && (r.hostClient == nil || r.hostClient == client)
	}
	return r.hostSeat >= 0 && r.seatConn[r.hostSeat] == client
}

// canControlRoomLocked returns true for the authoritative host, or for any connected lobby/observer client
// when no host account owns the room and no human player occupies a seat (enabling All-Bot lobbies and showcases).
func (r *ArenaRoom) canControlRoomLocked(client *arenaClient) bool {
	if r.isHostLocked(client) {
		return true
	}
	return r.hostPlayerID == 0 && r.hostSeat < 0
}

func (r *ArenaRoom) handleJoinSeatLocked(client *arenaClient, preferred int8, slot uint8, loadout models.SPAPlayerLoadout) bool {
	if r.phase != SpacePiratesArena.MatchPhaseLobby {
		return false
	}
	if r.findSeatByClientLocked(client) >= 0 {
		return false
	}
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Occupied && r.seats[i].PlayerID == client.authPlayerID {
			return false // same account already seated in this room
		}
	}

	target := int8(-1)
	seatMask := r.world.AvailableSeatMask()
	isOpenHuman := func(i int8) bool {
		if i < 0 || int(i) >= MaxSeats || !seatMask[i] {
			return false
		}
		s := &r.seats[i]
		return !s.Occupied && s.Kind == SpacePiratesArena.SeatKindHuman
	}
	if preferred >= 0 && preferred < MaxSeats && isOpenHuman(preferred) {
		target = preferred
	} else {
		for i := int8(0); i < MaxSeats; i++ {
			if isOpenHuman(i) {
				target = i
				break
			}
		}
	}
	if target < 0 {
		return false
	}

	s := &r.seats[target]
	s.Kind = SpacePiratesArena.SeatKindHuman
	s.Occupied = true
	s.PlayerID = client.authPlayerID
	s.Username = client.authUsername
	if s.Username == "" {
		s.Username = fmt.Sprintf("Commander %d", client.authPlayerID)
	}
	r.seatConn[target] = client
	r.applyLoadoutLocked(target, slot, loadout)
	if (r.hostPlayerID > 0 && client.authPlayerID == r.hostPlayerID) || (r.hostPlayerID == 0 && r.hostSeat < 0) {
		r.hostSeat = target
	}
	return true
}

func (r *ArenaRoom) applyLoadoutLocked(seatIdx int8, slot uint8, loadout models.SPAPlayerLoadout) {
	s := &r.seats[seatIdx]
	if s.Kind == SpacePiratesArena.SeatKindHuman && r.campaignCustomLoadout != nil {
		loadout = *r.campaignCustomLoadout
	}
	if s.Kind == SpacePiratesArena.SeatKindHuman && len(r.campaignAllowedUnits) > 0 {
		loadout = r.sanitizeLoadoutForCampaignLocked(loadout)
	}
	s.LoadoutSlot = slot
	s.Loadout = loadout
	s.MinDeployCost = db.ComputeLoadoutMinDeployCost(loadout, r.config)
}

func (r *ArenaRoom) isUnitClassAllowedForSeatLocked(seatIdx int8, unitClass string) bool {
	if seatIdx < 0 || seatIdx >= MaxSeats {
		return false
	}
	if len(r.campaignAllowedUnits) == 0 || r.seats[seatIdx].Kind != SpacePiratesArena.SeatKindHuman {
		return true
	}
	return r.campaignAllowedUnits[unitClass]
}

func (r *ArenaRoom) sanitizeLoadoutForCampaignLocked(loadout models.SPAPlayerLoadout) models.SPAPlayerLoadout {
	if len(r.campaignAllowedUnits) == 0 {
		return loadout
	}
	clean := loadout
	clean.IndividualUnits = make([]string, 0, len(loadout.IndividualUnits))
	for _, cls := range loadout.IndividualUnits {
		if r.campaignAllowedUnits[cls] {
			clean.IndividualUnits = append(clean.IndividualUnits, cls)
		}
	}
	if len(clean.IndividualUnits) == 0 {
		for cls := range r.campaignAllowedUnits {
			clean.IndividualUnits = append(clean.IndividualUnits, cls)
		}
		sort.Strings(clean.IndividualUnits)
	}

	clean.Squads = make([]models.SPASquadComp, 0, len(loadout.Squads))
	for _, sq := range loadout.Squads {
		valid := len(sq.Units) > 0
		for _, cls := range sq.Units {
			if !r.campaignAllowedUnits[cls] {
				valid = false
				break
			}
		}
		if valid {
			sqCopy := sq
			sqCopy.Units = append([]string(nil), sq.Units...)
			if len(sq.PilotIDs) > 0 {
				sqCopy.PilotIDs = append([]int(nil), sq.PilotIDs...)
			}
			clean.Squads = append(clean.Squads, sqCopy)
		}
	}

	clean.Battalions = make([]models.SPABattalionComp, 0, len(loadout.Battalions))
	for _, bt := range loadout.Battalions {
		valid := true
		if bt.CommandUnit != "" && !r.campaignAllowedUnits[bt.CommandUnit] {
			valid = false
		}
		for _, cls := range bt.Units {
			if !r.campaignAllowedUnits[cls] {
				valid = false
				break
			}
		}
		if valid {
			btCopy := bt
			btCopy.Units = append([]string(nil), bt.Units...)
			clean.Battalions = append(clean.Battalions, btCopy)
		}
	}
	return clean
}

func (r *ArenaRoom) handleConfigureSeatLocked(client *arenaClient, act DecodedClientAction) {
	idx := act.SeatIndex
	if idx < 0 || idx >= MaxSeats {
		return
	}
	if !r.world.AvailableSeatMask()[idx] {
		return
	}
	s := &r.seats[idx]
	if s.Occupied && s.Kind == SpacePiratesArena.SeatKindHuman {
		if act.SeatKind == SpacePiratesArena.SeatKindHuman {
			// Assign or clear chosen roster character identity for this human seat
			if act.CharacterID > 0 || act.AICommanderID > 0 {
				r.assignHumanCharacterLocked(idx, act.CharacterID, act.AICommanderID)
				return
			}
			if r.seatConn[idx] == client {
				// Human seat owner clearing their own character selection
				s.CharacterID = 0
				s.AICommanderID = 0
				return
			}
			// Host clearing another human player's seat
			r.vacateSeatLocked(idx, "cleared")
			return
		}
		// Switching an occupied human seat to AI or Closed (supported for all-bot lobby setup)
		if !r.canControlRoomLocked(client) {
			return
		}
		r.vacateSeatLocked(idx, "switched_kind")
	}

	switch act.SeatKind {
	case SpacePiratesArena.SeatKindAI:
		r.configureAISeatWithCharacterLocked(idx, act.AIPresetKey, act.AICommanderID, act.CharacterID)
	case SpacePiratesArena.SeatKindHuman:
		r.seats[idx] = Seat{SeatIndex: idx, Kind: SpacePiratesArena.SeatKindHuman}
		r.seatConn[idx] = nil
	default:
		r.seats[idx] = Seat{SeatIndex: idx, Kind: SpacePiratesArena.SeatKindClosed}
		r.seatConn[idx] = nil
	}
}

// enforceMapSeatMaskLocked strictly aligns lobby seats with the selected map's placed bases/anchors.
// Seats without an anchor on the map are vacated and closed; newly available seats open for assignment.
func (r *ArenaRoom) enforceMapSeatMaskLocked() {
	mask := r.world.AvailableSeatMask()
	for i := 0; i < MaxSeats; i++ {
		if !mask[i] {
			if r.seats[i].Occupied {
				r.vacateSeatLocked(int8(i), "map_seat_unavailable")
			}
			r.seats[i] = Seat{SeatIndex: int8(i), Kind: SpacePiratesArena.SeatKindClosed}
			r.seatConn[i] = nil
		} else if r.phase == SpacePiratesArena.MatchPhaseLobby && !r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindClosed {
			r.seats[i] = Seat{SeatIndex: int8(i), Kind: SpacePiratesArena.SeatKindHuman}
			r.seatConn[i] = nil
		}
	}
}

func (r *ArenaRoom) assignHumanCharacterLocked(idx int8, characterID int, commanderID int) {
	if idx < 0 || idx >= MaxSeats {
		return
	}
	s := &r.seats[idx]
	if !s.Occupied || s.Kind != SpacePiratesArena.SeatKindHuman {
		return
	}
	resolvedCharID := characterID
	resolvedCmdID := commanderID
	if r.barkArbiter != nil {
		if resolvedCharID <= 0 && resolvedCmdID > 0 {
			resolvedCharID = r.barkArbiter.ResolveCharacterIDForCommander(resolvedCmdID)
		}
		if resolvedCmdID <= 0 && resolvedCharID > 0 {
			resolvedCmdID = r.barkArbiter.ResolveCommanderIDForCharacter(resolvedCharID)
		}
	}
	s.CharacterID = resolvedCharID
	s.AICommanderID = resolvedCmdID
}

func (r *ArenaRoom) configureAISeatLocked(idx int8, diff SpacePiratesArena.AIDifficulty, presetKey string, commanderID int) {
	_ = diff // Bot behavior is governed strictly by each commander's configured deploy profile
	r.configureAISeatWithCharacterLocked(idx, presetKey, commanderID, 0)
}

func (r *ArenaRoom) configureAISeatWithCharacterLocked(idx int8, presetKey string, commanderID int, characterID int) {
	if commanderID > 0 {
		if cmd, ok := db.GetSPAAICommander(commanderID); ok && cmd.IsEnabled {
			prof := models.NormalizeAIDeployProfile(cmd.DeployProfile)
			navCfg := models.NormalizeAIFlagshipNavConfig(cmd.FlagshipNavConfig)
			resolvedCharID := characterID
			if resolvedCharID <= 0 && r.barkArbiter != nil {
				resolvedCharID = r.barkArbiter.ResolveCharacterIDForCommander(cmd.CommanderID)
			}
			s := Seat{
				SeatIndex:           idx,
				Kind:                SpacePiratesArena.SeatKindAI,
				Occupied:            true,
				AIDifficulty:        SpacePiratesArena.AIDifficultyTactician,
				AICommanderID:       cmd.CommanderID,
				CharacterID:         resolvedCharID,
				AIDeployProfile:     &prof,
				AIFlagshipNavConfig: &navCfg,
				Username:            cmd.DisplayLabel(),
			}
			loadout := db.CommanderToLoadout(cmd)
			r.seats[idx] = s
			r.seatConn[idx] = nil
			r.applyLoadoutLocked(idx, 0, loadout)
			return
		}
	}

	var preset *models.SPAAIPreset
	for i := range r.config.AIPresets {
		p := &r.config.AIPresets[i]
		if presetKey != "" && p.PresetKey == presetKey {
			preset = p
			break
		}
	}
	if preset == nil {
		// Default AI preset: rotate through non-starter presets by seat for variety
		candidates := make([]*models.SPAAIPreset, 0, len(r.config.AIPresets))
		for i := range r.config.AIPresets {
			if !r.config.AIPresets[i].IsStarterDefault {
				candidates = append(candidates, &r.config.AIPresets[i])
			}
		}
		if len(candidates) == 0 {
			for i := range r.config.AIPresets {
				candidates = append(candidates, &r.config.AIPresets[i])
			}
		}
		if len(candidates) > 0 {
			preset = candidates[int(idx)%len(candidates)]
		}
	}

	s := Seat{
		SeatIndex:    idx,
		Kind:         SpacePiratesArena.SeatKindAI,
		Occupied:     true,
		AIDifficulty: SpacePiratesArena.AIDifficultyTactician,
		CharacterID:  characterID,
	}
	var loadout models.SPAPlayerLoadout
	if preset != nil {
		s.AIPresetKey = preset.PresetKey
		loadout = db.PresetToLoadout(*preset)
		s.Username = fmt.Sprintf("AI · %s", preset.DisplayName)
	} else {
		s.Username = "AI Commander"
	}
	r.seats[idx] = s
	r.seatConn[idx] = nil
	r.applyLoadoutLocked(idx, 0, loadout)
}

func (r *ArenaRoom) vacateSeatLocked(seatIdx int8, reason string) {
	s := &r.seats[seatIdx]
	if !s.Occupied {
		return
	}
	wasHost := seatIdx == r.hostSeat

	if r.phase == SpacePiratesArena.MatchPhaseActive || r.phase == SpacePiratesArena.MatchPhaseCountdown {
		// Mid-match exit counts as a forfeit; the seat stays visible as eliminated.
		if !s.Eliminated {
			r.eliminateSeatLocked(seatIdx, SpacePiratesArena.EliminationReasonForfeit)
		}
		s.Occupied = false
		r.seatConn[seatIdx] = nil
	} else {
		kind := s.Kind
		r.seats[seatIdx] = Seat{SeatIndex: seatIdx, Kind: kind}
		r.seatConn[seatIdx] = nil
	}

	if wasHost {
		r.hostSeat = -1
		if r.hostPlayerID == 0 {
			for i := int8(0); i < MaxSeats; i++ {
				if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindHuman && r.seatConn[i] != nil {
					r.hostSeat = i
					break
				}
			}
		}
	}
	log.Printf("🚪 Arena[%s] seat %d vacated (%s)", r.roomID, seatIdx, reason)
}

// --- MATCH LIFECYCLE ---

func (r *ArenaRoom) startMatchLocked() {
	if r.phase != SpacePiratesArena.MatchPhaseLobby {
		return
	}
	r.roundNumber = 1
	r.mapChangedInFinished = false
	r.readyTimerEndTick = 0
	r.lastReadyCountdownSec = 0
	r.beginRoundLocked(r.config.Ruleset.CountdownSec)
}

func (r *ArenaRoom) beginRoundLocked(countdownSec int) bool {
	active := 0
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Occupied {
			active++
		}
	}
	rs := r.config.Ruleset
	tuning := models.NormalizeSPATuningConfig(rs.Tuning)
	minPlayers := r.effectiveMinPlayersLocked()
	if active < minPlayers || !r.allOccupiedSeatsHaveFleetLocked() {
		return false
	}
	spawns := r.world.ResolveSeatAnchors(tuning.CornerBaseMargin)
	r.units = make(map[string]*Unit, 128)
	r.projectiles = r.projectiles[:0]
	r.world.CargoDrops = r.world.CargoDrops[:0]
	r.world.CryoClouds = r.world.CryoClouds[:0]
	r.events = r.events[:0]
	r.commsEvents = r.commsEvents[:0]
	r.first5WDeployed = false
	r.flagshipCritSent = [MaxSeats]bool{}
	r.timerMilestoneIdx = 0
	if r.barkArbiter != nil {
		r.barkArbiter.Reset()
	}
	r.matchStartTick = 0
	r.finalElapsedTicks = 0
	r.winnerSeat = -1
	r.winReason = SpacePiratesArena.WinReasonNone

	for i := 0; i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied || !r.world.AvailableSeatMask()[i] {
			// Unfilled or unavailable map seats are closed for this match
			s.Kind = SpacePiratesArena.SeatKindClosed
			s.Occupied = false
			s.Eliminated = false
			s.BaseAlive = false
			s.BaseUnitID = ""
			s.FlagshipUnitID = ""
			s.HasFlagship = false
			s.FlagshipShieldMax = 0
			s.FlagshipHullMax = 0
			s.FlagshipAlive = false
			s.BaseRaidDamageAccum = 0
			continue
		}
		mode := r.activeGameModeLocked()
		rules := r.effectiveRulesLocked(mode)
		s.ResourceCurrent = rules.StartingResource
		s.ResourceMax = rules.MaxResourceMeter
		s.PassiveCapitalAccum = 0
		s.AISquadCursor = 0
		s.AIOpeningIndex = 0
		s.AIWaveBurstActive = false
		s.AISquadReadyTick = [8]uint64{}
		s.Eliminated = false
		s.EliminationReason = SpacePiratesArena.EliminationReasonNone
		s.FlagshipUnitID = ""
		s.HasFlagship = false
		s.FlagshipShieldMax = 0
		s.FlagshipHullMax = 0
		s.FlagshipAlive = false
		s.BaseRaidDamageAccum = 0
		s.FlagshipNavMode = SpacePiratesArena.FlagshipNavModeHold
		if s.Kind == SpacePiratesArena.SeatKindAI {
			s.FlagshipNavMode = parseFlagshipNavMode(r.effectiveFlagshipNavConfig(s).DefaultStance)
		}
		s.ManualMoveForward = 0
		s.ManualMoveStrafe = 0
		s.ManualAimX = 0
		s.ManualAimY = 0
		s.ManualHasAim = false
		s.ManualFire = false
		s.ManualLastInputTick = 0
		s.NextNavEvalTick = 0
		s.NavStanceSinceTick = r.tick
		s.TotalHarvested, s.TotalStolen, s.Kills, s.Losses = 0, 0, 0, 0
		s.DeployCooldown = 0
		s.Milestone75Sent, s.Milestone90Sent = false, false
		s.NextAIDecision = 0

		baseClass := "corner_base"
		basePreset := r.world.SeatVisualPreset(int8(i))
		if !mode.Rules.SpawnBase && mode.Rules.SpawnFlagship {
			if _, ok := r.config.Units["flagship"]; ok {
				baseClass = "flagship"
			}
			basePreset = ""
		}
		if base := r.spawnUnitLocked(int8(i), baseClass, spawns[i], 0, 0, false, "", "", 0); base != nil {
			base.IsBase = true
			base.UnifiedVitals = true
			base.IsCommandShip = true
			base.VisualPreset = basePreset
			if baseClass == "flagship" {
				base.ExtendedStats.IsStationaryAfterDeployment = false
				if base.UnifiedShield <= 0 && base.ShieldBase > 0 {
					base.UnifiedShield = base.ShieldBase
				}
				if base.UnifiedHull <= 0 && base.HullBase > 0 {
					base.UnifiedHull = base.HullBase
				}
				s.FlagshipUnitID = base.ID
				s.HasFlagship = true
				s.FlagshipShieldMax = base.ShieldBase
				s.FlagshipHullMax = base.HullBase
				s.FlagshipAlive = true
			} else {
				// Base health is represented strictly by its held resource (no shield/hull pool)
				base.ShieldBase = 0
				base.UnifiedShield = 0
				base.ShieldRegenRate = 0
				base.HullBase = float64(s.ResourceMax)
				base.UnifiedHull = float64(s.ResourceCurrent)
			}
			s.BaseUnitID = base.ID
			s.BaseAlive = true

			// When the active mode enables both Base and Flagship, spawn a mobile Flagship alongside the Base
			if mode.Rules.SpawnBase && mode.Rules.SpawnFlagship && baseClass != "flagship" {
				if _, hasFlagship := r.config.Units["flagship"]; hasFlagship {
					cx, cy := r.world.ArenaWidth*0.5, r.world.ArenaHeight*0.5
					ang := math.Atan2(cy-base.Pos.Y, cx-base.Pos.X)
					offset := UnitHitboxRadius(base) + 125.0
					fPos := Vec2{
						X: clampFloat(base.Pos.X+math.Cos(ang)*offset, 96.0, r.world.ArenaWidth-96.0),
						Y: clampFloat(base.Pos.Y+math.Sin(ang)*offset, 96.0, r.world.ArenaHeight-96.0),
					}
					if flag := r.spawnUnitLocked(int8(i), "flagship", fPos, 0, 0, false, "", "", 0); flag != nil {
						flag.IsBase = true
						flag.UnifiedVitals = true
						flag.IsCommandShip = true
						flag.ExtendedStats.IsStationaryAfterDeployment = false
						if flag.UnifiedShield <= 0 && flag.ShieldBase > 0 {
							flag.UnifiedShield = flag.ShieldBase
						}
						if flag.UnifiedHull <= 0 && flag.HullBase > 0 {
							flag.UnifiedHull = flag.HullBase
						}
						s.FlagshipUnitID = flag.ID
						s.HasFlagship = true
						s.FlagshipShieldMax = flag.ShieldBase
						s.FlagshipHullMax = flag.HullBase
						s.FlagshipAlive = true
					}
				}
			}
		}
	}

	if countdownSec < 0 {
		countdownSec = 0
	}
	r.countdownTicks = countdownSec * TickRateHz
	if r.countdownTicks <= 0 {
		r.phase = SpacePiratesArena.MatchPhaseActive
		r.matchStartTick = r.tick
	} else {
		r.phase = SpacePiratesArena.MatchPhaseCountdown
	}
	log.Printf("🚀 Arena[%s] round %d starting with %d commanders (map=%d)", r.roomID, r.roundNumber, active, r.mapID)
	return true
}

// handleRematch performs a host-triggered in-place rematch without returning to Lobby.
// DB reads (config snapshot, loadouts, map hydration) run outside r.mu to keep the 60Hz tick non-blocking.
func (r *ArenaRoom) handleRematch(client *arenaClient) {
	r.mu.Lock()
	if !r.canControlRoomLocked(client) {
		r.mu.Unlock()
		return
	}
	// Host may trigger rematch from Finished, or restart mid-match in PvE.
	canRematch := r.phase == SpacePiratesArena.MatchPhaseFinished ||
		(r.matchMode == "pve" && (r.phase == SpacePiratesArena.MatchPhaseActive || r.phase == SpacePiratesArena.MatchPhaseCountdown))
	if !canRematch {
		r.mu.Unlock()
		return
	}
	if r.phase == SpacePiratesArena.MatchPhaseFinished && !r.config.Ruleset.AllowInstantRematch {
		r.mu.Unlock()
		return
	}
	reloadCfg := r.config.Ruleset.ReloadConfigOnRematch
	curCfg := r.config
	curMapID := r.mapID
	manualMapPick := r.mapChangedInFinished
	type seatRefreshReq struct {
		idx           int8
		isHuman       bool
		playerID      int
		loadoutSlot   uint8
		aiCommanderID int
	}
	var refreshReqs []seatRefreshReq
	for i := 0; i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied {
			continue
		}
		refreshReqs = append(refreshReqs, seatRefreshReq{
			idx:           int8(i),
			isHuman:       s.Kind == SpacePiratesArena.SeatKindHuman,
			playerID:      s.PlayerID,
			loadoutSlot:   s.LoadoutSlot,
			aiCommanderID: s.AICommanderID,
		})
	}
	r.mu.Unlock()

	// 1. Optionally reload latest DB config snapshot so admin changes take effect immediately on rematch
	nextCfg := curCfg
	if reloadCfg && db.SPACache.Loaded {
		nextCfg = db.SnapshotSPAConfig()
	}
	nextCfg.Ruleset.Tuning = models.NormalizeSPATuningConfig(nextCfg.Ruleset.Tuning)

	// 2. Resolve next map ID per rematchMapMode (unless host manually picked a new map on Finished screen)
	nextMapID := curMapID
	if !manualMapPick && nextCfg.Ruleset.RematchMapMode != "same" {
		if mapIDs := db.ListArenaMapIDs(); len(mapIDs) > 0 {
			switch nextCfg.Ruleset.RematchMapMode {
			case "random_arena":
				if len(mapIDs) == 1 {
					nextMapID = mapIDs[0]
				} else {
					candidates := make([]int, 0, len(mapIDs))
					for _, id := range mapIDs {
						if id != curMapID {
							candidates = append(candidates, id)
						}
					}
					if len(candidates) > 0 {
						nextMapID = candidates[rand.Intn(len(candidates))]
					}
				}
			case "rotate_arena":
				nextIdx := 0
				for i, id := range mapIDs {
					if id == curMapID {
						nextIdx = (i + 1) % len(mapIDs)
						break
					}
				}
				nextMapID = mapIDs[nextIdx]
			}
		}
	}

	// 3. Re-hydrate a clean Arena map world so landmarks, orbits, and floating pools reset
	var freshWorld *WorldState
	if nextMapID > 0 {
		freshWorld = NewWorldStateForArenaMap(nextMapID, nextCfg.Ruleset.ArenaWidth, nextCfg.Ruleset.ArenaHeight, nextCfg.Resources)
	} else {
		freshWorld = NewWorldState(nextCfg.Ruleset.ArenaWidth, nextCfg.Ruleset.ArenaHeight, nextCfg.Ruleset.TargetClusterCount, nextCfg.Resources)
	}

	// 4. Refresh player loadouts & AI commanders from DB/cache
	type refreshedSeat struct {
		idx        int8
		hasLoadout bool
		slot       uint8
		loadout    models.SPAPlayerLoadout
		hasCmd     bool
		cmd        models.SPAAICommander
	}
	refreshed := make([]refreshedSeat, 0, len(refreshReqs))
	for _, req := range refreshReqs {
		if req.isHuman && req.playerID > 0 && req.loadoutSlot >= 1 && req.loadoutSlot <= 5 {
			if l, _, fetchFailed := r.resolvePlayerLoadoutForConfig(req.playerID, req.loadoutSlot, nextCfg); !fetchFailed {
				refreshed = append(refreshed, refreshedSeat{idx: req.idx, hasLoadout: true, slot: req.loadoutSlot, loadout: l})
			}
		} else if !req.isHuman && req.aiCommanderID > 0 {
			if cmd, ok := db.GetSPAAICommander(req.aiCommanderID); ok && cmd.IsEnabled {
				refreshed = append(refreshed, refreshedSeat{idx: req.idx, hasCmd: true, cmd: cmd})
			}
		}
	}

	// 5. Commit rematch atomically under room lock (re-check phase to prevent TOCTOU races)
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.stopped || !r.canControlRoomLocked(client) {
		return
	}
	stillCanRematch := r.phase == SpacePiratesArena.MatchPhaseFinished ||
		(r.matchMode == "pve" && (r.phase == SpacePiratesArena.MatchPhaseActive || r.phase == SpacePiratesArena.MatchPhaseCountdown))
	if !stillCanRematch {
		return
	}
	if r.phase == SpacePiratesArena.MatchPhaseFinished && !r.config.Ruleset.AllowInstantRematch {
		return
	}
	r.config = nextCfg
	r.rebuildUnitTypeTableLocked()
	r.mapID = nextMapID
	r.world = freshWorld
	r.mapChangedInFinished = false
	r.markStaticDirtyLocked()

	for _, rs := range refreshed {
		s := &r.seats[rs.idx]
		if !s.Occupied {
			continue
		}
		if rs.hasLoadout && s.Kind == SpacePiratesArena.SeatKindHuman {
			r.applyLoadoutLocked(rs.idx, rs.slot, rs.loadout)
		} else if rs.hasCmd && s.Kind == SpacePiratesArena.SeatKindAI {
			prof := models.NormalizeAIDeployProfile(rs.cmd.DeployProfile)
			navCfg := models.NormalizeAIFlagshipNavConfig(rs.cmd.FlagshipNavConfig)
			s.AIDeployProfile = &prof
			s.AIFlagshipNavConfig = &navCfg
			s.Username = rs.cmd.DisplayLabel()
			r.applyLoadoutLocked(rs.idx, 0, db.CommanderToLoadout(rs.cmd))
		}
	}

	r.roundNumber++
	if !r.beginRoundLocked(r.config.Ruleset.RematchCountdownSec) {
		// Not enough active commanders remaining (e.g., PvP opponents left); drop cleanly to lobby.
		r.resetToLobbyLocked()
	}
}

func (r *ArenaRoom) resetToLobbyLocked() {
	r.phase = SpacePiratesArena.MatchPhaseLobby
	r.units = make(map[string]*Unit, 128)
	r.projectiles = r.projectiles[:0]
	r.world.CargoDrops = r.world.CargoDrops[:0]
	r.world.CryoClouds = r.world.CryoClouds[:0]
	r.events = r.events[:0]
	r.commsEvents = r.commsEvents[:0]
	r.first5WDeployed = false
	r.flagshipCritSent = [MaxSeats]bool{}
	r.timerMilestoneIdx = 0
	if r.barkArbiter != nil {
		r.barkArbiter.Reset()
	}
	r.matchStartTick = 0
	r.finalElapsedTicks = 0
	r.winnerSeat = -1
	r.winReason = SpacePiratesArena.WinReasonNone
	r.roundNumber = 0
	r.mapChangedInFinished = false
	r.readyTimerEndTick = 0
	r.lastReadyCountdownSec = 0
	for i := 0; i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied {
			r.seats[i] = Seat{SeatIndex: int8(i), Kind: SpacePiratesArena.SeatKindHuman}
			r.seatConn[i] = nil
			continue
		}
		s.ResourceCurrent, s.ResourceMax = 0, 0
		s.IsReady = false
		s.Eliminated = false
		s.EliminationReason = SpacePiratesArena.EliminationReasonNone
		s.BaseUnitID, s.BaseAlive = "", false
		s.FlagshipUnitID = ""
		s.HasFlagship = false
		s.FlagshipShieldMax = 0
		s.FlagshipHullMax = 0
		s.FlagshipAlive = false
		s.BaseRaidDamageAccum = 0
		s.AIWaveBurstActive = false
		s.ManualMoveForward = 0
		s.ManualMoveStrafe = 0
		s.ManualAimX = 0
		s.ManualAimY = 0
		s.ManualHasAim = false
		s.ManualFire = false
		s.ManualLastInputTick = 0
		s.TotalHarvested, s.TotalStolen, s.Kills, s.Losses, s.SeriesWins = 0, 0, 0, 0, 0
	}
	r.enforceMapSeatMaskLocked()
}

// --- DEPLOYMENT (INTEGER RESOURCE COST + 40-SHIP CAP) ---

func (r *ArenaRoom) canDeployLocked(seatIdx int8) bool {
	if r.phase != SpacePiratesArena.MatchPhaseActive || seatIdx < 0 || seatIdx >= MaxSeats {
		return false
	}
	s := &r.seats[seatIdx]
	if s.HasFlagship && !s.FlagshipAlive && r.activeGameModeLocked().Rules.FlagshipLossLocksDeploy {
		return false
	}
	return s.Occupied && !s.Eliminated && s.BaseAlive && s.DeployCooldown <= 0
}

func (r *ArenaRoom) countSeatUnits(seatIdx int8) (ships int, harvesters int) {
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != seatIdx {
			continue
		}
		// Persistent Admiral Command Ship auxiliaries do not consume the standard 15-ship deployment cap
		if u.OwnerAdmiralPilotID > 0 {
			continue
		}
		ships++
		if u.IsHarvester {
			harvesters++
		}
	}
	return
}

func (r *ArenaRoom) deployIndividualUnitLocked(seatIdx int8, unitClass string) bool {
	if !r.canDeployLocked(seatIdx) {
		return false
	}
	s := &r.seats[seatIdx]
	if !r.isUnitClassAllowedForSeatLocked(seatIdx, unitClass) {
		return false
	}
	cfg, ok := r.config.Units[unitClass]
	if !ok || !cfg.IsEnabled || cfg.IsBase || cfg.ResourceCost > s.ResourceCurrent {
		return false
	}
	ships, _ := r.countSeatUnits(seatIdx)
	if ships+1 > r.effectiveMaxUnitsLocked() {
		return false
	}

	s.ResourceCurrent -= cfg.ResourceCost
	s.DeployCooldown = r.config.Ruleset.DeployCooldownTicks
	u := r.spawnUnitLocked(seatIdx, unitClass, r.launchPointForClassLocked(seatIdx, 0, 1, unitClass), 0, 0, false, "", "", 0)
	if u != nil {
		r.applyFlagshipLaunchEgressLocked(seatIdx, u)
		if len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0 {
			HydrateSoloEnsignBrain(u, &r.config.PilotCatalog, 0)
		}
	}
	return true
}

func (r *ArenaRoom) deploySquadLocked(seatIdx int8, squadID int) bool {
	if !r.canDeployLocked(seatIdx) {
		return false
	}
	s := &r.seats[seatIdx]
	var sq *models.SPASquadComp
	for i := range s.Loadout.Squads {
		if s.Loadout.Squads[i].ID == squadID {
			sq = &s.Loadout.Squads[i]
			break
		}
	}
	if sq == nil || len(sq.Units) == 0 {
		return false
	}
	for _, cls := range sq.Units {
		if !r.isUnitClassAllowedForSeatLocked(seatIdx, cls) {
			return false
		}
	}
	cost, ok := db.ComputeSPASquadCost(*sq, r.config.Units, r.config.Ruleset.SquadCostMultiplier)
	if !ok || cost > s.ResourceCurrent {
		return false
	}
	ships, _ := r.countSeatUnits(seatIdx)
	if ships+len(sq.Units) > r.effectiveMaxUnitsLocked() {
		return false
	}

	s.ResourceCurrent -= cost
	s.DeployCooldown = r.config.Ruleset.DeployCooldownTicks
	runtimeSquadID := r.nextRuntimeGroupID()
	battalionID := int32(1)
	if sq.ID > 4 {
		battalionID = 2
	}
	leaderIdx := sq.LeaderSlot
	if leaderIdx < 0 || leaderIdx >= len(sq.Units) {
		leaderIdx = 0
	}
	slot := 1
	targetRef := ""
	if sq.DoctrineTargetRef != nil {
		targetRef = *sq.DoctrineTargetRef
	}
	spawnedMembers := make([]*Unit, 0, len(sq.Units))
	hasPilots := false
	for i, cls := range sq.Units {
		isLeader := i == leaderIdx
		offset := 0
		if !isLeader {
			offset = slot
			slot++
		}
		spawned := r.spawnUnitLocked(seatIdx, cls, r.launchPointForUnitLocked(seatIdx, i, len(sq.Units), cls, isLeader), runtimeSquadID, battalionID, isLeader, sq.Formation, sq.Doctrine, offset)
		if spawned != nil {
			r.applyFlagshipLaunchEgressLocked(seatIdx, spawned)
			spawned.DockID = sq.ID
			spawned.DoctrineTargetRef = targetRef
			if i < len(sq.PilotIDs) && sq.PilotIDs[i] > 0 {
				spawned.Brain.PilotID = sq.PilotIDs[i]
				hasPilots = true
			}
			spawnedMembers = append(spawnedMembers, spawned)
		}
	}
	// Always hydrate squad brain when DB PilotCatalog is loaded (unassigned slots fall back cleanly
	// to PostgreSQL EnsignDefaultsByLayer so AI & player squads are 100% pilot-driven).
	if len(spawnedMembers) > 0 && (hasPilots || len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0) {
		HydrateSquadBrain(spawnedMembers, &r.config.PilotCatalog)
	}
	return true
}

func (r *ArenaRoom) deployBattalionLocked(seatIdx int8, battalionID int) bool {
	if !r.canDeployLocked(seatIdx) {
		return false
	}
	s := &r.seats[seatIdx]
	var bt *models.SPABattalionComp
	for i := range s.Loadout.Battalions {
		if s.Loadout.Battalions[i].ID == battalionID {
			bt = &s.Loadout.Battalions[i]
			break
		}
	}
	if bt == nil {
		return false
	}
	if bt.CommandUnit != "" && !r.isUnitClassAllowedForSeatLocked(seatIdx, bt.CommandUnit) {
		return false
	}
	for _, cls := range bt.Units {
		if !r.isUnitClassAllowedForSeatLocked(seatIdx, cls) {
			return false
		}
	}
	cost, ok := db.ComputeSPABattalionCost(*bt, r.config.Units, r.config.Ruleset.BattalionCostMultiplier)
	if !ok || cost > s.ResourceCurrent {
		return false
	}
	shipCount := len(bt.Units)
	if bt.CommandUnit != "" {
		shipCount++
	}
	ships, _ := r.countSeatUnits(seatIdx)
	if ships+shipCount > r.effectiveMaxUnitsLocked() {
		return false
	}

	doctrine := "skirmish_seek"
	switch bt.Stance {
	case "siege":
		doctrine = "assault_base"
	case "defensive":
		doctrine = "escort_harvesters"
	}

	s.ResourceCurrent -= cost
	s.DeployCooldown = r.config.Ruleset.DeployCooldownTicks
	runtimeBattID := r.nextRuntimeGroupID()
	idx := 0
	if bt.CommandUnit != "" {
		u := r.spawnUnitLocked(seatIdx, bt.CommandUnit, r.launchPointForClassLocked(seatIdx, idx, shipCount, bt.CommandUnit), 0, runtimeBattID, false, "", doctrine, 0)
		r.applyFlagshipLaunchEgressLocked(seatIdx, u)
		idx++
	}
	for _, cls := range bt.Units {
		u := r.spawnUnitLocked(seatIdx, cls, r.launchPointForClassLocked(seatIdx, idx, shipCount, cls), 0, runtimeBattID, false, "", doctrine, 0)
		r.applyFlagshipLaunchEgressLocked(seatIdx, u)
		idx++
	}
	return true
}

func (r *ArenaRoom) nextRuntimeGroupID() int32 {
	r.nextUnitSeq++
	return int32(r.nextUnitSeq%2000000000) + 1
}

// launchPointLocked fans a deployment out of the seat's live Base/Flagship with safe obstacle & bounds clearance.
func (r *ArenaRoom) launchPointLocked(seatIdx int8, i, n int) Vec2 {
	return r.launchPointForClassLocked(seatIdx, i, n, "")
}

func (r *ArenaRoom) launchPointForClassLocked(seatIdx int8, i, n int, unitClass string) Vec2 {
	return r.launchPointForUnitLocked(seatIdx, i, n, unitClass, false)
}

// applyFlagshipLaunchEgressLocked orients a ship deployed from a mobile Flagship outward along
// its aft/flank bay exit vector with initial egress velocity so it peels clear of the hull on tick 1.
func (r *ArenaRoom) applyFlagshipLaunchEgressLocked(seatIdx int8, u *Unit) {
	if u == nil || u.IsBase || u.Speed <= 0 || u.ExtendedStats.IsStationaryAfterDeployment {
		return
	}
	anchor := r.PrimaryAnchorLocked(seatIdx)
	if !isMobileFlagship(anchor) {
		return
	}
	dx := u.Pos.X - anchor.Pos.X
	dy := u.Pos.Y - anchor.Pos.Y
	var exitAngle float64
	if dx*dx+dy*dy > 1e-4 {
		exitAngle = math.Atan2(dy, dx)
	} else {
		exitAngle = normalizeAngle(anchor.Angle + math.Pi)
	}
	u.Angle = exitAngle
	launchSpd := u.Speed * 0.65
	u.Vel = Vec2{
		X: math.Cos(exitAngle) * launchSpd,
		Y: math.Sin(exitAngle) * launchSpd,
	}
}

func (r *ArenaRoom) launchPointForUnitLocked(seatIdx int8, i, n int, unitClass string, isLeader bool) Vec2 {
	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	spawns := r.world.ResolveSeatAnchors(tuning.CornerBaseMargin)
	base := spawns[seatIdx]
	cx, cy := r.world.ArenaWidth*0.5, r.world.ArenaHeight*0.5
	heading := math.Atan2(cy-base.Y, cx-base.X)
	baseR := UnitHitboxRadius(&Unit{UnitType: "corner_base", IsBase: true, WeightClass: 10})
	mobileFlagLaunch := false
	travelHeading := heading
	if anchor := r.PrimaryAnchorLocked(seatIdx); anchor != nil {
		base = anchor.Pos
		baseR = UnitHitboxRadius(anchor)
		if isMobileFlagship(anchor) {
			mobileFlagLaunch = true
			if math.Hypot(anchor.Vel.X, anchor.Vel.Y) > 0.15 {
				travelHeading = math.Atan2(anchor.Vel.Y, anchor.Vel.X)
			} else {
				travelHeading = anchor.Angle
			}
			// Launch from aft/flank bays opposite the Flagship's travel direction so deployments
			// never materialize across the bow and stifle movement.
			heading = normalizeAngle(travelHeading + math.Pi)
		} else {
			heading = math.Atan2(cy-base.Y, cx-base.X)
		}
	}
	shipR := 26.0
	if unitClass != "" {
		if cfg, ok := r.config.Units[unitClass]; ok {
			shipR = UnitHitboxRadius(&Unit{
				UnitType:      unitClass,
				WeightClass:   cfg.WeightClass,
				UnitSizePx:    cfg.UnitSizePx,
				IsBase:        cfg.IsBase,
				IsSquadLeader: isLeader,
			})
		}
	}

	edgePad := math.Max(40.0, shipR+8.0)
	baseClearance := math.Max(95.0, baseR+shipR+14.0)
	radialStep := shipR*2.0 + 10.0
	if mobileFlagLaunch {
		baseClearance = math.Max(118.0, baseR+shipR+42.0)
		radialStep = shipR*2.0 + 14.0
	}
	// Angular spacing wide enough that adjacent outer faction rings do not overlap along the launch arc.
	angStep := math.Max(0.34, (shipR*2.0+8.0)/math.Max(baseClearance, 1.0))
	if angStep > 0.72 {
		angStep = 0.72
	}

	spread := 0.0
	if n > 1 {
		spread = (float64(i) - float64(n-1)/2.0) * angStep
		if mobileFlagLaunch {
			// Keep primary formation spread within the aft/flank semicircle (±85° of aft).
			spread = clampFloat(spread, -1.48, 1.48)
		}
	}
	baseRingOffset := float64(i%2) * (shipR + 8.0)

	isSpotClear := func(px, py float64) bool {
		if px < edgePad || px > r.world.ArenaWidth-edgePad || py < edgePad || py > r.world.ArenaHeight-edgePad {
			return false
		}
		for _, other := range r.units {
			if other == nil || other.IsDestroyed {
				continue
			}
			minD := shipR + UnitHitboxRadius(other) + 2.0
			dx := px - other.Pos.X
			dy := py - other.Pos.Y
			if dx*dx+dy*dy < minD*minD {
				return false
			}
		}
		if r.world != nil && r.world.Env != nil {
			for _, obj := range r.world.Env.Objects {
				if obj == nil || obj.ObjectType == "gas_giant" || obj.ObjectType == "nebula_field" {
					continue
				}
				for _, c := range obj.Components {
					if c == nil || c.Radius <= 0 || (!envphysics.IsSolidBlockingComponent(c.Kind) && c.Kind != "rift_core") {
						continue
					}
					minD := c.Radius + shipR + 6.0
					dx := px - c.Pos.X
					dy := py - c.Pos.Y
					if dx*dx+dy*dy < minD*minD {
						return false
					}
				}
			}
		}
		return true
	}

	// Probe helper: when forbidForwardCone is true (primary pass for mobile Flagships), reject
	// candidate angles inside the Flagship's ±79° forward bow/travel cone so ships always prefer
	// aft & port/starboard flank bays before ever falling back to forward space.
	probeConcentric := func(forbidForwardCone bool) (Vec2, bool) {
		const bowExclusionRad = 1.38 // ~79 degrees on each side of travelHeading
		for ring := 0; ring < 5; ring++ {
			dist := baseClearance + baseRingOffset + float64(ring)*radialStep
			ringAngStep := math.Max(0.24, (shipR*2.0+6.0)/math.Max(dist, 1.0))
			for step := 0; step <= 10; step++ {
				if step == 0 {
					ang := normalizeAngle(heading + spread)
					if !forbidForwardCone || angleDiffAbs(ang, travelHeading) >= bowExclusionRad {
						px := base.X + math.Cos(ang)*dist
						py := base.Y + math.Sin(ang)*dist
						if isSpotClear(px, py) {
							return Vec2{X: px, Y: py}, true
						}
					}
					continue
				}
				for _, sign := range [2]float64{1.0, -1.0} {
					ang := normalizeAngle(heading + spread + sign*float64(step)*ringAngStep)
					if forbidForwardCone && angleDiffAbs(ang, travelHeading) < bowExclusionRad {
						continue
					}
					px := base.X + math.Cos(ang)*dist
					py := base.Y + math.Sin(ang)*dist
					if isSpotClear(px, py) {
						return Vec2{X: px, Y: py}, true
					}
				}
			}
		}
		return Vec2{}, false
	}

	if mobileFlagLaunch {
		if pt, ok := probeConcentric(true); ok {
			return pt
		}
	}
	if pt, ok := probeConcentric(false); ok {
		return pt
	}

	// Fallback if launch bay is densely saturated: clamp primary slot and nudge clear of solid rocks.
	px := clampFloat(base.X+math.Cos(heading+spread)*baseClearance, edgePad, r.world.ArenaWidth-edgePad)
	py := clampFloat(base.Y+math.Sin(heading+spread)*baseClearance, edgePad, r.world.ArenaHeight-edgePad)
	if r.world != nil && r.world.Env != nil {
		for _, obj := range r.world.Env.Objects {
			if obj == nil || obj.ObjectType == "gas_giant" || obj.ObjectType == "nebula_field" {
				continue
			}
			for _, c := range obj.Components {
				if c == nil || c.Radius <= 0 || (!envphysics.IsSolidBlockingComponent(c.Kind) && c.Kind != "rift_core") {
					continue
				}
				minDist := c.Radius + shipR + 6.0
				dx := px - c.Pos.X
				dy := py - c.Pos.Y
				d := math.Hypot(dx, dy)
				if d < minDist {
					if d < 0.01 {
						dx, dy, d = math.Cos(heading), math.Sin(heading), 1.0
					}
					px = clampFloat(c.Pos.X+(dx/d)*minDist, edgePad, r.world.ArenaWidth-edgePad)
					py = clampFloat(c.Pos.Y+(dy/d)*minDist, edgePad, r.world.ArenaHeight-edgePad)
				}
			}
		}
	}
	return Vec2{X: px, Y: py}
}

func (r *ArenaRoom) spawnUnitLocked(
	seatIdx int8,
	unitClass string,
	pos Vec2,
	squadID, battalionID int32,
	isLeader bool,
	formation, doctrine string,
	slotOffset int,
) *Unit {
	cfg, ok := r.config.Units[unitClass]
	if !ok {
		return nil
	}
	r.nextUnitSeq++
	r.ensureUnitTypeIndexedLocked(unitClass)
	cx, cy := r.world.ArenaWidth*0.5, r.world.ArenaHeight*0.5
	u := &Unit{
		SeqID:               uint32(r.nextUnitSeq),
		ID:                  fmt.Sprintf("a%d", r.nextUnitSeq),
		UnitType:            unitClass,
		OwnerID:             formatSeatLabel(seatIdx),
		SeatIndex:           seatIdx,
		WeightClass:         cfg.WeightClass,
		UnitSizePx:          cfg.UnitSizePx,
		IsBase:              cfg.IsBase,
		UnifiedVitals:       cfg.UnifiedVitals,
		IsHarvester:         cfg.IsHarvester,
		IsCommandShip:       cfg.IsCommandShip,
		Pos:                 pos,
		Angle:               math.Atan2(cy-pos.Y, cx-pos.X),
		ShieldBase:          cfg.ShieldBase,
		HullBase:            cfg.HullBase,
		ShieldRegenRate:     cfg.ShieldRegenRate,
		ShieldRegenDelaySec: cfg.ShieldRegenDelaySec,
		HealRatePerSec:      cfg.HealRatePerSec,
		MaxHealSupply:       cfg.MaxHealSupply,
		ExtendedStats:       models.CloneSPAUnitExtendedStats(cfg.ExtendedStats),
		Speed:               cfg.Speed,
		TurnRate:            cfg.TurnRate,
		IsSquadLeader:       isLeader,
		SquadID:             squadID,
		BattalionID:         battalionID,
		Formation:           formation,
		Doctrine:            doctrine,
		DefaultBaseLoopSlug: cfg.DefaultBaseLoopSlug,
		SlotOffset:          slotOffset,
		AIState:             "LAUNCH",
		MaxCooldown:         cfg.MaxCooldown,
		Cooldown:          rand.Intn(cfg.MaxCooldown + 1),
		DamagePerShot:     cfg.DamagePerShot,
		ProjectileSpeed:   cfg.ProjectileSpeed,
		ProjectileRange:   cfg.ProjectileRange,
		OptimalRange:      cfg.OptimalRange,
		ProjType:          cfg.ProjType,
		CanFire:           cfg.CanFire,
		AblativeRemaining: math.Max(0, cfg.ExtendedStats.AblativePlatingDurability),
		AmmoRemaining:     resolveInitialAmmo(cfg),
		LastAttackerSeat:  -1,
		CryoRadius:        cfg.CryoRadius,
		CryoDuration:      int(math.Round(cfg.CryoDurationSeconds * TickRateHz)),
		CryoSlow:          cfg.CryoSlowFactor,
		RallyAuraRadius:   cfg.RallyAuraRadius,
		EnvDragScale:      1.0,
		CargoCapacity:     cfg.CargoCapacity,
		HarvestRatePerSec: cfg.HarvestRatePerSec,
	}
	if seatIdx%2 == 0 {
		u.FlankSide = 1
	} else {
		u.FlankSide = -1
	}
	if cfg.MaxHealSupply < 0 {
		// -1 = unlimited healing supply
		u.RepairSupplyMax = -1
		u.RepairSupply = -1
	} else if cfg.MaxHealSupply > 0 {
		u.RepairSupplyMax = cfg.MaxHealSupply
		u.RepairSupply = cfg.MaxHealSupply
	}
	if cfg.UnifiedVitals || cfg.IsBase {
		u.UnifiedVitals = true
		u.UnifiedShield = cfg.ShieldBase
		u.UnifiedHull = cfg.HullBase
	} else {
		u.Shields = NewUniformVitals(cfg.ShieldBase)
		u.Hull = NewUniformVitals(cfg.HullBase)
	}
	// Derive data-driven environmental hazard immunities from spa_resources for specialty harvesters
	if cfg.IsHarvester {
		for _, res := range r.config.Resources {
			if res.HarvesterUnitClass != unitClass {
				continue
			}
			for _, objType := range res.AllowedObjectTypes {
				switch objType {
				case "gas_giant":
					u.ImmuneGasDeep = true
				case "singularity_rift":
					u.ImmuneRiftCore = true
				}
			}
		}
	}
	CaptureChassisBase(u)
	r.units[u.ID] = u
	if r.phase == SpacePiratesArena.MatchPhaseActive && !u.IsBase && u.WeightClass >= 5 && !r.first5WDeployed {
		r.first5WDeployed = true
		r.emitSemanticTelemetryLocked(models.TriggerFirst5WDeployed, seatIdx, r.seats[seatIdx].Kind == SpacePiratesArena.SeatKindHuman)
	}
	return u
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

func (r *ArenaRoom) stepActiveLocked(detached map[uint32]bool) {
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].DeployCooldown > 0 {
			r.seats[i].DeployCooldown--
		}
	}

	r.stepAICommanders()

	r.StepPilotSkills()

	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	aiRuleset := r.config.Ruleset
	aiRuleset.BasePointDefenseEnabled = rules.BasePointDefenseEnabled
	aiRuleset.BaseSafeZoneRadius = rules.BaseSafeZoneRadius
	StepAI(r.units, &r.seats, r.world, detached, aiRuleset, r.config.Resources, r.tick, r.onHarvestDeliveredLocked)

	for _, u := range r.units {
		if u.IsDestroyed {
			continue
		}
		if StepUnitEnvPhysics(u, r.world, r.tick) {
			u.LastAttackerSeat = -1 // environmental kill: no credit
		}
	}

	r.resolveSeparationLocked()
	r.stepWeaponsLocked()
	r.stepProjectilesLocked()
	r.stepCryoDamageLocked()
	r.stepPassiveCapitalLocked()
	r.syncResourceHealthBasesLocked()
	r.cleanupDestroyedLocked()
	r.checkDockingUnderFireTelemetryLocked()
	r.checkMatchTimerMilestoneTelemetryLocked()
	r.checkEliminationsAndVictoryLocked()
	r.checkMatchTimerLocked()
}

func (r *ArenaRoom) stepPassiveCapitalLocked() {
	rate := r.effectiveRulesLocked(r.activeGameModeLocked()).PassiveCapitalPerSec
	if rate <= 0 || r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	perTick := float64(rate) / TickRateHz
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied || s.Eliminated || s.Kind == SpacePiratesArena.SeatKindClosed {
			continue
		}
		s.PassiveCapitalAccum += perTick
		if s.PassiveCapitalAccum >= 1.0 {
			whole := int32(math.Floor(s.PassiveCapitalAccum))
			s.PassiveCapitalAccum -= float64(whole)
			s.ResourceCurrent += whole
			if s.ResourceMax > 0 && s.ResourceCurrent > s.ResourceMax {
				s.ResourceCurrent = s.ResourceMax
			}
			if r.effectiveWinConditionsLocked(r.activeGameModeLocked()).EnableCapitalVictory && s.ResourceMax > 0 && s.ResourceCurrent >= s.ResourceMax {
				r.finishMatchLocked(i, SpacePiratesArena.WinReasonResourceGoalReached)
				return
			}
		}
	}
}

func (r *ArenaRoom) checkMatchTimerLocked() {
	limitSec := r.effectiveMatchTimeLimitSecLocked()
	if limitSec <= 0 || r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	if r.tick <= r.matchStartTick {
		return
	}
	elapsedTicks := r.tick - r.matchStartTick
	if elapsedTicks < uint64(limitSec)*TickRateHz {
		return
	}
	tiebreaker := r.effectiveRulesLocked(r.activeGameModeLocked()).TiebreakerMode
	if tiebreaker == "sudden_death" {
		return
	}

	winner := int8(-1)
	bestScore := -1.0
	tied := false
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.Kind == SpacePiratesArena.SeatKindClosed || s.Eliminated || s.ResourceMax == 0 {
			continue
		}
		var score float64
		if tiebreaker == "highest_base_hp" {
			if base := r.units[s.BaseUnitID]; base != nil && !base.IsDestroyed {
				score = base.UnifiedShield + base.UnifiedHull
			}
		} else {
			score = float64(s.ResourceCurrent)
		}
		if score > bestScore {
			bestScore = score
			winner = i
			tied = false
		} else if score == bestScore {
			tied = true
		}
	}
	if tied {
		winner = -1
	}
	r.finishMatchLocked(winner, SpacePiratesArena.WinReasonTimeLimitReached)
}

// onHarvestDeliveredLocked refills the seat's resource meter (clamped at max) and checks the 5,000 victory goal.
func (r *ArenaRoom) onHarvestDeliveredLocked(seatIdx int8, amount int32, stolen bool, resType SpacePiratesArena.ResourceType, pos Vec2) {
	if seatIdx < 0 || seatIdx >= MaxSeats || amount <= 0 {
		return
	}
	s := &r.seats[seatIdx]
	if s.Eliminated {
		return
	}
	s.ResourceCurrent += amount
	if s.ResourceMax > 0 && s.ResourceCurrent > s.ResourceMax {
		s.ResourceCurrent = s.ResourceMax
	}
	s.TotalHarvested += amount

	kind := SpacePiratesArena.ArenaEventKindCargoDelivered
	label := fmt.Sprintf("+$%d", amount)
	if stolen {
		s.TotalStolen += amount
		kind = SpacePiratesArena.ArenaEventKindCargoStolen
		label = fmt.Sprintf("STOLEN +$%d", amount)
	}
	r.pushEventLocked(kind, seatIdx, -1, pos, amount, resType, label)
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.IsHarvester && u.SeatIndex == seatIdx &&
			u.LastAttackedTick > 0 && r.tick <= u.LastAttackedTick+4*TickRateHz &&
			math.Hypot(u.Pos.X-pos.X, u.Pos.Y-pos.Y) <= r.config.Ruleset.BaseOffloadRadius*1.5 {
			r.emitSemanticTelemetryLocked(models.TriggerDockingUnderFire, seatIdx, r.seats[seatIdx].Kind == SpacePiratesArena.SeatKindHuman)
			break
		}
	}

	if r.effectiveWinConditionsLocked(r.activeGameModeLocked()).EnableCapitalVictory && s.ResourceMax > 0 {
		pct := float64(s.ResourceCurrent) / float64(s.ResourceMax)
		if pct >= 0.9 && !s.Milestone90Sent {
			s.Milestone90Sent, s.Milestone75Sent = true, true
			r.pushEventLocked(SpacePiratesArena.ArenaEventKindResourceMilestone, seatIdx, -1, pos, s.ResourceCurrent, resType, "90% TO VICTORY")
		} else if pct >= 0.75 && !s.Milestone75Sent {
			s.Milestone75Sent = true
			r.pushEventLocked(SpacePiratesArena.ArenaEventKindResourceMilestone, seatIdx, -1, pos, s.ResourceCurrent, resType, "75% TO VICTORY")
		}
		if s.ResourceCurrent >= s.ResourceMax && r.phase == SpacePiratesArena.MatchPhaseActive {
			r.finishMatchLocked(seatIdx, SpacePiratesArena.WinReasonResourceGoalReached)
		}
	}
}

// resolveSeparationLocked enforces hard non-overlap across all units using their full outer
// faction-ring hitbox radius (radA + radB). Uses a zero-allocation iterative Gauss-Seidel
// rigid-circle solver with inverse-mass weighting, inward normal velocity cancellation,
// deterministic coincident fallback, and arena/solid-rock re-clamping.
func (r *ArenaRoom) resolveSeparationLocked() {
	list := r.sepScratch[:0]
	radii := r.sepRadiiScratch[:0]
	invMass := r.sepInvMassScratch[:0]
	moved := r.sepMovedScratch[:0]
	for s := 0; s < MaxSeats; s++ {
		r.unitsBySeatScratch[s] = r.unitsBySeatScratch[s][:0]
	}
	for _, u := range r.units {
		if u == nil || u.IsDestroyed {
			continue
		}
		list = append(list, u)
		radii = append(radii, UnitHitboxRadius(u))
		im := 0.0
		isImmovable := (u.ExtendedStats.IsStationaryAfterDeployment && !isMobileFlagship(u)) || (u.IsBase && u.Speed <= 0)
		if !isImmovable {
			w := float64(u.WeightClass)
			if w < 1.0 {
				w = 1.0
			}
			if u.IsBase {
				// Mobile Flagships collide with each other 50/50 while deflecting lighter ships cleanly.
				if w < 10.0 {
					w = 10.0
				}
			}
			im = 1.0 / w
		}
		invMass = append(invMass, im)
		moved = append(moved, false)
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			r.unitsBySeatScratch[u.SeatIndex] = append(r.unitsBySeatScratch[u.SeatIndex], u)
		}
	}
	r.sepScratch = list
	r.sepRadiiScratch = radii
	r.sepInvMassScratch = invMass
	r.sepMovedScratch = moved

	n := len(list)
	if n < 2 {
		return
	}

	const (
		maxSepIterations = 16
		sepSlop          = 0.05
	)

	hasWorld := r.world != nil && r.world.ArenaWidth > 0 && r.world.ArenaHeight > 0
	hasEnv := r.world != nil && r.world.Env != nil && len(r.world.Env.Objects) > 0

	for iter := 0; iter < maxSepIterations; iter++ {
		maxPen := 0.0
		for i := 0; i < n; i++ {
			a := list[i]
			radA := radii[i]
			imA := invMass[i]
			for j := i + 1; j < n; j++ {
				imB := invMass[j]
				imSum := imA + imB
				if imSum <= 0 {
					continue
				}
				b := list[j]
				minD := radA + radii[j]
				dx := b.Pos.X - a.Pos.X
				if dx >= minD || dx <= -minD {
					continue
				}
				dy := b.Pos.Y - a.Pos.Y
				if dy >= minD || dy <= -minD {
					continue
				}
				d2 := dx*dx + dy*dy
				if d2 >= minD*minD {
					continue
				}

				var nx, ny, d float64
				if d2 < 1e-6 {
					// Deterministic non-zero separation axis for coincident spawns.
					ang := float64((a.SeqID*37+b.SeqID*17+uint32(iter)*53)%360) * (math.Pi / 180.0)
					nx = math.Cos(ang)
					ny = math.Sin(ang)
					d = 0
				} else {
					d = math.Sqrt(d2)
					nx = dx / d
					ny = dy / d
				}

				pen := minD - d
				if pen > maxPen {
					maxPen = pen
				}

				// Same-faction right-of-way hierarchy:
				//  1. Mobile Flagship: 100% displaced onto own-faction ally (0% pushback/braking on Flagship)
				//  2. Returning Harvester: 95% displaced onto lower-tier friendly ships
				//  3. Same-faction peers: faster transiting unit biases displacement onto slower/hovering ally
				//     and all same-faction mobile overlaps deflect tangentially instead of dead-stopping.
				effImA, effImB := imA, imB
				var lateralTarget *Unit
				var lateralMaster *Unit
				lateralSlideFactor := 0.0
				sameFactionMobile := false
				peerSymmetricSlide := false
				if a.SeatIndex == b.SeatIndex && imA > 0 && imB > 0 {
					aFlag := isMobileFlagship(a)
					bFlag := isMobileFlagship(b)
					aRet := isReturningHarvester(a)
					bRet := isReturningHarvester(b)
					if aFlag && !b.IsBase {
						effImA = 0
						effImB = imSum
						lateralTarget = b
						lateralMaster = a
						lateralSlideFactor = 0.60
						sameFactionMobile = true
					} else if bFlag && !a.IsBase {
						effImB = 0
						effImA = imSum
						lateralTarget = a
						lateralMaster = b
						lateralSlideFactor = 0.60
						sameFactionMobile = true
					} else if aRet && !bRet && !b.IsBase {
						effImA = imSum * 0.05
						effImB = imSum * 0.95
						lateralTarget = b
						lateralMaster = a
						lateralSlideFactor = 0.40
						sameFactionMobile = true
					} else if bRet && !aRet && !a.IsBase {
						effImB = imSum * 0.05
						effImA = imSum * 0.95
						lateralTarget = a
						lateralMaster = b
						lateralSlideFactor = 0.40
						sameFactionMobile = true
					} else if !a.IsBase && !b.IsBase {
						sameFactionMobile = true
						spdA := math.Hypot(a.Vel.X, a.Vel.Y)
						spdB := math.Hypot(b.Vel.X, b.Vel.Y)
						if spdA > spdB+0.30 {
							effImA = imSum * 0.22
							effImB = imSum * 0.78
							lateralTarget = b
							lateralMaster = a
							lateralSlideFactor = 0.34
						} else if spdB > spdA+0.30 {
							effImB = imSum * 0.22
							effImA = imSum * 0.78
							lateralTarget = a
							lateralMaster = b
							lateralSlideFactor = 0.34
						} else {
							peerSymmetricSlide = true
						}
					}
				}

				corr := pen / imSum
				if effImA > 0 {
					shift := corr * effImA
					a.Pos.X -= nx * shift
					a.Pos.Y -= ny * shift
					moved[i] = true
				}
				if effImB > 0 {
					shift := corr * effImB
					b.Pos.X += nx * shift
					b.Pos.Y += ny * shift
					moved[j] = true
				}
				if lateralTarget != nil && lateralMaster != nil && lateralSlideFactor > 0 {
					mSpd := math.Hypot(lateralMaster.Vel.X, lateralMaster.Vel.Y)
					var hx, hy float64
					if mSpd > 0.12 {
						hx, hy = lateralMaster.Vel.X/mSpd, lateralMaster.Vel.Y/mSpd
					} else {
						hx, hy = math.Cos(lateralMaster.Angle), math.Sin(lateralMaster.Angle)
					}
					cross := hx*(lateralTarget.Pos.Y-lateralMaster.Pos.Y) - hy*(lateralTarget.Pos.X-lateralMaster.Pos.X)
					side := 1.0
					if cross < -1e-3 || (math.Abs(cross) <= 1e-3 && lateralTarget.SeqID%2 == 1) {
						side = -1.0
					}
					px, py := -hy*side, hx*side
					if hasWorld {
						targetRad := radii[j]
						if lateralTarget == a {
							targetRad = radii[i]
						}
						wallPad := math.Max(34.0, targetRad+10.0)
						probe := math.Max(48.0, targetRad*1.5)
						tx := lateralTarget.Pos.X + px*probe
						ty := lateralTarget.Pos.Y + py*probe
						if tx < wallPad || tx > r.world.ArenaWidth-wallPad || ty < wallPad || ty > r.world.ArenaHeight-wallPad {
							ax2 := lateralTarget.Pos.X - px*probe
							ay2 := lateralTarget.Pos.Y - py*probe
							if ax2 >= wallPad && ax2 <= r.world.ArenaWidth-wallPad && ay2 >= wallPad && ay2 <= r.world.ArenaHeight-wallPad {
								px, py = -px, -py
							}
						}
					}
					slide := pen * lateralSlideFactor
					lateralTarget.Pos.X += px * slide
					lateralTarget.Pos.Y += py * slide
					if lateralTarget == a {
						moved[i] = true
					} else {
						moved[j] = true
					}
				} else if peerSymmetricSlide {
					tx, ty := -ny, nx
					slide := pen * 0.20
					a.Pos.X += tx * slide
					a.Pos.Y += ty * slide
					b.Pos.X -= tx * slide
					b.Pos.Y -= ty * slide
					moved[i] = true
					moved[j] = true
				}

				// Resolve closing normal velocity: hostile/base contacts cancel closing normal velocity;
				// same-faction mobile pairs deflect closing velocity tangentially to preserve momentum.
				rvx := b.Vel.X - a.Vel.X
				rvy := b.Vel.Y - a.Vel.Y
				vn := rvx*nx + rvy*ny
				if vn < 0 {
					imp := -vn / imSum
					if sameFactionMobile {
						tx, ty := -ny, nx
						if effImA > 0 {
							origSpd := math.Hypot(a.Vel.X, a.Vel.Y)
							dv := imp * effImA
							a.Vel.X -= nx * dv
							a.Vel.Y -= ny * dv
							tSign := 1.0
							if a.Vel.X*tx+a.Vel.Y*ty < -1e-4 {
								tSign = -1.0
							}
							a.Vel.X += tx * tSign * dv * 0.75
							a.Vel.Y += ty * tSign * dv * 0.75
							maxSpd := math.Max(origSpd, a.Speed*1.18)
							if curSpd := math.Hypot(a.Vel.X, a.Vel.Y); curSpd > maxSpd && maxSpd > 0 {
								a.Vel.X = (a.Vel.X / curSpd) * maxSpd
								a.Vel.Y = (a.Vel.Y / curSpd) * maxSpd
							}
						}
						if effImB > 0 {
							origSpd := math.Hypot(b.Vel.X, b.Vel.Y)
							dv := imp * effImB
							b.Vel.X += nx * dv
							b.Vel.Y += ny * dv
							tSign := -1.0
							if b.Vel.X*tx+b.Vel.Y*ty > 1e-4 {
								tSign = 1.0
							}
							b.Vel.X += tx * tSign * dv * 0.75
							b.Vel.Y += ty * tSign * dv * 0.75
							maxSpd := math.Max(origSpd, b.Speed*1.18)
							if curSpd := math.Hypot(b.Vel.X, b.Vel.Y); curSpd > maxSpd && maxSpd > 0 {
								b.Vel.X = (b.Vel.X / curSpd) * maxSpd
								b.Vel.Y = (b.Vel.Y / curSpd) * maxSpd
							}
						}
					} else {
						if effImA > 0 {
							a.Vel.X -= nx * imp * effImA
							a.Vel.Y -= ny * imp * effImA
						}
						if effImB > 0 {
							b.Vel.X += nx * imp * effImB
							b.Vel.Y += ny * imp * effImB
						}
					}
				}
			}
		}

		// Re-clamp any displaced mobile unit inside arena bounds and clear of solid env rocks.
		for k := 0; k < n; k++ {
			if !moved[k] {
				continue
			}
			moved[k] = false
			u := list[k]
			rad := radii[k]
			if hasEnv && (!u.IsBase || u.Speed > 0) {
				r.pushUnitClearOfSolidEnvLocked(u, rad)
			}
			if hasWorld {
				edgePad := math.Max(28.0, rad+4.0)
				if u.Pos.X < edgePad {
					u.Pos.X = edgePad
					if u.Vel.X < 0 {
						u.Vel.X = 0
					}
				} else if u.Pos.X > r.world.ArenaWidth-edgePad {
					u.Pos.X = r.world.ArenaWidth - edgePad
					if u.Vel.X > 0 {
						u.Vel.X = 0
					}
				}
				if u.Pos.Y < edgePad {
					u.Pos.Y = edgePad
					if u.Vel.Y < 0 {
						u.Vel.Y = 0
					}
				} else if u.Pos.Y > r.world.ArenaHeight-edgePad {
					u.Pos.Y = r.world.ArenaHeight - edgePad
					if u.Vel.Y > 0 {
						u.Vel.Y = 0
					}
				}
			}
		}

		if maxPen < sepSlop {
			break
		}
	}
}

func (r *ArenaRoom) pushUnitClearOfSolidEnvLocked(u *Unit, shipR float64) {
	for _, obj := range r.world.Env.Objects {
		if obj == nil || obj.ObjectType == "gas_giant" || obj.ObjectType == "nebula_field" {
			continue
		}
		broadR := obj.BoundingRadius + shipR + 12.0
		dxObj := u.Pos.X - obj.Center.X
		dyObj := u.Pos.Y - obj.Center.Y
		if dxObj*dxObj+dyObj*dyObj > broadR*broadR {
			continue
		}
		for _, c := range obj.Components {
			if c == nil || (!envphysics.IsSolidBlockingComponent(c.Kind) && c.Kind != "rift_core") {
				continue
			}
			minD := c.Radius + shipR
			dx := u.Pos.X - c.Pos.X
			dy := u.Pos.Y - c.Pos.Y
			d2 := dx*dx + dy*dy
			if d2 >= minD*minD {
				continue
			}
			var nx, ny, d float64
			if d2 < 1e-6 {
				nx, ny, d = 1.0, 0.0, 0.0
			} else {
				d = math.Sqrt(d2)
				nx, ny = dx/d, dy/d
			}
			pen := minD - d
			u.Pos.X += nx * pen
			u.Pos.Y += ny * pen
			vn := u.Vel.X*nx + u.Vel.Y*ny
			if vn < 0 {
				u.Vel.X -= vn * nx
				u.Vel.Y -= vn * ny
			}
		}
	}
}

func resolveInitialAmmo(cfg models.SPAUnitConfig) int {
	if cfg.MaxAmmo > 0 {
		return cfg.MaxAmmo
	}
	if cfg.ExtendedStats.InitialOrdnanceCapacity > 0 {
		return cfg.ExtendedStats.InitialOrdnanceCapacity
	}
	return -1
}

func (r *ArenaRoom) stepWeaponsLocked() {
	for _, u := range r.units {
		if u.IsDestroyed || !u.CanFire {
			continue
		}
		if u.ThermalCoolTicks > 0 {
			u.ThermalCoolTicks--
			u.IsFiring = false
			if u.Cooldown > 0 {
				u.Cooldown--
			}
			continue
		}
		if !u.IsFiring && u.SustainedFireTicks > 0 {
			u.SustainedFireTicks--
		}
		if u.Cooldown > 0 {
			u.Cooldown--
			continue
		}
		if !u.IsFiring || u.ProjectileSpeed <= 0 {
			continue
		}
		if u.AmmoRemaining == 0 {
			u.IsFiring = false
			continue
		}
		if u.ExtendedStats.FrontQuadrantWeaponInterlock && !u.UnifiedVitals && u.HullBase > 0 && u.Hull.Front <= u.HullBase*0.25 {
			u.IsFiring = false
			continue
		}

		cd := u.MaxCooldown
		if cd < 1 {
			cd = 1
		}
		u.Cooldown = cd
		if u.AmmoRemaining > 0 {
			u.AmmoRemaining--
		}
		if u.ExtendedStats.DecloakOnActionFlag {
			u.IsStealthed = false
			delaySec := u.ExtendedStats.StealthRecoveryDelaySeconds
			if delaySec <= 0 {
				delaySec = 5.0
			}
			u.DecloakedUntilTick = r.tick + uint64(math.Round(delaySec*TickRateHz))
		}
		if u.ExtendedStats.SustainedFireLimitSeconds > 0 && u.ExtendedStats.BarrelCoolingDurationSeconds > 0 {
			limitTicks := int(math.Round(u.ExtendedStats.SustainedFireLimitSeconds * TickRateHz))
			coolTicks := int(math.Round(u.ExtendedStats.BarrelCoolingDurationSeconds * TickRateHz))
			if limitTicks > 0 && coolTicks > 0 {
				step := u.MaxCooldown
				if step < 1 {
					step = 1
				}
				u.SustainedFireTicks += step
				if u.SustainedFireTicks >= limitTicks {
					u.SustainedFireTicks = 0
					u.ThermalCoolTicks = coolTicks
				}
			}
		}

		launchAngle := u.Angle
		if u.ExtendedStats.WeaponDispersionBloom > 0 {
			maxSpread := clampFloat(u.ExtendedStats.WeaponDispersionBloom*0.05, 0, 0.35)
			launchAngle += (rand.Float64()*2.0 - 1.0) * maxSpread
		}

		var trackingTurn float64
		var targetID string
		if u.ExtendedStats.ProjectileTrackingCapability > 0 && u.CachedTargetID != "" {
			trackingTurn = clampFloat(u.ExtendedStats.ProjectileTrackingCapability*0.03, 0, 0.12)
			targetID = u.CachedTargetID
		}

		r.nextProjSeq++
		muzzle := UnitHitboxRadius(u) * 0.9
		life := 60
		ballisticRange := u.ProjectileRange
		if u.ExtendedStats.MaxRange > 0 && (ballisticRange <= 0 || u.ExtendedStats.MaxRange < ballisticRange) {
			ballisticRange = u.ExtendedStats.MaxRange
		}
		if u.ProjectileSpeed > 0 && ballisticRange > 0 {
			life = int(math.Ceil(ballisticRange / u.ProjectileSpeed))
		}
		start := Vec2{X: u.Pos.X + math.Cos(launchAngle)*muzzle, Y: u.Pos.Y + math.Sin(launchAngle)*muzzle}
		shooterPilotID := u.Brain.PilotID
		if shooterPilotID == 0 {
			shooterPilotID = u.OwnerAdmiralPilotID
		}
		var shooterSeatCmdID int
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			shooterSeatCmdID = r.seats[u.SeatIndex].AICommanderID
		}
		r.projectiles = append(r.projectiles, &Projectile{
			ID:                fmt.Sprintf("p%d", r.nextProjSeq),
			OwnerID:           u.OwnerID,
			ShooterUnitID:     u.ID,
			SeatIndex:         u.SeatIndex,
			ProjType:          u.ProjType,
			CosmeticKitWireID: db.ResolveUnitCosmeticKitWireID(shooterPilotID, shooterSeatCmdID),
			Pos:               start,
			PrevPos:           start,
			JustSpawned:       true,
			Vel:               Vec2{X: math.Cos(launchAngle) * u.ProjectileSpeed, Y: math.Sin(launchAngle) * u.ProjectileSpeed},
			Life:              life,
			Damage:            u.DamagePerShot,
			ShieldPenetration: u.ExtendedStats.ShieldPenetrationFactor,
			TargetUnitID:      targetID,
			TrackingTurnRate:  trackingTurn,
			CryoRadius:        u.CryoRadius,
			CryoDuration:      u.CryoDuration,
			CryoSlow:          u.CryoSlow,
		})
	}
}

func (r *ArenaRoom) stepProjectilesLocked() {
	alive := r.projectiles[:0]
	for _, p := range r.projectiles {
		if p.TrackingTurnRate > 0 && p.TargetUnitID != "" {
			if tgt, ok := r.units[p.TargetUnitID]; ok && !tgt.IsDestroyed && !tgt.IsStealthed && tgt.SeatIndex != p.SeatIndex {
				spd := math.Hypot(p.Vel.X, p.Vel.Y)
				if spd > 1e-4 {
					curAngle := math.Atan2(p.Vel.Y, p.Vel.X)
					desired := math.Atan2(tgt.Pos.Y-p.Pos.Y, tgt.Pos.X-p.Pos.X)
					nextAngle := rotateTowards(curAngle, desired, p.TrackingTurnRate)
					p.Vel.X = math.Cos(nextAngle) * spd
					p.Vel.Y = math.Sin(nextAngle) * spd
				}
			}
		}
		p.PrevPos = p.Pos
		p.Pos.X += p.Vel.X
		p.Pos.Y += p.Vel.Y
		p.Life--

		blocked, _, hitPos := ApplyProjectileEnvPhysicsSwept(p.PrevPos, p, r.world)
		if blocked {
			if p.ProjType == "cryo" {
				r.detonateCryoLocked(p, hitPos)
			}
			continue
		}

		hit := false
		minX, maxX := p.PrevPos.X, p.Pos.X
		if minX > maxX {
			minX, maxX = maxX, minX
		}
		minY, maxY := p.PrevPos.Y, p.Pos.Y
		if minY > maxY {
			minY, maxY = maxY, minY
		}
		for seatIdx := int8(0); seatIdx < MaxSeats && !hit; seatIdx++ {
			if seatIdx == p.SeatIndex {
				continue
			}
			for _, t := range r.unitsBySeatScratch[seatIdx] {
				if t.IsDestroyed {
					continue
				}
				rad := UnitHitboxRadius(t)
				if t.Pos.X+rad < minX || t.Pos.X-rad > maxX || t.Pos.Y+rad < minY || t.Pos.Y-rad > maxY {
					continue
				}
				if segmentPointDistSq(p.PrevPos, p.Pos, t.Pos) > rad*rad {
					continue
				}
				if p.ProjType == "cryo" {
					r.detonateCryoLocked(p, t.Pos)
				}
				t.LastAttackerID = p.ShooterUnitID
				t.LastAttackerSeat = p.SeatIndex
				t.LastAttackedTick = r.tick
				if t.IsBase {
					if r.tick > t.LastDamagedTick+3*TickRateHz {
						r.pushEventLocked(SpacePiratesArena.ArenaEventKindBaseUnderAttack, p.SeatIndex, t.SeatIndex, t.Pos, 0, SpacePiratesArena.ResourceTypeNone, "BASE UNDER ATTACK")
					}
				}
				var shieldBroken bool
				if isResourceHealthBase(t) {
					r.applyBaseRaidDamageLocked(t, p.Damage, p.SeatIndex, p.PrevPos)
				} else {
					_, shieldBroken = ApplyDamageWithPenetration(t, p.PrevPos, p.Damage, p.ShieldPenetration, r.tick)
				}
				if shieldBroken && !t.IsBase {
					r.emitSemanticTelemetryLocked(models.TriggerQuadrantShieldBroken, t.SeatIndex, t.SeatIndex != p.SeatIndex && r.seats[p.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman)
				}
				r.checkFlagshipCriticalTelemetryLocked(t)
				hit = true
				break
			}
		}
		if hit {
			continue
		}
		if p.Life <= 0 || p.Pos.X < -40 || p.Pos.Y < -40 || p.Pos.X > r.world.ArenaWidth+40 || p.Pos.Y > r.world.ArenaHeight+40 {
			if p.ProjType == "cryo" && p.Life <= 0 {
				r.detonateCryoLocked(p, p.Pos)
			}
			continue
		}
		p.JustSpawned = false
		alive = append(alive, p)
	}
	r.projectiles = alive
}

func (r *ArenaRoom) detonateCryoLocked(p *Projectile, pos Vec2) {
	if p.CryoRadius <= 0 {
		return
	}
	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	r.world.SpawnCryoCloud(p.OwnerID, p.SeatIndex, pos, p.CryoRadius, p.CryoDuration, p.CryoSlow, p.Damage*tuning.CryoDamageMult)
}

func (r *ArenaRoom) stepCryoDamageLocked() {
	if len(r.world.CryoClouds) == 0 {
		return
	}
	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	for _, cl := range r.world.CryoClouds {
		if cl.DamagePerTick <= 0 {
			continue
		}
		rSq := cl.Radius * cl.Radius
		for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
			if seatIdx == cl.SeatIndex {
				continue
			}
			for _, u := range r.unitsBySeatScratch[seatIdx] {
				if u.IsDestroyed {
					continue
				}
				dx := u.Pos.X - cl.Pos.X
				dy := u.Pos.Y - cl.Pos.Y
				if dx*dx+dy*dy <= rSq {
					dmg := cl.DamagePerTick
					if u.IsBase {
						dmg *= tuning.CryoBaseDamageMult
					}
					u.LastAttackerSeat = cl.SeatIndex
					if isResourceHealthBase(u) {
						r.applyBaseRaidDamageLocked(u, dmg, cl.SeatIndex, cl.Pos)
					} else {
						ApplyDamage(u, cl.Pos, dmg, r.tick)
					}
					r.checkFlagshipCriticalTelemetryLocked(u)
				}
			}
		}
	}
}

// isResourceHealthBase returns true for stationary Bases whose health is represented strictly
// by held resource (no shield/hull pool). Flagships retain normal shield/hull vitals.
func isResourceHealthBase(u *Unit) bool {
	return u != nil && u.IsBase && u.UnitType != "flagship"
}

// applyBaseRaidDamageLocked accumulates damage against a resource-health base and ejects
// green (admin-configured) cargo boxes whenever BaseRaidDamagePerDrop is crossed until
// the base runs out of funds, at which point the base is destroyed.
func (r *ArenaRoom) applyBaseRaidDamageLocked(base *Unit, damage float64, attackerSeat int8, sourcePos Vec2) {
	if base == nil || base.IsDestroyed || damage <= 0 || base.SeatIndex < 0 || int(base.SeatIndex) >= MaxSeats {
		return
	}
	s := &r.seats[base.SeatIndex]

	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	threshold := rules.BaseRaidDamagePerDrop
	dropVal := rules.BaseRaidCargoValue
	boxColor := rules.CargoBoxColorHex
	if threshold <= 0 {
		threshold = 1500.0
	}
	if dropVal <= 0 {
		dropVal = 250
	}
	base.LastDamagedTick = r.tick
	s.BaseRaidDamageAccum += damage
	ttl := int(math.Round(r.config.Ruleset.CargoDropTTLSec * TickRateHz))
	baseR := UnitHitboxRadius(base)
	outAng := math.Atan2(sourcePos.Y-base.Pos.Y, sourcePos.X-base.Pos.X)

	for s.BaseRaidDamageAccum >= threshold {
		s.BaseRaidDamageAccum -= threshold
		if s.ResourceCurrent <= 0 {
			break
		}
		amt := dropVal
		if amt > s.ResourceCurrent {
			amt = s.ResourceCurrent
		}
		s.ResourceCurrent -= amt
		ejectDist := baseR + 48.0
		ejectPos := Vec2{
			X: base.Pos.X + math.Cos(outAng)*ejectDist,
			Y: base.Pos.Y + math.Sin(outAng)*ejectDist,
		}
		drop := r.world.SpawnCargoDrop(ejectPos, amt, "", SpacePiratesArena.ResourceTypeNone, base.SeatIndex, ttl)
		if drop != nil {
			drop.ColorHex = boxColor
			r.pushEventLocked(SpacePiratesArena.ArenaEventKindCargoDropped, base.SeatIndex, attackerSeat, ejectPos, amt, SpacePiratesArena.ResourceTypeNone, fmt.Sprintf("BASE RAIDED $%d", amt))
		}
		outAng += 0.45
	}

	base.UnifiedShield = 0
	base.ShieldBase = 0
	base.UnifiedHull = float64(s.ResourceCurrent)
	if s.ResourceCurrent <= 0 {
		s.ResourceCurrent = 0
		base.UnifiedHull = 0
		base.IsDestroyed = true
	}
}

// syncResourceHealthBasesLocked keeps each stationary base's UnifiedHull synced to its seat's
// held resource so HUD bars and snapshots always reflect current funds (and 0 shield).
func (r *ArenaRoom) syncResourceHealthBasesLocked() {
	for i := 0; i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.BaseUnitID == "" {
			continue
		}
		base := r.units[s.BaseUnitID]
		if !isResourceHealthBase(base) || base.IsDestroyed {
			continue
		}
		base.ShieldBase = 0
		base.UnifiedShield = 0
		base.HullBase = float64(s.ResourceMax)
		base.UnifiedHull = float64(s.ResourceCurrent)
	}
}

// deferFleetToBaseDefenseLocked switches all surviving mobile faction combat units to base defense
// when their Flagship is destroyed in Base Defense mode (leaving harvesters and repair units on duty).
func (r *ArenaRoom) deferFleetToBaseDefenseLocked(seatIdx int8) {
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != seatIdx {
			continue
		}
		if u.IsHarvester || isRepairUnit(u) {
			continue
		}
		u.ForceBaseDefense = true
		u.Doctrine = "base"
		u.DoctrineTargetRef = "ally"
		u.CachedTargetID = ""
		u.NextTargetEvalTick = 0
	}
}

// cleanupDestroyedLocked removes dead units, drops stealable cargo pods, credits kills/losses, and flags dead bases.
func (r *ArenaRoom) cleanupDestroyedLocked() {
	ttl := int(math.Round(r.config.Ruleset.CargoDropTTLSec * TickRateHz))
	var boxColor string
	leaderLost := false
	var affectedPilotSquads map[squadKey]*Unit
	for id, u := range r.units {
		if !u.IsDestroyed {
			continue
		}
		if u.IsSquadLeader && u.SquadID > 0 {
			leaderLost = true
		}
		if u.Brain.Hydrated && u.SquadID > 0 && !u.IsBase {
			if affectedPilotSquads == nil {
				affectedPilotSquads = make(map[squadKey]*Unit, 4)
			}
			affectedPilotSquads[squadKey{seat: u.SeatIndex, squadID: u.SquadID}] = u
		}
		if u.IsHarvester && u.CargoHeld > 0 && r.config.Ruleset.CargoDropPct > 0 {
			dropAmt := int32(math.Round(float64(u.CargoHeld) * r.config.Ruleset.CargoDropPct))
			if dropAmt > 0 {
				if boxColor == "" {
					boxColor = r.effectiveRulesLocked(r.activeGameModeLocked()).CargoBoxColorHex
				}
				drop := r.world.SpawnCargoDrop(u.Pos, dropAmt, "", SpacePiratesArena.ResourceTypeNone, u.SeatIndex, ttl)
				if drop != nil {
					drop.ColorHex = boxColor
					r.pushEventLocked(SpacePiratesArena.ArenaEventKindCargoDropped, u.SeatIndex, u.LastAttackerSeat, u.Pos, dropAmt, SpacePiratesArena.ResourceTypeNone, fmt.Sprintf("CARGO DROPPED $%d", dropAmt))
				}
			}
		}
		if u.IsHarvester {
			r.emitSemanticTelemetryLocked(models.TriggerHarvesterWiped, u.SeatIndex, r.seats[u.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman)
		}
		if u.SeatIndex >= 0 && u.SeatIndex < MaxSeats && !u.IsBase {
			r.seats[u.SeatIndex].Losses++
		}
		if k := u.LastAttackerSeat; k >= 0 && k < MaxSeats && k != u.SeatIndex && !u.IsBase {
			r.seats[k].Kills++
		}
		if u.LastAttackerID != "" && !u.IsBase {
			if killer := r.units[u.LastAttackerID]; killer != nil && !killer.IsDestroyed && killer.SeatIndex != u.SeatIndex {
				killer.LastKillTick = r.tick
			}
		}
		if u.IsBase && u.SeatIndex >= 0 && u.SeatIndex < MaxSeats {
			s := &r.seats[u.SeatIndex]
			if s.FlagshipUnitID != "" && u.ID == s.FlagshipUnitID {
				s.FlagshipAlive = false
				r.markStaticDirtyLocked()
				if s.BaseUnitID == u.ID {
					s.BaseAlive = false
				} else if r.activeGameModeLocked().Rules.FlagshipLossDefersToBase && s.BaseAlive {
					// Flagship lost while Base stands: remaining fleet defers to Base defense; deploys locked.
					r.deferFleetToBaseDefenseLocked(u.SeatIndex)
					r.pushEventLocked(SpacePiratesArena.ArenaEventKindBaseUnderAttack, u.LastAttackerSeat, u.SeatIndex, u.Pos, 0, SpacePiratesArena.ResourceTypeNone, "FLAGSHIP LOST — DEFEND BASE")
				}
			} else {
				s.BaseAlive = false
			}
		}
		delete(r.units, id)
	}
	if len(affectedPilotSquads) > 0 {
		for key, deadUnit := range affectedPilotSquads {
			survivors := make([]*Unit, 0, 5)
			for _, candidate := range r.units {
				if candidate != nil && !candidate.IsDestroyed && !candidate.IsBase &&
					candidate.SeatIndex == key.seat && candidate.SquadID == key.squadID {
					survivors = append(survivors, candidate)
				}
			}
			if HandlePilotDeathAndSuccession(deadUnit, survivors, &r.config.PilotCatalog) {
				r.stateDirty = true
			}
		}
	}
	if leaderLost && promoteOrphanedSquadLeadersMap(r.units) {
		r.stateDirty = true
	}
}

func (r *ArenaRoom) checkEliminationsAndVictoryLocked() {
	if r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	var shipCounts [MaxSeats]int
	for _, u := range r.units {
		if !u.IsDestroyed && !u.IsBase && u.SeatIndex >= 0 && u.SeatIndex < MaxSeats {
			shipCounts[u.SeatIndex]++
		}
	}

	mode := r.activeGameModeLocked()
	win := r.effectiveWinConditionsLocked(mode)
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.Kind == SpacePiratesArena.SeatKindClosed || s.Eliminated || s.ResourceMax == 0 {
			continue
		}
		if win.EnableBaseDestructionVictory && !s.BaseAlive {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBaseDestroyed)
			continue
		}
		if win.EnableFlagshipEliminationVictory && s.HasFlagship && !s.FlagshipAlive {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBaseDestroyed)
			continue
		}
		if mode.Rules.FlagshipLossLocksDeploy && s.HasFlagship && !s.FlagshipAlive && shipCounts[i] == 0 {
			// Flagship is gone (no more deploys) and all remaining faction units are wiped out -> player loses;
			// derelict base remains raidable if it still holds funds.
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBankruptNoUnits)
			continue
		}
		if win.EnableBankruptcyElimination && shipCounts[i] == 0 && s.ResourceCurrent < s.MinDeployCost {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBankruptNoUnits)
		}
	}

	if r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	alive := make([]int8, 0, MaxSeats)
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.Kind != SpacePiratesArena.SeatKindClosed && s.ResourceMax > 0 && !s.Eliminated {
			alive = append(alive, i)
		}
	}
	if len(alive) == 1 {
		r.finishMatchLocked(alive[0], SpacePiratesArena.WinReasonLastCommanderStanding)
	} else if len(alive) == 0 {
		r.finishMatchLocked(-1, SpacePiratesArena.WinReasonLastCommanderStanding)
	}
}

func (r *ArenaRoom) eliminateSeatLocked(seatIdx int8, reason SpacePiratesArena.EliminationReason) {
	s := &r.seats[seatIdx]
	if s.Eliminated {
		return
	}
	keepDerelictBase := r.skirmishMode == SpacePiratesArena.SkirmishModeBaseDefense &&
		reason != SpacePiratesArena.EliminationReasonBaseDestroyed &&
		s.BaseAlive && s.ResourceCurrent > 0
	s.Eliminated = true
	s.EliminationReason = reason
	s.FlagshipAlive = false
	if !keepDerelictBase {
		s.BaseAlive = false
	}
	r.markStaticDirtyLocked()

	// Remaining fleet scuttles; harvesters spill their cargo as stealable dollar pods
	ttl := int(math.Round(r.config.Ruleset.CargoDropTTLSec * TickRateHz))
	var boxColor string
	var basePos Vec2
	for id, u := range r.units {
		if u.SeatIndex != seatIdx {
			continue
		}
		if u.IsBase {
			basePos = u.Pos
			if keepDerelictBase && id == s.BaseUnitID && isResourceHealthBase(u) {
				continue
			}
		}
		if u.IsHarvester && u.CargoHeld > 0 {
			if boxColor == "" {
				boxColor = r.effectiveRulesLocked(r.activeGameModeLocked()).CargoBoxColorHex
			}
			if drop := r.world.SpawnCargoDrop(u.Pos, u.CargoHeld, "", SpacePiratesArena.ResourceTypeNone, seatIdx, ttl); drop != nil {
				drop.ColorHex = boxColor
			}
		}
		delete(r.units, id)
	}
	if basePos == (Vec2{}) {
		tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
		basePos = r.world.SeatAnchor(seatIdx, tuning.CornerBaseMargin)
	}
	label := "ELIMINATED"
	switch reason {
	case SpacePiratesArena.EliminationReasonBaseDestroyed:
		label = "BASE DESTROYED"
	case SpacePiratesArena.EliminationReasonBankruptNoUnits:
		label = "FLEET WIPED"
	case SpacePiratesArena.EliminationReasonForfeit:
		label = "FORFEIT"
	}
	r.pushEventLocked(SpacePiratesArena.ArenaEventKindSeatEliminated, seatIdx, -1, basePos, 0, SpacePiratesArena.ResourceTypeNone, label)
}

func (r *ArenaRoom) finishMatchLocked(winner int8, reason SpacePiratesArena.WinReason) {
	if r.phase == SpacePiratesArena.MatchPhaseFinished {
		return
	}
	if r.phase == SpacePiratesArena.MatchPhaseActive && r.tick > r.matchStartTick {
		r.finalElapsedTicks = r.tick - r.matchStartTick
	} else {
		r.finalElapsedTicks = 0
	}
	r.phase = SpacePiratesArena.MatchPhaseFinished
	r.winnerSeat = winner
	r.winReason = reason
	r.mapChangedInFinished = false
	if winner >= 0 && int(winner) < MaxSeats {
		r.seats[winner].SeriesWins++
	}
	r.projectiles = r.projectiles[:0]
	for _, u := range r.units {
		u.IsFiring = false
	}
	log.Printf("🏁 Arena[%s] round %d finished: winner seat %d (reason %d)", r.roomID, r.roundNumber, winner, reason)

	// Record campaign mission victory & unlock rewards asynchronously (never block the 60Hz tick loop)
	if r.campaignMission != nil && winner >= 0 && int(winner) < MaxSeats {
		winSeat := r.seats[winner]
		if winSeat.Kind == SpacePiratesArena.SeatKindHuman && winSeat.PlayerID > 0 {
			missionCopy := *r.campaignMission
			playerID := winSeat.PlayerID
			var elapsedSec int
			if r.tick > r.matchStartTick {
				elapsedSec = int((r.tick - r.matchStartTick) / TickRateHz)
			}
			reasonStr := "last_commander_standing"
			if reason == SpacePiratesArena.WinReasonResourceGoalReached {
				reasonStr = "resource_goal_reached"
			} else if reason == SpacePiratesArena.WinReasonTimeLimitReached {
				reasonStr = "time_limit_reached"
			}
			score := models.MissionBestScore{
				ElapsedSec:     elapsedSec,
				Kills:          int(winSeat.Kills),
				Losses:         int(winSeat.Losses),
				TotalHarvested: int(winSeat.TotalHarvested),
				TotalStolen:    int(winSeat.TotalStolen),
				WinReason:      reasonStr,
			}
			if db.Conn != nil {
				go func() {
					res, err := db.RecordMissionVictoryAndGrantUnlocks(playerID, missionCopy, score)
					if err != nil {
						log.Printf("⚠️ Campaign[%s] failed to persist victory for player %d mission %d: %v", r.roomID, playerID, missionCopy.ID, err)
						return
					}
					r.mu.Lock()
					r.campaignResult = &res
					r.mu.Unlock()
				}()
			} else {
				res := models.CompleteMissionResult{
					MissionID:            missionCopy.ID,
					Victory:              true,
					NewlyUnlockedClasses: append([]string(nil), missionCopy.RewardUnitClassIDs...),
					AllUnlockedClasses:   append([]string(nil), missionCopy.RewardUnitClassIDs...),
					Score:                score,
				}
				r.campaignResult = &res
			}
		}
	}
}

// --- EVENTS & ENCODING ---

func (r *ArenaRoom) pushEventLocked(kind SpacePiratesArena.ArenaEventKind, seat, target int8, pos Vec2, amount int32, res SpacePiratesArena.ResourceType, label string) {
	r.nextEventID++
	r.events = append(r.events, ArenaEvent{
		EventID:         r.nextEventID,
		Kind:            kind,
		SeatIndex:       seat,
		TargetSeatIndex: target,
		Pos:             pos,
		Amount:          amount,
		ResourceType:    res,
		Label:           label,
		ExpiresAtTick:   r.tick + eventTTLTicks,
	})
}

func (r *ArenaRoom) pruneEventsLocked() {
	kept := r.events[:0]
	for _, ev := range r.events {
		if ev.ExpiresAtTick >= r.tick {
			kept = append(kept, ev)
		}
	}
	r.events = kept

	keptComms := r.commsEvents[:0]
	for _, ce := range r.commsEvents {
		if ce.ExpiresAtTick >= r.tick {
			keptComms = append(keptComms, ce)
		}
	}
	r.commsEvents = keptComms
}

// --- SEMANTIC TELEMETRY HOOKS & SERVER-SIDE BARK ARBITER ---

func (r *ArenaRoom) primaryHumanSeatLocked() int8 {
	if r.hostSeat >= 0 && int(r.hostSeat) < MaxSeats && r.seats[r.hostSeat].Occupied && r.seats[r.hostSeat].Kind == SpacePiratesArena.SeatKindHuman {
		return r.hostSeat
	}
	for i := int8(0); i < MaxSeats; i++ {
		if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindHuman {
			return i
		}
	}
	return -1
}

func (r *ArenaRoom) primaryEnemyCommanderLocked() (int, int) {
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindAI && (r.seats[i].AICommanderID > 0 || r.seats[i].CharacterID > 0) {
			return r.seats[i].AICommanderID, r.seats[i].CharacterID
		}
	}
	return 0, 0
}

func (r *ArenaRoom) emitSemanticTelemetryLocked(triggerKey string, subjectSeat int8, preferAlly bool) {
	if r.barkArbiter == nil || r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	cmdID := 0
	charID := 0
	humanIdx := r.primaryHumanSeatLocked()

	if preferAlly {
		allySeat := subjectSeat
		if allySeat < 0 || int(allySeat) >= MaxSeats || r.seats[allySeat].Kind != SpacePiratesArena.SeatKindHuman {
			allySeat = humanIdx
		}
		if allySeat >= 0 && int(allySeat) < MaxSeats && r.seats[allySeat].Occupied {
			cmdID = r.seats[allySeat].AICommanderID
			charID = r.seats[allySeat].CharacterID
		} else {
			// All-bot showcase match: fall back to an active AI commander
			preferAlly = false
		}
	}

	if !preferAlly {
		if subjectSeat >= 0 && int(subjectSeat) < MaxSeats && r.seats[subjectSeat].Kind == SpacePiratesArena.SeatKindAI {
			cmdID = r.seats[subjectSeat].AICommanderID
			charID = r.seats[subjectSeat].CharacterID
		}
		if cmdID <= 0 && charID <= 0 {
			cmdID, charID = r.primaryEnemyCommanderLocked()
		}
	}

	ev, ok := r.barkArbiter.EvaluateForIdentity(triggerKey, cmdID, charID, 0, preferAlly, r.tick)
	if !ok && preferAlly {
		// Fallback to enemy commander commentary if no ally bark is eligible
		enemyCmdID, enemyCharID := r.primaryEnemyCommanderLocked()
		ev, ok = r.barkArbiter.EvaluateForIdentity(triggerKey, enemyCmdID, enemyCharID, 0, false, r.tick)
	}
	if !ok {
		return
	}
	r.nextCommsID++
	ev.EventID = r.nextCommsID
	ev.ExpiresAtTick = r.tick + commsEventTTLTicks
	r.commsEvents = append(r.commsEvents, ev)
	r.stateDirty = true
}

func (r *ArenaRoom) checkFlagshipCriticalTelemetryLocked(u *Unit) {
	if u == nil || u.IsDestroyed || (!u.IsBase && !u.IsCommandShip) {
		return
	}
	if u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats || r.flagshipCritSent[u.SeatIndex] {
		return
	}
	if u.HullBase <= 0 {
		return
	}
	var hullRatio float64
	if u.UnifiedVitals {
		hullRatio = u.UnifiedHull / u.HullBase
	} else {
		minHull := math.Min(math.Min(u.Hull.Front, u.Hull.Rear), math.Min(u.Hull.Port, u.Hull.Starboard))
		hullRatio = minHull / u.HullBase
	}
	if hullRatio <= 0.35 {
		r.flagshipCritSent[u.SeatIndex] = true
		r.emitSemanticTelemetryLocked(models.TriggerFlagshipHullCritical, u.SeatIndex, r.seats[u.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman)
	}
}

func (r *ArenaRoom) checkDockingUnderFireTelemetryLocked() {
	if r.tick%30 != 0 || r.barkArbiter == nil {
		return
	}
	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	spawns := r.world.ResolveSeatAnchors(tuning.CornerBaseMargin)
	offloadR := r.config.Ruleset.BaseOffloadRadius
	if offloadR <= 0 {
		offloadR = 135.0
	}
	threshold := offloadR * 1.8
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || !u.IsHarvester || u.AIState != "RETURN" {
			continue
		}
		if u.LastAttackedTick == 0 || r.tick > u.LastAttackedTick+3*TickRateHz {
			continue
		}
		if u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats {
			continue
		}
		home := spawns[u.SeatIndex]
		if math.Hypot(u.Pos.X-home.X, u.Pos.Y-home.Y) <= threshold {
			r.emitSemanticTelemetryLocked(models.TriggerDockingUnderFire, u.SeatIndex, r.seats[u.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman)
			return
		}
	}
}

var timerMilestoneSeconds = [...]uint64{60, 150, 240}

func (r *ArenaRoom) checkMatchTimerMilestoneTelemetryLocked() {
	if r.barkArbiter == nil || r.tick <= r.matchStartTick || r.timerMilestoneIdx >= len(timerMilestoneSeconds) {
		return
	}
	elapsedSec := (r.tick - r.matchStartTick) / TickRateHz
	if elapsedSec >= timerMilestoneSeconds[r.timerMilestoneIdx] {
		preferAlly := r.timerMilestoneIdx%2 == 0
		r.timerMilestoneIdx++
		r.emitSemanticTelemetryLocked(models.TriggerMatchTimerMilestone, -1, preferAlly)
	}
}

func (r *ArenaRoom) buildSnapshotLocked(
	kind SpacePiratesArena.SnapshotKind,
	newEnvObjs []*envphysics.ActiveEnvObject,
	removedEnvIDs []uint32,
) ServerStateSnapshot {
	var elapsed uint64
	if r.phase == SpacePiratesArena.MatchPhaseActive {
		if r.tick > r.matchStartTick {
			elapsed = r.tick - r.matchStartTick
		}
	} else if r.phase == SpacePiratesArena.MatchPhaseFinished {
		elapsed = r.finalElapsedTicks
	}
	cd := r.countdownTicks
	if cd < 0 {
		cd = 0
	}
	if cd > 65535 {
		cd = 65535
	}
	maxUnits := r.effectiveMaxUnitsLocked()
	if maxUnits > 65535 {
		maxUnits = 65535
	}
	var remainingSec float32 = -1
	if limit := r.effectiveMatchTimeLimitSecLocked(); limit > 0 {
		rem := float64(limit) - float64(elapsed)/TickRateHz
		if rem < 0 {
			rem = 0
		}
		remainingSec = float32(rem)
	}
	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	return ServerStateSnapshot{
		Tick:                  r.tick,
		RoomID:                r.roomID,
		MatchMode:             r.matchMode,
		Phase:                 r.phase,
		CountdownTicks:        uint16(cd),
		ElapsedTicks:          elapsed,
		WinnerSeatIndex:       r.winnerSeat,
		WinReason:             r.winReason,
		MaxResourceMeter:      r.effectiveMaxResourceMeterLocked(),
		MaxActiveUnitsPerSeat: uint16(maxUnits),
		MapID:                 r.mapID,
		MatchTimeRemainingSec: remainingSec,
		HostSeatIndex:         r.hostSeat,
		RoundNumber:           r.roundNumber,
		AllowInstantRematch:   r.config.Ruleset.AllowInstantRematch,
		CornerBaseMargin:      float32(tuning.CornerBaseMargin),
		World:                 r.world,
		Units:                 r.units,
		Projectiles:           r.projectiles,
		Seats:                 r.seats,
		Events:                r.events,
		CommsEvents:           r.commsEvents,
		CampaignMissionID:     r.campaignMissionID,
		SkirmishMode:          r.skirmishMode,
		BGMTrack:              r.bgmTrack,
		ReadyCountdownSec:     r.readyCountdownSecLocked(),
		GameModeKey:           r.activeGameModeLocked().ModeKey,
		HostPlayerID:          r.hostPlayerID,
		RoomOpen:              r.roomOpen,
		SnapshotKind:          kind,
		UnitTypeTable:         r.unitTypeTable,
		UnitTypeIndex:         r.unitTypeIndex,
		NewEnvObjects:         newEnvObjs,
		RemovedEnvIDs:         removedEnvIDs,
	}
}

func (r *ArenaRoom) encodeLocked() []byte {
	return r.codec.EncodeServerState(r.buildSnapshotLocked(SpacePiratesArena.SnapshotKindFull, nil, nil))
}

func (r *ArenaRoom) encodeDeltaLocked(newEnvObjs []*envphysics.ActiveEnvObject, removedEnvIDs []uint32) []byte {
	return r.codec.EncodeServerState(r.buildSnapshotLocked(SpacePiratesArena.SnapshotKindDelta, newEnvObjs, removedEnvIDs))
}

func segmentPointDistSq(a, b, p Vec2) float64 {
	abx, aby := b.X-a.X, b.Y-a.Y
	l2 := abx*abx + aby*aby
	if l2 < 1e-9 {
		dx, dy := p.X-a.X, p.Y-a.Y
		return dx*dx + dy*dy
	}
	t := ((p.X-a.X)*abx + (p.Y-a.Y)*aby) / l2
	t = clampFloat(t, 0, 1)
	dx := p.X - (a.X + abx*t)
	dy := p.Y - (a.Y + aby*t)
	return dx*dx + dy*dy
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
