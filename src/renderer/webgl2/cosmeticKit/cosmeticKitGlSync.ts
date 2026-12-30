// src/renderer/webgl2/cosmeticKit/cosmeticKitGlSync.ts
// Per-WebGL2-context RGBA16F/RGBA32F DataTexture upload and lifecycle management for Cosmetic Kit LUTs.
import { COSMETIC_LUT_WIDTH, type SPACosmeticKit } from './cosmeticKitTypes';
import { buildCosmeticKitGpuRecord, draftKitSignature, writeLutRow } from './cosmeticKitPacker';
import { getPackedCosmeticLutSnapshot } from './cosmeticKitRegistry';

export interface CosmeticKitLutGlState {
  tex: WebGLTexture | null;
  uploadedRevision: number;
  uploadedDraftSig: string;
  rows: number;
  draftRow: number;
}

export function createCosmeticKitLutGlState(): CosmeticKitLutGlState {
  return {
    tex: null,
    uploadedRevision: -1,
    uploadedDraftSig: '',
    rows: 0,
    draftRow: 0,
  };
}

function uploadFloatLutTexture(
  gl: WebGL2RenderingContext,
  tex: WebGLTexture,
  data: Float32Array,
  rows: number
): void {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA16F,
    COSMETIC_LUT_WIDTH,
    rows,
    0,
    gl.RGBA,
    gl.FLOAT,
    data
  );
  if (gl.getError() !== gl.NO_ERROR) {
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA32F,
      COSMETIC_LUT_WIDTH,
      rows,
      0,
      gl.RGBA,
      gl.FLOAT,
      data
    );
  }
}

export function syncCosmeticKitLutTexture(
  gl: WebGL2RenderingContext,
  state: CosmeticKitLutGlState,
  draftKit?: Partial<SPACosmeticKit> | null
): WebGLTexture | null {
  const { data: packedLutData, rows: packedLutRows, revision: lutRevision } =
    getPackedCosmeticLutSnapshot();
  const sig = draftKitSignature(draftKit);
  if (
    state.tex &&
    state.uploadedRevision === lutRevision &&
    state.uploadedDraftSig === sig
  ) {
    return state.tex;
  }

  if (!state.tex) {
    state.tex = gl.createTexture();
    if (!state.tex) return null;
  }

  if (draftKit) {
    const totalRows = packedLutRows + 1;
    const combined = new Float32Array(COSMETIC_LUT_WIDTH * totalRows * 4);
    combined.set(packedLutData, 0);
    const draftRec = buildCosmeticKitGpuRecord(draftKit, packedLutRows);
    writeLutRow(combined, packedLutRows, draftRec);
    uploadFloatLutTexture(gl, state.tex, combined, totalRows);
    state.rows = totalRows;
    state.draftRow = packedLutRows;
  } else {
    uploadFloatLutTexture(gl, state.tex, packedLutData, packedLutRows);
    state.rows = packedLutRows;
    state.draftRow = 0;
  }

  state.uploadedRevision = lutRevision;
  state.uploadedDraftSig = sig;
  return state.tex;
}

export function destroyCosmeticKitLutGlState(
  gl: WebGL2RenderingContext,
  state: CosmeticKitLutGlState
): void {
  if (state.tex) {
    gl.deleteTexture(state.tex);
    state.tex = null;
  }
  state.uploadedRevision = -1;
  state.uploadedDraftSig = '';
  state.rows = 0;
  state.draftRow = 0;
}
