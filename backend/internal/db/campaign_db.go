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

	// 3. Cutscenes
	csRows, err := Conn.Query(`
		SELECT id, slug, title, default_backdrop_path, music_track, created_at, updated_at
		FROM cutscenes
		ORDER BY id ASC
	`)
	if err != nil {
		return fmt.Errorf("load cutscenes: %w", err)
	}
	defer csRows.Close()

	cutscenes := make([]models.Cutscene, 0)
	csIdxByID := make(map[int]int)
	for csRows.Next() {
		var cs models.Cutscene
		if err := csRows.Scan(
			&cs.ID, &cs.Slug, &cs.Title, &cs.DefaultBackdropPath, &cs.MusicTrack,
			&cs.CreatedAt, &cs.UpdatedAt,
		); err != nil {
			return fmt.Errorf("scan cutscenes: %w", err)
		}
		cs.Beats = make([]models.CutsceneBeat, 0)
		csIdxByID[cs.ID] = len(cutscenes)
		cutscenes = append(cutscenes, cs)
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
		if idx, ok := csIdxByID[b.CutsceneID]; ok {
			cutscenes[idx].Beats = append(cutscenes[idx].Beats, b)
		}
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

	// 7. Campaign Missions
	mRows, err := Conn.Query(`
		SELECT id, campaign_id, mission_order, title, briefing_text, map_id, ruleset_id,
		       enemy_commander_id, pre_cutscene_id, post_cutscene_id,
		       COALESCE(allowed_unit_class_ids_json, '[]'::jsonb),
		       COALESCE(reward_unit_class_ids_json, '[]'::jsonb),
		       COALESCE(reward_pack_slug, ''),
		       COALESCE(reward_pack_count, 0),
		       COALESCE(reward_crafting_resources, '{}'::jsonb),
		       COALESCE(mission_overrides_json, '{}'::jsonb),
		       created_at, updated_at
		FROM campaign_missions
		ORDER BY campaign_id ASC, mission_order ASC
	`)
	if err != nil {
		return fmt.Errorf("load campaign_missions: %w", err)
	}
	defer mRows.Close()

	for mRows.Next() {
		var m models.CampaignMission
		var mapID, rsID, cmdID, preID, postID sql.NullInt64
		var allowedRaw, rewardRaw, craftRaw, overridesRaw []byte
		if err := mRows.Scan(
			&m.ID, &m.CampaignID, &m.MissionOrder, &m.Title, &m.BriefingText,
			&mapID, &rsID, &cmdID, &preID, &postID,
			&allowedRaw, &rewardRaw, &m.RewardPackSlug, &m.RewardPackCount, &craftRaw,
			&overridesRaw, &m.CreatedAt, &m.UpdatedAt,
		); err != nil {
			return fmt.Errorf("scan campaign_missions: %w", err)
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

// SnapshotCampaignAdmin returns a deep-copied snapshot of all narrative & campaign authoring tables.
func SnapshotCampaignAdmin() models.CampaignAdminSnapshot {
	CampaignCache.Mu.RLock()
	defer CampaignCache.Mu.RUnlock()

	chars := make([]models.NarrativeCharacter, len(CampaignCache.Characters))
	for i, c := range CampaignCache.Characters {
		cp := c
		cp.Expressions = make([]models.NarrativeExpression, len(c.Expressions))
		copy(cp.Expressions, c.Expressions)
		chars[i] = cp
	}
	cutscenes := make([]models.Cutscene, len(CampaignCache.Cutscenes))
	for i, cs := range CampaignCache.Cutscenes {
		cp := cs
		cp.Beats = make([]models.CutsceneBeat, len(cs.Beats))
		copy(cp.Beats, cs.Beats)
		cutscenes[i] = cp
	}
	barks := make([]models.TelemetryBark, len(CampaignCache.Barks))
	copy(barks, CampaignCache.Barks)
	campaigns := make([]models.Campaign, len(CampaignCache.Campaigns))
	for i, camp := range CampaignCache.Campaigns {
		cp := camp
		cp.Missions = make([]models.CampaignMission, len(camp.Missions))
		for j, m := range camp.Missions {
			mc := m
			mc.AllowedUnitClassIDs = make([]string, len(m.AllowedUnitClassIDs))
			copy(mc.AllowedUnitClassIDs, m.AllowedUnitClassIDs)
			mc.RewardUnitClassIDs = make([]string, len(m.RewardUnitClassIDs))
			copy(mc.RewardUnitClassIDs, m.RewardUnitClassIDs)
			cp.Missions[j] = mc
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

// GetCampaignMissionByID looks up a campaign mission from cache.
func GetCampaignMissionByID(missionID int) (models.CampaignMission, bool) {
	CampaignCache.Mu.RLock()
	defer CampaignCache.Mu.RUnlock()
	for _, camp := range CampaignCache.Campaigns {
		for _, m := range camp.Missions {
			if m.ID == missionID {
				mc := m
				mc.AllowedUnitClassIDs = make([]string, len(m.AllowedUnitClassIDs))
				copy(mc.AllowedUnitClassIDs, m.AllowedUnitClassIDs)
				mc.RewardUnitClassIDs = make([]string, len(m.RewardUnitClassIDs))
				copy(mc.RewardUnitClassIDs, m.RewardUnitClassIDs)
				return mc, true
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
			return rs, true
		}
	}
	return SPACache.Ruleset, false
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

	if err := tx.Commit(); err != nil {
		return res, err
	}
	return res, nil
}

// ============================================================================
// ADMIN CRUD MUTATIONS (RELOAD CampaignCache AFTER EACH COMMIT)
// ============================================================================

func UpsertNarrativeCharacter(c *models.NarrativeCharacter) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	c.Slug = strings.TrimSpace(strings.ToLower(c.Slug))
	c.Name = strings.TrimSpace(c.Name)
	if c.Slug == "" || c.Name == "" {
		return 0, errors.New("character slug and name are required")
	}
	if strings.TrimSpace(c.FrameStyle) == "" {
		c.FrameStyle = "corsair"
	}
	if strings.TrimSpace(c.VoiceProfile) == "" {
		c.VoiceProfile = "standard_radio"
	}

	var id int
	if c.ID > 0 {
		err := Conn.QueryRow(`
			UPDATE narrative_characters
			SET slug = $1, name = $2, faction_id = $3, frame_style = $4,
			    voice_profile = $5, portrait_base_path = $6, updated_at = NOW()
			WHERE id = $7
			RETURNING id
		`, c.Slug, c.Name, c.FactionID, c.FrameStyle, c.VoiceProfile, c.PortraitBasePath, c.ID).Scan(&id)
		if err != nil {
			return 0, err
		}
	} else {
		err := Conn.QueryRow(`
			INSERT INTO narrative_characters (slug, name, faction_id, frame_style, voice_profile, portrait_base_path)
			VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (slug) DO UPDATE SET
				name = EXCLUDED.name,
				faction_id = EXCLUDED.faction_id,
				frame_style = EXCLUDED.frame_style,
				voice_profile = EXCLUDED.voice_profile,
				portrait_base_path = EXCLUDED.portrait_base_path,
				updated_at = NOW()
			RETURNING id
		`, c.Slug, c.Name, c.FactionID, c.FrameStyle, c.VoiceProfile, c.PortraitBasePath).Scan(&id)
		if err != nil {
			return 0, err
		}
	}
	c.ID = id
	_ = LoadCampaignCache()
	return id, nil
}

func DeleteNarrativeCharacter(id int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`DELETE FROM narrative_characters WHERE id = $1`, id); err != nil {
		return err
	}
	return LoadCampaignCache()
}

func UpsertNarrativeExpression(e *models.NarrativeExpression) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	e.ExpressionTag = strings.TrimSpace(strings.ToLower(e.ExpressionTag))
	if e.CharacterID <= 0 || e.ExpressionTag == "" {
		return 0, errors.New("characterId and expressionTag are required")
	}
	framingStr := string(e.FramingJSON)
	if strings.TrimSpace(framingStr) == "" || !json.Valid([]byte(framingStr)) {
		framingStr = "{}"
	}
	var id int
	err := Conn.QueryRow(`
		INSERT INTO narrative_expressions (character_id, expression_tag, sprite_path, framing_json)
		VALUES ($1, $2, $3, $4::jsonb)
		ON CONFLICT (character_id, expression_tag) DO UPDATE SET
			sprite_path = EXCLUDED.sprite_path,
			framing_json = EXCLUDED.framing_json
		RETURNING id
	`, e.CharacterID, e.ExpressionTag, strings.TrimSpace(e.SpritePath), framingStr).Scan(&id)
	if err != nil {
		return 0, err
	}
	e.ID = id
	_ = LoadCampaignCache()
	return id, nil
}

func DeleteNarrativeExpression(id int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`DELETE FROM narrative_expressions WHERE id = $1`, id); err != nil {
		return err
	}
	return LoadCampaignCache()
}

func UpsertCutsceneWithBeats(cs *models.Cutscene) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	cs.Slug = strings.TrimSpace(strings.ToLower(cs.Slug))
	cs.Title = strings.TrimSpace(cs.Title)
	if cs.Slug == "" || cs.Title == "" {
		return 0, errors.New("cutscene slug and title are required")
	}
	cs.MusicTrack = strings.TrimSpace(cs.MusicTrack)

	tx, err := Conn.Begin()
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	var csID int
	if cs.ID > 0 {
		err = tx.QueryRow(`
			UPDATE cutscenes
			SET slug = $1, title = $2, default_backdrop_path = $3, music_track = $4, updated_at = NOW()
			WHERE id = $5
			RETURNING id
		`, cs.Slug, cs.Title, cs.DefaultBackdropPath, cs.MusicTrack, cs.ID).Scan(&csID)
	} else {
		err = tx.QueryRow(`
			INSERT INTO cutscenes (slug, title, default_backdrop_path, music_track)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (slug) DO UPDATE SET
				title = EXCLUDED.title,
				default_backdrop_path = EXCLUDED.default_backdrop_path,
				music_track = EXCLUDED.music_track,
				updated_at = NOW()
			RETURNING id
		`, cs.Slug, cs.Title, cs.DefaultBackdropPath, cs.MusicTrack).Scan(&csID)
	}
	if err != nil {
		return 0, err
	}

	// Replace beats atomically in order
	if _, err := tx.Exec(`DELETE FROM cutscene_beats WHERE cutscene_id = $1`, csID); err != nil {
		return 0, err
	}

	sort.SliceStable(cs.Beats, func(i, j int) bool {
		return cs.Beats[i].BeatOrder < cs.Beats[j].BeatOrder
	})
	for idx, b := range cs.Beats {
		side := strings.ToLower(strings.TrimSpace(b.ActiveSide))
		if side != "right" {
			side = "left"
		}
		leftExpr := strings.TrimSpace(b.LeftExpression)
		if leftExpr == "" {
			leftExpr = "neutral"
		}
		rightExpr := strings.TrimSpace(b.RightExpression)
		if rightExpr == "" {
			rightExpr = "neutral"
		}
		cue := string(b.StageCueJSON)
		if strings.TrimSpace(cue) == "" || !json.Valid([]byte(cue)) {
			cue = "{}"
		}
		if _, err := tx.Exec(`
			INSERT INTO cutscene_beats (
				cutscene_id, beat_order, left_character_id, left_expression,
				right_character_id, right_expression, active_side, dialogue_text, audio_path, stage_cue_json
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
		`, csID, idx+1, b.LeftCharacterID, leftExpr, b.RightCharacterID, rightExpr, side, b.DialogueText, strings.TrimSpace(b.AudioPath), cue); err != nil {
			return 0, err
		}
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	cs.ID = csID
	_ = LoadCampaignCache()
	return csID, nil
}

func DeleteCutscene(id int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`DELETE FROM cutscenes WHERE id = $1`, id); err != nil {
		return err
	}
	return LoadCampaignCache()
}

func UpsertTelemetryBark(bk *models.TelemetryBark) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	bk.TriggerKey = strings.TrimSpace(bk.TriggerKey)
	bk.LineText = strings.TrimSpace(bk.LineText)
	if bk.TriggerKey == "" || bk.LineText == "" {
		return 0, errors.New("triggerKey and lineText are required")
	}
	if strings.TrimSpace(bk.ExpressionTag) == "" {
		bk.ExpressionTag = "neutral"
	}
	if bk.CooldownSec < 0 {
		bk.CooldownSec = 0
	}

	var id int
	if bk.ID > 0 {
		err := Conn.QueryRow(`
			UPDATE telemetry_barks
			SET commander_id = $1, faction_id = $2, trigger_key = $3, expression_tag = $4,
			    line_text = $5, audio_path = $6, priority = $7, cooldown_sec = $8,
			    once_per_match = $9, updated_at = NOW()
			WHERE id = $10
			RETURNING id
		`, bk.CommanderID, bk.FactionID, bk.TriggerKey, bk.ExpressionTag,
			bk.LineText, strings.TrimSpace(bk.AudioPath), bk.Priority, bk.CooldownSec, bk.OncePerMatch, bk.ID).Scan(&id)
		if err != nil {
			return 0, err
		}
	} else {
		err := Conn.QueryRow(`
			INSERT INTO telemetry_barks (
				commander_id, faction_id, trigger_key, expression_tag, line_text, audio_path,
				priority, cooldown_sec, once_per_match
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			RETURNING id
		`, bk.CommanderID, bk.FactionID, bk.TriggerKey, bk.ExpressionTag,
			bk.LineText, strings.TrimSpace(bk.AudioPath), bk.Priority, bk.CooldownSec, bk.OncePerMatch).Scan(&id)
		if err != nil {
			return 0, err
		}
	}
	bk.ID = id
	_ = LoadCampaignCache()
	return id, nil
}

func DeleteTelemetryBark(id int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`DELETE FROM telemetry_barks WHERE id = $1`, id); err != nil {
		return err
	}
	return LoadCampaignCache()
}

