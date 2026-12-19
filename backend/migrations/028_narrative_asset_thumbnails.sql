-- ============================================================================
-- Space Pirate's Arena — Narrative Asset Thumbnails (Idempotent)
-- Adds optional thumbnail_path to public.narrative_assets so visual grids
-- load lightweight 256px WebP thumbnails instead of full-resolution assets.
-- ============================================================================

BEGIN;

ALTER TABLE public.narrative_assets
    ADD COLUMN IF NOT EXISTS thumbnail_path TEXT NOT NULL DEFAULT '';

COMMIT;
