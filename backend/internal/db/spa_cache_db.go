package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"sort"
	"strings"
	"sync"

	"space-pirates-arena-server/internal/models"
)

var (
	ErrInvalidSPALoadout = errors.New("invalid Space Pirate's Arena loadout")
)

// SPAConfigCache holds thread-safe in-memory Space Pirate's Arena configs hydrated from PostgreSQL.
// Live rooms take an immutable SnapshotSPAConfig() at creation time (and refresh on rematch if configured).
type SPAConfigCache struct {
	Mu           sync.RWMutex
	Loaded       bool
	Ruleset      models.SPARuleset
	AllRulesets  []models.SPARuleset
	Units        map[string]models.SPAUnitConfig // enabled units only (key: unit_class)
	AllUnits     map[string]models.SPAUnitConfig // all units including disabled (for Admin)
	Resources    map[string]models.SPAResource   // key: resource_key
	AIPresets    []models.SPAAIPreset            // enabled presets only
	AllAIPresets []models.SPAAIPreset            // all presets including disabled (for Admin)
	GameModes         []models.SPAGameMode                   // enabled game modes only
	AllGameModes      []models.SPAGameMode                   // all game modes including disabled (for Admin)
	Cosmetics              []models.SPACosmeticItem               // active cosmetic catalog items
	CosmeticsByWireID      map[uint16]models.SPACosmeticItem      // O(1) lookup by FlatBuffers uint16 wire_id
	CosmeticsBySlug        map[string]models.SPACosmeticItem      // O(1) lookup by slug
	CosmeticKits           []models.SPACosmeticKit                // active pilot/commander signature cosmetic kits
	CosmeticKitsByWireID   map[uint16]models.SPACosmeticKit       // O(1) lookup by FlatBuffers uint16 wire_id
	CosmeticKitsByID       map[int]models.SPACosmeticKit          // O(1) lookup by sp_cosmetic_kits.id
	CosmeticCatalogVersion int64                                  // monotonic version for client LUT & thumbnail invalidation
	PlayerCosmetics        map[int]*models.SPAPlayerCosmeticsSnapshot // cached player entitlements & loadouts
	PilotCatalog           models.PilotCatalogSnapshot                // 100% DB-driven pilot ranks, catalogs, pilots & evo trees
}

var SPACache = &SPAConfigCache{
	AllRulesets:            make([]models.SPARuleset, 0),
	Units:                  make(map[string]models.SPAUnitConfig),
	AllUnits:               make(map[string]models.SPAUnitConfig),
	Resources:              make(map[string]models.SPAResource),
	AIPresets:              make([]models.SPAAIPreset, 0),
	AllAIPresets:           make([]models.SPAAIPreset, 0),
	GameModes:              models.DefaultSPAGameModes(),
	AllGameModes:           models.DefaultSPAGameModes(),
	PilotCatalog:           models.NewEmptyPilotCatalogSnapshot(),
	Cosmetics:              make([]models.SPACosmeticItem, 0),
	CosmeticsByWireID:      make(map[uint16]models.SPACosmeticItem),
	CosmeticsBySlug:        make(map[string]models.SPACosmeticItem),
	CosmeticKits:           make([]models.SPACosmeticKit, 0),
	CosmeticKitsByWireID:   make(map[uint16]models.SPACosmeticKit),
	CosmeticKitsByID:       make(map[int]models.SPACosmeticKit),
	CosmeticCatalogVersion: 1,
	PlayerCosmetics:        make(map[int]*models.SPAPlayerCosmeticsSnapshot),
}

func scanSPARulesetRow(scan func(dest ...interface{}) error) (models.SPARuleset, error) {
	var rs models.SPARuleset
	var defaultMapID, authorID, baseID sql.NullInt64
	var tuningRaw []byte
	var devTuningRaw []byte
	err := scan(
		&rs.RulesetID, &rs.Name, &rs.ArenaWidth, &rs.ArenaHeight, &rs.TargetClusterCount,
		&rs.StartingResource, &rs.MaxResourceMeter, &rs.MaxActiveUnitsPerSeat,
		&rs.CargoDropTTLSec, &rs.BaseOffloadRadius,
		&rs.SquadCostMultiplier, &rs.BattalionCostMultiplier,
		&rs.DeployCooldownTicks, &rs.CountdownSec,
		&rs.BaseShieldRegenPerSec, &rs.BaseRegenDelaySec,
		&rs.IsActive, &rs.UpdatedAt,
		&rs.EnableCapitalVictory, &rs.EnableBaseDestructionVictory, &rs.EnableBankruptcyElimination,
		&rs.MatchTimeLimitSec, &rs.TiebreakerMode,
		&rs.PassiveCapitalPerSec, &rs.CargoDropPct, &rs.FullCargoOffloadBonusPct,
		&rs.MinPlayersToStart, &rs.BaseSafeZoneRadius, &rs.BasePointDefenseEnabled,
		&rs.AllowInstantRematch, &rs.RematchCountdownSec, &rs.RematchMapMode,
		&rs.ReloadConfigOnRematch, &defaultMapID, &tuningRaw,
		&rs.BGMTrack, &rs.MenuBGMTrack, &devTuningRaw,
		&authorID, &rs.AuthorUsername, &rs.IsPublished, &rs.IsSandboxActive, &baseID,
	)
	if err != nil {
		return rs, err
	}
	if defaultMapID.Valid && defaultMapID.Int64 > 0 {
		rs.DefaultArenaMapID = int(defaultMapID.Int64)
	}
	if authorID.Valid {
		v := int(authorID.Int64)
		rs.AuthorID = &v
	}
	if baseID.Valid {
		v := int(baseID.Int64)
		rs.BaseID = &v
	}
	rs.BGMTrack = models.NormalizeSPABgmTrack(rs.BGMTrack, "none")
	rs.MenuBGMTrack = models.NormalizeSPABgmTrack(rs.MenuBGMTrack, "none")
	rs.Tuning = models.DefaultSPATuningConfig()
	if len(tuningRaw) > 0 {
		_ = json.Unmarshal(tuningRaw, &rs.Tuning)
	}
	rs.Tuning = models.NormalizeSPATuningConfig(rs.Tuning)
	rs.DevTuning = models.DefaultSPADevTuningConfig()
	if len(devTuningRaw) > 0 && string(devTuningRaw) != "{}" {
		var patch models.SPADevTuningPatch
		if err := json.Unmarshal(devTuningRaw, &patch); err == nil {
			rs.DevTuning = models.ApplySPADevTuningPatch(rs.DevTuning, patch)
		}
	}
	rs.DevTuning = models.NormalizeSPADevTuningConfig(rs.DevTuning)
	return rs, nil
}

