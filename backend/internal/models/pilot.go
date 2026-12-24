package models

import (
	"encoding/json"
	"time"
)

// PilotRank mirrors public.spa_pilot_ranks (100% DB-driven rank hierarchy & caps).
type PilotRank struct {
	RankSlug            string    `json:"rankSlug"`
	DisplayName         string    `json:"displayName"`
	Abbreviation        string    `json:"abbreviation"`
	RankOrder           int16     `json:"rankOrder"`
	BrainLayer          string    `json:"brainLayer"`
	ChainTierGroup      string    `json:"chainTierGroup"`
	MaxPerSquad         int16     `json:"maxPerSquad"`
	MaxPerBattalion     *int16    `json:"maxPerBattalion,omitempty"`
	MaxPerFleet         *int16    `json:"maxPerFleet,omitempty"`
	CanPilotCommandShip  bool      `json:"canPilotCommandShip"`
	IsAdmiralTier        bool      `json:"isAdmiralTier"`
	CanEvolveInto        bool      `json:"canEvolveInto"`
	SymbolKey            string    `json:"symbolKey"`
	AccentColor          string    `json:"accentColor"`
	AccentColorSecondary string    `json:"accentColorSecondary"`
	UpdatedAt            time.Time `json:"updatedAt,omitempty"`
}

// CatalogDoctrine mirrors public.spa_catalog_doctrines (tier-gated AI brain layer rules).
type CatalogDoctrine struct {
	DoctrineID          int                    `json:"doctrineId"`
	Slug                string                 `json:"slug"`
	DisplayName         string                 `json:"displayName"`
	Description         string                 `json:"description"`
	BrainLayer          string                 `json:"brainLayer"`
	MinRankOrder        int16                  `json:"minRankOrder"`
	IsEnsignDefault     bool                   `json:"isEnsignDefault"`
	IsDroneFallback     bool                   `json:"isDroneFallback"`
	Aggression          float64                `json:"aggression"`
	Caution             float64                `json:"caution"`
	CohesionWeight      float64                `json:"cohesionWeight"`
	DisengageHPPct      float64                `json:"disengageHpPct"`
	EngagementRangeMult float64                `json:"engagementRangeMult"`
	FlankAngleDeg       float64                `json:"flankAngleDeg"`
	SpacingPx           float64                `json:"spacingPx"`
	TargetPriority      string                 `json:"targetPriority"`
	TacticalManeuver    string                 `json:"tacticalManeuver"`
	MacroObjective      string                 `json:"macroObjective"`
	FormationShape      string                 `json:"formationShape"`
	FormationPlacement  string                 `json:"formationPlacement"`
	ExtraParams         map[string]interface{} `json:"extraParams,omitempty"`
	IsEnabled           bool                   `json:"isEnabled"`
	UpdatedAt           time.Time              `json:"updatedAt,omitempty"`
}

// CatalogSkill mirrors public.spa_catalog_skills (tier-gated active/triggered combat primitives).
type CatalogSkill struct {
	SkillID      int                `json:"skillId"`
	Slug         string             `json:"slug"`
	DisplayName  string             `json:"displayName"`
	Description  string             `json:"description"`
	MinRankOrder int16              `json:"minRankOrder"`
	TriggerType  string             `json:"triggerType"`
	ScopeType    string             `json:"scopeType"`
	EffectType   string             `json:"effectType"`
	ThresholdPct float64            `json:"thresholdPct"`
	Radius       float64            `json:"radius"`
	Magnitude    float64            `json:"magnitude"`
	DurationSec  float64            `json:"durationSec"`
	CooldownSec  float64            `json:"cooldownSec"`
	Modifiers    []UnitStatModifier `json:"modifiers"`
	IsEnabled    bool               `json:"isEnabled"`
	UpdatedAt    time.Time          `json:"updatedAt,omitempty"`
}

// CatalogPerk mirrors public.spa_catalog_perks (always-on passives, affinities, auras, CoC & fleet perks).
type CatalogPerk struct {
	PerkID                 int                `json:"perkId"`
	Slug                   string             `json:"slug"`
	DisplayName            string             `json:"displayName"`
	Description            string             `json:"description"`
	MinRankOrder           int16              `json:"minRankOrder"`
	PerkCategory           string             `json:"perkCategory"`
	RequiresPreferredClass bool               `json:"requiresPreferredClass"`
	RequiresFullChain      bool               `json:"requiresFullChain"`
	ScopeType              string             `json:"scopeType"`
	StatKey                string             `json:"statKey"`
	ModifierValue          float64            `json:"modifierValue"`
	Modifiers              []UnitStatModifier `json:"modifiers"`
	IsEnabled              bool               `json:"isEnabled"`
	UpdatedAt              time.Time          `json:"updatedAt,omitempty"`
}

