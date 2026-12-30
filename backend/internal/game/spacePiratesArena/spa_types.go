package spacePiratesArena

import (
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"

	"github.com/gorilla/websocket"
)

const (
	TickRateHz          = 60
	MaxSeats            = 4
	eventTTLTicks       = 15 // ~250ms at 60Hz; clients deduplicate by event_id
	clientSendQueueSize = 1

	// Hard per-frame broadcast caps for lean 30Hz binary delta frames
	MaxBroadcastProjectiles = 128
	MaxBroadcastBeams       = 16
	MaxBroadcastFields      = 32
	MaxBroadcastFxEvents    = 32

	// Bitmask constants for SPACompactUnit.flags (shared with frontend codec)
	CompactUnitFlagIsBase         uint16 = 1 << 0
	CompactUnitFlagUnifiedVitals  uint16 = 1 << 1
	CompactUnitFlagIsHarvester    uint16 = 1 << 2
	CompactUnitFlagIsCommandShip  uint16 = 1 << 3
	CompactUnitFlagIsFiring       uint16 = 1 << 4
	CompactUnitFlagIsStealthed    uint16 = 1 << 5
	CompactUnitFlagIsSquadLeader  uint16 = 1 << 6
	CompactUnitFlagCarryingStolen uint16 = 1 << 7
	CompactUnitFlagIsHarvesting   uint16 = 1 << 8
	CompactUnitFlagManualControl  uint16 = 1 << 9
)

type Vec2 struct {
	X float64
	Y float64
}

type QuadrantVitals struct {
	Front     float64
	Rear      float64
	Port      float64
	Starboard float64
}

func NewUniformVitals(base float64) QuadrantVitals {
	return QuadrantVitals{Front: base, Rear: base, Port: base, Starboard: base}
}

// SeatTelemetryTicks stores zero-allocation server tick stamps for the 10 authoritative
// telemetry skill triggers (consumed within a 15-tick window inside StepPilotSkills).
type SeatTelemetryTicks struct {
	BaseUnderAttackTick   uint64
	FlagshipHullCritTick  uint64
	DockingUnderFireTick  uint64
	HarvesterWipedTick    uint64
	CargoDeliveredTick    uint64
	CargoStolenTick       uint64
	CargoDroppedTick      uint64
	First5WDeployedTick   uint64
	ResourceMilestoneTick uint64
}

// PendingModeRespawn tracks a scheduled free-respawn ship for duel/stock/respawn game modes.
type PendingModeRespawn struct {
	RespawnAtTick     uint64
	UnitClass         string
	PilotID           int
	SquadID           int32
	BattalionID       int32
	DockID            int
	IsLeader          bool
	Formation         string
	Doctrine          string
	DoctrineTargetRef string
	SlotOffset        int
	WasManualControl  bool
	SpawnPos          Vec2
	OverrideKitWireID uint16
}

