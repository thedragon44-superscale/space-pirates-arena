package db

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"sort"
	"strings"

	"github.com/lib/pq"
	"space-pirates-arena-server/internal/models"
)

// queryPilotCatalogSnapshot loads the entire Pilot System catalog from PostgreSQL.
// Zero hardcoded fallback values are synthesized here; all rules come strictly from DB rows.
func queryPilotCatalogSnapshot() (models.PilotCatalogSnapshot, error) {
	snap := models.NewEmptyPilotCatalogSnapshot()
	if Conn == nil {
		return snap, fmt.Errorf("database connection not initialized")
	}

	// 1. Ranks (ordered ascending by rank_order)
	rankRows, err := Conn.Query(`
		SELECT rank_slug, display_name, abbreviation, rank_order, brain_layer, chain_tier_group,
		       COALESCE(command_scope, 'self'),
		       COALESCE(allowed_doctrine_layers, '["base_loop"]'::jsonb),
		       max_per_squad, max_per_battalion, max_per_fleet,
		       can_pilot_command_ship, is_admiral_tier, COALESCE(is_flagship_only, FALSE), can_evolve_into,
		       COALESCE(symbol_key, ''), COALESCE(accent_color, ''), COALESCE(accent_color_secondary, ''),
		       updated_at
		  FROM public.spa_pilot_ranks
		 ORDER BY rank_order ASC
	`)
	if err != nil {
		return snap, fmt.Errorf("query spa_pilot_ranks: %w", err)
	}
	defer rankRows.Close()

	for rankRows.Next() {
		var r models.PilotRank
		var allowedLayersRaw []byte
		var maxBatt, maxFleet sql.NullInt16
		if err := rankRows.Scan(
			&r.RankSlug, &r.DisplayName, &r.Abbreviation, &r.RankOrder, &r.BrainLayer, &r.ChainTierGroup,
			&r.CommandScope, &allowedLayersRaw,
			&r.MaxPerSquad, &maxBatt, &maxFleet,
			&r.CanPilotCommandShip, &r.IsAdmiralTier, &r.IsFlagshipOnly, &r.CanEvolveInto,
			&r.SymbolKey, &r.AccentColor, &r.AccentColorSecondary,
			&r.UpdatedAt,
		); err != nil {
			return snap, fmt.Errorf("scan spa_pilot_ranks: %w", err)
		}
		r.AllowedDoctrineLayers = make([]string, 0)
		if len(allowedLayersRaw) > 0 {
			_ = json.Unmarshal(allowedLayersRaw, &r.AllowedDoctrineLayers)
		}
		if maxBatt.Valid {
			v := maxBatt.Int16
			r.MaxPerBattalion = &v
		}
		if maxFleet.Valid {
			v := maxFleet.Int16
			r.MaxPerFleet = &v
		}
		snap.RanksBySlug[r.RankSlug] = r
		snap.RanksOrdered = append(snap.RanksOrdered, r)
	}
	if err := rankRows.Err(); err != nil {
		return snap, fmt.Errorf("iterate spa_pilot_ranks: %w", err)
	}

	// 2. Doctrines
	docRows, err := Conn.Query(`
		SELECT doctrine_id, slug, display_name, description, brain_layer, min_rank_order,
		       is_ensign_default, is_drone_fallback, aggression, caution, cohesion_weight, disengage_hp_pct,
		       engagement_range_mult, flank_angle_deg, spacing_px,
		       target_priority, tactical_maneuver, macro_objective, macro_resource_tier,
		       formation_shape, formation_placement, COALESCE(compatible_macros, '{}'::text[]),
		       extra_params, is_enabled, updated_at
		  FROM public.spa_catalog_doctrines
		 ORDER BY min_rank_order ASC, doctrine_id ASC
	`)
	if err != nil {
		return snap, fmt.Errorf("query spa_catalog_doctrines: %w", err)
	}
	defer docRows.Close()

	for docRows.Next() {
		var d models.CatalogDoctrine
		var macroTier sql.NullInt16
		var extraRaw []byte
		if err := docRows.Scan(
			&d.DoctrineID, &d.Slug, &d.DisplayName, &d.Description, &d.BrainLayer, &d.MinRankOrder,
			&d.IsEnsignDefault, &d.IsDroneFallback, &d.Aggression, &d.Caution, &d.CohesionWeight, &d.DisengageHPPct,
			&d.EngagementRangeMult, &d.FlankAngleDeg, &d.SpacingPx,
			&d.TargetPriority, &d.TacticalManeuver, &d.MacroObjective, &macroTier,
			&d.FormationShape, &d.FormationPlacement, pq.Array(&d.CompatibleMacros),
			&extraRaw, &d.IsEnabled, &d.UpdatedAt,
		); err != nil {
			return snap, fmt.Errorf("scan spa_catalog_doctrines: %w", err)
		}
		if d.CompatibleMacros == nil {
			d.CompatibleMacros = []string{}
		}
		if macroTier.Valid {
			v := macroTier.Int16
			d.MacroResourceTier = &v
		}
		if len(extraRaw) > 0 {
			_ = json.Unmarshal(extraRaw, &d.ExtraParams)
		}
		snap.DoctrinesByID[d.DoctrineID] = d
		if d.Slug != "" {
			snap.DoctrinesBySlug[d.Slug] = d
		}
		if d.IsEnsignDefault && d.IsEnabled {
			snap.EnsignDefaultsByLayer[d.BrainLayer] = d
		}
	}
	if err := docRows.Err(); err != nil {
		return snap, fmt.Errorf("iterate spa_catalog_doctrines: %w", err)
	}

	// 3. Skills
	skillRows, err := Conn.Query(`
		SELECT skill_id, slug, display_name, description, min_rank_order,
		       trigger_type, scope_type, effect_type,
		       threshold_pct, radius, magnitude, duration_sec, cooldown_sec,
		       COALESCE(modifiers, '[]'::jsonb), is_enabled, updated_at
		  FROM public.spa_catalog_skills
		 ORDER BY min_rank_order ASC, skill_id ASC
	`)
	if err != nil {
		return snap, fmt.Errorf("query spa_catalog_skills: %w", err)
	}
	defer skillRows.Close()

	for skillRows.Next() {
		var s models.CatalogSkill
		var modsRaw []byte
		if err := skillRows.Scan(
			&s.SkillID, &s.Slug, &s.DisplayName, &s.Description, &s.MinRankOrder,
			&s.TriggerType, &s.ScopeType, &s.EffectType,
			&s.ThresholdPct, &s.Radius, &s.Magnitude, &s.DurationSec, &s.CooldownSec,
			&modsRaw, &s.IsEnabled, &s.UpdatedAt,
		); err != nil {
			return snap, fmt.Errorf("scan spa_catalog_skills: %w", err)
		}
		if len(modsRaw) > 0 {
			_ = json.Unmarshal(modsRaw, &s.Modifiers)
		}
		if len(s.Modifiers) == 0 && s.EffectType != "" && s.EffectType != "unit_modifiers" {
			s.Modifiers = models.LegacySkillToModifiers(s.EffectType, s.Magnitude)
		}
		if s.Modifiers == nil {
			s.Modifiers = []models.UnitStatModifier{}
		}
		snap.SkillsByID[s.SkillID] = s
	}
	if err := skillRows.Err(); err != nil {
		return snap, fmt.Errorf("iterate spa_catalog_skills: %w", err)
	}

	// 4. Perks
	perkRows, err := Conn.Query(`
		SELECT perk_id, slug, display_name, description, min_rank_order,
		       perk_category, requires_preferred_class, requires_full_chain,
		       scope_type, stat_key, modifier_value, COALESCE(modifiers, '[]'::jsonb),
		       is_enabled, updated_at
		  FROM public.spa_catalog_perks
		 ORDER BY min_rank_order ASC, perk_id ASC
	`)
	if err != nil {
		return snap, fmt.Errorf("query spa_catalog_perks: %w", err)
	}
	defer perkRows.Close()

	for perkRows.Next() {
		var p models.CatalogPerk
		var modsRaw []byte
		if err := perkRows.Scan(
			&p.PerkID, &p.Slug, &p.DisplayName, &p.Description, &p.MinRankOrder,
			&p.PerkCategory, &p.RequiresPreferredClass, &p.RequiresFullChain,
			&p.ScopeType, &p.StatKey, &p.ModifierValue, &modsRaw,
			&p.IsEnabled, &p.UpdatedAt,
		); err != nil {
			return snap, fmt.Errorf("scan spa_catalog_perks: %w", err)
		}
		if len(modsRaw) > 0 {
			_ = json.Unmarshal(modsRaw, &p.Modifiers)
		}
		if len(p.Modifiers) == 0 && p.StatKey != "" && p.StatKey != "unit_modifiers" {
			p.Modifiers = models.LegacyPerkToModifiers(p.StatKey, p.ModifierValue)
		}
		if p.Modifiers == nil {
			p.Modifiers = []models.UnitStatModifier{}
		}
		snap.PerksByID[p.PerkID] = p
	}
	if err := perkRows.Err(); err != nil {
		return snap, fmt.Errorf("iterate spa_catalog_perks: %w", err)
	}

	// 5. Pilots (LIVE / PUBLISHED ONLY in SPACache.PilotCatalog so regular players, packs & matchmaking never see drafts)
	pilotRows, err := Conn.Query(`
		SELECT p.pilot_id, p.slug, p.lore_character_group, p.name, p.callsign, p.bio, p.faction_slug,
		       p.rank_slug, p.preferred_unit_class, p.formation_placement_pref,
		       p.command_ship_aux_cap, p.command_ship_aux_unit_class,
		       p.portrait_asset_key, COALESCE(p.portrait_framing_json, '{}'::jsonb),
		       COALESCE(p.background_asset_key, ''),
		       COALESCE(p.card_frame_color, ''), COALESCE(p.card_rail_color, ''),
		       p.comms_pack_key, p.is_starter, p.is_enabled,
		       COALESCE(p.is_fleet_commander, FALSE), COALESCE(p.fleet_commander_config, '{}'::jsonb),
		       p.author_id, COALESCE(u.username, ''), p.is_published, p.is_sandbox_active, p.base_id,
		       p.updated_at,
		       COALESCE(p.cosmetic_kit_id, 0),
		       COALESCE(k.wire_id, 0)
		  FROM public.spa_pilots p
		  LEFT JOIN public.players u ON u.id = p.author_id
		  LEFT JOIN public.sp_cosmetic_kits k ON k.id = p.cosmetic_kit_id AND k.is_active = TRUE AND k.is_published = TRUE
		 WHERE p.is_published = TRUE
		 ORDER BY p.pilot_id ASC
	`)
	if err != nil {
		return snap, fmt.Errorf("query spa_pilots: %w", err)
	}
	defer pilotRows.Close()

	for pilotRows.Next() {
		var p models.PilotProfile
		var prefUnit, auxUnit sql.NullString
		var authorID, baseID sql.NullInt64
		var portraitFramingRaw []byte
		var fcConfigRaw []byte
		var kitWireID int16
		if err := pilotRows.Scan(
			&p.PilotID, &p.Slug, &p.LoreCharacterGroup, &p.Name, &p.Callsign, &p.Bio, &p.FactionSlug,
			&p.RankSlug, &prefUnit, &p.FormationPlacementPref,
			&p.CommandShipAuxCap, &auxUnit,
			&p.PortraitAssetKey, &portraitFramingRaw, &p.BackgroundAssetKey,
			&p.CardFrameColor, &p.CardRailColor,
			&p.CommsPackKey, &p.IsStarter, &p.IsEnabled,
			&p.IsFleetCommander, &fcConfigRaw,
			&authorID, &p.AuthorUsername, &p.IsPublished, &p.IsSandboxActive, &baseID,
			&p.UpdatedAt,
			&p.CosmeticKitID, &kitWireID,
		); err != nil {
			return snap, fmt.Errorf("scan spa_pilots: %w", err)
		}
		if authorID.Valid {
			v := int(authorID.Int64)
			p.AuthorID = &v
		}
		if baseID.Valid {
			v := int(baseID.Int64)
			p.BaseID = &v
		}
		if kitWireID > 0 {
			p.CosmeticKitWireID = uint16(kitWireID)
		}
		if len(portraitFramingRaw) > 0 {
			p.PortraitFraming = json.RawMessage(append([]byte(nil), portraitFramingRaw...))
		} else {
			p.PortraitFraming = json.RawMessage(`{}`)
		}
		if p.IsFleetCommander && len(fcConfigRaw) > 0 {
			var cfg models.FleetCommanderConfig
			if err := json.Unmarshal(fcConfigRaw, &cfg); err == nil {
				p.FleetCommanderConfig = &cfg
			}
		} else if p.IsFleetCommander {
			p.FleetCommanderConfig = &models.FleetCommanderConfig{}
		}
		if prefUnit.Valid {
			p.PreferredUnitClass = prefUnit.String
		}
		if auxUnit.Valid {
			p.CommandShipAuxUnitClass = auxUnit.String
		}
		p.DoctrineIDs = make([]int, 0)
		p.SkillIDs = make([]int, 0)
		p.PerkIDs = make([]int, 0)
		snap.PilotsByID[p.PilotID] = p
		snap.PilotsBySlug[p.Slug] = p.PilotID
	}
	if err := pilotRows.Err(); err != nil {
		return snap, fmt.Errorf("iterate spa_pilots: %w", err)
	}

	// 6a. Pilot Kit Doctrines
	kdRows, err := Conn.Query(`
		SELECT pilot_id, doctrine_id
		  FROM public.spa_pilot_kit_doctrines
		 ORDER BY pilot_id ASC, slot_order ASC, doctrine_id ASC
	`)
	if err != nil {
		return snap, fmt.Errorf("query spa_pilot_kit_doctrines: %w", err)
	}
	defer kdRows.Close()
	for kdRows.Next() {
		var pilotID, doctrineID int
		if err := kdRows.Scan(&pilotID, &doctrineID); err != nil {
			return snap, fmt.Errorf("scan spa_pilot_kit_doctrines: %w", err)
		}
		if p, ok := snap.PilotsByID[pilotID]; ok {
			p.DoctrineIDs = append(p.DoctrineIDs, doctrineID)
			snap.PilotsByID[pilotID] = p
		}
	}
	if err := kdRows.Err(); err != nil {
		return snap, fmt.Errorf("iterate spa_pilot_kit_doctrines: %w", err)
	}

	// 6b. Pilot Kit Skills
	ksRows, err := Conn.Query(`
		SELECT pilot_id, skill_id
		  FROM public.spa_pilot_kit_skills
		 ORDER BY pilot_id ASC, slot_order ASC, skill_id ASC
	`)
	if err != nil {
		return snap, fmt.Errorf("query spa_pilot_kit_skills: %w", err)
	}
	defer ksRows.Close()
	for ksRows.Next() {
		var pilotID, skillID int
		if err := ksRows.Scan(&pilotID, &skillID); err != nil {
			return snap, fmt.Errorf("scan spa_pilot_kit_skills: %w", err)
		}
		if p, ok := snap.PilotsByID[pilotID]; ok {
			p.SkillIDs = append(p.SkillIDs, skillID)
			snap.PilotsByID[pilotID] = p
		}
	}
	if err := ksRows.Err(); err != nil {
		return snap, fmt.Errorf("iterate spa_pilot_kit_skills: %w", err)
	}

	// 6c. Pilot Kit Perks
	kpRows, err := Conn.Query(`
		SELECT pilot_id, perk_id
		  FROM public.spa_pilot_kit_perks
		 ORDER BY pilot_id ASC, slot_order ASC, perk_id ASC
	`)
	if err != nil {
		return snap, fmt.Errorf("query spa_pilot_kit_perks: %w", err)
	}
	defer kpRows.Close()
	for kpRows.Next() {
		var pilotID, perkID int
		if err := kpRows.Scan(&pilotID, &perkID); err != nil {
			return snap, fmt.Errorf("scan spa_pilot_kit_perks: %w", err)
		}
		if p, ok := snap.PilotsByID[pilotID]; ok {
			p.PerkIDs = append(p.PerkIDs, perkID)
			snap.PilotsByID[pilotID] = p
		}
	}
	if err := kpRows.Err(); err != nil {
		return snap, fmt.Errorf("iterate spa_pilot_kit_perks: %w", err)
	}

	// 7. Evolution Trees (published source & target pilots only)
	evoRows, err := Conn.Query(`
		SELECT e.evo_id, e.source_pilot_id, e.target_pilot_id, e.dupe_cost, e.resource_costs, e.updated_at
		  FROM public.spa_pilot_evo_trees e
		  JOIN public.spa_pilots ps ON ps.pilot_id = e.source_pilot_id AND ps.is_published = TRUE
		  JOIN public.spa_pilots pt ON pt.pilot_id = e.target_pilot_id AND pt.is_published = TRUE
		 ORDER BY e.evo_id ASC
	`)
	if err != nil {
		return snap, fmt.Errorf("query spa_pilot_evo_trees: %w", err)
	}
	defer evoRows.Close()

	for evoRows.Next() {
		var e models.PilotEvoEdge
		var costsRaw []byte
		if err := evoRows.Scan(&e.EvoID, &e.SourcePilotID, &e.TargetPilotID, &e.DupeCost, &costsRaw, &e.UpdatedAt); err != nil {
			return snap, fmt.Errorf("scan spa_pilot_evo_trees: %w", err)
		}
		e.ResourceCosts = make(map[string]int)
		if len(costsRaw) > 0 {
			_ = json.Unmarshal(costsRaw, &e.ResourceCosts)
		}
		snap.EvoEdges = append(snap.EvoEdges, e)
		snap.EvoBySourceID[e.SourcePilotID] = e
	}
	if err := evoRows.Err(); err != nil {
		return snap, fmt.Errorf("iterate spa_pilot_evo_trees: %w", err)
	}

	return snap, nil
}

