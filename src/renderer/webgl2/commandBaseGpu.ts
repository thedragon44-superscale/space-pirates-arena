// src/renderer/webgl2/commandBaseGpu.ts
// GPU-lit Pass 4 renderer for all 10 Command Base presets and 3D Cargo Crates.
// Bakes each unique (preset, color) or cargo color ONCE onto a reusable offscreen canvas,
// derives tangent-space normal + HDR emissive masks, uploads mipmapped GPU textures,
// and shades them with Cook-Torrance GGX + shared 32-light std140 UBO + HDR emissive bloom.

import { drawCargoBox3D } from '../cargoBoxVector';
import { drawCommandBasePreset, normalizeCommandBasePreset } from '../commandBasePresets';
import type { WorldBounds } from '../viewportCamera';
import type { RenderCargoBox, RenderUnit } from '../viewportRenderer';
import {
  AnisoInfo,
  createProgram,
  parseHexRGB,
  uploadMipmappedTexture,
} from './glUtils';
import { GLOW_RGB, SceneLightingCollector, resolveCachedHexRGB } from './sceneLighting';
import { LIT_SPRITE_VS } from './shaders';

const BASE_TEX_DIM = 256;
const CARGO_TEX_DIM = 128;
const MAX_BASE_CACHE = 32;
const MAX_CARGO_CACHE = 16;

// Fraction of canvas dimension occupied by base radius / cargo size during offscreen baking
const BASE_BAKE_RADIUS_FRAC = 0.42;
const CARGO_BAKE_SIZE_FRAC = 0.30;

// Soft anti-sun grounding shadow fragment shader for Command Bases (reuses LIT_SPRITE_VS)
const BASE_SHADOW_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_diffuse;
uniform float u_alpha;

