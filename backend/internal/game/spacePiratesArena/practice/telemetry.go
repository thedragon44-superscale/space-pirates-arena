package practice

import "math"

const (
	// TelemetryWindowMs is the 5-second rolling window for Practice Mode DPS and accuracy.
	TelemetryWindowMs int64 = 5000

	telemetryBucketMs    int64 = 10
	telemetryBucketCount       = int(TelemetryWindowMs / telemetryBucketMs) // 500 buckets of 10ms
)

// TelemetrySnapshot holds the computed 5-second rolling combat telemetry metrics.
type TelemetrySnapshot struct {
	DpsDealt       float32
	DpsTaken       float32
	HitAccuracyPct float32
	LastTtkMs      uint32
}

// Telemetry tracks zero-allocation 5-second rolling DPS, shot accuracy, and per-target TTK.
type Telemetry struct {
	dmgDealt   [telemetryBucketCount]float64
	dmgTaken   [telemetryBucketCount]float64
	shotsFired [telemetryBucketCount]uint32
	shotsHit   [telemetryBucketCount]uint32

	lastBucket  int64
	hasBucket   bool
	engagedAtMs map[uint32]int64
	lastTtkMs   uint32
}

// NewTelemetry allocates a Telemetry instance with pre-sized engaged-target storage.
func NewTelemetry() Telemetry {
	return Telemetry{
		engagedAtMs: make(map[uint32]int64, 32),
	}
}

// Reset zeroes all rolling ring buffers, TTK history, and engaged target timestamps.
func (t *Telemetry) Reset(nowMs int64) {
	if t == nil {
		return
	}
	clear(t.dmgDealt[:])
	clear(t.dmgTaken[:])
	clear(t.shotsFired[:])
	clear(t.shotsHit[:])
	if t.engagedAtMs == nil {
		t.engagedAtMs = make(map[uint32]int64, 32)
	} else {
		clear(t.engagedAtMs)
	}
	t.lastTtkMs = 0
	if nowMs < 0 {
		nowMs = 0
	}
	t.lastBucket = nowMs / telemetryBucketMs
	t.hasBucket = true
}

// ClearEngagedTargets drops tracked first-hit timestamps (e.g. when clearing Practice enemies).
func (t *Telemetry) ClearEngagedTargets() {
	if t == nil || t.engagedAtMs == nil {
		return
	}
	clear(t.engagedAtMs)
}

func (t *Telemetry) advance(nowMs int64) int {
	if nowMs < 0 {
		nowMs = 0
	}
	curBucket := nowMs / telemetryBucketMs
	if !t.hasBucket {
		t.lastBucket = curBucket
		t.hasBucket = true
		return int(curBucket % int64(telemetryBucketCount))
	}
	if curBucket > t.lastBucket {
		delta := curBucket - t.lastBucket
		if delta >= int64(telemetryBucketCount) {
			clear(t.dmgDealt[:])
			clear(t.dmgTaken[:])
			clear(t.shotsFired[:])
			clear(t.shotsHit[:])
		} else {
			for b := t.lastBucket + 1; b <= curBucket; b++ {
				idx := int(b % int64(telemetryBucketCount))
				t.dmgDealt[idx] = 0
				t.dmgTaken[idx] = 0
				t.shotsFired[idx] = 0
				t.shotsHit[idx] = 0
			}
		}
		t.lastBucket = curBucket
	}
	return int(t.lastBucket % int64(telemetryBucketCount))
}

// RecordDamageDealt records outgoing player damage against Practice hostiles.
func (t *Telemetry) RecordDamageDealt(nowMs int64, amount float64) {
	if t == nil || amount <= 0 {
		return
	}
	idx := t.advance(nowMs)
	t.dmgDealt[idx] += amount
}

// RecordDamageTaken records incoming hostile damage against player units.
func (t *Telemetry) RecordDamageTaken(nowMs int64, amount float64) {
	if t == nil || amount <= 0 {
		return
	}
	idx := t.advance(nowMs)
	t.dmgTaken[idx] += amount
}

