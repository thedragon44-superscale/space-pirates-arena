package auth

import (
	"strings"
	"testing"

	"space-pirates-arena-server/internal/models"
)

func TestGeneratePasswordFromSchemaStandardAndGrouping(t *testing.T) {
	schema := models.DefaultPasswordSchema()
	schema.Prefix = "SPA-"
	schema.Length = 16
	schema.GroupSize = 4
	schema.GroupSeparator = "-"
	schema.ExcludeAmbiguous = true

	pw, err := GeneratePasswordFromSchema(schema)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !strings.HasPrefix(pw, "SPA-") {
		t.Fatalf("expected SPA- prefix, got %q", pw)
	}
	body := strings.TrimPrefix(pw, "SPA-")
	parts := strings.Split(body, "-")
	// Note: '-' is in default symbols, so check raw length (16 chars + 3 group separators = 19)
	if len(body) != 19 {
		t.Fatalf("expected 19-char grouped body (16 + 3 separators), got %d (%q)", len(body), body)
	}
	_ = parts
	for _, amb := range []string{"O", "0", "I", "l", "1"} {
		if strings.Contains(body, amb) {
			t.Fatalf("expected ambiguous char %q excluded, got %q", amb, body)
		}
	}
}

func TestGeneratePasswordFromSchemaCustomPattern(t *testing.T) {
	schema := models.DefaultPasswordSchema()
	schema.Prefix = "FM-"
	schema.Symbols = "@#!"
	schema.CustomPattern = "UUU-dddd-SS"

	pw, err := GeneratePasswordFromSchema(schema)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !strings.HasPrefix(pw, "FM-") || len(pw) != len("FM-UUU-dddd-SS") {
		t.Fatalf("unexpected custom pattern output: %q", pw)
	}
	if pw[6] != '-' || pw[11] != '-' {
		t.Fatalf("expected literal dashes preserved in %q", pw)
	}
	if !strings.ContainsAny(pw[12:], "@#!") {
		t.Fatalf("expected symbols from schema set in %q", pw)
	}
}

func TestGeneratePasswordFromSchemaRejectsWeakCustomPattern(t *testing.T) {
	schema := models.DefaultPasswordSchema()
	schema.CustomPattern = "static-UU"
	if _, err := GeneratePasswordFromSchema(schema); err == nil {
		t.Fatal("expected error when custom pattern has fewer than 4 random tokens")
	}
}
