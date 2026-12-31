// src/components/admin/gameModes/editor/ModeTeamsAndWinSection.tsx
// Sections 3 (Teams & Co-op Rules) & 4 (Win Conditions, Kill Target & Timer).
import React from 'react';
import {
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSwitchRow,
} from '../../ui';
import { TEAM_FORMAT_OPTIONS, TIEBREAKER_OPTIONS } from '../gameModeTemplates';
import { fmtNumDelta } from '../gameModeValidation';
import type { ModeEditorSectionProps } from './editorSectionTypes';

export const ModeTeamsAndWinSection: React.FC<ModeEditorSectionProps> = ({
  draft,
  savedSelected,
  patchRules,
  patchWin,
  isRuleDirty,
  isWinDirty,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
        <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)] border-b-2 border-[var(--spa-border-dim)] pb-1.5">
          3. Teams &amp; Co-op Rules (1v1 · 1v2 · 2v2 · 1v3 · FFA)
        </h4>

        <TacticalField
          fieldId="mode.teamFormat"
          helpKey="mode.teamFormat"
          label="Allowed Team Format"
          dirty={isRuleDirty('teamFormat')}
          delta="MOD"
          onUndo={
            savedSelected
              ? () => patchRules({ teamFormat: savedSelected.rules.teamFormat })
              : undefined
          }
        >
          <TacticalSegmentedControl
            value={draft.rules.teamFormat || 'any'}
            onValueChange={(next) =>
              patchRules({
                teamFormat: next,
                allowTeams: next !== 'ffa_only',
              })
            }
            options={TEAM_FORMAT_OPTIONS}
            accent="cyan"
            size="sm"
            fullWidth
            ariaLabel="Allowed Team Format"
          />
        </TacticalField>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {(
            [
              ['allowTeams', 'Enable Teams / Co-op'],
              ['sharedTeamCapitalVictory', 'Shared Team Capital Goal'],
              ['sharedAlliedHealing', 'Allied Repair & Rally Auras'],
              ['friendlyFireEnabled', 'Friendly Fire (Hardcore)'],
            ] as const
          ).map(([key, label]) => (
            <TacticalSwitchRow
              key={key}
              fieldId={`mode.${key}`}
              helpKey={`mode.${key}`}
              label={label}
              size="sm"
              accent={key === 'friendlyFireEnabled' ? 'amber' : 'cyan'}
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
      </section>

      <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
        <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)] border-b-2 border-[var(--spa-border-dim)] pb-1.5">
          4. Win Conditions, Kill Target &amp; Timer
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {(
            [
              ['enableBaseDestructionVictory', 'Base Destruction Victory', 'enableBaseDestructionVictory'],
              ['enableFlagshipEliminationVictory', 'Flagship Kill Eliminates', 'mode.enableFlagshipEliminationVictory'],
              ['enableCapitalVictory', 'Capital Goal Victory', 'enableCapitalVictory'],
              ['enableBankruptcyElimination', 'Bankruptcy Elimination', 'enableBankruptcyElimination'],
            ] as const
          ).map(([key, label, helpKey]) => (
            <TacticalSwitchRow
              key={key}
              fieldId={helpKey}
              helpKey={helpKey}
              label={label}
              size="sm"
              accent="amber"
              checked={draft.winConditions[key]}
              dirty={isWinDirty(key)}
              baselineChecked={savedSelected?.winConditions[key]}
              onCheckedChange={(v) => patchWin({ [key]: v })}
              onUndo={
                savedSelected
                  ? () => patchWin({ [key]: savedSelected.winConditions[key] })
                  : undefined
              }
            />
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
          <TacticalField
            fieldId="mode.killScoreVictoryTarget"
            helpKey="mode.killScoreVictoryTarget"
            label="Kill Target (0 = Off)"
            dirty={isWinDirty('killScoreVictoryTarget')}
            delta={fmtNumDelta(
              savedSelected?.winConditions.killScoreVictoryTarget,
              draft.winConditions.killScoreVictoryTarget
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchWin({
                      killScoreVictoryTarget:
                        savedSelected.winConditions.killScoreVictoryTarget ?? 0,
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              max={500}
              step={5}
              integer
              unit="kills"
              scrubbable
              dirty={isWinDirty('killScoreVictoryTarget')}
              value={draft.winConditions.killScoreVictoryTarget ?? 0}
              onCommit={(v) => patchWin({ killScoreVictoryTarget: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="matchTimeLimitSec"
            helpKey="matchTimeLimitSec"
            label="Time Limit (0 = ∞)"
            dirty={isRuleDirty('matchTimeLimitSec')}
            delta={fmtNumDelta(
              savedSelected?.rules.matchTimeLimitSec,
              draft.rules.matchTimeLimitSec
            )}
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      matchTimeLimitSec: Math.max(
                        0,
                        savedSelected.rules.matchTimeLimitSec ?? 0
                      ),
                    })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              step={30}
              integer
              unit="s"
              scrubbable
              dirty={isRuleDirty('matchTimeLimitSec')}
              value={Math.max(0, draft.rules.matchTimeLimitSec ?? 0)}
              onCommit={(v) => patchRules({ matchTimeLimitSec: v })}
            />
          </TacticalField>

          <TacticalField
            fieldId="tiebreakerMode"
            helpKey="tiebreakerMode"
            label="Tiebreaker"
            className="col-span-2 sm:col-span-3"
            dirty={isRuleDirty('tiebreakerMode')}
            delta="MOD"
            onUndo={
              savedSelected
                ? () =>
                    patchRules({
                      tiebreakerMode:
                        savedSelected.rules.tiebreakerMode || 'highest_capital',
                    })
                : undefined
            }
          >
            <TacticalSegmentedControl
              value={draft.rules.tiebreakerMode || 'highest_capital'}
              onValueChange={(next) => patchRules({ tiebreakerMode: next })}
              options={TIEBREAKER_OPTIONS}
              accent="amber"
              size="sm"
              fullWidth
              ariaLabel="Tiebreaker Mode"
            />
          </TacticalField>
        </div>
      </section>
    </div>
  );
};
