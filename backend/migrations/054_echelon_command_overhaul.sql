-- ============================================================================
-- Migration 054: Pilot & Echelon Command System Overhaul + Grand Admiral Flagship Slot
-- ============================================================================
-- Idempotent & non-destructive (one-shot fleet/kit cleanup guarded by
-- public.spa_one_shot_migrations):
--   1. spa_pilot_ranks: add command_scope, allowed_doctrine_layers (JSONB),
--      is_flagship_only; relax max_per_squad to allow 0 (unlimited); update all
--      6 ranks to the Echelon Command Matrix + decoupled Grand Admiral Flagship.
--   2. spa_catalog_doctrines: add macro_resource_tier (0..3), migrate
--      macro_objective to the unified 8-objective pool, normalize min_rank_order,
--      and seed the 8 unified macros + 3 squad-cohesive base loops.
--   3. spa_catalog_skills: migrate on_flagship_threatened ->
--      on_flagship_hull_critical and expand trigger_type to the 19-trigger catalog.
--   4. spa_player_fleet_pilots: allow sentinel Flagship slot (0, 0, 0) alongside
--      the 40-slot fleet (1..2, 1..4, 0..4) under UNIQUE (player_id, pilot_id).
--   5. Update DB integrity triggers for Flagship slot, multi-layer doctrine
--      eligibility, Grand Admiral 3-perk cap, and unlimited (0) caps.
--   6. Guarded one-shot deterministic cleanup of incompatible pilot kits and
--      excess/conflicting rows in spa_player_fleet_pilots.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. spa_pilot_ranks: Echelon Command Scope, Multi-Layer Doctrines & Flagship Split
-- ============================================================================
ALTER TABLE public.spa_pilot_ranks
    DROP CONSTRAINT IF EXISTS spa_pilot_ranks_max_per_squad_check,
    DROP CONSTRAINT IF EXISTS spa_pilot_ranks_max_per_battalion_check,
    DROP CONSTRAINT IF EXISTS spa_pilot_ranks_max_per_fleet_check;

ALTER TABLE public.spa_pilot_ranks
    ADD CONSTRAINT spa_pilot_ranks_max_per_squad_check
        CHECK (max_per_squad >= 0 AND max_per_squad <= 5),
    ADD CONSTRAINT spa_pilot_ranks_max_per_battalion_check
        CHECK (max_per_battalion IS NULL OR max_per_battalion >= 0),
    ADD CONSTRAINT spa_pilot_ranks_max_per_fleet_check
        CHECK (max_per_fleet IS NULL OR max_per_fleet >= 0);

ALTER TABLE public.spa_pilot_ranks
    ADD COLUMN IF NOT EXISTS command_scope VARCHAR(32) NOT NULL DEFAULT 'self',
    ADD COLUMN IF NOT EXISTS allowed_doctrine_layers JSONB NOT NULL DEFAULT '["base_loop"]'::jsonb,
    ADD COLUMN IF NOT EXISTS is_flagship_only BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.spa_pilot_ranks
    DROP CONSTRAINT IF EXISTS spa_pilot_ranks_command_scope_check,
    DROP CONSTRAINT IF EXISTS spa_pilot_ranks_allowed_doctrine_layers_check;

ALTER TABLE public.spa_pilot_ranks
    ADD CONSTRAINT spa_pilot_ranks_command_scope_check
        CHECK (command_scope IN ('flagship', 'fleet', 'battalion', 'squad', 'squad_fallback', 'self')),
    ADD CONSTRAINT spa_pilot_ranks_allowed_doctrine_layers_check
        CHECK (jsonb_typeof(allowed_doctrine_layers) = 'array');

-- Grand Admiral: dedicated player-controlled Flagship slot (no AI doctrines, decoupled from AI Admiral cap)
UPDATE public.spa_pilot_ranks
   SET command_scope           = 'flagship',
       allowed_doctrine_layers = '[]'::jsonb,
       is_flagship_only        = TRUE,
       is_admiral_tier         = FALSE,
       can_pilot_command_ship  = FALSE,
       can_evolve_into         = FALSE,
       max_per_squad           = 1,
       max_per_battalion       = NULL,
       max_per_fleet           = 1,
       updated_at              = NOW()
 WHERE rank_slug = 'grand_admiral';

-- Admiral: 1/1/1 AI Fleet Commander (Command Ship + own flagship squad macro + fleet_perks)
UPDATE public.spa_pilot_ranks
   SET command_scope           = 'fleet',
       allowed_doctrine_layers = '["macro", "base_loop"]'::jsonb,
       is_flagship_only        = FALSE,
       is_admiral_tier         = TRUE,
       can_pilot_command_ship  = TRUE,
       max_per_squad           = 1,
       max_per_battalion       = 1,
       max_per_fleet           = 1,
       updated_at              = NOW()
 WHERE rank_slug = 'admiral';

-- Captain: 1/1/2 Battalion Officer (battalion perks + fallback formation/targeting/tactical, NO macro)
UPDATE public.spa_pilot_ranks
   SET command_scope           = 'battalion',
       allowed_doctrine_layers = '["formation", "targeting", "tactical", "base_loop"]'::jsonb,
       is_flagship_only        = FALSE,
       is_admiral_tier         = FALSE,
       can_pilot_command_ship  = FALSE,
       max_per_squad           = 1,
       max_per_battalion       = 1,
       max_per_fleet           = 2,
       updated_at              = NOW()
 WHERE rank_slug = 'captain';

