package models

import (
	"strings"
	"time"
)

// SPACosmeticItem represents a database-driven cosmetic skin, livery, trail, or shield preset.
// Monetary prices are strictly stored in BIGINT/int64 minor units (cents), and WireID maps 1:1
// to FlatBuffers uint16 (0 reserved for default / unequipped).
type SPACosmeticItem struct {
	ID           int       `json:"id"`
	Slug         string    `json:"slug"`
	WireID       uint16    `json:"wireId"`
	Category     string    `json:"category"` // "skin" | "livery" | "trail" | "shield"
	DisplayName  string    `json:"displayName"`
	Description  string    `json:"description"`
	Rarity       string    `json:"rarity"` // "common" | "rare" | "epic" | "legendary"
	UnitType     string    `json:"unitType"`
	PriceCents   int64     `json:"priceCents"`
	PrimaryHex   string    `json:"primaryHex"`
	SecondaryHex string    `json:"secondaryHex"`
	EmissiveHex  string    `json:"emissiveHex"`
	TrailHex     string    `json:"trailHex"`
	ShieldHex    string    `json:"shieldHex"`
	GlbAssetURL  string    `json:"glbAssetUrl"`
	IsActive     bool      `json:"isActive"`
	SortOrder    int       `json:"sortOrder"`
	UpdatedAt    time.Time `json:"updatedAt"`
}

// SPACosmeticLoadout holds compact uint16 cosmetic wire IDs (0 = default/none) for a unit or seat.
type SPACosmeticLoadout struct {
	SkinWireID   uint16 `json:"skinWireId"`
	LiveryWireID uint16 `json:"liveryWireId"`
	TrailWireID  uint16 `json:"trailWireId"`
	ShieldWireID uint16 `json:"shieldWireId"`
}

// SPAPlayerCosmeticsSnapshot caches a player's cosmetic entitlements and equipped loadouts
// in memory so the 60Hz arena tick never runs synchronous SQL queries.
type SPAPlayerCosmeticsSnapshot struct {
	PlayerID       int                           `json:"playerId"`
	OwnedWireIDs   map[uint16]bool               `json:"ownedWireIds"`
	LoadoutsByUnit map[string]SPACosmeticLoadout `json:"loadoutsByUnit"`
	LoadedAt       time.Time                     `json:"loadedAt"`
}

