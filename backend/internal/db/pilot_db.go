package db

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"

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
		       formation_shape, formation_placement, extra_params, is_enabled, updated_at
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
			&d.FormationShape, &d.FormationPlacement, &extraRaw, &d.IsEnabled, &d.UpdatedAt,
		); err != nil {
			return snap, fmt.Errorf("scan spa_catalog_doctrines: %w", err)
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

	// 5. Pilots
	pilotRows, err := Conn.Query(`
		SELECT p.pilot_id, p.slug, p.lore_character_group, p.name, p.callsign, p.bio, p.faction_slug,
		       p.rank_slug, p.preferred_unit_class, p.formation_placement_pref,
		       p.command_ship_aux_cap, p.command_ship_aux_unit_class,
		       p.portrait_asset_key, COALESCE(p.portrait_framing_json, '{}'::jsonb),
		       COALESCE(p.background_asset_key, ''),
		       COALESCE(p.card_frame_color, ''), COALESCE(p.card_rail_color, ''),
		       p.comms_pack_key, p.is_starter, p.is_enabled,
		       COALESCE(p.is_fleet_commander, FALSE), COALESCE(p.fleet_commander_config, '{}'::jsonb),
		       p.updated_at,
		       COALESCE(p.cosmetic_kit_id, 0),
		       COALESCE(k.wire_id, 0)
		  FROM public.spa_pilots p
		  LEFT JOIN public.sp_cosmetic_kits k ON k.id = p.cosmetic_kit_id AND k.is_active = TRUE
		 ORDER BY p.pilot_id ASC
	`)
	if err != nil {
		return snap, fmt.Errorf("query spa_pilots: %w", err)
	}
	defer pilotRows.Close()

	for pilotRows.Next() {
		var p models.PilotProfile
		var prefUnit, auxUnit sql.NullString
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
			&p.UpdatedAt,
			&p.CosmeticKitID, &kitWireID,
		); err != nil {
			return snap, fmt.Errorf("scan spa_pilots: %w", err)
		}
		if kitWireID > 0 {
			p.CosmeticKitWireID = uint16(kitWireID)
		}
		if len(portraitFramingRaw) > 0 {
			p.PortraitFraming = json.RawMessage(append([]byte(nil), portraitFramingRaw...))
		} else {
			p.PortraitFraming = json.RawMessage(`{}`)
		}
		if len(fcConfigRaw) > 0 {
			var cfg models.FleetCommanderConfig
			if err := json.Unmarshal(fcConfigRaw, &cfg); err == nil {
				if p.IsFleetCommander || cfg.FlagshipOverrides != nil || cfg.DeployProfile != nil || cfg.FlagshipNavConfig != nil || len(cfg.Squads) > 0 {
					p.FleetCommanderConfig = &cfg
				}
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

	// 7. Evolution Trees
	evoRows, err := Conn.Query(`
		SELECT evo_id, source_pilot_id, target_pilot_id, dupe_cost, resource_costs, updated_at
		  FROM public.spa_pilot_evo_trees
		 ORDER BY evo_id ASC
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
				extra_params = $21::jsonb, is_enabled = $22, updated_at = NOW()
			 WHERE doctrine_id = $23
			 RETURNING doctrine_id
		`, d.Slug, d.DisplayName, d.Description, d.BrainLayer,
			d.MinRankOrder, d.IsEnsignDefault, d.IsDroneFallback,
			d.Aggression, d.Caution, d.CohesionWeight, d.DisengageHPPct,
			d.EngagementRangeMult, d.FlankAngleDeg, d.SpacingPx,
			d.TargetPriority, d.TacticalManeuver, d.MacroObjective,
			macroTier, d.FormationShape, d.FormationPlacement,
			string(extraRaw), d.IsEnabled, d.DoctrineID).Scan(&id)
	} else {
		err = Conn.QueryRow(`
			INSERT INTO public.spa_catalog_doctrines (
				slug, display_name, description, brain_layer, min_rank_order, is_ensign_default, is_drone_fallback,
				aggression, caution, cohesion_weight, disengage_hp_pct,
				engagement_range_mult, flank_angle_deg, spacing_px,
				target_priority, tactical_maneuver, macro_objective, macro_resource_tier,
				formation_shape, formation_placement, extra_params, is_enabled, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22,NOW())
			RETURNING doctrine_id
		`, d.Slug, d.DisplayName, d.Description, d.BrainLayer, d.MinRankOrder, d.IsEnsignDefault, d.IsDroneFallback,
			d.Aggression, d.Caution, d.CohesionWeight, d.DisengageHPPct,
			d.EngagementRangeMult, d.FlankAngleDeg, d.SpacingPx,
			d.TargetPriority, d.TacticalManeuver, d.MacroObjective, macroTier,
			d.FormationShape, d.FormationPlacement, string(extraRaw), d.IsEnabled).Scan(&id)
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

func normalizeFleetCommanderConfigForSave(src *models.FleetCommanderConfig) string {
	if src == nil {
		return "{}"
	}
	cp := models.CloneFleetCommanderConfig(src)
	if cp.FlagshipOverrides != nil && cp.FlagshipOverrides.ProjType != nil {
		pt := strings.ToLower(strings.TrimSpace(*cp.FlagshipOverrides.ProjType))
		cp.FlagshipOverrides.ProjType = &pt
	}
	if cp.DeployProfile != nil {
		dp := models.NormalizeAIDeployProfile(*cp.DeployProfile)
		cp.DeployProfile = &dp
	}
	if cp.FlagshipNavConfig != nil {
		nav := models.NormalizeAIFlagshipNavConfig(*cp.FlagshipNavConfig)
		cp.FlagshipNavConfig = &nav
	}
	if len(cp.Squads) > 0 {
		for i := range cp.Squads {
			if !models.IsValidSPASquadFormation(cp.Squads[i].Formation) {
				cp.Squads[i].Formation = "none"
			}
			doc, ref := models.NormalizeSPASquadDoctrine(cp.Squads[i].Doctrine, cp.Squads[i].DoctrineTargetRef)
			cp.Squads[i].Doctrine = doc
			cp.Squads[i].DoctrineTargetRef = ref
		}
	}
	raw, err := json.Marshal(cp)
	if err != nil || len(raw) == 0 || !json.Valid(raw) {
		return "{}"
	}
	return string(raw)
}

func upsertPilotWithKitInTx(tx *sql.Tx, p *models.PilotProfile) (int, error) {
	p.Slug = strings.TrimSpace(p.Slug)
	p.Name = strings.TrimSpace(p.Name)
	p.RankSlug = strings.TrimSpace(p.RankSlug)
	if p.Slug == "" || p.Name == "" || p.RankSlug == "" {
		return 0, fmt.Errorf("pilot slug, name, and rankSlug are required")
	}

	// Validate rank-driven kit rules (allowed doctrine layers, skills cap <= 4, zero perks on Fleet Commanders)
	var rankAllowedRaw []byte
	if err := tx.QueryRow(`
		SELECT COALESCE(allowed_doctrine_layers, '["base_loop"]'::jsonb)
		  FROM public.spa_pilot_ranks
		 WHERE rank_slug = $1
	`, p.RankSlug).Scan(&rankAllowedRaw); err != nil {
		return 0, fmt.Errorf("unknown rankSlug %q: %w", p.RankSlug, err)
	}
	var allowedLayers []string
	_ = json.Unmarshal(rankAllowedRaw, &allowedLayers)
	allowedSet := make(map[string]bool, len(allowedLayers))
	for _, l := range allowedLayers {
		allowedSet[l] = true
	}

	// Count unique skills (max 4 per pilot)
	uniqueSkills := 0
	seenSkillPre := make(map[int]bool, len(p.SkillIDs))
	for _, id := range p.SkillIDs {
		if id > 0 && !seenSkillPre[id] {
			seenSkillPre[id] = true
			uniqueSkills++
		}
	}
	if uniqueSkills > 4 {
		return 0, fmt.Errorf("pilot %s cannot equip more than 4 skills (got %d)", p.Slug, uniqueSkills)
	}
	if p.IsFleetCommander {
		for _, id := range p.PerkIDs {
			if id > 0 {
				return 0, fmt.Errorf("fleet commander pilot %s cannot equip perks (uses Flagship Moveset overrides instead)", p.Slug)
			}
		}
		p.PerkIDs = []int{}
	}
	type equippedDocMeta struct {
		id               int
		slug             string
		layer            string
		macroObjective   string
		targetPriority   string
		tacticalManeuver string
	}
	equippedDocs := make([]equippedDocMeta, 0, len(p.DoctrineIDs))
	var selectedMacro *equippedDocMeta
	for _, docID := range p.DoctrineIDs {
		if docID <= 0 {
			continue
		}
		var meta equippedDocMeta
		meta.id = docID
		if err := tx.QueryRow(`
			SELECT slug, brain_layer, macro_objective, target_priority, tactical_maneuver
			  FROM public.spa_catalog_doctrines
			 WHERE doctrine_id = $1
		`, docID).Scan(&meta.slug, &meta.layer, &meta.macroObjective, &meta.targetPriority, &meta.tacticalManeuver); err != nil {
			return 0, fmt.Errorf("unknown doctrine %d for pilot %s: %w", docID, p.Slug, err)
		}
		if !allowedSet[meta.layer] {
			return 0, fmt.Errorf("rank %s cannot equip doctrine %d of layer %q", p.RankSlug, docID, meta.layer)
		}
		equippedDocs = append(equippedDocs, meta)
		if meta.layer == "macro" && selectedMacro == nil {
			mCopy := meta
			selectedMacro = &mCopy
		}
	}
	if selectedMacro != nil {
		for _, meta := range equippedDocs {
			if meta.layer == "targeting" && !models.IsTargetPriorityCompatibleWithMacro(selectedMacro.macroObjective, meta.targetPriority) {
				return 0, fmt.Errorf(
					"targeting doctrine %q (%s) contradicts macro objective %q on pilot %s",
					meta.slug, meta.targetPriority, selectedMacro.macroObjective, p.Slug,
				)
			}
			if meta.layer == "tactical" && !models.IsTacticalManeuverCompatibleWithMacro(selectedMacro.macroObjective, meta.tacticalManeuver) {
				return 0, fmt.Errorf(
					"tactical doctrine %q (%s) contradicts macro objective %q on pilot %s",
					meta.slug, meta.tacticalManeuver, selectedMacro.macroObjective, p.Slug,
				)
			}
		}
	}
	if strings.TrimSpace(p.FactionSlug) == "" {
		p.FactionSlug = "independent"
	}
	if strings.TrimSpace(p.FormationPlacementPref) == "" {
		p.FormationPlacementPref = "center"
	}

	var prefUnit, auxUnit interface{}
	if s := strings.TrimSpace(p.PreferredUnitClass); s != "" {
		prefUnit = s
	}
	if s := strings.TrimSpace(p.CommandShipAuxUnitClass); s != "" {
		auxUnit = s
	}

	portraitFramingStr := strings.TrimSpace(string(p.PortraitFraming))
	if portraitFramingStr == "" || !json.Valid([]byte(portraitFramingStr)) {
		portraitFramingStr = "{}"
	}

	var kitID sql.NullInt64
	if p.CosmeticKitID > 0 {
		kitID = sql.NullInt64{Int64: int64(p.CosmeticKitID), Valid: true}
	}
	fcConfigStr := normalizeFleetCommanderConfigForSave(p.FleetCommanderConfig)

	var pilotID int
	var err error
	if p.PilotID > 0 {
		// Clear kit join rows first before updating pilot row so rank demotion + new kit works atomically
		if _, err = tx.Exec(`DELETE FROM public.spa_pilot_kit_doctrines WHERE pilot_id = $1`, p.PilotID); err != nil {
			return 0, fmt.Errorf("clear kit doctrines: %w", err)
		}
		if _, err = tx.Exec(`DELETE FROM public.spa_pilot_kit_skills WHERE pilot_id = $1`, p.PilotID); err != nil {
			return 0, fmt.Errorf("clear kit skills: %w", err)
		}
		if _, err = tx.Exec(`DELETE FROM public.spa_pilot_kit_perks WHERE pilot_id = $1`, p.PilotID); err != nil {
			return 0, fmt.Errorf("clear kit perks: %w", err)
		}
		err = tx.QueryRow(`
			UPDATE public.spa_pilots SET
				slug = $1, lore_character_group = $2, name = $3, callsign = $4, bio = $5,
				faction_slug = $6, rank_slug = $7, preferred_unit_class = $8,
				formation_placement_pref = $9, command_ship_aux_cap = $10,
				command_ship_aux_unit_class = $11, portrait_asset_key = $12,
				portrait_framing_json = $13::jsonb,
				background_asset_key = $14, card_frame_color = $15, card_rail_color = $16,
				comms_pack_key = $17, is_starter = $18, is_enabled = $19, cosmetic_kit_id = $20,
				is_fleet_commander = $21, fleet_commander_config = $22::jsonb, updated_at = NOW()
			 WHERE pilot_id = $23
			 RETURNING pilot_id
		`, p.Slug, strings.TrimSpace(p.LoreCharacterGroup), p.Name, strings.TrimSpace(p.Callsign), p.Bio,
			strings.TrimSpace(p.FactionSlug), p.RankSlug, prefUnit,
			strings.TrimSpace(p.FormationPlacementPref), p.CommandShipAuxCap,
			auxUnit, strings.TrimSpace(p.PortraitAssetKey), portraitFramingStr,
			strings.TrimSpace(p.BackgroundAssetKey), strings.TrimSpace(p.CardFrameColor), strings.TrimSpace(p.CardRailColor),
			strings.TrimSpace(p.CommsPackKey), p.IsStarter, p.IsEnabled, kitID,
			p.IsFleetCommander, fcConfigStr, p.PilotID).Scan(&pilotID)
	} else {
		err = tx.QueryRow(`
			INSERT INTO public.spa_pilots (
				slug, lore_character_group, name, callsign, bio, faction_slug,
				rank_slug, preferred_unit_class, formation_placement_pref,
				command_ship_aux_cap, command_ship_aux_unit_class,
				portrait_asset_key, portrait_framing_json, background_asset_key, card_frame_color, card_rail_color,
				comms_pack_key, is_starter, is_enabled, cosmetic_kit_id,
				is_fleet_commander, fleet_commander_config, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,NOW())
			RETURNING pilot_id
		`, p.Slug, strings.TrimSpace(p.LoreCharacterGroup), p.Name, strings.TrimSpace(p.Callsign), p.Bio,
			strings.TrimSpace(p.FactionSlug), p.RankSlug, prefUnit,
			strings.TrimSpace(p.FormationPlacementPref), p.CommandShipAuxCap,
			auxUnit, strings.TrimSpace(p.PortraitAssetKey), portraitFramingStr,
			strings.TrimSpace(p.BackgroundAssetKey), strings.TrimSpace(p.CardFrameColor), strings.TrimSpace(p.CardRailColor),
			strings.TrimSpace(p.CommsPackKey), p.IsStarter, p.IsEnabled, kitID,
			p.IsFleetCommander, fcConfigStr).Scan(&pilotID)
	}
	if err != nil {
		return 0, fmt.Errorf("upsert spa_pilots (%s): %w", p.Slug, err)
	}

	// Re-insert ordered kit bindings (DB triggers enforce min_rank_order <= pilot.rank_order)
	seenDoc := make(map[int]bool, len(p.DoctrineIDs))
	for i, docID := range p.DoctrineIDs {
		if docID <= 0 || seenDoc[docID] {
			continue
		}
		seenDoc[docID] = true
		if _, err := tx.Exec(`
			INSERT INTO public.spa_pilot_kit_doctrines (pilot_id, doctrine_id, slot_order)
			VALUES ($1, $2, $3)
		`, pilotID, docID, i); err != nil {
			return 0, fmt.Errorf("bind doctrine %d to pilot %s: %w", docID, p.Slug, err)
		}
	}

	seenSkill := make(map[int]bool, len(p.SkillIDs))
	for i, skID := range p.SkillIDs {
		if skID <= 0 || seenSkill[skID] {
			continue
		}
		seenSkill[skID] = true
		if _, err := tx.Exec(`
			INSERT INTO public.spa_pilot_kit_skills (pilot_id, skill_id, slot_order)
			VALUES ($1, $2, $3)
		`, pilotID, skID, i); err != nil {
			return 0, fmt.Errorf("bind skill %d to pilot %s: %w", skID, p.Slug, err)
		}
	}

	seenPerk := make(map[int]bool, len(p.PerkIDs))
	for i, pkID := range p.PerkIDs {
		if pkID <= 0 || seenPerk[pkID] {
			continue
		}
		seenPerk[pkID] = true
		if _, err := tx.Exec(`
			INSERT INTO public.spa_pilot_kit_perks (pilot_id, perk_id, slot_order)
			VALUES ($1, $2, $3)
		`, pilotID, pkID, i); err != nil {
			return 0, fmt.Errorf("bind perk %d to pilot %s: %w", pkID, p.Slug, err)
		}
	}

	return pilotID, nil
}

// UpsertPilotWithKit transactionally saves a pilot definition and all its tier-gated kit bindings.
func UpsertPilotWithKit(p *models.PilotProfile) (int, error) {
	if Conn == nil {
		return 0, fmt.Errorf("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return 0, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	pilotID, err := upsertPilotWithKitInTx(tx, p)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, fmt.Errorf("commit pilot tx: %w", err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return pilotID, err
	}
	return pilotID, nil
}

// UpsertPilotWithKitAndCosmetic atomically creates/updates an inline signature cosmetic kit
// (when inlineKit != nil), binds its ID to the pilot, saves the pilot + doctrine/skill/perk kit,
// and reloads both SPACache cosmetic kits and the PilotCatalog cache.
func UpsertPilotWithKitAndCosmetic(p *models.PilotProfile, inlineKit *models.SPACosmeticKit) (int, *models.SPACosmeticKit, error) {
	if Conn == nil {
		return 0, nil, fmt.Errorf("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return 0, nil, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	var savedKit *models.SPACosmeticKit
	if inlineKit != nil {
		kitPayload := *inlineKit
		if strings.TrimSpace(kitPayload.Slug) == "" && strings.TrimSpace(p.Slug) != "" {
			kitPayload.Slug = strings.TrimSpace(strings.ToLower(p.Slug)) + "_kit"
		}
		if strings.TrimSpace(kitPayload.DisplayName) == "" {
			if strings.TrimSpace(p.Name) != "" {
				kitPayload.DisplayName = strings.TrimSpace(p.Name) + " Signature Kit"
			} else {
				kitPayload.DisplayName = kitPayload.Slug
			}
		}
		targetKitID := kitPayload.ID
		if targetKitID <= 0 && p.CosmeticKitID > 0 {
			targetKitID = p.CosmeticKitID
		}
		var persisted models.SPACosmeticKit
		if targetKitID > 0 {
			kitPayload.IsActive = true
			persisted, err = UpdateSPACosmeticKitTx(tx, targetKitID, kitPayload)
		} else {
			persisted, err = CreateSPACosmeticKitTx(tx, kitPayload)
		}
		if err != nil {
			return 0, nil, fmt.Errorf("upsert pilot cosmetic kit: %w", err)
		}
		p.CosmeticKitID = persisted.ID
		p.CosmeticKitWireID = persisted.WireID
		savedKit = &persisted
	}

	pilotID, err := upsertPilotWithKitInTx(tx, p)
	if err != nil {
		return 0, nil, err
	}
	if err := tx.Commit(); err != nil {
		return 0, nil, fmt.Errorf("commit pilot+cosmetic tx: %w", err)
	}
	if inlineKit != nil {
		if err := ReloadSPACosmeticKitsCache(); err != nil {
			return pilotID, savedKit, fmt.Errorf("saved pilot %d, but cosmetic kits cache reload failed: %w", pilotID, err)
		}
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return pilotID, savedKit, err
	}
	return pilotID, savedKit, nil
}

// DeletePilot deletes a pilot by ID (fails cleanly if slotted in a player fleet via FK RESTRICT).
func DeletePilot(pilotID int) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if _, err := Conn.Exec(`DELETE FROM public.spa_pilots WHERE pilot_id = $1`, pilotID); err != nil {
		return fmt.Errorf("delete spa_pilots: %w", err)
	}
	return ReloadPilotCatalogCache()
}

func upsertPilotEvoEdgeInTx(tx *sql.Tx, e *models.PilotEvoEdge) (int, error) {
	if e.SourcePilotID <= 0 || e.TargetPilotID <= 0 {
		return 0, fmt.Errorf("sourcePilotId and targetPilotId are required")
	}
	if e.SourcePilotID == e.TargetPilotID {
		return 0, fmt.Errorf("pilot cannot evolve into itself")
	}
	if e.DupeCost < 0 {
		return 0, fmt.Errorf("dupeCost must be >= 0")
	}
	costsRaw, err := json.Marshal(e.ResourceCosts)
	if err != nil || e.ResourceCosts == nil {
		costsRaw = []byte("{}")
	}

	var evoID int
	if e.EvoID > 0 {
		err = tx.QueryRow(`
			UPDATE public.spa_pilot_evo_trees SET
				source_pilot_id = $1, target_pilot_id = $2, dupe_cost = $3,
				resource_costs = $4::jsonb, updated_at = NOW()
			 WHERE evo_id = $5
			 RETURNING evo_id
		`, e.SourcePilotID, e.TargetPilotID, e.DupeCost, string(costsRaw), e.EvoID).Scan(&evoID)
	} else {
		err = tx.QueryRow(`
			INSERT INTO public.spa_pilot_evo_trees (
				source_pilot_id, target_pilot_id, dupe_cost, resource_costs, updated_at
			) VALUES ($1,$2,$3,$4::jsonb,NOW())
			ON CONFLICT (source_pilot_id) DO UPDATE SET
				target_pilot_id = EXCLUDED.target_pilot_id,
				dupe_cost       = EXCLUDED.dupe_cost,
				resource_costs  = EXCLUDED.resource_costs,
				updated_at      = NOW()
			RETURNING evo_id
		`, e.SourcePilotID, e.TargetPilotID, e.DupeCost, string(costsRaw)).Scan(&evoID)
	}
	if err != nil {
		return 0, fmt.Errorf("upsert spa_pilot_evo_trees: %w", err)
	}
	return evoID, nil
}

// UpsertPilotEvoEdge saves a linear evolution edge (DB trigger blocks grand_admiral & non-upward edges).
func UpsertPilotEvoEdge(e *models.PilotEvoEdge) (int, error) {
	if Conn == nil {
		return 0, fmt.Errorf("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return 0, fmt.Errorf("begin evo tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	evoID, err := upsertPilotEvoEdgeInTx(tx, e)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, fmt.Errorf("commit evo tx: %w", err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return evoID, err
	}
	return evoID, nil
}

// DeletePilotEvoEdge removes a linear evolution edge by evo_id.
func DeletePilotEvoEdge(evoID int) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if _, err := Conn.Exec(`DELETE FROM public.spa_pilot_evo_trees WHERE evo_id = $1`, evoID); err != nil {
		return fmt.Errorf("delete spa_pilot_evo_trees: %w", err)
	}
	return ReloadPilotCatalogCache()
}

// PilotBatchEvoInput allows linking either existing pilot IDs or newly created slugs inside one transaction.
type PilotBatchEvoInput struct {
	EvoID         int            `json:"evoId,omitempty"`
	SourcePilotID int            `json:"sourcePilotId,omitempty"`
	TargetPilotID int            `json:"targetPilotId,omitempty"`
	SourceSlug    string         `json:"sourceSlug,omitempty"`
	TargetSlug    string         `json:"targetSlug,omitempty"`
	DupeCost      int            `json:"dupeCost"`
	ResourceCosts map[string]int `json:"resourceCosts"`
}

// SavePilotBatchTx creates/updates an entire set of pilots (e.g., a 5-rank squad) and their
// linear evolution tree inside a single atomic PostgreSQL transaction.
func SavePilotBatchTx(pilots []models.PilotProfile, evoEdges []PilotBatchEvoInput) ([]int, []int, error) {
	if Conn == nil {
		return nil, nil, fmt.Errorf("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return nil, nil, fmt.Errorf("begin batch tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	slugToID := make(map[string]int, len(pilots))
	pilotIDs := make([]int, 0, len(pilots))
	for i := range pilots {
		p := pilots[i]
		id, err := upsertPilotWithKitInTx(tx, &p)
		if err != nil {
			return nil, nil, err
		}
		pilotIDs = append(pilotIDs, id)
		slugToID[p.Slug] = id
	}

	resolveSlug := func(slug string) (int, error) {
		slug = strings.TrimSpace(slug)
		if id, ok := slugToID[slug]; ok {
			return id, nil
		}
		var id int
		if err := tx.QueryRow(`SELECT pilot_id FROM public.spa_pilots WHERE slug = $1`, slug).Scan(&id); err != nil {
			return 0, fmt.Errorf("unknown pilot slug %q: %w", slug, err)
		}
		return id, nil
	}

	evoIDs := make([]int, 0, len(evoEdges))
	for _, edgeIn := range evoEdges {
		srcID := edgeIn.SourcePilotID
		tgtID := edgeIn.TargetPilotID
		if srcID <= 0 && strings.TrimSpace(edgeIn.SourceSlug) != "" {
			if srcID, err = resolveSlug(edgeIn.SourceSlug); err != nil {
				return nil, nil, err
			}
		}
		if tgtID <= 0 && strings.TrimSpace(edgeIn.TargetSlug) != "" {
			if tgtID, err = resolveSlug(edgeIn.TargetSlug); err != nil {
				return nil, nil, err
			}
		}
		edge := models.PilotEvoEdge{
			EvoID:         edgeIn.EvoID,
			SourcePilotID: srcID,
			TargetPilotID: tgtID,
			DupeCost:      edgeIn.DupeCost,
			ResourceCosts: edgeIn.ResourceCosts,
		}
		eid, err := upsertPilotEvoEdgeInTx(tx, &edge)
		if err != nil {
			return nil, nil, err
		}
		evoIDs = append(evoIDs, eid)
	}

	if err := tx.Commit(); err != nil {
		return nil, nil, fmt.Errorf("commit batch tx: %w", err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return pilotIDs, evoIDs, err
	}
	return pilotIDs, evoIDs, nil
}

// ValidatePlayerFleetPilots enforces 100% DB-driven 41-slot fleet composition rules against spa_pilot_ranks:
//   - Dedicated Flagship sentinel slot (0,0,0): restricted to Fleet Commander pilots (is_fleet_commander = true, any rank) on 'flagship'
//   - Standard 40-slot AI fleet (2 battalions x 4 squads x 5 ships):
//     - Zero duplicate pilot_ids across all 41 slots
//     - Fleet Commanders may flex-slot into regular battalion bays under their rank's standard caps & rules
//     - Exact per-squad, per-battalion, and per-fleet caps from spa_pilot_ranks (0 or nil = unlimited)
//     - Shared AI Admiral-tier caps across standard fleet slots
//     - Command Ship hulls strictly locked to ranks with can_pilot_command_ship = true
//     - Base/Flagship hulls rejected from battalions 1..2
//
// Returns *models.FleetValidationError containing both fleet-level and per-slot errors when invalid.
func ValidatePlayerFleetPilots(
	slots []models.PlayerFleetPilotSlot,
	cat models.PilotCatalogSnapshot,
	units map[string]models.SPAUnitConfig,
) error {
	valErr := &models.FleetValidationError{
		FleetErrors: make([]string, 0),
		SlotErrors:  make([]models.FleetSlotValidationError, 0),
	}
	addSlotErr := func(s models.PlayerFleetPilotSlot, reason string) {
		valErr.SlotErrors = append(valErr.SlotErrors, models.FleetSlotValidationError{
			BattalionIndex: s.BattalionIndex,
			SquadSlot:      s.SquadSlot,
			ShipIndex:      s.ShipIndex,
			Reason:         reason,
		})
	}
	addFleetErr := func(reason string) {
		valErr.FleetErrors = append(valErr.FleetErrors, reason)
	}

	if len(slots) > 41 {
		addFleetErr(fmt.Sprintf("fleet cannot exceed 41 pilot slots (40 fleet + 1 flagship; got %d)", len(slots)))
	}

	type posKey struct {
		b int16
		q int16
		s int16
	}
	type squadRankKey struct {
		b    int16
		q    int16
		rank string
	}
	type battRankKey struct {
		b    int16
		rank string
	}
	type squadKey struct {
		b int16
		q int16
	}

	seenPos := make(map[posKey]bool, len(slots))
	pilotSlots := make(map[int][]models.PlayerFleetPilotSlot, len(slots))
	squadRankSlots := make(map[squadRankKey][]models.PlayerFleetPilotSlot)
	battRankSlots := make(map[battRankKey][]models.PlayerFleetPilotSlot)
	fleetRankSlots := make(map[string][]models.PlayerFleetPilotSlot)
	admSquadSlots := make(map[squadKey][]models.PlayerFleetPilotSlot)
	admBattSlots := make(map[int16][]models.PlayerFleetPilotSlot)
	admFleetSlots := make([]models.PlayerFleetPilotSlot, 0)

	// Compute shared AI Admiral-tier caps dynamically from spa_pilot_ranks (zero hardcoded constants)
	var admSquadCap, admBattCap, admFleetCap int16
	for _, r := range cat.RanksOrdered {
		if !r.IsAdmiralTier || r.IsFlagshipOnly {
			continue
		}
		if r.MaxPerSquad > admSquadCap {
			admSquadCap = r.MaxPerSquad
		}
		if r.MaxPerBattalion != nil && *r.MaxPerBattalion > admBattCap {
			admBattCap = *r.MaxPerBattalion
		}
		if r.MaxPerFleet != nil && *r.MaxPerFleet > admFleetCap {
			admFleetCap = *r.MaxPerFleet
		}
	}

	for _, slot := range slots {
		isFlagship := slot.IsFlagshipSlot()
		if !isFlagship {
			if slot.BattalionIndex < 1 || slot.BattalionIndex > 2 {
				addSlotErr(slot, fmt.Sprintf("invalid battalionIndex %d (must be 1..2, or 0 for Flagship)", slot.BattalionIndex))
				continue
			}
			if slot.SquadSlot < 1 || slot.SquadSlot > 4 {
				addSlotErr(slot, fmt.Sprintf("invalid squadSlot %d (must be 1..4)", slot.SquadSlot))
				continue
			}
			if slot.ShipIndex < 0 || slot.ShipIndex > 4 {
				addSlotErr(slot, fmt.Sprintf("invalid shipIndex %d (must be 0..4)", slot.ShipIndex))
				continue
			}
		}

		pk := posKey{b: slot.BattalionIndex, q: slot.SquadSlot, s: slot.ShipIndex}
		if seenPos[pk] {
			addSlotErr(slot, fmt.Sprintf("duplicate fleet position B%d-S%d-Ship%d", pk.b, pk.q, pk.s+1))
			continue
		}
		seenPos[pk] = true

		pilotSlots[slot.PilotID] = append(pilotSlots[slot.PilotID], slot)

		unitCfg, unitOK := units[slot.UnitClass]
		if !unitOK || !unitCfg.IsEnabled {
			addSlotErr(slot, fmt.Sprintf("invalid or disabled unit_class %q", slot.UnitClass))
			continue
		}

		pilot, pilotOK := cat.PilotsByID[slot.PilotID]
		if !pilotOK || !pilot.IsEnabled {
			addSlotErr(slot, fmt.Sprintf("unknown or disabled pilot_id %d", slot.PilotID))
			continue
		}
		rank, rankOK := cat.RanksBySlug[pilot.RankSlug]
		if !rankOK {
			addSlotErr(slot, fmt.Sprintf("pilot %d references unknown rank %q", pilot.PilotID, pilot.RankSlug))
			continue
		}

		if isFlagship {
			if slot.UnitClass != "flagship" {
				addSlotErr(slot, fmt.Sprintf("Flagship slot requires unit_class 'flagship' (got %q)", slot.UnitClass))
			}
			if !pilot.IsFleetCommander {
				addSlotErr(slot, fmt.Sprintf("Flagship slot requires a Fleet Commander pilot (got %s)", pilot.Name))
			}
			continue
		}

		// Standard 40-slot battalion fleet rules (Fleet Commanders may flex-slot here under their rank's caps)
		if unitCfg.IsBase || slot.UnitClass == "flagship" {
			addSlotErr(slot, fmt.Sprintf("base or flagship hull %q cannot be slotted into a battalion squad", slot.UnitClass))
		}
		if unitCfg.IsCommandShip && !rank.CanPilotCommandShip {
			addSlotErr(slot, fmt.Sprintf("Command Ship %q requires an Admiral-tier pilot (got %s)", slot.UnitClass, rank.DisplayName))
		}

		srk := squadRankKey{b: pk.b, q: pk.q, rank: rank.RankSlug}
		squadRankSlots[srk] = append(squadRankSlots[srk], slot)

		brk := battRankKey{b: pk.b, rank: rank.RankSlug}
		battRankSlots[brk] = append(battRankSlots[brk], slot)

		fleetRankSlots[rank.RankSlug] = append(fleetRankSlots[rank.RankSlug], slot)

		if rank.IsAdmiralTier {
			sk := squadKey{b: pk.b, q: pk.q}
			admSquadSlots[sk] = append(admSquadSlots[sk], slot)
			admBattSlots[pk.b] = append(admBattSlots[pk.b], slot)
			admFleetSlots = append(admFleetSlots, slot)
		}
	}

	// Duplicate pilot_id across all 41 slots
	for pilotID, list := range pilotSlots {
		if len(list) > 1 {
			msg := fmt.Sprintf("duplicate pilot_id %d assigned to %d slots", pilotID, len(list))
			addFleetErr(msg)
			for _, s := range list {
				addSlotErr(s, "Duplicate pilot: already slotted elsewhere in fleet")
			}
		}
	}

	// Per-squad rank caps (max_per_squad == 0 means unlimited)
	for srk, list := range squadRankSlots {
		rank := cat.RanksBySlug[srk.rank]
		if rank.MaxPerSquad > 0 && len(list) > int(rank.MaxPerSquad) {
			msg := fmt.Sprintf("squad cap exceeded for %s in Battalion %d Squad %d (%d / max %d)",
				rank.DisplayName, srk.b, srk.q, len(list), rank.MaxPerSquad)
			addFleetErr(msg)
			for _, s := range list {
				addSlotErr(s, msg)
			}
		}
	}

	// Per-battalion rank caps (nil or <= 0 means unlimited)
	for brk, list := range battRankSlots {
		rank := cat.RanksBySlug[brk.rank]
		if rank.MaxPerBattalion != nil && *rank.MaxPerBattalion > 0 && len(list) > int(*rank.MaxPerBattalion) {
			msg := fmt.Sprintf("battalion cap exceeded for %s in Battalion %d (%d / max %d)",
				rank.DisplayName, brk.b, len(list), *rank.MaxPerBattalion)
			addFleetErr(msg)
			for _, s := range list {
				addSlotErr(s, msg)
			}
		}
	}

	// Per-fleet rank caps (nil or <= 0 means unlimited)
	for rankSlug, list := range fleetRankSlots {
		rank := cat.RanksBySlug[rankSlug]
		if rank.MaxPerFleet != nil && *rank.MaxPerFleet > 0 && len(list) > int(*rank.MaxPerFleet) {
			msg := fmt.Sprintf("fleet cap exceeded for %s (%d / max %d)",
				rank.DisplayName, len(list), *rank.MaxPerFleet)
			addFleetErr(msg)
			for _, s := range list {
				addSlotErr(s, msg)
			}
		}
	}

	// Shared AI Admiral-tier caps
	if admSquadCap > 0 {
		for sk, list := range admSquadSlots {
			if len(list) > int(admSquadCap) {
				msg := fmt.Sprintf("Admiral-tier squad cap exceeded in Battalion %d Squad %d (%d / max %d)",
					sk.b, sk.q, len(list), admSquadCap)
				addFleetErr(msg)
				for _, s := range list {
					addSlotErr(s, msg)
				}
			}
		}
	}
	if admBattCap > 0 {
		for bn, list := range admBattSlots {
			if len(list) > int(admBattCap) {
				msg := fmt.Sprintf("Admiral-tier battalion cap exceeded in Battalion %d (%d / max %d)",
					bn, len(list), admBattCap)
				addFleetErr(msg)
				for _, s := range list {
					addSlotErr(s, msg)
				}
			}
		}
	}
	if admFleetCap > 0 && len(admFleetSlots) > int(admFleetCap) {
		msg := fmt.Sprintf("Admiral-tier fleet cap exceeded (%d / max %d)", len(admFleetSlots), admFleetCap)
		addFleetErr(msg)
		for _, s := range admFleetSlots {
			addSlotErr(s, msg)
		}
	}

	if valErr.HasErrors() {
		return valErr
	}
	return nil
}

// SavePlayerFleetPilotsTx validates and atomically replaces a player's 40-slot fleet pilot roster.
func SavePlayerFleetPilotsTx(playerID int, slots []models.PlayerFleetPilotSlot) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if playerID <= 0 {
		return fmt.Errorf("invalid playerId")
	}

	snap := SnapshotSPAConfig()
	if err := ValidatePlayerFleetPilots(slots, snap.PilotCatalog, snap.Units); err != nil {
		return err
	}

	tx, err := Conn.Begin()
	if err != nil {
		return fmt.Errorf("begin fleet pilots tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	requiredPilotIDs := make([]int, 0, len(slots))
	for _, s := range slots {
		if s.PilotID > 0 {
			requiredPilotIDs = append(requiredPilotIDs, s.PilotID)
		}
	}
	if err := verifyPlayerOwnsPilotsWithQuery(tx, playerID, requiredPilotIDs, snap.PilotCatalog); err != nil {
		return err
	}

	if _, err := tx.Exec(`DELETE FROM public.spa_player_fleet_pilots WHERE player_id = $1`, playerID); err != nil {
		return fmt.Errorf("clear player fleet pilots: %w", err)
	}

	for _, s := range slots {
		if _, err := tx.Exec(`
			INSERT INTO public.spa_player_fleet_pilots (
				player_id, battalion_index, squad_slot, ship_index, unit_class, pilot_id, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,NOW())
		`, playerID, s.BattalionIndex, s.SquadSlot, s.ShipIndex, s.UnitClass, s.PilotID); err != nil {
			return fmt.Errorf("insert fleet pilot slot B%d-S%d-Ship%d: %w",
				s.BattalionIndex, s.SquadSlot, s.ShipIndex+1, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit fleet pilots tx: %w", err)
	}
	return nil
}
