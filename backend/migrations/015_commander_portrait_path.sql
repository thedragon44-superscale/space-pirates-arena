-- ============================================================================
-- Space Pirate's Arena — Decoupled Commander Portrait Path (Lore AI Commanders)
-- Allows uploading/assigning custom portraits directly to spa_ai_commanders
-- independently of Campaign narrative_characters.
-- ============================================================================

BEGIN;

ALTER TABLE public.spa_ai_commanders
    ADD COLUMN IF NOT EXISTS portrait_path TEXT NOT NULL DEFAULT '';

COMMIT;
