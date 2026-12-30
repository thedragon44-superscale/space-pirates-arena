package practice

import (
	"math"
	"strconv"
	"strings"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/mathutil"
)

const (
	// ModePractice identifies isolated single-player Practice Mode rooms.
	ModePractice = "practice"

	PlayerSeat int8 = 0
	EnemySeat  int8 = 1
	GuestSeat  int8 = 2

	TickRateHz       = 60
	AutoRespawnTicks = uint64(2 * TickRateHz) // 2000ms
	WaveLoopTicks    = uint64(3 * TickRateHz) // 3000ms
	WaveLoopDelaySec = 3.0

	UncappedMaxUnits = 200
	MaxWaveUnits     = 20
	MaxSquadSlots    = 5
)

// Point is a plain 2D coordinate used across Practice Mode spawn/respawn commands.
type Point struct {
	X float64
	Y float64
}

// SlotSpec is the parsed Go representation of a Practice Mode squad slot.
type SlotSpec struct {
	UnitTemplateID string
	PilotID        string
	SlotIndex      uint8
}

// RoomConfig is the parsed Go representation of a Practice Mode room initialization payload.
type RoomConfig struct {
	MapID                 string
	DeployScope           SpacePiratesArena.PracticeDeployScope
	SoloUnitTemplateID    string
	SoloPilotID           string
	SquadSlots            []SlotSpec
	FleetPresetID         string
	InitialControlSlotIdx int8
	EnforceChainOfCommand bool
}

// Command is the parsed Go representation of a live Practice Mode WebSocket mutation.
type Command struct {
	Action        SpacePiratesArena.PracticeAction
	Wave          *WaveSpec
	SurvivalMode  SpacePiratesArena.PracticeSurvivalMode
	SurvivalScope SpacePiratesArena.PracticeSurvivalScope
	FlagValue     bool
	TargetEntity  uint32
	Doctrine      string
	RoomConfig    *RoomConfig
}

// PendingRespawn tracks one friendly or guest unit awaiting AUTO_RESPAWN after destruction.
type PendingRespawn struct {
	SeatIndex         int8
	RespawnAtTick     uint64
	UnitClass         string
	PilotID           int
	SlotIdx           int
	SquadID           int32
	BattalionID       int32
	DockID            int
	IsLeader          bool
	IsFlagship        bool
	Formation         string
	Doctrine          string
	DoctrineTargetRef string
	SlotOffset        int
	WasManualControl  bool
	SpawnPos          Point
}

// DoctrineOrder is the normalized AI macro/targeting order derived from a Practice squad doctrine.
type DoctrineOrder struct {
	Raw            string
	Doctrine       string
	TargetRef      string
	MacroObjective string
	TargetPriority string
}

// Controller owns all Practice Mode configuration, runtime flags, respawn queues,
// wave scheduling state, and 5-second rolling combat telemetry.
type Controller struct {
	Initialized           bool
	Config                RoomConfig
	DeployScope           SpacePiratesArena.PracticeDeployScope
	SurvivalMode          SpacePiratesArena.PracticeSurvivalMode
	GuestSurvivalMode     SpacePiratesArena.PracticeSurvivalMode
	SurvivalScope         SpacePiratesArena.PracticeSurvivalScope
	GuestUnitClass        string
	GuestPilotID          int
	InfAmmo               bool
	AIFrozen              bool
	WaveLoopEnabled       bool
	DeployCapUncapped     bool
	EnforceChainOfCommand bool

	ControlledEntityID  uint32
	ActiveSquadID       int32
	ActiveSquadDoctrine string
	SquadSlotEntityIDs  [MaxSquadSlots]uint32
	SquadSlotCount      int

	PendingRespawns []PendingRespawn
	LastWave        *WaveSpec

	lastWaveClasses      []string
	lastWaveCommanderID  int
	waveLoopActive       bool
	waveLoopRemainingSec float64
	ActiveEnemyCount     uint16

	ArenaWidth  float64
	ArenaHeight float64
	PlayerFocus Point

	Telemetry Telemetry

	spawnScratch       []SpawnRequest
	dueRespawnsScratch []PendingRespawn
}

// NewController constructs a Practice Mode Controller with default sandbox flags and pre-allocated buffers.
func NewController() *Controller {
	return &Controller{
		SurvivalMode:        SpacePiratesArena.PracticeSurvivalModeAUTO_RESPAWN,
		GuestSurvivalMode:   SpacePiratesArena.PracticeSurvivalModeAUTO_RESPAWN,
		SurvivalScope:       SpacePiratesArena.PracticeSurvivalScopePLAYER_ONLY,
		ActiveSquadDoctrine: "nearest_threat",
		PendingRespawns:     make([]PendingRespawn, 0, 8),
		Telemetry:           NewTelemetry(),
		spawnScratch:        make([]SpawnRequest, 0, MaxWaveUnits),
		dueRespawnsScratch:  make([]PendingRespawn, 0, 8),
	}
}