// SnapshotPilotCatalog returns a deep-copied PilotCatalogSnapshot from SPACache.
func SnapshotPilotCatalog() models.PilotCatalogSnapshot {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	return models.ClonePilotCatalogSnapshot(SPACache.PilotCatalog)
}

// GetPlayerFleetPilots returns the player's fleet pilot assignments (Flagship sentinel 0,0,0 + 40 battalion slots).
func GetPlayerFleetPilots(playerID int) ([]models.PlayerFleetPilotSlot, error) {
	if Conn == nil {
		return nil, fmt.Errorf("database connection not initialized")
	}
	rows, err := Conn.Query(`
		SELECT player_id, battalion_index, squad_slot, ship_index, unit_class, pilot_id, updated_at
		  FROM public.spa_player_fleet_pilots
		 WHERE player_id = $1
		 ORDER BY battalion_index ASC, squad_slot ASC, ship_index ASC
	`, playerID)
	if err != nil {
		return nil, fmt.Errorf("query spa_player_fleet_pilots: %w", err)
	}
	defer rows.Close()

	out := make([]models.PlayerFleetPilotSlot, 0, 41)
	for rows.Next() {
		var slot models.PlayerFleetPilotSlot
		if err := rows.Scan(
			&slot.PlayerID, &slot.BattalionIndex, &slot.SquadSlot, &slot.ShipIndex,
			&slot.UnitClass, &slot.PilotID, &slot.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan spa_player_fleet_pilots: %w", err)
		}
		out = append(out, slot)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate spa_player_fleet_pilots: %w", err)
	}
	return out, nil
}

