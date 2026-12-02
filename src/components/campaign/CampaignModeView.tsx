// src/components/campaign/CampaignModeView.tsx
// Full 5-Mission Open Beta Progression Flow:
// Mission Select -> Pre-Cutscene -> Curated 4x5 Loadout -> Live WebGL Match (+ Non-Blocking Comms-HUD)
// -> Post-Cutscene -> Unlock Card -> Next Mission
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { narrativeAudio } from '../../audio/narrativeAudio';
import { spAudio } from '../../audio/spacePiratesAudio';
import { useSettingsStore } from '../../config/settingsStore';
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
import { PlayerSession } from '../../services/walletService';
import { formatUnitClassName } from '../../utils/unitFormatting';
import { SpacePiratesArenaRulesModal } from '../admin/SpacePiratesArenaRulesModal';
import { MenuHeader } from '../common/MenuHeader';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import {
  IconArrowRight,
  IconCheck,
  IconCrown,
  IconMap,
  IconRefresh,
  IconShield,
} from '../common/TacticalIcons';
import { ArenaDeployDeck } from '../spacePiratesArena/ArenaDeployDeck';
import { ArenaSeatsHUD } from '../spacePiratesArena/ArenaSeatsHUD';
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
  const [deckHeight, setDeckHeight] = useState<number>(152);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const deckWrapRef = useRef<HTMLDivElement | null>(null);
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
    deployUnit,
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

  // Measure bottom deploy deck height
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
  }, [stage, hud.phase]);

  // Esc menu during live campaign match
  useEffect(() => {
    if (stage !== 'live-match') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (rulesModalOpen) {
        setRulesModalOpen(false);
        return;
      }
      setPauseMenuOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage, rulesModalOpen]);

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

  if (loading) {
    return (
      <div className="fixed inset-0 bg-[#050811] text-cyan-300 font-mono text-sm flex items-center justify-center">
        Loading Open Beta Campaign...
      </div>
    );
  }

  if (error || !runtime || !config) {
    return (
      <div className="fixed inset-0 bg-[#050811] text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-rose-300 font-mono text-sm max-w-lg text-center">
          {error || 'Campaign data unavailable. Ensure PostgreSQL migrations 003 & 004 have been applied.'}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={loadAll}
            className="px-4 py-2 rounded-xl bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 text-xs font-mono uppercase cursor-pointer"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={onExitToMenu}
            className="px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-mono uppercase cursor-pointer"
          >
            Command Bridge
          </button>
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
      <div className="fixed inset-0 w-screen h-screen bg-slate-950 overflow-hidden select-none">
        {/* Live 60Hz Direct WebGL Arena Canvas — never blocked or paused by Comms-HUD */}
        <div className="absolute inset-0">
          <ArenaViewport
            latestStateRef={latestStateRef}
            consumeLatestSnapshot={consumeLatestSnapshot}
            resources={config.resources}
            bottomInsetPx={deckHeight}
          />
        </div>

        {/* Non-Blocking Combat Overlays */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-20"
          style={{ bottom: deckHeight }}
        >
          <ArenaSeatsHUD
            seats={hud.seats}
            myPlayerId={player.id}
            maxActiveUnitsPerSeat={hud.maxActiveUnitsPerSeat}
          />

          {/* Mission Pill */}
          <div className="absolute top-3 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full bg-[#070b18]/85 border border-emerald-400/40 text-[10px] font-mono uppercase tracking-[0.16em] text-emerald-200 shadow-lg">
            Campaign M0{currentMission.missionOrder} · {currentMission.title}
          </div>

          {/* Non-blocking Comms-HUD in top-center slot below the Mission Pill */}
          {hud.phase === MatchPhase.Active && (
            <CommsHudOverlay incomingEvent={latestCommsEvent} topOffsetPx={44} />
          )}

          {/* Countdown / Connecting Overlay */}
          {(hud.phase === MatchPhase.Lobby || hud.phase === MatchPhase.Countdown) && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="px-10 py-6 rounded-3xl bg-[#070b15]/88 backdrop-blur-md border-2 border-emerald-400/70 text-center shadow-[0_0_50px_rgba(52,211,153,0.3)]">
                <div className="text-xs font-mono uppercase tracking-[0.22em] text-emerald-300">
                  Mission 0{currentMission.missionOrder} · {currentMission.title}
                </div>
                <div className="font-display text-5xl font-extrabold text-white mt-1">
                  {hud.phase === MatchPhase.Countdown ? countdownSec : 'SYNCING'}
                </div>
              </div>
            </div>
          )}

          {/* Defeat Overlay */}
          {defeatOverlayOpen && (
            <div className="pointer-events-auto absolute inset-0 bg-[#040712]/82 backdrop-blur-md flex items-center justify-center p-4 z-40">
              <div className="w-full max-w-md glass-panel-elevated rounded-2xl border-2 border-rose-400/50 p-6 text-center flex flex-col gap-4">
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
                  <button
                    type="button"
                    onClick={() => {
                      leaveSeat();
                      setRoomId('');
                      setDefeatOverlayOpen(false);
                      setStage('curated-loadout');
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    <IconRefresh size={13} />
                    <span>Refit &amp; Retry</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      leaveSeat();
                      setRoomId('');
                      setDefeatOverlayOpen(false);
                      setStage('mission-select');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-display font-bold uppercase text-slate-200 cursor-pointer"
                  >
                    Mission Select
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Esc Pause Menu */}
          {pauseMenuOpen && !defeatOverlayOpen && (
            <div
              onClick={() => setPauseMenuOpen(false)}
              className="pointer-events-auto absolute inset-0 bg-[#03060d]/72 backdrop-blur-sm flex items-center justify-center p-4 z-40"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm glass-panel-elevated rounded-2xl p-6 flex flex-col gap-3"
              >
                <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-300">
                  Mission 0{currentMission.missionOrder}
                </div>
                <h3 className="font-display text-xl font-bold uppercase text-white">
                  {currentMission.title}
                </h3>
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#040814]/75 border border-white/[0.08] text-xs font-mono">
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
                <button
                  type="button"
                  onClick={() => setPauseMenuOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                >
                  Resume Combat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    spAudio.stopBGM();
                    narrativeAudio.stop();
                    leaveSeat();
                    setRoomId('');
                    setPauseMenuOpen(false);
                    setStage('curated-loadout');
                  }}
                  className="w-full py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  Abort &amp; Refit Loadout
                </button>
                <button
                  type="button"
                  onClick={() => {
                    spAudio.stopBGM();
                    narrativeAudio.stop();
                    leaveSeat();
                    setRoomId('');
                    setPauseMenuOpen(false);
                    setStage('mission-select');
                  }}
                  className="w-full py-2.5 rounded-xl bg-white/[0.07] border border-white/15 text-slate-200 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  Return to Campaign Map
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Deploy Deck restricted to mission.allowedUnitClassIds */}
        <div ref={deckWrapRef} className="fixed inset-x-0 bottom-0 z-30">
          <ArenaDeployDeck
            status={status}
            hud={hud}
            mySeat={mySeat}
            config={config}
            activeLoadout={activeLoadout}
            allowedUnitClassIds={currentMission.allowedUnitClassIds}
            onDeployUnit={handleDeployUnitWithAudio}
            onDeploySquad={handleDeploySquadWithAudio}
            onOpenRules={() => setRulesModalOpen(true)}
            onOpenMenu={() => setPauseMenuOpen((prev) => !prev)}
          />
        </div>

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
  const isAdmin = player.role === 'house_admin';

  return (
    <div className="fixed inset-0 w-screen h-screen bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
      <MenuSpaceBackdrop accentTint="cyan" />

      <MenuHeader
        title={activeCampaign?.title || 'Open Beta Campaign'}
        subtitle={
          activeCampaign?.description ||
          '5-Mission Tactical Progression · Dual-Mode Narrative Engine'
        }
        accent="cyan"
        icon={<IconCrown size={18} />}
        backLabel="Command Bridge"
        onBack={onExitToMenu}
        compact
        rightSlot={
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-[11px] font-mono">
              Cleared: <strong>{completedMissionIds.size}</strong> / {orderedMissions.length}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-200 text-[11px] font-mono">
              Unlocks: <strong>{unlockedCount}</strong>
            </span>
          </div>
        }
      />

      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto p-6">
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
                className={`rounded-2xl p-5 border-2 transition ${
                  unlocked
                    ? completed
                      ? 'bg-[#081320]/88 border-emerald-400/45 hover:border-emerald-300/75'
                      : 'bg-[#091224]/92 border-cyan-400/50 hover:border-cyan-300/80 shadow-[0_12px_36px_rgba(34,211,238,0.12)]'
                    : 'bg-white/[0.02] border-white/[0.06] opacity-55'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 text-[10px] font-mono font-bold uppercase">
                        Mission 0{m.missionOrder}
                      </span>
                      {completed && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[10px] font-mono font-bold uppercase">
                          <IconCheck size={10} /> Completed
                        </span>
                      )}
                      {!unlocked && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-white/10 text-slate-400 text-[10px] font-mono uppercase">
                          Locked · Clear Mission 0{m.missionOrder - 1}
                        </span>
                      )}
                      {mapMeta && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400">
                          <IconMap size={11} className="text-sky-300" />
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
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.04] border border-white/10 text-slate-300">
                        <IconShield size={11} className="text-cyan-300" />
                        Allowed Hulls: {m.allowedUnitClassIds.length}
                      </span>
                      {m.rewardUnitClassIds.map((cls) => (
                        <span
                          key={cls}
                          className="px-2 py-0.5 rounded bg-amber-500/14 border border-amber-400/40 text-amber-200"
                        >
                          ★ Unlocks: {config.units[cls]?.displayName || formatUnitClassName(cls)}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!unlocked}
                      onClick={() => beginMissionFlow(m)}
                      className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-display text-xs font-extrabold uppercase tracking-[0.12em] transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                        completed
                          ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200'
                          : 'bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 shadow-[0_8px_24px_rgba(52,211,153,0.28)]'
                      }`}
                    >
                      <span>{completed ? 'Replay Mission' : 'Launch Mission'}</span>
                      <IconArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
};
