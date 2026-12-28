package db

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"space-pirates-arena-server/internal/models"

	"github.com/lib/pq"
)

const (
	MaxE2EECiphertextB64Len = 16384 // 16 KB base64 ciphertext cap per CLI_HANDOFF
	ExpectedE2EEIVBytes     = 12    // 96-bit AES-GCM nonce
	MaxE2EEPublicKeyLen     = 2048
	MaxE2EEBackupLen        = 16384
	DefaultMessagesPageSize = 50
	MaxMessagesPageSize     = 100
)

var (
	ErrSelfDMNotAllowed  = errors.New("cannot send encrypted messages to yourself")
	ErrRecipientNotFound = errors.New("recipient player not found or inactive")
)

// CanonicalParticipantPair enforces participant_a_id < participant_b_id.
func CanonicalParticipantPair(a, b int) (int, int, error) {
	if a <= 0 || b <= 0 {
		return 0, 0, errors.New("participant IDs must be positive")
	}
	if a == b {
		return 0, 0, ErrSelfDMNotAllowed
	}
	if a < b {
		return a, b, nil
	}
	return b, a, nil
}

// ValidatePublicKeyJWK ensures a client uploads ONLY a valid public ECDH P-256 JWK
// and strictly rejects any JWK carrying a private scalar ("d").
func ValidatePublicKeyJWK(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" || len(raw) > MaxE2EEPublicKeyLen {
		return "", errors.New("publicKeyJwk is required and must be <= 2048 bytes")
	}
	var obj map[string]any
	if err := json.Unmarshal([]byte(raw), &obj); err != nil {
		return "", errors.New("publicKeyJwk must be valid JSON")
	}
	if _, hasPriv := obj["d"]; hasPriv {
		return "", errors.New("security violation: publicKeyJwk must never include private key field 'd'")
	}
	kty, _ := obj["kty"].(string)
	crv, _ := obj["crv"].(string)
	x, _ := obj["x"].(string)
	y, _ := obj["y"].(string)
	if kty != "EC" || crv != "P-256" || strings.TrimSpace(x) == "" || strings.TrimSpace(y) == "" {
		return "", errors.New("publicKeyJwk must be an EC P-256 public key with x and y coordinates")
	}
	// Normalize compact canonical JSON for clean equality checks
	normalized, err := json.Marshal(map[string]any{
		"kty": kty,
		"crv": crv,
		"x":   x,
		"y":   y,
	})
	if err != nil {
		return "", err
	}
	return string(normalized), nil
}

// ValidateEncryptedEnvelope validates AES-256-GCM envelope framing without ever inspecting plaintext.
func ValidateEncryptedEnvelope(ciphertextB64, ivB64, clientMsgID string, senderKeyVer, receiverKeyVer int) error {
	clientMsgID = strings.TrimSpace(clientMsgID)
	if len(clientMsgID) < 8 || len(clientMsgID) > 64 {
		return errors.New("clientMsgId must be 8..64 characters")
	}
	if senderKeyVer < 1 || receiverKeyVer < 1 {
		return errors.New("senderKeyVersion and receiverKeyVersion must be >= 1")
	}
	ciphertextB64 = strings.TrimSpace(ciphertextB64)
	if ciphertextB64 == "" || len(ciphertextB64) > MaxE2EECiphertextB64Len {
		return fmt.Errorf("ciphertext must be non-empty and <= %d characters", MaxE2EECiphertextB64Len)
	}
	ctBytes, err := base64.StdEncoding.DecodeString(ciphertextB64)
	if err != nil || len(ctBytes) < 17 {
		// AES-GCM minimum is 1 byte plaintext + 16-byte authentication tag = 17 bytes
		return errors.New("ciphertext must be valid base64 AES-GCM output (>= 17 bytes)")
	}

	ivB64 = strings.TrimSpace(ivB64)
	ivBytes, err := base64.StdEncoding.DecodeString(ivB64)
	if err != nil || len(ivBytes) != ExpectedE2EEIVBytes {
		return errors.New("iv must be valid base64 encoding of a 12-byte nonce")
	}
	return nil
}

// ============================================================================
// Identity Key Bundles (Multi-Epoch History Preserved Across Password Rotations)
// ============================================================================

