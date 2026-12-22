// src/renderer/webgl2/celestialShaders.ts
// GPU Sphere-Projected Planets/Gas Giants/Moons renderer + procedural Asteroid Normal Map baker.
// Uses analytic sphere normals, lightweight 3-octave FBM, sector-sun twilight terminator,
// atmospheric Fresnel limb + outer scattering halo, shared 32-light std140 UBO, and surface node decals.

import {
  DEFAULT_RESOURCE_COLORS,
  ENV_COMPONENT_KIND,
  ENV_OBJECT_TYPE,
  RenderableEnvObject,
} from '../../utils/envRenderer';
import type { WorldBounds } from '../viewportCamera';
import { AnisoInfo, createProgram, uploadMipmappedTexture } from './glUtils';
import { GLOW_RGB, SceneLightingCollector, resolveCachedHexRGB } from './sceneLighting';
import { LIT_SPRITE_VS } from './shaders';

const MAX_ASTEROID_NORMAL_DIM = 512;

/**
 * Shared predicate identifying EnvObjects rendered via the analytic GPU sphere pass
 * instead of flat 2D offscreen Canvas bakes.
 */
export function isGpuCelestialObject(obj: RenderableEnvObject): boolean {
  return (
    obj.objectType === ENV_OBJECT_TYPE.MajorWorld ||
    obj.objectType === ENV_OBJECT_TYPE.MineralPlanetoid ||
    obj.objectType === ENV_OBJECT_TYPE.GasGiant ||
    obj.objectType === ENV_OBJECT_TYPE.Moon
  );
}

const CELESTIAL_FS = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_worldPos;
out vec4 outColor;

uniform vec3 u_baseColor;   // sRGB primary body color
uniform vec3 u_accentColor; // sRGB secondary / band / continent color
uniform vec3 u_atmoColor;   // sRGB atmosphere scattering tint
uniform vec4 u_params;      // x: rotSpeed, y: atmoStrength, z: seed, w: mode (0=gas, 1=world, 2=moon/rock)
uniform float u_quadExtent; // quad half-extent / sphere radius (>= 1.15)
uniform float u_time;
uniform float u_linearMode;

layout(std140) uniform LightsBlock {
  vec4 u_lightMeta;       // x: float(lightCount)
  vec4 u_lightPosRad[32]; // xy: worldPos, z: radius, w: heightZ
  vec4 u_lightColor[32];  // rgb: linear color * intensity, w: unused
};

