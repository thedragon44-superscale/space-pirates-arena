package models

import (
	"encoding/json"
	"time"
)

// Semantic telemetry hook keys emitted by the authoritative 60Hz simulation loop.
const (
	TriggerFirst5WDeployed      = "first_5w_deployed"
	TriggerHarvesterWiped       = "harvester_wiped"
	TriggerFlagshipHullCritical = "flagship_hull_critical"
	TriggerQuadrantShieldBroken = "quadrant_shield_broken"
	TriggerDockingUnderFire     = "docking_under_fire"
	TriggerMatchTimerMilestone  = "match_timer_milestone"
)

// AllSemanticTriggers enumerates the supported semantic combat hooks in canonical order.
var AllSemanticTriggers = []string{
	TriggerFirst5WDeployed,
	TriggerHarvesterWiped,
	TriggerFlagshipHullCritical,
	TriggerQuadrantShieldBroken,
	TriggerDockingUnderFire,
	TriggerMatchTimerMilestone,
}

// NarrativeExpression mirrors a row in public.narrative_expressions.
type NarrativeExpression struct {
	ID            int             `json:"id"`
	CharacterID   int             `json:"characterId"`
	ExpressionTag string          `json:"expressionTag"`
	SpritePath    string          `json:"spritePath"`
	FramingJSON   json.RawMessage `json:"framingJson"`
	CreatedAt     time.Time       `json:"createdAt,omitempty"`
}

// NarrativeCharacter mirrors a row in public.narrative_characters with its expressions hydrated.
type NarrativeCharacter struct {
	ID               int                   `json:"id"`
	Slug             string                `json:"slug"`
	Name             string                `json:"name"`
	FactionID        *int                  `json:"factionId"`
	FrameStyle       string                `json:"frameStyle"`
	VoiceProfile     string                `json:"voiceProfile"`
	PortraitBasePath string                `json:"portraitBasePath"`
	Expressions      []NarrativeExpression `json:"expressions"`
	CreatedAt        time.Time             `json:"createdAt,omitempty"`
	UpdatedAt        time.Time             `json:"updatedAt,omitempty"`
}

// CutsceneSpriteAuraStyle carries silhouette outline/aura parameters for stage sprites and layers.
type CutsceneSpriteAuraStyle struct {
	Mode       string `json:"mode"`                 // "none" | "outline" | "aura" | "both"
	Color      string `json:"color,omitempty"`      // hex color; defaults to faction accent
	Thickness  int    `json:"thickness,omitempty"`  // outline px (1..4)
	GlowRadius int    `json:"glowRadius,omitempty"` // aura blur px (8..32)
}

// CutsceneLayerFilter carries optional visual filter adjustments for stage layers.
type CutsceneLayerFilter struct {
	Tint       string   `json:"tint,omitempty"`
	Brightness *float64 `json:"brightness,omitempty"` // 0 = silhouette, 1 = normal, 1.5 = bright
	Blur       *float64 `json:"blur,omitempty"`       // px
}

// CutsceneBottomDeckRect defines freeform normalized % bounds for the bottom deck.
type CutsceneBottomDeckRect struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

// CutsceneStageLayer represents a freeform positioned character, prop, or VFX layer on the 16:9 stage.
type CutsceneStageLayer struct {
	ID           string                   `json:"id"`
	Kind         string                   `json:"kind"` // "character" | "prop" | "vfx"
	AssetURL     string                   `json:"asset_url"`
	PilotID      string                   `json:"pilot_id,omitempty"`
	Emote        string                   `json:"emote,omitempty"`
	X            float64                  `json:"x"`         // normalized 0..100%
	Y            float64                  `json:"y"`         // normalized 0..100%
	Scale        float64                  `json:"scale"`     // default 1.0
	Rotation     float64                  `json:"rotation"`  // degrees, default 0
	FlipX        bool                     `json:"flip_x"`
	Opacity      float64                  `json:"opacity"`   // 0..1, default 1
	ZIndex       int                      `json:"z_index"`
	BlendMode    string                   `json:"blend_mode"` // "normal" | "screen" | "add"
	Aura         *CutsceneSpriteAuraStyle `json:"aura,omitempty"`
	Outline      *CutsceneSpriteAuraStyle `json:"outline,omitempty"`
	Locked       bool                     `json:"locked,omitempty"`
	Hidden       bool                     `json:"hidden,omitempty"`
	TrackID      string                   `json:"track_id,omitempty"`
	Enter        string                   `json:"enter,omitempty"` // "none" | "fade" | "slide_left" | "slide_right" | "zoom_punch"
	EnterDelayMs *int                     `json:"enter_delay_ms,omitempty"`
	Idle         string                   `json:"idle,omitempty"` // "none" | "hover_float" | "hologram_flicker" | "pulse"
	Filter       *CutsceneLayerFilter     `json:"filter,omitempty"`
}

