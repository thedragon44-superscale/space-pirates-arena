CREATE TABLE IF NOT EXISTS public.player_campaign_loadouts (
    loadout_id  SERIAL PRIMARY KEY,
    player_id   INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    campaign_id INTEGER NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
    slot_index  SMALLINT NOT NULL CHECK (slot_index BETWEEN 1 AND 5),
    name        TEXT NOT NULL DEFAULT 'Campaign Fleet',
    squads_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (player_id, campaign_id, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_player_campaign_loadouts_player
    ON public.player_campaign_loadouts (player_id, campaign_id, slot_index);
