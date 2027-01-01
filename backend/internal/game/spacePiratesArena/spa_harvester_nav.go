package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/mathutil"
)

const (
	harvNavGoalNone     uint8 = 0
	harvNavGoalApproach uint8 = 1
	harvNavGoalReturn   uint8 = 2

	harvNavBaseCellSize = 96.0
	harvNavMaxCols      = 64
	harvNavMaxRows      = 40
	harvNavDirectDist   = 210.0
	harvNavDiagCost     = float32(1.41421356)
	harvNavInf          = float32(1e18)
)

type astarNode struct {
	idx int32
	f   float32
}

// harvesterNavCache is lazily constructed at most once per tick inside harvesterFieldContext
// whenever at least one harvester refreshes its route. Per-seat threat/congestion layers are
// also computed lazily on demand and scratch buffers use a generation counter to avoid clearing.
type harvesterNavCache struct {
	world       *WorldState
	unitsBySeat *[MaxSeats][]*Unit
	seats       *[MaxSeats]Seat

	builtBase   bool
	cellSize    float64
	invCell     float64
	cols        int
	rows        int
	baseBlocked []bool
	riftBlocked []bool
	baseCost    []float32
	gasDeepCost []float32

	seatBuilt  [MaxSeats]bool
	seatThreat [MaxSeats][]float32
	seatCong   [MaxSeats][]float32

	// Reusable A* scratch slices (generation-stamped)
	tickPrepared bool
	gen          uint32
	gScore       []float32
	cameFrom     []int32
	seenGen      []uint32
	closed       []uint32
	heap         []astarNode
	revScratch   []Vec2
}

// beginTick binds the current tick's world/unit snapshots and invalidates lazy grid/seat flags
// while preserving all allocated backing slices for zero-alloc steady-state replanning.
func (g *harvesterNavCache) beginTick(world *WorldState, unitsBySeat *[MaxSeats][]*Unit, seats *[MaxSeats]Seat) {
	g.world = world
	g.unitsBySeat = unitsBySeat
	g.seats = seats
	g.builtBase = false
	for i := 0; i < MaxSeats; i++ {
		g.seatBuilt[i] = false
	}
	g.tickPrepared = true
}

func (g *harvesterNavCache) ensureBase() {
	if g.builtBase || g.world == nil || g.world.ArenaWidth <= 0 || g.world.ArenaHeight <= 0 {
		return
	}
	g.builtBase = true
	w, h := g.world.ArenaWidth, g.world.ArenaHeight
	cs := harvNavBaseCellSize
	if w/cs > harvNavMaxCols {
		cs = math.Ceil(w / harvNavMaxCols)
	}
	if h/cs > harvNavMaxRows {
		cs = math.Ceil(h / harvNavMaxRows)
	}
	g.cellSize = cs
	g.invCell = 1.0 / cs
	g.cols = int(math.Ceil(w / cs))
	g.rows = int(math.Ceil(h / cs))
	if g.cols < 1 {
		g.cols = 1
	}
	if g.rows < 1 {
		g.rows = 1
	}
	n := g.cols * g.rows
	if len(g.baseBlocked) != n {
		g.baseBlocked = make([]bool, n)
		g.riftBlocked = make([]bool, n)
		g.baseCost = make([]float32, n)
		g.gasDeepCost = make([]float32, n)
		g.gScore = make([]float32, n)
		g.cameFrom = make([]int32, n)
		g.seenGen = make([]uint32, n)
		g.closed = make([]uint32, n)
		g.gen = 0
		if cap(g.heap) < 128 {
			g.heap = make([]astarNode, 0, 128)
		}
		if cap(g.revScratch) < 64 {
			g.revScratch = make([]Vec2, 0, 64)
		}
	} else {
		clear(g.baseBlocked)
		clear(g.riftBlocked)
		clear(g.baseCost)
		clear(g.gasDeepCost)
	}

	if g.world.Env == nil || len(g.world.Env.Objects) == 0 {
		return
	}

	// Baseline harvester hitbox radius for shared static obstacle/hazard inflation
	const baseShipR = 34.0
	for _, obj := range g.world.Env.Objects {
		if obj == nil || obj.ObjectType == "nebula_field" {
			continue
		}
		for _, c := range obj.Components {
			if c == nil || c.Radius <= 0 {
				continue
			}
			switch {
			case c.Kind == "gas_core", c.Kind == "comet_core":
				g.stampCircle(c.Pos.X, c.Pos.Y, c.Radius+baseShipR+65.0, c.Radius+baseShipR+130.0, true, false, 5.0, false)
			case c.Kind == "gas_deep":
				g.stampCircle(c.Pos.X, c.Pos.Y, 0, c.Radius+baseShipR+28.0, false, false, 6.0, true)
			case c.Kind == "rift_core":
				g.stampCircle(c.Pos.X, c.Pos.Y, c.Radius+baseShipR+40.0, c.Radius+baseShipR+85.0, false, true, 3.0, false)
			case obj.ObjectType != "gas_giant" && envphysics.IsSolidBlockingComponent(c.Kind):
				g.stampCircle(c.Pos.X, c.Pos.Y, c.Radius+baseShipR+12.0, c.Radius+baseShipR+55.0, true, false, 1.8, false)
			}
		}
	}
}

