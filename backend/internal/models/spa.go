package models

import (
	"strings"
	"time"
)

// SPATuningConfig stores secondary simulation, economy, aura, cryo, and AI scaling constants
// persisted in spa_rulesets.tuning JSONB so all gameplay balance is database-driven.
type SPATuningConfig struct {
	NonSpecialtyHarvestMult   float64 `json:"nonSpecialtyHarvestMult"`
	CargoPickupRadius         float64 `json:"cargoPickupRadius"`
	CargoSeekRange            float64 `json:"cargoSeekRange"`
	HarvesterRetreatShieldPct float64 `json:"harvesterRetreatShieldPct"`
	RallyAuraRegenPerSec      float64 `json:"rallyAuraRegenPerSec"`
	BaseRallyRegenPerSec      float64 `json:"baseRallyRegenPerSec"`
	RepairSupplyMax           float64 `json:"repairSupplyMax"`
	CryoDamageMult            float64 `json:"cryoDamageMult"`
	CryoBaseDamageMult        float64 `json:"cryoBaseDamageMult"`
	CryoMinSpeedFloor         float64 `json:"cryoMinSpeedFloor"`
	SquadLeashRadius          float64 `json:"squadLeashRadius"`
	CornerBaseMargin          float64 `json:"cornerBaseMargin"`
	OpeningWindowSec          int     `json:"openingWindowSec"`
	CapitalClinchHoldPct      float64 `json:"capitalClinchHoldPct"`
	RecruitIntervalMult       float64 `json:"recruitIntervalMult"`
	TacticianIntervalMult     float64 `json:"tacticianIntervalMult"`
	CorsairIntervalMult       float64 `json:"corsairIntervalMult"`
	BroadcastHz               int     `json:"broadcastHz"`
}

func DefaultSPATuningConfig() SPATuningConfig {
	return SPATuningConfig{
		NonSpecialtyHarvestMult:   0,
		CargoPickupRadius:         52.0,
		CargoSeekRange:            950.0,
		HarvesterRetreatShieldPct: 0,
		RallyAuraRegenPerSec:      15.0,
		BaseRallyRegenPerSec:      27.0,
		RepairSupplyMax:           600.0,
		CryoDamageMult:            1.5,
		CryoBaseDamageMult:        0.35,
		CryoMinSpeedFloor:         0.25,
		SquadLeashRadius:          210.0,
		CornerBaseMargin:          175.0,
		OpeningWindowSec:          45,
		CapitalClinchHoldPct:      0.85,
		RecruitIntervalMult:       1.35,
		TacticianIntervalMult:     1.0,
		CorsairIntervalMult:       0.72,
		BroadcastHz:               30,
	}
}

func NormalizeSPATuningConfig(t SPATuningConfig) SPATuningConfig {
	def := DefaultSPATuningConfig()
	// Global harvester rules: strict specialty-only harvesting and full-cargo commitment before detaching.
	t.NonSpecialtyHarvestMult = 0
	t.HarvesterRetreatShieldPct = 0
	if t.CargoPickupRadius <= 0 {
		t.CargoPickupRadius = def.CargoPickupRadius
	}
	if t.CargoSeekRange <= 0 {
		t.CargoSeekRange = def.CargoSeekRange
	}
	if t.RallyAuraRegenPerSec < 0 {
		t.RallyAuraRegenPerSec = 0
	}
	if t.BaseRallyRegenPerSec < 0 {
		t.BaseRallyRegenPerSec = 0
	}
	if t.RepairSupplyMax <= 0 {
		t.RepairSupplyMax = def.RepairSupplyMax
	}
	if t.CryoDamageMult <= 0 {
		t.CryoDamageMult = def.CryoDamageMult
	}
	if t.CryoBaseDamageMult < 0 {
		t.CryoBaseDamageMult = 0
	} else if t.CryoBaseDamageMult > 2.0 {
		t.CryoBaseDamageMult = 2.0
	}
	if t.CryoMinSpeedFloor <= 0 {
		t.CryoMinSpeedFloor = def.CryoMinSpeedFloor
	} else if t.CryoMinSpeedFloor > 0.95 {
		t.CryoMinSpeedFloor = 0.95
	}
	if t.SquadLeashRadius <= 0 {
		t.SquadLeashRadius = def.SquadLeashRadius
	}
	if t.CornerBaseMargin < 80 {
		t.CornerBaseMargin = def.CornerBaseMargin
	} else if t.CornerBaseMargin > 420 {
		t.CornerBaseMargin = 420
	}
	if t.OpeningWindowSec < 0 {
		t.OpeningWindowSec = 0
	} else if t.OpeningWindowSec > 300 {
		t.OpeningWindowSec = 300
	}
	if t.CapitalClinchHoldPct <= 0 {
		t.CapitalClinchHoldPct = def.CapitalClinchHoldPct
	} else if t.CapitalClinchHoldPct > 1.0 {
		t.CapitalClinchHoldPct = 1.0
	}
	if t.RecruitIntervalMult <= 0 {
		t.RecruitIntervalMult = def.RecruitIntervalMult
	}
	if t.TacticianIntervalMult <= 0 {
		t.TacticianIntervalMult = def.TacticianIntervalMult
	}
	if t.CorsairIntervalMult <= 0 {
		t.CorsairIntervalMult = def.CorsairIntervalMult
	}
	if t.BroadcastHz <= 0 {
		t.BroadcastHz = def.BroadcastHz
	} else if t.BroadcastHz < 10 {
		t.BroadcastHz = 10
	} else if t.BroadcastHz > 30 {
		t.BroadcastHz = 30
	}
	return t
}

