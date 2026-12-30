package spacePiratesArena

import (
	"math"
	"math/rand"

	"space-pirates-arena-server/internal/models"
)

const (
	MaxPilotRuntimeSkills = 4
	MaxSkillModifiers     = 16
)

// UnitChassisBase stores an immutable snapshot of all tunable physical ship stats
// from spa_unit_configs (core + ExtendedStats) so Pilot perk hydration, surgical
// officer degradation, and temporary active skill buffs/debuffs recompute with zero drift.
type UnitChassisBase struct {
	Speed               float64
	TurnRate            float64
	DamagePerShot       float64
	MaxCooldown         int
	ProjectileSpeed     float64
	ProjectileRange     float64
	OptimalRange        float64
	ProjType            string
	CanFire             bool
	MaxAmmo             int
	ShieldBase          float64
	HullBase            float64
	ShieldRegenRate     float64
	ShieldRegenDelaySec float64
	HealRatePerSec      float64
	MaxHealSupply       float64
	HarvestRatePerSec   int32
	CargoCapacity       int32
	RallyAuraRadius     float64
	CryoRadius          float64
	CryoDuration        int
	CryoSlow            float64
	ExtendedStats       models.SPAUnitExtendedStats
}

// ActivePilotSkill is a flat, allocation-free runtime entry for one pilot skill in the 60Hz loop.
type ActivePilotSkill struct {
	SkillID              int
	TriggerType          string
	ScopeType            string
	ThresholdPct         float64
	Radius               float64
	DurationTicks        int
	CooldownTicks        int
	CooldownRemaining    int
	ActiveTicksRemaining int
	HasTriggered         bool
	LastTriggerTick      uint64
	Modifiers            [MaxSkillModifiers]models.UnitStatModifier
	ModCount             int
	HasDeployAux         bool
}

// PilotSkillRuntime stores up to MaxPilotRuntimeSkills inline (zero heap allocations per tick).
type PilotSkillRuntime struct {
	Slots [MaxPilotRuntimeSkills]ActivePilotSkill
	Count int
}

// PilotBrainRuntime holds all pre-baked 5-layer AI brain rules and passive modifiers
// resolved once at squad spawn (and surgically re-hydrated on officer death).
// IMPORTANT: RankSlug and RankOrder are strictly server-only and MUST NEVER be serialized
// into FlatBuffers snapshots.
type PilotBrainRuntime struct {
	Hydrated                bool
	PilotID                 int
	RankSlug                string // SERVER-ONLY: never serialize to clients
	RankOrder               int16  // SERVER-ONLY: never serialize to clients
	ChainTierGroup          string // SERVER-ONLY: ensign|lieutenant|commander|captain|admiral
	CommandScope            string // SERVER-ONLY: flagship|fleet|battalion|squad|squad_fallback|self
	PreferredUnitClass      string
	PreferredClassMatched   bool
	FormationPlacementPref  string
	IsAdmiralTier           bool
	CommandShipAuxCap       int
	CommandShipAuxUnitClass string
	ActingXOPilotID         int    // Persistent chosen Lieutenant XO for tactical fallback until death or Commander spawn
	FleetPerkLinkActive     bool   // True when squad has a living Commander linked to a living Admiral
	SquadBaseLoopSlug       string // Active 3-tier squad-cohesive base loop ("harvester_loop"|"repair_loop"|"skirmish_nearest")

	// Layer 1: Base Loop (personal Ensign loop)
	BaseLoopAggression     float64
	BaseLoopCaution        float64
	BaseLoopCohesion       float64
	BaseLoopDisengageHPPct float64
	BaseLoopRangeMult      float64

	// Blended effective behavioral weights across base_loop + all active officer layers
	EffectiveAggression float64
	EffectiveCaution    float64
	EffectiveCohesion   float64

	// Layer 2: Formation (Lieutenant)
	FormationShape         string
	FormationSpacingPx     float64
	LeaderPlacementPref    string // Highest-ranking living officer's FormationPlacementPref
	FormationSourcePilotID int
	FormationDegraded      bool

	// Layer 3: Targeting (Commander)
	TargetPriority         string
	TargetingSourcePilotID int
	TargetingDegraded      bool

	// Layer 4: Tactical (Captain)
	TacticalManeuver       string
	FlankAngleDeg          float64
	TacticalDisengageHPPct float64
	TacticalRangeMult      float64
	TacticalSourcePilotID  int
	TacticalDegraded       bool

	// Layer 5: Macro (Admiral for own squad / Commander for regular squad)
	MacroObjective     string
	MacroResourceTier  int16
	MacroSourcePilotID int
	MacroDegraded      bool

	// Full Chain of Command (fleet-wide: living AI Admiral + >=1 living Captain; Flagship/Grand Admiral excluded)
	FullChainOfCommand bool

	// Special / Admiral runtime accumulators baked from passive perks
	HullRegenAdd         float64
	DamageTakenMult      float64
	CooldownReductionPct float64
	AuxCapAdd            float64
	AuxHPMult            float64

	// Temporary active skill accumulators (updated allocation-free inside 60Hz loop)
	TempDamageTakenMult    float64
	BypassShieldRegenDelay bool
	ActiveSkillModDirty    bool
}

// EffectiveDisengageHPPct returns the active tactical/base disengagement threshold.
func (b *PilotBrainRuntime) EffectiveDisengageHPPct() float64 {
	if !b.Hydrated {
		return 0
	}
	if !b.TacticalDegraded && b.TacticalDisengageHPPct > 0 {
		return b.TacticalDisengageHPPct
	}
	return b.BaseLoopDisengageHPPct
}

// EffectiveRangeMult returns the active tactical/base engagement range multiplier.
func (b *PilotBrainRuntime) EffectiveRangeMult() float64 {
	if !b.Hydrated {
		return 1.0
	}
	m := b.BaseLoopRangeMult
	if !b.TacticalDegraded && b.TacticalRangeMult > 0 {
		m = b.TacticalRangeMult
	}
	if m <= 0 {
		return 1.0
	}
	return m
}

