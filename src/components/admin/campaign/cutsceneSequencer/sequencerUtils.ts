// src/components/admin/campaign/cutsceneSequencer/sequencerUtils.ts
// Shared constants and pure helper functions for the Cutscene Sequencer studio.
import {
  Cutscene,
  CutsceneStageCue,
  NarrativeCharacter,
  SpriteAuraStyle,
} from '../../../../services/campaignService';

export const NO_CHAR_SENTINEL = '__none__';
export const PREVIEW_TYPEWRITER_CHARS_PER_SEC = 58;

export const BACKDROP_PRESETS = [
  { value: '', label: 'Use Cutscene Default' },
  { value: 'nebula_cyan', label: 'Nebula Cyan' },
  { value: 'nebula_amber', label: 'Nebula Amber' },
  { value: 'nebula_violet', label: 'Nebula Violet' },
  { value: 'nebula_gold', label: 'Nebula Gold' },
  { value: 'nebula_crimson', label: 'Nebula Crimson' },
];

export const AURA_MODE_OPTIONS: Array<{ value: SpriteAuraStyle['mode']; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'outline', label: 'Outline' },
  { value: 'aura', label: 'Aura' },
  { value: 'both', label: 'Both' },
];

export const AURA_CYCLE: SpriteAuraStyle['mode'][] = ['none', 'outline', 'aura', 'both'];

export const INSPECTOR_SIDE_OPTIONS = [
  { value: 'left' as const, label: 'Left' },
  { value: 'right' as const, label: 'Right' },
];

export const ACTIVE_SIDE_OPTIONS = [
  { value: 'left' as const, label: 'L Speaks' },
  { value: 'right' as const, label: 'R Speaks' },
];

export function cloneCutscene(c: Cutscene): Cutscene {
  return {
    ...c,
    beats: [...c.beats]
      .sort((a, b) => a.beatOrder - b.beatOrder)
      .map((b) => ({
        ...b,
        stageCueJson: b.stageCueJson ? JSON.parse(JSON.stringify(b.stageCueJson)) : {},
      })),
  };
}

export function getAuraStyle(cue: CutsceneStageCue, side: 'left' | 'right'): SpriteAuraStyle {
  const raw = side === 'left' ? cue.leftAura : cue.rightAura;
  return {
    mode: raw?.mode ?? 'none',
    color: raw?.color,
    thickness: typeof raw?.thickness === 'number' ? raw.thickness : 2,
    glowRadius: typeof raw?.glowRadius === 'number' ? raw.glowRadius : 16,
  };
}

export function matchCharacterBySpeakerToken(
  token: string,
  characters: NarrativeCharacter[]
): NarrativeCharacter | null {
  const clean = token.trim().toLowerCase();
  if (!clean) return null;
  // 1. Exact slug or display name
  const exact = characters.find(
    (c) => c.slug.toLowerCase() === clean || c.name.toLowerCase() === clean
  );
  if (exact) return exact;
  // 2. Word match on name or slug parts
  const wordMatch = characters.find((c) => {
    const words = [
      ...c.name.toLowerCase().split(/[\s._-]+/),
      ...c.slug.toLowerCase().split(/[\s._-]+/),
    ].filter(Boolean);
    return words.includes(clean);
  });
  if (wordMatch) return wordMatch;
  // 3. Substring inclusion
  return (
    characters.find(
      (c) => c.name.toLowerCase().includes(clean) || c.slug.toLowerCase().includes(clean)
    ) ?? null
  );
}

export interface ParsedScriptLine {
  speakerRaw: string;
  matchedChar: NarrativeCharacter | null;
  expression: string;
  dialogueText: string;
}

export function parseQuickScript(
  rawScript: string,
  characters: NarrativeCharacter[]
): ParsedScriptLine[] {
  const lines = rawScript.split(/\r?\n/);
  const result: ParsedScriptLine[] = [];
  const lineRe = /^([^:\[\]]+?)(?:\s*\[([^\]]+)\])?\s*:\s*(.+)$/;
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const match = lineRe.exec(trimmed);
    if (!match) continue;
    const speakerRaw = match[1].trim();
    const expression = (match[2] || 'neutral').trim().toLowerCase() || 'neutral';
    const dialogueText = match[3].trim();
    if (!dialogueText) continue;
    result.push({
      speakerRaw,
      matchedChar: matchCharacterBySpeakerToken(speakerRaw, characters),
      expression,
      dialogueText,
    });
  }
  return result;
}
