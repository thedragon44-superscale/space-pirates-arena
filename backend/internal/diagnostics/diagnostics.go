package diagnostics

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"net/http"
	"os"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	recentHTTPBufferSize = 64
	routeSampleWindow    = 32
)

var (
	startedAt = time.Now()

	httpMu       sync.Mutex
	recentHTTP   = make([]HTTPSample, 0, recentHTTPBufferSize)
	routeStats   = make(map[string]*routeAccumulator)
	totalHTTPReq uint64
	totalHTTPErr uint64

	roomProviderMu sync.RWMutex
	roomProvider   func() []RoomMetricsSnapshot
)

// HTTPSample captures one recently served HTTP request for diagnostics.
type HTTPSample struct {
	TimestampMs int64   `json:"timestampMs"`
	Method      string  `json:"method"`
	Path        string  `json:"path"`
	Status      int     `json:"status"`
	DurationMs  float64 `json:"durationMs"`
	Bytes       int     `json:"bytes"`
}

// RouteMetricsSummary aggregates server-side latency & volume per HTTP route.
type RouteMetricsSummary struct {
	Method      string  `json:"method"`
	Path        string  `json:"path"`
	Count       uint64  `json:"count"`
	ErrorCount  uint64  `json:"errorCount"`
	AvgMs       float64 `json:"avgMs"`
	P95Ms       float64 `json:"p95Ms"`
	MaxMs       float64 `json:"maxMs"`
	LastMs      float64 `json:"lastMs"`
	AvgBytes    int     `json:"avgBytes"`
	LastStatus  int     `json:"lastStatus"`
	LastSeenMs  int64   `json:"lastSeenMs"`
}

type routeAccumulator struct {
	method     string
	path       string
	count      uint64
	errorCount uint64
	totalMs    float64
	maxMs      float64
	lastMs     float64
	totalBytes uint64
	lastStatus int
	lastSeenMs int64
	samples    []float64
	sampleIdx  int
}

// HostMetricsSnapshot reflects Raspberry Pi / Linux host hardware & OS vitals.
type HostMetricsSnapshot struct {
	Hostname      string   `json:"hostname"`
	GOOS          string   `json:"goos"`
	GOARCH        string   `json:"goarch"`
	NumCPU        int      `json:"numCpu"`
	CPUTempC      *float64 `json:"cpuTempC"`
	CPUFreqMHz    *float64 `json:"cpuFreqMHz"`
	CPUMaxFreqMHz *float64 `json:"cpuMaxFreqMHz"`
	Load1         *float64 `json:"load1"`
	Load5         *float64 `json:"load5"`
	Load15        *float64 `json:"load15"`
	MemTotalMB    *float64 `json:"memTotalMb"`
	MemUsedMB     *float64 `json:"memUsedMb"`
	MemUsedPct    *float64 `json:"memUsedPct"`
	ProcessRSSMB  *float64 `json:"processRssMb"`
}

// RuntimeMetricsSnapshot reflects live Go runtime & GC health.
type RuntimeMetricsSnapshot struct {
	GoVersion     string  `json:"goVersion"`
	UptimeSec     int64   `json:"uptimeSec"`
	Goroutines    int     `json:"goroutines"`
	HeapAllocMB   float64 `json:"heapAllocMb"`
	HeapInuseMB   float64 `json:"heapInuseMb"`
	HeapSysMB     float64 `json:"heapSysMb"`
	StackInuseMB  float64 `json:"stackInuseMb"`
	NumGC              uint32  `json:"numGc"`
	LastGCPauseMs      float64 `json:"lastGcPauseMs"`
	RecentGCCount      int     `json:"recentGcCount"`
	RecentGCMaxPauseMs float64 `json:"recentGcMaxPauseMs"`
	PauseTotalMs       float64 `json:"pauseTotalMs"`
}

// DBMetricsSnapshot reflects PostgreSQL pool & live ping latency.
type DBMetricsSnapshot struct {
	Connected         bool     `json:"connected"`
	PingMs            *float64 `json:"pingMs"`
	MaxOpen           int      `json:"maxOpen"`
	Open              int      `json:"open"`
	InUse             int      `json:"inUse"`
	Idle              int      `json:"idle"`
	WaitCount         int64    `json:"waitCount"`
	WaitDurationMs    float64  `json:"waitDurationMs"`
	MaxIdleClosed     int64    `json:"maxIdleClosed"`
	MaxLifetimeClosed int64    `json:"maxLifetimeClosed"`
}

