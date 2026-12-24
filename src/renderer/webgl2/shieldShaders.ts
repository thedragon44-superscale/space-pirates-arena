// src/renderer/webgl2/shieldShaders.ts
// Single-draw-call GPU-instanced Hex-Fresnel energy shield renderer for WebGL2Renderer.
// Renders 4-quadrant feathered energy shells with procedural hex lattice, Fresnel rim glow,
// localized impact ripples, and linear FP16 HDR / direct sRGB fallback parity.

import type { WorldBounds } from '../viewportCamera';
import type { RenderUnit } from '../viewportRenderer';
import { createProgram } from './glUtils';
import { GLOW_RGB, resolveCachedHexRGB } from './sceneLighting';
import { resolveCosmeticShieldRgb } from './shipBatcher';
import { resolveCosmeticKit } from './cosmeticKitLut';

const MAX_SHIELD_INSTANCES = 512;
const FLOATS_PER_SHIELD = 24;
const IMPACT_DURATION_SEC = 0.38;

/**
 * Shared predicate between ShieldBatcher and webgl2TacticalOverlay so active shields
 * render exclusively on GPU without double-drawing 2D ctx.arc rings, while dashed
 * tactical / selection / fill rings remain intact in the 2D overlay.
 */
export function isGpuShieldRing(u: RenderUnit): boolean {
  if (!u.ring || u.ring.dashed) return false;
  return Boolean(u.ring.quadrants) || (u.shieldRatio !== undefined && u.shieldRatio > 0);
}

const SHIELD_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec4 a_posRadAngle; // xy: worldPos, z: drawRadius, w: unitAngle
layout(location = 3) in vec4 a_quadrants;   // x: front, y: starboard, z: rear, w: port
layout(location = 4) in vec4 a_colorAlpha;  // rgb: sRGB shield color, a: baseAlpha
layout(location = 5) in vec4 a_impact;      // x: impactAngleRad, y: progress [0..1], z: strength [0..1], w: phaseSeed
layout(location = 6) in vec4 a_kitParams;   // x: shieldPattern (0..3), y: hexScale, z: pulseSpeed, w: fresnelPower
layout(location = 7) in vec4 a_impactTint;  // rgb: sRGB impact ripple tint, a: hasImpactTint (0..1)

uniform vec2 u_viewSize;
uniform vec3 u_cam; // xy: camPos, z: zoom

out vec2 v_uv;
out float v_unitAngle;
out vec4 v_quadrants;
out vec4 v_colorAlpha;
out vec4 v_impact;
out vec4 v_kitParams;
out vec4 v_impactTint;