vec3 toLin(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Fast 3-octave FBM (Intel iGPU friendly)
float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * valueNoise(p);
    p = rot * p * 2.04 + vec2(7.1, 13.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 p = (v_uv * 2.0 - 1.0) * u_quadExtent;
  float r2 = dot(p, p);
  float r = sqrt(r2);
  if (r > u_quadExtent) discard;

  vec3 sunDir = normalize(vec3(-0.55, -0.48, 0.68));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 baseLin = toLin(u_baseColor);
  vec3 accentLin = toLin(u_accentColor);
  vec3 atmoLin = toLin(u_atmoColor);

  float rotSpeed = u_params.x;
  float atmoStrength = u_params.y;
  float seed = u_params.z;
  float mode = u_params.w;

  // Outer atmospheric scattering halo / gas giant envelope (r > 1.0)
  if (r > 1.0) {
    float span = max(0.08, u_quadExtent - 1.0);
    float t = clamp((r - 1.0) / span, 0.0, 1.0);
    vec2 dir = p / max(r, 0.0001);
    float sunLimb = smoothstep(-0.40, 0.72, dot(vec3(dir, 0.16), sunDir));
    float haloDecay = pow(1.0 - t, mode < 0.5 ? 1.85 : 2.6);

    // Subtle gas-zone outer boundary ring for Gas Giants when envelope extends past core
    float gasOuterRing = 0.0;
    if (mode < 0.5 && span > 0.25) {
      float swirl = 0.82 + 0.18 * sin(atan(dir.y, dir.x) * 4.0 + u_time * 0.35 + seed * 6.2831);
      gasOuterRing = exp(-abs(t - 0.92) * 26.0) * 0.28 * swirl;
    }

    float hdrScale = u_linearMode > 0.5 ? 1.45 : 1.0;
    float alpha = clamp((haloDecay * (0.20 + 0.65 * sunLimb) * atmoStrength) + gasOuterRing, 0.0, 0.88);
    if (alpha < 0.004) discard;
    vec3 col = atmoLin * ((0.55 + 0.95 * sunLimb) * hdrScale);
    if (u_linearMode < 0.5) {
      col = col / (col + vec3(1.0));
      col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
    }
    outColor = vec4(col, alpha);
    return;
  }

  // Analytic 3D sphere normal
  float z = sqrt(max(0.0, 1.0 - r2));
  vec3 N = vec3(p.x, p.y, z);

  // Spherical coordinates with slow axial rotation
  float lon = atan(N.x, max(N.z, 0.0001)) + u_time * rotSpeed + seed * 6.2831;
  float lat = asin(clamp(N.y, -1.0, 1.0));

  vec3 albedo = baseLin;
  float roughness = 0.72;
  float specMask = 0.12;
  vec3 nightEmissive = vec3(0.0);

  if (mode < 0.5) {
    // Mode 0: Banded Gas Giant with zonal jets & turbulent storm bands
    float turb = fbm3(vec2(lon * 1.45, lat * 3.8) + vec2(seed * 5.0, 0.0));
    float warp = fbm3(vec2(lon * 2.6 - u_time * 0.02, lat * 6.2 + turb * 1.6));
    float bands = 0.5 + 0.5 * sin(lat * 11.5 + turb * 3.2 + warp * 1.4);
    float fineBand = 0.5 + 0.5 * cos(lat * 23.0 - turb * 2.4);
    albedo = mix(baseLin * 0.72, accentLin * 1.15, bands * 0.78 + fineBand * 0.22);
    // Subtle storm oval highlight
    float storm = smoothstep(0.66, 0.88, warp) * (1.0 - abs(lat) * 0.65);
    albedo = mix(albedo, mix(accentLin, vec3(0.95, 0.90, 0.82), 0.35), storm * 0.48);
    roughness = 0.64;
    specMask = 0.16;
  } else if (mode < 1.5) {
    // Mode 1: Major World (continents, oceans, drifting wispy clouds & faint night-side lights)
    vec2 landUv = vec2(lon * 1.85, lat * 2.25) + vec2(seed * 9.3, seed * 4.7);
    float continent = fbm3(landUv);
    float landMask = smoothstep(0.46, 0.56, continent);
    vec3 oceanCol = mix(baseLin * 0.42, vec3(0.02, 0.11, 0.22), 0.52);
    vec3 landCol = mix(baseLin * 0.95, accentLin * 1.12, smoothstep(0.54, 0.82, continent));
    // Polar ice caps
    float polar = smoothstep(0.72, 0.94, abs(N.y) + (continent - 0.5) * 0.18);
    albedo = mix(oceanCol, landCol, landMask);
    albedo = mix(albedo, vec3(0.76, 0.84, 0.92), polar * 0.72);

    // Drifting thin atmospheric clouds
    float clouds = fbm3(vec2(lon * 2.4 - u_time * 0.018, lat * 3.1) + vec2(seed * 3.1, 11.4));
    float cloudMask = smoothstep(0.54, 0.78, clouds) * 0.58;
    albedo = mix(albedo, vec3(0.88, 0.92, 0.98), cloudMask);

    roughness = mix(0.28, 0.82, clamp(landMask + cloudMask, 0.0, 1.0));
    specMask = mix(0.68, 0.08, clamp(landMask + cloudMask, 0.0, 1.0));

    // Subtle warm city / magma glow on deep night side of continents
    float spark = valueNoise(landUv * 5.2);
    float cityPin = smoothstep(0.78, 0.94, spark) * landMask * (1.0 - cloudMask * 0.75);
    nightEmissive = vec3(1.0, 0.62, 0.24) * cityPin * 0.55;
  } else {
    // Mode 2: Moon / Mineral Planetoid (cratered regolith & rocky ridges)
    vec2 rockUv = vec2(lon * 2.6, lat * 2.8) + vec2(seed * 11.7, seed * 6.3);
    float h0 = fbm3(rockUv);
    float h1 = fbm3(rockUv * 2.1 + vec2(3.7, 8.2));
    float crater = smoothstep(0.22, 0.44, h1);
    float ridge = smoothstep(0.58, 0.84, h0);
    albedo = mix(baseLin * 0.55, accentLin * 1.08, h0 * 0.72 + ridge * 0.28);
    albedo *= 0.78 + 0.26 * crater;

    // Perturb sphere normal slightly for rocky micro-relief
    vec3 reliefN = normalize(N + vec3((h1 - 0.5) * 0.28, (h0 - 0.5) * 0.28, 0.0));
    N = reliefN;
    roughness = 0.84;
    specMask = 0.14 + ridge * 0.18;
  }

  // Day/Night Terminator aligned to Sector Sun + twilight atmospheric scatter band
  float rawNdotL = dot(N, sunDir);
  float dayTerm = smoothstep(-0.18, 0.25, rawNdotL);
  float diffSun = max(0.0, rawNdotL) * 0.88 + dayTerm * 0.18;
  float twilight = exp(-pow((rawNdotL + 0.02) / 0.16, 2.0)) * atmoStrength;

  // Sun specular highlight (oceans / icy ridges / dense clouds)
  vec3 H = normalize(sunDir + viewDir);
  float specExp = mix(10.0, 44.0, 1.0 - roughness);
  float sunSpec = pow(max(dot(N, H), 0.0), specExp) * specMask * max(0.0, rawNdotL);

  vec3 sunCol = vec3(1.32, 1.24, 1.12);
  vec3 twilightCol = mix(atmoLin, vec3(1.0, 0.42, 0.18), 0.35);
  vec3 ambient = albedo * vec3(0.032, 0.045, 0.072);
  vec3 lit = ambient
           + albedo * sunCol * diffSun
           + sunCol * sunSpec * 0.85
           + twilightCol * twilight * 0.36;

  // Dynamic 32-Light UBO combat reflections on hemisphere
  int lightCount = int(u_lightMeta.x + 0.5);
  for (int i = 0; i < 32; i++) {
    if (i >= lightCount) break;
    vec4 lp = u_lightPosRad[i];
    vec2 toL = lp.xy - v_worldPos;
    float distSq = dot(toL, toL);
    float rad = lp.z * 1.45;
    if (distSq >= rad * rad) continue;
    float dist = sqrt(distSq);
    float att = 1.0 - (dist / rad);
    att = att * att;
    vec3 lDir = normalize(vec3(toL, lp.w + 32.0));
    float ndl = max(0.0, (dot(N, lDir) + 0.16) / 1.16);
    lit += albedo * u_lightColor[i].rgb * (ndl * att * 1.65);
  }

  // Night-side city/magma glow (visible only on dark hemisphere)
  float nightMask = smoothstep(0.08, -0.32, rawNdotL);
  lit += nightEmissive * nightMask * (u_linearMode > 0.5 ? 1.55 : 0.9);

  // Atmospheric Fresnel limb rim
  float fresnel = pow(1.0 - clamp(N.z, 0.0, 1.0), 3.2);
  float rimSun = smoothstep(-0.25, 0.50, rawNdotL);
  float hdrRim = u_linearMode > 0.5 ? 1.75 : 1.05;
  lit += atmoLin * fresnel * (0.14 + 1.05 * rimSun) * atmoStrength * hdrRim;

  // Crisp anti-aliased sphere edge blending smoothly into outer halo
  float edgeAlpha = smoothstep(1.0, 0.978, r);
  float haloEdge = atmoStrength * (0.20 + 0.65 * rimSun) * (1.0 - edgeAlpha);
  float finalAlpha = clamp(edgeAlpha + haloEdge, 0.0, 1.0);

  vec3 finalRgb = lit;
  if (u_linearMode < 0.5) {
    finalRgb = finalRgb / (finalRgb + vec3(1.0));
    finalRgb = pow(clamp(finalRgb, 0.0, 1.0), vec3(1.0 / 2.2));
  }

  outColor = vec4(finalRgb, finalAlpha);
}
`;

// Lightweight analytic decal shader for harvestable CaveMouth / CraterNode / ResourceNode spots on GPU planets
const SURFACE_NODE_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
out vec4 outColor;

uniform vec3 u_color;   // sRGB resource node color
uniform float u_isNode; // 1.0 = active glowing resource crater, 0.0 = dark cave mouth
uniform float u_time;
uniform float u_linearMode;

void main() {
  vec2 p = v_uv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  vec3 colLin = u_linearMode > 0.5 ? pow(max(u_color, vec3(0.0)), vec3(2.2)) : u_color;
  float cavity = smoothstep(0.76, 0.35, r);
  float rim = exp(-abs(r - 0.72) * 14.0);
  float pulse = 0.84 + 0.16 * sin(u_time * 3.0);

  if (u_isNode > 0.5) {
    float core = smoothstep(0.46, 0.08, r);
    float outerGlow = exp(-r * 3.2) * 0.55;
    float hdr = u_linearMode > 0.5 ? 2.1 : 1.0;
    vec3 hot = mix(colLin, vec3(1.0), 0.38);
    vec3 rgb = vec3(0.02, 0.03, 0.06) * cavity
             + colLin * (rim * 1.15 + outerGlow * 0.9) * pulse * hdr
             + hot * core * 0.95 * pulse * hdr;
    float a = clamp(cavity * 0.72 + rim * 0.92 + core * 0.95 + outerGlow, 0.0, 1.0) * smoothstep(1.0, 0.82, r);
    if (a < 0.004) discard;
    outColor = vec4(rgb, a);
  } else {
    vec3 rgb = vec3(0.015, 0.02, 0.04) * cavity + colLin * rim * 0.7;
    float a = clamp(cavity * 0.78 + rim * 0.82, 0.0, 1.0) * smoothstep(1.0, 0.82, r);
    if (a < 0.004) discard;
    outColor = vec4(rgb, a);
  }
}
`;

interface CelestialLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  spritePos: WebGLUniformLocation | null;
  spriteSize: WebGLUniformLocation | null;
  rot: WebGLUniformLocation | null;
  baseColor: WebGLUniformLocation | null;
  accentColor: WebGLUniformLocation | null;
  atmoColor: WebGLUniformLocation | null;
  params: WebGLUniformLocation | null;
  quadExtent: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
}