// RoomMetricsSnapshot reflects live 60Hz simulation & broadcast health for one ArenaRoom.
type RoomMetricsSnapshot struct {
	RoomID            string  `json:"roomId"`
	MatchMode         string  `json:"matchMode"`
	Phase             string  `json:"phase"`
	Clients           int     `json:"clients"`
	Units             int     `json:"units"`
	Projectiles       int     `json:"projectiles"`
	Tick             uint64  `json:"tick"`
	ConfiguredTickHz int     `json:"configuredTickHz"`
	EffectiveTickHz  float64 `json:"effectiveTickHz"`
	AvgTickMs        float64 `json:"avgTickMs"`
	P95TickMs        float64 `json:"p95TickMs"`
	MaxTickMs        float64 `json:"maxTickMs"`
	AvgSimMs         float64 `json:"avgSimMs"`
	MaxSimMs         float64 `json:"maxSimMs"`
	AvgEncodeMs      float64 `json:"avgEncodeMs"`
	MaxEncodeMs      float64 `json:"maxEncodeMs"`
	TickOverruns     uint64  `json:"tickOverruns"`
	LastPayloadBytes int     `json:"lastPayloadBytes"`
	MaxPayloadBytes  int     `json:"maxPayloadBytes"`
	BroadcastHz      float64 `json:"broadcastHz"`
	DroppedFrames    uint64  `json:"droppedFrames"`
	WSQueueDepth     int     `json:"wsQueueDepth"`
	WSAvgWriteMs     float64 `json:"wsAvgWriteMs"`
	WSMaxWriteMs     float64 `json:"wsMaxWriteMs"`
	WSWriteErrors    uint64  `json:"wsWriteErrors"`
}

// HTTPMetricsSnapshot summarizes recorded HTTP endpoint timing.
type HTTPMetricsSnapshot struct {
	TotalRequests uint64                `json:"totalRequests"`
	TotalErrors   uint64                `json:"totalErrors"`
	Routes        []RouteMetricsSummary `json:"routes"`
	Recent        []HTTPSample          `json:"recent"`
}

// TelemetrySnapshot is the complete payload returned by /api/diagnostics/telemetry.
type TelemetrySnapshot struct {
	ServerTimeMs int64                  `json:"serverTimeMs"`
	Host         HostMetricsSnapshot    `json:"host"`
	Runtime      RuntimeMetricsSnapshot `json:"runtime"`
	Database     DBMetricsSnapshot      `json:"database"`
	Rooms        []RoomMetricsSnapshot  `json:"rooms"`
	HTTP         HTTPMetricsSnapshot    `json:"http"`
}

// RegisterRoomMetricsProvider wires active room telemetry without creating import cycles.
func RegisterRoomMetricsProvider(fn func() []RoomMetricsSnapshot) {
	roomProviderMu.Lock()
	roomProvider = fn
	roomProviderMu.Unlock()
}

type statusRecorder struct {
	http.ResponseWriter
	start       time.Time
	status      int
	bytes       int
	wroteHeader bool
}

func (sr *statusRecorder) stampServerTiming() {
	if sr.wroteHeader {
		return
	}
	durMs := float64(time.Since(sr.start).Microseconds()) / 1000.0
	sr.Header().Set("Server-Timing", fmt.Sprintf("app;dur=%.2f", durMs))
	expose := sr.Header().Get("Access-Control-Expose-Headers")
	if expose == "" {
		sr.Header().Set("Access-Control-Expose-Headers", "Server-Timing")
	} else if !strings.Contains(strings.ToLower(expose), "server-timing") {
		sr.Header().Set("Access-Control-Expose-Headers", expose+", Server-Timing")
	}
}

func (sr *statusRecorder) WriteHeader(code int) {
	if sr.wroteHeader {
		return
	}
	sr.stampServerTiming()
	sr.status = code
	sr.wroteHeader = true
	sr.ResponseWriter.WriteHeader(code)
}