func (g *harvesterNavCache) stampCircle(cx, cy, blockR, softR float64, markBaseBlock, markRiftBlock bool, maxSoftCost float32, isGasDeep bool) {
	maxR := math.Max(blockR, softR)
	if maxR <= 0 {
		return
	}
	c0 := clampInt(int(math.Floor((cx-maxR)*g.invCell)), 0, g.cols-1)
	c1 := clampInt(int(math.Floor((cx+maxR)*g.invCell)), 0, g.cols-1)
	r0 := clampInt(int(math.Floor((cy-maxR)*g.invCell)), 0, g.rows-1)
	r1 := clampInt(int(math.Floor((cy+maxR)*g.invCell)), 0, g.rows-1)
	blockRSq := blockR * blockR
	softRSq := softR * softR

	for r := r0; r <= r1; r++ {
		py := (float64(r) + 0.5) * g.cellSize
		dy := py - cy
		dySq := dy * dy
		rowOff := r * g.cols
		for c := c0; c <= c1; c++ {
			px := (float64(c) + 0.5) * g.cellSize
			dx := px - cx
			dSq := dx*dx + dySq
			idx := rowOff + c
			if blockR > 0 && dSq <= blockRSq {
				if markBaseBlock {
					g.baseBlocked[idx] = true
				}
				if markRiftBlock {
					g.riftBlocked[idx] = true
				}
				continue
			}
			if maxSoftCost > 0 && softR > 0 && dSq <= softRSq {
				falloff := float32(1.0)
				if softR > blockR+1.0 {
					d := math.Sqrt(dSq)
					falloff = float32(clampFloat(1.0-(d-blockR)/(softR-blockR), 0.2, 1.0))
				}
				add := maxSoftCost * falloff
				if isGasDeep {
					if add > g.gasDeepCost[idx] {
						g.gasDeepCost[idx] = add
					}
				} else {
					if add > g.baseCost[idx] {
						g.baseCost[idx] = add
					}
				}
			}
		}
	}
}

