-- ============================================================================
-- Migration 063: Reconcile Unified Fleet Commander Schema, Triggers & Hygiene
-- ============================================================================
-- 100% idempotent & non-destructive schema + data reconciliation safe to re-run
-- after Migration 062 (even if 001..062 were re-executed sequentially):
--   1. Schema, Constraints & Indexes:
--      - Ensures all current Unified Fleet Commander & loadout columns, check
--        constraints, FKs, and indexes exist on spa_pilots, spa_player_loadouts,
--        player_campaign_loadouts, campaign_missions, and telemetry_barks.
--      - Drops obsolete grand_admiral rank check constraint.
--   2. Non-Destructive Data Reconciliation (not gated by one-shot):
--      - Re-tiers any lingering rank_order references & removes grand_admiral
--        from spa_pilot_ranks ONLY when unreferenced by spa_pilots; clears
--        is_flagship_only = FALSE across all ranks.
--      - Ensures canonical 5-rank spa_pilot_dismantle_yields rows exist.
--      - Strips invalid/unknown rank keys from spa_pilot_pack_configs.rank_weights_json
--        and prunes orphaned pilot_ids from guaranteed_pilot_ids.
--      - Enforces spa_pilots invariants (zero perks on Fleet Commanders; empty
--        fleet_commander_config & no flagship preferred_unit_class on non-FCs).
--      - Resets stale/invalid flagship_pilot_id, sentinel (0,0,0), campaign
--        mission enemy_commander_id, and telemetry_barks commander_id references.
--      - Strips removed Migration 061 modifier varKeys from spa_catalog_skills
--        and spa_catalog_perks so Admin Pilot Creator saves validate cleanly.
--      - Guarantees >= 1 enabled starter Fleet Commander exists and ensures all
--        existing players own enabled starter pilots + >= 1 enabled FC.
--   3. Integrity Triggers:
--      - Updates fn_validate_spa_pilot() to align rank-change evolution check
--        with is_fleet_commander, clear fleet_commander_config when toggled OFF,
--        and clean cross-table FC references on TRUE -> FALSE transition.
--      - Adds AFTER DELETE trigger on spa_pilots to reset loadout flagship_pilot_id.
--      - Adds BEFORE INSERT/UPDATE triggers on campaign_missions and
--        telemetry_barks enforcing is_fleet_commander = TRUE on non-NULL refs.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Schema, Constraints & Indexes
-- ============================================================================

-- 1a. spa_pilots current columns, constraint, and partial index
ALTER TABLE public.spa_pilots
    ADD COLUMN IF NOT EXISTS lore_character_group VARCHAR(64) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS command_ship_aux_cap SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS command_ship_aux_unit_class VARCHAR(64),
    ADD COLUMN IF NOT EXISTS portrait_asset_key VARCHAR(300) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS portrait_framing_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS background_asset_key VARCHAR(300) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS card_frame_color VARCHAR(32) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS card_rail_color VARCHAR(32) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS comms_pack_key VARCHAR(64) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS cosmetic_kit_id INTEGER REFERENCES public.sp_cosmetic_kits(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_fleet_commander BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS fleet_commander_config JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint
         WHERE conname = 'chk_spa_pilots_fleet_commander_config_object'
           AND conrelid = 'public.spa_pilots'::regclass
    ) THEN
        ALTER TABLE public.spa_pilots
            ADD CONSTRAINT chk_spa_pilots_fleet_commander_config_object
            CHECK (jsonb_typeof(fleet_commander_config) = 'object');
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_spa_pilots_is_fleet_commander
    ON public.spa_pilots (is_fleet_commander)
    WHERE is_fleet_commander = TRUE;

-- 1b. Loadout flagship_pilot_id columns & non-negative CHECK constraints
ALTER TABLE public.spa_player_loadouts
    ADD COLUMN IF NOT EXISTS flagship_pilot_id INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.player_campaign_loadouts
    ADD COLUMN IF NOT EXISTS flagship_pilot_id INTEGER NOT NULL DEFAULT 0;

