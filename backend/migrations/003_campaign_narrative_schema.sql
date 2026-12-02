-- ============================================================================
-- Space Pirate's Arena — Campaign, Dual-Mode Narrative Engine & Progression Schema
-- Adds 9 dynamic PostgreSQL tables:
--   1. narrative_characters
--   2. narrative_expressions
--   3. cutscenes
--   4. cutscene_beats
--   5. telemetry_barks
--   6. campaigns
--   7. campaign_missions
--   8. player_mission_progress
--   9. player_unlocked_classes
-- ============================================================================

BEGIN;

-- 1. Narrative Cast Characters
CREATE TABLE IF NOT EXISTS public.narrative_characters (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(64) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    faction_id INTEGER REFERENCES public.lore_nations(nation_id) ON DELETE SET NULL,
    frame_style VARCHAR(32) NOT NULL DEFAULT 'corsair',
    voice_profile VARCHAR(64) NOT NULL DEFAULT 'standard_radio',
    portrait_base_path TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- 2. Narrative Character Expression Sprites
CREATE TABLE IF NOT EXISTS public.narrative_expressions (
    id SERIAL PRIMARY KEY,
    character_id INTEGER NOT NULL REFERENCES public.narrative_characters(id) ON DELETE CASCADE,
    expression_tag VARCHAR(48) NOT NULL,
    sprite_path TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE (character_id, expression_tag)
);
CREATE INDEX IF NOT EXISTS idx_narrative_expressions_char
    ON public.narrative_expressions (character_id);

-- 3. Full-Stage Cutscenes
CREATE TABLE IF NOT EXISTS public.cutscenes (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(64) NOT NULL UNIQUE,
    title VARCHAR(140) NOT NULL,
    default_backdrop_path TEXT NOT NULL DEFAULT '',
    music_track VARCHAR(64) NOT NULL DEFAULT 'pit',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- 4. Ordered Cutscene Beats
CREATE TABLE IF NOT EXISTS public.cutscene_beats (
    id SERIAL PRIMARY KEY,
    cutscene_id INTEGER NOT NULL REFERENCES public.cutscenes(id) ON DELETE CASCADE,
    beat_order INTEGER NOT NULL,
    left_character_id INTEGER REFERENCES public.narrative_characters(id) ON DELETE SET NULL,
    left_expression VARCHAR(48) NOT NULL DEFAULT 'neutral',
    right_character_id INTEGER REFERENCES public.narrative_characters(id) ON DELETE SET NULL,
    right_expression VARCHAR(48) NOT NULL DEFAULT 'neutral',
    active_side VARCHAR(16) NOT NULL DEFAULT 'left'
        CONSTRAINT cutscene_beats_active_side_check CHECK (active_side IN ('left', 'right')),
    dialogue_text TEXT NOT NULL DEFAULT '',
    audio_path TEXT NOT NULL DEFAULT '',
    stage_cue_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (cutscene_id, beat_order)
);
CREATE INDEX IF NOT EXISTS idx_cutscene_beats_cutscene_order
    ON public.cutscene_beats (cutscene_id, beat_order);

-- 5. Mid-Battle Semantic Telemetry Barks
CREATE TABLE IF NOT EXISTS public.telemetry_barks (
    id SERIAL PRIMARY KEY,
    commander_id INTEGER REFERENCES public.spa_ai_commanders(commander_id) ON DELETE SET NULL,
    faction_id INTEGER REFERENCES public.lore_nations(nation_id) ON DELETE SET NULL,
    trigger_key VARCHAR(64) NOT NULL,
    expression_tag VARCHAR(48) NOT NULL DEFAULT 'neutral',
    line_text TEXT NOT NULL,
    audio_path TEXT NOT NULL DEFAULT '',
    priority SMALLINT NOT NULL DEFAULT 50,
    cooldown_sec INTEGER NOT NULL DEFAULT 25
        CONSTRAINT telemetry_barks_cooldown_check CHECK (cooldown_sec >= 0),
    once_per_match BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_telemetry_barks_trigger
    ON public.telemetry_barks (trigger_key, priority DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_barks_commander
    ON public.telemetry_barks (commander_id);

-- 6. Campaigns
CREATE TABLE IF NOT EXISTS public.campaigns (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(64) NOT NULL UNIQUE,
    title VARCHAR(140) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_open_beta BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- 7. Campaign Missions
CREATE TABLE IF NOT EXISTS public.campaign_missions (
    id SERIAL PRIMARY KEY,
    campaign_id INTEGER NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
    mission_order INTEGER NOT NULL,
    title VARCHAR(140) NOT NULL,
    briefing_text TEXT NOT NULL DEFAULT '',
    map_id INTEGER REFERENCES public.maps(map_id) ON DELETE SET NULL,
    ruleset_id INTEGER REFERENCES public.spa_rulesets(ruleset_id) ON DELETE SET NULL,
    enemy_commander_id INTEGER REFERENCES public.spa_ai_commanders(commander_id) ON DELETE SET NULL,
    pre_cutscene_id INTEGER REFERENCES public.cutscenes(id) ON DELETE SET NULL,
    post_cutscene_id INTEGER REFERENCES public.cutscenes(id) ON DELETE SET NULL,
    allowed_unit_class_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    reward_unit_class_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    mission_overrides_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE (campaign_id, mission_order)
);
CREATE INDEX IF NOT EXISTS idx_campaign_missions_campaign_order
    ON public.campaign_missions (campaign_id, mission_order);

-- 8. Player Mission Completion Progress
CREATE TABLE IF NOT EXISTS public.player_mission_progress (
    player_id INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    mission_id INTEGER NOT NULL REFERENCES public.campaign_missions(id) ON DELETE CASCADE,
    completed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    best_score_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (player_id, mission_id)
);

-- 9. Player Unlocked Unit Classes
CREATE TABLE IF NOT EXISTS public.player_unlocked_classes (
    player_id INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    unit_class_id VARCHAR(64) NOT NULL REFERENCES public.spa_unit_configs(unit_class) ON DELETE CASCADE,
    unlocked_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    source_mission_id INTEGER REFERENCES public.campaign_missions(id) ON DELETE SET NULL,
    PRIMARY KEY (player_id, unit_class_id)
);
CREATE INDEX IF NOT EXISTS idx_player_unlocked_classes_player
    ON public.player_unlocked_classes (player_id);

COMMIT;