// PilotProfile mirrors public.spa_pilots plus pre-joined ordered kit IDs.
type PilotProfile struct {
	PilotID                 int       `json:"pilotId"`
	Slug                    string    `json:"slug"`
	LoreCharacterGroup      string    `json:"loreCharacterGroup"`
	Name                    string    `json:"name"`
	Callsign                string    `json:"callsign"`
	Bio                     string    `json:"bio"`
	FactionSlug             string    `json:"factionSlug"`
	RankSlug                string    `json:"rankSlug"`
	PreferredUnitClass      string    `json:"preferredUnitClass"`
	FormationPlacementPref  string    `json:"formationPlacementPref"`
	CommandShipAuxCap       int16     `json:"commandShipAuxCap"`
	CommandShipAuxUnitClass string    `json:"commandShipAuxUnitClass"`
	PortraitAssetKey        string          `json:"portraitAssetKey"`
	PortraitFraming         json.RawMessage `json:"portraitFraming,omitempty"`
	BackgroundAssetKey      string          `json:"backgroundAssetKey"`
	CardFrameColor          string    `json:"cardFrameColor"`
	CardRailColor           string    `json:"cardRailColor"`
	CommsPackKey            string    `json:"commsPackKey"`
	CosmeticKitID           int       `json:"cosmeticKitId"`
	CosmeticKitWireID       uint16    `json:"cosmeticKitWireId"`
	IsStarter               bool      `json:"isStarter"`
	IsEnabled               bool      `json:"isEnabled"`
	DoctrineIDs             []int     `json:"doctrineIds"`
	SkillIDs                []int     `json:"skillIds"`
	PerkIDs                 []int     `json:"perkIds"`
	UpdatedAt               time.Time `json:"updatedAt,omitempty"`
}

// PilotEvoEdge mirrors public.spa_pilot_evo_trees (linear upward promotion edge).
type PilotEvoEdge struct {
	EvoID         int            `json:"evoId"`
	SourcePilotID int            `json:"sourcePilotId"`
	TargetPilotID int            `json:"targetPilotId"`
	DupeCost      int            `json:"dupeCost"`
	ResourceCosts map[string]int `json:"resourceCosts"`
	UpdatedAt     time.Time      `json:"updatedAt,omitempty"`
}

// PlayerFleetPilotSlot mirrors one row in public.spa_player_fleet_pilots.
type PlayerFleetPilotSlot struct {
	PlayerID       int       `json:"playerId"`
	BattalionIndex int16     `json:"battalionIndex"` // 1..2
	SquadSlot      int16     `json:"squadSlot"`      // 1..4
	ShipIndex      int16     `json:"shipIndex"`      // 0..4
	UnitClass      string    `json:"unitClass"`
	PilotID        int       `json:"pilotId"`
	UpdatedAt      time.Time `json:"updatedAt,omitempty"`
}

// PilotCatalogSnapshot is an immutable, thread-safe in-memory cache of the entire Pilot System.
// Hydrated once from PostgreSQL into SPACache so the 60Hz loop never queries the DB or parses JSONB.
type PilotCatalogSnapshot struct {
	RanksBySlug           map[string]PilotRank       `json:"ranksBySlug"`
	RanksOrdered          []PilotRank                `json:"ranksOrdered"`
	DoctrinesByID         map[int]CatalogDoctrine    `json:"doctrinesById"`
	DoctrinesBySlug       map[string]CatalogDoctrine `json:"doctrinesBySlug,omitempty"`
	EnsignDefaultsByLayer map[string]CatalogDoctrine `json:"ensignDefaultsByLayer"`
	SkillsByID            map[int]CatalogSkill       `json:"skillsById"`
	PerksByID             map[int]CatalogPerk        `json:"perksById"`
	PilotsByID            map[int]PilotProfile       `json:"pilotsById"`
	PilotsBySlug          map[string]int             `json:"pilotsBySlug"`
	EvoBySourceID         map[int]PilotEvoEdge       `json:"evoBySourceId"`
	EvoEdges              []PilotEvoEdge             `json:"evoEdges"`
}

