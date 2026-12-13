package api

import (
	"encoding/json"
	"log"
	"net/http"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

func GetTemplatesHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}

	rows, err := db.Conn.Query(`
		SELECT 
			unit_class, ai_default_state,
			weight_class, vision_range, sensor_range, aggro_range, aggro_threat_weight, retreat_morale_threshold, squad_cohesion_leash_range,
			shield_base, hull_base, quadrant_shielding_enabled, quadrant_shield_pools_enabled, quadrant_hull_pools_enabled, 
			shield_regen_rate, shield_recharge_delay_ticks, directional_shield_arc, armor_mitigation, armor_hardness_rating, ablative_plating_durability,
			speed, strafing_speed, turn_rate, angular_velocity, lateral_thrust_power, reverse_thrust_power, drift_coefficient, acceleration_curve,
			braking_thrust_power, inertial_damping,
			dps, max_cooldown, projectile_range, projectile_speed, optimal_range, max_range, engagement_range_cap, ammo_capacity, initial_ordnance_capacity, 
			turret_traverse_speed, weapon_dispersion_bloom, projectile_tracking_capability, shield_penetration_factor, sustained_fire_limit_seconds, 
			barrel_cooling_duration_seconds, burst_salvo_cooldown, beam_raycast_duration, max_thermal_capacity, thermal_dissipation_rate, power_grid_allocation_weight,
			radar_cross_section, sensor_resolution_tier, jamming_susceptibility, target_lock_time, radar_immunity_active, shield_gated_stealth_threshold, 
			decloak_on_action_flag, stealth_recovery_delay_seconds,
			resource_harvesting_type, requires_recon_telemetry, requires_anchor_drone, requires_recon_anchor, port_docking_bay_status, 
			starboard_deployment_bay_status, salvageable_upon_destruction, cryo_gas_radius, cryo_effect_duration, graviton_vortex_duration, 
			warp_canister_capacity, emergency_warp_evacuation_target,
			weapon_payload_type, payload_config, wreckage_profile
		FROM unit_templates
	`)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	templatesMap := make(map[string]map[string]interface{})
	for rows.Next() {
		var class, aiState, weaponPayloadType string
		var payloadCfgRaw, wreckageProfileRaw []byte
		var weightClass, visionRange int
		var sensorRange float64
		var aggroRange, aggroThreatWeight, retreatMoraleThreshold, squadCohesionLeashRange float64
		var shieldBase, hullBase, shieldRegenRate, armorMitigation, armorHardnessRating, ablativePlatingDurability float64
		var quadrantShieldingEnabled, quadrantShieldPoolsEnabled, quadrantHullPoolsEnabled bool
		var shieldRechargeDelayTicks int
		var directionalShieldArc float64
		var speed, strafingSpeed, turnRate, angularVelocity, lateralThrustPower, reverseThrustPower, driftCoefficient, accelerationCurve float64
		var brakingThrustPower, inertialDamping float64
		var dps, projectileRange, projectileSpeed, optimalRange, maxRange, engagementRangeCap float64
		var maxCooldown, ammoCap, initialOrdnanceCapacity int
		var turretTraverseSpeed, weaponDispersionBloom, projectileTrackingCapability, shieldPenetrationFactor float64
		var sustainedFireLimitSeconds, barrelCoolingDurationSeconds, burstSalvoCooldown, beamRaycastDuration float64
		var thermalCap, thermalDiss, powerGridAllocationWeight float64
		var radarCrossSection, sensorResolutionTier, jammingSusceptibility, targetLockTime float64
		var radarImmune, decloakOnActionFlag, emergencyWarpEvacuationTarget bool
		var shieldGatedStealthThreshold float64
		var stealthDelay float64
		var resourceHarvestingType int
		var requiresReconTelemetry, requiresAnchorDrone, requiresReconAnchor, portDockingBayStatus, starboardDeploymentBayStatus, salvageableUponDestruction bool
		var cryoGasRadius, cryoEffectDuration, gravitonVortexDuration float64
		var warpCanisterCapacity int

		if err := rows.Scan(
			&class, &aiState,
			&weightClass, &visionRange, &sensorRange, &aggroRange, &aggroThreatWeight, &retreatMoraleThreshold, &squadCohesionLeashRange,
			&shieldBase, &hullBase, &quadrantShieldingEnabled, &quadrantShieldPoolsEnabled, &quadrantHullPoolsEnabled,
			&shieldRegenRate, &shieldRechargeDelayTicks, &directionalShieldArc, &armorMitigation, &armorHardnessRating, &ablativePlatingDurability,
			&speed, &strafingSpeed, &turnRate, &angularVelocity, &lateralThrustPower, &reverseThrustPower, &driftCoefficient, &accelerationCurve,
			&brakingThrustPower, &inertialDamping,
			&dps, &maxCooldown, &projectileRange, &projectileSpeed, &optimalRange, &maxRange, &engagementRangeCap, &ammoCap, &initialOrdnanceCapacity,
			&turretTraverseSpeed, &weaponDispersionBloom, &projectileTrackingCapability, &shieldPenetrationFactor, &sustainedFireLimitSeconds,
			&barrelCoolingDurationSeconds, &burstSalvoCooldown, &beamRaycastDuration, &thermalCap, &thermalDiss, &powerGridAllocationWeight,
			&radarCrossSection, &sensorResolutionTier, &jammingSusceptibility, &targetLockTime, &radarImmune, &shieldGatedStealthThreshold,
			&decloakOnActionFlag, &stealthDelay,
			&resourceHarvestingType, &requiresReconTelemetry, &requiresAnchorDrone, &requiresReconAnchor, &portDockingBayStatus,
			&starboardDeploymentBayStatus, &salvageableUponDestruction, &cryoGasRadius, &cryoEffectDuration, &gravitonVortexDuration,
			&warpCanisterCapacity, &emergencyWarpEvacuationTarget,
			&weaponPayloadType, &payloadCfgRaw, &wreckageProfileRaw,
		); err != nil {
			log.Printf("⚠️ GetTemplatesHandler row scan failed: %v", err)
			continue
		}

		payloadCfgObj := map[string]interface{}{}
		if len(payloadCfgRaw) > 0 {
			_ = json.Unmarshal(payloadCfgRaw, &payloadCfgObj)
		}
		wreckProfileObj := map[string]interface{}{}
		if len(wreckageProfileRaw) > 0 {
			_ = json.Unmarshal(wreckageProfileRaw, &wreckProfileObj)
		}

		templatesMap[class] = map[string]interface{}{
			"unitClass":                     class,
			"aiDefaultState":                aiState,
			"weightClass":                   weightClass,
			"visionRange":                   visionRange,
			"sensorRange":                   sensorRange,
			"aggroRange":                    aggroRange,
			"aggroThreatWeight":             aggroThreatWeight,
			"retreatMoraleThreshold":        retreatMoraleThreshold,
			"squadCohesionLeashRange":       squadCohesionLeashRange,
			"shieldBase":                    shieldBase,
			"hullBase":                      hullBase,
			"quadrantShieldingEnabled":      quadrantShieldingEnabled,
			"quadrantShieldPoolsEnabled":    quadrantShieldPoolsEnabled,
			"quadrantHullPoolsEnabled":      quadrantHullPoolsEnabled,
			"shieldRegenRate":               shieldRegenRate,
			"shieldRechargeDelayTicks":      shieldRechargeDelayTicks,
			"directionalShieldArc":          directionalShieldArc,
			"armorMitigation":               armorMitigation,
			"armorHardnessRating":           armorHardnessRating,
			"ablativePlatingDurability":     ablativePlatingDurability,
			"speed":                         speed,
			"strafingSpeed":                 strafingSpeed,
			"turnRate":                      turnRate,
			"angularVelocity":               angularVelocity,
			"lateralThrustPower":            lateralThrustPower,
			"reverseThrustPower":            reverseThrustPower,
			"driftCoefficient":              driftCoefficient,
			"accelerationCurve":             accelerationCurve,
			"brakingThrustPower":            brakingThrustPower,
			"inertialDamping":               inertialDamping,
			"dps":                           dps,
			"maxCooldown":                   maxCooldown,
			"projectileRange":               projectileRange,
			"projectileSpeed":               projectileSpeed,
			"optimalRange":                  optimalRange,
			"maxRange":                      maxRange,
			"engagementRangeCap":            engagementRangeCap,
			"ammoCapacity":                  ammoCap,
			"initialOrdnanceCapacity":       initialOrdnanceCapacity,
			"turretTraverseSpeed":           turretTraverseSpeed,
			"weaponDispersionBloom":         weaponDispersionBloom,
			"projectileTrackingCapability":  projectileTrackingCapability,
			"shieldPenetrationFactor":       shieldPenetrationFactor,
			"sustainedFireLimitSeconds":     sustainedFireLimitSeconds,
			"barrelCoolingDurationSeconds":  barrelCoolingDurationSeconds,
			"burstSalvoCooldown":            burstSalvoCooldown,
			"beamRaycastDuration":           beamRaycastDuration,
			"maxThermalCapacity":            thermalCap,
			"thermalDissipationRate":        thermalDiss,
			"powerGridAllocationWeight":     powerGridAllocationWeight,
			"radarCrossSection":             radarCrossSection,
			"sensorResolutionTier":          sensorResolutionTier,
			"jammingSusceptibility":         jammingSusceptibility,
			"targetLockTime":                targetLockTime,
			"radarImmunityActive":           radarImmune,
			"shieldGatedStealthThreshold":   shieldGatedStealthThreshold,
			"decloakOnActionFlag":           decloakOnActionFlag,
			"stealthRecoveryDelaySeconds":   stealthDelay,
			"resourceHarvestingType":        resourceHarvestingType,
			"requiresReconTelemetry":        requiresReconTelemetry,
			"requiresAnchorDrone":           requiresAnchorDrone,
			"requiresReconAnchor":           requiresReconAnchor,
			"portDockingBayStatus":          portDockingBayStatus,
			"starboardDeploymentBayStatus":  starboardDeploymentBayStatus,
			"salvageableUponDestruction":    salvageableUponDestruction,
			"cryoGasRadius":                 cryoGasRadius,
			"cryoEffectDuration":            cryoEffectDuration,
			"gravitonVortexDuration":        gravitonVortexDuration,
			"warpCanisterCapacity":          warpCanisterCapacity,
			"emergencyWarpEvacuationTarget": emergencyWarpEvacuationTarget,
			"weaponPayloadType":             weaponPayloadType,
			"payloadConfig":                 payloadCfgObj,
			"wreckageProfile":               wreckProfileObj,
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(templatesMap)
}

func SaveTemplateHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Invalid request method", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	unitType := r.URL.Query().Get("type")
	if unitType == "" {
		http.Error(w, "Missing unit type parameter", http.StatusBadRequest)
		return
	}

	var req map[string]interface{}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	getFloat := func(key string) float64 {
		if v, ok := req[key].(float64); ok {
			return v
		}
		return 0
	}
	getInt := func(key string) int {
		if v, ok := req[key].(float64); ok {
			return int(v)
		}
		return 0
	}
	getBool := func(key string) bool {
		if v, ok := req[key].(bool); ok {
			return v
		}
		return false
	}

	query := `
		UPDATE unit_templates SET 
			weight_class = $1, vision_range = $2, aggro_range = $3, aggro_threat_weight = $4, retreat_morale_threshold = $5, squad_cohesion_leash_range = $6,
			shield_base = $7, hull_base = $8, quadrant_shielding_enabled = $9, quadrant_shield_pools_enabled = $10, quadrant_hull_pools_enabled = $11, 
			shield_regen_rate = $12, shield_recharge_delay_ticks = $13, directional_shield_arc = $14, armor_mitigation = $15, armor_hardness_rating = $16, ablative_plating_durability = $17,
			speed = $18, strafing_speed = $19, turn_rate = $20, angular_velocity = $21, lateral_thrust_power = $22, reverse_thrust_power = $23, drift_coefficient = $24, acceleration_curve = $25,
			dps = $26, max_cooldown = $27, projectile_range = $28, projectile_speed = $29, optimal_range = $30, max_range = $31, engagement_range_cap = $32, ammo_capacity = $33, initial_ordnance_capacity = $34, 
			turret_traverse_speed = $35, weapon_dispersion_bloom = $36, projectile_tracking_capability = $37, shield_penetration_factor = $38, sustained_fire_limit_seconds = $39, 
			barrel_cooling_duration_seconds = $40, burst_salvo_cooldown = $41, beam_raycast_duration = $42, max_thermal_capacity = $43, thermal_dissipation_rate = $44, power_grid_allocation_weight = $45,
			radar_cross_section = $46, sensor_resolution_tier = $47, jamming_susceptibility = $48, target_lock_time = $49, radar_immunity_active = $50, shield_gated_stealth_threshold = $51, 
			decloak_on_action_flag = $52, stealth_recovery_delay_seconds = $53,
			resource_harvesting_type = $54, requires_recon_telemetry = $55, requires_anchor_drone = $56, requires_recon_anchor = $57, port_docking_bay_status = $58, 
			starboard_deployment_bay_status = $59, salvageable_upon_destruction = $60, cryo_gas_radius = $61, cryo_effect_duration = $62, graviton_vortex_duration = $63, 
			warp_canister_capacity = $64, emergency_warp_evacuation_target = $65, sensor_range = $66,
			braking_thrust_power = $67, inertial_damping = $68
		WHERE unit_class = $69
	`

	_, err := db.Conn.Exec(query,
		getInt("weightClass"), getInt("visionRange"), getFloat("aggroRange"), getFloat("aggroThreatWeight"), getFloat("retreatMoraleThreshold"), getFloat("squadCohesionLeashRange"),
		getFloat("shieldBase"), getFloat("hullBase"), getBool("quadrantShieldingEnabled"), getBool("quadrantShieldPoolsEnabled"), getBool("quadrantHullPoolsEnabled"),
		getFloat("shieldRegenRate"), getInt("shieldRechargeDelayTicks"), getFloat("directionalShieldArc"), getFloat("armorMitigation"), getFloat("armorHardnessRating"), getFloat("ablativePlatingDurability"),
		getFloat("speed"), getFloat("strafingSpeed"), getFloat("turnRate"), getFloat("angularVelocity"), getFloat("lateralThrustPower"), getFloat("reverseThrustPower"), getFloat("driftCoefficient"), getFloat("accelerationCurve"),
		getFloat("dps"), getInt("maxCooldown"), getFloat("projectileRange"), getFloat("projectileSpeed"), getFloat("optimalRange"), getFloat("maxRange"), getFloat("engagementRangeCap"), getInt("ammoCapacity"), getInt("initialOrdnanceCapacity"),
		getFloat("turretTraverseSpeed"), getFloat("weaponDispersionBloom"), getFloat("projectileTrackingCapability"), getFloat("shieldPenetrationFactor"), getFloat("sustainedFireLimitSeconds"),
		getFloat("barrelCoolingDurationSeconds"), getFloat("burstSalvoCooldown"), getFloat("beamRaycastDuration"), getFloat("maxThermalCapacity"), getFloat("thermalDissipationRate"), getFloat("powerGridAllocationWeight"),
		getFloat("radarCrossSection"), getFloat("sensorResolutionTier"), getFloat("jammingSusceptibility"), getFloat("targetLockTime"), getBool("radarImmunityActive"), getFloat("shieldGatedStealthThreshold"),
		getBool("decloakOnActionFlag"), getFloat("stealthRecoveryDelaySeconds"),
		getInt("resourceHarvestingType"), getBool("requiresReconTelemetry"), getBool("requiresAnchorDrone"), getBool("requiresReconAnchor"), getBool("portDockingBayStatus"),
		getBool("starboardDeploymentBayStatus"), getBool("salvageableUponDestruction"), getFloat("cryoGasRadius"), getFloat("cryoEffectDuration"), getFloat("gravitonVortexDuration"),
		getInt("warpCanisterCapacity"), getBool("emergencyWarpEvacuationTarget"), getFloat("sensorRange"),
		getFloat("brakingThrustPower"), getFloat("inertialDamping"),
		unitType,
	)

	if err != nil {
		log.Printf("❌ SaveTemplateHandler Error: %v", err)
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	if payloadTypeVal, hasType := req["weaponPayloadType"].(string); hasType && payloadTypeVal != "" {
		if !models.ValidWeaponPayloadTypes[payloadTypeVal] {
			http.Error(w, "Invalid weaponPayloadType", http.StatusBadRequest)
			return
		}
		if _, err := db.Conn.Exec(`UPDATE unit_templates SET weapon_payload_type = $1 WHERE unit_class = $2`, payloadTypeVal, unitType); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
	}
	if payloadCfgVal, hasCfg := req["payloadConfig"]; hasCfg && payloadCfgVal != nil {
		if b, mErr := json.Marshal(payloadCfgVal); mErr == nil {
			if _, err := db.Conn.Exec(`UPDATE unit_templates SET payload_config = $1::jsonb WHERE unit_class = $2`, string(b), unitType); err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
		}
	}
	if wreckVal, hasWreck := req["wreckageProfile"]; hasWreck && wreckVal != nil {
		if b, mErr := json.Marshal(wreckVal); mErr == nil {
			if _, err := db.Conn.Exec(`UPDATE unit_templates SET wreckage_profile = $1::jsonb WHERE unit_class = $2`, string(b), unitType); err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
		}
	}

	if tmpl, exists := db.GetTemplate(unitType); exists {
		shieldBase := getFloat("shieldBase")
		hullBase := getFloat("hullBase")
		ammoCap := getInt("ammoCapacity")

		tmpl.WeightClass = getInt("weightClass")
		tmpl.VisionRange = getInt("visionRange")
		tmpl.SensorRange = getFloat("sensorRange")
		tmpl.AggroRange = getFloat("aggroRange")
		tmpl.RetreatMoraleThreshold = getFloat("retreatMoraleThreshold")
		tmpl.SquadCohesionLeashRange = getFloat("squadCohesionLeashRange")
		tmpl.ShieldBase = shieldBase
		tmpl.HullBase = hullBase
		tmpl.Shields = models.QuadrantStats{Front: shieldBase, Rear: shieldBase, Port: shieldBase, Starboard: shieldBase}
		tmpl.Hull = models.QuadrantStats{Front: hullBase, Rear: hullBase, Port: hullBase, Starboard: hullBase}
		tmpl.ShieldRegenRate = getFloat("shieldRegenRate")
		tmpl.ShieldRechargeDelayTicks = getInt("shieldRechargeDelayTicks")
		tmpl.ArmorMitigation = getFloat("armorMitigation")
		tmpl.Speed = getFloat("speed")
		tmpl.StrafingSpeed = getFloat("strafingSpeed")
		tmpl.TurnRate = getFloat("turnRate")
		tmpl.AngularVelocity = getFloat("angularVelocity")
		tmpl.LateralThrustPower = getFloat("lateralThrustPower")
		tmpl.ReverseThrustPower = getFloat("reverseThrustPower")
		tmpl.DriftCoefficient = getFloat("driftCoefficient")
		tmpl.AccelerationCurve = getFloat("accelerationCurve")
		tmpl.BrakingThrustPower = getFloat("brakingThrustPower")
		tmpl.InertialDamping = getFloat("inertialDamping")
		tmpl.DPS = getFloat("dps")
		tmpl.MaxCooldown = getInt("maxCooldown")
		tmpl.ProjectileRange = getFloat("projectileRange")
		tmpl.ProjectileSpeed = getFloat("projectileSpeed")
		tmpl.OptimalRange = getFloat("optimalRange")
		tmpl.MaxRange = getFloat("maxRange")
		tmpl.EngagementRangeCap = getFloat("engagementRangeCap")
		tmpl.MaxThermalCapacity = getFloat("maxThermalCapacity")
		tmpl.MaxAmmoCapacity = ammoCap
		tmpl.CurrentAmmo = ammoCap
		tmpl.RadarImmunityActive = getBool("radarImmunityActive")
		tmpl.StealthTimer = getFloat("stealthRecoveryDelaySeconds")
		tmpl.ResourceHarvestingType = getInt("resourceHarvestingType")
		tmpl.WarpCanisterCapacity = getInt("warpCanisterCapacity")
		tmpl.PortDockingBayStatus = getBool("portDockingBayStatus")
		tmpl.StarboardDeploymentBayStatus = getBool("starboardDeploymentBayStatus")
		tmpl.SalvageableUponDestruction = getBool("salvageableUponDestruction")
		tmpl.RequiresReconTelemetry = getBool("requiresReconTelemetry")

		db.SetTemplate(unitType, tmpl)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]bool{"success": true})
}