func snapshotUnitStats(u *Unit) UnitChassisBase {
	maxAmmo := u.MaxAmmo
	if maxAmmo == 0 {
		if u.AmmoRemaining > 0 {
			maxAmmo = u.AmmoRemaining
		} else {
			maxAmmo = -1
		}
	}
	return UnitChassisBase{
		Speed:               u.Speed,
		TurnRate:            u.TurnRate,
		DamagePerShot:       u.DamagePerShot,
		MaxCooldown:         u.MaxCooldown,
		ProjectileSpeed:     u.ProjectileSpeed,
		ProjectileRange:     u.ProjectileRange,
		OptimalRange:        u.OptimalRange,
		ProjType:            u.ProjType,
		CanFire:             u.CanFire,
		MaxAmmo:             maxAmmo,
		ShieldBase:          u.ShieldBase,
		HullBase:            u.HullBase,
		ShieldRegenRate:     u.ShieldRegenRate,
		ShieldRegenDelaySec: u.ShieldRegenDelaySec,
		HealRatePerSec:      u.HealRatePerSec,
		MaxHealSupply:       u.MaxHealSupply,
		HarvestRatePerSec:   u.HarvestRatePerSec,
		CargoCapacity:       u.CargoCapacity,
		RallyAuraRadius:     u.RallyAuraRadius,
		CryoRadius:          u.CryoRadius,
		CryoDuration:        u.CryoDuration,
		CryoSlow:            u.CryoSlow,
		ExtendedStats:       u.ExtendedStats,
	}
}

func restoreUnitFromSnapshot(u *Unit, b *UnitChassisBase) {
	u.Speed = b.Speed
	u.TurnRate = b.TurnRate
	u.DamagePerShot = b.DamagePerShot
	u.MaxCooldown = b.MaxCooldown
	u.ProjectileSpeed = b.ProjectileSpeed
	u.ProjectileRange = b.ProjectileRange
	u.OptimalRange = b.OptimalRange
	u.ProjType = b.ProjType
	u.CanFire = b.CanFire
	u.MaxAmmo = b.MaxAmmo
	if u.MaxAmmo > 0 && u.AmmoRemaining > u.MaxAmmo {
		u.AmmoRemaining = u.MaxAmmo
	}
	u.ShieldBase = b.ShieldBase
	u.HullBase = b.HullBase
	u.ShieldRegenRate = b.ShieldRegenRate
	u.ShieldRegenDelaySec = b.ShieldRegenDelaySec
	u.HealRatePerSec = b.HealRatePerSec
	u.MaxHealSupply = b.MaxHealSupply
	if b.MaxHealSupply > 0 {
		u.RepairSupplyMax = b.MaxHealSupply
	}
	u.HarvestRatePerSec = b.HarvestRatePerSec
	u.CargoCapacity = b.CargoCapacity
	u.RallyAuraRadius = b.RallyAuraRadius
	u.CryoRadius = b.CryoRadius
	u.CryoDuration = b.CryoDuration
	u.CryoSlow = b.CryoSlow
	u.ExtendedStats = b.ExtendedStats
}

// CaptureChassisBase snapshots the immutable chassis stats of a newly spawned Unit.
func CaptureChassisBase(u *Unit) {
	if u == nil {
		return
	}
	u.ChassisBase = snapshotUnitStats(u)
	u.BakedBase = u.ChassisBase
}

// FactionEchelonContext holds the fleet-wide AI command echelon state for one seat,
// resolved once per spawn/death cascade strictly from in-memory PilotCatalogSnapshot.
type FactionEchelonContext struct {
	LivingAdmiral            *Unit
	LivingCaptainByBattalion map[int32]*Unit
	FullChainOfCommand       bool
	FleetPerkMods            []models.UnitStatModifier
	BattalionPerkMods        map[int32][]models.UnitStatModifier
}

func isFlagshipOnlyRank(r models.PilotRank) bool {
	return r.IsFlagshipOnly || r.CommandScope == "flagship" || r.RankSlug == "grand_admiral"
}

func isAdmiralEchelonRank(r models.PilotRank) bool {
	if isFlagshipOnlyRank(r) {
		return false
	}
	return r.CommandScope == "fleet" || r.IsAdmiralTier || r.ChainTierGroup == "admiral"
}

func isCaptainEchelonRank(r models.PilotRank) bool {
	return r.CommandScope == "battalion" || r.ChainTierGroup == "captain"
}

func isCommanderEchelonRank(r models.PilotRank) bool {
	return r.CommandScope == "squad" || r.ChainTierGroup == "commander"
}

func isLieutenantEchelonRank(r models.PilotRank) bool {
	return r.CommandScope == "squad_fallback" || r.ChainTierGroup == "lieutenant"
}

func pilotMatchesPreferredClass(u *Unit, pilot models.PilotProfile, rank models.PilotRank) bool {
	if u == nil {
		return false
	}
	if isFlagshipOnlyRank(rank) {
		return pilot.PreferredUnitClass == "" || u.UnitType == pilot.PreferredUnitClass
	}
	return pilot.PreferredUnitClass != "" && u.UnitType == pilot.PreferredUnitClass
}

