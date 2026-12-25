-- ============================================================================
-- Migration 049: Admin Dev Tuning & Display Defaults (spa_rulesets.dev_tuning)
-- ============================================================================
-- Adds a dedicated JSONB column `dev_tuning` to `public.spa_rulesets` storing
-- server-persisted display defaults, DRS thresholds, render pass kill-switches,
-- texture budgets, netcode defaults/bounds, room limits, and telemetry hooks.
--
-- Idempotent: safe to re-run without overwriting existing admin overrides.
-- ============================================================================

BEGIN;

ALTER TABLE public.spa_rulesets
    ADD COLUMN IF NOT EXISTS dev_tuning JSONB NOT NULL DEFAULT '{}'::jsonb;

UPDATE public.spa_rulesets
SET dev_tuning = jsonb_build_object(
    'displayDefaults', jsonb_build_object(
        'rendererMode', 'webgl2',
        'resolutionScale', 1.25,
        'dprCap', 1.5,
        'maxCanvasPixels', 3686400,
        'autoResolutionScale', false,
        'targetFpsCap', 60,
        'vsyncHint', true,
        'backgroundThrottleFps', 15,
        'upscaleSharpen', 0.25,
        'uiScale', 1.0
    ),
    'drs', jsonb_build_object(
        'enabled', false,
        'targetFrameMs', 25.0,
        'minScale', 0.75,
        'maxScale', 1.6,
        'stepDown', 0.1,
        'stepUp', 0.05,
        'cooldownMs', 1200,
        'sampleWindowFrames', 30
    ),
    'renderPasses', jsonb_build_object(
        'pbrNormalMaps', true,
        'pbrOrmMaps', true,
        'bloomEnabled', true,
        'starfieldLayer', true,
        'nebulaLayer', true,
        'particleDensity', 1.0,
        'projectileTrails', true,
        'screenShake', true,
        'decalLimit', 64
    ),
    'textureBudgets', jsonb_build_object(
        'maxTextureDim', 2048,
        'mipBias', 0.0,
        'uploadBudgetPerFrameMs', 2.0,
        'asyncDecode', true,
        'forceWebp', true
    ),
    'netcode', jsonb_build_object(
        'renderDelayMs', 120,
        'adaptiveRenderDelay', true,
        'minRenderDelayMs', 80,
        'maxRenderDelayMs', 220,
        'maxExtrapolationMs', 60,
        'snapshotCoalesceWindowMs', 16,
        'simulatedRttMs', 0,
        'simulatedJitterMs', 0
    ),
    'serverRoomLimits', jsonb_build_object(
        'maxUnitsPerRoom', 40,
        'maxProjectilesPerRoom', 64,
        'broadcastHzOverride', 20
    ),
    'telemetry', jsonb_build_object(
        'sampleRateMs', 250,
        'longTaskThresholdMs', 50,
        'presetLabel', '940mx-tuned-v1',
        'exportRingBufferSize', 120
    )
) || COALESCE(dev_tuning, '{}'::jsonb)
WHERE dev_tuning = '{}'::jsonb
   OR NOT (dev_tuning ? 'displayDefaults')
   OR NOT (dev_tuning ? 'drs')
   OR NOT (dev_tuning ? 'renderPasses')
   OR NOT (dev_tuning ? 'textureBudgets')
   OR NOT (dev_tuning ? 'netcode')
   OR NOT (dev_tuning ? 'serverRoomLimits')
   OR NOT (dev_tuning ? 'telemetry');

COMMIT;
