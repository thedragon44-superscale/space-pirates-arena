// src/renderer/canvas2d/Canvas2DRenderer.ts
// High-performance HTML5 2D Canvas implementation of ViewportRenderer.
// Uses offscreen-cached Environment Objects (with automatic invalidation when async resource
// color maps arrive), frustum culling, offscreen arena backdrops, and crisp ctx.drawImage PNG sprites.
import { resolveEffectiveDpr } from '../../config/settingsStore';
import { recordRendererDiagnostics } from '../../services/diagnosticsCollector';
import {
  DEFAULT_RESOURCE_COLORS,
  RenderableEnvObject,
  isSoftEnvLayer,
} from '../../utils/envRenderer';
import { drawCargoBox3D } from '../cargoBoxVector';
import { SpaceBackdropRenderer } from '../spaceBackdrop';
import { preloadUnitSprites } from '../spriteRegistry';
import { VfxEngine } from '../vfxEngine';
import {
  ViewportCameraState,
  computeCameraTransform,
  computeVisibleWorldBounds,
} from '../viewportCamera';
import type {
  ViewportFrameState,
  ViewportRenderer,
  ViewportRendererInitOptions,
} from '../viewportRenderer';
import {
  type CachedArenaBackdrop,
  drawBackdrop,
  drawBeacons,
  drawCachedEnvPass,
  drawCryoClouds,
  drawEnvDynamicEffects,
  drawLegacyRocks,
  drawResourceNodes,
  drawVortexMines,
  drawWormholes,
  drawWrecks,
} from './drawBackdropAndWorld';
import {
  drawBeams,
  drawFloatingTexts,
  drawProjectiles,
  drawRadarBlips,
} from './drawCombatOverlays';
import { drawGhostSprite, drawUnits } from './drawUnits';
import {
  type CachedEnvSprite,
  bakeEnvObjectOffscreen,
  serializeColorMap,
  serializeEnvObjectColorSig,
} from './envOffscreenBaker';

