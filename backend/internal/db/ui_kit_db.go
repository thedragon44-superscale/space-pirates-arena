package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/lib/pq"
	"space-pirates-arena-server/internal/models"
)

var (
	ErrUiKitValidation   = errors.New("invalid ui kit config")
	ErrUiKitNotFound     = errors.New("ui kit not found")
	ErrUiKitActiveDelete = errors.New("cannot delete the currently active ui kit")
	ErrUiKitConflict     = errors.New("ui kit slug already exists")
)

var (
	uiKitSlugSanitizeRe = regexp.MustCompile(`[^a-z0-9]+`)
	uiColorHexRe        = regexp.MustCompile(`^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$`)
	uiColorRgbaRe       = regexp.MustCompile(`^rgba?\([0-9.,\s%]+\)$`)
	uiElementIDRe       = regexp.MustCompile(`^[a-z0-9._:-]{1,96}$`)
)

var (
	uiKitMu           sync.RWMutex
	uiKitLoaded       bool
	uiKitActiveCached models.UiKitConfig
)

// InvalidateUiKitCache forces the next public read to reload from PostgreSQL.
func InvalidateUiKitCache() {
	uiKitMu.Lock()
	uiKitLoaded = false
	uiKitMu.Unlock()
}

func uiKitValidationErr(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrUiKitValidation, fmt.Sprintf(format, args...))
}

func slugifyUiKitName(input string) string {
	s := strings.ToLower(strings.TrimSpace(input))
	s = uiKitSlugSanitizeRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if len(s) > models.MaxUiKitSlugLen {
		s = strings.TrimRight(s[:models.MaxUiKitSlugLen], "-")
	}
	if s == "" {
		s = "ui-kit"
	}
	return s
}

func clampInt(v, minV, maxV int) int {
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}

func clampFloat64(v, minV, maxV float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return maxV
	}
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}

func clampIntPtr(p *int, minV, maxV int) *int {
	if p == nil {
		return nil
	}
	v := clampInt(*p, minV, maxV)
	return &v
}

func clampFloat64Ptr(p *float64, minV, maxV float64, precision float64) *float64 {
	if p == nil {
		return nil
	}
	v := clampFloat64(*p, minV, maxV)
	if precision > 0 {
		v = math.Round(v*precision) / precision
	}
	return &v
}

func isValidUiColorValue(val string) bool {
	return uiColorHexRe.MatchString(val) || uiColorRgbaRe.MatchString(val)
}

func maxWidthMinForRegion(regionKey string) int {
	switch regionKey {
	case models.UiLayoutRegionPilotBayCard:
		return 64
	case models.UiLayoutRegionCanopyFrame:
		return 120
	default:
		return 200
	}
}

func clampLayoutRegion(regionKey string, reg models.UiLayoutRegionConfig) models.UiLayoutRegionConfig {
	return models.UiLayoutRegionConfig{
		MaxWidthPx:       clampIntPtr(reg.MaxWidthPx, maxWidthMinForRegion(regionKey), 2400),
		HeightPx:         clampIntPtr(reg.HeightPx, 80, 1200),
		SidePanelWidthPx: clampIntPtr(reg.SidePanelWidthPx, 160, 480),
		SecondaryWidthPx: clampIntPtr(reg.SecondaryWidthPx, 160, 480),
		TopSectionPct:    clampIntPtr(reg.TopSectionPct, 30, 75),
		StickerSizePx:    clampIntPtr(reg.StickerSizePx, 24, 80),
		RailRatio:        clampFloat64Ptr(reg.RailRatio, 0.10, 0.35, 1000),
		PaddingPx:        clampIntPtr(reg.PaddingPx, 0, 64),
		GapPx:            clampIntPtr(reg.GapPx, 0, 48),
		OffsetXPx:        clampIntPtr(reg.OffsetXPx, -80, 80),
		OffsetYPx:        clampIntPtr(reg.OffsetYPx, -80, 80),
		Scale:            clampFloat64Ptr(reg.Scale, 0.85, 1.20, 100),
	}
}

