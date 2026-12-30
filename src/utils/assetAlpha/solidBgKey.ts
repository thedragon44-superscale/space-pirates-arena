// src/utils/assetAlpha/solidBgKey.ts
import { clamp } from '../colorUtils';
import {
  ALPHA_TRIM_THRESHOLD,
  type InteriorPocketCleanupOptions,
  type NormalizedPoint,
  type RGBColor,
  type SolidBgKeyOptions,
  type SolidKeyScope,
  cloneImageData,
} from './assetAlphaTypes';

/**
 * Samples the 4 image corners and picks the dominant/consensus background RGB.
 * Resilient if 1 corner happens to overlap foreground artwork.
 */
export function sampleCornerBackgroundColor(imageData: ImageData): RGBColor {
  const { width, height, data } = imageData;
  if (width <= 0 || height <= 0) return [255, 255, 255];

  const insetX = width > 4 ? 1 : 0;
  const insetY = height > 4 ? 1 : 0;
  const coords: Array<[number, number]> = [
    [insetX, insetY],
    [width - 1 - insetX, insetY],
    [insetX, height - 1 - insetY],
    [width - 1 - insetX, height - 1 - insetY],
  ];

  const samples: RGBColor[] = [];
  for (const [x, y] of coords) {
    const off = (y * width + x) * 4;
    if (data[off + 3] > ALPHA_TRIM_THRESHOLD) {
      samples.push([data[off], data[off + 1], data[off + 2]]);
    }
  }

  if (samples.length === 0) return [255, 255, 255];
  if (samples.length === 1) return samples[0];

  // Choose the sample with the smallest sum of distances to all other corner samples (medoid)
  let bestIdx = 0;
  let bestDistSum = Number.POSITIVE_INFINITY;
  for (let i = 0; i < samples.length; i++) {
    let distSum = 0;
    for (let j = 0; j < samples.length; j++) {
      if (i === j) continue;
      const dr = samples[i][0] - samples[j][0];
      const dg = samples[i][1] - samples[j][1];
      const db = samples[i][2] - samples[j][2];
      distSum += Math.sqrt(dr * dr + dg * dg + db * db);
    }
    if (distSum < bestDistSum) {
      bestDistSum = distSum;
      bestIdx = i;
    }
  }

  // Average corners within 20 RGB distance of the medoid for stable noise averaging
  const anchor = samples[bestIdx];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (const s of samples) {
    const dr = s[0] - anchor[0];
    const dg = s[1] - anchor[1];
    const db = s[2] - anchor[2];
    if (Math.sqrt(dr * dr + dg * dg + db * db) <= 20) {
      rSum += s[0];
      gSum += s[1];
      bSum += s[2];
      count++;
    }
  }

  return count > 0
    ? [Math.round(rSum / count), Math.round(gSum / count), Math.round(bSum / count)]
    : anchor;
}

/**
 * Returns true if an RGB color is near pure white (used to auto-enable trapped white-pocket cleanup on AI cutouts).
 */
export function isNearWhiteColor([r, g, b]: RGBColor, minChannel = 240): boolean {
  return r >= minChannel && g >= minChannel && b >= minChannel;
}

/**
 * Expands interior pure-key pockets (e.g. trapped white background between limbs/gear/struts)
 * in-place on `out` without running an outer border flood-fill.
 * Uses 8-way connectivity to measure pocket size (catching narrow diagonal gaps) and then
 * expands qualifying pockets with 4-way BFS using full `tolerance` + `feather` to clear AA rims.
 */