// ReloadPilotCatalogCache refreshes SPACache.PilotCatalog from PostgreSQL after any admin mutation.
func ReloadPilotCatalogCache() error {
	snap, err := queryPilotCatalogSnapshot()
	if err != nil {
		return err
	}
	SPACache.Mu.Lock()
	SPACache.PilotCatalog = snap
	SPACache.Mu.Unlock()
	return nil
}

// UpsertPilotRank updates an existing rank's DB-driven caps and configuration in spa_pilot_ranks.
func UpsertPilotRank(r *models.PilotRank) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	slug := strings.TrimSpace(r.RankSlug)
	if slug == "" || strings.TrimSpace(r.DisplayName) == "" {
		return fmt.Errorf("rankSlug and displayName are required")
	}
	if r.MaxPerSquad < 0 || r.MaxPerSquad > 5 {
		return fmt.Errorf("maxPerSquad must be within [0, 5] (0 = unlimited)")
	}
	scope := strings.TrimSpace(r.CommandScope)
	if scope == "" {
		scope = "self"
	}
	if !models.ValidCommandScopes[scope] {
		return fmt.Errorf("invalid commandScope %q", scope)
	}
	cleanedLayers := make([]string, 0, len(r.AllowedDoctrineLayers))
	seenLayer := make(map[string]bool, len(r.AllowedDoctrineLayers))
	for _, raw := range r.AllowedDoctrineLayers {
		l := strings.TrimSpace(raw)
		if l == "" || seenLayer[l] {
			continue
		}
		if !models.ValidDoctrineBrainLayers[l] {
			return fmt.Errorf("invalid allowedDoctrineLayers entry %q", l)
		}
		seenLayer[l] = true
		cleanedLayers = append(cleanedLayers, l)
	}
	layersJSON, err := json.Marshal(cleanedLayers)
	if err != nil {
		return fmt.Errorf("marshal allowedDoctrineLayers: %w", err)
	}
	var maxBatt, maxFleet interface{}
	if r.MaxPerBattalion != nil {
		if *r.MaxPerBattalion < 0 {
			return fmt.Errorf("maxPerBattalion must be >= 0")
		}
		maxBatt = *r.MaxPerBattalion
	}
	if r.MaxPerFleet != nil {
		if *r.MaxPerFleet < 0 {
			return fmt.Errorf("maxPerFleet must be >= 0")
		}
		maxFleet = *r.MaxPerFleet
	}
	_, err = Conn.Exec(`
		INSERT INTO public.spa_pilot_ranks (
			rank_slug, display_name, abbreviation, rank_order, brain_layer, chain_tier_group,
			command_scope, allowed_doctrine_layers,
			max_per_squad, max_per_battalion, max_per_fleet,
			can_pilot_command_ship, is_admiral_tier, is_flagship_only, can_evolve_into,
			symbol_key, accent_color, accent_color_secondary, updated_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,NOW())
		ON CONFLICT (rank_slug) DO UPDATE SET
			display_name            = EXCLUDED.display_name,
			abbreviation            = EXCLUDED.abbreviation,
			rank_order              = EXCLUDED.rank_order,
			brain_layer             = EXCLUDED.brain_layer,
			chain_tier_group        = EXCLUDED.chain_tier_group,
			command_scope           = EXCLUDED.command_scope,
			allowed_doctrine_layers = EXCLUDED.allowed_doctrine_layers,
			max_per_squad           = EXCLUDED.max_per_squad,
			max_per_battalion       = EXCLUDED.max_per_battalion,
			max_per_fleet           = EXCLUDED.max_per_fleet,
			can_pilot_command_ship  = EXCLUDED.can_pilot_command_ship,
			is_admiral_tier         = EXCLUDED.is_admiral_tier,
			is_flagship_only        = EXCLUDED.is_flagship_only,
			can_evolve_into         = EXCLUDED.can_evolve_into,
			symbol_key              = EXCLUDED.symbol_key,
			accent_color            = EXCLUDED.accent_color,
			accent_color_secondary  = EXCLUDED.accent_color_secondary,
			updated_at              = NOW()
	`, slug, strings.TrimSpace(r.DisplayName), strings.TrimSpace(r.Abbreviation),
		r.RankOrder, strings.TrimSpace(r.BrainLayer), strings.TrimSpace(r.ChainTierGroup),
		scope, string(layersJSON),
		r.MaxPerSquad, maxBatt, maxFleet,
		r.CanPilotCommandShip, r.IsAdmiralTier, r.IsFlagshipOnly, r.CanEvolveInto,
		strings.TrimSpace(r.SymbolKey), strings.TrimSpace(r.AccentColor), strings.TrimSpace(r.AccentColorSecondary))
	if err != nil {
		return fmt.Errorf("upsert spa_pilot_ranks: %w", err)
	}
	return ReloadPilotCatalogCache()
}

