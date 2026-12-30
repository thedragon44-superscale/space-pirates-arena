// src/components/admin/panels/loginSpread/loginSpreadUtils.ts
import React from 'react';
import type { LoginShowcaseConfig } from '@/services/loginShowcaseService';
import { cn } from '@/lib/utils';

export type PickerTarget =
  | { kind: 'slide'; index: number; currentPath?: string }
  | { kind: 'crest'; index: number; currentPath?: string }
  | { kind: 'wildCardFallback'; currentPath?: string };

export function charCount(value: string): number {
  return Array.from(value).length;
}

export function makeUniqueId(prefix: string, existing: ReadonlyArray<{ id: string }>): string {
  const taken = new Set(existing.map((it) => it.id));
  for (let i = 1; i < 999; i++) {
    const candidate = `${prefix}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${prefix}-${Date.now()}`;
}

export function serializeComparable(cfg: LoginShowcaseConfig | null): string {
  if (!cfg) return '';
  return JSON.stringify({
    issueLabel: cfg.issueLabel,
    mastheadTag: cfg.mastheadTag,
    heroSlides: cfg.heroSlides.map((s, idx) => ({
      id: s.id,
      assetId: s.assetId,
      tabLabel: s.tabLabel,
      subTag: s.subTag,
      kicker: s.kicker,
      headline: s.headline,
      caption: s.caption,
      sortOrder: idx,
      enabled: s.enabled,
    })),
    wildCard: {
      title: cfg.wildCard.title,
      fallbackAssetId: cfg.wildCard.fallbackAssetId,
      crests: cfg.wildCard.crests.map((c, idx) => ({
        id: c.id,
        assetId: c.assetId,
        code: c.code,
        name: c.name,
        caption: c.caption,
        accentColor: c.accentColor,
        sortOrder: idx,
        enabled: c.enabled,
      })),
    },
  });
}

export interface FieldCounterProps {
  value: string;
  max: number;
  error?: string;
}

export const FieldCounter: React.FC<FieldCounterProps> = ({ value, max, error }) => {
  const count = charCount(value.trim());
  const over = count > max;
  return (
    <span
      className={cn(
        'font-mono text-[10px] tabular-nums',
        over || error ? 'text-[var(--spa-danger)] font-bold' : 'text-[var(--spa-text-muted)]'
      )}
    >
      {error ? `${error} · ` : ''}
      {count}/{max}
    </span>
  );
};
