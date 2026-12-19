// src/renderer/webgl2/glUtils.ts
// WebGL2 hardware capability probe, FP16 HDR target negotiation, shader compilation helpers,
// mipmapped/anisotropic texture utilities, and TEXTURE_2D_ARRAY helpers for instanced ships.

let cachedWebGL2Support: boolean | null = null;

/**
 * Probes WebGL2 support on a throwaway 1x1 canvas (including GLSL ES 3.00 compilation)
 * before touching any live viewport canvas so Canvas2D fallback stays 100% clean.
 */
export function probeWebGL2Support(): boolean {
  if (cachedWebGL2Support !== null) return cachedWebGL2Support;
  if (typeof document === 'undefined') {
    cachedWebGL2Support = false;
    return false;
  }

  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 1;
    testCanvas.height = 1;
    const gl = testCanvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      cachedWebGL2Support = false;
      return false;
    }

    const vs = compileShader(
      gl,
      gl.VERTEX_SHADER,
      `#version 300 es
       void main() { gl_Position = vec4(0.0, 0.0, 0.0, 1.0); }`
    );
    const fs = compileShader(
      gl,
      gl.FRAGMENT_SHADER,
      `#version 300 es
       precision mediump float;
       out vec4 outColor;
       void main() { outColor = vec4(1.0); }`
    );
    const ok = vs !== null && fs !== null;
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);

    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (loseExt) loseExt.loseContext();

    cachedWebGL2Support = ok;
    return ok;
  } catch {
    cachedWebGL2Support = false;
    return false;
  }
}

export interface HdrTargetFormat {
  internalFormat: number;
  format: number;
  type: number;
  isHdr: boolean;
  label: 'R11F_G11F_B10F' | 'RGBA16F' | 'RGBA8';
}

function testRenderTargetFormat(
  gl: WebGL2RenderingContext,
  internalFormat: number,
  format: number,
  type: number
): boolean {
  // Drain any pre-existing GL error so we only evaluate this format probe.
  while (gl.getError() !== gl.NO_ERROR) {
    // noop
  }

  const tex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  if (!tex || !fbo) {
    if (tex) gl.deleteTexture(tex);
    if (fbo) gl.deleteFramebuffer(fbo);
    return false;
  }

  let complete = false;
  try {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 1, 1, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    const err = gl.getError();
    complete = status === gl.FRAMEBUFFER_COMPLETE && err === gl.NO_ERROR;
  } catch {
    complete = false;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
  }
  return complete;
}

/**
 * Probes the best linearly-filterable HDR color-renderable FBO format on the active WebGL2 context:
 *  1. R11F_G11F_B10F (4 Bpp — half bandwidth, unsigned float, ideal for scene + Dual-Kawase bloom)
 *  2. RGBA16F        (8 Bpp — universal FP16 fallback)
 *  3. RGBA8          (4 Bpp — guaranteed LDR fallback for older/software GPUs)
 */
export function probeHdrTargetFormat(gl: WebGL2RenderingContext): HdrTargetFormat {
  const extFloat = gl.getExtension('EXT_color_buffer_float');
  const extHalfFloat = gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');

  if (extFloat) {
    if (testRenderTargetFormat(gl, gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT)) {
      return {
        internalFormat: gl.R11F_G11F_B10F,
        format: gl.RGB,
        type: gl.HALF_FLOAT,
        isHdr: true,
        label: 'R11F_G11F_B10F',
      };
    }
  }

  if (extFloat || extHalfFloat) {
    if (testRenderTargetFormat(gl, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT)) {
      return {
        internalFormat: gl.RGBA16F,
        format: gl.RGBA,
        type: gl.HALF_FLOAT,
        isHdr: true,
        label: 'RGBA16F',
      };
    }
  }

  return {
    internalFormat: gl.RGBA8,
    format: gl.RGBA,
    type: gl.UNSIGNED_BYTE,
    isHdr: false,
    label: 'RGBA8',
  };
}

export function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    console.error('[WEBGL2] Shader compile error:', info);
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function createProgram(
  gl: WebGL2RenderingContext,
  vsSource: string,
  fsSource: string
): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog);
    console.error('[WEBGL2] Program link error:', info);
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export interface AnisoInfo {
  ext: EXT_texture_filter_anisotropic | null;
  maxAniso: number;
}

export function queryAnisotropicExtension(gl: WebGL2RenderingContext): AnisoInfo {
  const ext =
    gl.getExtension('EXT_texture_filter_anisotropic') ||
    gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
    gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  if (!ext) return { ext: null, maxAniso: 1 };
  const max = Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4);
  return { ext, maxAniso: max };
}

/**
 * Uploads an HTMLImageElement or HTMLCanvasElement to a WebGL2 texture with
 * hardware trilinear mipmapping + anisotropic filtering (zero shimmer on rotated sprites).
 */
