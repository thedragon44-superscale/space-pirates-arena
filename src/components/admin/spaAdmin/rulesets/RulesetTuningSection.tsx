// src/components/admin/spaAdmin/rulesets/RulesetTuningSection.tsx
// Section 3: Simulation, Support, Cryo & AI Scaling Tuning (Sub-decks 3A–3G).
import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  SPAAIFlagshipTuning,
  SPAAIHarvesterTuning,
  SPAAIManeuverTuning,
  SPAAIRepairTuning,
  SPAAITargetingTuning,
  SPARuleset,
  SPATuningConfig,
  defaultSPATuningConfig,
} from '../../../../services/spaService';
import {
  InlineConfirmArm,
  TacticalField,
  TacticalNumberInput,
  TacticalSliderField,
} from '../../ui';
import { type AITuningGroupKey, fmtRsDelta } from '../spaAdminUtils';

type AITuningMap = {
  aiTargeting: SPAAITargetingTuning;
  aiManeuver: SPAAIManeuverTuning;
  aiRepair: SPAAIRepairTuning;
  aiHarvester: SPAAIHarvesterTuning;
  aiFlagship: SPAAIFlagshipTuning;
};

interface AITuningTabMeta {
  key: AITuningGroupKey;
  label: string;
}

const AI_TUNING_TABS: readonly AITuningTabMeta[] = [
  { key: 'aiTargeting', label: 'Targeting (11)' },
  { key: 'aiManeuver', label: 'Maneuver (13)' },
  { key: 'aiRepair', label: 'Repair (7)' },
  { key: 'aiHarvester', label: 'Harvester (10)' },
  { key: 'aiFlagship', label: 'Flagship (6)' },
];

export interface RulesetTuningSectionProps {
  rulesetDraft: SPARuleset;
  savedRuleset: SPARuleset | null;
  onPatchTuning: (patch: Partial<SPATuningConfig>) => void;
}