// hydrateSPAGameModeRules unmarshals raw game-mode rules JSONB into rules and hydrates
// omitted legacy/default keys from the currently cached active ruleset (or safe defaults).
func hydrateSPAGameModeRules(rawJSON []byte, rules *models.SPAGameModeRules) {
	var rs models.SPARuleset
	SPACache.Mu.RLock()
	if SPACache.Loaded {
		rs = SPACache.Ruleset
	}
	SPACache.Mu.RUnlock()
	hydrateSPAGameModeRulesWithRuleset(rawJSON, rules, rs)
}

func hydrateSPAGameModeRulesWithRuleset(rawJSON []byte, rules *models.SPAGameModeRules, rs models.SPARuleset) {
	if rules == nil {
		return
	}
	rules.MatchTimeLimitSec = -1
	_ = json.Unmarshal(rawJSON, rules)

	var rawKeys map[string]json.RawMessage
	_ = json.Unmarshal(rawJSON, &rawKeys)

	if rules.StartingResource <= 0 && rs.StartingResource > 0 {
		rules.StartingResource = rs.StartingResource
	}
	if rules.MaxResourceMeter <= 0 && rs.MaxResourceMeter > 0 {
		rules.MaxResourceMeter = rs.MaxResourceMeter
	}
	if _, ok := rawKeys["passiveCapitalPerSec"]; !ok {
		rules.PassiveCapitalPerSec = rs.PassiveCapitalPerSec
	}
	if rules.MaxActiveUnitsPerSeat <= 0 && rs.MaxActiveUnitsPerSeat > 0 {
		rules.MaxActiveUnitsPerSeat = rs.MaxActiveUnitsPerSeat
	}
	if _, ok := rawKeys["matchTimeLimitSec"]; !ok || rules.MatchTimeLimitSec < 0 {
		rules.MatchTimeLimitSec = rs.MatchTimeLimitSec
	}
	if _, ok := rawKeys["tiebreakerMode"]; !ok || strings.TrimSpace(rules.TiebreakerMode) == "" {
		rules.TiebreakerMode = rs.TiebreakerMode
	}
	if _, ok := rawKeys["basePointDefenseEnabled"]; !ok {
		rules.BasePointDefenseEnabled = rules.SpawnBase && rs.BasePointDefenseEnabled
	}
	if _, ok := rawKeys["baseSafeZoneRadius"]; !ok && rules.SpawnBase {
		rules.BaseSafeZoneRadius = rs.BaseSafeZoneRadius
	}
	if rules.BaseHealthIsResource && rules.BaseRaidDamagePerDrop <= 0 {
		rules.BaseRaidDamagePerDrop = rs.Tuning.BaseRaidDamagePerDrop
	}
	if rules.BaseHealthIsResource && rules.BaseRaidCargoValue <= 0 {
		rules.BaseRaidCargoValue = rs.Tuning.BaseRaidCargoValue
	}
	if _, ok := rawKeys["cargoBoxColorHex"]; !ok || strings.TrimSpace(rules.CargoBoxColorHex) == "" {
		rules.CargoBoxColorHex = rs.Tuning.CargoBoxColorHex
	}
	// Hydrate Migration 059 defaults when loading pre-059 JSONB rows so booleans & sentinels never zero out.
	if _, ok := rawKeys["keepDerelictBaseOnElim"]; !ok {
		rules.KeepDerelictBaseOnElim = rules.SpawnBase && rules.BaseHealthIsResource
	}
	if _, ok := rawKeys["allowTeams"]; !ok {
		rules.AllowTeams = true
	}
	if _, ok := rawKeys["sharedAlliedHealing"]; !ok {
		rules.SharedAlliedHealing = true
	}
	if _, ok := rawKeys["enableHarvesters"]; !ok {
		rules.EnableHarvesters = true
	}
	if _, ok := rawKeys["deployCooldownMult"]; !ok {
		rules.DeployCooldownMult = 1.0
	}
	if _, ok := rawKeys["cargoDropPctOverride"]; !ok {
		rules.CargoDropPctOverride = -1
	}
	// Hydrate Mode Builder Upgrade defaults for pre-existing JSONB rows.
	if _, ok := rawKeys["allowPlayerPilots"]; !ok {
		rules.AllowPlayerPilots = true
	}
	if _, ok := rawKeys["respawnPreservesPilots"]; !ok {
		rules.RespawnPreservesPilots = true
	}
	if _, ok := rawKeys["duelMaxSquadSize"]; !ok || rules.DuelMaxSquadSize <= 0 {
		if rules.MatchFormat == "solo_duel" {
			rules.DuelMaxSquadSize = 1
		} else {
			rules.DuelMaxSquadSize = 5
		}
	}
}

