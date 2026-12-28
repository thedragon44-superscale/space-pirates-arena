package spacePiratesArena

import (
	"math"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// resolvePracticeWavePresetLocked resolves a preset_id against PostgreSQL-backed
// spa_ai_commanders (LoreAICache) and spa_ai_presets (SPACache) without any hardcoded waves.
// Returns the flattened list of unit classes (clamped to 1..20) and optional AI commander ID.
func (r *ArenaRoom) resolvePracticeWavePresetLocked(presetID string) ([]string, int) {
	key := strings.TrimSpace(presetID)
	if key == "" {
		return nil, 0
	}

	// 1. Check spa_ai_commanders (supports "commander:<id>", "<id>", or exact/case-insensitive name/callsign)
	lore := db.SnapshotLoreAI(false)
	cmdNumID := 0
	if strings.HasPrefix(strings.ToLower(key), "commander:") {
		if id, err := strconv.Atoi(strings.TrimSpace(key[len("commander:"):])); err == nil && id > 0 {
			cmdNumID = id
		}
	} else if id, err := strconv.Atoi(key); err == nil && id > 0 {
		cmdNumID = id
	}

	for _, cmd := range lore.Commanders {
		if !cmd.IsEnabled {
			continue
		}
		matched := (cmdNumID > 0 && cmd.CommanderID == cmdNumID) ||
			strings.EqualFold(cmd.Name, key) ||
			(cmd.Callsign != "" && strings.EqualFold(cmd.Callsign, key))
		if !matched {
			continue
		}
		units := make([]string, 0, 20)
		for _, sq := range cmd.Squads {
			for _, cls := range sq.Units {
				if resolved := r.resolvePracticeUnitClassLocked(cls); resolved != "" {
					units = append(units, resolved)
					if len(units) >= 20 {
						return units, cmd.CommanderID
					}
				}
			}
		}
		if len(units) == 0 {
			for _, cls := range cmd.IndividualUnits {
				if resolved := r.resolvePracticeUnitClassLocked(cls); resolved != "" {
					units = append(units, resolved)
					if len(units) >= 20 {
						return units, cmd.CommanderID
					}
				}
			}
		}
		if len(units) > 0 {
			return units, cmd.CommanderID
		}
	}

	// 2. Check spa_ai_presets (supports "preset:<key>", "<key>", or display name)
	presetKey := key
	if strings.HasPrefix(strings.ToLower(presetKey), "preset:") {
		presetKey = strings.TrimSpace(presetKey[len("preset:"):])
	}
	for _, p := range r.config.AIPresets {
		if !p.IsEnabled {
			continue
		}
		if !strings.EqualFold(p.PresetKey, presetKey) && !strings.EqualFold(p.DisplayName, presetKey) {
			continue
		}
		units := make([]string, 0, 20)
		for _, sq := range p.Squads {
			for _, cls := range sq.Units {
				if resolved := r.resolvePracticeUnitClassLocked(cls); resolved != "" {
					units = append(units, resolved)
					if len(units) >= 20 {
						return units, 0
					}
				}
			}
		}
		if len(units) == 0 {
			for _, cls := range p.IndividualUnits {
				if resolved := r.resolvePracticeUnitClassLocked(cls); resolved != "" {
					units = append(units, resolved)
					if len(units) >= 20 {
						return units, 0
					}
				}
			}
		}
		if len(units) > 0 {
			return units, 0
		}
	}

	return nil, 0
}

// playerFocusPointLocked returns the controlled entity's position, or the centroid of living
// friendly ships, falling back to Seat 0's spawn anchor.
func (r *ArenaRoom) playerFocusPointLocked() Vec2 {
	if r.practice != nil && r.practice.ControlledEntityID != 0 {
		for _, u := range r.units {
			if u != nil && !u.IsDestroyed && u.SeatIndex == practicePlayerSeat && u.SeqID == r.practice.ControlledEntityID {
				return u.Pos
			}
		}
	}
	var sx, sy float64
	n := 0
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == practicePlayerSeat {
			sx += u.Pos.X
			sy += u.Pos.Y
			n++
		}
	}
	if n > 0 {
		return Vec2{X: sx / float64(n), Y: sy / float64(n)}
	}
	if r.seats[practicePlayerSeat].HasSpawnPos {
		return r.seats[practicePlayerSeat].SpawnPos
	}
	return Vec2{X: r.world.ArenaWidth * 0.5, Y: r.world.ArenaHeight * 0.5}
}

