// src/renderer/canvas2dRenderer.ts
// High-performance HTML5 2D Canvas implementation of ViewportRenderer.
// Uses offscreen-cached Environment Objects (with automatic invalidation when async resource
// color maps arrive), frustum culling, offscreen arena backdrops, and crisp ctx.drawImage PNG sprites.
import { resolveEffectiveDpr } from '../config/settingsStore';
import { recordRendererDiagnostics } from '../services/diagnosticsCollector';
import { drawCargoBox3D } from './cargoBoxVector';
import {
  DEFAULT_RESOURCE_COLORS,
  ENV_COMPONENT_KIND,
  ENV_OBJECT_TYPE,
  RenderableEnvObject,
  drawRockPolygon,
  hexToRgba,
  isSoftEnvLayer,
  mixHexRgb,
} from '../utils/envRenderer';
import {
  getUnitHitboxRadius,
  getUnitHullOutlineSprite,
  getUnitRotationOffset,
  getUnitSpriteMip,
  preloadUnitSprites,
} from './spriteRegistry';
import { SpaceBackdropRenderer } from './spaceBackdrop';
import { drawCommandBasePreset } from './commandBasePresets';
import { VfxEngine } from './vfxEngine';
import { GlowColor, getGlowSprite, getPlumeSprite, resolveGlowColor } from './vfxSprites';
import {
  ViewportCameraState,
  WorldBounds,
  computeCameraTransform,
  computeVisibleWorldBounds,
} from './viewportCamera';
import type {
  RenderBackdrop,
  RenderBeacon,
  RenderBeam,
  RenderCryoCloud,
  RenderFloatingText,
  RenderGhostSprite,
  RenderLegacyRock,
  RenderProjectile,
  RenderRadarBlip,
  RenderResourceNode,
  RenderUnit,
  RenderVortexMine,
  RenderWormhole,
  RenderWreckField,
  ViewportFrameState,
  ViewportRenderer,
  ViewportRendererInitOptions,
} from './viewportRenderer';

const MAX_ENV_CACHE_CANVAS_DIM = 1536;

export interface CachedEnvSprite {
  canvas: HTMLCanvasElement;
  halfWorldSize: number;
  blueprintId: number;
  componentCount: number;
  boundingRadius: number;
  colorSig: string;
  bakeDpr: number;
  soft: boolean;
}

interface CachedArenaBackdrop {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  fillColor: string;
}

export function serializeColorMap(map: Record<number, string>): string {
  const keys = Object.keys(map).sort();
  let out = '';
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    out += `${k}:${map[Number(k)]}|`;
  }
  return out;
}

export function serializeEnvObjectColorSig(
  obj: RenderableEnvObject,
  baseColorSig: string
): string {
  let out = baseColorSig;
  for (let i = 0; i < obj.components.length; i++) {
    const c = obj.components[i];
    out += `#${c.kind}:${c.colorHex || ''}`;
  }
  return out;
}

function computeEnvLocalExtent(obj: RenderableEnvObject): number {
  let maxExtent = Math.max(40, obj.boundingRadius || 40);
  for (let i = 0; i < obj.components.length; i++) {
    const c = obj.components[i];
    const d = Math.hypot(c.pos.x - obj.pos.x, c.pos.y - obj.pos.y) + c.radius;
    if (d > maxExtent) maxExtent = d;
  }
  // Margin for glow/stroke bleed on baked offscreen canvas
  return Math.ceil(maxExtent + 36);
}

/**
 * Bakes one EnvObject's static geometry ONCE in local unrotated object space onto an
 * offscreen canvas (all gradients, rock polygons, and node glows baked once — zero 60Hz shadowBlur).
 */
