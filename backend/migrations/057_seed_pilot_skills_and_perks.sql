-- ============================================================================
-- Migration 057: Seed Pilot Skills (33) & Pilot Perks (32)
-- ============================================================================
-- Idempotent & transactional:
--   1. Upserts 33 Pilot Skills (Ranks 1-5) into public.spa_catalog_skills
--      with effect_type = 'unit_modifiers', is_enabled = TRUE, and composable
--      JSONB modifiers conforming to PERK_AND_SKILL_CREATOR_SPEC.md.
--   2. Upserts 32 Pilot Perks (Ranks 1-6) into public.spa_catalog_perks
--      with stat_key = 'unit_modifiers', requires_preferred_class = TRUE,
--      is_enabled = TRUE, and composable JSONB modifiers.
--      (Note: expanded_hangar_bays uses perk_category = 'class_affinity' so
--      command_auxiliaries applies directly to the Admiral's Command Ship.)
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Pilot Skills Catalog (33 Rows)
-- ============================================================================
INSERT INTO public.spa_catalog_skills (
    slug,
    display_name,
    description,
    min_rank_order,
    trigger_type,
    scope_type,
    effect_type,
    threshold_pct,
    radius,
    magnitude,
    duration_sec,
    cooldown_sec,
    modifiers,
    is_enabled,
    updated_at
) VALUES
    -- Rank 1 (Ensign+)
    (
        'overclock_thrusters',
        'Overclock Thrusters',
        'Surges forward thrust and lateral strafe speed when engaging hostiles.',
        1, 'on_enemy_in_range', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 5.0, 18.0,
        '[{"varKey":"speed","op":"percent","value":0.25},{"varKey":"ext.strafingSpeed","op":"percent","value":0.20}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'vector_drift_maneuver',
        'Vector Drift Maneuver',
        'Tightens turn authority and lateral RCS grip for high-G combat orbiting.',
        1, 'on_enemy_in_range', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 5.0, 15.0,
        '[{"varKey":"turnRate","op":"percent","value":0.30},{"varKey":"ext.lateralThrustPower","op":"percent","value":0.35},{"varKey":"ext.driftCoefficient","op":"flat","value":-0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'retrograde_kiting_burn',
        'Retrograde Kiting Burn',
        'Fires retrograde and braking thrusters to kite back safely when shields drop.',
        1, 'on_low_shield', 'self', 'unit_modifiers',
        0.40, 0.0, 0.0, 5.0, 18.0,
        '[{"varKey":"ext.reverseThrustPower","op":"percent","value":0.40},{"varKey":"ext.brakingThrustPower","op":"percent","value":0.30},{"varKey":"ext.strafingSpeed","op":"percent","value":0.25}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'armor_piercing_salvo',
        'Armor-Piercing Salvo',
        'Loads high-penetration rounds that deal bonus damage and bleed through enemy shields.',
        1, 'on_enemy_in_range', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 5.0, 18.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.18},{"varKey":"ext.shieldPenetrationFactor","op":"flat","value":0.12}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'rapid_cycler_burst',
        'Rapid Cycler Burst',
        'Accelerates weapon cycling and extends barrel thermal capacity during contact.',
        1, 'on_enemy_in_range', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 4.0, 16.0,
        '[{"varKey":"maxCooldown","op":"percent","value":-0.20},{"varKey":"ext.sustainedFireLimitSeconds","op":"percent","value":0.30}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'kill_momentum_surge',
        'Kill Momentum Surge',
        'Scoring a kill boosts weapon output and engine speed to chain into the next target.',
        1, 'on_kill', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 5.0, 12.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.20},{"varKey":"speed","op":"percent","value":0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'emergency_shield_capacitor',
        'Emergency Shield Capacitor',
        'Instantly discharges reserve capacitors to restore 30% max shields.',
        1, 'on_low_shield', 'self', 'unit_modifiers',
        0.30, 0.0, 0.0, 0.0, 25.0,
        '[{"varKey":"special.shieldBurstPct","op":"flat","value":0.30}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'hull_patch_nanites',
        'Hull Patch Nanites',
        'Repairs 20% max hull over 6s while hardening armor plating against incoming fire.',
        1, 'on_low_hull', 'self', 'unit_modifiers',
        0.35, 0.0, 0.0, 6.0, 30.0,
        '[{"varKey":"special.hullRepairPct","op":"flat","value":0.20},{"varKey":"ext.armorMitigation","op":"flat","value":0.10}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'haul_sprint_burn',
        'Haul Sprint Burn',
        'Triggers an armored afterburner sprint back to base once cargo bays fill.',
        1, 'on_cargo_full', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 6.0, 15.0,
        '[{"varKey":"speed","op":"percent","value":0.30},{"varKey":"ext.accelerationCurve","op":"percent","value":0.25},{"varKey":"special.damageTakenMult","op":"flat","value":-0.15}]'::jsonb,
        TRUE, NOW()
    ),

    -- Rank 2 (Lieutenant+)
    (
        'overcharged_rail_capacitors',
        'Overcharged Rail Capacitors',
        'Periodically overcharges weapon rails for faster, harder-hitting volleys.',
        2, 'on_cooldown', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 4.0, 20.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.25},{"varKey":"projectileSpeed","op":"percent","value":0.25}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'executioners_focus',
        'Executioner''s Focus',
        'Eliminating a target spikes damage and fire rate for relentless follow-up pressure.',
        2, 'on_kill', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 6.0, 14.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.25},{"varKey":"maxCooldown","op":"percent","value":-0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'inertial_snap_turn',
        'Inertial Snap-Turn',
        'When a shield quadrant breaks, snaps the hull around to present fresh shielding.',
        2, 'on_quadrant_shield_broken', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 4.0, 16.0,
        '[{"varKey":"turnRate","op":"percent","value":0.35},{"varKey":"ext.inertialDamping","op":"percent","value":0.35},{"varKey":"ext.accelerationCurve","op":"percent","value":0.30}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'aegis_triage_beam',
        'Aegis Triage Beam',
        'Boosts repair beam output and reach across the squad when a wingman hits low hull.',
        2, 'on_ally_low_hp', 'squad', 'unit_modifiers',
        0.40, 0.0, 0.0, 5.0, 22.0,
        '[{"varKey":"healRatePerSec","op":"percent","value":0.35},{"varKey":"rallyAuraRadius","op":"percent","value":0.20}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'quadrant_hardening',
        'Quadrant Hardening',
        'Surges combat shield regen and armor mitigation across the squad when a shield breaks.',
        2, 'on_quadrant_shield_broken', 'squad', 'unit_modifiers',
        0.0, 0.0, 0.0, 5.0, 24.0,
        '[{"varKey":"shieldRegenRate","op":"flat","value":18},{"varKey":"ext.armorMitigation","op":"flat","value":0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'docking_escort_reflex',
        'Docking Escort Reflex',
        'Rallies nearby allies with speed, damage, and damage reduction when harvesters take fire near base.',
        2, 'on_docking_under_fire', 'radius_allies', 'unit_modifiers',
        0.0, 320.0, 0.0, 6.0, 25.0,
        '[{"varKey":"speed","op":"percent","value":0.20},{"varKey":"damagePerShot","op":"percent","value":0.15},{"varKey":"special.damageTakenMult","op":"flat","value":-0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'salvage_rush_extraction',
        'Salvage Rush Extraction',
        'Accelerates extraction beams and thrusters whenever spilled cargo pods hit the field.',
        2, 'on_cargo_dropped', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 6.0, 20.0,
        '[{"varKey":"harvestRatePerSec","op":"percent","value":0.35},{"varKey":"speed","op":"percent","value":0.20}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'cryo_flash_freeze',
        'Cryo Flash Freeze',
        'Expands cryo cloud radius, duration, and slowing power during close contact.',
        2, 'on_enemy_in_range', 'self', 'unit_modifiers',
        0.0, 0.0, 0.0, 5.0, 20.0,
        '[{"varKey":"cryoRadius","op":"percent","value":0.25},{"varKey":"cryoDurationSeconds","op":"percent","value":0.25},{"varKey":"cryoSlowFactor","op":"flat","value":0.15}]'::jsonb,
        TRUE, NOW()
    ),

    -- Rank 3 (Commander+)
    (
        'broadside_barrage',
        'Broadside Barrage',
        'Unleashes an all-out squad fire surge with boosted damage, RoF, and heat tolerance.',
        3, 'on_squad_engaged', 'squad', 'unit_modifiers',
        0.0, 0.0, 0.0, 5.0, 26.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.20},{"varKey":"maxCooldown","op":"percent","value":-0.15},{"varKey":"ext.sustainedFireLimitSeconds","op":"percent","value":0.25}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'synchronized_volley',
        'Synchronized Volley',
        'Coordinates squad targeting for tighter spread, faster shots, and higher impact damage.',
        3, 'on_squad_engaged', 'squad', 'unit_modifiers',
        0.0, 0.0, 0.0, 5.0, 22.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.18},{"varKey":"ext.weaponDispersionBloom","op":"percent","value":-0.25},{"varKey":"projectileSpeed","op":"percent","value":0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'flanking_afterburners',
        'Flanking Afterburners',
        'Pushes the entire squad into a high-speed flanking maneuver on contact.',
        3, 'on_squad_engaged', 'squad', 'unit_modifiers',
        0.0, 0.0, 0.0, 5.0, 22.0,
        '[{"varKey":"speed","op":"percent","value":0.22},{"varKey":"ext.accelerationCurve","op":"percent","value":0.25},{"varKey":"ext.strafingSpeed","op":"percent","value":0.20}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'target_painter_lock',
        'Target Painter Lock',
        'Marks the active target to take 20% more damage while disrupting its weapon accuracy.',
        3, 'on_squad_engaged', 'single_target', 'unit_modifiers',
        0.0, 450.0, 0.0, 6.0, 20.0,
        '[{"varKey":"special.damageTakenMult","op":"flat","value":0.20},{"varKey":"ext.weaponDispersionBloom","op":"percent","value":0.30}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'emp_disruptor_pulse',
        'EMP Disruptor Pulse',
        'Emits an EMP shockwave that slows nearby enemies, drags weapon cycling, and suppresses shield regen.',
        3, 'on_squad_engaged', 'radius_enemies', 'unit_modifiers',
        0.0, 240.0, 0.0, 4.0, 28.0,
        '[{"varKey":"shieldRegenRate","op":"flat","value":-15},{"varKey":"maxCooldown","op":"percent","value":0.25},{"varKey":"speed","op":"percent","value":-0.20}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'weapon_jammer_burst',
        'Weapon Jammer Burst',
        'Briefly disarms and slows the turn rate of nearby hostiles when hull reaches critical levels.',
        3, 'on_low_hull', 'radius_enemies', 'unit_modifiers',
        0.40, 220.0, 0.0, 2.5, 35.0,
        '[{"varKey":"canFire","op":"bool","boolValue":false},{"varKey":"turnRate","op":"percent","value":-0.25}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'raider_spoil_surge',
        'Raider Spoil Surge',
        'Offloading stolen enemy cargo energizes the squad''s drives, weapons, and shields.',
        3, 'on_cargo_stolen', 'squad', 'unit_modifiers',
        0.0, 0.0, 0.0, 8.0, 30.0,
        '[{"varKey":"speed","op":"percent","value":0.20},{"varKey":"damagePerShot","op":"percent","value":0.15},{"varKey":"shieldRegenRate","op":"flat","value":12}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'ammo_resupply_drop',
        'Ammo Resupply Drop',
        'Instantly replenishes 10 rounds for finite-ammo ships in the squad upon cargo delivery.',
        3, 'on_cargo_delivered', 'squad', 'unit_modifiers',
        0.0, 0.0, 0.0, 0.0, 30.0,
        '[{"varKey":"maxAmmo","op":"flat","value":10}]'::jsonb,
        TRUE, NOW()
    ),

    -- Rank 4 (Captain+)
    (
        'breach_and_burn',
        'Breach and Burn',
        'Orders a ruthless battalion counter-salvo with bonus damage and shield penetration.',
        4, 'on_quadrant_shield_broken', 'battalion', 'unit_modifiers',
        0.0, 0.0, 0.0, 6.0, 32.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.20},{"varKey":"ext.shieldPenetrationFactor","op":"flat","value":0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'emergency_evasion_thrusters',
        'Emergency Evasion Thrusters',
        'Overrides engine damage penalties and boosts battalion speed and turn rate for rapid repositioning.',
        4, 'on_low_hull', 'battalion', 'unit_modifiers',
        0.35, 0.0, 0.0, 5.0, 30.0,
        '[{"varKey":"speed","op":"percent","value":0.25},{"varKey":"turnRate","op":"percent","value":0.25},{"varKey":"ext.aftQuadrantPropulsionPenalty","op":"bool","boolValue":false}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'bastion_hold_protocol',
        'Bastion Hold Protocol',
        'Hardens the battalion to hold the line with damage reduction, firepower, and unbreakable morale.',
        4, 'on_base_under_attack', 'battalion', 'unit_modifiers',
        0.0, 0.0, 0.0, 8.0, 40.0,
        '[{"varKey":"special.damageTakenMult","op":"flat","value":-0.20},{"varKey":"damagePerShot","op":"percent","value":0.15},{"varKey":"ext.retreatMoraleThreshold","op":"flat","value":-0.20}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'vengeance_directive',
        'Vengeance Directive',
        'Losing a harvester drives the battalion into a high-speed retaliatory strike.',
        4, 'on_harvester_wiped', 'battalion', 'unit_modifiers',
        0.0, 0.0, 0.0, 8.0, 35.0,
        '[{"varKey":"speed","op":"percent","value":0.18},{"varKey":"damagePerShot","op":"percent","value":0.20},{"varKey":"ext.aggroRange","op":"percent","value":0.25}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'capital_killer_doctrine',
        'Capital Killer Doctrine',
        'Activates anti-capital firing solutions across the battalion when the first 5-weight hull deploys.',
        4, 'on_first_5w_deployed', 'battalion', 'unit_modifiers',
        0.0, 0.0, 0.0, 10.0, 45.0,
        '[{"varKey":"ext.shieldPenetrationFactor","op":"flat","value":0.15},{"varKey":"damagePerShot","op":"percent","value":0.18}]'::jsonb,
        TRUE, NOW()
    ),

    -- Rank 5 (Admiral)
    (
        'deploy_escort_wing',
        'Deploy Escort Wing',
        'Launches a persistent auxiliary escort craft from the Admiral''s Command Ship up to cap.',
        5, 'on_cooldown', 'command_auxiliaries', 'unit_modifiers',
        0.0, 0.0, 0.0, 0.0, 30.0,
        '[{"varKey":"special.deployAuxiliary","op":"flat","value":1}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'flagship_last_stand',
        'Flagship Last Stand',
        'Surrounds a critical flagship with an emergency aura of damage reduction, hull regen, and firepower.',
        5, 'on_flagship_hull_critical', 'radius_allies', 'unit_modifiers',
        0.0, 500.0, 0.0, 8.0, 45.0,
        '[{"varKey":"special.damageTakenMult","op":"flat","value":-0.25},{"varKey":"special.hullRegenAdd","op":"flat","value":15},{"varKey":"damagePerShot","op":"percent","value":0.20}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'victory_push_overdrive',
        'Victory Push Overdrive',
        'Reaching a capital resource milestone triggers a full-throttle battalion push to close out the match.',
        5, 'on_resource_milestone', 'battalion', 'unit_modifiers',
        0.0, 0.0, 0.0, 10.0, 60.0,
        '[{"varKey":"speed","op":"percent","value":0.20},{"varKey":"maxCooldown","op":"percent","value":-0.20},{"varKey":"shieldRegenRate","op":"flat","value":20}]'::jsonb,
        TRUE, NOW()
    )
