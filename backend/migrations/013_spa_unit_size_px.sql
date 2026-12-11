-- ============================================================================
-- Migration 013: Configurable Absolute Unit Size (unit_size_px)
-- Idempotent & non-destructive:
--   - Adds unit_size_px DOUBLE PRECISION NOT NULL DEFAULT 56.0 to spa_unit_configs
--   - Seeds baseline Arena pixel diameters only on initial column creation
--     (preserves any manual Admin Dashboard edits on re-run)
--   - Enforces [16.0, 320.0] world-pixel diameter bounds via CHECK constraint
-- ============================================================================

BEGIN;

DO $$
DECLARE
    col_existed BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'spa_unit_configs'
          AND column_name = 'unit_size_px'
    ) INTO col_existed;

    IF NOT col_existed THEN
        ALTER TABLE public.spa_unit_configs
            ADD COLUMN unit_size_px DOUBLE PRECISION NOT NULL DEFAULT 56.0;

        UPDATE public.spa_unit_configs
        SET unit_size_px = CASE unit_class
            WHEN 'corner_base'            THEN 118.0
            WHEN 'flagship'               THEN 90.0
            WHEN 'battalion_command_ship' THEN 90.0
            WHEN 'aegis_wall'             THEN 74.0
            WHEN 'warp_frigate'           THEN 74.0
            WHEN 'grav_extractor'         THEN 72.0
            WHEN 'torpedo_bomber'         THEN 72.0
            WHEN 'gun_emplacement'        THEN 68.0
            WHEN 'specter_jammer'         THEN 64.0
            WHEN 'cryo_flak'              THEN 62.0
            WHEN 'command_escort'         THEN 62.0
            WHEN 'mining_barge'           THEN 62.0
            WHEN 'plasma_skimmer'         THEN 62.0
            WHEN 'aegis_repair'           THEN 58.0
            WHEN 'vortex_minelayer'       THEN 58.0
            WHEN 'assault_gunship'        THEN 56.0
            WHEN 'lancer_corvette'        THEN 56.0
            WHEN 'supply_tender'          THEN 54.0
            WHEN 'viper_interceptor'      THEN 46.0
            WHEN 'phantom_transport'      THEN 46.0
            WHEN 'ion_interceptor'        THEN 46.0
            WHEN 'recon_probe'            THEN 42.0
            ELSE CASE
                WHEN is_base THEN 118.0
                ELSE LEAST(320.0, GREATEST(16.0, 38.0 + weight_class * 8.0))
            END
        END;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'spa_unit_configs_unit_size_px_check'
    ) THEN
        ALTER TABLE public.spa_unit_configs
            ADD CONSTRAINT spa_unit_configs_unit_size_px_check
            CHECK (unit_size_px >= 16.0 AND unit_size_px <= 320.0);
    END IF;
END $$;

COMMIT;
