import React, { useState } from 'react';
import { Palette, RotateCcw } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { DeckIconButton, TacticalMediaSlot } from '@/components/admin/ui';
import type { LoreNation, SPACosmeticKit, SPAUnitConfig } from '../../../../services/spaService';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotProfile,
  PilotRank,
} from '../../../../services/pilotAdminService';
import type { buildUnitModifierRegistryMap } from '../../../../utils/unitStatModifiers';
import type { defaultSpriteFraming } from '../../../campaign/factionStyles';
import { PilotCollectorCard } from '../../../barracks/PilotCollectorCard';
import { PilotCcgCard } from '../../../common/PilotCcgCard';
import { ColorSwatchPicker } from '../../../common/color/ColorSwatchPicker';

export interface PilotPreviewColumnProps {
  pilotDraft: PilotProfile;
  selectedRank?: PilotRank;
  selectedFaction?: LoreNation;
  nationLabelsByKey: Map<string, string>;
  doctrinesById: Map<number, CatalogDoctrine>;
  skillsById: Map<number, CatalogSkill>;
  perksById: Map<number, CatalogPerk>;
  unitModifierRegistryMap: ReturnType<typeof buildUnitModifierRegistryMap>;
  cosmeticKitDraft: SPACosmeticKit | null;
  stockFlagship?: SPAUnitConfig | null;
  activePortraitFraming: ReturnType<typeof defaultSpriteFraming>;
  busy: boolean;
  onUpdateDraft: React.Dispatch<React.SetStateAction<PilotProfile>>;
  onError: (msg: string) => void;
}

export const PilotPreviewColumn: React.FC<PilotPreviewColumnProps> = ({
  pilotDraft,
  selectedRank,
  selectedFaction,
  nationLabelsByKey,
  doctrinesById,
  skillsById,
  perksById,
  unitModifierRegistryMap,
  cosmeticKitDraft,
  stockFlagship,
  activePortraitFraming,
  busy,
  onUpdateDraft,
  onError,
}) => {
  const [previewCardMode, setPreviewCardMode] = useState<'ccg' | 'collector'>('ccg');

  return (
    <div className="lg:w-[232px] xl:w-[260px] shrink-0 flex flex-col rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] min-h-0 overflow-hidden">
      <div className="shrink-0 px-3 pt-2.5 pb-2 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex items-center justify-between gap-2">
        <span className="font-mono text-[9px] font-bold uppercase text-[var(--spa-text-muted)]">
          [LIVE 2:3 PREVIEW]
        </span>
        <ToggleGroup
          value={[previewCardMode]}
          onValueChange={(vals) => {
            const next = vals[0] as 'ccg' | 'collector' | undefined;
            if (next === 'ccg' || next === 'collector') setPreviewCardMode(next);
          }}
          variant="outline"
          size="xs"
          aria-label="Live card preview mode"
        >
          <ToggleGroupItem
            value="ccg"
            className="h-5 px-2 font-display text-[9px] font-bold uppercase tracking-wider data-pressed:border-[var(--spa-amber)] data-pressed:bg-[var(--spa-amber-dim)] data-pressed:text-[var(--spa-amber-hot)]"
          >
            CCG
          </ToggleGroupItem>
          <ToggleGroupItem
            value="collector"
            className="h-5 px-2 font-display text-[9px] font-bold uppercase tracking-wider data-pressed:border-[var(--spa-cyan)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:text-[var(--spa-cyan)]"
          >
            ART
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3">
        <div className="flex flex-col items-center">
          <div className="w-full max-w-[232px]">
            {previewCardMode === 'ccg' ? (
              <PilotCcgCard
                pilot={pilotDraft}
                rank={selectedRank}
                faction={selectedFaction}
                factionLabel={
                  nationLabelsByKey.get(pilotDraft.factionSlug) ?? pilotDraft.factionSlug
                }
                doctrinesById={doctrinesById}
                skillsById={skillsById}
                perksById={perksById}
                unitModifierRegistryMap={unitModifierRegistryMap}
                cosmeticKit={cosmeticKitDraft}
                stockFlagship={stockFlagship}
              />
            ) : (
              <PilotCollectorCard
                pilot={pilotDraft}
                rank={selectedRank}
                faction={selectedFaction}
                cosmeticKit={cosmeticKitDraft}
              />
            )}
          </div>
        </div>

        <TacticalMediaSlot
          variant="portrait"
          category="portrait"
          label="Pilot Sprite"
          helperText="PNG/JPG/WebP • AI cutout → RGBA WebP"
          value={pilotDraft.portraitAssetKey}
          framing={activePortraitFraming}
          tags={['pilot', pilotDraft.slug || 'draft', pilotDraft.factionSlug || 'independent']}
          fit="contain"
          compact
          disabled={busy}
          pickerTitle="Select Pilot Sprite Asset"
          alphaCutout={{ defaultMode: 'ai', defaultAspect: 'portrait_3_4', maxDim: 1024 }}
          onChange={(path) => onUpdateDraft((prev) => ({ ...prev, portraitAssetKey: path }))}
          onError={onError}
        />

        <TacticalMediaSlot
          variant="backdrop"
          category="backdrop"
          label="Card Backdrop"
          helperText="Bridge / deep-space bg"
          value={pilotDraft.backgroundAssetKey || ''}
          tags={['pilot_bg', pilotDraft.slug || 'draft', pilotDraft.factionSlug || 'independent']}
          fit="cover"
          compact
          disabled={busy}
          pickerTitle="Select Pilot Card Background"
          onChange={(path) => onUpdateDraft((prev) => ({ ...prev, backgroundAssetKey: path }))}
          onError={onError}
        />

        {/* Compact Card Color Overrides */}
        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-2 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase text-[var(--spa-amber-hot)]">
            <Palette className="size-3" />
            <span>[CARD COLOR OVERRIDES]</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">FRAME</span>
            <div className="flex items-center gap-1">
              <ColorSwatchPicker
                value={pilotDraft.cardFrameColor || selectedRank?.accentColor || '#9aa3b5'}
                onChange={(hex) => onUpdateDraft((prev) => ({ ...prev, cardFrameColor: hex }))}
                title="Pilot Card Frame Color"
                showHexLabel
              />
              {pilotDraft.cardFrameColor && (
                <DeckIconButton
                  size="sm"
                  variant="outline"
                  title="Inherit Rank color"
                  onClick={() => onUpdateDraft((prev) => ({ ...prev, cardFrameColor: '' }))}
                >
                  <RotateCcw className="size-3" />
                </DeckIconButton>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">RAIL</span>
            <div className="flex items-center gap-1">
              <ColorSwatchPicker
                value={pilotDraft.cardRailColor || selectedFaction?.accentColor || '#00e5ff'}
                onChange={(hex) => onUpdateDraft((prev) => ({ ...prev, cardRailColor: hex }))}
                title="Pilot Card Side-Rail Color"
                showHexLabel
              />
              {pilotDraft.cardRailColor && (
                <DeckIconButton
                  size="sm"
                  variant="outline"
                  title="Inherit Faction color"
                  onClick={() => onUpdateDraft((prev) => ({ ...prev, cardRailColor: '' }))}
                >
                  <RotateCcw className="size-3" />
                </DeckIconButton>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
