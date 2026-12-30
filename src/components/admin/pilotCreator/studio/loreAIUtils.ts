import type { PilotAdminCatalogResponse } from '../../../../services/pilotAdminService';
import type { PlayerFleetPilotSlot } from '../../../../services/pilotFleetService';
import {
  type AIDeployProfile,
  type AIFlagshipNavConfig,
  type AIFlagshipNavStance,
  type LoreAISnapshot,
  type SPAAICommander,
  type SPASquadComp,
  type SPAUnitConfig,
  defaultAIDeployProfile,
  defaultAIFlagshipNavConfig,
  normalizeAIDeployProfile,
  normalizeAIFlagshipNavConfig,
} from '../../../../services/spaService';
import type { SpriteFraming } from '../../../../services/campaignService';
import { ALL_SQUAD_IDS } from '../../../../utils/groupingColors';
import { checkCandidatePilotForSlot } from '../../../../utils/pilotFleetValidation';
import { defaultSpriteFraming, mergeSpriteFraming } from '@/utils/factionStyles';
import { buildSquadsMap } from '../../../common/FleetDockCard';

export type CommanderDossierTab = 'identity' | 'expressions' | 'barks' | 'ai-brain' | 'fleet-dock';

export interface CommanderDraft {
  commanderId: number;
  name: string;
  callsign: string;
  bio: string;
  portraitPath: string;
  portraitFraming: SpriteFraming;
  navyId: number;
  rankId: number;
  isEnabled: boolean;
  deployProfile: AIDeployProfile;
  flagshipNavConfig: AIFlagshipNavConfig;
  squadsById: Record<number, SPASquadComp>;
}

export interface SelectOption {
  value: string;
  label: string;
  colorDot?: string;
}

export const LORE_HIERARCHY_FIELDS = new Set([
  'lore.planets',
  'lore.nations',
  'lore.navies',
  'lore.ranks',
]);

export const FLEET_DOCK_FIELDS = new Set([
  'lore.squads.name',
  'lore.squads.formation',
  'lore.squads.doctrine',
  'lore.squads.units',
  'lore.squads.leaderSlot',
  'lore.squadWeights',
  'lore.squadCooldownsSec',
]);

export const IDENTITY_FIELDS = new Set([
  'lore.isEnabled',
  'lore.name',
  'lore.callsign',
  'lore.navyId',
  'lore.rankId',
  'lore.bio',
  'lore.portraitPath',
]);

export const TEMPO_OPTIONS: SelectOption[] = [
  { value: 'adaptive', label: 'Adaptive', colorDot: '#00e5ff' },
  { value: 'swarm_stream', label: 'Swarm Stream', colorDot: '#00ff88' },
  { value: 'wave_hoarder', label: 'Wave Hoarder', colorDot: '#ffaa00' },
];

export const OPENING_OPTIONS: SelectOption[] = [
  { value: 'balanced', label: 'Balanced', colorDot: '#00e5ff' },
  { value: 'eco_boom', label: 'Eco Boom', colorDot: '#00ff88' },
  { value: 'early_raider', label: 'Early Raider', colorDot: '#ff3355' },
];

export const ROTATION_OPTIONS: SelectOption[] = [
  { value: 'situational', label: 'Situational', colorDot: '#00e5ff' },
  { value: 'sequential', label: 'Sequential', colorDot: '#ffaa00' },
  { value: 'weighted_random', label: 'Weighted Random', colorDot: '#ff2e97' },
];

export const NAV_STANCE_SEGMENTS: ReadonlyArray<{
  value: AIFlagshipNavStance;
  label: string;
}> = [
  { value: 'hold', label: 'HOLD' },
  { value: 'advance', label: 'ADVANCE' },
  { value: 'support', label: 'SUPPORT' },
  { value: 'evade', label: 'EVADE' },
];

export function buildCommanderDraft(
  cmd: SPAAICommander | null,
  snap: LoreAISnapshot
): CommanderDraft {
  if (!cmd) {
    return {
      commanderId: 0,
      name: '',
      callsign: '',
      bio: '',
      portraitPath: '',
      portraitFraming: defaultSpriteFraming(false),
      navyId: snap.navies[0]?.navyId || 0,
      rankId: snap.ranks[0]?.rankId || 0,
      isEnabled: true,
      deployProfile: defaultAIDeployProfile(),
      flagshipNavConfig: defaultAIFlagshipNavConfig(),
      squadsById: buildSquadsMap(),
    };
  }
  return {
    commanderId: cmd.commanderId,
    name: cmd.name,
    callsign: cmd.callsign || '',
    bio: cmd.bio || '',
    portraitPath: cmd.portraitPath || '',
    portraitFraming: mergeSpriteFraming(defaultSpriteFraming(false), cmd.portraitFraming),
    navyId: cmd.navyId,
    rankId: cmd.rankId,
    isEnabled: cmd.isEnabled,
    deployProfile: normalizeAIDeployProfile(cmd.deployProfile),
    flagshipNavConfig: normalizeAIFlagshipNavConfig(cmd.flagshipNavConfig),
    squadsById: buildSquadsMap(cmd.squads),
  };
}

