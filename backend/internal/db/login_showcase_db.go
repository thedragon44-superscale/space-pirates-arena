package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/lib/pq"
	"space-pirates-arena-server/internal/models"
)

// ErrLoginShowcaseValidation indicates a client-fixable validation error on login_showcase_config.
var ErrLoginShowcaseValidation = errors.New("invalid login showcase config")

var hexColorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// NarrativeAssetMediaPaths stores resolved paths for a narrative_assets row.
type NarrativeAssetMediaPaths struct {
	FilePath      string
	ThumbnailPath string
	Category      string
}

var (
	loginShowcaseMu          sync.RWMutex
	loginShowcaseReloadMu    sync.Mutex
	loginShowcaseGen         uint64
	loginShowcaseLoaded      bool
	loginShowcaseCached      models.LoginShowcaseConfig
	loginShowcaseAssetCached = map[int]NarrativeAssetMediaPaths{}
)

func cloneLoginShowcaseAssetMap(src map[int]NarrativeAssetMediaPaths) map[int]NarrativeAssetMediaPaths {
	out := make(map[int]NarrativeAssetMediaPaths, len(src))
	for k, v := range src {
		out[k] = v
	}
	return out
}

// InvalidateLoginShowcaseCache advances the cache generation and marks the cache stale
// without nil-ing the map so concurrent readers never observe a nil map or race a mid-flight reload.
func InvalidateLoginShowcaseCache() {
	loginShowcaseMu.Lock()
	loginShowcaseGen++
	loginShowcaseLoaded = false
	loginShowcaseMu.Unlock()
}

// commitLoginShowcaseCacheIfCurrent commits a reloaded snapshot only if no invalidation or upsert
// occurred since gen was captured.
func commitLoginShowcaseCacheIfCurrent(gen uint64, cfg models.LoginShowcaseConfig, assets map[int]NarrativeAssetMediaPaths) bool {
	if assets == nil {
		assets = map[int]NarrativeAssetMediaPaths{}
	}
	loginShowcaseMu.Lock()
	defer loginShowcaseMu.Unlock()
	if loginShowcaseGen != gen {
		return false
	}
	loginShowcaseCached = cfg
	loginShowcaseAssetCached = cloneLoginShowcaseAssetMap(assets)
	loginShowcaseLoaded = true
	return true
}

func validationErr(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrLoginShowcaseValidation, fmt.Sprintf(format, args...))
}

