// src/hooks/useSpacePiratesArenaSocket.ts
import { useCallback, useEffect, useRef, useState } from 'react';
import { getWsBaseUrl } from '../config';
import {
  recordWsDecodedTick,
  recordWsMessage,
  recordWsStatus,
} from '../services/diagnosticsCollector';
import { getAuthToken } from '../services/walletService';
import {
  AIDifficulty,
  FlagshipNavMode,
  MatchPhase,
  SPAClientStateCache,
  SPACommsEventSnapshot,
  SPASeatSnapshot,
  SPAServerStateSnapshot,
  SeatKind,
  SkirmishMode,
  WinReason,
  decodeSPAServerState,
  peekSPAServerStateImportance,
  encodeSPAConfigureSeat,
  encodeSPADeployBattalion,
  encodeSPADeploySquad,
  encodeSPADeployUnit,
  encodeSPAJoinSeat,
  encodeSPALeaveSeat,
  encodeSPARematch,
  encodeSPAResetMatch,
  encodeSPASelectLoadout,
  encodeSPASetFlagshipNav,
  encodeSPASetMap,
  encodeSPASetSkirmishMode,
  encodeSPAStartMatch,
} from '../parsers/spacePiratesArenaCodec';

export type SPAConnectionStatus = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

export interface SPAHudState {
  tick: number;
  roomId: string;
  matchMode: string;
  phase: MatchPhase;
  countdownTicks: number;
  elapsedTicks: number;
  winnerSeatIndex: number;
  winReason: WinReason;
  arenaWidth: number;
  arenaHeight: number;
  maxResourceMeter: number;
  maxActiveUnitsPerSeat: number;
  mapId: number;
  matchTimeRemainingSec: number;
  hostSeatIndex: number;
  roundNumber: number;
  allowInstantRematch: boolean;
  cornerBaseMargin: number;
  campaignMissionId: number;
  skirmishMode: SkirmishMode;
  seats: SPASeatSnapshot[];
}

const INITIAL_HUD: SPAHudState = {
  tick: 0,
  roomId: '',
  matchMode: 'pve',
  phase: MatchPhase.Lobby,
  countdownTicks: 0,
  elapsedTicks: 0,
  winnerSeatIndex: -1,
  winReason: WinReason.None,
  arenaWidth: 3200,
  arenaHeight: 1800,
  maxResourceMeter: 5000,
  maxActiveUnitsPerSeat: 40,
  mapId: 0,
  matchTimeRemainingSec: -1,
  hostSeatIndex: -1,
  roundNumber: 0,
  allowInstantRematch: true,
  cornerBaseMargin: 175,
  campaignMissionId: 0,
  skirmishMode: SkirmishMode.BaseDefense,
  seats: [],
};

// Structural seat changes (lobby/elimination/commander/character/baseAlive) that deserve immediate HUD sync.
// High-frequency combat telemetry (resourceCurrent, inTransitCargo, activeUnitCount, kills, base HP)
// intentionally stays on the throttled ~180ms HUD cadence to prevent 60Hz React re-renders!
function seatsChangedStructurally(
  prev: SPASeatSnapshot[],
  next: SPASeatSnapshot[]
): boolean {
  if (prev.length !== next.length) return true;
  for (let i = 0; i < next.length; i++) {
    const a = prev[i];
    const b = next[i];
    if (
      a.kind !== b.kind ||
      a.occupied !== b.occupied ||
      a.playerId !== b.playerId ||
      a.aiDifficulty !== b.aiDifficulty ||
      a.aiPresetKey !== b.aiPresetKey ||
      a.aiCommanderId !== b.aiCommanderId ||
      a.characterId !== b.characterId ||
      a.username !== b.username ||
      a.loadoutSlot !== b.loadoutSlot ||
      a.loadoutName !== b.loadoutName ||
      a.baseAlive !== b.baseAlive ||
      a.eliminated !== b.eliminated ||
      a.seriesWins !== b.seriesWins ||
      a.anchorAvailable !== b.anchorAvailable ||
      a.baseVisualPreset !== b.baseVisualPreset ||
      a.flagshipNavMode !== b.flagshipNavMode
    ) {
      return true;
    }
  }
  return false;
}

