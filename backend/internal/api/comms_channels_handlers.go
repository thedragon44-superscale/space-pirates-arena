package api

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
)

// ============================================================================
// Standard (TLS) DM Channels, Parties & Group Channels
// ============================================================================

// CommsDirectChannelHandler serves POST /api/comms/dm/{peerId}.
func CommsDirectChannelHandler(w http.ResponseWriter, r *http.Request) {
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
	if !enforceRateLimit(w, commsRateLimiter, rateLimitKeyForPlayer("dm_open", claims.PlayerID)) {
		return
	}

	sub := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/comms/dm/"), "/")
	peerID, err := strconv.Atoi(sub)
	if err != nil || peerID <= 0 {
		http.Error(w, "Valid peerId required", http.StatusBadRequest)
		return
	}

	ch, err := db.GetOrCreateDirectChannelTx(claims.PlayerID, peerID)
	if err != nil {
		writeSocialError(w, err)
		return
	}
	hydrateChannelPresence(ch)
	writeJSON(w, ch)
}

// CommsPartyHandler serves GET /api/comms/party and POST /api/comms/party.
func CommsPartyHandler(w http.ResponseWriter, r *http.Request) {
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
		party, err := db.GetMyActiveParty(claims.PlayerID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		hydrateChannelPresence(party)
		writeJSON(w, map[string]any{"party": party})

	case http.MethodPost:
		if !enforceRateLimit(w, socialRateLimiter, rateLimitKeyForPlayer("party_create", claims.PlayerID)) {
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
		var req struct {
			Name       string `json:"name"`
			MaxMembers int    `json:"maxMembers"`
		}
		if r.Body != nil {
			_ = json.NewDecoder(r.Body).Decode(&req)
		}
		party, err := db.CreatePartyTx(claims.PlayerID, req.Name, req.MaxMembers)
		if err != nil {
			writeSocialError(w, err)
			return
		}
		hydrateChannelPresence(party)
		globalCommsHub.broadcastToPlayer(claims.PlayerID, map[string]any{
			"type":      "channel.updated",
			"channelId": party.ID,
			"kind":      party.Kind,
		})
		writeJSON(w, party)

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// CommsChannelsHandler serves GET /api/comms/channels?kind= and POST /api/comms/channels (create group).
func CommsChannelsHandler(w http.ResponseWriter, r *http.Request) {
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
		kind := strings.TrimSpace(r.URL.Query().Get("kind"))
		list, err := db.ListMyChannels(claims.PlayerID, kind)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		for i := range list {
			hydrateChannelPresence(&list[i])
		}
		writeJSON(w, map[string]any{"channels": list})

	case http.MethodPost:
		if !enforceRateLimit(w, socialRateLimiter, rateLimitKeyForPlayer("group_create", claims.PlayerID)) {
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 16*1024)
		var req struct {
			Name      string `json:"name"`
			MemberIDs []int  `json:"memberIds"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		ch, invitedIDs, err := db.CreateGroupChannelTx(claims.PlayerID, req.Name, req.MemberIDs)
		if err != nil {
			writeSocialError(w, err)
			return
		}
		hydrateChannelPresence(ch)
		mids, _ := db.GetChannelMemberIDs(ch.ID)
		globalCommsHub.broadcastToPlayers(mids, map[string]any{
			"type":      "channel.updated",
			"channelId": ch.ID,
			"kind":      ch.Kind,
		})
		// Notify only non-blocked, non-friend invitees for whom a pending invite was actually created
		if len(invitedIDs) > 0 {
			globalCommsHub.broadcastToPlayers(invitedIDs, map[string]any{
				"type":      "channel.invite",
				"channelId": ch.ID,
			})
		}
		writeJSON(w, ch)

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// CommsChannelsSubpathHandler serves /api/comms/channels/{id}[/{action}[/{subId}]].
func CommsChannelsSubpathHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	rest := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/comms/channels/"), "/")
	parts := strings.Split(rest, "/")
	if len(parts) < 1 || len(parts) > 3 {
		http.NotFound(w, r)
		return
	}
	chID, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil || chID <= 0 {
		http.Error(w, "Valid channelId required", http.StatusBadRequest)
		return
	}

	// /api/comms/channels/{id}
	if len(parts) == 1 {
		switch r.Method {
		case http.MethodGet:
			ch, err := db.GetChannelDetail(claims.PlayerID, chID)
			if err != nil {
				writeSocialError(w, err)
				return
			}
			hydrateChannelPresence(ch)
			writeJSON(w, ch)

		case http.MethodPatch:
			r.Body = http.MaxBytesReader(w, r.Body, 4096)
			var req struct {
				Name         *string `json:"name"`
				LinkedRoomID *string `json:"linkedRoomId"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
				return
			}
			if err := db.UpdateChannelMetaTx(claims.PlayerID, chID, req.Name, req.LinkedRoomID); err != nil {
				writeSocialError(w, err)
				return
			}
			ch, err := db.GetChannelDetail(claims.PlayerID, chID)
			if err != nil {
				writeSocialError(w, err)
				return
			}
			hydrateChannelPresence(ch)
			mids, _ := db.GetChannelMemberIDs(chID)
			globalCommsHub.broadcastToPlayers(mids, map[string]any{
				"type":      "channel.updated",
				"channelId": chID,
				"kind":      ch.Kind,
			})
			writeJSON(w, ch)

		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
		return
	}

	action := parts[1]

	// /api/comms/channels/{id}/messages/{msgId}
	if len(parts) == 3 && action == "messages" {
		msgID, err := strconv.ParseInt(parts[2], 10, 64)
		if err != nil || msgID <= 0 {
			http.Error(w, "Valid messageId required", http.StatusBadRequest)
			return
		}
		switch r.Method {
		case http.MethodPatch:
			r.Body = http.MaxBytesReader(w, r.Body, 16*1024)
			var req struct {
				Body string `json:"body"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
				return
			}
			msg, mids, err := db.EditChannelMessageTx(claims.PlayerID, chID, msgID, req.Body)
			if err != nil {
				writeSocialError(w, err)
				return
			}
			globalCommsHub.broadcastToPlayers(mids, map[string]any{
				"type":    "channel.message.edited",
				"message": msg,
			})
			writeJSON(w, msg)

		case http.MethodDelete:
			msg, mids, err := db.DeleteChannelMessageTx(claims.PlayerID, chID, msgID)
			if err != nil {
				writeSocialError(w, err)
				return
			}
			globalCommsHub.broadcastToPlayers(mids, map[string]any{
				"type":    "channel.message.deleted",
				"message": msg,
			})
			writeJSON(w, msg)

		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
		return
	}

	if len(parts) != 2 {
		http.NotFound(w, r)
		return
	}

	switch action {
	case "messages":
		switch r.Method {
		case http.MethodGet:
			q := r.URL.Query()
			beforeID, _ := strconv.ParseInt(strings.TrimSpace(q.Get("beforeId")), 10, 64)
			afterID, _ := strconv.ParseInt(strings.TrimSpace(q.Get("afterId")), 10, 64)
			limit, _ := strconv.Atoi(strings.TrimSpace(q.Get("limit")))
			page, err := db.ListChannelMessages(claims.PlayerID, chID, beforeID, afterID, limit)
			if err != nil {
				writeSocialError(w, err)
				return
			}
			writeJSON(w, page)

		case http.MethodPost:
			if !enforceRateLimit(w, commsRateLimiter, rateLimitKeyForPlayer("ch_msg", claims.PlayerID)) {
				return
			}
			r.Body = http.MaxBytesReader(w, r.Body, 24*1024)
			var req struct {
				ClientMsgID string          `json:"clientMsgId"`
				MsgType     string          `json:"msgType"`
				Body        string          `json:"body"`
				Metadata    json.RawMessage `json:"metadata"`
				ReplyToID   *int64          `json:"replyToId"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
				return
			}
			msg, mids, err := db.SendChannelMessageTx(
				claims.PlayerID, chID, req.ClientMsgID, req.MsgType, req.Body, req.Metadata, req.ReplyToID,
			)
			if err != nil {
				writeSocialError(w, err)
				return
			}
			globalCommsHub.broadcastToPlayers(mids, map[string]any{
				"type":    "channel.message.new",
				"message": msg,
			})
			writeJSON(w, msg)

		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}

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
		lastRead, err := db.MarkChannelRead(claims.PlayerID, chID, req.UpToMessageID)
		if err != nil {
			writeSocialError(w, err)
			return
		}
		mids, _ := db.GetChannelMemberIDs(chID)
		globalCommsHub.broadcastToPlayers(mids, map[string]any{
			"type":       "channel.read",
			"channelId":  chID,
			"readerId":   claims.PlayerID,
			"lastReadId": lastRead,
		})
		writeJSON(w, map[string]any{"channelId": chID, "lastReadId": lastRead})

	case "invite":
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if !enforceRateLimit(w, socialRateLimiter, rateLimitKeyForPlayer("ch_invite", claims.PlayerID)) {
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
		inv, err := db.InviteToChannelTx(claims.PlayerID, chID, req.TargetPlayerID)
		if err != nil {
			writeSocialError(w, err)
			return
		}
		globalCommsHub.broadcastToPlayers([]int{claims.PlayerID, req.TargetPlayerID}, map[string]any{
			"type":   "channel.invite",
			"invite": inv,
		})
		writeJSON(w, inv)

	case "leave":
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		remaining, disbanded, err := db.LeaveChannelTx(claims.PlayerID, chID)
		if err != nil {
			writeSocialError(w, err)
			return
		}
		notify := append([]int{claims.PlayerID}, remaining...)
		globalCommsHub.broadcastToPlayers(notify, map[string]any{
			"type":      "channel.updated",
			"channelId": chID,
			"disbanded": disbanded,
			"leftId":    claims.PlayerID,
		})
		writeJSON(w, map[string]any{"ok": true, "disbanded": disbanded})

	case "kick":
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
		remaining, err := db.KickChannelMemberTx(claims.PlayerID, chID, req.TargetPlayerID)
		if err != nil {
			writeSocialError(w, err)
			return
		}
		notify := append([]int{req.TargetPlayerID}, remaining...)
		globalCommsHub.broadcastToPlayers(notify, map[string]any{
			"type":      "channel.updated",
			"channelId": chID,
			"kickedId":  req.TargetPlayerID,
		})
		writeJSON(w, map[string]any{"ok": true})

	case "promote":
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
		if err := db.PromoteChannelLeaderTx(claims.PlayerID, chID, req.TargetPlayerID); err != nil {
			writeSocialError(w, err)
			return
		}
		mids, _ := db.GetChannelMemberIDs(chID)
		globalCommsHub.broadcastToPlayers(mids, map[string]any{
			"type":        "channel.updated",
			"channelId":   chID,
			"newLeaderId": req.TargetPlayerID,
		})
		writeJSON(w, map[string]any{"ok": true})

	case "ready":
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
		var req struct {
			IsReady bool `json:"isReady"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if err := db.SetPartyReadyTx(claims.PlayerID, chID, req.IsReady); err != nil {
			writeSocialError(w, err)
			return
		}
		mids, _ := db.GetChannelMemberIDs(chID)
		globalCommsHub.broadcastToPlayers(mids, map[string]any{
			"type":      "channel.updated",
			"channelId": chID,
			"playerId":  claims.PlayerID,
			"isReady":   req.IsReady,
		})
		writeJSON(w, map[string]any{"ok": true, "isReady": req.IsReady})

	case "mute":
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
		var req struct {
			IsMuted bool `json:"isMuted"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if err := db.SetChannelMutedTx(claims.PlayerID, chID, req.IsMuted); err != nil {
			writeSocialError(w, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true, "isMuted": req.IsMuted})

	default:
		http.NotFound(w, r)
	}
}

// ============================================================================
// Channel Invites & Message Reactions
// ============================================================================

// CommsInvitesHandler serves GET /api/comms/invites.
func CommsInvitesHandler(w http.ResponseWriter, r *http.Request) {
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
	invites, err := db.ListMyPendingChannelInvites(claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"invites": invites})
}

// CommsInvitesSubpathHandler serves POST /api/comms/invites/{inviteId}/respond.
func CommsInvitesSubpathHandler(w http.ResponseWriter, r *http.Request) {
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

	rest := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/comms/invites/"), "/")
	parts := strings.Split(rest, "/")
	if len(parts) != 2 || parts[1] != "respond" {
		http.NotFound(w, r)
		return
	}
	inviteID, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil || inviteID <= 0 {
		http.Error(w, "Valid inviteId required", http.StatusBadRequest)
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	var req struct {
		Accept bool `json:"accept"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	ch, chID, status, err := db.RespondToChannelInviteTx(claims.PlayerID, inviteID, req.Accept)
	if err != nil {
		writeSocialError(w, err)
		return
	}
	hydrateChannelPresence(ch)
	if chID > 0 {
		mids, _ := db.GetChannelMemberIDs(chID)
		mids = append(mids, claims.PlayerID)
		globalCommsHub.broadcastToPlayers(mids, map[string]any{
			"type":      "channel.updated",
			"channelId": chID,
			"inviteId":  inviteID,
			"status":    status,
		})
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":  status,
		"channel": ch,
	})
}

// CommsReactionsHandler serves POST /api/comms/reactions { scope, messageId, emoji }.
func CommsReactionsHandler(w http.ResponseWriter, r *http.Request) {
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
	if !enforceRateLimit(w, commsRateLimiter, rateLimitKeyForPlayer("reactions", claims.PlayerID)) {
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	var req struct {
		Scope     string `json:"scope"` // "channel" | "e2ee_dm"
		MessageID int64  `json:"messageId"`
		Emoji     string `json:"emoji"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.MessageID <= 0 {
		http.Error(w, "Valid scope, messageId, and emoji required", http.StatusBadRequest)
		return
	}

	reactions, notifyIDs, targetID, err := db.ToggleMessageReactionTx(claims.PlayerID, req.Scope, req.MessageID, req.Emoji)
	if err != nil {
		writeSocialError(w, err)
		return
	}
	globalCommsHub.broadcastToPlayers(notifyIDs, map[string]any{
		"type":      "reaction.updated",
		"scope":     req.Scope,
		"targetId":  targetID,
		"messageId": req.MessageID,
		"reactions": reactions,
	})
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"messageId": req.MessageID,
		"reactions": reactions,
	})
}
