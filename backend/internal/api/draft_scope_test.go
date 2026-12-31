package api

import (
	"net/http/httptest"
	"testing"

	"space-pirates-arena-server/internal/auth"
)

func TestParseContentScope_DevTesterHardLock(t *testing.T) {
	dev := &auth.Claims{PlayerID: 42, Username: "dev_alpha", Role: "dev_tester"}

	// Dev attempting to query another dev's drafts MUST be hard-locked to own ID (42)
	req := httptest.NewRequest("GET", "/api/admin/arena/sp/unit?scope=drafts&author_id=99&sort=name_asc", nil)
	scope := ParseContentScope(req, dev)
	if scope.Scope != "drafts" {
		t.Fatalf("expected scope=drafts, got %q", scope.Scope)
	}
	if scope.AuthorID != 42 {
		t.Fatalf("expected dev_tester AuthorID hard-locked to 42, got %d", scope.AuthorID)
	}
	if scope.SortBy != "name_asc" {
		t.Fatalf("expected sort=name_asc, got %q", scope.SortBy)
	}

	// Dev requesting live scope gets scope=live
	reqLive := httptest.NewRequest("GET", "/api/admin/arena/sp/unit?scope=live", nil)
	scopeLive := ParseContentScope(reqLive, dev)
	if scopeLive.Scope != "live" {
		t.Fatalf("expected scope=live, got %q", scopeLive.Scope)
	}
}

func TestParseContentScope_AdminFilterAndAllDevs(t *testing.T) {
	admin := &auth.Claims{PlayerID: 1, Username: "boss", Role: "house_admin"}

	reqAll := httptest.NewRequest("GET", "/api/admin/arena/sp/unit?scope=drafts", nil)
	scopeAll := ParseContentScope(reqAll, admin)
	if scopeAll.Scope != "drafts" || scopeAll.AuthorID != 0 {
		t.Fatalf("expected admin all-devs drafts (AuthorID=0), got scope=%q author=%d", scopeAll.Scope, scopeAll.AuthorID)
	}

	reqFiltered := httptest.NewRequest("GET", "/api/admin/arena/sp/unit?scope=drafts&author_id=77&sort=author_asc", nil)
	scopeFiltered := ParseContentScope(reqFiltered, admin)
	if scopeFiltered.AuthorID != 77 || scopeFiltered.SortBy != "author_asc" {
		t.Fatalf("expected admin filtered author=77 sort=author_asc, got author=%d sort=%q", scopeFiltered.AuthorID, scopeFiltered.SortBy)
	}
}

func TestAssertCanMutateDraft_OptionAStrictOwnership(t *testing.T) {
	dev := &auth.Claims{PlayerID: 42, Username: "dev_alpha", Role: "dev_tester"}
	admin := &auth.Claims{PlayerID: 1, Username: "boss", Role: "house_admin"}
	ownID := 42
	otherID := 99

	// Dev can edit own unpublished draft
	if err := AssertCanMutateDraft(dev, &ownID, false); err != nil {
		t.Fatalf("expected dev_tester to mutate own draft, got error: %v", err)
	}
	// Dev CANNOT edit another dev's draft
	if err := AssertCanMutateDraft(dev, &otherID, false); err == nil {
		t.Fatalf("expected error when dev_tester mutates another dev's draft")
	}
	// Dev CANNOT edit any live published item (even if author_id matches)
	if err := AssertCanMutateDraft(dev, &ownID, true); err == nil {
		t.Fatalf("expected error when dev_tester mutates live item")
	}
	if err := AssertCanMutateDraft(dev, nil, true); err == nil {
		t.Fatalf("expected error when dev_tester mutates house live item")
	}
	// Admin can edit live items and any dev's drafts
	if err := AssertCanMutateDraft(admin, nil, true); err != nil {
		t.Fatalf("expected admin to mutate live item, got: %v", err)
	}
	if err := AssertCanMutateDraft(admin, &otherID, false); err != nil {
		t.Fatalf("expected admin to mutate dev draft, got: %v", err)
	}
}

func TestRejectDevPublishAttempt(t *testing.T) {
	dev := &auth.Claims{PlayerID: 42, Username: "dev_alpha", Role: "dev_tester"}
	admin := &auth.Claims{PlayerID: 1, Username: "boss", Role: "house_admin"}

	if err := RejectDevPublishAttempt(dev, true); err == nil {
		t.Fatalf("expected dev_tester publish attempt to be rejected")
	}
	if err := RejectDevPublishAttempt(dev, false); err != nil {
		t.Fatalf("expected dev_tester isPublished=false to be allowed, got: %v", err)
	}
	if err := RejectDevPublishAttempt(admin, true); err != nil {
		t.Fatalf("expected admin isPublished=true to be allowed, got: %v", err)
	}
}
