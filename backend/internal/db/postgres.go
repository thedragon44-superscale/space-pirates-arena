package db

import (
	"database/sql"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	_ "github.com/lib/pq"
)

var (
	Conn *sql.DB
)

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

	return fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=%s",
		host, port, user, password, dbName, sslMode,
	)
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
