-- ============================================================================
-- Migration 053: Cosmetic Kit Textile & Print Catalog (Hybrid GPU Patterns)
-- Non-destructive & idempotent:
--   - Adds pattern_key TEXT NOT NULL DEFAULT '' for semantic textile/print keys.
--   - Widens pattern_type CHECK constraint to support:
--       0..15  : Tactical & Sci-Fi procedural patterns (legacy + v2)
--       16..35 : Procedural textile & print patterns (checks, stripes, geometrics, weaves)
--       40..64 : Atlas-backed ornate weave/motif/pictorial patterns (TEXTURE_2D_ARRAY layers 0..24)
--   - Backfills pattern_key on existing rows where pattern_key = ''.
-- ============================================================================

BEGIN;

-- 1. Add pattern_key column idempotently
ALTER TABLE public.sp_cosmetic_kits
    ADD COLUMN IF NOT EXISTS pattern_key TEXT NOT NULL DEFAULT '';

-- 2. Drop existing pattern_type CHECK constraint(s) and replace with expanded range
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.sp_cosmetic_kits'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%pattern_type%'
    LOOP
        EXECUTE format('ALTER TABLE public.sp_cosmetic_kits DROP CONSTRAINT IF EXISTS %I', r.conname);
    END LOOP;
END $$;

ALTER TABLE public.sp_cosmetic_kits
    ADD CONSTRAINT chk_sp_cosmetic_kits_pattern_type
        CHECK (
            (pattern_type >= 0 AND pattern_type <= 35)
            OR (pattern_type >= 40 AND pattern_type <= 64)
        );

-- 3. Backfill semantic pattern_key for existing rows with blank pattern_key
UPDATE public.sp_cosmetic_kits
SET pattern_key = CASE pattern_type
    WHEN 0  THEN 'luma_split'
    WHEN 1  THEN 'racing_stripes'
    WHEN 2  THEN 'hazard_chevrons'
    WHEN 3  THEN 'splinter_camo'
    WHEN 4  THEN 'hex_armor'
    WHEN 5  THEN 'nose_to_tail_fade'
    WHEN 6  THEN 'energy_veins'
    WHEN 7  THEN 'holo_sheen'
    WHEN 8  THEN 'digital_tigerstripe'
    WHEN 9  THEN 'dazzle_naval'
    WHEN 10 THEN 'circuit_traces'
    WHEN 11 THEN 'carbon_twill'
    WHEN 12 THEN 'damascus_swirls'
    WHEN 13 THEN 'galaxy_portal'
    WHEN 14 THEN 'industrial_stencil'
    WHEN 15 THEN 'plasma_cracks'
    ELSE ''
END
WHERE pattern_key = '';

COMMIT;
