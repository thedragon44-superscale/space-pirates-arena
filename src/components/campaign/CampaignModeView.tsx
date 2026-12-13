// src/components/campaign/CampaignModeView.tsx
// Full 5-Mission Open Beta Progression Flow:
// Mission Select -> Pre-Cutscene -> Curated 4x5 Loadout -> Live WebGL Match (+ Non-Blocking Comms-HUD)
// -> Post-Cutscene -> Unlock Card -> Next Mission
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { narrativeAudio } from '../../audio/narrativeAudio';
import { spAudio } from '../../audio/spacePiratesAudio';
import { useSettingsStore } from '../../config/settingsStore';
import { useHideGlobalNav, useSubmodeTag } from '../../config/shellStore';
import { useSpacePiratesArenaSocket } from '../../hooks/useSpacePiratesArenaSocket';
import { MatchPhase } from '../../parsers/spacePiratesArenaCodec';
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
  fetchSPAConfig,
  fetchSPALoreAI,
} from '../../services/spaService';
import { PlayerSession, isHouseAdminRole } from '../../services/walletService';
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
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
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
  const [recentDeploySlot, setRecentDeploySlot] = useState<number | null>(null);
  const deployPulseTimerRef = useRef<number | null>(null);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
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
    hud,
    latestCommsEvent,
    mySeat,
    joinSeat,
    leaveSeat,
    startMatch,
    deploySquad,
  } = useSpacePiratesArenaSocket(stage === 'live-match' ? roomId : '', 'pve', player.id);

  // Auto-join Seat 0 & auto-start campaign match as soon as connected
  useEffect(() => {
    if (stage !== 'live-match' || status !== 'connected' || !roomId) return;
    if (
      hud.phase === MatchPhase.Lobby &&
      !mySeat &&
      autoJoinedRoomRef.current !== roomId &&
      hud.seats.length >= 4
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
      autoStartedRoomRef.current = roomId;
      spAudio.unlock();
      startMatch();
    }
  }, [stage, status, roomId, hud.phase, hud.seats.length, mySeat, joinSeat, player.id, startMatch]);

  // Audio BGM + Victory/Defeat transition handler during live campaign match
  useEffect(() => {
    if (stage !== 'live-match') {
      prevPhaseRef.current = MatchPhase.Lobby;
      return;
    }
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = hud.phase;

    if (hud.phase === MatchPhase.Active && prev !== MatchPhase.Active) {
      const ov = (currentMission?.missionOverridesJson || {}) as { battleMusicTrack?: string };
      const customTrack = typeof ov.battleMusicTrack === 'string' ? ov.battleMusicTrack.trim() : '';
      spAudio.startBGM(
        customTrack || (currentMission && currentMission.missionOrder >= 4 ? 'boss' : 'pit')
      );
    } else if (hud.phase === MatchPhase.Finished && prev !== MatchPhase.Finished) {
      spAudio.stopBGM();
      narrativeAudio.stop();
      setPauseMenuOpen(false);
      const humanWon = Boolean(mySeat && hud.winnerSeatIndex === mySeat.seatIndex);
      spAudio.playBossJackpot(humanWon);

      if (humanWon && currentMission) {
        // Poll authoritative completion/unlock result recorded by backend
        let attempts = 0;
        const poll = async () => {
          attempts++;
          try {
            const res = await fetchCampaignRoomResult(roomId);
            if (res.ready && res.result) {
              setMatchResult(res.result);
              void fetchCampaignRuntime().then(setRuntime).catch(() => {});
              leaveSeat();
              setRoomId('');
              if (currentMission.postCutsceneId && cutsceneById.has(currentMission.postCutsceneId)) {
                setStage('post-cutscene');
              } else {
                setStage('unlock-card');
              }
              return;
            }
          } catch {
            // retry briefly
          }
          if (attempts < 8) {
            window.setTimeout(poll, 250);
          } else {
            void fetchCampaignRuntime().then(setRuntime).catch(() => {});
            leaveSeat();
            setRoomId('');
            if (currentMission.postCutsceneId && cutsceneById.has(currentMission.postCutsceneId)) {
              setStage('post-cutscene');
            } else {
              setStage('unlock-card');
            }
          }
        };
        void poll();
      } else {
        setDefeatOverlayOpen(true);
      }
    }
  }, [stage, hud.phase, hud.winnerSeatIndex, mySeat, currentMission, roomId, cutsceneById, leaveSeat]);

  const handleTogglePauseMenu = useCallback(() => {
    setPauseMenuOpen((prev) => !prev);
  }, []);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      spAudio.stopBGM();
      narrativeAudio.stop();
    };
  }, []);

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

  useEffect(() => {
    return () => {
      if (deployPulseTimerRef.current !== null) {
        window.clearTimeout(deployPulseTimerRef.current);
      }
    };
  }, []);

  if (loading) {
    return (
      <div className="relative h-full w-full bg-[#050811] text-cyan-300 font-mono text-sm flex items-center justify-center">
        Loading Open Beta Campaign...
      </div>
    );
  }

  if (error || !runtime || !config) {
    return (
      <div className="relative h-full w-full bg-[#050811] text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-rose-300 font-mono text-sm max-w-lg text-center">
          {error || 'Campaign data unavailable. Ensure PostgreSQL migrations 003 & 004 have been applied.'}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={loadAll}
            className="bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/45 text-cyan-200 font-mono text-xs uppercase cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
            <span>Retry</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onExitToMenu}
            className="bg-white/10 hover:bg-white/15 border-white/15 text-slate-200 font-mono text-xs uppercase cursor-pointer"
          >
            Command Bridge
          </Button>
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
      <div className="fixed inset-0 w-screen h-screen bg-slate-950 overflow-hidden select-none flex flex-col">
        {/* Live 60Hz Direct WebGL Arena Canvas — 100% unobstructed above the unified bottom bar */}
        <div className="relative flex-1 min-h-0 w-full">
          <div className="absolute inset-0">
            <ArenaViewport
              latestStateRef={latestStateRef}
              consumeLatestSnapshot={consumeLatestSnapshot}
              resources={config.resources}
              units={config.units}
            />
          </div>

          {/* Non-Blocking Combat Overlays */}
          <div className="pointer-events-none absolute inset-0 z-20">
            {/* Non-blocking Comms-HUD in top-center */}
            {hud.phase === MatchPhase.Active && (
              <CommsHudOverlay incomingEvent={latestCommsEvent} topOffsetPx={12} />
            )}

          {/* Countdown / Connecting Overlay */}
          {(hud.phase === MatchPhase.Lobby || hud.phase === MatchPhase.Countdown) && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="px-10 py-6 rounded-none bg-[#070b15]/94 border border-emerald-400/70 text-center shadow-[0_0_40px_rgba(52,211,153,0.28)]">
                <div className="text-xs font-mono uppercase tracking-[0.22em] text-emerald-300">
                  Mission 0{currentMission.missionOrder} · {currentMission.title}
                </div>
                <div className="font-display text-5xl font-extrabold text-white mt-1 tabular-nums">
                  {hud.phase === MatchPhase.Countdown ? countdownSec : 'SYNCING'}
                </div>
              </div>
            </div>
          )}

          {/* Defeat Overlay */}
          {defeatOverlayOpen && (
            <div className="pointer-events-auto absolute inset-0 bg-[#040712]/84 flex items-center justify-center p-4 z-40">
              <div className="w-full max-w-md bg-[#070c18] rounded-none border border-rose-400/55 p-6 text-center shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col gap-4 animate-menu-in">
                <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-rose-300">
                  Mission 0{currentMission.missionOrder} Failed
                </div>
                <h3 className="font-display text-3xl font-extrabold uppercase text-white">
                  Fleet Defeated
                </h3>
                <p className="text-xs text-slate-300">
                  Adjust your curated 4×5 squad formations or re-engage immediately.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  <Button
                    type="button"
                    size="lg"
                    onClick={() => {
                      leaveSeat();
                      setRoomId('');
                      setDefeatOverlayOpen(false);
                      setStage('curated-loadout');
                    }}
                    className="h-10 px-5 bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    <RotateCcw className="size-3.5" />
                    <span>Refit &amp; Retry</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => {
                      leaveSeat();
                      setRoomId('');
                      setDefeatOverlayOpen(false);
                      setStage('mission-select');
                    }}
                    className="h-10 px-4 bg-white/10 hover:bg-white/15 border-white/15 text-xs font-display font-bold uppercase text-slate-200 cursor-pointer"
                  >
                    Mission Select
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* In-Mission Pause Menu (<Dialog>) */}
          <Dialog
            open={pauseMenuOpen && !defeatOverlayOpen && !rulesModalOpen}
            onOpenChange={setPauseMenuOpen}
          >
            <DialogContent className="sm:max-w-sm border-white/15 bg-[#070c18] p-6 gap-3.5">
              <DialogHeader className="border-b border-white/[0.08] pb-3 pr-8">
                <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-300">
                  Mission 0{currentMission.missionOrder}
                </DialogDescription>
                <DialogTitle className="font-display text-xl font-bold uppercase text-white">
                  {currentMission.title}
                </DialogTitle>
              </DialogHeader>

              <div className="flex items-center justify-between px-3 py-2.5 rounded-none bg-[#040814]/85 border border-white/[0.08] text-xs font-mono">
                <Label
                  htmlFor="campaign-pause-dialogue"
                  className="text-slate-300 uppercase text-[10px] tracking-wider cursor-pointer"
                >
                  Match Dialogue
                </Label>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase text-slate-400">
                    {matchDialogueEnabled ? 'On' : 'Off'}
                  </span>
                  <Switch
                    id="campaign-pause-dialogue"
                    checked={matchDialogueEnabled}
                    onCheckedChange={(checked) => setSetting('matchDialogueEnabled', checked)}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  size="lg"
                  onClick={() => setPauseMenuOpen(false)}
                  className="w-full h-10 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                >
                  Resume Combat
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => {
                    spAudio.stopBGM();
                    narrativeAudio.stop();
                    leaveSeat();
                    setRoomId('');
                    setPauseMenuOpen(false);
                    setStage('curated-loadout');
                  }}
                  className="w-full h-9 bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/40 text-amber-200 hover:text-amber-100 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  Abort &amp; Refit Loadout
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => {
                    spAudio.stopBGM();
                    narrativeAudio.stop();
                    leaveSeat();
                    setRoomId('');
                    setPauseMenuOpen(false);
                    setStage('mission-select');
                  }}
                  className="w-full h-9 bg-white/[0.07] hover:bg-white/[0.14] border-white/15 text-slate-200 hover:text-white font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  Return to Campaign Map
                </Button>
              </div>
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
          config={config}
          activeLoadout={activeLoadout}
          isPaused={pauseMenuOpen}
          isModalOpen={rulesModalOpen || defeatOverlayOpen}
          isLobbyOpen={false}
          onDeploySquad={handleDeploySquadWithAudio}
          onToggleMenu={handleTogglePauseMenu}
          escapeManagedByDialog
        />

        {/* Unified Bottom Strip: Command Card (Left) | Active Seat Cards (Center) | Campaign Utility Cluster (Right) */}
        <ArenaBottomBar
          status={status}
          hud={hud}
          myPlayerId={player.id}
          mySeat={mySeat}
          config={config}
          activeLoadout={activeLoadout}
          missionLabel={`M0${currentMission.missionOrder} · ${currentMission.title}`}
          onDeploySquad={handleDeploySquadWithAudio}
          recentDeploySlot={recentDeploySlot}
          onOpenRules={() => setRulesModalOpen(true)}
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
      <div className="relative h-full w-full bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
        <MenuSpaceBackdrop accentTint="cyan" />

        {/* Compact Campaign Progress Sub-Bar */}
        <div className="relative z-10 h-10 shrink-0 px-4 sm:px-6 bg-[#070b15]/92 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Crown className="size-3.5 text-cyan-300 shrink-0" />
            <span className="font-display text-sm font-bold uppercase tracking-[0.1em] text-white truncate">
              {activeCampaign?.title || 'Open Beta Campaign'}
            </span>
            <span className="hidden md:inline text-slate-600 font-mono text-xs">·</span>
            <span className="hidden md:inline text-[11px] font-mono text-slate-400 truncate">
              {activeCampaign?.description ||
                '5-Mission Tactical Progression · Dual-Mode Narrative Engine'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Badge
              variant="outline"
              className="h-6 px-2.5 bg-emerald-500/15 border-emerald-400/35 text-emerald-200 text-[11px] font-mono normal-case"
            >
              Cleared: <strong className="ml-1">{completedMissionIds.size}</strong> /{' '}
              {orderedMissions.length}
            </Badge>
            <Badge
              variant="outline"
              className="h-6 px-2.5 bg-amber-500/15 border-amber-400/35 text-amber-200 text-[11px] font-mono normal-case"
            >
              Unlocks: <strong className="ml-1">{unlockedCount}</strong>
            </Badge>
          </div>
        </div>

        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="p-6">
            <div className="max-w-6xl mx-auto flex flex-col gap-4 animate-menu-in">
              {orderedMissions.map((m) => {
                const completed = completedMissionIds.has(m.id);
                const prevMission = orderedMissions.find((x) => x.missionOrder === m.missionOrder - 1);
                const unlocked =
                  isAdmin || m.missionOrder === 1 || !prevMission || completedMissionIds.has(prevMission.id);
                const mapMeta = arenaMaps.find((mp) => mp.id === m.mapId) || null;
                const enemyCmd =
                  loreAI?.commanders.find((c) => c.commanderId === m.enemyCommanderId) || null;

                return (
                  <div
                    key={m.id}
                    className={`rounded-none p-5 border transition ${
                      unlocked
                        ? completed
                          ? 'bg-[#081320]/92 border-emerald-400/45 hover:border-emerald-300/75'
                          : 'bg-[#091224]/94 border-cyan-400/50 hover:border-cyan-300/80 shadow-[0_12px_36px_rgba(34,211,238,0.12)]'
                        : 'bg-white/[0.02] border-white/[0.08] opacity-55'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                          <Badge
                            variant="outline"
                            className="bg-cyan-500/20 border-cyan-400/45 text-cyan-200 text-[10px] font-bold"
                          >
                            Mission 0{m.missionOrder}
                          </Badge>
                          {completed && (
                            <Badge
                              variant="outline"
                              className="bg-emerald-500/20 border-emerald-400/45 text-emerald-200 text-[10px] font-bold"
                            >
                              <Check className="size-2.5" />
                              <span>Completed</span>
                            </Badge>
                          )}
                          {!unlocked && (
                            <Badge
                              variant="outline"
                              className="bg-slate-900 border-white/12 text-slate-400 text-[10px]"
                            >
                              <Lock className="size-2.5" />
                              <span>Locked · Clear Mission 0{m.missionOrder - 1}</span>
                            </Badge>
                          )}
                          {mapMeta && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400">
                              <MapIcon className="size-3 text-sky-300" />
                              {mapMeta.name}
                            </span>
                          )}
                          {enemyCmd && (
                            <span className="text-[10px] font-mono text-amber-300">
                              vs {enemyCmd.rankAbbr ? `${enemyCmd.rankAbbr}. ` : ''}
                              {enemyCmd.name}
                            </span>
                          )}
                        </div>

                        <h3 className="font-display text-xl font-bold uppercase tracking-wide text-white">
                          {m.title}
                        </h3>
                        <p className="text-xs text-slate-300/90 leading-relaxed mt-1 max-w-3xl">
                          {m.briefingText}
                        </p>

                        <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] font-mono">
                          <Badge
                            variant="outline"
                            className="bg-white/[0.04] border-white/12 text-slate-300 text-[10px] normal-case"
                          >
                            <Shield className="size-3 text-cyan-300" />
                            <span>Allowed Hulls: {m.allowedUnitClassIds.length}</span>
                          </Badge>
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
                                <Badge
                                  key={cls}
                                  variant="outline"
                                  className="bg-amber-500/14 border-amber-400/40 text-amber-200 text-[10px] normal-case"
                                >
                                  <Star className="size-2.5" />
                                  <span>Unlocks: {label}</span>
                                </Badge>
                              );
                            }

                            return (
                              <Tooltip key={cls}>
                                <TooltipTrigger
                                  render={
                                    <Badge
                                      variant="outline"
                                      className="bg-amber-500/14 border-amber-400/40 text-amber-200 text-[10px] normal-case cursor-default"
                                    />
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
                                        Spd: <strong className="text-slate-200">{Math.round(unitCfg.speed)}</strong>
                                      </span>
                                      <span>
                                        Rng: <strong className="text-cyan-300">{Math.round(unitCfg.projectileRange)}px</strong>
                                      </span>
                                    </div>
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            );
                          })}
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-2">
                        <Button
                          type="button"
                          size="lg"
                          variant={completed ? 'outline' : 'default'}
                          disabled={!unlocked}
                          onClick={() => beginMissionFlow(m)}
                          className={`h-10 px-5 font-display text-xs font-extrabold uppercase tracking-[0.12em] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                            completed
                              ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200 hover:text-emerald-100'
                              : 'bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 shadow-[0_8px_24px_rgba(52,211,153,0.28)]'
                          }`}
                        >
                          <span>{completed ? 'Replay Mission' : 'Launch Mission'}</span>
                          <ArrowRight className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </main>
        </ScrollArea>
      </div>
    </TooltipProvider>
  );
};
