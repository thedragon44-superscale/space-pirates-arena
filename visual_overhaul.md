# Space Pirates Arena (SPA) — AAA Visual Overhaul Handoff (Gemini CLI)

## 1. Mission & Non-Negotiable Guardrails

This is a **visual-layer and component-skinning overhaul only**. We are replacing the generic dark-mode SaaS/Tailwind styling (`rounded-lg`, flat `1px` gray borders, plain dark cards) with our locked **Tactical Bulkhead + Smoked Glass Telemetry** visual system.

### Strict Engineering Rules
1. **Preserve Existing Organization & Layout Structure:** Do NOT reorganize screen grids, merge/split established cards, or invent new redundant cards (e.g., keep loadout docking inside the Arena/Campaign lobbies—do NOT add a standalone loadout card to the Main Menu).
2. **100% Data-Driven (Zero Hardcoded Defaults):** Do NOT alter Zustand stores, PostgreSQL API contracts, FlatBuffers binary WebSocket handlers, `react-hotkeys-hook` bindings, or dynamic roster/map/commander/resource (`ore`, `metal`, `isotope`, `plasma_gas`, `graviton_core`) data flows.
3. **Chrome WebGL2 Performance First:** Target runtime is **Google Chrome**.
   - **NEVER** apply `backdrop-filter: blur(...)` over the live WebGL2 combat canvas or on rapidly updating in-match HUD elements. Use high-contrast opaque/alpha-tinted obsidian gradients (`rgba(8, 12, 20, 0.90)`) instead.
   - Keep `backdrop-filter` off or strictly limited to static modal backdrops outside live combat.
4. **Zero-Motion Esports Budget:**
   - **NO** idle animations, pulsing glows, floating cards, scanning laser loops, or spring/bounce transitions.
   - Use instant or crisp `<= 80ms linear` state snaps for hover, focus, active, and hotkey states.
   - Progress/cooldown bars must update deterministically from game state only.
5. **Faction Palette Isolation:** Main dashboard, menu, and global HUD chrome MUST stay anchored to the core obsidian/gunmetal/cyan/magenta/amber palette. Faction colors are applied **only** as localized `3px` accent strips or badges on data-driven faction dossiers, commander cards, and seat tags.
6. **Preserve & Expand Unit Sprite Asset Rendering:** Keep rendering real ship PNG sprites via `src/renderer/spriteRegistry.ts` (`SPRITE_MANIFEST`, `UNIT_ASSET_FILENAMES`, `UNIT_ROTATION_OFFSETS`) across menu, hero, lobby, briefing, and dossier cards—do NOT strip them down to icon-only chrome. All decorative/showcase sprites must remain static or snap within `<= 80ms linear` on hover (no idle floating, bobbing, or pulsing loops) and be `pointer-events-none` clipped inside card bounds so typography remains high-contrast.

---

## 2. Design Tokens & Tailwind CSS v4 Stylesheet (`src/styles/spa-tactical.css`)

Import Google Fonts (`Orbitron:wght@600;700;800;900`, `Chakra+Petch:wght@500;600;700`, `JetBrains+Mono:wght@400;500;600;700`) in `index.html` (or bundle locally in `public/fonts/`), then register the following tokens and utility classes in `src/styles/spa-tactical.css` and import it in `src/index.css`.

