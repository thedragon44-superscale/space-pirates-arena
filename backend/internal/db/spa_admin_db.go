package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"

	"space-pirates-arena-server/internal/models"
)

// --- SPACE PIRATE'S ARENA ADMIN CRUD ---

// SnapshotSPAAdminConfig returns the active ruleset, all units (including disabled), resources, and presets for Admin.
func SnapshotSPAAdminConfig() models.SPAConfigSnapshot {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()

	unitsCopy := make(map[string]models.SPAUnitConfig, len(SPACache.AllUnits))
	for k, v := range SPACache.AllUnits {
		v.ExtendedStats = models.CloneSPAUnitExtendedStats(v.ExtendedStats)
		compat := make([]string, len(v.CompatibleDoctrines))
		copy(compat, v.CompatibleDoctrines)
		v.CompatibleDoctrines = compat
		unitsCopy[k] = v
	}
	resCopy := make(map[string]models.SPAResource, len(SPACache.Resources))
	for k, v := range SPACache.Resources {
		vCopy := v
		vCopy.AllowedObjectTypes = make([]string, len(v.AllowedObjectTypes))
		copy(vCopy.AllowedObjectTypes, v.AllowedObjectTypes)
		resCopy[k] = vCopy
	}
	presetsCopy := make([]models.SPAAIPreset, len(SPACache.AllAIPresets))
	for i, p := range SPACache.AllAIPresets {
		cp := p
		cp.IndividualUnits = make([]string, len(p.IndividualUnits))
		copy(cp.IndividualUnits, p.IndividualUnits)
		cp.Squads = make([]models.SPASquadComp, len(p.Squads))
		for j, sq := range p.Squads {
			sqCopy := sq
			if sq.DoctrineTargetRef != nil {
				ref := *sq.DoctrineTargetRef
				sqCopy.DoctrineTargetRef = &ref
			}
			sqCopy.Units = make([]string, len(sq.Units))
			copy(sqCopy.Units, sq.Units)
			if len(sq.PilotIDs) > 0 {
				sqCopy.PilotIDs = make([]int, len(sq.PilotIDs))
				copy(sqCopy.PilotIDs, sq.PilotIDs)
			} else {
				sqCopy.PilotIDs = nil
			}
			cp.Squads[j] = sqCopy
		}
		cp.Battalions = make([]models.SPABattalionComp, len(p.Battalions))
		for j, bt := range p.Battalions {
			btCopy := bt
			btCopy.Units = make([]string, len(bt.Units))
			copy(btCopy.Units, bt.Units)
			cp.Battalions[j] = btCopy
		}
		presetsCopy[i] = cp
	}

	modesCopy := make([]models.SPAGameMode, len(SPACache.AllGameModes))
	for i, m := range SPACache.AllGameModes {
		modesCopy[i] = models.CloneSPAGameMode(m)
	}

	return models.SPAConfigSnapshot{
		Ruleset:      SPACache.Ruleset,
		Units:        unitsCopy,
		Resources:    resCopy,
		AIPresets:    presetsCopy,
		GameModes:    modesCopy,
		PilotCatalog: models.ClonePilotCatalogSnapshot(SPACache.PilotCatalog),
		DevTuning:    models.ToPublicSPADevTuning(SPACache.Ruleset.DevTuning),
	}
}

// SnapshotAllSPARulesets returns all configured Space Pirate's Arena ruleset profiles for Admin.
func SnapshotAllSPARulesets() []models.SPARuleset {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	out := make([]models.SPARuleset, len(SPACache.AllRulesets))
	copy(out, SPACache.AllRulesets)
	return out
}

func normalizeSPARuleset(rs *models.SPARuleset) {
	if rs.ArenaWidth < 1200 {
		rs.ArenaWidth = 3200.0
	}
	if rs.ArenaHeight < 800 {
		rs.ArenaHeight = 1800.0
	}
	if rs.TargetClusterCount < 1 {
		rs.TargetClusterCount = 1
	}
	if rs.StartingResource < 50 {
		rs.StartingResource = 50
	}
	if rs.MaxResourceMeter < rs.StartingResource {
		rs.MaxResourceMeter = rs.StartingResource
	}
	if rs.MaxActiveUnitsPerSeat < 1 {
		rs.MaxActiveUnitsPerSeat = 1
	}
	if rs.CargoDropTTLSec <= 0 {
		rs.CargoDropTTLSec = 45.0
	}
	if rs.BaseOffloadRadius <= 0 {
		rs.BaseOffloadRadius = 135.0
	}
	if rs.SquadCostMultiplier <= 0 {
		rs.SquadCostMultiplier = 1.0
	}
	if rs.BattalionCostMultiplier <= 0 {
		rs.BattalionCostMultiplier = 1.0
	}
	if rs.DeployCooldownTicks < 0 {
		rs.DeployCooldownTicks = 0
	}
	if rs.CountdownSec < 0 {
		rs.CountdownSec = 0
	}
	if rs.BaseShieldRegenPerSec < 0 {
		rs.BaseShieldRegenPerSec = 0
	}
	if rs.BaseRegenDelaySec < 0 {
		rs.BaseRegenDelaySec = 0
	}
	if rs.MatchTimeLimitSec < 0 {
		rs.MatchTimeLimitSec = 0
	}
	switch rs.TiebreakerMode {
	case "highest_capital", "highest_base_hp", "sudden_death":
	default:
		rs.TiebreakerMode = "highest_capital"
	}
	if rs.PassiveCapitalPerSec < 0 {
		rs.PassiveCapitalPerSec = 0
	}
	if rs.CargoDropPct < 0 {
		rs.CargoDropPct = 0
	} else if rs.CargoDropPct > 1.0 {
		rs.CargoDropPct = 1.0
	}
	if rs.FullCargoOffloadBonusPct < 0 {
		rs.FullCargoOffloadBonusPct = 0
	} else if rs.FullCargoOffloadBonusPct > 2.0 {
		rs.FullCargoOffloadBonusPct = 2.0
	}
	if rs.MinPlayersToStart < 1 {
		rs.MinPlayersToStart = 1
	} else if rs.MinPlayersToStart > 4 {
		rs.MinPlayersToStart = 4
	}
	if rs.BaseSafeZoneRadius < 0 {
		rs.BaseSafeZoneRadius = 0
	}
	if rs.RematchCountdownSec < 0 {
		rs.RematchCountdownSec = 0
	}
	switch rs.RematchMapMode {
	case "same", "random_arena", "rotate_arena":
	default:
		rs.RematchMapMode = "same"
	}
	if rs.DefaultArenaMapID < 0 {
		rs.DefaultArenaMapID = 0
	}
	rs.BGMTrack = models.NormalizeSPABgmTrack(rs.BGMTrack, "none")
	rs.MenuBGMTrack = models.NormalizeSPABgmTrack(rs.MenuBGMTrack, "none")
	rs.Tuning = models.NormalizeSPATuningConfig(rs.Tuning)
	rs.DevTuning = models.NormalizeSPADevTuningConfig(rs.DevTuning)
}

