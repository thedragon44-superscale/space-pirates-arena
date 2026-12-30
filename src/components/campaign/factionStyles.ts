// src/components/campaign/factionStyles.ts
import type React from 'react';
import {
  ExpressionFramingConfig,
  NarrativeCharacter,
  SpriteAuraStyle,
  SpriteFraming,
} from '../../services/campaignService';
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
  const expressions = Array.isArray(character.expressions) ? character.expressions : [];
  const want = (expressionTag || 'neutral').toLowerCase().trim();
  const exact = expressions.find(
    (e) => e.expressionTag.toLowerCase().trim() === want && e.spritePath
  );
  if (exact) return resolveNarrativeMediaUrl(exact.spritePath);
  const neutral = expressions.find(
    (e) => e.expressionTag.toLowerCase().trim() === 'neutral' && e.spritePath
  );
  if (neutral) return resolveNarrativeMediaUrl(neutral.spritePath);
  const first = expressions.find((e) => Boolean(e.spritePath));
  if (first?.spritePath) {
    return resolveNarrativeMediaUrl(first.spritePath);
  }
  const basePath = (character.portraitBasePath || '').trim();
  if (basePath && /\.(png|webp|jpe?g|svg)(\?.*)?$/i.test(basePath)) {
    return resolveNarrativeMediaUrl(basePath);
  }
  return '';
}

export function defaultSpriteFraming(defaultFlipX = false): SpriteFraming {
  return {
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    flipX: defaultFlipX,
  };
}

export function mergeSpriteFraming(
  base: SpriteFraming,
  override?: Partial<SpriteFraming> | null
): SpriteFraming {
  if (!override) return base;
  return {
    scale:
      typeof override.scale === 'number' && Number.isFinite(override.scale)
        ? Math.max(0.4, Math.min(3.5, override.scale))
        : base.scale,
    offsetX:
      typeof override.offsetX === 'number' && Number.isFinite(override.offsetX)
        ? Math.max(-100, Math.min(100, override.offsetX))
        : base.offsetX,
    offsetY:
      typeof override.offsetY === 'number' && Number.isFinite(override.offsetY)
        ? Math.max(-100, Math.min(100, override.offsetY))
        : base.offsetY,
    flipX: typeof override.flipX === 'boolean' ? override.flipX : base.flipX,
  };
}

export function resolveExpressionFraming(
  character: NarrativeCharacter | null | undefined,
  expressionTag: string | null | undefined,
  mode: 'stage' | 'comms',
  defaultFlipX = false
): SpriteFraming {
  const base = defaultSpriteFraming(defaultFlipX);
  if (!character) return base;
  const expressions = Array.isArray(character.expressions) ? character.expressions : [];
  const want = (expressionTag || 'neutral').toLowerCase().trim();
  const expr =
    expressions.find((e) => e.expressionTag.toLowerCase().trim() === want) ||
    expressions.find((e) => e.expressionTag.toLowerCase().trim() === 'neutral') ||
    expressions[0];
  const cfg = expr?.framingJson as ExpressionFramingConfig | undefined;
  return mergeSpriteFraming(base, cfg?.[mode]);
}

export function parseCommsFramingJson(
  rawJson: string | undefined,
  defaultFlipX = false
): SpriteFraming {
  const base = defaultSpriteFraming(defaultFlipX);
  if (!rawJson || !rawJson.trim()) return base;
  try {
    const parsed = JSON.parse(rawJson) as ExpressionFramingConfig & Partial<SpriteFraming>;
    if (parsed.comms) {
      return mergeSpriteFraming(base, parsed.comms);
    }
    return mergeSpriteFraming(base, parsed);
  } catch {
    return base;
  }
}

export function buildSpriteTransformStyle(framing: SpriteFraming): React.CSSProperties {
  const scale = Number.isFinite(framing.scale) ? framing.scale : 1;
  const ox = Number.isFinite(framing.offsetX) ? framing.offsetX : 0;
  const oy = Number.isFinite(framing.offsetY) ? framing.offsetY : 0;
  const flip = framing.flipX ? -1 : 1;
  return {
    transform: `translate(${ox}%, ${oy}%) scale(${flip * scale}, ${scale})`,
    transformOrigin: 'center center',
  };
}

export function buildSpriteAuraFilter(
  aura?: SpriteAuraStyle,
  fallbackHex?: string,
  isDimmed?: boolean
): string {
  const parts: string[] = [];
  const mode = aura?.mode ?? 'none';
  const color = (aura?.color || '').trim() || (fallbackHex || '').trim() || '#34d399';

  if (mode === 'outline' || mode === 'both') {
    const rawT = typeof aura?.thickness === 'number' && Number.isFinite(aura.thickness) ? aura.thickness : 2;
    const t = Math.max(1, Math.min(4, Math.round(rawT)));
    parts.push(
      `drop-shadow(${t}px ${t}px 0 ${color})`,
      `drop-shadow(-${t}px ${t}px 0 ${color})`,
      `drop-shadow(${t}px -${t}px 0 ${color})`,
      `drop-shadow(-${t}px -${t}px 0 ${color})`
    );
  }

  if (mode === 'aura' || mode === 'both') {
    const rawR = typeof aura?.glowRadius === 'number' && Number.isFinite(aura.glowRadius) ? aura.glowRadius : 16;
    const r = Math.max(8, Math.min(32, Math.round(rawR)));
    const rOuter = Math.round(r * 1.8);
    parts.push(
      `drop-shadow(0 0 ${r}px ${color})`,
      `drop-shadow(0 0 ${rOuter}px ${color})`
    );
  }

  if (isDimmed) {
    parts.push('brightness(0.65)', 'saturate(0.85)');
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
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