export function uploadMipmappedTexture(
  gl: WebGL2RenderingContext,
  source: TexImageSource,
  aniso: AnisoInfo
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;

  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);

  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  if (aniso.ext && aniso.maxAniso > 1) {
    gl.texParameterf(gl.TEXTURE_2D, aniso.ext.TEXTURE_MAX_ANISOTROPY_EXT, aniso.maxAniso);
  }
  return tex;
}

/**
 * Allocates an immutable mipmapped RGBA8 TEXTURE_2D_ARRAY (size x size x layers)
 * pre-filled with a safe default RGBA pixel across all slices so async streaming
 * never samples uninitialized VRAM.
 */
export function createTexture2DArray(
  gl: WebGL2RenderingContext,
  size: number,
  layers: number,
  aniso: AnisoInfo,
  defaultPixel: readonly [number, number, number, number]
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;

  const mipLevels = Math.max(1, Math.floor(Math.log2(size)) + 1);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, mipLevels, gl.RGBA8, size, size, layers);

  // Fill every slice with the default pixel once on init
  const sliceBytes = new Uint8Array(size * size * 4);
  const [r, g, b, a] = defaultPixel;
  if (r !== 0 || g !== 0 || b !== 0 || a !== 0) {
    for (let i = 0; i < sliceBytes.length; i += 4) {
      sliceBytes[i] = r;
      sliceBytes[i + 1] = g;
      sliceBytes[i + 2] = b;
      sliceBytes[i + 3] = a;
    }
  }
  for (let layer = 0; layer < layers; layer++) {
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      layer,
      size,
      size,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      sliceBytes
    );
  }

  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  if (aniso.ext && aniso.maxAniso > 1) {
    gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.ext.TEXTURE_MAX_ANISOTROPY_EXT, aniso.maxAniso);
  }

  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  return tex;
}

/**
 * Uploads an HTMLImageElement into a single slice of a TEXTURE_2D_ARRAY.
 * Resizes through the caller's reusable scratch canvas if source dimensions != size.
 * Caller is responsible for calling gl.generateMipmap(gl.TEXTURE_2D_ARRAY) once after batching uploads.
 */
export function uploadTexture2DArrayLayer(
  gl: WebGL2RenderingContext,
  tex: WebGLTexture,
  layerIndex: number,
  size: number,
  source: HTMLImageElement,
  scratchCanvas: HTMLCanvasElement,
  scratchCtx: CanvasRenderingContext2D | null
): void {
  let uploadSource: TexImageSource = source;
  if (source.naturalWidth !== size || source.naturalHeight !== size) {
    if (!scratchCtx) return;
    if (scratchCanvas.width !== size) scratchCanvas.width = size;
    if (scratchCanvas.height !== size) scratchCanvas.height = size;
    scratchCtx.clearRect(0, 0, size, size);
    scratchCtx.imageSmoothingEnabled = true;
    scratchCtx.imageSmoothingQuality = 'high';
    scratchCtx.drawImage(source, 0, 0, size, size);
    uploadSource = scratchCanvas;
  }

  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
  gl.texSubImage3D(
    gl.TEXTURE_2D_ARRAY,
    0,
    0,
    0,
    layerIndex,
    size,
    size,
    1,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    uploadSource
  );
}

/**
 * Uploads a power-of-two seamless tile (e.g. cosmic nebula) with REPEAT wrapping.
 */
export function uploadRepeatingTexture(
  gl: WebGL2RenderingContext,
  source: TexImageSource
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;

  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);

  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}

/**
 * Creates a 1x1 neutral flat normal texture (128, 128, 255, 255) used as a safe fallback
 * while async normal map PNGs finish loading or for procedural EnvObjects.
 */
export function createNeutralNormalTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const pixel = new Uint8Array([128, 128, 255, 255]);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return tex;
}

/**
 * Creates a centered unit quad VAO covering [-0.5, 0.5] x [-0.5, 0.5] with UVs [0, 1] x [0, 1].
 */
export function createUnitQuadVAO(gl: WebGL2RenderingContext): {
  vao: WebGLVertexArrayObject | null;
  vbo: WebGLBuffer | null;
} {
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  if (!vao || !vbo) return { vao: null, vbo: null };

  // x, y, u, v (two triangles forming a centered square)
  const verts = new Float32Array([
    -0.5, -0.5, 0.0, 0.0,
     0.5, -0.5, 1.0, 0.0,
    -0.5,  0.5, 0.0, 1.0,
    -0.5,  0.5, 0.0, 1.0,
     0.5, -0.5, 1.0, 0.0,
     0.5,  0.5, 1.0, 1.0,
  ]);

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

  // location 0: vec2 a_pos
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
  // location 1: vec2 a_uv
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

  gl.bindVertexArray(null);
  return { vao, vbo };
}

export function parseHexRGB(hex: string, fallback: [number, number, number] = [0.02, 0.03, 0.07]): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  }
  return fallback;
}
