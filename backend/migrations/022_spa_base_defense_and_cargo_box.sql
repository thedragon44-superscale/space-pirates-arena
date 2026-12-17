-- ============================================================================
-- Migration 022: Base Defense Raiding & 3D Cargo Box Tuning
-- Idempotent & non-destructive:
--   Adds Admin-only keys to spa_rulesets.tuning JSONB when absent:
--     - baseRaidDamagePerDrop : 1500.0 (damage taken by a base per dropped box)
--     - baseRaidCargoValue    : 250    (integer resource value per dropped box)
--     - cargoBoxColorHex      : "#22c55e" (default green 3D cargo box color)
-- ============================================================================

BEGIN;

UPDATE public.spa_rulesets
SET tuning = COALESCE(tuning, '{}'::jsonb)
    || CASE WHEN NOT (COALESCE(tuning, '{}'::jsonb) ? 'baseRaidDamagePerDrop')
            THEN '{"baseRaidDamagePerDrop": 1500.0}'::jsonb
            ELSE '{}'::jsonb
       END
    || CASE WHEN NOT (COALESCE(tuning, '{}'::jsonb) ? 'baseRaidCargoValue')
            THEN '{"baseRaidCargoValue": 250}'::jsonb
            ELSE '{}'::jsonb
       END
    || CASE WHEN NOT (COALESCE(tuning, '{}'::jsonb) ? 'cargoBoxColorHex')
            THEN '{"cargoBoxColorHex": "#22c55e"}'::jsonb
            ELSE '{}'::jsonb
       END
WHERE NOT (COALESCE(tuning, '{}'::jsonb) ? 'baseRaidDamagePerDrop')
   OR NOT (COALESCE(tuning, '{}'::jsonb) ? 'baseRaidCargoValue')
   OR NOT (COALESCE(tuning, '{}'::jsonb) ? 'cargoBoxColorHex');

ALTER TABLE public.spa_rulesets
    ALTER COLUMN tuning SET DEFAULT '{"cargoSeekRange": 950.0, "cryoDamageMult": 1.5, "repairSupplyMax": 600.0, "cornerBaseMargin": 175.0, "openingWindowSec": 45, "squadLeashRadius": 210.0, "cargoPickupRadius": 52.0, "cryoMinSpeedFloor": 0.25, "cryoBaseDamageMult": 0.35, "corsairIntervalMult": 0.72, "recruitIntervalMult": 1.35, "baseRallyRegenPerSec": 27.0, "capitalClinchHoldPct": 0.85, "rallyAuraRegenPerSec": 15.0, "tacticianIntervalMult": 1.0, "nonSpecialtyHarvestMult": 0, "harvesterRetreatShieldPct": 0, "healingRebindRange": 650.0, "multiplayerReadyTimerSec": 45, "baseRaidDamagePerDrop": 1500.0, "baseRaidCargoValue": 250, "cargoBoxColorHex": "#22c55e"}'::jsonb;

COMMIT;