ON CONFLICT (slug) DO UPDATE SET
    display_name   = EXCLUDED.display_name,
    description    = EXCLUDED.description,
    min_rank_order = EXCLUDED.min_rank_order,
    trigger_type   = EXCLUDED.trigger_type,
    scope_type     = EXCLUDED.scope_type,
    effect_type    = EXCLUDED.effect_type,
    threshold_pct  = EXCLUDED.threshold_pct,
    radius         = EXCLUDED.radius,
    magnitude      = EXCLUDED.magnitude,
    duration_sec   = EXCLUDED.duration_sec,
    cooldown_sec   = EXCLUDED.cooldown_sec,
    modifiers      = EXCLUDED.modifiers,
    is_enabled     = EXCLUDED.is_enabled,
    updated_at     = NOW();

-- ============================================================================
-- 2. Pilot Perks Catalog (32 Rows)
-- ============================================================================
INSERT INTO public.spa_catalog_perks (
    slug,
    display_name,
    description,
    min_rank_order,
    perk_category,
    requires_preferred_class,
    requires_full_chain,
    scope_type,
    stat_key,
    modifier_value,
    modifiers,
    is_enabled,
    updated_at
) VALUES
    -- Rank 1 (Ensign+)
    (
        'interceptor_overdrive_chassis',
        'Interceptor Overdrive Chassis',
        'Tuned thruster frame granting +10% top speed and +12% turn rate.',
        1, 'class_affinity', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"speed","op":"percent","value":0.10},{"varKey":"turnRate","op":"percent","value":0.12}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'ablative_bulkhead_plating',
        'Ablative Bulkhead Plating',
        'Reinforces outer hull with 60 ablative plating HP and +8 armor hardness.',
        1, 'class_affinity', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"ext.ablativePlatingDurability","op":"flat","value":60},{"varKey":"ext.armorHardnessRating","op":"flat","value":8}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'deep_core_mining_rig',
        'Deep Core Mining Rig',
        'Expands harvester ore bays by 15% and speeds up resource extraction by 12%.',
        1, 'class_affinity', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"cargoCapacity","op":"percent","value":0.15},{"varKey":"harvestRatePerSec","op":"percent","value":0.12}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'high_yield_extractor_beam',
        'High-Yield Extractor Beam',
        'Boosts extraction rate by 20% and stabilizes hull damping while mining.',
        1, 'class_affinity', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"harvestRatePerSec","op":"percent","value":0.20},{"varKey":"ext.inertialDamping","op":"percent","value":0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'precision_optics_suite',
        'Precision Optics Suite',
        'Extends weapon range by 10% and tightens firing dispersion by 15%.',
        1, 'class_affinity', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"projectileRange","op":"percent","value":0.10},{"varKey":"ext.weaponDispersionBloom","op":"percent","value":-0.15}]'::jsonb,
        TRUE, NOW()
    ),

    -- Rank 2 (Lieutenant+)
    (
        'armored_ore_hoppers',
        'Armored Ore Hoppers',
        'Heavy-duty harvester refit adding +20% cargo capacity, +12% hull, and +8% armor mitigation.',
        2, 'class_affinity', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"cargoCapacity","op":"percent","value":0.20},{"varKey":"hullBase","op":"percent","value":0.12},{"varKey":"ext.armorMitigation","op":"flat","value":0.08}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'turbo_haul_thrusters',
        'Turbo Haul Thrusters',
        'Upgrades harvester propulsion for faster round-trip cargo runs under load.',
        2, 'class_affinity', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"cargoCapacity","op":"percent","value":0.10},{"varKey":"speed","op":"percent","value":0.12},{"varKey":"ext.accelerationCurve","op":"percent","value":0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'aegis_capacitor_bank',
        'Aegis Capacitor Bank',
        'Increases repair output by 15% and expands total repair supply reserves by 20%.',
        2, 'class_affinity', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"healRatePerSec","op":"percent","value":0.15},{"varKey":"maxHealSupply","op":"percent","value":0.20}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'cooled_barrel_manifolding',
        'Cooled Barrel Manifolding',
        'Extends continuous fire duration by 15% and cuts overheat recovery time by 15%.',
        2, 'personal_passive', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"ext.sustainedFireLimitSeconds","op":"percent","value":0.15},{"varKey":"ext.barrelCoolingDurationSeconds","op":"percent","value":-0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'quick_cycle_avionics',
        'Quick-Cycle Avionics',
        'Reduces pilot skill cooldowns by 10% and trims shield regen delay by 12%.',
        2, 'personal_passive', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"special.skillCdrPct","op":"flat","value":0.10},{"varKey":"shieldRegenDelaySec","op":"percent","value":-0.12}]'::jsonb,
        TRUE, NOW()
    ),

    -- Rank 3 (Commander+)
    (
        'tight_formation_datalink',
        'Tight Formation Datalink',
        'Keeps wingmen in tighter formation while improving squad weapon accuracy by 15%.',
        3, 'squad_aura', TRUE, FALSE, 'squad', 'unit_modifiers', 0.0,
        '[{"varKey":"ext.squadCohesionLeashRange","op":"percent","value":-0.15},{"varKey":"ext.weaponDispersionBloom","op":"percent","value":-0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'wolfpack_pursuit_doctrine',
        'Wolfpack Pursuit Doctrine',
        'Boosts squad top speed by 8% and acceleration by 12% for aggressive pursuits.',
        3, 'squad_aura', TRUE, FALSE, 'squad', 'unit_modifiers', 0.0,
        '[{"varKey":"speed","op":"percent","value":0.08},{"varKey":"ext.accelerationCurve","op":"percent","value":0.12}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'phalanx_shield_harmonizer',
        'Phalanx Shield Harmonizer',
        'Strengthens squad shields by 10% and reduces shield recharge delay by 15%.',
        3, 'squad_aura', TRUE, FALSE, 'squad', 'unit_modifiers', 0.0,
        '[{"varKey":"shieldBase","op":"percent","value":0.10},{"varKey":"shieldRegenDelaySec","op":"percent","value":-0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'convoy_extraction_aura',
        'Convoy Extraction Aura',
        'Enhances squad harvester yield, cargo capacity, and transit speed.',
        3, 'squad_aura', TRUE, FALSE, 'squad', 'unit_modifiers', 0.0,
        '[{"varKey":"harvestRatePerSec","op":"percent","value":0.15},{"varKey":"cargoCapacity","op":"percent","value":0.12},{"varKey":"speed","op":"percent","value":0.08}]'::jsonb,
        TRUE, NOW()
    ),

    -- Rank 4 (Captain+)
    (
        'battalion_fire_discipline',
        'Battalion Fire Discipline',
        'Raises battalion weapon damage by 8% and projectile velocity by 10%.',
        4, 'squad_aura', TRUE, FALSE, 'battalion', 'unit_modifiers', 0.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.08},{"varKey":"projectileSpeed","op":"percent","value":0.10}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'iron_echelon_discipline',
        'Iron Echelon Discipline',
        'With full Chain of Command, sharpens battalion accuracy by 20% and cuts skill cooldowns by 12%.',
        4, 'chain_of_command', TRUE, TRUE, 'battalion', 'unit_modifiers', 0.0,
        '[{"varKey":"ext.weaponDispersionBloom","op":"percent","value":-0.20},{"varKey":"special.skillCdrPct","op":"flat","value":0.12}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'bastion_logistics_grid',
        'Bastion Logistics Grid',
        'With full Chain of Command, reinforces battalion hull by 12% and grants +4 HP/s hull regen.',
        4, 'chain_of_command', TRUE, TRUE, 'battalion', 'unit_modifiers', 0.0,
        '[{"varKey":"hullBase","op":"percent","value":0.12},{"varKey":"special.hullRegenAdd","op":"flat","value":4}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'relentless_advance_orders',
        'Relentless Advance Orders',
        'With full Chain of Command, boosts battalion speed by 10% and negates rear-engine damage penalties.',
        4, 'chain_of_command', TRUE, TRUE, 'battalion', 'unit_modifiers', 0.0,
        '[{"varKey":"speed","op":"percent","value":0.10},{"varKey":"ext.aftQuadrantPropulsionPenalty","op":"bool","boolValue":false}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'coordinated_kill_box',
        'Coordinated Kill Box',
        'With full Chain of Command, increases battalion damage by 12% and adds 8% shield penetration.',
        4, 'chain_of_command', TRUE, TRUE, 'battalion', 'unit_modifiers', 0.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.12},{"varKey":"ext.shieldPenetrationFactor","op":"flat","value":0.08}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'echelon_shield_wall',
        'Echelon Shield Wall',
        'With full Chain of Command, increases battalion shields by 14% and cuts regen delay by 15%.',
        4, 'chain_of_command', TRUE, TRUE, 'battalion', 'unit_modifiers', 0.0,
        '[{"varKey":"shieldBase","op":"percent","value":0.14},{"varKey":"shieldRegenDelaySec","op":"percent","value":-0.15}]'::jsonb,
        TRUE, NOW()
    ),

    -- Rank 5 (Admiral)
    (
        'fleet_targeting_telemetry',
        'Fleet Targeting Telemetry',
        'Fleet-wide fire control granting +10% weapon damage and +10 projectile tracking.',
        5, 'fleet_perk', TRUE, FALSE, 'fleet', 'unit_modifiers', 0.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.10},{"varKey":"ext.projectileTrackingCapability","op":"flat","value":10}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'unified_shield_grid',
        'Unified Shield Grid',
        'Projects +12% max shields and +6 HP/s shield regen to all Commander-led squads.',
        5, 'fleet_perk', TRUE, FALSE, 'fleet', 'unit_modifiers', 0.0,
        '[{"varKey":"shieldBase","op":"percent","value":0.12},{"varKey":"shieldRegenRate","op":"flat","value":6}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'expanded_hangar_bays',
        'Expanded Hangar Bays',
        'Adds +1 persistent Command Ship auxiliary slot and +20% auxiliary HP & shields.',
        5, 'class_affinity', TRUE, FALSE, 'command_auxiliaries', 'unit_modifiers', 0.0,
        '[{"varKey":"special.auxCapAdd","op":"flat","value":1},{"varKey":"special.auxHpMult","op":"percent","value":0.20}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'supreme_command_cadence',
        'Supreme Command Cadence',
        'With full Chain of Command, cuts fleet skill cooldowns by 15% and weapon cooldowns by 10%.',
        5, 'chain_of_command', TRUE, TRUE, 'fleet', 'unit_modifiers', 0.0,
        '[{"varKey":"special.skillCdrPct","op":"flat","value":0.15},{"varKey":"maxCooldown","op":"percent","value":-0.10}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'grand_fleet_overdrive',
        'Grand Fleet Overdrive',
        'With full Chain of Command, boosts fleet speed, turn rate, and acceleration across all linked squads.',
        5, 'chain_of_command', TRUE, TRUE, 'fleet', 'unit_modifiers', 0.0,
        '[{"varKey":"speed","op":"percent","value":0.14},{"varKey":"turnRate","op":"percent","value":0.12},{"varKey":"ext.accelerationCurve","op":"percent","value":0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'iron_armada_barrage',
        'Iron Armada Barrage',
        'With full Chain of Command, increases fleet damage, shot velocity, and sustained fire duration.',
        5, 'chain_of_command', TRUE, TRUE, 'fleet', 'unit_modifiers', 0.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.14},{"varKey":"projectileSpeed","op":"percent","value":0.15},{"varKey":"ext.sustainedFireLimitSeconds","op":"percent","value":0.20}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'imperial_supply_chain',
        'Imperial Supply Chain',
        'With full Chain of Command, boosts fleet-wide harvesting rate, cargo capacity, and repair output by 15%.',
        5, 'chain_of_command', TRUE, TRUE, 'fleet', 'unit_modifiers', 0.0,
        '[{"varKey":"harvestRatePerSec","op":"percent","value":0.15},{"varKey":"cargoCapacity","op":"percent","value":0.15},{"varKey":"healRatePerSec","op":"percent","value":0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'armored_escort_doctrine',
        'Armored Escort Doctrine',
        'With full Chain of Command, adds +1 Command Ship auxiliary slot and +30% auxiliary HP & shields.',
        5, 'chain_of_command', TRUE, TRUE, 'command_auxiliaries', 'unit_modifiers', 0.0,
        '[{"varKey":"special.auxCapAdd","op":"flat","value":1},{"varKey":"special.auxHpMult","op":"percent","value":0.30}]'::jsonb,
        TRUE, NOW()
    ),

    -- Rank 6 (Grand Admiral — Flagship Only)
    (
        'sovereign_dreadnought_hull',
        'Sovereign Dreadnought Hull',
        'Flagship-only: +20% hull, +12% armor mitigation, +12% speed, and immunity to front weapon interlock.',
        6, 'personal_passive', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"hullBase","op":"percent","value":0.20},{"varKey":"ext.armorMitigation","op":"flat","value":0.12},{"varKey":"ext.frontQuadrantWeaponInterlock","op":"bool","boolValue":false},{"varKey":"speed","op":"percent","value":0.12}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'flagship_aegis_nexus',
        'Flagship Aegis Nexus',
        'Flagship-only: +20% shields, +25% rally aura radius, +20% heal output, and +15% speed.',
        6, 'personal_passive', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"shieldBase","op":"percent","value":0.20},{"varKey":"rallyAuraRadius","op":"percent","value":0.25},{"varKey":"healRatePerSec","op":"percent","value":0.20},{"varKey":"speed","op":"percent","value":0.15}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'imperial_broadside_core',
        'Imperial Broadside Core',
        'Flagship-only: +18% damage, 12% faster weapon cycle, +10% shield penetration, and +12% speed.',
        6, 'class_affinity', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"damagePerShot","op":"percent","value":0.18},{"varKey":"maxCooldown","op":"percent","value":-0.12},{"varKey":"ext.shieldPenetrationFactor","op":"flat","value":0.10},{"varKey":"speed","op":"percent","value":0.12}]'::jsonb,
        TRUE, NOW()
    ),
    (
        'vanguard_flagship_drives',
        'Vanguard Flagship Drives',
        'Flagship-only: +22% speed, +20% turn rate, +20% acceleration, and immunity to rear-engine penalties.',
        6, 'personal_passive', TRUE, FALSE, 'self', 'unit_modifiers', 0.0,
        '[{"varKey":"speed","op":"percent","value":0.22},{"varKey":"turnRate","op":"percent","value":0.20},{"varKey":"ext.accelerationCurve","op":"percent","value":0.20},{"varKey":"ext.aftQuadrantPropulsionPenalty","op":"bool","boolValue":false}]'::jsonb,
        TRUE, NOW()
    )
ON CONFLICT (slug) DO UPDATE SET
    display_name             = EXCLUDED.display_name,
    description              = EXCLUDED.description,
    min_rank_order           = EXCLUDED.min_rank_order,
    perk_category            = EXCLUDED.perk_category,
    requires_preferred_class = EXCLUDED.requires_preferred_class,
    requires_full_chain      = EXCLUDED.requires_full_chain,
    scope_type               = EXCLUDED.scope_type,
    stat_key                 = EXCLUDED.stat_key,
    modifier_value           = EXCLUDED.modifier_value,
    modifiers                = EXCLUDED.modifiers,
    is_enabled               = EXCLUDED.is_enabled,
    updated_at               = NOW();

COMMIT;