func (sr *statusRecorder) Write(p []byte) (int, error) {
	if !sr.wroteHeader {
		sr.WriteHeader(http.StatusOK)
	}
	n, err := sr.ResponseWriter.Write(p)
	sr.bytes += n
	return n, err
}

func (sr *statusRecorder) Flush() {
	if f, ok := sr.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func (sr *statusRecorder) Unwrap() http.ResponseWriter {
	return sr.ResponseWriter
}

// InstrumentHTTP wraps an http.Handler to emit Server-Timing headers and record route latencies.
// WebSocket upgrades (/ws/*) bypass wrapping completely to preserve http.Hijacker behavior.
func InstrumentHTTP(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/ws/") {
			next.ServeHTTP(w, r)
			return
		}

		rec := &statusRecorder{
			ResponseWriter: w,
			start:          time.Now(),
			status:         http.StatusOK,
		}
		next.ServeHTTP(rec, r)
		if !rec.wroteHeader {
			rec.stampServerTiming()
		}

		durMs := round2(float64(time.Since(rec.start).Microseconds()) / 1000.0)
		// Exclude diagnostic polling endpoints from gameplay HTTP metrics to avoid noise.
		if strings.HasPrefix(r.URL.Path, "/api/diagnostics/") {
			return
		}
		recordHTTPSample(HTTPSample{
			TimestampMs: time.Now().UnixMilli(),
			Method:      r.Method,
			Path:        normalizePath(r.URL.Path),
			Status:      rec.status,
			DurationMs:  durMs,
			Bytes:       rec.bytes,
		})
	})
}

func normalizePath(p string) string {
	switch {
	case strings.HasPrefix(p, "/assets/narrative/"):
		return "/assets/narrative/*"
	case strings.HasPrefix(p, "/api/admin/narrative/assets/"):
		return "/api/admin/narrative/assets/:id"
	default:
		return p
	}
}

func recordHTTPSample(s HTTPSample) {
	httpMu.Lock()
	defer httpMu.Unlock()

	totalHTTPReq++
	if s.Status >= 400 {
		totalHTTPErr++
	}

	if len(recentHTTP) < recentHTTPBufferSize {
		recentHTTP = append(recentHTTP, s)
	} else {
		copy(recentHTTP, recentHTTP[1:])
		recentHTTP[len(recentHTTP)-1] = s
	}

	key := s.Method + " " + s.Path
	acc, ok := routeStats[key]
	if !ok {
		acc = &routeAccumulator{
			method:  s.Method,
			path:    s.Path,
			samples: make([]float64, 0, routeSampleWindow),
		}
		routeStats[key] = acc
	}
	acc.count++
	if s.Status >= 400 {
		acc.errorCount++
	}
	acc.totalMs += s.DurationMs
	if s.DurationMs > acc.maxMs {
		acc.maxMs = s.DurationMs
	}
	acc.lastMs = s.DurationMs
	acc.totalBytes += uint64(s.Bytes)
	acc.lastStatus = s.Status
	acc.lastSeenMs = s.TimestampMs
	if len(acc.samples) < routeSampleWindow {
		acc.samples = append(acc.samples, s.DurationMs)
	} else {
		acc.samples[acc.sampleIdx%routeSampleWindow] = s.DurationMs
		acc.sampleIdx++
	}
}

// BuildTelemetrySnapshot collects host, runtime, database, room, and HTTP metrics on demand.
func BuildTelemetrySnapshot(conn *sql.DB) TelemetrySnapshot {
	roomProviderMu.RLock()
	provider := roomProvider
	roomProviderMu.RUnlock()

	var rooms []RoomMetricsSnapshot
	if provider != nil {
		rooms = provider()
	}
	if rooms == nil {
		rooms = []RoomMetricsSnapshot{}
	}

	return TelemetrySnapshot{
		ServerTimeMs: time.Now().UnixMilli(),
		Host:         readHostSnapshot(),
		Runtime:      readRuntimeSnapshot(),
		Database:     readDBSnapshot(conn),
		Rooms:        rooms,
		HTTP:         readHTTPSnapshot(),
	}
}

