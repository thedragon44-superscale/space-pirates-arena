// src/renderer/spriteRegistry.ts
// Shared, renderer-agnostic data-driven PNG sprite manifest, HTMLImageElement cache,
// and deterministic TEXTURE_2D_ARRAY layer indexing for WebGL2 instanced ship rendering.
import aegisUrl from '../assets/aegis.webp';
import assaultUrl from '../assets/assault.webp';
import cryoUrl from '../assets/cryo.webp';
import flagshipUrl from '../assets/flagship.webp';
import gravUrl from '../assets/grav.webp';
import ionUrl from '../assets/ion.webp';
import lancerUrl from '../assets/lancer.webp';
import miningUrl from '../assets/mining.webp';
import phantomUrl from '../assets/phantom.webp';
import plasmaUrl from '../assets/plasma.webp';
import reconUrl from '../assets/recon.webp';
import specterUrl from '../assets/specter.webp';
import supplyUrl from '../assets/supply.webp';
import torpedoUrl from '../assets/torpedo.webp';
import turretUrl from '../assets/turret.webp';
import viperUrl from '../assets/viper.webp';
import vortexUrl from '../assets/vortex.webp';
import wallUrl from '../assets/wall.webp';
import warpUrl from '../assets/warp.webp';

// Auto-generated tangent-space normal maps (lazy-loaded only when WebGL2 mode is active)
import aegisNormalUrl from '../assets/normals/aegis_n.webp';
import assaultNormalUrl from '../assets/normals/assault_n.webp';
import cryoNormalUrl from '../assets/normals/cryo_n.webp';
import flagshipNormalUrl from '../assets/normals/flagship_n.webp';
import gravNormalUrl from '../assets/normals/grav_n.webp';
import ionNormalUrl from '../assets/normals/ion_n.webp';
import lancerNormalUrl from '../assets/normals/lancer_n.webp';
import miningNormalUrl from '../assets/normals/mining_n.webp';
import phantomNormalUrl from '../assets/normals/phantom_n.webp';
import plasmaNormalUrl from '../assets/normals/plasma_n.webp';
import reconNormalUrl from '../assets/normals/recon_n.webp';
import specterNormalUrl from '../assets/normals/specter_n.webp';
import supplyNormalUrl from '../assets/normals/supply_n.webp';
import torpedoNormalUrl from '../assets/normals/torpedo_n.webp';
import turretNormalUrl from '../assets/normals/turret_n.webp';
import viperNormalUrl from '../assets/normals/viper_n.webp';
import vortexNormalUrl from '../assets/normals/vortex_n.webp';
import wallNormalUrl from '../assets/normals/wall_n.webp';
import warpNormalUrl from '../assets/normals/warp_n.webp';

// Auto-generated packed ORM + Emissive + Team-Paint masks (R=Roughness, G=Metallic, B=Emissive, A=TeamPaint)
import aegisOrmUrl from '../assets/materials/aegis_orm.webp';
import assaultOrmUrl from '../assets/materials/assault_orm.webp';
import cryoOrmUrl from '../assets/materials/cryo_orm.webp';
import flagshipOrmUrl from '../assets/materials/flagship_orm.webp';
import gravOrmUrl from '../assets/materials/grav_orm.webp';
import ionOrmUrl from '../assets/materials/ion_orm.webp';
import lancerOrmUrl from '../assets/materials/lancer_orm.webp';
import miningOrmUrl from '../assets/materials/mining_orm.webp';
import phantomOrmUrl from '../assets/materials/phantom_orm.webp';
import plasmaOrmUrl from '../assets/materials/plasma_orm.webp';
import reconOrmUrl from '../assets/materials/recon_orm.webp';
import specterOrmUrl from '../assets/materials/specter_orm.webp';
import supplyOrmUrl from '../assets/materials/supply_orm.webp';
import torpedoOrmUrl from '../assets/materials/torpedo_orm.webp';
import turretOrmUrl from '../assets/materials/turret_orm.webp';
import viperOrmUrl from '../assets/materials/viper_orm.webp';
import vortexOrmUrl from '../assets/materials/vortex_orm.webp';
import wallOrmUrl from '../assets/materials/wall_orm.webp';
import warpOrmUrl from '../assets/materials/warp_orm.webp';

export interface SpriteAssetEntry {
  filename: string;
  url: string;
}

