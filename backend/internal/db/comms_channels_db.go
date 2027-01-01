package db

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"space-pirates-arena-server/internal/models"
	"github.com/lib/pq"
)

// ============================================================================
// Standard (TLS) DM Channels, Parties & Group Channels
// ============================================================================

// GetOrCreateDirectChannelTx opens or creates a standard (TLS-encrypted) DM channel between two commanders.
func GetOrCreateDirectChannelTx(callerID, peerID int) (*models.CommsChannelSummary, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	pa, pb, err := CanonicalParticipantPair(callerID, peerID)
	if err != nil {
		return nil, err
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var peerActive bool
	if err := tx.QueryRow(`SELECT is_active FROM public.players WHERE id = $1`, peerID).Scan(&peerActive); err != nil || !peerActive {
		return nil, ErrRecipientNotFound
	}
	if err := checkDMAllowedTx(tx, callerID, peerID); err != nil {
		return nil, err
	}

	var chID int64
	err = tx.QueryRow(`
		SELECT id FROM public.comms_channels
		 WHERE kind = 'dm' AND dm_user_a_id = $1 AND dm_user_b_id = $2
	`, pa, pb).Scan(&chID)
	if errors.Is(err, sql.ErrNoRows) {
		err = tx.QueryRow(`
			INSERT INTO public.comms_channels (kind, name, max_members, dm_user_a_id, dm_user_b_id, is_active)
			VALUES ('dm', '', 2, $1, $2, TRUE)
			RETURNING id
		`, pa, pb).Scan(&chID)
	}
	if err != nil {
		return nil, err
	}

	// Ensure both membership rows exist
	if _, err := tx.Exec(`
		INSERT INTO public.comms_channel_members (channel_id, player_id, role)
		VALUES ($1, $2, 'member'), ($1, $3, 'member')
		ON CONFLICT (channel_id, player_id) DO NOTHING
	`, chID, pa, pb); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return GetChannelDetail(callerID, chID)
}

// CreatePartyTx creates a new active Party (Squad) for callerID (enforces max 1 active party per player).
func CreatePartyTx(leaderID int, name string, maxMembers int) (*models.CommsChannelSummary, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	cleanName, err := ValidateChannelName(name, false)
	if err != nil {
		return nil, err
	}
	if cleanName == "" {
		cleanName = "Strike Squad"
	}
	if maxMembers <= 0 {
		maxMembers = DefaultPartyMaxMembers
	}
	if maxMembers < 2 {
		maxMembers = 2
	}
	if maxMembers > MaxPartyMembersCap {
		maxMembers = MaxPartyMembersCap
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	// Lock player row to prevent race creating two concurrent parties
	var pID int
	if err := tx.QueryRow(`SELECT id FROM public.players WHERE id = $1 FOR UPDATE`, leaderID).Scan(&pID); err != nil {
		return nil, ErrPlayerNotFound
	}

	var existingPartyID int64
	err = tx.QueryRow(`
		SELECT c.id
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id
		 WHERE c.kind = 'party' AND c.is_active = TRUE AND m.player_id = $1
		 LIMIT 1
	`, leaderID).Scan(&existingPartyID)
	if err == nil {
		return nil, ErrAlreadyInParty
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	var chID int64
	if err := tx.QueryRow(`
		INSERT INTO public.comms_channels (kind, name, owner_id, max_members, is_active)
		VALUES ('party', $1, $2, $3, TRUE)
		RETURNING id
	`, cleanName, leaderID, maxMembers).Scan(&chID); err != nil {
		return nil, err
	}

	if _, err := tx.Exec(`
		INSERT INTO public.comms_channel_members (channel_id, player_id, role, is_ready)
		VALUES ($1, $2, 'leader', FALSE)
	`, chID, leaderID); err != nil {
		return nil, err
	}

	if err := insertSystemChannelMsgTx(tx, chID, fmt.Sprintf("Party \"%s\" formed.", cleanName)); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return GetChannelDetail(leaderID, chID)
}

// CreateGroupChannelTx creates a persistent named Group Chat and optionally invites/adds initial members.
// Returns the created channel detail and the slice of non-blocked, non-friend player IDs for whom a
// pending channel invitation row was actually inserted.
func CreateGroupChannelTx(ownerID int, name string, memberIDs []int) (*models.CommsChannelSummary, []int, error) {
	if Conn == nil {
		return nil, nil, errors.New("database connection not initialized")
	}
	cleanName, err := ValidateChannelName(name, true)
	if err != nil {
		return nil, nil, err
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var chID int64
	if err := tx.QueryRow(`
		INSERT INTO public.comms_channels (kind, name, owner_id, max_members, is_active)
		VALUES ('group', $1, $2, $3, TRUE)
		RETURNING id
	`, cleanName, ownerID, DefaultGroupMaxMembers).Scan(&chID); err != nil {
		return nil, nil, err
	}

	if _, err := tx.Exec(`
		INSERT INTO public.comms_channel_members (channel_id, player_id, role)
		VALUES ($1, $2, 'leader')
	`, chID, ownerID); err != nil {
		return nil, nil, err
	}

	// Add invited non-blocked active friends directly, or create pending invite for non-friends
	seen := map[int]bool{ownerID: true}
	friendMemberIDs := make([]int64, 0, len(memberIDs))
	nonFriendInviteIDs := make([]int64, 0, len(memberIDs))
	added := 1
	for _, mid := range memberIDs {
		if mid <= 0 || seen[mid] || added >= DefaultGroupMaxMembers {
			continue
		}
		seen[mid] = true
		var active bool
		err := tx.QueryRow(`SELECT is_active FROM public.players WHERE id = $1`, mid).Scan(&active)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return nil, nil, err
		}
		if !active {
			continue
		}
		blocked, err := isBlockedBetweenTx(tx, ownerID, mid)
		if err != nil {
			return nil, nil, err
		}
		if blocked {
			continue
		}
		friends, err := areFriendsTx(tx, ownerID, mid)
		if err != nil {
			return nil, nil, err
		}
		if friends {
			friendMemberIDs = append(friendMemberIDs, int64(mid))
			added++
		} else {
			nonFriendInviteIDs = append(nonFriendInviteIDs, int64(mid))
		}
	}

	if len(friendMemberIDs) > 0 {
		if _, err := tx.Exec(`
			INSERT INTO public.comms_channel_members (channel_id, player_id, role)
			SELECT $1, uid, 'member'
			  FROM UNNEST($2::int[]) AS t(uid)
			ON CONFLICT (channel_id, player_id) DO NOTHING
		`, chID, pq.Array(friendMemberIDs)); err != nil {
			return nil, nil, err
		}
	}

	invitedIDs := make([]int, 0, len(nonFriendInviteIDs))
	if len(nonFriendInviteIDs) > 0 {
		invRows, err := tx.Query(`
			INSERT INTO public.comms_channel_invites (channel_id, inviter_id, invitee_id, status)
			SELECT $1, $2, uid, 'pending'
			  FROM UNNEST($3::int[]) AS t(uid)
			ON CONFLICT DO NOTHING
			RETURNING invitee_id
		`, chID, ownerID, pq.Array(nonFriendInviteIDs))
		if err != nil {
			return nil, nil, err
		}
		for invRows.Next() {
			var id int
			if err := invRows.Scan(&id); err != nil {
				_ = invRows.Close()
				return nil, nil, err
			}
			invitedIDs = append(invitedIDs, id)
		}
		if err := invRows.Err(); err != nil {
			_ = invRows.Close()
			return nil, nil, err
		}
		if err := invRows.Close(); err != nil {
			return nil, nil, err
		}
	}

	if err := insertSystemChannelMsgTx(tx, chID, fmt.Sprintf("Group channel \"%s\" created.", cleanName)); err != nil {
		return nil, nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	ch, err := GetChannelDetail(ownerID, chID)
	if err != nil {
		return nil, nil, err
	}
	return ch, invitedIDs, nil
}

func insertSystemChannelMsgTx(tx *sql.Tx, channelID int64, body string) error {
	cid := fmt.Sprintf("sys-%d-%d", channelID, time.Now().UnixNano())
	var msgID int64
	var createdAt time.Time
	if err := tx.QueryRow(`
		INSERT INTO public.comms_channel_messages (client_msg_id, channel_id, sender_id, msg_type, body)
		VALUES ($1, $2, NULL, 'system', $3)
		RETURNING id, created_at
	`, cid, channelID, body).Scan(&msgID, &createdAt); err != nil {
		return err
	}
	_, err := tx.Exec(`
		UPDATE public.comms_channels
		   SET last_message_id = $1, last_message_at = $2, updated_at = NOW()
		 WHERE id = $3
	`, msgID, createdAt, channelID)
	return err
}

func GetMyActiveParty(playerID int) (*models.CommsChannelSummary, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	var chID int64
	err := Conn.QueryRow(`
		SELECT c.id
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id
		 WHERE c.kind = 'party' AND c.is_active = TRUE AND m.player_id = $1
		 LIMIT 1
	`, playerID).Scan(&chID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return GetChannelDetail(playerID, chID)
}

// ListMyChannels returns all active channels of the specified kind (or all kinds if kind == "") for playerID.
func ListMyChannels(playerID int, kind string) ([]models.CommsChannelSummary, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	args := []any{playerID}
	kindClause := ""
	if kind != "" {
		kindClause = " AND c.kind = $2"
		args = append(args, kind)
	}

	rows, err := Conn.Query(`
		SELECT c.id, c.kind, c.name, c.owner_id, c.max_members, c.linked_room_id, c.is_active,
		       my.role, my.is_ready, my.is_muted, my.last_read_message_id,
		       c.last_message_at, c.created_at,
		       (SELECT COUNT(*) FROM public.comms_channel_members cm WHERE cm.channel_id = c.id) AS member_count,
		       (SELECT COUNT(*)
		          FROM public.comms_channel_messages u
		         WHERE u.channel_id = c.id
		           AND u.id > my.last_read_message_id
		           AND (u.sender_id IS NULL OR u.sender_id <> $1)
		           AND u.deleted_at IS NULL
		       ) AS unread_count,
		       lm.id, lm.client_msg_id, lm.sender_id, COALESCE(lmp.username, ''), lm.msg_type,
		       CASE WHEN lm.deleted_at IS NOT NULL THEN '' ELSE lm.body END,
		       lm.deleted_at, lm.created_at,
		       CASE WHEN c.kind = 'dm'
		            THEN (CASE WHEN c.dm_user_a_id = $1 THEN c.dm_user_b_id ELSE c.dm_user_a_id END)
		            ELSE 0
		       END AS peer_id
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members my ON my.channel_id = c.id AND my.player_id = $1
		  LEFT JOIN public.comms_channel_messages lm ON lm.id = c.last_message_id
		  LEFT JOIN public.players lmp ON lmp.id = lm.sender_id
		 WHERE c.is_active = TRUE`+kindClause+`
		 ORDER BY c.last_message_at DESC NULLS LAST, c.id DESC
	`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.CommsChannelSummary, 0)
	dmPeerIDs := make([]int, 0)
	dmIdxByChannel := make(map[int64]int)

	for rows.Next() {
		var ch models.CommsChannelSummary
		var ownerID sql.NullInt64
		var lastAt sql.NullTime
		var lmID, lmSender sql.NullInt64
		var lmClientID, lmSenderName, lmType, lmBody sql.NullString
		var lmDeleted, lmCreated sql.NullTime
		var peerID int

		if err := rows.Scan(
			&ch.ID, &ch.Kind, &ch.Name, &ownerID, &ch.MaxMembers, &ch.LinkedRoomID, &ch.IsActive,
			&ch.MyRole, &ch.MyIsReady, &ch.MyIsMuted, &ch.MyLastReadID,
			&lastAt, &ch.CreatedAt, &ch.MemberCount, &ch.UnreadCount,
			&lmID, &lmClientID, &lmSender, &lmSenderName, &lmType, &lmBody, &lmDeleted, &lmCreated,
			&peerID,
		); err != nil {
			return nil, err
		}
		if ownerID.Valid {
			v := int(ownerID.Int64)
			ch.OwnerID = &v
		}
		if lastAt.Valid {
			t := lastAt.Time
			ch.LastMessageAt = &t
		}
		if lmID.Valid {
			m := &models.CommsChannelMessage{
				ID:             lmID.Int64,
				ClientMsgID:    lmClientID.String,
				ChannelID:      ch.ID,
				SenderUsername: lmSenderName.String,
				MsgType:        lmType.String,
				Body:           lmBody.String,
				CreatedAt:      lmCreated.Time,
			}
			if lmSender.Valid {
				v := int(lmSender.Int64)
				m.SenderID = &v
			}
			if lmDeleted.Valid {
				t := lmDeleted.Time
				m.DeletedAt = &t
			}
			ch.LastMessage = m
		}
		if peerID > 0 {
			ch.PeerPlayerID = peerID
			dmPeerIDs = append(dmPeerIDs, peerID)
			dmIdxByChannel[ch.ID] = len(out)
		}
		out = append(out, ch)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	_ = rows.Close()

	// Hydrate DM peer profile + read receipt in one batch query after releasing the first connection
	if len(dmPeerIDs) > 0 {
		pRows, err := Conn.Query(`
			SELECT p.id, p.username, COALESCE(r.title, ''),
			       COALESCE(ss.presence_status, 'online'),
			       COALESCE(ss.activity_status, ''),
			       COALESCE(ss.custom_status, ''),
			       (k.id IS NOT NULL),
			       COALESCE(ss.e2ee_opt_in, FALSE)
			  FROM public.players p
			  LEFT JOIN public.lore_naval_ranks r ON r.rank_id = p.rank_id
			  LEFT JOIN public.player_social_settings ss ON ss.player_id = p.id
			  LEFT JOIN public.e2ee_user_key_bundles k ON k.player_id = p.id AND k.is_active = TRUE
			 WHERE p.id = ANY($1)
		`, pq.Array(dmPeerIDs))
		if err != nil {
			return nil, err
		}
		defer pRows.Close()
		type peerInfo struct {
			username, rank, pres, act, custom string
			hasKey, optIn                     bool
		}
		infoMap := make(map[int]peerInfo)
		for pRows.Next() {
			var id int
			var pi peerInfo
			if err := pRows.Scan(&id, &pi.username, &pi.rank, &pi.pres, &pi.act, &pi.custom, &pi.hasKey, &pi.optIn); err != nil {
				return nil, err
			}
			infoMap[id] = pi
		}
		if err := pRows.Err(); err != nil {
			return nil, err
		}
		for _, idx := range dmIdxByChannel {
			if pi, ok := infoMap[out[idx].PeerPlayerID]; ok {
				out[idx].PeerUsername = pi.username
				out[idx].PeerRankTitle = pi.rank
				out[idx].PeerPresence = pi.pres
				out[idx].PeerActivity = pi.act
				out[idx].PeerCustomStatus = pi.custom
				out[idx].PeerHasE2EEKey = pi.hasKey
				out[idx].PeerE2EEOptIn = pi.optIn
				if out[idx].Name == "" {
					out[idx].Name = pi.username
				}
			}
		}
	}

	return out, nil
}

// GetChannelDetail loads a channel and its full member list (requires caller to be a member).
func GetChannelDetail(playerID int, channelID int64) (*models.CommsChannelSummary, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	var ch models.CommsChannelSummary
	var ownerID sql.NullInt64
	var lastAt sql.NullTime

	err := Conn.QueryRow(`
		SELECT c.id, c.kind, c.name, c.owner_id, c.max_members, c.linked_room_id, c.is_active,
		       my.role, my.is_ready, my.is_muted, my.last_read_message_id,
		       c.last_message_at, c.created_at
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members my ON my.channel_id = c.id AND my.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE
	`, channelID, playerID).Scan(
		&ch.ID, &ch.Kind, &ch.Name, &ownerID, &ch.MaxMembers, &ch.LinkedRoomID, &ch.IsActive,
		&ch.MyRole, &ch.MyIsReady, &ch.MyIsMuted, &ch.MyLastReadID,
		&lastAt, &ch.CreatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotChannelMember
	}
	if err != nil {
		return nil, err
	}
	if ownerID.Valid {
		v := int(ownerID.Int64)
		ch.OwnerID = &v
	}
	if lastAt.Valid {
		t := lastAt.Time
		ch.LastMessageAt = &t
	}

	mRows, err := Conn.Query(`
		SELECT cm.channel_id, cm.player_id, COALESCE(p.username, ''),
		       COALESCE(r.title, ''), COALESCE(r.abbreviation, ''),
		       cm.role, cm.is_ready, cm.is_muted, cm.last_read_message_id,
		       COALESCE(ss.presence_status, 'online'),
		       COALESCE(ss.activity_status, ''),
		       COALESCE(ss.custom_status, ''),
		       ss.last_seen_at,
		       (k.id IS NOT NULL),
		       COALESCE(ss.e2ee_opt_in, FALSE),
		       cm.joined_at
		  FROM public.comms_channel_members cm
		  JOIN public.players p ON p.id = cm.player_id
		  LEFT JOIN public.lore_naval_ranks r ON r.rank_id = p.rank_id
		  LEFT JOIN public.player_social_settings ss ON ss.player_id = p.id
		  LEFT JOIN public.e2ee_user_key_bundles k ON k.player_id = p.id AND k.is_active = TRUE
		 WHERE cm.channel_id = $1
		 ORDER BY (cm.role = 'leader') DESC, cm.joined_at ASC
	`, channelID)
	if err != nil {
		return nil, err
	}
	defer mRows.Close()

	ch.Members = make([]models.CommsChannelMember, 0)
	for mRows.Next() {
		var m models.CommsChannelMember
		var lastSeen sql.NullTime
		if err := mRows.Scan(
			&m.ChannelID, &m.PlayerID, &m.Username, &m.RankTitle, &m.RankAbbreviation,
			&m.Role, &m.IsReady, &m.IsMuted, &m.LastReadMessageID,
			&m.PresenceStatus, &m.ActivityStatus, &m.CustomStatus, &lastSeen,
			&m.HasE2EEKey, &m.E2EEOptIn, &m.JoinedAt,
		); err != nil {
			return nil, err
		}
		if lastSeen.Valid {
			t := lastSeen.Time
			m.LastSeenAt = &t
		}
		if ch.Kind == models.ChannelKindDM && m.PlayerID != playerID {
			ch.PeerPlayerID = m.PlayerID
			ch.PeerUsername = m.Username
			ch.PeerRankTitle = m.RankTitle
			ch.PeerPresence = m.PresenceStatus
			ch.PeerActivity = m.ActivityStatus
			ch.PeerCustomStatus = m.CustomStatus
			ch.PeerHasE2EEKey = m.HasE2EEKey
			ch.PeerE2EEOptIn = m.E2EEOptIn
			ch.PeerLastReadID = m.LastReadMessageID
			if ch.Name == "" {
				ch.Name = m.Username
			}
		}
		ch.Members = append(ch.Members, m)
	}
	if err := mRows.Err(); err != nil {
		return nil, err
	}
	ch.MemberCount = len(ch.Members)
	return &ch, nil
}

func GetChannelMemberIDs(channelID int64) ([]int, error) {
	if Conn == nil {
		return nil, nil
	}
	rows, err := Conn.Query(`SELECT player_id FROM public.comms_channel_members WHERE channel_id = $1`, channelID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []int
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return ids, nil
}

// InviteToChannelTx invites targetID to a Party or Group channel.
func InviteToChannelTx(inviterID int, channelID int64, inviteeID int) (*models.CommsChannelInvite, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if inviterID == inviteeID || inviteeID <= 0 {
		return nil, errors.New("invalid invitee")
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var kind, name string
	var maxMembers int
	var myRole string
	err = tx.QueryRow(`
		SELECT c.kind, c.name, c.max_members, m.role
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id AND m.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE
		 FOR UPDATE OF c
	`, channelID, inviterID).Scan(&kind, &name, &maxMembers, &myRole)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotChannelMember
	}
	if err != nil {
		return nil, err
	}
	if kind == models.ChannelKindDM {
		return nil, errors.New("cannot invite members to a direct message")
	}

	var curCount int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM public.comms_channel_members WHERE channel_id = $1`, channelID).Scan(&curCount); err != nil {
		return nil, err
	}
	if curCount >= maxMembers {
		return nil, ErrChannelFull
	}

	var inviteeUsername string
	var inviteeActive bool
	err = tx.QueryRow(`SELECT username, is_active FROM public.players WHERE id = $1`, inviteeID).Scan(&inviteeUsername, &inviteeActive)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrRecipientNotFound
	}
	if err != nil {
		return nil, err
	}
	if !inviteeActive {
		return nil, ErrRecipientNotFound
	}
	blocked, err := isBlockedBetweenTx(tx, inviterID, inviteeID)
	if err != nil {
		return nil, err
	}
	if blocked {
		return nil, ErrPlayerBlocked
	}

	var alreadyMember bool
	if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.comms_channel_members WHERE channel_id = $1 AND player_id = $2)`, channelID, inviteeID).Scan(&alreadyMember); err != nil {
		return nil, err
	}
	if alreadyMember {
		return nil, errors.New("commander is already in this channel")
	}

	if kind == models.ChannelKindParty {
		var inOtherParty bool
		if err := tx.QueryRow(`
			SELECT EXISTS(
				SELECT 1 FROM public.comms_channels c
				JOIN public.comms_channel_members m ON m.channel_id = c.id
				WHERE c.kind = 'party' AND c.is_active = TRUE AND m.player_id = $1
			)
		`, inviteeID).Scan(&inOtherParty); err != nil {
			return nil, err
		}
		if inOtherParty {
			return nil, ErrTargetAlreadyInParty
		}
	}

	var inviterUsername string
	if err := tx.QueryRow(`SELECT username FROM public.players WHERE id = $1`, inviterID).Scan(&inviterUsername); err != nil {
		return nil, err
	}

	var inv models.CommsChannelInvite
	var exp sql.NullTime
	err = tx.QueryRow(`
		INSERT INTO public.comms_channel_invites (channel_id, inviter_id, invitee_id, status, expires_at)
		VALUES ($1, $2, $3, 'pending', CASE WHEN $4 = 'party' THEN NOW() + INTERVAL '30 minutes' ELSE NULL END)
		ON CONFLICT (channel_id, invitee_id) WHERE status = 'pending' DO UPDATE
		   SET inviter_id = EXCLUDED.inviter_id,
		       expires_at = EXCLUDED.expires_at,
		       updated_at = NOW()
		RETURNING id, channel_id, inviter_id, invitee_id, status, expires_at, created_at
	`, channelID, inviterID, inviteeID, kind).Scan(
		&inv.ID, &inv.ChannelID, &inv.InviterID, &inv.InviteeID, &inv.Status, &exp, &inv.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	if exp.Valid {
		t := exp.Time
		inv.ExpiresAt = &t
	}
	inv.ChannelKind = kind
	inv.ChannelName = name
	inv.InviterUsername = inviterUsername
	inv.InviteeUsername = inviteeUsername

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &inv, nil
}

func ListMyPendingChannelInvites(playerID int) ([]models.CommsChannelInvite, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	rows, err := Conn.Query(`
		SELECT i.id, i.channel_id, c.kind, c.name,
		       i.inviter_id, COALESCE(inv.username, ''),
		       i.invitee_id, COALESCE(tee.username, ''),
		       i.status, i.expires_at, i.created_at
		  FROM public.comms_channel_invites i
		  JOIN public.comms_channels c ON c.id = i.channel_id
		  JOIN public.players inv ON inv.id = i.inviter_id
		  JOIN public.players tee ON tee.id = i.invitee_id
		 WHERE i.invitee_id = $1
		   AND i.status = 'pending'
		   AND c.is_active = TRUE
		   AND (i.expires_at IS NULL OR i.expires_at > NOW())
		 ORDER BY i.created_at DESC
	`, playerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.CommsChannelInvite, 0)
	for rows.Next() {
		var inv models.CommsChannelInvite
		var exp sql.NullTime
		if err := rows.Scan(
			&inv.ID, &inv.ChannelID, &inv.ChannelKind, &inv.ChannelName,
			&inv.InviterID, &inv.InviterUsername, &inv.InviteeID, &inv.InviteeUsername,
			&inv.Status, &exp, &inv.CreatedAt,
		); err != nil {
			return nil, err
		}
		if exp.Valid {
			t := exp.Time
			inv.ExpiresAt = &t
		}
		out = append(out, inv)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

// RespondToChannelInviteTx accepts or declines a pending invite. On accept, adds invitee to the channel.
func RespondToChannelInviteTx(playerID int, inviteID int64, accept bool) (*models.CommsChannelSummary, int64, string, error) {
	if Conn == nil {
		return nil, 0, "", errors.New("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return nil, 0, "", err
	}
	defer func() { _ = tx.Rollback() }()

	var username string
	if accept {
		// Lock accepting player row first (matching CreatePartyTx lock ordering) so
		// concurrent invite accepts / party creates cannot place a player into two parties.
		if err := tx.QueryRow(`SELECT username FROM public.players WHERE id = $1 FOR UPDATE`, playerID).Scan(&username); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, 0, "", ErrPlayerNotFound
			}
			return nil, 0, "", err
		}
	}

	var chID int64
	var kind string
	var maxMembers int
	var isActive bool
	var exp sql.NullTime
	err = tx.QueryRow(`
		SELECT i.channel_id, c.kind, c.max_members, c.is_active, i.expires_at
		  FROM public.comms_channel_invites i
		  JOIN public.comms_channels c ON c.id = i.channel_id
		 WHERE i.id = $1 AND i.invitee_id = $2 AND i.status = 'pending'
		 FOR UPDATE OF i, c
	`, inviteID, playerID).Scan(&chID, &kind, &maxMembers, &isActive, &exp)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, 0, "", ErrInviteNotFound
	}
	if err != nil {
		return nil, 0, "", err
	}
	if !isActive || (exp.Valid && time.Now().After(exp.Time)) {
		if _, err := tx.Exec(`UPDATE public.comms_channel_invites SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, inviteID); err != nil {
			return nil, 0, "", err
		}
		if err := tx.Commit(); err != nil {
			return nil, 0, "", err
		}
		return nil, chID, "cancelled", ErrInviteNotFound
	}

	if !accept {
		if _, err := tx.Exec(`UPDATE public.comms_channel_invites SET status = 'declined', updated_at = NOW() WHERE id = $1`, inviteID); err != nil {
			return nil, 0, "", err
		}
		if err := tx.Commit(); err != nil {
			return nil, 0, "", err
		}
		return nil, chID, "declined", nil
	}

	if kind == models.ChannelKindParty {
		var inParty bool
		if err := tx.QueryRow(`
			SELECT EXISTS(
				SELECT 1 FROM public.comms_channels c
				JOIN public.comms_channel_members m ON m.channel_id = c.id
				WHERE c.kind = 'party' AND c.is_active = TRUE AND m.player_id = $1
			)
		`, playerID).Scan(&inParty); err != nil {
			return nil, 0, "", err
		}
		if inParty {
			return nil, 0, "", ErrAlreadyInParty
		}
	}

	var curCount int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM public.comms_channel_members WHERE channel_id = $1`, chID).Scan(&curCount); err != nil {
		return nil, 0, "", err
	}
	if curCount >= maxMembers {
		return nil, 0, "", ErrChannelFull
	}

	if _, err := tx.Exec(`
		INSERT INTO public.comms_channel_members (channel_id, player_id, role, is_ready)
		VALUES ($1, $2, 'member', FALSE)
		ON CONFLICT (channel_id, player_id) DO NOTHING
	`, chID, playerID); err != nil {
		return nil, 0, "", err
	}
	if _, err := tx.Exec(`UPDATE public.comms_channel_invites SET status = 'accepted', updated_at = NOW() WHERE id = $1`, inviteID); err != nil {
		return nil, 0, "", err
	}

	if username != "" {
		if err := insertSystemChannelMsgTx(tx, chID, fmt.Sprintf("%s joined.", username)); err != nil {
			return nil, 0, "", err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, 0, "", err
	}
	ch, err := GetChannelDetail(playerID, chID)
	return ch, chID, "accepted", err
}

// LeaveChannelTx removes caller from a Party or Group, auto-promoting next member if leader leaves,
// or disbanding the channel if it becomes empty.
func LeaveChannelTx(playerID int, channelID int64) (remainingMemberIDs []int, disbanded bool, err error) {
	if Conn == nil {
		return nil, false, errors.New("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return nil, false, err
	}
	defer func() { _ = tx.Rollback() }()

	var kind, myRole string
	err = tx.QueryRow(`
		SELECT c.kind, m.role
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id AND m.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE
		 FOR UPDATE OF c
	`, channelID, playerID).Scan(&kind, &myRole)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, false, ErrNotChannelMember
	}
	if err != nil {
		return nil, false, err
	}
	if kind == models.ChannelKindDM {
		return nil, false, errors.New("cannot leave a direct message thread")
	}

	var username string
	if err := tx.QueryRow(`SELECT username FROM public.players WHERE id = $1`, playerID).Scan(&username); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, false, err
	}

	if _, err := tx.Exec(`DELETE FROM public.comms_channel_members WHERE channel_id = $1 AND player_id = $2`, channelID, playerID); err != nil {
		return nil, false, err
	}

	rows, err := tx.Query(`SELECT player_id FROM public.comms_channel_members WHERE channel_id = $1 ORDER BY joined_at ASC`, channelID)
	if err != nil {
		return nil, false, err
	}
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err != nil {
			_ = rows.Close()
			return nil, false, err
		}
		remainingMemberIDs = append(remainingMemberIDs, id)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, false, err
	}
	if err := rows.Close(); err != nil {
		return nil, false, err
	}

	if len(remainingMemberIDs) == 0 {
		disbanded = true
		if _, err := tx.Exec(`UPDATE public.comms_channels SET is_active = FALSE, updated_at = NOW() WHERE id = $1`, channelID); err != nil {
			return nil, false, err
		}
		if _, err := tx.Exec(`UPDATE public.comms_channel_invites SET status = 'cancelled', updated_at = NOW() WHERE channel_id = $1 AND status = 'pending'`, channelID); err != nil {
			return nil, false, err
		}
	} else {
		if myRole == "leader" {
			nextLeader := remainingMemberIDs[0]
			if _, err := tx.Exec(`UPDATE public.comms_channel_members SET role = 'leader' WHERE channel_id = $1 AND player_id = $2`, channelID, nextLeader); err != nil {
				return nil, false, err
			}
			if _, err := tx.Exec(`UPDATE public.comms_channels SET owner_id = $1, updated_at = NOW() WHERE id = $2`, nextLeader, channelID); err != nil {
				return nil, false, err
			}
		}
		if username != "" {
			if err := insertSystemChannelMsgTx(tx, channelID, fmt.Sprintf("%s left.", username)); err != nil {
				return nil, false, err
			}
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, false, err
	}
	return remainingMemberIDs, disbanded, nil
}

func KickChannelMemberTx(leaderID int, channelID int64, targetID int) ([]int, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if leaderID == targetID {
		return nil, errors.New("use leave to exit the channel yourself")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var kind, role string
	err = tx.QueryRow(`
		SELECT c.kind, m.role
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id AND m.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE
		 FOR UPDATE OF c
	`, channelID, leaderID).Scan(&kind, &role)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotChannelMember
	}
	if err != nil {
		return nil, err
	}
	if kind == models.ChannelKindDM || role != "leader" {
		return nil, ErrNotChannelLeader
	}

	res, err := tx.Exec(`DELETE FROM public.comms_channel_members WHERE channel_id = $1 AND player_id = $2`, channelID, targetID)
	if err != nil {
		return nil, err
	}
	aff, err := res.RowsAffected()
	if err != nil {
		return nil, err
	}
	if aff == 0 {
		return nil, ErrNotChannelMember
	}

	var targetName string
	if err := tx.QueryRow(`SELECT username FROM public.players WHERE id = $1`, targetID).Scan(&targetName); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if targetName != "" {
		if err := insertSystemChannelMsgTx(tx, channelID, fmt.Sprintf("%s was removed from the channel.", targetName)); err != nil {
			return nil, err
		}
	}

	rows, err := tx.Query(`SELECT player_id FROM public.comms_channel_members WHERE channel_id = $1`, channelID)
	if err != nil {
		return nil, err
	}
	var remaining []int
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err != nil {
			_ = rows.Close()
			return nil, err
		}
		remaining = append(remaining, id)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, err
	}
	if err := rows.Close(); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return remaining, nil
}

func PromoteChannelLeaderTx(leaderID int, channelID int64, targetID int) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	if leaderID == targetID {
		return nil
	}
	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var role string
	err = tx.QueryRow(`
		SELECT m.role
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id AND m.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE AND c.kind <> 'dm'
		 FOR UPDATE OF c
	`, channelID, leaderID).Scan(&role)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotChannelMember
	}
	if err != nil {
		return err
	}
	if role != "leader" {
		return ErrNotChannelLeader
	}

	var targetExists bool
	if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.comms_channel_members WHERE channel_id = $1 AND player_id = $2)`, channelID, targetID).Scan(&targetExists); err != nil {
		return err
	}
	if !targetExists {
		return ErrNotChannelMember
	}

	if _, err := tx.Exec(`UPDATE public.comms_channel_members SET role = 'member' WHERE channel_id = $1 AND player_id = $2`, channelID, leaderID); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE public.comms_channel_members SET role = 'leader' WHERE channel_id = $1 AND player_id = $2`, channelID, targetID); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE public.comms_channels SET owner_id = $1, updated_at = NOW() WHERE id = $2`, targetID, channelID); err != nil {
		return err
	}
	var targetName string
	if err := tx.QueryRow(`SELECT username FROM public.players WHERE id = $1`, targetID).Scan(&targetName); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if targetName != "" {
		if err := insertSystemChannelMsgTx(tx, channelID, fmt.Sprintf("%s is now leader.", targetName)); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func SetPartyReadyTx(playerID int, channelID int64, ready bool) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	res, err := Conn.Exec(`
		UPDATE public.comms_channel_members cm
		   SET is_ready = $3
		  FROM public.comms_channels c
		 WHERE cm.channel_id = c.id
		   AND c.id = $1
		   AND c.kind = 'party'
		   AND c.is_active = TRUE
		   AND cm.player_id = $2
	`, channelID, playerID, ready)
	if err != nil {
		return err
	}
	aff, _ := res.RowsAffected()
	if aff == 0 {
		return ErrNotChannelMember
	}
	return nil
}

func SetChannelMutedTx(playerID int, channelID int64, muted bool) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	res, err := Conn.Exec(`
		UPDATE public.comms_channel_members
		   SET is_muted = $3
		 WHERE channel_id = $1 AND player_id = $2
	`, channelID, playerID, muted)
	if err != nil {
		return err
	}
	aff, _ := res.RowsAffected()
	if aff == 0 {
		return ErrNotChannelMember
	}
	return nil
}

func UpdateChannelMetaTx(playerID int, channelID int64, name *string, linkedRoomID *string) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}

	var cleanName string
	if name != nil {
		var err error
		cleanName, err = ValidateChannelName(*name, true)
		if err != nil {
			return err
		}
	}

	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var kind, role string
	err = tx.QueryRow(`
		SELECT c.kind, m.role
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id AND m.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE
		 FOR UPDATE OF c
	`, channelID, playerID).Scan(&kind, &role)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotChannelMember
	}
	if err != nil {
		return err
	}
	if kind == models.ChannelKindDM || role != "leader" {
		return ErrNotChannelLeader
	}

	if name != nil {
		if _, err := tx.Exec(`UPDATE public.comms_channels SET name = $1, updated_at = NOW() WHERE id = $2`, cleanName, channelID); err != nil {
			return err
		}
	}
	if linkedRoomID != nil {
		rid := truncateUTF8(strings.TrimSpace(*linkedRoomID), 64)
		if _, err := tx.Exec(`UPDATE public.comms_channels SET linked_room_id = $1, updated_at = NOW() WHERE id = $2`, rid, channelID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

