package api

import (
	crand "crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"

	"github.com/gorilla/websocket"
)

const (
	wsTicketTTL          = 30 * time.Second
	commsMaxFrameBytes   = 24 * 1024
	commsWriteWait       = 10 * time.Second
	commsPongWait        = 75 * time.Second
	commsPingPeriod      = 30 * time.Second
	commsClientSendBufSz = 64
)

// ============================================================================
// Short-Lived Single-Use WebSocket Ticket Store (SEC-06: No JWTs in WS URLs)
// ============================================================================

type wsTicketEntry struct {
	playerID  int
	username  string
	expiresAt time.Time
}

type wsTicketStore struct {
	mu      sync.Mutex
	tickets map[string]wsTicketEntry
}

func newWSTicketStore() *wsTicketStore {
	return &wsTicketStore{
		tickets: make(map[string]wsTicketEntry),
	}
}

func (s *wsTicketStore) Mint(playerID int, username string, now time.Time) (string, error) {
	buf := make([]byte, 32)
	if _, err := crand.Read(buf); err != nil {
		return "", err
	}
	ticket := hex.EncodeToString(buf)

	s.mu.Lock()
	defer s.mu.Unlock()
	// Lazy purge of expired tickets
	for k, v := range s.tickets {
		if now.After(v.expiresAt) {
			delete(s.tickets, k)
		}
	}
	s.tickets[ticket] = wsTicketEntry{
		playerID:  playerID,
		username:  username,
		expiresAt: now.Add(wsTicketTTL),
	}
	return ticket, nil
}

// Consume atomically validates and deletes a single-use ticket. Reusing a ticket fails.
func (s *wsTicketStore) Consume(ticket string, now time.Time) (int, string, bool) {
	ticket = strings.TrimSpace(ticket)
	if ticket == "" {
		return 0, "", false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entry, ok := s.tickets[ticket]
	if !ok {
		return 0, "", false
	}
	delete(s.tickets, ticket)
	if now.After(entry.expiresAt) {
		return 0, "", false
	}
	return entry.playerID, entry.username, true
}

var globalWSTickets = newWSTicketStore()

// ============================================================================
// Multi-Tab Thread-Safe Comms Hub (BUG-14: isolated per-socket pumps)
// ============================================================================

type commsClient struct {
	hub       *commsHub
	conn      *websocket.Conn
	playerID  int
	username  string
	send      chan []byte
	closeOnce sync.Once
}

func (c *commsClient) closeSend() {
	c.closeOnce.Do(func() {
		close(c.send)
	})
}

type commsHub struct {
	mu      sync.RWMutex
	clients map[int]map[*commsClient]struct{}
}

func newCommsHub() *commsHub {
	return &commsHub{
		clients: make(map[int]map[*commsClient]struct{}),
	}
}

func (h *commsHub) register(c *commsClient) {
	h.mu.Lock()
	set := h.clients[c.playerID]
	wasOffline := len(set) == 0
	if set == nil {
		set = make(map[*commsClient]struct{})
		h.clients[c.playerID] = set
	}
	set[c] = struct{}{}
	h.mu.Unlock()

	if wasOffline && db.Conn != nil {
		go h.notifyPresenceToPeers(c.playerID)
	}
}

func (h *commsHub) unregister(c *commsClient) {
	h.mu.Lock()
	nowOffline := false
	if set, ok := h.clients[c.playerID]; ok {
		if _, exists := set[c]; exists {
			delete(set, c)
			c.closeSend()
		}
		if len(set) == 0 {
			delete(h.clients, c.playerID)
			nowOffline = true
		}
	}
	h.mu.Unlock()

	if nowOffline && db.Conn != nil {
		pid := c.playerID
		go func() {
			db.TouchPlayerLastSeen(pid)
			h.notifyPresenceToPeers(pid)
		}()
	}
}

func (h *commsHub) connectionCount(playerID int) int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients[playerID])
}

func (h *commsHub) isPlayerConnected(playerID int) bool {
	return h.connectionCount(playerID) > 0
}

// resolveEffectivePresence combines live WS connectivity with preferred status and game activity.
func (h *commsHub) resolveEffectivePresence(playerID int, preferredStatus, activityStatus string) string {
	if !h.isPlayerConnected(playerID) {
		return models.PresenceOffline
	}
	switch preferredStatus {
	case models.PresenceInvisible:
		return models.PresenceOffline
	case models.PresenceDND:
		return models.PresenceDND
	case models.PresenceAway:
		return models.PresenceAway
	}
	switch activityStatus {
	case "in_match":
		return "in_match"
	case "in_lobby":
		return "in_lobby"
	}
	return models.PresenceOnline
}