// PatchActiveSPADevTuning merges a partial Admin Dev Tuning patch onto the active ruleset,
// validates all bounds, persists to PostgreSQL, and reloads SPACache.
func PatchActiveSPADevTuning(patch models.SPADevTuningPatch) (models.SPADevTuningConfig, *models.DevTuningValidationError, error) {
	if Conn == nil {
		return models.SPADevTuningConfig{}, nil, errors.New("database connection is nil")
	}

	SPACache.Mu.RLock()
	activeRuleset := SPACache.Ruleset
	SPACache.Mu.RUnlock()

	if activeRuleset.RulesetID <= 0 {
		return models.SPADevTuningConfig{}, nil, errors.New("no active spa_rulesets row loaded")
	}

	merged := models.ApplySPADevTuningPatch(models.NormalizeSPADevTuningConfig(activeRuleset.DevTuning), patch)
	if vErr := models.ValidateSPADevTuningConfig(merged); vErr != nil {
		return models.SPADevTuningConfig{}, vErr, nil
	}

	devTuningJSON, err := json.Marshal(merged)
	if err != nil {
		return models.SPADevTuningConfig{}, nil, err
	}

	// Keep legacy tuning.minRenderDelayMs / maxRenderDelayMs synchronized when netcode bounds update.
	updatedTuning := activeRuleset.Tuning
	updatedTuning.MinRenderDelayMs = merged.Netcode.MinRenderDelayMs
	updatedTuning.MaxRenderDelayMs = merged.Netcode.MaxRenderDelayMs
	updatedTuning = models.NormalizeSPATuningConfig(updatedTuning)
	tuningJSON, err := json.Marshal(updatedTuning)
	if err != nil {
		return models.SPADevTuningConfig{}, nil, err
	}

	_, err = Conn.Exec(`
		UPDATE spa_rulesets
		SET dev_tuning = $1::jsonb,
		    tuning = $2::jsonb,
		    updated_at = NOW()
		WHERE ruleset_id = $3
	`, string(devTuningJSON), string(tuningJSON), activeRuleset.RulesetID)
	if err != nil {
		return models.SPADevTuningConfig{}, nil, err
	}

	if err := LoadSPAConfigCache(); err != nil {
		return models.SPADevTuningConfig{}, nil, err
	}

	SPACache.Mu.RLock()
	saved := SPACache.Ruleset.DevTuning
	SPACache.Mu.RUnlock()
	return saved, nil, nil
}

func nullableMapIDParam(id int) interface{} {
	if id > 0 {
		return id
	}
	return nil
}