// ComputeFactionEchelonContext evaluates fleet-wide AI command presence for one seat:
//   - Living AI Admiral (excludes Flagship/Grand Admiral)
//   - Living Battalion Captains (keyed by BattalionID)
//   - Fleet-wide FullChainOfCommand = LivingAdmiral != nil && len(LivingCaptainByBattalion) > 0
//   - Emitter-gated Fleet Perks (Admiral) and Battalion Perks (Captains)
func ComputeFactionEchelonContext(seatUnits []*Unit, catalog *models.PilotCatalogSnapshot) FactionEchelonContext {
	ctx := FactionEchelonContext{
		LivingCaptainByBattalion: make(map[int32]*Unit, 2),
		BattalionPerkMods:        make(map[int32][]models.UnitStatModifier, 2),
	}
	if catalog == nil || len(seatUnits) == 0 {
		return ctx
	}

	for _, u := range seatUnits {
		if u == nil || u.IsDestroyed || u.IsBase || u.Brain.PilotID <= 0 {
			continue
		}
		pilot, ok := catalog.PilotsByID[u.Brain.PilotID]
		if !ok {
			continue
		}
		rank, ok := catalog.RanksBySlug[pilot.RankSlug]
		if !ok || isFlagshipOnlyRank(rank) {
			continue
		}
		if isAdmiralEchelonRank(rank) {
			if ctx.LivingAdmiral == nil || u.SeqID < ctx.LivingAdmiral.SeqID {
				ctx.LivingAdmiral = u
			}
		} else if isCaptainEchelonRank(rank) {
			existing := ctx.LivingCaptainByBattalion[u.BattalionID]
			if existing == nil || u.SeqID < existing.SeqID {
				ctx.LivingCaptainByBattalion[u.BattalionID] = u
			}
		}
	}

	ctx.FullChainOfCommand = ctx.LivingAdmiral != nil && len(ctx.LivingCaptainByBattalion) > 0

	// Collect Admiral fleet_perks (emitter-side PreferredUnitClass gate)
	if adm := ctx.LivingAdmiral; adm != nil {
		if pilot, ok := catalog.PilotsByID[adm.Brain.PilotID]; ok {
			if rank, ok := catalog.RanksBySlug[pilot.RankSlug]; ok && pilotMatchesPreferredClass(adm, pilot, rank) {
				for _, perkID := range pilot.PerkIDs {
					perk, ok := catalog.PerksByID[perkID]
					if !ok || !perk.IsEnabled {
						continue
					}
					if perk.ScopeType != "fleet" && perk.PerkCategory != "fleet_perk" {
						continue
					}
					if perk.RequiresFullChain && !ctx.FullChainOfCommand {
						continue
					}
					ctx.FleetPerkMods = append(ctx.FleetPerkMods, resolvedPerkModifiers(perk)...)
				}
			}
		}
	}

	// Collect Captain battalion perks per battalion (emitter-side PreferredUnitClass gate)
	for bnID, capt := range ctx.LivingCaptainByBattalion {
		if capt == nil {
			continue
		}
		pilot, ok := catalog.PilotsByID[capt.Brain.PilotID]
		if !ok {
			continue
		}
		rank, ok := catalog.RanksBySlug[pilot.RankSlug]
		if !ok || !pilotMatchesPreferredClass(capt, pilot, rank) {
			continue
		}
		for _, perkID := range pilot.PerkIDs {
			perk, ok := catalog.PerksByID[perkID]
			if !ok || !perk.IsEnabled {
				continue
			}
			if perk.ScopeType != "battalion" {
				continue
			}
			if perk.RequiresFullChain && !ctx.FullChainOfCommand {
				continue
			}
			ctx.BattalionPerkMods[bnID] = append(ctx.BattalionPerkMods[bnID], resolvedPerkModifiers(perk)...)
		}
	}

	return ctx
}

// HydrateFactionEchelons re-hydrates every living squad on a seat against the seat's live
// fleet-wide echelon context (Admiral fleet_perks, Captain battalion perks, FullChainOfCommand).
func HydrateFactionEchelons(seatUnits []*Unit, catalog *models.PilotCatalogSnapshot) {
	if catalog == nil || len(seatUnits) == 0 {
		return
	}
	echelon := ComputeFactionEchelonContext(seatUnits, catalog)
	bySquad := make(map[int32][]*Unit, 8)
	squadOrder := make([]int32, 0, 8)
	for _, u := range seatUnits {
		if u == nil || u.IsDestroyed || u.IsBase || u.SquadID <= 0 {
			continue
		}
		if _, exists := bySquad[u.SquadID]; !exists {
			squadOrder = append(squadOrder, u.SquadID)
		}
		bySquad[u.SquadID] = append(bySquad[u.SquadID], u)
	}
	for _, sqID := range squadOrder {
		HydrateSquadBrainWithEchelon(bySquad[sqID], catalog, &echelon)
	}
}

// ApplyFlagshipUnitOverrides clones a base flagship SPAUnitConfig and applies all non-nil
// Thrust/Velocity and Weapon fields from FlagshipUnitOverrides.
// Strictly NEVER mutates Shield, Hull, Armor, or Regen vitals.
func ApplyFlagshipUnitOverrides(base models.SPAUnitConfig, ov *models.FlagshipUnitOverrides) models.SPAUnitConfig {
	cfg := base
	cfg.ExtendedStats = models.CloneSPAUnitExtendedStats(base.ExtendedStats)
	if ov == nil {
		cfg.CompiledPayload = models.CompilePayloadSpec(cfg)
		return cfg
	}
	if ov.Speed != nil && *ov.Speed >= 0 {
		cfg.Speed = *ov.Speed
	}
	if ov.TurnRate != nil && *ov.TurnRate >= 0 {
		cfg.TurnRate = *ov.TurnRate
	}
	if ov.Acceleration != nil && *ov.Acceleration >= 0 {
		cfg.ExtendedStats.AccelerationCurve = *ov.Acceleration
	}
	if ov.CanFire != nil {
		cfg.CanFire = *ov.CanFire
	}
	if ov.ProjType != nil {
		cfg.ProjType = models.NormalizeSPAProjType(*ov.ProjType, cfg.CanFire)
	} else {
		cfg.ProjType = models.NormalizeSPAProjType(cfg.ProjType, cfg.CanFire)
	}
	if ov.DamagePerShot != nil && *ov.DamagePerShot >= 0 {
		cfg.DamagePerShot = *ov.DamagePerShot
	}
	if ov.MaxCooldown != nil && *ov.MaxCooldown >= 1 {
		cfg.MaxCooldown = *ov.MaxCooldown
	}
	if ov.ProjectileRange != nil && *ov.ProjectileRange >= 0 {
		cfg.ProjectileRange = *ov.ProjectileRange
	}
	if ov.ProjectileSpeed != nil && *ov.ProjectileSpeed >= 0 {
		cfg.ProjectileSpeed = *ov.ProjectileSpeed
	}
	if ov.BurstCount != nil && *ov.BurstCount >= 1 {
		if cfg.ExtendedStats.PayloadConfig == nil {
			cfg.ExtendedStats.PayloadConfig = map[string]interface{}{}
		}
		cfg.ExtendedStats.PayloadConfig["salvoCount"] = *ov.BurstCount
		if *ov.BurstCount > 1 && cfg.ExtendedStats.WeaponDeliveryType == "single" {
			cfg.ExtendedStats.WeaponDeliveryType = "burst_salvo"
		}
	}
	if ov.BurstIntervalTicks != nil && *ov.BurstIntervalTicks >= 0 {
		cfg.ExtendedStats.BurstSalvoCooldown = float64(*ov.BurstIntervalTicks) / TickRateHz
	}
	if ov.SpreadDeg != nil && *ov.SpreadDeg >= 0 {
		cfg.ExtendedStats.WeaponDispersionBloom = *ov.SpreadDeg
	}
	if ov.ShieldPenetration != nil {
		cfg.ExtendedStats.ShieldPenetrationFactor = clampFloat(*ov.ShieldPenetration, 0, 1.0)
	}
	if ov.CryoRadius != nil && *ov.CryoRadius >= 0 {
		cfg.CryoRadius = *ov.CryoRadius
	}
	if ov.CryoSlowFactor != nil {
		cfg.CryoSlowFactor = clampFloat(*ov.CryoSlowFactor, 0, 1.0)
	}
	if ov.CryoDurationSeconds != nil && *ov.CryoDurationSeconds >= 0 {
		cfg.CryoDurationSeconds = *ov.CryoDurationSeconds
	}
	cfg.CompiledPayload = models.CompilePayloadSpec(cfg)
	return cfg
}

