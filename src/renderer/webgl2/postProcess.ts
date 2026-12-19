// src/renderer/webgl2/postProcess.ts
// FP16 HDR (R11F_G11F_B10F / RGBA16F with safe RGBA8 fallback) Dual-Kawase Bloom +
// Space-Time Distortion + AgX Tone Mapping + Single-Pass FXAA 3.11 post-processing pipeline.

import { HdrTargetFormat, createProgram, probeHdrTargetFormat } from './glUtils';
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

const RGBA8_FALLBACK_FORMAT: HdrTargetFormat = {
  internalFormat: 0x8058, // gl.RGBA8
  format: 0x1908,         // gl.RGBA
  type: 0x1401,           // gl.UNSIGNED_BYTE
  isHdr: false,
  label: 'RGBA8',
};

function createTarget(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  fmt: HdrTargetFormat
): RenderTarget | null {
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
  gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internalFormat, w, h, 0, fmt.format, fmt.type, null);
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
    console.warn(`[WEBGL2 POST] Framebuffer incomplete (${fmt.label}):`, status);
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
  private hdrFormat: HdrTargetFormat = RGBA8_FALLBACK_FORMAT;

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
  private preThresholdLoc: WebGLUniformLocation | null = null;
  private preKneeLoc: WebGLUniformLocation | null = null;

  private downTexLoc: WebGLUniformLocation | null = null;
  private downHalfPxLoc: WebGLUniformLocation | null = null;
  private upTexLoc: WebGLUniformLocation | null = null;
  private upHalfPxLoc: WebGLUniformLocation | null = null;

  private compSceneLoc: WebGLUniformLocation | null = null;
  private compBloomLoc: WebGLUniformLocation | null = null;
  private compBloomIntLoc: WebGLUniformLocation | null = null;
  private compAspectLoc: WebGLUniformLocation | null = null;
  private compTexelSizeLoc: WebGLUniformLocation | null = null;
  private compFxaaEnabledLoc: WebGLUniformLocation | null = null;
  private compDistCountLoc: WebGLUniformLocation | null = null;
  private compDistPosRadLoc: WebGLUniformLocation | null = null;
  private compDistParamsLoc: WebGLUniformLocation | null = null;

  public init(gl: WebGL2RenderingContext): void {
    this.hdrFormat = probeHdrTargetFormat(gl);
    console.info(
      `[WEBGL2 POST] Render target format: ${this.hdrFormat.label} (FP16 HDR=${this.hdrFormat.isHdr})`
    );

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
    this.preThresholdLoc = gl.getUniformLocation(this.prefilterProg, 'u_bloomThreshold');
    this.preKneeLoc = gl.getUniformLocation(this.prefilterProg, 'u_bloomKnee');

    this.downTexLoc = gl.getUniformLocation(this.downProg, 'u_tex');
    this.downHalfPxLoc = gl.getUniformLocation(this.downProg, 'u_halfPixel');

    this.upTexLoc = gl.getUniformLocation(this.upProg, 'u_tex');
    this.upHalfPxLoc = gl.getUniformLocation(this.upProg, 'u_halfPixel');

    this.compSceneLoc = gl.getUniformLocation(this.compositeProg, 'u_sceneTex');
    this.compBloomLoc = gl.getUniformLocation(this.compositeProg, 'u_bloomTex');
    this.compBloomIntLoc = gl.getUniformLocation(this.compositeProg, 'u_bloomIntensity');
    this.compAspectLoc = gl.getUniformLocation(this.compositeProg, 'u_aspect');
    this.compTexelSizeLoc = gl.getUniformLocation(this.compositeProg, 'u_texelSize');
    this.compFxaaEnabledLoc = gl.getUniformLocation(this.compositeProg, 'u_fxaaEnabled');
    this.compDistCountLoc = gl.getUniformLocation(this.compositeProg, 'u_distortCount');
    this.compDistPosRadLoc = gl.getUniformLocation(this.compositeProg, 'u_distortPosRad');
    this.compDistParamsLoc = gl.getUniformLocation(this.compositeProg, 'u_distortParams');
  }

  private allocateTargets(
    gl: WebGL2RenderingContext,
    w: number,
    h: number,
    fmt: HdrTargetFormat
  ): boolean {
    this.sceneTarget = createTarget(gl, w, h, fmt);
    this.halfDown = createTarget(gl, Math.max(2, w >> 1), Math.max(2, h >> 1), fmt);
    this.quarterDown = createTarget(gl, Math.max(2, w >> 2), Math.max(2, h >> 2), fmt);
    this.eighthDown = createTarget(gl, Math.max(2, w >> 3), Math.max(2, h >> 3), fmt);
    this.quarterUp = createTarget(gl, Math.max(2, w >> 2), Math.max(2, h >> 2), fmt);
    this.halfUp = createTarget(gl, Math.max(2, w >> 1), Math.max(2, h >> 1), fmt);

    return Boolean(
      this.sceneTarget &&
        this.halfDown &&
        this.quarterDown &&
        this.eighthDown &&
        this.quarterUp &&
        this.halfUp
    );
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

    let ok = this.allocateTargets(gl, w, h, this.hdrFormat);
    if (!ok && this.hdrFormat.isHdr) {
      console.warn(
        `[WEBGL2 POST] ${this.hdrFormat.label} target allocation failed at ${w}x${h} — falling back to RGBA8`
      );
      this.releaseTargets(gl);
      this.hdrFormat = {
        internalFormat: gl.RGBA8,
        format: gl.RGBA,
        type: gl.UNSIGNED_BYTE,
        isHdr: false,
        label: 'RGBA8',
      };
      ok = this.allocateTargets(gl, w, h, this.hdrFormat);
    }

    if (!ok) {
      this.releaseTargets(gl);
    }
    this.ready = ok;
  }

  public isReady(): boolean {
    return this.ready && this.sceneTarget !== null;
  }

  public isHdrActive(): boolean {
    return this.ready && this.hdrFormat.isHdr;
  }

  public getTargetFormatLabel(): HdrTargetFormat['label'] {
    return this.hdrFormat.label;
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
    fxaaEnabled: boolean,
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

    // 1. 13-Tap Karis Prefilter + Dual-Kawase Bloom pyramid (skipped cleanly when bloomIntensity == 0)
    if (bloomIntensity > 0.005) {
      const threshold = this.hdrFormat.isHdr ? 1.05 : 0.62;
      const knee = this.hdrFormat.isHdr ? 0.35 : 0.28;

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.halfDown.fbo);
      gl.viewport(0, 0, this.halfDown.width, this.halfDown.height);
      gl.useProgram(this.prefilterProg!);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTarget.tex);
      gl.uniform1i(this.preTexLoc, 0);
      gl.uniform2f(
        this.preHalfPxLoc,
        0.5 / this.sceneTarget.width,
        0.5 / this.sceneTarget.height
      );
      gl.uniform1f(this.preThresholdLoc, threshold);
      gl.uniform1f(this.preKneeLoc, knee);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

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

    // 2. Final Composite to Screen (Distortion + FXAA 3.11 + HDR Bloom + AgX Tone Mapping + Dithering)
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
    gl.uniform2f(this.compTexelSizeLoc, 1.0 / this.pixelW, 1.0 / this.pixelH);
    gl.uniform1f(this.compFxaaEnabledLoc, fxaaEnabled ? 1.0 : 0.0);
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