// NewEmptyPilotCatalogSnapshot initializes all maps and slices to non-nil empty containers.
func NewEmptyPilotCatalogSnapshot() PilotCatalogSnapshot {
	return PilotCatalogSnapshot{
		RanksBySlug:           make(map[string]PilotRank),
		RanksOrdered:          make([]PilotRank, 0),
		DoctrinesByID:         make(map[int]CatalogDoctrine),
		DoctrinesBySlug:       make(map[string]CatalogDoctrine),
		EnsignDefaultsByLayer: make(map[string]CatalogDoctrine),
		SkillsByID:            make(map[int]CatalogSkill),
		PerksByID:             make(map[int]CatalogPerk),
		PilotsByID:            make(map[int]PilotProfile),
		PilotsBySlug:          make(map[string]int),
		EvoBySourceID:         make(map[int]PilotEvoEdge),
		EvoEdges:              make([]PilotEvoEdge, 0),
	}
}

// ClonePilotCatalogSnapshot returns a deep copy safe for per-room isolation.
func ClonePilotCatalogSnapshot(src PilotCatalogSnapshot) PilotCatalogSnapshot {
	dst := NewEmptyPilotCatalogSnapshot()

	for k, v := range src.RanksBySlug {
		dst.RanksBySlug[k] = clonePilotRank(v)
	}
	dst.RanksOrdered = make([]PilotRank, len(src.RanksOrdered))
	for i, r := range src.RanksOrdered {
		dst.RanksOrdered[i] = clonePilotRank(r)
	}
	for k, v := range src.DoctrinesByID {
		cp := cloneCatalogDoctrine(v)
		dst.DoctrinesByID[k] = cp
		if cp.Slug != "" {
			dst.DoctrinesBySlug[cp.Slug] = cp
		}
	}
	for k, v := range src.DoctrinesBySlug {
		if _, exists := dst.DoctrinesBySlug[k]; !exists {
			dst.DoctrinesBySlug[k] = cloneCatalogDoctrine(v)
		}
	}
	for k, v := range src.EnsignDefaultsByLayer {
		dst.EnsignDefaultsByLayer[k] = cloneCatalogDoctrine(v)
	}
	for k, v := range src.SkillsByID {
		cp := v
		cp.Modifiers = CloneUnitStatModifiers(v.Modifiers)
		dst.SkillsByID[k] = cp
	}
	for k, v := range src.PerksByID {
		cp := v
		cp.Modifiers = CloneUnitStatModifiers(v.Modifiers)
		dst.PerksByID[k] = cp
	}
	for k, v := range src.PilotsByID {
		cp := v
		if len(v.PortraitFraming) > 0 {
			cp.PortraitFraming = append(json.RawMessage(nil), v.PortraitFraming...)
		}
		cp.DoctrineIDs = make([]int, len(v.DoctrineIDs))
		copy(cp.DoctrineIDs, v.DoctrineIDs)
		cp.SkillIDs = make([]int, len(v.SkillIDs))
		copy(cp.SkillIDs, v.SkillIDs)
		cp.PerkIDs = make([]int, len(v.PerkIDs))
		copy(cp.PerkIDs, v.PerkIDs)
		dst.PilotsByID[k] = cp
	}
	for k, v := range src.PilotsBySlug {
		dst.PilotsBySlug[k] = v
	}
	dst.EvoEdges = make([]PilotEvoEdge, len(src.EvoEdges))
	for i, e := range src.EvoEdges {
		cp := clonePilotEvoEdge(e)
		dst.EvoEdges[i] = cp
		dst.EvoBySourceID[cp.SourcePilotID] = cp
	}
	return dst
}

func clonePilotRank(r PilotRank) PilotRank {
	cp := r
	if r.MaxPerBattalion != nil {
		v := *r.MaxPerBattalion
		cp.MaxPerBattalion = &v
	}
	if r.MaxPerFleet != nil {
		v := *r.MaxPerFleet
		cp.MaxPerFleet = &v
	}
	return cp
}

func cloneCatalogDoctrine(d CatalogDoctrine) CatalogDoctrine {
	cp := d
	if len(d.ExtraParams) > 0 {
		cp.ExtraParams = make(map[string]interface{}, len(d.ExtraParams))
		for k, v := range d.ExtraParams {
			cp.ExtraParams[k] = v
		}
	}
	return cp
}

func clonePilotEvoEdge(e PilotEvoEdge) PilotEvoEdge {
	cp := e
	cp.ResourceCosts = make(map[string]int, len(e.ResourceCosts))
	for k, v := range e.ResourceCosts {
		cp.ResourceCosts[k] = v
	}
	return cp
}

