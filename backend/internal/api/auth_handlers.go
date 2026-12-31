package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"strings"

	"space-pirates-arena-server/internal/auth"
	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/spacePiratesArena"
	"space-pirates-arena-server/internal/models"

	"golang.org/x/crypto/bcrypt"
)

func resolveAllowedOrigin(reqOrigin string) (origin string, vary bool) {
	raw := strings.TrimSpace(os.Getenv("CORS_ALLOW_ORIGINS"))
	if raw == "" || raw == "*" {
		return "*", false
	}
	parts := strings.Split(raw, ",")
	var allowed []string
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "*" {
			return "*", false
		}
		if p != "" {
			allowed = append(allowed, p)
		}
	}
	if len(allowed) == 0 {
		return "*", false
	}
	reqOrigin = strings.TrimSpace(reqOrigin)
	if reqOrigin != "" {
		for _, a := range allowed {
			if strings.EqualFold(a, reqOrigin) {
				return reqOrigin, true
			}
		}
		return "", true
	}
	if len(allowed) == 1 {
		return allowed[0], true
	}
	return "", true
}

func enableCORS(w http.ResponseWriter) {
	enableCORSForRequest(w, nil)
}

func enableCORSForRequest(w http.ResponseWriter, r *http.Request) {
	reqOrigin := ""
	if r != nil {
		reqOrigin = r.Header.Get("Origin")
	}
	origin, vary := resolveAllowedOrigin(reqOrigin)
	if origin != "" {
		w.Header().Set("Access-Control-Allow-Origin", origin)
	}
	if vary {
		w.Header().Add("Vary", "Origin")
	}
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, If-None-Match")
	w.Header().Set("Access-Control-Expose-Headers", "ETag")
	w.Header().Set("Access-Control-Max-Age", "86400")
}

func optionalAuthClaims(r *http.Request) *auth.Claims {
	token := auth.ExtractToken(r)
	if token == "" {
		return nil
	}
	claims, err := auth.VerifyToken(token)
	if err != nil {
		return nil
	}
	if db.Conn != nil {
		role, err := db.VerifyActiveSession(claims.PlayerID, claims.TokenVersion)
		if err != nil {
			return nil
		}
		claims.Role = role
	}
	return claims
}

func requireAuthClaims(w http.ResponseWriter, r *http.Request) (*auth.Claims, bool) {
	claims, err := auth.VerifyToken(auth.ExtractToken(r))
	if err != nil {
		http.Error(w, "Unauthorized: valid session token required", http.StatusUnauthorized)
		return nil, false
	}
	if db.Conn != nil {
		role, err := db.VerifyActiveSession(claims.PlayerID, claims.TokenVersion)
		if err != nil {
			http.Error(w, "Unauthorized: session inactive or revoked", http.StatusUnauthorized)
			return nil, false
		}
		// Always hydrate live PostgreSQL role so role promotions/demotions take effect immediately
		claims.Role = role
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

func requireSuperAdmin(w http.ResponseWriter, r *http.Request) (*auth.Claims, bool) {
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return nil, false
	}
	if err := db.VerifySuperAdmin(claims.PlayerID); err != nil {
		http.Error(w, "Unauthorized: super_admin required", http.StatusForbidden)
		return nil, false
	}
	return claims, true
}

func requireDevTesterOrAdmin(w http.ResponseWriter, r *http.Request) (*auth.Claims, bool) {
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return nil, false
	}
	if err := db.VerifyDevTesterOrAdmin(claims.PlayerID); err != nil {
		http.Error(w, "Unauthorized: dev_tester or admin role required", http.StatusForbidden)
		return nil, false
	}
	return claims, true
}

// requireContentAuthor allows dev_tester, house_admin, and super_admin accounts to access content/sim authoring lanes.
func requireContentAuthor(w http.ResponseWriter, r *http.Request) (*auth.Claims, bool) {
	return requireDevTesterOrAdmin(w, r)
}

// requireAdmin strictly allows house_admin and super_admin accounts (publish, deactivate, accounts, storefront, live map pool).
func requireAdmin(w http.ResponseWriter, r *http.Request) (*auth.Claims, bool) {
	return requireHouseAdmin(w, r)
}