// ValidateLayoutOverrides validates region keys and clamps every supplied non-nil numeric field.
func ValidateLayoutOverrides(raw map[string]models.UiLayoutRegionConfig) (map[string]models.UiLayoutRegionConfig, error) {
	out := make(map[string]models.UiLayoutRegionConfig)
	if raw == nil {
		return out, nil
	}
	for mapKey, reg := range raw {
		key := strings.TrimSpace(mapKey)
		if !models.IsValidUiLayoutRegionKey(key) {
			return nil, uiKitValidationErr("unknown layoutOverrides region %q", key)
		}
		clamped := clampLayoutRegion(key, reg)
		if !clamped.IsEmpty() {
			out[key] = clamped
		}
	}
	return out, nil
}

// ValidateThemeTokens validates whitelisted global color & bundled font tokens.
func ValidateThemeTokens(raw map[string]string) (map[string]string, error) {
	out := make(map[string]string)
	if raw == nil {
		return out, nil
	}
	for mapKey, rawVal := range raw {
		key := strings.TrimSpace(mapKey)
		val := strings.TrimSpace(rawVal)
		if models.IsValidUiThemeColorKey(key) {
			if val == "" {
				continue
			}
			if !isValidUiColorValue(val) {
				return nil, uiKitValidationErr("themeTokens[%q] invalid color %q", key, val)
			}
			out[key] = val
		} else if models.IsValidUiThemeFontKey(key) {
			if val == "" {
				continue
			}
			if !models.IsValidUiBundledFont(val) {
				return nil, uiKitValidationErr("themeTokens[%q] unsupported font %q", key, val)
			}
			out[key] = val
		} else {
			return nil, uiKitValidationErr("unknown themeTokens key %q", key)
		}
	}
	return out, nil
}

func validateOptionalColorPtr(field string, p *string) (*string, error) {
	if p == nil {
		return nil, nil
	}
	v := strings.TrimSpace(*p)
	if v == "" {
		return nil, nil
	}
	if !isValidUiColorValue(v) {
		return nil, uiKitValidationErr("%s invalid color %q", field, v)
	}
	return &v, nil
}

func clampFontWeightPtr(p *int) *int {
	if p == nil {
		return nil
	}
	w := *p
	// Snap to valid CSS weight steps 400..900
	switch {
	case w <= 450:
		w = 400
	case w <= 550:
		w = 500
	case w <= 650:
		w = 600
	case w <= 750:
		w = 700
	case w <= 850:
		w = 800
	default:
		w = 900
	}
	return &w
}

func validateElementOverride(uiID string, raw models.UiElementOverride) (models.UiElementOverride, error) {
	out := models.UiElementOverride{
		WidthPx:         clampIntPtr(raw.WidthPx, 40, 2400),
		MaxWidthPx:      clampIntPtr(raw.MaxWidthPx, 40, 2400),
		HeightPx:        clampIntPtr(raw.HeightPx, 24, 1600),
		MinHeightPx:     clampIntPtr(raw.MinHeightPx, 24, 1600),
		PaddingPx:       clampIntPtr(raw.PaddingPx, 0, 64),
		GapPx:           clampIntPtr(raw.GapPx, 0, 48),
		MarginTopPx:     clampIntPtr(raw.MarginTopPx, -48, 96),
		MarginBottomPx:  clampIntPtr(raw.MarginBottomPx, -48, 96),
		OffsetXPx:       clampIntPtr(raw.OffsetXPx, -400, 400),
		OffsetYPx:       clampIntPtr(raw.OffsetYPx, -400, 400),
		Scale:           clampFloat64Ptr(raw.Scale, 0.6, 1.5, 100),
		Order:           clampIntPtr(raw.Order, -20, 40),
		FontSizePx:      clampIntPtr(raw.FontSizePx, 9, 48),
		FontWeight:      clampFontWeightPtr(raw.FontWeight),
		LetterSpacingEm: clampFloat64Ptr(raw.LetterSpacingEm, -0.05, 0.35, 1000),
	}

	if raw.Hidden != nil && *raw.Hidden {
		t := true
		out.Hidden = &t
	}

	if raw.ColSpan != nil {
		cs := strings.ToLower(strings.TrimSpace(*raw.ColSpan))
		if cs != "" && cs != "auto" {
			switch cs {
			case "1", "2", "3", "4", "full":
				out.ColSpan = &cs
			default:
				return models.UiElementOverride{}, uiKitValidationErr("elementOverrides[%q].colSpan invalid %q", uiID, cs)
			}
		}
	}

	if raw.FontFamily != nil {
		ff := strings.ToLower(strings.TrimSpace(*raw.FontFamily))
		if ff != "" && ff != "inherit" {
			switch ff {
			case "display", "ui", "mono":
				out.FontFamily = &ff
			default:
				return models.UiElementOverride{}, uiKitValidationErr("elementOverrides[%q].fontFamily invalid %q", uiID, ff)
			}
		}
	}

	var err error
	if out.BackgroundColor, err = validateOptionalColorPtr(fmt.Sprintf("elementOverrides[%q].backgroundColor", uiID), raw.BackgroundColor); err != nil {
		return models.UiElementOverride{}, err
	}
	if out.BorderColor, err = validateOptionalColorPtr(fmt.Sprintf("elementOverrides[%q].borderColor", uiID), raw.BorderColor); err != nil {
		return models.UiElementOverride{}, err
	}
	if out.TextColor, err = validateOptionalColorPtr(fmt.Sprintf("elementOverrides[%q].textColor", uiID), raw.TextColor); err != nil {
		return models.UiElementOverride{}, err
	}

	return out, nil
}