// ResetState restores the Controller to clean uninitialized defaults while preserving reusable buffers.
func (c *Controller) ResetState() {
	if c == nil {
		return
	}
	c.Initialized = false
	c.Config = RoomConfig{}
	c.DeployScope = SpacePiratesArena.PracticeDeployScopeSOLO
	c.SurvivalMode = SpacePiratesArena.PracticeSurvivalModeAUTO_RESPAWN
	c.GuestSurvivalMode = SpacePiratesArena.PracticeSurvivalModeAUTO_RESPAWN
	c.SurvivalScope = SpacePiratesArena.PracticeSurvivalScopePLAYER_ONLY
	c.GuestUnitClass = ""
	c.GuestPilotID = 0
	c.InfAmmo = false
	c.AIFrozen = false
	c.WaveLoopEnabled = false
	c.DeployCapUncapped = false
	c.EnforceChainOfCommand = false
	c.ControlledEntityID = 0
	c.ActiveSquadID = 0
	c.ActiveSquadDoctrine = "nearest_threat"
	c.SquadSlotEntityIDs = [MaxSquadSlots]uint32{}
	c.SquadSlotCount = 0
	c.PendingRespawns = c.PendingRespawns[:0]
	c.LastWave = nil
	c.lastWaveClasses = c.lastWaveClasses[:0]
	c.lastWaveCommanderID = 0
	c.waveLoopActive = false
	c.waveLoopRemainingSec = 0
	c.ActiveEnemyCount = 0
	c.Telemetry.Reset(0)
}

// ResetForInit initializes (or re-initializes via SWAP_LOADOUT) the Controller state.
func (c *Controller) ResetForInit(
	cfg RoomConfig,
	arenaW, arenaH float64,
	nowMs int64,
	preserveSimToggles bool,
) {
	if c == nil {
		return
	}
	prevSurvivalMode := c.SurvivalMode
	prevGuestSurvivalMode := c.GuestSurvivalMode
	prevSurvivalScope := c.SurvivalScope
	prevInfAmmo := c.InfAmmo
	prevAIFrozen := c.AIFrozen
	prevWaveLoop := c.WaveLoopEnabled
	prevUncapped := c.DeployCapUncapped
	prevLastWave := c.LastWave
	var prevWaveClasses []string
	if len(c.lastWaveClasses) > 0 {
		prevWaveClasses = append([]string(nil), c.lastWaveClasses...)
	}
	prevWaveCmdID := c.lastWaveCommanderID

	c.ResetState()

	c.Initialized = true
	c.Config = cfg
	c.DeployScope = cfg.DeployScope
	c.EnforceChainOfCommand = cfg.EnforceChainOfCommand
	c.SetArenaBounds(arenaW, arenaH)
	c.Telemetry.Reset(nowMs)

	if preserveSimToggles {
		c.SurvivalMode = prevSurvivalMode
		c.GuestSurvivalMode = prevGuestSurvivalMode
		c.SurvivalScope = prevSurvivalScope
		c.InfAmmo = prevInfAmmo
		c.AIFrozen = prevAIFrozen
		c.WaveLoopEnabled = prevWaveLoop
		c.DeployCapUncapped = prevUncapped
		c.LastWave = prevLastWave
		c.lastWaveClasses = prevWaveClasses
		c.lastWaveCommanderID = prevWaveCmdID
	}
}

// SetArenaBounds updates the arena dimensions used when computing wave spawn coordinates.
func (c *Controller) SetArenaBounds(w, h float64) {
	if c == nil {
		return
	}
	if w > 0 {
		c.ArenaWidth = w
	}
	if h > 0 {
		c.ArenaHeight = h
	}
}

// SetPlayerFocus updates the focus point used by wave loop respawns.
func (c *Controller) SetPlayerFocus(pos Point) {
	if c == nil {
		return
	}
	c.PlayerFocus = pos
}

// SetScope updates the active deploy scope (SOLO, SQUAD, FULL_FLEET).
func (c *Controller) SetScope(scope SpacePiratesArena.PracticeDeployScope) {
	if c == nil {
		return
	}
	c.DeployScope = scope
}

// SetSurvivalMode updates AUTO_RESPAWN vs INVINCIBLE_FLOOR vs STANDARD.
func (c *Controller) SetSurvivalMode(mode SpacePiratesArena.PracticeSurvivalMode) {
	if c == nil {
		return
	}
	c.SurvivalMode = mode
}

