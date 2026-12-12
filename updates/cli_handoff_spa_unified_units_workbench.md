# CLI Handoff: Space Pirate's Arena — Unified Units Workbench Upgrade

## 1. Objective & Scope
Upgrade the Space Pirate's Arena Admin Dashboard's **Units Roster** tab from a vertical accordion + collapsed extended-stats drawer into a **AAA-grade Master-Detail Split Workbench**.

- **Unify Core & Extended Stats:** Merge `SpacePiratesArenaUnitsEditor.tsx` and `SPAUnitExtendedStatsPanel.tsx` so all core `spa_unit_configs` columns and all 64 `extended_stats` JSONB fields are organized into **6 Subsystem Tabs** and **visible by default** (no collapsed "Extended" drawer).
- **Zero Backend / Schema Changes:** All data structures (`SPAUnitConfig`, `SPAUnitExtendedStats`), API calls (`adminSaveSPAUnit`, `adminDeleteSPAUnit`), and `spa_unit_configs` persistence remain 100% unchanged.
- **Aesthetic Alignment:** Strictly preserve the existing sharp-cornered (`rounded-none`), dark space-console aesthetic (`#050811`, `#070c18`, `#040814`), cyan/amber/emerald/violet accents, `font-display` headers, and `font-mono tabular-nums` telemetry.

---

## 2. Target Files

| File | Action | Purpose |
| :--- | :--- | :--- |
| `src/components/admin/SPAAdminDashboard.tsx` | **Modify** | Lock the `units` tab container to a full-height flex viewport (`h-full min-h-0 flex flex-col`) so the Master-Detail split has independent left/right scroll areas with no outer double-scrollbar. |
| `src/components/admin/SpacePiratesArenaUnitsEditor.tsx` | **Refactor** | Replace the accordion layout with the Master-Detail Split Workbench, Sticky Telemetry Header, 6 Unified Subsystem Tabs, and `StatSliderField` / `StatSwitchField` / `StatJsonField` controls. |
| `src/components/admin/SPAUnitExtendedStatsPanel.tsx` | **Deprecate / Remove** | All 64 extended stats are now integrated directly into the 6 tabs of `SpacePiratesArenaUnitsEditor.tsx`. Remove this file (or leave unused if anything else imports it—verify with grep first). |
| `src/components/admin/UnitSizeScaleModal.tsx` | **Keep / Wire** | Continue opening this modal from the Sticky Telemetry Header's `Map Scale (XXpx)` button, synced with `draft.unitSizePx`. |

---

## 3. Layout & Architecture Specification

### 3.1 Viewport Lock (`SPAAdminDashboard.tsx`)
When `activeTab === 'units'`:
- Bypass the outer `<ScrollArea>` wrapper (or render the `units` tab in a `flex-1 min-h-0 overflow-hidden` container) so the Left Rail and Right Inspector Pane scroll independently inside the viewport.
- Keep the existing `<ScrollArea>` behavior for `rulesets`, `resources`, `spawn-pools`, and `lore-ai`.

### 3.2 Master-Detail Split (`SpacePiratesArenaUnitsEditor.tsx`)
1. **Left Rail — Roster Sidebar (`w-[295px] shrink-0 border-r border-white/12 bg-[#060b16] flex flex-col`)**
   - **Pinned Top Controls:**
     - **Add Hull Row:** Template `<Select>` (`SharpUnitSelect`) + `Add` button.
     - **Search Input:** Inline `Filter roster...` with clear `X` button.
     - **Role Filter Pills:** `All`, `Combat`, `Harvesters`, `Disabled` with live counts.
   - **Scrollable Unit Cards:**
     - Shows sprite (`getUnitSpriteUrl`), `displayName`, dirty `*` badge (when `drafts[unitClass]` exists), `$resourceCost` (or `HQ` for base), `weightClass` badge (`XW`), `Base` / `Harv` badges, micro telemetry (`XX DPS · XXX EHP`), quick-enable `<Switch>` (`units.isEnabled`), and Remove (`Trash2`) button for non-base hulls.
     - Active selection state: `bg-[#0b162d] border-cyan-400/70 shadow-[inset_2px_0_0_#22d3ee]`.