// AdminListDevAuthorsHandler serves GET /api/admin/dev-authors for <LaneScopeBar /> and Practice Sandbox selectors.
func AdminListDevAuthorsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireContentAuthor(w, r); !ok {
		return
	}
	authors, err := db.ListContentAuthors()
	if err != nil {
		http.Error(w, "Failed to load dev authors: "+err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"authors": authors})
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

	var id, tokenVersion int
	var storedHash, role string
	var isActive bool
	err := db.Conn.QueryRow(
		`SELECT id, password_hash, role, is_active, COALESCE(token_version, 1) FROM players WHERE username = $1`,
		req.Username,
	).Scan(&id, &storedHash, &role, &isActive, &tokenVersion)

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
		// Direct PostgreSQL plaintext password recovery path — auto-upgrades to bcrypt on login
		valid = true
		if upgraded, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost); err == nil {
			_, _ = db.Conn.Exec(`UPDATE players SET password_hash = $1, password_updated_at = NOW() WHERE id = $2`, string(upgraded), id)
		}
	}

	if !valid {
		json.NewEncoder(w).Encode(models.AuthResponse{Success: false, Message: "Invalid credentials"})
		return
	}

	_, _ = db.Conn.Exec(`UPDATE players SET last_login_at = NOW() WHERE id = $1`, id)

	token, err := auth.SignTokenWithVersion(id, req.Username, role, tokenVersion)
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

	writeJSON(w, profile)
}

// AdminListPlayersHandler serves GET /api/admin/players for the super_admin Accounts Dashboard.
// Enriches each PostgreSQL player row with live in-memory WebSocket room presence.
func AdminListPlayersHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if _, ok := requireSuperAdmin(w, r); !ok {
		return
	}

	players, err := db.ListAllPlayers()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	presence := spacePiratesArena.SnapshotOnlinePlayers()
	for i := range players {
		if p, ok := presence[players[i].PlayerID]; ok {
			players[i].Online = true
			players[i].CurrentRoomID = p.RoomID
			players[i].CurrentPhase = p.Phase
		}
	}

	writeJSON(w, players)
}

// AdminUpdatePlayerHandler serves POST /api/admin/players/update (super_admin only).
// Allows super_admin to update username, role (player/dev_tester/house_admin), active status, naval rank, and admin notes.
func AdminUpdatePlayerHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := requireSuperAdmin(w, r)
	if !ok {
		return
	}

	var req models.AdminUpdatePlayerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}
	if req.PlayerID <= 0 ||
		(req.Username == nil && req.Role == nil && req.IsActive == nil && req.RankID == nil && req.AdminNotes == nil) {
		http.Error(w, "playerId and at least one field to update are required", http.StatusBadRequest)
		return
	}

	updated, err := db.AdminUpdatePlayer(claims.PlayerID, req)
	if err != nil {
		switch {
		case errors.Is(err, db.ErrPlayerNotFound):
			http.Error(w, err.Error(), http.StatusNotFound)
		case errors.Is(err, db.ErrUsernameTaken):
			http.Error(w, err.Error(), http.StatusConflict)
		case errors.Is(err, db.ErrInvalidUsername), errors.Is(err, db.ErrInvalidRole), errors.Is(err, db.ErrInvalidRank):
			http.Error(w, err.Error(), http.StatusBadRequest)
		case errors.Is(err, db.ErrProtectedSuperAdmin):
			http.Error(w, err.Error(), http.StatusForbidden)
		default:
			http.Error(w, err.Error(), http.StatusInternalServerError)
		}
		return
	}

	presence := spacePiratesArena.SnapshotOnlinePlayers()
	if p, ok := presence[updated.PlayerID]; ok {
		updated.Online = true
		updated.CurrentRoomID = p.RoomID
		updated.CurrentPhase = p.Phase
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"player":  updated,
	})
}

func resolvePasswordForAdminOp(manual string, generate bool, override *models.PasswordSchema) (plaintext string, wasGenerated bool, err error) {
	if generate {
		var schema models.PasswordSchema
		if override != nil {
			schema = *override
		} else {
			schema, err = db.GetAdminPasswordSchema()
			if err != nil {
				return "", false, err
			}
		}
		pw, gErr := auth.GeneratePasswordFromSchema(schema)
		if gErr != nil {
			return "", false, gErr
		}
		return pw, true, nil
	}
	if len(manual) < 4 {
		return "", false, errors.New("password must be at least 4 characters (or enable generatePassword)")
	}
	return manual, false, nil
}

