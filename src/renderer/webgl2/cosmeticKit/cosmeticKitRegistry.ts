// src/renderer/webgl2/cosmeticKit/cosmeticKitRegistry.ts
// Off-tick hydrated faction crest map and singleton cosmetic kit table + packed CPU LUT snapshot.
import {
  COSMETIC_LUT_WIDTH,
  type CosmeticKitGpuRecord,
  type SPACosmeticKit,
  normalizeSPACosmeticKitExtendedFX,
} from './cosmeticKitTypes';
import { buildCosmeticKitGpuRecord, writeLutRow } from './cosmeticKitPacker';

// --- Faction Crest Registry (Hydrated off-tick from LoreNation[] so 60Hz shields stay O(1)) ---

const factionCrestByKey = new Map<string, string>();

export function hydrateFactionCrestMap(
  nations: readonly { nationKey: string; symbolAssetKey?: string }[]
): void {
  factionCrestByKey.clear();
  for (let i = 0; i < nations.length; i++) {
    const n = nations[i];
    const key = (n.nationKey || '').trim().toLowerCase();
    const sym = (n.symbolAssetKey || '').trim();
    if (key && sym) {
      factionCrestByKey.set(key, sym);
    }
  }
}

export function resolveFactionCrestAssetKey(factionKey?: string | null): string {
  if (!factionKey) return '';
  return factionCrestByKey.get(factionKey.trim().toLowerCase()) ?? '';
}

export function resolveKitShieldCrestAssetKey(
  kit: Partial<SPACosmeticKit> | null | undefined,
  fallbackFactionSymbolKey?: string | null
): string {
  if (!kit) return '';
  const fx = normalizeSPACosmeticKitExtendedFX(kit.extendedFx);
  if (fx.shieldCrestMode <= 0 || fx.shieldCrestSource === 'none') return '';
  if (fx.shieldCrestSource === 'custom') {
    return fx.shieldCrestAssetKey;
  }
  // source === 'faction'
  if (kit.teamFactionKey) {
    const fromTeam = resolveFactionCrestAssetKey(kit.teamFactionKey);
    if (fromTeam) return fromTeam;
  }
  return (fallbackFactionSymbolKey || '').trim();
}

// --- Singleton Off-Tick Hydrated Kit Table ---

let catalogVersion = 0;
let lutRevision = 1;
let orderedRecords: CosmeticKitGpuRecord[] = [];
const recordsByWireId = new Map<number, CosmeticKitGpuRecord>();
const recordsById = new Map<number, CosmeticKitGpuRecord>();
let packedLutData = new Float32Array(COSMETIC_LUT_WIDTH * 4);
let packedLutRows = 1;
writeLutRow(packedLutData, 0, null);

type CatalogListener = (version: number) => void;
const listeners = new Set<CatalogListener>();

export function hydrateCosmeticKitTable(kits: readonly SPACosmeticKit[], version: number): void {
  recordsByWireId.clear();
  recordsById.clear();
  orderedRecords = [];

  const activeKits = kits
    .filter((k) => k && k.wireId > 0 && k.isActive !== false)
    .slice()
    .sort((a, b) => a.wireId - b.wireId);

  const rowCount = activeKits.length + 1;
  const buf = new Float32Array(COSMETIC_LUT_WIDTH * rowCount * 4);
  writeLutRow(buf, 0, null);

  for (let i = 0; i < activeKits.length; i++) {
    const row = i + 1;
    const rec = buildCosmeticKitGpuRecord(activeKits[i], row);
    orderedRecords.push(rec);
    recordsByWireId.set(rec.wireId, rec);
    if (rec.kit.id > 0) {
      recordsById.set(rec.kit.id, rec);
    }
    writeLutRow(buf, row, rec);
  }

  packedLutData = buf;
  packedLutRows = rowCount;
  catalogVersion = version > 0 ? version : catalogVersion + 1;
  lutRevision++;

  for (const fn of listeners) {
    try {
      fn(catalogVersion);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function resolveCosmeticKit(wireId: number | undefined): CosmeticKitGpuRecord | null {
  if (!wireId || wireId <= 0) return null;
  return recordsByWireId.get(wireId) ?? null;
}

export function resolveCosmeticKitById(id: number | undefined): CosmeticKitGpuRecord | null {
  if (!id || id <= 0) return null;
  return recordsById.get(id) ?? null;
}

export function getCosmeticKitLutRow(wireId: number | undefined): number {
  if (!wireId || wireId <= 0) return 0;
  return recordsByWireId.get(wireId)?.lutRow ?? 0;
}

export function getCosmeticCatalogVersion(): number {
  return catalogVersion;
}

export function getAllCosmeticKits(): readonly SPACosmeticKit[] {
  return orderedRecords.map((r) => r.kit);
}

export function subscribeCosmeticKits(listener: CatalogListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getActiveCosmeticAtlasPatternTypes(): number[] {
  const out: number[] = [];
  for (const rec of recordsByWireId.values()) {
    if (rec.patternType >= 40 && rec.patternType <= 64) {
      out.push(rec.patternType);
    }
  }
  return out;
}

/** Internal read-only snapshot for WebGL2 LUT texture upload in cosmeticKitGlSync.ts. */
export function getPackedCosmeticLutSnapshot(): {
  readonly data: Float32Array;
  readonly rows: number;
  readonly revision: number;
} {
  return {
    data: packedLutData,
    rows: packedLutRows,
    revision: lutRevision,
  };
}
