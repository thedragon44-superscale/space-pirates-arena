-- 060_weapon_payload_roster.sql
-- Idempotent rollout of decoupled 3-axis weapon delivery patterns, projectile archetypes,
-- and compiled payload specs across the Space Pirates Arena unit roster.
-- Safe to re-run: merges weapon keys into extended_stats JSONB without wiping existing stats.

BEGIN;

-- 1. Vortex Minelayer: Deployable Graviton Vortex / Proximity Mine field
UPDATE spa_unit_configs
SET proj_type = 'vortex_mine',
    can_fire = TRUE,
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'deployable_field',
      'weaponPayloadType', 'graviton_well',
      'payloadConfig', jsonb_build_object(
        'fieldKind', 'graviton',
        'fieldRadius', 145,
        'fieldDurationSec', 5.0,
        'fieldStrength', 0.65,
        'dotDps', 12
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'vortex_minelayer';

-- 2. Specter Jammer: Phase Dart Sensor Decloak & EMP Disruption
UPDATE spa_unit_configs
SET proj_type = 'phase_dart',
    can_fire = TRUE,
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'single',
      'weaponPayloadType', 'sensor_decloak',
      'payloadConfig', jsonb_build_object(
        'decloakSec', 6.0,
        'empDisableSec', 1.2
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'specter_jammer';

-- 3. Aegis Repair: Deployable Nanite Repair Cloud (preserves core repair loop)
UPDATE spa_unit_configs
SET proj_type = CASE WHEN can_fire THEN 'nanite_pod' ELSE proj_type END,
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'deployable_field',
      'weaponPayloadType', 'nanite_cloud',
      'payloadConfig', jsonb_build_object(
        'fieldKind', 'nanite_cloud',
        'fieldRadius', 115,
        'fieldDurationSec', 6.0,
        'fieldStrength', 45
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'aegis_repair';

-- 4. Plasma Skimmer: Superheated Plasma Corrosive Pool (ablative melt + burn)
UPDATE spa_unit_configs
SET proj_type = CASE WHEN can_fire THEN 'plasma' ELSE proj_type END,
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'single',
      'weaponPayloadType', 'corrosive_pool',
      'payloadConfig', jsonb_build_object(
        'fieldKind', 'plasma_burn',
        'fieldRadius', 85,
        'fieldDurationSec', 4.5,
        'dotDps', 24
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'plasma_skimmer';

-- 5. Cryo Flak: Spread Fan Cryo AoE Canisters
UPDATE spa_unit_configs
SET proj_type = 'cryo',
    can_fire = TRUE,
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'spread_fan',
      'weaponPayloadType', 'cryo_field',
      'payloadConfig', jsonb_build_object(
        'salvoCount', 3,
        'fieldKind', 'cryo',
        'fieldRadius', GREATEST(COALESCE(cryo_radius, 95), 75),
        'fieldDurationSec', GREATEST(COALESCE(cryo_duration_seconds, 5.5), 3.0),
        'fieldStrength', LEAST(GREATEST(COALESCE(cryo_slow_factor, 0.45), 0.25), 0.75)
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'cryo_flak';

-- 6. Lancer Corvette: Hitscan Railgun Lance with Overpenetration Pierce
UPDATE spa_unit_configs
SET proj_type = 'railgun',
    can_fire = TRUE,
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'hitscan_lance',
      'weaponPayloadType', 'overpen_pierce',
      'payloadConfig', jsonb_build_object(
        'pierceCount', 2,
        'pierceDamageDecay', 0.25,
        'armorHardnessBypass', 0.80
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'lancer_corvette';

-- 7. Torpedo Bomber: Burst Salvo Proximity-Fused Concussion Torpedoes
UPDATE spa_unit_configs
SET proj_type = 'torpedo',
    can_fire = TRUE,
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'burst_salvo',
      'burstSalvoCooldown', 0.14,
      'weaponPayloadType', 'concussion_splash',
      'payloadConfig', jsonb_build_object(
        'salvoCount', 2,
        'splashRadius', 120,
        'splashFalloff', 0.50,
        'proxTriggerRadius', 36
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'torpedo_bomber';

-- 8. Battalion Command Ship: Continuous Ramping Thermal Raycast Beam
UPDATE spa_unit_configs
SET proj_type = 'laser',
    can_fire = TRUE,
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'raycast_beam',
      'beamRaycastDuration', 2.2,
      'weaponPayloadType', 'ramp_thermal_beam',
      'payloadConfig', jsonb_build_object(
        'beamRampMaxMult', 2.0,
        'dotDps', 16,
        'dotDurationSec', 2.5
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'battalion_command_ship';

-- 9. Flagship: High-Power Ramping Thermal Raycast Beam
UPDATE spa_unit_configs
SET proj_type = 'laser',
    can_fire = TRUE,
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'raycast_beam',
      'beamRaycastDuration', 2.6,
      'weaponPayloadType', 'ramp_thermal_beam',
      'payloadConfig', jsonb_build_object(
        'beamRampMaxMult', 2.4,
        'dotDps', 22,
        'dotDurationSec', 3.0
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'flagship';

-- 10. Base Combat Roster Alignment (Rotary Kinetic Shred, Laser Thermal Burn, Ion EMP Drain, Flak Shrapnel)
UPDATE spa_unit_configs
SET proj_type = 'rotary',
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'burst_salvo',
      'burstSalvoCooldown', 0.06,
      'weaponPayloadType', 'kinetic_shred',
      'payloadConfig', jsonb_build_object(
        'salvoCount', 3,
        'armorShredPct', 0.25,
        'armorShredSec', 3.0
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'viper_interceptor';

UPDATE spa_unit_configs
SET proj_type = 'laser',
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'single',
      'weaponPayloadType', 'thermal_burn',
      'payloadConfig', jsonb_build_object(
        'dotDps', 18,
        'dotDurationSec', 3.0
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'assault_gunship';

UPDATE spa_unit_configs
SET proj_type = 'ion',
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'single',
      'weaponPayloadType', 'emp_drain',
      'payloadConfig', jsonb_build_object(
        'shieldDrainMult', 1.85,
        'empDisableSec', 1.25
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'ion_interceptor';

UPDATE spa_unit_configs
SET proj_type = 'flak',
    extended_stats = COALESCE(extended_stats, '{}'::jsonb) || jsonb_build_object(
      'weaponDeliveryType', 'spread_fan',
      'weaponPayloadType', 'shrapnel_burst',
      'payloadConfig', jsonb_build_object(
        'salvoCount', 3,
        'splashRadius', 85,
        'splashFalloff', 0.45
      )
    ),
    updated_at = NOW()
WHERE unit_class = 'gun_emplacement';

COMMIT;
