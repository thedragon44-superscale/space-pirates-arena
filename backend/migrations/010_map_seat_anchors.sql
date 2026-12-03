-- ============================================================================
-- Migration 010: Per-Map Seat Anchors (Arbitrary Base / Flagship Placements)
-- Idempotent & non-destructive:
--   - Creates map_seat_anchors for arbitrary per-map base/anchor coordinates
--     (replaces hardcoded N/S/E/W cardinal base positioning).
--   - Maps without explicit rows fall back cleanly to widescreen corner anchors
--     at runtime until authored in Map Builder.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.map_seat_anchors (
    anchor_id SERIAL PRIMARY KEY,
    map_id INTEGER NOT NULL REFERENCES public.maps(map_id) ON DELETE CASCADE,
    seat_index SMALLINT NOT NULL CHECK (seat_index >= 0 AND seat_index < 4),
    pos_x DOUBLE PRECISION NOT NULL,
    pos_y DOUBLE PRECISION NOT NULL,
    rotation_deg DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    CONSTRAINT map_seat_anchors_map_seat_unique UNIQUE (map_id, seat_index)
);

CREATE INDEX IF NOT EXISTS idx_map_seat_anchors_map_id
    ON public.map_seat_anchors (map_id);

COMMIT;
