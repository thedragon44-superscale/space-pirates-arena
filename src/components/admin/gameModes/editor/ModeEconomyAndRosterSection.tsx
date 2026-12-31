// src/components/admin/gameModes/editor/ModeEconomyAndRosterSection.tsx
// Sections 5 (Economy, Combat Multipliers & Base-Raid Tuning) & 6 (Starting Escort Fleet & Unit Roster Rules).
import React from 'react';
import { X } from 'lucide-react';
import type { SPAUnitConfig } from '../../../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../../../utils/unitFormatting';
import { ColorSwatchPicker } from '../../../common/color/ColorSwatchPicker';
import {
  TacticalChipMatrix,
  type TacticalChipOption,
  TacticalField,
  TacticalNumberInput,
  TacticalSwitchRow,
} from '../../ui';
import { fmtNumDelta } from '../gameModeValidation';
import type { ModeEditorSectionProps } from './editorSectionTypes';

export interface ModeEconomyAndRosterSectionProps extends ModeEditorSectionProps {
  units: Record<string, SPAUnitConfig>;
  deployableUnits: SPAUnitConfig[];
  rosterUnitChipOptions: TacticalChipOption[];
}

export const ModeEconomyAndRosterSection: React.FC<ModeEconomyAndRosterSectionProps> = ({
  draft,
  savedSelected,
  patchRules,
  isRuleDirty,
  units,
  deployableUnits,
  rosterUnitChipOptions,
}) => {
  const addStartingEscort = (unitClass: string) => {
    const cur = draft.rules.startingEscortUnits ?? [];
    if (cur.length >= 10) return;
    patchRules({ startingEscortUnits: [...cur, unitClass] });
  };

  const removeStartingEscortAt = (index: number) => {
    const cur = [...(draft.rules.startingEscortUnits ?? [])];
    cur.splice(index, 1);
    patchRules({ startingEscortUnits: cur });
  };

  return (
    <>
      {/* 5. Economy, Combat & Pace Multipliers */}
      <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
        <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)] border-b-2 border-[var(--spa-border-dim)] pb-1.5">
          5. Economy, Combat Multipliers &amp; Base-Raid Tuning
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <TacticalField
            fieldId="startingResource"
            helpKey="startingResource"
            label="Starting Capital"
            dirty={isRuleDirty('startingResource')}
            delta={fmtNumDelta(
              savedSelected?.rules.startingResource,
              draft.rules.startingResource
            )}
            onUndo={
              savedSelected
                ? () => patchRules({ startingResource: savedSelected.rules.startingResource })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              step={50}
              integer
              unit="$"
              scrubbable
              dirty={isRuleDirty('startingResource')}
              value={draft.rules.startingResource}
              onCommit={(v) => patchRules({ startingResource: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="maxResourceMeter"
            helpKey="maxResourceMeter"
            label="Victory Goal"
            dirty={isRuleDirty('maxResourceMeter')}
            delta={fmtNumDelta(
              savedSelected?.rules.maxResourceMeter,
              draft.rules.maxResourceMeter
            )}
            onUndo={
              savedSelected
                ? () => patchRules({ maxResourceMeter: savedSelected.rules.maxResourceMeter })
                : undefined
            }
          >
            <TacticalNumberInput
              min={100}
              step={100}
              integer
              unit="$"
              scrubbable
              dirty={isRuleDirty('maxResourceMeter')}
              value={draft.rules.maxResourceMeter}
              onCommit={(v) => patchRules({ maxResourceMeter: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="passiveCapitalPerSec"
            helpKey="passiveCapitalPerSec"
            label="Passive Income"
            dirty={isRuleDirty('passiveCapitalPerSec')}
            delta={fmtNumDelta(
              savedSelected?.rules.passiveCapitalPerSec,
              draft.rules.passiveCapitalPerSec
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      passiveCapitalPerSec: savedSelected.rules.passiveCapitalPerSec ?? 0,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              step={5}
              integer
              unit="$/s"
              scrubbable
              dirty={isRuleDirty('passiveCapitalPerSec')}
              value={draft.rules.passiveCapitalPerSec ?? 0}
              onCommit={(v) => patchRules({ passiveCapitalPerSec: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="maxActiveUnitsPerSeat"
            helpKey="maxActiveUnitsPerSeat"
            label="Unit Cap / Seat"
            dirty={isRuleDirty('maxActiveUnitsPerSeat')}
            delta={fmtNumDelta(
              savedSelected?.rules.maxActiveUnitsPerSeat,
              draft.rules.maxActiveUnitsPerSeat
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      maxActiveUnitsPerSeat: savedSelected.rules.maxActiveUnitsPerSeat,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={1}
              max={120}
              step={1}
              integer
              unit="cap"
              scrubbable
              dirty={isRuleDirty('maxActiveUnitsPerSeat')}
              value={draft.rules.maxActiveUnitsPerSeat}
              onCommit={(v) => patchRules({ maxActiveUnitsPerSeat: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.unitCostMult"
            helpKey="mode.unitCostMult"
            label="Unit Cost Multiplier"
            dirty={isRuleDirty('unitCostMult')}
            delta={fmtNumDelta(savedSelected?.rules.unitCostMult, draft.rules.unitCostMult)}
            onUndo={
              savedSelected
                ? () => patchRules({ unitCostMult: savedSelected.rules.unitCostMult })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0.25}
              max={4}
              step={0.05}
              unit="×"
              scrubbable
              dirty={isRuleDirty('unitCostMult')}
              value={draft.rules.unitCostMult ?? 1}
              onCommit={(v) => patchRules({ unitCostMult: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.harvestYieldMult"
            helpKey="mode.harvestYieldMult"
            label="Harvest Yield Multiplier"
            dirty={isRuleDirty('harvestYieldMult')}
            delta={fmtNumDelta(
              savedSelected?.rules.harvestYieldMult,
              draft.rules.harvestYieldMult
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({ harvestYieldMult: savedSelected.rules.harvestYieldMult })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0.25}
              max={5}
              step={0.1}
              unit="×"
              scrubbable
              dirty={isRuleDirty('harvestYieldMult')}
              value={draft.rules.harvestYieldMult ?? 1}
              onCommit={(v) => patchRules({ harvestYieldMult: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.damageMult"
            helpKey="mode.damageMult"
            label="Weapon Damage Multiplier"
            dirty={isRuleDirty('damageMult')}
            delta={fmtNumDelta(savedSelected?.rules.damageMult, draft.rules.damageMult)}
            onUndo={
              savedSelected
                ? () => patchRules({ damageMult: savedSelected.rules.damageMult })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0.25}
              max={4}
              step={0.05}
              unit="×"
              scrubbable
              dirty={isRuleDirty('damageMult')}
              value={draft.rules.damageMult ?? 1}
              onCommit={(v) => patchRules({ damageMult: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.speedMult"
            helpKey="mode.speedMult"
            label="Ship Speed Multiplier"
            dirty={isRuleDirty('speedMult')}
            delta={fmtNumDelta(savedSelected?.rules.speedMult, draft.rules.speedMult)}
            onUndo={
              savedSelected
                ? () => patchRules({ speedMult: savedSelected.rules.speedMult })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0.4}
              max={2.5}
              step={0.05}
              unit="×"
              scrubbable
              dirty={isRuleDirty('speedMult')}
              value={draft.rules.speedMult ?? 1}
              onCommit={(v) => patchRules({ speedMult: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.flagshipHpMult"
            helpKey="mode.flagshipHpMult"
            label="Flagship Health Multiplier"
            dirty={isRuleDirty('flagshipHpMult')}
            delta={fmtNumDelta(
              savedSelected?.rules.flagshipHpMult,
              draft.rules.flagshipHpMult
            )}
            onUndo={
              savedSelected
                ? () => patchRules({ flagshipHpMult: savedSelected.rules.flagshipHpMult })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0.25}
              max={5}
              step={0.1}
              unit="×"
              scrubbable
              dirty={isRuleDirty('flagshipHpMult')}
              value={draft.rules.flagshipHpMult ?? 1}
              onCommit={(v) => patchRules({ flagshipHpMult: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.baseHpMult"
            helpKey="mode.baseHpMult"
            label="Base Health Multiplier"
            dirty={isRuleDirty('baseHpMult')}
            delta={fmtNumDelta(savedSelected?.rules.baseHpMult, draft.rules.baseHpMult)}
            onUndo={
              savedSelected
                ? () => patchRules({ baseHpMult: savedSelected.rules.baseHpMult })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0.25}
              max={5}
              step={0.1}
              unit="×"
              scrubbable
              dirty={isRuleDirty('baseHpMult')}
              value={draft.rules.baseHpMult ?? 1}
              onCommit={(v) => patchRules({ baseHpMult: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.deployCooldownMult"
            helpKey="mode.deployCooldownMult"
            label="Deploy Cooldown Multiplier"
            dirty={isRuleDirty('deployCooldownMult')}
            delta={fmtNumDelta(
              savedSelected?.rules.deployCooldownMult,
              draft.rules.deployCooldownMult
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      deployCooldownMult: savedSelected.rules.deployCooldownMult,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              max={4}
              step={0.1}
              unit="×"
              scrubbable
              dirty={isRuleDirty('deployCooldownMult')}
              value={draft.rules.deployCooldownMult ?? 1}
              onCommit={(v) => patchRules({ deployCooldownMult: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.cargoDropPctOverride"
            helpKey="mode.cargoDropPctOverride"
            label="Cargo Drop Override"
            dirty={isRuleDirty('cargoDropPctOverride')}
            delta={fmtNumDelta(
              savedSelected?.rules.cargoDropPctOverride,
              draft.rules.cargoDropPctOverride
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      cargoDropPctOverride: savedSelected.rules.cargoDropPctOverride,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={-1}
              max={1}
              step={0.1}
              unit="-1=def"
              scrubbable
              dirty={isRuleDirty('cargoDropPctOverride')}
              value={draft.rules.cargoDropPctOverride ?? -1}
              onCommit={(v) => patchRules({ cargoDropPctOverride: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="baseSafeZoneRadius"
            helpKey="baseSafeZoneRadius"
            label="Safe Zone Radius"
            dirty={isRuleDirty('baseSafeZoneRadius')}
            delta={fmtNumDelta(
              savedSelected?.rules.baseSafeZoneRadius,
              draft.rules.baseSafeZoneRadius
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      baseSafeZoneRadius: savedSelected.rules.baseSafeZoneRadius ?? 0,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              step={15}
              unit="px"
              scrubbable
              dirty={isRuleDirty('baseSafeZoneRadius')}
              value={draft.rules.baseSafeZoneRadius ?? 0}
              onCommit={(v) => patchRules({ baseSafeZoneRadius: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="baseRaidDamagePerDrop"
            helpKey="baseRaidDamagePerDrop"
            label="Base Raid Damage / Drop"
            dirty={isRuleDirty('baseRaidDamagePerDrop')}
            delta={fmtNumDelta(
              savedSelected?.rules.baseRaidDamagePerDrop,
              draft.rules.baseRaidDamagePerDrop
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      baseRaidDamagePerDrop: savedSelected.rules.baseRaidDamagePerDrop,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              step={100}
              unit="dmg"
              scrubbable
              dirty={isRuleDirty('baseRaidDamagePerDrop')}
              value={draft.rules.baseRaidDamagePerDrop}
              onCommit={(v) => patchRules({ baseRaidDamagePerDrop: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="baseRaidCargoValue"
            helpKey="baseRaidCargoValue"
            label="Raid Cargo Value"
            dirty={isRuleDirty('baseRaidCargoValue')}
            delta={fmtNumDelta(
              savedSelected?.rules.baseRaidCargoValue,
              draft.rules.baseRaidCargoValue
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      baseRaidCargoValue: savedSelected.rules.baseRaidCargoValue,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              step={25}
              unit="$"
              scrubbable
              dirty={isRuleDirty('baseRaidCargoValue')}
              value={draft.rules.baseRaidCargoValue}
              onCommit={(v) => patchRules({ baseRaidCargoValue: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="cargoBoxColorHex"
            helpKey="cargoBoxColorHex"
            label="Cargo Box Color"
            dirty={isRuleDirty('cargoBoxColorHex')}
            delta={
              savedSelected
                ? `${savedSelected.rules.cargoBoxColorHex}→${draft.rules.cargoBoxColorHex}`
                : undefined
            }
            onUndo={
              savedSelected
                ? () => patchRules({ cargoBoxColorHex: savedSelected.rules.cargoBoxColorHex })
                : undefined
            }
          >
            <ColorSwatchPicker
              value={draft.rules.cargoBoxColorHex || '#22c55e'}
              onChange={(hex) => patchRules({ cargoBoxColorHex: hex })}
              title="Cargo Box Color"
              ariaLabel="Cargo Box Color"
              showHexLabel
              onReset={
                savedSelected
                  ? () =>
                      patchRules({ cargoBoxColorHex: savedSelected.rules.cargoBoxColorHex })
                  : undefined
              }
              className="h-7 w-full rounded-none border-2"
            />
          </TacticalField>
        </div>
      </section>

      {/* 6. Starting Escort Fleet & Unit Roster Rules */}
      <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2">
          <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
            6. Starting Escort Fleet &amp; Unit Roster Rules
          </h4>
          <TacticalSwitchRow
            fieldId="mode.enableHarvesters"
            helpKey="mode.enableHarvesters"
            label="Allow Harvesters"
            size="sm"
            accent="emerald"
            checked={draft.rules.enableHarvesters ?? true}
            dirty={isRuleDirty('enableHarvesters')}
            baselineChecked={savedSelected?.rules.enableHarvesters ?? true}
            onCheckedChange={(v) => patchRules({ enableHarvesters: v })}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      enableHarvesters: savedSelected.rules.enableHarvesters ?? true,
                    })
                : undefined
            }
          />
        </div>

        {/* Starting Escort Fleet Builder */}
        <TacticalField
          fieldId="mode.startingEscortUnits"
          helpKey="mode.startingEscortUnits"
          label={`Free Starting Escort Ships (${(draft.rules.startingEscortUnits ?? []).length}/10)`}
          dirty={isRuleDirty('startingEscortUnits')}
          delta="MOD"
          onUndo={
            savedSelected
              ? () =>
                  patchRules({
                    startingEscortUnits: [...(savedSelected.rules.startingEscortUnits ?? [])],
                  })
              : undefined
          }
        >
          <div className="flex flex-col gap-2">
            {(draft.rules.startingEscortUnits ?? []).length > 0 ? (
              <div className="flex flex-wrap gap-1.5 p-2 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
                {(draft.rules.startingEscortUnits ?? []).map((cls, idx) => {
                  const url = getUnitSpriteUrl(cls);
                  const name = units[cls]?.displayName || formatUnitClassName(cls);
                  return (
                    <span
                      key={`${cls}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2 py-1 bg-[#0b1526] border border-[var(--spa-border-cyan)] font-mono text-[10px] text-[var(--spa-text-primary)]"
                    >
                      {url && (
                        <img
                          src={url}
                          alt=""
                          className="size-4 object-contain"
                          draggable={false}
                        />
                      )}
                      <span>{name}</span>
                      <button
                        type="button"
                        onClick={() => removeStartingEscortAt(idx)}
                        className="text-[var(--spa-text-muted)] hover:text-[var(--spa-danger)] cursor-pointer"
                        aria-label={`Remove ${name}`}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            ) : (
              <div className="px-2.5 py-1.5 bg-[var(--spa-surface-well)] border border-dashed border-[var(--spa-border-dim)] font-mono text-[10px] text-[var(--spa-text-muted)]">
                No free starting escorts — click any ship below to spawn it alongside every commander on round start.
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {deployableUnits.map((u) => {
                const url = getUnitSpriteUrl(u.unitClass);
                return (
                  <button
                    key={u.unitClass}
                    type="button"
                    disabled={(draft.rules.startingEscortUnits ?? []).length >= 10}
                    onClick={() => addStartingEscort(u.unitClass)}
                    className="h-7 px-2 inline-flex items-center gap-1.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] hover:border-[var(--spa-amber)] text-[10px] font-mono text-[var(--spa-text-secondary)] hover:text-white disabled:opacity-40 cursor-pointer spa-snap"
                  >
                    {url && (
                      <img
                        src={url}
                        alt=""
                        className="size-4 object-contain"
                        draggable={false}
                      />
                    )}
                    <span>+ {u.displayName || formatUnitClassName(u.unitClass)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </TacticalField>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
          <TacticalField
            fieldId="mode.allowedUnitClasses"
            helpKey="mode.allowedUnitClasses"
            label={`Allowed Units Only (${(draft.rules.allowedUnitClasses ?? []).length === 0 ? 'All Enabled' : `${draft.rules.allowedUnitClasses?.length} Allowlisted`})`}
            dirty={isRuleDirty('allowedUnitClasses')}
            delta="MOD"
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      allowedUnitClasses: [...(savedSelected.rules.allowedUnitClasses ?? [])],
                    })
                : undefined
            }
          >
            <TacticalChipMatrix
              label="UNIT ALLOWLIST (EMPTY = ALL)"
              options={rosterUnitChipOptions}
              selectedValues={draft.rules.allowedUnitClasses ?? []}
              onChange={(next) => patchRules({ allowedUnitClasses: next })}
              accent="emerald"
              columnsClassName="grid-cols-2 sm:grid-cols-3"
              emptyText="No deployable units."
            />
          </TacticalField>

          <TacticalField
            fieldId="mode.bannedUnitClasses"
            helpKey="mode.bannedUnitClasses"
            label={`Banned Units (${(draft.rules.bannedUnitClasses ?? []).length} Banned)`}
            dirty={isRuleDirty('bannedUnitClasses')}
            delta="MOD"
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      bannedUnitClasses: [...(savedSelected.rules.bannedUnitClasses ?? [])],
                    })
                : undefined
            }
          >
            <TacticalChipMatrix
              label="UNIT BANLIST"
              options={rosterUnitChipOptions}
              selectedValues={draft.rules.bannedUnitClasses ?? []}
              onChange={(next) => patchRules({ bannedUnitClasses: next })}
              accent="amber"
              columnsClassName="grid-cols-2 sm:grid-cols-3"
              emptyText="No deployable units."
            />
          </TacticalField>
        </div>
      </section>
    </>
  );
};
