// src/components/admin/campaign/CampaignBuilderStudio.tsx
// Internal Studio 4-Panel Campaign Builder (strictly gated behind __ENABLE_ADMIN_TOOLS__ + house_admin).
// Panels: 1. Cast & Audio Browser | 2. Cutscene Sequencer | 3. Telemetry Trigger Matrix | 4. Mission Assembler
import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Crown, Layers, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useSubmodeTag } from '../../../config/shellStore';
import {
  CampaignAdminSnapshot,
  StudioMediaListing,
  adminFetchCampaignMedia,
  adminFetchCampaignSnapshot,
} from '../../../services/campaignAdminService';
import { MapDefinition, fetchMaps } from '../../../services/mapService';
import {
  LoreAISnapshot,
  SPAAdminConfigResponse,
  adminFetchSPAConfig,
  fetchSPALoreAI,
} from '../../../services/spaService';
import { PlayerSession, isHouseAdminRole } from '../../../services/walletService';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ChamferButton,
  SecondaryWorkbenchBar,
} from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { DeckOpsSuiteId } from '../../common/DeckOpsSwitcher';
import { EngineeringBayBackdrop, EngineeringSuitePills } from '../EngineeringSuiteBar';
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
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = isHouseAdminRole(player.role);

  const refreshAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [snap, med, cfg, lore, mapList] = await Promise.all([
        adminFetchCampaignSnapshot(),
        adminFetchCampaignMedia().catch(() => ({ portraits: [], audioFiles: [] })),
        adminFetchSPAConfig(),
        fetchSPALoreAI(true),
        fetchMaps('arena').catch(() => [] as MapDefinition[]),
      ]);
      setSnapshot(snap);
      setMedia(med);
      setSpaConfig(cfg);
      setLoreAI(lore);
      setMaps(mapList);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load Campaign Builder');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const refreshMedia = useCallback(() => {
    void adminFetchCampaignMedia().then(setMedia).catch(() => {});
  }, []);

  if (!isAdmin) {
    return (
      <div className="relative h-full w-full bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-[var(--spa-danger)] font-display text-xl font-bold uppercase tracking-[0.12em]">
          Studio Admin Access Required
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={onExit}
          className="rounded-none bg-[var(--spa-surface-bulkhead)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] font-mono text-xs uppercase transition-colors duration-75 ease-linear cursor-pointer"
        >
          Command Bridge
        </Button>
      </div>
    );
  }

  const tabs: Array<{ id: BuilderPanel; label: string; shortLabel: string; count?: number; icon: React.ReactNode }> = [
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
    <TooltipProvider>
      <div className="relative h-full w-full bg-[#05070d] text-[var(--spa-text-primary)] flex flex-col overflow-hidden select-none">
        <EngineeringBayBackdrop />

        {/* Standardized h-10 SecondaryWorkbenchBar with Amber 4-Step Pipeline Bar */}
        <SecondaryWorkbenchBar
          accent="amber"
          left={
            <EngineeringSuitePills
              player={player}
              activeSuite="campaign-builder"
              onSelectSuite={onSelectSuite}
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
                    onClick={() => setPanel(t.id)}
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 spa-chamfer-sm border font-display text-[10px] font-bold uppercase tracking-[0.09em] spa-snap cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                    }`}
                  >
                    {t.icon}
                    <span className="hidden xl:inline">{t.label}</span>
                    <span className="xl:hidden">{t.shortLabel}</span>
                    {t.count !== undefined && (
                      <Badge
                        variant="outline"
                        className="h-4 rounded-none px-1 py-0 text-[9px] font-mono bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-inherit spa-tabular"
                      >
                        {t.count}
                      </Badge>
                    )}
                  </button>
                );
              })}
            </div>
          }
          right={
            <ChamferButton
              type="button"
              size="xs"
              variant="telemetry"
              onClick={refreshAll}
              className="h-7 shrink-0"
            >
              <RefreshCw className={`size-3 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </ChamferButton>
          }
        />

        {/* Viewport-Locked Panel Workspace */}
        <div className="relative z-10 flex-1 min-h-0 overflow-hidden flex flex-col">
          <main className="max-w-7xl mx-auto w-full px-5 py-4 flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
            {error && (
              <div className="shrink-0 p-3 spa-chamfer-sm bg-[var(--spa-danger)]/15 border border-[var(--spa-danger)]/50 text-[var(--spa-danger)] text-xs font-mono">
                {error}
              </div>
            )}

            {!snapshot ? (
              <div className="py-16 text-center text-xs font-mono text-[var(--spa-text-secondary)]">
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
                    onSnapshotUpdated={setSnapshot}
                    onMediaRefresh={refreshMedia}
                  />
                )}

                {panel === 'cutscenes' && (
                  <CutsceneSequencerPanel
                    snapshot={snapshot}
                    media={media}
                    onSnapshotUpdated={setSnapshot}
                  />
                )}

                {panel === 'barks' && (
                  <TelemetryTriggerMatrixPanel
                    snapshot={snapshot}
                    media={media}
                    commanders={loreAI?.commanders || []}
                    nations={loreAI?.nations || []}
                    onSnapshotUpdated={setSnapshot}
                  />
                )}

                {panel === 'missions' && (
                  <MissionAssemblerPanel
                    snapshot={snapshot}
                    maps={maps}
                    rulesets={spaConfig?.rulesets || []}
                    units={spaConfig?.units || {}}
                    commanders={loreAI?.commanders || []}
                    onSnapshotUpdated={setSnapshot}
                    onLaunchTestMission={onLaunchTestMission}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
};
