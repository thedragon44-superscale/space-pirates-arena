// src/components/campaign/factionStyles.ts
import { NarrativeCharacter } from '../../services/campaignService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';

export interface FactionFrameTheme {
  id: string;
  label: string;
  accentHex: string;
  borderClass: string;
  glowStyle: string;
  badgeClass: string;
  barGradient: string;
  nameClass: string;
}

export const FACTION_FRAME_THEMES: Record<string, FactionFrameTheme> = {
  corsair: {
    id: 'corsair',
    label: 'Free Corsair',
    accentHex: '#34d399',
    borderClass: 'border-emerald-400/70',
    glowStyle: '0 0 28px rgba(52,211,153,0.32)',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
    barGradient: 'from-emerald-400 via-cyan-400 to-transparent',
    nameClass: 'text-emerald-200',
  },
  iun: {
    id: 'iun',
    label: 'IUN Peacekeeper',
    accentHex: '#38bdf8',
    borderClass: 'border-sky-400/70',
    glowStyle: '0 0 28px rgba(56,189,248,0.32)',
    badgeClass: 'bg-sky-500/20 border-sky-400/50 text-sky-200',
    barGradient: 'from-sky-400 via-blue-400 to-transparent',
    nameClass: 'text-sky-200',
  },
  voss: {
    id: 'voss',
    label: 'Voss Syndicate',
    accentHex: '#f97316',
    borderClass: 'border-orange-400/70',
    glowStyle: '0 0 28px rgba(249,115,22,0.32)',
    badgeClass: 'bg-orange-500/20 border-orange-400/50 text-orange-200',
    barGradient: 'from-orange-400 via-amber-500 to-transparent',
    nameClass: 'text-orange-200',
  },
  cloud: {
    id: 'cloud',
    label: 'Cloud Leagues',
    accentHex: '#a855f7',
    borderClass: 'border-purple-400/70',
    glowStyle: '0 0 28px rgba(168,85,247,0.34)',
    badgeClass: 'bg-purple-500/20 border-purple-400/50 text-purple-200',
    barGradient: 'from-purple-400 via-fuchsia-400 to-transparent',
    nameClass: 'text-purple-200',
  },
  vesper: {
    id: 'vesper',
    label: 'Royal Vesper',
    accentHex: '#fbbf24',
    borderClass: 'border-amber-400/75',
    glowStyle: '0 0 30px rgba(251,191,36,0.35)',
    badgeClass: 'bg-amber-500/20 border-amber-400/55 text-amber-200',
    barGradient: 'from-amber-400 via-rose-400 to-transparent',
    nameClass: 'text-amber-200',
  },
};

export function getFactionTheme(frameStyle?: string | null): FactionFrameTheme {
  const key = (frameStyle || 'corsair').toLowerCase().trim();
  return FACTION_FRAME_THEMES[key] || FACTION_FRAME_THEMES.corsair;
}

export function resolvePortraitPath(
  character: NarrativeCharacter | null | undefined,
  expressionTag?: string | null
): string {
  if (!character) return '';
  const want = (expressionTag || 'neutral').toLowerCase().trim();
  const exact = character.expressions.find(
    (e) => e.expressionTag.toLowerCase().trim() === want && e.spritePath
  );
  if (exact) return resolveNarrativeMediaUrl(exact.spritePath);
  const neutral = character.expressions.find(
    (e) => e.expressionTag.toLowerCase().trim() === 'neutral' && e.spritePath
  );
  if (neutral) return resolveNarrativeMediaUrl(neutral.spritePath);
  if (character.expressions[0]?.spritePath) {
    return resolveNarrativeMediaUrl(character.expressions[0].spritePath);
  }
  if (character.portraitBasePath) {
    return resolveNarrativeMediaUrl(
      `${character.portraitBasePath.replace(/\/$/, '')}/${want || 'neutral'}.svg`
    );
  }
  return '';
}

export function resolveBackdropStyle(backdropPath?: string | null): string {
  const key = (backdropPath || 'nebula_cyan').trim();
  switch (key) {
    case 'nebula_amber':
      return 'radial-gradient(ellipse 75% 65% at 75% 28%, rgba(249,115,22,0.24), transparent 65%), radial-gradient(ellipse 65% 60% at 22% 72%, rgba(245,158,11,0.16), transparent 65%), #060811';
    case 'nebula_violet':
      return 'radial-gradient(ellipse 75% 65% at 72% 30%, rgba(168,85,247,0.26), transparent 65%), radial-gradient(ellipse 65% 60% at 25% 75%, rgba(56,189,248,0.16), transparent 65%), #060612';
    case 'nebula_gold':
      return 'radial-gradient(ellipse 75% 65% at 70% 25%, rgba(251,191,36,0.24), transparent 65%), radial-gradient(ellipse 65% 60% at 25% 78%, rgba(244,63,94,0.14), transparent 65%), #08070f';
    case 'nebula_crimson':
      return 'radial-gradient(ellipse 75% 65% at 72% 28%, rgba(244,63,94,0.28), transparent 65%), radial-gradient(ellipse 65% 60% at 25% 75%, rgba(251,191,36,0.16), transparent 65%), #0b060d';
    default:
      return 'radial-gradient(ellipse 75% 65% at 74% 28%, rgba(34,211,238,0.22), transparent 65%), radial-gradient(ellipse 65% 60% at 24% 72%, rgba(52,211,153,0.16), transparent 65%), #050811';
  }
}
