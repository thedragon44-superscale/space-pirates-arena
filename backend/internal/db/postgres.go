package db

import (
	"database/sql"
	"fmt"
	"log"
	"net"
	"net/url"
	"os"
	"strings"
	"time"
	"unicode/utf8"

	_ "github.com/lib/pq"
)

var (
	Conn *sql.DB
)

// truncateUTF8 truncates s to at most maxBytes UTF-8 bytes without ever splitting a multi-byte rune.
func truncateUTF8(s string, maxBytes int) string {
	if maxBytes <= 0 {
		return ""
	}
	if len(s) <= maxBytes {
		return s
	}
	used := 0
	for i, r := range s {
		rl := utf8.RuneLen(r)
		if rl < 0 {
			rl = 1
		}
		if used+rl > maxBytes {
			return s[:i]
		}
		used += rl
	}
	return s
}

// buildDraftSlug constructs a draft slug clamped cleanly to <= maxBytes (UTF-8 rune-safe)
// while preserving the unique __d<authorID>_<suffixNum> tail intact.
func buildDraftSlug(baseSlug string, authorID int, suffixNum int64, maxBytes int) string {
	suffix := fmt.Sprintf("__d%d_%d", authorID, suffixNum)
	maxPrefixBytes := maxBytes - len(suffix)
	if maxPrefixBytes <= 0 {
		return truncateUTF8(suffix, maxBytes)
	}
	prefix := truncateUTF8(strings.TrimSpace(baseSlug), maxPrefixBytes)
	return prefix + suffix
}

// buildPostgresDSN constructs a properly escaped postgres:// URL DSN so passwords containing
// spaces, quotes, backslashes, '@', '#', or other special characters never break lib/pq parsing.
func buildPostgresDSN(host, port, user, password, dbName, sslMode string) string {
	u := &url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(user, password),
		Host:   net.JoinHostPort(host, port),
		Path:   "/" + dbName,
	}
	if sslMode != "" {
		q := url.Values{}
		q.Set("sslmode", sslMode)
		u.RawQuery = q.Encode()
	}
	return u.String()
}

func resolveDatabaseDSN() string {
	if dsn := strings.TrimSpace(os.Getenv("DATABASE_URL")); dsn != "" {
		return dsn
	}

	host := strings.TrimSpace(os.Getenv("PGHOST"))
	if host == "" {
		host = "127.0.0.1"
	}
	port := strings.TrimSpace(os.Getenv("PGPORT"))
	if port == "" {
		port = "5432"
	}
	user := strings.TrimSpace(os.Getenv("PGUSER"))
	if user == "" {
		user = "gameadmin"
	}
	password := os.Getenv("PGPASSWORD")
	dbName := strings.TrimSpace(os.Getenv("PGDATABASE"))
	if dbName == "" {
		dbName = "space_pirates_arena"
	}
	sslMode := strings.TrimSpace(os.Getenv("PGSSLMODE"))
	if sslMode == "" {
		sslMode = "disable"
	}

	if password == "" {
		log.Fatal("❌ PostgreSQL credentials not configured. Set DATABASE_URL (or PGPASSWORD) in backend/.env — see backend/.env.example")
	}

	return buildPostgresDSN(host, port, user, password, dbName, sslMode)
}

func InitDB() {
	connStr := resolveDatabaseDSN()
	var err error
	Conn, err = sql.Open("postgres", connStr)
	if err != nil {
		log.Fatal("❌ Failed to open DB:", err)
	}
	Conn.SetMaxOpenConns(25)
	Conn.SetMaxIdleConns(10)
	Conn.SetConnMaxLifetime(5 * time.Minute)

	if err = Conn.Ping(); err != nil {
		log.Fatal("❌ Failed to connect to PostgreSQL:", err)
	}
	log.Printf("🗄️ PostgreSQL connected.")
}
