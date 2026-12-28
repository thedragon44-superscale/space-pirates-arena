// src/renderer/createRenderer.ts
// Factory selecting between Ultra WebGL2 (Normal-Mapped Lighting + Shaders) and
// Standard Canvas2D based on DeveloperSettings, with safe hardware probe fallback.

import { useSettingsStore } from '../config/settingsStore';
import { Canvas2DRenderer } from './canvas2dRenderer';
import type { ViewportRenderer, ViewportRendererInitOptions } from './viewportRenderer';
import { probeWebGL2Support } from './webgl2/glUtils';
import { WebGL2Renderer } from './webgl2/webgl2Renderer';

export function createViewportRenderer(): ViewportRenderer {
  const mode = useSettingsStore.getState().rendererMode ?? 'webgl2';
  if (mode === 'webgl2' && probeWebGL2Support()) {
    console.info('[RENDERER] Initialized Ultra WebGL2 Renderer (normal-mapped dynamic lighting)');
    return new WebGL2Renderer();
  }
  if (mode === 'webgl2') {
    console.warn('[RENDERER] WebGL2 probe unavailable on this GPU/driver — falling back to Canvas2DRenderer');
  } else {
    console.info('[RENDERER] Initialized Standard Canvas2D Renderer');
  }
  return new Canvas2DRenderer();
}

/**
 * Creates and initializes a viewport renderer; if live WebGL2 context acquisition fails
 * on the target canvas despite the probe passing, cleanly falls back to Canvas2DRenderer.
 */
export function initViewportRendererWithFallback(
  canvas: HTMLCanvasElement,
  options?: ViewportRendererInitOptions
): ViewportRenderer {
  const renderer = createViewportRenderer();
  renderer.init(canvas, options);
  if (renderer instanceof WebGL2Renderer && !renderer.isInitialized()) {
    console.warn('[RENDERER] Live WebGL2 context acquisition failed — falling back to Canvas2DRenderer');
    renderer.destroy();
    const fallback = new Canvas2DRenderer();
    fallback.init(canvas, options);
    return fallback;
  }
  return renderer;
}
