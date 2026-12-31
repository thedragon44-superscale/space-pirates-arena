package models

import (
	"encoding/json"
	"math"
	"strings"
	"time"
)

// PilotRank mirrors public.spa_pilot_ranks (100% DB-driven rank hierarchy & caps).
type PilotRank struct {
	RankSlug              string    `json:"rankSlug"`
	DisplayName           string    `json:"displayName"`
	Abbreviation          string    `json:"abbreviation"`
	RankOrder             int16     `json:"rankOrder"`
	BrainLayer            string    `json:"brainLayer"`
	ChainTierGroup        string    `json:"chainTierGroup"`
	CommandScope          string    `json:"commandScope"`
	AllowedDoctrineLayers []string  `json:"allowedDoctrineLayers"`
	MaxPerSquad           int16     `json:"maxPerSquad"`
	MaxPerBattalion       *int16    `json:"maxPerBattalion,omitempty"`
	MaxPerFleet           *int16    `json:"maxPerFleet,omitempty"`
	CanPilotCommandShip   bool      `json:"canPilotCommandShip"`
	IsAdmiralTier         bool      `json:"isAdmiralTier"`
	IsFlagshipOnly        bool      `json:"isFlagshipOnly"`
	CanEvolveInto         bool      `json:"canEvolveInto"`
	SymbolKey             string    `json:"symbolKey"`
	AccentColor           string    `json:"accentColor"`
	AccentColorSecondary  string    `json:"accentColorSecondary"`
	UpdatedAt             time.Time `json:"updatedAt,omitempty"`
}

// AllowsDoctrineLayer returns true when this rank is permitted to equip doctrines of the given brainLayer.
func (r PilotRank) AllowsDoctrineLayer(layer string) bool {
	for _, allowed := range r.AllowedDoctrineLayers {
		if allowed == layer {
			return true
		}
	}
	return false
}

// Canonical unified macro objectives (8 finite choices for Commanders & Admirals).
var ValidMacroObjectives = map[string]bool{
	"defend_ally_base":        true,
	"defend_ally_flagship":    true,
	"defend_ally_harvesters":  true,
	"attack_enemy_base":       true,
	"attack_enemy_flagship":   true,
	"attack_enemy_harvesters": true,
	"gatekeep_resource_node":  true,
	"combat_skirmish":         true,
}

// NormalizeMacroObjective maps legacy macro_objective aliases to the 8 unified canonical objectives.
func NormalizeMacroObjective(macro string) string {
	switch macro {
	case "defend_ally_base", "home_defense":
		return "defend_ally_base"
	case "defend_ally_flagship":
		return "defend_ally_flagship"
	case "defend_ally_harvesters", "escort_convoy", "economic_harvest":
		return "defend_ally_harvesters"
	case "attack_enemy_base", "base_siege":
		return "attack_enemy_base"
	case "attack_enemy_flagship", "flagship_spearhead":
		return "attack_enemy_flagship"
	case "attack_enemy_harvesters", "cargo_raid":
		return "attack_enemy_harvesters"
	case "gatekeep_resource_node", "map_control":
		return "gatekeep_resource_node"
	case "combat_skirmish", "balanced_skirmish":
		return "combat_skirmish"
	default:
		return "combat_skirmish"
	}
}

// IsTargetPriorityCompatibleWithMacro enforces Macro Sovereignty: Targeting doctrines may refine
// target selection within a Macro objective, but MUST NEVER contradict or hijack the active Macro.
func IsTargetPriorityCompatibleWithMacro(macroObjective, targetPriority string) bool {
	// Universal combat-refinement priorities work within any Macro perimeter/objective.
	switch targetPriority {
	case "", "nearest_threat", "lowest_hp", "highest_dps", "healers", "focus_leader_target":
		return true
	}
	switch NormalizeMacroObjective(macroObjective) {
	case "defend_ally_base", "defend_ally_flagship":
		return targetPriority == "ally_base_defense"
	case "defend_ally_harvesters":
		return targetPriority == "ally_harvester_escort"
	case "attack_enemy_base":
		return targetPriority == "enemy_base"
	case "attack_enemy_flagship":
		return targetPriority == "flagship"
	case "attack_enemy_harvesters", "gatekeep_resource_node":
		return targetPriority == "harvesters" || targetPriority == "cargo_carriers"
	case "combat_skirmish":
		return false
	default:
		return false
	}
}