```css
:root {
  /* Core Obsidian & Gunmetal Surfaces */
  --spa-bg-obsidian: #05070d;
  --spa-bg-deck: #0a0e17;
  --spa-surface-bulkhead: #111622;
  --spa-surface-smoked: rgba(11, 16, 26, 0.86);
  --spa-surface-smoked-hover: rgba(16, 23, 38, 0.92);
  --spa-surface-well: rgba(4, 7, 13, 0.88);

  /* Specular & Structural Borders */
  --spa-border-dim: rgba(120, 155, 195, 0.22);
  --spa-border-bright: rgba(165, 210, 255, 0.42);
  --spa-border-cyan: rgba(0, 229, 255, 0.55);
  --spa-border-magenta: rgba(255, 42, 133, 0.55);
  --spa-border-amber: rgba(255, 160, 0, 0.72);

  /* Signature Telemetry & CTA Accents */
  --spa-cyan: #00e5ff;
  --spa-cyan-dim: rgba(0, 229, 255, 0.14);
  --spa-magenta: #ff2a85;
  --spa-magenta-dim: rgba(255, 42, 133, 0.14);
  --spa-amber: #ff9d00;
  --spa-amber-hot: #ffb700;
  --spa-amber-dim: rgba(255, 157, 0, 0.16);
  --spa-emerald: #10e898;
  --spa-danger: #ff3b5c;

  /* Text Hierarchy */
  --spa-text-primary: #eef5ff;
  --spa-text-secondary: #9ab0cc;
  --spa-text-muted: #5d728e;

  /* Typography */
  --spa-font-display: 'Orbitron', 'Chakra Petch', sans-serif;
  --spa-font-ui: 'Chakra Petch', system-ui, sans-serif;
  --spa-font-mono: 'JetBrains Mono', ui-monospace, monospace;
}

/* ---------------------------------------------------------
   COMBAT FLASH BACKDROP (Menus, Lobbies, Briefings, Admin)
   Static high-contrast radial nebula & plasma flare layers
   --------------------------------------------------------- */
.spa-backdrop-combat-flash {
  background-color: var(--spa-bg-obsidian);
  background-image:
    radial-gradient(circle at 14% 18%, rgba(0, 229, 255, 0.14) 0%, transparent 42%),
    radial-gradient(circle at 86% 22%, rgba(255, 42, 133, 0.13) 0%, transparent 45%),
    radial-gradient(circle at 72% 82%, rgba(255, 145, 0, 0.10) 0%, transparent 40%),
    linear-gradient(180deg, rgba(5, 7, 13, 0.72) 0%, rgba(7, 11, 19, 0.92) 100%),
    repeating-linear-gradient(
      0deg,
      rgba(255, 255, 255, 0.018) 0px,
      rgba(255, 255, 255, 0.018) 1px,
      transparent 1px,
      transparent 3px
    );
}

/* Subtle micro-grid overlay for telemetry surfaces */
.spa-microgrid {
  background-image:
    linear-gradient(rgba(0, 229, 255, 0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 229, 255, 0.035) 1px, transparent 1px);
  background-size: 20px 20px;
}

/* ---------------------------------------------------------
   45-DEGREE CHAMFER GEOMETRY (Replaces rounded-lg)
   --------------------------------------------------------- */
.spa-chamfer-sm {
  clip-path: polygon(
    6px 0, 100% 0, 100% calc(100% - 6px),
    calc(100% - 6px) 100%, 0 100%, 0 6px
  );
}

.spa-chamfer-md {
  clip-path: polygon(
    12px 0, 100% 0, 100% calc(100% - 12px),
    calc(100% - 12px) 100%, 0 100%, 0 12px
  );
}

.spa-chamfer-lg {
  clip-path: polygon(
    18px 0, calc(100% - 8px) 0, 100% 8px,
    100% calc(100% - 18px), calc(100% - 18px) 100%,
    8px 100%, 0 calc(100% - 8px), 0 18px
  );
}

/* ---------------------------------------------------------
   SURFACE PRIMITIVES
   --------------------------------------------------------- */
/* 1. Smoked Glass Telemetry (Primary Panel Variant) */
.spa-surface-telemetry {
  background:
    linear-gradient(180deg, rgba(22, 31, 48, 0.72) 0%, rgba(10, 14, 24, 0.88) 100%);
  border: 1px solid var(--spa-border-dim);
  box-shadow:
    inset 0 1px 0 rgba(180, 225, 255, 0.16),
    inset 0 -1px 0 rgba(0, 0, 0, 0.65),
    0 8px 24px rgba(0, 0, 0, 0.45);
}

/* 2. Tactical Bulkhead (Opaque High-Contrast Headers & HUD Plates) */
.spa-surface-bulkhead {
  background:
    linear-gradient(180deg, #171e2d 0%, #0e131e 100%);
  border: 1px solid var(--spa-border-bright);
  box-shadow:
    inset 0 1px 0 rgba(210, 235, 255, 0.2),
    inset 0 -2px 0 rgba(0, 0, 0, 0.8);
}

/* 3. Recessed Well (Readouts, Resource Counters, Loadout Slots, Error Bays) */
.spa-surface-well {
  background: var(--spa-surface-well);
  border: 1px solid rgba(90, 125, 165, 0.22);
  box-shadow:
    inset 0 2px 8px rgba(0, 0, 0, 0.78),
    0 1px 0 rgba(180, 225, 255, 0.08);
}

/* ---------------------------------------------------------
   METALLIC ICON TITLE LOCKUP (Pure CSS — SPA_icon.jpg Style)
   --------------------------------------------------------- */
.spa-logo-badge {
  font-family: var(--spa-font-display);
  font-weight: 900;
  letter-spacing: 0.14em;
  color: #e6eef8;
  background: linear-gradient(180deg, #3c4657 0%, #1c222e 55%, #2b3444 100%);
  border: 1px solid rgba(200, 220, 245, 0.45);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.35),
    0 0 0 1px rgba(0, 0, 0, 0.8),
    0 2px 8px rgba(0, 0, 0, 0.65);
}

.spa-title-chrome {
  font-family: var(--spa-font-display);
  font-weight: 800;
  letter-spacing: 0.08em;
  background: linear-gradient(180deg, #ffffff 0%, #c8d6e8 48%, #7f92ab 52%, #dce7f5 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 0 1px rgba(255, 42, 133, 0.85))
          drop-shadow(0 2px 6px rgba(255, 42, 133, 0.35));
}

.spa-title-molten {
  font-family: var(--spa-font-display);
  font-weight: 900;
  letter-spacing: 0.1em;
  background: linear-gradient(180deg, #fff2b2 0%, #ffb700 38%, #ff6a00 72%, #ffd066 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 0 1px rgba(0, 229, 255, 0.9))
          drop-shadow(0 3px 10px rgba(255, 115, 0, 0.45));
}

/* Tabular Numbers for All Live Telemetry */
.spa-tabular {
  font-family: var(--spa-font-mono);
  font-variant-numeric: tabular-nums;
}
```

