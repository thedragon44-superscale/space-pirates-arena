// src/renderer/webgl2/shipThumbnailBaker.ts
// Singleton offscreen 192x192 WebGL2 thumbnail baker for Fleet Docker unit cards.
// Shares COSMETIC_KIT_LIVERY_GLSL, the RGBA16F GPU Palette LUT, and spriteRegistry maps
// so Fleet Docker thumbnails render identically to Live Arena and Hangar hulls without
// mounting per-card WebGL contexts.

import { useEffect, useState } from 'react';
import {
  getUnitNormalImage,
  getUnitOrmImage,
  getUnitSpriteImage,
  preloadUnitNormalMaps,
  preloadUnitOrmMaps,
  preloadUnitSprites,
} from '../spriteRegistry';
import { getUnitSpriteUrl } from '../../utils/unitFormatting';
import {
  createProgram,
  probeWebGL2Support,
  queryAnisotropicExtension,
  uploadMipmappedTexture,
  type AnisoInfo,
} from './glUtils';
import {
  COSMETIC_KIT_LIVERY_GLSL,
  type CosmeticKitLutGlState,
  createCosmeticKitLutGlState,
  destroyCosmeticKitLutGlState,
  getCosmeticCatalogVersion,
  getCosmeticKitLutRow,
  resolveCosmeticKit,
  subscribeCosmeticKits,
  syncCosmeticKitLutTexture,
} from './cosmeticKitLut';
import { PatternAtlas2DArray } from './patternAtlas';

const THUMB_SIZE = 192;

const BAKER_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;

out vec2 v_uv;

void main() {
  gl_Position = vec4(a_pos * 1.92, 0.0, 1.0);
  v_uv = a_uv;
}
`;

const BAKER_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_diffuse;
uniform sampler2D u_normal;
uniform sampler2D u_orm;
uniform sampler2D u_cosmeticLut;
uniform sampler2DArray u_patternAtlas;
uniform int u_kitLutRow;
uniform vec3 u_factionRgb;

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
  vec3 factionLin = pow(max(u_factionRgb, vec3(0.0)), vec3(2.2));
  vec3 N = normalize(texture(u_normal, v_uv).rgb * 2.0 - 1.0);
  N.z = max(0.18, N.z);
  N = normalize(N);
  vec3 V = vec3(0.0, 0.0, 1.0);

  float baseLuma = dot(baseAlbedo, vec3(0.2126, 0.7152, 0.0722));
  CosmeticKitEval kitEval = evalCosmeticKitHull(
    u_cosmeticLut,
    u_patternAtlas,
    u_kitLutRow,
    v_uv,
    baseAlbedo,
    baseLuma,
    factionLin,
    teamPaintMask,
    roughness,
    metallic,
    N,
    V,
    0.0
  );

  vec3 albedo = kitEval.albedo;
  roughness = kitEval.roughness;
  metallic = kitEval.metallic;

  vec3 F0 = mix(vec3(0.04), albedo, metallic);
  vec3 sunL = normalize(vec3(-0.55, -0.48, 0.68));
  vec3 fillL = normalize(vec3(0.60, 0.52, 0.60));
  vec3 Lo = evalGGX(N, V, sunL, vec3(3.05, 2.88, 2.60), albedo, F0, roughness, metallic);
  Lo += evalGGX(N, V, fillL, vec3(0.52, 0.80, 1.28), albedo, F0, roughness, metallic);

  float hemiT = clamp(N.z * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambient = albedo * mix(vec3(0.09, 0.12, 0.18), vec3(0.24, 0.29, 0.38), hemiT) * (1.0 - metallic * 0.35)
               + F0 * 0.11;

  vec3 emColor = kitEval.hasKit > 0.5
    ? mix(baseAlbedo, kitEval.emissiveColor, max(kitEval.hasEmissiveColor, 0.65))
    : baseAlbedo;
  float emStrength = emissiveMask * 2.15 * kitEval.emissiveGain
                   + kitEval.patternEmissiveAdd * 1.5 * max(teamPaintMask, 0.35);
  vec3 emissive = emColor * emStrength;

  float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 2.8);
  vec3 col = ambient + Lo + emissive + factionLin * (rim * 0.22);

  // ACES-like filmic tone map + sRGB encode
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(col, diff.a * kitEval.alphaMult);
}
`;

