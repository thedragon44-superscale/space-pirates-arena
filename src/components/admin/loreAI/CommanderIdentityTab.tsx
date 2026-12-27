import React from 'react';
import { cn } from '@/lib/utils';
import { SpriteFramingDeck, TacticalField, TacticalMediaSlot, TacticalSelect } from '../ui';
import type { CommanderDraft, SelectOption } from './loreAIUtils';

export interface CommanderIdentityTabProps {
  draft: CommanderDraft;
  savedBaseline: CommanderDraft | null;
  navyOptions: SelectOption[];
  rankOptions: SelectOption[];
  portraitUploadTags: string[];
  onUpdateDraft: (updater: (prev: CommanderDraft) => CommanderDraft) => void;
  onPortraitUploaded: (filePath: string, label: string) => void;
  onError: (msg: string) => void;
}

export const CommanderIdentityTab: React.FC<CommanderIdentityTabProps> = ({
  draft,
  savedBaseline,
  navyOptions,
  rankOptions,
  portraitUploadTags,
  onUpdateDraft,
  onPortraitUploaded,
  onError,
}) => {
  return (
    <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <TacticalField
          fieldId="lore.name"
          helpKey="lore.name"
          label="Commander Name"
          dirty={Boolean(savedBaseline && draft.name !== savedBaseline.name)}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () => onUpdateDraft((p) => ({ ...p, name: savedBaseline.name }))
              : undefined
          }
        >
          <input
            type="text"
            value={draft.name}
            onChange={(e) => onUpdateDraft((p) => ({ ...p, name: e.target.value }))}
            placeholder="e.g. Vexara Solis"
            className={cn(
              'spa-input-deck h-8 w-full px-2.5 text-xs font-semibold',
              savedBaseline &&
                draft.name !== savedBaseline.name &&
                'border-l-4 border-l-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
            )}
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.callsign"
          helpKey="lore.callsign"
          label="Callsign"
          dirty={Boolean(savedBaseline && draft.callsign !== savedBaseline.callsign)}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () => onUpdateDraft((p) => ({ ...p, callsign: savedBaseline.callsign }))
              : undefined
          }
        >
          <input
            type="text"
            value={draft.callsign}
            onChange={(e) => onUpdateDraft((p) => ({ ...p, callsign: e.target.value }))}
            placeholder="e.g. Iron Tide"
            className={cn(
              'spa-input-deck h-8 w-full px-2.5 text-xs',
              savedBaseline &&
                draft.callsign !== savedBaseline.callsign &&
                'border-l-4 border-l-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
            )}
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.navyId"
          helpKey="lore.navyId"
          label="Navy"
          dirty={Boolean(savedBaseline && draft.navyId !== savedBaseline.navyId)}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () => onUpdateDraft((p) => ({ ...p, navyId: savedBaseline.navyId }))
              : undefined
          }
        >
          <TacticalSelect
            size="md"
            accent="amber"
            dirty={Boolean(savedBaseline && draft.navyId !== savedBaseline.navyId)}
            value={String(draft.navyId)}
            options={navyOptions}
            onValueChange={(val) => onUpdateDraft((p) => ({ ...p, navyId: Number(val) }))}
            ariaLabel="Commander Navy"
            placeholder="Select navy..."
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.rankId"
          helpKey="lore.rankId"
          label="Naval Rank"
          dirty={Boolean(savedBaseline && draft.rankId !== savedBaseline.rankId)}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () => onUpdateDraft((p) => ({ ...p, rankId: savedBaseline.rankId }))
              : undefined
          }
        >
          <TacticalSelect
            size="md"
            accent="cyan"
            dirty={Boolean(savedBaseline && draft.rankId !== savedBaseline.rankId)}
            value={String(draft.rankId)}
            options={rankOptions}
            onValueChange={(val) => onUpdateDraft((p) => ({ ...p, rankId: Number(val) }))}
            ariaLabel="Commander Naval Rank"
            placeholder="Select rank..."
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.bio"
          helpKey="lore.bio"
          label="Lore Bio / Tactical Notes"
          className="sm:col-span-2 lg:col-span-4"
          dirty={Boolean(savedBaseline && draft.bio !== savedBaseline.bio)}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () => onUpdateDraft((p) => ({ ...p, bio: savedBaseline.bio }))
              : undefined
          }
        >
          <input
            type="text"
            value={draft.bio}
            onChange={(e) => onUpdateDraft((p) => ({ ...p, bio: e.target.value }))}
            placeholder="Short lore biography or fleet doctrine summary..."
            className={cn(
              'spa-input-deck h-8 w-full px-2.5 text-xs',
              savedBaseline &&
                draft.bio !== savedBaseline.bio &&
                'border-l-4 border-l-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
            )}
          />
        </TacticalField>
      </div>

      {/* Portrait Upload + Unified SpriteFramingDeck */}
      <TacticalField
        fieldId="lore.portraitPath"
        helpKey="lore.portraitPath"
        label="Commander Portrait & Framing (Lore / Arena Roster)"
        dirty={Boolean(
          savedBaseline &&
            (draft.portraitPath !== savedBaseline.portraitPath ||
              JSON.stringify(draft.portraitFraming) !==
                JSON.stringify(savedBaseline.portraitFraming))
        )}
        delta="MOD"
        onUndo={
          savedBaseline
            ? () =>
                onUpdateDraft((p) => ({
                  ...p,
                  portraitPath: savedBaseline.portraitPath,
                  portraitFraming: { ...savedBaseline.portraitFraming },
                }))
            : undefined
        }
      >
        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3.5 flex flex-col gap-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-5">
              <TacticalMediaSlot
                variant="portrait"
                category="portrait"
                label="Commander Portrait"
                value={draft.portraitPath}
                framing={draft.portraitFraming}
                tags={portraitUploadTags}
                pickerTitle="Select or Upload Commander Portrait"
                alphaCutout={{
                  enabled: true,
                  defaultMode: 'solid_key',
                  defaultAspect: 'portrait_3_4',
                  maxDim: 1024,
                }}
                onChange={(nextPath) =>
                  onUpdateDraft((p) => ({ ...p, portraitPath: nextPath }))
                }
                onUploaded={(asset) => onPortraitUploaded(asset.filePath, asset.label)}
                onError={onError}
              />
            </div>

            <div className="lg:col-span-7 min-w-0 flex flex-col gap-3">
              <input
                type="text"
                value={draft.portraitPath}
                onChange={(e) => onUpdateDraft((p) => ({ ...p, portraitPath: e.target.value }))}
                placeholder="/assets/narrative/portraits/..."
                className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs"
              />

              <SpriteFramingDeck
                imagePath={draft.portraitPath}
                framing={draft.portraitFraming}
                alt={draft.name || 'Commander portrait'}
                defaultViewport="comms"
                onChange={(nextFraming) =>
                  onUpdateDraft((p) => ({ ...p, portraitFraming: nextFraming }))
                }
              />
            </div>
          </div>
        </div>
      </TacticalField>
    </section>
  );
};
