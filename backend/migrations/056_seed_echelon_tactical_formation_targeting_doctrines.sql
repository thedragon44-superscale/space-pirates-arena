-- ============================================================================
-- Migration 056: Seed Echelon Formation, Targeting & Tactical Doctrine Pools
-- ============================================================================
-- Idempotent & non-destructive:
--   1. Normalizes any existing non-default formation / targeting / tactical
--      doctrines to min_rank_order = 2 so all ranks governing those layers
--      (Lieutenant R2, Commander R3, Captain R4) can equip them.
--   2. Seeds all 30 implemented AI doctrines across the 3 tactical cascade
--      layers using rank-agnostic layer-prefixed slugs (matching macro_*):
--        - 11 Formation shapes (computeFormationSlot)
--        - 11 Target priorities (selectHostileTargetWithCtx)
--        -  8 Tactical maneuvers (engageTargetWithLOS / engageScreenIntercept)
--   3. Preserves any manually authored doctrines in live DBs via BOTH
--      WHERE NOT EXISTS on (brain_layer, primary enum) AND ON CONFLICT (slug) DO NOTHING.
-- ============================================================================

BEGIN;

-- 1. Ensure existing enabled formation / targeting / tactical doctrines are accessible to LT/CDR/CAPT (R2+)
UPDATE public.spa_catalog_doctrines
   SET min_rank_order = 2,
       updated_at     = NOW()
 WHERE is_ensign_default = FALSE
   AND is_drone_fallback = FALSE
   AND brain_layer IN ('formation', 'targeting', 'tactical')
   AND min_rank_order > 2;

-- 2. Seed 11 Formation Doctrines (brain_layer = 'formation', min_rank_order = 2)
--    Excludes 'none' (degraded scatter fallback) and legacy aliases ('guard', 'echelon').
WITH seed_formations (
    slug, display_name, description,
    aggression, caution, cohesion_weight, spacing_px,
    formation_shape, formation_placement
) AS (
    VALUES
        (
            'formation_wedge',
            'Spearhead Wedge',
            'Tight assault wedge concentrating forward firepower behind the lead hull.',
            0.70, 0.30, 0.80, 68.0,
            'wedge', 'vanguard'
        ),
        (
            'formation_line',
            'Broadside Line',
            'Wide firing line maximizing overlapping frontal weapon arcs across the squad.',
            0.60, 0.40, 0.85, 78.0,
            'line', 'center'
        ),
        (
            'formation_flank',
            'Forward Flank Wings',
            'Swept-forward flanking wings that envelop opposing ships from wide side bearings.',
            0.75, 0.35, 0.72, 82.0,
            'flank', 'center'
        ),
        (
            'formation_guard_ring',
            'Aegis Guard Ring',
            '360-degree protective perimeter orbiting the squad anchor or convoy VIP.',
            0.45, 0.65, 0.90, 74.0,
            'guard_ring', 'anchor'
        ),
        (
            'formation_column',
            'Breakthrough Column',
            'Tight single-file column built to thread obstacle corridors and punch through lines.',
            0.70, 0.35, 0.85, 58.0,
            'column', 'vanguard'
        ),
        (
            'formation_diamond',
            '360° Diamond Escort',
            'Four-point symmetric escort diamond providing full-aspect screening around the anchor.',
            0.55, 0.55, 0.90, 72.0,
            'diamond', 'anchor'
        ),
        (
            'formation_echelon_left',
            'Port Echelon',
            'Oblique diagonal stair-step trailing to port for coordinated left-flank passes.',
            0.72, 0.35, 0.75, 80.0,
            'echelon_left', 'flank_left'
        ),
        (
            'formation_echelon_right',
            'Starboard Echelon',
            'Oblique diagonal stair-step trailing to starboard for coordinated right-flank passes.',
            0.72, 0.35, 0.75, 80.0,
            'echelon_right', 'flank_right'
        ),
        (
            'formation_phalanx',
            'Iron Phalanx',
            'Staggered double-rank armored shield wall sheltering rear-line snipers and repair hulls.',
            0.55, 0.60, 0.95, 62.0,
            'phalanx', 'vanguard'
        ),
        (
            'formation_crescent',
            'Concave Crescent Arc',
            'Forward concave firing arc converging squad weapons onto a central frontal kill zone.',
            0.68, 0.42, 0.82, 76.0,
            'crescent', 'center'
        ),
        (
            'formation_skirmish_spread',
            'Flak Anti-AoE Spread',
            'Wide staggered anti-AoE dispersion minimizing splash and cryo cloud overlap.',
            0.55, 0.55, 0.65, 110.0,
            'skirmish_spread', 'center'
        )
)
INSERT INTO public.spa_catalog_doctrines (
    slug, display_name, description, brain_layer, min_rank_order,
    is_ensign_default, is_drone_fallback,
    aggression, caution, cohesion_weight, disengage_hp_pct, engagement_range_mult,
    flank_angle_deg, spacing_px, target_priority, tactical_maneuver,
    macro_objective, macro_resource_tier, formation_shape, formation_placement, is_enabled
)
SELECT
    sf.slug, sf.display_name, sf.description, 'formation', 2,
    FALSE, FALSE,
    sf.aggression, sf.caution, sf.cohesion_weight, 0.15, 1.00,
    0.0, sf.spacing_px, 'nearest_threat', 'hold_engage',
    'combat_skirmish', NULL::SMALLINT, sf.formation_shape, sf.formation_placement, TRUE
