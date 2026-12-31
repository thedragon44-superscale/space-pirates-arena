-- ============================================================================
-- Migration 064: Dev Draft Pipeline (Content Lanes + Sim Config Lanes)
-- ============================================================================
-- 100% idempotent & re-run safe:
--   - Adds author_id, is_published, is_sandbox_active, and self-referencing
--     base_id to all 10 draft-enabled tables (Phase 1 Content + Phase 2 Sim).
--   - Backfills existing rows ONLY on first application (guarded by column
--     existence in information_schema.columns) so re-running never overwrites
--     live/draft states created afterwards.
--   - For maps and env_blueprints, existing is_universal=TRUE rows backfill as
--     published (author_id=NULL) while existing private rows (is_universal=FALSE)
--     backfill as unpublished drafts owned by owner_player_id.
--   - Replaces campaign_missions table-wide UNIQUE(campaign_id, mission_order)
--     with a partial unique index WHERE is_published = TRUE so draft clones
--     can target live mission orders without colliding.
--   - Adds composite (is_published, author_id, is_sandbox_active) indexes and
--     partial base_id indexes on all 10 tables.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Content Lanes
-- ----------------------------------------------------------------------------

-- 1a. public.campaign_missions (PK: id INTEGER)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'campaign_missions' AND column_name = 'is_published'
    ) THEN
        ALTER TABLE public.campaign_missions ADD COLUMN is_published BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE public.campaign_missions ALTER COLUMN is_published SET DEFAULT FALSE;
    END IF;
END $$;

ALTER TABLE public.campaign_missions
    ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES public.players(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_sandbox_active BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS base_id INTEGER REFERENCES public.campaign_missions(id) ON DELETE SET NULL;

-- Replace table-wide UNIQUE(campaign_id, mission_order) with partial unique index for live missions only
DO $$
DECLARE
    v_conname TEXT;
BEGIN
    FOR v_conname IN
        SELECT c.conname
          FROM pg_constraint c
         WHERE c.conrelid = 'public.campaign_missions'::regclass
           AND c.contype = 'u'
           AND (
               SELECT array_agg(a.attname::text ORDER BY a.attname::text)
                 FROM pg_attribute a
                WHERE a.attrelid = c.conrelid
                  AND a.attnum = ANY(c.conkey)
           ) = ARRAY['campaign_id', 'mission_order']
    LOOP
        EXECUTE format('ALTER TABLE public.campaign_missions DROP CONSTRAINT %I', v_conname);
    END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_campaign_missions_live_order
    ON public.campaign_missions (campaign_id, mission_order)
    WHERE is_published = TRUE;

CREATE INDEX IF NOT EXISTS idx_campaign_missions_draft_lane
    ON public.campaign_missions (is_published, author_id, is_sandbox_active);

CREATE INDEX IF NOT EXISTS idx_campaign_missions_base_id
    ON public.campaign_missions (base_id)
    WHERE base_id IS NOT NULL;

-- 1b. public.cutscenes (PK: id INTEGER)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'cutscenes' AND column_name = 'is_published'
    ) THEN
        ALTER TABLE public.cutscenes ADD COLUMN is_published BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE public.cutscenes ALTER COLUMN is_published SET DEFAULT FALSE;
    END IF;
END $$;

ALTER TABLE public.cutscenes
    ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES public.players(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_sandbox_active BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS base_id INTEGER REFERENCES public.cutscenes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_cutscenes_draft_lane
    ON public.cutscenes (is_published, author_id, is_sandbox_active);

CREATE INDEX IF NOT EXISTS idx_cutscenes_base_id
    ON public.cutscenes (base_id)
    WHERE base_id IS NOT NULL;

-- 1c. public.spa_pilots (PK: pilot_id INTEGER)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'spa_pilots' AND column_name = 'is_published'
    ) THEN
        ALTER TABLE public.spa_pilots ADD COLUMN is_published BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE public.spa_pilots ALTER COLUMN is_published SET DEFAULT FALSE;
    END IF;
END $$;