func (g *harvesterNavCache) ensureSeat(seatIdx int8) {
	if seatIdx < 0 || int(seatIdx) >= MaxSeats || g.seatBuilt[seatIdx] {
		return
	}
	g.ensureBase()
	g.seatBuilt[seatIdx] = true
	n := g.cols * g.rows
	var threat, cong []float32
	if len(g.seatThreat[seatIdx]) != n {
		threat = make([]float32, n)
		cong = make([]float32, n)
		g.seatThreat[seatIdx] = threat
		g.seatCong[seatIdx] = cong
	} else {
		threat = g.seatThreat[seatIdx]
		cong = g.seatCong[seatIdx]
		clear(threat)
		clear(cong)
	}

	addRadial := func(layer []float32, cx, cy, radius float64, peak, edge float32) {
		c0 := clampInt(int(math.Floor((cx-radius)*g.invCell)), 0, g.cols-1)
		c1 := clampInt(int(math.Floor((cx+radius)*g.invCell)), 0, g.cols-1)
		r0 := clampInt(int(math.Floor((cy-radius)*g.invCell)), 0, g.rows-1)
		r1 := clampInt(int(math.Floor((cy+radius)*g.invCell)), 0, g.rows-1)
		rSq := radius * radius
		for r := r0; r <= r1; r++ {
			py := (float64(r) + 0.5) * g.cellSize
			dy := py - cy
			dySq := dy * dy
			rowOff := r * g.cols
			for c := c0; c <= c1; c++ {
				px := (float64(c) + 0.5) * g.cellSize
				dx := px - cx
				dSq := dx*dx + dySq
				if dSq > rSq {
					continue
				}
				t := float32(1.0 - math.Sqrt(dSq)/radius)
				layer[rowOff+c] += edge + (peak-edge)*t
			}
		}
	}

	if g.unitsBySeat != nil {
		for s := int8(0); s < MaxSeats; s++ {
			for _, u := range g.unitsBySeat[s] {
				if u == nil || u.IsDestroyed {
					continue
				}
				if AreSeatsAllied(g.seats, seatIdx, s) {
					if u.IsBase {
						continue
					}
					// Friendly congestion cost (used on APPROACH; returning harvesters have active right-of-way)
					addRadial(cong, u.Pos.X, u.Pos.Y, 165.0, 2.2, 0.5)
					continue
				}
				if u.IsStealthed {
					continue
				}
				if u.IsBase {
					// Heavy avoidance around enemy flagship/base firing envelope
					addRadial(threat, u.Pos.X, u.Pos.Y, 480.0, 14.0, 3.0)
					continue
				}
				if u.IsHarvester {
					addRadial(cong, u.Pos.X, u.Pos.Y, 140.0, 1.0, 0.25)
					continue
				}
				// Hostile combat ship threat (stacks naturally inside active dogfights)
				wScale := float32(1.0)
				if u.WeightClass >= 4 {
					wScale = 1.25
				}
				addRadial(threat, u.Pos.X, u.Pos.Y, 360.0, 7.5*wScale, 1.5*wScale)
			}
		}
	}

	// Active enemy tactical fields (Cryo, Graviton, PlasmaBurn, EmpStatic, ProximityMine) threaten harvesters
	if g.world != nil {
		for _, f := range g.world.Fields {
			if f == nil || AreSeatsAllied(g.seats, seatIdx, f.SeatIndex) || f.Radius <= 0 || f.Kind == SpacePiratesArena.FieldKindNaniteCloud {
				continue
			}
			addRadial(threat, f.Pos.X, f.Pos.Y, f.Radius+45.0, 4.5, 1.5)
		}
	}
}

func (g *harvesterNavCache) worldToCell(x, y float64) (int, int) {
	c := clampInt(int(math.Floor(x*g.invCell)), 0, g.cols-1)
	r := clampInt(int(math.Floor(y*g.invCell)), 0, g.rows-1)
	return c, r
}

func (g *harvesterNavCache) cellCenter(c, r int) Vec2 {
	return Vec2{
		X: clampFloat((float64(c)+0.5)*g.cellSize, 40.0, g.world.ArenaWidth-40.0),
		Y: clampFloat((float64(r)+0.5)*g.cellSize, 40.0, g.world.ArenaHeight-40.0),
	}
}

func (g *harvesterNavCache) isBlockedFor(idx int, ignoreRift bool) bool {
	if g.baseBlocked[idx] {
		return true
	}
	return !ignoreRift && g.riftBlocked[idx]
}

func (g *harvesterNavCache) extraCostFor(idx int, seatIdx int8, ignoreGasDeep, includeCongestion bool) float32 {
	cost := g.baseCost[idx]
	if !ignoreGasDeep {
		cost += g.gasDeepCost[idx]
	}
	if seatIdx >= 0 && int(seatIdx) < MaxSeats {
		if g.seatThreat[seatIdx] != nil {
			cost += g.seatThreat[seatIdx][idx]
		}
		if includeCongestion && g.seatCong[seatIdx] != nil {
			cost += g.seatCong[seatIdx][idx]
		}
	}
	return cost
}

