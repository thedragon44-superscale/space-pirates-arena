// src/components/spacePiratesArena/viewport/framePacingController.ts
import {
  type ResolvedEffectiveDisplayConfig,
  useDisplayConfigStore,
} from '../../../config/displayConfigResolver';
import {
  type RenderScale,
  liveGraphicsRuntime,
  useGraphicsConfigStore,
} from '../../../config/graphicsConfig';

export const AUTO_TUNE_CANDIDATES: readonly RenderScale[] = [1.0, 0.85, 0.75, 0.65, 0.5];
export const AUTO_TUNE_STEP_MS = 600; // 5 steps * 600ms = 3.0s live benchmark

export interface CanvasRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FramePacingController {
  /**
   * Advances frame-cap check, 120-frame ring buffer metrics, 3s Auto-Tune, and DRS stepper.
   * Returns false when the current RAF tick should be skipped due to 30/60 FPS cap.
   */
  step(rafNow: number, container: HTMLDivElement, canvasRect: CanvasRect | null): boolean;
  getLastResolvedDisplay(): ResolvedEffectiveDisplayConfig | null;
  cancelOnUnmount(): void;
}

export function createFramePacingController(initialScale: RenderScale): FramePacingController {
  // Zero-allocation frame-pacing, 120-frame ring buffer, dynamic resolution & 3s Auto-Tune state
  const frameRing = new Float32Array(120);
  let frameRingHead = 0;
  let frameRingCount = 0;
  let frameRingSum = 0;
  let lastRenderMs = 0;
  let currentDynScale: number = initialScale;
  let lastCfgScale: number = initialScale;
  let slowSinceMs = 0;
  let fastSinceMs = 0;

  let tuneActive = false;
  let tuneStepIdx = 0;
  let tuneStepStartMs = 0;
  let tuneStepSumMs = 0;
  let tuneStepFrames = 0;
  let tuneBestScale: RenderScale | null = null;
  let tuneBestAvgMs = 999;
  let tunePrevScale: RenderScale = initialScale;
  let lastResolvedDisplay: ResolvedEffectiveDisplayConfig | null = null;

  liveGraphicsRuntime.activeRenderScale = initialScale;

  return {
    step(rafNow: number, container: HTMLDivElement, canvasRect: CanvasRect | null): boolean {
      const gfxStore = useGraphicsConfigStore.getState();
      const gfxCfg = gfxStore.config;
      const displayStore = useDisplayConfigStore.getState();
      const deviceInfo = {
        devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
        viewportWidth: canvasRect?.width || container.clientWidth || 1280,
        viewportHeight: canvasRect?.height || container.clientHeight || 720,
      };
      const resolvedDisplay = displayStore.getEffectiveConfig(deviceInfo);
      lastResolvedDisplay = resolvedDisplay;

      // Unified FPS cap from displayConfigResolver (0 = uncapped/vsync) & legacy graphicsStore cap.
      // Honor explicit user override in displayStore directly (0 = VSync uncapped); otherwise honor
      // legacy graphicsStore frameCap so VSync ('vsync' -> 0) is never clamped down to 30/60.
      // Apply jitter tolerance (~14% / max 2.5ms) so native 60Hz VSync ticks arriving at 15.0-16.5ms
      // never falsely drop a frame into a 33.3ms stutter, while 120Hz+ monitors lock cleanly 2:1 / 4:1.
      const displayCap = resolvedDisplay.values.display.targetFpsCap;
      const displayCapIsUserOverride = resolvedDisplay.sources.targetFpsCap === 'user_override';
      const legacyCap = gfxCfg.frameCap === 'vsync' ? 0 : gfxCfg.frameCap;
      const effectiveCap = displayCapIsUserOverride
        ? displayCap
        : gfxCfg.frameCap === 'vsync'
        ? 0
        : displayCap === 0
        ? 0
        : legacyCap > 0
        ? legacyCap
        : displayCap;

      if (!tuneActive && lastRenderMs > 0 && effectiveCap > 0) {
        const targetIntervalMs = 1000 / effectiveCap;
        const jitterToleranceMs = Math.min(2.5, targetIntervalMs * 0.14);
        if (rafNow - lastRenderMs < targetIntervalMs - jitterToleranceMs) {
          return false;
        }
      }

      const frameIntervalMs =
        lastRenderMs > 0 ? Math.min(250, Math.max(0.5, rafNow - lastRenderMs)) : 16.67;
      lastRenderMs = rafNow;

      // Update pre-allocated 120-frame ring buffer (zero allocations)
      if (frameRingCount === 120) {
        frameRingSum -= frameRing[frameRingHead];
      } else {
        frameRingCount++;
      }
      frameRing[frameRingHead] = frameIntervalMs;
      frameRingSum += frameIntervalMs;
      frameRingHead = (frameRingHead + 1) % 120;
      const avgFrameMs = frameRingCount > 0 ? frameRingSum / frameRingCount : frameIntervalMs;

      liveGraphicsRuntime.lastFrameMs = frameIntervalMs;
      liveGraphicsRuntime.avgFrameMs = avgFrameMs;
      liveGraphicsRuntime.fps = avgFrameMs > 0 ? 1000 / avgFrameMs : 0;

      // 3-second Auto-Tune live GPU benchmark driver
      if (liveGraphicsRuntime.autoTuneRequested && !tuneActive) {
        liveGraphicsRuntime.autoTuneRequested = false;
        liveGraphicsRuntime.autoTuneActive = true;
        tuneActive = true;
        tuneStepIdx = 0;
        tuneStepStartMs = rafNow;
        tuneStepSumMs = 0;
        tuneStepFrames = 0;
        tuneBestScale = null;
        tuneBestAvgMs = 999;
        tunePrevScale = gfxCfg.renderScale;
        currentDynScale = AUTO_TUNE_CANDIDATES[0];
        displayStore.setDrsState({
          active: true,
          currentScale: currentDynScale,
          reason: 'auto_tune',
        });
        liveGraphicsRuntime.activeRenderScale =
          displayStore.getEffectiveConfig(deviceInfo).values.display.effectiveDpr;
      }

      if (tuneActive) {
        const stepElapsed = rafNow - tuneStepStartMs;
        // Skip first 50ms after scale change so backbuffer resize settles
        if (stepElapsed > 50) {
          tuneStepSumMs += frameIntervalMs;
          tuneStepFrames++;
        }
        if (stepElapsed >= AUTO_TUNE_STEP_MS) {
          const stepAvg = tuneStepFrames > 0 ? tuneStepSumMs / tuneStepFrames : frameIntervalMs;
          const testedScale = AUTO_TUNE_CANDIDATES[tuneStepIdx];
          if (tuneBestScale === null && stepAvg < 16.0) {
            tuneBestScale = testedScale;
            tuneBestAvgMs = stepAvg;
          }
          tuneStepIdx++;
          if (tuneStepIdx >= AUTO_TUNE_CANDIDATES.length) {
            tuneActive = false;
            const chosen: RenderScale = tuneBestScale ?? 0.5;
            const summary =
              tuneBestScale !== null
                ? `Auto-Tune applied ${chosen}x (${tuneBestAvgMs.toFixed(1)}ms avg).`
                : `Auto-Tune applied ${chosen}x (lowest scale for max headroom).`;
            // Clear temporary benchmark override and persist chosen resolution scale to both stores
            displayStore.setDrsState({ active: false, currentScale: null, reason: undefined });
            displayStore.setUserSetting('resolutionScale', chosen);
            if (chosen > resolvedDisplay.values.display.dprCap) {
              displayStore.setUserSetting('dprCap', chosen);
            }
            const persistedDisplay = displayStore.getEffectiveConfig(deviceInfo);
            const persistedBaseScale = Math.min(
              persistedDisplay.values.display.resolutionScale,
              persistedDisplay.values.display.dprCap
            );
            currentDynScale = persistedBaseScale;
            lastCfgScale = persistedBaseScale;
            slowSinceMs = 0;
            fastSinceMs = 0;
            gfxStore.finishAutoTune(chosen, summary);
            liveGraphicsRuntime.activeRenderScale = persistedDisplay.values.display.effectiveDpr;
          } else {
            tuneStepStartMs = rafNow;
            tuneStepSumMs = 0;
            tuneStepFrames = 0;
            currentDynScale = AUTO_TUNE_CANDIDATES[tuneStepIdx];
            displayStore.setDrsState({
              active: true,
              currentScale: currentDynScale,
              reason: 'auto_tune',
            });
            liveGraphicsRuntime.activeRenderScale =
              displayStore.getEffectiveConfig(deviceInfo).values.display.effectiveDpr;
          }
        }
      } else {
        // Dynamic Resolution Stepper driven by effectiveConfig.drs / autoResolutionScale
        const drsCfg = resolvedDisplay.values.drs;
        const drsActive =
          drsCfg.enabled ||
          resolvedDisplay.values.display.autoResolutionScale ||
          gfxCfg.dynamicResolution;
        const baseTargetScale = Math.min(
          resolvedDisplay.values.display.resolutionScale,
          resolvedDisplay.values.display.dprCap
        );
        const fpsCap = effectiveCap;

        if (Math.abs(baseTargetScale - lastCfgScale) > 0.001) {
          lastCfgScale = baseTargetScale;
          currentDynScale = baseTargetScale;
          slowSinceMs = 0;
          fastSinceMs = 0;
          displayStore.setDrsState({ active: drsActive, currentScale: null, reason: undefined });
          liveGraphicsRuntime.activeRenderScale =
            displayStore.getEffectiveConfig(deviceInfo).values.display.effectiveDpr;
        }

        if (drsActive && fpsCap !== 30) {
          const sampleWindow = Math.max(5, Math.min(120, drsCfg.sampleWindowFrames || 30));
          const targetFrameMs = drsCfg.targetFrameMs || 25.0;
          const cooldownMs = drsCfg.cooldownMs || 1200;
          if (
            frameRingCount >= sampleWindow &&
            avgFrameMs > targetFrameMs &&
            currentDynScale > drsCfg.minScale
          ) {
            fastSinceMs = 0;
            if (slowSinceMs === 0) {
              slowSinceMs = rafNow;
            } else if (rafNow - slowSinceMs >= cooldownMs) {
              currentDynScale = Math.max(
                drsCfg.minScale,
                Math.round((currentDynScale - drsCfg.stepDown) * 100) / 100
              );
              slowSinceMs = rafNow;
              displayStore.setDrsState({
                active: true,
                currentScale: currentDynScale,
                reason: 'drs',
              });
              liveGraphicsRuntime.activeRenderScale =
                displayStore.getEffectiveConfig(deviceInfo).values.display.effectiveDpr;
            }
          } else if (
            frameRingCount >= sampleWindow &&
            avgFrameMs < targetFrameMs * 0.72 &&
            currentDynScale < Math.min(baseTargetScale, drsCfg.maxScale)
          ) {
            slowSinceMs = 0;
            if (fastSinceMs === 0) {
              fastSinceMs = rafNow;
            } else if (rafNow - fastSinceMs >= cooldownMs * 2) {
              currentDynScale = Math.min(
                Math.min(baseTargetScale, drsCfg.maxScale),
                Math.round((currentDynScale + drsCfg.stepUp) * 100) / 100
              );
              fastSinceMs = rafNow;
              displayStore.setDrsState({
                active: true,
                currentScale: currentDynScale,
                reason: 'drs',
              });
              liveGraphicsRuntime.activeRenderScale =
                displayStore.getEffectiveConfig(deviceInfo).values.display.effectiveDpr;
            }
          } else {
            slowSinceMs = 0;
            fastSinceMs = 0;
          }
        } else {
          if (currentDynScale !== baseTargetScale) {
            currentDynScale = baseTargetScale;
            slowSinceMs = 0;
            fastSinceMs = 0;
          }
          displayStore.setDrsState({ active: false, currentScale: null, reason: undefined });
          liveGraphicsRuntime.activeRenderScale = resolvedDisplay.values.display.effectiveDpr;
        }
      }

      return true;
    },

    getLastResolvedDisplay(): ResolvedEffectiveDisplayConfig | null {
      return lastResolvedDisplay;
    },

    cancelOnUnmount(): void {
      if (tuneActive) {
        tuneActive = false;
        useDisplayConfigStore
          .getState()
          .setDrsState({ active: false, currentScale: null, reason: undefined });
        liveGraphicsRuntime.activeRenderScale = tunePrevScale;
        useGraphicsConfigStore
          .getState()
          .finishAutoTune(null, 'Auto-Tune cancelled (viewport unmounted).');
      }
    },
  };
}