export const SPRITE_MANIFEST: Record<string, SpriteAssetEntry> = {
  'aegis.png': { filename: 'aegis.png', url: aegisUrl },
  'assault.png': { filename: 'assault.png', url: assaultUrl },
  'cryo.png': { filename: 'cryo.png', url: cryoUrl },
  'flagship.png': { filename: 'flagship.png', url: flagshipUrl },
  'grav.png': { filename: 'grav.png', url: gravUrl },
  'ion.png': { filename: 'ion.png', url: ionUrl },
  'lancer.png': { filename: 'lancer.png', url: lancerUrl },
  'mining.png': { filename: 'mining.png', url: miningUrl },
  'phantom.png': { filename: 'phantom.png', url: phantomUrl },
  'plasma.png': { filename: 'plasma.png', url: plasmaUrl },
  'recon.png': { filename: 'recon.png', url: reconUrl },
  'specter.png': { filename: 'specter.png', url: specterUrl },
  'supply.png': { filename: 'supply.png', url: supplyUrl },
  'torpedo.png': { filename: 'torpedo.png', url: torpedoUrl },
  'turret.png': { filename: 'turret.png', url: turretUrl },
  'viper.png': { filename: 'viper.png', url: viperUrl },
  'vortex.png': { filename: 'vortex.png', url: vortexUrl },
  'wall.png': { filename: 'wall.png', url: wallUrl },
  'warp.png': { filename: 'warp.png', url: warpUrl },
};

export const NORMAL_MANIFEST: Record<string, string> = {
  'aegis.png': aegisNormalUrl,
  'assault.png': assaultNormalUrl,
  'cryo.png': cryoNormalUrl,
  'flagship.png': flagshipNormalUrl,
  'grav.png': gravNormalUrl,
  'ion.png': ionNormalUrl,
  'lancer.png': lancerNormalUrl,
  'mining.png': miningNormalUrl,
  'phantom.png': phantomNormalUrl,
  'plasma.png': plasmaNormalUrl,
  'recon.png': reconNormalUrl,
  'specter.png': specterNormalUrl,
  'supply.png': supplyNormalUrl,
  'torpedo.png': torpedoNormalUrl,
  'turret.png': turretNormalUrl,
  'viper.png': viperNormalUrl,
  'vortex.png': vortexNormalUrl,
  'wall.png': wallNormalUrl,
  'warp.png': warpNormalUrl,
};

export const ORM_MANIFEST: Record<string, string> = {
  'aegis.png': aegisOrmUrl,
  'assault.png': assaultOrmUrl,
  'cryo.png': cryoOrmUrl,
  'flagship.png': flagshipOrmUrl,
  'grav.png': gravOrmUrl,
  'ion.png': ionOrmUrl,
  'lancer.png': lancerOrmUrl,
  'mining.png': miningOrmUrl,
  'phantom.png': phantomOrmUrl,
  'plasma.png': plasmaOrmUrl,
  'recon.png': reconOrmUrl,
  'specter.png': specterOrmUrl,
  'supply.png': supplyOrmUrl,
  'torpedo.png': torpedoOrmUrl,
  'turret.png': turretOrmUrl,
  'viper.png': viperOrmUrl,
  'vortex.png': vortexOrmUrl,
  'wall.png': wallOrmUrl,
  'warp.png': warpOrmUrl,
};

// Fixed 0..18 slice order for WebGL2 TEXTURE_2D_ARRAY (diffuse, normal, ORM)
export const SHIP_LAYER_FILENAMES: readonly string[] = [
  'aegis.png',
  'assault.png',
  'cryo.png',
  'flagship.png',
  'grav.png',
  'ion.png',
  'lancer.png',
  'mining.png',
  'phantom.png',
  'plasma.png',
  'recon.png',
  'specter.png',
  'supply.png',
  'torpedo.png',
  'turret.png',
  'viper.png',
  'vortex.png',
  'wall.png',
  'warp.png',
];

export const SHIP_LAYER_COUNT = SHIP_LAYER_FILENAMES.length;

const SHIP_LAYER_BY_FILENAME: Record<string, number> = Object.fromEntries(
  SHIP_LAYER_FILENAMES.map((name, idx) => [name, idx])
);

