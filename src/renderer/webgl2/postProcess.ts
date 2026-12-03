// src/renderer/webgl2/postProcess.ts
// Lightweight standard RGBA8 Dual-Kawase HDR Bloom + Space-Time Distortion post-processing pipeline.
// Automatically validates FRAMEBUFFER_COMPLETE and falls back cleanly to direct-to-screen rendering if unsupported.

import { createProgram } from './glUtils';
import {
  BACKDROP_VS,
  BLOOM_DOWNSAMPLE_FS,
  BLOOM_PREFILTER_FS,
  BLOOM_UPSAMPLE_FS,
  COMPOSITE_FS,
} from './shaders';

export const MAX_DISTORTIONS = 8;

interface RenderTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

function createTarget(gl: WebGL2RenderingContext, width: number, height: number): RenderTarget | null {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));

  const tex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  if (!tex || !fbo) {
    if (tex) gl.deleteTexture(tex);
    if (fbo) gl.deleteFramebuffer(fbo);
    return null;
  }

  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);

  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    console.warn('[WEBGL2 POST] Framebuffer incomplete:', status);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return null;
  }

  return { fbo, tex, width: w, height: h };
}

function deleteTarget(gl: WebGL2RenderingContext, t: RenderTarget | null): void {
  if (!t) return;
  gl.deleteFramebuffer(t.fbo);
  gl.deleteTexture(t.tex);
}

export class PostProcessPipeline {
  private ready = false;
  private pixelW = 1;
  private pixelH = 1;

  private sceneTarget: RenderTarget | null = null;
  private halfDown: RenderTarget | null = null;
  private quarterDown: RenderTarget | null = null;
  private eighthDown: RenderTarget | null = null;
  private quarterUp: RenderTarget | null = null;
  private halfUp: RenderTarget | null = null;

  private prefilterProg: WebGLProgram | null = null;
  private downProg: WebGLProgram | null = null;
  private upProg: WebGLProgram | null = null;
  private compositeProg: WebGLProgram | null = null;

  private preTexLoc: WebGLUniformLocation | null = null;
  private preHalfPxLoc: WebGLUniformLocation | null = null;
  private downTexLoc: WebGLUniformLocation | null = null;
  private downHalfPxLoc: WebGLUniformLocation | null = null;
  private upTexLoc: WebGLUniformLocation | null = null;
  private upHalfPxLoc: WebGLUniformLocation | null = null;

  private compSceneLoc: WebGLUniformLocation | null = null;
  private compBloomLoc: WebGLUniformLocation | null = null;
  private compBloomIntLoc: WebGLUniformLocation | null = null;
  private compAspectLoc: WebGLUniformLocation | null = null;
  private compDistCountLoc: WebGLUniformLocation | null = null;
  private compDistPosRadLoc: WebGLUniformLocation | null = null;
  private compDistParamsLoc: WebGLUniformLocation | null = null;

  public init(gl: WebGL2RenderingContext): void {
    this.prefilterProg = createProgram(gl, BACKDROP_VS, BLOOM_PREFILTER_FS);
    this.downProg = createProgram(gl, BACKDROP_VS, BLOOM_DOWNSAMPLE_FS);
    this.upProg = createProgram(gl, BACKDROP_VS, BLOOM_UPSAMPLE_FS);
    this.compositeProg = createProgram(gl, BACKDROP_VS, COMPOSITE_FS);

    if (!this.prefilterProg || !this.downProg || !this.upProg || !this.compositeProg) {
      this.ready = false;
      return;
    }

    this.preTexLoc = gl.getUniformLocation(this.prefilterProg, 'u_tex');
    this.preHalfPxLoc = gl.getUniformLocation(this.prefilterProg, 'u_halfPixel');

    this.downTexLoc = gl.getUniformLocation(this.downProg, 'u_tex');
    this.downHalfPxLoc = gl.getUniformLocation(this.downProg, 'u_halfPixel');

    this.upTexLoc = gl.getUniformLocation(this.upProg, 'u_tex');
    this.upHalfPxLoc = gl.getUniformLocation(this.upProg, 'u_halfPixel');

    this.compSceneLoc = gl.getUniformLocation(this.compositeProg, 'u_sceneTex');
    this.compBloomLoc = gl.getUniformLocation(this.compositeProg, 'u_bloomTex');
    this.compBloomIntLoc = gl.getUniformLocation(this.compositeProg, 'u_bloomIntensity');
    this.compAspectLoc = gl.getUniformLocation(this.compositeProg, 'u_aspect');
    this.compDistCountLoc = gl.getUniformLocation(this.compositeProg, 'u_distortCount');
    this.compDistPosRadLoc = gl.getUniformLocation(this.compositeProg, 'u_distortPosRad');
    this.compDistParamsLoc = gl.getUniformLocation(this.compositeProg, 'u_distortParams');
  }

