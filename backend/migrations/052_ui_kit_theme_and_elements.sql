-- ============================================================================
-- Migration 052: UI Kit Global Theme Tokens & Per-Element Overrides (Idempotent)
-- ============================================================================
-- Extends `public.ui_kits` with `theme_tokens JSONB` (global --spa-* color &
-- bundled font overrides) and `element_overrides JSONB` (per-element data-ui-id
-- geometry, typography, color, and visibility overrides).
-- ============================================================================

BEGIN;

ALTER TABLE public.ui_kits
    ADD COLUMN IF NOT EXISTS theme_tokens JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS element_overrides JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMIT;
