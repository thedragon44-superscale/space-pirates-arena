// src/renderer/webgl2/sceneLighting.ts
// Zero-GC dynamic point-light (32-light std140 UBO) and space-time distortion collector for WebGL2Renderer.
// Linearizes harvested light colors for physically-based Cook-Torrance GGX shading.

import { FieldKind } from '../../parsers/spacePiratesArenaCodec';
import { ENV_OBJECT_TYPE, RenderableEnvObject } from '../../utils/envRenderer';
import type { WorldBounds } from '../viewportCamera';
import type { ViewportFrameState } from '../viewportRenderer';
import type { VfxDistortionSample, VfxEngine, VfxLightSample } from '../vfxEngine';
import { GlowColor, resolveGlowColor } from '../vfxSprites';
import { resolveCosmeticKit } from './cosmeticKitLut';
import { parseHexRGB } from './glUtils';
import { MAX_DISTORTIONS } from './postProcess';

export const MAX_LIGHTS = 32;
export const DEFAULT_INTEGRATED_MAX_LIGHTS = 10;
export const LIGHTS_UBO_BINDING = 0;

// std140 LightsBlock layout (all vec4-aligned = 16-byte stride, 1,040 bytes total):
//   vec4 u_lightMeta;       // [0..3]     x: float(lightCount)
//   vec4 u_lightPosRad[32]; // [4..131]   xy: worldPos, z: radius, w: heightZ
//   vec4 u_lightColor[32];  // [132..259] rgb: linear color * intensity, w: 0
const UBO_POS_OFFSET = 4;
const UBO_COLOR_OFFSET = 4 + MAX_LIGHTS * 4;
const LIGHTS_UBO_FLOATS = 4 + MAX_LIGHTS * 8;

export const ACCENT_CRYO_RGB: readonly [number, number, number] = [0.72, 0.92, 1.0];

export const GLOW_RGB: Record<GlowColor, [number, number, number]> = {
  cyan: [0.18, 0.88, 1.0],
  blue: [0.35, 0.65, 1.0],
  amber: [1.0, 0.68, 0.22],
  rose: [1.0, 0.28, 0.48],
  violet: [0.72, 0.42, 1.0],
  ice: [0.55, 0.88, 1.0],
  emerald: [0.22, 0.92, 0.62],
  white: [1.0, 0.98, 0.95],
};

const sharedHexRgbCache = new Map<string, [number, number, number]>();

export function resolveCachedHexRGB(
  hex: string | undefined,
  fallback: readonly [number, number, number]
): readonly [number, number, number] {
  if (!hex) return fallback;
  const cached = sharedHexRgbCache.get(hex);
  if (cached) return cached;
  const parsed = parseHexRGB(hex, [fallback[0], fallback[1], fallback[2]]);
  if (sharedHexRgbCache.size < 256) {
    sharedHexRgbCache.set(hex, parsed);
  }
  return parsed;
}

export class SceneLightingCollector {
  public readonly uboData = new Float32Array(LIGHTS_UBO_FLOATS);
  public readonly distortPosRadBuf = new Float32Array(MAX_DISTORTIONS * 4);
  public readonly distortParamsBuf = new Float32Array(MAX_DISTORTIONS * 4);

  private lightUbo: WebGLBuffer | null = null;
  private readonly lightSamples: VfxLightSample[] = [];
  private readonly distortionSamples: VfxDistortionSample[] = [];

  public initUbo(gl: WebGL2RenderingContext): void {
    const ubo = gl.createBuffer();
    if (!ubo) return;
    this.lightUbo = ubo;
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
    gl.bufferData(gl.UNIFORM_BUFFER, this.uboData.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, LIGHTS_UBO_BINDING, ubo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }

  public bindProgramLightsBlock(gl: WebGL2RenderingContext, prog: WebGLProgram | null): void {
    if (!prog) return;
    const blockIdx = gl.getUniformBlockIndex(prog, 'LightsBlock');
    if (blockIdx !== gl.INVALID_INDEX) {
      gl.uniformBlockBinding(prog, blockIdx, LIGHTS_UBO_BINDING);
    }
  }

  public uploadUbo(gl: WebGL2RenderingContext, lightCount: number): void {
    if (!this.lightUbo) return;
    this.uboData[0] = Math.max(0, Math.min(MAX_LIGHTS, lightCount));
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.lightUbo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.uboData);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, LIGHTS_UBO_BINDING, this.lightUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }

  public destroy(gl: WebGL2RenderingContext): void {
    if (this.lightUbo) {
      gl.deleteBuffer(this.lightUbo);
      this.lightUbo = null;
    }
  }

  public collectDynamicLights(
    frame: ViewportFrameState,
    bounds: WorldBounds,
    vfxEngine: VfxEngine,
    maxLights: number = DEFAULT_INTEGRATED_MAX_LIGHTS
  ): number {
    this.lightSamples.length = 0;
    const cap = Math.max(0, Math.min(MAX_LIGHTS, maxLights));
    if (cap === 0) {
      this.uboData[0] = 0;
      return 0;
    }

    // Tier 1 (always): Capital kills & Torpedo detonations (large explosion rings)
    vfxEngine.collectBrightLights(bounds, this.lightSamples, Math.min(6, cap));

    const reserveForProjectiles = cap >= 8 ? 2 : 0;
    const nonProjCap = Math.max(1, cap - reserveForProjectiles);

    // Tier 1 (always): Continuous raycast beams emit strong dynamic lights along their endpoints
    if (frame.beams && frame.beams.length > 0) {
      for (let i = 0; i < frame.beams.length && this.lightSamples.length < nonProjCap; i++) {
        const bm = frame.beams[i];
        const rgb = resolveCachedHexRGB(bm.color, GLOW_RGB[resolveGlowColor(bm.color)]);
        if (bm.ox >= bounds.minX && bm.ox <= bounds.maxX && bm.oy >= bounds.minY && bm.oy <= bounds.maxY) {
          this.lightSamples.push({
            x: bm.ox,
            y: bm.oy,
            radius: Math.max(220, bm.width * 14),
            r: rgb[0] * 1.45,
            g: rgb[1] * 1.45,
            b: rgb[2] * 1.45,
          });
        }
        if (
          this.lightSamples.length < nonProjCap &&
          bm.ex >= bounds.minX &&
          bm.ex <= bounds.maxX &&
          bm.ey >= bounds.minY &&
          bm.ey <= bounds.maxY
        ) {
          this.lightSamples.push({
            x: bm.ex,
            y: bm.ey,
            radius: Math.max(240, bm.width * 15),
            r: rgb[0] * 1.55,
            g: rgb[1] * 1.55,
            b: rgb[2] * 1.55,
          });
        }
      }
    }

    // Tier 1 (always): Graviton & PlasmaBurn tactical fields
    if (frame.tacticalFields && frame.tacticalFields.length > 0) {
      for (let i = 0; i < frame.tacticalFields.length && this.lightSamples.length < nonProjCap; i++) {
        const f = frame.tacticalFields[i];
        if (f.fieldKind !== FieldKind.Graviton && f.fieldKind !== FieldKind.PlasmaBurn) continue;
        if (
          f.x + f.radius < bounds.minX ||
          f.x - f.radius > bounds.maxX ||
          f.y + f.radius < bounds.minY ||
          f.y - f.radius > bounds.maxY
        ) {
          continue;
        }
        const rgb = f.fieldKind === FieldKind.Graviton ? GLOW_RGB.violet : GLOW_RGB.amber;
        const intensity = 0.85 + 0.55 * f.ratio;
        this.lightSamples.push({
          x: f.x,
          y: f.y,
          radius: Math.max(210, f.radius * 2.1),
          r: rgb[0] * intensity * 1.3,
          g: rgb[1] * intensity * 1.3,
          b: rgb[2] * intensity * 1.3,
        });
      }
    }

    // 3. Triggered vortex mines emit ambient spatial glow
    if (frame.vortexMines && frame.vortexMines.length > 0) {
      for (let i = 0; i < frame.vortexMines.length && this.lightSamples.length < nonProjCap; i++) {
        const vm = frame.vortexMines[i];
        if (!vm.triggered) continue;
        if (vm.x < bounds.minX || vm.x > bounds.maxX || vm.y < bounds.minY || vm.y > bounds.maxY) continue;
        const rgb = resolveCachedHexRGB(vm.color, GLOW_RGB.violet);
        this.lightSamples.push({
          x: vm.x,
          y: vm.y,
          radius: Math.max(190, vm.radius * 1.6),
          r: rgb[0] * 1.2,
          g: rgb[1] * 1.2,
          b: rgb[2] * 1.2,
        });
      }
    }

    // 4. Active wormhole portals emit ambient spatial glow
    if (frame.wormholes && frame.wormholes.length > 0) {
      for (let i = 0; i < frame.wormholes.length && this.lightSamples.length < nonProjCap; i++) {
        const wh = frame.wormholes[i];
        const rgb = resolveCachedHexRGB(wh.color, wh.isTow ? GLOW_RGB.amber : GLOW_RGB.cyan);
        for (const [px, py] of [
          [wh.ox, wh.oy],
          [wh.ex, wh.ey],
        ]) {
          if (this.lightSamples.length >= nonProjCap) break;
          if (px < bounds.minX || px > bounds.maxX || py < bounds.minY || py > bounds.maxY) continue;
          this.lightSamples.push({
            x: px,
            y: py,
            radius: Math.max(200, wh.radius * 1.8),
            r: rgb[0] * 1.25,
            g: rgb[1] * 1.25,
            b: rgb[2] * 1.25,
          });
        }
      }
    }

    // Tier 2 (remaining): Secondary tactical fields (Cryo, EmpStatic, NaniteCloud) + legacy Cryo fallback
    if (frame.tacticalFields && frame.tacticalFields.length > 0) {
      for (let i = 0; i < frame.tacticalFields.length && this.lightSamples.length < nonProjCap; i++) {
        const f = frame.tacticalFields[i];
        if (f.fieldKind === FieldKind.Graviton || f.fieldKind === FieldKind.PlasmaBurn || f.fieldKind === FieldKind.ProximityMine) {
          continue;
        }
        if (
          f.x + f.radius < bounds.minX ||
          f.x - f.radius > bounds.maxX ||
          f.y + f.radius < bounds.minY ||
          f.y - f.radius > bounds.maxY
        ) {
          continue;
        }
        const rgb =
          f.fieldKind === FieldKind.NaniteCloud
            ? GLOW_RGB.emerald
            : f.fieldKind === FieldKind.EmpStatic
            ? GLOW_RGB.cyan
            : ACCENT_CRYO_RGB;
        const intensity = 0.65 + 0.45 * f.ratio;
        this.lightSamples.push({
          x: f.x,
          y: f.y,
          radius: Math.max(180, f.radius * 2.0),
          r: rgb[0] * intensity * 1.1,
          g: rgb[1] * intensity * 1.1,
          b: rgb[2] * intensity * 1.1,
        });
      }
    } else if (frame.cryoClouds && frame.cryoClouds.length > 0) {
      for (let i = 0; i < frame.cryoClouds.length && this.lightSamples.length < nonProjCap; i++) {
        const cl = frame.cryoClouds[i];
        if (
          cl.x + cl.radius < bounds.minX ||
          cl.x - cl.radius > bounds.maxX ||
          cl.y + cl.radius < bounds.minY ||
          cl.y - cl.radius > bounds.maxY
        ) {
          continue;
        }
        const facRgb = resolveCachedHexRGB(cl.color, GLOW_RGB.ice);
        const intensity = 0.72 + 0.55 * cl.ratio;
        this.lightSamples.push({
          x: cl.x,
          y: cl.y,
          radius: Math.max(190, cl.radius * 2.2),
          r: (facRgb[0] * 0.55 + ACCENT_CRYO_RGB[0] * 0.45) * intensity * 1.2,
          g: (facRgb[1] * 0.55 + ACCENT_CRYO_RGB[1] * 0.45) * intensity * 1.2,
          b: (facRgb[2] * 0.55 + ACCENT_CRYO_RGB[2] * 0.45) * intensity * 1.2,
        });
      }
    }

    // Tier 2 (remaining): EMP / lightning hit flashes
    if (this.lightSamples.length < nonProjCap) {
      vfxEngine.collectEmpLights(bounds, this.lightSamples, nonProjCap);
    }

    // Tier 2 (remaining): Unit muzzle flashes and harvesting beams
    for (let i = 0; i < frame.units.length && this.lightSamples.length < nonProjCap; i++) {
      const u = frame.units[i];
      if (u.x < bounds.minX || u.x > bounds.maxX || u.y < bounds.minY || u.y > bounds.maxY) continue;
      if (u.isFiring || u.flagshipMuzzleFlash) {
        const isEnemy = u.faction === 'enemy';
        const fallbackRgb = isEnemy ? GLOW_RGB.rose : GLOW_RGB.cyan;
        const kit = resolveCosmeticKit(u.cosmeticKitId);
        const rgb =
          kit?.muzzleRgb ??
          kit?.projGlowRgb ??
          kit?.projCoreRgb ??
          resolveCachedHexRGB(u.factionColor, fallbackRgb);
        const nose = u.size * 0.48;
        this.lightSamples.push({
          x: u.x + Math.cos(u.angle) * nose,
          y: u.y + Math.sin(u.angle) * nose,
          radius: Math.max(150, u.size * 3.0),
          r: rgb[0] * 1.35,
          g: rgb[1] * 1.35,
          b: rgb[2] * 1.35,
        });
      } else if (u.harvester?.isHarvesting) {
        const rgb = resolveCachedHexRGB(
          u.harvester.beamColor,
          GLOW_RGB[resolveGlowColor(u.harvester.beamColor)]
        );
        const nose = u.size * 0.55 + u.harvester.beamLength * 0.5;
        this.lightSamples.push({
          x: u.x + Math.cos(u.angle) * nose,
          y: u.y + Math.sin(u.angle) * nose,
          radius: 175,
          r: rgb[0] * 1.1,
          g: rgb[1] * 1.1,
          b: rgb[2] * 1.1,
        });
      }
    }

    // 7. Fill remaining slots with strided active projectiles
    const projs = frame.projectiles;
    const remaining = cap - this.lightSamples.length;
    if (remaining > 0 && projs.length > 0) {
      const step = Math.max(1, Math.floor(projs.length / remaining));
      for (let i = 0; i < projs.length && this.lightSamples.length < cap; i += step) {
        const p = projs[i];
        if (p.x < bounds.minX || p.x > bounds.maxX || p.y < bounds.minY || p.y > bounds.maxY) continue;
        const kit = resolveCosmeticKit(p.cosmeticKitId);
        const rgb =
          kit?.projGlowRgb ??
          kit?.projCoreRgb ??
          resolveCachedHexRGB(p.color, GLOW_RGB[resolveGlowColor(p.color)]);
        this.lightSamples.push({
          x: p.x,
          y: p.y,
          radius: p.kind === 'torpedo' || p.kind === 'railgun' || p.kind === 'artillery' ? 220 : 150,
          r: rgb[0] * 1.2,
          g: rgb[1] * 1.2,
          b: rgb[2] * 1.2,
        });
      }
    }

    // Pack into std140 UBO scratch array with hue-preserving sRGB -> Linear conversion
    const count = Math.min(cap, this.lightSamples.length);
    this.uboData[0] = count;
    for (let i = 0; i < count; i++) {
      const l = this.lightSamples[i];
      const p4 = UBO_POS_OFFSET + i * 4;
      const c4 = UBO_COLOR_OFFSET + i * 4;
      this.uboData[p4] = l.x;
      this.uboData[p4 + 1] = l.y;
      this.uboData[p4 + 2] = l.radius;
      this.uboData[p4 + 3] = 42.0;

      const peak = Math.max(l.r, l.g, l.b);
      if (peak > 0.0001) {
        const invPeak = 1 / peak;
        this.uboData[c4] = Math.pow(Math.max(0, l.r * invPeak), 2.2) * peak;
        this.uboData[c4 + 1] = Math.pow(Math.max(0, l.g * invPeak), 2.2) * peak;
        this.uboData[c4 + 2] = Math.pow(Math.max(0, l.b * invPeak), 2.2) * peak;
      } else {
        this.uboData[c4] = 0;
        this.uboData[c4 + 1] = 0;
        this.uboData[c4 + 2] = 0;
      }
      this.uboData[c4 + 3] = 0;
    }
    return count;
  }

