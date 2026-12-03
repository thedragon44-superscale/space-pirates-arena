-- ============================================================================
-- Migration 011: Skirmish Modes (Base Defense / Flagship Battle) &
--                10 Pre-Built Purely Aesthetic Command Base Map Objects
-- Idempotent & non-destructive:
--   - Extends env_blueprints.object_type CHECK constraint with 'command_base'
--   - Adds env_blueprints.visual_preset (locked preset key for command_base)
--   - Seeds 10 pre-built, purely aesthetic Command Base blueprints with
--     uniform bounding_radius = 60.0 (identical gameplay geometry)
--   - Adds map_seat_anchors.base_visual_preset & blueprint_id
--   - Seeds data-driven 'flagship' unit in spa_unit_configs
-- ============================================================================

BEGIN;

-- 1. Allow 'command_base' object_type and add visual_preset column on env_blueprints
ALTER TABLE public.env_blueprints
    DROP CONSTRAINT IF EXISTS env_blueprints_object_type_check;

ALTER TABLE public.env_blueprints
    ADD CONSTRAINT env_blueprints_object_type_check CHECK (
        (object_type)::text = ANY (
            ARRAY[
                'major_world'::text,
                'mineral_planetoid'::text,
                'gas_giant'::text,
                'nebula_field'::text,
                'singularity_rift'::text,
                'moon'::text,
                'asteroid_belt'::text,
                'asteroid_cluster'::text,
                'comet'::text,
                'command_base'::text
            ]
        )
    );

ALTER TABLE public.env_blueprints
    ADD COLUMN IF NOT EXISTS visual_preset VARCHAR(48) NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_env_blueprints_command_base_preset
    ON public.env_blueprints (visual_preset)
    WHERE object_type = 'command_base' AND visual_preset <> '';

-- 2. Seed the 10 locked, purely aesthetic Command Base presets (uniform radius = 60.0)
INSERT INTO public.env_blueprints (
    name, object_type, visual_preset, components, orbiting_children,
    physics_profile, motion_profile, bounding_radius, is_enabled
)
SELECT
    v.name,
    'command_base',
    v.visual_preset,
    '[]'::jsonb,
    '[]'::jsonb,
    '{"gravity_strength":0,"gravity_radius":0,"repulsion_strength":0,"repulsion_radius":0,"drag_factor":1,"drag_max_weight":0,"max_passable_weight":0,"projectile_behavior":"block","refract_angle_rad":0,"radar_opaque":false,"visual_range_mult":1,"immune_unit_classes":[]}'::jsonb,
    '{"mode":"static","scale_min":1,"scale_max":1,"speed_min":0,"speed_max":0,"spin_rate":0,"min_wraps":0,"max_wraps":0,"transit_cooldown_seconds":0}'::jsonb,
    60.0,
    TRUE
FROM (
    VALUES
        ('Dread-Sphere',            'dread_sphere'),
        ('Coriolis Ring',           'coriolis_ring'),
        ('Deep-Space Satellite',    'deep_space_satellite'),
        ('Asteroid Bastion',        'asteroid_bastion'),
        ('Tri-Spoke Citadel',       'tri_spoke_citadel'),
        ('Refinery Drydock',        'refinery_drydock'),
        ('Hex-Core Fortress',       'hex_core_fortress'),
        ('Obsidian Monolith',       'obsidian_monolith'),
        ('Derelict Super-Carrier',  'derelict_super_carrier'),
        ('Singularity Gate',        'singularity_gate')
) AS v(name, visual_preset)
WHERE NOT EXISTS (
    SELECT 1
    FROM public.env_blueprints eb
    WHERE eb.object_type = 'command_base'
      AND eb.visual_preset = v.visual_preset
);

-- 3. Extend map_seat_anchors to track chosen aesthetic preset & source blueprint
ALTER TABLE public.map_seat_anchors
    ADD COLUMN IF NOT EXISTS base_visual_preset VARCHAR(48) NOT NULL DEFAULT '';

ALTER TABLE public.map_seat_anchors
    ADD COLUMN IF NOT EXISTS blueprint_id INTEGER REFERENCES public.env_blueprints(blueprint_id) ON DELETE SET NULL;

-- 4. Seed data-driven mobile 'flagship' unit config for Flagship Battle skirmish mode
INSERT INTO public.spa_unit_configs (
    unit_class, display_name, role_tag, weight_class, resource_cost,
    is_base, unified_vitals, is_harvester, is_command_ship,
    cargo_capacity, harvest_rate_per_sec, ai_behavior, proj_type,
    can_fire, shield_base, hull_base, speed, turn_rate,
    damage_per_shot, max_cooldown, projectile_speed, projectile_range, optimal_range,
    max_ammo, cryo_radius, cryo_duration_seconds, cryo_slow_factor,
    rally_aura_radius, is_enabled
) VALUES (
    'flagship', 'Command Flagship', 'Mobile Flagship', 9, 0,
    TRUE, TRUE, FALSE, TRUE,
    0, 0, 'flagship_hold', 'laser',
    TRUE, 10000, 14000, 1.65, 0.045,
    55, 16, 24, 460, 360,
    -1, 0, 0, 0,
    320, TRUE
)
ON CONFLICT (unit_class) DO NOTHING;

COMMIT;