// UpsertCatalogDoctrine creates or updates a tier-gated doctrine in spa_catalog_doctrines.
func UpsertCatalogDoctrine(d *models.CatalogDoctrine) (int, error) {
	if Conn == nil {
		return 0, fmt.Errorf("database connection not initialized")
	}
	d.Slug = strings.TrimSpace(d.Slug)
	d.DisplayName = strings.TrimSpace(d.DisplayName)
	if d.Slug == "" || d.DisplayName == "" {
		return 0, fmt.Errorf("doctrine slug and displayName are required")
	}
	if d.Aggression < 0 || d.Aggression > 1 ||
		d.Caution < 0 || d.Caution > 1 ||
		d.CohesionWeight < 0 || d.CohesionWeight > 1 ||
		d.DisengageHPPct < 0 || d.DisengageHPPct > 1 {
		return 0, fmt.Errorf("aggression, caution, cohesionWeight, and disengageHpPct must be within [0.0, 1.0]")
	}
	if d.EngagementRangeMult <= 0 || d.EngagementRangeMult > 3.0 {
		return 0, fmt.Errorf("engagementRangeMult must be within (0.0, 3.0]")
	}
	if d.FlankAngleDeg < 0 || d.FlankAngleDeg > 180.0 {
		return 0, fmt.Errorf("flankAngleDeg must be within [0.0, 180.0]")
	}
	if d.SpacingPx < 0 || d.SpacingPx > 500.0 {
		return 0, fmt.Errorf("spacingPx must be within [0.0, 500.0]")
	}
	if d.IsEnsignDefault && d.IsDroneFallback {
		return 0, fmt.Errorf("a doctrine cannot be both isEnsignDefault and isDroneFallback")
	}
	if d.IsEnsignDefault && d.MinRankOrder != 1 {
		return 0, fmt.Errorf("isEnsignDefault doctrines must have minRankOrder = 1")
	}
	if d.IsEnsignDefault {
		var existingID int
		err := Conn.QueryRow(`
			SELECT doctrine_id
			  FROM public.spa_catalog_doctrines
			 WHERE brain_layer = $1 AND is_ensign_default = TRUE AND doctrine_id <> $2
			 LIMIT 1
		`, d.BrainLayer, d.DoctrineID).Scan(&existingID)
		if err == nil && existingID > 0 {
			return 0, fmt.Errorf("brain_layer %q already has an is_ensign_default doctrine (#%d)", d.BrainLayer, existingID)
		}
	}
	if d.MacroObjective == "" {
		d.MacroObjective = "combat_skirmish"
	}
	if !models.ValidMacroObjectives[d.MacroObjective] {
		return 0, fmt.Errorf("invalid macroObjective %q", d.MacroObjective)
	}
	var macroTier interface{}
	if d.MacroResourceTier != nil {
		if *d.MacroResourceTier < 0 || *d.MacroResourceTier > 3 {
			return 0, fmt.Errorf("macroResourceTier must be within [0, 3]")
		}
		macroTier = *d.MacroResourceTier
	}
	cleanedMacros := make([]string, 0, len(d.CompatibleMacros))
	seenMacro := make(map[string]bool, len(d.CompatibleMacros))
	for _, raw := range d.CompatibleMacros {
		m := strings.TrimSpace(raw)
		if m == "" {
			continue
		}
		if !models.ValidMacroObjectives[m] {
			return 0, fmt.Errorf("invalid compatibleMacros entry %q", m)
		}
		if !seenMacro[m] {
			seenMacro[m] = true
			cleanedMacros = append(cleanedMacros, m)
		}
	}
	d.CompatibleMacros = cleanedMacros

	extraRaw, err := json.Marshal(d.ExtraParams)
	if err != nil || d.ExtraParams == nil {
		extraRaw = []byte("{}")
	}

	var id int
	if d.DoctrineID > 0 {
		err = Conn.QueryRow(`
			UPDATE public.spa_catalog_doctrines SET
				slug = $1, display_name = $2, description = $3, brain_layer = $4,
				min_rank_order = $5, is_ensign_default = $6, is_drone_fallback = $7,
				aggression = $8, caution = $9, cohesion_weight = $10, disengage_hp_pct = $11,
				engagement_range_mult = $12, flank_angle_deg = $13, spacing_px = $14,
				target_priority = $15, tactical_maneuver = $16, macro_objective = $17,
				macro_resource_tier = $18, formation_shape = $19, formation_placement = $20,
				compatible_macros = $21, extra_params = $22::jsonb, is_enabled = $23, updated_at = NOW()
			 WHERE doctrine_id = $24
			 RETURNING doctrine_id
		`, d.Slug, d.DisplayName, d.Description, d.BrainLayer,
			d.MinRankOrder, d.IsEnsignDefault, d.IsDroneFallback,
			d.Aggression, d.Caution, d.CohesionWeight, d.DisengageHPPct,
			d.EngagementRangeMult, d.FlankAngleDeg, d.SpacingPx,
			d.TargetPriority, d.TacticalManeuver, d.MacroObjective,
			macroTier, d.FormationShape, d.FormationPlacement,
			pq.Array(cleanedMacros), string(extraRaw), d.IsEnabled, d.DoctrineID).Scan(&id)
	} else {
		err = Conn.QueryRow(`
			INSERT INTO public.spa_catalog_doctrines (
				slug, display_name, description, brain_layer, min_rank_order, is_ensign_default, is_drone_fallback,
				aggression, caution, cohesion_weight, disengage_hp_pct,
				engagement_range_mult, flank_angle_deg, spacing_px,
				target_priority, tactical_maneuver, macro_objective, macro_resource_tier,
				formation_shape, formation_placement, compatible_macros, extra_params, is_enabled, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,$23,NOW())
			RETURNING doctrine_id
		`, d.Slug, d.DisplayName, d.Description, d.BrainLayer, d.MinRankOrder, d.IsEnsignDefault, d.IsDroneFallback,
			d.Aggression, d.Caution, d.CohesionWeight, d.DisengageHPPct,
			d.EngagementRangeMult, d.FlankAngleDeg, d.SpacingPx,
			d.TargetPriority, d.TacticalManeuver, d.MacroObjective, macroTier,
			d.FormationShape, d.FormationPlacement, pq.Array(cleanedMacros), string(extraRaw), d.IsEnabled).Scan(&id)
	}
	if err != nil {
		return 0, fmt.Errorf("upsert spa_catalog_doctrines: %w", err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return id, err
	}
	return id, nil
}

var protectedSystemDoctrineSlugs = map[string]bool{
	"harvester_loop":                true,
	"repair_loop":                   true,
	"skirmish_nearest":              true,
	"macro_defend_ally_base":        true,
	"macro_defend_ally_flagship":    true,
	"macro_defend_ally_harvesters":  true,
	"macro_attack_enemy_base":       true,
	"macro_attack_enemy_flagship":   true,
	"macro_attack_enemy_harvesters": true,
	"macro_gatekeep_resource_node":  true,
	"macro_combat_skirmish":         true,
}

// DeleteCatalogDoctrine removes a non-protected doctrine from spa_catalog_doctrines.
func DeleteCatalogDoctrine(id int) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	var slug string
	var isDef, isDrone bool
	if err := Conn.QueryRow(`SELECT slug, is_ensign_default, is_drone_fallback FROM public.spa_catalog_doctrines WHERE doctrine_id = $1`, id).Scan(&slug, &isDef, &isDrone); err != nil {
		return fmt.Errorf("doctrine not found: %w", err)
	}
	if protectedSystemDoctrineSlugs[slug] {
		return fmt.Errorf("cannot delete core echelon doctrine %q", slug)
	}
	if isDef {
		return fmt.Errorf("cannot delete an is_ensign_default fallback doctrine")
	}
	if isDrone {
		return fmt.Errorf("cannot delete an is_drone_fallback system doctrine")
	}
	if _, err := Conn.Exec(`DELETE FROM public.spa_catalog_doctrines WHERE doctrine_id = $1`, id); err != nil {
		return fmt.Errorf("delete spa_catalog_doctrines: %w", err)
	}
	return ReloadPilotCatalogCache()
}

