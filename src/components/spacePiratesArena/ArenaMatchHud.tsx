// src/components/spacePiratesArena/ArenaMatchHud.tsx
// Universal Top-Right Live HUD Trigger Pill + Full-Tactical-Parity Live Pause Menu.
// Houses standard Arena/Campaign Telemetry, Comms & Audio tabs, plus the unified
// Practice Mode & Admin Practice Unit-Config Lab workbench tabs when matchMode === 'practice'.
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import {
  Activity,
  Anchor,
  BarChart3,
  Clock,
  Crosshair,
  LayoutGrid,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageSquare,
  MessageSquareOff,
  Monitor,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wrench,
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
  PracticeAction,
  type PracticeCommandInput,
  PracticeDeployScope,
  type PracticeRoomConfigInput,
  SPASeatSnapshot,
  SPAServerStateSnapshot,
  SeatKind,
  SkirmishMode,
} from '../../parsers/spacePiratesArenaCodec';
import { useCommsBadgeStore } from '../../services/commsService';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import type { MapDefinition } from '../../services/mapService';
import type {
  LoreAISnapshot,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPAUnitConfig,
} from '../../services/spaService';
import { isHouseAdminRole, type PlayerSession } from '../../services/walletService';
import { useClientSettingsUiStore } from '../common/ClientSettingsSidebar';
import { E2EECommsView } from '../comms/E2EECommsView';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  TacticalFrame,
  TacticalKeycap,
  TacticalTabBar,
  type TacticalTabItem,
  TelemetryWell,
} from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ArenaCommandCard } from './ArenaCommandCard';
import {
  PracticeSandboxPanel,
  type PracticeWaveBuilderState,
  createDefaultPracticeWaveState,
} from './practice/PracticeSandboxPanel';
import { PracticeUnitLibraryPanel } from './practice/PracticeUnitLibraryPanel';
import { PracticeSectorPanel } from './practice/PracticeSectorPanel';
import { PracticeFleetDockerPanel } from './practice/PracticeFleetDockerPanel';
import { PracticePilotLibraryPanel } from './practice/PracticePilotLibraryPanel';

// Compile-time guarded lazy Admin Unit Config Lab — completely tree-shaken from player builds
const LazyAdminPracticeUnitsTab = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('../admin/AdminPracticeUnitsTab').then((m) => ({
        default: m.AdminPracticeUnitsTab,
      }))
    )
  : null;

export type ArenaMatchPauseTab =
  | 'sandbox'
  | 'unit-config'
  | 'unit-library'
  | 'fleet-docker'
  | 'pilot-library'
  | 'sector'
  | 'telemetry'
  | 'comms'
  | 'settings';