---

## 3. Reusable Tactical Primitive Layer (`src/components/ui/tactical/`)

Build a lightweight primitive folder so existing screens can swap out generic containers without changing layout structure or state logic.

### 3.1 `TacticalFrame.tsx`
Replaces generic card wrappers across menus, lobbies, modals, and admin panels.
- **Props:**
```ts
interface TacticalFrameProps {
  variant?: 'telemetry' | 'bulkhead' | 'well'; // Default: 'telemetry'
  chamfer?: 'sm' | 'md' | 'lg' | 'none';       // Default: 'md'
  accent?: 'cyan' | 'magenta' | 'amber' | 'none';
  factionColor?: string;                       // Optional 3px left/top edge strip ONLY
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  microgrid?: boolean;
  className?: string;
  children: React.ReactNode;
}
```
- **Visual Details:**
  - Outer relative container with chamfered `clip-path` and hairline `1px` specular top highlight (`rgba(180,225,255,0.22)`).
  - Corner tactical L-brackets (2px crisp SVG or CSS pseudo-element ticks in `--spa-cyan` or active `accent` color) on top-left and bottom-right corners.
  - Optional slim bulkhead header bar (`h-8` / `px-3`) with uppercase `Orbitron`/`Chakra Petch` micro-label (`11px`, `tracking-widest`) and right-aligned coordinate/status pip.

### 3.2 `ChamferButton.tsx`
Replaces generic Tailwind/shadcn buttons for CTAs, modal actions, and nav triggers.
- **Variants:**
  - `primary` (Molten Amber): High-contrast amber-gold gradient fill (`#ff9d00` -> `#d96b00`), dark obsidian bold uppercase text (`#070a10`), electric cyan top-edge specular line. Used for `ENTER ARENA LOBBY`, `LAUNCH MATCH`, `DEPLOY`, `SAVE`.
  - `telemetry` (Cyan): Smoked dark fill with `1px` cyan border (`--spa-border-cyan`), cyan/white text; snaps to `--spa-cyan-dim` fill on hover (`transition-colors duration-75`).
  - `danger` (Magenta/Red): Dark crimson/magenta fill with `--spa-magenta` border for abort/clear/remove actions.
  - `ghost`: Transparent with crisp corner brackets appearing on hover.
