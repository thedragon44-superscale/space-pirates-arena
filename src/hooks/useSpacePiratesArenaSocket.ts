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
  PracticeCommandInput,
  PracticeRoomConfigInput,
  PracticeSlotSpecInput,
  PracticeTelemetrySnapshot,
  SPAClientStateCache,
  SPACommsEventSnapshot,
  SPASeatSnapshot,
  SPAServerStateSnapshot,
  SeatKind,
  SkirmishMode,
  WinReason,
  decodeSPAServerState,
  peekSPAServerStateImportance,
  encodeSPACloseRoom,
  encodeSPAConfigureSeat,
  encodeSPADeploySquad,
  encodeSPAJoinSeat,
  encodeSPALeaveSeat,
  encodeSPAPracticeCommand,
  encodeSPAPracticeInit,
  encodeSPARematch,
  encodeSPAResetMatch,
  encodeSPASelectLoadout,
  encodeSPASetBgmTrack,
  encodeSPASetFlagshipInput,
  encodeSPASetFlagshipNav,
  encodeSPASetGameMode,
  encodeSPASetLobbyDuelLoadout,
  encodeSPASetMap,
  encodeSPASetReady,
  encodeSPASetRoomOpen,
  encodeSPASetSeatTeam,
  encodeSPASetSkirmishMode,
  encodeSPAStartMatch,
  encodeSPAStartReadyTimer,
  encodeSPASyncAck,
} from '../parsers/spacePiratesArenaCodec';

export type SPAConnectionStatus = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

export interface SPAQueuedSnapshot {
  snapshot: SPAServerStateSnapshot;
  receivedAtMs: number;
}

interface PendingWsFrame {
  buffer: ArrayBuffer;
  receivedAtMs: number;
  isImportant: boolean;
}

const MAX_PENDING_WS_FRAMES = 4;

export interface SPAHudState {
  tick: number;
  roomId: string;
  matchMode: string;
  phase: MatchPhase;
  countdownTicks: number;
  elapsedTicks: number;
  winnerSeatIndex: number;
  winnerTeamId: number;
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
  bgmTrack: string;
  readyCountdownSec: number;
  gameModeKey: string;
  hostPlayerId: number;
  roomOpen: boolean;
  seats: SPASeatSnapshot[];
  practiceTelemetry: PracticeTelemetrySnapshot | null;
}

const INITIAL_HUD: SPAHudState = {
  tick: 0,
  roomId: '',
  matchMode: 'pve',
  phase: MatchPhase.Lobby,
  countdownTicks: 0,
  elapsedTicks: 0,
  winnerSeatIndex: -1,
  winnerTeamId: 0,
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
  bgmTrack: '',
  readyCountdownSec: 0,
  gameModeKey: 'base_defense',
  hostPlayerId: 0,
  roomOpen: true,
  seats: [],
  practiceTelemetry: null,
};

function practiceTelemetryChangedUrgently(
  a: PracticeTelemetrySnapshot | null,
  b: PracticeTelemetrySnapshot | null | undefined
): boolean {
  const next = b ?? null;
  if (a === next) return false;
  if (!a || !next) return true;
  if (
    a.deployScope !== next.deployScope ||
    a.survivalMode !== next.survivalMode ||
    a.guestSurvivalMode !== next.guestSurvivalMode ||
    a.survivalScope !== next.survivalScope ||
    a.infAmmo !== next.infAmmo ||
    a.aiFrozen !== next.aiFrozen ||
    a.waveLoopEnabled !== next.waveLoopEnabled ||
    a.deployCapUncapped !== next.deployCapUncapped ||
    a.enforceChainOfCommand !== next.enforceChainOfCommand ||
    a.controlledEntityId !== next.controlledEntityId ||
    a.activeSquadDoctrine !== next.activeSquadDoctrine ||
    a.activeEnemyCount !== next.activeEnemyCount ||
    a.squadSlotEntityIds.length !== next.squadSlotEntityIds.length
  ) {
    return true;
  }
  for (let i = 0; i < next.squadSlotEntityIds.length; i++) {
    if (a.squadSlotEntityIds[i] !== next.squadSlotEntityIds[i]) return true;
  }
  return false;
}