// IsTacticalManeuverCompatibleWithMacro enforces Macro Sovereignty for approach tactics:
// screen_intercept tethers ships onto a defensive picket line around a guarded friendly anchor,
// so it is valid ONLY on defensive/escort macros and contradicts offensive/gatekeep/skirmish macros.
func IsTacticalManeuverCompatibleWithMacro(macroObjective, tacticalManeuver string) bool {
	if tacticalManeuver != "screen_intercept" {
		return true
	}
	switch NormalizeMacroObjective(macroObjective) {
	case "defend_ally_base", "defend_ally_flagship", "defend_ally_harvesters":
		return true
	default:
		return false
	}
}

// DefaultTargetPriorityForMacro returns the canonical non-contradictory target_priority fallback
// when an active Macro overrides an incompatible Targeting doctrine at runtime.
func DefaultTargetPriorityForMacro(macroObjective string) string {
	switch NormalizeMacroObjective(macroObjective) {
	case "defend_ally_base", "defend_ally_flagship":
		return "ally_base_defense"
	case "defend_ally_harvesters":
		return "ally_harvester_escort"
	case "attack_enemy_base":
		return "enemy_base"
	case "attack_enemy_flagship":
		return "flagship"
	case "attack_enemy_harvesters":
		return "harvesters"
	default:
		return "nearest_threat"
	}
}

// DefaultTacticalManeuverForMacro returns the canonical non-contradictory tactical_maneuver fallback
// when an active Macro overrides an incompatible Tactical doctrine at runtime.
func DefaultTacticalManeuverForMacro(_ string) string {
	return "hold_engage"
}

// Canonical server-authoritative skill trigger types (19-trigger catalog).
var ValidSkillTriggerTypes = map[string]bool{
	// Group 1: Unit & Squad State Triggers (9)
	"on_cooldown":       true,
	"on_spawn":          true,
	"on_low_shield":     true,
	"on_low_hull":       true,
	"on_ally_low_hp":    true,
	"on_enemy_in_range": true,
	"on_squad_engaged":  true,
	"on_kill":           true,
	"on_cargo_full":     true,
	// Group 2: Authoritative spa_room.go Telemetry Event Triggers (10)
	"on_quadrant_shield_broken": true,
	"on_base_under_attack":      true,
	"on_flagship_hull_critical": true,
	"on_docking_under_fire":     true,
	"on_harvester_wiped":        true,
	"on_cargo_delivered":        true,
	"on_cargo_stolen":           true,
	"on_cargo_dropped":          true,
	"on_first_5w_deployed":      true,
	"on_resource_milestone":     true,
}

// Canonical rank command scopes.
var ValidCommandScopes = map[string]bool{
	"flagship":       true,
	"fleet":          true,
	"battalion":      true,
	"squad":          true,
	"squad_fallback": true,
	"self":           true,
}

