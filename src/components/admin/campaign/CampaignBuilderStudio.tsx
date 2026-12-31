// src/components/admin/campaign/CampaignBuilderStudio.tsx
// Toonami Broadcast Deck 4-Panel Campaign Builder (strictly gated behind __ENABLE_ADMIN_TOOLS__ + house_admin).
// Panels: 1. Cast & Audio Browser | 2. Cutscene Sequencer | 3. Telemetry Trigger Matrix | 4. Mission Assembler
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Crown, Layers, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useSubmodeTag } from '../../../config/shellStore';
import {
  CampaignAdminSnapshot,
  StudioMediaListing,
  adminFetchCampaignMedia,
  adminFetchCampaignSnapshot,
} from '../../../services/campaignAdminService';
import { MapDefinition, fetchScopedMaps } from '../../../services/mapService';
import {
  type PilotAdminCatalogResponse,
  fetchAdminPilotCatalog,
} from '../../../services/pilotAdminService';
import type { PilotPackConfig } from '../../../services/pilotFleetService';
import {
  LoreAISnapshot,
  SPAAdminConfigResponse,
  adminFetchSPAConfig,
  fetchSPALoreAI,
} from '../../../services/spaService';
import {
  PlayerSession,
  isDevTesterOrAdminRole,
  isHouseAdminRole,
} from '../../../services/walletService';
import { SecondaryWorkbenchBar } from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { DeckOpsSuiteId } from '../../common/DeckOpsSwitcher';
import {
  AdminConfirmDialog,
  DeckButton,
  EngineeringBayBackdrop,
  EngineeringSuitePills,
  type LaneScope,
  type LaneSortBy,
  useDevAuthors,
} from '../ui';
import { CastAudioBrowserPanel } from './CastAudioBrowserPanel';
import { CutsceneSequencerPanel } from './CutsceneSequencerPanel';
import { MissionAssemblerPanel } from './MissionAssemblerPanel';
import { TelemetryTriggerMatrixPanel } from './TelemetryTriggerMatrixPanel';

export interface CampaignBuilderStudioProps {
  player: PlayerSession;
  onExit: () => void;
  onLaunchTestMission: (missionId: number) => void;
  onSelectSuite?: (suite: DeckOpsSuiteId) => void;
}

type BuilderPanel = 'cast' | 'cutscenes' | 'barks' | 'missions';

const PANEL_SUBMODE_LABELS: Record<BuilderPanel, string> = {
  cast: 'Cast',
  cutscenes: 'Cutscenes',
  barks: 'Barks',
  missions: 'Missions',
};

