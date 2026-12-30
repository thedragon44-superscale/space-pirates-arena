// src/components/admin/pilotCreator/studio/FleetCommanderFleetTab.tsx
// Tab 2 of FleetCommanderStudioWindow: AI Fleet 8-squad header bar + FleetDockCard wiring.

import React from 'react';
import { Wand2 } from 'lucide-react';
import type { PlayerPilotCatalogResponse } from '../../../../services/pilotFleetService';
import type { SPASquadComp, SPAUnitConfig } from '../../../../services/spaService';
import { FleetDockCard } from '../../../common/FleetDockCard';
import { DeckButton, InlineConfirmArm } from '../../ui';
import { cloneSquadPilotIds } from './fleetCommanderStudioHelpers';

export interface FleetCommanderFleetTabProps {
  pilotName: string;
  resetKey: string | number;
  unitsByClass: Record<string, SPAUnitConfig>;
  deployableUnits: SPAUnitConfig[];
  squadsById: Record<number, SPASquadComp>;
  playerCatalogShim: PlayerPilotCatalogResponse;
  slotErrors: Map<string, string>;
  statusToast: { kind: 'ok' | 'err'; text: string } | null;
  onDismissStatus: () => void;
  onUpdateSquad: (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => void;
  onAutoFillPilots: () => void;
  onClearAllSquads: () => void;
  onOpenPilotEnlistment: (target: {
    squadId: number;
    battalionIndex: number;
    squadSlot: number;
    shipIndex: number;
    unitClass: string;
  }) => void;
}

export const FleetCommanderFleetTab: React.FC<FleetCommanderFleetTabProps> = ({
  pilotName,
  resetKey,
  unitsByClass,
  deployableUnits,
  squadsById,
  playerCatalogShim,
  slotErrors,
  statusToast,
  onDismissStatus,
  onUpdateSquad,
  onAutoFillPilots,
  onClearAllSquads,
  onOpenPilotEnlistment,
}) => {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-panel)] px-3 py-2">
        <span className="font-mono text-[11px] text-[var(--spa-text-secondary)]">
          Admin-configured 8-squad fleet deployed when this Fleet Commander occupies an AI seat
          (PvE / Duel / Campaign).
        </span>
        <div className="flex items-center gap-2">
          <DeckButton type="button" size="sm" variant="secondary" onClick={onAutoFillPilots}>
            <Wand2 className="w-3.5 h-3.5 mr-1" />
            Auto-Fill Pilots
          </DeckButton>
          <InlineConfirmArm
            label="Clear 8 Squads"
            confirmPrompt="CLEAR ALL?"
            iconOnly={false}
            onConfirm={onClearAllSquads}
          />
        </div>
      </div>

      <FleetDockCard
        title={`${pilotName || 'Fleet Commander'} — AI Battalions I & II`}
        units={unitsByClass}
        deployableUnits={deployableUnits}
        squadCostMultiplier={1.0}
        squadsById={squadsById}
        onUpdateSquad={onUpdateSquad}
        statusToast={statusToast}
        onDismissStatus={onDismissStatus}
        resetKey={resetKey}
        pilotDock={{
          catalog: playerCatalogShim,
          slotErrors,
          showFlagshipBay: false,
          onOpenPilotEnlistment,
          onClearPilot: (sqId, shipIdx) => {
            onUpdateSquad(sqId, (sq) => ({
              ...sq,
              pilotIds: cloneSquadPilotIds(sq, shipIdx, 0),
            }));
          },
        }}
      />
    </div>
  );
};
