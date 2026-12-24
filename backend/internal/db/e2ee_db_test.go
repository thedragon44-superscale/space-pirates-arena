package db

import (
	"encoding/base64"
	"strings"
	"testing"
)

func TestCanonicalParticipantPair(t *testing.T) {
	a, b, err := CanonicalParticipantPair(9, 3)
	if err != nil || a != 3 || b != 9 {
		t.Fatalf("expected (3, 9), got (%d, %d, %v)", a, b, err)
	}
	if _, _, err := CanonicalParticipantPair(5, 5); err == nil {
		t.Fatal("expected self-DM to be rejected")
	}
	if _, _, err := CanonicalParticipantPair(0, 5); err == nil {
		t.Fatal("expected non-positive ID to be rejected")
	}
}

func TestValidatePublicKeyJWK(t *testing.T) {
	validPub := `{"kty":"EC","crv":"P-256","x":"f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU","y":"x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0"}`
	if _, err := ValidatePublicKeyJWK(validPub); err != nil {
		t.Fatalf("expected valid P-256 public JWK to pass, got %v", err)
	}

	// Must strictly reject any JWK containing private key scalar 'd'
	leakedPriv := `{"kty":"EC","crv":"P-256","x":"abc","y":"def","d":"SECRET_PRIVATE_KEY"}`
	if _, err := ValidatePublicKeyJWK(leakedPriv); err == nil {
		t.Fatal("expected JWK containing private scalar 'd' to be rejected")
	}

	// Must reject wrong curve
	wrongCurve := `{"kty":"EC","crv":"P-384","x":"abc","y":"def"}`
	if _, err := ValidatePublicKeyJWK(wrongCurve); err == nil {
		t.Fatal("expected unsupported curve to be rejected")
	}
}

func TestValidateEncryptedEnvelope(t *testing.T) {
	validIV := base64.StdEncoding.EncodeToString(make([]byte, 12))
	validCT := base64.StdEncoding.EncodeToString(make([]byte, 32))

	if err := ValidateEncryptedEnvelope(validCT, validIV, "11111111-2222-3333-4444-555555555555", 1, 1); err != nil {
		t.Fatalf("expected valid envelope to pass, got %v", err)
	}

	// Wrong IV length (16 bytes instead of 12)
	badIV := base64.StdEncoding.EncodeToString(make([]byte, 16))
	if err := ValidateEncryptedEnvelope(validCT, badIV, "11111111-2222-3333-4444-555555555555", 1, 1); err == nil {
		t.Fatal("expected 16-byte IV to be rejected")
	}

	// Oversized ciphertext (>16KB)
	hugeCT := strings.Repeat("A", MaxE2EECiphertextB64Len+4)
	if err := ValidateEncryptedEnvelope(hugeCT, validIV, "11111111-2222-3333-4444-555555555555", 1, 1); err == nil {
		t.Fatal("expected oversized ciphertext to be rejected")
	}

	// Plaintext string pretending to be ciphertext (invalid base64 or too short)
	if err := ValidateEncryptedEnvelope("hello secret!!", validIV, "11111111-2222-3333-4444-555555555555", 1, 1); err == nil {
		t.Fatal("expected non-base64 plaintext to be rejected")
	}
}