// --- Phase 5: CCG Economy, Packs, Inventory & Evolution Models ---

type PilotPackConfig struct {
	PackSlug            string         `json:"packSlug"`
	DisplayName         string         `json:"displayName"`
	Description         string         `json:"description"`
	PackMode            string         `json:"packMode"` // "curated" | "weighted_random" | "hybrid"
	CardsPerPack        int16          `json:"cardsPerPack"`
	RankWeightsJSON     map[string]int `json:"rankWeights"`
	GuaranteedPilotIDs  []int          `json:"guaranteedPilotIds"`
	GuaranteedRankSlug  string         `json:"guaranteedRankSlug,omitempty"`
	GuaranteedRankCount int16          `json:"guaranteedRankCount"`
	GuaranteedRankExact bool           `json:"guaranteedRankExact"`
	Tier1Grant          int            `json:"tier1Grant"`
	Tier2Grant          int            `json:"tier2Grant"`
	Tier3Grant          int            `json:"tier3Grant"`
	PriceCents          int64          `json:"priceCents"`
	IsShopListed        bool           `json:"isShopListed"`
	IsEnabled           bool           `json:"isEnabled"`
}

type PilotDismantleYield struct {
	RankSlug   string `json:"rankSlug"`
	Tier1Yield int    `json:"tier1Yield"`
	Tier2Yield int    `json:"tier2Yield"`
	Tier3Yield int    `json:"tier3Yield"`
}

type CraftingResourceBundle struct {
	Tier1 int64 `json:"tier1"`
	Tier2 int64 `json:"tier2"`
	Tier3 int64 `json:"tier3"`
}

type PlayerPilotInventory struct {
	PlayerID        int                            `json:"playerId"`
	OwnedCounts     map[int]int                    `json:"ownedCounts"`
	SlottedPilotIDs []int                          `json:"slottedPilotIds"`
	Resources       CraftingResourceBundle         `json:"resources"`
	Packs           map[string]int                 `json:"packs"`
	PackConfigs     []PilotPackConfig              `json:"packConfigs"`
	DismantleYields map[string]PilotDismantleYield `json:"dismantleYields"`
}

type PilotPackOpenResult struct {
	PackSlug       string                 `json:"packSlug"`
	PulledPilotIDs []int                  `json:"pulledPilotIds"`
	BonusResources CraftingResourceBundle `json:"bonusResources"`
	Inventory      PlayerPilotInventory   `json:"inventory"`
}

type PilotDismantleResult struct {
	PilotID          int                    `json:"pilotId"`
	Quantity         int                    `json:"quantity"`
	RemainingCount   int                    `json:"remainingCount"`
	GrantedResources CraftingResourceBundle `json:"grantedResources"`
	Inventory        PlayerPilotInventory   `json:"inventory"`
}

type PilotEvolutionResult struct {
	SourcePilotID       int                    `json:"sourcePilotId"`
	TargetPilotID       int                    `json:"targetPilotId"`
	ConsumedDupes       int                    `json:"consumedDupes"`
	ConsumedResources   CraftingResourceBundle `json:"consumedResources"`
	RemainingSourceCopy int                    `json:"remainingSourceCount"`
	NewTargetCount      int                    `json:"newTargetCount"`
	Inventory           PlayerPilotInventory   `json:"inventory"`
}

type AdminPilotGrantEntry struct {
	PilotID  int  `json:"pilotId"`
	Delta    int  `json:"delta,omitempty"`
	SetCount *int `json:"setCount,omitempty"`
}

type AdminPackGrantEntry struct {
	PackSlug string `json:"packSlug"`
	Delta    int    `json:"delta,omitempty"`
	SetCount *int   `json:"setCount,omitempty"`
}

type AdminPilotInventoryGrantRequest struct {
	PlayerID              int                    `json:"playerId"`
	PilotGrants           []AdminPilotGrantEntry `json:"pilotGrants,omitempty"`
	PackGrants            []AdminPackGrantEntry  `json:"packGrants,omitempty"`
	GrantAllEnabledPilots bool                   `json:"grantAllEnabledPilots,omitempty"`
	Tier1Delta            int64                  `json:"tier1Delta,omitempty"`
	Tier2Delta            int64                  `json:"tier2Delta,omitempty"`
	Tier3Delta            int64                  `json:"tier3Delta,omitempty"`
}
