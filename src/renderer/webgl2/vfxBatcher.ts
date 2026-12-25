// src/renderer/webgl2/vfxBatcher.ts
// Single-draw-call GPU-instanced additive VFX batcher for WebGL2Renderer.
// Renders all 11 analytic shader modes (bolts, rings, glow orbs, railguns, torpedoes,
// ion EMP, cryo canisters, phase-darts, beams, cryo clouds, vortex/wormhole horizons).

import type { WorldBounds } from '../viewportCamera';
import type {
  RenderBeam,
  RenderCryoCloud,
  RenderFaction,
  RenderProjectile,
  RenderUnit,
  RenderVortexMine,
  RenderWormhole,
  ViewportFrameState,
} from '../viewportRenderer';
import type { VfxEngine } from '../vfxEngine';
import { resolveGlowColor } from '../vfxSprites';
import { createProgram } from './glUtils';
import { ACCENT_CRYO_RGB, GLOW_RGB, resolveCachedHexRGB } from './sceneLighting';
import { INSTANCED_VFX_FS, INSTANCED_VFX_VS } from './shaders';
import { resolveCosmeticKit } from './cosmeticKitLut';

const MAX_VFX_INSTANCES = 3072;
const MAX_PLUME_INSTANCES = 512;
const FLOATS_PER_INSTANCE = 16;

type VfxInstanceMode =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18;

const ACCENT_TORPEDO_RGB: readonly [number, number, number] = [1.0, 0.62, 0.22];
const ACCENT_RAILGUN_RGB: readonly [number, number, number] = [1.0, 0.94, 0.68];
const ACCENT_ION_RGB: readonly [number, number, number] = [0.88, 0.56, 1.0];
const ACCENT_SABOTAGE_RGB: readonly [number, number, number] = [0.78, 0.48, 1.0];
const ACCENT_ARTILLERY_RGB: readonly [number, number, number] = [1.0, 0.70, 0.28];
const ACCENT_VORTEX_RGB: readonly [number, number, number] = [0.68, 0.36, 1.0];
const ACCENT_TOW_RGB: readonly [number, number, number] = [1.0, 0.75, 0.24];

function hashPhaseSeed(id: string | undefined, fallbackIdx: number): number {
  if (!id) return (fallbackIdx * 0.371) % 1;
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

function resolveFactionOpacity(
  faction: RenderFaction | undefined,
  allyMult: number,
  enemyMult: number
): number {
  if (faction === 'player') return allyMult;
  if (faction === 'enemy') return enemyMult;
  return 1.0;
}

interface InstancedVfxLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
}

export class VfxBatcher {
  private instVAO: WebGLVertexArrayObject | null = null;
  private instVBO: WebGLBuffer | null = null;
  private plumeVAO: WebGLVertexArrayObject | null = null;
  private plumeVBO: WebGLBuffer | null = null;
  private prog: WebGLProgram | null = null;
  private loc: InstancedVfxLocations | null = null;

  private readonly instData = new Float32Array(MAX_VFX_INSTANCES * FLOATS_PER_INSTANCE);
  private instCount = 0;
  private readonly plumeData = new Float32Array(MAX_PLUME_INSTANCES * FLOATS_PER_INSTANCE);
  private plumeCount = 0;

  private createInstancedVAO(
    gl: WebGL2RenderingContext,
    quadVBO: WebGLBuffer,
    byteLength: number
  ): { vao: WebGLVertexArrayObject; vbo: WebGLBuffer } | null {
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) {
      if (vao) gl.deleteVertexArray(vao);
      if (vbo) gl.deleteBuffer(vbo);
      return null;
    }

    gl.bindVertexArray(vao);

    // Per-vertex unit quad attributes (divisor 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

    // Per-instance attributes (divisor 1)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, byteLength, gl.DYNAMIC_DRAW);

