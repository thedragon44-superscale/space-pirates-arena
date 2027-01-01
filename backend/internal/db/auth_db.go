package db

import (
	"database/sql"
	"errors"
	"strings"

	"space-pirates-arena-server/internal/models"

	"github.com/lib/pq"
)

var (
	ErrUnauthorizedAdmin      = errors.New("unauthorized: house_admin privileges required")
	ErrUnauthorizedSuperAdmin = errors.New("unauthorized: super_admin privileges required")
	ErrUnauthorizedMapCreate  = errors.New("unauthorized: dev_tester or admin privileges required to create maps")
	ErrAccountInactive        = errors.New("unauthorized: account is inactive")
	ErrSessionRevoked         = errors.New("unauthorized: session revoked (password rotated)")
	ErrPlayerNotFound         = errors.New("player not found")
	ErrUsernameTaken          = errors.New("username is already taken")
	ErrInvalidUsername        = errors.New("username must be 3-50 characters")
	ErrInvalidRole            = errors.New("invalid role")
	ErrInvalidRank            = errors.New("invalid naval rank")
	ErrProtectedSuperAdmin    = errors.New("cannot demote or suspend a super_admin account or assign super_admin role")
)

const (
	RolePlayer     = "player"
	RoleDevTester  = "dev_tester"
	RoleHouseAdmin = "house_admin"
	RoleSuperAdmin = "super_admin"
)

func IsHouseAdminRole(role string) bool {
	return role == RoleHouseAdmin || role == RoleSuperAdmin
}

func IsSuperAdminRole(role string) bool {
	return role == RoleSuperAdmin
}

func IsDevTesterOrAdminRole(role string) bool {
	return role == RoleDevTester || role == RoleHouseAdmin || role == RoleSuperAdmin
}

func IsAssignableAdminPanelRole(role string) bool {
	return role == RolePlayer || role == RoleDevTester || role == RoleHouseAdmin
}

// CreatePlayer creates a new Space Pirate's Arena account with role='player'.
func CreatePlayer(username, passwordHash string) (int, error) {
	var playerID int
	err := Conn.QueryRow(
		`INSERT INTO players (username, password_hash, role, is_active)
		 VALUES ($1, $2, 'player', TRUE)
		 RETURNING id`,
		username, passwordHash,
	).Scan(&playerID)
	if err != nil {
		return 0, err
	}
	return playerID, nil
}

func isUniqueViolation(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && pqErr.Code == "23505"
}

func isForeignKeyViolation(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && pqErr.Code == "23503"
}

func scanPlayerProfileRow(scanner interface{ Scan(...any) error }, includeAdminFields bool) (models.PlayerProfile, error) {
	var p models.PlayerProfile
	var rankID sql.NullInt64
	var rankTitle, rankAbbr sql.NullString
	var adminNotes string
	var pwUpdated, lastLogin sql.NullTime

	err := scanner.Scan(
		&p.PlayerID,
		&p.Username,
		&p.Role,
		&p.IsActive,
		&p.BalanceCents,
		&rankID,
		&rankTitle,
		&rankAbbr,
		&adminNotes,
		&pwUpdated,
		&lastLogin,
		&p.CreatedAt,
	)
	if err != nil {
		return p, err
	}
	if rankID.Valid {
		v := int(rankID.Int64)
		p.RankID = &v
	}
	if rankTitle.Valid {
		p.RankTitle = rankTitle.String
	}
	if rankAbbr.Valid {
		p.RankAbbreviation = rankAbbr.String
	}
	if includeAdminFields {
		p.AdminNotes = adminNotes
		if pwUpdated.Valid {
			t := pwUpdated.Time
			p.PasswordUpdatedAt = &t
		}
	}
	if lastLogin.Valid {
		t := lastLogin.Time
		p.LastLoginAt = &t
	}
	return p, nil
}

const playerProfileSelectSQL = `
	SELECT p.id, p.username, p.role, p.is_active,
	       COALESCE(p.balance_cents, 0),
	       p.rank_id, r.title, r.abbreviation,
	       COALESCE(p.admin_notes, ''), p.password_updated_at, p.last_login_at, p.created_at
	FROM players p
	LEFT JOIN lore_naval_ranks r ON r.rank_id = p.rank_id`

