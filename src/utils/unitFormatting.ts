// src/utils/unitFormatting.ts
// Shared unit class label formatting and sprite manifest URL lookup.
import { SPRITE_MANIFEST, UNIT_ASSET_FILENAMES } from '../renderer/spriteRegistry';

export function formatUnitClassName(unitClass: string): string {
  return unitClass
    .split('_')
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export function getUnitSpriteUrl(unitClass: string): string | null {
  const filename = UNIT_ASSET_FILENAMES[unitClass];
  if (!filename) return null;
  return SPRITE_MANIFEST[filename]?.url ?? null;
}
