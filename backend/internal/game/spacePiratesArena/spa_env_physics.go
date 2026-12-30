package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/game/envphysics"
	"space-pirates-arena-server/internal/mathutil"
)

// ApplyDamage routes incoming damage to either a single unified pool (Corner Base) or directional quadrants (ships).
// Returns true if the unit is destroyed by this hit.
func ApplyDamage(u *Unit, sourcePos Vec2, damage float64, currentTick uint64) bool {
	destroyed, _ := ApplyDamageDetailed(u, sourcePos, damage, currentTick)
	return destroyed
}

// ApplyDamageDetailed routes incoming damage and also reports whether a directional quadrant shield broke on this hit.
func ApplyDamageDetailed(u *Unit, sourcePos Vec2, damage float64, currentTick uint64) (destroyed bool, quadrantShieldBroken bool) {
	return ApplyDamageWithPenetration(u, sourcePos, damage, 0, currentTick)
}

// applyHullOverflow absorbs raw hull overflow through sacrificial ablative plating first,
// then applies fractional ArmorMitigation [0..0.95] and flat ArmorHardnessRating resistance.
func applyHullOverflow(u *Unit, hullOverflow, armorMit, hardness float64) float64 {
	if hullOverflow <= 0 {
		return 0
	}
	if u.AblativeRemaining > 0 {
		if u.AblativeRemaining >= hullOverflow {
			u.AblativeRemaining -= hullOverflow
			return 0
		}
		hullOverflow -= u.AblativeRemaining
		u.AblativeRemaining = 0
	}
	hullDmg := hullOverflow * (1.0 - armorMit)
	if hullDmg > 0 && hardness > 0 {
		hullDmg -= hardness
		if hullDmg < 1.0 {
			hullDmg = 1.0
		}
	}
	return hullDmg
}

// DamageOptions configures per-hit penetration, armor hardness bypass, and shield drain scaling.
type DamageOptions struct {
	ShieldPenetration   float64
	ArmorHardnessBypass float64
	ShieldDrainMult     float64
}

// ApplyDamageWithPenetration routes incoming damage with optional shield penetration [0..1]
// and applies the target unit's AblativePlating, ArmorMitigation [0..0.95], and ArmorHardnessRating.
func ApplyDamageWithPenetration(u *Unit, sourcePos Vec2, damage float64, shieldPenetration float64, currentTick uint64) (destroyed bool, quadrantShieldBroken bool) {
	return ApplyDamageWithOptions(u, sourcePos, damage, DamageOptions{ShieldPenetration: shieldPenetration}, currentTick)
}

