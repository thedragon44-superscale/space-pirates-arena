-- ============================================================================
-- Migration 040: Officer & Pilot Doctrine Expansion (Ranks 1–6)
-- ============================================================================
-- Seeds 22 new pilot/officer doctrines into public.spa_catalog_doctrines across
-- Ranks 1–6 (activating all 13 previously unused schema enums), while leaving all
-- 5 existing is_ensign_default = TRUE rows and 8 is_drone_fallback = TRUE rows
-- (from 030 and 039) untouched.
--
-- Prerequisite: 039_spa_drone_fallback_behaviors.sql
-- Idempotent: ON CONFLICT (slug) DO NOTHING preserves manual Admin Console edits.
-- Total seeded rows in spa_catalog_doctrines after 040: 29 + 8 + 22 = 59.
-- ============================================================================

BEGIN;

INSERT INTO public.spa_catalog_doctrines (
    slug, display_name, description, brain_layer, min_rank_order,
    is_ensign_default, is_drone_fallback,
    aggression, caution, cohesion_weight, disengage_hp_pct, engagement_range_mult,
    flank_angle_deg, spacing_px, target_priority, tactical_maneuver,
    macro_objective, formation_shape, formation_placement, is_enabled
) VALUES
    -- ========================================================================
    -- Rank 1 — Ensign (ENS, min_rank_order = 1, brain_layer = 'base_loop') — 7
    -- ========================================================================
    (
        'ensign_harvester_escort_loop',
        'Harvester Escort Loop',
        'Tethers to friendly harvesters and screens raiders along active extraction lanes.',
        'base_loop', 1, FALSE, FALSE,
        0.60, 0.55, 0.70, 0.25, 1.00,
        0.0, 74.0, 'ally_harvester_escort', 'screen_intercept',
        'escort_convoy', 'none', 'vanguard', TRUE
    ),
    (
        'ensign_flagship_escort_loop',
        'Flagship Escort Loop',
        'Screens the faction Primary Anchor (Flagship or Command Base fallback) against incoming threats.',
        'base_loop', 1, FALSE, FALSE,
        0.60, 0.50, 0.75, 0.20, 1.00,
        0.0, 72.0, 'ally_base_defense', 'screen_intercept',
        'escort_convoy', 'none', 'anchor', TRUE
    ),
    (
        'ensign_base_defense_loop',
        'Base Defense Loop',
        'Holds defensive perimeter around the home Command Base and engages approaching hostiles.',
        'base_loop', 1, FALSE, FALSE,
        0.55, 0.50, 0.75, 0.15, 1.05,
        0.0, 72.0, 'ally_base_defense', 'hold_engage',
        'home_defense', 'none', 'anchor', TRUE
    ),
    (
        'ensign_cargo_hunter_loop',
        'Cargo Hunter Loop',
        'Hunts enemy cargo carriers and contested drops using hit-and-fade disengagement.',
        'base_loop', 1, FALSE, FALSE,
        0.75, 0.45, 0.50, 0.35, 1.00,
        25.0, 78.0, 'cargo_carriers', 'disengage_regroup',
        'cargo_raid', 'none', 'vanguard', TRUE
    ),
    (
        'ensign_siege_hunter_loop',
        'Structure Hunter Loop',
        'Presses sustained ordnance fire onto opposing Command Bases and fortified structures.',
        'base_loop', 1, FALSE, FALSE,
        0.75, 0.25, 0.60, 0.10, 1.10,
        0.0, 72.0, 'enemy_base', 'hold_engage',
        'base_siege', 'none', 'center', TRUE
    ),
    (
        'ensign_artillery_loop',
        'Artillery Standoff Loop',
        'Maintains long-range standoff envelope while suppressing the highest-DPS hostile hulls.',
        'base_loop', 1, FALSE, FALSE,
        0.55, 0.65, 0.55, 0.25, 1.20,
        0.0, 86.0, 'highest_dps', 'kite_standoff',
        'balanced_skirmish', 'none', 'rear', TRUE
    ),
    (
        'ensign_skirmisher_loop',
        'Recon Skirmisher Loop',
        'Sweeps starboard flank vectors around nearby threats and disengages when shields fail.',
        'base_loop', 1, FALSE, FALSE,
        0.70, 0.45, 0.45, 0.35, 1.05,
        30.0, 92.0, 'nearest_threat', 'flank_right',
        'balanced_skirmish', 'none', 'flank_right', TRUE
    ),

    -- ========================================================================
    -- Rank 2 — Lieutenant (LT, min_rank_order = 2, brain_layer = 'formation') — 3
    -- ========================================================================
    (
        'lt_formation_column',
        'Breakthrough Column',
        'Tight nose-to-tail single-file column built to thread obstacle corridors and punch through lines.',
        'formation', 2, FALSE, FALSE,
        0.70, 0.35, 0.85, 0.15, 1.00,
        0.0, 58.0, 'nearest_threat', 'hold_engage',
        'flagship_spearhead', 'column', 'vanguard', TRUE
    ),
    (
        'lt_formation_skirmish_spread',
        'Flak Anti-AoE Spread',
        'Wide staggered anti-AoE spread minimizing splash and cryo cloud overlap across the squad.',
        'formation', 2, FALSE, FALSE,
        0.55, 0.55, 0.65, 0.25, 1.10,
        15.0, 110.0, 'nearest_threat', 'kite_standoff',
        'balanced_skirmish', 'skirmish_spread', 'center', TRUE
    ),
    (
        'lt_formation_diamond',
        '360° Diamond Escort',
        'Four-point symmetric escort diamond providing full-aspect screening around the squad anchor.',
        'formation', 2, FALSE, FALSE,
        0.55, 0.55, 0.90, 0.20, 1.00,
        0.0, 72.0, 'ally_harvester_escort', 'screen_intercept',
        'escort_convoy', 'diamond', 'anchor', TRUE
    ),

    -- ========================================================================
    -- Rank 3 — Commander (CDR, min_rank_order = 3, brain_layer = 'targeting') — 4
    -- ========================================================================
    (
        'cdr_target_highest_dps',
        'Counter-Battery Suppression',
        'Prioritizes and neutralizes the highest effective-DPS enemy weapon platforms in range.',
        'targeting', 3, FALSE, FALSE,
        0.70, 0.40, 0.70, 0.20, 1.10,
        0.0, 74.0, 'highest_dps', 'hold_engage',
        'balanced_skirmish', 'none', 'center', TRUE
    ),
    (
        'cdr_target_base_defense',
        'Citadel Defense Interception',
        'Locks onto hostiles damaging or closing within threat radius of the friendly anchor.',
        'targeting', 3, FALSE, FALSE,
        0.65, 0.45, 0.80, 0.15, 1.05,
        0.0, 72.0, 'ally_base_defense', 'screen_intercept',
        'home_defense', 'none', 'anchor', TRUE
    ),
    (
        'cdr_target_harvester_escort',
        'Convoy Guardian',
        'Assigns targeting priority to raiders threatening friendly resource harvesters.',
        'targeting', 3, FALSE, FALSE,
        0.65, 0.50, 0.80, 0.20, 1.00,
        0.0, 74.0, 'ally_harvester_escort', 'screen_intercept',
        'escort_convoy', 'none', 'vanguard', TRUE
    ),
    (
        'cdr_target_focus_leader',
        'Alpha-Strike Synchronizer',
        'Synchronizes squad weapons onto the squad leader''s active target, falling back to lowest HP.',
        'targeting', 3, FALSE, FALSE,
        0.78, 0.30, 0.82, 0.15, 1.05,
        0.0, 70.0, 'focus_leader_target', 'hold_engage',
        'flagship_spearhead', 'none', 'center', TRUE
    ),

    -- ========================================================================
    -- Rank 4 — Captain (CAPT, min_rank_order = 4, brain_layer = 'tactical') — 3
    -- ========================================================================
    (
        'capt_tactical_hold_line',
        'Anchored Fire-Line',
        'Holds disciplined firing range with high cohesion to anchor defensive choke points.',
        'tactical', 4, FALSE, FALSE,
        0.55, 0.55, 0.92, 0.15, 1.10,
        0.0, 74.0, 'nearest_threat', 'hold_engage',
        'home_defense', 'none', 'center', TRUE
    ),
    (
        'capt_tactical_flank_left',
        'Port Envelopment',
        'Executes a coordinated 55° port-side flanking envelopment around hostile firing arcs.',
        'tactical', 4, FALSE, FALSE,
        0.78, 0.35, 0.75, 0.20, 1.00,
        55.0, 78.0, 'nearest_threat', 'flank_left',
        'balanced_skirmish', 'none', 'flank_left', TRUE
    ),
    (
        'capt_tactical_flank_right',
        'Starboard Envelopment',
        'Executes a coordinated 55° starboard-side flanking envelopment around hostile firing arcs.',
        'tactical', 4, FALSE, FALSE,
        0.78, 0.35, 0.75, 0.20, 1.00,
        55.0, 78.0, 'nearest_threat', 'flank_right',
        'balanced_skirmish', 'none', 'flank_right', TRUE
    ),

    -- ========================================================================
    -- Rank 5 — Admiral (ADM, min_rank_order = 5, brain_layer = 'macro') — 3
    -- ========================================================================
    (
        'adm_macro_home_defense',
        'Iron Bastion Defense',
        'Theater-level home citadel defense anchoring squadrons against enemy siege pushes.',
        'macro', 5, FALSE, FALSE,
        0.55, 0.60, 0.90, 0.15, 1.05,
        0.0, 72.0, 'ally_base_defense', 'screen_intercept',
        'home_defense', 'none', 'anchor', TRUE
    ),
    (
        'adm_macro_escort',
        'Armed Convoy Escort',
        'Dedicates squadron operations to protecting friendly harvester and supply lanes.',
        'macro', 5, FALSE, FALSE,
        0.55, 0.60, 0.88, 0.25, 1.00,
        0.0, 76.0, 'ally_harvester_escort', 'screen_intercept',
        'escort_convoy', 'none', 'vanguard', TRUE
    ),
    (
        'adm_macro_balanced',
        'Theater Reserve Response',
        'Flexible theater reserve prioritizing weakened hostiles across contested arena lanes.',
        'macro', 5, FALSE, FALSE,
        0.68, 0.45, 0.82, 0.25, 1.05,
        15.0, 76.0, 'lowest_hp', 'hold_engage',
        'balanced_skirmish', 'none', 'center', TRUE
    ),

    -- ========================================================================
    -- Rank 6 — Grand Admiral (GADM, min_rank_order = 6, brain_layer = 'macro') — 2
    -- ========================================================================
    (
        'gadm_macro_blitz',
        'Total Annihilation Blitz',
        'Overwhelming flagship spearhead combining leader-synchronized focus fire with point-blank dive pressure.',
        'macro', 6, FALSE, FALSE,
        0.90, 0.20, 0.95, 0.10, 0.95,
        15.0, 68.0, 'focus_leader_target', 'brawl_dive',
        'flagship_spearhead', 'none', 'vanguard', TRUE
    ),
    (
        'gadm_macro_denial',
        'Iron Curtain Denial',
        'Maximum-envelope defensive denial neutralizing high-DPS threats before they breach the citadel perimeter.',
        'macro', 6, FALSE, FALSE,
        0.60, 0.70, 0.92, 0.25, 1.20,
        20.0, 84.0, 'highest_dps', 'kite_standoff',
        'home_defense', 'none', 'anchor', TRUE
    )
ON CONFLICT (slug) DO NOTHING;

COMMIT;