// ValidateElementOverrides validates uiId keys, entry cap, and clamps all override values.
func ValidateElementOverrides(raw map[string]models.UiElementOverride) (map[string]models.UiElementOverride, error) {
	out := make(map[string]models.UiElementOverride)
	if raw == nil {
		return out, nil
	}
	if len(raw) > models.MaxUiKitElementEntries {
		return nil, uiKitValidationErr("elementOverrides exceeds maximum of %d entries", models.MaxUiKitElementEntries)
	}
	for mapKey, ov := range raw {
		id := strings.TrimSpace(mapKey)
		if !uiElementIDRe.MatchString(id) {
			return nil, uiKitValidationErr("invalid elementOverrides uiId %q", id)
		}
		validated, err := validateElementOverride(id, ov)
		if err != nil {
			return nil, err
		}
		if !validated.IsEmpty() {
			out[id] = validated
		}
	}
	return out, nil
}

func decodeLayoutOverridesJSON(raw []byte) map[string]models.UiLayoutRegionConfig {
	out := make(map[string]models.UiLayoutRegionConfig)
	if len(raw) == 0 {
		return out
	}
	var parsed map[string]models.UiLayoutRegionConfig
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return out
	}
	for key, reg := range parsed {
		if !models.IsValidUiLayoutRegionKey(key) {
			continue
		}
		clamped := clampLayoutRegion(key, reg)
		if !clamped.IsEmpty() {
			out[key] = clamped
		}
	}
	return out
}

func decodeThemeTokensJSON(raw []byte) map[string]string {
	out := make(map[string]string)
	if len(raw) == 0 {
		return out
	}
	var parsed map[string]string
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return out
	}
	validated, err := ValidateThemeTokens(parsed)
	if err != nil {
		// Lenient decode on read: keep valid entries even if a legacy key existed
		for k, v := range parsed {
			v = strings.TrimSpace(v)
			if v == "" {
				continue
			}
			if (models.IsValidUiThemeColorKey(k) && isValidUiColorValue(v)) ||
				(models.IsValidUiThemeFontKey(k) && models.IsValidUiBundledFont(v)) {
				out[k] = v
			}
		}
		return out
	}
	return validated
}

func decodeElementOverridesJSON(raw []byte) map[string]models.UiElementOverride {
	out := make(map[string]models.UiElementOverride)
	if len(raw) == 0 {
		return out
	}
	var parsed map[string]models.UiElementOverride
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return out
	}
	for id, ov := range parsed {
		if !uiElementIDRe.MatchString(id) {
			continue
		}
		if validated, err := validateElementOverride(id, ov); err == nil && !validated.IsEmpty() {
			out[id] = validated
		}
	}
	return out
}

func isUndefinedColumnErr(err error) bool {
	var pqErr *pq.Error
	if errors.As(err, &pqErr) && pqErr.Code == "42703" {
		return true
	}
	return strings.Contains(strings.ToLower(err.Error()), "column") &&
		strings.Contains(strings.ToLower(err.Error()), "does not exist")
}

