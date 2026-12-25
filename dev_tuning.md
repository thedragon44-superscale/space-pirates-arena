# Space Pirates Arena — Admin Dev Tuning & Player Display Config Spec (CLI Handoff)

## 1. JSON Schema Split

### A. Admin Dev Tuning (`GET / PATCH /api/admin/arena/sp/config`)
Server-persisted defaults, feature kill-switches, and telemetry hooks. Live-patched without redeploying the client.

```json
{
  "displayDefaults": {
    "rendererMode": "webgl2",
    "resolutionScale": 1.25,
    "dprCap": 1.5,
    "maxCanvasPixels": 3686400,
    "autoResolutionScale": false,
    "targetFpsCap": 60,
    "vsyncHint": true,
    "backgroundThrottleFps": 15,
    "upscaleSharpen": 0.25,
    "uiScale": 1.0
  },
  "drs": {
    "enabled": false,
    "targetFrameMs": 25.0,
    "minScale": 0.75,
    "maxScale": 1.6,
    "stepDown": 0.1,
    "stepUp": 0.05,
    "cooldownMs": 1200,
    "sampleWindowFrames": 30
  },
  "renderPasses": {
    "pbrNormalMaps": true,
    "pbrOrmMaps": true,
    "bloomEnabled": true,
    "starfieldLayer": true,
    "nebulaLayer": true,
    "particleDensity": 1.0,
    "projectileTrails": true,
    "screenShake": true,
    "decalLimit": 64
  },
  "textureBudgets": {
    "maxTextureDim": 2048,
    "mipBias": 0.0,
    "uploadBudgetPerFrameMs": 2.0,
    "asyncDecode": true,
    "forceWebp": true
  },
  "netcode": {
    "renderDelayMs": 120,
    "adaptiveRenderDelay": true,
    "minRenderDelayMs": 80,
    "maxRenderDelayMs": 220,
    "maxExtrapolationMs": 60,
    "snapshotCoalesceWindowMs": 16,
    "simulatedRttMs": 0,
    "simulatedJitterMs": 0
  },
  "serverRoomLimits": {
    "maxUnitsPerRoom": 40,
    "maxProjectilesPerRoom": 64,
    "broadcastHzOverride": 20
  },
  "telemetry": {
    "sampleRateMs": 250,
    "longTaskThresholdMs": 50,
    "presetLabel": "940mx-tuned-v1",
    "exportRingBufferSize": 120
  }
}
```

### B. Player Display Settings (`localStorage` key: `spa_client_display_v1`)
Player-facing overrides that never require admin privileges.

```json
{
  "preset": "custom",
  "resolutionScale": 1.25,
  "dprCap": 1.5,
  "autoResolutionScale": false,
  "targetFpsCap": 60,
  "upscaleSharpen": 0.25,
  "uiScale": 1.0,
  "particleDensity": 0.85,
  "projectileTrails": true,
  "screenShake": true,
  "renderDelay": 100,
  "adaptiveRenderDelay": true,
  "backgroundThrottle": true
}
```

**Named Player Presets**
- `crisp_low_gpu`: `resolutionScale: 1.0`, `dprCap: 1.0`, `upscaleSharpen: 0.4`, `particleDensity: 0.6`, `targetFpsCap: 30`
- `balanced`: `resolutionScale: 1.25`, `dprCap: 1.5`, `upscaleSharpen: 0.25`, `particleDensity: 0.85`, `targetFpsCap: 60`
- `native_showcase`: `resolutionScale: 2.0`, `dprCap: 2.0`, `upscaleSharpen: 0.0`, `particleDensity: 1.0`, `targetFpsCap: 0` (uncapped)

---

## 2. `effectiveConfig` Precedence & Telemetry Provenance

Resolve the active runtime config through a single pure function: `resolveEffectiveDisplayConfig(adminConfig, userSettings, drsState, deviceInfo)`.

**Precedence Order (Highest -> Lowest):**
1. `drs_clamp`: Dynamic resolution scale / `maxCanvasPixels` hard ceiling (only when `drs.enabled` or `autoResolutionScale` is active).
2. `admin_lock`: Optional hard override flags from admin dev tuning (e.g., `renderPasses.*`, `textureBudgets.*`, `netcode.simulated*`).
3. `user_override`: Explicit values saved in `spa_client_display_v1`.
4. `admin_default`: Baseline values from `adminConfig.displayDefaults` and `adminConfig.netcode`.
5. `hardcoded_fallback`: Safe baseline (`resolutionScale: 1.0`, `dprCap: 1.0`, `renderDelayMs: 120`, `adaptiveRenderDelay: true`).

