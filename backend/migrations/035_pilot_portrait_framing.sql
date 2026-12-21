-- ============================================================================
-- Migration 035: Pilot Card Portrait Framing (Idempotent)
-- Adds portrait_framing_json JSONB to public.spa_pilots so pilot card portraits
-- can store scale (zoom) and X/Y offset percentages.
-- ============================================================================

BEGIN;

ALTER TABLE public.spa_pilots
    ADD COLUMN IF NOT EXISTS portrait_framing_json JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMIT;
