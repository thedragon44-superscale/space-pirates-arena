package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

func writeSocialError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, db.ErrPlayerNotFound),
		errors.Is(err, db.ErrRecipientNotFound),
		errors.Is(err, db.ErrRelationshipNotFound),
		errors.Is(err, db.ErrChannelNotFound),
		errors.Is(err, db.ErrInviteNotFound),
		errors.Is(err, db.ErrMessageNotFound):
		http.Error(w, err.Error(), http.StatusNotFound)
	case errors.Is(err, db.ErrPlayerBlocked),
		errors.Is(err, db.ErrDMFriendsOnly),
		errors.Is(err, db.ErrNotChannelMember),
		errors.Is(err, db.ErrNotChannelLeader),
		errors.Is(err, db.ErrNotMessageOwner):
		http.Error(w, err.Error(), http.StatusForbidden)
	case errors.Is(err, db.ErrAlreadyFriends),
		errors.Is(err, db.ErrFriendRequestPending),
		errors.Is(err, db.ErrChannelFull),
		errors.Is(err, db.ErrAlreadyInParty),
		errors.Is(err, db.ErrTargetAlreadyInParty):
		http.Error(w, err.Error(), http.StatusConflict)
	default:
		http.Error(w, err.Error(), http.StatusBadRequest)
	}
}

func hydrateChannelPresence(ch *models.CommsChannelSummary) {
	if ch == nil {
		return
	}
	if ch.PeerPlayerID > 0 {
		ch.PeerPresence = globalCommsHub.resolveEffectivePresence(ch.PeerPlayerID, ch.PeerPresence, ch.PeerActivity)
	}
	for i := range ch.Members {
		m := &ch.Members[i]
		m.PresenceStatus = globalCommsHub.resolveEffectivePresence(m.PlayerID, m.PresenceStatus, m.ActivityStatus)
	}
}

// ============================================================================
// Social Settings & Presence
// ============================================================================

