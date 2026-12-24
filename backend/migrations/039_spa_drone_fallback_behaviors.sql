-- ============================================================================
-- Migration 039: Class-Locked Fallback Drone Behaviors (Active Units)
-- ============================================================================
-- Adds database-driven, set-and-forget fallback drone base_loop doctrines for
-- all 15 active spa_unit_configs unit classes while keeping all 5 existing
-- is_ensign_default = TRUE rows and uq_spa_catalog_doctrines_ensign_default_per_layer
-- completely untouched.
--
-- Idempotent: safe to re-run without duplicating rows or overwriting manual
-- Admin unit assignments.
-- ============================================================================

BEGIN;

-- 1. Visibility flag on spa_catalog_doctrines: hides drone-only fallbacks from
--    player pilot loadout pickers while keeping them editable in Admin Pilot Catalog.
ALTER TABLE public.spa_catalog_doctrines
    ADD COLUMN IF NOT EXISTS is_drone_fallback BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Nullable FK on spa_unit_configs linking each unit class to its default drone base_loop.
ALTER TABLE public.spa_unit_configs
    ADD COLUMN IF NOT EXISTS default_base_loop_slug TEXT NULL
    REFERENCES public.spa_catalog_doctrines(slug) ON DELETE SET NULL;

-- 3. Seed 8 Class-Locked Drone Fallback Doctrines (brain_layer = 'base_loop',
--    min_rank_order = 1, is_ensign_default = FALSE, is_drone_fallback = TRUE,
--    formation_shape = 'none').
INSERT INTO public.spa_catalog_doctrines (
    slug, display_name, description, brain_layer, min_rank_order,
    is_ensign_default, is_drone_fallback,
    aggression, caution, cohesion_weight, disengage_hp_pct, engagement_range_mult,
    flank_angle_deg, spacing_px, target_priority, tactical_maneuver,
    macro_objective, formation_shape, formation_placement, is_enabled
) VALUES
    (
        'drone_fallback_harvester',
        'Drone: Autonomous Harvest',
        'Class-locked drone fallback for harvester hulls: prioritizes resource extraction, cargo return, and threat evasion.',
        'base_loop', 1, FALSE, TRUE,
        0.15, 0.80, 0.35, 0.30, 0.90,
        0.0, 80.0, 'ally_harvester_escort', 'disengage_regroup',
        'economic_harvest', 'none', 'rear', TRUE
    ),
    (
        'drone_fallback_triage',
        'Drone: Field Triage',
        'Class-locked drone fallback for repair ships: maintains standoff triage behind damaged allies.',
        'base_loop', 1, FALSE, TRUE,
        0.10, 0.80, 0.75, 0.30, 1.05,
        0.0, 76.0, 'ally_harvester_escort', 'kite_standoff',
        'escort_convoy', 'none', 'rear', TRUE
    ),
    (
        'drone_fallback_bulwark',
        'Drone: Bulwark Screen',
        'Class-locked drone fallback for non-firing shield walls: holds a forward intercept screen ahead of allies.',
        'base_loop', 1, FALSE, TRUE,
        0.40, 0.50, 0.85, 0.15, 0.85,
        0.0, 62.0, 'nearest_threat', 'screen_intercept',
        'home_defense', 'none', 'vanguard', TRUE
    ),
    (
        'drone_fallback_skirmish',
        'Drone: Aggressive Skirmish',
        'Class-locked drone fallback for interceptors and gunships: aggressive close-quarters threat engagement.',
        'base_loop', 1, FALSE, TRUE,
        0.80, 0.25, 0.45, 0.15, 0.95,
        0.0, 68.0, 'nearest_threat', 'brawl_dive',
        'balanced_skirmish', 'none', 'vanguard', TRUE
    ),
    (
        'drone_fallback_escort',
        'Drone: Convoy Escort',
        'Class-locked drone fallback for escort and cryo flak hulls: screens friendly harvesters and convoys.',
        'base_loop', 1, FALSE, TRUE,
        0.60, 0.55, 0.80, 0.20, 1.00,
        0.0, 74.0, 'ally_harvester_escort', 'screen_intercept',
        'escort_convoy', 'none', 'vanguard', TRUE
    ),
    (
        'drone_fallback_sniper',
        'Drone: Sniper Standoff',
        'Class-locked drone fallback for long-range corvettes: targets high-DPS threats while kiting at standoff range.',
        'base_loop', 1, FALSE, TRUE,
        0.60, 0.70, 0.65, 0.30, 1.20,
        0.0, 88.0, 'highest_dps', 'kite_standoff',
        'balanced_skirmish', 'none', 'rear', TRUE
    ),
    (
        'drone_fallback_siege',
        'Drone: Citadel Siege',
        'Class-locked drone fallback for torpedo bombers: prioritizes enemy structures and command bases.',
        'base_loop', 1, FALSE, TRUE,
        0.75, 0.30, 0.70, 0.15, 1.10,
        0.0, 72.0, 'enemy_base', 'hold_engage',
        'base_siege', 'none', 'center', TRUE
    ),
    (
        'drone_fallback_anchor',
        'Drone: Command Anchor',
        'Class-locked drone fallback for command ships, flagships, and stationary bases: holds defensive anchor posture.',
        'base_loop', 1, FALSE, TRUE,
        0.50, 0.40, 0.90, 0.00, 1.00,
        0.0, 74.0, 'ally_base_defense', 'hold_engage',
        'home_defense', 'none', 'anchor', TRUE
    )
