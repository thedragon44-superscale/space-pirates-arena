# CLI Handoff: FleetDockCard CCG Party Arrangement + Hangar Backdrop

## Objective
Upgrade `src/components/common/FleetDockCard.tsx` into a Pokémon-style party arrangement and CCG Sync-Pair docking UI backed by the hangar WebP backdrop, with maximum at-a-glance readability, minimal text, atomic drag-and-drop slot reordering, and zero breaking changes across Arena Lobby, Barracks, Admin AI Naval Commander Studio, and Campaign Curated Loadout.

## Asset Placement & WebP Conversion
1. Save the attached hangar bay image as `public/assets/ui/hangar_bay_backdrop.jpg`.
2. Convert it to WebP:
   ```bash
   cwebp -q 84 -m 6 public/assets/ui/hangar_bay_backdrop.jpg -o public/assets/ui/hangar_bay_backdrop.webp
   ```
3. Reference `/assets/ui/hangar_bay_backdrop.webp` inside `FleetDockCard.tsx` as a static `<img>`.
   - Do **not** mount `MenuSpaceBackdrop` inside `FleetDockCard.tsx` (it is a `fixed inset-0` 2D canvas renderer).
   - Do **not** use `backdrop-filter: blur()` or continuous idle keyframe animations (keep Chrome/940MX compositor load minimal).

## Compatibility & Data-Driven Rules
- Keep all existing exports and props intact: `FORMATION_SLOTS`, `FORMATION_OPTIONS`, `DOCTRINE_OPTIONS`, `formatEnvObjectTypeLabel`, `doctrineUsesTargetRef`, `evaluateSquadConflicts`, `computeUnitDps`, `buildSquadsMap`, `UnitTelemetryTooltipBody`, `FleetDockCardProps`, `FleetDockCard`.
- Derive all stats, ceilings, colors, badges, and tooltips from `units`, `deployableUnits`, `squadsById`, `pilotDock.catalog`, `SQUAD_COLORS`, and `evaluateSquadSynergy(...)` — zero hardcoded hull rosters or stat ceilings.
- Import `getUnitDisplayRotationDeg` from `@/components/ui/tactical` if orienting docked hull sprites consistently.

## UI & Layout Spec
1. **Hangar Backdrop Layers (`relative overflow-hidden` inside `<TacticalFrame>`)**
   - `z-0`: `<img src="/assets/ui/hangar_bay_backdrop.webp" alt="" aria-hidden="true" draggable={false} className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center opacity-35" />`
   - `z-[1]`: Smoked dark tactical scrim (`linear-gradient(180deg, rgba(5,8,15,0.68) 0%, rgba(5,8,15,0.82) 55%, rgba(5,8,15,0.90) 100%)`) + subtle `3px` horizontal scanline overlay.
   - `z-10`: Header, zero-shift status toast, battalion container (`bg-[rgba(6,10,18,0.66)]`), and squad rows (`bg-[rgba(9,14,26,0.78)]`).
2. **Header & Strict `I` / `II` Battalion Toggle**
   - Button faces show only `I` and `II` (no `(n/4)` slot counts on the buttons; keep counts/keybinds inside `<TooltipContent>`).
   - Preserve uniform `1px` sizing and the black-bordered cyan-ring cue on Battalion `II`.
   - Squad row header keeps only: color chip (`1`–`8`), editable/read-only name, `renderSquadTopRightExtras`, tabular `$cost`, and hover-revealed `Trash2` clear button (`!readOnly`). Remove inline text pills for leader name, chain badge, and drone count.
3. **Fused "Sync-Pair" CCG Bay Cards (5-Column Grid)**
   - **Upper ~68% (Pilot Zone):** Chamfered `thumbClip` border gradient (`frameCol` / `frameSec`, or red on conflict/error), faction energy rails (`railCol`), `bgUrl` + gradient scrim, `portraitUrl` with `portraitFraming`, top-right `RankSymbolIcon` medallion, top-left `★` affinity pip (`prefMatched`), commander crown pip when active squad leader, and hover inspect/clear micro-buttons (`!readOnly`). Click opens `pilotDock.onOpenPilotEnlistment`.
   - **Affinity Seam:** `2px` divider; illuminates emerald when `prefMatched` is true.
   - **Lower ~32% (Hull Bay):** Recessed hangar plate with `getUnitSpriteUrl(unitClass)` (`size-7 sm:size-8`, `object-contain`) and hover `×` undock (`!readOnly`). Click opens Rapid Docker (`<UnitCcgCard />` dialog); hover renders `<UnitTelemetryTooltipBody unit={cfg} />`.
   - **Holo-Blueprint Drone State:** When `unitClass` is slotted without a pilot, render the hull sprite large and centered over a subtle CSS blueprint grid with a top-right `Bot` pip (or amber `Lock` pip for `isCommandShip`).
   - **3-Segment Micro-Telemetry Footer:** Normalize `maxShield`, `maxHull`, `maxDps`, and `maxCargo` via `useMemo` from `deployableUnits`; draw bottom `3px` bars for `shieldBase` (cyan), `hullBase` (emerald), and `computeUnitDps` / `cargoCapacity` (orange/amber).
4. **Drag-and-Drop Reordering**
   - Support HTML5 drag-and-drop across bays within a squad (`draggable={!readOnly && Boolean(unitClass)}`), highlighting the drop target with a cyan outline.
   - On drop, atomically update `units`, `pilotIds` (normalized to `units.length` with `0` for drone slots), and `leaderSlot` inside `onUpdateSquad`.
5. **Right-Hand Telemetry Spine (`~96px`)**
   - Replace the vertical stack of text pills with:
     - 5-pip Chain-of-Command LED (`synergy.presentChainTiers.size / 5`)
     - Formation 5-dot inline SVG + doctrine color dot (full `behaviorLayers` details in tooltip)
     - Squad `EHP` and `DPS` bars normalized against the active battalion max
     - Compact 2×3 icon-count medallions (`Award`, `Crown`, `Sparkles`, `Zap`, `Bot`, aux `×N`) with full breakdown tooltips

## Verification
- Run `npm run build` and verify zero TypeScript errors or unused imports.
- Confirm `/assets/ui/hangar_bay_backdrop.webp` returns `200 OK` and blends cleanly behind translucent squad cards.
- Smoke-test `readOnly`, loading skeletons, `I` / `II` switching, atomic drag-and-drop swaps, Rapid Docker replacement, and Pilot Enlistment across all four consumers.
