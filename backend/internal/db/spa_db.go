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
	"time"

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
	var defaultMapID sql.NullInt64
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
	)
	if err != nil {
		return rs, err
	}
	if defaultMapID.Valid && defaultMapID.Int64 > 0 {
		rs.DefaultArenaMapID = int(defaultMapID.Int64)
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

// LoadSPAConfigCache loads spa_rulesets, spa_resources, spa_unit_configs, and spa_ai_presets into SPACache.
func LoadSPAConfigCache() error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}

	// 1. All rulesets (active ruleset is first active row, or first row fallback)
	rsRows, err := Conn.Query(`
		SELECT
			ruleset_id, name, arena_width, arena_height, target_cluster_count,
			starting_resource, max_resource_meter, max_active_units_per_seat,
			cargo_drop_ttl_sec, base_offload_radius,
			squad_cost_multiplier, battalion_cost_multiplier,
			deploy_cooldown_ticks, countdown_sec,
			base_shield_regen_per_sec, base_regen_delay_sec,
			is_active, updated_at,
			enable_capital_victory, enable_base_destruction_victory, enable_bankruptcy_elimination,
			match_time_limit_sec, tiebreaker_mode,
			passive_capital_per_sec, cargo_drop_pct, full_cargo_offload_bonus_pct,
			min_players_to_start, base_safe_zone_radius, base_point_defense_enabled,
			allow_instant_rematch, rematch_countdown_sec, rematch_map_mode,
			reload_config_on_rematch, default_arena_map_id, COALESCE(tuning, '{}'::jsonb),
			COALESCE(bgm_track, 'none'), COALESCE(menu_bgm_track, 'none'),
			COALESCE(dev_tuning, '{}'::jsonb)
		FROM spa_rulesets
		ORDER BY is_active DESC, ruleset_id ASC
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

	// 3. Unit configs (load all rows; keep enabled subset in Units and full set in AllUnits)
	unitRows, err := Conn.Query(`
		SELECT
			unit_class, display_name, role_tag, weight_class, unit_size_px, resource_cost,
			is_base, unified_vitals, is_harvester, is_command_ship,
			cargo_capacity, harvest_rate_per_sec,
			ai_behavior, proj_type, can_fire,
			shield_base, hull_base, shield_regen_rate, shield_regen_delay_sec, heal_rate_per_sec, max_heal_supply,
			speed, turn_rate,
			damage_per_shot, max_cooldown, projectile_speed, projectile_range, optimal_range,
			max_ammo, cryo_radius, cryo_duration_seconds, cryo_slow_factor, rally_aura_radius, is_enabled,
			COALESCE(default_base_loop_slug, ''),
			COALESCE(compatible_doctrines, '[]'::jsonb),
			COALESCE(extended_stats, '{}'::jsonb)
		FROM spa_unit_configs
		ORDER BY weight_class ASC, resource_cost ASC, unit_class ASC
	`)
	if err != nil {
		return fmt.Errorf("load spa_unit_configs (run migration 014/021/039 if columns missing): %w", err)
	}
	defer unitRows.Close()

	units := make(map[string]models.SPAUnitConfig)
	allUnits := make(map[string]models.SPAUnitConfig)
	for unitRows.Next() {
		var u models.SPAUnitConfig
		var compatRaw, extRaw []byte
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
		); err != nil {
			return fmt.Errorf("scan spa_unit_configs: %w", err)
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

	// 5. Data-driven Game Modes (gracefully falls back to built-ins if migration 023 not yet applied)
	gameModes := make([]models.SPAGameMode, 0)
	allGameModes := make([]models.SPAGameMode, 0)
	modeRows, modeErr := Conn.Query(`
		SELECT
			mode_key, display_name, description, accent_color,
			is_builtin, is_enabled, display_order,
			requires_base_anchors, COALESCE(compatible_map_ids, '[]'::jsonb), min_seats, max_seats,
			COALESCE(rules, '{}'::jsonb), COALESCE(win_conditions, '{}'::jsonb),
			showcase_scene, COALESCE(showcase_units, '[]'::jsonb), updated_at
		FROM spa_game_modes
		ORDER BY display_order ASC, mode_key ASC
	`)
	if modeErr == nil {
		defer modeRows.Close()
		for modeRows.Next() {
			var m models.SPAGameMode
			var mapsRaw, rulesRaw, winRaw, showRaw []byte
			if err := modeRows.Scan(
				&m.ModeKey, &m.DisplayName, &m.Description, &m.AccentColor,
				&m.IsBuiltin, &m.IsEnabled, &m.DisplayOrder,
				&m.RequiresBaseAnchors, &mapsRaw, &m.MinSeats, &m.MaxSeats,
				&rulesRaw, &winRaw, &m.ShowcaseScene, &showRaw, &m.UpdatedAt,
			); err != nil {
				return fmt.Errorf("scan spa_game_modes: %w", err)
			}
			m.Rules.MatchTimeLimitSec = -1
			_ = json.Unmarshal(mapsRaw, &m.CompatibleMapIDs)
			_ = json.Unmarshal(rulesRaw, &m.Rules)
			_ = json.Unmarshal(winRaw, &m.WinConditions)
			_ = json.Unmarshal(showRaw, &m.ShowcaseUnits)
			// Hydrate legacy/pre-migration-024 rows missing explicit mode keys from active ruleset.
			var rawKeys map[string]json.RawMessage
			_ = json.Unmarshal(rulesRaw, &rawKeys)
			if m.Rules.StartingResource <= 0 {
				m.Rules.StartingResource = rs.StartingResource
			}
			if m.Rules.MaxResourceMeter <= 0 {
				m.Rules.MaxResourceMeter = rs.MaxResourceMeter
			}
			if _, ok := rawKeys["passiveCapitalPerSec"]; !ok {
				m.Rules.PassiveCapitalPerSec = rs.PassiveCapitalPerSec
			}
			if m.Rules.MaxActiveUnitsPerSeat <= 0 {
				m.Rules.MaxActiveUnitsPerSeat = rs.MaxActiveUnitsPerSeat
			}
			if _, ok := rawKeys["matchTimeLimitSec"]; !ok || m.Rules.MatchTimeLimitSec < 0 {
				m.Rules.MatchTimeLimitSec = rs.MatchTimeLimitSec
			}
			if _, ok := rawKeys["tiebreakerMode"]; !ok || strings.TrimSpace(m.Rules.TiebreakerMode) == "" {
				m.Rules.TiebreakerMode = rs.TiebreakerMode
			}
			if _, ok := rawKeys["basePointDefenseEnabled"]; !ok {
				m.Rules.BasePointDefenseEnabled = m.Rules.SpawnBase && rs.BasePointDefenseEnabled
			}
			if _, ok := rawKeys["baseSafeZoneRadius"]; !ok && m.Rules.SpawnBase {
				m.Rules.BaseSafeZoneRadius = rs.BaseSafeZoneRadius
			}
			if m.Rules.BaseHealthIsResource && m.Rules.BaseRaidDamagePerDrop <= 0 {
				m.Rules.BaseRaidDamagePerDrop = rs.Tuning.BaseRaidDamagePerDrop
			}
			if m.Rules.BaseHealthIsResource && m.Rules.BaseRaidCargoValue <= 0 {
				m.Rules.BaseRaidCargoValue = rs.Tuning.BaseRaidCargoValue
			}
			if _, ok := rawKeys["cargoBoxColorHex"]; !ok || strings.TrimSpace(m.Rules.CargoBoxColorHex) == "" {
				m.Rules.CargoBoxColorHex = rs.Tuning.CargoBoxColorHex
			}
			// Hydrate Migration 059 defaults when loading pre-059 JSONB rows so booleans & sentinels never zero out.
			if _, ok := rawKeys["keepDerelictBaseOnElim"]; !ok {
				m.Rules.KeepDerelictBaseOnElim = m.Rules.SpawnBase && m.Rules.BaseHealthIsResource
			}
			if _, ok := rawKeys["allowTeams"]; !ok {
				m.Rules.AllowTeams = true
			}
			if _, ok := rawKeys["sharedAlliedHealing"]; !ok {
				m.Rules.SharedAlliedHealing = true
			}
			if _, ok := rawKeys["enableHarvesters"]; !ok {
				m.Rules.EnableHarvesters = true
			}
			if _, ok := rawKeys["deployCooldownMult"]; !ok {
				m.Rules.DeployCooldownMult = 1.0
			}
			if _, ok := rawKeys["cargoDropPctOverride"]; !ok {
				m.Rules.CargoDropPctOverride = -1
			}
			// Hydrate Mode Builder Upgrade defaults for pre-existing JSONB rows
			if _, ok := rawKeys["allowPlayerPilots"]; !ok {
				m.Rules.AllowPlayerPilots = true
			}
			if _, ok := rawKeys["respawnPreservesPilots"]; !ok {
				m.Rules.RespawnPreservesPilots = true
			}
			if _, ok := rawKeys["duelMaxSquadSize"]; !ok || m.Rules.DuelMaxSquadSize <= 0 {
				if m.Rules.MatchFormat == "solo_duel" {
					m.Rules.DuelMaxSquadSize = 1
				} else {
					m.Rules.DuelMaxSquadSize = 5
				}
			}
			m = models.NormalizeSPAGameMode(m)
			allGameModes = append(allGameModes, m)
			if m.IsEnabled {
				gameModes = append(gameModes, m)
			}
		}
	} else {
		allGameModes = models.DefaultSPAGameModes()
		gameModes = models.DefaultSPAGameModes()
	}

	cosmetics, cosByWire, cosBySlug, cosErr := querySPACosmeticsCatalog()
	if cosErr != nil {
		log.Printf("⚠️ Cosmetics catalog skipped during SPACache load (run migration 027 if missing): %v", cosErr)
		cosmetics = make([]models.SPACosmeticItem, 0)
		cosByWire = make(map[uint16]models.SPACosmeticItem)
		cosBySlug = make(map[string]models.SPACosmeticItem)
	}

	cosmeticKits, kitsByWire, kitsByID, kitsErr := querySPACosmeticKitsCatalog()
	if kitsErr != nil {
		log.Printf("⚠️ Cosmetic kits catalog skipped during SPACache load (run migration 044 if missing): %v", kitsErr)
		cosmeticKits = make([]models.SPACosmeticKit, 0)
		kitsByWire = make(map[uint16]models.SPACosmeticKit)
		kitsByID = make(map[int]models.SPACosmeticKit)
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

// SnapshotSPAConfig returns a deep-copied immutable snapshot for a new Arena room or API response.
func SnapshotSPAConfig() models.SPAConfigSnapshot {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()

	unitsCopy := make(map[string]models.SPAUnitConfig, len(SPACache.Units))
	for k, v := range SPACache.Units {
		v.ExtendedStats = models.CloneSPAUnitExtendedStats(v.ExtendedStats)
		unitsCopy[k] = v
	}
	resCopy := make(map[string]models.SPAResource, len(SPACache.Resources))
	for k, v := range SPACache.Resources {
		vCopy := v
		vCopy.AllowedObjectTypes = append([]string(nil), v.AllowedObjectTypes...)
		resCopy[k] = vCopy
	}
	presetsCopy := make([]models.SPAAIPreset, len(SPACache.AIPresets))
	for i, p := range SPACache.AIPresets {
		cp := p
		cp.IndividualUnits = append([]string(nil), p.IndividualUnits...)
		cp.Squads = make([]models.SPASquadComp, len(p.Squads))
		for j, sq := range p.Squads {
			sqCopy := sq
			sqCopy.Units = append([]string(nil), sq.Units...)
			sqCopy.PilotIDs = append([]int(nil), sq.PilotIDs...)
			cp.Squads[j] = sqCopy
		}
		cp.Battalions = make([]models.SPABattalionComp, len(p.Battalions))
		for j, bt := range p.Battalions {
			btCopy := bt
			btCopy.Units = append([]string(nil), bt.Units...)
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
	return models.SPAPlayerLoadout{
		SlotIndex:       0,
		Name:            p.DisplayName,
		IndividualUnits: append([]string(nil), p.IndividualUnits...),
		Squads:          append([]models.SPASquadComp(nil), p.Squads...),
		Battalions:      append([]models.SPABattalionComp(nil), p.Battalions...),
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
		}
		if l.Battalions == nil {
			l.Battalions = []models.SPABattalionComp{}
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
	for i := range l.Squads {
		l.Squads[i].Doctrine, l.Squads[i].DoctrineTargetRef = models.NormalizeSPASquadDoctrine(l.Squads[i].Doctrine, l.Squads[i].DoctrineTargetRef)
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
			return models.SPAPlayerLoadout{}, err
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

// --- SPACE PIRATE'S ARENA ADMIN CRUD ---

// SnapshotSPAAdminConfig returns the active ruleset, all units (including disabled), resources, and presets for Admin.
func SnapshotSPAAdminConfig() models.SPAConfigSnapshot {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()

	unitsCopy := make(map[string]models.SPAUnitConfig, len(SPACache.AllUnits))
	for k, v := range SPACache.AllUnits {
		v.ExtendedStats = models.CloneSPAUnitExtendedStats(v.ExtendedStats)
		unitsCopy[k] = v
	}
	resCopy := make(map[string]models.SPAResource, len(SPACache.Resources))
	for k, v := range SPACache.Resources {
		vCopy := v
		vCopy.AllowedObjectTypes = append([]string(nil), v.AllowedObjectTypes...)
		resCopy[k] = vCopy
	}
	presetsCopy := make([]models.SPAAIPreset, len(SPACache.AllAIPresets))
	for i, p := range SPACache.AllAIPresets {
		cp := p
		cp.IndividualUnits = append([]string(nil), p.IndividualUnits...)
		cp.Squads = make([]models.SPASquadComp, len(p.Squads))
		for j, sq := range p.Squads {
			sqCopy := sq
			sqCopy.Units = append([]string(nil), sq.Units...)
			sqCopy.PilotIDs = append([]int(nil), sq.PilotIDs...)
			cp.Squads[j] = sqCopy
		}
		cp.Battalions = make([]models.SPABattalionComp, len(p.Battalions))
		for j, bt := range p.Battalions {
			btCopy := bt
			btCopy.Units = append([]string(nil), bt.Units...)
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

// ============================================================================
// Cosmetics Catalog, Entitlements & Loadout Cache (Migration 027)
// ============================================================================

const DefaultCosmeticLoadoutUnitKey = "__global__"

func querySPACosmeticsCatalog() (
	[]models.SPACosmeticItem,
	map[uint16]models.SPACosmeticItem,
	map[string]models.SPACosmeticItem,
	error,
) {
	if Conn == nil {
		return nil, nil, nil, errors.New("database connection is nil")
	}

	rows, err := Conn.Query(`
		SELECT
			id, slug, wire_id, category, display_name, description, rarity, unit_type,
			price_cents, primary_hex, secondary_hex, emissive_hex, trail_hex, shield_hex,
			glb_asset_url, is_active, sort_order, updated_at
		FROM sp_cosmetic_items
		WHERE is_active = TRUE
		ORDER BY sort_order ASC, id ASC
	`)
	if err != nil {
		return nil, nil, nil, err
	}
	defer rows.Close()

	list := make([]models.SPACosmeticItem, 0, 16)
	byWire := make(map[uint16]models.SPACosmeticItem, 16)
	bySlug := make(map[string]models.SPACosmeticItem, 16)

	for rows.Next() {
		var item models.SPACosmeticItem
		var wireID int16
		if scanErr := rows.Scan(
			&item.ID, &item.Slug, &wireID, &item.Category, &item.DisplayName,
			&item.Description, &item.Rarity, &item.UnitType,
			&item.PriceCents, &item.PrimaryHex, &item.SecondaryHex,
			&item.EmissiveHex, &item.TrailHex, &item.ShieldHex,
			&item.GlbAssetURL, &item.IsActive, &item.SortOrder, &item.UpdatedAt,
		); scanErr != nil {
			return nil, nil, nil, fmt.Errorf("scan sp_cosmetic_items: %w", scanErr)
		}
		if wireID <= 0 {
			continue
		}
		item.WireID = uint16(wireID)
		list = append(list, item)
		byWire[item.WireID] = item
		bySlug[item.Slug] = item
	}
	return list, byWire, bySlug, rows.Err()
}

// ReloadSPACosmeticsCache refreshes active cosmetic catalog definitions in SPACache.
func ReloadSPACosmeticsCache() error {
	list, byWire, bySlug, err := querySPACosmeticsCatalog()
	if err != nil {
		return err
	}
	SPACache.Mu.Lock()
	SPACache.Cosmetics = list
	SPACache.CosmeticsByWireID = byWire
	SPACache.CosmeticsBySlug = bySlug
	SPACache.Mu.Unlock()
	return nil
}

// GetSPACosmeticsCatalog returns a copy of all active cosmetics from SPACache (zero SQL).
func GetSPACosmeticsCatalog() []models.SPACosmeticItem {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	out := make([]models.SPACosmeticItem, len(SPACache.Cosmetics))
	copy(out, SPACache.Cosmetics)
	return out
}

// GetSPACosmeticByWireID resolves a cosmetic item by its uint16 wire ID in O(1) from SPACache.
func GetSPACosmeticByWireID(wireID uint16) (models.SPACosmeticItem, bool) {
	if wireID == 0 {
		return models.SPACosmeticItem{}, false
	}
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	item, ok := SPACache.CosmeticsByWireID[wireID]
	return item, ok
}

// InvalidatePlayerCosmetics evicts a player's cached entitlements & loadouts from SPACache.
func InvalidatePlayerCosmetics(playerID int) {
	if playerID <= 0 {
		return
	}
	SPACache.Mu.Lock()
	delete(SPACache.PlayerCosmetics, playerID)
	SPACache.Mu.Unlock()
}

// InvalidateAllPlayerCosmetics clears all cached per-player cosmetic snapshots.
func InvalidateAllPlayerCosmetics() {
	SPACache.Mu.Lock()
	SPACache.PlayerCosmetics = make(map[int]*models.SPAPlayerCosmeticsSnapshot)
	SPACache.Mu.Unlock()
}

// WarmPlayerCosmeticsCache loads a player's cosmetic entitlements & equipped loadouts from PostgreSQL
// into SPACache. Call on seat join / HTTP loadout fetch (never inside the 60Hz tick).
func WarmPlayerCosmeticsCache(playerID int) (*models.SPAPlayerCosmeticsSnapshot, error) {
	if playerID <= 0 {
		return nil, errors.New("invalid playerID")
	}
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}

	snap := &models.SPAPlayerCosmeticsSnapshot{
		PlayerID:       playerID,
		OwnedWireIDs:   make(map[uint16]bool),
		LoadoutsByUnit: make(map[string]models.SPACosmeticLoadout),
		LoadedAt:       time.Now().UTC(),
	}

	entRows, err := Conn.Query(`
		SELECT c.wire_id
		FROM sp_player_cosmetic_entitlements e
		INNER JOIN sp_cosmetic_items c ON c.id = e.cosmetic_id
		WHERE e.player_id = $1 AND c.is_active = TRUE
	`, playerID)
	if err != nil {
		return nil, fmt.Errorf("load player cosmetic entitlements: %w", err)
	}
	defer entRows.Close()
	for entRows.Next() {
		var wireID int16
		if scanErr := entRows.Scan(&wireID); scanErr != nil {
			return nil, fmt.Errorf("scan player cosmetic entitlement: %w", scanErr)
		}
		if wireID > 0 {
			snap.OwnedWireIDs[uint16(wireID)] = true
		}
	}
	if err := entRows.Err(); err != nil {
		return nil, err
	}

	loadoutRows, err := Conn.Query(`
		SELECT unit_type, skin_wire_id, livery_wire_id, trail_wire_id, shield_wire_id
		FROM sp_player_cosmetic_loadouts
		WHERE player_id = $1
	`, playerID)
	if err != nil {
		return nil, fmt.Errorf("load player cosmetic loadouts: %w", err)
	}
	defer loadoutRows.Close()
	for loadoutRows.Next() {
		var unitType string
		var skinID, liveryID, trailID, shieldID int16
		if scanErr := loadoutRows.Scan(&unitType, &skinID, &liveryID, &trailID, &shieldID); scanErr != nil {
			return nil, fmt.Errorf("scan player cosmetic loadout: %w", scanErr)
		}
		lo := models.SPACosmeticLoadout{}
		if skinID > 0 && snap.OwnedWireIDs[uint16(skinID)] {
			lo.SkinWireID = uint16(skinID)
		}
		if liveryID > 0 && snap.OwnedWireIDs[uint16(liveryID)] {
			lo.LiveryWireID = uint16(liveryID)
		}
		if trailID > 0 && snap.OwnedWireIDs[uint16(trailID)] {
			lo.TrailWireID = uint16(trailID)
		}
		if shieldID > 0 && snap.OwnedWireIDs[uint16(shieldID)] {
			lo.ShieldWireID = uint16(shieldID)
		}
		snap.LoadoutsByUnit[unitType] = lo
	}
	if err := loadoutRows.Err(); err != nil {
		return nil, err
	}

	SPACache.Mu.Lock()
	if SPACache.PlayerCosmetics == nil {
		SPACache.PlayerCosmetics = make(map[int]*models.SPAPlayerCosmeticsSnapshot)
	}
	SPACache.PlayerCosmetics[playerID] = snap
	SPACache.Mu.Unlock()

	return snap, nil
}

// PlayerHasCosmeticWireID performs an O(1) in-memory entitlement check against SPACache.
func PlayerHasCosmeticWireID(playerID int, wireID uint16) bool {
	if wireID == 0 {
		return true
	}
	if playerID <= 0 {
		return false
	}
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	snap := SPACache.PlayerCosmetics[playerID]
	if snap == nil {
		return false
	}
	return snap.OwnedWireIDs[wireID]
}

// ResolvePlayerCosmeticLoadout resolves a player's equipped uint16 loadout for a specific unitType
// (overlaying per-unit slots over '__global__' fleet defaults) strictly from in-memory SPACache.
// Safe to call inside the 60Hz tick loop (zero SQL).
func ResolvePlayerCosmeticLoadout(playerID int, unitType string) models.SPACosmeticLoadout {
	if playerID <= 0 {
		return models.SPACosmeticLoadout{}
	}
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	snap := SPACache.PlayerCosmetics[playerID]
	if snap == nil {
		return models.SPACosmeticLoadout{}
	}

	resolved := snap.LoadoutsByUnit[DefaultCosmeticLoadoutUnitKey]
	if unitType != "" && unitType != DefaultCosmeticLoadoutUnitKey {
		if perUnit, ok := snap.LoadoutsByUnit[unitType]; ok {
			if perUnit.SkinWireID != 0 {
				resolved.SkinWireID = perUnit.SkinWireID
			}
			if perUnit.LiveryWireID != 0 {
				resolved.LiveryWireID = perUnit.LiveryWireID
			}
			if perUnit.TrailWireID != 0 {
				resolved.TrailWireID = perUnit.TrailWireID
			}
			if perUnit.ShieldWireID != 0 {
				resolved.ShieldWireID = perUnit.ShieldWireID
			}
		}
	}
	return resolved
}

// GrantPlayerCosmeticEntitlement records an owned cosmetic unlock (BIGINT cents) and invalidates cache.
func GrantPlayerCosmeticEntitlement(playerID int, cosmeticID int, priceCents int64, source string) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if playerID <= 0 || cosmeticID <= 0 {
		return errors.New("invalid playerID or cosmeticID")
	}
	if priceCents < 0 {
		return errors.New("priceCents cannot be negative")
	}
	src := strings.TrimSpace(source)
	if src == "" {
		src = "store"
	}
	_, err := Conn.Exec(`
		INSERT INTO sp_player_cosmetic_entitlements (player_id, cosmetic_id, purchase_price_cents, source, acquired_at)
		VALUES ($1, $2, $3, $4, NOW())
		ON CONFLICT (player_id, cosmetic_id) DO NOTHING
	`, playerID, cosmeticID, priceCents, src)
	if err != nil {
		return err
	}
	InvalidatePlayerCosmetics(playerID)
	return nil
}

// UpsertPlayerCosmeticLoadout validates ownership of every non-zero wire ID and persists the loadout.
func UpsertPlayerCosmeticLoadout(playerID int, unitType string, loadout models.SPACosmeticLoadout) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if playerID <= 0 {
		return errors.New("invalid playerID")
	}
	targetUnit := strings.TrimSpace(unitType)
	if targetUnit == "" {
		targetUnit = DefaultCosmeticLoadoutUnitKey
	}

	snap, err := WarmPlayerCosmeticsCache(playerID)
	if err != nil {
		return err
	}

	slots := []struct {
		wireID   uint16
		category string
	}{
		{loadout.SkinWireID, "skin"},
		{loadout.LiveryWireID, "livery"},
		{loadout.TrailWireID, "trail"},
		{loadout.ShieldWireID, "shield"},
	}

	SPACache.Mu.RLock()
	for _, s := range slots {
		if s.wireID == 0 {
			continue
		}
		if !snap.OwnedWireIDs[s.wireID] {
			SPACache.Mu.RUnlock()
			return fmt.Errorf("player %d does not own cosmetic wire_id %d", playerID, s.wireID)
		}
		item, ok := SPACache.CosmeticsByWireID[s.wireID]
		if !ok || item.Category != s.category {
			SPACache.Mu.RUnlock()
			return fmt.Errorf("cosmetic wire_id %d is not a valid %s", s.wireID, s.category)
		}
		if item.UnitType != "" && targetUnit != DefaultCosmeticLoadoutUnitKey && item.UnitType != targetUnit {
			SPACache.Mu.RUnlock()
			return fmt.Errorf("cosmetic wire_id %d is restricted to unit_type %q", s.wireID, item.UnitType)
		}
	}
	SPACache.Mu.RUnlock()

	_, err = Conn.Exec(`
		INSERT INTO sp_player_cosmetic_loadouts (
			player_id, unit_type, skin_wire_id, livery_wire_id, trail_wire_id, shield_wire_id, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, NOW())
		ON CONFLICT (player_id, unit_type)
		DO UPDATE SET
			skin_wire_id = EXCLUDED.skin_wire_id,
			livery_wire_id = EXCLUDED.livery_wire_id,
			trail_wire_id = EXCLUDED.trail_wire_id,
			shield_wire_id = EXCLUDED.shield_wire_id,
			updated_at = NOW()
	`, playerID, targetUnit, int16(loadout.SkinWireID), int16(loadout.LiveryWireID), int16(loadout.TrailWireID), int16(loadout.ShieldWireID))
	if err != nil {
		return err
	}
	InvalidatePlayerCosmetics(playerID)
	return nil
}

// ============================================================================
// Pilot-Bound Signature Cosmetic Kits (sp_cosmetic_kits, Migration 044)
// ============================================================================

const spCosmeticKitSelectCols = `
	id, wire_id, slug, display_name, rarity, COALESCE(team_faction_key, ''),
	primary_hex, secondary_hex, emissive_hex, emissive_gain,
	roughness_bias, metallic_bias, finish_mode, pattern_type, COALESCE(pattern_key, ''),
	pattern_scale, anim_speed, wear_amount, glb_asset_url,
	shield_pattern, shield_hex_scale, shield_pulse_speed, shield_fresnel_power, shield_impact_hex,
	trail_core_hex, trail_outer_hex, trail_width_scale, trail_length_scale, trail_style,
	proj_core_hex, proj_glow_hex, tracer_hex, muzzle_hex, explosion_hex,
	card_bg_preset, card_bg_hex_1, card_bg_hex_2, card_overlay_preset, card_frame_preset, card_foil_intensity,
	COALESCE(extended_fx, '{}'::jsonb),
	is_active, created_at, updated_at
`

func scanSPACosmeticKitRow(scan func(dest ...interface{}) error) (models.SPACosmeticKit, error) {
	var k models.SPACosmeticKit
	var wireID int16
	var extRaw []byte
	err := scan(
		&k.ID, &wireID, &k.Slug, &k.DisplayName, &k.Rarity, &k.TeamFactionKey,
		&k.PrimaryHex, &k.SecondaryHex, &k.EmissiveHex, &k.EmissiveGain,
		&k.RoughnessBias, &k.MetallicBias, &k.FinishMode, &k.PatternType, &k.PatternKey,
		&k.PatternScale, &k.AnimSpeed, &k.WearAmount, &k.GlbAssetURL,
		&k.ShieldPattern, &k.ShieldHexScale, &k.ShieldPulseSpeed, &k.ShieldFresnelPower, &k.ShieldImpactHex,
		&k.TrailCoreHex, &k.TrailOuterHex, &k.TrailWidthScale, &k.TrailLengthScale, &k.TrailStyle,
		&k.ProjCoreHex, &k.ProjGlowHex, &k.TracerHex, &k.MuzzleHex, &k.ExplosionHex,
		&k.CardBgPreset, &k.CardBgHex1, &k.CardBgHex2, &k.CardOverlayPreset, &k.CardFramePreset, &k.CardFoilIntensity,
		&extRaw,
		&k.IsActive, &k.CreatedAt, &k.UpdatedAt,
	)
	if err != nil {
		return k, err
	}
	if wireID > 0 {
		k.WireID = uint16(wireID)
	}
	k.PatternType, k.PatternKey = models.ResolveSPACosmeticPattern(k.PatternType, k.PatternKey)
	k.ExtendedFX = models.DefaultSPACosmeticKitExtendedFX()
	if len(extRaw) > 0 {
		_ = json.Unmarshal(extRaw, &k.ExtendedFX)
	}
	k.ExtendedFX = models.NormalizeSPACosmeticKitExtendedFX(k.ExtendedFX)
	return k, nil
}

func querySPACosmeticKitsCatalog() (
	[]models.SPACosmeticKit,
	map[uint16]models.SPACosmeticKit,
	map[int]models.SPACosmeticKit,
	error,
) {
	if Conn == nil {
		return nil, nil, nil, errors.New("database connection is nil")
	}
	rows, err := Conn.Query(`
		SELECT ` + spCosmeticKitSelectCols + `
		FROM public.sp_cosmetic_kits
		WHERE is_active = TRUE
		ORDER BY wire_id ASC, id ASC
	`)
	if err != nil {
		return nil, nil, nil, err
	}
	defer rows.Close()

	list := make([]models.SPACosmeticKit, 0, 16)
	byWire := make(map[uint16]models.SPACosmeticKit, 16)
	byID := make(map[int]models.SPACosmeticKit, 16)

	for rows.Next() {
		k, scanErr := scanSPACosmeticKitRow(rows.Scan)
		if scanErr != nil {
			return nil, nil, nil, fmt.Errorf("scan sp_cosmetic_kits: %w", scanErr)
		}
		if k.WireID == 0 {
			continue
		}
		list = append(list, k)
		byWire[k.WireID] = k
		byID[k.ID] = k
	}
	return list, byWire, byID, rows.Err()
}

// ReloadSPACosmeticKitsCache refreshes active pilot cosmetic kits in SPACache, increments
// CosmeticCatalogVersion, and syncs cached pilot & AI commander CosmeticKitWireID references.
func ReloadSPACosmeticKitsCache() error {
	list, byWire, byID, err := querySPACosmeticKitsCatalog()
	if err != nil {
		return err
	}
	SPACache.Mu.Lock()
	SPACache.CosmeticKits = list
	SPACache.CosmeticKitsByWireID = byWire
	SPACache.CosmeticKitsByID = byID
	SPACache.CosmeticCatalogVersion++
	for pid, p := range SPACache.PilotCatalog.PilotsByID {
		if p.CosmeticKitID > 0 {
			if kit, ok := byID[p.CosmeticKitID]; ok && kit.IsActive {
				p.CosmeticKitWireID = kit.WireID
			} else {
				p.CosmeticKitWireID = 0
			}
			SPACache.PilotCatalog.PilotsByID[pid] = p
		}
	}
	SPACache.Mu.Unlock()

	// Sync LoreAICache commander wire IDs under a separate lock (no nested lock acquisition).
	LoreAICache.Mu.Lock()
	for i := range LoreAICache.Commanders {
		c := &LoreAICache.Commanders[i]
		if c.CosmeticKitID > 0 {
			if kit, ok := byID[c.CosmeticKitID]; ok && kit.IsActive {
				c.CosmeticKitWireID = kit.WireID
			} else {
				c.CosmeticKitWireID = 0
			}
			LoreAICache.CommanderByID[c.CommanderID] = *c
		}
	}
	LoreAICache.Mu.Unlock()
	return nil
}

// GetSPACosmeticKitsCatalog returns a copy of all active cosmetic kits and the monotonic catalog version (zero SQL).
func GetSPACosmeticKitsCatalog() ([]models.SPACosmeticKit, int64) {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	out := make([]models.SPACosmeticKit, len(SPACache.CosmeticKits))
	copy(out, SPACache.CosmeticKits)
	return out, SPACache.CosmeticCatalogVersion
}

// GetSPACosmeticKitByWireID resolves a cosmetic kit by its uint16 wire ID in O(1) from SPACache.
func GetSPACosmeticKitByWireID(wireID uint16) (models.SPACosmeticKit, bool) {
	if wireID == 0 {
		return models.SPACosmeticKit{}, false
	}
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	kit, ok := SPACache.CosmeticKitsByWireID[wireID]
	return kit, ok
}

// ResolveUnitCosmeticKitWireID resolves the uint16 cosmetic kit wire ID for a 60Hz arena unit
// strictly from in-memory caches (zero SQL, deadlock-free lock order):
//  1. Slotted pilot's signature kit (pilotID > 0)
//  2. Fallback to seat AI commander's signature kit (aiCommanderID > 0)
//  3. 0 (default hull / FX)
func ResolveUnitCosmeticKitWireID(pilotID int, aiCommanderID int) uint16 {
	return ResolveFleetUnitCosmeticKitWireID(0, pilotID, aiCommanderID)
}

func resolvePilotCosmeticKitWireIDLocked(pilotID int) uint16 {
	if pilotID <= 0 {
		return 0
	}
	p, ok := SPACache.PilotCatalog.PilotsByID[pilotID]
	if !ok {
		return 0
	}
	if p.CosmeticKitID > 0 {
		if kit, exists := SPACache.CosmeticKitsByID[p.CosmeticKitID]; exists && kit.IsActive && kit.WireID > 0 {
			return kit.WireID
		}
	}
	if p.CosmeticKitWireID > 0 {
		if kit, exists := SPACache.CosmeticKitsByWireID[p.CosmeticKitWireID]; exists && kit.IsActive {
			return p.CosmeticKitWireID
		}
	}
	return 0
}

// ResolveFleetUnitCosmeticKitWireID implements the 3-tier fleet cosmetic cascade:
//  1. Priority 1 — Fleet Commander Override: slotted Flagship Fleet Commander's active cosmetic kit overrides the entire fleet.
//  2. Priority 2 — Individual Pilot Fallback: ship's own slotted pilot's active cosmetic kit.
//  3. Priority 3 — AI Fleet Commander Fallback: seat AI commander pilot's active cosmetic kit (or legacy LoreAI fallback) or 0.
func ResolveFleetUnitCosmeticKitWireID(flagshipPilotID int, pilotID int, aiCommanderID int) uint16 {
	if flagshipPilotID > 0 || pilotID > 0 || aiCommanderID > 0 {
		SPACache.Mu.RLock()
		if flagshipPilotID > 0 {
			if wireID := resolvePilotCosmeticKitWireIDLocked(flagshipPilotID); wireID != 0 {
				SPACache.Mu.RUnlock()
				return wireID
			}
		}
		if pilotID > 0 {
			if wireID := resolvePilotCosmeticKitWireIDLocked(pilotID); wireID != 0 {
				SPACache.Mu.RUnlock()
				return wireID
			}
		}
		if aiCommanderID > 0 {
			if wireID := resolvePilotCosmeticKitWireIDLocked(aiCommanderID); wireID != 0 {
				SPACache.Mu.RUnlock()
				return wireID
			}
		}
		SPACache.Mu.RUnlock()
	}

	if aiCommanderID > 0 {
		LoreAICache.Mu.RLock()
		cmd, ok := LoreAICache.CommanderByID[aiCommanderID]
		LoreAICache.Mu.RUnlock()
		if ok && (cmd.CosmeticKitID > 0 || cmd.CosmeticKitWireID > 0) {
			SPACache.Mu.RLock()
			defer SPACache.Mu.RUnlock()
			if cmd.CosmeticKitID > 0 {
				if kit, exists := SPACache.CosmeticKitsByID[cmd.CosmeticKitID]; exists && kit.IsActive && kit.WireID > 0 {
					return kit.WireID
				}
			}
			if cmd.CosmeticKitWireID > 0 {
				if kit, exists := SPACache.CosmeticKitsByWireID[cmd.CosmeticKitWireID]; exists && kit.IsActive {
					return kit.WireID
				}
			}
		}
	}

	return 0
}

// CreateSPACosmeticKit inserts a new sp_cosmetic_kits row (auto-assigning next wire_id if 0)
// and reloads SPACache.
func CreateSPACosmeticKit(k models.SPACosmeticKit) (models.SPACosmeticKit, error) {
	if Conn == nil {
		return models.SPACosmeticKit{}, errors.New("database connection is nil")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	defer func() { _ = tx.Rollback() }()

	created, err := CreateSPACosmeticKitTx(tx, k)
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	if err := tx.Commit(); err != nil {
		return models.SPACosmeticKit{}, err
	}
	if err := ReloadSPACosmeticKitsCache(); err != nil {
		return created, fmt.Errorf("created cosmetic kit %d, but cache reload failed: %w", created.ID, err)
	}
	return created, nil
}

// CreateSPACosmeticKitTx inserts a new sp_cosmetic_kits row inside an existing SQL transaction.
func CreateSPACosmeticKitTx(tx *sql.Tx, k models.SPACosmeticKit) (models.SPACosmeticKit, error) {
	k = models.NormalizeSPACosmeticKit(k)
	if k.Slug == "" {
		return models.SPACosmeticKit{}, errors.New("cosmetic kit slug is required")
	}
	if k.DisplayName == "" {
		k.DisplayName = k.Slug
	}
	if k.WireID == 0 {
		var nextWire int16
		if err := tx.QueryRow(`SELECT COALESCE(MAX(wire_id), 0) + 1 FROM public.sp_cosmetic_kits`).Scan(&nextWire); err != nil {
			return models.SPACosmeticKit{}, fmt.Errorf("allocate next cosmetic kit wire_id: %w", err)
		}
		if nextWire <= 0 {
			return models.SPACosmeticKit{}, errors.New("cosmetic kit wire_id space exhausted")
		}
		k.WireID = uint16(nextWire)
	}
	k.IsActive = true

	extJSON, err := json.Marshal(k.ExtendedFX)
	if err != nil {
		return models.SPACosmeticKit{}, err
	}

	row := tx.QueryRow(`
		INSERT INTO public.sp_cosmetic_kits (
			wire_id, slug, display_name, rarity, team_faction_key,
			primary_hex, secondary_hex, emissive_hex, emissive_gain,
			roughness_bias, metallic_bias, finish_mode, pattern_type, pattern_key,
			pattern_scale, anim_speed, wear_amount, glb_asset_url,
			shield_pattern, shield_hex_scale, shield_pulse_speed, shield_fresnel_power, shield_impact_hex,
			trail_core_hex, trail_outer_hex, trail_width_scale, trail_length_scale, trail_style,
			proj_core_hex, proj_glow_hex, tracer_hex, muzzle_hex, explosion_hex,
			card_bg_preset, card_bg_hex_1, card_bg_hex_2, card_overlay_preset, card_frame_preset, card_foil_intensity,
			extended_fx, is_active, created_at, updated_at
		) VALUES (
			$1, $2, $3, $4, $5,
			$6, $7, $8, $9,
			$10, $11, $12, $13, $14,
			$15, $16, $17, $18,
			$19, $20, $21, $22, $23,
			$24, $25, $26, $27, $28,
			$29, $30, $31, $32, $33,
			$34, $35, $36, $37, $38, $39,
			$40::jsonb, TRUE, NOW(), NOW()
		)
		RETURNING `+spCosmeticKitSelectCols,
		int16(k.WireID), k.Slug, k.DisplayName, k.Rarity, k.TeamFactionKey,
		k.PrimaryHex, k.SecondaryHex, k.EmissiveHex, k.EmissiveGain,
		k.RoughnessBias, k.MetallicBias, k.FinishMode, k.PatternType, k.PatternKey,
		k.PatternScale, k.AnimSpeed, k.WearAmount, k.GlbAssetURL,
		k.ShieldPattern, k.ShieldHexScale, k.ShieldPulseSpeed, k.ShieldFresnelPower, k.ShieldImpactHex,
		k.TrailCoreHex, k.TrailOuterHex, k.TrailWidthScale, k.TrailLengthScale, k.TrailStyle,
		k.ProjCoreHex, k.ProjGlowHex, k.TracerHex, k.MuzzleHex, k.ExplosionHex,
		k.CardBgPreset, k.CardBgHex1, k.CardBgHex2, k.CardOverlayPreset, k.CardFramePreset, k.CardFoilIntensity,
		string(extJSON),
	)
	return scanSPACosmeticKitRow(row.Scan)
}

// UpdateSPACosmeticKit updates an existing sp_cosmetic_kits row by ID and reloads SPACache.
func UpdateSPACosmeticKit(id int, k models.SPACosmeticKit) (models.SPACosmeticKit, error) {
	if Conn == nil {
		return models.SPACosmeticKit{}, errors.New("database connection is nil")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	defer func() { _ = tx.Rollback() }()

	updated, err := UpdateSPACosmeticKitTx(tx, id, k)
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	if err := tx.Commit(); err != nil {
		return models.SPACosmeticKit{}, err
	}
	if err := ReloadSPACosmeticKitsCache(); err != nil {
		return updated, fmt.Errorf("updated cosmetic kit %d, but cache reload failed: %w", id, err)
	}
	return updated, nil
}

// UpdateSPACosmeticKitTx updates an existing sp_cosmetic_kits row inside an existing SQL transaction.
func UpdateSPACosmeticKitTx(tx *sql.Tx, id int, k models.SPACosmeticKit) (models.SPACosmeticKit, error) {
	if id <= 0 {
		return models.SPACosmeticKit{}, errors.New("invalid cosmetic kit id")
	}
	k = models.NormalizeSPACosmeticKit(k)
	if k.Slug == "" {
		return models.SPACosmeticKit{}, errors.New("cosmetic kit slug is required")
	}
	if k.DisplayName == "" {
		k.DisplayName = k.Slug
	}
	extJSON, err := json.Marshal(k.ExtendedFX)
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	row := tx.QueryRow(`
		UPDATE public.sp_cosmetic_kits SET
			slug = $1, display_name = $2, rarity = $3, team_faction_key = $4,
			primary_hex = $5, secondary_hex = $6, emissive_hex = $7, emissive_gain = $8,
			roughness_bias = $9, metallic_bias = $10, finish_mode = $11, pattern_type = $12, pattern_key = $13,
			pattern_scale = $14, anim_speed = $15, wear_amount = $16, glb_asset_url = $17,
			shield_pattern = $18, shield_hex_scale = $19, shield_pulse_speed = $20, shield_fresnel_power = $21, shield_impact_hex = $22,
			trail_core_hex = $23, trail_outer_hex = $24, trail_width_scale = $25, trail_length_scale = $26, trail_style = $27,
			proj_core_hex = $28, proj_glow_hex = $29, tracer_hex = $30, muzzle_hex = $31, explosion_hex = $32,
			card_bg_preset = $33, card_bg_hex_1 = $34, card_bg_hex_2 = $35, card_overlay_preset = $36, card_frame_preset = $37, card_foil_intensity = $38,
			extended_fx = $39::jsonb, is_active = $40, updated_at = NOW()
		WHERE id = $41
		RETURNING `+spCosmeticKitSelectCols,
		k.Slug, k.DisplayName, k.Rarity, k.TeamFactionKey,
		k.PrimaryHex, k.SecondaryHex, k.EmissiveHex, k.EmissiveGain,
		k.RoughnessBias, k.MetallicBias, k.FinishMode, k.PatternType, k.PatternKey,
		k.PatternScale, k.AnimSpeed, k.WearAmount, k.GlbAssetURL,
		k.ShieldPattern, k.ShieldHexScale, k.ShieldPulseSpeed, k.ShieldFresnelPower, k.ShieldImpactHex,
		k.TrailCoreHex, k.TrailOuterHex, k.TrailWidthScale, k.TrailLengthScale, k.TrailStyle,
		k.ProjCoreHex, k.ProjGlowHex, k.TracerHex, k.MuzzleHex, k.ExplosionHex,
		k.CardBgPreset, k.CardBgHex1, k.CardBgHex2, k.CardOverlayPreset, k.CardFramePreset, k.CardFoilIntensity,
		string(extJSON), k.IsActive, id,
	)
	return scanSPACosmeticKitRow(row.Scan)
}

// DeleteSPACosmeticKit soft-deactivates (or hard-deletes when hardDelete=true) a cosmetic kit
// and reloads SPACache.
func DeleteSPACosmeticKit(id int, hardDelete bool) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if id <= 0 {
		return errors.New("invalid cosmetic kit id")
	}
	var res sql.Result
	var err error
	if hardDelete {
		res, err = Conn.Exec(`DELETE FROM public.sp_cosmetic_kits WHERE id = $1`, id)
	} else {
		res, err = Conn.Exec(`UPDATE public.sp_cosmetic_kits SET is_active = FALSE, updated_at = NOW() WHERE id = $1`, id)
	}
	if err != nil {
		return err
	}
	if n, raErr := res.RowsAffected(); raErr == nil && n == 0 {
		return sql.ErrNoRows
	}
	return ReloadSPACosmeticKitsCache()
}