export function countCommanderChanges(
  draft: CommanderDraft,
  baseline: CommanderDraft | null
): number {
  if (!baseline) {
    return draft.name.trim() || draft.callsign.trim() || draft.bio.trim() ? 1 : 0;
  }
  let count = 0;
  if (draft.name !== baseline.name) count++;
  if (draft.callsign !== baseline.callsign) count++;
  if (draft.bio !== baseline.bio) count++;
  if (draft.portraitPath !== baseline.portraitPath) count++;
  if (JSON.stringify(draft.portraitFraming) !== JSON.stringify(baseline.portraitFraming)) count++;
  if (draft.navyId !== baseline.navyId) count++;
  if (draft.rankId !== baseline.rankId) count++;
  if (draft.isEnabled !== baseline.isEnabled) count++;
  for (const k of Object.keys(draft.deployProfile) as Array<keyof AIDeployProfile>) {
    if (JSON.stringify(draft.deployProfile[k]) !== JSON.stringify(baseline.deployProfile[k])) {
      count++;
    }
  }
  for (const k of Object.keys(draft.flagshipNavConfig) as Array<keyof AIFlagshipNavConfig>) {
    if (draft.flagshipNavConfig[k] !== baseline.flagshipNavConfig[k]) {
      count++;
    }
  }
  if (JSON.stringify(draft.squadsById) !== JSON.stringify(baseline.squadsById)) count++;
  return count;
}

export function fmtDelta(a: number | undefined, b: number | undefined): string {
  return `${a ?? 0}→${b ?? 0}`;
}

export function computeAutoFillCommanderPilots(params: {
  pilotCatalog: PilotAdminCatalogResponse;
  squadsById: Record<number, SPASquadComp>;
  commanderPilotSlots: PlayerFleetPilotSlot[];
  units: Record<string, SPAUnitConfig>;
  commanderNationKey: string;
}): { nextSquads: Record<number, SPASquadComp>; filled: number } {
  const { pilotCatalog, squadsById, commanderPilotSlots, units, commanderNationKey } = params;

  const validationCatalog = {
    ...pilotCatalog,
    ensignDefaultsByLayer: Object.fromEntries(
      pilotCatalog.doctrines.filter((d) => d.isEnsignDefault).map((d) => [d.brainLayer, d])
    ),
  };

  const nextSquads: Record<number, SPASquadComp> = {};
  for (const id of ALL_SQUAD_IDS) {
    const sq = squadsById[id];
    if (sq) {
      nextSquads[id] = {
        ...sq,
        units: [...sq.units],
        pilotIds: Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0),
      };
    }
  }

  const workingSlots: PlayerFleetPilotSlot[] = [...commanderPilotSlots];
  const ranksBySlug = new Map(pilotCatalog.ranks.map((r) => [r.rankSlug, r]));
  let filled = 0;

  const targets: Array<{
    sqId: number;
    b: number;
    q: number;
    sIdx: number;
    unitClass: string;
    isCmd: boolean;
  }> = [];
  for (const sqId of ALL_SQUAD_IDS) {
    const sq = nextSquads[sqId];
    if (!sq) continue;
    const b = sqId <= 4 ? 1 : 2;
    const q = sqId <= 4 ? sqId : sqId - 4;
    sq.units.forEach((cls, sIdx) => {
      if ((sq.pilotIds?.[sIdx] ?? 0) > 0) return;
      targets.push({ sqId, b, q, sIdx, unitClass: cls, isCmd: Boolean(units[cls]?.isCommandShip) });
    });
  }
  targets.sort((a, b) => Number(b.isCmd) - Number(a.isCmd));

  for (const t of targets) {
    const candidates = pilotCatalog.pilots
      .filter((p) => p.isEnabled)
      .map((p) => {
        const block = checkCandidatePilotForSlot(
          p,
          { battalionIndex: t.b, squadSlot: t.q, shipIndex: t.sIdx, unitClass: t.unitClass },
          workingSlots,
          validationCatalog,
          units
        );
        if (block) return null;
        let score = 0;
        if (commanderNationKey && p.factionSlug === commanderNationKey) score += 100;
        if (p.preferredUnitClass === t.unitClass) score += 40;
        score += (ranksBySlug.get(p.rankSlug)?.rankOrder ?? 0) * 5;
        return { pilot: p, score };
      })
      .filter(
        (x): x is { pilot: (typeof pilotCatalog.pilots)[number]; score: number } => x !== null
      )
      .sort((a, b) => b.score - a.score);

    if (candidates.length > 0) {
      const chosen = candidates[0].pilot;
      nextSquads[t.sqId].pilotIds![t.sIdx] = chosen.pilotId;
      workingSlots.push({
        battalionIndex: t.b,
        squadSlot: t.q,
        shipIndex: t.sIdx,
        unitClass: t.unitClass,
        pilotId: chosen.pilotId,
      });
      filled++;
    }
  }

  return { nextSquads, filled };
}