- **Shape:** `.spa-chamfer-sm`, uppercase `font-display`, crisp `75ms linear` hover/active snap, `active:translate-y-[1px]`.

### 3.3 `TelemetryWell.tsx`
Replaces stat boxes, error banners, resource pills, and slot bays.
- Uses `.spa-surface-well` + `.spa-chamfer-sm`, `tabular-nums` monospace values, and optional `label` / `unit` micro-header (`10px uppercase tracking-wider text-[--spa-text-muted]`).

### 3.4 `TacticalKeycap.tsx`
Physical mechanical hotkey badge (`1`–`8`, `Q/W/E/R`, `A/S/D/F`, `ESC`) used inside the In-Match HUD and Rules/Field Manual hotkeys tab.
- Beveled gunmetal cap (`#1b2434`), `1px` top specular rim, `2px` dark bottom lip, crisp monospace character. Snaps to cyan/amber fill when active.

### 3.5 `SpaTitleLockup.tsx`
Pure-CSS metallic logo lockup matching `SPA_icon.jpg`:
- Compact mode (Top Nav Bar): Riveted `SPA` badge + `SPACE PIRATE'S ARENA` chrome/amber wordmark.
- Hero mode (Main Menu): Stacked `SPACE PIRATE'S` (`.spa-title-chrome`) over `ARENA` (`.spa-title-molten`) with optional riveted `SPA` emblem badge.

### 3.6 `UnitSpriteShowcase.tsx`
Reusable unit sprite display primitive for hero formations, menu card emblems, and briefing/dossier headers:
- **Registry-Backed Sourcing:** Resolves sprite URLs and canonical facing angles directly from `src/renderer/spriteRegistry.ts` (`UNIT_ASSET_FILENAMES`, `SPRITE_MANIFEST`, `UNIT_ROTATION_OFFSETS`) rather than scattering direct `import ... from '../../assets/*.png'` statements across views.
- **Modes:**
  - `formation`: Multi-ship hero cluster (e.g., flagship + flanking escorts) layered over optional static tactical radar/crosshair rings.
  - `card`: Single or paired unit sprite positioned inside a clipped card header bay or low-opacity corner silhouette (`pointer-events-none select-none`) so card titles, badges, and CTAs stay unobstructed across `md`/`lg` breakpoints.
- **Motion Discipline:** Zero idle animations; optional `<= 80ms linear` opacity/contrast snap on parent card hover (`group-hover`).

---

## 4. Screen-by-Screen Visual Skinning Map (Keep Existing Structure!)

Apply the primitives above **in place** inside the existing component tree. Do not rewrite working state hooks or rearrange card columns.

### 4.1 Global Shell & Top Navigation Bar
- Apply `.spa-backdrop-combat-flash` to the root non-match application shell.
- Style the existing global top nav bar (`Arena`, `Campaign`, user/admin badge, settings, help, logout) as a slim `bulkhead` command strip (`h-12`, bottom `1px` cyan/gunmetal specular edge).
- Active nav route uses an interlocking chamfered tab ear with a `2px` `--spa-cyan` bottom/top indicator bar and instant `75ms` hover snap.
- Admin/Role badge uses a riveted amber/magenta micro-tag inside a `.spa-chamfer-sm` chip.

