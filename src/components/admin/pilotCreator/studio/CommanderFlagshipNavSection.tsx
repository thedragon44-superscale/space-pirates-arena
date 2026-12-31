import React from 'react';
import { AI_FLAGSHIP_NAV_ARCHETYPES, type AIFlagshipNavConfig } from '../../../../services/spaService';
import {
  DeckButton,
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSwitchRow,
} from '../../ui';
import { NAV_STANCE_SEGMENTS, type CommanderDraft, fmtDelta } from './loreAIUtils';

export interface CommanderFlagshipNavSectionProps {
  draft: CommanderDraft;
  savedBaseline: CommanderDraft | null;
  onPatchNav: (patch: Partial<AIFlagshipNavConfig>) => void;
}

export const CommanderFlagshipNavSection: React.FC<CommanderFlagshipNavSectionProps> = ({
  draft,
  savedBaseline,
  onPatchNav,
}) => {
  const nDirty = <K extends keyof AIFlagshipNavConfig>(key: K): boolean =>
    Boolean(
      savedBaseline && draft.flagshipNavConfig[key] !== savedBaseline.flagshipNavConfig[key]
    );

  return (
    <section className="rounded-none border-2 border-[var(--spa-cyan)]/45 bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
        <div>
          <div className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
            Flagship Battle · Nav Telemetry Triggers (HOLD / ADVANCE / SUPPORT / EVADE)
          </div>
          <div className="font-mono text-[10px] text-[var(--spa-text-secondary)] mt-0.5">
            Priority: EVADE (survival) → SUPPORT (harvesters/escorts) → ADVANCE (offense) → HOLD
            Guard → Default Stance.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[9px] text-[var(--spa-text-muted)] uppercase">
            PRESET:
          </span>
          {Object.entries(AI_FLAGSHIP_NAV_ARCHETYPES).map(([key, item]) => (
            <DeckButton
              key={key}
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onPatchNav({ ...item.config })}
            >
              {item.label}
            </DeckButton>
          ))}
        </div>
      </div>

      {/* Row 1: Default Stance, Cadence, Min Hold, HOLD Guard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
        <TacticalField
          fieldId="nav.defaultStance"
          helpKey="nav.defaultStance"
          label="Default Stance"
          dirty={nDirty('defaultStance')}
          delta="MOD"
          onUndo={
            savedBaseline
              ? () => onPatchNav({ defaultStance: savedBaseline.flagshipNavConfig.defaultStance })
              : undefined
          }
        >
          <TacticalSegmentedControl
            value={draft.flagshipNavConfig.defaultStance}
            onValueChange={(next) => onPatchNav({ defaultStance: next })}
            options={NAV_STANCE_SEGMENTS}
            accent="cyan"
            size="sm"
            fullWidth
            ariaLabel="Flagship Default Stance"
          />
        </TacticalField>

        <TacticalField
          fieldId="nav.evalIntervalSec"
          helpKey="nav.evalIntervalSec"
          label="Navigation Eval Cadence"
          dirty={nDirty('evalIntervalSec')}
          delta={fmtDelta(
            savedBaseline?.flagshipNavConfig.evalIntervalSec,
            draft.flagshipNavConfig.evalIntervalSec
          )}
          onUndo={
            savedBaseline
              ? () =>
                  onPatchNav({
                    evalIntervalSec: savedBaseline.flagshipNavConfig.evalIntervalSec,
                  })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0.25}
            max={10}
            step={0.05}
            unit="s"
            scrubbable
            dirty={nDirty('evalIntervalSec')}
            value={draft.flagshipNavConfig.evalIntervalSec}
            onCommit={(v) => onPatchNav({ evalIntervalSec: v })}
          />
        </TacticalField>

        <TacticalField
          fieldId="nav.minHoldSec"
          helpKey="nav.minHoldSec"
          label="Min Hold Cooldown"
          dirty={nDirty('minHoldSec')}
          delta={fmtDelta(
            savedBaseline?.flagshipNavConfig.minHoldSec,
            draft.flagshipNavConfig.minHoldSec
          )}
          onUndo={
            savedBaseline
              ? () => onPatchNav({ minHoldSec: savedBaseline.flagshipNavConfig.minHoldSec })
              : undefined
          }
        >
          <TacticalNumberInput
            min={0.5}
            max={15}
            step={0.5}
            unit="s"
            scrubbable
            dirty={nDirty('minHoldSec')}
            value={draft.flagshipNavConfig.minHoldSec}
            onCommit={(v) => onPatchNav({ minHoldSec: v })}
          />
        </TacticalField>

        <TacticalSwitchRow
          fieldId="nav.holdWhenEnemyInRange"
          helpKey="nav.holdWhenEnemyInRange"
          label="Hold When Enemy In Range"
          size="sm"
          accent="cyan"
          checked={draft.flagshipNavConfig.holdWhenEnemyInRange}
          dirty={nDirty('holdWhenEnemyInRange')}
          baselineChecked={savedBaseline?.flagshipNavConfig.holdWhenEnemyInRange}
          onCheckedChange={(checked) => onPatchNav({ holdWhenEnemyInRange: checked })}
          onUndo={
            savedBaseline
              ? () =>
                  onPatchNav({
                    holdWhenEnemyInRange: savedBaseline.flagshipNavConfig.holdWhenEnemyInRange,
                  })
              : undefined
          }
        />
      </div>

      {/* Row 2: EVADE & SUPPORT */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t-2 border-[var(--spa-border-dim)]">
        <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-magenta)]/40 flex flex-col gap-2.5">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-magenta)]">
            [1 // EVADE TRIGGERS — COVER &amp; SHIELD REGEN]
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <TacticalField
              fieldId="nav.evadeShieldPct"
              helpKey="nav.evadeShieldPct"
              label="Evade Shield ≤"
              dirty={nDirty('evadeShieldPct')}
              delta={fmtDelta(
                savedBaseline?.flagshipNavConfig.evadeShieldPct,
                draft.flagshipNavConfig.evadeShieldPct
              )}
              onUndo={
                savedBaseline
                  ? () =>
                      onPatchNav({
                        evadeShieldPct: savedBaseline.flagshipNavConfig.evadeShieldPct,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={0}
                max={95}
                step={5}
                integer
                unit="%"
                scrubbable
                dirty={nDirty('evadeShieldPct')}
                value={draft.flagshipNavConfig.evadeShieldPct}
                onCommit={(v) => onPatchNav({ evadeShieldPct: v })}
              />
            </TacticalField>

            <TacticalField
              fieldId="nav.evadeHullPct"
              helpKey="nav.evadeHullPct"
              label="Evade Hull ≤"
              dirty={nDirty('evadeHullPct')}
              delta={fmtDelta(
                savedBaseline?.flagshipNavConfig.evadeHullPct,
                draft.flagshipNavConfig.evadeHullPct
              )}
              onUndo={
                savedBaseline
                  ? () =>
                      onPatchNav({
                        evadeHullPct: savedBaseline.flagshipNavConfig.evadeHullPct,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={0}
                max={95}
                step={5}
                integer
                unit="%"
                scrubbable
                dirty={nDirty('evadeHullPct')}
                value={draft.flagshipNavConfig.evadeHullPct}
                onCommit={(v) => onPatchNav({ evadeHullPct: v })}
              />
            </TacticalField>

            <TacticalField
              fieldId="nav.reengageShieldPct"
              helpKey="nav.reengageShieldPct"
              label="Re-engage Shield ≥"
              dirty={nDirty('reengageShieldPct')}
              delta={fmtDelta(
                savedBaseline?.flagshipNavConfig.reengageShieldPct,
                draft.flagshipNavConfig.reengageShieldPct
              )}
              onUndo={
                savedBaseline
                  ? () =>
                      onPatchNav({
                        reengageShieldPct: savedBaseline.flagshipNavConfig.reengageShieldPct,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={10}
                max={100}
                step={5}
                integer
                unit="%"
                scrubbable
                dirty={nDirty('reengageShieldPct')}
                value={draft.flagshipNavConfig.reengageShieldPct}
                onCommit={(v) => onPatchNav({ reengageShieldPct: v })}
              />
            </TacticalField>
          </div>
        </div>

        <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-emerald)]/40 flex flex-col gap-2.5">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
            [2 // SUPPORT TRIGGERS — HARVESTERS &amp; ESCORTS]
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch">
            <TacticalSwitchRow
              fieldId="nav.supportHarvesterUnderFire"
              helpKey="nav.supportHarvesterUnderFire"
              label="Harvester Under Fire"
              size="sm"
              accent="emerald"
              checked={draft.flagshipNavConfig.supportHarvesterUnderFire}
              dirty={nDirty('supportHarvesterUnderFire')}
              baselineChecked={savedBaseline?.flagshipNavConfig.supportHarvesterUnderFire}
              onCheckedChange={(checked) => onPatchNav({ supportHarvesterUnderFire: checked })}
              onUndo={
                savedBaseline
                  ? () =>
                      onPatchNav({
                        supportHarvesterUnderFire:
                          savedBaseline.flagshipNavConfig.supportHarvesterUnderFire,
                      })
                  : undefined
              }
            />

            <TacticalField
              fieldId="nav.supportMinFriendlyEscorts"
              helpKey="nav.supportMinFriendlyEscorts"
              label="Nearby Escorts Below"
              dirty={nDirty('supportMinFriendlyEscorts')}
              delta={fmtDelta(
                savedBaseline?.flagshipNavConfig.supportMinFriendlyEscorts,
                draft.flagshipNavConfig.supportMinFriendlyEscorts
              )}
              onUndo={
                savedBaseline
                  ? () =>
                      onPatchNav({
                        supportMinFriendlyEscorts:
                          savedBaseline.flagshipNavConfig.supportMinFriendlyEscorts,
                      })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={0}
                max={10}
                step={1}
                integer
                unit="ships"
                scrubbable
                dirty={nDirty('supportMinFriendlyEscorts')}
                value={draft.flagshipNavConfig.supportMinFriendlyEscorts}
                onCommit={(v) => onPatchNav({ supportMinFriendlyEscorts: v })}
              />
            </TacticalField>
          </div>
        </div>
      </div>

      {/* Row 3: ADVANCE */}
      <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-amber)]/40 flex flex-col gap-2.5">
        <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
          [3 // ADVANCE TRIGGERS — OFFENSIVE PUSH]
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <TacticalField
            fieldId="nav.advanceFleetPowerRatio"
            helpKey="nav.advanceFleetPowerRatio"
            label="Fleet Power Ratio ≥ (0=off)"
            dirty={nDirty('advanceFleetPowerRatio')}
            delta={fmtDelta(
              savedBaseline?.flagshipNavConfig.advanceFleetPowerRatio,
              draft.flagshipNavConfig.advanceFleetPowerRatio
            )}
            onUndo={
              savedBaseline
                ? () =>
                    onPatchNav({
                      advanceFleetPowerRatio:
                        savedBaseline.flagshipNavConfig.advanceFleetPowerRatio,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              max={3}
              step={0.05}
              unit="×"
              scrubbable
              dirty={nDirty('advanceFleetPowerRatio')}
              value={draft.flagshipNavConfig.advanceFleetPowerRatio}
              onCommit={(v) => onPatchNav({ advanceFleetPowerRatio: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="nav.advanceEnemyFlagshipHullPct"
            helpKey="nav.advanceEnemyFlagshipHullPct"
            label="Enemy Flagship Hull ≤"
            dirty={nDirty('advanceEnemyFlagshipHullPct')}
            delta={fmtDelta(
              savedBaseline?.flagshipNavConfig.advanceEnemyFlagshipHullPct,
              draft.flagshipNavConfig.advanceEnemyFlagshipHullPct
            )}
            onUndo={
              savedBaseline
                ? () =>
                    onPatchNav({
                      advanceEnemyFlagshipHullPct:
                        savedBaseline.flagshipNavConfig.advanceEnemyFlagshipHullPct,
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
              dirty={nDirty('advanceEnemyFlagshipHullPct')}
              value={draft.flagshipNavConfig.advanceEnemyFlagshipHullPct}
              onCommit={(v) => onPatchNav({ advanceEnemyFlagshipHullPct: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="nav.advanceAfterMatchSec"
            helpKey="nav.advanceAfterMatchSec"
            label="Match Elapsed ≥ (0=off)"
            dirty={nDirty('advanceAfterMatchSec')}
            delta={fmtDelta(
              savedBaseline?.flagshipNavConfig.advanceAfterMatchSec,
              draft.flagshipNavConfig.advanceAfterMatchSec
            )}
            onUndo={
              savedBaseline
                ? () =>
                    onPatchNav({
                      advanceAfterMatchSec: savedBaseline.flagshipNavConfig.advanceAfterMatchSec,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              max={600}
              step={15}
              integer
              unit="s"
              scrubbable
              dirty={nDirty('advanceAfterMatchSec')}
              value={draft.flagshipNavConfig.advanceAfterMatchSec}
              onCommit={(v) => onPatchNav({ advanceAfterMatchSec: v })}
            />
          </TacticalField>
        </div>
      </div>
    </section>
  );
};