// ValidateLoginShowcaseConfig trims, normalizes, and validates a LoginShowcaseConfig,
// returning the deduplicated list of referenced narrative_assets integer IDs.
func ValidateLoginShowcaseConfig(cfg *models.LoginShowcaseConfig) ([]int, error) {
	if cfg == nil {
		return nil, validationErr("config payload is required")
	}

	cfg.IssueLabel = strings.TrimSpace(cfg.IssueLabel)
	cfg.MastheadTag = strings.TrimSpace(cfg.MastheadTag)
	cfg.WildCard.Title = strings.TrimSpace(cfg.WildCard.Title)

	if cfg.IssueLabel == "" {
		cfg.IssueLabel = "SPA // ISSUE 05"
	}
	if utf8.RuneCountInString(cfg.IssueLabel) > models.MaxLoginIssueLabelLen {
		return nil, validationErr("issueLabel exceeds %d characters", models.MaxLoginIssueLabelLen)
	}
	if cfg.MastheadTag == "" {
		cfg.MastheadTag = "OPEN BETA DOSSIER"
	}
	if utf8.RuneCountInString(cfg.MastheadTag) > models.MaxLoginMastheadTagLen {
		return nil, validationErr("mastheadTag exceeds %d characters", models.MaxLoginMastheadTagLen)
	}
	if cfg.WildCard.Title == "" {
		cfg.WildCard.Title = "FACTION & SQUAD CRESTS"
	}
	if utf8.RuneCountInString(cfg.WildCard.Title) > models.MaxLoginWildCardTitleLen {
		return nil, validationErr("wildCard.title exceeds %d characters", models.MaxLoginWildCardTitleLen)
	}

	if cfg.HeroSlides == nil {
		cfg.HeroSlides = make([]models.LoginHeroSlide, 0)
	}
	if len(cfg.HeroSlides) > models.MaxLoginHeroSlides {
		return nil, validationErr("heroSlides exceeds maximum of %d items", models.MaxLoginHeroSlides)
	}

	if cfg.WildCard.Crests == nil {
		cfg.WildCard.Crests = make([]models.LoginCrestItem, 0)
	}
	if len(cfg.WildCard.Crests) > models.MaxLoginCrests {
		return nil, validationErr("wildCard.crests exceeds maximum of %d items", models.MaxLoginCrests)
	}

	assetSet := make(map[int]struct{})
	cfg.WildCard.FallbackAssetID = strings.TrimSpace(cfg.WildCard.FallbackAssetID)
	cfg.WildCard.FallbackImageURL = ""
	if cfg.WildCard.FallbackAssetID != "" {
		aid, err := strconv.Atoi(cfg.WildCard.FallbackAssetID)
		if err != nil || aid <= 0 {
			return nil, validationErr("wildCard.fallbackAssetId %q must be a valid asset ID", cfg.WildCard.FallbackAssetID)
		}
		cfg.WildCard.FallbackAssetID = strconv.Itoa(aid)
		assetSet[aid] = struct{}{}
	}

	slideIDs := make(map[string]struct{}, len(cfg.HeroSlides))

	for i := range cfg.HeroSlides {
		s := &cfg.HeroSlides[i]
		s.ID = strings.TrimSpace(s.ID)
		if s.ID == "" {
			s.ID = fmt.Sprintf("slide-%d", i+1)
		}
		if _, dup := slideIDs[s.ID]; dup {
			return nil, validationErr("duplicate hero slide id %q", s.ID)
		}
		slideIDs[s.ID] = struct{}{}

		s.AssetID = strings.TrimSpace(s.AssetID)
		s.ImageURL = ""
		s.ThumbnailURL = ""
		if s.AssetID != "" {
			aid, err := strconv.Atoi(s.AssetID)
			if err != nil || aid <= 0 {
				return nil, validationErr("heroSlides[%d].assetId %q must be a valid asset ID", i, s.AssetID)
			}
			s.AssetID = strconv.Itoa(aid)
			assetSet[aid] = struct{}{}
		}

		s.TabLabel = strings.TrimSpace(s.TabLabel)
		s.SubTag = strings.TrimSpace(s.SubTag)
		s.Kicker = strings.TrimSpace(s.Kicker)
		s.Headline = strings.TrimSpace(s.Headline)
		s.Caption = strings.TrimSpace(s.Caption)

		if s.TabLabel == "" {
			return nil, validationErr("heroSlides[%d].tabLabel is required", i)
		}
		if utf8.RuneCountInString(s.TabLabel) > models.MaxSlideTabLabelLen {
			return nil, validationErr("heroSlides[%d].tabLabel exceeds %d characters", i, models.MaxSlideTabLabelLen)
		}
		if utf8.RuneCountInString(s.SubTag) > models.MaxSlideSubTagLen {
			return nil, validationErr("heroSlides[%d].subTag exceeds %d characters", i, models.MaxSlideSubTagLen)
		}
		if utf8.RuneCountInString(s.Kicker) > models.MaxSlideKickerLen {
			return nil, validationErr("heroSlides[%d].kicker exceeds %d characters", i, models.MaxSlideKickerLen)
		}
		if s.Headline == "" {
			return nil, validationErr("heroSlides[%d].headline is required", i)
		}
		if utf8.RuneCountInString(s.Headline) > models.MaxSlideHeadlineLen {
			return nil, validationErr("heroSlides[%d].headline exceeds %d characters", i, models.MaxSlideHeadlineLen)
		}
		if utf8.RuneCountInString(s.Caption) > models.MaxSlideCaptionLen {
			return nil, validationErr("heroSlides[%d].caption exceeds %d characters", i, models.MaxSlideCaptionLen)
		}
	}

	crestIDs := make(map[string]struct{}, len(cfg.WildCard.Crests))
	for i := range cfg.WildCard.Crests {
		c := &cfg.WildCard.Crests[i]
		c.ID = strings.TrimSpace(c.ID)
		if c.ID == "" {
			c.ID = fmt.Sprintf("crest-%d", i+1)
		}
		if _, dup := crestIDs[c.ID]; dup {
			return nil, validationErr("duplicate crest id %q", c.ID)
		}
		crestIDs[c.ID] = struct{}{}

		c.AssetID = strings.TrimSpace(c.AssetID)
		c.ImageURL = ""
		c.ThumbnailURL = ""
		if c.AssetID != "" {
			aid, err := strconv.Atoi(c.AssetID)
			if err != nil || aid <= 0 {
				return nil, validationErr("wildCard.crests[%d].assetId %q must be a valid asset ID", i, c.AssetID)
			}
			c.AssetID = strconv.Itoa(aid)
			assetSet[aid] = struct{}{}
		}

		c.Code = strings.ToUpper(strings.TrimSpace(c.Code))
		c.Name = strings.TrimSpace(c.Name)
		c.Caption = strings.TrimSpace(c.Caption)
		c.AccentColor = strings.TrimSpace(c.AccentColor)

		if c.Code == "" {
			return nil, validationErr("wildCard.crests[%d].code is required", i)
		}
		if utf8.RuneCountInString(c.Code) > models.MaxCrestCodeLen {
			return nil, validationErr("wildCard.crests[%d].code exceeds %d characters", i, models.MaxCrestCodeLen)
		}
		if c.Name == "" {
			return nil, validationErr("wildCard.crests[%d].name is required", i)
		}
		if utf8.RuneCountInString(c.Name) > models.MaxCrestNameLen {
			return nil, validationErr("wildCard.crests[%d].name exceeds %d characters", i, models.MaxCrestNameLen)
		}
		if utf8.RuneCountInString(c.Caption) > models.MaxCrestCaptionLen {
			return nil, validationErr("wildCard.crests[%d].caption exceeds %d characters", i, models.MaxCrestCaptionLen)
		}
		if c.AccentColor == "" {
			c.AccentColor = "#38bdf8"
		}
		if !hexColorRe.MatchString(c.AccentColor) {
			return nil, validationErr("wildCard.crests[%d].accentColor %q must be a 6-digit hex color (#RRGGBB)", i, c.AccentColor)
		}
		c.AccentColor = strings.ToLower(c.AccentColor)
	}

	assetIDs := make([]int, 0, len(assetSet))
	for id := range assetSet {
		assetIDs = append(assetIDs, id)
	}
	sort.Ints(assetIDs)
	return assetIDs, nil
}