// UpdateSPARuleset persists Space Pirate's Arena ruleset parameters and refreshes SPACache.
func UpdateSPARuleset(rs *models.SPARuleset) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if rs.RulesetID <= 0 {
		SPACache.Mu.RLock()
		rs.RulesetID = SPACache.Ruleset.RulesetID
		SPACache.Mu.RUnlock()
		if rs.RulesetID <= 0 {
			rs.RulesetID = 1
		}
	}
	normalizeSPARuleset(rs)
	tuningJSON, err := json.Marshal(rs.Tuning)
	if err != nil {
		return err
	}

	_, err = Conn.Exec(`
		UPDATE spa_rulesets
		SET name = COALESCE(NULLIF($1, ''), name),
		    target_cluster_count = $2,
		    starting_resource = $3,
		    max_resource_meter = $4,
		    max_active_units_per_seat = $5,
		    cargo_drop_ttl_sec = $6,
		    base_offload_radius = $7,
		    squad_cost_multiplier = $8,
		    battalion_cost_multiplier = $9,
		    deploy_cooldown_ticks = $10,
		    countdown_sec = $11,
		    base_shield_regen_per_sec = $12,
		    base_regen_delay_sec = $13,
		    enable_capital_victory = $14,
		    enable_base_destruction_victory = $15,
		    enable_bankruptcy_elimination = $16,
		    match_time_limit_sec = $17,
		    tiebreaker_mode = $18,
		    passive_capital_per_sec = $19,
		    cargo_drop_pct = $20,
		    full_cargo_offload_bonus_pct = $21,
		    min_players_to_start = $22,
		    base_safe_zone_radius = $23,
		    base_point_defense_enabled = $24,
		    allow_instant_rematch = $25,
		    rematch_countdown_sec = $26,
		    rematch_map_mode = $27,
		    reload_config_on_rematch = $28,
		    default_arena_map_id = $29,
		    tuning = $30::jsonb,
		    bgm_track = $31,
		    menu_bgm_track = $32,
		    updated_at = NOW()
		WHERE ruleset_id = $33
	`,
		strings.TrimSpace(rs.Name),
		rs.TargetClusterCount,
		rs.StartingResource,
		rs.MaxResourceMeter,
		rs.MaxActiveUnitsPerSeat,
		rs.CargoDropTTLSec,
		rs.BaseOffloadRadius,
		rs.SquadCostMultiplier,
		rs.BattalionCostMultiplier,
		rs.DeployCooldownTicks,
		rs.CountdownSec,
		rs.BaseShieldRegenPerSec,
		rs.BaseRegenDelaySec,
		rs.EnableCapitalVictory,
		rs.EnableBaseDestructionVictory,
		rs.EnableBankruptcyElimination,
		rs.MatchTimeLimitSec,
		rs.TiebreakerMode,
		rs.PassiveCapitalPerSec,
		rs.CargoDropPct,
		rs.FullCargoOffloadBonusPct,
		rs.MinPlayersToStart,
		rs.BaseSafeZoneRadius,
		rs.BasePointDefenseEnabled,
		rs.AllowInstantRematch,
		rs.RematchCountdownSec,
		rs.RematchMapMode,
		rs.ReloadConfigOnRematch,
		nullableMapIDParam(rs.DefaultArenaMapID),
		string(tuningJSON),
		rs.BGMTrack,
		rs.MenuBGMTrack,
		rs.RulesetID,
	)
	if err != nil {
		return err
	}
	return LoadSPAConfigCache()
}

// CreateSPARuleset inserts a new spa_rulesets profile (optionally activating it) and refreshes SPACache.
func CreateSPARuleset(rs *models.SPARuleset, activate bool) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	rs.Name = strings.TrimSpace(rs.Name)
	if rs.Name == "" {
		return 0, errors.New("ruleset name is required")
	}
	normalizeSPARuleset(rs)
	tuningJSON, err := json.Marshal(rs.Tuning)
	if err != nil {
		return 0, err
	}

	var newID int
	err = Conn.QueryRow(`
		INSERT INTO spa_rulesets (
			name, arena_width, arena_height, target_cluster_count,
			starting_resource, max_resource_meter, max_active_units_per_seat,
			cargo_drop_ttl_sec, base_offload_radius,
			squad_cost_multiplier, battalion_cost_multiplier,
			deploy_cooldown_ticks, countdown_sec,
			base_shield_regen_per_sec, base_regen_delay_sec,
			is_active,
			enable_capital_victory, enable_base_destruction_victory, enable_bankruptcy_elimination,
			match_time_limit_sec, tiebreaker_mode,
			passive_capital_per_sec, cargo_drop_pct, full_cargo_offload_bonus_pct,
			min_players_to_start, base_safe_zone_radius, base_point_defense_enabled,
			allow_instant_rematch, rematch_countdown_sec, rematch_map_mode,
			reload_config_on_rematch, default_arena_map_id, tuning, bgm_track, menu_bgm_track
		) VALUES (
			$1, $2, $3, $4,
			$5, $6, $7,
			$8, $9,
			$10, $11,
			$12, $13,
			$14, $15,
			FALSE,
			$16, $17, $18,
			$19, $20,
			$21, $22, $23,
			$24, $25, $26,
			$27, $28, $29,
			$30, $31, $32::jsonb, $33, $34
		)
		RETURNING ruleset_id
	`,
		rs.Name, rs.ArenaWidth, rs.ArenaHeight, rs.TargetClusterCount,
		rs.StartingResource, rs.MaxResourceMeter, rs.MaxActiveUnitsPerSeat,
		rs.CargoDropTTLSec, rs.BaseOffloadRadius,
		rs.SquadCostMultiplier, rs.BattalionCostMultiplier,
		rs.DeployCooldownTicks, rs.CountdownSec,
		rs.BaseShieldRegenPerSec, rs.BaseRegenDelaySec,
		rs.EnableCapitalVictory, rs.EnableBaseDestructionVictory, rs.EnableBankruptcyElimination,
		rs.MatchTimeLimitSec, rs.TiebreakerMode,
		rs.PassiveCapitalPerSec, rs.CargoDropPct, rs.FullCargoOffloadBonusPct,
		rs.MinPlayersToStart, rs.BaseSafeZoneRadius, rs.BasePointDefenseEnabled,
		rs.AllowInstantRematch, rs.RematchCountdownSec, rs.RematchMapMode,
		rs.ReloadConfigOnRematch, nullableMapIDParam(rs.DefaultArenaMapID), string(tuningJSON),
		rs.BGMTrack, rs.MenuBGMTrack,
	).Scan(&newID)
	if err != nil {
		return 0, err
	}
	rs.RulesetID = newID
	if activate {
		if err := ActivateSPARuleset(newID); err != nil {
			return newID, err
		}
		return newID, nil
	}
	return newID, LoadSPAConfigCache()
}

