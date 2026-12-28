-- ============================================================================
-- Migration 059: Game Mode Builder Upgrade, Symmetric Random Flagship Spawns & Teams/Co-op
-- ============================================================================
-- Idempotent & non-destructive:
--   1. Backfills new JSONB rule defaults onto existing spa_game_modes rows
--      using jsonb concatenation (defaults || existing) so admin customizations
--      are preserved while missing keys receive canonical defaults.
--   2. Upgrades built-in flagship_battle to symmetric_random flagship spawning
--      with mode_seat_cap availability (up to 4P FFA / 1v1 / 1v2 / 2v2 / 1v3)
--      and zero corner bases.
--   3. Upgrades built-in base_defense to explicit map_anchor base spawning
--      (strictly matching placed map bases) + near_base flagship spawn + teams/co-op.
-- ============================================================================

BEGIN;

-- 1. Built-in Flagship Battle: symmetric_random Flagship spawn, no bases, up to 4P teams/FFA
UPDATE public.spa_game_modes
   SET requires_base_anchors = FALSE,
       rules = '{
           "flagshipSpawnMode": "symmetric_random",
           "baseSpawnMode": "map_anchor",
           "minSpawnSeparationPx": 900,
           "spawnEdgeMarginPx": 220,
           "spawnObstacleClearancePx": 120,
           "seatAvailabilityMode": "mode_seat_cap",
           "deployOrigin": "flagship_only",
           "flagshipRespawnSec": 0,
           "keepDerelictBaseOnElim": false,
           "allowTeams": true,
           "teamFormat": "any",
           "sharedTeamCapitalVictory": false,
           "sharedAlliedHealing": true,
           "friendlyFireEnabled": false,
           "startingEscortUnits": [],
           "enableHarvesters": true,
           "allowedUnitClasses": [],
           "bannedUnitClasses": [],
           "unitCostMult": 1,
           "harvestYieldMult": 1,
           "deployCooldownMult": 1,
           "damageMult": 1,
           "speedMult": 1,
           "flagshipHpMult": 1,
           "baseHpMult": 1,
           "cargoDropPctOverride": -1
       }'::jsonb || COALESCE(rules, '{}'::jsonb),
       win_conditions = '{
           "killScoreVictoryTarget": 0
       }'::jsonb || COALESCE(win_conditions, '{}'::jsonb),
       updated_at = NOW()
 WHERE mode_key = 'flagship_battle';

-- 2. Built-in Base Defense: strict map_anchor bases + near_base flagship + teams/co-op
UPDATE public.spa_game_modes
   SET requires_base_anchors = TRUE,
       rules = '{
           "flagshipSpawnMode": "near_base",
           "baseSpawnMode": "map_anchor",
           "minSpawnSeparationPx": 900,
           "spawnEdgeMarginPx": 220,
           "spawnObstacleClearancePx": 120,
           "seatAvailabilityMode": "map_anchors",
           "deployOrigin": "flagship_or_base",
           "flagshipRespawnSec": 0,
           "keepDerelictBaseOnElim": true,
           "allowTeams": true,
           "teamFormat": "any",
           "sharedTeamCapitalVictory": false,
           "sharedAlliedHealing": true,
           "friendlyFireEnabled": false,
           "startingEscortUnits": [],
           "enableHarvesters": true,
           "allowedUnitClasses": [],
           "bannedUnitClasses": [],
           "unitCostMult": 1,
           "harvestYieldMult": 1,
           "deployCooldownMult": 1,
           "damageMult": 1,
           "speedMult": 1,
           "flagshipHpMult": 1,
           "baseHpMult": 1,
           "cargoDropPctOverride": -1
       }'::jsonb || COALESCE(rules, '{}'::jsonb),
       win_conditions = '{
           "killScoreVictoryTarget": 0
       }'::jsonb || COALESCE(win_conditions, '{}'::jsonb),
       updated_at = NOW()
 WHERE mode_key = 'base_defense';

-- 3. Any custom game modes: backfill missing keys based on spawnBase without overwriting existing settings
UPDATE public.spa_game_modes
   SET rules = jsonb_build_object(
           'flagshipSpawnMode', CASE WHEN COALESCE((rules->>'spawnBase')::boolean, TRUE) THEN 'near_base' ELSE 'symmetric_random' END,
           'baseSpawnMode', 'map_anchor',
           'minSpawnSeparationPx', 900,
           'spawnEdgeMarginPx', 220,
           'spawnObstacleClearancePx', 120,
           'seatAvailabilityMode', CASE WHEN COALESCE((rules->>'spawnBase')::boolean, TRUE) THEN 'map_anchors' ELSE 'mode_seat_cap' END,
           'deployOrigin', CASE WHEN COALESCE((rules->>'spawnBase')::boolean, TRUE) THEN 'flagship_or_base' ELSE 'flagship_only' END,
           'flagshipRespawnSec', 0,
           'keepDerelictBaseOnElim', COALESCE((rules->>'spawnBase')::boolean, FALSE) AND COALESCE((rules->>'baseHealthIsResource')::boolean, FALSE),
           'allowTeams', TRUE,
           'teamFormat', 'any',
           'sharedTeamCapitalVictory', FALSE,
           'sharedAlliedHealing', TRUE,
           'friendlyFireEnabled', FALSE,
           'startingEscortUnits', '[]'::jsonb,
           'enableHarvesters', TRUE,
           'allowedUnitClasses', '[]'::jsonb,
           'bannedUnitClasses', '[]'::jsonb,
           'unitCostMult', 1,
           'harvestYieldMult', 1,
           'deployCooldownMult', 1,
           'damageMult', 1,
           'speedMult', 1,
           'flagshipHpMult', 1,
           'baseHpMult', 1,
           'cargoDropPctOverride', -1
       ) || COALESCE(rules, '{}'::jsonb),
       win_conditions = '{"killScoreVictoryTarget": 0}'::jsonb || COALESCE(win_conditions, '{}'::jsonb),
       updated_at = NOW()
 WHERE mode_key NOT IN ('base_defense', 'flagship_battle');

COMMIT;