// NormalizeSPABgmTrack trims and validates a stored or host-selected BGM track key.
func NormalizeSPABgmTrack(raw, fallback string) string {
	s := strings.TrimSpace(raw)
	if s == "" || len(s) > 256 || strings.ContainsAny(s, "\r\n\x00") {
		return fallback
	}
	return s
}

// SPARuleset mirrors the PostgreSQL spa_rulesets table for Space Pirate's Arena.
type SPARuleset struct {
	RulesetID               int       `json:"rulesetId"`
	Name                    string    `json:"name"`
	ArenaWidth              float64   `json:"arenaWidth"`
	ArenaHeight             float64   `json:"arenaHeight"`
	TargetClusterCount      int       `json:"targetClusterCount"`
	StartingResource        int32     `json:"startingResource"`
	MaxResourceMeter        int32     `json:"maxResourceMeter"`
	MaxActiveUnitsPerSeat   int       `json:"maxActiveUnitsPerSeat"`
	CargoDropTTLSec         float64   `json:"cargoDropTtlSec"`
	BaseOffloadRadius       float64   `json:"baseOffloadRadius"`
	SquadCostMultiplier     float64   `json:"squadCostMultiplier"`
	BattalionCostMultiplier float64   `json:"battalionCostMultiplier"`
	DeployCooldownTicks     int       `json:"deployCooldownTicks"`
	CountdownSec            int       `json:"countdownSec"`
	BaseShieldRegenPerSec   float64   `json:"baseShieldRegenPerSec"`
	BaseRegenDelaySec       float64   `json:"baseRegenDelaySec"`
	IsActive                bool      `json:"isActive"`
	UpdatedAt               time.Time `json:"updatedAt"`

	// Beta Game Conditions & Dollar Capital Levers
	EnableCapitalVictory         bool    `json:"enableCapitalVictory"`
	EnableBaseDestructionVictory bool    `json:"enableBaseDestructionVictory"`
	EnableBankruptcyElimination  bool    `json:"enableBankruptcyElimination"`
	MatchTimeLimitSec            int     `json:"matchTimeLimitSec"`
	TiebreakerMode               string  `json:"tiebreakerMode"` // "highest_capital", "highest_base_hp", "sudden_death"
	PassiveCapitalPerSec         int32   `json:"passiveCapitalPerSec"`
	CargoDropPct                 float64 `json:"cargoDropPct"`
	FullCargoOffloadBonusPct     float64 `json:"fullCargoOffloadBonusPct"`
	MinPlayersToStart            int     `json:"minPlayersToStart"`
	BaseSafeZoneRadius           float64 `json:"baseSafeZoneRadius"`
	BasePointDefenseEnabled      bool    `json:"basePointDefenseEnabled"`

	// Rematch Lifecycle, Default Map & Simulation Tuning (Migration 017)
	AllowInstantRematch   bool            `json:"allowInstantRematch"`
	RematchCountdownSec   int             `json:"rematchCountdownSec"`
	RematchMapMode        string          `json:"rematchMapMode"` // "same", "random_arena", "rotate_arena"
	ReloadConfigOnRematch bool            `json:"reloadConfigOnRematch"`
	DefaultArenaMapID     int             `json:"defaultArenaMapId"`
	BGMTrack              string          `json:"bgmTrack"`     // Default Arena match BGM ("pit", "boss", "none", or "bundled:<file>.mp3")
	MenuBGMTrack          string          `json:"menuBgmTrack"` // Global menu BGM ("none", "pit", "boss", or "bundled:<file>.mp3")
	Tuning                SPATuningConfig `json:"tuning"`
}