interface SurfaceNodeLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  spritePos: WebGLUniformLocation | null;
  spriteSize: WebGLUniformLocation | null;
  rot: WebGLUniformLocation | null;
  color: WebGLUniformLocation | null;
  isNode: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
}

// Reused scratch canvases for generating cached asteroid normal maps on map load (zero 60Hz GC)
let asteroidSampleCanvas: HTMLCanvasElement | null = null;
let asteroidNormCanvas: HTMLCanvasElement | null = null;

/**
 * Generates a cached tangent-space normal map for baked solid EnvObjects (asteroids, belts, comets)
 * from alpha bevel + 3x3 luminance Sobel so solid rocks dynamically catch weapon/explosion lights.
 */
export function generateEnvNormalTexture(
  gl: WebGL2RenderingContext,
  bakedCanvas: HTMLCanvasElement,
  aniso: AnisoInfo
): WebGLTexture | null {
  const srcW = bakedCanvas.width;
  const srcH = bakedCanvas.height;
  if (srcW < 4 || srcH < 4) return null;

  const scale = Math.min(1, MAX_ASTEROID_NORMAL_DIM / Math.max(srcW, srcH));
  const w = Math.max(4, Math.round(srcW * scale));
  const h = Math.max(4, Math.round(srcH * scale));

  if (!asteroidSampleCanvas) asteroidSampleCanvas = document.createElement('canvas');
  if (!asteroidNormCanvas) asteroidNormCanvas = document.createElement('canvas');
  if (asteroidSampleCanvas.width !== w) asteroidSampleCanvas.width = w;
  if (asteroidSampleCanvas.height !== h) asteroidSampleCanvas.height = h;
  if (asteroidNormCanvas.width !== w) asteroidNormCanvas.width = w;
  if (asteroidNormCanvas.height !== h) asteroidNormCanvas.height = h;

  const sCtx = asteroidSampleCanvas.getContext('2d', { willReadFrequently: true });
  const nCtx = asteroidNormCanvas.getContext('2d');
  if (!sCtx || !nCtx) return null;

  sCtx.clearRect(0, 0, w, h);
  sCtx.drawImage(bakedCanvas, 0, 0, w, h);

  const src = sCtx.getImageData(0, 0, w, h).data;
  const heightBuf = new Float32Array(w * h);
  const alphaBuf = new Float32Array(w * h);

  for (let i = 0, p = 0; p < w * h; i += 4, p++) {
    const a = src[i + 3] / 255;
    alphaBuf[p] = a;
    if (a > 0.01) {
      const lum = (0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]) / 255;
      // Blend alpha edge silhouette with surface luminance to produce chiseled rocky facets
      heightBuf[p] = a * (0.45 + 0.55 * lum);
    }
  }

  const outImg = nCtx.createImageData(w, h);
  const out = outImg.data;
  const strength = 3.2;

  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w - 1 ? x + 1 : w - 1;
      const idx = y * w + x;
      const o = idx * 4;

      if (alphaBuf[idx] < 0.01) {
        out[o] = 128;
        out[o + 1] = 128;
        out[o + 2] = 255;
        out[o + 3] = 255;
        continue;
      }

      const tl = heightBuf[ym * w + xm];
      const tc = heightBuf[ym * w + x];
      const tr = heightBuf[ym * w + xp];
      const ml = heightBuf[y * w + xm];
      const mr = heightBuf[y * w + xp];
      const bl = heightBuf[yp * w + xm];
      const bc = heightBuf[yp * w + x];
      const br = heightBuf[yp * w + xp];

      const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);

      let nx = -gx * strength;
      let ny = -gy * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      out[o] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      out[o + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      out[o + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      out[o + 3] = 255;
    }
  }

  nCtx.putImageData(outImg, 0, 0);
  return uploadMipmappedTexture(gl, asteroidNormCanvas, aniso);
}

