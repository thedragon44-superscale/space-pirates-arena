// src/renderer/webgl2/shipBatcher.ts
// Single-draw-call GPU-instanced PBR ship renderer using three TEXTURE_2D_ARRAYs
// (Diffuse, 3D-Volume Normal, and Packed ORM/Emissive/Team-Paint) + 32-light std140 UBO.

import {
  SHIP_LAYER_COUNT,
  SHIP_LAYER_FILENAMES,
  getNormalImageByFilename,
  getOrmImageByFilename,
  getSpriteImageByFilename,
  getUnitLayerIndex,
  getUnitRotationOffset,
} from '../spriteRegistry';
import type { WorldBounds } from '../viewportCamera';
import type { RenderGhostSprite, RenderUnit } from '../viewportRenderer';
import {
  AnisoInfo,
  createProgram,
  createTexture2DArray,
  parseHexRGB,
  uploadTexture2DArrayLayer,
} from './glUtils';
import {
  GLOW_RGB,
  SceneLightingCollector,
  resolveCachedHexRGB,
} from './sceneLighting';
import { INSTANCED_SHIP_FS, INSTANCED_SHIP_VS } from './shaders';
import {
  type CosmeticKitLutGlState,
  createCosmeticKitLutGlState,
  destroyCosmeticKitLutGlState,
  getCosmeticKitLutRow,
  syncCosmeticKitLutTexture,
} from './cosmeticKitLut';
import type { PatternAtlas2DArray } from './patternAtlas';

const MAX_SHIP_INSTANCES = 512;
const FLOATS_PER_SHIP_INSTANCE = 16;

// --- Zero-String-Lookup uint16 Cosmetic Override Table (Hydrated from PostgreSQL Catalog) ---

export interface CosmeticWireCatalogInput {
  wireId: number;
  primaryHex?: string;
  emissiveHex?: string;
  trailHex?: string;
  shieldHex?: string;
}

export interface CosmeticGpuOverride {
  readonly wireId: number;
  readonly primaryRgb: readonly [number, number, number] | null;
  readonly emissiveRgb: readonly [number, number, number] | null;
  readonly trailRgb: readonly [number, number, number] | null;
  readonly shieldRgb: readonly [number, number, number] | null;
}

const cosmeticOverrideByWireId = new Map<number, CosmeticGpuOverride>();

function parseOptionalHexRgb(hex: string | undefined): readonly [number, number, number] | null {
  if (!hex || hex.trim().length < 6) return null;
  const sentinel: [number, number, number] = [-1, -1, -1];
  const parsed = parseHexRGB(hex, sentinel);
  return parsed[0] < 0 ? null : parsed;
}

/**
 * Hydrates the numeric uint16 -> RGB lookup table from database-driven cosmetic catalog items.
 * Hex parsing happens once here (off the 60Hz hot path) so render loops perform zero string work.
 */
export function hydrateCosmeticWireTable(items: readonly CosmeticWireCatalogInput[]): void {
  cosmeticOverrideByWireId.clear();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const id = item.wireId | 0;
    if (id <= 0 || id > 65535) continue;
    cosmeticOverrideByWireId.set(id, {
      wireId: id,
      primaryRgb: parseOptionalHexRgb(item.primaryHex),
      emissiveRgb: parseOptionalHexRgb(item.emissiveHex),
      trailRgb: parseOptionalHexRgb(item.trailHex),
      shieldRgb: parseOptionalHexRgb(item.shieldHex),
    });
  }
}

export function clearCosmeticWireTable(): void {
  cosmeticOverrideByWireId.clear();
}

export function resolveCosmeticLiveryRgb(
  skinWireId: number | undefined,
  liveryWireId: number | undefined
): readonly [number, number, number] | null {
  if (liveryWireId && liveryWireId > 0) {
    const ov = cosmeticOverrideByWireId.get(liveryWireId);
    if (ov?.primaryRgb) return ov.primaryRgb;
  }
  if (skinWireId && skinWireId > 0) {
    const ov = cosmeticOverrideByWireId.get(skinWireId);
    if (ov?.primaryRgb) return ov.primaryRgb;
  }
  return null;
}

