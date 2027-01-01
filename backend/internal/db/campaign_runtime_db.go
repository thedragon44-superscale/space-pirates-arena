package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"sort"
	"strings"
	"sync"

	"space-pirates-arena-server/internal/models"
)

// CampaignDataCache holds thread-safe in-memory narrative & campaign authoring state from PostgreSQL.
type CampaignDataCache struct {
	Mu         sync.RWMutex
	Loaded     bool
	Characters []models.NarrativeCharacter
	Cutscenes  []models.Cutscene
	Barks      []models.TelemetryBark
	Campaigns  []models.Campaign
}

var CampaignCache = &CampaignDataCache{
	Characters: make([]models.NarrativeCharacter, 0),
	Cutscenes:  make([]models.Cutscene, 0),
	Barks:      make([]models.TelemetryBark, 0),
	Campaigns:  make([]models.Campaign, 0),
}

// LoadCampaignCache loads all campaign, cutscene, character, expression, and bark tables into memory.
func LoadCampaignCache() error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}

	// 1. Characters
	charRows, err := Conn.Query(`
		SELECT id, slug, name, faction_id, frame_style, voice_profile, portrait_base_path, created_at, updated_at
		FROM narrative_characters
		ORDER BY id ASC
	`)
	if err != nil {
		return fmt.Errorf("load narrative_characters (run migration 003): %w", err)
	}
	defer charRows.Close()

	chars := make([]models.NarrativeCharacter, 0)
	charIdxByID := make(map[int]int)
	for charRows.Next() {
		var c models.NarrativeCharacter
		var factionID sql.NullInt64
		if err := charRows.Scan(
			&c.ID, &c.Slug, &c.Name, &factionID, &c.FrameStyle, &c.VoiceProfile, &c.PortraitBasePath,
			&c.CreatedAt, &c.UpdatedAt,
		); err != nil {
			return fmt.Errorf("scan narrative_characters: %w", err)
		}
		if factionID.Valid {
			v := int(factionID.Int64)
			c.FactionID = &v
		}
		c.Expressions = make([]models.NarrativeExpression, 0)
		charIdxByID[c.ID] = len(chars)
		chars = append(chars, c)
	}
	if err := charRows.Err(); err != nil {
		return fmt.Errorf("iterate narrative_characters: %w", err)
	}

	// 2. Expressions
	exprRows, err := Conn.Query(`
		SELECT id, character_id, expression_tag, sprite_path, COALESCE(framing_json, '{}'::jsonb), created_at
		FROM narrative_expressions
		ORDER BY character_id ASC, expression_tag ASC
	`)
	if err != nil {
		return fmt.Errorf("load narrative_expressions: %w", err)
	}
	defer exprRows.Close()

	for exprRows.Next() {
		var e models.NarrativeExpression
		var framingRaw []byte
		if err := exprRows.Scan(&e.ID, &e.CharacterID, &e.ExpressionTag, &e.SpritePath, &framingRaw, &e.CreatedAt); err != nil {
			return fmt.Errorf("scan narrative_expressions: %w", err)
		}
		if len(framingRaw) == 0 {
			framingRaw = []byte("{}")
		}
		e.FramingJSON = json.RawMessage(append([]byte(nil), framingRaw...))
		if idx, ok := charIdxByID[e.CharacterID]; ok {
			chars[idx].Expressions = append(chars[idx].Expressions, e)
		}
	}
	if err := exprRows.Err(); err != nil {
		return fmt.Errorf("iterate narrative_expressions: %w", err)
	}

	// 3. Cutscenes
	csRows, err := Conn.Query(`
		SELECT c.id, c.slug, c.title, c.default_backdrop_path, c.music_track,
		       c.author_id, COALESCE(u.username, ''), c.is_published, c.is_sandbox_active, c.base_id,
		       c.created_at, c.updated_at
		FROM cutscenes c
		LEFT JOIN players u ON u.id = c.author_id
		ORDER BY c.id ASC
	`)
	if err != nil {
		return fmt.Errorf("load cutscenes: %w", err)
	}
	defer csRows.Close()

	cutscenes := make([]models.Cutscene, 0)
	csIdxByID := make(map[int]int)
	for csRows.Next() {
		var cs models.Cutscene
		var authorID, baseID sql.NullInt64
		if err := csRows.Scan(
			&cs.ID, &cs.Slug, &cs.Title, &cs.DefaultBackdropPath, &cs.MusicTrack,
			&authorID, &cs.AuthorUsername, &cs.IsPublished, &cs.IsSandboxActive, &baseID,
			&cs.CreatedAt, &cs.UpdatedAt,
		); err != nil {
			return fmt.Errorf("scan cutscenes: %w", err)
		}
		if authorID.Valid {
			v := int(authorID.Int64)
			cs.AuthorID = &v
		}
		if baseID.Valid {
			v := int(baseID.Int64)
			cs.BaseID = &v
		}
		cs.Beats = make([]models.CutsceneBeat, 0)
		csIdxByID[cs.ID] = len(cutscenes)
		cutscenes = append(cutscenes, cs)
	}
	if err := csRows.Err(); err != nil {
		return fmt.Errorf("iterate cutscenes: %w", err)
	}

	// 4. Cutscene Beats
	beatRows, err := Conn.Query(`
		SELECT id, cutscene_id, beat_order, left_character_id, left_expression,
		       right_character_id, right_expression, active_side, dialogue_text, audio_path, COALESCE(stage_cue_json, '{}'::jsonb)
		FROM cutscene_beats
		ORDER BY cutscene_id ASC, beat_order ASC
	`)
	if err != nil {
		return fmt.Errorf("load cutscene_beats: %w", err)
	}
	defer beatRows.Close()

	for beatRows.Next() {
		var b models.CutsceneBeat
		var leftID, rightID sql.NullInt64
		var cueRaw []byte
		if err := beatRows.Scan(
			&b.ID, &b.CutsceneID, &b.BeatOrder, &leftID, &b.LeftExpression,
			&rightID, &b.RightExpression, &b.ActiveSide, &b.DialogueText, &b.AudioPath, &cueRaw,
		); err != nil {
			return fmt.Errorf("scan cutscene_beats: %w", err)
		}
		if leftID.Valid {
			v := int(leftID.Int64)
			b.LeftCharacterID = &v
		}
		if rightID.Valid {
			v := int(rightID.Int64)
			b.RightCharacterID = &v
		}
		if len(cueRaw) == 0 {
			cueRaw = []byte("{}")
		}
		b.StageCueJSON = json.RawMessage(append([]byte(nil), cueRaw...))
		hydrateBeatStudioFields(&b)
		if idx, ok := csIdxByID[b.CutsceneID]; ok {
			cutscenes[idx].Beats = append(cutscenes[idx].Beats, b)
		}
	}
	if err := beatRows.Err(); err != nil {
		return fmt.Errorf("iterate cutscene_beats: %w", err)
	}

	// 5. Telemetry Barks
	barkRows, err := Conn.Query(`
		SELECT id, commander_id, faction_id, trigger_key, expression_tag, line_text, audio_path,
		       priority, cooldown_sec, once_per_match, created_at, updated_at
		FROM telemetry_barks
		ORDER BY trigger_key ASC, priority DESC, id ASC
	`)
	if err != nil {
		return fmt.Errorf("load telemetry_barks: %w", err)
	}
	defer barkRows.Close()

	barks := make([]models.TelemetryBark, 0)
	for barkRows.Next() {
		var bk models.TelemetryBark
		var cmdID, facID sql.NullInt64
		if err := barkRows.Scan(
			&bk.ID, &cmdID, &facID, &bk.TriggerKey, &bk.ExpressionTag, &bk.LineText, &bk.AudioPath,
			&bk.Priority, &bk.CooldownSec, &bk.OncePerMatch, &bk.CreatedAt, &bk.UpdatedAt,
		); err != nil {
			return fmt.Errorf("scan telemetry_barks: %w", err)
		}
		if cmdID.Valid {
			v := int(cmdID.Int64)
			bk.CommanderID = &v
		}
		if facID.Valid {
			v := int(facID.Int64)
			bk.FactionID = &v
		}
		barks = append(barks, bk)
	}
	if err := barkRows.Err(); err != nil {
		return fmt.Errorf("iterate telemetry_barks: %w", err)
	}

	// 6. Campaigns
	campRows, err := Conn.Query(`
		SELECT id, slug, title, description, is_open_beta, created_at, updated_at
		FROM campaigns
		ORDER BY is_open_beta DESC, id ASC
	`)
	if err != nil {
		return fmt.Errorf("load campaigns: %w", err)
	}
	defer campRows.Close()

	campaigns := make([]models.Campaign, 0)
	campIdxByID := make(map[int]int)
	for campRows.Next() {
		var cp models.Campaign
		if err := campRows.Scan(
			&cp.ID, &cp.Slug, &cp.Title, &cp.Description, &cp.IsOpenBeta, &cp.CreatedAt, &cp.UpdatedAt,
		); err != nil {
			return fmt.Errorf("scan campaigns: %w", err)
		}
		cp.Missions = make([]models.CampaignMission, 0)
		campIdxByID[cp.ID] = len(campaigns)
		campaigns = append(campaigns, cp)
	}
	if err := campRows.Err(); err != nil {
		return fmt.Errorf("iterate campaigns: %w", err)
	}

	// 7. Campaign Missions
	mRows, err := Conn.Query(`
		SELECT cm.id, cm.campaign_id, cm.mission_order, cm.title, cm.briefing_text, cm.map_id, cm.ruleset_id,
		       cm.enemy_commander_id, cm.pre_cutscene_id, cm.post_cutscene_id,
		       COALESCE(cm.allowed_unit_class_ids_json, '[]'::jsonb),
		       COALESCE(cm.reward_unit_class_ids_json, '[]'::jsonb),
		       COALESCE(cm.reward_pack_slug, ''),
		       COALESCE(cm.reward_pack_count, 0),
		       COALESCE(cm.reward_crafting_resources, '{}'::jsonb),
		       COALESCE(cm.mission_overrides_json, '{}'::jsonb),
		       cm.author_id, COALESCE(u.username, ''), cm.is_published, cm.is_sandbox_active, cm.base_id,
		       cm.created_at, cm.updated_at
		FROM campaign_missions cm
		LEFT JOIN players u ON u.id = cm.author_id
		ORDER BY cm.campaign_id ASC, cm.mission_order ASC, cm.id ASC
	`)
	if err != nil {
		return fmt.Errorf("load campaign_missions: %w", err)
	}
	defer mRows.Close()

	for mRows.Next() {
		var m models.CampaignMission
		var mapID, rsID, cmdID, preID, postID, authorID, baseID sql.NullInt64
		var allowedRaw, rewardRaw, craftRaw, overridesRaw []byte
		if err := mRows.Scan(
			&m.ID, &m.CampaignID, &m.MissionOrder, &m.Title, &m.BriefingText,
			&mapID, &rsID, &cmdID, &preID, &postID,
			&allowedRaw, &rewardRaw, &m.RewardPackSlug, &m.RewardPackCount, &craftRaw,
			&overridesRaw,
			&authorID, &m.AuthorUsername, &m.IsPublished, &m.IsSandboxActive, &baseID,
			&m.CreatedAt, &m.UpdatedAt,
		); err != nil {
			return fmt.Errorf("scan campaign_missions: %w", err)
		}
		if authorID.Valid {
			v := int(authorID.Int64)
			m.AuthorID = &v
		}
		if baseID.Valid {
			v := int(baseID.Int64)
			m.BaseID = &v
		}
		if mapID.Valid {
			v := int(mapID.Int64)
			m.MapID = &v
		}
		if rsID.Valid {
			v := int(rsID.Int64)
			m.RulesetID = &v
		}
		if cmdID.Valid {
			v := int(cmdID.Int64)
			m.EnemyCommanderID = &v
		}
		if preID.Valid {
			v := int(preID.Int64)
			m.PreCutsceneID = &v
		}
		if postID.Valid {
			v := int(postID.Int64)
			m.PostCutsceneID = &v
		}
		m.AllowedUnitClassIDs = make([]string, 0)
		m.RewardUnitClassIDs = make([]string, 0)
		_ = json.Unmarshal(allowedRaw, &m.AllowedUnitClassIDs)
		_ = json.Unmarshal(rewardRaw, &m.RewardUnitClassIDs)
		if len(craftRaw) > 0 {
			_ = json.Unmarshal(craftRaw, &m.RewardCraftingResources)
		}
		if len(overridesRaw) == 0 {
			overridesRaw = []byte("{}")
		}
		m.MissionOverridesJSON = json.RawMessage(append([]byte(nil), overridesRaw...))
		if idx, ok := campIdxByID[m.CampaignID]; ok {
			campaigns[idx].Missions = append(campaigns[idx].Missions, m)
		}
	}
	if err := mRows.Err(); err != nil {
		return fmt.Errorf("iterate campaign_missions: %w", err)
	}

	CampaignCache.Mu.Lock()
	CampaignCache.Loaded = true
	CampaignCache.Characters = chars
	CampaignCache.Cutscenes = cutscenes
	CampaignCache.Barks = barks
	CampaignCache.Campaigns = campaigns
	CampaignCache.Mu.Unlock()

	log.Printf("🎬 Loaded Campaign & Narrative cache: %d campaigns, %d characters, %d cutscenes, %d telemetry barks",
		len(campaigns), len(chars), len(cutscenes), len(barks))
	return nil
}