// ApplyFlagshipUnitOverridesToUnit applies sparse Thrust/Velocity + Weapon moveset overrides
// directly onto a spawned Flagship unit without altering any Shield/Hull/Armor/Regen vitals.
func ApplyFlagshipUnitOverridesToUnit(u *Unit, ov *models.FlagshipUnitOverrides) {
	if u == nil || ov == nil {
		return
	}
	baseCfg := models.SPAUnitConfig{
		UnitClass:           u.UnitType,
		CanFire:             u.CanFire,
		ProjType:            u.ProjType,
		Speed:               u.Speed,
		TurnRate:            u.TurnRate,
		DamagePerShot:       u.DamagePerShot,
		MaxCooldown:         u.MaxCooldown,
		ProjectileRange:     u.ProjectileRange,
		ProjectileSpeed:     u.ProjectileSpeed,
		CryoRadius:          u.CryoRadius,
		CryoSlowFactor:      u.CryoSlow,
		CryoDurationSeconds: float64(u.CryoDuration) / TickRateHz,
		ExtendedStats:       models.CloneSPAUnitExtendedStats(u.ExtendedStats),
	}
	tuned := ApplyFlagshipUnitOverrides(baseCfg, ov)
	u.Speed = tuned.Speed
	u.TurnRate = tuned.TurnRate
	u.CanFire = tuned.CanFire
	u.ProjType = tuned.ProjType
	u.DamagePerShot = tuned.DamagePerShot
	u.MaxCooldown = tuned.MaxCooldown
	u.ProjectileRange = tuned.ProjectileRange
	u.ProjectileSpeed = tuned.ProjectileSpeed
	u.CryoRadius = tuned.CryoRadius
	u.CryoSlow = tuned.CryoSlowFactor
	u.CryoDuration = int(math.Round(tuned.CryoDurationSeconds * TickRateHz))
	u.ExtendedStats = tuned.ExtendedStats
	u.CompiledPayload = tuned.CompiledPayload
}

// HydrateFlagshipGrandAdmiral hydrates a seat's Flagship with its slotted Fleet Commander
// (is_fleet_commander = true, any rank), applying sparse Flagship Moveset overrides
// (Thrust/Velocity + Weapons only — zero perks and zero Shield/Hull/Armor changes).
// Never touches AI squads or FullChainOfCommand.
func HydrateFlagshipGrandAdmiral(flagship *Unit, catalog *models.PilotCatalogSnapshot) {
	if flagship == nil || flagship.IsDestroyed || flagship.Brain.PilotID <= 0 || catalog == nil {
		return
	}
	pilot, ok := catalog.PilotsByID[flagship.Brain.PilotID]
	if !ok || !pilot.IsEnabled || !pilot.IsFleetCommander {
		return
	}
	rank, ok := catalog.RanksBySlug[pilot.RankSlug]
	if !ok {
		return
	}

	flagship.Brain.Hydrated = true
	flagship.Brain.RankSlug = rank.RankSlug
	flagship.Brain.RankOrder = rank.RankOrder
	flagship.Brain.ChainTierGroup = rank.ChainTierGroup
	flagship.Brain.CommandScope = "flagship"
	flagship.Brain.PreferredUnitClass = pilot.PreferredUnitClass
	flagship.Brain.PreferredClassMatched = true
	flagship.Brain.IsAdmiralTier = false

	if pilot.FleetCommanderConfig != nil && pilot.FleetCommanderConfig.FlagshipOverrides != nil {
		ApplyFlagshipUnitOverridesToUnit(flagship, pilot.FleetCommanderConfig.FlagshipOverrides)
	}
	CaptureChassisBase(flagship)
}

// resolveSquadBaseLoopDoctrine resolves the 3-tier Squad-Cohesive Base Loop strictly from
// living squad composition: Priority 1 Harvester > Priority 2 Repair > Priority 3 Skirmish.
func resolveSquadBaseLoopDoctrine(living []*Unit, catalog *models.PilotCatalogSnapshot) (models.CatalogDoctrine, string) {
	hasHarvester := false
	hasRepair := false
	for _, u := range living {
		if u == nil || u.IsDestroyed || u.IsBase {
			continue
		}
		if u.IsHarvester {
			hasHarvester = true
			break
		}
		if isRepairUnit(u) {
			hasRepair = true
		}
	}

	slug := "skirmish_nearest"
	if hasHarvester {
		slug = "harvester_loop"
	} else if hasRepair {
		slug = "repair_loop"
	}

	if catalog != nil {
		if catalog.DoctrinesBySlug != nil {
			if doc, ok := catalog.DoctrinesBySlug[slug]; ok && doc.IsEnabled {
				return doc, slug
			}
		}
		for _, doc := range catalog.DoctrinesByID {
			if doc.Slug == slug && doc.IsEnabled {
				return doc, slug
			}
		}
		if defDoc, ok := catalog.EnsignDefaultsByLayer["base_loop"]; ok {
			return defDoc, slug
		}
	}
	return models.CatalogDoctrine{
		Slug:                slug,
		BrainLayer:          "base_loop",
		Aggression:          0.55,
		Caution:             0.40,
		CohesionWeight:      0.60,
		EngagementRangeMult: 1.0,
		SpacingPx:           72,
		TargetPriority:      "nearest_threat",
		TacticalManeuver:    "hold_engage",
		MacroObjective:      "combat_skirmish",
		FormationShape:      "none",
		FormationPlacement:  "center",
	}, slug
}

// HydrateSquadBrain resolves the Echelon Command Matrix for a single squad using local echelon context.
func HydrateSquadBrain(members []*Unit, catalog *models.PilotCatalogSnapshot) {
	HydrateSquadBrainWithEchelon(members, catalog, nil)
}

