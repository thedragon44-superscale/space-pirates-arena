// src/components/campaign/CampaignModeView.tsx
// Full 5-Mission Open Beta Progression Flow:
// Mission Select -> Pre-Cutscene -> Curated 4x5 Loadout -> Live WebGL Match (+ Non-Blocking Comms-HUD)
// -> Post-Cutscene -> Unlock Card -> Next Mission
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BGM_TRACK_DEFAULT,
  BGM_TRACK_NONE,
  isLegacyRemovedBgmKey,
} from '../../audio/bgmCatalog';
import { narrativeAudio } from '../../audio/narrativeAudio';
import { spAudio } from '../../audio/spacePiratesAudio';
import { useSettingsStore } from '../../config/settingsStore';
import { useHideGlobalNav, useSubmodeTag } from '../../config/shellStore';
import { useMatchTelemetryStream } from '../../hooks/useMatchTelemetryStream';
import { useSpacePiratesArenaSocket } from '../../hooks/useSpacePiratesArenaSocket';
import { MatchPhase, SkirmishMode } from '../../parsers/spacePiratesArenaCodec';
import {
  CampaignMission,
  CampaignRuntimeSnapshot,
  CompleteMissionResult,
  Cutscene,
  fetchCampaignRoomResult,
  fetchCampaignRuntime,
  launchCampaignMission,
} from '../../services/campaignService';
import { MapDefinition, fetchMaps } from '../../services/mapService';
import {
  LoreAISnapshot,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  computeSPASquadCost,
  fetchSPAConfig,
  fetchSPACosmeticKits,
  fetchSPACosmeticsCatalog,
  fetchSPALoreAI,
} from '../../services/spaService';
import {
  PlayerSession,
  isDevTesterOrAdminRole,
  isHouseAdminRole,
} from '../../services/walletService';
import {
  ArrowRight,
  Check,
  Crown,
  Lock,
  Map as MapIcon,
  RotateCcw,
  Shield,
  Star,
} from 'lucide-react';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { SpacePiratesArenaRulesModal } from '../admin/SpacePiratesArenaRulesModal';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  CockpitCanopyOverlay,
  SecondaryWorkbenchBar,
  TacticalFrame,
  TelemetryWell,
  UnitSpriteShowcase,
} from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ArenaBottomBar } from '../spacePiratesArena/ArenaBottomBar';
import { ArenaHotkeys } from '../spacePiratesArena/ArenaHotkeys';
import { ArenaViewport } from '../spacePiratesArena/ArenaViewport';
import { CommsHudOverlay } from './CommsHudOverlay';
import { CuratedLoadoutOverlay } from './CuratedLoadoutOverlay';
import { FullStageCutsceneOverlay } from './FullStageCutsceneOverlay';
import { MissionUnlockCard } from './MissionUnlockCard';

export interface CampaignModeViewProps {
  player: PlayerSession;
  initialTestMissionId?: number | null;
  onExitToMenu: () => void;
}

type CampaignStage =
  | 'mission-select'
  | 'pre-cutscene'
  | 'curated-loadout'
  | 'live-match'
  | 'post-cutscene'
  | 'unlock-card';

