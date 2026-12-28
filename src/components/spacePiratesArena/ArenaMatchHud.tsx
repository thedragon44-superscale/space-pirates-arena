// src/components/spacePiratesArena/ArenaMatchHud.tsx
// Minimal unobtrusive top-right live HUD trigger pill + Fortnite-style pop-out Live Pause Modal
// housing full match/seat telemetry, 4x2 squad command deck, live Comms & Party terminal, and pause commands.
import React, { useEffect, useState } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import {
  Activity,
  BarChart3,
  Clock,
  LogOut,
  Menu,
  MessageSquare,
  MessageSquareOff,
  Monitor,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  getSeatPaletteColors,
  useSettingsStore,
} from '../../config/settingsStore';
import type {
  MatchTelemetryEntry,
  MatchTelemetryTone,
} from '../../hooks/useMatchTelemetryStream';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  EliminationReason,
  MatchPhase,
  SPASeatSnapshot,
  SPAServerStateSnapshot,
  SeatKind,
  SkirmishMode,
} from '../../parsers/spacePiratesArenaCodec';
import { useCommsBadgeStore } from '../../services/commsService';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
} from '../../services/spaService';
import type { PlayerSession } from '../../services/walletService';
import { useClientSettingsUiStore } from '../common/ClientSettingsSidebar';
import { E2EECommsView } from '../comms/E2EECommsView';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ArenaCommandCard } from './ArenaCommandCard';

export type ArenaMatchPauseTab = 'telemetry' | 'comms' | 'settings';

export interface ArenaMatchHudProps {
  player: PlayerSession;
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  latestStateRef?: React.MutableRefObject<SPAServerStateSnapshot | null>;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  /** Controlled open state of the Fortnite-style live pause & telemetry pop-out modal */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Suppress both trigger pill and pop-out when victory/defeat/room-closed owns the screen */
  disabled?: boolean;
  /** Optional campaign mission subtitle/badge (when omitted, renders Arena room/round metadata) */
  missionLabel?: string;
  missionTitle?: string;
  /** Arena match metadata & actions */
  roomId?: string;
  roundNumber?: number;
  isHost?: boolean;
  matchMode?: 'pve' | 'pvp';
  onRematch?: () => void;
  onResetMatch?: () => void;
  onOpenSettings?: () => void;
  onExitToMenu?: () => void;
  onJoinArenaRoom?: (roomId: string) => void;
  /** Campaign-specific pause actions */
  canInstantRetry?: boolean;
  retrying?: boolean;
  retryError?: string | null;
  onInstantRetry?: () => Promise<void> | void;
  onRefitAndRetry?: () => void;
  onReturnToCampaignSelect?: () => void;
  /** Squad deployment & telemetry props */
  onDeploySquad: (compId: number) => void;
  activeBattalion?: 1 | 2;
  selectedSquadSlot?: number;
  onToggleBattalion?: () => void;
  recentDeploySlot?: number | null;
  canAccessDiagnostics?: boolean;
  telemetryEvents?: readonly MatchTelemetryEntry[];
  deployCooldownEndMs?: number;
  deployCooldownDurationMs?: number;
}

function formatEliminationLabel(reason: EliminationReason): string {
  switch (reason) {
    case EliminationReason.BaseDestroyed:
      return 'BASE DESTROYED';
    case EliminationReason.BankruptNoUnits:
      return 'FLEET WIPED';
    case EliminationReason.Forfeit:
      return 'FORFEIT';
    default:
      return 'ELIMINATED';
  }
}

const TELEMETRY_TONE_BG: Record<MatchTelemetryTone, string> = {
  danger: '#ff3b5c',
  amber: '#ffb000',
  emerald: '#22f59e',
  cyan: '#00e5ff',
};

const SEGMENTED_METER_BG =
  'repeating-linear-gradient(90deg, transparent 0px, transparent 9px, rgba(255,255,255,0.09) 9px, rgba(255,255,255,0.09) 10px)';