// SetGuestSurvivalMode updates AUTO_RESPAWN vs INVINCIBLE_FLOOR for Seat 2 (Guest).
func (c *Controller) SetGuestSurvivalMode(mode SpacePiratesArena.PracticeSurvivalMode) {
	if c == nil {
		return
	}
	c.GuestSurvivalMode = mode
}

// SetSurvivalScope updates PLAYER_ONLY vs ALL_FRIENDLY.
func (c *Controller) SetSurvivalScope(scope SpacePiratesArena.PracticeSurvivalScope) {
	if c == nil {
		return
	}
	c.SurvivalScope = scope
}

// ApplyToggle mutates one boolean sandbox toggle and returns true if the action was a toggle.
func (c *Controller) ApplyToggle(action SpacePiratesArena.PracticeAction, enabled bool) bool {
	if c == nil {
		return false
	}
	switch action {
	case SpacePiratesArena.PracticeActionSET_INF_AMMO:
		c.InfAmmo = enabled
		return true
	case SpacePiratesArena.PracticeActionTOGGLE_AI_FREEZE:
		c.AIFrozen = enabled
		return true
	case SpacePiratesArena.PracticeActionTOGGLE_WAVE_LOOP:
		c.WaveLoopEnabled = enabled
		if !enabled {
			c.waveLoopActive = false
			c.waveLoopRemainingSec = 0
		}
		return true
	case SpacePiratesArena.PracticeActionTOGGLE_DEPLOY_CAP:
		c.DeployCapUncapped = enabled
		return true
	default:
		return false
	}
}

// SetDoctrine validates and records an active Practice squad doctrine override.
// Returns applied=false when strict chain-of-command is enforced in SQUAD scope.
func (c *Controller) SetDoctrine(doctrineRaw string) (DoctrineOrder, bool) {
	if c == nil {
		return DoctrineOrder{}, false
	}
	if c.EnforceChainOfCommand && c.DeployScope == SpacePiratesArena.PracticeDeployScopeSQUAD {
		return DoctrineOrder{}, false
	}
	order := ResolveDoctrine(doctrineRaw)
	c.ActiveSquadDoctrine = order.Raw
	return order, true
}

// ResolveDoctrine normalizes one of the 8 map-driven squad doctrines (and aliases) into AI orders.
func ResolveDoctrine(doctrineRaw string) DoctrineOrder {
	raw := strings.TrimSpace(doctrineRaw)
	if raw == "" {
		raw = "nearest_threat"
	}
	doc := raw
	targetRef := ""
	switch doc {
	case "base_defense", "defend_ally_base":
		doc = "base"
		targetRef = "ally"
	case "assault_base", "attack_enemy_base":
		doc = "base"
		targetRef = "enemy"
	case "escort_harvesters", "defend_ally_harvesters":
		doc = "harvester_escort"
	case "raid_harvesters", "attack_enemy_harvesters":
		doc = "harvester_hunter"
	case "hunt_cargo":
		doc = "cargo_hunter"
	case "defend_flagship":
		doc = "defend_ally_flagship"
	case "assault_flagship":
		doc = "flagship"
	case "skirmish_seek", "skirmish_nearest":
		doc = "nearest_threat"
	}

	var macroObj, targetPrio string
	switch doc {
	case "base":
		if targetRef == "ally" {
			macroObj = "defend_ally_base"
			targetPrio = "ally_base_defense"
		} else {
			macroObj = "attack_enemy_base"
			targetPrio = "enemy_base"
		}
	case "defend_ally_flagship":
		macroObj = "defend_ally_flagship"
		targetPrio = "nearest_threat"
	case "flagship":
		macroObj = "attack_enemy_flagship"
		targetPrio = "flagship"
	case "harvester_escort":
		macroObj = "defend_ally_harvesters"
		targetPrio = "ally_harvester_escort"
	case "harvester_hunter":
		macroObj = "attack_enemy_harvesters"
		targetPrio = "harvesters"
	case "cargo_hunter":
		macroObj = "cargo_raid"
		targetPrio = "cargo_carriers"
	case "map_control":
		macroObj = "map_control"
		targetPrio = "nearest_threat"
	default:
		macroObj = "skirmish"
		targetPrio = "nearest_threat"
	}

	return DoctrineOrder{
		Raw:            raw,
		Doctrine:       doc,
		TargetRef:      targetRef,
		MacroObjective: macroObj,
		TargetPriority: targetPrio,
	}
}

// SetSquadSlot updates one of the 5 squad hot-swap entity ID slots.
func (c *Controller) SetSquadSlot(slotIdx int, entityID uint32) {
	if c == nil || slotIdx < 0 || slotIdx >= MaxSquadSlots {
		return
	}
	c.SquadSlotEntityIDs[slotIdx] = entityID
}

// SetControlledEntity records the entity ID currently under direct WASD/aim control.
func (c *Controller) SetControlledEntity(entityID uint32) {
	if c == nil {
		return
	}
	c.ControlledEntityID = entityID
}