  public collectDistortionWells(
    frame: ViewportFrameState,
    envObjects: readonly RenderableEnvObject[],
    vfxEngine: VfxEngine,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    bounds: WorldBounds
  ): number {
    let count = 0;

    // 1. Singularity Rifts: continuous gravitational lensing around event horizons
    for (let i = 0; i < envObjects.length && count < MAX_DISTORTIONS; i++) {
      const obj = envObjects[i];
      if (obj.objectType !== ENV_OBJECT_TYPE.SingularityRift) continue;
      const r = Math.max(90, obj.boundingRadius * 1.15);
      if (
        obj.pos.x + r < bounds.minX ||
        obj.pos.x - r > bounds.maxX ||
        obj.pos.y + r < bounds.minY ||
        obj.pos.y - r > bounds.maxY
      ) {
        continue;
      }

      const sx = (obj.pos.x - camX) * scale + w * 0.5;
      const sy = (obj.pos.y - camY) * scale + h * 0.5;
      const radNormH = (r * scale) / Math.max(1, h);

      const o = count * 4;
      this.distortPosRadBuf[o] = sx / Math.max(1, w);
      this.distortPosRadBuf[o + 1] = 1.0 - sy / Math.max(1, h);
      this.distortPosRadBuf[o + 2] = radNormH;
      this.distortPosRadBuf[o + 3] = 0;

      this.distortParamsBuf[o] = 0.042;
      this.distortParamsBuf[o + 1] = 0; // mode 0 = rift gravitational lensing
      this.distortParamsBuf[o + 2] = 0;
      this.distortParamsBuf[o + 3] = 0;
      count++;
    }

    // 1b. Triggered Vortex Mines: localized gravitational lensing wells
    if (frame.vortexMines && frame.vortexMines.length > 0) {
      for (let i = 0; i < frame.vortexMines.length && count < MAX_DISTORTIONS; i++) {
        const vm = frame.vortexMines[i];
        if (!vm.triggered) continue;
        const r = Math.max(60, vm.radius * 1.1);
        if (
          vm.x + r < bounds.minX ||
          vm.x - r > bounds.maxX ||
          vm.y + r < bounds.minY ||
          vm.y - r > bounds.maxY
        ) {
          continue;
        }

        const sx = (vm.x - camX) * scale + w * 0.5;
        const sy = (vm.y - camY) * scale + h * 0.5;
        const radNormH = (r * scale) / Math.max(1, h);

        const o = count * 4;
        this.distortPosRadBuf[o] = sx / Math.max(1, w);
        this.distortPosRadBuf[o + 1] = 1.0 - sy / Math.max(1, h);
        this.distortPosRadBuf[o + 2] = radNormH;
        this.distortPosRadBuf[o + 3] = 0;

        this.distortParamsBuf[o] = 0.032;
        this.distortParamsBuf[o + 1] = 0;
        this.distortParamsBuf[o + 2] = 0;
        this.distortParamsBuf[o + 3] = 0;
        count++;
      }
    }

    // 1c. Active Wormhole Portals: spatial-fold gravitational lensing
    if (frame.wormholes && frame.wormholes.length > 0) {
      for (let i = 0; i < frame.wormholes.length && count < MAX_DISTORTIONS; i++) {
        const wh = frame.wormholes[i];
        const r = Math.max(55, wh.radius * 0.95);
        for (const [px, py] of [
          [wh.ox, wh.oy],
          [wh.ex, wh.ey],
        ]) {
          if (count >= MAX_DISTORTIONS) break;
          if (
            px + r < bounds.minX ||
            px - r > bounds.maxX ||
            py + r < bounds.minY ||
            py - r > bounds.maxY
          ) {
            continue;
          }
          const sx = (px - camX) * scale + w * 0.5;
          const sy = (py - camY) * scale + h * 0.5;
          const radNormH = (r * scale) / Math.max(1, h);

          const o = count * 4;
          this.distortPosRadBuf[o] = sx / Math.max(1, w);
          this.distortPosRadBuf[o + 1] = 1.0 - sy / Math.max(1, h);
          this.distortPosRadBuf[o + 2] = radNormH;
          this.distortPosRadBuf[o + 3] = 0;

          this.distortParamsBuf[o] = 0.028;
          this.distortParamsBuf[o + 1] = 0;
          this.distortParamsBuf[o + 2] = 0;
          this.distortParamsBuf[o + 3] = 0;
          count++;
        }
      }
    }

    // 1d. Active Graviton Tactical Fields: strictly reserved gravitational lensing wells (mode 0)
    // (Cryo/Plasma/EMP/Nanite fields intentionally do not consume the 8-well distortion budget)
    if (frame.tacticalFields && frame.tacticalFields.length > 0) {
      for (let i = 0; i < frame.tacticalFields.length && count < MAX_DISTORTIONS; i++) {
        const f = frame.tacticalFields[i];
        if (f.fieldKind !== FieldKind.Graviton) continue;
        const r = Math.max(60, f.radius * 1.12);
        if (
          f.x + r < bounds.minX ||
          f.x - r > bounds.maxX ||
          f.y + r < bounds.minY ||
          f.y - r > bounds.maxY
        ) {
          continue;
        }
        const sx = (f.x - camX) * scale + w * 0.5;
        const sy = (f.y - camY) * scale + h * 0.5;
        const radNormH = (r * scale) / Math.max(1, h);

        const o = count * 4;
        this.distortPosRadBuf[o] = sx / Math.max(1, w);
        this.distortPosRadBuf[o + 1] = 1.0 - sy / Math.max(1, h);
        this.distortPosRadBuf[o + 2] = radNormH;
        this.distortPosRadBuf[o + 3] = 0;

        this.distortParamsBuf[o] = 0.032 * (0.45 + 0.55 * f.ratio);
        this.distortParamsBuf[o + 1] = 0; // mode 0 = gravitational lensing
        this.distortParamsBuf[o + 2] = 0;
        this.distortParamsBuf[o + 3] = 0;
        count++;
      }
    }

    // 2. Expanding ship-destruction shockwave blast ripples
    if (count < MAX_DISTORTIONS) {
      this.distortionSamples.length = 0;
      vfxEngine.collectDistortions(bounds, this.distortionSamples, MAX_DISTORTIONS - count);
      for (let i = 0; i < this.distortionSamples.length && count < MAX_DISTORTIONS; i++) {
        const s = this.distortionSamples[i];
        const sx = (s.x - camX) * scale + w * 0.5;
        const sy = (s.y - camY) * scale + h * 0.5;
        const radNormH = (s.radius * scale) / Math.max(1, h);

        const o = count * 4;
        this.distortPosRadBuf[o] = sx / Math.max(1, w);
        this.distortPosRadBuf[o + 1] = 1.0 - sy / Math.max(1, h);
        this.distortPosRadBuf[o + 2] = radNormH;
        this.distortPosRadBuf[o + 3] = 0;

        this.distortParamsBuf[o] = s.strength;
        this.distortParamsBuf[o + 1] = 1; // mode 1 = expanding shockwave ripple
        this.distortParamsBuf[o + 2] = s.progress;
        this.distortParamsBuf[o + 3] = 0;
        count++;
      }
    }

    return count;
  }
}