// HydrateSquadBrainWithEchelon resolves all 5 brain layers, Echelon Command hierarchy,
// PreferredUnitClass gating, fleet/battalion/squad perks, drone perk immunity, and flat runtime
// skills for every living member of a squad using the immutable in-memory PilotCatalogSnapshot.
func HydrateSquadBrainWithEchelon(members []*Unit, catalog *models.PilotCatalogSnapshot, echelon *FactionEchelonContext) {
	if catalog == nil || len(members) == 0 {
		return
	}

	// Collect living non-base squad members
	living := make([]*Unit, 0, len(members))
	for _, u := range members {
		if u == nil || u.IsDestroyed || u.IsBase {
			continue
		}
		if u.ChassisBase.HullBase <= 0 && u.HullBase > 0 {
			CaptureChassisBase(u)
		}
		living = append(living, u)
	}
	if len(living) == 0 {
		return
	}

	if echelon == nil {
		local := ComputeFactionEchelonContext(living, catalog)
		echelon = &local
	}

	// 1. Identify each living member's pilot + rank metadata, highest-ranking living officer
	//    (physical Squad Leader anchor), and squad echelon officers (Admiral, Commander, Captain, LTs).
	var (
		leaderIdx     = -1
		leaderRankOrd = int16(-1)
		leaderPlace   string

		squadAdmiral     *Unit
		squadCommander   *Unit
		squadCaptain     *Unit
		squadLieutenants []*Unit
		prevActingXO     int
	)

	for i, u := range living {
		if prevActingXO == 0 && u.Brain.ActingXOPilotID > 0 {
			prevActingXO = u.Brain.ActingXOPilotID
		}
		pilot, hasPilot := catalog.PilotsByID[u.Brain.PilotID]
		if !hasPilot {
			u.Brain.RankSlug = ""
			u.Brain.RankOrder = 0
			u.Brain.ChainTierGroup = ""
			u.Brain.CommandScope = ""
			u.Brain.PreferredUnitClass = ""
			u.Brain.PreferredClassMatched = false
			u.Brain.IsAdmiralTier = false
			u.Brain.CommandShipAuxCap = 0
			u.Brain.CommandShipAuxUnitClass = ""
			continue
		}
		rank, hasRank := catalog.RanksBySlug[pilot.RankSlug]
		if !hasRank {
			continue
		}

		u.Brain.RankSlug = rank.RankSlug
		u.Brain.RankOrder = rank.RankOrder
		u.Brain.ChainTierGroup = rank.ChainTierGroup
		u.Brain.CommandScope = rank.CommandScope
		u.Brain.PreferredUnitClass = pilot.PreferredUnitClass
		u.Brain.PreferredClassMatched = pilotMatchesPreferredClass(u, pilot, rank)
		u.Brain.FormationPlacementPref = pilot.FormationPlacementPref
		u.Brain.IsAdmiralTier = isAdmiralEchelonRank(rank)
		u.Brain.CommandShipAuxCap = int(pilot.CommandShipAuxCap)
		u.Brain.CommandShipAuxUnitClass = pilot.CommandShipAuxUnitClass

		switch {
		case isAdmiralEchelonRank(rank):
			if squadAdmiral == nil || rank.RankOrder > squadAdmiral.Brain.RankOrder {
				squadAdmiral = u
			}
		case isCommanderEchelonRank(rank):
			if squadCommander == nil || u.SeqID < squadCommander.SeqID {
				squadCommander = u
			}
		case isCaptainEchelonRank(rank):
			if squadCaptain == nil || u.SeqID < squadCaptain.SeqID {
				squadCaptain = u
			}
		case isLieutenantEchelonRank(rank):
			squadLieutenants = append(squadLieutenants, u)
		}

		// Highest-ranking living officer remains physical Squad Leader for formation anchoring.
		isBetterLeader := false
		if leaderIdx < 0 {
			isBetterLeader = true
		} else if rank.RankOrder != leaderRankOrd {
			isBetterLeader = rank.RankOrder > leaderRankOrd
		} else {
			best := living[leaderIdx]
			candCombat := !u.IsHarvester && !isRepairUnit(u)
			bestCombat := !best.IsHarvester && !isRepairUnit(best)
			if candCombat != bestCombat {
				isBetterLeader = candCombat
			} else if u.WeightClass != best.WeightClass {
				isBetterLeader = u.WeightClass > best.WeightClass
			} else if u.SlotOffset != best.SlotOffset {
				isBetterLeader = u.SlotOffset < best.SlotOffset
			} else {
				isBetterLeader = u.SeqID < best.SeqID
			}
		}
		if isBetterLeader {
			leaderIdx = i
			leaderRankOrd = rank.RankOrder
			leaderPlace = pilot.FormationPlacementPref
		}
	}

	// Assign physical squad leadership & compact wingman slot offsets deterministically
	if leaderIdx >= 0 {
		slot := 1
		for i, u := range living {
			if i == leaderIdx {
				u.IsSquadLeader = true
				u.SlotOffset = 0
				u.Reforming = false
			} else {
				u.IsSquadLeader = false
				u.SlotOffset = slot
				slot++
			}
		}
	}

	// 2. Resolve the 3-tier Squad-Cohesive Base Loop fallback (Harvester > Repair > Skirmish)
	squadBaseDoc, squadBaseSlug := resolveSquadBaseLoopDoctrine(living, catalog)

	// 3A. Macro Layer Resolution:
	//   1. Admiral's Own Squad -> Admiral's equipped macro (detached flagship squad)
	//   2. All Other Squads -> Living Commander's equipped macro
	//   3. Fallback (no Admiral in flagship squad; no Commander in regular squad) -> Squad-Cohesive Base Loop
	var macroOwner *Unit
	if squadAdmiral != nil {
		macroOwner = squadAdmiral
	} else if squadCommander != nil {
		macroOwner = squadCommander
	}
	macroDoc, macroPilotID, macroDegraded := resolveLayerDoctrineWithFallback(macroOwner, "macro", catalog, squadBaseDoc)
	var macroResTier int16
	if !macroDegraded && macroDoc.MacroResourceTier != nil {
		macroResTier = *macroDoc.MacroResourceTier
	}

	// 3B. Tactical Layers Resolution (formation, targeting, tactical):
	//   1. Living Commander in Squad
	//   2. No Commander, Living Captain in Squad (fallback)
	//   3. No Commander, No Captain, Living Lieutenant(s) -> persist/select one living LT at random
	//   4. Otherwise (including Admiral + Ensigns only) -> Squad-Cohesive Base Loop
	var tacticalOwner *Unit
	var actingXOPilotID int
	switch {
	case squadCommander != nil:
		tacticalOwner = squadCommander
	case squadCaptain != nil:
		tacticalOwner = squadCaptain
	case len(squadLieutenants) > 0:
		if prevActingXO > 0 {
			for _, lt := range squadLieutenants {
				if lt.Brain.PilotID == prevActingXO {
					tacticalOwner = lt
					actingXOPilotID = prevActingXO
					break
				}
			}
		}
		if tacticalOwner == nil {
			chosen := squadLieutenants[rand.Intn(len(squadLieutenants))]
			tacticalOwner = chosen
			actingXOPilotID = chosen.Brain.PilotID
		}
	}

	formFallback := squadBaseDoc
	formFallback.FormationShape = "none"
	formDoc, formPilotID, formDegraded := resolveLayerDoctrineWithFallback(tacticalOwner, "formation", catalog, formFallback)
	targDoc, targPilotID, targDegraded := resolveLayerDoctrineWithFallback(tacticalOwner, "targeting", catalog, squadBaseDoc)
	tactDoc, tactPilotID, tactDegraded := resolveLayerDoctrineWithFallback(tacticalOwner, "tactical", catalog, squadBaseDoc)

	// Macro Sovereignty: when an active Macro is set by a living Commander or Admiral,
	// Targeting and Tactical doctrines may refine engagement but MUST NEVER contradict Macro.
	if !macroDegraded {
		if !models.IsTargetPriorityCompatibleWithMacro(macroDoc.MacroObjective, targDoc.TargetPriority) {
			targDoc.TargetPriority = models.DefaultTargetPriorityForMacro(macroDoc.MacroObjective)
			targPilotID = 0
			targDegraded = true
		}
		if !models.IsTacticalManeuverCompatibleWithMacro(macroDoc.MacroObjective, tactDoc.TacticalManeuver) {
			tactDoc.TacticalManeuver = models.DefaultTacticalManeuverForMacro(macroDoc.MacroObjective)
			tactDoc.FlankAngleDeg = 0
			tactPilotID = 0
			tactDegraded = true
		}
	}

	if leaderPlace == "" || (leaderPlace == "center" && !formDegraded && formDoc.FormationPlacement != "" && formDoc.FormationPlacement != "center") {
		leaderPlace = formDoc.FormationPlacement
	}

	// 3C. Behavioral Weights (aggression, caution, cohesionWeight):
	//   Strictly squad-local, driven by the squad's living Commander;
	//   fall back to DB baseline defaults whenever no Commander is present.
	baselineDoc := squadBaseDoc
	if defBase, ok := catalog.EnsignDefaultsByLayer["base_loop"]; ok && (defBase.Aggression > 0 || defBase.Caution > 0 || defBase.CohesionWeight > 0) {
		baselineDoc = defBase
	}
	squadAggr := clampFloat(baselineDoc.Aggression, 0, 1)
	squadCaut := clampFloat(baselineDoc.Caution, 0, 1)
	squadCoh := clampFloat(baselineDoc.CohesionWeight, 0, 1)
	if squadCommander != nil {
		if cdrPilot, ok := catalog.PilotsByID[squadCommander.Brain.PilotID]; ok {
			aggrSum, cautSum, cohSum := 0.0, 0.0, 0.0
			samples := 0.0
			for _, docID := range cdrPilot.DoctrineIDs {
				doc, ok := catalog.DoctrinesByID[docID]
				if !ok || !doc.IsEnabled {
					continue
				}
				if doc.Aggression > 0 || doc.Caution > 0 || doc.CohesionWeight > 0 {
					aggrSum += doc.Aggression
					cautSum += doc.Caution
					cohSum += doc.CohesionWeight
					samples += 1.0
				}
			}
			if samples > 0 {
				squadAggr = clampFloat(aggrSum/samples, 0, 1)
				squadCaut = clampFloat(cautSum/samples, 0, 1)
				squadCoh = clampFloat(cohSum/samples, 0, 1)
			}
		}
	}

	// 3D. Echelon Perk Links & Squad-Scoped Perks
	fullChain := echelon.FullChainOfCommand
	fleetPerkLinkActive := squadCommander != nil && echelon.LivingAdmiral != nil
	isAdmiralsOwnSquad := squadAdmiral != nil

	// Squad auras / CoC squad perks: emitter-side PreferredUnitClass gate
	squadMods := make([]models.UnitStatModifier, 0, 8)
	for _, u := range living {
		if u.Brain.PilotID <= 0 || !u.Brain.PreferredClassMatched {
			continue
		}
		pilot, ok := catalog.PilotsByID[u.Brain.PilotID]
		if !ok {
			continue
		}
		for _, perkID := range pilot.PerkIDs {
			perk, ok := catalog.PerksByID[perkID]
			if !ok || !perk.IsEnabled {
				continue
			}
			if perk.PerkCategory == "fleet_perk" || perk.ScopeType == "fleet" || perk.ScopeType == "battalion" {
				continue
			}
			if perk.ScopeType != "squad" {
				continue
			}
			if perk.RequiresFullChain && !fullChain {
				continue
			}
			squadMods = append(squadMods, resolvedPerkModifiers(perk)...)
		}
	}

	// 4. Bake flat runtime brain, perks (piloted only; drones immune), skills, and effective stats
	for _, u := range living {
		wasHydrated := u.Brain.Hydrated

		var baseDoc models.CatalogDoctrine
		if u.Brain.PilotID == 0 {
			baseDoc, _ = resolveDroneBaseLoopDoctrine(u, catalog)
		} else {
			baseDoc, _, _ = resolveLayerDoctrineWithFallback(u, "base_loop", catalog, squadBaseDoc)
		}

		u.Brain.Hydrated = true
		u.Brain.BaseLoopAggression = baseDoc.Aggression
		u.Brain.BaseLoopCaution = baseDoc.Caution
		u.Brain.BaseLoopCohesion = baseDoc.CohesionWeight
		u.Brain.BaseLoopDisengageHPPct = baseDoc.DisengageHPPct
		u.Brain.BaseLoopRangeMult = baseDoc.EngagementRangeMult

		u.Brain.EffectiveAggression = squadAggr
		u.Brain.EffectiveCaution = squadCaut
		u.Brain.EffectiveCohesion = squadCoh

		u.Brain.ActingXOPilotID = actingXOPilotID
		u.Brain.FleetPerkLinkActive = fleetPerkLinkActive
		u.Brain.SquadBaseLoopSlug = squadBaseSlug

		u.Brain.FormationShape = formDoc.FormationShape
		u.Brain.FormationSpacingPx = formDoc.SpacingPx
		u.Brain.LeaderPlacementPref = leaderPlace
		u.Brain.FormationSourcePilotID = formPilotID
		u.Brain.FormationDegraded = formDegraded

		u.Brain.TargetPriority = targDoc.TargetPriority
		u.Brain.TargetingSourcePilotID = targPilotID
		u.Brain.TargetingDegraded = targDegraded

		u.Brain.TacticalManeuver = tactDoc.TacticalManeuver
		u.Brain.FlankAngleDeg = tactDoc.FlankAngleDeg
		u.Brain.TacticalDisengageHPPct = tactDoc.DisengageHPPct
		u.Brain.TacticalRangeMult = tactDoc.EngagementRangeMult
		u.Brain.TacticalSourcePilotID = tactPilotID
		u.Brain.TacticalDegraded = tactDegraded

		u.Brain.MacroObjective = macroDoc.MacroObjective
		u.Brain.MacroResourceTier = macroResTier
		u.Brain.MacroSourcePilotID = macroPilotID
		u.Brain.MacroDegraded = macroDegraded

		u.Brain.FullChainOfCommand = fullChain

		// Drones (PilotID == 0) are strictly immune to ALL perks (Fleet, Battalion, Squad Aura, CoC).
		var allMods []models.UnitStatModifier
		pilot, hasPilot := catalog.PilotsByID[u.Brain.PilotID]
		if hasPilot && u.Brain.PilotID > 0 {
			allMods = make([]models.UnitStatModifier, 0, len(squadMods)+len(echelon.FleetPerkMods)+8)
			allMods = append(allMods, squadMods...)

			if fleetPerkLinkActive && len(echelon.FleetPerkMods) > 0 {
				allMods = append(allMods, echelon.FleetPerkMods...)
			}
			// Admiral's detached flagship squad does NOT benefit from a Battalion Captain
			if !isAdmiralsOwnSquad {
				if bnMods := echelon.BattalionPerkMods[u.BattalionID]; len(bnMods) > 0 {
					allMods = append(allMods, bnMods...)
				}
			}

			// Personal / class-affinity / command_auxiliaries perks activate ONLY on PreferredUnitClass
			if u.Brain.PreferredClassMatched {
				for _, perkID := range pilot.PerkIDs {
					perk, ok := catalog.PerksByID[perkID]
					if !ok || !perk.IsEnabled {
						continue
					}
					if perk.PerkCategory == "fleet_perk" || perk.ScopeType == "fleet" || perk.ScopeType == "battalion" {
						continue
					}
					if perk.ScopeType != "self" && perk.ScopeType != "command_auxiliaries" {
						continue
					}
					if perk.RequiresFullChain && !fullChain {
						continue
					}
					allMods = append(allMods, resolvedPerkModifiers(perk)...)
				}
			}
		}

		// Always recompute BakedBase cleanly from immutable ChassisBase (zero drift)
		applyPassiveModifiersToUnit(u, allMods, !wasHydrated)

		if hasPilot {
			// Hydrate runtime skills once at spawn (preserve running cooldowns on re-hydration)
			if !wasHydrated {
				hydrateUnitSkills(u, pilot, catalog, u.Brain.CooldownReductionPct)
			} else {
				updateSkillCooldownCaps(u, pilot, catalog, u.Brain.CooldownReductionPct)
			}
		}

		// Sync Formation & Doctrine projection for movement/targeting subsystems
		u.Formation = formDoc.FormationShape
		u.Doctrine = projectBrainToDoctrineKey(u)
	}
}