// ApplyDamageWithOptions routes incoming damage with full payload modifiers (shield drain multiplier,
// active armor shred debuff, and armor hardness bypass) without heap allocations.
func ApplyDamageWithOptions(u *Unit, sourcePos Vec2, damage float64, opts DamageOptions, currentTick uint64) (destroyed bool, shieldBroken bool) {
	if u == nil || u.IsDestroyed || damage <= 0 {
		return false, false
	}
	if u.Brain.Hydrated {
		dmgScale := clampFloat(1.0+u.Brain.DamageTakenMult+u.Brain.TempDamageTakenMult, 0.15, 2.5)
		damage *= dmgScale
	}
	u.LastDamagedTick = currentTick

	pen := clampFloat(opts.ShieldPenetration, 0, 1)
	armorMit := clampFloat(u.ExtendedStats.ArmorMitigation, 0, 0.95)
	if u.ArmorShredTicks > 0 && u.ArmorShredPct > 0 {
		shred := clampFloat(u.ArmorShredPct, 0, 0.50)
		armorMit = clampFloat(armorMit-shred, 0, 0.95)
	}
	hardnessBypass := clampFloat(opts.ArmorHardnessBypass, 0, 1)
	hardness := math.Max(0, u.ExtendedStats.ArmorHardnessRating) * (1.0 - hardnessBypass)
	shieldMult := opts.ShieldDrainMult
	if shieldMult <= 0 {
		shieldMult = 1.0
	}

	shieldDmg := damage * (1.0 - pen)
	directHullDmg := damage * pen

	// Unified Shield + Unified Hull Pool (Corner Command Base / Flagship — NO Quadrants)
	if u.UnifiedVitals {
		hullOverflow := directHullDmg
		if u.UnifiedShield > 0 && shieldDmg > 0 {
			effShieldDmg := shieldDmg * shieldMult
			if u.UnifiedShield > effShieldDmg {
				u.UnifiedShield -= effShieldDmg
			} else {
				absorbedBase := u.UnifiedShield / shieldMult
				hullOverflow += math.Max(0, shieldDmg-absorbedBase)
				u.UnifiedShield = 0
				shieldBroken = true
			}
		} else {
			hullOverflow += shieldDmg
		}
		if hullOverflow > 0 {
			u.UnifiedHull -= applyHullOverflow(u, hullOverflow, armorMit, hardness)
			if u.UnifiedHull <= 0 {
				u.UnifiedHull = 0
				u.IsDestroyed = true
				return true, shieldBroken
			}
		}
		return false, shieldBroken
	}

	// Standard 4-Quadrant Shield + Hull Pool for mobile ships
	relAngle := normalizeAngle(math.Atan2(sourcePos.Y-u.Pos.Y, sourcePos.X-u.Pos.X) - u.Angle)
	var shieldPtr, hullPtr *float64
	switch {
	case relAngle >= -math.Pi/4 && relAngle <= math.Pi/4:
		shieldPtr, hullPtr = &u.Shields.Front, &u.Hull.Front
	case relAngle > math.Pi/4 && relAngle < 3*math.Pi/4:
		shieldPtr, hullPtr = &u.Shields.Starboard, &u.Hull.Starboard
	case relAngle < -math.Pi/4 && relAngle > -3*math.Pi/4:
		shieldPtr, hullPtr = &u.Shields.Port, &u.Hull.Port
	default:
		shieldPtr, hullPtr = &u.Shields.Rear, &u.Hull.Rear
	}

	hullOverflow := directHullDmg
	if *shieldPtr > 0 && shieldDmg > 0 {
		effShieldDmg := shieldDmg * shieldMult
		if *shieldPtr > effShieldDmg {
			*shieldPtr -= effShieldDmg
		} else {
			absorbedBase := *shieldPtr / shieldMult
			hullOverflow += math.Max(0, shieldDmg-absorbedBase)
			*shieldPtr = 0
			shieldBroken = true
		}
	} else {
		hullOverflow += shieldDmg
	}
	if hullOverflow > 0 {
		*hullPtr -= applyHullOverflow(u, hullOverflow, armorMit, hardness)
		if *hullPtr <= 0 {
			*hullPtr = 0
			u.IsDestroyed = true
			return true, shieldBroken
		}
	}
	return false, shieldBroken
}