interface UnitTexSet {
  diff: WebGLTexture | null;
  norm: WebGLTexture | null;
  orm: WebGLTexture | null;
}

class ShipThumbnailBaker {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private aniso: AnisoInfo = { ext: null, maxAniso: 1 };
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private fallbackNorm: WebGLTexture | null = null;
  private fallbackOrm: WebGLTexture | null = null;
  private lutState: CosmeticKitLutGlState = createCosmeticKitLutGlState();
  private patternAtlas = new PatternAtlas2DArray();
  private loc: {
    diffuse: WebGLUniformLocation | null;
    normal: WebGLUniformLocation | null;
    orm: WebGLUniformLocation | null;
    cosmeticLut: WebGLUniformLocation | null;
    patternAtlas: WebGLUniformLocation | null;
    kitLutRow: WebGLUniformLocation | null;
    factionRgb: WebGLUniformLocation | null;
  } | null = null;

  private readonly unitTextures = new Map<string, UnitTexSet>();
  private readonly cache = new Map<string, string>();
  private readonly inFlight = new Map<string, Promise<string>>();
  private lastCacheVersion = -1;
  private preloadPromise: Promise<void> | null = null;
  private webpSupported: boolean | null = null;

  constructor() {
    subscribeCosmeticKits(() => {
      this.invalidateCache();
    });
  }

  public invalidateCache(): void {
    this.cache.clear();
    this.inFlight.clear();
    this.lastCacheVersion = getCosmeticCatalogVersion();
  }

  public getCached(unitType: string, kitWireId: number): string | null {
    if (!unitType || kitWireId <= 0) return null;
    const ver = getCosmeticCatalogVersion();
    if (ver !== this.lastCacheVersion) {
      this.invalidateCache();
      return null;
    }
    return this.cache.get(`${unitType}:${kitWireId}:${ver}`) ?? null;
  }

  private ensureContext(): WebGL2RenderingContext | null {
    if (typeof document === 'undefined') return null;
    if (this.gl && !this.gl.isContextLost()) return this.gl;

    if (!probeWebGL2Support()) return null;

    this.resetGlHandles();

    const canvas = document.createElement('canvas');
    canvas.width = THUMB_SIZE;
    canvas.height = THUMB_SIZE;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    if (!gl) return null;

    const prog = createProgram(gl, BAKER_VS, BAKER_FS);
    if (!prog) return null;

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) {
      if (vao) gl.deleteVertexArray(vao);
      if (vbo) gl.deleteBuffer(vbo);
      gl.deleteProgram(prog);
      return null;
    }