// CommsSettingsHandler serves GET/PUT /api/comms/settings.
func CommsSettingsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	switch r.Method {
	case http.MethodGet:
		s, err := db.GetPlayerSocialSettings(claims.PlayerID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, s)

	case http.MethodPut, http.MethodPatch:
		if !enforceRateLimit(w, socialRateLimiter, rateLimitKeyForPlayer("settings", claims.PlayerID)) {
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 8*1024)
		var req models.UpdateSocialSettingsRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		saved, err := db.UpdatePlayerSocialSettings(claims.PlayerID, req)
		if err != nil {
			writeSocialError(w, err)
			return
		}
		go globalCommsHub.notifyPresenceToPeers(claims.PlayerID)
		writeJSON(w, saved)

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// ============================================================================
// Friends, Friend Requests & Blocks
// ============================================================================

// CommsFriendsHandler serves GET /api/comms/friends.
func CommsFriendsHandler(w http.ResponseWriter, r *http.Request) {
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

	overview, err := db.ListFriendsAndRequests(claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	for i := range overview.Friends {
		f := &overview.Friends[i]
		f.PresenceStatus = globalCommsHub.resolveEffectivePresence(f.PlayerID, f.PresenceStatus, f.ActivityStatus)
	}
	for i := range overview.IncomingRequests {
		f := &overview.IncomingRequests[i]
		f.PresenceStatus = globalCommsHub.resolveEffectivePresence(f.PlayerID, f.PresenceStatus, f.ActivityStatus)
	}
	for i := range overview.OutgoingRequests {
		f := &overview.OutgoingRequests[i]
		f.PresenceStatus = globalCommsHub.resolveEffectivePresence(f.PlayerID, f.PresenceStatus, f.ActivityStatus)
	}

	writeJSON(w, overview)
}

// CommsFriendsSubpathHandler serves:
//   - POST   /api/comms/friends/request   { targetPlayerId }
//   - POST   /api/comms/friends/accept    { peerPlayerId }
//   - POST   /api/comms/friends/decline   { peerPlayerId }
//   - DELETE /api/comms/friends/{peerId}
func CommsFriendsSubpathHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}
	if !enforceRateLimit(w, socialRateLimiter, rateLimitKeyForPlayer("friends", claims.PlayerID)) {
		return
	}

	sub := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/comms/friends/"), "/")
	switch sub {
	case "request":
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
		var req struct {
			TargetPlayerID int `json:"targetPlayerId"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.TargetPlayerID <= 0 {
			http.Error(w, "Valid targetPlayerId required", http.StatusBadRequest)
			return
		}
		relID, status, err := db.SendFriendRequestTx(claims.PlayerID, req.TargetPlayerID)
		if err != nil {
			writeSocialError(w, err)
			return
		}
		globalCommsHub.broadcastToPlayers([]int{claims.PlayerID, req.TargetPlayerID}, map[string]any{
			"type":           "friend.updated",
			"action":         status,
			"relationshipId": relID,
			"actorId":        claims.PlayerID,
			"actorUsername":  claims.Username,
			"targetId":       req.TargetPlayerID,
		})
		if status == "accepted" {
			go globalCommsHub.notifyPresenceToPeers(claims.PlayerID)
			go globalCommsHub.notifyPresenceToPeers(req.TargetPlayerID)
		}
		writeJSON(w, map[string]any{"relationshipId": relID, "status": status})

	case "accept":
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
		var req struct {
			PeerPlayerID int `json:"peerPlayerId"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.PeerPlayerID <= 0 {
			http.Error(w, "Valid peerPlayerId required", http.StatusBadRequest)
			return
		}
		relID, err := db.AcceptFriendRequestTx(claims.PlayerID, req.PeerPlayerID)
		if err != nil {
			writeSocialError(w, err)
			return
		}
		globalCommsHub.broadcastToPlayers([]int{claims.PlayerID, req.PeerPlayerID}, map[string]any{
			"type":           "friend.updated",
			"action":         "accepted",
			"relationshipId": relID,
			"actorId":        claims.PlayerID,
			"actorUsername":  claims.Username,
			"targetId":       req.PeerPlayerID,
		})
		go globalCommsHub.notifyPresenceToPeers(claims.PlayerID)
		go globalCommsHub.notifyPresenceToPeers(req.PeerPlayerID)
		writeJSON(w, map[string]any{"relationshipId": relID, "status": "accepted"})

	case "decline":
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
		var req struct {
			PeerPlayerID int `json:"peerPlayerId"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.PeerPlayerID <= 0 {
			http.Error(w, "Valid peerPlayerId required", http.StatusBadRequest)
			return
		}
		if err := db.DeclineOrCancelFriendRequestTx(claims.PlayerID, req.PeerPlayerID); err != nil {
			writeSocialError(w, err)
			return
		}
		globalCommsHub.broadcastToPlayers([]int{claims.PlayerID, req.PeerPlayerID}, map[string]any{
			"type":     "friend.updated",
			"action":   "declined",
			"actorId":  claims.PlayerID,
			"targetId": req.PeerPlayerID,
		})
		writeJSON(w, map[string]any{"ok": true})

	default:
		if r.Method != http.MethodDelete {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		peerID, err := strconv.Atoi(sub)
		if err != nil || peerID <= 0 {
			http.Error(w, "Valid peerId required", http.StatusBadRequest)
			return
		}
		if err := db.RemoveFriendTx(claims.PlayerID, peerID); err != nil {
			writeSocialError(w, err)
			return
		}
		globalCommsHub.broadcastToPlayers([]int{claims.PlayerID, peerID}, map[string]any{
			"type":     "friend.updated",
			"action":   "removed",
			"actorId":  claims.PlayerID,
			"targetId": peerID,
		})
		writeJSON(w, map[string]any{"ok": true})
	}
}

// CommsBlocksSubpathHandler serves POST/DELETE /api/comms/blocks/{peerId}.
func CommsBlocksSubpathHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}
	if !enforceRateLimit(w, socialRateLimiter, rateLimitKeyForPlayer("blocks", claims.PlayerID)) {
		return
	}

	sub := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/comms/blocks/"), "/")
	peerID, err := strconv.Atoi(sub)
	if err != nil || peerID <= 0 {
		http.Error(w, "Valid peerId required", http.StatusBadRequest)
		return
	}

	switch r.Method {
	case http.MethodPost:
		if err := db.BlockPlayerTx(claims.PlayerID, peerID); err != nil {
			writeSocialError(w, err)
			return
		}
		globalCommsHub.broadcastToPlayers([]int{claims.PlayerID, peerID}, map[string]any{
			"type":     "friend.updated",
			"action":   "blocked",
			"actorId":  claims.PlayerID,
			"targetId": peerID,
		})
		writeJSON(w, map[string]any{"ok": true})

	case http.MethodDelete:
		if err := db.UnblockPlayerTx(claims.PlayerID, peerID); err != nil {
			writeSocialError(w, err)
			return
		}
		globalCommsHub.broadcastToPlayer(claims.PlayerID, map[string]any{
			"type":     "friend.updated",
			"action":   "unblocked",
			"actorId":  claims.PlayerID,
			"targetId": peerID,
		})
		writeJSON(w, map[string]any{"ok": true})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