  public resize(gl: WebGL2RenderingContext, pixelW: number, pixelH: number): void {
    const w = Math.max(2, Math.floor(pixelW));
    const h = Math.max(2, Math.floor(pixelH));
    if (this.sceneTarget && this.pixelW === w && this.pixelH === h) return;

    this.releaseTargets(gl);
    this.pixelW = w;
    this.pixelH = h;

    if (!this.prefilterProg || !this.downProg || !this.upProg || !this.compositeProg) {
      this.ready = false;
      return;
    }

    this.sceneTarget = createTarget(gl, w, h);
    this.halfDown = createTarget(gl, Math.max(2, w >> 1), Math.max(2, h >> 1));
    this.quarterDown = createTarget(gl, Math.max(2, w >> 2), Math.max(2, h >> 2));
    this.eighthDown = createTarget(gl, Math.max(2, w >> 3), Math.max(2, h >> 3));
    this.quarterUp = createTarget(gl, Math.max(2, w >> 2), Math.max(2, h >> 2));
    this.halfUp = createTarget(gl, Math.max(2, w >> 1), Math.max(2, h >> 1));

    this.ready = Boolean(
      this.sceneTarget &&
        this.halfDown &&
        this.quarterDown &&
        this.eighthDown &&
        this.quarterUp &&
        this.halfUp
    );
  }

  public isReady(): boolean {
    return this.ready && this.sceneTarget !== null;
  }