// LoadSPAConfigCache loads spa_rulesets, spa_resources, spa_unit_configs, and spa_ai_presets into SPACache.
func LoadSPAConfigCache() error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}

	// 1. Live published rulesets only (active ruleset is first active row, or first row fallback)
	rsRows, err := Conn.Query(`
		SELECT
			r.ruleset_id, r.name, r.arena_width, r.arena_height, r.target_cluster_count,
			r.starting_resource, r.max_resource_meter, r.max_active_units_per_seat,
			r.cargo_drop_ttl_sec, r.base_offload_radius,
			r.squad_cost_multiplier, r.battalion_cost_multiplier,
			r.deploy_cooldown_ticks, r.countdown_sec,
			r.base_shield_regen_per_sec, r.base_regen_delay_sec,
			r.is_active, r.updated_at,
			r.enable_capital_victory, r.enable_base_destruction_victory, r.enable_bankruptcy_elimination,
			r.match_time_limit_sec, r.tiebreaker_mode,
			r.passive_capital_per_sec, r.cargo_drop_pct, r.full_cargo_offload_bonus_pct,
			r.min_players_to_start, r.base_safe_zone_radius, r.base_point_defense_enabled,
			r.allow_instant_rematch, r.rematch_countdown_sec, r.rematch_map_mode,
			r.reload_config_on_rematch, r.default_arena_map_id, COALESCE(r.tuning, '{}'::jsonb),
			COALESCE(r.bgm_track, 'none'), COALESCE(r.menu_bgm_track, 'none'),
			COALESCE(r.dev_tuning, '{}'::jsonb),
			r.author_id, COALESCE(u.username, ''), r.is_published, r.is_sandbox_active, r.base_id
		FROM spa_rulesets r
		LEFT JOIN players u ON u.id = r.author_id
		WHERE r.is_published = TRUE
		ORDER BY r.is_active DESC, r.ruleset_id ASC
	`)
	if err != nil {
		return fmt.Errorf("load spa_rulesets (run migration 049 if columns missing): %w", err)
	}
	defer rsRows.Close()

	allRulesets := make([]models.SPARuleset, 0, 4)
	for rsRows.Next() {
		item, scanErr := scanSPARulesetRow(rsRows.Scan)
		if scanErr != nil {
			return fmt.Errorf("scan spa_rulesets: %w", scanErr)
		}
		allRulesets = append(allRulesets, item)
	}
	if err := rsRows.Err(); err != nil {
		return fmt.Errorf("iterate spa_rulesets: %w", err)
	}
	if len(allRulesets) == 0 {
		return errors.New("no spa_rulesets rows found (run migration 014)")
	}
	rs := allRulesets[0]
	for _, item := range allRulesets {
		if item.IsActive {
			rs = item
			break
		}
	}

	// 2. Resources
	resRows, err := Conn.Query(`
		SELECT
			resource_key, enum_code, display_name, tier,
			tier_rank, dollar_value_per_unit, COALESCE(array_to_json(allowed_object_types), '[]'::json),
			harvester_unit_class, yield_per_sec, max_cargo_value, spawn_weight, color_hex,
			COALESCE(image_asset_key, '')
		FROM spa_resources
		ORDER BY tier_rank ASC, enum_code ASC
	`)
	if err != nil {
		return fmt.Errorf("load spa_resources (run migration 034 if columns missing): %w", err)
	}
	defer resRows.Close()

	resources := make(map[string]models.SPAResource)
	for resRows.Next() {
		var r models.SPAResource
		var allowedRaw []byte
		if err := resRows.Scan(
			&r.ResourceKey, &r.EnumCode, &r.DisplayName, &r.Tier,
			&r.TierRank, &r.DollarValuePerUnit, &allowedRaw,
			&r.HarvesterUnitClass, &r.YieldPerSec, &r.MaxCargoValue, &r.SpawnWeight, &r.ColorHex,
			&r.ImageAssetKey,
		); err != nil {
			return fmt.Errorf("scan spa_resources: %w", err)
		}
		r.AllowedObjectTypes = make([]string, 0)
		_ = json.Unmarshal(allowedRaw, &r.AllowedObjectTypes)
		resources[r.ResourceKey] = r
	}
	if err := resRows.Err(); err != nil {
		return fmt.Errorf("iterate spa_resources: %w", err)
	}

	// 3. Unit configs (LIVE PUBLISHED ONLY in SPACache; drafts stay isolated per-author)
	unitRows, err := Conn.Query(`
		SELECT
			uc.unit_class, uc.display_name, uc.role_tag, uc.weight_class, uc.unit_size_px, uc.resource_cost,
			uc.is_base, uc.unified_vitals, uc.is_harvester, uc.is_command_ship,
			uc.cargo_capacity, uc.harvest_rate_per_sec,
			uc.ai_behavior, uc.proj_type, uc.can_fire,
			uc.shield_base, uc.hull_base, uc.shield_regen_rate, uc.shield_regen_delay_sec, uc.heal_rate_per_sec, uc.max_heal_supply,
			uc.speed, uc.turn_rate,
			uc.damage_per_shot, uc.max_cooldown, uc.projectile_speed, uc.projectile_range, uc.optimal_range,
			uc.max_ammo, uc.cryo_radius, uc.cryo_duration_seconds, uc.cryo_slow_factor, uc.rally_aura_radius, uc.is_enabled,
			COALESCE(uc.default_base_loop_slug, ''),
			COALESCE(uc.compatible_doctrines, '[]'::jsonb),
			COALESCE(uc.extended_stats, '{}'::jsonb),
			uc.author_id, COALESCE(u.username, ''), uc.is_published, uc.is_sandbox_active, uc.base_id
		FROM spa_unit_configs uc
		LEFT JOIN players u ON u.id = uc.author_id
		WHERE uc.is_published = TRUE
		ORDER BY uc.weight_class ASC, uc.resource_cost ASC, uc.unit_class ASC
	`)
	if err != nil {
		return fmt.Errorf("load spa_unit_configs (run migration 014/021/039/064 if columns missing): %w", err)
	}
	defer unitRows.Close()

	units := make(map[string]models.SPAUnitConfig)
	allUnits := make(map[string]models.SPAUnitConfig)
	for unitRows.Next() {
		var u models.SPAUnitConfig
		var compatRaw, extRaw []byte
		var authorID sql.NullInt64
		var baseID sql.NullString
		if err := unitRows.Scan(
			&u.UnitClass, &u.DisplayName, &u.RoleTag, &u.WeightClass, &u.UnitSizePx, &u.ResourceCost,
			&u.IsBase, &u.UnifiedVitals, &u.IsHarvester, &u.IsCommandShip,
			&u.CargoCapacity, &u.HarvestRatePerSec,
			&u.AIBehavior, &u.ProjType, &u.CanFire,
			&u.ShieldBase, &u.HullBase, &u.ShieldRegenRate, &u.ShieldRegenDelaySec, &u.HealRatePerSec, &u.MaxHealSupply,
			&u.Speed, &u.TurnRate,
			&u.DamagePerShot, &u.MaxCooldown, &u.ProjectileSpeed, &u.ProjectileRange, &u.OptimalRange,
			&u.MaxAmmo, &u.CryoRadius, &u.CryoDurationSeconds, &u.CryoSlowFactor, &u.RallyAuraRadius, &u.IsEnabled,
			&u.DefaultBaseLoopSlug, &compatRaw, &extRaw,
			&authorID, &u.AuthorUsername, &u.IsPublished, &u.IsSandboxActive, &baseID,
		); err != nil {
			return fmt.Errorf("scan spa_unit_configs: %w", err)
		}
		if authorID.Valid {
			v := int(authorID.Int64)
			u.AuthorID = &v
		}
		if baseID.Valid {
			v := baseID.String
			u.BaseID = &v
		}
		if u.TurnRate > 0.8 {
			u.TurnRate = u.TurnRate / 60.0
		}
		if u.UnitSizePx <= 0 {
			u.UnitSizePx = models.DefaultSPAUnitSizePx(u.UnitClass, u.IsBase, u.WeightClass)
		} else if u.UnitSizePx < models.MinSPAUnitSizePx {
			u.UnitSizePx = models.MinSPAUnitSizePx
		} else if u.UnitSizePx > models.MaxSPAUnitSizePx {
			u.UnitSizePx = models.MaxSPAUnitSizePx
		}
		u.ProjType = models.NormalizeSPAProjType(u.ProjType, u.CanFire)
		if u.MaxAmmo <= 0 {
			u.MaxAmmo = -1
		}
		u.CompatibleDoctrines = []string{}
		if len(compatRaw) > 0 {
			_ = json.Unmarshal(compatRaw, &u.CompatibleDoctrines)
		}
		u.CompatibleDoctrines = models.NormalizeSPACompatibleDoctrines(u.CompatibleDoctrines, u.IsBase, u.IsHarvester, u.HealRatePerSec)
		u.ExtendedStats = models.DefaultSPAUnitExtendedStats()
		if len(extRaw) > 0 {
			_ = json.Unmarshal(extRaw, &u.ExtendedStats)
		}
		u.ExtendedStats = models.NormalizeSPAUnitExtendedStats(u.ExtendedStats)
		u.CompiledPayload = models.CompilePayloadSpec(u)
		allUnits[u.UnitClass] = u
		if u.IsEnabled {
			units[u.UnitClass] = u
		}
	}
	if err := unitRows.Err(); err != nil {
		return fmt.Errorf("iterate spa_unit_configs: %w", err)
	}

	// 4. AI & Starter presets (load all; enabled subset in AIPresets, full set in AllAIPresets)
	presetRows, err := Conn.Query(`
		SELECT
			preset_key, display_name, description, is_starter_default,
			individual_units, squads, battalions, is_enabled
		FROM spa_ai_presets
		ORDER BY is_starter_default DESC, preset_key ASC
	`)
	if err != nil {
		return fmt.Errorf("load spa_ai_presets: %w", err)
	}
	defer presetRows.Close()

	presets := make([]models.SPAAIPreset, 0)
	allPresets := make([]models.SPAAIPreset, 0)
	for presetRows.Next() {
		var p models.SPAAIPreset
		var indivRaw, squadsRaw, battRaw []byte
		if err := presetRows.Scan(
			&p.PresetKey, &p.DisplayName, &p.Description, &p.IsStarterDefault,
			&indivRaw, &squadsRaw, &battRaw, &p.IsEnabled,
		); err != nil {
			return fmt.Errorf("scan spa_ai_presets: %w", err)
		}
		p.IndividualUnits = make([]string, 0)
		p.Squads = make([]models.SPASquadComp, 0)
		p.Battalions = make([]models.SPABattalionComp, 0)
		_ = json.Unmarshal(indivRaw, &p.IndividualUnits)
		_ = json.Unmarshal(squadsRaw, &p.Squads)
		_ = json.Unmarshal(battRaw, &p.Battalions)
		for i := range p.Squads {
			p.Squads[i].Doctrine, p.Squads[i].DoctrineTargetRef = models.NormalizeSPASquadDoctrine(p.Squads[i].Doctrine, p.Squads[i].DoctrineTargetRef)
		}
		allPresets = append(allPresets, p)
		if p.IsEnabled {
			presets = append(presets, p)
		}
	}
	if err := presetRows.Err(); err != nil {
		return fmt.Errorf("iterate spa_ai_presets: %w", err)
	}

	// 5. Data-driven Game Modes (LIVE PUBLISHED ONLY in SPACache)
	gameModes := make([]models.SPAGameMode, 0)
	allGameModes := make([]models.SPAGameMode, 0)
	modeRows, modeErr := Conn.Query(`
		SELECT
			gm.mode_key, gm.display_name, gm.description, gm.accent_color,
			gm.is_builtin, gm.is_enabled, gm.display_order,
			gm.requires_base_anchors, COALESCE(gm.compatible_map_ids, '[]'::jsonb), gm.min_seats, gm.max_seats,
			COALESCE(gm.rules, '{}'::jsonb), COALESCE(gm.win_conditions, '{}'::jsonb),
			gm.showcase_scene, COALESCE(gm.showcase_units, '[]'::jsonb), gm.updated_at,
			gm.author_id, COALESCE(u.username, ''), gm.is_published, gm.is_sandbox_active, gm.base_id
		FROM spa_game_modes gm
		LEFT JOIN players u ON u.id = gm.author_id
		WHERE gm.is_published = TRUE
		ORDER BY gm.display_order ASC, gm.mode_key ASC
	`)
	if modeErr != nil {
		return fmt.Errorf("load spa_game_modes: %w", modeErr)
	}
	defer modeRows.Close()
	for modeRows.Next() {
		var m models.SPAGameMode
		var mapsRaw, rulesRaw, winRaw, showRaw []byte
		var authorID sql.NullInt64
		var baseID sql.NullString
		if err := modeRows.Scan(
			&m.ModeKey, &m.DisplayName, &m.Description, &m.AccentColor,
			&m.IsBuiltin, &m.IsEnabled, &m.DisplayOrder,
			&m.RequiresBaseAnchors, &mapsRaw, &m.MinSeats, &m.MaxSeats,
			&rulesRaw, &winRaw, &m.ShowcaseScene, &showRaw, &m.UpdatedAt,
			&authorID, &m.AuthorUsername, &m.IsPublished, &m.IsSandboxActive, &baseID,
		); err != nil {
			return fmt.Errorf("scan spa_game_modes: %w", err)
		}
		if authorID.Valid {
			v := int(authorID.Int64)
			m.AuthorID = &v
		}
		if baseID.Valid {
			v := baseID.String
			m.BaseID = &v
		}
		_ = json.Unmarshal(mapsRaw, &m.CompatibleMapIDs)
		hydrateSPAGameModeRulesWithRuleset(rulesRaw, &m.Rules, rs)
		_ = json.Unmarshal(winRaw, &m.WinConditions)
		_ = json.Unmarshal(showRaw, &m.ShowcaseUnits)
		m = models.NormalizeSPAGameMode(m)
		allGameModes = append(allGameModes, m)
		if m.IsEnabled {
			gameModes = append(gameModes, m)
		}
	}
	if err := modeRows.Err(); err != nil {
		return fmt.Errorf("iterate spa_game_modes: %w", err)
	}

	cosmetics, cosByWire, cosBySlug, cosErr := querySPACosmeticsCatalog()
	if cosErr != nil {
		return fmt.Errorf("load sp_cosmetic_items into SPACache (run migration 027 if missing): %w", cosErr)
	}

	cosmeticKits, kitsByWire, kitsByID, kitsErr := querySPACosmeticKitsCatalog()
	if kitsErr != nil {
		return fmt.Errorf("load sp_cosmetic_kits into SPACache (run migration 044 if missing): %w", kitsErr)
	}

	pilotCatalog, pilotErr := queryPilotCatalogSnapshot()
	if pilotErr != nil {
		return fmt.Errorf("load pilot catalog into SPACache (ensure migration 030 is applied): %w", pilotErr)
	}

	SPACache.Mu.Lock()
	SPACache.Loaded = true
	SPACache.Ruleset = rs
	SPACache.AllRulesets = allRulesets
	SPACache.Resources = resources
	SPACache.Units = units
	SPACache.AllUnits = allUnits
	SPACache.AIPresets = presets
	SPACache.AllAIPresets = allPresets
	SPACache.GameModes = gameModes
	SPACache.AllGameModes = allGameModes
	SPACache.Cosmetics = cosmetics
	SPACache.CosmeticsByWireID = cosByWire
	SPACache.CosmeticsBySlug = cosBySlug
	SPACache.CosmeticKits = cosmeticKits
	SPACache.CosmeticKitsByWireID = kitsByWire
	SPACache.CosmeticKitsByID = kitsByID
	SPACache.CosmeticCatalogVersion++
	SPACache.PilotCatalog = pilotCatalog
	if SPACache.PlayerCosmetics == nil {
		SPACache.PlayerCosmetics = make(map[int]*models.SPAPlayerCosmeticsSnapshot)
	}
	SPACache.Mu.Unlock()

	log.Printf("⚔️ Loaded Space Pirate's Arena config cache: ruleset=%q (%d profiles, %d/%d RES, cap=%d), %d/%d units enabled, %d resources, %d/%d presets, %d cosmetics, %d cosmetic kits, %d pilot ranks / %d doctrines / %d skills / %d perks / %d pilots",
		rs.Name, len(allRulesets), rs.StartingResource, rs.MaxResourceMeter, rs.MaxActiveUnitsPerSeat, len(units), len(allUnits), len(resources), len(presets), len(allPresets), len(cosmetics), len(cosmeticKits),
		len(pilotCatalog.RanksOrdered), len(pilotCatalog.DoctrinesByID), len(pilotCatalog.SkillsByID), len(pilotCatalog.PerksByID), len(pilotCatalog.PilotsByID))
	return nil
}