func readHostSnapshot() HostMetricsSnapshot {
	hostname, _ := os.Hostname()
	snap := HostMetricsSnapshot{
		Hostname: hostname,
		GOOS:     runtime.GOOS,
		GOARCH:   runtime.GOARCH,
		NumCPU:   runtime.NumCPU(),
	}

	if raw, err := os.ReadFile("/sys/class/thermal/thermal_zone0/temp"); err == nil {
		if milli, pErr := strconv.ParseFloat(strings.TrimSpace(string(raw)), 64); pErr == nil {
			v := round2(milli / 1000.0)
			snap.CPUTempC = &v
		}
	}

	if raw, err := os.ReadFile("/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq"); err == nil {
		if khz, pErr := strconv.ParseFloat(strings.TrimSpace(string(raw)), 64); pErr == nil {
			v := round2(khz / 1000.0)
			snap.CPUFreqMHz = &v
		}
	}

	if raw, err := os.ReadFile("/sys/devices/system/cpu/cpu0/cpufreq/scaling_max_freq"); err == nil {
		if khz, pErr := strconv.ParseFloat(strings.TrimSpace(string(raw)), 64); pErr == nil {
			v := round2(khz / 1000.0)
			snap.CPUMaxFreqMHz = &v
		}
	}

	if raw, err := os.ReadFile("/proc/loadavg"); err == nil {
		fields := strings.Fields(string(raw))
		if len(fields) >= 3 {
			if l1, e1 := strconv.ParseFloat(fields[0], 64); e1 == nil {
				v := round2(l1)
				snap.Load1 = &v
			}
			if l5, e5 := strconv.ParseFloat(fields[1], 64); e5 == nil {
				v := round2(l5)
				snap.Load5 = &v
			}
			if l15, e15 := strconv.ParseFloat(fields[2], 64); e15 == nil {
				v := round2(l15)
				snap.Load15 = &v
			}
		}
	}

	if raw, err := os.ReadFile("/proc/meminfo"); err == nil {
		var memTotalKB, memAvailKB float64
		for _, line := range strings.Split(string(raw), "\n") {
			if strings.HasPrefix(line, "MemTotal:") {
				fields := strings.Fields(line)
				if len(fields) >= 2 {
					memTotalKB, _ = strconv.ParseFloat(fields[1], 64)
				}
			} else if strings.HasPrefix(line, "MemAvailable:") {
				fields := strings.Fields(line)
				if len(fields) >= 2 {
					memAvailKB, _ = strconv.ParseFloat(fields[1], 64)
				}
			}
		}
		if memTotalKB > 0 {
			totalMB := round2(memTotalKB / 1024.0)
			usedMB := round2(math.Max(0, memTotalKB-memAvailKB) / 1024.0)
			usedPct := round2((usedMB / totalMB) * 100.0)
			snap.MemTotalMB = &totalMB
			snap.MemUsedMB = &usedMB
			snap.MemUsedPct = &usedPct
		}
	}

	if raw, err := os.ReadFile("/proc/self/status"); err == nil {
		for _, line := range strings.Split(string(raw), "\n") {
			if strings.HasPrefix(line, "VmRSS:") {
				fields := strings.Fields(line)
				if len(fields) >= 2 {
					if kb, pErr := strconv.ParseFloat(fields[1], 64); pErr == nil {
						rssMB := round2(kb / 1024.0)
						snap.ProcessRSSMB = &rssMB
					}
				}
				break
			}
		}
	}

	return snap
}