// SPAResource mirrors the PostgreSQL spa_resources table.
type SPAResource struct {
	ResourceKey        string   `json:"resourceKey"`
	EnumCode           int16    `json:"enumCode"`
	DisplayName        string   `json:"displayName"`
	Tier               string   `json:"tier"`
	TierRank           int      `json:"tierRank"`           // 1 (Metal) .. 5 (Graviton Core)
	DollarValuePerUnit int32    `json:"dollarValuePerUnit"` // Authoritative $ payout per harvested unit
	AllowedObjectTypes []string `json:"allowedObjectTypes"` // Celestial archetypes allowed to yield this resource
	HarvesterUnitClass string   `json:"harvesterUnitClass"`
	YieldPerSec        int32    `json:"yieldPerSec"`
	MaxCargoValue      int32    `json:"maxCargoValue"` // Deprecated: harvester SPAUnitConfig.CargoCapacity is authoritative
	SpawnWeight        int      `json:"spawnWeight"`
	ColorHex           string   `json:"colorHex"`
}

const (
	MinSPAUnitSizePx = 16.0
	MaxSPAUnitSizePx = 320.0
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
	ArmorMitigation                float64                `json:"armorMitigation"`
	ArmorHardnessRating            float64                `json:"armorHardnessRating"`
	AblativePlatingDurability      float64                `json:"ablativePlatingDurability"`
	QuadrantShieldingEnabled       bool                   `json:"quadrantShieldingEnabled"`
	QuadrantShieldPoolsEnabled     bool                   `json:"quadrantShieldPoolsEnabled"`
	QuadrantHullPoolsEnabled       bool                   `json:"quadrantHullPoolsEnabled"`
	DirectionalShieldArc           float64                `json:"directionalShieldArc"`
	AsymmetricVulnerabilityEnabled bool                   `json:"asymmetricVulnerabilityEnabled"`
	RearHullBoostScalingEnabled    bool                   `json:"rearHullBoostScalingEnabled"`
	SubsystemVulnerabilityMask     map[string]interface{} `json:"subsystemVulnerabilityMask"`

	// Flight & Propulsion Physics
	StrafingSpeed                float64 `json:"strafingSpeed"`
	AngularVelocity              float64 `json:"angularVelocity"`
	LateralThrustPower           float64 `json:"lateralThrustPower"`
	ReverseThrustPower           float64 `json:"reverseThrustPower"`
	DriftCoefficient             float64 `json:"driftCoefficient"`
	AccelerationCurve            float64 `json:"accelerationCurve"`
	BrakingThrustPower           float64 `json:"brakingThrustPower"`
	InertialDamping              float64 `json:"inertialDamping"`
	AftQuadrantPropulsionPenalty bool    `json:"aftQuadrantPropulsionPenalty"`

	// Weapons, Ballistics, Thermal & Power
	MaxRange                     float64                `json:"maxRange"`
	EngagementRangeCap           float64                `json:"engagementRangeCap"`
	InitialOrdnanceCapacity      int                    `json:"initialOrdnanceCapacity"`
	TurretTraverseSpeed          float64                `json:"turretTraverseSpeed"`
	WeaponDispersionBloom        float64                `json:"weaponDispersionBloom"`
	ProjectileTrackingCapability float64                `json:"projectileTrackingCapability"`
	ShieldPenetrationFactor      float64                `json:"shieldPenetrationFactor"`
	FrontQuadrantWeaponInterlock bool                   `json:"frontQuadrantWeaponInterlock"`
	SustainedFireLimitSeconds    float64                `json:"sustainedFireLimitSeconds"`
	BarrelCoolingDurationSeconds float64                `json:"barrelCoolingDurationSeconds"`
	BurstSalvoCooldown           float64                `json:"burstSalvoCooldown"`
	BeamRaycastDuration          float64                `json:"beamRaycastDuration"`
	MaxThermalCapacity           float64                `json:"maxThermalCapacity"`
	ThermalDissipationRate       float64                `json:"thermalDissipationRate"`
	PowerGridAllocationWeight    float64                `json:"powerGridAllocationWeight"`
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
		SubsystemVulnerabilityMask:    map[string]interface{}{},
		StrafingSpeed:                 1.0,
		AngularVelocity:               30.0,
		LateralThrustPower:            1.0,
		ReverseThrustPower:            1.0,
		AccelerationCurve:             1.0,
		BrakingThrustPower:            2.0,
		InertialDamping:               1.0,
		MaxRange:                      600.0,
		EngagementRangeCap:            600.0,
		InitialOrdnanceCapacity:       -1,
		TurretTraverseSpeed:           15.0,
		MaxThermalCapacity:            100.0,
		ThermalDissipationRate:        10.0,
		PowerGridAllocationWeight:     1.0,
		WeaponPayloadType:             "kinetic_laser",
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
	s.SubsystemVulnerabilityMask = cloneJSONMap(s.SubsystemVulnerabilityMask)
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
	if s.WeaponPayloadType == "" {
		s.WeaponPayloadType = "kinetic_laser"
	}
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
	ExtendedStats       SPAUnitExtendedStats `json:"extendedStats"`
}