func UpsertCampaign(c *models.Campaign) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	c.Slug = strings.TrimSpace(strings.ToLower(c.Slug))
	c.Title = strings.TrimSpace(c.Title)
	if c.Slug == "" || c.Title == "" {
		return 0, errors.New("campaign slug and title are required")
	}
	var id int
	if c.ID > 0 {
		err := Conn.QueryRow(`
			UPDATE campaigns
			SET slug = $1, title = $2, description = $3, is_open_beta = $4, updated_at = NOW()
			WHERE id = $5
			RETURNING id
		`, c.Slug, c.Title, c.Description, c.IsOpenBeta, c.ID).Scan(&id)
		if err != nil {
			return 0, err
		}
	} else {
		err := Conn.QueryRow(`
			INSERT INTO campaigns (slug, title, description, is_open_beta)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (slug) DO UPDATE SET
				title = EXCLUDED.title,
				description = EXCLUDED.description,
				is_open_beta = EXCLUDED.is_open_beta,
				updated_at = NOW()
			RETURNING id
		`, c.Slug, c.Title, c.Description, c.IsOpenBeta).Scan(&id)
		if err != nil {
			return 0, err
		}
	}
	c.ID = id
	_ = LoadCampaignCache()
	return id, nil
}

func DeleteCampaign(id int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`DELETE FROM campaigns WHERE id = $1`, id); err != nil {
		return err
	}
	return LoadCampaignCache()
}

