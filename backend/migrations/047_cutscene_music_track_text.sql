-- ============================================================================
-- Space Pirate's Arena — Widen cutscenes.music_track to TEXT (Idempotent)
-- Uploaded MinIO/narrative music URLs exceed the original VARCHAR(64) limit
-- from migration 003. Also updates the default away from the legacy removed
-- 'pit' key and normalizes legacy 'pit'/'boss' rows to 'none'.
-- ============================================================================

BEGIN;

ALTER TABLE public.cutscenes
    ALTER COLUMN music_track TYPE TEXT,
    ALTER COLUMN music_track SET DEFAULT 'none';

UPDATE public.cutscenes
   SET music_track = 'none'
 WHERE LOWER(TRIM(music_track)) IN ('pit', 'boss');

COMMIT;