// RecordShotFired records a player weapon discharge inside the 5s rolling window.
func (t *Telemetry) RecordShotFired(nowMs int64) {
	if t == nil {
		return
	}
	idx := t.advance(nowMs)
	t.shotsFired[idx]++
}

// RecordShotHit records a player projectile hit inside the 5s rolling window.
func (t *Telemetry) RecordShotHit(nowMs int64) {
	if t == nil {
		return
	}
	idx := t.advance(nowMs)
	t.shotsHit[idx]++
}

// RecordTargetEngaged records the first-hit timestamp for entityID (preserving earliest hit for TTK).
func (t *Telemetry) RecordTargetEngaged(entityID uint32, nowMs int64) {
	if t == nil || entityID == 0 {
		return
	}
	if t.engagedAtMs == nil {
		t.engagedAtMs = make(map[uint32]int64, 32)
	}
	if _, exists := t.engagedAtMs[entityID]; !exists {
		if nowMs < 0 {
			nowMs = 0
		}
		t.engagedAtMs[entityID] = nowMs
	}
}

// RecordTargetKilled computes and records TTK (minimum 1ms) for an engaged enemy entityID.
func (t *Telemetry) RecordTargetKilled(entityID uint32, nowMs int64) {
	if t == nil || entityID == 0 || t.engagedAtMs == nil {
		return
	}
	startMs, ok := t.engagedAtMs[entityID]
	if !ok {
		return
	}
	delete(t.engagedAtMs, entityID)
	if nowMs < startMs {
		return
	}
	elapsed := nowMs - startMs
	if elapsed <= 0 {
		elapsed = 1
	}
	if elapsed > math.MaxUint32 {
		elapsed = math.MaxUint32
	}
	t.lastTtkMs = uint32(elapsed)
}

// Snapshot advances the 5-second rolling window to nowMs and returns aggregated metrics.
func (t *Telemetry) Snapshot(nowMs int64) TelemetrySnapshot {
	if t == nil {
		return TelemetrySnapshot{}
	}
	t.advance(nowMs)

	var sumDealt, sumTaken float64
	var sumFired, sumHit uint64
	for i := 0; i < telemetryBucketCount; i++ {
		sumDealt += t.dmgDealt[i]
		sumTaken += t.dmgTaken[i]
		sumFired += uint64(t.shotsFired[i])
		sumHit += uint64(t.shotsHit[i])
	}

	const windowSec = float64(TelemetryWindowMs) / 1000.0 // 5.0s
	var acc float32
	if sumFired > 0 {
		acc = float32(math.Min(100.0, (float64(sumHit)*100.0)/float64(sumFired)))
	}

	return TelemetrySnapshot{
		DpsDealt:       float32(sumDealt / windowSec),
		DpsTaken:       float32(sumTaken / windowSec),
		HitAccuracyPct: acc,
		LastTtkMs:      t.lastTtkMs,
	}
}

// Forwarding telemetry helpers on Controller for clean bridge call sites.

func (c *Controller) RecordDamageDealt(nowMs int64, amount float64) {
	if c != nil {
		c.Telemetry.RecordDamageDealt(nowMs, amount)
	}
}

func (c *Controller) RecordDamageTaken(nowMs int64, amount float64) {
	if c != nil {
		c.Telemetry.RecordDamageTaken(nowMs, amount)
	}
}

func (c *Controller) RecordShotFired(nowMs int64) {
	if c != nil {
		c.Telemetry.RecordShotFired(nowMs)
	}
}

func (c *Controller) RecordShotHit(nowMs int64) {
	if c != nil {
		c.Telemetry.RecordShotHit(nowMs)
	}
}

func (c *Controller) RecordTargetEngaged(entityID uint32, nowMs int64) {
	if c != nil {
		c.Telemetry.RecordTargetEngaged(entityID, nowMs)
	}
}

func (c *Controller) RecordTargetKilled(entityID uint32, nowMs int64) {
	if c != nil {
		c.Telemetry.RecordTargetKilled(entityID, nowMs)
	}
}

func (c *Controller) Snapshot(nowMs int64) TelemetrySnapshot {
	if c == nil {
		return TelemetrySnapshot{}
	}
	return c.Telemetry.Snapshot(nowMs)
}