// UpsertCatalogSkill creates or updates a tier-gated skill in spa_catalog_skills.
func UpsertCatalogSkill(s *models.CatalogSkill) (int, error) {
	if Conn == nil {
		return 0, fmt.Errorf("database connection not initialized")
	}
	s.Slug = strings.TrimSpace(s.Slug)
	s.DisplayName = strings.TrimSpace(s.DisplayName)
	if s.Slug == "" || s.DisplayName == "" {
		return 0, fmt.Errorf("skill slug and displayName are required")
	}
	s.TriggerType = strings.TrimSpace(s.TriggerType)
	if !models.ValidSkillTriggerTypes[s.TriggerType] {
		return 0, fmt.Errorf("invalid skill triggerType %q (must be in the 19-trigger catalog)", s.TriggerType)
	}
	mods, err := models.ValidateAndNormalizeUnitModifiers(s.Modifiers, "skill")
	if err != nil {
		return 0, err
	}
	if len(mods) == 0 && s.EffectType != "" && s.EffectType != "unit_modifiers" {
		mods = models.LegacySkillToModifiers(s.EffectType, s.Magnitude)
	}
	if len(mods) == 0 {
		return 0, fmt.Errorf("skill must define at least one unit variable modifier")
	}
	s.Modifiers = mods
	if strings.TrimSpace(s.EffectType) == "" {
		s.EffectType = "unit_modifiers"
	} else if len(mods) > 0 {
		s.EffectType = "unit_modifiers"
	}
	modsRaw, err := json.Marshal(s.Modifiers)
	if err != nil {
		return 0, fmt.Errorf("marshal skill modifiers: %w", err)
	}

	var id int
	if s.SkillID > 0 {
		err = Conn.QueryRow(`
			UPDATE public.spa_catalog_skills SET
				slug = $1, display_name = $2, description = $3, min_rank_order = $4,
				trigger_type = $5, scope_type = $6, effect_type = $7,
				threshold_pct = $8, radius = $9, magnitude = $10,
				duration_sec = $11, cooldown_sec = $12, modifiers = $13::jsonb,
				is_enabled = $14, updated_at = NOW()
			 WHERE skill_id = $15
			 RETURNING skill_id
		`, s.Slug, s.DisplayName, s.Description, s.MinRankOrder,
			s.TriggerType, s.ScopeType, s.EffectType,
			s.ThresholdPct, s.Radius, s.Magnitude,
			s.DurationSec, s.CooldownSec, string(modsRaw), s.IsEnabled, s.SkillID).Scan(&id)
	} else {
		err = Conn.QueryRow(`
			INSERT INTO public.spa_catalog_skills (
				slug, display_name, description, min_rank_order,
				trigger_type, scope_type, effect_type,
				threshold_pct, radius, magnitude, duration_sec, cooldown_sec,
				modifiers, is_enabled, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,NOW())
			RETURNING skill_id
		`, s.Slug, s.DisplayName, s.Description, s.MinRankOrder,
			s.TriggerType, s.ScopeType, s.EffectType,
			s.ThresholdPct, s.Radius, s.Magnitude, s.DurationSec, s.CooldownSec,
			string(modsRaw), s.IsEnabled).Scan(&id)
	}
	if err != nil {
		return 0, fmt.Errorf("upsert spa_catalog_skills: %w", err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return id, err
	}
	return id, nil
}

// DeleteCatalogSkill removes a skill from spa_catalog_skills.
func DeleteCatalogSkill(id int) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if _, err := Conn.Exec(`DELETE FROM public.spa_catalog_skills WHERE skill_id = $1`, id); err != nil {
		return fmt.Errorf("delete spa_catalog_skills: %w", err)
	}
	return ReloadPilotCatalogCache()
}