func resolveAssetURLs(assetID string, assetMap map[int]NarrativeAssetMediaPaths) (string, string) {
	if assetID == "" || len(assetMap) == 0 {
		return "", ""
	}
	aid, err := strconv.Atoi(assetID)
	if err != nil || aid <= 0 {
		return "", ""
	}
	entry, ok := assetMap[aid]
	if !ok {
		return "", ""
	}
	thumb := entry.ThumbnailPath
	if thumb == "" {
		thumb = entry.FilePath
	}
	return entry.FilePath, thumb
}

// BuildPublicLoginShowcase returns a copy filtered to enabled items, sorted by sortOrder,
// with each assetId resolved to its narrative asset public URLs.
func BuildPublicLoginShowcase(cfg models.LoginShowcaseConfig, assetMap map[int]NarrativeAssetMediaPaths) models.LoginShowcaseConfig {
	fallbackImgURL, _ := resolveAssetURLs(cfg.WildCard.FallbackAssetID, assetMap)
	out := models.LoginShowcaseConfig{
		IssueLabel:  cfg.IssueLabel,
		MastheadTag: cfg.MastheadTag,
		UpdatedAt:   cfg.UpdatedAt,
		HeroSlides:  make([]models.LoginHeroSlide, 0, len(cfg.HeroSlides)),
		WildCard: models.LoginWildCardConfig{
			Title:            cfg.WildCard.Title,
			FallbackAssetID:  cfg.WildCard.FallbackAssetID,
			FallbackImageURL: fallbackImgURL,
			Crests:           make([]models.LoginCrestItem, 0, len(cfg.WildCard.Crests)),
		},
	}

	for _, s := range cfg.HeroSlides {
		if !s.Enabled {
			continue
		}
		s.ImageURL, s.ThumbnailURL = resolveAssetURLs(s.AssetID, assetMap)
		out.HeroSlides = append(out.HeroSlides, s)
	}
	sort.SliceStable(out.HeroSlides, func(i, j int) bool {
		return out.HeroSlides[i].SortOrder < out.HeroSlides[j].SortOrder
	})

	for _, c := range cfg.WildCard.Crests {
		if !c.Enabled {
			continue
		}
		c.ImageURL, c.ThumbnailURL = resolveAssetURLs(c.AssetID, assetMap)
		out.WildCard.Crests = append(out.WildCard.Crests, c)
	}
	sort.SliceStable(out.WildCard.Crests, func(i, j int) bool {
		return out.WildCard.Crests[i].SortOrder < out.WildCard.Crests[j].SortOrder
	})

	return out
}