// SPACosmeticKitExtendedFX holds all v2 hull, decal, weathering, holographic shield crest,
// thruster, projectile, death FX, and collector card parameters persisted in sp_cosmetic_kits.extended_fx JSONB.
type SPACosmeticKitExtendedFX struct {
	// Hull Multi-Zone, Pattern Transform, Weathering & Procedural Decals
	TertiaryHex       string  `json:"tertiaryHex"`
	PaintOpacity      float32 `json:"paintOpacity"`      // 0.0..1.0 (default 0.82)
	PatternAngleDeg   float32 `json:"patternAngleDeg"`   // -180..180
	PatternOffsetX    float32 `json:"patternOffsetX"`    // -1.0..1.0
	PatternOffsetY    float32 `json:"patternOffsetY"`    // -1.0..1.0
	PatternContrast   float32 `json:"patternContrast"`   // 0.25..3.0 (default 1.0)
	PatternInvert     bool    `json:"patternInvert"`
	GrimeAmount       float32 `json:"grimeAmount"`       // 0.0..1.0
	ScorchAmount      float32 `json:"scorchAmount"`      // 0.0..1.0
	WearTintMode      int16   `json:"wearTintMode"`      // 0=RawSteel, 1=BurntCarbon, 2=GoldKintsugi, 3=PlasmaBurn
	DecalType         int16   `json:"decalType"`         // 0=None, 1=AceStar, 2=TwinChevrons, 3=CorsairSkull, 4=Lightning, 5=WingStripes, 6=SharkMouth, 7=Reticle, 8=Crown
	DecalScale        float32 `json:"decalScale"`        // 0.25..2.5 (default 1.0)
	DecalOffsetY      float32 `json:"decalOffsetY"`      // -0.45..0.45
	DecalColorHex     string  `json:"decalColorHex"`
	ClearcoatStrength float32 `json:"clearcoatStrength"` // 0.0..1.0

	// Shield FX v2 + Esports Holographic Team Crest Projection
	ShieldOpacity        float32 `json:"shieldOpacity"`        // 0.2..1.5 (default 1.0)
	ShieldRimThickness   float32 `json:"shieldRimThickness"`   // 0.4..2.5 (default 1.0)
	ShieldRotationSpeed  float32 `json:"shieldRotationSpeed"`  // -4.0..4.0 (default 1.0)
	ShieldImpactStyle    int16   `json:"shieldImpactStyle"`    // 0=Ring, 1=HexShatter, 2=ElectricArc
	ShieldCrestSource    string  `json:"shieldCrestSource"`    // "none" | "faction" | "custom"
	ShieldCrestAssetKey  string  `json:"shieldCrestAssetKey"`  // MinIO asset path when source == "custom"
	ShieldCrestMode      int16   `json:"shieldCrestMode"`      // 0=Off, 1=CenterDome, 2=WorldBanner, 3=ImpactFlare, 4=QuadrantSignets
	ShieldCrestColorMode int16   `json:"shieldCrestColorMode"` // 0=FactionHolo, 1=TeamFullColor, 2=EmissiveTint
	ShieldCrestScale     float32 `json:"shieldCrestScale"`     // 0.2..1.25 (default 0.62)
	ShieldCrestOpacity   float32 `json:"shieldCrestOpacity"`   // 0.0..1.0 (default 0.78)
	ShieldCrestScanlines float32 `json:"shieldCrestScanlines"` // 0.0..1.0 (default 0.45)
	ShieldCrestAngleDeg  float32 `json:"shieldCrestAngleDeg"`  // -180..180

	// Thruster Plume v2
	TrailFlicker   float32 `json:"trailFlicker"`   // 0.0..2.5 (default 1.0)
	TrailCoreRatio float32 `json:"trailCoreRatio"` // 0.15..0.9 (default 0.5)

	// Combat, Projectiles & Signature Death FX v2
	ProjStyle             int16   `json:"projStyle"`             // 0=Default, 1=HyperLance, 2=PlasmaOrb, 3=ArcLightning, 4=PhaseBlade, 5=GlitchBolt
	ProjScale             float32 `json:"projScale"`             // 0.5..2.0 (default 1.0)
	TracerLengthScale     float32 `json:"tracerLengthScale"`     // 0.4..2.5 (default 1.0)
	MuzzleStyle           int16   `json:"muzzleStyle"`           // 0=Default, 1=Starburst, 2=RingPulse, 3=PlasmaFlare
	DeathFxStyle          int16   `json:"deathFxStyle"`          // 0=ClassicFireball, 1=EmpNova, 2=SingularityImplosion, 3=CryoShatter, 4=DigitalDisintegration, 5=SupernovaRing
	ExplosionSecondaryHex string  `json:"explosionSecondaryHex"`

	// 4-Layer Pilot Collector Card v2
	CardShowTeamCrest   bool    `json:"cardShowTeamCrest"`
	CardCrestOpacity    float32 `json:"cardCrestOpacity"`    // 0.0..0.85 (default 0.22)
	CardPortraitRimGain float32 `json:"cardPortraitRimGain"` // 0.0..2.0 (default 1.0)
	CardSponsorTag      string  `json:"cardSponsorTag"`      // Optional short esports team/sponsor chyron (max 32 chars)
}

func DefaultSPACosmeticKitExtendedFX() SPACosmeticKitExtendedFX {
	return SPACosmeticKitExtendedFX{
		PaintOpacity:         0.82,
		PatternContrast:      1.0,
		DecalScale:           1.0,
		ShieldOpacity:        1.0,
		ShieldRimThickness:   1.0,
		ShieldRotationSpeed:  1.0,
		ShieldCrestSource:    "none",
		ShieldCrestMode:      0,
		ShieldCrestColorMode: 0,
		ShieldCrestScale:     0.62,
		ShieldCrestOpacity:   0.78,
		ShieldCrestScanlines: 0.45,
		TrailFlicker:         1.0,
		TrailCoreRatio:       0.5,
		ProjScale:            1.0,
		TracerLengthScale:    1.0,
		CardCrestOpacity:     0.22,
		CardPortraitRimGain:  1.0,
	}
}

