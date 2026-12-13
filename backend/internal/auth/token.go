package auth

import (
	"crypto/hmac"
	crand "crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const defaultTokenTTL = 7 * 24 * time.Hour

var (
	ErrMissingToken = errors.New("missing authentication token")
	ErrInvalidToken = errors.New("invalid authentication token")
	ErrExpiredToken = errors.New("authentication token expired")

	secretMu  sync.RWMutex
	secretKey []byte
)

// Claims is the signed payload embedded in every Fleet's Mercy session token.
type Claims struct {
	PlayerID     int    `json:"pid"`
	Username     string `json:"usr"`
	Role         string `json:"role"`
	TokenVersion int    `json:"ver,omitempty"`
	Exp          int64  `json:"exp"`
}

// InitSecret initializes the HMAC-SHA256 signing key from AUTH_SECRET (or an ephemeral CSPRNG key).
func InitSecret() {
	secretMu.Lock()
	defer secretMu.Unlock()

	if envVal := strings.TrimSpace(os.Getenv("AUTH_SECRET")); envVal != "" {
		secretKey = []byte(envVal)
		return
	}

	buf := make([]byte, 32)
	if _, err := crand.Read(buf); err != nil {
		// Deterministic fallback only if OS CSPRNG fails
		sum := sha256.Sum256([]byte(time.Now().String()))
		secretKey = sum[:]
	} else {
		secretKey = buf
	}
	log.Println("⚠️ AUTH_SECRET not set in .env; using ephemeral session secret (set AUTH_SECRET in .env to persist logins across restarts)")
}

func getSecret() []byte {
	secretMu.RLock()
	k := secretKey
	secretMu.RUnlock()
	if len(k) > 0 {
		return k
	}
	InitSecret()
	secretMu.RLock()
	k = secretKey
	secretMu.RUnlock()
	return k
}

// SignToken creates a compact HMAC-SHA256 signed session token (tokenVersion=1).
func SignToken(playerID int, username, role string) (string, error) {
	return SignTokenWithVersion(playerID, username, role, 1)
}

// SignTokenWithVersion creates an HMAC-SHA256 signed session token bound to the player's PostgreSQL token_version.
func SignTokenWithVersion(playerID int, username, role string, tokenVersion int) (string, error) {
	if playerID <= 0 {
		return "", ErrInvalidToken
	}
	if tokenVersion < 1 {
		tokenVersion = 1
	}
	claims := Claims{
		PlayerID:     playerID,
		Username:     username,
		Role:         role,
		TokenVersion: tokenVersion,
		Exp:          time.Now().Add(defaultTokenTTL).Unix(),
	}
	payloadBytes, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	payloadB64 := base64.RawURLEncoding.EncodeToString(payloadBytes)

	mac := hmac.New(sha256.New, getSecret())
	mac.Write([]byte(payloadB64))
	sigB64 := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return payloadB64 + "." + sigB64, nil
}

// VerifyToken validates the HMAC-SHA256 signature and expiration of a session token.
func VerifyToken(token string) (*Claims, error) {
	token = strings.TrimSpace(token)
	if token == "" {
		return nil, ErrMissingToken
	}

	parts := strings.Split(token, ".")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return nil, ErrInvalidToken
	}

	payloadB64, sigB64 := parts[0], parts[1]
	sigBytes, err := base64.RawURLEncoding.DecodeString(sigB64)
	if err != nil {
		return nil, ErrInvalidToken
	}

	mac := hmac.New(sha256.New, getSecret())
	mac.Write([]byte(payloadB64))
	expectedSig := mac.Sum(nil)
	if !hmac.Equal(sigBytes, expectedSig) {
		return nil, ErrInvalidToken
	}

	payloadBytes, err := base64.RawURLEncoding.DecodeString(payloadB64)
	if err != nil {
		return nil, ErrInvalidToken
	}

	var claims Claims
	if err := json.Unmarshal(payloadBytes, &claims); err != nil {
		return nil, ErrInvalidToken
	}
	if claims.PlayerID <= 0 {
		return nil, ErrInvalidToken
	}
	if claims.Exp > 0 && time.Now().Unix() > claims.Exp {
		return nil, ErrExpiredToken
	}
	return &claims, nil
}

// ExtractToken retrieves a session token from "Authorization: Bearer <token>" or "?token=<token>".
func ExtractToken(r *http.Request) string {
	if r == nil {
		return ""
	}
	authHdr := strings.TrimSpace(r.Header.Get("Authorization"))
	if len(authHdr) > 7 && strings.EqualFold(authHdr[:7], "Bearer ") {
		return strings.TrimSpace(authHdr[7:])
	}
	return strings.TrimSpace(r.URL.Query().Get("token"))
}