export const ArenaMatchHud: React.FC<ArenaMatchHudProps> = React.memo(
  ({
    player,
    status,
    hud,
    mySeat,
    latestStateRef,
    config,
    activeLoadout,
    open,
    onOpenChange,
    disabled = false,
    missionLabel,
    missionTitle,
    roomId,
    roundNumber = 1,
    isHost = false,
    matchMode = 'pve',
    onRematch,
    onResetMatch,
    onOpenSettings,
    onExitToMenu,
    onJoinArenaRoom,
    canInstantRetry = false,
    retrying = false,
    retryError = null,
    onInstantRetry,
    onRefitAndRetry,
    onReturnToCampaignSelect,
    onDeploySquad,
    activeBattalion = 1,
    selectedSquadSlot = 1,
    onToggleBattalion,
    recentDeploySlot = null,
    canAccessDiagnostics = false,
    telemetryEvents = [],
    deployCooldownEndMs = 0,
    deployCooldownDurationMs = 0,
  }) => {
    const [activeTab, setActiveTab] = useState<ArenaMatchPauseTab>('telemetry');
    const [commsMountedForPlayerId, setCommsMountedForPlayerId] = useState<number | null>(null);
    const [confirmExit, setConfirmExit] = useState(false);

    const audioMuted = useSettingsStore((s) => s.audioMuted);
    const sfxVolume = useSettingsStore((s) => s.sfxVolume);
    const musicVolume = useSettingsStore((s) => s.musicVolume);
    const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
    const showMatchControlsRibbon = useSettingsStore((s) => s.showMatchControlsRibbon);
    const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
    const seatColors = getSeatPaletteColors(seatColorPalette);
    const setSetting = useSettingsStore((s) => s.setSetting);

    const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
    const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);
    const unreadComms = useCommsBadgeStore((s) => s.unreadCount);

    // Lazy-mount live E2EE/Party Comms view only on first open of the Comms & Party tab
    useEffect(() => {
      if (open && activeTab === 'comms' && commsMountedForPlayerId !== player.id) {
        setCommsMountedForPlayerId(player.id);
      }
    }, [open, activeTab, player.id, commsMountedForPlayerId]);

    useEffect(() => {
      if (!open) {
        setConfirmExit(false);
      }
    }, [open]);

    // Yield cleanly on match finish or when Victory/Defeat/RoomClosed owns the viewport
    if (disabled || hud.phase === MatchPhase.Finished) {
      return null;
    }

    const hasTimeLimit = hud.matchTimeRemainingSec >= 0;
    const displaySec = hasTimeLimit
      ? Math.max(0, Math.ceil(hud.matchTimeRemainingSec))
      : Math.floor(hud.elapsedTicks / 60);
    const mins = Math.floor(displaySec / 60);
    const secs = displaySec % 60;
    const timerStr = `${mins}:${secs < 10 ? `0${secs}` : secs}`;
    const timerUrgent = hasTimeLimit && displaySec <= 30;

    const maxActiveUnitsPerSeat = hud.maxActiveUnitsPerSeat || 40;
    const activeGameMode = config?.gameModes?.find((m) => m.modeKey === hud.gameModeKey) ?? null;
    const modeSpawnsFlagship = activeGameMode
      ? activeGameMode.rules.spawnFlagship
      : hud.skirmishMode === SkirmishMode.FlagshipBattle;
    const modeSpawnsBase = activeGameMode
      ? activeGameMode.rules.spawnBase
      : hud.skirmishMode !== SkirmishMode.FlagshipBattle;
    const isDualAssetMode = modeSpawnsBase && modeSpawnsFlagship;

    const activeSeats = hud.seats.filter(
      (seat) => seat && seat.kind !== SeatKind.Closed && (seat.occupied || seat.eliminated)
    );
    const hasBankEconomy = activeSeats.some((seat) => seat.resourceMax > 0);
    const capitalRaceGoal = activeSeats.reduce(
      (maxGoal, seat) => (seat.resourceMax > maxGoal ? seat.resourceMax : maxGoal),
      0
    );

    const resolvedMySeat =
      mySeat ??
      activeSeats.find((s) => s.kind === SeatKind.Human && s.playerId === player.id) ??
      null;

    const opponentSeats = activeSeats.filter(
      (seat) => !resolvedMySeat || seat.seatIndex !== resolvedMySeat.seatIndex
    );

    const mySeatColor = resolvedMySeat
      ? seatColors[resolvedMySeat.seatIndex] ?? '#00e5ff'
      : '#00e5ff';

    const myBaseShPct =
      resolvedMySeat && resolvedMySeat.baseShieldMax > 0
        ? Math.max(
            0,
            Math.min(
              100,
              Math.round((resolvedMySeat.baseShield / resolvedMySeat.baseShieldMax) * 100)
            )
          )
        : 0;
    const myBaseHpPct =
      resolvedMySeat && resolvedMySeat.baseHullMax > 0
        ? Math.max(
            0,
            Math.min(100, Math.round((resolvedMySeat.baseHull / resolvedMySeat.baseHullMax) * 100))
          )
        : 0;
    const myShowFlagshipVitals = Boolean(modeSpawnsFlagship || resolvedMySeat?.flagshipAlive);
    const myHarvesterStalled = Boolean(
      resolvedMySeat &&
        !resolvedMySeat.eliminated &&
        hud.phase === MatchPhase.Active &&
        resolvedMySeat.activeHarvesterCount === 0
    );

    const myBaseVaultPct = (() => {
      if (!resolvedMySeat || !isDualAssetMode) return 0;
      const liveBaseUnit = latestStateRef?.current?.units?.find(
        (u) =>
          u.isBase &&
          u.unitType !== 'flagship' &&
          u.seatIndex === resolvedMySeat.seatIndex
      );
      const usesCapital = activeGameMode ? activeGameMode.rules.baseHealthIsResource : true;
      if (!resolvedMySeat.baseAlive) return 0;
      if (usesCapital && resolvedMySeat.resourceMax > 0) {
        return Math.max(
          0,
          Math.min(
            100,
            Math.round((resolvedMySeat.resourceCurrent / resolvedMySeat.resourceMax) * 100)
          )
        );
      }
      if (liveBaseUnit && liveBaseUnit.hullBase > 0) {
        return Math.max(
          0,
          Math.min(100, Math.round((liveBaseUnit.unifiedHull / liveBaseUnit.hullBase) * 100))
        );
      }
      return resolvedMySeat.baseAlive ? 100 : 0;
    })();
    const dualUsesCapital = activeGameMode ? activeGameMode.rules.baseHealthIsResource : true;

    const handleOpenToTab = (tab: ArenaMatchPauseTab) => {
      setActiveTab(tab);
      onOpenChange(true);
    };

    const isCampaignMode = Boolean(missionLabel || onRefitAndRetry || onReturnToCampaignSelect);
    const shouldMountComms =
      commsMountedForPlayerId === player.id || (open && activeTab === 'comms');

    const renderSeatCard = (seat: SPASeatSnapshot) => {
      const idx = seat.seatIndex;
      const color = seatColors[idx] ?? '#00e5ff';
      const resPct =
        seat.resourceMax > 0
          ? Math.min(100, Math.round((seat.resourceCurrent / seat.resourceMax) * 100))
          : 0;
      const shPct =
        seat.baseShieldMax > 0
          ? Math.max(0, Math.min(100, Math.round((seat.baseShield / seat.baseShieldMax) * 100)))
          : 0;
      const hpPct =
        seat.baseHullMax > 0
          ? Math.max(0, Math.min(100, Math.round((seat.baseHull / seat.baseHullMax) * 100)))
          : 0;
      const nearCapitalGoal = seat.resourceMax > 0 && resPct >= 75;

      return (
        <div
          key={idx}
          className={`relative bg-[#080b13] border pl-2.5 pr-2 py-2 min-w-0 ${
            seat.eliminated
              ? 'border-[#ff3b5c]/70 opacity-75'
              : nearCapitalGoal
              ? 'border-[#ffb000]'
              : 'border-[#2b3040]'
          }`}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
            style={{ backgroundColor: seat.eliminated ? '#ff3b5c' : color }}
          />

          <div className="flex items-center justify-between gap-2 leading-none">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="px-1 py-0.5 font-mono text-[9px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                style={{ backgroundColor: seat.eliminated ? '#ff3b5c' : color }}
              >
                S{idx + 1}
              </span>
              <span className="font-mono text-[10px] font-bold uppercase truncate text-[#f4f5f0]">
                {seat.username || `CMD ${idx + 1}`}
              </span>
              {seat.seriesWins > 0 && (
                <span className="px-1 py-0.5 bg-[#12141c] border border-[#ffb000]/75 text-[#ffb000] font-mono text-[8px] font-bold leading-none spa-tabular shrink-0">
                  ★{seat.seriesWins}
                </span>
              )}
            </div>
            {seat.resourceMax > 0 && !seat.eliminated && (
              <span
                className={`font-mono text-[11px] font-extrabold spa-tabular shrink-0 ${
                  nearCapitalGoal
                    ? 'px-1 py-0.5 bg-[#ffb000] text-[#06070a]'
                    : 'text-[#ffb000]'
                }`}
              >
                ${seat.resourceCurrent.toLocaleString()}
              </span>
            )}
          </div>

          {seat.eliminated ? (
            <div className="mt-1.5 py-1 text-center bg-[#06070a] spa-hazard-hatch-danger border border-[#ff3b5c]/80 text-[#ff3b5c] font-mono text-[8px] font-extrabold uppercase tracking-wider truncate">
              [{formatEliminationLabel(seat.eliminationReason)}]
            </div>
          ) : (
            <>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <div>
                  <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                    <span className="text-[#00e5ff] font-bold">SHD</span>
                    <span className="text-[#f4f5f0]">{shPct}%</span>
                  </div>
                  <div
                    className="h-1.5 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                    style={{ backgroundImage: SEGMENTED_METER_BG }}
                  >
                    <div className="h-full bg-[#00e5ff]" style={{ width: `${shPct}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                    <span className="text-[#22f59e] font-bold">HULL</span>
                    <span className="text-[#f4f5f0]">{hpPct}%</span>
                  </div>
                  <div
                    className="h-1.5 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                    style={{ backgroundImage: SEGMENTED_METER_BG }}
                  >
                    <div className="h-full bg-[#22f59e]" style={{ width: `${hpPct}%` }} />
                  </div>
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between pt-1 border-t border-[#2b3040]/70 font-mono text-[8px] text-[#9aa3b5] spa-tabular">
                <span>
                  SHIPS <strong className="text-[#f4f5f0]">{seat.activeUnitCount}</strong>/
                  {maxActiveUnitsPerSeat}
                </span>
                <span>
                  HARV <strong className="text-[#ffb000]">{seat.activeHarvesterCount}</strong>
                </span>
                <span>
                  KILLS <strong className="text-[#00e5ff]">{seat.kills}</strong>
                </span>
              </div>
            </>
          )}
        </div>
      );
    };

    return (
      <TooltipProvider delay={150}>
        {/* Minimal Corner Live HUD Trigger Pill (unobstructed playfield — pop out modal at leisure) */}
        <div
          aria-label="Live Match HUD Trigger"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.stopPropagation()}
          className="fixed top-2.5 right-3 z-20 select-none flex items-center gap-1.5 bg-[#070a12]/95 border border-[#2b3040] px-2 py-1 shadow-[3px_3px_0px_#000000]"
        >
          <span
            title={`Link Status: ${status.toUpperCase()}`}
            className={`inline-block size-2 shrink-0 border border-[#06070a] ${
              status === 'connected' ? 'bg-[#22f59e]' : 'bg-[#ffb000]'
            }`}
          />

          <div
            className={`inline-flex items-center gap-1 font-mono font-extrabold text-[13px] leading-none spa-tabular ${
              timerUrgent
                ? 'text-[#ff3b5c]'
                : hasTimeLimit
                ? 'text-[#ffb000]'
                : 'text-[#00e5ff]'
            }`}
          >
            {hasTimeLimit && <Clock className="size-3 shrink-0" />}
            <span>{timerStr}</span>
          </div>

          {resolvedMySeat && !resolvedMySeat.eliminated && resolvedMySeat.resourceMax > 0 && (
            <div className="flex items-center gap-1 pl-1.5 border-l border-[#2b3040] font-mono leading-none spa-tabular">
              <span className="text-[12px] font-extrabold text-[#ffb000]">
                ${resolvedMySeat.resourceCurrent.toLocaleString()}
              </span>
              {resolvedMySeat.inTransitCargo > 0 && (
                <span className="text-[9px] font-bold text-[#22f59e]">
                  +${resolvedMySeat.inTransitCargo.toLocaleString()}
                </span>
              )}
            </div>
          )}

          {resolvedMySeat && !resolvedMySeat.eliminated && (
            <span className="hidden sm:inline pl-1.5 border-l border-[#2b3040] font-mono text-[10px] text-[#9aa3b5] spa-tabular">
              <strong className="text-[#f4f5f0]">{resolvedMySeat.activeUnitCount}</strong>/
              {maxActiveUnitsPerSeat}
            </span>
          )}

          <div className="flex items-center gap-1 pl-1 border-l border-[#2b3040]">
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Open Comms & Party in Live Pause Menu"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      handleOpenToTab('comms');
                    }}
                    className={`relative size-6 spa-icon-bezel-btn cursor-pointer ${
                      unreadComms > 0
                        ? 'spa-icon-bezel-active-emerald text-[#22f59e]'
                        : 'text-[#9aa3b5] hover:text-[#00e5ff]'
                    }`}
                  />
                }
              >
                <Radio className="size-3" />
                {unreadComms > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold leading-[14px] text-center spa-tabular">
                    {unreadComms > 9 ? '9+' : unreadComms}
                  </span>
                )}
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                Comms &amp; Party{unreadComms > 0 ? ` (${unreadComms} unread)` : ''}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Open Live Telemetry & Pause Menu (Esc)"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      handleOpenToTab('telemetry');
                    }}
                    className="h-6 px-2 inline-flex items-center gap-1.5 bg-[#12141c] border border-[#00e5ff]/75 hover:bg-[#1a2233] text-[#f4f5f0] font-mono text-[10px] font-bold uppercase tracking-wider spa-snap cursor-pointer"
                  />
                }
              >
                <Menu className="size-3 text-[#00e5ff]" />
                <span>HUD</span>
                <span className="px-1 py-0.5 bg-[#06070a] border border-[#2b3040] text-[8px] text-[#9aa3b5] leading-none">
                  ESC
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                Open Live Telemetry, Comms &amp; Pause Menu (ESC)
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Fortnite-Style Live Game Pause, Full Telemetry & Comms/Party Pop-Out Modal */}
        <DialogPrimitive.Root
          open={open}
          onOpenChange={(nextOpen) => {
            onOpenChange(nextOpen);
            if (!nextOpen) {
              setConfirmExit(false);
            }
          }}
        >
          <DialogPrimitive.Portal>
            {/* Lighter flat scrim (zero backdrop-filter) so the live 60Hz battle stays viewable behind */}
            <DialogPrimitive.Backdrop
              data-slot="dialog-overlay"
              className="fixed inset-0 isolate z-[100] bg-[rgba(3,5,10,0.62)] transition-opacity duration-75 ease-linear data-ending-style:opacity-0 data-starting-style:opacity-0"
            />
            <DialogPrimitive.Popup
              data-slot="dialog-content"
              className="fixed top-1/2 left-1/2 z-[100] w-[min(96vw,1200px)] h-[min(88vh,740px)] -translate-x-1/2 -translate-y-1/2 outline-none transition-opacity duration-75 ease-linear data-ending-style:opacity-0 data-starting-style:opacity-0"
            >
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="cyan"
                className="w-full h-full shadow-[0_24px_64px_rgba(0,0,0,0.9)]"
                contentClassName="h-full min-h-0 flex flex-col md:flex-row overflow-hidden bg-[#070a12] text-[#f4f5f0]"
              >
                {/* LEFT COMMAND RAIL — Live Clock, Tab Switcher & Always-Available Pause Commands */}
                <aside className="w-full md:w-[244px] shrink-0 border-b md:border-b-0 md:border-r border-[#2b3040] bg-[#060910] p-3 flex flex-col justify-between gap-3 overflow-y-auto">
                  <div className="flex flex-col gap-3">
                    {/* Match / Mission Identity Header */}
                    <div className="pb-2.5 border-b border-[#2b3040]">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[#00e5ff] truncate">
                          {missionLabel
                            ? missionLabel
                            : `ROOM ${roomId || hud.roomId || 'ARENA'} · R${Math.max(1, roundNumber)}`}
                        </span>
                        <span
                          className={`px-1 py-0.5 font-mono text-[8px] font-extrabold uppercase border ${
                            status === 'connected'
                              ? 'border-[#22f59e]/70 text-[#22f59e] bg-[#06070a]'
                              : 'border-[#ffb000]/70 text-[#ffb000] bg-[#06070a]'
                          }`}
                        >
                          {status === 'connected' ? 'LIVE' : 'SYNC'}
                        </span>
                      </div>

                      <DialogPrimitive.Title className="mt-1 font-display text-sm font-bold uppercase tracking-wider text-[#f4f5f0] truncate">
                        {missionTitle || 'Live Tactical Pause'}
                      </DialogPrimitive.Title>

                      <div className="mt-2 flex items-center justify-between gap-2 px-2 py-1.5 bg-[#0b101b] border border-[#2b3040]">
                        <div
                          className={`inline-flex items-center gap-1.5 font-mono font-extrabold text-[20px] leading-none spa-tabular ${
                            timerUrgent
                              ? 'text-[#ff3b5c]'
                              : hasTimeLimit
                              ? 'text-[#ffb000]'
                              : 'text-[#00e5ff]'
                          }`}
                        >
                          {hasTimeLimit && <Clock className="size-4 shrink-0" />}
                          <span>{timerStr}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span
                            className={
                              hud.skirmishMode === SkirmishMode.FlagshipBattle
                                ? 'px-1.5 py-0.5 bg-[#060910] border border-[#ffb000]/80 text-[#ffb000] font-mono text-[8px] font-bold uppercase tracking-wider'
                                : 'px-1.5 py-0.5 bg-[#060910] border border-[#00e5ff]/80 text-[#00e5ff] font-mono text-[8px] font-bold uppercase tracking-wider'
                            }
                          >
                            {hud.skirmishMode === SkirmishMode.FlagshipBattle
                              ? 'FLAGSHIP'
                              : 'BASE DEF'}
                          </span>
                          {!resolvedMySeat && (
                            <span className="px-1 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold uppercase">
                              OBS
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Primary Tab Navigation */}
                    <nav aria-label="Live Pause Sections" className="flex flex-row md:flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('telemetry')}
                        className={`flex-1 md:flex-none px-2.5 py-2 border font-mono text-[11px] font-bold uppercase tracking-wider flex items-center justify-between gap-2 spa-snap cursor-pointer ${
                          activeTab === 'telemetry'
                            ? 'bg-[#00e5ff]/15 border-[#00e5ff] text-[#00e5ff]'
                            : 'bg-[#0b101b] border-[#2b3040] text-[#9aa3b5] hover:text-[#f4f5f0] hover:border-[#4b556b]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 truncate">
                          <BarChart3 className="size-3.5 shrink-0" />
                          <span>Telemetry</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('comms')}
                        className={`flex-1 md:flex-none px-2.5 py-2 border font-mono text-[11px] font-bold uppercase tracking-wider flex items-center justify-between gap-2 spa-snap cursor-pointer ${
                          activeTab === 'comms'
                            ? 'bg-[#22f59e]/15 border-[#22f59e] text-[#22f59e]'
                            : 'bg-[#0b101b] border-[#2b3040] text-[#9aa3b5] hover:text-[#f4f5f0] hover:border-[#4b556b]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 truncate">
                          <Radio className="size-3.5 shrink-0" />
                          <span>Comms &amp; Party</span>
                        </span>
                        {unreadComms > 0 && (
                          <span className="px-1.5 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[9px] font-extrabold leading-none spa-tabular">
                            {unreadComms > 99 ? '99+' : unreadComms}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('settings')}
                        className={`flex-1 md:flex-none px-2.5 py-2 border font-mono text-[11px] font-bold uppercase tracking-wider flex items-center justify-between gap-2 spa-snap cursor-pointer ${
                          activeTab === 'settings'
                            ? 'bg-[#ffb000]/15 border-[#ffb000] text-[#ffb000]'
                            : 'bg-[#0b101b] border-[#2b3040] text-[#9aa3b5] hover:text-[#f4f5f0] hover:border-[#4b556b]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 truncate">
                          <SlidersHorizontal className="size-3.5 shrink-0" />
                          <span>Audio &amp; Match</span>
                        </span>
                      </button>
                    </nav>
                  </div>

                  {/* Pinned Fortnite-Style Live Pause Commands */}
                  <div className="flex flex-col gap-1.5 pt-2.5 border-t border-[#2b3040]">
                    {retryError && (
                      <TelemetryWell
                        tone="danger"
                        compact
                        contentClassName="px-2 py-1 text-[10px] text-[#ffb4c2]"
                      >
                        {retryError}
                      </TelemetryWell>
                    )}

                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={retrying}
                      onClick={() => onOpenChange(false)}
                      className="w-full"
                    >
                      Resume Match (ESC)
                    </ChamferButton>

                    {/* Arena Host Commands */}
                    {!isCampaignMode && isHost && matchMode === 'pve' && onRematch && (
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="xs"
                        onClick={() => {
                          onOpenChange(false);
                          onRematch();
                        }}
                        className="w-full"
                      >
                        <RotateCcw className="size-3 text-[var(--spa-emerald)]" />
                        <span>Instant Rematch</span>
                      </ChamferButton>
                    )}

                    {!isCampaignMode && isHost && onResetMatch && (
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="xs"
                        onClick={() => {
                          onOpenChange(false);
                          onResetMatch();
                        }}
                        className="w-full"
                      >
                        Return Room to Lobby
                      </ChamferButton>
                    )}

                    {/* Campaign Commands */}
                    {isCampaignMode && canInstantRetry && onInstantRetry && (
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="xs"
                        disabled={retrying}
                        onClick={() => void onInstantRetry()}
                        className="w-full"
                      >
                        <Zap className="size-3 text-[var(--spa-emerald)]" />
                        <span>{retrying ? 'Restarting...' : 'Instant Retry'}</span>
                      </ChamferButton>
                    )}

                    {isCampaignMode && onRefitAndRetry && (
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="xs"
                        disabled={retrying}
                        onClick={() => {
                          onOpenChange(false);
                          onRefitAndRetry();
                        }}
                        className="w-full"
                      >
                        Abort &amp; Refit Loadout
                      </ChamferButton>
                    )}

                    <ChamferButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        onOpenChange(false);
                        useClientSettingsUiStore.getState().openSidebar();
                      }}
                      className="w-full bg-[var(--spa-border-dim)]"
                    >
                      <Monitor className="size-3 text-[var(--spa-cyan)]" />
                      <span>Graphics &amp; Pacing</span>
                    </ChamferButton>

                    {onOpenSettings && (
                      <ChamferButton
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          onOpenChange(false);
                          onOpenSettings();
                        }}
                        className="w-full bg-[var(--spa-border-dim)]"
                      >
                        <SlidersHorizontal className="size-3 text-[var(--spa-amber-hot)]" />
                        <span>Engine Settings</span>
                      </ChamferButton>
                    )}

                    {/* Exit / Leave Match */}
                    {isCampaignMode && onReturnToCampaignSelect ? (
                      <ChamferButton
                        type="button"
                        variant="danger"
                        size="xs"
                        disabled={retrying}
                        onClick={() => {
                          onOpenChange(false);
                          onReturnToCampaignSelect();
                        }}
                        className="w-full mt-0.5"
                      >
                        <LogOut className="size-3" />
                        <span>Campaign Map</span>
                      </ChamferButton>
                    ) : onExitToMenu ? (
                      !confirmExit ? (
                        <ChamferButton
                          type="button"
                          variant="danger"
                          size="xs"
                          onClick={() => setConfirmExit(true)}
                          className="w-full mt-0.5"
                        >
                          <LogOut className="size-3" />
                          <span>
                            {isHost && matchMode === 'pvp'
                              ? 'Close Room & Exit'
                              : 'Leave Match'}
                          </span>
                        </ChamferButton>
                      ) : (
                        <TelemetryWell
                          tone="danger"
                          compact
                          className="mt-0.5"
                          contentClassName="p-2 flex flex-col gap-1.5"
                        >
                          <span className="text-[10px] text-[#ffb4c2]">
                            {isHost && matchMode === 'pvp'
                              ? 'Close room for all players?'
                              : 'Forfeit seat & exit to menu?'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <ChamferButton
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => setConfirmExit(false)}
                              className="flex-1 bg-[var(--spa-border-dim)]"
                            >
                              Cancel
                            </ChamferButton>
                            <ChamferButton
                              type="button"
                              variant="danger"
                              size="xs"
                              onClick={onExitToMenu}
                              className="flex-1"
                            >
                              Confirm
                            </ChamferButton>
                          </div>
                        </TelemetryWell>
                      )
                    ) : null}
                  </div>
                </aside>

                {/* RIGHT CONTENT WORKSPACE */}
                <section className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#080b13] overflow-hidden">
                  {/* Top Bar: Section Title + Quick Audio Toggles + Close */}
                  <header className="h-11 shrink-0 px-3.5 border-b border-[#2b3040] bg-[#0b101b] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-display text-xs font-bold uppercase tracking-[0.14em] text-[#f4f5f0] truncate">
                        {activeTab === 'telemetry'
                          ? 'Live Match Telemetry & Fleet Command'
                          : activeTab === 'comms'
                          ? 'Fleet Comms, Party & Social Terminal'
                          : 'Audio, Controls & Match Preferences'}
                      </span>
                      <span className="hidden sm:inline font-mono text-[9px] uppercase tracking-wider text-[#5c6475]">
                        · Match continues live in background
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label={
                                matchDialogueEnabled
                                  ? 'Disable Mid-Battle Dialogue'
                                  : 'Enable Mid-Battle Dialogue'
                              }
                              onClick={() =>
                                setSetting('matchDialogueEnabled', !matchDialogueEnabled)
                              }
                              className={`size-7 spa-icon-bezel-btn cursor-pointer ${
                                matchDialogueEnabled
                                  ? 'spa-icon-bezel-active-emerald text-[#22f59e]'
                                  : 'text-[#6c7589] hover:text-[#f4f5f0]'
                              }`}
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
                          {matchDialogueEnabled ? 'Comms Voice: ON' : 'Comms Voice: OFF'}
                        </TooltipContent>
                      </Tooltip>

                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
                              onClick={() => setSetting('audioMuted', !audioMuted)}
                              className={`size-7 spa-icon-bezel-btn cursor-pointer ${
                                audioMuted
                                  ? 'spa-icon-bezel-active-danger text-[#ff3b5c]'
                                  : 'text-[#9aa3b5] hover:text-[#f4f5f0]'
                              }`}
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
                          {audioMuted ? 'Audio: MUTED' : 'Audio: ON'}
                        </TooltipContent>
                      </Tooltip>

                      {canAccessDiagnostics && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                aria-label="Toggle Live Diagnostic Telemetry"
                                onClick={toggleDiagnostics}
                                className={`size-7 spa-icon-bezel-btn cursor-pointer ${
                                  diagnosticsOpen
                                    ? 'text-[#00e5ff] brightness-125'
                                    : 'text-[#9aa3b5] hover:text-[#00e5ff]'
                                }`}
                              />
                            }
                          >
                            <Activity className="size-3.5" />
                          </TooltipTrigger>
                          <TooltipContent side="bottom" className="font-mono text-[10px]">
                            {diagnosticsOpen ? 'Hide Diagnostics' : 'Live Diagnostics'}
                          </TooltipContent>
                        </Tooltip>
                      )}

                      <DialogPrimitive.Close
                        render={
                          <button
                            type="button"
                            aria-label="Close Live Pause Menu"
                            className="size-7 spa-icon-bezel-btn spa-icon-bezel-hover-danger text-[#9aa3b5] hover:text-[#ff9bb0] cursor-pointer"
                          />
                        }
                      >
                        <X className="size-3.5" />
                      </DialogPrimitive.Close>
                    </div>
                  </header>

                  {/* TAB 1 — FULL TELEMETRY & FLEET METRICS */}
                  {activeTab === 'telemetry' && (
                    <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3">
                      {/* Capital Victory Race Track */}
                      {hasBankEconomy && capitalRaceGoal > 0 && (
                        <div className="shrink-0 px-3 py-2 bg-[#060910] border border-[#2b3040]">
                          <div className="flex items-center justify-between text-[10px] font-mono leading-none">
                            <span className="font-bold uppercase tracking-wider text-[#9aa3b5]">
                              [CAPITAL VICTORY RACE]
                            </span>
                            <span className="font-bold text-[#ffb000] spa-tabular">
                              GOAL ${capitalRaceGoal.toLocaleString()}
                            </span>
                          </div>
                          <div
                            className="relative h-2.5 mt-1.5 bg-[#08090e] border border-[#2b3040] overflow-hidden"
                            style={{ backgroundImage: SEGMENTED_METER_BG }}
                          >
                            {activeSeats.map((seat) => {
                              if (seat.eliminated || seat.resourceMax <= 0) return null;
                              const seatColor = seatColors[seat.seatIndex] ?? '#00e5ff';
                              const currentPct = Math.max(
                                0,
                                Math.min(100, (seat.resourceCurrent / seat.resourceMax) * 100)
                              );
                              const projectedPct = Math.max(
                                currentPct,
                                Math.min(
                                  100,
                                  ((seat.resourceCurrent + Math.max(0, seat.inTransitCargo)) /
                                    seat.resourceMax) *
                                    100
                                )
                              );
                              const hasGhost =
                                seat.inTransitCargo > 0 && projectedPct > currentPct;
                              return (
                                <React.Fragment key={seat.seatIndex}>
                                  {hasGhost && (
                                    <span
                                      aria-hidden="true"
                                      className="absolute inset-y-0 w-[5px] -ml-[2.5px] opacity-45"
                                      style={{
                                        left: `${projectedPct}%`,
                                        backgroundColor: seatColor,
                                      }}
                                    />
                                  )}
                                  <span
                                    title={`S${seat.seatIndex + 1} ${seat.username}: $${seat.resourceCurrent.toLocaleString()}`}
                                    className="absolute inset-y-0 w-[6px] -ml-[3px] border-x border-[#06070a]"
                                    style={{
                                      left: `${currentPct}%`,
                                      backgroundColor: seatColor,
                                    }}
                                  />
                                </React.Fragment>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Primary Player Core + 4x2 Battalion Command Deck */}
                      {resolvedMySeat && (
                        <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-3">
                          {/* Your Seat Telemetry Core */}
                          <div className="relative p-[4px]">
                            <span
                              aria-hidden="true"
                              className="spa-inlet-chrome spa-inlet-chrome-compact"
                            />
                            <div className="relative z-10 h-full bg-[#060910] pl-3.5 pr-3 py-2.5 flex flex-col justify-between gap-2.5">
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                                style={{
                                  backgroundColor: resolvedMySeat.eliminated
                                    ? '#ff3b5c'
                                    : mySeatColor,
                                }}
                              />

                              <div className="flex items-center justify-between gap-2 leading-none">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                                    style={{
                                      backgroundColor: resolvedMySeat.eliminated
                                        ? '#ff3b5c'
                                        : mySeatColor,
                                    }}
                                  >
                                    S{resolvedMySeat.seatIndex + 1}
                                  </span>
                                  <span className="font-mono text-xs font-bold uppercase tracking-wide truncate text-[#f4f5f0]">
                                    {resolvedMySeat.username ||
                                      `COMMANDER ${resolvedMySeat.seatIndex + 1}`}
                                  </span>
                                  {resolvedMySeat.seriesWins > 0 && (
                                    <span className="px-1 py-0.5 bg-[#12141c] border border-[#ffb000]/80 text-[#ffb000] font-mono text-[9px] font-bold leading-none spa-tabular shrink-0">
                                      ★{resolvedMySeat.seriesWins}
                                    </span>
                                  )}
                                </div>

                                {!resolvedMySeat.eliminated && resolvedMySeat.resourceMax > 0 && (
                                  <div className="flex items-baseline gap-1.5 shrink-0 spa-tabular">
                                    <span className="font-mono text-lg font-extrabold text-[#ffb000]">
                                      ${resolvedMySeat.resourceCurrent.toLocaleString()}
                                    </span>
                                    {resolvedMySeat.inTransitCargo > 0 && (
                                      <span className="px-1 py-0.5 bg-[#06070a] border border-[#22f59e]/80 text-[#22f59e] font-mono text-[9px] font-bold">
                                        +${resolvedMySeat.inTransitCargo.toLocaleString()}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {resolvedMySeat.eliminated ? (
                                <div className="py-2 text-center bg-[#06070a] spa-hazard-hatch-danger border border-[#ff3b5c] text-[#ff3b5c] font-mono text-[10px] font-extrabold uppercase tracking-wider">
                                  [{formatEliminationLabel(resolvedMySeat.eliminationReason)}]
                                </div>
                              ) : (
                                <>
                                  <div
                                    className={`grid gap-2 ${
                                      isDualAssetMode ? 'grid-cols-3' : 'grid-cols-2'
                                    }`}
                                  >
                                    <div>
                                      <div className="flex items-center justify-between font-mono text-[9px] leading-none mb-1 spa-tabular">
                                        <span className="text-[#00e5ff] font-bold">SHIELD</span>
                                        <span className="text-[#f4f5f0] font-bold">
                                          {myBaseShPct}%
                                        </span>
                                      </div>
                                      <div
                                        className="h-2 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                                        style={{ backgroundImage: SEGMENTED_METER_BG }}
                                      >
                                        <div
                                          className="h-full bg-[#00e5ff]"
                                          style={{ width: `${myBaseShPct}%` }}
                                        />
                                      </div>
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between font-mono text-[9px] leading-none mb-1 spa-tabular">
                                        <span className="text-[#22f59e] font-bold">
                                          {myShowFlagshipVitals ? 'FLAGSHIP' : 'HULL'}
                                        </span>
                                        <span className="text-[#f4f5f0] font-bold">
                                          {myBaseHpPct}%
                                        </span>
                                      </div>
                                      <div
                                        className="h-2 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                                        style={{ backgroundImage: SEGMENTED_METER_BG }}
                                      >
                                        <div
                                          className="h-full bg-[#22f59e]"
                                          style={{ width: `${myBaseHpPct}%` }}
                                        />
                                      </div>
                                    </div>

                                    {isDualAssetMode && (
                                      <div>
                                        <div className="flex items-center justify-between font-mono text-[9px] leading-none mb-1 spa-tabular">
                                          <span className="text-[#ffb000] font-bold">
                                            {dualUsesCapital ? 'VAULT' : 'BASE'}
                                          </span>
                                          <span className="text-[#f4f5f0] font-bold">
                                            {myBaseVaultPct}%
                                          </span>
                                        </div>
                                        <div
                                          className="h-2 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                                          style={{ backgroundImage: SEGMENTED_METER_BG }}
                                        >
                                          <div
                                            className="h-full bg-[#ffb000]"
                                            style={{ width: `${myBaseVaultPct}%` }}
                                          />
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[#2b3040]/80 font-mono text-[10px] spa-tabular">
                                    <div className="bg-[#0b101b] border border-[#2b3040]/70 px-2 py-1">
                                      <div className="text-[8px] text-[#6c7589] uppercase">
                                        Ships
                                      </div>
                                      <div className="font-bold text-[#f4f5f0]">
                                        {resolvedMySeat.activeUnitCount}/{maxActiveUnitsPerSeat}
                                      </div>
                                    </div>
                                    <div className="bg-[#0b101b] border border-[#2b3040]/70 px-2 py-1">
                                      <div className="text-[8px] text-[#6c7589] uppercase">
                                        Harvesters
                                      </div>
                                      {myHarvesterStalled ? (
                                        <div className="font-extrabold text-[#ffb000]">0 STALLED</div>
                                      ) : (
                                        <div className="font-bold text-[#ffb000]">
                                          {resolvedMySeat.activeHarvesterCount}
                                        </div>
                                      )}
                                    </div>
                                    <div className="bg-[#0b101b] border border-[#2b3040]/70 px-2 py-1">
                                      <div className="text-[8px] text-[#6c7589] uppercase">
                                        Kills
                                      </div>
                                      <div className="font-bold text-[#00e5ff]">
                                        {resolvedMySeat.kills}
                                      </div>
                                    </div>
                                    <div className="bg-[#0b101b] border border-[#2b3040]/70 px-2 py-1">
                                      <div className="text-[8px] text-[#6c7589] uppercase">
                                        Harvested
                                      </div>
                                      <div className="font-bold text-[#22f59e]">
                                        ${resolvedMySeat.totalHarvested.toLocaleString()}
                                      </div>
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {/* 4x2 Battalion Command Deck */}
                          <div className="p-2 bg-[#060910] border border-[#2b3040]">
                            <ArenaCommandCard
                              embedded
                              status={status}
                              hud={hud}
                              mySeat={resolvedMySeat}
                              config={config}
                              activeLoadout={activeLoadout}
                              onDeploySquad={onDeploySquad}
                              activeBattalion={activeBattalion}
                              selectedSquadSlot={selectedSquadSlot}
                              onToggleBattalion={onToggleBattalion}
                              recentDeploySlot={recentDeploySlot}
                              deployCooldownEndMs={deployCooldownEndMs}
                              deployCooldownDurationMs={deployCooldownDurationMs}
                            />
                          </div>
                        </div>
                      )}

                      {/* Opponents / All Seats Telemetry Grid */}
                      {(resolvedMySeat ? opponentSeats : activeSeats).length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#9aa3b5]">
                            {resolvedMySeat ? 'Opposing Commanders' : 'Active Fleet Commanders'}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {(resolvedMySeat ? opponentSeats : activeSeats).map((seat) =>
                              renderSeatCard(seat)
                            )}
                          </div>
                        </div>
                      )}

                      {/* Full Live Telemetry Stream */}
                      <div className="flex-1 min-h-[140px] bg-[#05070c] border border-[#2b3040] flex flex-col overflow-hidden">
                        <div className="px-2.5 py-1.5 bg-[#0b101b] border-b border-[#2b3040] flex items-center justify-between font-mono text-[9px] uppercase tracking-wider">
                          <span className="font-bold text-[#9aa3b5]">[LIVE TELEMETRY STREAM]</span>
                          <span className="text-[#00e5ff]">
                            {resolvedMySeat ? '[FACTION FILTER]' : '[ALL SEATS]'}
                          </span>
                        </div>
                        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
                          {telemetryEvents.length === 0 ? (
                            <div className="text-center py-6 font-mono text-[10px] uppercase tracking-wider text-[#5c6475]">
                              Awaiting tactical combat telemetry events...
                            </div>
                          ) : (
                            telemetryEvents.map((entry) => (
                              <div
                                key={entry.id}
                                className="flex items-center gap-1.5 min-w-0 leading-tight"
                              >
                                <span className="font-mono text-[9px] spa-tabular text-[#5c6475] shrink-0">
                                  {entry.timestamp}
                                </span>
                                {entry.seatIndex !== null && (
                                  <span
                                    className="px-1 py-0.5 font-mono text-[8px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                                    style={{
                                      backgroundColor: seatColors[entry.seatIndex] ?? '#00e5ff',
                                    }}
                                  >
                                    S{entry.seatIndex + 1}
                                  </span>
                                )}
                                <span
                                  className="px-1 py-0.5 font-mono text-[8px] font-extrabold text-[#06070a] leading-none shrink-0"
                                  style={{ backgroundColor: TELEMETRY_TONE_BG[entry.tone] }}
                                >
                                  {entry.tag}
                                </span>
                                <span className="font-mono text-[10px] text-[#f4f5f0] uppercase truncate flex-1 min-w-0">
                                  {entry.message}
                                </span>
                                {entry.repeatCount > 1 && (
                                  <span className="px-1 py-0.5 bg-[#12141c] border border-[#2b3040] font-mono text-[8px] font-bold text-[#ffb000] leading-none shrink-0 spa-tabular">
                                    ×{entry.repeatCount}
                                  </span>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2 — LIVE FLEET COMMS & PARTY TERMINAL (Lazy-Mounted, Kept Alive While Match Active) */}
                  {shouldMountComms && (
                    <div
                      className={
                        activeTab === 'comms'
                          ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
                          : 'hidden'
                      }
                    >
                      <E2EECommsView
                        player={player}
                        drawerMode
                        isVisible={open && activeTab === 'comms'}
                        exitLabel="Resume Match"
                        onExit={() => onOpenChange(false)}
                        onJoinArenaRoom={onJoinArenaRoom}
                      />
                    </div>
                  )}

                  {/* TAB 3 — AUDIO & MATCH PREFERENCES */}
                  {activeTab === 'settings' && (
                    <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4 max-w-xl">
                      <TelemetryWell contentClassName="p-4 flex flex-col gap-3.5 text-xs">
                        <div className="flex items-center justify-between gap-3">
                          <Label
                            htmlFor="live-pause-dialogue"
                            className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
                          >
                            Match Dialogue &amp; Voice Barks
                          </Label>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] uppercase text-[var(--spa-text-muted)]">
                              {matchDialogueEnabled ? 'On' : 'Off'}
                            </span>
                            <Switch
                              id="live-pause-dialogue"
                              checked={matchDialogueEnabled}
                              onCheckedChange={(checked) =>
                                setSetting('matchDialogueEnabled', checked)
                              }
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <Label
                            htmlFor="live-pause-audio"
                            className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
                          >
                            Master Audio
                          </Label>
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] uppercase ${
                                audioMuted ? 'text-[#ff9bb0]' : 'text-[var(--spa-emerald)]'
                              }`}
                            >
                              {audioMuted ? 'Muted' : 'Active'}
                            </span>
                            <Switch
                              id="live-pause-audio"
                              checked={!audioMuted}
                              onCheckedChange={(checked) => setSetting('audioMuted', !checked)}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--spa-border-dim)]">
                          <Label className="text-[10px] uppercase text-[var(--spa-text-muted)] w-10 shrink-0">
                            SFX
                          </Label>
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
                          <span className="w-10 text-right text-[10px] text-[var(--spa-text-primary)] spa-tabular shrink-0">
                            {Math.round(sfxVolume * 100)}%
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <Label className="text-[10px] uppercase text-[var(--spa-text-muted)] w-10 shrink-0">
                            BGM
                          </Label>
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
                          <span className="w-10 text-right text-[10px] text-[var(--spa-text-primary)] spa-tabular shrink-0">
                            {Math.round(musicVolume * 100)}%
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--spa-border-dim)]">
                          <Label
                            htmlFor="live-pause-controls-ribbon"
                            className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
                          >
                            On-Canvas Controls Ribbon
                          </Label>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] uppercase text-[var(--spa-text-muted)]">
                              {showMatchControlsRibbon ? 'On' : 'Off'}
                            </span>
                            <Switch
                              id="live-pause-controls-ribbon"
                              checked={showMatchControlsRibbon}
                              onCheckedChange={(checked) =>
                                setSetting('showMatchControlsRibbon', checked)
                              }
                            />
                          </div>
                        </div>
                      </TelemetryWell>

                      {canAccessDiagnostics && (
                        <ChamferButton
                          type="button"
                          variant="telemetry"
                          size="sm"
                          onClick={toggleDiagnostics}
                          className="w-fit"
                        >
                          <Activity className="size-3.5 text-[#00e5ff]" />
                          <span>
                            {diagnosticsOpen
                              ? 'Hide Diagnostic Telemetry Overlay'
                              : 'Open Live Diagnostic Telemetry'}
                          </span>
                        </ChamferButton>
                      )}
                    </div>
                  )}
                </section>
              </TacticalFrame>
            </DialogPrimitive.Popup>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      </TooltipProvider>
    );
  }
);
ArenaMatchHud.displayName = 'ArenaMatchHud';
