// src/components/spacePiratesArena/matchHud/usePracticeHudBridge.ts
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SPAHudState } from '../../../hooks/useSpacePiratesArenaSocket';
import {
  PracticeAction,
  type PracticeCommandInput,
  PracticeDeployScope,
  type PracticeRoomConfigInput,
  type SPASeatSnapshot,
  type SPAServerStateSnapshot,
  SeatKind,
} from '../../../parsers/spacePiratesArenaCodec';
import type { MapDefinition } from '../../../services/mapService';
import type { SPAConfigSnapshot, SPAUnitConfig } from '../../../services/spaService';
import {
  type PracticeWaveBuilderState,
  createDefaultPracticeWaveState,
} from '../practice/PracticeSandboxPanel';

export interface UsePracticeHudBridgeOptions {
  open: boolean;
  playerId: number;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  latestStateRef?: React.MutableRefObject<SPAServerStateSnapshot | null>;
  config: SPAConfigSnapshot | null;
  isHost: boolean;
  isPracticeGuest: boolean;
  activePracticeConfig: PracticeRoomConfigInput | null;
  onOpenChange: (open: boolean) => void;
  onSendPracticeCommand?: (cmd: PracticeCommandInput, seatIndex?: number) => void;
  onApplyPracticeConfig?: (
    cfg: PracticeRoomConfigInput,
    selectedMap: MapDefinition | null,
    closeAfter?: boolean
  ) => void;
}

