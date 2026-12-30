// src/components/admin/cosmeticKitStudio/KitStudioToolbar.tsx
// Top Broadcast Deck command bar for PilotCosmeticKitStudio.

import React from 'react';
import { Flame, Palette, Plus, SlidersHorizontal, Zap } from 'lucide-react';
import type { SPACosmeticKit } from '../../../services/spaService';
import {
  DeckButton,
  TacticalSelect,
  type TacticalSelectOption,
} from '@/components/admin/ui';

export interface KitStudioToolbarProps {
  draftKit: SPACosmeticKit | null;
  kitSelectOptions: TacticalSelectOption[];
  previewUnitOptions: TacticalSelectOption[];
  effectiveUnit: string;
  busy: boolean;
  savingKit: boolean;
  configOpen: boolean;
  onSelectKitValue: (val: string) => void;
  onNewDraft: () => void;
  onChangePreviewUnit: (unit: string) => void;
  onTriggerShieldImpact: () => void;
  onTriggerExplosion: () => void;
  onToggleConfig: () => void;
}

export const KitStudioToolbar: React.FC<KitStudioToolbarProps> = ({
  draftKit,
  kitSelectOptions,
  previewUnitOptions,
  effectiveUnit,
  busy,
  savingKit,
  configOpen,
  onSelectKitValue,
  onNewDraft,
  onChangePreviewUnit,
  onTriggerShieldImpact,
  onTriggerExplosion,
  onToggleConfig,
}) => (
  <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-2.5 py-2">
    <div className="flex flex-wrap items-center gap-2 min-w-0">
      <div className="flex items-center gap-1.5 shrink-0 pr-1 border-r border-[var(--spa-border-dim)]">
        <Palette className="size-4 text-[var(--spa-cyan)] shrink-0" />
        <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)]">
          Cosmetic Kit Studio
        </span>
      </div>

      <div className="w-[240px] min-w-[180px]">
        <TacticalSelect
          size="sm"
          searchable
          accent="cyan"
          ariaLabel="Bound Cosmetic Kit"
          placeholder="Select bound kit..."
          searchPlaceholder="Filter kits..."
          disabled={busy || savingKit}
          value={draftKit ? (draftKit.id > 0 ? String(draftKit.id) : '__draft__') : '0'}
          options={kitSelectOptions}
          onValueChange={onSelectKitValue}
        />
      </div>

      <DeckButton
        size="sm"
        variant="cyan"
        disabled={busy || savingKit}
        onClick={onNewDraft}
      >
        <Plus className="size-3" />
        <span>New Draft</span>
      </DeckButton>
    </div>

    <div className="flex flex-wrap items-center gap-1.5">
      <div className="w-[170px]">
        <TacticalSelect
          size="sm"
          searchable
          accent="amber"
          ariaLabel="Preview Ship Hull"
          placeholder="Preview hull..."
          searchPlaceholder="Filter hulls..."
          value={effectiveUnit}
          options={previewUnitOptions}
          onValueChange={onChangePreviewUnit}
        />
      </div>

      <DeckButton
        size="sm"
        variant="secondary"
        onClick={onTriggerShieldImpact}
      >
        <Zap className="size-3 text-sky-300" />
        <span>Shield Ripple</span>
      </DeckButton>

      <DeckButton
        size="sm"
        variant="secondary"
        onClick={onTriggerExplosion}
      >
        <Flame className="size-3 text-orange-300" />
        <span>Test Death FX</span>
      </DeckButton>

      <DeckButton
        size="sm"
        variant="cyan"
        active={configOpen}
        onClick={onToggleConfig}
      >
        <SlidersHorizontal className="size-3" />
        <span>{configOpen ? 'Hide Config' : 'Kit Configurator'}</span>
      </DeckButton>
    </div>
  </div>
);