-- Commander: 1/4/8 Squad Officer (macro + formation + targeting + tactical + base_loop; fleet_perk link)
UPDATE public.spa_pilot_ranks
   SET command_scope           = 'squad',
       allowed_doctrine_layers = '["macro", "formation", "targeting", "tactical", "base_loop"]'::jsonb,
       is_flagship_only        = FALSE,
       is_admiral_tier         = FALSE,
       can_pilot_command_ship  = FALSE,
       max_per_squad           = 1,
       max_per_battalion       = 4,
       max_per_fleet           = 8,
       updated_at              = NOW()
 WHERE rank_slug = 'commander';

-- Lieutenant: Unlimited (0 / NULL / NULL) dormant tactical fallback XO (NO macro)
UPDATE public.spa_pilot_ranks
   SET command_scope           = 'squad_fallback',
       allowed_doctrine_layers = '["formation", "targeting", "tactical", "base_loop"]'::jsonb,
       is_flagship_only        = FALSE,
       is_admiral_tier         = FALSE,
       can_pilot_command_ship  = FALSE,
       max_per_squad           = 0,
       max_per_battalion       = NULL,
       max_per_fleet           = NULL,
       updated_at              = NOW()
 WHERE rank_slug = 'lieutenant';

-- Ensign: Unlimited (0 / NULL / NULL) personal base_loop only
UPDATE public.spa_pilot_ranks
   SET command_scope           = 'self',
       allowed_doctrine_layers = '["base_loop"]'::jsonb,
       is_flagship_only        = FALSE,
       is_admiral_tier         = FALSE,
       can_pilot_command_ship  = FALSE,
       max_per_squad           = 0,
       max_per_battalion       = NULL,
       max_per_fleet           = NULL,
       updated_at              = NOW()
 WHERE rank_slug = 'ensign';

-- ============================================================================
-- 2. spa_catalog_doctrines: Unified 8-Objective Macro Pool & 3 Base Loops
-- ============================================================================
ALTER TABLE public.spa_catalog_doctrines
    ADD COLUMN IF NOT EXISTS macro_resource_tier SMALLINT NULL;

ALTER TABLE public.spa_catalog_doctrines
    DROP CONSTRAINT IF EXISTS spa_catalog_doctrines_macro_resource_tier_check,
    DROP CONSTRAINT IF EXISTS spa_catalog_doctrines_macro_objective_check;

ALTER TABLE public.spa_catalog_doctrines
    ADD CONSTRAINT spa_catalog_doctrines_macro_resource_tier_check
        CHECK (macro_resource_tier IS NULL OR (macro_resource_tier >= 0 AND macro_resource_tier <= 3));

-- Migrate legacy macro_objective enum values to the unified 8-objective catalog
UPDATE public.spa_catalog_doctrines
   SET macro_objective = CASE macro_objective
       WHEN 'home_defense'       THEN 'defend_ally_base'
       WHEN 'escort_convoy'      THEN 'defend_ally_harvesters'
       WHEN 'economic_harvest'   THEN 'defend_ally_harvesters'
       WHEN 'base_siege'         THEN 'attack_enemy_base'
       WHEN 'flagship_spearhead' THEN 'attack_enemy_flagship'
       WHEN 'cargo_raid'         THEN 'attack_enemy_harvesters'
       WHEN 'map_control'        THEN 'gatekeep_resource_node'
       WHEN 'balanced_skirmish'  THEN 'combat_skirmish'
       WHEN 'defend_ally_base'         THEN 'defend_ally_base'
       WHEN 'defend_ally_flagship'     THEN 'defend_ally_flagship'
       WHEN 'defend_ally_harvesters'   THEN 'defend_ally_harvesters'
       WHEN 'attack_enemy_base'        THEN 'attack_enemy_base'
       WHEN 'attack_enemy_flagship'    THEN 'attack_enemy_flagship'
       WHEN 'attack_enemy_harvesters'  THEN 'attack_enemy_harvesters'
       WHEN 'gatekeep_resource_node'   THEN 'gatekeep_resource_node'
       WHEN 'combat_skirmish'          THEN 'combat_skirmish'
       ELSE 'combat_skirmish'
   END,
   updated_at = NOW();

ALTER TABLE public.spa_catalog_doctrines
    ALTER COLUMN macro_objective SET DEFAULT 'combat_skirmish';

ALTER TABLE public.spa_catalog_doctrines
    ADD CONSTRAINT spa_catalog_doctrines_macro_objective_check
        CHECK (macro_objective IN (
            'defend_ally_base',
            'defend_ally_flagship',
            'defend_ally_harvesters',
            'attack_enemy_base',
            'attack_enemy_flagship',
            'attack_enemy_harvesters',
            'gatekeep_resource_node',
            'combat_skirmish'
        ));

-- Normalize min_rank_order so layer access follows the Echelon Command Matrix
-- (LT=2 for formation/targeting/tactical, CDR=3 for macro; rank allowed_doctrine_layers enforces exclusions)
UPDATE public.spa_catalog_doctrines
   SET min_rank_order = 2,
       updated_at     = NOW()
 WHERE is_ensign_default = FALSE
   AND is_drone_fallback = FALSE
   AND brain_layer IN ('formation', 'targeting', 'tactical')
   AND min_rank_order > 2;

