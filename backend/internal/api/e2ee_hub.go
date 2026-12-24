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
	defer h.mu.Unlock()
	set := h.clients[c.playerID]
	if set == nil {
		set = make(map[*commsClient]struct{})
		h.clients[c.playerID] = set
	}
	set[c] = struct{}{}
}

func (h *commsHub) unregister(c *commsClient) {
	h.mu.Lock()
	if set, ok := h.clients[c.playerID]; ok {
		if _, exists := set[c]; exists {
			delete(set, c)
			c.closeSend()
		}
		if len(set) == 0 {
			delete(h.clients, c.playerID)
		}
	}
	h.mu.Unlock()
}

func (h *commsHub) connectionCount(playerID int) int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients[playerID])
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
	Type               string `json:"type"`
	ClientMsgID        string `json:"clientMsgId"`
	ReceiverID         int    `json:"receiverId"`
	PeerID             int    `json:"peerId"`
	Ciphertext         string `json:"ciphertext"`
	IV                 string `json:"iv"`
	SenderKeyVersion   int    `json:"senderKeyVersion"`
	ReceiverKeyVersion int    `json:"receiverKeyVersion"`
	IsTyping           bool   `json:"isTyping"`
	UpToMessageID      int64  `json:"upToMessageId"`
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

			saved, _, err := db.SaveEncryptedMessageTx(
				c.playerID,
				frame.ReceiverID,
				frame.ClientMsgID,
				frame.Ciphertext,
				frame.IV,
				frame.SenderKeyVersion,
				frame.ReceiverKeyVersion,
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
