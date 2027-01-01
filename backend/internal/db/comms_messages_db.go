package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"space-pirates-arena-server/internal/models"
	"github.com/lib/pq"
)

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
		mids, err := GetChannelMemberIDs(channelID)
		if err != nil {
			return nil, nil, err
		}
		return msg, mids, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, nil, err
	}

	// Verify reply target belongs to same channel if provided
	var replyArg any
	if replyToID != nil && *replyToID > 0 {
		var exists bool
		if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.comms_channel_messages WHERE id = $1 AND channel_id = $2)`, *replyToID, channelID).Scan(&exists); err != nil {
			return nil, nil, err
		}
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
		if err := rows.Scan(&id); err != nil {
			_ = rows.Close()
			return nil, nil, err
		}
		memberIDs = append(memberIDs, id)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, nil, err
	}
	if err := rows.Close(); err != nil {
		return nil, nil, err
	}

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
	if err := rows.Err(); err != nil {
		return nil, err
	}
	_ = rows.Close()

	hasMore := false
	if afterID <= 0 {
		if len(msgs) > limit {
			hasMore = true
			msgs = msgs[:limit]
			msgIDs = msgIDs[:limit]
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

	tx, err := Conn.Begin()
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var senderID sql.NullInt64
	var deletedAt sql.NullTime
	err = tx.QueryRow(`
		SELECT sender_id, deleted_at
		  FROM public.comms_channel_messages
		 WHERE id = $1 AND channel_id = $2
		 FOR UPDATE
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

	res, err := tx.Exec(`
		UPDATE public.comms_channel_messages
		   SET body = $1, edited_at = NOW()
		 WHERE id = $2 AND channel_id = $3 AND deleted_at IS NULL
	`, cleanBody, messageID, channelID)
	if err != nil {
		return nil, nil, err
	}
	aff, err := res.RowsAffected()
	if err != nil {
		return nil, nil, err
	}
	if aff == 0 {
		return nil, nil, ErrCannotEditDeletedMsg
	}

	rows, err := tx.Query(`SELECT player_id FROM public.comms_channel_members WHERE channel_id = $1`, channelID)
	if err != nil {
		return nil, nil, err
	}
	var mids []int
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err != nil {
			_ = rows.Close()
			return nil, nil, err
		}
		mids = append(mids, id)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, nil, err
	}
	if err := rows.Close(); err != nil {
		return nil, nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	msg, err := getSingleChannelMessage(playerID, messageID)
	if err != nil {
		return nil, nil, err
	}
	return msg, mids, nil
}