UPDATE public.spa_catalog_doctrines
   SET min_rank_order = 3,
       updated_at     = NOW()
 WHERE is_ensign_default = FALSE
   AND is_drone_fallback = FALSE
   AND brain_layer = 'macro'
   AND min_rank_order > 3;

-- Seed the 8 Unified Macro Objectives (Commander & Admiral selectable)
INSERT INTO public.spa_catalog_doctrines (
    slug, display_name, description, brain_layer, min_rank_order,
    is_ensign_default, is_drone_fallback,
    aggression, caution, cohesion_weight, disengage_hp_pct, engagement_range_mult,
    flank_angle_deg, spacing_px, target_priority, tactical_maneuver,
    macro_objective, macro_resource_tier, formation_shape, formation_placement, is_enabled
) VALUES
    (
        'macro_defend_ally_base',
        'Defend Ally Base',
        'Hold defensive perimeter around the friendly Command Base and intercept siege threats.',
        'macro', 3, FALSE, FALSE,
        0.55, 0.55, 0.85, 0.15, 1.05,
        0.0, 72.0, 'ally_base_defense', 'screen_intercept',
        'defend_ally_base', NULL, 'none', 'anchor', TRUE
    ),
    (
        'macro_defend_ally_flagship',
        'Defend Ally Flagship',
        'Escort and screen the friendly Flagship, falling back to the friendly Command Base if the Flagship falls.',
        'macro', 3, FALSE, FALSE,
        0.60, 0.50, 0.85, 0.20, 1.00,
        0.0, 72.0, 'ally_base_defense', 'screen_intercept',
        'defend_ally_flagship', NULL, 'none', 'anchor', TRUE
    ),
    (
        'macro_defend_ally_harvesters',
        'Defend Ally Harvesters',
        'Patrol active extraction corridors and escort friendly Harvesters and Cargo Carriers.',
        'macro', 3, FALSE, FALSE,
        0.60, 0.55, 0.80, 0.20, 1.00,
        0.0, 74.0, 'ally_harvester_escort', 'screen_intercept',
        'defend_ally_harvesters', NULL, 'none', 'vanguard', TRUE
    ),
    (
        'macro_attack_enemy_base',
        'Attack Enemy Base',
        'Advance on and besiege the opposing faction''s Command Base.',
        'macro', 3, FALSE, FALSE,
        0.80, 0.25, 0.75, 0.10, 1.10,
        0.0, 72.0, 'enemy_base', 'hold_engage',
        'attack_enemy_base', NULL, 'none', 'center', TRUE
    ),
    (
        'macro_attack_enemy_flagship',
        'Attack Enemy Flagship',
        'Hunt and pressure the opposing Flagship across the arena.',
        'macro', 3, FALSE, FALSE,
        0.82, 0.30, 0.80, 0.15, 1.05,
        15.0, 70.0, 'flagship', 'brawl_dive',
        'attack_enemy_flagship', NULL, 'none', 'vanguard', TRUE
    ),
    (
        'macro_attack_enemy_harvesters',
        'Attack Enemy Harvesters',
        'Raid enemy Harvesters and Cargo Carriers to disrupt enemy resource income.',
        'macro', 3, FALSE, FALSE,
        0.78, 0.40, 0.65, 0.25, 1.05,
        25.0, 78.0, 'harvesters', 'flank_right',
        'attack_enemy_harvesters', NULL, 'none', 'vanguard', TRUE
    ),
    (
        'macro_gatekeep_resource_node',
        'Gatekeep Resource Node',
        'Contest and hold a Resource Node filtered by configured Resource Tier (0 = Any, 1..3 = Tier).',
        'macro', 3, FALSE, FALSE,
        0.65, 0.45, 0.80, 0.20, 1.05,
        0.0, 74.0, 'nearest_threat', 'hold_engage',
        'gatekeep_resource_node', 0, 'none', 'anchor', TRUE
    ),
    (
        'macro_combat_skirmish',
        'Combat Skirmish',
        'Actively seek out and intercept the nearest opposing combat squads.',
        'macro', 3, FALSE, FALSE,
        0.72, 0.40, 0.70, 0.20, 1.00,
        0.0, 72.0, 'nearest_threat', 'hold_engage',
        'combat_skirmish', NULL, 'none', 'center', TRUE
    )
ON CONFLICT (slug) DO NOTHING;

