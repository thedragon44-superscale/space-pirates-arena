package models

import (
	"strings"
	"time"
)

// AITargetingTuning controls combat target scoring weights and retaliation bounds.
type AITargetingTuning struct {
	LeaderFocusBonus           float64 `json:"leaderFocusBonus"`
	SquadSaturationPenalty     float64 `json:"squadSaturationPenalty"`
	HarvesterSaturationPenalty float64 `json:"harvesterSaturationPenalty"`
	LosBlockedPenalty          float64 `json:"losBlockedPenalty"`
	StealthUnacquiredPenalty   float64 `json:"stealthUnacquiredPenalty"`
	RivalNearGoalPct           float64 `json:"rivalNearGoalPct"`
	RivalNearGoalBonus         float64 `json:"rivalNearGoalBonus"`
	BaseDefenseRadius          float64 `json:"baseDefenseRadius"`
	BaseDefenseBonus           float64 `json:"baseDefenseBonus"`
	RetaliationWindowSec       float64 `json:"retaliationWindowSec"`
	RetaliationRangeMult       float64 `json:"retaliationRangeMult"`
}

// AIManeuverTuning controls kiting fractions, escort peel ranges, squad leashing, and disengagement hysteresis.
type AIManeuverTuning struct {
	KiteFracDefault            float64 `json:"kiteFracDefault"`
	KiteFracStandoff           float64 `json:"kiteFracStandoff"`
	KiteFracBrawl              float64 `json:"kiteFracBrawl"`
	KiteFracDisengage          float64 `json:"kiteFracDisengage"`
	KiteFracScreen             float64 `json:"kiteFracScreen"`
	AggressionKiteScale        float64 `json:"aggressionKiteScale"`
	CautionKiteScale           float64 `json:"cautionKiteScale"`
	EscortPeelBase             float64 `json:"escortPeelBase"`
	EscortPeelAnchor           float64 `json:"escortPeelAnchor"`
	LeashMinScale              float64 `json:"leashMinScale"`
	LeashMaxScale              float64 `json:"leashMaxScale"`
	DisengageHullHysteresis    float64 `json:"disengageHullHysteresis"`
	DisengageShieldRecoveryPct float64 `json:"disengageShieldRecoveryPct"`
}

// AIRepairTuning controls repair triage scoring and resupply thresholds.
type AIRepairTuning struct {
	DmgRatioWeight       float64 `json:"dmgRatioWeight"`
	MissingHullWeight    float64 `json:"missingHullWeight"`
	DistancePenalty      float64 `json:"distancePenalty"`
	LoadedHarvesterBonus float64 `json:"loadedHarvesterBonus"`
	OwnSeatBonus         float64 `json:"ownSeatBonus"`
	ProactiveResupplyPct float64 `json:"proactiveResupplyPct"`
	ResupplyRefillSec    float64 `json:"resupplyRefillSec"`
}

// AIHarvesterTuning controls resource node scoring, crowding avoidance, threat cover, and re-eval cadence.
type AIHarvesterTuning struct {
	HomeDistWeight         float64 `json:"homeDistWeight"`
	SameSeatNodePenalty    float64 `json:"sameSeatNodePenalty"`
	SameSeatClusterPenalty float64 `json:"sameSeatClusterPenalty"`
	EnemyHarvNodePenalty   float64 `json:"enemyHarvNodePenalty"`
	EnemyThreatRadius      float64 `json:"enemyThreatRadius"`
	AllyCoverRadius        float64 `json:"allyCoverRadius"`
	AllyCoverBonus         float64 `json:"allyCoverBonus"`
	AllyCoverCap           float64 `json:"allyCoverCap"`
	NodeStickinessBonus    float64 `json:"nodeStickinessBonus"`
	ReevalIntervalTicks    int     `json:"reevalIntervalTicks"`
}

