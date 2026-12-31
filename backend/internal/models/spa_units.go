package models

import (
	"encoding/json"
	"math"
	"strings"
	"time"
)

// DefaultSPAUnitSizePx returns the canonical baseline Arena world-pixel diameter for a unit class.
func DefaultSPAUnitSizePx(unitClass string, isBase bool, weightClass int) float64 {
	switch unitClass {
	case "corner_base":
		return 118.0
	case "flagship", "battalion_command_ship":
		return 90.0
	case "aegis_wall", "warp_frigate":
		return 74.0
	case "grav_extractor", "torpedo_bomber":
		return 72.0
	case "gun_emplacement":
		return 68.0
	case "specter_jammer":
		return 64.0
	case "cryo_flak", "command_escort", "mining_barge", "plasma_skimmer":
		return 62.0
	case "aegis_repair", "vortex_minelayer":
		return 58.0
	case "assault_gunship", "lancer_corvette":
		return 56.0
	case "supply_tender":
		return 54.0
	case "viper_interceptor", "phantom_transport", "ion_interceptor":
		return 46.0
	case "recon_probe":
		return 42.0
	default:
		if isBase {
			return 118.0
		}
		if weightClass < 1 {
			weightClass = 1
		}
		px := 38.0 + float64(weightClass)*8.0
		if px < MinSPAUnitSizePx {
			return MinSPAUnitSizePx
		}
		if px > MaxSPAUnitSizePx {
			return MaxSPAUnitSizePx
		}
		return px
	}
}

// SPAUnitExtendedStats holds all secondary unit_templates combat, armor, propulsion,
// thermal, sensor/stealth, and logistics parameters persisted in spa_unit_configs.extended_stats JSONB.
type SPAUnitExtendedStats struct {
	// Armor & Quadrant Vitals
	ArmorMitigation            float64 `json:"armorMitigation"`
	ArmorHardnessRating        float64 `json:"armorHardnessRating"`
	AblativePlatingDurability  float64 `json:"ablativePlatingDurability"`
	QuadrantShieldingEnabled   bool    `json:"quadrantShieldingEnabled"`
	QuadrantShieldPoolsEnabled bool    `json:"quadrantShieldPoolsEnabled"`
	QuadrantHullPoolsEnabled   bool    `json:"quadrantHullPoolsEnabled"`
	DirectionalShieldArc       float64 `json:"directionalShieldArc"`

	// Flight & Propulsion Physics
	StrafingSpeed      float64 `json:"strafingSpeed"`
	AngularVelocity    float64 `json:"angularVelocity"`
	LateralThrustPower float64 `json:"lateralThrustPower"`
	ReverseThrustPower float64 `json:"reverseThrustPower"`
	DriftCoefficient   float64 `json:"driftCoefficient"`
	AccelerationCurve  float64 `json:"accelerationCurve"`
	BrakingThrustPower float64 `json:"brakingThrustPower"`
	InertialDamping    float64 `json:"inertialDamping"`

	// Weapons, Ballistics, Thermal & Power
	MaxRange                     float64                `json:"maxRange"`
	EngagementRangeCap           float64                `json:"engagementRangeCap"`
	InitialOrdnanceCapacity      int                    `json:"initialOrdnanceCapacity"`
	TurretTraverseSpeed          float64                `json:"turretTraverseSpeed"`
	WeaponDispersionBloom        float64                `json:"weaponDispersionBloom"`
	ProjectileTrackingCapability float64                `json:"projectileTrackingCapability"`
	ShieldPenetrationFactor      float64                `json:"shieldPenetrationFactor"`
	SustainedFireLimitSeconds    float64                `json:"sustainedFireLimitSeconds"`
	BarrelCoolingDurationSeconds float64                `json:"barrelCoolingDurationSeconds"`
	BurstSalvoCooldown           float64                `json:"burstSalvoCooldown"`
	BeamRaycastDuration          float64                `json:"beamRaycastDuration"`
	MaxThermalCapacity           float64                `json:"maxThermalCapacity"`
	ThermalDissipationRate       float64                `json:"thermalDissipationRate"`
	PowerGridAllocationWeight    float64                `json:"powerGridAllocationWeight"`
	WeaponDeliveryType           string                 `json:"weaponDeliveryType"`
	WeaponPayloadType            string                 `json:"weaponPayloadType"`
	PayloadConfig                map[string]interface{} `json:"payloadConfig"`

	// Sensors, Radar, Stealth & AI Control
	VisionRange                 int     `json:"visionRange"`
	SensorRange                 float64 `json:"sensorRange"`
	AggroRange                  float64 `json:"aggroRange"`
	AggroThreatWeight           float64 `json:"aggroThreatWeight"`
	RetreatMoraleThreshold      float64 `json:"retreatMoraleThreshold"`
	SquadCohesionLeashRange     float64 `json:"squadCohesionLeashRange"`
	RadarCrossSection           float64 `json:"radarCrossSection"`
	SensorResolutionTier        int     `json:"sensorResolutionTier"`
	JammingSusceptibility       float64 `json:"jammingSusceptibility"`
	TargetLockTime              float64 `json:"targetLockTime"`
	RadarImmunityActive         bool    `json:"radarImmunityActive"`
	ShieldGatedStealthThreshold float64 `json:"shieldGatedStealthThreshold"`
	DecloakOnActionFlag         bool    `json:"decloakOnActionFlag"`
	StealthRecoveryDelaySeconds float64 `json:"stealthRecoveryDelaySeconds"`

	// Logistics, Bays & Special Systems
	ResourceHarvestingType        int                    `json:"resourceHarvestingType"`
	RequiresReconTelemetry        bool                   `json:"requiresReconTelemetry"`
	RequiresAnchorDrone           bool                   `json:"requiresAnchorDrone"`
	RequiresReconAnchor           bool                   `json:"requiresReconAnchor"`
	IsStationaryAfterDeployment   bool                   `json:"isStationaryAfterDeployment"`
	IsStationaryLandmarkBound     bool                   `json:"isStationaryLandmarkBound"`
	SalvageableUponDestruction    bool                   `json:"salvageableUponDestruction"`
	PortDockingBayStatus          bool                   `json:"portDockingBayStatus"`
	StarboardDeploymentBayStatus  bool                   `json:"starboardDeploymentBayStatus"`
	GravitonVortexDuration        float64                `json:"gravitonVortexDuration"`
	WarpCanisterCapacity          int                    `json:"warpCanisterCapacity"`
	EmergencyWarpEvacuationTarget bool                   `json:"emergencyWarpEvacuationTarget"`
	RepairResourceRequirementMask map[string]interface{} `json:"repairResourceRequirementMask"`
	WreckageProfile               map[string]interface{} `json:"wreckageProfile"`
}