type Seat struct {
	SeatIndex           int8
	TeamID              uint8 // 0 = FFA (solo), 1..4 = Team 1..4 (co-op / team battles)
	Kind                SpacePiratesArena.SeatKind
	Occupied            bool
	Conn                *websocket.Conn
	PlayerID            int
	Username            string
	AIDifficulty        SpacePiratesArena.AIDifficulty
	AIPresetKey         string
	AICommanderID       int
	CharacterID         int
	AIDeployProfile     *models.AIDeployProfile
	AIFlagshipNavConfig *models.AIFlagshipNavConfig
	AISquadCursor       int
	AIOpeningIndex      int
	AIWaveBurstActive   bool
	AISquadReadyTick    [8]uint64
	NextNavEvalTick     uint64
	NavStanceSinceTick  uint64
	LoadoutSlot         uint8
	Loadout             models.SPAPlayerLoadout
	ResourceCurrent     int32
	ResourceMax         int32
	PassiveCapitalAccum float64
	MinDeployCost       int32
	BaseUnitID          string
	FlagshipUnitID      string
	FlagshipPilotID     int  // Dedicated Fleet Commander pilot assigned to Flagship sentinel (0,0,0) or AI seat
	HasFlagship         bool // True when this seat spawned with a Flagship
	FlagshipShieldMax   float64
	FlagshipHullMax     float64
	BaseAlive           bool
	FlagshipAlive       bool
	FlagshipRespawnTick uint64 // Tick when destroyed Flagship respawns (0 = none scheduled)
	SpawnPos            Vec2   // Authoritative round spawn anchor for this seat (random or map anchor)
	HasSpawnPos         bool
	BaseRaidDamageAccum float64
	IsReady             bool
	FlagshipNavMode     SpacePiratesArena.FlagshipNavMode
	ManualMoveForward   float64
	ManualMoveStrafe    float64
	ManualAimX          float64
	ManualAimY          float64
	ManualHasAim        bool
	ManualFire          bool
	ManualLastInputTick uint64
	Eliminated          bool
	EliminationReason   SpacePiratesArena.EliminationReason
	DeployCooldown      int
	NextAIDecision      uint64
	Milestone75Sent     bool
	Milestone90Sent     bool
	TelemetryTicks      SeatTelemetryTicks

	// Mode-driven duel loadout, deploy caps & free respawn runtime state
	DuelSlots           []models.SPAModeUnitSlot
	TotalUnitsDeployed  int
	TotalSquadsDeployed int
	RemainingLives      int
	PendingUnitRespawns []PendingModeRespawn
	SquadTemplates      map[int32][]PendingModeRespawn

	// Match statistics
	TotalHarvested int32
	TotalStolen    int32
	Kills          uint16
	Losses         uint16
	SeriesWins     uint16
}

// AreSeatsAllied reports whether seatA and seatB fight on the same side.
// Same seat is always allied; two distinct seats are allied when both carry the same non-zero TeamID (1..4).
// TeamID == 0 means FFA (solo / hostile to every other seat).
func AreSeatsAllied(seats *[MaxSeats]Seat, seatA, seatB int8) bool {
	if seatA == seatB {
		return true
	}
	if seats == nil || seatA < 0 || int(seatA) >= MaxSeats || seatB < 0 || int(seatB) >= MaxSeats {
		return false
	}
	ta := seats[seatA].TeamID
	tb := seats[seatB].TeamID
	return ta > 0 && ta == tb
}

// SeatSideKey returns a unique side identifier for victory/elimination grouping:
// TeamID > 0 groups all teammates under team key (1..4); TeamID == 0 (FFA) gives each seat a distinct solo key (100+seatIdx).
func SeatSideKey(seats *[MaxSeats]Seat, seatIdx int8) int {
	if seats != nil && seatIdx >= 0 && int(seatIdx) < MaxSeats && seats[seatIdx].TeamID > 0 {
		return int(seats[seatIdx].TeamID)
	}
	return 100 + int(seatIdx)
}

