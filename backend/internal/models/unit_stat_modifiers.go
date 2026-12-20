package models

import (
	"fmt"
	"math"
	"strings"
)

// UnitStatModifierOp defines how a UnitStatModifier transforms a target unit config variable.
type UnitStatModifierOp string

const (
	ModOpPercent UnitStatModifierOp = "percent" // Multiplicative ratio delta: base * (1 + value), e.g. 0.15 => +15%
	ModOpFlat    UnitStatModifierOp = "flat"    // Additive delta: base + value
	ModOpSet     UnitStatModifierOp = "set"     // Direct numeric override: value
	ModOpBool    UnitStatModifierOp = "bool"    // Direct boolean override: boolValue
	ModOpEnum    UnitStatModifierOp = "enum"    // Direct enum/string override: stringValue
)

// UnitStatModifier represents one composable modification to any unit config variable
// (SPAUnitConfig, SPAUnitExtendedStats, or Special/Admiral runtime primitive).
type UnitStatModifier struct {
	VarKey      string             `json:"varKey"`
	Op          UnitStatModifierOp `json:"op"`
	Value       float64            `json:"value,omitempty"`
	BoolValue   bool               `json:"boolValue,omitempty"`
	StringValue string             `json:"stringValue,omitempty"`
}

// UnitStatVarMeta describes a single tunable variable exposed to the Pilot Skill & Perk builders.
type UnitStatVarMeta struct {
	VarKey        string   `json:"varKey"`
	Label         string   `json:"label"`
	ShortLabel    string   `json:"shortLabel"`
	Category      string   `json:"category"`      // vitals | weapons | flight | sensors | logistics | special
	CategoryLabel string   `json:"categoryLabel"` // Display group label matching Units Editor tabs
	ValueType     string   `json:"valueType"`     // number | boolean | enum
	DefaultOp     string   `json:"defaultOp"`     // percent | flat | bool | enum
	Unit          string   `json:"unit,omitempty"`
	EnumOptions   []string `json:"enumOptions,omitempty"`
	LowerIsBetter bool     `json:"lowerIsBetter,omitempty"`
	SkillOnly     bool     `json:"skillOnly,omitempty"`
	PerkOnly      bool     `json:"perkOnly,omitempty"`
}