func DefaultSPAUnitExtendedStats() SPAUnitExtendedStats {
	return SPAUnitExtendedStats{
		StrafingSpeed:                 1.0,
		AngularVelocity:               30.0,
		LateralThrustPower:            1.0,
		ReverseThrustPower:            1.0,
		AccelerationCurve:             1.0,
		BrakingThrustPower:            2.0,
		InertialDamping:               1.0,
		MaxRange:                      0,
		EngagementRangeCap:            0,
		InitialOrdnanceCapacity:       -1,
		TurretTraverseSpeed:           15.0,
		MaxThermalCapacity:            100.0,
		ThermalDissipationRate:        10.0,
		PowerGridAllocationWeight:     1.0,
		WeaponDeliveryType:            "single",
		WeaponPayloadType:             "",
		PayloadConfig:                 map[string]interface{}{},
		VisionRange:                   600,
		SensorRange:                   500.0,
		AggroRange:                    600.0,
		AggroThreatWeight:             1.0,
		SquadCohesionLeashRange:       500.0,
		RadarCrossSection:             1.0,
		SensorResolutionTier:          1,
		DecloakOnActionFlag:           true,
		StealthRecoveryDelaySeconds:   5.0,
		SalvageableUponDestruction:    true,
		PortDockingBayStatus:          true,
		StarboardDeploymentBayStatus:  true,
		RepairResourceRequirementMask: map[string]interface{}{},
		WreckageProfile:               map[string]interface{}{},
	}
}

func cloneJSONMap(src map[string]interface{}) map[string]interface{} {
	if len(src) == 0 {
		return map[string]interface{}{}
	}
	out := make(map[string]interface{}, len(src))
	for k, v := range src {
		if sub, ok := v.(map[string]interface{}); ok {
			out[k] = cloneJSONMap(sub)
		} else {
			out[k] = v
		}
	}
	return out
}

func CloneSPAUnitExtendedStats(s SPAUnitExtendedStats) SPAUnitExtendedStats {
	s.PayloadConfig = cloneJSONMap(s.PayloadConfig)
	s.RepairResourceRequirementMask = cloneJSONMap(s.RepairResourceRequirementMask)
	s.WreckageProfile = cloneJSONMap(s.WreckageProfile)
	return s
}

