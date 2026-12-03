// src/components/mapBuilder/composer/composerTypes.ts
import { EnvBlueprint } from '../../../services/envService';
import { MapType } from '../../../services/mapService';

export interface EditorPlacement {
  localKey: string;
  placementId: number;
  blueprintId: number;
  posX: number;
  posY: number;
  scale: number;
  angle: number;
  velX: number;
  velY: number;
  parentKey: string | null;
  orbitRadius: number;
  orbitSpeed: number;
  /** Assigned seat index (0..3) when this placement is a 'command_base' preset */
  seatIndex?: number;
}

export interface MapTypeMeta {
  label: string;
  short: string;
  accent: string;
  description: string;
  modesLabel: string;
}

export const MAP_TYPE_META: Record<MapType, MapTypeMeta> = {
  arena: {
    label: 'Arena Map',
    short: 'ARENA',
    accent: '#fbbf24',
    description: 'Locked to the authoritative Space Pirate’s Arena widescreen viewport.',
    modesLabel: "Space Pirate's Arena",
  },
  theatre: {
    label: 'Arena Map',
    short: 'ARENA',
    accent: '#fbbf24',
    description: 'Locked to the authoritative Space Pirate’s Arena widescreen viewport.',
    modesLabel: "Space Pirate's Arena",
  },
};

/** Finds a clean non-overlapping position near the arena center along a golden-angle spiral. */
export function findNextMapSpawnPoint(
  arenaW: number,
  arenaH: number,
  existing: EditorPlacement[],
  bpById: Map<number, EnvBlueprint>,
  newRadius: number
): { posX: number; posY: number } {
  const cx = Math.round(arenaW / 2);
  const cy = Math.round(arenaH / 2);
  if (existing.length === 0) return { posX: cx, posY: cy };

  const pad = Math.max(80, Math.round(newRadius + 40));
  const goldenAngle = 2.399963229728653;
  const baseStep = Math.max(160, Math.min(arenaW, arenaH) * 0.08);

  for (let step = 0; step <= 260; step++) {
    const dist = step === 0 ? 0 : Math.sqrt(step) * baseStep;
    const angle = step * goldenAngle;
    const x = Math.round(cx + Math.cos(angle) * dist);
    const y = Math.round(cy + Math.sin(angle) * dist);

    if (x < pad || x > arenaW - pad || y < pad || y > arenaH - pad) continue;

    const overlaps = existing.some((p) => {
      const bp = bpById.get(p.blueprintId);
      const r = (bp?.boundingRadius || 100) * (p.scale || 1);
      return Math.hypot(p.posX - x, p.posY - y) < r + newRadius + 60;
    });
    if (!overlaps) return { posX: x, posY: y };
  }

  return {
    posX: Math.max(40, Math.min(arenaW - 40, cx + ((existing.length * 137) % 600) - 300)),
    posY: Math.max(40, Math.min(arenaH - 40, cy + ((existing.length * 179) % 600) - 300)),
  };
}