func (g *harvesterNavCache) nearestPassableCell(c, r int, ignoreRift bool) (int, int) {
	if !g.isBlockedFor(r*g.cols+c, ignoreRift) {
		return c, r
	}
	for rad := 1; rad <= 4; rad++ {
		for dr := -rad; dr <= rad; dr++ {
			for dc := -rad; dc <= rad; dc++ {
				if dc != -rad && dc != rad && dr != -rad && dr != rad {
					continue
				}
				nc, nr := c+dc, r+dr
				if nc < 0 || nc >= g.cols || nr < 0 || nr >= g.rows {
					continue
				}
				if !g.isBlockedFor(nr*g.cols+nc, ignoreRift) {
					return nc, nr
				}
			}
		}
	}
	return c, r
}

func (g *harvesterNavCache) findPath(u *Unit, dest Vec2) []Vec2 {
	return g.findPathInto(u, dest, true, nil)
}

func (g *harvesterNavCache) findPathWithOpts(u *Unit, dest Vec2, includeCongestion bool) []Vec2 {
	return g.findPathInto(u, dest, includeCongestion, nil)
}

func (g *harvesterNavCache) findPathInto(u *Unit, dest Vec2, includeCongestion bool, dst []Vec2) []Vec2 {
	if u == nil || g.world == nil {
		return dst[:0]
	}
	g.ensureBase()
	if g.cols == 0 || g.rows == 0 {
		return dst[:0]
	}
	g.ensureSeat(u.SeatIndex)

	ignoreGasDeep := isUnitImmuneGasDeep(u)
	ignoreRift := isUnitImmuneRiftCore(u)
	seatIdx := u.SeatIndex

	sc, sr := g.worldToCell(u.Pos.X, u.Pos.Y)
	gc, gr := g.worldToCell(dest.X, dest.Y)
	gc, gr = g.nearestPassableCell(gc, gr, ignoreRift)
	startIdx := int32(sr*g.cols + sc)
	goalIdx := int32(gr*g.cols + gc)
	if startIdx == goalIdx {
		return append(dst[:0], dest)
	}

	g.gen++
	if g.gen == 0 {
		clear(g.seenGen)
		clear(g.closed)
		g.gen = 1
	}
	gen := g.gen
	g.seenGen[startIdx] = gen
	g.gScore[startIdx] = 0
	g.cameFrom[startIdx] = -1
	g.heap = g.heap[:0]
	g.heapPush(astarNode{idx: startIdx, f: octileHeuristic(sc, sr, gc, gr)})

	dirs := [8][2]int{
		{1, 0}, {-1, 0}, {0, 1}, {0, -1},
		{1, 1}, {1, -1}, {-1, 1}, {-1, -1},
	}

	found := false
	for len(g.heap) > 0 {
		cur := g.heapPop()
		if g.closed[cur.idx] == gen {
			continue
		}
		if cur.idx == goalIdx {
			found = true
			break
		}
		g.closed[cur.idx] = gen
		cc := int(cur.idx) % g.cols
		cr := int(cur.idx) / g.cols
		curG := g.gScore[cur.idx]

		for _, d := range dirs {
			nc, nr := cc+d[0], cr+d[1]
			if nc < 0 || nc >= g.cols || nr < 0 || nr >= g.rows {
				continue
			}
			nIdx := int32(nr*g.cols + nc)
			if g.closed[nIdx] == gen {
				continue
			}
			if nIdx != goalIdx && g.isBlockedFor(int(nIdx), ignoreRift) {
				continue
			}
			stepCost := float32(1.0)
			if d[0] != 0 && d[1] != 0 {
				// Prevent diagonal corner-cutting across solid obstacle corners
				if cur.idx != startIdx && nIdx != goalIdx {
					if g.isBlockedFor(cr*g.cols+nc, ignoreRift) || g.isBlockedFor(nr*g.cols+cc, ignoreRift) {
						continue
					}
				}
				stepCost = harvNavDiagCost
			}

			// Ignore threat/congestion cost on the final goal cell so docking isn't distorted
			extra := float32(0)
			if nIdx != goalIdx {
				extra = g.extraCostFor(int(nIdx), seatIdx, ignoreGasDeep, includeCongestion)
			}
			tentativeG := curG + stepCost*(1.0+extra)
			if g.seenGen[nIdx] != gen || tentativeG < g.gScore[nIdx] {
				g.seenGen[nIdx] = gen
				g.gScore[nIdx] = tentativeG
				g.cameFrom[nIdx] = cur.idx
				g.heapPush(astarNode{idx: nIdx, f: tentativeG + octileHeuristic(nc, nr, gc, gr)})
			}
		}
	}

	if !found {
		return dst[:0]
	}

	// Reconstruct cell-center path from start -> goal using reusable scratch slice
	rev := g.revScratch[:0]
	for cur := goalIdx; cur != -1 && cur != startIdx; cur = g.cameFrom[cur] {
		c := int(cur) % g.cols
		r := int(cur) / g.cols
		rev = append(rev, g.cellCenter(c, r))
	}
	g.revScratch = rev
	if len(rev) == 0 {
		return append(dst[:0], dest)
	}
	// Reverse in place
	for i, j := 0, len(rev)-1; i < j; i, j = i+1, j-1 {
		rev[i], rev[j] = rev[j], rev[i]
	}

	// Greedy 1-pass string-pulling across unobstructed, low-cost segments to eliminate grid zig-zag
	smoothed := dst[:0]
	if cap(smoothed) < 8 {
		smoothed = make([]Vec2, 0, 8)
	}
	anchor := u.Pos
	cur := 0
	for cur < len(rev) {
		best := cur
		for probe := len(rev) - 1; probe > cur; probe-- {
			if g.segmentSafeAndCheap(anchor, rev[probe], seatIdx, ignoreGasDeep, ignoreRift, includeCongestion) {
				best = probe
				break
			}
		}
		smoothed = append(smoothed, rev[best])
		anchor = rev[best]
		cur = best + 1
	}
	// Ensure exact destination is the terminal waypoint
	if len(smoothed) == 0 || math.Hypot(smoothed[len(smoothed)-1].X-dest.X, smoothed[len(smoothed)-1].Y-dest.Y) > 12.0 {
		smoothed = append(smoothed, dest)
	} else {
		smoothed[len(smoothed)-1] = dest
	}
	return smoothed
}