func NormalizeSPAUnitExtendedStats(s SPAUnitExtendedStats) SPAUnitExtendedStats {
	if s.ArmorMitigation < 0 {
		s.ArmorMitigation = 0
	} else if s.ArmorMitigation > 0.95 {
		s.ArmorMitigation = 0.95
	}
	if s.ArmorHardnessRating < 0 {
		s.ArmorHardnessRating = 0
	}
	if s.AblativePlatingDurability < 0 {
		s.AblativePlatingDurability = 0
	}
	if s.DirectionalShieldArc < 0 {
		s.DirectionalShieldArc = 0
	} else if s.DirectionalShieldArc > 360 {
		s.DirectionalShieldArc = 360
	}
	if s.StrafingSpeed < 0 {
		s.StrafingSpeed = 0
	}
	if s.AngularVelocity < 0 {
		s.AngularVelocity = 0
	}
	if s.LateralThrustPower < 0 {
		s.LateralThrustPower = 0
	}
	if s.ReverseThrustPower < 0 {
		s.ReverseThrustPower = 0
	}
	if s.DriftCoefficient < 0 {
		s.DriftCoefficient = 0
	} else if s.DriftCoefficient > 1.0 {
		s.DriftCoefficient = 1.0
	}
	if s.AccelerationCurve < 0 {
		s.AccelerationCurve = 0
	}
	if s.BrakingThrustPower < 0 {
		s.BrakingThrustPower = 0
	}
	if s.InertialDamping < 0 {
		s.InertialDamping = 0
	}
	if s.MaxRange < 0 {
		s.MaxRange = 0
	}
	if s.EngagementRangeCap < 0 {
		s.EngagementRangeCap = 0
	}
	if s.InitialOrdnanceCapacity < -1 {
		s.InitialOrdnanceCapacity = -1
	}
	if s.TurretTraverseSpeed < 0 {
		s.TurretTraverseSpeed = 0
	}
	if s.WeaponDispersionBloom < 0 {
		s.WeaponDispersionBloom = 0
	}
	if s.ProjectileTrackingCapability < 0 {
		s.ProjectileTrackingCapability = 0
	}
	if s.ShieldPenetrationFactor < 0 {
		s.ShieldPenetrationFactor = 0
	} else if s.ShieldPenetrationFactor > 1.0 {
		s.ShieldPenetrationFactor = 1.0
	}
	if s.SustainedFireLimitSeconds < 0 {
		s.SustainedFireLimitSeconds = 0
	}
	if s.BarrelCoolingDurationSeconds < 0 {
		s.BarrelCoolingDurationSeconds = 0
	}
	if s.BurstSalvoCooldown < 0 {
		s.BurstSalvoCooldown = 0
	}
	if s.BeamRaycastDuration < 0 {
		s.BeamRaycastDuration = 0
	}
	if s.MaxThermalCapacity < 0 {
		s.MaxThermalCapacity = 0
	}
	if s.ThermalDissipationRate < 0 {
		s.ThermalDissipationRate = 0
	}
	if s.PowerGridAllocationWeight < 0 {
		s.PowerGridAllocationWeight = 0
	}
	s.WeaponDeliveryType = NormalizeSPAWeaponDeliveryType(s.WeaponDeliveryType)
	s.WeaponPayloadType = strings.ToLower(strings.TrimSpace(s.WeaponPayloadType))
	if s.VisionRange < 0 {
		s.VisionRange = 0
	}
	if s.SensorRange < 0 {
		s.SensorRange = 0
	}
	if s.AggroRange < 0 {
		s.AggroRange = 0
	}
	if s.AggroThreatWeight < 0 {
		s.AggroThreatWeight = 0
	}
	if s.RetreatMoraleThreshold < 0 {
		s.RetreatMoraleThreshold = 0
	} else if s.RetreatMoraleThreshold > 1.0 {
		s.RetreatMoraleThreshold = 1.0
	}
	if s.SquadCohesionLeashRange < 0 {
		s.SquadCohesionLeashRange = 0
	}
	if s.RadarCrossSection < 0 {
		s.RadarCrossSection = 0
	}
	if s.SensorResolutionTier < 0 {
		s.SensorResolutionTier = 0
	}
	if s.JammingSusceptibility < 0 {
		s.JammingSusceptibility = 0
	} else if s.JammingSusceptibility > 1.0 {
		s.JammingSusceptibility = 1.0
	}
	if s.TargetLockTime < 0 {
		s.TargetLockTime = 0
	}
	if s.ShieldGatedStealthThreshold < 0 {
		s.ShieldGatedStealthThreshold = 0
	} else if s.ShieldGatedStealthThreshold > 1.0 {
		s.ShieldGatedStealthThreshold = 1.0
	}
	if s.StealthRecoveryDelaySeconds < 0 {
		s.StealthRecoveryDelaySeconds = 0
	}
	if s.ResourceHarvestingType < 0 {
		s.ResourceHarvestingType = 0
	}
	if s.GravitonVortexDuration < 0 {
		s.GravitonVortexDuration = 0
	}
	if s.WarpCanisterCapacity < 0 {
		s.WarpCanisterCapacity = 0
	}
	return CloneSPAUnitExtendedStats(s)
}

// DeliveryKind enum values compiled onto CompiledPayloadSpec for zero-allocation sim dispatch.
const (
	DeliverySingle          uint8 = 0
	DeliveryBurstSalvo      uint8 = 1
	DeliverySpreadFan       uint8 = 2
	DeliveryRaycastBeam     uint8 = 3
	DeliveryDeployableField uint8 = 4
	DeliveryHitscanLance    uint8 = 5
)

// TargetTeam enum values compiled onto CompiledPayloadSpec for zero-allocation sim dispatch.
const (
	TargetHostile uint8 = 0
	TargetAllied  uint8 = 1
	TargetBoth    uint8 = 2
)

// HealMode enum values compiled onto CompiledPayloadSpec for zero-allocation sim dispatch.
const (
	HealNone       uint8 = 0
	HealProjectile uint8 = 1
	HealBeam       uint8 = 2
	HealField      uint8 = 3
	HealAura       uint8 = 4
)

