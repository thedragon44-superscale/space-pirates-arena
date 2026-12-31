// src/components/admin/cosmeticKitStudio/tabs/KitIdentityTab.tsx
// Tab 1: Kit Identity, Team/Lore Faction, GLB URL, Starter Archetypes, Color Harmony & JSON Drawer.

import React from 'react';
import { Wand2 } from 'lucide-react';
import type { LoreNation } from '../../../../services/spaService';
import type { CosmeticKitRarity } from '../../../../renderer/webgl2/cosmeticKitLut';
import {
  DeckButton,
  TacticalField,
  TacticalSegmentedControl,
  TacticalSelect,
  type TacticalSelectOption,
  ValidatedJsonDrawer,
} from '@/components/admin/ui';
import {
  type ColorHarmonyMode,
  STARTER_KIT_ARCHETYPES,
} from '@/constants/cosmeticKitPresets';
import {
  DECK_INPUT_CLS,
  type KitTabUpdateProps,
  RARITY_SEGMENT_OPTIONS,
} from '../cosmeticStudioUtils';

export interface KitIdentityTabProps extends KitTabUpdateProps {
  nationSelectOptions: TacticalSelectOption[];
  selectedTeamNation: LoreNation | null;
  teamCrestUrl: string | null | undefined;
  jsonDrawerValue: Record<string, unknown>;
  onApplyArchetype: (archetypeId: string) => void;
  onApplyHarmony: (mode: ColorHarmonyMode) => void;
  onJsonDrawerChange: (parsedObj: unknown) => void;
  onJsonValidityChange: (valid: boolean) => void;
}

export const KitIdentityTab: React.FC<KitIdentityTabProps> = ({
  draftKit,
  updateField,
  nationSelectOptions,
  selectedTeamNation,
  teamCrestUrl,
  jsonDrawerValue,
  onApplyArchetype,
  onApplyHarmony,
  onJsonDrawerChange,
  onJsonValidityChange,
}) => (
  <div className="flex flex-col gap-2.5">
    <TacticalField label="Kit Display Name" helpKey="kit.id.displayName">
      <input
        className={DECK_INPUT_CLS}
        value={draftKit.displayName}
        onChange={(e) => updateField('displayName', e.target.value)}
        placeholder="Vance Crimson Ace"
      />
    </TacticalField>

    <TacticalField label="Slug" helpKey="kit.id.slug">
      <input
        className={DECK_INPUT_CLS}
        value={draftKit.slug}
        onChange={(e) => updateField('slug', e.target.value)}
        placeholder="vance_crimson_ace"
      />
    </TacticalField>

    <TacticalField label="Rarity Tier" helpKey="kit.id.rarity">
      <TacticalSegmentedControl
        value={draftKit.rarity}
        onValueChange={(v) => updateField('rarity', v as CosmeticKitRarity)}
        options={RARITY_SEGMENT_OPTIONS}
        accent="amber"
        size="sm"
        fullWidth
        ariaLabel="Kit Rarity"
      />
    </TacticalField>

    <TacticalField
      label="Team / Lore Faction"
      helpKey="kit.id.teamFactionKey"
      headerRight={
        teamCrestUrl ? (
          <img
            src={teamCrestUrl}
            alt={selectedTeamNation?.name || 'Crest'}
            className="size-4 object-contain"
          />
        ) : undefined
      }
      hint="Binds esports team / LoreNation crest automatically to shield & card."
    >
      <TacticalSelect
        size="sm"
        searchable
        accent="magenta"
        ariaLabel="Team or Lore Faction"
        placeholder="None (Unbound)"
        searchPlaceholder="Filter nations & teams..."
        value={draftKit.teamFactionKey || ''}
        options={nationSelectOptions}
        onValueChange={(v) => updateField('teamFactionKey', v)}
      />
    </TacticalField>

    <TacticalField label="Optional .GLB Mesh URL" helpKey="kit.id.glbAssetUrl">
      <input
        className={DECK_INPUT_CLS}
        value={draftKit.glbAssetUrl}
        onChange={(e) => updateField('glbAssetUrl', e.target.value)}
        placeholder="https://.../hull.glb"
      />
    </TacticalField>

    <TacticalField
      label="Starter Archetypes"
      helpKey="kit.id.starterArchetypes"
      headerRight={<Wand2 className="size-3 text-[var(--spa-amber)]" />}
    >
      <div className="flex flex-wrap gap-1">
        {STARTER_KIT_ARCHETYPES.map((arch) => (
          <DeckButton
            key={arch.id}
            size="sm"
            variant="outline"
            onClick={() => onApplyArchetype(arch.id)}
          >
            {arch.label}
          </DeckButton>
        ))}
      </div>
    </TacticalField>

    <TacticalField
      label="Color Harmony Auto-Fill"
      helpKey="kit.id.colorHarmony"
      hint={`Derives coordinated palette from Primary (${draftKit.primaryHex || '#22d3ee'}).`}
    >
      <div className="grid grid-cols-3 gap-1">
        {(['complementary', 'analogous', 'triadic'] as const).map((mode) => (
          <DeckButton
            key={mode}
            size="sm"
            variant="cyan"
            onClick={() => onApplyHarmony(mode)}
          >
            {mode}
          </DeckButton>
        ))}
      </div>
    </TacticalField>

    <ValidatedJsonDrawer
      label="Kit v2 JSON Import / Edit"
      value={jsonDrawerValue}
      onChangeValid={onJsonDrawerChange}
      onValidityChange={onJsonValidityChange}
      rows={8}
    />
  </div>
);
