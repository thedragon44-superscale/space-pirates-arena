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

const maxNarrativeAssetSlugLen = 160

// buildNarrativeDraftSlug generates a draft slug guaranteed to fit within VARCHAR(160)
// (both bytes and runes, valid UTF-8) while preserving the unique draft suffix intact.
func buildNarrativeDraftSlug(baseSlug string, authorID int, suffixNum int64) string {
	return buildDraftSlug(baseSlug, authorID, suffixNum, maxNarrativeAssetSlugLen)
}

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
			category, label, slug, file_path, thumbnail_path, mime_type, file_size_bytes, duration_ms, tags_json,
			author_id, is_published, is_sandbox_active, base_id
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13)
		RETURNING id, created_at
	`, a.Category, a.Label, a.Slug, a.FilePath, a.ThumbnailPath, a.MimeType, a.FileSizeBytes, a.DurationMs, string(tagsJSON),
		a.AuthorID, a.IsPublished, a.IsSandboxActive, a.BaseID).
		Scan(&id, &a.CreatedAt)
	if err != nil {
		return 0, err
	}
	a.ID = id
	return id, nil
}

// ListNarrativeAssets returns published narrative_assets filtered by optional category and search query.
func ListNarrativeAssets(category, query string) ([]models.NarrativeAsset, error) {
	return ListNarrativeAssetsScoped(category, query, models.ContentScopeFilter{Scope: "live"})
}

// ListNarrativeAssetsScoped returns narrative_assets filtered by category, search query, and ContentScopeFilter.
func ListNarrativeAssetsScoped(category, query string, filter models.ContentScopeFilter) ([]models.NarrativeAsset, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}

	where := make([]string, 0, 4)
	args := make([]interface{}, 0, 4)
	argIdx := 1

	category = strings.TrimSpace(strings.ToLower(category))
	if category != "" && category != "all" {
		where = append(where, fmt.Sprintf("na.category = $%d", argIdx))
		args = append(args, category)
		argIdx++
	}

	query = strings.TrimSpace(query)
	if query != "" {
		like := "%" + query + "%"
		where = append(where, fmt.Sprintf(
			"(na.label ILIKE $%d OR na.slug ILIKE $%d OR na.file_path ILIKE $%d OR na.tags_json::text ILIKE $%d)",
			argIdx, argIdx, argIdx, argIdx,
		))
		args = append(args, like)
		argIdx++
	}

	if filter.IncludeAuthorSandboxID > 0 {
		where = append(where, fmt.Sprintf("(na.is_published = TRUE OR (na.is_published = FALSE AND na.is_sandbox_active = TRUE AND na.author_id = $%d))", argIdx))
		args = append(args, filter.IncludeAuthorSandboxID)
		argIdx++
	} else if filter.Scope == "drafts" {
		where = append(where, "na.is_published = FALSE")
		if filter.AuthorID > 0 {
			where = append(where, fmt.Sprintf("na.author_id = $%d", argIdx))
			args = append(args, filter.AuthorID)
			argIdx++
		}
	} else {
		where = append(where, "na.is_published = TRUE")
	}

	sqlStr := `
		SELECT na.id, na.category, na.label, na.slug, na.file_path, COALESCE(na.thumbnail_path, ''),
		       na.mime_type, na.file_size_bytes, na.duration_ms,
		       COALESCE(na.tags_json, '[]'::jsonb),
		       na.author_id, COALESCE(u.username, ''), na.is_published, na.is_sandbox_active, na.base_id,
		       na.created_at
		FROM narrative_assets na
		LEFT JOIN players u ON u.id = na.author_id
	`
	if len(where) > 0 {
		sqlStr += " WHERE " + strings.Join(where, " AND ")
	}
	sqlStr += " ORDER BY na.created_at DESC, na.id DESC"

	rows, err := Conn.Query(sqlStr, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.NarrativeAsset, 0)
	for rows.Next() {
		var a models.NarrativeAsset
		var dur, authorID, baseID sql.NullInt64
		var tagsRaw []byte
		if err := rows.Scan(
			&a.ID, &a.Category, &a.Label, &a.Slug, &a.FilePath, &a.ThumbnailPath, &a.MimeType,
			&a.FileSizeBytes, &dur, &tagsRaw,
			&authorID, &a.AuthorUsername, &a.IsPublished, &a.IsSandboxActive, &baseID,
			&a.CreatedAt,
		); err != nil {
			return nil, err
		}
		if dur.Valid {
			v := int(dur.Int64)
			a.DurationMs = &v
		}
		if authorID.Valid {
			v := int(authorID.Int64)
			a.AuthorID = &v
		}
		if baseID.Valid {
			v := int(baseID.Int64)
			a.BaseID = &v
		}
		a.Tags = make([]string, 0)
		_ = json.Unmarshal(tagsRaw, &a.Tags)
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	sort.SliceStable(out, func(i, j int) bool {
		switch filter.SortBy {
		case "name_asc":
			return strings.ToLower(out[i].Label) < strings.ToLower(out[j].Label)
		case "author_asc":
			if strings.ToLower(out[i].AuthorUsername) != strings.ToLower(out[j].AuthorUsername) {
				return strings.ToLower(out[i].AuthorUsername) < strings.ToLower(out[j].AuthorUsername)
			}
			return out[i].CreatedAt.After(out[j].CreatedAt)
		default:
			if !out[i].CreatedAt.Equal(out[j].CreatedAt) {
				return out[i].CreatedAt.After(out[j].CreatedAt)
			}
			return out[i].ID > out[j].ID
		}
	})
	return out, nil
}

// GetNarrativeAssetByID fetches a single narrative_assets row.
func GetNarrativeAssetByID(id int) (*models.NarrativeAsset, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	var a models.NarrativeAsset
	var dur, authorID, baseID sql.NullInt64
	var tagsRaw []byte
	err := Conn.QueryRow(`
		SELECT na.id, na.category, na.label, na.slug, na.file_path, COALESCE(na.thumbnail_path, ''),
		       na.mime_type, na.file_size_bytes, na.duration_ms,
		       COALESCE(na.tags_json, '[]'::jsonb),
		       na.author_id, COALESCE(u.username, ''), na.is_published, na.is_sandbox_active, na.base_id,
		       na.created_at
		FROM narrative_assets na
		LEFT JOIN players u ON u.id = na.author_id
		WHERE na.id = $1
	`, id).Scan(
		&a.ID, &a.Category, &a.Label, &a.Slug, &a.FilePath, &a.ThumbnailPath, &a.MimeType,
		&a.FileSizeBytes, &dur, &tagsRaw,
		&authorID, &a.AuthorUsername, &a.IsPublished, &a.IsSandboxActive, &baseID,
		&a.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	if dur.Valid {
		v := int(dur.Int64)
		a.DurationMs = &v
	}
	if authorID.Valid {
		v := int(authorID.Int64)
		a.AuthorID = &v
	}
	if baseID.Valid {
		v := int(baseID.Int64)
		a.BaseID = &v
	}
	a.Tags = make([]string, 0)
	_ = json.Unmarshal(tagsRaw, &a.Tags)
	return &a, nil
}

func UpdateNarrativeAssetMeta(id int, label string, tags []string, isSandboxActive *bool) (*models.NarrativeAsset, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	if tags == nil {
		tags = make([]string, 0)
	}
	tagsJSON, _ := json.Marshal(tags)
	if isSandboxActive != nil {
		_, err := Conn.Exec(`
			UPDATE narrative_assets
			   SET label = COALESCE(NULLIF($1, ''), label),
			       tags_json = $2::jsonb,
			       is_sandbox_active = CASE WHEN is_published = FALSE THEN $3 ELSE FALSE END
			 WHERE id = $4
		`, strings.TrimSpace(label), string(tagsJSON), *isSandboxActive, id)
		if err != nil {
			return nil, err
		}
	} else {
		_, err := Conn.Exec(`
			UPDATE narrative_assets
			   SET label = COALESCE(NULLIF($1, ''), label),
			       tags_json = $2::jsonb
			 WHERE id = $3
		`, strings.TrimSpace(label), string(tagsJSON), id)
		if err != nil {
			return nil, err
		}
	}
	return GetNarrativeAssetByID(id)
}

func CloneNarrativeAssetToDraft(sourceID int, authorID int) (*models.NarrativeAsset, error) {
	src, err := GetNarrativeAssetByID(sourceID)
	if err != nil {
		return nil, err
	}
	baseRef := sourceID
	authorRef := authorID
	cp := *src
	cp.ID = 0
	cp.Slug = buildNarrativeDraftSlug(src.Slug, authorID, time.Now().Unix()%100000)
	cp.Label = strings.TrimSpace(src.Label) + " (Draft)"
	cp.AuthorID = &authorRef
	cp.IsPublished = false
	cp.IsSandboxActive = false
	cp.BaseID = &baseRef
	if _, err := InsertNarrativeAsset(&cp); err != nil {
		return nil, err
	}
	return GetNarrativeAssetByID(cp.ID)
}

func SetNarrativeAssetSandboxActive(id int, active bool) error {
	_, err := Conn.Exec(`UPDATE narrative_assets SET is_sandbox_active = $1 WHERE id = $2 AND is_published = FALSE`, active, id)
	return err
}

func PublishNarrativeAsset(id int) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}

	tx, err := Conn.Begin()
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	var draft models.NarrativeAsset
	var dur, baseID sql.NullInt64
	var tagsRaw []byte
	if err := tx.QueryRow(`
		SELECT id, label, file_path, COALESCE(thumbnail_path, ''), mime_type,
		       file_size_bytes, duration_ms, COALESCE(tags_json, '[]'::jsonb), base_id
		FROM narrative_assets
		WHERE id = $1
		FOR UPDATE
	`, id).Scan(
		&draft.ID, &draft.Label, &draft.FilePath, &draft.ThumbnailPath, &draft.MimeType,
		&draft.FileSizeBytes, &dur, &tagsRaw, &baseID,
	); err != nil {
		return 0, err
	}
	if dur.Valid {
		v := int(dur.Int64)
		draft.DurationMs = &v
	}

	cleanLabel := strings.TrimSuffix(draft.Label, " (Draft)")
	targetID := id

	if baseID.Valid && baseID.Int64 > 0 {
		targetID = int(baseID.Int64)
		if len(tagsRaw) == 0 {
			tagsRaw = []byte("[]")
		}
		res, err := tx.Exec(`
			UPDATE narrative_assets
			   SET label = $1, file_path = $2, thumbnail_path = $3, mime_type = $4,
			       file_size_bytes = $5, duration_ms = $6, tags_json = $7::jsonb,
			       is_published = TRUE, is_sandbox_active = FALSE
			 WHERE id = $8
		`, cleanLabel, draft.FilePath, draft.ThumbnailPath, draft.MimeType,
			draft.FileSizeBytes, draft.DurationMs, string(tagsRaw), targetID)
		if err != nil {
			return 0, err
		}
		aff, err := res.RowsAffected()
		if err != nil {
			return 0, err
		}
		if aff == 0 {
			return 0, sql.ErrNoRows
		}

		// Remap FK-referencing tables before deleting the draft row so ON DELETE CASCADE
		// cannot wipe live SFX bindings or orphan child drafts.
		if _, err := tx.Exec(`
			UPDATE spa_sfx_bindings
			   SET asset_id = $1, file_path = $2, updated_at = NOW()
			 WHERE asset_id = $3 OR asset_id = $1
		`, targetID, draft.FilePath, id); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`
			UPDATE narrative_assets
			   SET base_id = $1
			 WHERE base_id = $2
		`, targetID, id); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`DELETE FROM narrative_assets WHERE id = $1`, id); err != nil {
			return 0, err
		}
	} else {
		res, err := tx.Exec(`
			UPDATE narrative_assets
			   SET label = $1, is_published = TRUE, is_sandbox_active = FALSE
			 WHERE id = $2
		`, cleanLabel, id)
		if err != nil {
			return 0, err
		}
		aff, err := res.RowsAffected()
		if err != nil {
			return 0, err
		}
		if aff == 0 {
			return 0, sql.ErrNoRows
		}
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	InvalidateLoginShowcaseCache()
	return targetID, nil
}

func DeactivateNarrativeAsset(id int) error {
	if _, err := Conn.Exec(`UPDATE narrative_assets SET is_published = FALSE WHERE id = $1`, id); err != nil {
		return err
	}
	InvalidateLoginShowcaseCache()
	return nil
}

// FindNarrativeAssetReferences checks whether filePath is referenced by any narrative, lore, campaign, store, or showcase table.
func FindNarrativeAssetReferences(filePath string) ([]models.NarrativeAssetReference, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	refs := make([]models.NarrativeAssetReference, 0)
	if strings.TrimSpace(filePath) == "" {
		return refs, nil
	}

	appendRefs := func(table, query string, args ...any) error {
		rows, err := Conn.Query(query, args...)
		if err != nil {
			return fmt.Errorf("check narrative asset references in %s: %w", table, err)
		}
		defer rows.Close()
		for rows.Next() {
			var id int
			var lbl string
			if err := rows.Scan(&id, &lbl); err != nil {
				return fmt.Errorf("scan narrative asset reference in %s: %w", table, err)
			}
			refs = append(refs, models.NarrativeAssetReference{Table: table, ID: id, Label: lbl})
		}
		if err := rows.Err(); err != nil {
			return fmt.Errorf("iterate narrative asset references in %s: %w", table, err)
		}
		return nil
	}

	// 1. narrative_expressions
	if err := appendRefs("narrative_expressions", `
		SELECT e.id, COALESCE(c.name, 'Character') || ' (' || e.expression_tag || ')'
		FROM narrative_expressions e
		LEFT JOIN narrative_characters c ON c.id = e.character_id
		WHERE e.sprite_path = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 2. narrative_characters (portrait_base_path)
	if err := appendRefs("narrative_characters", `
		SELECT id, name
		FROM narrative_characters
		WHERE portrait_base_path = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 3. cutscenes (backdrop or music)
	if err := appendRefs("cutscenes", `
		SELECT id, title
		FROM cutscenes
		WHERE default_backdrop_path = $1 OR music_track = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 4. cutscene_beats (audio, per-beat backdropOverride, or freeform stage layer asset_url)
	if err := appendRefs("cutscene_beats", `
		SELECT b.id, COALESCE(cs.title, 'Cutscene') || ' · Beat #' || b.beat_order
		FROM cutscene_beats b
		LEFT JOIN cutscenes cs ON cs.id = b.cutscene_id
		WHERE b.audio_path = $1
		   OR COALESCE(b.stage_cue_json->>'backdropOverride', '') = $1
		   OR EXISTS (
		       SELECT 1
		       FROM jsonb_array_elements(COALESCE(b.stage_cue_json->'layers', '[]'::jsonb)) elem
		       WHERE COALESCE(elem->>'asset_url', '') = $1
		   )
	`, filePath); err != nil {
		return nil, err
	}

	// 5. telemetry_barks
	if err := appendRefs("telemetry_barks", `
		SELECT id, trigger_key || ': ' || LEFT(line_text, 40)
		FROM telemetry_barks
		WHERE audio_path = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 6. campaign_missions (battleMusicTrack override)
	if err := appendRefs("campaign_missions", `
		SELECT id, 'Mission ' || mission_order || ': ' || title
		FROM campaign_missions
		WHERE COALESCE(mission_overrides_json->>'battleMusicTrack', '') = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 7. spa_ai_commanders (direct Lore commander portrait_path)
	if err := appendRefs("spa_ai_commanders", `
		SELECT commander_id, name
		FROM spa_ai_commanders
		WHERE portrait_path = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 8. spa_sfx_bindings (global SFX cue bindings)
	if err := appendRefs("spa_sfx_bindings", `
		SELECT asset_id, cue_key
		FROM spa_sfx_bindings
		WHERE file_path = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 9. spa_pilots (portrait_asset_key or background_asset_key)
	if err := appendRefs("spa_pilots", `
		SELECT pilot_id, name
		FROM spa_pilots
		WHERE portrait_asset_key = $1 OR background_asset_key = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 10. lore_nations (faction symbol_asset_key)
	if err := appendRefs("lore_nations", `
		SELECT nation_id, name
		FROM lore_nations
		WHERE symbol_asset_key = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 11. lore_naval_ranks (rank symbol_key)
	if err := appendRefs("lore_naval_ranks", `
		SELECT rank_id, title
		FROM lore_naval_ranks
		WHERE symbol_key = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 12. spa_resources (resource icon image_asset_key)
	if err := appendRefs("spa_resources", `
		SELECT enum_code, display_name
		FROM spa_resources
		WHERE image_asset_key = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 13. store_listings (image_url or thumbnail_url)
	if err := appendRefs("store_listings", `
		SELECT id, title
		FROM store_listings
		WHERE image_url = $1 OR thumbnail_url = $1
	`, filePath); err != nil {
		return nil, err
	}

	// 14. login_showcase_config (hero slides & wild card crests)
	if err := appendRefs("login_showcase_config", `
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
	`, filePath); err != nil {
		return nil, err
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
	if err := rows.Err(); err != nil {
		return nil, err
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
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return sql.ErrNoRows
	}
	InvalidateLoginShowcaseCache()
	return nil
}