// UpsertCatalogPerk creates or updates a tier-gated perk in spa_catalog_perks.
func UpsertCatalogPerk(p *models.CatalogPerk) (int, error) {
	if Conn == nil {
		return 0, fmt.Errorf("database connection not initialized")
	}
	p.Slug = strings.TrimSpace(p.Slug)
	p.DisplayName = strings.TrimSpace(p.DisplayName)
	if p.Slug == "" || p.DisplayName == "" {
		return 0, fmt.Errorf("perk slug and displayName are required")
	}
	mods, err := models.ValidateAndNormalizeUnitModifiers(p.Modifiers, "perk")
	if err != nil {
		return 0, err
	}
	if len(mods) == 0 && p.StatKey != "" && p.StatKey != "unit_modifiers" {
		mods = models.LegacyPerkToModifiers(p.StatKey, p.ModifierValue)
	}
	if len(mods) == 0 {
		return 0, fmt.Errorf("perk must define at least one unit variable modifier")
	}
	p.Modifiers = mods
	p.StatKey = "unit_modifiers"
	modsRaw, err := json.Marshal(p.Modifiers)
	if err != nil {
		return 0, fmt.Errorf("marshal perk modifiers: %w", err)
	}

	var id int
	if p.PerkID > 0 {
		err = Conn.QueryRow(`
			UPDATE public.spa_catalog_perks SET
				slug = $1, display_name = $2, description = $3, min_rank_order = $4,
				perk_category = $5, requires_preferred_class = $6, requires_full_chain = $7,
				scope_type = $8, stat_key = $9, modifier_value = $10,
				modifiers = $11::jsonb, is_enabled = $12, updated_at = NOW()
			 WHERE perk_id = $13
			 RETURNING perk_id
		`, p.Slug, p.DisplayName, p.Description, p.MinRankOrder,
			p.PerkCategory, p.RequiresPreferredClass, p.RequiresFullChain,
			p.ScopeType, p.StatKey, p.ModifierValue, string(modsRaw), p.IsEnabled, p.PerkID).Scan(&id)
	} else {
		err = Conn.QueryRow(`
			INSERT INTO public.spa_catalog_perks (
				slug, display_name, description, min_rank_order,
				perk_category, requires_preferred_class, requires_full_chain,
				scope_type, stat_key, modifier_value, modifiers, is_enabled, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,NOW())
			RETURNING perk_id
		`, p.Slug, p.DisplayName, p.Description, p.MinRankOrder,
			p.PerkCategory, p.RequiresPreferredClass, p.RequiresFullChain,
			p.ScopeType, p.StatKey, p.ModifierValue, string(modsRaw), p.IsEnabled).Scan(&id)
	}
	if err != nil {
		return 0, fmt.Errorf("upsert spa_catalog_perks: %w", err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return id, err
	}
	return id, nil
}

// DeleteCatalogPerk removes a perk from spa_catalog_perks.
func DeleteCatalogPerk(id int) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if _, err := Conn.Exec(`DELETE FROM public.spa_catalog_perks WHERE perk_id = $1`, id); err != nil {
		return fmt.Errorf("delete spa_catalog_perks: %w", err)
	}
	return ReloadPilotCatalogCache()
}

