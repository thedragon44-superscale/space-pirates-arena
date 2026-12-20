-- ============================================================================
-- Migration 031: Space Pirates Arena — Pilot CCG Economy, Packs & Evolution (Phase 5)
-- Idempotent & non-destructive (100% DB-driven & Admin-configurable):
--   1. spa_pilot_pack_configs         (pack drop weights, cards/pack, crafting grants)
--   2. spa_pilot_dismantle_yields     (per-rank Tier 1-3 crafting yields for excess dupes)
--   3. spa_player_pilots              (player pilot inventory: owned_count per pilot_id)
--   4. spa_player_crafting_resources  (player Tier 1-3 crafting stock + unopened packs)
--   5. campaign_missions columns      (reward_pack_slug, reward_pack_count, reward_crafting_resources)
-- ============================================================================

BEGIN;

-- 1. Pilot Pack Configurations (DB-driven drop tables)
CREATE TABLE IF NOT EXISTS public.spa_pilot_pack_configs (
    pack_slug         VARCHAR(64) PRIMARY KEY,
    display_name      VARCHAR(96) NOT NULL,
    description       TEXT NOT NULL DEFAULT '',
    cards_per_pack    SMALLINT NOT NULL DEFAULT 3 CHECK (cards_per_pack >= 1 AND cards_per_pack <= 20),
    rank_weights_json JSONB NOT NULL DEFAULT '{}'::jsonb
                          CHECK (jsonb_typeof(rank_weights_json) = 'object'),
    tier1_grant       INTEGER NOT NULL DEFAULT 0 CHECK (tier1_grant >= 0),
    tier2_grant       INTEGER NOT NULL DEFAULT 0 CHECK (tier2_grant >= 0),
    tier3_grant       INTEGER NOT NULL DEFAULT 0 CHECK (tier3_grant >= 0),
    is_enabled        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Per-Rank Duplicate Dismantle Yields (Tier 1-3 crafting materials)
CREATE TABLE IF NOT EXISTS public.spa_pilot_dismantle_yields (
    rank_slug   VARCHAR(32) PRIMARY KEY REFERENCES public.spa_pilot_ranks(rank_slug) ON DELETE CASCADE,
    tier1_yield INTEGER NOT NULL DEFAULT 0 CHECK (tier1_yield >= 0),
    tier2_yield INTEGER NOT NULL DEFAULT 0 CHECK (tier2_yield >= 0),
    tier3_yield INTEGER NOT NULL DEFAULT 0 CHECK (tier3_yield >= 0),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Player Pilot Inventory (owned copy counts per unique pilot_id)
CREATE TABLE IF NOT EXISTS public.spa_player_pilots (
    player_id   INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    pilot_id    INTEGER NOT NULL REFERENCES public.spa_pilots(pilot_id) ON DELETE CASCADE,
    owned_count INTEGER NOT NULL DEFAULT 0 CHECK (owned_count >= 0),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (player_id, pilot_id)
);

CREATE INDEX IF NOT EXISTS idx_spa_player_pilots_player
    ON public.spa_player_pilots (player_id)
    WHERE owned_count > 0;

-- 4. Player Tier 1-3 Crafting Resources & Unopened Pilot Packs
CREATE TABLE IF NOT EXISTS public.spa_player_crafting_resources (
    player_id  INTEGER PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
    tier1_qty  BIGINT NOT NULL DEFAULT 0 CHECK (tier1_qty >= 0),
    tier2_qty  BIGINT NOT NULL DEFAULT 0 CHECK (tier2_qty >= 0),
    tier3_qty  BIGINT NOT NULL DEFAULT 0 CHECK (tier3_qty >= 0),
    packs_json JSONB NOT NULL DEFAULT '{}'::jsonb
                   CHECK (jsonb_typeof(packs_json) = 'object'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Idempotent Starter Seeds (Pack Configs & Dismantle Yields)
INSERT INTO public.spa_pilot_pack_configs (
    pack_slug, display_name, description, cards_per_pack, rank_weights_json,
    tier1_grant, tier2_grant, tier3_grant, is_enabled
) VALUES
    (
        'standard_recruit_pack', 'Standard Recruit Pack',
        'Campaign sortie reward pack containing Ensigns with a chance for junior officers.',
        3, '{"ensign": 70, "lieutenant": 20, "commander": 8, "captain": 2}'::jsonb,
        25, 5, 0, TRUE
    ),
    (
        'officer_commission_pack', 'Officer Commission Pack',
        'Veteran campaign requisition pack weighted toward Lieutenants, Commanders, and Captains.',
        3, '{"ensign": 30, "lieutenant": 32, "commander": 22, "captain": 13, "admiral": 3}'::jsonb,
        40, 15, 2, TRUE
    ),
    (
        'command_requisition_pack', 'Fleet Command Requisition',
        'High-command supply drop with elevated officer odds and rare Admiral / Grand Admiral pulls.',
        5, '{"ensign": 15, "lieutenant": 25, "commander": 25, "captain": 22, "admiral": 11, "grand_admiral": 2}'::jsonb,
        60, 25, 8, TRUE
    )
ON CONFLICT (pack_slug) DO NOTHING;

INSERT INTO public.spa_pilot_dismantle_yields (rank_slug, tier1_yield, tier2_yield, tier3_yield) VALUES
    ('ensign',        15,  0,  0),
    ('lieutenant',    25,  8,  0),
    ('commander',     35, 16,  2),
    ('captain',       45, 28,  6),
    ('admiral',       60, 45, 16),
    ('grand_admiral', 90, 75, 35)
ON CONFLICT (rank_slug) DO NOTHING;

-- 6. Extend campaign_missions with DB-driven pilot pack & Tier 1-3 crafting reward columns
ALTER TABLE public.campaign_missions
    ADD COLUMN IF NOT EXISTS reward_pack_slug VARCHAR(64)
        REFERENCES public.spa_pilot_pack_configs(pack_slug) ON DELETE SET NULL;

ALTER TABLE public.campaign_missions
    ADD COLUMN IF NOT EXISTS reward_pack_count SMALLINT NOT NULL DEFAULT 1
        CHECK (reward_pack_count >= 0);

ALTER TABLE public.campaign_missions
    ADD COLUMN IF NOT EXISTS reward_crafting_resources JSONB NOT NULL DEFAULT '{"tier1": 40, "tier2": 10, "tier3": 0}'::jsonb
        CHECK (jsonb_typeof(reward_crafting_resources) = 'object');

-- Seed default pack slug onto existing campaign missions that have none yet
UPDATE public.campaign_missions
   SET reward_pack_slug = CASE
       WHEN mission_order >= 5 THEN 'command_requisition_pack'
       WHEN mission_order >= 3 THEN 'officer_commission_pack'
       ELSE 'standard_recruit_pack'
   END
 WHERE reward_pack_slug IS NULL;

COMMIT;
