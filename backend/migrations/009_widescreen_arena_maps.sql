-- ============================================================================
-- Migration 009: Widescreen Arena Maps (3200 x 1800, 16:9)
-- Idempotent & non-destructive:
--   - Proportionally rescales map_env_placements (pos_x, pos_y) on square or
--     legacy 2800x1400 'arena' maps BEFORE updating map dimensions
--   - Updates those 'arena' maps to 3200 x 1800
--   - Updates square or legacy 2800x1400 spa_rulesets to 3200 x 1800
-- ============================================================================

BEGIN;

-- 1. Proportionally rescale placements on square/legacy arena maps BEFORE changing dimensions
UPDATE public.map_env_placements p
SET
  pos_x = ROUND((p.pos_x / GREATEST(m.width, 1)) * 3200.0),
  pos_y = ROUND((p.pos_y / GREATEST(m.height, 1)) * 1800.0)
FROM public.maps m
WHERE p.map_id = m.map_id
  AND m.map_type = 'arena'
  AND (
    m.width = m.height
    OR (m.width = 2800 AND m.height = 1400)
  );

-- 2. Normalize square/legacy arena maps to 3200 x 1800 widescreen
UPDATE public.maps
SET
  width = 3200,
  height = 1800,
  updated_at = NOW()
WHERE map_type = 'arena'
  AND (
    width = height
    OR (width = 2800 AND height = 1400)
  );

-- 3. Normalize square/legacy ruleset arena dimensions to 3200 x 1800 widescreen
UPDATE public.spa_rulesets
SET
  arena_width = 3200,
  arena_height = 1800,
  updated_at = NOW()
WHERE arena_width = arena_height
   OR (arena_width = 2800 AND arena_height = 1400);

COMMIT;