func readRuntimeSnapshot() RuntimeMetricsSnapshot {
	var m runtime.MemStats
	runtime.ReadMemStats(&m)

	var lastPauseMs float64
	if m.NumGC > 0 {
		idx := (m.NumGC + 255) % 256
		lastPauseMs = round2(float64(m.PauseNs[idx]) / 1e6)
	}
	recentGCCount := int(m.NumGC)
	if recentGCCount > len(m.PauseNs) {
		recentGCCount = len(m.PauseNs)
	}
	var recentGCMaxNs uint64
	for i := 0; i < recentGCCount; i++ {
		idx := (m.NumGC - 1 - uint32(i)) % uint32(len(m.PauseNs))
		if m.PauseNs[idx] > recentGCMaxNs {
			recentGCMaxNs = m.PauseNs[idx]
		}
	}

	return RuntimeMetricsSnapshot{
		GoVersion:          runtime.Version(),
		UptimeSec:          int64(time.Since(startedAt).Seconds()),
		Goroutines:         runtime.NumGoroutine(),
		HeapAllocMB:        round2(float64(m.HeapAlloc) / (1024 * 1024)),
		HeapInuseMB:        round2(float64(m.HeapInuse) / (1024 * 1024)),
		HeapSysMB:          round2(float64(m.HeapSys) / (1024 * 1024)),
		StackInuseMB:       round2(float64(m.StackInuse) / (1024 * 1024)),
		NumGC:              m.NumGC,
		LastGCPauseMs:      lastPauseMs,
		RecentGCCount:      recentGCCount,
		RecentGCMaxPauseMs: round2(float64(recentGCMaxNs) / 1e6),
		PauseTotalMs:       round2(float64(m.PauseTotalNs) / 1e6),
	}
}

func readDBSnapshot(conn *sql.DB) DBMetricsSnapshot {
	if conn == nil {
		return DBMetricsSnapshot{Connected: false}
	}
	stats := conn.Stats()
	snap := DBMetricsSnapshot{
		Connected:         true,
		MaxOpen:           stats.MaxOpenConnections,
		Open:              stats.OpenConnections,
		InUse:             stats.InUse,
		Idle:              stats.Idle,
		WaitCount:         stats.WaitCount,
		WaitDurationMs:    round2(float64(stats.WaitDuration.Microseconds()) / 1000.0),
		MaxIdleClosed:     stats.MaxIdleClosed,
		MaxLifetimeClosed: stats.MaxLifetimeClosed,
	}

	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()
	pingStart := time.Now()
	if err := conn.PingContext(ctx); err == nil {
		ms := round2(float64(time.Since(pingStart).Microseconds()) / 1000.0)
		snap.PingMs = &ms
	} else {
		snap.Connected = false
	}
	return snap
}

func readHTTPSnapshot() HTTPMetricsSnapshot {
	httpMu.Lock()
	defer httpMu.Unlock()

	recentCopy := make([]HTTPSample, len(recentHTTP))
	for i := range recentHTTP {
		recentCopy[i] = recentHTTP[len(recentHTTP)-1-i] // newest first
	}

	routes := make([]RouteMetricsSummary, 0, len(routeStats))
	for _, acc := range routeStats {
		avgMs := 0.0
		avgBytes := 0
		if acc.count > 0 {
			avgMs = round2(acc.totalMs / float64(acc.count))
			avgBytes = int(acc.totalBytes / acc.count)
		}
		routes = append(routes, RouteMetricsSummary{
			Method:     acc.method,
			Path:       acc.path,
			Count:      acc.count,
			ErrorCount: acc.errorCount,
			AvgMs:      avgMs,
			P95Ms:      round2(percentile95(acc.samples)),
			MaxMs:      round2(acc.maxMs),
			LastMs:     round2(acc.lastMs),
			AvgBytes:   avgBytes,
			LastStatus: acc.lastStatus,
			LastSeenMs: acc.lastSeenMs,
		})
	}

	sort.Slice(routes, func(i, j int) bool {
		if routes[i].P95Ms != routes[j].P95Ms {
			return routes[i].P95Ms > routes[j].P95Ms
		}
		return routes[i].Count > routes[j].Count
	})

	return HTTPMetricsSnapshot{
		TotalRequests: totalHTTPReq,
		TotalErrors:   totalHTTPErr,
		Routes:        routes,
		Recent:        recentCopy,
	}
}

func percentile95(samples []float64) float64 {
	n := len(samples)
	if n == 0 {
		return 0
	}
	cp := make([]float64, n)
	copy(cp, samples)
	sort.Float64s(cp)
	idx := int(math.Ceil(0.95*float64(n))) - 1
	if idx < 0 {
		idx = 0
	}
	if idx >= n {
		idx = n - 1
	}
	return cp[idx]
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}
