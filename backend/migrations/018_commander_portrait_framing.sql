-- ============================================================================
-- Space Pirate's Arena — Main Commander Portrait Framing (Lore AI Commanders)
-- Adds portrait_framing_json JSONB to public.spa_ai_commanders so the main
-- commander portrait can store scale, X/Y offset, and horizontal flip.
-- ============================================================================

BEGIN;

ALTER TABLE public.spa_ai_commanders
    ADD COLUMN IF NOT EXISTS portrait_framing_json JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMIT;