// CutsceneBubbleTail defines an optional directional speech/thought tail anchored to a normalized stage coordinate.
type CutsceneBubbleTail struct {
	Enabled bool    `json:"enabled"`
	TipX    float64 `json:"tip_x"` // normalized 0..100%
	TipY    float64 `json:"tip_y"` // normalized 0..100%
}

// CutsceneSpeechBubble represents a freeform comic/tactical speech bubble on the 16:9 stage.
type CutsceneSpeechBubble struct {
	ID             string             `json:"id"`
	Text           string             `json:"text"`
	SpeakerLabel   string             `json:"speaker_label,omitempty"`
	X              float64            `json:"x"`         // normalized 0..100%
	Y              float64            `json:"y"`         // normalized 0..100%
	MaxWidth       float64            `json:"max_width"` // normalized %, default 28
	ZIndex         int                `json:"z_index"`
	Style          string             `json:"style"` // "standard" | "shout" | "comms" | "thought" | "narration_tag"
	Tail           CutsceneBubbleTail `json:"tail"`
	MinHeight      *float64           `json:"min_height,omitempty"`
	FontScale      *float64           `json:"font_scale,omitempty"`
	Rotation       *float64           `json:"rotation,omitempty"`
	BgOpacity      *float64           `json:"bg_opacity,omitempty"`
	SpeakerLayerID string             `json:"speaker_layer_id,omitempty"`
}

// CutsceneBottomDeck controls the optional lower-third overlay strip on a beat.
type CutsceneBottomDeck struct {
	Mode      string                  `json:"mode"`             // "monologue" | "datadoc" | "hidden"
	Header    string                  `json:"header,omitempty"` // e.g., "INTERCEPT // LOG 04" for datadoc mode
	Body      string                  `json:"body,omitempty"`
	Freeform  bool                    `json:"freeform,omitempty"`
	Rect      *CutsceneBottomDeckRect `json:"rect,omitempty"`
	FontScale *float64                `json:"font_scale,omitempty"`
}

// CutsceneBeat mirrors a row in public.cutscene_beats.
// Legacy speaker/backdrop fields are preserved alongside optional freeform studio fields.
type CutsceneBeat struct {
	ID               int                    `json:"id"`
	CutsceneID       int                    `json:"cutsceneId"`
	BeatOrder        int                    `json:"beatOrder"`
	LeftCharacterID  *int                   `json:"leftCharacterId"`
	LeftExpression   string                 `json:"leftExpression"`
	RightCharacterID *int                   `json:"rightCharacterId"`
	RightExpression  string                 `json:"rightExpression"`
	ActiveSide       string                 `json:"activeSide"` // "left" | "right"
	DialogueText     string                 `json:"dialogueText"`
	AudioPath        string                 `json:"audioPath"`
	StageCueJSON     json.RawMessage        `json:"stageCueJson"`
	Layers           []CutsceneStageLayer   `json:"layers,omitempty"`
	Bubbles          []CutsceneSpeechBubble `json:"bubbles,omitempty"`
	BottomDeck       *CutsceneBottomDeck    `json:"bottom_deck,omitempty"`
}

// Cutscene mirrors a row in public.cutscenes with ordered beats hydrated.
type Cutscene struct {
	ID                  int            `json:"id"`
	Slug                string         `json:"slug"`
	Title               string         `json:"title"`
	DefaultBackdropPath string         `json:"defaultBackdropPath"`
	MusicTrack          string         `json:"musicTrack"`
	Beats               []CutsceneBeat `json:"beats"`
	DraftMeta
	CreatedAt           time.Time      `json:"createdAt,omitempty"`
	UpdatedAt           time.Time      `json:"updatedAt,omitempty"`
}