function practiceTelemetryChanged(
  a: PracticeTelemetrySnapshot | null,
  b: PracticeTelemetrySnapshot | null | undefined
): boolean {
  const next = b ?? null;
  if (a === next) return false;
  if (!a || !next) return true;
  return (
    Math.round(a.dpsDealt) !== Math.round(next.dpsDealt) ||
    Math.round(a.dpsTaken) !== Math.round(next.dpsTaken) ||
    Math.round(a.hitAccuracyPct * 10) !== Math.round(next.hitAccuracyPct * 10) ||
    a.lastTtkMs !== next.lastTtkMs ||
    Math.ceil(a.waveLoopCountdownMs / 100) !== Math.ceil(next.waveLoopCountdownMs / 100)
  );
}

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
      (a.flagshipPilotId ?? 0) !== (b.flagshipPilotId ?? 0) ||
      a.characterId !== b.characterId ||
      a.username !== b.username ||
      a.loadoutSlot !== b.loadoutSlot ||
      a.loadoutName !== b.loadoutName ||
      a.baseAlive !== b.baseAlive ||
      a.eliminated !== b.eliminated ||
      a.seriesWins !== b.seriesWins ||
      a.anchorAvailable !== b.anchorAvailable ||
      a.baseVisualPreset !== b.baseVisualPreset ||
      a.flagshipNavMode !== b.flagshipNavMode ||
      a.flagshipAlive !== b.flagshipAlive ||
      a.isReady !== b.isReady ||
      (a.teamId ?? 0) !== (b.teamId ?? 0)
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
  consumeQueuedSnapshots: () => readonly SPAQueuedSnapshot[];
  subscribeServerEvents: (listener: (snapshot: SPAServerStateSnapshot) => void) => () => void;
  hud: SPAHudState;
  latestCommsEvent: SPACommsEventSnapshot | null;
  mySeat: SPASeatSnapshot | null;
  isHost: boolean;
  roomOpen: boolean;
  roomClosedReason: string | null;
  closeRoom: () => void;
  setRoomOpen: (open: boolean) => void;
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
  setGameMode: (modeKey: string) => void;
  setSeatTeam: (seatIndex: number, teamId: number) => void;
  setBgmTrack: (track: string) => void;
  setFlagshipNav: (mode: FlagshipNavMode) => void;
  sendFlagshipInput: (
    moveForward: number,
    moveStrafe: number,
    aimX: number,
    aimY: number,
    hasAim: boolean,
    manualFire: boolean
  ) => void;
  selectLoadout: (loadoutSlot: number) => void;
  setReady: (ready: boolean) => void;
  startReadyTimer: () => void;
  startMatch: () => void;
  resetMatch: () => void;
  rematch: () => void;
  deploySquad: (compId: number) => void;
  practiceInit: (config: PracticeRoomConfigInput) => boolean;
  sendPracticeCommand: (command: PracticeCommandInput, seatIndex?: number) => void;
  setLobbyDuelLoadout: (slots: PracticeSlotSpecInput[], seatIndex?: number) => void;
}

