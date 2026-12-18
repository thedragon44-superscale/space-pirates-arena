// src/renderer/webgl2/webgl2Renderer.ts
// High-performance Custom WebGL2 implementation of ViewportRenderer:
//  - Ultra-fast Backdrop: 1 repeating nebula texture sample + 1-draw-call 260-star GPU point-sprite field + anti-aliased grid
//  - Zero-lighting-loop Unlit shader for giant soft EnvObjects (nebulas/gas giants/rifts)
//  - Tangent-Space Normal-Mapped Dynamic Ship Lighting (Sector Sun + Metallic Specular + Rim + 16 Live Point Lights)
//  - Hardware Trilinear Mipmapping + Anisotropic Filtering on all unit & env textures
//  - Single GPU-Instanced drawArraysInstanced call for ALL projectiles, shockwave rings, muzzle bursts & particles
//  - Crisp Native/1.5x 2D Tactical Overlay Canvas exclusively for UI text, bars, and rings

import { resolveEffectiveDpr, useSettingsStore } from '../../config/settingsStore';
import {
  detectSoftwareRenderer,
  getGpuBoundFrameStats,
  recordRendererDiagnostics,
} from '../../services/diagnosticsCollector';
import {
  DEFAULT_RESOURCE_COLORS,
  ENV_COMPONENT_KIND,
  ENV_OBJECT_TYPE,
  RenderableEnvObject,
  hexToRgba,
  isSoftEnvLayer,
} from '../../utils/envRenderer';
import {
  CachedEnvSprite,
  bakeEnvObjectOffscreen,
  serializeColorMap,
  serializeEnvObjectColorSig,
} from '../canvas2dRenderer';
import { buildSeamlessNebulaTile } from '../spaceBackdrop';
import { drawCommandBasePreset } from '../commandBasePresets';
import {
  getUnitHitboxRadius,
  getUnitHullOutlineSprite,
  getUnitNormalImage,
  getUnitRotationOffset,
  getUnitSpriteImage,
  preloadUnitNormalMaps,
  preloadUnitSprites,
} from '../spriteRegistry';
import { drawCargoBox3D } from '../cargoBoxVector';
import {
  ViewportCameraState,
  WorldBounds,
  computeCameraTransform,
  computeVisibleWorldBounds,
} from '../viewportCamera';
import type {
  RenderBeam,
  RenderCryoCloud,
  RenderFloatingText,
  RenderGhostSprite,
  RenderProjectile,
  RenderRadarBlip,
  RenderResourceNode,
  RenderUnit,
  RenderVortexMine,
  RenderWormhole,
  RenderWreckField,
  ViewportFrameState,
  ViewportRenderer,
  ViewportRendererInitOptions,
} from '../viewportRenderer';
import { VfxDistortionSample, VfxEngine, VfxLightSample } from '../vfxEngine';
import { GlowColor, getPlumeSprite, resolveGlowColor } from '../vfxSprites';
import { MAX_DISTORTIONS, PostProcessPipeline } from './postProcess';
import {
  AnisoInfo,
  createNeutralNormalTexture,
  createProgram,
  createUnitQuadVAO,
  parseHexRGB,
  queryAnisotropicExtension,
  uploadMipmappedTexture,
  uploadRepeatingTexture,
} from './glUtils';
import {
  ADDITIVE_SPRITE_FS,
  BACKDROP_FS,
  BACKDROP_VS,
  INSTANCED_VFX_FS,
  INSTANCED_VFX_VS,
  LIT_SPRITE_FS,
  LIT_SPRITE_VS,
  STARFIELD_FS,
  STARFIELD_VS,
  UNLIT_SPRITE_FS,
} from './shaders';

const MAX_LIGHTS = 16;
const STAR_COUNT = 260;
const MAX_VFX_INSTANCES = 3072;
const FLOATS_PER_INSTANCE = 16;

type VfxInstanceMode = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

const ACCENT_TORPEDO_RGB: [number, number, number] = [1.0, 0.62, 0.22];
const ACCENT_CRYO_RGB: [number, number, number] = [0.72, 0.92, 1.0];
const ACCENT_RAILGUN_RGB: [number, number, number] = [1.0, 0.94, 0.68];
const ACCENT_ION_RGB: [number, number, number] = [0.88, 0.56, 1.0];
const ACCENT_SABOTAGE_RGB: [number, number, number] = [0.78, 0.48, 1.0];
const ACCENT_ARTILLERY_RGB: [number, number, number] = [1.0, 0.70, 0.28];
const ACCENT_VORTEX_RGB: [number, number, number] = [0.68, 0.36, 1.0];
const ACCENT_TOW_RGB: [number, number, number] = [1.0, 0.75, 0.24];

function hashPhaseSeed(id: string | undefined, fallbackIdx: number): number {
  if (!id) return (fallbackIdx * 0.371) % 1;
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

const GLOW_RGB: Record<GlowColor, [number, number, number]> = {
  cyan: [0.18, 0.88, 1.0],
  blue: [0.35, 0.65, 1.0],
  amber: [1.0, 0.68, 0.22],
  rose: [1.0, 0.28, 0.48],
  violet: [0.72, 0.42, 1.0],
  ice: [0.55, 0.88, 1.0],
  emerald: [0.22, 0.92, 0.62],
  white: [1.0, 0.98, 0.95],
};

const STAR_TINTS: readonly [number, number, number][] = [
  [0.88, 0.95, 1.0],
  [0.97, 0.98, 1.0],
  [0.97, 0.98, 1.0],
  [0.73, 0.9, 1.0],
  [1.0, 0.94, 0.78],
  [0.91, 0.84, 1.0],
];

interface GpuEnvCacheEntry {
  baked: CachedEnvSprite;
  texture: WebGLTexture;
}

interface BackdropLocations {
  nebulaTex: WebGLUniformLocation | null;
  viewSize: WebGLUniformLocation | null;
  camera: WebGLUniformLocation | null;
  bgColor: WebGLUniformLocation | null;
  gridParams: WebGLUniformLocation | null;
  gridColor: WebGLUniformLocation | null;
  borderColor: WebGLUniformLocation | null;
}

interface StarfieldLocations {
  viewSize: WebGLUniformLocation | null;
  camera: WebGLUniformLocation | null;
}

interface UnlitLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  spritePos: WebGLUniformLocation | null;
  spriteSize: WebGLUniformLocation | null;
  rot: WebGLUniformLocation | null;
  diffuse: WebGLUniformLocation | null;
  alpha: WebGLUniformLocation | null;
}

interface LitLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  spritePos: WebGLUniformLocation | null;
  spriteSize: WebGLUniformLocation | null;
  rot: WebGLUniformLocation | null;
  diffuse: WebGLUniformLocation | null;
  normal: WebGLUniformLocation | null;
  alpha: WebGLUniformLocation | null;
  unlitMix: WebGLUniformLocation | null;
  rimColor: WebGLUniformLocation | null;
  rimStrength: WebGLUniformLocation | null;
  specStrength: WebGLUniformLocation | null;
  lightCount: WebGLUniformLocation | null;
  lightPosRad: WebGLUniformLocation | null;
  lightColor: WebGLUniformLocation | null;
}

interface AddSpriteLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  spritePos: WebGLUniformLocation | null;
  spriteSize: WebGLUniformLocation | null;
  rot: WebGLUniformLocation | null;
  tex: WebGLUniformLocation | null;
  tint: WebGLUniformLocation | null;
}

