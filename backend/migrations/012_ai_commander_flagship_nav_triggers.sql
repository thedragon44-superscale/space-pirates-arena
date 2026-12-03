-- ============================================================================
-- Migration 012: AI Commander Flagship Nav Telemetry Triggers
-- Idempotent & non-destructive:
--   - Adds flagship_nav_config JSONB to public.spa_ai_commanders
--   - Seeds distinct, personality-tailored Flagship Battle nav telemetry
--     profiles on existing commanders whose flagship_nav_config is still '{}'
--     (preserves any manual Admin Dashboard edits on re-run)
-- ============================================================================

BEGIN;

ALTER TABLE public.spa_ai_commanders
    ADD COLUMN IF NOT EXISTS flagship_nav_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Seed Aggressive Brawler profile for early_raider / swarm_stream commanders
UPDATE public.spa_ai_commanders
SET flagship_nav_config = '{
    "defaultStance": "advance",
    "evalIntervalSec": 0.4,
    "minHoldSec": 2.0,
    "evadeShieldPct": 20,
    "evadeHullPct": 45,
    "reengageShieldPct": 55,
    "supportHarvesterUnderFire": false,
    "supportMinFriendlyEscorts": 0,
    "advanceFleetPowerRatio": 0.95,
    "advanceEnemyFlagshipHullPct": 60,
    "advanceAfterMatchSec": 45,
    "holdWhenEnemyInRange": false
}'::jsonb
WHERE flagship_nav_config = '{}'::jsonb
  AND (
    deploy_profile->>'openingDoctrine' = 'early_raider'
    OR deploy_profile->>'deployTempo' = 'swarm_stream'
  );

-- Seed Harvester Guardian profile for eco_boom commanders
UPDATE public.spa_ai_commanders
SET flagship_nav_config = '{
    "defaultStance": "support",
    "evalIntervalSec": 0.5,
    "minHoldSec": 2.5,
    "evadeShieldPct": 30,
    "evadeHullPct": 65,
    "reengageShieldPct": 70,
    "supportHarvesterUnderFire": true,
    "supportMinFriendlyEscorts": 2,
    "advanceFleetPowerRatio": 1.35,
    "advanceEnemyFlagshipHullPct": 40,
    "advanceAfterMatchSec": 150,
    "holdWhenEnemyInRange": true
}'::jsonb
WHERE flagship_nav_config = '{}'::jsonb
  AND deploy_profile->>'openingDoctrine' = 'eco_boom';

-- Seed Balanced Admiral profile for all remaining commanders
UPDATE public.spa_ai_commanders
SET flagship_nav_config = '{
    "defaultStance": "hold",
    "evalIntervalSec": 0.5,
    "minHoldSec": 2.5,
    "evadeShieldPct": 25,
    "evadeHullPct": 60,
    "reengageShieldPct": 65,
    "supportHarvesterUnderFire": true,
    "supportMinFriendlyEscorts": 1,
    "advanceFleetPowerRatio": 1.15,
    "advanceEnemyFlagshipHullPct": 45,
    "advanceAfterMatchSec": 120,
    "holdWhenEnemyInRange": true
}'::jsonb
WHERE flagship_nav_config = '{}'::jsonb;

COMMIT;
