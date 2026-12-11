-- ============================================================================
-- Migration 014: Per-Unit Shield Regen, Healing/Supply & Extended Unit Stats
-- Idempotent & non-destructive:
--   - Adds first-class regen & healing columns to spa_unit_configs:
--       shield_regen_rate       DOUBLE PRECISION NOT NULL DEFAULT 0.0 (>= 0)
--       shield_regen_delay_sec  DOUBLE PRECISION NOT NULL DEFAULT 6.0 (>= 0)
--       heal_rate_per_sec       DOUBLE PRECISION NOT NULL DEFAULT 0.0 (>= 0)
--       max_heal_supply         DOUBLE PRECISION NOT NULL DEFAULT 0.0 (>= -1, -1 = unlimited)
--   - Adds extended_stats JSONB NOT NULL DEFAULT '{}'::jsonb to spa_unit_configs
--     bundling all remaining unit_templates columns for full per-unit tuning.
--   - Seeds initial values ONLY on initial column creation (preserves Admin edits).
-- ============================================================================

BEGIN;

-- 1. First-class Shield Regen & Healing columns
DO $$
DECLARE
    regen_col_existed BOOLEAN;
    heal_col_existed  BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'spa_unit_configs' AND column_name = 'shield_regen_rate'
    ) INTO regen_col_existed;

    IF NOT regen_col_existed THEN
        ALTER TABLE public.spa_unit_configs
            ADD COLUMN shield_regen_rate DOUBLE PRECISION NOT NULL DEFAULT 0.0,
            ADD COLUMN shield_regen_delay_sec DOUBLE PRECISION NOT NULL DEFAULT 6.0;

        -- Seed separate per-unit shield regen baselines for Corner Base and Flagship
        -- (non-base ships start at 0.0 HP/s so live Arena balance stays intact until tuned)
        UPDATE public.spa_unit_configs
        SET shield_regen_rate = CASE
                WHEN unit_class = 'corner_base' THEN 65.0
                WHEN unit_class = 'flagship'    THEN 65.0
                WHEN is_base                    THEN 65.0
                ELSE 0.0
            END,
            shield_regen_delay_sec = 6.0;
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'spa_unit_configs' AND column_name = 'heal_rate_per_sec'
    ) INTO heal_col_existed;

    IF NOT heal_col_existed THEN
        ALTER TABLE public.spa_unit_configs
            ADD COLUMN heal_rate_per_sec DOUBLE PRECISION NOT NULL DEFAULT 0.0,
            ADD COLUMN max_heal_supply DOUBLE PRECISION NOT NULL DEFAULT 0.0;

        -- Seed Aegis Repair & Flagship with unlimited max healing (-1) and explicit HP/s heal rates
        UPDATE public.spa_unit_configs
        SET heal_rate_per_sec = CASE
                WHEN unit_class = 'aegis_repair' THEN 90.0
                WHEN unit_class = 'flagship'     THEN 27.0
                ELSE 0.0
            END,
            max_heal_supply = CASE
                WHEN unit_class = 'aegis_repair' THEN -1.0
                WHEN unit_class = 'flagship'     THEN -1.0
                ELSE 0.0
            END;
    END IF;
END $$;