export interface ArenaMatchHudProps {
  player: PlayerSession;
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  latestStateRef?: React.MutableRefObject<SPAServerStateSnapshot | null>;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  /** Controlled open state of the live pause & telemetry pop-out modal */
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
  roomOpen?: boolean;
  onSetRoomOpen?: (open: boolean) => void;
  matchMode?: 'pve' | 'pvp' | 'practice';
  /** Enables the Admin Practice & Unit Config Lab tabs inside the Pause Menu (admin builds + house admin role only) */
  adminPracticeLab?: boolean;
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
  /** Practice Mode & Admin Practice Lab configuration props */
  loreAI?: LoreAISnapshot | null;
  loadouts?: SPAPlayerLoadout[];
  arenaMaps?: MapDefinition[];
  activePracticeConfig?: PracticeRoomConfigInput | null;
  showCompactPracticeDps?: boolean;
  onToggleCompactPracticeDps?: (show: boolean) => void;
  onSendPracticeCommand?: (cmd: PracticeCommandInput, seatIndex?: number) => void;
  onApplyPracticeConfig?: (
    cfg: PracticeRoomConfigInput,
    selectedMap: MapDefinition | null,
    closeAfter?: boolean
  ) => void;
  onLoadoutSaved?: (saved: SPAPlayerLoadout) => void;
  onAdminUnitsConfigSaved?: () => Promise<void>;
  onRespawnPracticeWithLatestConfig?: () => void;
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

const PAUSE_DIALOG_POPUP_CLASS =
  'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[80] w-[min(96vw,1380px)] h-[min(92vh,860px)]';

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
    roomOpen = true,
    onSetRoomOpen,
    matchMode = 'pve',
    adminPracticeLab = false,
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
    loreAI = null,
    loadouts = [],
    arenaMaps = [],
    activePracticeConfig = null,
    showCompactPracticeDps = true,
    onToggleCompactPracticeDps,
    onSendPracticeCommand,
    onApplyPracticeConfig,
    onLoadoutSaved,
    onAdminUnitsConfigSaved,
    onRespawnPracticeWithLatestConfig,
  }) => {
    const isPracticeMode = matchMode === 'practice' || hud.matchMode === 'practice';
    const isPracticeGuest = isPracticeMode && !isHost;
    const guestSeat = useMemo(
      () =>
        hud.seats.find(
          (s) => s.seatIndex === 2 && s.occupied && s.kind === SeatKind.Human
        ) ?? null,
      [hud.seats]
    );
    const isAdminLabActive = Boolean(
      __ENABLE_ADMIN_TOOLS__ &&
        isPracticeMode &&
        isHost &&
        adminPracticeLab &&
        isHouseAdminRole(player.role) &&
        LazyAdminPracticeUnitsTab
    );

    const defaultTab: ArenaMatchPauseTab = isPracticeGuest
      ? 'unit-library'
      : isAdminLabActive
      ? 'unit-config'
      : isPracticeMode
      ? 'sandbox'
      : 'telemetry';

    const [activeTab, setActiveTab] = useState<ArenaMatchPauseTab>(defaultTab);
    const [commsMountedForPlayerId, setCommsMountedForPlayerId] = useState<number | null>(null);
    const [confirmExit, setConfirmExit] = useState(false);

    // Persistent Practice Sandbox wave builder state (survives opening/closing pause menu & tab switches)
    const [waveState, setWaveState] = useState<PracticeWaveBuilderState>(() =>
      createDefaultPracticeWaveState(config, hud.arenaWidth, hud.arenaHeight)
    );
    const [editingUnitClass, setEditingUnitClass] = useState<string | null>(null);
    const [inspectingPilotId, setInspectingPilotId] = useState<number | null>(null);
    const [adminAllUnits, setAdminAllUnits] = useState<Record<string, SPAUnitConfig> | null>(null);

    const resolvedMySeatIndex =
      mySeat?.seatIndex ??
      hud.seats.find((s) => s && s.kind === SeatKind.Human && s.playerId === player.id)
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

    // Switch default tab cleanly when entering/leaving Practice or Admin Practice Lab
    useEffect(() => {
      setActiveTab(defaultTab);
    }, [defaultTab]);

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

    const handleEditUnitFromLibrary = useCallback((unitClass: string) => {
      setEditingUnitClass(unitClass);
      setActiveTab('unit-config');
    }, []);

    const handleInspectPilotFromDocker = useCallback((pilotId: number) => {
      setInspectingPilotId(pilotId);
      setActiveTab('pilot-library');
    }, []);

    const navTabs = useMemo<TacticalTabItem<ArenaMatchPauseTab>[]>(() => {
      if (!isPracticeMode) {
        return [
          { id: 'telemetry', label: 'Telemetry', icon: <BarChart3 className="size-3" />, accent: 'cyan' },
          {
            id: 'comms',
            label: 'Comms & Party',
            icon: <Radio className="size-3" />,
            accent: 'emerald',
            badge:
              unreadComms > 0 ? (
                <span className="px-1 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold leading-none spa-tabular">
                  {unreadComms > 99 ? '99+' : unreadComms}
                </span>
              ) : undefined,
          },
          { id: 'settings', label: 'Audio & Match', icon: <SlidersHorizontal className="size-3" />, accent: 'amber' },
        ];
      }

      if (isPracticeGuest) {
        return [
          { id: 'unit-library', label: 'Unit Library', icon: <LayoutGrid className="size-3" />, accent: 'cyan' },
          { id: 'pilot-library', label: 'Pilot Library', icon: <Users className="size-3" />, accent: 'emerald' },
          { id: 'telemetry', label: 'Telemetry', icon: <BarChart3 className="size-3" />, accent: 'cyan' },
          {
            id: 'comms',
            label: 'Comms',
            icon: <Radio className="size-3" />,
            accent: 'emerald',
            badge:
              unreadComms > 0 ? (
                <span className="px-1 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold leading-none spa-tabular">
                  {unreadComms > 99 ? '99+' : unreadComms}
                </span>
              ) : undefined,
          },
          { id: 'settings', label: 'Audio', icon: <SlidersHorizontal className="size-3" />, accent: 'amber' },
        ];
      }

      const items: TacticalTabItem<ArenaMatchPauseTab>[] = [
        {
          id: 'sandbox',
          label: 'Sandbox',
          icon: <Crosshair className="size-3" />,
          accent: 'amber',
          badge:
            (hud.practiceTelemetry?.activeEnemyCount ?? 0) > 0
              ? hud.practiceTelemetry?.activeEnemyCount
              : undefined,
        },
      ];

      if (isAdminLabActive) {
        items.push({
          id: 'unit-config',
          label: 'Unit Config',
          icon: <Wrench className="size-3" />,
          accent: 'amber',
        });
      }

      items.push(
        { id: 'unit-library', label: 'Unit Library', icon: <LayoutGrid className="size-3" />, accent: 'cyan' },
        { id: 'fleet-docker', label: 'Fleet Docker', icon: <Anchor className="size-3" />, accent: 'amber' },
        { id: 'pilot-library', label: 'Pilot Library', icon: <Users className="size-3" />, accent: 'emerald' },
        { id: 'sector', label: 'Sector', icon: <MapIcon className="size-3" />, accent: 'cyan' },
        { id: 'telemetry', label: 'Telemetry', icon: <BarChart3 className="size-3" />, accent: 'cyan' },
        {
          id: 'comms',
          label: 'Comms',
          icon: <Radio className="size-3" />,
          accent: 'emerald',
          badge:
            unreadComms > 0 ? (
              <span className="px-1 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold leading-none spa-tabular">
                {unreadComms > 99 ? '99+' : unreadComms}
              </span>
            ) : undefined,
        },
        { id: 'settings', label: 'Audio', icon: <SlidersHorizontal className="size-3" />, accent: 'amber' }
      );
      return items;
    }, [isPracticeMode, isPracticeGuest, isAdminLabActive, hud.practiceTelemetry?.activeEnemyCount, unreadComms]);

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

    const practiceScopeLabel =
      hud.practiceTelemetry?.deployScope === PracticeDeployScope.FULL_FLEET
        ? 'FLEET'
        : hud.practiceTelemetry?.deployScope === PracticeDeployScope.SQUAD
        ? 'SQUAD'
        : 'SOLO';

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
        <TelemetryWell
          key={idx}
          compact
          tone={seat.eliminated ? 'danger' : nearCapitalGoal ? 'amber' : 'default'}
          pipColor={seat.eliminated ? '#ff3b5c' : color}
          className={seat.eliminated ? 'opacity-75' : undefined}
          contentClassName="pl-3 pr-2 py-2 min-w-0"
        >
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
                  <div className="spa-meter-track h-2 border">
                    <div className="h-full bg-[#00e5ff]" style={{ width: `${shPct}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                    <span className="text-[#22f59e] font-bold">HULL</span>
                    <span className="text-[#f4f5f0]">{hpPct}%</span>
                  </div>
                  <div className="spa-meter-track h-2 border">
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
        </TelemetryWell>
      );
    };

    return (
      <TooltipProvider delay={150}>
        {/* Tactical Armored Top-Right Live HUD Trigger Dock */}
        <div
          aria-label="Live Match HUD Trigger"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.stopPropagation()}
          className="fixed top-2 right-3 z-20 select-none p-[5px]"
        >
          <span
            aria-hidden="true"
            className={cn(
              'spa-inlet-chrome spa-inlet-chrome-compact',
              isPracticeMode ? 'spa-inlet-tone-amber' : 'spa-inlet-tone-cyan'
            )}
          />
          <div className="relative z-10 flex items-center gap-1.5 bg-[rgba(7,10,18,0.96)] px-2.5 py-1">
            <span
              title={`Link Status: ${status.toUpperCase()}`}
              className={`inline-block size-2 shrink-0 border border-[#06070a] ${
                status === 'connected' ? 'bg-[#22f59e]' : 'bg-[#ffb000]'
              }`}
            />

            {isPracticeMode ? (
              <div className="flex items-center gap-1.5 font-mono leading-none">
                <span className="relative h-5 px-2.5 inline-flex items-center text-[9px] font-display font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                  <span aria-hidden="true" className="spa-nav-pill-bg spa-nav-pill-bg-sm" />
                  <span className="relative z-10">
                    {isAdminLabActive ? 'UNIT LAB' : 'PRACTICE'} · {practiceScopeLabel}
                  </span>
                </span>
                <span className="text-[10px] text-[var(--spa-text-secondary)] spa-tabular">
                  AI <strong className="text-white">{hud.practiceTelemetry?.activeEnemyCount ?? 0}</strong>
                </span>
              </div>
            ) : (
              <>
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
              </>
            )}

            <div className="flex items-center gap-1 pl-1.5 border-l border-[#2b3040]">
              {isAdminLabActive && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="Open Admin Unit Config Workbench"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          handleOpenToTab('unit-config');
                        }}
                        className="size-6 spa-icon-bezel-btn spa-icon-bezel-active-amber text-[var(--spa-amber-hot)] cursor-pointer"
                      />
                    }
                  >
                    <Wrench className="size-3" />
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="font-mono text-[10px]">
                    Admin Unit Config Workbench
                  </TooltipContent>
                </Tooltip>
              )}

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
                    <ChamferButton
                      type="button"
                      variant={isPracticeMode ? 'primary' : 'telemetry'}
                      size="xs"
                      aria-label="Open Live Pause & Configuration Menu (Shift)"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleOpenToTab(defaultTab);
                      }}
                      className="h-6"
                    />
                  }
                >
                  {isPracticeMode ? (
                    <Crosshair className="size-3 shrink-0" />
                  ) : (
                    <Menu className="size-3 text-[#00e5ff] shrink-0" />
                  )}
                  <span>{isAdminLabActive ? 'LAB' : isPracticeMode ? 'PRACTICE' : 'HUD'}</span>
                  <TacticalKeycap
                    hotkey="SHIFT"
                    size="xs"
                    tone={isPracticeMode ? 'amber' : 'cyan'}
                    className="ml-0.5"
                  />
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  {isAdminLabActive
                    ? 'Open Admin Practice & Unit Config Lab (SHIFT)'
                    : isPracticeMode
                    ? 'Open Practice Controls, Libraries & Pause Menu (SHIFT)'
                    : 'Open Live Telemetry, Comms & Pause Menu (SHIFT)'}
                </TooltipContent>
              </Tooltip>
            </div>
          </div>
        </div>

        {/* Universal Live Pause Menu & Practice / Admin Lab Workbench Dialog */}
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
            {/* Subtle flat scrim (zero backdrop-filter) so the live 60Hz battle stays clearly viewable */}
            <DialogPrimitive.Backdrop
              data-slot="dialog-overlay"
              className="fixed inset-0 isolate z-[80] bg-[rgba(3,5,10,0.38)] transition-opacity duration-75 ease-linear data-ending-style:opacity-0 data-starting-style:opacity-0"
            />
            <DialogPrimitive.Popup
              data-slot="dialog-content"
              className={cn(
                PAUSE_DIALOG_POPUP_CLASS,
                'outline-none transition-opacity duration-75 ease-linear data-ending-style:opacity-0 data-starting-style:opacity-0'
              )}
            >
              <TacticalFrame
                variant="bulkhead"
                chamfer="md"
                accent={isPracticeMode ? 'amber' : 'cyan'}
                microgrid
                className="w-full h-full shadow-[0_22px_58px_rgba(0,0,0,0.92)]"
                contentClassName="h-full min-h-0 flex flex-col overflow-hidden bg-[#070a12] text-[#f4f5f0]"
              >
                {/* ARMORED HEADER RAIL (3-slice bulkhead_rail.webp) */}
                <header className="relative shrink-0 h-11 px-3.5 bg-[var(--spa-bg-obsidian)] flex items-center justify-between gap-2 overflow-hidden">
                  <span aria-hidden="true" className="spa-rail-top-bg" />

                  <div className="relative z-10 flex items-center gap-2 min-w-0">
                    <span
                      title={`Link Status: ${status.toUpperCase()}`}
                      className={`inline-block size-2 shrink-0 border border-[#06070a] ${
                        status === 'connected' ? 'bg-[#22f59e]' : 'bg-[#ffb000]'
                      }`}
                    />
                    <div
                      className={`inline-flex items-center gap-1 font-mono font-extrabold text-[15px] leading-none spa-tabular shrink-0 ${
                        timerUrgent
                          ? 'text-[#ff3b5c]'
                          : hasTimeLimit
                          ? 'text-[#ffb000]'
                          : 'text-[#00e5ff]'
                      }`}
                    >
                      {hasTimeLimit && <Clock className="size-3.5 shrink-0" />}
                      <span>{timerStr}</span>
                    </div>

                    <div className="flex items-center gap-1.5 min-w-0 pl-2 border-l border-[#2b3040]">
                      <DialogPrimitive.Title className="font-display text-[11px] font-bold uppercase tracking-[0.12em] text-[#f4f5f0] truncate [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]">
                        {isAdminLabActive
                          ? 'ADMIN PRACTICE & UNIT CONFIG LAB'
                          : isPracticeMode
                          ? 'PRACTICE COMMAND DECK'
                          : missionTitle
                          ? `${missionLabel ? `${missionLabel} · ` : ''}${missionTitle}`
                          : `ROOM ${roomId || hud.roomId || 'ARENA'} · R${Math.max(1, roundNumber)}`}
                      </DialogPrimitive.Title>

                      <span className="relative h-5 px-2.5 inline-flex items-center font-mono text-[9px] font-bold uppercase shrink-0">
                        <span aria-hidden="true" className="spa-nav-pill-bg spa-nav-pill-bg-sm" />
                        <span
                          className={cn(
                            'relative z-10',
                            isPracticeMode || hud.skirmishMode === SkirmishMode.FlagshipBattle
                              ? 'text-[var(--spa-amber-hot)]'
                              : 'text-[var(--spa-cyan)]'
                          )}
                        >
                          {isPracticeMode
                            ? `${practiceScopeLabel} · ${hud.practiceTelemetry?.activeEnemyCount ?? 0} AI`
                            : hud.skirmishMode === SkirmishMode.FlagshipBattle
                            ? 'FLAGSHIP'
                            : 'BASE DEF'}
                        </span>
                      </span>

                      {!resolvedMySeat && (
                        <span className="px-1.5 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold uppercase shrink-0">
                          OBS
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="relative z-10 flex items-center gap-1.5 shrink-0">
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
                          aria-label="Close Live Pause Menu (Shift)"
                          className="size-7 spa-icon-bezel-btn spa-icon-bezel-hover-danger text-[#9aa3b5] hover:text-[#ff9bb0] cursor-pointer"
                        />
                      }
                    >
                      <X className="size-3.5" />
                    </DialogPrimitive.Close>
                  </div>
                </header>

                {/* TACTICAL INTERLOCKING TAB BAR */}
                <div className="shrink-0 px-3 pt-2 bg-[#060910]">
                  <TacticalTabBar
                    size="sm"
                    items={navTabs}
                    value={activeTab}
                    onChange={setActiveTab}
                  />
                </div>

                {/* MAIN WORKSPACE */}
                <section className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#080b13] overflow-hidden">
                  {/* PRACTICE TAB — SANDBOX CONTROLS (Host only) */}
                  {isPracticeMode && isHost && activeTab === 'sandbox' && config && onSendPracticeCommand && (
                    <PracticeSandboxPanel
                      config={config}
                      loreAI={loreAI}
                      telemetry={hud.practiceTelemetry}
                      waveState={waveState}
                      onWaveStateChange={handleWaveStateChange}
                      showCompactDpsHud={showCompactPracticeDps}
                      onToggleCompactDpsHud={(show) => onToggleCompactPracticeDps?.(show)}
                      onSendCommand={onSendPracticeCommand}
                      onRespawnWithLatestConfig={onRespawnPracticeWithLatestConfig}
                      isHost={isHost}
                      guestSeat={guestSeat}
                      roomOpen={roomOpen}
                      onSetRoomOpen={onSetRoomOpen}
                    />
                  )}

                  {/* ADMIN LAB TAB — LIVE UNIT CONFIG WORKBENCH */}
                  {isAdminLabActive &&
                    activeTab === 'unit-config' &&
                    LazyAdminPracticeUnitsTab && (
                      <Suspense
                        fallback={
                          <div className="flex-1 min-h-0 flex items-center justify-center font-mono text-xs uppercase tracking-[0.18em] text-[var(--spa-amber-hot)]">
                            Mounting Unit Config Workbench...
                          </div>
                        }
                      >
                        <LazyAdminPracticeUnitsTab
                          dialogOpen={open}
                          initialSelectedUnitClass={editingUnitClass ?? livePilotedUnitClass}
                          onPilotUnitLive={handlePilotSoloUnit}
                          onSpawnEnemyUnit={handleSpawnEnemyUnit}
                          onUnitsConfigSaved={async () => {
                            await onAdminUnitsConfigSaved?.();
                          }}
                          onRespawnWithLatestConfig={() => {
                            onRespawnPracticeWithLatestConfig?.();
                          }}
                          onAdminAllUnitsLoaded={setAdminAllUnits}
                        />
                      </Suspense>
                    )}

                  {/* PRACTICE TAB — 2:3 UNIT COLLECTOR CARD LIBRARY */}
                  {isPracticeMode && activeTab === 'unit-library' && config && (
                    <PracticeUnitLibraryPanel
                      config={config}
                      allUnits={isAdminLabActive ? adminAllUnits : null}
                      activeUnitClass={livePilotedUnitClass}
                      isHost={isHost}
                      guestSeat={guestSeat}
                      onPilotSoloUnit={handlePilotSoloUnit}
                      onSpawnEnemyUnit={isHost ? handleSpawnEnemyUnit : undefined}
                      onSetGuestUnit={isHost && guestSeat ? handleSetGuestUnit : undefined}
                      onEditUnitConfig={isAdminLabActive ? handleEditUnitFromLibrary : undefined}
                    />
                  )}

                  {/* PRACTICE TAB — EMBEDDED LIVE FLEET DOCKER (Host only) */}
                  {isPracticeMode && isHost && activeTab === 'fleet-docker' && config && (
                    <PracticeFleetDockerPanel
                      config={config}
                      loadouts={loadouts}
                      initialSlot={activeLoadout?.slotIndex ?? 1}
                      onLoadoutSaved={onLoadoutSaved}
                      onDeployFullFleet={handleDeployFullFleet}
                      onDeploySquad={handleDeployPracticeSquad}
                      onInspectPilot={handleInspectPilotFromDocker}
                    />
                  )}

                  {/* PRACTICE TAB — EMBEDDED PILOT & KIT LIBRARY */}
                  {isPracticeMode && activeTab === 'pilot-library' && config && (
                    <PracticePilotLibraryPanel
                      config={config}
                      loadouts={loadouts}
                      initialPilotId={inspectingPilotId}
                      activeUnitClass={livePilotedUnitClass}
                      onTestPilotSolo={handleTestPilotSolo}
                    />
                  )}

                  {/* PRACTICE TAB — SCOPE & COMBAT SECTOR (Host only) */}
                  {isPracticeMode && isHost && activeTab === 'sector' && config && onApplyPracticeConfig && (
                    <PracticeSectorPanel
                      config={config}
                      loadouts={loadouts}
                      initialArenaMaps={arenaMaps}
                      initialConfig={activePracticeConfig}
                      showInlineApplyBar
                      applyLabel="Apply & Respawn Live"
                      onApplyConfig={(cfg, map) => onApplyPracticeConfig(cfg, map, true)}
                    />
                  )}

                  {/* UNIVERSAL TAB — FULL TELEMETRY & FLEET METRICS */}
                  {activeTab === 'telemetry' && (
                    <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-2.5">
                      {/* Capital Victory Race Track */}
                      {hasBankEconomy && capitalRaceGoal > 0 && (
                        <TelemetryWell
                          compact
                          tone="amber"
                          label="Capital Victory Race"
                          unit={`GOAL $${capitalRaceGoal.toLocaleString()}`}
                          contentClassName="px-2.5 py-2"
                        >
                          <div className="relative spa-meter-track h-2.5 mt-1 border overflow-hidden">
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
                                      className="absolute inset-y-0 w-[4px] -ml-[2px] opacity-45"
                                      style={{
                                        left: `${projectedPct}%`,
                                        backgroundColor: seatColor,
                                      }}
                                    />
                                  )}
                                  <span
                                    title={`S${seat.seatIndex + 1} ${seat.username}: $${seat.resourceCurrent.toLocaleString()}`}
                                    className="absolute inset-y-0 w-[5px] -ml-[2.5px] border-x border-[#06070a]"
                                    style={{
                                      left: `${currentPct}%`,
                                      backgroundColor: seatColor,
                                    }}
                                  />
                                </React.Fragment>
                              );
                            })}
                          </div>
                        </TelemetryWell>
                      )}

                      {/* Your Seat Telemetry Core */}
                      {resolvedMySeat && (
                        <TelemetryWell
                          tone={resolvedMySeat.eliminated ? 'danger' : 'cyan'}
                          pipColor={resolvedMySeat.eliminated ? '#ff3b5c' : mySeatColor}
                          className="shrink-0"
                          contentClassName="pl-3.5 pr-2.5 py-2.5 flex flex-col gap-2"
                        >
                          <div className="flex items-center justify-between gap-2 leading-none">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                                style={{
                                  backgroundColor: resolvedMySeat.eliminated
                                    ? '#ff3b5c'
                                    : mySeatColor,
                                }}
                              >
                                S{resolvedMySeat.seatIndex + 1}
                              </span>
                              <span className="font-mono text-[11px] font-bold uppercase tracking-wide truncate text-[#f4f5f0]">
                                {resolvedMySeat.username ||
                                  `COMMANDER ${resolvedMySeat.seatIndex + 1}`}
                              </span>
                              {resolvedMySeat.seriesWins > 0 && (
                                <span className="px-1 py-0.5 bg-[#12141c] border border-[#ffb000]/80 text-[#ffb000] font-mono text-[8px] font-bold leading-none spa-tabular shrink-0">
                                  ★{resolvedMySeat.seriesWins}
                                </span>
                              )}
                            </div>

                            {!resolvedMySeat.eliminated && resolvedMySeat.resourceMax > 0 && (
                              <div className="flex items-baseline gap-1 shrink-0 spa-tabular">
                                <span className="font-mono text-[15px] font-extrabold text-[#ffb000]">
                                  ${resolvedMySeat.resourceCurrent.toLocaleString()}
                                </span>
                                {resolvedMySeat.inTransitCargo > 0 && (
                                  <span className="px-1 py-0.5 bg-[#06070a] border border-[#22f59e]/80 text-[#22f59e] font-mono text-[8px] font-bold">
                                    +${resolvedMySeat.inTransitCargo.toLocaleString()}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          {resolvedMySeat.eliminated ? (
                            <div className="py-1.5 text-center bg-[#06070a] spa-hazard-hatch-danger border border-[#ff3b5c] text-[#ff3b5c] font-mono text-[9px] font-extrabold uppercase tracking-wider">
                              [{formatEliminationLabel(resolvedMySeat.eliminationReason)}]
                            </div>
                          ) : (
                            <>
                              <div
                                className={`grid gap-1.5 ${
                                  isDualAssetMode ? 'grid-cols-3' : 'grid-cols-2'
                                }`}
                              >
                                <div>
                                  <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                                    <span className="text-[#00e5ff] font-bold">SHIELD</span>
                                    <span className="text-[#f4f5f0] font-bold">
                                      {myBaseShPct}%
                                    </span>
                                  </div>
                                  <div className="spa-meter-track h-2 border">
                                    <div
                                      className="h-full bg-[#00e5ff]"
                                      style={{ width: `${myBaseShPct}%` }}
                                    />
                                  </div>
                                </div>

                                <div>
                                  <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                                    <span className="text-[#22f59e] font-bold">
                                      {myShowFlagshipVitals ? 'FLAGSHIP' : 'HULL'}
                                    </span>
                                    <span className="text-[#f4f5f0] font-bold">
                                      {myBaseHpPct}%
                                    </span>
                                  </div>
                                  <div className="spa-meter-track h-2 border">
                                    <div
                                      className="h-full bg-[#22f59e]"
                                      style={{ width: `${myBaseHpPct}%` }}
                                    />
                                  </div>
                                </div>

                                {isDualAssetMode && (
                                  <div>
                                    <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                                      <span className="text-[#ffb000] font-bold">
                                        {dualUsesCapital ? 'VAULT' : 'BASE'}
                                      </span>
                                      <span className="text-[#f4f5f0] font-bold">
                                        {myBaseVaultPct}%
                                      </span>
                                    </div>
                                    <div className="spa-meter-track h-2 border">
                                      <div
                                        className="h-full bg-[#ffb000]"
                                        style={{ width: `${myBaseVaultPct}%` }}
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>

                              <div className="grid grid-cols-4 gap-1.5 pt-1.5 border-t border-[#2b3040]/80 font-mono text-[9px] spa-tabular">
                                <TelemetryWell compact label="Ships" contentClassName="px-1.5 py-1">
                                  <div className="font-bold text-[#f4f5f0]">
                                    {resolvedMySeat.activeUnitCount}/{maxActiveUnitsPerSeat}
                                  </div>
                                </TelemetryWell>
                                <TelemetryWell compact label="Harv" contentClassName="px-1.5 py-1">
                                  {myHarvesterStalled ? (
                                    <div className="font-extrabold text-[#ffb000]">0 STALL</div>
                                  ) : (
                                    <div className="font-bold text-[#ffb000]">
                                      {resolvedMySeat.activeHarvesterCount}
                                    </div>
                                  )}
                                </TelemetryWell>
                                <TelemetryWell compact label="Kills" contentClassName="px-1.5 py-1">
                                  <div className="font-bold text-[#00e5ff]">
                                    {resolvedMySeat.kills}
                                  </div>
                                </TelemetryWell>
                                <TelemetryWell compact label="Haul" contentClassName="px-1.5 py-1">
                                  <div className="font-bold text-[#22f59e] truncate">
                                    ${resolvedMySeat.totalHarvested.toLocaleString()}
                                  </div>
                                </TelemetryWell>
                              </div>
                            </>
                          )}
                        </TelemetryWell>
                      )}

                      {/* 4x2 Battalion Command Deck */}
                      {resolvedMySeat && (
                        <TacticalFrame
                          variant="well"
                          chamfer="sm"
                          className="shrink-0"
                          contentClassName="p-1.5"
                        >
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
                        </TacticalFrame>
                      )}

                      {/* Opponents / All Seats Grid */}
                      {(resolvedMySeat ? opponentSeats : activeSeats).length > 0 && (
                        <div className="shrink-0 flex flex-col gap-1">
                          <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#9aa3b5]">
                            {resolvedMySeat ? 'Opposing Commanders' : 'Active Fleet Commanders'}
                          </div>
                          <div
                            className={`grid gap-1.5 ${
                              (resolvedMySeat ? opponentSeats : activeSeats).length === 1
                                ? 'grid-cols-1'
                                : 'grid-cols-2'
                            }`}
                          >
                            {(resolvedMySeat ? opponentSeats : activeSeats).map((seat) =>
                              renderSeatCard(seat)
                            )}
                          </div>
                        </div>
                      )}

                      {/* Live Telemetry Event Stream */}
                      <TacticalFrame
                        variant="well"
                        chamfer="sm"
                        accent="cyan"
                        headerLeft={<span>Live Telemetry Stream</span>}
                        headerRight={
                          <span className="text-[var(--spa-cyan)]">
                            {resolvedMySeat ? 'FACTION' : 'ALL'}
                          </span>
                        }
                        className="flex-1 min-h-[120px]"
                        contentClassName="overflow-y-auto p-2 flex flex-col gap-0.5"
                      >
                        {telemetryEvents.length === 0 ? (
                          <div className="text-center py-4 font-mono text-[9px] uppercase tracking-wider text-[#5c6475]">
                            Awaiting tactical combat telemetry...
                          </div>
                        ) : (
                          telemetryEvents.map((entry) => (
                            <div
                              key={entry.id}
                              className="flex items-center gap-1 min-w-0 leading-tight"
                            >
                              <span className="font-mono text-[8px] spa-tabular text-[#5c6475] shrink-0">
                                {entry.timestamp}
                              </span>
                              {entry.seatIndex !== null && (
                                <span
                                  className="px-1 py-0 font-mono text-[8px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                                  style={{
                                    backgroundColor: seatColors[entry.seatIndex] ?? '#00e5ff',
                                  }}
                                >
                                  S{entry.seatIndex + 1}
                                </span>
                              )}
                              <span
                                className="px-1 py-0 font-mono text-[8px] font-extrabold text-[#06070a] leading-none shrink-0"
                                style={{ backgroundColor: TELEMETRY_TONE_BG[entry.tone] }}
                              >
                                {entry.tag}
                              </span>
                              <span className="font-mono text-[9px] text-[#f4f5f0] uppercase truncate flex-1 min-w-0">
                                {entry.message}
                              </span>
                              {entry.repeatCount > 1 && (
                                <span className="px-1 py-0 bg-[#12141c] border border-[#2b3040] font-mono text-[8px] font-bold text-[#ffb000] leading-none shrink-0 spa-tabular">
                                  ×{entry.repeatCount}
                                </span>
                              )}
                            </div>
                          ))
                        )}
                      </TacticalFrame>
                    </div>
                  )}

                  {/* UNIVERSAL TAB — LIVE FLEET COMMS & PARTY TERMINAL */}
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

                  {/* UNIVERSAL TAB — AUDIO & MATCH PREFERENCES */}
                  {activeTab === 'settings' && (
                    <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3">
                      <TelemetryWell contentClassName="p-3 flex flex-col gap-3 text-xs">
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

                        <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-[var(--spa-border-dim)]">
                          <Label className="text-[10px] uppercase text-[var(--spa-text-muted)] w-9 shrink-0">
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
                          <span className="w-9 text-right text-[10px] text-[var(--spa-text-primary)] spa-tabular shrink-0">
                            {Math.round(sfxVolume * 100)}%
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <Label className="text-[10px] uppercase text-[var(--spa-text-muted)] w-9 shrink-0">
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
                          <span className="w-9 text-right text-[10px] text-[var(--spa-text-primary)] spa-tabular shrink-0">
                            {Math.round(musicVolume * 100)}%
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-[var(--spa-border-dim)]">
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

                      <div className="flex flex-wrap items-center gap-2">
                        <ChamferButton
                          type="button"
                          variant="telemetry"
                          size="xs"
                          onClick={() => {
                            onOpenChange(false);
                            useClientSettingsUiStore.getState().openSidebar();
                          }}
                        >
                          <Monitor className="size-3 text-[var(--spa-cyan)]" />
                          <span>Graphics &amp; Pacing</span>
                        </ChamferButton>

                        {onOpenSettings && (
                          <ChamferButton
                            type="button"
                            variant="telemetry"
                            size="xs"
                            onClick={() => {
                              onOpenChange(false);
                              onOpenSettings();
                            }}
                          >
                            <SlidersHorizontal className="size-3 text-[var(--spa-amber-hot)]" />
                            <span>Engine Settings</span>
                          </ChamferButton>
                        )}

                        {canAccessDiagnostics && (
                          <ChamferButton
                            type="button"
                            variant="telemetry"
                            size="xs"
                            onClick={toggleDiagnostics}
                          >
                            <Activity className="size-3 text-[#00e5ff]" />
                            <span>{diagnosticsOpen ? 'Hide Diagnostics' : 'Diagnostics'}</span>
                          </ChamferButton>
                        )}
                      </div>
                    </div>
                  )}
                </section>

                {/* PINNED ARMORED COMMAND FOOTER (3-slice bottom_bulkhead_rail.webp) */}
                <footer className="relative shrink-0 px-3.5 py-2.5 bg-[var(--spa-bg-obsidian)] flex flex-col gap-1.5 overflow-hidden">
                  <span aria-hidden="true" className="spa-rail-bottom-bg" />

                  {retryError && (
                    <div className="relative z-10 h-7 px-5 flex items-center justify-center font-mono text-[10px] text-[#ffb4c2]">
                      <span aria-hidden="true" className="spa-alert-bay-bg" />
                      <span className="relative z-10 truncate">{retryError}</span>
                    </div>
                  )}

                  {confirmExit && !isCampaignMode && onExitToMenu ? (
                    <div className="relative z-10 flex items-center justify-between gap-2 px-2.5 py-1 bg-[#16080d] border border-[#ff3b5c]">
                      <span className="font-mono text-[10px] text-[#ffb4c2] truncate">
                        {isHost && matchMode === 'pvp'
                          ? 'Close room for all players & exit?'
                          : isPracticeMode
                          ? 'Exit Practice sandbox to Main Menu?'
                          : 'Forfeit seat & exit to menu?'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <ChamferButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setConfirmExit(false)}
                        >
                          Cancel
                        </ChamferButton>
                        <ChamferButton
                          type="button"
                          variant="danger"
                          size="xs"
                          onClick={onExitToMenu}
                        >
                          Confirm Exit
                        </ChamferButton>
                      </div>
                    </div>
                  ) : (
                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-1.5">
                      <ChamferButton
                        type="button"
                        variant="primary"
                        size="xs"
                        disabled={retrying}
                        onClick={() => onOpenChange(false)}
                      >
                        <span>Resume</span>
                        <TacticalKeycap hotkey="SHIFT" size="xs" tone="amber" className="ml-1" />
                      </ChamferButton>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {isPracticeMode && onSendPracticeCommand && (
                          <>
                            <ChamferButton
                              type="button"
                              variant="telemetry"
                              size="xs"
                              onClick={() =>
                                onSendPracticeCommand(
                                  { action: PracticeAction.RESET_PLAYER },
                                  isPracticeGuest ? 2 : undefined
                                )
                              }
                            >
                              <RotateCcw className="size-3 text-[var(--spa-emerald)]" />
                              <span>Reset</span>
                            </ChamferButton>
                            {isHost && (
                              <ChamferButton
                                type="button"
                                variant="telemetry"
                                size="xs"
                                onClick={() =>
                                  onSendPracticeCommand({ action: PracticeAction.CLEAR_ENEMIES })
                                }
                              >
                                <Trash2 className="size-3 text-[var(--spa-danger)]" />
                                <span>Clear AI</span>
                              </ChamferButton>
                            )}
                          </>
                        )}

                        {!isCampaignMode && isHost && matchMode === 'pve' && onRematch && (
                          <ChamferButton
                            type="button"
                            variant="telemetry"
                            size="xs"
                            onClick={() => {
                              onOpenChange(false);
                              onRematch();
                            }}
                          >
                            <RotateCcw className="size-3 text-[var(--spa-emerald)]" />
                            <span>Rematch</span>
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
                          >
                            <span>Lobby</span>
                          </ChamferButton>
                        )}

                        {isCampaignMode && canInstantRetry && onInstantRetry && (
                          <ChamferButton
                            type="button"
                            variant="telemetry"
                            size="xs"
                            disabled={retrying}
                            onClick={() => void onInstantRetry()}
                          >
                            <Zap className="size-3 text-[var(--spa-emerald)]" />
                            <span>{retrying ? 'Restarting...' : 'Retry'}</span>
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
                          >
                            Refit
                          </ChamferButton>
                        )}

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
                          >
                            <LogOut className="size-3" />
                            <span>Exit</span>
                          </ChamferButton>
                        ) : onExitToMenu ? (
                          <ChamferButton
                            type="button"
                            variant="danger"
                            size="xs"
                            onClick={() => setConfirmExit(true)}
                          >
                            <LogOut className="size-3" />
                            <span>{isHost && matchMode === 'pvp' ? 'Close' : 'Leave'}</span>
                          </ChamferButton>
                        ) : null}
                      </div>
                    </div>
                  )}
                </footer>
              </TacticalFrame>
            </DialogPrimitive.Popup>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      </TooltipProvider>
    );
  }
);
ArenaMatchHud.displayName = 'ArenaMatchHud';
