package spacePiratesArena

import (
	"log"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"space-pirates-arena-server/internal/auth"
	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/spacePiratesArena/practice"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"

	"github.com/gorilla/websocket"
)

var arenaUpgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 16384,
	CheckOrigin:     func(r *http.Request) bool { return true },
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
	// 5s ping cadence keeps smoothedRttTicks fresh as WAN conditions change (2B control frame).
	wsWriteWait        = 5 * time.Second
	wsPongWait         = 35 * time.Second
	wsPingInterval     = 5 * time.Second
	wsInitialPingDelay = 1 * time.Second
	wsReadLimit        = 64 * 1024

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

	if r.matchMode == ModePractice && authPlayerID > 0 {
		_, _ = db.WarmPlayerCosmeticsCache(authPlayerID)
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
	isNonHost := r.hostPlayerID > 0 && authPlayerID != r.hostPlayerID
	if r.matchMode == "pve" &&
		(isNonHost || (r.campaignPlayerID > 0 && authPlayerID != r.campaignPlayerID)) {
		r.mu.Unlock()
		_ = conn.SetWriteDeadline(time.Now().Add(time.Second))
		_ = conn.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(WSCloseCodeRoomLocked, "room_locked"))
		_ = conn.Close()
		return
	}
	if r.matchMode == ModePractice && isNonHost {
		practiceGuestFull := r.seats[practiceGuestSeat].Occupied &&
			r.seats[practiceGuestSeat].Kind == SpacePiratesArena.SeatKindHuman &&
			r.seats[practiceGuestSeat].PlayerID != authPlayerID &&
			r.seatConn[practiceGuestSeat] != nil
		if !r.roomOpen || r.hostClient == nil || practiceGuestFull {
			reason := "room_locked"
			if r.roomOpen && r.hostClient == nil {
				reason = "waiting_for_host"
			}
			r.mu.Unlock()
			_ = conn.SetWriteDeadline(time.Now().Add(time.Second))
			_ = conn.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(WSCloseCodeRoomLocked, reason))
			_ = conn.Close()
			return
		}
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
	if r.IsPracticeModeLocked() && isNonHost {
		r.seatPracticeGuestLocked(client)
	}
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
		retainSoloHostGrace := isDisconnectingHost && (r.matchMode == "pve" || r.matchMode == ModePractice) && len(r.clients) == 0
		if retainSoloHostGrace {
			// Keep solo PvE / Practice room & host seat alive during transient WS drops;
			// reapIfStillEmpty reclaims after pveHostReconnectGraceTicks (15s), while CloseRoom tears down immediately.
			r.hostClient = nil
			for i := 0; i < MaxSeats; i++ {
				if r.seatConn[i] == client {
					r.seatConn[i] = nil
				}
			}
			r.emptyTicks = 0
		} else if r.IsPracticeModeLocked() && r.hostPlayerID > 0 && !isDisconnectingHost {
			r.vacatePracticeGuestLocked(client)
		} else if r.matchMode == ModePractice && len(r.clients) == 0 {
			// Unowned Practice room tears down cleanly on disconnect with zero forfeit penalties
			r.hostClient = nil
			for i := 0; i < MaxSeats; i++ {
				if r.seatConn[i] == client {
					r.seatConn[i] = nil
				}
			}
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
		if isDisconnectingHost && !retainSoloHostGrace {
			closeReason = "host_left"
			evicted, shouldStop = r.closeRoomLocked()
		} else if !retainSoloHostGrace {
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

	case SpacePiratesArena.ClientActionTypeSetLobbyDuelLoadout:
		if client.authPlayerID <= 0 {
			return
		}
		r.mu.Lock()
		isHostAiTarget := act.SeatIndex >= 0 && int(act.SeatIndex) < MaxSeats &&
			r.canControlRoomLocked(client) &&
			r.seats[act.SeatIndex].Kind == SpacePiratesArena.SeatKindAI
		r.mu.Unlock()

		parsed := make([]models.SPAModeUnitSlot, 0, len(act.DuelSlots))
		pilotIDs := make([]int, 0, len(act.DuelSlots))
		for _, slot := range act.DuelSlots {
			cls := strings.TrimSpace(slot.UnitTemplateID)
			if cls == "" {
				continue
			}
			pid := 0
			if rawPID := strings.TrimSpace(slot.PilotID); rawPID != "" {
				if n, err := strconv.Atoi(rawPID); err == nil && n > 0 {
					pid = n
					pilotIDs = append(pilotIDs, n)
				}
			}
			parsed = append(parsed, models.SPAModeUnitSlot{
				UnitClass: cls,
				PilotID:   pid,
			})
			if len(parsed) >= 5 {
				break
			}
		}
		// Validate pilot ownership strictly outside r.mu so the 60Hz tick never blocks on PostgreSQL.
		if !isHostAiTarget && len(pilotIDs) > 0 && db.Conn != nil {
			if err := db.VerifyPlayerOwnsPilots(client.authPlayerID, pilotIDs); err != nil {
				return
			}
		}
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby {
			targetIdx := r.findSeatByClientLocked(client)
			if isHostAiTarget {
				targetIdx = act.SeatIndex
			}
			validTarget := targetIdx >= 0 && int(targetIdx) < MaxSeats && r.seats[targetIdx].Occupied &&
				((isHostAiTarget && r.seats[targetIdx].Kind == SpacePiratesArena.SeatKindAI) ||
					(!isHostAiTarget && r.seats[targetIdx].Kind == SpacePiratesArena.SeatKindHuman))
			if validTarget {
				rules := r.effectiveRulesLocked(r.activeGameModeLocked())
				maxSlots := rules.DuelMaxSquadSize
				if maxSlots < 1 {
					maxSlots = 1
				} else if maxSlots > 5 {
					maxSlots = 5
				}
				if rules.MatchFormat == "solo_duel" {
					maxSlots = 1
				}
				cleaned := make([]models.SPAModeUnitSlot, 0, maxSlots)
				for _, slot := range parsed {
					if len(cleaned) >= maxSlots {
						break
					}
					cfg, ok := r.config.Units[slot.UnitClass]
					if !ok || !cfg.IsEnabled || cfg.IsBase {
						continue
					}
					if !r.isUnitClassAllowedForSeatLocked(targetIdx, slot.UnitClass) {
						continue
					}
					pid := slot.PilotID
					if !isHostAiTarget && !rules.AllowPlayerPilots {
						pid = 0
					}
					cleaned = append(cleaned, models.SPAModeUnitSlot{
						UnitClass: slot.UnitClass,
						PilotID:   pid,
					})
				}
				r.seats[targetIdx].DuelSlots = cleaned
				if isHostAiTarget {
					r.resetLobbyReadyLocked()
				} else {
					r.seats[targetIdx].IsReady = false
				}
				r.markStaticDirtyLocked()
			}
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
		// Strip/ignore any wire AIDifficulty — AI cadence & tactics come strictly from the Fleet Commander config.
		act.AIDifficulty = SpacePiratesArena.AIDifficultyTactician

		// For PvE/Duel lobbies, verify the host owns the chosen Fleet Commander before locking the room
		// (never run PostgreSQL queries while holding r.mu; Campaign rooms bypass ownership for their boss).
		r.mu.Lock()
		isLobby := r.phase == SpacePiratesArena.MatchPhaseLobby
		isCampaign := r.campaignMission != nil
		canControl := r.canControlRoomLocked(client)
		r.mu.Unlock()
		if !isLobby {
			return
		}
		if act.SeatKind == SpacePiratesArena.SeatKindAI && act.AICommanderID > 0 && canControl && !isCampaign && client.authPlayerID > 0 && db.Conn != nil {
			inv, err := db.GetPlayerPilotInventory(client.authPlayerID)
			if err != nil {
				log.Printf("⚠️ Arena[%s] failed ownership check for host %d / commander %d: %v", r.roomID, client.authPlayerID, act.AICommanderID, err)
				return
			}
			if inv.OwnedCounts[act.AICommanderID] <= 0 {
				log.Printf("🚫 Arena[%s] rejected unowned AI Fleet Commander %d from host %d", r.roomID, act.AICommanderID, client.authPlayerID)
				return
			}
		}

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
				wantKey := "base_defense"
				if act.SkirmishMode == SpacePiratesArena.SkirmishModeFlagshipBattle {
					wantKey = "flagship_battle"
				}
				if m, ok := r.findGameModeLocked(wantKey); ok && m.IsEnabled {
					if r.skirmishMode != act.SkirmishMode || r.gameModeKey != m.ModeKey {
						r.skirmishMode = act.SkirmishMode
						r.gameModeKey = m.ModeKey
						r.enforceMapSeatMaskLocked()
						r.normalizeSeatTeamsForModeLocked()
						r.resetLobbyReadyLocked()
						r.markStaticDirtyLocked()
					}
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
					r.enforceMapSeatMaskLocked()
					r.normalizeSeatTeamsForModeLocked()
					r.resetLobbyReadyLocked()
					r.markStaticDirtyLocked()
				}
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetSeatTeam:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby && r.canControlRoomLocked(client) {
			if r.handleSetSeatTeamLocked(act.SeatIndex, act.TeamID) {
				r.resetLobbyReadyLocked()
				r.markStaticDirtyLocked()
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
		if r.phase == SpacePiratesArena.MatchPhaseLobby && r.canControlRoomLocked(client) && r.countHumansLocked() >= 2 && r.allOccupiedSeatsHaveFleetLocked() && r.hasValidTeamsForStartLocked() {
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
		if r.canControlRoomLocked(client) && r.allHumansReadyLocked() && r.allOccupiedSeatsHaveFleetLocked() && r.hasValidTeamsForStartLocked() {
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
		r.mu.Lock()
		if r.IsPracticeModeLocked() && r.phase == SpacePiratesArena.MatchPhaseActive {
			if idx := r.findSeatByClientLocked(client); idx >= 0 {
				if act.FlagshipNavMode == SpacePiratesArena.FlagshipNavModeHold ||
					act.FlagshipNavMode == SpacePiratesArena.FlagshipNavModeAdvance ||
					act.FlagshipNavMode == SpacePiratesArena.FlagshipNavModeSupport ||
					act.FlagshipNavMode == SpacePiratesArena.FlagshipNavModeEvade {
					r.seats[idx].FlagshipNavMode = act.FlagshipNavMode
					r.stateDirty = true
				}
			}
		}
		r.mu.Unlock()
		return

	case SpacePiratesArena.ClientActionTypeSetFlagshipInput:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseActive || r.phase == SpacePiratesArena.MatchPhaseCountdown {
			if idx := r.findSeatByClientLocked(client); idx >= 0 &&
				r.seats[idx].Kind == SpacePiratesArena.SeatKindHuman &&
				!r.seats[idx].Eliminated &&
				(r.seats[idx].FlagshipAlive ||
					(r.phase == SpacePiratesArena.MatchPhaseCountdown && r.seats[idx].BaseAlive) ||
					r.seatHasManualUnitLocked(idx) ||
					(r.IsPracticeModeLocked() && idx == practicePlayerSeat && r.practiceCtrl != nil && r.practiceCtrl.ControlledEntityID != 0)) {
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
						s.ManualMoveForward = fwd
						s.ManualMoveStrafe = strafe
						s.ManualFire = act.ManualFire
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
		if ((r.matchMode == "pvp" && r.phase == SpacePiratesArena.MatchPhaseLobby) || r.matchMode == ModePractice) && r.isHostLocked(client) {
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

	case SpacePiratesArena.ClientActionTypePracticeInit:
		if client.authPlayerID <= 0 || act.PracticeConfig == nil {
			return
		}
		r.mu.Lock()
		isPractice := r.IsPracticeModeLocked()
		isHost := r.hostPlayerID == 0 || client.authPlayerID == r.hostPlayerID
		cfgSnap := r.config
		curMapID := r.mapID
		r.mu.Unlock()
		if !isPractice || !isHost {
			return
		}
		configReloaded := false
		if db.SPACache.Loaded {
			cfgSnap = db.SnapshotSPAConfig()
			cfgSnap.Ruleset.Tuning = models.NormalizeSPATuningConfig(cfgSnap.Ruleset.Tuning)
			configReloaded = true
		}
		cfg := *act.PracticeConfig
		var prebuiltMapID int
		var prebuiltWorld *WorldState
		if mapID, err := strconv.Atoi(strings.TrimSpace(cfg.MapID)); err == nil && mapID > 0 {
			if !db.CanPlayerAccessMap(client.authPlayerID, mapID) {
				cfg.MapID = ""
			} else if mapID != curMapID {
				// Hydrate Arena/Theatre map world outside r.mu so PostgreSQL queries never stall the 60Hz tick.
				prebuiltMapID = mapID
				prebuiltWorld = NewWorldStateForArenaMap(mapID, cfgSnap.Ruleset.ArenaWidth, cfgSnap.Ruleset.ArenaHeight, cfgSnap.Resources)
			}
		}
		var resolvedLoadout *models.SPAPlayerLoadout
		var resolvedSlot uint8
		if slotNum, err := strconv.Atoi(strings.TrimSpace(cfg.FleetPresetID)); err == nil && slotNum >= 1 && slotNum <= 5 {
			resolvedSlot = uint8(slotNum)
			if l, ok, _ := r.resolvePlayerLoadoutForConfig(client.authPlayerID, resolvedSlot, cfgSnap); ok {
				resolvedLoadout = &l
			}
		} else if cfg.DeployScope == SpacePiratesArena.PracticeDeployScopeFULL_FLEET {
			for trySlot := uint8(1); trySlot <= 5; trySlot++ {
				if l, ok, _ := r.resolvePlayerLoadoutForConfig(client.authPlayerID, trySlot, cfgSnap); ok {
					resolvedSlot = trySlot
					resolvedLoadout = &l
					break
				}
			}
		}
		_, _ = db.WarmPlayerCosmeticsCache(client.authPlayerID)
		r.mu.Lock()
		if r.IsPracticeModeLocked() {
			if configReloaded {
				r.config = cfgSnap
				r.rebuildUnitTypeTableLocked()
			}
			r.seatConn[practicePlayerSeat] = client
			r.InitPracticeWithWorldLocked(client.authPlayerID, client.authUsername, cfg, resolvedLoadout, resolvedSlot, false, prebuiltMapID, prebuiltWorld)
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypePracticeCommand:
		if client.authPlayerID <= 0 || act.PracticeCmd == nil {
			return
		}
		r.mu.Lock()
		isPractice := r.IsPracticeModeLocked()
		isHost := r.hostPlayerID == 0 || client.authPlayerID == r.hostPlayerID
		isGuest := !isHost && r.findSeatByClientLocked(client) == practiceGuestSeat
		cfgSnap := r.config
		curMapID := r.mapID
		r.mu.Unlock()
		if !isPractice || (!isHost && !isGuest) {
			return
		}
		cmd := *act.PracticeCmd
		if isGuest {
			switch cmd.Action {
			case SpacePiratesArena.PracticeActionSWAP_LOADOUT:
				if cmd.RoomConfig == nil {
					return
				}
				unitClass := strings.TrimSpace(cmd.RoomConfig.SoloUnitTemplateID)
				pilotID := practice.ParsePilotID(cmd.RoomConfig.SoloPilotID)
				_, _ = db.WarmPlayerCosmeticsCache(client.authPlayerID)
				r.mu.Lock()
				if r.IsPracticeModeLocked() && r.findSeatByClientLocked(client) == practiceGuestSeat {
					r.swapPracticeGuestUnitLocked(unitClass, pilotID)
				}
				r.mu.Unlock()
			case SpacePiratesArena.PracticeActionRESET_PLAYER:
				r.mu.Lock()
				if r.IsPracticeModeLocked() && r.findSeatByClientLocked(client) == practiceGuestSeat {
					r.resetPracticeGuestLocked()
				}
				r.mu.Unlock()
			}
			return
		}
		configReloaded := false
		if db.SPACache.Loaded &&
			(cmd.Action == SpacePiratesArena.PracticeActionSWAP_LOADOUT ||
				cmd.Action == SpacePiratesArena.PracticeActionSPAWN_WAVE ||
				cmd.Action == SpacePiratesArena.PracticeActionRESET_PLAYER) {
			cfgSnap = db.SnapshotSPAConfig()
			cfgSnap.Ruleset.Tuning = models.NormalizeSPATuningConfig(cfgSnap.Ruleset.Tuning)
			configReloaded = true
		}
		if act.SeatIndex == practiceGuestSeat {
			r.mu.Lock()
			if r.IsPracticeModeLocked() {
				if configReloaded {
					prevMaxUnits := r.effectiveMaxUnitsLocked()
					prevMaxRes := r.effectiveMaxResourceMeterLocked()
					r.config = cfgSnap
					typeTableChanged := r.rebuildUnitTypeTableChangedLocked()
					if typeTableChanged || prevMaxUnits != r.effectiveMaxUnitsLocked() || prevMaxRes != r.effectiveMaxResourceMeterLocked() {
						r.markStaticDirtyLocked()
					}
				}
				ctrl := r.ensurePracticeCtrlLocked()
				switch cmd.Action {
				case SpacePiratesArena.PracticeActionSWAP_LOADOUT:
					if cmd.RoomConfig != nil {
						r.swapPracticeGuestUnitLocked(
							cmd.RoomConfig.SoloUnitTemplateID,
							practice.ParsePilotID(cmd.RoomConfig.SoloPilotID),
						)
					}
				case SpacePiratesArena.PracticeActionSET_SURVIVAL_MODE:
					ctrl.SetGuestSurvivalMode(cmd.SurvivalMode)
					r.stateDirty = true
				case SpacePiratesArena.PracticeActionRESET_PLAYER:
					if configReloaded {
						r.reloadPracticeGuestUnitLocked()
					} else {
						r.resetPracticeGuestLocked()
					}
				}
			}
			r.mu.Unlock()
			return
		}
		var swapLoadout *models.SPAPlayerLoadout
		var swapSlot uint8
		var prebuiltMapID int
		var prebuiltWorld *WorldState
		if cmd.Action == SpacePiratesArena.PracticeActionSWAP_LOADOUT && cmd.RoomConfig != nil {
			rc := *cmd.RoomConfig
			if mapID, err := strconv.Atoi(strings.TrimSpace(rc.MapID)); err == nil && mapID > 0 {
				if !db.CanPlayerAccessMap(client.authPlayerID, mapID) {
					rc.MapID = ""
				} else if mapID != curMapID {
					prebuiltMapID = mapID
					prebuiltWorld = NewWorldStateForArenaMap(mapID, cfgSnap.Ruleset.ArenaWidth, cfgSnap.Ruleset.ArenaHeight, cfgSnap.Resources)
				}
			}
			if slotNum, err := strconv.Atoi(strings.TrimSpace(rc.FleetPresetID)); err == nil && slotNum >= 1 && slotNum <= 5 {
				swapSlot = uint8(slotNum)
				if l, ok, _ := r.resolvePlayerLoadoutForConfig(client.authPlayerID, swapSlot, cfgSnap); ok {
					swapLoadout = &l
				}
			}
			cmd.RoomConfig = &rc
			_, _ = db.WarmPlayerCosmeticsCache(client.authPlayerID)
		}
		r.mu.Lock()
		if r.IsPracticeModeLocked() {
			if configReloaded {
				prevMaxUnits := r.effectiveMaxUnitsLocked()
				prevMaxRes := r.effectiveMaxResourceMeterLocked()
				r.config = cfgSnap
				typeTableChanged := r.rebuildUnitTypeTableChangedLocked()
				// Avoid forcing a Full Sync + client GPU env rebuild on routine SPAWN_WAVE / RESET_PLAYER
				// unless static metadata (unitTypeTable or room caps) actually changed.
				if typeTableChanged || prevMaxUnits != r.effectiveMaxUnitsLocked() || prevMaxRes != r.effectiveMaxResourceMeterLocked() {
					r.markStaticDirtyLocked()
				}
			}
			r.seatConn[practicePlayerSeat] = client
			r.HandlePracticeCommandWithWorldLocked(client.authPlayerID, client.authUsername, cmd, swapLoadout, swapSlot, prebuiltMapID, prebuiltWorld)
			if configReloaded && (cmd.Action == SpacePiratesArena.PracticeActionRESET_PLAYER ||
				(cmd.Action == SpacePiratesArena.PracticeActionSWAP_LOADOUT && cmd.RoomConfig == nil)) {
				r.reloadPracticeGuestUnitLocked()
			}
		}
		r.mu.Unlock()
	}
}
