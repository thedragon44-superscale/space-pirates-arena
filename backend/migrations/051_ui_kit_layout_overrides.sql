-- ============================================================================
-- Migration 051: UI Kit Layout & Dimension Overrides (Idempotent)
-- ============================================================================
-- Extends `public.ui_kits` with bounded `layout_overrides JSONB` so each UI
-- kit profile carries its per-region layout tuning when cloned or activated.
-- ============================================================================

BEGIN;

ALTER TABLE public.ui_kits
    ADD COLUMN IF NOT EXISTS layout_overrides JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMIT;