// HandlePilotDeathAndSuccession performs surgical degradation and next-in-command succession
// whenever a squad member dies.
func HandlePilotDeathAndSuccession(deadUnit *Unit, squadMembers []*Unit, catalog *models.PilotCatalogSnapshot) bool {
	return HandlePilotDeathAndSuccessionWithEchelon(deadUnit, squadMembers, catalog, nil)
}

// HandlePilotDeathAndSuccessionWithEchelon performs squad re-hydration against a live FactionEchelonContext.
func HandlePilotDeathAndSuccessionWithEchelon(deadUnit *Unit, squadMembers []*Unit, catalog *models.PilotCatalogSnapshot, echelon *FactionEchelonContext) bool {
	if deadUnit == nil || catalog == nil || len(squadMembers) == 0 {
		return false
	}
	hasLiving := false
	for _, m := range squadMembers {
		if m != nil && !m.IsDestroyed && m != deadUnit && !m.IsBase {
			hasLiving = true
			break
		}
	}
	if !hasLiving {
		return false
	}
	HydrateSquadBrainWithEchelon(squadMembers, catalog, echelon)
	return true
}

// HydrateSoloEnsignBrain hydrates a standalone unit (such as a persistent Admiral auxiliary
// or individually deployed drone) strictly from the 3 canonical Base Loops (or unit DefaultBaseLoopSlug).
func HydrateSoloEnsignBrain(u *Unit, catalog *models.PilotCatalogSnapshot, auxHPMult float64) {
	if u == nil || catalog == nil {
		return
	}
	if u.ChassisBase.HullBase <= 0 && u.HullBase > 0 {
		CaptureChassisBase(u)
	}
	baseDoc, usedCustomBase := resolveDroneBaseLoopDoctrine(u, catalog)
	squadBaseDoc, squadBaseSlug := resolveSquadBaseLoopDoctrine([]*Unit{u}, catalog)
	if !usedCustomBase && baseDoc.Slug == "" {
		baseDoc = squadBaseDoc
	}

	pickFallback := func(layer string) models.CatalogDoctrine {
		if d, ok := catalog.EnsignDefaultsByLayer[layer]; ok {
			return d
		}
		return baseDoc
	}
	formDoc := pickFallback("formation")
	if formDoc.FormationShape == "" {
		formDoc.FormationShape = "none"
	}
	targDoc := pickFallback("targeting")
	tactDoc := pickFallback("tactical")
	macroDoc := pickFallback("macro")

	u.Brain.Hydrated = true
	u.Brain.SquadBaseLoopSlug = squadBaseSlug
	u.Brain.BaseLoopAggression = baseDoc.Aggression
	u.Brain.BaseLoopCaution = baseDoc.Caution
	u.Brain.BaseLoopCohesion = baseDoc.CohesionWeight
	u.Brain.BaseLoopDisengageHPPct = baseDoc.DisengageHPPct
	u.Brain.BaseLoopRangeMult = baseDoc.EngagementRangeMult
	u.Brain.EffectiveAggression = clampFloat(baseDoc.Aggression, 0, 1)
	u.Brain.EffectiveCaution = clampFloat(baseDoc.Caution, 0, 1)
	u.Brain.EffectiveCohesion = clampFloat(baseDoc.CohesionWeight, 0, 1)

	u.Brain.FormationShape = "none"
	u.Brain.FormationSpacingPx = formDoc.SpacingPx
	u.Brain.LeaderPlacementPref = formDoc.FormationPlacement
	u.Brain.FormationDegraded = true

	u.Brain.TargetPriority = targDoc.TargetPriority
	u.Brain.TargetingDegraded = true

	u.Brain.TacticalManeuver = tactDoc.TacticalManeuver
	u.Brain.FlankAngleDeg = tactDoc.FlankAngleDeg
	u.Brain.TacticalDisengageHPPct = tactDoc.DisengageHPPct
	u.Brain.TacticalRangeMult = tactDoc.EngagementRangeMult
	u.Brain.TacticalDegraded = true

	u.Brain.MacroObjective = macroDoc.MacroObjective
	u.Brain.MacroDegraded = true

	if usedCustomBase {
		if baseDoc.SpacingPx > 0 {
			u.Brain.FormationSpacingPx = baseDoc.SpacingPx
		}
		if baseDoc.FormationPlacement != "" {
			u.Brain.LeaderPlacementPref = baseDoc.FormationPlacement
		}
		if baseDoc.TargetPriority != "" {
			u.Brain.TargetPriority = baseDoc.TargetPriority
		}
		if baseDoc.TacticalManeuver != "" {
			u.Brain.TacticalManeuver = baseDoc.TacticalManeuver
		}
		if baseDoc.FlankAngleDeg > 0 {
			u.Brain.FlankAngleDeg = baseDoc.FlankAngleDeg
		}
		if baseDoc.MacroObjective != "" {
			u.Brain.MacroObjective = baseDoc.MacroObjective
		}
	}

	var auxMods []models.UnitStatModifier
	if auxHPMult != 0 {
		auxMods = []models.UnitStatModifier{
			{VarKey: "hullBase", Op: models.ModOpPercent, Value: auxHPMult},
			{VarKey: "shieldBase", Op: models.ModOpPercent, Value: auxHPMult},
		}
	}
	applyPassiveModifiersToUnit(u, auxMods, true)

	u.Formation = "none"
	u.Doctrine = projectBrainToDoctrineKey(u)
}