type Unit struct {
	SeqID         uint32
	ID            string
	UnitType      string
	OwnerID       string
	SeatIndex     int8
	WeightClass      int
	UnitSizePx       float64
	IsBase           bool
	IsResourceHealth bool // True when stationary Base health equals held capital (mode.Rules.BaseHealthIsResource)
	UnifiedVitals    bool // true for Corner Command Base (single unified shield & hull pool)
	IsHarvester   bool
	IsCommandShip bool

	Pos   Vec2
	Vel   Vec2
	Angle float64

	// Quadrant vitals (for ships) & unified vitals (for Corner Command Base)
	Shields             QuadrantVitals
	Hull                QuadrantVitals
	UnifiedShield       float64
	UnifiedHull         float64
	ShieldBase          float64
	HullBase            float64
	ShieldRegenRate     float64
	ShieldRegenDelaySec float64
	HealRatePerSec      float64
	MaxHealSupply       float64
	ExtendedStats       models.SPAUnitExtendedStats

	Speed         float64
	TurnRate      float64
	IsFiring      bool
	ManualControl bool
	IsDestroyed   bool
	IsSquadLeader bool
	SquadID             int32
	DockID              int // Logical loadout dock index (1..8) for healing_loop binding
	BattalionID         int32
	Formation           string
	Doctrine            string
	DefaultBaseLoopSlug string
	DoctrineTargetRef   string
	HealFallbackSquadID int32 // Runtime SquadID currently trailed when healing_loop bound dock is wiped/out of range
	SlotOffset          int
	AIState             string
	VisualPreset        string // Strictly aesthetic preset key for Command Bases (zero gameplay impact)

	// Decoupled Chassis Baseline & Allocation-Free Pilot Brain Runtime (60Hz hot path)
	ChassisBase         UnitChassisBase
	BakedBase           UnitChassisBase
	Brain               PilotBrainRuntime
	Skills              PilotSkillRuntime
	OwnerAdmiralPilotID int // >0 for persistent Admiral Command Ship auxiliaries; excluded from standard ship cap

	// Combat
	CompiledPayload    models.CompiledPayloadSpec
	Cooldown           int
	MaxCooldown        int
	SalvoRemaining     int
	SalvoCooldownTicks int
	BeamActiveTicks    int
	BeamTargetID       string
	BeamLastTick       uint64
	DamagePerShot      float64
	ProjectileSpeed    float64
	ProjectileRange    float64
	OptimalRange       float64
	ProjType           string
	CanFire            bool
	AblativeRemaining  float64
	MaxAmmo            int
	AmmoRemaining      int
	SustainedFireTicks int
	ThermalCoolTicks   int
	ArmorShredPct      float64
	ArmorShredTicks    int
	BurnDotDps         float64
	BurnDotTicks       int
	BurnAttackerSeat   int8
	BurnAttackerID     string
	LastAttackerID     string
	LastAttackerSeat   int8
	LastAttackedTick      uint64
	LastDamagedTick       uint64
	LastKillTick          uint64
	LastQuadrantBreakTick uint64

	// Cryo, Rally & Repair Resupply Loop
	CryoRadius      float64
	CryoDuration    int
	CryoSlow        float64
	RallyAuraRadius float64
	RepairSupply    float64
	RepairSupplyMax float64
	RepairTargetID  string
	SweepPhase      float64

	// Env physics & stealth runtime state
	IsStealthed        bool
	DecloakedUntilTick uint64
	EnvDragScale       float64
	EnvAccel           Vec2
	ImmuneGasDeep      bool
	ImmuneRiftCore     bool

	// Harvester Cargo & Pure-Harvest Loop
	ResourceKey       string
	ResourceType      SpacePiratesArena.ResourceType
	TargetClusterID   uint32
	TargetNodeID      uint32
	TargetCargoDropID uint32
	NextNodeEvalTick  uint64
	NavPath           []Vec2
	NextPathEvalTick  uint64
	NavGoalKind       uint8
	CargoHeld         int32
	CargoCapacity     int32
	CargoFracAccum    float64
	HarvestRatePerSec int32
	CarryingStolen    bool

	// Movement steering & AI target selection cache
	FlankSide          int8
	FlankHoldTicks     int
	AvoidSide          int8
	AvoidHoldTicks     int
	Reforming          bool
	Retreating         bool
	ForceBaseDefense   bool
	FormationHeading   float64
	HasFormHeading     bool
	CachedTargetID     string
	NextTargetEvalTick uint64

	// Flagship navigation hysteresis & sticky cover state
	FlagshipHolding   bool
	FlagshipEscortID  string
	FlagshipCoverPos  Vec2
	FlagshipHasCover  bool
	FlagshipCoverTick uint64

	// Cached uint16 cosmetic wire IDs resolved once on spawn/hydration so 60Hz broadcast
	// encoding and projectile firing never acquire global SPACache/LoreAICache locks.
	CosmeticResolved     bool
	CosmeticSkinWireID   uint16
	CosmeticLiveryWireID uint16
	CosmeticTrailWireID  uint16
	CosmeticShieldWireID uint16
	CosmeticKitWireID    uint16

	// Practice Mode metadata (zeroed/unused in PvE, PvP, and Campaign rooms)
	PracticeEnemyAI  SpacePiratesArena.PracticeEnemyAIState
	PracticeSlotIdx  int
	PracticeSpawnPos Vec2
}

type Projectile struct {
	ID                string
	OwnerID           string
	ShooterUnitID     string
	SeatIndex         int8
	ProjType          string
	CosmeticKitWireID uint16
	Pos               Vec2
	PrevPos           Vec2
	JustSpawned       bool
	Vel               Vec2
	Life              int
	Damage            float64
	ShieldPenetration float64
	Payload           models.CompiledPayloadSpec
	PiercedIDs        [4]uint32
	PiercedCount      uint8
	RemainingPierces  uint8
	TargetUnitID      string
	TrackingTurnRate  float64
	CryoRadius        float64
	CryoDuration      int
	CryoSlow          float64
	RefractedBy       map[uint32]bool
}

