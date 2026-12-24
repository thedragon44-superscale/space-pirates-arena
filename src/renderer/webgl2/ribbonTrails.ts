// src/renderer/webgl2/ribbonTrails.ts
// Single-draw-call GPU tapered thruster ribbon trail renderer for WebGL2Renderer.
// Uses a zero-GC flat typed-array ring-buffer pool (128 ships x 10 nodes) with
// teleport/reset guards and linear FP16 HDR / direct sRGB fallback parity.

import type { WorldBounds } from '../viewportCamera';
import type { RenderUnit } from '../viewportRenderer';
import { createProgram } from './glUtils';
import { GLOW_RGB, resolveCachedHexRGB } from './sceneLighting';
import { resolveCosmeticTrailRgb } from './shipBatcher';
import { resolveCosmeticKit } from './cosmeticKitLut';

const MAX_TRAIL_SHIPS = 128;
const TRAIL_NODES = 10;
const MAX_NODE_AGE_SEC = 0.42;
const TELEPORT_DIST_SQ = 220 * 220;
const MIN_EMIT_DIST_SQ = 10 * 10;
const MAX_EMIT_INTERVAL_MS = 45;

const FLOATS_PER_VERTEX = 12; // worldX, worldY, tNorm, side, outerR, outerG, outerB, alpha, coreR, coreG, coreB, style
const MAX_VERTICES = MAX_TRAIL_SHIPS * (TRAIL_NODES - 1) * 6;

const RIBBON_TRAIL_VS = `#version 300 es
layout(location = 0) in vec4 a_posTSide;   // xy: worldPos, z: tNorm [0..1], w: side [-1..1]
layout(location = 1) in vec4 a_colorAlpha; // rgb: outer sRGB color, a: alpha
layout(location = 2) in vec4 a_coreStyle;  // rgb: core sRGB color, a: trailStyle (0..3)

uniform vec2 u_viewSize;
uniform vec3 u_cam; // xy: camPos, z: zoom

out float v_tNorm;
out float v_side;
out vec4 v_colorAlpha;
out vec4 v_coreStyle;

void main() {
  vec2 screenPx = (a_posTSide.xy - u_cam.xy) * u_cam.z + u_viewSize * 0.5;
  vec2 ndc = vec2(
    (screenPx.x / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenPx.y / u_viewSize.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);
  v_tNorm = a_posTSide.z;
  v_side = a_posTSide.w;
  v_colorAlpha = a_colorAlpha;
  v_coreStyle = a_coreStyle;
}
`;

const RIBBON_TRAIL_FS = `#version 300 es
precision mediump float;

in float v_tNorm;
in float v_side;
in vec4 v_colorAlpha;
in vec4 v_coreStyle;

uniform float u_linearMode;
uniform float u_time;

out vec4 outColor;

void main() {
  float across = abs(v_side);
  int style = int(floor(v_coreStyle.a + 0.5));

  float halo = exp(-across * 3.0);
  float core = smoothstep(0.38, 0.0, across);
  float tailFade = pow(clamp(1.0 - v_tNorm, 0.0, 1.0), 1.55) * smoothstep(0.0, 0.08, v_tNorm);

  // Per-kit thruster plume style modulation (0=Ion, 1=Plasma, 2=SolarFlare, 3=VoidSmoke)
  float styleMod = 1.0;
  if (style == 1) {
    // Plasma: pulsing plasma packets streaming aft
    float packets = 0.72 + 0.36 * sin(v_tNorm * 22.0 - u_time * 18.0);
    core = smoothstep(0.46, 0.0, across) * packets;
    styleMod = 0.85 + 0.25 * packets;
  } else if (style == 2) {
    // SolarFlare: turbulent roaring flame tongues
    float turb = sin(v_tNorm * 28.0 - u_time * 24.0 + v_side * 5.0) * 0.14;
    float fAcross = clamp(across + turb * v_tNorm, 0.0, 1.0);
    halo = exp(-fAcross * 2.3);
    core = smoothstep(0.42, 0.0, fAcross) * (0.85 + 0.25 * sin(v_tNorm * 34.0 - u_time * 30.0));
  } else if (style == 3) {
    // VoidSmoke: eerie hollow dark-cored wispy plume with glowing outer filaments
    float wisp = 0.65 + 0.35 * sin(v_tNorm * 16.0 - u_time * 11.0 + v_side * 6.0);
    float edgeBand = exp(-abs(across - 0.42) * 5.2) * wisp;
    halo = edgeBand * 1.15;
    core = smoothstep(0.24, 0.0, across) * 0.42 * wisp;
  }

  vec3 baseCol = v_colorAlpha.rgb;
  vec3 coreCol = v_coreStyle.rgb;
  if (u_linearMode > 0.5) {
    baseCol = pow(max(baseCol, vec3(0.0)), vec3(2.2));
    coreCol = pow(max(coreCol, vec3(0.0)), vec3(2.2));
  }

  float hdrCoreGain = u_linearMode > 0.5 ? 1.85 : 1.0;
  float hdrHaloGain = u_linearMode > 0.5 ? 1.25 : 0.92;

  vec3 col = (baseCol * halo * hdrHaloGain + coreCol * core * hdrCoreGain) * tailFade * styleMod;
  float alpha = clamp((halo * 0.82 + core * 0.65) * tailFade * styleMod * v_colorAlpha.a, 0.0, 1.0);
  if (alpha < 0.004) discard;

  outColor = vec4(col, alpha);
}
`;

