package db

import (
	"bufio"
	"log"
	"os"
	"path/filepath"
	"strings"
)

// LoadDotEnv loads KEY=VALUE pairs from the first existing env file in candidatePaths
// (checking .env, ../.env, ../../.env, and backend/.env so running from repo root,
// backend/, or backend/cmd/server/ all find backend/.env) without overriding variables
// already set in the process environment.
func LoadDotEnv(candidatePaths ...string) {
	if len(candidatePaths) == 0 {
		candidatePaths = []string{".env", "../.env", "../../.env", "backend/.env"}
	}

	for _, path := range candidatePaths {
		f, err := os.Open(path)
		if err != nil {
			continue
		}
		scanner := bufio.NewScanner(f)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			line = strings.TrimPrefix(line, "export ")
			idx := strings.IndexByte(line, '=')
			if idx <= 0 {
				continue
			}
			key := strings.TrimSpace(line[:idx])
			val := strings.TrimSpace(line[idx+1:])
			if len(val) >= 2 && ((val[0] == '"' && val[len(val)-1] == '"') || (val[0] == '\'' && val[len(val)-1] == '\'')) {
				val = val[1 : len(val)-1]
			}
			if key == "" {
				continue
			}
			if _, exists := os.LookupEnv(key); !exists {
				_ = os.Setenv(key, val)
			}
		}
		if err := scanner.Err(); err != nil {
			log.Printf("⚠️ Failed reading environment file %s: %v", path, err)
		}
		_ = f.Close()
		absPath, err := filepath.Abs(path)
		if err != nil {
			absPath = path
		}
		log.Printf("📄 Loaded environment from %s", absPath)
		return
	}
}
