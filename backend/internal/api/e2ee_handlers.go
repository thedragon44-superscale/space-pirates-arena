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

// CommsUnreadHandler serves GET /api/comms/unread.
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

	count, err := db.GetTotalUnreadCommsCount(claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"unreadCount": count})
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
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"users": users})
}

// CommsConversationsHandler serves:
//   - GET  /api/comms/conversations/{peerId}/messages?beforeId=&afterId=&limit=
//   - POST /api/comms/conversations/{peerId}/read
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
	if len(parts) != 2 {
		http.NotFound(w, r)
		return
	}

	peerID, err := strconv.Atoi(parts[0])
	if err != nil || peerID <= 0 {
		http.Error(w, "Valid peerId required", http.StatusBadRequest)
		return
	}

	action := parts[1]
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