export const UNIT_ASSET_FILENAMES: Record<string, string> = {
  flagship: 'flagship.png',
  battalion_command_ship: 'flagship.png',
  command_escort: 'assault.png',
  viper_interceptor: 'viper.png',
  recon_probe: 'recon.png',
  phantom_transport: 'phantom.png',
  ion_interceptor: 'ion.png',
  mining_barge: 'mining.png',
  supply_tender: 'supply.png',
  plasma_skimmer: 'plasma.png',
  grav_extractor: 'grav.png',
  assault_gunship: 'assault.png',
  aegis_repair: 'aegis.png',
  vortex_minelayer: 'vortex.png',
  lancer_corvette: 'lancer.png',
  cryo_flak: 'cryo.png',
  specter_jammer: 'specter.png',
  aegis_wall: 'wall.png',
  torpedo_bomber: 'torpedo.png',
  warp_frigate: 'warp.png',
  gun_emplacement: 'turret.png',
};

// Recalibrated square sprite sizes for 10%-padded power-of-two unit PNGs,
// aligned with backend physical radii (ShipRadiusForWeight = 18 + 3.5*w).
export const UNIT_SPRITE_SIZES: Record<string, number> = {
  // 1W (r = 21.5px)
  viper_interceptor: 46,
  recon_probe: 42,
  phantom_transport: 46,
  ion_interceptor: 46,
  // 2W (r = 25px)
  mining_barge: 54,
  supply_tender: 54,
  plasma_skimmer: 52,
  grav_extractor: 54,
  // 3W (r = 28.5px)
  assault_gunship: 58,
  command_escort: 58,
  aegis_repair: 58,
  vortex_minelayer: 58,
  // 4W (r = 32px)
  lancer_corvette: 66,
  cryo_flak: 64,
  specter_jammer: 64,
  // 5W (r = 35.5px)
  aegis_wall: 74,
  torpedo_bomber: 72,
  warp_frigate: 74,
  gun_emplacement: 68,
  // Capital / Flagship
  battalion_command_ship: 96,
  flagship: 96,
  default: 52,
};

// Rotation offset from source PNG art orientation to 0 rad (+X right)
export const UNIT_ROTATION_OFFSETS: Record<string, number> = {
  // 1. Facing RIGHT in PNG file (0 offset)
  viper_interceptor: 0,
  lancer_corvette: 0,

  // 2. Facing LEFT in PNG file (Math.PI offset)
  flagship: Math.PI,
  battalion_command_ship: Math.PI,
  command_escort: Math.PI,
  assault_gunship: Math.PI,
  aegis_repair: Math.PI,
  cryo_flak: Math.PI,
  grav_extractor: Math.PI,
  mining_barge: Math.PI,
  plasma_skimmer: Math.PI,
  specter_jammer: Math.PI,
  supply_tender: Math.PI,
  torpedo_bomber: Math.PI,
  vortex_minelayer: Math.PI,

  // 3. Facing UP in PNG file (Math.PI / 2 offset)
  phantom_transport: Math.PI / 2,
  gun_emplacement: Math.PI / 2,
  aegis_wall: Math.PI / 2,
  ion_interceptor: Math.PI / 2,
  recon_probe: Math.PI / 2,
  warp_frigate: Math.PI / 2,

  default: 0,
};

interface SpriteMipLevel {
  size: number;
  source: CanvasImageSource;
}

const imageByFilename = new Map<string, HTMLImageElement>();
const normalByFilename = new Map<string, HTMLImageElement>();
const ormByFilename = new Map<string, HTMLImageElement>();
const mipsByFilename = new Map<string, SpriteMipLevel[]>();
const hullOutlineCache = new Map<string, HTMLCanvasElement>();
let preloadPromise: Promise<void> | null = null;
let preloadNormalsPromise: Promise<void> | null = null;
let preloadOrmPromise: Promise<void> | null = null;

/**
 * Builds a pre-filtered 2x halving mipmap pyramid (full -> /2 -> ... -> 32px) so
 * Canvas2D ctx.drawImage never downscales by more than 2x in a single pass,
 * eliminating shimmer and preserving crisp hull panel details at all zoom levels.
 */