-- Seed the 3 Squad-Cohesive Unit-Dependent Base Loops (Harvester > Repair > Skirmish)
INSERT INTO public.spa_catalog_doctrines (
    slug, display_name, description, brain_layer, min_rank_order,
    is_ensign_default, is_drone_fallback,
    aggression, caution, cohesion_weight, disengage_hp_pct, engagement_range_mult,
    flank_angle_deg, spacing_px, target_priority, tactical_maneuver,
    macro_objective, macro_resource_tier, formation_shape, formation_placement, is_enabled
) VALUES
    (
        'harvester_loop',
        'Harvester Base Loop',
        'Squad-cohesive extraction loop (Priority 1): harvesters mine and return cargo while escorts and repair hulls prioritize protecting and repairing squad harvesters.',
        'base_loop', 1, FALSE, FALSE,
        0.25, 0.75, 0.65, 0.30, 0.95,
        0.0, 78.0, 'ally_harvester_escort', 'screen_intercept',
        'defend_ally_harvesters', NULL, 'none', 'rear', TRUE
    ),
    (
        'repair_loop',
        'Repair Base Loop',
        'Squad-cohesive triage loop (Priority 2): repair ships maintain standoff behind damaged allies while squadmates screen incoming threats.',
        'base_loop', 1, FALSE, FALSE,
        0.20, 0.75, 0.80, 0.30, 1.05,
        0.0, 76.0, 'ally_base_defense', 'kite_standoff',
        'defend_ally_base', NULL, 'none', 'rear', TRUE
    ),
    (
        'skirmish_nearest',
        'Skirmish Nearest Enemy',
        'Squad-cohesive combat loop (Priority 3): all-combat squads close with and engage the nearest hostile threats.',
        'base_loop', 1, FALSE, FALSE,
        0.72, 0.35, 0.65, 0.20, 1.00,
        0.0, 72.0, 'nearest_threat', 'hold_engage',
        'combat_skirmish', NULL, 'none', 'center', TRUE
    )
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- 3. spa_catalog_skills: 19-Trigger Server-Authoritative Telemetry Catalog
-- ============================================================================
ALTER TABLE public.spa_catalog_skills
    DROP CONSTRAINT IF EXISTS spa_catalog_skills_trigger_type_check;

UPDATE public.spa_catalog_skills
   SET trigger_type = 'on_flagship_hull_critical',
       updated_at   = NOW()
 WHERE trigger_type = 'on_flagship_threatened';

ALTER TABLE public.spa_catalog_skills
    ADD CONSTRAINT spa_catalog_skills_trigger_type_check
        CHECK (trigger_type IN (
            -- Group 1: Unit & Squad State Triggers (9)
            'on_cooldown',
            'on_spawn',
            'on_low_shield',
            'on_low_hull',
            'on_ally_low_hp',
            'on_enemy_in_range',
            'on_squad_engaged',
            'on_kill',
            'on_cargo_full',
            -- Group 2: Authoritative spa_room.go Telemetry Event Triggers (10)
            'on_quadrant_shield_broken',
            'on_base_under_attack',
            'on_flagship_hull_critical',
            'on_docking_under_fire',
            'on_harvester_wiped',
            'on_cargo_delivered',
            'on_cargo_stolen',
            'on_cargo_dropped',
            'on_first_5w_deployed',
            'on_resource_milestone'
        ));

-- ============================================================================
-- 4. spa_player_fleet_pilots: Dedicated Flagship Sentinel Slot (0, 0, 0)
-- ============================================================================
ALTER TABLE public.spa_player_fleet_pilots
    DROP CONSTRAINT IF EXISTS spa_player_fleet_pilots_battalion_index_check,
    DROP CONSTRAINT IF EXISTS spa_player_fleet_pilots_squad_slot_check,
    DROP CONSTRAINT IF EXISTS spa_player_fleet_pilots_ship_index_check,
    DROP CONSTRAINT IF EXISTS spa_player_fleet_pilots_slot_bounds_check;

ALTER TABLE public.spa_player_fleet_pilots
    ADD CONSTRAINT spa_player_fleet_pilots_slot_bounds_check
        CHECK (
            (battalion_index = 0 AND squad_slot = 0 AND ship_index = 0)
            OR
            (battalion_index BETWEEN 1 AND 2 AND squad_slot BETWEEN 1 AND 4 AND ship_index BETWEEN 0 AND 4)
        );

-- ============================================================================
-- 5. Updated Integrity Triggers (100% Data-Driven Against spa_pilot_ranks)
-- ============================================================================

-- 5a. Pilot row validation: allow preferred_unit_class = 'flagship' for flagship-only ranks
CREATE OR REPLACE FUNCTION public.fn_validate_spa_pilot()
RETURNS TRIGGER AS $$
DECLARE
    v_rank          RECORD;
    v_aux_is_base   BOOLEAN;
    v_pref_is_base  BOOLEAN;
    v_bad_count     INTEGER;
