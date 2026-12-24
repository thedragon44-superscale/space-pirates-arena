-- ============================================================================
-- Migration 044: Pilot-Bound Signature Cosmetic Kits & Collector Card Styling
-- Idempotent & non-destructive:
--   - wire_id uses positive SMALLINT (1..32767) mapped 1:1 to FlatBuffers uint16
--     (0 is reserved for default / unequipped on the 60Hz hot path).
--   - Coexists cleanly alongside legacy sp_cosmetic_items (027_spa_cosmetics.sql).
--   - Binds locked signature kits to public.spa_pilots and public.spa_ai_commanders.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.sp_cosmetic_kits (
    id                  SERIAL PRIMARY KEY,
    wire_id             SMALLINT NOT NULL UNIQUE CHECK (wire_id > 0),
    slug                TEXT NOT NULL UNIQUE,
    display_name        TEXT NOT NULL,
    rarity              TEXT NOT NULL DEFAULT 'common'
                            CHECK (rarity IN ('common', 'rare', 'epic', 'legendary')),

    -- Hull & PBR Material Overrides
    primary_hex         TEXT NOT NULL DEFAULT '',
    secondary_hex       TEXT NOT NULL DEFAULT '',
    emissive_hex        TEXT NOT NULL DEFAULT '',
    emissive_gain       REAL NOT NULL DEFAULT 1.0 CHECK (emissive_gain >= 0.0 AND emissive_gain <= 8.0),
    roughness_bias      REAL NOT NULL DEFAULT 0.0 CHECK (roughness_bias >= -0.50 AND roughness_bias <= 0.50),
    metallic_bias       REAL NOT NULL DEFAULT 0.0 CHECK (metallic_bias >= -0.50 AND metallic_bias <= 0.50),
    finish_mode         SMALLINT NOT NULL DEFAULT 0 CHECK (finish_mode >= 0 AND finish_mode <= 4),
    -- 0=Satin, 1=Matte, 2=Anodized, 3=Chrome, 4=Iridescent
    pattern_type        SMALLINT NOT NULL DEFAULT 0 CHECK (pattern_type >= 0 AND pattern_type <= 7),
    -- 0=None, 1=RacingStripe, 2=Chevrons, 3=SplinterCamo, 4=HexArmor, 5=NoseFade, 6=EnergyVeins, 7=HoloSheen
    pattern_scale       REAL NOT NULL DEFAULT 1.0 CHECK (pattern_scale > 0.0 AND pattern_scale <= 16.0),
    anim_speed          REAL NOT NULL DEFAULT 0.0 CHECK (anim_speed >= 0.0 AND anim_speed <= 10.0),
    wear_amount         REAL NOT NULL DEFAULT 0.0 CHECK (wear_amount >= 0.0 AND wear_amount <= 1.0),
    glb_asset_url       TEXT NOT NULL DEFAULT '',

    -- Shield FX (Primary RGB locked to Faction for IFF)
    shield_pattern      SMALLINT NOT NULL DEFAULT 0 CHECK (shield_pattern >= 0 AND shield_pattern <= 3),
    -- 0=HexGrid, 1=SmoothBubble, 2=VoronoiLattice, 3=TechRings
    shield_hex_scale    REAL NOT NULL DEFAULT 1.0 CHECK (shield_hex_scale > 0.0 AND shield_hex_scale <= 16.0),
    shield_pulse_speed  REAL NOT NULL DEFAULT 1.0 CHECK (shield_pulse_speed >= 0.0 AND shield_pulse_speed <= 10.0),
    shield_fresnel_power REAL NOT NULL DEFAULT 2.4 CHECK (shield_fresnel_power >= 0.25 AND shield_fresnel_power <= 8.0),
    shield_impact_hex   TEXT NOT NULL DEFAULT '',

    -- Thruster Plume FX
    trail_core_hex      TEXT NOT NULL DEFAULT '',
    trail_outer_hex     TEXT NOT NULL DEFAULT '',
    trail_width_scale   REAL NOT NULL DEFAULT 1.0 CHECK (trail_width_scale > 0.0 AND trail_width_scale <= 4.0),
    trail_length_scale  REAL NOT NULL DEFAULT 1.0 CHECK (trail_length_scale > 0.0 AND trail_length_scale <= 4.0),
    trail_style         SMALLINT NOT NULL DEFAULT 0 CHECK (trail_style >= 0 AND trail_style <= 3),
    -- 0=Ion, 1=Plasma, 2=SolarFlare, 3=VoidSmoke

    -- Projectiles, Tracers & Combat FX
    proj_core_hex       TEXT NOT NULL DEFAULT '',
    proj_glow_hex       TEXT NOT NULL DEFAULT '',
    tracer_hex          TEXT NOT NULL DEFAULT '',
    muzzle_hex          TEXT NOT NULL DEFAULT '',
    explosion_hex       TEXT NOT NULL DEFAULT '',

    -- 4-Layer Pilot Collector Card Styling
    card_bg_preset      TEXT NOT NULL DEFAULT 'nebula'
                            CHECK (card_bg_preset IN ('nebula', 'starfield', 'hex_grid', 'sunburst', 'vortex', 'alloy')),
    card_bg_hex_1       TEXT NOT NULL DEFAULT '',
    card_bg_hex_2       TEXT NOT NULL DEFAULT '',
    card_overlay_preset TEXT NOT NULL DEFAULT 'none'
                            CHECK (card_overlay_preset IN ('none', 'holo_foil', 'scanlines', 'embers', 'crackle', 'scratched_glass')),
    card_frame_preset   TEXT NOT NULL DEFAULT 'standard'
                            CHECK (card_frame_preset IN ('standard', 'rare_anodized', 'epic_gilded', 'legendary_animated')),
    card_foil_intensity REAL NOT NULL DEFAULT 0.35 CHECK (card_foil_intensity >= 0.0 AND card_foil_intensity <= 1.0),

    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sp_cosmetic_kits_active_wire
    ON public.sp_cosmetic_kits (is_active, wire_id);

-- Bind locked signature kit to pilot definitions
ALTER TABLE public.spa_pilots
    ADD COLUMN IF NOT EXISTS cosmetic_kit_id INTEGER REFERENCES public.sp_cosmetic_kits(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_spa_pilots_cosmetic_kit
    ON public.spa_pilots (cosmetic_kit_id)
    WHERE cosmetic_kit_id IS NOT NULL;

-- Optional AI Commander signature kit binding
ALTER TABLE public.spa_ai_commanders
    ADD COLUMN IF NOT EXISTS cosmetic_kit_id INTEGER REFERENCES public.sp_cosmetic_kits(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_spa_ai_commanders_cosmetic_kit
    ON public.spa_ai_commanders (cosmetic_kit_id)
    WHERE cosmetic_kit_id IS NOT NULL;

COMMIT;
