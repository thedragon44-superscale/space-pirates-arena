// src/renderer/webgl2/shieldShaders.ts
// Single-draw-call GPU-instanced Hex-Fresnel energy shield renderer for WebGL2Renderer.
// Renders 4-quadrant feathered energy shells with procedural hex lattice, Fresnel rim glow,
// localized impact ripples, and linear FP16 HDR / direct sRGB fallback parity.

import type { WorldBounds } from '../viewportCamera';
import type { RenderUnit } from '../viewportRenderer';
import { createProgram } from './glUtils';
import { GLOW_RGB, resolveCachedHexRGB } from './sceneLighting';
import { resolveCosmeticShieldRgb } from './shipBatcher';
import {
  getCosmeticCatalogVersion,
  resolveCosmeticKit,
  resolveKitShieldCrestAssetKey,
} from './cosmeticKitLut';
import type { CrestAtlas2DArray } from './crestAtlas';

const MAX_SHIELD_INSTANCES = 512;
const FLOATS_PER_SHIELD = 40;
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
layout(location = 6) in vec4 a_kitParams;   // x: shieldPattern (0..9), y: hexScale, z: pulseSpeed, w: fresnelPower
layout(location = 7) in vec4 a_impactTint;  // rgb: sRGB impact ripple tint, a: hasImpactTint (0..1)
layout(location = 8) in vec4 a_extShield;   // x: opacity, y: rimThickness, z: rotSpeed, w: impactStyle (0..2)
layout(location = 9) in vec4 a_crestMeta;   // x: crestLayer, y: crestMode (0..4), z: crestColorMode (0..2), w: crestAngleRad
layout(location = 10) in vec4 a_crestVis;   // x: crestScale, y: crestOpacity, z: crestScanlines, w: reserved
layout(location = 11) in vec4 a_emissive;   // rgb: sRGB kit emissive color, a: hasEmissive (0..1)

uniform vec2 u_viewSize;
uniform vec3 u_cam; // xy: camPos, z: zoom

out vec2 v_uv;
out float v_unitAngle;
out vec4 v_quadrants;
out vec4 v_colorAlpha;
out vec4 v_impact;
out vec4 v_kitParams;
out vec4 v_impactTint;
out vec4 v_extShield;
out vec4 v_crestMeta;
out vec4 v_crestVis;
out vec4 v_emissive;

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
  v_extShield = a_extShield;
  v_crestMeta = a_crestMeta;
  v_crestVis = a_crestVis;
  v_emissive = a_emissive;
}
`;

const SHIELD_FS = `#version 300 es
precision mediump float;
precision mediump sampler2DArray;

in vec2 v_uv;
in float v_unitAngle;
in vec4 v_quadrants;  // x: front, y: starboard, z: rear, w: port
in vec4 v_colorAlpha; // rgb: faction-locked sRGB color, a: baseAlpha
in vec4 v_impact;     // x: impactAngle, y: progress, z: strength, w: phaseSeed
in vec4 v_kitParams;  // x: pattern (0..9), y: hexScale, z: pulseSpeed, w: fresnelPower
in vec4 v_impactTint; // rgb: impact ripple tint, a: hasTint
in vec4 v_extShield;  // x: opacity, y: rimThickness, z: rotSpeed, w: impactStyle (0..2)
in vec4 v_crestMeta;  // x: layer, y: mode (0..4), z: colorMode (0..2), w: angleRad
in vec4 v_crestVis;   // x: scale, y: opacity, z: scanlines, w: reserved
in vec4 v_emissive;   // rgb: kit emissive sRGB, a: hasEmissive

uniform float u_time;
uniform float u_linearMode;
uniform sampler2DArray u_crestArr;

out vec4 outColor;

const float PI = 3.14159265;
const float HALF_PI = 1.57079633;
const float TWO_PI = 6.2831853;
const float Q45 = 0.78539816;
const float Q135 = 2.35619449;
const float FEATHER = 0.12;

vec2 rot2(vec2 v, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
}

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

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

