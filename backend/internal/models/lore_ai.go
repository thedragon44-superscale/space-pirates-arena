package models

import (
	"encoding/json"
	"time"
)

// LorePlanet mirrors a row in PostgreSQL lore_planets.
type LorePlanet struct {
	PlanetID    int       `json:"planetId"`
	PlanetKey   string    `json:"planetKey"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	AccentColor string    `json:"accentColor"`
	CreatedAt   time.Time `json:"createdAt"`
}

// LoreNation mirrors a row in PostgreSQL lore_nations (belonging to a LorePlanet).
type LoreNation struct {
	NationID       int       `json:"nationId"`
	PlanetID       int       `json:"planetId"`
	NationKey      string    `json:"nationKey"`
	Name           string    `json:"name"`
	Description    string    `json:"description"`
	AccentColor    string    `json:"accentColor"`
	SymbolAssetKey string    `json:"symbolAssetKey"`
	CreatedAt      time.Time `json:"createdAt"`
}

// LoreNavy mirrors a row in PostgreSQL lore_navies (belonging to a LoreNation).
type LoreNavy struct {
	NavyID          int       `json:"navyId"`
	NationID        int       `json:"nationId"`
	NavyKey         string    `json:"navyKey"`
	Name            string    `json:"name"`
	DoctrineSummary string    `json:"doctrineSummary"`
	AccentColor     string    `json:"accentColor"`
	CreatedAt       time.Time `json:"createdAt"`
}

// LoreNavalRank mirrors a row in PostgreSQL lore_naval_ranks (Ensign -> Grand Admiral).
type LoreNavalRank struct {
	RankID       int    `json:"rankId"`
	RankOrder    int    `json:"rankOrder"`
	Title        string `json:"title"`
	Abbreviation string `json:"abbreviation"`
	SymbolKey    string `json:"symbolKey"`
}

// AIDeployProfile defines the macro-level squad-only deployment and reactive logic for an AI Naval Commander.
type AIDeployProfile struct {
	DeployTempo             string     `json:"deployTempo"`             // "swarm_stream", "wave_hoarder", "adaptive"
	OpeningDoctrine         string     `json:"openingDoctrine"`         // "eco_boom", "early_raider", "balanced"
	OpeningSequence         []int      `json:"openingSequence"`         // Optional ordered first 1..6 squad slot IDs (1..8) deployed at match start
	OpeningWindowSec        int        `json:"openingWindowSec"`        // Per-commander opening duration in seconds (0 = ruleset default)
	MinHarvesters           int        `json:"minHarvesters"`           // Minimum active harvesters to maintain (deployed via harvester squads)
	MaxHarvesters           int        `json:"maxHarvesters"`           // Cap on active harvesters
	EmergencyReserveDollars int32      `json:"emergencyReserveDollars"` // Minimum $ held back to fund harvester/economy recovery squads
	WaveTargetDollars       int32      `json:"waveTargetDollars"`       // For wave_hoarder: war chest target before burst deploys (0 = auto)
	FleetCapTargetPct       int        `json:"fleetCapTargetPct"`       // Target % of MaxActiveUnitsPerSeat (25..100; 0 defaults to 100)
	CapitalClinchHoldPct    int        `json:"capitalClinchHoldPct"`    // 0 = ruleset default, 50..99 = hold spending at %, 100 = never hold
	BaseDefenseTriggerPct   int        `json:"baseDefenseTriggerPct"`   // Base shield/hull % below which defense overrides queue
	LeaderSuppressionPct    int        `json:"leaderSuppressionPct"`    // Opponent win-meter % that triggers raid/assault focus
	SquadRotation           string     `json:"squadRotation"`           // "weighted_random", "sequential", "situational"
	DecisionIntervalSec     float64    `json:"decisionIntervalSec"`     // Seconds between macro deploy evaluations
	EconomySquadID          int        `json:"economySquadId"`          // 0 = Auto (harvester-bearing squad), or 1..8
	DefenseSquadID          int        `json:"defenseSquadId"`          // 0 = Auto, or 1..8
	RaidSquadID             int        `json:"raidSquadId"`             // 0 = Auto, or 1..8
	SiegeSquadID            int        `json:"siegeSquadId"`            // 0 = Auto, or 1..8
	SquadWeights            [8]int     `json:"squadWeights"`            // Relative weights (0..100) for Squads 1..8
	SquadCooldownsSec       [8]float64 `json:"squadCooldownsSec"`       // Optional per-squad cooldown in seconds (0..60) for Squads 1..8
}

// DefaultAIDeployProfile returns a balanced baseline deploy profile for new or partially configured commanders.
func DefaultAIDeployProfile() AIDeployProfile {
	return AIDeployProfile{
		DeployTempo:             "adaptive",
		OpeningDoctrine:         "balanced",
		OpeningSequence:         []int{},
		OpeningWindowSec:        0,
		MinHarvesters:           1,
		MaxHarvesters:           3,
		EmergencyReserveDollars: 150,
		WaveTargetDollars:       0,
		FleetCapTargetPct:       100,
		CapitalClinchHoldPct:    0,
		BaseDefenseTriggerPct:   70,
		LeaderSuppressionPct:    70,
		SquadRotation:           "situational",
		DecisionIntervalSec:     2.0,
		EconomySquadID:          0,
		DefenseSquadID:          0,
		RaidSquadID:             0,
		SiegeSquadID:            0,
		SquadWeights:            [8]int{25, 25, 25, 25, 25, 25, 25, 25},
		SquadCooldownsSec:       [8]float64{0, 0, 0, 0, 0, 0, 0, 0},
	}
}

// NormalizeAIDeployProfile clamps and fills defaults on an AIDeployProfile.
func NormalizeAIDeployProfile(p AIDeployProfile) AIDeployProfile {
	def := DefaultAIDeployProfile()
	switch p.DeployTempo {
	case "swarm_stream", "wave_hoarder", "adaptive":
	default:
		p.DeployTempo = def.DeployTempo
	}
	switch p.OpeningDoctrine {
	case "eco_boom", "early_raider", "balanced":
	default:
		p.OpeningDoctrine = def.OpeningDoctrine
	}
	switch p.SquadRotation {
	case "weighted_random", "sequential", "situational":
	default:
		p.SquadRotation = def.SquadRotation
	}

	cleanedSeq := make([]int, 0, len(p.OpeningSequence))
	for _, sqID := range p.OpeningSequence {
		if sqID >= 1 && sqID <= 8 {
			cleanedSeq = append(cleanedSeq, sqID)
			if len(cleanedSeq) >= 6 {
				break
			}
		}
	}
	p.OpeningSequence = cleanedSeq

	if p.OpeningWindowSec < 0 {
		p.OpeningWindowSec = 0
	} else if p.OpeningWindowSec > 180 {
		p.OpeningWindowSec = 180
	}
	if p.MinHarvesters < 0 {
		p.MinHarvesters = 0
	}
	if p.MinHarvesters > 8 {
		p.MinHarvesters = 8
	}
	if p.MaxHarvesters < p.MinHarvesters {
		p.MaxHarvesters = p.MinHarvesters
	}
	if p.MaxHarvesters > 12 {
		p.MaxHarvesters = 12
	}
	if p.EmergencyReserveDollars < 0 {
		p.EmergencyReserveDollars = 0
	}
	if p.WaveTargetDollars < 0 {
		p.WaveTargetDollars = 0
	}
	if p.FleetCapTargetPct <= 0 {
		p.FleetCapTargetPct = 100
	} else if p.FleetCapTargetPct < 25 {
		p.FleetCapTargetPct = 25
	} else if p.FleetCapTargetPct > 100 {
		p.FleetCapTargetPct = 100
	}
	if p.CapitalClinchHoldPct < 0 {
		p.CapitalClinchHoldPct = 0
	} else if p.CapitalClinchHoldPct > 0 && p.CapitalClinchHoldPct < 50 {
		p.CapitalClinchHoldPct = 50
	} else if p.CapitalClinchHoldPct > 100 {
		p.CapitalClinchHoldPct = 100
	}
	if p.BaseDefenseTriggerPct < 0 {
		p.BaseDefenseTriggerPct = 0
	} else if p.BaseDefenseTriggerPct > 100 {
		p.BaseDefenseTriggerPct = 100
	}
	if p.LeaderSuppressionPct < 0 {
		p.LeaderSuppressionPct = 0
	} else if p.LeaderSuppressionPct > 100 {
		p.LeaderSuppressionPct = 100
	}
	if p.DecisionIntervalSec <= 0 {
		p.DecisionIntervalSec = def.DecisionIntervalSec
	} else if p.DecisionIntervalSec < 0.25 {
		p.DecisionIntervalSec = 0.25
	} else if p.DecisionIntervalSec > 15.0 {
		p.DecisionIntervalSec = 15.0
	}

	clampSquadRef := func(id int) int {
		if id < 0 || id > 8 {
			return 0
		}
		return id
	}
	p.EconomySquadID = clampSquadRef(p.EconomySquadID)
	p.DefenseSquadID = clampSquadRef(p.DefenseSquadID)
	p.RaidSquadID = clampSquadRef(p.RaidSquadID)
	p.SiegeSquadID = clampSquadRef(p.SiegeSquadID)

	anyWeight := false
	for i := 0; i < 8; i++ {
		if p.SquadWeights[i] < 0 {
			p.SquadWeights[i] = 0
		} else if p.SquadWeights[i] > 100 {
			p.SquadWeights[i] = 100
		}
		if p.SquadWeights[i] > 0 {
			anyWeight = true
		}
		if p.SquadCooldownsSec[i] < 0 {
			p.SquadCooldownsSec[i] = 0
		} else if p.SquadCooldownsSec[i] > 60 {
			p.SquadCooldownsSec[i] = 60
		}
	}
	if !anyWeight {
		p.SquadWeights = def.SquadWeights
	}
	return p
}

// AIFlagshipNavConfig defines data-driven telemetry triggers for an AI Commander's Flagship Battle nav stance
// ("hold", "advance", "support", "evade").
type AIFlagshipNavConfig struct {
	DefaultStance               string  `json:"defaultStance"`               // "hold", "advance", "support", "evade"
	EvalIntervalSec             float64 `json:"evalIntervalSec"`             // Evaluation cadence in seconds (0.25..10.0)
	MinHoldSec                  float64 `json:"minHoldSec"`                  // Minimum hold time before non-emergency stance switch (0.5..15.0)
	EvadeShieldPct              int     `json:"evadeShieldPct"`              // Enter EVADE when flagship shield % <= this (0 = disabled, 0..95)
	EvadeHullPct                int     `json:"evadeHullPct"`                // Enter EVADE when flagship hull % <= this (0 = disabled, 0..95)
	ReengageShieldPct           int     `json:"reengageShieldPct"`           // Hysteresis: remain in EVADE until shield % >= this (10..100)
	SupportHarvesterUnderFire   bool    `json:"supportHarvesterUnderFire"`   // Switch to SUPPORT when a friendly harvester takes fire
	SupportMinFriendlyEscorts   int     `json:"supportMinFriendlyEscorts"`   // Switch to SUPPORT when nearby friendly escorts < N (0 = disabled, 0..10)
	AdvanceFleetPowerRatio      float64 `json:"advanceFleetPowerRatio"`      // Push ADVANCE when friendly/enemy fleet power ratio >= X (0 = disabled, 0..3.0)
	AdvanceEnemyFlagshipHullPct int     `json:"advanceEnemyFlagshipHullPct"` // Push ADVANCE when enemy flagship hull % <= X (0 = disabled, 0..100)
	AdvanceAfterMatchSec        int     `json:"advanceAfterMatchSec"`        // Timed aggression: push ADVANCE once elapsed sec >= N (0 = disabled, 0..600)
	HoldWhenEnemyInRange        bool    `json:"holdWhenEnemyInRange"`        // Anchor in HOLD when enemy is in weapon range & no higher rule overrides
}

// DefaultAIFlagshipNavConfig returns a balanced Flagship Battle telemetry trigger profile.
func DefaultAIFlagshipNavConfig() AIFlagshipNavConfig {
	return AIFlagshipNavConfig{
		DefaultStance:               "hold",
		EvalIntervalSec:             0.5,
		MinHoldSec:                  2.5,
		EvadeShieldPct:              25,
		EvadeHullPct:                60,
		ReengageShieldPct:           65,
		SupportHarvesterUnderFire:   true,
		SupportMinFriendlyEscorts:   1,
		AdvanceFleetPowerRatio:      1.15,
		AdvanceEnemyFlagshipHullPct: 45,
		AdvanceAfterMatchSec:        120,
		HoldWhenEnemyInRange:        true,
	}
}

// NormalizeAIFlagshipNavConfig clamps and fills defaults on an AIFlagshipNavConfig.
func NormalizeAIFlagshipNavConfig(cfg AIFlagshipNavConfig) AIFlagshipNavConfig {
	def := DefaultAIFlagshipNavConfig()
	switch cfg.DefaultStance {
	case "hold", "advance", "support", "evade":
	default:
		cfg.DefaultStance = def.DefaultStance
	}
	if cfg.EvalIntervalSec <= 0 {
		cfg.EvalIntervalSec = def.EvalIntervalSec
	} else if cfg.EvalIntervalSec < 0.25 {
		cfg.EvalIntervalSec = 0.25
	} else if cfg.EvalIntervalSec > 10.0 {
		cfg.EvalIntervalSec = 10.0
	}
	if cfg.MinHoldSec <= 0 {
		cfg.MinHoldSec = def.MinHoldSec
	} else if cfg.MinHoldSec < 0.5 {
		cfg.MinHoldSec = 0.5
	} else if cfg.MinHoldSec > 15.0 {
		cfg.MinHoldSec = 15.0
	}
	if cfg.EvadeShieldPct < 0 {
		cfg.EvadeShieldPct = 0
	} else if cfg.EvadeShieldPct > 95 {
		cfg.EvadeShieldPct = 95
	}
	if cfg.EvadeHullPct < 0 {
		cfg.EvadeHullPct = 0
	} else if cfg.EvadeHullPct > 95 {
		cfg.EvadeHullPct = 95
	}
	if cfg.ReengageShieldPct < 10 {
		cfg.ReengageShieldPct = def.ReengageShieldPct
	} else if cfg.ReengageShieldPct > 100 {
		cfg.ReengageShieldPct = 100
	}
	if cfg.EvadeShieldPct > 0 && cfg.ReengageShieldPct < cfg.EvadeShieldPct+10 {
		cfg.ReengageShieldPct = cfg.EvadeShieldPct + 10
		if cfg.ReengageShieldPct > 100 {
			cfg.ReengageShieldPct = 100
		}
	}
	if cfg.SupportMinFriendlyEscorts < 0 {
		cfg.SupportMinFriendlyEscorts = 0
	} else if cfg.SupportMinFriendlyEscorts > 10 {
		cfg.SupportMinFriendlyEscorts = 10
	}
	if cfg.AdvanceFleetPowerRatio < 0 {
		cfg.AdvanceFleetPowerRatio = 0
	} else if cfg.AdvanceFleetPowerRatio > 3.0 {
		cfg.AdvanceFleetPowerRatio = 3.0
	}
	if cfg.AdvanceEnemyFlagshipHullPct < 0 {
		cfg.AdvanceEnemyFlagshipHullPct = 0
	} else if cfg.AdvanceEnemyFlagshipHullPct > 100 {
		cfg.AdvanceEnemyFlagshipHullPct = 100
	}
	if cfg.AdvanceAfterMatchSec < 0 {
		cfg.AdvanceAfterMatchSec = 0
	} else if cfg.AdvanceAfterMatchSec > 600 {
		cfg.AdvanceAfterMatchSec = 600
	}
	return cfg
}

// SPAAICommander mirrors a named AI Naval Commander in spa_ai_commanders with hydrated lore labels.
type SPAAICommander struct {
	CommanderID       int                 `json:"commanderId"`
	NavyID            int                 `json:"navyId"`
	RankID            int                 `json:"rankId"`
	Name              string              `json:"name"`
	Callsign          string              `json:"callsign"`
	Bio               string              `json:"bio"`
	PortraitPath      string              `json:"portraitPath"`
	PortraitFraming   json.RawMessage     `json:"portraitFraming,omitempty"`
	IndividualUnits   []string            `json:"individualUnits"`
	Squads            []SPASquadComp      `json:"squads"`
	DeployProfile     AIDeployProfile     `json:"deployProfile"`
	FlagshipNavConfig AIFlagshipNavConfig `json:"flagshipNavConfig"`
	CosmeticKitID     int                 `json:"cosmeticKitId"`
	CosmeticKitWireID uint16              `json:"cosmeticKitWireId"`
	IsEnabled         bool                `json:"isEnabled"`
	CreatedAt       time.Time       `json:"createdAt"`
	UpdatedAt       time.Time       `json:"updatedAt"`

	// Hydrated relational lore metadata (populated on read)
	RankOrder       int    `json:"rankOrder"`
	RankTitle       string `json:"rankTitle"`
	RankAbbr        string `json:"rankAbbr"`
	NavyName        string `json:"navyName"`
	NavyAccentColor string `json:"navyAccentColor"`
	NationID        int    `json:"nationId"`
	NationName      string `json:"nationName"`
	PlanetID        int    `json:"planetId"`
	PlanetName      string `json:"planetName"`
}

// DisplayLabel returns a formatted military callout like "CAPT. Vance".
func (c SPAAICommander) DisplayLabel() string {
	if c.RankAbbr != "" {
		return c.RankAbbr + ". " + c.Name
	}
	return c.Name
}

// LoreAISnapshot bundles the complete lore hierarchy, AI commanders, and narrative character roster for Lobby & Admin clients.
type LoreAISnapshot struct {
	Planets    []LorePlanet         `json:"planets"`
	Nations    []LoreNation         `json:"nations"`
	Navies     []LoreNavy           `json:"navies"`
	Ranks      []LoreNavalRank      `json:"ranks"`
	Commanders []SPAAICommander     `json:"commanders"`
	Characters []NarrativeCharacter `json:"characters"`
}