export const RulesetTuningSection: React.FC<RulesetTuningSectionProps> = ({
  rulesetDraft,
  savedRuleset,
  onPatchTuning,
}) => {
  const [aiDeckOpen, setAiDeckOpen] = useState(false);
  const [activeAiTab, setActiveAiTab] = useState<AITuningGroupKey>('aiTargeting');
  const aiDeckRef = useRef<HTMLDivElement | null>(null);

  const defaults = useMemo(() => defaultSPATuningConfig(), []);

  const tnDirty = <K extends keyof SPATuningConfig>(key: K): boolean =>
    Boolean(
      savedRuleset &&
        (rulesetDraft.tuning[key] ?? 0) !== (savedRuleset.tuning[key] ?? 0)
    );

  const getAiGroup = <G extends AITuningGroupKey>(
    src: SPARuleset | null | undefined,
    groupKey: G
  ): AITuningMap[G] => {
    const defGroup = defaults[groupKey] as AITuningMap[G];
    const rawGroup = src?.tuning?.[groupKey] as Partial<AITuningMap[G]> | undefined;
    return { ...defGroup, ...(rawGroup || {}) };
  };

  const patchAiGroup = <G extends AITuningGroupKey>(
    groupKey: G,
    patch: Partial<AITuningMap[G]>
  ) => {
    const cur = getAiGroup(rulesetDraft, groupKey);
    onPatchTuning({ [groupKey]: { ...cur, ...patch } } as Partial<SPATuningConfig>);
  };

  const aiDirty = <G extends AITuningGroupKey, K extends keyof AITuningMap[G]>(
    groupKey: G,
    fieldKey: K
  ): boolean => {
    if (!savedRuleset) return false;
    const dVal = getAiGroup(rulesetDraft, groupKey)[fieldKey] as unknown as number;
    const sVal = getAiGroup(savedRuleset, groupKey)[fieldKey] as unknown as number;
    return Math.abs((dVal ?? 0) - (sVal ?? 0)) > 1e-6;
  };

  const countGroupDirty = (groupKey: AITuningGroupKey): number => {
    if (!savedRuleset) return 0;
    const dGrp = getAiGroup(rulesetDraft, groupKey) as unknown as Record<string, number>;
    const sGrp = getAiGroup(savedRuleset, groupKey) as unknown as Record<string, number>;
    let n = 0;
    for (const k of Object.keys(dGrp)) {
      if (Math.abs((dGrp[k] ?? 0) - (sGrp[k] ?? 0)) > 1e-6) n++;
    }
    return n;
  };

  const aiDirtyCount = AI_TUNING_TABS.reduce((acc, tab) => acc + countGroupDirty(tab.key), 0);

  const handleJumpToAiDeck = () => {
    setAiDeckOpen(true);
    requestAnimationFrame(() => {
      aiDeckRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const aiT = getAiGroup(rulesetDraft, 'aiTargeting');
  const savedAiT = getAiGroup(savedRuleset, 'aiTargeting');
  const aiM = getAiGroup(rulesetDraft, 'aiManeuver');
  const savedAiM = getAiGroup(savedRuleset, 'aiManeuver');
  const aiR = getAiGroup(rulesetDraft, 'aiRepair');
  const savedAiR = getAiGroup(savedRuleset, 'aiRepair');
  const aiH = getAiGroup(rulesetDraft, 'aiHarvester');
  const savedAiH = getAiGroup(savedRuleset, 'aiHarvester');
  const aiF = getAiGroup(rulesetDraft, 'aiFlagship');
  const savedAiF = getAiGroup(savedRuleset, 'aiFlagship');

  const renderAiNumberField = <G extends AITuningGroupKey, K extends keyof AITuningMap[G] & string>(
    groupKey: G,
    fieldKey: K,
    label: string,
    val: number,
    savedVal: number,
    opts: {
      min: number;
      max: number;
      step: number;
      fallback: number;
      unit?: string;
      integer?: boolean;
      onCommit?: (v: number) => void;
    }
  ) => {
    const dirty = aiDirty(groupKey, fieldKey);
    const helpId = `${groupKey}.${fieldKey}`;
    return (
      <TacticalField
        key={helpId}
        fieldId={helpId}
        helpKey={helpId}
        label={label}
        dirty={dirty}
        delta={fmtRsDelta(savedVal, val)}
        onUndo={
          savedRuleset
            ? () => patchAiGroup(groupKey, { [fieldKey]: savedVal } as Partial<AITuningMap[G]>)
            : undefined
        }
      >
        <TacticalNumberInput
          min={opts.min}
          max={opts.max}
          step={opts.step}
          fallback={opts.fallback}
          integer={opts.integer}
          unit={opts.unit}
          scrubbable
          dirty={dirty}
          value={val}
          onCommit={(v) => {
            if (opts.onCommit) {
              opts.onCommit(v);
              return;
            }
            const next = opts.integer ? Math.round(v) : v;
            patchAiGroup(groupKey, { [fieldKey]: next } as Partial<AITuningMap[G]>);
          }}
        />
      </TacticalField>
    );
  };

  const renderAiSliderField = <G extends AITuningGroupKey, K extends keyof AITuningMap[G] & string>(
    groupKey: G,
    fieldKey: K,
    label: string,
    val: number,
    savedVal: number,
    opts: {
      min: number;
      max: number;
      step: number;
      unit?: string;
      accent?: 'cyan' | 'amber' | 'emerald' | 'magenta';
      onChange?: (v: number) => void;
    }
  ) => {
    const dirty = aiDirty(groupKey, fieldKey);
    const helpId = `${groupKey}.${fieldKey}`;
    return (
      <TacticalSliderField
        key={helpId}
        fieldId={helpId}
        helpKey={helpId}
        label={label}
        min={opts.min}
        max={opts.max}
        step={opts.step}
        unit={opts.unit}
        accent={opts.accent ?? 'cyan'}
        dirty={dirty}
        delta={fmtRsDelta(savedVal, val)}
        onUndo={
          savedRuleset
            ? () => patchAiGroup(groupKey, { [fieldKey]: savedVal } as Partial<AITuningMap[G]>)
            : undefined
        }
        value={val}
        onChange={(v) => {
          if (opts.onChange) {
            opts.onChange(v);
            return;
          }
          patchAiGroup(groupKey, { [fieldKey]: v } as Partial<AITuningMap[G]>);
        }}
      />
    );
  };

  return (
    <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
        <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)]">
          3. Simulation, Support, Cryo &amp; AI Scaling Tuning
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleJumpToAiDeck}
            className="h-7 px-2.5 rounded-none border-2 border-[var(--spa-amber-hot)]/50 bg-[var(--spa-amber-dim)] hover:border-[var(--spa-amber-hot)] text-[var(--spa-amber-hot)] font-mono text-[10px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1.5 cursor-pointer spa-snap"
          >
            <span>AI Tuning (47)</span>
            {aiDirtyCount > 0 && (
              <span className="px-1 py-0.5 bg-amber-500 text-slate-950 text-[9px] font-extrabold leading-none">
                · {aiDirtyCount} edited
              </span>
            )}
          </button>
          <InlineConfirmArm
            iconOnly={false}
            label="Reset Tuning"
            confirmPrompt="RESET ALL TUNING?"
            ariaLabel="Reset all tuning parameters to defaults"
            onConfirm={() => onPatchTuning(defaultSPATuningConfig())}
          />
        </div>
      </div>

      <div className="font-mono text-[10px] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] border-2 border-[var(--spa-emerald)]/40 px-3 py-2">
        [LOCKED LAW] Harvesters strictly mine their assigned resource class only, fill to 100%
        cargo capacity before detaching from a node, and receive active right-of-way from friendly
        ships while returning.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Sub-deck 3A: Cargo Logistics */}
        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)] border-b border-[var(--spa-border-dim)] pb-1.5">
            [3A // CARGO LOGISTICS]
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TacticalField
              fieldId="cargoPickupRadius"
              helpKey="cargoPickupRadius"
              label="Cargo Pickup Radius"
              dirty={tnDirty('cargoPickupRadius')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.cargoPickupRadius,
                rulesetDraft.tuning.cargoPickupRadius
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({
                        cargoPickupRadius: savedRuleset.tuning.cargoPickupRadius,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={15}
                max={200}
                step={2}
                fallback={52}
                unit="px"
                scrubbable
                dirty={tnDirty('cargoPickupRadius')}
                value={rulesetDraft.tuning.cargoPickupRadius}
                onCommit={(v) => onPatchTuning({ cargoPickupRadius: v })}
              />
            </TacticalField>

            <TacticalField
              fieldId="cargoSeekRange"
              helpKey="cargoSeekRange"
              label="Cargo Seek Range"
              dirty={tnDirty('cargoSeekRange')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.cargoSeekRange,
                rulesetDraft.tuning.cargoSeekRange
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({ cargoSeekRange: savedRuleset.tuning.cargoSeekRange })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={100}
                max={4000}
                step={50}
                fallback={950}
                unit="px"
                scrubbable
                dirty={tnDirty('cargoSeekRange')}
                value={rulesetDraft.tuning.cargoSeekRange}
                onCommit={(v) => onPatchTuning({ cargoSeekRange: v })}
              />
            </TacticalField>
          </div>
        </div>

        {/* Sub-deck 3B: Rally & Repair */}
        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-emerald)] border-b border-[var(--spa-border-dim)] pb-1.5">
            [3B // RALLY &amp; REPAIR]
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TacticalField
              fieldId="rallyAuraRegenPerSec"
              helpKey="rallyAuraRegenPerSec"
              label="Ship Rally Regen"
              dirty={tnDirty('rallyAuraRegenPerSec')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.rallyAuraRegenPerSec,
                rulesetDraft.tuning.rallyAuraRegenPerSec
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({
                        rallyAuraRegenPerSec: savedRuleset.tuning.rallyAuraRegenPerSec,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={0}
                max={200}
                step={1}
                fallback={0}
                unit="sh/s"
                scrubbable
                dirty={tnDirty('rallyAuraRegenPerSec')}
                value={rulesetDraft.tuning.rallyAuraRegenPerSec}
                onCommit={(v) => onPatchTuning({ rallyAuraRegenPerSec: v })}
              />
            </TacticalField>

            <TacticalField
              fieldId="baseRallyRegenPerSec"
              helpKey="baseRallyRegenPerSec"
              label="Base Rally Regen"
              dirty={tnDirty('baseRallyRegenPerSec')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.baseRallyRegenPerSec,
                rulesetDraft.tuning.baseRallyRegenPerSec
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({
                        baseRallyRegenPerSec: savedRuleset.tuning.baseRallyRegenPerSec,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={0}
                max={200}
                step={1}
                fallback={0}
                unit="sh/s"
                scrubbable
                dirty={tnDirty('baseRallyRegenPerSec')}
                value={rulesetDraft.tuning.baseRallyRegenPerSec}
                onCommit={(v) => onPatchTuning({ baseRallyRegenPerSec: v })}
              />
            </TacticalField>

            <TacticalField
              fieldId="repairSupplyMax"
              helpKey="repairSupplyMax"
              label="Repair Supply Max"
              dirty={tnDirty('repairSupplyMax')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.repairSupplyMax,
                rulesetDraft.tuning.repairSupplyMax
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({ repairSupplyMax: savedRuleset.tuning.repairSupplyMax })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={50}
                max={5000}
                step={50}
                fallback={600}
                unit="hp"
                scrubbable
                dirty={tnDirty('repairSupplyMax')}
                value={rulesetDraft.tuning.repairSupplyMax}
                onCommit={(v) => onPatchTuning({ repairSupplyMax: v })}
              />
            </TacticalField>

            <TacticalField
              fieldId="healingRebindRange"
              helpKey="healingRebindRange"
              label="Heal Rebind Range"
              dirty={tnDirty('healingRebindRange')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.healingRebindRange ?? 650,
                rulesetDraft.tuning.healingRebindRange ?? 650
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({
                        healingRebindRange: savedRuleset.tuning.healingRebindRange ?? 650,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={100}
                max={3000}
                step={50}
                fallback={650}
                unit="px"
                scrubbable
                dirty={tnDirty('healingRebindRange')}
                value={rulesetDraft.tuning.healingRebindRange ?? 650}
                onCommit={(v) => onPatchTuning({ healingRebindRange: v })}
              />
            </TacticalField>
          </div>
        </div>

        {/* Sub-deck 3C: Cryo Physics */}
        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)] border-b border-[var(--spa-border-dim)] pb-1.5">
            [3C // CRYO PHYSICS]
          </div>
          <div className="flex flex-col gap-2.5">
            <TacticalSliderField
              fieldId="cryoDamageMult"
              helpKey="cryoDamageMult"
              label="Cryo Cloud Damage Multiplier"
              min={0.1}
              max={5}
              step={0.1}
              unit="×"
              accent="cyan"
              dirty={tnDirty('cryoDamageMult')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.cryoDamageMult,
                rulesetDraft.tuning.cryoDamageMult
              )}
              onUndo={
                savedRuleset
                  ? () => onPatchTuning({ cryoDamageMult: savedRuleset.tuning.cryoDamageMult })
                  : undefined
              }
              value={rulesetDraft.tuning.cryoDamageMult}
              onChange={(v) => onPatchTuning({ cryoDamageMult: v })}
            />

            <TacticalSliderField
              fieldId="cryoBaseDamageMult"
              helpKey="cryoBaseDamageMult"
              label="Cryo vs. Base Damage Multiplier"
              min={0}
              max={2}
              step={0.05}
              unit="×"
              accent="cyan"
              dirty={tnDirty('cryoBaseDamageMult')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.cryoBaseDamageMult,
                rulesetDraft.tuning.cryoBaseDamageMult
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({
                        cryoBaseDamageMult: savedRuleset.tuning.cryoBaseDamageMult,
                      })
                  : undefined
              }
              value={rulesetDraft.tuning.cryoBaseDamageMult}
              onChange={(v) => onPatchTuning({ cryoBaseDamageMult: v })}
            />

            <TacticalSliderField
              fieldId="cryoMinSpeedFloor"
              helpKey="cryoMinSpeedFloor"
              label="Cryo Min Speed Floor"
              min={0.05}
              max={0.95}
              step={0.05}
              unit="×"
              accent="cyan"
              dirty={tnDirty('cryoMinSpeedFloor')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.cryoMinSpeedFloor,
                rulesetDraft.tuning.cryoMinSpeedFloor
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({
                        cryoMinSpeedFloor: savedRuleset.tuning.cryoMinSpeedFloor,
                      })
                  : undefined
              }
              value={rulesetDraft.tuning.cryoMinSpeedFloor}
              onChange={(v) => onPatchTuning({ cryoMinSpeedFloor: v })}
            />
          </div>
        </div>

        {/* Sub-deck 3D: Arena Geometry & Timers */}
        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-text-secondary)] border-b border-[var(--spa-border-dim)] pb-1.5">
            [3D // ARENA GEOMETRY &amp; TIMERS]
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TacticalField
              fieldId="squadLeashRadius"
              helpKey="squadLeashRadius"
              label="Squad Leash Radius"
              dirty={tnDirty('squadLeashRadius')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.squadLeashRadius,
                rulesetDraft.tuning.squadLeashRadius
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({ squadLeashRadius: savedRuleset.tuning.squadLeashRadius })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={60}
                max={800}
                step={10}
                fallback={210}
                unit="px"
                scrubbable
                dirty={tnDirty('squadLeashRadius')}
                value={rulesetDraft.tuning.squadLeashRadius}
                onCommit={(v) => onPatchTuning({ squadLeashRadius: v })}
              />
            </TacticalField>

            <TacticalField
              fieldId="cornerBaseMargin"
              helpKey="cornerBaseMargin"
              label="Base Anchor Inset"
              dirty={tnDirty('cornerBaseMargin')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.cornerBaseMargin,
                rulesetDraft.tuning.cornerBaseMargin
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({ cornerBaseMargin: savedRuleset.tuning.cornerBaseMargin })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={80}
                max={420}
                step={5}
                fallback={175}
                unit="px"
                scrubbable
                dirty={tnDirty('cornerBaseMargin')}
                value={rulesetDraft.tuning.cornerBaseMargin}
                onCommit={(v) => onPatchTuning({ cornerBaseMargin: v })}
              />
            </TacticalField>

            <TacticalField
              fieldId="openingWindowSec"
              helpKey="openingWindowSec"
              label="AI Opening Window"
              dirty={tnDirty('openingWindowSec')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.openingWindowSec,
                rulesetDraft.tuning.openingWindowSec
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({ openingWindowSec: savedRuleset.tuning.openingWindowSec })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={0}
                max={300}
                step={5}
                fallback={0}
                integer
                unit="s"
                scrubbable
                dirty={tnDirty('openingWindowSec')}
                value={rulesetDraft.tuning.openingWindowSec}
                onCommit={(v) => onPatchTuning({ openingWindowSec: v })}
              />
            </TacticalField>

            <TacticalField
              fieldId="multiplayerReadyTimerSec"
              helpKey="multiplayerReadyTimerSec"
              label="Multiplayer Ready Timer"
              dirty={tnDirty('multiplayerReadyTimerSec')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.multiplayerReadyTimerSec ?? 45,
                rulesetDraft.tuning.multiplayerReadyTimerSec ?? 45
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({
                        multiplayerReadyTimerSec:
                          savedRuleset.tuning.multiplayerReadyTimerSec ?? 45,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={5}
                max={300}
                step={5}
                fallback={45}
                integer
                unit="s"
                scrubbable
                dirty={tnDirty('multiplayerReadyTimerSec')}
                value={rulesetDraft.tuning.multiplayerReadyTimerSec ?? 45}
                onCommit={(v) => onPatchTuning({ multiplayerReadyTimerSec: v })}
              />
            </TacticalField>
          </div>
        </div>

        {/* Sub-deck 3E: AI Macro Clinch Hold (Full Width) */}
        <div className="lg:col-span-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-1.5">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-amber-hot)]">
              [3E // AI MACRO CLINCH HOLD]
            </span>
            <span className="font-mono text-[9px] text-[var(--spa-text-muted)] uppercase">
              AI cadence &amp; tactics are driven by each Fleet Commander&apos;s Deploy Profile
              &amp; Doctrines
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <TacticalSliderField
              fieldId="capitalClinchHoldPct"
              helpKey="capitalClinchHoldPct"
              label="AI Capital Clinch Hold"
              min={0.5}
              max={1}
              step={0.05}
              unit="ratio"
              accent="amber"
              dirty={tnDirty('capitalClinchHoldPct')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.capitalClinchHoldPct,
                rulesetDraft.tuning.capitalClinchHoldPct
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({
                        capitalClinchHoldPct: savedRuleset.tuning.capitalClinchHoldPct,
                      })
                  : undefined
              }
              value={rulesetDraft.tuning.capitalClinchHoldPct}
              onChange={(v) => onPatchTuning({ capitalClinchHoldPct: v })}
            />
          </div>
        </div>

        {/* Sub-deck 3F: Global Network & Interpolation Safety Bounds (Full Width) */}
        <div className="lg:col-span-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-1.5">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)]">
              [3F // NETWORK &amp; INTERPOLATION BOUNDS]
            </span>
            <span className="font-mono text-[9px] text-[var(--spa-text-muted)] uppercase">
              Authoritative clamp for all client smoothing modes
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <TacticalField
              fieldId="broadcastHz"
              helpKey="broadcastHz"
              label="Snapshot Broadcast Rate"
              dirty={tnDirty('broadcastHz')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.broadcastHz ?? 30,
                rulesetDraft.tuning.broadcastHz ?? 30
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({ broadcastHz: savedRuleset.tuning.broadcastHz ?? 30 })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={10}
                max={30}
                step={1}
                fallback={30}
                integer
                unit="Hz"
                scrubbable
                dirty={tnDirty('broadcastHz')}
                value={rulesetDraft.tuning.broadcastHz ?? 30}
                onCommit={(v) =>
                  onPatchTuning({ broadcastHz: Math.max(10, Math.min(30, Math.round(v))) })
                }
              />
            </TacticalField>

            <TacticalField
              fieldId="minRenderDelayMs"
              helpKey="minRenderDelayMs"
              label="Min Client Render Delay"
              dirty={tnDirty('minRenderDelayMs')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.minRenderDelayMs ?? 65,
                rulesetDraft.tuning.minRenderDelayMs ?? 65
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({
                        minRenderDelayMs: savedRuleset.tuning.minRenderDelayMs ?? 65,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={30}
                max={250}
                step={5}
                fallback={65}
                integer
                unit="ms"
                scrubbable
                dirty={tnDirty('minRenderDelayMs')}
                value={rulesetDraft.tuning.minRenderDelayMs ?? 65}
                onCommit={(v) => {
                  const nextMin = Math.max(30, Math.min(250, Math.round(v)));
                  const curMax = rulesetDraft.tuning.maxRenderDelayMs ?? 200;
                  onPatchTuning({
                    minRenderDelayMs: nextMin,
                    maxRenderDelayMs: Math.max(curMax, nextMin),
                  });
                }}
              />
            </TacticalField>

            <TacticalField
              fieldId="maxRenderDelayMs"
              helpKey="maxRenderDelayMs"
              label="Max Client Render Delay"
              dirty={tnDirty('maxRenderDelayMs')}
              delta={fmtRsDelta(
                savedRuleset?.tuning.maxRenderDelayMs ?? 200,
                rulesetDraft.tuning.maxRenderDelayMs ?? 200
              )}
              onUndo={
                savedRuleset
                  ? () =>
                      onPatchTuning({
                        maxRenderDelayMs: savedRuleset.tuning.maxRenderDelayMs ?? 200,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={65}
                max={400}
                step={5}
                fallback={200}
                integer
                unit="ms"
                scrubbable
                dirty={tnDirty('maxRenderDelayMs')}
                value={rulesetDraft.tuning.maxRenderDelayMs ?? 200}
                onCommit={(v) => {
                  const curMin = rulesetDraft.tuning.minRenderDelayMs ?? 65;
                  const nextMax = Math.max(curMin, Math.min(400, Math.round(v)));
                  onPatchTuning({ maxRenderDelayMs: nextMax });
                }}
              />
            </TacticalField>
          </div>
        </div>

        {/* Sub-deck 3G: Data-Driven AI Behavior Tuning (Full Width, Collapsible) */}
        <div
          ref={aiDeckRef}
          className="lg:col-span-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-1.5">
            <button
              type="button"
              onClick={() => setAiDeckOpen((prev) => !prev)}
              className="flex items-center gap-2 text-left cursor-pointer group"
              aria-expanded={aiDeckOpen}
            >
              {aiDeckOpen ? (
                <ChevronDown className="size-3.5 text-[var(--spa-amber-hot)]" />
              ) : (
                <ChevronRight className="size-3.5 text-[var(--spa-amber-hot)]" />
              )}
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-amber-hot)] group-hover:underline">
                [3G // DATA-DRIVEN AI BEHAVIOR TUNING]
              </span>
              {aiDirtyCount > 0 && (
                <Badge size="xs" variant="amber">
                  {aiDirtyCount} MODIFIED
                </Badge>
              )}
            </button>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[9px] text-[var(--spa-text-muted)] uppercase">
                47 compiled scoring, kiting, repair, harvester &amp; flagship weights
              </span>
              {aiDeckOpen && (
                <InlineConfirmArm
                  iconOnly={false}
                  label="Reset AI"
                  confirmPrompt="RESET 3G?"
                  ariaLabel="Reset all 3G AI behavior tuning parameters to defaults"
                  onConfirm={() =>
                    onPatchTuning({
                      aiTargeting: { ...defaults.aiTargeting! },
                      aiManeuver: { ...defaults.aiManeuver! },
                      aiRepair: { ...defaults.aiRepair! },
                      aiHarvester: { ...defaults.aiHarvester! },
                      aiFlagship: { ...defaults.aiFlagship! },
                    })
                  }
                />
              )}
            </div>
          </div>

          {aiDeckOpen && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {AI_TUNING_TABS.map((tab) => {
                  const dirtyCount = countGroupDirty(tab.key);
                  const isActive = activeAiTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveAiTab(tab.key)}
                      className={`h-7 px-2.5 text-[11px] font-mono uppercase tracking-wider border transition cursor-pointer flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                          : 'bg-slate-950/75 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {dirtyCount > 0 && (
                        <span
                          className={`px-1 text-[9px] font-bold ${
                            isActive
                              ? 'bg-slate-950/25 text-slate-950'
                              : 'bg-amber-500/25 text-amber-300'
                          }`}
                        >
                          {dirtyCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {activeAiTab === 'aiTargeting' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {renderAiNumberField(
                    'aiTargeting',
                    'leaderFocusBonus',
                    'Leader Focus Score Bonus',
                    aiT.leaderFocusBonus,
                    savedAiT.leaderFocusBonus,
                    { min: -2000, max: -1, step: 10, fallback: -280 }
                  )}
                  {renderAiNumberField(
                    'aiTargeting',
                    'squadSaturationPenalty',
                    'Squad Target Saturation Penalty',
                    aiT.squadSaturationPenalty,
                    savedAiT.squadSaturationPenalty,
                    { min: 1, max: 2000, step: 10, fallback: 240 }
                  )}
                  {renderAiNumberField(
                    'aiTargeting',
                    'harvesterSaturationPenalty',
                    'Harvester Saturation Penalty',
                    aiT.harvesterSaturationPenalty,
                    savedAiT.harvesterSaturationPenalty,
                    { min: 1, max: 2000, step: 10, fallback: 420 }
                  )}
                  {renderAiNumberField(
                    'aiTargeting',
                    'losBlockedPenalty',
                    'Line-of-Sight Blocked Penalty',
                    aiT.losBlockedPenalty,
                    savedAiT.losBlockedPenalty,
                    { min: 1, max: 2000, step: 5, fallback: 95 }
                  )}
                  {renderAiNumberField(
                    'aiTargeting',
                    'stealthUnacquiredPenalty',
                    'Unacquired Stealth Penalty',
                    aiT.stealthUnacquiredPenalty,
                    savedAiT.stealthUnacquiredPenalty,
                    { min: 1, max: 2000, step: 10, fallback: 170 }
                  )}
                  {renderAiSliderField(
                    'aiTargeting',
                    'rivalNearGoalPct',
                    'Rival Near Capital Goal Threshold',
                    aiT.rivalNearGoalPct,
                    savedAiT.rivalNearGoalPct,
                    { min: 0.05, max: 1.0, step: 0.02, unit: 'ratio', accent: 'amber' }
                  )}
                  {renderAiNumberField(
                    'aiTargeting',
                    'rivalNearGoalBonus',
                    'Rival Near Goal Score Bonus',
                    aiT.rivalNearGoalBonus,
                    savedAiT.rivalNearGoalBonus,
                    { min: -2000, max: -1, step: 10, fallback: -220 }
                  )}
                  {renderAiNumberField(
                    'aiTargeting',
                    'baseDefenseRadius',
                    'Home Base Defense Radius',
                    aiT.baseDefenseRadius,
                    savedAiT.baseDefenseRadius,
                    { min: 50, max: 2000, step: 20, fallback: 420, unit: 'px' }
                  )}
                  {renderAiNumberField(
                    'aiTargeting',
                    'baseDefenseBonus',
                    'Home Base Defense Score Bonus',
                    aiT.baseDefenseBonus,
                    savedAiT.baseDefenseBonus,
                    { min: -2000, max: -1, step: 10, fallback: -360 }
                  )}
                  {renderAiNumberField(
                    'aiTargeting',
                    'retaliationWindowSec',
                    'Self-Defense Retaliation Window',
                    aiT.retaliationWindowSec,
                    savedAiT.retaliationWindowSec,
                    { min: 0.5, max: 30.0, step: 0.5, fallback: 4.0, unit: 's' }
                  )}
                  {renderAiNumberField(
                    'aiTargeting',
                    'retaliationRangeMult',
                    'Retaliation Range Multiplier',
                    aiT.retaliationRangeMult,
                    savedAiT.retaliationRangeMult,
                    { min: 0.5, max: 5.0, step: 0.05, fallback: 1.35, unit: '×' }
                  )}
                </div>
              )}

              {activeAiTab === 'aiManeuver' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {renderAiSliderField(
                    'aiManeuver',
                    'kiteFracDefault',
                    'Default Kite Distance Ratio',
                    aiM.kiteFracDefault,
                    savedAiM.kiteFracDefault,
                    { min: 0.05, max: 0.95, step: 0.02, unit: '×', accent: 'cyan' }
                  )}
                  {renderAiSliderField(
                    'aiManeuver',
                    'kiteFracStandoff',
                    'Standoff Kite Distance Ratio',
                    aiM.kiteFracStandoff,
                    savedAiM.kiteFracStandoff,
                    { min: 0.05, max: 0.95, step: 0.02, unit: '×', accent: 'cyan' }
                  )}
                  {renderAiSliderField(
                    'aiManeuver',
                    'kiteFracBrawl',
                    'Brawl Dive Kite Ratio',
                    aiM.kiteFracBrawl,
                    savedAiM.kiteFracBrawl,
                    { min: 0.05, max: 0.95, step: 0.02, unit: '×', accent: 'amber' }
                  )}
                  {renderAiSliderField(
                    'aiManeuver',
                    'kiteFracDisengage',
                    'Disengage Regroup Kite Ratio',
                    aiM.kiteFracDisengage,
                    savedAiM.kiteFracDisengage,
                    { min: 0.05, max: 0.95, step: 0.02, unit: '×', accent: 'magenta' }
                  )}
                  {renderAiSliderField(
                    'aiManeuver',
                    'kiteFracScreen',
                    'Screen Intercept Kite Ratio',
                    aiM.kiteFracScreen,
                    savedAiM.kiteFracScreen,
                    { min: 0.05, max: 0.95, step: 0.02, unit: '×', accent: 'emerald' }
                  )}
                  {renderAiSliderField(
                    'aiManeuver',
                    'aggressionKiteScale',
                    'Aggression Kite Scale',
                    aiM.aggressionKiteScale,
                    savedAiM.aggressionKiteScale,
                    { min: 0.01, max: 1.0, step: 0.02, accent: 'amber' }
                  )}
                  {renderAiSliderField(
                    'aiManeuver',
                    'cautionKiteScale',
                    'Caution Kite Scale',
                    aiM.cautionKiteScale,
                    savedAiM.cautionKiteScale,
                    { min: 0.01, max: 1.0, step: 0.02, accent: 'cyan' }
                  )}
                  {renderAiNumberField(
                    'aiManeuver',
                    'escortPeelBase',
                    'Base Escort Peel Range',
                    aiM.escortPeelBase,
                    savedAiM.escortPeelBase,
                    { min: 50, max: 2000, step: 20, fallback: 460, unit: 'px' }
                  )}
                  {renderAiNumberField(
                    'aiManeuver',
                    'escortPeelAnchor',
                    'Anchor Escort Peel Range',
                    aiM.escortPeelAnchor,
                    savedAiM.escortPeelAnchor,
                    { min: 50, max: 2000, step: 20, fallback: 580, unit: 'px' }
                  )}
                  {renderAiNumberField(
                    'aiManeuver',
                    'leashMinScale',
                    'Tight Cohesion Leash Min Scale',
                    aiM.leashMinScale,
                    savedAiM.leashMinScale,
                    {
                      min: 0.2,
                      max: 4.0,
                      step: 0.05,
                      fallback: 0.65,
                      unit: '×',
                      onCommit: (v) => {
                        const nextMin = Math.max(0.2, Math.min(4.0, v));
                        patchAiGroup('aiManeuver', {
                          leashMinScale: nextMin,
                          leashMaxScale: Math.max(aiM.leashMaxScale, nextMin),
                        });
                      },
                    }
                  )}
                  {renderAiNumberField(
                    'aiManeuver',
                    'leashMaxScale',
                    'Loose Cohesion Leash Max Scale',
                    aiM.leashMaxScale,
                    savedAiM.leashMaxScale,
                    {
                      min: Math.max(0.2, aiM.leashMinScale),
                      max: 4.0,
                      step: 0.05,
                      fallback: 1.55,
                      unit: '×',
                      onCommit: (v) => {
                        const nextMax = Math.max(aiM.leashMinScale, Math.min(4.0, v));
                        patchAiGroup('aiManeuver', { leashMaxScale: nextMax });
                      },
                    }
                  )}
                  {renderAiSliderField(
                    'aiManeuver',
                    'disengageHullHysteresis',
                    'Disengage Hull Recovery Hysteresis',
                    aiM.disengageHullHysteresis,
                    savedAiM.disengageHullHysteresis,
                    { min: 0.01, max: 0.6, step: 0.01, unit: 'ratio', accent: 'magenta' }
                  )}
                  {renderAiSliderField(
                    'aiManeuver',
                    'disengageShieldRecoveryPct',
                    'Disengage Shield Recovery Threshold',
                    aiM.disengageShieldRecoveryPct,
                    savedAiM.disengageShieldRecoveryPct,
                    { min: 0.05, max: 1.0, step: 0.05, unit: 'ratio', accent: 'cyan' }
                  )}
                </div>
              )}

              {activeAiTab === 'aiRepair' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {renderAiNumberField(
                    'aiRepair',
                    'dmgRatioWeight',
                    'Damage Ratio Triage Weight',
                    aiR.dmgRatioWeight,
                    savedAiR.dmgRatioWeight,
                    { min: 1, max: 5000, step: 50, fallback: 1200 }
                  )}
                  {renderAiNumberField(
                    'aiRepair',
                    'missingHullWeight',
                    'Missing Hull HP Weight',
                    aiR.missingHullWeight,
                    savedAiR.missingHullWeight,
                    { min: 0.1, max: 50, step: 0.1, fallback: 2.5 }
                  )}
                  {renderAiNumberField(
                    'aiRepair',
                    'distancePenalty',
                    'Patient Distance Penalty',
                    aiR.distancePenalty,
                    savedAiR.distancePenalty,
                    { min: 0.01, max: 20, step: 0.05, fallback: 0.45 }
                  )}
                  {renderAiNumberField(
                    'aiRepair',
                    'loadedHarvesterBonus',
                    'Loaded Harvester Triage Bonus',
                    aiR.loadedHarvesterBonus,
                    savedAiR.loadedHarvesterBonus,
                    { min: 1, max: 2000, step: 10, fallback: 220 }
                  )}
                  {renderAiNumberField(
                    'aiRepair',
                    'ownSeatBonus',
                    'Own-Fleet Patient Preference Bonus',
                    aiR.ownSeatBonus,
                    savedAiR.ownSeatBonus,
                    { min: 1, max: 2000, step: 10, fallback: 80 }
                  )}
                  {renderAiSliderField(
                    'aiRepair',
                    'proactiveResupplyPct',
                    'Proactive Resupply Threshold',
                    aiR.proactiveResupplyPct,
                    savedAiR.proactiveResupplyPct,
                    { min: 0.05, max: 0.95, step: 0.05, unit: 'ratio', accent: 'emerald' }
                  )}
                  {renderAiNumberField(
                    'aiRepair',
                    'resupplyRefillSec',
                    'Base Repair Bay Refill Time',
                    aiR.resupplyRefillSec,
                    savedAiR.resupplyRefillSec,
                    { min: 0.25, max: 30.0, step: 0.25, fallback: 2.0, unit: 's' }
                  )}
                </div>
              )}

              {activeAiTab === 'aiHarvester' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {renderAiNumberField(
                    'aiHarvester',
                    'homeDistWeight',
                    'Home Distance Score Weight',
                    aiH.homeDistWeight,
                    savedAiH.homeDistWeight,
                    { min: 0.01, max: 5.0, step: 0.05, fallback: 0.35 }
                  )}
                  {renderAiNumberField(
                    'aiHarvester',
                    'sameSeatNodePenalty',
                    'Friendly Node Crowding Penalty',
                    aiH.sameSeatNodePenalty,
                    savedAiH.sameSeatNodePenalty,
                    { min: 1, max: 5000, step: 20, fallback: 980 }
                  )}
                  {renderAiNumberField(
                    'aiHarvester',
                    'sameSeatClusterPenalty',
                    'Friendly Cluster Crowding Penalty',
                    aiH.sameSeatClusterPenalty,
                    savedAiH.sameSeatClusterPenalty,
                    { min: 1, max: 5000, step: 20, fallback: 340 }
                  )}
                  {renderAiNumberField(
                    'aiHarvester',
                    'enemyHarvNodePenalty',
                    'Enemy Harvester Node Penalty',
                    aiH.enemyHarvNodePenalty,
                    savedAiH.enemyHarvNodePenalty,
                    { min: 1, max: 5000, step: 20, fallback: 180 }
                  )}
                  {renderAiNumberField(
                    'aiHarvester',
                    'enemyThreatRadius',
                    'Hostile Combat Threat Radius',
                    aiH.enemyThreatRadius,
                    savedAiH.enemyThreatRadius,
                    { min: 50, max: 2000, step: 20, fallback: 420, unit: 'px' }
                  )}
                  {renderAiNumberField(
                    'aiHarvester',
                    'allyCoverRadius',
                    'Allied Escort Cover Radius',
                    aiH.allyCoverRadius,
                    savedAiH.allyCoverRadius,
                    { min: 50, max: 2000, step: 20, fallback: 380, unit: 'px' }
                  )}
                  {renderAiNumberField(
                    'aiHarvester',
                    'allyCoverBonus',
                    'Allied Cover Score Offset',
                    aiH.allyCoverBonus,
                    savedAiH.allyCoverBonus,
                    { min: 1, max: 2000, step: 10, fallback: 110 }
                  )}
                  {renderAiNumberField(
                    'aiHarvester',
                    'allyCoverCap',
                    'Max Allied Cover Offset Cap',
                    aiH.allyCoverCap,
                    savedAiH.allyCoverCap,
                    { min: 1, max: 3000, step: 10, fallback: 240 }
                  )}
                  {renderAiNumberField(
                    'aiHarvester',
                    'nodeStickinessBonus',
                    'Current Node Stickiness Bonus',
                    aiH.nodeStickinessBonus,
                    savedAiH.nodeStickinessBonus,
                    { min: -2000, max: -1, step: 10, fallback: -220 }
                  )}
                  {renderAiNumberField(
                    'aiHarvester',
                    'reevalIntervalTicks',
                    'Node Re-Evaluation Interval',
                    aiH.reevalIntervalTicks,
                    savedAiH.reevalIntervalTicks,
                    { min: 10, max: 300, step: 5, fallback: 55, integer: true, unit: 't' }
                  )}
                </div>
              )}

              {activeAiTab === 'aiFlagship' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {renderAiSliderField(
                    'aiFlagship',
                    'holdEnterMult',
                    'Advance Hold-Enter Range Mult',
                    aiF.holdEnterMult,
                    savedAiF.holdEnterMult,
                    {
                      min: 0.3,
                      max: 1.5,
                      step: 0.02,
                      unit: '×',
                      accent: 'amber',
                      onChange: (v) => {
                        const nextEnter = Math.max(0.3, Math.min(1.5, Number(v.toFixed(2))));
                        const minExit = Math.min(2.0, Number((nextEnter + 0.05).toFixed(2)));
                        patchAiGroup('aiFlagship', {
                          holdEnterMult: nextEnter,
                          holdExitMult: Math.max(aiF.holdExitMult, minExit),
                        });
                      },
                    }
                  )}
                  {renderAiSliderField(
                    'aiFlagship',
                    'holdExitMult',
                    'Advance Hold-Exit Range Mult',
                    aiF.holdExitMult,
                    savedAiF.holdExitMult,
                    {
                      min: Math.min(2.0, Number((aiF.holdEnterMult + 0.05).toFixed(2))),
                      max: 2.0,
                      step: 0.02,
                      unit: '×',
                      accent: 'amber',
                      onChange: (v) => {
                        const minExit = Math.min(2.0, Number((aiF.holdEnterMult + 0.05).toFixed(2)));
                        const nextExit = Math.max(minExit, Math.min(2.0, Number(v.toFixed(2))));
                        patchAiGroup('aiFlagship', { holdExitMult: nextExit });
                      },
                    }
                  )}
                  {renderAiNumberField(
                    'aiFlagship',
                    'coverMaxDist',
                    'Evade Cover Max Search Distance',
                    aiF.coverMaxDist,
                    savedAiF.coverMaxDist,
                    { min: 100, max: 4000, step: 50, fallback: 1250, unit: 'px' }
                  )}
                  {renderAiNumberField(
                    'aiFlagship',
                    'supportHarvUnderFireBonus',
                    'Support Harvester Under Fire Bonus',
                    aiF.supportHarvUnderFireBonus,
                    savedAiF.supportHarvUnderFireBonus,
                    { min: -2000, max: -1, step: 20, fallback: -800 }
                  )}
                  {renderAiNumberField(
                    'aiFlagship',
                    'supportHarvCargoBonus',
                    'Support Loaded Harvester Bonus',
                    aiF.supportHarvCargoBonus,
                    savedAiF.supportHarvCargoBonus,
                    { min: -2000, max: -1, step: 10, fallback: -220 }
                  )}
                  {renderAiNumberField(
                    'aiFlagship',
                    'supportHarvStickyBonus',
                    'Support Escort Stickiness Bonus',
                    aiF.supportHarvStickyBonus,
                    savedAiF.supportHarvStickyBonus,
                    { min: -2000, max: -1, step: 10, fallback: -260 }
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};
