package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/auth"
	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

var (
	ErrForbiddenLiveMutation     = errors.New("forbidden: dev_tester cannot modify or delete published live items; clone to drafts instead")
	ErrForbiddenOtherAuthorDraft = errors.New("forbidden: dev_tester can only modify or delete their own drafts")
	ErrForbiddenDevPublish       = errors.New("forbidden: dev_tester cannot publish items; admin approval required")
	ErrForbiddenContentAuthor    = errors.New("forbidden: content author privileges required")
)

// ContentScope describes the parsed editor lane scope and authorization context for a request.
type ContentScope struct {
	Scope                  string // "live" | "drafts"
	AuthorID               int    // 0 = all authors (admin only); hard-locked to caller for dev_tester in drafts
	SortBy                 string // "updated_desc" | "name_asc" | "author_asc"
	IncludeAuthorSandboxID int    // >0 when nested picker requests Live + author's active drafts
	IsAdmin                bool
	CallerID               int
}

// ToDBFilter converts an API ContentScope into a DB-layer ContentScopeFilter.
func (cs ContentScope) ToDBFilter() models.ContentScopeFilter {
	return models.ContentScopeFilter{
		Scope:                  cs.Scope,
		AuthorID:               cs.AuthorID,
		SortBy:                 cs.SortBy,
		IncludeAuthorSandboxID: cs.IncludeAuthorSandboxID,
	}
}

// ParseContentScope parses ?scope=live|drafts&author_id=...&sort=...&include_sandbox_author_id=...
// and enforces strict Option A ownership boundaries (hard-locking dev_tester draft queries to caller.PlayerID).
func ParseContentScope(r *http.Request, caller *auth.Claims) ContentScope {
	q := r.URL.Query()
	scope := strings.ToLower(strings.TrimSpace(q.Get("scope")))
	if scope != "drafts" {
		scope = "live"
	}

	sortBy := strings.ToLower(strings.TrimSpace(q.Get("sort")))
	switch sortBy {
	case "name_asc", "author_asc", "updated_desc":
	default:
		sortBy = "updated_desc"
	}

	isAdmin := caller != nil && db.IsHouseAdminRole(caller.Role)
	callerID := 0
	if caller != nil {
		callerID = caller.PlayerID
	}

	authorID := 0
	if raw := strings.TrimSpace(q.Get("author_id")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			authorID = parsed
		}
	}

	// Hard-lock dev_tester draft lane queries to caller's own drafts.
	if !isAdmin && scope == "drafts" {
		authorID = callerID
	}

	includeSandboxAuthorID := 0
	if raw := strings.TrimSpace(q.Get("include_sandbox_author_id")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			if isAdmin || parsed == callerID {
				includeSandboxAuthorID = parsed
			}
		}
	}

	return ContentScope{
		Scope:                  scope,
		AuthorID:               authorID,
		SortBy:                 sortBy,
		IncludeAuthorSandboxID: includeSandboxAuthorID,
		IsAdmin:                isAdmin,
		CallerID:               callerID,
	}
}

// AssertCanMutateDraft enforces Option A strict ownership uniformly across all PUT/PATCH/DELETE handlers:
// - house_admin / super_admin may mutate any row.
// - dev_tester may ONLY mutate rows where isPublished == false AND rowAuthorID == caller.PlayerID.
func AssertCanMutateDraft(caller *auth.Claims, rowAuthorID *int, isPublished bool) error {
	if caller == nil {
		return ErrForbiddenContentAuthor
	}
	if db.IsHouseAdminRole(caller.Role) {
		return nil
	}
	if caller.Role != db.RoleDevTester {
		return ErrForbiddenContentAuthor
	}
	if isPublished {
		return ErrForbiddenLiveMutation
	}
	if rowAuthorID == nil || *rowAuthorID != caller.PlayerID {
		return ErrForbiddenOtherAuthorDraft
	}
	return nil
}

// RejectDevPublishAttempt returns ErrForbiddenDevPublish if a non-admin attempts to publish a row.
func RejectDevPublishAttempt(caller *auth.Claims, wantsPublished bool) error {
	if caller == nil {
		return ErrForbiddenContentAuthor
	}
	if wantsPublished && !db.IsHouseAdminRole(caller.Role) {
		return ErrForbiddenDevPublish
	}
	return nil
}

// IsDraftAuthError reports whether err is one of the draft-ownership/publish 403 errors.
func IsDraftAuthError(err error) bool {
	return errors.Is(err, ErrForbiddenLiveMutation) ||
		errors.Is(err, ErrForbiddenOtherAuthorDraft) ||
		errors.Is(err, ErrForbiddenDevPublish) ||
		errors.Is(err, ErrForbiddenContentAuthor)
}

// writeJSON sets Content-Type: application/json and encodes payload with HTTP 200 OK.
func writeJSON(w http.ResponseWriter, payload any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(payload)
}

// writeJSONStatus sets Content-Type: application/json, writes status, and encodes payload.
func writeJSONStatus(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

// decodeJSONBody decodes r.Body into dst and writes HTTP 400 Bad Request on failure.
func decodeJSONBody(w http.ResponseWriter, r *http.Request, dst any) bool {
	if err := json.NewDecoder(r.Body).Decode(dst); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return false
	}
	return true
}