// ValidateSaveUiKitRequest validates and normalizes a PUT /api/admin/ui-kits/{id} payload.
func ValidateSaveUiKitRequest(req *models.SaveUiKitRequest) error {
	if req == nil {
		return uiKitValidationErr("payload is required")
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		return uiKitValidationErr("name is required")
	}
	if utf8.RuneCountInString(req.Name) > models.MaxUiKitNameLen {
		return uiKitValidationErr("name exceeds %d characters", models.MaxUiKitNameLen)
	}

	normalized := make(map[string]models.UiKitSlotConfig, len(req.Slots))
	for mapKey, slot := range req.Slots {
		key := strings.TrimSpace(mapKey)
		if key == "" {
			key = strings.TrimSpace(slot.SlotKey)
		}
		if !models.IsValidUiKitSlotKey(key) {
			return uiKitValidationErr("unknown slotKey %q", key)
		}
		if slot.SlotKey != "" && strings.TrimSpace(slot.SlotKey) != key {
			return uiKitValidationErr("slotKey mismatch: map key %q != %q", key, slot.SlotKey)
		}

		slot.SlotKey = key
		slot.AssetURL = strings.TrimSpace(slot.AssetURL)
		if utf8.RuneCountInString(slot.AssetURL) > models.MaxUiKitAssetURLLen {
			return uiKitValidationErr("slots[%q].assetUrl exceeds %d characters", key, models.MaxUiKitAssetURLLen)
		}

		slot.SliceInsetPx = clampInt(slot.SliceInsetPx, models.MinUiKitSlicePx, models.MaxUiKitSlicePx)
		slot.Opacity = clampFloat64(slot.Opacity, 0.0, 1.0)

		slot.BlendMode = strings.ToLower(strings.TrimSpace(slot.BlendMode))
		if slot.BlendMode == "" {
			slot.BlendMode = "normal"
		}
		if !models.IsValidUiKitBlendMode(slot.BlendMode) {
			return uiKitValidationErr("slots[%q].blendMode %q must be normal, screen, overlay, or multiply", key, slot.BlendMode)
		}

		normalized[key] = slot
	}
	req.Slots = normalized

	if req.LayoutOverrides != nil {
		validatedLayouts, err := ValidateLayoutOverrides(req.LayoutOverrides)
		if err != nil {
			return err
		}
		req.LayoutOverrides = validatedLayouts
	}

	if req.ThemeTokens != nil {
		validatedTheme, err := ValidateThemeTokens(req.ThemeTokens)
		if err != nil {
			return err
		}
		req.ThemeTokens = validatedTheme
	}

	if req.ElementOverrides != nil {
		validatedElements, err := ValidateElementOverrides(req.ElementOverrides)
		if err != nil {
			return err
		}
		req.ElementOverrides = validatedElements
	}

	return nil
}

func fetchUiKitSlotsByKitIDs(kitIDs []int64) (map[int64]map[string]models.UiKitSlotConfig, error) {
	result := make(map[int64]map[string]models.UiKitSlotConfig, len(kitIDs))
	for _, id := range kitIDs {
		result[id] = make(map[string]models.UiKitSlotConfig)
	}
	if len(kitIDs) == 0 {
		return result, nil
	}

	rows, err := Conn.Query(`
		SELECT kit_id, slot_key, asset_url, slice_inset_px, opacity, blend_mode
		FROM public.ui_kit_slots
		WHERE kit_id = ANY($1)
	`, pq.Array(kitIDs))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var kitID int64
		var slot models.UiKitSlotConfig
		if err := rows.Scan(
			&kitID,
			&slot.SlotKey,
			&slot.AssetURL,
			&slot.SliceInsetPx,
			&slot.Opacity,
			&slot.BlendMode,
		); err != nil {
			return nil, err
		}
		if !models.IsValidUiKitSlotKey(slot.SlotKey) {
			continue
		}
		if _, ok := result[kitID]; !ok {
			result[kitID] = make(map[string]models.UiKitSlotConfig)
		}
		result[kitID][slot.SlotKey] = slot
	}
	return result, rows.Err()
}