// BuildAdminLoginShowcase returns a copy with all slides & crests (enabled and disabled)
// sorted by sortOrder and hydrated with preview URLs.
func BuildAdminLoginShowcase(cfg models.LoginShowcaseConfig, assetMap map[int]NarrativeAssetMediaPaths) models.LoginShowcaseConfig {
	fallbackImgURL, _ := resolveAssetURLs(cfg.WildCard.FallbackAssetID, assetMap)
	out := models.LoginShowcaseConfig{
		IssueLabel:  cfg.IssueLabel,
		MastheadTag: cfg.MastheadTag,
		UpdatedAt:   cfg.UpdatedAt,
		Version:     cfg.Version,
		HeroSlides:  make([]models.LoginHeroSlide, 0, len(cfg.HeroSlides)),
		WildCard: models.LoginWildCardConfig{
			Title:            cfg.WildCard.Title,
			FallbackAssetID:  cfg.WildCard.FallbackAssetID,
			FallbackImageURL: fallbackImgURL,
			Crests:           make([]models.LoginCrestItem, 0, len(cfg.WildCard.Crests)),
		},
	}

	for _, s := range cfg.HeroSlides {
		s.ImageURL, s.ThumbnailURL = resolveAssetURLs(s.AssetID, assetMap)
		out.HeroSlides = append(out.HeroSlides, s)
	}
	sort.SliceStable(out.HeroSlides, func(i, j int) bool {
		return out.HeroSlides[i].SortOrder < out.HeroSlides[j].SortOrder
	})

	for _, c := range cfg.WildCard.Crests {
		c.ImageURL, c.ThumbnailURL = resolveAssetURLs(c.AssetID, assetMap)
		out.WildCard.Crests = append(out.WildCard.Crests, c)
	}
	sort.SliceStable(out.WildCard.Crests, func(i, j int) bool {
		return out.WildCard.Crests[i].SortOrder < out.WildCard.Crests[j].SortOrder
	})

	return out
}

func collectReferencedAssetIDs(cfg models.LoginShowcaseConfig) []int {
	seen := make(map[int]struct{})
	if aid, err := strconv.Atoi(strings.TrimSpace(cfg.WildCard.FallbackAssetID)); err == nil && aid > 0 {
		seen[aid] = struct{}{}
	}
	for _, s := range cfg.HeroSlides {
		if aid, err := strconv.Atoi(strings.TrimSpace(s.AssetID)); err == nil && aid > 0 {
			seen[aid] = struct{}{}
		}
	}
	for _, c := range cfg.WildCard.Crests {
		if aid, err := strconv.Atoi(strings.TrimSpace(c.AssetID)); err == nil && aid > 0 {
			seen[aid] = struct{}{}
		}
	}
	out := make([]int, 0, len(seen))
	for id := range seen {
		out = append(out, id)
	}
	sort.Ints(out)
	return out
}

func fetchNarrativeAssetPathsByIDs(ids []int) (map[int]NarrativeAssetMediaPaths, error) {
	result := make(map[int]NarrativeAssetMediaPaths, len(ids))
	if len(ids) == 0 {
		return result, nil
	}
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}

	rows, err := Conn.Query(`
		SELECT id, category, file_path, COALESCE(thumbnail_path, '')
		FROM narrative_assets
		WHERE id = ANY($1)
		  AND is_published = TRUE
	`, pq.Array(ids))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var id int
		var entry NarrativeAssetMediaPaths
		if err := rows.Scan(&id, &entry.Category, &entry.FilePath, &entry.ThumbnailPath); err != nil {
			return nil, err
		}
		result[id] = entry
	}
	return result, rows.Err()
}

