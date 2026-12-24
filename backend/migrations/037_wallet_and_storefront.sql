-- ============================================================================
-- Migration 037: Space Bucks Microtransaction Wallet & Pilot/Pack Storefront
-- Idempotent & non-destructive:
--   - Integer BIGINT cents only (zero floats for currency).
--   - Space Bucks (players.balance_cents) are valued 1:1 with USD cents and are
--     minted/granted/regulated strictly by super_admin or Stripe webhook top-ups.
--   - Storefront sells digital Pilot Card Packs & Individual Pilots in Space Bucks,
--     keeping full parity with spa_pilot_pack_configs & spa_pilots.
-- ============================================================================

BEGIN;

-- 1. Player Space Bucks Balance (integer cents, 1:1 with USD cents, never negative)
ALTER TABLE public.players
    ADD COLUMN IF NOT EXISTS balance_cents BIGINT NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'chk_players_balance_cents_nonneg'
           AND conrelid = 'public.players'::regclass
    ) THEN
        ALTER TABLE public.players
            ADD CONSTRAINT chk_players_balance_cents_nonneg
            CHECK (balance_cents >= 0);
    END IF;
END $$;

-- 2. Immutable Space Bucks Ledger (append-only audit trail of every mint/grant/spend)
CREATE TABLE IF NOT EXISTS public.player_wallet_ledger (
    id                  BIGSERIAL PRIMARY KEY,
    player_id           INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    delta_cents         BIGINT NOT NULL,
    balance_after_cents BIGINT NOT NULL CHECK (balance_after_cents >= 0),
    reason              VARCHAR(64) NOT NULL,
    reference_type      VARCHAR(32) NOT NULL DEFAULT '',
    reference_id        VARCHAR(128) NOT NULL DEFAULT '',
    actor_player_id     INTEGER NULL REFERENCES public.players(id) ON DELETE SET NULL,
    note                TEXT NOT NULL DEFAULT '',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_wallet_ledger_player
    ON public.player_wallet_ledger (player_id, id DESC);

-- 3. Super-Admin Regulated Space Bucks Top-Up Bundles (Real Money -> Space Bucks 1:1)
CREATE TABLE IF NOT EXISTS public.space_bucks_bundles (
    id                BIGSERIAL PRIMARY KEY,
    slug              VARCHAR(64) NOT NULL UNIQUE,
    display_name      VARCHAR(120) NOT NULL,
    description       TEXT NOT NULL DEFAULT '',
    usd_cents         BIGINT NOT NULL CHECK (usd_cents >= 50),
    space_bucks_cents BIGINT NOT NULL CHECK (space_bucks_cents >= 50),
    bonus_cents       BIGINT NOT NULL DEFAULT 0 CHECK (bonus_cents >= 0),
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order        INTEGER NOT NULL DEFAULT 0,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed default 1:1 Space Bucks bundles idempotently (editable/toggleable by super_admin)
INSERT INTO public.space_bucks_bundles (
    slug, display_name, description, usd_cents, space_bucks_cents, bonus_cents, is_active, sort_order
) VALUES
    ('sb_500',  '5.00 Space Bucks',  'Starter requisition pouch (1:1 Space Bucks).',  500,  500, 0, TRUE, 10),
    ('sb_1000', '10.00 Space Bucks', 'Standard fleet stipend (1:1 Space Bucks).',    1000, 1000, 0, TRUE, 20),
    ('sb_2000', '20.00 Space Bucks', 'Commander war chest (1:1 Space Bucks).',       2000, 2000, 0, TRUE, 30),
    ('sb_5000', '50.00 Space Bucks', 'Admiral treasury reserve (1:1 Space Bucks).',  5000, 5000, 0, TRUE, 40)
ON CONFLICT (slug) DO NOTHING;

-- 4. Stripe Top-Up Orders (sole path for real-money purchases -> mints Space Bucks via webhook)
CREATE TABLE IF NOT EXISTS public.space_bucks_topup_orders (
    id                       BIGSERIAL PRIMARY KEY,
    player_id                INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    bundle_id                BIGINT NULL REFERENCES public.space_bucks_bundles(id) ON DELETE SET NULL,
    bundle_slug_snapshot     VARCHAR(64) NOT NULL,
    bundle_name_snapshot     VARCHAR(120) NOT NULL,
    usd_cents                BIGINT NOT NULL CHECK (usd_cents >= 50),
    space_bucks_cents        BIGINT NOT NULL CHECK (space_bucks_cents >= 50),
    stripe_payment_intent_id VARCHAR(128) NOT NULL UNIQUE,
    status                   VARCHAR(24) NOT NULL
                                 CHECK (status IN ('pending_payment', 'minted', 'cancelled', 'refunded')),
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    minted_at                TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_space_bucks_topup_orders_player
    ON public.space_bucks_topup_orders (player_id, id DESC);

-- 5. Storefront Listings (strictly digital pilot packs & individual pilots, priced in Space Bucks)
CREATE TABLE IF NOT EXISTS public.store_listings (
    id             BIGSERIAL PRIMARY KEY,
    sku            VARCHAR(96) NOT NULL UNIQUE,
    item_type      VARCHAR(24) NOT NULL CHECK (item_type IN ('pilot_pack', 'pilot')),
    pack_slug      VARCHAR(64) NULL REFERENCES public.spa_pilot_pack_configs(pack_slug) ON DELETE CASCADE,
    pilot_id       INTEGER NULL REFERENCES public.spa_pilots(pilot_id) ON DELETE CASCADE,
    title          VARCHAR(160) NOT NULL,
    description    TEXT NOT NULL DEFAULT '',
    category       VARCHAR(64) NOT NULL DEFAULT 'packs',
    price_cents    BIGINT NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
    image_url      TEXT NOT NULL DEFAULT '',
    thumbnail_url  TEXT NOT NULL DEFAULT '',
    stock_quantity INTEGER NULL CHECK (stock_quantity IS NULL OR stock_quantity >= 0),
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    is_featured    BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order     INTEGER NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_store_listing_target CHECK (
        (item_type = 'pilot_pack' AND pack_slug IS NOT NULL AND pilot_id IS NULL)
        OR (item_type = 'pilot' AND pilot_id IS NOT NULL AND pack_slug IS NULL)
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_listings_single_featured
    ON public.store_listings (is_featured)
    WHERE is_featured = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_listings_unique_pack
    ON public.store_listings (pack_slug)
    WHERE pack_slug IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_listings_unique_pilot
    ON public.store_listings (pilot_id)
    WHERE pilot_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_store_listings_browse
    ON public.store_listings (is_active, item_type, id DESC);

-- Idempotent backfill from existing shop-listed pilot pack configs
INSERT INTO public.store_listings (
    sku, item_type, pack_slug, title, description, category, price_cents, is_active, sort_order
)
SELECT
    'pack:' || pc.pack_slug,
    'pilot_pack',
    pc.pack_slug,
    pc.display_name,
    pc.description,
    'packs',
    pc.price_cents,
    (pc.is_shop_listed AND pc.is_enabled),
    0
  FROM public.spa_pilot_pack_configs pc
 WHERE pc.is_shop_listed = TRUE
ON CONFLICT (sku) DO NOTHING;

-- 6. Store Promo Codes (bounded 1..100% discount, atomic usage tracking)
CREATE TABLE IF NOT EXISTS public.store_promo_codes (
    id                   BIGSERIAL PRIMARY KEY,
    code                 VARCHAR(32) NOT NULL UNIQUE,
    discount_percent     SMALLINT NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 100),
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    usage_count          INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
    max_uses             INTEGER NULL CHECK (max_uses IS NULL OR max_uses >= 1),
    expires_at           TIMESTAMPTZ NULL,
    created_by_player_id INTEGER NULL REFERENCES public.players(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Authenticated Persistent Shopping Cart
CREATE TABLE IF NOT EXISTS public.store_cart_items (
    id         BIGSERIAL PRIMARY KEY,
    player_id  INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    listing_id BIGINT NOT NULL REFERENCES public.store_listings(id) ON DELETE CASCADE,
    quantity   INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 99),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (player_id, listing_id)
);

CREATE INDEX IF NOT EXISTS idx_store_cart_items_player
    ON public.store_cart_items (player_id, id ASC);

-- 8. Storefront Item Orders (strictly Space Bucks purchases -> immediate digital delivery)
CREATE TABLE IF NOT EXISTS public.store_orders (
    id                  BIGSERIAL PRIMARY KEY,
    buyer_id            INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    payment_method      VARCHAR(24) NOT NULL DEFAULT 'space_bucks'
                            CHECK (payment_method IN ('space_bucks')),
    subtotal_cents      BIGINT NOT NULL CHECK (subtotal_cents >= 0),
    discount_cents      BIGINT NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
    total_cents         BIGINT NOT NULL CHECK (total_cents >= 0),
    promo_code_id       BIGINT NULL REFERENCES public.store_promo_codes(id) ON DELETE SET NULL,
    promo_code_snapshot VARCHAR(32) NOT NULL DEFAULT '',
    status              VARCHAR(24) NOT NULL
                            CHECK (status IN ('fulfilled', 'cancelled', 'refunded')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at             TIMESTAMPTZ NULL,
    fulfilled_at        TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_store_orders_buyer
    ON public.store_orders (buyer_id, id DESC);

CREATE INDEX IF NOT EXISTS idx_store_orders_status
    ON public.store_orders (status, id DESC);

CREATE TABLE IF NOT EXISTS public.store_order_items (
    id               BIGSERIAL PRIMARY KEY,
    order_id         BIGINT NOT NULL REFERENCES public.store_orders(id) ON DELETE CASCADE,
    listing_id       BIGINT NULL REFERENCES public.store_listings(id) ON DELETE SET NULL,
    sku_snapshot     VARCHAR(96) NOT NULL,
    title_snapshot   VARCHAR(160) NOT NULL,
    item_type        VARCHAR(24) NOT NULL CHECK (item_type IN ('pilot_pack', 'pilot')),
    pack_slug        VARCHAR(64) NULL,
    pilot_id         INTEGER NULL,
    unit_price_cents BIGINT NOT NULL CHECK (unit_price_cents >= 0),
    quantity         INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 99),
    fulfilled_at     TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_store_order_items_order
    ON public.store_order_items (order_id, id ASC);

-- 9. Stripe Webhook Idempotency Log
CREATE TABLE IF NOT EXISTS public.processed_webhook_events (
    event_id     VARCHAR(128) PRIMARY KEY,
    event_type   VARCHAR(64) NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
