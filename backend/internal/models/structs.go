package models

type Vector2D struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type QuadrantStats struct {
	Front     float64 `json:"front"`
	Rear      float64 `json:"rear"`
	Port      float64 `json:"port"`
	Starboard float64 `json:"starboard"`
}

// ValidWeaponPayloadTypes enumerates allowed hardware payload categories in unit_templates & spa_unit_configs.
var ValidWeaponPayloadTypes = map[string]bool{
	"none":                    true,
	// Legacy short categories
	"kinetic":                 true,
	"laser":                   true,
	"ion":                     true,
	"torpedo":                 true,
	"cryo":                    true,
	"graviton":                true,
	"repair":                  true,
	"missile":                 true,
	"beam":                    true,
	// Granular SPA weapon payload types (1:1 with frontend SPA_WEAPON_PAYLOAD_TYPES)
	"kinetic_laser":           true,
	"kinetic_rotary":          true,
	"ion_pulse":               true,
	"railgun_slug":            true,
	"torpedo_explosive":       true,
	"cryo_flak_shell":         true,
	"graviton_mine":           true,
	"heavy_artillery":         true,
	"beam_raycast":            true,
	"sabotage_pulse":          true,
	"repair_nanite_beam":      true,
	"umbrella_shield_emitter": true,
	"extraction_beam":         true,
	"resupply_tether":         true,
}

// FleetUnit represents a master unit template row hydrated from unit_templates
// and surfaced to the SPA Admin Units Editor.
type FleetUnit struct {
	Type                         string        `json:"type"`
	AIState                      string        `json:"aiState"`
	WeightClass                  int           `json:"weightClass"`
	VisionRange                  int           `json:"visionRange"`
	SensorRange                  float64       `json:"sensorRange"`
	AggroRange                   float64       `json:"aggroRange"`
	RetreatMoraleThreshold       float64       `json:"retreatMoraleThreshold"`
	SquadCohesionLeashRange      float64       `json:"squadCohesionLeashRange"`
	Shields                      QuadrantStats `json:"shields"`
	Hull                         QuadrantStats `json:"hull"`
	ShieldBase                   float64       `json:"shieldBase"`
	HullBase                     float64       `json:"hullBase"`
	ShieldRegenRate              float64       `json:"shieldRegenRate"`
	ShieldRechargeDelayTicks     int           `json:"shieldRechargeDelayTicks"`
	ArmorMitigation              float64       `json:"armorMitigation"`
	Speed                        float64       `json:"speed"`
	StrafingSpeed                float64       `json:"strafingSpeed"`
	TurnRate                     float64       `json:"turnRate"`
	AngularVelocity              float64       `json:"angularVelocity"`
	LateralThrustPower           float64       `json:"lateralThrustPower"`
	ReverseThrustPower           float64       `json:"reverseThrustPower"`
	DriftCoefficient             float64       `json:"driftCoefficient"`
	AccelerationCurve            float64       `json:"accelerationCurve"`
	BrakingThrustPower           float64       `json:"brakingThrustPower"`
	InertialDamping              float64       `json:"inertialDamping"`
	DPS                          float64       `json:"dps"`
	MaxCooldown                  int           `json:"maxCooldown"`
	ProjectileRange              float64       `json:"projectileRange"`
	ProjectileSpeed              float64       `json:"projectileSpeed"`
	OptimalRange                 float64       `json:"optimalRange"`
	MaxRange                     float64       `json:"maxRange"`
	EngagementRangeCap           float64       `json:"engagementRangeCap"`
	MaxAmmoCapacity              int           `json:"maxAmmoCapacity"`
	CurrentAmmo                  int           `json:"currentAmmo"`
	MaxThermalCapacity           float64       `json:"maxThermalCapacity"`
	CurrentThermal               float64       `json:"currentThermal"`
	RadarImmunityActive          bool          `json:"radarImmunityActive"`
	StealthTimer                 float64       `json:"stealthTimer"`
	ResourceHarvestingType       int           `json:"resourceHarvestingType"`
	WarpCanisterCapacity         int           `json:"warpCanisterCapacity"`
	PortDockingBayStatus         bool          `json:"portDockingBayStatus"`
	StarboardDeploymentBayStatus bool          `json:"starboardDeploymentBayStatus"`
	SalvageableUponDestruction   bool          `json:"salvageableUponDestruction"`
	RequiresReconTelemetry       bool          `json:"requiresReconTelemetry"`
}