export function resolveCosmeticEmissiveRgb(
  skinWireId: number | undefined,
  liveryWireId: number | undefined
): readonly [number, number, number] | null {
  if (liveryWireId && liveryWireId > 0) {
    const ov = cosmeticOverrideByWireId.get(liveryWireId);
    if (ov?.emissiveRgb) return ov.emissiveRgb;
  }
  if (skinWireId && skinWireId > 0) {
    const ov = cosmeticOverrideByWireId.get(skinWireId);
    if (ov?.emissiveRgb) return ov.emissiveRgb;
  }
  return null;
}

export function resolveCosmeticTrailRgb(
  skinWireId: number | undefined,
  trailWireId: number | undefined
): readonly [number, number, number] | null {
  if (trailWireId && trailWireId > 0) {
    const ov = cosmeticOverrideByWireId.get(trailWireId);
    if (ov?.trailRgb) return ov.trailRgb;
  }
  if (skinWireId && skinWireId > 0) {
    const ov = cosmeticOverrideByWireId.get(skinWireId);
    if (ov?.trailRgb) return ov.trailRgb;
  }
  return null;
}

export function resolveCosmeticShieldRgb(
  skinWireId: number | undefined,
  shieldWireId: number | undefined
): readonly [number, number, number] | null {
  if (shieldWireId && shieldWireId > 0) {
    const ov = cosmeticOverrideByWireId.get(shieldWireId);
    if (ov?.shieldRgb) return ov.shieldRgb;
  }
  if (skinWireId && skinWireId > 0) {
    const ov = cosmeticOverrideByWireId.get(skinWireId);
    if (ov?.shieldRgb) return ov.shieldRgb;
  }
  return null;
}

// Lightweight GPU Pass 4 instanced grounding drop-shadow shader (reuses ShipBatcher VAO + diffuseArr)
const SHIP_SHADOW_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec4 a_posSize;
layout(location = 3) in vec4 a_rotBankFlashDamage;
layout(location = 4) in vec4 a_factionPrimary;

uniform vec2 u_viewSize;
uniform vec3 u_cam;

out vec2 v_uv;
out float v_layer;
out float v_alpha;

void main() {
  float size = a_posSize.z;
  float packedLayer = a_posSize.w;
  float orientIdx = floor(packedLayer / 256.0 + 0.001);
  float layer = packedLayer - orientIdx * 256.0;
  float cosR = a_rotBankFlashDamage.x;
  float sinR = a_rotBankFlashDamage.y;
  float bankRad = a_rotBankFlashDamage.z;

  float shadowSize = size * 1.06;
  vec2 local = vec2(a_pos.x * shadowSize, a_pos.y * shadowSize * cos(bankRad));
  vec2 rotated = vec2(
    local.x * cosR - local.y * sinR,
    local.x * sinR + local.y * cosR
  );
  // Anti-sun offset matching sector sunDir (-0.55, -0.48, 0.68)
  vec2 world = a_posSize.xy + vec2(size * 0.14, size * 0.12) + rotated;

  vec2 screenPx = (world - u_cam.xy) * u_cam.z + u_viewSize * 0.5;
  vec2 ndc = vec2(
    (screenPx.x / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenPx.y / u_viewSize.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);

  vec2 uv = a_uv;
  if (orientIdx > 2.5) {
    uv = vec2(1.0 - a_uv.y, a_uv.x);
  } else if (orientIdx > 1.5) {
    uv = vec2(1.0 - a_uv.x, 1.0 - a_uv.y);
  } else if (orientIdx > 0.5) {
    uv = vec2(a_uv.y, 1.0 - a_uv.x);
  }
  v_uv = uv;
  v_layer = layer;
  v_alpha = a_factionPrimary.a;
}
`;

const SHIP_SHADOW_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
in float v_layer;
in float v_alpha;
out vec4 outColor;

uniform mediump sampler2DArray u_diffuseArr;

void main() {
  float off = 0.014;
  float a = texture(u_diffuseArr, vec3(v_uv, v_layer)).a * 0.36;
  a += texture(u_diffuseArr, vec3(v_uv + vec2(off, 0.0), v_layer)).a * 0.16;
  a += texture(u_diffuseArr, vec3(v_uv - vec2(off, 0.0), v_layer)).a * 0.16;
  a += texture(u_diffuseArr, vec3(v_uv + vec2(0.0, off), v_layer)).a * 0.16;
  a += texture(u_diffuseArr, vec3(v_uv - vec2(0.0, off), v_layer)).a * 0.16;

  float shadowAlpha = a * v_alpha * v_alpha * 0.38;
  if (shadowAlpha < 0.008) discard;
  outColor = vec4(0.01, 0.018, 0.04, shadowAlpha);
}
`;

interface ShipShadowLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  diffuseArr: WebGLUniformLocation | null;
}

