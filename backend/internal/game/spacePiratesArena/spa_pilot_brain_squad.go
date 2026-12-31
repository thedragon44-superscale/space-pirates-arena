package spacePiratesArena

import (
	"encoding/json"
	"math"
	"math/rand"

	"space-pirates-arena-server/internal/models"
)

func doctrineExtraFloat(doc models.CatalogDoctrine, keys ...string) float64 {
	if len(doc.ExtraParams) == 0 {
		return 0
	}
	for _, k := range keys {
		raw, ok := doc.ExtraParams[k]
		if !ok || raw == nil {
			continue
		}
		var v float64
		switch n := raw.(type) {
		case float64:
			v = n
		case float32:
			v = float64(n)
		case int:
			v = float64(n)
		case int64:
			v = float64(n)
		case json.Number:
			parsed, err := n.Float64()
			if err != nil {
				continue
			}
			v = parsed
		default:
			continue
		}
		if math.IsNaN(v) || math.IsInf(v, 0) || v <= 0 {
			continue
		}
		return v
	}
	return 0
}

func resolveDoctrineOverrideFloat(keys []string, docs ...models.CatalogDoctrine) float64 {
	for _, d := range docs {
		if v := doctrineExtraFloat(d, keys...); v > 0 {
			return v
		}
	}
	return 0
}

func isDoctrineMacroCompatible(
	doc models.CatalogDoctrine,
	macroObjective string,
	fallback func(macroObj, field string) bool,
	fieldVal string,
) (compatible bool, usedDBList bool) {
	if len(doc.CompatibleMacros) > 0 {
		normMacro := models.NormalizeMacroObjective(macroObjective)
		for _, m := range doc.CompatibleMacros {
			if models.NormalizeMacroObjective(m) == normMacro {
				return true, true
			}
		}
		return false, true
	}
	return fallback(macroObjective, fieldVal), false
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
	targMacroDBAllowed := false
	tactMacroDBAllowed := false
	if !macroDegraded {
		targCompat, targUsedDB := isDoctrineMacroCompatible(targDoc, macroDoc.MacroObjective, models.IsTargetPriorityCompatibleWithMacro, targDoc.TargetPriority)
		if !targCompat {
			targDoc.TargetPriority = models.DefaultTargetPriorityForMacro(macroDoc.MacroObjective)
			targPilotID = 0
			targDegraded = true
		} else if targUsedDB {
			targMacroDBAllowed = true
		}
		tactCompat, tactUsedDB := isDoctrineMacroCompatible(tactDoc, macroDoc.MacroObjective, models.IsTacticalManeuverCompatibleWithMacro, tactDoc.TacticalManeuver)
		if !tactCompat {
			tactDoc.TacticalManeuver = models.DefaultTacticalManeuverForMacro(macroDoc.MacroObjective)
			tactDoc.FlankAngleDeg = 0
			tactPilotID = 0
			tactDegraded = true
		} else if tactUsedDB {
			tactMacroDBAllowed = true
		}
	}

	// Parse optional flat doctrine ExtraParams overrides once at hydration (zero 60Hz map lookups)
	kiteOverride := resolveDoctrineOverrideFloat([]string{"kiteFrac", "kite_frac"}, tactDoc, targDoc, macroDoc)
	if kiteOverride > 0 {
		kiteOverride = clampFloat(kiteOverride, 0.05, 0.95)
	}
	peelOverride := resolveDoctrineOverrideFloat([]string{"escortPeelRange", "escort_peel_range"}, tactDoc, targDoc, macroDoc)
	if peelOverride > 0 {
		peelOverride = clampFloat(peelOverride, 50.0, 2000.0)
	}
	orbitOverride := resolveDoctrineOverrideFloat([]string{"escortOrbitRadius", "escort_orbit_radius"}, tactDoc, targDoc, macroDoc)
	if orbitOverride > 0 {
		orbitOverride = clampFloat(orbitOverride, 40.0, 800.0)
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
		u.Brain.TargetingMacroOverrideAllowed = targMacroDBAllowed

		u.Brain.TacticalManeuver = tactDoc.TacticalManeuver
		u.Brain.FlankAngleDeg = tactDoc.FlankAngleDeg
		u.Brain.TacticalDisengageHPPct = tactDoc.DisengageHPPct
		u.Brain.TacticalRangeMult = tactDoc.EngagementRangeMult
		u.Brain.TacticalSourcePilotID = tactPilotID
		u.Brain.TacticalDegraded = tactDegraded
		u.Brain.TacticalMacroOverrideAllowed = tactMacroDBAllowed

		u.Brain.KiteFracOverride = kiteOverride
		if u.Brain.KiteFracOverride <= 0 {
			if baseKite := doctrineExtraFloat(baseDoc, "kiteFrac", "kite_frac"); baseKite > 0 {
				u.Brain.KiteFracOverride = clampFloat(baseKite, 0.05, 0.95)
			}
		}
		u.Brain.EscortPeelRangeOverride = peelOverride
		if u.Brain.EscortPeelRangeOverride <= 0 {
			if basePeel := doctrineExtraFloat(baseDoc, "escortPeelRange", "escort_peel_range"); basePeel > 0 {
				u.Brain.EscortPeelRangeOverride = clampFloat(basePeel, 50.0, 2000.0)
			}
		}
		u.Brain.EscortOrbitRadiusOverride = orbitOverride
		if u.Brain.EscortOrbitRadiusOverride <= 0 {
			if baseOrbit := doctrineExtraFloat(baseDoc, "escortOrbitRadius", "escort_orbit_radius"); baseOrbit > 0 {
				u.Brain.EscortOrbitRadiusOverride = clampFloat(baseOrbit, 40.0, 800.0)
			}
		}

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

	u.Brain.KiteFracOverride = 0
	if v := resolveDoctrineOverrideFloat([]string{"kiteFrac", "kite_frac"}, tactDoc, baseDoc); v > 0 {
		u.Brain.KiteFracOverride = clampFloat(v, 0.05, 0.95)
	}
	u.Brain.EscortPeelRangeOverride = 0
	if v := resolveDoctrineOverrideFloat([]string{"escortPeelRange", "escort_peel_range"}, tactDoc, baseDoc); v > 0 {
		u.Brain.EscortPeelRangeOverride = clampFloat(v, 50.0, 2000.0)
	}
	u.Brain.EscortOrbitRadiusOverride = 0
	if v := resolveDoctrineOverrideFloat([]string{"escortOrbitRadius", "escort_orbit_radius"}, tactDoc, baseDoc); v > 0 {
		u.Brain.EscortOrbitRadiusOverride = clampFloat(v, 40.0, 800.0)
	}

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
	if u.Brain.MacroDegraded || u.Brain.TargetingMacroOverrideAllowed || models.IsTargetPriorityCompatibleWithMacro(u.Brain.MacroObjective, u.Brain.TargetPriority) {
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