func UpsertUserKeyBundleTx(playerID int, req models.E2EEUploadKeyRequest) (*models.E2EEKeyBundle, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	normPub, err := ValidatePublicKeyJWK(req.PublicKeyJWK)
	if err != nil {
		return nil, err
	}

	alg := strings.TrimSpace(req.Algorithm)
	if alg == "" {
		alg = models.E2EEAlgorithmV1
	}
	if len(alg) > 64 {
		return nil, errors.New("algorithm exceeds 64 chars")
	}

	if req.EncryptedPrivateKey != nil && len(*req.EncryptedPrivateKey) > MaxE2EEBackupLen {
		return nil, errors.New("encryptedPrivateKey exceeds size limit")
	}
	if req.BackupSalt != nil && len(*req.BackupSalt) > 64 {
		return nil, errors.New("backupSalt exceeds size limit")
	}
	if req.BackupIV != nil && len(*req.BackupIV) > 64 {
		return nil, errors.New("backupIv exceeds size limit")
	}

	var encPrivArg, saltArg, ivArg, kdfArg any
	if req.EncryptedPrivateKey != nil && strings.TrimSpace(*req.EncryptedPrivateKey) != "" {
		v := strings.TrimSpace(*req.EncryptedPrivateKey)
		encPrivArg = v
	}
	if req.BackupSalt != nil && strings.TrimSpace(*req.BackupSalt) != "" {
		v := strings.TrimSpace(*req.BackupSalt)
		saltArg = v
	}
	if req.BackupIV != nil && strings.TrimSpace(*req.BackupIV) != "" {
		v := strings.TrimSpace(*req.BackupIV)
		ivArg = v
	}
	if len(req.BackupKDF) > 0 && strings.TrimSpace(string(req.BackupKDF)) != "null" {
		if !json.Valid(req.BackupKDF) {
			return nil, errors.New("backupKdf must be valid JSON")
		}
		kdfArg = string(req.BackupKDF)
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	// Lock player row to serialize key rotations for this user.
	var existsID int
	if err := tx.QueryRow(`SELECT id FROM public.players WHERE id = $1 FOR UPDATE`, playerID).Scan(&existsID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrPlayerNotFound
		}
		return nil, err
	}

	// Check current active bundle
	var curID int64
	var curVer int
	var curPub string
	err = tx.QueryRow(`
		SELECT id, key_version, public_key_jwk
		  FROM public.e2ee_user_key_bundles
		 WHERE player_id = $1 AND is_active = TRUE
		 LIMIT 1
	`, playerID).Scan(&curID, &curVer, &curPub)

	var saved models.E2EEKeyBundle
	if err == nil && !req.Rotate && curPub == normPub {
		// Same public key: update encrypted Recovery PIN backup in place without bumping key_version.
		saved, err = scanKeyBundleRow(tx.QueryRow(`
			UPDATE public.e2ee_user_key_bundles
			   SET encrypted_private_key = COALESCE($1, encrypted_private_key),
			       backup_salt           = COALESCE($2, backup_salt),
			       backup_iv             = COALESCE($3, backup_iv),
			       backup_kdf            = COALESCE($4::jsonb, backup_kdf),
			       updated_at            = NOW()
			 WHERE id = $5
			RETURNING id, player_id, key_version, algorithm, public_key_jwk,
			          encrypted_private_key, backup_salt, backup_iv, backup_kdf,
			          is_active, created_at, updated_at
		`, encPrivArg, saltArg, ivArg, kdfArg, curID))
		if err != nil {
			return nil, err
		}
	} else if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	} else {
		// First key or deliberate key rotation: preserve all prior epochs (is_active = FALSE) and insert next key_version.
		var maxVer int
		if err := tx.QueryRow(`
			SELECT COALESCE(MAX(key_version), 0)
			  FROM public.e2ee_user_key_bundles
			 WHERE player_id = $1
		`, playerID).Scan(&maxVer); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(`
			UPDATE public.e2ee_user_key_bundles
			   SET is_active = FALSE, updated_at = NOW()
			 WHERE player_id = $1 AND is_active = TRUE
		`, playerID); err != nil {
			return nil, err
		}

		nextVer := maxVer + 1
		saved, err = scanKeyBundleRow(tx.QueryRow(`
			INSERT INTO public.e2ee_user_key_bundles (
				player_id, key_version, algorithm, public_key_jwk,
				encrypted_private_key, backup_salt, backup_iv, backup_kdf,
				is_active, created_at, updated_at
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, TRUE, NOW(), NOW())
			RETURNING id, player_id, key_version, algorithm, public_key_jwk,
			          encrypted_private_key, backup_salt, backup_iv, backup_kdf,
			          is_active, created_at, updated_at
		`, playerID, nextVer, alg, normPub, encPrivArg, saltArg, ivArg, kdfArg))
		if err != nil {
			return nil, err
		}
	}

	if _, err := tx.Exec(`
		INSERT INTO public.player_social_settings (player_id, e2ee_opt_in, updated_at)
		VALUES ($1, TRUE, NOW())
		ON CONFLICT (player_id) DO UPDATE SET e2ee_opt_in = TRUE, updated_at = NOW()
	`, playerID); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &saved, nil
}

func scanKeyBundleRow(scanner interface{ Scan(...any) error }) (models.E2EEKeyBundle, error) {
	var b models.E2EEKeyBundle
	var encPriv, salt, iv sql.NullString
	var kdfRaw []byte
	err := scanner.Scan(
		&b.ID, &b.PlayerID, &b.KeyVersion, &b.Algorithm, &b.PublicKeyJWK,
		&encPriv, &salt, &iv, &kdfRaw, &b.IsActive, &b.CreatedAt, &b.UpdatedAt,
	)
	if err != nil {
		return b, err
	}
	if encPriv.Valid {
		v := encPriv.String
		b.EncryptedPrivateKey = &v
	}
	if salt.Valid {
		v := salt.String
		b.BackupSalt = &v
	}
	if iv.Valid {
		v := iv.String
		b.BackupIV = &v
	}
	if len(kdfRaw) > 0 {
		b.BackupKDF = json.RawMessage(kdfRaw)
	}
	return b, nil
}

