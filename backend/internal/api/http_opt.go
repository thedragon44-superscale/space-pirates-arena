package api

import (
	"compress/gzip"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
)

var gzipWriterPool = sync.Pool{
	New: func() any {
		w, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed)
		return w
	},
}

type gzipResponseWriter struct {
	http.ResponseWriter
	gw          *gzip.Writer
	wroteHeader bool
	skipGzip    bool
}

func (g *gzipResponseWriter) initGzipIfNeeded(code int) {
	if code == http.StatusNoContent || code == http.StatusNotModified || (code >= 100 && code < 200) {
		g.skipGzip = true
		return
	}
	if g.Header().Get("Content-Encoding") != "" {
		g.skipGzip = true
		return
	}
	g.Header().Del("Content-Length")
	g.Header().Set("Content-Encoding", "gzip")
	addVaryHeader(g.Header(), "Accept-Encoding")

	gw := gzipWriterPool.Get().(*gzip.Writer)
	gw.Reset(g.ResponseWriter)
	g.gw = gw
}

func (g *gzipResponseWriter) WriteHeader(code int) {
	if g.wroteHeader {
		return
	}
	g.wroteHeader = true
	g.initGzipIfNeeded(code)
	g.ResponseWriter.WriteHeader(code)
}

func (g *gzipResponseWriter) Write(p []byte) (int, error) {
	if !g.wroteHeader {
		g.WriteHeader(http.StatusOK)
	}
	if g.skipGzip || g.gw == nil {
		return g.ResponseWriter.Write(p)
	}
	return g.gw.Write(p)
}

func (g *gzipResponseWriter) Flush() {
	if g.gw != nil {
		_ = g.gw.Flush()
	}
	if f, ok := g.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func (g *gzipResponseWriter) Unwrap() http.ResponseWriter {
	return g.ResponseWriter
}

func (g *gzipResponseWriter) close() {
	if g.gw != nil {
		_ = g.gw.Close()
		g.gw.Reset(io.Discard)
		gzipWriterPool.Put(g.gw)
		g.gw = nil
	}
}

func addVaryHeader(h http.Header, token string) {
	for _, existing := range h.Values("Vary") {
		for _, part := range strings.Split(existing, ",") {
			if strings.EqualFold(strings.TrimSpace(part), token) {
				return
			}
		}
	}
	h.Add("Vary", token)
}

// CompressHTTP applies fast pooled gzip compression to eligible HTTP API responses.
// WebSocket upgrades (/ws/*) and pre-compressed narrative media (/assets/narrative/*) bypass completely.
func CompressHTTP(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/ws/") ||
			strings.HasPrefix(r.URL.Path, "/assets/narrative/") ||
			r.Method == http.MethodHead ||
			r.Method == http.MethodOptions ||
			!strings.Contains(strings.ToLower(r.Header.Get("Accept-Encoding")), "gzip") {
			next.ServeHTTP(w, r)
			return
		}

		grw := &gzipResponseWriter{ResponseWriter: w}
		defer grw.close()
		next.ServeHTTP(grw, r)
	})
}

func normalizeETagToken(raw string) string {
	s := strings.TrimSpace(raw)
	if strings.HasPrefix(s, "W/") || strings.HasPrefix(s, "w/") {
		s = strings.TrimSpace(s[2:])
	}
	return s
}

func etagMatches(ifNoneMatch, currentETag string) bool {
	if ifNoneMatch == "" {
		return false
	}
	want := normalizeETagToken(currentETag)
	for _, candidate := range strings.Split(ifNoneMatch, ",") {
		tok := strings.TrimSpace(candidate)
		if tok == "*" || normalizeETagToken(tok) == want {
			return true
		}
	}
	return false
}

// writeETagJSON serializes payload as JSON, emits a weak content-hash ETag + Cache-Control: no-cache,
// and short-circuits with 304 Not Modified (0 bytes) when the client's If-None-Match matches.
func writeETagJSON(w http.ResponseWriter, r *http.Request, payload any) {
	raw, err := json.Marshal(payload)
	if err != nil {
		http.Error(w, "Failed to encode JSON response", http.StatusInternalServerError)
		return
	}
	sum := sha256.Sum256(raw)
	etag := fmt.Sprintf(`W/"%x"`, sum[:8])

	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Content-Type", "application/json")

	if etagMatches(r.Header.Get("If-None-Match"), etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	_, _ = w.Write(raw)
}