    const stride = FLOATS_PER_INSTANCE * 4;
    // location 2: vec4 a_instPosSize
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(2, 1);
    // location 3: vec4 a_instRotParam
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(3, 1);
    // location 4: vec4 a_instColorAlpha
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, 32);
    gl.vertexAttribDivisor(4, 1);
    // location 5: vec4 a_instAccentPhase
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, stride, 48);
    gl.vertexAttribDivisor(5, 1);

    gl.bindVertexArray(null);
    return { vao, vbo };
  }

  public init(gl: WebGL2RenderingContext, quadVBO: WebGLBuffer | null): void {
    if (!quadVBO) return;

    const main = this.createInstancedVAO(gl, quadVBO, this.instData.byteLength);
    if (!main) return;
    this.instVAO = main.vao;
    this.instVBO = main.vbo;

    const plume = this.createInstancedVAO(gl, quadVBO, this.plumeData.byteLength);
    if (plume) {
      this.plumeVAO = plume.vao;
      this.plumeVBO = plume.vbo;
    }

    this.prog = createProgram(gl, INSTANCED_VFX_VS, INSTANCED_VFX_FS);
    if (this.prog) {
      this.loc = {
        viewSize: gl.getUniformLocation(this.prog, 'u_viewSize'),
        cam: gl.getUniformLocation(this.prog, 'u_cam'),
        time: gl.getUniformLocation(this.prog, 'u_time'),
        linearMode: gl.getUniformLocation(this.prog, 'u_linearMode'),
      };
    }
  }

  private pushPlume(
    x: number,
    y: number,
    w: number,
    h: number,
    cosR: number,
    sinR: number,
    r: number,
    g: number,
    b: number,
    alpha: number,
    coreR: number,
    coreG: number,
    coreB: number,
    phase: number
  ): void {
    if (this.plumeCount >= MAX_PLUME_INSTANCES) return;
    const o = this.plumeCount * FLOATS_PER_INSTANCE;
    const d = this.plumeData;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = w;
    d[o + 3] = h;
    d[o + 4] = cosR;
    d[o + 5] = sinR;
    d[o + 6] = w / Math.max(1, h);
    d[o + 7] = 0; // Mode 0: tapered glowing plasma plume (thickest at +X nozzle, tapered aft to -X)
    d[o + 8] = r;
    d[o + 9] = g;
    d[o + 10] = b;
    d[o + 11] = alpha;
    d[o + 12] = coreR;
    d[o + 13] = coreG;
    d[o + 14] = coreB;
    d[o + 15] = phase;
    this.plumeCount++;
  }

  /**
   * Pass 3 single-draw-call GPU-instanced engine thruster plumes (drawn behind ship hulls).
   * Uses a dedicated VBO so Pass 3 and Pass 5 never contend on the same dynamic GPU buffer.
   */
  public renderPlumes(
    gl: WebGL2RenderingContext,
    units: readonly RenderUnit[],
    now: number,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    bounds: WorldBounds,
    linearMode: number
  ): void {
    if (!this.prog || !this.loc || !this.plumeVAO || !this.plumeVBO) return;

    this.plumeCount = 0;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.baseVisualPreset) continue;
      const pad = Math.max(u.size, 120);
      if (
        u.x + pad < bounds.minX ||
        u.x - pad > bounds.maxX ||
        u.y + pad < bounds.minY ||
        u.y - pad > bounds.maxY
      ) {
        continue;
      }

      const rawSpd = Math.hypot(u.vx ?? 0, u.vy ?? 0);
      const spd = rawSpd * (u.thrustScale ?? 1);
      if (!u.thrustFlames && spd <= 0.65) continue;

      const cos = Math.cos(u.angle);
      const sin = Math.sin(u.angle);
      const fwdDot = rawSpd > 0.01 ? ((u.vx ?? 0) * cos + (u.vy ?? 0) * sin) / rawSpd : 1;
      const speedNorm = Math.min(1.0, spd / 9.0);
      const thrustIntensity = u.thrustFlames
        ? Math.max(0.75, speedNorm)
        : speedNorm * (fwdDot > -0.25 ? 0.85 : 0.45);
      if (thrustIntensity <= 0.08) continue;

      const kit = resolveCosmeticKit(u.cosmeticKitId);
      const flickerAmp = kit ? 0.08 + kit.fx.trailFlicker * 0.25 : 0.18;
      const flicker = (1.0 - flickerAmp * 0.65) + flickerAmp * Math.sin(now * 0.045 + i * 2.3);
      const plumeKey = u.plumeColor ?? (u.faction === 'enemy' ? 'rose' : 'cyan');
      const fallbackRgb = GLOW_RGB[plumeKey] ?? GLOW_RGB.cyan;
      const outerRgb = kit?.trailOuterRgb ?? kit?.trailCoreRgb ?? fallbackRgb;
      const coreRgb = kit?.trailCoreRgb ?? ([1.0, 0.98, 0.95] as const);

      const lenScale = kit ? kit.trailLengthScale : 1.0;
      const widthScale = kit ? kit.trailWidthScale : 1.0;
      const plumeLen = u.size * (0.44 + 0.62 * thrustIntensity) * flicker * lenScale;
      const plumeThick = u.size * (0.25 + 0.14 * thrustIntensity) * widthScale;
      const aftCenter = u.size * 0.34 + plumeLen * 0.5;
      const isTwin = u.size >= 64 || u.thrustFlames;
      const alpha = Math.min(0.95, (u.alpha ?? 1) * (0.58 + 0.42 * thrustIntensity));
      const phase = (i * 0.23) % 1;

      if (isTwin) {
        const side = u.size * 0.135;
        this.pushPlume(
          u.x - cos * aftCenter - sin * side,
          u.y - sin * aftCenter + cos * side,
          plumeLen,
          plumeThick,
          cos,
          sin,
          outerRgb[0],
          outerRgb[1],
          outerRgb[2],
          alpha,
          coreRgb[0],
          coreRgb[1],
          coreRgb[2],
          phase
        );
        this.pushPlume(
          u.x - cos * aftCenter + sin * side,
          u.y - sin * aftCenter - cos * side,
          plumeLen,
          plumeThick,
          cos,
          sin,
          outerRgb[0],
          outerRgb[1],
          outerRgb[2],
          alpha,
          coreRgb[0],
          coreRgb[1],
          coreRgb[2],
          (phase + 0.5) % 1
        );
      } else {
        this.pushPlume(
          u.x - cos * aftCenter,
          u.y - sin * aftCenter,
          plumeLen,
          plumeThick,
          cos,
          sin,
          outerRgb[0],
          outerRgb[1],
          outerRgb[2],
          alpha,
          coreRgb[0],
          coreRgb[1],
          coreRgb[2],
          phase
        );
      }
    }

    if (this.plumeCount <= 0) return;

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.bindVertexArray(this.plumeVAO);
    gl.useProgram(this.prog);
    gl.uniform2f(this.loc.viewSize, w, h);
    gl.uniform3f(this.loc.cam, camX, camY, scale);
    gl.uniform1f(this.loc.time, (now * 0.001) % 3600);
    gl.uniform1f(this.loc.linearMode, linearMode);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.plumeVBO);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      this.plumeData.subarray(0, this.plumeCount * FLOATS_PER_INSTANCE)
    );
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.plumeCount);
  }

  public render(
    gl: WebGL2RenderingContext,
    frame: ViewportFrameState,
    vfxEngine: VfxEngine,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    bounds: WorldBounds,
    linearMode: number,
    allyVfxOpacity = 1.0,
    enemyVfxOpacity = 1.0
  ): void {
    if (!this.prog || !this.loc || !this.instVAO || !this.instVBO) return;

    const allyMult = Math.max(0.15, Math.min(1.0, allyVfxOpacity));
    const enemyMult = Math.max(0.25, Math.min(1.0, enemyVfxOpacity));

    this.instCount = 0;

    if (frame.cryoClouds && frame.cryoClouds.length > 0) {
      this.queueCryoCloudInstances(frame.cryoClouds, frame.now, bounds, allyMult, enemyMult);
    }
    if (frame.vortexMines && frame.vortexMines.length > 0) {
      this.queueVortexMineInstances(frame.vortexMines, frame.now, bounds, allyMult, enemyMult);
    }
    if (frame.wormholes && frame.wormholes.length > 0) {
      this.queueWormholeInstances(frame.wormholes, frame.now, bounds, allyMult, enemyMult);
    }
    this.queueMuzzleGlowInstances(frame.units, bounds, allyMult, enemyMult);
    if (frame.beams && frame.beams.length > 0) {
      this.queueBeamInstances(frame.beams, bounds, allyMult, enemyMult);
    }
    this.queueProjectileInstances(frame.projectiles, bounds, allyMult, enemyMult);
    this.queueVfxPoolInstances(vfxEngine, bounds, allyMult, enemyMult);

    if (this.instCount <= 0) return;

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.bindVertexArray(this.instVAO);
    gl.useProgram(this.prog);
    gl.uniform2f(this.loc.viewSize, w, h);
    gl.uniform3f(this.loc.cam, camX, camY, scale);
    gl.uniform1f(this.loc.time, (frame.now * 0.001) % 3600);
    gl.uniform1f(this.loc.linearMode, linearMode);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      this.instData.subarray(0, this.instCount * FLOATS_PER_INSTANCE)
    );
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.instCount);
  }

  public destroy(gl: WebGL2RenderingContext): void {
    if (this.instVBO) gl.deleteBuffer(this.instVBO);
    if (this.instVAO) gl.deleteVertexArray(this.instVAO);
    if (this.plumeVBO) gl.deleteBuffer(this.plumeVBO);
    if (this.plumeVAO) gl.deleteVertexArray(this.plumeVAO);
    if (this.prog) gl.deleteProgram(this.prog);
    this.instVBO = null;
    this.instVAO = null;
    this.plumeVBO = null;
    this.plumeVAO = null;
    this.prog = null;
    this.loc = null;
    this.instCount = 0;
    this.plumeCount = 0;
  }

  private pushInstance(
    x: number,
    y: number,
    w: number,
    h: number,
    cosR: number,
    sinR: number,
    param: number,
    mode: VfxInstanceMode,
    r: number,
    g: number,
    b: number,
    alpha: number,
    ar: number = r,
    ag: number = g,
    ab: number = b,
    phase: number = 0
  ): void {
    if (this.instCount >= MAX_VFX_INSTANCES) return;
    const o = this.instCount * FLOATS_PER_INSTANCE;
    const d = this.instData;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = w;
    d[o + 3] = h;
    d[o + 4] = cosR;
    d[o + 5] = sinR;
    d[o + 6] = param;
    d[o + 7] = mode;
    d[o + 8] = r;
    d[o + 9] = g;
    d[o + 10] = b;
    d[o + 11] = alpha;
    d[o + 12] = ar;
    d[o + 13] = ag;
    d[o + 14] = ab;
    d[o + 15] = phase;
    this.instCount++;
  }

  private queueCryoCloudInstances(
    clouds: readonly RenderCryoCloud[],
    now: number,
    bounds: WorldBounds,
    allyMult: number,
    enemyMult: number
  ): void {
    for (let i = 0; i < clouds.length; i++) {
      const cl = clouds[i];
      const pulse = 0.96 + 0.04 * Math.sin(now * 0.006 + cl.id);
      const rad = cl.radius * pulse;
      if (
        cl.x + rad * 1.15 < bounds.minX ||
        cl.x - rad * 1.15 > bounds.maxX ||
        cl.y + rad * 1.15 < bounds.minY ||
        cl.y - rad * 1.15 > bounds.maxY
      ) {
        continue;
      }

      const primary = resolveCachedHexRGB(cl.color, GLOW_RGB.ice);
      const accent = resolveCachedHexRGB(cl.accentColor, ACCENT_CRYO_RGB);
      const diam = rad * 2.16;
      const opMult = resolveFactionOpacity(cl.faction, allyMult, enemyMult);
      const alpha = Math.max(0.18, Math.min(0.95, 0.25 + 0.72 * cl.ratio)) * opMult;
      const phase = ((cl.id * 0.173) % 1 + 1) % 1;

      this.pushInstance(
        cl.x,
        cl.y,
        diam,
        diam,
        1,
        0,
        cl.ratio,
        9,
        primary[0],
        primary[1],
        primary[2],
        alpha,
        accent[0],
        accent[1],
        accent[2],
        phase
      );
    }
  }

  private queueBeamInstances(
    beams: readonly RenderBeam[],
    bounds: WorldBounds,
    allyMult: number,
    enemyMult: number
  ): void {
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

      const dx = bm.ex - bm.ox;
      const dy = bm.ey - bm.oy;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;

      const cos = dx / len;
      const sin = dy / len;
      const rgb = resolveCachedHexRGB(bm.color, GLOW_RGB[resolveGlowColor(bm.color)]);
      const accent = resolveCachedHexRGB(bm.accentColor, rgb);
      const thickness = Math.max(16, bm.width * 2.9);
      const quadLen = len + thickness * 0.5;
      const cx = (bm.ox + bm.ex) * 0.5;
      const cy = (bm.oy + bm.ey) * 0.5;
      const phase = (bm.piercing ? 60 : 0) + hashPhaseSeed(bm.id, i) * 10;
      const opMult = resolveFactionOpacity(bm.faction, allyMult, enemyMult);

      // Mode 8: Scrolling dual-helix harmonic plasma beam
      this.pushInstance(
        cx,
        cy,
        quadLen,
        thickness,
        cos,
        sin,
        quadLen / Math.max(1, thickness),
        8,
        rgb[0],
        rgb[1],
        rgb[2],
        0.98 * opMult,
        accent[0],
        accent[1],
        accent[2],
        phase
      );

      // Origin & impact energy flare orbs
      const flare = Math.max(36, bm.width * 3.2);
      this.pushInstance(
        bm.ox,
        bm.oy,
        flare,
        flare,
        1,
        0,
        1,
        2,
        rgb[0],
        rgb[1],
        rgb[2],
        0.92 * opMult,
        accent[0],
        accent[1],
        accent[2],
        phase
      );
      this.pushInstance(
        bm.ex,
        bm.ey,
        flare * 1.2,
        flare * 1.2,
        1,
        0,
        1,
        2,
        rgb[0],
        rgb[1],
        rgb[2],
        0.95 * opMult,
        accent[0],
        accent[1],
        accent[2],
        phase
      );
    }
  }

  private queueVortexMineInstances(
    mines: readonly RenderVortexMine[],
    now: number,
    bounds: WorldBounds,
    allyMult: number,
    enemyMult: number
  ): void {
    for (let i = 0; i < mines.length; i++) {
      const vm = mines[i];
      const rad = vm.triggered ? vm.radius : 22;
      if (
        vm.x + rad + 24 < bounds.minX ||
        vm.x - rad - 24 > bounds.maxX ||
        vm.y + rad + 24 < bounds.minY ||
        vm.y - rad - 24 > bounds.maxY
      ) {
        continue;
      }

      const rgb = resolveCachedHexRGB(vm.color, GLOW_RGB.violet);
      const accent = resolveCachedHexRGB(vm.accentColor, ACCENT_VORTEX_RGB);
      const phase = (i * 0.27) % 1;
      const opMult = resolveFactionOpacity(vm.faction, allyMult, enemyMult);

      if (vm.triggered) {
        const pulse = 0.94 + 0.06 * Math.sin(now * 0.012 + i);
        const r = rad * pulse;
        // Mode 10: Swirling inward-pulling graviton accretion singularity
        this.pushInstance(
          vm.x,
          vm.y,
          r * 2.22,
          r * 2.22,
          1,
          0,
          1,
          10,
          rgb[0],
          rgb[1],
          rgb[2],
          0.92 * opMult,
          accent[0],
          accent[1],
          accent[2],
          phase
        );
      } else {
        const pulse = 0.8 + 0.2 * Math.sin(now * 0.008 + i * 1.7);
        this.pushInstance(
          vm.x,
          vm.y,
          40 * pulse,
          40 * pulse,
          1,
          0,
          1,
          2,
          rgb[0],
          rgb[1],
          rgb[2],
          0.78 * opMult,
          accent[0],
          accent[1],
          accent[2],
          phase
        );
      }
    }
  }

  private queueWormholeInstances(
    wormholes: readonly RenderWormhole[],
    now: number,
    bounds: WorldBounds,
    allyMult: number,
    enemyMult: number
  ): void {
    for (let i = 0; i < wormholes.length; i++) {
      const wh = wormholes[i];
      const portalR = Math.max(18, wh.radius * 0.48);
      const rgb = resolveCachedHexRGB(wh.color, wh.isTow ? GLOW_RGB.amber : GLOW_RGB.cyan);
      const accent = resolveCachedHexRGB(wh.accentColor, wh.isTow ? ACCENT_TOW_RGB : ACCENT_CRYO_RGB);
      const pulse = 0.94 + 0.06 * Math.sin(now * 0.01 + i);
      const phase = (i * 0.41) % 1;
      const opMult = resolveFactionOpacity(wh.faction, allyMult, enemyMult);

      for (const [px, py] of [
        [wh.ox, wh.oy],
        [wh.ex, wh.ey],
      ]) {
        if (
          px + portalR * 2 < bounds.minX ||
          px - portalR * 2 > bounds.maxX ||
          py + portalR * 2 < bounds.minY ||
          py - portalR * 2 > bounds.maxY
        ) {
          continue;
        }
        const diam = portalR * 2.55 * pulse;
        this.pushInstance(
          px,
          py,
          diam,
          diam,
          1,
          0,
          1,
          10,
          rgb[0],
          rgb[1],
          rgb[2],
          0.96 * opMult,
          accent[0],
          accent[1],
          accent[2],
          phase
        );
      }
    }
  }

  private queueMuzzleGlowInstances(
    units: readonly RenderUnit[],
    bounds: WorldBounds,
    allyMult: number,
    enemyMult: number
  ): void {
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.isFiring && !u.muzzleFlashDot && !u.flagshipMuzzleFlash) continue;
      if (u.x < bounds.minX || u.x > bounds.maxX || u.y < bounds.minY || u.y > bounds.maxY) continue;

      const cos = Math.cos(u.angle);
      const sin = Math.sin(u.angle);
      const opMult = resolveFactionOpacity(u.faction, allyMult, enemyMult);

      const kit = resolveCosmeticKit(u.cosmeticKitId);
      const muzzleStyle = kit ? kit.fx.muzzleStyle : 0;
      const muzzleMode: VfxInstanceMode =
        muzzleStyle === 1 ? 16 : muzzleStyle === 2 ? 17 : muzzleStyle === 3 ? 18 : 2;
      const muzzleCos = muzzleStyle === 3 ? cos : 1;
      const muzzleSin = muzzleStyle === 3 ? sin : 0;

      if (u.flagshipMuzzleFlash) {
        const rgb = kit?.muzzleRgb ?? resolveCachedHexRGB(u.factionColor, GLOW_RGB.amber);
        const accentRgb = kit?.projCoreRgb ?? kit?.muzzleRgb ?? GLOW_RGB.amber;
        const mw = muzzleStyle === 3 ? 48 : 34;
        const mh = muzzleStyle === 3 ? 32 : 34;
        for (const side of [-11, 11]) {
          this.pushInstance(
            u.x + cos * 42 - sin * side,
            u.y + sin * 42 + cos * side,
            mw,
            mh,
            muzzleCos,
            muzzleSin,
            1,
            muzzleMode,
            rgb[0],
            rgb[1],
            rgb[2],
            0.95 * opMult,
            accentRgb[0],
            accentRgb[1],
            accentRgb[2]
          );
        }
      } else {
        const fallbackRgb = u.faction === 'enemy' ? GLOW_RGB.rose : GLOW_RGB.cyan;
        const rgb = kit?.muzzleRgb ?? resolveCachedHexRGB(u.factionColor, fallbackRgb);
        const accentRgb = kit?.projCoreRgb ?? kit?.muzzleRgb ?? rgb;
        const gSize = Math.max(18, u.size * 0.42);
        const mw = muzzleStyle === 3 ? gSize * 1.45 : gSize;
        const mh = muzzleStyle === 3 ? gSize * 0.95 : gSize;
        const nose = u.size * 0.46 + (muzzleStyle === 3 ? gSize * 0.18 : 0);
        this.pushInstance(
          u.x + cos * nose,
          u.y + sin * nose,
          mw,
          mh,
          muzzleCos,
          muzzleSin,
          1,
          muzzleMode,
          rgb[0],
          rgb[1],
          rgb[2],
          0.92 * opMult,
          accentRgb[0],
          accentRgb[1],
          accentRgb[2]
        );
      }
    }
  }

  private queueProjectileInstances(
    projectiles: readonly RenderProjectile[],
    bounds: WorldBounds,
    allyMult: number,
    enemyMult: number
  ): void {
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (
        p.x + 72 < bounds.minX ||
        p.x - 72 > bounds.maxX ||
        p.y + 72 < bounds.minY ||
        p.y - 72 > bounds.maxY
      ) {
        continue;
      }

      const kit = resolveCosmeticKit(p.cosmeticKitId);
      const baseRgb = resolveCachedHexRGB(p.color, GLOW_RGB[resolveGlowColor(p.color)]);
      const rgb = kit?.projGlowRgb ?? kit?.projCoreRgb ?? baseRgb;
      const vx = p.vx ?? 0;
      const vy = p.vy ?? 0;
      const spd = Math.hypot(vx, vy);
      const baseR = p.radius ?? 3;
      const phase = hashPhaseSeed(p.id, i);
      const opMult = resolveFactionOpacity(p.faction, allyMult, enemyMult);

      let mode: VfxInstanceMode = 0;
      let thickness = Math.max(12, baseR * 4.2);
      let length = thickness;
      let shiftBack = 0.36;
      let accent: readonly [number, number, number] = rgb;
      let cos = 1;
      let sin = 0;

      if (spd > 0.1) {
        cos = vx / spd;
        sin = vy / spd;
      }

      if (p.kind === 'railgun') {
        mode = 3;
        thickness = Math.max(22, baseR * 6.5);
        length = Math.max(46, spd * 2.5 + 24);
        shiftBack = 0.34;
        accent = kit?.projCoreRgb ?? resolveCachedHexRGB(p.accentColor, ACCENT_RAILGUN_RGB);
      } else if (p.kind === 'torpedo') {
        mode = 4;
        thickness = Math.max(24, baseR * 6.2);
        length = Math.max(42, spd * 1.85 + 26);
        shiftBack = 0.24;
        accent = kit?.projCoreRgb ?? resolveCachedHexRGB(p.accentColor, ACCENT_TORPEDO_RGB);
      } else if (p.kind === 'ion') {
        mode = 5;
        thickness = Math.max(24, baseR * 6.4);
        length = thickness;
        shiftBack = 0;
        accent = kit?.projCoreRgb ?? resolveCachedHexRGB(p.accentColor, ACCENT_ION_RGB);
      } else if (p.kind === 'cryo') {
        mode = 6;
        thickness = Math.max(26, baseR * 6.6);
        length = thickness;
        shiftBack = 0;
        accent = kit?.projCoreRgb ?? resolveCachedHexRGB(p.accentColor, ACCENT_CRYO_RGB);
      } else if (p.kind === 'sabotage') {
        mode = 7;
        thickness = Math.max(18, baseR * 5.0);
        length = Math.max(28, spd * 1.5 + 16);
        shiftBack = 0.28;
        accent = kit?.projCoreRgb ?? resolveCachedHexRGB(p.accentColor, ACCENT_SABOTAGE_RGB);
      } else if (p.kind === 'artillery') {
        mode = 0;
        thickness = Math.max(18, baseR * 5.2);
        length = Math.max(30, spd * 1.55 + 16);
        shiftBack = 0.32;
        accent = kit?.projCoreRgb ?? resolveCachedHexRGB(p.accentColor, ACCENT_ARTILLERY_RGB);
      } else if (p.kind === 'rotary') {
        mode = 0;
        thickness = Math.max(10, baseR * 3.4);
        length = Math.max(18, spd * 1.15 + 10);
        shiftBack = 0.34;
        accent = kit?.projCoreRgb ?? resolveCachedHexRGB(p.accentColor, ACCENT_ARTILLERY_RGB);
      } else {
        mode = 0;
        thickness = Math.max(12, baseR * 4.2);
        length = spd > 0.1 ? Math.max(thickness, spd * 1.55 + thickness * 0.7) : thickness;
        accent = kit?.projCoreRgb ?? resolveCachedHexRGB(p.accentColor, rgb);
      }

      // Apply kit v2 projectile style override (1..5) and scale
      const projScale = kit ? kit.fx.projScale : 1.0;
      const projStyle = kit ? kit.fx.projStyle : 0;
      if (projStyle > 0) {
        if (projStyle === 1) {
          mode = 11; // HyperLance
          length = Math.max(length * 1.25, thickness * 2.2);
          thickness *= 1.05;
        } else if (projStyle === 2) {
          mode = 12; // PlasmaOrb
          const orbD = Math.max(thickness * 1.25, 16);
          thickness = orbD;
          length = orbD;
          shiftBack = 0;
        } else if (projStyle === 3) {
          mode = 13; // ArcLightning
          length = Math.max(length * 1.15, thickness * 1.9);
          thickness *= 1.15;
        } else if (projStyle === 4) {
          mode = 14; // PhaseBlade
          const bladeD = Math.max(thickness * 1.35, 20);
          thickness = bladeD;
          length = bladeD;
          shiftBack = 0.08;
        } else if (projStyle === 5) {
          mode = 15; // GlitchBolt
          length = Math.max(length, thickness * 1.6);
        }
      }
      thickness *= projScale;
      length *= projScale;

      // Optional kit-customized tracer streak trailing behind moving projectiles
      const tracerLenScale = kit ? kit.fx.tracerLengthScale : 1.0;
      const tracerColor =
        kit?.tracerRgb ?? (kit && tracerLenScale > 1.05 ? (kit.projGlowRgb ?? kit.projCoreRgb) : null);
      if (tracerColor && spd > 0.5) {
        const tracerLen = Math.max(length * 1.35, spd * 2.6 + 18) * tracerLenScale;
        const tracerThick = Math.max(7, thickness * 0.55);
        this.pushInstance(
          p.x - cos * (tracerLen * 0.55),
          p.y - sin * (tracerLen * 0.55),
          tracerLen,
          tracerThick,
          cos,
          sin,
          tracerLen / Math.max(1, tracerThick),
          0,
          tracerColor[0],
          tracerColor[1],
          tracerColor[2],
          0.62 * opMult,
          tracerColor[0],
          tracerColor[1],
          tracerColor[2],
          phase
        );
      }

      const cx = shiftBack > 0 ? p.x - cos * (length - thickness) * shiftBack : p.x;
      const cy = shiftBack > 0 ? p.y - sin * (length - thickness) * shiftBack : p.y;

      this.pushInstance(
        cx,
        cy,
        length,
        thickness,
        cos,
        sin,
        length / Math.max(1, thickness),
        mode,
        rgb[0],
        rgb[1],
        rgb[2],
        0.96 * opMult,
        accent[0],
        accent[1],
        accent[2],
        phase
      );
    }
  }

  private queueVfxPoolInstances(
    vfxEngine: VfxEngine,
    bounds: WorldBounds,
    allyMult: number,
    enemyMult: number
  ): void {
    const ringMult = Math.max(allyMult, enemyMult);
    const particleMult = 0.5 * (allyMult + enemyMult);

    vfxEngine.forEachRing(bounds, (x, y, radius, width, ratio, color, kitId, useSecondary) => {
      const kit = kitId > 0 && color !== 'white' ? resolveCosmeticKit(kitId) : null;
      const primaryRgb = kit
        ? (useSecondary ? (kit.explosionSecondaryRgb ?? kit.explosionRgb) : kit.explosionRgb) ?? GLOW_RGB[color]
        : GLOW_RGB[color];
      const accentRgb = kit
        ? (useSecondary ? (kit.explosionRgb ?? primaryRgb) : (kit.explosionSecondaryRgb ?? primaryRgb))
        : primaryRgb;
      const normWidth = Math.max(0.03, Math.min(0.24, width / Math.max(8, radius)));
      this.pushInstance(
        x,
        y,
        radius * 2.35,
        radius * 2.35,
        1,
        0,
        normWidth,
        1,
        primaryRgb[0],
        primaryRgb[1],
        primaryRgb[2],
        ratio * ratio * 0.92 * ringMult,
        accentRgb[0],
        accentRgb[1],
        accentRgb[2]
      );
    });

    vfxEngine.forEachParticle(bounds, (x, y, vx, vy, drawSize, alpha, color, isStreak, kitId, useSecondary) => {
      const kit = kitId > 0 && color !== 'white' ? resolveCosmeticKit(kitId) : null;
      const primaryRgb = kit
        ? (useSecondary ? (kit.explosionSecondaryRgb ?? kit.explosionRgb) : kit.explosionRgb) ?? GLOW_RGB[color]
        : GLOW_RGB[color];
      const accentRgb = kit
        ? (useSecondary ? (kit.explosionRgb ?? primaryRgb) : (kit.explosionSecondaryRgb ?? primaryRgb))
        : primaryRgb;
      if (isStreak) {
        const spd = Math.hypot(vx, vy);
        if (spd > 8) {
          const cos = vx / spd;
          const sin = vy / spd;
          const thick = Math.max(4.0, drawSize * 0.42);
          const len = Math.max(thick, spd * 0.055 + thick);
          this.pushInstance(
            x - cos * len * 0.3,
            y - sin * len * 0.3,
            len,
            thick,
            cos,
            sin,
            len / thick,
            0,
            primaryRgb[0],
            primaryRgb[1],
            primaryRgb[2],
            alpha * 0.9 * particleMult,
            accentRgb[0],
            accentRgb[1],
            accentRgb[2]
          );
          return;
        }
      }
      this.pushInstance(
        x,
        y,
        drawSize,
        drawSize,
        1,
        0,
        1,
        2,
        primaryRgb[0],
        primaryRgb[1],
        primaryRgb[2],
        alpha * 0.88 * particleMult,
        accentRgb[0],
        accentRgb[1],
        accentRgb[2]
      );
    });
  }
}