// PayloadKind enum values matching FlatBuffers SpacePiratesArena.PayloadKind 1:1.
const (
	PayloadNone             uint8 = 0
	PayloadKineticShred     uint8 = 1
	PayloadThermalBurn      uint8 = 2
	PayloadEmpDrain         uint8 = 3
	PayloadOverpenPierce    uint8 = 4
	PayloadConcussionSplash uint8 = 5
	PayloadCryoField        uint8 = 6
	PayloadCorrosivePool    uint8 = 7
	PayloadRampThermalBeam  uint8 = 8
	PayloadGravitonWell     uint8 = 9
	PayloadSensorDecloak    uint8 = 10
	PayloadShrapnelBurst    uint8 = 11
	PayloadNaniteCloud      uint8 = 12
)

// FieldKind enum values matching FlatBuffers SpacePiratesArena.FieldKind 1:1.
const (
	FieldCryo          uint8 = 0
	FieldGraviton      uint8 = 1
	FieldPlasmaBurn    uint8 = 2
	FieldEmpStatic     uint8 = 3
	FieldNaniteCloud   uint8 = 4
	FieldProximityMine uint8 = 5
)

// CompiledPayloadSpec is a flat value struct compiled once during SPACache load/reload
// so the 60Hz simulation loop never performs string comparisons or JSONB map lookups.
type CompiledPayloadSpec struct {
	Kind                uint8
	DeliveryKind        uint8
	SplashRadius        float64
	SplashFalloff       float64
	PierceCount         int
	PierceDamageDecay   float64
	ArmorHardnessBypass float64
	ArmorShredPct       float64
	ArmorShredSec       float64
	ShieldDrainMult     float64
	DotDps              float64
	DotDurationSec      float64
	FieldKind           uint8
	FieldRadius         float64
	FieldDurationSec    float64
	FieldStrength       float64
	ProxTriggerRadius   float64
	DecloakSec          float64
	SalvoCount          int
	BeamRampMaxMult     float64
	TargetTeam          uint8
	HealMode            uint8
	HealPerHit          float64
	SupplyCostPerShot   float64
	PassThroughEnemies  bool
	CanHealFlagships    bool
	CanHealBases        bool
}

// NormalizeSPAWeaponDeliveryType normalizes extended_stats.weaponDeliveryType to a supported delivery pattern.
func NormalizeSPAWeaponDeliveryType(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "single", "burst_salvo", "spread_fan", "raycast_beam", "deployable_field", "hitscan_lance":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return "single"
	}
}

func parseDeliveryKind(raw string) uint8 {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "burst_salvo":
		return DeliveryBurstSalvo
	case "spread_fan":
		return DeliverySpreadFan
	case "raycast_beam":
		return DeliveryRaycastBeam
	case "deployable_field":
		return DeliveryDeployableField
	case "hitscan_lance":
		return DeliveryHitscanLance
	default:
		return DeliverySingle
	}
}

func parsePayloadKind(raw string) uint8 {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "kinetic_shred", "kineticshred":
		return PayloadKineticShred
	case "thermal_burn", "thermalburn":
		return PayloadThermalBurn
	case "emp_drain", "empdrain":
		return PayloadEmpDrain
	case "overpen_pierce", "overpenpierce":
		return PayloadOverpenPierce
	case "concussion_splash", "concussionsplash":
		return PayloadConcussionSplash
	case "cryo_field", "cryofield":
		return PayloadCryoField
	case "corrosive_pool", "corrosivepool":
		return PayloadCorrosivePool
	case "ramp_thermal_beam", "rampthermalbeam":
		return PayloadRampThermalBeam
	case "graviton_well", "gravitonwell":
		return PayloadGravitonWell
	case "sensor_decloak", "sensordecloak":
		return PayloadSensorDecloak
	case "shrapnel_burst", "shrapnelburst":
		return PayloadShrapnelBurst
	case "nanite_cloud", "nanitecloud":
		return PayloadNaniteCloud
	default:
		return PayloadNone
	}
}

func parseFieldKind(raw string) (uint8, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "cryo":
		return FieldCryo, true
	case "graviton":
		return FieldGraviton, true
	case "plasma_burn", "plasmaburn", "corrosive_pool":
		return FieldPlasmaBurn, true
	case "emp_static", "empstatic":
		return FieldEmpStatic, true
	case "nanite_cloud", "nanitecloud":
		return FieldNaniteCloud, true
	case "proximity_mine", "proximitymine":
		return FieldProximityMine, true
	default:
		return 0, false
	}
}

func parseTargetTeam(raw string) (uint8, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "hostile":
		return TargetHostile, true
	case "allied":
		return TargetAllied, true
	case "both":
		return TargetBoth, true
	default:
		return TargetHostile, false
	}
}

func parseHealMode(raw string) (uint8, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "none":
		return HealNone, true
	case "projectile":
		return HealProjectile, true
	case "beam":
		return HealBeam, true
	case "field":
		return HealField, true
	case "aura":
		return HealAura, true
	default:
		return HealNone, false
	}
}

func payloadString(cfg map[string]interface{}, keys ...string) (string, bool) {
	if len(cfg) == 0 {
		return "", false
	}
	for _, k := range keys {
		raw, ok := cfg[k]
		if !ok || raw == nil {
			continue
		}
		if s, ok := raw.(string); ok {
			trimmed := strings.TrimSpace(s)
			if trimmed != "" {
				return trimmed, true
			}
		}
	}
	return "", false
}