export function bakeEnvObjectOffscreen(
  obj: RenderableEnvObject,
  colorByResourceEnum: Record<number, string>,
  colorSig: string,
  soft: boolean,
  bakeDpr: number
): CachedEnvSprite {
  const halfWorldSize = computeEnvLocalExtent(obj);
  const fullWorldSize = halfWorldSize * 2;
  const pixelDim = Math.min(
    MAX_ENV_CACHE_CANVAS_DIM,
    Math.max(64, Math.ceil(fullWorldSize * bakeDpr))
  );
  const drawScale = pixelDim / fullWorldSize;

  const offscreen = document.createElement('canvas');
  offscreen.width = pixelDim;
  offscreen.height = pixelDim;
  const ctx = offscreen.getContext('2d');

  if (ctx) {
    ctx.save();
    ctx.translate(pixelDim / 2, pixelDim / 2);
    ctx.scale(drawScale, drawScale);

    const cosNeg = Math.cos(-obj.angle);
    const sinNeg = Math.sin(-obj.angle);
    const sorted = [...obj.components].sort((a, b) => b.radius - a.radius);

    for (let i = 0; i < sorted.length; i++) {
      const c = sorted[i];
      const wx = c.pos.x - obj.pos.x;
      const wy = c.pos.y - obj.pos.y;
      const lx = wx * cosNeg - wy * sinNeg;
      const ly = wx * sinNeg + wy * cosNeg;
      const resColor = colorByResourceEnum[c.resourceType] || c.colorHex || '#94a3b8';

      ctx.save();
      switch (c.kind) {
        case ENV_COMPONENT_KIND.NebulaBlob: {
          const base = c.colorHex || '#7c3aed';
          const ng = ctx.createRadialGradient(lx, ly, c.radius * 0.12, lx, ly, c.radius);
          ng.addColorStop(0, hexToRgba(base, 0.4, '#7c3aed'));
          ng.addColorStop(0.65, hexToRgba(base, 0.17, '#7c3aed'));
          ng.addColorStop(1, hexToRgba(base, 0, '#7c3aed'));
          ctx.fillStyle = ng;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          if (c.isNode) {
            ctx.shadowColor = resColor;
            ctx.shadowBlur = 16;
            ctx.fillStyle = resColor;
            ctx.beginPath();
            ctx.arc(lx, ly, Math.max(9, c.radius * 0.18), 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }

        case ENV_COMPONENT_KIND.GasOuter:
        case ENV_COMPONENT_KIND.GasDeep:
        case ENV_COMPONENT_KIND.GasCore: {
          const fallback =
            c.kind === ENV_COMPONENT_KIND.GasCore
              ? '#581c87'
              : c.kind === ENV_COMPONENT_KIND.GasDeep
              ? '#7e22ce'
              : '#c084fc';
          const col = c.colorHex || fallback;
          const g = ctx.createRadialGradient(lx, ly, c.innerRadius * 0.6, lx, ly, c.radius);
          if (c.kind === ENV_COMPONENT_KIND.GasCore) {
            g.addColorStop(0, mixHexRgb(col, fallback, [15, 23, 42], 0.45));
            g.addColorStop(1, hexToRgba(col, 0.87, fallback));
          } else if (c.kind === ENV_COMPONENT_KIND.GasDeep) {
            g.addColorStop(0, hexToRgba(col, 0.4, fallback));
            g.addColorStop(1, hexToRgba(col, 0.13, fallback));
          } else {
            g.addColorStop(0, hexToRgba(col, 0.17, fallback));
            g.addColorStop(1, hexToRgba(col, 0.03, fallback));
          }
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle =
            c.kind === ENV_COMPONENT_KIND.GasCore
              ? mixHexRgb(col, fallback, [255, 255, 255], 0.3)
              : hexToRgba(col, 0.6, fallback);
          ctx.lineWidth = c.kind === ENV_COMPONENT_KIND.GasCore ? 3 : 1.8;
          ctx.stroke();
          break;
        }

        case ENV_COMPONENT_KIND.RiftField: {
          const base = c.colorHex || '#38bdf8';
          const rg = ctx.createRadialGradient(lx, ly, c.innerRadius, lx, ly, c.radius);
          rg.addColorStop(0, hexToRgba(base, 0.34, '#38bdf8'));
          rg.addColorStop(0.6, hexToRgba(base, 0.16, '#38bdf8'));
          rg.addColorStop(1, hexToRgba(base, 0, '#38bdf8'));
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = hexToRgba(base, 0.35, '#7dd3fc');
          ctx.lineWidth = 1.8;
          ctx.stroke();
          break;
        }

        case ENV_COMPONENT_KIND.RiftCore: {
          const base = c.colorHex || '#38bdf8';
          ctx.shadowColor = base;
          ctx.shadowBlur = 22;
          ctx.fillStyle = mixHexRgb(base, '#38bdf8', [2, 6, 23], 0.88);
          ctx.strokeStyle = base;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (c.isNode) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = resColor;
            ctx.beginPath();
            ctx.arc(lx, ly, c.radius * 0.42, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }

        case ENV_COMPONENT_KIND.CometCore: {
          const base = c.colorHex || '#e0f2fe';
          ctx.shadowColor = base;
          ctx.shadowBlur = 24;
          ctx.fillStyle = mixHexRgb(base, '#e0f2fe', [255, 255, 255], 0.35);
          ctx.strokeStyle = base;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          break;
        }

        case ENV_COMPONENT_KIND.SolidCore: {
          const base = c.colorHex || '#475569';
          const pg = ctx.createRadialGradient(
            lx - c.radius * 0.3,
            ly - c.radius * 0.3,
            c.radius * 0.1,
            lx,
            ly,
            c.radius
          );
          pg.addColorStop(0, base);
          pg.addColorStop(1, mixHexRgb(base, '#475569', [15, 23, 42], 0.72));
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = mixHexRgb(base, '#475569', [226, 232, 240], 0.35);
          ctx.lineWidth = 2.6;
          ctx.stroke();
          break;
        }

        case ENV_COMPONENT_KIND.CaveMouth:
        case ENV_COMPONENT_KIND.CraterNode: {
          const base = c.colorHex || '#94a3b8';
          ctx.fillStyle = c.colorHex ? mixHexRgb(base, '#090d16', [9, 13, 22], 0.72) : '#090d16';
          ctx.strokeStyle = c.isNode ? resColor : base;
          ctx.lineWidth = c.isNode ? 2.8 : 2;
          if (c.isNode) {
            ctx.shadowColor = resColor;
            ctx.shadowBlur = 16;
          }
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (c.isNode) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = resColor;
            ctx.globalAlpha = 0.88;
            ctx.beginPath();
            ctx.arc(lx, ly, Math.max(5, c.radius * 0.42), 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }

        default: {
          const rockFallback =
            obj.objectType === ENV_OBJECT_TYPE.AsteroidBelt ? '#64748b' : '#475569';
          if (c.isNode) {
            ctx.shadowColor = resColor;
            ctx.shadowBlur = 18;
          }
          drawRockPolygon(ctx, lx, ly, c.radius, c.id);
          ctx.fillStyle = c.colorHex
            ? mixHexRgb(c.colorHex, rockFallback, [15, 23, 42], 0.48)
            : c.isNode || obj.objectType === ENV_OBJECT_TYPE.AsteroidBelt
            ? '#1e293b'
            : '#2d3748';
          ctx.fill();
          ctx.lineWidth = c.isNode ? 2.8 : 2;
          ctx.strokeStyle = c.isNode ? resColor : c.colorHex || rockFallback;
          ctx.stroke();

          if (c.isNode) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = resColor;
            ctx.globalAlpha = 0.9;
            ctx.beginPath();
            ctx.arc(lx, ly, Math.max(7, c.radius * 0.36), 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }

  return {
    canvas: offscreen,
    halfWorldSize,
    blueprintId: obj.blueprintId,
    componentCount: obj.components.length,
    boundingRadius: obj.boundingRadius,
    colorSig,
    bakeDpr,
    soft,
  };
}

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
      this.drawBackdrop(ctx, frame.backdrop, frame.worldWidth, frame.worldHeight, bounds);
    }

    // 4. Optional deployment beacons (Space Pirates 4 corners)
    if (frame.beacons && frame.beacons.length > 0) {
      this.drawBeacons(ctx, frame.beacons);
    }

    // Enable high-quality filtering strictly for crisp EnvObjects & mipmapped ship hulls
    ctx.imageSmoothingQuality = 'high';

    // 5. Soft EnvObjects (Nebulas, Gas Giants, Singularity Rifts)
    this.drawCachedEnvPass(ctx, true, bounds);

    // 6. Cryo Flak Clouds
    if (frame.cryoClouds && frame.cryoClouds.length > 0) {
      this.drawCryoClouds(ctx, frame.cryoClouds, frame.now, bounds);
    }

    // 7. Dynamic EnvObject effects (Moon orbits, Rift ripples, Comet trajectories/tails)
    this.drawEnvDynamicEffects(ctx, frame.now, frame.worldWidth, frame.worldHeight);

    // 8. Solid EnvObjects (Planets, Asteroid Clusters/Belts, Moons, Comets)
    this.drawCachedEnvPass(ctx, false, bounds);

    // 9. Optional legacy asteroids fallback & 3D vector cargo boxes
    if (frame.legacyRocks && frame.legacyRocks.length > 0) {
      this.drawLegacyRocks(ctx, frame.legacyRocks, bounds);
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
      this.drawResourceNodes(ctx, frame.resourceNodes, bounds, scale);
    }
    if (frame.wrecks && frame.wrecks.length > 0) {
      this.drawWrecks(ctx, frame.wrecks, frame.now, bounds, scale);
    }
    if (frame.vortexMines && frame.vortexMines.length > 0) {
      this.drawVortexMines(ctx, frame.vortexMines, frame.now, bounds, scale);
    }
    if (frame.wormholes && frame.wormholes.length > 0) {
      this.drawWormholes(ctx, frame.wormholes, frame.now, bounds, scale);
    }

    // 10. Units (back overlays -> additive plumes -> mipmapped PNG sprites -> front overlays & labels)
    this.drawUnits(ctx, frame.units, frame.now, bounds, scale, pixelScale);

    // Switch back to fast 'low' smoothing for soft additive projectile glows & particles (~3x faster in Cairo/Skia)
    ctx.imageSmoothingQuality = 'low';

    // 11. Additive glowing beams & projectiles
    if (frame.beams && frame.beams.length > 0) {
      this.drawBeams(ctx, frame.beams, bounds);
    }
    if (frame.projectiles.length > 0) {
      this.drawProjectiles(ctx, frame.projectiles, bounds);
    }

    // 11b. Additive combat VFX (explosions, shockwaves, shield sparks, engine motes)
    this.vfxEngine.render(ctx, bounds);

    // 11c. Fog-of-War Radar-Pinged Enemy Blips
    if (frame.radarBlips && frame.radarBlips.length > 0) {
      this.drawRadarBlips(ctx, frame.radarBlips, frame.now, bounds, scale);
    }

    // 12. Sandbox Click-to-Spawn ghost sprite
    if (frame.ghostSprite) {
      ctx.imageSmoothingQuality = 'high';
      this.drawGhostSprite(ctx, frame.ghostSprite, pixelScale);
    }

    // 13. Floating payout/event texts
    if (frame.floatingTexts && frame.floatingTexts.length > 0) {
      this.drawFloatingTexts(ctx, frame.floatingTexts);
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

  // --- INTERNAL DRAW HELPERS ---

  private drawBackdrop(
    ctx: CanvasRenderingContext2D,
    backdrop: RenderBackdrop,
    worldW: number,
    worldH: number,
    bounds: WorldBounds
  ): void {
    if (backdrop.kind === 'grid') {
      const spacing = Math.max(50, backdrop.spacing);
      const minX = backdrop.infiniteGrid ? bounds.minX : Math.max(0, bounds.minX);
      const maxX = backdrop.infiniteGrid ? bounds.maxX : Math.min(worldW, bounds.maxX);
      const minY = backdrop.infiniteGrid ? bounds.minY : Math.max(0, bounds.minY);
      const maxY = backdrop.infiniteGrid ? bounds.maxY : Math.min(worldH, bounds.maxY);
      const startX = Math.floor(minX / spacing) * spacing;
      const endX = Math.ceil(maxX / spacing) * spacing;
      const startY = Math.floor(minY / spacing) * spacing;
      const endY = Math.ceil(maxY / spacing) * spacing;

      ctx.strokeStyle = backdrop.lineColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = startX; gx <= endX; gx += spacing) {
        ctx.moveTo(gx, minY);
        ctx.lineTo(gx, maxY);
      }
      for (let gy = startY; gy <= endY; gy += spacing) {
        ctx.moveTo(minX, gy);
        ctx.lineTo(maxX, gy);
      }
      ctx.stroke();

      if (backdrop.borderColor && (backdrop.borderWidth ?? 4) > 0) {
        ctx.strokeStyle = backdrop.borderColor;
        ctx.lineWidth = backdrop.borderWidth ?? 4;
        ctx.strokeRect(0, 0, worldW, worldH);
      }
      return;
    }

    // Cached offscreen arena backdrop (Space Pirates)
    const w = Math.max(1, Math.round(worldW));
    const h = Math.max(1, Math.round(worldH));
    if (
      !this.arenaBackdropCache ||
      this.arenaBackdropCache.width !== w ||
      this.arenaBackdropCache.height !== h ||
      this.arenaBackdropCache.fillColor !== backdrop.fillColor
    ) {
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const bctx = off.getContext('2d');
      if (bctx) {
        bctx.fillStyle = backdrop.fillColor;
        bctx.fillRect(0, 0, w, h);

        if (backdrop.glowColor) {
          const grad = bctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.44);
          grad.addColorStop(0, backdrop.glowColor);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          bctx.fillStyle = grad;
          bctx.fillRect(0, 0, w, h);
        }

        const step = Math.max(50, backdrop.gridSpacing);
        bctx.strokeStyle = backdrop.gridColor;
        bctx.lineWidth = 1.5;
        bctx.beginPath();
        for (let gx = step; gx < w; gx += step) {
          bctx.moveTo(gx, 0);
          bctx.lineTo(gx, h);
        }
        for (let gy = step; gy < h; gy += step) {
          bctx.moveTo(0, gy);
          bctx.lineTo(w, gy);
        }
        bctx.stroke();

        if (backdrop.stars) {
          for (let i = 0; i < backdrop.stars.length; i++) {
            const s = backdrop.stars[i];
            bctx.fillStyle = `rgba(226, 232, 240, ${s.alpha})`;
            bctx.beginPath();
            bctx.arc(s.x * w, s.y * h, s.r * 1.5, 0, Math.PI * 2);
            bctx.fill();
          }
        }

        bctx.strokeStyle = backdrop.borderColor;
        bctx.lineWidth = 3;
        bctx.strokeRect(1.5, 1.5, w - 3, h - 3);
      }

      this.arenaBackdropCache = {
        canvas: off,
        width: w,
        height: h,
        fillColor: backdrop.fillColor,
      };
    }

    ctx.drawImage(this.arenaBackdropCache.canvas, 0, 0);
  }

  private drawBeacons(ctx: CanvasRenderingContext2D, beacons: readonly RenderBeacon[]): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 18px monospace';

    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      if (b.occupied) {
        ctx.save();
        ctx.globalAlpha = 0.1;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = b.occupied ? 0.9 : 0.35;
      ctx.strokeStyle = b.occupied ? b.color : '#64748b';
      ctx.lineWidth = b.occupied ? 3 : 1.5;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = b.occupied ? b.color : '#64748b';
      ctx.fillText(b.label, b.x, b.y + b.radius + 24);
    }

    ctx.restore();
  }

  private drawCachedEnvPass(
    ctx: CanvasRenderingContext2D,
    softPass: boolean,
    bounds: WorldBounds
  ): void {
    const objs = this.envObjects;
    for (let i = 0; i < objs.length; i++) {
      const obj = objs[i];
      const cached = this.envCache.get(obj.id);
      if (!cached || cached.soft !== softPass) continue;

      const r = cached.halfWorldSize;
      if (
        obj.pos.x + r < bounds.minX ||
        obj.pos.x - r > bounds.maxX ||
        obj.pos.y + r < bounds.minY ||
        obj.pos.y - r > bounds.maxY
      ) {
        continue;
      }

      ctx.save();
      ctx.translate(obj.pos.x, obj.pos.y);
      if (obj.angle !== 0) ctx.rotate(obj.angle);
      ctx.drawImage(cached.canvas, -r, -r, r * 2, r * 2);
      ctx.restore();
    }
  }

  private drawEnvDynamicEffects(
    ctx: CanvasRenderingContext2D,
    now: number,
    worldW: number,
    worldH: number
  ): void {
    const objs = this.envObjects;
    for (let i = 0; i < objs.length; i++) {
      const obj = objs[i];

      // Orbiting moon dashed trajectory ring
      if (obj.parentObjectId > 0 && obj.orbitRadius > 0) {
        const parent = this.envParentById.get(obj.parentObjectId);
        if (parent) {
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.24)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([10, 8]);
          ctx.beginPath();
          ctx.arc(parent.pos.x, parent.pos.y, obj.orbitRadius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Singularity Rift animated ripple rings
      if (obj.objectType === ENV_OBJECT_TYPE.SingularityRift) {
        for (let j = 0; j < obj.components.length; j++) {
          const c = obj.components[j];
          if (c.kind !== ENV_COMPONENT_KIND.RiftField) continue;
          for (let rIdx = 0; rIdx < 2; rIdx++) {
            const frac = (now * 0.0005 + rIdx * 0.5) % 1;
            const ringR = c.innerRadius + (c.radius - c.innerRadius) * frac;
            ctx.strokeStyle = hexToRgba(c.colorHex, 0.45 * (1 - frac), '#7dd3fc');
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(c.pos.x, c.pos.y, ringR, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // Comet full-arena warning trajectory + ice tail
      if (obj.objectType === ENV_OBJECT_TYPE.Comet) {
        const spd = Math.hypot(obj.vel.x, obj.vel.y);
        if (spd > 0.2) {
          const nx = obj.vel.x / spd;
          const ny = obj.vel.y / spd;
          const maxSpan = Math.hypot(worldW, worldH);

          ctx.save();
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
          ctx.lineWidth = 3;
          ctx.setLineDash([18, 14]);
          ctx.beginPath();
          ctx.moveTo(obj.pos.x, obj.pos.y);
          ctx.lineTo(obj.pos.x + nx * maxSpan, obj.pos.y + ny * maxSpan);
          ctx.stroke();
          ctx.setLineDash([]);

          const tailGrad = ctx.createLinearGradient(
            obj.pos.x,
            obj.pos.y,
            obj.pos.x - nx * 190,
            obj.pos.y - ny * 190
          );
          tailGrad.addColorStop(0, 'rgba(186, 230, 253, 0.85)');
          tailGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.35)');
          tailGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.strokeStyle = tailGrad;
          ctx.lineWidth = 22;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(obj.pos.x, obj.pos.y);
          ctx.lineTo(obj.pos.x - nx * 190, obj.pos.y - ny * 190);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  private drawLegacyRocks(
    ctx: CanvasRenderingContext2D,
    rocks: readonly RenderLegacyRock[],
    bounds: WorldBounds
  ): void {
    for (let i = 0; i < rocks.length; i++) {
      const rock = rocks[i];
      if (
        rock.x + rock.radius < bounds.minX ||
        rock.x - rock.radius > bounds.maxX ||
        rock.y + rock.radius < bounds.minY ||
        rock.y - rock.radius > bounds.maxY
      ) {
        continue;
      }
      drawRockPolygon(ctx, rock.x, rock.y, rock.radius, rock.id);
      ctx.fillStyle = rock.isNode ? '#1e293b' : '#2d3748';
      ctx.fill();
      ctx.strokeStyle = rock.isNode ? rock.color : '#475569';
      ctx.lineWidth = rock.isNode ? 2.8 : 2;
      ctx.stroke();
    }
  }

  private drawCryoClouds(
    ctx: CanvasRenderingContext2D,
    clouds: readonly RenderCryoCloud[],
    now: number,
    bounds: WorldBounds
  ): void {
    for (let i = 0; i < clouds.length; i++) {
      const cl = clouds[i];
      const pulse = 0.94 + 0.06 * Math.sin(now * 0.008 + cl.id);
      const rad = cl.radius * pulse;
      if (
        cl.x + rad < bounds.minX ||
        cl.x - rad > bounds.maxX ||
        cl.y + rad < bounds.minY ||
        cl.y - rad > bounds.maxY
      ) {
        continue;
      }

      ctx.save();
      const tint = cl.color || '#38bdf8';
      ctx.fillStyle = tint;
      ctx.globalAlpha = 0.16 * cl.ratio;
      ctx.beginPath();
      ctx.arc(cl.x, cl.y, rad, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.2 * cl.ratio;
      ctx.beginPath();
      ctx.arc(cl.x, cl.y, rad * 0.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = cl.accentColor || tint;
      ctx.globalAlpha = 0.58 * cl.ratio;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(cl.x, cl.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawUnits(
    ctx: CanvasRenderingContext2D,
    units: readonly RenderUnit[],
    now: number,
    bounds: WorldBounds,
    cameraScale: number,
    pixelScale: number
  ): void {
    const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const pad = Math.max(u.size, 120);
      // Skip off-screen units unless they have large range circles enabled
      if (
        !u.ranges &&
        (u.x + pad < bounds.minX ||
          u.x - pad > bounds.maxX ||
          u.y + pad < bounds.minY ||
          u.y - pad > bounds.maxY)
      ) {
        continue;
      }

      const half = u.size / 2;

      // 1. Optional debug range circles (behind everything)
      if (u.ranges && u.ranges.length > 0) {
        ctx.lineWidth = Math.max(0.75, 1 * zoomStrokeMult);
        for (let r = 0; r < u.ranges.length; r++) {
          const rc = u.ranges[r];
          ctx.save();
          ctx.globalAlpha = rc.alpha;
          ctx.strokeStyle = rc.color;
          ctx.beginPath();
          ctx.arc(u.x, u.y, rc.radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 2. Selection / Faction shield ring (full 360° or per-quadrant shield arcs)
      if (u.ring) {
        ctx.save();
        if (u.ring.fillColor && (u.ring.fillAlpha ?? 0) > 0) {
          ctx.globalAlpha = u.ring.fillAlpha!;
          ctx.fillStyle = u.ring.fillColor;
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.ring.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = u.ring.strokeAlpha ?? 0.85;
        ctx.strokeStyle = u.ring.strokeColor;
        ctx.lineWidth = (u.ring.lineWidth ?? 2) * zoomStrokeMult;
        if (u.ring.dashed) ctx.setLineDash([6 * zoomStrokeMult, 5 * zoomStrokeMult]);
        const q = u.ring.quadrants;
        if (!q || (q.front && q.starboard && q.rear && q.port)) {
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.ring.radius, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const q45 = Math.PI / 4;
          const q135 = (3 * Math.PI) / 4;
          const q225 = (5 * Math.PI) / 4;
          if (q.front) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle - q45, u.angle + q45);
            ctx.stroke();
          }
          if (q.starboard) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle + q45, u.angle + q135);
            ctx.stroke();
          }
          if (q.rear) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle + q135, u.angle + q225);
            ctx.stroke();
          }
          if (q.port) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle - q135, u.angle - q45);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 3. Stealth dashed ring
      if (u.stealthRingRadius) {
        ctx.save();
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
        ctx.lineWidth = 1.8 * zoomStrokeMult;
        ctx.setLineDash([6 * zoomStrokeMult, 6 * zoomStrokeMult]);
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.stealthRingRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 4. Optional hitbox (matches backend envphysics.ShipHitboxRadius 1:1)
      if (u.hitbox) {
        const hitR = getUnitHitboxRadius(u.unitType);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.lineWidth = 1.25 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(u.x, u.y, hitR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 5. Harvester cargo ring
      if (u.harvester) {
        const ringR = u.harvester.ringRadius;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(u.x, u.y, ringR, 0, Math.PI * 2);
        ctx.stroke();

        if (u.harvester.cargoRatio > 0.01) {
          const startA = -Math.PI / 2;
          const endA = startA + Math.PI * 2 * u.harvester.cargoRatio;
          ctx.strokeStyle = u.harvester.cargoColor;
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.arc(u.x, u.y, ringR, startA, endA);
          ctx.stroke();
        }
      }

      // 6. Universal additive velocity-reactive engine plumes (behind sprite)
      const rawSpd = Math.hypot(u.vx ?? 0, u.vy ?? 0);
      const spd = rawSpd * (u.thrustScale ?? 1);
      if (u.thrustFlames || spd > 0.65) {
        const cos = Math.cos(u.angle);
        const sin = Math.sin(u.angle);
        const fwdDot = rawSpd > 0.01 ? ((u.vx ?? 0) * cos + (u.vy ?? 0) * sin) / rawSpd : 1;
        const speedNorm = Math.min(1.0, spd / 9.0);
        const thrustIntensity = u.thrustFlames
          ? Math.max(0.75, speedNorm)
          : speedNorm * (fwdDot > -0.25 ? 0.85 : 0.45);

        if (thrustIntensity > 0.08) {
          const flicker = 0.88 + 0.18 * Math.sin(now * 0.045 + i * 2.3);
          const plumeColor: GlowColor = u.plumeColor ?? (u.faction === 'enemy' ? 'rose' : 'cyan');
          const plumeImg = getPlumeSprite(plumeColor);
          const plumeLen = u.size * (0.42 + 0.58 * thrustIntensity) * flicker;
          const plumeThick = u.size * (0.24 + 0.14 * thrustIntensity);
          const aftOffset = u.size * 0.34;
          const isTwin = u.size >= 64 || u.thrustFlames;

          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.min(0.95, (u.alpha ?? 1) * (0.55 + 0.45 * thrustIntensity));
          ctx.translate(u.x, u.y);
          ctx.rotate(u.angle);

          if (isTwin) {
            const side = u.size * 0.135;
            ctx.drawImage(plumeImg, -aftOffset - plumeLen, -side - plumeThick * 0.5, plumeLen, plumeThick);
            ctx.drawImage(plumeImg, -aftOffset - plumeLen, side - plumeThick * 0.5, plumeLen, plumeThick);
          } else {
            ctx.drawImage(plumeImg, -aftOffset - plumeLen, -plumeThick * 0.5, plumeLen, plumeThick);
          }
          ctx.restore();
        }
      }

      // 7. Procedural Command Base Preset OR Mipmapped Unit PNG Sprite
      if (u.baseVisualPreset) {
        drawCommandBasePreset(
          ctx,
          u.baseVisualPreset,
          u.x,
          u.y,
          u.size * 0.48,
          u.fallbackColor,
          now,
          u.shieldRatio ?? 1,
          u.angle
        );
        if (u.hullOutlineColor) {
          ctx.save();
          ctx.globalAlpha = (u.alpha ?? 1) * 0.92;
          ctx.strokeStyle = u.hullOutlineColor;
          ctx.lineWidth = 2.6 * zoomStrokeMult;
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.size * 0.48, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        const img = getUnitSpriteMip(u.unitType, u.size * pixelScale);
        ctx.save();
        ctx.translate(u.x, u.y);
        ctx.globalAlpha = u.alpha ?? 1;
        if (img) {
          ctx.rotate(u.angle + getUnitRotationOffset(u.unitType));
          ctx.drawImage(img, -half, -half, u.size, u.size);
          if (u.hullOutlineColor) {
            const outline = getUnitHullOutlineSprite(u.unitType, u.hullOutlineColor);
            if (outline) {
              ctx.drawImage(outline, -half, -half, u.size, u.size);
            }
          }
        } else {
          ctx.rotate(u.angle);
          const r = Math.max(12, half * 0.65);
          ctx.fillStyle = u.fallbackColor;
          ctx.beginPath();
          ctx.moveTo(r, 0);
          ctx.lineTo(-r * 0.7, r * 0.6);
          ctx.lineTo(-r * 0.7, -r * 0.6);
          ctx.closePath();
          ctx.fill();
          if (u.hullOutlineColor) {
            ctx.strokeStyle = u.hullOutlineColor;
            ctx.lineWidth = 2 * zoomStrokeMult;
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 8. Front combat & harvester overlays
      if (u.flagshipMuzzleFlash) {
        const cos = Math.cos(u.angle);
        const sin = Math.sin(u.angle);
        const glow = getGlowSprite('amber');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(254, 243, 199, 0.95)';
        ctx.lineWidth = 3;
        for (const side of [-11, 11]) {
          const fx = u.x + cos * 38 - sin * side;
          const fy = u.y + sin * 38 + cos * side;
          const ex = u.x + cos * 60 - sin * side;
          const ey = u.y + sin * 60 + cos * side;
          ctx.drawImage(glow, fx - 14, fy - 14, 28, 28);
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
        ctx.restore();
      } else if (u.muzzleFlashDot || u.isFiring) {
        const halfR = u.size * 0.46;
        const mx = u.x + Math.cos(u.angle) * halfR;
        const my = u.y + Math.sin(u.angle) * halfR;
        const glowColor: GlowColor = u.faction === 'enemy' ? 'rose' : 'cyan';
        const glowSize = Math.max(16, u.size * 0.36);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(getGlowSprite(glowColor), mx - glowSize * 0.5, my - glowSize * 0.5, glowSize, glowSize);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(2.5, u.size * 0.055), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (u.harvester?.isHarvesting) {
        const halfR = u.size * 0.48;
        ctx.save();
        ctx.globalAlpha = 0.65 + 0.25 * Math.sin(now * 0.02);
        ctx.strokeStyle = u.harvester.beamColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(u.x + Math.cos(u.angle) * halfR, u.y + Math.sin(u.angle) * halfR);
        ctx.lineTo(
          u.x + Math.cos(u.angle) * (halfR + u.harvester.beamLength),
          u.y + Math.sin(u.angle) * (halfR + u.harvester.beamLength)
        );
        ctx.stroke();
        ctx.restore();
      }

      if (u.shieldArcs) {
        this.drawShieldArcs(ctx, u.x, u.y, u.angle, u.shieldArcs);
      }

      if (u.umbrellaArc) {
        const halfArc = ((u.umbrellaArc.arcDeg * Math.PI) / 180) * 0.5;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = u.umbrellaArc.color;
        ctx.globalAlpha = 0.88;
        ctx.lineWidth = 8 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.umbrellaArc.radius, u.angle - halfArc, u.angle + halfArc);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.globalAlpha = 1;
        ctx.lineWidth = 2.5 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.umbrellaArc.radius, u.angle - halfArc, u.angle + halfArc);
        ctx.stroke();
        ctx.restore();
      }

      if (u.velocityVector) {
        const { vx, vy, scale: vScale, color } = u.velocityVector;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.75 * zoomStrokeMult;
        ctx.beginPath();
        ctx.moveTo(u.x, u.y);
        ctx.lineTo(u.x + vx * vScale, u.y + vy * vScale);
        ctx.stroke();
      }

      if (u.bars && u.bars.length > 0) {
        for (let b = 0; b < u.bars.length; b++) {
          const bar = u.bars[b];
          const bx = u.x - bar.width / 2;
          const by = u.y + bar.yOffset;
          ctx.fillStyle = bar.bgColor || 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(bx, by, bar.width, bar.height);
          if (bar.ratio > 0) {
            ctx.fillStyle = bar.fillColor;
            ctx.fillRect(bx, by, bar.width * Math.min(1, bar.ratio), bar.height);
          }
        }
      }

      if (u.labels && u.labels.length > 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let l = 0; l < u.labels.length; l++) {
          const lbl = u.labels[l];
          ctx.font = `${lbl.bold === false ? '500' : '700'} ${lbl.fontSize}px monospace`;
          // Fast 1px dark drop-offset fillText (~4x faster than strokeText on Linux Cairo/Skia)
          ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
          ctx.fillText(lbl.text, u.x + 1, u.y + lbl.yOffset + 1);
          ctx.fillStyle = lbl.color;
          ctx.fillText(lbl.text, u.x, u.y + lbl.yOffset);
        }
        ctx.restore();
      }
    }
  }

  private drawShieldArcs(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    sh: NonNullable<RenderUnit['shieldArcs']>
  ): void {
    const drawArc = (startDeg: number, endDeg: number, val: number) => {
      if (val <= 0) return;
      const a0 = angle + (startDeg * Math.PI) / 180;
      const a1 = angle + (endDeg * Math.PI) / 180;
      ctx.strokeStyle = `rgba(0, 243, 255, ${Math.min(val, 1)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, sh.radius, a0, a1);
      ctx.stroke();
    };
    drawArc(-40, 40, sh.front);
    drawArc(50, 130, sh.starboard);
    drawArc(140, 220, sh.rear);
    drawArc(230, 310, sh.port);
  }

  private drawProjectiles(
    ctx: CanvasRenderingContext2D,
    projectiles: readonly RenderProjectile[],
    bounds: WorldBounds
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (
        p.x + 56 < bounds.minX ||
        p.x - 56 > bounds.maxX ||
        p.y + 56 < bounds.minY ||
        p.y - 56 > bounds.maxY
      ) {
        continue;
      }

      const glowColor = resolveGlowColor(p.color);
      const glowSprite = getGlowSprite(glowColor);
      const vx = p.vx ?? 0;
      const vy = p.vy ?? 0;
      const hasVel = Math.abs(vx) > 0.05 || Math.abs(vy) > 0.05;

      if (p.kind === 'dot') {
        const r = p.radius ?? 3;
        const halo = r * 5.2;
        ctx.globalAlpha = 0.82;
        ctx.drawImage(glowSprite, p.x - halo * 0.5, p.y - halo * 0.5, halo, halo);

        if (hasVel) {
          const tx = p.x - vx * 1.15;
          const ty = p.y - vy * 1.15;
          ctx.globalAlpha = 0.9;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = r * 1.45;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(tx, ty);
          ctx.stroke();

          ctx.globalAlpha = 1;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1.4, r * 0.65);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - vx * 0.65, p.y - vy * 0.65);
          ctx.stroke();
        } else {
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'cryo') {
        ctx.globalAlpha = 0.9;
        ctx.drawImage(getGlowSprite('ice'), p.x - 18, p.y - 18, 36, 36);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'torpedo') {
        ctx.globalAlpha = 0.9;
        ctx.drawImage(glowSprite, p.x - 18, p.y - 18, 36, 36);
        if (hasVel) {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - vx * 1.3, p.y - vy * 1.3);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'railgun') {
        ctx.globalAlpha = 0.85;
        ctx.drawImage(glowSprite, p.x - 16, p.y - 16, 32, 32);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - vx * 1.7, p.y - vy * 1.7);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - vx * 1.4, p.y - vy * 1.4);
        ctx.stroke();
      } else if (p.kind === 'ion') {
        ctx.globalAlpha = 0.9;
        ctx.drawImage(getGlowSprite('violet'), p.x - 16, p.y - 16, 32, 32);
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#f3e8ff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'rotary') {
        ctx.globalAlpha = 0.82;
        ctx.drawImage(glowSprite, p.x - 10, p.y - 10, 20, 20);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - vx * 0.85, p.y - vy * 0.85);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - vx * 0.5, p.y - vy * 0.5);
        ctx.stroke();
      } else {
        ctx.globalAlpha = 0.85;
        ctx.drawImage(glowSprite, p.x - 13, p.y - 13, 26, 26);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - vx * 1.15, p.y - vy * 1.15);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - vx * 0.75, p.y - vy * 0.75);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawGhostSprite(
    ctx: CanvasRenderingContext2D,
    ghost: RenderGhostSprite,
    pixelScale: number
  ): void {
    const img = getUnitSpriteMip(ghost.unitType, ghost.size * pixelScale);
    if (img) {
      const half = ghost.size / 2;
      ctx.save();
      ctx.translate(ghost.x, ghost.y);
      ctx.rotate(getUnitRotationOffset(ghost.unitType));
      ctx.globalAlpha = ghost.alpha ?? 0.55;
      ctx.drawImage(img, -half, -half, ghost.size, ghost.size);
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = ghost.ringColor;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(ghost.x, ghost.y, ghost.size * 0.65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawResourceNodes(
    ctx: CanvasRenderingContext2D,
    nodes: readonly RenderResourceNode[],
    bounds: WorldBounds,
    cameraScale: number
  ): void {
    const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 13px monospace';

    for (let i = 0; i < nodes.length; i++) {
      const rn = nodes[i];
      if (
        rn.x + rn.radius + 32 < bounds.minX ||
        rn.x - rn.radius - 32 > bounds.maxX ||
        rn.y + rn.radius + 32 < bounds.minY ||
        rn.y - rn.radius - 32 > bounds.maxY
      ) {
        continue;
      }

      ctx.beginPath();
      ctx.arc(rn.x, rn.y, rn.radius, 0, Math.PI * 2);
      ctx.fillStyle = rn.depleted ? 'rgba(71, 85, 105, 0.14)' : hexToRgba(rn.color, 0.125, '#38bdf8');
      ctx.fill();
      ctx.strokeStyle = rn.depleted ? 'rgba(100, 116, 139, 0.55)' : rn.color;
      ctx.lineWidth = 2 * zoomStrokeMult;
      ctx.stroke();

      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillText(rn.label, rn.x + 1, rn.y + 1);
      ctx.fillStyle = rn.depleted ? '#64748b' : rn.color;
      ctx.fillText(rn.label, rn.x, rn.y);
    }

    ctx.restore();
  }

  private drawWrecks(
    ctx: CanvasRenderingContext2D,
    wrecks: readonly RenderWreckField[],
    now: number,
    bounds: WorldBounds,
    cameraScale: number
  ): void {
    const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));
    const pulse = 0.78 + 0.22 * Math.sin(now * 0.007);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 10px monospace';

    for (let i = 0; i < wrecks.length; i++) {
      const wf = wrecks[i];
      if (
        wf.x + 32 < bounds.minX ||
        wf.x - 32 > bounds.maxX ||
        wf.y + 32 < bounds.minY ||
        wf.y - 32 > bounds.maxY
      ) {
        continue;
      }

      ctx.save();
      ctx.translate(wf.x, wf.y);
      ctx.fillStyle = wf.hasAmmo
        ? `rgba(250, 204, 21, ${(0.22 * pulse).toFixed(3)})`
        : 'rgba(100, 116, 139, 0.2)';
      ctx.strokeStyle = wf.hasAmmo ? '#facc15' : '#64748b';
      ctx.lineWidth = 1.8 * zoomStrokeMult;
      ctx.fillRect(-13, -13, 26, 26);
      ctx.strokeRect(-13, -13, 26, 26);

      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillText(wf.label, 1, 1);
      ctx.fillStyle = wf.hasAmmo ? '#fde047' : '#94a3b8';
      ctx.fillText(wf.label, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawVortexMines(
    ctx: CanvasRenderingContext2D,
    mines: readonly RenderVortexMine[],
    now: number,
    bounds: WorldBounds,
    cameraScale: number
  ): void {
    const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));
    const glow = getGlowSprite('violet');

    for (let i = 0; i < mines.length; i++) {
      const vm = mines[i];
      const rad = vm.triggered ? vm.radius : 18;
      if (
        vm.x + rad + 24 < bounds.minX ||
        vm.x - rad - 24 > bounds.maxX ||
        vm.y + rad + 24 < bounds.minY ||
        vm.y - rad - 24 > bounds.maxY
      ) {
        continue;
      }

      const color = vm.color || '#c084fc';
      ctx.save();
      if (vm.triggered) {
        const pulse = 0.92 + 0.08 * Math.sin(now * 0.012 + i);
        const r = rad * pulse;
        ctx.fillStyle = 'rgba(168, 85, 247, 0.16)';
        ctx.beginPath();
        ctx.arc(vm.x, vm.y, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2 * zoomStrokeMult;
        ctx.setLineDash([10 * zoomStrokeMult, 8 * zoomStrokeMult]);
        ctx.beginPath();
        ctx.arc(vm.x, vm.y, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalCompositeOperation = 'lighter';
        const gSize = r * 0.9;
        ctx.drawImage(glow, vm.x - gSize * 0.5, vm.y - gSize * 0.5, gSize, gSize);
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(glow, vm.x - 22, vm.y - 22, 44, 44);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(192, 132, 252, 0.48)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(vm.x, vm.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawWormholes(
    ctx: CanvasRenderingContext2D,
    wormholes: readonly RenderWormhole[],
    now: number,
    bounds: WorldBounds,
    cameraScale: number
  ): void {
    const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));
    for (let i = 0; i < wormholes.length; i++) {
      const wh = wormholes[i];
      const pad = wh.radius + 40;
      const minX = Math.min(wh.ox, wh.ex) - pad;
      const maxX = Math.max(wh.ox, wh.ex) + pad;
      const minY = Math.min(wh.oy, wh.ey) - pad;
      const maxY = Math.max(wh.oy, wh.ey) + pad;
      if (maxX < bounds.minX || minX > bounds.maxX || maxY < bounds.minY || minY > bounds.maxY) {
        continue;
      }

      const glowColor: GlowColor = wh.isTow ? 'amber' : 'cyan';
      const glow = getGlowSprite(glowColor);
      const portalR = Math.max(18, wh.radius * 0.48);
      const spin = now * 0.0025;

      ctx.save();
      ctx.strokeStyle = wh.isTow ? 'rgba(251, 191, 36, 0.5)' : 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 2.8 * zoomStrokeMult;
      ctx.setLineDash([14 * zoomStrokeMult, 10 * zoomStrokeMult]);
      ctx.beginPath();
      ctx.moveTo(wh.ox, wh.oy);
      ctx.lineTo(wh.ex, wh.ey);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const [px, py] of [
        [wh.ox, wh.oy],
        [wh.ex, wh.ey],
      ]) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gSize = portalR * 2.8;
        ctx.drawImage(glow, px - gSize * 0.5, py - gSize * 0.5, gSize, gSize);
        ctx.restore();

        ctx.fillStyle = '#020617';
        ctx.strokeStyle = wh.color;
        ctx.lineWidth = 3 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(px, py, portalR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1.6 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(px, py, portalR * 0.65, spin, spin + Math.PI * 1.25);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawBeams(
    ctx: CanvasRenderingContext2D,
    beams: readonly RenderBeam[],
    bounds: WorldBounds
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let i = 0; i < beams.length; i++) {
      const bm = beams[i];
      const pad = bm.width + 64;
      const minX = Math.min(bm.ox, bm.ex) - pad;
      const maxX = Math.max(bm.ox, bm.ex) + pad;
      const minY = Math.min(bm.oy, bm.ey) - pad;
      const maxY = Math.max(bm.oy, bm.ey) + pad;
      if (maxX < bounds.minX || minX > bounds.maxX || maxY < bounds.minY || minY > bounds.maxY) {
        continue;
      }

      const glow = getGlowSprite(resolveGlowColor(bm.color));
      const endHalo = Math.max(36, bm.width * 3.0);

      // Outer atmospheric bloom stroke
      ctx.globalAlpha = 0.34;
      ctx.strokeStyle = bm.color;
      ctx.lineWidth = bm.width * 2.1;
      ctx.beginPath();
      ctx.moveTo(bm.ox, bm.oy);
      ctx.lineTo(bm.ex, bm.ey);
      ctx.stroke();

      // Primary beam body
      ctx.globalAlpha = 0.88;
      ctx.strokeStyle = bm.color;
      ctx.lineWidth = bm.width;
      ctx.beginPath();
      ctx.moveTo(bm.ox, bm.oy);
      ctx.lineTo(bm.ex, bm.ey);
      ctx.stroke();

      // White-hot core
      ctx.globalAlpha = 0.96;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2.2, bm.width * 0.36);
      ctx.beginPath();
      ctx.moveTo(bm.ox, bm.oy);
      ctx.lineTo(bm.ex, bm.ey);
      ctx.stroke();

      // Origin & impact flare sprites
      ctx.globalAlpha = 0.9;
      ctx.drawImage(glow, bm.ox - endHalo * 0.5, bm.oy - endHalo * 0.5, endHalo, endHalo);
      ctx.drawImage(glow, bm.ex - endHalo * 0.5, bm.ey - endHalo * 0.5, endHalo, endHalo);
    }

    ctx.restore();
  }

  private drawRadarBlips(
    ctx: CanvasRenderingContext2D,
    blips: readonly RenderRadarBlip[],
    now: number,
    bounds: WorldBounds,
    cameraScale: number
  ): void {
    const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));
    const pulseFrac = (now * 0.0012) % 1;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 12px monospace';

    for (let i = 0; i < blips.length; i++) {
      const b = blips[i];
      if (
        b.x + 48 < bounds.minX ||
        b.x - 48 > bounds.maxX ||
        b.y + 48 < bounds.minY ||
        b.y - 48 > bounds.maxY
      ) {
        continue;
      }
      const color = b.color || '#f59e0b';

      // Subtle expanding sonar ping ring
      ctx.strokeStyle = color;
      ctx.globalAlpha = (1 - pulseFrac) * 0.45;
      ctx.lineWidth = 1.6 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 16 + pulseFrac * 24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 * zoomStrokeMult;
      ctx.fillRect(-14, -14, 28, 28);
      ctx.strokeRect(-14, -14, 28, 28);
      ctx.restore();

      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillText(b.label, b.x + 1, b.y + 1);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(b.label, b.x, b.y);
    }

    ctx.restore();
  }

  private drawFloatingTexts(
    ctx: CanvasRenderingContext2D,
    texts: readonly RenderFloatingText[]
  ): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      ctx.globalAlpha = Math.max(0, Math.min(1, t.alpha));
      ctx.font = `900 ${t.fontSize}px monospace`;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }
}
