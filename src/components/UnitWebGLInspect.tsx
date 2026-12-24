// src/components/UnitWebGLInspect.tsx
// Isolated interactive WebGL2 Hangar / Store inspection viewport.
// Supports pointer orbit, wheel zoom, live Cook-Torrance GGX sun + emissive shading,
// animated thruster trail & hex-Fresnel shield previews, optional .glb 3D mesh loading,
// and database-driven livery/trail/shield switching with strict context disposal on unmount.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Eye, Pause, Play, RotateCcw, Shield, Sparkles, Zap } from 'lucide-react';
import {
  SPRITE_MANIFEST,
  UNIT_ASSET_FILENAMES,
  getUnitNormalImage,
  getUnitOrmImage,
  getUnitRotationOffset,
  getUnitSpriteImage,
  preloadUnitNormalMaps,
  preloadUnitOrmMaps,
  preloadUnitSprites,
} from '../renderer/spriteRegistry';
import {
  createProgram,
  parseHexRGB,
  probeWebGL2Support,
  queryAnisotropicExtension,
  uploadMipmappedTexture,
} from '../renderer/webgl2/glUtils';
import {
  type GlbFallbackTextures,
  type GlbGpuMesh,
  createGlbFallbackTextures,
  destroyGlbFallbackTextures,
  destroyGlbGpuMesh,
  parseGlb,
  uploadGlbToGpu,
} from '../renderer/webgl2/gltfLoader';
import {
  COSMETIC_KIT_LIVERY_GLSL,
  type SPACosmeticKit,
  createCosmeticKitLutGlState,
  destroyCosmeticKitLutGlState,
  getCosmeticKitLutRow,
  resolveCosmeticKit,
  syncCosmeticKitLutTexture,
} from '../renderer/webgl2/cosmeticKitLut';

export interface CosmeticInspectOption {
  wireId: number;
  slug: string;
  displayName: string;
  category: 'skin' | 'livery' | 'trail' | 'shield';
  rarity?: string;
  /** Price strictly in integer minor units (cents, BIGINT from PostgreSQL). */
  priceCents?: number;
  primaryHex?: string;
  secondaryHex?: string;
  emissiveHex?: string;
  trailHex?: string;
  shieldHex?: string;
  glbAssetUrl?: string;
  owned?: boolean;
}

export interface UnitWebGLInspectProps {
  unitType: string;
  unitDisplayName?: string;
  /** Direct hex overrides (used when parent controls selection externally). */
  liveryHex?: string;
  emissiveHex?: string;
  trailHex?: string;
  shieldHex?: string;
  /** Optional saved cosmetic kit wireId (from SPACache catalog). */
  cosmeticKitWireId?: number;
  /** Optional unsaved draft cosmetic kit (Pilot Kit Creator live studio preview). */
  cosmeticKit?: Partial<SPACosmeticKit> | null;
  /** Optional faction color for IFF silhouette rim & faction-locked shield preview. */
  factionHex?: string;
  /** Optional incrementable counter to trigger a live shield impact ripple flash. */
  shieldImpactTrigger?: number;
  /** Optional toggle to show looping projectile + tracer test fire in Hangar/Studio. */
  defaultShowProjectileTest?: boolean;
  /** Optional binary .glb URL from PostgreSQL cosmetic catalog. */
  glbAssetUrl?: string;
  /** Optional DB-backed cosmetic lists to expose live Hangar switchers. */
  liveryOptions?: readonly CosmeticInspectOption[];
  trailOptions?: readonly CosmeticInspectOption[];
  shieldOptions?: readonly CosmeticInspectOption[];
  selectedLiveryWireId?: number;
  selectedTrailWireId?: number;
  selectedShieldWireId?: number;
  onSelectLivery?: (wireId: number) => void;
  onSelectTrail?: (wireId: number) => void;
  onSelectShield?: (wireId: number) => void;
  showControls?: boolean;
  className?: string;
}

// --- Isolated Hangar GLSL ES 3.00 Shaders (Zero shared arena LightsBlock UBO) ---

const HANGAR_QUAD_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
out vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos * 2.0, 0.0, 1.0);
}
`;

const HANGAR_BG_FS = `#version 300 es
precision mediump float;
in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_res;
uniform float u_time;
uniform float u_zoom;
uniform vec3 u_accent;

void main() {
  vec2 p = (v_uv - 0.5) * vec2(u_res.x / max(1.0, u_res.y), 1.0);
  float dist = length(p);

  vec3 col = mix(vec3(0.032, 0.052, 0.095), vec3(0.012, 0.018, 0.036), smoothstep(0.0, 0.82, dist));

  // Subtle hangar bay turntable concentric rings
  float ringR = dist * 2.3 / max(0.5, u_zoom);
  float r1 = smoothstep(0.012, 0.002, abs(ringR - 0.56));
  float r2 = smoothstep(0.010, 0.002, abs(ringR - 0.88));
  col += u_accent * (r1 * 0.14 + r2 * 0.08);

  // Subtle tactical reticle grid
  vec2 gridUv = p * (10.0 / max(0.5, u_zoom));
  vec2 gv = abs(fract(gridUv - 0.5) - 0.5) / max(fwidth(gridUv), vec2(0.001));
  float line = 1.0 - min(min(gv.x, gv.y), 1.0);
  col += vec3(0.14, 0.36, 0.52) * line * 0.06 * smoothstep(0.95, 0.15, dist);

  // Sweeping scanner pulse
  float scan = smoothstep(0.05, 0.0, abs(fract(dist * 1.4 - u_time * 0.18) - 0.5));
  col += u_accent * scan * 0.04 * smoothstep(0.85, 0.1, dist);

  outColor = vec4(col, 1.0);
}
`;

const HANGAR_SHIP_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;

uniform vec2 u_res;
uniform float u_scale;
uniform float u_yaw;
uniform float u_pitch;

out vec2 v_uv;
out vec2 v_local;

void main() {
  float aspect = u_res.x / max(1.0, u_res.y);
  float c = cos(u_yaw);
  float s = sin(u_yaw);
  vec2 rot = vec2(a_pos.x * c - a_pos.y * s, a_pos.x * s + a_pos.y * c);
  // 2.5D tilt foreshortening applied along screen Y after yaw rotation
  float pitchScale = cos(u_pitch * 0.85);
  rot.y *= pitchScale;

  vec2 ndc = vec2((rot.x * u_scale) / aspect, -(rot.y * u_scale));
  gl_Position = vec4(ndc, 0.0, 1.0);
  v_uv = a_uv;
  v_local = a_pos;
}
`;

const HANGAR_SHIP_FS = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_local;
out vec4 outColor;

uniform sampler2D u_diffuse;
uniform sampler2D u_normal;
uniform sampler2D u_orm;
uniform sampler2D u_cosmeticLut;
uniform int u_kitLutRow;

uniform float u_yaw;
uniform float u_pitch;
uniform vec3 u_sunDir;
uniform vec3 u_liveryRgb;
uniform vec3 u_emissiveRgb;
uniform float u_hasEmissiveOverride;
uniform float u_time;

${COSMETIC_KIT_LIVERY_GLSL}

const float PI = 3.14159265359;

float distributionGGX(float NdotH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * d * d, 0.0001);
}