func payloadBool(cfg map[string]interface{}, keys ...string) (bool, bool) {
	if len(cfg) == 0 {
		return false, false
	}
	for _, k := range keys {
		raw, ok := cfg[k]
		if !ok || raw == nil {
			continue
		}
		switch b := raw.(type) {
		case bool:
			return b, true
		case string:
			switch strings.ToLower(strings.TrimSpace(b)) {
			case "true", "1", "yes":
				return true, true
			case "false", "0", "no":
				return false, true
			}
		}
	}
	return false, false
}

func payloadFloat(cfg map[string]interface{}, keys ...string) (float64, bool) {
	if len(cfg) == 0 {
		return 0, false
	}
	for _, k := range keys {
		raw, ok := cfg[k]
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
		case uint64:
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
		if math.IsNaN(v) || math.IsInf(v, 0) {
			continue
		}
		return v, true
	}
	return 0, false
}

func payloadInt(cfg map[string]interface{}, keys ...string) (int, bool) {
	v, ok := payloadFloat(cfg, keys...)
	if !ok {
		return 0, false
	}
	return int(math.Round(v)), true
}

func clampNonNeg(v float64) float64 {
	if v < 0 || math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return v
}

func clampUnit(v float64) float64 {
	if v < 0 || math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	if v > 1 {
		return 1
	}
	return v
}

