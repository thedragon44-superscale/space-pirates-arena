// src/renderer/webgl2/gltfLoader.ts
// Lightweight zero-dependency binary glTF 2.0 (.glb) parser and per-hull GPU mesh registry.
// Extracts positions, normals, UVs, indices, baked static node transforms, and embedded
// PBR baseColor/ORM/normal/emissive textures for incremental 3D hull rollout.

import { AnisoInfo, uploadMipmappedTexture } from './glUtils';

const GLB_MAGIC = 0x46546c67; // 'glTF'
const GLB_VERSION = 2;
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_BIN = 0x004e4942; // 'BIN\0'

const COMP_BYTE = 5120;
const COMP_UNSIGNED_BYTE = 5121;
const COMP_SHORT = 5122;
const COMP_UNSIGNED_SHORT = 5123;
const COMP_UNSIGNED_INT = 5125;
const COMP_FLOAT = 5126;

const TYPE_COMPONENT_COUNT: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

interface GltfBufferView {
  buffer?: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  normalized?: boolean;
  count: number;
  type: string;
}

interface GltfTextureInfo {
  index: number;
}

interface GltfMaterial {
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    metallicFactor?: number;
    roughnessFactor?: number;
    baseColorTexture?: GltfTextureInfo;
    metallicRoughnessTexture?: GltfTextureInfo;
  };
  normalTexture?: GltfTextureInfo;
  occlusionTexture?: GltfTextureInfo;
  emissiveTexture?: GltfTextureInfo;
  emissiveFactor?: number[];
}

interface GltfPrimitive {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
}

interface GltfMesh {
  name?: string;
  primitives: GltfPrimitive[];
}

interface GltfNode {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}

interface GltfImage {
  bufferView?: number;
  mimeType?: string;
  uri?: string;
}

interface GltfTexture {
  source?: number;
}

interface GltfScene {
  nodes?: number[];
}

interface GltfDocument {
  scene?: number;
  scenes?: GltfScene[];
  nodes?: GltfNode[];
  meshes?: GltfMesh[];
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  materials?: GltfMaterial[];
  textures?: GltfTexture[];
  images?: GltfImage[];
  extensionsRequired?: string[];
}

export interface GlbEmbeddedImage {
  bytes: Uint8Array;
  mimeType: string;
}

export interface GlbMaterialData {
  baseColorFactor: [number, number, number, number];
  metallicFactor: number;
  roughnessFactor: number;
  emissiveFactor: [number, number, number];
  baseColorImage?: GlbEmbeddedImage;
  ormImage?: GlbEmbeddedImage;
  normalImage?: GlbEmbeddedImage;
  emissiveImage?: GlbEmbeddedImage;
}

export interface GlbSubmeshData {
  /** Interleaved float32 vertices: [px, py, pz, nx, ny, nz, u, v] (8 floats / 32 bytes per vertex). */
  vertices: Float32Array;
  vertexCount: number;
  indices: Uint16Array | Uint32Array;
  material: GlbMaterialData;
}

export interface GlbParsedModel {
  submeshes: GlbSubmeshData[];
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  center: [number, number, number];
  maxExtent: number;
}

export interface GlbGpuSubmesh {
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  indexCount: number;
  indexType: number; // gl.UNSIGNED_SHORT | gl.UNSIGNED_INT
  baseColorFactor: [number, number, number, number];
  metallicFactor: number;
  roughnessFactor: number;
  emissiveFactor: [number, number, number];
  baseColorTex: WebGLTexture | null;
  ormTex: WebGLTexture | null;
  normalTex: WebGLTexture | null;
  emissiveTex: WebGLTexture | null;
  ownsBaseColorTex: boolean;
  ownsOrmTex: boolean;
  ownsNormalTex: boolean;
  ownsEmissiveTex: boolean;
}

export interface GlbGpuMesh {
  unitType: string;
  submeshes: GlbGpuSubmesh[];
  center: [number, number, number];
  /** Scale multiplier that normalizes the model's largest extent to 1.0 unit. */
  normScale: number;
  disposed: boolean;
}