type sqlQueryer interface {
	Query(query string, args ...any) (*sql.Rows, error)
	QueryRow(query string, args ...any) *sql.Row
}

func hydratePilotKitsByID(byID map[int]*models.PilotProfile) error {
	return hydratePilotKitsByIDWithQuery(Conn, byID)
}

func hydratePilotKitsByIDWithQuery(q sqlQueryer, byID map[int]*models.PilotProfile) error {
	if q == nil || len(byID) == 0 {
		return nil
	}
	pilotIDs := make([]int64, 0, len(byID))
	for pid := range byID {
		pilotIDs = append(pilotIDs, int64(pid))
	}
	load := func(table, col string, apply func(p *models.PilotProfile, id int)) error {
		rows, err := q.Query(
			`SELECT pilot_id, `+col+` FROM public.`+table+` WHERE pilot_id = ANY($1) ORDER BY pilot_id ASC, slot_order ASC, `+col+` ASC`,
			pq.Array(pilotIDs),
		)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var pid, val int
			if err := rows.Scan(&pid, &val); err != nil {
				return err
			}
			if p, ok := byID[pid]; ok {
				apply(p, val)
			}
		}
		return rows.Err()
	}
	if err := load("spa_pilot_kit_doctrines", "doctrine_id", func(p *models.PilotProfile, id int) { p.DoctrineIDs = append(p.DoctrineIDs, id) }); err != nil {
		return err
	}
	if err := load("spa_pilot_kit_skills", "skill_id", func(p *models.PilotProfile, id int) { p.SkillIDs = append(p.SkillIDs, id) }); err != nil {
		return err
	}
	if err := load("spa_pilot_kit_perks", "perk_id", func(p *models.PilotProfile, id int) { p.PerkIDs = append(p.PerkIDs, id) }); err != nil {
		return err
	}
	return nil
}

const selectPilotFullCols = `
	SELECT p.pilot_id, p.slug, p.lore_character_group, p.name, p.callsign, p.bio, p.faction_slug,
	       p.rank_slug, p.preferred_unit_class, p.formation_placement_pref,
	       p.command_ship_aux_cap, p.command_ship_aux_unit_class,
	       p.portrait_asset_key, COALESCE(p.portrait_framing_json, '{}'::jsonb),
	       COALESCE(p.background_asset_key, ''),
	       COALESCE(p.card_frame_color, ''), COALESCE(p.card_rail_color, ''),
	       p.comms_pack_key, p.is_starter, p.is_enabled,
	       COALESCE(p.is_fleet_commander, FALSE), COALESCE(p.fleet_commander_config, '{}'::jsonb),
	       p.author_id, COALESCE(u.username, ''), p.is_published, p.is_sandbox_active, p.base_id,
	       p.updated_at,
	       COALESCE(p.cosmetic_kit_id, 0),
	       COALESCE(k.wire_id, 0)
	  FROM public.spa_pilots p
	  LEFT JOIN public.players u ON u.id = p.author_id
	  LEFT JOIN public.sp_cosmetic_kits k ON k.id = p.cosmetic_kit_id AND k.is_active = TRUE
`

