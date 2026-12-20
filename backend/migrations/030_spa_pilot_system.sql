-- ============================================================================
-- Migration 030: Space Pirates Arena — 100% Data-Driven Pilot System (Phase 1)
-- Idempotent & non-destructive:
--   1. spa_pilot_ranks               (rank hierarchy, caps, command ship & evo rules)
--   2. spa_catalog_doctrines         (tier-gated 5-layer AI brain doctrines + Ensign defaults)
--   3. spa_catalog_skills            (tier-gated active/triggered combat primitives)
--   4. spa_catalog_perks             (tier-gated passives, affinities, auras, CoC & fleet perks)
--   5. spa_pilots                    (unique pilot definitions, lore variants, aux config)
--   6. spa_pilot_kit_doctrines / spa_pilot_kit_skills / spa_pilot_kit_perks
--      + spa_pilot_loadout_kits view (tier-gated pilot kit assignments)
--   7. spa_pilot_evo_trees           (linear upward evolution paths; blocks grand_admiral)
--   8. spa_player_fleet_pilots       (40-slot 2-battalion roster; unique pilot_id per player)
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Pilot Rank Hierarchy & Fleet Caps (100% Data-Driven)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.spa_pilot_ranks (
    rank_slug              VARCHAR(32) PRIMARY KEY,
    display_name           VARCHAR(64) NOT NULL,
    abbreviation           VARCHAR(12) NOT NULL,
    rank_order             SMALLINT NOT NULL UNIQUE CHECK (rank_order >= 1),
    brain_layer            VARCHAR(32) NOT NULL
                               CHECK (brain_layer IN ('base_loop', 'formation', 'targeting', 'tactical', 'macro')),
    chain_tier_group       VARCHAR(32) NOT NULL
                               CHECK (chain_tier_group IN ('ensign', 'lieutenant', 'commander', 'captain', 'admiral')),
    max_per_squad          SMALLINT NOT NULL CHECK (max_per_squad >= 1 AND max_per_squad <= 5),
    max_per_battalion      SMALLINT CHECK (max_per_battalion IS NULL OR max_per_battalion >= 1),
    max_per_fleet          SMALLINT CHECK (max_per_fleet IS NULL OR max_per_fleet >= 1),
    can_pilot_command_ship BOOLEAN NOT NULL DEFAULT FALSE,
    is_admiral_tier        BOOLEAN NOT NULL DEFAULT FALSE,
    can_evolve_into        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT spa_pilot_ranks_grand_admiral_no_evo
        CHECK (rank_slug <> 'grand_admiral' OR can_evolve_into = FALSE)
);

-- ============================================================================
-- 2. Tier-Gated Master Catalog: Doctrines (5-Layer AI Brain Rules)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.spa_catalog_doctrines (
    doctrine_id           SERIAL PRIMARY KEY,
    slug                  VARCHAR(64) NOT NULL UNIQUE,
    display_name          VARCHAR(96) NOT NULL,
    description           TEXT NOT NULL DEFAULT '',
    brain_layer           VARCHAR(32) NOT NULL
                              CHECK (brain_layer IN ('base_loop', 'formation', 'targeting', 'tactical', 'macro')),
    min_rank_order        SMALLINT NOT NULL REFERENCES public.spa_pilot_ranks(rank_order) ON DELETE RESTRICT,
    is_ensign_default     BOOLEAN NOT NULL DEFAULT FALSE,
    aggression            DOUBLE PRECISION NOT NULL DEFAULT 0.50 CHECK (aggression >= 0.0 AND aggression <= 1.0),
    caution               DOUBLE PRECISION NOT NULL DEFAULT 0.50 CHECK (caution >= 0.0 AND caution <= 1.0),
    cohesion_weight       DOUBLE PRECISION NOT NULL DEFAULT 0.50 CHECK (cohesion_weight >= 0.0 AND cohesion_weight <= 1.0),
    disengage_hp_pct      DOUBLE PRECISION NOT NULL DEFAULT 0.00 CHECK (disengage_hp_pct >= 0.0 AND disengage_hp_pct <= 1.0),
    engagement_range_mult DOUBLE PRECISION NOT NULL DEFAULT 1.00 CHECK (engagement_range_mult > 0.0 AND engagement_range_mult <= 3.0),
    flank_angle_deg       DOUBLE PRECISION NOT NULL DEFAULT 0.00 CHECK (flank_angle_deg >= 0.0 AND flank_angle_deg <= 180.0),
    spacing_px            DOUBLE PRECISION NOT NULL DEFAULT 72.0 CHECK (spacing_px >= 0.0 AND spacing_px <= 500.0),
    target_priority       VARCHAR(32) NOT NULL DEFAULT 'nearest_threat'
                              CHECK (target_priority IN (
                                  'nearest_threat', 'lowest_hp', 'highest_dps',
                                  'harvesters', 'cargo_carriers', 'flagship',
                                  'enemy_base', 'ally_base_defense', 'ally_harvester_escort',
                                  'healers', 'focus_leader_target'
                              )),
    tactical_maneuver     VARCHAR(32) NOT NULL DEFAULT 'hold_engage'
                              CHECK (tactical_maneuver IN (
                                  'hold_engage', 'flank_left', 'flank_right', 'pincer_flank',
                                  'kite_standoff', 'brawl_dive', 'disengage_regroup', 'screen_intercept'
                              )),
    macro_objective       VARCHAR(32) NOT NULL DEFAULT 'balanced_skirmish'
                              CHECK (macro_objective IN (
                                  'balanced_skirmish', 'economic_harvest', 'cargo_raid',
                                  'base_siege', 'home_defense', 'escort_convoy',
                                  'flagship_spearhead', 'map_control'
                              )),
    formation_shape       VARCHAR(32) NOT NULL DEFAULT 'none'
                              CHECK (formation_shape IN (
                                  'none', 'wedge', 'line', 'column', 'echelon',
                                  'guard_ring', 'phalanx', 'skirmish_spread', 'diamond'
                              )),
    formation_placement   VARCHAR(32) NOT NULL DEFAULT 'center'
                              CHECK (formation_placement IN (
                                  'vanguard', 'center', 'rear', 'flank_left', 'flank_right', 'anchor'
                              )),
    extra_params          JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_enabled            BOOLEAN NOT NULL DEFAULT TRUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT spa_catalog_doctrines_ensign_default_rank_check
        CHECK (is_ensign_default = FALSE OR min_rank_order = 1)
);