// IsCampaignCacheLoaded reports whether CampaignCache has been populated, safely under RLock.
func IsCampaignCacheLoaded() bool {
	CampaignCache.Mu.RLock()
	loaded := CampaignCache.Loaded
	CampaignCache.Mu.RUnlock()
	return loaded
}

func cloneIntPtr(p *int) *int {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func cloneDraftMeta(d models.DraftMeta) models.DraftMeta {
	d.AuthorID = cloneIntPtr(d.AuthorID)
	d.BaseID = cloneIntPtr(d.BaseID)
	return d
}

func cloneNarrativeCharacter(c models.NarrativeCharacter) models.NarrativeCharacter {
	cp := c
	cp.FactionID = cloneIntPtr(c.FactionID)
	cp.Expressions = make([]models.NarrativeExpression, len(c.Expressions))
	for i, e := range c.Expressions {
		ec := e
		if len(e.FramingJSON) > 0 {
			ec.FramingJSON = append(json.RawMessage(nil), e.FramingJSON...)
		}
		cp.Expressions[i] = ec
	}
	return cp
}

func cloneCutscene(cs models.Cutscene) models.Cutscene {
	cp := cs
	cp.DraftMeta = cloneDraftMeta(cs.DraftMeta)
	cp.Beats = cloneCutsceneBeats(cs.Beats)
	return cp
}

func cloneTelemetryBark(bk models.TelemetryBark) models.TelemetryBark {
	cp := bk
	cp.CommanderID = cloneIntPtr(bk.CommanderID)
	cp.FactionID = cloneIntPtr(bk.FactionID)
	return cp
}

func cloneCampaignMission(m models.CampaignMission) models.CampaignMission {
	mc := m
	mc.MapID = cloneIntPtr(m.MapID)
	mc.RulesetID = cloneIntPtr(m.RulesetID)
	mc.EnemyCommanderID = cloneIntPtr(m.EnemyCommanderID)
	mc.PreCutsceneID = cloneIntPtr(m.PreCutsceneID)
	mc.PostCutsceneID = cloneIntPtr(m.PostCutsceneID)
	mc.DraftMeta = cloneDraftMeta(m.DraftMeta)
	mc.AllowedUnitClassIDs = make([]string, len(m.AllowedUnitClassIDs))
	copy(mc.AllowedUnitClassIDs, m.AllowedUnitClassIDs)
	mc.RewardUnitClassIDs = make([]string, len(m.RewardUnitClassIDs))
	copy(mc.RewardUnitClassIDs, m.RewardUnitClassIDs)
	if len(m.MissionOverridesJSON) > 0 {
		mc.MissionOverridesJSON = append(json.RawMessage(nil), m.MissionOverridesJSON...)
	}
	return mc
}

func cloneSPARuleset(rs models.SPARuleset) models.SPARuleset {
	cp := rs
	cp.DraftMeta = cloneDraftMeta(rs.DraftMeta)
	return cp
}

// SnapshotCampaignAdmin returns a deep-copied snapshot of all narrative & campaign authoring tables.
func SnapshotCampaignAdmin() models.CampaignAdminSnapshot {
	CampaignCache.Mu.RLock()
	defer CampaignCache.Mu.RUnlock()

	chars := make([]models.NarrativeCharacter, len(CampaignCache.Characters))
	for i, c := range CampaignCache.Characters {
		chars[i] = cloneNarrativeCharacter(c)
	}
	cutscenes := make([]models.Cutscene, len(CampaignCache.Cutscenes))
	for i, cs := range CampaignCache.Cutscenes {
		cutscenes[i] = cloneCutscene(cs)
	}
	barks := make([]models.TelemetryBark, len(CampaignCache.Barks))
	for i, bk := range CampaignCache.Barks {
		barks[i] = cloneTelemetryBark(bk)
	}
	campaigns := make([]models.Campaign, len(CampaignCache.Campaigns))
	for i, camp := range CampaignCache.Campaigns {
		cp := camp
		cp.Missions = make([]models.CampaignMission, len(camp.Missions))
		for j, m := range camp.Missions {
			cp.Missions[j] = cloneCampaignMission(m)
		}
		campaigns[i] = cp
	}

	return models.CampaignAdminSnapshot{
		Campaigns:  campaigns,
		Characters: chars,
		Cutscenes:  cutscenes,
		Barks:      barks,
	}
}

// SnapshotCampaignRuntimeForPlayer returns player-visible campaigns & cutscenes:
// - Regular players ONLY receive is_published = true rows.
// - dev_tester / admin accounts receive all published rows PLUS their own active drafts
//   (is_published = false AND author_id == playerID AND is_sandbox_active = true) flagged with IsDraft = true.
func SnapshotCampaignRuntimeForPlayer(playerID int, role string) models.CampaignAdminSnapshot {
	full := SnapshotCampaignAdmin()
	allowDraftPreview := IsDevTesterOrAdminRole(role) && playerID > 0

	filteredCutscenes := make([]models.Cutscene, 0, len(full.Cutscenes))
	for _, cs := range full.Cutscenes {
		if cs.IsPublished || (allowDraftPreview && cs.AuthorID != nil && *cs.AuthorID == playerID && cs.IsSandboxActive) {
			filteredCutscenes = append(filteredCutscenes, cs)
		}
	}

	filteredCampaigns := make([]models.Campaign, 0, len(full.Campaigns))
	for _, camp := range full.Campaigns {
		cp := camp
		missions := make([]models.CampaignMission, 0, len(camp.Missions))
		for _, m := range camp.Missions {
			if m.IsPublished {
				m.IsDraft = false
				missions = append(missions, m)
			} else if allowDraftPreview && m.AuthorID != nil && *m.AuthorID == playerID && m.IsSandboxActive {
				m.IsDraft = true
				missions = append(missions, m)
			}
		}
		cp.Missions = missions
		filteredCampaigns = append(filteredCampaigns, cp)
	}

	full.Campaigns = filteredCampaigns
	full.Cutscenes = filteredCutscenes
	return full
}

func matchesDraftScope(meta models.DraftMeta, filter models.ContentScopeFilter) bool {
	if filter.IncludeAuthorSandboxID > 0 {
		if meta.IsPublished {
			return true
		}
		return meta.IsSandboxActive && meta.AuthorID != nil && *meta.AuthorID == filter.IncludeAuthorSandboxID
	}
	if filter.Scope == "drafts" {
		if meta.IsPublished {
			return false
		}
		if filter.AuthorID > 0 {
			return meta.AuthorID != nil && *meta.AuthorID == filter.AuthorID
		}
		return true
	}
	return meta.IsPublished
}

// SnapshotCampaignScoped returns a scoped admin/authoring snapshot filtered by ContentScopeFilter.
func SnapshotCampaignScoped(filter models.ContentScopeFilter) models.CampaignAdminSnapshot {
	full := SnapshotCampaignAdmin()

	cutscenes := make([]models.Cutscene, 0, len(full.Cutscenes))
	for _, cs := range full.Cutscenes {
		if matchesDraftScope(cs.DraftMeta, filter) {
			cutscenes = append(cutscenes, cs)
		}
	}
	sort.SliceStable(cutscenes, func(i, j int) bool {
		switch filter.SortBy {
		case "name_asc":
			return strings.ToLower(cutscenes[i].Title) < strings.ToLower(cutscenes[j].Title)
		case "author_asc":
			if strings.ToLower(cutscenes[i].AuthorUsername) != strings.ToLower(cutscenes[j].AuthorUsername) {
				return strings.ToLower(cutscenes[i].AuthorUsername) < strings.ToLower(cutscenes[j].AuthorUsername)
			}
			return cutscenes[i].UpdatedAt.After(cutscenes[j].UpdatedAt)
		default:
			if !cutscenes[i].UpdatedAt.Equal(cutscenes[j].UpdatedAt) {
				return cutscenes[i].UpdatedAt.After(cutscenes[j].UpdatedAt)
			}
			return cutscenes[i].ID < cutscenes[j].ID
		}
	})

	campaigns := make([]models.Campaign, 0, len(full.Campaigns))
	for _, camp := range full.Campaigns {
		cp := camp
		missions := make([]models.CampaignMission, 0, len(camp.Missions))
		for _, m := range camp.Missions {
			if matchesDraftScope(m.DraftMeta, filter) {
				missions = append(missions, m)
			}
		}
		sort.SliceStable(missions, func(i, j int) bool {
			switch filter.SortBy {
			case "name_asc":
				return strings.ToLower(missions[i].Title) < strings.ToLower(missions[j].Title)
			case "author_asc":
				if strings.ToLower(missions[i].AuthorUsername) != strings.ToLower(missions[j].AuthorUsername) {
					return strings.ToLower(missions[i].AuthorUsername) < strings.ToLower(missions[j].AuthorUsername)
				}
				return missions[i].MissionOrder < missions[j].MissionOrder
			default:
				if filter.Scope == "drafts" {
					if !missions[i].UpdatedAt.Equal(missions[j].UpdatedAt) {
						return missions[i].UpdatedAt.After(missions[j].UpdatedAt)
					}
				}
				return missions[i].MissionOrder < missions[j].MissionOrder
			}
		})
		cp.Missions = missions
		campaigns = append(campaigns, cp)
	}

	full.Campaigns = campaigns
	full.Cutscenes = cutscenes
	return full
}

// GetCutsceneByID looks up a cutscene from cache.
func GetCutsceneByID(cutsceneID int) (models.Cutscene, bool) {
	CampaignCache.Mu.RLock()
	defer CampaignCache.Mu.RUnlock()
	for _, cs := range CampaignCache.Cutscenes {
		if cs.ID == cutsceneID {
			return cloneCutscene(cs), true
		}
	}
	return models.Cutscene{}, false
}

// hydrateBeatStudioFields extracts optional studio fields (layers, bubbles, bottom_deck) from stage_cue_json
// onto CutsceneBeat while keeping all legacy/unknown cue keys intact in StageCueJSON.
func hydrateBeatStudioFields(b *models.CutsceneBeat) {
	if len(b.StageCueJSON) == 0 {
		return
	}
	var cueMap map[string]json.RawMessage
	if err := json.Unmarshal(b.StageCueJSON, &cueMap); err != nil || len(cueMap) == 0 {
		return
	}
	extracted := false
	if raw, ok := cueMap["layers"]; ok && len(raw) > 0 && string(raw) != "null" {
		var layers []models.CutsceneStageLayer
		if err := json.Unmarshal(raw, &layers); err == nil && len(layers) > 0 {
			b.Layers = layers
		}
		delete(cueMap, "layers")
		extracted = true
	}
	if raw, ok := cueMap["bubbles"]; ok && len(raw) > 0 && string(raw) != "null" {
		var bubbles []models.CutsceneSpeechBubble
		if err := json.Unmarshal(raw, &bubbles); err == nil && len(bubbles) > 0 {
			b.Bubbles = bubbles
		}
		delete(cueMap, "bubbles")
		extracted = true
	}
	if raw, ok := cueMap["bottom_deck"]; ok && len(raw) > 0 && string(raw) != "null" {
		var deck models.CutsceneBottomDeck
		if err := json.Unmarshal(raw, &deck); err == nil && strings.TrimSpace(deck.Mode) != "" {
			b.BottomDeck = &deck
		}
		delete(cueMap, "bottom_deck")
		extracted = true
	}
	if extracted {
		if len(cueMap) == 0 {
			b.StageCueJSON = json.RawMessage(`{}`)
		} else if cleaned, err := json.Marshal(cueMap); err == nil {
			b.StageCueJSON = json.RawMessage(cleaned)
		}
	}
}

func cloneCutsceneBeats(src []models.CutsceneBeat) []models.CutsceneBeat {
	out := make([]models.CutsceneBeat, len(src))
	for i, b := range src {
		cp := b
		cp.LeftCharacterID = cloneIntPtr(b.LeftCharacterID)
		cp.RightCharacterID = cloneIntPtr(b.RightCharacterID)
		if len(b.StageCueJSON) > 0 {
			cp.StageCueJSON = append(json.RawMessage(nil), b.StageCueJSON...)
		}
		if len(b.Layers) > 0 {
			cp.Layers = make([]models.CutsceneStageLayer, len(b.Layers))
			for j, l := range b.Layers {
				lc := l
				if l.Aura != nil {
					ac := *l.Aura
					lc.Aura = &ac
				}
				if l.Outline != nil {
					oc := *l.Outline
					lc.Outline = &oc
				}
				cp.Layers[j] = lc
			}
		}
		if len(b.Bubbles) > 0 {
			cp.Bubbles = make([]models.CutsceneSpeechBubble, len(b.Bubbles))
			copy(cp.Bubbles, b.Bubbles)
		}
		if b.BottomDeck != nil {
			dc := *b.BottomDeck
			cp.BottomDeck = &dc
		}
		out[i] = cp
	}
	return out
}

// GetCampaignMissionByID looks up a campaign mission from cache.
func GetCampaignMissionByID(missionID int) (models.CampaignMission, bool) {
	CampaignCache.Mu.RLock()
	defer CampaignCache.Mu.RUnlock()
	for _, camp := range CampaignCache.Campaigns {
		for _, m := range camp.Missions {
			if m.ID == missionID {
				return cloneCampaignMission(m), true
			}
		}
	}
	return models.CampaignMission{}, false
}

// GetSPARulesetByID returns a specific SPA ruleset from SPACache (falling back to active ruleset).
func GetSPARulesetByID(rulesetID int) (models.SPARuleset, bool) {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	for _, rs := range SPACache.AllRulesets {
		if rs.RulesetID == rulesetID {
			return cloneSPARuleset(rs), true
		}
	}
	return cloneSPARuleset(SPACache.Ruleset), false
}

// GetPlayerCampaignProgress returns completed missions and unlocked unit classes for playerID.
func GetPlayerCampaignProgress(playerID int) ([]models.PlayerMissionProgress, []models.PlayerUnlockedClass, error) {
	if Conn == nil {
		return nil, nil, errors.New("database connection is nil")
	}
	progRows, err := Conn.Query(`
		SELECT player_id, mission_id, completed_at, COALESCE(best_score_json, '{}'::jsonb)
		FROM player_mission_progress
		WHERE player_id = $1
		ORDER BY mission_id ASC
	`, playerID)
	if err != nil {
		return nil, nil, err
	}
	defer progRows.Close()

	progress := make([]models.PlayerMissionProgress, 0)
	for progRows.Next() {
		var p models.PlayerMissionProgress
		var raw []byte
		if err := progRows.Scan(&p.PlayerID, &p.MissionID, &p.CompletedAt, &raw); err != nil {
			return nil, nil, err
		}
		if len(raw) == 0 {
			raw = []byte("{}")
		}
		p.BestScoreJSON = json.RawMessage(append([]byte(nil), raw...))
		progress = append(progress, p)
	}
	if err := progRows.Err(); err != nil {
		return nil, nil, err
	}

	unlockRows, err := Conn.Query(`
		SELECT player_id, unit_class_id, unlocked_at, source_mission_id
		FROM player_unlocked_classes
		WHERE player_id = $1
		ORDER BY unlocked_at ASC, unit_class_id ASC
	`, playerID)
	if err != nil {
		return nil, nil, err
	}
	defer unlockRows.Close()

	unlocks := make([]models.PlayerUnlockedClass, 0)
	for unlockRows.Next() {
		var u models.PlayerUnlockedClass
		var src sql.NullInt64
		if err := unlockRows.Scan(&u.PlayerID, &u.UnitClassID, &u.UnlockedAt, &src); err != nil {
			return nil, nil, err
		}
		if src.Valid {
			v := int(src.Int64)
			u.SourceMissionID = &v
		}
		unlocks = append(unlocks, u)
	}
	if err := unlockRows.Err(); err != nil {
		return nil, nil, err
	}
	return progress, unlocks, nil
}

// GetPlayerCampaignLoadouts returns all saved per-campaign loadout slots (1..5) for playerID.
func GetPlayerCampaignLoadouts(playerID int) ([]models.PlayerCampaignLoadout, error) {
	if Conn == nil || playerID <= 0 {
		return make([]models.PlayerCampaignLoadout, 0), nil
	}
	rows, err := Conn.Query(`
		SELECT loadout_id, player_id, campaign_id, slot_index, name, COALESCE(flagship_pilot_id, 0), COALESCE(squads_json, '[]'::jsonb), updated_at
		  FROM public.player_campaign_loadouts
		 WHERE player_id = $1
		 ORDER BY campaign_id ASC, slot_index ASC
	`, playerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.PlayerCampaignLoadout, 0)
	for rows.Next() {
		var l models.PlayerCampaignLoadout
		var squadsRaw []byte
		if err := rows.Scan(&l.LoadoutID, &l.PlayerID, &l.CampaignID, &l.SlotIndex, &l.Name, &l.FlagshipPilotID, &squadsRaw, &l.UpdatedAt); err != nil {
			return nil, err
		}
		l.Squads = make([]models.SPASquadComp, 0)
		if len(squadsRaw) > 0 {
			_ = json.Unmarshal(squadsRaw, &l.Squads)
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

// UpsertPlayerCampaignLoadout saves one campaign loadout slot (1..5) for (playerID, campaignID).
func UpsertPlayerCampaignLoadout(
	playerID int,
	campaignID int,
	slotIndex int,
	name string,
	flagshipPilotID int,
	squads []models.SPASquadComp,
) (models.PlayerCampaignLoadout, error) {
	var out models.PlayerCampaignLoadout
	if Conn == nil || playerID <= 0 || campaignID <= 0 {
		return out, errors.New("invalid player, campaign, or DB connection")
	}
	if slotIndex < 1 || slotIndex > 5 {
		return out, errors.New("slotIndex must be between 1 and 5")
	}
	if flagshipPilotID < 0 {
		flagshipPilotID = 0
	}
	name = strings.TrimSpace(name)
	if name == "" {
		name = fmt.Sprintf("Campaign Fleet 0%d", slotIndex)
	}
	if squads == nil {
		squads = make([]models.SPASquadComp, 0)
	}
	squadsJSON, err := json.Marshal(squads)
	if err != nil {
		return out, err
	}

	err = Conn.QueryRow(`
		INSERT INTO public.player_campaign_loadouts (player_id, campaign_id, slot_index, name, flagship_pilot_id, squads_json, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
		ON CONFLICT (player_id, campaign_id, slot_index) DO UPDATE SET
			name              = EXCLUDED.name,
			flagship_pilot_id = EXCLUDED.flagship_pilot_id,
			squads_json       = EXCLUDED.squads_json,
			updated_at        = NOW()
		RETURNING loadout_id, player_id, campaign_id, slot_index, name, COALESCE(flagship_pilot_id, 0), updated_at
	`, playerID, campaignID, slotIndex, name, flagshipPilotID, string(squadsJSON)).Scan(
		&out.LoadoutID, &out.PlayerID, &out.CampaignID, &out.SlotIndex, &out.Name, &out.FlagshipPilotID, &out.UpdatedAt,
	)
	if err != nil {
		return out, err
	}
	out.Squads = squads
	return out, nil
}

// RecordMissionVictoryAndGrantUnlocks records player_mission_progress, grants reward_unit_class_ids_json
// into player_unlocked_classes, and returns the newly unlocked unit class IDs.
func RecordMissionVictoryAndGrantUnlocks(
	playerID int,
	mission models.CampaignMission,
	score models.MissionBestScore,
) (models.CompleteMissionResult, error) {
	res := models.CompleteMissionResult{
		MissionID:            mission.ID,
		Victory:              true,
		NewlyUnlockedClasses: make([]string, 0),
		AllUnlockedClasses:   make([]string, 0),
		Score:                score,
	}
	if Conn == nil || playerID <= 0 || mission.ID <= 0 {
		return res, errors.New("invalid player, mission, or DB connection")
	}

	tx, err := Conn.Begin()
	if err != nil {
		return res, err
	}
	defer func() { _ = tx.Rollback() }()

	// Check prior completion & best score
	var existingScoreRaw []byte
	err = tx.QueryRow(
		`SELECT COALESCE(best_score_json, '{}'::jsonb) FROM player_mission_progress WHERE player_id = $1 AND mission_id = $2`,
		playerID, mission.ID,
	).Scan(&existingScoreRaw)
	if err == nil {
		res.AlreadyCompleted = true
	} else if !errors.Is(err, sql.ErrNoRows) {
		return res, err
	}

	bestToStore := score
	if res.AlreadyCompleted && len(existingScoreRaw) > 0 {
		var prev models.MissionBestScore
		if json.Unmarshal(existingScoreRaw, &prev) == nil && prev.ElapsedSec > 0 && (score.ElapsedSec == 0 || prev.ElapsedSec < score.ElapsedSec) {
			bestToStore = prev
		}
	}
	scoreJSON, _ := json.Marshal(bestToStore)

	if _, err := tx.Exec(`
		INSERT INTO player_mission_progress (player_id, mission_id, completed_at, best_score_json)
		VALUES ($1, $2, NOW(), $3::jsonb)
		ON CONFLICT (player_id, mission_id) DO UPDATE SET
			completed_at = NOW(),
			best_score_json = EXCLUDED.best_score_json
	`, playerID, mission.ID, string(scoreJSON)); err != nil {
		return res, err
	}

	// Grant reward classes into player_unlocked_classes
	for _, cls := range mission.RewardUnitClassIDs {
		cls = strings.TrimSpace(cls)
		if cls == "" {
			continue
		}
		var inserted string
		scanErr := tx.QueryRow(`
			INSERT INTO player_unlocked_classes (player_id, unit_class_id, unlocked_at, source_mission_id)
			VALUES ($1, $2, NOW(), $3)
			ON CONFLICT (player_id, unit_class_id) DO NOTHING
			RETURNING unit_class_id
		`, playerID, cls, mission.ID).Scan(&inserted)
		if scanErr == nil && inserted != "" {
			res.NewlyUnlockedClasses = append(res.NewlyUnlockedClasses, inserted)
		} else if scanErr != nil && !errors.Is(scanErr, sql.ErrNoRows) {
			return res, scanErr
		}
	}

	// Grant DB-configured pilot packs & Tier 1-3 crafting resources on campaign victory
	if err := GrantCampaignPilotRewardsInTx(
		tx,
		playerID,
		mission.RewardPackSlug,
		mission.RewardPackCount,
		mission.RewardCraftingResources,
	); err != nil {
		return res, err
	}
	res.GrantedPackSlug = mission.RewardPackSlug
	res.GrantedPackCount = mission.RewardPackCount
	res.GrantedResources = mission.RewardCraftingResources

	// Collect all currently unlocked classes for player
	rows, err := tx.Query(`SELECT unit_class_id FROM player_unlocked_classes WHERE player_id = $1 ORDER BY unit_class_id ASC`, playerID)
	if err != nil {
		return res, err
	}
	defer rows.Close()
	for rows.Next() {
		var cls string
		if err := rows.Scan(&cls); err == nil {
			res.AllUnlockedClasses = append(res.AllUnlockedClasses, cls)
		}
	}
	if err := rows.Err(); err != nil {
		return res, err
	}

	if err := tx.Commit(); err != nil {
		return res, err
	}
	return res, nil
}

