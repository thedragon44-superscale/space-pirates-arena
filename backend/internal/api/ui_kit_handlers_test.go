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

func TestGetPublicActiveUiKitHandler_DefaultAndETag(t *testing.T) {
	db.InvalidateUiKitCache()

	req := httptest.NewRequest(http.MethodGet, "/api/public/ui-kit/active", nil)
	rec := httptest.NewRecorder()
	GetPublicActiveUiKitHandler(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	etag := rec.Header().Get("ETag")
	if etag == "" {
		t.Fatalf("expected ETag header")
	}

	var got models.UiKitConfig
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("failed to decode JSON: %v", err)
	}
	if got.Slug != "industrial-default" {
		t.Fatalf("expected default slug industrial-default, got %q", got.Slug)
	}
	if got.Slots == nil || len(got.Slots) != 0 {
		t.Fatalf("expected empty non-nil slots map, got %#v", got.Slots)
	}

	req304 := httptest.NewRequest(http.MethodGet, "/api/public/ui-kit/active", nil)
	req304.Header.Set("If-None-Match", etag)
	rec304 := httptest.NewRecorder()
	GetPublicActiveUiKitHandler(rec304, req304)
	if rec304.Code != http.StatusNotModified {
		t.Fatalf("expected 304 Not Modified, got %d", rec304.Code)
	}

	postReq := httptest.NewRequest(http.MethodPost, "/api/public/ui-kit/active", strings.NewReader(`{}`))
	postRec := httptest.NewRecorder()
	GetPublicActiveUiKitHandler(postRec, postReq)
	if postRec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405, got %d", postRec.Code)
	}
}

func TestAdminUiKitHandlers_AuthAndValidation(t *testing.T) {
	// Without auth token, requireHouseAdmin rejects with 401.
	for _, tc := range []struct {
		method string
		path   string
		fn     http.HandlerFunc
	}{
		{http.MethodGet, "/api/admin/ui-kits", AdminUiKitsHandler},
		{http.MethodPost, "/api/admin/ui-kits", AdminUiKitsHandler},
		{http.MethodPut, "/api/admin/ui-kits/1", AdminUiKitByIDHandler},
		{http.MethodPost, "/api/admin/ui-kits/1/activate", AdminUiKitByIDHandler},
		{http.MethodDelete, "/api/admin/ui-kits/1", AdminUiKitByIDHandler},
	} {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(`{}`))
		rec := httptest.NewRecorder()
		tc.fn(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Errorf("%s %s without token: expected 401, got %d", tc.method, tc.path, rec.Code)
		}
	}

	origGate := uiKitAdminGate
	uiKitAdminGate = func(w http.ResponseWriter, r *http.Request) bool { return true }
	defer func() { uiKitAdminGate = origGate }()

	// Invalid slot key must be rejected with 400.
	badSlotReq := httptest.NewRequest(
		http.MethodPut,
		"/api/admin/ui-kits/1",
		strings.NewReader(`{"name":"Test Kit","slots":{"not_a_real_slot":{"assetUrl":"/a.webp","sliceInsetPx":12,"opacity":0.5,"blendMode":"normal"}}}`),
	)
	badSlotRec := httptest.NewRecorder()
	AdminUiKitByIDHandler(badSlotRec, badSlotReq)
	if badSlotRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid slotKey, got %d: %s", badSlotRec.Code, badSlotRec.Body.String())
	}

	// Invalid blendMode must be rejected with 400.
	badBlendReq := httptest.NewRequest(
		http.MethodPut,
		"/api/admin/ui-kits/1",
		strings.NewReader(`{"name":"Test Kit","slots":{"button_bezel_9slice":{"assetUrl":"/a.webp","sliceInsetPx":12,"opacity":0.5,"blendMode":"darken"}}}`),
	)
	badBlendRec := httptest.NewRecorder()
	AdminUiKitByIDHandler(badBlendRec, badBlendReq)
	if badBlendRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid blendMode, got %d: %s", badBlendRec.Code, badBlendRec.Body.String())
	}

	// Validate clamping in ValidateSaveUiKitRequest.
	payload := models.SaveUiKitRequest{
		Name: "  Clamp Kit  ",
		Slots: map[string]models.UiKitSlotConfig{
			models.UiKitSlotButtonBezel9Slice: {
				AssetURL:     "  /assets/btn.webp ",
				SliceInsetPx: 999,
				Opacity:      4.5,
				BlendMode:    "",
			},
		},
	}
	if err := db.ValidateSaveUiKitRequest(&payload); err != nil {
		t.Fatalf("expected valid clamped payload, got error: %v", err)
	}
	s := payload.Slots[models.UiKitSlotButtonBezel9Slice]
	if payload.Name != "Clamp Kit" || s.AssetURL != "/assets/btn.webp" || s.SliceInsetPx != 128 || s.Opacity != 1.0 || s.BlendMode != "normal" {
		t.Fatalf("unexpected normalized slot: %#v", s)
	}
}
