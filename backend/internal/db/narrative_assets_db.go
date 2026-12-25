package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"space-pirates-arena-server/internal/models"
)

// InsertNarrativeAsset persists a newly uploaded narrative media asset row.
func InsertNarrativeAsset(a *models.NarrativeAsset) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	if a.Tags == nil {
		a.Tags = make([]string, 0)
	}
	tagsJSON, _ := json.Marshal(a.Tags)

	var id int
	err := Conn.QueryRow(`
		INSERT INTO narrative_assets (
			category, label, slug, file_path, thumbnail_path, mime_type, file_size_bytes, duration_ms, tags_json
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
		RETURNING id, created_at
	`, a.Category, a.Label, a.Slug, a.FilePath, a.ThumbnailPath, a.MimeType, a.FileSizeBytes, a.DurationMs, string(tagsJSON)).
		Scan(&id, &a.CreatedAt)
	if err != nil {
		return 0, err
	}
	a.ID = id
	return id, nil
}

// ListNarrativeAssets returns narrative_assets filtered by optional category and search query, sorted newest-first.
func ListNarrativeAssets(category, query string) ([]models.NarrativeAsset, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}

	where := make([]string, 0, 2)
	args := make([]interface{}, 0, 2)
	argIdx := 1

	category = strings.TrimSpace(strings.ToLower(category))
	if category != "" && category != "all" {
		where = append(where, fmt.Sprintf("category = $%d", argIdx))
		args = append(args, category)
		argIdx++
	}

	query = strings.TrimSpace(query)
	if query != "" {
		like := "%" + query + "%"
		where = append(where, fmt.Sprintf(
			"(label ILIKE $%d OR slug ILIKE $%d OR file_path ILIKE $%d OR tags_json::text ILIKE $%d)",
			argIdx, argIdx, argIdx, argIdx,
		))
		args = append(args, like)
		argIdx++
	}

	sqlStr := `
		SELECT id, category, label, slug, file_path, COALESCE(thumbnail_path, ''), mime_type, file_size_bytes, duration_ms,
		       COALESCE(tags_json, '[]'::jsonb), created_at
		FROM narrative_assets
	`
	if len(where) > 0 {
		sqlStr += " WHERE " + strings.Join(where, " AND ")
	}
	sqlStr += " ORDER BY created_at DESC, id DESC"

	rows, err := Conn.Query(sqlStr, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.NarrativeAsset, 0)
	for rows.Next() {
		var a models.NarrativeAsset
		var dur sql.NullInt64
		var tagsRaw []byte
		if err := rows.Scan(
			&a.ID, &a.Category, &a.Label, &a.Slug, &a.FilePath, &a.ThumbnailPath, &a.MimeType,
			&a.FileSizeBytes, &dur, &tagsRaw, &a.CreatedAt,
		); err != nil {
			return nil, err
		}
		if dur.Valid {
			v := int(dur.Int64)
			a.DurationMs = &v
		}
		a.Tags = make([]string, 0)
		_ = json.Unmarshal(tagsRaw, &a.Tags)
		out = append(out, a)
	}
	return out, nil
}