// spawnPracticeWaveLocked spawns 1..20 hostile Practice units using either a DB preset_id
// or custom PracticeWaveSpec (EDGE / SURROUND / FIXED_POINT + PASSIVE_DUMMY / PATROL / AGGRESSIVE).
func (r *ArenaRoom) spawnPracticeWaveLocked(spec *PracticeWaveSpec) int {
	if !r.IsPracticeModeLocked() || spec == nil {
		return 0
	}
	ps := r.ensurePracticeStateLocked()
	specCopy := *spec
	if specCopy.Count < 1 {
		specCopy.Count = 1
	} else if specCopy.Count > 20 {
		specCopy.Count = 20
	}
	ps.LastWave = &specCopy
	ps.WaveLoopRespawnTick = 0

	var unitClasses []string
	var commanderID int
	if strings.TrimSpace(specCopy.PresetID) != "" {
		unitClasses, commanderID = r.resolvePracticeWavePresetLocked(specCopy.PresetID)
		if len(unitClasses) > 0 && spec.Count > 0 {
			target := int(specCopy.Count)
			if target < len(unitClasses) {
				unitClasses = unitClasses[:target]
			}
		}
	}
	if len(unitClasses) == 0 {
		cls := r.resolvePracticeUnitClassLocked(specCopy.UnitTemplateID)
		if cls == "" {
			return 0
		}
		unitClasses = make([]string, int(specCopy.Count))
		for i := range unitClasses {
			unitClasses[i] = cls
		}
	}

	if commanderID > 0 {
		r.seats[practiceEnemySeat].AICommanderID = commanderID
	}

	arenaW, arenaH := r.world.ArenaWidth, r.world.ArenaHeight
	if arenaW <= 0 {
		arenaW = 3200
	}
	if arenaH <= 0 {
		arenaH = 1800
	}
	focus := r.playerFocusPointLocked()
	n := len(unitClasses)
	runtimeSquadID := r.nextRuntimeGroupID()
	spawnedCount := 0

	for i, cls := range unitClasses {
		var rawPos Vec2
		switch specCopy.SpawnPattern {
		case SpacePiratesArena.PracticeSpawnPatternSURROUND:
			ang := (2.0 * math.Pi * float64(i)) / float64(n)
			radius := 480.0 + float64(i%2)*85.0
			rawPos = Vec2{
				X: clampFloat(focus.X+math.Cos(ang)*radius, 110.0, arenaW-110.0),
				Y: clampFloat(focus.Y+math.Sin(ang)*radius, 110.0, arenaH-110.0),
			}
		case SpacePiratesArena.PracticeSpawnPatternFIXED_POINT:
			fx := float64(specCopy.SpawnX)
			fy := float64(specCopy.SpawnY)
			if fx <= 0 && fy <= 0 {
				fx = arenaW * 0.72
				fy = arenaH * 0.5
			}
			ring := 0.0
			ang := 0.0
			if i > 0 {
				ring = 64.0 + float64((i-1)/6)*68.0
				ang = (2.0 * math.Pi * float64((i-1)%6)) / 6.0
			}
			rawPos = Vec2{
				X: clampFloat(fx+math.Cos(ang)*ring, 100.0, arenaW-100.0),
				Y: clampFloat(fy+math.Sin(ang)*ring, 100.0, arenaH-100.0),
			}
		default: // EDGE: far side opposite player focus
			edgeX := arenaW - 140.0
			if focus.X > arenaW*0.6 {
				edgeX = 140.0
			}
			span := math.Min(arenaH-260.0, float64(n)*76.0)
			yStart := clampFloat(focus.Y-span*0.5, 130.0, arenaH-130.0-span)
			stepY := 0.0
			if n > 1 {
				stepY = span / float64(n-1)
			}
			rawPos = Vec2{
				X: edgeX + float64(i%2)*(-52.0),
				Y: clampFloat(yStart+float64(i)*stepY, 120.0, arenaH-120.0),
			}
		}

		pos := r.findNearestSafeSpawnPointLocked(rawPos, 36.0, 96.0, 24.0)
		u := r.spawnUnitLocked(practiceEnemySeat, cls, pos, runtimeSquadID, 1, i == 0, "line", "nearest_threat", i)
		if u == nil {
			continue
		}
		u.PracticeEnemyAI = specCopy.AIState
		u.PracticeSlotIdx = -1
		u.PracticeSpawnPos = pos
		u.PracticeFirstHitTick = 0
		u.Angle = math.Atan2(focus.Y-pos.Y, focus.X-pos.X)

		if len(r.config.PilotCatalog.DoctrinesByID) > 0 || len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0 {
			HydrateSoloEnsignBrain(u, &r.config.PilotCatalog, 0)
		}
		if ps.AIFrozen || specCopy.AIState == SpacePiratesArena.PracticeEnemyAIStatePASSIVE_DUMMY {
			u.Vel = Vec2{}
			u.IsFiring = false
			if ps.AIFrozen {
				u.AIState = "FROZEN"
			} else {
				u.AIState = "DUMMY"
			}
		}
		spawnedCount++
	}

	ps.ActiveEnemyCount += uint16(spawnedCount)
	r.stateDirty = true
	return spawnedCount
}