// VerifyLoginShowcaseAssetsExist checks that every referenced assetId exists in narrative_assets
// and is an image category (backdrop or portrait).
func VerifyLoginShowcaseAssetsExist(ids []int) (map[int]NarrativeAssetMediaPaths, error) {
	if len(ids) == 0 {
		return map[int]NarrativeAssetMediaPaths{}, nil
	}
	found, err := fetchNarrativeAssetPathsByIDs(ids)
	if err != nil {
		return nil, err
	}
	for _, id := range ids {
		entry, ok := found[id]
		if !ok {
			return nil, validationErr("assetId %q was not found in media library", strconv.Itoa(id))
		}
		cat := strings.ToLower(strings.TrimSpace(entry.Category))
		if cat != "backdrop" && cat != "portrait" {
			return nil, validationErr("assetId %q must be an image asset (backdrop or portrait), got %q", strconv.Itoa(id), entry.Category)
		}
	}
	return found, nil
}

func loadLoginShowcaseFromDB() (models.LoginShowcaseConfig, map[int]NarrativeAssetMediaPaths, error) {
	if Conn == nil {
		return models.DefaultLoginShowcaseConfig(), map[int]NarrativeAssetMediaPaths{}, nil
	}

	var version int
	var rawJSON []byte
	var updatedAt time.Time

	err := Conn.QueryRow(`
		SELECT version, config_json, updated_at
		FROM login_showcase_config
		WHERE id = 1
	`).Scan(&version, &rawJSON, &updatedAt)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) || isUndefinedTableErr(err) {
			return models.DefaultLoginShowcaseConfig(), map[int]NarrativeAssetMediaPaths{}, nil
		}
		return models.LoginShowcaseConfig{}, map[int]NarrativeAssetMediaPaths{}, err
	}

	var cfg models.LoginShowcaseConfig
	if err := json.Unmarshal(rawJSON, &cfg); err != nil {
		return models.LoginShowcaseConfig{}, map[int]NarrativeAssetMediaPaths{}, fmt.Errorf("failed to decode login_showcase_config json: %w", err)
	}
	cfg.Version = version
	cfg.UpdatedAt = updatedAt.UTC().Format(time.RFC3339)

	ids := collectReferencedAssetIDs(cfg)
	assetMap, err := fetchNarrativeAssetPathsByIDs(ids)
	if err != nil {
		return models.LoginShowcaseConfig{}, map[int]NarrativeAssetMediaPaths{}, err
	}
	if assetMap == nil {
		assetMap = map[int]NarrativeAssetMediaPaths{}
	}
	return cfg, assetMap, nil
}

// LoadLoginShowcaseCache reads the singleton login_showcase_config row and resolves its
// referenced published narrative_assets URLs into the thread-safe in-memory cache.
// Gracefully falls back to compiled defaults if migration 048 has not been applied yet.
func LoadLoginShowcaseCache() error {
	loginShowcaseReloadMu.Lock()
	defer loginShowcaseReloadMu.Unlock()

	loginShowcaseMu.RLock()
	gen := loginShowcaseGen
	loginShowcaseMu.RUnlock()

	cfg, assetMap, err := loadLoginShowcaseFromDB()
	if err != nil {
		return err
	}

	commitLoginShowcaseCacheIfCurrent(gen, cfg, assetMap)
	return nil
}

func isUndefinedTableErr(err error) bool {
	var pqErr *pq.Error
	if errors.As(err, &pqErr) && pqErr.Code == "42P01" {
		return true
	}
	return strings.Contains(strings.ToLower(err.Error()), "does not exist")
}

