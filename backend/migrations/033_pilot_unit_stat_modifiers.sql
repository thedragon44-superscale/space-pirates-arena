-- ============================================================================
-- Migration 033: Composable Unit Tuning Variable Modifiers for Pilot Skills
--                and Perks (Idempotent)
-- ============================================================================

BEGIN;

-- 1. Add composable modifiers JSONB column to spa_catalog_skills & spa_catalog_perks
ALTER TABLE public.spa_catalog_skills
    ADD COLUMN IF NOT EXISTS modifiers JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.spa_catalog_perks
    ADD COLUMN IF NOT EXISTS modifiers JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2. Relax legacy single-enum CHECK constraints while keeping columns non-destructive
ALTER TABLE public.spa_catalog_skills
    DROP CONSTRAINT IF EXISTS spa_catalog_skills_effect_type_check;

ALTER TABLE public.spa_catalog_skills
    ALTER COLUMN effect_type SET DEFAULT 'unit_modifiers';

ALTER TABLE public.spa_catalog_perks
    DROP CONSTRAINT IF EXISTS spa_catalog_perks_stat_key_check;

ALTER TABLE public.spa_catalog_perks
    ALTER COLUMN stat_key SET DEFAULT 'unit_modifiers';

-- 3. Idempotently backfill existing skills into composable unit-variable modifiers
UPDATE public.spa_catalog_skills
   SET modifiers = CASE effect_type
       WHEN 'speed_boost' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'speed', 'op', 'percent', 'value', magnitude))
       WHEN 'damage_boost' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'damagePerShot', 'op', 'percent', 'value', magnitude))
       WHEN 'fire_rate_boost' THEN
           jsonb_build_array(jsonb_build_object(
               'varKey', 'maxCooldown',
               'op', 'percent',
               'value', CASE WHEN (1.0 + magnitude) > 0 THEN ROUND(((-magnitude) / (1.0 + magnitude))::numeric, 4)::double precision ELSE -0.5 END
           ))
       WHEN 'shield_burst' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'special.shieldBurstPct', 'op', 'flat', 'value', magnitude))
       WHEN 'hull_repair' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'special.hullRepairPct', 'op', 'flat', 'value', magnitude))
       WHEN 'shield_regen_aura' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'shieldRegenRate', 'op', 'flat', 'value', magnitude))
       WHEN 'evasion_dodge' THEN
           jsonb_build_array(
               jsonb_build_object('varKey', 'speed', 'op', 'percent', 'value', magnitude),
               jsonb_build_object('varKey', 'turnRate', 'op', 'percent', 'value', magnitude)
           )
       WHEN 'cryo_pulse' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'speed', 'op', 'percent', 'value', -magnitude))
       WHEN 'emp_disrupt' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'shieldRegenRate', 'op', 'percent', 'value', -magnitude))
       WHEN 'taunt_aggro' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'ext.aggroThreatWeight', 'op', 'percent', 'value', magnitude))
       WHEN 'harvest_overdrive' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'harvestRatePerSec', 'op', 'percent', 'value', magnitude))
       WHEN 'deploy_auxiliary' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'special.deployAuxiliary', 'op', 'flat', 'value', magnitude))
       WHEN 'focus_mark' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'special.damageTakenMult', 'op', 'flat', 'value', magnitude))
       WHEN 'damage_reduction' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'special.damageTakenMult', 'op', 'flat', 'value', -magnitude))
       ELSE '[]'::jsonb
   END
 WHERE modifiers = '[]'::jsonb;

-- 4. Idempotently backfill existing perks into composable unit-variable modifiers
UPDATE public.spa_catalog_perks
   SET modifiers = CASE stat_key
       WHEN 'speed_mult' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'speed', 'op', 'percent', 'value', modifier_value))
       WHEN 'turn_rate_mult' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'turnRate', 'op', 'percent', 'value', modifier_value))
       WHEN 'damage_mult' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'damagePerShot', 'op', 'percent', 'value', modifier_value))
       WHEN 'fire_rate_mult' THEN
           jsonb_build_array(jsonb_build_object(
               'varKey', 'maxCooldown',
               'op', 'percent',
               'value', CASE WHEN (1.0 + modifier_value) > 0 THEN ROUND(((-modifier_value) / (1.0 + modifier_value))::numeric, 4)::double precision ELSE -0.5 END
           ))
       WHEN 'shield_max_mult' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'shieldBase', 'op', 'percent', 'value', modifier_value))
       WHEN 'hull_max_mult' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'hullBase', 'op', 'percent', 'value', modifier_value))
       WHEN 'shield_regen_add' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'shieldRegenRate', 'op', 'flat', 'value', modifier_value))
       WHEN 'hull_regen_add' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'special.hullRegenAdd', 'op', 'flat', 'value', modifier_value))
       WHEN 'range_mult' THEN
           jsonb_build_array(
               jsonb_build_object('varKey', 'projectileRange', 'op', 'percent', 'value', modifier_value),
               jsonb_build_object('varKey', 'optimalRange', 'op', 'percent', 'value', modifier_value)
           )
       WHEN 'harvest_rate_mult' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'harvestRatePerSec', 'op', 'percent', 'value', modifier_value))
       WHEN 'cargo_cap_mult' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'cargoCapacity', 'op', 'percent', 'value', modifier_value))
       WHEN 'heal_rate_mult' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'healRatePerSec', 'op', 'percent', 'value', modifier_value))
       WHEN 'damage_taken_mult' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'special.damageTakenMult', 'op', 'flat', 'value', modifier_value))
       WHEN 'cooldown_reduction_pct' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'special.skillCdrPct', 'op', 'flat', 'value', modifier_value))
       WHEN 'aux_cap_add' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'special.auxCapAdd', 'op', 'flat', 'value', modifier_value))
       WHEN 'aux_hp_mult' THEN
           jsonb_build_array(jsonb_build_object('varKey', 'special.auxHpMult', 'op', 'percent', 'value', modifier_value))
       ELSE '[]'::jsonb
   END
 WHERE modifiers = '[]'::jsonb;

COMMIT;
