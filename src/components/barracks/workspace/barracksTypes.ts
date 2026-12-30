// src/components/barracks/workspace/barracksTypes.ts
// Shared types, slot constants, and loadout draft builder for BarracksView.
import { buildSquadsMap } from '@/components/common/FleetDockCard';
import type { PlayerFleetPilotSlot } from '@/services/pilotFleetService';
import type { SPAPlayerLoadout, SPASquadComp } from '@/services/spaService';
import type { PlayerSession } from '@/services/walletService';
import { ALL_SQUAD_IDS } from '@/utils/groupingColors';
import { isFlagshipPilotSlot } from '@/utils/pilotFleetValidation';

export interface BarracksViewProps {
  player: PlayerSession;
  onExit: () => void;
  onLoadoutsChanged?: () => void;
  exitLabel?: string;
}

export type FleetSubTab = 'loadouts' | 'pilots';

export const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;

export interface SlotDraft {
  name: string;
  flagshipPilotId: number;
  squadsById: Record<number, SPASquadComp>;
}

export function buildDraft(
  slot: number,
  existing?: SPAPlayerLoadout,
  fallbackFleetSlots?: PlayerFleetPilotSlot[]
): SlotDraft {
  const squadsById = buildSquadsMap(existing?.squads);
  let hasEmbedded = Boolean(existing?.flagshipPilotId && existing.flagshipPilotId > 0);
  for (const id of ALL_SQUAD_IDS) {
    const found = existing?.squads.find((s) => s.id === id);
    if (Array.isArray(found?.pilotIds)) {
      const normalized = Array.from(
        { length: squadsById[id].units.length },
        (_, idx) => found.pilotIds?.[idx] ?? 0
      );
      squadsById[id] = { ...squadsById[id], pilotIds: normalized };
      hasEmbedded = true;
    } else {
      squadsById[id] = {
        ...squadsById[id],
        pilotIds: Array.from({ length: squadsById[id].units.length }, () => 0),
      };
    }
  }
  let flagshipPilotId = existing?.flagshipPilotId ?? 0;
  if (!hasEmbedded && fallbackFleetSlots && fallbackFleetSlots.length > 0 && slot === 1) {
    for (const fs of fallbackFleetSlots) {
      if (isFlagshipPilotSlot(fs)) {
        if (fs.pilotId > 0) flagshipPilotId = fs.pilotId;
        continue;
      }
      const sqId = (fs.battalionIndex - 1) * 4 + fs.squadSlot;
      const sq = squadsById[sqId];
      if (!sq || fs.shipIndex < 0 || fs.shipIndex >= sq.units.length) continue;
      if (fs.unitClass && fs.unitClass !== sq.units[fs.shipIndex]) continue;
      const pids = [...(sq.pilotIds ?? Array.from({ length: sq.units.length }, () => 0))];
      pids[fs.shipIndex] = fs.pilotId;
      squadsById[sqId] = { ...sq, pilotIds: pids };
    }
  }
  return {
    name: existing?.name || `Fleet Loadout 0${slot}`,
    flagshipPilotId,
    squadsById,
  };
}