// SPASquadComp defines one deployable Squad Comp inside an Arena Loadout (slots 1..8).
type SPASquadComp struct {
	ID         int      `json:"id"`
	Name       string   `json:"name"`
	Formation  string   `json:"formation"`
	Doctrine   string   `json:"doctrine"`
	LeaderSlot int      `json:"leaderSlot"`
	Units      []string `json:"units"`
}

// IsValidSPASquadFormation is the single backend validation source of truth for tactical squad formations.
func IsValidSPASquadFormation(formation string) bool {
	switch formation {
	case "wedge", "line", "flank", "guard",
		"column", "diamond", "echelon_left", "echelon_right", "phalanx", "crescent":
		return true
	default:
		return false
	}
}

// IsValidSPASquadDoctrine is the single backend validation source of truth for deployable squad doctrines.
func IsValidSPASquadDoctrine(doctrine string) bool {
	switch doctrine {
	case "skirmish_seek", "raid_harvesters", "escort_harvesters", "assault_base",
		"harvester_gather_return", "aegis_repair", "defend_flagship",
		"escort_interceptor", "harvester_hunter", "standoff_sniper",
		"cryo_support", "heavy_bounty_striker", "battalion_anchor", "nearest_threat":
		return true
	default:
		return false
	}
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

// SPAConfigSnapshot is an immutable config snapshot frozen onto each live Arena room at creation time.
type SPAConfigSnapshot struct {
	Ruleset   SPARuleset               `json:"ruleset"`
	Units     map[string]SPAUnitConfig `json:"units"`
	Resources map[string]SPAResource   `json:"resources"`
	AIPresets []SPAAIPreset            `json:"aiPresets"`
}

// SaveSPALoadoutRequest is the JSON payload for POST /api/arena/sp/loadouts/save.
type SaveSPALoadoutRequest struct {
	PlayerID        int                `json:"playerId"`
	SlotIndex       int                `json:"slotIndex"`
	Name            string             `json:"name"`
	IndividualUnits []string           `json:"individualUnits"`
	Squads          []SPASquadComp     `json:"squads"`
	Battalions      []SPABattalionComp `json:"battalions"`
}

// SPARoomSummary describes a joinable Arena room for the PvP room browser.
type SPARoomSummary struct {
	RoomID       string `json:"roomId"`
	MatchMode    string `json:"matchMode"`
	Phase        string `json:"phase"`
	MapID        int    `json:"mapId"`
	HumanCount   int    `json:"humanCount"`
	AICount      int    `json:"aiCount"`
	OpenSlots    int    `json:"openSlots"`
	HostUsername string `json:"hostUsername"`
}
