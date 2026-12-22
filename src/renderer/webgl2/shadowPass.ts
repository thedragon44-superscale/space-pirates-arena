// src/renderer/webgl2/shadowPass.ts
// 1024x1024 directional sun depth shadow map pass for native WebGL2 3D hulls.
// Uses DEPTH_COMPONENT24 FBO with orthographic camera-centered frustum aligned to the
// sector sun vector; automatically gated off on software renderers or autoQualityTier >= 2.

import { createProgram } from './glUtils';
import type { GlbGpuMesh } from './gltfLoader';

export const SHADOW_MAP_SIZE = 1024;

// Shared per-instance stride matching MeshPass3D (12 floats = 48 bytes)
export const FLOATS_PER_3D_INSTANCE = 12;

export interface MeshInstanceDrawGroup {
  mesh: GlbGpuMesh;
  firstInstance: number;
  instanceCount: number;
}

// Matches sector sunDir in shipBatcher.ts & commandBaseGpu.ts: normalize(-0.55, -0.48, 0.68)
const SUN_X = -0.55;
const SUN_Y = -0.48;
const SUN_Z = 0.68;
const SUN_LEN = Math.hypot(SUN_X, SUN_Y, SUN_Z);
export const SECTOR_SUN_DIR: readonly [number, number, number] = [
  SUN_X / SUN_LEN,
  SUN_Y / SUN_LEN,
  SUN_Z / SUN_LEN,
];

const SHADOW_DEPTH_VS = `#version 300 es
layout(location = 0) in vec3 a_pos;
layout(location = 3) in vec4 a_instPosScale;  // xy: worldPos, z: size * normScale, w: zOffset
layout(location = 4) in vec4 a_instRotBank;   // x: cosYaw, y: sinYaw, z: bankRad, w: hitFlash

uniform mat4 u_lightViewProj;
uniform vec3 u_meshCenter;

void main() {
  vec3 p = (a_pos - u_meshCenter) * a_instPosScale.z;

  // Roll/bank around local forward axis (X) before world yaw around Z
  float cb = cos(a_instRotBank.z);
  float sb = sin(a_instRotBank.z);
  vec3 banked = vec3(
    p.x,
    p.y * cb - p.z * sb,
    p.y * sb + p.z * cb
  );

  float cy = a_instRotBank.x;
  float sy = a_instRotBank.y;
  vec3 worldPos = vec3(
    a_instPosScale.x + banked.x * cy - banked.y * sy,
    a_instPosScale.y + banked.x * sy + banked.y * cy,
    a_instPosScale.w + banked.z
  );

  gl_Position = u_lightViewProj * vec4(worldPos, 1.0);
}
`;

const SHADOW_DEPTH_FS = `#version 300 es
precision mediump float;
void main() {
  // Depth-only pass writes gl_FragDepth implicitly to DEPTH_COMPONENT24 attachment
}
`;

interface ShadowShaderLocations {
  lightViewProj: WebGLUniformLocation | null;
  meshCenter: WebGLUniformLocation | null;
}

export class DirectionalShadowPass {
  private fbo: WebGLFramebuffer | null = null;
  private depthTex: WebGLTexture | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private prog: WebGLProgram | null = null;
  private loc: ShadowShaderLocations | null = null;
  private ready = false;
  private allocated = false;

  // Reused column-major 4x4 orthographic light view-projection matrix (zero per-frame GC)
  private readonly lightViewProj = new Float32Array(16);

  public init(gl: WebGL2RenderingContext): void {
    this.prog = createProgram(gl, SHADOW_DEPTH_VS, SHADOW_DEPTH_FS);
    if (this.prog) {
      this.loc = {
        lightViewProj: gl.getUniformLocation(this.prog, 'u_lightViewProj'),
        meshCenter: gl.getUniformLocation(this.prog, 'u_meshCenter'),
      };
    }
    this.vao = gl.createVertexArray();
    this.allocated = false;
    this.ready = false;
  }

