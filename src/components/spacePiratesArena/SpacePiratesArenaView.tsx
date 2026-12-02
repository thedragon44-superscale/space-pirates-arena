// src/components/spacePiratesArena/SpacePiratesArenaView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { spAudio } from '../../audio/spacePiratesAudio';
import { useSettingsStore } from '../../config/settingsStore';
import { useSpacePiratesArenaSocket } from '../../hooks/useSpacePiratesArenaSocket';
import {
  EliminationReason,
  MatchPhase,
  SPASeatSnapshot,
  SeatKind,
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
  IconBook,
  IconClose,
  IconCrown,
  IconMap,
  IconRefresh,
  IconSliders,
} from '../common/TacticalIcons';
import { ArenaDeployDeck } from './ArenaDeployDeck';
import { ArenaLobbyView } from './ArenaLobbyView';
import { ArenaSeatsHUD } from './ArenaSeatsHUD';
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
  const [error, setError] = useState<string | null>(null);

  const [roomId, setRoomId] = useState<string>('');
  const [matchMode, setMatchMode] = useState<'pve' | 'pvp'>('pve');
  const [deckHeight, setDeckHeight] = useState<number>(152);
  const deckWrapRef = useRef<HTMLDivElement | null>(null);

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
    Promise.all([
      fetchSPAConfig(),
      fetchSPALoadouts(),
      createSPARoom('pve'),
      fetchMaps('arena'),
      fetchSPALoreAI(false).catch(() => null),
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
  }, []);

  // Re-fetch live config, maps & lore whenever returning from Admin or Map Builder overlay
  useEffect(() => {
    if (refreshNonce <= 0) return;
    let active = true;
    Promise.all([
      fetchSPAConfig(),
      fetchMaps('arena'),
      fetchSPALoreAI(false).catch(() => null),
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
    selectLoadout,
    startMatch,
    resetMatch,
    rematch,
    deployUnit,
    deploySquad,
  } = useSpacePiratesArenaSocket(roomId, matchMode, player.id);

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
      fetchSPAConfig()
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
    };
  }, []);

  // Esc toggles the in-match menu during Countdown / Active
  useEffect(() => {
    if (hud.phase !== MatchPhase.Active && hud.phase !== MatchPhase.Countdown) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (rulesModalOpen) {
        setRulesModalOpen(false);
        return;
      }
      setConfirmExitMenu(false);
      setMatchMenuOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.phase, rulesModalOpen]);

  useEffect(() => {
    const el = deckWrapRef.current;
    if (!el) return;
    const sync = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setDeckHeight(h);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hud.phase]);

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

  const handleDeployUnitWithAudio = useCallback(
    (unitClass: string) => {
      spAudio.unlock();
      const wt = config?.units[unitClass]?.weightClass ?? 2;
      spAudio.playDeployUnit(wt, 1);
      deployUnit(unitClass);
    },
    [config?.units, deployUnit]
  );

  const handleDeploySquadWithAudio = useCallback(
    (compId: number) => {
      spAudio.unlock();
      spAudio.playDeployUnit(4, 1);
      deploySquad(compId);
    },
    [deploySquad]
  );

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
      <div className="fixed inset-0 bg-[#050811] text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-rose-300 font-mono text-sm">{error}</div>
        <button
          type="button"
          onClick={onExitToMenu}
          className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-mono uppercase cursor-pointer"
        >
          Back to Main Menu
        </button>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="fixed inset-0 bg-[#050811] text-cyan-300 font-mono text-sm flex items-center justify-center">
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
          onSelectLoadoutSlot={(slot) => {
            setSelectedLoadoutSlot(slot);
            selectLoadout(slot);
          }}
          onLoadoutSaved={(saved) => {
            setLoadouts((prev) => {
              const next = prev.filter((l) => l.slotIndex !== saved.slotIndex);
              return [...next, saved].sort((a, b) => a.slotIndex - b.slotIndex);
            });
            setSelectedLoadoutSlot(saved.slotIndex);
            selectLoadout(saved.slotIndex);
          }}
          roomId={roomId}
          matchMode={matchMode}
          status={status}
          hud={hud}
          mySeat={mySeat}
          isHost={isHost}
          onJoinSeat={(idx) => {
            spAudio.unlock();
            spAudio.playSeatJoin();
            joinSeat(player.id, idx, selectedLoadoutSlot);
          }}
          onLeaveSeat={() => {
            spAudio.playSeatLeave();
            leaveSeat();
          }}
          onConfigureSeat={configureSeat}
          onSetMap={handleSetMap}
          onOpenMapPicker={() => setMapPickerOpen(true)}
          onOpenRules={() => setRulesModalOpen(true)}
          onOpenAdmin={onOpenAdmin}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinExistingRoom}
          onStartMatch={() => {
            spAudio.unlock();
            startMatch();
          }}
          onExitToMenu={() => {
            leaveSeat();
            onExitToMenu();
          }}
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

        <SpacePiratesArenaRulesModal
          open={rulesModalOpen}
          onClose={() => setRulesModalOpen(false)}
          config={rulesPreviewConfig}
        />
      </>
    );
  }

  const winnerSeat = hud.winnerSeatIndex >= 0 ? hud.seats[hud.winnerSeatIndex] : null;
  const countdownSec = Math.ceil(hud.countdownTicks / 60);

  return (
    <div className="fixed inset-0 w-screen h-screen bg-slate-950 overflow-hidden select-none">
      <div className="absolute inset-0">
        <ArenaViewport
          latestStateRef={latestStateRef}
          consumeLatestSnapshot={consumeLatestSnapshot}
          resources={config.resources}
          bottomInsetPx={deckHeight}
        />
      </div>

      {/* Playable Arena Overlay */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-20"
        style={{ bottom: deckHeight }}
      >
        <ArenaSeatsHUD
          seats={hud.seats}
          myPlayerId={player.id}
          maxActiveUnitsPerSeat={hud.maxActiveUnitsPerSeat}
        />

        {/* Non-blocking Live Combat Comms-HUD (top-center dedicated slot, clear of all HUD panels & squad dock) */}
        {hud.phase === MatchPhase.Active && (
          <CommsHudOverlay incomingEvent={latestCommsEvent} topOffsetPx={12} />
        )}

        {/* Countdown Overlay */}
        {hud.phase === MatchPhase.Countdown && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="px-10 py-6 rounded-3xl bg-[#070b15]/88 backdrop-blur-md border-2 border-cyan-400/70 text-center shadow-[0_0_50px_rgba(34,211,238,0.35)]">
              <div className="text-xs font-mono uppercase tracking-[0.22em] text-cyan-300">
                {hud.roundNumber > 1
                  ? `Rematch · Round ${hud.roundNumber} Launching In`
                  : 'Arena Launching In'}
              </div>
              <div className="font-display text-6xl font-extrabold text-white mt-1">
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
          <div className="pointer-events-auto absolute inset-0 bg-[#03060d]/78 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-2xl glass-panel-elevated tactical-corners rounded-2xl p-6 shadow-2xl flex flex-col gap-5 animate-menu-in">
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
              <div className="rounded-xl overflow-hidden border border-white/[0.08] bg-[#040814]/75">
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
                  <tbody className="divide-y divide-white/[0.05]">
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
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: color }}
                              />
                              <span className="truncate max-w-[150px]">{s.username}</span>
                              {isMe && (
                                <span className="px-1 rounded bg-cyan-500/20 text-cyan-200 text-[9px] font-mono">
                                  YOU
                                </span>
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
                              <span className="text-amber-300 font-bold">Victor</span>
                            ) : s.eliminated ? (
                              <span className="text-rose-300">
                                {formatElimLabel(s.eliminationReason)}
                              </span>
                            ) : (
                              <span className="text-slate-400">Survived</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Between-Round Quick Tweaks (Loadout & Map without returning to Lobby) */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#040814]/65 border border-white/[0.07]">
                {mySeat && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono uppercase text-slate-400 mr-1">
                      Next Round Loadout:
                    </span>
                    {[1, 2, 3, 4, 5].map((slot) => {
                      const saved = loadouts.find((l) => l.slotIndex === slot);
                      const active = selectedLoadoutSlot === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          title={saved ? saved.name : `Slot 0${slot} (Starter Default)`}
                          onClick={() => {
                            setSelectedLoadoutSlot(slot);
                            selectLoadout(slot);
                          }}
                          className={`px-2 py-1 rounded text-[10px] font-mono font-bold border transition cursor-pointer ${
                            active
                              ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                              : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                          }`}
                        >
                          0{slot}
                          {saved ? '●' : ''}
                        </button>
                      );
                    })}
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
                    <button
                      type="button"
                      onClick={() => setMapPickerOpen(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono font-bold uppercase cursor-pointer transition"
                    >
                      <IconMap size={11} />
                      <span>Swap Map</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {!isHost ? (
                  <div className="text-xs font-mono text-cyan-300/90 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                    <span>Waiting for Host to start Round {Math.max(1, hud.roundNumber) + 1} or return to lobby...</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2.5">
                    {hud.allowInstantRematch && (
                      <button
                        type="button"
                        onClick={() => {
                          spAudio.unlock();
                          rematch();
                        }}
                        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 font-display text-sm font-extrabold uppercase tracking-[0.12em] shadow-[0_8px_28px_rgba(52,211,153,0.3)] cursor-pointer transition"
                      >
                        <IconRefresh size={14} />
                        <span>Rematch · Round {Math.max(1, hud.roundNumber) + 1}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={resetMatch}
                      className="px-4 py-2.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/45 text-amber-200 font-display text-sm font-bold uppercase tracking-wider cursor-pointer transition"
                    >
                      Return to Lobby
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    leaveSeat();
                    onExitToMenu();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 text-slate-200 font-display text-sm font-bold uppercase tracking-wider cursor-pointer transition ml-auto"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* In-Match Esc Menu Overlay */}
        {matchMenuOpen &&
          (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) && (
            <div
              onClick={() => {
                setMatchMenuOpen(false);
                setConfirmExitMenu(false);
              }}
              className="pointer-events-auto absolute inset-0 bg-[#03060d]/72 backdrop-blur-sm flex items-center justify-center p-4 z-40"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md glass-panel-elevated tactical-corners rounded-2xl p-6 flex flex-col gap-4 animate-menu-in"
              >
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                      Room {hud.roomId} · Round {Math.max(1, hud.roundNumber)}
                    </div>
                    <h3 className="font-display text-xl font-bold uppercase tracking-wider text-white">
                      Tactical Command Menu
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMatchMenuOpen(false)}
                    className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-slate-300 cursor-pointer"
                  >
                    <IconClose size={14} />
                  </button>
                </div>

                {/* Audio & Comms Quick Controls */}
                <div className="p-3 rounded-xl bg-[#040814]/70 border border-white/[0.07] flex flex-col gap-2 text-xs font-mono">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 uppercase text-[10px]">Match Dialogue</span>
                    <button
                      type="button"
                      onClick={() => setSetting('matchDialogueEnabled', !matchDialogueEnabled)}
                      className={`px-2.5 py-0.5 rounded border text-[10px] uppercase cursor-pointer ${
                        matchDialogueEnabled
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                          : 'bg-slate-800 border-white/15 text-slate-400'
                      }`}
                    >
                      {matchDialogueEnabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 uppercase text-[10px]">Audio</span>
                    <button
                      type="button"
                      onClick={() => setSetting('audioMuted', !audioMuted)}
                      className={`px-2.5 py-0.5 rounded border text-[10px] uppercase cursor-pointer ${
                        audioMuted
                          ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                          : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                      }`}
                    >
                      {audioMuted ? 'Muted' : 'Active'}
                    </button>
                  </div>
                  <label className="flex items-center justify-between gap-3 text-[10px] text-slate-400">
                    <span>SFX</span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={sfxVolume}
                      onChange={(e) => setSetting('sfxVolume', Number(e.target.value))}
                      className="flex-1 accent-cyan-400"
                    />
                    <span className="w-8 text-right text-slate-200">
                      {Math.round(sfxVolume * 100)}%
                    </span>
                  </label>
                  <label className="flex items-center justify-between gap-3 text-[10px] text-slate-400">
                    <span>BGM</span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={musicVolume}
                      onChange={(e) => setSetting('musicVolume', Number(e.target.value))}
                      className="flex-1 accent-emerald-400"
                    />
                    <span className="w-8 text-right text-slate-200">
                      {Math.round(musicVolume * 100)}%
                    </span>
                  </label>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setMatchMenuOpen(false)}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 font-display text-sm font-bold uppercase tracking-wider cursor-pointer"
                  >
                    Resume Match
                  </button>

                  {isHost && matchMode === 'pve' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMatchMenuOpen(false);
                        rematch();
                      }}
                      className="w-full py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-emerald-200 font-display text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                    >
                      <IconRefresh size={12} />
                      <span>Restart Match (Instant Rematch)</span>
                    </button>
                  )}

                  {isHost && (
                    <button
                      type="button"
                      onClick={() => {
                        setMatchMenuOpen(false);
                        resetMatch();
                      }}
                      className="w-full py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-display text-xs font-bold uppercase tracking-wider cursor-pointer transition"
                    >
                      Return Room to Lobby
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRulesModalOpen(true)}
                      className="py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 font-display text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <IconBook size={12} />
                      <span>Field Manual</span>
                    </button>
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          setMatchMenuOpen(false);
                          onOpenSettings();
                        }}
                        className="py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 font-display text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <IconSliders size={12} />
                        <span>Engine</span>
                      </button>
                    )}
                  </div>

                  {!confirmExitMenu ? (
                    <button
                      type="button"
                      onClick={() => setConfirmExitMenu(true)}
                      className="w-full py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/35 text-rose-200 font-display text-xs font-bold uppercase tracking-wider cursor-pointer transition mt-1"
                    >
                      Leave Match &amp; Exit to Main Menu
                    </button>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/50 flex items-center justify-between gap-2 mt-1">
                      <span className="text-[11px] font-mono text-rose-200">
                        Forfeit seat &amp; exit?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmExitMenu(false)}
                          className="px-2.5 py-1 rounded bg-white/10 text-[10px] font-mono text-slate-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            leaveSeat();
                            onExitToMenu();
                          }}
                          className="px-3 py-1 rounded bg-rose-500 text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
                        >
                          Confirm Exit
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
      </div>

      {/* Bottom Command Deck */}
      <div ref={deckWrapRef} className="absolute inset-x-0 bottom-0 z-30">
        <ArenaDeployDeck
          status={status}
          hud={hud}
          mySeat={mySeat}
          config={config}
          activeLoadout={activeLoadout}
          onDeployUnit={handleDeployUnitWithAudio}
          onDeploySquad={handleDeploySquadWithAudio}
          onOpenRules={() => setRulesModalOpen(true)}
          onOpenMenu={() => {
            setConfirmExitMenu(false);
            setMatchMenuOpen(true);
          }}
        />
      </div>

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

      {onOpenAdmin && hud.phase === MatchPhase.Finished && (
        <button
          type="button"
          onClick={onOpenAdmin}
          title="Quick-tweak DB balance before triggering Rematch"
          className="fixed top-4 right-4 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/50 text-amber-200 text-xs font-mono font-bold uppercase cursor-pointer transition"
        >
          <IconCrown size={12} />
          <span>Live Balance</span>
        </button>
      )}
    </div>
  );
};
