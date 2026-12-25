-- ============================================================================
-- Migration 050: Modular UI Kit System (Idempotent)
-- ============================================================================
-- Stores hot-swappable UI kit profiles (`ui_kits`) and per-slot asset/9-slice
-- styling overrides (`ui_kit_slots`) shared across Player Cockpit and Admin
-- Workbench UIs. Seeds an empty `industrial-default` kit row so existing CSS
-- fallbacks remain active until assets are uploaded via Admin.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.ui_kits (
    id         BIGSERIAL PRIMARY KEY,
    slug       TEXT NOT NULL UNIQUE,
    name       TEXT NOT NULL,
    is_active  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Guarantee at most one active live kit
CREATE UNIQUE INDEX IF NOT EXISTS idx_ui_kits_single_active
    ON public.ui_kits (is_active)
    WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS public.ui_kit_slots (
    kit_id         BIGINT NOT NULL REFERENCES public.ui_kits(id) ON DELETE CASCADE,
    slot_key       TEXT NOT NULL,
    asset_url      TEXT NOT NULL DEFAULT '',
    slice_inset_px INTEGER NOT NULL DEFAULT 16 CHECK (slice_inset_px BETWEEN 0 AND 128),
    opacity        REAL NOT NULL DEFAULT 1.0 CHECK (opacity >= 0.0 AND opacity <= 1.0),
    blend_mode     TEXT NOT NULL DEFAULT 'normal' CHECK (blend_mode IN ('normal', 'screen', 'overlay', 'multiply')),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (kit_id, slot_key)
);

-- Seed empty default kit shell (no slot rows) without conflicting if another kit is active
INSERT INTO public.ui_kits (slug, name, is_active)
SELECT
    'industrial-default',
    'Industrial Gunmetal (Default)',
    NOT EXISTS (SELECT 1 FROM public.ui_kits WHERE is_active = TRUE)
WHERE NOT EXISTS (SELECT 1 FROM public.ui_kits WHERE slug = 'industrial-default')
ON CONFLICT DO NOTHING;

COMMIT;
