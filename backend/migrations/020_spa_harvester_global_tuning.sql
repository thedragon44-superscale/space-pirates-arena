-- ============================================================================
-- Space Pirate's Arena — Global Harvester Tuning Alignment
-- Enforces global harvester defaults in existing spa_rulesets.tuning JSONB:
--   - nonSpecialtyHarvestMult = 0 (strict specialty-only node harvesting)
--   - harvesterRetreatShieldPct = 0 (fill to 100% CargoCapacity before detaching)
-- Idempotent: safe to re-run without modifying any other tuning keys.
-- ============================================================================

BEGIN;

UPDATE public.spa_rulesets
SET tuning = COALESCE(tuning, '{}'::jsonb) || '{"nonSpecialtyHarvestMult": 0, "harvesterRetreatShieldPct": 0}'::jsonb
WHERE COALESCE((tuning->>'nonSpecialtyHarvestMult')::numeric, -1) <> 0
   OR COALESCE((tuning->>'harvesterRetreatShieldPct')::numeric, -1) <> 0;

ALTER TABLE public.spa_rulesets
    ALTER COLUMN tuning SET DEFAULT '{"cargoSeekRange": 950.0, "cryoDamageMult": 1.5, "repairSupplyMax": 600.0, "cornerBaseMargin": 175.0, "openingWindowSec": 45, "squadLeashRadius": 210.0, "cargoPickupRadius": 52.0, "cryoMinSpeedFloor": 0.25, "cryoBaseDamageMult": 0.35, "corsairIntervalMult": 0.72, "recruitIntervalMult": 1.35, "baseRallyRegenPerSec": 27.0, "capitalClinchHoldPct": 0.85, "rallyAuraRegenPerSec": 15.0, "tacticianIntervalMult": 1.0, "nonSpecialtyHarvestMult": 0, "harvesterRetreatShieldPct": 0}'::jsonb;

COMMIT;
