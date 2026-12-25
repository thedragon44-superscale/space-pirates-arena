package models

import "time"

const (
	MaxLoginIssueLabelLen    = 36
	MaxLoginMastheadTagLen   = 36
	MaxLoginWildCardTitleLen = 36
	MaxLoginHeroSlides       = 8
	MaxLoginCrests           = 16

	MaxSlideTabLabelLen = 18
	MaxSlideSubTagLen   = 24
	MaxSlideKickerLen   = 36
	MaxSlideHeadlineLen = 52
	MaxSlideCaptionLen  = 140

	MaxCrestCodeLen    = 6
	MaxCrestNameLen    = 28
	MaxCrestCaptionLen = 100
)

// LoginHeroSlide represents a single curated slide in the Login Screen Hero Mechanics Card.
type LoginHeroSlide struct {
	ID           string `json:"id"`
	AssetID      string `json:"assetId"`
	ImageURL     string `json:"imageUrl,omitempty"`
	ThumbnailURL string `json:"thumbnailUrl,omitempty"`
	TabLabel     string `json:"tabLabel"`
	SubTag       string `json:"subTag"`
	Kicker       string `json:"kicker"`
	Headline     string `json:"headline"`
	Caption      string `json:"caption"`
	SortOrder    int    `json:"sortOrder"`
	Enabled      bool   `json:"enabled"`
}

// LoginCrestItem represents a faction or esports squad emblem plate in the Wild Card Dossier.
type LoginCrestItem struct {
	ID           string `json:"id"`
	AssetID      string `json:"assetId"`
	ImageURL     string `json:"imageUrl,omitempty"`
	ThumbnailURL string `json:"thumbnailUrl,omitempty"`
	Code         string `json:"code"`
	Name         string `json:"name"`
	Caption      string `json:"caption"`
	AccentColor  string `json:"accentColor"`
	SortOrder    int    `json:"sortOrder"`
	Enabled      bool   `json:"enabled"`
}

// LoginWildCardConfig holds the title and crest tiles for the Bottom-Right Wild Card.
type LoginWildCardConfig struct {
	Title  string           `json:"title"`
	Crests []LoginCrestItem `json:"crests"`
}

// LoginShowcaseConfig is the persisted and API-served contract for the editorial login spread.
type LoginShowcaseConfig struct {
	IssueLabel  string              `json:"issueLabel"`
	MastheadTag string              `json:"mastheadTag"`
	UpdatedAt   string              `json:"updatedAt"`
	Version     int                 `json:"version,omitempty"`
	HeroSlides  []LoginHeroSlide    `json:"heroSlides"`
	WildCard    LoginWildCardConfig `json:"wildCard"`
}

// DefaultLoginShowcaseConfig returns the compiled default manifest used for seeding,
// admin "Reset to Defaults", and pre-migration resilience.
func DefaultLoginShowcaseConfig() LoginShowcaseConfig {
	return LoginShowcaseConfig{
		IssueLabel:  "SPA // ISSUE 05",
		MastheadTag: "OPEN BETA DOSSIER",
		UpdatedAt:   time.Now().UTC().Format(time.RFC3339),
		Version:     1,
		HeroSlides: []LoginHeroSlide{
			{
				ID:        "slide-1",
				AssetID:   "",
				TabLabel:  "Fleet Docker",
				SubTag:    "Bay Staging",
				Kicker:    "MECHANIC 01 // FLEET DOCKER",
				Headline:  "SLOT PILOTS & RESOLVE CONFLICTS",
				Caption:   "Dock ship sprites over live pilot cards and stage campaign or arena squadrons.",
				SortOrder: 0,
				Enabled:   true,
			},
			{
				ID:        "slide-2",
				AssetID:   "",
				TabLabel:  "Pilot Bay",
				SubTag:    "Evo & Perks",
				Kicker:    "MECHANIC 02 // PILOT BAY",
				Headline:  "PROMOTE ACES & UNLOCK DOCTRINES",
				Caption:   "Level up officer skill trees, evolve duplicate pulls, and tailor fleet stat modifiers.",
				SortOrder: 1,
				Enabled:   true,
			},
			{
				ID:        "slide-3",
				AssetID:   "",
				TabLabel:  "Characters",
				SubTag:    "Naval Lore",
				Kicker:    "MECHANIC 03 // CHARACTERS",
				Headline:  "COMMANDERS OF THE OUTER SECTORS",
				Caption:   "Encounter rival admirals, mercenary captains, and canon naval factions across every sector.",
				SortOrder: 2,
				Enabled:   true,
			},
			{
				ID:        "slide-4",
				AssetID:   "",
				TabLabel:  "Cutscenes",
				SubTag:    "Story Beats",
				Kicker:    "MECHANIC 04 // CUTSCENES",
				Headline:  "VOICED BRIEFINGS & LIVE BARKS",
				Caption:   "Experience dynamic campaign transmissions and mid-battle telemetry alerts in real time.",
				SortOrder: 3,
				Enabled:   true,
			},
			{
				ID:        "slide-5",
				AssetID:   "",
				TabLabel:  "Combat / Shields",
				SubTag:    "60Hz Tactical",
				Kicker:    "MECHANIC 05 // COMBAT & SHIELDS",
				Headline:  "QUADRANT SHIELDS & FLEET MICRO",
				Caption:   "Angle directional arcs, harvest contested resource clusters, and break enemy formations.",
				SortOrder: 4,
				Enabled:   true,
			},
		},
		WildCard: LoginWildCardConfig{
			Title: "FACTION & SQUAD CRESTS",
			Crests: []LoginCrestItem{
				{
					ID:          "crest-1",
					AssetID:     "",
					Code:        "IUN",
					Name:        "Solaria-Prime",
					Caption:     "Project faction and esports team crests directly onto ship shields.",
					AccentColor: "#38bdf8",
					SortOrder:   0,
					Enabled:     true,
				},
				{
					ID:          "crest-2",
					AssetID:     "",
					Code:        "NUB",
					Name:        "Nebula Syndicate",
					Caption:     "Fast-strike corsair fleets built for flanking ambushes and cargo raids.",
					AccentColor: "#f59e0b",
					SortOrder:   1,
					Enabled:     true,
				},
				{
					ID:          "crest-3",
					AssetID:     "",
					Code:        "VSP",
					Name:        "Vespera Vanguard",
					Caption:     "Heavy quadrant-shield bastions holding contested deep-space corridors.",
					AccentColor: "#a855f7",
					SortOrder:   2,
					Enabled:     true,
				},
				{
					ID:          "crest-4",
					AssetID:     "",
					Code:        "AET",
					Name:        "Aether Directorate",
					Caption:     "Precision long-range recon wings with synchronized electronic warfare.",
					AccentColor: "#10b981",
					SortOrder:   3,
					Enabled:     true,
				},
			},
		},
	}
}