UPDATE public.spa_player_loadouts
   SET flagship_pilot_id = 0
 WHERE flagship_pilot_id < 0;

UPDATE public.player_campaign_loadouts
   SET flagship_pilot_id = 0
 WHERE flagship_pilot_id < 0;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint
         WHERE conname = 'chk_spa_player_loadouts_flagship_pilot_id_nonneg'
           AND conrelid = 'public.spa_player_loadouts'::regclass
    ) THEN
        ALTER TABLE public.spa_player_loadouts
            ADD CONSTRAINT chk_spa_player_loadouts_flagship_pilot_id_nonneg
            CHECK (flagship_pilot_id >= 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint
         WHERE conname = 'chk_player_campaign_loadouts_flagship_pilot_id_nonneg'
           AND conrelid = 'public.player_campaign_loadouts'::regclass
    ) THEN
        ALTER TABLE public.player_campaign_loadouts
            ADD CONSTRAINT chk_player_campaign_loadouts_flagship_pilot_id_nonneg
            CHECK (flagship_pilot_id >= 0);
    END IF;
END $$;

-- 1c. Drop obsolete Grand Admiral evolution constraint on spa_pilot_ranks
ALTER TABLE public.spa_pilot_ranks
    DROP CONSTRAINT IF EXISTS spa_pilot_ranks_grand_admiral_no_evo;

-- 1d. Ensure campaign_missions.enemy_commander_id and telemetry_barks.commander_id
--     FKs point to public.spa_pilots(pilot_id) ON DELETE SET NULL + index
DO $$
DECLARE
    v_conname TEXT;