// GetMyKeyBundles returns the caller's active key bundle plus all historical epochs
// so messages remain readable across device switches and login password rotations.
func GetMyKeyBundles(playerID int) (*models.E2EEMyKeysResponse, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	rows, err := Conn.Query(`
		SELECT id, player_id, key_version, algorithm, public_key_jwk,
		       encrypted_private_key, backup_salt, backup_iv, backup_kdf,
		       is_active, created_at, updated_at
		  FROM public.e2ee_user_key_bundles
		 WHERE player_id = $1
		 ORDER BY key_version DESC
	`, playerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	resp := &models.E2EEMyKeysResponse{
		HistoricalKeys: make([]models.E2EEKeyBundle, 0),
	}
	for rows.Next() {
		b, err := scanKeyBundleRow(rows)
		if err != nil {
			return nil, err
		}
		if b.IsActive && resp.ActiveKey == nil {
			copyB := b
			resp.ActiveKey = &copyB
		} else {
			resp.HistoricalKeys = append(resp.HistoricalKeys, b)
		}
	}
	return resp, nil
}

// GetPeerPublicKeys returns a peer's public keys across all epochs (strictly NO private backup fields).
func GetPeerPublicKeys(peerPlayerID int) (*models.E2EEPeerKeysResponse, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	var username string
	if err := Conn.QueryRow(
		`SELECT username FROM public.players WHERE id = $1`,
		peerPlayerID,
	).Scan(&username); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrPlayerNotFound
		}
		return nil, err
	}

	rows, err := Conn.Query(`
		SELECT player_id, key_version, algorithm, public_key_jwk, is_active, created_at
		  FROM public.e2ee_user_key_bundles
		 WHERE player_id = $1
		 ORDER BY key_version DESC
	`, peerPlayerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	resp := &models.E2EEPeerKeysResponse{
		PlayerID:   peerPlayerID,
		Username:   username,
		PublicKeys: make([]models.E2EEPublicKeyView, 0),
	}
	for rows.Next() {
		var k models.E2EEPublicKeyView
		if err := rows.Scan(&k.PlayerID, &k.KeyVersion, &k.Algorithm, &k.PublicKeyJWK, &k.IsActive, &k.CreatedAt); err != nil {
			return nil, err
		}
		k.Username = username
		if k.IsActive && resp.ActiveKey == nil {
			copyK := k
			resp.ActiveKey = &copyK
		}
		resp.PublicKeys = append(resp.PublicKeys, k)
	}
	return resp, nil
}

// GetPublicKeysBatch returns all public keys (active + historical) for a list of player IDs
// so the Inbox can decrypt last-message previews locally in one round-trip.
func GetPublicKeysBatch(playerIDs []int) (map[int][]models.E2EEPublicKeyView, error) {
	out := make(map[int][]models.E2EEPublicKeyView)
	if Conn == nil || len(playerIDs) == 0 {
		return out, nil
	}
	if len(playerIDs) > 100 {
		playerIDs = playerIDs[:100]
	}

	rows, err := Conn.Query(`
		SELECT k.player_id, COALESCE(p.username, ''), k.key_version, k.algorithm,
		       k.public_key_jwk, k.is_active, k.created_at
		  FROM public.e2ee_user_key_bundles k
		  LEFT JOIN public.players p ON p.id = k.player_id
		 WHERE k.player_id = ANY($1)
		 ORDER BY k.player_id ASC, k.key_version DESC
	`, pq.Array(playerIDs))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var k models.E2EEPublicKeyView
		if err := rows.Scan(
			&k.PlayerID, &k.Username, &k.KeyVersion, &k.Algorithm,
			&k.PublicKeyJWK, &k.IsActive, &k.CreatedAt,
		); err != nil {
			return nil, err
		}
		out[k.PlayerID] = append(out[k.PlayerID], k)
	}
	return out, nil
}

// ============================================================================
// Encrypted Conversations, Messages & Inbox
// ============================================================================

func getOrCreateConversationTx(tx *sql.Tx, a, b int) (int64, error) {
	pa, pb, err := CanonicalParticipantPair(a, b)
	if err != nil {
		return 0, err
	}
	var convID int64
	err = tx.QueryRow(`
		INSERT INTO public.e2ee_conversations (participant_a_id, participant_b_id)
		VALUES ($1, $2)
		ON CONFLICT (participant_a_id, participant_b_id) DO UPDATE
		   SET participant_a_id = EXCLUDED.participant_a_id
		RETURNING id
	`, pa, pb).Scan(&convID)
	return convID, err
}

