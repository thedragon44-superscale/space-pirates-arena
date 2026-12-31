// src/components/admin/campaign/cutsceneSequencer/sequencerUtils.ts
// Shared constants and pure helper functions for the Cutscene Sequencer studio.
import {
  Cutscene,
  CutsceneBeat,
  CutsceneBottomDeckMode,
  CutsceneBubbleStyle,
  CutsceneLayerBlendMode,
  CutsceneLayerKind,
  CutsceneStageCue,
  NarrativeCharacter,
  SpriteAuraStyle,
} from '../../../../services/campaignService';

export const NO_CHAR_SENTINEL = '__none__';
export const PREVIEW_TYPEWRITER_CHARS_PER_SEC = 58;
export const CUTSCENE_ASSET_DND_MIME = 'application/x-spa-cutscene-asset';

export type SelectedStageItem =
  | { kind: 'layer'; id: string }
  | { kind: 'bubble'; id: string }
  | null;

export interface CutsceneAssetDragPayload {
  kind: CutsceneLayerKind;
  asset_url: string;
  pilot_id?: string;
  emote?: string;
  label?: string;
}

let studioIdSeq = 0;

export function createStudioItemId(prefix: 'lyr' | 'bbl'): string {
  studioIdSeq = (studioIdSeq + 1) % 100000;
  return `${prefix}_${Date.now().toString(36)}_${studioIdSeq.toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

export function parseCutsceneAssetDragPayload(
  raw: string | null | undefined
): CutsceneAssetDragPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CutsceneAssetDragPayload>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.kind !== 'character' && parsed.kind !== 'prop' && parsed.kind !== 'vfx') {
      return null;
    }
    return {
      kind: parsed.kind,
      asset_url: typeof parsed.asset_url === 'string' ? parsed.asset_url : '',
      pilot_id: typeof parsed.pilot_id === 'string' ? parsed.pilot_id : undefined,
      emote: typeof parsed.emote === 'string' ? parsed.emote : undefined,
      label: typeof parsed.label === 'string' ? parsed.label : undefined,
    };
  } catch {
    return null;
  }
}

export function inferAssetLayerKind(label?: string, tags?: string[]): 'prop' | 'vfx' {
  const haystack = `${label || ''} ${(tags || []).join(' ')}`.toLowerCase();
  if (/(vfx|fx|explos|blast|flare|beam|spark|glow|smoke|fire|laser|muzzle|shield)/.test(haystack)) {
    return 'vfx';
  }
  return 'prop';
}

export const BLEND_MODE_CYCLE: CutsceneLayerBlendMode[] = ['normal', 'screen', 'add'];

export const BLEND_MODE_OPTIONS: Array<{ value: CutsceneLayerBlendMode; label: string }> = [
  { value: 'normal', label: 'Normal' },
  { value: 'screen', label: 'Screen' },
  { value: 'add', label: 'Add' },
];

export const LAYER_KIND_OPTIONS: Array<{ value: CutsceneLayerKind; label: string }> = [
  { value: 'character', label: 'Character' },
  { value: 'prop', label: 'Prop' },
  { value: 'vfx', label: 'VFX' },
];

export const BUBBLE_STYLE_CYCLE: CutsceneBubbleStyle[] = [
  'standard',
  'shout',
  'comms',
  'thought',
  'narration_tag',
];

export const BUBBLE_STYLE_OPTIONS: Array<{ value: CutsceneBubbleStyle; label: string }> = [
  { value: 'standard', label: 'Standard' },
  { value: 'shout', label: 'Shout' },
  { value: 'comms', label: 'Comms' },
  { value: 'thought', label: 'Thought' },
  { value: 'narration_tag', label: 'Narration' },
];

export const BOTTOM_DECK_MODE_OPTIONS: Array<{ value: CutsceneBottomDeckMode; label: string }> = [
  { value: 'monologue', label: 'Monologue' },
  { value: 'datadoc', label: 'Datadoc' },
  { value: 'hidden', label: 'Hidden' },
];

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

export function cloneBeatWithFreshIds(
  src: CutsceneBeat,
  options?: { keepBubbles?: boolean }
): CutsceneBeat {
  const keepBubbles = options?.keepBubbles !== false;
  const copy: CutsceneBeat = {
    ...src,
    id: 0,
    stageCueJson: src.stageCueJson ? JSON.parse(JSON.stringify(src.stageCueJson)) : {},
  };
  if (Array.isArray(src.layers) && src.layers.length > 0) {
    copy.layers = src.layers.map((l) => ({
      ...JSON.parse(JSON.stringify(l)),
      id: createStudioItemId('lyr'),
    }));
  } else {
    delete copy.layers;
  }
  if (keepBubbles && Array.isArray(src.bubbles) && src.bubbles.length > 0) {
    copy.bubbles = src.bubbles.map((b) => ({
      ...JSON.parse(JSON.stringify(b)),
      id: createStudioItemId('bbl'),
    }));
  } else {
    delete copy.bubbles;
  }
  if (src.bottom_deck) {
    copy.bottom_deck = { ...src.bottom_deck };
  } else {
    delete copy.bottom_deck;
  }
  return copy;
}

export function cloneCutscene(c: Cutscene): Cutscene {
  return {
    ...c,
    beats: [...c.beats]
      .sort((a, b) => a.beatOrder - b.beatOrder)
      .map((b) => ({
        ...b,
        stageCueJson: b.stageCueJson ? JSON.parse(JSON.stringify(b.stageCueJson)) : {},
        ...(b.layers ? { layers: JSON.parse(JSON.stringify(b.layers)) } : {}),
        ...(b.bubbles ? { bubbles: JSON.parse(JSON.stringify(b.bubbles)) } : {}),
        ...(b.bottom_deck ? { bottom_deck: JSON.parse(JSON.stringify(b.bottom_deck)) } : {}),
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
