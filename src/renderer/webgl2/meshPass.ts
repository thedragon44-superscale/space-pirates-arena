// src/renderer/webgl2/meshPass.ts
// Instanced native WebGL2 3D mesh pass with DEPTH_COMPONENT24 FBO, pixel-aligned tactical
// tilted projection, Cook-Torrance GGX PBR shading, LightsBlock UBO, and 3x3 PCF sun shadows.

import type { WorldBounds } from '../viewportCamera';
import type { RenderUnit } from '../viewportRenderer';
import { createProgram } from './glUtils';
import type { GlbGpuMesh, GlbMeshCache } from './gltfLoader';
import { GLOW_RGB, SceneLightingCollector, resolveCachedHexRGB } from './sceneLighting';
import {
  COSMETIC_KIT_LIVERY_GLSL,
  type CosmeticKitLutGlState,
  createCosmeticKitLutGlState,
  destroyCosmeticKitLutGlState,
  getCosmeticKitLutRow,
  syncCosmeticKitLutTexture,
} from './cosmeticKitLut';
import type { PatternAtlas2DArray } from './patternAtlas';
import {
  DirectionalShadowPass,
  FLOATS_PER_3D_INSTANCE,
  MeshInstanceDrawGroup,
  SHADOW_MAP_SIZE,
} from './shadowPass';

const MAX_3D_INSTANCES = 256;
const TACTICAL_TILT_SHEAR = 0.22;

const MESH_3D_VS = `#version 300 es
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec2 a_uv;
layout(location = 3) in vec4 a_instPosScale;  // xy: worldPos, z: size * normScale, w: zOffset
layout(location = 4) in vec4 a_instRotBank;   // x: cosYaw, y: sinYaw, z: bankRad, w: hitFlash
layout(location = 5) in vec4 a_instFaction;   // rgb: sRGB faction color, a: alpha

uniform vec2 u_viewSize;
uniform vec3 u_cam;           // xy: camPos, z: zoom
uniform float u_tiltShear;
uniform vec3 u_meshCenter;
uniform mat4 u_lightViewProj;

out vec2 v_uv;
out vec3 v_worldPos;
out vec3 v_worldNormal;
out vec4 v_lightClipPos;
out vec4 v_faction;
out float v_hitFlash;
flat out float v_kitLutRow;
flat out float v_kitLutRow;

void main() {
  vec3 p = (a_pos - u_meshCenter) * a_instPosScale.z;

  float cb = cos(a_instRotBank.z);
  float sb = sin(a_instRotBank.z);
  vec3 bankedPos = vec3(
    p.x,
    p.y * cb - p.z * sb,
    p.y * sb + p.z * cb
  );
  vec3 bankedN = vec3(
    a_normal.x,
    a_normal.y * cb - a_normal.z * sb,
    a_normal.y * sb + a_normal.z * cb
  );

  float cy = a_instRotBank.x;
  float sy = a_instRotBank.y;
  vec3 worldPos = vec3(
    a_instPosScale.x + bankedPos.x * cy - bankedPos.y * sy,
    a_instPosScale.y + bankedPos.x * sy + bankedPos.y * cy,
    a_instPosScale.w + bankedPos.z
  );
  vec3 worldN = normalize(vec3(
    bankedN.x * cy - bankedN.y * sy,
    bankedN.x * sy + bankedN.y * cy,
    bankedN.z
  ));

  // Pixel-aligned tilted tactical projection: z == 0 locks 1:1 with 2D HUD & ShipBatcher
  vec2 screenPx = (worldPos.xy - u_cam.xy) * u_cam.z + u_viewSize * 0.5;
  screenPx.y -= worldPos.z * u_tiltShear * u_cam.z;
  vec2 ndcXY = vec2(
    (screenPx.x / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenPx.y / u_viewSize.y) * 2.0
  );
  float ndcZ = clamp(-worldPos.z / 600.0, -0.95, 0.95);
  gl_Position = vec4(ndcXY, ndcZ, 1.0);

  v_uv = a_uv;
  v_worldPos = worldPos;
  v_worldNormal = worldN;
  v_lightClipPos = u_lightViewProj * vec4(worldPos, 1.0);
  v_faction = a_instFaction;
  float packedFlash = max(a_instRotBank.w, 0.0);
  v_kitLutRow = floor(packedFlash);
  v_hitFlash = clamp(fract(packedFlash) / 0.99, 0.0, 1.0);
}
`;

