package api

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"

	"space-pirates-arena-server/internal/auth"
	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"

	"golang.org/x/crypto/bcrypt"
)

func enableCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
	w.Header().Set("Access-Control-Max-Age", "86400")
}

func requireAuthClaims(w http.ResponseWriter, r *http.Request) (*auth.Claims, bool) {
	claims, err := auth.VerifyToken(auth.ExtractToken(r))
	if err != nil {
		http.Error(w, "Unauthorized: valid session token required", http.StatusUnauthorized)
		return nil, false
	}
	return claims, true
}

func requireHouseAdmin(w http.ResponseWriter, r *http.Request) (*auth.Claims, bool) {
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return nil, false
	}
	if err := db.VerifyHouseAdmin(claims.PlayerID); err != nil {
		http.Error(w, "Unauthorized: house_admin required", http.StatusForbidden)
		return nil, false
	}
	return claims, true
}

// RegisterHandler lets players self-register (starts with role='player').
func RegisterHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Invalid request method", http.StatusMethodNotAllowed)
		return
	}

	var req models.RegisterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	req.Username = strings.TrimSpace(req.Username)
	if len(req.Username) < 3 || len(req.Password) < 4 {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(models.AuthResponse{
			Success: false,
			Message: "Username must be at least 3 characters and password at least 4 characters.",
		})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		http.Error(w, "Failed to hash password", http.StatusInternalServerError)
		return
	}

	playerID, err := db.CreatePlayer(req.Username, string(hash))
	w.Header().Set("Content-Type", "application/json")
	if err != nil {
		json.NewEncoder(w).Encode(models.AuthResponse{
			Success: false,
			Message: "Username is already taken.",
		})
		return
	}

	token, err := auth.SignToken(playerID, req.Username, "player")
	if err != nil {
		http.Error(w, "Failed to issue session token", http.StatusInternalServerError)
		return
	}

	json.NewEncoder(w).Encode(models.AuthResponse{
		Success:  true,
		PlayerID: playerID,
		Username: req.Username,
		Role:     "player",
		Token:    token,
	})
}

// LoginHandler verifies bcrypt (or auto-upgrades legacy plaintext passwords on login)
// and issues an HMAC-signed Bearer session token.
func LoginHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Invalid request method", http.StatusMethodNotAllowed)
		return
	}

	var req models.LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	var id int
	var storedHash, role string
	var isActive bool
	err := db.Conn.QueryRow(
		`SELECT id, password_hash, role, is_active FROM players WHERE username = $1`,
		req.Username,
	).Scan(&id, &storedHash, &role, &isActive)

	w.Header().Set("Content-Type", "application/json")
	if err == sql.ErrNoRows || !isActive {
		json.NewEncoder(w).Encode(models.AuthResponse{Success: false, Message: "Invalid credentials"})
		return
	} else if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	valid := false
	if strings.HasPrefix(storedHash, "$2a$") || strings.HasPrefix(storedHash, "$2b$") {
		valid = bcrypt.CompareHashAndPassword([]byte(storedHash), []byte(req.Password)) == nil
	} else if storedHash == req.Password {
		valid = true
		if upgraded, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost); err == nil {
			_, _ = db.Conn.Exec(`UPDATE players SET password_hash = $1 WHERE id = $2`, string(upgraded), id)
		}
	}

	if !valid {
		json.NewEncoder(w).Encode(models.AuthResponse{Success: false, Message: "Invalid credentials"})
		return
	}

	_, _ = db.Conn.Exec(`UPDATE players SET last_login_at = NOW() WHERE id = $1`, id)

	token, err := auth.SignToken(id, req.Username, role)
	if err != nil {
		http.Error(w, "Failed to issue session token", http.StatusInternalServerError)
		return
	}

	json.NewEncoder(w).Encode(models.AuthResponse{
		Success:  true,
		PlayerID: id,
		Username: req.Username,
		Role:     role,
		Token:    token,
	})
}

// GetMeHandler serves GET /api/me and verifies the Bearer token against PostgreSQL,
// returning the authoritative player profile & role.
func GetMeHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	profile, err := db.GetPlayerProfileByID(claims.PlayerID)
	if err != nil || !profile.IsActive {
		http.Error(w, "Unauthorized: account not active", http.StatusUnauthorized)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(profile)
}

// AdminListPlayersHandler serves GET /api/admin/players for the house_admin panel.
func AdminListPlayersHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	players, err := db.ListAllPlayers()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(players)
}