func NormalizeSPACosmeticKitExtendedFX(fx SPACosmeticKitExtendedFX) SPACosmeticKitExtendedFX {
	clampF32 := func(v, minV, maxV float32) float32 {
		if v < minV {
			return minV
		}
		if v > maxV {
			return maxV
		}
		return v
	}
	clampI16 := func(v, minV, maxV int16) int16 {
		if v < minV {
			return minV
		}
		if v > maxV {
			return maxV
		}
		return v
	}

	fx.TertiaryHex = strings.TrimSpace(fx.TertiaryHex)
	fx.DecalColorHex = strings.TrimSpace(fx.DecalColorHex)
	fx.ShieldCrestAssetKey = strings.TrimSpace(fx.ShieldCrestAssetKey)
	fx.ExplosionSecondaryHex = strings.TrimSpace(fx.ExplosionSecondaryHex)
	fx.CardSponsorTag = strings.TrimSpace(fx.CardSponsorTag)
	if len(fx.CardSponsorTag) > 32 {
		fx.CardSponsorTag = fx.CardSponsorTag[:32]
	}

	fx.PaintOpacity = clampF32(fx.PaintOpacity, 0.0, 1.0)
	fx.PatternAngleDeg = clampF32(fx.PatternAngleDeg, -180.0, 180.0)
	fx.PatternOffsetX = clampF32(fx.PatternOffsetX, -1.0, 1.0)
	fx.PatternOffsetY = clampF32(fx.PatternOffsetY, -1.0, 1.0)
	if fx.PatternContrast <= 0 {
		fx.PatternContrast = 1.0
	}
	fx.PatternContrast = clampF32(fx.PatternContrast, 0.25, 3.0)
	fx.GrimeAmount = clampF32(fx.GrimeAmount, 0.0, 1.0)
	fx.ScorchAmount = clampF32(fx.ScorchAmount, 0.0, 1.0)
	fx.WearTintMode = clampI16(fx.WearTintMode, 0, 3)
	fx.DecalType = clampI16(fx.DecalType, 0, 8)
	if fx.DecalScale <= 0 {
		fx.DecalScale = 1.0
	}
	fx.DecalScale = clampF32(fx.DecalScale, 0.25, 2.5)
	fx.DecalOffsetY = clampF32(fx.DecalOffsetY, -0.45, 0.45)
	fx.ClearcoatStrength = clampF32(fx.ClearcoatStrength, 0.0, 1.0)

	if fx.ShieldOpacity <= 0 {
		fx.ShieldOpacity = 1.0
	}
	fx.ShieldOpacity = clampF32(fx.ShieldOpacity, 0.2, 1.5)
	if fx.ShieldRimThickness <= 0 {
		fx.ShieldRimThickness = 1.0
	}
	fx.ShieldRimThickness = clampF32(fx.ShieldRimThickness, 0.4, 2.5)
	fx.ShieldRotationSpeed = clampF32(fx.ShieldRotationSpeed, -4.0, 4.0)
	fx.ShieldImpactStyle = clampI16(fx.ShieldImpactStyle, 0, 2)

	switch strings.TrimSpace(strings.ToLower(fx.ShieldCrestSource)) {
	case "faction", "custom":
		fx.ShieldCrestSource = strings.TrimSpace(strings.ToLower(fx.ShieldCrestSource))
	default:
		fx.ShieldCrestSource = "none"
	}
	fx.ShieldCrestMode = clampI16(fx.ShieldCrestMode, 0, 4)
	fx.ShieldCrestColorMode = clampI16(fx.ShieldCrestColorMode, 0, 2)
	if fx.ShieldCrestScale <= 0 {
		fx.ShieldCrestScale = 0.62
	}
	fx.ShieldCrestScale = clampF32(fx.ShieldCrestScale, 0.2, 1.25)
	fx.ShieldCrestOpacity = clampF32(fx.ShieldCrestOpacity, 0.0, 1.0)
	fx.ShieldCrestScanlines = clampF32(fx.ShieldCrestScanlines, 0.0, 1.0)
	fx.ShieldCrestAngleDeg = clampF32(fx.ShieldCrestAngleDeg, -180.0, 180.0)

	fx.TrailFlicker = clampF32(fx.TrailFlicker, 0.0, 2.5)
	if fx.TrailCoreRatio <= 0 {
		fx.TrailCoreRatio = 0.5
	}
	fx.TrailCoreRatio = clampF32(fx.TrailCoreRatio, 0.15, 0.9)

	fx.ProjStyle = clampI16(fx.ProjStyle, 0, 5)
	if fx.ProjScale <= 0 {
		fx.ProjScale = 1.0
	}
	fx.ProjScale = clampF32(fx.ProjScale, 0.5, 2.0)
	if fx.TracerLengthScale <= 0 {
		fx.TracerLengthScale = 1.0
	}
	fx.TracerLengthScale = clampF32(fx.TracerLengthScale, 0.4, 2.5)
	fx.MuzzleStyle = clampI16(fx.MuzzleStyle, 0, 3)
	fx.DeathFxStyle = clampI16(fx.DeathFxStyle, 0, 5)

	fx.CardCrestOpacity = clampF32(fx.CardCrestOpacity, 0.0, 0.85)
	fx.CardPortraitRimGain = clampF32(fx.CardPortraitRimGain, 0.0, 2.0)
	return fx
}