// ActivateSPARuleset marks rulesetID as the single active Arena ruleset and refreshes SPACache.
func ActivateSPARuleset(rulesetID int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if rulesetID <= 0 {
		return errors.New("valid rulesetId is required")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var exists bool
	if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM spa_rulesets WHERE ruleset_id = $1)`, rulesetID).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("ruleset %d not found", rulesetID)
	}
	if _, err := tx.Exec(`UPDATE spa_rulesets SET is_active = (ruleset_id = $1), updated_at = NOW()`, rulesetID); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return LoadSPAConfigCache()
}

// DeleteSPARuleset deletes a non-active ruleset profile and refreshes SPACache.
func DeleteSPARuleset(rulesetID int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if rulesetID <= 0 {
		return errors.New("valid rulesetId is required")
	}
	var isActive bool
	if err := Conn.QueryRow(`SELECT is_active FROM spa_rulesets WHERE ruleset_id = $1`, rulesetID).Scan(&isActive); err != nil {
		return err
	}
	if isActive {
		return errors.New("cannot delete the currently active ruleset; activate another profile first")
	}
	if _, err := Conn.Exec(`DELETE FROM spa_rulesets WHERE ruleset_id = $1`, rulesetID); err != nil {
		return err
	}
	return LoadSPAConfigCache()
}

// UpsertSPAAIPreset creates or updates a curated AI/starter preset in spa_ai_presets and refreshes SPACache.
func UpsertSPAAIPreset(p *models.SPAAIPreset) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	p.PresetKey = strings.TrimSpace(p.PresetKey)
	p.DisplayName = strings.TrimSpace(p.DisplayName)
	if p.PresetKey == "" {
		p.PresetKey = slugifyLoreKey(p.DisplayName)
	}
	if p.DisplayName == "" {
		return errors.New("displayName is required")
	}
	if p.IndividualUnits == nil {
		p.IndividualUnits = []string{}
	}
	if p.Squads == nil {
		p.Squads = []models.SPASquadComp{}
	}
	if p.Battalions == nil {
		p.Battalions = []models.SPABattalionComp{}
	}
	indivJSON, err := json.Marshal(p.IndividualUnits)
	if err != nil {
		return err
	}
	squadsJSON, err := json.Marshal(p.Squads)
	if err != nil {
		return err
	}
	battJSON, err := json.Marshal(p.Battalions)
	if err != nil {
		return err
	}

	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if p.IsStarterDefault {
		if _, err := tx.Exec(`UPDATE spa_ai_presets SET is_starter_default = FALSE WHERE preset_key <> $1`, p.PresetKey); err != nil {
			return err
		}
	}
	_, err = tx.Exec(`
		INSERT INTO spa_ai_presets (
			preset_key, display_name, description, is_starter_default,
			individual_units, squads, battalions, is_enabled, updated_at
		) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, NOW())
		ON CONFLICT (preset_key) DO UPDATE SET
			display_name = EXCLUDED.display_name,
			description = EXCLUDED.description,
			is_starter_default = EXCLUDED.is_starter_default,
			individual_units = EXCLUDED.individual_units,
			squads = EXCLUDED.squads,
			battalions = EXCLUDED.battalions,
			is_enabled = EXCLUDED.is_enabled,
			updated_at = NOW()
	`, p.PresetKey, p.DisplayName, strings.TrimSpace(p.Description), p.IsStarterDefault,
		string(indivJSON), string(squadsJSON), string(battJSON), p.IsEnabled)
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return LoadSPAConfigCache()
}

// DeleteSPAAIPreset removes an AI/starter preset (refusing to delete the starter default).
func DeleteSPAAIPreset(presetKey string) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	key := strings.TrimSpace(presetKey)
	if key == "" {
		return errors.New("presetKey is required")
	}
	var isStarter bool
	if err := Conn.QueryRow(`SELECT is_starter_default FROM spa_ai_presets WHERE preset_key = $1`, key).Scan(&isStarter); err != nil {
		return err
	}
	if isStarter {
		return errors.New("cannot delete the active starter default preset; assign another starter default first")
	}
	if _, err := Conn.Exec(`DELETE FROM spa_ai_presets WHERE preset_key = $1`, key); err != nil {
		return err
	}
	return LoadSPAConfigCache()
}

// ListArenaMapIDs returns sorted IDs of all saved 'arena' maps (used for rematch map rotation/randomization).
func ListArenaMapIDs() []int {
	if Conn == nil {
		return nil
	}
	rows, err := Conn.Query(`SELECT map_id FROM maps WHERE map_type = 'arena' AND is_universal = TRUE ORDER BY map_id ASC`)
	if err != nil {
		return nil
	}
	defer rows.Close()
	ids := make([]int, 0, 8)
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err == nil && id > 0 {
			ids = append(ids, id)
		}
	}
	return ids
}

func isValidSPAResourceKey(key string) bool {
	if len(key) < 1 || len(key) > 32 {
		return false
	}
	for i := 0; i < len(key); i++ {
		c := key[i]
		isAlphaNum := (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')
		if i == 0 && !isAlphaNum {
			return false
		}
		if !isAlphaNum && c != '_' {
			return false
		}
	}
	return true
}

// UpsertSPAResource creates or updates an spa_resources row and refreshes SPACache.
// Newly created resources automatically receive the lowest unused FlatBuffers ubyte enum_code (1..255).
func UpsertSPAResource(res *models.SPAResource) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	res.ResourceKey = strings.ToLower(strings.TrimSpace(res.ResourceKey))
	if !isValidSPAResourceKey(res.ResourceKey) {
		return errors.New("resourceKey must be 1-32 lowercase alphanumeric/underscore characters")
	}
	res.DisplayName = strings.TrimSpace(res.DisplayName)
	if res.DisplayName == "" {
		res.DisplayName = res.ResourceKey
	}
	if len(res.DisplayName) > 64 {
		res.DisplayName = res.DisplayName[:64]
	}

	res.Tier = strings.ToLower(strings.TrimSpace(res.Tier))
	switch res.Tier {
	case "common", "mid", "rare":
	default:
		res.Tier = "common"
	}

	if res.TierRank < 1 {
		res.TierRank = 1
	} else if res.TierRank > 99 {
		res.TierRank = 99
	}
	if res.DollarValuePerUnit < 1 {
		res.DollarValuePerUnit = 1
	}
	if res.YieldPerSec < 1 {
		res.YieldPerSec = 1
	}
	if res.MaxCargoValue < 1 {
		res.MaxCargoValue = 1
	}
	if res.SpawnWeight < 1 {
		res.SpawnWeight = 1
	}
	res.ColorHex = models.NormalizeHexColor(res.ColorHex, "#38bdf8")
	res.ImageAssetKey = strings.TrimSpace(res.ImageAssetKey)
	res.HarvesterUnitClass = strings.TrimSpace(res.HarvesterUnitClass)

	// Validate harvesterUnitClass against configured harvesters when SPACache is hydrated
	SPACache.Mu.RLock()
	hasUnits := len(SPACache.AllUnits) > 0
	if hasUnits {
		if res.HarvesterUnitClass == "" {
			// Default to mining_barge if present, otherwise first harvester unit
			if u, ok := SPACache.AllUnits["mining_barge"]; ok && u.IsHarvester {
				res.HarvesterUnitClass = u.UnitClass
			} else {
				for _, u := range SPACache.AllUnits {
					if u.IsHarvester {
						res.HarvesterUnitClass = u.UnitClass
						break
					}
				}
			}
		} else {
			u, ok := SPACache.AllUnits[res.HarvesterUnitClass]
			if !ok || !u.IsHarvester {
				SPACache.Mu.RUnlock()
				return fmt.Errorf("harvesterUnitClass %q is not a configured harvester unit", res.HarvesterUnitClass)
			}
		}
	}
	SPACache.Mu.RUnlock()
	if res.HarvesterUnitClass == "" {
		res.HarvesterUnitClass = "mining_barge"
	}

	cleanedAllowed := make([]string, 0, len(res.AllowedObjectTypes))
	seenType := make(map[string]bool)
	for _, t := range res.AllowedObjectTypes {
		t = strings.TrimSpace(t)
		if t != "" && !seenType[t] {
			seenType[t] = true
			cleanedAllowed = append(cleanedAllowed, t)
		}
	}
	res.AllowedObjectTypes = cleanedAllowed

	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var existingEnum int16
	err = tx.QueryRow(`SELECT enum_code FROM spa_resources WHERE resource_key = $1`, res.ResourceKey).Scan(&existingEnum)
	exists := err == nil
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	if !exists && len(res.AllowedObjectTypes) == 0 {
		res.AllowedObjectTypes = []string{"asteroid_cluster"}
	}
	allowedJSON, err := json.Marshal(res.AllowedObjectTypes)
	if err != nil {
		return err
	}

	if exists {
		res.EnumCode = existingEnum
		_, err = tx.Exec(`
			UPDATE spa_resources
			SET display_name = $1,
			    tier = $2,
			    tier_rank = $3,
			    dollar_value_per_unit = $4,
			    allowed_object_types = ARRAY(SELECT jsonb_array_elements_text($5::jsonb)),
			    harvester_unit_class = $6,
			    yield_per_sec = $7,
			    max_cargo_value = $8,
			    spawn_weight = $9,
			    color_hex = $10,
			    image_asset_key = $11
			WHERE resource_key = $12
		`,
			res.DisplayName,
			res.Tier,
			res.TierRank,
			res.DollarValuePerUnit,
			string(allowedJSON),
			res.HarvesterUnitClass,
			res.YieldPerSec,
			res.MaxCargoValue,
			res.SpawnWeight,
			res.ColorHex,
			res.ImageAssetKey,
			res.ResourceKey,
		)
		if err != nil {
			return err
		}
	} else {
		usedCodes := make(map[int16]bool)
		rows, qErr := tx.Query(`SELECT enum_code FROM spa_resources`)
		if qErr != nil {
			return qErr
		}
		for rows.Next() {
			var code int16
			if scanErr := rows.Scan(&code); scanErr == nil {
				usedCodes[code] = true
			}
		}
		rows.Close()

		var assigned int16
		for candidate := int16(1); candidate <= 255; candidate++ {
			if !usedCodes[candidate] {
				assigned = candidate
				break
			}
		}
		if assigned == 0 {
			return errors.New("maximum resource limit (255) reached")
		}
		res.EnumCode = assigned

		_, err = tx.Exec(`
			INSERT INTO spa_resources (
				resource_key, enum_code, display_name, tier, tier_rank,
				dollar_value_per_unit, allowed_object_types, harvester_unit_class,
				yield_per_sec, max_cargo_value, spawn_weight, color_hex, image_asset_key
			) VALUES (
				$1, $2, $3, $4, $5,
				$6, ARRAY(SELECT jsonb_array_elements_text($7::jsonb)), $8,
				$9, $10, $11, $12, $13
			)
		`,
			res.ResourceKey,
			res.EnumCode,
			res.DisplayName,
			res.Tier,
			res.TierRank,
			res.DollarValuePerUnit,
			string(allowedJSON),
			res.HarvesterUnitClass,
			res.YieldPerSec,
			res.MaxCargoValue,
			res.SpawnWeight,
			res.ColorHex,
			res.ImageAssetKey,
		)
		if err != nil {
			return err
		}
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	return LoadSPAConfigCache()
}

// UpdateSPAResource is kept as a backwards-compatible alias for UpsertSPAResource.
func UpdateSPAResource(res *models.SPAResource) error {
	return UpsertSPAResource(res)
}

// DeleteSPAResource removes an spa_resources row (guarding the last remaining resource) and refreshes SPACache.
func DeleteSPAResource(resourceKey string) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	key := strings.ToLower(strings.TrimSpace(resourceKey))
	if key == "" {
		return errors.New("resourceKey is required")
	}

	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var totalCount int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM spa_resources`).Scan(&totalCount); err != nil {
		return err
	}
	if totalCount <= 1 {
		return errors.New("cannot delete the last remaining resource")
	}

	res, err := tx.Exec(`DELETE FROM spa_resources WHERE resource_key = $1`, key)
	if err != nil {
		return err
	}
	if affected, _ := res.RowsAffected(); affected == 0 {
		return fmt.Errorf("resource %q not found", key)
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	return LoadSPAConfigCache()
}

