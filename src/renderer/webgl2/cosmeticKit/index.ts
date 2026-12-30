// src/renderer/webgl2/cosmeticKit/index.ts
export * from './cosmeticKitTypes';
export { buildCosmeticKitGpuRecord } from './cosmeticKitPacker';
export {
  hydrateFactionCrestMap,
  resolveFactionCrestAssetKey,
  resolveKitShieldCrestAssetKey,
  hydrateCosmeticKitTable,
  resolveCosmeticKit,
  resolveCosmeticKitById,
  getCosmeticKitLutRow,
  getCosmeticCatalogVersion,
  getAllCosmeticKits,
  subscribeCosmeticKits,
  getActiveCosmeticAtlasPatternTypes,
} from './cosmeticKitRegistry';
export {
  type CosmeticKitLutGlState,
  createCosmeticKitLutGlState,
  syncCosmeticKitLutTexture,
  destroyCosmeticKitLutGlState,
} from './cosmeticKitGlSync';
export { COSMETIC_KIT_LIVERY_GLSL } from './cosmeticKitLiveryGlsl';
