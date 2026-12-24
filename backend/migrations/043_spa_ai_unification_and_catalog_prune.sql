-- ============================================================================
-- Migration 043: Unified AI Formations & Clean-Slate Officer/Skill/Perk Prune
-- ============================================================================
-- 1. Expands spa_catalog_doctrines_formation_shape_check to cover all 12
--    canonical geometries implemented in computeFormationSlot (+ aliases).
-- 2. Clears unused default_base_loop_slug on stationary base/flagship hulls
--    (is_base = TRUE), which are never hydrated by the pilot brain.
-- 3. One-time clean-slate prune (guarded by spa_one_shot_migrations so re-runs
--    NEVER wipe newly authored doctrines, skills, or perks):
--      - KEEPS all 5 is_ensign_default = TRUE system layer fallbacks
--      - KEEPS all 8 is_drone_fallback = TRUE class-locked drone base loops
--      - KEEPS all Rank-1 brain_layer = 'base_loop' pilot doctrines
--      - DELETES all officer doctrines (formation, targeting, tactical, macro
--        where is_ensign_default = FALSE AND is_drone_fallback = FALSE)
--      - DELETES all rows in spa_catalog_skills and spa_catalog_perks
--      (Cascades cleanly to spa_pilot_kit_doctrines / _skills / _perks.)
-- ============================================================================

BEGIN;

-- 1. Unify formation_shape CHECK constraint with Go computeFormationSlot & UI
ALTER TABLE public.spa_catalog_doctrines
    DROP CONSTRAINT IF EXISTS spa_catalog_doctrines_formation_shape_check;

ALTER TABLE public.spa_catalog_doctrines
    ADD CONSTRAINT spa_catalog_doctrines_formation_shape_check
    CHECK (formation_shape IN (
        'none', 'wedge', 'line', 'flank', 'guard', 'guard_ring',
        'column', 'diamond', 'echelon', 'echelon_left', 'echelon_right',
        'phalanx', 'crescent', 'skirmish_spread'
    ));

-- 2. Clear unused default_base_loop_slug on base/flagship hulls (never pilot-hydrated)
UPDATE public.spa_unit_configs
   SET default_base_loop_slug = NULL
 WHERE is_base = TRUE
   AND default_base_loop_slug IS NOT NULL;

-- 3. Guarded one-time clean-slate catalog prune (safe & idempotent on re-run)
CREATE TABLE IF NOT EXISTS public.spa_one_shot_migrations (
    migration_key VARCHAR(80) PRIMARY KEY,
    applied_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM public.spa_one_shot_migrations
         WHERE migration_key = '043_spa_ai_catalog_prune'
    ) THEN
        -- Prune all non-default officer doctrines (Ranks 2-6), keeping all
        -- is_ensign_default, is_drone_fallback, and brain_layer = 'base_loop' rows.
        DELETE FROM public.spa_catalog_doctrines
         WHERE is_ensign_default = FALSE
           AND is_drone_fallback = FALSE
           AND brain_layer <> 'base_loop';

        -- Prune all skills and perks (kit bindings cascade via ON DELETE CASCADE)
        DELETE FROM public.spa_catalog_skills;
        DELETE FROM public.spa_catalog_perks;

        INSERT INTO public.spa_one_shot_migrations (migration_key)
        VALUES ('043_spa_ai_catalog_prune');
    END IF;
END $$;

COMMIT;