BEGIN
    FOR v_conname IN
        SELECT c.conname
          FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
         WHERE c.conrelid = 'public.campaign_missions'::regclass
           AND c.contype = 'f'
           AND a.attname = 'enemy_commander_id'
           AND c.confrelid <> 'public.spa_pilots'::regclass
    LOOP
        EXECUTE format('ALTER TABLE public.campaign_missions DROP CONSTRAINT %I', v_conname);
    END LOOP;

    -- Null any dangling enemy_commander_id before adding FK
    UPDATE public.campaign_missions cm
       SET enemy_commander_id = NULL,
           updated_at         = NOW()
     WHERE cm.enemy_commander_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
             FROM public.spa_pilots p
            WHERE p.pilot_id = cm.enemy_commander_id
              AND p.is_fleet_commander = TRUE
       );

    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
         WHERE c.conrelid = 'public.campaign_missions'::regclass
           AND c.contype = 'f'
           AND a.attname = 'enemy_commander_id'
           AND c.confrelid = 'public.spa_pilots'::regclass
    ) THEN
        ALTER TABLE public.campaign_missions
            ADD CONSTRAINT fk_campaign_missions_enemy_commander_pilot
            FOREIGN KEY (enemy_commander_id)
            REFERENCES public.spa_pilots(pilot_id) ON DELETE SET NULL;
    END IF;

    FOR v_conname IN
        SELECT c.conname
          FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
         WHERE c.conrelid = 'public.telemetry_barks'::regclass
           AND c.contype = 'f'
           AND a.attname = 'commander_id'
           AND c.confrelid <> 'public.spa_pilots'::regclass
    LOOP
        EXECUTE format('ALTER TABLE public.telemetry_barks DROP CONSTRAINT %I', v_conname);
    END LOOP;

    -- Null any dangling commander_id before adding FK
    UPDATE public.telemetry_barks tb
       SET commander_id = NULL,
           updated_at   = NOW()
     WHERE tb.commander_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
             FROM public.spa_pilots p
            WHERE p.pilot_id = tb.commander_id
              AND p.is_fleet_commander = TRUE
       );

    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
         WHERE c.conrelid = 'public.telemetry_barks'::regclass
           AND c.contype = 'f'
           AND a.attname = 'commander_id'
           AND c.confrelid = 'public.spa_pilots'::regclass
    ) THEN
        ALTER TABLE public.telemetry_barks
            ADD CONSTRAINT fk_telemetry_barks_commander_pilot
            FOREIGN KEY (commander_id)
            REFERENCES public.spa_pilots(pilot_id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_campaign_missions_enemy_commander
    ON public.campaign_missions (enemy_commander_id)
    WHERE enemy_commander_id IS NOT NULL;

-- ============================================================================
-- 2. Idempotent, Non-Destructive Data Reconciliation
-- ============================================================================

-- 2a. Clear legacy is_flagship_only flag on all ranks & remove unreferenced grand_admiral
DO $$
DECLARE
    v_gadm_order      SMALLINT;
    v_max_other_order SMALLINT;
    v_gadm_pilots     INTEGER;
BEGIN
    UPDATE public.spa_pilot_ranks
       SET is_flagship_only = FALSE,
           updated_at       = NOW()
     WHERE is_flagship_only = TRUE;

    SELECT rank_order INTO v_gadm_order
      FROM public.spa_pilot_ranks
     WHERE rank_slug = 'grand_admiral';

    IF v_gadm_order IS NOT NULL THEN
        SELECT COALESCE(MAX(rank_order), 5) INTO v_max_other_order
          FROM public.spa_pilot_ranks
         WHERE rank_slug <> 'grand_admiral';

        UPDATE public.spa_catalog_doctrines
           SET min_rank_order = v_max_other_order,
               updated_at     = NOW()
         WHERE min_rank_order = v_gadm_order;

        UPDATE public.spa_catalog_skills
           SET min_rank_order = v_max_other_order,
               updated_at     = NOW()
         WHERE min_rank_order = v_gadm_order;

        UPDATE public.spa_catalog_perks
           SET min_rank_order = v_max_other_order,
               updated_at     = NOW()
         WHERE min_rank_order = v_gadm_order;

        SELECT COUNT(*) INTO v_gadm_pilots
          FROM public.spa_pilots
         WHERE rank_slug = 'grand_admiral';

        IF v_gadm_pilots = 0 THEN
            DELETE FROM public.spa_pilot_ranks
             WHERE rank_slug = 'grand_admiral';
        END IF;
    END IF;
END $$;

-- 2b. Ensure all 5 canonical ranks have dismantle yields
INSERT INTO public.spa_pilot_dismantle_yields (rank_slug, tier1_yield, tier2_yield, tier3_yield)
SELECT r.rank_slug, v.t1, v.t2, v.t3
  FROM (
      VALUES
          ('ensign',     10,  0,  0),
          ('lieutenant', 25,  5,  0),
          ('commander',  40, 15,  2),
          ('captain',    60, 30,  8),
          ('admiral',    80, 50, 20)
  ) AS v(rank_slug, t1, t2, t3)
  JOIN public.spa_pilot_ranks r ON r.rank_slug = v.rank_slug
ON CONFLICT (rank_slug) DO NOTHING;

-- 2c. Clean spa_pilot_pack_configs: strip unknown/grand_admiral rank weight keys
--     and prune orphaned pilot_ids from guaranteed_pilot_ids
UPDATE public.spa_pilot_pack_configs pc
   SET rank_weights_json = COALESCE((
           SELECT jsonb_object_agg(kv.key, kv.value)
             FROM jsonb_each(pc.rank_weights_json) AS kv(key, value)
            WHERE EXISTS (
                SELECT 1
                  FROM public.spa_pilot_ranks r
                 WHERE r.rank_slug = kv.key
            )
       ), '{}'::jsonb),
       updated_at = NOW()
 WHERE jsonb_typeof(pc.rank_weights_json) = 'object'
   AND EXISTS (
       SELECT 1
         FROM jsonb_each(pc.rank_weights_json) AS kv(key, value)
        WHERE NOT EXISTS (
            SELECT 1
              FROM public.spa_pilot_ranks r
             WHERE r.rank_slug = kv.key
        )
   );

UPDATE public.spa_pilot_pack_configs pc
   SET guaranteed_pilot_ids = COALESCE((
           SELECT jsonb_agg(elem)
             FROM jsonb_array_elements(pc.guaranteed_pilot_ids) AS elem
            WHERE jsonb_typeof(elem) = 'number'
              AND (elem::text) ~ '^[0-9]+$'
              AND EXISTS (
                  SELECT 1
                    FROM public.spa_pilots p
                   WHERE p.pilot_id = (
                       CASE
                           WHEN jsonb_typeof(elem) = 'number' AND (elem::text) ~ '^[0-9]+$'
                           THEN (elem::text)::integer
                           ELSE NULL
                       END
                   )
              )
       ), '[]'::jsonb),
       updated_at = NOW()
 WHERE jsonb_typeof(pc.guaranteed_pilot_ids) = 'array'
   AND EXISTS (
       SELECT 1
         FROM jsonb_array_elements(pc.guaranteed_pilot_ids) AS elem
        WHERE jsonb_typeof(elem) <> 'number'
           OR NOT ((elem::text) ~ '^[0-9]+$')
           OR NOT EXISTS (
               SELECT 1
                 FROM public.spa_pilots p
                WHERE p.pilot_id = (
                    CASE
                        WHEN jsonb_typeof(elem) = 'number' AND (elem::text) ~ '^[0-9]+$'
                        THEN (elem::text)::integer
                        ELSE NULL
                    END
                )
           )
   );

-- 2d. Enforce spa_pilots Unified Fleet Commander invariants
DELETE FROM public.spa_pilot_kit_perks kp
 USING public.spa_pilots p
 WHERE kp.pilot_id = p.pilot_id
   AND p.is_fleet_commander = TRUE;

UPDATE public.spa_pilots
   SET fleet_commander_config = '{}'::jsonb,
       updated_at             = NOW()
 WHERE is_fleet_commander = FALSE
   AND fleet_commander_config <> '{}'::jsonb;

UPDATE public.spa_pilots p
   SET preferred_unit_class = NULL,
       updated_at           = NOW()
 WHERE p.is_fleet_commander = FALSE
   AND p.preferred_unit_class IS NOT NULL
   AND EXISTS (
       SELECT 1
         FROM public.spa_unit_configs u
        WHERE u.unit_class = p.preferred_unit_class
          AND u.is_base = TRUE
   );

-- 2e. Sanitize stale loadout flagship_pilot_id & invalid (0,0,0) flagship sentinel rows
UPDATE public.spa_player_loadouts l
   SET flagship_pilot_id = 0,
       updated_at        = NOW()
 WHERE l.flagship_pilot_id <> 0
   AND NOT EXISTS (
       SELECT 1
         FROM public.spa_pilots p
        WHERE p.pilot_id = l.flagship_pilot_id
          AND p.is_fleet_commander = TRUE
   );

UPDATE public.player_campaign_loadouts l
   SET flagship_pilot_id = 0,
       updated_at        = NOW()
 WHERE l.flagship_pilot_id <> 0
   AND NOT EXISTS (
       SELECT 1
         FROM public.spa_pilots p
        WHERE p.pilot_id = l.flagship_pilot_id
          AND p.is_fleet_commander = TRUE
   );

DELETE FROM public.spa_player_fleet_pilots fp
 WHERE fp.battalion_index = 0
   AND fp.squad_slot = 0
   AND fp.ship_index = 0
   AND (
       fp.unit_class <> 'flagship'
       OR NOT EXISTS (
           SELECT 1
             FROM public.spa_pilots p
            WHERE p.pilot_id = fp.pilot_id
              AND p.is_fleet_commander = TRUE
       )
   );

-- 2f. Strip removed Migration 061 damage-disable modifier varKeys from skills & perks
UPDATE public.spa_catalog_skills s
   SET modifiers = COALESCE((
           SELECT jsonb_agg(elem)
             FROM jsonb_array_elements(s.modifiers) AS elem
            WHERE COALESCE(elem->>'varKey', '') NOT IN (
                'ext.frontQuadrantWeaponInterlock',
                'ext.aftQuadrantPropulsionPenalty',
                'ext.rearHullBoostScalingEnabled',
                'ext.asymmetricVulnerabilityEnabled'
            )
       ), '[]'::jsonb),
       updated_at = NOW()
 WHERE jsonb_typeof(s.modifiers) = 'array'
   AND EXISTS (
       SELECT 1
         FROM jsonb_array_elements(s.modifiers) AS elem
        WHERE COALESCE(elem->>'varKey', '') IN (
            'ext.frontQuadrantWeaponInterlock',
            'ext.aftQuadrantPropulsionPenalty',
            'ext.rearHullBoostScalingEnabled',
            'ext.asymmetricVulnerabilityEnabled'
        )
   );

UPDATE public.spa_catalog_perks pk
   SET modifiers = COALESCE((
           SELECT jsonb_agg(elem)
             FROM jsonb_array_elements(pk.modifiers) AS elem
            WHERE COALESCE(elem->>'varKey', '') NOT IN (
                'ext.frontQuadrantWeaponInterlock',
                'ext.aftQuadrantPropulsionPenalty',
                'ext.rearHullBoostScalingEnabled',
                'ext.asymmetricVulnerabilityEnabled'
            )
       ), '[]'::jsonb),
       updated_at = NOW()
 WHERE jsonb_typeof(pk.modifiers) = 'array'
   AND EXISTS (
       SELECT 1
         FROM jsonb_array_elements(pk.modifiers) AS elem
        WHERE COALESCE(elem->>'varKey', '') IN (
            'ext.frontQuadrantWeaponInterlock',
            'ext.aftQuadrantPropulsionPenalty',
            'ext.rearHullBoostScalingEnabled',
            'ext.asymmetricVulnerabilityEnabled'
        )
   );

-- 2g. Guarantee at least 1 enabled starter Fleet Commander exists & sync player starter ownership
DO $$
DECLARE
    v_starter_fc_id INTEGER;
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM public.spa_pilots
         WHERE is_starter = TRUE
           AND is_enabled = TRUE
           AND is_fleet_commander = TRUE
    ) THEN
        SELECT p.pilot_id
          INTO v_starter_fc_id
          FROM public.spa_pilots p
          JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
         WHERE p.is_starter = TRUE
           AND p.is_enabled = TRUE
         ORDER BY r.rank_order DESC, p.pilot_id ASC
         LIMIT 1;

        IF v_starter_fc_id IS NOT NULL THEN
            DELETE FROM public.spa_pilot_kit_perks
             WHERE pilot_id = v_starter_fc_id;

            UPDATE public.spa_pilots
               SET is_fleet_commander = TRUE,
                   updated_at         = NOW()
             WHERE pilot_id = v_starter_fc_id;
        END IF;
    END IF;
