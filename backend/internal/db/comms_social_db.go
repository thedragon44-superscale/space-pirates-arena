package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"space-pirates-arena-server/internal/models"

	"github.com/lib/pq"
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
	invitedIDs := make([]int, 0)
	added := 1
	for _, mid := range memberIDs {
		if mid <= 0 || seen[mid] || added >= DefaultGroupMaxMembers {
			continue
		}
		seen[mid] = true
		var active bool
		if err := tx.QueryRow(`SELECT is_active FROM public.players WHERE id = $1`, mid).Scan(&active); err != nil || !active {
			continue
		}
		blocked, _ := isBlockedBetweenTx(tx, ownerID, mid)
		if blocked {
			continue
		}
		friends, _ := areFriendsTx(tx, ownerID, mid)
		if friends {
			if _, err := tx.Exec(`
				INSERT INTO public.comms_channel_members (channel_id, player_id, role)
				VALUES ($1, $2, 'member')
				ON CONFLICT (channel_id, player_id) DO NOTHING
			`, chID, mid); err == nil {
				added++
			}
		} else {
			res, err := tx.Exec(`
				INSERT INTO public.comms_channel_invites (channel_id, inviter_id, invitee_id, status)
				VALUES ($1, $2, $3, 'pending')
				ON CONFLICT DO NOTHING
			`, chID, ownerID, mid)
			if err == nil {
				if aff, _ := res.RowsAffected(); aff > 0 {
					invitedIDs = append(invitedIDs, mid)
				}
			}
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

	// Hydrate DM peer profile + read receipt in one batch query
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
		if err == nil {
			defer pRows.Close()
			type peerInfo struct {
				username, rank, pres, act, custom string
				hasKey, optIn                     bool
			}
			infoMap := make(map[int]peerInfo)
			for pRows.Next() {
				var id int
				var pi peerInfo
				if err := pRows.Scan(&id, &pi.username, &pi.rank, &pi.pres, &pi.act, &pi.custom, &pi.hasKey, &pi.optIn); err == nil {
					infoMap[id] = pi
				}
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
	var dmA, dmB sql.NullInt64

	err := Conn.QueryRow(`
		SELECT c.id, c.kind, c.name, c.owner_id, c.max_members, c.linked_room_id, c.is_active,
		       my.role, my.is_ready, my.is_muted, my.last_read_message_id,
		       c.last_message_at, c.created_at, c.dm_user_a_id, c.dm_user_b_id
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members my ON my.channel_id = c.id AND my.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE
	`, channelID, playerID).Scan(
		&ch.ID, &ch.Kind, &ch.Name, &ownerID, &ch.MaxMembers, &ch.LinkedRoomID, &ch.IsActive,
		&ch.MyRole, &ch.MyIsReady, &ch.MyIsMuted, &ch.MyLastReadID,
		&lastAt, &ch.CreatedAt, &dmA, &dmB,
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
	if err := tx.QueryRow(`SELECT username, is_active FROM public.players WHERE id = $1`, inviteeID).Scan(&inviteeUsername, &inviteeActive); err != nil || !inviteeActive {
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
	_ = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.comms_channel_members WHERE channel_id = $1 AND player_id = $2)`, channelID, inviteeID).Scan(&alreadyMember)
	if alreadyMember {
		return nil, errors.New("commander is already in this channel")
	}

	if kind == models.ChannelKindParty {
		var inOtherParty bool
		_ = tx.QueryRow(`
			SELECT EXISTS(
				SELECT 1 FROM public.comms_channels c
				JOIN public.comms_channel_members m ON m.channel_id = c.id
				WHERE c.kind = 'party' AND c.is_active = TRUE AND m.player_id = $1
			)
		`, inviteeID).Scan(&inOtherParty)
		if inOtherParty {
			return nil, ErrTargetAlreadyInParty
		}
	}

	var inviterUsername string
	_ = tx.QueryRow(`SELECT username FROM public.players WHERE id = $1`, inviterID).Scan(&inviterUsername)

	var inv models.CommsChannelInvite
	var exp sql.NullTime
	err = tx.QueryRow(`
		INSERT INTO public.comms_channel_invites (channel_id, inviter_id, invitee_id, status, expires_at)
		VALUES ($1, $2, $3, 'pending', CASE WHEN $4 = 'party' THEN NOW() + INTERVAL '30 minutes' ELSE NULL END)
		ON CONFLICT (channel_id, invitee_id) WHERE status = 'pending' DO UPDATE
		   SET inviter_id = EXCLUDED.inviter_id, updated_at = NOW()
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
		_, _ = tx.Exec(`UPDATE public.comms_channel_invites SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, inviteID)
		_ = tx.Commit()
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
		_ = tx.QueryRow(`
			SELECT EXISTS(
				SELECT 1 FROM public.comms_channels c
				JOIN public.comms_channel_members m ON m.channel_id = c.id
				WHERE c.kind = 'party' AND c.is_active = TRUE AND m.player_id = $1
			)
		`, playerID).Scan(&inParty)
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

	var username string
	_ = tx.QueryRow(`SELECT username FROM public.players WHERE id = $1`, playerID).Scan(&username)
	if username != "" {
		_ = insertSystemChannelMsgTx(tx, chID, fmt.Sprintf("%s joined.", username))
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
	_ = tx.QueryRow(`SELECT username FROM public.players WHERE id = $1`, playerID).Scan(&username)

	if _, err := tx.Exec(`DELETE FROM public.comms_channel_members WHERE channel_id = $1 AND player_id = $2`, channelID, playerID); err != nil {
		return nil, false, err
	}

	rows, err := tx.Query(`SELECT player_id FROM public.comms_channel_members WHERE channel_id = $1 ORDER BY joined_at ASC`, channelID)
	if err != nil {
		return nil, false, err
	}
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err == nil {
			remainingMemberIDs = append(remainingMemberIDs, id)
		}
	}
	rows.Close()

	if len(remainingMemberIDs) == 0 {
		disbanded = true
		if _, err := tx.Exec(`UPDATE public.comms_channels SET is_active = FALSE, updated_at = NOW() WHERE id = $1`, channelID); err != nil {
			return nil, false, err
		}
		_, _ = tx.Exec(`UPDATE public.comms_channel_invites SET status = 'cancelled', updated_at = NOW() WHERE channel_id = $1 AND status = 'pending'`, channelID)
	} else {
		if myRole == "leader" {
			nextLeader := remainingMemberIDs[0]
			if _, err := tx.Exec(`UPDATE public.comms_channel_members SET role = 'leader' WHERE channel_id = $1 AND player_id = $2`, channelID, nextLeader); err != nil {
				return nil, false, err
			}
			_, _ = tx.Exec(`UPDATE public.comms_channels SET owner_id = $1, updated_at = NOW() WHERE id = $2`, nextLeader, channelID)
		}
		if username != "" {
			_ = insertSystemChannelMsgTx(tx, channelID, fmt.Sprintf("%s left.", username))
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
	aff, _ := res.RowsAffected()
	if aff == 0 {
		return nil, ErrNotChannelMember
	}

	var targetName string
	_ = tx.QueryRow(`SELECT username FROM public.players WHERE id = $1`, targetID).Scan(&targetName)
	if targetName != "" {
		_ = insertSystemChannelMsgTx(tx, channelID, fmt.Sprintf("%s was removed from the channel.", targetName))
	}

	rows, err := tx.Query(`SELECT player_id FROM public.comms_channel_members WHERE channel_id = $1`, channelID)
	if err != nil {
		return nil, err
	}
	var remaining []int
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err == nil {
			remaining = append(remaining, id)
		}
	}
	rows.Close()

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
	if err := tx.QueryRow(`
		SELECT m.role
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id AND m.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE AND c.kind <> 'dm'
		 FOR UPDATE OF c
	`, channelID, leaderID).Scan(&role); err != nil {
		return ErrNotChannelMember
	}
	if role != "leader" {
		return ErrNotChannelLeader
	}

	var targetExists bool
	_ = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.comms_channel_members WHERE channel_id = $1 AND player_id = $2)`, channelID, targetID).Scan(&targetExists)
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
	_ = tx.QueryRow(`SELECT username FROM public.players WHERE id = $1`, targetID).Scan(&targetName)
	if targetName != "" {
		_ = insertSystemChannelMsgTx(tx, channelID, fmt.Sprintf("%s is now leader.", targetName))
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
	var kind, role string
	err := Conn.QueryRow(`
		SELECT c.kind, m.role
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id AND m.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE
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
		cleanName, err := ValidateChannelName(*name, true)
		if err != nil {
			return err
		}
		if _, err := Conn.Exec(`UPDATE public.comms_channels SET name = $1, updated_at = NOW() WHERE id = $2`, cleanName, channelID); err != nil {
			return err
		}
	}
	if linkedRoomID != nil {
		rid := strings.TrimSpace(*linkedRoomID)
		if len(rid) > 64 {
			rid = rid[:64]
		}
		if _, err := Conn.Exec(`UPDATE public.comms_channels SET linked_room_id = $1, updated_at = NOW() WHERE id = $2`, rid, channelID); err != nil {
			return err
		}
	}
	return nil
}

// ============================================================================
// Channel Messages (Standard TLS DMs, Party Chat, Group Chat)
// ============================================================================

func SendChannelMessageTx(
	senderID int,
	channelID int64,
	clientMsgID string,
	msgType string,
	body string,
	metadata json.RawMessage,
	replyToID *int64,
) (*models.CommsChannelMessage, []int, error) {
	if Conn == nil {
		return nil, nil, errors.New("database connection not initialized")
	}
	clientMsgID = strings.TrimSpace(clientMsgID)
	if len(clientMsgID) < 8 || len(clientMsgID) > 64 {
		return nil, nil, errors.New("clientMsgId must be 8..64 characters")
	}
	cleanBody, cleanType, err := ValidateChannelMessageBody(body, msgType)
	if err != nil {
		return nil, nil, err
	}
	if cleanType == models.ChannelMsgTypeSystem {
		return nil, nil, errors.New("clients cannot send system messages directly")
	}
	var metaArg any
	if len(metadata) > 0 && strings.TrimSpace(string(metadata)) != "null" {
		if !json.Valid(metadata) || len(metadata) > 4096 {
			return nil, nil, errors.New("metadata must be valid JSON <= 4KB")
		}
		metaArg = string(metadata)
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var kind string
	var dmA, dmB sql.NullInt64
	err = tx.QueryRow(`
		SELECT c.kind, c.dm_user_a_id, c.dm_user_b_id
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id AND m.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE
	`, channelID, senderID).Scan(&kind, &dmA, &dmB)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil, ErrNotChannelMember
	}
	if err != nil {
		return nil, nil, err
	}

	if kind == models.ChannelKindDM && dmA.Valid && dmB.Valid {
		peerID := int(dmA.Int64)
		if peerID == senderID {
			peerID = int(dmB.Int64)
		}
		if err := checkDMAllowedTx(tx, senderID, peerID); err != nil {
			return nil, nil, err
		}
	}

	// Idempotent deduplication by (channel_id, client_msg_id)
	var existingID int64
	err = tx.QueryRow(`
		SELECT id FROM public.comms_channel_messages
		 WHERE channel_id = $1 AND client_msg_id = $2
	`, channelID, clientMsgID).Scan(&existingID)
	if err == nil {
		_ = tx.Rollback()
		msg, err := getSingleChannelMessage(senderID, existingID)
		if err != nil {
			return nil, nil, err
		}
		mids, _ := GetChannelMemberIDs(channelID)
		return msg, mids, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, nil, err
	}

	// Verify reply target belongs to same channel if provided
	var replyArg any
	if replyToID != nil && *replyToID > 0 {
		var exists bool
		_ = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.comms_channel_messages WHERE id = $1 AND channel_id = $2)`, *replyToID, channelID).Scan(&exists)
		if exists {
			replyArg = *replyToID
		}
	}

	var savedID int64
	var createdAt time.Time
	if err := tx.QueryRow(`
		INSERT INTO public.comms_channel_messages (
			client_msg_id, channel_id, sender_id, msg_type, body, metadata_json, reply_to_id
		) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
		RETURNING id, created_at
	`, clientMsgID, channelID, senderID, cleanType, cleanBody, metaArg, replyArg).Scan(&savedID, &createdAt); err != nil {
		return nil, nil, err
	}

	if _, err := tx.Exec(`
		UPDATE public.comms_channels
		   SET last_message_id = $1, last_message_at = $2, updated_at = NOW()
		 WHERE id = $3
	`, savedID, createdAt, channelID); err != nil {
		return nil, nil, err
	}
	if _, err := tx.Exec(`
		UPDATE public.comms_channel_members
		   SET last_read_message_id = GREATEST(last_read_message_id, $1)
		 WHERE channel_id = $2 AND player_id = $3
	`, savedID, channelID, senderID); err != nil {
		return nil, nil, err
	}

	rows, err := tx.Query(`SELECT player_id FROM public.comms_channel_members WHERE channel_id = $1`, channelID)
	if err != nil {
		return nil, nil, err
	}
	var memberIDs []int
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err == nil {
			memberIDs = append(memberIDs, id)
		}
	}
	rows.Close()

	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	msg, err := getSingleChannelMessage(senderID, savedID)
	return msg, memberIDs, err
}

func getSingleChannelMessage(viewerID int, messageID int64) (*models.CommsChannelMessage, error) {
	var m models.CommsChannelMessage
	var senderID, replyToID sql.NullInt64
	var metaRaw []byte
	var replyPreview, replySender sql.NullString
	var editedAt, deletedAt sql.NullTime

	err := Conn.QueryRow(`
		SELECT m.id, m.client_msg_id, m.channel_id, m.sender_id,
		       COALESCE(p.username, ''), COALESCE(r.abbreviation, ''),
		       m.msg_type,
		       CASE WHEN m.deleted_at IS NOT NULL THEN '' ELSE m.body END,
		       m.metadata_json, m.reply_to_id,
		       CASE WHEN rm.deleted_at IS NOT NULL THEN '(deleted message)' ELSE LEFT(COALESCE(rm.body, ''), 120) END,
		       COALESCE(rp.username, ''),
		       m.edited_at, m.deleted_at, m.created_at
		  FROM public.comms_channel_messages m
		  LEFT JOIN public.players p ON p.id = m.sender_id
		  LEFT JOIN public.lore_naval_ranks r ON r.rank_id = p.rank_id
		  LEFT JOIN public.comms_channel_messages rm ON rm.id = m.reply_to_id
		  LEFT JOIN public.players rp ON rp.id = rm.sender_id
		 WHERE m.id = $1
	`, messageID).Scan(
		&m.ID, &m.ClientMsgID, &m.ChannelID, &senderID,
		&m.SenderUsername, &m.SenderRankAbbr,
		&m.MsgType, &m.Body, &metaRaw, &replyToID,
		&replyPreview, &replySender, &editedAt, &deletedAt, &m.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	if senderID.Valid {
		v := int(senderID.Int64)
		m.SenderID = &v
	}
	if len(metaRaw) > 0 {
		m.MetadataJSON = json.RawMessage(metaRaw)
	}
	if replyToID.Valid {
		v := replyToID.Int64
		m.ReplyToID = &v
		m.ReplyPreview = replyPreview.String
		m.ReplySenderName = replySender.String
	}
	if editedAt.Valid {
		t := editedAt.Time
		m.EditedAt = &t
	}
	if deletedAt.Valid {
		t := deletedAt.Time
		m.DeletedAt = &t
	}
	rxMap, err := LoadReactionsBatch(models.ReactionScopeChannel, []int64{m.ID}, viewerID)
	if err == nil {
		m.Reactions = rxMap[m.ID]
	}
	return &m, nil
}

func ListChannelMessages(playerID int, channelID int64, beforeID, afterID int64, limit int) (*models.CommsChannelMessagesPage, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if limit <= 0 {
		limit = DefaultMessagesPageSize
	}
	if limit > MaxMessagesPageSize {
		limit = MaxMessagesPageSize
	}

	var kind string
	var myRead int64
	err := Conn.QueryRow(`
		SELECT c.kind, m.last_read_message_id
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id AND m.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE
	`, channelID, playerID).Scan(&kind, &myRead)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotChannelMember
	}
	if err != nil {
		return nil, err
	}

	var peerRead int64
	if kind == models.ChannelKindDM {
		_ = Conn.QueryRow(`
			SELECT COALESCE(last_read_message_id, 0)
			  FROM public.comms_channel_members
			 WHERE channel_id = $1 AND player_id <> $2
			 LIMIT 1
		`, channelID, playerID).Scan(&peerRead)
	}

	baseSelect := `
		SELECT m.id, m.client_msg_id, m.channel_id, m.sender_id,
		       COALESCE(p.username, ''), COALESCE(r.abbreviation, ''),
		       m.msg_type,
		       CASE
		           WHEN m.deleted_at IS NOT NULL THEN ''
		           WHEN blk.blocked_id IS NOT NULL THEN '[Message from blocked commander]'
		           ELSE m.body
		       END,
		       m.metadata_json, m.reply_to_id,
		       CASE WHEN rm.deleted_at IS NOT NULL THEN '(deleted message)' ELSE LEFT(COALESCE(rm.body, ''), 120) END,
		       COALESCE(rp.username, ''),
		       m.edited_at, m.deleted_at, m.created_at
		  FROM public.comms_channel_messages m
		  LEFT JOIN public.players p ON p.id = m.sender_id
		  LEFT JOIN public.lore_naval_ranks r ON r.rank_id = p.rank_id
		  LEFT JOIN public.comms_channel_messages rm ON rm.id = m.reply_to_id
		  LEFT JOIN public.players rp ON rp.id = rm.sender_id
		  LEFT JOIN public.player_blocks blk ON blk.blocker_id = $2 AND blk.blocked_id = m.sender_id
	`

	var rows *sql.Rows
	if afterID > 0 {
		rows, err = Conn.Query(baseSelect+`
			 WHERE m.channel_id = $1 AND m.id > $3
			 ORDER BY m.id ASC
			 LIMIT $4
		`, channelID, playerID, afterID, limit)
	} else if beforeID > 0 {
		rows, err = Conn.Query(baseSelect+`
			 WHERE m.channel_id = $1 AND m.id < $3
			 ORDER BY m.id DESC
			 LIMIT $4
		`, channelID, playerID, beforeID, limit+1)
	} else {
		rows, err = Conn.Query(baseSelect+`
			 WHERE m.channel_id = $1
			 ORDER BY m.id DESC
			 LIMIT $3
		`, channelID, playerID, limit+1)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	msgs := make([]models.CommsChannelMessage, 0, limit+1)
	msgIDs := make([]int64, 0, limit+1)
	for rows.Next() {
		var m models.CommsChannelMessage
		var senderID, replyToID sql.NullInt64
		var metaRaw []byte
		var replyPreview, replySender sql.NullString
		var editedAt, deletedAt sql.NullTime
		if err := rows.Scan(
			&m.ID, &m.ClientMsgID, &m.ChannelID, &senderID,
			&m.SenderUsername, &m.SenderRankAbbr,
			&m.MsgType, &m.Body, &metaRaw, &replyToID,
			&replyPreview, &replySender, &editedAt, &deletedAt, &m.CreatedAt,
		); err != nil {
			return nil, err
		}
		if senderID.Valid {
			v := int(senderID.Int64)
			m.SenderID = &v
		}
		if len(metaRaw) > 0 {
			m.MetadataJSON = json.RawMessage(metaRaw)
		}
		if replyToID.Valid {
			v := replyToID.Int64
			m.ReplyToID = &v
			m.ReplyPreview = replyPreview.String
			m.ReplySenderName = replySender.String
		}
		if editedAt.Valid {
			t := editedAt.Time
			m.EditedAt = &t
		}
		if deletedAt.Valid {
			t := deletedAt.Time
			m.DeletedAt = &t
		}
		msgs = append(msgs, m)
		msgIDs = append(msgIDs, m.ID)
	}

	hasMore := false
	if afterID <= 0 {
		if len(msgs) > limit {
			hasMore = true
			msgs = msgs[:limit]
		}
		for i, j := 0, len(msgs)-1; i < j; i, j = i+1, j-1 {
			msgs[i], msgs[j] = msgs[j], msgs[i]
		}
	}

	if rxMap, err := LoadReactionsBatch(models.ReactionScopeChannel, msgIDs, playerID); err == nil {
		for i := range msgs {
			if rx, ok := rxMap[msgs[i].ID]; ok {
				msgs[i].Reactions = rx
			}
		}
	}

	var nextBefore *int64
	if hasMore && len(msgs) > 0 {
		oldest := msgs[0].ID
		nextBefore = &oldest
	}

	return &models.CommsChannelMessagesPage{
		ChannelID:      channelID,
		Kind:           kind,
		Messages:       msgs,
		NextBeforeID:   nextBefore,
		HasMore:        hasMore,
		MyLastReadID:   myRead,
		PeerLastReadID: peerRead,
	}, nil
}

func EditChannelMessageTx(playerID int, channelID, messageID int64, newBody string) (*models.CommsChannelMessage, []int, error) {
	if Conn == nil {
		return nil, nil, errors.New("database connection not initialized")
	}
	cleanBody, _, err := ValidateChannelMessageBody(newBody, models.ChannelMsgTypeText)
	if err != nil {
		return nil, nil, err
	}

	var senderID sql.NullInt64
	var deletedAt sql.NullTime
	err = Conn.QueryRow(`
		SELECT sender_id, deleted_at
		  FROM public.comms_channel_messages
		 WHERE id = $1 AND channel_id = $2
	`, messageID, channelID).Scan(&senderID, &deletedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil, ErrMessageNotFound
	}
	if err != nil {
		return nil, nil, err
	}
	if !senderID.Valid || int(senderID.Int64) != playerID {
		return nil, nil, ErrNotMessageOwner
	}
	if deletedAt.Valid {
		return nil, nil, ErrCannotEditDeletedMsg
	}

	if _, err := Conn.Exec(`
		UPDATE public.comms_channel_messages
		   SET body = $1, edited_at = NOW()
		 WHERE id = $2
	`, cleanBody, messageID); err != nil {
		return nil, nil, err
	}
	msg, err := getSingleChannelMessage(playerID, messageID)
	if err != nil {
		return nil, nil, err
	}
	mids, _ := GetChannelMemberIDs(channelID)
	return msg, mids, nil
}

func DeleteChannelMessageTx(playerID int, channelID, messageID int64) (*models.CommsChannelMessage, []int, error) {
	if Conn == nil {
		return nil, nil, errors.New("database connection not initialized")
	}
	var senderID sql.NullInt64
	err := Conn.QueryRow(`
		SELECT sender_id
		  FROM public.comms_channel_messages
		 WHERE id = $1 AND channel_id = $2
	`, messageID, channelID).Scan(&senderID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil, ErrMessageNotFound
	}
	if err != nil {
		return nil, nil, err
	}
	if !senderID.Valid || int(senderID.Int64) != playerID {
		return nil, nil, ErrNotMessageOwner
	}

	if _, err := Conn.Exec(`
		UPDATE public.comms_channel_messages
		   SET body = '', metadata_json = NULL, deleted_at = NOW()
		 WHERE id = $1
	`, messageID); err != nil {
		return nil, nil, err
	}
	msg, err := getSingleChannelMessage(playerID, messageID)
	if err != nil {
		return nil, nil, err
	}
	mids, _ := GetChannelMemberIDs(channelID)
	return msg, mids, nil
}

func MarkChannelRead(playerID int, channelID, upToMessageID int64) (int64, error) {
	if Conn == nil {
		return 0, errors.New("database connection not initialized")
	}
	target := upToMessageID
	if target <= 0 {
		var lastID sql.NullInt64
		_ = Conn.QueryRow(`SELECT last_message_id FROM public.comms_channels WHERE id = $1`, channelID).Scan(&lastID)
		if lastID.Valid {
			target = lastID.Int64
		}
	}
	if target <= 0 {
		return 0, nil
	}
	var updated int64
	err := Conn.QueryRow(`
		UPDATE public.comms_channel_members
		   SET last_read_message_id = GREATEST(last_read_message_id, $1)
		 WHERE channel_id = $2 AND player_id = $3
		RETURNING last_read_message_id
	`, target, channelID, playerID).Scan(&updated)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrNotChannelMember
	}
	return updated, err
}

// ============================================================================
// Emoji Reactions (Shared across Standard Channels & E2EE DMs)
// ============================================================================

func ToggleMessageReactionTx(playerID int, scope string, messageID int64, emoji string) (
	reactions []models.MessageReactionSummary,
	notifyPlayerIDs []int,
	channelOrConvID int64,
	err error,
) {
	if Conn == nil {
		return nil, nil, 0, errors.New("database connection not initialized")
	}
	cleanEmoji, err := ValidateReactionEmoji(emoji)
	if err != nil {
		return nil, nil, 0, err
	}

	switch scope {
	case models.ReactionScopeChannel:
		var chID int64
		if err := Conn.QueryRow(`SELECT channel_id FROM public.comms_channel_messages WHERE id = $1`, messageID).Scan(&chID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, nil, 0, ErrMessageNotFound
			}
			return nil, nil, 0, err
		}
		var isMember bool
		_ = Conn.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.comms_channel_members WHERE channel_id = $1 AND player_id = $2)`, chID, playerID).Scan(&isMember)
		if !isMember {
			return nil, nil, 0, ErrNotChannelMember
		}
		channelOrConvID = chID
		notifyPlayerIDs, _ = GetChannelMemberIDs(chID)

	case models.ReactionScopeE2EEDM:
		var convID int64
		var senderID, receiverID int
		if err := Conn.QueryRow(`SELECT conversation_id, sender_id, receiver_id FROM public.e2ee_messages WHERE id = $1`, messageID).Scan(&convID, &senderID, &receiverID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, nil, 0, ErrMessageNotFound
			}
			return nil, nil, 0, err
		}
		if playerID != senderID && playerID != receiverID {
			return nil, nil, 0, ErrNotChannelMember
		}
		channelOrConvID = convID
		notifyPlayerIDs = []int{senderID, receiverID}

	default:
		return nil, nil, 0, fmt.Errorf("invalid reaction scope %q", scope)
	}

	// Toggle: delete if exists, else insert
	res, err := Conn.Exec(`
		DELETE FROM public.comms_message_reactions
		 WHERE scope = $1 AND message_id = $2 AND player_id = $3 AND emoji = $4
	`, scope, messageID, playerID, cleanEmoji)
	if err != nil {
		return nil, nil, 0, err
	}
	aff, _ := res.RowsAffected()
	if aff == 0 {
		if _, err := Conn.Exec(`
			INSERT INTO public.comms_message_reactions (scope, message_id, player_id, emoji)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (scope, message_id, player_id, emoji) DO NOTHING
		`, scope, messageID, playerID, cleanEmoji); err != nil {
			return nil, nil, 0, err
		}
	}

	rxMap, err := LoadReactionsBatch(scope, []int64{messageID}, playerID)
	if err != nil {
		return nil, nil, 0, err
	}
	return rxMap[messageID], notifyPlayerIDs, channelOrConvID, nil
}

func LoadReactionsBatch(scope string, messageIDs []int64, viewerID int) (map[int64][]models.MessageReactionSummary, error) {
	out := make(map[int64][]models.MessageReactionSummary)
	if Conn == nil || len(messageIDs) == 0 {
		return out, nil
	}
	rows, err := Conn.Query(`
		SELECT message_id, emoji, player_id
		  FROM public.comms_message_reactions
		 WHERE scope = $1 AND message_id = ANY($2)
		 ORDER BY id ASC
	`, scope, pq.Array(messageIDs))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	type emojiAcc struct {
		emoji     string
		playerIDs []int
		meReacted bool
	}
	byMsg := make(map[int64][]*emojiAcc)
	byMsgKey := make(map[int64]map[string]*emojiAcc)

	for rows.Next() {
		var msgID int64
		var emoji string
		var pid int
		if err := rows.Scan(&msgID, &emoji, &pid); err != nil {
			return nil, err
		}
		km := byMsgKey[msgID]
		if km == nil {
			km = make(map[string]*emojiAcc)
			byMsgKey[msgID] = km
		}
		acc := km[emoji]
		if acc == nil {
			acc = &emojiAcc{emoji: emoji}
			km[emoji] = acc
			byMsg[msgID] = append(byMsg[msgID], acc)
		}
		acc.playerIDs = append(acc.playerIDs, pid)
		if pid == viewerID {
			acc.meReacted = true
		}
	}

	for msgID, list := range byMsg {
		summaries := make([]models.MessageReactionSummary, 0, len(list))
		for _, a := range list {
			summaries = append(summaries, models.MessageReactionSummary{
				Emoji:     a.emoji,
				Count:     len(a.playerIDs),
				PlayerIDs: a.playerIDs,
				MeReacted: a.meReacted,
			})
		}
		out[msgID] = summaries
	}
	return out, nil
}

// ============================================================================
// Unified Notification & Unread Badge Summary
// ============================================================================

func GetCommsBadgeSummary(playerID int) (*models.CommsBadgeSummary, error) {
	if Conn == nil {
		return &models.CommsBadgeSummary{}, nil
	}
	summary := &models.CommsBadgeSummary{}

	// 1. E2EE DM unread count
	if n, err := GetTotalUnreadCommsCount(playerID); err == nil {
		summary.DME2EEUnread = n
	}

	// 2. Standard DM / Party / Group unreads (skipping muted channels)
	rows, err := Conn.Query(`
		SELECT c.kind,
		       COALESCE(SUM(
		           (SELECT COUNT(*)
		              FROM public.comms_channel_messages m
		             WHERE m.channel_id = c.id
		               AND m.id > cm.last_read_message_id
		               AND (m.sender_id IS NULL OR m.sender_id <> $1)
		               AND m.deleted_at IS NULL)
		       ), 0)
		  FROM public.comms_channel_members cm
		  JOIN public.comms_channels c ON c.id = cm.channel_id
		 WHERE cm.player_id = $1 AND c.is_active = TRUE AND cm.is_muted = FALSE
		 GROUP BY c.kind
	`, playerID)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var kind string
			var cnt int
			if err := rows.Scan(&kind, &cnt); err == nil {
				switch kind {
				case models.ChannelKindDM:
					summary.DMStandardUnread = cnt
				case models.ChannelKindParty:
					summary.PartyUnread = cnt
				case models.ChannelKindGroup:
					summary.GroupUnread = cnt
				}
			}
		}
	}

	// 3. Pending incoming friend requests
	_ = Conn.QueryRow(`
		SELECT COUNT(*)
		  FROM public.player_relationships
		 WHERE (user_low_id = $1 OR user_high_id = $1)
		   AND status = 'pending'
		   AND requester_id <> $1
	`, playerID).Scan(&summary.PendingFriendRequests)

	// 4. Pending channel / party invites
	_ = Conn.QueryRow(`
		SELECT COUNT(*)
		  FROM public.comms_channel_invites i
		  JOIN public.comms_channels c ON c.id = i.channel_id
		 WHERE i.invitee_id = $1
		   AND i.status = 'pending'
		   AND c.is_active = TRUE
		   AND (i.expires_at IS NULL OR i.expires_at > NOW())
	`, playerID).Scan(&summary.PendingChannelInvites)

	summary.TotalUnread = summary.DMStandardUnread +
		summary.DME2EEUnread +
		summary.PartyUnread +
		summary.GroupUnread +
		summary.PendingFriendRequests +
		summary.PendingChannelInvites

	return summary, nil
}
