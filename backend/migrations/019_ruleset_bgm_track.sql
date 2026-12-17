-- ============================================================================
-- Space Pirate's Arena — Ruleset Background Music Columns
-- Adds bgm_track (default active Arena match BGM) and menu_bgm_track
-- (global menu BGM) to public.spa_rulesets.
-- Values are built-in keys ("pit", "boss", "none") or bundled asset keys
-- ("bundled:<filename.mp3>").
-- ============================================================================

BEGIN;

ALTER TABLE public.spa_rulesets
    ADD COLUMN IF NOT EXISTS bgm_track TEXT NOT NULL DEFAULT 'pit',
    ADD COLUMN IF NOT EXISTS menu_bgm_track TEXT NOT NULL DEFAULT 'none';

COMMIT;
