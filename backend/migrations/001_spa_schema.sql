-- ============================================================================
-- Space Pirate's Arena — Clean Pure Database Schema (16 Tables)
-- Free of legacy Casino, TDM, Sandbox, Basic Match, and Wallet tables.
-- ============================================================================

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: env_blueprints; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.env_blueprints (
    blueprint_id integer NOT NULL,
    name character varying(120) NOT NULL,
    object_type character varying(32) NOT NULL,
    components jsonb DEFAULT '[]'::jsonb NOT NULL,
    orbiting_children jsonb DEFAULT '[]'::jsonb NOT NULL,
    physics_profile jsonb DEFAULT '{}'::jsonb NOT NULL,
    motion_profile jsonb DEFAULT '{}'::jsonb NOT NULL,
    bounding_radius double precision DEFAULT 120.0 NOT NULL,
    is_enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT env_blueprints_bounding_radius_check CHECK ((bounding_radius > (0)::double precision)),
    CONSTRAINT env_blueprints_object_type_check CHECK (((object_type)::text = ANY (ARRAY[('major_world'::character varying)::text, ('mineral_planetoid'::character varying)::text, ('gas_giant'::character varying)::text, ('nebula_field'::character varying)::text, ('singularity_rift'::character varying)::text, ('moon'::character varying)::text, ('asteroid_belt'::character varying)::text, ('asteroid_cluster'::character varying)::text, ('comet'::character varying)::text])))
);


--
-- Name: env_blueprints_blueprint_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.env_blueprints_blueprint_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: env_blueprints_blueprint_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.env_blueprints_blueprint_id_seq OWNED BY public.env_blueprints.blueprint_id;