function runInteriorPocketPass(
  out: ImageData,
  state: Uint8Array,
  queue: Int32Array,
  keyColor: RGBColor,
  tolerance: number,
  feather: number,
  interiorTolerance: number,
  minPocketPixels: number
): void {
  const { width, height, data } = out;
  const total = width * height;
  if (total === 0) return;

  const [kr, kg, kb] = keyColor;
  const tolSq = tolerance * tolerance;
  const innerTolSq = interiorTolerance * interiorTolerance;
  const maxFeatherDist = tolerance + feather;
  const maxFeatherSq = maxFeatherDist * maxFeatherDist;

  const distSqAt = (idx: number): number => {
    const off = idx * 4;
    const dr = data[off] - kr;
    const dg = data[off + 1] - kg;
    const db = data[off + 2] - kb;
    return dr * dr + dg * dg + db * db;
  };

  const seenInner = new Uint8Array(total);
  let hasConfirmedSeeds = false;

  // Discover connected components of unvisited opaque pixels within tight `interiorTolerance` (8-way)
  for (let start = 0; start < total; start++) {
    if (state[start] !== 0 || seenInner[start]) continue;
    if (data[start * 4 + 3] <= ALPHA_TRIM_THRESHOLD) continue;
    if (distSqAt(start) > innerTolSq) continue;

    let cHead = 0;
    let cTail = 0;
    seenInner[start] = 1;
    queue[cTail++] = start;

    while (cHead < cTail) {
      const cur = queue[cHead++];
      const cx = cur % width;
      const cy = (cur - cx) / width;

      const yMin = cy > 0 ? cy - 1 : 0;
      const yMax = cy + 1 < height ? cy + 1 : height - 1;
      const xMin = cx > 0 ? cx - 1 : 0;
      const xMax = cx + 1 < width ? cx + 1 : width - 1;

      for (let ny = yMin; ny <= yMax; ny++) {
        const nRow = ny * width;
        for (let nx = xMin; nx <= xMax; nx++) {
          if (nx === cx && ny === cy) continue;
          const n = nRow + nx;
          if (state[n] !== 0 || seenInner[n]) continue;
          if (data[n * 4 + 3] <= ALPHA_TRIM_THRESHOLD) continue;
          if (distSqAt(n) <= innerTolSq) {
            seenInner[n] = 1;
            queue[cTail++] = n;
          }
        }
      }
    }

    if (cTail >= minPocketPixels) {
      hasConfirmedSeeds = true;
      for (let k = 0; k < cTail; k++) {
        const p = queue[k];
        state[p] = 3; // confirmed interior pocket seed
        data[p * 4 + 3] = 0;
      }
    }
  }

  if (!hasConfirmedSeeds) return;

  // Expand confirmed interior pocket seeds outward using full `tolerance` + `feather` (4-way BFS)
  let head = 0;
  let tail = 0;
  for (let i = 0; i < total; i++) {
    if (state[i] === 3) {
      state[i] = 1;
      queue[tail++] = i;
    }
  }

  const visitNeighbor = (idx: number) => {
    if (state[idx] === 1) return;
    const off = idx * 4;
    const origA = data[off + 3];
    // Do not leak through pre-existing transparent voids into unrelated parts of the silhouette
    if (origA <= ALPHA_TRIM_THRESHOLD) return;

    const dSq = distSqAt(idx);
    if (dSq <= tolSq) {
      state[idx] = 1;
      data[off + 3] = 0;
      queue[tail++] = idx;
    } else if (feather > 0 && dSq <= maxFeatherSq && state[idx] === 0) {
      state[idx] = 2;
      const dist = Math.sqrt(dSq);
      const ratio = clamp((dist - tolerance) / feather, 0, 1);
      data[off + 3] = Math.round(origA * ratio);
    }
  };

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) visitNeighbor(idx - 1);
    if (x + 1 < width) visitNeighbor(idx + 1);
    if (y > 0) visitNeighbor(idx - width);
    if (y + 1 < height) visitNeighbor(idx + width);
  }
}

/**
 * Removes trapped interior key-colored pockets (e.g. pure-white gaps between limbs/gear left
 * behind by AI segmentation) without touching outer already-transparent boundaries.
 */