interface InstancedVfxLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
}

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export class WebGL2Renderer implements ViewportRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private overlayCtx: CanvasRenderingContext2D | null = null;

  private viewWidth = 1;
  private viewHeight = 1;
  private dpr = 1;
  private overlayDpr = 1;
  private defaultBackground = '#050811';
  private contextLost = false;
  private webglRenderer: string | null = null;
  private webglVendor: string | null = null;
  private isSoftwareRenderer = false;
  private autoQualityTier: 0 | 1 | 2 | 3 = 0;
  private lastAutoCapCheckMs = 0;

  private aniso: AnisoInfo = { ext: null, maxAniso: 1 };
  private quadVAO: WebGLVertexArrayObject | null = null;
  private quadVBO: WebGLBuffer | null = null;
  private starVAO: WebGLVertexArrayObject | null = null;
  private starVBO: WebGLBuffer | null = null;
  private instVAO: WebGLVertexArrayObject | null = null;
  private instVBO: WebGLBuffer | null = null;
  private instData = new Float32Array(MAX_VFX_INSTANCES * FLOATS_PER_INSTANCE);
  private instCount = 0;

  private neutralNormalTex: WebGLTexture | null = null;
  private nebulaTex: WebGLTexture | null = null;

  private backdropProg: WebGLProgram | null = null;
  private starProg: WebGLProgram | null = null;
  private unlitProg: WebGLProgram | null = null;
  private litProg: WebGLProgram | null = null;
  private addProg: WebGLProgram | null = null;
  private instVfxProg: WebGLProgram | null = null;

  private backdropLoc!: BackdropLocations;
  private starLoc!: StarfieldLocations;
  private unlitLoc!: UnlitLocations;
  private litLoc!: LitLocations;
  private addLoc!: AddSpriteLocations;
  private instVfxLoc!: InstancedVfxLocations;

  // GPU texture caches
  private unitDiffuseTex = new Map<string, WebGLTexture>();
  private unitNormalTex = new Map<string, WebGLTexture>();
  private plumeTex = new Map<GlowColor, WebGLTexture>();
  private hexRgbCache = new Map<string, [number, number, number]>();

  // EnvObject GPU cache (baked once on map load via shared Canvas2D baker, then mipmapped on GPU)
  private envObjects: readonly RenderableEnvObject[] = [];
  private lastEnvColorMap: Record<number, string> | null = null;
  private lastEnvColorSig = '';
  private lastEnvBakeDpr = 1;
  private envGpuCache = new Map<number, GpuEnvCacheEntry>();
  private envActiveIds = new Set<number>();
  private envParentById = new Map<number, RenderableEnvObject>();
  private sortedUnitsScratch: RenderUnit[] = [];

  // Shared zero-GC combat VFX pool, post-processing & reusable uniform arrays
  private vfxEngine = new VfxEngine();
  private postProcess = new PostProcessPipeline();
  private lightSamples: VfxLightSample[] = [];
  private lightPosRadBuf = new Float32Array(MAX_LIGHTS * 4);
  private lightColorBuf = new Float32Array(MAX_LIGHTS * 3);
  private distortionSamples: VfxDistortionSample[] = [];
  private distortPosRadBuf = new Float32Array(MAX_DISTORTIONS * 4);
  private distortParamsBuf = new Float32Array(MAX_DISTORTIONS * 4);

  private onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    console.warn('[WEBGL2] WebGL2 context lost.');
  };

  private onContextRestoredBound = () => {
    this.contextLost = false;
    console.info('[WEBGL2] WebGL2 context restored.');
  };

  public init(canvas: HTMLCanvasElement, options?: ViewportRendererInitOptions): void {
    this.canvas = canvas;
    if (options?.backgroundColor) {
      this.defaultBackground = options.backgroundColor;
    }

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      console.error('[WEBGL2] Failed to acquire WebGL2 context on viewport canvas.');
      return;
    }

    this.gl = gl;
    this.queryGpuIdentity(gl);
    const autoCapEnabled = useSettingsStore.getState().autoResolutionScale ?? true;
    // Software WebGL renderers immediately start at Tier 2 (1x DPR, post-process bypassed, reduced lights).
    this.autoQualityTier = autoCapEnabled && this.isSoftwareRenderer ? 2 : 0;
    this.lastAutoCapCheckMs = 0;
    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);

    this.aniso = queryAnisotropicExtension(gl);
    const quad = createUnitQuadVAO(gl);
    this.quadVAO = quad.vao;
    this.quadVBO = quad.vbo;
    this.neutralNormalTex = createNeutralNormalTexture(gl);
    this.nebulaTex = uploadRepeatingTexture(gl, buildSeamlessNebulaTile());

    this.initStarfieldBuffer(gl);
    this.initInstancedVfxBuffer(gl);
    this.postProcess.init(gl);

    this.backdropProg = createProgram(gl, BACKDROP_VS, BACKDROP_FS);
    this.starProg = createProgram(gl, STARFIELD_VS, STARFIELD_FS);
    this.unlitProg = createProgram(gl, LIT_SPRITE_VS, UNLIT_SPRITE_FS);
    this.litProg = createProgram(gl, LIT_SPRITE_VS, LIT_SPRITE_FS);
    this.addProg = createProgram(gl, LIT_SPRITE_VS, ADDITIVE_SPRITE_FS);
    this.instVfxProg = createProgram(gl, INSTANCED_VFX_VS, INSTANCED_VFX_FS);

    if (this.backdropProg) {
      this.backdropLoc = {
        nebulaTex: gl.getUniformLocation(this.backdropProg, 'u_nebulaTex'),
        viewSize: gl.getUniformLocation(this.backdropProg, 'u_viewSize'),
        camera: gl.getUniformLocation(this.backdropProg, 'u_camera'),
        bgColor: gl.getUniformLocation(this.backdropProg, 'u_bgColor'),
        gridParams: gl.getUniformLocation(this.backdropProg, 'u_gridParams'),
        gridColor: gl.getUniformLocation(this.backdropProg, 'u_gridColor'),
        borderColor: gl.getUniformLocation(this.backdropProg, 'u_borderColor'),
      };
    }

    if (this.starProg) {
      this.starLoc = {
        viewSize: gl.getUniformLocation(this.starProg, 'u_viewSize'),
        camera: gl.getUniformLocation(this.starProg, 'u_camera'),
      };
    }

    if (this.unlitProg) {
      this.unlitLoc = {
        viewSize: gl.getUniformLocation(this.unlitProg, 'u_viewSize'),
        cam: gl.getUniformLocation(this.unlitProg, 'u_cam'),
        spritePos: gl.getUniformLocation(this.unlitProg, 'u_spritePos'),
        spriteSize: gl.getUniformLocation(this.unlitProg, 'u_spriteSize'),
        rot: gl.getUniformLocation(this.unlitProg, 'u_rot'),
        diffuse: gl.getUniformLocation(this.unlitProg, 'u_diffuse'),
        alpha: gl.getUniformLocation(this.unlitProg, 'u_alpha'),
      };
    }

    if (this.litProg) {
      this.litLoc = {
        viewSize: gl.getUniformLocation(this.litProg, 'u_viewSize'),
        cam: gl.getUniformLocation(this.litProg, 'u_cam'),
        spritePos: gl.getUniformLocation(this.litProg, 'u_spritePos'),
        spriteSize: gl.getUniformLocation(this.litProg, 'u_spriteSize'),
        rot: gl.getUniformLocation(this.litProg, 'u_rot'),
        diffuse: gl.getUniformLocation(this.litProg, 'u_diffuse'),
        normal: gl.getUniformLocation(this.litProg, 'u_normal'),
        alpha: gl.getUniformLocation(this.litProg, 'u_alpha'),
        unlitMix: gl.getUniformLocation(this.litProg, 'u_unlitMix'),
        rimColor: gl.getUniformLocation(this.litProg, 'u_rimColor'),
        rimStrength: gl.getUniformLocation(this.litProg, 'u_rimStrength'),
        specStrength: gl.getUniformLocation(this.litProg, 'u_specStrength'),
        lightCount: gl.getUniformLocation(this.litProg, 'u_lightCount'),
        lightPosRad: gl.getUniformLocation(this.litProg, 'u_lightPosRad'),
        lightColor: gl.getUniformLocation(this.litProg, 'u_lightColor'),
      };
    }

    if (this.addProg) {
      this.addLoc = {
        viewSize: gl.getUniformLocation(this.addProg, 'u_viewSize'),
        cam: gl.getUniformLocation(this.addProg, 'u_cam'),
        spritePos: gl.getUniformLocation(this.addProg, 'u_spritePos'),
        spriteSize: gl.getUniformLocation(this.addProg, 'u_spriteSize'),
        rot: gl.getUniformLocation(this.addProg, 'u_rot'),
        tex: gl.getUniformLocation(this.addProg, 'u_tex'),
        tint: gl.getUniformLocation(this.addProg, 'u_tint'),
      };
    }

    if (this.instVfxProg) {
      this.instVfxLoc = {
        viewSize: gl.getUniformLocation(this.instVfxProg, 'u_viewSize'),
        cam: gl.getUniformLocation(this.instVfxProg, 'u_cam'),
        time: gl.getUniformLocation(this.instVfxProg, 'u_time'),
      };
    }

    // Mount lightweight transparent 2D tactical overlay sibling canvas for crisp HUD text, bars & rings
    const parent = canvas.parentElement;
    if (parent) {
      const overlay = document.createElement('canvas');
      overlay.style.position = 'absolute';
      overlay.style.inset = '0';
      overlay.style.width = '100%';
      overlay.style.height = '100%';
      overlay.style.pointerEvents = 'none';
      overlay.style.display = 'block';
      canvas.insertAdjacentElement('afterend', overlay);
      this.overlayCanvas = overlay;
      this.overlayCtx = overlay.getContext('2d', { alpha: true });
    }

    preloadUnitSprites();
    preloadUnitNormalMaps();
  }

  private initStarfieldBuffer(gl: WebGL2RenderingContext): void {
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) return;

    const data = new Float32Array(STAR_COUNT * 8);
    for (let i = 0; i < STAR_COUNT; i++) {
      const base = i * 8;
      const x = deterministicRand(i * 3.1 + 1);
      const y = deterministicRand(i * 5.7 + 2);
      const rRand = deterministicRand(i * 7.3 + 3);
      const cRand = deterministicRand(i * 11.9 + 4);
      const phase = deterministicRand(i * 13.7 + 5) * Math.PI * 2 + 0.25;

      let parallax = 0.09;
      let radius = 0.65 + rRand * 0.45;
      let isHero = false;

      if (i >= 225) {
        parallax = 0.44;
        radius = 1.25 + rRand * 0.85;
        isHero = true;
      } else if (i >= 145) {
        parallax = 0.22;
        radius = 0.95 + rRand * 0.6;
      }

      const tint = STAR_TINTS[Math.floor(cRand * STAR_TINTS.length) % STAR_TINTS.length];
      data[base] = x;
      data[base + 1] = y;
      data[base + 2] = parallax;
      data[base + 3] = radius;
      data[base + 4] = tint[0];
      data[base + 5] = tint[1];
      data[base + 6] = tint[2];
      data[base + 7] = isHero ? -phase : phase;
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

    // location 0: vec4 a_posParallaxSize
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    // location 1: vec4 a_colorPhase
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);

    gl.bindVertexArray(null);
    this.starVAO = vao;
    this.starVBO = vbo;
  }

  private initInstancedVfxBuffer(gl: WebGL2RenderingContext): void {
    if (!this.quadVBO) return;
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) return;

    gl.bindVertexArray(vao);

    // Per-vertex unit quad attributes (divisor 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

    // Per-instance attributes (divisor 1)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);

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
    this.instVAO = vao;
    this.instVBO = vbo;
  }

  private resolveColorRGB(
    hex: string | undefined,
    fallback: [number, number, number]
  ): [number, number, number] {
    if (!hex) return fallback;
    const cached = this.hexRgbCache.get(hex);
    if (cached) return cached;
    const parsed = parseHexRGB(hex, fallback);
    if (this.hexRgbCache.size < 256) {
      this.hexRgbCache.set(hex, parsed);
    }
    return parsed;
  }

  private pushVfxInstance(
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

  private queryGpuIdentity(gl: WebGL2RenderingContext): void {
    try {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const rawRenderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
        const rawVendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
        this.webglRenderer = typeof rawRenderer === 'string' && rawRenderer.length > 0 ? rawRenderer : null;
        this.webglVendor = typeof rawVendor === 'string' && rawVendor.length > 0 ? rawVendor : null;
      } else {
        this.webglRenderer = null;
        this.webglVendor = null;
      }
    } catch {
      this.webglRenderer = null;
      this.webglVendor = null;
    }
    this.isSoftwareRenderer = detectSoftwareRenderer(this.webglRenderer);
  }

  public resize(width: number, height: number, dpr?: number): void {
    const nextW = Math.max(1, Math.floor(width));
    const nextH = Math.max(1, Math.floor(height));
    const autoCapEnabled = useSettingsStore.getState().autoResolutionScale ?? true;
    const uncappedDpr = resolveEffectiveDpr(dpr, false);
    const activeTier = autoCapEnabled ? this.autoQualityTier : 0;
    const nextDpr =
      activeTier >= 3
        ? 0.75
        : activeTier >= 1
        ? Math.min(uncappedDpr, 1)
        : uncappedDpr;
    // Keep the 2D tactical overlay crisp at >= 1x even when WebGL2 steps down to 0.75x at Tier 3.
    const nextOverlayDpr = nextDpr < 1 ? 1 : nextDpr;

    this.viewWidth = nextW;
    this.viewHeight = nextH;
    this.dpr = nextDpr;
    this.overlayDpr = nextOverlayDpr;

    const pixelW = Math.round(nextW * nextDpr);
    const pixelH = Math.round(nextH * nextDpr);
    const overlayW = Math.round(nextW * nextOverlayDpr);
    const overlayH = Math.round(nextH * nextOverlayDpr);

    if (this.canvas) {
      if (this.canvas.width !== pixelW) this.canvas.width = pixelW;
      if (this.canvas.height !== pixelH) this.canvas.height = pixelH;
    }
    if (this.overlayCanvas) {
      if (this.overlayCanvas.width !== overlayW) this.overlayCanvas.width = overlayW;
      if (this.overlayCanvas.height !== overlayH) this.overlayCanvas.height = overlayH;
    }
    if (this.gl) {
      this.gl.viewport(0, 0, pixelW, pixelH);
      this.postProcess.resize(this.gl, pixelW, pixelH);
    }
    recordRendererDiagnostics({
      backend: 'webgl2',
      webglRenderer: this.webglRenderer,
      webglVendor: this.webglVendor,
      isSoftwareRenderer: this.isSoftwareRenderer,
      devicePixelRatio: dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio ?? 1 : 1),
      effectiveDpr: nextDpr,
      canvasWidth: pixelW,
      canvasHeight: pixelH,
      autoScaleCapped: activeTier > 0,
      autoQualityTier: activeTier,
    });
  }

  public setEnvObjects(
    envObjects: readonly RenderableEnvObject[],
    colorByResourceEnum: Record<number, string> = DEFAULT_RESOURCE_COLORS
  ): void {
    const gl = this.gl;
    const bakeDpr = Math.min(this.dpr, 1.5);
    if (
      envObjects === this.envObjects &&
      colorByResourceEnum === this.lastEnvColorMap &&
      bakeDpr === this.lastEnvBakeDpr
    ) {
      return;
    }

    const colorMapChanged = colorByResourceEnum !== this.lastEnvColorMap;
    this.envObjects = envObjects;
    this.lastEnvColorMap = colorByResourceEnum;
    this.lastEnvBakeDpr = bakeDpr;
    this.envActiveIds.clear();
    this.envParentById.clear();

    if (!envObjects || envObjects.length === 0) {
      if (gl && this.envGpuCache.size > 0) {
        for (const entry of this.envGpuCache.values()) {
          gl.deleteTexture(entry.texture);
        }
        this.envGpuCache.clear();
      }
      return;
    }

    if (colorMapChanged || !this.lastEnvColorSig) {
      this.lastEnvColorSig = serializeColorMap(colorByResourceEnum);
    }
    const colorSig = this.lastEnvColorSig;

    for (let i = 0; i < envObjects.length; i++) {
      const obj = envObjects[i];
      this.envActiveIds.add(obj.id);
      this.envParentById.set(obj.id, obj);

      if (!gl) continue;
      const soft = isSoftEnvLayer(obj.objectType);
      const objColorSig = serializeEnvObjectColorSig(obj, colorSig);
      const existing = this.envGpuCache.get(obj.id);
      if (
        !existing ||
        existing.baked.blueprintId !== obj.blueprintId ||
        existing.baked.componentCount !== obj.components.length ||
        existing.baked.boundingRadius !== obj.boundingRadius ||
        existing.baked.colorSig !== objColorSig ||
        existing.baked.bakeDpr !== bakeDpr ||
        existing.baked.soft !== soft
      ) {
        if (existing) gl.deleteTexture(existing.texture);
        const baked = bakeEnvObjectOffscreen(obj, colorByResourceEnum, objColorSig, soft, bakeDpr);
        const tex = uploadMipmappedTexture(gl, baked.canvas, this.aniso);
        if (tex) {
          this.envGpuCache.set(obj.id, { baked, texture: tex });
        }
      }
    }

    if (gl) {
      for (const [id, entry] of this.envGpuCache) {
        if (!this.envActiveIds.has(id)) {
          gl.deleteTexture(entry.texture);
          this.envGpuCache.delete(id);
        }
      }
    }
  }

  public render(frame: ViewportFrameState, camera: ViewportCameraState): void {
    const gl = this.gl;
    if (!gl || this.contextLost || !this.quadVAO) return;

    const w = this.viewWidth;
    const h = this.viewHeight;
    const { scale, offsetX, offsetY } = computeCameraTransform(camera, w, h);
    const bounds = computeVisibleWorldBounds(camera, w, h, 260);
    const baseCamX = (w * 0.5 - offsetX) / scale;
    const baseCamY = (h * 0.5 - offsetY) / scale;

    this.vfxEngine.update(frame.units, frame.now, baseCamX, baseCamY, frame.worldWidth, frame.worldHeight);
    const shake = this.vfxEngine.getCameraShake();
    const camX = baseCamX - shake.x / scale;
    const camY = baseCamY - shake.y / scale;

    const settings = useSettingsStore.getState();
    const autoCapEnabled = settings.autoResolutionScale ?? true;
    if (!autoCapEnabled && this.autoQualityTier > 0) {
      this.autoQualityTier = 0;
      this.resize(w, h);
    } else if (
      autoCapEnabled &&
      this.autoQualityTier < 3 &&
      frame.now - this.lastAutoCapCheckMs >= 2200
    ) {
      this.lastAutoCapCheckMs = frame.now;
      const stats = getGpuBoundFrameStats();
      const thresholdMs = this.autoQualityTier === 0 ? 30 : 26;
      const gpuBound =
        this.isSoftwareRenderer ||
        (stats.frameCount >= 45 &&
          stats.renderCount >= 30 &&
          stats.frameAvgMs > thresholdMs &&
          stats.renderAvgMs < 10);
      if (gpuBound) {
        let nextTier: 0 | 1 | 2 | 3 = (this.autoQualityTier + 1) as 1 | 2 | 3;
        // Skip Tier 1 (DPR->1x) if DPR is already <= 1 so we immediately relieve fill-rate via Tier 2.
        if (nextTier === 1 && this.dpr <= 1) {
          nextTier = 2;
        }
        this.autoQualityTier = nextTier;
        this.resize(w, h);
      }
    }
    const activeTier = autoCapEnabled ? this.autoQualityTier : 0;
    const dynamicLightingEnabled = settings.dynamicLighting ?? true;
    const maxDynamicLights = activeTier >= 2 ? 6 : MAX_LIGHTS;
    const postProcessBypassed = activeTier >= 2;
    const bloomIntensity = postProcessBypassed
      ? 0
      : Math.max(0, Math.min(1.5, settings.bloomIntensity ?? 0.65));
    const spaceDistortionEnabled = !postProcessBypassed && (settings.spaceDistortion ?? true);

    const lightCount = dynamicLightingEnabled
      ? this.collectDynamicLights(frame, bounds, maxDynamicLights)
      : 0;
    const distortCount = spaceDistortionEnabled
      ? this.collectDistortionWells(frame, w, h, camX, camY, scale, bounds)
      : 0;

    const usePostProcess =
      !postProcessBypassed &&
      this.postProcess.isReady() &&
      (bloomIntensity > 0.005 || distortCount > 0);
    const pxW = Math.round(w * this.dpr);
    const pxH = Math.round(h * this.dpr);
    if (usePostProcess) {
      this.postProcess.beginScene(gl);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, pxW, pxH);
    }

    gl.disable(gl.DEPTH_TEST);

    const bg = parseHexRGB(frame.backgroundColor || this.defaultBackground);
    let scissorRect: { x: number; y: number; w: number; h: number } | null = null;
    if (frame.clipToWorldBounds && frame.worldWidth > 0 && frame.worldHeight > 0) {
      const effOffX = offsetX + shake.x;
      const effOffY = offsetY + shake.y;
      const x0 = Math.max(0, Math.min(pxW, Math.round(effOffX * this.dpr)));
      const x1 = Math.max(0, Math.min(pxW, Math.round((effOffX + frame.worldWidth * scale) * this.dpr)));
      const topPx = Math.round(effOffY * this.dpr);
      const botPx = Math.round((effOffY + frame.worldHeight * scale) * this.dpr);
      const y0 = Math.max(0, Math.min(pxH, pxH - botPx));
      const y1 = Math.max(0, Math.min(pxH, pxH - topPx));
      scissorRect = {
        x: x0,
        y: y0,
        w: Math.max(0, x1 - x0),
        h: Math.max(0, y1 - y0),
      };
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(bg[0], bg[1], bg[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(scissorRect.x, scissorRect.y, scissorRect.w, scissorRect.h);
    } else {
      gl.disable(gl.SCISSOR_TEST);
    }

    // --- PASS 1: Ultra-Fast Backdrop (1 nebula texture lookup + crisp grid/border) ---
    gl.bindVertexArray(this.quadVAO);
    gl.disable(gl.BLEND);
    if (this.backdropProg && this.nebulaTex) {
      gl.useProgram(this.backdropProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.nebulaTex);
      gl.uniform1i(this.backdropLoc.nebulaTex, 0);
      gl.uniform2f(this.backdropLoc.viewSize, w, h);
      gl.uniform4f(this.backdropLoc.camera, camX, camY, scale, frame.now * 0.001);
      gl.uniform3f(this.backdropLoc.bgColor, bg[0], bg[1], bg[2]);

      if (frame.backdrop?.kind === 'grid') {
        const showBorder =
          Boolean(frame.backdrop.borderColor) && (frame.backdrop.borderWidth ?? 4) > 0;
        gl.uniform4f(
          this.backdropLoc.gridParams,
          frame.backdrop.spacing,
          frame.worldWidth,
          frame.worldHeight,
          frame.backdrop.infiniteGrid ? 2.0 : 1.0
        );
        gl.uniform4f(this.backdropLoc.gridColor, 0.0, 0.95, 1.0, 0.055);
        if (showBorder) {
          gl.uniform4f(this.backdropLoc.borderColor, 0.66, 0.33, 0.97, 0.9);
        } else {
          gl.uniform4f(this.backdropLoc.borderColor, 0.0, 0.0, 0.0, 0.0);
        }
      } else {
        gl.uniform4f(this.backdropLoc.gridParams, 500, frame.worldWidth, frame.worldHeight, 0.0);
        gl.uniform4f(this.backdropLoc.gridColor, 0, 0, 0, 0);
        gl.uniform4f(this.backdropLoc.borderColor, 0.0, 0.0, 0.0, 0.0);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // --- PASS 1b: 1-Draw-Call GPU Point-Sprite Parallax Starfield ---
    gl.enable(gl.BLEND);
    if (this.starProg && this.starVAO && frame.backdrop?.kind === 'grid') {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.bindVertexArray(this.starVAO);
      gl.useProgram(this.starProg);
      gl.uniform2f(this.starLoc.viewSize, w, h);
      gl.uniform4f(this.starLoc.camera, camX, camY, this.dpr, frame.now * 0.001);
      gl.drawArrays(gl.POINTS, 0, STAR_COUNT);
    }

    // --- PASS 2: EnvObjects (Soft = zero-light Unlit shader; Solid = Sun/Rim Lit shader) ---
    gl.bindVertexArray(this.quadVAO);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    if (this.unlitProg) {
      this.drawSoftEnvPassGL(gl, w, h, camX, camY, scale, bounds);
    }

    if (this.litProg) {
      this.bindLitPassUniforms(gl, w, h, camX, camY, scale, lightCount);
      this.drawSolidEnvPassGL(gl, bounds);
    }

    // --- PASS 3: Additive Engine Thruster Plumes (Behind Ships) ---
    if (this.addProg) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(this.addProg);
      gl.uniform2f(this.addLoc.viewSize, w, h);
      gl.uniform3f(this.addLoc.cam, camX, camY, scale);
      gl.uniform1i(this.addLoc.tex, 0);
      this.drawUnitPlumesGL(gl, frame.units, frame.now, bounds);
    }

    // --- PASS 4: Normal-Mapped Dynamically Lit Ship Sprites ---
    if (this.litProg) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.bindLitPassUniforms(gl, w, h, camX, camY, scale, lightCount);
      this.drawUnitsGL(gl, frame.units, bounds);

      if (frame.ghostSprite) {
        this.drawGhostGL(gl, frame.ghostSprite);
      }
    }

    // --- PASS 5: Single GPU-Instanced Additive Pass for ALL AOE Fields, Bolts, Beams, Anomalies, Muzzle Flashes, Shockwaves & Sparks ---
    if (this.instVfxProg && this.instVAO && this.instVBO) {
      this.instCount = 0;
      if (frame.cryoClouds && frame.cryoClouds.length > 0) {
        this.queueCryoCloudInstances(frame.cryoClouds, frame.now, bounds);
      }
      if (frame.vortexMines && frame.vortexMines.length > 0) {
        this.queueVortexMineInstances(frame.vortexMines, frame.now, bounds);
      }
      if (frame.wormholes && frame.wormholes.length > 0) {
        this.queueWormholeInstances(frame.wormholes, frame.now, bounds);
      }
      this.queueMuzzleGlowInstances(frame.units, bounds);
      if (frame.beams && frame.beams.length > 0) {
        this.queueBeamInstances(frame.beams, bounds);
      }
      this.queueProjectileInstances(frame.projectiles, bounds);
      this.queueVfxPoolInstances(bounds);

      if (this.instCount > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.bindVertexArray(this.instVAO);
        gl.useProgram(this.instVfxProg);
        gl.uniform2f(this.instVfxLoc.viewSize, w, h);
        gl.uniform3f(this.instVfxLoc.cam, camX, camY, scale);
        gl.uniform1f(this.instVfxLoc.time, (frame.now * 0.001) % 3600);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
        gl.bufferSubData(
          gl.ARRAY_BUFFER,
          0,
          this.instData.subarray(0, this.instCount * FLOATS_PER_INSTANCE)
        );
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.instCount);
      }
    }

    gl.bindVertexArray(null);

    // --- PASS 5b: Dual-Kawase HDR Bloom + Space-Time Distortion Composite ---
    if (usePostProcess) {
      this.postProcess.endAndComposite(
        gl,
        this.quadVAO,
        bloomIntensity,
        this.distortPosRadBuf,
        this.distortParamsBuf,
        distortCount,
        scissorRect,
        bg
      );
    } else if (scissorRect) {
      gl.disable(gl.SCISSOR_TEST);
    }

    // --- PASS 6: Crisp 2D Tactical Overlay (Labels, Bars, Rings, Shield Arcs, Orbit Dashes) ---
    this.renderTacticalOverlay2D(frame, scale, offsetX + shake.x, offsetY + shake.y, bounds);
  }

  public destroy(): void {
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
      this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    }

    const gl = this.gl;
    if (gl) {
      for (const tex of this.unitDiffuseTex.values()) gl.deleteTexture(tex);
      for (const tex of this.unitNormalTex.values()) gl.deleteTexture(tex);
      for (const tex of this.plumeTex.values()) gl.deleteTexture(tex);
      for (const entry of this.envGpuCache.values()) gl.deleteTexture(entry.texture);
      if (this.neutralNormalTex) gl.deleteTexture(this.neutralNormalTex);
      if (this.nebulaTex) gl.deleteTexture(this.nebulaTex);
      if (this.quadVBO) gl.deleteBuffer(this.quadVBO);
      if (this.quadVAO) gl.deleteVertexArray(this.quadVAO);
      if (this.starVBO) gl.deleteBuffer(this.starVBO);
      if (this.starVAO) gl.deleteVertexArray(this.starVAO);
      if (this.instVBO) gl.deleteBuffer(this.instVBO);
      if (this.instVAO) gl.deleteVertexArray(this.instVAO);
      if (this.backdropProg) gl.deleteProgram(this.backdropProg);
      if (this.starProg) gl.deleteProgram(this.starProg);
      if (this.unlitProg) gl.deleteProgram(this.unlitProg);
      if (this.litProg) gl.deleteProgram(this.litProg);
      if (this.addProg) gl.deleteProgram(this.addProg);
      if (this.instVfxProg) gl.deleteProgram(this.instVfxProg);
      this.postProcess.destroy(gl);
    }

    this.unitDiffuseTex.clear();
    this.unitNormalTex.clear();
    this.plumeTex.clear();
    this.envGpuCache.clear();
    this.envObjects = [];
    this.lastEnvColorMap = null;
    this.vfxEngine.reset();

    if (this.overlayCanvas && this.overlayCanvas.parentElement) {
      this.overlayCanvas.parentElement.removeChild(this.overlayCanvas);
    }
    this.overlayCanvas = null;
    this.overlayCtx = null;
    this.gl = null;
    this.canvas = null;
  }

  // --- INTERNAL GPU HELPERS ---

  private getUnitDiffuseTexture(gl: WebGL2RenderingContext, unitType: string): WebGLTexture | null {
    const existing = this.unitDiffuseTex.get(unitType);
    if (existing) return existing;
    const img = getUnitSpriteImage(unitType);
    if (!img) return null;
    const tex = uploadMipmappedTexture(gl, img, this.aniso);
    if (tex) this.unitDiffuseTex.set(unitType, tex);
    return tex;
  }

  private getUnitNormalTexture(gl: WebGL2RenderingContext, unitType: string): WebGLTexture | null {
    const existing = this.unitNormalTex.get(unitType);
    if (existing) return existing;
    const img = getUnitNormalImage(unitType);
    if (!img) return this.neutralNormalTex;
    const tex = uploadMipmappedTexture(gl, img, this.aniso);
    if (tex) {
      this.unitNormalTex.set(unitType, tex);
      return tex;
    }
    return this.neutralNormalTex;
  }

  private getPlumeTexture(gl: WebGL2RenderingContext, color: GlowColor): WebGLTexture | null {
    const existing = this.plumeTex.get(color);
    if (existing) return existing;
    const tex = uploadMipmappedTexture(gl, getPlumeSprite(color), this.aniso);
    if (tex) this.plumeTex.set(color, tex);
    return tex;
  }

  private collectDynamicLights(
    frame: ViewportFrameState,
    bounds: WorldBounds,
    maxLights: number = MAX_LIGHTS
  ): number {
    this.lightSamples.length = 0;
    const cap = Math.max(0, Math.min(MAX_LIGHTS, maxLights));
    if (cap === 0) return 0;

    this.vfxEngine.collectBrightLights(bounds, this.lightSamples, Math.min(6, cap));

    // Continuous raycast beams emit strong dynamic lights along their endpoints
    if (frame.beams && frame.beams.length > 0) {
      for (let i = 0; i < frame.beams.length && this.lightSamples.length < MAX_LIGHTS - 2; i++) {
        const bm = frame.beams[i];
        const rgb = this.resolveColorRGB(bm.color, GLOW_RGB[resolveGlowColor(bm.color)]);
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
          this.lightSamples.length < MAX_LIGHTS - 2 &&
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

    // Triggered vortex mines & active wormhole portals emit ambient spatial glow
    if (frame.vortexMines && frame.vortexMines.length > 0) {
      for (let i = 0; i < frame.vortexMines.length && this.lightSamples.length < MAX_LIGHTS - 2; i++) {
        const vm = frame.vortexMines[i];
        if (!vm.triggered) continue;
        if (vm.x < bounds.minX || vm.x > bounds.maxX || vm.y < bounds.minY || vm.y > bounds.maxY) continue;
        const rgb = this.resolveColorRGB(vm.color, GLOW_RGB.violet);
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

    if (frame.wormholes && frame.wormholes.length > 0) {
      for (let i = 0; i < frame.wormholes.length && this.lightSamples.length < MAX_LIGHTS - 2; i++) {
        const wh = frame.wormholes[i];
        const rgb = this.resolveColorRGB(wh.color, wh.isTow ? GLOW_RGB.amber : GLOW_RGB.cyan);
        for (const [px, py] of [
          [wh.ox, wh.oy],
          [wh.ex, wh.ey],
        ]) {
          if (this.lightSamples.length >= MAX_LIGHTS - 2) break;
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

    // Cryo Flak clouds cast faction-tinted icy dynamic point lights onto nearby normal-mapped ships & rocks
    if (frame.cryoClouds && frame.cryoClouds.length > 0) {
      for (let i = 0; i < frame.cryoClouds.length && this.lightSamples.length < MAX_LIGHTS - 4; i++) {
        const cl = frame.cryoClouds[i];
        if (
          cl.x + cl.radius < bounds.minX ||
          cl.x - cl.radius > bounds.maxX ||
          cl.y + cl.radius < bounds.minY ||
          cl.y - cl.radius > bounds.maxY
        ) {
          continue;
        }
        const facRgb = this.resolveColorRGB(cl.color, GLOW_RGB.ice);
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

    for (let i = 0; i < frame.units.length && this.lightSamples.length < MAX_LIGHTS - 4; i++) {
      const u = frame.units[i];
      if (u.x < bounds.minX || u.x > bounds.maxX || u.y < bounds.minY || u.y > bounds.maxY) continue;
      if (u.isFiring || u.flagshipMuzzleFlash) {
        const isEnemy = u.faction === 'enemy';
        const fallbackRgb = isEnemy ? GLOW_RGB.rose : GLOW_RGB.cyan;
        const rgb = this.resolveColorRGB(u.factionColor, fallbackRgb);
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
        const rgb = this.resolveColorRGB(u.harvester.beamColor, GLOW_RGB[resolveGlowColor(u.harvester.beamColor)]);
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

    const projs = frame.projectiles;
    const remaining = MAX_LIGHTS - this.lightSamples.length;
    if (remaining > 0 && projs.length > 0) {
      const step = Math.max(1, Math.floor(projs.length / remaining));
      for (let i = 0; i < projs.length && this.lightSamples.length < MAX_LIGHTS; i += step) {
        const p = projs[i];
        if (p.x < bounds.minX || p.x > bounds.maxX || p.y < bounds.minY || p.y > bounds.maxY) continue;
        const rgb = this.resolveColorRGB(p.color, GLOW_RGB[resolveGlowColor(p.color)]);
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

    const count = Math.min(cap, this.lightSamples.length);
    for (let i = 0; i < count; i++) {
      const l = this.lightSamples[i];
      const p4 = i * 4;
      const c3 = i * 3;
      this.lightPosRadBuf[p4] = l.x;
      this.lightPosRadBuf[p4 + 1] = l.y;
      this.lightPosRadBuf[p4 + 2] = l.radius;
      this.lightPosRadBuf[p4 + 3] = 42.0;
      this.lightColorBuf[c3] = l.r;
      this.lightColorBuf[c3 + 1] = l.g;
      this.lightColorBuf[c3 + 2] = l.b;
    }
    return count;
  }

  private collectDistortionWells(
    frame: ViewportFrameState,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    bounds: WorldBounds
  ): number {
    let count = 0;

    // 1. Singularity Rifts: continuous gravitational lensing around event horizons
    for (let i = 0; i < this.envObjects.length && count < MAX_DISTORTIONS; i++) {
      const obj = this.envObjects[i];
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

      this.distortParamsBuf[o] = 0.042; // lensing strength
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

    // 1d. Active Cryo Flak Clouds: subtle frost lensing shimmer
    if (frame.cryoClouds && frame.cryoClouds.length > 0) {
      for (let i = 0; i < frame.cryoClouds.length && count < MAX_DISTORTIONS; i++) {
        const cl = frame.cryoClouds[i];
        const r = Math.max(55, cl.radius * 1.05);
        if (
          cl.x + r < bounds.minX ||
          cl.x - r > bounds.maxX ||
          cl.y + r < bounds.minY ||
          cl.y - r > bounds.maxY
        ) {
          continue;
        }
        const sx = (cl.x - camX) * scale + w * 0.5;
        const sy = (cl.y - camY) * scale + h * 0.5;
        const radNormH = (r * scale) / Math.max(1, h);

        const o = count * 4;
        this.distortPosRadBuf[o] = sx / Math.max(1, w);
        this.distortPosRadBuf[o + 1] = 1.0 - sy / Math.max(1, h);
        this.distortPosRadBuf[o + 2] = radNormH;
        this.distortPosRadBuf[o + 3] = 0;

        this.distortParamsBuf[o] = 0.014 * (0.4 + 0.6 * cl.ratio);
        this.distortParamsBuf[o + 1] = 0;
        this.distortParamsBuf[o + 2] = 0;
        this.distortParamsBuf[o + 3] = 0;
        count++;
      }
    }

    // 2. Expanding ship-destruction shockwave blast ripples
    if (count < MAX_DISTORTIONS) {
      this.distortionSamples.length = 0;
      this.vfxEngine.collectDistortions(bounds, this.distortionSamples, MAX_DISTORTIONS - count);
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

  private bindLitPassUniforms(
    gl: WebGL2RenderingContext,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    lightCount: number
  ): void {
    gl.useProgram(this.litProg);
    gl.uniform2f(this.litLoc.viewSize, w, h);
    gl.uniform3f(this.litLoc.cam, camX, camY, scale);
    gl.uniform1i(this.litLoc.diffuse, 0);
    gl.uniform1i(this.litLoc.normal, 1);
    gl.uniform1i(this.litLoc.lightCount, lightCount);
    if (lightCount > 0) {
      gl.uniform4fv(this.litLoc.lightPosRad, this.lightPosRadBuf);
      gl.uniform3fv(this.litLoc.lightColor, this.lightColorBuf);
    }
  }

  private drawSoftEnvPassGL(
    gl: WebGL2RenderingContext,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    bounds: WorldBounds
  ): void {
    const objs = this.envObjects;
    if (objs.length === 0) return;

    let bound = false;
    for (let i = 0; i < objs.length; i++) {
      const obj = objs[i];
      const entry = this.envGpuCache.get(obj.id);
      if (!entry || !entry.baked.soft) continue;

      const r = entry.baked.halfWorldSize;
      if (
        obj.pos.x + r < bounds.minX ||
        obj.pos.x - r > bounds.maxX ||
        obj.pos.y + r < bounds.minY ||
        obj.pos.y - r > bounds.maxY
      ) {
        continue;
      }

      if (!bound) {
        gl.useProgram(this.unlitProg);
        gl.uniform2f(this.unlitLoc.viewSize, w, h);
        gl.uniform3f(this.unlitLoc.cam, camX, camY, scale);
        gl.uniform1i(this.unlitLoc.diffuse, 0);
        gl.uniform1f(this.unlitLoc.alpha, 1.0);
        gl.activeTexture(gl.TEXTURE0);
        bound = true;
      }

      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      gl.uniform2f(this.unlitLoc.spritePos, obj.pos.x, obj.pos.y);
      gl.uniform2f(this.unlitLoc.spriteSize, r * 2, r * 2);
      gl.uniform2f(this.unlitLoc.rot, Math.cos(obj.angle), Math.sin(obj.angle));
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }

  private drawSolidEnvPassGL(gl: WebGL2RenderingContext, bounds: WorldBounds): void {
    const objs = this.envObjects;
    if (objs.length === 0) return;

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.neutralNormalTex);
    gl.activeTexture(gl.TEXTURE0);

    gl.uniform1f(this.litLoc.alpha, 1.0);
    gl.uniform1f(this.litLoc.unlitMix, 0.55);
    gl.uniform3f(this.litLoc.rimColor, 0.35, 0.65, 0.95);
    gl.uniform1f(this.litLoc.rimStrength, 0.16);
    gl.uniform1f(this.litLoc.specStrength, 0.18);

    for (let i = 0; i < objs.length; i++) {
      const obj = objs[i];
      const entry = this.envGpuCache.get(obj.id);
      if (!entry || entry.baked.soft) continue;

      const r = entry.baked.halfWorldSize;
      if (
        obj.pos.x + r < bounds.minX ||
        obj.pos.x - r > bounds.maxX ||
        obj.pos.y + r < bounds.minY ||
        obj.pos.y - r > bounds.maxY
      ) {
        continue;
      }

      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      gl.uniform2f(this.litLoc.spritePos, obj.pos.x, obj.pos.y);
      gl.uniform2f(this.litLoc.spriteSize, r * 2, r * 2);
      gl.uniform2f(this.litLoc.rot, Math.cos(obj.angle), Math.sin(obj.angle));
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }

  private drawUnitPlumesGL(
    gl: WebGL2RenderingContext,
    units: readonly RenderUnit[],
    now: number,
    bounds: WorldBounds
  ): void {
    gl.activeTexture(gl.TEXTURE0);
    let lastTex: WebGLTexture | null = null;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.baseVisualPreset) {
        continue;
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

      const flicker = 0.88 + 0.18 * Math.sin(now * 0.045 + i * 2.3);
      const plumeColor: GlowColor = u.plumeColor ?? (u.faction === 'enemy' ? 'rose' : 'cyan');
      const tex = this.getPlumeTexture(gl, plumeColor);
      if (!tex) continue;

      if (tex !== lastTex) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        lastTex = tex;
      }

      const plumeLen = u.size * (0.44 + 0.62 * thrustIntensity) * flicker;
      const plumeThick = u.size * (0.25 + 0.14 * thrustIntensity);
      const aftCenter = u.size * 0.34 + plumeLen * 0.5;
      const isTwin = u.size >= 64 || u.thrustFlames;
      const alpha = Math.min(0.95, (u.alpha ?? 1) * (0.58 + 0.42 * thrustIntensity));

      gl.uniform2f(this.addLoc.spriteSize, plumeLen, plumeThick);
      gl.uniform2f(this.addLoc.rot, cos, sin);
      gl.uniform4f(this.addLoc.tint, 1.15, 1.15, 1.15, alpha);

      if (isTwin) {
        const side = u.size * 0.135;
        gl.uniform2f(
          this.addLoc.spritePos,
          u.x - cos * aftCenter - sin * side,
          u.y - sin * aftCenter + cos * side
        );
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.uniform2f(
          this.addLoc.spritePos,
          u.x - cos * aftCenter + sin * side,
          u.y - sin * aftCenter - cos * side
        );
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      } else {
        gl.uniform2f(this.addLoc.spritePos, u.x - cos * aftCenter, u.y - sin * aftCenter);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }
  }

  private drawUnitsGL(
    gl: WebGL2RenderingContext,
    units: readonly RenderUnit[],
    bounds: WorldBounds
  ): void {
    gl.uniform1f(this.litLoc.unlitMix, 0.0);
    gl.uniform1f(this.litLoc.specStrength, 0.92);
    gl.uniform1f(this.litLoc.rimStrength, 0.48);

    // Filter visible units into scratch list & sort by unitType to minimize WebGL2 texture binds
    const visible = this.sortedUnitsScratch;
    visible.length = 0;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.baseVisualPreset) {
        continue;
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
      visible.push(u);
    }
    if (visible.length === 0) return;
    if (visible.length > 2) {
      visible.sort((a, b) => (a.unitType < b.unitType ? -1 : a.unitType > b.unitType ? 1 : 0));
    }

    let lastDiff: WebGLTexture | null = null;
    let lastNorm: WebGLTexture | null = null;

    for (let i = 0; i < visible.length; i++) {
      const u = visible[i];

      const diffTex = this.getUnitDiffuseTexture(gl, u.unitType);
      if (!diffTex) continue;
      const normTex = this.getUnitNormalTexture(gl, u.unitType);

      if (diffTex !== lastDiff) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, diffTex);
        lastDiff = diffTex;
      }
      if (normTex !== lastNorm) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, normTex);
        lastNorm = normTex;
      }

      const rot = u.angle + getUnitRotationOffset(u.unitType);
      if (u.factionColor) {
        const rim = this.resolveColorRGB(
          u.factionColor,
          u.faction === 'enemy' ? GLOW_RGB.rose : GLOW_RGB.cyan
        );
        gl.uniform3f(this.litLoc.rimColor, rim[0], rim[1], rim[2]);
      } else if (u.faction === 'enemy') {
        gl.uniform3f(this.litLoc.rimColor, 1.0, 0.36, 0.52);
      } else {
        gl.uniform3f(this.litLoc.rimColor, 0.32, 0.85, 1.0);
      }

      gl.uniform1f(this.litLoc.alpha, u.alpha ?? 1.0);
      gl.uniform2f(this.litLoc.spritePos, u.x, u.y);
      gl.uniform2f(this.litLoc.spriteSize, u.size, u.size);
      gl.uniform2f(this.litLoc.rot, Math.cos(rot), Math.sin(rot));
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }

  private drawGhostGL(gl: WebGL2RenderingContext, ghost: RenderGhostSprite): void {
    const diffTex = this.getUnitDiffuseTexture(gl, ghost.unitType);
    if (!diffTex) return;
    const normTex = this.getUnitNormalTexture(gl, ghost.unitType);
    const rot = getUnitRotationOffset(ghost.unitType);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, diffTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, normTex);
    gl.uniform1f(this.litLoc.unlitMix, 0.35);
    gl.uniform1f(this.litLoc.alpha, ghost.alpha ?? 0.55);
    gl.uniform3f(this.litLoc.rimColor, 0.4, 0.9, 1.0);
    gl.uniform2f(this.litLoc.spritePos, ghost.x, ghost.y);
    gl.uniform2f(this.litLoc.spriteSize, ghost.size, ghost.size);
    gl.uniform2f(this.litLoc.rot, Math.cos(rot), Math.sin(rot));
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  // --- SINGLE-BATCH INSTANCED VFX QUEUEING (ZERO PER-OBJECT DRAW CALLS) ---

  private queueCryoCloudInstances(
    clouds: readonly RenderCryoCloud[],
    now: number,
    bounds: WorldBounds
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

      const primary = this.resolveColorRGB(cl.color, GLOW_RGB.ice);
      const accent = this.resolveColorRGB(cl.accentColor, ACCENT_CRYO_RGB);
      const diam = rad * 2.16;
      const alpha = Math.max(0.18, Math.min(0.95, 0.25 + 0.72 * cl.ratio));
      const phase = ((cl.id * 0.173) % 1 + 1) % 1;

      this.pushVfxInstance(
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

  private queueBeamInstances(beams: readonly RenderBeam[], bounds: WorldBounds): void {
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
      const rgb = this.resolveColorRGB(bm.color, GLOW_RGB[resolveGlowColor(bm.color)]);
      const accent = this.resolveColorRGB(bm.accentColor, rgb);
      const thickness = Math.max(16, bm.width * 2.9);
      const quadLen = len + thickness * 0.5;
      const cx = (bm.ox + bm.ex) * 0.5;
      const cy = (bm.oy + bm.ey) * 0.5;
      const phase = (bm.piercing ? 60 : 0) + hashPhaseSeed(bm.id, i) * 10;

      // Mode 8: Scrolling dual-helix harmonic plasma beam
      this.pushVfxInstance(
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
        0.98,
        accent[0],
        accent[1],
        accent[2],
        phase
      );

      // Origin & impact energy flare orbs
      const flare = Math.max(36, bm.width * 3.2);
      this.pushVfxInstance(bm.ox, bm.oy, flare, flare, 1, 0, 1, 2, rgb[0], rgb[1], rgb[2], 0.92, accent[0], accent[1], accent[2], phase);
      this.pushVfxInstance(bm.ex, bm.ey, flare * 1.2, flare * 1.2, 1, 0, 1, 2, rgb[0], rgb[1], rgb[2], 0.95, accent[0], accent[1], accent[2], phase);
    }
  }

  private queueVortexMineInstances(
    mines: readonly RenderVortexMine[],
    now: number,
    bounds: WorldBounds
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

      const rgb = this.resolveColorRGB(vm.color, GLOW_RGB.violet);
      const accent = this.resolveColorRGB(vm.accentColor, ACCENT_VORTEX_RGB);
      const phase = (i * 0.27) % 1;

      if (vm.triggered) {
        const pulse = 0.94 + 0.06 * Math.sin(now * 0.012 + i);
        const r = rad * pulse;
        // Mode 10: Swirling inward-pulling graviton accretion singularity
        this.pushVfxInstance(vm.x, vm.y, r * 2.22, r * 2.22, 1, 0, 1, 10, rgb[0], rgb[1], rgb[2], 0.92, accent[0], accent[1], accent[2], phase);
      } else {
        const pulse = 0.8 + 0.2 * Math.sin(now * 0.008 + i * 1.7);
        this.pushVfxInstance(vm.x, vm.y, 40 * pulse, 40 * pulse, 1, 0, 1, 2, rgb[0], rgb[1], rgb[2], 0.78, accent[0], accent[1], accent[2], phase);
      }
    }
  }

  private queueWormholeInstances(
    wormholes: readonly RenderWormhole[],
    now: number,
    bounds: WorldBounds
  ): void {
    for (let i = 0; i < wormholes.length; i++) {
      const wh = wormholes[i];
      const portalR = Math.max(18, wh.radius * 0.48);
      const rgb = this.resolveColorRGB(wh.color, wh.isTow ? GLOW_RGB.amber : GLOW_RGB.cyan);
      const accent = this.resolveColorRGB(wh.accentColor, wh.isTow ? ACCENT_TOW_RGB : ACCENT_CRYO_RGB);
      const pulse = 0.94 + 0.06 * Math.sin(now * 0.01 + i);
      const phase = (i * 0.41) % 1;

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
        this.pushVfxInstance(px, py, diam, diam, 1, 0, 1, 10, rgb[0], rgb[1], rgb[2], 0.96, accent[0], accent[1], accent[2], phase);
      }
    }
  }

  private queueMuzzleGlowInstances(units: readonly RenderUnit[], bounds: WorldBounds): void {
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.isFiring && !u.muzzleFlashDot && !u.flagshipMuzzleFlash) continue;
      if (u.x < bounds.minX || u.x > bounds.maxX || u.y < bounds.minY || u.y > bounds.maxY) continue;

      const cos = Math.cos(u.angle);
      const sin = Math.sin(u.angle);

      if (u.flagshipMuzzleFlash) {
        const rgb = this.resolveColorRGB(u.factionColor, GLOW_RGB.amber);
        for (const side of [-11, 11]) {
          this.pushVfxInstance(
            u.x + cos * 42 - sin * side,
            u.y + sin * 42 + cos * side,
            34,
            34,
            1,
            0,
            1,
            2,
            rgb[0],
            rgb[1],
            rgb[2],
            0.95,
            GLOW_RGB.amber[0],
            GLOW_RGB.amber[1],
            GLOW_RGB.amber[2]
          );
        }
      } else {
        const fallbackRgb = u.faction === 'enemy' ? GLOW_RGB.rose : GLOW_RGB.cyan;
        const rgb = this.resolveColorRGB(u.factionColor, fallbackRgb);
        const gSize = Math.max(18, u.size * 0.42);
        const nose = u.size * 0.46;
        this.pushVfxInstance(
          u.x + cos * nose,
          u.y + sin * nose,
          gSize,
          gSize,
          1,
          0,
          1,
          2,
          rgb[0],
          rgb[1],
          rgb[2],
          0.92
        );
      }
    }
  }

  private queueProjectileInstances(projectiles: readonly RenderProjectile[], bounds: WorldBounds): void {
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

      const rgb = this.resolveColorRGB(p.color, GLOW_RGB[resolveGlowColor(p.color)]);
      const vx = p.vx ?? 0;
      const vy = p.vy ?? 0;
      const spd = Math.hypot(vx, vy);
      const baseR = p.radius ?? 3;
      const phase = hashPhaseSeed(p.id, i);

      let mode: VfxInstanceMode = 0;
      let thickness = Math.max(12, baseR * 4.2);
      let length = thickness;
      let shiftBack = 0.36;
      let accent = rgb;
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
        accent = this.resolveColorRGB(p.accentColor, ACCENT_RAILGUN_RGB);
      } else if (p.kind === 'torpedo') {
        mode = 4;
        thickness = Math.max(24, baseR * 6.2);
        length = Math.max(42, spd * 1.85 + 26);
        shiftBack = 0.24;
        accent = this.resolveColorRGB(p.accentColor, ACCENT_TORPEDO_RGB);
      } else if (p.kind === 'ion') {
        mode = 5;
        thickness = Math.max(24, baseR * 6.4);
        length = thickness;
        shiftBack = 0;
        accent = this.resolveColorRGB(p.accentColor, ACCENT_ION_RGB);
      } else if (p.kind === 'cryo') {
        mode = 6;
        thickness = Math.max(26, baseR * 6.6);
        length = thickness;
        shiftBack = 0;
        accent = this.resolveColorRGB(p.accentColor, ACCENT_CRYO_RGB);
      } else if (p.kind === 'sabotage') {
        mode = 7;
        thickness = Math.max(18, baseR * 5.0);
        length = Math.max(28, spd * 1.5 + 16);
        shiftBack = 0.28;
        accent = this.resolveColorRGB(p.accentColor, ACCENT_SABOTAGE_RGB);
      } else if (p.kind === 'artillery') {
        mode = 0;
        thickness = Math.max(18, baseR * 5.2);
        length = Math.max(30, spd * 1.55 + 16);
        shiftBack = 0.32;
        accent = this.resolveColorRGB(p.accentColor, ACCENT_ARTILLERY_RGB);
      } else if (p.kind === 'rotary') {
        mode = 0;
        thickness = Math.max(10, baseR * 3.4);
        length = Math.max(18, spd * 1.15 + 10);
        shiftBack = 0.34;
        accent = this.resolveColorRGB(p.accentColor, ACCENT_ARTILLERY_RGB);
      } else {
        mode = 0;
        thickness = Math.max(12, baseR * 4.2);
        length = spd > 0.1 ? Math.max(thickness, spd * 1.55 + thickness * 0.7) : thickness;
        accent = this.resolveColorRGB(p.accentColor, rgb);
      }

      const cx = shiftBack > 0 ? p.x - cos * (length - thickness) * shiftBack : p.x;
      const cy = shiftBack > 0 ? p.y - sin * (length - thickness) * shiftBack : p.y;

      this.pushVfxInstance(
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
        0.96,
        accent[0],
        accent[1],
        accent[2],
        phase
      );
    }
  }

  private queueVfxPoolInstances(bounds: WorldBounds): void {
    this.vfxEngine.forEachRing(bounds, (x, y, radius, width, ratio, color) => {
      const rgb = GLOW_RGB[color];
      const normWidth = Math.max(0.03, Math.min(0.24, width / Math.max(8, radius)));
      this.pushVfxInstance(
        x,
        y,
        radius * 2.35,
        radius * 2.35,
        1,
        0,
        normWidth,
        1,
        rgb[0],
        rgb[1],
        rgb[2],
        ratio * ratio * 0.92
      );
    });

    this.vfxEngine.forEachParticle(bounds, (x, y, vx, vy, drawSize, alpha, color, isStreak) => {
      const rgb = GLOW_RGB[color];
      if (isStreak) {
        const spd = Math.hypot(vx, vy);
        if (spd > 8) {
          const cos = vx / spd;
          const sin = vy / spd;
          const thick = Math.max(4.0, drawSize * 0.42);
          const len = Math.max(thick, spd * 0.055 + thick);
          this.pushVfxInstance(
            x - cos * len * 0.3,
            y - sin * len * 0.3,
            len,
            thick,
            cos,
            sin,
            len / thick,
            0,
            rgb[0],
            rgb[1],
            rgb[2],
            alpha * 0.9
          );
          return;
        }
      }
      this.pushVfxInstance(
        x,
        y,
        drawSize,
        drawSize,
        1,
        0,
        1,
        2,
        rgb[0],
        rgb[1],
        rgb[2],
        alpha * 0.88
      );
    });
  }

  // --- CRISP 2D TACTICAL OVERLAY (RINGS, LABELS, BARS, SHIELD ARCS, DYNAMIC ENV LINES) ---

  private renderTacticalOverlay2D(
    frame: ViewportFrameState,
    scale: number,
    offsetX: number,
    offsetY: number,
    bounds: WorldBounds
  ): void {
    const ctx = this.overlayCtx;
    if (!ctx) return;

    const w = this.viewWidth;
    const h = this.viewHeight;
    const dpr = this.overlayDpr;
    const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, scale));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    if (frame.clipToWorldBounds && frame.worldWidth > 0 && frame.worldHeight > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, frame.worldWidth, frame.worldHeight);
      ctx.clip();
    }

    for (let i = 0; i < this.envObjects.length; i++) {
      const obj = this.envObjects[i];
      if (obj.parentObjectId > 0 && obj.orbitRadius > 0) {
        const parent = this.envParentById.get(obj.parentObjectId);
        if (parent) {
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.24)';
          ctx.lineWidth = 1.8 * zoomStrokeMult;
          ctx.setLineDash([10, 8]);
          ctx.beginPath();
          ctx.arc(parent.pos.x, parent.pos.y, obj.orbitRadius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (obj.objectType === ENV_OBJECT_TYPE.SingularityRift) {
        for (let j = 0; j < obj.components.length; j++) {
          const c = obj.components[j];
          if (c.kind !== ENV_COMPONENT_KIND.RiftField) continue;
          for (let rIdx = 0; rIdx < 2; rIdx++) {
            const frac = (frame.now * 0.0005 + rIdx * 0.5) % 1;
            const ringR = c.innerRadius + (c.radius - c.innerRadius) * frac;
            ctx.strokeStyle = hexToRgba(c.colorHex, 0.45 * (1 - frac), '#7dd3fc');
            ctx.lineWidth = 2 * zoomStrokeMult;
            ctx.beginPath();
            ctx.arc(c.pos.x, c.pos.y, ringR, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      if (obj.objectType === ENV_OBJECT_TYPE.Comet) {
        const spd = Math.hypot(obj.vel.x, obj.vel.y);
        if (spd > 0.2) {
          const nx = obj.vel.x / spd;
          const ny = obj.vel.y / spd;
          const maxSpan = Math.hypot(frame.worldWidth, frame.worldHeight);
          ctx.save();
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
          ctx.lineWidth = 3 * zoomStrokeMult;
          ctx.setLineDash([18, 14]);
          ctx.beginPath();
          ctx.moveTo(obj.pos.x, obj.pos.y);
          ctx.lineTo(obj.pos.x + nx * maxSpan, obj.pos.y + ny * maxSpan);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    if (frame.cryoClouds && frame.cryoClouds.length > 0) {
      this.drawCryoClouds2D(ctx, frame.cryoClouds, frame.now, bounds);
    }

    if (frame.resourceNodes && frame.resourceNodes.length > 0) {
      this.drawResourceNodes2D(ctx, frame.resourceNodes, bounds, zoomStrokeMult);
    }

    if (frame.wrecks && frame.wrecks.length > 0) {
      this.drawWrecks2D(ctx, frame.wrecks, frame.now, bounds, zoomStrokeMult);
    }

    if (frame.vortexMines && frame.vortexMines.length > 0) {
      this.drawVortexMines2D(ctx, frame.vortexMines, bounds, zoomStrokeMult);
    }

    if (frame.wormholes && frame.wormholes.length > 0) {
      this.drawWormholes2D(ctx, frame.wormholes, frame.now, bounds, zoomStrokeMult);
    }

    // Directional segmented shield impact flash arcs
    ctx.save();
    ctx.lineCap = 'round';
    this.vfxEngine.forEachShieldArc(bounds, (x, y, radius, startA, endA, ratio) => {
      ctx.strokeStyle = `rgba(56, 189, 248, ${(ratio * 0.92).toFixed(3)})`;
      ctx.lineWidth = (4.2 * ratio + 1.2) * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(x, y, radius, startA, endA);
      ctx.stroke();

      ctx.strokeStyle = `rgba(224, 242, 254, ${(ratio * 0.95).toFixed(3)})`;
      ctx.lineWidth = (1.6 * ratio + 0.6) * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(x, y, radius, startA + 0.08, endA - 0.08);
      ctx.stroke();
    });
    ctx.restore();

    for (let i = 0; i < frame.units.length; i++) {
      const u = frame.units[i];
      const pad = Math.max(u.size, 120);
      if (
        !u.ranges &&
        (u.x + pad < bounds.minX ||
          u.x - pad > bounds.maxX ||
          u.y + pad < bounds.minY ||
          u.y - pad > bounds.maxY)
      ) {
        continue;
      }

      if (u.ranges && u.ranges.length > 0) {
        ctx.lineWidth = Math.max(0.75, 1 * zoomStrokeMult);
        for (let r = 0; r < u.ranges.length; r++) {
          const rc = u.ranges[r];
          ctx.save();
          ctx.globalAlpha = rc.alpha;
          ctx.strokeStyle = rc.color;
          ctx.beginPath();
          ctx.arc(u.x, u.y, rc.radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (u.ring) {
        if (u.ring.fillColor && (u.ring.fillAlpha ?? 0) > 0) {
          ctx.globalAlpha = u.ring.fillAlpha!;
          ctx.fillStyle = u.ring.fillColor;
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.ring.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = u.ring.strokeAlpha ?? 0.85;
        ctx.strokeStyle = u.ring.strokeColor;
        ctx.lineWidth = (u.ring.lineWidth ?? 2) * zoomStrokeMult;
        if (u.ring.dashed) ctx.setLineDash([6 * zoomStrokeMult, 5 * zoomStrokeMult]);
        const q = u.ring.quadrants;
        if (!q || (q.front && q.starboard && q.rear && q.port)) {
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.ring.radius, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const q45 = Math.PI / 4;
          const q135 = (3 * Math.PI) / 4;
          const q225 = (5 * Math.PI) / 4;
          if (q.front) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle - q45, u.angle + q45);
            ctx.stroke();
          }
          if (q.starboard) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle + q45, u.angle + q135);
            ctx.stroke();
          }
          if (q.rear) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle + q135, u.angle + q225);
            ctx.stroke();
          }
          if (q.port) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle - q135, u.angle - q45);
            ctx.stroke();
          }
        }
        if (u.ring.dashed) ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      if (u.baseVisualPreset) {
        drawCommandBasePreset(
          ctx,
          u.baseVisualPreset,
          u.x,
          u.y,
          u.size * 0.48,
          u.fallbackColor,
          frame.now,
          u.shieldRatio ?? 1,
          u.angle
        );
        if (u.hullOutlineColor) {
          ctx.save();
          ctx.globalAlpha = (u.alpha ?? 1) * 0.92;
          ctx.strokeStyle = u.hullOutlineColor;
          ctx.lineWidth = 2.6 * zoomStrokeMult;
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.size * 0.48, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (u.hullOutlineColor) {
        const outline = getUnitHullOutlineSprite(u.unitType, u.hullOutlineColor);
        if (outline) {
          const half = u.size * 0.5;
          ctx.save();
          ctx.translate(u.x, u.y);
          ctx.rotate(u.angle + getUnitRotationOffset(u.unitType));
          ctx.globalAlpha = u.alpha ?? 1;
          ctx.drawImage(outline, -half, -half, u.size, u.size);
          ctx.restore();
        }
      }

      if (u.stealthRingRadius) {
        ctx.save();
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
        ctx.lineWidth = 1.8 * zoomStrokeMult;
        ctx.setLineDash([6 * zoomStrokeMult, 6 * zoomStrokeMult]);
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.stealthRingRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (u.hitbox) {
        const hitR = getUnitHitboxRadius(u.unitType);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.lineWidth = 1.25 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(u.x, u.y, hitR, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (u.shieldArcs) {
        const sh = u.shieldArcs;
        const drawArc = (startDeg: number, endDeg: number, val: number) => {
          if (val <= 0) return;
          ctx.strokeStyle = `rgba(0, 243, 255, ${Math.min(val, 1)})`;
          ctx.lineWidth = 2.5 * zoomStrokeMult;
          ctx.beginPath();
          ctx.arc(
            u.x,
            u.y,
            sh.radius,
            u.angle + (startDeg * Math.PI) / 180,
            u.angle + (endDeg * Math.PI) / 180
          );
          ctx.stroke();
        };
        drawArc(-40, 40, sh.front);
        drawArc(50, 130, sh.starboard);
        drawArc(140, 220, sh.rear);
        drawArc(230, 310, sh.port);
      }

      if (u.umbrellaArc) {
        const halfArc = ((u.umbrellaArc.arcDeg * Math.PI) / 180) * 0.5;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = u.umbrellaArc.color;
        ctx.globalAlpha = 0.88;
        ctx.lineWidth = 8 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.umbrellaArc.radius, u.angle - halfArc, u.angle + halfArc);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.globalAlpha = 1;
        ctx.lineWidth = 2.5 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.umbrellaArc.radius, u.angle - halfArc, u.angle + halfArc);
        ctx.stroke();
        ctx.restore();
      }

      if (u.harvester) {
        const ringR = u.harvester.ringRadius;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 3.5 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(u.x, u.y, ringR, 0, Math.PI * 2);
        ctx.stroke();

        if (u.harvester.cargoRatio > 0.01) {
          const startA = -Math.PI / 2;
          const endA = startA + Math.PI * 2 * u.harvester.cargoRatio;
          ctx.strokeStyle = u.harvester.cargoColor;
          ctx.lineWidth = 4 * zoomStrokeMult;
          ctx.beginPath();
          ctx.arc(u.x, u.y, ringR, startA, endA);
          ctx.stroke();
        }

        if (u.harvester.isHarvesting) {
          const halfR = u.size * 0.48;
          ctx.save();
          ctx.globalAlpha = 0.65 + 0.25 * Math.sin(frame.now * 0.02);
          ctx.strokeStyle = u.harvester.beamColor;
          ctx.lineWidth = 3 * zoomStrokeMult;
          ctx.beginPath();
          ctx.moveTo(u.x + Math.cos(u.angle) * halfR, u.y + Math.sin(u.angle) * halfR);
          ctx.lineTo(
            u.x + Math.cos(u.angle) * (halfR + u.harvester.beamLength),
            u.y + Math.sin(u.angle) * (halfR + u.harvester.beamLength)
          );
          ctx.stroke();
          ctx.restore();
        }
      }

      if (u.velocityVector) {
        const { vx, vy, scale: vScale, color } = u.velocityVector;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.75 * zoomStrokeMult;
        ctx.beginPath();
        ctx.moveTo(u.x, u.y);
        ctx.lineTo(u.x + vx * vScale, u.y + vy * vScale);
        ctx.stroke();
      }

      if (u.bars && u.bars.length > 0) {
        for (let b = 0; b < u.bars.length; b++) {
          const bar = u.bars[b];
          const bx = u.x - bar.width / 2;
          const by = u.y + bar.yOffset;
          ctx.fillStyle = bar.bgColor || 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(bx, by, bar.width, bar.height);
          if (bar.ratio > 0) {
            ctx.fillStyle = bar.fillColor;
            ctx.fillRect(bx, by, bar.width * Math.min(1, bar.ratio), bar.height);
          }
        }
      }

      if (u.labels && u.labels.length > 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let l = 0; l < u.labels.length; l++) {
          const lbl = u.labels[l];
          ctx.font = `${lbl.bold === false ? '500' : '700'} ${lbl.fontSize}px monospace`;
          ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
          ctx.fillText(lbl.text, u.x + 1, u.y + lbl.yOffset + 1);
          ctx.fillStyle = lbl.color;
          ctx.fillText(lbl.text, u.x, u.y + lbl.yOffset);
        }
        ctx.restore();
      }
    }

    if (frame.ghostSprite) {
      const g = frame.ghostSprite;
      ctx.save();
      ctx.strokeStyle = g.ringColor;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.5 * zoomStrokeMult;
      ctx.setLineDash([6 * zoomStrokeMult, 5 * zoomStrokeMult]);
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.size * 0.65, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (frame.radarBlips && frame.radarBlips.length > 0) {
      this.drawRadarBlips2D(ctx, frame.radarBlips, frame.now, bounds, zoomStrokeMult);
    }

    if (frame.cargoBoxes && frame.cargoBoxes.length > 0) {
      for (let i = 0; i < frame.cargoBoxes.length; i++) {
        const box = frame.cargoBoxes[i];
        const pad = box.size * 1.5;
        if (
          box.x + pad < bounds.minX ||
          box.x - pad > bounds.maxX ||
          box.y + pad < bounds.minY ||
          box.y - pad > bounds.maxY
        ) {
          continue;
        }
        drawCargoBox3D(ctx, box.x, box.y, box.size, box.color, frame.now, box.id);
      }
    }

    if (frame.floatingTexts && frame.floatingTexts.length > 0) {
      this.drawFloatingTexts2D(ctx, frame.floatingTexts);
    }

    if (frame.clipToWorldBounds && frame.worldWidth > 0 && frame.worldHeight > 0) {
      ctx.restore();
      if (
        frame.backdrop?.kind === 'grid' &&
        frame.backdrop.borderColor &&
        (frame.backdrop.borderWidth ?? 4) > 0
      ) {
        // Draw crisp unclipped boundary frame cleanly enclosing the clipped arena bounds.
        ctx.save();
        ctx.strokeStyle = frame.backdrop.borderColor;
        ctx.lineWidth = Math.max(1.5, 2.25 / Math.max(0.15, scale));
        ctx.strokeRect(0, 0, frame.worldWidth, frame.worldHeight);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawCryoClouds2D(
    ctx: CanvasRenderingContext2D,
    clouds: readonly RenderCryoCloud[],
    now: number,
    bounds: WorldBounds
  ): void {
    // Volumetric frost body & glowing containment rim are rendered on GPU (Mode 9);
    // keep only a crisp, subtle faction-tinted tactical boundary ring in 2D overlay.
    for (let i = 0; i < clouds.length; i++) {
      const cl = clouds[i];
      const rad = cl.radius * (0.96 + 0.04 * Math.sin(now * 0.006 + cl.id));
      if (
        cl.x + rad < bounds.minX ||
        cl.x - rad > bounds.maxX ||
        cl.y + rad < bounds.minY ||
        cl.y - rad > bounds.maxY
      ) {
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0.12, 0.34 * cl.ratio);
      ctx.strokeStyle = cl.color || '#7dd3fc';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([12, 10]);
      ctx.lineDashOffset = -(now * 0.015 + cl.id * 7);
      ctx.beginPath();
      ctx.arc(cl.x, cl.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawResourceNodes2D(
    ctx: CanvasRenderingContext2D,
    nodes: readonly RenderResourceNode[],
    bounds: WorldBounds,
    zoomStrokeMult: number
  ): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 13px monospace';

    for (let i = 0; i < nodes.length; i++) {
      const rn = nodes[i];
      if (
        rn.x + rn.radius + 32 < bounds.minX ||
        rn.x - rn.radius - 32 > bounds.maxX ||
        rn.y + rn.radius + 32 < bounds.minY ||
        rn.y - rn.radius - 32 > bounds.maxY
      ) {
        continue;
      }

      ctx.beginPath();
      ctx.arc(rn.x, rn.y, rn.radius, 0, Math.PI * 2);
      ctx.fillStyle = rn.depleted ? 'rgba(71, 85, 105, 0.14)' : `${rn.color}1e`;
      ctx.fill();
      ctx.strokeStyle = rn.depleted ? 'rgba(100, 116, 139, 0.55)' : rn.color;
      ctx.lineWidth = 2 * zoomStrokeMult;
      ctx.stroke();

      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillText(rn.label, rn.x + 1, rn.y + 1);
      ctx.fillStyle = rn.depleted ? '#64748b' : rn.color;
      ctx.fillText(rn.label, rn.x, rn.y);
    }

    ctx.restore();
  }

  private drawWrecks2D(
    ctx: CanvasRenderingContext2D,
    wrecks: readonly RenderWreckField[],
    now: number,
    bounds: WorldBounds,
    zoomStrokeMult: number
  ): void {
    const pulse = 0.78 + 0.22 * Math.sin(now * 0.007);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 10px monospace';

    for (let i = 0; i < wrecks.length; i++) {
      const wf = wrecks[i];
      if (
        wf.x + 32 < bounds.minX ||
        wf.x - 32 > bounds.maxX ||
        wf.y + 32 < bounds.minY ||
        wf.y - 32 > bounds.maxY
      ) {
        continue;
      }

      ctx.save();
      ctx.translate(wf.x, wf.y);
      ctx.fillStyle = wf.hasAmmo
        ? `rgba(250, 204, 21, ${(0.22 * pulse).toFixed(3)})`
        : 'rgba(100, 116, 139, 0.2)';
      ctx.strokeStyle = wf.hasAmmo ? '#facc15' : '#64748b';
      ctx.lineWidth = 1.8 * zoomStrokeMult;
      ctx.fillRect(-13, -13, 26, 26);
      ctx.strokeRect(-13, -13, 26, 26);

      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillText(wf.label, 1, 1);
      ctx.fillStyle = wf.hasAmmo ? '#fde047' : '#94a3b8';
      ctx.fillText(wf.label, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawVortexMines2D(
    ctx: CanvasRenderingContext2D,
    mines: readonly RenderVortexMine[],
    bounds: WorldBounds,
    zoomStrokeMult: number
  ): void {
    for (let i = 0; i < mines.length; i++) {
      const vm = mines[i];
      const rad = vm.triggered ? vm.radius : 18;
      if (
        vm.x + rad + 24 < bounds.minX ||
        vm.x - rad - 24 > bounds.maxX ||
        vm.y + rad + 24 < bounds.minY ||
        vm.y - rad - 24 > bounds.maxY
      ) {
        continue;
      }

      const color = vm.color || '#c084fc';
      ctx.save();
      if (vm.triggered) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 2 * zoomStrokeMult;
        ctx.setLineDash([10 * zoomStrokeMult, 8 * zoomStrokeMult]);
        ctx.beginPath();
        ctx.arc(vm.x, vm.y, vm.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(192, 132, 252, 0.35)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(vm.x, vm.y, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawWormholes2D(
    ctx: CanvasRenderingContext2D,
    wormholes: readonly RenderWormhole[],
    now: number,
    bounds: WorldBounds,
    zoomStrokeMult: number
  ): void {
    const spin = now * 0.0025;
    for (let i = 0; i < wormholes.length; i++) {
      const wh = wormholes[i];
      const pad = wh.radius + 40;
      const minX = Math.min(wh.ox, wh.ex) - pad;
      const maxX = Math.max(wh.ox, wh.ex) + pad;
      const minY = Math.min(wh.oy, wh.ey) - pad;
      const maxY = Math.max(wh.oy, wh.ey) + pad;
      if (maxX < bounds.minX || minX > bounds.maxX || maxY < bounds.minY || minY > bounds.maxY) {
        continue;
      }

      const portalR = Math.max(18, wh.radius * 0.48);
      ctx.save();
      ctx.strokeStyle = wh.isTow ? 'rgba(251, 191, 36, 0.5)' : 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 2.6 * zoomStrokeMult;
      ctx.setLineDash([14 * zoomStrokeMult, 10 * zoomStrokeMult]);
      ctx.beginPath();
      ctx.moveTo(wh.ox, wh.oy);
      ctx.lineTo(wh.ex, wh.ey);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const [px, py] of [
        [wh.ox, wh.oy],
        [wh.ex, wh.ey],
      ]) {
        ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
        ctx.strokeStyle = wh.color;
        ctx.lineWidth = 2.4 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(px, py, portalR * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.lineWidth = 1.5 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(px, py, portalR * 0.5, spin, spin + Math.PI * 1.25);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawRadarBlips2D(
    ctx: CanvasRenderingContext2D,
    blips: readonly RenderRadarBlip[],
    now: number,
    bounds: WorldBounds,
    zoomStrokeMult: number
  ): void {
    const pulseFrac = (now * 0.0012) % 1;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 12px monospace';

    for (let i = 0; i < blips.length; i++) {
      const b = blips[i];
      if (
        b.x + 48 < bounds.minX ||
        b.x - 48 > bounds.maxX ||
        b.y + 48 < bounds.minY ||
        b.y - 48 > bounds.maxY
      ) {
        continue;
      }
      const color = b.color || '#f59e0b';

      ctx.strokeStyle = color;
      ctx.globalAlpha = (1 - pulseFrac) * 0.45;
      ctx.lineWidth = 1.6 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 16 + pulseFrac * 24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 * zoomStrokeMult;
      ctx.fillRect(-14, -14, 28, 28);
      ctx.strokeRect(-14, -14, 28, 28);
      ctx.restore();

      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillText(b.label, b.x + 1, b.y + 1);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(b.label, b.x, b.y);
    }

    ctx.restore();
  }

  private drawFloatingTexts2D(
    ctx: CanvasRenderingContext2D,
    texts: readonly RenderFloatingText[]
  ): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      ctx.globalAlpha = Math.max(0, Math.min(1, t.alpha));
      ctx.font = `900 ${t.fontSize}px monospace`;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }
}
