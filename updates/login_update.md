# CLI Handoff: Space Pirates Arena — Editorial Login Spread & Admin Hydration

## Objective
Upgrade `src/components/system/LoginScreen.tsx` from a single-column auth overlay into a *Game Informer*-style editorial login spread hydrated by a dedicated **Login Spread** curation section inside the existing admin console.

- **Reuse the existing admin asset pipeline** (uploads, background removal, WebP outputs, and storage URLs). Do **not** build a separate uploader or duplicate S3/MinIO bucket flow.
- **Single curated image per Hero Slide** (no alpha-cutout layering required).

---

## 1. Non-Breaking Auth & Gesture Constraints (`LoginScreen.tsx`)
Preserve all existing authentication, session, and fullscreen behavior:
- Keep `Sign In` / `Create Account` (`ToggleGroup`), `loginPlayer`, `registerPlayer`, `normalizePlayerRole`, `persistAuthToken`, and `onLoginSuccess`.
- Keep `enterFullscreen()` triggered **synchronously** inside `handleSubmit` before awaiting network I/O, and preserve `exitFullscreen()` on auth failure/error.
- Keep the `readySession` verified state (`Enter Cockpit`, `Log Out`, `fsError` display).
- Keep the `__ENABLE_ADMIN_TOOLS__ && !isLocked` gate around `ServerEndpointPicker`.
- Continue using existing UI primitives (`TacticalFrame`, `ChamferButton`, `TelemetryWell`, `ToggleGroup`, `Input`, `Label`, `TooltipProvider`) and `spa_login.webp` as the compiled fallback asset.

---

## 2. Layout & Viewport Architecture (`LoginScreen.tsx`)

### Desktop (`lg+`, 1080p Target)
Enforce a single-viewport (`h-screen overflow-hidden`) layout with zero vertical clipping on `1920x1080`:
1. **Top Issue Masthead (~32px fixed height)**
   - Magazine header strip spanning the viewport: `SPA // OPEN BETA DOSSIER`, issue/build stamp, and live uplink indicator.
2. **Two-Tier Grid (Bottom-First Height Reservation)**
   - **Bottom Row (~44–48% viewport height, reserved first):** 2-column split — **Auth / Session Bulkhead** on the left (~420–440px), **Faction & Esports Crest Wild Card** on the right (`minmax(0, 1fr)`).
   - **Top Row (~52–56% viewport height, flexes into remaining space):** Full-width **Hero Mechanics Card**.
3. **Constant Auth Card Height**
   - Move `ServerEndpointPicker` out of the inline vertical flow into a compact **popover or slide-over** triggered from the uplink bar so opening it never pushes the submit button below the fold.
   - Keep `Create Account` confirmation input and validation error slots compact so toggling modes does not overflow the bottom row.

### Responsive / Narrow Viewports (below `lg`)
- Allow vertical scroll (`min-h-screen overflow-y-auto`) and reorder visually so **Auth / Enter Cockpit** renders **first**, **Hero Mechanics Card** renders **second**, and **Faction Crest Wild Card** renders **third**.

---

## 3. Component Modules

### A. Top Row — Hero Mechanics Card (Internal 2-Column Split)
- **Left ~68% (Cover Stage):**
  - Displays the active slide's single curated image (`object-cover`) over a dark bottom gradient scrim.
  - Overlays: angled editorial kicker stamp (e.g., `MECHANIC 01 // FLEET DOCKER`), bold display headline, and 1–2 line admin caption.
  - Collapse caption block cleanly if empty.
- **Right ~32% (Docked View Switcher Rail):**
  - Vertical stack of 4–5 chamfered selector tabs (e.g., `Fleet Docker`, `Pilot Bay`, `Characters`, `Cutscenes`, `Combat / Shields`).
  - Each tab shows a cropped micro-thumbnail of its slide image, short tab label, and 2–3 word sub-tag.
  - Clicking a tab swaps the Cover Stage immediately with crisp, low-motion state feedback (no autoplay hijacking, no video embeds).
  - If only 1 slide is enabled, hide or lock the switcher cleanly without leaving broken empty slots.

### B. Bottom Left — Auth / Session Bulkhead
- Existing `TacticalFrame` (`variant="bulkhead"`, `chamfer="lg"`, `microgrid`) housing either the `readySession` gate or the `Sign In` / `Create Account` form, with the uplink bar triggering the `ServerEndpointPicker` popover/drawer.

