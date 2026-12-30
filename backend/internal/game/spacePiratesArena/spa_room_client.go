package spacePiratesArena

import (
	"log"
	"net/http"
	"sync"
	"time"

	"space-pirates-arena-server/internal/auth"
	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"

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
