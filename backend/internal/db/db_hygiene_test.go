package db

import (
	"net/url"
	"testing"
	"unicode/utf8"
)

func TestTruncateUTF8AndDSNEscaping(t *testing.T) {
	t.Run("truncateUTF8 handles ASCII and multi-byte runes safely", func(t *testing.T) {
		cases := []struct {
			name     string
			in       string
			maxBytes int
			want     string
		}{
			{name: "zero budget", in: "hello", maxBytes: 0, want: ""},
			{name: "fits exactly", in: "corsair", maxBytes: 7, want: "corsair"},
			{name: "ascii truncation", in: "space_pirates_arena", maxBytes: 5, want: "space"},
			{name: "3-byte CJK boundary does not split rune", in: "星艦αβ", maxBytes: 5, want: "星"},
			{name: "4-byte emoji boundary does not split rune", in: "a🚀b", maxBytes: 4, want: "a"},
			{name: "4-byte emoji fits at 5 bytes", in: "a🚀b", maxBytes: 5, want: "a🚀"},
		}
		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				got := truncateUTF8(tc.in, tc.maxBytes)
				if !utf8.ValidString(got) {
					t.Fatalf("truncateUTF8(%q, %d) produced invalid UTF-8: %q", tc.in, tc.maxBytes, got)
				}
				if len(got) > tc.maxBytes {
					t.Fatalf("truncateUTF8(%q, %d) len=%d exceeds %d", tc.in, tc.maxBytes, len(got), tc.maxBytes)
				}
				if got != tc.want {
					t.Fatalf("truncateUTF8(%q, %d) = %q, want %q", tc.in, tc.maxBytes, got, tc.want)
				}
			})
		}
	})

	t.Run("buildPostgresDSN safely escapes special password characters", func(t *testing.T) {
		rawPassword := `p@ss w'rd\with#chars?%&=123`
		dsn := buildPostgresDSN("127.0.0.1", "5432", "gameadmin", rawPassword, "space_pirates_arena", "disable")

		parsed, err := url.Parse(dsn)
		if err != nil {
			t.Fatalf("url.Parse(%q) failed: %v", dsn, err)
		}
		if parsed.Scheme != "postgres" {
			t.Fatalf("got scheme %q, want postgres", parsed.Scheme)
		}
		if parsed.Host != "127.0.0.1:5432" {
			t.Fatalf("got host %q, want 127.0.0.1:5432", parsed.Host)
		}
		if parsed.Path != "/space_pirates_arena" {
			t.Fatalf("got path %q, want /space_pirates_arena", parsed.Path)
		}
		if gotSSL := parsed.Query().Get("sslmode"); gotSSL != "disable" {
			t.Fatalf("got sslmode %q, want disable", gotSSL)
		}
		if parsed.User == nil {
			t.Fatalf("parsed URL missing userinfo")
		}
		if gotUser := parsed.User.Username(); gotUser != "gameadmin" {
			t.Fatalf("got user %q, want gameadmin", gotUser)
		}
		gotPass, hasPass := parsed.User.Password()
		if !hasPass || gotPass != rawPassword {
			t.Fatalf("round-tripped password = (%q, %v), want (%q, true)", gotPass, hasPass, rawPassword)
		}
	})
}
