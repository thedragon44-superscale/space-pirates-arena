-- ============================================================================
-- Migration 036: Pilot Pack Modes (Curated / Weighted Random / Hybrid),
-- Guaranteed Rank Slots, and Integer-Cent Shop Pricing
-- Idempotent & non-destructive.
-- ============================================================================

BEGIN;

-- 1. Extend spa_pilot_pack_configs for curated rosters, guaranteed-rank random rolls,
--    and integer-cent Barracks Shop pricing.
ALTER TABLE public.spa_pilot_pack_configs
    ADD COLUMN IF NOT EXISTS pack_mode VARCHAR(24) NOT NULL DEFAULT 'weighted_random';

ALTER TABLE public.spa_pilot_pack_configs
    ADD COLUMN IF NOT EXISTS guaranteed_pilot_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.spa_pilot_pack_configs
    ADD COLUMN IF NOT EXISTS guaranteed_rank_slug VARCHAR(32)
        REFERENCES public.spa_pilot_ranks(rank_slug) ON DELETE SET NULL;

ALTER TABLE public.spa_pilot_pack_configs
    ADD COLUMN IF NOT EXISTS guaranteed_rank_count SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE public.spa_pilot_pack_configs
    ADD COLUMN IF NOT EXISTS guaranteed_rank_exact BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.spa_pilot_pack_configs
    ADD COLUMN IF NOT EXISTS price_cents BIGINT NOT NULL DEFAULT 0;

ALTER TABLE public.spa_pilot_pack_configs
    ADD COLUMN IF NOT EXISTS is_shop_listed BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Idempotent constraints (allow cards_per_pack = 0 for pure curated packs)
DO $$
BEGIN
    -- Replace legacy cards_per_pack >= 1 check with >= 0 check so pure curated packs can have 0 random rolls
    IF EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'spa_pilot_pack_configs_cards_per_pack_check'
           AND conrelid = 'public.spa_pilot_pack_configs'::regclass
    ) THEN
        ALTER TABLE public.spa_pilot_pack_configs
            DROP CONSTRAINT spa_pilot_pack_configs_cards_per_pack_check;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'chk_spa_pilot_pack_cards_range'
           AND conrelid = 'public.spa_pilot_pack_configs'::regclass
    ) THEN
        ALTER TABLE public.spa_pilot_pack_configs
            ADD CONSTRAINT chk_spa_pilot_pack_cards_range
            CHECK (cards_per_pack >= 0 AND cards_per_pack <= 20);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'chk_spa_pilot_pack_mode'
           AND conrelid = 'public.spa_pilot_pack_configs'::regclass
    ) THEN
        ALTER TABLE public.spa_pilot_pack_configs
            ADD CONSTRAINT chk_spa_pilot_pack_mode
            CHECK (pack_mode IN ('curated', 'weighted_random', 'hybrid'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'chk_spa_pilot_pack_guaranteed_pilots_array'
           AND conrelid = 'public.spa_pilot_pack_configs'::regclass
    ) THEN
        ALTER TABLE public.spa_pilot_pack_configs
            ADD CONSTRAINT chk_spa_pilot_pack_guaranteed_pilots_array
            CHECK (jsonb_typeof(guaranteed_pilot_ids) = 'array');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'chk_spa_pilot_pack_guaranteed_rank_count'
           AND conrelid = 'public.spa_pilot_pack_configs'::regclass
    ) THEN
        ALTER TABLE public.spa_pilot_pack_configs
            ADD CONSTRAINT chk_spa_pilot_pack_guaranteed_rank_count
            CHECK (guaranteed_rank_count >= 0 AND guaranteed_rank_count <= 20);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'chk_spa_pilot_pack_price_cents'
           AND conrelid = 'public.spa_pilot_pack_configs'::regclass
    ) THEN
        ALTER TABLE public.spa_pilot_pack_configs
            ADD CONSTRAINT chk_spa_pilot_pack_price_cents
            CHECK (price_cents >= 0);
    END IF;
END $$;

-- 3. Backfill starter pilots for all existing accounts so starter roster is immediately owned
INSERT INTO public.spa_player_pilots (player_id, pilot_id, owned_count, updated_at)
SELECT pl.id, p.pilot_id, 1, NOW()
  FROM public.players pl
 CROSS JOIN public.spa_pilots p
 WHERE p.is_starter = TRUE
   AND p.is_enabled = TRUE
ON CONFLICT (player_id, pilot_id) DO UPDATE SET
    owned_count = GREATEST(public.spa_player_pilots.owned_count, 1),
    updated_at  = CASE
        WHEN public.spa_player_pilots.owned_count < 1 THEN NOW()
        ELSE public.spa_player_pilots.updated_at
    END;

COMMIT;