// Canonical doctrine brain layers.
var ValidDoctrineBrainLayers = map[string]bool{
	"base_loop": true,
	"formation": true,
	"targeting": true,
	"tactical":  true,
	"macro":     true,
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
	MacroResourceTier   *int16                 `json:"macroResourceTier,omitempty"`
	FormationShape      string                 `json:"formationShape"`
	FormationPlacement  string                 `json:"formationPlacement"`
	CompatibleMacros    []string               `json:"compatibleMacros"`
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

// FlagshipUnitOverrides defines sparse Thrust/Velocity + Weapon moveset overrides
// applied when a Fleet Commander pilots a seat's Flagship. Strictly zero Shield/Hull/Armor/Regen fields.
type FlagshipUnitOverrides struct {
	Speed               *float64               `json:"speed,omitempty"`
	TurnRate            *float64               `json:"turnRate,omitempty"`
	Acceleration        *float64               `json:"acceleration,omitempty"`
	CanFire             *bool                  `json:"canFire,omitempty"`
	WeaponDeliveryType  *string                `json:"weaponDeliveryType,omitempty"`
	ProjType            *string                `json:"projType,omitempty"`
	WeaponPayloadType   *string                `json:"weaponPayloadType,omitempty"`
	PayloadConfig       map[string]interface{} `json:"payloadConfig,omitempty"`
	BeamRaycastDuration *float64               `json:"beamRaycastDuration,omitempty"`
	DamagePerShot       *float64               `json:"damagePerShot,omitempty"`
	MaxCooldown         *int                   `json:"maxCooldown,omitempty"`
	ProjectileRange     *float64               `json:"projectileRange,omitempty"`
	ProjectileSpeed     *float64               `json:"projectileSpeed,omitempty"`
	BurstCount          *int                   `json:"burstCount,omitempty"`
	BurstIntervalTicks  *int                   `json:"burstIntervalTicks,omitempty"`
	SpreadDeg           *float64               `json:"spreadDeg,omitempty"`
	ShieldPenetration   *float64               `json:"shieldPenetration,omitempty"`
	CryoRadius          *float64               `json:"cryoRadius,omitempty"`
	CryoSlowFactor      *float64               `json:"cryoSlowFactor,omitempty"`
	CryoDurationSeconds *float64               `json:"cryoDurationSeconds,omitempty"`
}

// FleetCommanderConfig stores unified Fleet Commander Flagship moveset overrides,
// AI macro deployment profile, Flagship navigation triggers, and 8-squad AI fleet composition.
type FleetCommanderConfig struct {
	FlagshipOverrides *FlagshipUnitOverrides `json:"flagshipOverrides,omitempty"`
	DeployProfile     *AIDeployProfile       `json:"deployProfile,omitempty"`
	FlagshipNavConfig *AIFlagshipNavConfig   `json:"flagshipNavConfig,omitempty"`
	Squads            []SPASquadComp         `json:"squads,omitempty"`
}

// PilotProfile mirrors public.spa_pilots plus pre-joined ordered kit IDs.
type PilotProfile struct {
	PilotID                 int                   `json:"pilotId"`
	Slug                    string                `json:"slug"`
	LoreCharacterGroup      string                `json:"loreCharacterGroup"`
	Name                    string                `json:"name"`
	Callsign                string                `json:"callsign"`
	Bio                     string                `json:"bio"`
	FactionSlug             string                `json:"factionSlug"`
	RankSlug                string                `json:"rankSlug"`
	PreferredUnitClass      string                `json:"preferredUnitClass"`
	FormationPlacementPref  string                `json:"formationPlacementPref"`
	CommandShipAuxCap       int16                 `json:"commandShipAuxCap"`
	CommandShipAuxUnitClass string                `json:"commandShipAuxUnitClass"`
	PortraitAssetKey        string                `json:"portraitAssetKey"`
	PortraitFraming         json.RawMessage       `json:"portraitFraming,omitempty"`
	BackgroundAssetKey      string                `json:"backgroundAssetKey"`
	CardFrameColor          string                `json:"cardFrameColor"`
	CardRailColor           string                `json:"cardRailColor"`
	CommsPackKey            string                `json:"commsPackKey"`
	CosmeticKitID           int                   `json:"cosmeticKitId"`
	CosmeticKitWireID       uint16                `json:"cosmeticKitWireId"`
	IsStarter               bool                  `json:"isStarter"`
	IsEnabled               bool                  `json:"isEnabled"`
	IsFleetCommander        bool                  `json:"isFleetCommander"`
	FleetCommanderConfig    *FleetCommanderConfig `json:"fleetCommanderConfig,omitempty"`
	DoctrineIDs             []int                 `json:"doctrineIds"`
	SkillIDs                []int                 `json:"skillIds"`
	PerkIDs                 []int                 `json:"perkIds"`
	DraftMeta
	UpdatedAt               time.Time             `json:"updatedAt,omitempty"`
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
// Sentinel (0, 0, 0) represents the dedicated player Flagship pilot slot (is_fleet_commander pilots of any rank).
// Standard AI fleet slots span battalionIndex 1..2, squadSlot 1..4, shipIndex 0..4 (40 slots).
type PlayerFleetPilotSlot struct {
	PlayerID       int       `json:"playerId"`
	BattalionIndex int16     `json:"battalionIndex"` // 0 = Flagship slot; 1..2 = Battalions
	SquadSlot      int16     `json:"squadSlot"`      // 0 = Flagship slot; 1..4 = Squads
	ShipIndex      int16     `json:"shipIndex"`      // 0..4 (0 for Flagship)
	UnitClass      string    `json:"unitClass"`
	PilotID        int       `json:"pilotId"`
	UpdatedAt      time.Time `json:"updatedAt,omitempty"`
}

// IsFlagshipSlot returns true if this slot targets the dedicated Flagship sentinel (0, 0, 0).
func (s PlayerFleetPilotSlot) IsFlagshipSlot() bool {
	return s.BattalionIndex == 0 && s.SquadSlot == 0 && s.ShipIndex == 0
}

// FleetSlotValidationError describes a single invalid or conflicting slot in a player's fleet.
type FleetSlotValidationError struct {
	BattalionIndex int16  `json:"battalionIndex"`
	SquadSlot      int16  `json:"squadSlot"`
	ShipIndex      int16  `json:"shipIndex"`
	Reason         string `json:"reason"`
}

// FleetValidationError aggregates fleet-level and per-slot validation failures.
type FleetValidationError struct {
	FleetErrors []string                   `json:"fleetErrors"`
	SlotErrors  []FleetSlotValidationError `json:"slotErrors"`
}

func (e *FleetValidationError) HasErrors() bool {
	return e != nil && (len(e.FleetErrors) > 0 || len(e.SlotErrors) > 0)
}

func (e *FleetValidationError) Error() string {
	if e == nil {
		return ""
	}
	if len(e.FleetErrors) > 0 {
		return e.FleetErrors[0]
	}
	if len(e.SlotErrors) > 0 {
		return e.SlotErrors[0].Reason
	}
	return "invalid fleet pilot configuration"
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
		cp.FleetCommanderConfig = CloneFleetCommanderConfig(v.FleetCommanderConfig)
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
	cp.AllowedDoctrineLayers = make([]string, len(r.AllowedDoctrineLayers))
	copy(cp.AllowedDoctrineLayers, r.AllowedDoctrineLayers)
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
	if d.MacroResourceTier != nil {
		v := *d.MacroResourceTier
		cp.MacroResourceTier = &v
	}
	cp.CompatibleMacros = make([]string, len(d.CompatibleMacros))
	copy(cp.CompatibleMacros, d.CompatibleMacros)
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

func cloneFloat64Ptr(p *float64) *float64 {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func cloneIntPtr(p *int) *int {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func cloneBoolPtr(p *bool) *bool {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func cloneStringPtr(p *string) *string {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

// CloneFlagshipUnitOverrides deep-copies a FlagshipUnitOverrides pointer.
func CloneFlagshipUnitOverrides(src *FlagshipUnitOverrides) *FlagshipUnitOverrides {
	if src == nil {
		return nil
	}
	var payloadCfg map[string]interface{}
	if len(src.PayloadConfig) > 0 {
		payloadCfg = cloneJSONMap(src.PayloadConfig)
	}
	return &FlagshipUnitOverrides{
		Speed:               cloneFloat64Ptr(src.Speed),
		TurnRate:            cloneFloat64Ptr(src.TurnRate),
		Acceleration:        cloneFloat64Ptr(src.Acceleration),
		CanFire:             cloneBoolPtr(src.CanFire),
		WeaponDeliveryType:  cloneStringPtr(src.WeaponDeliveryType),
		ProjType:            cloneStringPtr(src.ProjType),
		WeaponPayloadType:   cloneStringPtr(src.WeaponPayloadType),
		PayloadConfig:       payloadCfg,
		BeamRaycastDuration: cloneFloat64Ptr(src.BeamRaycastDuration),
		DamagePerShot:       cloneFloat64Ptr(src.DamagePerShot),
		MaxCooldown:         cloneIntPtr(src.MaxCooldown),
		ProjectileRange:     cloneFloat64Ptr(src.ProjectileRange),
		ProjectileSpeed:     cloneFloat64Ptr(src.ProjectileSpeed),
		BurstCount:          cloneIntPtr(src.BurstCount),
		BurstIntervalTicks:  cloneIntPtr(src.BurstIntervalTicks),
		SpreadDeg:           cloneFloat64Ptr(src.SpreadDeg),
		ShieldPenetration:   cloneFloat64Ptr(src.ShieldPenetration),
		CryoRadius:          cloneFloat64Ptr(src.CryoRadius),
		CryoSlowFactor:      cloneFloat64Ptr(src.CryoSlowFactor),
		CryoDurationSeconds: cloneFloat64Ptr(src.CryoDurationSeconds),
	}
}

// NormalizeFlagshipUnitOverrides returns a deep copy with string normalization, NaN/Inf stripping,
// TurnRate rad/s->rad/tick conversion, and safe gameplay bounds clamping.
func NormalizeFlagshipUnitOverrides(src *FlagshipUnitOverrides) *FlagshipUnitOverrides {
	if src == nil {
		return nil
	}
	cp := CloneFlagshipUnitOverrides(src)
	clampF := func(p **float64, lo, hi float64) {
		if *p == nil {
			return
		}
		v := **p
		if math.IsNaN(v) || math.IsInf(v, 0) {
			*p = nil
			return
		}
		if v < lo {
			v = lo
		} else if v > hi {
			v = hi
		}
		*p = &v
	}
	clampI := func(p **int, lo, hi int) {
		if *p == nil {
			return
		}
		v := **p
		if v < lo {
			v = lo
		} else if v > hi {
			v = hi
		}
		*p = &v
	}

	if cp.ProjType != nil {
		pt := strings.ToLower(strings.TrimSpace(*cp.ProjType))
		cp.ProjType = &pt
	}
	if cp.WeaponDeliveryType != nil {
		dt := NormalizeSPAWeaponDeliveryType(*cp.WeaponDeliveryType)
		cp.WeaponDeliveryType = &dt
	}
	if cp.WeaponPayloadType != nil {
		pl := strings.ToLower(strings.TrimSpace(*cp.WeaponPayloadType))
		cp.WeaponPayloadType = &pl
	}
	if cp.TurnRate != nil {
		tr := *cp.TurnRate
		if math.IsNaN(tr) || math.IsInf(tr, 0) {
			cp.TurnRate = nil
		} else {
			if tr > 0.8 {
				tr = tr / 60.0
			}
			cp.TurnRate = &tr
		}
	}

	clampF(&cp.Speed, 0.2, 20.0)
	clampF(&cp.TurnRate, 0.005, 0.5)
	clampF(&cp.Acceleration, 0.1, 10.0)
	clampF(&cp.BeamRaycastDuration, 0.2, 10.0)
	clampF(&cp.DamagePerShot, 0, 5000.0)
	clampI(&cp.MaxCooldown, 1, 600)
	clampF(&cp.ProjectileRange, 50.0, 3000.0)
	clampF(&cp.ProjectileSpeed, 1.0, 60.0)
	clampI(&cp.BurstCount, 1, 12)
	clampI(&cp.BurstIntervalTicks, 1, 60)
	clampF(&cp.SpreadDeg, 0, 30.0)
	clampF(&cp.ShieldPenetration, 0, 1.0)
	clampF(&cp.CryoRadius, 10.0, 500.0)
	clampF(&cp.CryoSlowFactor, 0.05, 0.95)
	clampF(&cp.CryoDurationSeconds, 0.5, 15.0)
	return cp
}

// CloneFleetCommanderConfig deep-copies a FleetCommanderConfig pointer for safe per-room isolation.
func CloneFleetCommanderConfig(src *FleetCommanderConfig) *FleetCommanderConfig {
	if src == nil {
		return nil
	}
	dst := &FleetCommanderConfig{
		FlagshipOverrides: CloneFlagshipUnitOverrides(src.FlagshipOverrides),
	}
	if src.DeployProfile != nil {
		dp := *src.DeployProfile
		dp.OpeningSequence = make([]int, len(src.DeployProfile.OpeningSequence))
		copy(dp.OpeningSequence, src.DeployProfile.OpeningSequence)
		dst.DeployProfile = &dp
	}
	if src.FlagshipNavConfig != nil {
		nav := *src.FlagshipNavConfig
		dst.FlagshipNavConfig = &nav
	}
	if len(src.Squads) > 0 {
		dst.Squads = make([]SPASquadComp, len(src.Squads))
		for i, sq := range src.Squads {
			cp := sq
			cp.DoctrineTargetRef = cloneStringPtr(sq.DoctrineTargetRef)
			cp.Units = make([]string, len(sq.Units))
			copy(cp.Units, sq.Units)
			if len(sq.PilotIDs) > 0 {
				cp.PilotIDs = make([]int, len(sq.PilotIDs))
				copy(cp.PilotIDs, sq.PilotIDs)
			} else {
				cp.PilotIDs = nil
			}
			dst.Squads[i] = cp
		}
	}
	return dst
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
