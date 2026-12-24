package spacePiratesArena

import (
	"math"
	"sort"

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
	PreferredUnitClass      string
	PreferredClassMatched   bool
	FormationPlacementPref  string
	IsAdmiralTier           bool
	CommandShipAuxCap       int
	CommandShipAuxUnitClass string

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

	// Layer 5: Macro (Admiral / Grand Admiral)
	MacroObjective     string
	MacroSourcePilotID int
	MacroDegraded      bool

	// Full Chain of Command (all 5 distinct chain_tier_group tiers alive in squad)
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
	maxAmmo := u.AmmoRemaining
	if maxAmmo == 0 {
		maxAmmo = -1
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

// HydrateSquadBrain resolves all 5 brain layers, officer succession, preferred-class affinities,
// officer squad auras, Full Chain of Command perks, and flat runtime skills for every living member
// of a squad using the immutable in-memory PilotCatalogSnapshot (zero DB/JSONB work).
func HydrateSquadBrain(members []*Unit, catalog *models.PilotCatalogSnapshot) {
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

	// 1. Identify each living member's pilot + rank metadata, highest-ranking living officer,
	//    distinct chain_tier_group presence, and each brain layer's living officer owner.
	var (
		leaderIdx     = -1
		leaderRankOrd = int16(-1)
		leaderPlace   string
		hasEnsign     bool
		hasLieutenant bool
		hasCommander  bool
		hasCaptain    bool
		hasAdmiral    bool

		formationOwner *Unit
		targetingOwner *Unit
		tacticalOwner  *Unit
		macroOwner     *Unit
	)

	for i, u := range living {
		pilot, hasPilot := catalog.PilotsByID[u.Brain.PilotID]
		if !hasPilot {
			u.Brain.RankSlug = ""
			u.Brain.RankOrder = 0
			u.Brain.ChainTierGroup = ""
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
		u.Brain.PreferredUnitClass = pilot.PreferredUnitClass
		u.Brain.PreferredClassMatched = pilot.PreferredUnitClass != "" && u.UnitType == pilot.PreferredUnitClass
		u.Brain.FormationPlacementPref = pilot.FormationPlacementPref
		u.Brain.IsAdmiralTier = rank.IsAdmiralTier
		u.Brain.CommandShipAuxCap = int(pilot.CommandShipAuxCap)
		u.Brain.CommandShipAuxUnitClass = pilot.CommandShipAuxUnitClass

		switch rank.ChainTierGroup {
		case "ensign":
			hasEnsign = true
		case "lieutenant":
			hasLieutenant = true
		case "commander":
			hasCommander = true
		case "captain":
			hasCaptain = true
		case "admiral":
			hasAdmiral = true
		}

		// Layer ownership: strictly governed by the officer rank owning that brain layer
		switch rank.BrainLayer {
		case "formation":
			if formationOwner == nil || rank.RankOrder > formationOwner.Brain.RankOrder {
				formationOwner = u
			}
		case "targeting":
			if targetingOwner == nil || rank.RankOrder > targetingOwner.Brain.RankOrder {
				targetingOwner = u
			}
		case "tactical":
			if tacticalOwner == nil || rank.RankOrder > tacticalOwner.Brain.RankOrder {
				tacticalOwner = u
			}
		case "macro":
			if macroOwner == nil || rank.RankOrder > macroOwner.Brain.RankOrder {
				macroOwner = u
			}
		}

		// Highest-ranking living officer becomes squad leader & sets formation placement preference.
		// On equal rank ties, prefer combat ships over harvesters/repair units, then higher WeightClass.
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

	// Assign squad leadership & compact wingman slot offsets deterministically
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

	// 2. Resolve each of the 4 officer brain layers strictly from the living owner OR
	//    PostgreSQL's EnsignDefaultsByLayer (zero hardcoded Go fallbacks).
	formDoc, formPilotID, formDegraded := resolveLayerDoctrine(formationOwner, "formation", catalog)
	targDoc, targPilotID, targDegraded := resolveLayerDoctrine(targetingOwner, "targeting", catalog)
	tactDoc, tactPilotID, tactDegraded := resolveLayerDoctrine(tacticalOwner, "tactical", catalog)
	macroDoc, macroPilotID, macroDegraded := resolveLayerDoctrine(macroOwner, "macro", catalog)

	if leaderPlace == "" || (leaderPlace == "center" && !formDegraded && formDoc.FormationPlacement != "" && formDoc.FormationPlacement != "center") {
		leaderPlace = formDoc.FormationPlacement
	}

	fullChain := hasEnsign && hasLieutenant && hasCommander && hasCaptain && hasAdmiral

	// 3. Collect squad-scoped perk modifiers (squad_aura + chain_of_command) from all living members
	squadMods := make([]models.UnitStatModifier, 0, 8)
	for _, u := range living {
		pilot, ok := catalog.PilotsByID[u.Brain.PilotID]
		if !ok {
			continue
		}
		for _, perkID := range pilot.PerkIDs {
			perk, ok := catalog.PerksByID[perkID]
			if !ok || !perk.IsEnabled {
				continue
			}
			// Scope guard: Phase 6 fleet perks are intentionally inactive during Phases 1-5
			if perk.PerkCategory == "fleet_perk" || perk.ScopeType == "fleet" {
				continue
			}
			if perk.ScopeType != "squad" {
				continue
			}
			if perk.RequiresPreferredClass && !u.Brain.PreferredClassMatched {
				continue
			}
			if perk.RequiresFullChain && !fullChain {
				continue
			}
			squadMods = append(squadMods, resolvedPerkModifiers(perk)...)
		}
	}

	// 4. Bake flat runtime brain, personal perks, skills, and effective stats onto each living ship
	for _, u := range living {
		wasHydrated := u.Brain.Hydrated

		var baseDoc models.CatalogDoctrine
		usedDroneFallback := false
		usedCustomBaseLoop := false
		if u.Brain.PilotID == 0 {
			baseDoc, usedDroneFallback = resolveDroneBaseLoopDoctrine(u, catalog)
		} else {
			var basePilotID int
			var baseDegraded bool
			baseDoc, basePilotID, baseDegraded = resolveLayerDoctrine(u, "base_loop", catalog)
			usedCustomBaseLoop = basePilotID > 0 && !baseDegraded && !baseDoc.IsEnsignDefault
		}

		u.Brain.Hydrated = true
		u.Brain.BaseLoopAggression = baseDoc.Aggression
		u.Brain.BaseLoopCaution = baseDoc.Caution
		u.Brain.BaseLoopCohesion = baseDoc.CohesionWeight
		u.Brain.BaseLoopDisengageHPPct = baseDoc.DisengageHPPct
		u.Brain.BaseLoopRangeMult = baseDoc.EngagementRangeMult

		// Blend aggression, caution, and cohesion across personal base_loop + all active (non-degraded) officer layers
		aggrSum, cautSum, cohSum := baseDoc.Aggression, baseDoc.Caution, baseDoc.CohesionWeight
		weightSamples := 1.0
		addLayerWeights := func(doc models.CatalogDoctrine, degraded bool) {
			if degraded {
				return
			}
			// Only include layers whose sliders were configured (avoid pulling toward 0 on minimal test fixtures)
			if doc.Aggression > 0 || doc.Caution > 0 || doc.CohesionWeight > 0 {
				aggrSum += doc.Aggression
				cautSum += doc.Caution
				cohSum += doc.CohesionWeight
				weightSamples += 1.0
			}
		}
		addLayerWeights(formDoc, formDegraded)
		addLayerWeights(targDoc, targDegraded)
		addLayerWeights(tactDoc, tactDegraded)
		addLayerWeights(macroDoc, macroDegraded)
		u.Brain.EffectiveAggression = clampFloat(aggrSum/weightSamples, 0, 1)
		u.Brain.EffectiveCaution = clampFloat(cautSum/weightSamples, 0, 1)
		u.Brain.EffectiveCohesion = clampFloat(cohSum/weightSamples, 0, 1)

		effFormSpacing := formDoc.SpacingPx
		effLeaderPlace := leaderPlace
		effTargetPriority := targDoc.TargetPriority
		effTactManeuver := tactDoc.TacticalManeuver
		effFlankAngle := tactDoc.FlankAngleDeg
		effMacroObjective := macroDoc.MacroObjective
		if usedDroneFallback || usedCustomBaseLoop {
			if formDegraded {
				if baseDoc.SpacingPx > 0 {
					effFormSpacing = baseDoc.SpacingPx
				}
				if baseDoc.FormationPlacement != "" {
					effLeaderPlace = baseDoc.FormationPlacement
				}
			}
			if targDegraded && baseDoc.TargetPriority != "" {
				effTargetPriority = baseDoc.TargetPriority
			}
			if tactDegraded {
				if baseDoc.TacticalManeuver != "" {
					effTactManeuver = baseDoc.TacticalManeuver
				}
				if baseDoc.FlankAngleDeg > 0 {
					effFlankAngle = baseDoc.FlankAngleDeg
				}
			}
			if macroDegraded && baseDoc.MacroObjective != "" {
				effMacroObjective = baseDoc.MacroObjective
			}
		}

		u.Brain.FormationShape = formDoc.FormationShape
		u.Brain.FormationSpacingPx = effFormSpacing
		u.Brain.LeaderPlacementPref = effLeaderPlace
		u.Brain.FormationSourcePilotID = formPilotID
		u.Brain.FormationDegraded = formDegraded

		u.Brain.TargetPriority = effTargetPriority
		u.Brain.TargetingSourcePilotID = targPilotID
		u.Brain.TargetingDegraded = targDegraded

		u.Brain.TacticalManeuver = effTactManeuver
		u.Brain.FlankAngleDeg = effFlankAngle
		u.Brain.TacticalDisengageHPPct = tactDoc.DisengageHPPct
		u.Brain.TacticalRangeMult = tactDoc.EngagementRangeMult
		u.Brain.TacticalSourcePilotID = tactPilotID
		u.Brain.TacticalDegraded = tactDegraded

		u.Brain.MacroObjective = effMacroObjective
		u.Brain.MacroSourcePilotID = macroPilotID
		u.Brain.MacroDegraded = macroDegraded

		u.Brain.FullChainOfCommand = fullChain

		// Combine squad-wide perks with personal + class_affinity + command_auxiliaries perks
		allMods := make([]models.UnitStatModifier, 0, len(squadMods)+8)
		allMods = append(allMods, squadMods...)

		pilot, hasPilot := catalog.PilotsByID[u.Brain.PilotID]
		if hasPilot {
			for _, perkID := range pilot.PerkIDs {
				perk, ok := catalog.PerksByID[perkID]
				if !ok || !perk.IsEnabled {
					continue
				}
				if perk.PerkCategory == "fleet_perk" || perk.ScopeType == "fleet" {
					continue
				}
				if perk.ScopeType != "self" && perk.ScopeType != "command_auxiliaries" {
					continue
				}
				if perk.RequiresPreferredClass && !u.Brain.PreferredClassMatched {
					continue
				}
				if perk.RequiresFullChain && !fullChain {
					continue
				}
				allMods = append(allMods, resolvedPerkModifiers(perk)...)
			}
		}

		// Reset to immutable chassis baseline and apply all passive perk modifiers cleanly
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
// whenever a squad member dies. Only the dead officer's brain layer degrades to DB Ensign default;
// all surviving officers retain their active layers.
func HandlePilotDeathAndSuccession(deadUnit *Unit, squadMembers []*Unit, catalog *models.PilotCatalogSnapshot) bool {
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
	HydrateSquadBrain(squadMembers, catalog)
	return true
}

// HydrateSoloEnsignBrain hydrates a standalone unit (such as a persistent Admiral auxiliary)
// strictly from PostgreSQL's EnsignDefaultsByLayer (zero hardcoded Go fallbacks).
func HydrateSoloEnsignBrain(u *Unit, catalog *models.PilotCatalogSnapshot, auxHPMult float64) {
	if u == nil || catalog == nil {
		return
	}
	if u.ChassisBase.HullBase <= 0 && u.HullBase > 0 {
		CaptureChassisBase(u)
	}
	baseDoc, usedDroneFallback := resolveDroneBaseLoopDoctrine(u, catalog)
	formDoc := catalog.EnsignDefaultsByLayer["formation"]
	targDoc := catalog.EnsignDefaultsByLayer["targeting"]
	tactDoc := catalog.EnsignDefaultsByLayer["tactical"]
	macroDoc := catalog.EnsignDefaultsByLayer["macro"]

	u.Brain.Hydrated = true
	u.Brain.BaseLoopAggression = baseDoc.Aggression
	u.Brain.BaseLoopCaution = baseDoc.Caution
	u.Brain.BaseLoopCohesion = baseDoc.CohesionWeight
	u.Brain.BaseLoopDisengageHPPct = baseDoc.DisengageHPPct
	u.Brain.BaseLoopRangeMult = baseDoc.EngagementRangeMult
	u.Brain.EffectiveAggression = clampFloat(baseDoc.Aggression, 0, 1)
	u.Brain.EffectiveCaution = clampFloat(baseDoc.Caution, 0, 1)
	u.Brain.EffectiveCohesion = clampFloat(baseDoc.CohesionWeight, 0, 1)

	u.Brain.FormationShape = formDoc.FormationShape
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

	if usedDroneFallback {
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

	u.Formation = formDoc.FormationShape
	u.Doctrine = projectBrainToDoctrineKey(u)
}

// CountLivingAdmiralAuxiliaries returns the number of surviving auxiliary ships owned by admiralPilotID
// on seatIdx. Auxiliaries persist across Command Ship death and count toward cap across respawns.
func CountLivingAdmiralAuxiliaries(units map[string]*Unit, seatIdx int8, admiralPilotID int) int {
	if admiralPilotID <= 0 {
		return 0
	}
	count := 0
	for _, u := range units {
		if u == nil || u.IsDestroyed || u.IsBase {
			continue
		}
		if u.SeatIndex == seatIdx && u.OwnerAdmiralPilotID == admiralPilotID {
			count++
		}
	}
	return count
}

// EffectiveAdmiralAuxCap returns the Admiral's total auxiliary capacity (base + active perks).
func EffectiveAdmiralAuxCap(admiral *Unit) int {
	if admiral == nil || !admiral.Brain.IsAdmiralTier || !admiral.IsCommandShip {
		return 0
	}
	total := admiral.Brain.CommandShipAuxCap + int(math.Round(admiral.Brain.AuxCapAdd))
	if total < 0 {
		return 0
	}
	return total
}

// DeployAdmiralAuxiliaryLocked spawns one persistent auxiliary unit for an Admiral piloting a Command Ship,
// respecting the Admiral's CommandShipAuxCap across Command Ship respawns.
func (r *ArenaRoom) DeployAdmiralAuxiliaryLocked(admiral *Unit) *Unit {
	if admiral == nil || admiral.IsDestroyed || !admiral.IsCommandShip || !admiral.Brain.IsAdmiralTier {
		return nil
	}
	if admiral.Brain.PilotID <= 0 || admiral.Brain.CommandShipAuxUnitClass == "" {
		return nil
	}
	auxCap := EffectiveAdmiralAuxCap(admiral)
	if auxCap <= 0 {
		return nil
	}
	livingAux := CountLivingAdmiralAuxiliaries(r.units, admiral.SeatIndex, admiral.Brain.PilotID)
	if livingAux >= auxCap {
		return nil
	}

	auxClass := admiral.Brain.CommandShipAuxUnitClass
	cfg, ok := r.config.Units[auxClass]
	if !ok || !cfg.IsEnabled || cfg.IsBase {
		return nil
	}

	angleOffset := admiral.Angle + float64(livingAux+1)*0.9
	spawnDist := math.Max(68.0, UnitHitboxRadius(admiral)+34.0)
	spawnPos := Vec2{
		X: clampFloat(admiral.Pos.X+math.Cos(angleOffset)*spawnDist, 40, r.world.ArenaWidth-40),
		Y: clampFloat(admiral.Pos.Y+math.Sin(angleOffset)*spawnDist, 40, r.world.ArenaHeight-40),
	}

	// SquadID = 0 so auxiliary persists independently when the Command Ship is destroyed
	aux := r.spawnUnitLocked(admiral.SeatIndex, auxClass, spawnPos, 0, admiral.BattalionID, false, "", "", 0)
	if aux == nil {
		return nil
	}
	aux.OwnerAdmiralPilotID = admiral.Brain.PilotID
	HydrateSoloEnsignBrain(aux, &r.config.PilotCatalog, admiral.Brain.AuxHPMult)
	return aux
}

// StepPilotSkills advances all active pilot skill timers and triggers deterministically in the 60Hz loop.
func (r *ArenaRoom) StepPilotSkills() {
	// 1. Restore any unit whose live stats were temporarily modified by skills last tick,
	//    reset per-tick temp accumulators, and tick passive hull regen perks.
	skillEmitters := make([]*Unit, 0, 16)
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase {
			continue
		}
		if u.Brain.ActiveSkillModDirty {
			restoreUnitFromSnapshot(u, &u.BakedBase)
			clampAndSyncUnitVitals(u, false)
			u.Brain.ActiveSkillModDirty = false
		}
		u.Brain.TempDamageTakenMult = 0
		u.Brain.BypassShieldRegenDelay = false

		if u.Brain.Hydrated && u.Brain.HullRegenAdd > 0 && u.HullBase > 0 {
			addUniformHull(u, u.Brain.HullRegenAdd/TickRateHz)
		}
		if u.Brain.Hydrated && u.Skills.Count > 0 {
			skillEmitters = append(skillEmitters, u)
		}
	}

	// Deterministic SeqID ordering guarantees identical outcomes when multiple skills apply ModOpSet/ModOpBool
	if len(skillEmitters) > 1 {
		sort.Slice(skillEmitters, func(i, j int) bool {
			return skillEmitters[i].SeqID < skillEmitters[j].SeqID
		})
	}

	// Collect units triggering deployAuxiliary to avoid mutating r.units map during iteration
	var pendingAuxSpawns []*Unit

	// 2. Step skill cooldowns, active durations, and new triggers
	for _, u := range skillEmitters {
		for i := 0; i < u.Skills.Count; i++ {
			sk := &u.Skills.Slots[i]
			if sk.CooldownRemaining > 0 {
				sk.CooldownRemaining--
			}
			if sk.ActiveTicksRemaining > 0 {
				sk.ActiveTicksRemaining--
				r.applyActiveSkillTickLocked(u, sk)
			}

			if sk.CooldownRemaining > 0 {
				continue
			}
			if !r.shouldTriggerPilotSkillLocked(u, sk) {
				continue
			}

			// Trigger skill
			sk.HasTriggered = true
			sk.LastTriggerTick = r.tick
			sk.CooldownRemaining = sk.CooldownTicks
			if sk.HasDeployAux {
				pendingAuxSpawns = append(pendingAuxSpawns, u)
			}
			if sk.DurationTicks > 0 {
				// Apply tick 1 immediately and schedule remaining (DurationTicks - 1) ticks
				// so a DurationTicks skill executes for exact DurationTicks total ticks.
				sk.ActiveTicksRemaining = sk.DurationTicks - 1
				r.applyActiveSkillTickLocked(u, sk)
			} else {
				r.applyInstantSkillEffectLocked(u, sk)
			}
		}
	}

	// 3. Clamp/sync all units that received temporary skill stat modifications this tick
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || !u.Brain.ActiveSkillModDirty {
			continue
		}
		clampUnitTuningBounds(u)
		clampAndSyncUnitVitals(u, false)
	}

	for _, adm := range pendingAuxSpawns {
		r.DeployAdmiralAuxiliaryLocked(adm)
	}
}

func (r *ArenaRoom) shouldTriggerPilotSkillLocked(u *Unit, sk *ActivePilotSkill) bool {
	switch sk.TriggerType {
	case "on_cooldown":
		if sk.HasDeployAux {
			return u.IsCommandShip && u.Brain.IsAdmiralTier &&
				CountLivingAdmiralAuxiliaries(r.units, u.SeatIndex, u.Brain.PilotID) < EffectiveAdmiralAuxCap(u)
		}
		return true
	case "on_low_shield":
		return u.ShieldBase > 0 && averageShieldRatio(u) <= sk.ThresholdPct
	case "on_low_hull":
		return u.HullBase > 0 && math.Min(averageHullRatio(u), minHullRatio(u)) <= sk.ThresholdPct
	case "on_enemy_in_range", "on_squad_engaged":
		return u.IsFiring || u.CachedTargetID != ""
	case "on_ally_low_hp":
		for _, ally := range r.units {
			if ally == nil || ally.IsDestroyed || ally.IsBase || ally.SeatIndex != u.SeatIndex {
				continue
			}
			if u.SquadID > 0 && ally.SquadID != u.SquadID {
				continue
			}
			if math.Min(averageHullRatio(ally), minHullRatio(ally)) <= sk.ThresholdPct {
				return true
			}
		}
		return false
	case "on_kill":
		return u.LastKillTick > 0 && u.LastKillTick > sk.LastTriggerTick && r.tick <= u.LastKillTick+15
	case "on_cargo_full":
		return u.IsHarvester && u.CargoCapacity > 0 && u.CargoHeld >= u.CargoCapacity
	case "on_flagship_threatened":
		return u.IsCommandShip && (averageShieldRatio(u) <= sk.ThresholdPct || math.Min(averageHullRatio(u), minHullRatio(u)) <= sk.ThresholdPct)
	case "on_spawn":
		return !sk.HasTriggered
	default:
		return false
	}
}

func (r *ArenaRoom) forEachSkillTargetLocked(src *Unit, sk *ActivePilotSkill, fn func(target *Unit)) {
	switch sk.ScopeType {
	case "self":
		fn(src)
	case "squad":
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != src.SeatIndex {
				continue
			}
			if src.SquadID > 0 && u.SquadID != src.SquadID {
				continue
			}
			fn(u)
		}
	case "radius_allies", "battalion":
		rSq := sk.Radius * sk.Radius
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != src.SeatIndex {
				continue
			}
			if sk.ScopeType == "battalion" && src.BattalionID > 0 && u.BattalionID != src.BattalionID {
				continue
			}
			if sk.Radius > 0 {
				dx, dy := u.Pos.X-src.Pos.X, u.Pos.Y-src.Pos.Y
				if dx*dx+dy*dy > rSq {
					continue
				}
			}
			fn(u)
		}
	case "command_auxiliaries":
		if src.Brain.PilotID <= 0 {
			return
		}
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != src.SeatIndex {
				continue
			}
			if u.OwnerAdmiralPilotID == src.Brain.PilotID {
				fn(u)
			}
		}
	case "radius_enemies":
		rad := sk.Radius
		if rad <= 0 {
			rad = 240.0
		}
		rSq := rad * rad
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || isResourceHealthBase(u) || u.SeatIndex == src.SeatIndex {
				continue
			}
			dx, dy := u.Pos.X-src.Pos.X, u.Pos.Y-src.Pos.Y
			if dx*dx+dy*dy <= rSq {
				fn(u)
			}
		}
	case "single_target":
		if src.CachedTargetID == "" {
			return
		}
		target := r.units[src.CachedTargetID]
		if target == nil || target.IsDestroyed || isResourceHealthBase(target) || target.SeatIndex == src.SeatIndex {
			return
		}
		if sk.Radius > 0 {
			dx, dy := target.Pos.X-src.Pos.X, target.Pos.Y-src.Pos.Y
			if dx*dx+dy*dy > sk.Radius*sk.Radius {
				return
			}
		}
		fn(target)
	}
}

func (r *ArenaRoom) applyActiveSkillTickLocked(src *Unit, sk *ActivePilotSkill) {
	if sk.ModCount == 0 {
		return
	}
	durationTicks := math.Max(1.0, float64(sk.DurationTicks))
	r.forEachSkillTargetLocked(src, sk, func(target *Unit) {
		if target.BakedBase.HullBase <= 0 && target.HullBase > 0 {
			CaptureChassisBase(target)
		}
		for i := 0; i < sk.ModCount; i++ {
			m := sk.Modifiers[i]
			switch m.VarKey {
			case "special.deployAuxiliary", "maxAmmo":
				// deployAuxiliary handled once on trigger; maxAmmo is instant/passive only (never stacks per-tick)
			case "special.damageTakenMult":
				target.Brain.TempDamageTakenMult += m.Value
			case "special.hullRegenAdd":
				addUniformHull(target, m.Value/TickRateHz)
			case "special.shieldBurstPct":
				if target.ShieldBase > 0 {
					addUniformShield(target, (target.ShieldBase*m.Value)/durationTicks)
				}
			case "special.hullRepairPct":
				if target.HullBase > 0 {
					addUniformHull(target, (target.HullBase*m.Value)/durationTicks)
				}
			default:
				if applyUnitStatModifierToUnit(target, &target.BakedBase, m) {
					target.Brain.ActiveSkillModDirty = true
					// Positive shieldRegenRate skill buffs (e.g. Command Rally Beacon) bypass out-of-combat
					// ShieldRegenDelaySec so allies actively regenerate shields during combat engagements.
					if m.VarKey == "shieldRegenRate" && m.Value > 0 && (m.Op == models.ModOpFlat || m.Op == models.ModOpPercent || m.Op == models.ModOpSet) {
						target.Brain.BypassShieldRegenDelay = true
					}
				}
			}
		}
	})
}

func (r *ArenaRoom) applyInstantSkillEffectLocked(src *Unit, sk *ActivePilotSkill) {
	if sk.ModCount == 0 {
		return
	}
	r.forEachSkillTargetLocked(src, sk, func(target *Unit) {
		for i := 0; i < sk.ModCount; i++ {
			m := sk.Modifiers[i]
			switch m.VarKey {
			case "special.shieldBurstPct":
				if target.ShieldBase > 0 {
					addUniformShield(target, target.ShieldBase*m.Value)
				}
			case "special.hullRepairPct":
				if target.HullBase > 0 {
					addUniformHull(target, target.HullBase*m.Value)
				}
			case "maxAmmo":
				if target.AmmoRemaining >= 0 {
					applyIntMod(&target.AmmoRemaining, target.BakedBase.MaxAmmo, m)
					if target.AmmoRemaining < 0 {
						target.AmmoRemaining = 0
					}
				}
			}
		}
	})
}

// --- Internal Helpers & Generic Unit Config Variable Modifier Engine ---

func resolvedPerkModifiers(p models.CatalogPerk) []models.UnitStatModifier {
	if len(p.Modifiers) > 0 {
		return p.Modifiers
	}
	if p.StatKey != "" && p.StatKey != "unit_modifiers" {
		return models.LegacyPerkToModifiers(p.StatKey, p.ModifierValue)
	}
	return nil
}

func resolvedSkillModifiers(s models.CatalogSkill) []models.UnitStatModifier {
	if len(s.Modifiers) > 0 {
		return s.Modifiers
	}
	if s.EffectType != "" && s.EffectType != "unit_modifiers" {
		return models.LegacySkillToModifiers(s.EffectType, s.Magnitude)
	}
	return nil
}

func applyPassiveModifiersToUnit(u *Unit, mods []models.UnitStatModifier, isInitialSpawn bool) {
	if u.ChassisBase.HullBase <= 0 {
		return
	}
	restoreUnitFromSnapshot(u, &u.ChassisBase)
	u.Brain.HullRegenAdd = 0
	u.Brain.DamageTakenMult = 0
	u.Brain.CooldownReductionPct = 0
	u.Brain.AuxCapAdd = 0
	u.Brain.AuxHPMult = 0
	u.Brain.ActiveSkillModDirty = false

	// Deterministic 3-pass application: percent -> flat -> set/bool
	applyPass := func(wantOp models.UnitStatModifierOp) {
		for _, m := range mods {
			if m.Op != wantOp {
				continue
			}
			switch m.VarKey {
			case "special.hullRegenAdd":
				u.Brain.HullRegenAdd += m.Value
			case "special.damageTakenMult":
				u.Brain.DamageTakenMult += m.Value
			case "special.skillCdrPct":
				u.Brain.CooldownReductionPct += m.Value
			case "special.auxCapAdd":
				u.Brain.AuxCapAdd += m.Value
			case "special.auxHpMult":
				u.Brain.AuxHPMult += m.Value
			default:
				applyUnitStatModifierToUnit(u, &u.ChassisBase, m)
			}
		}
	}
	applyPass(models.ModOpPercent)
	applyPass(models.ModOpFlat)
	applyPass(models.ModOpSet)
	applyPass(models.ModOpBool)
	applyPass(models.ModOpEnum)

	clampUnitTuningBounds(u)
	clampAndSyncUnitVitals(u, isInitialSpawn)
	if isInitialSpawn {
		if u.MaxHealSupply > 0 {
			u.RepairSupplyMax = u.MaxHealSupply
			u.RepairSupply = u.MaxHealSupply
		}
		if u.ExtendedStats.AblativePlatingDurability > 0 {
			u.AblativeRemaining = u.ExtendedStats.AblativePlatingDurability
		}
	}
	u.BakedBase = snapshotUnitStats(u)
}

func applyFloatMod(cur *float64, base float64, m models.UnitStatModifier) {
	switch m.Op {
	case models.ModOpPercent:
		*cur += base * m.Value
	case models.ModOpFlat:
		*cur += m.Value
	case models.ModOpSet:
		*cur = m.Value
	}
}

func applyIntMod(cur *int, base int, m models.UnitStatModifier) {
	switch m.Op {
	case models.ModOpPercent:
		*cur += int(math.Round(float64(base) * m.Value))
	case models.ModOpFlat:
		*cur += int(math.Round(m.Value))
	case models.ModOpSet:
		*cur = int(math.Round(m.Value))
	}
}

func applyInt32Mod(cur *int32, base int32, m models.UnitStatModifier) {
	switch m.Op {
	case models.ModOpPercent:
		*cur += int32(math.Round(float64(base) * m.Value))
	case models.ModOpFlat:
		*cur += int32(math.Round(m.Value))
	case models.ModOpSet:
		*cur = int32(math.Round(m.Value))
	}
}

func applyBoolMod(cur *bool, m models.UnitStatModifier) {
	if m.Op == models.ModOpBool {
		*cur = m.BoolValue
	}
}

func applyEnumMod(cur *string, m models.UnitStatModifier) {
	if (m.Op == models.ModOpEnum || m.Op == models.ModOpSet) && m.StringValue != "" {
		*cur = m.StringValue
	}
}

// applyUnitStatModifierToUnit mutates a single tunable unit config variable directly on u
// using base for percent deltas (allocation-free). Returns true when a unit stat was matched.
func applyUnitStatModifierToUnit(u *Unit, base *UnitChassisBase, m models.UnitStatModifier) bool {
	ext := &u.ExtendedStats
	bExt := &base.ExtendedStats

	switch m.VarKey {
	// --- Vitals & Armor (Core) ---
	case "shieldBase":
		applyFloatMod(&u.ShieldBase, base.ShieldBase, m)
	case "hullBase":
		applyFloatMod(&u.HullBase, base.HullBase, m)
	case "shieldRegenRate":
		applyFloatMod(&u.ShieldRegenRate, base.ShieldRegenRate, m)
	case "shieldRegenDelaySec":
		applyFloatMod(&u.ShieldRegenDelaySec, base.ShieldRegenDelaySec, m)
	case "healRatePerSec":
		applyFloatMod(&u.HealRatePerSec, base.HealRatePerSec, m)
	case "maxHealSupply":
		applyFloatMod(&u.MaxHealSupply, base.MaxHealSupply, m)
		if u.MaxHealSupply > 0 {
			u.RepairSupplyMax = u.MaxHealSupply
		}
	// --- Vitals & Armor (Extended — wired in 60Hz sim) ---
	case "ext.armorMitigation":
		applyFloatMod(&ext.ArmorMitigation, bExt.ArmorMitigation, m)
	case "ext.armorHardnessRating":
		applyFloatMod(&ext.ArmorHardnessRating, bExt.ArmorHardnessRating, m)
	case "ext.ablativePlatingDurability":
		applyFloatMod(&ext.AblativePlatingDurability, bExt.AblativePlatingDurability, m)
	case "ext.rearHullBoostScalingEnabled":
		applyBoolMod(&ext.RearHullBoostScalingEnabled, m)

	// --- Weapons & Thermal (Core) ---
	case "projType":
		applyEnumMod(&u.ProjType, m)
	case "damagePerShot":
		applyFloatMod(&u.DamagePerShot, base.DamagePerShot, m)
	case "maxCooldown":
		applyIntMod(&u.MaxCooldown, base.MaxCooldown, m)
	case "projectileSpeed":
		applyFloatMod(&u.ProjectileSpeed, base.ProjectileSpeed, m)
	case "projectileRange":
		applyFloatMod(&u.ProjectileRange, base.ProjectileRange, m)
	case "optimalRange":
		applyFloatMod(&u.OptimalRange, base.OptimalRange, m)
	case "maxAmmo":
		if u.AmmoRemaining >= 0 {
			applyIntMod(&u.AmmoRemaining, base.MaxAmmo, m)
		}
	case "cryoRadius":
		applyFloatMod(&u.CryoRadius, base.CryoRadius, m)
	case "cryoDurationSeconds":
		switch m.Op {
		case models.ModOpPercent:
			u.CryoDuration += int(math.Round(float64(base.CryoDuration) * m.Value))
		case models.ModOpFlat:
			u.CryoDuration += int(math.Round(m.Value * TickRateHz))
		case models.ModOpSet:
			u.CryoDuration = int(math.Round(m.Value * TickRateHz))
		}
	case "cryoSlowFactor":
		applyFloatMod(&u.CryoSlow, base.CryoSlow, m)
	case "canFire":
		applyBoolMod(&u.CanFire, m)
	// --- Weapons & Thermal (Extended — wired in 60Hz sim) ---
	case "ext.shieldPenetrationFactor":
		applyFloatMod(&ext.ShieldPenetrationFactor, bExt.ShieldPenetrationFactor, m)
	case "ext.maxRange":
		applyFloatMod(&ext.MaxRange, bExt.MaxRange, m)
	case "ext.engagementRangeCap":
		applyFloatMod(&ext.EngagementRangeCap, bExt.EngagementRangeCap, m)
	case "ext.weaponDispersionBloom":
		applyFloatMod(&ext.WeaponDispersionBloom, bExt.WeaponDispersionBloom, m)
	case "ext.projectileTrackingCapability":
		applyFloatMod(&ext.ProjectileTrackingCapability, bExt.ProjectileTrackingCapability, m)
	case "ext.sustainedFireLimitSeconds":
		applyFloatMod(&ext.SustainedFireLimitSeconds, bExt.SustainedFireLimitSeconds, m)
	case "ext.barrelCoolingDurationSeconds":
		applyFloatMod(&ext.BarrelCoolingDurationSeconds, bExt.BarrelCoolingDurationSeconds, m)
	case "ext.frontQuadrantWeaponInterlock":
		applyBoolMod(&ext.FrontQuadrantWeaponInterlock, m)

	// --- Flight & Handling (Core) ---
	case "speed":
		applyFloatMod(&u.Speed, base.Speed, m)
	case "turnRate":
		applyFloatMod(&u.TurnRate, base.TurnRate, m)
	// --- Flight & Handling (Extended — wired in 60Hz sim) ---
	case "ext.strafingSpeed":
		applyFloatMod(&ext.StrafingSpeed, bExt.StrafingSpeed, m)
	case "ext.accelerationCurve":
		applyFloatMod(&ext.AccelerationCurve, bExt.AccelerationCurve, m)
	case "ext.lateralThrustPower":
		applyFloatMod(&ext.LateralThrustPower, bExt.LateralThrustPower, m)
	case "ext.reverseThrustPower":
		applyFloatMod(&ext.ReverseThrustPower, bExt.ReverseThrustPower, m)
	case "ext.brakingThrustPower":
		applyFloatMod(&ext.BrakingThrustPower, bExt.BrakingThrustPower, m)
	case "ext.driftCoefficient":
		applyFloatMod(&ext.DriftCoefficient, bExt.DriftCoefficient, m)
	case "ext.inertialDamping":
		applyFloatMod(&ext.InertialDamping, bExt.InertialDamping, m)
	case "ext.aftQuadrantPropulsionPenalty":
		applyBoolMod(&ext.AftQuadrantPropulsionPenalty, m)

	// --- Sensors & Stealth (Extended — wired in 60Hz sim) ---
	case "ext.visionRange":
		applyIntMod(&ext.VisionRange, bExt.VisionRange, m)
	case "ext.sensorRange":
		applyFloatMod(&ext.SensorRange, bExt.SensorRange, m)
	case "ext.aggroRange":
		applyFloatMod(&ext.AggroRange, bExt.AggroRange, m)
	case "ext.squadCohesionLeashRange":
		applyFloatMod(&ext.SquadCohesionLeashRange, bExt.SquadCohesionLeashRange, m)
	case "ext.aggroThreatWeight":
		applyFloatMod(&ext.AggroThreatWeight, bExt.AggroThreatWeight, m)
	case "ext.retreatMoraleThreshold":
		applyFloatMod(&ext.RetreatMoraleThreshold, bExt.RetreatMoraleThreshold, m)
	case "ext.radarCrossSection":
		applyFloatMod(&ext.RadarCrossSection, bExt.RadarCrossSection, m)
	case "ext.sensorResolutionTier":
		applyIntMod(&ext.SensorResolutionTier, bExt.SensorResolutionTier, m)
	case "ext.shieldGatedStealthThreshold":
		applyFloatMod(&ext.ShieldGatedStealthThreshold, bExt.ShieldGatedStealthThreshold, m)
	case "ext.stealthRecoveryDelaySeconds":
		applyFloatMod(&ext.StealthRecoveryDelaySeconds, bExt.StealthRecoveryDelaySeconds, m)
	case "ext.radarImmunityActive":
		applyBoolMod(&ext.RadarImmunityActive, m)
	case "ext.decloakOnActionFlag":
		applyBoolMod(&ext.DecloakOnActionFlag, m)

	// --- Logistics & Bays (Core + Extended — wired in 60Hz sim) ---
	case "cargoCapacity":
		applyInt32Mod(&u.CargoCapacity, base.CargoCapacity, m)
	case "harvestRatePerSec":
		applyInt32Mod(&u.HarvestRatePerSec, base.HarvestRatePerSec, m)
	case "rallyAuraRadius":
		applyFloatMod(&u.RallyAuraRadius, base.RallyAuraRadius, m)
	case "ext.isStationaryAfterDeployment":
		applyBoolMod(&ext.IsStationaryAfterDeployment, m)
	default:
		return false
	}
	return true
}

func clampUnitTuningBounds(u *Unit) {
	if u.Speed < 0 {
		u.Speed = 0
	}
	if u.TurnRate < 0 {
		u.TurnRate = 0
	}
	if u.DamagePerShot < 0 {
		u.DamagePerShot = 0
	}
	if u.ChassisBase.MaxCooldown > 0 && u.MaxCooldown < 1 {
		u.MaxCooldown = 1
	}
	if u.ProjectileSpeed < 0 {
		u.ProjectileSpeed = 0
	}
	if u.ProjectileRange < 0 {
		u.ProjectileRange = 0
	}
	if u.OptimalRange < 0 {
		u.OptimalRange = 0
	}
	if u.ShieldBase < 0 {
		u.ShieldBase = 0
	}
	if u.HullBase < 1.0 {
		u.HullBase = 1.0
	}
	if u.ShieldRegenRate < 0 {
		u.ShieldRegenRate = 0
	}
	if u.ShieldRegenDelaySec < 0 {
		u.ShieldRegenDelaySec = 0
	}
	if u.HealRatePerSec < 0 {
		u.HealRatePerSec = 0
	}
	if u.MaxHealSupply < 0 {
		u.MaxHealSupply = 0
	}
	if u.HarvestRatePerSec < 0 {
		u.HarvestRatePerSec = 0
	}
	if u.CargoCapacity < 0 {
		u.CargoCapacity = 0
	}
	if u.RallyAuraRadius < 0 {
		u.RallyAuraRadius = 0
	}
	if u.CryoRadius < 0 {
		u.CryoRadius = 0
	}
	if u.CryoDuration < 0 {
		u.CryoDuration = 0
	}
	u.CryoSlow = clampFloat(u.CryoSlow, 0, 1.0)

	ext := &u.ExtendedStats
	ext.ArmorMitigation = clampFloat(ext.ArmorMitigation, 0, 0.95)
	if ext.ArmorHardnessRating < 0 {
		ext.ArmorHardnessRating = 0
	}
	if ext.AblativePlatingDurability < 0 {
		ext.AblativePlatingDurability = 0
	}
	ext.DirectionalShieldArc = clampFloat(ext.DirectionalShieldArc, 0, 360)
	if ext.StrafingSpeed < 0 {
		ext.StrafingSpeed = 0
	}
	if ext.AngularVelocity < 0 {
		ext.AngularVelocity = 0
	}
	if ext.LateralThrustPower < 0 {
		ext.LateralThrustPower = 0
	}
	if ext.ReverseThrustPower < 0 {
		ext.ReverseThrustPower = 0
	}
	ext.DriftCoefficient = clampFloat(ext.DriftCoefficient, 0, 1.0)
	if ext.AccelerationCurve < 0 {
		ext.AccelerationCurve = 0
	}
	if ext.BrakingThrustPower < 0 {
		ext.BrakingThrustPower = 0
	}
	if ext.InertialDamping < 0 {
		ext.InertialDamping = 0
	}
	if ext.MaxRange < 0 {
		ext.MaxRange = 0
	}
	if ext.EngagementRangeCap < 0 {
		ext.EngagementRangeCap = 0
	}
	if ext.TurretTraverseSpeed < 0 {
		ext.TurretTraverseSpeed = 0
	}
	if ext.WeaponDispersionBloom < 0 {
		ext.WeaponDispersionBloom = 0
	}
	if ext.ProjectileTrackingCapability < 0 {
		ext.ProjectileTrackingCapability = 0
	}
	ext.ShieldPenetrationFactor = clampFloat(ext.ShieldPenetrationFactor, 0, 1.0)
	if ext.SustainedFireLimitSeconds < 0 {
		ext.SustainedFireLimitSeconds = 0
	}
	if ext.BarrelCoolingDurationSeconds < 0 {
		ext.BarrelCoolingDurationSeconds = 0
	}
	if ext.BurstSalvoCooldown < 0 {
		ext.BurstSalvoCooldown = 0
	}
	if ext.BeamRaycastDuration < 0 {
		ext.BeamRaycastDuration = 0
	}
	if ext.MaxThermalCapacity < 0 {
		ext.MaxThermalCapacity = 0
	}
	if ext.ThermalDissipationRate < 0 {
		ext.ThermalDissipationRate = 0
	}
	if ext.PowerGridAllocationWeight < 0 {
		ext.PowerGridAllocationWeight = 0
	}
	if ext.VisionRange < 0 {
		ext.VisionRange = 0
	}
	if ext.SensorRange < 0 {
		ext.SensorRange = 0
	}
	if ext.AggroRange < 0 {
		ext.AggroRange = 0
	}
	if ext.AggroThreatWeight < 0 {
		ext.AggroThreatWeight = 0
	}
	ext.RetreatMoraleThreshold = clampFloat(ext.RetreatMoraleThreshold, 0, 1.0)
	if ext.SquadCohesionLeashRange < 0 {
		ext.SquadCohesionLeashRange = 0
	}
	if ext.RadarCrossSection < 0 {
		ext.RadarCrossSection = 0
	}
	if ext.SensorResolutionTier < 0 {
		ext.SensorResolutionTier = 0
	}
	ext.JammingSusceptibility = clampFloat(ext.JammingSusceptibility, 0, 1.0)
	if ext.TargetLockTime < 0 {
		ext.TargetLockTime = 0
	}
	ext.ShieldGatedStealthThreshold = clampFloat(ext.ShieldGatedStealthThreshold, 0, 1.0)
	if ext.StealthRecoveryDelaySeconds < 0 {
		ext.StealthRecoveryDelaySeconds = 0
	}
	if ext.GravitonVortexDuration < 0 {
		ext.GravitonVortexDuration = 0
	}
	if ext.WarpCanisterCapacity < 0 {
		ext.WarpCanisterCapacity = 0
	}
}

func clampAndSyncUnitVitals(u *Unit, isInitialSpawn bool) {
	newShieldMax := math.Max(0, u.ShieldBase)
	u.ShieldBase = newShieldMax
	if isInitialSpawn {
		if u.UnifiedVitals {
			u.UnifiedShield = newShieldMax
		} else {
			u.Shields = NewUniformVitals(newShieldMax)
		}
	} else {
		if u.UnifiedVitals {
			if u.UnifiedShield > newShieldMax {
				u.UnifiedShield = newShieldMax
			}
		} else {
			u.Shields.Front = math.Min(u.Shields.Front, newShieldMax)
			u.Shields.Rear = math.Min(u.Shields.Rear, newShieldMax)
			u.Shields.Port = math.Min(u.Shields.Port, newShieldMax)
			u.Shields.Starboard = math.Min(u.Shields.Starboard, newShieldMax)
		}
	}

	newHullMax := math.Max(1.0, u.HullBase)
	u.HullBase = newHullMax
	if isInitialSpawn {
		if u.UnifiedVitals {
			u.UnifiedHull = newHullMax
		} else {
			u.Hull = NewUniformVitals(newHullMax)
		}
	} else {
		if u.UnifiedVitals {
			if u.UnifiedHull > newHullMax {
				u.UnifiedHull = newHullMax
			}
		} else {
			u.Hull.Front = math.Min(u.Hull.Front, newHullMax)
			u.Hull.Rear = math.Min(u.Hull.Rear, newHullMax)
			u.Hull.Port = math.Min(u.Hull.Port, newHullMax)
			u.Hull.Starboard = math.Min(u.Hull.Starboard, newHullMax)
		}
	}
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
	if catalog != nil {
		if defDoc, ok := catalog.EnsignDefaultsByLayer["base_loop"]; ok {
			return defDoc, false
		}
	}
	return models.CatalogDoctrine{BrainLayer: "base_loop"}, false
}

func resolveLayerDoctrine(owner *Unit, layer string, catalog *models.PilotCatalogSnapshot) (models.CatalogDoctrine, int, bool) {
	if owner != nil && owner.Brain.PilotID > 0 {
		if pilot, ok := catalog.PilotsByID[owner.Brain.PilotID]; ok {
			for _, docID := range pilot.DoctrineIDs {
				if doc, ok := catalog.DoctrinesByID[docID]; ok && doc.IsEnabled && doc.BrainLayer == layer {
					return doc, pilot.PilotID, false
				}
			}
		}
	}
	if defDoc, ok := catalog.EnsignDefaultsByLayer[layer]; ok {
		return defDoc, 0, true
	}
	return models.CatalogDoctrine{BrainLayer: layer}, 0, true
}

func hydrateUnitSkills(u *Unit, pilot models.PilotProfile, catalog *models.PilotCatalogSnapshot, cdrPct float64) {
	u.Skills.Count = 0
	cdrScale := math.Max(0.25, 1.0-cdrPct)
	for _, skillID := range pilot.SkillIDs {
		if u.Skills.Count >= MaxPilotRuntimeSkills {
			break
		}
		sk, ok := catalog.SkillsByID[skillID]
		if !ok || !sk.IsEnabled {
			continue
		}
		cdTicks := int(math.Round(sk.CooldownSec * TickRateHz * cdrScale))
		if cdTicks < 1 {
			cdTicks = 1
		}
		slot := ActivePilotSkill{
			SkillID:       sk.SkillID,
			TriggerType:   sk.TriggerType,
			ScopeType:     sk.ScopeType,
			ThresholdPct:  sk.ThresholdPct,
			Radius:        sk.Radius,
			DurationTicks: int(math.Round(sk.DurationSec * TickRateHz)),
			CooldownTicks: cdTicks,
		}
		mods := resolvedSkillModifiers(sk)
		for _, m := range mods {
			if slot.ModCount >= MaxSkillModifiers {
				break
			}
			slot.Modifiers[slot.ModCount] = m
			slot.ModCount++
			if m.VarKey == "special.deployAuxiliary" {
				slot.HasDeployAux = true
			}
		}
		u.Skills.Slots[u.Skills.Count] = slot
		u.Skills.Count++
	}
}

func updateSkillCooldownCaps(u *Unit, pilot models.PilotProfile, catalog *models.PilotCatalogSnapshot, cdrPct float64) {
	cdrScale := math.Max(0.25, 1.0-cdrPct)
	for i := 0; i < u.Skills.Count; i++ {
		sk, ok := catalog.SkillsByID[u.Skills.Slots[i].SkillID]
		if !ok {
			continue
		}
		cdTicks := int(math.Round(sk.CooldownSec * TickRateHz * cdrScale))
		if cdTicks < 1 {
			cdTicks = 1
		}
		u.Skills.Slots[i].CooldownTicks = cdTicks
		if u.Skills.Slots[i].CooldownRemaining > cdTicks {
			u.Skills.Slots[i].CooldownRemaining = cdTicks
		}
	}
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
	// MacroObjective governs strategic posture when an Admiral (or custom base_loop macro) is active;
	// TargetPriority refines live target scoring inside selectHostileTargetWithCtx without eclipsing Macro.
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
	switch u.Brain.MacroObjective {
	case "economic_harvest":
		return "harvester_escort"
	case "cargo_raid":
		return "cargo_hunter"
	case "base_siege":
		return "base"
	case "home_defense":
		return "base"
	case "escort_convoy":
		return "harvester_escort"
	case "flagship_spearhead":
		return "flagship"
	case "map_control":
		return "map_control"
	default:
		return "nearest_threat"
	}
}

func addUniformShield(u *Unit, amount float64) {
	if amount <= 0 || u.ShieldBase <= 0 {
		return
	}
	if u.UnifiedVitals {
		u.UnifiedShield = math.Min(u.ShieldBase, u.UnifiedShield+amount)
		return
	}
	u.Shields.Front = math.Min(u.ShieldBase, u.Shields.Front+amount)
	u.Shields.Rear = math.Min(u.ShieldBase, u.Shields.Rear+amount)
	u.Shields.Port = math.Min(u.ShieldBase, u.Shields.Port+amount)
	u.Shields.Starboard = math.Min(u.ShieldBase, u.Shields.Starboard+amount)
}

func addUniformHull(u *Unit, amount float64) {
	if amount <= 0 || u.HullBase <= 0 {
		return
	}
	if u.UnifiedVitals {
		u.UnifiedHull = math.Min(u.HullBase, u.UnifiedHull+amount)
		return
	}
	u.Hull.Front = math.Min(u.HullBase, u.Hull.Front+amount)
	u.Hull.Rear = math.Min(u.HullBase, u.Hull.Rear+amount)
	u.Hull.Port = math.Min(u.HullBase, u.Hull.Port+amount)
	u.Hull.Starboard = math.Min(u.HullBase, u.Hull.Starboard+amount)
}
