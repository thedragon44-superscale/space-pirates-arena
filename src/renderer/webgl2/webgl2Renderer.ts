// src/renderer/webgl2/webgl2Renderer.ts
// Slim WebGL2 ViewportRenderer orchestrator:
//  - Pass 1/1b: Linear-space seamless nebula backdrop + 260-star GPU point-sprite field
//  - Pass 2: Unlit soft EnvObjects + Cook-Torrance GGX lit solid EnvObjects (32-light UBO)
//  - Pass 3: HDR additive thruster plumes
//  - Pass 4: 1-draw-call GPU-instanced PBR ships via TEXTURE_2D_ARRAY (ShipBatcher)
//  - Pass 5: 1-draw-call GPU-instanced VFX (VfxBatcher)
//  - Pass 5b: FP16 HDR Dual-Kawase Bloom + Distortion + AgX + FXAA 3.11 (PostProcessPipeline)
//  - Pass 6: Crisp 2D tactical overlay (webgl2TacticalOverlay)

import { resolveEffectiveDpr, useSettingsStore } from '../../config/settingsStore';
import {
  detectSoftwareRenderer,
  getGpuBoundFrameStats,
  recordRendererDiagnostics,
} from '../../services/diagnosticsCollector';
import {
  DEFAULT_RESOURCE_COLORS,
  RenderableEnvObject,
  isSoftEnvLayer,
} from '../../utils/envRenderer';
import {
  CachedEnvSprite,
  bakeEnvObjectOffscreen,
  serializeColorMap,
  serializeEnvObjectColorSig,
} from '../canvas2dRenderer';
import {
  NebulaBiomeKey,
  buildSeamlessNebulaTile,
  resolveNebulaBiome,
} from '../spaceBackdrop';
import {
  preloadUnitNormalMaps,
  preloadUnitOrmMaps,
  preloadUnitSprites,
} from '../spriteRegistry';
import {
  ViewportCameraState,
  WorldBounds,
  computeCameraTransform,
  computeVisibleWorldBounds,
} from '../viewportCamera';
import type {
  RenderUnit,
  ViewportFrameState,
  ViewportRenderer,
  ViewportRendererInitOptions,
} from '../viewportRenderer';
import { VfxEngine } from '../vfxEngine';
import { GlowColor, getPlumeSprite } from '../vfxSprites';
import {
  CelestialRenderer,
  generateEnvNormalTexture,
  isGpuCelestialObject,
} from './celestialShaders';
import { CommandBaseGpuRenderer } from './commandBaseGpu';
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
import { PostProcessPipeline } from './postProcess';
import { RibbonTrailBatcher } from './ribbonTrails';
import {
  DEFAULT_INTEGRATED_MAX_LIGHTS,
  MAX_LIGHTS,
  SceneLightingCollector,
} from './sceneLighting';
import {
  ADDITIVE_SPRITE_FS,
  BACKDROP_FS,
  BACKDROP_VS,
  DUST_FS,
  DUST_VS,
  LIT_SPRITE_FS,
  LIT_SPRITE_VS,
  STARFIELD_FS,
  STARFIELD_VS,
  UNLIT_SPRITE_FS,
} from './shaders';
import { GlbMeshCache } from './gltfLoader';
import { MeshPass3D } from './meshPass';
import { ShieldBatcher } from './shieldShaders';
import { DirectionalShadowPass } from './shadowPass';
import { ShipBatcher } from './shipBatcher';
import { VfxBatcher } from './vfxBatcher';
import { renderTacticalOverlay2D } from './webgl2TacticalOverlay';

const STAR_COUNT = 260;
const DUST_COUNT = 140;

const DUST_TINTS: readonly [number, number, number][] = [
  [0.58, 0.84, 0.96],
  [0.74, 0.82, 0.98],
  [0.68, 0.62, 0.94],
  [0.88, 0.82, 0.74],
];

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
  normalTexture: WebGLTexture | null;
}

interface BackdropLocations {
  nebulaTex: WebGLUniformLocation | null;
  viewSize: WebGLUniformLocation | null;
  camera: WebGLUniformLocation | null;
  bgColor: WebGLUniformLocation | null;
  gridParams: WebGLUniformLocation | null;
  gridColor: WebGLUniformLocation | null;
  borderColor: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
}

interface StarfieldLocations {
  viewSize: WebGLUniformLocation | null;
  camera: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
}

