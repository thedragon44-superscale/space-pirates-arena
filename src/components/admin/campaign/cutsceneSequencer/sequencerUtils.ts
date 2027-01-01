// src/components/admin/campaign/cutsceneSequencer/sequencerUtils.ts
// Shared constants and pure helper functions for the Cutscene Sequencer studio.
import {
  Cutscene,
  CutsceneBeat,
  CutsceneBottomDeckMode,
  CutsceneBubbleStyle,
  CutsceneLayerBlendMode,
  CutsceneLayerKind,
  NarrativeCharacter,
  SpriteAuraStyle,
} from '../../../../services/campaignService';

export const PREVIEW_TYPEWRITER_CHARS_PER_SEC = 58;
export const CUTSCENE_ASSET_DND_MIME = 'application/x-spa-cutscene-asset';

export type StageSelectionEntry =
  | { kind: 'layer'; id: string }
  | { kind: 'bubble'; id: string };

export type SelectedStageItem =
  | StageSelectionEntry
  | { kind: 'deck' }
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

export function createBlankBeat(
  cutsceneId: number,
  beatOrder: number,
  backdropOverride?: string
): CutsceneBeat {
  return {
    id: 0,
    cutsceneId,
    beatOrder,
    leftCharacterId: null,
    leftExpression: 'neutral',
    rightCharacterId: null,
    rightExpression: 'neutral',
    activeSide: 'left',
    dialogueText: '',
    audioPath: '',
    stageCueJson: backdropOverride ? { backdropOverride } : {},
    layers: [],
    bubbles: [],
    bottom_deck: { mode: 'hidden', header: '', body: '' },
  };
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
  { value: 'hidden', label: 'Hidden' },
  { value: 'monologue', label: 'Monologue' },
  { value: 'datadoc', label: 'Datadoc' },
];

export const BACKDROP_PRESETS = [
  { value: '', label: 'Use Cutscene Default' },
  { value: 'blank', label: 'Blank Canvas' },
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

export function cloneBeatWithFreshIds(
  src: CutsceneBeat,
  options?: { keepBubbles?: boolean; hideDeck?: boolean; clearAudio?: boolean }
): CutsceneBeat {
  const keepBubbles = options?.keepBubbles !== false;
  const hideDeck = options?.hideDeck === true;
  const clearAudio = options?.clearAudio === true;
  const copy: CutsceneBeat = {
    ...src,
    id: 0,
    leftCharacterId: null,
    rightCharacterId: null,
    dialogueText: '',
    audioPath: clearAudio ? '' : src.audioPath,
    stageCueJson: src.stageCueJson ? JSON.parse(JSON.stringify(src.stageCueJson)) : {},
    layers: Array.isArray(src.layers)
      ? src.layers.map((l) => {
          const cloned = JSON.parse(JSON.stringify(l));
          return {
            ...cloned,
            track_id: l.track_id || l.id,
            id: createStudioItemId('lyr'),
          };
        })
      : [],
    bubbles:
      keepBubbles && Array.isArray(src.bubbles)
        ? src.bubbles.map((b) => ({
            ...JSON.parse(JSON.stringify(b)),
            id: createStudioItemId('bbl'),
          }))
        : [],
    bottom_deck: hideDeck
      ? { mode: 'hidden', header: '', body: '' }
      : src.bottom_deck
      ? JSON.parse(JSON.stringify(src.bottom_deck))
      : { mode: 'hidden', header: '', body: '' },
  };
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
        layers: b.layers ? JSON.parse(JSON.stringify(b.layers)) : [],
        bubbles: b.bubbles ? JSON.parse(JSON.stringify(b.bubbles)) : [],
        bottom_deck: b.bottom_deck
          ? JSON.parse(JSON.stringify(b.bottom_deck))
          : { mode: 'hidden', header: '', body: '' },
      })),
  };
}

export function matchCharacterBySpeakerToken(
  token: string,
  characters: NarrativeCharacter[]
): NarrativeCharacter | null {
  const clean = token.trim().toLowerCase();
  if (!clean) return null;
  const exact = characters.find(
    (c) => c.slug.toLowerCase() === clean || c.name.toLowerCase() === clean
  );
  if (exact) return exact;
  const wordMatch = characters.find((c) => {
    const words = [
      ...c.name.toLowerCase().split(/[\s._-]+/),
      ...c.slug.toLowerCase().split(/[\s._-]+/),
    ].filter(Boolean);
    return words.includes(clean);
  });
  if (wordMatch) return wordMatch;
  return (
    characters.find(
      (c) => c.name.toLowerCase().includes(clean) || c.slug.toLowerCase().includes(clean)
    ) ?? null
  );
}

export function beatHasDialogueText(beat: CutsceneBeat | null | undefined): boolean {
  if (!beat) return false;
  if (beat.bottom_deck && beat.bottom_deck.mode !== 'hidden' && (beat.bottom_deck.body || '').trim()) {
    return true;
  }
  if (Array.isArray(beat.bubbles) && beat.bubbles.some((b) => (b.text || '').trim().length > 0)) {
    return true;
  }
  return false;
}

export interface ParsedScriptCues {
  screenShake?: boolean;
  radioFilter?: boolean;
  flash?: boolean;
  sfxName?: string;
}

export interface ParsedScriptLine {
  speakerRaw: string;
  matchedChar: NarrativeCharacter | null;
  expression: string;
  dialogueText: string;
  cues: ParsedScriptCues;
}

const INLINE_CUE_RE = /\[(SHAKE|RADIO|FLASH|SFX\s*:\s*([^\]]+))\]/gi;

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
    const rawDialogue = match[3].trim();

    const cues: ParsedScriptCues = {};
    const dialogueText = rawDialogue
      .replace(INLINE_CUE_RE, (_whole, token: string, sfxArg?: string) => {
        const upper = token.trim().toUpperCase();
        if (upper === 'SHAKE') cues.screenShake = true;
        else if (upper === 'RADIO') cues.radioFilter = true;
        else if (upper === 'FLASH') cues.flash = true;
        else if (upper.startsWith('SFX') && sfxArg) {
          cues.sfxName = sfxArg.trim();
        }
        return '';
      })
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!dialogueText) continue;
    result.push({
      speakerRaw,
      matchedChar: matchCharacterBySpeakerToken(speakerRaw, characters),
      expression,
      dialogueText,
      cues,
    });
  }
  return result;
}
