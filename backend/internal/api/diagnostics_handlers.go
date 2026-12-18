package api

import (
	"encoding/json"
	"net/http"
	"time"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/diagnostics"
)

// DiagnosticsPingHandler provides a zero-DB, minimal-payload endpoint for pure RTT & jitter probing.
func DiagnosticsPingHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Invalid request method", http.StatusMethodNotAllowed)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":           true,
		"serverTimeMs": time.Now().UnixMilli(),
	})
}

// AdminDiagnosticsTelemetryHandler returns live Pi 5 host, Go runtime, PostgreSQL pool,
// Arena room tick/broadcast stats, and HTTP route latency snapshots (dev_tester, house_admin, super_admin).
func AdminDiagnosticsTelemetryHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Invalid request method", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireDevTesterOrAdmin(w, r); !ok {
		return
	}

	snap := diagnostics.BuildTelemetrySnapshot(db.Conn)
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(snap)
}
