import React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  AIDeployProfile,
  AIDeployTempo,
  AIOpeningDoctrine,
  AISquadRotation,
} from '../../../../services/spaService';
import { ALL_SQUAD_IDS, SQUAD_COLORS } from '../../../../utils/groupingColors';
import { ConfigHelpTrigger } from '../../../common/VariableInfoModal';
import { InlineConfirmArm, TacticalField, TacticalNumberInput, TacticalSelect } from '../../ui';
import {
  OPENING_OPTIONS,
  ROTATION_OPTIONS,
  TEMPO_OPTIONS,
  type CommanderDraft,
  type SelectOption,
  fmtDelta,
} from './loreAIUtils';

export interface CommanderDeployProfileSectionProps {
  draft: CommanderDraft;
  savedBaseline: CommanderDraft | null;
  roleSquadOptions: SelectOption[];
  openingSeqHighlight: string;
  onPatchProfile: (patch: Partial<AIDeployProfile>) => void;
  onAppendOpeningSquad: (sqId: number) => void;
  onRemoveOpeningStep: (idx: number) => void;
}

export const CommanderDeployProfileSection: React.FC<CommanderDeployProfileSectionProps> = ({
  draft,
  savedBaseline,
  roleSquadOptions,
  openingSeqHighlight,
  onPatchProfile,
  onAppendOpeningSquad,
  onRemoveOpeningStep,
}) => {
  const pDirty = <K extends keyof AIDeployProfile>(key: K): boolean =>
    Boolean(
      savedBaseline &&
        JSON.stringify(draft.deployProfile[key]) !== JSON.stringify(savedBaseline.deployProfile[key])
    );

  return (
    <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
        <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
          AI Strategic Deploy Profile (Squad-Only Macro Brain)
        </span>
        <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
          All actions deploy configured squads from Battalions I &amp; II (1–8)
        </span>
      </div>

      {/* Aligned Grid for Macro Parameters */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <TacticalField
          fieldId="lore.deployTempo"
          helpKey="lore.deployTempo"
          label="Deploy Tempo"
          dirty={pDirty('deployTempo')}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () => onPatchProfile({ deployTempo: savedBaseline.deployProfile.deployTempo })
              : undefined
          }
        >
          <TacticalSelect
            size="sm"
            accent="cyan"
            dirty={pDirty('deployTempo')}
            value={draft.deployProfile.deployTempo}
            options={TEMPO_OPTIONS}
            onValueChange={(val) => onPatchProfile({ deployTempo: val as AIDeployTempo })}
            ariaLabel="AI Deploy Tempo"
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.openingDoctrine"
          helpKey="lore.openingDoctrine"
          label="Opening Style"
          dirty={pDirty('openingDoctrine')}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    openingDoctrine: savedBaseline.deployProfile.openingDoctrine,
                  })
              : undefined
          }
        >
          <TacticalSelect
            size="sm"
            accent="amber"
            dirty={pDirty('openingDoctrine')}
            value={draft.deployProfile.openingDoctrine}
            options={OPENING_OPTIONS}
            onValueChange={(val) => onPatchProfile({ openingDoctrine: val as AIOpeningDoctrine })}
            ariaLabel="AI Opening Style"
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.squadRotation"
          helpKey="lore.squadRotation"
          label="Squad Rotation"
          dirty={pDirty('squadRotation')}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    squadRotation: savedBaseline.deployProfile.squadRotation,
                  })
              : undefined
          }
        >
          <TacticalSelect
            size="sm"
            accent="cyan"
            dirty={pDirty('squadRotation')}
            value={draft.deployProfile.squadRotation}
            options={ROTATION_OPTIONS}
            onValueChange={(val) => onPatchProfile({ squadRotation: val as AISquadRotation })}
            ariaLabel="AI Squad Rotation"
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.decisionIntervalSec"
          helpKey="lore.decisionIntervalSec"
          label="Decision Cadence"
          dirty={pDirty('decisionIntervalSec')}
          delta={fmtDelta(
            savedBaseline?.deployProfile.decisionIntervalSec,
            draft.deployProfile.decisionIntervalSec
          )}
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    decisionIntervalSec: savedBaseline.deployProfile.decisionIntervalSec,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0.25}
            max={15}
            step={0.25}
            unit="s"
            scrubbable
            dirty={pDirty('decisionIntervalSec')}
            value={draft.deployProfile.decisionIntervalSec}
            onCommit={(v) => onPatchProfile({ decisionIntervalSec: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.openingWindowSec"
          helpKey="lore.openingWindowSec"
          label="Opening Window"
          dirty={pDirty('openingWindowSec')}
          delta={fmtDelta(
            savedBaseline?.deployProfile.openingWindowSec,
            draft.deployProfile.openingWindowSec
          )}
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    openingWindowSec: savedBaseline.deployProfile.openingWindowSec,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={180}
            step={5}
            integer
            unit="s"
            scrubbable
            dirty={pDirty('openingWindowSec')}
            value={draft.deployProfile.openingWindowSec}
            onCommit={(v) => onPatchProfile({ openingWindowSec: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.minHarvesters"
          helpKey="lore.minHarvesters"
          label="Min Harvesters"
          dirty={pDirty('minHarvesters')}
          delta={fmtDelta(
            savedBaseline?.deployProfile.minHarvesters,
            draft.deployProfile.minHarvesters
          )}
          onUndo={
            savedBaseline
              ? () => onPatchProfile({ minHarvesters: savedBaseline.deployProfile.minHarvesters })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={8}
            step={1}
            integer
            unit="min"
            scrubbable
            dirty={pDirty('minHarvesters')}
            value={draft.deployProfile.minHarvesters}
            onCommit={(v) =>
              onPatchProfile({
                minHarvesters: v,
                maxHarvesters: Math.max(draft.deployProfile.maxHarvesters, v),
              })
            }
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.maxHarvesters"
          helpKey="lore.maxHarvesters"
          label="Max Harvesters"
          dirty={pDirty('maxHarvesters')}
          delta={fmtDelta(
            savedBaseline?.deployProfile.maxHarvesters,
            draft.deployProfile.maxHarvesters
          )}
          onUndo={
            savedBaseline
              ? () => onPatchProfile({ maxHarvesters: savedBaseline.deployProfile.maxHarvesters })
              : undefined
          }
        >
          <TacticalNumberInput
            min={draft.deployProfile.minHarvesters}
            max={12}
            step={1}
            integer
            unit="max"
            scrubbable
            dirty={pDirty('maxHarvesters')}
            value={draft.deployProfile.maxHarvesters}
            onCommit={(v) => onPatchProfile({ maxHarvesters: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.emergencyReserveDollars"
          helpKey="lore.emergencyReserveDollars"
          label="Emergency Reserve"
          dirty={pDirty('emergencyReserveDollars')}
          delta={fmtDelta(
            savedBaseline?.deployProfile.emergencyReserveDollars,
            draft.deployProfile.emergencyReserveDollars
          )}
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    emergencyReserveDollars: savedBaseline.deployProfile.emergencyReserveDollars,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            step={25}
            integer
            unit="$"
            scrubbable
            dirty={pDirty('emergencyReserveDollars')}
            value={draft.deployProfile.emergencyReserveDollars}
            onCommit={(v) => onPatchProfile({ emergencyReserveDollars: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.waveTargetDollars"
          helpKey="lore.waveTargetDollars"
          label="Wave War Chest"
          dirty={pDirty('waveTargetDollars')}
          delta={fmtDelta(
            savedBaseline?.deployProfile.waveTargetDollars,
            draft.deployProfile.waveTargetDollars
          )}
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    waveTargetDollars: savedBaseline.deployProfile.waveTargetDollars,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            step={50}
            integer
            unit="$"
            scrubbable
            dirty={pDirty('waveTargetDollars')}
            value={draft.deployProfile.waveTargetDollars}
            onCommit={(v) => onPatchProfile({ waveTargetDollars: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.fleetCapTargetPct"
          helpKey="lore.fleetCapTargetPct"
          label="Fleet Cap Target"
          dirty={pDirty('fleetCapTargetPct')}
          delta={fmtDelta(
            savedBaseline?.deployProfile.fleetCapTargetPct,
            draft.deployProfile.fleetCapTargetPct
          )}
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    fleetCapTargetPct: savedBaseline.deployProfile.fleetCapTargetPct,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={25}
            max={100}
            step={5}
            integer
            unit="%"
            scrubbable
            dirty={pDirty('fleetCapTargetPct')}
            value={draft.deployProfile.fleetCapTargetPct}
            onCommit={(v) => onPatchProfile({ fleetCapTargetPct: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.capitalClinchHoldPct"
          helpKey="lore.capitalClinchHoldPct"
          label="Capital Clinch Hold"
          dirty={pDirty('capitalClinchHoldPct')}
          delta={fmtDelta(
            savedBaseline?.deployProfile.capitalClinchHoldPct,
            draft.deployProfile.capitalClinchHoldPct
          )}
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    capitalClinchHoldPct: savedBaseline.deployProfile.capitalClinchHoldPct,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={100}
            step={5}
            integer
            unit="%"
            scrubbable
            dirty={pDirty('capitalClinchHoldPct')}
            value={draft.deployProfile.capitalClinchHoldPct}
            onCommit={(v) => onPatchProfile({ capitalClinchHoldPct: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.baseDefenseTriggerPct"
          helpKey="lore.baseDefenseTriggerPct"
          label="Base Defense Trigger"
          dirty={pDirty('baseDefenseTriggerPct')}
          delta={fmtDelta(
            savedBaseline?.deployProfile.baseDefenseTriggerPct,
            draft.deployProfile.baseDefenseTriggerPct
          )}
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    baseDefenseTriggerPct: savedBaseline.deployProfile.baseDefenseTriggerPct,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={100}
            step={5}
            integer
            unit="%"
            scrubbable
            dirty={pDirty('baseDefenseTriggerPct')}
            value={draft.deployProfile.baseDefenseTriggerPct}
            onCommit={(v) => onPatchProfile({ baseDefenseTriggerPct: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.leaderSuppressionPct"
          helpKey="lore.leaderSuppressionPct"
          label="Leader Suppression"
          dirty={pDirty('leaderSuppressionPct')}
          delta={fmtDelta(
            savedBaseline?.deployProfile.leaderSuppressionPct,
            draft.deployProfile.leaderSuppressionPct
          )}
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    leaderSuppressionPct: savedBaseline.deployProfile.leaderSuppressionPct,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0}
            max={100}
            step={5}
            integer
            unit="%"
            scrubbable
            dirty={pDirty('leaderSuppressionPct')}
            value={draft.deployProfile.leaderSuppressionPct}
            onCommit={(v) => onPatchProfile({ leaderSuppressionPct: v })}
          />
        </TacticalField>
      </div>

      {/* Role-to-Squad Bindings */}
      <div className="pt-3 border-t-2 border-[var(--spa-border-dim)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <TacticalField
          fieldId="lore.economySquadId"
          helpKey="lore.economySquadId"
          label="Economy / Harvester Squad"
          dirty={pDirty('economySquadId')}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    economySquadId: savedBaseline.deployProfile.economySquadId,
                  })
              : undefined
          }
        >
          <TacticalSelect
            size="sm"
            accent="emerald"
            dirty={pDirty('economySquadId')}
            value={String(draft.deployProfile.economySquadId || 0)}
            options={roleSquadOptions}
            onValueChange={(val) => onPatchProfile({ economySquadId: Number(val) || 0 })}
            ariaLabel="Economy Squad Binding"
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.defenseSquadId"
          helpKey="lore.defenseSquadId"
          label="Emergency Defense Squad"
          dirty={pDirty('defenseSquadId')}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () =>
                  onPatchProfile({
                    defenseSquadId: savedBaseline.deployProfile.defenseSquadId,
                  })
              : undefined
          }
        >
          <TacticalSelect
            size="sm"
            accent="cyan"
            dirty={pDirty('defenseSquadId')}
            value={String(draft.deployProfile.defenseSquadId || 0)}
            options={roleSquadOptions}
            onValueChange={(val) => onPatchProfile({ defenseSquadId: Number(val) || 0 })}
            ariaLabel="Defense Squad Binding"
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.raidSquadId"
          helpKey="lore.raidSquadId"
          label="Leader-Raid Squad"
          dirty={pDirty('raidSquadId')}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () => onPatchProfile({ raidSquadId: savedBaseline.deployProfile.raidSquadId })
              : undefined
          }
        >
          <TacticalSelect
            size="sm"
            accent="magenta"
            dirty={pDirty('raidSquadId')}
            value={String(draft.deployProfile.raidSquadId || 0)}
            options={roleSquadOptions}
            onValueChange={(val) => onPatchProfile({ raidSquadId: Number(val) || 0 })}
            ariaLabel="Raid Squad Binding"
          />
        </TacticalField>

        <TacticalField
          fieldId="lore.siegeSquadId"
          helpKey="lore.siegeSquadId"
          label="Heavy Push / Siege Squad"
          dirty={pDirty('siegeSquadId')}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () => onPatchProfile({ siegeSquadId: savedBaseline.deployProfile.siegeSquadId })
              : undefined
          }
        >
          <TacticalSelect
            size="sm"
            accent="amber"
            dirty={pDirty('siegeSquadId')}
            value={String(draft.deployProfile.siegeSquadId || 0)}
            options={roleSquadOptions}
            onValueChange={(val) => onPatchProfile({ siegeSquadId: Number(val) || 0 })}
            ariaLabel="Siege Squad Binding"
          />
        </TacticalField>
      </div>

      {/* Scripted Opening Build Sequence */}
      <div
        data-config-field="lore.openingSequence"
        className={cn(
          'pt-3 border-t-2 border-[var(--spa-border-dim)] flex flex-col gap-2 font-mono text-[10px]',
          pDirty('openingSequence') && 'spa-field-dirty p-2',
          openingSeqHighlight
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="uppercase font-bold text-[var(--spa-amber-hot)]">
              Opening Build Sequence (Optional · Max 6 Steps)
            </span>
            <ConfigHelpTrigger fieldKey="lore.openingSequence" />
            <span className="text-[var(--spa-text-secondary)]">
              Exact squad order deployed at match start before reactive mid-game logic.
            </span>
          </div>
          {draft.deployProfile.openingSequence.length > 0 && (
            <InlineConfirmArm
              iconOnly={false}
              label="Clear Queue"
              confirmPrompt="CLEAR?"
              ariaLabel="Clear opening build sequence"
              onConfirm={() => onPatchProfile({ openingSequence: [] })}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[var(--spa-text-muted)] uppercase">ADD:</span>
          {ALL_SQUAD_IDS.map((sqId) => {
            const col = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
            const hasUnits = (draft.squadsById[sqId]?.units.length ?? 0) > 0;
            return (
              <button
                key={sqId}
                type="button"
                disabled={!hasUnits || draft.deployProfile.openingSequence.length >= 6}
                onClick={() => onAppendOpeningSquad(sqId)}
                title={
                  hasUnits
                    ? `Append Squad ${sqId} (${draft.squadsById[sqId]?.name}) to opening build`
                    : `Squad ${sqId} is empty`
                }
                className={cn(
                  'px-2 py-0.5 rounded-none font-bold text-[#06070a] spa-snap cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed',
                  col.hasBlackBorder && 'border-2 border-black ring-1 ring-white/40'
                )}
                style={{ backgroundColor: col.hex }}
              >
                +S{sqId}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-h-[30px] px-2 py-1 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)]">
          {draft.deployProfile.openingSequence.length === 0 ? (
            <span className="text-[var(--spa-text-muted)] italic">
              No scripted opening — commander starts immediately with reactive mid-game logic.
            </span>
          ) : (
            draft.deployProfile.openingSequence.map((sqId, idx) => {
              const col = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
              return (
                <React.Fragment key={`${sqId}-${idx}`}>
                  {idx > 0 && <span className="text-[var(--spa-text-muted)]">→</span>}
                  <button
                    type="button"
                    onClick={() => onRemoveOpeningStep(idx)}
                    title="Click to remove this opening step"
                    className={cn(
                      'inline-flex items-center gap-1 px-2 py-0.5 rounded-none text-[#06070a] font-extrabold cursor-pointer hover:brightness-110',
                      col.hasBlackBorder && 'border-2 border-black ring-1 ring-white/40'
                    )}
                    style={{ backgroundColor: col.hex }}
                  >
                    <span>
                      #{idx + 1}: S{sqId}
                    </span>
                    <X className="size-2.5 opacity-75" />
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
};