func (g *harvesterNavCache) segmentSafeAndCheap(a, b Vec2, seatIdx int8, ignoreGasDeep, ignoreRift, includeCongestion bool) bool {
	dx := b.X - a.X
	dy := b.Y - a.Y
	dist := math.Hypot(dx, dy)
	if dist < 1.0 {
		return true
	}
	step := g.cellSize * 0.45
	steps := int(math.Ceil(dist / step))
	sc, sr := g.worldToCell(a.X, a.Y)
	ec, er := g.worldToCell(b.X, b.Y)
	startCost := g.extraCostFor(sr*g.cols+sc, seatIdx, ignoreGasDeep, includeCongestion)
	endCost := g.extraCostFor(er*g.cols+ec, seatIdx, ignoreGasDeep, includeCongestion)
	maxAllowed := float32(math.Max(2.0, float64(startCost+endCost)*0.75))

	for i := 1; i < steps; i++ {
		t := float64(i) / float64(steps)
		px := a.X + dx*t
		py := a.Y + dy*t
		c, r := g.worldToCell(px, py)
		idx := r*g.cols + c
		if g.isBlockedFor(idx, ignoreRift) {
			return false
		}
		if g.extraCostFor(idx, seatIdx, ignoreGasDeep, includeCongestion) > maxAllowed {
			return false
		}
	}
	return true
}

