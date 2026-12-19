-- ============================================================================
-- Space Pirate's Arena — MinIO Sound Effects (SFX) Category & Cue Slot Bindings
-- Extends public.narrative_assets to accept category = 'sfx' and creates
-- public.spa_sfx_bindings to map semantic cue keys (ui.*, combat.*) to uploaded SFX.
-- ============================================================================

BEGIN;

ALTER TABLE public.narrative_assets
    DROP CONSTRAINT IF EXISTS narrative_assets_category_check;

ALTER TABLE public.narrative_assets
    ADD CONSTRAINT narrative_assets_category_check
    CHECK (category IN ('portrait', 'backdrop', 'voice', 'music', 'sfx'));

CREATE TABLE IF NOT EXISTS public.spa_sfx_bindings (
    cue_key VARCHAR(64) PRIMARY KEY,
    asset_id INTEGER NOT NULL REFERENCES public.narrative_assets(id) ON DELETE CASCADE,
    file_path TEXT NOT NULL,
    gain REAL NOT NULL DEFAULT 1.0,
    pitch_jitter REAL NOT NULL DEFAULT 0.06,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_spa_sfx_bindings_asset_id
    ON public.spa_sfx_bindings (asset_id);

COMMIT;