function componentByteSize(componentType: number): number {
  switch (componentType) {
    case COMP_BYTE:
    case COMP_UNSIGNED_BYTE:
      return 1;
    case COMP_SHORT:
    case COMP_UNSIGNED_SHORT:
      return 2;
    case COMP_UNSIGNED_INT:
    case COMP_FLOAT:
      return 4;
    default:
      return 4;
  }
}

function readComponent(view: DataView, byteOffset: number, componentType: number, normalized: boolean): number {
  switch (componentType) {
    case COMP_FLOAT:
      return view.getFloat32(byteOffset, true);
    case COMP_UNSIGNED_BYTE: {
      const v = view.getUint8(byteOffset);
      return normalized ? v / 255 : v;
    }
    case COMP_BYTE: {
      const v = view.getInt8(byteOffset);
      return normalized ? Math.max(-1, v / 127) : v;
    }
    case COMP_UNSIGNED_SHORT: {
      const v = view.getUint16(byteOffset, true);
      return normalized ? v / 65535 : v;
    }
    case COMP_SHORT: {
      const v = view.getInt16(byteOffset, true);
      return normalized ? Math.max(-1, v / 32767) : v;
    }
    case COMP_UNSIGNED_INT:
      return view.getUint32(byteOffset, true);
    default:
      return 0;
  }
}

function readAccessorAsFloat32(
  doc: GltfDocument,
  binView: DataView | null,
  accessorIdx: number
): Float32Array | null {
  const acc = doc.accessors?.[accessorIdx];
  if (!acc || acc.bufferView === undefined || !binView) return null;
  const bv = doc.bufferViews?.[acc.bufferView];
  if (!bv) return null;

  const numComp = TYPE_COMPONENT_COUNT[acc.type] ?? 1;
  const compSize = componentByteSize(acc.componentType);
  const elemSize = numComp * compSize;
  const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : elemSize;
  const baseOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const normalized = Boolean(acc.normalized);

  const out = new Float32Array(acc.count * numComp);
  for (let i = 0; i < acc.count; i++) {
    const elemOff = baseOffset + i * stride;
    const outOff = i * numComp;
    for (let c = 0; c < numComp; c++) {
      out[outOff + c] = readComponent(binView, elemOff + c * compSize, acc.componentType, normalized);
    }
  }
  return out;
}

function readIndices(
  doc: GltfDocument,
  binView: DataView | null,
  accessorIdx: number | undefined,
  vertexCount: number
): Uint16Array | Uint32Array {
  if (accessorIdx === undefined || !binView) {
    if (vertexCount <= 65535) {
      const seq = new Uint16Array(vertexCount);
      for (let i = 0; i < vertexCount; i++) seq[i] = i;
      return seq;
    }
    const seq = new Uint32Array(vertexCount);
    for (let i = 0; i < vertexCount; i++) seq[i] = i;
    return seq;
  }

  const acc = doc.accessors?.[accessorIdx];
  if (!acc || acc.bufferView === undefined) {
    return new Uint16Array(0);
  }
  const bv = doc.bufferViews?.[acc.bufferView];
  if (!bv) return new Uint16Array(0);

  const compSize = componentByteSize(acc.componentType);
  const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : compSize;
  const baseOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);

  const useUint32 = acc.componentType === COMP_UNSIGNED_INT || vertexCount > 65535;
  const out = useUint32 ? new Uint32Array(acc.count) : new Uint16Array(acc.count);
  for (let i = 0; i < acc.count; i++) {
    out[i] = readComponent(binView, baseOffset + i * stride, acc.componentType, false);
  }
  return out;
}

