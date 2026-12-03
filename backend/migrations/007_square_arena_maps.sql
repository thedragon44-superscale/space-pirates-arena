-- ============================================================================
-- Migration 007: Square Arena Maps (2400 x 2400) for Cardinal Seats (N/S/E/W)
-- Idempotent & non-destructive:
--   - Sets spa_rulesets arena_width & arena_height to 2400 x 2400 when non-square
--   - Converts non-square 'arena' maps to 2400 x 2400 and proportionally rescales
--     existing map_env_placements (pos_x, pos_y) so authored landmarks stay balanced
-- ============================================================================

BEGIN;

-- 1. Proportionally rescale placements on any non-square arena map BEFORE changing map dimensions
UPDATE public.map_env_placements p
SET
  pos_x = ROUND((p.pos_x / GREATEST(m.width, 1)) * 2400.0),
  pos_y = ROUND((p.pos_y / GREATEST(m.height, 1)) * 2400.0)
FROM public.maps m
WHERE p.map_id = m.map_id
  AND m.map_type = 'arena'
  AND m.width <> m.height;

-- 2. Normalize all arena maps to 2400 x 2400 square
UPDATE public.maps
SET
  width = 2400,
  height = 2400,
  updated_at = NOW()
WHERE map_type = 'arena'
  AND (width <> 2400 OR height <> 2400);

-- 3. Normalize ruleset arena dimensions to 2400 x 2400 square
UPDATE public.spa_rulesets
SET
  arena_width = 2400,
  arena_height = 2400,
  updated_at = NOW()
WHERE arena_width <> arena_height
   OR (arena_width = 2800 AND arena_height = 1400);

COMMIT;
