package db

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"space-pirates-arena-server/internal/models"
)

const (
	MaxCustomStatusLen       = 140
	MaxChannelNameLen        = 80
	MaxChannelMessageBodyLen = 4000
	MaxReactionEmojiLen      = 32
	DefaultPartyMaxMembers   = 4
	MaxPartyMembersCap       = 8
	DefaultGroupMaxMembers   = 32
	MaxGroupMembersCap       = 64
)

var (
	ErrPlayerBlocked         = errors.New("messaging or social action is blocked between these players")
	ErrDMFriendsOnly         = errors.New("this commander only accepts direct messages from friends")
	ErrAlreadyFriends        = errors.New("you are already friends with this commander")
	ErrFriendRequestPending  = errors.New("a friend request is already pending")
	ErrRelationshipNotFound  = errors.New("friend request or friendship not found")
	ErrChannelNotFound       = errors.New("channel not found")
	ErrNotChannelMember      = errors.New("you are not a member of this channel")
	ErrNotChannelLeader      = errors.New("only the leader can perform this action")
	ErrChannelFull           = errors.New("channel has reached its maximum member capacity")
	ErrAlreadyInParty        = errors.New("you are already in an active party; leave it first")
	ErrTargetAlreadyInParty  = errors.New("target commander is already in an active party")
	ErrInviteNotFound        = errors.New("channel invitation not found or already resolved")
	ErrMessageNotFound       = errors.New("message not found")
	ErrNotMessageOwner       = errors.New("you can only modify your own messages")
	ErrCannotEditDeletedMsg  = errors.New("cannot edit a deleted message")
)

// ============================================================================
// Pure Validation Helpers (Unit-Tested Without DB)
// ============================================================================

func ValidatePresenceStatus(s string) (string, error) {
	v := strings.ToLower(strings.TrimSpace(s))
	switch v {
	case models.PresenceOnline, models.PresenceAway, models.PresenceDND, models.PresenceInvisible:
		return v, nil
	default:
		return "", fmt.Errorf("invalid presenceStatus %q (must be online, away, dnd, or invisible)", s)
	}
}

func ValidateDMPrivacy(s string) (string, error) {
	v := strings.ToLower(strings.TrimSpace(s))
	switch v {
	case models.DMPrivacyEveryone, models.DMPrivacyFriendsOnly:
		return v, nil
	default:
		return "", fmt.Errorf("invalid dmPrivacy %q (must be everyone or friends_only)", s)
	}
}

func ValidateCustomStatus(s string) (string, error) {
	v := strings.TrimSpace(s)
	if utf8.RuneCountInString(v) > MaxCustomStatusLen {
		return "", fmt.Errorf("customStatus must be <= %d characters", MaxCustomStatusLen)
	}
	return v, nil
}

func ValidateChannelName(s string, required bool) (string, error) {
	v := strings.TrimSpace(s)
	if required && v == "" {
		return "", errors.New("channel name is required")
	}
	if utf8.RuneCountInString(v) > MaxChannelNameLen {
		return "", fmt.Errorf("channel name must be <= %d characters", MaxChannelNameLen)
	}
	return v, nil
}

func ValidateChannelMessageBody(body, msgType string) (string, string, error) {
	mt := strings.ToLower(strings.TrimSpace(msgType))
	if mt == "" {
		mt = models.ChannelMsgTypeText
	}
	switch mt {
	case models.ChannelMsgTypeText, models.ChannelMsgTypeSystem, models.ChannelMsgTypeLobbyInvite:
	default:
		return "", "", fmt.Errorf("invalid msgType %q", msgType)
	}
	trimmed := strings.TrimSpace(body)
	if trimmed == "" {
		return "", "", errors.New("message body cannot be empty")
	}
	if utf8.RuneCountInString(trimmed) > MaxChannelMessageBodyLen {
		return "", "", fmt.Errorf("message body exceeds %d characters", MaxChannelMessageBodyLen)
	}
	return trimmed, mt, nil
}

func ValidateReactionEmoji(emoji string) (string, error) {
	v := strings.TrimSpace(emoji)
	if v == "" || len(v) > MaxReactionEmojiLen {
		return "", errors.New("emoji must be non-empty and <= 32 bytes")
	}
	if strings.ContainsAny(v, "\r\n\t ") {
		return "", errors.New("emoji must not contain whitespace")
	}
	return v, nil
}