BEGIN
    SELECT rank_slug, rank_order, can_pilot_command_ship, can_evolve_into,
           is_flagship_only, allowed_doctrine_layers
      INTO v_rank
      FROM public.spa_pilot_ranks
     WHERE rank_slug = NEW.rank_slug;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown pilot rank_slug: %', NEW.rank_slug;
    END IF;

    -- Non-Command-Ship ranks cannot configure Command Ship auxiliaries
    IF NOT v_rank.can_pilot_command_ship
       AND (NEW.command_ship_aux_cap > 0 OR NEW.command_ship_aux_unit_class IS NOT NULL) THEN
        RAISE EXCEPTION 'Rank % cannot configure command_ship_aux_cap or command_ship_aux_unit_class', NEW.rank_slug;
    END IF;

    -- Preferred unit class cannot be a stationary base (flagship allowed for flagship-only ranks)
    IF NEW.preferred_unit_class IS NOT NULL THEN
        SELECT is_base INTO v_pref_is_base
          FROM public.spa_unit_configs
         WHERE unit_class = NEW.preferred_unit_class;
        IF COALESCE(v_pref_is_base, FALSE)
           AND NOT (v_rank.is_flagship_only AND NEW.preferred_unit_class = 'flagship') THEN
            RAISE EXCEPTION 'preferred_unit_class cannot reference a base hull: %', NEW.preferred_unit_class;
        END IF;
    END IF;

    IF NEW.command_ship_aux_unit_class IS NOT NULL THEN
        SELECT is_base INTO v_aux_is_base
          FROM public.spa_unit_configs
         WHERE unit_class = NEW.command_ship_aux_unit_class;
        IF COALESCE(v_aux_is_base, FALSE) THEN
            RAISE EXCEPTION 'command_ship_aux_unit_class cannot reference a base hull: %', NEW.command_ship_aux_unit_class;
        END IF;
    END IF;

    -- On rank change, ensure existing kit bindings and evolution edges remain valid
    IF TG_OP = 'UPDATE' AND NEW.rank_slug IS DISTINCT FROM OLD.rank_slug THEN
        SELECT COUNT(*) INTO v_bad_count
          FROM public.spa_pilot_kit_doctrines kd
          JOIN public.spa_catalog_doctrines d ON d.doctrine_id = kd.doctrine_id
         WHERE kd.pilot_id = NEW.pilot_id
           AND (
               d.min_rank_order > v_rank.rank_order
               OR NOT EXISTS (
                   SELECT 1
                     FROM jsonb_array_elements_text(v_rank.allowed_doctrine_layers) AS elem
                    WHERE elem = d.brain_layer
               )
           );
        IF v_bad_count > 0 THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: % equipped doctrine(s) are ineligible for that rank',
                NEW.pilot_id, NEW.rank_slug, v_bad_count;
        END IF;

        SELECT COUNT(*) INTO v_bad_count
          FROM public.spa_pilot_kit_skills ks
          JOIN public.spa_catalog_skills s ON s.skill_id = ks.skill_id
         WHERE ks.pilot_id = NEW.pilot_id AND s.min_rank_order > v_rank.rank_order;
        IF v_bad_count > 0 THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: % equipped skill(s) require a higher rank',
                NEW.pilot_id, NEW.rank_slug, v_bad_count;
        END IF;

        SELECT COUNT(*) INTO v_bad_count
          FROM public.spa_pilot_kit_perks kp
          JOIN public.spa_catalog_perks p ON p.perk_id = kp.perk_id
         WHERE kp.pilot_id = NEW.pilot_id AND p.min_rank_order > v_rank.rank_order;
        IF v_bad_count > 0 THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: % equipped perk(s) require a higher rank',
                NEW.pilot_id, NEW.rank_slug, v_bad_count;
        END IF;

        IF v_rank.is_flagship_only THEN
            SELECT COUNT(*) INTO v_bad_count
              FROM public.spa_pilot_kit_perks kp
             WHERE kp.pilot_id = NEW.pilot_id;
            IF v_bad_count > 3 THEN
                RAISE EXCEPTION 'Cannot change pilot % to flagship-only rank %: exceeds 3-perk cap (has %)',
                    NEW.pilot_id, NEW.rank_slug, v_bad_count;
            END IF;
        END IF;

        IF (NOT v_rank.can_evolve_into OR NEW.rank_slug = 'grand_admiral')
           AND EXISTS (SELECT 1 FROM public.spa_pilot_evo_trees WHERE target_pilot_id = NEW.pilot_id) THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: pilot is an evolution target',
                NEW.pilot_id, NEW.rank_slug;
        END IF;

        IF EXISTS (
            SELECT 1
              FROM public.spa_pilot_evo_trees e
              JOIN public.spa_pilots src ON src.pilot_id = e.source_pilot_id
              JOIN public.spa_pilot_ranks sr ON sr.rank_slug = src.rank_slug
             WHERE e.target_pilot_id = NEW.pilot_id
               AND v_rank.rank_order <= sr.rank_order
        ) THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: violates upward evolution rank order',
                NEW.pilot_id, NEW.rank_slug;
        END IF;

        IF EXISTS (
            SELECT 1
              FROM public.spa_pilot_evo_trees e
              JOIN public.spa_pilots tgt ON tgt.pilot_id = e.target_pilot_id
              JOIN public.spa_pilot_ranks tr ON tr.rank_slug = tgt.rank_slug
             WHERE e.source_pilot_id = NEW.pilot_id
               AND tr.rank_order <= v_rank.rank_order
        ) THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: violates upward evolution rank order',
                NEW.pilot_id, NEW.rank_slug;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 5b. Kit doctrine trigger: enforce rank min_rank_order AND allowed_doctrine_layers
CREATE OR REPLACE FUNCTION public.fn_validate_pilot_kit_doctrine()
RETURNS TRIGGER AS $$
DECLARE
    v_rank     RECORD;
    v_doctrine RECORD;
BEGIN
    SELECT r.rank_slug, r.rank_order, r.allowed_doctrine_layers
      INTO v_rank
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.pilot_id;

    SELECT min_rank_order, brain_layer
      INTO v_doctrine
      FROM public.spa_catalog_doctrines
     WHERE doctrine_id = NEW.doctrine_id;

    IF v_rank.rank_order < v_doctrine.min_rank_order THEN
        RAISE EXCEPTION 'Pilot % (rank_order %) cannot equip doctrine % (requires min_rank_order %)',
            NEW.pilot_id, v_rank.rank_order, NEW.doctrine_id, v_doctrine.min_rank_order;
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM jsonb_array_elements_text(v_rank.allowed_doctrine_layers) AS elem
         WHERE elem = v_doctrine.brain_layer
    ) THEN
        RAISE EXCEPTION 'Pilot % (rank %) cannot equip doctrine % of brain_layer %',
            NEW.pilot_id, v_rank.rank_slug, NEW.doctrine_id, v_doctrine.brain_layer;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 5c. Kit perk trigger: enforce min_rank_order AND max 3 perks for flagship-only ranks
