-- ============================================================================
-- Migration 058: Per-Loadout Flagship Grand Admiral Pilot Persistence
-- ============================================================================
-- Idempotent migration:
--   1. Adds flagship_pilot_id (default 0) to spa_player_loadouts and
--      player_campaign_loadouts so each loadout slot (1..5) persists its own
--      Grand Admiral flagship pilot independently.
--   2. Backfills existing spa_player_loadouts slot 1 rows (where unset) from
--      any legacy global Flagship sentinel (0, 0, 0) in spa_player_fleet_pilots.
-- ============================================================================

BEGIN;

ALTER TABLE public.spa_player_loadouts
    ADD COLUMN IF NOT EXISTS flagship_pilot_id INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.player_campaign_loadouts
    ADD COLUMN IF NOT EXISTS flagship_pilot_id INTEGER NOT NULL DEFAULT 0;

UPDATE public.spa_player_loadouts l
   SET flagship_pilot_id = f.pilot_id
  FROM public.spa_player_fleet_pilots f
 WHERE f.player_id = l.player_id
   AND f.battalion_index = 0
   AND f.squad_slot = 0
   AND f.ship_index = 0
   AND f.pilot_id > 0
   AND l.slot_index = 1
   AND l.flagship_pilot_id = 0;

COMMIT;
