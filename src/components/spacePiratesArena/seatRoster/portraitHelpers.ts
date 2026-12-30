// src/components/spacePiratesArena/seatRoster/portraitHelpers.ts
// Shared team badge palette and commander/character portrait resolution helpers for ArenaSeatRosterCard.
import type { NarrativeCharacter, SpriteFraming } from '@/services/campaignService';
import type { PilotProfile, PilotRank } from '@/services/pilotAdminService';
import type { LoreNation, SPAAICommander } from '@/services/spaService';
import {
  defaultSpriteFraming,
  mergeSpriteFraming,
  resolveExpressionFraming,
} from '@/utils/factionStyles';
import { resolveNarrativeMediaUrl } from '@/utils/mediaUrl';

export const TEAM_STYLES: Record<
  number,
  { label: string; bg: string; border: string; text: string }
> = {
  0: { label: 'FFA', bg: 'rgba(15,23,42,0.88)', border: 'rgba(148,163,184,0.45)', text: '#cbd5e1' },
  1: { label: 'T1', bg: 'rgba(6,182,212,0.28)', border: '#22d3ee', text: '#67e8f9' },
  2: { label: 'T2', bg: 'rgba(249,115,22,0.28)', border: '#fb923c', text: '#fed7aa' },
  3: { label: 'T3', bg: 'rgba(16,185,129,0.28)', border: '#34d399', text: '#a7f3d0' },
  4: { label: 'T4', bg: 'rgba(217,70,239,0.28)', border: '#e879f9', text: '#f5d0fe' },
};

export interface RosterCharacterOption {
  key: string;
  displayName: string;
  shortName: string;
  subtitle: string;
  bio: string;
  accentColor: string;
  portraitUrl: string;
  portraitFraming: SpriteFraming;
  characterId: number;
  commanderId: number;
  commander: SPAAICommander | null;
  pilot?: PilotProfile | null;
  rank?: PilotRank;
  faction?: LoreNation;
  owned?: boolean;
}

export function getCharacterPortraitUrl(
  ch: NarrativeCharacter | null | undefined
): string {
  if (!ch) return '';
  const expressions = Array.isArray(ch.expressions) ? ch.expressions : [];
  const neutral = expressions.find(
    (e) => e.expressionTag.toLowerCase() === 'neutral' && e.spritePath
  );
  if (neutral?.spritePath) return resolveNarrativeMediaUrl(neutral.spritePath);
  const first = expressions.find((e) => Boolean(e.spritePath));
  if (first?.spritePath) return resolveNarrativeMediaUrl(first.spritePath);
  return '';
}

export function getCommanderPortraitUrl(
  cmd: SPAAICommander | null | undefined,
  matchedChar?: NarrativeCharacter | null
): string {
  if (cmd?.portraitPath?.trim()) {
    return resolveNarrativeMediaUrl(cmd.portraitPath);
  }
  return getCharacterPortraitUrl(matchedChar);
}

export function getCommanderPortraitFraming(
  cmd: SPAAICommander | null | undefined,
  matchedChar?: NarrativeCharacter | null
): SpriteFraming {
  if (cmd?.portraitPath?.trim()) {
    return mergeSpriteFraming(defaultSpriteFraming(false), cmd.portraitFraming);
  }
  return resolveExpressionFraming(matchedChar, 'neutral', 'comms', false);
}

export function matchCharacterForCommander(
  cmd: SPAAICommander,
  characters: NarrativeCharacter[]
): NarrativeCharacter | null {
  const norm = cmd.name.trim().toLowerCase();
  const slug = norm.replace(/\s+/g, '_');
  const bySlug = characters.find((c) => c.slug.toLowerCase() === slug);
  if (bySlug) return bySlug;
  return characters.find((c) => c.name.toLowerCase().includes(norm)) || null;
}