func resolveDroneBaseLoopDoctrine(u *Unit, catalog *models.PilotCatalogSnapshot) (models.CatalogDoctrine, bool) {
	if u != nil && catalog != nil && u.Brain.PilotID == 0 && u.DefaultBaseLoopSlug != "" {
		if catalog.DoctrinesBySlug != nil {
			if doc, ok := catalog.DoctrinesBySlug[u.DefaultBaseLoopSlug]; ok && doc.IsEnabled && doc.BrainLayer == "base_loop" {
				return doc, true
			}
		}
		for _, doc := range catalog.DoctrinesByID {
			if doc.Slug == u.DefaultBaseLoopSlug && doc.IsEnabled && doc.BrainLayer == "base_loop" {
				return doc, true
			}
		}
	}
	if u != nil && catalog != nil {
		if defDoc, ok := catalog.EnsignDefaultsByLayer["base_loop"]; ok {
			return defDoc, false
		}
		doc, _ := resolveSquadBaseLoopDoctrine([]*Unit{u}, catalog)
		return doc, false
	}
	return models.CatalogDoctrine{BrainLayer: "base_loop"}, false
}

func resolveLayerDoctrineWithFallback(owner *Unit, layer string, catalog *models.PilotCatalogSnapshot, fallback models.CatalogDoctrine) (models.CatalogDoctrine, int, bool) {
	if owner != nil && owner.Brain.PilotID > 0 {
		if pilot, ok := catalog.PilotsByID[owner.Brain.PilotID]; ok {
			for _, docID := range pilot.DoctrineIDs {
				if doc, ok := catalog.DoctrinesByID[docID]; ok && doc.IsEnabled && doc.BrainLayer == layer {
					return doc, pilot.PilotID, false
				}
			}
		}
	}
	if fallback.Slug != "" || fallback.MacroObjective != "" || fallback.TargetPriority != "" || fallback.TacticalManeuver != "" || fallback.FormationShape != "" {
		return fallback, 0, true
	}
	if defDoc, ok := catalog.EnsignDefaultsByLayer[layer]; ok {
		return defDoc, 0, true
	}
	return models.CatalogDoctrine{BrainLayer: layer}, 0, true
}

