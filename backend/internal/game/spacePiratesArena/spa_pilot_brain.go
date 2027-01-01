package spacePiratesArena

import (
	"math"
	"strings"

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
	CompiledPayload     models.CompiledPayloadSpec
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
	TargetPriority                string
	TargetingSourcePilotID        int
	TargetingDegraded             bool
	TargetingMacroOverrideAllowed bool

	// Layer 4: Tactical (Captain)
	TacticalManeuver             string
	FlankAngleDeg                float64
	TacticalDisengageHPPct       float64
	TacticalRangeMult            float64
	TacticalSourcePilotID        int
	TacticalDegraded             bool
	TacticalMacroOverrideAllowed bool

	// Optional flat doctrine ExtraParams overrides parsed once at squad hydration
	KiteFracOverride          float64
	EscortPeelRangeOverride   float64
	EscortOrbitRadiusOverride float64

	// Layer 5: Macro (Admiral for own squad / Commander for regular squad)
	MacroObjective     string
	MacroResourceTier  int16
	MacroSourcePilotID int
	MacroDegraded      bool

	// Full Chain of Command (fleet-wide: living AI Admiral + >=1 living Captain; Flagship/Fleet Commander excluded)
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
		CompiledPayload:     u.CompiledPayload,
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
	u.CompiledPayload = b.CompiledPayload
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
	return r.IsFlagshipOnly || r.CommandScope == "flagship"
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
//   - Living AI Admiral (excludes Flagship/Fleet Commander)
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
	ov = models.NormalizeFlagshipUnitOverrides(ov)
	if ov.Speed != nil && *ov.Speed > 0 {
		cfg.Speed = *ov.Speed
	}
	if ov.TurnRate != nil && *ov.TurnRate > 0 {
		cfg.TurnRate = *ov.TurnRate
	}
	if ov.Acceleration != nil && *ov.Acceleration > 0 {
		cfg.ExtendedStats.AccelerationCurve = *ov.Acceleration
	}
	if ov.CanFire != nil {
		cfg.CanFire = *ov.CanFire
	}
	if ov.WeaponDeliveryType != nil {
		cfg.ExtendedStats.WeaponDeliveryType = models.NormalizeSPAWeaponDeliveryType(*ov.WeaponDeliveryType)
	}
	if ov.ProjType != nil {
		cfg.ProjType = models.NormalizeSPAProjType(*ov.ProjType, cfg.CanFire)
	} else {
		cfg.ProjType = models.NormalizeSPAProjType(cfg.ProjType, cfg.CanFire)
	}
	if ov.WeaponPayloadType != nil {
		cfg.ExtendedStats.WeaponPayloadType = strings.ToLower(strings.TrimSpace(*ov.WeaponPayloadType))
	}
	if len(ov.PayloadConfig) > 0 {
		if cfg.ExtendedStats.PayloadConfig == nil || ov.WeaponPayloadType != nil {
			cfg.ExtendedStats.PayloadConfig = make(map[string]interface{}, len(ov.PayloadConfig))
		}
		for k, v := range ov.PayloadConfig {
			cfg.ExtendedStats.PayloadConfig[k] = v
		}
	}
	if ov.BeamRaycastDuration != nil && *ov.BeamRaycastDuration >= 0 {
		cfg.ExtendedStats.BeamRaycastDuration = *ov.BeamRaycastDuration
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
		if ov.WeaponDeliveryType == nil && *ov.BurstCount > 1 && cfg.ExtendedStats.WeaponDeliveryType == "single" {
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

// HydrateFlagshipFleetCommander hydrates a seat's Flagship with its slotted Fleet Commander
// (is_fleet_commander = true, any rank), applying sparse Flagship Moveset overrides
// (Thrust/Velocity + Weapons only — zero perks and zero Shield/Hull/Armor changes).
// Never touches AI squads or FullChainOfCommand.
func HydrateFlagshipFleetCommander(flagship *Unit, catalog *models.PilotCatalogSnapshot) {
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