-- 2. Extended Unit Stats JSONB (all remaining unit_templates columns)
DO $$
DECLARE
    ext_col_existed BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'spa_unit_configs' AND column_name = 'extended_stats'
    ) INTO ext_col_existed;

    IF NOT ext_col_existed THEN
        ALTER TABLE public.spa_unit_configs
            ADD COLUMN extended_stats JSONB NOT NULL DEFAULT '{}'::jsonb;

        -- Backfill matching hulls directly from public.unit_templates (concatenated in groups <= 50 pairs)
        UPDATE public.spa_unit_configs AS s
        SET extended_stats =
            jsonb_build_object(
                'armorMitigation',                COALESCE(ut.armor_mitigation::double precision, 0.0),
                'armorHardnessRating',            COALESCE(ut.armor_hardness_rating::double precision, 0.0),
                'ablativePlatingDurability',      COALESCE(ut.ablative_plating_durability::double precision, 0.0),
                'quadrantShieldingEnabled',       COALESCE(ut.quadrant_shielding_enabled, false),
                'quadrantShieldPoolsEnabled',     COALESCE(ut.quadrant_shield_pools_enabled, false),
                'quadrantHullPoolsEnabled',       COALESCE(ut.quadrant_hull_pools_enabled, false),
                'directionalShieldArc',           COALESCE(ut.directional_shield_arc::double precision, 0.0),
                'asymmetricVulnerabilityEnabled', COALESCE(ut.asymmetric_vulnerability_enabled, false),
                'rearHullBoostScalingEnabled',    COALESCE(ut.rear_hull_boost_scaling_enabled, false),
                'subsystemVulnerabilityMask',     COALESCE(ut.subsystem_vulnerability_mask, '{}'::jsonb)
            )
            || jsonb_build_object(
                'strafingSpeed',                  COALESCE(ut.strafing_speed::double precision, 1.0),
                'angularVelocity',                COALESCE(ut.angular_velocity::double precision, 30.0),
                'lateralThrustPower',             COALESCE(ut.lateral_thrust_power::double precision, 1.0),
                'reverseThrustPower',             COALESCE(ut.reverse_thrust_power::double precision, 1.0),
                'driftCoefficient',               COALESCE(ut.drift_coefficient::double precision, 0.0),
                'accelerationCurve',              COALESCE(ut.acceleration_curve::double precision, 1.0),
                'brakingThrustPower',             COALESCE(ut.braking_thrust_power::double precision, 2.0),
                'inertialDamping',                COALESCE(ut.inertial_damping::double precision, 1.0),
                'aftQuadrantPropulsionPenalty',   COALESCE(ut.aft_quadrant_propulsion_penalty, false)
            )
            || jsonb_build_object(
                'maxRange',                       COALESCE(ut.max_range::double precision, 600.0),
                'engagementRangeCap',             COALESCE(ut.engagement_range_cap::double precision, 600.0),
                'initialOrdnanceCapacity',        COALESCE(ut.initial_ordnance_capacity, -1),
                'turretTraverseSpeed',            COALESCE(ut.turret_traverse_speed::double precision, 15.0),
                'weaponDispersionBloom',          COALESCE(ut.weapon_dispersion_bloom::double precision, 0.0),
                'projectileTrackingCapability',   COALESCE(ut.projectile_tracking_capability::double precision, 0.0),
                'shieldPenetrationFactor',        COALESCE(ut.shield_penetration_factor::double precision, 0.0),
                'frontQuadrantWeaponInterlock',   COALESCE(ut.front_quadrant_weapon_interlock, false),
                'sustainedFireLimitSeconds',      GREATEST(COALESCE(ut.sustained_fire_limit_seconds::double precision, 0.0), COALESCE(ut.sustained_fire_duration_limit::double precision, 0.0)),
                'barrelCoolingDurationSeconds',   GREATEST(COALESCE(ut.barrel_cooling_duration_seconds::double precision, 0.0), COALESCE(ut.barrel_cooling_duration::double precision, 0.0)),
                'burstSalvoCooldown',             COALESCE(ut.burst_salvo_cooldown::double precision, 0.0),
                'beamRaycastDuration',            COALESCE(ut.beam_raycast_duration::double precision, 0.0),
                'maxThermalCapacity',             COALESCE(ut.max_thermal_capacity::double precision, 100.0),
                'thermalDissipationRate',         COALESCE(ut.thermal_dissipation_rate::double precision, 10.0),
                'powerGridAllocationWeight',      COALESCE(ut.power_grid_allocation_weight::double precision, 1.0),
                'weaponPayloadType',              COALESCE(ut.weapon_payload_type, 'kinetic_laser'),
                'payloadConfig',                  COALESCE(ut.payload_config, '{}'::jsonb)
            )
            || jsonb_build_object(
                'visionRange',                    COALESCE(ut.vision_range, 600),
                'sensorRange',                    COALESCE(ut.sensor_range::double precision, 500.0),
                'aggroRange',                     COALESCE(ut.aggro_range::double precision, 600.0),
                'aggroThreatWeight',              COALESCE(ut.aggro_threat_weight::double precision, 1.0),
                'retreatMoraleThreshold',         COALESCE(ut.retreat_morale_threshold::double precision, 0.0),
                'squadCohesionLeashRange',        COALESCE(ut.squad_cohesion_leash_range::double precision, 500.0),
                'radarCrossSection',              COALESCE(ut.radar_cross_section::double precision, 1.0),
                'sensorResolutionTier',           COALESCE(ut.sensor_resolution_tier, 1),
                'jammingSusceptibility',          COALESCE(ut.jamming_susceptibility::double precision, 0.0),
                'targetLockTime',                 COALESCE(ut.target_lock_time::double precision, 0.0),
                'radarImmunityActive',            COALESCE(ut.radar_immunity_active, false),
                'shieldGatedStealthThreshold',    COALESCE(ut.shield_gated_stealth_threshold::double precision, 0.0),
                'decloakOnActionFlag',            COALESCE(ut.decloak_on_action_flag, true),
                'stealthRecoveryDelaySeconds',    COALESCE(ut.stealth_recovery_delay_seconds::double precision, 5.0)
            )
            || jsonb_build_object(
                'resourceHarvestingType',         COALESCE(ut.resource_harvesting_type, 0),
                'requiresReconTelemetry',         COALESCE(ut.requires_recon_telemetry, false),
                'requiresAnchorDrone',            COALESCE(ut.requires_anchor_drone, false),
                'requiresReconAnchor',            COALESCE(ut.requires_recon_anchor, false),
                'isStationaryAfterDeployment',    COALESCE(ut.is_stationary_after_deployment, false),
                'isStationaryLandmarkBound',      COALESCE(ut.is_stationary_landmark_bound, false),
                'salvageableUponDestruction',     COALESCE(ut.salvageable_upon_destruction, true),
                'portDockingBayStatus',           COALESCE(ut.port_docking_bay_status, true),
                'starboardDeploymentBayStatus',   COALESCE(ut.starboard_deployment_bay_status, true),
                'gravitonVortexDuration',         COALESCE(ut.graviton_vortex_duration::double precision, 0.0),
                'warpCanisterCapacity',           COALESCE(ut.warp_canister_capacity, 0),
                'emergencyWarpEvacuationTarget',  COALESCE(ut.emergency_warp_evacuation_target, false),
                'repairResourceRequirementMask',  COALESCE(ut.repair_resource_requirement_mask, '{}'::jsonb),
                'wreckageProfile',                COALESCE(ut.wreckage_profile, '{}'::jsonb)
            )
        FROM public.unit_templates AS ut
        WHERE ut.unit_class = s.unit_class;
    END IF;
END $$;

-- 3. Idempotent CHECK constraints
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'spa_unit_configs_shield_regen_rate_check') THEN
        ALTER TABLE public.spa_unit_configs
            ADD CONSTRAINT spa_unit_configs_shield_regen_rate_check
            CHECK (shield_regen_rate >= 0.0);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'spa_unit_configs_shield_regen_delay_sec_check') THEN
        ALTER TABLE public.spa_unit_configs
            ADD CONSTRAINT spa_unit_configs_shield_regen_delay_sec_check
            CHECK (shield_regen_delay_sec >= 0.0);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'spa_unit_configs_heal_rate_per_sec_check') THEN
        ALTER TABLE public.spa_unit_configs
            ADD CONSTRAINT spa_unit_configs_heal_rate_per_sec_check
            CHECK (heal_rate_per_sec >= 0.0);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'spa_unit_configs_max_heal_supply_check') THEN
        ALTER TABLE public.spa_unit_configs
            ADD CONSTRAINT spa_unit_configs_max_heal_supply_check
            CHECK (max_heal_supply >= -1.0);
    END IF;
END $$;

COMMIT;
