package models

import (
	"encoding/json"
	"math"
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
	MinRenderDelayMs          int     `json:"minRenderDelayMs"`
	MaxRenderDelayMs          int     `json:"maxRenderDelayMs"`
	HealingRebindRange        float64 `json:"healingRebindRange"`
	MultiplayerReadyTimerSec  int     `json:"multiplayerReadyTimerSec"`
	BaseRaidDamagePerDrop     float64 `json:"baseRaidDamagePerDrop"`
	BaseRaidCargoValue        int32   `json:"baseRaidCargoValue"`
	CargoBoxColorHex          string  `json:"cargoBoxColorHex"`
	DronePilotSlug            string  `json:"dronePilotSlug,omitempty"`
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
		MinRenderDelayMs:          65,
		MaxRenderDelayMs:          200,
		HealingRebindRange:        650.0,
		MultiplayerReadyTimerSec:  45,
		BaseRaidDamagePerDrop:     1500.0,
		BaseRaidCargoValue:        250,
		CargoBoxColorHex:          "#22c55e",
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
	if t.MinRenderDelayMs <= 0 {
		t.MinRenderDelayMs = def.MinRenderDelayMs
	} else if t.MinRenderDelayMs < 30 {
		t.MinRenderDelayMs = 30
	} else if t.MinRenderDelayMs > 250 {
		t.MinRenderDelayMs = 250
	}
	if t.MaxRenderDelayMs <= 0 {
		t.MaxRenderDelayMs = def.MaxRenderDelayMs
	} else if t.MaxRenderDelayMs < 65 {
		t.MaxRenderDelayMs = 65
	} else if t.MaxRenderDelayMs > 400 {
		t.MaxRenderDelayMs = 400
	}
	if t.MaxRenderDelayMs < t.MinRenderDelayMs {
		t.MaxRenderDelayMs = t.MinRenderDelayMs
	}
	if t.HealingRebindRange <= 0 {
		t.HealingRebindRange = def.HealingRebindRange
	} else if t.HealingRebindRange < 100 {
		t.HealingRebindRange = 100
	} else if t.HealingRebindRange > 3000 {
		t.HealingRebindRange = 3000
	}
	if t.MultiplayerReadyTimerSec <= 0 {
		t.MultiplayerReadyTimerSec = def.MultiplayerReadyTimerSec
	} else if t.MultiplayerReadyTimerSec < 5 {
		t.MultiplayerReadyTimerSec = 5
	} else if t.MultiplayerReadyTimerSec > 300 {
		t.MultiplayerReadyTimerSec = 300
	}
	if t.BaseRaidDamagePerDrop <= 0 {
		t.BaseRaidDamagePerDrop = def.BaseRaidDamagePerDrop
	} else if t.BaseRaidDamagePerDrop < 100 {
		t.BaseRaidDamagePerDrop = 100
	} else if t.BaseRaidDamagePerDrop > 50000 {
		t.BaseRaidDamagePerDrop = 50000
	}
	if t.BaseRaidCargoValue <= 0 {
		t.BaseRaidCargoValue = def.BaseRaidCargoValue
	} else if t.BaseRaidCargoValue < 10 {
		t.BaseRaidCargoValue = 10
	} else if t.BaseRaidCargoValue > 50000 {
		t.BaseRaidCargoValue = 50000
	}
	t.CargoBoxColorHex = NormalizeHexColor(t.CargoBoxColorHex, def.CargoBoxColorHex)
	t.DronePilotSlug = strings.TrimSpace(t.DronePilotSlug)
	return t
}