// GetNarrativeAssetByID fetches a single narrative_assets row.
func GetNarrativeAssetByID(id int) (*models.NarrativeAsset, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	var a models.NarrativeAsset
	var dur sql.NullInt64
	var tagsRaw []byte
	err := Conn.QueryRow(`
		SELECT id, category, label, slug, file_path, COALESCE(thumbnail_path, ''), mime_type, file_size_bytes, duration_ms,
		       COALESCE(tags_json, '[]'::jsonb), created_at
		FROM narrative_assets
		WHERE id = $1
	`, id).Scan(
		&a.ID, &a.Category, &a.Label, &a.Slug, &a.FilePath, &a.ThumbnailPath, &a.MimeType,
		&a.FileSizeBytes, &dur, &tagsRaw, &a.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	if dur.Valid {
		v := int(dur.Int64)
		a.DurationMs = &v
	}
	a.Tags = make([]string, 0)
	_ = json.Unmarshal(tagsRaw, &a.Tags)
	return &a, nil
}

// FindNarrativeAssetReferences checks whether filePath is referenced by expressions, cutscenes, beats, barks, or missions.
func FindNarrativeAssetReferences(filePath string) ([]models.NarrativeAssetReference, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	refs := make([]models.NarrativeAssetReference, 0)
	if strings.TrimSpace(filePath) == "" {
		return refs, nil
	}

	// 1. narrative_expressions
	if rows, err := Conn.Query(`
		SELECT e.id, COALESCE(c.name, 'Character') || ' (' || e.expression_tag || ')'
		FROM narrative_expressions e
		LEFT JOIN narrative_characters c ON c.id = e.character_id
		WHERE e.sprite_path = $1
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "narrative_expressions", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	// 2. cutscenes (backdrop or music)
	if rows, err := Conn.Query(`
		SELECT id, title
		FROM cutscenes
		WHERE default_backdrop_path = $1 OR music_track = $1
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "cutscenes", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	// 3. cutscene_beats (audio or per-beat backdropOverride)
	if rows, err := Conn.Query(`
		SELECT b.id, COALESCE(cs.title, 'Cutscene') || ' · Beat #' || b.beat_order
		FROM cutscene_beats b
		LEFT JOIN cutscenes cs ON cs.id = b.cutscene_id
		WHERE b.audio_path = $1 OR COALESCE(b.stage_cue_json->>'backdropOverride', '') = $1
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "cutscene_beats", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	// 4. telemetry_barks
	if rows, err := Conn.Query(`
		SELECT id, trigger_key || ': ' || LEFT(line_text, 40)
		FROM telemetry_barks
		WHERE audio_path = $1
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "telemetry_barks", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	// 5. campaign_missions (battleMusicTrack override)
	if rows, err := Conn.Query(`
		SELECT id, 'Mission ' || mission_order || ': ' || title
		FROM campaign_missions
		WHERE COALESCE(mission_overrides_json->>'battleMusicTrack', '') = $1
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "campaign_missions", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	// 6. spa_ai_commanders (direct Lore commander portrait_path)
	if rows, err := Conn.Query(`
		SELECT commander_id, name
		FROM spa_ai_commanders
		WHERE portrait_path = $1
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "spa_ai_commanders", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	// 7. spa_sfx_bindings (global SFX cue bindings)
	if rows, err := Conn.Query(`
		SELECT asset_id, cue_key
		FROM spa_sfx_bindings
		WHERE file_path = $1
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "spa_sfx_bindings", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	// 8. spa_pilots (portrait_asset_key or background_asset_key)
	if rows, err := Conn.Query(`
		SELECT pilot_id, name
		FROM spa_pilots
		WHERE portrait_asset_key = $1 OR background_asset_key = $1
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "spa_pilots", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	// 9. lore_nations (faction symbol_asset_key)
	if rows, err := Conn.Query(`
		SELECT nation_id, name
		FROM lore_nations
		WHERE symbol_asset_key = $1
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "lore_nations", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	// 10. spa_resources (resource icon image_asset_key)
	if rows, err := Conn.Query(`
		SELECT enum_code, display_name
		FROM spa_resources
		WHERE image_asset_key = $1
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "spa_resources", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	// 11. login_showcase_config (hero slides & wild card crests)
	if rows, err := Conn.Query(`
		SELECT na.id, 'Login Spread'
		FROM narrative_assets na
		JOIN login_showcase_config lsc ON lsc.id = 1
		WHERE na.file_path = $1
		  AND (
			EXISTS (
				SELECT 1
				FROM jsonb_array_elements(COALESCE(lsc.config_json->'heroSlides', '[]'::jsonb)) elem
				WHERE elem->>'assetId' = na.id::text
			)
			OR EXISTS (
				SELECT 1
				FROM jsonb_array_elements(COALESCE(lsc.config_json->'wildCard'->'crests', '[]'::jsonb)) elem
				WHERE elem->>'assetId' = na.id::text
			)
			OR COALESCE(lsc.config_json->'wildCard'->>'fallbackAssetId', '') = na.id::text
		  )
	`, filePath); err == nil {
		for rows.Next() {
			var id int
			var lbl string
			if rows.Scan(&id, &lbl) == nil {
				refs = append(refs, models.NarrativeAssetReference{Table: "login_showcase_config", ID: id, Label: lbl})
			}
		}
		rows.Close()
	}

	return refs, nil
}

// ListSfxBindings returns all configured semantic SFX cue bindings from spa_sfx_bindings.
func ListSfxBindings() ([]models.SfxCueBinding, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	rows, err := Conn.Query(`
		SELECT cue_key, asset_id, file_path, gain, pitch_jitter, updated_at
		FROM spa_sfx_bindings
		ORDER BY cue_key ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.SfxCueBinding, 0)
	for rows.Next() {
		var b models.SfxCueBinding
		if err := rows.Scan(&b.CueKey, &b.AssetID, &b.FilePath, &b.Gain, &b.PitchJitter, &b.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, nil
}

// UpsertSfxBinding assigns an uploaded SFX asset to a semantic cue key.
func UpsertSfxBinding(cueKey string, assetID int, filePath string, gain, pitchJitter float64) (*models.SfxCueBinding, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	if gain <= 0 {
		gain = 1.0
	}
	if gain > 2.5 {
		gain = 2.5
	}
	if pitchJitter < 0 {
		pitchJitter = 0
	}
	if pitchJitter > 0.25 {
		pitchJitter = 0.25
	}
	var b models.SfxCueBinding
	err := Conn.QueryRow(`
		INSERT INTO spa_sfx_bindings (cue_key, asset_id, file_path, gain, pitch_jitter, updated_at)
		VALUES ($1, $2, $3, $4, $5, NOW())
		ON CONFLICT (cue_key) DO UPDATE SET
			asset_id = EXCLUDED.asset_id,
			file_path = EXCLUDED.file_path,
			gain = EXCLUDED.gain,
			pitch_jitter = EXCLUDED.pitch_jitter,
			updated_at = NOW()
		RETURNING cue_key, asset_id, file_path, gain, pitch_jitter, updated_at
	`, cueKey, assetID, filePath, gain, pitchJitter).Scan(
		&b.CueKey, &b.AssetID, &b.FilePath, &b.Gain, &b.PitchJitter, &b.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &b, nil
}

// DeleteSfxBinding unbinds a semantic SFX cue key (falling back to built-in synth).
func DeleteSfxBinding(cueKey string) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	_, err := Conn.Exec(`DELETE FROM spa_sfx_bindings WHERE cue_key = $1`, cueKey)
	return err
}

// DeleteNarrativeAsset deletes a row from narrative_assets by ID.
func DeleteNarrativeAsset(id int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	res, err := Conn.Exec(`DELETE FROM narrative_assets WHERE id = $1`, id)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return sql.ErrNoRows
	}
	return nil
}
