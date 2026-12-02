-- ============================================================================
-- Space Pirate's Arena — Per-Sprite Framing Controls (Full-Stage & Comms-HUD)
-- Adds framing_json JSONB to public.narrative_expressions so full-body sprites
-- can store default scale, X/Y offset, and horizontal flip for both Full-Stage
-- Cutscenes and compact Comms-HUD corner popups.
-- ============================================================================

BEGIN;

ALTER TABLE public.narrative_expressions
    ADD COLUMN IF NOT EXISTS framing_json JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMIT;