ALTER TABLE public.spa_pilots
    ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES public.players(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_sandbox_active BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS base_id INTEGER REFERENCES public.spa_pilots(pilot_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_spa_pilots_draft_lane
    ON public.spa_pilots (is_published, author_id, is_sandbox_active);

CREATE INDEX IF NOT EXISTS idx_spa_pilots_base_id
    ON public.spa_pilots (base_id)
    WHERE base_id IS NOT NULL;

-- 1d. public.maps (PK: map_id INTEGER) — preserves existing is_universal / owner_player_id split
DO $$
DECLARE
    v_had_col BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'maps' AND column_name = 'is_published'
    ) INTO v_had_col;

    ALTER TABLE public.maps
        ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES public.players(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS is_sandbox_active BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS base_id INTEGER REFERENCES public.maps(map_id) ON DELETE SET NULL;

    IF NOT v_had_col THEN
        UPDATE public.maps
           SET is_published = COALESCE(is_universal, TRUE),
               author_id    = CASE WHEN COALESCE(is_universal, TRUE) THEN NULL ELSE owner_player_id END,
               is_sandbox_active = FALSE,
               base_id      = NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_maps_draft_lane
    ON public.maps (is_published, author_id, is_sandbox_active);

CREATE INDEX IF NOT EXISTS idx_maps_base_id
    ON public.maps (base_id)
    WHERE base_id IS NOT NULL;

-- 1e. public.env_blueprints (PK: blueprint_id INTEGER) — preserves existing is_universal / owner_player_id split
DO $$
DECLARE
    v_had_col BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'env_blueprints' AND column_name = 'is_published'
    ) INTO v_had_col;

    ALTER TABLE public.env_blueprints
        ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES public.players(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS is_sandbox_active BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS base_id INTEGER REFERENCES public.env_blueprints(blueprint_id) ON DELETE SET NULL;

    IF NOT v_had_col THEN
        UPDATE public.env_blueprints
           SET is_published = COALESCE(is_universal, TRUE),
               author_id    = CASE WHEN COALESCE(is_universal, TRUE) THEN NULL ELSE owner_player_id END,
               is_sandbox_active = FALSE,
               base_id      = NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_env_blueprints_draft_lane
    ON public.env_blueprints (is_published, author_id, is_sandbox_active);

CREATE INDEX IF NOT EXISTS idx_env_blueprints_base_id
    ON public.env_blueprints (base_id)
    WHERE base_id IS NOT NULL;

-- 1f. public.narrative_assets (PK: id INTEGER)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'narrative_assets' AND column_name = 'is_published'
    ) THEN
        ALTER TABLE public.narrative_assets ADD COLUMN is_published BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE public.narrative_assets ALTER COLUMN is_published SET DEFAULT FALSE;
    END IF;
END $$;

ALTER TABLE public.narrative_assets
    ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES public.players(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_sandbox_active BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS base_id INTEGER REFERENCES public.narrative_assets(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_narrative_assets_draft_lane
    ON public.narrative_assets (is_published, author_id, is_sandbox_active);

CREATE INDEX IF NOT EXISTS idx_narrative_assets_base_id
    ON public.narrative_assets (base_id)
    WHERE base_id IS NOT NULL;

-- 1g. public.sp_cosmetic_kits (PK: id INTEGER)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'sp_cosmetic_kits' AND column_name = 'is_published'
    ) THEN
        ALTER TABLE public.sp_cosmetic_kits ADD COLUMN is_published BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE public.sp_cosmetic_kits ALTER COLUMN is_published SET DEFAULT FALSE;
    END IF;
END $$;

ALTER TABLE public.sp_cosmetic_kits
    ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES public.players(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_sandbox_active BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS base_id INTEGER REFERENCES public.sp_cosmetic_kits(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sp_cosmetic_kits_draft_lane
    ON public.sp_cosmetic_kits (is_published, author_id, is_sandbox_active);

CREATE INDEX IF NOT EXISTS idx_sp_cosmetic_kits_base_id
    ON public.sp_cosmetic_kits (base_id)
    WHERE base_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Sim Config Lanes (Phase 2)
-- ----------------------------------------------------------------------------

-- 2a. public.spa_unit_configs (PK: unit_class VARCHAR/TEXT)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'spa_unit_configs' AND column_name = 'is_published'
    ) THEN
        ALTER TABLE public.spa_unit_configs ADD COLUMN is_published BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE public.spa_unit_configs ALTER COLUMN is_published SET DEFAULT FALSE;
    END IF;
END $$;

ALTER TABLE public.spa_unit_configs
    ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES public.players(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_sandbox_active BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS base_id TEXT REFERENCES public.spa_unit_configs(unit_class) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_spa_unit_configs_draft_lane
    ON public.spa_unit_configs (is_published, author_id, is_sandbox_active);

CREATE INDEX IF NOT EXISTS idx_spa_unit_configs_base_id
    ON public.spa_unit_configs (base_id)
    WHERE base_id IS NOT NULL;

-- 2b. public.spa_rulesets (PK: ruleset_id INTEGER)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'spa_rulesets' AND column_name = 'is_published'
    ) THEN
        ALTER TABLE public.spa_rulesets ADD COLUMN is_published BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE public.spa_rulesets ALTER COLUMN is_published SET DEFAULT FALSE;
    END IF;
END $$;

ALTER TABLE public.spa_rulesets
    ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES public.players(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_sandbox_active BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS base_id INTEGER REFERENCES public.spa_rulesets(ruleset_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_spa_rulesets_draft_lane
    ON public.spa_rulesets (is_published, author_id, is_sandbox_active);

CREATE INDEX IF NOT EXISTS idx_spa_rulesets_base_id
    ON public.spa_rulesets (base_id)
    WHERE base_id IS NOT NULL;

-- 2c. public.spa_game_modes (PK: mode_key VARCHAR/TEXT)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'spa_game_modes' AND column_name = 'is_published'
    ) THEN
        ALTER TABLE public.spa_game_modes ADD COLUMN is_published BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE public.spa_game_modes ALTER COLUMN is_published SET DEFAULT FALSE;
    END IF;
END $$;

ALTER TABLE public.spa_game_modes
    ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES public.players(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_sandbox_active BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS base_id TEXT REFERENCES public.spa_game_modes(mode_key) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_spa_game_modes_draft_lane
    ON public.spa_game_modes (is_published, author_id, is_sandbox_active);

CREATE INDEX IF NOT EXISTS idx_spa_game_modes_base_id
    ON public.spa_game_modes (base_id)
    WHERE base_id IS NOT NULL;

COMMIT;
