-- ============================================================================
-- Migration 046: Cosmetic Kit v2 Overhaul & Esports Holographic Shield Crests
-- Non-destructive & idempotent:
--   - Expands finish_mode (0..10), pattern_type (0..15), shield_pattern (0..9),
--     trail_style (0..9), and 4-layer collector card presets.
--   - Adds team_faction_key (links kit to a LoreNation for esports team crests
--     and storefront grouping) and extended_fx JSONB for all v2 GPU/FX params.
-- ============================================================================

BEGIN;

-- 1. Drop legacy auto-named or explicit CHECK constraints on expanded columns
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.sp_cosmetic_kits'::regclass
          AND contype = 'c'
          AND (
              pg_get_constraintdef(oid) LIKE '%finish_mode%'
              OR pg_get_constraintdef(oid) LIKE '%pattern_type%'
              OR pg_get_constraintdef(oid) LIKE '%shield_pattern%'
              OR pg_get_constraintdef(oid) LIKE '%trail_style%'
              OR pg_get_constraintdef(oid) LIKE '%card_bg_preset%'
              OR pg_get_constraintdef(oid) LIKE '%card_overlay_preset%'
              OR pg_get_constraintdef(oid) LIKE '%card_frame_preset%'
          )
    LOOP
        EXECUTE format('ALTER TABLE public.sp_cosmetic_kits DROP CONSTRAINT IF EXISTS %I', r.conname);
    END LOOP;
END $$;

-- 2. Re-add named v2 CHECK constraints
ALTER TABLE public.sp_cosmetic_kits
    ADD CONSTRAINT chk_sp_cosmetic_kits_finish_mode
        CHECK (finish_mode >= 0 AND finish_mode <= 10),
    ADD CONSTRAINT chk_sp_cosmetic_kits_pattern_type
        CHECK (pattern_type >= 0 AND pattern_type <= 15),
    ADD CONSTRAINT chk_sp_cosmetic_kits_shield_pattern
        CHECK (shield_pattern >= 0 AND shield_pattern <= 9),
    ADD CONSTRAINT chk_sp_cosmetic_kits_trail_style
        CHECK (trail_style >= 0 AND trail_style <= 9),
    ADD CONSTRAINT chk_sp_cosmetic_kits_card_bg_preset
        CHECK (card_bg_preset IN (
            'nebula', 'starfield', 'hex_grid', 'sunburst', 'vortex', 'alloy',
            'warp_tunnel', 'circuit_grid', 'solar_eclipse', 'shattered_glass',
            'blueprint', 'cyber_horizon'
        )),
    ADD CONSTRAINT chk_sp_cosmetic_kits_card_overlay_preset
        CHECK (card_overlay_preset IN (
            'none', 'holo_foil', 'scanlines', 'embers', 'crackle', 'scratched_glass',
            'matrix_rain', 'prism_sheen', 'electric_border', 'floating_sparks'
        )),
    ADD CONSTRAINT chk_sp_cosmetic_kits_card_frame_preset
        CHECK (card_frame_preset IN (
            'standard', 'rare_anodized', 'epic_gilded', 'legendary_animated',
            'esports_championship', 'stealth_carbon', 'crystalline_prism', 'hazard_industrial'
        ));

-- 3. Add esports team link + extensible v2 GPU/FX JSONB payload
ALTER TABLE public.sp_cosmetic_kits
    ADD COLUMN IF NOT EXISTS team_faction_key TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS extended_fx JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_sp_cosmetic_kits_team_faction
    ON public.sp_cosmetic_kits (team_faction_key)
    WHERE team_faction_key <> '';

COMMIT;
