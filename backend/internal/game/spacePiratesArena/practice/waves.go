package practice

import (
	"math"
	"sort"
	"strconv"
	"strings"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// WaveSpec is the parsed Go representation of a Practice Mode enemy wave specification.
type WaveSpec struct {
	PresetID       string
	UnitTemplateID string
	Count          uint8
	SpawnPattern   SpacePiratesArena.PracticeSpawnPattern
	AIState        SpacePiratesArena.PracticeEnemyAIState
	SpawnX         float32
	SpawnY         float32
}

// WaveUnitSpec describes one unit class and quantity inside a custom or preset wave.
type WaveUnitSpec struct {
	UnitClass string
	Count     int
}

// WavePreset is a resolved, bounded list of enemy unit classes and optional AI commander ID.
type WavePreset struct {
	PresetID    string
	CommanderID int
	Units       []WaveUnitSpec
	UnitClasses []string
}

// SpawnRequest is a pure spawn instruction produced by Practice wave scheduling for the room bridge.
type SpawnRequest struct {
	UnitClass    string
	Pos          Point
	Angle        float64
	AIState      SpacePiratesArena.PracticeEnemyAIState
	SpawnPattern SpacePiratesArena.PracticeSpawnPattern
	SlotIndex    int
	IsLeader     bool
	CommanderID  int
	Frozen       bool
}

// ValidateWaveSpec normalizes and clamps a WaveSpec's Count into [1, MaxWaveUnits] (1..20).
func ValidateWaveSpec(spec WaveSpec) WaveSpec {
	if spec.Count < 1 {
		spec.Count = 1
	} else if spec.Count > MaxWaveUnits {
		spec.Count = MaxWaveUnits
	}
	return spec
}

// ResolveWavePreset resolves a preset_id against PostgreSQL-backed commanders and AI presets
// without any hardcoded waves or direct DB dependencies. Returns 1..20 resolved unit classes.
func ResolveWavePreset(
	presetID string,
	commanders []models.SPAAICommander,
	presets []models.SPAAIPreset,
	resolveUnitClass func(string) string,
) (WavePreset, bool) {
	return ResolveWavePresetWithCatalog(presetID, models.PilotCatalogSnapshot{}, commanders, presets, resolveUnitClass)
}

// ResolveWavePresetWithCatalog resolves a preset_id against Unified Fleet Commanders in PilotCatalog first,
// falling back to legacy spa_ai_commanders and spa_ai_presets. Returns 1..20 resolved unit classes.
func ResolveWavePresetWithCatalog(
	presetID string,
	pilotCat models.PilotCatalogSnapshot,
	commanders []models.SPAAICommander,
	presets []models.SPAAIPreset,
	resolveUnitClass func(string) string,
) (WavePreset, bool) {
	key := strings.TrimSpace(presetID)
	if key == "" {
		return WavePreset{}, false
	}
	resolve := func(raw string) string {
		if resolveUnitClass != nil {
			return resolveUnitClass(raw)
		}
		return strings.TrimSpace(raw)
	}

	cmdNumID := 0
	if strings.HasPrefix(strings.ToLower(key), "commander:") {
		if id, err := strconv.Atoi(strings.TrimSpace(key[len("commander:"):])); err == nil && id > 0 {
			cmdNumID = id
		}
	} else if id, err := strconv.Atoi(key); err == nil && id > 0 {
		cmdNumID = id
	}

	// 1a. Check Unified Fleet Commanders in spa_pilots ("commander:<pilotId>", "<pilotId>", or name/callsign/slug)
	if len(pilotCat.PilotsByID) > 0 {
		fcIDs := make([]int, 0, len(pilotCat.PilotsByID))
		for id, p := range pilotCat.PilotsByID {
			if p.IsEnabled && p.IsFleetCommander && p.FleetCommanderConfig != nil && len(p.FleetCommanderConfig.Squads) > 0 {
				fcIDs = append(fcIDs, id)
			}
		}
		sort.Ints(fcIDs)
		for _, id := range fcIDs {
			p := pilotCat.PilotsByID[id]
			matched := (cmdNumID > 0 && p.PilotID == cmdNumID) ||
				strings.EqualFold(p.Name, key) ||
				strings.EqualFold(p.Slug, key) ||
				(p.Callsign != "" && strings.EqualFold(p.Callsign, key))
			if !matched {
				continue
			}
			classes := flattenBoundedUnits(p.FleetCommanderConfig.Squads, nil, resolve)
			if len(classes) > 0 {
				return WavePreset{
					PresetID:    key,
					CommanderID: p.PilotID,
					Units:       summarizeWaveUnits(classes),
					UnitClasses: classes,
				}, true
			}
		}
	}

	// 1b. Check legacy spa_ai_commanders ("commander:<id>", "<id>", or case-insensitive name/callsign)
	for _, cmd := range commanders {
		if !cmd.IsEnabled {
			continue
		}
		matched := (cmdNumID > 0 && cmd.CommanderID == cmdNumID) ||
			strings.EqualFold(cmd.Name, key) ||
			(cmd.Callsign != "" && strings.EqualFold(cmd.Callsign, key))
		if !matched {
			continue
		}
		classes := flattenBoundedUnits(cmd.Squads, cmd.IndividualUnits, resolve)
		if len(classes) > 0 {
			return WavePreset{
				PresetID:    key,
				CommanderID: cmd.CommanderID,
				Units:       summarizeWaveUnits(classes),
				UnitClasses: classes,
			}, true
		}
	}

	// 2. Check spa_ai_presets ("preset:<key>", "<key>", or case-insensitive display name)
	presetKey := key
	if strings.HasPrefix(strings.ToLower(presetKey), "preset:") {
		presetKey = strings.TrimSpace(presetKey[len("preset:"):])
	}
	for _, p := range presets {
		if !p.IsEnabled {
			continue
		}
		if !strings.EqualFold(p.PresetKey, presetKey) && !strings.EqualFold(p.DisplayName, presetKey) {
			continue
		}
		classes := flattenBoundedUnits(p.Squads, p.IndividualUnits, resolve)
		if len(classes) > 0 {
			return WavePreset{
				PresetID:    key,
				CommanderID: 0,
				Units:       summarizeWaveUnits(classes),
				UnitClasses: classes,
			}, true
		}
	}

	return WavePreset{}, false
}

func flattenBoundedUnits(
	squads []models.SPASquadComp,
	individuals []string,
	resolve func(string) string,
) []string {
	units := make([]string, 0, MaxWaveUnits)
	for _, sq := range squads {
		for _, cls := range sq.Units {
			if resolved := resolve(cls); resolved != "" {
				units = append(units, resolved)
				if len(units) >= MaxWaveUnits {
					return units
				}
			}
		}
	}
	if len(units) == 0 {
		for _, cls := range individuals {
			if resolved := resolve(cls); resolved != "" {
				units = append(units, resolved)
				if len(units) >= MaxWaveUnits {
					return units
				}
			}
		}
	}
	return units
}

func summarizeWaveUnits(classes []string) []WaveUnitSpec {
	if len(classes) == 0 {
		return nil
	}
	out := make([]WaveUnitSpec, 0, len(classes))
	idxByClass := make(map[string]int, len(classes))
	for _, cls := range classes {
		if idx, ok := idxByClass[cls]; ok {
			out[idx].Count++
		} else {
			idxByClass[cls] = len(out)
			out = append(out, WaveUnitSpec{UnitClass: cls, Count: 1})
		}
	}
	return out
}

// BuildWaveSpawns computes deterministic spawn requests for 1..20 hostile units
// across EDGE, SURROUND, and FIXED_POINT patterns, appending into dst[:0].
func BuildWaveSpawns(
	spec WaveSpec,
	unitClasses []string,
	commanderID int,
	focus Point,
	arenaW, arenaH float64,
	aiFrozen bool,
	dst []SpawnRequest,
) []SpawnRequest {
	if len(unitClasses) == 0 {
		return dst[:0]
	}
	if len(unitClasses) > MaxWaveUnits {
		unitClasses = unitClasses[:MaxWaveUnits]
	}
	if arenaW <= 0 {
		arenaW = 3200
	}
	if arenaH <= 0 {
		arenaH = 1800
	}

	out := dst[:0]
	n := len(unitClasses)

	for i, cls := range unitClasses {
		var rawPos Point
		switch spec.SpawnPattern {
		case SpacePiratesArena.PracticeSpawnPatternSURROUND:
			ang := (2.0 * math.Pi * float64(i)) / float64(n)
			radius := 480.0 + float64(i%2)*85.0
			rawPos = Point{
				X: clampFloat(focus.X+math.Cos(ang)*radius, 110.0, arenaW-110.0),
				Y: clampFloat(focus.Y+math.Sin(ang)*radius, 110.0, arenaH-110.0),
			}
		case SpacePiratesArena.PracticeSpawnPatternFIXED_POINT:
			fx := float64(spec.SpawnX)
			fy := float64(spec.SpawnY)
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
			rawPos = Point{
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
			rawPos = Point{
				X: edgeX + float64(i%2)*(-52.0),
				Y: clampFloat(yStart+float64(i)*stepY, 120.0, arenaH-120.0),
			}
		}

		out = append(out, SpawnRequest{
			UnitClass:    cls,
			Pos:          rawPos,
			Angle:        math.Atan2(focus.Y-rawPos.Y, focus.X-rawPos.X),
			AIState:      spec.AIState,
			SpawnPattern: spec.SpawnPattern,
			SlotIndex:    i,
			IsLeader:     i == 0,
			CommanderID:  commanderID,
			Frozen:       aiFrozen,
		})
	}
	return out
}

// PrepareWave validates a WaveSpec, stores it as the active wave loop template,
// and returns the concrete SpawnRequest slice for the bridge to spawn into World.
func (c *Controller) PrepareWave(
	spec WaveSpec,
	resolvedPresetClasses []string,
	commanderID int,
	fallbackUnitClass string,
	focus Point,
	arenaW, arenaH float64,
) []SpawnRequest {
	if c == nil {
		return nil
	}
	rawCount := spec.Count
	validated := ValidateWaveSpec(spec)
	specCopy := validated
	c.LastWave = &specCopy
	c.waveLoopActive = false
	c.waveLoopRemainingSec = 0
	c.SetArenaBounds(arenaW, arenaH)
	c.SetPlayerFocus(focus)

	var classes []string
	if len(resolvedPresetClasses) > 0 {
		classes = append(classes, resolvedPresetClasses...)
		if len(classes) > MaxWaveUnits {
			classes = classes[:MaxWaveUnits]
		}
		if rawCount > 0 {
			target := int(validated.Count)
			if target < len(classes) {
				classes = classes[:target]
			}
		}
	}
	if len(classes) == 0 {
		if fallbackUnitClass == "" {
			c.lastWaveClasses = c.lastWaveClasses[:0]
			c.lastWaveCommanderID = 0
			return nil
		}
		classes = make([]string, int(validated.Count))
		for i := range classes {
			classes[i] = fallbackUnitClass
		}
		commanderID = 0
	}

	c.lastWaveClasses = append(c.lastWaveClasses[:0], classes...)
	c.lastWaveCommanderID = commanderID

	c.spawnScratch = BuildWaveSpawns(
		validated,
		c.lastWaveClasses,
		commanderID,
		focus,
		c.ArenaWidth,
		c.ArenaHeight,
		c.AIFrozen,
		c.spawnScratch,
	)
	return c.spawnScratch
}

// TickWaves advances the 3-second Wave Loop countdown when activeHostiles == 0
// and returns the SpawnRequest slice to spawn once the countdown completes.
func (c *Controller) TickWaves(dtSec float64, activeHostiles int) []SpawnRequest {
	if c == nil {
		return nil
	}
	if activeHostiles < 0 {
		activeHostiles = 0
	}
	if activeHostiles > 65535 {
		c.ActiveEnemyCount = 65535
	} else {
		c.ActiveEnemyCount = uint16(activeHostiles)
	}

	if !c.WaveLoopEnabled || c.LastWave == nil || len(c.lastWaveClasses) == 0 || activeHostiles > 0 {
		c.waveLoopActive = false
		c.waveLoopRemainingSec = 0
		return nil
	}

	if dtSec < 0 {
		dtSec = 0
	}
	if !c.waveLoopActive {
		c.waveLoopActive = true
		c.waveLoopRemainingSec = WaveLoopDelaySec
	}
	c.waveLoopRemainingSec -= dtSec
	if c.waveLoopRemainingSec > 1e-6 {
		return nil
	}

	c.waveLoopActive = false
	c.waveLoopRemainingSec = 0
	c.spawnScratch = BuildWaveSpawns(
		*c.LastWave,
		c.lastWaveClasses,
		c.lastWaveCommanderID,
		c.PlayerFocus,
		c.ArenaWidth,
		c.ArenaHeight,
		c.AIFrozen,
		c.spawnScratch,
	)
	return c.spawnScratch
}
