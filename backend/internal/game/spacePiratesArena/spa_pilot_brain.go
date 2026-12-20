package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/models"
)

const MaxPilotRuntimeSkills = 4

// UnitChassisBase stores immutable physical ship stats from spa_unit_configs
// so Pilot perk/aura hydration & surgical degradation recompute cleanly with zero drift.
type UnitChassisBase struct {
	Speed             float64
	TurnRate          float64
	DamagePerShot     float64
	MaxCooldown       int
	ProjectileRange   float64
	OptimalRange      float64
	ShieldBase        float64
	HullBase          float64
	ShieldRegenRate   float64
	HealRatePerSec    float64
	HarvestRatePerSec int32
	CargoCapacity     int32
}

// ActivePilotSkill is a flat, allocation-free runtime entry for one pilot skill in the 60Hz loop.
type ActivePilotSkill struct {
	SkillID              int
	TriggerType          string
	ScopeType            string
	EffectType           string
	ThresholdPct         float64
	Radius               float64
	Magnitude            float64
	DurationTicks        int
	CooldownTicks        int
	CooldownRemaining    int
	ActiveTicksRemaining int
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
	TacticalManeuver      string
	FlankAngleDeg         float64
	TacticalDisengageHPPct float64
	TacticalRangeMult     float64
	TacticalSourcePilotID int
	TacticalDegraded      bool

	// Layer 5: Macro (Admiral / Grand Admiral)
	MacroObjective     string
	MacroSourcePilotID int
	MacroDegraded      bool

	// Full Chain of Command (all 5 distinct chain_tier_group tiers alive in squad)
	FullChainOfCommand bool

	// Baked passive stat modifiers (from preferred-class affinities, officer auras, CoC perks)
	SpeedMult            float64
	TurnRateMult         float64
	DamageMult           float64
	FireRateMult         float64
	ShieldMaxMult        float64
	HullMaxMult          float64
	ShieldRegenAdd       float64
	HullRegenAdd         float64
	RangeMult            float64
	HarvestRateMult      float64
	CargoCapMult         float64
	HealRateMult         float64
	DamageTakenMult      float64
	CooldownReductionPct float64
	AuxCapAdd            float64
	AuxHPMult            float64

	// Temporary active skill buffs (updated allocation-free inside 60Hz loop)
	TempSpeedMult       float64
	TempDamageMult      float64
	TempFireRateMult    float64
	TempDamageTakenMult float64
	TempHarvestMult     float64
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

// CaptureChassisBase snapshots the immutable chassis stats of a newly spawned Unit.
func CaptureChassisBase(u *Unit) {
	if u == nil {
		return
	}
	u.ChassisBase = UnitChassisBase{
		Speed:             u.Speed,
		TurnRate:          u.TurnRate,
		DamagePerShot:     u.DamagePerShot,
		MaxCooldown:       u.MaxCooldown,
		ProjectileRange:   u.ProjectileRange,
		OptimalRange:      u.OptimalRange,
		ShieldBase:        u.ShieldBase,
		HullBase:          u.HullBase,
		ShieldRegenRate:   u.ShieldRegenRate,
		HealRatePerSec:    u.HealRatePerSec,
		HarvestRatePerSec: u.HarvestRatePerSec,
		CargoCapacity:     u.CargoCapacity,
	}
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
		leaderIdx      = -1
		leaderRankOrd  int16 = -1
		leaderPlace    string
		hasEnsign      bool
		hasLieutenant  bool
		hasCommander   bool
		hasCaptain     bool
		hasAdmiral     bool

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

		// Highest-ranking living officer becomes squad leader & sets formation placement preference
		if leaderIdx < 0 ||
			rank.RankOrder > leaderRankOrd ||
			(rank.RankOrder == leaderRankOrd && (u.SlotOffset < living[leaderIdx].SlotOffset ||
				(u.SlotOffset == living[leaderIdx].SlotOffset && u.SeqID < living[leaderIdx].SeqID))) {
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

	if leaderPlace == "" {
		leaderPlace = formDoc.FormationPlacement
	}

	fullChain := hasEnsign && hasLieutenant && hasCommander && hasCaptain && hasAdmiral

	// 3. Aggregate squad-scoped perks (squad_aura + chain_of_command) from all living members
	var squadMod bakedPerkModifiers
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
			squadMod.add(perk.StatKey, perk.ModifierValue)
		}
	}

	// 4. Bake flat runtime brain, personal perks, skills, and effective stats onto each living ship
	for _, u := range living {
		wasHydrated := u.Brain.Hydrated

		baseDoc, _, _ := resolveLayerDoctrine(u, "base_loop", catalog)

		u.Brain.Hydrated = true
		u.Brain.BaseLoopAggression = baseDoc.Aggression
		u.Brain.BaseLoopCaution = baseDoc.Caution
		u.Brain.BaseLoopCohesion = baseDoc.CohesionWeight
		u.Brain.BaseLoopDisengageHPPct = baseDoc.DisengageHPPct
		u.Brain.BaseLoopRangeMult = baseDoc.EngagementRangeMult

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
		u.Brain.MacroSourcePilotID = macroPilotID
		u.Brain.MacroDegraded = macroDegraded

		u.Brain.FullChainOfCommand = fullChain

		// Personal + class_affinity + command_auxiliaries perks combined with squad-wide perks
		totalMod := squadMod
		if pilot, ok := catalog.PilotsByID[u.Brain.PilotID]; ok {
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
				totalMod.add(perk.StatKey, perk.ModifierValue)
			}

			// Hydrate runtime skills once at spawn (preserve running cooldowns on re-hydration)
			if !wasHydrated {
				hydrateUnitSkills(u, pilot, catalog, totalMod.cooldownReductionPct)
			} else {
				updateSkillCooldownCaps(u, pilot, catalog, totalMod.cooldownReductionPct)
			}
		}

		// Store baked modifiers onto flat PilotBrainRuntime
		u.Brain.SpeedMult = totalMod.speedMult
		u.Brain.TurnRateMult = totalMod.turnRateMult
		u.Brain.DamageMult = totalMod.damageMult
		u.Brain.FireRateMult = totalMod.fireRateMult
		u.Brain.ShieldMaxMult = totalMod.shieldMaxMult
		u.Brain.HullMaxMult = totalMod.hullMaxMult
		u.Brain.ShieldRegenAdd = totalMod.shieldRegenAdd
		u.Brain.HullRegenAdd = totalMod.hullRegenAdd
		u.Brain.RangeMult = totalMod.rangeMult
		u.Brain.HarvestRateMult = totalMod.harvestRateMult
		u.Brain.CargoCapMult = totalMod.cargoCapMult
		u.Brain.HealRateMult = totalMod.healRateMult
		u.Brain.DamageTakenMult = totalMod.damageTakenMult
		u.Brain.CooldownReductionPct = totalMod.cooldownReductionPct
		u.Brain.AuxCapAdd = totalMod.auxCapAdd
		u.Brain.AuxHPMult = totalMod.auxHPMult

		// Sync Formation & Doctrine projection for movement/targeting subsystems
		u.Formation = formDoc.FormationShape
		u.Doctrine = projectBrainToDoctrineKey(u)

		applyBakedBrainStats(u, !wasHydrated)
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
	baseDoc := catalog.EnsignDefaultsByLayer["base_loop"]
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

	if auxHPMult != 0 {
		u.Brain.HullMaxMult = auxHPMult
		u.Brain.ShieldMaxMult = auxHPMult
	}

	u.Formation = formDoc.FormationShape
	u.Doctrine = projectBrainToDoctrineKey(u)
	applyBakedBrainStats(u, true)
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

// StepPilotSkills advances all active pilot skill timers and triggers allocation-free in the 60Hz loop.
func (r *ArenaRoom) StepPilotSkills() {
	// Reset temporary per-tick buff accumulators
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || !u.Brain.Hydrated {
			continue
		}
		u.Brain.TempSpeedMult = 0
		u.Brain.TempDamageMult = 0
		u.Brain.TempFireRateMult = 0
		u.Brain.TempDamageTakenMult = 0
		u.Brain.TempHarvestMult = 0
	}

	// Collect units with skills to avoid mutating r.units map during auxiliary spawns
	var pendingAuxSpawns []*Unit

	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || !u.Brain.Hydrated || u.Skills.Count == 0 {
			continue
		}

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
			sk.CooldownRemaining = sk.CooldownTicks
			if sk.DurationTicks > 0 {
				sk.ActiveTicksRemaining = sk.DurationTicks
				r.applyActiveSkillTickLocked(u, sk)
			} else {
				if sk.EffectType == "deploy_auxiliary" {
					pendingAuxSpawns = append(pendingAuxSpawns, u)
				} else {
					r.applyInstantSkillEffectLocked(u, sk)
				}
			}
		}
	}

	for _, adm := range pendingAuxSpawns {
		r.DeployAdmiralAuxiliaryLocked(adm)
	}
}