// ============================================================================
// Social Settings, Presence & Privacy
// ============================================================================

func GetPlayerSocialSettings(playerID int) (*models.PlayerSocialSettings, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	var s models.PlayerSocialSettings
	err := Conn.QueryRow(`
		SELECT player_id, presence_status, activity_status, custom_status,
		       dm_privacy, e2ee_opt_in, last_seen_at, updated_at
		  FROM public.player_social_settings
		 WHERE player_id = $1
	`, playerID).Scan(
		&s.PlayerID, &s.PresenceStatus, &s.ActivityStatus, &s.CustomStatus,
		&s.DMPrivacy, &s.E2EEOptIn, &s.LastSeenAt, &s.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		now := time.Now().UTC()
		return &models.PlayerSocialSettings{
			PlayerID:       playerID,
			PresenceStatus: models.PresenceOnline,
			ActivityStatus: "",
			CustomStatus:   "",
			DMPrivacy:      models.DMPrivacyEveryone,
			E2EEOptIn:      false,
			LastSeenAt:     now,
			UpdatedAt:      now,
		}, nil
	}
	if err != nil {
		return nil, err
	}
	return &s, nil
}

func UpdatePlayerSocialSettings(playerID int, req models.UpdateSocialSettingsRequest) (*models.PlayerSocialSettings, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	cur, err := GetPlayerSocialSettings(playerID)
	if err != nil {
		return nil, err
	}

	if req.PresenceStatus != nil {
		v, err := ValidatePresenceStatus(*req.PresenceStatus)
		if err != nil {
			return nil, err
		}
		cur.PresenceStatus = v
	}
	if req.ActivityStatus != nil {
		v := strings.TrimSpace(*req.ActivityStatus)
		if len(v) > 32 {
			v = v[:32]
		}
		cur.ActivityStatus = v
	}
	if req.CustomStatus != nil {
		v, err := ValidateCustomStatus(*req.CustomStatus)
		if err != nil {
			return nil, err
		}
		cur.CustomStatus = v
	}
	if req.DMPrivacy != nil {
		v, err := ValidateDMPrivacy(*req.DMPrivacy)
		if err != nil {
			return nil, err
		}
		cur.DMPrivacy = v
	}
	if req.E2EEOptIn != nil {
		cur.E2EEOptIn = *req.E2EEOptIn
	}

	var saved models.PlayerSocialSettings
	err = Conn.QueryRow(`
		INSERT INTO public.player_social_settings (
			player_id, presence_status, activity_status, custom_status,
			dm_privacy, e2ee_opt_in, last_seen_at, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
		ON CONFLICT (player_id) DO UPDATE SET
			presence_status = EXCLUDED.presence_status,
			activity_status = EXCLUDED.activity_status,
			custom_status   = EXCLUDED.custom_status,
			dm_privacy      = EXCLUDED.dm_privacy,
			e2ee_opt_in     = EXCLUDED.e2ee_opt_in,
			last_seen_at    = NOW(),
			updated_at      = NOW()
		RETURNING player_id, presence_status, activity_status, custom_status,
		          dm_privacy, e2ee_opt_in, last_seen_at, updated_at
	`, playerID, cur.PresenceStatus, cur.ActivityStatus, cur.CustomStatus, cur.DMPrivacy, cur.E2EEOptIn).Scan(
		&saved.PlayerID, &saved.PresenceStatus, &saved.ActivityStatus, &saved.CustomStatus,
		&saved.DMPrivacy, &saved.E2EEOptIn, &saved.LastSeenAt, &saved.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &saved, nil
}

func TouchPlayerLastSeen(playerID int) {
	if Conn == nil || playerID <= 0 {
		return
	}
	_, _ = Conn.Exec(`
		INSERT INTO public.player_social_settings (player_id, last_seen_at, updated_at)
		VALUES ($1, NOW(), NOW())
		ON CONFLICT (player_id) DO UPDATE SET last_seen_at = NOW()
	`, playerID)
}

// ============================================================================
// Block & DM Privacy Guards (Shared by Standard DMs, E2EE DMs, Friends & Invites)
// ============================================================================

func isBlockedBetweenTx(tx *sql.Tx, a, b int) (bool, error) {
	var exists bool
	err := tx.QueryRow(`
		SELECT EXISTS(
			SELECT 1 FROM public.player_blocks
			 WHERE (blocker_id = $1 AND blocked_id = $2)
			    OR (blocker_id = $2 AND blocked_id = $1)
		)
	`, a, b).Scan(&exists)
	return exists, err
}

func IsBlockedBetween(a, b int) (bool, error) {
	if Conn == nil {
		return false, nil
	}
	var exists bool
	err := Conn.QueryRow(`
		SELECT EXISTS(
			SELECT 1 FROM public.player_blocks
			 WHERE (blocker_id = $1 AND blocked_id = $2)
			    OR (blocker_id = $2 AND blocked_id = $1)
		)
	`, a, b).Scan(&exists)
	return exists, err
}

func areFriendsTx(tx *sql.Tx, a, b int) (bool, error) {
	low, high, err := CanonicalParticipantPair(a, b)
	if err != nil {
		return false, err
	}
	var exists bool
	err = tx.QueryRow(`
		SELECT EXISTS(
			SELECT 1 FROM public.player_relationships
			 WHERE user_low_id = $1 AND user_high_id = $2 AND status = 'accepted'
		)
	`, low, high).Scan(&exists)
	return exists, err
}

// checkDMAllowedTx enforces bidirectional blocks and recipient's dm_privacy setting.
func checkDMAllowedTx(tx *sql.Tx, senderID, receiverID int) error {
	blocked, err := isBlockedBetweenTx(tx, senderID, receiverID)
	if err != nil {
		return err
	}
	if blocked {
		return ErrPlayerBlocked
	}

	var privacy string
	err = tx.QueryRow(`
		SELECT dm_privacy FROM public.player_social_settings WHERE player_id = $1
	`, receiverID).Scan(&privacy)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if privacy == models.DMPrivacyFriendsOnly {
		friends, err := areFriendsTx(tx, senderID, receiverID)
		if err != nil {
			return err
		}
		if !friends {
			return ErrDMFriendsOnly
		}
	}
	return nil
}

// ============================================================================
// Friends, Friend Requests & Blocks
// ============================================================================

// SendFriendRequestTx creates a pending request, or auto-accepts if target already sent one to caller.
func SendFriendRequestTx(requesterID, targetID int) (relID int64, status string, err error) {
	if Conn == nil {
		return 0, "", errors.New("database connection not initialized")
	}
	low, high, err := CanonicalParticipantPair(requesterID, targetID)
	if err != nil {
		return 0, "", err
	}

	tx, err := Conn.Begin()
	if err != nil {
		return 0, "", err
	}
	defer func() { _ = tx.Rollback() }()

	var targetActive bool
	if err := tx.QueryRow(`SELECT is_active FROM public.players WHERE id = $1`, targetID).Scan(&targetActive); err != nil || !targetActive {
		return 0, "", ErrRecipientNotFound
	}
	blocked, err := isBlockedBetweenTx(tx, requesterID, targetID)
	if err != nil {
		return 0, "", err
	}
	if blocked {
		return 0, "", ErrPlayerBlocked
	}

	var existingID int64
	var existingReq int
	var existingStatus string
	err = tx.QueryRow(`
		SELECT id, requester_id, status
		  FROM public.player_relationships
		 WHERE user_low_id = $1 AND user_high_id = $2
		 FOR UPDATE
	`, low, high).Scan(&existingID, &existingReq, &existingStatus)
	if err == nil {
		if existingStatus == "accepted" {
			return 0, "", ErrAlreadyFriends
		}
		if existingReq == requesterID {
			return 0, "", ErrFriendRequestPending
		}
		// Mutual request: auto-accept!
		if _, err := tx.Exec(`
			UPDATE public.player_relationships
			   SET status = 'accepted', updated_at = NOW()
			 WHERE id = $1
		`, existingID); err != nil {
			return 0, "", err
		}
		if err := tx.Commit(); err != nil {
			return 0, "", err
		}
		return existingID, "accepted", nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return 0, "", err
	}

	err = tx.QueryRow(`
		INSERT INTO public.player_relationships (user_low_id, user_high_id, requester_id, status)
		VALUES ($1, $2, $3, 'pending')
		RETURNING id
	`, low, high, requesterID).Scan(&relID)
	if err != nil {
		return 0, "", err
	}
	if err := tx.Commit(); err != nil {
		return 0, "", err
	}
	return relID, "pending", nil
}

func AcceptFriendRequestTx(playerID, peerID int) (int64, error) {
	if Conn == nil {
		return 0, errors.New("database connection not initialized")
	}
	low, high, err := CanonicalParticipantPair(playerID, peerID)
	if err != nil {
		return 0, err
	}
	var relID int64
	err = Conn.QueryRow(`
		UPDATE public.player_relationships
		   SET status = 'accepted', updated_at = NOW()
		 WHERE user_low_id = $1
		   AND user_high_id = $2
		   AND status = 'pending'
		   AND requester_id = $3
		RETURNING id
	`, low, high, peerID).Scan(&relID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrRelationshipNotFound
	}
	return relID, err
}

// DeclineOrCancelFriendRequestTx removes a pending request (either recipient declines or sender cancels).
func DeclineOrCancelFriendRequestTx(playerID, peerID int) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	low, high, err := CanonicalParticipantPair(playerID, peerID)
	if err != nil {
		return err
	}
	res, err := Conn.Exec(`
		DELETE FROM public.player_relationships
		 WHERE user_low_id = $1 AND user_high_id = $2 AND status = 'pending'
	`, low, high)
	if err != nil {
		return err
	}
	aff, _ := res.RowsAffected()
	if aff == 0 {
		return ErrRelationshipNotFound
	}
	return nil
}

