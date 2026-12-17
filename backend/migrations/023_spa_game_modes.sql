-- ============================================================================
-- Migration 023: Data-Driven Arena Game Modes (spa_game_modes)
-- Idempotent & non-destructive:
--   Creates public.spa_game_modes storing configurable rules, win conditions,
--   map compatibility (requires_base_anchors + compatible_map_ids), seat bounds,
--   and lobby mode-card showcase metadata. Seeds the 2 built-in modes
--   (base_defense, flagship_battle) with ON CONFLICT DO NOTHING.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.spa_game_modes (
    mode_key              TEXT PRIMARY KEY,
    display_name          TEXT NOT NULL,
    description           TEXT NOT NULL DEFAULT '',
    accent_color          TEXT NOT NULL DEFAULT '#00e5ff',
    is_builtin            BOOLEAN NOT NULL DEFAULT FALSE,
    is_enabled            BOOLEAN NOT NULL DEFAULT TRUE,
    display_order         INTEGER NOT NULL DEFAULT 100,
    requires_base_anchors BOOLEAN NOT NULL DEFAULT FALSE,
    compatible_map_ids    JSONB NOT NULL DEFAULT '[]'::jsonb,
    min_seats             INTEGER NOT NULL DEFAULT 2,
    max_seats             INTEGER NOT NULL DEFAULT 4,
    rules                 JSONB NOT NULL DEFAULT '{}'::jsonb,
    win_conditions        JSONB NOT NULL DEFAULT '{}'::jsonb,
    showcase_scene        TEXT NOT NULL DEFAULT 'battle',
    showcase_units        JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT spa_game_modes_seat_bounds CHECK (min_seats >= 1 AND max_seats <= 4 AND min_seats <= max_seats)
);

INSERT INTO public.spa_game_modes (
    mode_key, display_name, description, accent_color,
    is_builtin, is_enabled, display_order,
    requires_base_anchors, compatible_map_ids, min_seats, max_seats,
    rules, win_conditions, showcase_scene, showcase_units
) VALUES (
    'base_defense',
    'Base Defense',
    'Command Base (health = held resource) paired with a mobile Flagship. Harvesters deliver to Base; losing your Flagship locks deploys and rallies survivors to defend against raiding.',
    '#00e5ff',
    TRUE, TRUE, 10,
    TRUE, '[]'::jsonb, 2, 4,
    '{
        "spawnBase": true,
        "spawnFlagship": true,
        "resourceHolder": "base",
        "harvesterDeliveryTarget": "base",
        "baseHealthIsResource": true,
        "flagshipLossLocksDeploy": true,
        "flagshipLossDefersToBase": true,
        "baseRaidDamagePerDrop": 1500,
        "baseRaidCargoValue": 250,
        "cargoBoxColorHex": "#22c55e",
        "startingResource": 0,
        "maxResourceMeter": 0,
        "maxActiveUnitsPerSeat": 0,
        "matchTimeLimitSec": -1,
        "tiebreakerMode": ""
    }'::jsonb,
    '{
        "enableBaseDestructionVictory": true,
        "enableFlagshipEliminationVictory": false,
        "enableCapitalVictory": true,
        "enableBankruptcyElimination": true
    }'::jsonb,
    'logistics',
    '["mining_barge","command_escort","viper_interceptor","aegis_repair","torpedo_bomber"]'::jsonb
) ON CONFLICT (mode_key) DO NOTHING;

INSERT INTO public.spa_game_modes (
    mode_key, display_name, description, accent_color,
    is_builtin, is_enabled, display_order,
    requires_base_anchors, compatible_map_ids, min_seats, max_seats,
    rules, win_conditions, showcase_scene, showcase_units
) VALUES (
    'flagship_battle',
    'Flagship Battle',
    'Mobile Flagships command each fleet with full shield & hull pools. Harvesters deliver directly to your Flagship; eliminate all rival Flagships or clinch the capital goal.',
    '#ff9d00',
    TRUE, TRUE, 20,
    FALSE, '[]'::jsonb, 2, 4,
    '{
        "spawnBase": false,
        "spawnFlagship": true,
        "resourceHolder": "flagship",
        "harvesterDeliveryTarget": "flagship",
        "baseHealthIsResource": false,
        "flagshipLossLocksDeploy": true,
        "flagshipLossDefersToBase": false,
        "baseRaidDamagePerDrop": 0,
        "baseRaidCargoValue": 0,
        "cargoBoxColorHex": "#22c55e",
        "startingResource": 0,
        "maxResourceMeter": 0,
        "maxActiveUnitsPerSeat": 0,
        "matchTimeLimitSec": -1,
        "tiebreakerMode": ""
    }'::jsonb,
    '{
        "enableBaseDestructionVictory": true,
        "enableFlagshipEliminationVictory": true,
        "enableCapitalVictory": true,
        "enableBankruptcyElimination": true
    }'::jsonb,
    'battle',
    '["viper_interceptor","assault_gunship","lancer_corvette","cryo_frigate","battalion_command_ship"]'::jsonb
) ON CONFLICT (mode_key) DO NOTHING;

COMMIT;