void main() {
  vec2 world = a_posRadAngle.xy + a_pos * (a_posRadAngle.z * 2.0);
  vec2 screenPx = (world - u_cam.xy) * u_cam.z + u_viewSize * 0.5;
  vec2 ndc = vec2(
    (screenPx.x / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenPx.y / u_viewSize.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);
  v_uv = a_uv;
  v_unitAngle = a_posRadAngle.w;
  v_quadrants = a_quadrants;
  v_colorAlpha = a_colorAlpha;
  v_impact = a_impact;
  v_kitParams = a_kitParams;
  v_impactTint = a_impactTint;
}
`;

const SHIELD_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
in float v_unitAngle;
in vec4 v_quadrants;  // x: front, y: starboard, z: rear, w: port
in vec4 v_colorAlpha; // rgb: faction-locked sRGB color, a: baseAlpha
in vec4 v_impact;     // x: impactAngle, y: progress, z: strength, w: phaseSeed
in vec4 v_kitParams;  // x: pattern (0..3), y: hexScale, z: pulseSpeed, w: fresnelPower
in vec4 v_impactTint; // rgb: impact ripple tint, a: hasTint

uniform float u_time;
uniform float u_linearMode;

out vec4 outColor;

const float PI = 3.14159265;
const float TWO_PI = 6.2831853;
const float Q45 = 0.78539816;
const float Q135 = 2.35619449;
const float FEATHER = 0.12;

// Fast 2D hexagonal grid edge distance: returns 0 at hex border, ~0.5 at cell center.
float hexEdgeDist(vec2 uv) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec2 h = s * 0.5;
  vec2 a = mod(uv, s) - h;
  vec2 b = mod(uv - h, s) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  vec2 ag = abs(gv);
  float d = max(ag.x, dot(ag, vec2(0.5, 0.8660254)));
  return 0.5 - d;
}

vec2 voronoiHash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

// Fast 3x3 Voronoi lattice edge metric: returns 0 at cell boundary
float voronoiEdgeDist(vec2 uv) {
  vec2 n = floor(uv);
  vec2 f = fract(uv);
  float md1 = 8.0;
  float md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = voronoiHash(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md1) {
        md2 = md1;
        md1 = d;
      } else if (d < md2) {
        md2 = d;
      }
    }
  }
  return sqrt(md2) - sqrt(md1);
}

float wrapAngle(float a) {
  return mod(a + PI, TWO_PI) - PI;
}

void main() {
  vec2 p = v_uv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  // 1. 4-Quadrant feathered visibility mask aligned to unit heading
  float worldAng = atan(p.y, p.x);
  float relA = wrapAngle(worldAng - v_unitAngle);
  float absA = abs(relA);

  float wFront = 1.0 - smoothstep(Q45 - FEATHER, Q45 + FEATHER, absA);
  float wRear = smoothstep(Q135 - FEATHER, Q135 + FEATHER, absA);
  float wSide = clamp(1.0 - wFront - wRear, 0.0, 1.0);
  float wStarboard = wSide * smoothstep(-FEATHER, FEATHER, relA);
  float wPort = wSide * (1.0 - smoothstep(-FEATHER, FEATHER, relA));

  float quadWeight = clamp(
    wFront * v_quadrants.x +
    wStarboard * v_quadrants.y +
    wRear * v_quadrants.z +
    wPort * v_quadrants.w,
    0.0,
    1.0
  );
  if (quadWeight < 0.01) discard;

  // 2. Kit-Customizable Procedural Shield Pattern (0=HexGrid, 1=SmoothBubble, 2=VoronoiLattice, 3=TechRings)
  int patternMode = int(floor(v_kitParams.x + 0.5));
  float hexScale = max(0.2, v_kitParams.y);
  float pulseSpeed = max(0.0, v_kitParams.z);
  float fresnelPow = clamp(v_kitParams.w, 0.25, 8.0);

  float phase = v_impact.w;
  float spin = u_time * (0.14 * max(pulseSpeed, 0.15)) + phase * TWO_PI;
  float cs = cos(spin);
  float sn = sin(spin);
  vec2 rotP = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
  float shellBand = smoothstep(0.42, 0.90, r) * smoothstep(1.0, 0.88, r);
  float shimmer = 0.84 + 0.16 * sin(u_time * 3.4 * pulseSpeed + worldAng * 3.0 + phase * TWO_PI);

  float patternLine = 0.0;
  if (patternMode == 0) {
    // 0: HexGrid
    float edgeD = hexEdgeDist(rotP * (6.5 * hexScale));
    patternLine = 1.0 - smoothstep(0.025, 0.11, edgeD);
  } else if (patternMode == 1) {
    // 1: SmoothBubble (subtle iridescent energy wave, no hard cells)
    float wave = 0.5 + 0.5 * sin(r * 14.0 * hexScale - u_time * 3.2 * pulseSpeed + phase * TWO_PI);
    patternLine = wave * 0.42;
  } else if (patternMode == 2) {
    // 2: VoronoiLattice
    float vEdge = voronoiEdgeDist(rotP * (4.2 * hexScale));
    patternLine = 1.0 - smoothstep(0.03, 0.14, vEdge);
  } else {
    // 3: TechRings (concentric segmented telemetry rings + radial ticks)
    float rings = 1.0 - smoothstep(0.06, 0.16, abs(fract(r * 5.0 * hexScale - u_time * 0.35 * pulseSpeed) - 0.5));
    float segs = step(0.18, fract((worldAng / TWO_PI) * 12.0 * hexScale + phase));
    patternLine = rings * (0.35 + 0.65 * segs);
  }
  float hexMask = patternLine * shellBand * shimmer;

  // 3. Crisp Fresnel Edge Rim (modulated by kit fresnelPower) + Soft Outer Halo + Interior Shell Wash
  float fresnelSharp = clamp(fresnelPow / 2.4, 0.35, 2.5);
  float rimCore = exp(-abs(r - 0.86) * (24.0 * fresnelSharp));
  float rimGlow = exp(-abs(r - 0.86) * (8.5 * sqrt(fresnelSharp))) * 0.42;
  float outerFalloff = smoothstep(1.0, 0.86, r);
  float interiorWash = pow(clamp(smoothstep(0.28, 0.86, r), 0.0, 1.0), fresnelPow * 0.55) * 0.14 * outerFalloff;

  // 4. Localized Impact Ripple Wave expanding from exact rim hit point
  float impactStrength = v_impact.z;
  float rippleEnergy = 0.0;
  float rippleHexBoost = 0.0;
  if (impactStrength > 0.001) {
    float impAng = v_impact.x;
    float prog = v_impact.y;
    vec2 hitPt = vec2(cos(impAng), sin(impAng)) * 0.86;
    float dHit = length(p - hitPt);
    float waveFront = exp(-abs(dHit - prog * 1.45) * 18.0);
    float hitFlash = exp(-dHit * 5.2) * (1.0 - prog);
    rippleEnergy = (waveFront * 0.95 + hitFlash * 1.15) * impactStrength * outerFalloff;
    rippleHexBoost = (waveFront * 1.25 + hitFlash * 0.85) * max(patternLine, 0.35) * impactStrength * smoothstep(1.0, 0.84, r);
  }

  // 5. Linear / Direct-sRGB HDR Color Output (resting RGB strictly locked to faction IFF!)
  vec3 baseCol = v_colorAlpha.rgb;
  vec3 impactCol = v_impactTint.rgb;
  if (u_linearMode > 0.5) {
    baseCol = pow(max(baseCol, vec3(0.0)), vec3(2.2));
    impactCol = pow(max(impactCol, vec3(0.0)), vec3(2.2));
  }
  float hdrGain = u_linearMode > 0.5 ? 2.4 : 1.0;

  vec3 hotWhite = mix(baseCol, vec3(1.0), 0.65);
  vec3 rippleFlashCol = mix(hotWhite, mix(impactCol, vec3(1.0), 0.28), v_impactTint.a);
  float baseIntensity = (rimCore * 0.95 + rimGlow + hexMask * 0.52 + interiorWash);
  vec3 col = baseCol * baseIntensity * (u_linearMode > 0.5 ? 1.45 : 1.0)
           + hotWhite * (rimCore * 0.32)
           + rippleFlashCol * ((rippleEnergy + rippleHexBoost) * hdrGain);

  float alpha = clamp(
    (rimCore * 0.92 + rimGlow * 0.72 + hexMask * 0.55 + interiorWash + rippleEnergy * 0.95 + rippleHexBoost * 0.75)
      * quadWeight * v_colorAlpha.a,
    0.0,
    1.0
  );
  if (alpha < 0.004) discard;

  outColor = vec4(col, alpha);
}
`;

interface ShieldImpactState {
  lastShieldSum: number;
  lastFront: number;
  lastStarboard: number;
  lastRear: number;
  lastPort: number;
  impactAngle: number;
  impactTimer: number;
  lastSeenFrame: number;
}

interface ShieldLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
}

function hashUnitSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

export class ShieldBatcher {
  private vao: WebGLVertexArrayObject | null = null;
  private instVBO: WebGLBuffer | null = null;
  private prog: WebGLProgram | null = null;
  private loc: ShieldLocations | null = null;

  private readonly instData = new Float32Array(MAX_SHIELD_INSTANCES * FLOATS_PER_SHIELD);
  private instCount = 0;

  private readonly impactStates = new Map<string, ShieldImpactState>();
  private frameSeq = 0;
  private lastNow = 0;

  public init(gl: WebGL2RenderingContext, quadVBO: WebGLBuffer | null): void {
    if (!quadVBO) return;

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) {
      if (vao) gl.deleteVertexArray(vao);
      if (vbo) gl.deleteBuffer(vbo);
      return;
    }

    gl.bindVertexArray(vao);

    // Per-vertex unit quad attributes (divisor 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

    // Per-instance shield attributes (divisor 1, 64-byte stride)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);

    const stride = FLOATS_PER_SHIELD * 4;
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(3, 1);

    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, 32);
    gl.vertexAttribDivisor(4, 1);

    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, stride, 48);
    gl.vertexAttribDivisor(5, 1);

    gl.enableVertexAttribArray(6);
    gl.vertexAttribPointer(6, 4, gl.FLOAT, false, stride, 64);
    gl.vertexAttribDivisor(6, 1);

    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 4, gl.FLOAT, false, stride, 80);
    gl.vertexAttribDivisor(7, 1);

    gl.bindVertexArray(null);

    this.vao = vao;
    this.instVBO = vbo;
    this.prog = createProgram(gl, SHIELD_VS, SHIELD_FS);
    if (this.prog) {
      this.loc = {
        viewSize: gl.getUniformLocation(this.prog, 'u_viewSize'),
        cam: gl.getUniformLocation(this.prog, 'u_cam'),
        time: gl.getUniformLocation(this.prog, 'u_time'),
        linearMode: gl.getUniformLocation(this.prog, 'u_linearMode'),
      };
    }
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
    if (!this.prog || !this.loc || !this.vao || !this.instVBO) return;

    const dt = this.lastNow > 0 ? Math.min(Math.max((now - this.lastNow) / 1000, 0), 0.05) : 1 / 60;
    this.lastNow = now;
    this.frameSeq++;
    this.instCount = 0;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];

      // Determine shield source & quadrant weights
      let radius = 0;
      let qFront = 0;
      let qStarboard = 0;
      let qRear = 0;
      let qPort = 0;
      let rCol = GLOW_RGB.cyan[0];
      let gCol = GLOW_RGB.cyan[1];
      let bCol = GLOW_RGB.cyan[2];
      let baseAlpha = 0.85;
      let shieldSum = -1;

      const kit = resolveCosmeticKit(u.cosmeticKitId);
      const arcs = u.shieldArcs;
      if (arcs && (arcs.front > 0 || arcs.starboard > 0 || arcs.rear > 0 || arcs.port > 0)) {
        radius = arcs.radius;
        qFront = Math.min(1, Math.max(0, arcs.front));
        qStarboard = Math.min(1, Math.max(0, arcs.starboard));
        qRear = Math.min(1, Math.max(0, arcs.rear));
        qPort = Math.min(1, Math.max(0, arcs.port));
        shieldSum = qFront + qStarboard + qRear + qPort;
        // Faction-Locked Shield IFF: resting RGB strictly locked to u.factionColor when a pilot kit is active.
        const cosShield =
          !kit && (u.cosmeticShieldId || u.cosmeticSkinId)
            ? resolveCosmeticShieldRgb(u.cosmeticSkinId, u.cosmeticShieldId)
            : null;
        const rgb = cosShield ?? resolveCachedHexRGB(u.factionColor, GLOW_RGB.cyan);
        rCol = rgb[0];
        gCol = rgb[1];
        bCol = rgb[2];
        baseAlpha = 0.88 * (u.alpha ?? 1);
      } else if (isGpuShieldRing(u)) {
        const ring = u.ring!;
        radius = ring.radius;
        const q = ring.quadrants;
        if (q) {
          qFront = q.front ? 1 : 0;
          qStarboard = q.starboard ? 1 : 0;
          qRear = q.rear ? 1 : 0;
          qPort = q.port ? 1 : 0;
        } else {
          qFront = 1;
          qStarboard = 1;
          qRear = 1;
          qPort = 1;
        }
        shieldSum = u.shieldRatio ?? -1;
        // Faction-Locked Shield IFF: resting RGB strictly locked to u.factionColor / ring stroke.
        const cosShield =
          !kit && (u.cosmeticShieldId || u.cosmeticSkinId)
            ? resolveCosmeticShieldRgb(u.cosmeticSkinId, u.cosmeticShieldId)
            : null;
        const rgb = cosShield ?? resolveCachedHexRGB(u.factionColor || ring.strokeColor, GLOW_RGB.cyan);
        rCol = rgb[0];
        gCol = rgb[1];
        bCol = rgb[2];
        baseAlpha = (ring.strokeAlpha ?? 0.85) * (u.alpha ?? 1);
      }

      // Update zero-GC impact ripple tracker (even for units briefly offscreen)
      let state = this.impactStates.get(u.id);
      if (state) {
        if (state.impactTimer > 0) {
          state.impactTimer = Math.max(0, state.impactTimer - dt);
        }
        if (state.lastShieldSum >= 0 && shieldSum >= 0 && state.lastShieldSum - shieldSum > 0.01) {
          state.impactTimer = IMPACT_DURATION_SEC;
          const seed = hashUnitSeed(u.id);
          const jitter = (((seed * 7.31 + this.frameSeq * 0.6180339) % 1) - 0.5) * 1.1;
          if (arcs) {
            // Bias impact angle toward the quadrant that absorbed the hit
            const df = state.lastFront - qFront;
            const ds = state.lastStarboard - qStarboard;
            const dr = state.lastRear - qRear;
            const dp = state.lastPort - qPort;
            if (df >= ds && df >= dr && df >= dp && df > 0.005) {
              state.impactAngle = u.angle + jitter * 0.65;
            } else if (ds >= dr && ds >= dp && ds > 0.005) {
              state.impactAngle = u.angle + Math.PI * 0.5 + jitter * 0.65;
            } else if (dr >= dp && dr > 0.005) {
              state.impactAngle = u.angle + Math.PI + jitter * 0.65;
            } else if (dp > 0.005) {
              state.impactAngle = u.angle - Math.PI * 0.5 + jitter * 0.65;
            } else {
              state.impactAngle = u.angle + jitter * 2.2;
            }
          } else {
            state.impactAngle = u.angle + jitter * 2.4;
          }
        }
        state.lastShieldSum = shieldSum;
        state.lastFront = qFront;
        state.lastStarboard = qStarboard;
        state.lastRear = qRear;
        state.lastPort = qPort;
        state.lastSeenFrame = this.frameSeq;
      } else if (radius > 0 || shieldSum >= 0) {
        state = {
          lastShieldSum: shieldSum,
          lastFront: qFront,
          lastStarboard: qStarboard,
          lastRear: qRear,
          lastPort: qPort,
          impactAngle: u.angle,
          impactTimer: 0,
          lastSeenFrame: this.frameSeq,
        };
        this.impactStates.set(u.id, state);
      }

      if (radius <= 0 || this.instCount >= MAX_SHIELD_INSTANCES) continue;
      if (qFront <= 0 && qStarboard <= 0 && qRear <= 0 && qPort <= 0) continue;

      const drawRadius = radius * 1.18;
      if (
        u.x + drawRadius < bounds.minX ||
        u.x - drawRadius > bounds.maxX ||
        u.y + drawRadius < bounds.minY ||
        u.y - drawRadius > bounds.maxY
      ) {
        continue;
      }

      const impactTimer = state ? state.impactTimer : 0;
      const impactStrength = impactTimer > 0 ? Math.min(1, impactTimer / IMPACT_DURATION_SEC) : 0;
      const impactProgress = impactTimer > 0 ? 1 - impactStrength : 0;
      const impactAngle = state ? state.impactAngle : u.angle;
      const phaseSeed = hashUnitSeed(u.id);

      const o = this.instCount * FLOATS_PER_SHIELD;
      const d = this.instData;
      d[o] = u.x;
      d[o + 1] = u.y;
      d[o + 2] = drawRadius;
      d[o + 3] = u.angle;
      d[o + 4] = qFront;
      d[o + 5] = qStarboard;
      d[o + 6] = qRear;
      d[o + 7] = qPort;
      d[o + 8] = rCol;
      d[o + 9] = gCol;
      d[o + 10] = bCol;
      d[o + 11] = baseAlpha;
      d[o + 12] = impactAngle;
      d[o + 13] = impactProgress;
      d[o + 14] = impactStrength;
      d[o + 15] = phaseSeed;
      d[o + 16] = kit ? kit.shieldPattern : 0;
      d[o + 17] = kit ? kit.shieldHexScale : 1.0;
      d[o + 18] = kit ? kit.shieldPulseSpeed : 1.0;
      d[o + 19] = kit ? kit.shieldFresnelPower : 2.4;
      if (kit?.shieldImpactRgb) {
        d[o + 20] = kit.shieldImpactRgb[0];
        d[o + 21] = kit.shieldImpactRgb[1];
        d[o + 22] = kit.shieldImpactRgb[2];
        d[o + 23] = 1.0;
      } else {
        d[o + 20] = 1.0;
        d[o + 21] = 1.0;
        d[o + 22] = 1.0;
        d[o + 23] = 0.0;
      }
      this.instCount++;
    }

    // Prune stale unit entries periodically without per-frame churn
    if (this.impactStates.size > units.length + 16) {
      for (const [id, st] of this.impactStates) {
        if (st.lastSeenFrame !== this.frameSeq) {
          this.impactStates.delete(id);
        }
      }
    }

    if (this.instCount === 0) return;

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.bindVertexArray(this.vao);
    gl.useProgram(this.prog);
    gl.uniform2f(this.loc.viewSize, w, h);
    gl.uniform3f(this.loc.cam, camX, camY, scale);
    gl.uniform1f(this.loc.time, (now * 0.001) % 3600);
    gl.uniform1f(this.loc.linearMode, linearMode);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      this.instData.subarray(0, this.instCount * FLOATS_PER_SHIELD)
    );
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.instCount);
  }

  public destroy(gl: WebGL2RenderingContext): void {
    if (this.instVBO) gl.deleteBuffer(this.instVBO);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.prog) gl.deleteProgram(this.prog);
    this.instVBO = null;
    this.vao = null;
    this.prog = null;
    this.loc = null;
    this.impactStates.clear();
    this.frameSeq = 0;
    this.lastNow = 0;
  }
}
