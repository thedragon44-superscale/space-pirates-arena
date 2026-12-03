# CLI Handoff: 10 Pre-Built Aesthetic Command Base Map Objects

## Summary & Core Constraint
Implement **10 pre-built, non-customizable Command Base presets** selectable as map objects (`object_type: 'command_base'`) when authoring Space Pirate's Arena maps (for Base Defense / stationary base placements).

**CRITICAL — Purely Aesthetic Rule:**
- All 10 base presets are **strictly visual**.
- They **must share identical gameplay mechanics**: same unified circular hitbox, same `base_offload_radius`, same unified shield/hull vitals (from `spa_unit_configs` / `spa_rulesets`), same point-defense behavior, and same unit spawn/offload logic.
- Do **not** build a sub-component customization UI for bases in the Object Blueprint Creator. They are locked, pre-seeded presets that map authors simply pick and place (with seat assignment).
- Dynamic seat ownership is communicated by tinting each preset's signature lights, energy cores, and trim with the assigned **seat color**.

---

## Locked Roster: 10 Command Base Presets

| # | `visual_preset` Key | Display Name | Visual Silhouette | Signature Motion / Seat-Color Accent |
|---|---|---|---|---|
| 1 | `dread_sphere` | **Dread-Sphere** | Armored "Death Star" orb with equatorial trench and recessed dish | Dish charges with a slow seat-colored pulse; faint trench lights |
| 2 | `coriolis_ring` | **Coriolis Ring** | Hollow space station ring with 4–6 spokes and central hub | Outer ring rotates slowly; glowing hub core in seat color |
| 3 | `deep_space_satellite` | **Deep-Space Satellite** | Compact octagonal core with twin wide solar-wing arrays and comms mast | Rotating radar dish; blinking nav strobes on wingtips |
| 4 | `asteroid_bastion` | **Asteroid Bastion** | Hollowed-out craggy rock with bolted-on steel plates and hangar mouth | Seat-colored bay glow inside the rock; protruding antennae |
| 5 | `tri_spoke_citadel` | **Tri-Spoke Citadel** | Aggressive 3-arm Y-shaped military fortress with heavy tip pods | Turret hardpoints at the 3 tips; pulsing central command dome |
| 6 | `refinery_drydock` | **Refinery Drydock** | Brutalist rectangular platform with twin launch gantries and ore silos | Runway landing-strip lights chasing down the gantries |
| 7 | `hex_core_fortress` | **Hex-Core Fortress** | Heavy geometric hexagon framed by 6 thick outer armor bulwarks | Layered inner reactor vents that dim as unified shields drop |
| 8 | `obsidian_monolith` | **Obsidian Monolith** | Sharp diamond/chevron spire with 3 detached floating pylons | Detached pylons slowly orbit the core with thin energy tethers |
| 9 | `derelict_super_carrier` | **Derelict Super-Carrier** | Stationary, heavily armored flight-deck hull repurposed as a pirate base | Exposed engine glow at the stern; deck markings in seat color |
| 10 | `singularity_gate` | **Singularity Gate** | Two concentric hollow rings framing a suspended energy core | Counter-rotating rings with a swirling seat-colored plasma center |

---

## Implementation Scope

### 1. Database & Migration (PostgreSQL)
- Create an idempotent SQL migration seeding all 10 `command_base` blueprints into `env_blueprints` (or the active map-object catalog table) with `object_type = 'command_base'` and their `visual_preset` identifier.
- Store uniform collision/bounding radius values across all 10 rows so gameplay geometry is 100% identical regardless of which preset a map author selects.

### 2. Backend & FlatBuffers Telemetry (Go)
- Ensure the selected base's `visual_preset` (or preset enum/ID) is loaded from PostgreSQL and included in the FlatBuffers server state snapshot (`SPAServerState` / unit or env object payload) so the client knows which preset to render for each seat's base.
- Do **not** branch any physics, collision, damage, or AI logic on `visual_preset`.

### 3. Map Builder UI (React / TypeScript)
- Expose the 10 `command_base` presets in the Map Builder object picker so authors can select and place them on a map and assign them to a seat.
- Keep them read-only / non-customizable in the blueprint editor (no component-level editing required).

### 4. Direct WebGL Renderer (TypeScript / WebGL)
- Add procedural WebGL draw routines for all 10 `visual_preset` keys.
- Use the unit/seat's assigned color for all glowing cores, trim, deck markings, and indicator lights.
- Drive lightweight animations (slow ring rotation, radar sweep, chasing gantry lights, pulsing cores, shield-reactive dimming on `hex_core_fortress`) purely on the client using render time and existing unified shield ratio—zero extra network traffic.

---

## Verification Steps
1. Run the new idempotent PostgreSQL migration and verify all 10 `command_base` rows exist cleanly (and re-running the migration is a no-op).
2. Run backend tests and build (`go test ./... && go build -o server ./cmd/server`).
3. Run frontend typecheck/build (`npm run build` / `tsc --noEmit`).
4. In the Map Builder, place multiple different base presets on a test map and confirm they save, reload, and render with their distinct silhouettes.
5. Launch a match on that map and confirm:
   - Each seat's base renders its chosen preset tinted in the correct seat color with smooth WebGL motion.
   - Hitboxes, unified shield/hull damage, point-defense, and harvester offload behavior are identical across all 10 presets.