var unitStatVarRegistry = []UnitStatVarMeta{
	// --- Vitals & Armor (Core) ---
	{VarKey: "shieldBase", Label: "Max Shields", ShortLabel: "Shields", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "number", DefaultOp: "percent", Unit: "HP"},
	{VarKey: "hullBase", Label: "Max Hull", ShortLabel: "Hull", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "number", DefaultOp: "percent", Unit: "HP"},
	{VarKey: "shieldRegenRate", Label: "Shield Regen Rate", ShortLabel: "Shield Regen", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "number", DefaultOp: "flat", Unit: "HP/s"},
	{VarKey: "shieldRegenDelaySec", Label: "Shield Regen Delay", ShortLabel: "Regen Delay", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "number", DefaultOp: "percent", Unit: "sec", LowerIsBetter: true},
	{VarKey: "healRatePerSec", Label: "Repair Output / Sec", ShortLabel: "Repair Rate", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "number", DefaultOp: "percent", Unit: "HP/s"},
	{VarKey: "maxHealSupply", Label: "Max Repair Supply", ShortLabel: "Heal Supply", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "number", DefaultOp: "percent", Unit: "HP"},
	// --- Vitals & Armor (Extended) ---
	{VarKey: "ext.armorMitigation", Label: "Armor Mitigation", ShortLabel: "Armor Mit.", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "number", DefaultOp: "flat", Unit: "0..0.95"},
	{VarKey: "ext.armorHardnessRating", Label: "Armor Hardness Rating", ShortLabel: "Armor Hardness", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "number", DefaultOp: "flat", Unit: "pts"},
	{VarKey: "ext.ablativePlatingDurability", Label: "Ablative Plating Durability", ShortLabel: "Ablative", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "number", DefaultOp: "flat", Unit: "HP"},
	{VarKey: "ext.directionalShieldArc", Label: "Directional Shield Arc", ShortLabel: "Shield Arc", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "number", DefaultOp: "flat", Unit: "deg"},
	{VarKey: "ext.quadrantShieldingEnabled", Label: "Quadrant Shielding", ShortLabel: "Quad Shield", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.quadrantShieldPoolsEnabled", Label: "Quadrant Shield Pools", ShortLabel: "Quad Shield Pools", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.quadrantHullPoolsEnabled", Label: "Quadrant Hull Pools", ShortLabel: "Quad Hull Pools", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.asymmetricVulnerabilityEnabled", Label: "Asymmetric Vulnerability", ShortLabel: "Asym. Vuln.", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.rearHullBoostScalingEnabled", Label: "Rear Hull Boost Scaling", ShortLabel: "Rear Hull Boost", Category: "vitals", CategoryLabel: "Vitals & Armor", ValueType: "boolean", DefaultOp: "bool"},

	// --- Weapons & Thermal (Core) ---
	{VarKey: "projType", Label: "Projectile Type", ShortLabel: "Projectile", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "enum", DefaultOp: "enum", EnumOptions: []string{"laser", "rotary", "ion", "railgun", "torpedo", "cryo", "none"}},
	{VarKey: "ext.weaponPayloadType", Label: "Weapon Payload Type", ShortLabel: "Payload", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "enum", DefaultOp: "enum", EnumOptions: []string{
		"none", "kinetic_laser", "kinetic_rotary", "ion_pulse", "railgun_slug",
		"torpedo_explosive", "cryo_flak_shell", "graviton_mine", "heavy_artillery",
		"beam_raycast", "sabotage_pulse", "repair_nanite_beam",
		"umbrella_shield_emitter", "extraction_beam", "resupply_tether",
	}},
	{VarKey: "damagePerShot", Label: "Damage Per Shot", ShortLabel: "Weapon Dmg", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "dmg"},
	{VarKey: "maxCooldown", Label: "Weapon Cooldown (Ticks)", ShortLabel: "Cooldown", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "ticks", LowerIsBetter: true},
	{VarKey: "projectileSpeed", Label: "Projectile Speed", ShortLabel: "Proj. Speed", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "px/t"},
	{VarKey: "projectileRange", Label: "Projectile Range", ShortLabel: "Proj. Range", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "px"},
	{VarKey: "optimalRange", Label: "Optimal Range", ShortLabel: "Opt. Range", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "px"},
	{VarKey: "maxAmmo", Label: "Max Ammo (-1 = Infinite)", ShortLabel: "Max Ammo", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "flat", Unit: "rds"},
	{VarKey: "cryoRadius", Label: "Cryo Cloud Radius", ShortLabel: "Cryo Radius", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "px"},
	{VarKey: "cryoDurationSeconds", Label: "Cryo Cloud Duration", ShortLabel: "Cryo Dur.", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "sec"},
	{VarKey: "cryoSlowFactor", Label: "Cryo Slow Factor", ShortLabel: "Cryo Slow", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "flat", Unit: "0..1"},
	{VarKey: "canFire", Label: "Weapons Enabled", ShortLabel: "Can Fire", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "boolean", DefaultOp: "bool"},
	// --- Weapons & Thermal (Extended) ---
	{VarKey: "ext.shieldPenetrationFactor", Label: "Shield Penetration", ShortLabel: "Shield Pen.", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "flat", Unit: "0..1"},
	{VarKey: "ext.maxRange", Label: "Max Firing Range", ShortLabel: "Max Range", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "px"},
	{VarKey: "ext.engagementRangeCap", Label: "Engagement Range Cap", ShortLabel: "Engage Cap", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "px"},
	{VarKey: "ext.initialOrdnanceCapacity", Label: "Initial Ordnance Capacity", ShortLabel: "Ordnance Cap", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "flat", Unit: "rds"},
	{VarKey: "ext.turretTraverseSpeed", Label: "Turret Traverse Speed", ShortLabel: "Turret Speed", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "deg/s"},
	{VarKey: "ext.weaponDispersionBloom", Label: "Weapon Dispersion Bloom", ShortLabel: "Dispersion", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "deg", LowerIsBetter: true},
	{VarKey: "ext.projectileTrackingCapability", Label: "Projectile Tracking", ShortLabel: "Tracking", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "flat", Unit: "pts"},
	{VarKey: "ext.sustainedFireLimitSeconds", Label: "Sustained Fire Limit", ShortLabel: "Fire Limit", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "sec"},
	{VarKey: "ext.barrelCoolingDurationSeconds", Label: "Barrel Cooling Duration", ShortLabel: "Barrel Cool", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "sec", LowerIsBetter: true},
	{VarKey: "ext.burstSalvoCooldown", Label: "Burst Salvo Cooldown", ShortLabel: "Salvo CD", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "sec", LowerIsBetter: true},
	{VarKey: "ext.beamRaycastDuration", Label: "Beam Raycast Duration", ShortLabel: "Beam Dur.", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "sec"},
	{VarKey: "ext.maxThermalCapacity", Label: "Max Thermal Capacity", ShortLabel: "Thermal Cap", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "pts"},
	{VarKey: "ext.thermalDissipationRate", Label: "Thermal Dissipation Rate", ShortLabel: "Thermal Diss.", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "pts/s"},
	{VarKey: "ext.powerGridAllocationWeight", Label: "Power Grid Allocation", ShortLabel: "Power Grid", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "number", DefaultOp: "percent", Unit: "wt"},
	{VarKey: "ext.frontQuadrantWeaponInterlock", Label: "Front Quadrant Weapon Interlock", ShortLabel: "Front Interlock", Category: "weapons", CategoryLabel: "Weapons & Thermal", ValueType: "boolean", DefaultOp: "bool"},

	// --- Flight & Handling (Core) ---
	{VarKey: "speed", Label: "Max Speed", ShortLabel: "Speed", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "number", DefaultOp: "percent", Unit: "px/t"},
	{VarKey: "turnRate", Label: "Turn Rate", ShortLabel: "Turn Rate", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "number", DefaultOp: "percent", Unit: "rad/t"},
	// --- Flight & Handling (Extended) ---
	{VarKey: "ext.strafingSpeed", Label: "Strafing Speed", ShortLabel: "Strafe Speed", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "number", DefaultOp: "percent", Unit: "mult"},
	{VarKey: "ext.angularVelocity", Label: "Angular Velocity", ShortLabel: "Ang. Vel.", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "number", DefaultOp: "percent", Unit: "deg/s"},
	{VarKey: "ext.accelerationCurve", Label: "Acceleration Curve", ShortLabel: "Accel.", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "number", DefaultOp: "percent", Unit: "mult"},
	{VarKey: "ext.lateralThrustPower", Label: "Lateral Thrust Power", ShortLabel: "Lat. Thrust", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "number", DefaultOp: "percent", Unit: "mult"},
	{VarKey: "ext.reverseThrustPower", Label: "Reverse Thrust Power", ShortLabel: "Rev. Thrust", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "number", DefaultOp: "percent", Unit: "mult"},
	{VarKey: "ext.brakingThrustPower", Label: "Braking Thrust Power", ShortLabel: "Brake Thrust", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "number", DefaultOp: "percent", Unit: "mult"},
	{VarKey: "ext.driftCoefficient", Label: "Drift Coefficient", ShortLabel: "Drift", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "number", DefaultOp: "flat", Unit: "0..1"},
	{VarKey: "ext.inertialDamping", Label: "Inertial Damping", ShortLabel: "Inertial Damp.", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "number", DefaultOp: "percent", Unit: "mult"},
	{VarKey: "ext.aftQuadrantPropulsionPenalty", Label: "Aft Quadrant Propulsion Penalty", ShortLabel: "Aft Prop. Penalty", Category: "flight", CategoryLabel: "Flight & Handling", ValueType: "boolean", DefaultOp: "bool"},

	// --- Sensors & Stealth (Extended) ---
	{VarKey: "ext.visionRange", Label: "Vision Range", ShortLabel: "Vision", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "percent", Unit: "px"},
	{VarKey: "ext.sensorRange", Label: "Sensor Range", ShortLabel: "Sensor Range", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "percent", Unit: "px"},
	{VarKey: "ext.aggroRange", Label: "Aggro Range", ShortLabel: "Aggro Range", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "percent", Unit: "px"},
	{VarKey: "ext.squadCohesionLeashRange", Label: "Squad Cohesion Leash", ShortLabel: "Leash Range", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "percent", Unit: "px"},
	{VarKey: "ext.aggroThreatWeight", Label: "Aggro Threat Weight", ShortLabel: "Threat Weight", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "percent", Unit: "wt"},
	{VarKey: "ext.retreatMoraleThreshold", Label: "Retreat Morale Threshold", ShortLabel: "Retreat Thresh.", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "flat", Unit: "0..1"},
	{VarKey: "ext.radarCrossSection", Label: "Radar Cross Section", ShortLabel: "RCS", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "percent", Unit: "mult", LowerIsBetter: true},
	{VarKey: "ext.sensorResolutionTier", Label: "Sensor Resolution Tier", ShortLabel: "Sensor Tier", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "flat", Unit: "tier"},
	{VarKey: "ext.jammingSusceptibility", Label: "Jamming Susceptibility", ShortLabel: "Jam Suscept.", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "flat", Unit: "0..1", LowerIsBetter: true},
	{VarKey: "ext.targetLockTime", Label: "Target Lock Time", ShortLabel: "Lock Time", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "percent", Unit: "sec", LowerIsBetter: true},
	{VarKey: "ext.shieldGatedStealthThreshold", Label: "Shield-Gated Stealth Threshold", ShortLabel: "Stealth Thresh.", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "flat", Unit: "0..1"},
	{VarKey: "ext.stealthRecoveryDelaySeconds", Label: "Stealth Recovery Delay", ShortLabel: "Stealth Delay", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "number", DefaultOp: "percent", Unit: "sec", LowerIsBetter: true},
	{VarKey: "ext.radarImmunityActive", Label: "Radar Immunity Active", ShortLabel: "Radar Immunity", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.decloakOnActionFlag", Label: "Decloak On Action", ShortLabel: "Decloak on Fire", Category: "sensors", CategoryLabel: "Sensors & Stealth", ValueType: "boolean", DefaultOp: "bool"},

	// --- Logistics & Bays (Core + Extended) ---
	{VarKey: "cargoCapacity", Label: "Cargo Capacity", ShortLabel: "Cargo Cap", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "number", DefaultOp: "percent", Unit: "units"},
	{VarKey: "harvestRatePerSec", Label: "Harvest Rate / Sec", ShortLabel: "Harvest Rate", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "number", DefaultOp: "percent", Unit: "u/s"},
	{VarKey: "rallyAuraRadius", Label: "Rally Aura Radius", ShortLabel: "Rally Radius", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "number", DefaultOp: "percent", Unit: "px"},
	{VarKey: "ext.gravitonVortexDuration", Label: "Graviton Vortex Duration", ShortLabel: "Vortex Dur.", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "number", DefaultOp: "percent", Unit: "sec"},
	{VarKey: "ext.warpCanisterCapacity", Label: "Warp Canister Capacity", ShortLabel: "Warp Canisters", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "number", DefaultOp: "flat", Unit: "units"},
	{VarKey: "ext.requiresReconTelemetry", Label: "Requires Recon Telemetry", ShortLabel: "Req. Recon", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.requiresAnchorDrone", Label: "Requires Anchor Drone", ShortLabel: "Req. Anchor", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.requiresReconAnchor", Label: "Requires Recon Anchor", ShortLabel: "Req. Recon Anchor", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.isStationaryAfterDeployment", Label: "Stationary After Deployment", ShortLabel: "Stationary", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.isStationaryLandmarkBound", Label: "Stationary Landmark Bound", ShortLabel: "Landmark Bound", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.salvageableUponDestruction", Label: "Salvageable Upon Destruction", ShortLabel: "Salvageable", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.portDockingBayStatus", Label: "Port Docking Bay Open", ShortLabel: "Port Bay", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.starboardDeploymentBayStatus", Label: "Starboard Deployment Bay Open", ShortLabel: "Starboard Bay", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "boolean", DefaultOp: "bool"},
	{VarKey: "ext.emergencyWarpEvacuationTarget", Label: "Emergency Warp Evac Target", ShortLabel: "Warp Evac", Category: "logistics", CategoryLabel: "Logistics & Bays", ValueType: "boolean", DefaultOp: "bool"},

	// --- Special / Admiral Runtime Extras ---
	{VarKey: "special.damageTakenMult", Label: "Incoming Damage Taken Ratio", ShortLabel: "Dmg Taken", Category: "special", CategoryLabel: "Special / Admiral", ValueType: "number", DefaultOp: "flat", Unit: "ratio", LowerIsBetter: true},
	{VarKey: "special.hullRegenAdd", Label: "Hull Regen / Sec", ShortLabel: "Hull Regen", Category: "special", CategoryLabel: "Special / Admiral", ValueType: "number", DefaultOp: "flat", Unit: "HP/s"},
	{VarKey: "special.shieldBurstPct", Label: "Instant Shield Restore (% Max)", ShortLabel: "Shield Burst", Category: "special", CategoryLabel: "Special / Admiral", ValueType: "number", DefaultOp: "flat", Unit: "ratio", SkillOnly: true},
	{VarKey: "special.hullRepairPct", Label: "Hull Repair (% Max over Duration)", ShortLabel: "Hull Repair", Category: "special", CategoryLabel: "Special / Admiral", ValueType: "number", DefaultOp: "flat", Unit: "ratio", SkillOnly: true},
	{VarKey: "special.deployAuxiliary", Label: "Deploy Admiral Auxiliary Wing", ShortLabel: "Deploy Aux", Category: "special", CategoryLabel: "Special / Admiral", ValueType: "number", DefaultOp: "flat", Unit: "ships", SkillOnly: true},
	{VarKey: "special.skillCdrPct", Label: "Skill Cooldown Reduction", ShortLabel: "Skill CDR", Category: "special", CategoryLabel: "Special / Admiral", ValueType: "number", DefaultOp: "flat", Unit: "ratio", PerkOnly: true},
	{VarKey: "special.auxCapAdd", Label: "Admiral Auxiliary Cap Bonus", ShortLabel: "Aux Cap", Category: "special", CategoryLabel: "Special / Admiral", ValueType: "number", DefaultOp: "flat", Unit: "ships", PerkOnly: true},
	{VarKey: "special.auxHpMult", Label: "Admiral Auxiliary HP Bonus", ShortLabel: "Aux HP", Category: "special", CategoryLabel: "Special / Admiral", ValueType: "number", DefaultOp: "percent", Unit: "ratio", PerkOnly: true},
}

var unitStatVarByKey = func() map[string]UnitStatVarMeta {
	m := make(map[string]UnitStatVarMeta, len(unitStatVarRegistry))
	for _, entry := range unitStatVarRegistry {
		m[entry.VarKey] = entry
	}
	return m
}()

// GetUnitStatModifierRegistry returns a copy of the authoritative list of tunable unit variables.
func GetUnitStatModifierRegistry() []UnitStatVarMeta {
	out := make([]UnitStatVarMeta, len(unitStatVarRegistry))
	for i, item := range unitStatVarRegistry {
		cp := item
		if len(item.EnumOptions) > 0 {
			cp.EnumOptions = append([]string(nil), item.EnumOptions...)
		}
		out[i] = cp
	}
	return out
}

// LookupUnitStatVarMeta returns the metadata for varKey if registered.
func LookupUnitStatVarMeta(varKey string) (UnitStatVarMeta, bool) {
	m, ok := unitStatVarByKey[varKey]
	return m, ok
}

// CloneUnitStatModifiers returns a fresh copy of a modifier slice.
func CloneUnitStatModifiers(src []UnitStatModifier) []UnitStatModifier {
	if len(src) == 0 {
		return []UnitStatModifier{}
	}
	dst := make([]UnitStatModifier, len(src))
	copy(dst, src)
	return dst
}

// ValidateAndNormalizeUnitModifiers validates each modifier row against the registry.
// contextKind must be "skill" or "perk".
func ValidateAndNormalizeUnitModifiers(mods []UnitStatModifier, contextKind string) ([]UnitStatModifier, error) {
	if len(mods) == 0 {
		return []UnitStatModifier{}, nil
	}
	if len(mods) > 16 {
		return nil, fmt.Errorf("a %s may have at most 16 variable modifiers", contextKind)
	}
	out := make([]UnitStatModifier, 0, len(mods))
	for i, m := range mods {
		key := strings.TrimSpace(m.VarKey)
		meta, ok := unitStatVarByKey[key]
		if !ok {
			return nil, fmt.Errorf("modifier #%d: unknown unit variable %q", i+1, key)
		}
		if contextKind == "skill" && meta.PerkOnly {
			return nil, fmt.Errorf("modifier #%d: %q is only valid on perks", i+1, key)
		}
		if contextKind == "perk" && meta.SkillOnly {
			return nil, fmt.Errorf("modifier #%d: %q is only valid on skills", i+1, key)
		}
		op := UnitStatModifierOp(strings.TrimSpace(string(m.Op)))
		if meta.ValueType == "boolean" {
			if op == "" {
				op = ModOpBool
			}
			if op != ModOpBool {
				return nil, fmt.Errorf("modifier #%d: boolean variable %q requires op 'bool'", i+1, key)
			}
			out = append(out, UnitStatModifier{
				VarKey:    key,
				Op:        ModOpBool,
				BoolValue: m.BoolValue,
			})
			continue
		}
		if meta.ValueType == "enum" {
			if op == "" {
				op = ModOpEnum
			}
			if op != ModOpEnum && op != ModOpSet {
				return nil, fmt.Errorf("modifier #%d: enum variable %q requires op 'enum'", i+1, key)
			}
			sv := strings.TrimSpace(m.StringValue)
			valid := false
			for _, opt := range meta.EnumOptions {
				if opt == sv {
					valid = true
					break
				}
			}
			if !valid {
				return nil, fmt.Errorf("modifier #%d: invalid value %q for enum variable %q", i+1, sv, key)
			}
			out = append(out, UnitStatModifier{
				VarKey:      key,
				Op:          ModOpEnum,
				StringValue: sv,
			})
			continue
		}
		if op == "" {
			op = UnitStatModifierOp(meta.DefaultOp)
		}
		switch op {
		case ModOpPercent, ModOpFlat, ModOpSet:
			if math.IsNaN(m.Value) || math.IsInf(m.Value, 0) {
				return nil, fmt.Errorf("modifier #%d: invalid numeric value for %q", i+1, key)
			}
			out = append(out, UnitStatModifier{
				VarKey: key,
				Op:     op,
				Value:  m.Value,
			})
		default:
			return nil, fmt.Errorf("modifier #%d: numeric variable %q requires op 'percent', 'flat', or 'set' (got %q)", i+1, key, op)
		}
	}
	return out, nil
}

// LegacySkillToModifiers converts a legacy single-effect CatalogSkill row into composable modifiers
// when its modifiers JSONB column has not yet been populated.
func LegacySkillToModifiers(effectType string, magnitude float64) []UnitStatModifier {
	switch effectType {
	case "speed_boost":
		return []UnitStatModifier{{VarKey: "speed", Op: ModOpPercent, Value: magnitude}}
	case "damage_boost":
		return []UnitStatModifier{{VarKey: "damagePerShot", Op: ModOpPercent, Value: magnitude}}
	case "fire_rate_boost":
		pct := -0.5
		if 1.0+magnitude > 0 {
			pct = math.Round((-magnitude/(1.0+magnitude))*10000) / 10000
		}
		return []UnitStatModifier{{VarKey: "maxCooldown", Op: ModOpPercent, Value: pct}}
	case "shield_burst":
		return []UnitStatModifier{{VarKey: "special.shieldBurstPct", Op: ModOpFlat, Value: magnitude}}
	case "hull_repair":
		return []UnitStatModifier{{VarKey: "special.hullRepairPct", Op: ModOpFlat, Value: magnitude}}
	case "shield_regen_aura":
		return []UnitStatModifier{{VarKey: "shieldRegenRate", Op: ModOpFlat, Value: magnitude}}
	case "evasion_dodge":
		return []UnitStatModifier{
			{VarKey: "speed", Op: ModOpPercent, Value: magnitude},
			{VarKey: "turnRate", Op: ModOpPercent, Value: magnitude},
		}
	case "cryo_pulse":
		return []UnitStatModifier{{VarKey: "speed", Op: ModOpPercent, Value: -magnitude}}
	case "emp_disrupt":
		return []UnitStatModifier{{VarKey: "shieldRegenRate", Op: ModOpPercent, Value: -magnitude}}
	case "taunt_aggro":
		return []UnitStatModifier{{VarKey: "ext.aggroThreatWeight", Op: ModOpPercent, Value: magnitude}}
	case "harvest_overdrive":
		return []UnitStatModifier{{VarKey: "harvestRatePerSec", Op: ModOpPercent, Value: magnitude}}
	case "deploy_auxiliary":
		return []UnitStatModifier{{VarKey: "special.deployAuxiliary", Op: ModOpFlat, Value: magnitude}}
	case "focus_mark":
		return []UnitStatModifier{{VarKey: "special.damageTakenMult", Op: ModOpFlat, Value: magnitude}}
	case "damage_reduction":
		return []UnitStatModifier{{VarKey: "special.damageTakenMult", Op: ModOpFlat, Value: -magnitude}}
	default:
		return []UnitStatModifier{}
	}
}

// LegacyPerkToModifiers converts a legacy single-stat CatalogPerk row into composable modifiers
// when its modifiers JSONB column has not yet been populated.
func LegacyPerkToModifiers(statKey string, modifierValue float64) []UnitStatModifier {
	switch statKey {
	case "speed_mult":
		return []UnitStatModifier{{VarKey: "speed", Op: ModOpPercent, Value: modifierValue}}
	case "turn_rate_mult":
		return []UnitStatModifier{{VarKey: "turnRate", Op: ModOpPercent, Value: modifierValue}}
	case "damage_mult":
		return []UnitStatModifier{{VarKey: "damagePerShot", Op: ModOpPercent, Value: modifierValue}}
	case "fire_rate_mult":
		pct := -0.5
		if 1.0+modifierValue > 0 {
			pct = math.Round((-modifierValue/(1.0+modifierValue))*10000) / 10000
		}
		return []UnitStatModifier{{VarKey: "maxCooldown", Op: ModOpPercent, Value: pct}}
	case "shield_max_mult":
		return []UnitStatModifier{{VarKey: "shieldBase", Op: ModOpPercent, Value: modifierValue}}
	case "hull_max_mult":
		return []UnitStatModifier{{VarKey: "hullBase", Op: ModOpPercent, Value: modifierValue}}
	case "shield_regen_add":
		return []UnitStatModifier{{VarKey: "shieldRegenRate", Op: ModOpFlat, Value: modifierValue}}
	case "hull_regen_add":
		return []UnitStatModifier{{VarKey: "special.hullRegenAdd", Op: ModOpFlat, Value: modifierValue}}
	case "range_mult":
		return []UnitStatModifier{
			{VarKey: "projectileRange", Op: ModOpPercent, Value: modifierValue},
			{VarKey: "optimalRange", Op: ModOpPercent, Value: modifierValue},
		}
	case "harvest_rate_mult":
		return []UnitStatModifier{{VarKey: "harvestRatePerSec", Op: ModOpPercent, Value: modifierValue}}
	case "cargo_cap_mult":
		return []UnitStatModifier{{VarKey: "cargoCapacity", Op: ModOpPercent, Value: modifierValue}}
	case "heal_rate_mult":
		return []UnitStatModifier{{VarKey: "healRatePerSec", Op: ModOpPercent, Value: modifierValue}}
	case "damage_taken_mult":
		return []UnitStatModifier{{VarKey: "special.damageTakenMult", Op: ModOpFlat, Value: modifierValue}}
	case "cooldown_reduction_pct":
		return []UnitStatModifier{{VarKey: "special.skillCdrPct", Op: ModOpFlat, Value: modifierValue}}
	case "aux_cap_add":
		return []UnitStatModifier{{VarKey: "special.auxCapAdd", Op: ModOpFlat, Value: modifierValue}}
	case "aux_hp_mult":
		return []UnitStatModifier{{VarKey: "special.auxHpMult", Op: ModOpPercent, Value: modifierValue}}
	default:
		return []UnitStatModifier{}
	}
}
