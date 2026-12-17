-- ============================================================================
-- Migration 024: Explicit Per-Mode Rules in spa_game_modes
-- Idempotent & non-destructive:
--   Backfills legacy inherit sentinels (0 / -1 / '') and newly moved mode-only
--   keys (passiveCapitalPerSec, basePointDefenseEnabled, baseSafeZoneRadius)
--   in public.spa_game_modes.rules from the active public.spa_rulesets row.
--   Does NOT drop any columns from public.spa_rulesets (kept as fallback for
--   campaign overrides and minimal unit tests).
-- ============================================================================

BEGIN;

WITH active_rs AS (
    SELECT
        starting_resource,
        max_resource_meter,
        passive_capital_per_sec,
        max_active_units_per_seat,
        match_time_limit_sec,
        tiebreaker_mode,
        base_point_defense_enabled,
        base_safe_zone_radius,
        COALESCE(tuning, '{}'::jsonb) AS tuning
    FROM public.spa_rulesets
    ORDER BY is_active DESC, ruleset_id ASC
    LIMIT 1
)
UPDATE public.spa_game_modes AS m
SET rules = m.rules || jsonb_build_object(
    'startingResource',
        CASE
            WHEN COALESCE((m.rules->>'startingResource')::int, 0) > 0
            THEN (m.rules->>'startingResource')::int
            ELSE GREATEST(50, COALESCE(rs.starting_resource, 1000))
        END,
    'maxResourceMeter',
        CASE
            WHEN COALESCE((m.rules->>'maxResourceMeter')::int, 0) > 0
            THEN (m.rules->>'maxResourceMeter')::int
            ELSE GREATEST(100, COALESCE(rs.max_resource_meter, 5000))
        END,
    'passiveCapitalPerSec',
        CASE
            WHEN m.rules ? 'passiveCapitalPerSec'
            THEN GREATEST(0, COALESCE((m.rules->>'passiveCapitalPerSec')::int, 0))
            ELSE GREATEST(0, COALESCE(rs.passive_capital_per_sec, 0))
        END,
    'maxActiveUnitsPerSeat',
        CASE
            WHEN COALESCE((m.rules->>'maxActiveUnitsPerSeat')::int, 0) > 0
            THEN (m.rules->>'maxActiveUnitsPerSeat')::int
            ELSE GREATEST(1, COALESCE(rs.max_active_units_per_seat, 40))
        END,
    'matchTimeLimitSec',
        CASE
            WHEN m.rules ? 'matchTimeLimitSec'
                 AND NULLIF(TRIM(m.rules->>'matchTimeLimitSec'), '') IS NOT NULL
                 AND (m.rules->>'matchTimeLimitSec')::int >= 0
            THEN (m.rules->>'matchTimeLimitSec')::int
            ELSE GREATEST(0, COALESCE(rs.match_time_limit_sec, 0))
        END,
    'tiebreakerMode',
        CASE
            WHEN NULLIF(TRIM(m.rules->>'tiebreakerMode'), '') IN ('highest_capital', 'highest_base_hp', 'sudden_death')
            THEN TRIM(m.rules->>'tiebreakerMode')
            WHEN NULLIF(TRIM(rs.tiebreaker_mode), '') IN ('highest_capital', 'highest_base_hp', 'sudden_death')
            THEN TRIM(rs.tiebreaker_mode)
            ELSE 'highest_capital'
        END,
    'basePointDefenseEnabled',
        CASE
            WHEN m.rules ? 'basePointDefenseEnabled'
            THEN COALESCE((m.rules->>'basePointDefenseEnabled')::boolean, FALSE)
            WHEN COALESCE((m.rules->>'spawnBase')::boolean, FALSE)
            THEN COALESCE(rs.base_point_defense_enabled, TRUE)
            ELSE FALSE
        END,
    'baseSafeZoneRadius',
        CASE
            WHEN m.rules ? 'baseSafeZoneRadius'
            THEN GREATEST(0, COALESCE((m.rules->>'baseSafeZoneRadius')::numeric, 0))
            WHEN COALESCE((m.rules->>'spawnBase')::boolean, FALSE)
            THEN GREATEST(0, COALESCE(rs.base_safe_zone_radius, 0))
            ELSE 0
        END,
    'baseRaidDamagePerDrop',
        CASE
            WHEN COALESCE((m.rules->>'baseRaidDamagePerDrop')::numeric, 0) > 0
            THEN (m.rules->>'baseRaidDamagePerDrop')::numeric
            WHEN COALESCE((m.rules->>'baseHealthIsResource')::boolean, FALSE)
            THEN GREATEST(100, COALESCE((rs.tuning->>'baseRaidDamagePerDrop')::numeric, 1500))
            ELSE 0
        END,
    'baseRaidCargoValue',
        CASE
            WHEN COALESCE((m.rules->>'baseRaidCargoValue')::int, 0) > 0
            THEN (m.rules->>'baseRaidCargoValue')::int
            WHEN COALESCE((m.rules->>'baseHealthIsResource')::boolean, FALSE)
            THEN GREATEST(10, COALESCE((rs.tuning->>'baseRaidCargoValue')::int, 250))
            ELSE 0
        END,
    'cargoBoxColorHex',
        CASE
            WHEN NULLIF(TRIM(m.rules->>'cargoBoxColorHex'), '') IS NOT NULL
            THEN LOWER(TRIM(m.rules->>'cargoBoxColorHex'))
            ELSE LOWER(COALESCE(NULLIF(TRIM(rs.tuning->>'cargoBoxColorHex'), ''), '#22c55e'))
        END
),
updated_at = NOW()
FROM (SELECT 1) AS _one
LEFT JOIN active_rs AS rs ON TRUE;

COMMIT;