  /** Lazily allocates the 1024x1024 DEPTH_COMPONENT24 FBO only when 3D hulls are actually drawn. */
  private ensureShadowTarget(gl: WebGL2RenderingContext): boolean {
    if (this.allocated) return this.ready;
    this.allocated = true;

    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) {
      if (tex) gl.deleteTexture(tex);
      if (fbo) gl.deleteFramebuffer(fbo);
      this.ready = false;
      return false;
    }

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.DEPTH_COMPONENT24,
      SHADOW_MAP_SIZE,
      SHADOW_MAP_SIZE,
      0,
      gl.DEPTH_COMPONENT,
      gl.UNSIGNED_INT,
      null
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      console.warn('[WEBGL2 3D] Shadow DEPTH_COMPONENT24 FBO incomplete:', status);
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      this.ready = false;
      return false;
    }

    this.fbo = fbo;
    this.depthTex = tex;
    this.ready = true;
    return true;
  }

  /**
   * Builds a tight orthographic lightViewProj centered on (camX, camY, 0) covering the visible frustum.
   * Texel-snaps the light projection origin to prevent shadow shimmering while panning.
   */
  private updateLightMatrix(
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    scale: number
  ): void {
    const safeScale = Math.max(0.1, scale);
    const halfSpan = Math.max(viewW, viewH) / (2 * safeScale) + 260;

    // Light basis vectors: forward = -sunDir (from sun toward arena), right = cross(upRef, sunDir)
    const lx = SECTOR_SUN_DIR[0];
    const ly = SECTOR_SUN_DIR[1];
    const lz = SECTOR_SUN_DIR[2];

    // Up reference (0, 1, 0) — orthogonalized against sunDir
    let rx = 1 * lz - 0 * ly;
    let ry = 0 * lx - 0 * lz;
    let rz = 0 * ly - 1 * lx;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen;
    ry /= rLen;
    rz /= rLen;

    // True orthogonal up = cross(sunDir, right)
    const ux = ly * rz - lz * ry;
    const uy = lz * rx - lx * rz;
    const uz = lx * ry - ly * rx;

    // Snap camera center into light-space texel grid to eliminate shadow edge crawl
    const worldUnitsPerTexel = (halfSpan * 2) / SHADOW_MAP_SIZE;
    const cxLight = Math.round((camX * rx + camY * ry) / worldUnitsPerTexel) * worldUnitsPerTexel;
    const cyLight = Math.round((camX * ux + camY * uy) / worldUnitsPerTexel) * worldUnitsPerTexel;
    const czLight = camX * lx + camY * ly;

    const invSpan = 1 / halfSpan;
    const depthHalf = Math.max(700, halfSpan * 1.45 + 350);
    const invDepth = 1 / depthHalf;

    // Column-major orthographic view-projection matrix:
    // ndcX = (dot(P, R) - cxLight) / halfSpan
    // ndcY = (dot(P, U) - cyLight) / halfSpan
    // ndcZ = -(dot(P, L) - czLight) / depthHalf   (closer to sun => smaller ndcZ => passes LESS)
    const m = this.lightViewProj;
    m[0] = rx * invSpan;
    m[1] = ux * invSpan;
    m[2] = -lx * invDepth;
    m[3] = 0;

    m[4] = ry * invSpan;
    m[5] = uy * invSpan;
    m[6] = -ly * invDepth;
    m[7] = 0;

    m[8] = rz * invSpan;
    m[9] = uz * invSpan;
    m[10] = -lz * invDepth;
    m[11] = 0;

    m[12] = -cxLight * invSpan;
    m[13] = -cyLight * invSpan;
    m[14] = czLight * invDepth;
    m[15] = 1;
  }

  public getDepthTexture(): WebGLTexture | null {
    return this.ready ? this.depthTex : null;
  }

  public getLightViewProj(): Float32Array {
    return this.lightViewProj;
  }

  /**
   * Renders all visible 3D mesh groups into the 1024x1024 sun depth shadow map.
   * Returns true if a valid shadow map was produced for this frame.
   */
  public render(
    gl: WebGL2RenderingContext,
    instVBO: WebGLBuffer,
    groups: readonly MeshInstanceDrawGroup[],
    groupCount: number,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    scale: number
  ): boolean {
    if (groupCount <= 0 || !this.prog || !this.loc || !this.vao) return false;
    if (!this.ensureShadowTarget(gl) || !this.fbo) return false;

    this.updateLightMatrix(camX, camY, viewW, viewH, scale);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearDepth(1.0);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.loc.lightViewProj, false, this.lightViewProj);

    gl.bindVertexArray(this.vao);
    const instStride = FLOATS_PER_3D_INSTANCE * 4;

    for (let g = 0; g < groupCount; g++) {
      const grp = groups[g];
      if (grp.instanceCount <= 0) continue;
      const mesh = grp.mesh;
      gl.uniform3f(this.loc.meshCenter, mesh.center[0], mesh.center[1], mesh.center[2]);

      // Bind per-instance slice offset for this hull group
      gl.bindBuffer(gl.ARRAY_BUFFER, instVBO);
      const baseByteOffset = grp.firstInstance * instStride;
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, instStride, baseByteOffset);
      gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, instStride, baseByteOffset + 16);
      gl.vertexAttribDivisor(4, 1);

      for (let s = 0; s < mesh.submeshes.length; s++) {
        const sm = mesh.submeshes[s];
        gl.bindBuffer(gl.ARRAY_BUFFER, sm.vbo);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
        gl.vertexAttribDivisor(0, 0);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sm.ibo);
        gl.drawElementsInstanced(gl.TRIANGLES, sm.indexCount, sm.indexType, 0, grp.instanceCount);
      }
    }

    gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    return true;
  }

  public destroy(gl: WebGL2RenderingContext): void {
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.depthTex) gl.deleteTexture(this.depthTex);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.prog) gl.deleteProgram(this.prog);
    this.fbo = null;
    this.depthTex = null;
    this.vao = null;
    this.prog = null;
    this.loc = null;
    this.ready = false;
    this.allocated = false;
  }
}
