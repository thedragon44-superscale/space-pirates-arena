// src/components/admin/spaAdmin/rulesets/RulesetRematchAudioSection.tsx
// Section 2: Rematch Loop, Lobby Defaults & Background Music Audio Strip.
import React, { useMemo } from 'react';
import { Music, UploadCloud } from 'lucide-react';
import {
  BGM_TRACK_DEFAULT,
  BGM_TRACK_NONE,
  getBgmOptionsWithFallback,
  getBgmTrackLabel,
  getRemoteBgmTracks,
  isLegacyRemovedBgmKey,
  useBgmCatalogVersion,
} from '../../../../audio/bgmCatalog';
import { SPARuleset } from '../../../../services/spaService';
import { useAdminAudioStore } from '../../../../stores/useAdminAudioStore';
import { useMediaLibraryStore } from '../../../../stores/useMediaLibraryStore';
import {
  DeckButton,
  TacticalAudioStrip,
  TacticalCombobox,
  type TacticalComboboxOption,
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSwitchRow,
} from '../../ui';
import { REMATCH_MAP_SEGMENTS, type SelectOpt, fmtRsDelta } from '../spaAdminUtils';

export interface RulesetRematchAudioSectionProps {
  rulesetDraft: SPARuleset;
  savedRuleset: SPARuleset | null;
  defaultMapOptions: SelectOpt[];
  onCommitEdit: (updater: (prev: SPARuleset) => SPARuleset) => void;
}

