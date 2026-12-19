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

	return refs, nil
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