export function removeInteriorKeyPockets(
  imageData: ImageData,
  options: InteriorPocketCleanupOptions = {}
): ImageData {
  const tolerance = clamp(options.tolerance ?? 24, 0, 80);
  const feather = clamp(options.feather ?? 4, 0, 12);
  const interiorTolerance = clamp(
    options.interiorTolerance ?? Math.min(tolerance, 12),
    0,
    tolerance
  );
  const minPocketPixels = Math.max(1, Math.round(options.minPocketPixels ?? 6));
  const keyColor: RGBColor = options.keyColor ?? [255, 255, 255];

  const out = cloneImageData(imageData);
  const total = out.width * out.height;
  if (total === 0) return out;

  const state = new Uint8Array(total);
  const queue = new Int32Array(total);
  runInteriorPocketPass(
    out,
    state,
    queue,
    keyColor,
    tolerance,
    feather,
    interiorTolerance,
    minPocketPixels
  );
  return out;
}

/**
 * Flood-removes contiguous pockets at user-clicked normalized `[u, v]` seed coordinates,
 * sampling each click's exact pixel color so even slightly shadowed limb gaps clear cleanly
 * without leaking across already-transparent voids.
 */
export function applyManualSnipSeeds(
  imageData: ImageData,
  seeds: NormalizedPoint[],
  tolerance = 24,
  feather = 4
): ImageData {
  if (!seeds || seeds.length === 0) return imageData;
  const tol = clamp(tolerance, 0, 80);
  const fth = clamp(feather, 0, 12);
  const tolSq = tol * tol;
  const maxFeatherSq = (tol + fth) * (tol + fth);

  const out = cloneImageData(imageData);
  const { width, height, data } = out;
  const total = width * height;
  if (total === 0) return out;

  const queue = new Int32Array(total);
  const visited = new Uint8Array(total);

  for (const [u, v] of seeds) {
    const sx = clamp(Math.floor(u * width), 0, width - 1);
    const sy = clamp(Math.floor(v * height), 0, height - 1);
    const startIdx = sy * width + sx;
    const startOff = startIdx * 4;
    if (data[startOff + 3] <= ALPHA_TRIM_THRESHOLD) continue;

    const kr = data[startOff];
    const kg = data[startOff + 1];
    const kb = data[startOff + 2];

    visited.fill(0);
    let head = 0;
    let tail = 0;

    visited[startIdx] = 1;
    data[startOff + 3] = 0;
    queue[tail++] = startIdx;

    const tryVisit = (idx: number) => {
      if (visited[idx]) return;
      const off = idx * 4;
      const origA = data[off + 3];
      if (origA <= ALPHA_TRIM_THRESHOLD) return;

      const dr = data[off] - kr;
      const dg = data[off + 1] - kg;
      const db = data[off + 2] - kb;
      const dSq = dr * dr + dg * dg + db * db;

      if (dSq <= tolSq) {
        visited[idx] = 1;
        data[off + 3] = 0;
        queue[tail++] = idx;
      } else if (fth > 0 && dSq <= maxFeatherSq) {
        visited[idx] = 2;
        const dist = Math.sqrt(dSq);
        const ratio = clamp((dist - tol) / fth, 0, 1);
        data[off + 3] = Math.round(origA * ratio);
      }
    };

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;

      if (x > 0) tryVisit(idx - 1);
      if (x + 1 < width) tryVisit(idx + 1);
      if (y > 0) tryVisit(idx - width);
      if (y + 1 < height) tryVisit(idx + width);
    }
  }

  return out;
}

/**
 * Mode A — Solid-BG Key (<20ms):
 * - 'smart_pockets' (default): 4-way border BFS + interior pure-key pocket discovery (8-way)
 *   expanded with full `tolerance` + `feather` so trapped pure-white background gaps between
 *   limbs/gear/struts are caught while protecting shaded off-white details and tiny eye glints.
 * - 'global': non-contiguous removal of every matching pixel anywhere in the image.
 * - 'edges_only': border-connected 4-way BFS only.
 */
