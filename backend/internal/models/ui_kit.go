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

// Allowed layout override region keys (6 canonical UI regions).
const (
	UiLayoutRegionCanopyFrame       = "canopy_frame"
	UiLayoutRegionPlayHubCards      = "play_hub_cards"
	UiLayoutRegionFleetDock         = "fleet_dock"
	UiLayoutRegionPilotBayCard      = "pilot_bay_card"
	UiLayoutRegionBarracksWorkspace = "barracks_workspace"
	UiLayoutRegionModals            = "modals"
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

// OrderedUiLayoutRegionKeys defines the canonical 6 UI layout override regions.
var OrderedUiLayoutRegionKeys = []string{
	UiLayoutRegionCanopyFrame,
	UiLayoutRegionPlayHubCards,
	UiLayoutRegionFleetDock,
	UiLayoutRegionPilotBayCard,
	UiLayoutRegionBarracksWorkspace,
	UiLayoutRegionModals,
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

// IsValidUiLayoutRegionKey reports whether key is one of the 6 canonical layout regions.
func IsValidUiLayoutRegionKey(key string) bool {
	switch key {
	case UiLayoutRegionCanopyFrame,
		UiLayoutRegionPlayHubCards,
		UiLayoutRegionFleetDock,
		UiLayoutRegionPilotBayCard,
		UiLayoutRegionBarracksWorkspace,
		UiLayoutRegionModals:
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

// UiLayoutRegionConfig stores optional bounded layout & dimension overrides for a single region.
// Pointer fields allow unset values to be omitted in JSON so CSS defaults stay intact.
type UiLayoutRegionConfig struct {
	MaxWidthPx       *int     `json:"maxWidthPx,omitempty"`
	HeightPx         *int     `json:"heightPx,omitempty"`
	SidePanelWidthPx *int     `json:"sidePanelWidthPx,omitempty"`
	SecondaryWidthPx *int     `json:"secondaryWidthPx,omitempty"`
	TopSectionPct    *int     `json:"topSectionPct,omitempty"`
	StickerSizePx    *int     `json:"stickerSizePx,omitempty"`
	RailRatio        *float64 `json:"railRatio,omitempty"`
	PaddingPx        *int     `json:"paddingPx,omitempty"`
	GapPx            *int     `json:"gapPx,omitempty"`
	OffsetXPx        *int     `json:"offsetXPx,omitempty"`
	OffsetYPx        *int     `json:"offsetYPx,omitempty"`
	Scale            *float64 `json:"scale,omitempty"`
}

func cloneIntPtr(p *int) *int {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func cloneFloat64Ptr(p *float64) *float64 {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

// Clone returns a deep copy of UiLayoutRegionConfig.
func (r UiLayoutRegionConfig) Clone() UiLayoutRegionConfig {
	return UiLayoutRegionConfig{
		MaxWidthPx:       cloneIntPtr(r.MaxWidthPx),
		HeightPx:         cloneIntPtr(r.HeightPx),
		SidePanelWidthPx: cloneIntPtr(r.SidePanelWidthPx),
		SecondaryWidthPx: cloneIntPtr(r.SecondaryWidthPx),
		TopSectionPct:    cloneIntPtr(r.TopSectionPct),
		StickerSizePx:    cloneIntPtr(r.StickerSizePx),
		RailRatio:        cloneFloat64Ptr(r.RailRatio),
		PaddingPx:        cloneIntPtr(r.PaddingPx),
		GapPx:            cloneIntPtr(r.GapPx),
		OffsetXPx:        cloneIntPtr(r.OffsetXPx),
		OffsetYPx:        cloneIntPtr(r.OffsetYPx),
		Scale:            cloneFloat64Ptr(r.Scale),
	}
}

// IsEmpty reports whether all override fields in this region are unset.
func (r UiLayoutRegionConfig) IsEmpty() bool {
	return r.MaxWidthPx == nil &&
		r.HeightPx == nil &&
		r.SidePanelWidthPx == nil &&
		r.SecondaryWidthPx == nil &&
		r.TopSectionPct == nil &&
		r.StickerSizePx == nil &&
		r.RailRatio == nil &&
		r.PaddingPx == nil &&
		r.GapPx == nil &&
		r.OffsetXPx == nil &&
		r.OffsetYPx == nil &&
		r.Scale == nil
}

// UiKitConfig represents a modular UI kit profile, its configured slots, and layout overrides.
type UiKitConfig struct {
	ID              int64                           `json:"id"`
	Slug            string                          `json:"slug"`
	Name            string                          `json:"name"`
	IsActive        bool                            `json:"isActive"`
	CreatedAt       string                          `json:"createdAt,omitempty"`
	UpdatedAt       string                          `json:"updatedAt,omitempty"`
	Slots           map[string]UiKitSlotConfig      `json:"slots"`
	LayoutOverrides map[string]UiLayoutRegionConfig `json:"layoutOverrides"`
}

// CreateUiKitRequest is the payload for POST /api/admin/ui-kits.
type CreateUiKitRequest struct {
	Name        string `json:"name"`
	Slug        string `json:"slug,omitempty"`
	SourceKitID int64  `json:"sourceKitId,omitempty"`
}

// SaveUiKitRequest is the payload for PUT /api/admin/ui-kits/{id}.
type SaveUiKitRequest struct {
	Name            string                          `json:"name"`
	Slots           map[string]UiKitSlotConfig      `json:"slots"`
	LayoutOverrides map[string]UiLayoutRegionConfig `json:"layoutOverrides,omitempty"`
}

// DefaultActiveUiKit returns the fallback payload when no kit is active in PostgreSQL.
func DefaultActiveUiKit() UiKitConfig {
	return UiKitConfig{
		ID:              0,
		Slug:            "industrial-default",
		Name:            "Industrial Gunmetal (Default)",
		IsActive:        true,
		Slots:           map[string]UiKitSlotConfig{},
		LayoutOverrides: map[string]UiLayoutRegionConfig{},
	}
}

// Clone returns a deep copy of UiKitConfig so callers cannot mutate cached maps.
func (k UiKitConfig) Clone() UiKitConfig {
	out := k
	out.Slots = make(map[string]UiKitSlotConfig, len(k.Slots))
	for key, slot := range k.Slots {
		out.Slots[key] = slot
	}
	out.LayoutOverrides = make(map[string]UiLayoutRegionConfig, len(k.LayoutOverrides))
	for key, reg := range k.LayoutOverrides {
		out.LayoutOverrides[key] = reg.Clone()
	}
	return out
}
