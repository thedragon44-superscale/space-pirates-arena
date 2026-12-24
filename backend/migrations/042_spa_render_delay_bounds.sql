-- ============================================================================
-- Migration 042: Global Network Interpolation Safety Bounds (spa_rulesets.tuning)
-- ============================================================================
-- Seeds hard client interpolation render-delay clamp bounds (minRenderDelayMs,
-- maxRenderDelayMs) into spa_rulesets.tuning JSONB so all players share identical
-- anti-abuse network bounds controlled from the Admin Suite, while client-side
-- graphics/pacing preferences remain strictly per-device in localStorage.
--
-- Idempotent: only inserts missing JSONB keys; preserves existing manual edits.
-- ============================================================================

BEGIN;

UPDATE public.spa_rulesets
SET tuning = jsonb_build_object(
    'minRenderDelayMs', 65,
    'maxRenderDelayMs', 200
) || COALESCE(tuning, '{}'::jsonb)
WHERE NOT (COALESCE(tuning, '{}'::jsonb) ? 'minRenderDelayMs')
   OR NOT (COALESCE(tuning, '{}'::jsonb) ? 'maxRenderDelayMs');

COMMIT;