func UpsertCampaignMission(m *models.CampaignMission) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	m.Title = strings.TrimSpace(m.Title)
	if m.CampaignID <= 0 || m.MissionOrder <= 0 || m.Title == "" {
		return 0, errors.New("campaignId, missionOrder (>0), and title are required")
	}
	if m.AllowedUnitClassIDs == nil {
		m.AllowedUnitClassIDs = make([]string, 0)
	}
	if m.RewardUnitClassIDs == nil {
		m.RewardUnitClassIDs = make([]string, 0)
	}
	m.RewardPackSlug = strings.TrimSpace(m.RewardPackSlug)
	var packSlugParam sql.NullString
	if m.RewardPackSlug != "" {
		packSlugParam = sql.NullString{String: m.RewardPackSlug, Valid: true}
	}
	if m.RewardPackCount < 0 {
		m.RewardPackCount = 0
	}
	if m.RewardCraftingResources.Tier1 < 0 {
		m.RewardCraftingResources.Tier1 = 0
	}
	if m.RewardCraftingResources.Tier2 < 0 {
		m.RewardCraftingResources.Tier2 = 0
	}
	if m.RewardCraftingResources.Tier3 < 0 {
		m.RewardCraftingResources.Tier3 = 0
	}
	allowedJSON, _ := json.Marshal(m.AllowedUnitClassIDs)
	rewardJSON, _ := json.Marshal(m.RewardUnitClassIDs)
	craftJSON, _ := json.Marshal(m.RewardCraftingResources)
	overridesStr := string(m.MissionOverridesJSON)
	if strings.TrimSpace(overridesStr) == "" || !json.Valid([]byte(overridesStr)) {
		overridesStr = "{}"
	}

	tx, err := Conn.Begin()
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	var id int
	if m.ID > 0 {
		// Fetch current campaign_id and mission_order to handle order swaps safely under UNIQUE(campaign_id, mission_order)
		var prevCampID, prevOrder int
		if err := tx.QueryRow(
			`SELECT campaign_id, mission_order FROM campaign_missions WHERE id = $1`,
			m.ID,
		).Scan(&prevCampID, &prevOrder); err != nil {
			return 0, err
		}

		// Check if another mission in the target campaign already occupies m.MissionOrder
		var conflictingID int
		conflictErr := tx.QueryRow(
			`SELECT id FROM campaign_missions WHERE campaign_id = $1 AND mission_order = $2 AND id <> $3`,
			m.CampaignID, m.MissionOrder, m.ID,
		).Scan(&conflictingID)
		if conflictErr == nil && conflictingID > 0 {
			// Move conflicting row to temporary negative order first
			if _, err := tx.Exec(`UPDATE campaign_missions SET mission_order = $1 WHERE id = $2`, -conflictingID, conflictingID); err != nil {
				return 0, err
			}
			// Update target mission into m.MissionOrder
			if err := tx.QueryRow(`
				UPDATE campaign_missions
				SET campaign_id = $1, mission_order = $2, title = $3, briefing_text = $4,
				    map_id = $5, ruleset_id = $6, enemy_commander_id = $7,
				    pre_cutscene_id = $8, post_cutscene_id = $9,
				    allowed_unit_class_ids_json = $10::jsonb,
				    reward_unit_class_ids_json = $11::jsonb,
				    reward_pack_slug = $12,
				    reward_pack_count = $13,
				    reward_crafting_resources = $14::jsonb,
				    mission_overrides_json = $15::jsonb,
				    updated_at = NOW()
				WHERE id = $16
				RETURNING id
			`, m.CampaignID, m.MissionOrder, m.Title, m.BriefingText,
				m.MapID, m.RulesetID, m.EnemyCommanderID,
				m.PreCutsceneID, m.PostCutsceneID,
				string(allowedJSON), string(rewardJSON),
				packSlugParam, m.RewardPackCount, string(craftJSON),
				overridesStr, m.ID).Scan(&id); err != nil {
				return 0, err
			}
			// Place displaced mission into previous order if same campaign, else append at end of target campaign
			swapOrder := prevOrder
			if prevCampID != m.CampaignID {
				_ = tx.QueryRow(
					`SELECT COALESCE(MAX(mission_order), 0) + 1 FROM campaign_missions WHERE campaign_id = $1 AND mission_order > 0`,
					m.CampaignID,
				).Scan(&swapOrder)
			}
			if _, err := tx.Exec(`UPDATE campaign_missions SET mission_order = $1, updated_at = NOW() WHERE id = $2`, swapOrder, conflictingID); err != nil {
				return 0, err
			}
		} else if conflictErr != nil && !errors.Is(conflictErr, sql.ErrNoRows) {
			return 0, conflictErr
		} else {
			if err := tx.QueryRow(`
				UPDATE campaign_missions
				SET campaign_id = $1, mission_order = $2, title = $3, briefing_text = $4,
				    map_id = $5, ruleset_id = $6, enemy_commander_id = $7,
				    pre_cutscene_id = $8, post_cutscene_id = $9,
				    allowed_unit_class_ids_json = $10::jsonb,
				    reward_unit_class_ids_json = $11::jsonb,
				    reward_pack_slug = $12,
				    reward_pack_count = $13,
				    reward_crafting_resources = $14::jsonb,
				    mission_overrides_json = $15::jsonb,
				    updated_at = NOW()
				WHERE id = $16
				RETURNING id
			`, m.CampaignID, m.MissionOrder, m.Title, m.BriefingText,
				m.MapID, m.RulesetID, m.EnemyCommanderID,
				m.PreCutsceneID, m.PostCutsceneID,
				string(allowedJSON), string(rewardJSON),
				packSlugParam, m.RewardPackCount, string(craftJSON),
				overridesStr, m.ID).Scan(&id); err != nil {
				return 0, err
			}
		}
	} else {
		// If inserting at an existing mission_order, shift rows >= m.MissionOrder up by +1 safely
		var exists int
		if err := tx.QueryRow(
			`SELECT COUNT(1) FROM campaign_missions WHERE campaign_id = $1 AND mission_order = $2`,
			m.CampaignID, m.MissionOrder,
		).Scan(&exists); err != nil {
			return 0, err
		}
		if exists > 0 {
			if _, err := tx.Exec(
				`UPDATE campaign_missions SET mission_order = -(mission_order + 1) WHERE campaign_id = $1 AND mission_order >= $2`,
				m.CampaignID, m.MissionOrder,
			); err != nil {
				return 0, err
			}
			if _, err := tx.Exec(
				`UPDATE campaign_missions SET mission_order = -mission_order, updated_at = NOW() WHERE campaign_id = $1 AND mission_order < 0`,
				m.CampaignID,
			); err != nil {
				return 0, err
			}
		}
		if err := tx.QueryRow(`
			INSERT INTO campaign_missions (
				campaign_id, mission_order, title, briefing_text, map_id, ruleset_id,
				enemy_commander_id, pre_cutscene_id, post_cutscene_id,
				allowed_unit_class_ids_json, reward_unit_class_ids_json,
				reward_pack_slug, reward_pack_count, reward_crafting_resources,
				mission_overrides_json
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13, $14::jsonb, $15::jsonb)
			RETURNING id
		`, m.CampaignID, m.MissionOrder, m.Title, m.BriefingText,
			m.MapID, m.RulesetID, m.EnemyCommanderID,
			m.PreCutsceneID, m.PostCutsceneID,
			string(allowedJSON), string(rewardJSON),
			packSlugParam, m.RewardPackCount, string(craftJSON),
			overridesStr).Scan(&id); err != nil {
			return 0, err
		}
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	m.ID = id
	_ = LoadCampaignCache()
	return id, nil
}

func DeleteCampaignMission(id int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`DELETE FROM campaign_missions WHERE id = $1`, id); err != nil {
		return err
	}
	return LoadCampaignCache()
}