**Telemetry Sync Fix:**
Both `clientSettings.adaptiveRenderDelay` and `websocket.adaptiveRenderDelay` must read from `effectiveConfig.netcode.adaptiveRenderDelay` so telemetry matches active interpolation state.

```json
"effectiveConfig": {
  "resolutionScale": { "value": 1.25, "source": "user_override" },
  "dprCap": { "value": 1.5, "source": "admin_default" },
  "effectiveDpr": { "value": 1.25, "source": "drs_clamp" },
  "canvasPixels": { "value": 2592000, "source": "drs_clamp" },
  "adaptiveRenderDelay": { "value": true, "source": "user_override" },
  "renderDelayMs": { "value": 120, "source": "admin_default" },
  "presetLabel": "940mx-tuned-v1"
}
```

---

## 3. Admin `PATCH` Validation Bounds

Enforce server-side validation on `PATCH /api/admin/arena/sp/config` before persisting to PostgreSQL. Reject out-of-range values with `400 Bad Request` and the offending field name.

| Field | Type | Min | Max | Step / Allowed |
| :--- | :--- | :--- | :--- | :--- |
| `displayDefaults.resolutionScale` | float | `0.5` | `2.0` | `0.05` |
| `displayDefaults.dprCap` | float | `0.75` | `2.0` | `0.05` |
| `displayDefaults.maxCanvasPixels` | int | `921600` (1280x720) | `8294400` (4K) | - |
| `displayDefaults.targetFpsCap` | int | `0` | `240` | `0` (uncapped), `30`, `45`, `60`, `120` |
| `displayDefaults.upscaleSharpen` | float | `0.0` | `1.0` | `0.05` |
| `displayDefaults.uiScale` | float | `0.8` | `1.4` | `0.05` |
| `drs.targetFrameMs` | float | `8.0` | `50.0` | - |
| `drs.minScale` / `drs.maxScale` | float | `0.5` | `2.0` | `minScale <= maxScale` |
| `drs.stepDown` / `drs.stepUp` | float | `0.02` | `0.25` | - |
| `drs.cooldownMs` | int | `250` | `10000` | - |
| `renderPasses.particleDensity` | float | `0.0` | `1.5` | `0.05` |
| `renderPasses.decalLimit` | int | `0` | `256` | - |
| `textureBudgets.maxTextureDim` | int | `256` | `4096` | Power of 2 only |
| `textureBudgets.mipBias` | float | `-1.0` | `3.0` | `0.25` |
| `textureBudgets.uploadBudgetPerFrameMs` | float | `0.5` | `16.0` | - |
| `netcode.renderDelayMs` | int | `40` | `300` | `5` |
| `netcode.minRenderDelayMs` / `maxRenderDelayMs` | int | `40` | `400` | `min <= max` |
| `netcode.maxExtrapolationMs` | int | `0` | `150` | `5` |
| `netcode.simulatedRttMs` | int | `0` | `500` | - |
| `netcode.simulatedJitterMs` | int | `0` | `250` | - |
| `serverRoomLimits.maxUnitsPerRoom` | int | `4` | `100` | - |
| `serverRoomLimits.maxProjectilesPerRoom` | int | `8` | `256` | - |
| `serverRoomLimits.broadcastHzOverride` | int | `10` | `60` | - |

---

## 4. Implementation Checklist (CLI Handoff)

1. **Backend (Go):**
   - Extend `GET`/`PATCH /api/admin/arena/sp/config` struct and PostgreSQL JSONB config column with the fields above.
   - Add bounds validation middleware returning `{ "error": "invalid_field", "field": "...", "message": "..." }`.
   - Expose sanitized `displayDefaults` + `netcode` inside the public `GET /api/arena/sp/config` payload.
2. **Frontend Config Resolver:**
   - Add `resolveEffectiveDisplayConfig()` returning `{ values, sources }`.
   - Replace coarse `1.0x` / `1.5x` / `native` dropdown with a `0.05`-step slider (`0.5`-`2.0`) plus preset pills and a `Reset to Admin Default` button.
   - Wire `effectiveConfig.netcode.adaptiveRenderDelay` directly into the WebSocket interpolation buffer so telemetry matches `clientSettings`.
3. **Render & Telemetry Wiring:**
   - Apply `resolutionScale` + `dprCap` + `maxCanvasPixels` exclusively to the WebGL2 arena canvas (keep DOM/HUD at native DPR).
   - Wire `renderPasses` toggles into the scene renderer and include `effectiveConfig` (with provenance sources) and `presetLabel` in the JSON diagnostics export.
