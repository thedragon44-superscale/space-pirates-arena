-- ============================================================================
-- Migration 062: Unified Fleet Commander System
-- ============================================================================
-- Unifies legacy AI Commanders (`spa_ai_commanders`) and Grand Admirals
-- (`grand_admiral` rank/pilots) into a single rank-agnostic Fleet Commander
-- role (`is_fleet_commander = TRUE`) on `public.spa_pilots`:
--   1. Adds `is_fleet_commander` and `fleet_commander_config` JSONB columns to
--      `public.spa_pilots`.
--   2. One-shot clean wipe (guarded via `spa_one_shot_migrations`):
--      - Nulls legacy `campaign_missions.enemy_commander_id` & `telemetry_barks.commander_id`.
--      - Resets stale `flagship_pilot_id` references on loadouts.
--      - Removes `grand_admiral` pilots & rank, strips pack weight key, clears
--        `is_flagship_only` on remaining ranks, and clears `spa_ai_commanders`.
--      - Ensures at least one enabled starter pilot is flagged `is_fleet_commander = TRUE`.
--   3. Repoints `campaign_missions.enemy_commander_id` and `telemetry_barks.commander_id`
--      foreign keys to `public.spa_pilots(pilot_id) ON DELETE SET NULL`.
--   4. Updates DB validation triggers:
--      - `fn_validate_spa_pilot`: allow `preferred_unit_class = 'flagship'` for Fleet
--        Commanders, strip perks when toggling Fleet Commander ON, drop `grand_admiral`
--        evolution restriction.
--      - `fn_validate_pilot_kit_perk`: forbid perks on Fleet Commanders (they use
--        Flagship Moveset overrides instead).
--      - `fn_validate_pilot_evo_tree`: allow evolving into `is_fleet_commander = TRUE`
--        pilots of any evolvable rank.
--      - `fn_validate_player_fleet_pilots`: Flagship sentinel (0,0,0) requires
--        `is_fleet_commander = TRUE` (any rank); standard 40-slot bays allow
--        Fleet Commanders (flex-slotting under their rank's standard caps).
-- ============================================================================

BEGIN;

-- 1. Add Unified Fleet Commander columns to public.spa_pilots
ALTER TABLE public.spa_pilots
    ADD COLUMN IF NOT EXISTS is_fleet_commander BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.spa_pilots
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

-- 2. One-Shot Clean Wipe of Legacy AI Commanders & Grand Admirals
CREATE TABLE IF NOT EXISTS public.spa_one_shot_migrations (
    migration_key VARCHAR(80) PRIMARY KEY,
    applied_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
    v_starter_fc_id   INTEGER;
    v_gadm_order      SMALLINT;
    v_max_other_order SMALLINT;
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM public.spa_one_shot_migrations
         WHERE migration_key = '062_unified_fleet_commanders_wipe'
    ) THEN
        -- Null out legacy commander FK values before repointing FKs to spa_pilots
        UPDATE public.campaign_missions
           SET enemy_commander_id = NULL
         WHERE enemy_commander_id IS NOT NULL;

        UPDATE public.telemetry_barks
           SET commander_id = NULL
         WHERE commander_id IS NOT NULL;

        -- Clear loadout flagship_pilot_id references to legacy grand_admiral pilots
        UPDATE public.spa_player_loadouts
           SET flagship_pilot_id = 0
         WHERE flagship_pilot_id IN (
               SELECT pilot_id FROM public.spa_pilots WHERE rank_slug = 'grand_admiral'
         );

        UPDATE public.player_campaign_loadouts
           SET flagship_pilot_id = 0
         WHERE flagship_pilot_id IN (
               SELECT pilot_id FROM public.spa_pilots WHERE rank_slug = 'grand_admiral'
         );

        -- Unslot legacy grand_admiral pilots from spa_player_fleet_pilots (ON DELETE RESTRICT)
        DELETE FROM public.spa_player_fleet_pilots
         WHERE pilot_id IN (
               SELECT pilot_id FROM public.spa_pilots WHERE rank_slug = 'grand_admiral'
         );

        -- Delete legacy grand_admiral pilots (cascades to kits, inventory, evo edges)
        DELETE FROM public.spa_pilots
         WHERE rank_slug = 'grand_admiral';

        -- Strip grand_admiral weight key from pilot pack configs
        UPDATE public.spa_pilot_pack_configs
           SET rank_weights_json = rank_weights_json - 'grand_admiral',
               updated_at        = NOW()
         WHERE rank_weights_json ? 'grand_admiral';

        -- Re-tier any catalog doctrines/skills/perks referencing grand_admiral's rank_order (ON DELETE RESTRICT)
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
        END IF;

        -- Remove legacy grand_admiral rank (cascades to dismantle yields; sets pack guaranteed_rank_slug NULL)
        DELETE FROM public.spa_pilot_ranks
         WHERE rank_slug = 'grand_admiral';

        -- Clear legacy is_flagship_only flag on any remaining ranks
        UPDATE public.spa_pilot_ranks
           SET is_flagship_only = FALSE,
               updated_at       = NOW()
         WHERE is_flagship_only = TRUE;

        -- Clear legacy spa_ai_commanders rows
        DELETE FROM public.spa_ai_commanders;

        -- Guarantee at least 1 enabled starter pilot is a Fleet Commander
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

        INSERT INTO public.spa_one_shot_migrations (migration_key)
        VALUES ('062_unified_fleet_commanders_wipe')
        ON CONFLICT (migration_key) DO NOTHING;
    END IF;
END $$;

-- 3. Repoint Foreign Keys to public.spa_pilots(pilot_id) ON DELETE SET NULL
DO $$
DECLARE
    v_conname TEXT;
BEGIN
    -- Drop any existing FK on campaign_missions.enemy_commander_id not pointing to spa_pilots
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

    -- Drop any existing FK on telemetry_barks.commander_id not pointing to spa_pilots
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

-- 4. Update Validation Triggers for Unified Fleet Commanders

-- 4a. Pilot row validation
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

    -- Fleet Commanders use Flagship Moveset tuning instead of perks; clear any perks on toggle ON
    IF TG_OP = 'UPDATE' AND NEW.is_fleet_commander AND NOT COALESCE(OLD.is_fleet_commander, FALSE) THEN
        DELETE FROM public.spa_pilot_kit_perks WHERE pilot_id = NEW.pilot_id;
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

        IF NOT v_rank.can_evolve_into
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

-- 4b. Kit perk trigger: enforce min_rank_order AND zero perks for Fleet Commanders
CREATE OR REPLACE FUNCTION public.fn_validate_pilot_kit_perk()
RETURNS TRIGGER AS $$
DECLARE
    v_pilot    RECORD;
    v_min_rank SMALLINT;
BEGIN
    SELECT p.is_fleet_commander, r.rank_slug, r.rank_order
      INTO v_pilot
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.pilot_id;

    IF v_pilot.is_fleet_commander THEN
        RAISE EXCEPTION 'Fleet Commander pilot % cannot equip perks (uses Flagship Moveset overrides instead)',
            NEW.pilot_id;
    END IF;

    SELECT min_rank_order INTO v_min_rank
      FROM public.spa_catalog_perks
     WHERE perk_id = NEW.perk_id;

    IF v_pilot.rank_order < v_min_rank THEN
        RAISE EXCEPTION 'Pilot % (rank_order %) cannot equip perk % (requires min_rank_order %)',
            NEW.pilot_id, v_pilot.rank_order, NEW.perk_id, v_min_rank;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4c. Evolution tree trigger: allow evolving into Fleet Commanders of any evolvable rank
CREATE OR REPLACE FUNCTION public.fn_validate_pilot_evo_tree()
RETURNS TRIGGER AS $$
DECLARE
    v_src RECORD;
    v_tgt RECORD;
BEGIN
    SELECT p.pilot_id, p.rank_slug, r.rank_order
      INTO v_src
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.source_pilot_id;

    SELECT p.pilot_id, p.rank_slug, p.is_fleet_commander, r.rank_order, r.can_evolve_into
      INTO v_tgt
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.target_pilot_id;

    IF NOT v_tgt.can_evolve_into AND NOT v_tgt.is_fleet_commander THEN
        RAISE EXCEPTION 'Evolution into rank % (pilot_id %) is prohibited',
            v_tgt.rank_slug, NEW.target_pilot_id;
    END IF;

    IF v_tgt.rank_order <= v_src.rank_order THEN
        RAISE EXCEPTION 'Evolution target pilot % (rank_order %) must outrank source pilot % (rank_order %)',
            NEW.target_pilot_id, v_tgt.rank_order, NEW.source_pilot_id, v_src.rank_order;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4d. Deferred fleet validation trigger: Flagship sentinel requires is_fleet_commander;
--     standard 40-slot bays permit Fleet Commander flex-slotting under their rank's caps.
CREATE OR REPLACE FUNCTION public.fn_validate_player_fleet_pilots()
RETURNS TRIGGER AS $$
DECLARE
    v_unit              RECORD;
    v_rank              RECORD;
    v_cnt               INTEGER;
    v_adm_squad_cap     SMALLINT;
    v_adm_battalion_cap SMALLINT;
    v_adm_fleet_cap     SMALLINT;
BEGIN
    -- Skip stale intermediate states superseded earlier in the same transaction
    IF NOT EXISTS (
        SELECT 1
          FROM public.spa_player_fleet_pilots fp
         WHERE fp.player_id = NEW.player_id
           AND fp.battalion_index = NEW.battalion_index
           AND fp.squad_slot = NEW.squad_slot
           AND fp.ship_index = NEW.ship_index
           AND fp.pilot_id = NEW.pilot_id
           AND fp.unit_class = NEW.unit_class
    ) THEN
        RETURN NULL;
    END IF;

    SELECT unit_class, is_base, is_command_ship
      INTO v_unit
      FROM public.spa_unit_configs
     WHERE unit_class = NEW.unit_class;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown unit_class: %', NEW.unit_class;
    END IF;

    SELECT p.is_fleet_commander,
           r.rank_slug, r.max_per_squad, r.max_per_battalion, r.max_per_fleet,
           r.can_pilot_command_ship, r.is_admiral_tier
      INTO v_rank
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.pilot_id;

    -- Dedicated Flagship sentinel slot (0, 0, 0): requires unit_class = 'flagship' & is_fleet_commander = TRUE
    IF NEW.battalion_index = 0 AND NEW.squad_slot = 0 AND NEW.ship_index = 0 THEN
        IF NEW.unit_class <> 'flagship' THEN
            RAISE EXCEPTION 'Flagship slot (0,0,0) requires unit_class flagship (got %)', NEW.unit_class;
        END IF;
        IF NOT v_rank.is_fleet_commander THEN
            RAISE EXCEPTION 'Flagship slot (0,0,0) requires a Fleet Commander pilot (pilot_id %)', NEW.pilot_id;
        END IF;
        RETURN NULL;
    END IF;

    -- Standard 40-slot fleet validation (battalions 1..2; Fleet Commanders may flex-slot here)
    IF v_unit.is_base OR NEW.unit_class = 'flagship' THEN
        RAISE EXCEPTION 'Base or Flagship hull % cannot be slotted into battalion %', NEW.unit_class, NEW.battalion_index;
    END IF;

    IF v_unit.is_command_ship AND NOT v_rank.can_pilot_command_ship THEN
        RAISE EXCEPTION 'Pilot % (rank %) cannot pilot Command Ship %',
            NEW.pilot_id, v_rank.rank_slug, NEW.unit_class;
    END IF;

    -- Exact rank caps from spa_pilot_ranks (0 or NULL = unlimited)
    IF v_rank.max_per_squad > 0 THEN
        SELECT COUNT(*) INTO v_cnt
          FROM public.spa_player_fleet_pilots fp
          JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
         WHERE fp.player_id = NEW.player_id
           AND fp.battalion_index = NEW.battalion_index
           AND fp.squad_slot = NEW.squad_slot
           AND p.rank_slug = v_rank.rank_slug;
        IF v_cnt > v_rank.max_per_squad THEN
            RAISE EXCEPTION 'Squad cap exceeded for rank % in battalion % squad % (count %, max %)',
                v_rank.rank_slug, NEW.battalion_index, NEW.squad_slot, v_cnt, v_rank.max_per_squad;
        END IF;
    END IF;

    IF v_rank.max_per_battalion IS NOT NULL AND v_rank.max_per_battalion > 0 THEN
        SELECT COUNT(*) INTO v_cnt
          FROM public.spa_player_fleet_pilots fp
          JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
         WHERE fp.player_id = NEW.player_id
           AND fp.battalion_index = NEW.battalion_index
           AND p.rank_slug = v_rank.rank_slug;
        IF v_cnt > v_rank.max_per_battalion THEN
            RAISE EXCEPTION 'Battalion cap exceeded for rank % in battalion % (count %, max %)',
                v_rank.rank_slug, NEW.battalion_index, v_cnt, v_rank.max_per_battalion;
        END IF;
    END IF;

    IF v_rank.max_per_fleet IS NOT NULL AND v_rank.max_per_fleet > 0 THEN
        SELECT COUNT(*) INTO v_cnt
          FROM public.spa_player_fleet_pilots fp
          JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
         WHERE fp.player_id = NEW.player_id
           AND fp.battalion_index BETWEEN 1 AND 2
           AND p.rank_slug = v_rank.rank_slug;
        IF v_cnt > v_rank.max_per_fleet THEN
            RAISE EXCEPTION 'Fleet cap exceeded for rank % (count %, max %)',
                v_rank.rank_slug, v_cnt, v_rank.max_per_fleet;
        END IF;
    END IF;

    -- Shared Admiral-tier slot caps across standard fleet slots
    IF v_rank.is_admiral_tier THEN
        SELECT MAX(max_per_squad), MAX(max_per_battalion), MAX(max_per_fleet)
          INTO v_adm_squad_cap, v_adm_battalion_cap, v_adm_fleet_cap
          FROM public.spa_pilot_ranks
         WHERE is_admiral_tier = TRUE;

        IF v_adm_squad_cap IS NOT NULL AND v_adm_squad_cap > 0 THEN
            SELECT COUNT(*) INTO v_cnt
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE fp.player_id = NEW.player_id
               AND fp.battalion_index = NEW.battalion_index
               AND fp.squad_slot = NEW.squad_slot
               AND r.is_admiral_tier = TRUE;
            IF v_cnt > v_adm_squad_cap THEN
                RAISE EXCEPTION 'Admiral-tier squad cap exceeded in battalion % squad % (count %, max %)',
                    NEW.battalion_index, NEW.squad_slot, v_cnt, v_adm_squad_cap;
            END IF;
        END IF;

        IF v_adm_battalion_cap IS NOT NULL AND v_adm_battalion_cap > 0 THEN
            SELECT COUNT(*) INTO v_cnt
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE fp.player_id = NEW.player_id
               AND fp.battalion_index = NEW.battalion_index
               AND r.is_admiral_tier = TRUE;
            IF v_cnt > v_adm_battalion_cap THEN
                RAISE EXCEPTION 'Admiral-tier battalion cap exceeded in battalion % (count %, max %)',
                    NEW.battalion_index, v_cnt, v_adm_battalion_cap;
            END IF;
        END IF;

        IF v_adm_fleet_cap IS NOT NULL AND v_adm_fleet_cap > 0 THEN
            SELECT COUNT(*) INTO v_cnt
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE fp.player_id = NEW.player_id
               AND fp.battalion_index BETWEEN 1 AND 2
               AND r.is_admiral_tier = TRUE;
            IF v_cnt > v_adm_fleet_cap THEN
                RAISE EXCEPTION 'Admiral-tier fleet cap exceeded (count %, max %)',
                    v_cnt, v_adm_fleet_cap;
            END IF;
        END IF;
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

COMMIT;