// NormalizeSPAUnitConfig normalizes and clamps Space Pirate's Arena unit configuration fields.
func NormalizeSPAUnitConfig(u models.SPAUnitConfig) models.SPAUnitConfig {
	u.UnitClass = strings.TrimSpace(u.UnitClass)
	if strings.TrimSpace(u.DisplayName) == "" {
		u.DisplayName = u.UnitClass
	}
	if strings.TrimSpace(u.RoleTag) == "" {
		u.RoleTag = "Combat"
	}
	if strings.TrimSpace(u.AIBehavior) == "" {
		if u.IsBase {
			u.AIBehavior = "base_point_defense"
		} else if u.IsHarvester {
			u.AIBehavior = "harvester_gather_return"
		} else {
			u.AIBehavior = "skirmish_seek"
		}
	}

	if u.WeightClass < 1 || u.WeightClass > 10 {
		u.WeightClass = 1
	}
	if u.UnitSizePx <= 0 || math.IsNaN(u.UnitSizePx) || math.IsInf(u.UnitSizePx, 0) {
		u.UnitSizePx = models.DefaultSPAUnitSizePx(u.UnitClass, u.IsBase, u.WeightClass)
	} else {
		u.UnitSizePx = math.Round(u.UnitSizePx)
		if u.UnitSizePx < models.MinSPAUnitSizePx {
			u.UnitSizePx = models.MinSPAUnitSizePx
		} else if u.UnitSizePx > models.MaxSPAUnitSizePx {
			u.UnitSizePx = models.MaxSPAUnitSizePx
		}
	}
	if u.ResourceCost < 0 {
		u.ResourceCost = 0
	}
	if u.ShieldBase < 0 {
		u.ShieldBase = 0
	}
	if u.ShieldRegenRate < 0 || math.IsNaN(u.ShieldRegenRate) || math.IsInf(u.ShieldRegenRate, 0) {
		u.ShieldRegenRate = 0
	}
	if u.ShieldRegenDelaySec < 0 || math.IsNaN(u.ShieldRegenDelaySec) || math.IsInf(u.ShieldRegenDelaySec, 0) {
		u.ShieldRegenDelaySec = 0
	}
	if u.HealRatePerSec < 0 || math.IsNaN(u.HealRatePerSec) || math.IsInf(u.HealRatePerSec, 0) {
		u.HealRatePerSec = 0
	}
	if math.IsNaN(u.MaxHealSupply) || math.IsInf(u.MaxHealSupply, 0) {
		u.MaxHealSupply = 0
	} else if u.MaxHealSupply < 0 {
		u.MaxHealSupply = -1
	}
	u.ExtendedStats = models.NormalizeSPAUnitExtendedStats(u.ExtendedStats)
	if u.HullBase <= 0 {
		u.HullBase = 100.0
	}
	if u.Speed < 0 {
		u.Speed = 0
	}
	if (!u.IsBase || u.UnitClass == "flagship") && u.Speed == 0 {
		u.Speed = 2.0
	}
	if u.TurnRate <= 0 {
		u.TurnRate = 0.1
	}
	if u.TurnRate > 0.8 {
		u.TurnRate = u.TurnRate / 60.0
	}
	if u.MaxCooldown < 1 {
		u.MaxCooldown = 15
	}
	u.ProjType = models.NormalizeSPAProjType(u.ProjType, u.CanFire)
	if u.CanFire {
		if u.ProjectileSpeed <= 0 {
			u.ProjectileSpeed = 18.0
		}
		if u.ProjectileRange <= 0 {
			u.ProjectileRange = 420.0
		}
		if u.OptimalRange <= 0 {
			u.OptimalRange = math.Round(u.ProjectileRange * 0.7)
		}
	}
	if u.MaxAmmo <= 0 {
		u.MaxAmmo = -1
	}
	if u.IsHarvester {
		if u.CargoCapacity <= 0 {
			u.CargoCapacity = 100
		}
		if u.HarvestRatePerSec <= 0 {
			u.HarvestRatePerSec = 10
		}
	}
	u.DefaultBaseLoopSlug = strings.TrimSpace(u.DefaultBaseLoopSlug)
	u.CompatibleDoctrines = models.NormalizeSPACompatibleDoctrines(u.CompatibleDoctrines, u.IsBase, u.IsHarvester, u.HealRatePerSec)
	u.CompiledPayload = models.CompilePayloadSpec(u)
	return u
}

