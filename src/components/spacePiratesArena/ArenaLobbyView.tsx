// src/components/spacePiratesArena/ArenaLobbyView.tsx
// Thin modular layout orchestrator for the Space Pirate's Arena Lobby.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  MessageSquare,
  MessageSquareOff,
  RefreshCw,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useSettingsStore } from '../../config/settingsStore';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  AIDifficulty,
  SPASeatSnapshot,
  SeatKind,
  SkirmishMode,
} from '../../parsers/spacePiratesArenaCodec';
import { MapDefinition } from '../../services/mapService';
import {
  LoreAISnapshot,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPARoomSummary,
  fetchSPARooms,
} from '../../services/spaService';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ArenaDockingCard } from './ArenaDockingCard';
import { ArenaMapModeCard, getMapModeCompatibility } from './ArenaMapModeCard';
import { ArenaSeatRosterCard } from './ArenaSeatRosterCard';

export interface ArenaLobbyViewProps {
  playerId: number;
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  starterDefault?: SPAPlayerLoadout | null;
  arenaMaps: MapDefinition[];
  loreAI: LoreAISnapshot | null;
  selectedLoadoutSlot: number;
  onSelectLoadoutSlot: (slot: number) => void;
  onLoadoutSaved: (saved: SPAPlayerLoadout) => void;
  roomId: string;
  matchMode: 'pve' | 'pvp';
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  isHost: boolean;
  onJoinSeat: (seatIndex: number) => void;
  onLeaveSeat: () => void;
  onConfigureSeat: (
    seatIndex: number,
    kind: SeatKind,
    difficulty?: AIDifficulty,
    presetKey?: string,
    aiCommanderId?: number,
    characterId?: number
  ) => void;
  onSetMap?: (mapId: number) => void;
  onSetSkirmishMode?: (mode: SkirmishMode) => void;
  onOpenMapPicker?: () => void;
  onOpenRules?: () => void;
  onOpenAdmin?: () => void;
  onCreateRoom?: (mode: 'pve' | 'pvp') => Promise<void>;
  onJoinRoom?: (roomId: string, mode: 'pve' | 'pvp') => void;
  onStartMatch: () => void;
  onExitToMenu?: () => void;
}

