# CLI Handoff: Fix Space Pirate's Arena Harvester Resource Collection Bug

## Summary
Harvesters in Space Pirate's Arena (SPA) spawn and fly to the center/nodes on authored Arena maps (e.g., Map #2) but fail to collect cargo (`u.CargoHeld` stays `0`, never enters `RETURN`, never drops cargo pods on death) in both Round 1 and Round 2.

Database configs (`spa_rulesets`, `spa_unit_configs`, `spa_resources`) and `stepHarvesterAI` (`spa_ai.go`) are valid. The regression is caused by **two backend bugs in `backend/internal/game/envphysics/world.go`** plus **one map blueprint hazard conflict on Map #2 (`Thera Voss`)**.

---

## Root Causes

### 1. Hardcoded `asteroid_belt` Resource Block (`envphysics/world.go:1019-1022`)
`spa_resources.allowed_object_types` in PostgreSQL explicitly allows `ore` and `metal` on `asteroid_belt` (used by Map #2's `Voss Belt 01`, `blueprint_id = 16`). However, `isResourceAllowedOnObjectType` hard-blocks `asteroid_belt`:

```go
func isResourceAllowedOnObjectType(resourceKey, objectType string, allowedByRes map[string][]string) bool {
	if objectType == "asteroid_belt" || objectType == "comet" {
		return false
	}
```

Because of this veto, every `is_node: true` component on `asteroid_belt` objects gets `ResourceKey = ""` at spawn time and is ignored by harvesters.

### 2. Broken Non-Specialty Fallback in `FindNearestResourceNode` (`envphysics/world.go:1174-1200`)
When a harvester cannot find its specialty resource node, `stepHarvesterAI` (`backend/internal/game/spacePiratesArena/spa_ai.go:327`) calls the fallback:

```go
nodeAny, ok := world.FindNearestResourceNode(u.Pos, "")
```

However, `envphysics/world.go:1189` checks:

```go
res, ok := resources[c.ResourceKey]
if !ok || res.HarvesterUnitClass != harvesterClass {
	continue
}
```

When `harvesterClass == ""`, `res.HarvesterUnitClass != ""` is always true, so the fallback **always returns `nil, false`**. Harvesters then fall through to `PATROL` (`spa_ai.go:335`) and park near arena center instead of harvesting non-specialty nodes at `tuning.NonSpecialtyHarvestMult`.

### 3. Map #2 Blueprint Hazard Conflict (`Thera Voss`, `blueprint_id = 14`)
On `Thera Voss` (`gas_giant`), `is_node: true` is placed on the `gas_core` component.
- `ComputeHazardAvoidanceVector` (`backend/internal/game/spacePiratesArena/spa_env_physics.go:153`) triggers urgent `EVADE` for `gas_core` at `c.Radius + 105.0`.
- `stepHarvesterAI` (`spa_ai.go:346`) requires `dist <= targetNode.Radius + harvestOrbitOffset (34.0) + 22.0` (`Radius + 56.0`) to mine.
- Harvesters are pushed away before they can ever enter mining range of `gas_core`.

---

## Required Changes

### 1. Edit `backend/internal/game/envphysics/world.go`
1. **In `isResourceAllowedOnObjectType` (~line 1019):** Remove `"asteroid_belt"` from the hardcoded veto (or remove the hardcoded `if` entirely so PostgreSQL `spa_resources.allowed_object_types` is the single source of truth):

```go
func isResourceAllowedOnObjectType(resourceKey, objectType string, allowedByRes map[string][]string) bool {
	if objectType == "comet" {
		return false
	}
```

*(Prefer removing the hardcoded check completely if `comet` is already excluded by `spa_resources.allowed_object_types` in Postgres.)*

2. **In `FindNearestResourceNode` (~line 1188):** Allow empty `harvesterClass` to match any valid resource node:

```go
			res, ok := resources[c.ResourceKey]
			if !ok || (harvesterClass != "" && res.HarvesterUnitClass != harvesterClass) {
				continue
			}
```

### 2. Add Regression Tests
Add unit tests (in `backend/internal/game/envphysics/` and/or `backend/internal/game/spacePiratesArena/spa_room_test.go`) covering:
1. `asteroid_belt` components with `is_node: true` retain/roll valid `ResourceKey` when `asteroid_belt` is present in `allowed_object_types`.
2. `World.FindNearestResourceNode(pos, "")` returns the nearest valid resource node regardless of `HarvesterUnitClass`.
3. `World.FindNearestResourceNode(pos, "mining_barge")` still filters strictly to `mining_barge` nodes.

### 3. Blueprint Data Fix (Map #2 — `Thera Voss`, `blueprint_id = 14`)
In the Admin Map/Blueprint Editor (or Postgres `env_blueprints`), move `is_node: true` (and `slot_tier: "mid"`) on `Thera Voss` from `gas_core` to `gas_deep` (which `plasma_skimmer` is exempt from evading in `spa_env_physics.go:162`) or `gas_outer`.

---

## Verification & Build Steps

```bash
cd ~/fleets-mercy/backend

# 1. Run test suite
go test -v ./internal/game/envphysics/... ./internal/game/spacePiratesArena/...

# 2. Rebuild server binary
go build -o server ./cmd/server

# 3. Restart backend service on Pi
sudo systemctl restart fleets-mercy
# (or check exact service name if different)
```

### Manual Gameplay Verification (Map #2)
1. Start a Round 1 match on Map #2 and deploy `mining_barge`, `plasma_skimmer`, and `grav_extractor`.
2. Confirm `mining_barge` flies to `Voss Belt 01` nodes, fills cargo, returns to Corner Base, and increments `RES`.
3. Confirm a harvester whose specialty node is absent falls back to an available node at `nonSpecialtyHarvestMult` (`0.65x`) instead of idling in `PATROL`.
4. Trigger a Round 2 Rematch and confirm harvesting continues working cleanly.