### 4.2 Main Menu / Command Hub
- **Keep existing card grid & role gating** (Admin studios vs. Player Open Beta operations; do NOT add a redundant Squad Loadout card).
- **Hero Banner:** Wrap existing hero container in `<TacticalFrame variant="telemetry" chamfer="lg" microgrid>`, render `<SpaTitleLockup mode="hero" />`, upgrade `ENTER ARENA LOBBY` to `<ChamferButton variant="primary">`, and house the backend uplink (`spa.streetcode101.com`) inside a `<TelemetryWell>`. **Preserve and elevate the right-side multi-ship formation showcase** (`flagship`, `viper_interceptor`, `lancer_corvette` via `<UnitSpriteShowcase mode="formation" />`) over crisp static tactical targeting rings (replacing `duration-300` transforms with `<= 80ms linear` snaps).
- **Operations & Studio Cards:** Convert every existing card (`Campaign Mode`, `Universal Map Builder`, `Campaign Builder`, `Arena Admin Config`, `Accounts Admin`, `Developer Tuning`) to `<TacticalFrame variant="telemetry" chamfer="md">` with recessed icon bays, top-right chamfered status tags (`5-MISSION BETA`, `ADMIN`, `WEBGL2`), crisp cyan/amber hover border snaps, and **distinct unit sprite renders per card** via `<UnitSpriteShowcase mode="card" />` sourced from `spriteRegistry.ts` so the fleet roster is showcased across the bridge:
  - `Campaign Mode`: `torpedo_bomber` + `assault_gunship`
  - `Universal Map Builder`: `mining_barge` + `grav_extractor`
  - `Campaign Builder` (Admin): `warp_frigate`
  - `Arena Admin Config` (Admin): `aegis_wall` + `gun_emplacement`
  - `Accounts Admin` (Super Admin): `specter_jammer` + `recon_probe`
  - `Developer Tuning`: `ion_interceptor` + `plasma_skimmer`

### 4.3 Arena Lobby (Existing Decoupled Components)
Keep all existing component boundaries, fixed dimensions, and data bindings intact:
- **`ArenaMapModeCard.tsx`:** Wrap in `<TacticalFrame variant="telemetry">`. Style mode selector (`Flagship Battle` vs `Base Defense`) as mechanical interlocking bulkhead toggles. Keep the fixed-height launch validation error bay inside a `<TelemetryWell>` (switches border to `--spa-danger` when error is active, zero layout shift). Upgrade launch CTA to `<ChamferButton variant="primary">`.
- **`ArenaSeatRosterCard.tsx`:** Wrap in `<TacticalFrame variant="telemetry">`. Style each seat row as a chamfered bay with recessed portrait frame (clean contrast for 2D cel-shaded sprites like Kade, Darian Thorne, Victoria Halvorsen), host/AI star pips, and a dashed-cyan `+` empty seat bay. Apply optional `3px` faction color strip only to the seat's left edge.
- **`ArenaDockingCard.tsx`:** Wrap in `<TacticalFrame variant="telemetry">`. Preserve exact fixed dimensions, square sprite slots, hover tooltips, compact `I / II` battalion toggles, muted `$0` cost readout, and locked `statusMsg` well. Skin each slot as a recessed `.spa-surface-well` cartridge bay with corner ticks and cyan active rim.
- **`MapPickerModal.tsx` & `AICommanderPickerModal` & Rapid Docker Modal:**
  - Preserve fixed modal dimensions, map preview frame, Static vs. Floating split bar, 5 vertical resource dots, top-right mode badge, and close button.
  - Preserve Rapid Docker's inline telemetry (no hover tooltips) and 5/5 auto-close behavior.
  - Skin modal shells with `<TacticalFrame variant="bulkhead" chamfer="lg" accent="cyan">` over a solid dark scrim (`rgba(3, 5, 10, 0.82)` — no heavy blur).

### 4.4 In-Match Tactical HUD
- **Viewport Priority:** Keep >80% of the screen completely unobstructed for the WebGL2 combat canvas. Zero `backdrop-filter` blur anywhere in this view.
- **Top Seat Strips:** Ultra-slim chamfered opaque/alpha-dark plates (`rgba(8, 12, 20, 0.88)`) with crisp HP/shield/cargo progress bars and tabular score readouts.
- **Unified Bottom Tactical Bar:** Preserve your existing bottom-bar organization:
  - **4×2 Battalion Deploy Bays (Hotkeys 1–8):** Recessed cartridge bays with `<TacticalKeycap>` corner badges, unit sprite, cost in tabular mono, and deterministic horizontal/vertical cooldown fill sweep (`--spa-cyan` ready / dimmed dark overlay on cooldown).
  - **4×2 Flagship Nav & Doctrine Controls (`Q/W/E/R` + `A/S/D/F`):** Mechanical bulkhead toggle switches. Active stance snaps immediately to `--spa-amber` or `--spa-cyan` high-contrast border + top pip.
  - **5-Resource Economy Readout (`ore`, `metal`, `isotope`, `plasma_gas`, `graviton_core`):** Compact `<TelemetryWell>` chips with color-coded `3px` micro-pips and tabular-nums income/stockpile rates.
