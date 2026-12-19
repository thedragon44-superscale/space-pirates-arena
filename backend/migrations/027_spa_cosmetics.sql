-- ============================================================================
-- Migration 027: Space Pirates Arena Cosmetics Catalog, Entitlements & Loadouts
-- Idempotent & non-destructive:
--   - All monetary amounts strictly use BIGINT minor units (cents).
--   - wire_id uses positive SMALLINT (1..32767) mapped 1:1 to FlatBuffers uint16
--     (0 is reserved for default / unequipped on the 60Hz hot path).
--   - Seed rows use ON CONFLICT DO NOTHING so repeated runs remain safe.
-- ============================================================================

BEGIN;

-- 1. Master Cosmetic Catalog (skins, livery palettes, thruster trails, shield hex presets)
CREATE TABLE IF NOT EXISTS public.sp_cosmetic_items (
    id                SERIAL PRIMARY KEY,
    slug              TEXT NOT NULL UNIQUE,
    wire_id           SMALLINT NOT NULL UNIQUE CHECK (wire_id > 0),
    category          TEXT NOT NULL CHECK (category IN ('skin', 'livery', 'trail', 'shield')),
    display_name      TEXT NOT NULL,
    description       TEXT NOT NULL DEFAULT '',
    rarity            TEXT NOT NULL DEFAULT 'common'
                          CHECK (rarity IN ('common', 'rare', 'epic', 'legendary')),
    unit_type         TEXT NOT NULL DEFAULT '', -- '' = universal across all hulls
    price_cents       BIGINT NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
    primary_hex       TEXT NOT NULL DEFAULT '',
    secondary_hex     TEXT NOT NULL DEFAULT '',
    emissive_hex      TEXT NOT NULL DEFAULT '',
    trail_hex         TEXT NOT NULL DEFAULT '',
    shield_hex        TEXT NOT NULL DEFAULT '',
    glb_asset_url     TEXT NOT NULL DEFAULT '',
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order        INTEGER NOT NULL DEFAULT 0,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sp_cosmetic_items_active_category
    ON public.sp_cosmetic_items (is_active, category, sort_order);

-- 2. Player Cosmetic Entitlements (owned unlocks; prices recorded in BIGINT cents)
CREATE TABLE IF NOT EXISTS public.sp_player_cosmetic_entitlements (
    player_id            INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    cosmetic_id          INTEGER NOT NULL REFERENCES public.sp_cosmetic_items(id) ON DELETE CASCADE,
    purchase_price_cents BIGINT NOT NULL DEFAULT 0 CHECK (purchase_price_cents >= 0),
    source               TEXT NOT NULL DEFAULT 'store',
    acquired_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (player_id, cosmetic_id)
);

CREATE INDEX IF NOT EXISTS idx_sp_player_cosmetic_entitlements_player
    ON public.sp_player_cosmetic_entitlements (player_id);

-- 3. Player Equipped Cosmetic Loadouts (per unit_type or '__global__' fleet default)
CREATE TABLE IF NOT EXISTS public.sp_player_cosmetic_loadouts (
    player_id       INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    unit_type       TEXT NOT NULL DEFAULT '__global__',
    skin_wire_id    SMALLINT NOT NULL DEFAULT 0 CHECK (skin_wire_id >= 0),
    livery_wire_id  SMALLINT NOT NULL DEFAULT 0 CHECK (livery_wire_id >= 0),
    trail_wire_id   SMALLINT NOT NULL DEFAULT 0 CHECK (trail_wire_id >= 0),
    shield_wire_id  SMALLINT NOT NULL DEFAULT 0 CHECK (shield_wire_id >= 0),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (player_id, unit_type)
);

CREATE INDEX IF NOT EXISTS idx_sp_player_cosmetic_loadouts_player
    ON public.sp_player_cosmetic_loadouts (player_id);

-- 4. Idempotent Starter Cosmetic Catalog Seed
INSERT INTO public.sp_cosmetic_items (
    slug, wire_id, category, display_name, description, rarity, unit_type,
    price_cents, primary_hex, secondary_hex, emissive_hex, trail_hex, shield_hex,
    glb_asset_url, is_active, sort_order
) VALUES
    -- Livery Palettes (wire_id 101..104)
    (
        'livery_corsair_crimson', 101, 'livery', 'Corsair Crimson',
        'Deep hull carmine lacquer with ember-gold emissive conduits.',
        'rare', '', 49900, '#ef4444', '#7f1d1d', '#fb923c', '', '', '', TRUE, 10
    ),
    (
        'livery_gilded_armada', 102, 'livery', 'Gilded Armada',
        'Sovereign obsidian plating trimmed in high-specular solar gold.',
        'epic', '', 99900, '#facc15', '#1e293b', '#fef08a', '', '', '', TRUE, 20
    ),
    (
        'livery_void_cobalt', 103, 'livery', 'Void Cobalt',
        'Stealth matte-indigo composite with hyper-cyan telemetry strips.',
        'rare', '', 49900, '#38bdf8', '#0f172a', '#22d3ee', '', '', '', TRUE, 30
    ),
    (
        'livery_emerald_syndicate', 104, 'livery', 'Emerald Syndicate',
        'Cartel jade carbon-weave paired with plasma-mint glow vents.',
        'epic', '', 79900, '#10b981', '#064e3b', '#6ee7b7', '', '', '', TRUE, 40
    ),

    -- Thruster Trails (wire_id 201..203)
    (
        'trail_solar_flare', 201, 'trail', 'Solar Flare Plume',
        'Superheated amber-gold ion ribbon trail.',
        'rare', '', 39900, '', '', '#fbbf24', '#f59e0b', '', '', TRUE, 50
    ),
    (
        'trail_singularity_violet', 202, 'trail', 'Singularity Violet',
        'Cherenkov ultraviolet grav-wake ribbon.',
        'epic', '', 69900, '', '', '#c084fc', '#a855f7', '', '', TRUE, 60
    ),
    (
        'trail_cryo_nova', 203, 'trail', 'Cryo Nova',
        'Sub-zero glacial cyan exhaust ribbons.',
        'common', '', 24900, '', '', '#67e8f9', '#38bdf8', '', '', TRUE, 70
    ),

    -- Shield Hex Presets (wire_id 301..303)
    (
        'shield_aegis_gold', 301, 'shield', 'Aegis Gold Lattice',
        'Reinforced golden hexagonal energy barrier harmonics.',
        'epic', '', 79900, '', '', '', '', '#facc15', '', TRUE, 80
    ),
    (
        'shield_crimson_pulse', 302, 'shield', 'Crimson Pulse Matrix',
        'High-contrast scarlet Fresnel defensive hex shell.',
        'rare', '', 49900, '', '', '', '', '#fb7185', '', TRUE, 90
    ),
    (
        'shield_prism_violet', 303, 'shield', 'Prism Violet Aegis',
        'Refractive amethyst hex-grid shield frequency.',
        'legendary', '', 129900, '', '', '', '', '#c084fc', '', TRUE, 100
    ),

    -- Flagship Skin (wire_id 401)
    (
        'skin_flagship_dreadnought', 401, 'skin', 'Dreadnought Sovereign Hull',
        'Upgraded sovereign flagship hull trim with molten-gold core emissives.',
        'legendary', 'flagship', 149900, '#f59e0b', '#0f172a', '#fde047', '#f59e0b', '#facc15', '', TRUE, 110
    )
ON CONFLICT (slug) DO NOTHING;

COMMIT;