export const CampaignModeView: React.FC<CampaignModeViewProps> = ({
  player,
  initialTestMissionId = null,
  onExitToMenu,
}) => {
  const [runtime, setRuntime] = useState<CampaignRuntimeSnapshot | null>(null);
  const [config, setConfig] = useState<SPAConfigSnapshot | null>(null);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [loreAI, setLoreAI] = useState<LoreAISnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [stage, setStage] = useState<CampaignStage>('mission-select');
  const [selectedMissionId, setSelectedMissionId] = useState<number>(0);
  const [activeLoadout, setActiveLoadout] = useState<SPAPlayerLoadout | null>(null);
  const [roomId, setRoomId] = useState<string>('');
  const [launching, setLaunching] = useState<boolean>(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<CompleteMissionResult | null>(null);
  const [defeatOverlayOpen, setDefeatOverlayOpen] = useState<boolean>(false);
  const [rulesModalOpen, setRulesModalOpen] = useState<boolean>(false);
  const [pauseMenuOpen, setPauseMenuOpen] = useState<boolean>(false);
  const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
  const [selectedSquadRow, setSelectedSquadRow] = useState<number>(0);
  const [recentDeploySlot, setRecentDeploySlot] = useState<number | null>(null);
  const flagshipInputRef = useRef({
    moveForward: 0,
    moveStrafe: 0,
    aimX: 0,
    aimY: 0,
    hasAim: false,
    manualFire: false,
  });
  const lastFlagshipSendMsRef = useRef<number>(0);
  const flagshipTrailingTimerRef = useRef<number | null>(null);
  const deployPulseTimerRef = useRef<number | null>(null);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const matchHudSide = useSettingsStore((s) => s.matchHudSide);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const autoJoinedRoomRef = useRef<string>('');
  const autoStartedRoomRef = useRef<string>('');
  const prevPhaseRef = useRef<MatchPhase>(MatchPhase.Lobby);
  const testLaunchConsumedRef = useRef<boolean>(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rt, cfg, maps, lore] = await Promise.all([
        fetchCampaignRuntime(),
        fetchSPAConfig(),
        fetchMaps('arena').catch(() => [] as MapDefinition[]),
        fetchSPALoreAI(false).catch(() => null),
      ]);
      setRuntime(rt);
      setConfig(cfg);
      setArenaMaps(maps);
      setLoreAI(lore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Campaign Mode');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    void fetchSPACosmeticsCatalog();
    void fetchSPACosmeticKits();
  }, []);

  const activeCampaign = useMemo(() => {
    if (!runtime || runtime.campaigns.length === 0) return null;
    return runtime.campaigns.find((c) => c.isOpenBeta) || runtime.campaigns[0];
  }, [runtime]);

  const orderedMissions = useMemo<CampaignMission[]>(() => {
    if (!activeCampaign) return [];
    return [...activeCampaign.missions].sort((a, b) => a.missionOrder - b.missionOrder);
  }, [activeCampaign]);

  const completedMissionIds = useMemo(() => {
    const set = new Set<number>();
    for (const p of runtime?.progress || []) set.add(p.missionId);
    return set;
  }, [runtime?.progress]);

  const cutsceneById = useMemo(() => {
    const map = new Map<number, Cutscene>();
    for (const cs of runtime?.cutscenes || []) map.set(cs.id, cs);
    return map;
  }, [runtime?.cutscenes]);

  const currentMission = useMemo<CampaignMission | null>(() => {
    for (const camp of runtime?.campaigns || []) {
      const m = camp.missions.find((x) => x.id === selectedMissionId);
      if (m) return m;
    }
    return orderedMissions[0] || null;
  }, [runtime?.campaigns, selectedMissionId, orderedMissions]);

  const nextMission = useMemo<CampaignMission | null>(() => {
    if (!currentMission) return null;
    return orderedMissions.find((m) => m.missionOrder === currentMission.missionOrder + 1) || null;
  }, [currentMission, orderedMissions]);

  useHideGlobalNav(stage === 'live-match');
  useSubmodeTag(
    stage === 'curated-loadout' && currentMission
      ? `Campaign · M0${currentMission.missionOrder} Loadout`
      : 'Campaign'
  );

  const beginMissionFlow = useCallback(
    (mission: CampaignMission) => {
      setSelectedMissionId(mission.id);
      setLaunchError(null);
      setMatchResult(null);
      setDefeatOverlayOpen(false);
      setPauseMenuOpen(false);
      setRoomId('');
      if (mission.preCutsceneId && cutsceneById.has(mission.preCutsceneId)) {
        setStage('pre-cutscene');
      } else {
        setStage('curated-loadout');
      }
    },
    [cutsceneById]
  );

  // If launched from Admin Mission Assembler ("Launch Test Mission"), jump directly into that mission
  useEffect(() => {
    if (!initialTestMissionId || testLaunchConsumedRef.current || !runtime) return;
    for (const camp of runtime.campaigns) {
      const found = camp.missions.find((m) => m.id === initialTestMissionId);
      if (found) {
        testLaunchConsumedRef.current = true;
        beginMissionFlow(found);
        return;
      }
    }
  }, [initialTestMissionId, runtime, beginMissionFlow]);

  const {
    status,
    latestStateRef,
    consumeLatestSnapshot,
    consumeQueuedSnapshots,
    hud,
    latestCommsEvent,
    mySeat,
    roomClosedReason,
    joinSeat,
    leaveSeat,
    setReady,
    startMatch,
    deploySquad,
    sendFlagshipInput,
  } = useSpacePiratesArenaSocket(stage === 'live-match' ? roomId : '', 'pve', player.id);

  const { events: telemetryEvents } = useMatchTelemetryStream({
    hud,
    mySeatIndex: mySeat?.seatIndex ?? -1,
    latestStateRef,
    config,
  });

  const selectedSquadSlot = activeBattalion === 1 ? selectedSquadRow + 1 : selectedSquadRow + 5;

  const selectedSquadPill = useMemo(() => {
    const sq = activeLoadout?.squads.find((s) => s.id === selectedSquadSlot);
    if (!sq || sq.units.length === 0) {
      return { name: '', cost: 0, affordable: false, capBlocked: false, locked: false };
    }
    const cost = config
      ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
      : 0;
    const shipCap = hud.maxActiveUnitsPerSeat || 40;
    const modeForPill = config?.gameModes?.find((m) => m.modeKey === hud.gameModeKey) ?? null;
    const locksOnLoss = Boolean(
      modeForPill?.rules.spawnFlagship && modeForPill.rules.flagshipLossLocksDeploy
    );
    const locked = Boolean(
      mySeat &&
        hud.phase === MatchPhase.Active &&
        locksOnLoss &&
        !mySeat.flagshipAlive
    );
    const capBlocked = Boolean(
      mySeat && mySeat.activeUnitCount + sq.units.length > shipCap
    );
    const affordable = Boolean(
      mySeat &&
        !mySeat.eliminated &&
        mySeat.baseAlive &&
        !locked &&
        !capBlocked &&
        cost > 0 &&
        mySeat.resourceCurrent >= cost
    );
    return { name: sq.name || `Squad ${sq.id}`, cost, affordable, capBlocked, locked };
  }, [
    activeLoadout,
    selectedSquadSlot,
    config,
    mySeat,
    hud.maxActiveUnitsPerSeat,
    hud.gameModeKey,
    hud.phase,
  ]);

  const getPopulatedRowsForBattalion = useCallback(
    (bat: 1 | 2): number[] => {
      if (!activeLoadout) return [];
      const base = bat === 1 ? 1 : 5;
      const rows: number[] = [];
      for (let r = 0; r < 4; r++) {
        const sq = activeLoadout.squads.find((s) => s.id === base + r);
        if (sq && sq.units.length > 0) rows.push(r);
      }
      return rows;
    },
    [activeLoadout]
  );

  const handleToggleBattalion = useCallback(() => {
    setActiveBattalion((prevBat) => {
      const nextBat: 1 | 2 = prevBat === 1 ? 2 : 1;
      const populated = getPopulatedRowsForBattalion(nextBat);
      if (populated.length > 0) {
        setSelectedSquadRow((prevRow) =>
          populated.includes(prevRow) ? prevRow : populated[0]
        );
      }
      return nextBat;
    });
  }, [getPopulatedRowsForBattalion]);

  const handleScrollSquad = useCallback(
    (delta: 1 | -1) => {
      const populated = getPopulatedRowsForBattalion(activeBattalion);
      setSelectedSquadRow((prevRow) => {
        if (populated.length === 0) {
          return (prevRow + delta + 4) % 4;
        }
        const idx = populated.indexOf(prevRow);
        if (idx === -1) {
          return delta > 0 ? populated[0] : populated[populated.length - 1];
        }
        return populated[(idx + delta + populated.length) % populated.length];
      });
    },
    [activeBattalion, getPopulatedRowsForBattalion]
  );

  useEffect(() => {
    const populated = getPopulatedRowsForBattalion(activeBattalion);
    if (populated.length > 0 && !populated.includes(selectedSquadRow)) {
      setSelectedSquadRow(populated[0]);
    }
  }, [activeBattalion, selectedSquadRow, getPopulatedRowsForBattalion]);

  const activeGameModeForPilot = config?.gameModes?.find((m) => m.modeKey === hud.gameModeKey) ?? null;
  const deployLocksOnFlagshipLoss = Boolean(
    activeGameModeForPilot?.rules.spawnFlagship && activeGameModeForPilot.rules.flagshipLossLocksDeploy
  );
  const modeHasFlagship =
    Boolean(
      activeGameModeForPilot
        ? activeGameModeForPilot.rules.spawnFlagship
        : hud.skirmishMode === SkirmishMode.FlagshipBattle
    ) || Boolean(mySeat?.flagshipAlive);
  const isOverlayOpenForPilot =
    pauseMenuOpen || rulesModalOpen || defeatOverlayOpen || Boolean(roomClosedReason);
  const deployControlsEnabled =
    stage === 'live-match' &&
    status === 'connected' &&
    !isOverlayOpenForPilot &&
    (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
    Boolean(
      mySeat &&
        !mySeat.eliminated &&
        mySeat.baseAlive &&
        !(hud.phase === MatchPhase.Active && deployLocksOnFlagshipLoss && !mySeat.flagshipAlive)
    );
  const hasLiveFlagship = Boolean(
    mySeat &&
      !mySeat.eliminated &&
      (hud.phase === MatchPhase.Countdown
        ? mySeat.flagshipAlive || (modeHasFlagship && mySeat.baseAlive)
        : mySeat.flagshipAlive)
  );
  const manualFlagshipEnabled =
    stage === 'live-match' &&
    status === 'connected' &&
    modeHasFlagship &&
    !isOverlayOpenForPilot &&
    (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
    hasLiveFlagship;

  const flushFlagshipInput = useCallback(
    (force = false) => {
      const now = performance.now();
      const elapsed = now - lastFlagshipSendMsRef.current;
      if (!force && elapsed < 40) {
        if (flagshipTrailingTimerRef.current === null) {
          flagshipTrailingTimerRef.current = window.setTimeout(() => {
            flagshipTrailingTimerRef.current = null;
            lastFlagshipSendMsRef.current = performance.now();
            const inp = flagshipInputRef.current;
            sendFlagshipInput(
              inp.moveForward,
              inp.moveStrafe,
              inp.aimX,
              inp.aimY,
              inp.hasAim,
              inp.manualFire
            );
          }, Math.max(8, 40 - elapsed));
        }
        return;
      }
      if (flagshipTrailingTimerRef.current !== null) {
        window.clearTimeout(flagshipTrailingTimerRef.current);
        flagshipTrailingTimerRef.current = null;
      }
      lastFlagshipSendMsRef.current = now;
      const inp = flagshipInputRef.current;
      sendFlagshipInput(
        inp.moveForward,
        inp.moveStrafe,
        inp.aimX,
        inp.aimY,
        inp.hasAim,
        inp.manualFire
      );
    },
    [sendFlagshipInput]
  );

  const handleFlagshipMoveChange = useCallback(
    (moveForward: number, moveStrafe: number) => {
      flagshipInputRef.current.moveForward = moveForward;
      flagshipInputRef.current.moveStrafe = moveStrafe;
      flushFlagshipInput(true);
    },
    [flushFlagshipInput]
  );

  const handleFlagshipAimChange = useCallback(
    (aimX: number, aimY: number, isFiring: boolean, immediate = false) => {
      flagshipInputRef.current.aimX = aimX;
      flagshipInputRef.current.aimY = aimY;
      flagshipInputRef.current.hasAim = true;
      flagshipInputRef.current.manualFire = isFiring;
      flushFlagshipInput(immediate);
    },
    [flushFlagshipInput]
  );

  useEffect(() => {
    if (!manualFlagshipEnabled) {
      if (flagshipTrailingTimerRef.current !== null) {
        window.clearTimeout(flagshipTrailingTimerRef.current);
        flagshipTrailingTimerRef.current = null;
      }
      const inp = flagshipInputRef.current;
      if (inp.moveForward !== 0 || inp.moveStrafe !== 0 || inp.manualFire) {
        inp.moveForward = 0;
        inp.moveStrafe = 0;
        inp.manualFire = false;
        flushFlagshipInput(true);
      }
      return;
    }
    const timer = window.setInterval(() => {
      const inp = flagshipInputRef.current;
      if (inp.moveForward !== 0 || inp.moveStrafe !== 0 || inp.manualFire) {
        flushFlagshipInput(true);
      }
    }, 50);
    return () => {
      window.clearInterval(timer);
      if (flagshipTrailingTimerRef.current !== null) {
        window.clearTimeout(flagshipTrailingTimerRef.current);
        flagshipTrailingTimerRef.current = null;
      }
    };
  }, [manualFlagshipEnabled, flushFlagshipInput]);

  useEffect(() => {
    if (hud.phase === MatchPhase.Lobby || hud.phase === MatchPhase.Countdown || hud.phase === MatchPhase.Finished) {
      flagshipInputRef.current.hasAim = false;
      flagshipInputRef.current.aimX = 0;
      flagshipInputRef.current.aimY = 0;
      if (hud.phase !== MatchPhase.Finished) {
        setActiveBattalion(1);
        const populated = getPopulatedRowsForBattalion(1);
        setSelectedSquadRow(populated.length > 0 ? populated[0] : 0);
      }
    }
  }, [hud.phase, hud.roundNumber, roomId, getPopulatedRowsForBattalion]);

  // Auto-join Seat 0, mark ready, & auto-start campaign match as soon as connected
  useEffect(() => {
    if (stage !== 'live-match' || status !== 'connected' || !roomId) return;
    if (
      hud.phase === MatchPhase.Lobby &&
      !mySeat &&
      autoJoinedRoomRef.current !== roomId &&
      hud.seats.length > 0
    ) {
      autoJoinedRoomRef.current = roomId;
      joinSeat(player.id, 0, 1);
      return;
    }
    if (
      hud.phase === MatchPhase.Lobby &&
      mySeat &&
      autoStartedRoomRef.current !== roomId
    ) {
      spAudio.unlock();
      if (!mySeat.isReady) {
        setReady(true);
        return;
      }
      autoStartedRoomRef.current = roomId;
      startMatch();
    }
  }, [
    stage,
    status,
    roomId,
    hud.phase,
    hud.seats.length,
    mySeat,
    joinSeat,
    player.id,
    setReady,
    startMatch,
  ]);

  const campaignBgmSessionIdRef = useRef<number>(0);
  const victoryPollTimerRef = useRef<number | null>(null);
  const victoryPollSeqRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);

  const stopOwnedCampaignBgm = useCallback(() => {
    const sessionId = campaignBgmSessionIdRef.current;
    if (sessionId > 0) {
      campaignBgmSessionIdRef.current = 0;
      spAudio.stopBGM(sessionId);
    }
  }, []);

  const cancelVictoryPoll = useCallback(() => {
    victoryPollSeqRef.current++;
    if (victoryPollTimerRef.current !== null) {
      window.clearTimeout(victoryPollTimerRef.current);
      victoryPollTimerRef.current = null;
    }
  }, []);

  // Audio BGM + Victory/Defeat transition handler during live campaign match
  useEffect(() => {
    if (stage !== 'live-match') {
      prevPhaseRef.current = MatchPhase.Lobby;
      cancelVictoryPoll();
      return;
    }
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = hud.phase;

    if (hud.phase === MatchPhase.Active && prev !== MatchPhase.Active) {
      const ov = (currentMission?.missionOverridesJson || {}) as { battleMusicTrack?: string };
      const rawCustom =
        typeof ov.battleMusicTrack === 'string' ? ov.battleMusicTrack.trim() : '';
      const validCustom =
        rawCustom && !isLegacyRemovedBgmKey(rawCustom) ? rawCustom : '';
      const track =
        validCustom || hud.bgmTrack || config?.ruleset?.bgmTrack || BGM_TRACK_DEFAULT;
      if (!track || track === BGM_TRACK_NONE || isLegacyRemovedBgmKey(track)) {
        stopOwnedCampaignBgm();
      } else {
        campaignBgmSessionIdRef.current = spAudio.startBGM(track);
      }
    } else if (hud.phase === MatchPhase.Finished && prev !== MatchPhase.Finished) {
      stopOwnedCampaignBgm();
      narrativeAudio.stop();
      setPauseMenuOpen(false);
      const humanWon = Boolean(mySeat && hud.winnerSeatIndex === mySeat.seatIndex);
      spAudio.playBossJackpot(humanWon);

      if (humanWon && currentMission) {
        // Poll authoritative completion/unlock result recorded by backend
        cancelVictoryPoll();
        const pollSeq = victoryPollSeqRef.current;
        const pollRoomId = roomId;
        const pollMission = currentMission;
        let attempts = 0;
        const finishVictoryTransition = () => {
          void fetchCampaignRuntime()
            .then((nextRuntime) => {
              if (isMountedRef.current) {
                setRuntime(nextRuntime);
              }
            })
            .catch(() => {});
          leaveSeat();
          setRoomId('');
          if (pollMission.postCutsceneId && cutsceneById.has(pollMission.postCutsceneId)) {
            setStage('post-cutscene');
          } else {
            setStage('unlock-card');
          }
        };
        const poll = async () => {
          if (victoryPollSeqRef.current !== pollSeq) return;
          attempts++;
          try {
            const res = await fetchCampaignRoomResult(pollRoomId);
            if (victoryPollSeqRef.current !== pollSeq) return;
            if (res.ready && res.result) {
              setMatchResult(res.result);
              finishVictoryTransition();
              return;
            }
          } catch {
            // retry briefly
          }
          if (victoryPollSeqRef.current !== pollSeq) return;
          if (attempts < 8) {
            victoryPollTimerRef.current = window.setTimeout(() => {
              victoryPollTimerRef.current = null;
              void poll();
            }, 250);
          } else {
            finishVictoryTransition();
          }
        };
        void poll();
      } else {
        setDefeatOverlayOpen(true);
      }
    }
  }, [
    stage,
    hud.phase,
    hud.bgmTrack,
    hud.winnerSeatIndex,
    config,
    mySeat,
    currentMission,
    roomId,
    cutsceneById,
    leaveSeat,
    stopOwnedCampaignBgm,
    cancelVictoryPoll,
  ]);

  useEffect(() => {
    if (roomClosedReason) {
      stopOwnedCampaignBgm();
      narrativeAudio.stop();
      setPauseMenuOpen(false);
    }
  }, [roomClosedReason, stopOwnedCampaignBgm]);

  const handleTogglePauseMenu = useCallback(() => {
    setPauseMenuOpen((prev) => !prev);
  }, []);

  // Cleanup audio and polling timers on unmount (only stop BGM if this live campaign match started it)
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelVictoryPoll();
      stopOwnedCampaignBgm();
      narrativeAudio.stop();
    };
  }, [cancelVictoryPoll, stopOwnedCampaignBgm]);

  const handleLaunchCuratedMission = async (loadout: SPAPlayerLoadout) => {
    if (!currentMission) return;
    setLaunching(true);
    setLaunchError(null);
    try {
      const launched = await launchCampaignMission(
        currentMission.id,
        loadout,
        Boolean(initialTestMissionId)
      );
      setActiveLoadout(loadout);
      autoJoinedRoomRef.current = '';
      autoStartedRoomRef.current = '';
      prevPhaseRef.current = MatchPhase.Lobby;
      setDefeatOverlayOpen(false);
      setRoomId(launched.roomId);
      setStage('live-match');
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : 'Failed to launch mission');
    } finally {
      setLaunching(false);
    }
  };

  const lastDeployMsRef = useRef<number>(0);

  const handleDeploySquadWithAudio = useCallback(
    (compId: number) => {
      lastDeployMsRef.current = performance.now();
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
      setActiveBattalion(compId > 4 ? 2 : 1);
      setSelectedSquadRow((compId - 1) % 4);
      deploySquad(compId);
    },
    [deploySquad]
  );

  const handleRightClickDeploy = useCallback(() => {
    if (
      stage !== 'live-match' ||
      status !== 'connected' ||
      hud.phase !== MatchPhase.Active ||
      isOverlayOpenForPilot ||
      !activeLoadout ||
      !mySeat
    ) {
      return;
    }
    const cooldownTicks = config?.ruleset.deployCooldownTicks ?? 0;
    if (cooldownTicks > 0 && lastDeployMsRef.current > 0) {
      const minIntervalMs = (cooldownTicks * 1000) / 60 - 10;
      if (performance.now() - lastDeployMsRef.current < minIntervalMs) {
        return;
      }
    }
    const sq = activeLoadout.squads.find((s) => s.id === selectedSquadSlot);
    if (!sq || sq.units.length === 0) return;
    const cost = config
      ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
      : 0;
    const liveSeat = latestStateRef.current?.seats?.[mySeat.seatIndex] ?? mySeat;
    if (
      liveSeat.eliminated ||
      !liveSeat.baseAlive ||
      (deployLocksOnFlagshipLoss && !liveSeat.flagshipAlive)
    ) {
      return;
    }
    const resCurrent = liveSeat.resourceCurrent ?? 0;
    const shipCount = liveSeat.activeUnitCount ?? 0;
    const shipCap =
      latestStateRef.current?.maxActiveUnitsPerSeat || hud.maxActiveUnitsPerSeat || 40;
    if (cost > 0 && resCurrent >= cost && shipCount + sq.units.length <= shipCap) {
      handleDeploySquadWithAudio(sq.id);
    }
  }, [
    stage,
    status,
    hud.phase,
    hud.maxActiveUnitsPerSeat,
    isOverlayOpenForPilot,
    activeLoadout,
    mySeat,
    selectedSquadSlot,
    config,
    latestStateRef,
    deployLocksOnFlagshipLoss,
    handleDeploySquadWithAudio,
  ]);

  useEffect(() => {
    return () => {
      if (deployPulseTimerRef.current !== null) {
        window.clearTimeout(deployPulseTimerRef.current);
      }
    };
  }, []);

  if (loading) {
    return (
      <div className="relative h-full w-full spa-backdrop-combat-flash text-[var(--spa-cyan)] font-mono text-xs uppercase tracking-[0.2em] flex items-center justify-center">
        Loading Open Beta Campaign...
      </div>
    );
  }

  if (error || !runtime || !config) {
    return (
      <div className="relative h-full w-full spa-backdrop-combat-flash text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
        <TelemetryWell
          tone="danger"
          className="w-full max-w-lg"
          contentClassName="px-4 py-3 text-[#ffb4c2] text-xs text-center"
        >
          {error || 'Campaign data unavailable. Ensure PostgreSQL migrations 003 & 004 have been applied.'}
        </TelemetryWell>
        <div className="flex gap-2.5">
          <ChamferButton type="button" variant="telemetry" size="sm" onClick={loadAll}>
            <RotateCcw className="size-3.5" />
            <span>Retry</span>
          </ChamferButton>
          <ChamferButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={onExitToMenu}
            className="bg-[var(--spa-border-dim)]"
          >
            Command Bridge
          </ChamferButton>
        </div>
      </div>
    );
  }

  // STAGE 2: PRE-CUTSCENE (Blocking Full-Stage Overlay)
  if (stage === 'pre-cutscene' && currentMission?.preCutsceneId) {
    const preCs = cutsceneById.get(currentMission.preCutsceneId);
    if (preCs) {
      return (
        <FullStageCutsceneOverlay
          cutscene={preCs}
          characters={runtime.characters}
          onComplete={() => setStage('curated-loadout')}
        />
      );
    }
  }

  // STAGE 3: CURATED 4x5 LOADOUT
  if (stage === 'curated-loadout' && currentMission) {
    return (
      <CuratedLoadoutOverlay
        mission={currentMission}
        config={config}
        launching={launching}
        launchError={launchError}
        onBack={() => setStage('mission-select')}
        onLaunch={handleLaunchCuratedMission}
      />
    );
  }

  // STAGE 5: POST-CUTSCENE (Blocking Full-Stage Overlay)
  if (stage === 'post-cutscene' && currentMission?.postCutsceneId) {
    const postCs = cutsceneById.get(currentMission.postCutsceneId);
    if (postCs) {
      return (
        <FullStageCutsceneOverlay
          cutscene={postCs}
          characters={runtime.characters}
          onComplete={() => setStage('unlock-card')}
        />
      );
    }
  }

  // STAGE 6: UNLOCK CARD
  if (stage === 'unlock-card' && currentMission) {
    return (
      <MissionUnlockCard
        mission={currentMission}
        nextMission={nextMission}
        result={matchResult}
        config={config}
        onNextMission={() => {
          if (nextMission) {
            beginMissionFlow(nextMission);
          } else {
            setStage('mission-select');
          }
        }}
        onReturnToSelect={() => {
          void loadAll();
          setStage('mission-select');
        }}
      />
    );
  }

  // STAGE 4: LIVE WEBGL MATCH (+ NON-BLOCKING COMMS-HUD)
  if (stage === 'live-match' && currentMission) {
    const countdownSec = Math.ceil(hud.countdownTicks / 60);
    return (
      <div
        className={`fixed inset-0 w-screen h-screen bg-[#06070a] overflow-hidden select-none flex ${
          matchHudSide === 'left' ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        {/* Live 60Hz Direct WebGL Arena Canvas — auto-adapts beside the docked sidebar */}
        <div className="relative flex-1 min-w-0 min-h-0 h-full">
          <div className="absolute inset-0">
            <ArenaViewport
              latestStateRef={latestStateRef}
              consumeLatestSnapshot={consumeLatestSnapshot}
              consumeQueuedSnapshots={consumeQueuedSnapshots}
              resources={config.resources}
              units={config.units}
              mySeatIndex={mySeat?.seatIndex ?? -1}
              manualControlEnabled={manualFlagshipEnabled}
              onFlagshipAimChange={handleFlagshipAimChange}
              selectedSquadSlot={selectedSquadSlot}
              selectedSquadName={selectedSquadPill.name}
              selectedSquadCost={selectedSquadPill.cost}
              selectedSquadAffordable={selectedSquadPill.affordable}
              selectedSquadCapBlocked={selectedSquadPill.capBlocked}
              selectedSquadLocked={selectedSquadPill.locked}
              activeBattalion={activeBattalion}
              deployControlsEnabled={deployControlsEnabled}
              onScrollSquad={handleScrollSquad}
              onToggleBattalion={handleToggleBattalion}
              onRightClickDeploy={handleRightClickDeploy}
            />
          </div>

          {/* Non-Blocking Combat Overlays */}
          <div className="pointer-events-none absolute inset-0 z-20">
            {/* Non-blocking Comms-HUD in top-center */}
            {hud.phase === MatchPhase.Active && (
              <CommsHudOverlay incomingEvent={latestCommsEvent} topOffsetPx={12} />
            )}

          {/* Countdown / Connecting Overlay (Opaque Bulkhead Plate, Zero backdrop-filter) */}
          {(hud.phase === MatchPhase.Lobby || hud.phase === MatchPhase.Countdown) && (
            <div className="absolute inset-0 flex items-center justify-center">
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="emerald"
                microgrid
                contentClassName="px-10 py-6 text-center"
              >
                <div className="text-xs font-mono uppercase tracking-[0.22em] text-[var(--spa-emerald)]">
                  Mission 0{currentMission.missionOrder} · {currentMission.title}
                </div>
                <div className="font-display text-5xl font-extrabold text-[var(--spa-text-primary)] mt-1 spa-tabular">
                  {hud.phase === MatchPhase.Countdown ? countdownSec : 'SYNCING'}
                </div>
              </TacticalFrame>
            </div>
          )}

          {/* Connection Lost / Room Closed Overlay */}
          {roomClosedReason && !defeatOverlayOpen && (
            <div className="pointer-events-auto absolute inset-0 bg-[rgba(3,5,10,0.88)] flex items-center justify-center p-4 z-40">
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="amber"
                className="w-full max-w-md shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
                contentClassName="p-6 text-center gap-4"
              >
                <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--spa-amber-hot)]">
                  Mission Link Interrupted
                </div>
                <p className="text-xs leading-relaxed text-[var(--spa-text-secondary)]">
                  {roomClosedReason}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  <ChamferButton
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => {
                      setRoomId('');
                      setStage('curated-loadout');
                    }}
                  >
                    <RotateCcw className="size-3.5" />
                    <span>Refit &amp; Retry</span>
                  </ChamferButton>
                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="md"
                    onClick={() => {
                      setRoomId('');
                      setStage('mission-select');
                    }}
                    className="bg-[var(--spa-border-dim)]"
                  >
                    Mission Select
                  </ChamferButton>
                </div>
              </TacticalFrame>
            </div>
          )}

          {/* Defeat Overlay */}
          {defeatOverlayOpen && (
            <div className="pointer-events-auto absolute inset-0 bg-[rgba(3,5,10,0.86)] flex items-center justify-center p-4 z-40">
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="magenta"
                className="w-full max-w-md shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
                contentClassName="p-6 text-center gap-4"
              >
                <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#ff8aa0]">
                  Mission 0{currentMission.missionOrder} Failed
                </div>
                <h3 className="font-display text-3xl font-extrabold uppercase text-[var(--spa-text-primary)]">
                  Fleet Defeated
                </h3>
                <p className="text-xs text-[var(--spa-text-secondary)]">
                  Adjust your curated 4×5 squad formations or re-engage immediately.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  <ChamferButton
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => {
                      leaveSeat();
                      setRoomId('');
                      setDefeatOverlayOpen(false);
                      setStage('curated-loadout');
                    }}
                  >
                    <RotateCcw className="size-3.5" />
                    <span>Refit &amp; Retry</span>
                  </ChamferButton>
                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="md"
                    onClick={() => {
                      leaveSeat();
                      setRoomId('');
                      setDefeatOverlayOpen(false);
                      setStage('mission-select');
                    }}
                    className="bg-[var(--spa-border-dim)]"
                  >
                    Mission Select
                  </ChamferButton>
                </div>
              </TacticalFrame>
            </div>
          )}

          {/* In-Mission Pause Menu (<Dialog>) */}
          <Dialog
            open={pauseMenuOpen && !defeatOverlayOpen && !rulesModalOpen}
            onOpenChange={setPauseMenuOpen}
          >
            <DialogContent className="sm:max-w-sm border-0 bg-transparent p-0 shadow-none">
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="cyan"
                contentClassName="p-6 gap-3.5"
              >
                <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
                  <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.18em] text-[var(--spa-cyan)]">
                    Mission 0{currentMission.missionOrder}
                  </DialogDescription>
                  <DialogTitle className="font-display text-xl font-bold uppercase text-[var(--spa-text-primary)]">
                    {currentMission.title}
                  </DialogTitle>
                </DialogHeader>

                <TelemetryWell contentClassName="flex items-center justify-between px-3 py-2.5 text-xs">
                  <Label
                    htmlFor="campaign-pause-dialogue"
                    className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
                  >
                    Match Dialogue
                  </Label>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase text-[var(--spa-text-muted)]">
                      {matchDialogueEnabled ? 'On' : 'Off'}
                    </span>
                    <Switch
                      id="campaign-pause-dialogue"
                      checked={matchDialogueEnabled}
                      onCheckedChange={(checked) => setSetting('matchDialogueEnabled', checked)}
                    />
                  </div>
                </TelemetryWell>

                <div className="flex flex-col gap-2">
                  <ChamferButton
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => setPauseMenuOpen(false)}
                    className="w-full"
                  >
                    Resume Combat
                  </ChamferButton>
                  <ChamferButton
                    type="button"
                    variant="telemetry"
                    size="sm"
                    onClick={() => {
                      stopOwnedCampaignBgm();
                      narrativeAudio.stop();
                      leaveSeat();
                      setRoomId('');
                      setPauseMenuOpen(false);
                      setStage('curated-loadout');
                    }}
                    className="w-full"
                  >
                    Abort &amp; Refit Loadout
                  </ChamferButton>
                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      stopOwnedCampaignBgm();
                      narrativeAudio.stop();
                      leaveSeat();
                      setRoomId('');
                      setPauseMenuOpen(false);
                      setStage('mission-select');
                    }}
                    className="w-full bg-[var(--spa-border-dim)]"
                  >
                    Return to Campaign Map
                  </ChamferButton>
                </div>
              </TacticalFrame>
            </DialogContent>
          </Dialog>
          </div>
        </div>

        {/* Dedicated Match Hotkeys Controller (auto-unmounts when leaving live-match stage) */}
        <ArenaHotkeys
          status={status}
          hud={hud}
          mySeat={mySeat}
          latestStateRef={latestStateRef}
          lastDeployMsRef={lastDeployMsRef}
          config={config}
          activeLoadout={activeLoadout}
          activeBattalion={activeBattalion}
          onToggleBattalion={handleToggleBattalion}
          isPaused={pauseMenuOpen}
          isModalOpen={rulesModalOpen || defeatOverlayOpen || Boolean(roomClosedReason)}
          isLobbyOpen={false}
          manualFlagshipEnabled={manualFlagshipEnabled}
          onFlagshipMoveChange={handleFlagshipMoveChange}
          onDeploySquad={handleDeploySquadWithAudio}
          onToggleMenu={handleTogglePauseMenu}
          escapeManagedByDialog
        />

        {/* Docked Toonami Broadcast Sidebar (Left or Right via matchHudSide) */}
        <ArenaBottomBar
          status={status}
          hud={hud}
          myPlayerId={player.id}
          mySeat={mySeat}
          config={config}
          activeLoadout={activeLoadout}
          activeBattalion={activeBattalion}
          selectedSquadSlot={selectedSquadSlot}
          onToggleBattalion={handleToggleBattalion}
          missionLabel={`M0${currentMission.missionOrder} · ${currentMission.title}`}
          onDeploySquad={handleDeploySquadWithAudio}
          recentDeploySlot={recentDeploySlot}
          dockSide={matchHudSide}
          telemetryEvents={telemetryEvents}
          onOpenRules={() => setRulesModalOpen(true)}
          canAccessDiagnostics={isDevTesterOrAdminRole(player.role)}
          onOpenMenu={() => setPauseMenuOpen((prev) => !prev)}
        />

        <SpacePiratesArenaRulesModal
          open={rulesModalOpen}
          onClose={() => setRulesModalOpen(false)}
          config={{ ruleset: config.ruleset, units: config.units, resources: config.resources }}
        />
      </div>
    );
  }

  // STAGE 1: MISSION SELECT (5-Mission Open Beta Campaign Map)
  const unlockedCount = runtime.unlockedClasses.length;
  const isAdmin = isHouseAdminRole(player.role);

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full bg-transparent text-[var(--spa-text-primary)] flex flex-col overflow-hidden select-none">
        <MenuSpaceBackdrop accentTint="cyan" />
        <CockpitCanopyOverlay accent="amber" className="top-10" />

        {/* Translucent Combat Flash plasma wash over starfield */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{
            backgroundImage: [
              'radial-gradient(circle at 14% 18%, rgba(0, 229, 255, 0.12) 0%, transparent 42%)',
              'radial-gradient(circle at 86% 24%, rgba(255, 42, 133, 0.11) 0%, transparent 44%)',
              'radial-gradient(circle at 70% 85%, rgba(255, 145, 0, 0.08) 0%, transparent 40%)',
            ].join(', '),
          }}
        />

        {/* Standardized h-10 Campaign Progress Sub-Bar */}
        <SecondaryWorkbenchBar
          accent="amber"
          left={
            <>
              <Crown className="size-3.5 text-[var(--spa-amber-hot)] shrink-0" />
              <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] truncate">
                {activeCampaign?.title || 'Open Beta Campaign'}
              </span>
              <span className="hidden md:inline text-[var(--spa-text-muted)] font-mono text-xs">
                ·
              </span>
              <span className="hidden md:inline text-[11px] font-mono text-[var(--spa-text-secondary)] truncate">
                {activeCampaign?.description ||
                  '5-Mission Tactical Progression · Dual-Mode Narrative Engine'}
              </span>
            </>
          }
          right={
            <>
              <TelemetryWell
                tone="emerald"
                compact
                contentClassName="h-6 px-2.5 py-0 flex items-center gap-1 text-[11px] text-[var(--spa-emerald)]"
              >
                <span className="text-[var(--spa-text-muted)] text-[9px] uppercase">Cleared</span>
                <strong className="spa-tabular">{completedMissionIds.size}</strong>
                <span className="text-[var(--spa-text-muted)] spa-tabular">
                  / {orderedMissions.length}
                </span>
              </TelemetryWell>
              <TelemetryWell
                tone="amber"
                compact
                contentClassName="h-6 px-2.5 py-0 flex items-center gap-1 text-[11px] text-[var(--spa-amber-hot)]"
              >
                <span className="text-[var(--spa-text-muted)] text-[9px] uppercase">Unlocks</span>
                <strong className="spa-tabular">{unlockedCount}</strong>
              </TelemetryWell>
            </>
          }
        />

        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="p-6">
            <div className="max-w-6xl mx-auto flex flex-col gap-4">
              {orderedMissions.map((m) => {
                const completed = completedMissionIds.has(m.id);
                const prevMission = orderedMissions.find((x) => x.missionOrder === m.missionOrder - 1);
                const unlocked =
                  isAdmin || m.missionOrder === 1 || !prevMission || completedMissionIds.has(prevMission.id);
                const mapMeta = arenaMaps.find((mp) => mp.id === m.mapId) || null;
                const enemyCmd =
                  loreAI?.commanders.find((c) => c.commanderId === m.enemyCommanderId) || null;
                const showcaseUnits = (
                  m.rewardUnitClassIds.length > 0
                    ? m.rewardUnitClassIds.slice(0, 2)
                    : m.allowedUnitClassIds.slice(0, 2)
                ).map((unitType, idx) => ({
                  unitType,
                  facingDeg: idx === 0 ? -28 : -34,
                  sizeClassName: idx === 0 ? 'w-14 h-14' : 'w-9 h-9',
                  positionClassName: idx === 0 ? undefined : 'absolute -left-4 -bottom-1',
                }));

                return (
                  <TacticalFrame
                    key={m.id}
                    variant="telemetry"
                    chamfer="md"
                    accent={unlocked ? (completed ? 'emerald' : 'cyan') : 'none'}
                    factionColor={enemyCmd?.navyAccentColor}
                    className={unlocked ? undefined : 'opacity-55'}
                    contentClassName="p-5 pl-6"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                          <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-display text-[10px] font-bold uppercase tracking-[0.12em]">
                            OP-0{m.missionOrder}
                          </span>
                          {completed && (
                            <span className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[10px] font-bold uppercase">
                              <Check className="size-2.5" />
                              <span>Completed</span>
                            </span>
                          )}
                          {!unlocked && (
                            <span className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm spa-surface-well text-[var(--spa-text-muted)] font-mono text-[10px]">
                              <Lock className="size-2.5" />
                              <span>Locked · Clear OP-0{m.missionOrder - 1}</span>
                            </span>
                          )}
                          {mapMeta && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[var(--spa-text-secondary)]">
                              <MapIcon className="size-3 text-[var(--spa-cyan)]" />
                              {mapMeta.name}
                            </span>
                          )}
                          {enemyCmd && (
                            <span className="text-[10px] font-mono text-[var(--spa-amber-hot)]">
                              vs {enemyCmd.rankAbbr ? `${enemyCmd.rankAbbr}. ` : ''}
                              {enemyCmd.name}
                            </span>
                          )}
                        </div>

                        <h3 className="font-display text-xl font-bold uppercase tracking-wide text-[var(--spa-text-primary)]">
                          {m.title}
                        </h3>
                        <p className="text-xs text-[var(--spa-text-secondary)] leading-relaxed mt-1 max-w-3xl">
                          {m.briefingText}
                        </p>

                        <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] font-mono">
                          <span className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm spa-surface-well text-[var(--spa-text-secondary)]">
                            <Shield className="size-3 text-[var(--spa-cyan)]" />
                            <span>Allowed Hulls: {m.allowedUnitClassIds.length}</span>
                          </span>
                          {m.rewardUnitClassIds.map((cls) => {
                            const unitCfg = config.units[cls];
                            const spriteUrl = getUnitSpriteUrl(cls);
                            const label = unitCfg?.displayName || formatUnitClassName(cls);
                            const dps =
                              unitCfg && unitCfg.canFire && unitCfg.maxCooldown > 0
                                ? Math.round((unitCfg.damagePerShot * 60) / unitCfg.maxCooldown)
                                : 0;

                            if (!unitCfg) {
                              return (
                                <span
                                  key={cls}
                                  className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[10px]"
                                >
                                  <Star className="size-2.5" />
                                  <span>Unlocks: {label}</span>
                                </span>
                              );
                            }

                            return (
                              <Tooltip key={cls}>
                                <TooltipTrigger
                                  render={
                                    <span className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[10px] cursor-default" />
                                  }
                                >
                                  <Star className="size-2.5" />
                                  <span>Unlocks: {label}</span>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="w-56 p-2.5 font-mono text-[10px]">
                                  <div className="flex flex-col gap-1.5">
                                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        {spriteUrl && (
                                          <img
                                            src={spriteUrl}
                                            alt={label}
                                            className="size-6 object-contain shrink-0"
                                            draggable={false}
                                          />
                                        )}
                                        <div className="min-w-0">
                                          <div className="font-display text-xs font-bold uppercase text-white truncate">
                                            {label}
                                          </div>
                                          <div className="text-[8px] uppercase text-slate-400">
                                            {unitCfg.roleTag || 'Combat Craft'} · {unitCfg.weightClass}W
                                          </div>
                                        </div>
                                      </div>
                                      <span className="font-bold text-amber-300 tabular-nums">
                                        ${unitCfg.resourceCost}
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-1.5 text-[9px] tabular-nums">
                                      <div>
                                        <div className="text-slate-500 uppercase text-[8px]">Shield</div>
                                        <div className="text-sky-300 font-bold">
                                          {Math.round(unitCfg.shieldBase)}
                                        </div>
                                      </div>
                                      <div>
                                        <div className="text-slate-500 uppercase text-[8px]">Hull</div>
                                        <div className="text-emerald-300 font-bold">
                                          {Math.round(unitCfg.hullBase)}
                                        </div>
                                      </div>
                                      <div>
                                        <div className="text-slate-500 uppercase text-[8px]">DPS</div>
                                        <div className="text-orange-300 font-bold">
                                          {dps > 0 ? `${dps}/s` : '—'}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="flex items-center justify-between border-t border-white/10 pt-1 text-[9px] text-slate-400 tabular-nums">
                                      <span>
                                        Spd:{' '}
                                        <strong className="text-slate-200">
                                          {Math.round(unitCfg.speed)}
                                        </strong>
                                      </span>
                                      <span>
                                        Rng:{' '}
                                        <strong className="text-cyan-300">
                                          {Math.round(unitCfg.projectileRange)}px
                                        </strong>
                                      </span>
                                    </div>
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            );
                          })}
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-4">
                        {showcaseUnits.length > 0 && (
                          <UnitSpriteShowcase
                            mode="card"
                            units={showcaseUnits}
                            showRings
                            ringAccent={completed ? 'emerald' : 'cyan'}
                            className="hidden sm:flex w-16 h-14 shrink-0"
                          />
                        )}
                        <ChamferButton
                          type="button"
                          variant={completed ? 'telemetry' : 'primary'}
                          size="md"
                          disabled={!unlocked}
                          onClick={() => beginMissionFlow(m)}
                        >
                          <span>{completed ? 'Replay Mission' : 'Launch Mission'}</span>
                          <ArrowRight className="size-3.5" />
                        </ChamferButton>
                      </div>
                    </div>
                  </TacticalFrame>
                );
              })}
            </div>
          </main>
        </ScrollArea>
      </div>
    </TooltipProvider>
  );
};