// broadcastToPlayers fans out a single marshaled event to a deduplicated list of player IDs.
func (h *commsHub) broadcastToPlayers(playerIDs []int, payload any) {
	if len(playerIDs) == 0 {
		return
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return
	}
	seen := make(map[int]struct{}, len(playerIDs))
	var targets []*commsClient

	h.mu.RLock()
	for _, pid := range playerIDs {
		if pid <= 0 {
			continue
		}
		if _, dup := seen[pid]; dup {
			continue
		}
		seen[pid] = struct{}{}
		for c := range h.clients[pid] {
			targets = append(targets, c)
		}
	}
	h.mu.RUnlock()

	if len(targets) == 0 {
		return
	}
	var stale []*commsClient
	for _, c := range targets {
		select {
		case c.send <- raw:
		default:
			stale = append(stale, c)
		}
	}
	for _, c := range stale {
		h.unregister(c)
	}
}

// notifyPresenceToPeers broadcasts playerID's live presence to all friends, active channel peers, and self tabs.
func (h *commsHub) notifyPresenceToPeers(playerID int) {
	if db.Conn == nil || playerID <= 0 {
		return
	}
	settings, err := db.GetPlayerSocialSettings(playerID)
	if err != nil {
		return
	}
	effective := h.resolveEffectivePresence(playerID, settings.PresenceStatus, settings.ActivityStatus)
	view := models.PlayerPresenceView{
		PlayerID:       playerID,
		EffectiveState: effective,
		ActivityStatus: settings.ActivityStatus,
		CustomStatus:   settings.CustomStatus,
		LastSeenAt:     settings.LastSeenAt,
	}

	recipients := []int{playerID}
	if friends, err := db.GetFriendIDs(playerID); err == nil {
		recipients = append(recipients, friends...)
	}
	if channels, err := db.ListMyChannels(playerID, ""); err == nil {
		for _, ch := range channels {
			if ch.Kind == models.ChannelKindDM && ch.PeerPlayerID > 0 {
				recipients = append(recipients, ch.PeerPlayerID)
			} else if ch.Kind == models.ChannelKindParty || ch.Kind == models.ChannelKindGroup {
				if mids, err := db.GetChannelMemberIDs(ch.ID); err == nil {
					recipients = append(recipients, mids...)
				}
			}
		}
	}

	h.broadcastToPlayers(recipients, map[string]any{
		"type":     "presence.update",
		"presence": view,
	})
}

// broadcastToPlayer fans out an event to ALL open tabs of playerID without blocking the caller.
// Slow/stalled sockets are pruned in isolation so sibling tabs and senders are never disrupted.
func (h *commsHub) broadcastToPlayer(playerID int, payload any) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return
	}

	h.mu.RLock()
	set := h.clients[playerID]
	if len(set) == 0 {
		h.mu.RUnlock()
		return
	}
	targets := make([]*commsClient, 0, len(set))
	for c := range set {
		targets = append(targets, c)
	}
	h.mu.RUnlock()

	var stale []*commsClient
	for _, c := range targets {
		select {
		case c.send <- raw:
		default:
			stale = append(stale, c)
		}
	}
	for _, c := range stale {
		h.unregister(c)
	}
}

var globalCommsHub = newCommsHub()

var commsUpgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	CheckOrigin: func(r *http.Request) bool {
		origin, _ := resolveAllowedOrigin(r.Header.Get("Origin"))
		return origin != ""
	},
}

func (c *commsClient) sendDirectJSON(payload any) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return
	}
	select {
	case c.send <- raw:
	default:
		c.hub.unregister(c)
	}
}