2. **Right Pane — Unified Unit Inspector (`flex-1 min-w-0 flex flex-col overflow-hidden`)**
   - **Sticky Telemetry Header (`shrink-0 bg-[#070c18] border-b border-white/12 px-4 py-3`):**
     - **Row 1 (Identity & Actions):**
       - Unit sprite (`size-10` framed box), `displayName`, `weightClass` badge, `Unsaved Changes` amber badge (when dirty), `unitClass · roleTag`.
       - **Map Scale Button:** `Map Scale ({resolvedPx}px)` with `Maximize2` icon → opens `UnitSizeScaleModal`.
       - **Compare Selector:** `Compare: [None | <other units>]` dropdown.
       - **Discard Button:** Visible when dirty; clears `drafts[unitClass]`.
       - **Save Button:** Highlights cyan when dirty (`Save* (Ctrl+S)`). Bind `mod+s` via `useHotkeys` when `activeTab === 'units'` to save the currently selected unit.
     - **Row 2 (Live Derived KPI Strip — 4-column grid):**
       1. **Effective HP (EHP):** `Math.round(shieldBase + hullBase / (1 - armorMitigation) + ablativePlatingDurability)` with sub-label `SH · HL · ARM%`.
       2. **Burst / Sustained DPS:**
          - `burstDps = canFire && maxCooldown > 0 ? (damagePerShot * 60) / maxCooldown : 0`
          - `sustainedDps = burstDps * (sustainedFireLimitSeconds / (sustainedFireLimitSeconds + barrelCoolingDurationSeconds))`
          - Sub-label shows `sust · shieldPen%`.
       3. **Economy Efficiency:** `EHP / $` and `DPS / $100` (shows `STATIONARY CITADEL` for `isBase`).
       4. **Range Envelope Bar:** Stacked horizontal bar comparing `optimalRange` (cyan), `max(projectileRange, ext.maxRange)` (amber, or rose if outranging sensors), `visionRange` (sky), and `sensorRange` (violet). Displays an amber/rose `WPN > SNS` warning badge if weapon range exceeds sensor range.
       - *Compare Mode:* When a comparison unit is selected, display `+X` / `-X` delta chips on EHP, Burst DPS, and EHP/$ KPIs.
     - **Row 3 (6 Unified Subsystem Tabs):**
       - `Identity & AI` · `Vitals & Armor` · `Weapons & Thermal` · `Flight & Handling` · `Sensors & Stealth` · `Logistics & Bays`
       - Show a small amber square indicator (`size-1.5 bg-amber-400`) on any tab that contains unsaved field edits.
   - **Scrollable Subsystem Body (`flex-1 overflow-y-auto p-4`):**
     - 2-column responsive grid (`grid-cols-1 lg:grid-cols-2 gap-4`) of `SubsystemCard` containers.

---

## 4. Reusable Tuning Controls Specification

Create clean, local or shared subcomponents (using existing `@/components/ui/slider`, `@/components/ui/input`, `@/components/ui/switch`, and `ConfigHelpTrigger`):

1. **`StatSliderField`**
   - Renders a sharp card (`border-white/[0.08] bg-[#040814]/85`) with:
     - Top row: Uppercase `font-mono text-[10px]` label, `?` `ConfigHelpTrigger` (`fieldKey={fieldId}`), live delta badge (`+25`, `-5%`) + single-field `Undo2` revert button when `value !== savedValue`, and optional `∞` toggle button for unlimited (`-1`) fields.
     - Bottom row: Full-width `<Slider>` paired with a compact right-aligned numeric `<Input>` (`w-20`) with unit suffix (`px`, `s`, `%`, `°`, `/s`, `t`, `$`, `W`).
   - **Percentage Display (`isPercent`):** Store `0–1` floats in state/DB, but display and slide `0%–100%` for `armorMitigation`, `shieldPenetrationFactor`, `cryoSlowFactor`, `driftCoefficient`, `retreatMoraleThreshold`, `jammingSusceptibility`, and `shieldGatedStealthThreshold`.
   - **Unlimited (`-1`) Support (`allowUnlimited`):** Apply the `∞` toggle pattern to `units.maxHealSupply`, `units.maxAmmo`, and `units.ext.initialOrdnanceCapacity`.
   - **Dirty Visual:** `border-l-2 border-l-amber-400 bg-amber-500/[0.04]` when modified.

