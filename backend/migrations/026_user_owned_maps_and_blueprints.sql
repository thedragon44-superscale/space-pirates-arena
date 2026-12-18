-- ============================================================================
-- Migration 026: User-Owned Maps & Environment Blueprints
-- Idempotent & non-destructive:
--   - Adds owner_player_id (nullable FK -> players.id, ON DELETE CASCADE)
--     and is_universal (BOOLEAN NOT NULL DEFAULT TRUE) to maps & env_blueprints.
--   - Existing seeded/admin maps and blueprints remain universal (main roster).
--   - Player-created rows are inserted with owner_player_id = player.id and
--     is_universal = FALSE until a house_admin promotes them.
-- ============================================================================

BEGIN;

-- 1. maps ownership & visibility
ALTER TABLE public.maps
    ADD COLUMN IF NOT EXISTS owner_player_id INTEGER
        REFERENCES public.players(id) ON DELETE CASCADE;

ALTER TABLE public.maps
    ADD COLUMN IF NOT EXISTS is_universal BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_maps_visibility_owner
    ON public.maps (is_universal, owner_player_id);

-- 2. env_blueprints ownership & visibility
ALTER TABLE public.env_blueprints
    ADD COLUMN IF NOT EXISTS owner_player_id INTEGER
        REFERENCES public.players(id) ON DELETE CASCADE;

ALTER TABLE public.env_blueprints
    ADD COLUMN IF NOT EXISTS is_universal BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_env_blueprints_visibility_owner
    ON public.env_blueprints (is_universal, owner_player_id);

COMMIT;
