package db

import (
	"database/sql"
	"errors"
	"strings"

	"space-pirates-arena-server/internal/models"
)

var (
	ErrUnauthorizedAdmin      = errors.New("unauthorized: house_admin privileges required")
	ErrUnauthorizedSuperAdmin = errors.New("unauthorized: super_admin privileges required")
	ErrUnauthorizedMapCreate  = errors.New("unauthorized: dev_tester or admin privileges required to create maps")
	ErrAccountInactive        = errors.New("unauthorized: account is inactive")
	ErrPlayerNotFound         = errors.New("player not found")
	ErrInvalidRole            = errors.New("invalid role")
	ErrProtectedSuperAdmin    = errors.New("cannot modify super_admin account or assign super_admin role")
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

// GetPlayerProfileByID fetches a player's current authoritative profile and role.
func GetPlayerProfileByID(playerID int) (*models.PlayerProfile, error) {
	var p models.PlayerProfile
	var lastLogin sql.NullTime
	err := Conn.QueryRow(
		`SELECT id, username, role, is_active, last_login_at, created_at
		 FROM players
		 WHERE id = $1`,
		playerID,
	).Scan(&p.PlayerID, &p.Username, &p.Role, &p.IsActive, &lastLogin, &p.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrPlayerNotFound
	}
	if err != nil {
		return nil, err
	}
	if lastLogin.Valid {
		t := lastLogin.Time
		p.LastLoginAt = &t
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

// UpdatePlayerAuthorization lets a super_admin update another account's role (player/dev_tester/house_admin)
// and/or is_active status in PostgreSQL. Super_admin accounts and self-modifications are strictly protected.
func UpdatePlayerAuthorization(
	actorPlayerID int,
	targetPlayerID int,
	newRole *string,
	newActive *bool,
) (*models.PlayerProfile, error) {
	if targetPlayerID <= 0 {
		return nil, ErrPlayerNotFound
	}
	if actorPlayerID == targetPlayerID {
		return nil, ErrProtectedSuperAdmin
	}

	cur, err := GetPlayerProfileByID(targetPlayerID)
	if err != nil {
		return nil, err
	}
	if cur.Role == RoleSuperAdmin {
		return nil, ErrProtectedSuperAdmin
	}

	nextRole := cur.Role
	if newRole != nil {
		trimmed := strings.TrimSpace(*newRole)
		if !IsAssignableAdminPanelRole(trimmed) {
			return nil, ErrInvalidRole
		}
		nextRole = trimmed
	}

	nextActive := cur.IsActive
	if newActive != nil {
		nextActive = *newActive
	}

	if _, err := Conn.Exec(
		`UPDATE players SET role = $1, is_active = $2 WHERE id = $3`,
		nextRole, nextActive, targetPlayerID,
	); err != nil {
		return nil, err
	}

	return GetPlayerProfileByID(targetPlayerID)
}

// ListAllPlayers returns all registered accounts for the admin console.
func ListAllPlayers() ([]models.PlayerProfile, error) {
	rows, err := Conn.Query(
		`SELECT id, username, role, is_active, last_login_at, created_at
		 FROM players
		 ORDER BY id ASC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.PlayerProfile, 0)
	for rows.Next() {
		var p models.PlayerProfile
		var lastLogin sql.NullTime
		if err := rows.Scan(&p.PlayerID, &p.Username, &p.Role, &p.IsActive, &lastLogin, &p.CreatedAt); err != nil {
			return nil, err
		}
		if lastLogin.Valid {
			t := lastLogin.Time
			p.LastLoginAt = &t
		}
		out = append(out, p)
	}
	return out, nil
}