function seatsTelemetryChanged(
  prev: SPASeatSnapshot[],
  next: SPASeatSnapshot[]
): boolean {
  if (prev.length !== next.length) return true;
  for (let i = 0; i < next.length; i++) {
    const a = prev[i];
    const b = next[i];
    if (
      a.resourceCurrent !== b.resourceCurrent ||
      a.inTransitCargo !== b.inTransitCargo ||
      a.activeUnitCount !== b.activeUnitCount ||
      a.activeHarvesterCount !== b.activeHarvesterCount ||
      a.kills !== b.kills ||
      a.losses !== b.losses ||
      Math.round(a.baseShield) !== Math.round(b.baseShield) ||
      Math.round(a.baseHull) !== Math.round(b.baseHull)
    ) {
      return true;
    }
  }
  return false;
}

export interface UseSpacePiratesArenaSocketResult {
  status: SPAConnectionStatus;
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  consumeLatestSnapshot: () => SPAServerStateSnapshot | null;
  hud: SPAHudState;
  latestCommsEvent: SPACommsEventSnapshot | null;
  mySeat: SPASeatSnapshot | null;
  isHost: boolean;
  joinSeat: (playerId: number, seatIndex?: number, loadoutSlot?: number) => void;
  leaveSeat: () => void;
  configureSeat: (
    seatIndex: number,
    seatKind: SeatKind,
    aiDifficulty?: AIDifficulty,
    aiPresetKey?: string,
    aiCommanderId?: number,
    characterId?: number
  ) => void;
  setMap: (mapId: number) => void;
  setSkirmishMode: (mode: SkirmishMode) => void;
  setFlagshipNav: (mode: FlagshipNavMode) => void;
  selectLoadout: (loadoutSlot: number) => void;
  startMatch: () => void;
  resetMatch: () => void;
  rematch: () => void;
  deployUnit: (unitType: string) => void;
  deploySquad: (compId: number) => void;
  deployBattalion: (compId: number) => void;
}