ON CONFLICT (slug) DO UPDATE SET
    display_name          = EXCLUDED.display_name,
    description           = EXCLUDED.description,
    brain_layer           = EXCLUDED.brain_layer,
    min_rank_order        = EXCLUDED.min_rank_order,
    is_ensign_default     = EXCLUDED.is_ensign_default,
    is_drone_fallback     = EXCLUDED.is_drone_fallback,
    aggression            = EXCLUDED.aggression,
    caution               = EXCLUDED.caution,
    cohesion_weight       = EXCLUDED.cohesion_weight,
    disengage_hp_pct      = EXCLUDED.disengage_hp_pct,
    engagement_range_mult = EXCLUDED.engagement_range_mult,
    flank_angle_deg       = EXCLUDED.flank_angle_deg,
    spacing_px            = EXCLUDED.spacing_px,
    target_priority       = EXCLUDED.target_priority,
    tactical_maneuver     = EXCLUDED.tactical_maneuver,
    macro_objective       = EXCLUDED.macro_objective,
    formation_shape       = EXCLUDED.formation_shape,
    formation_placement   = EXCLUDED.formation_placement,
    is_enabled            = EXCLUDED.is_enabled,
    updated_at            = NOW();

-- 4. Wire all 15 active spa_unit_configs classes (only when unset so Admin overrides persist).
UPDATE public.spa_unit_configs
   SET default_base_loop_slug = 'drone_fallback_harvester'
 WHERE unit_class IN ('mining_barge', 'plasma_skimmer', 'grav_extractor')
   AND default_base_loop_slug IS NULL;

UPDATE public.spa_unit_configs
   SET default_base_loop_slug = 'drone_fallback_triage'
 WHERE unit_class = 'aegis_repair'
   AND default_base_loop_slug IS NULL;

UPDATE public.spa_unit_configs
   SET default_base_loop_slug = 'drone_fallback_bulwark'
 WHERE unit_class = 'aegis_wall'
   AND default_base_loop_slug IS NULL;

UPDATE public.spa_unit_configs
   SET default_base_loop_slug = 'drone_fallback_skirmish'
 WHERE unit_class IN ('ion_interceptor', 'viper_interceptor', 'assault_gunship')
   AND default_base_loop_slug IS NULL;

UPDATE public.spa_unit_configs
   SET default_base_loop_slug = 'drone_fallback_escort'
 WHERE unit_class IN ('command_escort', 'cryo_flak')
   AND default_base_loop_slug IS NULL;

UPDATE public.spa_unit_configs
   SET default_base_loop_slug = 'drone_fallback_sniper'
 WHERE unit_class = 'lancer_corvette'
   AND default_base_loop_slug IS NULL;

UPDATE public.spa_unit_configs
   SET default_base_loop_slug = 'drone_fallback_siege'
 WHERE unit_class = 'torpedo_bomber'
   AND default_base_loop_slug IS NULL;

UPDATE public.spa_unit_configs
   SET default_base_loop_slug = 'drone_fallback_anchor'
 WHERE unit_class IN ('battalion_command_ship', 'flagship', 'corner_base')
   AND default_base_loop_slug IS NULL;

COMMIT;
