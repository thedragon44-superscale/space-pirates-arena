package models

// Allowed modular UI kit slot keys (fixed 6 core slots).
const (
	UiKitSlotCanopyCornerStrut   = "canopy_corner_strut"
	UiKitSlotFrameCornerBracket  = "frame_corner_bracket"
	UiKitSlotPanelHeaderPlate    = "panel_header_plate"
	UiKitSlotButtonBezel9Slice   = "button_bezel_9slice"
	UiKitSlotWellBezel9Slice     = "well_bezel_9slice"
	UiKitSlotSurfaceMicroTexture = "surface_micro_texture"

	MaxUiKitNameLen     = 80
	MaxUiKitSlugLen     = 80
	MaxUiKitAssetURLLen = 1024
	MinUiKitSlicePx     = 0
	MaxUiKitSlicePx     = 128
)

// OrderedUiKitSlotKeys defines the canonical 6 UI kit slots.
var OrderedUiKitSlotKeys = []string{
	UiKitSlotCanopyCornerStrut,
	UiKitSlotFrameCornerBracket,
	UiKitSlotPanelHeaderPlate,
	UiKitSlotButtonBezel9Slice,
	UiKitSlotWellBezel9Slice,
	UiKitSlotSurfaceMicroTexture,
}

// IsValidUiKitSlotKey reports whether key is one of the 6 allowed UI kit slot keys.
func IsValidUiKitSlotKey(key string) bool {
	switch key {
	case UiKitSlotCanopyCornerStrut,
		UiKitSlotFrameCornerBracket,
		UiKitSlotPanelHeaderPlate,
		UiKitSlotButtonBezel9Slice,
		UiKitSlotWellBezel9Slice,
		UiKitSlotSurfaceMicroTexture:
		return true
	default:
		return false
	}
}

// IsValidUiKitBlendMode reports whether mode is an allowed CSS mix-blend-mode for UI kit slots.
func IsValidUiKitBlendMode(mode string) bool {
	switch mode {
	case "normal", "screen", "overlay", "multiply":
		return true
	default:
		return false
	}
}

// UiKitSlotConfig stores per-slot asset and 9-slice/opacity settings.
type UiKitSlotConfig struct {
	SlotKey      string  `json:"slotKey"`
	AssetURL     string  `json:"assetUrl"`
	SliceInsetPx int     `json:"sliceInsetPx"`
	Opacity      float64 `json:"opacity"`
	BlendMode    string  `json:"blendMode"`
}

// UiKitConfig represents a modular UI kit profile and its configured slots.
type UiKitConfig struct {
	ID        int64                      `json:"id"`
	Slug      string                     `json:"slug"`
	Name      string                     `json:"name"`
	IsActive  bool                       `json:"isActive"`
	CreatedAt string                     `json:"createdAt,omitempty"`
	UpdatedAt string                     `json:"updatedAt,omitempty"`
	Slots     map[string]UiKitSlotConfig `json:"slots"`
}

// CreateUiKitRequest is the payload for POST /api/admin/ui-kits.
type CreateUiKitRequest struct {
	Name        string `json:"name"`
	Slug        string `json:"slug,omitempty"`
	SourceKitID int64  `json:"sourceKitId,omitempty"`
}

// SaveUiKitRequest is the payload for PUT /api/admin/ui-kits/{id}.
type SaveUiKitRequest struct {
	Name  string                     `json:"name"`
	Slots map[string]UiKitSlotConfig `json:"slots"`
}

// DefaultActiveUiKit returns the fallback payload when no kit is active in PostgreSQL.
func DefaultActiveUiKit() UiKitConfig {
	return UiKitConfig{
		ID:       0,
		Slug:     "industrial-default",
		Name:     "Industrial Gunmetal (Default)",
		IsActive: true,
		Slots:    map[string]UiKitSlotConfig{},
	}
}

// Clone returns a deep copy of UiKitConfig so callers cannot mutate cached maps.
func (k UiKitConfig) Clone() UiKitConfig {
	out := k
	out.Slots = make(map[string]UiKitSlotConfig, len(k.Slots))
	for key, slot := range k.Slots {
		out.Slots[key] = slot
	}
	return out
}