export function useSpacePiratesArenaSocket(
  roomId: string,
  matchMode: 'pve' | 'pvp' | 'practice',
  playerId: number
): UseSpacePiratesArenaSocketResult {
  const wsRef = useRef<WebSocket | null>(null);
  const pendingQueueRef = useRef<PendingWsFrame[]>([]);
  const decodedScratchRef = useRef<SPAQueuedSnapshot[]>([]);
  const stateCacheRef = useRef<SPAClientStateCache>(new SPAClientStateCache());
  const pendingDeploySyncUntilMsRef = useRef<number>(0);
  const latestStateRef = useRef<SPAServerStateSnapshot | null>(null);
  const lastHudSyncMsRef = useRef<number>(0);
  const lastHudSnapshotRef = useRef<SPAHudState>(INITIAL_HUD);
  const lastViewportConsumeMsRef = useRef<number>(0);
  const hudDirtyRef = useRef<boolean>(false);
  const urgentTimerRef = useRef<number | null>(null);
  const lastAckSentMsRef = useRef<number>(0);
  const lastAckSentTickRef = useRef<number>(-1);
  const lastWsActivityMsRef = useRef<number>(0);
  const reconnectAttemptRef = useRef<number>(0);
  const seenCommsIdsRef = useRef<Set<number>>(new Set());
  const eventListenersRef = useRef<Set<(snapshot: SPAServerStateSnapshot) => void>>(new Set());
  const roomIdRef = useRef<string>(roomId);
  roomIdRef.current = roomId;

  const subscribeServerEvents = useCallback(
    (listener: (snapshot: SPAServerStateSnapshot) => void) => {
      eventListenersRef.current.add(listener);
      return () => {
        eventListenersRef.current.delete(listener);
      };
    },
    []
  );

  const dispatchServerEvents = useCallback((decoded: SPAServerStateSnapshot) => {
    if (!decoded.events || decoded.events.length === 0) return;
    if (eventListenersRef.current.size === 0) return;
    for (const listener of eventListenersRef.current) {
      try {
        listener(decoded);
      } catch {
        // isolate subscriber errors from 60Hz decode path
      }
    }
  }, []);

  const [status, setStatus] = useState<SPAConnectionStatus>(
    roomId ? 'connecting' : 'idle'
  );
  const [latestCommsEvent, setLatestCommsEvent] = useState<SPACommsEventSnapshot | null>(null);
  const [roomClosedReason, setRoomClosedReason] = useState<string | null>(null);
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
      const activeIds = new Set(decoded.commsEvents.map((e) => e.eventId));
      for (const id of seenCommsIdsRef.current) {
        if (seenCommsIdsRef.current.size <= 256) break;
        if (!activeIds.has(id)) {
          seenCommsIdsRef.current.delete(id);
        }
      }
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
        prev.winnerTeamId !== (decoded.winnerTeamId ?? 0) ||
        prev.mapId !== decoded.mapId ||
        prev.skirmishMode !== decoded.skirmishMode ||
        prev.gameModeKey !== decoded.gameModeKey ||
        prev.bgmTrack !== decoded.bgmTrack ||
        prev.readyCountdownSec !== decoded.readyCountdownSec ||
        prev.hostSeatIndex !== decoded.hostSeatIndex ||
        prev.hostPlayerId !== decoded.hostPlayerId ||
        prev.roomOpen !== decoded.roomOpen ||
        prev.roundNumber !== decoded.roundNumber ||
        prev.campaignMissionId !== decoded.campaignMissionId ||
        prev.arenaWidth !== decoded.arenaWidth ||
        prev.arenaHeight !== decoded.arenaHeight ||
        (decoded.phase === MatchPhase.Countdown &&
          Math.ceil(prev.countdownTicks / 60) !== Math.ceil(decoded.countdownTicks / 60)) ||
        seatsChangedStructurally(prev.seats, decoded.seats) ||
        practiceTelemetryChangedUrgently(prev.practiceTelemetry, decoded.practiceTelemetry);

      if (!force && !urgentChange && now - lastHudSyncMsRef.current < 180) {
        hudDirtyRef.current = true;
        return;
      }

      if (
        !force &&
        !urgentChange &&
        Math.floor(prev.elapsedTicks / 60) === Math.floor(decoded.elapsedTicks / 60) &&
        Math.ceil(prev.matchTimeRemainingSec) === Math.ceil(decoded.matchTimeRemainingSec) &&
        !seatsTelemetryChanged(prev.seats, decoded.seats) &&
        !practiceTelemetryChanged(prev.practiceTelemetry, decoded.practiceTelemetry)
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
        winnerTeamId: decoded.winnerTeamId ?? 0,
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
        bgmTrack: decoded.bgmTrack,
        readyCountdownSec: decoded.readyCountdownSec,
        gameModeKey: decoded.gameModeKey,
        hostPlayerId: decoded.hostPlayerId,
        roomOpen: decoded.roomOpen,
        seats: decoded.seats,
        practiceTelemetry: decoded.practiceTelemetry ?? null,
      };
      lastHudSyncMsRef.current = now;
      lastHudSnapshotRef.current = nextHud;
      setHud(nextHud);
    },
    []
  );

  const sendSyncAck = useCallback((tick: number, force = false) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (typeof document !== 'undefined' && document.hidden && !force) return;
    // Allow tiny (~12B) SyncAck frames headroom above routine input traffic so acks
    // never starve behind flagship inputs and trip the server's 750ms congestion probe.
    if (ws.bufferedAmount > 65536) return;
    const now = performance.now();
    if (!force && tick === lastAckSentTickRef.current) return;
    if (!force && now - lastAckSentMsRef.current < 45) return;
    lastAckSentMsRef.current = now;
    if (tick > 0) {
      lastAckSentTickRef.current = tick;
    }
    ws.send(encodeSPASyncAck(tick));
  }, []);

  const consumeQueuedSnapshots = useCallback((): readonly SPAQueuedSnapshot[] => {
    const now = performance.now();
    lastViewportConsumeMsRef.current = now;
    const out = decodedScratchRef.current;
    out.length = 0;

    const queue = pendingQueueRef.current;
    if (queue.length === 0) return out;

    let lastDecoded: SPAServerStateSnapshot | null = null;
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      const decoded = decodeSPAServerState(item.buffer, stateCacheRef.current);
      if (!decoded) continue;
      recordWsDecodedTick(decoded.tick);
      latestStateRef.current = decoded;
      dispatchNewComms(decoded);
      dispatchServerEvents(decoded);
      out.push({ snapshot: decoded, receivedAtMs: item.receivedAtMs });
      lastDecoded = decoded;
    }
    queue.length = 0;

    if (!lastDecoded) return out;

    sendSyncAck(lastDecoded.tick, false);

    const prev = lastHudSnapshotRef.current;
    const deployConfirmSync =
      now <= pendingDeploySyncUntilMsRef.current &&
      seatsTelemetryChanged(prev.seats, lastDecoded.seats);
    if (deployConfirmSync) {
      pendingDeploySyncUntilMsRef.current = 0;
    }

    const urgentChange =
      deployConfirmSync ||
      prev.roomId !== (lastDecoded.roomId || roomIdRef.current) ||
      prev.phase !== lastDecoded.phase ||
      prev.winnerSeatIndex !== lastDecoded.winnerSeatIndex ||
      prev.winnerTeamId !== (lastDecoded.winnerTeamId ?? 0) ||
      prev.mapId !== lastDecoded.mapId ||
      prev.skirmishMode !== lastDecoded.skirmishMode ||
      prev.gameModeKey !== lastDecoded.gameModeKey ||
      prev.bgmTrack !== lastDecoded.bgmTrack ||
      prev.readyCountdownSec !== lastDecoded.readyCountdownSec ||
      prev.hostSeatIndex !== lastDecoded.hostSeatIndex ||
      prev.hostPlayerId !== lastDecoded.hostPlayerId ||
      prev.roomOpen !== lastDecoded.roomOpen ||
      prev.roundNumber !== lastDecoded.roundNumber ||
      prev.campaignMissionId !== lastDecoded.campaignMissionId ||
      (lastDecoded.phase === MatchPhase.Countdown &&
        Math.ceil(prev.countdownTicks / 60) !== Math.ceil(lastDecoded.countdownTicks / 60)) ||
      seatsChangedStructurally(prev.seats, lastDecoded.seats) ||
      practiceTelemetryChangedUrgently(prev.practiceTelemetry, lastDecoded.practiceTelemetry);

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

    return out;
  }, [dispatchNewComms, dispatchServerEvents, sendSyncAck, syncHudFromDecoded]);

  const consumeLatestSnapshot = useCallback((): SPAServerStateSnapshot | null => {
    consumeQueuedSnapshots();
    return latestStateRef.current;
  }, [consumeQueuedSnapshots]);

  useEffect(() => {
    if (!roomId) {
      setStatus('idle');
      setRoomClosedReason(null);
      const resetHud: SPAHudState = { ...INITIAL_HUD, roomId: '', matchMode };
      lastHudSnapshotRef.current = resetHud;
      setHud(resetHud);
      recordWsStatus('idle', '');
      return;
    }

    let closedByCleanup = false;
    let everOpened = false;
    let reconnectTimer: number | null = null;
    pendingQueueRef.current.length = 0;
    stateCacheRef.current.reset();
    latestStateRef.current = null;
    seenCommsIdsRef.current.clear();
    setLatestCommsEvent(null);
    setRoomClosedReason(null);
    const freshHud: SPAHudState = { ...INITIAL_HUD, roomId, matchMode };
    lastHudSnapshotRef.current = freshHud;
    setHud(freshHud);
    hudDirtyRef.current = false;
    lastHudSyncMsRef.current = 0;
    lastViewportConsumeMsRef.current = 0;
    lastAckSentMsRef.current = 0;
    lastAckSentTickRef.current = -1;
    lastWsActivityMsRef.current = 0;
    reconnectAttemptRef.current = 0;

    const handleVisibilityChange = () => {
      if (!closedByCleanup && !document.hidden) {
        lastWsActivityMsRef.current = performance.now();
        // Signal the server to flush the latest live snapshot immediately on tab resume.
        sendSyncAck(0, true);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    // Low-frequency HUD sync, fallback decoder & stale-stream watchdog
    const STALE_PROBE_MS = 3000;
    const STALE_STREAM_TIMEOUT_MS = 8000;
    const MAX_RECONNECT_ATTEMPTS_AFTER_OPEN = 5;
    let staleProbeSent = false;
    const hudIntervalId = window.setInterval(() => {
      if (closedByCleanup) return;
      const activeWs = wsRef.current;
      if (
        activeWs &&
        activeWs.readyState === WebSocket.OPEN &&
        lastWsActivityMsRef.current > 0 &&
        (typeof document === 'undefined' || !document.hidden)
      ) {
        const silentMs = performance.now() - lastWsActivityMsRef.current;
        if (silentMs > STALE_STREAM_TIMEOUT_MS) {
          // Half-open Wi-Fi / tunnel stream stopped delivering snapshots; force-close to reconnect.
          lastWsActivityMsRef.current = 0;
          staleProbeSent = false;
          try {
            activeWs.close();
          } catch {
            // ignore close errors
          }
          return;
        }
        if (silentMs > STALE_PROBE_MS && !staleProbeSent) {
          // Nudge server to flush a live snapshot before declaring the stream dead.
          staleProbeSent = true;
          sendSyncAck(0, true);
        }
      }
      if (pendingQueueRef.current.length > 0) {
        const queue = pendingQueueRef.current;
        const lastIdx = queue.length - 1;
        let lastDecoded: SPAServerStateSnapshot | null = null;
        for (let i = 0; i <= lastIdx; i++) {
          const item = queue[i];
          if (i < lastIdx && !item.isImportant) continue;
          const decoded = decodeSPAServerState(item.buffer, stateCacheRef.current);
          if (decoded) {
            recordWsDecodedTick(decoded.tick);
            latestStateRef.current = decoded;
            dispatchNewComms(decoded);
            dispatchServerEvents(decoded);
            lastDecoded = decoded;
          }
        }
        queue.length = 0;
        if (lastDecoded) {
          sendSyncAck(lastDecoded.tick, false);
          syncHudFromDecoded(lastDecoded, false);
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
      pendingQueueRef.current.length = 0;
      lastAckSentTickRef.current = -1;
      lastAckSentMsRef.current = 0;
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
        everOpened = true;
        staleProbeSent = false;
        reconnectAttemptRef.current = 0;
        lastWsActivityMsRef.current = performance.now();
        setStatus('connected');
        recordWsStatus('connected', roomId);
      };

      ws.onmessage = (event: MessageEvent) => {
        if (closedByCleanup || wsRef.current !== ws) return;
        if (!(event.data instanceof ArrayBuffer)) return;
        const now = performance.now();
        lastWsActivityMsRef.current = now;
        staleProbeSent = false;
        const viewportActive =
          lastViewportConsumeMsRef.current > 0 &&
          now - lastViewportConsumeMsRef.current <= 250;

        if (viewportActive) {
          // Bounded FIFO queue preserves 2-4 packet WAN TCP bursts for smooth interpolation
          // and accurate per-packet arrival timestamps; only coalesce oldest frame on genuine backlog.
          const { isFull, hasEnvMutation } = peekSPAServerStateImportance(event.data);
          const isImportant = isFull || hasEnvMutation;
          const queue = pendingQueueRef.current;
          let coalesced = false;
          if (queue.length >= MAX_PENDING_WS_FRAMES) {
            const dropped = queue.shift()!;
            coalesced = true;
            if (dropped.isImportant) {
              const ingested = decodeSPAServerState(dropped.buffer, stateCacheRef.current);
              if (ingested) {
                recordWsDecodedTick(ingested.tick);
                sendSyncAck(ingested.tick, false);
                latestStateRef.current = ingested;
                dispatchNewComms(ingested);
                dispatchServerEvents(ingested);
              }
            }
          }
          queue.push({ buffer: event.data, receivedAtMs: now, isImportant });
          recordWsMessage(event.data.byteLength, coalesced);
          return;
        }

        // In Lobby (viewport unmounted), decode lightweight snapshots immediately
        // so frames don't coalesce behind the 180ms timer, and only trigger React state updates on real diffs.
        const queue = pendingQueueRef.current;
        const overwrittenPrev = queue.length > 0;
        for (let i = 0; i < queue.length; i++) {
          if (queue[i].isImportant) {
            decodeSPAServerState(queue[i].buffer, stateCacheRef.current);
          }
        }
        queue.length = 0;
        recordWsMessage(event.data.byteLength, overwrittenPrev);

        const decoded = decodeSPAServerState(event.data, stateCacheRef.current);
        if (decoded) {
          recordWsDecodedTick(decoded.tick);
          sendSyncAck(decoded.tick, false);
          latestStateRef.current = decoded;
          dispatchNewComms(decoded);
          dispatchServerEvents(decoded);
          syncHudFromDecoded(decoded, false);
        }
      };

      ws.onerror = () => {
        if (!closedByCleanup && wsRef.current === ws) {
          setStatus('error');
          recordWsStatus('error', roomId);
        }
      };

      ws.onclose = (ev: CloseEvent) => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        lastWsActivityMsRef.current = 0;
        if (!closedByCleanup) {
          setStatus('disconnected');
          recordWsStatus('disconnected', roomId);
          if (ev.code === 4001) {
            setRoomClosedReason(
              ev.reason === 'host_left'
                ? 'The host left the match. This room has been closed.'
                : 'This room was closed by the host.'
            );
            return;
          }
          if (ev.code === 4002) {
            setRoomClosedReason('Your session was replaced by a newer connection.');
            return;
          }
          if (ev.code === 4003) {
            setRoomClosedReason(
              ev.reason === 'waiting_for_host'
                ? 'This room is waiting for its host to connect.'
                : 'This room is locked by the host.'
            );
            return;
          }
          if (ev.code === 4004) {
            setRoomClosedReason('This room no longer exists or has been closed.');
            return;
          }
          const attempt = reconnectAttemptRef.current;
          if (!everOpened && attempt >= 2) {
            setRoomClosedReason('Unable to join room — it may have been closed or locked.');
            return;
          }
          if (everOpened && attempt >= MAX_RECONNECT_ATTEMPTS_AFTER_OPEN) {
            setRoomClosedReason('Connection to the match was lost — this room may have been closed.');
            return;
          }
          reconnectAttemptRef.current = attempt + 1;
          const baseDelayMs = Math.min(4000, 500 * Math.pow(2, Math.min(attempt, 4)));
          const jitterMs = Math.round((Math.random() - 0.5) * 160);
          reconnectTimer = window.setTimeout(connect, Math.max(300, baseDelayMs + jitterMs));
        }
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      recordWsStatus('idle', '');
      pendingQueueRef.current.length = 0;
      window.clearInterval(hudIntervalId);
      if (urgentTimerRef.current !== null) {
        window.clearTimeout(urgentTimerRef.current);
        urgentTimerRef.current = null;
      }
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (wsRef.current) {
        const wsToClose = wsRef.current;
        wsRef.current = null;
        wsToClose.onmessage = null;
        wsToClose.onerror = null;
        wsToClose.onclose = null;
        if (wsToClose.readyState === WebSocket.CONNECTING) {
          // Defer close until handshake finishes so browsers don't abort mid-connect.
          wsToClose.onopen = () => {
            try {
              wsToClose.close(1000, 'cleanup');
            } catch {
              // ignore close errors after deferred cleanup
            }
          };
        } else if (wsToClose.readyState === WebSocket.OPEN) {
          wsToClose.onopen = null;
          try {
            wsToClose.close(1000, 'cleanup');
          } catch {
            // ignore close errors during unmount
          }
        } else {
          wsToClose.onopen = null;
        }
      }
    };
  }, [roomId, matchMode, dispatchNewComms, dispatchServerEvents, sendSyncAck, syncHudFromDecoded]);

  const sendBinary = useCallback((payload: Uint8Array<ArrayBuffer>): boolean => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
      return true;
    }
    return false;
  }, []);

  const closeRoom = useCallback(() => {
    sendBinary(encodeSPACloseRoom());
  }, [sendBinary]);

  const setRoomOpen = useCallback(
    (open: boolean) => {
      sendBinary(encodeSPASetRoomOpen(open));
    },
    [sendBinary]
  );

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

  const setBgmTrack = useCallback(
    (track: string) => {
      sendBinary(encodeSPASetBgmTrack(track));
    },
    [sendBinary]
  );

  const setGameMode = useCallback(
    (modeKey: string) => {
      sendBinary(encodeSPASetGameMode(modeKey));
    },
    [sendBinary]
  );

  const setSeatTeam = useCallback(
    (seatIndex: number, teamId: number) => {
      sendBinary(encodeSPASetSeatTeam(seatIndex, teamId));
    },
    [sendBinary]
  );

  const setFlagshipNav = useCallback(
    (mode: FlagshipNavMode) => {
      sendBinary(encodeSPASetFlagshipNav(mode));
    },
    [sendBinary]
  );

  const practiceInit = useCallback(
    (config: PracticeRoomConfigInput): boolean => {
      return sendBinary(encodeSPAPracticeInit(config));
    },
    [sendBinary]
  );

  const sendPracticeCommand = useCallback(
    (command: PracticeCommandInput, seatIndex = -1) => {
      sendBinary(encodeSPAPracticeCommand(command, seatIndex));
    },
    [sendBinary]
  );

  const setLobbyDuelLoadout = useCallback(
    (slots: PracticeSlotSpecInput[], seatIndex = -1) => {
      sendBinary(encodeSPASetLobbyDuelLoadout(slots, seatIndex));
    },
    [sendBinary]
  );

  const sendFlagshipInput = useCallback(
    (
      moveForward: number,
      moveStrafe: number,
      aimX: number,
      aimY: number,
      hasAim: boolean,
      manualFire: boolean
    ) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const isStopFrame = moveForward === 0 && moveStrafe === 0 && !manualFire;
      if (!isStopFrame && ws.bufferedAmount > 4096) return;
      sendBinary(
        encodeSPASetFlagshipInput(moveForward, moveStrafe, aimX, aimY, hasAim, manualFire)
      );
    },
    [sendBinary]
  );

  const selectLoadout = useCallback(
    (loadoutSlot: number) => {
      sendBinary(encodeSPASelectLoadout(loadoutSlot));
    },
    [sendBinary]
  );

  const setReady = useCallback(
    (ready: boolean) => {
      sendBinary(encodeSPASetReady(ready));
    },
    [sendBinary]
  );

  const startReadyTimer = useCallback(() => {
    sendBinary(encodeSPAStartReadyTimer());
  }, [sendBinary]);

  const startMatch = useCallback(() => {
    sendBinary(encodeSPAStartMatch());
  }, [sendBinary]);

  const resetMatch = useCallback(() => {
    sendBinary(encodeSPAResetMatch());
  }, [sendBinary]);

  const rematch = useCallback(() => {
    sendBinary(encodeSPARematch());
  }, [sendBinary]);

  const deploySquad = useCallback(
    (compId: number) => {
      pendingDeploySyncUntilMsRef.current = performance.now() + 450;
      sendBinary(encodeSPADeploySquad(compId));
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
  // When the server binds an authoritative hostPlayerId, ownership is strictly account-based
  // (never stolen by guests when the host temporarily steps out of a seat to switch or spectate).
  // In unowned All-Bot lobbies (hostPlayerId <= 0 && authoritativeHostIdx < 0), any connected observer can manage.
  const isHost =
    hud.hostPlayerId > 0
      ? hud.hostPlayerId === playerId
      : authoritativeHostIdx < 0
      ? status === 'connected'
      : Boolean(mySeat && mySeat.seatIndex === authoritativeHostIdx);

  return {
    status,
    latestStateRef,
    consumeLatestSnapshot,
    consumeQueuedSnapshots,
    subscribeServerEvents,
    hud,
    latestCommsEvent,
    mySeat,
    isHost,
    roomOpen: hud.roomOpen,
    roomClosedReason,
    closeRoom,
    setRoomOpen,
    joinSeat,
    leaveSeat,
    configureSeat,
    setMap,
    setSkirmishMode,
    setGameMode,
    setSeatTeam,
    setBgmTrack,
    setFlagshipNav,
    sendFlagshipInput,
    selectLoadout,
    setReady,
    startReadyTimer,
    startMatch,
    resetMatch,
    rematch,
    deploySquad,
    practiceInit,
    sendPracticeCommand,
    setLobbyDuelLoadout,
  };
}