2. **`StatSwitchField`**
   - Compact row with label, `?` `ConfigHelpTrigger`, single-field `Undo2` revert button when dirty, and `<Switch size="sm" />`.

3. **`StatJsonField`**
   - Validated `<Textarea>` for JSONB object fields with live `VALID JSON` / error indicator and revert button.

---

## 5. Complete 6-Tab Field Mapping (All Core + 64 Extended Stats)

Every field below must remain **visible by default** inside its assigned tab and carry its exact `data-config-field` attribute so `Ctrl+K` Search & `VariableInfoModal` continue working seamlessly.

### Tab 1: `identity` — Identity & AI
- **Card A (Hull Identity & Economy):**
  - `units.displayName`, `units.roleTag`, `units.resourceCost` (non-base), `units.weightClass`, `units.unitSizePx`
- **Card B (Autonomous AI & Role Flags):**
  - `units.aiBehavior` (with summary text), `units.isHarvester`, `units.isCommandShip`, `units.unifiedVitals`
  - Live Combat Profile Index (4 horizontal summary bars: Firepower, Survivability, Mobility, Sensors)

### Tab 2: `vitals` — Vitals & Armor
- **Card A (Core Vitals & Repair):**
  - `units.shieldBase`, `units.hullBase`, `units.shieldRegenRate`, `units.shieldRegenDelaySec`, `units.healRatePerSec`, `units.maxHealSupply` (`∞`)
- **Card B (Armor & Directional Quadrants):**
  - `units.ext.armorMitigation` (`%`), `units.ext.armorHardnessRating`, `units.ext.ablativePlatingDurability`, `units.ext.directionalShieldArc` (`°`)
  - Toggles: `units.ext.quadrantShieldingEnabled`, `units.ext.quadrantShieldPoolsEnabled`, `units.ext.quadrantHullPoolsEnabled`, `units.ext.asymmetricVulnerabilityEnabled`, `units.ext.rearHullBoostScalingEnabled`
- **Full-Width Card (JSONB):**
  - `units.ext.subsystemVulnerabilityMask`

### Tab 3: `weapons` — Weapons & Thermal
- **Card A (Primary Armament):**
  - `units.canFire`, `units.projType`, `units.ext.weaponPayloadType`
  - `units.damagePerShot`, `units.maxCooldown`, `units.projectileSpeed`, `units.projectileRange`, `units.optimalRange`, `units.maxAmmo` (`∞`)
  - Conditional Cryo AoE block (when `canFire && projType === 'cryo'`): `units.cryoRadius`, `units.cryoDurationSeconds`, `units.cryoSlowFactor` (`%`)
- **Card B (Ballistics & Penetration):**
  - `units.ext.shieldPenetrationFactor` (`%`), `units.ext.maxRange`, `units.ext.engagementRangeCap`, `units.ext.initialOrdnanceCapacity` (`∞`), `units.ext.turretTraverseSpeed`, `units.ext.weaponDispersionBloom`, `units.ext.projectileTrackingCapability`, `units.ext.frontQuadrantWeaponInterlock`
- **Card C (Thermal & Power Grid):**
  - `units.ext.sustainedFireLimitSeconds`, `units.ext.barrelCoolingDurationSeconds`, `units.ext.burstSalvoCooldown`, `units.ext.beamRaycastDuration`, `units.ext.maxThermalCapacity`, `units.ext.thermalDissipationRate`, `units.ext.powerGridAllocationWeight`
- **Full-Width Card (JSONB):**
  - `units.ext.payloadConfig`

### Tab 4: `flight` — Flight & Handling
- **Card A (Primary Kinematics):**
  - `units.speed` (non-base), `units.turnRate`, `units.ext.strafingSpeed`, `units.ext.angularVelocity`, `units.ext.accelerationCurve`