func scanPilotFullRow(scan func(dest ...interface{}) error) (models.PilotProfile, error) {
	var p models.PilotProfile
	var prefUnit, auxUnit sql.NullString
	var authorID, baseID sql.NullInt64
	var portraitFramingRaw []byte
	var fcConfigRaw []byte
	var kitWireID int16
	if err := scan(
		&p.PilotID, &p.Slug, &p.LoreCharacterGroup, &p.Name, &p.Callsign, &p.Bio, &p.FactionSlug,
		&p.RankSlug, &prefUnit, &p.FormationPlacementPref,
		&p.CommandShipAuxCap, &auxUnit,
		&p.PortraitAssetKey, &portraitFramingRaw, &p.BackgroundAssetKey,
		&p.CardFrameColor, &p.CardRailColor,
		&p.CommsPackKey, &p.IsStarter, &p.IsEnabled,
		&p.IsFleetCommander, &fcConfigRaw,
		&authorID, &p.AuthorUsername, &p.IsPublished, &p.IsSandboxActive, &baseID,
		&p.UpdatedAt,
		&p.CosmeticKitID, &kitWireID,
	); err != nil {
		return p, err
	}
	if authorID.Valid {
		v := int(authorID.Int64)
		p.AuthorID = &v
	}
	if baseID.Valid {
		v := int(baseID.Int64)
		p.BaseID = &v
	}
	if kitWireID > 0 {
		p.CosmeticKitWireID = uint16(kitWireID)
	}
	if len(portraitFramingRaw) > 0 {
		p.PortraitFraming = json.RawMessage(append([]byte(nil), portraitFramingRaw...))
	} else {
		p.PortraitFraming = json.RawMessage(`{}`)
	}
	if p.IsFleetCommander && len(fcConfigRaw) > 0 {
		var cfg models.FleetCommanderConfig
		if err := json.Unmarshal(fcConfigRaw, &cfg); err == nil {
			p.FleetCommanderConfig = &cfg
		}
	} else if p.IsFleetCommander {
		p.FleetCommanderConfig = &models.FleetCommanderConfig{}
	}
	if prefUnit.Valid {
		p.PreferredUnitClass = prefUnit.String
	}
	if auxUnit.Valid {
		p.CommandShipAuxUnitClass = auxUnit.String
	}
	p.DoctrineIDs = make([]int, 0)
	p.SkillIDs = make([]int, 0)
	p.PerkIDs = make([]int, 0)
	return p, nil
}

func getPilotByIDWithQuery(q sqlQueryer, pilotID int) (*models.PilotProfile, error) {
	if q == nil || pilotID <= 0 {
		return nil, sql.ErrNoRows
	}
	p, err := scanPilotFullRow(q.QueryRow(selectPilotFullCols+` WHERE p.pilot_id = $1`, pilotID).Scan)
	if err != nil {
		return nil, err
	}
	if err := hydratePilotKitsByIDWithQuery(q, map[int]*models.PilotProfile{p.PilotID: &p}); err != nil {
		return nil, err
	}
	return &p, nil
}

// GetPilotByIDFromDB fetches any pilot (live or draft) with kit bindings directly from PostgreSQL.
func GetPilotByIDFromDB(pilotID int) (*models.PilotProfile, error) {
	return getPilotByIDWithQuery(Conn, pilotID)
}

// ListPilotsScoped queries public.spa_pilots filtered by ContentScopeFilter (live, drafts, or nested sandbox picker).
func ListPilotsScoped(filter models.ContentScopeFilter) ([]models.PilotProfile, error) {
	if Conn == nil {
		return nil, fmt.Errorf("database connection not initialized")
	}
	where := ""
	args := make([]interface{}, 0, 1)
	if filter.IncludeAuthorSandboxID > 0 {
		where = ` WHERE (p.is_published = TRUE OR (p.is_published = FALSE AND p.is_sandbox_active = TRUE AND p.author_id = $1))`
		args = append(args, filter.IncludeAuthorSandboxID)
	} else if filter.Scope == "drafts" {
		if filter.AuthorID > 0 {
			where = ` WHERE p.is_published = FALSE AND p.author_id = $1`
			args = append(args, filter.AuthorID)
		} else {
			where = ` WHERE p.is_published = FALSE`
		}
	} else {
		where = ` WHERE p.is_published = TRUE`
	}

	rows, err := Conn.Query(selectPilotFullCols+where+` ORDER BY p.pilot_id ASC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := make([]models.PilotProfile, 0)
	for rows.Next() {
		p, err := scanPilotFullRow(rows.Scan)
		if err != nil {
			return nil, err
		}
		list = append(list, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	byID := make(map[int]*models.PilotProfile, len(list))
	for i := range list {
		byID[list[i].PilotID] = &list[i]
	}
	if err := hydratePilotKitsByID(byID); err != nil {
		return nil, err
	}

	sort.SliceStable(list, func(i, j int) bool {
		switch filter.SortBy {
		case "name_asc":
			return strings.ToLower(list[i].Name) < strings.ToLower(list[j].Name)
		case "author_asc":
			if strings.ToLower(list[i].AuthorUsername) != strings.ToLower(list[j].AuthorUsername) {
				return strings.ToLower(list[i].AuthorUsername) < strings.ToLower(list[j].AuthorUsername)
			}
			return list[i].PilotID < list[j].PilotID
		default:
			if filter.Scope == "drafts" && !list[i].UpdatedAt.Equal(list[j].UpdatedAt) {
				return list[i].UpdatedAt.After(list[j].UpdatedAt)
			}
			return list[i].PilotID < list[j].PilotID
		}
	})
	return list, nil
}