export class CelestialRenderer {
  private sphereProg: WebGLProgram | null = null;
  private sphereLoc: CelestialLocations | null = null;
  private nodeProg: WebGLProgram | null = null;
  private nodeLoc: SurfaceNodeLocations | null = null;

  public init(gl: WebGL2RenderingContext, lighting: SceneLightingCollector): void {
    this.sphereProg = createProgram(gl, LIT_SPRITE_VS, CELESTIAL_FS);
    if (this.sphereProg) {
      lighting.bindProgramLightsBlock(gl, this.sphereProg);
      this.sphereLoc = {
        viewSize: gl.getUniformLocation(this.sphereProg, 'u_viewSize'),
        cam: gl.getUniformLocation(this.sphereProg, 'u_cam'),
        spritePos: gl.getUniformLocation(this.sphereProg, 'u_spritePos'),
        spriteSize: gl.getUniformLocation(this.sphereProg, 'u_spriteSize'),
        rot: gl.getUniformLocation(this.sphereProg, 'u_rot'),
        baseColor: gl.getUniformLocation(this.sphereProg, 'u_baseColor'),
        accentColor: gl.getUniformLocation(this.sphereProg, 'u_accentColor'),
        atmoColor: gl.getUniformLocation(this.sphereProg, 'u_atmoColor'),
        params: gl.getUniformLocation(this.sphereProg, 'u_params'),
        quadExtent: gl.getUniformLocation(this.sphereProg, 'u_quadExtent'),
        time: gl.getUniformLocation(this.sphereProg, 'u_time'),
        linearMode: gl.getUniformLocation(this.sphereProg, 'u_linearMode'),
      };
    }

    this.nodeProg = createProgram(gl, LIT_SPRITE_VS, SURFACE_NODE_FS);
    if (this.nodeProg) {
      this.nodeLoc = {
        viewSize: gl.getUniformLocation(this.nodeProg, 'u_viewSize'),
        cam: gl.getUniformLocation(this.nodeProg, 'u_cam'),
        spritePos: gl.getUniformLocation(this.nodeProg, 'u_spritePos'),
        spriteSize: gl.getUniformLocation(this.nodeProg, 'u_spriteSize'),
        rot: gl.getUniformLocation(this.nodeProg, 'u_rot'),
        color: gl.getUniformLocation(this.nodeProg, 'u_color'),
        isNode: gl.getUniformLocation(this.nodeProg, 'u_isNode'),
        time: gl.getUniformLocation(this.nodeProg, 'u_time'),
        linearMode: gl.getUniformLocation(this.nodeProg, 'u_linearMode'),
      };
    }
  }