export function removeSolidBackground(
  imageData: ImageData,
  options: SolidBgKeyOptions = {}
): ImageData {
  const tolerance = clamp(options.tolerance ?? 24, 0, 80);
  const feather = clamp(options.feather ?? 4, 0, 12);
  const scope: SolidKeyScope = options.scope ?? 'smart_pockets';
  const interiorTolerance = clamp(
    options.interiorTolerance ?? Math.min(tolerance, 12),
    0,
    tolerance
  );
  const minPocketPixels = Math.max(1, Math.round(options.minPocketPixels ?? 6));

  let out = cloneImageData(imageData);
  const { width, height, data } = out;
  const total = width * height;
  if (total === 0) return out;

  const keyColor: RGBColor = options.keyColor ?? sampleCornerBackgroundColor(out);
  const [kr, kg, kb] = keyColor;
  const tolSq = tolerance * tolerance;
  const maxFeatherDist = tolerance + feather;
  const maxFeatherSq = maxFeatherDist * maxFeatherDist;

  // 0 = unvisited, 1 = removed, 2 = feathered rim, 3 = confirmed interior seed
  const state = new Uint8Array(total);

  const distSqAt = (idx: number): number => {
    const off = idx * 4;
    const dr = data[off] - kr;
    const dg = data[off + 1] - kg;
    const db = data[off + 2] - kb;
    return dr * dr + dg * dg + db * db;
  };

  if (scope === 'global') {
    for (let idx = 0; idx < total; idx++) {
      const off = idx * 4;
      if (data[off + 3] <= ALPHA_TRIM_THRESHOLD || distSqAt(idx) <= tolSq) {
        state[idx] = 1;
        data[off + 3] = 0;
      }
    }

    if (feather > 0) {
      for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
          const idx = row + x;
          if (state[idx] !== 0) continue;
          const bordersRemoved =
            (x > 0 && state[idx - 1] === 1) ||
            (x + 1 < width && state[idx + 1] === 1) ||
            (y > 0 && state[idx - width] === 1) ||
            (y + 1 < height && state[idx + width] === 1);
          if (!bordersRemoved) continue;

          const dSq = distSqAt(idx);
          if (dSq <= maxFeatherSq) {
            state[idx] = 2;
            const off = idx * 4;
            const dist = Math.sqrt(dSq);
            const ratio = clamp((dist - tolerance) / feather, 0, 1);
            data[off + 3] = Math.round(data[off + 3] * ratio);
          }
        }
      }
    }

    if (options.extraSeeds && options.extraSeeds.length > 0) {
      out = applyManualSnipSeeds(out, options.extraSeeds, tolerance, feather);
    }
    return out;
  }

  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeedOrVisit = (idx: number) => {
    if (state[idx] === 1) return;
    const off = idx * 4;
    const origA = data[off + 3];

    // Pre-existing transparent pixels let border flood-fill traverse cleanly
    if (origA <= ALPHA_TRIM_THRESHOLD) {
      state[idx] = 1;
      data[off + 3] = 0;
      queue[tail++] = idx;
      return;
    }

    const dSq = distSqAt(idx);
    if (dSq <= tolSq) {
      state[idx] = 1;
      data[off + 3] = 0;
      queue[tail++] = idx;
    } else if (feather > 0 && dSq <= maxFeatherSq && state[idx] === 0) {
      state[idx] = 2;
      const dist = Math.sqrt(dSq);
      const ratio = clamp((dist - tolerance) / feather, 0, 1);
      data[off + 3] = Math.round(origA * ratio);
    }
  };

  // Pass 1: Seed all 4 outer borders
  for (let x = 0; x < width; x++) {
    trySeedOrVisit(x);
    if (height > 1) trySeedOrVisit((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeedOrVisit(y * width);
    if (width > 1) trySeedOrVisit(y * width + (width - 1));
  }

  // Iterative 4-way BFS from outer borders
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) trySeedOrVisit(idx - 1);
    if (x + 1 < width) trySeedOrVisit(idx + 1);
    if (y > 0) trySeedOrVisit(idx - width);
    if (y + 1 < height) trySeedOrVisit(idx + width);
  }

  // Pass 2 & 3: Interior pure-key pocket discovery + full tolerance/feather expansion
  if (scope === 'smart_pockets') {
    runInteriorPocketPass(
      out,
      state,
      queue,
      keyColor,
      tolerance,
      feather,
      interiorTolerance,
      minPocketPixels
    );
  }

  if (options.extraSeeds && options.extraSeeds.length > 0) {
    out = applyManualSnipSeeds(out, options.extraSeeds, tolerance, feather);
  }

  return out;
}