CREATE INDEX IF NOT EXISTS idx_spa_catalog_doctrines_layer_rank
    ON public.spa_catalog_doctrines (brain_layer, min_rank_order, is_enabled);

CREATE UNIQUE INDEX IF NOT EXISTS uq_spa_catalog_doctrines_ensign_default_per_layer
    ON public.spa_catalog_doctrines (brain_layer)
    WHERE is_ensign_default = TRUE;

-- ============================================================================
-- 3. Tier-Gated Master Catalog: Skills (Active/Triggered Combat Primitives)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.spa_catalog_skills (
    skill_id       SERIAL PRIMARY KEY,
    slug           VARCHAR(64) NOT NULL UNIQUE,
    display_name   VARCHAR(96) NOT NULL,
    description    TEXT NOT NULL DEFAULT '',
    min_rank_order SMALLINT NOT NULL REFERENCES public.spa_pilot_ranks(rank_order) ON DELETE RESTRICT,
    trigger_type   VARCHAR(32) NOT NULL
                       CHECK (trigger_type IN (
                           'on_cooldown', 'on_low_shield', 'on_low_hull',
                           'on_enemy_in_range', 'on_ally_low_hp', 'on_kill',
                           'on_cargo_full', 'on_squad_engaged', 'on_spawn',
                           'on_flagship_threatened'
                       )),
    scope_type     VARCHAR(32) NOT NULL
                       CHECK (scope_type IN (
                           'self', 'squad', 'radius_allies', 'radius_enemies',
                           'single_target', 'command_auxiliaries', 'battalion'
                       )),
    effect_type    VARCHAR(32) NOT NULL
                       CHECK (effect_type IN (
                           'speed_boost', 'damage_boost', 'fire_rate_boost',
                           'shield_burst', 'hull_repair', 'shield_regen_aura',
                           'evasion_dodge', 'cryo_pulse', 'emp_disrupt',
                           'taunt_aggro', 'harvest_overdrive', 'deploy_auxiliary',
                           'focus_mark', 'damage_reduction'
                       )),
    threshold_pct  DOUBLE PRECISION NOT NULL DEFAULT 0.0 CHECK (threshold_pct >= 0.0 AND threshold_pct <= 1.0),
    radius         DOUBLE PRECISION NOT NULL DEFAULT 0.0 CHECK (radius >= 0.0),
    magnitude      DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    duration_sec   DOUBLE PRECISION NOT NULL DEFAULT 0.0 CHECK (duration_sec >= 0.0),
    cooldown_sec   DOUBLE PRECISION NOT NULL DEFAULT 10.0 CHECK (cooldown_sec >= 0.0),
    is_enabled     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_spa_catalog_skills_rank
    ON public.spa_catalog_skills (min_rank_order, is_enabled);

-- ============================================================================
-- 4. Tier-Gated Master Catalog: Perks (Always-On Passives, Affinities & Auras)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.spa_catalog_perks (
    perk_id                  SERIAL PRIMARY KEY,
    slug                     VARCHAR(64) NOT NULL UNIQUE,
    display_name             VARCHAR(96) NOT NULL,
    description              TEXT NOT NULL DEFAULT '',
    min_rank_order           SMALLINT NOT NULL REFERENCES public.spa_pilot_ranks(rank_order) ON DELETE RESTRICT,
    perk_category            VARCHAR(32) NOT NULL
                                 CHECK (perk_category IN (
                                     'class_affinity', 'personal_passive', 'squad_aura',
                                     'chain_of_command', 'fleet_perk'
                                 )),
    requires_preferred_class BOOLEAN NOT NULL DEFAULT FALSE,
    requires_full_chain      BOOLEAN NOT NULL DEFAULT FALSE,
    scope_type               VARCHAR(32) NOT NULL
                                 CHECK (scope_type IN (
                                     'self', 'squad', 'battalion', 'fleet', 'command_auxiliaries'
                                 )),
    stat_key                 VARCHAR(32) NOT NULL
                                 CHECK (stat_key IN (
                                     'speed_mult', 'turn_rate_mult', 'damage_mult', 'fire_rate_mult',
                                     'shield_max_mult', 'hull_max_mult', 'shield_regen_add', 'hull_regen_add',
                                     'range_mult', 'harvest_rate_mult', 'cargo_cap_mult', 'heal_rate_mult',
                                     'damage_taken_mult', 'cooldown_reduction_pct', 'aux_cap_add', 'aux_hp_mult'
                                 )),
    modifier_value           DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    is_enabled               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_spa_catalog_perks_rank_cat
    ON public.spa_catalog_perks (perk_category, min_rank_order, is_enabled);

-- ============================================================================
-- 5. Master Pilot Definitions (Unique pilot_id per Lore Variant / Promotion)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.spa_pilots (
    pilot_id                    SERIAL PRIMARY KEY,
    slug                        VARCHAR(80) NOT NULL UNIQUE,
    lore_character_group        VARCHAR(64) NOT NULL DEFAULT '',
    name                        VARCHAR(120) NOT NULL,
    callsign                    VARCHAR(64) NOT NULL DEFAULT '',
    bio                         TEXT NOT NULL DEFAULT '',
    faction_slug                VARCHAR(64) NOT NULL DEFAULT 'independent',
    rank_slug                   VARCHAR(32) NOT NULL REFERENCES public.spa_pilot_ranks(rank_slug) ON DELETE RESTRICT,
    preferred_unit_class        VARCHAR(64) REFERENCES public.spa_unit_configs(unit_class) ON DELETE SET NULL,
    formation_placement_pref    VARCHAR(32) NOT NULL DEFAULT 'center'
                                    CHECK (formation_placement_pref IN (
                                        'vanguard', 'center', 'rear', 'flank_left', 'flank_right', 'anchor'
                                    )),
    command_ship_aux_cap        SMALLINT NOT NULL DEFAULT 0 CHECK (command_ship_aux_cap >= 0 AND command_ship_aux_cap <= 12),
    command_ship_aux_unit_class VARCHAR(64) REFERENCES public.spa_unit_configs(unit_class) ON DELETE SET NULL,
    portrait_asset_key          TEXT NOT NULL DEFAULT '',
    comms_pack_key              TEXT NOT NULL DEFAULT '',
    is_starter                  BOOLEAN NOT NULL DEFAULT FALSE,
    is_enabled                  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT spa_pilots_aux_pair_check
        CHECK (command_ship_aux_cap = 0 OR command_ship_aux_unit_class IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_spa_pilots_rank_faction
    ON public.spa_pilots (rank_slug, faction_slug, is_enabled);

CREATE INDEX IF NOT EXISTS idx_spa_pilots_lore_group
    ON public.spa_pilots (lore_character_group)
    WHERE lore_character_group <> '';

-- ============================================================================
-- 6. Pilot Loadout Kit Join Tables (Tier-Gated Bindings) + Unified View
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.spa_pilot_kit_doctrines (
    pilot_id    INTEGER NOT NULL REFERENCES public.spa_pilots(pilot_id) ON DELETE CASCADE,
    doctrine_id INTEGER NOT NULL REFERENCES public.spa_catalog_doctrines(doctrine_id) ON DELETE CASCADE,
    slot_order  SMALLINT NOT NULL DEFAULT 0 CHECK (slot_order >= 0),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (pilot_id, doctrine_id)
);

CREATE INDEX IF NOT EXISTS idx_spa_pilot_kit_doctrines_pilot
    ON public.spa_pilot_kit_doctrines (pilot_id, slot_order);

CREATE TABLE IF NOT EXISTS public.spa_pilot_kit_skills (
    pilot_id   INTEGER NOT NULL REFERENCES public.spa_pilots(pilot_id) ON DELETE CASCADE,
    skill_id   INTEGER NOT NULL REFERENCES public.spa_catalog_skills(skill_id) ON DELETE CASCADE,
    slot_order SMALLINT NOT NULL DEFAULT 0 CHECK (slot_order >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (pilot_id, skill_id)
);

CREATE INDEX IF NOT EXISTS idx_spa_pilot_kit_skills_pilot
    ON public.spa_pilot_kit_skills (pilot_id, slot_order);

CREATE TABLE IF NOT EXISTS public.spa_pilot_kit_perks (
    pilot_id   INTEGER NOT NULL REFERENCES public.spa_pilots(pilot_id) ON DELETE CASCADE,
    perk_id    INTEGER NOT NULL REFERENCES public.spa_catalog_perks(perk_id) ON DELETE CASCADE,
    slot_order SMALLINT NOT NULL DEFAULT 0 CHECK (slot_order >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (pilot_id, perk_id)
);

CREATE INDEX IF NOT EXISTS idx_spa_pilot_kit_perks_pilot
    ON public.spa_pilot_kit_perks (pilot_id, slot_order);

CREATE OR REPLACE VIEW public.spa_pilot_loadout_kits AS
    SELECT pilot_id, 'doctrine'::VARCHAR(16) AS kit_type, doctrine_id AS catalog_id, slot_order
      FROM public.spa_pilot_kit_doctrines
    UNION ALL
    SELECT pilot_id, 'skill'::VARCHAR(16) AS kit_type, skill_id AS catalog_id, slot_order
      FROM public.spa_pilot_kit_skills
    UNION ALL
    SELECT pilot_id, 'perk'::VARCHAR(16) AS kit_type, perk_id AS catalog_id, slot_order
      FROM public.spa_pilot_kit_perks;

-- ============================================================================
-- 7. Pilot Evolution Trees (Strictly Linear Upward Paths; No Grand Admiral Evo)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.spa_pilot_evo_trees (
    evo_id          SERIAL PRIMARY KEY,
    source_pilot_id INTEGER NOT NULL UNIQUE REFERENCES public.spa_pilots(pilot_id) ON DELETE CASCADE,
    target_pilot_id INTEGER NOT NULL UNIQUE REFERENCES public.spa_pilots(pilot_id) ON DELETE CASCADE,
    dupe_cost       INTEGER NOT NULL DEFAULT 1 CHECK (dupe_cost >= 0),
    resource_costs  JSONB NOT NULL DEFAULT '{}'::jsonb
                        CHECK (jsonb_typeof(resource_costs) = 'object'),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT spa_pilot_evo_trees_no_self_evo CHECK (source_pilot_id <> target_pilot_id)
);

-- ============================================================================
-- 8. Player 40-Pilot Fleet Docking Assignments
--    2 Battalions (1..2) x 4 Squads (1..4) x 5 Ships (0..4) = 40 Slots
--    UNIQUE (player_id, pilot_id) rejects any duplicate pilot_id in a fleet.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.spa_player_fleet_pilots (
    player_id       INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    battalion_index SMALLINT NOT NULL CHECK (battalion_index BETWEEN 1 AND 2),
    squad_slot      SMALLINT NOT NULL CHECK (squad_slot BETWEEN 1 AND 4),
    ship_index      SMALLINT NOT NULL CHECK (ship_index BETWEEN 0 AND 4),
    unit_class      VARCHAR(64) NOT NULL REFERENCES public.spa_unit_configs(unit_class) ON DELETE RESTRICT,
    pilot_id        INTEGER NOT NULL REFERENCES public.spa_pilots(pilot_id) ON DELETE RESTRICT,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (player_id, battalion_index, squad_slot, ship_index),
    CONSTRAINT uq_spa_player_fleet_pilots_unique_pilot
        UNIQUE (player_id, pilot_id) DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX IF NOT EXISTS idx_spa_player_fleet_pilots_player
    ON public.spa_player_fleet_pilots (player_id, battalion_index, squad_slot);

-- ============================================================================
-- 9. Integrity Triggers (100% Data-Driven Against spa_pilot_ranks & Catalogs)
-- ============================================================================

-- 9a. Validate pilot row against rank capabilities, unit eligibility, kit gates, and evo trees
CREATE OR REPLACE FUNCTION public.fn_validate_spa_pilot()
RETURNS TRIGGER AS $$
DECLARE
    v_rank          RECORD;
    v_aux_is_base   BOOLEAN;
    v_pref_is_base  BOOLEAN;
    v_bad_count     INTEGER;
BEGIN
    SELECT rank_slug, rank_order, can_pilot_command_ship, can_evolve_into
      INTO v_rank
      FROM public.spa_pilot_ranks
     WHERE rank_slug = NEW.rank_slug;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown pilot rank_slug: %', NEW.rank_slug;
    END IF;

    -- Non-Admiral ranks cannot configure Command Ship auxiliaries
    IF NOT v_rank.can_pilot_command_ship
       AND (NEW.command_ship_aux_cap > 0 OR NEW.command_ship_aux_unit_class IS NOT NULL) THEN
        RAISE EXCEPTION 'Rank % cannot configure command_ship_aux_cap or command_ship_aux_unit_class', NEW.rank_slug;
    END IF;

    -- Preferred unit class and auxiliary unit class cannot be stationary corner bases
    IF NEW.preferred_unit_class IS NOT NULL THEN
        SELECT is_base INTO v_pref_is_base
          FROM public.spa_unit_configs
         WHERE unit_class = NEW.preferred_unit_class;
        IF COALESCE(v_pref_is_base, FALSE) THEN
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

    -- On rank change, ensure existing kit bindings and evolution edges remain valid
    IF TG_OP = 'UPDATE' AND NEW.rank_slug IS DISTINCT FROM OLD.rank_slug THEN
        SELECT COUNT(*) INTO v_bad_count
          FROM public.spa_pilot_kit_doctrines kd
          JOIN public.spa_catalog_doctrines d ON d.doctrine_id = kd.doctrine_id
         WHERE kd.pilot_id = NEW.pilot_id AND d.min_rank_order > v_rank.rank_order;
        IF v_bad_count > 0 THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: % equipped doctrine(s) require a higher rank',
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

        -- Cannot turn an existing evolution target into grand_admiral (or non-evolvable rank)
        IF (NOT v_rank.can_evolve_into OR NEW.rank_slug = 'grand_admiral')
           AND EXISTS (SELECT 1 FROM public.spa_pilot_evo_trees WHERE target_pilot_id = NEW.pilot_id) THEN
            RAISE EXCEPTION 'Cannot change pilot % to rank %: pilot is an evolution target',
                NEW.pilot_id, NEW.rank_slug;
        END IF;

        -- Preserve strict upward rank order along existing evolution edges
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

DROP TRIGGER IF EXISTS trg_validate_spa_pilot ON public.spa_pilots;
CREATE TRIGGER trg_validate_spa_pilot
    BEFORE INSERT OR UPDATE ON public.spa_pilots
    FOR EACH ROW EXECUTE FUNCTION public.fn_validate_spa_pilot();

-- 9b. Tier-gating triggers for kit assignments (pilot.rank_order >= catalog.min_rank_order)
CREATE OR REPLACE FUNCTION public.fn_validate_pilot_kit_doctrine()
RETURNS TRIGGER AS $$
DECLARE
    v_pilot_rank SMALLINT;
    v_min_rank   SMALLINT;
BEGIN
    SELECT r.rank_order INTO v_pilot_rank
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.pilot_id;

    SELECT min_rank_order INTO v_min_rank
      FROM public.spa_catalog_doctrines
     WHERE doctrine_id = NEW.doctrine_id;

    IF v_pilot_rank < v_min_rank THEN
        RAISE EXCEPTION 'Pilot % (rank_order %) cannot equip doctrine % (requires min_rank_order %)',
            NEW.pilot_id, v_pilot_rank, NEW.doctrine_id, v_min_rank;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_pilot_kit_doctrine ON public.spa_pilot_kit_doctrines;
CREATE TRIGGER trg_validate_pilot_kit_doctrine
    BEFORE INSERT OR UPDATE ON public.spa_pilot_kit_doctrines
    FOR EACH ROW EXECUTE FUNCTION public.fn_validate_pilot_kit_doctrine();

CREATE OR REPLACE FUNCTION public.fn_validate_pilot_kit_skill()
RETURNS TRIGGER AS $$
DECLARE
    v_pilot_rank SMALLINT;
    v_min_rank   SMALLINT;
BEGIN
    SELECT r.rank_order INTO v_pilot_rank
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.pilot_id;

    SELECT min_rank_order INTO v_min_rank
      FROM public.spa_catalog_skills
     WHERE skill_id = NEW.skill_id;

    IF v_pilot_rank < v_min_rank THEN
        RAISE EXCEPTION 'Pilot % (rank_order %) cannot equip skill % (requires min_rank_order %)',
            NEW.pilot_id, v_pilot_rank, NEW.skill_id, v_min_rank;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_pilot_kit_skill ON public.spa_pilot_kit_skills;
CREATE TRIGGER trg_validate_pilot_kit_skill
    BEFORE INSERT OR UPDATE ON public.spa_pilot_kit_skills
    FOR EACH ROW EXECUTE FUNCTION public.fn_validate_pilot_kit_skill();

CREATE OR REPLACE FUNCTION public.fn_validate_pilot_kit_perk()
RETURNS TRIGGER AS $$
DECLARE
    v_pilot_rank SMALLINT;
    v_min_rank   SMALLINT;
BEGIN
    SELECT r.rank_order INTO v_pilot_rank
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.pilot_id;

    SELECT min_rank_order INTO v_min_rank
      FROM public.spa_catalog_perks
     WHERE perk_id = NEW.perk_id;

    IF v_pilot_rank < v_min_rank THEN
        RAISE EXCEPTION 'Pilot % (rank_order %) cannot equip perk % (requires min_rank_order %)',
            NEW.pilot_id, v_pilot_rank, NEW.perk_id, v_min_rank;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_pilot_kit_perk ON public.spa_pilot_kit_perks;
CREATE TRIGGER trg_validate_pilot_kit_perk
    BEFORE INSERT OR UPDATE ON public.spa_pilot_kit_perks
    FOR EACH ROW EXECUTE FUNCTION public.fn_validate_pilot_kit_perk();

-- 9c. Evolution tree trigger: strictly upward promotion & NEVER evolve into grand_admiral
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

    SELECT p.pilot_id, p.rank_slug, r.rank_order, r.can_evolve_into
      INTO v_tgt
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.target_pilot_id;

    IF v_tgt.rank_slug = 'grand_admiral' OR NOT v_tgt.can_evolve_into THEN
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

DROP TRIGGER IF EXISTS trg_validate_pilot_evo_tree ON public.spa_pilot_evo_trees;
CREATE TRIGGER trg_validate_pilot_evo_tree
    BEFORE INSERT OR UPDATE ON public.spa_pilot_evo_trees
    FOR EACH ROW EXECUTE FUNCTION public.fn_validate_pilot_evo_tree();

-- 9d. Deferred fleet validation trigger: enforces DB-driven rank caps & Command Ship exclusivity
CREATE OR REPLACE FUNCTION public.fn_validate_player_fleet_pilots()
RETURNS TRIGGER AS $$
DECLARE
    v_unit                RECORD;
    v_rank                RECORD;
    v_cnt                 INTEGER;
    v_adm_squad_cap       SMALLINT;
    v_adm_battalion_cap   SMALLINT;
    v_adm_fleet_cap       SMALLINT;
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

    -- 1. Validate hull eligibility & Command Ship exclusivity
    SELECT unit_class, is_base, is_command_ship
      INTO v_unit
      FROM public.spa_unit_configs
     WHERE unit_class = NEW.unit_class;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown unit_class: %', NEW.unit_class;
    END IF;

    IF v_unit.is_base THEN
        RAISE EXCEPTION 'Base hull % cannot be slotted into a player fleet', NEW.unit_class;
    END IF;

    SELECT r.rank_slug, r.max_per_squad, r.max_per_battalion, r.max_per_fleet,
           r.can_pilot_command_ship, r.is_admiral_tier
      INTO v_rank
      FROM public.spa_pilots p
      JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
     WHERE p.pilot_id = NEW.pilot_id;

    IF v_unit.is_command_ship AND NOT v_rank.can_pilot_command_ship THEN
        RAISE EXCEPTION 'Pilot % (rank %) cannot pilot Command Ship %',
            NEW.pilot_id, v_rank.rank_slug, NEW.unit_class;
    END IF;

    -- 2. Enforce exact rank caps from spa_pilot_ranks (squad / battalion / fleet)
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

    IF v_rank.max_per_battalion IS NOT NULL THEN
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

    IF v_rank.max_per_fleet IS NOT NULL THEN
        SELECT COUNT(*) INTO v_cnt
          FROM public.spa_player_fleet_pilots fp
          JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
         WHERE fp.player_id = NEW.player_id
           AND p.rank_slug = v_rank.rank_slug;
        IF v_cnt > v_rank.max_per_fleet THEN
            RAISE EXCEPTION 'Fleet cap exceeded for rank % (count %, max %)',
                v_rank.rank_slug, v_cnt, v_rank.max_per_fleet;
        END IF;
    END IF;

    -- 3. Enforce shared Admiral-tier slot caps (Admiral + Grand Admiral) from spa_pilot_ranks
    IF v_rank.is_admiral_tier THEN
        SELECT MAX(max_per_squad), MAX(max_per_battalion), MAX(max_per_fleet)
          INTO v_adm_squad_cap, v_adm_battalion_cap, v_adm_fleet_cap
          FROM public.spa_pilot_ranks
         WHERE is_admiral_tier = TRUE;

        IF v_adm_squad_cap IS NOT NULL THEN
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

        IF v_adm_battalion_cap IS NOT NULL THEN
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

        IF v_adm_fleet_cap IS NOT NULL THEN
            SELECT COUNT(*) INTO v_cnt
              FROM public.spa_player_fleet_pilots fp
              JOIN public.spa_pilots p ON p.pilot_id = fp.pilot_id
              JOIN public.spa_pilot_ranks r ON r.rank_slug = p.rank_slug
             WHERE fp.player_id = NEW.player_id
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

DROP TRIGGER IF EXISTS trg_validate_player_fleet_pilots ON public.spa_player_fleet_pilots;
CREATE CONSTRAINT TRIGGER trg_validate_player_fleet_pilots
    AFTER INSERT OR UPDATE ON public.spa_player_fleet_pilots
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.fn_validate_player_fleet_pilots();

-- ============================================================================
-- 10. Idempotent Data-Driven Seed: Ranks & Tier-Gated Master Catalogs
--     (Admin Dashboard can add/edit all rows; Go hydrates 100% from DB.)
-- ============================================================================

-- 10a. Pilot Ranks (6-Tier Command Hierarchy)
INSERT INTO public.spa_pilot_ranks (
    rank_slug, display_name, abbreviation, rank_order, brain_layer, chain_tier_group,
    max_per_squad, max_per_battalion, max_per_fleet,
    can_pilot_command_ship, is_admiral_tier, can_evolve_into
) VALUES
    ('ensign',        'Ensign',        'ENS',  1, 'base_loop', 'ensign',     5, NULL, NULL, FALSE, FALSE, TRUE),
    ('lieutenant',    'Lieutenant',    'LT',   2, 'formation', 'lieutenant', 1, 4,    8,    FALSE, FALSE, TRUE),
    ('commander',     'Commander',     'CDR',  3, 'targeting', 'commander',  1, 4,    8,    FALSE, FALSE, TRUE),
    ('captain',       'Captain',       'CAPT', 4, 'tactical',  'captain',    1, 4,    8,    FALSE, FALSE, TRUE),
    ('admiral',       'Admiral',       'ADM',  5, 'macro',     'admiral',    1, 1,    2,    TRUE,  TRUE,  TRUE),
    ('grand_admiral', 'Grand Admiral', 'GADM', 6, 'macro',     'admiral',    1, 1,    1,    TRUE,  TRUE,  FALSE)
ON CONFLICT (rank_slug) DO NOTHING;

-- 10b. Tier-Gated Doctrines (Includes is_ensign_default rows for each brain layer so
--      degraded officer layers hydrate 100% from PostgreSQL with zero Go fallbacks)
INSERT INTO public.spa_catalog_doctrines (
    slug, display_name, description, brain_layer, min_rank_order, is_ensign_default,
    aggression, caution, cohesion_weight, disengage_hp_pct, engagement_range_mult,
    flank_angle_deg, spacing_px, target_priority, tactical_maneuver,
    macro_objective, formation_shape, formation_placement
) VALUES
    -- Base Loop (Rank 1: Ensign)
    (
        'ensign_default_base_loop', 'Standard Combat Loop',
        'Default Ensign personal combat/harvest/survival protocol.',
        'base_loop', 1, TRUE,
        0.55, 0.35, 0.45, 0.15, 1.00, 0.0, 72.0,
        'nearest_threat', 'hold_engage', 'balanced_skirmish', 'none', 'center'
    ),
    (
        'ensign_harvester_protocol', 'Autonomous Harvest Loop',
        'Prioritizes resource extraction and cargo return while evading threats.',
        'base_loop', 1, FALSE,
        0.20, 0.75, 0.35, 0.30, 0.90, 0.0, 80.0,
        'ally_harvester_escort', 'disengage_regroup', 'economic_harvest', 'none', 'rear'
    ),
    (
        'ensign_berserker_loop', 'Aggressive Intercept Loop',
        'High-aggression close-quarters engagement with minimal retreat instinct.',
        'base_loop', 1, FALSE,
        0.85, 0.15, 0.40, 0.05, 0.90, 0.0, 64.0,
        'nearest_threat', 'brawl_dive', 'balanced_skirmish', 'none', 'vanguard'
    ),
    (
        'ensign_support_protocol', 'Field Triage Loop',
        'Maintains safe stand-off behind damaged allies for sustained repair.',
        'base_loop', 1, FALSE,
        0.25, 0.70, 0.75, 0.25, 1.05, 0.0, 76.0,
        'ally_harvester_escort', 'kite_standoff', 'escort_convoy', 'none', 'rear'
    ),

    -- Degraded Ensign Default Fallbacks for Higher Brain Layers (min_rank_order = 1)
    (
        'ensign_default_formation', 'Loose Scatter (Degraded Formation)',
        'Fallback formation protocol when no Lieutenant is alive in the squad.',
        'formation', 1, TRUE,
        0.50, 0.40, 0.25, 0.15, 1.00, 0.0, 84.0,
        'nearest_threat', 'hold_engage', 'balanced_skirmish', 'none', 'center'
    ),
    (
        'ensign_default_targeting', 'Opportunistic Target (Degraded Targeting)',
        'Fallback targeting protocol when no Commander is alive in the squad.',
        'targeting', 1, TRUE,
        0.50, 0.40, 0.35, 0.15, 1.00, 0.0, 72.0,
        'nearest_threat', 'hold_engage', 'balanced_skirmish', 'none', 'center'
    ),
    (
        'ensign_default_tactical', 'Direct Approach (Degraded Tactical)',
        'Fallback tactical protocol when no Captain is alive in the squad.',
        'tactical', 1, TRUE,
        0.55, 0.35, 0.35, 0.15, 1.00, 0.0, 72.0,
        'nearest_threat', 'hold_engage', 'balanced_skirmish', 'none', 'center'
    ),
    (
        'ensign_default_macro', 'Local Skirmish (Degraded Macro)',
        'Fallback macro protocol when no Admiral is alive in the squad.',
        'macro', 1, TRUE,
        0.50, 0.40, 0.35, 0.15, 1.00, 0.0, 72.0,
        'nearest_threat', 'hold_engage', 'balanced_skirmish', 'none', 'center'
    ),

    -- Formation Layer (Rank 2: Lieutenant)
    (
        'lt_formation_wedge', 'Spearhead Wedge',
        'Tight assault wedge concentrating forward firepower.',
        'formation', 2, FALSE,
        0.70, 0.30, 0.80, 0.15, 1.00, 0.0, 68.0,
        'nearest_threat', 'hold_engage', 'balanced_skirmish', 'wedge', 'vanguard'
    ),
    (
        'lt_formation_line', 'Broadside Line',
        'Wide firing line maximizing overlapping weapon arcs.',
        'formation', 2, FALSE,
        0.60, 0.40, 0.85, 0.20, 1.10, 0.0, 78.0,
        'nearest_threat', 'hold_engage', 'balanced_skirmish', 'line', 'center'
    ),
    (
        'lt_formation_guard_ring', 'Aegis Guard Ring',
        'Protective perimeter orbiting the squad anchor or convoy.',
        'formation', 2, FALSE,
        0.45, 0.65, 0.90, 0.25, 0.95, 0.0, 74.0,
        'ally_harvester_escort', 'screen_intercept', 'escort_convoy', 'guard_ring', 'anchor'
    ),
    (
        'lt_formation_phalanx', 'Iron Phalanx',
        'Dense armored wall shielding rear-line snipers and healers.',
        'formation', 2, FALSE,
        0.55, 0.60, 0.95, 0.20, 0.95, 0.0, 62.0,
        'nearest_threat', 'hold_engage', 'home_defense', 'phalanx', 'vanguard'
    ),
    (
        'lt_formation_echelon', 'Flanking Echelon',
        'Diagonal staggered wings built for sweeping flanking passes.',
        'formation', 2, FALSE,
        0.75, 0.35, 0.75, 0.20, 1.05, 35.0, 82.0,
        'nearest_threat', 'flank_right', 'cargo_raid', 'echelon', 'flank_right'
    ),

    -- Targeting Layer (Rank 3: Commander)
    (
        'cdr_target_lowest_hp', 'Execution Focus-Fire',
        'Coordinates squad volleys onto the weakest enemy hull in range.',
        'targeting', 3, FALSE,
        0.70, 0.35, 0.70, 0.15, 1.05, 0.0, 72.0,
        'lowest_hp', 'hold_engage', 'balanced_skirmish', 'none', 'center'
    ),
    (
        'cdr_target_harvesters', 'Economic Strangle',
        'Prioritizes hostile harvesters to starve enemy resource flow.',
        'targeting', 3, FALSE,
        0.80, 0.25, 0.65, 0.20, 1.05, 0.0, 72.0,
        'harvesters', 'hold_engage', 'cargo_raid', 'none', 'vanguard'
    ),
    (
        'cdr_target_cargo', 'Corsair Cargo Interdiction',
        'Hunts cargo-laden ships and contested drops across the arena.',
        'targeting', 3, FALSE,
        0.80, 0.30, 0.65, 0.20, 1.05, 0.0, 72.0,
        'cargo_carriers', 'hold_engage', 'cargo_raid', 'none', 'vanguard'
    ),
    (
        'cdr_target_flagship', 'Decapitation Strike',
        'Locks onto enemy Command Ships and squad leads.',
        'targeting', 3, FALSE,
        0.75, 0.30, 0.75, 0.15, 1.10, 0.0, 72.0,
        'flagship', 'hold_engage', 'flagship_spearhead', 'none', 'center'
    ),
    (
        'cdr_target_enemy_base', 'Citadel Siege Calibration',
        'Directs ordnance onto hostile Command Bases while screening threats.',
        'targeting', 3, FALSE,
        0.75, 0.25, 0.75, 0.10, 1.10, 0.0, 72.0,
        'enemy_base', 'hold_engage', 'base_siege', 'none', 'center'
    ),
    (
        'cdr_target_healers', 'Suppress Field Support',
        'Eliminates hostile repair hulls before engaging frontline armor.',
        'targeting', 3, FALSE,
        0.70, 0.35, 0.70, 0.20, 1.05, 0.0, 72.0,
        'healers', 'hold_engage', 'balanced_skirmish', 'none', 'center'
    ),

    -- Tactical Layer (Rank 4: Captain)
    (
        'capt_tactical_pincer', 'Pincer Flank Maneuver',
        'Splits vector approaches around enemy arcs before closing.',
        'tactical', 4, FALSE,
        0.80, 0.35, 0.75, 0.20, 1.00, 65.0, 78.0,
        'nearest_threat', 'pincer_flank', 'balanced_skirmish', 'none', 'flank_left'
    ),
    (
        'capt_tactical_kite', 'Standoff Kite Doctrine',
        'Maintains maximum weapon envelope and peels back from brawlers.',
        'tactical', 4, FALSE,
        0.55, 0.70, 0.80, 0.30, 1.25, 25.0, 88.0,
        'highest_dps', 'kite_standoff', 'balanced_skirmish', 'none', 'rear'
    ),
    (
        'capt_tactical_brawl', 'Shock Brawl Dive',
        'Commits hard into point-blank engagement to shatter standoff lines.',
        'tactical', 4, FALSE,
        0.92, 0.15, 0.70, 0.10, 0.80, 15.0, 60.0,
        'lowest_hp', 'brawl_dive', 'flagship_spearhead', 'none', 'vanguard'
    ),
    (
        'capt_tactical_disengage', 'Hit-and-Fade Regroup',
        'Executes disciplined tactical withdrawals to regenerate shields.',
        'tactical', 4, FALSE,
        0.60, 0.75, 0.85, 0.40, 1.10, 45.0, 80.0,
        'cargo_carriers', 'disengage_regroup', 'cargo_raid', 'none', 'center'
    ),
    (
        'capt_tactical_screen', 'Intercept Screen',
        'Positions between hostile raiders and friendly harvesters/bases.',
        'tactical', 4, FALSE,
        0.60, 0.55, 0.90, 0.20, 1.00, 0.0, 72.0,
        'ally_harvester_escort', 'screen_intercept', 'escort_convoy', 'none', 'vanguard'
    ),

    -- Macro Layer (Rank 5: Admiral & Rank 6: Grand Admiral)
    (
        'adm_macro_spearhead', 'Flagship Spearhead',
        'Drives decisive center-lane pushes anchored around the Command Ship.',
        'macro', 5, FALSE,
        0.80, 0.35, 0.85, 0.15, 1.05, 0.0, 74.0,
        'flagship', 'brawl_dive', 'flagship_spearhead', 'none', 'anchor'
    ),
    (
        'adm_macro_economic', 'Armored Extraction Grid',
        'Optimizes convoy security and resource field dominance.',
        'macro', 5, FALSE,
        0.45, 0.65, 0.85, 0.25, 1.00, 0.0, 78.0,
        'ally_harvester_escort', 'screen_intercept', 'economic_harvest', 'none', 'rear'
    ),
    (
        'adm_macro_siege', 'Grand Citadel Siege',
        'Coordinates sustained pressure against the opposing Command Base.',
        'macro', 5, FALSE,
        0.85, 0.25, 0.85, 0.10, 1.10, 0.0, 72.0,
        'enemy_base', 'hold_engage', 'base_siege', 'none', 'anchor'
    ),
    (
        'adm_macro_cargo_raid', 'Corsair Commerce Raid',
        'Hunts enemy economy lanes to capture dropped cargo.',
        'macro', 5, FALSE,
        0.85, 0.35, 0.75, 0.25, 1.05, 45.0, 80.0,
        'cargo_carriers', 'pincer_flank', 'cargo_raid', 'none', 'vanguard'
    ),
    (
        'gadm_macro_sovereign', 'Sovereign Sector Control',
        'Grand Admiral supreme theater doctrine balancing economy, denial, and siege.',
        'macro', 6, FALSE,
        0.78, 0.50, 0.92, 0.20, 1.12, 30.0, 76.0,
        'focus_leader_target', 'pincer_flank', 'map_control', 'none', 'anchor'
    )
ON CONFLICT (slug) DO NOTHING;

-- 10c. Tier-Gated Combat Skills
INSERT INTO public.spa_catalog_skills (
    slug, display_name, description, min_rank_order,
    trigger_type, scope_type, effect_type,
    threshold_pct, radius, magnitude, duration_sec, cooldown_sec
) VALUES
    ('ens_afterburner_surge',   'Afterburner Surge',     'Temporary thrust spike when closing on a target.',             1, 'on_enemy_in_range',      'self',                'speed_boost',       0.00,   0.0, 0.30, 3.0, 14.0),
    ('ens_emergency_capacitor', 'Emergency Capacitor',   'Restores personal shield capacity when shields run low.',      1, 'on_low_shield',          'self',                'shield_burst',      0.25,   0.0, 0.30, 0.0, 22.0),
    ('ens_extraction_overdrive','Extraction Overdrive',  'Temporarily accelerates harvesting beam output.',              1, 'on_cooldown',            'self',                'harvest_overdrive', 0.00,   0.0, 0.35, 5.0, 18.0),
    ('lt_formation_ward',       'Formation Ward',        'Reduces incoming damage across the squad when engaged.',       2, 'on_squad_engaged',       'squad',               'damage_reduction',  0.00, 260.0, 0.18, 4.5, 20.0),
    ('lt_synchronized_volley',  'Synchronized Volley',   'Boosts squad weapon cadence in tight formation.',              2, 'on_enemy_in_range',      'squad',               'fire_rate_boost',   0.00, 280.0, 0.20, 4.0, 18.0),
    ('cdr_priority_mark',       'Priority Target Lock',  'Marks primary target to amplify focused squad damage.',        3, 'on_squad_engaged',       'single_target',       'focus_mark',        0.00, 520.0, 0.22, 5.0, 16.0),
    ('cdr_precision_salvo',     'Precision Salvo',       'Enhances squad weapon damage output during engagements.',      3, 'on_cooldown',            'squad',               'damage_boost',      0.00, 320.0, 0.20, 4.5, 20.0),
    ('capt_evasive_maneuver',   'Evasive Scatter',       'Grants burst speed and evasion when squad takes heavy fire.',  4, 'on_low_shield',          'squad',               'evasion_dodge',     0.35, 300.0, 0.28, 3.5, 22.0),
    ('capt_cryo_disruption',    'Cryo Disruption Pulse', 'Emits a local slowing pulse against nearby hostiles.',         4, 'on_enemy_in_range',      'radius_enemies',      'cryo_pulse',        0.00, 190.0, 0.35, 4.0, 24.0),
    ('capt_tactical_nanites',   'Tactical Nanite Wave',  'Triggers emergency hull repairs for damaged squadmates.',      4, 'on_ally_low_hp',         'squad',               'hull_repair',       0.45, 320.0, 0.18, 3.0, 25.0),
    ('adm_deploy_aux_wing',     'Launch Auxiliary Wing', 'Deploys persistent Admiral auxiliary escorts up to aux cap.',  5, 'on_cooldown',            'command_auxiliaries', 'deploy_auxiliary',  0.00, 160.0, 1.00, 0.0, 18.0),
    ('adm_command_rally',       'Command Rally Beacon',  'Projects a sustained shield regeneration aura around allies.', 5, 'on_squad_engaged',       'radius_allies',       'shield_regen_aura', 0.00, 340.0, 22.0, 6.0, 24.0),
    ('gadm_sovereign_decree',   'Sovereign Fleet Decree','Empowers battalion firepower across the sector.',              6, 'on_flagship_threatened', 'battalion',           'damage_boost',      0.65, 650.0, 0.25, 6.0, 30.0)
ON CONFLICT (slug) DO NOTHING;

-- 10d. Tier-Gated Passives & Perks (Class Affinities, Auras, Full Chain of Command, Fleet Perks)
INSERT INTO public.spa_catalog_perks (
    slug, display_name, description, min_rank_order,
    perk_category, requires_preferred_class, requires_full_chain,
    scope_type, stat_key, modifier_value
) VALUES
    -- Preferred-Class Affinities (active only when ship.unit_class == pilot.preferred_unit_class)
    ('aff_interceptor_agility', 'Interceptor Ace',        '+12% speed when piloting preferred chassis.',                    1, 'class_affinity',   TRUE,  FALSE, 'self',                'speed_mult',             0.12),
    ('aff_gunship_ordnance',    'Ordnance Specialist',    '+12% weapon damage when piloting preferred chassis.',            1, 'class_affinity',   TRUE,  FALSE, 'self',                'damage_mult',            0.12),
    ('aff_harvester_yield',     'Master Extractor',       '+15% harvest rate when piloting preferred harvester.',           1, 'class_affinity',   TRUE,  FALSE, 'self',                'harvest_rate_mult',      0.15),
    ('aff_bulwark_plating',     'Bulwark Commander',      '+15% max shields when piloting preferred chassis.',              1, 'class_affinity',   TRUE,  FALSE, 'self',                'shield_max_mult',        0.15),
    ('aff_sniper_optics',       'Long-Range Ballistics',  '+12% weapon range when piloting preferred chassis.',             1, 'class_affinity',   TRUE,  FALSE, 'self',                'range_mult',             0.12),
    ('aff_repair_nanites',      'Triage Engineer',        '+18% repair output when piloting preferred support hull.',       1, 'class_affinity',   TRUE,  FALSE, 'self',                'heal_rate_mult',         0.18),
    ('aff_command_aux_bay',     'Expanded Auxiliary Bay', '+1 Command Ship auxiliary cap when piloting preferred flagship.',5, 'class_affinity',   TRUE,  FALSE, 'command_auxiliaries', 'aux_cap_add',            1.00),

    -- Officer Squad Auras
    ('aura_lt_cohesion',        'Formation Discipline',   '+8% squad turn rate while Lieutenant is alive.',                 2, 'squad_aura',       FALSE, FALSE, 'squad',               'turn_rate_mult',         0.08),
    ('aura_cdr_fire_control',   'Fire Control Link',      '+8% squad weapon damage while Commander is alive.',              3, 'squad_aura',       FALSE, FALSE, 'squad',               'damage_mult',            0.08),
    ('aura_capt_flank_tempo',   'Tactical Tempo',         '+8% squad thrust speed while Captain is alive.',                 4, 'squad_aura',       FALSE, FALSE, 'squad',               'speed_mult',             0.08),
    ('aura_adm_command_grid',   'Admiral Command Grid',   '+10% squad max shields while Admiral is alive.',                 5, 'squad_aura',       FALSE, FALSE, 'squad',               'shield_max_mult',        0.10),

    -- Full Chain of Command Perks (active only when all 5 distinct tiers are alive in squad)
    ('coc_firepower_synergy',   'Chain of Command: Volley',  '+12% squad damage when full 5-rank chain is intact.',         5, 'chain_of_command', FALSE, TRUE,  'squad',               'damage_mult',            0.12),
    ('coc_aegis_synergy',       'Chain of Command: Bulwark', '-10% incoming damage when full 5-rank chain is intact.',      5, 'chain_of_command', FALSE, TRUE,  'squad',               'damage_taken_mult',     -0.10),
    ('coc_tempo_synergy',       'Chain of Command: Cadence', '+12% skill cooldown reduction when full 5-rank chain is intact.',5,'chain_of_command', FALSE, TRUE,  'squad',               'cooldown_reduction_pct', 0.12),

    -- Grand Admiral Fleet Perks (stored & tier-gated for Phase 6 activation)
    ('gadm_fleet_supremacy',    'Grand Armada Supremacy', '+10% fleet-wide max hull and shield discipline.',                6, 'fleet_perk',       FALSE, FALSE, 'fleet',               'shield_max_mult',        0.10)
ON CONFLICT (slug) DO NOTHING;

COMMIT;