// UpsertSPAUnitConfig inserts or updates an spa_unit_configs row and refreshes SPACache.
func UpsertSPAUnitConfig(u *models.SPAUnitConfig) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	hydrated := NormalizeSPAUnitConfig(*u)
	if hydrated.UnitClass == "" {
		return errors.New("unitClass is required")
	}

	compatJSON, err := json.Marshal(hydrated.CompatibleDoctrines)
	if err != nil {
		return err
	}
	extJSON, err := json.Marshal(hydrated.ExtendedStats)
	if err != nil {
		return err
	}

	_, err = Conn.Exec(`
		INSERT INTO spa_unit_configs (
			unit_class, display_name, role_tag, weight_class, unit_size_px, resource_cost,
			is_base, unified_vitals, is_harvester, is_command_ship,
			cargo_capacity, harvest_rate_per_sec,
			ai_behavior, proj_type, can_fire,
			shield_base, hull_base, shield_regen_rate, shield_regen_delay_sec, heal_rate_per_sec, max_heal_supply,
			speed, turn_rate,
			damage_per_shot, max_cooldown, projectile_speed, projectile_range, optimal_range,
			max_ammo, cryo_radius, cryo_duration_seconds, cryo_slow_factor, rally_aura_radius,
			is_enabled, default_base_loop_slug, compatible_doctrines, extended_stats, updated_at
		) VALUES (
			$1,$2,$3,$4,$5,$6,
			$7,$8,$9,$10,
			$11,$12,
			$13,$14,$15,
			$16,$17,$18,$19,$20,$21,
			$22,$23,
			$24,$25,$26,$27,$28,
			$29,$30,$31,$32,$33,
			$34,NULLIF($35, ''),$36::jsonb,$37::jsonb,NOW()
		)
		ON CONFLICT (unit_class)
		DO UPDATE SET
			display_name = EXCLUDED.display_name,
			role_tag = EXCLUDED.role_tag,
			weight_class = EXCLUDED.weight_class,
			unit_size_px = EXCLUDED.unit_size_px,
			resource_cost = EXCLUDED.resource_cost,
			is_base = EXCLUDED.is_base,
			unified_vitals = EXCLUDED.unified_vitals,
			is_harvester = EXCLUDED.is_harvester,
			is_command_ship = EXCLUDED.is_command_ship,
			cargo_capacity = EXCLUDED.cargo_capacity,
			harvest_rate_per_sec = EXCLUDED.harvest_rate_per_sec,
			ai_behavior = EXCLUDED.ai_behavior,
			proj_type = EXCLUDED.proj_type,
			can_fire = EXCLUDED.can_fire,
			shield_base = EXCLUDED.shield_base,
			hull_base = EXCLUDED.hull_base,
			shield_regen_rate = EXCLUDED.shield_regen_rate,
			shield_regen_delay_sec = EXCLUDED.shield_regen_delay_sec,
			heal_rate_per_sec = EXCLUDED.heal_rate_per_sec,
			max_heal_supply = EXCLUDED.max_heal_supply,
			speed = EXCLUDED.speed,
			turn_rate = EXCLUDED.turn_rate,
			damage_per_shot = EXCLUDED.damage_per_shot,
			max_cooldown = EXCLUDED.max_cooldown,
			projectile_speed = EXCLUDED.projectile_speed,
			projectile_range = EXCLUDED.projectile_range,
			optimal_range = EXCLUDED.optimal_range,
			max_ammo = EXCLUDED.max_ammo,
			cryo_radius = EXCLUDED.cryo_radius,
			cryo_duration_seconds = EXCLUDED.cryo_duration_seconds,
			cryo_slow_factor = EXCLUDED.cryo_slow_factor,
			rally_aura_radius = EXCLUDED.rally_aura_radius,
			is_enabled = EXCLUDED.is_enabled,
			default_base_loop_slug = EXCLUDED.default_base_loop_slug,
			compatible_doctrines = EXCLUDED.compatible_doctrines,
			extended_stats = EXCLUDED.extended_stats,
			updated_at = NOW()
	`,
		hydrated.UnitClass, hydrated.DisplayName, hydrated.RoleTag, hydrated.WeightClass, hydrated.UnitSizePx, hydrated.ResourceCost,
		hydrated.IsBase, hydrated.UnifiedVitals, hydrated.IsHarvester, hydrated.IsCommandShip,
		hydrated.CargoCapacity, hydrated.HarvestRatePerSec,
		hydrated.AIBehavior, hydrated.ProjType, hydrated.CanFire,
		hydrated.ShieldBase, hydrated.HullBase, hydrated.ShieldRegenRate, hydrated.ShieldRegenDelaySec, hydrated.HealRatePerSec, hydrated.MaxHealSupply,
		hydrated.Speed, hydrated.TurnRate,
		hydrated.DamagePerShot, hydrated.MaxCooldown, hydrated.ProjectileSpeed, hydrated.ProjectileRange, hydrated.OptimalRange,
		hydrated.MaxAmmo, hydrated.CryoRadius, hydrated.CryoDurationSeconds, hydrated.CryoSlowFactor, hydrated.RallyAuraRadius,
		hydrated.IsEnabled, hydrated.DefaultBaseLoopSlug, string(compatJSON), string(extJSON),
	)
	if err != nil {
		return err
	}
	return LoadSPAConfigCache()
}