func ensureLoginShowcaseCacheLoaded() (models.LoginShowcaseConfig, map[int]NarrativeAssetMediaPaths, error) {
	loginShowcaseMu.RLock()
	if loginShowcaseLoaded {
		cfg := loginShowcaseCached
		assets := cloneLoginShowcaseAssetMap(loginShowcaseAssetCached)
		loginShowcaseMu.RUnlock()
		return cfg, assets, nil
	}
	loginShowcaseMu.RUnlock()

	loginShowcaseReloadMu.Lock()
	defer loginShowcaseReloadMu.Unlock()

	loginShowcaseMu.RLock()
	if loginShowcaseLoaded {
		cfg := loginShowcaseCached
		assets := cloneLoginShowcaseAssetMap(loginShowcaseAssetCached)
		loginShowcaseMu.RUnlock()
		return cfg, assets, nil
	}
	gen := loginShowcaseGen
	loginShowcaseMu.RUnlock()

	cfg, assetMap, err := loadLoginShowcaseFromDB()
	if err != nil {
		return models.DefaultLoginShowcaseConfig(), map[int]NarrativeAssetMediaPaths{}, err
	}
	if assetMap == nil {
		assetMap = map[int]NarrativeAssetMediaPaths{}
	}

	commitLoginShowcaseCacheIfCurrent(gen, cfg, assetMap)
	return cfg, cloneLoginShowcaseAssetMap(assetMap), nil
}

// GetLoginShowcasePublic returns the enabled, sorted, URL-resolved public showcase payload.
func GetLoginShowcasePublic() (models.LoginShowcaseConfig, error) {
	cfg, assets, err := ensureLoginShowcaseCacheLoaded()
	if err != nil {
		return BuildPublicLoginShowcase(models.DefaultLoginShowcaseConfig(), nil), err
	}
	return BuildPublicLoginShowcase(cfg, assets), nil
}

// GetLoginShowcaseAdmin returns the full admin showcase config (including disabled items)
// with resolved preview URLs.
func GetLoginShowcaseAdmin() (models.LoginShowcaseConfig, error) {
	cfg, assets, err := ensureLoginShowcaseCacheLoaded()
	if err != nil {
		return BuildAdminLoginShowcase(models.DefaultLoginShowcaseConfig(), nil), err
	}
	return BuildAdminLoginShowcase(cfg, assets), nil
}

// UpsertLoginShowcaseConfig validates, verifies referenced media assets, persists to PostgreSQL,
// and refreshes the in-memory cache.
func UpsertLoginShowcaseConfig(cfg models.LoginShowcaseConfig) (models.LoginShowcaseConfig, error) {
	if Conn == nil {
		return models.LoginShowcaseConfig{}, errors.New("database connection is nil")
	}

	assetIDs, err := ValidateLoginShowcaseConfig(&cfg)
	if err != nil {
		return models.LoginShowcaseConfig{}, err
	}

	assetMap, err := VerifyLoginShowcaseAssetsExist(assetIDs)
	if err != nil {
		return models.LoginShowcaseConfig{}, err
	}

	// Store clean config_json without derived URL fields or DB-managed metadata.
	toStore := models.LoginShowcaseConfig{
		IssueLabel:  cfg.IssueLabel,
		MastheadTag: cfg.MastheadTag,
		HeroSlides:  cfg.HeroSlides,
		WildCard:    cfg.WildCard,
	}
	rawJSON, err := json.Marshal(toStore)
	if err != nil {
		return models.LoginShowcaseConfig{}, fmt.Errorf("failed to marshal login showcase config: %w", err)
	}

	var version int
	var updatedAt time.Time
	err = Conn.QueryRow(`
		INSERT INTO login_showcase_config (id, version, config_json, updated_at)
		VALUES (1, 1, $1::jsonb, NOW())
		ON CONFLICT (id) DO UPDATE SET
			version     = login_showcase_config.version + 1,
			config_json = EXCLUDED.config_json,
			updated_at  = NOW()
		RETURNING version, updated_at
	`, string(rawJSON)).Scan(&version, &updatedAt)
	if err != nil {
		return models.LoginShowcaseConfig{}, err
	}

	toStore.Version = version
	toStore.UpdatedAt = updatedAt.UTC().Format(time.RFC3339)

	loginShowcaseMu.Lock()
	loginShowcaseGen++
	loginShowcaseCached = toStore
	loginShowcaseAssetCached = cloneLoginShowcaseAssetMap(assetMap)
	loginShowcaseLoaded = true
	loginShowcaseMu.Unlock()

	return BuildAdminLoginShowcase(toStore, assetMap), nil
}

// ResetLoginShowcaseConfig restores the singleton row to the compiled default manifest.
func ResetLoginShowcaseConfig() (models.LoginShowcaseConfig, error) {
	return UpsertLoginShowcaseConfig(models.DefaultLoginShowcaseConfig())
}