interface ShipKinematics {
  angle: number;
  bankRad: number;
  recoil: number;
  wasFiring: boolean;
  hpRatio: number;
  shieldRatio: number;
  hitFlashMs: number;
  lastSeenFrame: number;
}

interface InstancedShipLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  diffuseArr: WebGLUniformLocation | null;
  normalArr: WebGLUniformLocation | null;
  ormArr: WebGLUniformLocation | null;
  cosmeticLut: WebGLUniformLocation | null;
  patternAtlas: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
  pbrQuality: WebGLUniformLocation | null;
}

export class ShipBatcher {
  private vao: WebGLVertexArrayObject | null = null;
  private instVBO: WebGLBuffer | null = null;
  private prog: WebGLProgram | null = null;
  private loc: InstancedShipLocations | null = null;
  private shadowProg: WebGLProgram | null = null;
  private shadowLoc: ShipShadowLocations | null = null;
  private lutState: CosmeticKitLutGlState = createCosmeticKitLutGlState();

  private diffuseArr: WebGLTexture | null = null;
  private normalArr: WebGLTexture | null = null;
  private ormArr: WebGLTexture | null = null;
  private layerSize = 256;

  private readonly diffuseUploaded = new Uint8Array(SHIP_LAYER_COUNT);
  private readonly normalUploaded = new Uint8Array(SHIP_LAYER_COUNT);
  private readonly ormUploaded = new Uint8Array(SHIP_LAYER_COUNT);
  private diffuseCount = 0;
  private normalCount = 0;
  private ormCount = 0;
  private allLayersLoaded = false;

  // Single reused offscreen canvas for resizing mismatched source PNGs during texSubImage3D
  private scratchCanvas: HTMLCanvasElement | null = null;
  private scratchCtx: CanvasRenderingContext2D | null = null;

  private readonly instData = new Float32Array(MAX_SHIP_INSTANCES * FLOATS_PER_SHIP_INSTANCE);
  private instCount = 0;
  private readonly kinematics = new Map<string, ShipKinematics>();
  private frameSeq = 0;
  private lastNow = 0;