// DeleteSPAUnitConfig removes a non-base unit from spa_unit_configs and refreshes SPACache.
func DeleteSPAUnitConfig(unitClass string) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	cls := strings.TrimSpace(unitClass)
	if cls == "" {
		return errors.New("unitClass is required")
	}
	if cls == "corner_base" {
		return errors.New("cannot delete corner_base")
	}
	_, err := Conn.Exec(`DELETE FROM spa_unit_configs WHERE unit_class = $1 AND is_base = FALSE`, cls)
	if err != nil {
		return err
	}
	return LoadSPAConfigCache()
}

// UpsertSPAGameMode inserts or updates a data-driven Arena game mode and refreshes SPACache.
func UpsertSPAGameMode(m *models.SPAGameMode) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	norm := models.NormalizeSPAGameMode(*m)
	if norm.ModeKey == "" {
		return errors.New("modeKey is required")
	}
	if !norm.IsEnabled {
		var otherEnabled int
		if err := Conn.QueryRow(`SELECT COUNT(*) FROM spa_game_modes WHERE is_enabled = TRUE AND mode_key <> $1`, norm.ModeKey).Scan(&otherEnabled); err != nil {
			return err
		}
		if otherEnabled == 0 {
			return errors.New("cannot disable the last remaining enabled game mode")
		}
	}
	mapsJSON, err := json.Marshal(norm.CompatibleMapIDs)
	if err != nil {
		return err
	}
	rulesJSON, err := json.Marshal(norm.Rules)
	if err != nil {
		return err
	}
	winJSON, err := json.Marshal(norm.WinConditions)
	if err != nil {
		return err
	}
	showJSON, err := json.Marshal(norm.ShowcaseUnits)
	if err != nil {
		return err
	}
	_, err = Conn.Exec(`
		INSERT INTO spa_game_modes (
			mode_key, display_name, description, accent_color,
			is_builtin, is_enabled, display_order,
			requires_base_anchors, compatible_map_ids, min_seats, max_seats,
			rules, win_conditions, showcase_scene, showcase_units, updated_at
		) VALUES (
			$1, $2, $3, $4,
			FALSE, $5, $6,
			$7, $8::jsonb, $9, $10,
			$11::jsonb, $12::jsonb, $13, $14::jsonb, NOW()
		)
		ON CONFLICT (mode_key)
		DO UPDATE SET
			display_name = EXCLUDED.display_name,
			description = EXCLUDED.description,
			accent_color = EXCLUDED.accent_color,
			is_enabled = EXCLUDED.is_enabled,
			display_order = EXCLUDED.display_order,
			requires_base_anchors = EXCLUDED.requires_base_anchors,
			compatible_map_ids = EXCLUDED.compatible_map_ids,
			min_seats = EXCLUDED.min_seats,
			max_seats = EXCLUDED.max_seats,
			rules = EXCLUDED.rules,
			win_conditions = EXCLUDED.win_conditions,
			showcase_scene = EXCLUDED.showcase_scene,
			showcase_units = EXCLUDED.showcase_units,
			updated_at = NOW()
	`,
		norm.ModeKey, norm.DisplayName, norm.Description, norm.AccentColor,
		norm.IsEnabled, norm.DisplayOrder,
		norm.RequiresBaseAnchors, string(mapsJSON), norm.MinSeats, norm.MaxSeats,
		string(rulesJSON), string(winJSON), norm.ShowcaseScene, string(showJSON),
	)
	if err != nil {
		return err
	}
	*m = norm
	return LoadSPAConfigCache()
}

// DeleteSPAGameMode removes a non-builtin game mode and refreshes SPACache.
func DeleteSPAGameMode(modeKey string) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	key := strings.TrimSpace(modeKey)
	if key == "" {
		return errors.New("modeKey is required")
	}
	var isBuiltin bool
	if err := Conn.QueryRow(`SELECT is_builtin FROM spa_game_modes WHERE mode_key = $1`, key).Scan(&isBuiltin); err == sql.ErrNoRows {
		return errors.New("game mode not found")
	} else if err != nil {
		return err
	}
	if isBuiltin {
		return errors.New("cannot delete a built-in game mode")
	}
	var otherEnabled int
	if err := Conn.QueryRow(`SELECT COUNT(*) FROM spa_game_modes WHERE is_enabled = TRUE AND mode_key <> $1`, key).Scan(&otherEnabled); err != nil {
		return err
	}
	if otherEnabled == 0 {
		return errors.New("cannot delete the last remaining enabled game mode")
	}
	if _, err := Conn.Exec(`DELETE FROM spa_game_modes WHERE mode_key = $1 AND is_builtin = FALSE`, key); err != nil {
		return err
	}
	return LoadSPAConfigCache()
}

