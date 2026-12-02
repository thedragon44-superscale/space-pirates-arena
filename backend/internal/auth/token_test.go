package auth

import (
	"strings"
	"testing"
)

func TestSignAndVerifyToken(t *testing.T) {
	InitSecret()

	tok, err := SignToken(42, "captain", "house_admin")
	if err != nil {
		t.Fatalf("SignToken failed: %v", err)
	}

	claims, err := VerifyToken(tok)
	if err != nil {
		t.Fatalf("VerifyToken failed: %v", err)
	}
	if claims.PlayerID != 42 || claims.Username != "captain" || claims.Role != "house_admin" {
		t.Fatalf("unexpected claims: %+v", claims)
	}

	// Tampered payload must fail HMAC check
	parts := strings.Split(tok, ".")
	tampered := parts[0] + "A." + parts[1]
	if _, err := VerifyToken(tampered); err == nil {
		t.Fatalf("expected tampered token to be rejected")
	}
}