func resolveLayerDoctrine(owner *Unit, layer string, catalog *models.PilotCatalogSnapshot) (models.CatalogDoctrine, int, bool) {
	return resolveLayerDoctrineWithFallback(owner, layer, catalog, models.CatalogDoctrine{})
}

func projectBrainToDoctrineKey(u *Unit) string {
	if u.IsHarvester {
		return "harvesting_loop"
	}
	if isRepairUnit(u) {
		return "healing_loop"
	}
	if u.ForceBaseDefense {
		return "base"
	}
	// Active Macro takes precedence over contradictory TargetPriority; only allow TargetPriority
	// to project a doctrine key when Macro is degraded or TargetPriority is Macro-compatible.
	if u.Brain.MacroDegraded || models.IsTargetPriorityCompatibleWithMacro(u.Brain.MacroObjective, u.Brain.TargetPriority) {
		switch u.Brain.TargetPriority {
		case "harvesters":
			return "harvester_hunter"
		case "cargo_carriers":
			return "cargo_hunter"
		case "flagship":
			return "flagship"
		case "enemy_base":
			return "base"
		case "ally_base_defense":
			return "base"
		case "ally_harvester_escort":
			return "harvester_escort"
		}
	}
	switch u.Brain.MacroObjective {
	case "defend_ally_base", "home_defense":
		return "base"
	case "defend_ally_flagship":
		return "defend_ally_flagship"
	case "defend_ally_harvesters", "escort_convoy", "economic_harvest":
		return "harvester_escort"
	case "attack_enemy_base", "base_siege":
		return "base"
	case "attack_enemy_flagship", "flagship_spearhead":
		return "flagship"
	case "attack_enemy_harvesters", "cargo_raid":
		return "harvester_hunter"
	case "gatekeep_resource_node", "map_control":
		return "map_control"
	default:
		return "nearest_threat"
	}
}