func (r *ArenaRoom) shouldTriggerPilotSkillLocked(u *Unit, sk *ActivePilotSkill) bool {
	switch sk.TriggerType {
	case "on_cooldown":
		if sk.EffectType == "deploy_auxiliary" {
			return u.IsCommandShip && u.Brain.IsAdmiralTier &&
				CountLivingAdmiralAuxiliaries(r.units, u.SeatIndex, u.Brain.PilotID) < EffectiveAdmiralAuxCap(u)
		}
		return true
	case "on_low_shield":
		return u.ShieldBase > 0 && averageShieldRatio(u) <= sk.ThresholdPct
	case "on_low_hull":
		return u.HullBase > 0 && averageHullRatio(u) <= sk.ThresholdPct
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
			if averageHullRatio(ally) <= sk.ThresholdPct {
				return true
			}
		}
		return false
	case "on_cargo_full":
		return u.IsHarvester && u.CargoCapacity > 0 && u.CargoHeld >= u.CargoCapacity
	case "on_flagship_threatened":
		return u.IsCommandShip && (averageShieldRatio(u) <= sk.ThresholdPct || averageHullRatio(u) <= sk.ThresholdPct)
	default:
		return false
	}
}

func (r *ArenaRoom) applyActiveSkillTickLocked(src *Unit, sk *ActivePilotSkill) {
	applyToUnit := func(target *Unit) {
		switch sk.EffectType {
		case "speed_boost", "evasion_dodge":
			target.Brain.TempSpeedMult += sk.Magnitude
		case "damage_boost":
			target.Brain.TempDamageMult += sk.Magnitude
		case "fire_rate_boost":
			target.Brain.TempFireRateMult += sk.Magnitude
		case "damage_reduction":
			target.Brain.TempDamageTakenMult -= sk.Magnitude
		case "harvest_overdrive":
			target.Brain.TempHarvestMult += sk.Magnitude
		case "shield_regen_aura":
			if target.ShieldBase > 0 {
				addUniformShield(target, sk.Magnitude/TickRateHz)
			}
		case "hull_repair":
			if target.HullBase > 0 {
				ticks := math.Max(1.0, float64(sk.DurationTicks))
				addUniformHull(target, (target.HullBase*sk.Magnitude)/ticks)
			}
		}
	}

	switch sk.ScopeType {
	case "self":
		applyToUnit(src)
	case "squad":
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != src.SeatIndex {
				continue
			}
			if src.SquadID > 0 && u.SquadID != src.SquadID {
				continue
			}
			applyToUnit(u)
		}
	case "radius_allies", "battalion":
		rSq := sk.Radius * sk.Radius
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != src.SeatIndex {
				continue
			}
			if sk.Radius > 0 {
				dx, dy := u.Pos.X-src.Pos.X, u.Pos.Y-src.Pos.Y
				if dx*dx+dy*dy > rSq {
					continue
				}
			}
			applyToUnit(u)
		}
	}
}

