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