const MESH_3D_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;

in vec2 v_uv;
in vec3 v_worldPos;
in vec3 v_worldNormal;
in vec4 v_lightClipPos;
in vec4 v_faction;
in float v_hitFlash;
flat in float v_kitLutRow;

out vec4 outColor;

uniform sampler2D u_baseColorTex;
uniform sampler2D u_ormTex;
uniform sampler2D u_emissiveTex;
uniform sampler2D u_shadowMap;
uniform sampler2D u_cosmeticLut;
uniform sampler2DArray u_patternAtlas;
uniform float u_time;

uniform vec4 u_baseColorFactor;
uniform vec3 u_emissiveFactor;
uniform float u_metallicFactor;
uniform float u_roughnessFactor;
uniform float u_hasShadow;
uniform float u_shadowTexelSize;
uniform float u_linearMode;

layout(std140) uniform LightsBlock {
  vec4 u_lightMeta;       // x: float(lightCount)
  vec4 u_lightPosRad[32]; // xy: worldPos, z: radius, w: heightZ
  vec4 u_lightColor[32];  // rgb: linear color * intensity, w: unused
};

${COSMETIC_KIT_LIVERY_GLSL}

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

  return (diff * NdotL + spec * specNdotL) * radiance;
}

float sampleSunShadowPCF(vec4 lightClip, float NdotL) {
  if (u_hasShadow < 0.5) return 1.0;
  vec3 proj = lightClip.xyz / max(lightClip.w, 0.0001);
  vec3 uvz = proj * 0.5 + 0.5;
  if (uvz.x < 0.0 || uvz.x > 1.0 || uvz.y < 0.0 || uvz.y > 1.0 || uvz.z > 1.0) {
    return 1.0;
  }

  float bias = max(0.0025 * (1.0 - max(NdotL, 0.0)), 0.0008);
  float lit = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      vec2 off = vec2(float(x), float(y)) * u_shadowTexelSize;
      float d = texture(u_shadowMap, uvz.xy + off).r;
      lit += (uvz.z - bias <= d) ? 1.0 : 0.0;
    }
  }
  return mix(0.32, 1.0, lit / 9.0);
}

