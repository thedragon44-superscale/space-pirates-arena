package spacePiratesArena

import (
	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"

	"github.com/gorilla/websocket"
)

const (
	TickRateHz          = 60
	MaxSeats            = 4
	eventTTLTicks       = 15 // ~250ms at 60Hz; clients deduplicate by event_id
	clientSendQueueSize = 1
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

type Seat struct {
	SeatIndex           int8
	Kind                SpacePiratesArena.SeatKind
	Occupied            bool
	Conn                *websocket.Conn
	PlayerID            int
	Username            string
	AIDifficulty        SpacePiratesArena.AIDifficulty
	AIPresetKey         string
	AICommanderID       int
	AIDeployProfile     *models.AIDeployProfile
	AISquadCursor       int
	LoadoutSlot         uint8
	Loadout             models.SPAPlayerLoadout
	ResourceCurrent     int32
	ResourceMax         int32
	PassiveCapitalAccum float64
	MinDeployCost       int32
	BaseUnitID          string
	BaseAlive           bool
	Eliminated          bool
	EliminationReason   SpacePiratesArena.EliminationReason
	DeployCooldown      int
	NextAIDecision      uint64
	Milestone75Sent     bool
	Milestone90Sent     bool

	// Match statistics
	TotalHarvested int32
	TotalStolen    int32
	Kills          uint16
	Losses         uint16
	SeriesWins     uint16
}

type Unit struct {
	ID            string
	UnitType      string
	OwnerID       string
	SeatIndex     int8
	WeightClass   int
	IsBase        bool
	UnifiedVitals bool // true for Corner Command Base (single unified shield & hull pool)
	IsHarvester   bool
	IsCommandShip bool

	Pos   Vec2
	Vel   Vec2
	Angle float64

	// Quadrant vitals (for ships) & unified vitals (for Corner Command Base)
	Shields       QuadrantVitals
	Hull          QuadrantVitals
	UnifiedShield float64
	UnifiedHull   float64
	ShieldBase    float64
	HullBase      float64

	Speed         float64
	TurnRate      float64
	IsFiring      bool
	IsDestroyed   bool
	IsSquadLeader bool
	SquadID       int32
	BattalionID   int32
	Formation     string
	Doctrine      string
	SlotOffset    int
	AIState       string
	AIBehavior    string

	// Combat
	Cooldown         int
	MaxCooldown      int
	DamagePerShot    float64
	ProjectileSpeed  float64
	ProjectileRange  float64
	OptimalRange     float64
	ProjType         string
	CanFire          bool
	LastAttackerID   string
	LastAttackerSeat int8
	LastAttackedTick uint64
	LastDamagedTick  uint64

	// Cryo, Rally & Repair Resupply Loop
	CryoRadius      float64
	CryoDuration    int
	CryoSlow        float64
	RallyAuraRadius float64
	RepairSupply    float64
	RepairSupplyMax float64
	RepairTargetID  string
	SweepPhase      float64

	// Env physics runtime state
	IsStealthed  bool
	EnvDragScale float64
	EnvAccel     Vec2

	// Harvester Cargo & Pure-Harvest Loop
	ResourceKey       string
	ResourceType      SpacePiratesArena.ResourceType
	TargetClusterID   uint32
	TargetNodeID      uint32
	TargetCargoDropID uint32
	CargoHeld         int32
	CargoCapacity     int32
	CargoFracAccum    float64
	HarvestRatePerSec int32
	CarryingStolen    bool

	// Movement steering memory
	FlankSide      int8
	FlankHoldTicks int
}

type Projectile struct {
	ID            string
	OwnerID       string
	ShooterUnitID string
	SeatIndex     int8
	ProjType      string
	Pos           Vec2
	PrevPos       Vec2
	JustSpawned   bool
	Vel           Vec2
	Life          int
	Damage        float64
	CryoRadius    float64
	CryoDuration  int
	CryoSlow      float64
	RefractedBy   map[uint32]bool
}

type CryoCloud struct {
	ID             uint32
	OwnerID        string
	SeatIndex      int8
	Pos            Vec2
	Radius         float64
	RemainingTicks uint16
	MaxTicks       uint16
	SlowFactor     float64
	DamagePerTick  float64
}

type CargoDrop struct {
	ID                uint32
	Pos               Vec2
	Amount            int32
	ResourceKey       string
	ResourceType      SpacePiratesArena.ResourceType
	OriginalSeatIndex int8
	RemainingTicks    uint16
	MaxTicks          uint16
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

// SeatSpawnPoints returns the 4 corner bay coordinates for Corner Bases and fleet launches.
func SeatSpawnPoints(arenaW, arenaH float64) [MaxSeats]Vec2 {
	return SeatSpawnPointsWithMargin(arenaW, arenaH, 175.0)
}

// SeatSpawnPointsWithMargin returns the 4 corner bay coordinates using a DB-configured inset margin.
func SeatSpawnPointsWithMargin(arenaW, arenaH, margin float64) [MaxSeats]Vec2 {
	if margin < 80.0 {
		margin = 175.0
	}
	return [MaxSeats]Vec2{
		{X: margin, Y: margin},                  // Seat 0: NW (Cyan)
		{X: arenaW - margin, Y: margin},         // Seat 1: NE (Emerald)
		{X: margin, Y: arenaH - margin},         // Seat 2: SW (Amber)
		{X: arenaW - margin, Y: arenaH - margin}, // Seat 3: SE (Violet)
	}
}

// UnitHitboxRadius returns the authoritative collision radius for a unit (larger for Corner Base).
func UnitHitboxRadius(u *Unit) float64 {
	if u == nil {
		return 18.0
	}
	if u.IsBase {
		return 56.0
	}
	return envphysics.ShipHitboxRadius(u.UnitType, u.WeightClass)
}
