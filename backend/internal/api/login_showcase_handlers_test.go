package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

func TestGetPublicLoginShowcaseHandler_ETagAnd304(t *testing.T) {
	db.InvalidateLoginShowcaseCache()

	req := httptest.NewRequest(http.MethodGet, "/api/public/login-showcase", nil)
	rec := httptest.NewRecorder()
	GetPublicLoginShowcaseHandler(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d (%s)", rec.Code, rec.Body.String())
	}
	etag := rec.Header().Get("ETag")
	if etag == "" {
		t.Fatal("expected ETag header to be set")
	}
	if cc := rec.Header().Get("Cache-Control"); !strings.Contains(cc, "max-age=60") {
		t.Fatalf("expected short-TTL Cache-Control header, got %q", cc)
	}

	var cfg models.LoginShowcaseConfig
	if err := json.Unmarshal(rec.Body.Bytes(), &cfg); err != nil {
		t.Fatalf("failed to decode public showcase JSON: %v", err)
	}
	if len(cfg.HeroSlides) == 0 {
		t.Fatalf("expected non-empty default slides, got slides=%d", len(cfg.HeroSlides))
	}
	if cfg.WildCard.Crests == nil {
		t.Fatal("expected non-nil crests array in public showcase JSON")
	}

	// Conditional GET with matching ETag must return 304 Not Modified with empty body.
	req304 := httptest.NewRequest(http.MethodGet, "/api/public/login-showcase", nil)
	req304.Header.Set("If-None-Match", etag)
	rec304 := httptest.NewRecorder()
	GetPublicLoginShowcaseHandler(rec304, req304)

	if rec304.Code != http.StatusNotModified {
		t.Fatalf("expected 304 Not Modified, got %d", rec304.Code)
	}
	if rec304.Body.Len() != 0 {
		t.Fatalf("expected empty body on 304, got %d bytes", rec304.Body.Len())
	}
}

func TestGetPublicLoginShowcaseHandler_RejectsPost(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/api/public/login-showcase", strings.NewReader(`{}`))
	rec := httptest.NewRecorder()
	GetPublicLoginShowcaseHandler(rec, req)
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 Method Not Allowed, got %d", rec.Code)
	}
}

func TestAdminLoginShowcaseHandler_RejectsUnauthenticated(t *testing.T) {
	for _, method := range []string{http.MethodGet, http.MethodPut} {
		req := httptest.NewRequest(method, "/api/admin/login-showcase", strings.NewReader(`{}`))
		rec := httptest.NewRecorder()
		AdminLoginShowcaseHandler(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Errorf("%s /api/admin/login-showcase without token: expected 401, got %d", method, rec.Code)
		}
	}
}

func TestAdminLoginShowcaseHandler_AuthorizedGetAndValidation(t *testing.T) {
	origGate := loginShowcaseAdminGate
	loginShowcaseAdminGate = func(w http.ResponseWriter, r *http.Request) bool { return true }
	defer func() { loginShowcaseAdminGate = origGate }()

	db.InvalidateLoginShowcaseCache()

	// Authorized GET returns admin showcase JSON with no-store.
	getReq := httptest.NewRequest(http.MethodGet, "/api/admin/login-showcase", nil)
	getRec := httptest.NewRecorder()
	AdminLoginShowcaseHandler(getRec, getReq)
	if getRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on admin GET, got %d", getRec.Code)
	}
	if cc := getRec.Header().Get("Cache-Control"); cc != "no-store" {
		t.Fatalf("expected Cache-Control: no-store, got %q", cc)
	}

	// Authorized PUT with invalid JSON returns 400.
	badJSONReq := httptest.NewRequest(http.MethodPut, "/api/admin/login-showcase", strings.NewReader(`{bad`))
	badJSONRec := httptest.NewRecorder()
	AdminLoginShowcaseHandler(badJSONRec, badJSONReq)
	if badJSONRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on malformed JSON, got %d", badJSONRec.Code)
	}

	// Authorized PUT with char limit violation returns 400 before hitting DB.
	invalidCfg := models.DefaultLoginShowcaseConfig()
	invalidCfg.HeroSlides[0].TabLabel = "This Tab Label Exceeds Eighteen Chars"
	body, _ := json.Marshal(invalidCfg)

	limitReq := httptest.NewRequest(http.MethodPut, "/api/admin/login-showcase", strings.NewReader(string(body)))
	limitRec := httptest.NewRecorder()
	AdminLoginShowcaseHandler(limitRec, limitReq)
	if limitRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on char limit violation, got %d (%s)", limitRec.Code, limitRec.Body.String())
	}

	// Authorized DELETE returns 405.
	delReq := httptest.NewRequest(http.MethodDelete, "/api/admin/login-showcase", nil)
	delRec := httptest.NewRecorder()
	AdminLoginShowcaseHandler(delRec, delReq)
	if delRec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 on DELETE, got %d", delRec.Code)
	}
}