void main() {
  vec4 texBase = texture(u_baseColorTex, v_uv) * u_baseColorFactor;
  float alpha = texBase.a * v_faction.a;
  if (alpha < 0.01) discard;

  vec3 baseLin = pow(max(texBase.rgb, vec3(0.0)), vec3(2.2));
  vec3 factionLin = pow(max(v_faction.rgb, vec3(0.0)), vec3(2.2));

  vec3 orm = texture(u_ormTex, v_uv).rgb;
  float ao = clamp(orm.r, 0.25, 1.0);
  float roughness = clamp(orm.g * u_roughnessFactor, 0.14, 0.94);
  float metallic = clamp(orm.b * u_metallicFactor, 0.0, 1.0);

  vec3 N = normalize(v_worldNormal);
  vec3 V = normalize(vec3(0.0, -0.22, 0.975));

  float baseLuma = dot(baseLin, vec3(0.2126, 0.7152, 0.0722));
  int kitRow = int(floor(v_kitLutRow + 0.5));
  CosmeticKitEval kitEval = evalCosmeticKitHull(
    u_cosmeticLut,
    u_patternAtlas,
    kitRow,
    v_uv,
    baseLin,
    baseLuma,
    factionLin,
    0.78,
    roughness,
    metallic,
    N,
    V,
    u_time
  );
  vec3 albedo = kitRow > 0 ? kitEval.albedo : mix(baseLin, baseLin * factionLin * 1.45, 0.22);
  roughness = kitEval.roughness;
  metallic = kitEval.metallic;
  alpha *= kitEval.alphaMult;
  vec3 F0 = mix(vec3(0.04), albedo, metallic);

  vec3 sunDir = normalize(vec3(-0.55, -0.48, 0.68));
  vec3 sunRadiance = vec3(2.9, 2.72, 2.45);
  float sunVis = sampleSunShadowPCF(v_lightClipPos, dot(N, sunDir));
  vec3 Lo = evalCookTorrance(N, V, sunDir, sunRadiance * sunVis, albedo, F0, roughness, metallic, 0.18);

  // Cool space hemisphere fill
  vec3 fillDir = normalize(vec3(0.60, 0.52, 0.60));
  vec3 fillRadiance = vec3(0.45, 0.72, 1.18);
  Lo += evalCookTorrance(N, V, fillDir, fillRadiance, albedo, F0, roughness, metallic, 0.25);

  float hemiT = clamp(N.z * 0.5 + 0.5, 0.0, 1.0);
  vec3 hemiAmbient = mix(vec3(0.08, 0.10, 0.15), vec3(0.21, 0.25, 0.34), hemiT) * ao;
  vec3 ambient = albedo * hemiAmbient * (1.0 - metallic * 0.42) + F0 * hemiAmbient * 0.55;

  // Shared 32-light combat UBO
  int lightCount = int(u_lightMeta.x + 0.5);
  for (int i = 0; i < 32; i++) {
    if (i >= lightCount) break;
    vec4 lp = u_lightPosRad[i];
    vec2 toL = lp.xy - v_worldPos.xy;
    float distSq = dot(toL, toL);
    float rad = lp.z;
    if (distSq >= rad * rad) continue;

    float dist = sqrt(distSq);
    float att = 1.0 - (dist / rad);
    att = att * att;

    vec3 lDir = normalize(vec3(toL, max(20.0, lp.w - v_worldPos.z)));
    vec3 lRadiance = u_lightColor[i].rgb * (att * 3.1);
    Lo += evalCookTorrance(N, V, lDir, lRadiance, albedo, F0, roughness, metallic, 0.30);
  }

  // Fresnel faction rim for esports silhouette clarity
  float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 2.8);
  vec3 rimGlow = factionLin * (rim * 0.42);

  // Emissive texture + kit emissive override + hit flash
  vec3 emTex = pow(max(texture(u_emissiveTex, v_uv).rgb, vec3(0.0)), vec3(2.2));
  vec3 emCol = kitEval.hasKit > 0.5
    ? mix(u_emissiveFactor, kitEval.emissiveColor, max(kitEval.hasEmissiveColor, 0.7))
    : u_emissiveFactor;
  vec3 emissive = emTex * emCol * (u_linearMode > 0.5 ? 2.4 : 1.15) * kitEval.emissiveGain
                + kitEval.emissiveColor * kitEval.patternEmissiveAdd * (u_linearMode > 0.5 ? 1.8 : 0.9);

  vec3 color = ambient + Lo + rimGlow + emissive;
  color = mix(color, vec3(2.4, 2.2, 2.0), clamp(v_hitFlash, 0.0, 1.0) * 0.65);

  if (u_linearMode < 0.5) {
    color = color / (color + vec3(1.0));
    color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));
  }

  outColor = vec4(color, alpha);
}
`;

const COMPOSITE_3D_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
out vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos * 2.0, 0.0, 1.0);
}
`;

const COMPOSITE_3D_FS = `#version 300 es
precision mediump float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_tex;
void main() {
  vec4 c = texture(u_tex, v_uv);
  if (c.a < 0.004) discard;
  outColor = c;
}
`;

interface Mesh3DLocations {
  viewSize: WebGLUniformLocation | null;
  cam: WebGLUniformLocation | null;
  tiltShear: WebGLUniformLocation | null;
  meshCenter: WebGLUniformLocation | null;
  lightViewProj: WebGLUniformLocation | null;
  baseColorTex: WebGLUniformLocation | null;
  ormTex: WebGLUniformLocation | null;
  emissiveTex: WebGLUniformLocation | null;
  shadowMap: WebGLUniformLocation | null;
  cosmeticLut: WebGLUniformLocation | null;
  patternAtlas: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  baseColorFactor: WebGLUniformLocation | null;
  emissiveFactor: WebGLUniformLocation | null;
  metallicFactor: WebGLUniformLocation | null;
  roughnessFactor: WebGLUniformLocation | null;
  hasShadow: WebGLUniformLocation | null;
  shadowTexelSize: WebGLUniformLocation | null;
  linearMode: WebGLUniformLocation | null;
}

interface Mesh3DKinematics {
  angle: number;
  bankRad: number;
  hpRatio: number;
  shieldRatio: number;
  hitFlashMs: number;
  lastSeenFrame: number;
}

