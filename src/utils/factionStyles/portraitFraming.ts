// src/utils/factionStyles/portraitFraming.ts
// Shared character portrait URL resolution, sprite framing, CSS transform, and aura filter helpers.
import type React from 'react';
import type {
  ExpressionFramingConfig,
  NarrativeCharacter,
  SpriteAuraStyle,
  SpriteFraming,
} from '@/services/campaignService';
import { resolveNarrativeMediaUrl } from '../mediaUrl';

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
    const rawT =
      typeof aura?.thickness === 'number' && Number.isFinite(aura.thickness)
        ? aura.thickness
        : 2;
    const t = Math.max(1, Math.min(4, Math.round(rawT)));
    parts.push(
      `drop-shadow(${t}px ${t}px 0 ${color})`,
      `drop-shadow(-${t}px ${t}px 0 ${color})`,
      `drop-shadow(${t}px -${t}px 0 ${color})`,
      `drop-shadow(-${t}px -${t}px 0 ${color})`
    );
  }

  if (mode === 'aura' || mode === 'both') {
    const rawR =
      typeof aura?.glowRadius === 'number' && Number.isFinite(aura.glowRadius)
        ? aura.glowRadius
        : 16;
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