// StepUnitEnvPhysics applies shared envphysics hazards, nebula stealth, gravity, and collisions to an Arena unit.
func StepUnitEnvPhysics(u *Unit, world *WorldState, currentTick uint64) bool {
	if u == nil || u.IsDestroyed || world == nil || world.Env == nil {
		return false
	}
	if u.IsBase {
		// Command Bases & mobile Flagships are immune to environmental hazard instant-kills/DoT/stealth;
		// mobile Flagships (Speed > 0) still resolve solid-obstacle contact cleanly so they never clip through rocks.
		u.EnvDragScale = 1.0
		u.EnvAccel = Vec2{}
		u.IsStealthed = false
		if u.Speed > 0 {
			shipR := UnitHitboxRadius(u)
			for _, obj := range world.Env.Objects {
				if obj == nil || obj.ObjectType == "gas_giant" || obj.ObjectType == "nebula_field" {
					continue
				}
				broadR := obj.BoundingRadius + shipR + 12.0
				dxObj := u.Pos.X - obj.Center.X
				dyObj := u.Pos.Y - obj.Center.Y
				if dxObj*dxObj+dyObj*dyObj > broadR*broadR {
					continue
				}
				for _, c := range obj.Components {
					if c == nil || (!envphysics.IsSolidBlockingComponent(c.Kind) && c.Kind != "rift_core") {
						continue
					}
					minD := c.Radius + shipR
					dx := u.Pos.X - c.Pos.X
					dy := u.Pos.Y - c.Pos.Y
					d2 := dx*dx + dy*dy
					if d2 >= minD*minD || d2 < 1e-4 {
						continue
					}
					d := math.Sqrt(d2)
					nx, ny := dx/d, dy/d
					overlap := minD - d
					u.Pos.X += nx * overlap
					u.Pos.Y += ny * overlap
					dot := u.Vel.X*nx + u.Vel.Y*ny
					if dot < 0 {
						u.Vel.X -= dot * nx
						u.Vel.Y -= dot * ny
					}
				}
			}
		}
		return false
	}

	st := envphysics.UnitState{
		UnitType:    u.UnitType,
		WeightClass: u.WeightClass,
		Pos:         envphysics.Vec2{X: u.Pos.X, Y: u.Pos.Y},
		Vel:         envphysics.Vec2{X: u.Vel.X, Y: u.Vel.Y},
		Radius:      UnitHitboxRadius(u),
	}
	envphysics.StepUnit(&st, world.Env)

	u.Pos.X = st.Pos.X
	u.Pos.Y = st.Pos.Y
	u.Vel.X = st.Vel.X
	u.Vel.Y = st.Vel.Y
	stealthed := st.IsStealthed
	if u.ExtendedStats.ShieldGatedStealthThreshold > 0 && averageShieldRatio(u) >= u.ExtendedStats.ShieldGatedStealthThreshold {
		stealthed = true
	}
	if currentTick < u.DecloakedUntilTick {
		stealthed = false
	}
	if u.IsBase {
		stealthed = false
	}
	u.IsStealthed = stealthed
	u.EnvDragScale = st.DragScale
	u.EnvAccel = Vec2{X: st.Accel.X, Y: st.Accel.Y}

	if st.InstantKill {
		u.IsDestroyed = true
		return true
	}
	if st.ShieldDrain > 0 {
		if u.UnifiedVitals {
			u.UnifiedShield = math.Max(0, u.UnifiedShield-st.ShieldDrain)
		} else {
			u.Shields.Front = math.Max(0, u.Shields.Front-st.ShieldDrain)
			u.Shields.Rear = math.Max(0, u.Shields.Rear-st.ShieldDrain*0.5)
			u.Shields.Port = math.Max(0, u.Shields.Port-st.ShieldDrain*0.5)
			u.Shields.Starboard = math.Max(0, u.Shields.Starboard-st.ShieldDrain*0.5)
		}
		u.LastDamagedTick = currentTick
	}
	if st.DamageAmount > 0 {
		if ApplyDamage(u, Vec2{X: st.DamageSource.X, Y: st.DamageSource.Y}, st.DamageAmount, currentTick) {
			return true
		}
	}
	return false
}

// ApplyProjectileEnvPhysicsSwept handles continuous swept obstacle blocking and Singularity Rift refraction.
func ApplyProjectileEnvPhysicsSwept(prevPos Vec2, p *Projectile, world *WorldState) (bool, float64, Vec2) {
	if p == nil || world == nil || world.Env == nil {
		return false, 1.0, Vec2{}
	}
	vel := envphysics.Vec2{X: p.Vel.X, Y: p.Vel.Y}
	blocked, hitT, hitPos := envphysics.StepProjectileSwept(
		envphysics.Vec2{X: prevPos.X, Y: prevPos.Y},
		envphysics.Vec2{X: p.Pos.X, Y: p.Pos.Y},
		&vel,
		&p.RefractedBy,
		world.Env,
	)
	p.Vel.X = vel.X
	p.Vel.Y = vel.Y
	return blocked, hitT, Vec2{X: hitPos.X, Y: hitPos.Y}
}

func isUnitImmuneGasDeep(u *Unit) bool {
	return u != nil && (u.ImmuneGasDeep || u.UnitType == "plasma_skimmer")
}