func (c *commsClient) writePump() {
	ticker := time.NewTicker(commsPingPeriod)
	defer func() {
		ticker.Stop()
		if c.conn != nil {
			_ = c.conn.Close()
		}
	}()

	for {
		select {
		case msg, ok := <-c.send:
			if c.conn == nil {
				return
			}
			_ = c.conn.SetWriteDeadline(time.Now().Add(commsWriteWait))
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}

		case <-ticker.C:
			if c.conn == nil {
				return
			}
			_ = c.conn.SetWriteDeadline(time.Now().Add(commsWriteWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

type commsInboundFrame struct {
	Type               string          `json:"type"`
	ClientMsgID        string          `json:"clientMsgId"`
	ReceiverID         int             `json:"receiverId"`
	PeerID             int             `json:"peerId"`
	ChannelID          int64           `json:"channelId"`
	Ciphertext         string          `json:"ciphertext"`
	IV                 string          `json:"iv"`
	SenderKeyVersion   int             `json:"senderKeyVersion"`
	ReceiverKeyVersion int             `json:"receiverKeyVersion"`
	MsgType            string          `json:"msgType"`
	Body               string          `json:"body"`
	Metadata           json.RawMessage `json:"metadata"`
	ReplyToID          *int64          `json:"replyToId"`
	IsTyping           bool            `json:"isTyping"`
	UpToMessageID      int64           `json:"upToMessageId"`
	PresenceStatus     *string         `json:"presenceStatus"`
	ActivityStatus     *string         `json:"activityStatus"`
	CustomStatus       *string         `json:"customStatus"`
}

func (c *commsClient) readPump() {
	defer func() {
		c.hub.unregister(c)
		if c.conn != nil {
			_ = c.conn.Close()
		}
	}()

	c.conn.SetReadLimit(commsMaxFrameBytes)
	_ = c.conn.SetReadDeadline(time.Now().Add(commsPongWait))
	c.conn.SetPongHandler(func(string) error {
		_ = c.conn.SetReadDeadline(time.Now().Add(commsPongWait))
		return nil
	})

	for {
		_, data, err := c.conn.ReadMessage()
		if err != nil {
			return
		}
		_ = c.conn.SetReadDeadline(time.Now().Add(commsPongWait))

		var frame commsInboundFrame
		if err := json.Unmarshal(data, &frame); err != nil {
			c.sendDirectJSON(map[string]any{
				"type":   "error",
				"code":   "invalid_json",
				"detail": "Malformed JSON frame",
			})
			continue
		}

		switch frame.Type {
		case "ping":
			c.sendDirectJSON(map[string]any{"type": "pong"})

		case "typing":
			if frame.ReceiverID > 0 && frame.ReceiverID != c.playerID {
				c.hub.broadcastToPlayer(frame.ReceiverID, map[string]any{
					"type":           "typing",
					"senderId":       c.playerID,
					"senderUsername": c.username,
					"isTyping":       frame.IsTyping,
				})
			}

		case "read":
			peerID := frame.PeerID
			if peerID <= 0 {
				peerID = frame.ReceiverID
			}
			if peerID <= 0 || peerID == c.playerID {
				continue
			}
			convID, lastReadID, err := db.MarkConversationRead(c.playerID, peerID, frame.UpToMessageID)
			if err == nil && convID > 0 {
				evt := map[string]any{
					"type":           "conversation.read",
					"conversationId": convID,
					"readerId":       c.playerID,
					"peerId":         peerID,
					"lastReadId":     lastReadID,
				}
				c.hub.broadcastToPlayer(peerID, evt)
				c.hub.broadcastToPlayer(c.playerID, evt)
			}

		case "message.send":
			if !commsRateLimiter.Allow(rateLimitKeyForPlayer("ws_msg", c.playerID)) {
				c.sendDirectJSON(map[string]any{
					"type":        "error",
					"code":        "rate_limited",
					"clientMsgId": frame.ClientMsgID,
					"detail":      "Too many messages sent too quickly",
				})
				continue
			}

			saved, _, err := db.SaveEncryptedMessageWithReplyTx(
				c.playerID,
				frame.ReceiverID,
				frame.ClientMsgID,
				frame.Ciphertext,
				frame.IV,
				frame.SenderKeyVersion,
				frame.ReceiverKeyVersion,
				frame.ReplyToID,
			)
			if err != nil {
				c.sendDirectJSON(map[string]any{
					"type":        "error",
					"code":        "send_failed",
					"clientMsgId": frame.ClientMsgID,
					"detail":      err.Error(),
				})
				continue
			}

			// Acknowledge sender directly
			c.sendDirectJSON(map[string]any{
				"type":           "message.ack",
				"clientMsgId":    saved.ClientMsgID,
				"id":             saved.ID,
				"conversationId": saved.ConversationID,
				"createdAt":      saved.CreatedAt,
			})

			// Broadcast encrypted envelope to ALL sockets of BOTH receiver AND sender (multi-tab sync!)
			newEvt := map[string]any{
				"type":    "message.new",
				"message": saved,
			}
			c.hub.broadcastToPlayer(saved.ReceiverID, newEvt)
			c.hub.broadcastToPlayer(saved.SenderID, newEvt)

		case "channel.message.send":
			if !commsRateLimiter.Allow(rateLimitKeyForPlayer("ws_ch_msg", c.playerID)) {
				c.sendDirectJSON(map[string]any{
					"type":        "error",
					"code":        "rate_limited",
					"clientMsgId": frame.ClientMsgID,
					"detail":      "Too many messages sent too quickly",
				})
				continue
			}
			saved, memberIDs, err := db.SendChannelMessageTx(
				c.playerID,
				frame.ChannelID,
				frame.ClientMsgID,
				frame.MsgType,
				frame.Body,
				frame.Metadata,
				frame.ReplyToID,
			)
			if err != nil {
				c.sendDirectJSON(map[string]any{
					"type":        "error",
					"code":        "channel_send_failed",
					"clientMsgId": frame.ClientMsgID,
					"detail":      err.Error(),
				})
				continue
			}
			c.sendDirectJSON(map[string]any{
				"type":        "channel.message.ack",
				"clientMsgId": saved.ClientMsgID,
				"id":          saved.ID,
				"channelId":   saved.ChannelID,
				"createdAt":   saved.CreatedAt,
			})
			c.hub.broadcastToPlayers(memberIDs, map[string]any{
				"type":    "channel.message.new",
				"message": saved,
			})

		case "channel.typing":
			if frame.ChannelID <= 0 {
				continue
			}
			memberIDs, err := db.GetChannelMemberIDs(frame.ChannelID)
			if err != nil || len(memberIDs) == 0 {
				continue
			}
			isMember := false
			others := make([]int, 0, len(memberIDs))
			for _, id := range memberIDs {
				if id == c.playerID {
					isMember = true
				} else {
					others = append(others, id)
				}
			}
			if !isMember {
				continue
			}
			c.hub.broadcastToPlayers(others, map[string]any{
				"type":           "channel.typing",
				"channelId":      frame.ChannelID,
				"senderId":       c.playerID,
				"senderUsername": c.username,
				"isTyping":       frame.IsTyping,
			})

		case "channel.read":
			if frame.ChannelID <= 0 {
				continue
			}
			lastRead, err := db.MarkChannelRead(c.playerID, frame.ChannelID, frame.UpToMessageID)
			if err == nil && lastRead > 0 {
				memberIDs, _ := db.GetChannelMemberIDs(frame.ChannelID)
				c.hub.broadcastToPlayers(memberIDs, map[string]any{
					"type":       "channel.read",
					"channelId":  frame.ChannelID,
					"readerId":   c.playerID,
					"lastReadId": lastRead,
				})
			}

		case "presence.set":
			if _, err := db.UpdatePlayerSocialSettings(c.playerID, models.UpdateSocialSettingsRequest{
				PresenceStatus: frame.PresenceStatus,
				ActivityStatus: frame.ActivityStatus,
				CustomStatus:   frame.CustomStatus,
			}); err == nil {
				go c.hub.notifyPresenceToPeers(c.playerID)
			}

		default:
			c.sendDirectJSON(map[string]any{
				"type":   "error",
				"code":   "unknown_event",
				"detail": "Unsupported WebSocket frame type",
			})
		}
	}
}

// CommsWSHandler serves GET /ws/comms?ticket=<single-use-ticket> (SEC-06 & BUG-14).
func CommsWSHandler(w http.ResponseWriter, r *http.Request) {
	ticket := strings.TrimSpace(r.URL.Query().Get("ticket"))
	playerID, username, ok := globalWSTickets.Consume(ticket, time.Now())
	if !ok {
		http.Error(w, "Unauthorized: invalid, expired, or already-used WS ticket", http.StatusUnauthorized)
		return
	}

	conn, err := commsUpgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}

	client := &commsClient{
		hub:      globalCommsHub,
		conn:     conn,
		playerID: playerID,
		username: username,
		send:     make(chan []byte, commsClientSendBufSz),
	}
	globalCommsHub.register(client)

	go client.writePump()
	client.readPump()
}