func scanUiKitSingleRow(whereClause string, args ...any) (models.UiKitConfig, error) {
	var kit models.UiKitConfig
	var createdAt, updatedAt time.Time
	var layoutRaw, themeRaw, elementRaw []byte

	err := Conn.QueryRow(`
		SELECT id, slug, name, is_active,
		       COALESCE(layout_overrides, '{}'::jsonb),
		       COALESCE(theme_tokens, '{}'::jsonb),
		       COALESCE(element_overrides, '{}'::jsonb),
		       created_at, updated_at
		FROM public.ui_kits
		`+whereClause, args...).Scan(
		&kit.ID, &kit.Slug, &kit.Name, &kit.IsActive,
		&layoutRaw, &themeRaw, &elementRaw,
		&createdAt, &updatedAt,
	)
	if err != nil && isUndefinedColumnErr(err) {
		err = Conn.QueryRow(`
			SELECT id, slug, name, is_active,
			       COALESCE(layout_overrides, '{}'::jsonb),
			       created_at, updated_at
			FROM public.ui_kits
			`+whereClause, args...).Scan(
			&kit.ID, &kit.Slug, &kit.Name, &kit.IsActive,
			&layoutRaw, &createdAt, &updatedAt,
		)
	}
	if err != nil && isUndefinedColumnErr(err) {
		err = Conn.QueryRow(`
			SELECT id, slug, name, is_active, created_at, updated_at
			FROM public.ui_kits
			`+whereClause, args...).Scan(
			&kit.ID, &kit.Slug, &kit.Name, &kit.IsActive,
			&createdAt, &updatedAt,
		)
	}
	if err != nil {
		return models.UiKitConfig{}, err
	}

	kit.CreatedAt = createdAt.UTC().Format(time.RFC3339)
	kit.UpdatedAt = updatedAt.UTC().Format(time.RFC3339)
	kit.LayoutOverrides = decodeLayoutOverridesJSON(layoutRaw)
	kit.ThemeTokens = decodeThemeTokensJSON(themeRaw)
	kit.ElementOverrides = decodeElementOverridesJSON(elementRaw)
	return kit, nil
}

func fetchUiKitByID(kitID int64) (models.UiKitConfig, error) {
	kit, err := scanUiKitSingleRow("WHERE id = $1", kitID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return models.UiKitConfig{}, ErrUiKitNotFound
		}
		return models.UiKitConfig{}, err
	}

	slotsByKit, err := fetchUiKitSlotsByKitIDs([]int64{kit.ID})
	if err != nil {
		return models.UiKitConfig{}, err
	}
	kit.Slots = slotsByKit[kit.ID]
	if kit.Slots == nil {
		kit.Slots = make(map[string]models.UiKitSlotConfig)
	}
	return kit, nil
}

// LoadUiKitCache loads the active UI kit, slots, layout overrides, theme tokens,
// and element overrides into the thread-safe cache.
// Gracefully falls back to DefaultActiveUiKit if migrations 050-052 are not yet applied.
func LoadUiKitCache() error {
	if Conn == nil {
		uiKitMu.Lock()
		uiKitActiveCached = models.DefaultActiveUiKit()
		uiKitLoaded = true
		uiKitMu.Unlock()
		return nil
	}

	kit, err := scanUiKitSingleRow("WHERE is_active = TRUE LIMIT 1")
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) || isUndefinedTableErr(err) {
			uiKitMu.Lock()
			uiKitActiveCached = models.DefaultActiveUiKit()
			uiKitLoaded = true
			uiKitMu.Unlock()
			return nil
		}
		return err
	}

	slotsByKit, err := fetchUiKitSlotsByKitIDs([]int64{kit.ID})
	if err != nil {
		return err
	}
	kit.Slots = slotsByKit[kit.ID]
	if kit.Slots == nil {
		kit.Slots = make(map[string]models.UiKitSlotConfig)
	}

	uiKitMu.Lock()
	uiKitActiveCached = kit
	uiKitLoaded = true
	uiKitMu.Unlock()
	return nil
}

// GetActiveUiKitPublic returns the active UI kit from cache (or default fallback if none active).
func GetActiveUiKitPublic() (models.UiKitConfig, error) {
	uiKitMu.RLock()
	if uiKitLoaded {
		out := uiKitActiveCached.Clone()
		uiKitMu.RUnlock()
		return out, nil
	}
	uiKitMu.RUnlock()

	if err := LoadUiKitCache(); err != nil {
		return models.DefaultActiveUiKit(), err
	}

	uiKitMu.RLock()
	out := uiKitActiveCached.Clone()
	uiKitMu.RUnlock()
	return out, nil
}