// TelemetryBark mirrors a row in public.telemetry_barks.
type TelemetryBark struct {
	ID            int       `json:"id"`
	CommanderID   *int      `json:"commanderId"`
	FactionID     *int      `json:"factionId"`
	TriggerKey    string    `json:"triggerKey"`
	ExpressionTag string    `json:"expressionTag"`
	LineText      string    `json:"lineText"`
	AudioPath     string    `json:"audioPath"`
	Priority      int16     `json:"priority"`
	CooldownSec   int       `json:"cooldownSec"`
	OncePerMatch  bool      `json:"oncePerMatch"`
	CreatedAt     time.Time `json:"createdAt,omitempty"`
	UpdatedAt     time.Time `json:"updatedAt,omitempty"`
}

// MissionOverrides holds typed optional per-mission gameplay overrides parsed from mission_overrides_json.
type MissionOverrides struct {
	AIDifficulty                 string `json:"aiDifficulty,omitempty"` // "recruit" | "tactician" | "corsair"
	StartingResource             *int32 `json:"startingResource,omitempty"`
	MaxResourceMeter             *int32 `json:"maxResourceMeter,omitempty"`
	MatchTimeLimitSec            *int   `json:"matchTimeLimitSec,omitempty"`
	EnableCapitalVictory         *bool  `json:"enableCapitalVictory,omitempty"`
	EnableBaseDestructionVictory *bool  `json:"enableBaseDestructionVictory,omitempty"`
	PassiveCapitalPerSec         *int32 `json:"passiveCapitalPerSec,omitempty"`
	BattleMusicTrack             string `json:"battleMusicTrack,omitempty"`
}

// CampaignMission mirrors a row in public.campaign_missions.
type CampaignMission struct {
	ID                      int                    `json:"id"`
	CampaignID              int                    `json:"campaignId"`
	MissionOrder            int                    `json:"missionOrder"`
	Title                   string                 `json:"title"`
	BriefingText            string                 `json:"briefingText"`
	MapID                   *int                   `json:"mapId"`
	RulesetID               *int                   `json:"rulesetId"`
	EnemyCommanderID        *int                   `json:"enemyCommanderId"`
	PreCutsceneID           *int                   `json:"preCutsceneId"`
	PostCutsceneID          *int                   `json:"postCutsceneId"`
	AllowedUnitClassIDs     []string               `json:"allowedUnitClassIds"`
	RewardUnitClassIDs      []string               `json:"rewardUnitClassIds"`
	RewardPackSlug          string                 `json:"rewardPackSlug,omitempty"`
	RewardPackCount         int                    `json:"rewardPackCount"`
	RewardCraftingResources CraftingResourceBundle `json:"rewardCraftingResources"`
	MissionOverridesJSON    json.RawMessage        `json:"missionOverridesJson"`
	IsDraft                 bool                   `json:"isDraft,omitempty"`
	DraftMeta
	CreatedAt               time.Time              `json:"createdAt,omitempty"`
	UpdatedAt               time.Time              `json:"updatedAt,omitempty"`
}

// UnpublishedDependency describes a referenced map/pilot/cutscene that is still a draft when publishing a mission.
type UnpublishedDependency struct {
	Type           string `json:"type"` // "map" | "pilot" | "cutscene"
	ID             int    `json:"id"`
	Label          string `json:"label"`
	AuthorUsername string `json:"authorUsername,omitempty"`
}

// ParseOverrides parses MissionOverridesJSON into a typed MissionOverrides struct.
func (m CampaignMission) ParseOverrides() MissionOverrides {
	var ov MissionOverrides
	if len(m.MissionOverridesJSON) > 0 {
		_ = json.Unmarshal(m.MissionOverridesJSON, &ov)
	}
	return ov
}

// Campaign mirrors a row in public.campaigns with ordered missions hydrated.
type Campaign struct {
	ID          int               `json:"id"`
	Slug        string            `json:"slug"`
	Title       string            `json:"title"`
	Description string            `json:"description"`
	IsOpenBeta  bool              `json:"isOpenBeta"`
	Missions    []CampaignMission `json:"missions"`
	CreatedAt   time.Time         `json:"createdAt,omitempty"`
	UpdatedAt   time.Time         `json:"updatedAt,omitempty"`
}

// PlayerMissionProgress mirrors a row in public.player_mission_progress.
type PlayerMissionProgress struct {
	PlayerID      int             `json:"playerId"`
	MissionID     int             `json:"missionId"`
	CompletedAt   time.Time       `json:"completedAt"`
	BestScoreJSON json.RawMessage `json:"bestScoreJson"`
}

