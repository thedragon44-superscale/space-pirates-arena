// src/components/admin/spaAdmin/rulesets/RulesetCoreLawsSection.tsx
// Section 1: Core Deployment, Pacing & Cargo Laws.
import React from 'react';
import { SPARuleset } from '../../../../services/spaService';
import { TacticalField, TacticalNumberInput } from '../../ui';
import { fmtRsDelta } from '../spaAdminUtils';

export interface RulesetCoreLawsSectionProps {
  rulesetDraft: SPARuleset;
  savedRuleset: SPARuleset | null;
  onCommitEdit: (updater: (prev: SPARuleset) => SPARuleset) => void;
  onOpenGameModes: () => void;
}

export const RulesetCoreLawsSection: React.FC<RulesetCoreLawsSectionProps> = ({
  rulesetDraft,
  savedRuleset,
  onCommitEdit,
  onOpenGameModes,
}) => {
  const rsDirty = <K extends keyof SPARuleset>(key: K): boolean =>
    Boolean(savedRuleset && rulesetDraft[key] !== savedRuleset[key]);

  return (
    <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
        <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
          1. Core Deployment, Pacing &amp; Cargo Laws
        </h3>
        <button
          type="button"
          onClick={onOpenGameModes}
          className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--spa-cyan)] hover:underline underline-offset-2 cursor-pointer"
        >
          Economy, caps, timers &amp; win conditions live in Game Modes →
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <TacticalField
          fieldId="squadCostMultiplier"
          helpKey="squadCostMultiplier"
          label="Squad Cost Multiplier"
          dirty={rsDirty('squadCostMultiplier')}
          delta={fmtRsDelta(savedRuleset?.squadCostMultiplier, rulesetDraft.squadCostMultiplier)}
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    squadCostMultiplier: savedRuleset.squadCostMultiplier,
                  }))
              : undefined
          }
        >
          <TacticalNumberInput
            min={0.25}
            max={3}
            step={0.05}
            fallback={1}
            unit="×"
            scrubbable
            dirty={rsDirty('squadCostMultiplier')}
            value={rulesetDraft.squadCostMultiplier}
            onCommit={(v) => onCommitEdit((p) => ({ ...p, squadCostMultiplier: v }))}
          />
        </TacticalField>

        <TacticalField
          fieldId="battalionCostMultiplier"
          helpKey="battalionCostMultiplier"
          label="Battalion Cost Multiplier"
          dirty={rsDirty('battalionCostMultiplier')}
          delta={fmtRsDelta(
            savedRuleset?.battalionCostMultiplier,
            rulesetDraft.battalionCostMultiplier
          )}
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    battalionCostMultiplier: savedRuleset.battalionCostMultiplier,
                  }))
              : undefined
          }
        >
          <TacticalNumberInput
            min={0.25}
            max={3}
            step={0.05}
            fallback={1}
            unit="×"
            scrubbable
            dirty={rsDirty('battalionCostMultiplier')}
            value={rulesetDraft.battalionCostMultiplier}
            onCommit={(v) => onCommitEdit((p) => ({ ...p, battalionCostMultiplier: v }))}
          />
        </TacticalField>

        <TacticalField
          fieldId="deployCooldownTicks"
          helpKey="deployCooldownTicks"
          label="Deploy Cooldown"
          dirty={rsDirty('deployCooldownTicks')}
          delta={fmtRsDelta(savedRuleset?.deployCooldownTicks, rulesetDraft.deployCooldownTicks)}
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    deployCooldownTicks: savedRuleset.deployCooldownTicks,
                  }))
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={120}
            step={1}
            fallback={0}
            integer
            unit="tks"
            scrubbable
            dirty={rsDirty('deployCooldownTicks')}
            value={rulesetDraft.deployCooldownTicks}
            onCommit={(v) => onCommitEdit((p) => ({ ...p, deployCooldownTicks: v }))}
          />
        </TacticalField>

        <TacticalField
          fieldId="countdownSec"
          helpKey="countdownSec"
          label="Start Countdown"
          dirty={rsDirty('countdownSec')}
          delta={fmtRsDelta(savedRuleset?.countdownSec, rulesetDraft.countdownSec)}
          onUndo={
            savedRuleset
              ? () => onCommitEdit((p) => ({ ...p, countdownSec: savedRuleset.countdownSec }))
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={30}
            step={1}
            fallback={0}
            integer
            unit="s"
            scrubbable
            dirty={rsDirty('countdownSec')}
            value={rulesetDraft.countdownSec}
            onCommit={(v) => onCommitEdit((p) => ({ ...p, countdownSec: v }))}
          />
        </TacticalField>

        <TacticalField
          fieldId="targetClusterCount"
          helpKey="targetClusterCount"
          label="Fallback Clusters"
          dirty={rsDirty('targetClusterCount')}
          delta={fmtRsDelta(savedRuleset?.targetClusterCount, rulesetDraft.targetClusterCount)}
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    targetClusterCount: savedRuleset.targetClusterCount,
                  }))
              : undefined
          }
        >
          <TacticalNumberInput
            min={1}
            max={25}
            step={1}
            fallback={1}
            integer
            unit="cls"
            scrubbable
            dirty={rsDirty('targetClusterCount')}
            value={rulesetDraft.targetClusterCount}
            onCommit={(v) => onCommitEdit((p) => ({ ...p, targetClusterCount: v }))}
          />
        </TacticalField>

        <TacticalField
          fieldId="cargoDropPct"
          helpKey="cargoDropPct"
          label="Cargo Drop Ratio"
          dirty={rsDirty('cargoDropPct')}
          delta={fmtRsDelta(savedRuleset?.cargoDropPct, rulesetDraft.cargoDropPct)}
          onUndo={
            savedRuleset
              ? () => onCommitEdit((p) => ({ ...p, cargoDropPct: savedRuleset.cargoDropPct }))
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={1}
            step={0.05}
            fallback={0}
            unit="0–1"
            scrubbable
            dirty={rsDirty('cargoDropPct')}
            value={rulesetDraft.cargoDropPct}
            onCommit={(v) => onCommitEdit((p) => ({ ...p, cargoDropPct: v }))}
          />
        </TacticalField>

        <TacticalField
          fieldId="cargoDropTtlSec"
          helpKey="cargoDropTtlSec"
          label="Cargo Drop Lifetime"
          dirty={rsDirty('cargoDropTtlSec')}
          delta={fmtRsDelta(savedRuleset?.cargoDropTtlSec, rulesetDraft.cargoDropTtlSec)}
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({ ...p, cargoDropTtlSec: savedRuleset.cargoDropTtlSec }))
              : undefined
          }
        >
          <TacticalNumberInput
            min={5}
            step={5}
            fallback={5}
            unit="s"
            scrubbable
            dirty={rsDirty('cargoDropTtlSec')}
            value={rulesetDraft.cargoDropTtlSec}
            onCommit={(v) => onCommitEdit((p) => ({ ...p, cargoDropTtlSec: v }))}
          />
        </TacticalField>

        <TacticalField
          fieldId="fullCargoOffloadBonusPct"
          helpKey="fullCargoOffloadBonusPct"
          label="Full Load Bonus"
          dirty={rsDirty('fullCargoOffloadBonusPct')}
          delta={fmtRsDelta(
            savedRuleset?.fullCargoOffloadBonusPct,
            rulesetDraft.fullCargoOffloadBonusPct
          )}
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    fullCargoOffloadBonusPct: savedRuleset.fullCargoOffloadBonusPct,
                  }))
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={2}
            step={0.05}
            fallback={0}
            unit="×"
            scrubbable
            dirty={rsDirty('fullCargoOffloadBonusPct')}
            value={rulesetDraft.fullCargoOffloadBonusPct}
            onCommit={(v) => onCommitEdit((p) => ({ ...p, fullCargoOffloadBonusPct: v }))}
          />
        </TacticalField>

        <TacticalField
          fieldId="baseOffloadRadius"
          helpKey="baseOffloadRadius"
          label="Base Offload Radius"
          dirty={rsDirty('baseOffloadRadius')}
          delta={fmtRsDelta(savedRuleset?.baseOffloadRadius, rulesetDraft.baseOffloadRadius)}
          onUndo={
            savedRuleset
              ? () =>
                  onCommitEdit((p) => ({
                    ...p,
                    baseOffloadRadius: savedRuleset.baseOffloadRadius,
                  }))
              : undefined
          }
        >
          <TacticalNumberInput
            min={40}
            step={5}
            fallback={40}
            unit="px"
            scrubbable
            dirty={rsDirty('baseOffloadRadius')}
            value={rulesetDraft.baseOffloadRadius}
            onCommit={(v) => onCommitEdit((p) => ({ ...p, baseOffloadRadius: v }))}
          />
        </TacticalField>
      </div>
    </section>
  );
};