  public init(
    gl: WebGL2RenderingContext,
    quadVBO: WebGLBuffer | null,
    aniso: AnisoInfo,
    lighting: SceneLightingCollector,
    layerSize: 256 | 512 = 256
  ): void {
    if (!quadVBO) return;

    this.layerSize = layerSize;
    this.diffuseUploaded.fill(0);
    this.normalUploaded.fill(0);
    this.ormUploaded.fill(0);
    this.diffuseCount = 0;
    this.normalCount = 0;
    this.ormCount = 0;
    this.allLayersLoaded = false;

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

    // Per-instance ship attributes (divisor 1)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);

    const stride = FLOATS_PER_SHIP_INSTANCE * 4;
    // location 2: vec4 a_posSize (x, y, size, layerIndex)
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(2, 1);
    // location 3: vec4 a_rotBankFlashDamage (cosR, sinR, bankRad, hitFlash)
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(3, 1);
    // location 4: vec4 a_factionPrimary (r, g, b, alpha)
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, 32);
    gl.vertexAttribDivisor(4, 1);
    // location 5: vec4 a_emissiveOverride (r, g, b, kitLutRow)
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, stride, 48);
    gl.vertexAttribDivisor(5, 1);

    gl.bindVertexArray(null);
    this.vao = vao;
    this.instVBO = vbo;

    this.prog = createProgram(gl, INSTANCED_SHIP_VS, INSTANCED_SHIP_FS);
    if (this.prog) {
      lighting.bindProgramLightsBlock(gl, this.prog);
      this.loc = {
        viewSize: gl.getUniformLocation(this.prog, 'u_viewSize'),
        cam: gl.getUniformLocation(this.prog, 'u_cam'),
        diffuseArr: gl.getUniformLocation(this.prog, 'u_diffuseArr'),
        normalArr: gl.getUniformLocation(this.prog, 'u_normalArr'),
        ormArr: gl.getUniformLocation(this.prog, 'u_ormArr'),
        cosmeticLut: gl.getUniformLocation(this.prog, 'u_cosmeticLut'),
        patternAtlas: gl.getUniformLocation(this.prog, 'u_patternAtlas'),
        time: gl.getUniformLocation(this.prog, 'u_time'),
        linearMode: gl.getUniformLocation(this.prog, 'u_linearMode'),
        pbrQuality: gl.getUniformLocation(this.prog, 'uPbrQuality'),
      };
    }

    this.shadowProg = createProgram(gl, SHIP_SHADOW_VS, SHIP_SHADOW_FS);
    if (this.shadowProg) {
      this.shadowLoc = {
        viewSize: gl.getUniformLocation(this.shadowProg, 'u_viewSize'),
        cam: gl.getUniformLocation(this.shadowProg, 'u_cam'),
        diffuseArr: gl.getUniformLocation(this.shadowProg, 'u_diffuseArr'),
      };
    }

    // Allocate the 3 immutable TEXTURE_2D_ARRAYs with safe neutral defaults
    this.diffuseArr = createTexture2DArray(gl, layerSize, SHIP_LAYER_COUNT, aniso, [0, 0, 0, 0]);
    this.normalArr = createTexture2DArray(gl, layerSize, SHIP_LAYER_COUNT, aniso, [128, 128, 255, 255]);
    this.ormArr = createTexture2DArray(gl, layerSize, SHIP_LAYER_COUNT, aniso, [140, 128, 0, 0]);

    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = layerSize;
      c.height = layerSize;
      this.scratchCanvas = c;
      this.scratchCtx = c.getContext('2d');
    }

    this.syncTextureArrays(gl);
  }

  private syncTextureArrays(gl: WebGL2RenderingContext): void {
    if (this.allLayersLoaded || !this.scratchCanvas) return;

    let diffuseDirty = false;
    let normalDirty = false;
    let ormDirty = false;

    for (let i = 0; i < SHIP_LAYER_COUNT; i++) {
      const filename = SHIP_LAYER_FILENAMES[i];

      if (this.diffuseArr && this.diffuseUploaded[i] === 0) {
        const img = getSpriteImageByFilename(filename);
        if (img) {
          uploadTexture2DArrayLayer(
            gl,
            this.diffuseArr,
            i,
            this.layerSize,
            img,
            this.scratchCanvas,
            this.scratchCtx
          );
          this.diffuseUploaded[i] = 1;
          this.diffuseCount++;
          diffuseDirty = true;
        }
      }

      if (this.normalArr && this.normalUploaded[i] === 0) {
        const img = getNormalImageByFilename(filename);
        if (img) {
          uploadTexture2DArrayLayer(
            gl,
            this.normalArr,
            i,
            this.layerSize,
            img,
            this.scratchCanvas,
            this.scratchCtx
          );
          this.normalUploaded[i] = 1;
          this.normalCount++;
          normalDirty = true;
        }
      }

      if (this.ormArr && this.ormUploaded[i] === 0) {
        const img = getOrmImageByFilename(filename);
        if (img) {
          uploadTexture2DArrayLayer(
            gl,
            this.ormArr,
            i,
            this.layerSize,
            img,
            this.scratchCanvas,
            this.scratchCtx
          );
          this.ormUploaded[i] = 1;
          this.ormCount++;
          ormDirty = true;
        }
      }
    }

    if (diffuseDirty && this.diffuseArr) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.diffuseArr);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
    if (normalDirty && this.normalArr) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.normalArr);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
    if (ormDirty && this.ormArr) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.ormArr);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
    if (diffuseDirty || normalDirty || ormDirty) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    }

    if (
      this.diffuseCount >= SHIP_LAYER_COUNT &&
      this.normalCount >= SHIP_LAYER_COUNT &&
      this.ormCount >= SHIP_LAYER_COUNT
    ) {
      this.allLayersLoaded = true;
      // Release scratch resize canvas once all 19x3 layers are resident on GPU
      this.scratchCanvas = null;
      this.scratchCtx = null;
    }
  }

  private pushShip(
    x: number,
    y: number,
    size: number,
    layer: number,
    cosR: number,
    sinR: number,
    bankRad: number,
    hitFlash: number,
    r: number,
    g: number,
    b: number,
    alpha: number,
    emR = 0,
    emG = 0,
    emB = 0,
    cloak = 0
  ): void {
    if (this.instCount >= MAX_SHIP_INSTANCES) return;
    const o = this.instCount * FLOATS_PER_SHIP_INSTANCE;
    const d = this.instData;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = size;
    d[o + 3] = layer;
    d[o + 4] = cosR;
    d[o + 5] = sinR;
    d[o + 6] = bankRad;
    d[o + 7] = hitFlash;
    d[o + 8] = r;
    d[o + 9] = g;
    d[o + 10] = b;
    d[o + 11] = alpha;
    d[o + 12] = emR;
    d[o + 13] = emG;
    d[o + 14] = emB;
    d[o + 15] = cloak;
    this.instCount++;
  }

  public render(
    gl: WebGL2RenderingContext,
    units: readonly RenderUnit[],
    ghost: RenderGhostSprite | null | undefined,
    now: number,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    bounds: WorldBounds,
    linearMode: number,
    shadowsEnabled = true,
    skipUnit?: (u: RenderUnit) => boolean,
    pbrQuality: 0 | 1 | 2 = 2,
    patternAtlas?: PatternAtlas2DArray
  ): void {
    if (
      !this.prog ||
      !this.loc ||
      !this.vao ||
      !this.instVBO ||
      !this.diffuseArr ||
      !this.normalArr ||
      !this.ormArr
    ) {
      return;
    }

    this.syncTextureArrays(gl);
    this.instCount = 0;

    const dt = this.lastNow > 0 ? Math.min(Math.max((now - this.lastNow) / 1000, 0), 0.05) : 1 / 60;
    this.lastNow = now;
    this.frameSeq++;
    const bankBlend = 1 - Math.exp(-dt * 12);
    const recoilDecay = Math.exp(-dt * 18);

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.baseVisualPreset || (skipUnit && skipUnit(u))) continue;

      const hpRatio = u.hpRatio ?? u.bars?.[0]?.ratio ?? -1;
      const shieldRatio = u.shieldRatio ?? -1;
      const firing = Boolean(u.isFiring || u.flagshipMuzzleFlash);

      let kin = this.kinematics.get(u.id);
      if (kin) {
        const dAng = Math.atan2(Math.sin(u.angle - kin.angle), Math.cos(u.angle - kin.angle));
        const angVel = dt > 0.0001 ? dAng / dt : 0;
        const targetBank = Math.max(-0.45, Math.min(0.45, angVel * 0.14));
        kin.bankRad += (targetBank - kin.bankRad) * bankBlend;

        if (firing && !kin.wasFiring) {
          const kick = u.size >= 64 ? 3.8 : 2.1;
          kin.recoil = Math.min(4.5, kin.recoil + kick);
        }
        kin.recoil *= recoilDecay;
        if (kin.recoil < 0.02) kin.recoil = 0;

        const tookDamage =
          (hpRatio >= 0 && kin.hpRatio >= 0 && kin.hpRatio - hpRatio > 0.005) ||
          (shieldRatio >= 0 && kin.shieldRatio >= 0 && kin.shieldRatio - shieldRatio > 0.01);
        if (tookDamage) {
          kin.hitFlashMs = 45;
        } else if (kin.hitFlashMs > 0) {
          kin.hitFlashMs = Math.max(0, kin.hitFlashMs - dt * 1000);
        }

        kin.angle = u.angle;
        kin.wasFiring = firing;
        kin.hpRatio = hpRatio;
        kin.shieldRatio = shieldRatio;
        kin.lastSeenFrame = this.frameSeq;
      } else {
        kin = {
          angle: u.angle,
          bankRad: 0,
          recoil: 0,
          wasFiring: firing,
          hpRatio,
          shieldRatio,
          hitFlashMs: 0,
          lastSeenFrame: this.frameSeq,
        };
        this.kinematics.set(u.id, kin);
      }

      const pad = Math.max(u.size, 120);
      if (
        u.x + pad < bounds.minX ||
        u.x - pad > bounds.maxX ||
        u.y + pad < bounds.minY ||
        u.y - pad > bounds.maxY
      ) {
        continue;
      }

      const layer = getUnitLayerIndex(u.unitType);
      if (layer < 0 || this.diffuseUploaded[layer] === 0) continue;

      const rotOffset = getUnitRotationOffset(u.unitType);
      const orientIdx = ((Math.round(rotOffset / (Math.PI / 2)) % 4) + 4) % 4;
      const packedLayer = layer + orientIdx * 256;
      const drawX = kin.recoil > 0 ? u.x - Math.cos(u.angle) * kin.recoil : u.x;
      const drawY = kin.recoil > 0 ? u.y - Math.sin(u.angle) * kin.recoil : u.y;

      const hullDamage = hpRatio >= 0 && hpRatio < 0.4 ? Math.min(1, (0.4 - hpRatio) / 0.4) : 0;
      const hitFlash = kin.hitFlashMs > 0 ? Math.min(1, kin.hitFlashMs / 45) : 0;
      const packedDmgFlash = Math.round(hullDamage * 15) + hitFlash * 0.99;

      const kitLutRow = getCosmeticKitLutRow(u.cosmeticKitId);
      const cosmeticLivery =
        kitLutRow === 0 && (u.cosmeticLiveryId || u.cosmeticSkinId)
          ? resolveCosmeticLiveryRgb(u.cosmeticSkinId, u.cosmeticLiveryId)
          : null;
      const cosmeticEmissive =
        kitLutRow === 0 && (u.cosmeticLiveryId || u.cosmeticSkinId)
          ? resolveCosmeticEmissiveRgb(u.cosmeticSkinId, u.cosmeticLiveryId)
          : null;

      // Keep a_factionPrimary.rgb strictly as u.factionColor when a Pilot Cosmetic Kit is active
      // so Fresnel silhouette IFF rim stays instantly readable in 2v2 and 4-player FFA.
      let r: number;
      let g: number;
      let b: number;
      if (cosmeticLivery) {
        r = cosmeticLivery[0];
        g = cosmeticLivery[1];
        b = cosmeticLivery[2];
      } else if (u.factionColor) {
        const rgb = resolveCachedHexRGB(
          u.factionColor,
          u.faction === 'enemy' ? GLOW_RGB.rose : GLOW_RGB.cyan
        );
        r = rgb[0];
        g = rgb[1];
        b = rgb[2];
      } else if (u.faction === 'enemy') {
        r = 1.0;
        g = 0.36;
        b = 0.52;
      } else {
        r = 0.32;
        g = 0.85;
        b = 1.0;
      }

      this.pushShip(
        drawX,
        drawY,
        u.size,
        packedLayer,
        Math.cos(u.angle),
        Math.sin(u.angle),
        kin.bankRad,
        packedDmgFlash,
        r,
        g,
        b,
        u.alpha ?? 1.0,
        cosmeticEmissive ? cosmeticEmissive[0] : 0,
        cosmeticEmissive ? cosmeticEmissive[1] : 0,
        cosmeticEmissive ? cosmeticEmissive[2] : 0,
        kitLutRow
      );
    }

    // Prune destroyed units from kinematics map
    if (this.kinematics.size > units.length + 16) {
      for (const [id, kin] of this.kinematics) {
        if (kin.lastSeenFrame !== this.frameSeq) {
          this.kinematics.delete(id);
        }
      }
    }

    if (ghost) {
      const layer = getUnitLayerIndex(ghost.unitType);
      if (layer >= 0 && this.diffuseUploaded[layer] !== 0) {
        const rotOffset = getUnitRotationOffset(ghost.unitType);
        const orientIdx = ((Math.round(rotOffset / (Math.PI / 2)) % 4) + 4) % 4;
        this.pushShip(
          ghost.x,
          ghost.y,
          ghost.size,
          layer + orientIdx * 256,
          1,
          0,
          0,
          0,
          0.4,
          0.9,
          1.0,
          ghost.alpha ?? 0.55
        );
      }
    }

    if (this.instCount <= 0) return;

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.diffuseArr);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      this.instData.subarray(0, this.instCount * FLOATS_PER_SHIP_INSTANCE)
    );

    // 1-draw-call grounding drop-shadow pass underneath all ship hulls
    if (shadowsEnabled && this.shadowProg && this.shadowLoc) {
      gl.useProgram(this.shadowProg);
      gl.uniform2f(this.shadowLoc.viewSize, w, h);
      gl.uniform3f(this.shadowLoc.cam, camX, camY, scale);
      gl.uniform1i(this.shadowLoc.diffuseArr, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.instCount);
    }

    // 1-draw-call PBR lit ship pass
    gl.useProgram(this.prog);
    gl.uniform2f(this.loc.viewSize, w, h);
    gl.uniform3f(this.loc.cam, camX, camY, scale);
    gl.uniform1f(this.loc.linearMode, linearMode);
    if (this.loc.pbrQuality !== null) {
      gl.uniform1i(this.loc.pbrQuality, pbrQuality);
    }
    gl.uniform1i(this.loc.diffuseArr, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.normalArr);
    gl.uniform1i(this.loc.normalArr, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.ormArr);
    gl.uniform1i(this.loc.ormArr, 2);

    const lutTex = syncCosmeticKitLutTexture(gl, this.lutState);
    if (lutTex && this.loc.cosmeticLut !== null) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, lutTex);
      gl.uniform1i(this.loc.cosmeticLut, 3);
    }
    const patTex = patternAtlas?.getTexture() ?? null;
    if (patTex && this.loc.patternAtlas !== null) {
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, patTex);
      gl.uniform1i(this.loc.patternAtlas, 4);
    }
    if (this.loc.time !== null) {
      gl.uniform1f(this.loc.time, now * 0.001);
    }

    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.instCount);
  }

  public destroy(gl: WebGL2RenderingContext): void {
    destroyCosmeticKitLutGlState(gl, this.lutState);
    if (this.instVBO) gl.deleteBuffer(this.instVBO);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.prog) gl.deleteProgram(this.prog);
    if (this.shadowProg) gl.deleteProgram(this.shadowProg);
    if (this.diffuseArr) gl.deleteTexture(this.diffuseArr);
    if (this.normalArr) gl.deleteTexture(this.normalArr);
    if (this.ormArr) gl.deleteTexture(this.ormArr);
    this.instVBO = null;
    this.vao = null;
    this.prog = null;
    this.loc = null;
    this.shadowProg = null;
    this.shadowLoc = null;
    this.diffuseArr = null;
    this.normalArr = null;
    this.ormArr = null;
    this.scratchCanvas = null;
    this.scratchCtx = null;
    this.kinematics.clear();
    this.frameSeq = 0;
    this.lastNow = 0;
    this.instCount = 0;
  }
}