void main() {
  float off = 0.016;
  float a = texture(u_diffuse, v_uv).a * 0.36;
  a += texture(u_diffuse, v_uv + vec2(off, 0.0)).a * 0.16;
  a += texture(u_diffuse, v_uv - vec2(off, 0.0)).a * 0.16;
  a += texture(u_diffuse, v_uv + vec2(0.0, off)).a * 0.16;
  a += texture(u_diffuse, v_uv - vec2(0.0, off)).a * 0.16;

  float shadowAlpha = a * u_alpha * u_alpha * 0.42;
  if (shadowAlpha < 0.008) discard;
  outColor = vec4(0.01, 0.018, 0.04, shadowAlpha);
}
`;

interface BaseShadowLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  spritePos: WebGLUniformLocation | null;
  spriteSize: WebGLUniformLocation | null;
  rot: WebGLUniformLocation | null;
  diffuse: WebGLUniformLocation | null;
  alpha: WebGLUniformLocation | null;
}

const BASE_LIT_EMISSIVE_FS = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_worldPos;
out vec4 outColor;

uniform sampler2D u_diffuse;
uniform sampler2D u_normal;
uniform sampler2D u_emissive;
uniform vec2 u_rot;            // x: cos(rot), y: sin(rot)
uniform float u_alpha;
uniform vec3 u_rimColor;       // sRGB faction/seat rim tint
uniform float u_rimStrength;
uniform float u_specStrength;
uniform float u_emissiveBoost; // animated HDR emissive multiplier
uniform float u_linearMode;

layout(std140) uniform LightsBlock {
  vec4 u_lightMeta;       // x: float(lightCount)
  vec4 u_lightPosRad[32]; // xy: worldPos, z: radius, w: heightZ
  vec4 u_lightColor[32];  // rgb: linear color * intensity, w: unused
};

const float PI = 3.14159265359;

float distributionGGX(float NdotH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.0001);
}

float geometrySchlickGGX(float NdotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) * 0.125;
  return NdotV / max(NdotV * (1.0 - k) + k, 0.0001);
}

float geometrySmith(float NdotV, float NdotL, float roughness) {
  return geometrySchlickGGX(NdotV, roughness) * geometrySchlickGGX(NdotL, roughness);
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 evalCookTorrance(
  vec3 N,
  vec3 V,
  vec3 L,
  vec3 radiance,
  vec3 albedo,
  vec3 F0,
  float roughness,
  float metallic,
  float wrap
) {
  float rawNdotL = dot(N, L);
  float NdotL = max(0.0, (rawNdotL + wrap) / (1.0 + wrap));
  if (NdotL <= 0.0001) return vec3(0.0);

  vec3 H = normalize(V + L);
  float NdotV = max(dot(N, V), 0.001);
  float NdotH = max(dot(N, H), 0.0);
  float HdotV = max(dot(H, V), 0.0);
  float specNdotL = max(rawNdotL, 0.0);

  float D = distributionGGX(NdotH, roughness);
  float G = geometrySmith(NdotV, max(specNdotL, 0.001), roughness);
  vec3 F = fresnelSchlick(HdotV, F0);

  vec3 spec = (D * G * F) / max(4.0 * NdotV * max(specNdotL, 0.05), 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
  vec3 diff = kD * albedo / PI;

  return (diff * NdotL + spec * specNdotL * u_specStrength) * radiance;
}

void main() {
  vec4 diffSample = texture(u_diffuse, v_uv);
  float alpha = diffSample.a * u_alpha;
  if (alpha < 0.01) discard;

  vec3 albedo = pow(max(diffSample.rgb, vec3(0.0)), vec3(2.2));
  vec3 emSample = texture(u_emissive, v_uv).rgb;
  vec3 emLin = pow(max(emSample, vec3(0.0)), vec3(2.2));

  vec3 localN = texture(u_normal, v_uv).rgb * 2.0 - 1.0;
  vec3 worldN = normalize(vec3(
    localN.x * u_rot.x - localN.y * u_rot.y,
    localN.x * u_rot.y + localN.y * u_rot.x,
    max(0.14, localN.z)
  ));

  float lum = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
  float specMask = smoothstep(0.04, 0.62, lum);
  float metallic = mix(0.32, 0.82, specMask) * clamp(u_specStrength, 0.0, 1.0);
  float roughness = clamp(mix(0.62, 0.24, specMask), 0.16, 0.88);
  vec3 F0 = mix(vec3(0.04), albedo, metallic);

  vec3 viewDir = vec3(0.0, 0.0, 1.0);

  // Sector Sun (matches LIT_SPRITE_FS & shipBatcher)
  vec3 sunDir = normalize(vec3(-0.55, -0.48, 0.68));
  vec3 sunRadiance = vec3(2.85, 2.68, 2.42);
  vec3 Lo = evalCookTorrance(worldN, viewDir, sunDir, sunRadiance, albedo, F0, roughness, metallic, 0.22);

  // Cool space hemisphere fill
  vec3 fillDir = normalize(vec3(0.60, 0.52, 0.60));
  vec3 fillRadiance = vec3(0.46, 0.72, 1.15);
  Lo += evalCookTorrance(worldN, viewDir, fillDir, fillRadiance, albedo, F0, roughness, metallic, 0.25);

  float hemiT = clamp(worldN.z * 0.5 + 0.5, 0.0, 1.0);
  vec3 hemiAmbient = mix(vec3(0.075, 0.095, 0.14), vec3(0.20, 0.24, 0.33), hemiT);
  vec3 ambient = albedo * hemiAmbient * (1.0 - metallic * 0.42) + F0 * hemiAmbient * 0.55;

  int lightCount = int(u_lightMeta.x + 0.5);
  for (int i = 0; i < 32; i++) {
    if (i >= lightCount) break;
    vec4 lp = u_lightPosRad[i];
    vec2 toL = lp.xy - v_worldPos;
    float distSq = dot(toL, toL);
    float rad = lp.z;
    if (distSq >= rad * rad) continue;

    float dist = sqrt(distSq);
    float att = 1.0 - (dist / rad);
    att = att * att;

    vec3 lDir = normalize(vec3(toL, lp.w));
    vec3 lRadiance = u_lightColor[i].rgb * (att * 3.1);
    Lo += evalCookTorrance(worldN, viewDir, lDir, lRadiance, albedo, F0, roughness, metallic, 0.18);
  }

  float fresnel = pow(1.0 - clamp(worldN.z, 0.0, 1.0), 2.4);
  vec3 rimLin = pow(max(u_rimColor, vec3(0.0)), vec3(2.2));
  vec3 rim = rimLin * fresnel * u_rimStrength * 0.78;

  vec3 finalRgb = ambient + Lo + rim + emLin * u_emissiveBoost;

  if (u_linearMode < 0.5) {
    finalRgb = finalRgb / (finalRgb + vec3(1.0));
    finalRgb = pow(clamp(finalRgb, 0.0, 1.0), vec3(1.0 / 2.2));
  }

  outColor = vec4(finalRgb, alpha);
}
`;