// NormalizeHexColor validates a #RRGGBB hex string, returning fallback when invalid.
func NormalizeHexColor(raw, fallback string) string {
	s := strings.TrimSpace(raw)
	if len(s) != 7 || s[0] != '#' {
		return fallback
	}
	for i := 1; i < 7; i++ {
		c := s[i]
		isHex := (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')
		if !isHex {
			return fallback
		}
	}
	return strings.ToLower(s)
}

// NormalizeSPABgmTrack trims and validates a stored or host-selected BGM track key/URL.
func NormalizeSPABgmTrack(raw, fallback string) string {
	s := strings.TrimSpace(raw)
	if s == "" || len(s) > 512 || strings.ContainsAny(s, "\r\n\x00") {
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

	// Legacy / Fallback Fields: owned per-mode in spa_game_modes (Migration 024).
	// Retained on spa_rulesets for non-destructive schema, campaign overrides, and minimal unit tests.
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
	BGMTrack              string             `json:"bgmTrack"`     // Default Arena match BGM ("none" or MinIO/server URL)
	MenuBGMTrack          string             `json:"menuBgmTrack"` // Global menu BGM ("none" or MinIO/server URL)
	Tuning                SPATuningConfig    `json:"tuning"`
	DevTuning             SPADevTuningConfig `json:"-"`
}

// SPAResource mirrors the PostgreSQL spa_resources table.
type SPAResource struct {
	ResourceKey        string   `json:"resourceKey"`
	EnumCode           int16    `json:"enumCode"`
	DisplayName        string   `json:"displayName"`
	Tier               string   `json:"tier"`
	TierRank           int      `json:"tierRank"`           // 1..99 (display / progression hierarchy)
	DollarValuePerUnit int32    `json:"dollarValuePerUnit"` // Authoritative $ payout per harvested unit
	AllowedObjectTypes []string `json:"allowedObjectTypes"` // Celestial archetypes allowed to yield this resource
	HarvesterUnitClass string   `json:"harvesterUnitClass"`
	YieldPerSec        int32    `json:"yieldPerSec"`
	MaxCargoValue      int32    `json:"maxCargoValue"` // Deprecated: harvester SPAUnitConfig.CargoCapacity is authoritative
	SpawnWeight        int      `json:"spawnWeight"`
	ColorHex           string   `json:"colorHex"`
	ImageAssetKey      string   `json:"imageAssetKey"` // Optional MinIO image path (/assets/narrative/...)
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

// SPAModeUnitSlot specifies a single unit class and optional pilot for mode duel/enemy/preconfigured slots.
type SPAModeUnitSlot struct {
	UnitClass string `json:"unitClass"`
	PilotID   int    `json:"pilotId,omitempty"`
}

// SPAConfigSnapshot is an immutable config snapshot frozen onto each live Arena room at creation time.
// SPAGameModeRules stores explicit, data-driven per-mode simulation, economy, spawning, team, and combat rules.
type SPAGameModeRules struct {
	SpawnBase                bool    `json:"spawnBase"`
	SpawnFlagship            bool    `json:"spawnFlagship"`
	ResourceHolder           string  `json:"resourceHolder"`          // "base" | "flagship"
	HarvesterDeliveryTarget  string  `json:"harvesterDeliveryTarget"` // "base" | "flagship"
	BaseHealthIsResource     bool    `json:"baseHealthIsResource"`
	FlagshipLossLocksDeploy  bool    `json:"flagshipLossLocksDeploy"`
	FlagshipLossDefersToBase bool    `json:"flagshipLossDefersToBase"`
	KeepDerelictBaseOnElim   bool    `json:"keepDerelictBaseOnElim"`
	BasePointDefenseEnabled  bool    `json:"basePointDefenseEnabled"`
	BaseSafeZoneRadius       float64 `json:"baseSafeZoneRadius"`
	BaseRaidDamagePerDrop    float64 `json:"baseRaidDamagePerDrop"`
	BaseRaidCargoValue       int32   `json:"baseRaidCargoValue"`
	CargoBoxColorHex         string  `json:"cargoBoxColorHex"`
	StartingResource         int32   `json:"startingResource"`
	MaxResourceMeter         int32   `json:"maxResourceMeter"`
	PassiveCapitalPerSec     int32   `json:"passiveCapitalPerSec"`
	MaxActiveUnitsPerSeat    int     `json:"maxActiveUnitsPerSeat"`
	MatchTimeLimitSec        int     `json:"matchTimeLimitSec"` // 0 = unlimited
	TiebreakerMode           string  `json:"tiebreakerMode"`    // "highest_capital" | "highest_base_hp" | "highest_kills" | "sudden_death"

	// Spawning, Placement & Seat Bounds (Migration 059)
	FlagshipSpawnMode        string  `json:"flagshipSpawnMode"`        // "symmetric_random" | "random_safe" | "random_perimeter" | "near_base" | "map_anchor"
	BaseSpawnMode            string  `json:"baseSpawnMode"`            // "map_anchor" | "corners"
	MinSpawnSeparationPx     float64 `json:"minSpawnSeparationPx"`     // Min spacing between opposing spawns
	SpawnEdgeMarginPx        float64 `json:"spawnEdgeMarginPx"`        // Safe clearance from arena edges
	SpawnObstacleClearancePx float64 `json:"spawnObstacleClearancePx"` // Safe clearance from solid/hazard env objects
	SeatAvailabilityMode     string  `json:"seatAvailabilityMode"`     // "map_anchors" | "mode_seat_cap" (forced to "map_anchors" when SpawnBase is true)
	DeployOrigin             string  `json:"deployOrigin"`             // "flagship_or_base" | "base_only" | "flagship_only"
	FlagshipRespawnSec       int     `json:"flagshipRespawnSec"`       // 0 = no respawn; >0 = seconds until Flagship respawns

	// Teams & Co-op Rules (Migration 059)
	AllowTeams               bool   `json:"allowTeams"`               // Allows team & co-op matches (1v1, 1v2, 2v2, 1v3, FFA)
	TeamFormat               string `json:"teamFormat"`               // "any" | "ffa_only" | "teams_only" | "coop_vs_ai"
	SharedTeamCapitalVictory bool   `json:"sharedTeamCapitalVictory"` // Combined team capital counts toward MaxResourceMeter victory
	SharedAlliedHealing      bool   `json:"sharedAlliedHealing"`      // Repair ships & rally auras heal/support allied teammates
	FriendlyFireEnabled      bool   `json:"friendlyFireEnabled"`      // False = teammates never damage/cryo-slow each other

	// Starting Force & Unit Roster Rules (Migration 059)
	StartingEscortUnits []string `json:"startingEscortUnits"` // Free ships spawned alongside each commander on round start
	EnableHarvesters    bool     `json:"enableHarvesters"`    // True by default; false disables harvester deployment
	AllowedUnitClasses  []string `json:"allowedUnitClasses"`  // Empty = all enabled units allowed
	BannedUnitClasses   []string `json:"bannedUnitClasses"`   // Unit classes banned in this mode

	// Combat, Economy & Pace Multipliers (Migration 059)
	UnitCostMult         float64 `json:"unitCostMult"`         // 0.25..4.0 (default 1.0)
	HarvestYieldMult     float64 `json:"harvestYieldMult"`     // 0.25..5.0 (default 1.0)
	DeployCooldownMult   float64 `json:"deployCooldownMult"`   // 0.0..4.0 (default 1.0)
	DamageMult           float64 `json:"damageMult"`           // 0.25..4.0 (default 1.0)
	SpeedMult            float64 `json:"speedMult"`            // 0.4..2.5 (default 1.0)
	FlagshipHpMult       float64 `json:"flagshipHpMult"`       // 0.25..5.0 (default 1.0)
	BaseHpMult           float64 `json:"baseHpMult"`           // 0.25..5.0 (default 1.0)
	CargoDropPctOverride float64 `json:"cargoDropPctOverride"` // -1 = inherit ruleset, 0..1 = mode override

	// Match Format, Loadout Source & Duel Slots
	MatchFormat              string            `json:"matchFormat"`              // "standard" | "solo_duel" | "squad_duel" | "full_fleet_elimination"
	PlayerLoadoutMode        string            `json:"playerLoadoutMode"`        // "barracks_fleet" | "lobby_duel_picker" | "mode_preconfigured"
	DuelMaxSquadSize         int               `json:"duelMaxSquadSize"`         // 1..5
	AllowPlayerPilots        bool              `json:"allowPlayerPilots"`        // true = players can slot owned pilots in lobby duel picker
	PveEnemySlots            []SPAModeUnitSlot `json:"pveEnemySlots"`            // Admin-configured PvE AI unit(s) + pilot(s)
	PreconfiguredPlayerSlots []SPAModeUnitSlot `json:"preconfiguredPlayerSlots"` // Admin-configured player unit(s) + pilot(s) when mode_preconfigured

	// Full-Fleet Start, Deploy Caps & Free Cost
	DeployFullFleetOnStart        bool `json:"deployFullFleetOnStart"`        // Spawn all populated loadout squads at round start
	FullFleetRespectUnitCap       bool `json:"fullFleetRespectUnitCap"`       // false = spawn all squads; true = cap at maxActiveUnitsPerSeat
	DisableMidMatchDeploy         bool `json:"disableMidMatchDeploy"`         // Lock radial/hotkey deploys after round start
	FreeDeployEnabled             bool `json:"freeDeployEnabled"`             // true = $0 resource cost per deploy
	MaxTotalUnitsDeployedPerSeat  int  `json:"maxTotalUnitsDeployedPerSeat"`  // 0 = unlimited; 1..200 total ships across match
	MaxTotalSquadsDeployedPerSeat int  `json:"maxTotalSquadsDeployedPerSeat"` // 0 = unlimited; 1..100 total squad drops across match

	// Free Unit Respawns & Stock Lives
	FreeUnitRespawnSec     int    `json:"freeUnitRespawnSec"`     // 0 = off; 1..120s
	FreeRespawnMaxLives    int    `json:"freeRespawnMaxLives"`    // 0 = endless; 1..99 stock lives per seat
	FreeRespawnGranularity string `json:"freeRespawnGranularity"` // "individual" | "whole_squad"
	RespawnPreservesPilots bool   `json:"respawnPreservesPilots"` // Re-hydrate same pilot on respawn
}

// SPAGameModeWinConditions configures which victory/elimination triggers are active for a mode.
type SPAGameModeWinConditions struct {
	EnableBaseDestructionVictory     bool `json:"enableBaseDestructionVictory"`
	EnableFlagshipEliminationVictory bool `json:"enableFlagshipEliminationVictory"`
	EnableCapitalVictory             bool `json:"enableCapitalVictory"`
	EnableBankruptcyElimination      bool `json:"enableBankruptcyElimination"`
	KillScoreVictoryTarget           int  `json:"killScoreVictoryTarget"` // 0 = off; >0 = first seat/team to N kills wins
}

// SPAGameMode mirrors a row in public.spa_game_modes.
type SPAGameMode struct {
	ModeKey             string                   `json:"modeKey"`
	DisplayName         string                   `json:"displayName"`
	Description         string                   `json:"description"`
	AccentColor         string                   `json:"accentColor"`
	IsBuiltin           bool                     `json:"isBuiltin"`
	IsEnabled           bool                     `json:"isEnabled"`
	DisplayOrder        int                      `json:"displayOrder"`
	RequiresBaseAnchors bool                     `json:"requiresBaseAnchors"`
	CompatibleMapIDs    []int                    `json:"compatibleMapIds"`
	MinSeats            int                      `json:"minSeats"`
	MaxSeats            int                      `json:"maxSeats"`
	Rules               SPAGameModeRules         `json:"rules"`
	WinConditions       SPAGameModeWinConditions `json:"winConditions"`
	ShowcaseScene       string                   `json:"showcaseScene"` // "battle" | "logistics" | "siege"
	ShowcaseUnits       []string                 `json:"showcaseUnits"`
	UpdatedAt           time.Time                `json:"updatedAt,omitempty"`
}

func DefaultSPAGameModes() []SPAGameMode {
	return []SPAGameMode{
		{
			ModeKey:             "base_defense",
			DisplayName:         "Base Defense",
			Description:         "Command Base (health = held resource) paired with a mobile Flagship. Harvesters deliver to Base; losing your Flagship locks deploys and rallies survivors to defend against raiding.",
			AccentColor:         "#00e5ff",
			IsBuiltin:           true,
			IsEnabled:           true,
			DisplayOrder:        10,
			RequiresBaseAnchors: true,
			CompatibleMapIDs:    []int{},
			MinSeats:            2,
			MaxSeats:            4,
			Rules: SPAGameModeRules{
				SpawnBase:                true,
				SpawnFlagship:            true,
				ResourceHolder:           "base",
				HarvesterDeliveryTarget:  "base",
				BaseHealthIsResource:     true,
				FlagshipLossLocksDeploy:  true,
				FlagshipLossDefersToBase: true,
				KeepDerelictBaseOnElim:   true,
				BasePointDefenseEnabled:  true,
				BaseSafeZoneRadius:       0,
				BaseRaidDamagePerDrop:    1500,
				BaseRaidCargoValue:       250,
				CargoBoxColorHex:         "#22c55e",
				StartingResource:         1000,
				MaxResourceMeter:         5000,
				PassiveCapitalPerSec:     0,
				MaxActiveUnitsPerSeat:    40,
				MatchTimeLimitSec:        0,
				TiebreakerMode:           "highest_capital",
				FlagshipSpawnMode:        "near_base",
				BaseSpawnMode:            "map_anchor",
				MinSpawnSeparationPx:     900,
				SpawnEdgeMarginPx:        220,
				SpawnObstacleClearancePx: 120,
				SeatAvailabilityMode:     "map_anchors",
				DeployOrigin:             "flagship_or_base",
				FlagshipRespawnSec:       0,
				AllowTeams:               true,
				TeamFormat:               "any",
				SharedTeamCapitalVictory: false,
				SharedAlliedHealing:      true,
				FriendlyFireEnabled:      false,
				StartingEscortUnits:      []string{},
				EnableHarvesters:         true,
				AllowedUnitClasses:       []string{},
				BannedUnitClasses:        []string{},
				UnitCostMult:             1.0,
				HarvestYieldMult:         1.0,
				DeployCooldownMult:       1.0,
				DamageMult:               1.0,
				SpeedMult:                1.0,
				FlagshipHpMult:           1.0,
				BaseHpMult:               1.0,
				CargoDropPctOverride:     -1,
				MatchFormat:              "standard",
				PlayerLoadoutMode:        "barracks_fleet",
				DuelMaxSquadSize:         5,
				AllowPlayerPilots:        true,
				PveEnemySlots:            []SPAModeUnitSlot{},
				PreconfiguredPlayerSlots: []SPAModeUnitSlot{},
				FreeRespawnGranularity:   "individual",
				RespawnPreservesPilots:   true,
			},
			WinConditions: SPAGameModeWinConditions{
				EnableBaseDestructionVictory: true,
				EnableCapitalVictory:         true,
				EnableBankruptcyElimination:  true,
				KillScoreVictoryTarget:       0,
			},
			ShowcaseScene: "logistics",
			ShowcaseUnits: []string{"mining_barge", "command_escort", "viper_interceptor", "aegis_repair", "torpedo_bomber"},
		},
		{
			ModeKey:             "flagship_battle",
			DisplayName:         "Flagship Battle",
			Description:         "Mobile Flagships spawn at symmetric random map coordinates with no bases. Harvesters deliver directly to your Flagship; eliminate rival Flagships or clinch the capital goal.",
			AccentColor:         "#ff9d00",
			IsBuiltin:           true,
			IsEnabled:           true,
			DisplayOrder:        20,
			RequiresBaseAnchors: false,
			CompatibleMapIDs:    []int{},
			MinSeats:            2,
			MaxSeats:            4,
			Rules: SPAGameModeRules{
				SpawnBase:                false,
				SpawnFlagship:            true,
				ResourceHolder:           "flagship",
				HarvesterDeliveryTarget:  "flagship",
				BaseHealthIsResource:     false,
				FlagshipLossLocksDeploy:  true,
				FlagshipLossDefersToBase: false,
				KeepDerelictBaseOnElim:   false,
				BasePointDefenseEnabled:  false,
				BaseSafeZoneRadius:       0,
				BaseRaidDamagePerDrop:    0,
				BaseRaidCargoValue:       0,
				CargoBoxColorHex:         "#22c55e",
				StartingResource:         1000,
				MaxResourceMeter:         5000,
				PassiveCapitalPerSec:     0,
				MaxActiveUnitsPerSeat:    40,
				MatchTimeLimitSec:        0,
				TiebreakerMode:           "highest_capital",
				FlagshipSpawnMode:        "symmetric_random",
				BaseSpawnMode:            "map_anchor",
				MinSpawnSeparationPx:     900,
				SpawnEdgeMarginPx:        220,
				SpawnObstacleClearancePx: 120,
				SeatAvailabilityMode:     "mode_seat_cap",
				DeployOrigin:             "flagship_only",
				FlagshipRespawnSec:       0,
				AllowTeams:               true,
				TeamFormat:               "any",
				SharedTeamCapitalVictory: false,
				SharedAlliedHealing:      true,
				FriendlyFireEnabled:      false,
				StartingEscortUnits:      []string{},
				EnableHarvesters:         true,
				AllowedUnitClasses:       []string{},
				BannedUnitClasses:        []string{},
				UnitCostMult:             1.0,
				HarvestYieldMult:         1.0,
				DeployCooldownMult:       1.0,
				DamageMult:               1.0,
				SpeedMult:                1.0,
				FlagshipHpMult:           1.0,
				BaseHpMult:               1.0,
				CargoDropPctOverride:     -1,
				MatchFormat:              "standard",
				PlayerLoadoutMode:        "barracks_fleet",
				DuelMaxSquadSize:         5,
				AllowPlayerPilots:        true,
				PveEnemySlots:            []SPAModeUnitSlot{},
				PreconfiguredPlayerSlots: []SPAModeUnitSlot{},
				FreeRespawnGranularity:   "individual",
				RespawnPreservesPilots:   true,
			},
			WinConditions: SPAGameModeWinConditions{
				EnableBaseDestructionVictory:     false,
				EnableFlagshipEliminationVictory: true,
				EnableCapitalVictory:             true,
				EnableBankruptcyElimination:      true,
				KillScoreVictoryTarget:           0,
			},
			ShowcaseScene: "battle",
			ShowcaseUnits: []string{"viper_interceptor", "assault_gunship", "lancer_corvette", "cryo_flak", "battalion_command_ship"},
		},
	}
}

func cleanModeUnitClassList(raw []string, maxLen int) []string {
	if len(raw) == 0 {
		return []string{}
	}
	seen := make(map[string]bool, len(raw))
	out := make([]string, 0, len(raw))
	for _, s := range raw {
		cls := strings.TrimSpace(s)
		if cls == "" || seen[cls] {
			continue
		}
		seen[cls] = true
		out = append(out, cls)
		if maxLen > 0 && len(out) >= maxLen {
			break
		}
	}
	return out
}

func cleanModeEscortList(raw []string, maxLen int) []string {
	if len(raw) == 0 {
		return []string{}
	}
	out := make([]string, 0, len(raw))
	for _, s := range raw {
		cls := strings.TrimSpace(s)
		if cls == "" {
			continue
		}
		out = append(out, cls)
		if maxLen > 0 && len(out) >= maxLen {
			break
		}
	}
	return out
}

func cleanModeUnitSlots(raw []SPAModeUnitSlot, maxLen int) []SPAModeUnitSlot {
	if len(raw) == 0 {
		return []SPAModeUnitSlot{}
	}
	out := make([]SPAModeUnitSlot, 0, len(raw))
	for _, slot := range raw {
		cls := strings.TrimSpace(slot.UnitClass)
		if cls == "" {
			continue
		}
		pid := slot.PilotID
		if pid < 0 {
			pid = 0
		}
		out = append(out, SPAModeUnitSlot{
			UnitClass: cls,
			PilotID:   pid,
		})
		if maxLen > 0 && len(out) >= maxLen {
			break
		}
	}
	return out
}

func NormalizeSPAGameMode(m SPAGameMode) SPAGameMode {
	rawKey := strings.ToLower(strings.TrimSpace(m.ModeKey))
	var b strings.Builder
	for i := 0; i < len(rawKey); i++ {
		c := rawKey[i]
		if (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-' {
			b.WriteByte(c)
		} else if c == ' ' {
			b.WriteByte('_')
		}
	}
	m.ModeKey = b.String()
	m.DisplayName = strings.TrimSpace(m.DisplayName)
	if m.DisplayName == "" {
		m.DisplayName = m.ModeKey
	}
	m.Description = strings.TrimSpace(m.Description)
	m.AccentColor = NormalizeHexColor(m.AccentColor, "#00e5ff")
	if m.MinSeats < 1 {
		m.MinSeats = 2
	}
	if m.MinSeats > 4 {
		m.MinSeats = 4
	}
	if m.MaxSeats < m.MinSeats {
		m.MaxSeats = m.MinSeats
	}
	if m.MaxSeats > 4 {
		m.MaxSeats = 4
	}
	if m.CompatibleMapIDs == nil {
		m.CompatibleMapIDs = []int{}
	} else {
		seen := make(map[int]bool, len(m.CompatibleMapIDs))
		dedup := make([]int, 0, len(m.CompatibleMapIDs))
		for _, id := range m.CompatibleMapIDs {
			if id > 0 && !seen[id] {
				seen[id] = true
				dedup = append(dedup, id)
			}
		}
		m.CompatibleMapIDs = dedup
	}
	switch strings.TrimSpace(m.Rules.MatchFormat) {
	case "standard", "solo_duel", "squad_duel", "full_fleet_elimination":
		m.Rules.MatchFormat = strings.TrimSpace(m.Rules.MatchFormat)
	default:
		m.Rules.MatchFormat = "standard"
	}
	switch strings.TrimSpace(m.Rules.PlayerLoadoutMode) {
	case "barracks_fleet", "lobby_duel_picker", "mode_preconfigured":
		m.Rules.PlayerLoadoutMode = strings.TrimSpace(m.Rules.PlayerLoadoutMode)
	default:
		m.Rules.PlayerLoadoutMode = "barracks_fleet"
	}
	if m.Rules.DuelMaxSquadSize <= 0 {
		if m.Rules.MatchFormat == "solo_duel" {
			m.Rules.DuelMaxSquadSize = 1
		} else {
			m.Rules.DuelMaxSquadSize = 5
		}
	} else if m.Rules.DuelMaxSquadSize < 1 {
		m.Rules.DuelMaxSquadSize = 1
	} else if m.Rules.DuelMaxSquadSize > 5 {
		m.Rules.DuelMaxSquadSize = 5
	}
	m.Rules.PveEnemySlots = cleanModeUnitSlots(m.Rules.PveEnemySlots, 5)
	m.Rules.PreconfiguredPlayerSlots = cleanModeUnitSlots(m.Rules.PreconfiguredPlayerSlots, 5)
	if m.Rules.MaxTotalUnitsDeployedPerSeat < 0 {
		m.Rules.MaxTotalUnitsDeployedPerSeat = 0
	} else if m.Rules.MaxTotalUnitsDeployedPerSeat > 200 {
		m.Rules.MaxTotalUnitsDeployedPerSeat = 200
	}
	if m.Rules.MaxTotalSquadsDeployedPerSeat < 0 {
		m.Rules.MaxTotalSquadsDeployedPerSeat = 0
	} else if m.Rules.MaxTotalSquadsDeployedPerSeat > 100 {
		m.Rules.MaxTotalSquadsDeployedPerSeat = 100
	}
	if m.Rules.FreeUnitRespawnSec < 0 {
		m.Rules.FreeUnitRespawnSec = 0
	} else if m.Rules.FreeUnitRespawnSec > 120 {
		m.Rules.FreeUnitRespawnSec = 120
	}
	if m.Rules.FreeRespawnMaxLives < 0 {
		m.Rules.FreeRespawnMaxLives = 0
	} else if m.Rules.FreeRespawnMaxLives > 99 {
		m.Rules.FreeRespawnMaxLives = 99
	}
	switch strings.TrimSpace(m.Rules.FreeRespawnGranularity) {
	case "individual", "whole_squad":
		m.Rules.FreeRespawnGranularity = strings.TrimSpace(m.Rules.FreeRespawnGranularity)
	default:
		m.Rules.FreeRespawnGranularity = "individual"
	}

	if !m.Rules.SpawnBase && !m.Rules.SpawnFlagship && m.Rules.MatchFormat == "standard" {
		m.Rules.SpawnFlagship = true
	}
	if !m.Rules.SpawnBase {
		m.Rules.ResourceHolder = "flagship"
		m.Rules.HarvesterDeliveryTarget = "flagship"
		m.Rules.BaseHealthIsResource = false
		m.Rules.BasePointDefenseEnabled = false
		m.Rules.KeepDerelictBaseOnElim = false
	} else {
		if m.Rules.ResourceHolder != "base" && m.Rules.ResourceHolder != "flagship" {
			m.Rules.ResourceHolder = "base"
		}
		if m.Rules.HarvesterDeliveryTarget != "base" && m.Rules.HarvesterDeliveryTarget != "flagship" {
			m.Rules.HarvesterDeliveryTarget = m.Rules.ResourceHolder
		}
	}
	if m.Rules.BaseSafeZoneRadius < 0 {
		m.Rules.BaseSafeZoneRadius = 0
	}
	if m.Rules.BaseRaidDamagePerDrop < 0 {
		m.Rules.BaseRaidDamagePerDrop = 0
	}
	if m.Rules.BaseRaidCargoValue < 0 {
		m.Rules.BaseRaidCargoValue = 0
	}
	if strings.TrimSpace(m.Rules.CargoBoxColorHex) != "" {
		m.Rules.CargoBoxColorHex = NormalizeHexColor(m.Rules.CargoBoxColorHex, "#22c55e")
	} else {
		m.Rules.CargoBoxColorHex = "#22c55e"
	}
	if m.Rules.StartingResource < 0 {
		m.Rules.StartingResource = 0
	}
	if m.Rules.MaxResourceMeter < 0 {
		m.Rules.MaxResourceMeter = 0
	}
	if m.Rules.PassiveCapitalPerSec < 0 {
		m.Rules.PassiveCapitalPerSec = 0
	}
	if m.Rules.MaxActiveUnitsPerSeat < 0 {
		m.Rules.MaxActiveUnitsPerSeat = 0
	}
	if m.Rules.MatchTimeLimitSec < 0 {
		m.Rules.MatchTimeLimitSec = 0
	}
	switch strings.TrimSpace(m.Rules.TiebreakerMode) {
	case "highest_capital", "highest_base_hp", "highest_kills", "sudden_death":
		m.Rules.TiebreakerMode = strings.TrimSpace(m.Rules.TiebreakerMode)
	default:
		m.Rules.TiebreakerMode = "highest_capital"
	}

	// Spawning, Placement & Seat Bounds
	switch strings.TrimSpace(m.Rules.FlagshipSpawnMode) {
	case "symmetric_random", "random_safe", "random_perimeter", "near_base", "map_anchor":
		m.Rules.FlagshipSpawnMode = strings.TrimSpace(m.Rules.FlagshipSpawnMode)
	default:
		if m.Rules.SpawnBase {
			m.Rules.FlagshipSpawnMode = "near_base"
		} else {
			m.Rules.FlagshipSpawnMode = "symmetric_random"
		}
	}
	if !m.Rules.SpawnBase && m.Rules.FlagshipSpawnMode == "near_base" {
		m.Rules.FlagshipSpawnMode = "symmetric_random"
	}
	switch strings.TrimSpace(m.Rules.BaseSpawnMode) {
	case "map_anchor", "corners":
		m.Rules.BaseSpawnMode = strings.TrimSpace(m.Rules.BaseSpawnMode)
	default:
		m.Rules.BaseSpawnMode = "map_anchor"
	}
	if m.Rules.MinSpawnSeparationPx <= 0 {
		m.Rules.MinSpawnSeparationPx = 900
	} else if m.Rules.MinSpawnSeparationPx < 250 {
		m.Rules.MinSpawnSeparationPx = 250
	} else if m.Rules.MinSpawnSeparationPx > 2400 {
		m.Rules.MinSpawnSeparationPx = 2400
	}
	if m.Rules.SpawnEdgeMarginPx <= 0 {
		m.Rules.SpawnEdgeMarginPx = 220
	} else if m.Rules.SpawnEdgeMarginPx < 100 {
		m.Rules.SpawnEdgeMarginPx = 100
	} else if m.Rules.SpawnEdgeMarginPx > 600 {
		m.Rules.SpawnEdgeMarginPx = 600
	}
	if m.Rules.SpawnObstacleClearancePx <= 0 {
		m.Rules.SpawnObstacleClearancePx = 120
	} else if m.Rules.SpawnObstacleClearancePx < 40 {
		m.Rules.SpawnObstacleClearancePx = 40
	} else if m.Rules.SpawnObstacleClearancePx > 400 {
		m.Rules.SpawnObstacleClearancePx = 400
	}
	// Strict rule: a map with placed bases only ever spawns as many bases as it has placed on it.
	if m.Rules.SpawnBase {
		m.Rules.SeatAvailabilityMode = "map_anchors"
	} else {
		switch strings.TrimSpace(m.Rules.SeatAvailabilityMode) {
		case "map_anchors", "mode_seat_cap":
			m.Rules.SeatAvailabilityMode = strings.TrimSpace(m.Rules.SeatAvailabilityMode)
		default:
			m.Rules.SeatAvailabilityMode = "mode_seat_cap"
		}
	}
	switch strings.TrimSpace(m.Rules.DeployOrigin) {
	case "flagship_or_base", "base_only", "flagship_only":
		m.Rules.DeployOrigin = strings.TrimSpace(m.Rules.DeployOrigin)
	default:
		if m.Rules.SpawnBase && m.Rules.SpawnFlagship {
			m.Rules.DeployOrigin = "flagship_or_base"
		} else if m.Rules.SpawnBase {
			m.Rules.DeployOrigin = "base_only"
		} else {
			m.Rules.DeployOrigin = "flagship_only"
		}
	}
	if !m.Rules.SpawnBase && m.Rules.DeployOrigin == "base_only" {
		m.Rules.DeployOrigin = "flagship_only"
	}
	if !m.Rules.SpawnFlagship && m.Rules.DeployOrigin == "flagship_only" {
		m.Rules.DeployOrigin = "base_only"
	}
	if m.Rules.FlagshipRespawnSec < 0 {
		m.Rules.FlagshipRespawnSec = 0
	} else if m.Rules.FlagshipRespawnSec > 300 {
		m.Rules.FlagshipRespawnSec = 300
	}

	// Teams & Co-op Rules
	switch strings.TrimSpace(m.Rules.TeamFormat) {
	case "any", "ffa_only", "teams_only", "coop_vs_ai":
		m.Rules.TeamFormat = strings.TrimSpace(m.Rules.TeamFormat)
	default:
		m.Rules.TeamFormat = "any"
	}
	if !m.Rules.AllowTeams {
		m.Rules.TeamFormat = "ffa_only"
	}

	// Starting Force & Unit Roster Rules
	m.Rules.StartingEscortUnits = cleanModeEscortList(m.Rules.StartingEscortUnits, 10)
	m.Rules.AllowedUnitClasses = cleanModeUnitClassList(m.Rules.AllowedUnitClasses, 64)
	m.Rules.BannedUnitClasses = cleanModeUnitClassList(m.Rules.BannedUnitClasses, 64)

	// Combat, Economy & Pace Multipliers
	clampMult := func(v, minV, maxV, def float64) float64 {
		if v <= 0 {
			return def
		}
		if v < minV {
			return minV
		}
		if v > maxV {
			return maxV
		}
		return v
	}
	m.Rules.UnitCostMult = clampMult(m.Rules.UnitCostMult, 0.25, 4.0, 1.0)
	m.Rules.HarvestYieldMult = clampMult(m.Rules.HarvestYieldMult, 0.25, 5.0, 1.0)
	if m.Rules.DeployCooldownMult < 0 {
		m.Rules.DeployCooldownMult = 1.0
	} else if m.Rules.DeployCooldownMult > 4.0 {
		m.Rules.DeployCooldownMult = 4.0
	}
	m.Rules.DamageMult = clampMult(m.Rules.DamageMult, 0.25, 4.0, 1.0)
	m.Rules.SpeedMult = clampMult(m.Rules.SpeedMult, 0.4, 2.5, 1.0)
	m.Rules.FlagshipHpMult = clampMult(m.Rules.FlagshipHpMult, 0.25, 5.0, 1.0)
	m.Rules.BaseHpMult = clampMult(m.Rules.BaseHpMult, 0.25, 5.0, 1.0)
	if m.Rules.CargoDropPctOverride < 0 {
		m.Rules.CargoDropPctOverride = -1
	} else if m.Rules.CargoDropPctOverride > 1.0 {
		m.Rules.CargoDropPctOverride = 1.0
	}

	if m.WinConditions.KillScoreVictoryTarget < 0 {
		m.WinConditions.KillScoreVictoryTarget = 0
	} else if m.WinConditions.KillScoreVictoryTarget > 500 {
		m.WinConditions.KillScoreVictoryTarget = 500
	}

	if m.ShowcaseScene != "battle" && m.ShowcaseScene != "logistics" && m.ShowcaseScene != "siege" {
		m.ShowcaseScene = "battle"
	}
	if m.ShowcaseUnits == nil {
		m.ShowcaseUnits = []string{}
	} else if len(m.ShowcaseUnits) > 6 {
		m.ShowcaseUnits = append([]string(nil), m.ShowcaseUnits[:6]...)
	}
	return m
}

func CloneSPAGameMode(m SPAGameMode) SPAGameMode {
	cp := m
	cp.CompatibleMapIDs = append([]int(nil), m.CompatibleMapIDs...)
	if cp.CompatibleMapIDs == nil {
		cp.CompatibleMapIDs = []int{}
	}
	cp.ShowcaseUnits = append([]string(nil), m.ShowcaseUnits...)
	if cp.ShowcaseUnits == nil {
		cp.ShowcaseUnits = []string{}
	}
	cp.Rules.StartingEscortUnits = append([]string(nil), m.Rules.StartingEscortUnits...)
	if cp.Rules.StartingEscortUnits == nil {
		cp.Rules.StartingEscortUnits = []string{}
	}
	cp.Rules.AllowedUnitClasses = append([]string(nil), m.Rules.AllowedUnitClasses...)
	if cp.Rules.AllowedUnitClasses == nil {
		cp.Rules.AllowedUnitClasses = []string{}
	}
	cp.Rules.BannedUnitClasses = append([]string(nil), m.Rules.BannedUnitClasses...)
	if cp.Rules.BannedUnitClasses == nil {
		cp.Rules.BannedUnitClasses = []string{}
	}
	cp.Rules.PveEnemySlots = append([]SPAModeUnitSlot(nil), m.Rules.PveEnemySlots...)
	if cp.Rules.PveEnemySlots == nil {
		cp.Rules.PveEnemySlots = []SPAModeUnitSlot{}
	}
	cp.Rules.PreconfiguredPlayerSlots = append([]SPAModeUnitSlot(nil), m.Rules.PreconfiguredPlayerSlots...)
	if cp.Rules.PreconfiguredPlayerSlots == nil {
		cp.Rules.PreconfiguredPlayerSlots = []SPAModeUnitSlot{}
	}
	return cp
}

type SPAConfigSnapshot struct {
	Ruleset      SPARuleset               `json:"ruleset"`
	Units        map[string]SPAUnitConfig `json:"units"`
	Resources    map[string]SPAResource   `json:"resources"`
	AIPresets    []SPAAIPreset            `json:"aiPresets"`
	GameModes    []SPAGameMode            `json:"gameModes"`
	PilotCatalog PilotCatalogSnapshot     `json:"pilotCatalog"`
	DevTuning    SPAPublicDevTuningConfig `json:"devTuning"`
}

// SaveSPALoadoutRequest is the JSON payload for POST /api/arena/sp/loadouts/save.
type SaveSPALoadoutRequest struct {
	PlayerID        int                `json:"playerId"`
	SlotIndex       int                `json:"slotIndex"`
	Name            string             `json:"name"`
	FlagshipPilotID int                `json:"flagshipPilotId,omitempty"`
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

// SPACosmeticItem represents a database-driven cosmetic skin, livery, trail, or shield preset.
// Monetary prices are strictly stored in BIGINT/int64 minor units (cents), and WireID maps 1:1
// to FlatBuffers uint16 (0 reserved for default / unequipped).
type SPACosmeticItem struct {
	ID           int       `json:"id"`
	Slug         string    `json:"slug"`
	WireID       uint16    `json:"wireId"`
	Category     string    `json:"category"` // "skin" | "livery" | "trail" | "shield"
	DisplayName  string    `json:"displayName"`
	Description  string    `json:"description"`
	Rarity       string    `json:"rarity"` // "common" | "rare" | "epic" | "legendary"
	UnitType     string    `json:"unitType"`
	PriceCents   int64     `json:"priceCents"`
	PrimaryHex   string    `json:"primaryHex"`
	SecondaryHex string    `json:"secondaryHex"`
	EmissiveHex  string    `json:"emissiveHex"`
	TrailHex     string    `json:"trailHex"`
	ShieldHex    string    `json:"shieldHex"`
	GlbAssetURL  string    `json:"glbAssetUrl"`
	IsActive     bool      `json:"isActive"`
	SortOrder    int       `json:"sortOrder"`
	UpdatedAt    time.Time `json:"updatedAt"`
}

// SPACosmeticLoadout holds compact uint16 cosmetic wire IDs (0 = default/none) for a unit or seat.
type SPACosmeticLoadout struct {
	SkinWireID   uint16 `json:"skinWireId"`
	LiveryWireID uint16 `json:"liveryWireId"`
	TrailWireID  uint16 `json:"trailWireId"`
	ShieldWireID uint16 `json:"shieldWireId"`
}

// SPAPlayerCosmeticsSnapshot caches a player's cosmetic entitlements and equipped loadouts
// in memory so the 60Hz arena tick never runs synchronous SQL queries.
type SPAPlayerCosmeticsSnapshot struct {
	PlayerID       int                           `json:"playerId"`
	OwnedWireIDs   map[uint16]bool               `json:"ownedWireIds"`
	LoadoutsByUnit map[string]SPACosmeticLoadout `json:"loadoutsByUnit"`
	LoadedAt       time.Time                     `json:"loadedAt"`
}

// SPACosmeticKitExtendedFX holds all v2 hull, decal, weathering, holographic shield crest,
// thruster, projectile, death FX, and collector card parameters persisted in sp_cosmetic_kits.extended_fx JSONB.
type SPACosmeticKitExtendedFX struct {
	// Hull Multi-Zone, Pattern Transform, Weathering & Procedural Decals
	TertiaryHex       string  `json:"tertiaryHex"`
	PaintOpacity      float32 `json:"paintOpacity"`      // 0.0..1.0 (default 0.82)
	PatternAngleDeg   float32 `json:"patternAngleDeg"`   // -180..180
	PatternOffsetX    float32 `json:"patternOffsetX"`    // -1.0..1.0
	PatternOffsetY    float32 `json:"patternOffsetY"`    // -1.0..1.0
	PatternContrast   float32 `json:"patternContrast"`   // 0.25..3.0 (default 1.0)
	PatternInvert     bool    `json:"patternInvert"`
	GrimeAmount       float32 `json:"grimeAmount"`       // 0.0..1.0
	ScorchAmount      float32 `json:"scorchAmount"`      // 0.0..1.0
	WearTintMode      int16   `json:"wearTintMode"`      // 0=RawSteel, 1=BurntCarbon, 2=GoldKintsugi, 3=PlasmaBurn
	DecalType         int16   `json:"decalType"`         // 0=None, 1=AceStar, 2=TwinChevrons, 3=CorsairSkull, 4=Lightning, 5=WingStripes, 6=SharkMouth, 7=Reticle, 8=Crown
	DecalScale        float32 `json:"decalScale"`        // 0.25..2.5 (default 1.0)
	DecalOffsetY      float32 `json:"decalOffsetY"`      // -0.45..0.45
	DecalColorHex     string  `json:"decalColorHex"`
	ClearcoatStrength float32 `json:"clearcoatStrength"` // 0.0..1.0

	// Shield FX v2 + Esports Holographic Team Crest Projection
	ShieldOpacity        float32 `json:"shieldOpacity"`        // 0.2..1.5 (default 1.0)
	ShieldRimThickness   float32 `json:"shieldRimThickness"`   // 0.4..2.5 (default 1.0)
	ShieldRotationSpeed  float32 `json:"shieldRotationSpeed"`  // -4.0..4.0 (default 1.0)
	ShieldImpactStyle    int16   `json:"shieldImpactStyle"`    // 0=Ring, 1=HexShatter, 2=ElectricArc
	ShieldCrestSource    string  `json:"shieldCrestSource"`    // "none" | "faction" | "custom"
	ShieldCrestAssetKey  string  `json:"shieldCrestAssetKey"`  // MinIO asset path when source == "custom"
	ShieldCrestMode      int16   `json:"shieldCrestMode"`      // 0=Off, 1=CenterDome, 2=WorldBanner, 3=ImpactFlare, 4=QuadrantSignets
	ShieldCrestColorMode int16   `json:"shieldCrestColorMode"` // 0=FactionHolo, 1=TeamFullColor, 2=EmissiveTint
	ShieldCrestScale     float32 `json:"shieldCrestScale"`     // 0.2..1.25 (default 0.62)
	ShieldCrestOpacity   float32 `json:"shieldCrestOpacity"`   // 0.0..1.0 (default 0.78)
	ShieldCrestScanlines float32 `json:"shieldCrestScanlines"` // 0.0..1.0 (default 0.45)
	ShieldCrestAngleDeg  float32 `json:"shieldCrestAngleDeg"`  // -180..180

	// Thruster Plume v2
	TrailFlicker   float32 `json:"trailFlicker"`   // 0.0..2.5 (default 1.0)
	TrailCoreRatio float32 `json:"trailCoreRatio"` // 0.15..0.9 (default 0.5)

	// Combat, Projectiles & Signature Death FX v2
	ProjStyle             int16   `json:"projStyle"`             // 0=Default, 1=HyperLance, 2=PlasmaOrb, 3=ArcLightning, 4=PhaseBlade, 5=GlitchBolt
	ProjScale             float32 `json:"projScale"`             // 0.5..2.0 (default 1.0)
	TracerLengthScale     float32 `json:"tracerLengthScale"`     // 0.4..2.5 (default 1.0)
	MuzzleStyle           int16   `json:"muzzleStyle"`           // 0=Default, 1=Starburst, 2=RingPulse, 3=PlasmaFlare
	DeathFxStyle          int16   `json:"deathFxStyle"`          // 0=ClassicFireball, 1=EmpNova, 2=SingularityImplosion, 3=CryoShatter, 4=DigitalDisintegration, 5=SupernovaRing
	ExplosionSecondaryHex string  `json:"explosionSecondaryHex"`

	// 4-Layer Pilot Collector Card v2
	CardShowTeamCrest   bool    `json:"cardShowTeamCrest"`
	CardCrestOpacity    float32 `json:"cardCrestOpacity"`    // 0.0..0.85 (default 0.22)
	CardPortraitRimGain float32 `json:"cardPortraitRimGain"` // 0.0..2.0 (default 1.0)
	CardSponsorTag      string  `json:"cardSponsorTag"`      // Optional short esports team/sponsor chyron (max 32 chars)
}

func DefaultSPACosmeticKitExtendedFX() SPACosmeticKitExtendedFX {
	return SPACosmeticKitExtendedFX{
		PaintOpacity:         0.82,
		PatternContrast:      1.0,
		DecalScale:           1.0,
		ShieldOpacity:        1.0,
		ShieldRimThickness:   1.0,
		ShieldRotationSpeed:  1.0,
		ShieldCrestSource:    "none",
		ShieldCrestMode:      0,
		ShieldCrestColorMode: 0,
		ShieldCrestScale:     0.62,
		ShieldCrestOpacity:   0.78,
		ShieldCrestScanlines: 0.45,
		TrailFlicker:         1.0,
		TrailCoreRatio:       0.5,
		ProjScale:            1.0,
		TracerLengthScale:    1.0,
		CardCrestOpacity:     0.22,
		CardPortraitRimGain:  1.0,
	}
}

func NormalizeSPACosmeticKitExtendedFX(fx SPACosmeticKitExtendedFX) SPACosmeticKitExtendedFX {
	clampF32 := func(v, minV, maxV float32) float32 {
		if v < minV {
			return minV
		}
		if v > maxV {
			return maxV
		}
		return v
	}
	clampI16 := func(v, minV, maxV int16) int16 {
		if v < minV {
			return minV
		}
		if v > maxV {
			return maxV
		}
		return v
	}

	fx.TertiaryHex = strings.TrimSpace(fx.TertiaryHex)
	fx.DecalColorHex = strings.TrimSpace(fx.DecalColorHex)
	fx.ShieldCrestAssetKey = strings.TrimSpace(fx.ShieldCrestAssetKey)
	fx.ExplosionSecondaryHex = strings.TrimSpace(fx.ExplosionSecondaryHex)
	fx.CardSponsorTag = strings.TrimSpace(fx.CardSponsorTag)
	if len(fx.CardSponsorTag) > 32 {
		fx.CardSponsorTag = fx.CardSponsorTag[:32]
	}

	fx.PaintOpacity = clampF32(fx.PaintOpacity, 0.0, 1.0)
	fx.PatternAngleDeg = clampF32(fx.PatternAngleDeg, -180.0, 180.0)
	fx.PatternOffsetX = clampF32(fx.PatternOffsetX, -1.0, 1.0)
	fx.PatternOffsetY = clampF32(fx.PatternOffsetY, -1.0, 1.0)
	if fx.PatternContrast <= 0 {
		fx.PatternContrast = 1.0
	}
	fx.PatternContrast = clampF32(fx.PatternContrast, 0.25, 3.0)
	fx.GrimeAmount = clampF32(fx.GrimeAmount, 0.0, 1.0)
	fx.ScorchAmount = clampF32(fx.ScorchAmount, 0.0, 1.0)
	fx.WearTintMode = clampI16(fx.WearTintMode, 0, 3)
	fx.DecalType = clampI16(fx.DecalType, 0, 8)
	if fx.DecalScale <= 0 {
		fx.DecalScale = 1.0
	}
	fx.DecalScale = clampF32(fx.DecalScale, 0.25, 2.5)
	fx.DecalOffsetY = clampF32(fx.DecalOffsetY, -0.45, 0.45)
	fx.ClearcoatStrength = clampF32(fx.ClearcoatStrength, 0.0, 1.0)

	if fx.ShieldOpacity <= 0 {
		fx.ShieldOpacity = 1.0
	}
	fx.ShieldOpacity = clampF32(fx.ShieldOpacity, 0.2, 1.5)
	if fx.ShieldRimThickness <= 0 {
		fx.ShieldRimThickness = 1.0
	}
	fx.ShieldRimThickness = clampF32(fx.ShieldRimThickness, 0.4, 2.5)
	fx.ShieldRotationSpeed = clampF32(fx.ShieldRotationSpeed, -4.0, 4.0)
	fx.ShieldImpactStyle = clampI16(fx.ShieldImpactStyle, 0, 2)

	switch strings.TrimSpace(strings.ToLower(fx.ShieldCrestSource)) {
	case "faction", "custom":
		fx.ShieldCrestSource = strings.TrimSpace(strings.ToLower(fx.ShieldCrestSource))
	default:
		fx.ShieldCrestSource = "none"
	}
	fx.ShieldCrestMode = clampI16(fx.ShieldCrestMode, 0, 4)
	fx.ShieldCrestColorMode = clampI16(fx.ShieldCrestColorMode, 0, 2)
	if fx.ShieldCrestScale <= 0 {
		fx.ShieldCrestScale = 0.62
	}
	fx.ShieldCrestScale = clampF32(fx.ShieldCrestScale, 0.2, 1.25)
	fx.ShieldCrestOpacity = clampF32(fx.ShieldCrestOpacity, 0.0, 1.0)
	fx.ShieldCrestScanlines = clampF32(fx.ShieldCrestScanlines, 0.0, 1.0)
	fx.ShieldCrestAngleDeg = clampF32(fx.ShieldCrestAngleDeg, -180.0, 180.0)

	fx.TrailFlicker = clampF32(fx.TrailFlicker, 0.0, 2.5)
	if fx.TrailCoreRatio <= 0 {
		fx.TrailCoreRatio = 0.5
	}
	fx.TrailCoreRatio = clampF32(fx.TrailCoreRatio, 0.15, 0.9)

	fx.ProjStyle = clampI16(fx.ProjStyle, 0, 5)
	if fx.ProjScale <= 0 {
		fx.ProjScale = 1.0
	}
	fx.ProjScale = clampF32(fx.ProjScale, 0.5, 2.0)
	if fx.TracerLengthScale <= 0 {
		fx.TracerLengthScale = 1.0
	}
	fx.TracerLengthScale = clampF32(fx.TracerLengthScale, 0.4, 2.5)
	fx.MuzzleStyle = clampI16(fx.MuzzleStyle, 0, 3)
	fx.DeathFxStyle = clampI16(fx.DeathFxStyle, 0, 5)

	fx.CardCrestOpacity = clampF32(fx.CardCrestOpacity, 0.0, 0.85)
	fx.CardPortraitRimGain = clampF32(fx.CardPortraitRimGain, 0.0, 2.0)
	return fx
}

// SPACosmeticKit represents a pilot- or AI-commander-bound signature cosmetic kit
// (hull PBR/livery, faction-locked shield FX + holographic team crest, thruster plume, combat FX, and 4-layer collector card).
type SPACosmeticKit struct {
	ID             int    `json:"id"`
	WireID         uint16 `json:"wireId"`
	Slug           string `json:"slug"`
	DisplayName    string `json:"displayName"`
	Rarity         string `json:"rarity"` // "common" | "rare" | "epic" | "legendary"
	TeamFactionKey string `json:"teamFactionKey"`

	// Hull & PBR Material Overrides
	PrimaryHex    string  `json:"primaryHex"`
	SecondaryHex  string  `json:"secondaryHex"`
	EmissiveHex   string  `json:"emissiveHex"`
	EmissiveGain  float32 `json:"emissiveGain"`
	RoughnessBias float32 `json:"roughnessBias"`
	MetallicBias  float32 `json:"metallicBias"`
	FinishMode    int16   `json:"finishMode"`  // 0..10
	PatternType   int16   `json:"patternType"` // 0..15 tactical, 16..35 procedural textile, 40..64 atlas textile
	PatternKey    string  `json:"patternKey"`  // Canonical textile/print key synced with PatternType
	PatternScale  float32 `json:"patternScale"`
	AnimSpeed     float32 `json:"animSpeed"`
	WearAmount    float32 `json:"wearAmount"`
	GlbAssetURL   string  `json:"glbAssetUrl"`

	// Shield FX (Primary RGB locked to Faction for IFF)
	ShieldPattern      int16   `json:"shieldPattern"` // 0..9
	ShieldHexScale     float32 `json:"shieldHexScale"`
	ShieldPulseSpeed   float32 `json:"shieldPulseSpeed"`
	ShieldFresnelPower float32 `json:"shieldFresnelPower"`
	ShieldImpactHex    string  `json:"shieldImpactHex"`

	// Thruster Plume FX
	TrailCoreHex     string  `json:"trailCoreHex"`
	TrailOuterHex    string  `json:"trailOuterHex"`
	TrailWidthScale  float32 `json:"trailWidthScale"`
	TrailLengthScale float32 `json:"trailLengthScale"`
	TrailStyle       int16   `json:"trailStyle"` // 0..9

	// Projectiles, Tracers & Combat FX
	ProjCoreHex  string `json:"projCoreHex"`
	ProjGlowHex  string `json:"projGlowHex"`
	TracerHex    string `json:"tracerHex"`
	MuzzleHex    string `json:"muzzleHex"`
	ExplosionHex string `json:"explosionHex"`

	// 4-Layer Pilot Collector Card Styling
	CardBgPreset      string  `json:"cardBgPreset"`
	CardBgHex1        string  `json:"cardBgHex1"`
	CardBgHex2        string  `json:"cardBgHex2"`
	CardOverlayPreset string  `json:"cardOverlayPreset"`
	CardFramePreset   string  `json:"cardFramePreset"`
	CardFoilIntensity float32 `json:"cardFoilIntensity"`

	// Extensible v2 GPU/FX & Holographic Shield Crest parameters (JSONB)
	ExtendedFX SPACosmeticKitExtendedFX `json:"extendedFx"`

	IsActive  bool      `json:"isActive"`
	CreatedAt time.Time `json:"createdAt,omitempty"`
	UpdatedAt time.Time `json:"updatedAt,omitempty"`
}

var spaCosmeticPatternTypeToKey = map[int16]string{
	// 0..15: Tactical & Sci-Fi (v1/v2)
	0:  "luma_split",
	1:  "racing_stripes",
	2:  "hazard_chevrons",
	3:  "splinter_camo",
	4:  "hex_armor",
	5:  "nose_to_tail_fade",
	6:  "energy_veins",
	7:  "holo_sheen",
	8:  "digital_tigerstripe",
	9:  "dazzle_naval",
	10: "circuit_traces",
	11: "carbon_twill",
	12: "damascus_swirls",
	13: "galaxy_portal",
	14: "industrial_stencil",
	15: "plasma_cracks",
	// 16..35: Procedural Textile & Print
	16: "gingham",
	17: "windowpane",
	18: "houndstooth",
	19: "stripes_hairline",
	20: "stripes_candy",
	21: "stripes_awning",
	22: "stripes_broken",
	23: "chevron",
	24: "herringbone",
	25: "bargello_flame",
	26: "greek_key",
	27: "honeycomb_hex",
	28: "trellis_lattice",
	29: "polka_dot",
	30: "ombre",
	31: "moire",
	32: "camouflage",
	33: "animal_spots",
	34: "animal_stripes",
	35: "animal_scales",
	// 40..64: Atlas-backed Textile & Print (TEXTURE_2D_ARRAY layer = patternType - 40)
	40: "tartan_plaid",
	41: "glen_plaid",
	42: "argyle",
	43: "harlequin",
	44: "ogee",
	45: "quatrefoil",
	46: "paisley",
	47: "ditsy_floral",
	48: "jacobean",
	49: "toile",
	50: "chinoiserie",
	51: "chintz",
	52: "medallion",
	53: "fleur_de_lis",
	54: "damask",
	55: "brocade",
	56: "matelasse",
	57: "basketweave",
	58: "ikat",
	59: "batik",
	60: "kente",
	61: "kilim",
	62: "mudcloth",
	63: "nautical",
	64: "celestial",
}

var spaCosmeticPatternKeyToType = func() map[string]int16 {
	m := make(map[string]int16, len(spaCosmeticPatternTypeToKey)+4)
	for id, key := range spaCosmeticPatternTypeToKey {
		m[key] = id
	}
	// Friendly aliases from family names
	m["stripes_linear"] = 19
	m["animal_print"] = 33
	return m
}()

// ResolveSPACosmeticPattern canonicalizes (patternType, patternKey) in lockstep.
// When patternKey is non-empty and recognized, it takes precedence; otherwise patternType is validated
// and mapped to its canonical patternKey.
func ResolveSPACosmeticPattern(patternType int16, patternKey string) (int16, string) {
	normKey := strings.TrimSpace(strings.ToLower(patternKey))
	if normKey != "" {
		if id, ok := spaCosmeticPatternKeyToType[normKey]; ok {
			return id, spaCosmeticPatternTypeToKey[id]
		}
	}
	if canonical, ok := spaCosmeticPatternTypeToKey[patternType]; ok {
		return patternType, canonical
	}
	return 0, spaCosmeticPatternTypeToKey[0]
}

// NormalizeSPACosmeticKit clamps numeric bounds and canonicalizes enum fields to match
// the CHECK constraints of public.sp_cosmetic_kits (044 + 046 + 053 migrations).
func NormalizeSPACosmeticKit(k SPACosmeticKit) SPACosmeticKit {
	k.Slug = strings.TrimSpace(strings.ToLower(k.Slug))
	k.DisplayName = strings.TrimSpace(k.DisplayName)
	k.TeamFactionKey = strings.TrimSpace(strings.ToLower(k.TeamFactionKey))
	switch strings.TrimSpace(strings.ToLower(k.Rarity)) {
	case "common", "rare", "epic", "legendary":
		k.Rarity = strings.TrimSpace(strings.ToLower(k.Rarity))
	default:
		k.Rarity = "common"
	}

	k.PrimaryHex = strings.TrimSpace(k.PrimaryHex)
	k.SecondaryHex = strings.TrimSpace(k.SecondaryHex)
	k.EmissiveHex = strings.TrimSpace(k.EmissiveHex)
	k.GlbAssetURL = strings.TrimSpace(k.GlbAssetURL)
	k.ShieldImpactHex = strings.TrimSpace(k.ShieldImpactHex)
	k.TrailCoreHex = strings.TrimSpace(k.TrailCoreHex)
	k.TrailOuterHex = strings.TrimSpace(k.TrailOuterHex)
	k.ProjCoreHex = strings.TrimSpace(k.ProjCoreHex)
	k.ProjGlowHex = strings.TrimSpace(k.ProjGlowHex)
	k.TracerHex = strings.TrimSpace(k.TracerHex)
	k.MuzzleHex = strings.TrimSpace(k.MuzzleHex)
	k.ExplosionHex = strings.TrimSpace(k.ExplosionHex)
	k.CardBgHex1 = strings.TrimSpace(k.CardBgHex1)
	k.CardBgHex2 = strings.TrimSpace(k.CardBgHex2)

	clampF32 := func(v, minV, maxV float32) float32 {
		if v < minV {
			return minV
		}
		if v > maxV {
			return maxV
		}
		return v
	}
	clampI16 := func(v, minV, maxV int16) int16 {
		if v < minV {
			return minV
		}
		if v > maxV {
			return maxV
		}
		return v
	}

	k.EmissiveGain = clampF32(k.EmissiveGain, 0.0, 8.0)
	k.RoughnessBias = clampF32(k.RoughnessBias, -0.50, 0.50)
	k.MetallicBias = clampF32(k.MetallicBias, -0.50, 0.50)
	k.FinishMode = clampI16(k.FinishMode, 0, 10)
	k.PatternType, k.PatternKey = ResolveSPACosmeticPattern(k.PatternType, k.PatternKey)
	if k.PatternScale <= 0 {
		k.PatternScale = 1.0
	}
	k.PatternScale = clampF32(k.PatternScale, 0.05, 16.0)
	k.AnimSpeed = clampF32(k.AnimSpeed, 0.0, 10.0)
	k.WearAmount = clampF32(k.WearAmount, 0.0, 1.0)

	k.ShieldPattern = clampI16(k.ShieldPattern, 0, 9)
	if k.ShieldHexScale <= 0 {
		k.ShieldHexScale = 1.0
	}
	k.ShieldHexScale = clampF32(k.ShieldHexScale, 0.05, 16.0)
	k.ShieldPulseSpeed = clampF32(k.ShieldPulseSpeed, 0.0, 10.0)
	if k.ShieldFresnelPower <= 0 {
		k.ShieldFresnelPower = 2.4
	}
	k.ShieldFresnelPower = clampF32(k.ShieldFresnelPower, 0.25, 8.0)

	if k.TrailWidthScale <= 0 {
		k.TrailWidthScale = 1.0
	}
	k.TrailWidthScale = clampF32(k.TrailWidthScale, 0.05, 4.0)
	if k.TrailLengthScale <= 0 {
		k.TrailLengthScale = 1.0
	}
	k.TrailLengthScale = clampF32(k.TrailLengthScale, 0.05, 4.0)
	k.TrailStyle = clampI16(k.TrailStyle, 0, 9)

	switch strings.TrimSpace(strings.ToLower(k.CardBgPreset)) {
	case "nebula", "starfield", "hex_grid", "sunburst", "vortex", "alloy",
		"warp_tunnel", "circuit_grid", "solar_eclipse", "shattered_glass",
		"blueprint", "cyber_horizon":
		k.CardBgPreset = strings.TrimSpace(strings.ToLower(k.CardBgPreset))
	default:
		k.CardBgPreset = "nebula"
	}
	switch strings.TrimSpace(strings.ToLower(k.CardOverlayPreset)) {
	case "none", "holo_foil", "scanlines", "embers", "crackle", "scratched_glass",
		"matrix_rain", "prism_sheen", "electric_border", "floating_sparks":
		k.CardOverlayPreset = strings.TrimSpace(strings.ToLower(k.CardOverlayPreset))
	default:
		k.CardOverlayPreset = "none"
	}
	switch strings.TrimSpace(strings.ToLower(k.CardFramePreset)) {
	case "standard", "rare_anodized", "epic_gilded", "legendary_animated",
		"esports_championship", "stealth_carbon", "crystalline_prism", "hazard_industrial":
		k.CardFramePreset = strings.TrimSpace(strings.ToLower(k.CardFramePreset))
	default:
		k.CardFramePreset = "standard"
	}
	k.CardFoilIntensity = clampF32(k.CardFoilIntensity, 0.0, 1.0)
	k.ExtendedFX = NormalizeSPACosmeticKitExtendedFX(k.ExtendedFX)
	return k
}