// SPACosmeticKit represents a pilot- or AI-commander-bound signature cosmetic kit
// (hull PBR/livery, faction-locked shield FX + holographic team crest, thruster plume, combat FX, and 4-layer collector card).
type SPACosmeticKit struct {
	ID             int    `json:"id"`
	WireID         uint16 `json:"wireId"`
	Slug           string `json:"slug"`
	DisplayName    string `json:"displayName"`
	Rarity         string `json:"rarity"` // "common" | "rare" | "epic" | "legendary"
	TeamFactionKey string `json:"teamFactionKey"`

	// Hull & PBR Material Overrides
	PrimaryHex    string  `json:"primaryHex"`
	SecondaryHex  string  `json:"secondaryHex"`
	EmissiveHex   string  `json:"emissiveHex"`
	EmissiveGain  float32 `json:"emissiveGain"`
	RoughnessBias float32 `json:"roughnessBias"`
	MetallicBias  float32 `json:"metallicBias"`
	FinishMode    int16   `json:"finishMode"`  // 0..10
	PatternType   int16   `json:"patternType"` // 0..15 tactical, 16..35 procedural textile, 40..64 atlas textile
	PatternKey    string  `json:"patternKey"`  // Canonical textile/print key synced with PatternType
	PatternScale  float32 `json:"patternScale"`
	AnimSpeed     float32 `json:"animSpeed"`
	WearAmount    float32 `json:"wearAmount"`
	GlbAssetURL   string  `json:"glbAssetUrl"`

	// Shield FX (Primary RGB locked to Faction for IFF)
	ShieldPattern      int16   `json:"shieldPattern"` // 0..9
	ShieldHexScale     float32 `json:"shieldHexScale"`
	ShieldPulseSpeed   float32 `json:"shieldPulseSpeed"`
	ShieldFresnelPower float32 `json:"shieldFresnelPower"`
	ShieldImpactHex    string  `json:"shieldImpactHex"`

	// Thruster Plume FX
	TrailCoreHex     string  `json:"trailCoreHex"`
	TrailOuterHex    string  `json:"trailOuterHex"`
	TrailWidthScale  float32 `json:"trailWidthScale"`
	TrailLengthScale float32 `json:"trailLengthScale"`
	TrailStyle       int16   `json:"trailStyle"` // 0..9

	// Projectiles, Tracers & Combat FX
	ProjCoreHex  string `json:"projCoreHex"`
	ProjGlowHex  string `json:"projGlowHex"`
	TracerHex    string `json:"tracerHex"`
	MuzzleHex    string `json:"muzzleHex"`
	ExplosionHex string `json:"explosionHex"`

	// 4-Layer Pilot Collector Card Styling
	CardBgPreset      string  `json:"cardBgPreset"`
	CardBgHex1        string  `json:"cardBgHex1"`
	CardBgHex2        string  `json:"cardBgHex2"`
	CardOverlayPreset string  `json:"cardOverlayPreset"`
	CardFramePreset   string  `json:"cardFramePreset"`
	CardFoilIntensity float32 `json:"cardFoilIntensity"`

	// Extensible v2 GPU/FX & Holographic Shield Crest parameters (JSONB)
	ExtendedFX SPACosmeticKitExtendedFX `json:"extendedFx"`

	IsActive  bool      `json:"isActive"`
	DraftMeta
	CreatedAt time.Time `json:"createdAt,omitempty"`
	UpdatedAt time.Time `json:"updatedAt,omitempty"`
}