FROM seed_formations sf
WHERE NOT EXISTS (
    SELECT 1
      FROM public.spa_catalog_doctrines d
     WHERE d.brain_layer = 'formation'
       AND d.is_ensign_default = FALSE
       AND d.is_drone_fallback = FALSE
       AND (
           d.formation_shape = sf.formation_shape
           OR (sf.formation_shape = 'guard_ring' AND d.formation_shape = 'guard')
           OR (sf.formation_shape = 'echelon_right' AND d.formation_shape = 'echelon')
       )
)
ON CONFLICT (slug) DO NOTHING;

-- 3. Seed 11 Targeting Doctrines (brain_layer = 'targeting', min_rank_order = 2)
WITH seed_targeting (
    slug, display_name, description,
    aggression, caution, cohesion_weight,
    target_priority
) AS (
    VALUES
        (
            'targeting_nearest_threat',
            'Nearest Threat Engagement',
            'Engages the closest hostile contact within the squad''s active macro perimeter.',
            0.60, 0.45, 0.65,
            'nearest_threat'
        ),
        (
            'targeting_lowest_hp',
            'Execution Focus-Fire',
            'Prioritizes the most damaged hostile hull in range to rapidly eliminate wounded ships.',
            0.70, 0.35, 0.72,
            'lowest_hp'
        ),
        (
            'targeting_highest_dps',
            'Counter-Battery Suppression',
            'Prioritizes and neutralizes the highest effective-DPS hostile weapon platforms in range.',
            0.70, 0.40, 0.70,
            'highest_dps'
        ),
        (
            'targeting_healers',
            'Suppress Field Support',
            'Prioritizes hostile repair hulls before engaging frontline armor.',
            0.70, 0.35, 0.72,
            'healers'
        ),
        (
            'targeting_focus_leader_target',
            'Alpha-Strike Synchronizer',
            'Synchronizes squad fire onto the squad leader''s active target, falling back to lowest HP.',
            0.78, 0.30, 0.85,
            'focus_leader_target'
        ),
        (
            'targeting_harvesters',
            'Economic Strangle',
            'Hunts and interdicts hostile harvesters to starve opposing resource income.',
            0.80, 0.25, 0.65,
            'harvesters'
        ),
        (
            'targeting_cargo_carriers',
            'Corsair Cargo Interdiction',
            'Hunts cargo-laden enemy ships and interdicts active extraction return lanes.',
            0.80, 0.30, 0.65,
            'cargo_carriers'
        ),
        (
            'targeting_flagship',
            'Decapitation Strike',
            'Locks onto the opposing Flagship and Command Ships.',
            0.78, 0.30, 0.75,
            'flagship'
        ),
        (
            'targeting_enemy_base',
            'Citadel Siege Calibration',
            'Focuses sustained ordnance onto the opposing faction''s stationary Command Base.',
            0.78, 0.25, 0.75,
            'enemy_base'
        ),
        (
            'targeting_ally_base_defense',
            'Citadel Defense Interception',
            'Locks onto hostiles attacking or closing within threat radius of the defended friendly anchor.',
            0.62, 0.48, 0.82,
            'ally_base_defense'
        ),
        (
            'targeting_ally_harvester_escort',
            'Convoy Guardian',
            'Prioritizes hostile raiders threatening friendly harvesters along extraction corridors.',
            0.62, 0.50, 0.80,
            'ally_harvester_escort'
        )
)
INSERT INTO public.spa_catalog_doctrines (
    slug, display_name, description, brain_layer, min_rank_order,
    is_ensign_default, is_drone_fallback,
    aggression, caution, cohesion_weight, disengage_hp_pct, engagement_range_mult,
    flank_angle_deg, spacing_px, target_priority, tactical_maneuver,
    macro_objective, macro_resource_tier, formation_shape, formation_placement, is_enabled
)
SELECT
    st.slug, st.display_name, st.description, 'targeting', 2,
    FALSE, FALSE,
    st.aggression, st.caution, st.cohesion_weight, 0.15, 1.00,
    0.0, 72.0, st.target_priority, 'hold_engage',
    'combat_skirmish', NULL::SMALLINT, 'none', 'center', TRUE