// GetPlayerProfileByID fetches a player's current authoritative profile and role (omits private admin notes).
func GetPlayerProfileByID(playerID int) (*models.PlayerProfile, error) {
	p, err := scanPlayerProfileRow(
		Conn.QueryRow(playerProfileSelectSQL+` WHERE p.id = $1`, playerID),
		false,
	)
	if err == sql.ErrNoRows {
		return nil, ErrPlayerNotFound
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

// GetPlayerProfileAdminByID fetches a player's full profile including super_admin-only fields.
func GetPlayerProfileAdminByID(playerID int) (*models.PlayerProfile, error) {
	p, err := scanPlayerProfileRow(
		Conn.QueryRow(playerProfileSelectSQL+` WHERE p.id = $1`, playerID),
		true,
	)
	if err == sql.ErrNoRows {
		return nil, ErrPlayerNotFound
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

// VerifyActiveRole fetches the player's live PostgreSQL role and ensures the account is active.
func VerifyActiveRole(playerID int) (string, error) {
	if Conn == nil {
		return "", ErrAccountInactive
	}
	var role string
	var active bool
	err := Conn.QueryRow(`SELECT role, is_active FROM players WHERE id = $1`, playerID).Scan(&role, &active)
	if err != nil || !active {
		return "", ErrAccountInactive
	}
	return role, nil
}

// VerifyActiveSession checks that the player is active AND their token_version has not been revoked by password rotation.
func VerifyActiveSession(playerID, tokenVersion int) (string, error) {
	if Conn == nil {
		return "", ErrAccountInactive
	}
	var role string
	var active bool
	var dbTokenVer int
	err := Conn.QueryRow(
		`SELECT role, is_active, COALESCE(token_version, 1) FROM players WHERE id = $1`,
		playerID,
	).Scan(&role, &active, &dbTokenVer)
	if err != nil || !active {
		return "", ErrAccountInactive
	}
	if dbTokenVer > 1 && tokenVersion != dbTokenVer {
		return "", ErrSessionRevoked
	}
	return role, nil
}

// VerifyHouseAdmin verifies that the given playerID exists, is active, and has role house_admin or super_admin.
func VerifyHouseAdmin(playerID int) error {
	role, err := VerifyActiveRole(playerID)
	if err != nil || !IsHouseAdminRole(role) {
		return ErrUnauthorizedAdmin
	}
	return nil
}

// VerifySuperAdmin verifies that the given playerID exists, is active, and has role = 'super_admin'.
func VerifySuperAdmin(playerID int) error {
	role, err := VerifyActiveRole(playerID)
	if err != nil || !IsSuperAdminRole(role) {
		return ErrUnauthorizedSuperAdmin
	}
	return nil
}

// VerifyDevTesterOrAdmin verifies that the given playerID exists, is active, and has role dev_tester, house_admin, or super_admin.
func VerifyDevTesterOrAdmin(playerID int) error {
	role, err := VerifyActiveRole(playerID)
	if err != nil || !IsDevTesterOrAdminRole(role) {
		return ErrUnauthorizedMapCreate
	}
	return nil
}

// AdminCreatePlayer mints a new player account in PostgreSQL with full super_admin credential controls.
func AdminCreatePlayer(
	username string,
	passwordHash string,
	role string,
	isActive bool,
	rankID *int,
	adminNotes string,
) (*models.PlayerProfile, error) {
	username = strings.TrimSpace(username)
	if len(username) < 3 || len(username) > 50 {
		return nil, ErrInvalidUsername
	}
	role = strings.TrimSpace(role)
	if role == "" {
		role = RolePlayer
	}
	if !IsAssignableAdminPanelRole(role) {
		return nil, ErrInvalidRole
	}

	var rankArg interface{}
	if rankID != nil && *rankID > 0 {
		rankArg = *rankID
	}

	var playerID int
	err := Conn.QueryRow(
		`INSERT INTO players (username, password_hash, role, is_active, rank_id, admin_notes, token_version, password_updated_at)
		 VALUES ($1, $2, $3, $4, $5, $6, 1, NOW())
		 RETURNING id`,
		username, passwordHash, role, isActive, rankArg, strings.TrimSpace(adminNotes),
	).Scan(&playerID)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrUsernameTaken
		}
		if isForeignKeyViolation(err) {
			return nil, ErrInvalidRank
		}
		return nil, err
	}
	return GetPlayerProfileAdminByID(playerID)
}

// AdminUpdatePlayer updates username, role, active status, naval rank, and/or admin notes in PostgreSQL.
// Protects against demoting/suspending super_admin accounts or modifying another super_admin account.
func AdminUpdatePlayer(actorPlayerID int, req models.AdminUpdatePlayerRequest) (*models.PlayerProfile, error) {
	if req.PlayerID <= 0 {
		return nil, ErrPlayerNotFound
	}
	cur, err := GetPlayerProfileAdminByID(req.PlayerID)
	if err != nil {
		return nil, err
	}
	isSelf := actorPlayerID == req.PlayerID
	if cur.Role == RoleSuperAdmin && !isSelf {
		return nil, ErrProtectedSuperAdmin
	}

	nextUsername := cur.Username
	if req.Username != nil {
		trimmed := strings.TrimSpace(*req.Username)
		if len(trimmed) < 3 || len(trimmed) > 50 {
			return nil, ErrInvalidUsername
		}
		nextUsername = trimmed
	}

	nextRole := cur.Role
	if req.Role != nil {
		trimmed := strings.TrimSpace(*req.Role)
		if isSelf || cur.Role == RoleSuperAdmin {
			if trimmed != cur.Role {
				return nil, ErrProtectedSuperAdmin
			}
		} else {
			if !IsAssignableAdminPanelRole(trimmed) {
				return nil, ErrInvalidRole
			}
			nextRole = trimmed
		}
	}

	nextActive := cur.IsActive
	if req.IsActive != nil {
		if (isSelf || cur.Role == RoleSuperAdmin) && !*req.IsActive {
			return nil, ErrProtectedSuperAdmin
		}
		nextActive = *req.IsActive
	}

	var nextRankArg interface{}
	if cur.RankID != nil && *cur.RankID > 0 {
		nextRankArg = *cur.RankID
	}
	if req.RankID != nil {
		if *req.RankID <= 0 {
			nextRankArg = nil
		} else {
			nextRankArg = *req.RankID
		}
	}

	nextNotes := cur.AdminNotes
	if req.AdminNotes != nil {
		nextNotes = strings.TrimSpace(*req.AdminNotes)
	}

	_, err = Conn.Exec(
		`UPDATE players
		 SET username = $1, role = $2, is_active = $3, rank_id = $4, admin_notes = $5
		 WHERE id = $6`,
		nextUsername, nextRole, nextActive, nextRankArg, nextNotes, req.PlayerID,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrUsernameTaken
		}
		if isForeignKeyViolation(err) {
			return nil, ErrInvalidRank
		}
		return nil, err
	}

	return GetPlayerProfileAdminByID(req.PlayerID)
}

// AdminRotatePlayerPassword replaces password_hash, records password_updated_at, and increments token_version
// so all previously issued session tokens for targetPlayerID are immediately invalidated.
func AdminRotatePlayerPassword(actorPlayerID, targetPlayerID int, newPasswordHash string) (*models.PlayerProfile, int, error) {
	if targetPlayerID <= 0 {
		return nil, 0, ErrPlayerNotFound
	}
	cur, err := GetPlayerProfileAdminByID(targetPlayerID)
	if err != nil {
		return nil, 0, err
	}
	if cur.Role == RoleSuperAdmin && actorPlayerID != targetPlayerID {
		return nil, 0, ErrProtectedSuperAdmin
	}

	var nextTokenVer int
	err = Conn.QueryRow(
		`UPDATE players
		 SET password_hash = $1,
		     password_updated_at = NOW(),
		     token_version = COALESCE(token_version, 1) + 1
		 WHERE id = $2
		 RETURNING token_version`,
		newPasswordHash, targetPlayerID,
	).Scan(&nextTokenVer)
	if err != nil {
		return nil, 0, err
	}

	updated, err := GetPlayerProfileAdminByID(targetPlayerID)
	if err != nil {
		return nil, nextTokenVer, err
	}
	return updated, nextTokenVer, nil
}

// GetAdminPasswordSchema loads the PostgreSQL-stored password generation schema (falling back to defaults if unseeded).
func GetAdminPasswordSchema() (models.PasswordSchema, error) {
	s := models.DefaultPasswordSchema()
	if Conn == nil {
		return s, nil
	}
	err := Conn.QueryRow(
		`SELECT length, include_uppercase, include_lowercase, include_digits, include_symbols,
		        exclude_ambiguous, symbols, prefix, group_size, group_separator, custom_pattern, updated_at
		 FROM admin_password_schema
		 WHERE schema_id = 1`,
	).Scan(
		&s.Length, &s.IncludeUppercase, &s.IncludeLowercase, &s.IncludeDigits, &s.IncludeSymbols,
		&s.ExcludeAmbiguous, &s.Symbols, &s.Prefix, &s.GroupSize, &s.GroupSeparator, &s.CustomPattern, &s.UpdatedAt,
	)
	if err == sql.ErrNoRows {
		return models.DefaultPasswordSchema(), nil
	}
	if err != nil {
		return models.DefaultPasswordSchema(), err
	}
	return s, nil
}

// SaveAdminPasswordSchema persists the super_admin-configured password schema to PostgreSQL.
func SaveAdminPasswordSchema(s models.PasswordSchema) (models.PasswordSchema, error) {
	err := Conn.QueryRow(
		`INSERT INTO admin_password_schema (
		     schema_id, length, include_uppercase, include_lowercase, include_digits, include_symbols,
		     exclude_ambiguous, symbols, prefix, group_size, group_separator, custom_pattern, updated_at
		 ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
		 ON CONFLICT (schema_id) DO UPDATE SET
		     length = EXCLUDED.length,
		     include_uppercase = EXCLUDED.include_uppercase,
		     include_lowercase = EXCLUDED.include_lowercase,
		     include_digits = EXCLUDED.include_digits,
		     include_symbols = EXCLUDED.include_symbols,
		     exclude_ambiguous = EXCLUDED.exclude_ambiguous,
		     symbols = EXCLUDED.symbols,
		     prefix = EXCLUDED.prefix,
		     group_size = EXCLUDED.group_size,
		     group_separator = EXCLUDED.group_separator,
		     custom_pattern = EXCLUDED.custom_pattern,
		     updated_at = NOW()
		 RETURNING updated_at`,
		s.Length, s.IncludeUppercase, s.IncludeLowercase, s.IncludeDigits, s.IncludeSymbols,
		s.ExcludeAmbiguous, s.Symbols, s.Prefix, s.GroupSize, s.GroupSeparator, s.CustomPattern,
	).Scan(&s.UpdatedAt)
	return s, err
}

// ListAllPlayers returns all registered accounts (with Naval Rank & admin notes) for the super_admin console.
func ListAllPlayers() ([]models.PlayerProfile, error) {
	rows, err := Conn.Query(playerProfileSelectSQL + ` ORDER BY p.id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.PlayerProfile, 0)
	for rows.Next() {
		p, err := scanPlayerProfileRow(rows, true)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

// ListContentAuthors returns active accounts with dev_tester, house_admin, or super_admin roles.
func ListContentAuthors() ([]models.ContentAuthorSummary, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	rows, err := Conn.Query(`
		SELECT id, username, role
		FROM public.players
		WHERE is_active = TRUE
		  AND role IN ('dev_tester', 'house_admin', 'super_admin')
		ORDER BY CASE role WHEN 'dev_tester' THEN 0 WHEN 'house_admin' THEN 1 ELSE 2 END,
		         LOWER(username) ASC, id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.ContentAuthorSummary, 0)
	for rows.Next() {
		var a models.ContentAuthorSummary
		if err := rows.Scan(&a.ID, &a.Username, &a.Role); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}
