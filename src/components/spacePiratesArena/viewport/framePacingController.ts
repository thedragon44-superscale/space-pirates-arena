// src/components/spacePiratesArena/viewport/framePacingController.ts
import { useDisplayConfigStore } from '../../../config/displayConfigResolver';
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

  liveGraphicsRuntime.activeRenderScale = initialScale;

  return {
    step(rafNow: number, container: HTMLDivElement, canvasRect: CanvasRect | null): boolean {
      const gfxStore = useGraphicsConfigStore.getState();
      const gfxCfg = gfxStore.config;

      // Frame cap pacing (skip render tick when under interval threshold; bypassed during active Auto-Tune)
      if (!tuneActive && lastRenderMs > 0) {
        const elapsedSinceRender = rafNow - lastRenderMs;
        if (gfxCfg.frameCap === 60 && elapsedSinceRender < 15.8) {
          return false;
        }
        if (gfxCfg.frameCap === 30 && elapsedSinceRender < 32.5) {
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
        liveGraphicsRuntime.activeRenderScale = currentDynScale;
      }

      if (tuneActive) {
        const stepElapsed = rafNow - tuneStepStartMs;
        // Skip first 2 frames after scale change so backbuffer resize settles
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
            currentDynScale = chosen;
            lastCfgScale = chosen;
            liveGraphicsRuntime.activeRenderScale = chosen;
            gfxStore.finishAutoTune(chosen, summary);
          } else {
            tuneStepStartMs = rafNow;
            tuneStepSumMs = 0;
            tuneStepFrames = 0;
            currentDynScale = AUTO_TUNE_CANDIDATES[tuneStepIdx];
            liveGraphicsRuntime.activeRenderScale = currentDynScale;
          }
        }
      } else {
        // Dynamic Resolution Stepper driven by effectiveConfig.drs / autoResolutionScale
        const displayStore = useDisplayConfigStore.getState();
        const resolvedDisplay = displayStore.getEffectiveConfig({
          devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
          viewportWidth: canvasRect?.width || container.clientWidth || 1280,
          viewportHeight: canvasRect?.height || container.clientHeight || 720,
        });
        const drsCfg = resolvedDisplay.values.drs;
        const drsActive =
          drsCfg.enabled ||
          resolvedDisplay.values.display.autoResolutionScale ||
          gfxCfg.dynamicResolution;
        const baseTargetScale = resolvedDisplay.values.display.resolutionScale;
        const fpsCap = resolvedDisplay.values.display.targetFpsCap;

        if (Math.abs(baseTargetScale - lastCfgScale) > 0.001) {
          lastCfgScale = baseTargetScale;
          currentDynScale = baseTargetScale;
          slowSinceMs = 0;
          fastSinceMs = 0;
          displayStore.setDrsState({ active: drsActive, currentScale: null });
          liveGraphicsRuntime.activeRenderScale = resolvedDisplay.values.display.effectiveDpr;
        }

        if (drsActive && fpsCap !== 30 && gfxCfg.frameCap !== 30) {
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
              displayStore.setDrsState({ active: true, currentScale: currentDynScale });
              liveGraphicsRuntime.activeRenderScale = currentDynScale;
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
              displayStore.setDrsState({ active: true, currentScale: currentDynScale });
              liveGraphicsRuntime.activeRenderScale = currentDynScale;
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
          displayStore.setDrsState({ active: false, currentScale: null });
          liveGraphicsRuntime.activeRenderScale = resolvedDisplay.values.display.effectiveDpr;
        }
      }

      return true;
    },

    cancelOnUnmount(): void {
      if (tuneActive) {
        tuneActive = false;
        liveGraphicsRuntime.activeRenderScale = tunePrevScale;
        useGraphicsConfigStore
          .getState()
          .finishAutoTune(null, 'Auto-Tune cancelled (viewport unmounted).');
      }
    },
  };
}