// clearPracticeEnemiesLocked removes all hostile Practice entities and enemy projectiles.
func (r *ArenaRoom) clearPracticeEnemiesLocked() {
	if !r.IsPracticeModeLocked() {
		return
	}
	for id, u := range r.units {
		if u != nil && u.SeatIndex == practiceEnemySeat {
			delete(r.units, id)
		}
	}
	aliveProjs := r.projectiles[:0]
	for _, p := range r.projectiles {
		if p != nil && p.SeatIndex != practiceEnemySeat {
			aliveProjs = append(aliveProjs, p)
		}
	}
	r.projectiles = aliveProjs

	if r.world != nil && len(r.world.CryoClouds) > 0 {
		aliveClouds := r.world.CryoClouds[:0]
		for _, cl := range r.world.CryoClouds {
			if cl != nil && cl.SeatIndex != practiceEnemySeat {
				aliveClouds = append(aliveClouds, cl)
			}
		}
		r.world.CryoClouds = aliveClouds
	}

	if r.practice != nil {
		r.practice.ActiveEnemyCount = 0
		r.practice.WaveLoopRespawnTick = 0
	}
	r.stateDirty = true
}

// stepPracticeEnemyUnitAI handles Practice-only enemy overrides (Frozen, Passive Dummy, Patrol).
// Returns true when handled (caller skips normal combat AI); returns false for AGGRESSIVE enemies.
func stepPracticeEnemyUnitAI(u *Unit, aiFrozen bool, world *WorldState, tuning models.SPATuningConfig, currentTick uint64) bool {
	if u == nil || u.SeatIndex != practiceEnemySeat {
		return false
	}
	if aiFrozen {
		u.Vel = Vec2{}
		u.IsFiring = false
		u.AIState = "FROZEN"
		return true
	}
	switch u.PracticeEnemyAI {
	case SpacePiratesArena.PracticeEnemyAIStatePASSIVE_DUMMY:
		u.Vel = Vec2{}
		u.IsFiring = false
		u.AIState = "DUMMY"
		return true

	case SpacePiratesArena.PracticeEnemyAIStatePATROL:
		u.IsFiring = false
		u.AIState = "PATROL"
		anchor := u.PracticeSpawnPos
		if anchor.X == 0 && anchor.Y == 0 {
			anchor = u.Pos
			u.PracticeSpawnPos = anchor
		}
		effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning) * 0.65
		if effSpeed <= 0 {
			u.Vel = Vec2{}
			return true
		}
		phase := float64(currentTick)*0.015 + float64(u.SeqID%12)*0.52
		patrolR := 170.0
		targetX := clampFloat(anchor.X+math.Cos(phase)*patrolR, 96.0, world.ArenaWidth-96.0)
		targetY := clampFloat(anchor.Y+math.Sin(phase)*patrolR, 96.0, world.ArenaHeight-96.0)
		dx := targetX - u.Pos.X
		dy := targetY - u.Pos.Y
		dist := math.Hypot(dx, dy)
		if dist > 6.0 {
			desiredAng := math.Atan2(dy, dx)
			turnRate := u.TurnRate
			if turnRate <= 0 {
				turnRate = 0.08
			}
			u.Angle = rotateTowards(u.Angle, desiredAng, turnRate)
			spd := effSpeed
			if dist < 60.0 {
				spd *= dist / 60.0
			}
			u.Vel.X += (math.Cos(u.Angle)*spd - u.Vel.X) * 0.14
			u.Vel.Y += (math.Sin(u.Angle)*spd - u.Vel.Y) * 0.14
		} else {
			u.Vel.X *= 0.85
			u.Vel.Y *= 0.85
		}
		clampUnitPos(u, world)
		return true

	default:
		// PracticeEnemyAIStateAGGRESSIVE -> run live 60Hz combat AI
		return false
	}
}