  public beginScene(gl: WebGL2RenderingContext): void {
    if (!this.sceneTarget) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneTarget.fbo);
    gl.viewport(0, 0, this.sceneTarget.width, this.sceneTarget.height);
  }

  public endAndComposite(
    gl: WebGL2RenderingContext,
    quadVAO: WebGLVertexArrayObject,
    bloomIntensity: number,
    distortPosRad: Float32Array,
    distortParams: Float32Array,
    distortCount: number,
    scissor?: { x: number; y: number; w: number; h: number } | null,
    clearRgb?: [number, number, number]
  ): void {
    if (
      !this.ready ||
      !this.sceneTarget ||
      !this.halfDown ||
      !this.quarterDown ||
      !this.eighthDown ||
      !this.quarterUp ||
      !this.halfUp ||
      !this.compositeProg
    ) {
      return;
    }

    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(quadVAO);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);

    // 1. Dual-Kawase Bloom pyramid (skipped cleanly when bloomIntensity == 0)
    if (bloomIntensity > 0.005) {
      // Prefilter + Downsample 1/2
      this.runPass(
        gl,
        this.prefilterProg!,
        this.preTexLoc,
        this.preHalfPxLoc,
        this.sceneTarget.tex,
        this.halfDown,
        this.sceneTarget.width,
        this.sceneTarget.height,
        1.0
      );
      // Downsample 1/4
      this.runPass(
        gl,
        this.downProg!,
        this.downTexLoc,
        this.downHalfPxLoc,
        this.halfDown.tex,
        this.quarterDown,
        this.halfDown.width,
        this.halfDown.height,
        1.0
      );
      // Downsample 1/8
      this.runPass(
        gl,
        this.downProg!,
        this.downTexLoc,
        this.downHalfPxLoc,
        this.quarterDown.tex,
        this.eighthDown,
        this.quarterDown.width,
        this.quarterDown.height,
        1.0
      );
      // Upsample 1/4
      this.runPass(
        gl,
        this.upProg!,
        this.upTexLoc,
        this.upHalfPxLoc,
        this.eighthDown.tex,
        this.quarterUp,
        this.eighthDown.width,
        this.eighthDown.height,
        1.25
      );
      // Upsample 1/2
      this.runPass(
        gl,
        this.upProg!,
        this.upTexLoc,
        this.upHalfPxLoc,
        this.quarterUp.tex,
        this.halfUp,
        this.quarterUp.width,
        this.quarterUp.height,
        1.25
      );
    }

    // 2. Final Composite to Screen (Distortion Refraction + Bloom + Soft Filmic Tone Mapping)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.pixelW, this.pixelH);
    if (scissor) {
      gl.disable(gl.SCISSOR_TEST);
      const r = clearRgb ? clearRgb[0] : 0.02;
      const g = clearRgb ? clearRgb[1] : 0.031;
      const b = clearRgb ? clearRgb[2] : 0.067;
      gl.clearColor(r, g, b, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(scissor.x, scissor.y, scissor.w, scissor.h);
    }
    gl.useProgram(this.compositeProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTarget.tex);
    gl.uniform1i(this.compSceneLoc, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.halfUp.tex);
    gl.uniform1i(this.compBloomLoc, 1);

    gl.uniform1f(this.compBloomIntLoc, bloomIntensity);
    gl.uniform1f(this.compAspectLoc, this.pixelW / Math.max(1, this.pixelH));
    gl.uniform1i(this.compDistCountLoc, distortCount);
    if (distortCount > 0) {
      gl.uniform4fv(this.compDistPosRadLoc, distortPosRad);
      gl.uniform4fv(this.compDistParamsLoc, distortParams);
    }

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    if (scissor) {
      gl.disable(gl.SCISSOR_TEST);
    }
    gl.bindVertexArray(null);
  }

  private runPass(
    gl: WebGL2RenderingContext,
    prog: WebGLProgram,
    texLoc: WebGLUniformLocation | null,
    halfPxLoc: WebGLUniformLocation | null,
    srcTex: WebGLTexture,
    dst: RenderTarget,
    srcW: number,
    srcH: number,
    spread: number
  ): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.width, dst.height);
    gl.useProgram(prog);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(texLoc, 0);
    gl.uniform2f(halfPxLoc, (0.5 * spread) / srcW, (0.5 * spread) / srcH);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  private releaseTargets(gl: WebGL2RenderingContext): void {
    deleteTarget(gl, this.sceneTarget);
    deleteTarget(gl, this.halfDown);
    deleteTarget(gl, this.quarterDown);
    deleteTarget(gl, this.eighthDown);
    deleteTarget(gl, this.quarterUp);
    deleteTarget(gl, this.halfUp);
    this.sceneTarget = null;
    this.halfDown = null;
    this.quarterDown = null;
    this.eighthDown = null;
    this.quarterUp = null;
    this.halfUp = null;
    this.ready = false;
  }

  public destroy(gl: WebGL2RenderingContext): void {
    this.releaseTargets(gl);
    if (this.prefilterProg) gl.deleteProgram(this.prefilterProg);
    if (this.downProg) gl.deleteProgram(this.downProg);
    if (this.upProg) gl.deleteProgram(this.upProg);
    if (this.compositeProg) gl.deleteProgram(this.compositeProg);
    this.prefilterProg = null;
    this.downProg = null;
    this.upProg = null;
    this.compositeProg = null;
  }
}