// SaveEncryptedMessageTx persists an opaque AES-GCM envelope idempotently by (sender_id, client_msg_id).
func SaveEncryptedMessageTx(
	senderID int,
	receiverID int,
	clientMsgID string,
	ciphertext string,
	iv string,
	senderKeyVersion int,
	receiverKeyVersion int,
) (*models.E2EEEncryptedMessage, bool, error) {
	return SaveEncryptedMessageWithReplyTx(senderID, receiverID, clientMsgID, ciphertext, iv, senderKeyVersion, receiverKeyVersion, nil)
}

// SaveEncryptedMessageWithReplyTx persists an opaque AES-GCM envelope with optional reply metadata
// while enforcing player blocks and recipient DM privacy settings.
func SaveEncryptedMessageWithReplyTx(
	senderID int,
	receiverID int,
	clientMsgID string,
	ciphertext string,
	iv string,
	senderKeyVersion int,
	receiverKeyVersion int,
	replyToID *int64,
) (*models.E2EEEncryptedMessage, bool, error) {
	if Conn == nil {
		return nil, false, errors.New("database connection not initialized")
	}
	if _, _, err := CanonicalParticipantPair(senderID, receiverID); err != nil {
		return nil, false, err
	}
	if err := ValidateEncryptedEnvelope(ciphertext, iv, clientMsgID, senderKeyVersion, receiverKeyVersion); err != nil {
		return nil, false, err
	}

	clientMsgID = strings.TrimSpace(clientMsgID)
	ciphertext = strings.TrimSpace(ciphertext)
	iv = strings.TrimSpace(iv)

	tx, err := Conn.Begin()
	if err != nil {
		return nil, false, err
	}
	defer func() { _ = tx.Rollback() }()

	// Verify recipient exists & is active.
	var recActive bool
	if err := tx.QueryRow(
		`SELECT is_active FROM public.players WHERE id = $1`,
		receiverID,
	).Scan(&recActive); err != nil || !recActive {
		return nil, false, ErrRecipientNotFound
	}

	// Enforce block list & recipient DM privacy preference.
	if err := checkDMAllowedTx(tx, senderID, receiverID); err != nil {
		return nil, false, err
	}

	// Idempotent deduplication by (sender_id, client_msg_id).
	var existing models.E2EEEncryptedMessage
	var exReply sql.NullInt64
	var exEdited, exDeleted sql.NullTime
	err = tx.QueryRow(`
		SELECT id, client_msg_id, conversation_id, sender_id, receiver_id,
		       ciphertext, iv, sender_key_version, receiver_key_version,
		       reply_to_id, edited_at, deleted_at, created_at
		  FROM public.e2ee_messages
		 WHERE sender_id = $1 AND client_msg_id = $2
	`, senderID, clientMsgID).Scan(
		&existing.ID, &existing.ClientMsgID, &existing.ConversationID,
		&existing.SenderID, &existing.ReceiverID, &existing.Ciphertext, &existing.IV,
		&existing.SenderKeyVersion, &existing.ReceiverKeyVersion,
		&exReply, &exEdited, &exDeleted, &existing.CreatedAt,
	)
	if err == nil {
		if exReply.Valid {
			v := exReply.Int64
			existing.ReplyToID = &v
		}
		if exEdited.Valid {
			t := exEdited.Time
			existing.EditedAt = &t
		}
		if exDeleted.Valid {
			t := exDeleted.Time
			existing.DeletedAt = &t
		}
		_ = tx.Commit()
		return &existing, true, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, false, err
	}

	convID, err := getOrCreateConversationTx(tx, senderID, receiverID)
	if err != nil {
		return nil, false, err
	}

	var replyArg any
	if replyToID != nil && *replyToID > 0 {
		var okReply bool
		_ = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.e2ee_messages WHERE id = $1 AND conversation_id = $2)`, *replyToID, convID).Scan(&okReply)
		if okReply {
			replyArg = *replyToID
		}
	}

	var saved models.E2EEEncryptedMessage
	var sReply sql.NullInt64
	if err := tx.QueryRow(`
		INSERT INTO public.e2ee_messages (
			client_msg_id, conversation_id, sender_id, receiver_id,
			ciphertext, iv, sender_key_version, receiver_key_version, reply_to_id
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		RETURNING id, client_msg_id, conversation_id, sender_id, receiver_id,
		          ciphertext, iv, sender_key_version, receiver_key_version, reply_to_id, created_at
	`, clientMsgID, convID, senderID, receiverID, ciphertext, iv, senderKeyVersion, receiverKeyVersion, replyArg).Scan(
		&saved.ID, &saved.ClientMsgID, &saved.ConversationID,
		&saved.SenderID, &saved.ReceiverID, &saved.Ciphertext, &saved.IV,
		&saved.SenderKeyVersion, &saved.ReceiverKeyVersion, &sReply, &saved.CreatedAt,
	); err != nil {
		return nil, false, err
	}
	if sReply.Valid {
		v := sReply.Int64
		saved.ReplyToID = &v
	}

	// Advance conversation last_message metadata and sender's own last_read_id.
	if senderID < receiverID {
		_, err = tx.Exec(`
			UPDATE public.e2ee_conversations
			   SET last_message_id            = $1,
			       last_message_at            = $2,
			       participant_a_last_read_id = GREATEST(participant_a_last_read_id, $1)
			 WHERE id = $3
		`, saved.ID, saved.CreatedAt, convID)
	} else {
		_, err = tx.Exec(`
			UPDATE public.e2ee_conversations
			   SET last_message_id            = $1,
			       last_message_at            = $2,
			       participant_b_last_read_id = GREATEST(participant_b_last_read_id, $1)
			 WHERE id = $3
		`, saved.ID, saved.CreatedAt, convID)
	}
	if err != nil {
		return nil, false, err
	}

	if err := tx.Commit(); err != nil {
		return nil, false, err
	}
	return &saved, false, nil
}

// EditEncryptedMessageTx replaces ciphertext + IV on an E2EE message owned by senderID.
func EditEncryptedMessageTx(
	senderID int,
	messageID int64,
	ciphertext string,
	iv string,
	senderKeyVersion int,
	receiverKeyVersion int,
) (*models.E2EEEncryptedMessage, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	var existingClientMsgID string
	var ownerID int
	var deletedAt sql.NullTime
	err := Conn.QueryRow(`
		SELECT client_msg_id, sender_id, deleted_at
		  FROM public.e2ee_messages
		 WHERE id = $1
	`, messageID).Scan(&existingClientMsgID, &ownerID, &deletedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrMessageNotFound
	}
	if err != nil {
		return nil, err
	}
	if ownerID != senderID {
		return nil, ErrNotMessageOwner
	}
	if deletedAt.Valid {
		return nil, ErrCannotEditDeletedMsg
	}
	if err := ValidateEncryptedEnvelope(ciphertext, iv, existingClientMsgID, senderKeyVersion, receiverKeyVersion); err != nil {
		return nil, err
	}

	var m models.E2EEEncryptedMessage
	var replyTo sql.NullInt64
	var editedAt, delAt sql.NullTime
	err = Conn.QueryRow(`
		UPDATE public.e2ee_messages
		   SET ciphertext           = $1,
		       iv                   = $2,
		       sender_key_version   = $3,
		       receiver_key_version = $4,
		       edited_at            = NOW()
		 WHERE id = $5
		RETURNING id, client_msg_id, conversation_id, sender_id, receiver_id,
		          ciphertext, iv, sender_key_version, receiver_key_version,
		          reply_to_id, edited_at, deleted_at, created_at
	`, strings.TrimSpace(ciphertext), strings.TrimSpace(iv), senderKeyVersion, receiverKeyVersion, messageID).Scan(
		&m.ID, &m.ClientMsgID, &m.ConversationID, &m.SenderID, &m.ReceiverID,
		&m.Ciphertext, &m.IV, &m.SenderKeyVersion, &m.ReceiverKeyVersion,
		&replyTo, &editedAt, &delAt, &m.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	if replyTo.Valid {
		v := replyTo.Int64
		m.ReplyToID = &v
	}
	if editedAt.Valid {
		t := editedAt.Time
		m.EditedAt = &t
	}
	if delAt.Valid {
		t := delAt.Time
		m.DeletedAt = &t
	}
	return &m, nil
}

// DeleteEncryptedMessageTx wipes ciphertext and marks an E2EE message as unsent.
func DeleteEncryptedMessageTx(senderID int, messageID int64) (*models.E2EEEncryptedMessage, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	var ownerID int
	err := Conn.QueryRow(`SELECT sender_id FROM public.e2ee_messages WHERE id = $1`, messageID).Scan(&ownerID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrMessageNotFound
	}
	if err != nil {
		return nil, err
	}
	if ownerID != senderID {
		return nil, ErrNotMessageOwner
	}

	var m models.E2EEEncryptedMessage
	var replyTo sql.NullInt64
	var editedAt, delAt sql.NullTime
	err = Conn.QueryRow(`
		UPDATE public.e2ee_messages
		   SET ciphertext = '', deleted_at = NOW()
		 WHERE id = $1
		RETURNING id, client_msg_id, conversation_id, sender_id, receiver_id,
		          ciphertext, iv, sender_key_version, receiver_key_version,
		          reply_to_id, edited_at, deleted_at, created_at
	`, messageID).Scan(
		&m.ID, &m.ClientMsgID, &m.ConversationID, &m.SenderID, &m.ReceiverID,
		&m.Ciphertext, &m.IV, &m.SenderKeyVersion, &m.ReceiverKeyVersion,
		&replyTo, &editedAt, &delAt, &m.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	if replyTo.Valid {
		v := replyTo.Int64
		m.ReplyToID = &v
	}
	if editedAt.Valid {
		t := editedAt.Time
		m.EditedAt = &t
	}
	if delAt.Valid {
		t := delAt.Time
		m.DeletedAt = &t
	}
	return &m, nil
}

// ListInboxConversations returns active conversations ordered by recent activity without scanning full message history (PERF-02).
func ListInboxConversations(playerID int, limit int) ([]models.E2EEInboxConversation, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if limit <= 0 || limit > 100 {
		limit = 50
	}

	rows, err := Conn.Query(`
		SELECT c.id,
		       CASE WHEN c.participant_a_id = $1 THEN c.participant_b_id ELSE c.participant_a_id END AS peer_id,
		       COALESCE(p.username, '') AS peer_username,
		       COALESCE(r.title, '') AS peer_rank_title,
		       COALESCE(r.abbreviation, '') AS peer_rank_abbr,
		       CASE WHEN c.participant_a_id = $1 THEN c.participant_a_last_read_id ELSE c.participant_b_last_read_id END AS my_last_read_id,
		       CASE WHEN c.participant_a_id = $1 THEN c.participant_b_last_read_id ELSE c.participant_a_last_read_id END AS peer_last_read_id,
		       c.last_message_at,
		       (SELECT COUNT(*)
		          FROM public.e2ee_messages u
		         WHERE u.conversation_id = c.id
		           AND u.receiver_id = $1
		           AND u.deleted_at IS NULL
		           AND u.id > (CASE WHEN c.participant_a_id = $1 THEN c.participant_a_last_read_id ELSE c.participant_b_last_read_id END)
		       ) AS unread_count,
		       m.id, m.client_msg_id, m.sender_id, m.receiver_id, m.ciphertext, m.iv,
		       m.sender_key_version, m.receiver_key_version, m.edited_at, m.deleted_at, m.created_at,
		       k.key_version, k.algorithm, k.public_key_jwk, k.created_at
		  FROM public.e2ee_conversations c
		  JOIN public.players p
		    ON p.id = (CASE WHEN c.participant_a_id = $1 THEN c.participant_b_id ELSE c.participant_a_id END)
		  LEFT JOIN public.lore_naval_ranks r ON r.rank_id = p.rank_id
		  LEFT JOIN public.e2ee_messages m ON m.id = c.last_message_id
		  LEFT JOIN public.e2ee_user_key_bundles k ON k.player_id = p.id AND k.is_active = TRUE
		 WHERE (c.participant_a_id = $1 OR c.participant_b_id = $1)
		 ORDER BY c.last_message_at DESC NULLS LAST, c.id DESC
		 LIMIT $2
	`, playerID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.E2EEInboxConversation, 0)
	for rows.Next() {
		var item models.E2EEInboxConversation
		var lastAt sql.NullTime
		var msgID sql.NullInt64
		var msgClientID, msgCT, msgIV sql.NullString
		var msgSender, msgReceiver, msgSenderKV, msgReceiverKV sql.NullInt64
		var msgEdited, msgDeleted, msgCreated sql.NullTime
		var keyVer sql.NullInt64
		var keyAlg, keyJWK sql.NullString
		var keyCreated sql.NullTime

		if err := rows.Scan(
			&item.ConversationID, &item.PeerPlayerID, &item.PeerUsername,
			&item.PeerRankTitle, &item.PeerRankAbbreviation,
			&item.MyLastReadID, &item.PeerLastReadID, &lastAt, &item.UnreadCount,
			&msgID, &msgClientID, &msgSender, &msgReceiver, &msgCT, &msgIV,
			&msgSenderKV, &msgReceiverKV, &msgEdited, &msgDeleted, &msgCreated,
			&keyVer, &keyAlg, &keyJWK, &keyCreated,
		); err != nil {
			return nil, err
		}
		if lastAt.Valid {
			t := lastAt.Time
			item.LastMessageAt = &t
		}
		if msgID.Valid {
			lm := &models.E2EEEncryptedMessage{
				ID:                 msgID.Int64,
				ClientMsgID:        msgClientID.String,
				ConversationID:     item.ConversationID,
				SenderID:           int(msgSender.Int64),
				ReceiverID:         int(msgReceiver.Int64),
				Ciphertext:         msgCT.String,
				IV:                 msgIV.String,
				SenderKeyVersion:   int(msgSenderKV.Int64),
				ReceiverKeyVersion: int(msgReceiverKV.Int64),
				CreatedAt:          msgCreated.Time,
			}
			if msgEdited.Valid {
				t := msgEdited.Time
				lm.EditedAt = &t
			}
			if msgDeleted.Valid {
				t := msgDeleted.Time
				lm.DeletedAt = &t
			}
			item.LastMessage = lm
		}
		if keyVer.Valid && keyJWK.Valid {
			item.PeerActiveKey = &models.E2EEPublicKeyView{
				PlayerID:     item.PeerPlayerID,
				Username:     item.PeerUsername,
				KeyVersion:   int(keyVer.Int64),
				Algorithm:    keyAlg.String,
				PublicKeyJWK: keyJWK.String,
				IsActive:     true,
				CreatedAt:    keyCreated.Time,
			}
		}
		out = append(out, item)
	}
	return out, nil
}

// ListConversationMessages supports both cursor scrollback (beforeID) and WS reconnect gap backfill (afterID).
func ListConversationMessages(
	playerID int,
	peerID int,
	beforeID int64,
	afterID int64,
	limit int,
) (*models.E2EEMessagesPageResponse, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	pa, pb, err := CanonicalParticipantPair(playerID, peerID)
	if err != nil {
		return nil, err
	}
	if limit <= 0 {
		limit = DefaultMessagesPageSize
	}
	if limit > MaxMessagesPageSize {
		limit = MaxMessagesPageSize
	}

	var peerUsername string
	if err := Conn.QueryRow(`SELECT username FROM public.players WHERE id = $1`, peerID).Scan(&peerUsername); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrPlayerNotFound
		}
		return nil, err
	}

	var convID, aRead, bRead int64
	err = Conn.QueryRow(`
		SELECT id, participant_a_last_read_id, participant_b_last_read_id
		  FROM public.e2ee_conversations
		 WHERE participant_a_id = $1 AND participant_b_id = $2
	`, pa, pb).Scan(&convID, &aRead, &bRead)
	if errors.Is(err, sql.ErrNoRows) {
		return &models.E2EEMessagesPageResponse{
			ConversationID: 0,
			PeerPlayerID:   peerID,
			PeerUsername:   peerUsername,
			Messages:       make([]models.E2EEEncryptedMessage, 0),
			HasMore:        false,
		}, nil
	}
	if err != nil {
		return nil, err
	}

	myRead, peerRead := aRead, bRead
	if playerID == pb {
		myRead, peerRead = bRead, aRead
	}

	var rows *sql.Rows
	if afterID > 0 {
		// Reconnect gap backfill in ascending chronological order.
		rows, err = Conn.Query(`
			SELECT id, client_msg_id, conversation_id, sender_id, receiver_id,
			       ciphertext, iv, sender_key_version, receiver_key_version,
			       reply_to_id, edited_at, deleted_at, created_at
			  FROM public.e2ee_messages
			 WHERE conversation_id = $1 AND id > $2
			 ORDER BY id ASC
			 LIMIT $3
		`, convID, afterID, limit)
	} else if beforeID > 0 {
		rows, err = Conn.Query(`
			SELECT id, client_msg_id, conversation_id, sender_id, receiver_id,
			       ciphertext, iv, sender_key_version, receiver_key_version,
			       reply_to_id, edited_at, deleted_at, created_at
			  FROM public.e2ee_messages
			 WHERE conversation_id = $1 AND id < $2
			 ORDER BY id DESC
			 LIMIT $3
		`, convID, beforeID, limit+1)
	} else {
		rows, err = Conn.Query(`
			SELECT id, client_msg_id, conversation_id, sender_id, receiver_id,
			       ciphertext, iv, sender_key_version, receiver_key_version,
			       reply_to_id, edited_at, deleted_at, created_at
			  FROM public.e2ee_messages
			 WHERE conversation_id = $1
			 ORDER BY id DESC
			 LIMIT $2
		`, convID, limit+1)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	msgs := make([]models.E2EEEncryptedMessage, 0, limit+1)
	msgIDs := make([]int64, 0, limit+1)
	for rows.Next() {
		var m models.E2EEEncryptedMessage
		var replyTo sql.NullInt64
		var editedAt, deletedAt sql.NullTime
		if err := rows.Scan(
			&m.ID, &m.ClientMsgID, &m.ConversationID, &m.SenderID, &m.ReceiverID,
			&m.Ciphertext, &m.IV, &m.SenderKeyVersion, &m.ReceiverKeyVersion,
			&replyTo, &editedAt, &deletedAt, &m.CreatedAt,
		); err != nil {
			return nil, err
		}
		if replyTo.Valid {
			v := replyTo.Int64
			m.ReplyToID = &v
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
		// Reverse DESC results into ascending chronological order for chat display.
		for i, j := 0, len(msgs)-1; i < j; i, j = i+1, j-1 {
			msgs[i], msgs[j] = msgs[j], msgs[i]
		}
	}

	if rxMap, err := LoadReactionsBatch(models.ReactionScopeE2EEDM, msgIDs, playerID); err == nil {
		for i := range msgs {
			if rx, ok := rxMap[msgs[i].ID]; ok {
				msgs[i].Reactions = rx
			}
		}
	}

	var nextBefore *int64
	if hasMore && len(msgs) > 0 {
		oldestID := msgs[0].ID
		nextBefore = &oldestID
	}

	return &models.E2EEMessagesPageResponse{
		ConversationID: convID,
		PeerPlayerID:   peerID,
		PeerUsername:   peerUsername,
		Messages:       msgs,
		NextBeforeID:   nextBefore,
		HasMore:        hasMore,
		MyLastReadID:   myRead,
		PeerLastReadID: peerRead,
	}, nil
}

// MarkConversationRead monotonically advances the caller's last_read_id.
func MarkConversationRead(playerID, peerID int, upToMessageID int64) (convID int64, lastReadID int64, err error) {
	if Conn == nil {
		return 0, 0, errors.New("database connection not initialized")
	}
	pa, pb, err := CanonicalParticipantPair(playerID, peerID)
	if err != nil {
		return 0, 0, err
	}

	var curLastMsg sql.NullInt64
	err = Conn.QueryRow(`
		SELECT id, last_message_id
		  FROM public.e2ee_conversations
		 WHERE participant_a_id = $1 AND participant_b_id = $2
	`, pa, pb).Scan(&convID, &curLastMsg)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, 0, nil
	}
	if err != nil {
		return 0, 0, err
	}

	target := upToMessageID
	if target <= 0 && curLastMsg.Valid {
		target = curLastMsg.Int64
	}
	if target <= 0 {
		return convID, 0, nil
	}

	if playerID == pa {
		err = Conn.QueryRow(`
			UPDATE public.e2ee_conversations
			   SET participant_a_last_read_id = GREATEST(participant_a_last_read_id, $1)
			 WHERE id = $2
			RETURNING participant_a_last_read_id
		`, target, convID).Scan(&lastReadID)
	} else {
		err = Conn.QueryRow(`
			UPDATE public.e2ee_conversations
			   SET participant_b_last_read_id = GREATEST(participant_b_last_read_id, $1)
			 WHERE id = $2
			RETURNING participant_b_last_read_id
		`, target, convID).Scan(&lastReadID)
	}
	return convID, lastReadID, err
}

// SearchCommsUsers searches active players by username prefix/substring for DMs, friends, or party invites.
func SearchCommsUsers(excludePlayerID int, query string, limit int) ([]models.E2EEUserDirectoryEntry, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if limit <= 0 || limit > 30 {
		limit = 15
	}
	q := strings.TrimSpace(query)

	baseQuery := `
		SELECT p.id, p.username, COALESCE(r.title, ''), COALESCE(r.abbreviation, ''),
		       COALESCE(k.key_version, 0),
		       COALESCE(ss.e2ee_opt_in, FALSE),
		       COALESCE(ss.presence_status, 'online'),
		       COALESCE(ss.activity_status, ''),
		       COALESCE(ss.custom_status, ''),
		       CASE
		           WHEN blk_me.blocked_id IS NOT NULL THEN 'blocked'
		           WHEN rel.status = 'accepted' THEN 'friend'
		           WHEN rel.status = 'pending' AND rel.requester_id = $1 THEN 'pending_out'
		           WHEN rel.status = 'pending' THEN 'pending_in'
		           ELSE 'none'
		       END AS rel_status
		  FROM public.players p
		  LEFT JOIN public.lore_naval_ranks r ON r.rank_id = p.rank_id
		  LEFT JOIN public.e2ee_user_key_bundles k ON k.player_id = p.id AND k.is_active = TRUE
		  LEFT JOIN public.player_social_settings ss ON ss.player_id = p.id
		  LEFT JOIN public.player_blocks blk_me ON blk_me.blocker_id = $1 AND blk_me.blocked_id = p.id
		  LEFT JOIN public.player_relationships rel
		    ON rel.user_low_id = LEAST($1, p.id) AND rel.user_high_id = GREATEST($1, p.id)
		 WHERE p.is_active = TRUE AND p.id != $1
	`

	var (
		rows *sql.Rows
		err  error
	)
	if q == "" {
		rows, err = Conn.Query(baseQuery+`
			 ORDER BY (rel.status = 'accepted') DESC, p.username ASC
			 LIMIT $2
		`, excludePlayerID, limit)
	} else {
		rows, err = Conn.Query(baseQuery+` AND p.username ILIKE $2
			 ORDER BY (rel.status = 'accepted') DESC, p.username ASC
			 LIMIT $3
		`, excludePlayerID, "%"+q+"%", limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.E2EEUserDirectoryEntry, 0)
	for rows.Next() {
		var u models.E2EEUserDirectoryEntry
		var activeVer int
		if err := rows.Scan(
			&u.PlayerID, &u.Username, &u.RankTitle, &u.RankAbbreviation,
			&activeVer, &u.E2EEOptIn, &u.PresenceStatus, &u.ActivityStatus, &u.CustomStatus, &u.RelationshipStatus,
		); err != nil {
			return nil, err
		}
		if activeVer > 0 {
			u.HasE2EEKey = true
			u.ActiveKeyVersion = activeVer
		}
		out = append(out, u)
	}
	return out, nil
}

// GetTotalUnreadCommsCount returns total unread E2EE messages across all conversations for header badge.
func GetTotalUnreadCommsCount(playerID int) (int, error) {
	if Conn == nil {
		return 0, nil
	}
	var total int
	err := Conn.QueryRow(`
		SELECT COALESCE(SUM(
			(SELECT COUNT(*)
			   FROM public.e2ee_messages m
			  WHERE m.conversation_id = c.id
			    AND m.receiver_id = $1
			    AND m.deleted_at IS NULL
			    AND m.id > (CASE WHEN c.participant_a_id = $1 THEN c.participant_a_last_read_id ELSE c.participant_b_last_read_id END))
		), 0)
		  FROM public.e2ee_conversations c
		 WHERE c.participant_a_id = $1 OR c.participant_b_id = $1
	`, playerID).Scan(&total)
	return total, err
}

// Unused import guard for time package if needed in future timestamp checks
var _ = time.UTC