CREATE OR REPLACE FUNCTION public.fn_validate_pilot_kit_perk()
RETURNS TRIGGER AS $$
DECLARE
    v_rank     RECORD;
    v_min_rank SMALLINT;
    v_cnt      INTEGER;
BEGIN
    SELECT r.rank_slug, r.rank_order, r.is_flagship_only
      INTO v_rank
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.pilot_id;

    SELECT min_rank_order INTO v_min_rank
      FROM public.spa_catalog_perks
     WHERE perk_id = NEW.perk_id;

    IF v_rank.rank_order < v_min_rank THEN
        RAISE EXCEPTION 'Pilot % (rank_order %) cannot equip perk % (requires min_rank_order %)',
            NEW.pilot_id, v_rank.rank_order, NEW.perk_id, v_min_rank;
    END IF;

    IF v_rank.is_flagship_only THEN
        SELECT COUNT(*) INTO v_cnt
          FROM public.spa_pilot_kit_perks kp
         WHERE kp.pilot_id = NEW.pilot_id
           AND kp.perk_id <> NEW.perk_id;
        IF v_cnt >= 3 THEN
            RAISE EXCEPTION 'Flagship-only pilot % (rank %) cannot equip more than 3 perks',
                NEW.pilot_id, v_rank.rank_slug;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 5d. Deferred fleet validation trigger: 40-slot echelon caps + Flagship sentinel (0,0,0)
CREATE OR REPLACE FUNCTION public.fn_validate_player_fleet_pilots()
RETURNS TRIGGER AS $$
DECLARE
    v_unit              RECORD;
    v_rank              RECORD;
    v_cnt               INTEGER;
    v_adm_squad_cap     SMALLINT;
    v_adm_battalion_cap SMALLINT;
    v_adm_fleet_cap     SMALLINT;