--
-- Name: lore_nations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lore_nations (
    nation_id integer NOT NULL,
    planet_id integer NOT NULL,
    nation_key text NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    accent_color text DEFAULT '#38bdf8'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: lore_nations_nation_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.lore_nations_nation_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: lore_nations_nation_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.lore_nations_nation_id_seq OWNED BY public.lore_nations.nation_id;


--
-- Name: lore_naval_ranks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lore_naval_ranks (
    rank_id integer NOT NULL,
    rank_order smallint NOT NULL,
    title text NOT NULL,
    abbreviation text NOT NULL,
    CONSTRAINT lore_naval_ranks_rank_order_check CHECK ((rank_order >= 1))
);


--
-- Name: lore_naval_ranks_rank_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.lore_naval_ranks_rank_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: lore_naval_ranks_rank_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.lore_naval_ranks_rank_id_seq OWNED BY public.lore_naval_ranks.rank_id;


--
-- Name: lore_navies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lore_navies (
    navy_id integer NOT NULL,
    nation_id integer NOT NULL,
    navy_key text NOT NULL,
    name text NOT NULL,
    doctrine_summary text DEFAULT ''::text NOT NULL,
    accent_color text DEFAULT '#38bdf8'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: lore_navies_navy_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.lore_navies_navy_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: lore_navies_navy_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.lore_navies_navy_id_seq OWNED BY public.lore_navies.navy_id;


--
-- Name: lore_planets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lore_planets (
    planet_id integer NOT NULL,
    planet_key text NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    accent_color text DEFAULT '#38bdf8'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: lore_planets_planet_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.lore_planets_planet_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: lore_planets_planet_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.lore_planets_planet_id_seq OWNED BY public.lore_planets.planet_id;


--
-- Name: map_env_placements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.map_env_placements (
    placement_id integer NOT NULL,
    map_id integer NOT NULL,
    blueprint_id integer NOT NULL,
    pos_x double precision DEFAULT 0 NOT NULL,
    pos_y double precision DEFAULT 0 NOT NULL,
    scale double precision DEFAULT 1.0 NOT NULL,
    angle double precision DEFAULT 0 NOT NULL,
    vel_x double precision DEFAULT 0 NOT NULL,
    vel_y double precision DEFAULT 0 NOT NULL,
    parent_placement_id integer,
    orbit_radius double precision DEFAULT 0 NOT NULL,
    orbit_speed double precision DEFAULT 0 NOT NULL,
    overrides jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT map_env_placements_orbit_radius_check CHECK ((orbit_radius >= (0)::double precision)),
    CONSTRAINT map_env_placements_scale_check CHECK ((scale > (0)::double precision))
);


--
-- Name: map_env_placements_placement_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.map_env_placements_placement_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: map_env_placements_placement_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.map_env_placements_placement_id_seq OWNED BY public.map_env_placements.placement_id;


--
-- Name: map_env_spawn_pool; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.map_env_spawn_pool (
    pool_id integer NOT NULL,
    map_id integer NOT NULL,
    blueprint_id integer NOT NULL,
    spawn_weight integer DEFAULT 10 NOT NULL,
    max_concurrent smallint DEFAULT 2 NOT NULL,
    scale_override double precision,
    speed_min double precision,
    speed_max double precision,
    min_wraps smallint,
    max_wraps smallint,
    is_enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT map_env_spawn_pool_max_concurrent_check CHECK ((max_concurrent > 0)),
    CONSTRAINT map_env_spawn_pool_max_wraps_check CHECK (((max_wraps IS NULL) OR (max_wraps >= 0))),
    CONSTRAINT map_env_spawn_pool_min_wraps_check CHECK (((min_wraps IS NULL) OR (min_wraps >= 0))),
    CONSTRAINT map_env_spawn_pool_scale_override_check CHECK (((scale_override IS NULL) OR (scale_override > (0)::double precision))),
    CONSTRAINT map_env_spawn_pool_spawn_weight_check CHECK ((spawn_weight > 0)),
    CONSTRAINT map_env_spawn_pool_speed_max_check CHECK (((speed_max IS NULL) OR (speed_max >= (0)::double precision))),
    CONSTRAINT map_env_spawn_pool_speed_min_check CHECK (((speed_min IS NULL) OR (speed_min >= (0)::double precision)))
);


--
-- Name: map_env_spawn_pool_pool_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.map_env_spawn_pool_pool_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: map_env_spawn_pool_pool_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.map_env_spawn_pool_pool_id_seq OWNED BY public.map_env_spawn_pool.pool_id;


--
-- Name: maps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.maps (
    map_id integer NOT NULL,
    map_key character varying(64) NOT NULL,
    map_name character varying(128) NOT NULL,
    description text,
    width numeric DEFAULT 2800 NOT NULL,
    height numeric DEFAULT 1400 NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    map_type text DEFAULT 'arena'::text NOT NULL,
    max_floating_objects smallint DEFAULT 6 NOT NULL,
    float_spawn_interval_sec double precision DEFAULT 4.0 NOT NULL,
    CONSTRAINT maps_float_spawn_interval_sec_check CHECK ((float_spawn_interval_sec >= (0.5)::double precision)),
    CONSTRAINT maps_map_type_check CHECK ((map_type = ANY (ARRAY['arena'::text, 'theatre'::text]))),
    CONSTRAINT maps_max_floating_objects_check CHECK ((max_floating_objects >= 0))
);


--
-- Name: maps_map_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.maps_map_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: maps_map_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.maps_map_id_seq OWNED BY public.maps.map_id;


--
-- Name: players; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.players (
    id integer NOT NULL,
    username character varying(50) NOT NULL,
    password_hash character varying(255) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    role character varying(32) DEFAULT 'player'::character varying NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    last_login_at timestamp with time zone,
    CONSTRAINT players_role_check CHECK (((role)::text = ANY (ARRAY[('player'::character varying)::text, ('house_admin'::character varying)::text])))
);


--
-- Name: players_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.players_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: players_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.players_id_seq OWNED BY public.players.id;


--
-- Name: spa_ai_commanders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spa_ai_commanders (
    commander_id integer NOT NULL,
    navy_id integer NOT NULL,
    rank_id integer NOT NULL,
    name text NOT NULL,
    callsign text DEFAULT ''::text NOT NULL,
    bio text DEFAULT ''::text NOT NULL,
    individual_units jsonb DEFAULT '[]'::jsonb NOT NULL,
    squads jsonb DEFAULT '[]'::jsonb NOT NULL,
    deploy_profile jsonb DEFAULT '{"deployTempo": "adaptive", "maxHarvesters": 3, "minHarvesters": 1, "squadRotation": "situational", "openingDoctrine": "balanced", "cargoStealPriority": true, "decisionIntervalSec": 2.0, "leaderSuppressionPct": 70, "baseDefenseTriggerPct": 70, "emergencyReserveDollars": 150}'::jsonb NOT NULL,
    is_enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: spa_ai_commanders_commander_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.spa_ai_commanders_commander_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: spa_ai_commanders_commander_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.spa_ai_commanders_commander_id_seq OWNED BY public.spa_ai_commanders.commander_id;


--
-- Name: spa_ai_presets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spa_ai_presets (
    preset_key character varying(64) NOT NULL,
    display_name character varying(80) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    is_starter_default boolean DEFAULT false NOT NULL,
    individual_units jsonb DEFAULT '[]'::jsonb NOT NULL,
    squads jsonb DEFAULT '[]'::jsonb NOT NULL,
    battalions jsonb DEFAULT '[]'::jsonb NOT NULL,
    is_enabled boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: spa_player_loadouts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spa_player_loadouts (
    loadout_id integer NOT NULL,
    player_id integer NOT NULL,
    slot_index smallint NOT NULL,
    name character varying(80) DEFAULT 'Arena Fleet'::character varying NOT NULL,
    individual_units jsonb DEFAULT '[]'::jsonb NOT NULL,
    squads jsonb DEFAULT '[]'::jsonb NOT NULL,
    battalions jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT spa_player_loadouts_slot_index_check CHECK (((slot_index >= 1) AND (slot_index <= 5)))
);


--
-- Name: spa_player_loadouts_loadout_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.spa_player_loadouts_loadout_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: spa_player_loadouts_loadout_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.spa_player_loadouts_loadout_id_seq OWNED BY public.spa_player_loadouts.loadout_id;


--
-- Name: spa_resources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spa_resources (
    resource_key character varying(32) NOT NULL,
    enum_code smallint NOT NULL,
    display_name character varying(64) NOT NULL,
    tier character varying(16) NOT NULL,
    harvester_unit_class character varying(64) NOT NULL,
    yield_per_sec integer DEFAULT 25 NOT NULL,
    max_cargo_value integer DEFAULT 180 NOT NULL,
    spawn_weight integer DEFAULT 10 NOT NULL,
    color_hex character varying(16) NOT NULL,
    tier_rank smallint DEFAULT 1 NOT NULL,
    dollar_value_per_unit integer DEFAULT 10 NOT NULL,
    allowed_object_types text[] DEFAULT ARRAY['asteroid_cluster'::text] NOT NULL,
    CONSTRAINT spa_resources_dollar_value_per_unit_check CHECK ((dollar_value_per_unit >= 1)),
    CONSTRAINT spa_resources_max_cargo_value_check CHECK ((max_cargo_value > 0)),
    CONSTRAINT spa_resources_spawn_weight_check CHECK ((spawn_weight > 0)),
    CONSTRAINT spa_resources_tier_check CHECK (((tier)::text = ANY ((ARRAY['common'::character varying, 'mid'::character varying, 'rare'::character varying])::text[]))),
    CONSTRAINT spa_resources_tier_rank_check CHECK (((tier_rank >= 1) AND (tier_rank <= 5))),
    CONSTRAINT spa_resources_yield_per_sec_check CHECK ((yield_per_sec > 0))
);


--
-- Name: spa_rulesets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spa_rulesets (
    ruleset_id integer NOT NULL,
    name character varying(100) NOT NULL,
    arena_width double precision DEFAULT 2800.0 NOT NULL,
    arena_height double precision DEFAULT 1400.0 NOT NULL,
    target_cluster_count integer DEFAULT 6 NOT NULL,
    starting_resource integer DEFAULT 1000 NOT NULL,
    max_resource_meter integer DEFAULT 5000 NOT NULL,
    max_active_units_per_seat integer DEFAULT 40 NOT NULL,
    cargo_drop_ttl_sec double precision DEFAULT 45.0 NOT NULL,
    base_offload_radius double precision DEFAULT 135.0 NOT NULL,
    squad_cost_multiplier double precision DEFAULT 1.0 NOT NULL,
    battalion_cost_multiplier double precision DEFAULT 1.0 NOT NULL,
    deploy_cooldown_ticks integer DEFAULT 15 NOT NULL,
    countdown_sec integer DEFAULT 3 NOT NULL,
    base_shield_regen_per_sec double precision DEFAULT 65.0 NOT NULL,
    base_regen_delay_sec double precision DEFAULT 6.0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    enable_capital_victory boolean DEFAULT true NOT NULL,
    enable_base_destruction_victory boolean DEFAULT true NOT NULL,
    enable_bankruptcy_elimination boolean DEFAULT true NOT NULL,
    match_time_limit_sec integer DEFAULT 0 NOT NULL,
    tiebreaker_mode text DEFAULT 'highest_capital'::text NOT NULL,
    passive_capital_per_sec integer DEFAULT 0 NOT NULL,
    cargo_drop_pct double precision DEFAULT 1.0 NOT NULL,
    full_cargo_offload_bonus_pct double precision DEFAULT 0.0 NOT NULL,
    min_players_to_start smallint DEFAULT 2 NOT NULL,
    base_safe_zone_radius double precision DEFAULT 135.0 NOT NULL,
    base_point_defense_enabled boolean DEFAULT true NOT NULL,
    allow_instant_rematch boolean DEFAULT true NOT NULL,
    rematch_countdown_sec integer DEFAULT 3 NOT NULL,
    rematch_map_mode text DEFAULT 'same'::text NOT NULL,
    reload_config_on_rematch boolean DEFAULT true NOT NULL,
    default_arena_map_id integer,
    tuning jsonb DEFAULT '{"cargoSeekRange": 950.0, "cryoDamageMult": 1.5, "repairSupplyMax": 600.0, "cornerBaseMargin": 175.0, "openingWindowSec": 45, "squadLeashRadius": 210.0, "cargoPickupRadius": 52.0, "cryoMinSpeedFloor": 0.25, "cryoBaseDamageMult": 0.35, "corsairIntervalMult": 0.72, "recruitIntervalMult": 1.35, "baseRallyRegenPerSec": 27.0, "capitalClinchHoldPct": 0.85, "rallyAuraRegenPerSec": 15.0, "tacticianIntervalMult": 1.0, "nonSpecialtyHarvestMult": 0.65, "harvesterRetreatShieldPct": 0.25}'::jsonb NOT NULL,
    CONSTRAINT spa_rulesets_arena_height_check CHECK ((arena_height >= (800)::double precision)),
    CONSTRAINT spa_rulesets_arena_width_check CHECK ((arena_width >= (1200)::double precision)),
    CONSTRAINT spa_rulesets_base_offload_radius_check CHECK ((base_offload_radius > (0)::double precision)),
    CONSTRAINT spa_rulesets_base_regen_delay_sec_check CHECK ((base_regen_delay_sec >= (0)::double precision)),
    CONSTRAINT spa_rulesets_base_safe_zone_radius_check CHECK ((base_safe_zone_radius >= (0.0)::double precision)),
    CONSTRAINT spa_rulesets_base_shield_regen_per_sec_check CHECK ((base_shield_regen_per_sec >= (0)::double precision)),
    CONSTRAINT spa_rulesets_battalion_cost_multiplier_check CHECK ((battalion_cost_multiplier > (0)::double precision)),
    CONSTRAINT spa_rulesets_cargo_drop_pct_check CHECK (((cargo_drop_pct >= (0.0)::double precision) AND (cargo_drop_pct <= (1.0)::double precision))),
    CONSTRAINT spa_rulesets_cargo_drop_ttl_sec_check CHECK ((cargo_drop_ttl_sec > (0)::double precision)),
    CONSTRAINT spa_rulesets_check CHECK ((max_resource_meter >= starting_resource)),
    CONSTRAINT spa_rulesets_countdown_sec_check CHECK ((countdown_sec >= 0)),
    CONSTRAINT spa_rulesets_deploy_cooldown_ticks_check CHECK ((deploy_cooldown_ticks >= 0)),
    CONSTRAINT spa_rulesets_full_cargo_offload_bonus_pct_check CHECK (((full_cargo_offload_bonus_pct >= (0.0)::double precision) AND (full_cargo_offload_bonus_pct <= (2.0)::double precision))),
    CONSTRAINT spa_rulesets_match_time_limit_sec_check CHECK ((match_time_limit_sec >= 0)),
    CONSTRAINT spa_rulesets_max_active_units_per_seat_check CHECK ((max_active_units_per_seat >= 1)),
    CONSTRAINT spa_rulesets_min_players_to_start_check CHECK (((min_players_to_start >= 1) AND (min_players_to_start <= 4))),
    CONSTRAINT spa_rulesets_passive_capital_per_sec_check CHECK ((passive_capital_per_sec >= 0)),
    CONSTRAINT spa_rulesets_rematch_countdown_sec_check CHECK ((rematch_countdown_sec >= 0)),
    CONSTRAINT spa_rulesets_rematch_map_mode_check CHECK ((rematch_map_mode = ANY (ARRAY['same'::text, 'random_arena'::text, 'rotate_arena'::text]))),
    CONSTRAINT spa_rulesets_squad_cost_multiplier_check CHECK ((squad_cost_multiplier > (0)::double precision)),
    CONSTRAINT spa_rulesets_starting_resource_check CHECK ((starting_resource > 0)),
    CONSTRAINT spa_rulesets_target_cluster_count_check CHECK ((target_cluster_count >= 1)),
    CONSTRAINT spa_rulesets_tiebreaker_mode_check CHECK ((tiebreaker_mode = ANY (ARRAY['highest_capital'::text, 'highest_base_hp'::text, 'sudden_death'::text])))
);


--
-- Name: spa_rulesets_ruleset_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.spa_rulesets_ruleset_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: spa_rulesets_ruleset_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.spa_rulesets_ruleset_id_seq OWNED BY public.spa_rulesets.ruleset_id;


--
-- Name: spa_unit_configs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spa_unit_configs (
    unit_class character varying(64) NOT NULL,
    display_name character varying(80) NOT NULL,
    role_tag character varying(48) DEFAULT 'Combat'::character varying NOT NULL,
    weight_class smallint NOT NULL,
    resource_cost integer DEFAULT 50 NOT NULL,
    is_base boolean DEFAULT false NOT NULL,
    unified_vitals boolean DEFAULT false NOT NULL,
    is_harvester boolean DEFAULT false NOT NULL,
    is_command_ship boolean DEFAULT false NOT NULL,
    cargo_capacity integer DEFAULT 0 NOT NULL,
    harvest_rate_per_sec integer DEFAULT 0 NOT NULL,
    ai_behavior character varying(64) DEFAULT 'skirmish_seek'::character varying NOT NULL,
    proj_type character varying(32) DEFAULT 'laser'::character varying NOT NULL,
    can_fire boolean DEFAULT true NOT NULL,
    shield_base double precision DEFAULT 100.0 NOT NULL,
    hull_base double precision DEFAULT 100.0 NOT NULL,
    speed double precision DEFAULT 2.0 NOT NULL,
    turn_rate double precision DEFAULT 0.1 NOT NULL,
    damage_per_shot double precision DEFAULT 20.0 NOT NULL,
    max_cooldown integer DEFAULT 15 NOT NULL,
    projectile_speed double precision DEFAULT 18.0 NOT NULL,
    projectile_range double precision DEFAULT 420.0 NOT NULL,
    optimal_range double precision DEFAULT 280.0 NOT NULL,
    max_ammo integer DEFAULT '-1'::integer NOT NULL,
    cryo_radius double precision DEFAULT 0 NOT NULL,
    cryo_duration_seconds double precision DEFAULT 0 NOT NULL,
    cryo_slow_factor double precision DEFAULT 0 NOT NULL,
    rally_aura_radius double precision DEFAULT 0 NOT NULL,
    is_enabled boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT spa_unit_configs_cargo_capacity_check CHECK ((cargo_capacity >= 0)),
    CONSTRAINT spa_unit_configs_damage_per_shot_check CHECK ((damage_per_shot >= (0)::double precision)),
    CONSTRAINT spa_unit_configs_harvest_rate_per_sec_check CHECK ((harvest_rate_per_sec >= 0)),
    CONSTRAINT spa_unit_configs_hull_base_check CHECK ((hull_base > (0)::double precision)),
    CONSTRAINT spa_unit_configs_max_cooldown_check CHECK ((max_cooldown >= 1)),
    CONSTRAINT spa_unit_configs_optimal_range_check CHECK ((optimal_range >= (0)::double precision)),
    CONSTRAINT spa_unit_configs_projectile_range_check CHECK ((projectile_range >= (0)::double precision)),
    CONSTRAINT spa_unit_configs_projectile_speed_check CHECK ((projectile_speed >= (0)::double precision)),
    CONSTRAINT spa_unit_configs_resource_cost_check CHECK ((resource_cost >= 0)),
    CONSTRAINT spa_unit_configs_shield_base_check CHECK ((shield_base >= (0)::double precision)),
    CONSTRAINT spa_unit_configs_speed_check CHECK ((speed >= (0)::double precision)),
    CONSTRAINT spa_unit_configs_turn_rate_check CHECK ((turn_rate >= (0)::double precision)),
    CONSTRAINT spa_unit_configs_weight_class_check CHECK (((weight_class >= 1) AND (weight_class <= 10)))
);


--
-- Name: unit_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.unit_templates (
    unit_class character varying(50) NOT NULL,
    speed numeric(10,2),
    max_cooldown integer DEFAULT 0,
    shield_base numeric(10,2),
    hull_base numeric(10,2),
    ai_default_state character varying(20),
    aggro_range numeric(10,2),
    weight_class integer DEFAULT 1,
    vision_range integer DEFAULT 600,
    dps double precision DEFAULT 50.0,
    strafing_speed numeric(10,2) DEFAULT 1.0,
    turn_rate numeric(10,2) DEFAULT 0.05,
    shield_regen_rate numeric(10,2) DEFAULT 0.0,
    armor_mitigation numeric(10,2) DEFAULT 0.0,
    projectile_range numeric(10,2) DEFAULT 600.0,
    projectile_speed numeric(10,2) DEFAULT 18.0,
    ammo_capacity integer DEFAULT '-1'::integer,
    angular_velocity numeric(10,2) DEFAULT 30.0,
    lateral_thrust_power numeric(10,2) DEFAULT 1.0,
    reverse_thrust_power numeric(10,2) DEFAULT 1.0,
    drift_coefficient numeric(10,2) DEFAULT 0.0,
    acceleration_curve numeric(10,2) DEFAULT 1.0,
    quadrant_shielding_enabled boolean DEFAULT false,
    shield_recharge_delay_ticks integer DEFAULT 300,
    armor_hardness_rating numeric(10,2) DEFAULT 0.0,
    ablative_plating_durability numeric(10,2) DEFAULT 0.0,
    subsystem_vulnerability_mask jsonb DEFAULT '{}'::jsonb,
    turret_traverse_speed numeric(10,2) DEFAULT 15.0,
    weapon_dispersion_bloom numeric(10,2) DEFAULT 0.0,
    projectile_tracking_capability numeric(10,2) DEFAULT 0.0,
    optimal_range numeric(10,2) DEFAULT 400.0,
    max_range numeric(10,2) DEFAULT 600.0,
    shield_penetration_factor numeric(10,2) DEFAULT 0.0,
    max_thermal_capacity numeric(10,2) DEFAULT 100.0,
    thermal_dissipation_rate numeric(10,2) DEFAULT 10.0,
    power_grid_allocation_weight numeric(10,2) DEFAULT 1.0,
    sustained_fire_limit_seconds numeric(10,2) DEFAULT 0.0,
    barrel_cooling_duration_seconds numeric(10,2) DEFAULT 0.0,
    radar_cross_section numeric(10,2) DEFAULT 1.0,
    sensor_resolution_tier integer DEFAULT 1,
    jamming_susceptibility numeric(10,2) DEFAULT 0.0,
    target_lock_time numeric(10,2) DEFAULT 0.0,
    retreat_morale_threshold numeric(10,2) DEFAULT 0.0,
    aggro_threat_weight numeric(10,2) DEFAULT 1.0,
    squad_cohesion_leash_range numeric(10,2) DEFAULT 500.0,
    requires_anchor_drone boolean DEFAULT false,
    is_stationary_after_deployment boolean DEFAULT false,
    salvageable_upon_destruction boolean DEFAULT true,
    engagement_range_cap numeric(10,2) DEFAULT 600.0,
    directional_shield_arc numeric(10,2) DEFAULT 0.0,
    asymmetric_vulnerability_enabled boolean DEFAULT false,
    quadrant_shield_pools_enabled boolean DEFAULT false,
    rear_hull_boost_scaling_enabled boolean DEFAULT false,
    front_quadrant_weapon_interlock boolean DEFAULT false,
    aft_quadrant_propulsion_penalty boolean DEFAULT false,
    port_docking_bay_status boolean DEFAULT true,
    starboard_deployment_bay_status boolean DEFAULT true,
    sustained_fire_duration_limit numeric(10,2) DEFAULT 0.0,
    barrel_cooling_duration numeric(10,2) DEFAULT 0.0,
    burst_salvo_cooldown numeric(10,2) DEFAULT 0.0,
    beam_raycast_duration numeric(10,2) DEFAULT 0.0,
    radar_immunity_active boolean DEFAULT false,
    shield_gated_stealth_threshold numeric(10,2) DEFAULT 0.0,
    decloak_on_action_flag boolean DEFAULT true,
    stealth_recovery_delay_seconds numeric(10,2) DEFAULT 5.0,
    resource_harvesting_type integer DEFAULT 0,
    requires_recon_telemetry boolean DEFAULT false,
    repair_resource_requirement_mask jsonb DEFAULT '{}'::jsonb,
    initial_ordnance_capacity integer DEFAULT '-1'::integer,
    cryo_gas_radius numeric(10,2) DEFAULT 0.0,
    cryo_effect_duration numeric(10,2) DEFAULT 0.0,
    graviton_vortex_duration numeric(10,2) DEFAULT 0.0,
    requires_recon_anchor boolean DEFAULT false,
    is_stationary_landmark_bound boolean DEFAULT false,
    warp_canister_capacity integer DEFAULT 0,
    emergency_warp_evacuation_target boolean DEFAULT false,
    quadrant_hull_pools_enabled boolean DEFAULT false,
    sensor_range double precision DEFAULT 500.0 NOT NULL,
    braking_thrust_power double precision DEFAULT 2.0 NOT NULL,
    inertial_damping double precision DEFAULT 1.0 NOT NULL,
    weapon_payload_type character varying(48) DEFAULT 'kinetic_laser'::character varying NOT NULL,
    payload_config jsonb DEFAULT '{}'::jsonb NOT NULL,
    wreckage_profile jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT unit_templates_weapon_payload_type_check CHECK (((weapon_payload_type)::text = ANY ((ARRAY['none'::character varying, 'kinetic_laser'::character varying, 'kinetic_rotary'::character varying, 'ion_pulse'::character varying, 'railgun_slug'::character varying, 'torpedo_explosive'::character varying, 'cryo_flak_shell'::character varying, 'graviton_mine'::character varying, 'heavy_artillery'::character varying, 'beam_raycast'::character varying, 'sabotage_pulse'::character varying, 'repair_nanite_beam'::character varying, 'umbrella_shield_emitter'::character varying, 'extraction_beam'::character varying, 'resupply_tether'::character varying])::text[])))
);


--
-- Name: env_blueprints blueprint_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.env_blueprints ALTER COLUMN blueprint_id SET DEFAULT nextval('public.env_blueprints_blueprint_id_seq'::regclass);


--
-- Name: lore_nations nation_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_nations ALTER COLUMN nation_id SET DEFAULT nextval('public.lore_nations_nation_id_seq'::regclass);


--
-- Name: lore_naval_ranks rank_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_naval_ranks ALTER COLUMN rank_id SET DEFAULT nextval('public.lore_naval_ranks_rank_id_seq'::regclass);


--
-- Name: lore_navies navy_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_navies ALTER COLUMN navy_id SET DEFAULT nextval('public.lore_navies_navy_id_seq'::regclass);


--
-- Name: lore_planets planet_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_planets ALTER COLUMN planet_id SET DEFAULT nextval('public.lore_planets_planet_id_seq'::regclass);


--
-- Name: map_env_placements placement_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_env_placements ALTER COLUMN placement_id SET DEFAULT nextval('public.map_env_placements_placement_id_seq'::regclass);


--
-- Name: map_env_spawn_pool pool_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_env_spawn_pool ALTER COLUMN pool_id SET DEFAULT nextval('public.map_env_spawn_pool_pool_id_seq'::regclass);


--
-- Name: maps map_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maps ALTER COLUMN map_id SET DEFAULT nextval('public.maps_map_id_seq'::regclass);


--
-- Name: players id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.players ALTER COLUMN id SET DEFAULT nextval('public.players_id_seq'::regclass);


--
-- Name: spa_ai_commanders commander_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_ai_commanders ALTER COLUMN commander_id SET DEFAULT nextval('public.spa_ai_commanders_commander_id_seq'::regclass);


--
-- Name: spa_player_loadouts loadout_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_player_loadouts ALTER COLUMN loadout_id SET DEFAULT nextval('public.spa_player_loadouts_loadout_id_seq'::regclass);


--
-- Name: spa_rulesets ruleset_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_rulesets ALTER COLUMN ruleset_id SET DEFAULT nextval('public.spa_rulesets_ruleset_id_seq'::regclass);


--
-- Name: env_blueprints env_blueprints_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.env_blueprints
    ADD CONSTRAINT env_blueprints_name_key UNIQUE (name);


--
-- Name: env_blueprints env_blueprints_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.env_blueprints
    ADD CONSTRAINT env_blueprints_pkey PRIMARY KEY (blueprint_id);


--
-- Name: lore_nations lore_nations_nation_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_nations
    ADD CONSTRAINT lore_nations_nation_key_key UNIQUE (nation_key);


--
-- Name: lore_nations lore_nations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_nations
    ADD CONSTRAINT lore_nations_pkey PRIMARY KEY (nation_id);


--
-- Name: lore_naval_ranks lore_naval_ranks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_naval_ranks
    ADD CONSTRAINT lore_naval_ranks_pkey PRIMARY KEY (rank_id);


--
-- Name: lore_naval_ranks lore_naval_ranks_rank_order_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_naval_ranks
    ADD CONSTRAINT lore_naval_ranks_rank_order_key UNIQUE (rank_order);


--
-- Name: lore_navies lore_navies_navy_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_navies
    ADD CONSTRAINT lore_navies_navy_key_key UNIQUE (navy_key);


--
-- Name: lore_navies lore_navies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_navies
    ADD CONSTRAINT lore_navies_pkey PRIMARY KEY (navy_id);


--
-- Name: lore_planets lore_planets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_planets
    ADD CONSTRAINT lore_planets_pkey PRIMARY KEY (planet_id);


--
-- Name: lore_planets lore_planets_planet_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_planets
    ADD CONSTRAINT lore_planets_planet_key_key UNIQUE (planet_key);


--
-- Name: map_env_placements map_env_placements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_env_placements
    ADD CONSTRAINT map_env_placements_pkey PRIMARY KEY (placement_id);


--
-- Name: map_env_spawn_pool map_env_spawn_pool_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_env_spawn_pool
    ADD CONSTRAINT map_env_spawn_pool_pkey PRIMARY KEY (pool_id);


--
-- Name: maps maps_map_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maps
    ADD CONSTRAINT maps_map_key_key UNIQUE (map_key);


--
-- Name: maps maps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maps
    ADD CONSTRAINT maps_pkey PRIMARY KEY (map_id);


--
-- Name: players players_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.players
    ADD CONSTRAINT players_pkey PRIMARY KEY (id);


--
-- Name: players players_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.players
    ADD CONSTRAINT players_username_key UNIQUE (username);


--
-- Name: spa_ai_commanders spa_ai_commanders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_ai_commanders
    ADD CONSTRAINT spa_ai_commanders_pkey PRIMARY KEY (commander_id);


--
-- Name: spa_ai_presets spa_ai_presets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_ai_presets
    ADD CONSTRAINT spa_ai_presets_pkey PRIMARY KEY (preset_key);


--
-- Name: spa_player_loadouts spa_player_loadouts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_player_loadouts
    ADD CONSTRAINT spa_player_loadouts_pkey PRIMARY KEY (loadout_id);


--
-- Name: spa_player_loadouts spa_player_loadouts_player_id_slot_index_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_player_loadouts
    ADD CONSTRAINT spa_player_loadouts_player_id_slot_index_key UNIQUE (player_id, slot_index);


--
-- Name: spa_resources spa_resources_enum_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_resources
    ADD CONSTRAINT spa_resources_enum_code_key UNIQUE (enum_code);


--
-- Name: spa_resources spa_resources_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_resources
    ADD CONSTRAINT spa_resources_pkey PRIMARY KEY (resource_key);


--
-- Name: spa_rulesets spa_rulesets_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_rulesets
    ADD CONSTRAINT spa_rulesets_name_key UNIQUE (name);


--
-- Name: spa_rulesets spa_rulesets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_rulesets
    ADD CONSTRAINT spa_rulesets_pkey PRIMARY KEY (ruleset_id);


--
-- Name: spa_unit_configs spa_unit_configs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_unit_configs
    ADD CONSTRAINT spa_unit_configs_pkey PRIMARY KEY (unit_class);


--
-- Name: unit_templates unit_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unit_templates
    ADD CONSTRAINT unit_templates_pkey PRIMARY KEY (unit_class);


--
-- Name: idx_env_blueprints_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_env_blueprints_type ON public.env_blueprints USING btree (object_type, is_enabled);


--
-- Name: idx_lore_nations_planet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lore_nations_planet ON public.lore_nations USING btree (planet_id);


--
-- Name: idx_lore_navies_nation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lore_navies_nation ON public.lore_navies USING btree (nation_id);


--
-- Name: idx_map_env_placements_map; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_map_env_placements_map ON public.map_env_placements USING btree (map_id);


--
-- Name: idx_map_env_spawn_pool_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_map_env_spawn_pool_lookup ON public.map_env_spawn_pool USING btree (map_id, is_enabled);


--
-- Name: idx_maps_map_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_maps_map_type ON public.maps USING btree (map_type);


--
-- Name: idx_players_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_players_username ON public.players USING btree (username);


--
-- Name: idx_spa_ai_commanders_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_spa_ai_commanders_lookup ON public.spa_ai_commanders USING btree (navy_id, is_enabled);


--
-- Name: idx_spa_player_loadouts_player; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_spa_player_loadouts_player ON public.spa_player_loadouts USING btree (player_id, slot_index);


--
-- Name: lore_nations lore_nations_planet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_nations
    ADD CONSTRAINT lore_nations_planet_id_fkey FOREIGN KEY (planet_id) REFERENCES public.lore_planets(planet_id) ON DELETE RESTRICT;


--
-- Name: lore_navies lore_navies_nation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lore_navies
    ADD CONSTRAINT lore_navies_nation_id_fkey FOREIGN KEY (nation_id) REFERENCES public.lore_nations(nation_id) ON DELETE RESTRICT;


--
-- Name: map_env_placements map_env_placements_blueprint_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_env_placements
    ADD CONSTRAINT map_env_placements_blueprint_id_fkey FOREIGN KEY (blueprint_id) REFERENCES public.env_blueprints(blueprint_id) ON DELETE RESTRICT;


--
-- Name: map_env_placements map_env_placements_map_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_env_placements
    ADD CONSTRAINT map_env_placements_map_id_fkey FOREIGN KEY (map_id) REFERENCES public.maps(map_id) ON DELETE CASCADE;


--
-- Name: map_env_placements map_env_placements_parent_placement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_env_placements
    ADD CONSTRAINT map_env_placements_parent_placement_id_fkey FOREIGN KEY (parent_placement_id) REFERENCES public.map_env_placements(placement_id) ON DELETE SET NULL;


--
-- Name: map_env_spawn_pool map_env_spawn_pool_blueprint_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_env_spawn_pool
    ADD CONSTRAINT map_env_spawn_pool_blueprint_id_fkey FOREIGN KEY (blueprint_id) REFERENCES public.env_blueprints(blueprint_id) ON DELETE CASCADE;


--
-- Name: map_env_spawn_pool map_env_spawn_pool_map_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_env_spawn_pool
    ADD CONSTRAINT map_env_spawn_pool_map_id_fkey FOREIGN KEY (map_id) REFERENCES public.maps(map_id) ON DELETE CASCADE;


--
-- Name: spa_ai_commanders spa_ai_commanders_navy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_ai_commanders
    ADD CONSTRAINT spa_ai_commanders_navy_id_fkey FOREIGN KEY (navy_id) REFERENCES public.lore_navies(navy_id) ON DELETE RESTRICT;


--
-- Name: spa_ai_commanders spa_ai_commanders_rank_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_ai_commanders
    ADD CONSTRAINT spa_ai_commanders_rank_id_fkey FOREIGN KEY (rank_id) REFERENCES public.lore_naval_ranks(rank_id) ON DELETE RESTRICT;


--
-- Name: spa_player_loadouts spa_player_loadouts_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_player_loadouts
    ADD CONSTRAINT spa_player_loadouts_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: spa_rulesets spa_rulesets_default_arena_map_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spa_rulesets
    ADD CONSTRAINT spa_rulesets_default_arena_map_id_fkey FOREIGN KEY (default_arena_map_id) REFERENCES public.maps(map_id) ON DELETE SET NULL;


--
-- PostgreSQL database dump complete
--