END $$;

INSERT INTO public.spa_player_pilots (player_id, pilot_id, owned_count, updated_at)
SELECT pl.id, p.pilot_id, 1, NOW()
  FROM public.players pl
 CROSS JOIN public.spa_pilots p
 WHERE p.is_starter = TRUE
   AND p.is_enabled = TRUE
ON CONFLICT (player_id, pilot_id) DO UPDATE SET
    owned_count = GREATEST(public.spa_player_pilots.owned_count, 1),
    updated_at  = CASE
        WHEN public.spa_player_pilots.owned_count < 1 THEN NOW()
        ELSE public.spa_player_pilots.updated_at
    END;

INSERT INTO public.spa_player_pilots (player_id, pilot_id, owned_count, updated_at)
SELECT pl.id, fc.pilot_id, 1, NOW()
  FROM public.players pl
 CROSS JOIN (
     SELECT p.pilot_id
       FROM public.spa_pilots p
      WHERE p.is_fleet_commander = TRUE
        AND p.is_enabled = TRUE
      ORDER BY p.is_starter DESC, p.pilot_id ASC
      LIMIT 1
 ) fc
 WHERE NOT EXISTS (
     SELECT 1
       FROM public.spa_player_pilots sp
       JOIN public.spa_pilots ep ON ep.pilot_id = sp.pilot_id
      WHERE sp.player_id = pl.id
        AND sp.owned_count > 0
        AND ep.is_fleet_commander = TRUE
        AND ep.is_enabled = TRUE
 )
