package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

const maxE2EEJSONBytes = 64 * 1024

// E2EEKeysHandler serves PUT/POST /api/e2ee/keys (upload public key, backup, or rotate epoch).
func E2EEKeysHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPut && r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}
	if !enforceRateLimit(w, commsRateLimiter, rateLimitKeyForPlayer("e2ee_key", claims.PlayerID)) {
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxE2EEJSONBytes)
	var req models.E2EEUploadKeyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	saved, err := db.UpsertUserKeyBundleTx(claims.PlayerID, req)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(saved)
}

// E2EEKeysSubpathHandler serves:
//   - GET  /api/e2ee/keys/me          (owner's active + historical key bundles & encrypted backups)
//   - POST /api/e2ee/keys/batch       (public keys for a batch of peer playerIds)
//   - GET  /api/e2ee/keys/{playerId}  (single peer's public keys across epochs)
func E2EEKeysSubpathHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	sub := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/e2ee/keys/"), "/")
	switch sub {
	case "me":
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		res, err := db.GetMyKeyBundles(claims.PlayerID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(res)

	case "batch":
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 16*1024)
		var req struct {
			PlayerIDs []int `json:"playerIds"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		keysByPlayer, err := db.GetPublicKeysBatch(req.PlayerIDs)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"keysByPlayer": keysByPlayer})

	default:
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		peerID, err := strconv.Atoi(sub)
		if err != nil || peerID <= 0 {
			http.Error(w, "Valid playerId required", http.StatusBadRequest)
			return
		}
		res, err := db.GetPeerPublicKeys(peerID)
		if errors.Is(err, db.ErrPlayerNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(res)
	}
}

// MintWSTicketHandler serves POST /api/ws/ticket (SEC-06: short-lived single-use WS ticket).
func MintWSTicketHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}
	if !enforceRateLimit(w, commsRateLimiter, rateLimitKeyForPlayer("ws_ticket", claims.PlayerID)) {
		return
	}

	ticket, err := globalWSTickets.Mint(claims.PlayerID, claims.Username, time.Now())
	if err != nil {
		http.Error(w, "Failed to mint WebSocket ticket", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ticket":           ticket,
		"expiresInSeconds": int(wsTicketTTL.Seconds()),
	})
}

// CommsInboxHandler serves GET /api/comms/inbox.
func CommsInboxHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	conversations, err := db.ListInboxConversations(claims.PlayerID, limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"conversations": conversations})
}

// CommsUnreadHandler serves GET /api/comms/unread (returns total unreadCount + breakdown summary).
func CommsUnreadHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	summary, err := db.GetCommsBadgeSummary(claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"unreadCount": summary.TotalUnread,
		"summary":     summary,
	})
}

// CommsUsersHandler serves GET /api/comms/users?q=...
func CommsUsersHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	q := r.URL.Query().Get("q")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	users, err := db.SearchCommsUsers(claims.PlayerID, q, limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	for i := range users {
		users[i].PresenceStatus = globalCommsHub.resolveEffectivePresence(users[i].PlayerID, users[i].PresenceStatus, users[i].ActivityStatus)
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"users": users})
}

// CommsConversationsHandler serves:
//   - GET    /api/comms/conversations/{peerId}/messages?beforeId=&afterId=&limit=
//   - POST   /api/comms/conversations/{peerId}/read
//   - PATCH  /api/comms/conversations/{peerId}/messages/{msgId}
//   - DELETE /api/comms/conversations/{peerId}/messages/{msgId}
func CommsConversationsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	rest := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/comms/conversations/"), "/")
	parts := strings.Split(rest, "/")
	if len(parts) < 2 || len(parts) > 3 {
		http.NotFound(w, r)
		return
	}

	peerID, err := strconv.Atoi(parts[0])
	if err != nil || peerID <= 0 {
		http.Error(w, "Valid peerId required", http.StatusBadRequest)
		return
	}

	action := parts[1]
	if len(parts) == 3 && action == "messages" {
		msgID, err := strconv.ParseInt(parts[2], 10, 64)
		if err != nil || msgID <= 0 {
			http.Error(w, "Valid messageId required", http.StatusBadRequest)
			return
		}
		switch r.Method {
		case http.MethodPatch:
			r.Body = http.MaxBytesReader(w, r.Body, maxE2EEJSONBytes)
			var req struct {
				Ciphertext         string `json:"ciphertext"`
				IV                 string `json:"iv"`
				SenderKeyVersion   int    `json:"senderKeyVersion"`
				ReceiverKeyVersion int    `json:"receiverKeyVersion"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
				return
			}
			updated, err := db.EditEncryptedMessageTx(
				claims.PlayerID, msgID, req.Ciphertext, req.IV, req.SenderKeyVersion, req.ReceiverKeyVersion,
			)
			if err != nil {
				writeSocialError(w, err)
				return
			}
			evt := map[string]any{"type": "message.edited", "message": updated}
			globalCommsHub.broadcastToPlayers([]int{updated.SenderID, updated.ReceiverID}, evt)
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(updated)
			return

		case http.MethodDelete:
			deleted, err := db.DeleteEncryptedMessageTx(claims.PlayerID, msgID)
			if err != nil {
				writeSocialError(w, err)
				return
			}
			evt := map[string]any{"type": "message.deleted", "message": deleted}
			globalCommsHub.broadcastToPlayers([]int{deleted.SenderID, deleted.ReceiverID}, evt)
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(deleted)
			return

		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
	}

	if len(parts) != 2 {
		http.NotFound(w, r)
		return
	}
	switch action {
	case "messages":
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		q := r.URL.Query()
		beforeID, _ := strconv.ParseInt(strings.TrimSpace(q.Get("beforeId")), 10, 64)
		afterID, _ := strconv.ParseInt(strings.TrimSpace(q.Get("afterId")), 10, 64)
		limit, _ := strconv.Atoi(strings.TrimSpace(q.Get("limit")))

		page, err := db.ListConversationMessages(claims.PlayerID, peerID, beforeID, afterID, limit)
		if errors.Is(err, db.ErrPlayerNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(page)

	case "read":
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			UpToMessageID int64 `json:"upToMessageId"`
		}
		if r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, 4096)
			_ = json.NewDecoder(r.Body).Decode(&req)
		}
		convID, lastReadID, err := db.MarkConversationRead(claims.PlayerID, peerID, req.UpToMessageID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if convID > 0 {
			evt := map[string]any{
				"type":           "conversation.read",
				"conversationId": convID,
				"readerId":       claims.PlayerID,
				"peerId":         peerID,
				"lastReadId":     lastReadID,
			}
			globalCommsHub.broadcastToPlayer(peerID, evt)
			globalCommsHub.broadcastToPlayer(claims.PlayerID, evt)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"conversationId": convID,
			"lastReadId":     lastReadID,
		})

	default:
		http.NotFound(w, r)
	}
}