FROM seed_targeting st
WHERE NOT EXISTS (
    SELECT 1
      FROM public.spa_catalog_doctrines d
     WHERE d.brain_layer = 'targeting'
       AND d.is_ensign_default = FALSE
       AND d.is_drone_fallback = FALSE
       AND d.target_priority = st.target_priority
)
ON CONFLICT (slug) DO NOTHING;

-- 4. Seed 8 Tactical / Approach Doctrines (brain_layer = 'tactical', min_rank_order = 2)
WITH seed_tactical (
    slug, display_name, description,
    aggression, caution, cohesion_weight, disengage_hp_pct, engagement_range_mult,
    flank_angle_deg, tactical_maneuver
) AS (
    VALUES
        (
            'tactical_hold_engage',
            'Anchored Fire-Line',
            'Holds disciplined optimal firing distance with high cohesion and steady strafing.',
            0.55, 0.55, 0.90, 0.15, 1.05,
            0.0, 'hold_engage'
        ),
        (
            'tactical_flank_left',
            'Port Envelopment',
            'Executes a coordinated 55° port-side flanking envelopment around hostile firing arcs.',
            0.78, 0.35, 0.75, 0.20, 1.00,
            55.0, 'flank_left'
        ),
        (
            'tactical_flank_right',
            'Starboard Envelopment',
            'Executes a coordinated 55° starboard-side flanking envelopment around hostile firing arcs.',
            0.78, 0.35, 0.75, 0.20, 1.00,
            55.0, 'flank_right'
        ),
        (
            'tactical_pincer_flank',
            'Pincer Flank Maneuver',
            'Splits alternating wingman approach vectors around both enemy flanks before closing.',
            0.80, 0.35, 0.75, 0.20, 1.00,
            65.0, 'pincer_flank'
        ),
        (
            'tactical_kite_standoff',
            'Standoff Kite Doctrine',
            'Maintains maximum weapon envelope and peels back from close-quarters brawlers.',
            0.55, 0.70, 0.80, 0.30, 1.25,
            25.0, 'kite_standoff'
        ),
        (
            'tactical_brawl_dive',
            'Shock Brawl Dive',
            'Commits hard into point-blank engagement to shatter standoff and artillery formations.',
            0.92, 0.15, 0.70, 0.10, 0.80,
            15.0, 'brawl_dive'
        ),
        (
            'tactical_disengage_regroup',
            'Hit-and-Fade Regroup',
            'Executes disciplined tactical withdrawals at low hull to regenerate shields and re-engage.',
            0.60, 0.75, 0.85, 0.40, 1.10,
            45.0, 'disengage_regroup'
        ),
        (
            'tactical_screen_intercept',
            'Intercept Screen',
            'Holds a defensive picket line between a guarded friendly anchor or convoy and incoming raiders.',
            0.60, 0.55, 0.90, 0.20, 1.00,
            0.0, 'screen_intercept'
        )
)
INSERT INTO public.spa_catalog_doctrines (
    slug, display_name, description, brain_layer, min_rank_order,
    is_ensign_default, is_drone_fallback,
    aggression, caution, cohesion_weight, disengage_hp_pct, engagement_range_mult,
    flank_angle_deg, spacing_px, target_priority, tactical_maneuver,
    macro_objective, macro_resource_tier, formation_shape, formation_placement, is_enabled
)
SELECT
    sc.slug, sc.display_name, sc.description, 'tactical', 2,
    FALSE, FALSE,
    sc.aggression, sc.caution, sc.cohesion_weight, sc.disengage_hp_pct, sc.engagement_range_mult,
    sc.flank_angle_deg, 72.0, 'nearest_threat', sc.tactical_maneuver,
    'combat_skirmish', NULL::SMALLINT, 'none', 'center', TRUE
FROM seed_tactical sc
WHERE NOT EXISTS (
    SELECT 1
      FROM public.spa_catalog_doctrines d
     WHERE d.brain_layer = 'tactical'
       AND d.is_ensign_default = FALSE
       AND d.is_drone_fallback = FALSE
       AND d.tactical_maneuver = sc.tactical_maneuver
)
ON CONFLICT (slug) DO NOTHING;

COMMIT;
