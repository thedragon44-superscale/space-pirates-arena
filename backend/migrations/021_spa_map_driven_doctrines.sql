-- ============================================================================
-- Migration 021: Map-Driven Squad Doctrines, Unit Compatibility & Lobby Timer
-- Idempotent & non-destructive:
--   1. Adds compatible_doctrines JSONB NOT NULL DEFAULT '[]'::jsonb to
--      spa_unit_configs, seeded ONLY on initial column creation so Admin edits
--      are preserved across re-runs.
--   2. Adds healingRebindRange (650) and multiplayerReadyTimerSec (45) to
--      spa_rulesets.tuning JSONB when absent, and updates the column default.
--   3. Migrates legacy squad doctrine strings in spa_player_loadouts.squads,
--      spa_ai_presets.squads, and spa_ai_commanders.squads to the 8 map-driven
--      doctrines + optional doctrineTargetRef (skips already-migrated entries).
-- ============================================================================

BEGIN;

-- 1. Unit blueprint doctrine compatibility (data-driven Rapid Docker & conflict glow)
DO $$
DECLARE
    col_existed BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'spa_unit_configs'
          AND column_name = 'compatible_doctrines'
    ) INTO col_existed;

    IF NOT col_existed THEN
        ALTER TABLE public.spa_unit_configs
            ADD COLUMN compatible_doctrines JSONB NOT NULL DEFAULT '[]'::jsonb;

        UPDATE public.spa_unit_configs
        SET compatible_doctrines = CASE
            WHEN is_base THEN '[]'::jsonb
            WHEN is_harvester THEN '["harvesting_loop"]'::jsonb
            WHEN COALESCE(heal_rate_per_sec, 0) > 0 THEN
                '["healing_loop","flagship","harvester_escort"]'::jsonb
            ELSE
                '["resource_hunter","cargo_hunter","flagship","structure_hunter","nearest_threat","harvester_escort"]'::jsonb
        END;
    END IF;
END $$;

-- 2. Admin-only tuning parameters (healingRebindRange, multiplayerReadyTimerSec)
UPDATE public.spa_rulesets
SET tuning = COALESCE(tuning, '{}'::jsonb)
    || CASE WHEN NOT (COALESCE(tuning, '{}'::jsonb) ? 'healingRebindRange')
            THEN '{"healingRebindRange": 650.0}'::jsonb
            ELSE '{}'::jsonb
       END
    || CASE WHEN NOT (COALESCE(tuning, '{}'::jsonb) ? 'multiplayerReadyTimerSec')
            THEN '{"multiplayerReadyTimerSec": 45}'::jsonb
            ELSE '{}'::jsonb
       END
WHERE NOT (COALESCE(tuning, '{}'::jsonb) ? 'healingRebindRange')
   OR NOT (COALESCE(tuning, '{}'::jsonb) ? 'multiplayerReadyTimerSec');

ALTER TABLE public.spa_rulesets
    ALTER COLUMN tuning SET DEFAULT '{"cargoSeekRange": 950.0, "cryoDamageMult": 1.5, "repairSupplyMax": 600.0, "cornerBaseMargin": 175.0, "openingWindowSec": 45, "squadLeashRadius": 210.0, "cargoPickupRadius": 52.0, "cryoMinSpeedFloor": 0.25, "cryoBaseDamageMult": 0.35, "corsairIntervalMult": 0.72, "recruitIntervalMult": 1.35, "baseRallyRegenPerSec": 27.0, "capitalClinchHoldPct": 0.85, "rallyAuraRegenPerSec": 15.0, "tacticianIntervalMult": 1.0, "nonSpecialtyHarvestMult": 0, "harvesterRetreatShieldPct": 0, "healingRebindRange": 650.0, "multiplayerReadyTimerSec": 45}'::jsonb;

-- 3. Idempotent migration of legacy squad doctrines to the 8 map-driven doctrines
DO $$
DECLARE
    tbl TEXT;
    pk  TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['spa_player_loadouts', 'spa_ai_presets', 'spa_ai_commanders']
    LOOP
        pk := CASE tbl
            WHEN 'spa_player_loadouts' THEN 'loadout_id'
            WHEN 'spa_ai_presets'      THEN 'preset_key'
            WHEN 'spa_ai_commanders'   THEN 'commander_id'
        END;

        EXECUTE format($sql$
            UPDATE public.%I AS t
            SET squads = sub.new_squads
            FROM (
                SELECT
                    t2.%I AS row_pk,
                    COALESCE(jsonb_agg(
                        CASE (elem->>'doctrine')
                            WHEN 'resource_hunter'  THEN elem
                            WHEN 'cargo_hunter'     THEN elem - 'doctrineTargetRef'
                            WHEN 'harvesting_loop'  THEN elem - 'doctrineTargetRef'
                            WHEN 'flagship'         THEN elem
                            WHEN 'structure_hunter' THEN elem
                            WHEN 'nearest_threat'   THEN elem - 'doctrineTargetRef'
                            WHEN 'harvester_escort' THEN elem
                            WHEN 'healing_loop'     THEN elem
                            WHEN 'raid_harvesters'  THEN (elem - 'doctrineTargetRef') || '{"doctrine":"cargo_hunter"}'::jsonb
                            WHEN 'harvester_hunter' THEN (elem - 'doctrineTargetRef') || '{"doctrine":"cargo_hunter"}'::jsonb
                            WHEN 'harvester_gather_return' THEN (elem - 'doctrineTargetRef') || '{"doctrine":"harvesting_loop"}'::jsonb
                            WHEN 'escort_harvesters'  THEN
                                CASE WHEN EXISTS (
                                    SELECT 1
                                    FROM jsonb_array_elements_text(COALESCE(elem->'units', '[]'::jsonb)) AS uc
                                    JOIN public.spa_unit_configs AS suc ON suc.unit_class = uc
                                    WHERE suc.is_harvester
                                ) THEN (elem - 'doctrineTargetRef') || '{"doctrine":"harvesting_loop"}'::jsonb
                                ELSE (elem - 'doctrineTargetRef') || '{"doctrine":"harvester_escort"}'::jsonb
                                END
                            WHEN 'escort_interceptor' THEN (elem - 'doctrineTargetRef') || '{"doctrine":"harvester_escort"}'::jsonb
                            WHEN 'defend_flagship'  THEN (elem - 'doctrineTargetRef') || '{"doctrine":"flagship","doctrineTargetRef":"ally"}'::jsonb
                            WHEN 'assault_base'     THEN (elem - 'doctrineTargetRef') || '{"doctrine":"flagship","doctrineTargetRef":"enemy"}'::jsonb
                            WHEN 'aegis_repair'     THEN (elem - 'doctrineTargetRef') || '{"doctrine":"healing_loop"}'::jsonb
                            ELSE (elem - 'doctrineTargetRef') || '{"doctrine":"nearest_threat"}'::jsonb
                        END
                        ORDER BY ord
                    ), '[]'::jsonb) AS new_squads
                FROM public.%I AS t2
                CROSS JOIN LATERAL jsonb_array_elements(COALESCE(t2.squads, '[]'::jsonb)) WITH ORDINALITY AS arr(elem, ord)
                GROUP BY t2.%I
            ) AS sub
            WHERE t.%I = sub.row_pk
              AND t.squads IS DISTINCT FROM sub.new_squads
        $sql$, tbl, pk, tbl, pk, pk);
    END LOOP;
END $$;

COMMIT;