// ReleaseDirectControl clears direct control back to RTS view.
func (c *Controller) ReleaseDirectControl() {
	if c == nil {
		return
	}
	c.ControlledEntityID = 0
}

// ClearDestroyedFriendly updates controlled entity and squad slot tracking when a friendly ship dies.
// Returns true if the destroyed entity was under direct player control.
func (c *Controller) ClearDestroyedFriendly(entityID uint32, slotIdx int, manualControl bool) bool {
	if c == nil {
		return false
	}
	wasManual := manualControl || (c.ControlledEntityID != 0 && entityID == c.ControlledEntityID)
	if wasManual {
		c.ControlledEntityID = 0
	}
	if slotIdx >= 0 && slotIdx < MaxSquadSlots && c.SquadSlotEntityIDs[slotIdx] == entityID {
		c.SquadSlotEntityIDs[slotIdx] = 0
	}
	return wasManual
}

// QueueRespawn schedules a destroyed friendly or guest unit for AUTO_RESPAWN.
func (c *Controller) QueueRespawn(pr PendingRespawn) {
	if c == nil {
		return
	}
	c.PendingRespawns = append(c.PendingRespawns, pr)
}

// ClearPendingRespawnsForSeat drops all queued respawns belonging to seatIndex.
func (c *Controller) ClearPendingRespawnsForSeat(seatIndex int8) {
	if c == nil || len(c.PendingRespawns) == 0 {
		return
	}
	remaining := c.PendingRespawns[:0]
	for _, pr := range c.PendingRespawns {
		if pr.SeatIndex != seatIndex {
			remaining = append(remaining, pr)
		}
	}
	c.PendingRespawns = remaining
}

// PopDueRespawns removes and returns all PendingRespawns whose RespawnAtTick <= currentTick.
// The returned slice is backed by Controller scratch storage and valid until the next call.
func (c *Controller) PopDueRespawns(currentTick uint64) []PendingRespawn {
	if c == nil || len(c.PendingRespawns) == 0 {
		return nil
	}
	due := c.dueRespawnsScratch[:0]
	remaining := c.PendingRespawns[:0]
	for _, pr := range c.PendingRespawns {
		if currentTick >= pr.RespawnAtTick {
			due = append(due, pr)
		} else {
			remaining = append(remaining, pr)
		}
	}
	c.PendingRespawns = remaining
	c.dueRespawnsScratch = due
	return due
}

// IsUnitCoveredBySurvival reports whether SurvivalMode applies to the given friendly unit.
func (c *Controller) IsUnitCoveredBySurvival(seatIndex int8, entityID uint32, manualControl bool) bool {
	if c == nil || seatIndex != PlayerSeat {
		return false
	}
	if c.SurvivalScope == SpacePiratesArena.PracticeSurvivalScopeALL_FRIENDLY {
		return true
	}
	if manualControl {
		return true
	}
	if c.ControlledEntityID != 0 && entityID == c.ControlledEntityID {
		return true
	}
	if c.DeployScope == SpacePiratesArena.PracticeDeployScopeSOLO {
		return true
	}
	return false
}

// EffectiveMaxUnits returns the Practice Mode unit cap (200 when DeployCapUncapped is enabled).
func (c *Controller) EffectiveMaxUnits(defaultCap int) int {
	if c != nil && c.DeployCapUncapped {
		return UncappedMaxUnits
	}
	return defaultCap
}

// ClearEnemies resets enemy wave counters, loop timer, and engaged TTK target entries.
func (c *Controller) ClearEnemies() {
	if c == nil {
		return
	}
	c.ActiveEnemyCount = 0
	c.waveLoopActive = false
	c.waveLoopRemainingSec = 0
	c.Telemetry.ClearEngagedTargets()
}

// WaveLoopCountdownMs returns the remaining wave loop countdown in milliseconds (0 when inactive).
func (c *Controller) WaveLoopCountdownMs() uint16 {
	if c == nil || !c.WaveLoopEnabled || !c.waveLoopActive || c.waveLoopRemainingSec <= 0 {
		return 0
	}
	ms := math.Round(c.waveLoopRemainingSec * 1000.0)
	if ms < 0 {
		return 0
	}
	if ms > 65535 {
		return 65535
	}
	return uint16(ms)
}

// ParsePilotID parses a numeric pilot ID string into a positive integer (0 on invalid/empty).
func ParsePilotID(raw string) int {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return 0
	}
	id, err := strconv.Atoi(raw)
	if err != nil || id <= 0 {
		return 0
	}
	return id
}

func clampFloat(v, minV, maxV float64) float64 {
	return mathutil.ClampFloat(v, minV, maxV)
}
