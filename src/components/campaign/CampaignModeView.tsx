// src/components/campaign/CampaignModeView.tsx
// Full 5-Mission Open Beta Progression Flow:
// Mission Select -> Pre-Cutscene -> Curated 4x5 Loadout -> Live WebGL Match (+ Non-Blocking Comms-HUD)
// -> Post-Cutscene -> Unlock Card -> Next Mission
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Map as MapIcon, RotateCcw, Users } from 'lucide-react';
import { useHideGlobalNav, useSubmodeTag } from '../../config/shellStore';
import {
  type CampaignMission,
  type CampaignRuntimeSnapshot,
  type CompleteMissionResult,
  type Cutscene,
  type PlayerCampaignLoadout,
  fetchCampaignRuntime,
  launchCampaignMission,
} from '../../services/campaignService';
import { type MapDefinition, fetchMaps } from '../../services/mapService';
import {
  type PlayerPilotCatalogResponse,
  fetchPlayerPilotCatalog,
} from '../../services/pilotFleetService';
import {
  type LoreAISnapshot,
  type SPAConfigSnapshot,
  type SPAPlayerLoadout,
  type SPAUnitConfig,
  fetchSPAConfig,
  fetchSPACosmeticKits,
  fetchSPACosmeticsCatalog,
  fetchSPALoreAI,
} from '../../services/spaService';
import { type PlayerSession, isHouseAdminRole } from '../../services/walletService';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  CockpitCanopyOverlay,
  SecondaryWorkbenchBar,
  TelemetryWell,
} from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import { CampaignFleetDocker } from './CampaignFleetDocker';
import { CampaignLiveMatch } from './CampaignLiveMatch';
import { CampaignMissionList } from './CampaignMissionList';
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
  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [stage, setStage] = useState<CampaignStage>('mission-select');
  const [lobbyTab, setLobbyTab] = useState<'missions' | 'docker'>('missions');
  const [selectedCampaignSlot, setSelectedCampaignSlot] = useState<number>(1);
  const [selectedMissionId, setSelectedMissionId] = useState<number>(0);
  const [activeLoadout, setActiveLoadout] = useState<SPAPlayerLoadout | null>(null);
  const [roomId, setRoomId] = useState<string>('');
  const [launching, setLaunching] = useState<boolean>(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<CompleteMissionResult | null>(null);

  const testLaunchConsumedRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const victoryRuntimeRefreshedRef = useRef<boolean>(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rt, cfg, maps, lore, cat] = await Promise.all([
        fetchCampaignRuntime(),
        fetchSPAConfig(),
        fetchMaps('arena').catch(() => [] as MapDefinition[]),
        fetchSPALoreAI(false).catch(() => null),
        fetchPlayerPilotCatalog(true).catch(() => null),
      ]);
      setRuntime(rt);
      setConfig(cfg);
      setArenaMaps(maps);
      setLoreAI(lore);
      setPilotCatalog(cat);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Campaign Mode');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    void fetchSPACosmeticsCatalog();
    void fetchSPACosmeticKits();
  }, [loadAll]);

  const activeCampaign = useMemo(() => {
    if (!runtime || runtime.campaigns.length === 0) return null;
    const targetMissionId = selectedMissionId || initialTestMissionId || 0;
    if (targetMissionId > 0) {
      const owning = runtime.campaigns.find((c) =>
        c.missions.some((m) => m.id === targetMissionId)
      );
      if (owning) return owning;
    }
    return runtime.campaigns.find((c) => c.isOpenBeta) || runtime.campaigns[0];
  }, [runtime, selectedMissionId, initialTestMissionId]);

  const orderedMissions = useMemo<CampaignMission[]>(() => {
    if (!activeCampaign) return [];
    return [...activeCampaign.missions].sort((a, b) => a.missionOrder - b.missionOrder);
  }, [activeCampaign]);

  const completedMissionIds = useMemo(() => {
    const set = new Set<number>();
    for (const p of runtime?.progress || []) {
      if (p.completedAt) set.add(p.missionId);
    }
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

  const activeCampaignLoadouts = useMemo<PlayerCampaignLoadout[]>(() => {
    if (!activeCampaign) return [];
    return (runtime?.campaignLoadouts || []).filter((l) => l.campaignId === activeCampaign.id);
  }, [runtime?.campaignLoadouts, activeCampaign]);

  // Hulls available in the Campaign Fleet Docker: Mission 1 starters + account unlocks (or all for admin)
  const campaignUnlockedUnits = useMemo<SPAUnitConfig[]>(() => {
    if (!config) return [];
    const admin = isHouseAdminRole(player.role);
    const unlockedSet = new Set<string>();
    for (const u of runtime?.unlockedClasses || []) unlockedSet.add(u.unitClassId);
    const m1 = orderedMissions[0];
    for (const cls of m1?.allowedUnitClassIds || []) unlockedSet.add(cls);
    for (const m of orderedMissions) {
      if (completedMissionIds.has(m.id)) {
        for (const cls of m.allowedUnitClassIds || []) unlockedSet.add(cls);
      }
    }
    return Object.values(config.units)
      .filter(
        (u) =>
          u.isEnabled &&
          !u.isBase &&
          (admin || unlockedSet.size === 0 || unlockedSet.has(u.unitClass))
      )
      .sort((a, b) => {
        if (a.isHarvester !== b.isHarvester) return a.isHarvester ? -1 : 1;
        return a.weightClass - b.weightClass || a.resourceCost - b.resourceCost;
      });
  }, [config, player.role, runtime?.unlockedClasses, orderedMissions, completedMissionIds]);

  const handleLoadoutSaved = useCallback((loadout: PlayerCampaignLoadout) => {
    setRuntime((prev) => {
      if (!prev) return prev;
      const others = prev.campaignLoadouts.filter(
        (l) => !(l.campaignId === loadout.campaignId && l.slotIndex === loadout.slotIndex)
      );
      return { ...prev, campaignLoadouts: [...others, loadout] };
    });
  }, []);

  useHideGlobalNav(stage === 'live-match');
  useSubmodeTag(
    stage === 'curated-loadout' && currentMission
      ? `Campaign · M${String(currentMission.missionOrder).padStart(2, '0')} Loadout`
      : 'Campaign'
  );

  const beginMissionFlow = useCallback(
    (mission: CampaignMission) => {
      setSelectedMissionId(mission.id);
      setLaunchError(null);
      setMatchResult(null);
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
      setRoomId(launched.roomId);
      setStage('live-match');
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : 'Failed to launch mission');
    } finally {
      setLaunching(false);
    }
  };

  const handleInstantRetryMission = useCallback(async () => {
    if (!currentMission || !activeLoadout) return;
    const launched = await launchCampaignMission(
      currentMission.id,
      activeLoadout,
      Boolean(initialTestMissionId)
    );
    if (!isMountedRef.current) return;
    setRoomId(launched.roomId);
    setStage('live-match');
  }, [currentMission, activeLoadout, initialTestMissionId]);

  const refreshRuntimeSilently = useCallback(async () => {
    try {
      const nextRuntime = await fetchCampaignRuntime();
      if (isMountedRef.current) {
        setRuntime(nextRuntime);
      }
    } catch {
      // Keep existing runtime snapshot if silent refresh fails
    }
  }, []);

  const handleLiveMatchVictory = useCallback(
    (result: CompleteMissionResult | null) => {
      if (result) {
        setMatchResult(result);
      }
      victoryRuntimeRefreshedRef.current = false;
      void fetchCampaignRuntime()
        .then((nextRuntime) => {
          if (isMountedRef.current) {
            victoryRuntimeRefreshedRef.current = true;
            setRuntime(nextRuntime);
          }
        })
        .catch(() => {});
      setRoomId('');
      if (currentMission?.postCutsceneId && cutsceneById.has(currentMission.postCutsceneId)) {
        setStage('post-cutscene');
      } else {
        setStage('unlock-card');
      }
    },
    [currentMission, cutsceneById]
  );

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
          {error ||
            'Campaign data unavailable. Ensure PostgreSQL migrations 003 & 004 have been applied.'}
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

  // STAGE 3: MISSION SETUP & CAMPAIGN LOADOUT SELECTOR
  if (stage === 'curated-loadout' && currentMission) {
    const currentMapMeta = arenaMaps.find((mp) => mp.id === currentMission.mapId) || null;
    const fcPilot = currentMission.enemyCommanderId
      ? pilotCatalog?.pilots.find(
          (p) => p.pilotId === currentMission.enemyCommanderId && p.isFleetCommander
        ) ?? null
      : null;
    const fcRank = fcPilot
      ? pilotCatalog?.ranks.find((r) => r.rankSlug === fcPilot.rankSlug)
      : undefined;
    const fcFaction = fcPilot
      ? pilotCatalog?.factions?.find((f) => f.nationKey === fcPilot.factionSlug)
      : undefined;
    const legacyEnemyCmd =
      !fcPilot && currentMission.enemyCommanderId
        ? loreAI?.commanders.find((c) => c.commanderId === currentMission.enemyCommanderId) || null
        : null;
    const currentEnemyCmd = fcPilot
      ? {
          name: fcPilot.name,
          rankAbbr: fcRank?.abbreviation,
          navyAccentColor:
            fcPilot.cardFrameColor || fcRank?.accentColor || fcFaction?.accentColor || '#f59e0b',
        }
      : legacyEnemyCmd;
    return (
      <CuratedLoadoutOverlay
        mission={currentMission}
        config={config}
        campaignLoadouts={activeCampaignLoadouts}
        selectedSlot={selectedCampaignSlot}
        onSelectSlot={setSelectedCampaignSlot}
        onOpenFleetDocker={() => {
          setLobbyTab('docker');
          setStage('mission-select');
        }}
        onLoadoutSaved={handleLoadoutSaved}
        mapName={currentMapMeta?.name ?? null}
        enemyCommander={currentEnemyCmd}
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
          if (!victoryRuntimeRefreshedRef.current) {
            void refreshRuntimeSilently();
          }
          setStage('mission-select');
        }}
      />
    );
  }

  // STAGE 4: LIVE WEBGL MATCH (+ NON-BLOCKING COMMS-HUD)
  if (stage === 'live-match' && currentMission) {
    return (
      <CampaignLiveMatch
        key={roomId || `mission-${currentMission.id}`}
        player={player}
        roomId={roomId}
        mission={currentMission}
        config={config}
        activeLoadout={activeLoadout}
        onVictory={handleLiveMatchVictory}
        onInstantRetry={handleInstantRetryMission}
        onRefitAndRetry={() => {
          setRoomId('');
          setStage('curated-loadout');
        }}
        onReturnToSelect={() => {
          setRoomId('');
          setStage('mission-select');
        }}
      />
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
          center={
            <div className="flex items-center gap-1.5">
              <ChamferButton
                type="button"
                variant={lobbyTab === 'missions' ? 'primary' : 'telemetry'}
                size="xs"
                onClick={() => setLobbyTab('missions')}
                className="h-7"
              >
                <MapIcon className="size-3" />
                <span>Missions</span>
              </ChamferButton>
              <ChamferButton
                type="button"
                variant={lobbyTab === 'docker' ? 'primary' : 'telemetry'}
                size="xs"
                onClick={() => setLobbyTab('docker')}
                className="h-7"
              >
                <Users className="size-3" />
                <span>Fleet Docker</span>
              </ChamferButton>
            </div>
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
            {lobbyTab === 'docker' ? (
              <CampaignFleetDocker
                activeCampaignId={activeCampaign?.id ?? null}
                activeCampaignLoadouts={activeCampaignLoadouts}
                selectedCampaignSlot={selectedCampaignSlot}
                onSelectCampaignSlot={setSelectedCampaignSlot}
                config={config}
                campaignUnlockedUnits={campaignUnlockedUnits}
                onLoadoutSaved={handleLoadoutSaved}
              />
            ) : (
              <CampaignMissionList
                orderedMissions={orderedMissions}
                completedMissionIds={completedMissionIds}
                isAdmin={isAdmin}
                arenaMaps={arenaMaps}
                loreAI={loreAI}
                pilotCatalog={pilotCatalog}
                config={config}
                onLaunchMission={beginMissionFlow}
              />
            )}
          </main>
        </ScrollArea>
      </div>
    </TooltipProvider>
  );
};
