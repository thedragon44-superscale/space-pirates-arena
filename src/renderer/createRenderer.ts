// src/renderer/createRenderer.ts
// Factory selecting between Ultra WebGL2 (Normal-Mapped Lighting + Shaders) and
// Standard Canvas2D based on DeveloperSettings, with safe hardware probe fallback.

import { useSettingsStore } from '../config/settingsStore';
import { Canvas2DRenderer } from './canvas2dRenderer';
import type { ViewportRenderer } from './viewportRenderer';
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
