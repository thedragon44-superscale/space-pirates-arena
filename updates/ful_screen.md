# CLI Handoff: Steam-Style Fullscreen Enforcement & Gate Overlay

## 1. Objective
Eliminate UI component bunching and overlap in windowed mode on `spa.streetcode101.com` (Chrome) by enforcing fullscreen whenever a player is authenticated:
1. **Keep Chrome Password Autofill, Disable Auto-Login:** Stop bypassing the login screen on page load so every session entry is backed by a valid browser user gesture.
2. **Force Fullscreen on Login / Launch:** Enter fullscreen synchronously on the login/launch click.
3. **Fullscreen Gate Overlay on Exit:** Because Chrome reserves `Esc` / `F11` to exit fullscreen, immediately cover the viewport with a blocking **Fullscreen Gate Overlay** whenever `document.fullscreenElement` becomes `null` while authenticated, giving the player **Resume Fullscreen** or **Log Out**.
4. **Clean Exit on Logout:** Logging out exits fullscreen and returns cleanly to the windowed login screen.

---

## 2. Pre-Implementation Audit (Inspect Before Editing)
Before modifying files, locate and inspect:
- The login component/form and auth context/store (token persistence in `localStorage` / cookies and any `useEffect` that auto-hydrates into the lobby/menu on mount).
- The global logout handler (top navigation header / settings / auth store).
- Any existing fullscreen helper, hook, or toggle button so we do not leave duplicate `fullscreenchange` listeners or conflicting controls.
- The root authenticated app shell (`App.tsx` or equivalent) to determine the highest z-index layer above HUD, WebGL2 canvas, and modals.

---

## 3. Architecture & File Plan

### A. Create `useFullscreenGate.ts` (or consolidate into existing fullscreen hook)
Create a dedicated hook managing browser fullscreen state cleanly:
- **State:**
  - `isFullscreen: boolean` — initialized from `Boolean(document.fullscreenElement)`.
  - `fsError: string | null` — captures rejected fullscreen requests (e.g., missing gesture or browser policy block).
- **Listeners:**
  - Subscribe to `fullscreenchange` and `fullscreenerror` on `document` inside `useEffect` with proper cleanup.
- **Actions:**
  - `enterFullscreen(): Promise<boolean>` — calls `document.documentElement.requestFullscreen()` wrapped in `try/catch`, clearing or setting `fsError`, returning `true` on success and `false` on failure.
  - `exitFullscreen(): Promise<void>` — checks `if (document.fullscreenElement)` before calling `document.exitFullscreen()` wrapped in `try/catch`.

### B. Auth & Login Flow (Autofill Yes, Auto-Login No)
1. **Standard Credentials Form:**
   - Keep standard `<form>` semantics with `<input name="username" autoComplete="username" />` and `<input type="password" name="password" autoComplete="current-password" />` so Chrome autofills saved credentials without auto-submitting.
   - Inside `onSubmit`:
     - Call `enterFullscreen()` **synchronously before** `await`-ing the Go backend auth request (awaiting network I/O first can expire Chrome's user-gesture token).
     - Proceed with the auth request.
     - If authentication fails, call `exitFullscreen()` in the error branch and display the login error normally in windowed mode.
2. **Persisted Session / Page Refresh Handling:**
   - If a valid session token/cookie is detected on page load, **do not** automatically mount the main menu/lobby in windowed mode.
   - Instead, keep the player on the entry screen in a `"session_ready"` state showing:
     - Primary button: **ENTER COCKPIT** (calls `enterFullscreen()`, then transitions into the authenticated shell).
     - Secondary button: **LOG OUT** (clears persisted session and reveals the credential form).

### C. Create `FullscreenGateOverlay.tsx`
Mount this component at the root of the authenticated shell so it sits above the WebGL2 canvas, HUD, and all modals (`fixed inset-0 z-[9999]`).

- **Render Condition:** `isAuthenticated && !isFullscreen && !isLoggingOut`
- **Visual Style:** Match the tactical bulkhead / smoked-glass HUD aesthetic (`bg-black/95 backdrop-blur-md`, crisp border framing, low-motion, zero clutter). The backdrop must be opaque enough to completely hide any bunched windowed UI underneath and block all pointer/keyboard interaction (`pointer-events-auto`).
- **Content:**
  - Status header: `FULLSCREEN REQUIRED`
  - Single-line subtext: `Space Pirates Arena requires fullscreen mode to keep the tactical HUD aligned.`
  - Inline error readout if `fsError` is non-null.
  - **Primary CTA:** `RESUME FULLSCREEN` — invokes `enterFullscreen()` (fresh user gesture).
  - **Secondary CTA:** `LOG OUT` — invokes the global logout flow.
- **In-Match Behavior (Critical):**
  - Showing the gate overlay must **NOT** tear down the WebSocket connection, unmount the WebGL2 canvas, or forfeit an active match. It is strictly a viewport-level overlay so an accidental `Esc` press mid-match can be recovered in one click.

### D. Logout Flow & Existing Fullscreen Controls
- **Logout Handler:** Update the shared logout function (used by the top nav header, menus, and `FullscreenGateOverlay`) to:
  1. Set a brief `isLoggingOut` guard (prevents the Gate Overlay from flashing during teardown).
  2. Call `await exitFullscreen()`.
  3. Clear auth/session state and return to the windowed login form.
- **Existing Fullscreen Toggles:** If a manual fullscreen toggle exists in the header or client settings, remove it or replace it with a read-only status label (`Fullscreen: Locked`) so players cannot drop out of fullscreen without triggering the gate.

---

## 4. Constraints & Guardrails
- **Frontend Only:** Do not modify Go backend auth endpoints, PostgreSQL schemas, FlatBuffers, or the 60Hz WebSocket loop.
- **No Unhandled Rejections:** Every `requestFullscreen()` and `exitFullscreen()` call must safely catch browser errors (Chrome throws if called when not active or without a gesture).
- **Zero Hardcoded Inline Styles:** Use existing Tailwind utility classes and theme tokens.
- **Granular Changes:** Keep diffs scoped strictly to auth entry, fullscreen hook, gate overlay, and logout wiring.

---

## 5. Verification Checklist
- [ ] **Saved Password Autofill:** Open login page in Chrome with saved credentials → fields autofill, app does **not** auto-login.
- [ ] **Login → Fullscreen:** Click Login → browser immediately enters fullscreen and loads the authenticated UI.
- [ ] **Failed Login Rollback:** Submit wrong password → exits fullscreen cleanly and displays auth error in windowed mode.
- [ ] **Page Refresh With Valid Token:** Reload while logged in → shows **ENTER COCKPIT** / **LOG OUT** screen instead of bunched windowed lobby; clicking **ENTER COCKPIT** enters fullscreen and resumes UI.
- [ ] **`Esc` Key in Lobby & Mid-Match:** Press `Esc` → Gate Overlay immediately obscures the windowed UI; active WebSocket/match stays connected; clicking **RESUME FULLSCREEN** restores fullscreen seamlessly.
- [ ] **Log Out (Header & Gate Overlay):** Clicking **LOG OUT** from either location exits fullscreen and returns to the windowed login screen without flashing the gate overlay.