// CompilePayloadSpec compiles extended_stats.weaponDeliveryType, weaponPayloadType, and payloadConfig
// into a flat value struct on SPAUnitConfig. Includes automatic Cryo fallback migration.
func CompilePayloadSpec(u SPAUnitConfig) CompiledPayloadSpec {
	ext := u.ExtendedStats
	cfg := ext.PayloadConfig

	spec := CompiledPayloadSpec{
		DeliveryKind: parseDeliveryKind(ext.WeaponDeliveryType),
		Kind:         parsePayloadKind(ext.WeaponPayloadType),
	}

	// Cryo migration: auto-compile legacy cryo projectile units with unset or legacy-default weaponPayloadType.
	rawPayload := strings.ToLower(strings.TrimSpace(ext.WeaponPayloadType))
	if u.ProjType == "cryo" && (rawPayload == "" || rawPayload == "kinetic_laser") {
		spec.Kind = PayloadCryoField
		spec.FieldKind = FieldCryo
		spec.FieldRadius = clampNonNeg(u.CryoRadius)
		spec.FieldDurationSec = clampNonNeg(u.CryoDurationSeconds)
		spec.FieldStrength = clampUnit(u.CryoSlowFactor)
	}

	if v, ok := payloadFloat(cfg, "splashRadius", "splash_radius"); ok {
		spec.SplashRadius = clampNonNeg(v)
	}
	if v, ok := payloadFloat(cfg, "splashFalloff", "splash_falloff"); ok {
		spec.SplashFalloff = clampUnit(v)
	}
	if v, ok := payloadInt(cfg, "pierceCount", "pierce_count"); ok && v > 0 {
		spec.PierceCount = v
	}
	if v, ok := payloadFloat(cfg, "pierceDamageDecay", "pierce_damage_decay"); ok {
		spec.PierceDamageDecay = clampUnit(v)
	}
	if v, ok := payloadFloat(cfg, "armorHardnessBypass", "armor_hardness_bypass"); ok {
		spec.ArmorHardnessBypass = clampUnit(v)
	}
	if v, ok := payloadFloat(cfg, "armorShredPct", "armor_shred_pct"); ok {
		spec.ArmorShredPct = clampUnit(v)
		if spec.ArmorShredPct > 0.50 {
			spec.ArmorShredPct = 0.50
		}
	}
	if v, ok := payloadFloat(cfg, "armorShredSec", "armor_shred_sec"); ok {
		spec.ArmorShredSec = clampNonNeg(v)
	}
	if v, ok := payloadFloat(cfg, "shieldDrainMult", "shield_drain_mult"); ok {
		spec.ShieldDrainMult = clampNonNeg(v)
	}
	if v, ok := payloadFloat(cfg, "dotDps", "dot_dps"); ok {
		spec.DotDps = clampNonNeg(v)
	}
	if v, ok := payloadFloat(cfg, "dotDurationSec", "dot_duration_sec"); ok {
		spec.DotDurationSec = clampNonNeg(v)
	}
	if v, ok := payloadFloat(cfg, "fieldRadius", "field_radius"); ok {
		spec.FieldRadius = clampNonNeg(v)
	}
	if v, ok := payloadFloat(cfg, "fieldDurationSec", "field_duration_sec"); ok {
		spec.FieldDurationSec = clampNonNeg(v)
	}
	if v, ok := payloadFloat(cfg, "fieldStrength", "field_strength"); ok {
		spec.FieldStrength = clampNonNeg(v)
	}
	if v, ok := payloadFloat(cfg, "proxTriggerRadius", "prox_trigger_radius"); ok {
		spec.ProxTriggerRadius = clampNonNeg(v)
	}
	if v, ok := payloadFloat(cfg, "decloakSec", "decloak_sec"); ok {
		spec.DecloakSec = clampNonNeg(v)
	}
	if v, ok := payloadInt(cfg, "salvoCount", "salvo_count"); ok && v > 0 {
		spec.SalvoCount = v
	}
	if v, ok := payloadFloat(cfg, "beamRampMaxMult", "beam_ramp_max_mult"); ok {
		spec.BeamRampMaxMult = clampNonNeg(v)
	}

	// Resolve FieldKind default by payload kind unless explicitly overridden in payloadConfig.
	fieldKindSet := false
	if len(cfg) > 0 {
		for _, k := range []string{"fieldKind", "field_kind"} {
			if raw, ok := cfg[k]; ok && raw != nil {
				switch val := raw.(type) {
				case string:
					if fk, valid := parseFieldKind(val); valid {
						spec.FieldKind = fk
						fieldKindSet = true
					}
				case float64:
					if val >= 0 && val <= float64(FieldProximityMine) {
						spec.FieldKind = uint8(math.Round(val))
						fieldKindSet = true
					}
				case int:
					if val >= 0 && val <= int(FieldProximityMine) {
						spec.FieldKind = uint8(val)
						fieldKindSet = true
					}
				}
				if fieldKindSet {
					break
				}
			}
		}
	}
	if !fieldKindSet {
		switch spec.Kind {
		case PayloadCryoField:
			spec.FieldKind = FieldCryo
		case PayloadGravitonWell:
			spec.FieldKind = FieldGraviton
		case PayloadCorrosivePool:
			spec.FieldKind = FieldPlasmaBurn
		case PayloadNaniteCloud:
			spec.FieldKind = FieldNaniteCloud
		case PayloadEmpDrain:
			if spec.DeliveryKind == DeliveryDeployableField {
				spec.FieldKind = FieldEmpStatic
			}
		}
	}

	// Preserve Cryo fallback fields if explicitly tagged as cryo_field without overriding payloadConfig values.
	if spec.Kind == PayloadCryoField {
		if spec.FieldRadius <= 0 {
			spec.FieldRadius = clampNonNeg(u.CryoRadius)
		}
		if spec.FieldDurationSec <= 0 {
			spec.FieldDurationSec = clampNonNeg(u.CryoDurationSeconds)
		}
		if spec.FieldStrength <= 0 {
			spec.FieldStrength = clampUnit(u.CryoSlowFactor)
		}
	}
	if spec.Kind == PayloadGravitonWell && spec.FieldDurationSec <= 0 && ext.GravitonVortexDuration > 0 {
		spec.FieldDurationSec = clampNonNeg(ext.GravitonVortexDuration)
	}

	// Allied-targeted support & healing weapon compilation (zero-alloc flat fields)
	targetTeamSet := false
	if raw, ok := payloadString(cfg, "targetTeam", "target_team"); ok {
		if tt, valid := parseTargetTeam(raw); valid {
			spec.TargetTeam = tt
			targetTeamSet = true
		}
	}
	healModeSet := false
	if raw, ok := payloadString(cfg, "healMode", "heal_mode"); ok {
		if hm, valid := parseHealMode(raw); valid {
			spec.HealMode = hm
			healModeSet = true
		}
	}

	// Auto-migration fallbacks for nanite support weapons and passive aura healers
	if (spec.Kind == PayloadNaniteCloud || u.ProjType == "nanite_pod") && !targetTeamSet {
		spec.TargetTeam = TargetAllied
		targetTeamSet = true
		if !healModeSet {
			switch spec.DeliveryKind {
			case DeliveryDeployableField:
				spec.HealMode = HealField
			case DeliveryRaycastBeam:
				spec.HealMode = HealBeam
			default:
				spec.HealMode = HealProjectile
			}
			healModeSet = true
		}
	}
	if !healModeSet && spec.TargetTeam == TargetAllied && u.CanFire {
		switch spec.DeliveryKind {
		case DeliveryDeployableField:
			spec.HealMode = HealField
		case DeliveryRaycastBeam:
			spec.HealMode = HealBeam
		default:
			spec.HealMode = HealProjectile
		}
		healModeSet = true
	}
	if !healModeSet && u.HealRatePerSec > 0 && !u.CanFire {
		spec.HealMode = HealAura
		healModeSet = true
	}

	if v, ok := payloadFloat(cfg, "healPerHit", "heal_per_hit"); ok {
		spec.HealPerHit = clampNonNeg(v)
	} else if spec.TargetTeam == TargetAllied || (spec.TargetTeam == TargetBoth && spec.HealMode != HealNone) {
		spec.HealPerHit = clampNonNeg(u.DamagePerShot)
	}
	if v, ok := payloadFloat(cfg, "supplyCostPerShot", "supply_cost_per_shot"); ok {
		spec.SupplyCostPerShot = clampNonNeg(v)
	}
	if b, ok := payloadBool(cfg, "passThroughEnemies", "pass_through_enemies"); ok {
		spec.PassThroughEnemies = b
	} else if spec.TargetTeam == TargetAllied {
		spec.PassThroughEnemies = true
	}
	if b, ok := payloadBool(cfg, "canHealFlagships", "can_heal_flagships"); ok {
		spec.CanHealFlagships = b
	}
	if b, ok := payloadBool(cfg, "canHealBases", "can_heal_bases"); ok {
		spec.CanHealBases = b
	}

	return spec
}

