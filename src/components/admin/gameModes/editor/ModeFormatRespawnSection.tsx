// src/components/admin/gameModes/editor/ModeFormatRespawnSection.tsx
// Section 2B: Match Format, Player Loadout Source, Respawns, Deploy Caps, and PvE/Preconfigured Unit+Pilot slots.
import React from 'react';
import { Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SPAModeUnitSlot, SPAUnitConfig } from '../../../../services/spaService';
import type { PilotProfile } from '../../../../services/pilotAdminService';
import { formatUnitClassName } from '../../../../utils/unitFormatting';
import {
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSwitchRow,
} from '../../ui';
import {
  MATCH_FORMAT_OPTIONS,
  PLAYER_LOADOUT_MODE_OPTIONS,
  RESPAWN_GRANULARITY_OPTIONS,
} from '../gameModeTemplates';
import { fmtNumDelta } from '../gameModeValidation';
import type { ModeEditorSectionProps } from './editorSectionTypes';

export interface ModeFormatRespawnSectionProps extends ModeEditorSectionProps {
  deployableUnits: SPAUnitConfig[];
  pilotCatalog: PilotProfile[];
}

export const ModeFormatRespawnSection: React.FC<ModeFormatRespawnSectionProps> = ({
  draft,
  savedSelected,
  patchRules,
  isRuleDirty,
  deployableUnits,
  pilotCatalog,
}) => {
  const addModeUnitSlot = (field: 'pveEnemySlots' | 'preconfiguredPlayerSlots') => {
    const cur = [...(draft.rules[field] ?? [])];
    if (cur.length >= 5) return;
    const defaultClass = deployableUnits[0]?.unitClass || 'viper_interceptor';
    cur.push({ unitClass: defaultClass, pilotId: 0 });
    patchRules({ [field]: cur });
  };

  const updateModeUnitSlot = (
    field: 'pveEnemySlots' | 'preconfiguredPlayerSlots',
    index: number,
    patch: Partial<SPAModeUnitSlot>
  ) => {
    const cur = [...(draft.rules[field] ?? [])];
    if (!cur[index]) return;
    cur[index] = { ...cur[index], ...patch };
    patchRules({ [field]: cur });
  };

  const removeModeUnitSlot = (
    field: 'pveEnemySlots' | 'preconfiguredPlayerSlots',
    index: number
  ) => {
    const cur = [...(draft.rules[field] ?? [])];
    cur.splice(index, 1);
    patchRules({ [field]: cur });
  };

  return (
    <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-1.5">
        <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
          Match Format, Respawns &amp; Deploy Limits
        </h4>
        <span className="font-mono text-[10px] text-[var(--spa-text-muted)]">
          Solo/Squad Duels · Free Unit Respawns · Dual Deploy Caps · Full-Fleet Start
        </span>
      </div>

      {/* Match Format & Loadout Source */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <TacticalField
          fieldId="mode.matchFormat"
          helpKey="mode.matchFormat"
          label="Match Format"
          className="md:col-span-5"
          dirty={isRuleDirty('matchFormat')}
          delta="MOD"
          onUndo={
            savedSelected
              ? () => patchRules({ matchFormat: savedSelected.rules.matchFormat })
              : undefined
          }
        >
          <TacticalSegmentedControl
            value={draft.rules.matchFormat || 'standard'}
            onValueChange={(next) =>
              patchRules({
                matchFormat: next,
                ...(next === 'solo_duel' ? { duelMaxSquadSize: 1 } : {}),
              })
            }
            options={MATCH_FORMAT_OPTIONS}
            accent="cyan"
            size="sm"
            fullWidth
            ariaLabel="Match Format"
          />
        </TacticalField>

        <TacticalField
          fieldId="mode.playerLoadoutMode"
          helpKey="mode.playerLoadoutMode"
          label="Player Loadout Source"
          className="md:col-span-5"
          dirty={isRuleDirty('playerLoadoutMode')}
          delta="MOD"
          onUndo={
            savedSelected
              ? () =>
                  patchRules({
                    playerLoadoutMode: savedSelected.rules.playerLoadoutMode,
                  })
              : undefined
          }
        >
          <TacticalSegmentedControl
            value={draft.rules.playerLoadoutMode || 'barracks_fleet'}
            onValueChange={(next) => patchRules({ playerLoadoutMode: next })}
            options={PLAYER_LOADOUT_MODE_OPTIONS}
            accent="cyan"
            size="sm"
            fullWidth
            ariaLabel="Player Loadout Source"
          />
        </TacticalField>

        <TacticalField
          fieldId="mode.duelMaxSquadSize"
          helpKey="mode.duelMaxSquadSize"
          label="Duel Max Squad Size"
          className="md:col-span-2"
          dirty={isRuleDirty('duelMaxSquadSize')}
          delta={fmtNumDelta(
            savedSelected?.rules.duelMaxSquadSize,
            draft.rules.duelMaxSquadSize
          )}
          onUndo={
            savedSelected
              ? () =>
                  patchRules({
                    duelMaxSquadSize: savedSelected.rules.duelMaxSquadSize,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={1}
            max={5}
            step={1}
            integer
            unit="ships"
            dirty={isRuleDirty('duelMaxSquadSize')}
            disabled={draft.rules.matchFormat === 'solo_duel'}
            value={
              draft.rules.matchFormat === 'solo_duel'
                ? 1
                : draft.rules.duelMaxSquadSize ?? 5
            }
            onCommit={(v) => patchRules({ duelMaxSquadSize: v })}
          />
        </TacticalField>
      </div>

      {/* Full-Fleet Start, Deploy Lock, Free Cost & Pilot Toggle */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {(
          [
            ['allowPlayerPilots', 'Allow Player Pilots (Duel Picker)', 'cyan', false],
            ['deployFullFleetOnStart', 'Deploy Full Fleet on Start', 'emerald', false],
            [
              'fullFleetRespectUnitCap',
              'Full Fleet Respects Unit Cap',
              'emerald',
              !draft.rules.deployFullFleetOnStart &&
                draft.rules.matchFormat !== 'full_fleet_elimination',
            ],
            ['disableMidMatchDeploy', 'Disable Mid-Match Deploy', 'amber', false],
            ['freeDeployEnabled', 'Free $0 Deploys', 'amber', false],
          ] as const
        ).map(([key, label, accent, disabled]) => (
          <TacticalSwitchRow
            key={key}
            fieldId={`mode.${key}`}
            helpKey={`mode.${key}`}
            label={label}
            size="sm"
            accent={accent}
            disabled={disabled}
            checked={Boolean(draft.rules[key])}
            dirty={isRuleDirty(key)}
            baselineChecked={
              savedSelected ? Boolean(savedSelected.rules[key]) : undefined
            }
            onCheckedChange={(v) => patchRules({ [key]: v })}
            onUndo={
              savedSelected
                ? () => patchRules({ [key]: savedSelected.rules[key] })
                : undefined
            }
          />
        ))}
      </div>

      {/* Dual Deploy Caps + Free Unit Respawns */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1 items-stretch">
        <TacticalField
          fieldId="mode.maxTotalUnitsDeployedPerSeat"
          helpKey="mode.maxTotalUnitsDeployedPerSeat"
          label="Max Total Ships (0 = ∞)"
          dirty={isRuleDirty('maxTotalUnitsDeployedPerSeat')}
          delta={fmtNumDelta(
            savedSelected?.rules.maxTotalUnitsDeployedPerSeat,
            draft.rules.maxTotalUnitsDeployedPerSeat
          )}
          onUndo={
            savedSelected
              ? () =>
                  patchRules({
                    maxTotalUnitsDeployedPerSeat:
                      savedSelected.rules.maxTotalUnitsDeployedPerSeat ?? 0,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={200}
            step={5}
            integer
            unit="ships"
            scrubbable
            dirty={isRuleDirty('maxTotalUnitsDeployedPerSeat')}
            value={draft.rules.maxTotalUnitsDeployedPerSeat ?? 0}
            onCommit={(v) => patchRules({ maxTotalUnitsDeployedPerSeat: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="mode.maxTotalSquadsDeployedPerSeat"
          helpKey="mode.maxTotalSquadsDeployedPerSeat"
          label="Max Total Squads (0 = ∞)"
          dirty={isRuleDirty('maxTotalSquadsDeployedPerSeat')}
          delta={fmtNumDelta(
            savedSelected?.rules.maxTotalSquadsDeployedPerSeat,
            draft.rules.maxTotalSquadsDeployedPerSeat
          )}
          onUndo={
            savedSelected
              ? () =>
                  patchRules({
                    maxTotalSquadsDeployedPerSeat:
                      savedSelected.rules.maxTotalSquadsDeployedPerSeat ?? 0,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={100}
            step={1}
            integer
            unit="sqds"
            scrubbable
            dirty={isRuleDirty('maxTotalSquadsDeployedPerSeat')}
            value={draft.rules.maxTotalSquadsDeployedPerSeat ?? 0}
            onCommit={(v) => patchRules({ maxTotalSquadsDeployedPerSeat: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="mode.freeUnitRespawnSec"
          helpKey="mode.freeUnitRespawnSec"
          label="Free Respawn Timer (0 = Off)"
          dirty={isRuleDirty('freeUnitRespawnSec')}
          delta={fmtNumDelta(
            savedSelected?.rules.freeUnitRespawnSec,
            draft.rules.freeUnitRespawnSec
          )}
          onUndo={
            savedSelected
              ? () =>
                  patchRules({
                    freeUnitRespawnSec: savedSelected.rules.freeUnitRespawnSec ?? 0,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={120}
            step={1}
            integer
            unit="s"
            scrubbable
            dirty={isRuleDirty('freeUnitRespawnSec')}
            value={draft.rules.freeUnitRespawnSec ?? 0}
            onCommit={(v) => patchRules({ freeUnitRespawnSec: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="mode.freeRespawnMaxLives"
          helpKey="mode.freeRespawnMaxLives"
          label="Stock Lives (0=∞)"
          dirty={isRuleDirty('freeRespawnMaxLives')}
          delta={fmtNumDelta(
            savedSelected?.rules.freeRespawnMaxLives,
            draft.rules.freeRespawnMaxLives
          )}
          onUndo={
            savedSelected
              ? () =>
                  patchRules({
                    freeRespawnMaxLives: savedSelected.rules.freeRespawnMaxLives ?? 0,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={99}
            step={1}
            integer
            unit="lives"
            scrubbable
            dirty={isRuleDirty('freeRespawnMaxLives')}
            disabled={(draft.rules.freeUnitRespawnSec ?? 0) <= 0}
            value={draft.rules.freeRespawnMaxLives ?? 0}
            onCommit={(v) => patchRules({ freeRespawnMaxLives: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="mode.freeRespawnGranularity"
          helpKey="mode.freeRespawnGranularity"
          label="Respawn Granularity"
          dirty={isRuleDirty('freeRespawnGranularity')}
          delta="MOD"
          onUndo={
            savedSelected
              ? () =>
                  patchRules({
                    freeRespawnGranularity:
                      savedSelected.rules.freeRespawnGranularity || 'individual',
                  })
              : undefined
          }
        >
          <TacticalSegmentedControl
            value={draft.rules.freeRespawnGranularity || 'individual'}
            onValueChange={(next) => patchRules({ freeRespawnGranularity: next })}
            options={RESPAWN_GRANULARITY_OPTIONS}
            accent="magenta"
            size="sm"
            fullWidth
            disabled={(draft.rules.freeUnitRespawnSec ?? 0) <= 0}
            ariaLabel="Respawn Granularity"
          />
        </TacticalField>

        <TacticalSwitchRow
          fieldId="mode.respawnPreservesPilots"
          helpKey="mode.respawnPreservesPilots"
          label="Preserve Pilots"
          size="sm"
          accent="magenta"
          disabled={(draft.rules.freeUnitRespawnSec ?? 0) <= 0}
          checked={draft.rules.respawnPreservesPilots ?? true}
          dirty={isRuleDirty('respawnPreservesPilots')}
          baselineChecked={savedSelected?.rules.respawnPreservesPilots ?? true}
          onCheckedChange={(v) => patchRules({ respawnPreservesPilots: v })}
          onUndo={
            savedSelected
              ? () =>
                  patchRules({
                    respawnPreservesPilots:
                      savedSelected.rules.respawnPreservesPilots ?? true,
                  })
              : undefined
          }
        />
      </div>

      {/* Admin-Configured PvE Enemy Unit/Pilot Slots & Optional Preconfigured Player Slots */}
      <div
        className={cn(
          'grid grid-cols-1 gap-3 pt-1',
          draft.rules.playerLoadoutMode === 'mode_preconfigured' && 'lg:grid-cols-2'
        )}
      >
        {(
          [
            {
              field: 'pveEnemySlots' as const,
              title: `PvE Enemy Unit/Pilot Slots (${(draft.rules.pveEnemySlots ?? []).length}/5)`,
              emptyText:
                'Empty — PvE AI uses its commander loadout first squad in duel formats.',
              visible: true,
            },
            {
              field: 'preconfiguredPlayerSlots' as const,
              title: `Preconfigured Player Slots (${(draft.rules.preconfiguredPlayerSlots ?? []).length}/5)`,
              emptyText:
                'Add 1–5 ships + optional pilots that every human player spawns with.',
              visible: draft.rules.playerLoadoutMode === 'mode_preconfigured',
            },
          ] as const
        )
          .filter((cfg) => cfg.visible)
          .map(({ field, title, emptyText }) => {
            const list = draft.rules[field] ?? [];
            return (
              <TacticalField
                key={field}
                fieldId={`mode.${field}`}
                helpKey={`mode.${field}`}
                label={title}
                dirty={isRuleDirty(field)}
                delta="MOD"
                onUndo={
                  savedSelected
                    ? () =>
                        patchRules({
                          [field]: [...(savedSelected.rules[field] ?? [])],
                        })
                    : undefined
                }
              >
                <div className="flex flex-col gap-2 p-2.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
                  {list.length === 0 ? (
                    <div className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                      {emptyText}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {list.map((slot, idx) => (
                        <div
                          key={`${field}-${idx}`}
                          className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-[#0b1526] border border-[var(--spa-border-dim)] px-2 py-1.5"
                        >
                          <span className="font-mono text-[10px] font-bold text-[var(--spa-cyan)] w-5 shrink-0">
                            #{idx + 1}
                          </span>
                          <TacticalSelect
                            size="sm"
                            accent="cyan"
                            searchable
                            ariaLabel={`Slot ${idx + 1} unit class`}
                            value={slot.unitClass}
                            onValueChange={(val) =>
                              updateModeUnitSlot(field, idx, {
                                unitClass: val,
                              })
                            }
                            options={deployableUnits.map((u) => ({
                              value: u.unitClass,
                              label: `${u.displayName || formatUnitClassName(u.unitClass)} (W${u.weightClass})`,
                            }))}
                            className="flex-1 min-w-[140px]"
                          />
                          <TacticalSelect
                            size="sm"
                            accent="cyan"
                            searchable
                            ariaLabel={`Slot ${idx + 1} pilot`}
                            value={String(slot.pilotId ?? 0)}
                            onValueChange={(val) =>
                              updateModeUnitSlot(field, idx, {
                                pilotId: Number(val) || 0,
                              })
                            }
                            options={[
                              { value: '0', label: 'No Pilot (Default AI)' },
                              ...pilotCatalog.map((p) => ({
                                value: String(p.pilotId),
                                label: `${p.name} [${p.rankSlug}]`,
                              })),
                            ]}
                            className="flex-1 min-w-[140px]"
                          />
                          <button
                            type="button"
                            onClick={() => removeModeUnitSlot(field, idx)}
                            className="spa-icon-bezel-btn spa-icon-bezel-hover-danger size-7 shrink-0 text-[var(--spa-text-secondary)] hover:text-[#ff9bb0] cursor-pointer"
                            aria-label={`Remove slot ${idx + 1}`}
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div>
                    <button
                      type="button"
                      disabled={list.length >= 5 || deployableUnits.length === 0}
                      onClick={() => addModeUnitSlot(field)}
                      className="h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#0e1b30] border border-[var(--spa-border-cyan)] text-[10px] font-mono font-bold uppercase text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan)] hover:text-[#06070a] disabled:opacity-40 cursor-pointer spa-snap"
                    >
                      <Plus className="size-3" />
                      <span>Add Slot</span>
                    </button>
                  </div>
                </div>
              </TacticalField>
            );
          })}
      </div>
    </section>
  );
};
