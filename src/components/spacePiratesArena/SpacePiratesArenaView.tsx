// src/components/spacePiratesArena/SpacePiratesArenaView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { spAudio } from '../../audio/spacePiratesAudio';
import { useSettingsStore } from '../../config/settingsStore';
import { useHideGlobalNav } from '../../config/shellStore';
import { useSpacePiratesArenaSocket } from '../../hooks/useSpacePiratesArenaSocket';
import {
  EliminationReason,
  FlagshipNavMode,
  MatchPhase,
  SPASeatSnapshot,
  SeatKind,
  SkirmishMode,
  WinReason,
} from '../../parsers/spacePiratesArenaCodec';
import { MapDefinition, fetchMaps } from '../../services/mapService';
import {
  LoreAISnapshot,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  createSPARoom,
  fetchSPAConfig,
  fetchSPALoadouts,
  fetchSPALoreAI,
} from '../../services/spaService';
import { PlayerSession } from '../../services/walletService';
import { SpacePiratesArenaRulesModal } from '../admin/SpacePiratesArenaRulesModal';
import { MapPickerModal } from '../common/MapPickerModal';
import {
  BookOpen,
  Crown,
  LogOut,
  Map as MapIcon,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ArenaBottomBar } from './ArenaBottomBar';
import { ArenaHotkeys } from './ArenaHotkeys';
import { ArenaLobbyView } from './ArenaLobbyView';
import { ARENA_SEAT_COLORS, ArenaViewport } from './ArenaViewport';
import { CommsHudOverlay } from '../campaign/CommsHudOverlay';

const LAST_MAP_STORAGE_KEY = 'spa_last_arena_map_id';

export interface SpacePiratesArenaViewProps {
  player: PlayerSession;
  refreshNonce?: number;
  onExitToMenu: () => void;
  onOpenMapBuilder?: () => void;
  onOpenAdmin?: () => void;
  onOpenSettings?: () => void;
}

function formatElimLabel(reason: EliminationReason): string {
  switch (reason) {
    case EliminationReason.BaseDestroyed:
      return 'Base Destroyed';
    case EliminationReason.BankruptNoUnits:
      return 'Fleet Wiped';
    case EliminationReason.Forfeit:
      return 'Forfeit';
    default:
      return 'Eliminated';
  }
}

