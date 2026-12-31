// src/components/admin/spaAdmin/rulesets/RulesetTuningSection.tsx
// Section 3: Simulation, Support, Cryo & AI Scaling Tuning (Sub-decks 3A–3F).
import React from 'react';
import {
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
import { fmtRsDelta } from '../spaAdminUtils';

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
  const tnDirty = <K extends keyof SPATuningConfig>(key: K): boolean =>
    Boolean(
      savedRuleset &&
        (rulesetDraft.tuning[key] ?? 0) !== (savedRuleset.tuning[key] ?? 0)
    );

  return (
    <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
        <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)]">
          3. Simulation, Support, Cryo &amp; AI Scaling Tuning
        </h3>
        <InlineConfirmArm
          iconOnly={false}
          label="Reset Tuning"
          confirmPrompt="RESET ALL 17?"
          ariaLabel="Reset all 17 tuning parameters to defaults"
          onConfirm={() => onPatchTuning(defaultSPATuningConfig())}
        />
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
      </div>
    </section>
  );
};
