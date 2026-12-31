package models

import (
	"strings"
	"time"
)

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
	DraftMetaStringKey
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

