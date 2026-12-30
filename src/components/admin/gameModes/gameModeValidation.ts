// src/components/admin/gameModes/gameModeValidation.ts
// Pure diff, dirty-count, and conflict-advisory helpers for SPAGameModesEditor.
import type { SPAGameMode } from '../../../services/spaService';

export function fmtNumDelta(savedVal: number | undefined, curVal: number | undefined): string {
  const a = savedVal ?? 0;
  const b = curVal ?? 0;
  const diff = Number((b - a).toFixed(2));
  return `${a}→${b} (${diff > 0 ? `+${diff}` : diff})`;
}

export function computeModeDirtyCount(
  draft: SPAGameMode | null,
  savedSelected: SPAGameMode | null,
  isCreatingNew: boolean
): number {
  if (!draft) return 0;
  if (isCreatingNew) return 1;
  if (!savedSelected) return 0;
  let count = 0;
  if (draft.displayName !== savedSelected.displayName) count++;
  if (draft.description !== savedSelected.description) count++;
  if (draft.accentColor !== savedSelected.accentColor) count++;
  if (draft.displayOrder !== savedSelected.displayOrder) count++;
  if (draft.isEnabled !== savedSelected.isEnabled) count++;
  if (draft.requiresBaseAnchors !== savedSelected.requiresBaseAnchors) count++;
  if (draft.minSeats !== savedSelected.minSeats) count++;
  if (draft.maxSeats !== savedSelected.maxSeats) count++;
  if (draft.showcaseScene !== savedSelected.showcaseScene) count++;
  if (JSON.stringify(draft.compatibleMapIds) !== JSON.stringify(savedSelected.compatibleMapIds)) {
    count++;
  }
  if (JSON.stringify(draft.showcaseUnits) !== JSON.stringify(savedSelected.showcaseUnits)) {
    count++;
  }
  for (const k of Object.keys(draft.rules) as Array<keyof SPAGameMode['rules']>) {
    if (JSON.stringify(draft.rules[k]) !== JSON.stringify(savedSelected.rules[k])) count++;
  }
  for (const k of Object.keys(draft.winConditions) as Array<keyof SPAGameMode['winConditions']>) {
    if (draft.winConditions[k] !== savedSelected.winConditions[k]) count++;
  }
  return count;
}

export function computeModeValidationWarnings(draft: SPAGameMode | null): string[] {
  if (!draft) return [];
  const list: string[] = [];
  const matchFormat = draft.rules.matchFormat || 'standard';
  if (!draft.rules.spawnBase && !draft.rules.spawnFlagship && matchFormat === 'standard') {
    list.push('Both Spawn Base and Spawn Flagship are OFF — backend will force Spawn Flagship ON.');
  }
  if (!draft.rules.spawnBase && draft.winConditions.enableBaseDestructionVictory) {
    list.push(
      'Base Destruction Victory is ON while Spawn Base is OFF (will mirror Flagship elimination).'
    );
  }
  if (
    draft.rules.enableHarvesters === false &&
    (draft.rules.passiveCapitalPerSec ?? 0) <= 0 &&
    !draft.rules.freeDeployEnabled &&
    !draft.rules.disableMidMatchDeploy
  ) {
    list.push(
      'Harvesters are disabled with $0/s passive income — commanders cannot replenish funds after spending starting capital.'
    );
  }
  if (
    (draft.rules.flagshipRespawnSec ?? 0) > 0 &&
    draft.winConditions.enableFlagshipEliminationVictory
  ) {
    list.push(
      'Flagship Respawn Timer is set, but Flagship Kill Eliminates is ON — disable Flagship Elimination so destroyed Flagships can respawn.'
    );
  }
  const hasAutoFleetElimination =
    matchFormat !== 'standard' ||
    Boolean(draft.rules.disableMidMatchDeploy) ||
    (draft.rules.maxTotalUnitsDeployedPerSeat ?? 0) > 0 ||
    (draft.rules.maxTotalSquadsDeployedPerSeat ?? 0) > 0;
  const isEndlessRespawn =
    (draft.rules.freeUnitRespawnSec ?? 0) > 0 && (draft.rules.freeRespawnMaxLives ?? 0) === 0;
  if (
    !draft.winConditions.enableBaseDestructionVictory &&
    !draft.winConditions.enableFlagshipEliminationVictory &&
    !draft.winConditions.enableCapitalVictory &&
    !draft.winConditions.enableBankruptcyElimination &&
    (draft.winConditions.killScoreVictoryTarget ?? 0) <= 0 &&
    (draft.rules.matchTimeLimitSec ?? 0) <= 0 &&
    (!hasAutoFleetElimination || isEndlessRespawn)
  ) {
    list.push('No victory condition or time limit is enabled — matches will never end automatically.');
  }
  if (
    (draft.rules.allowedUnitClasses?.length ?? 0) > 0 &&
    (draft.rules.bannedUnitClasses?.length ?? 0) > 0
  ) {
    list.push('Both Allowed and Banned unit lists are set — Banned classes override Allowed.');
  }
  return list;
}