ON CONFLICT (player_id, pilot_id) DO UPDATE SET
    owned_count = GREATEST(public.spa_player_pilots.owned_count, 1),
    updated_at  = NOW();

-- ============================================================================
-- 3. Integrity Triggers (Prevent Future Drift)
-- ============================================================================

-- 3a. Updated fn_validate_spa_pilot:
--     - Allows rank change on evolution targets when NEW.is_fleet_commander = TRUE
--     - Normalizes fleet_commander_config = '{}'::jsonb when is_fleet_commander = FALSE
--     - Cleans perks on toggle ON, and cleans cross-table FC references on toggle OFF
CREATE OR REPLACE FUNCTION public.fn_validate_spa_pilot()
RETURNS TRIGGER AS $$
DECLARE
    v_rank         RECORD;
    v_aux_is_base  BOOLEAN;
    v_pref_is_base BOOLEAN;
    v_bad_count    INTEGER;
BEGIN
    SELECT rank_slug, rank_order, can_pilot_command_ship, can_evolve_into,
           is_flagship_only, allowed_doctrine_layers
      INTO v_rank
      FROM public.spa_pilot_ranks
     WHERE rank_slug = NEW.rank_slug;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown pilot rank_slug: %', NEW.rank_slug;
    END IF;

    -- Non-Command-Ship ranks cannot configure Command Ship auxiliaries
    IF NOT v_rank.can_pilot_command_ship
       AND (NEW.command_ship_aux_cap > 0 OR NEW.command_ship_aux_unit_class IS NOT NULL) THEN
        RAISE EXCEPTION 'Rank % cannot configure command_ship_aux_cap or command_ship_aux_unit_class', NEW.rank_slug;
    END IF;

    -- Preferred unit class cannot be a stationary base (flagship allowed for Fleet Commanders)
    IF NEW.preferred_unit_class IS NOT NULL THEN
        SELECT is_base INTO v_pref_is_base
          FROM public.spa_unit_configs
         WHERE unit_class = NEW.preferred_unit_class;
        IF COALESCE(v_pref_is_base, FALSE)
           AND NOT (NEW.is_fleet_commander AND NEW.preferred_unit_class = 'flagship') THEN
            RAISE EXCEPTION 'preferred_unit_class cannot reference a base hull: %', NEW.preferred_unit_class;
        END IF;
    END IF;

    IF NEW.command_ship_aux_unit_class IS NOT NULL THEN
        SELECT is_base INTO v_aux_is_base
          FROM public.spa_unit_configs
         WHERE unit_class = NEW.command_ship_aux_unit_class;
        IF COALESCE(v_aux_is_base, FALSE) THEN
            RAISE EXCEPTION 'command_ship_aux_unit_class cannot reference a base hull: %', NEW.command_ship_aux_unit_class;
        END IF;
    END IF;

    -- Keep fleet_commander_config empty for non-Fleet-Commander pilots
    IF NOT NEW.is_fleet_commander THEN
        NEW.fleet_commander_config := '{}'::jsonb;
    END IF;

    -- Fleet Commanders use Flagship Moveset tuning instead of perks; clear any perks on toggle ON
    IF TG_OP = 'UPDATE' AND NEW.is_fleet_commander AND NOT COALESCE(OLD.is_fleet_commander, FALSE) THEN
        DELETE FROM public.spa_pilot_kit_perks WHERE pilot_id = NEW.pilot_id;
    END IF;

    -- When toggling Fleet Commander OFF, clean all Fleet-Commander-only cross-table references
    IF TG_OP = 'UPDATE' AND COALESCE(OLD.is_fleet_commander, FALSE) AND NOT NEW.is_fleet_commander THEN
        DELETE FROM public.spa_player_fleet_pilots
         WHERE pilot_id = NEW.pilot_id
           AND battalion_index = 0
           AND squad_slot = 0
           AND ship_index = 0;

        UPDATE public.spa_player_loadouts
           SET flagship_pilot_id = 0,
               updated_at        = NOW()
         WHERE flagship_pilot_id = NEW.pilot_id;

        UPDATE public.player_campaign_loadouts
           SET flagship_pilot_id = 0,
               updated_at        = NOW()
         WHERE flagship_pilot_id = NEW.pilot_id;

        UPDATE public.campaign_missions
           SET enemy_commander_id = NULL,
               updated_at         = NOW()
         WHERE enemy_commander_id = NEW.pilot_id;

        UPDATE public.telemetry_barks
           SET commander_id = NULL,
               updated_at   = NOW()
         WHERE commander_id = NEW.pilot_id;
    END IF;

    -- On rank change, ensure existing kit bindings and evolution edges remain valid
    IF TG_OP = 'UPDATE' AND NEW.rank_slug IS DISTINCT FROM OLD.rank_slug THEN
        SELECT COUNT(*) INTO v_bad_count
          FROM public.spa_pilot_kit_doctrines kd
          JOIN public.spa_catalog_doctrines d ON d.doctrine_id = kd.doctrine_id
         WHERE kd.pilot_id = NEW.pilot_id
           AND (
               d.min_rank_order > v_rank.rank_order
               OR NOT EXISTS (
                   SELECT 1
                     FROM jsonb_array_elements_text(v_rank.allowed_doctrine_layers) AS elem
                    WHERE elem = d.brain_layer
               )
           );
        IF v_bad_count > 0 THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: % equipped doctrine(s) are ineligible for that rank',
                NEW.pilot_id, NEW.rank_slug, v_bad_count;
        END IF;

        SELECT COUNT(*) INTO v_bad_count
          FROM public.spa_pilot_kit_skills ks
          JOIN public.spa_catalog_skills s ON s.skill_id = ks.skill_id
         WHERE ks.pilot_id = NEW.pilot_id AND s.min_rank_order > v_rank.rank_order;
        IF v_bad_count > 0 THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: % equipped skill(s) require a higher rank',
                NEW.pilot_id, NEW.rank_slug, v_bad_count;
        END IF;

        SELECT COUNT(*) INTO v_bad_count
          FROM public.spa_pilot_kit_perks kp
          JOIN public.spa_catalog_perks p ON p.perk_id = kp.perk_id
         WHERE kp.pilot_id = NEW.pilot_id AND p.min_rank_order > v_rank.rank_order;
        IF v_bad_count > 0 THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: % equipped perk(s) require a higher rank',
                NEW.pilot_id, NEW.rank_slug, v_bad_count;
        END IF;

        IF NOT v_rank.can_evolve_into AND NOT NEW.is_fleet_commander
           AND EXISTS (SELECT 1 FROM public.spa_pilot_evo_trees WHERE target_pilot_id = NEW.pilot_id) THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: pilot is an evolution target',
                NEW.pilot_id, NEW.rank_slug;
        END IF;

        IF EXISTS (
            SELECT 1
              FROM public.spa_pilot_evo_trees e
              JOIN public.spa_pilots src ON src.pilot_id = e.source_pilot_id
              JOIN public.spa_pilot_ranks sr ON sr.rank_slug = src.rank_slug
             WHERE e.target_pilot_id = NEW.pilot_id
               AND v_rank.rank_order <= sr.rank_order
        ) THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: violates upward evolution rank order',
                NEW.pilot_id, NEW.rank_slug;
        END IF;

        IF EXISTS (
            SELECT 1
              FROM public.spa_pilot_evo_trees e
              JOIN public.spa_pilots tgt ON tgt.pilot_id = e.target_pilot_id
              JOIN public.spa_pilot_ranks tr ON tr.rank_slug = tgt.rank_slug
             WHERE e.source_pilot_id = NEW.pilot_id
               AND tr.rank_order <= v_rank.rank_order
        ) THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: violates upward evolution rank order',
                NEW.pilot_id, NEW.rank_slug;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3b. Reset loadout flagship_pilot_id whenever a pilot is deleted