float geometrySmith(float NdotV, float NdotL, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) * 0.125;
  float g1 = NdotV / max(NdotV * (1.0 - k) + k, 0.0001);
  float g2 = NdotL / max(NdotL * (1.0 - k) + k, 0.0001);
  return g1 * g2;
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 evalGGX(vec3 N, vec3 V, vec3 L, vec3 rad, vec3 albedo, vec3 F0, float rough, float metal) {
  float rawNdotL = dot(N, L);
  float NdotL = max(0.0, (rawNdotL + 0.18) / 1.18);
  if (NdotL <= 0.0001) return vec3(0.0);

  vec3 H = normalize(V + L);
  float NdotV = max(dot(N, V), 0.001);
  float NdotH = max(dot(N, H), 0.0);
  float HdotV = max(dot(H, V), 0.0);
  float specL = max(rawNdotL, 0.0);

  float D = distributionGGX(NdotH, rough);
  float G = geometrySmith(NdotV, max(specL, 0.001), rough);
  vec3 F = fresnelSchlick(HdotV, F0);
  vec3 spec = (D * G * F) / max(4.0 * NdotV * max(specL, 0.05), 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
  return (kD * albedo / PI * NdotL + spec * specL * 1.15) * rad;
}

void main() {
  vec4 diff = texture(u_diffuse, v_uv);
  if (diff.a < 0.02) discard;

  vec4 orm = texture(u_orm, v_uv);
  float roughness = clamp(orm.r, 0.16, 0.90);
  float metallic = clamp(orm.g, 0.05, 0.96);
  float emissiveMask = orm.b;
  float teamPaintMask = orm.a;

  vec3 baseAlbedo = pow(max(diff.rgb, vec3(0.0)), vec3(2.2));
  vec3 liveryLin = pow(max(u_liveryRgb, vec3(0.0)), vec3(2.2));

  vec3 localN = texture(u_normal, v_uv).rgb * 2.0 - 1.0;
  float c = cos(u_yaw);
  float s = sin(u_yaw);
  vec3 N = normalize(vec3(
    localN.x * c - localN.y * s,
    localN.x * s + localN.y * c,
    max(0.18, localN.z)
  ));
  vec3 V = normalize(vec3(0.0, sin(u_pitch) * 0.45, max(0.55, cos(u_pitch))));

  float baseLuma = dot(baseAlbedo, vec3(0.2126, 0.7152, 0.0722));
  CosmeticKitEval kitEval = evalCosmeticKitHull(
    u_cosmeticLut,
    u_kitLutRow,
    v_uv,
    baseAlbedo,
    baseLuma,
    liveryLin,
    teamPaintMask,
    roughness,
    metallic,
    N,
    V,
    u_time
  );
  vec3 albedo = u_kitLutRow > 0
    ? kitEval.albedo
    : mix(baseAlbedo, mix(baseAlbedo * liveryLin * 1.65, liveryLin, 0.35), clamp(teamPaintMask * 0.82, 0.0, 0.88));
  roughness = kitEval.roughness;
  metallic = kitEval.metallic;

  vec3 F0 = mix(vec3(0.04), albedo, metallic);
  vec3 sunL = normalize(u_sunDir);
  vec3 Lo = evalGGX(N, V, sunL, vec3(3.15, 2.95, 2.65), albedo, F0, roughness, metallic);

  // Cool hangar rim fill light opposite sun
  vec3 fillL = normalize(vec3(-sunL.x, -sunL.y, 0.55));
  Lo += evalGGX(N, V, fillL, vec3(0.55, 0.85, 1.35), albedo, F0, roughness, metallic);

  float hemiT = clamp(N.z * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambient = albedo * mix(vec3(0.08, 0.11, 0.17), vec3(0.22, 0.27, 0.36), hemiT) * (1.0 - metallic * 0.35)
               + F0 * 0.11;

  // Live pulsing HDR emissives (conduits / engines / cockpit)
  float pulse = 0.88 + 0.12 * sin(u_time * 3.2);
  vec3 legacyEm = u_hasEmissiveOverride > 0.5
    ? pow(max(u_emissiveRgb, vec3(0.0)), vec3(2.2))
    : max(albedo, liveryLin * 0.8);
  vec3 emColor = kitEval.hasKit > 0.5
    ? mix(baseAlbedo, kitEval.emissiveColor, max(kitEval.hasEmissiveColor, 0.65))
    : legacyEm;
  float emStrength = kitEval.hasKit > 0.5
    ? (emissiveMask * 2.35 * kitEval.emissiveGain + kitEval.patternEmissiveAdd * 1.8 * max(teamPaintMask, 0.35))
    : (emissiveMask * 2.35 * pulse);
  vec3 emissive = emColor * emStrength;

  // Subtle Fresnel rim
  float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.0);
  vec3 col = ambient + Lo + emissive + liveryLin * (rim * 0.32);

  // ACES-like filmic tone map + sRGB encode
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(col, diff.a);
}
`;

const HANGAR_FX_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
in vec2 v_local;
out vec4 outColor;

uniform int u_mode; // 0 = thruster trail plume, 1 = shield shell, 2 = projectile/tracer/muzzle test
uniform vec3 u_color;
uniform vec3 u_color2;
uniform vec3 u_color3;
uniform vec4 u_fxParams; // mode0: widthScale, lenScale, style, 0 | mode1: pattern, hexScale, pulseSpeed, fresnelPow | mode2: impactProg, 0, 0, 0
uniform float u_impactProg;
uniform float u_time;

float hexEdgeDist(vec2 uv) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec2 h = s * 0.5;
  vec2 a = mod(uv, s) - h;
  vec2 b = mod(uv - h, s) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  vec2 ag = abs(gv);
  return 0.5 - max(ag.x, dot(ag, vec2(0.5, 0.8660254)));
}

vec2 voronoiHash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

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
      if (d < md1) { md2 = md1; md1 = d; }
      else if (d < md2) { md2 = d; }
    }
  }
  return sqrt(md2) - sqrt(md1);
}

void main() {
  if (u_mode == 0) {
    // Animated aft engine ribbon plume extending along -X (behind ship nose +X)
    float wScale = max(0.25, u_fxParams.x);
    float lScale = max(0.25, u_fxParams.y);
    int style = int(floor(u_fxParams.z + 0.5));
    float maxLen = clamp(0.36 * lScale, 0.14, 0.44);
    float along = clamp((-v_local.x - 0.10) / maxLen, 0.0, 1.0);
    if (along <= 0.0 || v_local.x > -0.10) discard;
    float wave = sin(along * 16.0 - u_time * 14.0) * 0.02 * along;
    float across = abs(v_local.y + wave) / max(0.03, 0.13 * wScale * (1.0 - along * 0.62));
    float core = exp(-across * across * 3.5);
    float halo = exp(-across * 1.9);
    if (style == 1) {
      float packets = 0.72 + 0.36 * sin(along * 22.0 - u_time * 18.0);
      core *= packets;
    } else if (style == 2) {
      float turb = sin(along * 28.0 - u_time * 24.0 + v_local.y * 18.0) * 0.25;
      halo = exp(-max(0.0, across + turb * along) * 1.6);
    } else if (style == 3) {
      halo = exp(-abs(across - 0.55) * 3.8) * (0.7 + 0.3 * sin(along * 16.0 - u_time * 10.0));
      core *= 0.38;
    }
    float fade = pow(1.0 - along, 1.35) * smoothstep(0.0, 0.12, along);
    vec3 col = mix(u_color, u_color2, clamp(core * 0.85, 0.0, 1.0));
    float alpha = clamp((halo * 0.65 + core * 0.85) * fade, 0.0, 0.95);
    if (alpha < 0.006) discard;
    outColor = vec4(col, alpha);
    return;
  }

  if (u_mode == 2) {
    // Projectile + Tracer + Muzzle Flash test preview along +X (in front of ship nose)
    if (v_local.x < 0.08) discard;
    float cycle = fract(u_time * 1.45);
    float boltX = 0.16 + cycle * 0.34;
    // Muzzle flash near nose
    float muzzlePulse = exp(-cycle * 8.5);
    float dMuzzle = length(v_local - vec2(0.15, 0.0));
    float muzzleGlow = exp(-dMuzzle * 18.0) * muzzlePulse;
    // Tracer streak behind bolt
    float tracerX = clamp((boltX - v_local.x) / 0.22, 0.0, 1.0);
    float inTracer = step(0.14, v_local.x) * step(v_local.x, boltX);
    float tracerMask = inTracer * (1.0 - tracerX) * exp(-abs(v_local.y) * 44.0);
    // Projectile bolt core + glow
    vec2 db = vec2((v_local.x - boltX) * 14.0, v_local.y * 34.0);
    float boltDist = length(db);
    float boltGlow = exp(-boltDist * 1.8);
    float boltCore = exp(-boltDist * 4.5);

    vec3 col = u_color3 * (muzzleGlow * 1.3)
             + u_color2 * (tracerMask * 0.95 + boltGlow * 1.1)
             + mix(u_color, vec3(1.0), 0.35) * (boltCore * 1.4);
    float alpha = clamp(muzzleGlow * 0.9 + tracerMask * 0.75 + boltGlow * 0.85 + boltCore, 0.0, 0.96);
    if (alpha < 0.008) discard;
    outColor = vec4(col, alpha);
    return;
  }

  // Faction-locked shield shell with kit pattern & impact ripple tint
  vec2 p = v_local * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  int patternMode = int(floor(u_fxParams.x + 0.5));
  float hexScale = max(0.25, u_fxParams.y);
  float pulseSpd = max(0.0, u_fxParams.z);
  float fresnelPow = clamp(u_fxParams.w, 0.4, 8.0);

  float rim = pow(smoothstep(0.38, 0.98, r), clamp(fresnelPow * 0.78, 0.5, 4.5));
  float edge = smoothstep(1.0, 0.93, r);
  float grid = 0.0;
  if (patternMode == 0) {
    float hex = hexEdgeDist(p * (6.5 * hexScale) + vec2(0.0, -u_time * 0.35 * max(pulseSpd, 0.15)));
    grid = smoothstep(0.075, 0.012, hex);
  } else if (patternMode == 1) {
    grid = (0.5 + 0.5 * sin(r * 14.0 * hexScale - u_time * 3.0 * pulseSpd)) * 0.45;
  } else if (patternMode == 2) {
    float vEdge = voronoiEdgeDist(p * (4.2 * hexScale) + vec2(0.0, -u_time * 0.25 * max(pulseSpd, 0.15)));
    grid = 1.0 - smoothstep(0.03, 0.14, vEdge);
  } else {
    float rings = 1.0 - smoothstep(0.06, 0.16, abs(fract(r * 5.0 * hexScale - u_time * 0.35 * pulseSpd) - 0.5));
    grid = rings;
  }
  float shimmer = 0.85 + 0.15 * sin(u_time * 3.0 * pulseSpd + r * 8.0);
  float impactRipple = 0.0;
  if (u_impactProg > 0.001 && u_impactProg < 0.999) {
    float dHit = length(p - vec2(0.84, 0.0));
    float wave = exp(-abs(dHit - u_impactProg * 1.45) * 14.0) * (1.0 - u_impactProg);
    float flash = exp(-dHit * 4.5) * (1.0 - u_impactProg);
    impactRipple = (wave * 1.1 + flash * 1.25) * edge;
  }
  float alpha = (rim * 0.58 + grid * (0.14 + rim * 0.42) + impactRipple * 0.85) * edge * shimmer;
  if (alpha < 0.008) discard;
  vec3 baseCol = mix(u_color, vec3(1.0), rim * 0.35 + grid * 0.2);
  vec3 col = baseCol + mix(u_color2, vec3(1.0), 0.25) * impactRipple * 1.4;
  outColor = vec4(col, clamp(alpha, 0.0, 0.92));
}
`;

const HANGAR_GLB_VS = `#version 300 es
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec2 a_uv;

uniform vec2 u_res;
uniform vec3 u_center;
uniform float u_normScale;
uniform float u_zoom;
uniform float u_yaw;
uniform float u_pitch;

out vec2 v_uv;
out vec3 v_normal;

void main() {
  vec3 p = (a_pos - u_center) * u_normScale * u_zoom * 1.15;

  // Yaw around Y, pitch around X
  float cy = cos(u_yaw);
  float sy = sin(u_yaw);
  vec3 py = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
  vec3 ny = vec3(a_normal.x * cy + a_normal.z * sy, a_normal.y, -a_normal.x * sy + a_normal.z * cy);

  float cp = cos(u_pitch);
  float sp = sin(u_pitch);
  vec3 pr = vec3(py.x, py.y * cp - py.z * sp, py.y * sp + py.z * cp);
  vec3 nr = normalize(vec3(ny.x, ny.y * cp - ny.z * sp, ny.y * sp + ny.z * cp));

  float aspect = u_res.x / max(1.0, u_res.y);
  float persp = 1.0 / (2.8 - pr.z * 0.75);
  gl_Position = vec4((pr.x * persp * 2.4) / aspect, pr.y * persp * 2.4, clamp(-pr.z * 0.35, -0.95, 0.95), 1.0);
  v_uv = a_uv;
  v_normal = nr;
}
`;

const HANGAR_GLB_FS = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec3 v_normal;
out vec4 outColor;

uniform sampler2D u_baseColorTex;
uniform sampler2D u_ormTex;
uniform sampler2D u_emissiveTex;
uniform vec4 u_baseColorFactor;
uniform vec3 u_emissiveFactor;
uniform float u_metallicFactor;
uniform float u_roughnessFactor;
uniform vec3 u_sunDir;
uniform vec3 u_liveryRgb;
uniform vec3 u_emissiveRgb;
uniform float u_hasEmissiveOverride;

const float PI = 3.14159265359;

void main() {
  vec4 tex = texture(u_baseColorTex, v_uv) * u_baseColorFactor;
  if (tex.a < 0.02) discard;

  vec3 baseLin = pow(max(tex.rgb, vec3(0.0)), vec3(2.2));
  vec3 liveryLin = pow(max(u_liveryRgb, vec3(0.0)), vec3(2.2));
  vec3 albedo = mix(baseLin, baseLin * liveryLin * 1.45, 0.25);

  vec3 orm = texture(u_ormTex, v_uv).rgb;
  float rough = clamp(orm.g * u_roughnessFactor, 0.14, 0.92);
  float metal = clamp(orm.b * u_metallicFactor, 0.0, 1.0);
  vec3 F0 = mix(vec3(0.04), albedo, metal);

  vec3 N = normalize(v_normal);
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L = normalize(u_sunDir);
  vec3 H = normalize(V + L);

  float NdotL = max(dot(N, L), 0.0);
  float NdotH = max(dot(N, H), 0.0);
  float a = rough * rough;
  float a2 = a * a;
  float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / max(PI * d * d, 0.0001);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  vec3 spec = (D * F) * 0.25;
  vec3 diff = (vec3(1.0) - F) * (1.0 - metal) * albedo / PI;

  vec3 key = (diff + spec) * NdotL * vec3(3.1, 2.9, 2.6);
  vec3 fill = albedo * max(dot(N, normalize(vec3(-L.x, -L.y, 0.6))), 0.0) * vec3(0.32, 0.52, 0.85);
  vec3 amb = albedo * 0.16 * clamp(orm.r, 0.3, 1.0);

  vec3 emTex = pow(max(texture(u_emissiveTex, v_uv).rgb, vec3(0.0)), vec3(2.2));
  vec3 emCol = u_hasEmissiveOverride > 0.5
    ? pow(max(u_emissiveRgb, vec3(0.0)), vec3(2.2))
    : u_emissiveFactor;
  vec3 em = emTex * emCol * 2.2;

  float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.0);
  vec3 col = amb + key + fill + em + liveryLin * rim * 0.35;
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(col, tex.a);
}
`;

function formatPriceCents(cents: number | undefined): string {
  if (cents === undefined || cents <= 0) return 'FREE';
  const dollars = Math.floor(cents / 100);
  const rem = Math.abs(cents % 100);
  return `$${dollars}.${rem < 10 ? '0' : ''}${rem}`;
}

function createSolidGlTex(
  gl: WebGL2RenderingContext,
  rgba: [number, number, number, number]
): WebGLTexture | null {
  const t = gl.createTexture();
  if (!t) return null;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return t;
}

export const UnitWebGLInspect: React.FC<UnitWebGLInspectProps> = ({
  unitType,
  unitDisplayName,
  liveryHex,
  emissiveHex,
  trailHex,
  shieldHex,
  cosmeticKitWireId,
  cosmeticKit,
  factionHex,
  shieldImpactTrigger,
  defaultShowProjectileTest = false,
  glbAssetUrl,
  liveryOptions,
  trailOptions,
  shieldOptions,
  selectedLiveryWireId,
  selectedTrailWireId,
  selectedShieldWireId,
  onSelectLivery,
  onSelectTrail,
  onSelectShield,
  showControls = true,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const webgl2Supported = useMemo(() => probeWebGL2Support(), []);

  const [autoSpin, setAutoSpin] = useState(true);
  const [showShield, setShowShield] = useState(false);
  const [showTrail, setShowTrail] = useState(true);
  const [showProjTest, setShowProjTest] = useState(defaultShowProjectileTest);
  const [localLiveryId, setLocalLiveryId] = useState<number>(selectedLiveryWireId ?? 0);
  const [localTrailId, setLocalTrailId] = useState<number>(selectedTrailWireId ?? 0);
  const [localShieldId, setLocalShieldId] = useState<number>(selectedShieldWireId ?? 0);

  const activeLiveryId = selectedLiveryWireId ?? localLiveryId;
  const activeTrailId = selectedTrailWireId ?? localTrailId;
  const activeShieldId = selectedShieldWireId ?? localShieldId;

  const activeLiveryOpt = useMemo(
    () => liveryOptions?.find((o) => o.wireId === activeLiveryId),
    [liveryOptions, activeLiveryId]
  );
  const activeTrailOpt = useMemo(
    () => trailOptions?.find((o) => o.wireId === activeTrailId),
    [trailOptions, activeTrailId]
  );
  const activeShieldOpt = useMemo(
    () => shieldOptions?.find((o) => o.wireId === activeShieldId),
    [shieldOptions, activeShieldId]
  );

  const resolvedCatalogKit = useMemo(
    () => (cosmeticKitWireId ? resolveCosmeticKit(cosmeticKitWireId)?.kit ?? null : null),
    [cosmeticKitWireId]
  );
  const activeKit = cosmeticKit ?? resolvedCatalogKit;

  const effectiveLiveryHex =
    factionHex || activeKit?.primaryHex || activeLiveryOpt?.primaryHex || liveryHex || '#22d3ee';
  const effectiveEmissiveHex =
    activeKit?.emissiveHex || activeLiveryOpt?.emissiveHex || emissiveHex || '';
  const effectiveTrailHex =
    activeKit?.trailCoreHex || activeTrailOpt?.trailHex || trailHex || effectiveLiveryHex;
  const effectiveShieldHex =
    factionHex || activeShieldOpt?.shieldHex || shieldHex || '#38bdf8';
  const effectiveGlbUrl =
    activeKit?.glbAssetUrl || activeLiveryOpt?.glbAssetUrl || glbAssetUrl || '';

  // Mutable render state ref so pointer/props update live at 60Hz with zero React re-init
  const stateRef = useRef({
    yaw: 0,
    pitch: 0.24,
    zoom: 1.08,
    sunAzimuth: -0.72,
    autoSpin: true,
    showShield: false,
    showTrail: true,
    showProjTest: defaultShowProjectileTest,
    impactTimer: 0,
    liveryRgb: parseHexRGB(effectiveLiveryHex, [0.13, 0.83, 0.93]),
    emissiveRgb: [0, 0, 0] as [number, number, number],
    hasEmissiveOverride: false,
    trailRgb: parseHexRGB(effectiveTrailHex, [0.13, 0.83, 0.93]),
    trailOuterRgb: parseHexRGB(effectiveTrailHex, [0.13, 0.83, 0.93]),
    shieldRgb: parseHexRGB(effectiveShieldHex, [0.22, 0.74, 0.97]),
    shieldImpactRgb: [1, 1, 1] as [number, number, number],
    projCoreRgb: [1, 1, 1] as [number, number, number],
    projGlowRgb: parseHexRGB(effectiveLiveryHex, [0.13, 0.83, 0.93]),
    muzzleRgb: [1, 0.85, 0.45] as [number, number, number],
    cosmeticKitWireId: cosmeticKitWireId ?? 0,
    draftKit: cosmeticKit ?? null,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    if (shieldImpactTrigger && shieldImpactTrigger > 0) {
      setShowShield(true);
      stateRef.current.impactTimer = 0.55;
    }
  }, [shieldImpactTrigger]);

  useEffect(() => {
    const st = stateRef.current;
    st.autoSpin = autoSpin;
    st.showShield = showShield;
    st.showTrail = showTrail;
    st.showProjTest = showProjTest;
    st.liveryRgb = parseHexRGB(effectiveLiveryHex, [0.13, 0.83, 0.93]);
    if (effectiveEmissiveHex.trim().length >= 6) {
      st.emissiveRgb = parseHexRGB(effectiveEmissiveHex, st.liveryRgb);
      st.hasEmissiveOverride = true;
    } else {
      st.hasEmissiveOverride = false;
    }
    st.trailRgb = parseHexRGB(effectiveTrailHex, st.liveryRgb);
    st.trailOuterRgb = parseHexRGB(activeKit?.trailOuterHex || effectiveTrailHex, st.trailRgb);
    st.shieldRgb = parseHexRGB(effectiveShieldHex, [0.22, 0.74, 0.97]);
    st.shieldImpactRgb = parseHexRGB(activeKit?.shieldImpactHex || '', [1, 1, 1]);
    st.projCoreRgb = parseHexRGB(activeKit?.projCoreHex || '', [1, 1, 1]);
    st.projGlowRgb = parseHexRGB(activeKit?.projGlowHex || activeKit?.tracerHex || effectiveLiveryHex, st.liveryRgb);
    st.muzzleRgb = parseHexRGB(activeKit?.muzzleHex || activeKit?.projCoreHex || '', [1, 0.82, 0.4]);
    st.cosmeticKitWireId = cosmeticKitWireId ?? 0;
    st.draftKit = cosmeticKit ?? null;
  }, [
    autoSpin,
    showShield,
    showTrail,
    showProjTest,
    effectiveLiveryHex,
    effectiveEmissiveHex,
    effectiveTrailHex,
    effectiveShieldHex,
    cosmeticKitWireId,
    cosmeticKit,
    activeKit,
  ]);

  const glSessionRef = useRef<{
    gl: WebGL2RenderingContext;
    aniso: ReturnType<typeof queryAnisotropicExtension>;
    glbFallbacks: GlbFallbackTextures;
    diffTex: WebGLTexture | null;
    normTex: WebGLTexture | null;
    ormTex: WebGLTexture | null;
    loadedGlb: GlbGpuMesh | null;
    rotOffset: number;
    disposed: boolean;
  } | null>(null);

  // Isolated WebGL2 context lifecycle (strict full disposal on unmount only)
  useEffect(() => {
    if (!webgl2Supported) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    let rafId = 0;

    const aniso = queryAnisotropicExtension(gl);
    const bgProg = createProgram(gl, HANGAR_QUAD_VS, HANGAR_BG_FS);
    const shipProg = createProgram(gl, HANGAR_SHIP_VS, HANGAR_SHIP_FS);
    const fxProg = createProgram(gl, HANGAR_SHIP_VS, HANGAR_FX_FS);
    const glbProg = createProgram(gl, HANGAR_GLB_VS, HANGAR_GLB_FS);

    const quadVao = gl.createVertexArray();
    const quadVbo = gl.createBuffer();
    const quadVerts = new Float32Array([
      -0.5, -0.5, 0, 0,
       0.5, -0.5, 1, 0,
       0.5,  0.5, 1, 1,
      -0.5, -0.5, 0, 0,
       0.5,  0.5, 1, 1,
      -0.5,  0.5, 0, 1,
    ]);
    gl.bindVertexArray(quadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    const glbVao = gl.createVertexArray();
    const glbFallbacks: GlbFallbackTextures = createGlbFallbackTextures(gl);

    const fallbackDiff = createSolidGlTex(gl, [180, 210, 230, 255]);
    const fallbackNorm = createSolidGlTex(gl, [128, 128, 255, 255]);
    const fallbackOrm = createSolidGlTex(gl, [140, 128, 0, 0]);
    const lutState = createCosmeticKitLutGlState();

    const session = {
      gl,
      aniso,
      glbFallbacks,
      diffTex: null as WebGLTexture | null,
      normTex: null as WebGLTexture | null,
      ormTex: null as WebGLTexture | null,
      loadedGlb: null as GlbGpuMesh | null,
      rotOffset: 0,
      disposed: false,
    };
    glSessionRef.current = session;

    const bgLoc = bgProg
      ? {
          res: gl.getUniformLocation(bgProg, 'u_res'),
          time: gl.getUniformLocation(bgProg, 'u_time'),
          zoom: gl.getUniformLocation(bgProg, 'u_zoom'),
          accent: gl.getUniformLocation(bgProg, 'u_accent'),
        }
      : null;

    const shipLoc = shipProg
      ? {
          res: gl.getUniformLocation(shipProg, 'u_res'),
          scale: gl.getUniformLocation(shipProg, 'u_scale'),
          yaw: gl.getUniformLocation(shipProg, 'u_yaw'),
          pitch: gl.getUniformLocation(shipProg, 'u_pitch'),
          diffuse: gl.getUniformLocation(shipProg, 'u_diffuse'),
          normal: gl.getUniformLocation(shipProg, 'u_normal'),
          orm: gl.getUniformLocation(shipProg, 'u_orm'),
          cosmeticLut: gl.getUniformLocation(shipProg, 'u_cosmeticLut'),
          kitLutRow: gl.getUniformLocation(shipProg, 'u_kitLutRow'),
          sunDir: gl.getUniformLocation(shipProg, 'u_sunDir'),
          liveryRgb: gl.getUniformLocation(shipProg, 'u_liveryRgb'),
          emissiveRgb: gl.getUniformLocation(shipProg, 'u_emissiveRgb'),
          hasEmissiveOverride: gl.getUniformLocation(shipProg, 'u_hasEmissiveOverride'),
          time: gl.getUniformLocation(shipProg, 'u_time'),
        }
      : null;

    const fxLoc = fxProg
      ? {
          res: gl.getUniformLocation(fxProg, 'u_res'),
          scale: gl.getUniformLocation(fxProg, 'u_scale'),
          yaw: gl.getUniformLocation(fxProg, 'u_yaw'),
          pitch: gl.getUniformLocation(fxProg, 'u_pitch'),
          mode: gl.getUniformLocation(fxProg, 'u_mode'),
          color: gl.getUniformLocation(fxProg, 'u_color'),
          color2: gl.getUniformLocation(fxProg, 'u_color2'),
          color3: gl.getUniformLocation(fxProg, 'u_color3'),
          fxParams: gl.getUniformLocation(fxProg, 'u_fxParams'),
          impactProg: gl.getUniformLocation(fxProg, 'u_impactProg'),
          time: gl.getUniformLocation(fxProg, 'u_time'),
        }
      : null;

    const glbLoc = glbProg
      ? {
          res: gl.getUniformLocation(glbProg, 'u_res'),
          center: gl.getUniformLocation(glbProg, 'u_center'),
          normScale: gl.getUniformLocation(glbProg, 'u_normScale'),
          zoom: gl.getUniformLocation(glbProg, 'u_zoom'),
          yaw: gl.getUniformLocation(glbProg, 'u_yaw'),
          pitch: gl.getUniformLocation(glbProg, 'u_pitch'),
          baseColorTex: gl.getUniformLocation(glbProg, 'u_baseColorTex'),
          ormTex: gl.getUniformLocation(glbProg, 'u_ormTex'),
          emissiveTex: gl.getUniformLocation(glbProg, 'u_emissiveTex'),
          baseColorFactor: gl.getUniformLocation(glbProg, 'u_baseColorFactor'),
          emissiveFactor: gl.getUniformLocation(glbProg, 'u_emissiveFactor'),
          metallicFactor: gl.getUniformLocation(glbProg, 'u_metallicFactor'),
          roughnessFactor: gl.getUniformLocation(glbProg, 'u_roughnessFactor'),
          sunDir: gl.getUniformLocation(glbProg, 'u_sunDir'),
          liveryRgb: gl.getUniformLocation(glbProg, 'u_liveryRgb'),
          emissiveRgb: gl.getUniformLocation(glbProg, 'u_emissiveRgb'),
          hasEmissiveOverride: gl.getUniformLocation(glbProg, 'u_hasEmissiveOverride'),
        }
      : null;

    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      if (session.disposed) return;
      rafId = requestAnimationFrame(drawFrame);
      if (gl.isContextLost()) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
      lastTs = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(1, canvas.clientWidth);
      const cssH = Math.max(1, canvas.clientHeight);
      const pxW = Math.round(cssW * dpr);
      const pxH = Math.round(cssH * dpr);
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }

      const st = stateRef.current;
      if (st.autoSpin && !st.dragging) {
        st.yaw += dt * 0.42;
        st.sunAzimuth += dt * 0.25;
      }
      if (st.impactTimer > 0) {
        st.impactTimer = Math.max(0, st.impactTimer - dt);
      }

      const tSec = now * 0.001;
      const sunX = Math.cos(st.sunAzimuth) * 0.72;
      const sunY = Math.sin(st.sunAzimuth) * 0.72;
      const sunZ = 0.68;
      const loadedGlb = session.loadedGlb;
      const rotOffset = session.rotOffset;

      gl.viewport(0, 0, pxW, pxH);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);

      // 1. Hangar turntable backdrop
      if (bgProg && bgLoc) {
        gl.bindVertexArray(quadVao);
        gl.useProgram(bgProg);
        gl.uniform2f(bgLoc.res, pxW, pxH);
        gl.uniform1f(bgLoc.time, tSec);
        gl.uniform1f(bgLoc.zoom, st.zoom);
        gl.uniform3f(bgLoc.accent, st.liveryRgb[0], st.liveryRgb[1], st.liveryRgb[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // 2. Animated aft thruster trail ribbon (additive behind hull)
      if (st.showTrail && fxProg && fxLoc && !loadedGlb) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.bindVertexArray(quadVao);
        gl.useProgram(fxProg);
        gl.uniform2f(fxLoc.res, pxW, pxH);
        gl.uniform1f(fxLoc.scale, 1.38 * st.zoom);
        gl.uniform1f(fxLoc.yaw, st.yaw);
        gl.uniform1f(fxLoc.pitch, st.pitch);
        gl.uniform1i(fxLoc.mode, 0);
        gl.uniform3f(fxLoc.color, st.trailOuterRgb[0], st.trailOuterRgb[1], st.trailOuterRgb[2]);
        gl.uniform3f(fxLoc.color2, st.trailRgb[0], st.trailRgb[1], st.trailRgb[2]);
        gl.uniform3f(fxLoc.color3, 1, 1, 1);
        gl.uniform4f(
          fxLoc.fxParams,
          st.draftKit?.trailWidthScale ?? 1.0,
          st.draftKit?.trailLengthScale ?? 1.0,
          st.draftKit?.trailStyle ?? 0,
          0
        );
        gl.uniform1f(fxLoc.impactProg, 0);
        gl.uniform1f(fxLoc.time, tSec);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // 3. Ship hull (native 3D .glb if loaded, otherwise 2.5D PBR normal+ORM hull)
      if (loadedGlb && loadedGlb.submeshes.length > 0 && glbProg && glbLoc && glbVao) {
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.clearDepth(1.0);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.disable(gl.BLEND);

        gl.useProgram(glbProg);
        gl.uniform2f(glbLoc.res, pxW, pxH);
        gl.uniform3f(glbLoc.center, loadedGlb.center[0], loadedGlb.center[1], loadedGlb.center[2]);
        gl.uniform1f(glbLoc.normScale, loadedGlb.normScale);
        gl.uniform1f(glbLoc.zoom, st.zoom);
        gl.uniform1f(glbLoc.yaw, st.yaw);
        gl.uniform1f(glbLoc.pitch, st.pitch);
        gl.uniform3f(glbLoc.sunDir, sunX, sunY, sunZ);
        gl.uniform3f(glbLoc.liveryRgb, st.liveryRgb[0], st.liveryRgb[1], st.liveryRgb[2]);
        gl.uniform3f(glbLoc.emissiveRgb, st.emissiveRgb[0], st.emissiveRgb[1], st.emissiveRgb[2]);
        gl.uniform1f(glbLoc.hasEmissiveOverride, st.hasEmissiveOverride ? 1.0 : 0.0);
        gl.uniform1i(glbLoc.baseColorTex, 0);
        gl.uniform1i(glbLoc.ormTex, 1);
        gl.uniform1i(glbLoc.emissiveTex, 2);

        gl.bindVertexArray(glbVao);
        for (let s = 0; s < loadedGlb.submeshes.length; s++) {
          const sm = loadedGlb.submeshes[s];
          gl.uniform4f(
            glbLoc.baseColorFactor,
            sm.baseColorFactor[0],
            sm.baseColorFactor[1],
            sm.baseColorFactor[2],
            sm.baseColorFactor[3]
          );
          gl.uniform3f(
            glbLoc.emissiveFactor,
            sm.emissiveFactor[0],
            sm.emissiveFactor[1],
            sm.emissiveFactor[2]
          );
          gl.uniform1f(glbLoc.metallicFactor, sm.metallicFactor);
          gl.uniform1f(glbLoc.roughnessFactor, sm.roughnessFactor);

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, sm.baseColorTex);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, sm.ormTex);
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, sm.emissiveTex);

          gl.bindBuffer(gl.ARRAY_BUFFER, sm.vbo);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
          gl.enableVertexAttribArray(2);
          gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sm.ibo);
          gl.drawElements(gl.TRIANGLES, sm.indexCount, sm.indexType, 0);
        }
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.DEPTH_TEST);
      } else if (shipProg && shipLoc) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(quadVao);
        gl.useProgram(shipProg);

        gl.uniform2f(shipLoc.res, pxW, pxH);
        gl.uniform1f(shipLoc.scale, 1.12 * st.zoom);
        gl.uniform1f(shipLoc.yaw, st.yaw + rotOffset);
        gl.uniform1f(shipLoc.pitch, st.pitch);
        gl.uniform3f(shipLoc.sunDir, sunX, sunY, sunZ);
        gl.uniform3f(shipLoc.liveryRgb, st.liveryRgb[0], st.liveryRgb[1], st.liveryRgb[2]);
        gl.uniform3f(shipLoc.emissiveRgb, st.emissiveRgb[0], st.emissiveRgb[1], st.emissiveRgb[2]);
        gl.uniform1f(shipLoc.hasEmissiveOverride, st.hasEmissiveOverride ? 1.0 : 0.0);
        gl.uniform1f(shipLoc.time, tSec);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, session.diffTex ?? fallbackDiff);
        gl.uniform1i(shipLoc.diffuse, 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, session.normTex ?? fallbackNorm);
        gl.uniform1i(shipLoc.normal, 1);

        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, session.ormTex ?? fallbackOrm);
        gl.uniform1i(shipLoc.orm, 2);

        const lutTex = syncCosmeticKitLutTexture(gl, lutState, st.draftKit);
        const lutRow = st.draftKit
          ? lutState.draftRow
          : getCosmeticKitLutRow(st.cosmeticKitWireId);
        if (lutTex && shipLoc.cosmeticLut !== null) {
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, lutTex);
          gl.uniform1i(shipLoc.cosmeticLut, 3);
        }
        if (shipLoc.kitLutRow !== null) {
          gl.uniform1i(shipLoc.kitLutRow, lutRow);
        }

        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // 4. Optional faction-locked shield preview shell (with kit pattern + impact ripple flash)
      if (st.showShield && fxProg && fxLoc) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.bindVertexArray(quadVao);
        gl.useProgram(fxProg);
        gl.uniform2f(fxLoc.res, pxW, pxH);
        gl.uniform1f(fxLoc.scale, 1.44 * st.zoom);
        gl.uniform1f(fxLoc.yaw, 0);
        gl.uniform1f(fxLoc.pitch, st.pitch * 0.45);
        gl.uniform1i(fxLoc.mode, 1);
        gl.uniform3f(fxLoc.color, st.shieldRgb[0], st.shieldRgb[1], st.shieldRgb[2]);
        gl.uniform3f(fxLoc.color2, st.shieldImpactRgb[0], st.shieldImpactRgb[1], st.shieldImpactRgb[2]);
        gl.uniform3f(fxLoc.color3, 1, 1, 1);
        gl.uniform4f(
          fxLoc.fxParams,
          st.draftKit?.shieldPattern ?? 0,
          st.draftKit?.shieldHexScale ?? 1.0,
          st.draftKit?.shieldPulseSpeed ?? 1.0,
          st.draftKit?.shieldFresnelPower ?? 2.4
        );
        const impProg = st.impactTimer > 0 ? 1.0 - st.impactTimer / 0.55 : 0.0;
        gl.uniform1f(fxLoc.impactProg, impProg);
        gl.uniform1f(fxLoc.time, tSec);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // 5. Optional looping projectile + tracer + muzzle flash test fire
      if (st.showProjTest && fxProg && fxLoc && !loadedGlb) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.bindVertexArray(quadVao);
        gl.useProgram(fxProg);
        gl.uniform2f(fxLoc.res, pxW, pxH);
        gl.uniform1f(fxLoc.scale, 1.55 * st.zoom);
        gl.uniform1f(fxLoc.yaw, st.yaw);
        gl.uniform1f(fxLoc.pitch, st.pitch);
        gl.uniform1i(fxLoc.mode, 2);
        gl.uniform3f(fxLoc.color, st.projCoreRgb[0], st.projCoreRgb[1], st.projCoreRgb[2]);
        gl.uniform3f(fxLoc.color2, st.projGlowRgb[0], st.projGlowRgb[1], st.projGlowRgb[2]);
        gl.uniform3f(fxLoc.color3, st.muzzleRgb[0], st.muzzleRgb[1], st.muzzleRgb[2]);
        gl.uniform4f(fxLoc.fxParams, 0, 0, 0, 0);
        gl.uniform1f(fxLoc.impactProg, 0);
        gl.uniform1f(fxLoc.time, tSec);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      session.disposed = true;
      if (glSessionRef.current === session) {
        glSessionRef.current = null;
      }
      cancelAnimationFrame(rafId);

      if (!gl.isContextLost()) {
        if (session.loadedGlb) destroyGlbGpuMesh(gl, session.loadedGlb);
        session.loadedGlb = null;
        destroyGlbFallbackTextures(gl, glbFallbacks);
        if (session.diffTex) gl.deleteTexture(session.diffTex);
        if (session.normTex) gl.deleteTexture(session.normTex);
        if (session.ormTex) gl.deleteTexture(session.ormTex);
        session.diffTex = null;
        session.normTex = null;
        session.ormTex = null;
        if (fallbackDiff) gl.deleteTexture(fallbackDiff);
        if (fallbackNorm) gl.deleteTexture(fallbackNorm);
        if (fallbackOrm) gl.deleteTexture(fallbackOrm);
        destroyCosmeticKitLutGlState(gl, lutState);
        if (quadVbo) gl.deleteBuffer(quadVbo);
        if (quadVao) gl.deleteVertexArray(quadVao);
        if (glbVao) gl.deleteVertexArray(glbVao);
        if (bgProg) gl.deleteProgram(bgProg);
        if (shipProg) gl.deleteProgram(shipProg);
        if (fxProg) gl.deleteProgram(fxProg);
        if (glbProg) gl.deleteProgram(glbProg);
        // Immediately release browser WebGL context slot so the main arena context is never evicted
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    };
  }, [webgl2Supported]);

  // Swap per-unit textures & .glb mesh without losing the WebGL2 context
  useEffect(() => {
    const session = glSessionRef.current;
    if (!webgl2Supported || !session || session.disposed || session.gl.isContextLost()) return;

    const { gl, aniso, glbFallbacks } = session;
    let cancelled = false;
    const abortController = new AbortController();

    session.rotOffset = getUnitRotationOffset(unitType);

    let localDiffTex: WebGLTexture | null = null;
    let localNormTex: WebGLTexture | null = null;
    let localOrmTex: WebGLTexture | null = null;
    let localGlb: GlbGpuMesh | null = null;

    const uploadUnitTextures = () => {
      if (cancelled || session.disposed || gl.isContextLost()) return;
      const dImg = getUnitSpriteImage(unitType);
      const nImg = getUnitNormalImage(unitType);
      const oImg = getUnitOrmImage(unitType);
      if (dImg && !localDiffTex) {
        localDiffTex = uploadMipmappedTexture(gl, dImg, aniso);
        session.diffTex = localDiffTex;
      }
      if (nImg && !localNormTex) {
        localNormTex = uploadMipmappedTexture(gl, nImg, aniso);
        session.normTex = localNormTex;
      }
      if (oImg && !localOrmTex) {
        localOrmTex = uploadMipmappedTexture(gl, oImg, aniso);
        session.ormTex = localOrmTex;
      }
    };

    uploadUnitTextures();
    void Promise.all([preloadUnitSprites(), preloadUnitNormalMaps(), preloadUnitOrmMaps()]).then(
      uploadUnitTextures
    );

    if (effectiveGlbUrl) {
      void fetch(effectiveGlbUrl, { signal: abortController.signal })
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((buf) => {
          if (!buf || cancelled || session.disposed || gl.isContextLost()) return;
          const parsed = parseGlb(buf);
          localGlb = uploadGlbToGpu(gl, parsed, unitType, aniso, glbFallbacks);
          session.loadedGlb = localGlb;
        })
        .catch(() => {
          // Graceful fallback to 2.5D PBR ship hull
        });
    }

    return () => {
      cancelled = true;
      abortController.abort();
      if (!session.disposed && !gl.isContextLost()) {
        if (localGlb) {
          destroyGlbGpuMesh(gl, localGlb);
          if (session.loadedGlb === localGlb) session.loadedGlb = null;
        }
        if (localDiffTex) {
          gl.deleteTexture(localDiffTex);
          if (session.diffTex === localDiffTex) session.diffTex = null;
        }
        if (localNormTex) {
          gl.deleteTexture(localNormTex);
          if (session.normTex === localNormTex) session.normTex = null;
        }
        if (localOrmTex) {
          gl.deleteTexture(localOrmTex);
          if (session.ormTex === localOrmTex) session.ormTex = null;
        }
      }
    };
  }, [webgl2Supported, unitType, effectiveGlbUrl]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current;
    st.dragging = true;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current;
    if (!st.dragging) return;
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    st.yaw += dx * 0.012;
    st.pitch = Math.max(-0.85, Math.min(0.85, st.pitch + dy * 0.008));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    stateRef.current.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Attach non-passive wheel listener so preventDefault() stops ancestor scroll without browser warnings
  useEffect(() => {
    if (!webgl2Supported) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const st = stateRef.current;
      const next = st.zoom * (e.deltaY > 0 ? 0.92 : 1.08);
      st.zoom = Math.max(0.65, Math.min(2.2, next));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [webgl2Supported]);

  const handleResetView = () => {
    const st = stateRef.current;
    st.yaw = 0;
    st.pitch = 0.24;
    st.zoom = 1.08;
    st.sunAzimuth = -0.72;
  };

  const fallbackSpriteUrl = useMemo(() => {
    const fn = UNIT_ASSET_FILENAMES[unitType] || 'flagship.png';
    return SPRITE_MANIFEST[fn]?.url || '';
  }, [unitType]);

  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-md border border-[var(--spa-border-dim)] bg-[#060b16] select-none ${className}`}
    >
      {/* WebGL2 Hangar Viewport */}
      <div className="relative flex-1 min-h-[240px] w-full overflow-hidden">
        {webgl2Supported ? (
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="block h-full w-full cursor-grab active:cursor-grabbing touch-none"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#060b16] p-6">
            {fallbackSpriteUrl ? (
              <img
                src={fallbackSpriteUrl}
                alt={unitDisplayName || unitType}
                className="max-h-48 max-w-48 object-contain"
              />
            ) : (
              <span className="font-mono text-xs text-slate-400">Preview Unavailable</span>
            )}
          </div>
        )}

        {/* Top-Left Unit Title Overlay */}
        <div className="pointer-events-none absolute top-2.5 left-3 flex items-center gap-2">
          <Eye className="size-3.5 text-[var(--spa-cyan)]" />
          <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-100">
            {unitDisplayName || unitType}
          </span>
          <span className="rounded border border-cyan-500/30 bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
            {webgl2Supported ? 'GGX LIVE' : '2D FALLBACK'}
          </span>
        </div>

        {/* Top-Right Hangar Controls */}
        {showControls && (
          <div className="absolute top-2 right-2 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setAutoSpin((v) => !v)}
              title={autoSpin ? 'Pause Turntable' : 'Resume Turntable'}
              className="flex size-7 items-center justify-center rounded border border-slate-700/80 bg-slate-950/80 text-slate-200 hover:border-cyan-400/70 hover:text-cyan-300 cursor-pointer"
            >
              {autoSpin ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setShowTrail((v) => !v)}
              title="Toggle Thruster Trail"
              className={`flex size-7 items-center justify-center rounded border bg-slate-950/80 cursor-pointer ${
                showTrail
                  ? 'border-amber-400/70 text-amber-300'
                  : 'border-slate-700/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowShield((v) => !v)}
              title="Toggle Shield Shell Preview"
              className={`flex size-7 items-center justify-center rounded border bg-slate-950/80 cursor-pointer ${
                showShield
                  ? 'border-cyan-400/70 text-cyan-300'
                  : 'border-slate-700/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Shield className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowShield(true);
                stateRef.current.impactTimer = 0.55;
              }}
              title="Trigger Shield Impact Ripple"
              className="flex size-7 items-center justify-center rounded border border-slate-700/80 bg-slate-950/80 text-slate-300 hover:border-sky-400/70 hover:text-sky-300 cursor-pointer"
            >
              <Zap className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowProjTest((v) => !v)}
              title="Toggle Projectile & Tracer Test Fire"
              className={`flex size-7 items-center justify-center rounded border bg-slate-950/80 cursor-pointer ${
                showProjTest
                  ? 'border-rose-400/70 text-rose-300'
                  : 'border-slate-700/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Crosshair className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              title="Reset Orbit & Zoom"
              className="flex size-7 items-center justify-center rounded border border-slate-700/80 bg-slate-950/80 text-slate-200 hover:border-cyan-400/70 hover:text-cyan-300 cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>
        )}

        {/* Bottom Hint */}
        <div className="pointer-events-none absolute bottom-2 left-3 font-mono text-[10px] text-slate-400/90">
          Drag to orbit · Scroll to zoom
        </div>
      </div>

      {/* Optional Database-Driven Livery / Trail / Shield Selector Strip */}
      {showControls &&
        ((liveryOptions && liveryOptions.length > 0) ||
          (trailOptions && trailOptions.length > 0) ||
          (shieldOptions && shieldOptions.length > 0)) && (
          <div className="flex flex-col gap-2 border-t border-[var(--spa-border-dim)] bg-slate-950/90 p-3">
            {liveryOptions && liveryOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 font-mono text-[10px] uppercase text-slate-400">Livery</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalLiveryId(0);
                    onSelectLivery?.(0);
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                    activeLiveryId === 0
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Standard
                </button>
                {liveryOptions.map((opt) => (
                  <button
                    key={opt.wireId}
                    type="button"
                    onClick={() => {
                      setLocalLiveryId(opt.wireId);
                      onSelectLivery?.(opt.wireId);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                      activeLiveryId === opt.wireId
                        ? 'border-cyan-400 bg-cyan-500/20 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {opt.primaryHex && (
                      <span
                        className="inline-block size-2.5 rounded-[2px] border border-black/50"
                        style={{ backgroundColor: opt.primaryHex }}
                      />
                    )}
                    <span>{opt.displayName}</span>
                    {!opt.owned && opt.priceCents !== undefined && (
                      <span className="text-amber-300">{formatPriceCents(opt.priceCents)}</span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {trailOptions && trailOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 font-mono text-[10px] uppercase text-slate-400">Trail</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalTrailId(0);
                    onSelectTrail?.(0);
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                    activeTrailId === 0
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Standard
                </button>
                {trailOptions.map((opt) => (
                  <button
                    key={opt.wireId}
                    type="button"
                    onClick={() => {
                      setLocalTrailId(opt.wireId);
                      setShowTrail(true);
                      onSelectTrail?.(opt.wireId);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                      activeTrailId === opt.wireId
                        ? 'border-amber-400 bg-amber-500/20 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {opt.trailHex && (
                      <span
                        className="inline-block size-2.5 rounded-[2px] border border-black/50"
                        style={{ backgroundColor: opt.trailHex }}
                      />
                    )}
                    <span>{opt.displayName}</span>
                    {!opt.owned && opt.priceCents !== undefined && (
                      <span className="text-amber-300">{formatPriceCents(opt.priceCents)}</span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {shieldOptions && shieldOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 font-mono text-[10px] uppercase text-slate-400">Shield</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalShieldId(0);
                    onSelectShield?.(0);
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                    activeShieldId === 0
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Standard
                </button>
                {shieldOptions.map((opt) => (
                  <button
                    key={opt.wireId}
                    type="button"
                    onClick={() => {
                      setLocalShieldId(opt.wireId);
                      setShowShield(true);
                      onSelectShield?.(opt.wireId);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                      activeShieldId === opt.wireId
                        ? 'border-cyan-400 bg-cyan-500/20 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {opt.shieldHex && (
                      <span
                        className="inline-block size-2.5 rounded-[2px] border border-black/50"
                        style={{ backgroundColor: opt.shieldHex }}
                      />
                    )}
                    <span>{opt.displayName}</span>
                    {!opt.owned && opt.priceCents !== undefined && (
                      <span className="text-amber-300">{formatPriceCents(opt.priceCents)}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
    </div>
  );
};
