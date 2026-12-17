-- ============================================================================
-- Migration 025: Add "base" Squad Doctrine Compatibility (ally / enemy base)
-- Idempotent & non-destructive:
--   Appends "base" to public.spa_unit_configs.compatible_doctrines for all
--   non-base, non-harvester units (combat & repair, matching "flagship") that
--   do not already include it.
-- ============================================================================

BEGIN;

UPDATE public.spa_unit_configs
SET compatible_doctrines = COALESCE(compatible_doctrines, '[]'::jsonb) || '["base"]'::jsonb
WHERE is_base = FALSE
  AND is_harvester = FALSE
  AND NOT (COALESCE(compatible_doctrines, '[]'::jsonb) ? 'base');

COMMIT;