### C. Bottom Right — Wild Card: Faction & Esports Crest Dossier
- Matching `TacticalFrame` bulkhead parity (smoked-glass, microgrid, chamfered corners) with an editorial header (e.g., `FACTION & SQUAD CRESTS`).
- **Emblem Plates:** Responsive grid of dark chamfered tiles displaying transparent WebP faction/esports team crests (e.g., `IUN`, `NUB`, `VSP`, `AET`, and custom team crests) alongside their short code/name.
- **Interactive Intel Strip:** Hovering or clicking a crest highlights its accent border/glow and updates a compact 1-line caption/tagline bar along the bottom edge of the card.

---

## 4. Backend & Hydration Contract (Go + PostgreSQL)

### Storage
Persist a versioned `login_showcase_config` record in PostgreSQL (JSONB column or dedicated settings table) storing the following JSON shape:

    {
      "issueLabel": "SPA // ISSUE 05",
      "mastheadTag": "OPEN BETA DOSSIER",
      "updatedAt": "2026-12-24T00:00:00Z",
      "heroSlides": [
        {
          "id": "slide-1",
          "assetId": "existing-media-asset-id",
          "tabLabel": "Fleet Docker",
          "subTag": "Bay Staging",
          "kicker": "MECHANIC 01 // FLEET DOCKER",
          "headline": "SLOT PILOTS & RESOLVE CONFLICTS",
          "caption": "Dock ship sprites over live pilot cards and stage campaign or arena squadrons.",
          "sortOrder": 0,
          "enabled": true
        }
      ],
      "wildCard": {
        "title": "FACTION & SQUAD CRESTS",
        "crests": [
          {
            "id": "crest-1",
            "assetId": "existing-crest-asset-id",
            "code": "IUN",
            "name": "Solaria-Prime",
            "caption": "Project faction and esports team crests directly onto ship shields.",
            "accentColor": "#38bdf8",
            "sortOrder": 0,
            "enabled": true
          }
        ]
      }
    }

### Endpoints
1. **Public Read (`GET /api/public/login-showcase`)**
   - Unauthenticated, read-only.
   - Returns only `enabled: true` slides and crests sorted by `sortOrder`, with `assetId` resolved to the existing asset pipeline's public image URL.
   - Include ETag / short-TTL cache headers.
2. **Admin Read/Write (`GET` / `PUT /api/admin/login-showcase`)**
   - Protected by existing admin auth middleware.
   - Validate all `assetId` values against the existing media/asset table and enforce character limits server-side.

### Pre-Auth Hydration & Fallback Resilience
- On frame 0, `LoginScreen` renders immediately using a compiled fallback manifest (`spa_login.webp` + default slide copy + default faction codes) so authentication is never blocked or delayed.
- Hydrate silently from `GET /api/public/login-showcase` on mount.
- Per-slot `onError` fallback: if an individual slide image fails to load, fall back to `spa_login.webp`; if a crest logo fails to load, render its styled faction `code` badge without breaking the tile grid.

---

## 5. Admin Console — Dedicated "Login Spread" Manager
Add a **Login Spread** tab/panel inside the existing admin console:
- **Asset Picker Integration:** Select images directly from the existing admin asset library (already processed through WebP/background-removal funnels).
- **Hero Spread Slides Section:**
  - Add/remove/enable/disable and reorder slides.
  - Editable fields with enforced character limits:
    - `tabLabel` (max 18 chars)
    - `subTag` (max 24 chars)
    - `kicker` (max 36 chars)
    - `headline` (max 52 chars)
    - `caption` (max 140 chars)
- **Wild Card Crests Section:**
  - Add/remove/enable/disable and reorder faction/team crests from existing assets.
  - Editable fields with enforced character limits:
    - `code` (max 6 chars)
    - `name` (max 28 chars)
    - `caption` (max 100 chars)
    - `accentColor` (hex / design token selector)
- **Controls:** `Save & Publish` and `Reset to Defaults`, with live inline validation against character limits.

---

## 6. Verification Checklist
- [ ] `go test ./...` passes for new migration, repository, and public/admin showcase handlers.
- [ ] Frontend TypeScript check and Vite production build pass with zero warnings/errors.
- [ ] Admin can assign existing library assets to Hero Slides and Wild Card Crests, edit captions, reorder, disable, and save; `LoginScreen` reflects changes on reload.
- [ ] `LoginScreen` renders cleanly offline or when the showcase endpoint returns empty/500, falling back to `spa_login.webp` and default entries.
- [ ] On `1920x1080`, `Sign In`, `Create Account`, `readySession`, and the `ServerEndpointPicker` popover all remain visible without vertical clipping; below `lg`, Auth stacks first.
- [ ] Synchronous `enterFullscreen()` gesture on login/register submit and `readySession` cockpit entry work identically to before.