interface RibbonLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
}

export class RibbonTrailBatcher {
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private prog: WebGLProgram | null = null;
  private loc: RibbonLocations | null = null;

  // Flat zero-GC node ring buffers: slot * TRAIL_NODES + ringIdx
  private readonly nodeX = new Float32Array(MAX_TRAIL_SHIPS * TRAIL_NODES);
  private readonly nodeY = new Float32Array(MAX_TRAIL_SHIPS * TRAIL_NODES);
  private readonly nodeAge = new Float32Array(MAX_TRAIL_SHIPS * TRAIL_NODES);

  // Per-slot metadata (SoA layout — zero per-ship objects)
  private readonly slotActive = new Uint8Array(MAX_TRAIL_SHIPS);
  private readonly slotHead = new Uint8Array(MAX_TRAIL_SHIPS);
  private readonly slotCount = new Uint8Array(MAX_TRAIL_SHIPS);
  private readonly slotLastX = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotLastY = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotLastEmitMs = new Float64Array(MAX_TRAIL_SHIPS);
  private readonly slotLastSeenFrame = new Uint32Array(MAX_TRAIL_SHIPS);
  private readonly slotR = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotG = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotB = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotCoreR = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotCoreG = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotCoreB = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotMaxAge = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotStyle = new Uint8Array(MAX_TRAIL_SHIPS);
  private readonly slotHalfWidth = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotSpeedNorm = new Float32Array(MAX_TRAIL_SHIPS);
  private readonly slotAlpha = new Float32Array(MAX_TRAIL_SHIPS);

  // Slot allocator: map unit.id -> slot + pre-allocated free-slot index stack
  private readonly unitToSlot = new Map<string, number>();
  private readonly slotToUnitId: (string | null)[] = new Array<string | null>(MAX_TRAIL_SHIPS).fill(null);
  private readonly freeSlots = new Int16Array(MAX_TRAIL_SHIPS);
  private freeTop = 0;

  // Batched dynamic triangle-list vertex buffer
  private readonly vertData = new Float32Array(MAX_VERTICES * FLOATS_PER_VERTEX);
  private vertCount = 0;

  private frameSeq = 0;
  private lastNow = 0;

  constructor() {
    this.resetPool();
  }

  private resetPool(): void {
    this.slotActive.fill(0);
    this.slotHead.fill(0);
    this.slotCount.fill(0);
    this.slotLastSeenFrame.fill(0);
    this.slotMaxAge.fill(MAX_NODE_AGE_SEC);
    this.slotStyle.fill(0);
    this.unitToSlot.clear();
    for (let i = 0; i < MAX_TRAIL_SHIPS; i++) {
      this.slotToUnitId[i] = null;
      this.freeSlots[i] = MAX_TRAIL_SHIPS - 1 - i;
    }
    this.freeTop = MAX_TRAIL_SHIPS;
    this.frameSeq = 0;
    this.lastNow = 0;
  }

  private allocateSlot(unitId: string): number {
    if (this.freeTop <= 0) return -1;
    const slot = this.freeSlots[--this.freeTop];
    this.slotActive[slot] = 1;
    this.slotHead[slot] = 0;
    this.slotCount[slot] = 0;
    this.slotLastEmitMs[slot] = 0;
    this.slotLastSeenFrame[slot] = this.frameSeq;
    this.slotToUnitId[slot] = unitId;
    this.unitToSlot.set(unitId, slot);
    return slot;
  }

  private releaseSlot(slot: number): void {
    const id = this.slotToUnitId[slot];
    if (id !== null) {
      this.unitToSlot.delete(id);
      this.slotToUnitId[slot] = null;
    }
    this.slotActive[slot] = 0;
    this.slotCount[slot] = 0;
    if (this.freeTop < MAX_TRAIL_SHIPS) {
      this.freeSlots[this.freeTop++] = slot;
    }
  }

