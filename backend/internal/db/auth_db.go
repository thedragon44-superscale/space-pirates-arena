package db

import (
	"database/sql"
	"errors"

	"space-pirates-arena-server/internal/models"
)

var (
	ErrUnauthorizedAdmin = errors.New("unauthorized: house_admin privileges required")
	ErrPlayerNotFound    = errors.New("player not found")
)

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

// VerifyHouseAdmin verifies that the given playerID exists, is active, and has role = 'house_admin'.
func VerifyHouseAdmin(playerID int) error {
	var role string
	var active bool
	err := Conn.QueryRow(`SELECT role, is_active FROM players WHERE id = $1`, playerID).Scan(&role, &active)
	if err != nil || !active || role != "house_admin" {
		return ErrUnauthorizedAdmin
	}
	return nil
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