// CombatFxEvent is a transient, allocation-free combat impact/detonation event
// drained on each network broadcast frame into FlatBuffers SPACombatFxEvent structs.
type CombatFxEvent struct {
	FxKind            SpacePiratesArena.CombatFxKind
	SeatIndex         int8
	CosmeticKitWireID uint16
	Pos               Vec2
	Aux               Vec2
}

// ActiveBeam is a transient continuous raycast beam rendered via SPACompactBeam (cap 16).
type ActiveBeam struct {
	ShooterUnitID     string
	SeatIndex         int8
	PayloadKind       SpacePiratesArena.PayloadKind
	CosmeticKitWireID uint16
	Start             Vec2
	End               Vec2
	IntensityQ8       uint8
	Flags             uint8
}

// TacticalField unifies all persistent AoE fields (Cryo, Graviton, PlasmaBurn, EmpStatic, NaniteCloud, ProximityMine).
type TacticalField struct {
	ID              uint32
	OwnerID         string
	ShooterUnitID   string
	SeatIndex       int8
	Kind            SpacePiratesArena.FieldKind
	Pos             Vec2
	Radius          float64
	RemainingTicks  uint16
	MaxTicks        uint16
	Strength        float64
	DamagePerTick   float64
	ArmedAfterTicks uint16
	Flags           uint8 // bit0: armed (ProximityMine)
}

// CryoCloud is kept as a deprecated alias for backward compatibility with older unit tests.
type CryoCloud = TacticalField

type CargoDrop struct {
	ID                uint32
	Pos               Vec2
	Amount            int32
	ResourceKey       string
	ResourceType      SpacePiratesArena.ResourceType
	OriginalSeatIndex int8
	RemainingTicks    uint16
	MaxTicks          uint16
	ColorHex          string
}

type ArenaEvent struct {
	EventID         uint64
	Kind            SpacePiratesArena.ArenaEventKind
	SeatIndex       int8
	TargetSeatIndex int8
	Pos             Vec2
	Amount          int32
	ResourceType    SpacePiratesArena.ResourceType
	Label           string
	ExpiresAtTick   uint64
}

// AsteroidNode is a lightweight harvester-target projection returned by WorldState lookups.
type AsteroidNode struct {
	ID           uint32
	ClusterID    uint32
	Pos          Vec2
	Vel          Vec2
	Radius       float64
	IsNode       bool
	ResourceKey  string
	ResourceType SpacePiratesArena.ResourceType
}

// CardinalSeatMeta describes one data-driven cardinal arena bay (North, South, East, West).
type CardinalSeatMeta struct {
	SeatIndex  int8
	Enum       SpacePiratesArena.CardinalSeat
	Key        string
	ShortLabel string
	Label      string
}

// CardinalSeats defines the canonical 4 cardinal seats in index order (0=north, 1=south, 2=east, 3=west).
var CardinalSeats = [MaxSeats]CardinalSeatMeta{
	{SeatIndex: 0, Enum: SpacePiratesArena.CardinalSeatNorth, Key: "north", ShortLabel: "N", Label: "North"},
	{SeatIndex: 1, Enum: SpacePiratesArena.CardinalSeatSouth, Key: "south", ShortLabel: "S", Label: "South"},
	{SeatIndex: 2, Enum: SpacePiratesArena.CardinalSeatEast, Key: "east", ShortLabel: "E", Label: "East"},
	{SeatIndex: 3, Enum: SpacePiratesArena.CardinalSeatWest, Key: "west", ShortLabel: "W", Label: "West"},
}

// CardinalSeatKey returns the lowercase canonical key ("north", "south", "east", "west") for seatIdx.
func CardinalSeatKey(seatIdx int8) string {
	if seatIdx >= 0 && int(seatIdx) < MaxSeats {
		return CardinalSeats[seatIdx].Key
	}
	return "unknown"
}