// NormalizeSPAProjType coerces a unit's projectile archetype to one of the canonical
// FlatBuffers ProjKind values or "none".
func NormalizeSPAProjType(raw string, canFire bool) string {
	if !canFire {
		return "none"
	}
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "laser", "rotary", "ion", "railgun", "torpedo", "cryo",
		"plasma", "flak", "vortex_mine", "phase_dart", "nanite_pod":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return "laser"
	}
}

// SPAUnitConfig mirrors the PostgreSQL spa_unit_configs table.
type SPAUnitConfig struct {
	UnitClass           string               `json:"unitClass"`
	DisplayName         string               `json:"displayName"`
	RoleTag             string               `json:"roleTag"`
	WeightClass         int                  `json:"weightClass"`
	UnitSizePx          float64              `json:"unitSizePx"`
	ResourceCost        int32                `json:"resourceCost"`
	IsBase              bool                 `json:"isBase"`
	UnifiedVitals       bool                 `json:"unifiedVitals"`
	IsHarvester         bool                 `json:"isHarvester"`
	IsCommandShip       bool                 `json:"isCommandShip"`
	CargoCapacity       int32                `json:"cargoCapacity"`
	HarvestRatePerSec   int32                `json:"harvestRatePerSec"`
	AIBehavior          string               `json:"aiBehavior"`
	ProjType            string               `json:"projType"`
	CanFire             bool                 `json:"canFire"`
	ShieldBase          float64              `json:"shieldBase"`
	HullBase            float64              `json:"hullBase"`
	ShieldRegenRate     float64              `json:"shieldRegenRate"`
	ShieldRegenDelaySec float64              `json:"shieldRegenDelaySec"`
	HealRatePerSec      float64              `json:"healRatePerSec"`
	MaxHealSupply       float64              `json:"maxHealSupply"`
	Speed               float64              `json:"speed"`
	TurnRate            float64              `json:"turnRate"`
	DamagePerShot       float64              `json:"damagePerShot"`
	MaxCooldown         int                  `json:"maxCooldown"`
	ProjectileSpeed     float64              `json:"projectileSpeed"`
	ProjectileRange     float64              `json:"projectileRange"`
	OptimalRange        float64              `json:"optimalRange"`
	MaxAmmo             int                  `json:"maxAmmo"`
	CryoRadius          float64              `json:"cryoRadius"`
	CryoDurationSeconds float64              `json:"cryoDurationSeconds"`
	CryoSlowFactor      float64              `json:"cryoSlowFactor"`
	RallyAuraRadius     float64              `json:"rallyAuraRadius"`
	IsEnabled           bool                 `json:"isEnabled"`
	DefaultBaseLoopSlug string               `json:"defaultBaseLoopSlug,omitempty"`
	CompatibleDoctrines []string             `json:"compatibleDoctrines"`
	ExtendedStats       SPAUnitExtendedStats `json:"extendedStats"`
	CompiledPayload     CompiledPayloadSpec  `json:"-"`
	DraftMetaStringKey
}

// SPASquadComp defines one deployable Squad Comp inside an Arena Loadout (slots 1..8).
type SPASquadComp struct {
	ID                int      `json:"id"`
	Name              string   `json:"name"`
	Formation         string   `json:"formation"`
	Doctrine          string   `json:"doctrine"`
	DoctrineTargetRef *string  `json:"doctrineTargetRef,omitempty"`
	LeaderSlot        int      `json:"leaderSlot"`
	Units             []string `json:"units"`
	PilotIDs          []int    `json:"pilotIds,omitempty"`
}

// IsValidSPASquadFormation is the single backend validation source of truth for tactical squad formations.
func IsValidSPASquadFormation(formation string) bool {
	switch formation {
	case "none", "wedge", "line", "flank", "guard", "guard_ring",
		"column", "diamond", "echelon", "echelon_left", "echelon_right",
		"phalanx", "crescent", "skirmish_spread":
		return true
	default:
		return false
	}
}

// IsValidSPASquadDoctrine is the single backend validation source of truth for the 9 map-driven squad doctrines.
func IsValidSPASquadDoctrine(doctrine string) bool {
	switch doctrine {
	case "resource_hunter", "cargo_hunter", "harvesting_loop", "flagship", "base",
		"structure_hunter", "nearest_threat", "harvester_escort", "healing_loop":
		return true
	default:
		return false
	}
}