interface UnitBucket {
  mesh: GlbGpuMesh;
  unitIndices: number[];
  count: number;
}

export class MeshPass3D {
  private fbo: WebGLFramebuffer | null = null;
  private colorTex: WebGLTexture | null = null;
  private depthRbo: WebGLRenderbuffer | null = null;
  private targetW = 0;
  private targetH = 0;
  private targetHdr = false;
  private supportsHdrColor = false;

  private vao: WebGLVertexArrayObject | null = null;
  private instVBO: WebGLBuffer | null = null;
  private prog: WebGLProgram | null = null;
  private loc: Mesh3DLocations | null = null;

  private compProg: WebGLProgram | null = null;
  private compTexLoc: WebGLUniformLocation | null = null;
  private lutState: CosmeticKitLutGlState = createCosmeticKitLutGlState();

  private readonly instData = new Float32Array(MAX_3D_INSTANCES * FLOATS_PER_3D_INSTANCE);
  private readonly buckets = new Map<string, UnitBucket>();
  private readonly drawGroups: MeshInstanceDrawGroup[] = [];
  private readonly kinematics = new Map<string, Mesh3DKinematics>();
  private frameSeq = 0;
  private lastNow = 0;
  private lastRenderedCount = 0;

  public init(gl: WebGL2RenderingContext, lighting: SceneLightingCollector): void {
    this.supportsHdrColor = Boolean(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    );

    this.prog = createProgram(gl, MESH_3D_VS, MESH_3D_FS);
    if (this.prog) {
      lighting.bindProgramLightsBlock(gl, this.prog);
      this.loc = {
        viewSize: gl.getUniformLocation(this.prog, 'u_viewSize'),
        cam: gl.getUniformLocation(this.prog, 'u_cam'),
        tiltShear: gl.getUniformLocation(this.prog, 'u_tiltShear'),
        meshCenter: gl.getUniformLocation(this.prog, 'u_meshCenter'),
        lightViewProj: gl.getUniformLocation(this.prog, 'u_lightViewProj'),
        baseColorTex: gl.getUniformLocation(this.prog, 'u_baseColorTex'),
        ormTex: gl.getUniformLocation(this.prog, 'u_ormTex'),
        emissiveTex: gl.getUniformLocation(this.prog, 'u_emissiveTex'),
        shadowMap: gl.getUniformLocation(this.prog, 'u_shadowMap'),
        cosmeticLut: gl.getUniformLocation(this.prog, 'u_cosmeticLut'),
        patternAtlas: gl.getUniformLocation(this.prog, 'u_patternAtlas'),
        time: gl.getUniformLocation(this.prog, 'u_time'),
        baseColorFactor: gl.getUniformLocation(this.prog, 'u_baseColorFactor'),
        emissiveFactor: gl.getUniformLocation(this.prog, 'u_emissiveFactor'),
        metallicFactor: gl.getUniformLocation(this.prog, 'u_metallicFactor'),
        roughnessFactor: gl.getUniformLocation(this.prog, 'u_roughnessFactor'),
        hasShadow: gl.getUniformLocation(this.prog, 'u_hasShadow'),
        shadowTexelSize: gl.getUniformLocation(this.prog, 'u_shadowTexelSize'),
        linearMode: gl.getUniformLocation(this.prog, 'u_linearMode'),
      };
    }

    this.compProg = createProgram(gl, COMPOSITE_3D_VS, COMPOSITE_3D_FS);
    if (this.compProg) {
      this.compTexLoc = gl.getUniformLocation(this.compProg, 'u_tex');
    }

    this.vao = gl.createVertexArray();
    this.instVBO = gl.createBuffer();
    if (this.instVBO) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
      gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
  }