export function useSpacePiratesArenaSocket(
  roomId: string,
  matchMode: 'pve' | 'pvp',
  playerId: number
): UseSpacePiratesArenaSocketResult {
  const wsRef = useRef<WebSocket | null>(null);
  const pendingBufferRef = useRef<ArrayBuffer | null>(null);
  const pendingImportantRef = useRef<boolean>(false);
  const stateCacheRef = useRef<SPAClientStateCache>(new SPAClientStateCache());
  const pendingDeploySyncUntilMsRef = useRef<number>(0);
  const latestStateRef = useRef<SPAServerStateSnapshot | null>(null);
  const lastHudSyncMsRef = useRef<number>(0);
  const lastHudSnapshotRef = useRef<SPAHudState>(INITIAL_HUD);
  const lastViewportConsumeMsRef = useRef<number>(0);
  const hudDirtyRef = useRef<boolean>(false);
  const urgentTimerRef = useRef<number | null>(null);
  const seenCommsIdsRef = useRef<Set<number>>(new Set());
  const roomIdRef = useRef<string>(roomId);
  roomIdRef.current = roomId;

  const [status, setStatus] = useState<SPAConnectionStatus>(
    roomId ? 'connecting' : 'idle'
  );
  const [latestCommsEvent, setLatestCommsEvent] = useState<SPACommsEventSnapshot | null>(null);
  const [hud, setHud] = useState<SPAHudState>({
    ...INITIAL_HUD,
    roomId,
    matchMode,
  });

  const dispatchNewComms = useCallback((decoded: SPAServerStateSnapshot) => {
    if (!decoded.commsEvents || decoded.commsEvents.length === 0) return;
    let picked: SPACommsEventSnapshot | null = null;
    for (const ev of decoded.commsEvents) {
      if (ev.eventId > 0 && !seenCommsIdsRef.current.has(ev.eventId)) {
        seenCommsIdsRef.current.add(ev.eventId);
        if (!picked || ev.priority >= picked.priority) {
          picked = ev;
        }
      }
    }
    if (seenCommsIdsRef.current.size > 256) {
      seenCommsIdsRef.current.clear();
    }
    if (picked) {
      setLatestCommsEvent(picked);
    }
  }, []);

  const syncHudFromDecoded = useCallback(
    (decoded: SPAServerStateSnapshot, force = false) => {
      const now = performance.now();
      const prev = lastHudSnapshotRef.current;
      const resolvedRoomId = decoded.roomId || roomIdRef.current;
      const urgentChange =
        prev.roomId !== resolvedRoomId ||
        prev.phase !== decoded.phase ||
        prev.winnerSeatIndex !== decoded.winnerSeatIndex ||
        prev.mapId !== decoded.mapId ||
        prev.skirmishMode !== decoded.skirmishMode ||
        prev.hostSeatIndex !== decoded.hostSeatIndex ||
        prev.roundNumber !== decoded.roundNumber ||
        prev.campaignMissionId !== decoded.campaignMissionId ||
        prev.arenaWidth !== decoded.arenaWidth ||
        prev.arenaHeight !== decoded.arenaHeight ||
        (decoded.phase === MatchPhase.Countdown &&
          Math.ceil(prev.countdownTicks / 60) !== Math.ceil(decoded.countdownTicks / 60)) ||
        seatsChangedStructurally(prev.seats, decoded.seats);

      if (!force && !urgentChange && now - lastHudSyncMsRef.current < 180) {
        hudDirtyRef.current = true;
        return;
      }

      if (
        !force &&
        !urgentChange &&
        Math.floor(prev.elapsedTicks / 60) === Math.floor(decoded.elapsedTicks / 60) &&
        Math.ceil(prev.matchTimeRemainingSec) === Math.ceil(decoded.matchTimeRemainingSec) &&
        !seatsTelemetryChanged(prev.seats, decoded.seats)
      ) {
        hudDirtyRef.current = false;
        return;
      }

      hudDirtyRef.current = false;
      const nextHud: SPAHudState = {
        tick: decoded.tick,
        roomId: decoded.roomId || roomIdRef.current,
        matchMode: decoded.matchMode,
        phase: decoded.phase,
        countdownTicks: decoded.countdownTicks,
        elapsedTicks: decoded.elapsedTicks,
        winnerSeatIndex: decoded.winnerSeatIndex,
        winReason: decoded.winReason,
        arenaWidth: decoded.arenaWidth,
        arenaHeight: decoded.arenaHeight,
        maxResourceMeter: decoded.maxResourceMeter,
        maxActiveUnitsPerSeat: decoded.maxActiveUnitsPerSeat,
        mapId: decoded.mapId,
        matchTimeRemainingSec: decoded.matchTimeRemainingSec,
        hostSeatIndex: decoded.hostSeatIndex,
        roundNumber: decoded.roundNumber,
        allowInstantRematch: decoded.allowInstantRematch,
        cornerBaseMargin: decoded.cornerBaseMargin,
        campaignMissionId: decoded.campaignMissionId,
        skirmishMode: decoded.skirmishMode,
        seats: decoded.seats,
      };
      lastHudSyncMsRef.current = now;
      lastHudSnapshotRef.current = nextHud;
      setHud(nextHud);
    },
    []
  );

  const consumeLatestSnapshot = useCallback((): SPAServerStateSnapshot | null => {
    lastViewportConsumeMsRef.current = performance.now();
    const buf = pendingBufferRef.current;
    if (!buf) return latestStateRef.current;
    pendingBufferRef.current = null;
    pendingImportantRef.current = false;

    const decoded = decodeSPAServerState(buf, stateCacheRef.current);
    if (!decoded) return latestStateRef.current;

    recordWsDecodedTick(decoded.tick);
    latestStateRef.current = decoded;
    dispatchNewComms(decoded);

    const prev = lastHudSnapshotRef.current;
    const now = lastViewportConsumeMsRef.current;
    const deployConfirmSync =
      now <= pendingDeploySyncUntilMsRef.current && seatsTelemetryChanged(prev.seats, decoded.seats);
    if (deployConfirmSync) {
      pendingDeploySyncUntilMsRef.current = 0;
    }

    const urgentChange =
      deployConfirmSync ||
      prev.phase !== decoded.phase ||
      prev.winnerSeatIndex !== decoded.winnerSeatIndex ||
      prev.mapId !== decoded.mapId ||
      prev.skirmishMode !== decoded.skirmishMode ||
      prev.hostSeatIndex !== decoded.hostSeatIndex ||
      prev.roundNumber !== decoded.roundNumber ||
      (decoded.phase === MatchPhase.Countdown &&
        Math.ceil(prev.countdownTicks / 60) !== Math.ceil(decoded.countdownTicks / 60)) ||
      seatsChangedStructurally(prev.seats, decoded.seats);

    if (urgentChange) {
      if (urgentTimerRef.current === null) {
        urgentTimerRef.current = window.setTimeout(() => {
          urgentTimerRef.current = null;
          if (latestStateRef.current) {
            syncHudFromDecoded(latestStateRef.current, true);
          }
        }, 0);
      }
    } else {
      hudDirtyRef.current = true;
    }

    return decoded;
  }, [dispatchNewComms, syncHudFromDecoded]);

  useEffect(() => {
    if (!roomId) {
      setStatus('idle');
      recordWsStatus('idle', '');
      return;
    }

    let closedByCleanup = false;
    let reconnectTimer: number | null = null;
    pendingBufferRef.current = null;
    pendingImportantRef.current = false;
    stateCacheRef.current.reset();
    latestStateRef.current = null;
    seenCommsIdsRef.current.clear();
    setLatestCommsEvent(null);
    hudDirtyRef.current = false;
    lastHudSyncMsRef.current = 0;
    lastViewportConsumeMsRef.current = 0;

    // Low-frequency HUD sync & fallback decoder (never forces re-renders when state is unchanged)
    const hudIntervalId = window.setInterval(() => {
      if (closedByCleanup) return;
      if (pendingBufferRef.current) {
        const buf = pendingBufferRef.current;
        pendingBufferRef.current = null;
        pendingImportantRef.current = false;
        const decoded = decodeSPAServerState(buf, stateCacheRef.current);
        if (decoded) {
          recordWsDecodedTick(decoded.tick);
          latestStateRef.current = decoded;
          dispatchNewComms(decoded);
          syncHudFromDecoded(decoded, false);
          return;
        }
      }
      if (hudDirtyRef.current && latestStateRef.current) {
        syncHudFromDecoded(latestStateRef.current, false);
      }
    }, 180);

    const connect = () => {
      if (closedByCleanup) return;
      stateCacheRef.current.reset();
      pendingBufferRef.current = null;
      pendingImportantRef.current = false;
      setStatus('connecting');
      recordWsStatus('connecting', roomId);

      const token = getAuthToken();
      const tokenQS = token ? `&token=${encodeURIComponent(token)}` : '';
      const url = `${getWsBaseUrl()}/ws/arena/space-pirates?roomId=${encodeURIComponent(
        roomId
      )}&mode=${encodeURIComponent(matchMode)}${tokenQS}`;

      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        if (closedByCleanup || wsRef.current !== ws) {
          ws.close();
          return;
        }
        setStatus('connected');
        recordWsStatus('connected', roomId);
      };

      ws.onmessage = (event: MessageEvent) => {
        if (closedByCleanup || wsRef.current !== ws) return;
        if (!(event.data instanceof ArrayBuffer)) return;
        const now = performance.now();
        const viewportActive =
          lastViewportConsumeMsRef.current > 0 &&
          now - lastViewportConsumeMsRef.current <= 250;

        if (viewportActive) {
          // O(1) latest-frame coalescing while ArenaViewport is ticking at 60Hz.
          // If an unconsumed Full Sync or env-mutation frame would be overwritten, ingest it into
          // stateCacheRef first so static metadata / floating env spawns are never lost.
          const prevBuf = pendingBufferRef.current;
          const overwrittenPrev = prevBuf !== null;
          if (prevBuf && pendingImportantRef.current) {
            const ingested = decodeSPAServerState(prevBuf, stateCacheRef.current);
            if (ingested) {
              recordWsDecodedTick(ingested.tick);
              latestStateRef.current = ingested;
              dispatchNewComms(ingested);
            }
          }
          const { isFull, hasEnvMutation } = peekSPAServerStateImportance(event.data);
          pendingBufferRef.current = event.data;
          pendingImportantRef.current = isFull || hasEnvMutation;
          recordWsMessage(event.data.byteLength, overwrittenPrev);
          return;
        }

        // In Lobby (viewport unmounted), decode lightweight snapshots immediately
        // so frames don't coalesce behind the 180ms timer, and only trigger React state updates on real diffs.
        const overwrittenPrev = pendingBufferRef.current !== null;
        if (pendingBufferRef.current && pendingImportantRef.current) {
          decodeSPAServerState(pendingBufferRef.current, stateCacheRef.current);
        }
        pendingBufferRef.current = null;
        pendingImportantRef.current = false;
        recordWsMessage(event.data.byteLength, overwrittenPrev);

        const decoded = decodeSPAServerState(event.data, stateCacheRef.current);
        if (decoded) {
          recordWsDecodedTick(decoded.tick);
          latestStateRef.current = decoded;
          dispatchNewComms(decoded);
          syncHudFromDecoded(decoded, false);
        }
      };

      ws.onerror = () => {
        if (!closedByCleanup && wsRef.current === ws) {
          setStatus('error');
          recordWsStatus('error', roomId);
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (!closedByCleanup) {
          setStatus('disconnected');
          recordWsStatus('disconnected', roomId);
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      recordWsStatus('idle', '');
      pendingBufferRef.current = null;
      window.clearInterval(hudIntervalId);
      if (urgentTimerRef.current !== null) {
        window.clearTimeout(urgentTimerRef.current);
        urgentTimerRef.current = null;
      }
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore close errors during unmount
        }
        wsRef.current = null;
      }
    };
  }, [roomId, matchMode, dispatchNewComms, syncHudFromDecoded]);

  const sendBinary = useCallback((payload: Uint8Array<ArrayBuffer>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }, []);

  const joinSeat = useCallback(
    (pid: number, seatIndex = -1, loadoutSlot = 0) => {
      sendBinary(encodeSPAJoinSeat(pid, seatIndex, loadoutSlot));
    },
    [sendBinary]
  );

  const leaveSeat = useCallback(() => {
    sendBinary(encodeSPALeaveSeat());
  }, [sendBinary]);

  const configureSeat = useCallback(
    (
      seatIndex: number,
      seatKind: SeatKind,
      aiDifficulty: AIDifficulty = AIDifficulty.Tactician,
      aiPresetKey = '',
      aiCommanderId = 0,
      characterId = 0
    ) => {
      sendBinary(
        encodeSPAConfigureSeat(
          seatIndex,
          seatKind,
          aiDifficulty,
          aiPresetKey,
          aiCommanderId,
          characterId
        )
      );
    },
    [sendBinary]
  );

  const setMap = useCallback(
    (mapId: number) => {
      sendBinary(encodeSPASetMap(mapId));
    },
    [sendBinary]
  );

  const setSkirmishMode = useCallback(
    (mode: SkirmishMode) => {
      sendBinary(encodeSPASetSkirmishMode(mode));
    },
    [sendBinary]
  );

  const setFlagshipNav = useCallback(
    (mode: FlagshipNavMode) => {
      sendBinary(encodeSPASetFlagshipNav(mode));
    },
    [sendBinary]
  );

  const selectLoadout = useCallback(
    (loadoutSlot: number) => {
      sendBinary(encodeSPASelectLoadout(loadoutSlot));
    },
    [sendBinary]
  );

  const startMatch = useCallback(() => {
    sendBinary(encodeSPAStartMatch());
  }, [sendBinary]);

  const resetMatch = useCallback(() => {
    sendBinary(encodeSPAResetMatch());
  }, [sendBinary]);

  const rematch = useCallback(() => {
    sendBinary(encodeSPARematch());
  }, [sendBinary]);

  const deployUnit = useCallback(
    (unitType: string) => {
      sendBinary(encodeSPADeployUnit(unitType));
    },
    [sendBinary]
  );

  const deploySquad = useCallback(
    (compId: number) => {
      pendingDeploySyncUntilMsRef.current = performance.now() + 450;
      sendBinary(encodeSPADeploySquad(compId));
    },
    [sendBinary]
  );

  const deployBattalion = useCallback(
    (compId: number) => {
      sendBinary(encodeSPADeployBattalion(compId));
    },
    [sendBinary]
  );

  const mySeat =
    hud.seats.find(
      (s) => s.occupied && s.kind === SeatKind.Human && s.playerId === playerId
    ) || null;

  const firstHumanSeat =
    hud.seats.find((s) => s.occupied && s.kind === SeatKind.Human) || null;
  const authoritativeHostIdx =
    hud.hostSeatIndex >= 0 ? hud.hostSeatIndex : firstHumanSeat?.seatIndex ?? -1;
  // In All-Bot lobbies (authoritativeHostIdx < 0), any connected observer can manage/launch/rematch the room.
  const isHost =
    authoritativeHostIdx < 0
      ? status === 'connected'
      : Boolean(mySeat && mySeat.seatIndex === authoritativeHostIdx);

  return {
    status,
    latestStateRef,
    consumeLatestSnapshot,
    hud,
    latestCommsEvent,
    mySeat,
    isHost,
    joinSeat,
    leaveSeat,
    configureSeat,
    setMap,
    setSkirmishMode,
    setFlagshipNav,
    selectLoadout,
    startMatch,
    resetMatch,
    rematch,
    deployUnit,
    deploySquad,
    deployBattalion,
  };
}