interface UnlitLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  spritePos: WebGLUniformLocation | null;
  spriteSize: WebGLUniformLocation | null;
  rot: WebGLUniformLocation | null;
  diffuse: WebGLUniformLocation | null;
  alpha: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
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
  linearMode: WebGLUniformLocation | null;
}

interface AddSpriteLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  spritePos: WebGLUniformLocation | null;
  spriteSize: WebGLUniformLocation | null;
  rot: WebGLUniformLocation | null;
  tex: WebGLUniformLocation | null;
  tint: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
}

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function detectIntegratedGpu(renderer: string | null, isSoftware: boolean): boolean {
  if (isSoftware) return true;
  if (!renderer) return true; // Conservative default when UNMASKED_RENDERER is masked
  return /intel|uhd|iris|hd graphics|radeon\(tm\) graphics|vega \d|apple/i.test(renderer);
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
  private isIntegratedGpu = true;
  private autoQualityTier: 0 | 1 | 2 | 3 = 0;
  private lastAutoCapCheckMs = 0;
  private healthySinceMs = 0;

  private aniso: AnisoInfo = { ext: null, maxAniso: 1 };
  private quadVAO: WebGLVertexArrayObject | null = null;
  private quadVBO: WebGLBuffer | null = null;
  private starVAO: WebGLVertexArrayObject | null = null;
  private starVBO: WebGLBuffer | null = null;
  private dustVAO: WebGLVertexArrayObject | null = null;
  private dustVBO: WebGLBuffer | null = null;

  private neutralNormalTex: WebGLTexture | null = null;
  private nebulaTexByBiome = new Map<NebulaBiomeKey, WebGLTexture>();
  private envBiomeHint: NebulaBiomeKey | undefined = undefined;

  private backdropProg: WebGLProgram | null = null;
  private starProg: WebGLProgram | null = null;
  private dustProg: WebGLProgram | null = null;
  private unlitProg: WebGLProgram | null = null;
  private litProg: WebGLProgram | null = null;
  private addProg: WebGLProgram | null = null;

  private backdropLoc!: BackdropLocations;
  private starLoc!: StarfieldLocations;
  private dustLoc!: StarfieldLocations;
  private unlitLoc!: UnlitLocations;
  private litLoc!: LitLocations;
  private addLoc!: AddSpriteLocations;

  // GPU texture cache for thruster plumes
  private plumeTex = new Map<GlowColor, WebGLTexture>();

  // EnvObject GPU cache (baked once on map load via shared Canvas2D baker, then mipmapped on GPU)
  private envObjects: readonly RenderableEnvObject[] = [];
  private lastEnvColorMap: Record<number, string> | null = null;
  private lastEnvColorSig = '';
  private lastEnvBakeDpr = 1;
  private envGpuCache = new Map<number, GpuEnvCacheEntry>();
  private envActiveIds = new Set<number>();
  private envParentById = new Map<number, RenderableEnvObject>();

  // Sub-pipelines (all zero-GC pre-allocated)
  private vfxEngine = new VfxEngine();
  private lighting = new SceneLightingCollector();
  private celestialRenderer = new CelestialRenderer();
  private ribbonTrails = new RibbonTrailBatcher();
  private commandBaseGpu = new CommandBaseGpuRenderer();
  private shipBatcher = new ShipBatcher();
  private meshCache = new GlbMeshCache();
  private shadowPass = new DirectionalShadowPass();
  private meshPass3D = new MeshPass3D();
  private shieldBatcher = new ShieldBatcher();
  private vfxBatcher = new VfxBatcher();
  private postProcess = new PostProcessPipeline();

  // Zero-alloc bound predicate to skip 2.5D instancing for hulls routed to native 3D pass
  private readonly isUnit3DRoutedBound = (u: RenderUnit): boolean =>
    this.meshCache.getMesh(u.unitType) !== null;

  private onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    console.warn('[WEBGL2] WebGL2 context lost.');
  };

  private onContextRestoredBound = () => {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return;

    // Clear all invalidated GPU resource caches and instantiate fresh sub-pipelines
    this.plumeTex.clear();
    this.nebulaTexByBiome.clear();
    this.envGpuCache.clear();
    this.lastEnvColorSig = '';
    this.neutralNormalTex = null;
    this.quadVAO = null;
    this.quadVBO = null;
    this.starVAO = null;
    this.starVBO = null;
    this.dustVAO = null;
    this.dustVBO = null;
    this.backdropProg = null;
    this.starProg = null;
    this.dustProg = null;
    this.unlitProg = null;
    this.litProg = null;
    this.addProg = null;

    this.lighting = new SceneLightingCollector();
    this.celestialRenderer = new CelestialRenderer();
    this.ribbonTrails = new RibbonTrailBatcher();
    this.commandBaseGpu = new CommandBaseGpuRenderer();
    this.shipBatcher = new ShipBatcher();
    this.meshCache = new GlbMeshCache();
    this.shadowPass = new DirectionalShadowPass();
    this.meshPass3D = new MeshPass3D();
    this.shieldBatcher = new ShieldBatcher();
    this.vfxBatcher = new VfxBatcher();
    this.postProcess = new PostProcessPipeline();

    this.initGpuResources(gl);
    if (this.viewWidth > 0 && this.viewHeight > 0) {
      this.resize(this.viewWidth, this.viewHeight, this.dpr);
    }
    if (this.envObjects.length > 0) {
      this.setEnvObjects(this.envObjects, this.lastEnvColorMap ?? undefined);
    }
    this.contextLost = false;
    console.info('[WEBGL2] WebGL2 context restored and GPU resources reinitialized.');
  };

  private initGpuResources(gl: WebGL2RenderingContext): void {
    this.aniso = queryAnisotropicExtension(gl);
    const quad = createUnitQuadVAO(gl);
    this.quadVAO = quad.vao;
    this.quadVBO = quad.vbo;
    this.neutralNormalTex = createNeutralNormalTexture(gl);
    const defaultNebTex = uploadRepeatingTexture(gl, buildSeamlessNebulaTile('deep_void'));
    if (defaultNebTex) this.nebulaTexByBiome.set('deep_void', defaultNebTex);

    this.initStarfieldBuffer(gl);
    this.initDustBuffer(gl);
    this.lighting.initUbo(gl);

    const shipLayerSize: 256 | 512 = this.isIntegratedGpu ? 256 : 512;
    this.celestialRenderer.init(gl, this.lighting);
    this.ribbonTrails.init(gl);
    this.commandBaseGpu.init(gl, this.aniso, this.lighting);
    this.shipBatcher.init(gl, this.quadVBO, this.aniso, this.lighting, shipLayerSize);
    this.meshCache.init(gl, this.aniso);
    this.shadowPass.init(gl);
    this.meshPass3D.init(gl, this.lighting);
    this.shieldBatcher.init(gl, this.quadVBO);
    this.vfxBatcher.init(gl, this.quadVBO);
    this.postProcess.init(gl);

    this.backdropProg = createProgram(gl, BACKDROP_VS, BACKDROP_FS);
    this.starProg = createProgram(gl, STARFIELD_VS, STARFIELD_FS);
    this.dustProg = createProgram(gl, DUST_VS, DUST_FS);
    this.unlitProg = createProgram(gl, LIT_SPRITE_VS, UNLIT_SPRITE_FS);
    this.litProg = createProgram(gl, LIT_SPRITE_VS, LIT_SPRITE_FS);
    this.addProg = createProgram(gl, LIT_SPRITE_VS, ADDITIVE_SPRITE_FS);

    if (this.backdropProg) {
      this.backdropLoc = {
        nebulaTex: gl.getUniformLocation(this.backdropProg, 'u_nebulaTex'),
        viewSize: gl.getUniformLocation(this.backdropProg, 'u_viewSize'),
        camera: gl.getUniformLocation(this.backdropProg, 'u_camera'),
        bgColor: gl.getUniformLocation(this.backdropProg, 'u_bgColor'),
        gridParams: gl.getUniformLocation(this.backdropProg, 'u_gridParams'),
        gridColor: gl.getUniformLocation(this.backdropProg, 'u_gridColor'),
        borderColor: gl.getUniformLocation(this.backdropProg, 'u_borderColor'),
        linearMode: gl.getUniformLocation(this.backdropProg, 'u_linearMode'),
      };
    }

    if (this.starProg) {
      this.starLoc = {
        viewSize: gl.getUniformLocation(this.starProg, 'u_viewSize'),
        camera: gl.getUniformLocation(this.starProg, 'u_camera'),
        linearMode: gl.getUniformLocation(this.starProg, 'u_linearMode'),
      };
    }

    if (this.dustProg) {
      this.dustLoc = {
        viewSize: gl.getUniformLocation(this.dustProg, 'u_viewSize'),
        camera: gl.getUniformLocation(this.dustProg, 'u_camera'),
        linearMode: gl.getUniformLocation(this.dustProg, 'u_linearMode'),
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
        linearMode: gl.getUniformLocation(this.unlitProg, 'u_linearMode'),
      };
    }

    if (this.litProg) {
      this.lighting.bindProgramLightsBlock(gl, this.litProg);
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
        linearMode: gl.getUniformLocation(this.litProg, 'u_linearMode'),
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
        linearMode: gl.getUniformLocation(this.addProg, 'u_linearMode'),
      };
    }
  }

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
    this.autoQualityTier = autoCapEnabled && this.isSoftwareRenderer ? 2 : 0;
    this.lastAutoCapCheckMs = 0;
    this.healthySinceMs = 0;
    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);

    // Preload assets early so ShipBatcher can stream decoded slices immediately
    preloadUnitSprites();
    preloadUnitNormalMaps();
    preloadUnitOrmMaps();

    this.initGpuResources(gl);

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

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);

    gl.bindVertexArray(null);
    this.starVAO = vao;
    this.starVBO = vbo;
  }

  private initDustBuffer(gl: WebGL2RenderingContext): void {
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) return;

    const data = new Float32Array(DUST_COUNT * 8);
    for (let i = 0; i < DUST_COUNT; i++) {
      const base = i * 8;
      const x = deterministicRand(i * 4.3 + 17);
      const y = deterministicRand(i * 6.9 + 29);
      const pRand = deterministicRand(i * 8.1 + 43);
      const rRand = deterministicRand(i * 9.7 + 59);
      const cRand = deterministicRand(i * 12.3 + 71);
      const phase = deterministicRand(i * 15.1 + 83) * Math.PI * 2;

      const parallax = 0.55 + pRand * 0.23; // 0.55..0.78 mid-depth layer
      const radius = 1.6 + rRand * 2.8;
      const tint = DUST_TINTS[Math.floor(cRand * DUST_TINTS.length) % DUST_TINTS.length];

      data[base] = x;
      data[base + 1] = y;
      data[base + 2] = parallax;
      data[base + 3] = radius;
      data[base + 4] = tint[0];
      data[base + 5] = tint[1];
      data[base + 6] = tint[2];
      data[base + 7] = phase;
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);

    gl.bindVertexArray(null);
    this.dustVAO = vao;
    this.dustVBO = vbo;
  }

  private getOrUploadNebulaTexture(
    gl: WebGL2RenderingContext,
    biome: NebulaBiomeKey
  ): WebGLTexture | null {
    const existing = this.nebulaTexByBiome.get(biome);
    if (existing) return existing;
    const tex = uploadRepeatingTexture(gl, buildSeamlessNebulaTile(biome));
    if (tex) this.nebulaTexByBiome.set(biome, tex);
    return tex;
  }

  private queryGpuIdentity(gl: WebGL2RenderingContext): void {
    try {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const rawRenderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
        const rawVendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
        this.webglRenderer =
          typeof rawRenderer === 'string' && rawRenderer.length > 0 ? rawRenderer : null;
        this.webglVendor =
          typeof rawVendor === 'string' && rawVendor.length > 0 ? rawVendor : null;
      } else {
        this.webglRenderer = null;
        this.webglVendor = null;
      }
    } catch {
      this.webglRenderer = null;
      this.webglVendor = null;
    }
    this.isSoftwareRenderer = detectSoftwareRenderer(this.webglRenderer);
    this.isIntegratedGpu = detectIntegratedGpu(this.webglRenderer, this.isSoftwareRenderer);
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
      this.envBiomeHint = undefined;
      if (gl && this.envGpuCache.size > 0) {
        for (const entry of this.envGpuCache.values()) {
          gl.deleteTexture(entry.texture);
          if (entry.normalTexture) gl.deleteTexture(entry.normalTexture);
        }
        this.envGpuCache.clear();
      }
      return;
    }

    if (colorMapChanged || !this.lastEnvColorSig) {
      this.lastEnvColorSig = serializeColorMap(colorByResourceEnum);
    }
    const colorSig = this.lastEnvColorSig;
    this.envBiomeHint = undefined;

    for (let i = 0; i < envObjects.length; i++) {
      const obj = envObjects[i];
      this.envParentById.set(obj.id, obj);

      // Derive optional per-map biome hint from prominent nebula/rift color if present
      if (!this.envBiomeHint && isSoftEnvLayer(obj.objectType)) {
        for (let cIdx = 0; cIdx < obj.components.length; cIdx++) {
          const hex = obj.components[cIdx].colorHex;
          if (!hex) continue;
          const [cr, cg, cb] = parseHexRGB(hex, [0, 0, 0]);
          if (cr > cb + 0.18 && cr > cg + 0.14) {
            this.envBiomeHint = 'crimson_rift';
            break;
          }
          if (cr > cb + 0.16 && cg > cb + 0.12) {
            this.envBiomeHint = 'nebula_gold';
            break;
          }
          if (cg > cr + 0.14 && cb > cr + 0.16) {
            this.envBiomeHint = 'cryo_expanse';
            break;
          }
        }
      }

      // Planets, Gas Giants, Moons, and Mineral Planetoids render via GPU CelestialRenderer
      if (isGpuCelestialObject(obj)) continue;

      this.envActiveIds.add(obj.id);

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
        if (existing) {
          gl.deleteTexture(existing.texture);
          if (existing.normalTexture) gl.deleteTexture(existing.normalTexture);
        }
        const baked = bakeEnvObjectOffscreen(obj, colorByResourceEnum, objColorSig, soft, bakeDpr);
        const tex = uploadMipmappedTexture(gl, baked.canvas, this.aniso);
        if (tex) {
          const normalTex = !soft ? generateEnvNormalTexture(gl, baked.canvas, this.aniso) : null;
          this.envGpuCache.set(obj.id, { baked, texture: tex, normalTexture: normalTex });
        }
      }
    }

    if (gl) {
      for (const [id, entry] of this.envGpuCache) {
        if (!this.envActiveIds.has(id)) {
          gl.deleteTexture(entry.texture);
          if (entry.normalTexture) gl.deleteTexture(entry.normalTexture);
          this.envGpuCache.delete(id);
        }
      }
    }
  }

  private evaluateAutoQualityHysteresis(
    now: number,
    w: number,
    h: number,
    autoCapEnabled: boolean
  ): void {
    if (!autoCapEnabled) {
      if (this.autoQualityTier > 0) {
        this.autoQualityTier = 0;
        this.healthySinceMs = 0;
        this.resize(w, h);
      }
      return;
    }

    if (now - this.lastAutoCapCheckMs < 2200) return;
    this.lastAutoCapCheckMs = now;

    const stats = getGpuBoundFrameStats();
    const thresholdMs = this.autoQualityTier === 0 ? 30 : 26;
    const gpuBound =
      this.isSoftwareRenderer ||
      (stats.frameCount >= 45 &&
        stats.renderCount >= 30 &&
        stats.frameAvgMs > thresholdMs &&
        stats.renderAvgMs < 10);

    if (gpuBound) {
      this.healthySinceMs = 0;
      if (this.autoQualityTier < 3) {
        let nextTier: 0 | 1 | 2 | 3 = (this.autoQualityTier + 1) as 1 | 2 | 3;
        if (nextTier === 1 && this.dpr <= 1) {
          nextTier = 2;
        }
        this.autoQualityTier = nextTier;
        this.resize(w, h);
      }
      return;
    }

    // Milestone 1.4: Recover smoothly back up 1 tier after 6+ seconds of sustained < 12ms frame times
    if (
      !this.isSoftwareRenderer &&
      this.autoQualityTier > 0 &&
      stats.frameCount >= 45 &&
      stats.frameAvgMs > 0 &&
      stats.frameAvgMs < 12
    ) {
      if (this.healthySinceMs === 0) {
        this.healthySinceMs = now;
      } else if (now - this.healthySinceMs >= 6000) {
        this.autoQualityTier = (this.autoQualityTier - 1) as 0 | 1 | 2;
        this.healthySinceMs = 0;
        this.resize(w, h);
      }
    } else {
      this.healthySinceMs = 0;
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
    this.evaluateAutoQualityHysteresis(frame.now, w, h, autoCapEnabled);

    const activeTier = autoCapEnabled ? this.autoQualityTier : 0;
    const dynamicLightingEnabled = settings.dynamicLighting ?? true;
    const baseMaxLights = this.isIntegratedGpu ? DEFAULT_INTEGRATED_MAX_LIGHTS : MAX_LIGHTS;
    const maxDynamicLights = activeTier >= 2 ? 6 : activeTier >= 1 ? Math.min(8, baseMaxLights) : baseMaxLights;
    const postProcessBypassed = activeTier >= 2;
    const bloomIntensity = postProcessBypassed
      ? 0
      : Math.max(0, Math.min(1.5, settings.bloomIntensity ?? 0.65));
    const spaceDistortionEnabled = !postProcessBypassed && (settings.spaceDistortion ?? true);
    const fxaaEnabled = !postProcessBypassed && (settings.fxaaEnabled ?? true);
    const shadowsEnabled =
      (settings.groundingShadows ?? true) && activeTier < 2 && !this.isSoftwareRenderer;
    const allyVfxOpacity = settings.allyVfxOpacity ?? 1.0;
    const enemyVfxOpacity = settings.enemyVfxOpacity ?? 1.0;

    const lightCount = dynamicLightingEnabled
      ? this.lighting.collectDynamicLights(frame, bounds, this.vfxEngine, maxDynamicLights)
      : 0;
    this.lighting.uploadUbo(gl, lightCount);

    const distortCount = spaceDistortionEnabled
      ? this.lighting.collectDistortionWells(
          frame,
          this.envObjects,
          this.vfxEngine,
          w,
          h,
          camX,
          camY,
          scale,
          bounds
        )
      : 0;

    const usePostProcess = !postProcessBypassed && this.postProcess.isReady();
    const linearMode = usePostProcess ? 1.0 : 0.0;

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
      const cr = usePostProcess ? Math.pow(bg[0], 2.2) : bg[0];
      const cg = usePostProcess ? Math.pow(bg[1], 2.2) : bg[1];
      const cb = usePostProcess ? Math.pow(bg[2], 2.2) : bg[2];
      gl.clearColor(cr, cg, cb, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(scissorRect.x, scissorRect.y, scissorRect.w, scissorRect.h);
    } else {
      gl.disable(gl.SCISSOR_TEST);
    }

    // --- PASS 1: Ultra-Fast Per-Biome Seamless 1024x1024 Nebula Backdrop ---
    gl.bindVertexArray(this.quadVAO);
    gl.disable(gl.BLEND);
    const biomeKey = resolveNebulaBiome(frame.backgroundColor || this.defaultBackground, this.envBiomeHint);
    const nebulaTex = this.getOrUploadNebulaTexture(gl, biomeKey);
    if (this.backdropProg && nebulaTex) {
      gl.useProgram(this.backdropProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, nebulaTex);
      gl.uniform1i(this.backdropLoc.nebulaTex, 0);
      gl.uniform2f(this.backdropLoc.viewSize, w, h);
      gl.uniform4f(this.backdropLoc.camera, camX, camY, scale, frame.now * 0.001);
      gl.uniform3f(this.backdropLoc.bgColor, bg[0], bg[1], bg[2]);
      gl.uniform1f(this.backdropLoc.linearMode, linearMode);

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
      gl.uniform1f(this.starLoc.linearMode, linearMode);
      gl.drawArrays(gl.POINTS, 0, STAR_COUNT);
    }

    // --- PASS 1c: 1-Draw-Call Mid-Depth Parallax Cosmic Dust Motes ---
    if (this.dustProg && this.dustVAO && frame.backdrop?.kind === 'grid') {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.bindVertexArray(this.dustVAO);
      gl.useProgram(this.dustProg);
      gl.uniform2f(this.dustLoc.viewSize, w, h);
      gl.uniform4f(this.dustLoc.camera, camX, camY, this.dpr, frame.now * 0.001);
      gl.uniform1f(this.dustLoc.linearMode, linearMode);
      gl.drawArrays(gl.POINTS, 0, DUST_COUNT);
    }

    // --- PASS 2: EnvObjects (Soft Unlit Nebulas/Rifts -> GPU Sphere Celestials -> Normal-Mapped Solid Asteroids) ---
    gl.bindVertexArray(this.quadVAO);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    if (this.unlitProg) {
      this.drawSoftEnvPassGL(gl, w, h, camX, camY, scale, bounds, linearMode);
    }

    this.celestialRenderer.render(
      gl,
      this.quadVAO,
      this.envObjects,
      this.lastEnvColorMap,
      frame.now,
      w,
      h,
      camX,
      camY,
      scale,
      bounds,
      linearMode
    );

    if (this.litProg) {
      this.bindLitPassUniforms(gl, w, h, camX, camY, scale, linearMode);
      this.drawSolidEnvPassGL(gl, bounds);
    }

    // --- PASS 3: GPU Tapered Thruster Ribbon Trails + Additive Engine Plumes (Behind Ships) ---
    this.ribbonTrails.render(
      gl,
      frame.units,
      frame.now,
      w,
      h,
      camX,
      camY,
      scale,
      bounds,
      linearMode
    );
    gl.bindVertexArray(this.quadVAO);

    if (this.addProg) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(this.addProg);
      gl.uniform2f(this.addLoc.viewSize, w, h);
      gl.uniform3f(this.addLoc.cam, camX, camY, scale);
      gl.uniform1i(this.addLoc.tex, 0);
      gl.uniform1f(this.addLoc.linearMode, linearMode);
      this.drawUnitPlumesGL(gl, frame.units, frame.now, bounds);
    }

    // --- PASS 4a: GPU-Lit Command Bases & 3D Cargo Crates (GGX + 32-light UBO + HDR Emissive) ---
    this.commandBaseGpu.render(
      gl,
      this.quadVAO,
      frame.units,
      frame.cargoBoxes,
      frame.now,
      w,
      h,
      camX,
      camY,
      scale,
      bounds,
      linearMode,
      shadowsEnabled
    );

    // --- PASS 4: 1-Draw-Call GPU-Instanced PBR Ships (TEXTURE_2D_ARRAY + 32-light UBO) ---
    // Opt-in hybrid 3D routing: hulls with a loaded .glb render in MeshPass3D; all others stay 2.5D.
    const use3DHybrid = !this.isSoftwareRenderer && this.meshCache.hasAnyReady();
    this.shipBatcher.render(
      gl,
      frame.units,
      frame.ghostSprite,
      frame.now,
      w,
      h,
      camX,
      camY,
      scale,
      bounds,
      linearMode,
      shadowsEnabled,
      use3DHybrid ? this.isUnit3DRoutedBound : undefined
    );

    // --- PASS 4a-3D: Native WebGL2 Instanced 3D Meshes (DEPTH_COMPONENT24 + 1024x1024 Sun Shadow) ---
    if (use3DHybrid) {
      const rendered3D = this.meshPass3D.renderOffscreen(
        gl,
        this.meshCache,
        this.shadowPass,
        frame.units,
        frame.now,
        w,
        h,
        pxW,
        pxH,
        camX,
        camY,
        scale,
        bounds,
        linearMode,
        shadowsEnabled
      );
      // Unconditionally restore active scene FBO & scissor state in case ensureTarget/renderOffscreen changed bindings
      if (usePostProcess) {
        this.postProcess.beginScene(gl);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, pxW, pxH);
      }
      if (scissorRect) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(scissorRect.x, scissorRect.y, scissorRect.w, scissorRect.h);
      }
      if (rendered3D) {
        this.meshPass3D.compositeToActiveTarget(gl, this.quadVAO);
      } else {
        gl.enable(gl.BLEND);
      }
    }

    // --- PASS 4b: 1-Draw-Call GPU-Instanced Hex-Fresnel Energy Shields (Before Bloom) ---
    this.shieldBatcher.render(
      gl,
      frame.units,
      frame.now,
      w,
      h,
      camX,
      camY,
      scale,
      bounds,
      linearMode
    );

    // --- PASS 5: Single GPU-Instanced Additive Pass for ALL VFX ---
    this.vfxBatcher.render(
      gl,
      frame,
      this.vfxEngine,
      w,
      h,
      camX,
      camY,
      scale,
      bounds,
      linearMode,
      allyVfxOpacity,
      enemyVfxOpacity
    );

    gl.bindVertexArray(null);

    // --- PASS 5b: FP16 HDR Bloom + Distortion + AgX Tone Mapping + FXAA 3.11 ---
    if (usePostProcess) {
      this.postProcess.endAndComposite(
        gl,
        this.quadVAO,
        bloomIntensity,
        this.lighting.distortPosRadBuf,
        this.lighting.distortParamsBuf,
        distortCount,
        fxaaEnabled,
        scissorRect,
        bg
      );
    } else if (scissorRect) {
      gl.disable(gl.SCISSOR_TEST);
    }

    // --- PASS 6: Crisp 2D Tactical Overlay ---
    if (this.overlayCtx) {
      renderTacticalOverlay2D(
        this.overlayCtx,
        w,
        h,
        this.overlayDpr,
        frame,
        this.envObjects,
        this.envParentById,
        this.vfxEngine,
        scale,
        offsetX + shake.x,
        offsetY + shake.y,
        bounds
      );
    }
  }

  public destroy(): void {
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
      this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    }

    const gl = this.gl;
    if (gl) {
      for (const tex of this.plumeTex.values()) gl.deleteTexture(tex);
      for (const entry of this.envGpuCache.values()) {
        gl.deleteTexture(entry.texture);
        if (entry.normalTexture) gl.deleteTexture(entry.normalTexture);
      }
      if (this.neutralNormalTex) gl.deleteTexture(this.neutralNormalTex);
      for (const tex of this.nebulaTexByBiome.values()) gl.deleteTexture(tex);
      if (this.quadVBO) gl.deleteBuffer(this.quadVBO);
      if (this.quadVAO) gl.deleteVertexArray(this.quadVAO);
      if (this.starVBO) gl.deleteBuffer(this.starVBO);
      if (this.starVAO) gl.deleteVertexArray(this.starVAO);
      if (this.dustVBO) gl.deleteBuffer(this.dustVBO);
      if (this.dustVAO) gl.deleteVertexArray(this.dustVAO);
      if (this.backdropProg) gl.deleteProgram(this.backdropProg);
      if (this.starProg) gl.deleteProgram(this.starProg);
      if (this.dustProg) gl.deleteProgram(this.dustProg);
      if (this.unlitProg) gl.deleteProgram(this.unlitProg);
      if (this.litProg) gl.deleteProgram(this.litProg);
      if (this.addProg) gl.deleteProgram(this.addProg);
      this.celestialRenderer.destroy(gl);
      this.ribbonTrails.destroy(gl);
      this.commandBaseGpu.destroy(gl);
      this.shipBatcher.destroy(gl);
      this.meshPass3D.destroy(gl);
      this.shadowPass.destroy(gl);
      this.meshCache.destroy(gl);
      this.shieldBatcher.destroy(gl);
      this.vfxBatcher.destroy(gl);
      this.lighting.destroy(gl);
      this.postProcess.destroy(gl);
    }

    this.plumeTex.clear();
    this.nebulaTexByBiome.clear();
    this.envBiomeHint = undefined;
    this.envGpuCache.clear();
    this.envObjects = [];
    this.lastEnvColorMap = null;
    this.healthySinceMs = 0;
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

  private getPlumeTexture(gl: WebGL2RenderingContext, color: GlowColor): WebGLTexture | null {
    const existing = this.plumeTex.get(color);
    if (existing) return existing;
    const tex = uploadMipmappedTexture(gl, getPlumeSprite(color), this.aniso);
    if (tex) this.plumeTex.set(color, tex);
    return tex;
  }

  private bindLitPassUniforms(
    gl: WebGL2RenderingContext,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    linearMode: number
  ): void {
    gl.useProgram(this.litProg);
    gl.uniform2f(this.litLoc.viewSize, w, h);
    gl.uniform3f(this.litLoc.cam, camX, camY, scale);
    gl.uniform1i(this.litLoc.diffuse, 0);
    gl.uniform1i(this.litLoc.normal, 1);
    gl.uniform1f(this.litLoc.linearMode, linearMode);
  }

  private drawSoftEnvPassGL(
    gl: WebGL2RenderingContext,
    w: number,
    h: number,
    camX: number,
    camY: number,
    scale: number,
    bounds: WorldBounds,
    linearMode: number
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
        gl.uniform1f(this.unlitLoc.linearMode, linearMode);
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

    gl.uniform1f(this.litLoc.alpha, 1.0);
    gl.uniform1f(this.litLoc.unlitMix, 0.28);
    gl.uniform3f(this.litLoc.rimColor, 0.38, 0.68, 0.96);
    gl.uniform1f(this.litLoc.rimStrength, 0.22);
    gl.uniform1f(this.litLoc.specStrength, 0.42);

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

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, entry.normalTexture ?? this.neutralNormalTex);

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
}
