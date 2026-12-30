package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"

	"space-pirates-arena-server/internal/models"
)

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

func validateFleetCommanderPilotID(commanderID *int) error {
	if commanderID == nil || *commanderID <= 0 {
		return nil
	}
	var isFC bool
	err := Conn.QueryRow(
		`SELECT is_fleet_commander FROM public.spa_pilots WHERE pilot_id = $1`,
		*commanderID,
	).Scan(&isFC)
	if errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("commander pilot %d does not exist", *commanderID)
	}
	if err != nil {
		return err
	}
	if !isFC {
		return fmt.Errorf("pilot %d is not a Fleet Commander (is_fleet_commander = false)", *commanderID)
	}
	return nil
}

func UpsertTelemetryBark(bk *models.TelemetryBark) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	if err := validateFleetCommanderPilotID(bk.CommanderID); err != nil {
		return 0, err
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

	if err := validateFleetCommanderPilotID(m.EnemyCommanderID); err != nil {
		return 0, err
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