// PlayerUnlockedClass mirrors a row in public.player_unlocked_classes.
type PlayerUnlockedClass struct {
	PlayerID        int       `json:"playerId"`
	UnitClassID     string    `json:"unitClassId"`
	UnlockedAt      time.Time `json:"unlockedAt"`
	SourceMissionID *int      `json:"sourceMissionId"`
}

// MissionBestScore records summary combat metrics for a campaign victory.
type MissionBestScore struct {
	ElapsedSec     int    `json:"elapsedSec"`
	Kills          int    `json:"kills"`
	Losses         int    `json:"losses"`
	TotalHarvested int    `json:"totalHarvested"`
	TotalStolen    int    `json:"totalStolen"`
	WinReason      string `json:"winReason"`
}

// CompleteMissionResult is returned when a player clears a campaign mission.
type CompleteMissionResult struct {
	MissionID            int                    `json:"missionId"`
	Victory              bool                   `json:"victory"`
	AlreadyCompleted     bool                   `json:"alreadyCompleted"`
	NewlyUnlockedClasses []string               `json:"newlyUnlockedClasses"`
	AllUnlockedClasses   []string               `json:"allUnlockedClasses"`
	GrantedPackSlug      string                 `json:"grantedPackSlug,omitempty"`
	GrantedPackCount     int                    `json:"grantedPackCount"`
	GrantedResources     CraftingResourceBundle `json:"grantedResources"`
	Score                MissionBestScore       `json:"score"`
}

// PlayerCampaignLoadout mirrors a row in public.player_campaign_loadouts (5 slots per campaign per account).
type PlayerCampaignLoadout struct {
	LoadoutID       int            `json:"loadoutId"`
	PlayerID        int            `json:"playerId"`
	CampaignID      int            `json:"campaignId"`
	SlotIndex       int            `json:"slotIndex"`
	Name            string         `json:"name"`
	FlagshipPilotID int            `json:"flagshipPilotId,omitempty"`
	Squads          []SPASquadComp `json:"squads"`
	UpdatedAt       time.Time      `json:"updatedAt,omitempty"`
}

// CampaignRuntimeSnapshot bundles player-visible campaign definitions, cutscenes, cast, progress, and saved campaign loadouts.
type CampaignRuntimeSnapshot struct {
	Campaigns        []Campaign              `json:"campaigns"`
	Characters       []NarrativeCharacter    `json:"characters"`
	Cutscenes        []Cutscene              `json:"cutscenes"`
	Progress         []PlayerMissionProgress `json:"progress"`
	UnlockedClasses  []PlayerUnlockedClass   `json:"unlockedClasses"`
	CampaignLoadouts []PlayerCampaignLoadout `json:"campaignLoadouts"`
}

// CampaignAdminSnapshot bundles all narrative & campaign authoring tables for the studio builder.
type CampaignAdminSnapshot struct {
	Campaigns  []Campaign           `json:"campaigns"`
	Characters []NarrativeCharacter `json:"characters"`
	Cutscenes  []Cutscene           `json:"cutscenes"`
	Barks      []TelemetryBark      `json:"barks"`
}

// NarrativeAsset mirrors a row in public.narrative_assets.
type NarrativeAsset struct {
	ID            int       `json:"id"`
	Category      string    `json:"category"` // "portrait" | "backdrop" | "voice" | "music"
	Label         string    `json:"label"`
	Slug          string    `json:"slug"`
	FilePath      string    `json:"filePath"`
	ThumbnailPath string    `json:"thumbnailPath,omitempty"`
	MimeType      string    `json:"mimeType"`
	FileSizeBytes int64     `json:"fileSizeBytes"`
	DurationMs    *int      `json:"durationMs"`
	Tags          []string  `json:"tags"`
	DraftMeta
	CreatedAt     time.Time `json:"createdAt"`
}

// NarrativeAssetReference describes one narrative DB row currently referencing an asset file_path.
type NarrativeAssetReference struct {
	Table string `json:"table"`
	ID    int    `json:"id"`
	Label string `json:"label"`
}

// SfxCueBinding maps a semantic UI/combat SFX cue key (e.g. "ui.click", "combat.laser")
// to an uploaded narrative_assets row (category = "sfx").
type SfxCueBinding struct {
	CueKey      string    `json:"cueKey"`
	AssetID     int       `json:"assetId"`
	FilePath    string    `json:"filePath"`
	Gain        float64   `json:"gain"`
	PitchJitter float64   `json:"pitchJitter"`
	UpdatedAt   time.Time `json:"updatedAt"`
}
