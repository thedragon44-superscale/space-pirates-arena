package api

import (
	"fmt"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

// RateLimiter is a lightweight thread-safe in-memory token bucket limiter
// keyed by IP or player ID, designed for single-node Raspberry Pi / LAN deployments.
type RateLimiter struct {
	mu           sync.Mutex
	buckets      map[string]*tokenBucket
	ratePerSec   float64
	burst        float64
	staleAfter   time.Duration
	lastCleanup  time.Time
	cleanupEvery time.Duration
}

type tokenBucket struct {
	tokens   float64
	lastSeen time.Time
}

// NewRateLimiter creates a token-bucket limiter allowing `burst` immediate requests
// and refilling at `ratePerSec` tokens per second.
func NewRateLimiter(ratePerSec float64, burst int) *RateLimiter {
	if ratePerSec <= 0 {
		ratePerSec = 1
	}
	if burst < 1 {
		burst = 1
	}
	now := time.Now()
	return &RateLimiter{
		buckets:      make(map[string]*tokenBucket),
		ratePerSec:   ratePerSec,
		burst:        float64(burst),
		staleAfter:   10 * time.Minute,
		lastCleanup:  now,
		cleanupEvery: 2 * time.Minute,
	}
}

// Allow consumes one token for key and reports whether the request is permitted.
func (rl *RateLimiter) Allow(key string) bool {
	return rl.allowAt(key, time.Now())
}

func (rl *RateLimiter) allowAt(key string, now time.Time) bool {
	if key == "" {
		key = "anonymous"
	}

	rl.mu.Lock()
	defer rl.mu.Unlock()

	if now.Sub(rl.lastCleanup) >= rl.cleanupEvery {
		for k, b := range rl.buckets {
			if now.Sub(b.lastSeen) >= rl.staleAfter {
				delete(rl.buckets, k)
			}
		}
		rl.lastCleanup = now
	}

	b, ok := rl.buckets[key]
	if !ok {
		rl.buckets[key] = &tokenBucket{
			tokens:   rl.burst - 1,
			lastSeen: now,
		}
		return true
	}

	elapsed := now.Sub(b.lastSeen).Seconds()
	if elapsed > 0 {
		b.tokens += elapsed * rl.ratePerSec
		if b.tokens > rl.burst {
			b.tokens = rl.burst
		}
	}
	b.lastSeen = now

	if b.tokens < 1 {
		return false
	}
	b.tokens -= 1
	return true
}

// Shared subsystem rate limiters.
var (
	authRateLimiter     = NewRateLimiter(0.25, 15) // 15 burst, 1 req / 4s sustained
	checkoutRateLimiter = NewRateLimiter(0.2, 10)  // 10 burst, 1 req / 5s sustained
	uploadRateLimiter   = NewRateLimiter(0.2, 10)  // 10 burst, 1 req / 5s sustained
	socialRateLimiter   = NewRateLimiter(1.0, 20)  // 20 burst, 1 req / s sustained
	commsRateLimiter    = NewRateLimiter(2.0, 30)  // 30 burst, 2 req / s sustained
)

// ClientIPFromRequest extracts the remote IP, only trusting proxy forwarding
// headers when TRUST_PROXY_HEADERS=true is explicitly set.
func ClientIPFromRequest(r *http.Request) string {
	if r == nil {
		return "unknown"
	}
	trustProxy := strings.EqualFold(strings.TrimSpace(os.Getenv("TRUST_PROXY_HEADERS")), "true") ||
		strings.TrimSpace(os.Getenv("TRUST_PROXY_HEADERS")) == "1"
	if trustProxy {
		if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
			if idx := strings.IndexByte(xff, ','); idx >= 0 {
				xff = xff[:idx]
			}
			xff = strings.TrimSpace(xff)
			if xff != "" {
				return xff
			}
		}
		if xri := strings.TrimSpace(r.Header.Get("X-Real-IP")); xri != "" {
			return xri
		}
	}

	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err == nil && host != "" {
		return host
	}
	if r.RemoteAddr != "" {
		return strings.TrimSpace(r.RemoteAddr)
	}
	return "unknown"
}

func rateLimitKeyForPlayer(scope string, playerID int) string {
	return fmt.Sprintf("%s:p:%d", scope, playerID)
}

func rateLimitKeyForIP(scope string, r *http.Request) string {
	return fmt.Sprintf("%s:ip:%s", scope, ClientIPFromRequest(r))
}

// enforceRateLimit writes HTTP 429 and returns false if the bucket is exhausted.
func enforceRateLimit(w http.ResponseWriter, lim *RateLimiter, key string) bool {
	if lim == nil || lim.Allow(key) {
		return true
	}
	w.Header().Set("Retry-After", "5")
	http.Error(w, "Rate limit exceeded. Please wait a moment and try again.", http.StatusTooManyRequests)
	return false
}
