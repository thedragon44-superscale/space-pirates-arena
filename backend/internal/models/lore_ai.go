package models

import "time"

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
	NationID    int       `json:"nationId"`
	PlanetID    int       `json:"planetId"`
	NationKey   string    `json:"nationKey"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	AccentColor string    `json:"accentColor"`
	CreatedAt   time.Time `json:"createdAt"`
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
}

// AIDeployProfile defines the macro-level deployment and reactive logic for an AI Naval Commander.
type AIDeployProfile struct {
	DeployTempo             string  `json:"deployTempo"`             // "swarm_stream", "wave_hoarder", "adaptive"
	OpeningDoctrine         string  `json:"openingDoctrine"`         // "eco_boom", "early_raider", "balanced"
	MinHarvesters           int     `json:"minHarvesters"`           // Minimum active harvesters to maintain
	MaxHarvesters           int     `json:"maxHarvesters"`           // Cap on active harvesters
	EmergencyReserveDollars int32   `json:"emergencyReserveDollars"` // Minimum $ held back to replace lost harvesters
	BaseDefenseTriggerPct   int     `json:"baseDefenseTriggerPct"`   // Base shield/hull % below which defense overrides queue
	LeaderSuppressionPct    int     `json:"leaderSuppressionPct"`    // Opponent win-meter % that triggers raid/assault focus
	CargoStealPriority      bool    `json:"cargoStealPriority"`      // Prioritize contesting dropped cargo pods
	SquadRotation           string  `json:"squadRotation"`           // "weighted_random", "sequential", "situational"
	DecisionIntervalSec     float64 `json:"decisionIntervalSec"`     // Seconds between macro deploy evaluations
}

// DefaultAIDeployProfile returns a balanced baseline deploy profile for new or partially configured commanders.
func DefaultAIDeployProfile() AIDeployProfile {
	return AIDeployProfile{
		DeployTempo:             "adaptive",
		OpeningDoctrine:         "balanced",
		MinHarvesters:           1,
		MaxHarvesters:           3,
		EmergencyReserveDollars: 150,
		BaseDefenseTriggerPct:   70,
		LeaderSuppressionPct:    70,
		CargoStealPriority:      true,
		SquadRotation:           "situational",
		DecisionIntervalSec:     2.0,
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
	return p
}

// SPAAICommander mirrors a named AI Naval Commander in spa_ai_commanders with hydrated lore labels.
type SPAAICommander struct {
	CommanderID     int             `json:"commanderId"`
	NavyID          int             `json:"navyId"`
	RankID          int             `json:"rankId"`
	Name            string          `json:"name"`
	Callsign        string          `json:"callsign"`
	Bio             string          `json:"bio"`
	IndividualUnits []string        `json:"individualUnits"`
	Squads          []SPASquadComp  `json:"squads"`
	DeployProfile   AIDeployProfile `json:"deployProfile"`
	IsEnabled       bool            `json:"isEnabled"`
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
