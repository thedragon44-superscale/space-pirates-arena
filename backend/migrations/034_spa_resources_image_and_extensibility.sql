-- ============================================================================
-- Migration 034: Dynamic Admin Resources & MinIO Resource Image Assets
-- ============================================================================

BEGIN;

-- 1. Optional MinIO resource icon/artwork key (matches spa_pilots / lore_nations pipeline)
ALTER TABLE public.spa_resources
    ADD COLUMN IF NOT EXISTS image_asset_key TEXT NOT NULL DEFAULT '';

-- 2. Relax tier_rank cap from 1..5 to 1..99 so admins can add unlimited custom tiers
ALTER TABLE public.spa_resources
    DROP CONSTRAINT IF EXISTS spa_resources_tier_rank_check;

ALTER TABLE public.spa_resources
    ADD CONSTRAINT spa_resources_tier_rank_check
    CHECK ((tier_rank >= 1) AND (tier_rank <= 99));

-- 3. Enforce FlatBuffers ResourceType ubyte wire range (1..255; 0 is reserved for None)
ALTER TABLE public.spa_resources
    DROP CONSTRAINT IF EXISTS spa_resources_enum_code_check;

ALTER TABLE public.spa_resources
    ADD CONSTRAINT spa_resources_enum_code_check
    CHECK ((enum_code >= 1) AND (enum_code <= 255));

COMMIT;