interface BakedGpuTextures {
  diffuse: WebGLTexture;
  normal: WebGLTexture;
  emissive: WebGLTexture;
}

interface BaseShaderLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  spritePos: WebGLUniformLocation | null;
  spriteSize: WebGLUniformLocation | null;
  rot: WebGLUniformLocation | null;
  diffuse: WebGLUniformLocation | null;
  normal: WebGLUniformLocation | null;
  emissive: WebGLUniformLocation | null;
  alpha: WebGLUniformLocation | null;
  rimColor: WebGLUniformLocation | null;
  rimStrength: WebGLUniformLocation | null;
  specStrength: WebGLUniformLocation | null;
  emissiveBoost: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
}

/**
 * Derives a tangent-space normal map (3x3 Sobel on luminance/alpha + radial dome curvature)
 * and an HDR emissive accent mask directly from a baked offscreen canvas.
 */
function buildNormalAndEmissiveCanvases(
  srcCanvas: HTMLCanvasElement,
  normalCanvas: HTMLCanvasElement,
  emissiveCanvas: HTMLCanvasElement,
  accentHex: string,
  domeStrength: number
): void {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const normCtx = normalCanvas.getContext('2d');
  const emCtx = emissiveCanvas.getContext('2d');
  if (!srcCtx || !normCtx || !emCtx) return;

  const srcData = srcCtx.getImageData(0, 0, w, h).data;
  const normImg = normCtx.createImageData(w, h);
  const emImg = emCtx.createImageData(w, h);
  const normOut = normImg.data;
  const emOut = emImg.data;

  const heightBuf = new Float32Array(w * h);
  const alphaBuf = new Float32Array(w * h);
  const [ar, ag, ab] = parseHexRGB(accentHex, [0.13, 0.83, 0.93]);
  const accentNorm = Math.max(0.001, Math.hypot(ar, ag, ab));
  const arN = ar / accentNorm;
  const agN = ag / accentNorm;
  const abN = ab / accentNorm;

  for (let i = 0, p = 0; p < w * h; i += 4, p++) {
    const r = srcData[i] / 255;
    const g = srcData[i + 1] / 255;
    const b = srcData[i + 2] / 255;
    const a = srcData[i + 3] / 255;
    alphaBuf[p] = a;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    heightBuf[p] = lum * a;

    // Extract high-saturation seat-accent glows & white-hot cores for HDR bloom
    if (a > 0.04) {
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0.01 ? (maxC - minC) / maxC : 0;
      const pNorm = Math.max(0.001, Math.hypot(r, g, b));
      const colorAlign = (r * arN + g * agN + b * abN) / pNorm;

      let emWeight = 0;
      if (lum > 0.84) {
        // White-hot beacon / core highlight
        emWeight = Math.min(1, (lum - 0.84) / 0.16);
      }
      if (sat > 0.38 && maxC > 0.35 && colorAlign > 0.82) {
        // Seat-colored glowing conduits, dishes, runway lights, crate energy strips
        const accentW = Math.min(1, ((sat - 0.34) / 0.45) * ((maxC - 0.3) / 0.5));
        if (accentW > emWeight) emWeight = accentW;
      }

      if (emWeight > 0.02) {
        const scale = emWeight * a;
        emOut[i] = Math.min(255, Math.round(r * scale * 255));
        emOut[i + 1] = Math.min(255, Math.round(g * scale * 255));
        emOut[i + 2] = Math.min(255, Math.round(b * scale * 255));
        emOut[i + 3] = 255;
      } else {
        emOut[i + 3] = 255;
      }
    } else {
      emOut[i + 3] = 255;
    }
  }

  const halfW = w * 0.5;
  const halfH = h * 0.5;
  const invHalfW = 1 / Math.max(1, halfW);
  const invHalfH = 1 / Math.max(1, halfH);
  const sobelStrength = 2.6;

  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < h - 1 ? y + 1 : h - 1;
    const nyDome = (y - halfH) * invHalfH;

    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w - 1 ? x + 1 : w - 1;
      const idx = y * w + x;
      const o = idx * 4;

      if (alphaBuf[idx] < 0.01) {
        normOut[o] = 128;
        normOut[o + 1] = 128;
        normOut[o + 2] = 255;
        normOut[o + 3] = 255;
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

      const nxDome = (x - halfW) * invHalfW;
      let nx = -gx * sobelStrength + nxDome * domeStrength;
      let ny = -gy * sobelStrength + nyDome * domeStrength;
      let nz = 1.0;

      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      normOut[o] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      normOut[o + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      normOut[o + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      normOut[o + 3] = 255;
    }
  }

  normCtx.putImageData(normImg, 0, 0);
  emCtx.putImageData(emImg, 0, 0);
}

export class CommandBaseGpuRenderer {
  private prog: WebGLProgram | null = null;
  private loc: BaseShaderLocations | null = null;
  private shadowProg: WebGLProgram | null = null;
  private shadowLoc: BaseShadowLocations | null = null;
  private aniso: AnisoInfo = { ext: null, maxAniso: 1 };

  private readonly baseCache = new Map<string, BakedGpuTextures>();
  private readonly cargoCache = new Map<string, BakedGpuTextures>();

  // Reused scratch canvases (allocated lazily once, zero per-frame allocations)
  private baseSrcCanvas: HTMLCanvasElement | null = null;
  private baseNormCanvas: HTMLCanvasElement | null = null;
  private baseEmCanvas: HTMLCanvasElement | null = null;
  private cargoSrcCanvas: HTMLCanvasElement | null = null;
  private cargoNormCanvas: HTMLCanvasElement | null = null;
  private cargoEmCanvas: HTMLCanvasElement | null = null;

  public init(
    gl: WebGL2RenderingContext,
    aniso: AnisoInfo,
    lighting: SceneLightingCollector
  ): void {
    this.aniso = aniso;
    this.prog = createProgram(gl, LIT_SPRITE_VS, BASE_LIT_EMISSIVE_FS);
    if (!this.prog) return;

    lighting.bindProgramLightsBlock(gl, this.prog);
    this.loc = {
      viewSize: gl.getUniformLocation(this.prog, 'u_viewSize'),
      cam: gl.getUniformLocation(this.prog, 'u_cam'),
      spritePos: gl.getUniformLocation(this.prog, 'u_spritePos'),
      spriteSize: gl.getUniformLocation(this.prog, 'u_spriteSize'),
      rot: gl.getUniformLocation(this.prog, 'u_rot'),
      diffuse: gl.getUniformLocation(this.prog, 'u_diffuse'),
      normal: gl.getUniformLocation(this.prog, 'u_normal'),
      emissive: gl.getUniformLocation(this.prog, 'u_emissive'),
      alpha: gl.getUniformLocation(this.prog, 'u_alpha'),
      rimColor: gl.getUniformLocation(this.prog, 'u_rimColor'),
      rimStrength: gl.getUniformLocation(this.prog, 'u_rimStrength'),
      specStrength: gl.getUniformLocation(this.prog, 'u_specStrength'),
      emissiveBoost: gl.getUniformLocation(this.prog, 'u_emissiveBoost'),
      linearMode: gl.getUniformLocation(this.prog, 'u_linearMode'),
    };

    this.shadowProg = createProgram(gl, LIT_SPRITE_VS, BASE_SHADOW_FS);
    if (this.shadowProg) {
      this.shadowLoc = {
        viewSize: gl.getUniformLocation(this.shadowProg, 'u_viewSize'),
        cam: gl.getUniformLocation(this.shadowProg, 'u_cam'),
        spritePos: gl.getUniformLocation(this.shadowProg, 'u_spritePos'),
        spriteSize: gl.getUniformLocation(this.shadowProg, 'u_spriteSize'),
        rot: gl.getUniformLocation(this.shadowProg, 'u_rot'),
        diffuse: gl.getUniformLocation(this.shadowProg, 'u_diffuse'),
        alpha: gl.getUniformLocation(this.shadowProg, 'u_alpha'),
      };
    }
  }

  private ensureScratchCanvases(isCargo: boolean): {
    src: HTMLCanvasElement;
    norm: HTMLCanvasElement;
    em: HTMLCanvasElement;
  } {
    if (isCargo) {
      if (!this.cargoSrcCanvas) {
        this.cargoSrcCanvas = document.createElement('canvas');
        this.cargoSrcCanvas.width = CARGO_TEX_DIM;
        this.cargoSrcCanvas.height = CARGO_TEX_DIM;
        this.cargoNormCanvas = document.createElement('canvas');
        this.cargoNormCanvas.width = CARGO_TEX_DIM;
        this.cargoNormCanvas.height = CARGO_TEX_DIM;
        this.cargoEmCanvas = document.createElement('canvas');
        this.cargoEmCanvas.width = CARGO_TEX_DIM;
        this.cargoEmCanvas.height = CARGO_TEX_DIM;
      }
      return {
        src: this.cargoSrcCanvas,
        norm: this.cargoNormCanvas!,
        em: this.cargoEmCanvas!,
      };
    }

    if (!this.baseSrcCanvas) {
      this.baseSrcCanvas = document.createElement('canvas');
      this.baseSrcCanvas.width = BASE_TEX_DIM;
      this.baseSrcCanvas.height = BASE_TEX_DIM;
      this.baseNormCanvas = document.createElement('canvas');
      this.baseNormCanvas.width = BASE_TEX_DIM;
      this.baseNormCanvas.height = BASE_TEX_DIM;
      this.baseEmCanvas = document.createElement('canvas');
      this.baseEmCanvas.width = BASE_TEX_DIM;
      this.baseEmCanvas.height = BASE_TEX_DIM;
    }
    return {
      src: this.baseSrcCanvas,
      norm: this.baseNormCanvas!,
      em: this.baseEmCanvas!,
    };
  }

  private deleteTextureSet(gl: WebGL2RenderingContext, set: BakedGpuTextures): void {
    gl.deleteTexture(set.diffuse);
    gl.deleteTexture(set.normal);
    gl.deleteTexture(set.emissive);
  }

  private getOrBakeBaseTextures(
    gl: WebGL2RenderingContext,
    rawPreset: string,
    seatColor: string
  ): BakedGpuTextures | null {
    const preset = normalizeCommandBasePreset(rawPreset);
    const key = `${preset}|${seatColor}`;
    const existing = this.baseCache.get(key);
    if (existing) return existing;

    if (this.baseCache.size >= MAX_BASE_CACHE) {
      const oldestKey = this.baseCache.keys().next().value;
      if (oldestKey !== undefined) {
        const old = this.baseCache.get(oldestKey);
        if (old) this.deleteTextureSet(gl, old);
        this.baseCache.delete(oldestKey);
      }
    }

    const { src, norm, em } = this.ensureScratchCanvases(false);
    const ctx = src.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, BASE_TEX_DIM, BASE_TEX_DIM);

    const bakeRadius = BASE_TEX_DIM * BASE_BAKE_RADIUS_FRAC;
    drawCommandBasePreset(
      ctx,
      preset,
      BASE_TEX_DIM * 0.5,
      BASE_TEX_DIM * 0.5,
      bakeRadius,
      seatColor,
      0,
      1.0,
      0
    );

    const domeStrength = preset === 'dread_sphere' || preset === 'asteroid_bastion' ? 0.65 : 0.32;
    buildNormalAndEmissiveCanvases(src, norm, em, seatColor, domeStrength);

    const diffuse = uploadMipmappedTexture(gl, src, this.aniso);
    const normal = uploadMipmappedTexture(gl, norm, this.aniso);
    const emissive = uploadMipmappedTexture(gl, em, this.aniso);
    if (!diffuse || !normal || !emissive) {
      if (diffuse) gl.deleteTexture(diffuse);
      if (normal) gl.deleteTexture(normal);
      if (emissive) gl.deleteTexture(emissive);
      return null;
    }

    const set: BakedGpuTextures = { diffuse, normal, emissive };
    this.baseCache.set(key, set);
    return set;
  }

  private getOrBakeCargoTextures(
    gl: WebGL2RenderingContext,
    colorHex: string
  ): BakedGpuTextures | null {
    const existing = this.cargoCache.get(colorHex);
    if (existing) return existing;

    if (this.cargoCache.size >= MAX_CARGO_CACHE) {
      const oldestKey = this.cargoCache.keys().next().value;
      if (oldestKey !== undefined) {
        const old = this.cargoCache.get(oldestKey);
        if (old) this.deleteTextureSet(gl, old);
        this.cargoCache.delete(oldestKey);
      }
    }

    const { src, norm, em } = this.ensureScratchCanvases(true);
    const ctx = src.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, CARGO_TEX_DIM, CARGO_TEX_DIM);

    const bakeSize = CARGO_TEX_DIM * CARGO_BAKE_SIZE_FRAC;
    drawCargoBox3D(
      ctx,
      CARGO_TEX_DIM * 0.5,
      CARGO_TEX_DIM * 0.48,
      bakeSize,
      colorHex,
      0,
      0
    );

    buildNormalAndEmissiveCanvases(src, norm, em, colorHex, 0.42);

    const diffuse = uploadMipmappedTexture(gl, src, this.aniso);
    const normal = uploadMipmappedTexture(gl, norm, this.aniso);
    const emissive = uploadMipmappedTexture(gl, em, this.aniso);
    if (!diffuse || !normal || !emissive) {
      if (diffuse) gl.deleteTexture(diffuse);
      if (normal) gl.deleteTexture(normal);
      if (emissive) gl.deleteTexture(emissive);
      return null;
    }

    const set: BakedGpuTextures = { diffuse, normal, emissive };
    this.cargoCache.set(colorHex, set);
    return set;
  }

  public render(
    gl: WebGL2RenderingContext,
    quadVAO: WebGLVertexArrayObject,
    units: readonly RenderUnit[],
    cargoBoxes: readonly RenderCargoBox[] | undefined,
    now: number,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    bounds: WorldBounds,
    linearMode: number,
    shadowsEnabled = true
  ): void {
    if (!this.prog || !this.loc) return;

    let activePass: 0 | 1 | 2 = 0; // 0: none, 1: shadow, 2: lit
    const tSec = now * 0.001;
    const baseHdrEmissive = linearMode > 0.5 ? 2.4 : 1.15;

    const bindShadow = () => {
      if (activePass === 1 || !this.shadowProg || !this.shadowLoc) return;
      if (activePass === 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(quadVAO);
      }
      activePass = 1;
      gl.useProgram(this.shadowProg);
      gl.uniform2f(this.shadowLoc.viewSize, w, h);
      gl.uniform3f(this.shadowLoc.cam, camX, camY, scale);
      gl.uniform1i(this.shadowLoc.diffuse, 0);
    };

    const bindCommon = () => {
      if (activePass === 2) return;
      if (activePass === 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(quadVAO);
      }
      activePass = 2;
      gl.useProgram(this.prog);
      gl.uniform2f(this.loc!.viewSize, w, h);
      gl.uniform3f(this.loc!.cam, camX, camY, scale);
      gl.uniform1i(this.loc!.diffuse, 0);
      gl.uniform1i(this.loc!.normal, 1);
      gl.uniform1i(this.loc!.emissive, 2);
      gl.uniform1f(this.loc!.linearMode, linearMode);
    };

    // 1. Render GPU-lit Command Bases
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.baseVisualPreset) continue;

      const worldRadius = u.size * 0.48;
      const drawSize = worldRadius / BASE_BAKE_RADIUS_FRAC;
      const halfDraw = drawSize * 0.5;
      if (
        u.x + halfDraw < bounds.minX ||
        u.x - halfDraw > bounds.maxX ||
        u.y + halfDraw < bounds.minY ||
        u.y - halfDraw > bounds.maxY
      ) {
        continue;
      }

      const seatHex = u.factionColor || u.fallbackColor || '#38bdf8';
      const texSet = this.getOrBakeBaseTextures(gl, u.baseVisualPreset, seatHex);
      if (!texSet) continue;

      const preset = normalizeCommandBasePreset(u.baseVisualPreset);
      let rotAngle = 0;
      if (preset === 'coriolis_ring') {
        rotAngle = tSec * 0.22;
      } else if (preset === 'singularity_gate') {
        rotAngle = tSec * 0.30;
      } else if (preset === 'obsidian_monolith') {
        rotAngle = tSec * 0.14;
      } else if (preset === 'derelict_super_carrier') {
        rotAngle = u.angle;
      } else if (preset === 'deep_space_satellite') {
        rotAngle = u.angle * 0.25;
      } else if (preset === 'tri_spoke_citadel') {
        rotAngle = u.angle * 0.15;
      }

      const cosR = Math.cos(rotAngle);
      const sinR = Math.sin(rotAngle);
      const unitAlpha = u.alpha ?? 1.0;

      // Grounding drop-shadow pass directly under this Command Base
      if (shadowsEnabled && this.shadowProg && this.shadowLoc) {
        bindShadow();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texSet.diffuse);
        gl.uniform2f(this.shadowLoc.spritePos, u.x + worldRadius * 0.24, u.y + worldRadius * 0.20);
        gl.uniform2f(this.shadowLoc.spriteSize, drawSize * 1.05, drawSize * 1.05);
        gl.uniform2f(this.shadowLoc.rot, cosR, sinR);
        gl.uniform1f(this.shadowLoc.alpha, unitAlpha);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      bindCommon();

      const sh = u.shieldRatio !== undefined && u.shieldRatio >= 0 ? Math.min(1, u.shieldRatio) : 1;
      const pulse = 0.84 + 0.16 * Math.sin(tSec * 2.4 + i * 1.3);
      const shieldMod = preset === 'hex_core_fortress' ? 0.25 + 0.75 * sh : 1.0;

      const rim = resolveCachedHexRGB(seatHex, GLOW_RGB.cyan);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texSet.diffuse);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texSet.normal);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, texSet.emissive);

      gl.uniform2f(this.loc.spritePos, u.x, u.y);
      gl.uniform2f(this.loc.spriteSize, drawSize, drawSize);
      gl.uniform2f(this.loc.rot, cosR, sinR);
      gl.uniform1f(this.loc.alpha, unitAlpha);
      gl.uniform3f(this.loc.rimColor, rim[0], rim[1], rim[2]);
      gl.uniform1f(this.loc.rimStrength, 0.42);
      gl.uniform1f(this.loc.specStrength, 0.88);
      gl.uniform1f(this.loc.emissiveBoost, baseHdrEmissive * pulse * shieldMod);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // 2. Render GPU-lit 3D Cargo Crates (matching bobbing animation)
    if (cargoBoxes && cargoBoxes.length > 0) {
      for (let i = 0; i < cargoBoxes.length; i++) {
        const box = cargoBoxes[i];
        const drawSize = box.size / CARGO_BAKE_SIZE_FRAC;
        const halfDraw = drawSize * 0.5;
        if (
          box.x + halfDraw < bounds.minX ||
          box.x - halfDraw > bounds.maxX ||
          box.y + halfDraw < bounds.minY ||
          box.y - halfDraw > bounds.maxY
        ) {
          continue;
        }

        const texSet = this.getOrBakeCargoTextures(gl, box.color);
        if (!texSet) continue;

        bindCommon();

        const bob = Math.sin(now * 0.0045 + box.id * 1.37) * (box.size * 0.14);
        const pulse = 0.86 + 0.14 * Math.sin(now * 0.006 + box.id);
        const rim = resolveCachedHexRGB(box.color, GLOW_RGB.emerald);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texSet.diffuse);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texSet.normal);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, texSet.emissive);

        gl.uniform2f(this.loc.spritePos, box.x, box.y + bob);
        gl.uniform2f(this.loc.spriteSize, drawSize, drawSize);
        gl.uniform2f(this.loc.rot, 1.0, 0.0);
        gl.uniform1f(this.loc.alpha, 1.0);
        gl.uniform3f(this.loc.rimColor, rim[0], rim[1], rim[2]);
        gl.uniform1f(this.loc.rimStrength, 0.36);
        gl.uniform1f(this.loc.specStrength, 0.78);
        gl.uniform1f(this.loc.emissiveBoost, (linearMode > 0.5 ? 1.85 : 0.95) * pulse);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }
  }

  public destroy(gl: WebGL2RenderingContext): void {
    for (const set of this.baseCache.values()) {
      this.deleteTextureSet(gl, set);
    }
    for (const set of this.cargoCache.values()) {
      this.deleteTextureSet(gl, set);
    }
    this.baseCache.clear();
    this.cargoCache.clear();

    if (this.prog) gl.deleteProgram(this.prog);
    if (this.shadowProg) gl.deleteProgram(this.shadowProg);
    this.prog = null;
    this.loc = null;
    this.shadowProg = null;
    this.shadowLoc = null;

    this.baseSrcCanvas = null;
    this.baseNormCanvas = null;
    this.baseEmCanvas = null;
    this.cargoSrcCanvas = null;
    this.cargoNormCanvas = null;
    this.cargoEmCanvas = null;
  }
}