// CardinalSeatLabel returns the display label ("North", "South", "East", "West") for seatIdx.
func CardinalSeatLabel(seatIdx int8) string {
	if seatIdx >= 0 && int(seatIdx) < MaxSeats {
		return CardinalSeats[seatIdx].Label
	}
	return "Unknown"
}

// SeatSpawnPoints returns the 4 cardinal bay coordinates (N, S, E, W) for Command Bases and fleet launches.
func SeatSpawnPoints(arenaW, arenaH float64) [MaxSeats]Vec2 {
	return SeatSpawnPointsWithMargin(arenaW, arenaH, 175.0)
}

// SeatSpawnPointsWithMargin returns the 4 cardinal bay coordinates (North, South, East, West) using a DB-configured inset margin.
func SeatSpawnPointsWithMargin(arenaW, arenaH, margin float64) [MaxSeats]Vec2 {
	if margin < 80.0 {
		margin = 175.0
	}
	maxMarginX := arenaW * 0.35
	maxMarginY := arenaH * 0.35
	mx := margin
	my := margin
	if maxMarginX > 0 && mx > maxMarginX {
		mx = maxMarginX
	}
	if maxMarginY > 0 && my > maxMarginY {
		my = maxMarginY
	}
	return [MaxSeats]Vec2{
		{X: arenaW * 0.5, Y: my},          // Seat 0: North (Cyan)
		{X: arenaW * 0.5, Y: arenaH - my}, // Seat 1: South (Emerald)
		{X: arenaW - mx, Y: arenaH * 0.5}, // Seat 2: East (Amber)
		{X: mx, Y: arenaH * 0.5},          // Seat 3: West (Violet)
	}
}

// DefaultWidescreenCornerAnchors returns balanced 4-corner widescreen anchor coordinates
// (Seat 0: NW, Seat 1: SE, Seat 2: NE, Seat 3: SW) used when a map has no custom map_seat_anchors.
func DefaultWidescreenCornerAnchors(arenaW, arenaH, margin float64) [MaxSeats]Vec2 {
	if arenaW <= 0 {
		arenaW = 3200.0
	}
	if arenaH <= 0 {
		arenaH = 1800.0
	}
	if margin < 80.0 {
		margin = 175.0
	}
	maxMarginX := arenaW * 0.35
	maxMarginY := arenaH * 0.35
	mx := margin
	my := margin
	if maxMarginX > 0 && mx > maxMarginX {
		mx = maxMarginX
	}
	if maxMarginY > 0 && my > maxMarginY {
		my = maxMarginY
	}
	return [MaxSeats]Vec2{
		{X: mx, Y: my},                   // Seat 0: NW
		{X: arenaW - mx, Y: arenaH - my}, // Seat 1: SE (opposite Seat 0 for 1v1 symmetry)
		{X: arenaW - mx, Y: my},          // Seat 2: NE
		{X: mx, Y: arenaH - my},          // Seat 3: SW
	}
}

const (
	// FactionRingHalfFactor matches ArenaViewport.tsx (halfR = size * 0.48) so the authoritative
	// circular hitbox aligns 1:1 with the outer faction/shield ring rendered around every unit.
	FactionRingHalfFactor = 0.48
	// BaseFactionRingPadPx is the outer ring padding for Command Bases and Flagships.
	BaseFactionRingPadPx = 12.0
	// LeaderFactionRingPadPx is the outer ring padding for Squad Leaders.
	LeaderFactionRingPadPx = 7.0
	// ShipFactionRingPadPx is the outer ring padding for standard mobile units.
	ShipFactionRingPadPx = 4.0
)

// UnitHitboxRadius returns the authoritative circular collision & projectile hitbox radius,
// matching the outer faction/shield ring (sizePx * 0.48 + rolePad) even when shields are broken.
func UnitHitboxRadius(u *Unit) float64 {
	if u == nil {
		return 26.0
	}
	sizePx := u.UnitSizePx
	if sizePx <= 0 {
		sizePx = models.DefaultSPAUnitSizePx(u.UnitType, u.IsBase, u.WeightClass)
	}
	pad := ShipFactionRingPadPx
	if u.IsBase {
		pad = BaseFactionRingPadPx
	} else if u.IsSquadLeader {
		pad = LeaderFactionRingPadPx
	}
	return sizePx*FactionRingHalfFactor + pad
}