    // Flip V so canvas.toDataURL matches standard top-down <img> coordinates
    const quadVerts = new Float32Array([
      -0.5, -0.5, 0, 1,
       0.5, -0.5, 1, 1,
       0.5,  0.5, 1, 0,
      -0.5, -0.5, 0, 1,
       0.5,  0.5, 1, 0,
      -0.5,  0.5, 0, 0,
    ]);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    this.canvas = canvas;
    this.gl = gl;
    this.aniso = queryAnisotropicExtension(gl);
    this.prog = prog;
    this.vao = vao;
    this.vbo = vbo;
    this.fallbackNorm = this.createSolidTex(gl, [128, 128, 255, 255]);
    this.fallbackOrm = this.createSolidTex(gl, [140, 128, 0, 0]);
    this.patternAtlas.init(gl, this.aniso);
    this.loc = {
      diffuse: gl.getUniformLocation(prog, 'u_diffuse'),
      normal: gl.getUniformLocation(prog, 'u_normal'),
      orm: gl.getUniformLocation(prog, 'u_orm'),
      cosmeticLut: gl.getUniformLocation(prog, 'u_cosmeticLut'),
      patternAtlas: gl.getUniformLocation(prog, 'u_patternAtlas'),
      kitLutRow: gl.getUniformLocation(prog, 'u_kitLutRow'),
      factionRgb: gl.getUniformLocation(prog, 'u_factionRgb'),
    };
    return gl;
  }

  private createSolidTex(
    gl: WebGL2RenderingContext,
    rgba: [number, number, number, number]
  ): WebGLTexture | null {
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return tex;
  }

  private resetGlHandles(): void {
    if (this.gl && !this.gl.isContextLost()) {
      destroyCosmeticKitLutGlState(this.gl, this.lutState);
      this.patternAtlas.destroy(this.gl);
      for (const texSet of this.unitTextures.values()) {
        if (texSet.diff) this.gl.deleteTexture(texSet.diff);
        if (texSet.norm) this.gl.deleteTexture(texSet.norm);
        if (texSet.orm) this.gl.deleteTexture(texSet.orm);
      }
      if (this.fallbackNorm) this.gl.deleteTexture(this.fallbackNorm);
      if (this.fallbackOrm) this.gl.deleteTexture(this.fallbackOrm);
      if (this.vbo) this.gl.deleteBuffer(this.vbo);
      if (this.vao) this.gl.deleteVertexArray(this.vao);
      if (this.prog) this.gl.deleteProgram(this.prog);
    }
    this.unitTextures.clear();
    this.lutState = createCosmeticKitLutGlState();
    this.fallbackNorm = null;
    this.fallbackOrm = null;
    this.vbo = null;
    this.vao = null;
    this.prog = null;
    this.loc = null;
    this.gl = null;
    this.canvas = null;
  }

  private ensureUnitTextures(gl: WebGL2RenderingContext, unitType: string): UnitTexSet | null {
    let set = this.unitTextures.get(unitType);
    if (!set) {
      set = { diff: null, norm: null, orm: null };
      this.unitTextures.set(unitType, set);
    }
    if (!set.diff) {
      const img = getUnitSpriteImage(unitType);
      if (img) set.diff = uploadMipmappedTexture(gl, img, this.aniso);
    }
    if (!set.norm) {
      const img = getUnitNormalImage(unitType);
      if (img) set.norm = uploadMipmappedTexture(gl, img, this.aniso);
    }
    if (!set.orm) {
      const img = getUnitOrmImage(unitType);
      if (img) set.orm = uploadMipmappedTexture(gl, img, this.aniso);
    }
    return set.diff ? set : null;
  }

  private encodeCanvas(): string {
    if (!this.canvas) return '';
    if (this.webpSupported === null) {
      const probe = this.canvas.toDataURL('image/webp', 0.9);
      this.webpSupported = probe.startsWith('data:image/webp');
      if (this.webpSupported) return probe;
      return this.canvas.toDataURL('image/png');
    }
    return this.webpSupported
      ? this.canvas.toDataURL('image/webp', 0.9)
      : this.canvas.toDataURL('image/png');
  }

  public async getThumbnail(unitType: string, kitWireId: number): Promise<string> {
    const fallbackUrl = getUnitSpriteUrl(unitType) || '';
    if (!unitType || kitWireId <= 0) return fallbackUrl;

    const ver = getCosmeticCatalogVersion();
    if (ver !== this.lastCacheVersion) {
      this.invalidateCache();
    }

    const cacheKey = `${unitType}:${kitWireId}:${ver}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const pending = this.inFlight.get(cacheKey);
    if (pending) return pending;

    const task = (async () => {
      if (!this.preloadPromise) {
        this.preloadPromise = Promise.all([
          preloadUnitSprites(),
          preloadUnitNormalMaps(),
          preloadUnitOrmMaps(),
        ]).then(() => undefined);
      }
      await this.preloadPromise;

      const lutRow = getCosmeticKitLutRow(kitWireId);
      if (lutRow <= 0) return fallbackUrl;

      const gl = this.ensureContext();
      if (!gl || !this.prog || !this.loc || !this.vao) return fallbackUrl;

      const texSet = this.ensureUnitTextures(gl, unitType);
      if (!texSet || !texSet.diff) return fallbackUrl;

      const lutTex = syncCosmeticKitLutTexture(gl, this.lutState);
      if (!lutTex) return fallbackUrl;

      const kitRec = resolveCosmeticKit(kitWireId);
      const factionRgb = kitRec?.primaryRgb ?? [0.22, 0.78, 0.98];
      if (kitRec) {
        this.patternAtlas.ensurePatternType(gl, kitRec.patternType);
        this.patternAtlas.flushMipmaps(gl);
      }

      gl.viewport(0, 0, THUMB_SIZE, THUMB_SIZE);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.bindVertexArray(this.vao);
      gl.useProgram(this.prog);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texSet.diff);
      gl.uniform1i(this.loc.diffuse, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texSet.norm ?? this.fallbackNorm);
      gl.uniform1i(this.loc.normal, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, texSet.orm ?? this.fallbackOrm);
      gl.uniform1i(this.loc.orm, 2);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, lutTex);
      gl.uniform1i(this.loc.cosmeticLut, 3);

      const patTex = this.patternAtlas.getTexture();
      if (patTex && this.loc.patternAtlas !== null) {
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, patTex);
        gl.uniform1i(this.loc.patternAtlas, 4);
      }

      gl.uniform1i(this.loc.kitLutRow, lutRow);
      gl.uniform3f(this.loc.factionRgb, factionRgb[0], factionRgb[1], factionRgb[2]);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.finish();

      const dataUrl = this.encodeCanvas();
      if (dataUrl && getCosmeticCatalogVersion() === ver) {
        this.cache.set(cacheKey, dataUrl);
        return dataUrl;
      }
      return dataUrl || fallbackUrl;
    })().finally(() => {
      this.inFlight.delete(cacheKey);
    });

    this.inFlight.set(cacheKey, task);
    return task;
  }
}

const bakerSingleton = new ShipThumbnailBaker();

export function getSkinnedUnitThumbnail(unitType: string, kitWireId: number): Promise<string> {
  return bakerSingleton.getThumbnail(unitType, kitWireId);
}

export function invalidateSkinnedThumbnailCache(): void {
  bakerSingleton.invalidateCache();
}

/**
 * React hook returning the baked .webp skinned unit thumbnail for (unitType, kitWireId),
 * falling back to the base chassis sprite URL while baking or when kitWireId === 0.
 * Automatically re-bakes whenever the cosmetic kit catalog version increments.
 */
export function useSkinnedUnitThumbnail(unitType: string, kitWireId?: number): string {
  const wireId = kitWireId && kitWireId > 0 ? kitWireId : 0;
  const fallback = unitType ? getUnitSpriteUrl(unitType) || '' : '';
  const [catalogVer, setCatalogVer] = useState<number>(() => getCosmeticCatalogVersion());
  const [thumbUrl, setThumbUrl] = useState<string>(
    () => (wireId > 0 ? bakerSingleton.getCached(unitType, wireId) : null) || fallback
  );

  useEffect(() => {
    return subscribeCosmeticKits((nextVer) => setCatalogVer(nextVer));
  }, []);

  useEffect(() => {
    if (!unitType || wireId <= 0) {
      setThumbUrl(fallback);
      return;
    }
    const immediate = bakerSingleton.getCached(unitType, wireId);
    if (immediate) {
      setThumbUrl(immediate);
      return;
    }
    let cancelled = false;
    void getSkinnedUnitThumbnail(unitType, wireId).then((url) => {
      if (!cancelled && url) setThumbUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [unitType, wireId, catalogVer, fallback]);

  return thumbUrl || fallback;
}