// IsSPACacheLoaded reports whether SPACache has been populated, safely under RLock.
func IsSPACacheLoaded() bool {
	SPACache.Mu.RLock()
	loaded := SPACache.Loaded
	SPACache.Mu.RUnlock()
	return loaded
}

// SnapshotSPAConfig returns a deep-copied immutable snapshot for a new Arena room or API response.
func SnapshotSPAConfig() models.SPAConfigSnapshot {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()

	unitsCopy := make(map[string]models.SPAUnitConfig, len(SPACache.Units))
	for k, v := range SPACache.Units {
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
	presetsCopy := make([]models.SPAAIPreset, len(SPACache.AIPresets))
	for i, p := range SPACache.AIPresets {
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

	modesCopy := make([]models.SPAGameMode, len(SPACache.GameModes))
	for i, m := range SPACache.GameModes {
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

// ComputeSPASquadCost computes the integer resource cost of a Squad Comp.
func ComputeSPASquadCost(sq models.SPASquadComp, units map[string]models.SPAUnitConfig, mult float64) (int32, bool) {
	if len(sq.Units) == 0 {
		return 0, false
	}
	if mult <= 0 {
		mult = 1.0
	}
	var sum int32
	for _, cls := range sq.Units {
		cfg, ok := units[cls]
		if !ok || !cfg.IsEnabled || cfg.IsBase {
			return 0, false
		}
		sum += cfg.ResourceCost
	}
	if mult == 1.0 {
		return sum, true
	}
	return int32(math.Round(float64(sum) * mult)), true
}

// ComputeSPABattalionCost computes the integer resource cost of a Battalion Comp (command ship + escorts).
func ComputeSPABattalionCost(bt models.SPABattalionComp, units map[string]models.SPAUnitConfig, mult float64) (int32, bool) {
	if mult <= 0 {
		mult = 1.0
	}
	var sum int32
	count := 0
	if strings.TrimSpace(bt.CommandUnit) != "" {
		cfg, ok := units[bt.CommandUnit]
		if !ok || !cfg.IsEnabled || cfg.IsBase {
			return 0, false
		}
		sum += cfg.ResourceCost
		count++
	}
	for _, cls := range bt.Units {
		cfg, ok := units[cls]
		if !ok || !cfg.IsEnabled || cfg.IsBase {
			return 0, false
		}
		sum += cfg.ResourceCost
		count++
	}
	if count == 0 {
		return 0, false
	}
	if mult == 1.0 {
		return sum, true
	}
	return int32(math.Round(float64(sum) * mult)), true
}

// ComputeLoadoutMinDeployCost finds the cheapest deployable squad in a loadout (squad-only mode).
func ComputeLoadoutMinDeployCost(loadout models.SPAPlayerLoadout, snap models.SPAConfigSnapshot) int32 {
	var minCost int32 = math.MaxInt32
	for _, sq := range loadout.Squads {
		if c, ok := ComputeSPASquadCost(sq, snap.Units, snap.Ruleset.SquadCostMultiplier); ok && c > 0 && c < minCost {
			minCost = c
		}
	}
	if minCost == math.MaxInt32 {
		// Fallback to global cheapest enabled non-base unit in the ruleset
		for _, cfg := range snap.Units {
			if cfg.IsEnabled && !cfg.IsBase && cfg.ResourceCost > 0 && cfg.ResourceCost < minCost {
				minCost = cfg.ResourceCost
			}
		}
	}
	if minCost == math.MaxInt32 {
		return 50
	}
	return minCost
}

// PresetToLoadout converts an SPAAIPreset into a normalized SPAPlayerLoadout structure.
func PresetToLoadout(p models.SPAAIPreset) models.SPAPlayerLoadout {
	indiv := make([]string, len(p.IndividualUnits))
	copy(indiv, p.IndividualUnits)
	squads := make([]models.SPASquadComp, len(p.Squads))
	for i, sq := range p.Squads {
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
		squads[i] = sqCopy
	}
	batts := make([]models.SPABattalionComp, len(p.Battalions))
	for i, bt := range p.Battalions {
		btCopy := bt
		btCopy.Units = make([]string, len(bt.Units))
		copy(btCopy.Units, bt.Units)
		batts[i] = btCopy
	}
	return models.SPAPlayerLoadout{
		SlotIndex:       0,
		Name:            p.DisplayName,
		IndividualUnits: indiv,
		Squads:          squads,
		Battalions:      batts,
	}
}

// GetPlayerSPALoadouts returns all saved Arena Garage slots for playerID from PostgreSQL.
func GetPlayerSPALoadouts(playerID int) ([]models.SPAPlayerLoadout, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	rows, err := Conn.Query(`
		SELECT loadout_id, player_id, slot_index, name, COALESCE(flagship_pilot_id, 0), individual_units, squads, battalions, updated_at
		FROM spa_player_loadouts
		WHERE player_id = $1
		ORDER BY slot_index ASC
	`, playerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := make([]models.SPAPlayerLoadout, 0, 5)
	for rows.Next() {
		var l models.SPAPlayerLoadout
		var indivRaw, squadsRaw, battRaw []byte
		if err := rows.Scan(&l.LoadoutID, &l.PlayerID, &l.SlotIndex, &l.Name, &l.FlagshipPilotID, &indivRaw, &squadsRaw, &battRaw, &l.UpdatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(indivRaw, &l.IndividualUnits)
		_ = json.Unmarshal(squadsRaw, &l.Squads)
		_ = json.Unmarshal(battRaw, &l.Battalions)
		if l.IndividualUnits == nil {
			l.IndividualUnits = []string{}
		}
		if l.Squads == nil {
			l.Squads = []models.SPASquadComp{}
		}
		for i := range l.Squads {
			l.Squads[i].Doctrine, l.Squads[i].DoctrineTargetRef = models.NormalizeSPASquadDoctrine(l.Squads[i].Doctrine, l.Squads[i].DoctrineTargetRef)
			if l.Squads[i].Units == nil {
				l.Squads[i].Units = []string{}
			}
		}
		if l.Battalions == nil {
			l.Battalions = []models.SPABattalionComp{}
		}
		for i := range l.Battalions {
			if l.Battalions[i].Units == nil {
				l.Battalions[i].Units = []string{}
			}
		}
		list = append(list, l)
	}
	return list, nil
}

// GetPlayerSPALoadoutSlot fetches a single Arena Garage loadout slot, or nil if not found.
func GetPlayerSPALoadoutSlot(playerID, slotIndex int) (*models.SPAPlayerLoadout, error) {
	if Conn == nil || playerID <= 0 || slotIndex < 1 || slotIndex > 5 {
		return nil, nil
	}
	var l models.SPAPlayerLoadout
	var indivRaw, squadsRaw, battRaw []byte
	err := Conn.QueryRow(`
		SELECT loadout_id, player_id, slot_index, name, COALESCE(flagship_pilot_id, 0), individual_units, squads, battalions, updated_at
		FROM spa_player_loadouts
		WHERE player_id = $1 AND slot_index = $2
	`, playerID, slotIndex).Scan(&l.LoadoutID, &l.PlayerID, &l.SlotIndex, &l.Name, &l.FlagshipPilotID, &indivRaw, &squadsRaw, &battRaw, &l.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(indivRaw, &l.IndividualUnits)
	_ = json.Unmarshal(squadsRaw, &l.Squads)
	_ = json.Unmarshal(battRaw, &l.Battalions)
	if l.IndividualUnits == nil {
		l.IndividualUnits = []string{}
	}
	if l.Squads == nil {
		l.Squads = []models.SPASquadComp{}
	}
	for i := range l.Squads {
		l.Squads[i].Doctrine, l.Squads[i].DoctrineTargetRef = models.NormalizeSPASquadDoctrine(l.Squads[i].Doctrine, l.Squads[i].DoctrineTargetRef)
		if l.Squads[i].Units == nil {
			l.Squads[i].Units = []string{}
		}
	}
	if l.Battalions == nil {
		l.Battalions = []models.SPABattalionComp{}
	}
	for i := range l.Battalions {
		if l.Battalions[i].Units == nil {
			l.Battalions[i].Units = []string{}
		}
	}
	return &l, nil
}

// ValidateAndNormalizeSPALoadout enforces Arena Garage rules against the active PostgreSQL SPACache.
func ValidateAndNormalizeSPALoadout(req *models.SaveSPALoadoutRequest) error {
	snap := SnapshotSPAConfig()
	if req.PlayerID <= 0 {
		return fmt.Errorf("%w: invalid playerId", ErrInvalidSPALoadout)
	}
	if req.SlotIndex < 1 || req.SlotIndex > 5 {
		return fmt.Errorf("%w: slotIndex must be between 1 and 5", ErrInvalidSPALoadout)
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		req.Name = fmt.Sprintf("Arena Loadout %d", req.SlotIndex)
	}
	if len(req.Name) > 80 {
		req.Name = req.Name[:80]
	}

	// 1. Validate Squad Comps (1..8 squads across Battalion I [1..4] and Battalion II [5..8], 1..5 ships each)
	if len(req.Squads) == 0 || len(req.Squads) > 8 {
		return fmt.Errorf("%w: must configure between 1 and 8 squad comps", ErrInvalidSPALoadout)
	}
	cleanedSquads := make([]models.SPASquadComp, 0, len(req.Squads))
	usedSquadIDs := make(map[int]bool, len(req.Squads))
	seenUnits := make(map[string]bool)
	derivedIndiv := make([]string, 0, 8)

	for idx, sq := range req.Squads {
		if len(sq.Units) < 1 || len(sq.Units) > 5 {
			return fmt.Errorf("%w: squad %d must have between 1 and 5 ships", ErrInvalidSPALoadout, idx+1)
		}
		// Preserve exact slot ID (1..8) so Battalion I (1..4) and Battalion II (5..8) stay aligned
		if sq.ID < 1 || sq.ID > 8 || usedSquadIDs[sq.ID] {
			for candidate := 1; candidate <= 8; candidate++ {
				if !usedSquadIDs[candidate] {
					sq.ID = candidate
					break
				}
			}
		}
		usedSquadIDs[sq.ID] = true
		sq.Name = strings.TrimSpace(sq.Name)
		if sq.Name == "" {
			sq.Name = fmt.Sprintf("Squad %d", sq.ID)
		}
		if !models.IsValidSPASquadFormation(sq.Formation) {
			sq.Formation = "wedge"
		}
		sq.Doctrine, sq.DoctrineTargetRef = models.NormalizeSPASquadDoctrine(sq.Doctrine, sq.DoctrineTargetRef)
		if sq.LeaderSlot < 0 || sq.LeaderSlot >= len(sq.Units) {
			sq.LeaderSlot = 0
		}
		for _, cls := range sq.Units {
			cfg, ok := snap.Units[cls]
			if !ok || !cfg.IsEnabled || cfg.IsBase {
				return fmt.Errorf("%w: squad %d contains invalid or disabled unit class %q", ErrInvalidSPALoadout, sq.ID, cls)
			}
			
			if !seenUnits[cls] && len(derivedIndiv) < 8 {
				seenUnits[cls] = true
				derivedIndiv = append(derivedIndiv, cls)
			}
		}
		cost, ok := ComputeSPASquadCost(sq, snap.Units, snap.Ruleset.SquadCostMultiplier)
		if !ok {
			return fmt.Errorf("%w: squad %d contains an invalid unit class", ErrInvalidSPALoadout, sq.ID)
		}
		if snap.Ruleset.MaxResourceMeter > 0 && cost >= snap.Ruleset.MaxResourceMeter {
			return fmt.Errorf("%w: squad %q costs %d which must be below max meter %d", ErrInvalidSPALoadout, sq.Name, cost, snap.Ruleset.MaxResourceMeter)
		}
		cleanedSquads = append(cleanedSquads, sq)
	}
	
	sort.Slice(cleanedSquads, func(i, j int) bool { return cleanedSquads[i].ID < cleanedSquads[j].ID })

	// Validate any embedded PilotIDs across the 8 squads (40 slots) + Flagship sentinel (0,0,0) against DB spa_pilot_ranks
	if req.FlagshipPilotID < 0 {
		req.FlagshipPilotID = 0
	}
	var embeddedPilotSlots []models.PlayerFleetPilotSlot
	if req.FlagshipPilotID > 0 {
		embeddedPilotSlots = append(embeddedPilotSlots, models.PlayerFleetPilotSlot{
			PlayerID:       req.PlayerID,
			BattalionIndex: 0,
			SquadSlot:      0,
			ShipIndex:      0,
			UnitClass:      "flagship",
			PilotID:        req.FlagshipPilotID,
		})
	}
	for i := range cleanedSquads {
		sq := &cleanedSquads[i]
		if len(sq.PilotIDs) == 0 {
			continue
		}
		if len(sq.PilotIDs) > len(sq.Units) {
			sq.PilotIDs = sq.PilotIDs[:len(sq.Units)]
		}
		b := int16(1)
		q := int16(sq.ID)
		if sq.ID > 4 {
			b = 2
			q = int16(sq.ID - 4)
		}
		for shipIdx, pid := range sq.PilotIDs {
			if pid <= 0 {
				continue
			}
			embeddedPilotSlots = append(embeddedPilotSlots, models.PlayerFleetPilotSlot{
				PlayerID:       req.PlayerID,
				BattalionIndex: b,
				SquadSlot:      q,
				ShipIndex:      int16(shipIdx),
				UnitClass:      sq.Units[shipIdx],
				PilotID:        pid,
			})
		}
	}
	if len(embeddedPilotSlots) > 0 && len(snap.PilotCatalog.RanksOrdered) > 0 {
		if err := ValidatePlayerFleetPilots(embeddedPilotSlots, snap.PilotCatalog, snap.Units); err != nil {
			return fmt.Errorf("%w: %v", ErrInvalidSPALoadout, err)
		}
	}

	req.Squads = cleanedSquads
	req.IndividualUnits = derivedIndiv
	req.Battalions = []models.SPABattalionComp{}

	return nil
}

// SavePlayerSPALoadout validates and persists a player's Arena Garage slot to PostgreSQL.
func SavePlayerSPALoadout(req models.SaveSPALoadoutRequest) (models.SPAPlayerLoadout, error) {
	if Conn == nil {
		return models.SPAPlayerLoadout{}, errors.New("database connection is nil")
	}
	if err := ValidateAndNormalizeSPALoadout(&req); err != nil {
		return models.SPAPlayerLoadout{}, err
	}

	// Enforce pilot ownership server-side for every positive pilotId embedded in squads or Flagship slot.
	embeddedPilotIDs := make([]int, 0)
	if req.FlagshipPilotID > 0 {
		embeddedPilotIDs = append(embeddedPilotIDs, req.FlagshipPilotID)
	}
	for _, sq := range req.Squads {
		for _, pid := range sq.PilotIDs {
			if pid > 0 {
				embeddedPilotIDs = append(embeddedPilotIDs, pid)
			}
		}
	}
	if len(embeddedPilotIDs) > 0 {
		if err := VerifyPlayerOwnsPilots(req.PlayerID, embeddedPilotIDs); err != nil {
			return models.SPAPlayerLoadout{}, fmt.Errorf("%w: %v", ErrInvalidSPALoadout, err)
		}
	}

	indivJSON, err := json.Marshal(req.IndividualUnits)
	if err != nil {
		return models.SPAPlayerLoadout{}, err
	}
	squadsJSON, err := json.Marshal(req.Squads)
	if err != nil {
		return models.SPAPlayerLoadout{}, err
	}
	battJSON, err := json.Marshal(req.Battalions)
	if err != nil {
		return models.SPAPlayerLoadout{}, err
	}

	var saved models.SPAPlayerLoadout
	err = Conn.QueryRow(`
		INSERT INTO spa_player_loadouts (player_id, slot_index, name, flagship_pilot_id, individual_units, squads, battalions, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
		ON CONFLICT (player_id, slot_index)
		DO UPDATE SET
			name = EXCLUDED.name,
			flagship_pilot_id = EXCLUDED.flagship_pilot_id,
			individual_units = EXCLUDED.individual_units,
			squads = EXCLUDED.squads,
			battalions = EXCLUDED.battalions,
			updated_at = NOW()
		RETURNING loadout_id, player_id, slot_index, name, COALESCE(flagship_pilot_id, 0), updated_at
	`, req.PlayerID, req.SlotIndex, req.Name, req.FlagshipPilotID, indivJSON, squadsJSON, battJSON).Scan(
		&saved.LoadoutID, &saved.PlayerID, &saved.SlotIndex, &saved.Name, &saved.FlagshipPilotID, &saved.UpdatedAt,
	)
	if err != nil {
		return models.SPAPlayerLoadout{}, err
	}
	saved.IndividualUnits = req.IndividualUnits
	saved.Squads = req.Squads
	saved.Battalions = req.Battalions
	return saved, nil
}