// --- ROLLING 5-SECOND TELEMETRY RING ---

func (r *ArenaRoom) advancePracticeTelemetryRingLocked() {
	ps := r.practice
	if ps == nil {
		return
	}
	if ps.LastRingTick == 0 {
		ps.LastRingTick = r.tick
		return
	}
	if r.tick <= ps.LastRingTick {
		return
	}
	delta := r.tick - ps.LastRingTick
	if delta >= practiceTelemetryWindowTicks {
		clear(ps.DmgDealtRing[:])
		clear(ps.DmgTakenRing[:])
	} else {
		for t := ps.LastRingTick + 1; t <= r.tick; t++ {
			idx := t % practiceTelemetryWindowTicks
			ps.DmgDealtRing[idx] = 0
			ps.DmgTakenRing[idx] = 0
		}
	}
	ps.LastRingTick = r.tick
}

// PracticeRecordShotFiredLocked increments player shot tally for hit_accuracy_pct.
func (r *ArenaRoom) PracticeRecordShotFiredLocked(shooterSeat int8) {
	if !r.IsPracticeModeLocked() || r.practice == nil || shooterSeat != practicePlayerSeat {
		return
	}
	r.practice.ShotsFired++
}

// PracticeRecordDamageLocked updates rolling 5s DPS dealt/taken, hit accuracy, and per-enemy TTK start tick.
func (r *ArenaRoom) PracticeRecordDamageLocked(attackerSeat, victimSeat int8, victim *Unit, rawDamage float64, fromProjectile bool) {
	if !r.IsPracticeModeLocked() || r.practice == nil || rawDamage <= 0 {
		return
	}
	r.advancePracticeTelemetryRingLocked()
	idx := r.tick % practiceTelemetryWindowTicks
	if attackerSeat == practicePlayerSeat && victimSeat == practiceEnemySeat {
		r.practice.DmgDealtRing[idx] += rawDamage
		if fromProjectile {
			r.practice.ShotsHit++
		}
		if victim != nil && victim.PracticeFirstHitTick == 0 {
			victim.PracticeFirstHitTick = r.tick
		}
	} else if attackerSeat == practiceEnemySeat && victimSeat == practicePlayerSeat {
		r.practice.DmgTakenRing[idx] += rawDamage
	}
}