  public init(gl: WebGL2RenderingContext): void {
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) {
      if (vao) gl.deleteVertexArray(vao);
      if (vbo) gl.deleteBuffer(vbo);
      return;
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertData.byteLength, gl.DYNAMIC_DRAW);

    const stride = FLOATS_PER_VERTEX * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 32);

    gl.bindVertexArray(null);

    this.vao = vao;
    this.vbo = vbo;
    this.prog = createProgram(gl, RIBBON_TRAIL_VS, RIBBON_TRAIL_FS);
    if (this.prog) {
      this.loc = {
        viewSize: gl.getUniformLocation(this.prog, 'u_viewSize'),
        cam: gl.getUniformLocation(this.prog, 'u_cam'),
        linearMode: gl.getUniformLocation(this.prog, 'u_linearMode'),
        time: gl.getUniformLocation(this.prog, 'u_time'),
      };
    }
    this.resetPool();
  }

  private pushVert(
    x: number,
    y: number,
    tNorm: number,
    side: number,
    r: number,
    g: number,
    b: number,
    a: number,
    coreR: number,
    coreG: number,
    coreB: number,
    style: number
  ): void {
    const o = this.vertCount * FLOATS_PER_VERTEX;
    const d = this.vertData;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = tNorm;
    d[o + 3] = side;
    d[o + 4] = r;
    d[o + 5] = g;
    d[o + 6] = b;
    d[o + 7] = a;
    d[o + 8] = coreR;
    d[o + 9] = coreG;
    d[o + 10] = coreB;
    d[o + 11] = style;
    this.vertCount++;
  }

  public render(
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
    if (!this.prog || !this.loc || !this.vao || !this.vbo) return;

    const dt = this.lastNow > 0 ? Math.min(Math.max((now - this.lastNow) / 1000, 0), 0.05) : 1 / 60;
    this.lastNow = now;
    this.frameSeq++;

    // 1. Age all existing active nodes first and expire stale tail nodes
    for (let slot = 0; slot < MAX_TRAIL_SHIPS; slot++) {
      if (this.slotActive[slot] === 0) continue;
      let count = this.slotCount[slot];
      const head = this.slotHead[slot];
      const base = slot * TRAIL_NODES;

      for (let k = 0; k < count; k++) {
        const ringIdx = (head - k + TRAIL_NODES) % TRAIL_NODES;
        this.nodeAge[base + ringIdx] += dt;
      }

      const maxAge = this.slotMaxAge[slot] || MAX_NODE_AGE_SEC;
      while (count > 0) {
        const tailIdx = (head - (count - 1) + TRAIL_NODES) % TRAIL_NODES;
        if (this.nodeAge[base + tailIdx] > maxAge) {
          count--;
        } else {
          break;
        }
      }
      this.slotCount[slot] = count;
    }

    // 2. Sample moving units into their ring-buffer slots
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.baseVisualPreset) continue;

      const rawSpd = Math.hypot(u.vx ?? 0, u.vy ?? 0);
      const effSpd = rawSpd * (u.thrustScale ?? 1);
      const isMoving = effSpd >= 1.2 || Boolean(u.thrustFlames);

      let slot = this.unitToSlot.get(u.id);
      if (slot === undefined) {
        if (!isMoving) continue;
        slot = this.allocateSlot(u.id);
        if (slot < 0) continue;
      }

      this.slotLastSeenFrame[slot] = this.frameSeq;

      const cos = Math.cos(u.angle);
      const sin = Math.sin(u.angle);
      const aftDist = u.size * 0.42;
      const nx = u.x - cos * aftDist;
      const ny = u.y - sin * aftDist;

      const base = slot * TRAIL_NODES;
      let count = this.slotCount[slot];
      let head = this.slotHead[slot];

      // Teleport / match-reset guard: clear history immediately on jumps > 220px
      if (count > 0) {
        const jdx = nx - this.slotLastX[slot];
        const jdy = ny - this.slotLastY[slot];
        if (jdx * jdx + jdy * jdy > TELEPORT_DIST_SQ) {
          count = 0;
          this.slotCount[slot] = 0;
        }
      }

      const kit = resolveCosmeticKit(u.cosmeticKitId);
      const cosmeticTrail =
        !kit && (u.cosmeticTrailId || u.cosmeticSkinId)
          ? resolveCosmeticTrailRgb(u.cosmeticSkinId, u.cosmeticTrailId)
          : null;
      const fallbackRgb = u.plumeColor
        ? GLOW_RGB[u.plumeColor]
        : u.faction === 'enemy'
        ? GLOW_RGB.rose
        : GLOW_RGB.cyan;
      const defaultRgb = cosmeticTrail
        ? cosmeticTrail
        : u.plumeColor
        ? fallbackRgb
        : resolveCachedHexRGB(u.factionColor, fallbackRgb);

      const outerRgb = kit?.trailOuterRgb ?? kit?.trailCoreRgb ?? defaultRgb;
      const coreRgb = kit?.trailCoreRgb ?? [
        outerRgb[0] + (1 - outerRgb[0]) * 0.58,
        outerRgb[1] + (1 - outerRgb[1]) * 0.58,
        outerRgb[2] + (1 - outerRgb[2]) * 0.58,
      ];

      this.slotR[slot] = outerRgb[0];
      this.slotG[slot] = outerRgb[1];
      this.slotB[slot] = outerRgb[2];
      this.slotCoreR[slot] = coreRgb[0];
      this.slotCoreG[slot] = coreRgb[1];
      this.slotCoreB[slot] = coreRgb[2];
      this.slotMaxAge[slot] = MAX_NODE_AGE_SEC * (kit ? kit.trailLengthScale : 1.0);
      this.slotStyle[slot] = kit ? kit.trailStyle : 0;
      this.slotHalfWidth[slot] = Math.max(4.0, u.size * 0.145) * (kit ? kit.trailWidthScale : 1.0);
      const speedClamped = Math.max(0.35, Math.min(1.15, effSpd / 7.5));
      this.slotSpeedNorm[slot] = u.thrustFlames ? Math.max(0.75, speedClamped) : speedClamped;
      this.slotAlpha[slot] = Math.min(0.95, (u.alpha ?? 1) * 0.82);

      if (isMoving) {
        if (count === 0) {
          head = 0;
          count = 1;
          this.nodeX[base] = nx;
          this.nodeY[base] = ny;
          this.nodeAge[base] = 0;
          this.slotHead[slot] = head;
          this.slotCount[slot] = count;
          this.slotLastX[slot] = nx;
          this.slotLastY[slot] = ny;
          this.slotLastEmitMs[slot] = now;
        } else if (count === 1) {
          const dx = nx - this.nodeX[base + head];
          const dy = ny - this.nodeY[base + head];
          if (dx * dx + dy * dy >= 2.25 || now - this.slotLastEmitMs[slot] >= MAX_EMIT_INTERVAL_MS) {
            head = (head + 1) % TRAIL_NODES;
            count = 2;
            this.nodeX[base + head] = nx;
            this.nodeY[base + head] = ny;
            this.nodeAge[base + head] = 0;
            this.slotHead[slot] = head;
            this.slotCount[slot] = count;
            this.slotLastEmitMs[slot] = now;
          }
          this.slotLastX[slot] = nx;
          this.slotLastY[slot] = ny;
        } else {
          // Keep head seamlessly attached to engine nozzle; advance ring when distance >= 10px or age >= 45ms
          const prevIdx = (head - 1 + TRAIL_NODES) % TRAIL_NODES;
          const dx = nx - this.nodeX[base + prevIdx];
          const dy = ny - this.nodeY[base + prevIdx];
          if (
            dx * dx + dy * dy >= MIN_EMIT_DIST_SQ ||
            now - this.slotLastEmitMs[slot] >= MAX_EMIT_INTERVAL_MS
          ) {
            head = (head + 1) % TRAIL_NODES;
            count = Math.min(TRAIL_NODES, count + 1);
            this.slotHead[slot] = head;
            this.slotCount[slot] = count;
            this.slotLastEmitMs[slot] = now;
          }
          this.nodeX[base + head] = nx;
          this.nodeY[base + head] = ny;
          this.nodeAge[base + head] = 0;
          this.slotLastX[slot] = nx;
          this.slotLastY[slot] = ny;
        }
      }
    }

    // 3. Emit batched triangle-list geometry and release expired slots
    this.vertCount = 0;
    const minX = bounds.minX;
    const maxX = bounds.maxX;
    const minY = bounds.minY;
    const maxY = bounds.maxY;

    for (let slot = 0; slot < MAX_TRAIL_SHIPS; slot++) {
      if (this.slotActive[slot] === 0) continue;

      const count = this.slotCount[slot];
      if (count === 0) {
        // Release expired slots for both destroyed units and stationary units whose tail faded out.
        // Actively moving units always emit at least 1 node in Step 2 before Step 3 executes.
        this.releaseSlot(slot);
        continue;
      }

      if (count < 2) continue;

      const head = this.slotHead[slot];
      const base = slot * TRAIL_NODES;
      const r = this.slotR[slot];
      const g = this.slotG[slot];
      const b = this.slotB[slot];
      const coreR = this.slotCoreR[slot];
      const coreG = this.slotCoreG[slot];
      const coreB = this.slotCoreB[slot];
      const style = this.slotStyle[slot];
      const maxAge = this.slotMaxAge[slot] || MAX_NODE_AGE_SEC;
      const alpha = this.slotAlpha[slot];
      const baseHalfW = this.slotHalfWidth[slot] * this.slotSpeedNorm[slot];

      let prevPx = 0;
      let prevPy = 0;
      let hasPrevPerp = false;

      for (let k = 0; k < count - 1; k++) {
        if (this.vertCount + 6 > MAX_VERTICES) break;

        const idx0 = base + ((head - k + TRAIL_NODES) % TRAIL_NODES);
        const idx1 = base + ((head - (k + 1) + TRAIL_NODES) % TRAIL_NODES);

        const x0 = this.nodeX[idx0];
        const y0 = this.nodeY[idx0];
        const x1 = this.nodeX[idx1];
        const y1 = this.nodeY[idx1];

        const dx = x1 - x0;
        const dy = y1 - y0;
        const segLen = Math.hypot(dx, dy);
        if (segLen < 0.05) continue;

        const px = -dy / segLen;
        const py = dx / segLen;

        // Smooth miter average at interior joints to prevent ribbon kinks during tight turns
        const n0x = hasPrevPerp ? prevPx : px;
        const n0y = hasPrevPerp ? prevPy : py;
        prevPx = px;
        prevPy = py;
        hasPrevPerp = true;

        // Frustum cull per segment with generous ribbon margin
        const pad = baseHalfW + 16;
        if (
          (x0 + pad < minX && x1 + pad < minX) ||
          (x0 - pad > maxX && x1 - pad > maxX) ||
          (y0 + pad < minY && y1 + pad < minY) ||
          (y0 - pad > maxY && y1 - pad > maxY)
        ) {
          continue;
        }

        const t0 = Math.min(1, Math.max(0, this.nodeAge[idx0] / maxAge));
        const t1 = Math.min(1, Math.max(0, this.nodeAge[idx1] / maxAge));
        const hw0 = baseHalfW * (1.0 - t0 * 0.85);
        const hw1 = baseHalfW * (1.0 - t1 * 0.85);

        const a0x = x0 + n0x * hw0;
        const a0y = y0 + n0y * hw0;
        const b0x = x0 - n0x * hw0;
        const b0y = y0 - n0y * hw0;

        const a1x = x1 + px * hw1;
        const a1y = y1 + py * hw1;
        const b1x = x1 - px * hw1;
        const b1y = y1 - py * hw1;

        // Triangle 1: (a0, b0, a1)
        this.pushVert(a0x, a0y, t0, 1, r, g, b, alpha, coreR, coreG, coreB, style);
        this.pushVert(b0x, b0y, t0, -1, r, g, b, alpha, coreR, coreG, coreB, style);
        this.pushVert(a1x, a1y, t1, 1, r, g, b, alpha, coreR, coreG, coreB, style);

        // Triangle 2: (b0, b1, a1)
        this.pushVert(b0x, b0y, t0, -1, r, g, b, alpha, coreR, coreG, coreB, style);
        this.pushVert(b1x, b1y, t1, -1, r, g, b, alpha, coreR, coreG, coreB, style);
        this.pushVert(a1x, a1y, t1, 1, r, g, b, alpha, coreR, coreG, coreB, style);
      }
    }

    if (this.vertCount === 0) return;

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.bindVertexArray(this.vao);
    gl.useProgram(this.prog);
    gl.uniform2f(this.loc.viewSize, w, h);
    gl.uniform3f(this.loc.cam, camX, camY, scale);
    gl.uniform1f(this.loc.linearMode, linearMode);
    if (this.loc.time !== null) {
      gl.uniform1f(this.loc.time, (now * 0.001) % 3600);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      this.vertData.subarray(0, this.vertCount * FLOATS_PER_VERTEX)
    );
    gl.drawArrays(gl.TRIANGLES, 0, this.vertCount);
  }

  public destroy(gl: WebGL2RenderingContext): void {
    if (this.vbo) gl.deleteBuffer(this.vbo);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.prog) gl.deleteProgram(this.prog);
    this.vbo = null;
    this.vao = null;
    this.prog = null;
    this.loc = null;
    this.resetPool();
  }
}
