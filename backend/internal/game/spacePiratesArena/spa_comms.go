package spacePiratesArena

import (
	"log"
	"math/rand"
	"sort"
	"strings"
	"unicode"

	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

const (
	commsEventTTLTicks      = 30 // ~500ms at 60Hz; clients deduplicate by event_id
	defaultGlobalCommsCD    = 6 * TickRateHz
	defaultCommanderCommsCD = 8 * TickRateHz
)

// CommsEvent represents one active mid-battle radio bark serialized into SPAServerState.comms_events.
type CommsEvent struct {
	EventID       uint64
	TriggerKey    string
	CharacterID   int32
	ExpressionTag string
	DialogueText  string
	AudioPath     string
	Priority      int16
	DurationMs    uint32
	CharacterName string
	FrameStyle    string
	PortraitPath  string
	Side          string // "ally" | "enemy"
	FramingJSON   string
	ExpiresAtTick uint64
}

// BarkArbiter evaluates semantic telemetry hooks against an immutable in-memory pool of barks & cast.
// It runs purely in memory during the 60Hz tick loop so combat is never blocked by DB I/O.
type BarkArbiter struct {
	barks           []models.TelemetryBark
	charsByID       map[int]models.NarrativeCharacter
	charsBySlug     map[string]models.NarrativeCharacter
	charsByFaction  map[int]models.NarrativeCharacter
	cmdToCharID     map[int]int
	charToCmdID     map[int]int
	cmdToFactionID  map[int]int
	cmdsByID        map[int]models.SPAAICommander
	defaultAllyChar *models.NarrativeCharacter

	// Per-match dynamic cooldown & once_per_match state
	lastGlobalTick        uint64
	lastGlobalPriority    int16
	lastCommanderTick     map[int]uint64 // commanderID (0 = ally XO) -> tick
	lastCommanderPriority map[int]int16  // commanderID (0 = ally XO) -> priority
	lastBarkTick          map[int]uint64 // barkID -> tick
	firedOnce             map[int]bool   // barkID -> fired
}

// NewBarkArbiter builds a match-local BarkArbiter from immutable narrative/lore snapshots.
func NewBarkArbiter(
	barks []models.TelemetryBark,
	characters []models.NarrativeCharacter,
	commanders []models.SPAAICommander,
) *BarkArbiter {
	return NewBarkArbiterWithFleetCommanders(barks, characters, commanders, models.PilotCatalogSnapshot{}, nil)
}

// NewBarkArbiterWithFleetCommanders builds a match-local BarkArbiter hydrated with Unified Fleet
// Commanders (spa_pilots where is_fleet_commander = true) plus any legacy SPAAICommander entries.
func NewBarkArbiterWithFleetCommanders(
	barks []models.TelemetryBark,
	characters []models.NarrativeCharacter,
	legacyCommanders []models.SPAAICommander,
	pilotCat models.PilotCatalogSnapshot,
	nations []models.LoreNation,
) *BarkArbiter {
	nationIDByKey := make(map[string]int, len(nations))
	for _, n := range nations {
		key := strings.ToLower(strings.TrimSpace(n.NationKey))
		if key != "" && n.NationID > 0 {
			nationIDByKey[key] = n.NationID
		}
	}

	// Collect Unified Fleet Commanders deterministically by PilotID; append legacy commanders if not shadowed.
	type commanderEntry struct {
		cmd  models.SPAAICommander
		slug string
	}
	entries := make([]commanderEntry, 0, len(legacyCommanders)+8)
	seenCmdIDs := make(map[int]bool, len(legacyCommanders)+8)

	fcPilots := make([]models.PilotProfile, 0, 8)
	for _, p := range pilotCat.PilotsByID {
		if p.IsEnabled && p.IsFleetCommander {
			fcPilots = append(fcPilots, p)
		}
	}
	sort.Slice(fcPilots, func(i, j int) bool {
		return fcPilots[i].PilotID < fcPilots[j].PilotID
	})
	for _, p := range fcPilots {
		rank := pilotCat.RanksBySlug[p.RankSlug]
		nationID := nationIDByKey[strings.ToLower(strings.TrimSpace(p.FactionSlug))]
		cmd := models.SPAAICommander{
			CommanderID:     p.PilotID,
			Name:            p.Name,
			Callsign:        p.Callsign,
			Bio:             p.Bio,
			PortraitPath:    p.PortraitAssetKey,
			PortraitFraming: p.PortraitFraming,
			IsEnabled:       true,
			RankOrder:       int(rank.RankOrder),
			RankTitle:       rank.DisplayName,
			RankAbbr:        rank.Abbreviation,
			NationID:        nationID,
			CosmeticKitID:   p.CosmeticKitID,
			CosmeticKitWireID: p.CosmeticKitWireID,
		}
		entries = append(entries, commanderEntry{cmd: cmd, slug: strings.ToLower(strings.TrimSpace(p.Slug))})
		seenCmdIDs[p.PilotID] = true
	}
	for _, cmd := range legacyCommanders {
		if seenCmdIDs[cmd.CommanderID] {
			continue
		}
		entries = append(entries, commanderEntry{cmd: cmd})
		seenCmdIDs[cmd.CommanderID] = true
	}

	a := &BarkArbiter{
		barks:                 append([]models.TelemetryBark(nil), barks...),
		charsByID:             make(map[int]models.NarrativeCharacter, len(characters)),
		charsBySlug:           make(map[string]models.NarrativeCharacter, len(characters)),
		charsByFaction:        make(map[int]models.NarrativeCharacter, len(characters)),
		cmdToCharID:           make(map[int]int, len(entries)),
		charToCmdID:           make(map[int]int, len(characters)),
		cmdToFactionID:        make(map[int]int, len(entries)),
		cmdsByID:              make(map[int]models.SPAAICommander, len(entries)),
		lastCommanderTick:     make(map[int]uint64),
		lastCommanderPriority: make(map[int]int16),
		lastBarkTick:          make(map[int]uint64),
		firedOnce:             make(map[int]bool),
	}

	for _, c := range characters {
		a.charsByID[c.ID] = c
		a.charsBySlug[strings.ToLower(c.Slug)] = c
		if c.FactionID == nil && a.defaultAllyChar == nil {
			cp := c
			a.defaultAllyChar = &cp
		}
		if c.FactionID != nil {
			if _, exists := a.charsByFaction[*c.FactionID]; !exists {
				a.charsByFaction[*c.FactionID] = c
			}
		}
	}

	// Link Unified Fleet Commanders (and legacy AI commanders) to matching NarrativeCharacters by slug / name
	for _, entry := range entries {
		cmd := entry.cmd
		a.cmdsByID[cmd.CommanderID] = cmd
		if cmd.NationID > 0 {
			a.cmdToFactionID[cmd.CommanderID] = cmd.NationID
		}
		if entry.slug != "" {
			if ch, ok := a.charsBySlug[entry.slug]; ok {
				a.cmdToCharID[cmd.CommanderID] = ch.ID
				if _, exists := a.charToCmdID[ch.ID]; !exists {
					a.charToCmdID[ch.ID] = cmd.CommanderID
				}
				continue
			}
		}
		cmdNorm := strings.ToLower(strings.TrimSpace(cmd.Name))
		if cmdNorm == "" {
			continue
		}
		cmdSlug := strings.ReplaceAll(cmdNorm, " ", "_")
		if ch, ok := a.charsBySlug[cmdSlug]; ok {
			a.cmdToCharID[cmd.CommanderID] = ch.ID
			if _, exists := a.charToCmdID[ch.ID]; !exists {
				a.charToCmdID[ch.ID] = cmd.CommanderID
			}
			continue
		}
		// 1) Exact lowercased name match first
		matched := false
		for _, ch := range characters {
			if strings.ToLower(strings.TrimSpace(ch.Name)) == cmdNorm {
				a.cmdToCharID[cmd.CommanderID] = ch.ID
				if _, exists := a.charToCmdID[ch.ID]; !exists {
					a.charToCmdID[ch.ID] = cmd.CommanderID
				}
				matched = true
				break
			}
		}
		if matched {
			continue
		}
		// 2) Whole-word token subsequence match (prevents short names mis-mapping onto unrelated characters)
		cmdTokens := tokenizeNameWords(cmdNorm)
		if len(cmdTokens) == 0 {
			continue
		}
		for _, ch := range characters {
			if hasWholeWordTokenSequence(tokenizeNameWords(ch.Name), cmdTokens) {
				a.cmdToCharID[cmd.CommanderID] = ch.ID
				if _, exists := a.charToCmdID[ch.ID]; !exists {
					a.charToCmdID[ch.ID] = cmd.CommanderID
				}
				break
			}
		}
	}

	return a
}

func tokenizeNameWords(s string) []string {
	return strings.FieldsFunc(strings.ToLower(s), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
}

func hasWholeWordTokenSequence(haystack, needle []string) bool {
	if len(needle) == 0 || len(needle) > len(haystack) {
		return false
	}
	for i := 0; i <= len(haystack)-len(needle); i++ {
		ok := true
		for j := range needle {
			if haystack[i+j] != needle[j] {
				ok = false
				break
			}
		}
		if ok {
			return true
		}
	}
	return false
}

// Reset clears per-match cooldown and once_per_match trackers for a fresh round.
func (a *BarkArbiter) Reset() {
	if a == nil {
		return
	}
	a.lastGlobalTick = 0
	a.lastGlobalPriority = 0
	a.lastCommanderTick = make(map[int]uint64)
	a.lastCommanderPriority = make(map[int]int16)
	a.lastBarkTick = make(map[int]uint64)
	a.firedOnce = make(map[int]bool)
}

// ResolveCharacterIDForCommander returns the NarrativeCharacter ID linked to commanderID, or 0 if unmapped.
func (a *BarkArbiter) ResolveCharacterIDForCommander(commanderID int) int {
	if a == nil || commanderID <= 0 {
		return 0
	}
	return a.cmdToCharID[commanderID]
}

// ResolveCommanderIDForCharacter returns the AI Commander ID linked to characterID, or 0 if unmapped.
func (a *BarkArbiter) ResolveCommanderIDForCharacter(characterID int) int {
	if a == nil || characterID <= 0 {
		return 0
	}
	return a.charToCmdID[characterID]
}

// Evaluate filters candidate barks for triggerKey + commander/faction, enforces priority,
// once_per_match, and global/per-commander/per-bark cooldowns, and returns a CommsEvent if selected.
func (a *BarkArbiter) Evaluate(
	triggerKey string,
	commanderID int,
	factionID int,
	preferAlly bool,
	currentTick uint64,
) (CommsEvent, bool) {
	return a.EvaluateForIdentity(triggerKey, commanderID, 0, factionID, preferAlly, currentTick)
}

// EvaluateForIdentity evaluates barks recognizing an explicit characterID (including a human seat's
// chosen character identity from the roster) alongside optional commander/faction specificity.
func (a *BarkArbiter) EvaluateForIdentity(
	triggerKey string,
	commanderID int,
	characterID int,
	factionID int,
	preferAlly bool,
	currentTick uint64,
) (CommsEvent, bool) {
	if a == nil || len(a.barks) == 0 || triggerKey == "" {
		return CommsEvent{}, false
	}

	var explicitChar *models.NarrativeCharacter
	if characterID > 0 {
		if found, ok := a.charsByID[characterID]; ok {
			cp := found
			explicitChar = &cp
			if commanderID <= 0 {
				commanderID = a.charToCmdID[characterID]
			}
			if factionID <= 0 && cp.FactionID != nil {
				factionID = *cp.FactionID
			}
		}
	}
	if factionID <= 0 && commanderID > 0 {
		factionID = a.cmdToFactionID[commanderID]
	}

	// Gather eligible candidates matching trigger_key & commander/faction/character scope
	type scoredCand struct {
		bark        models.TelemetryBark
		specificity int // 3 = exact commander/character match, 2 = faction match, 1 = generic/ally XO
	}
	candidates := make([]scoredCand, 0, 8)
	hasExplicitIdentity := explicitChar != nil || commanderID > 0

	for _, bk := range a.barks {
		if bk.TriggerKey != triggerKey {
			continue
		}
		if bk.OncePerMatch && a.firedOnce[bk.ID] {
			continue
		}
		if lastTick, ok := a.lastBarkTick[bk.ID]; ok && bk.CooldownSec > 0 {
			if currentTick < lastTick+uint64(bk.CooldownSec)*TickRateHz {
				continue
			}
		}

		spec := 0
		if preferAlly {
			if hasExplicitIdentity && commanderID > 0 && bk.CommanderID != nil && *bk.CommanderID == commanderID {
				spec = 3
			} else if hasExplicitIdentity && factionID > 0 && bk.CommanderID == nil && bk.FactionID != nil && *bk.FactionID == factionID {
				spec = 2
			} else if bk.CommanderID == nil && bk.FactionID == nil {
				if hasExplicitIdentity {
					spec = 1
				} else {
					spec = 3
				}
			} else {
				continue
			}
		} else {
			switch {
			case bk.CommanderID != nil && commanderID > 0 && *bk.CommanderID == commanderID:
				spec = 3
			case bk.CommanderID == nil && bk.FactionID != nil && factionID > 0 && *bk.FactionID == factionID:
				spec = 2
			case commanderID <= 0 && bk.CommanderID == nil && bk.FactionID == nil:
				spec = 1
			default:
				continue
			}
		}
		candidates = append(candidates, scoredCand{bark: bk, specificity: spec})
	}

	if len(candidates) == 0 {
		return CommsEvent{}, false
	}

	// Pick highest (priority, specificity); break ties randomly
	bestPriority := int16(-32768)
	bestSpec := -1
	tied := make([]models.TelemetryBark, 0, len(candidates))
	for _, c := range candidates {
		if c.bark.Priority > bestPriority || (c.bark.Priority == bestPriority && c.specificity > bestSpec) {
			bestPriority = c.bark.Priority
			bestSpec = c.specificity
			tied = tied[:0]
			tied = append(tied, c.bark)
		} else if c.bark.Priority == bestPriority && c.specificity == bestSpec {
			tied = append(tied, c.bark)
		}
	}
	chosen := tied[0]
	if len(tied) > 1 {
		chosen = tied[rand.Intn(len(tied))]
	}

	// Global cooldown enforcement (higher priority by >= 15 may preempt within global window)
	if a.lastGlobalTick > 0 && currentTick < a.lastGlobalTick+defaultGlobalCommsCD {
		if chosen.Priority < a.lastGlobalPriority+15 {
			return CommsEvent{}, false
		}
	}

	// Per-commander cooldown enforcement (0 = ally XO channel, negative characterID for human-only characters)
	chanKey := 0
	if chosen.CommanderID != nil {
		chanKey = *chosen.CommanderID
	} else if !preferAlly && commanderID > 0 {
		chanKey = commanderID
	} else if preferAlly && characterID > 0 {
		chanKey = -characterID
	}
	if lastCmdTick, ok := a.lastCommanderTick[chanKey]; ok && currentTick < lastCmdTick+defaultCommanderCommsCD {
		if chosen.Priority < a.lastCommanderPriority[chanKey]+20 {
			return CommsEvent{}, false
		}
	}

	// Commit cooldowns & once_per_match state
	a.lastGlobalTick = currentTick
	a.lastGlobalPriority = chosen.Priority
	a.lastCommanderTick[chanKey] = currentTick
	a.lastCommanderPriority[chanKey] = chosen.Priority
	a.lastBarkTick[chosen.ID] = currentTick
	if chosen.OncePerMatch {
		a.firedOnce[chosen.ID] = true
	}

	// Resolve active commander record (if any) for decoupled Lore portrait fallback
	resolvedCmdID := commanderID
	if chosen.CommanderID != nil {
		resolvedCmdID = *chosen.CommanderID
	}
	var matchedCmd *models.SPAAICommander
	if resolvedCmdID > 0 {
		if c, ok := a.cmdsByID[resolvedCmdID]; ok {
			cp := c
			matchedCmd = &cp
		}
	}

	// Resolve character metadata (name, frame_style, expression portrait sprite)
	side := "ally"
	var ch *models.NarrativeCharacter
	if preferAlly {
		side = "ally"
		if explicitChar != nil {
			ch = explicitChar
		} else if chosen.CommanderID != nil {
			if cid, ok := a.cmdToCharID[*chosen.CommanderID]; ok {
				if found, ok2 := a.charsByID[cid]; ok2 {
					cp := found
					ch = &cp
				}
			}
		}
		if ch == nil && chosen.CommanderID == nil && a.defaultAllyChar != nil {
			ch = a.defaultAllyChar
		}
	} else {
		if chosen.CommanderID != nil {
			side = "enemy"
			if cid, ok := a.cmdToCharID[*chosen.CommanderID]; ok {
				if found, ok2 := a.charsByID[cid]; ok2 {
					cp := found
					ch = &cp
				}
			}
		} else if commanderID > 0 && chosen.FactionID != nil {
			side = "enemy"
			if cid, ok := a.cmdToCharID[commanderID]; ok {
				if found, ok2 := a.charsByID[cid]; ok2 {
					cp := found
					ch = &cp
				}
			}
		}
		if ch == nil && explicitChar != nil {
			side = "enemy"
			ch = explicitChar
		}
		// Prefer decoupled Lore commander portrait over generic faction/ally fallback
		if ch == nil && matchedCmd != nil && matchedCmd.PortraitPath != "" {
			side = "enemy"
		} else {
			if ch == nil && chosen.FactionID != nil {
				side = "enemy"
				if found, ok := a.charsByFaction[*chosen.FactionID]; ok {
					cp := found
					ch = &cp
				}
			}
			if ch == nil && a.defaultAllyChar != nil {
				side = "ally"
				ch = a.defaultAllyChar
			}
		}
	}

	ev := CommsEvent{
		TriggerKey:    chosen.TriggerKey,
		ExpressionTag: chosen.ExpressionTag,
		DialogueText:  chosen.LineText,
		AudioPath:     chosen.AudioPath,
		Priority:      chosen.Priority,
		DurationMs:    estimateCommsDurationMs(chosen.LineText),
		FrameStyle:    "corsair",
		Side:          side,
	}
	if ch != nil {
		ev.CharacterID = int32(ch.ID)
		ev.CharacterName = ch.Name
		ev.FrameStyle = ch.FrameStyle
		ev.PortraitPath, ev.FramingJSON = resolveCharacterPortraitAndFraming(*ch, chosen.ExpressionTag)
		if ev.PortraitPath == "" && matchedCmd != nil && matchedCmd.PortraitPath != "" {
			ev.PortraitPath = matchedCmd.PortraitPath
			if ev.FramingJSON == "" && len(matchedCmd.PortraitFraming) > 2 {
				ev.FramingJSON = string(matchedCmd.PortraitFraming)
			}
		}
	} else if matchedCmd != nil {
		ev.CharacterName = matchedCmd.DisplayLabel()
		ev.PortraitPath = matchedCmd.PortraitPath
		if len(matchedCmd.PortraitFraming) > 2 {
			ev.FramingJSON = string(matchedCmd.PortraitFraming)
		}
	}
	return ev, true
}

func resolveCharacterPortraitAndFraming(ch models.NarrativeCharacter, exprTag string) (string, string) {
	want := strings.ToLower(strings.TrimSpace(exprTag))
	var neutralExpr *models.NarrativeExpression
	for i := range ch.Expressions {
		e := &ch.Expressions[i]
		tag := strings.ToLower(strings.TrimSpace(e.ExpressionTag))
		if tag == want && e.SpritePath != "" {
			return e.SpritePath, string(e.FramingJSON)
		}
		if tag == "neutral" && e.SpritePath != "" {
			neutralExpr = e
		}
	}
	if neutralExpr != nil {
		return neutralExpr.SpritePath, string(neutralExpr.FramingJSON)
	}
	if len(ch.Expressions) > 0 && ch.Expressions[0].SpritePath != "" {
		return ch.Expressions[0].SpritePath, string(ch.Expressions[0].FramingJSON)
	}
	basePath := strings.TrimSpace(ch.PortraitBasePath)
	if basePath != "" {
		lower := strings.ToLower(basePath)
		if strings.HasSuffix(lower, ".png") || strings.HasSuffix(lower, ".webp") ||
			strings.HasSuffix(lower, ".jpg") || strings.HasSuffix(lower, ".jpeg") ||
			strings.HasSuffix(lower, ".svg") {
			return basePath, ""
		}
	}
	return "", ""
}

func estimateCommsDurationMs(text string) uint32 {
	words := len(strings.Fields(text))
	ms := 2200 + words*260
	if ms < 3000 {
		ms = 3000
	}
	if ms > 7500 {
		ms = 7500
	}
	return uint32(ms)
}

func parseAIDifficultyString(raw string) SpacePiratesArena.AIDifficulty {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "recruit", "easy":
		return SpacePiratesArena.AIDifficultyRecruit
	case "corsair", "hard":
		return SpacePiratesArena.AIDifficultyCorsair
	default:
		return SpacePiratesArena.AIDifficultyTactician
	}
}

// CreateCampaignRoom spawns and configures an authoritative ArenaRoom bound to a campaign_missions row.
func CreateCampaignRoom(
	roomID string,
	playerID int,
	mission models.CampaignMission,
	customLoadout *models.SPAPlayerLoadout,
) *ArenaRoom {
	cfg := db.SnapshotSPAConfig()
	if mission.RulesetID != nil && *mission.RulesetID > 0 {
		if rs, ok := db.GetSPARulesetByID(*mission.RulesetID); ok {
			cfg.Ruleset = rs
		}
	}

	ov := mission.ParseOverrides()
	if ov.StartingResource != nil && *ov.StartingResource > 0 {
		cfg.Ruleset.StartingResource = *ov.StartingResource
	}
	if ov.MaxResourceMeter != nil && *ov.MaxResourceMeter >= cfg.Ruleset.StartingResource {
		cfg.Ruleset.MaxResourceMeter = *ov.MaxResourceMeter
	}
	if ov.MatchTimeLimitSec != nil && *ov.MatchTimeLimitSec >= 0 {
		cfg.Ruleset.MatchTimeLimitSec = *ov.MatchTimeLimitSec
	}
	if ov.EnableCapitalVictory != nil {
		cfg.Ruleset.EnableCapitalVictory = *ov.EnableCapitalVictory
	}
	if ov.EnableBaseDestructionVictory != nil {
		cfg.Ruleset.EnableBaseDestructionVictory = *ov.EnableBaseDestructionVictory
	}
	if ov.PassiveCapitalPerSec != nil && *ov.PassiveCapitalPerSec >= 0 {
		cfg.Ruleset.PassiveCapitalPerSec = *ov.PassiveCapitalPerSec
	}
	cfg.Ruleset.MinPlayersToStart = 2

	// Mirror campaign mission overrides onto the room's cloned GameModes so explicit
	// per-mode rules never mask per-mission campaign overrides.
	if len(cfg.GameModes) > 0 {
		modes := make([]models.SPAGameMode, len(cfg.GameModes))
		for i, m := range cfg.GameModes {
			mc := models.CloneSPAGameMode(m)
			if ov.StartingResource != nil && *ov.StartingResource > 0 {
				mc.Rules.StartingResource = *ov.StartingResource
			}
			if ov.MaxResourceMeter != nil && *ov.MaxResourceMeter >= cfg.Ruleset.StartingResource {
				mc.Rules.MaxResourceMeter = *ov.MaxResourceMeter
			}
			if ov.MatchTimeLimitSec != nil && *ov.MatchTimeLimitSec >= 0 {
				mc.Rules.MatchTimeLimitSec = *ov.MatchTimeLimitSec
			}
			if ov.EnableCapitalVictory != nil {
				mc.WinConditions.EnableCapitalVictory = *ov.EnableCapitalVictory
			}
			if ov.EnableBaseDestructionVictory != nil {
				mc.WinConditions.EnableBaseDestructionVictory = *ov.EnableBaseDestructionVictory
			}
			if ov.PassiveCapitalPerSec != nil && *ov.PassiveCapitalPerSec >= 0 {
				mc.Rules.PassiveCapitalPerSec = *ov.PassiveCapitalPerSec
			}
			mc.MinSeats = 2
			modes[i] = mc
		}
		cfg.GameModes = modes
	}

	mapID := cfg.Ruleset.DefaultArenaMapID
	if mission.MapID != nil && *mission.MapID > 0 {
		mapID = *mission.MapID
	}
	cfg.Ruleset.DefaultArenaMapID = mapID

	room := NewArenaRoom(roomID, "pve", cfg)
	room.mu.Lock()
	room.hostPlayerID = playerID
	room.campaignMission = &mission
	room.campaignMissionID = mission.ID
	room.campaignPlayerID = playerID
	if len(mission.AllowedUnitClassIDs) > 0 {
		allowed := make(map[string]bool, len(mission.AllowedUnitClassIDs))
		for _, cls := range mission.AllowedUnitClassIDs {
			cls = strings.TrimSpace(cls)
			if cls != "" {
				allowed[cls] = true
			}
		}
		room.campaignAllowedUnits = allowed
	}
	if customLoadout != nil {
		sanitized := room.sanitizeLoadoutForCampaignLocked(*customLoadout)
		room.campaignCustomLoadout = &sanitized
	}

	// Pre-configure 1v1 campaign arena seats on opposite cardinal bays:
	// Seat 0 (North = Human), Seat 1 (South = Mission Enemy Commander), Seats 2 & 3 (East/West = Closed)
	room.seats[2] = Seat{SeatIndex: 2, Kind: SpacePiratesArena.SeatKindClosed}
	room.seats[3] = Seat{SeatIndex: 3, Kind: SpacePiratesArena.SeatKindClosed}
	enemyCmdID := 0
	if mission.EnemyCommanderID != nil {
		enemyCmdID = *mission.EnemyCommanderID
	}
	// AI behavior is governed strictly by the Fleet Commander's doctrines, DeployProfile & FlagshipNavConfig (zero global difficulty).
	room.configureAISeatLocked(1, SpacePiratesArena.AIDifficultyTactician, "", enemyCmdID)
	room.seats[1].AIDifficulty = SpacePiratesArena.AIDifficultyTactician
	room.mu.Unlock()

	roomsMu.Lock()
	activeRooms[roomID] = room
	roomsMu.Unlock()

	go room.Run()
	log.Printf("🎬 Spawned Campaign Mission #%d (%q) room %q for player %d (map=%d, enemyCmd=%d)",
		mission.ID, mission.Title, roomID, playerID, mapID, enemyCmdID)
	return room
}

// GetCampaignRoomResult returns the recorded completion/unlock result for a finished campaign room.
func GetCampaignRoomResult(roomID string, playerID int) (*models.CompleteMissionResult, bool) {
	roomsMu.Lock()
	room, ok := activeRooms[roomID]
	roomsMu.Unlock()
	if !ok || room == nil {
		return nil, false
	}
	room.mu.Lock()
	defer room.mu.Unlock()
	if room.campaignPlayerID != 0 && room.campaignPlayerID != playerID {
		return nil, false
	}
	if room.campaignResult == nil {
		return nil, false
	}
	cp := *room.campaignResult
	cp.NewlyUnlockedClasses = make([]string, len(room.campaignResult.NewlyUnlockedClasses))
	copy(cp.NewlyUnlockedClasses, room.campaignResult.NewlyUnlockedClasses)
	cp.AllUnlockedClasses = make([]string, len(room.campaignResult.AllUnlockedClasses))
	copy(cp.AllUnlockedClasses, room.campaignResult.AllUnlockedClasses)
	return &cp, true
}
