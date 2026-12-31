// src/components/admin/gameModes/editor/ModeIdentityAndSpawningSection.tsx
// Sections 1 (Mode Identity & Metadata) & 2 (Spawning, Placement & Command Vessels).
import React from 'react';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { ColorSwatchPicker } from '../../../common/color/ColorSwatchPicker';
import {
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSwitchRow,
} from '../../ui';
import {
  BASE_SPAWN_OPTIONS,
  DEPLOY_ORIGIN_OPTIONS,
  FLAGSHIP_SPAWN_OPTIONS,
  HOLDER_OPTIONS,
  SEAT_AVAIL_OPTIONS,
} from '../gameModeTemplates';
import { fmtNumDelta } from '../gameModeValidation';
import type { ModeEditorSectionProps } from './editorSectionTypes';

export interface ModeIdentityAndSpawningSectionProps extends ModeEditorSectionProps {
  isCreatingNew: boolean;
  isLastEnabledMode: boolean;
}

export const ModeIdentityAndSpawningSection: React.FC<ModeIdentityAndSpawningSectionProps> = ({
  draft,
  savedSelected,
  patchDraft,
  patchRules,
  isTopDirty,
  isRuleDirty,
  isCreatingNew,
  isLastEnabledMode,
}) => {
  return (
    <>
      {/* 1. Identity & Metadata */}
      <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
          <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
            {isCreatingNew
              ? '1. Create New Game Mode'
              : `1. Mode Identity · ${draft.displayName}`}
          </h3>
          <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-text-muted)]">
            KEY: <span className="text-[var(--spa-text-primary)]">{draft.modeKey}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
          <TacticalField
            fieldId="mode.displayName"
            helpKey="mode.displayName"
            label="Display Name"
            className="md:col-span-4"
            dirty={isTopDirty('displayName')}
            delta="MOD"
            onUndo={
              savedSelected
                ? () => patchDraft({ displayName: savedSelected.displayName })
                : undefined
            }
          >
            <input
              type="text"
              value={draft.displayName}
              maxLength={64}
              onChange={(e) => patchDraft({ displayName: e.target.value })}
              className={cn(
                'spa-input-deck h-8 w-full px-2.5 text-xs font-semibold',
                isTopDirty('displayName') && 'border-l-4 border-l-[var(--spa-amber)]'
              )}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.modeKey"
            helpKey="mode.modeKey"
            label="Mode Key (Slug)"
            className="md:col-span-3"
            locked={!isCreatingNew}
            lockedReason="Mode key is immutable after creation"
          >
            <input
              type="text"
              value={draft.modeKey}
              disabled={!isCreatingNew}
              maxLength={48}
              onChange={(e) =>
                patchDraft({
                  modeKey: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
                })
              }
              className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs disabled:opacity-55"
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.accentColor"
            helpKey="mode.accentColor"
            label="Accent Color"
            className="md:col-span-2"
            dirty={isTopDirty('accentColor')}
            delta={
              savedSelected
                ? `${savedSelected.accentColor}→${draft.accentColor}`
                : undefined
            }
            onUndo={
              savedSelected
                ? () => patchDraft({ accentColor: savedSelected.accentColor })
                : undefined
            }
          >
            <ColorSwatchPicker
              value={draft.accentColor}
              onChange={(hex) => patchDraft({ accentColor: hex })}
              title="Game Mode Accent Color"
              ariaLabel="Game Mode Accent Color"
              showHexLabel
              onReset={
                savedSelected
                  ? () => patchDraft({ accentColor: savedSelected.accentColor })
                  : undefined
              }
              className="h-8 w-full rounded-none border-2"
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.displayOrder"
            helpKey="mode.displayOrder"
            label="Sort Order"
            className="md:col-span-1"
            dirty={isTopDirty('displayOrder')}
            delta={fmtNumDelta(savedSelected?.displayOrder, draft.displayOrder)}
            onUndo={
              savedSelected
                ? () => patchDraft({ displayOrder: savedSelected.displayOrder })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              max={999}
              step={5}
              integer
              size="md"
              dirty={isTopDirty('displayOrder')}
              value={draft.displayOrder}
              onCommit={(v) => patchDraft({ displayOrder: v })}
            />
          </TacticalField>

          <div className="md:col-span-2 pt-5">
            <TacticalSwitchRow
              fieldId="mode.isEnabled"
              helpKey="mode.isEnabled"
              label={isLastEnabledMode ? 'Enabled (Last)' : 'Enabled'}
              size="sm"
              accent="emerald"
              disabled={isLastEnabledMode}
              checked={draft.isEnabled}
              dirty={isTopDirty('isEnabled')}
              baselineChecked={savedSelected?.isEnabled}
              onCheckedChange={(v) => patchDraft({ isEnabled: v })}
              onUndo={
                savedSelected
                  ? () => patchDraft({ isEnabled: savedSelected.isEnabled })
                  : undefined
              }
            />
          </div>
        </div>

        <TacticalField
          fieldId="mode.description"
          helpKey="mode.description"
          label="Lobby Description"
          dirty={isTopDirty('description')}
          delta="MOD"
          onUndo={
            savedSelected
              ? () => patchDraft({ description: savedSelected.description })
              : undefined
          }
        >
          <Textarea
            rows={2}
            value={draft.description}
            onChange={(e) => patchDraft({ description: e.target.value })}
            placeholder="Concise mode briefing shown on the Arena lobby card..."
            className={cn(
              'spa-input-deck min-h-[54px] w-full px-2.5 py-2 font-mono text-xs resize-y',
              isTopDirty('description') && 'border-l-4 border-l-[var(--spa-amber)]'
            )}
          />
        </TacticalField>
      </section>

      {/* 2. Spawning, Placement & Command Vessels */}
      <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-1.5">
          <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
            2. Spawning, Placement &amp; Command Vessels
          </h4>
          <span className="font-mono text-[10px] text-[var(--spa-text-muted)]">
            {draft.rules.spawnBase
              ? 'Placed Bases Only · Maps never spawn unplaced bases'
              : 'Base-Free Mode · Flagships spawn dynamically across the arena'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {(
            [
              ['spawnBase', 'Spawn Command Base', 'mode.spawnBase', false],
              ['spawnFlagship', 'Spawn Mobile Flagship', 'mode.spawnFlagship', false],
              ['baseHealthIsResource', 'Base Health = Held Capital', 'mode.baseHealthIsResource', !draft.rules.spawnBase],
              ['basePointDefenseEnabled', 'Base Point-Defense', 'basePointDefenseEnabled', !draft.rules.spawnBase],
              ['flagshipLossLocksDeploy', 'Lock Deploy on Flagship Loss', 'mode.flagshipLossLocksDeploy', !draft.rules.spawnFlagship],
              ['flagshipLossDefersToBase', 'Defer Fleet to Base on Loss', 'mode.flagshipLossDefersToBase', !draft.rules.spawnBase],
              ['keepDerelictBaseOnElim', 'Keep Derelict Base to Raid', 'mode.keepDerelictBaseOnElim', !draft.rules.spawnBase || !draft.rules.baseHealthIsResource],
            ] as const
          ).map(([key, label, helpKey, disabled]) => (
            <TacticalSwitchRow
              key={key}
              fieldId={helpKey}
              helpKey={helpKey}
              label={label}
              size="sm"
              accent="emerald"
              disabled={disabled}
              checked={Boolean(draft.rules[key])}
              dirty={isRuleDirty(key)}
              baselineChecked={savedSelected ? Boolean(savedSelected.rules[key]) : undefined}
              onCheckedChange={(v) => patchRules({ [key]: v })}
              onUndo={
                savedSelected
                  ? () => patchRules({ [key]: savedSelected.rules[key] })
                  : undefined
              }
            />
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
          <TacticalField
            fieldId="mode.flagshipSpawnMode"
            helpKey="mode.flagshipSpawnMode"
            label="Flagship Spawn Pattern"
            className="md:col-span-7"
            dirty={isRuleDirty('flagshipSpawnMode')}
            delta="MOD"
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      flagshipSpawnMode: savedSelected.rules.flagshipSpawnMode,
                    })
                : undefined
            }
          >
            <TacticalSegmentedControl
              value={draft.rules.flagshipSpawnMode || 'symmetric_random'}
              onValueChange={(next) => patchRules({ flagshipSpawnMode: next })}
              options={
                draft.rules.spawnBase
                  ? FLAGSHIP_SPAWN_OPTIONS
                  : FLAGSHIP_SPAWN_OPTIONS.filter((o) => o.value !== 'near_base')
              }
              accent="emerald"
              size="sm"
              fullWidth
              ariaLabel="Flagship Spawn Pattern"
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.deployOrigin"
            helpKey="mode.deployOrigin"
            label="Deploy Launch Origin"
            className="md:col-span-5"
            dirty={isRuleDirty('deployOrigin')}
            delta="MOD"
            onUndo={
              savedSelected
                ? () => patchRules({ deployOrigin: savedSelected.rules.deployOrigin })
                : undefined
            }
          >
            <TacticalSegmentedControl
              value={draft.rules.deployOrigin || 'flagship_or_base'}
              onValueChange={(next) => patchRules({ deployOrigin: next })}
              options={DEPLOY_ORIGIN_OPTIONS}
              accent="cyan"
              size="sm"
              fullWidth
              ariaLabel="Deploy Launch Origin"
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.seatAvailabilityMode"
            helpKey="mode.seatAvailabilityMode"
            label="Seat Availability"
            className="md:col-span-4"
            locked={draft.rules.spawnBase}
            lockedReason="Modes with Command Bases strictly use placed map bases"
            dirty={isRuleDirty('seatAvailabilityMode')}
            delta="MOD"
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      seatAvailabilityMode: savedSelected.rules.seatAvailabilityMode,
                    })
                : undefined
            }
          >
            <TacticalSegmentedControl
              value={
                draft.rules.spawnBase
                  ? 'map_anchors'
                  : draft.rules.seatAvailabilityMode || 'mode_seat_cap'
              }
              onValueChange={(next) => patchRules({ seatAvailabilityMode: next })}
              options={SEAT_AVAIL_OPTIONS}
              accent="emerald"
              size="sm"
              fullWidth
              disabled={draft.rules.spawnBase}
              ariaLabel="Seat Availability"
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.resourceHolder"
            helpKey="mode.resourceHolder"
            label="Resource Holder"
            className="md:col-span-2"
            dirty={isRuleDirty('resourceHolder')}
            delta="MOD"
            onUndo={
              savedSelected
                ? () => patchRules({ resourceHolder: savedSelected.rules.resourceHolder })
                : undefined
            }
          >
            <TacticalSegmentedControl
              value={draft.rules.resourceHolder}
              onValueChange={(next) => patchRules({ resourceHolder: next })}
              options={HOLDER_OPTIONS}
              accent="emerald"
              size="sm"
              fullWidth
              disabled={!draft.rules.spawnBase}
              ariaLabel="Resource Holder"
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.harvesterDeliveryTarget"
            helpKey="mode.harvesterDeliveryTarget"
            label="Harvester Delivery"
            className="md:col-span-2"
            dirty={isRuleDirty('harvesterDeliveryTarget')}
            delta="MOD"
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      harvesterDeliveryTarget: savedSelected.rules.harvesterDeliveryTarget,
                    })
                : undefined
            }
          >
            <TacticalSegmentedControl
              value={draft.rules.harvesterDeliveryTarget}
              onValueChange={(next) => patchRules({ harvesterDeliveryTarget: next })}
              options={HOLDER_OPTIONS}
              accent="emerald"
              size="sm"
              fullWidth
              disabled={!draft.rules.spawnBase}
              ariaLabel="Harvester Delivery Target"
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.baseSpawnMode"
            helpKey="mode.baseSpawnMode"
            label="Base Spawn Mode"
            className="md:col-span-4"
            dirty={isRuleDirty('baseSpawnMode')}
            delta="MOD"
            onUndo={
              savedSelected
                ? () => patchRules({ baseSpawnMode: savedSelected.rules.baseSpawnMode })
                : undefined
            }
          >
            <TacticalSegmentedControl
              value={draft.rules.baseSpawnMode || 'map_anchor'}
              onValueChange={(next) => patchRules({ baseSpawnMode: next })}
              options={BASE_SPAWN_OPTIONS}
              accent="cyan"
              size="sm"
              fullWidth
              disabled={!draft.rules.spawnBase}
              ariaLabel="Base Spawn Mode"
            />
          </TacticalField>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <TacticalField
            fieldId="mode.minSpawnSeparationPx"
            helpKey="mode.minSpawnSeparationPx"
            label="Min Spawn Separation"
            dirty={isRuleDirty('minSpawnSeparationPx')}
            delta={fmtNumDelta(
              savedSelected?.rules.minSpawnSeparationPx,
              draft.rules.minSpawnSeparationPx
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      minSpawnSeparationPx: savedSelected.rules.minSpawnSeparationPx,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={250}
              max={2400}
              step={50}
              integer
              unit="px"
              scrubbable
              dirty={isRuleDirty('minSpawnSeparationPx')}
              value={draft.rules.minSpawnSeparationPx ?? 900}
              onCommit={(v) => patchRules({ minSpawnSeparationPx: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.spawnEdgeMarginPx"
            helpKey="mode.spawnEdgeMarginPx"
            label="Arena Edge Margin"
            dirty={isRuleDirty('spawnEdgeMarginPx')}
            delta={fmtNumDelta(
              savedSelected?.rules.spawnEdgeMarginPx,
              draft.rules.spawnEdgeMarginPx
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      spawnEdgeMarginPx: savedSelected.rules.spawnEdgeMarginPx,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={100}
              max={600}
              step={20}
              integer
              unit="px"
              scrubbable
              dirty={isRuleDirty('spawnEdgeMarginPx')}
              value={draft.rules.spawnEdgeMarginPx ?? 220}
              onCommit={(v) => patchRules({ spawnEdgeMarginPx: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.spawnObstacleClearancePx"
            helpKey="mode.spawnObstacleClearancePx"
            label="Obstacle Clearance"
            dirty={isRuleDirty('spawnObstacleClearancePx')}
            delta={fmtNumDelta(
              savedSelected?.rules.spawnObstacleClearancePx,
              draft.rules.spawnObstacleClearancePx
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      spawnObstacleClearancePx:
                        savedSelected.rules.spawnObstacleClearancePx,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={40}
              max={400}
              step={10}
              integer
              unit="px"
              scrubbable
              dirty={isRuleDirty('spawnObstacleClearancePx')}
              value={draft.rules.spawnObstacleClearancePx ?? 120}
              onCommit={(v) => patchRules({ spawnObstacleClearancePx: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.flagshipRespawnSec"
            helpKey="mode.flagshipRespawnSec"
            label="Flagship Respawn (0=Off)"
            dirty={isRuleDirty('flagshipRespawnSec')}
            delta={fmtNumDelta(
              savedSelected?.rules.flagshipRespawnSec,
              draft.rules.flagshipRespawnSec
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      flagshipRespawnSec: savedSelected.rules.flagshipRespawnSec,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              max={300}
              step={5}
              integer
              unit="s"
              scrubbable
              dirty={isRuleDirty('flagshipRespawnSec')}
              value={draft.rules.flagshipRespawnSec ?? 0}
              onCommit={(v) => patchRules({ flagshipRespawnSec: v })}
            />
          </TacticalField>
        </div>
      </section>
    </>
  );
};
