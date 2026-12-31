package models

type Vector2D struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type QuadrantStats struct {
	Front     float64 `json:"front"`
	Rear      float64 `json:"rear"`
	Port      float64 `json:"port"`
	Starboard float64 `json:"starboard"`
}

// DraftMeta holds standard draft-pipeline ownership & publication metadata for integer-PK content/config tables.
type DraftMeta struct {
	AuthorID        *int   `json:"authorId,omitempty"`
	AuthorUsername  string `json:"authorUsername,omitempty"`
	IsPublished     bool   `json:"isPublished"`
	IsSandboxActive bool   `json:"isSandboxActive"`
	BaseID          *int   `json:"baseId,omitempty"`
}

// DraftMetaStringKey holds draft-pipeline metadata for string-PK tables (spa_unit_configs, spa_game_modes).
type DraftMetaStringKey struct {
	AuthorID        *int    `json:"authorId,omitempty"`
	AuthorUsername  string  `json:"authorUsername,omitempty"`
	IsPublished     bool    `json:"isPublished"`
	IsSandboxActive bool    `json:"isSandboxActive"`
	BaseID          *string `json:"baseId,omitempty"`
}

// ContentAuthorSummary identifies an account eligible to author dev drafts (dev_tester / house_admin / super_admin).
type ContentAuthorSummary struct {
	ID       int    `json:"id"`
	Username string `json:"username"`
	Role     string `json:"role"`
}

// ContentScopeFilter carries normalized lane-query parameters passed from API handlers into DB queries.
type ContentScopeFilter struct {
	Scope                  string // "live" | "drafts"
	AuthorID               int    // 0 = all authors (admin only); >0 = filter to specific author_id
	SortBy                 string // "updated_desc" | "name_asc" | "author_asc"
	IncludeAuthorSandboxID int    // >0: nested-picker mode (Live + this author's is_sandbox_active drafts)
}