func (r *ArenaRoom) applyInstantSkillEffectLocked(src *Unit, sk *ActivePilotSkill) {
	switch sk.EffectType {
	case "shield_burst":
		if sk.ScopeType == "self" {
			addUniformShield(src, src.ShieldBase*sk.Magnitude)
			return
		}
		rSq := sk.Radius * sk.Radius
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != src.SeatIndex {
				continue
			}
			if sk.ScopeType == "squad" && src.SquadID > 0 && u.SquadID != src.SquadID {
				continue
			}
			if sk.Radius > 0 {
				dx, dy := u.Pos.X-src.Pos.X, u.Pos.Y-src.Pos.Y
				if dx*dx+dy*dy > rSq {
					continue
				}
			}
			addUniformShield(u, u.ShieldBase*sk.Magnitude)
		}
	}
}

// --- Internal Helpers ---

type bakedPerkModifiers struct {
	speedMult            float64
	turnRateMult         float64
	damageMult           float64
	fireRateMult         float64
	shieldMaxMult        float64
	hullMaxMult          float64
	shieldRegenAdd       float64
	hullRegenAdd         float64
	rangeMult            float64
	harvestRateMult      float64
	cargoCapMult         float64
	healRateMult         float64
	damageTakenMult      float64
	cooldownReductionPct float64
	auxCapAdd            float64
	auxHPMult            float64
}