var spaCosmeticPatternTypeToKey = map[int16]string{
	// 0..15: Tactical & Sci-Fi (v1/v2)
	0:  "luma_split",
	1:  "racing_stripes",
	2:  "hazard_chevrons",
	3:  "splinter_camo",
	4:  "hex_armor",
	5:  "nose_to_tail_fade",
	6:  "energy_veins",
	7:  "holo_sheen",
	8:  "digital_tigerstripe",
	9:  "dazzle_naval",
	10: "circuit_traces",
	11: "carbon_twill",
	12: "damascus_swirls",
	13: "galaxy_portal",
	14: "industrial_stencil",
	15: "plasma_cracks",
	// 16..35: Procedural Textile & Print
	16: "gingham",
	17: "windowpane",
	18: "houndstooth",
	19: "stripes_hairline",
	20: "stripes_candy",
	21: "stripes_awning",
	22: "stripes_broken",
	23: "chevron",
	24: "herringbone",
	25: "bargello_flame",
	26: "greek_key",
	27: "honeycomb_hex",
	28: "trellis_lattice",
	29: "polka_dot",
	30: "ombre",
	31: "moire",
	32: "camouflage",
	33: "animal_spots",
	34: "animal_stripes",
	35: "animal_scales",
	// 40..64: Atlas-backed Textile & Print (TEXTURE_2D_ARRAY layer = patternType - 40)
	40: "tartan_plaid",
	41: "glen_plaid",
	42: "argyle",
	43: "harlequin",
	44: "ogee",
	45: "quatrefoil",
	46: "paisley",
	47: "ditsy_floral",
	48: "jacobean",
	49: "toile",
	50: "chinoiserie",
	51: "chintz",
	52: "medallion",
	53: "fleur_de_lis",
	54: "damask",
	55: "brocade",
	56: "matelasse",
	57: "basketweave",
	58: "ikat",
	59: "batik",
	60: "kente",
	61: "kilim",
	62: "mudcloth",
	63: "nautical",
	64: "celestial",
}

var spaCosmeticPatternKeyToType = func() map[string]int16 {
	m := make(map[string]int16, len(spaCosmeticPatternTypeToKey)+4)
	for id, key := range spaCosmeticPatternTypeToKey {
		m[key] = id
	}
	// Friendly aliases from family names
	m["stripes_linear"] = 19
	m["animal_print"] = 33
	return m
}()

// ResolveSPACosmeticPattern canonicalizes (patternType, patternKey) in lockstep.
// When patternKey is non-empty and recognized, it takes precedence; otherwise patternType is validated
// and mapped to its canonical patternKey.
func ResolveSPACosmeticPattern(patternType int16, patternKey string) (int16, string) {
	normKey := strings.TrimSpace(strings.ToLower(patternKey))
	if normKey != "" {
		if id, ok := spaCosmeticPatternKeyToType[normKey]; ok {
			return id, spaCosmeticPatternTypeToKey[id]
		}
	}
	if canonical, ok := spaCosmeticPatternTypeToKey[patternType]; ok {
		return patternType, canonical
	}
	return 0, spaCosmeticPatternTypeToKey[0]
}

