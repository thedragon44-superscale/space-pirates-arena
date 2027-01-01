package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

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
	if err := LoadCampaignCache(); err != nil {
		return id, fmt.Errorf("saved character %d, but failed to refresh CampaignCache: %w", id, err)
	}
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
	if err := LoadCampaignCache(); err != nil {
		return id, fmt.Errorf("saved expression %d, but failed to refresh CampaignCache: %w", id, err)
	}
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
			SET slug = $1, title = $2, default_backdrop_path = $3, music_track = $4,
			    is_sandbox_active = $5, updated_at = NOW()
			WHERE id = $6
			RETURNING id
		`, cs.Slug, cs.Title, cs.DefaultBackdropPath, cs.MusicTrack, cs.IsSandboxActive, cs.ID).Scan(&csID)
	} else {
		err = tx.QueryRow(`
			INSERT INTO cutscenes (
				slug, title, default_backdrop_path, music_track,
				author_id, is_published, is_sandbox_active, base_id
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			RETURNING id
		`, cs.Slug, cs.Title, cs.DefaultBackdropPath, cs.MusicTrack,
			cs.AuthorID, cs.IsPublished, cs.IsSandboxActive, cs.BaseID).Scan(&csID)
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
		cue := serializeCutsceneBeatStageCueJSON(b)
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
	if err := LoadCampaignCache(); err != nil {
		return csID, fmt.Errorf("saved cutscene %d, but failed to refresh CampaignCache: %w", csID, err)
	}
	return csID, nil
}

// serializeCutsceneBeatStageCueJSON merges optional studio fields (layers, bubbles, bottom_deck)
// into stage_cue_json without stripping any legacy or unknown JSONB keys.
func serializeCutsceneBeatStageCueJSON(b models.CutsceneBeat) string {
	cueMap := make(map[string]json.RawMessage)
	rawCue := strings.TrimSpace(string(b.StageCueJSON))
	if rawCue != "" && json.Valid([]byte(rawCue)) {
		_ = json.Unmarshal([]byte(rawCue), &cueMap)
	}

	if b.Layers != nil {
		if len(b.Layers) == 0 {
			delete(cueMap, "layers")
		} else {
			normLayers := make([]models.CutsceneStageLayer, len(b.Layers))
			for i, l := range b.Layers {
				switch l.Kind {
				case "character", "prop", "vfx":
				default:
					l.Kind = "prop"
				}
				switch l.BlendMode {
				case "normal", "screen", "add":
				default:
					l.BlendMode = "normal"
				}
				if l.Scale <= 0 {
					l.Scale = 1.0
				}
				if l.Opacity < 0 {
					l.Opacity = 0
				} else if l.Opacity > 1 {
					l.Opacity = 1
				}
				switch l.Enter {
				case "", "none", "fade", "slide_left", "slide_right", "zoom_punch":
				default:
					l.Enter = "none"
				}
				if l.EnterDelayMs != nil && *l.EnterDelayMs < 0 {
					v := 0
					l.EnterDelayMs = &v
				}
				switch l.Idle {
				case "", "none", "hover_float", "hologram_flicker", "pulse":
				default:
					l.Idle = "none"
				}
				if l.Filter != nil {
					f := *l.Filter
					if f.Brightness != nil {
						v := *f.Brightness
						if v < 0 {
							v = 0
						} else if v > 2.5 {
							v = 2.5
						}
						f.Brightness = &v
					}
					if f.Blur != nil && *f.Blur < 0 {
						v := 0.0
						f.Blur = &v
					}
					l.Filter = &f
				}
				normLayers[i] = l
			}
			if encoded, err := json.Marshal(normLayers); err == nil {
				cueMap["layers"] = encoded
			}
		}
	}

	if b.Bubbles != nil {
		if len(b.Bubbles) == 0 {
			delete(cueMap, "bubbles")
		} else {
			normBubbles := make([]models.CutsceneSpeechBubble, len(b.Bubbles))
			for i, bb := range b.Bubbles {
				switch bb.Style {
				case "standard", "shout", "comms", "thought", "narration_tag":
				default:
					bb.Style = "standard"
				}
				if bb.MaxWidth <= 0 {
					bb.MaxWidth = 28
				}
				if bb.FontScale != nil {
					v := *bb.FontScale
					if v < 0.6 {
						v = 0.6
					} else if v > 2.5 {
						v = 2.5
					}
					bb.FontScale = &v
				}
				if bb.BgOpacity != nil {
					v := *bb.BgOpacity
					if v < 0.1 {
						v = 0.1
					} else if v > 1.0 {
						v = 1.0
					}
					bb.BgOpacity = &v
				}
				if bb.MinHeight != nil && *bb.MinHeight < 0 {
					v := 0.0
					bb.MinHeight = &v
				}
				normBubbles[i] = bb
			}
			if encoded, err := json.Marshal(normBubbles); err == nil {
				cueMap["bubbles"] = encoded
			}
		}
	}

	if b.BottomDeck != nil {
		deck := *b.BottomDeck
		switch deck.Mode {
		case "monologue", "datadoc", "hidden":
		default:
			deck.Mode = "monologue"
		}
		if deck.FontScale != nil {
			v := *deck.FontScale
			if v < 0.6 {
				v = 0.6
			} else if v > 2.5 {
				v = 2.5
			}
			deck.FontScale = &v
		}
		if encoded, err := json.Marshal(deck); err == nil {
			cueMap["bottom_deck"] = encoded
		}
	}

	if len(cueMap) == 0 {
		return "{}"
	}
	encoded, err := json.Marshal(cueMap)
	if err != nil {
		return "{}"
	}
	return string(encoded)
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

func CloneCutsceneToDraft(sourceID int, authorID int) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	src, found := GetCutsceneByID(sourceID)
	if !found {
		return 0, sql.ErrNoRows
	}
	draftSlug := buildDraftSlug(src.Slug, authorID, time.Now().Unix()%100000, 120)
	baseRef := sourceID
	authorRef := authorID
	cp := src
	cp.ID = 0
	cp.Slug = draftSlug
	cp.Title = strings.TrimSpace(src.Title) + " (Draft)"
	cp.AuthorID = &authorRef
	cp.IsPublished = false
	cp.IsSandboxActive = false
	cp.BaseID = &baseRef
	return UpsertCutsceneWithBeats(&cp)
}

func SetCutsceneSandboxActive(id int, active bool) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`UPDATE cutscenes SET is_sandbox_active = $1, updated_at = NOW() WHERE id = $2 AND is_published = FALSE`, active, id); err != nil {
		return err
	}
	return LoadCampaignCache()
}

func PublishCutscene(id int) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	var title, backdrop, music string
	var baseID sql.NullInt64
	if err := tx.QueryRow(`
		SELECT title, default_backdrop_path, music_track, base_id
		FROM cutscenes WHERE id = $1
	`, id).Scan(&title, &backdrop, &music, &baseID); err != nil {
		return 0, err
	}

	targetID := id
	if baseID.Valid && baseID.Int64 > 0 {
		targetID = int(baseID.Int64)
		cleanTitle := strings.TrimSuffix(title, " (Draft)")
		if _, err := tx.Exec(`
			UPDATE cutscenes
			SET title = $1, default_backdrop_path = $2, music_track = $3,
			    is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
			WHERE id = $4
		`, cleanTitle, backdrop, music, targetID); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`DELETE FROM cutscene_beats WHERE cutscene_id = $1`, targetID); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`
			INSERT INTO cutscene_beats (
				cutscene_id, beat_order, left_character_id, left_expression,
				right_character_id, right_expression, active_side, dialogue_text, audio_path, stage_cue_json
			)
			SELECT $1, beat_order, left_character_id, left_expression,
			       right_character_id, right_expression, active_side, dialogue_text, audio_path, stage_cue_json
			FROM cutscene_beats
			WHERE cutscene_id = $2
			ORDER BY beat_order ASC
		`, targetID, id); err != nil {
			return 0, err
		}
		// Remap any campaign missions pointing at this draft cutscene to the merged live cutscene
		if _, err := tx.Exec(`UPDATE campaign_missions SET pre_cutscene_id = $1 WHERE pre_cutscene_id = $2`, targetID, id); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`UPDATE campaign_missions SET post_cutscene_id = $1 WHERE post_cutscene_id = $2`, targetID, id); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`DELETE FROM cutscenes WHERE id = $1`, id); err != nil {
			return 0, err
		}
	} else {
		cleanTitle := strings.TrimSuffix(title, " (Draft)")
		if _, err := tx.Exec(`
			UPDATE cutscenes
			SET title = $1, is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
			WHERE id = $2
		`, cleanTitle, id); err != nil {
			return 0, err
		}
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	if err := LoadCampaignCache(); err != nil {
		return targetID, fmt.Errorf("published cutscene %d, but failed to refresh CampaignCache: %w", targetID, err)
	}
	return targetID, nil
}

func DeactivateCutscene(id int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`UPDATE cutscenes SET is_published = FALSE, updated_at = NOW() WHERE id = $1`, id); err != nil {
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
	if err := LoadCampaignCache(); err != nil {
		return id, fmt.Errorf("saved telemetry bark %d, but failed to refresh CampaignCache: %w", id, err)
	}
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
	if err := LoadCampaignCache(); err != nil {
		return id, fmt.Errorf("saved campaign %d, but failed to refresh CampaignCache: %w", id, err)
	}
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
		// Fetch current campaign_id, mission_order, and publication state to handle order swaps safely
		var prevCampID, prevOrder int
		var prevPublished bool
		if err := tx.QueryRow(
			`SELECT campaign_id, mission_order, is_published FROM campaign_missions WHERE id = $1`,
			m.ID,
		).Scan(&prevCampID, &prevOrder, &prevPublished); err != nil {
			return 0, err
		}

		// Only enforce unique (campaign_id, mission_order) swaps on published live missions
		var conflictingID int
		var conflictErr error = sql.ErrNoRows
		if prevPublished {
			conflictErr = tx.QueryRow(
				`SELECT id FROM campaign_missions WHERE campaign_id = $1 AND mission_order = $2 AND id <> $3 AND is_published = TRUE`,
				m.CampaignID, m.MissionOrder, m.ID,
			).Scan(&conflictingID)
		}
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
				    is_sandbox_active = $16,
				    updated_at = NOW()
				WHERE id = $17
				RETURNING id
			`, m.CampaignID, m.MissionOrder, m.Title, m.BriefingText,
				m.MapID, m.RulesetID, m.EnemyCommanderID,
				m.PreCutsceneID, m.PostCutsceneID,
				string(allowedJSON), string(rewardJSON),
				packSlugParam, m.RewardPackCount, string(craftJSON),
				overridesStr, m.IsSandboxActive, m.ID).Scan(&id); err != nil {
				return 0, err
			}
			// Place displaced mission into previous order if same campaign, else append at end of target campaign
			swapOrder := prevOrder
			if prevCampID != m.CampaignID {
				if err := tx.QueryRow(
					`SELECT COALESCE(MAX(mission_order), 0) + 1 FROM campaign_missions WHERE campaign_id = $1 AND mission_order > 0 AND is_published = TRUE`,
					m.CampaignID,
				).Scan(&swapOrder); err != nil {
					return 0, err
				}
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
				    is_sandbox_active = $16,
				    updated_at = NOW()
				WHERE id = $17
				RETURNING id
			`, m.CampaignID, m.MissionOrder, m.Title, m.BriefingText,
				m.MapID, m.RulesetID, m.EnemyCommanderID,
				m.PreCutsceneID, m.PostCutsceneID,
				string(allowedJSON), string(rewardJSON),
				packSlugParam, m.RewardPackCount, string(craftJSON),
				overridesStr, m.IsSandboxActive, m.ID).Scan(&id); err != nil {
				return 0, err
			}
		}
	} else {
		// Only shift existing live mission orders when inserting a published live mission
		if m.IsPublished {
			var exists int
			if err := tx.QueryRow(
				`SELECT COUNT(1) FROM campaign_missions WHERE campaign_id = $1 AND mission_order = $2 AND is_published = TRUE`,
				m.CampaignID, m.MissionOrder,
			).Scan(&exists); err != nil {
				return 0, err
			}
			if exists > 0 {
				if _, err := tx.Exec(
					`UPDATE campaign_missions SET mission_order = -(mission_order + 1) WHERE campaign_id = $1 AND mission_order >= $2 AND is_published = TRUE`,
					m.CampaignID, m.MissionOrder,
				); err != nil {
					return 0, err
				}
				if _, err := tx.Exec(
					`UPDATE campaign_missions SET mission_order = -mission_order, updated_at = NOW() WHERE campaign_id = $1 AND mission_order < 0 AND is_published = TRUE`,
					m.CampaignID,
				); err != nil {
					return 0, err
				}
			}
		}
		if err := tx.QueryRow(`
			INSERT INTO campaign_missions (
				campaign_id, mission_order, title, briefing_text, map_id, ruleset_id,
				enemy_commander_id, pre_cutscene_id, post_cutscene_id,
				allowed_unit_class_ids_json, reward_unit_class_ids_json,
				reward_pack_slug, reward_pack_count, reward_crafting_resources,
				mission_overrides_json, author_id, is_published, is_sandbox_active, base_id
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13, $14::jsonb, $15::jsonb, $16, $17, $18, $19)
			RETURNING id
		`, m.CampaignID, m.MissionOrder, m.Title, m.BriefingText,
			m.MapID, m.RulesetID, m.EnemyCommanderID,
			m.PreCutsceneID, m.PostCutsceneID,
			string(allowedJSON), string(rewardJSON),
			packSlugParam, m.RewardPackCount, string(craftJSON),
			overridesStr, m.AuthorID, m.IsPublished, m.IsSandboxActive, m.BaseID).Scan(&id); err != nil {
			return 0, err
		}
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	m.ID = id
	if err := LoadCampaignCache(); err != nil {
		return id, fmt.Errorf("saved campaign mission %d, but failed to refresh CampaignCache: %w", id, err)
	}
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

func CloneCampaignMissionToDraft(sourceID int, authorID int) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	src, found := GetCampaignMissionByID(sourceID)
	if !found {
		return 0, sql.ErrNoRows
	}
	baseRef := sourceID
	authorRef := authorID
	cp := src
	cp.ID = 0
	cp.Title = strings.TrimSpace(src.Title) + " (Draft)"
	cp.AuthorID = &authorRef
	cp.IsPublished = false
	cp.IsSandboxActive = false
	cp.BaseID = &baseRef
	return UpsertCampaignMission(&cp)
}

func SetCampaignMissionSandboxActive(id int, active bool) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`UPDATE campaign_missions SET is_sandbox_active = $1, updated_at = NOW() WHERE id = $2 AND is_published = FALSE`, active, id); err != nil {
		return err
	}
	return LoadCampaignCache()
}

func CheckMissionUnpublishedDependencies(missionID int) ([]models.UnpublishedDependency, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	m, found := GetCampaignMissionByID(missionID)
	if !found {
		return nil, sql.ErrNoRows
	}
	deps := make([]models.UnpublishedDependency, 0)
	if m.MapID != nil && *m.MapID > 0 {
		var name, author string
		var pub bool
		err := Conn.QueryRow(`
			SELECT m.map_name, COALESCE(u.username, ''), m.is_published
			FROM maps m LEFT JOIN players u ON u.id = m.author_id
			WHERE m.map_id = $1
		`, *m.MapID).Scan(&name, &author, &pub)
		if err == nil && !pub {
			deps = append(deps, models.UnpublishedDependency{Type: "map", ID: *m.MapID, Label: name, AuthorUsername: author})
		}
	}
	if m.RulesetID != nil && *m.RulesetID > 0 {
		var name, author string
		var pub bool
		err := Conn.QueryRow(`
			SELECT r.name, COALESCE(u.username, ''), r.is_published
			FROM spa_rulesets r LEFT JOIN players u ON u.id = r.author_id
			WHERE r.ruleset_id = $1
		`, *m.RulesetID).Scan(&name, &author, &pub)
		if err == nil && !pub {
			deps = append(deps, models.UnpublishedDependency{Type: "ruleset", ID: *m.RulesetID, Label: name, AuthorUsername: author})
		}
	}
	if m.EnemyCommanderID != nil && *m.EnemyCommanderID > 0 {
		var name, author string
		var pub bool
		err := Conn.QueryRow(`
			SELECT p.name, COALESCE(u.username, ''), p.is_published
			FROM public.spa_pilots p LEFT JOIN players u ON u.id = p.author_id
			WHERE p.pilot_id = $1
		`, *m.EnemyCommanderID).Scan(&name, &author, &pub)
		if err == nil && !pub {
			deps = append(deps, models.UnpublishedDependency{Type: "pilot", ID: *m.EnemyCommanderID, Label: name, AuthorUsername: author})
		}
	}
	seenCS := make(map[int]bool)
	for _, csPtr := range []*int{m.PreCutsceneID, m.PostCutsceneID} {
		if csPtr == nil || *csPtr <= 0 || seenCS[*csPtr] {
			continue
		}
		seenCS[*csPtr] = true
		var title, author string
		var pub bool
		err := Conn.QueryRow(`
			SELECT c.title, COALESCE(u.username, ''), c.is_published
			FROM cutscenes c LEFT JOIN players u ON u.id = c.author_id
			WHERE c.id = $1
		`, *csPtr).Scan(&title, &author, &pub)
		if err == nil && !pub {
			deps = append(deps, models.UnpublishedDependency{Type: "cutscene", ID: *csPtr, Label: title, AuthorUsername: author})
		}
	}
	return deps, nil
}

func PublishCampaignMission(id int, cascade bool) (int, []models.UnpublishedDependency, error) {
	if Conn == nil {
		return 0, nil, errors.New("database connection is nil")
	}
	deps, err := CheckMissionUnpublishedDependencies(id)
	if err != nil {
		return 0, nil, err
	}
	if len(deps) > 0 && !cascade {
		return 0, deps, nil
	}

	// Publish referenced unpublished dependencies first when cascade=true
	if len(deps) > 0 && cascade {
		for _, dep := range deps {
			switch dep.Type {
			case "cutscene":
				if _, err := PublishCutscene(dep.ID); err != nil {
					return 0, deps, fmt.Errorf("cascade publish cutscene %d: %w", dep.ID, err)
				}
			case "map":
				if _, err := PublishEnvMap(dep.ID); err != nil {
					return 0, deps, fmt.Errorf("cascade publish map %d: %w", dep.ID, err)
				}
			case "pilot":
				if _, err := PublishPilot(dep.ID); err != nil {
					return 0, deps, fmt.Errorf("cascade publish pilot %d: %w", dep.ID, err)
				}
			case "ruleset":
				if _, err := PublishSPARuleset(dep.ID); err != nil {
					return 0, deps, fmt.Errorf("cascade publish ruleset %d: %w", dep.ID, err)
				}
			}
		}
	}

	tx, err := Conn.Begin()
	if err != nil {
		return 0, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var campID, order int
	var title, briefing string
	var mapID, rsID, cmdID, preID, postID, baseID sql.NullInt64
	var allowedRaw, rewardRaw, craftRaw, ovRaw []byte
	var packSlug sql.NullString
	var packCount int
	if err := tx.QueryRow(`
		SELECT campaign_id, mission_order, title, briefing_text, map_id, ruleset_id,
		       enemy_commander_id, pre_cutscene_id, post_cutscene_id,
		       allowed_unit_class_ids_json, reward_unit_class_ids_json,
		       reward_pack_slug, reward_pack_count, reward_crafting_resources,
		       mission_overrides_json, base_id
		FROM campaign_missions WHERE id = $1
	`, id).Scan(
		&campID, &order, &title, &briefing, &mapID, &rsID,
		&cmdID, &preID, &postID, &allowedRaw, &rewardRaw,
		&packSlug, &packCount, &craftRaw, &ovRaw, &baseID,
	); err != nil {
		return 0, nil, err
	}

	cleanTitle := strings.TrimSuffix(title, " (Draft)")
	targetID := id
	if baseID.Valid && baseID.Int64 > 0 {
		targetID = int(baseID.Int64)
		if _, err := tx.Exec(`
			UPDATE campaign_missions
			SET title = $1, briefing_text = $2, map_id = $3, ruleset_id = $4,
			    enemy_commander_id = $5, pre_cutscene_id = $6, post_cutscene_id = $7,
			    allowed_unit_class_ids_json = $8::jsonb, reward_unit_class_ids_json = $9::jsonb,
			    reward_pack_slug = $10, reward_pack_count = $11,
			    reward_crafting_resources = $12::jsonb, mission_overrides_json = $13::jsonb,
			    is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
			WHERE id = $14
		`, cleanTitle, briefing, mapID, rsID, cmdID, preID, postID,
			string(allowedRaw), string(rewardRaw), packSlug, packCount,
			string(craftRaw), string(ovRaw), targetID); err != nil {
			return 0, nil, err
		}
		if _, err := tx.Exec(`DELETE FROM campaign_missions WHERE id = $1`, id); err != nil {
			return 0, nil, err
		}
	} else {
		// Ensure live mission_order does not collide with an existing published mission
		var conflictCount int
		if err := tx.QueryRow(
			`SELECT COUNT(1) FROM campaign_missions WHERE campaign_id = $1 AND mission_order = $2 AND is_published = TRUE AND id <> $3`,
			campID, order, id,
		).Scan(&conflictCount); err != nil {
			return 0, nil, err
		}
		if conflictCount > 0 {
			if _, err := tx.Exec(
				`UPDATE campaign_missions SET mission_order = -(mission_order + 1) WHERE campaign_id = $1 AND mission_order >= $2 AND is_published = TRUE AND id <> $3`,
				campID, order, id,
			); err != nil {
				return 0, nil, err
			}
			if _, err := tx.Exec(
				`UPDATE campaign_missions SET mission_order = -mission_order, updated_at = NOW() WHERE campaign_id = $1 AND mission_order < 0 AND is_published = TRUE`,
				campID,
			); err != nil {
				return 0, nil, err
			}
		}
		if _, err := tx.Exec(`
			UPDATE campaign_missions
			SET title = $1, is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
			WHERE id = $2
		`, cleanTitle, id); err != nil {
			return 0, nil, err
		}
	}

	if err := tx.Commit(); err != nil {
		return 0, nil, err
	}
	if err := LoadCampaignCache(); err != nil {
		return targetID, nil, fmt.Errorf("published campaign mission %d, but campaign cache reload failed: %w", targetID, err)
	}
	return targetID, nil, nil
}

func DeactivateCampaignMission(id int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`UPDATE campaign_missions SET is_published = FALSE, updated_at = NOW() WHERE id = $1`, id); err != nil {
		return err
	}
	return LoadCampaignCache()
}