func isUnitImmuneRiftCore(u *Unit) bool {
	return u != nil && (u.ImmuneRiftCore || u.UnitType == "grav_extractor")
}

// ComputeHazardAvoidanceVector steers Arena ships away from lethal Gas Giant Cores, Comets, and Rift Cores.
// Uses object-type filtering and broad-phase squared-distance culling to stay O(1) for non-hazard objects.
func ComputeHazardAvoidanceVector(u *Unit, world *WorldState) (Vec2, bool) {
	if u == nil || world == nil || world.Env == nil {
		return Vec2{}, false
	}
	shipR := UnitHitboxRadius(u)
	var ax, ay float64
	urgent := false
	for _, obj := range world.Env.Objects {
		if obj.ObjectType != "gas_giant" && obj.ObjectType != "comet" && obj.ObjectType != "singularity_rift" {
			continue
		}
		// Sidestep fast-moving comets perpendicular to their trajectory before impact
		if obj.ObjectType == "comet" {
			spd := math.Hypot(obj.Vel.X, obj.Vel.Y)
			if spd > 0.5 {
				relX := u.Pos.X - obj.Center.X
				relY := u.Pos.Y - obj.Center.Y
				fwd := (relX*obj.Vel.X + relY*obj.Vel.Y) / spd
				if fwd > -30 && fwd < 420+shipR {
					perp := (relX*(-obj.Vel.Y) + relY*obj.Vel.X) / spd
					corridor := obj.BoundingRadius + shipR + 75.0
					if math.Abs(perp) < corridor {
						side := 1.0
						if perp < 0 {
							side = -1.0
						}
						weight := (corridor - math.Abs(perp)) / corridor
						ax += (-obj.Vel.Y / spd) * side * (1.8 + 1.4*weight)
						ay += (obj.Vel.X / spd) * side * (1.8 + 1.4*weight)
						urgent = true
					}
				}
			}
		}
		broadR := obj.BoundingRadius + shipR + 120.0
		odx := u.Pos.X - obj.Center.X
		ody := u.Pos.Y - obj.Center.Y
		if odx*odx+ody*ody > broadR*broadR {
			continue
		}
		for i := range obj.Components {
			c := obj.Components[i]
			var safe, mult float64
			isGasDeep := false
			switch c.Kind {
			case "gas_core", "comet_core":
				safe = c.Radius + shipR + 85.0
				mult = 3.0
			case "gas_deep":
				if isUnitImmuneGasDeep(u) {
					continue
				}
				safe = c.Radius + shipR + 28.0
				mult = 1.5
				isGasDeep = true
			case "rift_core":
				if isUnitImmuneRiftCore(u) {
					continue
				}
				safe = c.Radius + shipR + 55.0
				mult = 2.0
			default:
				continue
			}

			dx := u.Pos.X - c.Pos.X
			dy := u.Pos.Y - c.Pos.Y
			distSq := dx*dx + dy*dy
			if distSq >= safe*safe {
				continue
			}
			var dist float64
			if distSq < 1e-4 {
				dx, dy, dist = 1, 0, 1
			} else {
				dist = math.Sqrt(distSq)
			}
			weight := (safe - dist) / safe
			ax += (dx / dist) * weight * mult
			ay += (dy / dist) * weight * mult
			if !isGasDeep || dist < c.Radius+shipR*0.5 {
				urgent = true
			}
		}
	}
	return Vec2{X: ax, Y: ay}, urgent
}

func normalizeAngle(a float64) float64 {
	for a > math.Pi {
		a -= 2 * math.Pi
	}
	for a < -math.Pi {
		a += 2 * math.Pi
	}
	return a
}

func rotateTowards(current, target, maxStep float64) float64 {
	diff := normalizeAngle(target - current)
	if math.Abs(diff) <= maxStep {
		return target
	}
	if diff > 0 {
		return normalizeAngle(current + maxStep)
	}
	return normalizeAngle(current - maxStep)
}

func clampFloat(v, lo, hi float64) float64 {
	return mathutil.ClampFloat(v, lo, hi)
}