// AdminCreatePlayerHandler serves POST /api/admin/players/create (super_admin only).
// Mints a new player account with manual or schema-generated password, role, active flag, naval rank, and notes.
func AdminCreatePlayerHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if _, ok := requireSuperAdmin(w, r); !ok {
		return
	}

	var req models.AdminCreatePlayerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	plaintext, generated, err := resolvePasswordForAdminOp(req.Password, req.GeneratePassword, req.SchemaOverride)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(plaintext), bcrypt.DefaultCost)
	if err != nil {
		http.Error(w, "Failed to hash password", http.StatusInternalServerError)
		return
	}

	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}

	created, err := db.AdminCreatePlayer(req.Username, string(hash), req.Role, isActive, req.RankID, req.AdminNotes)
	if err != nil {
		switch {
		case errors.Is(err, db.ErrUsernameTaken):
			http.Error(w, err.Error(), http.StatusConflict)
		case errors.Is(err, db.ErrInvalidUsername), errors.Is(err, db.ErrInvalidRole), errors.Is(err, db.ErrInvalidRank):
			http.Error(w, err.Error(), http.StatusBadRequest)
		default:
			http.Error(w, err.Error(), http.StatusInternalServerError)
		}
		return
	}

	resp := map[string]interface{}{
		"success": true,
		"player":  created,
	}
	if generated {
		resp["generatedPassword"] = plaintext
	}
	writeJSON(w, resp)
}

// AdminRotatePasswordHandler serves POST /api/admin/players/password (super_admin only).
// Sets or cryptographically rotates any user's password via the PostgreSQL password schema and
// bumps token_version to invalidate all prior sessions.
func AdminRotatePasswordHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := requireSuperAdmin(w, r)
	if !ok {
		return
	}

	var req models.AdminRotatePasswordRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}
	if req.PlayerID <= 0 {
		http.Error(w, "playerId is required", http.StatusBadRequest)
		return
	}

	plaintext, generated, err := resolvePasswordForAdminOp(req.Password, req.GeneratePassword, req.SchemaOverride)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(plaintext), bcrypt.DefaultCost)
	if err != nil {
		http.Error(w, "Failed to hash password", http.StatusInternalServerError)
		return
	}

	updated, newTokenVer, err := db.AdminRotatePlayerPassword(claims.PlayerID, req.PlayerID, string(hash))
	if err != nil {
		switch {
		case errors.Is(err, db.ErrPlayerNotFound):
			http.Error(w, err.Error(), http.StatusNotFound)
		case errors.Is(err, db.ErrProtectedSuperAdmin):
			http.Error(w, err.Error(), http.StatusForbidden)
		default:
			http.Error(w, err.Error(), http.StatusInternalServerError)
		}
		return
	}

	presence := spacePiratesArena.SnapshotOnlinePlayers()
	if p, ok := presence[updated.PlayerID]; ok {
		updated.Online = true
		updated.CurrentRoomID = p.RoomID
		updated.CurrentPhase = p.Phase
	}

	resp := map[string]interface{}{
		"success": true,
		"player":  updated,
	}
	if generated {
		resp["generatedPassword"] = plaintext
	}
	// If super_admin rotated their own password, return a fresh Bearer token bound to newTokenVer
	if claims.PlayerID == updated.PlayerID {
		if refreshed, tErr := auth.SignTokenWithVersion(updated.PlayerID, updated.Username, updated.Role, newTokenVer); tErr == nil {
			resp["refreshedToken"] = refreshed
		}
	}

	writeJSON(w, resp)
}

// AdminPasswordSchemaHandler serves GET / POST /api/admin/password-schema (super_admin only).
// Reads or updates the PostgreSQL-persisted password generator schema and returns a live crypto/rand preview.
func AdminPasswordSchemaHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}

	if _, ok := requireSuperAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case "GET":
		schema, err := db.GetAdminPasswordSchema()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		schema = auth.NormalizePasswordSchema(schema)
		sample, _ := auth.GeneratePasswordFromSchema(schema)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"schema": schema,
			"sample": sample,
		})

	case "POST":
		var req models.PasswordSchema
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		normalized := auth.NormalizePasswordSchema(req)
		sample, err := auth.GeneratePasswordFromSchema(normalized)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		saved, err := db.SaveAdminPasswordSchema(normalized)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"schema":  saved,
			"sample":  sample,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}
