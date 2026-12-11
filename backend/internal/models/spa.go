package models

import "time"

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
		NonSpecialtyHarvestMult:   0.65,
		CargoPickupRadius:         52.0,
		CargoSeekRange:            950.0,
		HarvesterRetreatShieldPct: 0.25,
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
		BroadcastHz:               20,
	}
}

func NormalizeSPATuningConfig(t SPATuningConfig) SPATuningConfig {
	def := DefaultSPATuningConfig()
	if t.NonSpecialtyHarvestMult <= 0 {
		t.NonSpecialtyHarvestMult = def.NonSpecialtyHarvestMult
	} else if t.NonSpecialtyHarvestMult > 2.0 {
		t.NonSpecialtyHarvestMult = 2.0
	}
	if t.CargoPickupRadius <= 0 {
		t.CargoPickupRadius = def.CargoPickupRadius
	}
	if t.CargoSeekRange <= 0 {
		t.CargoSeekRange = def.CargoSeekRange
	}
	if t.HarvesterRetreatShieldPct < 0 {
		t.HarvesterRetreatShieldPct = 0
	} else if t.HarvesterRetreatShieldPct > 0.95 {
		t.HarvesterRetreatShieldPct = 0.95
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

// SPAUnitConfig mirrors the PostgreSQL spa_unit_configs table.
type SPAUnitConfig struct {
	UnitClass           string  `json:"unitClass"`
	DisplayName         string  `json:"displayName"`
	RoleTag             string  `json:"roleTag"`
	WeightClass         int     `json:"weightClass"`
	UnitSizePx          float64 `json:"unitSizePx"`
	ResourceCost        int32   `json:"resourceCost"`
	IsBase              bool    `json:"isBase"`
	UnifiedVitals       bool    `json:"unifiedVitals"`
	IsHarvester         bool    `json:"isHarvester"`
	IsCommandShip       bool    `json:"isCommandShip"`
	CargoCapacity       int32   `json:"cargoCapacity"`
	HarvestRatePerSec   int32   `json:"harvestRatePerSec"`
	AIBehavior          string  `json:"aiBehavior"`
	ProjType            string  `json:"projType"`
	CanFire             bool    `json:"canFire"`
	ShieldBase          float64 `json:"shieldBase"`
	HullBase            float64 `json:"hullBase"`
	Speed               float64 `json:"speed"`
	TurnRate            float64 `json:"turnRate"`
	DamagePerShot       float64 `json:"damagePerShot"`
	MaxCooldown         int     `json:"maxCooldown"`
	ProjectileSpeed     float64 `json:"projectileSpeed"`
	ProjectileRange     float64 `json:"projectileRange"`
	OptimalRange        float64 `json:"optimalRange"`
	MaxAmmo             int     `json:"maxAmmo"`
	CryoRadius          float64 `json:"cryoRadius"`
	CryoDurationSeconds float64 `json:"cryoDurationSeconds"`
	CryoSlowFactor      float64 `json:"cryoSlowFactor"`
	RallyAuraRadius     float64 `json:"rallyAuraRadius"`
	IsEnabled           bool    `json:"isEnabled"`
}

// SPASquadComp defines one deployable Squad Comp inside an Arena Loadout (slots 1..4).
type SPASquadComp struct {
	ID         int      `json:"id"`
	Name       string   `json:"name"`
	Formation  string   `json:"formation"` // "wedge", "line", "flank", "guard"
	Doctrine   string   `json:"doctrine"`  // "skirmish_seek", "raid_harvesters", "escort_harvesters", "assault_base"
	LeaderSlot int      `json:"leaderSlot"`
	Units      []string `json:"units"`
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