BEGIN
    -- Skip stale intermediate states superseded earlier in the same transaction
    IF NOT EXISTS (
        SELECT 1
          FROM public.spa_player_fleet_pilots fp
         WHERE fp.player_id = NEW.player_id
           AND fp.battalion_index = NEW.battalion_index
           AND fp.squad_slot = NEW.squad_slot
           AND fp.ship_index = NEW.ship_index
           AND fp.pilot_id = NEW.pilot_id
           AND fp.unit_class = NEW.unit_class
    ) THEN
        RETURN NULL;
    END IF;

    SELECT unit_class, is_base, is_command_ship
      INTO v_unit
      FROM public.spa_unit_configs
     WHERE unit_class = NEW.unit_class;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown unit_class: %', NEW.unit_class;
    END IF;

    SELECT r.rank_slug, r.max_per_squad, r.max_per_battalion, r.max_per_fleet,
           r.can_pilot_command_ship, r.is_admiral_tier, r.is_flagship_only
      INTO v_rank
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.pilot_id;

    -- Dedicated Flagship sentinel slot (0, 0, 0)
    IF NEW.battalion_index = 0 AND NEW.squad_slot = 0 AND NEW.ship_index = 0 THEN
        IF NEW.unit_class <> 'flagship' THEN
            RAISE EXCEPTION 'Flagship slot (0,0,0) requires unit_class flagship (got %)', NEW.unit_class;
        END IF;
        IF NOT v_rank.is_flagship_only THEN
            RAISE EXCEPTION 'Flagship slot (0,0,0) requires a flagship-only rank (got %)', v_rank.rank_slug;
        END IF;
        IF v_rank.max_per_fleet IS NOT NULL AND v_rank.max_per_fleet > 0 THEN
            SELECT COUNT(*) INTO v_cnt
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
             WHERE fp.player_id = NEW.player_id
               AND p.rank_slug = v_rank.rank_slug;
            IF v_cnt > v_rank.max_per_fleet THEN
                RAISE EXCEPTION 'Fleet cap exceeded for rank % (count %, max %)',
                    v_rank.rank_slug, v_cnt, v_rank.max_per_fleet;
            END IF;
        END IF;
        RETURN NULL;
    END IF;

    -- Standard 40-slot fleet validation (battalions 1..2)
    IF v_unit.is_base THEN
        RAISE EXCEPTION 'Base or Flagship hull % cannot be slotted into battalion %', NEW.unit_class, NEW.battalion_index;
    END IF;

    IF v_rank.is_flagship_only THEN
        RAISE EXCEPTION 'Flagship-only rank % cannot be slotted into battalion % squad %',
            v_rank.rank_slug, NEW.battalion_index, NEW.squad_slot;
    END IF;

    IF v_unit.is_command_ship AND NOT v_rank.can_pilot_command_ship THEN
        RAISE EXCEPTION 'Pilot % (rank %) cannot pilot Command Ship %',
            NEW.pilot_id, v_rank.rank_slug, NEW.unit_class;
    END IF;

    -- Exact rank caps from spa_pilot_ranks (0 or NULL = unlimited)
    IF v_rank.max_per_squad > 0 THEN
        SELECT COUNT(*) INTO v_cnt
          FROM public.spa_player_fleet_pilots fp
          JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
         WHERE fp.player_id = NEW.player_id
           AND fp.battalion_index = NEW.battalion_index
           AND fp.squad_slot = NEW.squad_slot
           AND p.rank_slug = v_rank.rank_slug;
        IF v_cnt > v_rank.max_per_squad THEN
            RAISE EXCEPTION 'Squad cap exceeded for rank % in battalion % squad % (count %, max %)',
                v_rank.rank_slug, NEW.battalion_index, NEW.squad_slot, v_cnt, v_rank.max_per_squad;
        END IF;
    END IF;

    IF v_rank.max_per_battalion IS NOT NULL AND v_rank.max_per_battalion > 0 THEN
        SELECT COUNT(*) INTO v_cnt
          FROM public.spa_player_fleet_pilots fp
          JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
         WHERE fp.player_id = NEW.player_id
           AND fp.battalion_index = NEW.battalion_index
           AND p.rank_slug = v_rank.rank_slug;
        IF v_cnt > v_rank.max_per_battalion THEN
            RAISE EXCEPTION 'Battalion cap exceeded for rank % in battalion % (count %, max %)',
                v_rank.rank_slug, NEW.battalion_index, v_cnt, v_rank.max_per_battalion;
        END IF;
    END IF;

    IF v_rank.max_per_fleet IS NOT NULL AND v_rank.max_per_fleet > 0 THEN
        SELECT COUNT(*) INTO v_cnt
          FROM public.spa_player_fleet_pilots fp
          JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
         WHERE fp.player_id = NEW.player_id
           AND fp.battalion_index BETWEEN 1 AND 2
           AND p.rank_slug = v_rank.rank_slug;
        IF v_cnt > v_rank.max_per_fleet THEN
            RAISE EXCEPTION 'Fleet cap exceeded for rank % (count %, max %)',
                v_rank.rank_slug, v_cnt, v_rank.max_per_fleet;
        END IF;
    END IF;

    -- Shared AI Admiral-tier slot caps across standard fleet slots
    IF v_rank.is_admiral_tier THEN
        SELECT MAX(max_per_squad), MAX(max_per_battalion), MAX(max_per_fleet)
          INTO v_adm_squad_cap, v_adm_battalion_cap, v_adm_fleet_cap
          FROM public.spa_pilot_ranks
         WHERE is_admiral_tier = TRUE;

        IF v_adm_squad_cap IS NOT NULL AND v_adm_squad_cap > 0 THEN
            SELECT COUNT(*) INTO v_cnt
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE fp.player_id = NEW.player_id
               AND fp.battalion_index = NEW.battalion_index
               AND fp.squad_slot = NEW.squad_slot
               AND r.is_admiral_tier = TRUE;
            IF v_cnt > v_adm_squad_cap THEN
                RAISE EXCEPTION 'Admiral-tier squad cap exceeded in battalion % squad % (count %, max %)',
                    NEW.battalion_index, NEW.squad_slot, v_cnt, v_adm_squad_cap;
            END IF;
        END IF;

        IF v_adm_battalion_cap IS NOT NULL AND v_adm_battalion_cap > 0 THEN
            SELECT COUNT(*) INTO v_cnt
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE fp.player_id = NEW.player_id
               AND fp.battalion_index = NEW.battalion_index
               AND r.is_admiral_tier = TRUE;
            IF v_cnt > v_adm_battalion_cap THEN
                RAISE EXCEPTION 'Admiral-tier battalion cap exceeded in battalion % (count %, max %)',
                    NEW.battalion_index, v_cnt, v_adm_battalion_cap;
            END IF;
        END IF;

        IF v_adm_fleet_cap IS NOT NULL AND v_adm_fleet_cap > 0 THEN
            SELECT COUNT(*) INTO v_cnt
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE fp.player_id = NEW.player_id
               AND fp.battalion_index BETWEEN 1 AND 2
               AND r.is_admiral_tier = TRUE;
            IF v_cnt > v_adm_fleet_cap THEN
                RAISE EXCEPTION 'Admiral-tier fleet cap exceeded (count %, max %)',
                    v_cnt, v_adm_fleet_cap;
            END IF;
        END IF;
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 6. Guarded One-Shot Cleanup: Incompatible Kits & Excess Fleet Officers
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.spa_one_shot_migrations (
    migration_key VARCHAR(80) PRIMARY KEY,
    applied_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM public.spa_one_shot_migrations
         WHERE migration_key = '054_echelon_fleet_cleanup'
    ) THEN
        -- 6a. Clear Command Ship aux settings on Grand Admiral pilots (now Flagship-only)
        UPDATE public.spa_pilots
           SET command_ship_aux_cap        = 0,
               command_ship_aux_unit_class = NULL,
               updated_at                  = NOW()
         WHERE rank_slug = 'grand_admiral'
           AND (command_ship_aux_cap <> 0 OR command_ship_aux_unit_class IS NOT NULL);

        -- 6b. Strip pilot kit doctrines whose brain_layer is no longer allowed for that pilot's rank
        DELETE FROM public.spa_pilot_kit_doctrines kd
         USING public.spa_pilots p,
               public.spa_pilot_ranks r,
               public.spa_catalog_doctrines d
         WHERE kd.pilot_id = p.pilot_id
           AND r.rank_slug = p.rank_slug
           AND d.doctrine_id = kd.doctrine_id
           AND NOT EXISTS (
               SELECT 1
                 FROM jsonb_array_elements_text(r.allowed_doctrine_layers) AS elem
                WHERE elem = d.brain_layer
           );

        -- 6c. Enforce max 3 perks on existing flagship-only (grand_admiral) pilots (keep earliest slot_order)
        WITH ranked_perks AS (
            SELECT kp.pilot_id,
                   kp.perk_id,
                   ROW_NUMBER() OVER (
                       PARTITION BY kp.pilot_id
                       ORDER BY kp.slot_order ASC, kp.perk_id ASC
                   ) AS rn
              FROM public.spa_pilot_kit_perks kp
              JOIN public.spa_pilots p ON p.pilot_id = kp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE r.is_flagship_only = TRUE
        )
        DELETE FROM public.spa_pilot_kit_perks kp
         USING ranked_perks rp
         WHERE kp.pilot_id = rp.pilot_id
           AND kp.perk_id = rp.perk_id
           AND rp.rn > 3;

        -- 6d. Kick any flagship-only (grand_admiral) pilot slotted in battalions 1..2 back to Barracks
        DELETE FROM public.spa_player_fleet_pilots fp
         USING public.spa_pilots p,
               public.spa_pilot_ranks r
         WHERE fp.pilot_id = p.pilot_id
           AND r.rank_slug = p.rank_slug
           AND r.is_flagship_only = TRUE
           AND fp.battalion_index BETWEEN 1 AND 2;

        -- 6e. Kick any pilot sitting in a Command Ship whose rank can no longer pilot Command Ships
        DELETE FROM public.spa_player_fleet_pilots fp
         USING public.spa_pilots p,
               public.spa_pilot_ranks r,
               public.spa_unit_configs u
         WHERE fp.pilot_id = p.pilot_id
           AND r.rank_slug = p.rank_slug
           AND u.unit_class = fp.unit_class
           AND u.is_command_ship = TRUE
           AND r.can_pilot_command_ship = FALSE;

        -- 6f. Deterministically trim excess officers violating new squad / battalion / fleet caps
        --     (preserves earliest valid slot by rank priority, battalion_index, squad_slot, ship_index)
        -- Squad cap pass
        WITH ranked_sq AS (
            SELECT fp.player_id, fp.battalion_index, fp.squad_slot, fp.ship_index,
                   r.max_per_squad,
                   ROW_NUMBER() OVER (
                       PARTITION BY fp.player_id, fp.battalion_index, fp.squad_slot, p.rank_slug
                       ORDER BY fp.ship_index ASC, fp.pilot_id ASC
                   ) AS rn
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE fp.battalion_index BETWEEN 1 AND 2
               AND r.max_per_squad > 0
        )
        DELETE FROM public.spa_player_fleet_pilots fp
         USING ranked_sq x
         WHERE fp.player_id = x.player_id
           AND fp.battalion_index = x.battalion_index
           AND fp.squad_slot = x.squad_slot
           AND fp.ship_index = x.ship_index
           AND x.rn > x.max_per_squad;

        -- Battalion cap pass (e.g., Captain max 1/bn, Admiral max 1/bn, Commander max 4/bn)
        WITH ranked_bn AS (
            SELECT fp.player_id, fp.battalion_index, fp.squad_slot, fp.ship_index,
                   r.max_per_battalion,
                   ROW_NUMBER() OVER (
                       PARTITION BY fp.player_id, fp.battalion_index, p.rank_slug
                       ORDER BY fp.squad_slot ASC, fp.ship_index ASC, fp.pilot_id ASC
                   ) AS rn
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE fp.battalion_index BETWEEN 1 AND 2
               AND r.max_per_battalion IS NOT NULL
               AND r.max_per_battalion > 0
        )
        DELETE FROM public.spa_player_fleet_pilots fp
         USING ranked_bn x
         WHERE fp.player_id = x.player_id
           AND fp.battalion_index = x.battalion_index
           AND fp.squad_slot = x.squad_slot
           AND fp.ship_index = x.ship_index
           AND x.rn > x.max_per_battalion;

        -- Fleet cap pass (e.g., Admiral max 1/fleet, Captain max 2/fleet, Commander max 8/fleet)
        WITH ranked_fl AS (
            SELECT fp.player_id, fp.battalion_index, fp.squad_slot, fp.ship_index,
                   r.max_per_fleet,
                   ROW_NUMBER() OVER (
                       PARTITION BY fp.player_id, p.rank_slug
                       ORDER BY fp.battalion_index ASC, fp.squad_slot ASC, fp.ship_index ASC, fp.pilot_id ASC
                   ) AS rn
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE fp.battalion_index BETWEEN 1 AND 2
               AND r.max_per_fleet IS NOT NULL
               AND r.max_per_fleet > 0
        )
        DELETE FROM public.spa_player_fleet_pilots fp
         USING ranked_fl x
         WHERE fp.player_id = x.player_id
           AND fp.battalion_index = x.battalion_index
           AND fp.squad_slot = x.squad_slot
           AND fp.ship_index = x.ship_index
           AND x.rn > x.max_per_fleet;

        INSERT INTO public.spa_one_shot_migrations (migration_key)
        VALUES ('054_echelon_fleet_cleanup');
    END IF;
END $$;

COMMIT;