// AIFlagshipTuning controls Flagship advance range hysteresis, cover search, and support escort prioritization.
type AIFlagshipTuning struct {
	HoldEnterMult             float64 `json:"holdEnterMult"`
	HoldExitMult              float64 `json:"holdExitMult"`
	CoverMaxDist              float64 `json:"coverMaxDist"`
	SupportHarvUnderFireBonus float64 `json:"supportHarvUnderFireBonus"`
	SupportHarvCargoBonus     float64 `json:"supportHarvCargoBonus"`
	SupportHarvStickyBonus    float64 `json:"supportHarvStickyBonus"`
}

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
	BroadcastHz               int     `json:"broadcastHz"`
	MinRenderDelayMs          int     `json:"minRenderDelayMs"`
	MaxRenderDelayMs          int     `json:"maxRenderDelayMs"`
	HealingRebindRange        float64 `json:"healingRebindRange"`
	MultiplayerReadyTimerSec  int     `json:"multiplayerReadyTimerSec"`
	BaseRaidDamagePerDrop     float64 `json:"baseRaidDamagePerDrop"`
	BaseRaidCargoValue        int32   `json:"baseRaidCargoValue"`
	CargoBoxColorHex          string  `json:"cargoBoxColorHex"`
	DronePilotSlug            string  `json:"dronePilotSlug,omitempty"`

	AITargeting AITargetingTuning `json:"aiTargeting"`
	AIManeuver  AIManeuverTuning  `json:"aiManeuver"`
	AIRepair    AIRepairTuning    `json:"aiRepair"`
	AIHarvester AIHarvesterTuning `json:"aiHarvester"`
	AIFlagship  AIFlagshipTuning  `json:"aiFlagship"`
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
		BroadcastHz:               30,
		MinRenderDelayMs:          65,
		MaxRenderDelayMs:          200,
		HealingRebindRange:        650.0,
		MultiplayerReadyTimerSec:  45,
		BaseRaidDamagePerDrop:     1500.0,
		BaseRaidCargoValue:        250,
		CargoBoxColorHex:          "#22c55e",
		AITargeting: AITargetingTuning{
			LeaderFocusBonus:           -280.0,
			SquadSaturationPenalty:     240.0,
			HarvesterSaturationPenalty: 420.0,
			LosBlockedPenalty:          95.0,
			StealthUnacquiredPenalty:   170.0,
			RivalNearGoalPct:           0.72,
			RivalNearGoalBonus:         -220.0,
			BaseDefenseRadius:          420.0,
			BaseDefenseBonus:           -360.0,
			RetaliationWindowSec:       4.0,
			RetaliationRangeMult:       1.35,
		},
		AIManeuver: AIManeuverTuning{
			KiteFracDefault:            0.48,
			KiteFracStandoff:           0.74,
			KiteFracBrawl:              0.22,
			KiteFracDisengage:          0.62,
			KiteFracScreen:             0.36,
			AggressionKiteScale:        0.16,
			CautionKiteScale:           0.22,
			EscortPeelBase:             460.0,
			EscortPeelAnchor:           580.0,
			LeashMinScale:              0.65,
			LeashMaxScale:              1.55,
			DisengageHullHysteresis:    0.15,
			DisengageShieldRecoveryPct: 0.75,
		},
		AIRepair: AIRepairTuning{
			DmgRatioWeight:       1200.0,
			MissingHullWeight:    2.5,
			DistancePenalty:      0.45,
			LoadedHarvesterBonus: 220.0,
			OwnSeatBonus:         80.0,
			ProactiveResupplyPct: 0.50,
			ResupplyRefillSec:    2.0,
		},
		AIHarvester: AIHarvesterTuning{
			HomeDistWeight:         0.35,
			SameSeatNodePenalty:    980.0,
			SameSeatClusterPenalty: 340.0,
			EnemyHarvNodePenalty:   180.0,
			EnemyThreatRadius:      420.0,
			AllyCoverRadius:        380.0,
			AllyCoverBonus:         110.0,
			AllyCoverCap:           240.0,
			NodeStickinessBonus:    -220.0,
			ReevalIntervalTicks:    55,
		},
		AIFlagship: AIFlagshipTuning{
			HoldEnterMult:             0.94,
			HoldExitMult:              1.12,
			CoverMaxDist:              1250.0,
			SupportHarvUnderFireBonus: -800.0,
			SupportHarvCargoBonus:     -220.0,
			SupportHarvStickyBonus:    -260.0,
		},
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

	// Normalize nested AI tuning structs so legacy JSONB rows cleanly default to baseline parity
	// 1. AITargeting
	if t.AITargeting.LeaderFocusBonus == 0 {
		t.AITargeting.LeaderFocusBonus = def.AITargeting.LeaderFocusBonus
	}
	if t.AITargeting.SquadSaturationPenalty <= 0 {
		t.AITargeting.SquadSaturationPenalty = def.AITargeting.SquadSaturationPenalty
	}
	if t.AITargeting.HarvesterSaturationPenalty <= 0 {
		t.AITargeting.HarvesterSaturationPenalty = def.AITargeting.HarvesterSaturationPenalty
	}
	if t.AITargeting.LosBlockedPenalty <= 0 {
		t.AITargeting.LosBlockedPenalty = def.AITargeting.LosBlockedPenalty
	}
	if t.AITargeting.StealthUnacquiredPenalty <= 0 {
		t.AITargeting.StealthUnacquiredPenalty = def.AITargeting.StealthUnacquiredPenalty
	}
	if t.AITargeting.RivalNearGoalPct <= 0 {
		t.AITargeting.RivalNearGoalPct = def.AITargeting.RivalNearGoalPct
	} else if t.AITargeting.RivalNearGoalPct > 1.0 {
		t.AITargeting.RivalNearGoalPct = 1.0
	}
	if t.AITargeting.RivalNearGoalBonus == 0 {
		t.AITargeting.RivalNearGoalBonus = def.AITargeting.RivalNearGoalBonus
	}
	if t.AITargeting.BaseDefenseRadius <= 0 {
		t.AITargeting.BaseDefenseRadius = def.AITargeting.BaseDefenseRadius
	}
	if t.AITargeting.BaseDefenseBonus == 0 {
		t.AITargeting.BaseDefenseBonus = def.AITargeting.BaseDefenseBonus
	}
	if t.AITargeting.RetaliationWindowSec <= 0 {
		t.AITargeting.RetaliationWindowSec = def.AITargeting.RetaliationWindowSec
	} else if t.AITargeting.RetaliationWindowSec > 30.0 {
		t.AITargeting.RetaliationWindowSec = 30.0
	}
	if t.AITargeting.RetaliationRangeMult <= 0 {
		t.AITargeting.RetaliationRangeMult = def.AITargeting.RetaliationRangeMult
	} else if t.AITargeting.RetaliationRangeMult > 5.0 {
		t.AITargeting.RetaliationRangeMult = 5.0
	}

	// 2. AIManeuver
	clampKite := func(v, fallback float64) float64 {
		if v <= 0 {
			return fallback
		}
		if v < 0.05 {
			return 0.05
		}
		if v > 0.95 {
			return 0.95
		}
		return v
	}
	t.AIManeuver.KiteFracDefault = clampKite(t.AIManeuver.KiteFracDefault, def.AIManeuver.KiteFracDefault)
	t.AIManeuver.KiteFracStandoff = clampKite(t.AIManeuver.KiteFracStandoff, def.AIManeuver.KiteFracStandoff)
	t.AIManeuver.KiteFracBrawl = clampKite(t.AIManeuver.KiteFracBrawl, def.AIManeuver.KiteFracBrawl)
	t.AIManeuver.KiteFracDisengage = clampKite(t.AIManeuver.KiteFracDisengage, def.AIManeuver.KiteFracDisengage)
	t.AIManeuver.KiteFracScreen = clampKite(t.AIManeuver.KiteFracScreen, def.AIManeuver.KiteFracScreen)
	if t.AIManeuver.AggressionKiteScale <= 0 {
		t.AIManeuver.AggressionKiteScale = def.AIManeuver.AggressionKiteScale
	} else if t.AIManeuver.AggressionKiteScale > 1.0 {
		t.AIManeuver.AggressionKiteScale = 1.0
	}
	if t.AIManeuver.CautionKiteScale <= 0 {
		t.AIManeuver.CautionKiteScale = def.AIManeuver.CautionKiteScale
	} else if t.AIManeuver.CautionKiteScale > 1.0 {
		t.AIManeuver.CautionKiteScale = 1.0
	}
	if t.AIManeuver.EscortPeelBase <= 0 {
		t.AIManeuver.EscortPeelBase = def.AIManeuver.EscortPeelBase
	}
	if t.AIManeuver.EscortPeelAnchor <= 0 {
		t.AIManeuver.EscortPeelAnchor = def.AIManeuver.EscortPeelAnchor
	}
	if t.AIManeuver.LeashMinScale <= 0 {
		t.AIManeuver.LeashMinScale = def.AIManeuver.LeashMinScale
	} else if t.AIManeuver.LeashMinScale < 0.20 {
		t.AIManeuver.LeashMinScale = 0.20
	}
	if t.AIManeuver.LeashMaxScale <= 0 {
		t.AIManeuver.LeashMaxScale = def.AIManeuver.LeashMaxScale
	} else if t.AIManeuver.LeashMaxScale > 4.0 {
		t.AIManeuver.LeashMaxScale = 4.0
	}
	if t.AIManeuver.LeashMaxScale < t.AIManeuver.LeashMinScale {
		t.AIManeuver.LeashMaxScale = t.AIManeuver.LeashMinScale
	}
	if t.AIManeuver.DisengageHullHysteresis <= 0 {
		t.AIManeuver.DisengageHullHysteresis = def.AIManeuver.DisengageHullHysteresis
	} else if t.AIManeuver.DisengageHullHysteresis > 0.60 {
		t.AIManeuver.DisengageHullHysteresis = 0.60
	}
	if t.AIManeuver.DisengageShieldRecoveryPct <= 0 {
		t.AIManeuver.DisengageShieldRecoveryPct = def.AIManeuver.DisengageShieldRecoveryPct
	} else if t.AIManeuver.DisengageShieldRecoveryPct > 1.0 {
		t.AIManeuver.DisengageShieldRecoveryPct = 1.0
	}

	// 3. AIRepair
	if t.AIRepair.DmgRatioWeight <= 0 {
		t.AIRepair.DmgRatioWeight = def.AIRepair.DmgRatioWeight
	}
	if t.AIRepair.MissingHullWeight <= 0 {
		t.AIRepair.MissingHullWeight = def.AIRepair.MissingHullWeight
	}
	if t.AIRepair.DistancePenalty <= 0 {
		t.AIRepair.DistancePenalty = def.AIRepair.DistancePenalty
	}
	if t.AIRepair.LoadedHarvesterBonus <= 0 {
		t.AIRepair.LoadedHarvesterBonus = def.AIRepair.LoadedHarvesterBonus
	}
	if t.AIRepair.OwnSeatBonus <= 0 {
		t.AIRepair.OwnSeatBonus = def.AIRepair.OwnSeatBonus
	}
	if t.AIRepair.ProactiveResupplyPct <= 0 {
		t.AIRepair.ProactiveResupplyPct = def.AIRepair.ProactiveResupplyPct
	} else if t.AIRepair.ProactiveResupplyPct > 0.95 {
		t.AIRepair.ProactiveResupplyPct = 0.95
	}
	if t.AIRepair.ResupplyRefillSec <= 0 {
		t.AIRepair.ResupplyRefillSec = def.AIRepair.ResupplyRefillSec
	} else if t.AIRepair.ResupplyRefillSec < 0.25 {
		t.AIRepair.ResupplyRefillSec = 0.25
	} else if t.AIRepair.ResupplyRefillSec > 30.0 {
		t.AIRepair.ResupplyRefillSec = 30.0
	}

	// 4. AIHarvester
	if t.AIHarvester.HomeDistWeight <= 0 {
		t.AIHarvester.HomeDistWeight = def.AIHarvester.HomeDistWeight
	}
	if t.AIHarvester.SameSeatNodePenalty <= 0 {
		t.AIHarvester.SameSeatNodePenalty = def.AIHarvester.SameSeatNodePenalty
	}
	if t.AIHarvester.SameSeatClusterPenalty <= 0 {
		t.AIHarvester.SameSeatClusterPenalty = def.AIHarvester.SameSeatClusterPenalty
	}
	if t.AIHarvester.EnemyHarvNodePenalty <= 0 {
		t.AIHarvester.EnemyHarvNodePenalty = def.AIHarvester.EnemyHarvNodePenalty
	}
	if t.AIHarvester.EnemyThreatRadius <= 0 {
		t.AIHarvester.EnemyThreatRadius = def.AIHarvester.EnemyThreatRadius
	}
	if t.AIHarvester.AllyCoverRadius <= 0 {
		t.AIHarvester.AllyCoverRadius = def.AIHarvester.AllyCoverRadius
	}
	if t.AIHarvester.AllyCoverBonus <= 0 {
		t.AIHarvester.AllyCoverBonus = def.AIHarvester.AllyCoverBonus
	}
	if t.AIHarvester.AllyCoverCap <= 0 {
		t.AIHarvester.AllyCoverCap = def.AIHarvester.AllyCoverCap
	}
	if t.AIHarvester.NodeStickinessBonus == 0 {
		t.AIHarvester.NodeStickinessBonus = def.AIHarvester.NodeStickinessBonus
	}
	if t.AIHarvester.ReevalIntervalTicks <= 0 {
		t.AIHarvester.ReevalIntervalTicks = def.AIHarvester.ReevalIntervalTicks
	} else if t.AIHarvester.ReevalIntervalTicks < 10 {
		t.AIHarvester.ReevalIntervalTicks = 10
	} else if t.AIHarvester.ReevalIntervalTicks > 300 {
		t.AIHarvester.ReevalIntervalTicks = 300
	}

	// 5. AIFlagship
	if t.AIFlagship.HoldEnterMult <= 0 {
		t.AIFlagship.HoldEnterMult = def.AIFlagship.HoldEnterMult
	} else if t.AIFlagship.HoldEnterMult < 0.30 {
		t.AIFlagship.HoldEnterMult = 0.30
	} else if t.AIFlagship.HoldEnterMult > 1.50 {
		t.AIFlagship.HoldEnterMult = 1.50
	}
	if t.AIFlagship.HoldExitMult <= 0 {
		t.AIFlagship.HoldExitMult = def.AIFlagship.HoldExitMult
	} else if t.AIFlagship.HoldExitMult > 2.00 {
		t.AIFlagship.HoldExitMult = 2.00
	}
	if t.AIFlagship.HoldExitMult < t.AIFlagship.HoldEnterMult+0.05 {
		t.AIFlagship.HoldExitMult = t.AIFlagship.HoldEnterMult + 0.05
	}
	if t.AIFlagship.CoverMaxDist <= 0 {
		t.AIFlagship.CoverMaxDist = def.AIFlagship.CoverMaxDist
	}
	if t.AIFlagship.SupportHarvUnderFireBonus == 0 {
		t.AIFlagship.SupportHarvUnderFireBonus = def.AIFlagship.SupportHarvUnderFireBonus
	}
	if t.AIFlagship.SupportHarvCargoBonus == 0 {
		t.AIFlagship.SupportHarvCargoBonus = def.AIFlagship.SupportHarvCargoBonus
	}
	if t.AIFlagship.SupportHarvStickyBonus == 0 {
		t.AIFlagship.SupportHarvStickyBonus = def.AIFlagship.SupportHarvStickyBonus
	}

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
	DraftMeta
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