- **Mid-Battle Commander Comms Pop-In:** Angled chamfered bulkhead frame (`rgba(10, 14, 24, 0.94)`), crisp cyan/magenta rim border, cel-shaded commander portrait cutout, and high-legibility transmission text box.

### 4.5 Campaign Briefing, Field Manual & Rules Modal (`SpacePiratesArenaRulesModal.tsx`)
- **Campaign Briefing:** Skin mission list rail with interlocking chamfered mission tabs (`OP-01`–`OP-05`), `<TelemetryWell>` for 5-resource sector scans and unlock bays, cel-shaded commander briefing frame, and keep unit sprite renders prominent on mission hero banners and ship-class unlock cards (`MissionUnlockCard.tsx`).
- **Field Manual / `SpacePiratesArenaRulesModal.tsx`:** Keep the existing 4-tab structure (including the 4th Hotkeys tab) and unit sprite renders inside unit dossiers. Use `<TacticalTabBar>` for interlocking tabs, `<TelemetryWell>` for stat bars/economy rules, `3px` faction accent strips for faction lore dossiers, and `<TacticalKeycap>` grids for the Hotkeys tab.
- **Admin Console (Units Editor / Rulesets):** Maintain the existing 6-tab unified layout and unit sprite previews; apply `.spa-surface-telemetry`, `.spa-surface-well`, and `.spa-tabular` tokens so admin tools visually match the game without changing slider/input behavior.

---

## 5. Phased Implementation Plan for Gemini CLI

Execute strictly in this order. Pause and run `npx tsc --noEmit && npm run build` after each phase.

1. **Phase 1 — Design Tokens & Primitives:**
   - Add `Orbitron`, `Chakra Petch`, and `JetBrains Mono` fonts.
   - Create `src/styles/spa-tactical.css` and import into `src/index.css`.
   - Create `src/components/ui/tactical/` (`TacticalFrame.tsx`, `ChamferButton.tsx`, `TelemetryWell.tsx`, `TacticalKeycap.tsx`, `SpaTitleLockup.tsx`, `TacticalTabBar.tsx`, `UnitSpriteShowcase.tsx`, and barrel `index.ts`).
2. **Phase 2 — Global Shell, Top Nav & Main Menu / Command Hub:**
   - Apply `.spa-backdrop-combat-flash` to non-match views.
   - Skin the global top navigation header and Command Hub hero/cards using the new primitives (zero layout/route changes), preserving the hero ship formation and displaying distinct registry-backed unit sprites across each menu/studio card.
3. **Phase 3 — Arena Lobby & Modals:**
   - Skin `ArenaMapModeCard.tsx`, `ArenaSeatRosterCard.tsx`, `ArenaDockingCard.tsx`, `MapPickerModal.tsx`, AI Commander Picker, and Rapid Docker Modal in place.
   - Verify fixed dimensions, locked `statusMsg`, hover tooltip behavior, and 5/5 auto-close remain untouched.
4. **Phase 4 — In-Match Tactical HUD:**
   - Skin top seat cards, bottom-bar deploy bays (1–8), flagship nav/doctrine switches (Q–R / A–F), 5-resource economy wells, and commander comms pop-in.
   - Verify **zero** `backdrop-filter` blur over the WebGL2 canvas and **zero** idle CSS animations.
5. **Phase 5 — Campaign Briefing, Field Manual / Rules Modal & Admin Skinning:**
   - Skin Campaign Briefing (preserving mission hero and unlock unit sprite renders), `SpacePiratesArenaRulesModal.tsx` (all 4 tabs), and Admin Console panels using the shared primitives.
6. **Phase 6 — Verification & Deployment Sync:**
   - Run `npx tsc --noEmit` and `npm run build`.
   - Verify in Chrome DevTools (Performance / Layers) that in-match WebGL2 frame pacing has zero composite-blur regressions and all hotkeys (`1–8`, `Q/W/E/R`, `A/S/D/F`) fire cleanly.
   - Commit clean changes and sync via Git to the Raspberry Pi 5 production host (`spa.streetcode101.com`).