export const CampaignBuilderStudio: React.FC<CampaignBuilderStudioProps> = ({
  player,
  onExit,
  onLaunchTestMission,
  onSelectSuite,
}) => {
  const [panel, setPanel] = useState<BuilderPanel>('cast');
  useSubmodeTag(`Campaign Studio · ${PANEL_SUBMODE_LABELS[panel]}`);
  const [snapshot, setSnapshot] = useState<CampaignAdminSnapshot | null>(null);
  const [media, setMedia] = useState<StudioMediaListing>({ portraits: [], audioFiles: [] });
  const [spaConfig, setSpaConfig] = useState<SPAAdminConfigResponse | null>(null);
  const [loreAI, setLoreAI] = useState<LoreAISnapshot | null>(null);
  const [maps, setMaps] = useState<MapDefinition[]>([]);
  const [packConfigs, setPackConfigs] = useState<PilotPackConfig[]>([]);
  const [pilotCatalog, setPilotCatalog] = useState<PilotAdminCatalogResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [activePanelDirty, setActivePanelDirty] = useState<boolean>(false);
  const [pendingNav, setPendingNav] = useState<
    | null
    | { kind: 'panel'; panel: BuilderPanel }
    | { kind: 'refresh' }
    | { kind: 'suite'; suite: DeckOpsSuiteId }
  >(null);

  const isAdmin = isHouseAdminRole(player.role);
  const canAuthor = isDevTesterOrAdminRole(player.role);
  const [laneScope, setLaneScope] = useState<LaneScope>(isAdmin ? 'live' : 'drafts');
  const [authorFilter, setAuthorFilter] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<LaneSortBy>('updated_desc');
  const [pickerCutscenes, setPickerCutscenes] = useState<CampaignAdminSnapshot['cutscenes']>([]);
  const devAuthors = useDevAuthors(isAdmin);

  const effectivePickerSandboxAuthorId =
    laneScope === 'drafts' ? (isAdmin ? authorFilter ?? player.id : player.id) : null;

  const scopeQuery = useMemo(
    () => ({
      scope: laneScope,
      authorId: isAdmin ? authorFilter : player.id,
      sortBy,
    }),
    [laneScope, isAdmin, authorFilter, player.id, sortBy]
  );

  const refreshAll = useCallback(async () => {
    if (!canAuthor) return;
    setLoading(true);
    setError(null);
    const pickerQuery = effectivePickerSandboxAuthorId
      ? { includeSandboxAuthorId: effectivePickerSandboxAuthorId }
      : { scope: 'live' as const };
    try {
      const [snap, pickerSnap, med, cfg, lore, mapList, pilotCat] = await Promise.all([
        adminFetchCampaignSnapshot(scopeQuery),
        adminFetchCampaignSnapshot(pickerQuery).catch(() => null),
        adminFetchCampaignMedia().catch(() => ({ portraits: [], audioFiles: [] })),
        adminFetchSPAConfig(),
        fetchSPALoreAI(true),
        fetchScopedMaps(pickerQuery, 'arena').catch(() => [] as MapDefinition[]),
        fetchAdminPilotCatalog(pickerQuery).catch(() => null),
      ]);
      setSnapshot(snap);
      setPickerCutscenes(pickerSnap?.cutscenes ?? snap.cutscenes);
      setMedia(med);
      setSpaConfig(cfg);
      setLoreAI(lore);
      setMaps(mapList);
      setPilotCatalog(pilotCat);
      setPackConfigs(Array.isArray(pilotCat?.packConfigs) ? pilotCat.packConfigs : []);
      setRefreshNonce((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load Campaign Builder');
    } finally {
      setLoading(false);
    }
  }, [canAuthor, scopeQuery, effectivePickerSandboxAuthorId]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const fleetCommanders = useMemo(
    () => (pilotCatalog?.pilots ?? []).filter((p) => p.isFleetCommander),
    [pilotCatalog?.pilots]
  );
  const pilotRanks = useMemo(() => pilotCatalog?.ranks ?? [], [pilotCatalog?.ranks]);

  const refreshMedia = useCallback(() => {
    void adminFetchCampaignMedia().then(setMedia).catch(() => {});
  }, []);

  const requestPanelChange = useCallback(
    (nextPanel: BuilderPanel) => {
      if (nextPanel === panel) return;
      if (activePanelDirty) {
        setPendingNav({ kind: 'panel', panel: nextPanel });
        return;
      }
      setPanel(nextPanel);
    },
    [panel, activePanelDirty]
  );

  const requestRefreshAll = useCallback(() => {
    if (activePanelDirty) {
      setPendingNav({ kind: 'refresh' });
      return;
    }
    void refreshAll();
  }, [activePanelDirty, refreshAll]);

  const requestSuiteChange = useCallback(
    (suite: DeckOpsSuiteId) => {
      if (!onSelectSuite) return;
      if (activePanelDirty) {
        setPendingNav({ kind: 'suite', suite });
        return;
      }
      onSelectSuite(suite);
    },
    [activePanelDirty, onSelectSuite]
  );

  const confirmDiscardAndProceed = useCallback(() => {
    const target = pendingNav;
    setPendingNav(null);
    setActivePanelDirty(false);
    if (!target) return;
    if (target.kind === 'panel') {
      setPanel(target.panel);
    } else if (target.kind === 'suite') {
      onSelectSuite?.(target.suite);
    } else {
      void refreshAll();
    }
  }, [pendingNav, refreshAll, onSelectSuite]);

  if (!canAuthor) {
    return (
      <div className="relative h-full w-full bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-[var(--spa-danger)] font-display text-xl font-bold uppercase tracking-[0.12em]">
          Studio Authoring Access Required
        </div>
        <DeckButton type="button" variant="outline" size="md" onClick={onExit}>
          Command Bridge
        </DeckButton>
      </div>
    );
  }

  const tabs: Array<{
    id: BuilderPanel;
    label: string;
    shortLabel: string;
    count?: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'cast',
      label: '1. Cast & Audio',
      shortLabel: '1. Cast',
      count: snapshot?.characters.length,
      icon: <Crown className="size-3" />,
    },
    {
      id: 'cutscenes',
      label: '2. Cutscene Sequencer',
      shortLabel: '2. Cutscenes',
      count: snapshot?.cutscenes.length,
      icon: <BookOpen className="size-3" />,
    },
    {
      id: 'barks',
      label: '3. Telemetry Trigger Matrix',
      shortLabel: '3. Triggers',
      count: snapshot?.barks.length,
      icon: <SlidersHorizontal className="size-3" />,
    },
    {
      id: 'missions',
      label: '4. Mission Assembler',
      shortLabel: '4. Missions',
      count: snapshot?.campaigns.reduce((sum, c) => sum + c.missions.length, 0),
      icon: <Layers className="size-3" />,
    },
  ];

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full bg-[#06070a] text-[var(--spa-text-primary)] flex flex-col overflow-hidden select-none">
        <EngineeringBayBackdrop />

        {/* Standardized h-10 SecondaryWorkbenchBar with Broadcast Deck Pipeline Pills */}
        <SecondaryWorkbenchBar
          accent="amber"
          left={
            <EngineeringSuitePills
              player={player}
              activeSuite="campaign-builder"
              onSelectSuite={onSelectSuite ? requestSuiteChange : undefined}
            />
          }
          center={
            <div className="flex items-center gap-1 overflow-x-auto">
              {tabs.map((t) => {
                const active = panel === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => requestPanelChange(t.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 h-7 px-2.5 rounded-none border-2 font-mono text-[10px] font-bold uppercase tracking-[0.08em] spa-snap cursor-pointer whitespace-nowrap',
                      active
                        ? 'border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-[var(--spa-text-primary)]'
                    )}
                  >
                    {t.icon}
                    <span className="hidden xl:inline">{t.label}</span>
                    <span className="xl:hidden">{t.shortLabel}</span>
                    {t.count !== undefined && (
                      <span
                        className={cn(
                          'px-1 py-0 text-[9px] font-mono font-bold spa-tabular',
                          active
                            ? 'bg-[#06070a]/20 text-[#06070a]'
                            : 'bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[var(--spa-text-primary)]'
                        )}
                      >
                        {t.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          }
          right={
            <DeckButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={requestRefreshAll}
              className="shrink-0"
            >
              <RefreshCw className={cn('size-3', loading && 'animate-spin')} />
              <span className="hidden sm:inline">Refresh</span>
            </DeckButton>
          }
        />

        {/* Viewport-Locked Panel Workspace */}
        <div className="relative z-10 flex-1 min-h-0 overflow-hidden flex flex-col">
          <main
            className={cn(
              'mx-auto w-full px-5 py-4 flex-1 min-h-0 flex flex-col gap-3 overflow-hidden',
              panel === 'cutscenes' ? 'max-w-[1760px]' : 'max-w-7xl'
            )}
          >
            {error && (
              <div className="shrink-0 p-3 rounded-none bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] text-[var(--spa-danger)] text-xs font-mono">
                {error}
              </div>
            )}

            {!snapshot ? (
              <div className="flex-1 flex items-center justify-center text-xs font-mono text-[var(--spa-text-secondary)]">
                {loading
                  ? 'Loading Campaign & Narrative PostgreSQL tables...'
                  : 'No campaign data loaded.'}
              </div>
            ) : (
              <>
                {panel === 'cast' && (
                  <CastAudioBrowserPanel
                    snapshot={snapshot}
                    media={media}
                    nations={loreAI?.nations || []}
                    commanders={[]}
                    refreshNonce={refreshNonce}
                    onSnapshotUpdated={setSnapshot}
                    onMediaRefresh={refreshMedia}
                    onDirtyChange={setActivePanelDirty}
                  />
                )}

                {panel === 'cutscenes' && (
                  <CutsceneSequencerPanel
                    snapshot={snapshot}
                    media={media}
                    refreshNonce={refreshNonce}
                    onSnapshotUpdated={setSnapshot}
                    onMediaRefresh={refreshMedia}
                    onDirtyChange={setActivePanelDirty}
                    isAdmin={isAdmin}
                    laneScope={laneScope}
                    onLaneScopeChange={setLaneScope}
                    authorFilter={authorFilter}
                    onAuthorFilterChange={setAuthorFilter}
                    sortBy={sortBy}
                    onSortChange={setSortBy}
                    devAuthors={devAuthors}
                    scopeQuery={scopeQuery}
                    onRefreshAll={refreshAll}
                  />
                )}

                {panel === 'barks' && (
                  <TelemetryTriggerMatrixPanel
                    snapshot={snapshot}
                    media={media}
                    fleetCommanders={fleetCommanders}
                    ranks={pilotRanks}
                    nations={loreAI?.nations || []}
                    onSnapshotUpdated={setSnapshot}
                    onMediaRefresh={refreshMedia}
                    onDirtyChange={setActivePanelDirty}
                  />
                )}

                {panel === 'missions' && (
                  <MissionAssemblerPanel
                    snapshot={snapshot}
                    maps={maps}
                    rulesets={spaConfig?.rulesets || []}
                    units={spaConfig?.units || {}}
                    fleetCommanders={fleetCommanders}
                    ranks={pilotRanks}
                    packConfigs={packConfigs}
                    pickerCutscenes={pickerCutscenes}
                    refreshNonce={refreshNonce}
                    onSnapshotUpdated={setSnapshot}
                    onMediaRefresh={refreshMedia}
                    onDirtyChange={setActivePanelDirty}
                    onLaunchTestMission={onLaunchTestMission}
                    isAdmin={isAdmin}
                    laneScope={laneScope}
                    onLaneScopeChange={setLaneScope}
                    authorFilter={authorFilter}
                    onAuthorFilterChange={setAuthorFilter}
                    sortBy={sortBy}
                    onSortChange={setSortBy}
                    devAuthors={devAuthors}
                    scopeQuery={scopeQuery}
                    onRefreshAll={refreshAll}
                  />
                )}
              </>
            )}
          </main>
        </div>

        <AdminConfirmDialog
          open={pendingNav !== null}
          accent="amber"
          title="Discard Unsaved Changes?"
          description={
            pendingNav?.kind === 'refresh'
              ? 'Refreshing from PostgreSQL will overwrite uncommitted edits in the active panel.'
              : pendingNav?.kind === 'suite'
              ? `Leaving Campaign Builder will discard uncommitted edits in ${PANEL_SUBMODE_LABELS[panel]}.`
              : `Switching to ${
                  pendingNav?.kind === 'panel' ? PANEL_SUBMODE_LABELS[pendingNav.panel] : ''
                } will discard uncommitted edits in ${PANEL_SUBMODE_LABELS[panel]}.`
          }
          confirmLabel={pendingNav?.kind === 'refresh' ? 'Discard & Refresh' : 'Discard & Switch'}
          busy={loading}
          onCancel={() => setPendingNav(null)}
          onConfirm={confirmDiscardAndProceed}
        />
      </div>
    </TooltipProvider>
  );
};