- **Card B (Thrusters & Drift Physics):**
  - `units.ext.lateralThrustPower`, `units.ext.reverseThrustPower`, `units.ext.brakingThrustPower`, `units.ext.driftCoefficient` (`%`), `units.ext.inertialDamping`, `units.ext.aftQuadrantPropulsionPenalty`

### Tab 5: `sensors` — Sensors & Stealth
- **Card A (Detection & AI Ranges):**
  - `units.ext.visionRange`, `units.ext.sensorRange`, `units.ext.aggroRange`, `units.ext.squadCohesionLeashRange`, `units.ext.aggroThreatWeight`, `units.ext.retreatMoraleThreshold` (`%`)
- **Card B (EW, Radar & Cloak):**
  - `units.ext.radarCrossSection`, `units.ext.sensorResolutionTier`, `units.ext.jammingSusceptibility` (`%`), `units.ext.targetLockTime`, `units.ext.shieldGatedStealthThreshold` (`%`), `units.ext.stealthRecoveryDelaySeconds`, `units.ext.radarImmunityActive`, `units.ext.decloakOnActionFlag`

### Tab 6: `logistics` — Logistics & Bays
- **Card A (Harvesting, Aura & Special Systems):**
  - `units.cargoCapacity`, `units.harvestRatePerSec`, `units.rallyAuraRadius`, `units.ext.resourceHarvestingType`, `units.ext.gravitonVortexDuration`, `units.ext.warpCanisterCapacity`
- **Card B (Deployment, Bays & Flags):**
  - `units.ext.requiresReconTelemetry`, `units.ext.requiresAnchorDrone`, `units.ext.requiresReconAnchor`, `units.ext.isStationaryAfterDeployment`, `units.ext.isStationaryLandmarkBound`, `units.ext.salvageableUponDestruction`, `units.ext.portDockingBayStatus`, `units.ext.starboardDeploymentBayStatus`, `units.ext.emergencyWarpEvacuationTarget`
- **Full-Width Card (JSONB — 2-col):**
  - `units.ext.repairResourceRequirementMask`, `units.ext.wreckageProfile`

---

## 6. Preserving `Ctrl+K` Search & Navigation

- Replace the old `FIELD_TO_CATEGORY` map with a unified `UNIT_FIELD_TO_TAB: Record<string, UnitSubTab>` covering all `units.*` and `units.ext.*` field IDs.
- When `highlightedFieldId` changes (and `!infoModalOpen`):
  1. Ensure a compatible unit is selected in the Left Rail (using `unitExposesField`, e.g., selecting a Cryo unit when jumping to `units.cryoRadius`).
  2. Switch `activeSubTab` to `UNIT_FIELD_TO_TAB[highlightedFieldId]`.
  3. Scroll `[data-config-field="${CSS.escape(highlightedFieldId)}"]` smoothly into view inside the Right Inspector Pane.
- Keep `useConfigFieldHighlight(fieldId)` wired on every field card.

---

## 7. Verification Checklist
1. **TypeScript & Build:** Run `npm run build` / `tsc --noEmit` with zero errors.
2. **All 64 Extended Stats + Core Stats:** Confirm every field in `SPAUnitExtendedStats` and `SPAUnitConfig` is rendered, editable via slider/input/switch/JSON, and persists on `Save`.
3. **Dirty State & Revert:** Modifying any slider marks the unit card (`*`), highlights the field's left border in amber, adds an amber dot to the subsystem tab, and single-field revert / `Discard` cleanly restores saved values.
4. **Shortcuts:** Verify `Ctrl+K` jumps across tabs and highlights the target field; verify `Ctrl+S` saves the active unit draft.
5. **Map Scale Modal:** Verify `Map Scale (XXpx)` opens `UnitSizeScaleModal` and `Apply` / `Apply & Save` updates both the header button and `unitSizePx` slider.
6. **No Double Scrollbars:** Confirm the `Units Roster` tab fills the viewport cleanly with independent Left Rail and Right Pane scrolling.