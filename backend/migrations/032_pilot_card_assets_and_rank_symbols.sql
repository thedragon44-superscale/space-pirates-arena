-- ============================================================================
-- Migration 032: Pilot Card Assets, Rank Symbol Keys, Rank/Pilot Card Colors,
--                and Faction Symbol Assets (Idempotent)
-- ============================================================================

BEGIN;

-- 1. Pilot Card Visual Assets & Optional Color Overrides (spa_pilots)
ALTER TABLE public.spa_pilots
    ADD COLUMN IF NOT EXISTS background_asset_key TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS card_frame_color     VARCHAR(32) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS card_rail_color      VARCHAR(32) NOT NULL DEFAULT '';

-- 2. Pilot Rank Symbol Key & Metallic Accent Palette (spa_pilot_ranks)
ALTER TABLE public.spa_pilot_ranks
    ADD COLUMN IF NOT EXISTS symbol_key             TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS accent_color           VARCHAR(32) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS accent_color_secondary VARCHAR(32) NOT NULL DEFAULT '';

UPDATE public.spa_pilot_ranks
   SET symbol_key = 'rank_bar_v1'
 WHERE rank_slug = 'ensign' AND symbol_key = '';

UPDATE public.spa_pilot_ranks
   SET symbol_key = 'rank_bar_v2'
 WHERE rank_slug = 'lieutenant' AND symbol_key = '';

UPDATE public.spa_pilot_ranks
   SET symbol_key = 'rank_bar_h2'
 WHERE rank_slug = 'commander' AND symbol_key = '';

UPDATE public.spa_pilot_ranks
   SET symbol_key = 'rank_bar_h3'
 WHERE rank_slug = 'captain' AND symbol_key = '';

UPDATE public.spa_pilot_ranks
   SET symbol_key = 'rank_star_5'
 WHERE rank_slug = 'admiral' AND symbol_key = '';

UPDATE public.spa_pilot_ranks
   SET symbol_key = 'rank_star_5_ornate'
 WHERE rank_slug = 'grand_admiral' AND symbol_key = '';

-- Backfill default metallic rank colors (editable via Color Creator in Admin)
UPDATE public.spa_pilot_ranks
   SET accent_color = '#94a3b8', accent_color_secondary = '#64748b'
 WHERE rank_slug = 'ensign' AND accent_color = '';

UPDATE public.spa_pilot_ranks
   SET accent_color = '#10b981', accent_color_secondary = '#059669'
 WHERE rank_slug = 'lieutenant' AND accent_color = '';

UPDATE public.spa_pilot_ranks
   SET accent_color = '#38bdf8', accent_color_secondary = '#0284c7'
 WHERE rank_slug = 'commander' AND accent_color = '';

UPDATE public.spa_pilot_ranks
   SET accent_color = '#a855f7', accent_color_secondary = '#7e22ce'
 WHERE rank_slug = 'captain' AND accent_color = '';

UPDATE public.spa_pilot_ranks
   SET accent_color = '#f59e0b', accent_color_secondary = '#b45309'
 WHERE rank_slug = 'admiral' AND accent_color = '';

UPDATE public.spa_pilot_ranks
   SET accent_color = '#f43f5e', accent_color_secondary = '#fbbf24'
 WHERE rank_slug = 'grand_admiral' AND accent_color = '';

-- 3. Global Lore Naval Ranks Symbol Key (lore_naval_ranks)
ALTER TABLE public.lore_naval_ranks
    ADD COLUMN IF NOT EXISTS symbol_key TEXT NOT NULL DEFAULT '';

UPDATE public.lore_naval_ranks SET symbol_key = 'rank_bar_v1'        WHERE abbreviation = 'ENS'  AND symbol_key = '';
UPDATE public.lore_naval_ranks SET symbol_key = 'rank_bar_v2'        WHERE abbreviation = 'LT'   AND symbol_key = '';
UPDATE public.lore_naval_ranks SET symbol_key = 'rank_bar_h2'        WHERE abbreviation = 'CDR'  AND symbol_key = '';
UPDATE public.lore_naval_ranks SET symbol_key = 'rank_bar_h3'        WHERE abbreviation = 'CAPT' AND symbol_key = '';
UPDATE public.lore_naval_ranks SET symbol_key = 'rank_star_5'        WHERE abbreviation = 'ADM'  AND symbol_key = '';
UPDATE public.lore_naval_ranks SET symbol_key = 'rank_star_5_ornate' WHERE abbreviation = 'GADM' AND symbol_key = '';

-- 4. Faction / Nation Symbol Asset Key (lore_nations)
ALTER TABLE public.lore_nations
    ADD COLUMN IF NOT EXISTS symbol_asset_key TEXT NOT NULL DEFAULT '';

COMMIT;
