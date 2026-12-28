package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/models"
)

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
		if u.MaxAmmo > 0 {
			u.AmmoRemaining = u.MaxAmmo
		} else if u.MaxAmmo < 0 {
			u.AmmoRemaining = -1
		}
		if u.MaxHealSupply > 0 {
			u.RepairSupplyMax = u.MaxHealSupply
			u.RepairSupply = u.MaxHealSupply
		}
		if u.ExtendedStats.AblativePlatingDurability > 0 {
			u.AblativeRemaining = u.ExtendedStats.AblativePlatingDurability
		}
	} else if u.MaxAmmo > 0 && u.AmmoRemaining > u.MaxAmmo {
		u.AmmoRemaining = u.MaxAmmo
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
		if u.MaxAmmo > 0 {
			applyIntMod(&u.MaxAmmo, base.MaxAmmo, m)
			if u.MaxAmmo < 1 {
				u.MaxAmmo = 1
			}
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
	case "ext.maxRange", "ext.engagementRangeCap":
		applyFloatMod(&u.ProjectileRange, base.ProjectileRange, m)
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