// NormalizeSPASquadDoctrine converts legacy doctrine strings into one of the 8 map-driven doctrines
// and sanitizes doctrineTargetRef for that doctrine's contract.
func NormalizeSPASquadDoctrine(doctrine string, targetRef *string) (string, *string) {
	strPtr := func(s string) *string {
		v := s
		return &v
	}
	cleanRef := ""
	if targetRef != nil {
		cleanRef = strings.TrimSpace(*targetRef)
	}

	switch strings.TrimSpace(doctrine) {
	case "resource_hunter", "structure_hunter", "harvester_escort":
		if cleanRef == "" {
			return strings.TrimSpace(doctrine), nil
		}
		return strings.TrimSpace(doctrine), strPtr(cleanRef)
	case "cargo_hunter", "harvesting_loop", "nearest_threat":
		return strings.TrimSpace(doctrine), nil
	case "flagship", "base":
		doc := strings.TrimSpace(doctrine)
		if cleanRef == "ally" || cleanRef == "enemy" {
			return doc, strPtr(cleanRef)
		}
		return doc, strPtr("enemy")
	case "healing_loop":
		if len(cleanRef) == 1 && cleanRef[0] >= '1' && cleanRef[0] <= '8' {
			return "healing_loop", strPtr(cleanRef)
		}
		return "healing_loop", nil
	// Legacy doctrine migrations
	case "raid_harvesters", "harvester_hunter":
		return "cargo_hunter", nil
	case "harvester_gather_return":
		return "harvesting_loop", nil
	case "escort_harvesters", "escort_interceptor":
		return "harvester_escort", nil
	case "defend_flagship":
		return "flagship", strPtr("ally")
	case "assault_base":
		return "flagship", strPtr("enemy")
	case "aegis_repair":
		return "healing_loop", nil
	default:
		return "nearest_threat", nil
	}
}

// DefaultSPACompatibleDoctrines returns the initial data-driven doctrine compatibility list for a unit blueprint.
func DefaultSPACompatibleDoctrines(isBase, isHarvester bool, healRatePerSec float64) []string {
	if isBase {
		return []string{}
	}
	if isHarvester {
		return []string{"harvesting_loop"}
	}
	if healRatePerSec > 0 {
		return []string{"healing_loop", "flagship", "base", "harvester_escort"}
	}
	return []string{"resource_hunter", "cargo_hunter", "flagship", "base", "structure_hunter", "nearest_threat", "harvester_escort"}
}

// NormalizeSPACompatibleDoctrines deduplicates and validates a unit's compatible doctrines.
// A nil slice receives DefaultSPACompatibleDoctrines; an explicit empty slice is preserved for Admin overrides.
func NormalizeSPACompatibleDoctrines(raw []string, isBase, isHarvester bool, healRatePerSec float64) []string {
	if isBase {
		return []string{}
	}
	if raw == nil {
		return DefaultSPACompatibleDoctrines(isBase, isHarvester, healRatePerSec)
	}
	out := make([]string, 0, len(raw))
	seen := make(map[string]bool, len(raw))
	for _, d := range raw {
		d = strings.TrimSpace(d)
		if IsValidSPASquadDoctrine(d) && !seen[d] {
			seen[d] = true
			out = append(out, d)
		}
	}
	return out
}

// IsUnitCompatibleWithDoctrine reports whether a unit blueprint is compatible with a given squad doctrine.
func IsUnitCompatibleWithDoctrine(u SPAUnitConfig, doctrine string) bool {
	if u.IsBase || !IsValidSPASquadDoctrine(doctrine) {
		return false
	}
	list := u.CompatibleDoctrines
	if list == nil {
		list = DefaultSPACompatibleDoctrines(u.IsBase, u.IsHarvester, u.HealRatePerSec)
	}
	for _, d := range list {
		if d == doctrine {
			return true
		}
	}
	return false
}

// SPABattalionComp defines one deployable Battalion Comp inside an Arena Loadout (slots 1..2).
type SPABattalionComp struct {
	ID          int      `json:"id"`
	Name        string   `json:"name"`
	Stance      string   `json:"stance"`      // "vanguard", "siege", "defensive"
	CommandUnit string   `json:"commandUnit"` // e.g. "battalion_command_ship"
	Units       []string `json:"units"`
}

// SPAPlayerLoadout mirrors a player's saved Arena Garage slot in spa_player_loadouts.
type SPAPlayerLoadout struct {
	LoadoutID       int                `json:"loadoutId"`
	PlayerID        int                `json:"playerId"`
	SlotIndex       int                `json:"slotIndex"`
	Name            string             `json:"name"`
	FlagshipPilotID int                `json:"flagshipPilotId,omitempty"`
	IndividualUnits []string           `json:"individualUnits"`
	Squads          []SPASquadComp     `json:"squads"`
	Battalions      []SPABattalionComp `json:"battalions"`
	UpdatedAt       time.Time          `json:"updatedAt"`
}

// SPAAIPreset mirrors a curated AI / starter Arena Loadout in spa_ai_presets.
type SPAAIPreset struct {
	PresetKey        string             `json:"presetKey"`
	DisplayName      string             `json:"displayName"`
	Description      string             `json:"description"`
	IsStarterDefault bool               `json:"isStarterDefault"`
	IndividualUnits  []string           `json:"individualUnits"`
	Squads           []SPASquadComp     `json:"squads"`
	Battalions       []SPABattalionComp `json:"battalions"`
	IsEnabled        bool               `json:"isEnabled"`
}