// ListUiKitsAdmin lists all UI kits with slots, layout overrides, theme tokens, and element overrides.
func ListUiKitsAdmin() ([]models.UiKitConfig, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}

	schemaLevel := 2 // 2 = has theme+element+layout, 1 = has layout only, 0 = base
	rows, err := Conn.Query(`
		SELECT id, slug, name, is_active,
		       COALESCE(layout_overrides, '{}'::jsonb),
		       COALESCE(theme_tokens, '{}'::jsonb),
		       COALESCE(element_overrides, '{}'::jsonb),
		       created_at, updated_at
		FROM public.ui_kits
		ORDER BY is_active DESC, id ASC
	`)
	if err != nil && isUndefinedColumnErr(err) {
		schemaLevel = 1
		rows, err = Conn.Query(`
			SELECT id, slug, name, is_active,
			       COALESCE(layout_overrides, '{}'::jsonb),
			       created_at, updated_at
			FROM public.ui_kits
			ORDER BY is_active DESC, id ASC
		`)
	}
	if err != nil && isUndefinedColumnErr(err) {
		schemaLevel = 0
		rows, err = Conn.Query(`
			SELECT id, slug, name, is_active, created_at, updated_at
			FROM public.ui_kits
			ORDER BY is_active DESC, id ASC
		`)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	kits := make([]models.UiKitConfig, 0)
	ids := make([]int64, 0)
	for rows.Next() {
		var k models.UiKitConfig
		var createdAt, updatedAt time.Time
		var layoutRaw, themeRaw, elementRaw []byte
		switch schemaLevel {
		case 2:
			err = rows.Scan(&k.ID, &k.Slug, &k.Name, &k.IsActive, &layoutRaw, &themeRaw, &elementRaw, &createdAt, &updatedAt)
		case 1:
			err = rows.Scan(&k.ID, &k.Slug, &k.Name, &k.IsActive, &layoutRaw, &createdAt, &updatedAt)
		default:
			err = rows.Scan(&k.ID, &k.Slug, &k.Name, &k.IsActive, &createdAt, &updatedAt)
		}
		if err != nil {
			return nil, err
		}
		k.CreatedAt = createdAt.UTC().Format(time.RFC3339)
		k.UpdatedAt = updatedAt.UTC().Format(time.RFC3339)
		k.Slots = make(map[string]models.UiKitSlotConfig)
		k.LayoutOverrides = decodeLayoutOverridesJSON(layoutRaw)
		k.ThemeTokens = decodeThemeTokensJSON(themeRaw)
		k.ElementOverrides = decodeElementOverridesJSON(elementRaw)
		kits = append(kits, k)
		ids = append(ids, k.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	slotsByKit, err := fetchUiKitSlotsByKitIDs(ids)
	if err != nil {
		return nil, err
	}
	for i := range kits {
		if m, ok := slotsByKit[kits[i].ID]; ok {
			kits[i].Slots = m
		}
	}
	return kits, nil
}

// CreateUiKitAdmin creates a new UI kit, optionally cloning slots, layout_overrides,
// theme_tokens, and element_overrides from sourceKitId.
func CreateUiKitAdmin(req models.CreateUiKitRequest) (models.UiKitConfig, error) {
	if Conn == nil {
		return models.UiKitConfig{}, errors.New("database connection is nil")
	}

	name := strings.TrimSpace(req.Name)
	if name == "" {
		return models.UiKitConfig{}, uiKitValidationErr("name is required")
	}
	if utf8.RuneCountInString(name) > models.MaxUiKitNameLen {
		return models.UiKitConfig{}, uiKitValidationErr("name exceeds %d characters", models.MaxUiKitNameLen)
	}

	explicitSlug := strings.TrimSpace(req.Slug)
	baseSlug := slugifyUiKitName(name)
	if explicitSlug != "" {
		baseSlug = slugifyUiKitName(explicitSlug)
	}

	tx, err := Conn.Begin()
	if err != nil {
		return models.UiKitConfig{}, err
	}
	defer func() { _ = tx.Rollback() }()

	layoutJSON, themeJSON, elementJSON := "{}", "{}", "{}"
	if req.SourceKitID > 0 {
		var rawLayout, rawTheme, rawElement []byte
		err := tx.QueryRow(`
			SELECT COALESCE(layout_overrides, '{}'::jsonb),
			       COALESCE(theme_tokens, '{}'::jsonb),
			       COALESCE(element_overrides, '{}'::jsonb)
			FROM public.ui_kits
			WHERE id = $1
		`, req.SourceKitID).Scan(&rawLayout, &rawTheme, &rawElement)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return models.UiKitConfig{}, ErrUiKitNotFound
			}
			return models.UiKitConfig{}, err
		}
		if len(rawLayout) > 0 {
			layoutJSON = string(rawLayout)
		}
		if len(rawTheme) > 0 {
			themeJSON = string(rawTheme)
		}
		if len(rawElement) > 0 {
			elementJSON = string(rawElement)
		}
	}

	slug := baseSlug
	if explicitSlug == "" {
		for suffix := 2; suffix <= 99; suffix++ {
			var taken bool
			if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.ui_kits WHERE slug = $1)`, slug).Scan(&taken); err != nil {
				return models.UiKitConfig{}, err
			}
			if !taken {
				break
			}
			cand := fmt.Sprintf("%s-%d", baseSlug, suffix)
			if len(cand) > models.MaxUiKitSlugLen {
				cand = fmt.Sprintf("%s-%d", strings.TrimRight(baseSlug[:models.MaxUiKitSlugLen-4], "-"), suffix)
			}
			slug = cand
		}
	}

	var newID int64
	err = tx.QueryRow(`
		INSERT INTO public.ui_kits (slug, name, is_active, layout_overrides, theme_tokens, element_overrides, created_at, updated_at)
		VALUES ($1, $2, FALSE, $3::jsonb, $4::jsonb, $5::jsonb, NOW(), NOW())
		RETURNING id
	`, slug, name, layoutJSON, themeJSON, elementJSON).Scan(&newID)
	if err != nil {
		var pqErr *pq.Error
		if errors.As(err, &pqErr) && pqErr.Code == "23505" {
			return models.UiKitConfig{}, ErrUiKitConflict
		}
		return models.UiKitConfig{}, err
	}

	if req.SourceKitID > 0 {
		_, err = tx.Exec(`
			INSERT INTO public.ui_kit_slots (kit_id, slot_key, asset_url, slice_inset_px, opacity, blend_mode, updated_at)
			SELECT $1, slot_key, asset_url, slice_inset_px, opacity, blend_mode, NOW()
			FROM public.ui_kit_slots
			WHERE kit_id = $2
		`, newID, req.SourceKitID)
		if err != nil {
			return models.UiKitConfig{}, err
		}
	}

	if err := tx.Commit(); err != nil {
		return models.UiKitConfig{}, err
	}

	return fetchUiKitByID(newID)
}

// SaveUiKitAdmin updates a kit's name, any supplied JSONB override columns (preserving
// omitted nil columns), and upserts its validated slot rows.
func SaveUiKitAdmin(kitID int64, req models.SaveUiKitRequest) (models.UiKitConfig, error) {
	if Conn == nil {
		return models.UiKitConfig{}, errors.New("database connection is nil")
	}
	if err := ValidateSaveUiKitRequest(&req); err != nil {
		return models.UiKitConfig{}, err
	}

	tx, err := Conn.Begin()
	if err != nil {
		return models.UiKitConfig{}, err
	}
	defer func() { _ = tx.Rollback() }()

	setParts := []string{"name = $1", "updated_at = NOW()"}
	args := []any{req.Name}
	argIdx := 2

	if req.LayoutOverrides != nil {
		b, marshalErr := json.Marshal(req.LayoutOverrides)
		if marshalErr != nil {
			return models.UiKitConfig{}, fmt.Errorf("failed to marshal layout overrides: %w", marshalErr)
		}
		setParts = append(setParts, fmt.Sprintf("layout_overrides = $%d::jsonb", argIdx))
		args = append(args, string(b))
		argIdx++
	}
	if req.ThemeTokens != nil {
		b, marshalErr := json.Marshal(req.ThemeTokens)
		if marshalErr != nil {
			return models.UiKitConfig{}, fmt.Errorf("failed to marshal theme tokens: %w", marshalErr)
		}
		setParts = append(setParts, fmt.Sprintf("theme_tokens = $%d::jsonb", argIdx))
		args = append(args, string(b))
		argIdx++
	}
	if req.ElementOverrides != nil {
		b, marshalErr := json.Marshal(req.ElementOverrides)
		if marshalErr != nil {
			return models.UiKitConfig{}, fmt.Errorf("failed to marshal element overrides: %w", marshalErr)
		}
		setParts = append(setParts, fmt.Sprintf("element_overrides = $%d::jsonb", argIdx))
		args = append(args, string(b))
		argIdx++
	}

	args = append(args, kitID)
	updateSQL := fmt.Sprintf(
		"UPDATE public.ui_kits SET %s WHERE id = $%d RETURNING is_active",
		strings.Join(setParts, ", "),
		argIdx,
	)

	var isActive bool
	err = tx.QueryRow(updateSQL, args...).Scan(&isActive)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return models.UiKitConfig{}, ErrUiKitNotFound
		}
		return models.UiKitConfig{}, err
	}

	for _, key := range models.OrderedUiKitSlotKeys {
		slot, ok := req.Slots[key]
		if !ok {
			continue
		}
		_, err = tx.Exec(`
			INSERT INTO public.ui_kit_slots (kit_id, slot_key, asset_url, slice_inset_px, opacity, blend_mode, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, NOW())
			ON CONFLICT (kit_id, slot_key) DO UPDATE SET
				asset_url      = EXCLUDED.asset_url,
				slice_inset_px = EXCLUDED.slice_inset_px,
				opacity        = EXCLUDED.opacity,
				blend_mode     = EXCLUDED.blend_mode,
				updated_at     = NOW()
		`, kitID, slot.SlotKey, slot.AssetURL, slot.SliceInsetPx, slot.Opacity, slot.BlendMode)
		if err != nil {
			return models.UiKitConfig{}, err
		}
	}

	if err := tx.Commit(); err != nil {
		return models.UiKitConfig{}, err
	}

	updated, err := fetchUiKitByID(kitID)
	if err != nil {
		return models.UiKitConfig{}, err
	}

	if isActive {
		uiKitMu.Lock()
		uiKitActiveCached = updated.Clone()
		uiKitLoaded = true
		uiKitMu.Unlock()
	}
	return updated, nil
}

// ActivateUiKitAdmin atomically sets the target kit as the single active live UI kit.
func ActivateUiKitAdmin(kitID int64) (models.UiKitConfig, error) {
	if Conn == nil {
		return models.UiKitConfig{}, errors.New("database connection is nil")
	}

	tx, err := Conn.Begin()
	if err != nil {
		return models.UiKitConfig{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var exists bool
	if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM public.ui_kits WHERE id = $1)`, kitID).Scan(&exists); err != nil {
		return models.UiKitConfig{}, err
	}
	if !exists {
		return models.UiKitConfig{}, ErrUiKitNotFound
	}

	if _, err := tx.Exec(`UPDATE public.ui_kits SET is_active = FALSE WHERE is_active = TRUE`); err != nil {
		return models.UiKitConfig{}, err
	}
	if _, err := tx.Exec(`UPDATE public.ui_kits SET is_active = TRUE, updated_at = NOW() WHERE id = $1`, kitID); err != nil {
		return models.UiKitConfig{}, err
	}

	if err := tx.Commit(); err != nil {
		return models.UiKitConfig{}, err
	}

	activated, err := fetchUiKitByID(kitID)
	if err != nil {
		return models.UiKitConfig{}, err
	}

	uiKitMu.Lock()
	uiKitActiveCached = activated.Clone()
	uiKitLoaded = true
	uiKitMu.Unlock()
	return activated, nil
}

// DeleteUiKitAdmin deletes an inactive UI kit; rejects deletion of the active kit.
func DeleteUiKitAdmin(kitID int64) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}

	var isActive bool
	err := Conn.QueryRow(`SELECT is_active FROM public.ui_kits WHERE id = $1`, kitID).Scan(&isActive)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return ErrUiKitNotFound
		}
		return err
	}
	if isActive {
		return ErrUiKitActiveDelete
	}

	res, err := Conn.Exec(`DELETE FROM public.ui_kits WHERE id = $1 AND is_active = FALSE`, kitID)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return ErrUiKitActiveDelete
	}
	return nil
}