func DeleteChannelMessageTx(playerID int, channelID, messageID int64) (*models.CommsChannelMessage, []int, error) {
	if Conn == nil {
		return nil, nil, errors.New("database connection not initialized")
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var senderID sql.NullInt64
	err = tx.QueryRow(`
		SELECT sender_id
		  FROM public.comms_channel_messages
		 WHERE id = $1 AND channel_id = $2
		 FOR UPDATE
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

	if _, err := tx.Exec(`
		UPDATE public.comms_channel_messages
		   SET body = '', metadata_json = NULL, deleted_at = NOW()
		 WHERE id = $1 AND channel_id = $2
	`, messageID, channelID); err != nil {
		return nil, nil, err
	}

	rows, err := tx.Query(`SELECT player_id FROM public.comms_channel_members WHERE channel_id = $1`, channelID)
	if err != nil {
		return nil, nil, err
	}
	var mids []int
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err != nil {
			_ = rows.Close()
			return nil, nil, err
		}
		mids = append(mids, id)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, nil, err
	}
	if err := rows.Close(); err != nil {
		return nil, nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	msg, err := getSingleChannelMessage(playerID, messageID)
	if err != nil {
		return nil, nil, err
	}
	return msg, mids, nil
}

func MarkChannelRead(playerID int, channelID, upToMessageID int64) (int64, error) {
	if Conn == nil {
		return 0, errors.New("database connection not initialized")
	}

	var lastMsgID sql.NullInt64
	var curReadID int64
	err := Conn.QueryRow(`
		SELECT c.last_message_id, m.last_read_message_id
		  FROM public.comms_channels c
		  JOIN public.comms_channel_members m ON m.channel_id = c.id AND m.player_id = $2
		 WHERE c.id = $1 AND c.is_active = TRUE
	`, channelID, playerID).Scan(&lastMsgID, &curReadID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrNotChannelMember
	}
	if err != nil {
		return 0, err
	}

	target := upToMessageID
	if target <= 0 && lastMsgID.Valid {
		target = lastMsgID.Int64
	}
	if target <= 0 {
		return curReadID, nil
	}

	var updated int64
	err = Conn.QueryRow(`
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

	tx, err := Conn.Begin()
	if err != nil {
		return nil, nil, 0, err
	}
	defer func() { _ = tx.Rollback() }()

	switch scope {
	case models.ReactionScopeChannel:
		var chID int64
		var deletedAt sql.NullTime
		if err := tx.QueryRow(`SELECT channel_id, deleted_at FROM public.comms_channel_messages WHERE id = $1 FOR UPDATE`, messageID).Scan(&chID, &deletedAt); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, nil, 0, ErrMessageNotFound
			}
			return nil, nil, 0, err
		}
		if deletedAt.Valid {
			return nil, nil, 0, ErrCannotEditDeletedMsg
		}
		var isMember bool
		if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.comms_channel_members WHERE channel_id = $1 AND player_id = $2)`, chID, playerID).Scan(&isMember); err != nil {
			return nil, nil, 0, err
		}
		if !isMember {
			return nil, nil, 0, ErrNotChannelMember
		}
		channelOrConvID = chID
		rows, err := tx.Query(`SELECT player_id FROM public.comms_channel_members WHERE channel_id = $1`, chID)
		if err != nil {
			return nil, nil, 0, err
		}
		for rows.Next() {
			var id int
			if err := rows.Scan(&id); err != nil {
				_ = rows.Close()
				return nil, nil, 0, err
			}
			notifyPlayerIDs = append(notifyPlayerIDs, id)
		}
		if err := rows.Err(); err != nil {
			_ = rows.Close()
			return nil, nil, 0, err
		}
		if err := rows.Close(); err != nil {
			return nil, nil, 0, err
		}

	case models.ReactionScopeE2EEDM:
		var convID int64
		var senderID, receiverID int
		var deletedAt sql.NullTime
		if err := tx.QueryRow(`SELECT conversation_id, sender_id, receiver_id, deleted_at FROM public.e2ee_messages WHERE id = $1 FOR UPDATE`, messageID).Scan(&convID, &senderID, &receiverID, &deletedAt); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, nil, 0, ErrMessageNotFound
			}
			return nil, nil, 0, err
		}
		if playerID != senderID && playerID != receiverID {
			return nil, nil, 0, ErrNotChannelMember
		}
		if deletedAt.Valid {
			return nil, nil, 0, ErrCannotEditDeletedMsg
		}
		channelOrConvID = convID
		notifyPlayerIDs = []int{senderID, receiverID}

	default:
		return nil, nil, 0, fmt.Errorf("invalid reaction scope %q", scope)
	}

	// Toggle: delete if exists, else insert
	res, err := tx.Exec(`
		DELETE FROM public.comms_message_reactions
		 WHERE scope = $1 AND message_id = $2 AND player_id = $3 AND emoji = $4
	`, scope, messageID, playerID, cleanEmoji)
	if err != nil {
		return nil, nil, 0, err
	}
	aff, err := res.RowsAffected()
	if err != nil {
		return nil, nil, 0, err
	}
	if aff == 0 {
		if _, err := tx.Exec(`
			INSERT INTO public.comms_message_reactions (scope, message_id, player_id, emoji)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (scope, message_id, player_id, emoji) DO NOTHING
		`, scope, messageID, playerID, cleanEmoji); err != nil {
			return nil, nil, 0, err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, nil, 0, err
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
	if err := rows.Err(); err != nil {
		return nil, err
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
		if rErr := rows.Err(); rErr != nil {
			_ = rows.Close()
			return nil, rErr
		}
		_ = rows.Close()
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