// NormalizeSPACosmeticKit clamps numeric bounds and canonicalizes enum fields to match
// the CHECK constraints of public.sp_cosmetic_kits (044 + 046 + 053 migrations).
func NormalizeSPACosmeticKit(k SPACosmeticKit) SPACosmeticKit {
	k.Slug = strings.TrimSpace(strings.ToLower(k.Slug))
	k.DisplayName = strings.TrimSpace(k.DisplayName)
	k.TeamFactionKey = strings.TrimSpace(strings.ToLower(k.TeamFactionKey))
	switch strings.TrimSpace(strings.ToLower(k.Rarity)) {
	case "common", "rare", "epic", "legendary":
		k.Rarity = strings.TrimSpace(strings.ToLower(k.Rarity))
	default:
		k.Rarity = "common"
	}

	k.PrimaryHex = strings.TrimSpace(k.PrimaryHex)
	k.SecondaryHex = strings.TrimSpace(k.SecondaryHex)
	k.EmissiveHex = strings.TrimSpace(k.EmissiveHex)
	k.GlbAssetURL = strings.TrimSpace(k.GlbAssetURL)
	k.ShieldImpactHex = strings.TrimSpace(k.ShieldImpactHex)
	k.TrailCoreHex = strings.TrimSpace(k.TrailCoreHex)
	k.TrailOuterHex = strings.TrimSpace(k.TrailOuterHex)
	k.ProjCoreHex = strings.TrimSpace(k.ProjCoreHex)
	k.ProjGlowHex = strings.TrimSpace(k.ProjGlowHex)
	k.TracerHex = strings.TrimSpace(k.TracerHex)
	k.MuzzleHex = strings.TrimSpace(k.MuzzleHex)
	k.ExplosionHex = strings.TrimSpace(k.ExplosionHex)
	k.CardBgHex1 = strings.TrimSpace(k.CardBgHex1)
	k.CardBgHex2 = strings.TrimSpace(k.CardBgHex2)

	clampF32 := func(v, minV, maxV float32) float32 {
		if v < minV {
			return minV
		}
		if v > maxV {
			return maxV
		}
		return v
	}
	clampI16 := func(v, minV, maxV int16) int16 {
		if v < minV {
			return minV
		}
		if v > maxV {
			return maxV
		}
		return v
	}

	k.EmissiveGain = clampF32(k.EmissiveGain, 0.0, 8.0)
	k.RoughnessBias = clampF32(k.RoughnessBias, -0.50, 0.50)
	k.MetallicBias = clampF32(k.MetallicBias, -0.50, 0.50)
	k.FinishMode = clampI16(k.FinishMode, 0, 10)
	k.PatternType, k.PatternKey = ResolveSPACosmeticPattern(k.PatternType, k.PatternKey)
	if k.PatternScale <= 0 {
		k.PatternScale = 1.0
	}
	k.PatternScale = clampF32(k.PatternScale, 0.05, 16.0)
	k.AnimSpeed = clampF32(k.AnimSpeed, 0.0, 10.0)
	k.WearAmount = clampF32(k.WearAmount, 0.0, 1.0)

	k.ShieldPattern = clampI16(k.ShieldPattern, 0, 9)
	if k.ShieldHexScale <= 0 {
		k.ShieldHexScale = 1.0
	}
	k.ShieldHexScale = clampF32(k.ShieldHexScale, 0.05, 16.0)
	k.ShieldPulseSpeed = clampF32(k.ShieldPulseSpeed, 0.0, 10.0)
	if k.ShieldFresnelPower <= 0 {
		k.ShieldFresnelPower = 2.4
	}
	k.ShieldFresnelPower = clampF32(k.ShieldFresnelPower, 0.25, 8.0)

	if k.TrailWidthScale <= 0 {
		k.TrailWidthScale = 1.0
	}
	k.TrailWidthScale = clampF32(k.TrailWidthScale, 0.05, 4.0)
	if k.TrailLengthScale <= 0 {
		k.TrailLengthScale = 1.0
	}
	k.TrailLengthScale = clampF32(k.TrailLengthScale, 0.05, 4.0)
	k.TrailStyle = clampI16(k.TrailStyle, 0, 9)

	switch strings.TrimSpace(strings.ToLower(k.CardBgPreset)) {
	case "nebula", "starfield", "hex_grid", "sunburst", "vortex", "alloy",
		"warp_tunnel", "circuit_grid", "solar_eclipse", "shattered_glass",
		"blueprint", "cyber_horizon":
		k.CardBgPreset = strings.TrimSpace(strings.ToLower(k.CardBgPreset))
	default:
		k.CardBgPreset = "nebula"
	}
	switch strings.TrimSpace(strings.ToLower(k.CardOverlayPreset)) {
	case "none", "holo_foil", "scanlines", "embers", "crackle", "scratched_glass",
		"matrix_rain", "prism_sheen", "electric_border", "floating_sparks":
		k.CardOverlayPreset = strings.TrimSpace(strings.ToLower(k.CardOverlayPreset))
	default:
		k.CardOverlayPreset = "none"
	}
	switch strings.TrimSpace(strings.ToLower(k.CardFramePreset)) {
	case "standard", "rare_anodized", "epic_gilded", "legendary_animated",
		"esports_championship", "stealth_carbon", "crystalline_prism", "hazard_industrial":
		k.CardFramePreset = strings.TrimSpace(strings.ToLower(k.CardFramePreset))
	default:
		k.CardFramePreset = "standard"
	}
	k.CardFoilIntensity = clampF32(k.CardFoilIntensity, 0.0, 1.0)
	k.ExtendedFX = NormalizeSPACosmeticKitExtendedFX(k.ExtendedFX)
	return k
}