vec4 sampleCrestQuad(vec2 localPos, float scale, float layer) {
  vec2 uv = (localPos / max(scale, 0.12)) * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return vec4(0.0);
  }
  float edgeMask = smoothstep(0.0, 0.03, uv.x) * smoothstep(1.0, 0.97, uv.x)
                 * smoothstep(0.0, 0.03, uv.y) * smoothstep(1.0, 0.97, uv.y);
  vec4 tex = texture(u_crestArr, vec3(uv, layer));
  tex.a *= edgeMask;
  return tex;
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

  // 2. Kit-Customizable Procedural Shield Pattern (0..9)
  int patternMode = int(floor(v_kitParams.x + 0.5));
  float hexScale = max(0.2, v_kitParams.y);
  float pulseSpeed = max(0.0, v_kitParams.z);
  float fresnelPow = clamp(v_kitParams.w, 0.25, 8.0);
  float shieldOpacity = clamp(v_extShield.x, 0.05, 2.0);
  float rimThickness = clamp(v_extShield.y, 0.3, 3.0);
  float rotSpeed = clamp(v_extShield.z, -5.0, 5.0);
  int impactStyle = int(floor(v_extShield.w + 0.5));

  float phase = v_impact.w;
  float spin = u_time * (0.14 * max(pulseSpeed, 0.15)) * rotSpeed + phase * TWO_PI;
  vec2 rotP = rot2(p, spin);
  float shellBand = smoothstep(0.42, 0.90, r) * smoothstep(1.0, 0.88, r);
  float shimmer = 0.84 + 0.16 * sin(u_time * 3.4 * pulseSpeed + worldAng * 3.0 + phase * TWO_PI);

  float patternLine = 0.0;
  if (patternMode == 0) {
    // 0: HexGrid
    float edgeD = hexEdgeDist(rotP * (6.5 * hexScale));
    patternLine = 1.0 - smoothstep(0.025, 0.11, edgeD);
  } else if (patternMode == 1) {
    // 1: SmoothBubble
    float wave = 0.5 + 0.5 * sin(r * 14.0 * hexScale - u_time * 3.2 * pulseSpeed + phase * TWO_PI);
    patternLine = wave * 0.42;
  } else if (patternMode == 2) {
    // 2: VoronoiLattice
    float vEdge = voronoiEdgeDist(rotP * (4.2 * hexScale));
    patternLine = 1.0 - smoothstep(0.03, 0.14, vEdge);
  } else if (patternMode == 3) {
    // 3: TechRings
    float rings = 1.0 - smoothstep(0.06, 0.16, abs(fract(r * 5.0 * hexScale - u_time * 0.35 * pulseSpeed) - 0.5));
    float segs = step(0.18, fract((worldAng / TWO_PI) * 12.0 * hexScale + phase));
    patternLine = rings * (0.35 + 0.65 * segs);
  } else if (patternMode == 4) {
    // 4: HoneycombPulse (pulsing hex cell cores + crisper webbing)
    vec2 huv = rotP * (5.8 * hexScale);
    float edgeD = hexEdgeDist(huv);
    float border = 1.0 - smoothstep(0.02, 0.09, edgeD);
    float cellPulse = 0.5 + 0.5 * sin(u_time * 4.0 * pulseSpeed + floor(huv.x) * 1.7 + floor(huv.y) * 2.3 + phase * TWO_PI);
    float core = smoothstep(0.14, 0.38, edgeD) * (0.25 + 0.55 * cellPulse);
    patternLine = clamp(border * 0.9 + core * 0.55, 0.0, 1.0);
  } else if (patternMode == 5) {
    // 5: TriLattice (3-axis isometric triangular grid)
    vec2 tuv = rotP * (6.8 * hexScale);
    float l1 = abs(fract(tuv.x) - 0.5);
    float l2 = abs(fract(tuv.x * 0.5 + tuv.y * 0.8660254) - 0.5);
    float l3 = abs(fract(tuv.x * 0.5 - tuv.y * 0.8660254) - 0.5);
    float dMin = min(l1, min(l2, l3));
    patternLine = 1.0 - smoothstep(0.025, 0.095, dMin);
  } else if (patternMode == 6) {
    // 6: DragonScale (staggered scalloped armor arcs)
    vec2 suv = rotP * (6.2 * hexScale);
    float rowIdx = floor(suv.y);
    suv.x += mod(rowIdx, 2.0) * 0.5;
    vec2 sf = fract(suv) - vec2(0.5, 0.0);
    float dArc = abs(length(sf) - 0.52);
    float dUpper = abs(length(sf - vec2(0.0, 1.0)) - 0.52);
    patternLine = (1.0 - smoothstep(0.03, 0.11, min(dArc, dUpper))) * 0.92;
  } else if (patternMode == 7) {
    // 7: CircuitGrid (orthogonal traces + pulsing node vias)
    vec2 cuv = rotP * (6.0 * hexScale);
    vec2 cid = floor(cuv);
    vec2 cf = fract(cuv) - 0.5;
    float h = hash21(cid);
    float trace = h > 0.5
      ? (1.0 - smoothstep(0.03, 0.08, abs(cf.x)))
      : (1.0 - smoothstep(0.03, 0.08, abs(cf.y)));
    float via = (1.0 - smoothstep(0.09, 0.16, length(cf))) * (0.4 + 0.6 * sin(u_time * 5.0 * pulseSpeed + h * TWO_PI));
    patternLine = clamp(trace * 0.72 + via * 0.9, 0.0, 1.0);
  } else if (patternMode == 8) {
    // 8: StarLattice (8-point overlapping diamond star weave)
    vec2 p1 = rotP * (5.6 * hexScale);
    vec2 p2 = rot2(p1, Q45);
    float g1 = min(abs(fract(p1.x) - 0.5), abs(fract(p1.y) - 0.5));
    float g2 = min(abs(fract(p2.x) - 0.5), abs(fract(p2.y) - 0.5));
    float l1 = 1.0 - smoothstep(0.02, 0.075, g1);
    float l2 = 1.0 - smoothstep(0.02, 0.075, g2);
    patternLine = clamp(max(l1, l2) * 0.85 + l1 * l2 * 0.45, 0.0, 1.0);
  } else {
    // 9: GlitchMatrix (quantized scan bands + phase-jittered micro tears)
    float tStep = floor(u_time * (6.0 * max(pulseSpeed, 0.25)));
    float rowY = floor(p.y * 16.0 * hexScale);
    float rowRand = hash21(vec2(rowY, tStep));
    float tear = (rowRand - 0.5) * 0.25 * step(0.68, rowRand);
    vec2 gp = vec2(p.x + tear, p.y) * (8.0 * hexScale);
    float block = hash21(floor(gp) + vec2(tStep * 0.37, 0.0));
    float scan = 0.5 + 0.5 * sin(p.y * 52.0 * hexScale - u_time * 9.0 * pulseSpeed);
    patternLine = clamp(step(0.62, block) * 0.75 + scan * 0.28, 0.0, 1.0);
  }
  float hexMask = patternLine * shellBand * shimmer;

  // 3. Crisp Fresnel Edge Rim (modulated by kit fresnelPower & shieldRimThickness) + Halo + Interior Wash
  float fresnelSharp = clamp(fresnelPow / 2.4, 0.35, 2.5);
  float rimInvWidth = 1.0 / rimThickness;
  float rimCore = exp(-abs(r - 0.86) * (24.0 * fresnelSharp * rimInvWidth));
  float rimGlow = exp(-abs(r - 0.86) * (8.5 * sqrt(fresnelSharp) * sqrt(rimInvWidth))) * 0.42;
  float outerFalloff = smoothstep(1.0, 0.86, r);
  float interiorWash = pow(clamp(smoothstep(0.28, 0.86, r), 0.0, 1.0), fresnelPow * 0.55) * 0.14 * outerFalloff;

  // 4. Localized Impact Waveform (0=Ring, 1=HexShatter, 2=ElectricArc)
  float impactStrength = v_impact.z;
  float rippleEnergy = 0.0;
  float rippleHexBoost = 0.0;
  if (impactStrength > 0.001) {
    float impAng = v_impact.x;
    float prog = v_impact.y;
    vec2 hitPt = vec2(cos(impAng), sin(impAng)) * 0.86;
    float dHit = length(p - hitPt);
    float hitFlash = exp(-dHit * 5.2) * (1.0 - prog);

    if (impactStyle == 1) {
      // 1: HexShatter — cellular fractured burst radiating outward
      float hCell = hexEdgeDist(rotP * (7.5 * hexScale));
      float shardBorder = 1.0 - smoothstep(0.015, 0.09, hCell);
      float burstRing = exp(-abs(dHit - prog * 1.25) * 10.0) + exp(-dHit * 3.2) * (1.0 - prog);
      float cellNoise = hash21(floor(rotP * (7.5 * hexScale)));
      float shatterMask = step(prog * 0.75, cellNoise + 0.35);
      rippleEnergy = (hitFlash * 1.15 + burstRing * shatterMask * 0.55) * impactStrength * outerFalloff;
      rippleHexBoost = (burstRing * shardBorder * 1.85 + hitFlash * 0.7) * impactStrength * smoothstep(1.0, 0.84, r);
    } else if (impactStyle == 2) {
      // 2: ElectricArc — crackling plasma bolts along the rim & outward
      float angDelta = abs(wrapAngle(worldAng - impAng));
      float arcReach = prog * 2.2 + 0.35;
      float arcEnv = smoothstep(arcReach, 0.0, angDelta) * exp(-abs(r - 0.86) * 14.0);
      float boltJitter = sin(worldAng * 26.0 + u_time * 38.0 + phase * 12.0)
                       * sin(r * 34.0 - u_time * 24.0);
      float bolt = smoothstep(0.35, 0.92, abs(boltJitter));
      float radialBolt = exp(-dHit * 3.8) * smoothstep(0.45, 0.95, abs(sin(atan(p.y - hitPt.y, p.x - hitPt.x) * 9.0 + u_time * 30.0)));
      rippleEnergy = (hitFlash * 1.1 + (arcEnv * bolt * 1.45 + radialBolt * 0.95) * (1.0 - prog * 0.6)) * impactStrength * outerFalloff;
      rippleHexBoost = (arcEnv * 0.9 + radialBolt * 0.8) * max(patternLine, 0.4) * impactStrength * smoothstep(1.0, 0.84, r);
    } else {
      // 0: Classic expanding Ring wave
      float waveFront = exp(-abs(dHit - prog * 1.45) * 18.0);
      rippleEnergy = (waveFront * 0.95 + hitFlash * 1.15) * impactStrength * outerFalloff;
      rippleHexBoost = (waveFront * 1.25 + hitFlash * 0.85) * max(patternLine, 0.35) * impactStrength * smoothstep(1.0, 0.84, r);
    }
  }

  // 5. Linear / Direct-sRGB HDR Color Output (resting RGB strictly locked to faction IFF!)
  vec3 baseCol = v_colorAlpha.rgb;
  vec3 impactCol = v_impactTint.rgb;
  vec3 emissiveCol = v_emissive.rgb;
  if (u_linearMode > 0.5) {
    baseCol = pow(max(baseCol, vec3(0.0)), vec3(2.2));
    impactCol = pow(max(impactCol, vec3(0.0)), vec3(2.2));
    emissiveCol = pow(max(emissiveCol, vec3(0.0)), vec3(2.2));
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
      * quadWeight * v_colorAlpha.a * shieldOpacity,
    0.0,
    1.0
  );

  // 6. Holographic Team Crest Projection (u_crestArr TEXTURE_2D_ARRAY)
  float crestLayer = v_crestMeta.x;
  int crestMode = int(floor(v_crestMeta.y + 0.5));
  if (crestLayer >= 0.5 && crestMode > 0 && r < 0.94) {
    int crestColorMode = int(floor(v_crestMeta.z + 0.5));
    float crestAngle = v_crestMeta.w;
    float crestScale = clamp(v_crestVis.x, 0.15, 1.5);
    float crestOpacity = clamp(v_crestVis.y, 0.0, 1.5);
    float crestScanlines = clamp(v_crestVis.z, 0.0, 1.0);

    vec4 crestSample = vec4(0.0);
    float modeVis = 1.0;

    if (crestMode == 1 || crestMode == 3) {
      // 1: CenterDome (unit-aligned spherical dome projection)
      // 3: ImpactFlare (only visible while shield is absorbing an impact)
      if (crestMode == 3) {
        modeVis = smoothstep(0.02, 0.25, impactStrength) * (0.85 + 0.45 * impactStrength);
      }
      if (modeVis > 0.005) {
        vec2 domeP = p / max(0.72, 1.0 - 0.14 * r * r);
        vec2 localP = rot2(domeP, -(v_unitAngle + HALF_PI + crestAngle));
        crestSample = sampleCrestQuad(localP, crestScale, crestLayer);
        crestSample.a *= smoothstep(0.92, 0.70, r);
      }
    } else if (crestMode == 2) {
      // 2: WorldBanner (world-space upright holographic banner; ignores unit rotation)
      vec2 localP = rot2(p, -crestAngle);
      crestSample = sampleCrestQuad(localP, crestScale, crestLayer);
      crestSample.a *= smoothstep(0.92, 0.74, r);
    } else if (crestMode == 4) {
      // 4: QuadrantSignets (4 small signets anchored to front/starboard/rear/port arcs)
      float sigScale = crestScale * 0.42;
      float sigDist = 0.54;
      vec2 unitP = rot2(p, -(v_unitAngle + HALF_PI)); // ship nose at (0, -1)
      // Front (0, -sigDist)
      if (v_quadrants.x > 0.02) {
        vec4 sF = sampleCrestQuad(rot2(unitP - vec2(0.0, -sigDist), -crestAngle), sigScale, crestLayer);
        sF.a *= v_quadrants.x;
        if (sF.a > crestSample.a) crestSample = sF;
      }
      // Starboard (+sigDist, 0)
      if (v_quadrants.y > 0.02) {
        vec4 sS = sampleCrestQuad(rot2(unitP - vec2(sigDist, 0.0), -HALF_PI - crestAngle), sigScale, crestLayer);
        sS.a *= v_quadrants.y;
        if (sS.a > crestSample.a) crestSample = sS;
      }
      // Rear (0, +sigDist)
      if (v_quadrants.z > 0.02) {
        vec4 sR = sampleCrestQuad(rot2(unitP - vec2(0.0, sigDist), -PI - crestAngle), sigScale, crestLayer);
        sR.a *= v_quadrants.z;
        if (sR.a > crestSample.a) crestSample = sR;
      }
      // Port (-sigDist, 0)
      if (v_quadrants.w > 0.02) {
        vec4 sP = sampleCrestQuad(rot2(unitP - vec2(-sigDist, 0.0), HALF_PI - crestAngle), sigScale, crestLayer);
        sP.a *= v_quadrants.w;
        if (sP.a > crestSample.a) crestSample = sP;
      }
    }

    float cAlpha = crestSample.a * crestOpacity * modeVis * quadWeight * v_colorAlpha.a;
    if (cAlpha > 0.004) {
      float scanWave = mix(1.0, 0.58 + 0.42 * sin(p.y * 74.0 - u_time * 10.0 + phase * TWO_PI), crestScanlines);
      float holoFlicker = 0.92 + 0.08 * sin(u_time * 7.5 * max(pulseSpeed, 0.2) + phase * TWO_PI);
      vec3 texRgb = crestSample.rgb;
      if (u_linearMode > 0.5) {
        texRgb = pow(max(texRgb, vec3(0.0)), vec3(2.2));
      }
      float luma = dot(texRgb, vec3(0.299, 0.587, 0.114));
      float holoBoost = 0.35 + 0.85 * luma;

      vec3 crestCol;
      if (crestColorMode == 1) {
        // 1: TeamFullColor — preserves team crest artwork colors while shield rim stays faction-locked
        crestCol = texRgb * (u_linearMode > 0.5 ? 1.35 : 1.05) + baseCol * 0.12;
      } else if (crestColorMode == 2) {
        // 2: EmissiveTint — kit emissive/impact tint
        vec3 tint = v_emissive.a > 0.5 ? emissiveCol : (v_impactTint.a > 0.5 ? impactCol : baseCol);
        crestCol = tint * holoBoost * (u_linearMode > 0.5 ? 1.55 : 1.15);
      } else {
        // 0: FactionHolo — pure faction-colored hologram
        crestCol = mix(baseCol, vec3(1.0), 0.25 * luma) * holoBoost * (u_linearMode > 0.5 ? 1.5 : 1.1);
      }

      float finalCrestAlpha = clamp(cAlpha * scanWave * holoFlicker, 0.0, 1.0);
      col += crestCol * finalCrestAlpha;
      alpha = clamp(max(alpha, finalCrestAlpha * 0.92), 0.0, 1.0);
    }
  }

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
  crestArr: WebGLUniformLocation | null;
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
  private readonly crestKeyByWireId = new Map<number, string>();
  private cachedCatalogVersion = -1;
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

    // Per-instance shield attributes (divisor 1, 160-byte stride: 10 x vec4)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);

    const stride = FLOATS_PER_SHIELD * 4;
    for (let i = 0; i < 10; i++) {
      const locIdx = 2 + i;
      gl.enableVertexAttribArray(locIdx);
      gl.vertexAttribPointer(locIdx, 4, gl.FLOAT, false, stride, i * 16);
      gl.vertexAttribDivisor(locIdx, 1);
    }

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
        crestArr: gl.getUniformLocation(this.prog, 'u_crestArr'),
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
    linearMode: number,
    crestAtlas?: CrestAtlas2DArray
  ): void {
    if (!this.prog || !this.loc || !this.vao || !this.instVBO) return;

    const catalogVer = getCosmeticCatalogVersion();
    if (catalogVer !== this.cachedCatalogVersion) {
      this.crestKeyByWireId.clear();
      this.cachedCatalogVersion = catalogVer;
    }

    const crestTex = crestAtlas ? crestAtlas.getTexture() : null;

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

      let crestLayer = 0;
      let crestMode = 0;
      let crestColorMode = 0;
      let crestAngleRad = 0;
      let crestScale = 0.55;
      let crestOpacity = 0.75;
      let crestScanlines = 0.35;

      const fx = kit?.fx;
      if (kit && fx && crestAtlas && crestTex && fx.shieldCrestMode > 0) {
        let assetKey = this.crestKeyByWireId.get(kit.wireId);
        if (assetKey === undefined) {
          assetKey = resolveKitShieldCrestAssetKey(kit.kit, null);
          this.crestKeyByWireId.set(kit.wireId, assetKey);
        }
        if (assetKey) {
          crestLayer = crestAtlas.resolveLayer(assetKey);
          if (crestLayer > 0) {
            crestMode = fx.shieldCrestMode;
            crestColorMode = fx.shieldCrestColorMode;
            crestAngleRad = (fx.shieldCrestAngleDeg * Math.PI) / 180;
            crestScale = fx.shieldCrestScale;
            crestOpacity = fx.shieldCrestOpacity;
            crestScanlines = fx.shieldCrestScanlines;
          }
        }
      }

      const o = this.instCount * FLOATS_PER_SHIELD;
      const d = this.instData;
      // loc 2: a_posRadAngle
      d[o] = u.x;
      d[o + 1] = u.y;
      d[o + 2] = drawRadius;
      d[o + 3] = u.angle;
      // loc 3: a_quadrants
      d[o + 4] = qFront;
      d[o + 5] = qStarboard;
      d[o + 6] = qRear;
      d[o + 7] = qPort;
      // loc 4: a_colorAlpha
      d[o + 8] = rCol;
      d[o + 9] = gCol;
      d[o + 10] = bCol;
      d[o + 11] = baseAlpha;
      // loc 5: a_impact
      d[o + 12] = impactAngle;
      d[o + 13] = impactProgress;
      d[o + 14] = impactStrength;
      d[o + 15] = phaseSeed;
      // loc 6: a_kitParams
      d[o + 16] = kit ? kit.shieldPattern : 0;
      d[o + 17] = kit ? kit.shieldHexScale : 1.0;
      d[o + 18] = kit ? kit.shieldPulseSpeed : 1.0;
      d[o + 19] = kit ? kit.shieldFresnelPower : 2.4;
      // loc 7: a_impactTint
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
      // loc 8: a_extShield
      d[o + 24] = fx ? fx.shieldOpacity : 1.0;
      d[o + 25] = fx ? fx.shieldRimThickness : 1.0;
      d[o + 26] = fx ? fx.shieldRotationSpeed : 1.0;
      d[o + 27] = fx ? fx.shieldImpactStyle : 0;
      // loc 9: a_crestMeta
      d[o + 28] = crestLayer;
      d[o + 29] = crestMode;
      d[o + 30] = crestColorMode;
      d[o + 31] = crestAngleRad;
      // loc 10: a_crestVis
      d[o + 32] = crestScale;
      d[o + 33] = crestOpacity;
      d[o + 34] = crestScanlines;
      d[o + 35] = 0.0;
      // loc 11: a_emissive
      if (kit?.emissiveRgb) {
        d[o + 36] = kit.emissiveRgb[0];
        d[o + 37] = kit.emissiveRgb[1];
        d[o + 38] = kit.emissiveRgb[2];
        d[o + 39] = 1.0;
      } else {
        d[o + 36] = 1.0;
        d[o + 37] = 1.0;
        d[o + 38] = 1.0;
        d[o + 39] = 0.0;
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
    if (this.loc.crestArr) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, crestTex);
      gl.uniform1i(this.loc.crestArr, 0);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      this.instData.subarray(0, this.instCount * FLOATS_PER_SHIELD)
    );
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.instCount);

    if (crestTex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    }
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
    this.crestKeyByWireId.clear();
    this.cachedCatalogVersion = -1;
    this.frameSeq = 0;
    this.lastNow = 0;
  }
}