CREATE OR REPLACE FUNCTION public.fn_cleanup_deleted_pilot_loadouts()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE public.spa_player_loadouts
       SET flagship_pilot_id = 0,
           updated_at        = NOW()
     WHERE flagship_pilot_id = OLD.pilot_id;

    UPDATE public.player_campaign_loadouts
       SET flagship_pilot_id = 0,
           updated_at        = NOW()
     WHERE flagship_pilot_id = OLD.pilot_id;

    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_cleanup_deleted_pilot_loadouts ON public.spa_pilots;
CREATE TRIGGER trg_cleanup_deleted_pilot_loadouts
    AFTER DELETE ON public.spa_pilots
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_cleanup_deleted_pilot_loadouts();

-- 3c. Enforce is_fleet_commander = TRUE on campaign_missions.enemy_commander_id
CREATE OR REPLACE FUNCTION public.fn_validate_campaign_mission_commander()
RETURNS TRIGGER AS $$
DECLARE
    v_is_fc BOOLEAN;
BEGIN
    IF NEW.enemy_commander_id IS NOT NULL THEN
        SELECT is_fleet_commander INTO v_is_fc
          FROM public.spa_pilots
         WHERE pilot_id = NEW.enemy_commander_id;
        IF NOT FOUND OR NOT COALESCE(v_is_fc, FALSE) THEN
            RAISE EXCEPTION 'campaign_missions.enemy_commander_id % must reference a Fleet Commander pilot (is_fleet_commander = TRUE)',
                NEW.enemy_commander_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_campaign_mission_commander ON public.campaign_missions;
CREATE TRIGGER trg_validate_campaign_mission_commander
    BEFORE INSERT OR UPDATE OF enemy_commander_id ON public.campaign_missions
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_validate_campaign_mission_commander();

-- 3d. Enforce is_fleet_commander = TRUE on telemetry_barks.commander_id
CREATE OR REPLACE FUNCTION public.fn_validate_telemetry_bark_commander()
RETURNS TRIGGER AS $$
DECLARE
    v_is_fc BOOLEAN;
BEGIN
    IF NEW.commander_id IS NOT NULL THEN
        SELECT is_fleet_commander INTO v_is_fc
          FROM public.spa_pilots
         WHERE pilot_id = NEW.commander_id;
        IF NOT FOUND OR NOT COALESCE(v_is_fc, FALSE) THEN
            RAISE EXCEPTION 'telemetry_barks.commander_id % must reference a Fleet Commander pilot (is_fleet_commander = TRUE)',
                NEW.commander_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_telemetry_bark_commander ON public.telemetry_barks;
CREATE TRIGGER trg_validate_telemetry_bark_commander
    BEFORE INSERT OR UPDATE OF commander_id ON public.telemetry_barks
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_validate_telemetry_bark_commander();

COMMIT;