export const ArenaLobbyView: React.FC<ArenaLobbyViewProps> = ({
  playerId,
  config,
  loadouts,
  starterDefault,
  arenaMaps,
  loreAI,
  selectedLoadoutSlot,
  onSelectLoadoutSlot,
  onLoadoutSaved,
  roomId,
  matchMode,
  status,
  hud,
  mySeat,
  isHost,
  onJoinSeat,
  onLeaveSeat,
  onConfigureSeat,
  onSetSkirmishMode,
  onOpenMapPicker,
  onOpenRules,
  onCreateRoom,
  onJoinRoom,
  onStartMatch,
}) => {
  const [roomBrowserOpen, setRoomBrowserOpen] = useState<boolean>(false);
  const [openRooms, setOpenRooms] = useState<SPARoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState<boolean>(false);
  const [roomBusy, setRoomBusy] = useState<boolean>(false);

  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const loadOpenRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const list = await fetchSPARooms();
      setOpenRooms(list);
    } catch {
      setOpenRooms([]);
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (!roomBrowserOpen) return;
    loadOpenRooms();
  }, [roomBrowserOpen, loadOpenRooms]);

  const selectedMap = useMemo(
    () => arenaMaps.find((m) => m.id === hud.mapId) || null,
    [arenaMaps, hud.mapId]
  );

  // Map-driven seat slots only
  const mapSeats = useMemo(
    () => hud.seats.filter((s) => Boolean(s) && s.anchorAvailable),
    [hud.seats]
  );

  const mapCompat = useMemo(
    () => getMapModeCompatibility(selectedMap, hud.skirmishMode),
    [selectedMap, hud.skirmishMode]
  );

  const readySeatCount = mapSeats.filter(
    (s) => s.occupied && (s.kind !== SeatKind.AI || s.aiCommanderId > 0)
  ).length;
  const hasUnassignedAI = mapSeats.some(
    (s) => s.kind === SeatKind.AI && s.aiCommanderId <= 0
  );
  const hasAnyHumanSeated = mapSeats.some(
    (s) => s.occupied && s.kind === SeatKind.Human
  );
  const isAllBotLobby = !hasAnyHumanSeated && readySeatCount > 0;
  const canManageSeats = isHost || !hasAnyHumanSeated;
  const minPlayers = Math.max(1, config.ruleset.minPlayersToStart || 2);

  const canStart =
    canManageSeats &&
    mapCompat.compatible &&
    !hasUnassignedAI &&
    readySeatCount >= minPlayers &&
    status === 'connected';

  const startBlockers = useMemo<string[]>(() => {
    const reasons: string[] = [];
    if (status !== 'connected') reasons.push('Connecting to Arena server');
    if (!canManageSeats) reasons.push('Waiting for Host');
    if (!mapCompat.compatible && mapCompat.reason) reasons.push(mapCompat.reason);
    if (hasUnassignedAI) reasons.push('Assign a Soldier to every active slot');
    if (readySeatCount < minPlayers) {
      reasons.push(
        `Need at least ${minPlayers} ready Soldiers (${readySeatCount}/${minPlayers})`
      );
    }
    return reasons;
  }, [status, canManageSeats, mapCompat, hasUnassignedAI, readySeatCount, minPlayers]);

  const isMapIncompatBlocker = Boolean(selectedMap && !mapCompat.compatible);
  const launchLabel = !canManageSeats
    ? 'Waiting for Host...'
    : isAllBotLobby
    ? 'Launch Spectate Match'
    : 'Launch Arena Match';

  const statusDotClass =
    status === 'connected'
      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
      : status === 'connecting'
      ? 'bg-amber-400 animate-pulse'
      : 'bg-rose-400';

  const launchButton = (
    <Button
      type="button"
      size="lg"
      disabled={!canStart}
      onClick={onStartMatch}
      className="h-9 px-6 bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 disabled:opacity-35 text-slate-950 font-display text-sm font-extrabold uppercase tracking-[0.14em] cursor-pointer shrink-0"
    >
      {launchLabel}
    </Button>
  );

  return (
    <TooltipProvider delay={150}>
      <div className="h-full w-full bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
        {/* Slim Room Utility Sub-Bar */}
        <div className="shrink-0 h-10 px-4 sm:px-5 bg-[#070b15]/92 border-b border-white/[0.08] flex items-center justify-between gap-3">
          {/* Left: Room Code, Match Mode Badge & Connection Dot */}
          <div className="flex items-center gap-2 min-w-0">
            <Tooltip>
              <TooltipTrigger
                render={
                  <span
                    className={`size-2 rounded-full shrink-0 ${statusDotClass}`}
                    aria-label={`Connection status: ${status}`}
                  />
                }
              />
              <TooltipContent side="bottom" className="font-mono text-[10px] uppercase">
                Arena Link: {status}
              </TooltipContent>
            </Tooltip>

            <span className="font-display text-sm font-bold uppercase tracking-wider text-white truncate">
              {roomId || 'Connecting...'}
            </span>

            <Badge
              variant="outline"
              className={
                matchMode === 'pvp'
                  ? 'h-4.5 px-1.5 bg-emerald-500/15 border-emerald-400/45 text-emerald-200 text-[9px] font-mono font-bold uppercase shrink-0'
                  : 'h-4.5 px-1.5 bg-cyan-500/15 border-cyan-400/40 text-cyan-200 text-[9px] font-mono font-bold uppercase shrink-0'
              }
            >
              {matchMode.toUpperCase()}
            </Badge>
          </div>

          {/* Right: Rooms Browser, Field Manual & Comms / Audio Icon Toggles */}
          <div className="flex items-center gap-1.5 shrink-0">
            {(onCreateRoom || onJoinRoom) && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setRoomBrowserOpen(true)}
                className="h-7 px-2.5 bg-emerald-500/14 hover:bg-emerald-500/24 border-emerald-400/40 text-emerald-200 hover:text-emerald-100 font-semibold uppercase cursor-pointer"
              >
                <Users className="size-3.5" />
                <span>Rooms</span>
              </Button>
            )}

            {onOpenRules && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onOpenRules}
                className="h-7 px-2.5 bg-cyan-500/12 hover:bg-cyan-500/24 border-cyan-400/35 text-cyan-200 hover:text-cyan-100 font-semibold uppercase cursor-pointer"
              >
                <BookOpen className="size-3.5" />
                <span className="hidden sm:inline">Field Manual</span>
              </Button>
            )}

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-xs"
                    aria-label={
                      matchDialogueEnabled
                        ? 'Disable Mid-Battle Comms Dialogue'
                        : 'Enable Mid-Battle Comms Dialogue'
                    }
                    onClick={() =>
                      setSetting('matchDialogueEnabled', !matchDialogueEnabled)
                    }
                    className={
                      matchDialogueEnabled
                        ? 'size-7 bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200 hover:text-emerald-100 cursor-pointer'
                        : 'size-7 bg-white/[0.04] hover:bg-white/[0.09] border-white/15 text-slate-400 hover:text-slate-200 cursor-pointer'
                    }
                  />
                }
              >
                {matchDialogueEnabled ? (
                  <MessageSquare className="size-3.5" />
                ) : (
                  <MessageSquareOff className="size-3.5" />
                )}
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                {matchDialogueEnabled
                  ? 'Comms Dialogue: ON — Click to mute'
                  : 'Comms Dialogue: OFF — Click to enable'}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-xs"
                    aria-label={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
                    onClick={() => setSetting('audioMuted', !audioMuted)}
                    className={
                      audioMuted
                        ? 'size-7 bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/45 text-rose-200 hover:text-rose-100 cursor-pointer'
                        : 'size-7 bg-white/[0.05] hover:bg-white/[0.12] border-white/15 text-slate-200 cursor-pointer'
                    }
                  />
                }
              >
                {audioMuted ? (
                  <VolumeX className="size-3.5" />
                ) : (
                  <Volume2 className="size-3.5" />
                )}
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                {audioMuted ? 'Audio: MUTED — Click to unmute' : 'Audio: ON — Click to mute'}
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Two-Column Modular Card Workspace */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Column: Map & Mode Card + Seat Roster Card */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              <ArenaMapModeCard
                selectedMap={selectedMap}
                skirmishMode={hud.skirmishMode}
                mapSeatCount={mapSeats.length}
                canManageSeats={canManageSeats}
                onSetSkirmishMode={onSetSkirmishMode}
                onOpenMapPicker={onOpenMapPicker}
              />

              <ArenaSeatRosterCard
                playerId={playerId}
                loreAI={loreAI}
                mapSeats={mapSeats}
                mySeat={mySeat}
                isHost={isHost}
                canManageSeats={canManageSeats}
                onJoinSeat={onJoinSeat}
                onLeaveSeat={onLeaveSeat}
                onConfigureSeat={onConfigureSeat}
              />
            </div>

            {/* Right Column: Fleet Docking Card */}
            <div className="lg:col-span-7">
              <ArenaDockingCard
                config={config}
                loadouts={loadouts}
                starterDefault={starterDefault}
                selectedSlot={selectedLoadoutSlot}
                onSelectSlot={onSelectLoadoutSlot}
                onSaved={onLoadoutSaved}
              />
            </div>
          </div>
        </div>

        {/* Full-Width Pinned Bottom Launch & Telemetry Footer */}
        <footer className="shrink-0 px-5 py-3 bg-[#070b15]/96 border-t border-white/[0.1] flex flex-wrap items-center justify-between gap-4">
          {/* Left Zone: Basic Rules Telemetry */}
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
            <div className="px-2.5 py-1 rounded-none bg-[#040814]/90 border border-white/[0.08] flex items-center gap-1.5">
              <span className="text-[9px] uppercase tracking-wider text-slate-400">
                Start
              </span>
              <strong className="text-amber-300">
                ${config.ruleset.startingResource.toLocaleString()}
              </strong>
            </div>

            <div className="px-2.5 py-1 rounded-none bg-[#040814]/90 border border-white/[0.08] flex items-center gap-1.5">
              <span className="text-[9px] uppercase tracking-wider text-slate-400">
                Victory Goal
              </span>
              <strong className="text-emerald-300">
                ${config.ruleset.maxResourceMeter.toLocaleString()}
              </strong>
            </div>

            <div className="px-2.5 py-1 rounded-none bg-[#040814]/90 border border-white/[0.08] flex items-center gap-1.5">
              <span className="text-[9px] uppercase tracking-wider text-slate-400">
                Ready Soldiers
              </span>
              <strong className="text-cyan-300">
                {readySeatCount}/{mapSeats.length}
              </strong>
            </div>
          </div>

          {/* Center Zone: Blocker / Ready Telemetry */}
          <div className="flex items-center justify-center min-w-0">
            {!canStart && startBlockers.length > 0 ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <div
                      className={`px-3 py-1.5 rounded-none border flex items-center gap-2 font-mono text-[11px] max-w-md cursor-help ${
                        isMapIncompatBlocker
                          ? 'bg-rose-500/12 border-rose-400/45 text-rose-200'
                          : 'bg-amber-500/10 border-amber-400/40 text-amber-200'
                      }`}
                    />
                  }
                >
                  <AlertTriangle
                    className={`size-3.5 shrink-0 ${
                      isMapIncompatBlocker ? 'text-rose-300' : 'text-amber-300'
                    }`}
                  />
                  <span className="truncate">{startBlockers[0]}</span>
                  {startBlockers.length > 1 && (
                    <Badge
                      variant="outline"
                      className="h-4 px-1.5 py-0 bg-black/35 border-current/35 text-inherit text-[9px] font-bold shrink-0"
                    >
                      +{startBlockers.length - 1} more
                    </Badge>
                  )}
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-xs p-2.5 font-mono text-[10px]">
                  <div className="text-[9px] uppercase tracking-wider text-slate-400 mb-1">
                    Launch Requirements ({startBlockers.length})
                  </div>
                  <ul className="flex flex-col gap-1 list-disc pl-3.5 text-slate-200">
                    {startBlockers.map((reason, i) => (
                      <li key={i}>{reason}</li>
                    ))}
                  </ul>
                </TooltipContent>
              </Tooltip>
            ) : (
              <div className="px-3 py-1.5 rounded-none bg-emerald-500/10 border border-emerald-400/35 flex items-center gap-1.5 font-mono text-[11px] font-semibold text-emerald-300">
                <CheckCircle2 className="size-3.5 shrink-0" />
                <span>All Systems Ready</span>
              </div>
            )}
          </div>

          {/* Right Zone: Primary Launch CTA */}
          <div className="shrink-0">
            {!canStart && startBlockers.length > 0 ? (
              <Tooltip>
                <TooltipTrigger render={<span className="inline-flex" />}>
                  {launchButton}
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-xs p-2.5 font-mono text-[10px]">
                  <div className="text-[9px] uppercase tracking-wider text-amber-300 mb-1">
                    Cannot Launch Yet
                  </div>
                  <ul className="flex flex-col gap-1 list-disc pl-3.5 text-slate-200">
                    {startBlockers.map((reason, i) => (
                      <li key={i}>{reason}</li>
                    ))}
                  </ul>
                </TooltipContent>
              </Tooltip>
            ) : (
              launchButton
            )}
          </div>
        </footer>

        {/* PvE / PvP Room Browser (<Dialog>) */}
        <Dialog open={roomBrowserOpen} onOpenChange={setRoomBrowserOpen}>
          <DialogContent className="sm:max-w-2xl max-h-[80vh] flex flex-col border-white/15 bg-[#070c18] p-0 gap-0 overflow-hidden">
            <DialogHeader className="shrink-0 px-5 py-3.5 bg-[#040814]/95 border-b border-white/[0.08] pr-12">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-emerald-300">
                    Current Room: {roomId} ({matchMode.toUpperCase()})
                  </DialogDescription>
                  <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-white">
                    PvE &amp; PvP Arena Rooms
                  </DialogTitle>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={loadOpenRooms}
                  className="bg-white/[0.05] hover:bg-white/[0.1] border-white/12 text-slate-300 font-mono cursor-pointer"
                >
                  <RefreshCw className={`size-3 ${loadingRooms ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </Button>
              </div>
            </DialogHeader>

            <ScrollArea className="flex-1 min-h-0 max-h-[62vh]">
              <div className="p-5 flex flex-col gap-4">
                {onCreateRoom && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={roomBusy}
                      onClick={async () => {
                        setRoomBusy(true);
                        try {
                          await onCreateRoom('pve');
                          setRoomBrowserOpen(false);
                        } finally {
                          setRoomBusy(false);
                        }
                      }}
                      className="p-3.5 rounded-none bg-cyan-500/12 hover:bg-cyan-500/22 border border-cyan-400/40 text-left cursor-pointer transition disabled:opacity-40"
                    >
                      <div className="font-display text-sm font-bold uppercase text-cyan-200">
                        New Solo / Skirmish Room
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Private room with instant rematch and full Soldier roster control.
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={roomBusy}
                      onClick={async () => {
                        setRoomBusy(true);
                        try {
                          await onCreateRoom('pvp');
                          setRoomBrowserOpen(false);
                        } finally {
                          setRoomBusy(false);
                        }
                      }}
                      className="p-3.5 rounded-none bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-400/40 text-left cursor-pointer transition disabled:opacity-40"
                    >
                      <div className="font-display text-sm font-bold uppercase text-emerald-200">
                        Host Public PvP Room
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Listed below so LAN/online players can join open map slots.
                      </div>
                    </button>
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Open PvP Lobbies ({openRooms.length})
                  </div>
                  {loadingRooms ? (
                    <div className="py-8 text-center text-xs font-mono text-slate-400">
                      Scanning active PvP lobbies...
                    </div>
                  ) : openRooms.length === 0 ? (
                    <div className="py-8 text-center rounded-none bg-[#040814]/80 border border-dashed border-white/12 text-xs font-mono text-slate-500">
                      No open PvP lobbies right now. Host one above to invite players!
                    </div>
                  ) : (
                    openRooms.map((rm) => {
                      const isCurrent = rm.roomId === roomId;
                      return (
                        <div
                          key={rm.roomId}
                          className="px-3.5 py-2.5 rounded-none bg-[#040814]/85 border border-white/[0.1] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-display text-sm font-bold uppercase text-white flex items-center gap-2">
                              <span>{rm.roomId}</span>
                              {isCurrent && (
                                <Badge
                                  variant="outline"
                                  className="h-4 px-1.5 py-0 bg-cyan-500/20 border-cyan-400/40 text-cyan-200 text-[9px]"
                                >
                                  CURRENT
                                </Badge>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              Host:{' '}
                              <strong className="text-slate-200">
                                {rm.hostUsername || 'Open'}
                              </strong>{' '}
                              · {rm.humanCount + rm.aiCount} Active ·{' '}
                              <strong className="text-emerald-300">{rm.openSlots} open</strong>
                            </div>
                          </div>
                          {onJoinRoom && !isCurrent && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                onJoinRoom(rm.roomId, 'pvp');
                                setRoomBrowserOpen(false);
                              }}
                              className="bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                            >
                              Join
                            </Button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </ScrollArea>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
};
