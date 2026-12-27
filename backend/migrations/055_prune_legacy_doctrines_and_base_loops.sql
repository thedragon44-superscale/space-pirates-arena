-- ============================================================================
-- Migration 055: Clean-Slate Pilot Wipe & Legacy Doctrine / Base-Loop Prune
-- ============================================================================
-- Idempotent & guarded by public.spa_one_shot_migrations so re-running never
-- deletes newly authored pilots or newly created doctrines:
--   1. Ensures the 3 canonical Squad-Cohesive Base Loops (harvester_loop,
--      repair_loop, skirmish_nearest) and 8 canonical Unified Macros exist.
--   2. Remaps spa_unit_configs.default_base_loop_slug from legacy
--      drone_fallback_* slugs to the 3 canonical Base Loops (NULL for bases).
--   3. One-shot guarded cleanup ('055_clean_slate_pilots_and_legacy_doctrines'):
--      - Clears spa_player_fleet_pilots (ON DELETE RESTRICT FK)
--      - Clears spa_pilot_pack_configs.guaranteed_pilot_ids
--      - Deletes all rows from spa_pilots (cascades kits, evo trees, inventory)
--      - Prunes all legacy is_drone_fallback, is_ensign_default, non-canonical
--        base_loop, and non-canonical macro rows from spa_catalog_doctrines
--        (preserving clean formation / targeting / tactical doctrines).
-- ============================================================================

BEGIN;

-- 1. Guarantee the 3 canonical Squad-Cohesive Base Loops exist and are enabled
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
ON CONFLICT (slug) DO UPDATE SET
    is_ensign_default = FALSE,
    is_drone_fallback = FALSE,
    min_rank_order    = 1,
    is_enabled        = TRUE,
    updated_at        = NOW();

-- 2. Guarantee the 8 canonical Unified Macro Objectives exist and are enabled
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
ON CONFLICT (slug) DO UPDATE SET
    is_ensign_default = FALSE,
    is_drone_fallback = FALSE,
    min_rank_order    = 3,
    is_enabled        = TRUE,
    updated_at        = NOW();

-- 3. Guarded one-shot clean-slate pilot wipe & legacy doctrine/base-loop prune
CREATE TABLE IF NOT EXISTS public.spa_one_shot_migrations (
    migration_key VARCHAR(80) PRIMARY KEY,
    applied_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM public.spa_one_shot_migrations
         WHERE migration_key = '055_clean_slate_pilots_and_legacy_doctrines'
    ) THEN
        -- 3a. Clean-slate pilot wipe (respecting FK constraints)
        DELETE FROM public.spa_player_fleet_pilots;

        UPDATE public.spa_pilot_pack_configs
           SET guaranteed_pilot_ids = '[]'::jsonb,
               updated_at           = NOW()
         WHERE guaranteed_pilot_ids <> '[]'::jsonb;

        DELETE FROM public.spa_pilots;

        -- 3b. Remap unit default_base_loop_slug from legacy drone_fallback_* to the 3 canonical Base Loops
        UPDATE public.spa_unit_configs
           SET default_base_loop_slug = CASE
               WHEN is_base = TRUE THEN NULL
               WHEN is_harvester = TRUE THEN 'harvester_loop'
               WHEN heal_rate_per_sec > 0 AND is_command_ship = FALSE THEN 'repair_loop'
               ELSE 'skirmish_nearest'
           END,
           updated_at = NOW();

        -- 3c. Prune legacy drone fallbacks, degraded is_ensign_default rows,
        --     non-canonical base_loop rows, and non-canonical macro rows
        DELETE FROM public.spa_catalog_doctrines
         WHERE is_drone_fallback = TRUE
            OR is_ensign_default = TRUE
            OR (
                brain_layer = 'base_loop'
                AND slug NOT IN ('harvester_loop', 'repair_loop', 'skirmish_nearest')
            )
            OR (
                brain_layer = 'macro'
                AND slug NOT IN (
                    'macro_defend_ally_base',
                    'macro_defend_ally_flagship',
                    'macro_defend_ally_harvesters',
                    'macro_attack_enemy_base',
                    'macro_attack_enemy_flagship',
                    'macro_attack_enemy_harvesters',
                    'macro_gatekeep_resource_node',
                    'macro_combat_skirmish'
                )
            );

        INSERT INTO public.spa_one_shot_migrations (migration_key)
        VALUES ('055_clean_slate_pilots_and_legacy_doctrines');
    END IF;
END $$;

COMMIT;