export const SpacePiratesArenaView: React.FC<SpacePiratesArenaViewProps> = ({
  player,
  refreshNonce = 0,
  onExitToMenu,
  onOpenMapBuilder,
  onOpenAdmin,
  onOpenSettings,
}) => {
  const [config, setConfig] = useState<SPAConfigSnapshot | null>(null);
  const [loadouts, setLoadouts] = useState<SPAPlayerLoadout[]>([]);
  const [starterDefault, setStarterDefault] = useState<SPAPlayerLoadout | null>(null);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [loreAI, setLoreAI] = useState<LoreAISnapshot | null>(null);
  const [mapPickerOpen, setMapPickerOpen] = useState<boolean>(false);
  const [rulesModalOpen, setRulesModalOpen] = useState<boolean>(false);
  const [matchMenuOpen, setMatchMenuOpen] = useState<boolean>(false);
  const [confirmExitMenu, setConfirmExitMenu] = useState<boolean>(false);
  const [selectedLoadoutSlot, setSelectedLoadoutSlot] = useState<number>(1);
  const [recentDeploySlot, setRecentDeploySlot] = useState<number | null>(null);
  const deployPulseTimerRef = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bootRetryNonce, setBootRetryNonce] = useState<number>(0);

  const [roomId, setRoomId] = useState<string>('');
  const [matchMode, setMatchMode] = useState<'pve' | 'pvp'>('pve');

  const autoSeatedRoomRef = useRef<string>('');
  const autoMappedRoomRef = useRef<string>('');
  const prevPhaseRef = useRef<MatchPhase>(MatchPhase.Lobby);
  const prevCountdownSecRef = useRef<number>(0);
  const prevRoundRef = useRef<number>(0);

  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const sfxVolume = useSettingsStore((s) => s.sfxVolume);
  const musicVolume = useSettingsStore((s) => s.musicVolume);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const setSetting = useSettingsStore((s) => s.setSetting);

  // Bootstrap Arena config, player Arena loadouts, Arena maps, Lore AI Commanders, and an initial PvE room
  useEffect(() => {
    let active = true;
    const isRetry = bootRetryNonce > 0;
    setError(null);
    Promise.all([
      fetchSPAConfig(isRetry),
      fetchSPALoadouts(),
      createSPARoom('pve'),
      fetchMaps('arena', true, isRetry),
      fetchSPALoreAI(false, isRetry).catch(() => null),
    ])
      .then(([cfg, ld, room, maps, lore]) => {
        if (!active) return;
        setConfig(cfg);
        setLoadouts(ld.loadouts);
        setStarterDefault(ld.starterDefault || null);
        setArenaMaps(maps);
        setLoreAI(lore);
        if (ld.loadouts.length > 0) {
          setSelectedLoadoutSlot(ld.loadouts[0].slotIndex);
        }
        setRoomId(room.roomId);
        setMatchMode(room.mode);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to initialize Space Pirate's Arena"
          );
        }
      });
    return () => {
      active = false;
    };
  }, [bootRetryNonce]);

  // Re-fetch live config, maps & lore whenever returning from Admin or Map Builder overlay
  useEffect(() => {
    if (refreshNonce <= 0) return;
    let active = true;
    Promise.all([
      fetchSPAConfig(true),
      fetchMaps('arena', true, true),
      fetchSPALoreAI(false, true).catch(() => null),
    ])
      .then(([cfg, maps, lore]) => {
        if (!active) return;
        setConfig(cfg);
        setArenaMaps(maps);
        if (lore) setLoreAI(lore);
      })
      .catch(() => {
        // non-fatal background refresh
      });
    return () => {
      active = false;
    };
  }, [refreshNonce]);

  const {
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
    deploySquad,
  } = useSpacePiratesArenaSocket(roomId, matchMode, player.id);

  // Auto-hide GlobalNavHeader whenever an active match canvas (Countdown / Active / Finished) is running
  useHideGlobalNav(hud.phase !== MatchPhase.Lobby);

  const handleSetMap = useCallback(
    (mapId: number) => {
      setMap(mapId);
      try {
        if (mapId > 0) localStorage.setItem(LAST_MAP_STORAGE_KEY, String(mapId));
      } catch {
        // ignore storage errors
      }
    },
    [setMap]
  );

  // Auto-seat creator into Seat 0 when entering a fresh PvE room
  useEffect(() => {
    if (
      status === 'connected' &&
      roomId &&
      matchMode === 'pve' &&
      hud.phase === MatchPhase.Lobby &&
      !mySeat &&
      autoSeatedRoomRef.current !== roomId &&
      hud.seats.length >= 4 &&
      !hud.seats[0].occupied &&
      hud.seats[0].kind === SeatKind.Human
    ) {
      autoSeatedRoomRef.current = roomId;
      joinSeat(player.id, 0, selectedLoadoutSlot);
    }
  }, [status, roomId, matchMode, hud.phase, hud.seats, mySeat, joinSeat, player.id, selectedLoadoutSlot]);

  // Auto-select default or last-used Arena map in Lobby when room has no map yet
  useEffect(() => {
    if (
      status === 'connected' &&
      roomId &&
      hud.phase === MatchPhase.Lobby &&
      hud.mapId === 0 &&
      arenaMaps.length > 0 &&
      autoMappedRoomRef.current !== roomId &&
      (isHost || !hud.seats.some((s) => s.occupied && s.kind === SeatKind.Human))
    ) {
      autoMappedRoomRef.current = roomId;
      let preferredId = config?.ruleset?.defaultArenaMapId || 0;
      if (!preferredId || !arenaMaps.some((m) => m.id === preferredId)) {
        try {
          const saved = Number(localStorage.getItem(LAST_MAP_STORAGE_KEY) || 0);
          if (saved > 0 && arenaMaps.some((m) => m.id === saved)) {
            preferredId = saved;
          }
        } catch {
          // ignore
        }
      }
      if (!preferredId || !arenaMaps.some((m) => m.id === preferredId)) {
        preferredId = arenaMaps[0].id;
      }
      handleSetMap(preferredId);
    }
  }, [status, roomId, hud.phase, hud.mapId, hud.seats, isHost, arenaMaps, config?.ruleset?.defaultArenaMapId, handleSetMap]);

  // Refresh client-side config snapshot on rematch round transitions so deck costs match reloaded server rules
  useEffect(() => {
    if (hud.roundNumber > 1 && hud.roundNumber !== prevRoundRef.current) {
      prevRoundRef.current = hud.roundNumber;
      fetchSPAConfig(true)
        .then((cfg) => setConfig(cfg))
        .catch(() => {});
    } else if (hud.roundNumber <= 1) {
      prevRoundRef.current = hud.roundNumber;
    }
  }, [hud.roundNumber]);

  // Wire spAudio BGM + phase/countdown/victory SFX
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = hud.phase;

    if (hud.phase === MatchPhase.Active && prev !== MatchPhase.Active) {
      spAudio.startBGM('pit');
    } else if (hud.phase === MatchPhase.Finished && prev !== MatchPhase.Finished) {
      spAudio.stopBGM();
      setMatchMenuOpen(false);
      setConfirmExitMenu(false);
      const iWon = !!(mySeat && hud.winnerSeatIndex === mySeat.seatIndex);
      spAudio.playBossJackpot(iWon);
    } else if (hud.phase === MatchPhase.Lobby && prev !== MatchPhase.Lobby) {
      spAudio.stopBGM();
      setMatchMenuOpen(false);
      setConfirmExitMenu(false);
    }
  }, [hud.phase, hud.winnerSeatIndex, mySeat]);

  useEffect(() => {
    if (hud.phase !== MatchPhase.Countdown) {
      prevCountdownSecRef.current = 0;
      return;
    }
    const sec = Math.ceil(hud.countdownTicks / 60);
    if (sec > 0 && sec !== prevCountdownSecRef.current) {
      prevCountdownSecRef.current = sec;
      spAudio.playBossCountdownTick(sec);
    }
  }, [hud.phase, hud.countdownTicks]);

  useEffect(() => {
    return () => {
      spAudio.stopBGM();
      if (deployPulseTimerRef.current !== null) {
        window.clearTimeout(deployPulseTimerRef.current);
      }
    };
  }, []);

  const handleToggleMatchMenu = useCallback(() => {
    setConfirmExitMenu(false);
    setMatchMenuOpen((prev) => !prev);
  }, []);

  const activeLoadout = useMemo<SPAPlayerLoadout | null>(() => {
    return loadouts.find((l) => l.slotIndex === selectedLoadoutSlot) || starterDefault || null;
  }, [selectedLoadoutSlot, loadouts, starterDefault]);

  const handleCreateRoom = useCallback(
    async (mode: 'pve' | 'pvp') => {
      leaveSeat();
      const created = await createSPARoom(mode);
      autoSeatedRoomRef.current = '';
      autoMappedRoomRef.current = '';
      setRoomId(created.roomId);
      setMatchMode(created.mode);
    },
    [leaveSeat]
  );

  const handleJoinExistingRoom = useCallback(
    (targetRoomId: string, mode: 'pve' | 'pvp') => {
      leaveSeat();
      autoSeatedRoomRef.current = targetRoomId; // let user choose seat in PvP room
      autoMappedRoomRef.current = targetRoomId;
      setRoomId(targetRoomId);
      setMatchMode(mode);
    },
    [leaveSeat]
  );

  const handleDeploySquadWithAudio = useCallback(
    (compId: number) => {
      spAudio.unlock();
      spAudio.playDeployUnit(4, 1);
      setRecentDeploySlot(compId);
      if (deployPulseTimerRef.current !== null) {
        window.clearTimeout(deployPulseTimerRef.current);
      }
      deployPulseTimerRef.current = window.setTimeout(() => {
        deployPulseTimerRef.current = null;
        setRecentDeploySlot(null);
      }, 220);
      deploySquad(compId);
    },
    [deploySquad]
  );

  const handleSelectLoadoutSlot = useCallback(
    (slot: number) => {
      setSelectedLoadoutSlot(slot);
      selectLoadout(slot);
    },
    [selectLoadout]
  );

  const handleLoadoutSaved = useCallback(
    (saved: SPAPlayerLoadout) => {
      setLoadouts((prev) => {
        const next = prev.filter((l) => l.slotIndex !== saved.slotIndex);
        return [...next, saved].sort((a, b) => a.slotIndex - b.slotIndex);
      });
      setSelectedLoadoutSlot(saved.slotIndex);
      selectLoadout(saved.slotIndex);
    },
    [selectLoadout]
  );

  const handleJoinSeat = useCallback(
    (idx: number) => {
      spAudio.unlock();
      spAudio.playSeatJoin();
      joinSeat(player.id, idx, selectedLoadoutSlot);
    },
    [joinSeat, player.id, selectedLoadoutSlot]
  );

  const handleLeaveSeat = useCallback(() => {
    spAudio.playSeatLeave();
    leaveSeat();
  }, [leaveSeat]);

  const handleOpenMapPicker = useCallback(() => setMapPickerOpen(true), []);
  const handleOpenRules = useCallback(() => setRulesModalOpen(true), []);
  const handleCloseRules = useCallback(() => setRulesModalOpen(false), []);

  const handleStartMatch = useCallback(() => {
    spAudio.unlock();
    startMatch();
  }, [startMatch]);

  const handleExitLobbyToMenu = useCallback(() => {
    leaveSeat();
    onExitToMenu();
  }, [leaveSeat, onExitToMenu]);

  const rankedSeats = useMemo<SPASeatSnapshot[]>(() => {
    const active = hud.seats.filter(
      (s) => s.kind !== SeatKind.Closed && (s.occupied || s.eliminated || s.totalHarvested > 0 || s.kills > 0)
    );
    return [...active].sort((a, b) => {
      if (a.seatIndex === hud.winnerSeatIndex) return -1;
      if (b.seatIndex === hud.winnerSeatIndex) return 1;
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      return b.resourceCurrent - a.resourceCurrent || b.totalHarvested - a.totalHarvested;
    });
  }, [hud.seats, hud.winnerSeatIndex]);

  const selectedMap = useMemo(
    () => arenaMaps.find((m) => m.id === hud.mapId) || null,
    [arenaMaps, hud.mapId]
  );

  const rulesPreviewConfig = useMemo(() => {
    if (!config) return null;
    return {
      ruleset: config.ruleset,
      units: config.units,
      resources: config.resources,
    };
  }, [config]);

  if (error) {
    return (
      <div className="h-full w-full bg-[#050811] text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
        <div className="w-full max-w-lg max-h-60 overflow-y-auto px-4 py-3 border border-rose-400/40 bg-rose-950/35 text-rose-200 font-mono text-xs leading-relaxed break-words text-center">
          {error}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setBootRetryNonce((n) => n + 1)}
            className="px-4 py-2 rounded-none bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-200 text-xs font-mono font-bold uppercase cursor-pointer"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={onExitToMenu}
            className="px-4 py-2 rounded-none bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-mono uppercase cursor-pointer"
          >
            Back to Main Menu
          </button>
        </div>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="h-full w-full bg-[#050811] text-cyan-300 font-mono text-sm flex items-center justify-center">
        Loading Space Pirate&apos;s Arena...
      </div>
    );
  }

  if (hud.phase === MatchPhase.Lobby) {
    return (
      <>
        <ArenaLobbyView
          playerId={player.id}
          config={config}
          loadouts={loadouts}
          starterDefault={starterDefault}
          arenaMaps={arenaMaps}
          loreAI={loreAI}
          selectedLoadoutSlot={selectedLoadoutSlot}
          onSelectLoadoutSlot={handleSelectLoadoutSlot}
          onLoadoutSaved={handleLoadoutSaved}
          roomId={roomId}
          matchMode={matchMode}
          status={status}
          hud={hud}
          mySeat={mySeat}
          isHost={isHost}
          onJoinSeat={handleJoinSeat}
          onLeaveSeat={handleLeaveSeat}
          onConfigureSeat={configureSeat}
          onSetMap={handleSetMap}
          onSetSkirmishMode={setSkirmishMode}
          onOpenMapPicker={handleOpenMapPicker}
          onOpenRules={handleOpenRules}
          onOpenAdmin={onOpenAdmin}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinExistingRoom}
          onStartMatch={handleStartMatch}
          onExitToMenu={handleExitLobbyToMenu}
        />

        {mapPickerOpen && (
          <MapPickerModal
            mode="arena"
            initialMapId={hud.mapId}
            subtitle={`Room: ${roomId} · ${matchMode.toUpperCase()} Arena`}
            backLabel="Arena Lobby"
            onBack={() => setMapPickerOpen(false)}
            onLaunch={(pickedMapId) => {
              handleSetMap(pickedMapId);
              setMapPickerOpen(false);
            }}
            onOpenMapBuilder={() => {
              setMapPickerOpen(false);
              onOpenMapBuilder?.();
            }}
          />
        )}

        {rulesModalOpen && (
          <SpacePiratesArenaRulesModal
            open={rulesModalOpen}
            onClose={handleCloseRules}
            config={rulesPreviewConfig}
          />
        )}
      </>
    );
  }

  const winnerSeat = hud.winnerSeatIndex >= 0 ? hud.seats[hud.winnerSeatIndex] : null;
  const countdownSec = Math.ceil(hud.countdownTicks / 60);

  return (
    <div className="fixed inset-0 w-screen h-screen bg-slate-950 overflow-hidden select-none flex flex-col">
      {/* Full-Bleed Playable Arena Canvas (100% unobstructed above the unified bottom bar) */}
      <div className="relative flex-1 min-h-0 w-full">
        <div className="absolute inset-0">
          <ArenaViewport
            latestStateRef={latestStateRef}
            consumeLatestSnapshot={consumeLatestSnapshot}
            resources={config.resources}
            units={config.units}
          />
        </div>

        {/* Playable Arena Overlay */}
        <div className="pointer-events-none absolute inset-0 z-20">
          {/* Non-blocking Live Combat Comms-HUD (top-center) */}
          {hud.phase === MatchPhase.Active && (
            <CommsHudOverlay incomingEvent={latestCommsEvent} topOffsetPx={12} />
          )}

        {/* Countdown Overlay */}
        {hud.phase === MatchPhase.Countdown && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="px-10 py-6 rounded-none bg-[#070b15]/94 border border-cyan-400/70 text-center shadow-[0_0_40px_rgba(34,211,238,0.28)]">
              <div className="text-xs font-mono uppercase tracking-[0.22em] text-cyan-300">
                {hud.roundNumber > 1
                  ? `Rematch · Round ${hud.roundNumber} Launching In`
                  : 'Arena Launching In'}
              </div>
              <div className="font-display text-6xl font-extrabold text-white mt-1 tabular-nums">
                {countdownSec}
              </div>
              {selectedMap && (
                <div className="text-[11px] font-mono text-slate-400 mt-1.5">
                  Sector: <strong className="text-slate-200">{selectedMap.name}</strong>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Finished Victory & In-Place Rematch Overlay */}
        {hud.phase === MatchPhase.Finished && (
          <TooltipProvider delay={150}>
            <div className="pointer-events-auto absolute inset-0 bg-[#03060d]/82 flex items-center justify-center p-4">
              <div className="w-full max-w-2xl bg-[#070c18] border border-white/15 rounded-none p-6 shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col gap-5 animate-menu-in">
                {/* Winner Banner */}
                <div className="text-center border-b border-white/[0.08] pb-4">
                  <div className="inline-flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.2em] text-amber-300">
                    <span>Round {Math.max(1, hud.roundNumber)} Complete</span>
                    <span className="text-slate-600">·</span>
                    <span>
                      {hud.winReason === WinReason.ResourceGoalReached
                        ? 'Capital Victory Goal Reached'
                        : hud.winReason === WinReason.TimeLimitReached
                        ? 'Match Time Limit Reached'
                        : 'Last Commander Standing'}
                    </span>
                  </div>
                  <h2
                    className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wider mt-1"
                    style={{
                      color:
                        hud.winnerSeatIndex >= 0
                          ? ARENA_SEAT_COLORS[hud.winnerSeatIndex]
                          : '#e2e8f0',
                    }}
                  >
                    {winnerSeat ? `${winnerSeat.username} Wins!` : 'Draw Match'}
                  </h2>
                </div>

                {/* Post-Match Scoreboard */}
                <div className="rounded-none overflow-hidden border border-white/[0.1] bg-[#040814]/90">
                  <table className="w-full text-left text-xs border-collapse font-mono">
                    <thead className="bg-white/[0.04] text-[10px] uppercase tracking-wider text-slate-400 border-b border-white/[0.08]">
                      <tr>
                        <th className="px-3 py-2">Commander</th>
                        <th className="px-2 py-2 text-center">Wins</th>
                        <th className="px-2 py-2 text-right">Capital</th>
                        <th className="px-2 py-2 text-right">Harvested</th>
                        <th className="px-2 py-2 text-right">Stolen</th>
                        <th className="px-2 py-2 text-right">K / L</th>
                        <th className="px-3 py-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] tabular-nums">
                      {rankedSeats.map((s) => {
                        const color = ARENA_SEAT_COLORS[s.seatIndex] || '#94a3b8';
                        const isWinner = s.seatIndex === hud.winnerSeatIndex;
                        const isMe = s.kind === SeatKind.Human && s.playerId === player.id;
                        return (
                          <tr
                            key={s.seatIndex}
                            className={isWinner ? 'bg-amber-400/[0.07]' : 'hover:bg-white/[0.02]'}
                          >
                            <td className="px-3 py-2 font-sans font-semibold text-white">
                              <span className="inline-flex items-center gap-2">
                                <span
                                  className="size-2.5 rounded-none shrink-0"
                                  style={{ backgroundColor: color }}
                                />
                                <span className="truncate max-w-[150px]">{s.username}</span>
                                {isMe && (
                                  <Badge
                                    variant="outline"
                                    className="h-4 px-1 py-0 bg-cyan-500/20 border-cyan-400/40 text-cyan-200 text-[9px]"
                                  >
                                    YOU
                                  </Badge>
                                )}
                              </span>
                            </td>
                            <td className="px-2 py-2 text-center font-bold text-amber-300">
                              {s.seriesWins > 0 ? `★ ${s.seriesWins}` : '—'}
                            </td>
                            <td className="px-2 py-2 text-right font-bold text-cyan-300">
                              ${s.resourceCurrent.toLocaleString()}
                            </td>
                            <td className="px-2 py-2 text-right text-emerald-300">
                              ${s.totalHarvested.toLocaleString()}
                            </td>
                            <td className="px-2 py-2 text-right text-amber-200">
                              ${s.totalStolen.toLocaleString()}
                            </td>
                            <td className="px-2 py-2 text-right text-slate-300">
                              {s.kills}/{s.losses}
                            </td>
                            <td className="px-3 py-2 text-right text-[10px] uppercase">
                              {isWinner ? (
                                <Badge
                                  variant="outline"
                                  className="h-4.5 px-1.5 bg-amber-500/15 border-amber-400/45 text-amber-300 text-[9px] font-bold"
                                >
                                  Victor
                                </Badge>
                              ) : s.eliminated ? (
                                <Badge
                                  variant="destructive"
                                  className="h-4.5 px-1.5 text-[9px]"
                                >
                                  {formatElimLabel(s.eliminationReason)}
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="h-4.5 px-1.5 bg-white/[0.03] border-white/10 text-slate-400 text-[9px]"
                                >
                                  Survived
                                </Badge>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Between-Round Quick Tweaks (Loadout & Map without returning to Lobby) */}
                <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-none bg-[#040814]/85 border border-white/[0.08]">
                  {mySeat && (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase text-slate-400">
                        Next Round Loadout:
                      </span>
                      <ToggleGroup
                        multiple={false}
                        spacing={1}
                        value={[String(selectedLoadoutSlot)]}
                        onValueChange={(nextValues) => {
                          if (nextValues.length === 0) return;
                          const slot = Number(nextValues[0]);
                          if (Number.isInteger(slot) && slot >= 1 && slot <= 5) {
                            setSelectedLoadoutSlot(slot);
                            selectLoadout(slot);
                          }
                        }}
                        aria-label="Next Round Loadout Slot"
                        className="gap-1"
                      >
                        {[1, 2, 3, 4, 5].map((slot) => {
                          const saved = loadouts.find((l) => l.slotIndex === slot);
                          return (
                            <Tooltip key={slot}>
                              <TooltipTrigger
                                render={
                                  <ToggleGroupItem
                                    value={String(slot)}
                                    variant="outline"
                                    size="xs"
                                    className="font-mono text-[10px] font-bold px-2 h-6 bg-white/[0.04] border-white/12 text-slate-400 hover:text-white data-pressed:bg-cyan-500/25 data-pressed:border-cyan-400 data-pressed:text-cyan-200"
                                  />
                                }
                              >
                                0{slot}
                                {saved ? '●' : ''}
                              </TooltipTrigger>
                              <TooltipContent side="top" className="font-mono text-[10px]">
                                {saved ? saved.name : `Slot 0${slot} (Starter Default)`}
                              </TooltipContent>
                            </Tooltip>
                          );
                        })}
                      </ToggleGroup>
                    </div>
                  )}

                  <div className="flex items-center gap-2 ml-auto">
                    <span className="text-[10px] font-mono text-slate-400">
                      Map:{' '}
                      <strong className="text-cyan-300">
                        {selectedMap ? selectedMap.name : `Sector #${hud.mapId || 'Default'}`}
                      </strong>
                    </span>
                    {isHost && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setMapPickerOpen(true)}
                        className="bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/40 text-cyan-200 hover:text-cyan-100 font-mono text-[10px] font-bold uppercase cursor-pointer"
                      >
                        <MapIcon className="size-3" />
                        <span>Swap Map</span>
                      </Button>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {!isHost ? (
                    <div className="text-xs font-mono text-cyan-300/90 flex items-center gap-2">
                      <span className="size-2 rounded-none bg-cyan-400 animate-pulse" />
                      <span>
                        Waiting for Host to start Round {Math.max(1, hud.roundNumber) + 1} or return
                        to lobby...
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {hud.allowInstantRematch && (
                        <Button
                          type="button"
                          size="lg"
                          onClick={() => {
                            spAudio.unlock();
                            rematch();
                          }}
                          className="h-10 px-6 bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 font-display text-sm font-extrabold uppercase tracking-[0.12em] shadow-[0_8px_28px_rgba(52,211,153,0.3)] cursor-pointer"
                        >
                          <RotateCcw className="size-3.5" />
                          <span>Rematch · Round {Math.max(1, hud.roundNumber) + 1}</span>
                        </Button>
                      )}

                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={resetMatch}
                        className="h-10 px-4 bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/45 text-amber-200 hover:text-amber-100 font-display text-sm font-bold uppercase tracking-wider cursor-pointer"
                      >
                        Return to Lobby
                      </Button>
                    </div>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => {
                      leaveSeat();
                      onExitToMenu();
                    }}
                    className="h-10 px-4 bg-white/[0.07] hover:bg-white/[0.14] border-white/15 text-slate-200 hover:text-white font-display text-sm font-bold uppercase tracking-wider cursor-pointer ml-auto"
                  >
                    Main Menu
                  </Button>
                </div>
              </div>
            </div>
          </TooltipProvider>
        )}

        {/* In-Match Tactical Command Menu (<Dialog>) */}
        <Dialog
          open={
            matchMenuOpen &&
            !rulesModalOpen &&
            (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown)
          }
          onOpenChange={(open) => {
            setMatchMenuOpen(open);
            if (!open) {
              setConfirmExitMenu(false);
            }
          }}
        >
          <DialogContent className="max-w-md border-white/15 bg-[#070c18] p-6 gap-4">
            <DialogHeader className="border-b border-white/[0.08] pb-3 pr-8">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                Room {hud.roomId} · Round {Math.max(1, hud.roundNumber)}
              </DialogDescription>
              <DialogTitle className="font-display text-xl font-bold uppercase tracking-wider text-white">
                Tactical Command Menu
              </DialogTitle>
            </DialogHeader>

            {/* Audio & Comms Quick Controls */}
            <div className="p-3.5 rounded-none bg-[#040814]/85 border border-white/[0.08] flex flex-col gap-3 text-xs font-mono">
              <div className="flex items-center justify-between gap-3">
                <Label
                  htmlFor="spa-pause-dialogue"
                  className="text-slate-300 uppercase text-[10px] tracking-wider cursor-pointer"
                >
                  Match Dialogue
                </Label>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase text-slate-400">
                    {matchDialogueEnabled ? 'On' : 'Off'}
                  </span>
                  <Switch
                    id="spa-pause-dialogue"
                    checked={matchDialogueEnabled}
                    onCheckedChange={(checked) => setSetting('matchDialogueEnabled', checked)}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <Label
                  htmlFor="spa-pause-audio"
                  className="text-slate-300 uppercase text-[10px] tracking-wider cursor-pointer"
                >
                  Master Audio
                </Label>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] uppercase ${
                      audioMuted ? 'text-rose-300' : 'text-emerald-300'
                    }`}
                  >
                    {audioMuted ? 'Muted' : 'Active'}
                  </span>
                  <Switch
                    id="spa-pause-audio"
                    checked={!audioMuted}
                    onCheckedChange={(checked) => setSetting('audioMuted', !checked)}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/[0.06]">
                <Label className="text-[10px] uppercase text-slate-400 w-9 shrink-0">SFX</Label>
                <Slider
                  aria-label="SFX Volume"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(sfxVolume * 100)}
                  onValueChange={(val) => {
                    const pct = Array.isArray(val) ? val[0] : val;
                    setSetting('sfxVolume', Math.max(0, Math.min(1, pct / 100)));
                  }}
                  className="flex-1"
                />
                <span className="w-9 text-right text-[10px] text-slate-200 tabular-nums shrink-0">
                  {Math.round(sfxVolume * 100)}%
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <Label className="text-[10px] uppercase text-slate-400 w-9 shrink-0">BGM</Label>
                <Slider
                  aria-label="BGM Volume"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(musicVolume * 100)}
                  onValueChange={(val) => {
                    const pct = Array.isArray(val) ? val[0] : val;
                    setSetting('musicVolume', Math.max(0, Math.min(1, pct / 100)));
                  }}
                  className="flex-1"
                />
                <span className="w-9 text-right text-[10px] text-slate-200 tabular-nums shrink-0">
                  {Math.round(musicVolume * 100)}%
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                size="lg"
                onClick={() => setMatchMenuOpen(false)}
                className="w-full h-10 bg-gradient-to-r from-cyan-400 to-sky-400 hover:brightness-110 text-slate-950 font-display text-sm font-bold uppercase tracking-wider cursor-pointer"
              >
                Resume Match
              </Button>

              {isHost && matchMode === 'pve' && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setMatchMenuOpen(false);
                    rematch();
                  }}
                  className="w-full h-9 bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200 hover:text-emerald-100 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Restart Match (Instant Rematch)</span>
                </Button>
              )}

              {isHost && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setMatchMenuOpen(false);
                    resetMatch();
                  }}
                  className="w-full h-9 bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/45 text-amber-200 hover:text-amber-100 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  Return Room to Lobby
                </Button>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRulesModalOpen(true)}
                  className="h-9 bg-white/[0.05] hover:bg-white/[0.1] border-white/12 text-slate-200 hover:text-white font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  <BookOpen className="size-3.5" />
                  <span>Field Manual</span>
                </Button>
                {onOpenSettings && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setMatchMenuOpen(false);
                      onOpenSettings();
                    }}
                    className="h-9 bg-white/[0.05] hover:bg-white/[0.1] border-white/12 text-slate-200 hover:text-white font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                  >
                    <SlidersHorizontal className="size-3.5" />
                    <span>Engine</span>
                  </Button>
                )}
              </div>

              {!confirmExitMenu ? (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => setConfirmExitMenu(true)}
                  className="w-full h-9 border border-rose-400/35 bg-rose-500/12 hover:bg-rose-500/22 text-rose-200 font-display text-xs font-bold uppercase tracking-wider cursor-pointer mt-1"
                >
                  <LogOut className="size-3.5" />
                  <span>Leave Match &amp; Exit to Main Menu</span>
                </Button>
              ) : (
                <div className="p-2.5 rounded-none bg-rose-500/15 border border-rose-400/50 flex items-center justify-between gap-2 mt-1">
                  <span className="text-[11px] font-mono text-rose-200">
                    Forfeit seat &amp; exit?
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => setConfirmExitMenu(false)}
                      className="bg-white/10 hover:bg-white/15 border-white/15 text-[10px] font-mono text-slate-200 cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      onClick={() => {
                        leaveSeat();
                        onExitToMenu();
                      }}
                      className="bg-rose-500 hover:bg-rose-400 text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
                    >
                      Confirm Exit
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
        </div>

        {onOpenAdmin && hud.phase === MatchPhase.Finished && (
          <TooltipProvider delay={150}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onOpenAdmin}
                    className="absolute top-3 right-3 z-40 bg-amber-500/18 hover:bg-amber-500/28 border-amber-400/50 text-amber-200 hover:text-amber-100 text-xs font-mono font-bold uppercase cursor-pointer"
                  />
                }
              >
                <Crown className="size-3.5" />
                <span>Live Balance</span>
              </TooltipTrigger>
              <TooltipContent side="left" className="font-mono text-[10px]">
                Quick-tweak DB balance before triggering Rematch
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>

      {/* Dedicated Match Hotkeys Controller (auto-unmounts when returning to ArenaLobbyView) */}
      <ArenaHotkeys
        status={status}
        hud={hud}
        mySeat={mySeat}
        latestStateRef={latestStateRef}
        config={config}
        activeLoadout={activeLoadout}
        isPaused={matchMenuOpen}
        isModalOpen={rulesModalOpen || mapPickerOpen}
        isLobbyOpen={false}
        showFlagshipNav={hud.skirmishMode === SkirmishMode.FlagshipBattle}
        onSelectFlagshipNav={setFlagshipNav}
        onDeploySquad={handleDeploySquadWithAudio}
        onToggleMenu={handleToggleMatchMenu}
        escapeManagedByDialog
      />

      {/* Unified Bottom Strip: Command Card (Left) | Active Seat Cards (Center) | Utility Cluster (Right) */}
      <ArenaBottomBar
        status={status}
        hud={hud}
        myPlayerId={player.id}
        mySeat={mySeat}
        config={config}
        activeLoadout={activeLoadout}
        showFlagshipNav={hud.skirmishMode === SkirmishMode.FlagshipBattle}
        flagshipNavMode={mySeat?.flagshipNavMode ?? FlagshipNavMode.Hold}
        onSelectFlagshipNav={setFlagshipNav}
        onDeploySquad={handleDeploySquadWithAudio}
        recentDeploySlot={recentDeploySlot}
        onOpenRules={() => setRulesModalOpen(true)}
        onOpenMenu={() => {
          setConfirmExitMenu(false);
          setMatchMenuOpen(true);
        }}
      />

      {/* Host Map Picker during Finished screen */}
      {mapPickerOpen && (
        <MapPickerModal
          mode="arena"
          initialMapId={hud.mapId}
          subtitle={`Next Rematch Sector · Room ${roomId}`}
          backLabel="Victory Screen"
          onBack={() => setMapPickerOpen(false)}
          onLaunch={(pickedMapId) => {
            handleSetMap(pickedMapId);
            setMapPickerOpen(false);
          }}
          onOpenMapBuilder={() => {
            setMapPickerOpen(false);
            onOpenMapBuilder?.();
          }}
        />
      )}

      <SpacePiratesArenaRulesModal
        open={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
        config={rulesPreviewConfig}
      />
    </div>
  );
};