export const RulesetRematchAudioSection: React.FC<RulesetRematchAudioSectionProps> = ({
  rulesetDraft,
  savedRuleset,
  defaultMapOptions,
  onCommitEdit,
}) => {
  const rsDirty = <K extends keyof SPARuleset>(key: K): boolean =>
    Boolean(savedRuleset && rulesetDraft[key] !== savedRuleset[key]);

  const bgmVersion = useBgmCatalogVersion();
  const matchBgmComboboxOptions = useMemo<TacticalComboboxOption[]>(() => {
    return getBgmOptionsWithFallback(rulesetDraft.bgmTrack, true).map((o) => {
      const isPlayable = o.value !== BGM_TRACK_NONE && !isLegacyRemovedBgmKey(o.value);
      return {
        value: o.value,
        label: o.label,
        group:
          o.source === 'builtin'
            ? 'BUILTIN'
            : o.source === 'remote'
            ? 'MINIO LIBRARY'
            : 'CUSTOM / LEGACY',
        badge: o.source === 'remote' ? 'OPUS' : o.source === 'missing' ? 'MISSING' : undefined,
        meta: o.filename,
        dotColor: o.dotColor,
        audioPath: isPlayable ? o.value : undefined,
      };
    });
  }, [rulesetDraft.bgmTrack, bgmVersion]);

  const remoteBgmCount = getRemoteBgmTracks().length;

  const activeBgmAudioSrc = useMemo(() => {
    const track = (rulesetDraft.bgmTrack || BGM_TRACK_DEFAULT).trim();
    if (!track || track === BGM_TRACK_NONE || isLegacyRemovedBgmKey(track)) return null;
    return track;
  }, [rulesetDraft.bgmTrack]);

  return (
    <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
      <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)] border-b-2 border-[var(--spa-border-dim)] pb-2">
        2. Rematch Loop, Lobby Defaults &amp; Audio
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <TacticalField
          fieldId="defaultArenaMapId"
          helpKey="defaultArenaMapId"
          label="Default Arena Map"
          dirty={rsDirty('defaultArenaMapId')}
          delta="MOD"
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    defaultArenaMapId: savedRuleset.defaultArenaMapId,
                  }))
              : undefined
          }
        >
          <TacticalSelect
            size="sm"
            searchable
            dirty={rsDirty('defaultArenaMapId')}
            value={String(rulesetDraft.defaultArenaMapId || 0)}
            options={defaultMapOptions.map((o) => ({
              value: o.value,
              label: o.label,
              colorDot: o.dotColor,
            }))}
            onValueChange={(val) =>
              onCommitEdit((p) => ({ ...p, defaultArenaMapId: Number(val) }))
            }
            ariaLabel="Default Arena Map"
            accent="cyan"
          />
        </TacticalField>

        <TacticalField
          fieldId="rematchMapMode"
          helpKey="rematchMapMode"
          label="Rematch Map Behavior"
          dirty={rsDirty('rematchMapMode')}
          delta="MOD"
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    rematchMapMode: savedRuleset.rematchMapMode,
                  }))
              : undefined
          }
        >
          <TacticalSegmentedControl
            value={rulesetDraft.rematchMapMode || 'same'}
            onValueChange={(next) =>
              onCommitEdit((p) => ({ ...p, rematchMapMode: next }))
            }
            options={REMATCH_MAP_SEGMENTS}
            accent="amber"
            size="sm"
            fullWidth
            ariaLabel="Rematch Map Behavior"
          />
        </TacticalField>

        <TacticalField
          fieldId="rematchCountdownSec"
          helpKey="rematchCountdownSec"
          label="Rematch Countdown"
          dirty={rsDirty('rematchCountdownSec')}
          delta={fmtRsDelta(savedRuleset?.rematchCountdownSec, rulesetDraft.rematchCountdownSec)}
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    rematchCountdownSec: savedRuleset.rematchCountdownSec,
                  }))
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={15}
            step={1}
            fallback={0}
            integer
            unit="s"
            scrubbable
            dirty={rsDirty('rematchCountdownSec')}
            value={rulesetDraft.rematchCountdownSec}
            onCommit={(v) => onCommitEdit((p) => ({ ...p, rematchCountdownSec: v }))}
          />
        </TacticalField>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        <TacticalSwitchRow
          fieldId="allowInstantRematch"
          helpKey="allowInstantRematch"
          label="Allow Instant Rematch"
          description="Enable post-match rematch vote & countdown"
          size="sm"
          accent="emerald"
          checked={rulesetDraft.allowInstantRematch}
          dirty={rsDirty('allowInstantRematch')}
          baselineChecked={savedRuleset?.allowInstantRematch}
          onCheckedChange={(checked) =>
            onCommitEdit((p) => ({ ...p, allowInstantRematch: checked }))
          }
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    allowInstantRematch: savedRuleset.allowInstantRematch,
                  }))
              : undefined
          }
        />
        <TacticalSwitchRow
          fieldId="reloadConfigOnRematch"
          helpKey="reloadConfigOnRematch"
          label="Reload Live DB on Rematch"
          description="Hot-reload ruleset, unit & resource caches between rounds"
          size="sm"
          accent="cyan"
          checked={rulesetDraft.reloadConfigOnRematch}
          dirty={rsDirty('reloadConfigOnRematch')}
          baselineChecked={savedRuleset?.reloadConfigOnRematch}
          onCheckedChange={(checked) =>
            onCommitEdit((p) => ({ ...p, reloadConfigOnRematch: checked }))
          }
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    reloadConfigOnRematch: savedRuleset.reloadConfigOnRematch,
                  }))
              : undefined
          }
        />
      </div>

      {/* Background Music Combobox + Broadcast Audio Strip */}
      <div className="pt-3 border-t-2 border-[var(--spa-border-dim)] flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
          <span className="inline-flex items-center gap-1.5 uppercase tracking-[0.1em] text-[var(--spa-emerald)] font-bold">
            <Music className="size-3.5" />
            <span>Background Music (BGM)</span>
          </span>
          <span className="text-[var(--spa-text-secondary)] spa-tabular">
            {remoteBgmCount} MinIO/server track{remoteBgmCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <TacticalField
            fieldId="bgmTrack"
            helpKey="bgmTrack"
            label="Default Arena Match BGM"
            className="lg:col-span-6"
            dirty={rsDirty('bgmTrack')}
            delta="MOD"
            onUndo={
              savedRuleset
                ? () =>
                    onCommitEdit((p) => ({
                      ...p,
                      bgmTrack: savedRuleset.bgmTrack,
                    }))
                : undefined
            }
          >
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <TacticalCombobox
                  value={rulesetDraft.bgmTrack || BGM_TRACK_DEFAULT}
                  onChange={(val) => {
                    onCommitEdit((p) => ({
                      ...p,
                      bgmTrack: val || BGM_TRACK_NONE,
                    }));
                  }}
                  options={matchBgmComboboxOptions}
                  allowClear={false}
                  size="sm"
                  dirty={rsDirty('bgmTrack')}
                  searchPlaceholder="Filter BGM tracks..."
                  ariaLabel="Default Arena Match BGM"
                />
              </div>
              <DeckButton
                type="button"
                variant="emerald"
                size="sm"
                onClick={() => {
                  useAdminAudioStore.getState().stop();
                  useMediaLibraryStore.getState().open({
                    category: 'music',
                    lockCategory: false,
                    mode: 'browse',
                    title: 'Select or Upload Arena Match BGM',
                    currentValue: rulesetDraft.bgmTrack || BGM_TRACK_DEFAULT,
                    autoSelectOnUpload: true,
                    onSelect: (asset) => {
                      onCommitEdit((p) => ({ ...p, bgmTrack: asset.filePath }));
                    },
                  });
                }}
                title="Upload new Opus BGM to MinIO or browse Music Library"
              >
                <UploadCloud className="size-3" />
                <span>Upload / Pick</span>
              </DeckButton>
            </div>
          </TacticalField>

          <div className="lg:col-span-6">
            <TacticalAudioStrip
              src={activeBgmAudioSrc}
              label={getBgmTrackLabel(rulesetDraft.bgmTrack)}
              showRadioToggle={false}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