export function usePracticeHudBridge({
  open,
  playerId,
  hud,
  mySeat,
  latestStateRef,
  config,
  isHost,
  isPracticeGuest,
  activePracticeConfig,
  onOpenChange,
  onSendPracticeCommand,
  onApplyPracticeConfig,
}: UsePracticeHudBridgeOptions) {
  // Persistent Practice Sandbox wave builder state (survives opening/closing pause menu & tab switches)
  const [waveState, setWaveState] = useState<PracticeWaveBuilderState>(() =>
    createDefaultPracticeWaveState(config, hud.arenaWidth, hud.arenaHeight)
  );
  const [editingUnitClass, setEditingUnitClass] = useState<string | null>(null);
  const [inspectingPilotId, setInspectingPilotId] = useState<number | null>(null);
  const [adminAllUnits, setAdminAllUnits] = useState<Record<string, SPAUnitConfig> | null>(null);

  const resolvedMySeatIndex =
    mySeat?.seatIndex ??
    hud.seats.find((s) => s && s.kind === SeatKind.Human && s.playerId === playerId)
      ?.seatIndex ??
    0;

  const livePilotedUnitClass = useMemo<string | null>(() => {
    const liveUnits = latestStateRef?.current?.units ?? [];
    if (isPracticeGuest) {
      const guestUnit = liveUnits.find(
        (u) => u.seatIndex === resolvedMySeatIndex && !u.isBase
      );
      return guestUnit?.unitType ?? null;
    }
    const controlledId = hud.practiceTelemetry?.controlledEntityId ?? 0;
    if (controlledId > 0) {
      const byId = liveUnits.find((u) => {
        const numericId = u.id.startsWith('a') ? Number(u.id.slice(1)) : Number(u.id);
        return numericId === controlledId;
      });
      if (byId?.unitType) return byId.unitType;
    }
    const manualUnit = liveUnits.find(
      (u) => u.manualControl && u.seatIndex === resolvedMySeatIndex
    );
    if (manualUnit?.unitType) return manualUnit.unitType;
    return activePracticeConfig?.soloUnitTemplateId ?? null;
  }, [
    open,
    isPracticeGuest,
    hud.practiceTelemetry?.controlledEntityId,
    activePracticeConfig?.soloUnitTemplateId,
    resolvedMySeatIndex,
    latestStateRef,
  ]);

  const prevOpenRef = useRef<boolean>(open);
  useEffect(() => {
    if (!prevOpenRef.current && open && livePilotedUnitClass) {
      setEditingUnitClass(livePilotedUnitClass);
    }
    prevOpenRef.current = open;
  }, [open, livePilotedUnitClass]);

  // Ensure waveState has a valid default enemy unit once config hydrates
  useEffect(() => {
    if (!config || waveState.enemyUnitClass) return;
    const fallback = createDefaultPracticeWaveState(config, hud.arenaWidth, hud.arenaHeight);
    if (fallback.enemyUnitClass) {
      setWaveState((prev) => ({
        ...prev,
        enemyUnitClass: prev.enemyUnitClass || fallback.enemyUnitClass,
      }));
    }
  }, [config, hud.arenaWidth, hud.arenaHeight, waveState.enemyUnitClass]);

  const handleWaveStateChange = useCallback((patch: Partial<PracticeWaveBuilderState>) => {
    setWaveState((prev) => ({ ...prev, ...patch }));
  }, []);

  const handlePilotSoloUnit = useCallback(
    (unitClass: string, resumeAfter = false) => {
      if (isPracticeGuest) {
        onSendPracticeCommand?.(
          {
            action: PracticeAction.SWAP_LOADOUT,
            roomConfig: {
              deployScope: PracticeDeployScope.SOLO,
              soloUnitTemplateId: unitClass,
            },
          },
          2
        );
        if (resumeAfter) {
          onOpenChange(false);
        }
        return;
      }
      if (!onApplyPracticeConfig) return;
      const nextCfg: PracticeRoomConfigInput = {
        mapId: activePracticeConfig?.mapId ?? (hud.mapId > 0 ? String(hud.mapId) : ''),
        deployScope: PracticeDeployScope.SOLO,
        soloUnitTemplateId: unitClass,
        soloPilotId: activePracticeConfig?.soloPilotId ?? '',
        initialControlSlotIdx: 0,
        enforceChainOfCommand: false,
      };
      onApplyPracticeConfig(nextCfg, null, resumeAfter);
    },
    [
      isPracticeGuest,
      onSendPracticeCommand,
      onOpenChange,
      onApplyPracticeConfig,
      activePracticeConfig,
      hud.mapId,
    ]
  );

  const handleTestPilotSolo = useCallback(
    (unitClass: string, pilotId: number, resumeAfter = true) => {
      if (isPracticeGuest) {
        onSendPracticeCommand?.(
          {
            action: PracticeAction.SWAP_LOADOUT,
            roomConfig: {
              deployScope: PracticeDeployScope.SOLO,
              soloUnitTemplateId: unitClass,
              soloPilotId: pilotId > 0 ? String(pilotId) : '',
            },
          },
          2
        );
        if (resumeAfter) {
          onOpenChange(false);
        }
        return;
      }
      if (!onApplyPracticeConfig) return;
      const nextCfg: PracticeRoomConfigInput = {
        mapId: activePracticeConfig?.mapId ?? (hud.mapId > 0 ? String(hud.mapId) : ''),
        deployScope: PracticeDeployScope.SOLO,
        soloUnitTemplateId: unitClass,
        soloPilotId: pilotId > 0 ? String(pilotId) : '',
        initialControlSlotIdx: 0,
        enforceChainOfCommand: false,
      };
      onApplyPracticeConfig(nextCfg, null, resumeAfter);
    },
    [
      isPracticeGuest,
      onSendPracticeCommand,
      onOpenChange,
      onApplyPracticeConfig,
      activePracticeConfig,
      hud.mapId,
    ]
  );

  const handleSetGuestUnit = useCallback(
    (unitClass: string) => {
      if (!isHost || !onSendPracticeCommand) return;
      onSendPracticeCommand(
        {
          action: PracticeAction.SWAP_LOADOUT,
          roomConfig: {
            deployScope: PracticeDeployScope.SOLO,
            soloUnitTemplateId: unitClass,
          },
        },
        2
      );
    },
    [isHost, onSendPracticeCommand]
  );

  const handleDeployFullFleet = useCallback(
    (slotIndex: number, resumeAfter = true) => {
      if (!onApplyPracticeConfig) return;
      const nextCfg: PracticeRoomConfigInput = {
        mapId: activePracticeConfig?.mapId ?? (hud.mapId > 0 ? String(hud.mapId) : ''),
        deployScope: PracticeDeployScope.FULL_FLEET,
        fleetPresetId: String(slotIndex),
        initialControlSlotIdx: -1,
        enforceChainOfCommand: activePracticeConfig?.enforceChainOfCommand ?? true,
      };
      onApplyPracticeConfig(nextCfg, null, resumeAfter);
    },
    [onApplyPracticeConfig, activePracticeConfig, hud.mapId]
  );

  const handleDeployPracticeSquad = useCallback(
    (units: string[], pilotIds: number[], resumeAfter = true) => {
      if (!onApplyPracticeConfig || units.length === 0) return;
      const nextCfg: PracticeRoomConfigInput = {
        mapId: activePracticeConfig?.mapId ?? (hud.mapId > 0 ? String(hud.mapId) : ''),
        deployScope: PracticeDeployScope.SQUAD,
        squadSlots: units.slice(0, 5).map((u, idx) => ({
          unitTemplateId: u,
          pilotId: pilotIds[idx] && pilotIds[idx] > 0 ? String(pilotIds[idx]) : '',
          slotIndex: idx,
        })),
        initialControlSlotIdx: 0,
        enforceChainOfCommand: activePracticeConfig?.enforceChainOfCommand ?? false,
      };
      onApplyPracticeConfig(nextCfg, null, resumeAfter);
    },
    [onApplyPracticeConfig, activePracticeConfig, hud.mapId]
  );

  const handleSpawnEnemyUnit = useCallback(
    (unitClass: string, count: number) => {
      if (!onSendPracticeCommand) return;
      setWaveState((prev) => ({ ...prev, enemyUnitClass: unitClass, waveCount: count }));
      onSendPracticeCommand({
        action: PracticeAction.SPAWN_WAVE,
        wave: {
          unitTemplateId: unitClass,
          count,
          spawnPattern: waveState.spawnPattern,
          aiState: waveState.aiState,
          spawnX: waveState.spawnX,
          spawnY: waveState.spawnY,
        },
      });
    },
    [onSendPracticeCommand, waveState]
  );

  return {
    waveState,
    editingUnitClass,
    setEditingUnitClass,
    inspectingPilotId,
    setInspectingPilotId,
    adminAllUnits,
    setAdminAllUnits,
    livePilotedUnitClass,
    handleWaveStateChange,
    handlePilotSoloUnit,
    handleTestPilotSolo,
    handleSetGuestUnit,
    handleDeployFullFleet,
    handleDeployPracticeSquad,
    handleSpawnEnemyUnit,
  };
}