func RemoveFriendTx(playerID, peerID int) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	low, high, err := CanonicalParticipantPair(playerID, peerID)
	if err != nil {
		return err
	}
	res, err := Conn.Exec(`
		DELETE FROM public.player_relationships
		 WHERE user_low_id = $1 AND user_high_id = $2 AND status = 'accepted'
	`, low, high)
	if err != nil {
		return err
	}
	aff, _ := res.RowsAffected()
	if aff == 0 {
		return ErrRelationshipNotFound
	}
	return nil
}

// BlockPlayerTx blocks targetID, drops any friendship/pending request, and cancels pending channel invites between them.
func BlockPlayerTx(blockerID, blockedID int) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	low, high, err := CanonicalParticipantPair(blockerID, blockedID)
	if err != nil {
		return err
	}

	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var exists bool
	if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.players WHERE id = $1)`, blockedID).Scan(&exists); err != nil || !exists {
		return ErrRecipientNotFound
	}

	if _, err := tx.Exec(`
		INSERT INTO public.player_blocks (blocker_id, blocked_id)
		VALUES ($1, $2)
		ON CONFLICT (blocker_id, blocked_id) DO NOTHING
	`, blockerID, blockedID); err != nil {
		return err
	}
	if _, err := tx.Exec(`
		DELETE FROM public.player_relationships
		 WHERE user_low_id = $1 AND user_high_id = $2
	`, low, high); err != nil {
		return err
	}
	if _, err := tx.Exec(`
		UPDATE public.comms_channel_invites
		   SET status = 'cancelled', updated_at = NOW()
		 WHERE status = 'pending'
		   AND ((inviter_id = $1 AND invitee_id = $2) OR (inviter_id = $2 AND invitee_id = $1))
	`, blockerID, blockedID); err != nil {
		return err
	}

	return tx.Commit()
}

func UnblockPlayerTx(blockerID, blockedID int) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	_, err := Conn.Exec(`
		DELETE FROM public.player_blocks
		 WHERE blocker_id = $1 AND blocked_id = $2
	`, blockerID, blockedID)
	return err
}

func ListFriendsAndRequests(playerID int) (*models.FriendsOverviewResponse, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	resp := &models.FriendsOverviewResponse{
		Friends:          make([]models.FriendEntry, 0),
		IncomingRequests: make([]models.FriendEntry, 0),
		OutgoingRequests: make([]models.FriendEntry, 0),
		Blocked:          make([]models.BlockedPlayerEntry, 0),
	}

	rows, err := Conn.Query(`
		SELECT rel.id,
		       CASE WHEN rel.user_low_id = $1 THEN rel.user_high_id ELSE rel.user_low_id END AS peer_id,
		       COALESCE(p.username, ''),
		       COALESCE(r.title, ''),
		       COALESCE(r.abbreviation, ''),
		       rel.status,
		       rel.requester_id,
		       COALESCE(ss.presence_status, 'online'),
		       COALESCE(ss.activity_status, ''),
		       COALESCE(ss.custom_status, ''),
		       ss.last_seen_at,
		       (k.id IS NOT NULL) AS has_e2ee_key,
		       COALESCE(ss.e2ee_opt_in, FALSE),
		       rel.created_at
		  FROM public.player_relationships rel
		  JOIN public.players p
		    ON p.id = (CASE WHEN rel.user_low_id = $1 THEN rel.user_high_id ELSE rel.user_low_id END)
		  LEFT JOIN public.lore_naval_ranks r ON r.rank_id = p.rank_id
		  LEFT JOIN public.player_social_settings ss ON ss.player_id = p.id
		  LEFT JOIN public.e2ee_user_key_bundles k ON k.player_id = p.id AND k.is_active = TRUE
		 WHERE (rel.user_low_id = $1 OR rel.user_high_id = $1)
		   AND p.is_active = TRUE
		 ORDER BY p.username ASC
	`, playerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var f models.FriendEntry
		var relStatus string
		var requesterID int
		var lastSeen sql.NullTime
		if err := rows.Scan(
			&f.RelationshipID, &f.PlayerID, &f.Username, &f.RankTitle, &f.RankAbbreviation,
			&relStatus, &requesterID, &f.PresenceStatus, &f.ActivityStatus, &f.CustomStatus,
			&lastSeen, &f.HasE2EEKey, &f.E2EEOptIn, &f.CreatedAt,
		); err != nil {
			return nil, err
		}
		if lastSeen.Valid {
			t := lastSeen.Time
			f.LastSeenAt = &t
		}
		if relStatus == "accepted" {
			f.Status = "accepted"
			resp.Friends = append(resp.Friends, f)
		} else if requesterID == playerID {
			f.Status = "pending_out"
			resp.OutgoingRequests = append(resp.OutgoingRequests, f)
		} else {
			f.Status = "pending_in"
			resp.IncomingRequests = append(resp.IncomingRequests, f)
		}
	}

	bRows, err := Conn.Query(`
		SELECT b.blocked_id, COALESCE(p.username, ''), COALESCE(r.title, ''), COALESCE(r.abbreviation, ''), b.created_at
		  FROM public.player_blocks b
		  JOIN public.players p ON p.id = b.blocked_id
		  LEFT JOIN public.lore_naval_ranks r ON r.rank_id = p.rank_id
		 WHERE b.blocker_id = $1
		 ORDER BY b.created_at DESC
	`, playerID)
	if err != nil {
		return nil, err
	}
	defer bRows.Close()

	for bRows.Next() {
		var b models.BlockedPlayerEntry
		if err := bRows.Scan(&b.PlayerID, &b.Username, &b.RankTitle, &b.RankAbbreviation, &b.BlockedAt); err != nil {
			return nil, err
		}
		resp.Blocked = append(resp.Blocked, b)
	}

	return resp, nil
}

// GetFriendIDs returns all accepted friend player IDs for live presence fan-out.
func GetFriendIDs(playerID int) ([]int, error) {
	if Conn == nil {
		return nil, nil
	}
	rows, err := Conn.Query(`
		SELECT CASE WHEN user_low_id = $1 THEN user_high_id ELSE user_low_id END
		  FROM public.player_relationships
		 WHERE (user_low_id = $1 OR user_high_id = $1) AND status = 'accepted'
	`, playerID)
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
	return ids, nil
}

// GetPresencePeerIDs returns all distinct peer player IDs (accepted friends + co-members of active channels)
// in a single SQL query for live presence fan-out.
func GetPresencePeerIDs(playerID int) ([]int, error) {
	if Conn == nil || playerID <= 0 {
		return nil, nil
	}
	rows, err := Conn.Query(`
		SELECT CASE WHEN user_low_id = $1 THEN user_high_id ELSE user_low_id END AS peer_id
		  FROM public.player_relationships
		 WHERE (user_low_id = $1 OR user_high_id = $1)
		   AND status = 'accepted'
		UNION
		SELECT m2.player_id AS peer_id
		  FROM public.comms_channel_members m1
		  JOIN public.comms_channels c ON c.id = m1.channel_id
		  JOIN public.comms_channel_members m2 ON m2.channel_id = c.id
		 WHERE m1.player_id = $1
		   AND c.is_active = TRUE
		   AND m2.player_id <> $1
	`, playerID)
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