function mat4Identity(): Float32Array {
  const m = new Float32Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function composeNodeMatrix(node: GltfNode): Float32Array {
  if (node.matrix && node.matrix.length === 16) {
    return new Float32Array(node.matrix);
  }
  const t = node.translation ?? [0, 0, 0];
  const r = node.rotation ?? [0, 0, 0, 1];
  const s = node.scale ?? [1, 1, 1];

  const x = r[0];
  const y = r[1];
  const z = r[2];
  const w = r[3];
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;

  const m = new Float32Array(16);
  m[0] = (1 - (yy + zz)) * s[0];
  m[1] = (xy + wz) * s[0];
  m[2] = (xz - wy) * s[0];
  m[3] = 0;

  m[4] = (xy - wz) * s[1];
  m[5] = (1 - (xx + zz)) * s[1];
  m[6] = (yz + wx) * s[1];
  m[7] = 0;

  m[8] = (xz + wy) * s[2];
  m[9] = (yz - wx) * s[2];
  m[10] = (1 - (xx + yy)) * s[2];
  m[11] = 0;

  m[12] = t[0];
  m[13] = t[1];
  m[14] = t[2];
  m[15] = 1;
  return m;
}

function extractImage(
  doc: GltfDocument,
  binBytes: Uint8Array | null,
  texInfo: GltfTextureInfo | undefined
): GlbEmbeddedImage | undefined {
  if (!texInfo) return undefined;
  const tex = doc.textures?.[texInfo.index];
  if (!tex || tex.source === undefined) return undefined;
  const img = doc.images?.[tex.source];
  if (!img) return undefined;

  if (img.bufferView !== undefined && binBytes) {
    const bv = doc.bufferViews?.[img.bufferView];
    if (!bv) return undefined;
    const start = bv.byteOffset ?? 0;
    const end = start + bv.byteLength;
    if (end > binBytes.byteLength) return undefined;
    return {
      bytes: binBytes.slice(start, end),
      mimeType: img.mimeType || 'image/png',
    };
  }

  if (img.uri && img.uri.startsWith('data:')) {
    const comma = img.uri.indexOf(',');
    if (comma > 0) {
      const header = img.uri.slice(5, comma);
      const mimeType = header.split(';')[0] || 'image/png';
      const b64 = img.uri.slice(comma + 1);
      try {
        const raw = atob(b64);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        return { bytes, mimeType };
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function generateSmoothNormals(positions: Float32Array, indices: Uint16Array | Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;

    const e1x = positions[i1] - positions[i0];
    const e1y = positions[i1 + 1] - positions[i0 + 1];
    const e1z = positions[i1 + 2] - positions[i0 + 2];

    const e2x = positions[i2] - positions[i0];
    const e2y = positions[i2 + 1] - positions[i0 + 1];
    const e2z = positions[i2 + 2] - positions[i0 + 2];

    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;

    normals[i0] += nx;
    normals[i0 + 1] += ny;
    normals[i0 + 2] += nz;
    normals[i1] += nx;
    normals[i1 + 1] += ny;
    normals[i1 + 2] += nz;
    normals[i2] += nx;
    normals[i2 + 1] += ny;
    normals[i2 + 2] += nz;
  }

  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (len > 1e-6) {
      normals[i] /= len;
      normals[i + 1] /= len;
      normals[i + 2] /= len;
    } else {
      normals[i + 2] = 1;
    }
  }
  return normals;
}

/**
 * Parses a binary glTF 2.0 (.glb) ArrayBuffer into normalized submeshes and embedded PBR images.
 */
export function parseGlb(buffer: ArrayBuffer): GlbParsedModel {
  if (buffer.byteLength < 20) {
    throw new Error('GLB buffer too small');
  }
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const totalLength = view.getUint32(8, true);

  if (magic !== GLB_MAGIC || version !== GLB_VERSION) {
    throw new Error(`Invalid GLB header (magic=0x${magic.toString(16)}, version=${version})`);
  }

  let offset = 12;
  let jsonText = '';
  let binBytes: Uint8Array | null = null;
  let binView: DataView | null = null;
  const maxEnd = Math.min(buffer.byteLength, totalLength);

  while (offset + 8 <= maxEnd) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    offset += 8;
    if (offset + chunkLen > maxEnd) break;

    if (chunkType === CHUNK_JSON) {
      const slice = new Uint8Array(buffer, offset, chunkLen);
      jsonText = new TextDecoder('utf-8').decode(slice);
    } else if (chunkType === CHUNK_BIN) {
      binBytes = new Uint8Array(buffer, offset, chunkLen);
      binView = new DataView(buffer, offset, chunkLen);
    }
    offset += chunkLen;
  }

  if (!jsonText) {
    throw new Error('GLB missing JSON chunk');
  }

  const doc = JSON.parse(jsonText) as GltfDocument;
  if (doc.extensionsRequired?.includes('KHR_draco_mesh_compression')) {
    throw new Error('Draco-compressed GLB is not supported by lightweight parser');
  }

  const submeshes: GlbSubmeshData[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  const extractMeshWithMatrix = (meshIdx: number, worldMat: Float32Array) => {
    const mesh = doc.meshes?.[meshIdx];
    if (!mesh) return;

    for (let p = 0; p < mesh.primitives.length; p++) {
      const prim = mesh.primitives[p];
      // Default mode 4 = TRIANGLES; skip non-triangle primitives
      if (prim.mode !== undefined && prim.mode !== 4) continue;
      if (prim.attributes.POSITION === undefined) continue;

      const rawPos = readAccessorAsFloat32(doc, binView, prim.attributes.POSITION);
      if (!rawPos || rawPos.length < 9) continue;

      const vertexCount = Math.floor(rawPos.length / 3);
      const indices = readIndices(doc, binView, prim.indices, vertexCount);
      if (indices.length < 3) continue;

      const rawNorm =
        prim.attributes.NORMAL !== undefined
          ? readAccessorAsFloat32(doc, binView, prim.attributes.NORMAL)
          : null;
      const rawUv =
        prim.attributes.TEXCOORD_0 !== undefined
          ? readAccessorAsFloat32(doc, binView, prim.attributes.TEXCOORD_0)
          : null;

      // Bake node worldMat into positions so multi-node ship meshes render as one unit
      const bakedPos = new Float32Array(vertexCount * 3);
      for (let i = 0; i < vertexCount; i++) {
        const px = rawPos[i * 3];
        const py = rawPos[i * 3 + 1];
        const pz = rawPos[i * 3 + 2];
        const wx = worldMat[0] * px + worldMat[4] * py + worldMat[8] * pz + worldMat[12];
        const wy = worldMat[1] * px + worldMat[5] * py + worldMat[9] * pz + worldMat[13];
        const wz = worldMat[2] * px + worldMat[6] * py + worldMat[10] * pz + worldMat[14];
        bakedPos[i * 3] = wx;
        bakedPos[i * 3 + 1] = wy;
        bakedPos[i * 3 + 2] = wz;
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wz < minZ) minZ = wz;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
        if (wz > maxZ) maxZ = wz;
      }

      const normals = rawNorm ? new Float32Array(vertexCount * 3) : generateSmoothNormals(bakedPos, indices);
      if (rawNorm) {
        for (let i = 0; i < vertexCount; i++) {
          const nx = rawNorm[i * 3];
          const ny = rawNorm[i * 3 + 1];
          const nz = rawNorm[i * 3 + 2];
          const wnx = worldMat[0] * nx + worldMat[4] * ny + worldMat[8] * nz;
          const wny = worldMat[1] * nx + worldMat[5] * ny + worldMat[9] * nz;
          const wnz = worldMat[2] * nx + worldMat[6] * ny + worldMat[10] * nz;
          const len = Math.hypot(wnx, wny, wnz) || 1;
          normals[i * 3] = wnx / len;
          normals[i * 3 + 1] = wny / len;
          normals[i * 3 + 2] = wnz / len;
        }
      }

      // Pack interleaved [px, py, pz, nx, ny, nz, u, v]
      const vertices = new Float32Array(vertexCount * 8);
      for (let i = 0; i < vertexCount; i++) {
        const vo = i * 8;
        vertices[vo] = bakedPos[i * 3];
        vertices[vo + 1] = bakedPos[i * 3 + 1];
        vertices[vo + 2] = bakedPos[i * 3 + 2];
        vertices[vo + 3] = normals[i * 3];
        vertices[vo + 4] = normals[i * 3 + 1];
        vertices[vo + 5] = normals[i * 3 + 2];
        vertices[vo + 6] = rawUv ? rawUv[i * 2] : 0;
        vertices[vo + 7] = rawUv ? rawUv[i * 2 + 1] : 0;
      }

      const matDef = prim.material !== undefined ? doc.materials?.[prim.material] : undefined;
      const pbr = matDef?.pbrMetallicRoughness;
      const bc = pbr?.baseColorFactor;
      const ef = matDef?.emissiveFactor;

      const material: GlbMaterialData = {
        baseColorFactor: [
          bc?.[0] ?? 1,
          bc?.[1] ?? 1,
          bc?.[2] ?? 1,
          bc?.[3] ?? 1,
        ],
        metallicFactor: pbr?.metallicFactor ?? 0.55,
        roughnessFactor: pbr?.roughnessFactor ?? 0.42,
        emissiveFactor: [ef?.[0] ?? 0, ef?.[1] ?? 0, ef?.[2] ?? 0],
        baseColorImage: extractImage(doc, binBytes, pbr?.baseColorTexture),
        ormImage: extractImage(doc, binBytes, pbr?.metallicRoughnessTexture),
        normalImage: extractImage(doc, binBytes, matDef?.normalTexture),
        emissiveImage: extractImage(doc, binBytes, matDef?.emissiveTexture),
      };

      submeshes.push({ vertices, vertexCount, indices, material });
    }
  };

  const traverseNode = (nodeIdx: number, parentMat: Float32Array) => {
    const node = doc.nodes?.[nodeIdx];
    if (!node) return;
    const localMat = composeNodeMatrix(node);
    const worldMat = mat4Multiply(parentMat, localMat);
    if (node.mesh !== undefined) {
      extractMeshWithMatrix(node.mesh, worldMat);
    }
    if (node.children) {
      for (let i = 0; i < node.children.length; i++) {
        traverseNode(node.children[i], worldMat);
      }
    }
  };

  const rootScene = doc.scenes?.[doc.scene ?? 0];
  if (rootScene?.nodes && rootScene.nodes.length > 0) {
    const id = mat4Identity();
    for (let i = 0; i < rootScene.nodes.length; i++) {
      traverseNode(rootScene.nodes[i], id);
    }
  } else if (doc.meshes && doc.meshes.length > 0) {
    const id = mat4Identity();
    for (let m = 0; m < doc.meshes.length; m++) {
      extractMeshWithMatrix(m, id);
    }
  }

  if (submeshes.length === 0 || !Number.isFinite(minX)) {
    throw new Error('GLB contained no renderable triangle primitives');
  }

  const center: [number, number, number] = [
    (minX + maxX) * 0.5,
    (minY + maxY) * 0.5,
    (minZ + maxZ) * 0.5,
  ];
  const maxExtent = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.0001);

  return {
    submeshes,
    boundsMin: [minX, minY, minZ],
    boundsMax: [maxX, maxY, maxZ],
    center,
    maxExtent,
  };
}

function createSolidTexture(
  gl: WebGL2RenderingContext,
  rgba: [number, number, number, number]
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array(rgba)
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

async function decodeEmbeddedImage(
  img: GlbEmbeddedImage
): Promise<ImageBitmap | HTMLImageElement | null> {
  try {
    const copy = new Uint8Array(img.bytes.byteLength);
    copy.set(img.bytes);
    const blob = new Blob([copy.buffer], { type: img.mimeType });
    if (typeof createImageBitmap === 'function') {
      return await createImageBitmap(blob);
    }
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

export interface GlbFallbackTextures {
  white: WebGLTexture | null;
  orm: WebGLTexture | null;
  normal: WebGLTexture | null;
  black: WebGLTexture | null;
}

export function createGlbFallbackTextures(gl: WebGL2RenderingContext): GlbFallbackTextures {
  return {
    white: createSolidTexture(gl, [255, 255, 255, 255]),
    orm: createSolidTexture(gl, [255, 255, 255, 255]),
    normal: createSolidTexture(gl, [128, 128, 255, 255]),
    black: createSolidTexture(gl, [0, 0, 0, 255]),
  };
}

export function destroyGlbFallbackTextures(
  gl: WebGL2RenderingContext,
  fb: GlbFallbackTextures
): void {
  if (fb.white) gl.deleteTexture(fb.white);
  if (fb.orm) gl.deleteTexture(fb.orm);
  if (fb.normal) gl.deleteTexture(fb.normal);
  if (fb.black) gl.deleteTexture(fb.black);
  fb.white = null;
  fb.orm = null;
  fb.normal = null;
  fb.black = null;
}

/**
 * Uploads a parsed .glb model to WebGL2 buffers immediately with safe 1x1 fallback textures,
 * then streams any embedded PBR images asynchronously onto GPU mipmapped textures.
 */
export function uploadGlbToGpu(
  gl: WebGL2RenderingContext,
  parsed: GlbParsedModel,
  unitType: string,
  aniso: AnisoInfo,
  fallbacks: GlbFallbackTextures
): GlbGpuMesh {
  const gpuSubmeshes: GlbGpuSubmesh[] = [];
  const mesh: GlbGpuMesh = {
    unitType,
    submeshes: gpuSubmeshes,
    center: parsed.center,
    normScale: 1 / Math.max(0.0001, parsed.maxExtent),
    disposed: false,
  };

  for (let i = 0; i < parsed.submeshes.length; i++) {
    const sm = parsed.submeshes[i];
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vbo || !ibo) {
      if (vbo) gl.deleteBuffer(vbo);
      if (ibo) gl.deleteBuffer(ibo);
      continue;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, sm.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sm.indices, gl.STATIC_DRAW);

    const gpuSub: GlbGpuSubmesh = {
      vbo,
      ibo,
      indexCount: sm.indices.length,
      indexType: sm.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      baseColorFactor: sm.material.baseColorFactor,
      metallicFactor: sm.material.metallicFactor,
      roughnessFactor: sm.material.roughnessFactor,
      emissiveFactor: sm.material.emissiveFactor,
      baseColorTex: fallbacks.white,
      ormTex: fallbacks.orm,
      normalTex: fallbacks.normal,
      emissiveTex: fallbacks.white,
      ownsBaseColorTex: false,
      ownsOrmTex: false,
      ownsNormalTex: false,
      ownsEmissiveTex: false,
    };
    gpuSubmeshes.push(gpuSub);

    const streamSlot = (
      embedded: GlbEmbeddedImage | undefined,
      slot: 'baseColor' | 'orm' | 'normal' | 'emissive'
    ) => {
      if (!embedded) return;
      void decodeEmbeddedImage(embedded).then((decoded) => {
        if (!decoded) return;
        if (mesh.disposed || gl.isContextLost()) {
          if ('close' in decoded && typeof decoded.close === 'function') decoded.close();
          return;
        }
        const tex = uploadMipmappedTexture(gl, decoded as TexImageSource, aniso);
        if ('close' in decoded && typeof decoded.close === 'function') decoded.close();
        if (!tex) return;

        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.bindTexture(gl.TEXTURE_2D, null);

        if (slot === 'baseColor') {
          gpuSub.baseColorTex = tex;
          gpuSub.ownsBaseColorTex = true;
        } else if (slot === 'orm') {
          gpuSub.ormTex = tex;
          gpuSub.ownsOrmTex = true;
        } else if (slot === 'normal') {
          gpuSub.normalTex = tex;
          gpuSub.ownsNormalTex = true;
        } else {
          gpuSub.emissiveTex = tex;
          gpuSub.ownsEmissiveTex = true;
        }
      });
    };

    streamSlot(sm.material.baseColorImage, 'baseColor');
    streamSlot(sm.material.ormImage, 'orm');
    streamSlot(sm.material.normalImage, 'normal');
    streamSlot(sm.material.emissiveImage, 'emissive');
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  return mesh;
}

export function destroyGlbGpuMesh(gl: WebGL2RenderingContext, mesh: GlbGpuMesh): void {
  mesh.disposed = true;
  for (let i = 0; i < mesh.submeshes.length; i++) {
    const sm = mesh.submeshes[i];
    gl.deleteBuffer(sm.vbo);
    gl.deleteBuffer(sm.ibo);
    if (sm.ownsBaseColorTex && sm.baseColorTex) gl.deleteTexture(sm.baseColorTex);
    if (sm.ownsOrmTex && sm.ormTex) gl.deleteTexture(sm.ormTex);
    if (sm.ownsNormalTex && sm.normalTex) gl.deleteTexture(sm.normalTex);
    if (sm.ownsEmissiveTex && sm.emissiveTex) gl.deleteTexture(sm.emissiveTex);
  }
  mesh.submeshes.length = 0;
}

// --- Global opt-in per-hull .glb URL registry for incremental 3D rollout ---
const registeredHullGlbUrls = new Map<string, string>();
let registryGeneration = 0;

/**
 * Registers an optional .glb model URL for a given unitType (e.g. 'flagship').
 * Any unitType without a registered .glb (or while loading) seamlessly falls back to 2.5D ShipBatcher.
 */
export function registerHullGlbUrl(unitType: string, url: string): void {
  if (!unitType || !url) return;
  if (registeredHullGlbUrls.get(unitType) === url) return;
  registeredHullGlbUrls.set(unitType, url);
  registryGeneration++;
}

export function unregisterHullGlbUrl(unitType: string): void {
  if (registeredHullGlbUrls.delete(unitType)) {
    registryGeneration++;
  }
}

export function getRegisteredHullGlbCount(): number {
  return registeredHullGlbUrls.size;
}

/**
 * Per-WebGL2-context cache that lazily fetches registered .glb hulls and exposes zero-GC lookups.
 */
export class GlbMeshCache {
  private gl: WebGL2RenderingContext | null = null;
  private aniso: AnisoInfo = { ext: null, maxAniso: 1 };
  private fallbacks: GlbFallbackTextures = { white: null, orm: null, normal: null, black: null };
  private readonly meshes = new Map<string, GlbGpuMesh>();
  private readonly loadingUrls = new Map<string, string>();
  private syncedGen = -1;
  private disposed = false;

  public init(gl: WebGL2RenderingContext, aniso: AnisoInfo): void {
    this.gl = gl;
    this.aniso = aniso;
    this.disposed = false;
    this.fallbacks = createGlbFallbackTextures(gl);
    this.syncedGen = -1;
    this.syncRegistry();
  }

  public syncRegistry(): void {
    if (!this.gl || this.disposed) return;
    if (this.syncedGen === registryGeneration) return;
    this.syncedGen = registryGeneration;

    // Remove unregistered hulls (both loaded meshes and in-flight loading entries)
    for (const [unitType, mesh] of this.meshes) {
      if (!registeredHullGlbUrls.has(unitType)) {
        destroyGlbGpuMesh(this.gl, mesh);
        this.meshes.delete(unitType);
      }
    }
    for (const unitType of Array.from(this.loadingUrls.keys())) {
      if (!registeredHullGlbUrls.has(unitType)) {
        this.loadingUrls.delete(unitType);
      }
    }

    // Kick off async fetch for newly registered hulls
    for (const [unitType, url] of registeredHullGlbUrls) {
      if (this.loadingUrls.get(unitType) === url) continue;
      this.loadingUrls.set(unitType, url);
      void this.loadHull(unitType, url);
    }
  }

  private async loadHull(unitType: string, url: string): Promise<void> {
    let loaded = false;
    try {
      const resp = await fetch(url);
      if (!resp.ok) {
        console.warn(`[WEBGL2 3D] Failed to fetch .glb for "${unitType}" (${resp.status}): ${url}`);
        return;
      }
      const buf = await resp.arrayBuffer();
      if (this.disposed || !this.gl || this.gl.isContextLost()) return;
      if (registeredHullGlbUrls.get(unitType) !== url) return;

      const parsed = parseGlb(buf);
      const existing = this.meshes.get(unitType);
      if (existing) {
        destroyGlbGpuMesh(this.gl, existing);
      }
      const gpuMesh = uploadGlbToGpu(this.gl, parsed, unitType, this.aniso, this.fallbacks);
      this.meshes.set(unitType, gpuMesh);
      loaded = true;
    } catch (err) {
      console.warn(`[WEBGL2 3D] Could not load .glb for "${unitType}" (falling back to 2.5D):`, err);
    } finally {
      if (!loaded && this.loadingUrls.get(unitType) === url) {
        this.loadingUrls.delete(unitType);
      }
    }
  }

  public hasAnyReady(): boolean {
    if (this.syncedGen !== registryGeneration) {
      this.syncRegistry();
    }
    return this.meshes.size > 0;
  }

  public getMesh(unitType: string): GlbGpuMesh | null {
    if (this.syncedGen !== registryGeneration) {
      this.syncRegistry();
    }
    return this.meshes.get(unitType) ?? null;
  }

  public destroy(gl: WebGL2RenderingContext): void {
    this.disposed = true;
    for (const mesh of this.meshes.values()) {
      destroyGlbGpuMesh(gl, mesh);
    }
    this.meshes.clear();
    this.loadingUrls.clear();
    destroyGlbFallbackTextures(gl, this.fallbacks);
    this.gl = null;
  }
}
