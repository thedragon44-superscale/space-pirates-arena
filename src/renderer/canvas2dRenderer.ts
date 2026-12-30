// src/renderer/canvas2dRenderer.ts
// Thin re-export shim preserving all external imports -> ./canvas2d
export {
  Canvas2DRenderer,
  type CachedEnvSprite,
  serializeColorMap,
  serializeEnvObjectColorSig,
  bakeEnvObjectOffscreen,
} from './canvas2d';