func (g *harvesterNavCache) heapPush(node astarNode) {
	g.heap = append(g.heap, node)
	i := len(g.heap) - 1
	for i > 0 {
		p := (i - 1) >> 1
		if g.heap[p].f <= g.heap[i].f {
			break
		}
		g.heap[p], g.heap[i] = g.heap[i], g.heap[p]
		i = p
	}
}

func (g *harvesterNavCache) heapPop() astarNode {
	top := g.heap[0]
	last := len(g.heap) - 1
	g.heap[0] = g.heap[last]
	g.heap = g.heap[:last]
	n := last
	i := 0
	for {
		l := (i << 1) + 1
		if l >= n {
			break
		}
		smallest := l
		if r := l + 1; r < n && g.heap[r].f < g.heap[l].f {
			smallest = r
		}
		if g.heap[i].f <= g.heap[smallest].f {
			break
		}
		g.heap[i], g.heap[smallest] = g.heap[smallest], g.heap[i]
		i = smallest
	}
	return top
}

func octileHeuristic(c1, r1, c2, r2 int) float32 {
	dx := c1 - c2
	if dx < 0 {
		dx = -dx
	}
	dy := r1 - r2
	if dy < 0 {
		dy = -dy
	}
	if dx > dy {
		return float32(dx) + (harvNavDiagCost-1.0)*float32(dy)
	}
	return float32(dy) + (harvNavDiagCost-1.0)*float32(dx)
}

func clampInt(v, lo, hi int) int {
	return mathutil.ClampInt(v, lo, hi)
}

func clearHarvesterNavPath(u *Unit) {
	u.NavPath = u.NavPath[:0]
	u.NavGoalKind = harvNavGoalNone
	u.NextPathEvalTick = 0
}

// resolveHarvesterWaypoint returns the active waypoint toward dest using a cached, smoothed
// weighted A* route when beyond direct steering range. Falls back to dest if close or boxed in.
func resolveHarvesterWaypoint(
	u *Unit,
	dest Vec2,
	goalKind uint8,
	directDist float64,
	world *WorldState,
	ctx *harvesterFieldContext,
) Vec2 {
	if ctx == nil || world == nil {
		return dest
	}
	if directDist < harvNavDirectDist {
		directDist = harvNavDirectDist
	}
	dist := math.Hypot(dest.X-u.Pos.X, dest.Y-u.Pos.Y)
	if dist <= directDist {
		return dest
	}

	needReplan := u.NavGoalKind != goalKind || len(u.NavPath) == 0 || ctx.currentTick >= u.NextPathEvalTick
	if !needReplan && len(u.NavPath) > 0 {
		last := u.NavPath[len(u.NavPath)-1]
		if math.Hypot(last.X-dest.X, last.Y-dest.Y) > 140.0 {
			needReplan = true
		}
	}

	if needReplan {
		if ctx.nav == nil {
			ctx.nav = &harvesterNavCache{}
		}
		if !ctx.nav.tickPrepared || ctx.nav.world != world {
			ctx.nav.beginTick(world, ctx.unitsBySeat, ctx.seats)
		}
		// Returning harvesters receive active friendly corridor yielding, so on RETURN avoid
		// obstacles & enemy threat without detouring wide around own-faction escort clusters.
		includeCong := goalKind == harvNavGoalApproach
		u.NavPath = ctx.nav.findPathInto(u, dest, includeCong, u.NavPath[:0])
		u.NavGoalKind = goalKind
		u.NextPathEvalTick = ctx.currentTick + 36 + uint64(u.SeqID%19)
	}

	// Advance past reached intermediate waypoints
	advanceR := harvNavBaseCellSize * 0.85
	if ctx.nav != nil && ctx.nav.cellSize > 0 {
		advanceR = ctx.nav.cellSize * 0.85
	}
	for len(u.NavPath) > 1 && math.Hypot(u.NavPath[0].X-u.Pos.X, u.NavPath[0].Y-u.Pos.Y) <= advanceR {
		u.NavPath = u.NavPath[1:]
	}
	if len(u.NavPath) == 0 {
		return dest
	}
	return u.NavPath[0]
}