function buildMipPyramid(img: HTMLImageElement): SpriteMipLevel[] {
  const fullSize = Math.max(img.naturalWidth, img.naturalHeight);
  if (fullSize <= 0) return [];

  const descending: SpriteMipLevel[] = [{ size: fullSize, source: img }];
  let prevSource: CanvasImageSource = img;
  let prevSize = fullSize;

  while (prevSize > 32) {
    const nextSize = Math.max(32, Math.floor(prevSize / 2));
    const off = document.createElement('canvas');
    off.width = nextSize;
    off.height = nextSize;
    const ctx = off.getContext('2d');
    if (!ctx) break;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(prevSource, 0, 0, nextSize, nextSize);
    descending.push({ size: nextSize, source: off });
    prevSource = off;
    prevSize = nextSize;
  }

  return descending.reverse();
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => resolve(img)).catch(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

/**
 * Preloads all 19 optimized unit PNGs once into a shared HTMLImageElement + mipmap cache.
 * Safe to invoke repeatedly across mode switches.
 */
export function preloadUnitSprites(): Promise<void> {
  if (preloadPromise) return preloadPromise;

  const entries = Object.values(SPRITE_MANIFEST);
  preloadPromise = Promise.all(
    entries.map(async (entry) => {
      try {
        const img = await loadImageElement(entry.url);
        imageByFilename.set(entry.filename, img);
        mipsByFilename.set(entry.filename, buildMipPyramid(img));
      } catch (err) {
        console.warn(`[SPRITE REGISTRY] Failed to load ${entry.filename}:`, err);
      }
    })
  ).then(() => undefined);

  return preloadPromise;
}

export function getUnitSpriteImage(unitType: string): HTMLImageElement | null {
  const filename = UNIT_ASSET_FILENAMES[unitType];
  if (!filename) return null;
  return getSpriteImageByFilename(filename);
}

export function getSpriteImageByFilename(filename: string): HTMLImageElement | null {
  const img = imageByFilename.get(filename);
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  return img;
}

/**
 * Lazy-loads all 19 tangent-space normal maps once when WebGL2 lighting is enabled.
 * Canvas2D mode never triggers these image loads.
 */
export function preloadUnitNormalMaps(): Promise<void> {
  if (preloadNormalsPromise) return preloadNormalsPromise;

  const entries = Object.entries(NORMAL_MANIFEST);
  preloadNormalsPromise = Promise.all(
    entries.map(async ([filename, url]) => {
      try {
        const img = await loadImageElement(url);
        normalByFilename.set(filename, img);
      } catch (err) {
        console.warn(`[SPRITE REGISTRY] Failed to load normal map for ${filename}:`, err);
      }
    })
  ).then(() => undefined);

  return preloadNormalsPromise;
}

export function getUnitNormalImage(unitType: string): HTMLImageElement | null {
  const filename = UNIT_ASSET_FILENAMES[unitType];
  if (!filename) return null;
  return getNormalImageByFilename(filename);
}

export function getNormalImageByFilename(filename: string): HTMLImageElement | null {
  const img = normalByFilename.get(filename);
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  return img;
}

/**
 * Lazy-loads all 19 packed ORM/Emissive/Team-Paint maps once when WebGL2 mode is active.
 * Canvas2D mode never triggers these image loads.
 */
export function preloadUnitOrmMaps(): Promise<void> {
  if (preloadOrmPromise) return preloadOrmPromise;

  const entries = Object.entries(ORM_MANIFEST);
  preloadOrmPromise = Promise.all(
    entries.map(async ([filename, url]) => {
      try {
        const img = await loadImageElement(url);
        ormByFilename.set(filename, img);
      } catch (err) {
        console.warn(`[SPRITE REGISTRY] Failed to load ORM map for ${filename}:`, err);
      }
    })
  ).then(() => undefined);

  return preloadOrmPromise;
}

export function getUnitOrmImage(unitType: string): HTMLImageElement | null {
  const filename = UNIT_ASSET_FILENAMES[unitType];
  if (!filename) return null;
  return getOrmImageByFilename(filename);
}

export function getOrmImageByFilename(filename: string): HTMLImageElement | null {
  const img = ormByFilename.get(filename);
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  return img;
}

/**
 * Returns the fixed TEXTURE_2D_ARRAY slice index (0..18) for a unitType, or -1 if unmapped.
 */
export function getUnitLayerIndex(unitType: string): number {
  const filename = UNIT_ASSET_FILENAMES[unitType];
  if (!filename) return -1;
  return SHIP_LAYER_BY_FILENAME[filename] ?? -1;
}

/**
 * Selects the sharpest pre-baked mipmap level for a unit drawn at targetPixelSize
 * physical screen pixels (worldSize * cameraZoom * dpr).
 */
export function getUnitSpriteMip(
  unitType: string,
  targetPixelSize: number
): CanvasImageSource | null {
  const filename = UNIT_ASSET_FILENAMES[unitType];
  if (!filename) return null;
  const mips = mipsByFilename.get(filename);
  if (mips && mips.length > 0) {
    for (let i = 0; i < mips.length; i++) {
      if (mips[i].size >= targetPixelSize) {
        return mips[i].source;
      }
    }
    return mips[mips.length - 1].source;
  }
  return getUnitSpriteImage(unitType);
}

// Canonical circular hull hitbox radii mirroring backend envphysics.ShipHitboxRadius
// (visible 80% hull inside 10%-padded square PNG sprites).
export const UNIT_HITBOX_RADII: Record<string, number> = {
  viper_interceptor: 18.0,
  recon_probe: 16.5,
  phantom_transport: 18.0,
  ion_interceptor: 18.0,
  mining_barge: 21.0,
  supply_tender: 21.0,
  plasma_skimmer: 20.0,
  grav_extractor: 21.0,
  assault_gunship: 22.5,
  command_escort: 22.5,
  aegis_repair: 22.5,
  vortex_minelayer: 22.5,
  lancer_corvette: 25.5,
  cryo_flak: 25.0,
  specter_jammer: 25.0,
  aegis_wall: 29.0,
  torpedo_bomber: 28.0,
  warp_frigate: 29.0,
  gun_emplacement: 26.5,
  battalion_command_ship: 37.0,
  flagship: 37.0,
  default: 20.0,
};

export function getUnitSpriteSize(unitType: string): number {
  return UNIT_SPRITE_SIZES[unitType] ?? UNIT_SPRITE_SIZES.default;
}

export function getUnitHitboxRadius(unitType: string): number {
  return UNIT_HITBOX_RADII[unitType] ?? UNIT_HITBOX_RADII.default;
}

export function getUnitRotationOffset(unitType: string): number {
  return UNIT_ROTATION_OFFSETS[unitType] ?? 0;
}

const HULL_OUTLINE_CANVAS_DIM = 128;
const HULL_OUTLINE_STROKE_PX = 3.2;
const HULL_OUTLINE_DIRECTIONS = 12;

/**
 * Returns a cached hollow hull-silhouette contour sprite tinted to `color` for `unitType`.
 * Baked once per (unitType, color) via alpha dilation + interior destination-out punch so
 * broken-shield units retain crisp faction readability without obscuring ship hull art.
 */
export function getUnitHullOutlineSprite(
  unitType: string,
  color: string
): HTMLCanvasElement | null {
  const filename = UNIT_ASSET_FILENAMES[unitType];
  if (!filename || !color) return null;
  const img = imageByFilename.get(filename);
  if (!img || !img.complete || img.naturalWidth === 0) return null;

  const key = `${filename}|${color}`;
  const cached = hullOutlineCache.get(key);
  if (cached) return cached;

  const dim = HULL_OUTLINE_CANVAS_DIM;
  const canvas = document.createElement('canvas');
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Dilate alpha silhouette around the sprite contour
  for (let i = 0; i < HULL_OUTLINE_DIRECTIONS; i++) {
    const a = (i / HULL_OUTLINE_DIRECTIONS) * Math.PI * 2;
    const dx = Math.cos(a) * HULL_OUTLINE_STROKE_PX;
    const dy = Math.sin(a) * HULL_OUTLINE_STROKE_PX;
    ctx.drawImage(img, dx, dy, dim, dim);
  }

  // 2. Tint dilated silhouette to exact faction color
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, dim, dim);

  // 3. Punch out the interior hull pixels so only the crisp outer hull contour remains
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(img, 0, 0, dim, dim);
  ctx.globalCompositeOperation = 'source-over';

  if (hullOutlineCache.size >= 96) {
    const oldestKey = hullOutlineCache.keys().next().value;
    if (oldestKey !== undefined) {
      hullOutlineCache.delete(oldestKey);
    }
  }
  hullOutlineCache.set(key, canvas);
  return canvas;
}
