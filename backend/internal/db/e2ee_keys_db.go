package db

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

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
	if err := rows.Err(); err != nil {
		return nil, err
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
	if err := rows.Err(); err != nil {
		return nil, err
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
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