export class Canvas2DRenderer implements ViewportRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private viewWidth = 1;
  private viewHeight = 1;
  private dpr = 1;
  private defaultBackground = '#050811';

  private envObjects: readonly RenderableEnvObject[] = [];
  private lastEnvColorMap: Record<number, string> | null = null;
  private lastEnvBakeDpr = 1;
  private envCache = new Map<number, CachedEnvSprite>();
  private envActiveIds = new Set<number>();
  private envParentById = new Map<number, RenderableEnvObject>();
  private arenaBackdropCache: CachedArenaBackdrop | null = null;
  private spaceBackdrop = new SpaceBackdropRenderer();
  private vfxEngine = new VfxEngine();

  public init(canvas: HTMLCanvasElement, options?: ViewportRendererInitOptions): void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    if (options?.backgroundColor) {
      this.defaultBackground = options.backgroundColor;
    }
    preloadUnitSprites();
  }

  public resize(width: number, height: number, dpr?: number): void {
    const nextW = Math.max(1, Math.floor(width));
    const nextH = Math.max(1, Math.floor(height));
    const nextDpr = resolveEffectiveDpr(dpr);

    this.viewWidth = nextW;
    this.viewHeight = nextH;
    this.dpr = nextDpr;

    if (!this.canvas) return;
    const pixelW = Math.round(nextW * nextDpr);
    const pixelH = Math.round(nextH * nextDpr);
    if (this.canvas.width !== pixelW) this.canvas.width = pixelW;
    if (this.canvas.height !== pixelH) this.canvas.height = pixelH;
    recordRendererDiagnostics({
      backend: 'canvas2d',
      webglRenderer: null,
      webglVendor: null,
      isSoftwareRenderer: false,
      devicePixelRatio: dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio ?? 1 : 1),
      effectiveDpr: nextDpr,
      canvasWidth: pixelW,
      canvasHeight: pixelH,
      autoScaleCapped: false,
    });
  }

  public setEnvObjects(
    envObjects: readonly RenderableEnvObject[],
    colorByResourceEnum: Record<number, string> = DEFAULT_RESOURCE_COLORS
  ): void {
    const bakeDpr = Math.min(this.dpr, 1.5);
    // O(1) fast-skip when static map env objects, color map ref, and bake DPR are unchanged
    if (
      envObjects === this.envObjects &&
      colorByResourceEnum === this.lastEnvColorMap &&
      bakeDpr === this.lastEnvBakeDpr
    ) {
      return;
    }
    this.envObjects = envObjects;
    this.lastEnvColorMap = colorByResourceEnum;
    this.lastEnvBakeDpr = bakeDpr;
    this.envActiveIds.clear();
    this.envParentById.clear();

    if (!envObjects || envObjects.length === 0) {
      if (this.envCache.size > 0) this.envCache.clear();
      return;
    }

    const colorSig = serializeColorMap(colorByResourceEnum);

    for (let i = 0; i < envObjects.length; i++) {
      const obj = envObjects[i];
      this.envActiveIds.add(obj.id);
      this.envParentById.set(obj.id, obj);

      const soft = isSoftEnvLayer(obj.objectType);
      const objColorSig = serializeEnvObjectColorSig(obj, colorSig);
      const cached = this.envCache.get(obj.id);
      if (
        !cached ||
        cached.blueprintId !== obj.blueprintId ||
        cached.componentCount !== obj.components.length ||
        cached.boundingRadius !== obj.boundingRadius ||
        cached.colorSig !== objColorSig ||
        cached.bakeDpr !== bakeDpr ||
        cached.soft !== soft
      ) {
        this.envCache.set(
          obj.id,
          bakeEnvObjectOffscreen(obj, colorByResourceEnum, objColorSig, soft, bakeDpr)
        );
      }
    }

    for (const id of this.envCache.keys()) {
      if (!this.envActiveIds.has(id)) {
        this.envCache.delete(id);
      }
    }
  }

  public render(frame: ViewportFrameState, camera: ViewportCameraState): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const w = this.viewWidth;
    const h = this.viewHeight;
    const dpr = this.dpr;

    // 1. Clear full viewport in screen space (use fast 'low' smoothing for soft nebula wash)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.fillStyle = frame.backgroundColor || this.defaultBackground;
    ctx.fillRect(0, 0, w, h);

    // 1b. Compute camera transform & draw multi-layer deep-space parallax starfield + cosmic nebula wash behind tactical grids
    const { scale, offsetX, offsetY } = computeCameraTransform(camera, w, h);
    const bounds = computeVisibleWorldBounds(camera, w, h, 240);
    const pixelScale = scale * dpr;
    const camX = (w * 0.5 - offsetX) / scale;
    const camY = (h * 0.5 - offsetY) / scale;

    const clipWorld =
      Boolean(frame.clipToWorldBounds) && frame.worldWidth > 0 && frame.worldHeight > 0;

    if (!clipWorld && frame.backdrop?.kind === 'grid') {
      this.spaceBackdrop.draw(ctx, w, h, camX, camY, frame.now);
    }

    // 2. Advance zero-GC pooled combat VFX, RCS puffs, shield arcs & camera shake
    this.vfxEngine.update(frame.units, frame.now, camX, camY, frame.worldWidth, frame.worldHeight);
    const shake = this.vfxEngine.getCameraShake();

    ctx.save();
    ctx.translate(offsetX + shake.x, offsetY + shake.y);
    ctx.scale(scale, scale);

    if (clipWorld) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, frame.worldWidth, frame.worldHeight);
      ctx.clip();

      if (frame.backdrop?.kind === 'grid') {
        // Draw deep-space starfield/nebula inside the clipped arena bounds only
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.spaceBackdrop.draw(ctx, w, h, camX, camY, frame.now);
        ctx.restore();
      }
    }

    // 3. Backdrop (cached offscreen arena or culled sector grid)
    if (frame.backdrop) {
      this.arenaBackdropCache = drawBackdrop(
        ctx,
        frame.backdrop,
        frame.worldWidth,
        frame.worldHeight,
        bounds,
        this.arenaBackdropCache
      );
    }

    // 4. Optional deployment beacons (Space Pirates 4 corners)
    if (frame.beacons && frame.beacons.length > 0) {
      drawBeacons(ctx, frame.beacons);
    }

    // Enable high-quality filtering strictly for crisp EnvObjects & mipmapped ship hulls
    ctx.imageSmoothingQuality = 'high';

    // 5. Soft EnvObjects (Nebulas, Gas Giants, Singularity Rifts)
    drawCachedEnvPass(ctx, this.envObjects, this.envCache, true, bounds);

    // 6. Cryo Flak Clouds
    if (frame.cryoClouds && frame.cryoClouds.length > 0) {
      drawCryoClouds(ctx, frame.cryoClouds, frame.now, bounds);
    }

    // 7. Dynamic EnvObject effects (Moon orbits, Rift ripples, Comet trajectories/tails)
    drawEnvDynamicEffects(
      ctx,
      this.envObjects,
      this.envParentById,
      frame.now,
      frame.worldWidth,
      frame.worldHeight
    );

    // 8. Solid EnvObjects (Planets, Asteroid Clusters/Belts, Moons, Comets)
    drawCachedEnvPass(ctx, this.envObjects, this.envCache, false, bounds);

    // 9. Optional legacy asteroids fallback & 3D vector cargo boxes
    if (frame.legacyRocks && frame.legacyRocks.length > 0) {
      drawLegacyRocks(ctx, frame.legacyRocks, bounds);
    }
    if (frame.cargoBoxes && frame.cargoBoxes.length > 0) {
      for (let i = 0; i < frame.cargoBoxes.length; i++) {
        const box = frame.cargoBoxes[i];
        const pad = box.size * 1.5;
        if (
          box.x + pad < bounds.minX ||
          box.x - pad > bounds.maxX ||
          box.y + pad < bounds.minY ||
          box.y - pad > bounds.maxY
        ) {
          continue;
        }
        drawCargoBox3D(ctx, box.x, box.y, box.size, box.color, frame.now, box.id);
      }
    }

    // 9b. Discovered Resource Nodes, Wreckage Fields, Vortex Mines & Wormholes
    if (frame.resourceNodes && frame.resourceNodes.length > 0) {
      drawResourceNodes(ctx, frame.resourceNodes, bounds, scale);
    }
    if (frame.wrecks && frame.wrecks.length > 0) {
      drawWrecks(ctx, frame.wrecks, frame.now, bounds, scale);
    }
    if (frame.vortexMines && frame.vortexMines.length > 0) {
      drawVortexMines(ctx, frame.vortexMines, frame.now, bounds, scale);
    }
    if (frame.wormholes && frame.wormholes.length > 0) {
      drawWormholes(ctx, frame.wormholes, frame.now, bounds, scale);
    }

    // 10. Units (back overlays -> additive plumes -> mipmapped PNG sprites -> front overlays & labels)
    drawUnits(ctx, frame.units, frame.now, bounds, scale, pixelScale);

    // Switch back to fast 'low' smoothing for soft additive projectile glows & particles (~3x faster in Cairo/Skia)
    ctx.imageSmoothingQuality = 'low';

    // 11. Additive glowing beams & projectiles
    if (frame.beams && frame.beams.length > 0) {
      drawBeams(ctx, frame.beams, bounds);
    }
    if (frame.projectiles.length > 0) {
      drawProjectiles(ctx, frame.projectiles, bounds);
    }

    // 11b. Additive combat VFX (explosions, shockwaves, shield sparks, engine motes)
    this.vfxEngine.render(ctx, bounds);

    // 11c. Fog-of-War Radar-Pinged Enemy Blips
    if (frame.radarBlips && frame.radarBlips.length > 0) {
      drawRadarBlips(ctx, frame.radarBlips, frame.now, bounds, scale);
    }

    // 12. Sandbox Click-to-Spawn ghost sprite
    if (frame.ghostSprite) {
      ctx.imageSmoothingQuality = 'high';
      drawGhostSprite(ctx, frame.ghostSprite, pixelScale);
    }

    // 13. Floating payout/event texts
    if (frame.floatingTexts && frame.floatingTexts.length > 0) {
      drawFloatingTexts(ctx, frame.floatingTexts);
    }

    if (clipWorld) {
      ctx.restore();
      if (
        frame.backdrop?.kind === 'grid' &&
        frame.backdrop.borderColor &&
        (frame.backdrop.borderWidth ?? 4) > 0
      ) {
        ctx.save();
        ctx.strokeStyle = frame.backdrop.borderColor;
        ctx.lineWidth = Math.max(1.5, 2.25 / Math.max(0.15, scale));
        ctx.strokeRect(0, 0, frame.worldWidth, frame.worldHeight);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  public destroy(): void {
    this.envObjects = [];
    this.lastEnvColorMap = null;
    this.envCache.clear();
    this.envActiveIds.clear();
    this.envParentById.clear();
    this.arenaBackdropCache = null;
    this.spaceBackdrop.destroy();
    this.vfxEngine.reset();
    this.ctx = null;
    this.canvas = null;
  }
}