  public render(
    gl: WebGL2RenderingContext,
    quadVAO: WebGLVertexArrayObject,
    envObjects: readonly RenderableEnvObject[],
    colorByResourceEnum: Record<number, string> | null,
    now: number,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    bounds: WorldBounds,
    linearMode: number
  ): void {
    if (!this.sphereProg || !this.sphereLoc || envObjects.length === 0) return;

    const resMap = colorByResourceEnum ?? DEFAULT_RESOURCE_COLORS;
    const tSec = (now * 0.001) % 3600;
    let boundSphere = false;
    let hasVisibleNodes = false;

    for (let i = 0; i < envObjects.length; i++) {
      const obj = envObjects[i];
      if (!isGpuCelestialObject(obj)) continue;

      const isGas = obj.objectType === ENV_OBJECT_TYPE.GasGiant;
      const isWorld = obj.objectType === ENV_OBJECT_TYPE.MajorWorld;

      // Determine body sphere radius, outer atmosphere radius, and color accents from components
      let sphereR = Math.max(24, obj.boundingRadius);
      let outerR = sphereR * 1.15;
      let coreHex: string | undefined;
      let deepHex: string | undefined;
      let outerHex: string | undefined;
      let coreX = obj.pos.x;
      let coreY = obj.pos.y;

      for (let j = 0; j < obj.components.length; j++) {
        const c = obj.components[j];
        if (isGas) {
          if (c.kind === ENV_COMPONENT_KIND.GasCore) {
            if (!coreHex && c.colorHex) coreHex = c.colorHex;
            coreX = c.pos.x;
            coreY = c.pos.y;
          } else if (c.kind === ENV_COMPONENT_KIND.GasDeep) {
            sphereR = Math.max(24, c.radius);
            if (c.colorHex) deepHex = c.colorHex;
            coreX = c.pos.x;
            coreY = c.pos.y;
          } else if (c.kind === ENV_COMPONENT_KIND.GasOuter) {
            outerR = Math.max(outerR, c.radius);
            if (c.colorHex) outerHex = c.colorHex;
          }
        } else if (c.kind === ENV_COMPONENT_KIND.SolidCore) {
          sphereR = Math.max(20, c.radius);
          coreX = c.pos.x;
          coreY = c.pos.y;
          if (c.colorHex) coreHex = c.colorHex;
        }
        if (
          c.kind === ENV_COMPONENT_KIND.CaveMouth ||
          c.kind === ENV_COMPONENT_KIND.CraterNode ||
          c.kind === ENV_COMPONENT_KIND.ResourceNode ||
          c.isNode
        ) {
          hasVisibleNodes = true;
        }
      }

      const quadExtent = isGas
        ? Math.max(1.15, Math.min(2.15, outerR / Math.max(1, sphereR)))
        : 1.15;
      const drawHalf = sphereR * quadExtent;

      if (
        coreX + drawHalf < bounds.minX ||
        coreX - drawHalf > bounds.maxX ||
        coreY + drawHalf < bounds.minY ||
        coreY - drawHalf > bounds.maxY
      ) {
        continue;
      }

      if (!boundSphere) {
        boundSphere = true;
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(quadVAO);
        gl.useProgram(this.sphereProg);
        gl.uniform2f(this.sphereLoc.viewSize, w, h);
        gl.uniform3f(this.sphereLoc.cam, camX, camY, scale);
        gl.uniform1f(this.sphereLoc.time, tSec);
        gl.uniform1f(this.sphereLoc.linearMode, linearMode);
      }

      let baseRgb: readonly [number, number, number];
      let accentRgb: readonly [number, number, number];
      let atmoRgb: readonly [number, number, number];
      let mode = 2.0;
      let rotSpeed = 0.018;
      let atmoStrength = 0.34;

      if (isGas) {
        mode = 0.0;
        rotSpeed = 0.036;
        atmoStrength = 0.92;
        baseRgb = resolveCachedHexRGB(deepHex || coreHex, [0.49, 0.13, 0.81]);
        accentRgb = resolveCachedHexRGB(outerHex || coreHex, [0.75, 0.52, 0.99]);
        atmoRgb = resolveCachedHexRGB(outerHex || deepHex, [0.72, 0.48, 1.0]);
      } else if (isWorld) {
        mode = 1.0;
        rotSpeed = 0.022;
        atmoStrength = 0.88;
        baseRgb = resolveCachedHexRGB(coreHex, [0.22, 0.45, 0.62]);
        accentRgb = [
          Math.min(1, baseRgb[0] * 1.28 + 0.08),
          Math.min(1, baseRgb[1] * 1.22 + 0.06),
          Math.min(1, baseRgb[2] * 1.1 + 0.04),
        ];
        atmoRgb = [
          Math.min(1, baseRgb[0] * 0.45 + 0.22),
          Math.min(1, baseRgb[1] * 0.55 + 0.42),
          Math.min(1, baseRgb[2] * 0.45 + 0.68),
        ];
      } else {
        // Moon / MineralPlanetoid
        mode = 2.0;
        rotSpeed = obj.objectType === ENV_OBJECT_TYPE.Moon ? 0.016 : 0.010;
        atmoStrength = obj.objectType === ENV_OBJECT_TYPE.MineralPlanetoid ? 0.42 : 0.24;
        baseRgb = resolveCachedHexRGB(coreHex, [0.42, 0.46, 0.54]);
        accentRgb = [
          Math.min(1, baseRgb[0] * 1.32 + 0.06),
          Math.min(1, baseRgb[1] * 1.28 + 0.06),
          Math.min(1, baseRgb[2] * 1.25 + 0.06),
        ];
        atmoRgb = [
          Math.min(1, baseRgb[0] * 0.6 + 0.24),
          Math.min(1, baseRgb[1] * 0.65 + 0.3),
          Math.min(1, baseRgb[2] * 0.7 + 0.42),
        ];
      }

      const seed = ((obj.id * 0.371) % 1 + 1) % 1;
      gl.uniform2f(this.sphereLoc.spritePos, coreX, coreY);
      gl.uniform2f(this.sphereLoc.spriteSize, drawHalf * 2, drawHalf * 2);
      gl.uniform2f(this.sphereLoc.rot, 1.0, 0.0);
      gl.uniform3f(this.sphereLoc.baseColor, baseRgb[0], baseRgb[1], baseRgb[2]);
      gl.uniform3f(this.sphereLoc.accentColor, accentRgb[0], accentRgb[1], accentRgb[2]);
      gl.uniform3f(this.sphereLoc.atmoColor, atmoRgb[0], atmoRgb[1], atmoRgb[2]);
      gl.uniform4f(this.sphereLoc.params, rotSpeed, atmoStrength, seed, mode);
      gl.uniform1f(this.sphereLoc.quadExtent, quadExtent);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // Render crisp glowing harvestable crater/cave-mouth decals on top of GPU planets
    if (hasVisibleNodes && this.nodeProg && this.nodeLoc) {
      let boundNodes = false;
      for (let i = 0; i < envObjects.length; i++) {
        const obj = envObjects[i];
        if (!isGpuCelestialObject(obj)) continue;

        for (let j = 0; j < obj.components.length; j++) {
          const c = obj.components[j];
          if (
            c.kind !== ENV_COMPONENT_KIND.CaveMouth &&
            c.kind !== ENV_COMPONENT_KIND.CraterNode &&
            c.kind !== ENV_COMPONENT_KIND.ResourceNode &&
            !c.isNode
          ) {
            continue;
          }
          const drawR = Math.max(10, c.radius * 1.38);
          if (
            c.pos.x + drawR < bounds.minX ||
            c.pos.x - drawR > bounds.maxX ||
            c.pos.y + drawR < bounds.minY ||
            c.pos.y - drawR > bounds.maxY
          ) {
            continue;
          }

          if (!boundNodes) {
            boundNodes = true;
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.bindVertexArray(quadVAO);
            gl.useProgram(this.nodeProg);
            gl.uniform2f(this.nodeLoc.viewSize, w, h);
            gl.uniform3f(this.nodeLoc.cam, camX, camY, scale);
            gl.uniform1f(this.nodeLoc.time, tSec);
            gl.uniform1f(this.nodeLoc.linearMode, linearMode);
          }

          const resHex = resMap[c.resourceType] || c.colorHex || '#94a3b8';
          const rgb = resolveCachedHexRGB(resHex, GLOW_RGB.cyan);
          gl.uniform2f(this.nodeLoc.spritePos, c.pos.x, c.pos.y);
          gl.uniform2f(this.nodeLoc.spriteSize, drawR * 2, drawR * 2);
          gl.uniform2f(this.nodeLoc.rot, 1.0, 0.0);
          gl.uniform3f(this.nodeLoc.color, rgb[0], rgb[1], rgb[2]);
          gl.uniform1f(this.nodeLoc.isNode, c.isNode ? 1.0 : 0.0);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
      }
    }
  }

  public destroy(gl: WebGL2RenderingContext): void {
    if (this.sphereProg) gl.deleteProgram(this.sphereProg);
    if (this.nodeProg) gl.deleteProgram(this.nodeProg);
    this.sphereProg = null;
    this.sphereLoc = null;
    this.nodeProg = null;
    this.nodeLoc = null;
  }
}