func (m *bakedPerkModifiers) add(statKey string, val float64) {
	switch statKey {
	case "speed_mult":
		m.speedMult += val
	case "turn_rate_mult":
		m.turnRateMult += val
	case "damage_mult":
		m.damageMult += val
	case "fire_rate_mult":
		m.fireRateMult += val
	case "shield_max_mult":
		m.shieldMaxMult += val
	case "hull_max_mult":
		m.hullMaxMult += val
	case "shield_regen_add":
		m.shieldRegenAdd += val
	case "hull_regen_add":
		m.hullRegenAdd += val
	case "range_mult":
		m.rangeMult += val
	case "harvest_rate_mult":
		m.harvestRateMult += val
	case "cargo_cap_mult":
		m.cargoCapMult += val
	case "heal_rate_mult":
		m.healRateMult += val
	case "damage_taken_mult":
		m.damageTakenMult += val
	case "cooldown_reduction_pct":
		m.cooldownReductionPct += val
	case "aux_cap_add":
		m.auxCapAdd += val
	case "aux_hp_mult":
		m.auxHPMult += val
	}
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
		u.Skills.Slots[u.Skills.Count] = ActivePilotSkill{
			SkillID:       sk.SkillID,
			TriggerType:   sk.TriggerType,
			ScopeType:     sk.ScopeType,
			EffectType:    sk.EffectType,
			ThresholdPct:  sk.ThresholdPct,
			Radius:        sk.Radius,
			Magnitude:     sk.Magnitude,
			DurationTicks: int(math.Round(sk.DurationSec * TickRateHz)),
			CooldownTicks: cdTicks,
		}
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

func applyBakedBrainStats(u *Unit, isInitialSpawn bool) {
	b := &u.ChassisBase
	if b.HullBase <= 0 {
		return
	}
	u.Speed = math.Max(0, b.Speed*(1.0+u.Brain.SpeedMult))
	u.TurnRate = math.Max(0, b.TurnRate*(1.0+u.Brain.TurnRateMult))
	u.DamagePerShot = math.Max(0, b.DamagePerShot*(1.0+u.Brain.DamageMult))
	if b.MaxCooldown > 0 {
		fireScale := math.Max(0.25, 1.0+u.Brain.FireRateMult)
		mc := int(math.Round(float64(b.MaxCooldown) / fireScale))
		if mc < 1 {
			mc = 1
		}
		u.MaxCooldown = mc
	}
	rangeScale := math.Max(0.25, 1.0+u.Brain.RangeMult)
	u.ProjectileRange = b.ProjectileRange * rangeScale
	u.OptimalRange = b.OptimalRange * rangeScale
	u.ShieldRegenRate = math.Max(0, b.ShieldRegenRate+u.Brain.ShieldRegenAdd)
	u.HealRatePerSec = math.Max(0, b.HealRatePerSec*(1.0+u.Brain.HealRateMult))
	u.HarvestRatePerSec = int32(math.Round(math.Max(0, float64(b.HarvestRatePerSec)*(1.0+u.Brain.HarvestRateMult))))
	u.CargoCapacity = int32(math.Round(math.Max(0, float64(b.CargoCapacity)*(1.0+u.Brain.CargoCapMult))))

	// Scale max shields & hull cleanly without granting free healing on officer death
	newShieldMax := math.Max(0, b.ShieldBase*(1.0+u.Brain.ShieldMaxMult))
	if isInitialSpawn {
		u.ShieldBase = newShieldMax
		if u.UnifiedVitals {
			u.UnifiedShield = newShieldMax
		} else {
			u.Shields = NewUniformVitals(newShieldMax)
		}
	} else {
		u.ShieldBase = newShieldMax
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

	newHullMax := math.Max(1.0, b.HullBase*(1.0+u.Brain.HullMaxMult))
	if isInitialSpawn {
		u.HullBase = newHullMax
		if u.UnifiedVitals {
			u.UnifiedHull = newHullMax
		} else {
			u.Hull = NewUniformVitals(newHullMax)
		}
	} else {
		u.HullBase = newHullMax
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

func projectBrainToDoctrineKey(u *Unit) string {
	if u.IsHarvester {
		return "harvesting_loop"
	}
	if isRepairUnit(u) {
		return "healing_loop"
	}
	switch u.Brain.TargetPriority {
	case "harvesters":
		return "resource_hunter"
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