  private ensureTarget(
    gl: WebGL2RenderingContext,
    pixelW: number,
    pixelH: number,
    wantHdr: boolean
  ): boolean {
    const w = Math.max(1, Math.floor(pixelW));
    const h = Math.max(1, Math.floor(pixelH));
    const useHdr = wantHdr && this.supportsHdrColor;

    if (this.fbo && this.colorTex && this.depthRbo && this.targetW === w && this.targetH === h && this.targetHdr === useHdr) {
      return true;
    }

    this.releaseTarget(gl);

    const fbo = gl.createFramebuffer();
    const tex = gl.createTexture();
    const rbo = gl.createRenderbuffer();
    if (!fbo || !tex || !rbo) {
      if (fbo) gl.deleteFramebuffer(fbo);
      if (tex) gl.deleteTexture(tex);
      if (rbo) gl.deleteRenderbuffer(rbo);
      return false;
    }

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      useHdr ? gl.RGBA16F : gl.RGBA8,
      w,
      h,
      0,
      gl.RGBA,
      useHdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
      null
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindRenderbuffer(gl.RENDERBUFFER, rbo);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbo);

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      gl.deleteRenderbuffer(rbo);
      if (useHdr) {
        this.supportsHdrColor = false;
        return this.ensureTarget(gl, w, h, false);
      }
      console.warn('[WEBGL2 3D] DEPTH_COMPONENT24 FBO incomplete:', status);
      return false;
    }

    this.fbo = fbo;
    this.colorTex = tex;
    this.depthRbo = rbo;
    this.targetW = w;
    this.targetH = h;
    this.targetHdr = useHdr;
    return true;
  }

  private releaseTarget(gl: WebGL2RenderingContext): void {
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.colorTex) gl.deleteTexture(this.colorTex);
    if (this.depthRbo) gl.deleteRenderbuffer(this.depthRbo);
    this.fbo = null;
    this.colorTex = null;
    this.depthRbo = null;
    this.targetW = 0;
    this.targetH = 0;
  }

  /**
   * Renders all visible units that have a registered .glb hull into the DEPTH_COMPONENT24 FBO
   * (plus optional 1024x1024 sun shadow map). Returns true if any 3D hulls were rendered and
   * need to be composited over the active 2D scene target.
   */
  public renderOffscreen(
    gl: WebGL2RenderingContext,
    meshCache: GlbMeshCache,
    shadowPass: DirectionalShadowPass,
    units: readonly RenderUnit[],
    now: number,
    viewW: number,
    viewH: number,
    pixelW: number,
    pixelH: number,
    camX: number,
    camY: number,
    scale: number,
    bounds: WorldBounds,
    linearMode: number,
    shadowsEnabled: boolean,
    patternAtlas?: PatternAtlas2DArray
  ): boolean {
    this.lastRenderedCount = 0;
    if (!this.prog || !this.loc || !this.vao || !this.instVBO) return false;
    if (!meshCache.hasAnyReady()) return false;

    // Reset reusable per-unitType buckets (zero allocations)
    for (const bucket of this.buckets.values()) {
      bucket.count = 0;
    }

    let totalVisible = 0;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.baseVisualPreset) continue;
      const mesh = meshCache.getMesh(u.unitType);
      if (!mesh || mesh.submeshes.length === 0) continue;

      const pad = Math.max(u.size, 140);
      if (
        u.x + pad < bounds.minX ||
        u.x - pad > bounds.maxX ||
        u.y + pad < bounds.minY ||
        u.y - pad > bounds.maxY
      ) {
        continue;
      }

      let bucket = this.buckets.get(u.unitType);
      if (!bucket) {
        bucket = { mesh, unitIndices: [], count: 0 };
        this.buckets.set(u.unitType, bucket);
      } else {
        bucket.mesh = mesh;
      }
      bucket.unitIndices[bucket.count++] = i;
      totalVisible++;
      if (totalVisible >= MAX_3D_INSTANCES) break;
    }

    if (totalVisible <= 0) return false;
    if (!this.ensureTarget(gl, pixelW, pixelH, linearMode > 0.5) || !this.fbo) return false;

    const dt = this.lastNow > 0 ? Math.min(Math.max((now - this.lastNow) / 1000, 0), 0.05) : 1 / 60;
    this.lastNow = now;
    this.frameSeq++;
    const bankBlend = 1 - Math.exp(-dt * 12);

    // Pack contiguous per-mesh instance slices into this.instData
    let instCursor = 0;
    let groupCount = 0;

    for (const bucket of this.buckets.values()) {
      if (bucket.count <= 0) continue;
      const firstInstance = instCursor;
      const mesh = bucket.mesh;

      for (let k = 0; k < bucket.count && instCursor < MAX_3D_INSTANCES; k++) {
        const u = units[bucket.unitIndices[k]];
        const hpRatio = u.hpRatio ?? u.bars?.[0]?.ratio ?? -1;
        const shieldRatio = u.shieldRatio ?? -1;

        let kin = this.kinematics.get(u.id);
        if (kin) {
          const dAng = Math.atan2(Math.sin(u.angle - kin.angle), Math.cos(u.angle - kin.angle));
          const angVel = dt > 0.0001 ? dAng / dt : 0;
          const targetBank = Math.max(-0.42, Math.min(0.42, angVel * 0.14));
          kin.bankRad += (targetBank - kin.bankRad) * bankBlend;

          const tookDamage =
            (hpRatio >= 0 && kin.hpRatio >= 0 && kin.hpRatio - hpRatio > 0.005) ||
            (shieldRatio >= 0 && kin.shieldRatio >= 0 && kin.shieldRatio - shieldRatio > 0.01);
          if (tookDamage) {
            kin.hitFlashMs = 45;
          } else if (kin.hitFlashMs > 0) {
            kin.hitFlashMs = Math.max(0, kin.hitFlashMs - dt * 1000);
          }

          kin.angle = u.angle;
          kin.hpRatio = hpRatio;
          kin.shieldRatio = shieldRatio;
          kin.lastSeenFrame = this.frameSeq;
        } else {
          kin = {
            angle: u.angle,
            bankRad: 0,
            hpRatio,
            shieldRatio,
            hitFlashMs: 0,
            lastSeenFrame: this.frameSeq,
          };
          this.kinematics.set(u.id, kin);
        }

        const rot = u.angle;
        const rgb = u.factionColor
          ? resolveCachedHexRGB(u.factionColor, u.faction === 'enemy' ? GLOW_RGB.rose : GLOW_RGB.cyan)
          : u.faction === 'enemy'
            ? GLOW_RGB.rose
            : GLOW_RGB.cyan;

        const o = instCursor * FLOATS_PER_3D_INSTANCE;
        const d = this.instData;
        d[o] = u.x;
        d[o + 1] = u.y;
        d[o + 2] = u.size * mesh.normScale;
        d[o + 3] = 0; // zOffset on arena plane
        d[o + 4] = Math.cos(rot);
        d[o + 5] = Math.sin(rot);
        d[o + 6] = kin.bankRad;
        const kitRow = getCosmeticKitLutRow(u.cosmeticKitId);
        const hitFlash = kin.hitFlashMs > 0 ? Math.min(1, kin.hitFlashMs / 45) : 0;
        d[o + 7] = kitRow + hitFlash * 0.99;
        d[o + 8] = rgb[0];
        d[o + 9] = rgb[1];
        d[o + 10] = rgb[2];
        d[o + 11] = u.alpha ?? 1.0;
        instCursor++;
      }

      const count = instCursor - firstInstance;
      if (count > 0) {
        if (groupCount < this.drawGroups.length) {
          const grp = this.drawGroups[groupCount];
          grp.mesh = mesh;
          grp.firstInstance = firstInstance;
          grp.instanceCount = count;
        } else {
          this.drawGroups.push({ mesh, firstInstance, instanceCount: count });
        }
        groupCount++;
      }
    }

    if (this.kinematics.size > units.length + 16) {
      for (const [id, kin] of this.kinematics) {
        if (kin.lastSeenFrame !== this.frameSeq) {
          this.kinematics.delete(id);
        }
      }
    }

    if (instCursor <= 0 || groupCount <= 0) return false;
    this.lastRenderedCount = instCursor;

    // Single per-frame upload of all 3D ship instances
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      this.instData.subarray(0, instCursor * FLOATS_PER_3D_INSTANCE)
    );

    // 1. Optional 1024x1024 directional sun depth shadow map
    const hasShadow = shadowsEnabled
      ? shadowPass.render(
          gl,
          this.instVBO,
          this.drawGroups,
          groupCount,
          camX,
          camY,
          viewW,
          viewH,
          scale
        )
      : false;

    // 2. Render 3D hulls into DEPTH_COMPONENT24 color+depth FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.targetW, this.targetH);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.frontFace(gl.CW);
    gl.cullFace(gl.BACK);

    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.prog);
    gl.uniform2f(this.loc.viewSize, viewW, viewH);
    gl.uniform3f(this.loc.cam, camX, camY, scale);
    gl.uniform1f(this.loc.tiltShear, TACTICAL_TILT_SHEAR);
    gl.uniformMatrix4fv(this.loc.lightViewProj, false, shadowPass.getLightViewProj());
    gl.uniform1i(this.loc.baseColorTex, 0);
    gl.uniform1i(this.loc.ormTex, 1);
    gl.uniform1i(this.loc.emissiveTex, 2);
    gl.uniform1i(this.loc.shadowMap, 3);
    gl.uniform1f(this.loc.hasShadow, hasShadow ? 1.0 : 0.0);
    gl.uniform1f(this.loc.shadowTexelSize, 1 / SHADOW_MAP_SIZE);
    gl.uniform1f(this.loc.linearMode, linearMode);

    if (hasShadow) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, shadowPass.getDepthTexture());
    }
    const lutTex = syncCosmeticKitLutTexture(gl, this.lutState);
    if (lutTex && this.loc.cosmeticLut !== null) {
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, lutTex);
      gl.uniform1i(this.loc.cosmeticLut, 4);
    }
    const patTex = patternAtlas?.getTexture() ?? null;
    if (patTex && this.loc.patternAtlas !== null) {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, patTex);
      gl.uniform1i(this.loc.patternAtlas, 5);
    }
    if (this.loc.time !== null) {
      gl.uniform1f(this.loc.time, (now * 0.001) % 3600);
    }

    gl.bindVertexArray(this.vao);
    const instStride = FLOATS_PER_3D_INSTANCE * 4;

    for (let g = 0; g < groupCount; g++) {
      const grp = this.drawGroups[g];
      const mesh = grp.mesh;
      gl.uniform3f(this.loc.meshCenter, mesh.center[0], mesh.center[1], mesh.center[2]);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
      const baseByteOffset = grp.firstInstance * instStride;
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, instStride, baseByteOffset);
      gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, instStride, baseByteOffset + 16);
      gl.vertexAttribDivisor(4, 1);
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 4, gl.FLOAT, false, instStride, baseByteOffset + 32);
      gl.vertexAttribDivisor(5, 1);

      for (let s = 0; s < mesh.submeshes.length; s++) {
        const sm = mesh.submeshes[s];
        gl.uniform4f(
          this.loc.baseColorFactor,
          sm.baseColorFactor[0],
          sm.baseColorFactor[1],
          sm.baseColorFactor[2],
          sm.baseColorFactor[3]
        );
        gl.uniform3f(
          this.loc.emissiveFactor,
          sm.emissiveFactor[0],
          sm.emissiveFactor[1],
          sm.emissiveFactor[2]
        );
        gl.uniform1f(this.loc.metallicFactor, sm.metallicFactor);
        gl.uniform1f(this.loc.roughnessFactor, sm.roughnessFactor);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, sm.baseColorTex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, sm.ormTex);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, sm.emissiveTex);

        gl.bindBuffer(gl.ARRAY_BUFFER, sm.vbo);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
        gl.vertexAttribDivisor(0, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
        gl.vertexAttribDivisor(1, 0);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
        gl.vertexAttribDivisor(2, 0);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sm.ibo);
        gl.drawElementsInstanced(gl.TRIANGLES, sm.indexCount, sm.indexType, 0, grp.instanceCount);
      }
    }

    gl.bindVertexArray(null);
    gl.frontFace(gl.CCW);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    return true;
  }

  /**
   * Composites the rendered 3D DEPTH_COMPONENT24 color buffer over the currently bound scene FBO.
   */
  public compositeToActiveTarget(
    gl: WebGL2RenderingContext,
    quadVAO: WebGLVertexArrayObject
  ): void {
    if (!this.compProg || !this.colorTex || this.lastRenderedCount <= 0) return;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(quadVAO);
    gl.useProgram(this.compProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.uniform1i(this.compTexLoc, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  public destroy(gl: WebGL2RenderingContext): void {
    destroyCosmeticKitLutGlState(gl, this.lutState);
    this.releaseTarget(gl);
    if (this.instVBO) gl.deleteBuffer(this.instVBO);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.prog) gl.deleteProgram(this.prog);
    if (this.compProg) gl.deleteProgram(this.compProg);
    this.instVBO = null;
    this.vao = null;
    this.prog = null;
    this.loc = null;
    this.compProg = null;
    this.compTexLoc = null;
    this.buckets.clear();
    this.drawGroups.length = 0;
    this.kinematics.clear();
    this.lastRenderedCount = 0;
  }
}
