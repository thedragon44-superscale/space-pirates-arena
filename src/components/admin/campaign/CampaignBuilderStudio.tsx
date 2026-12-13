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
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MenuSpaceBackdrop } from '../../common/MenuSpaceBackdrop';
import { CastAudioBrowserPanel } from './CastAudioBrowserPanel';
import { CutsceneSequencerPanel } from './CutsceneSequencerPanel';
import { MissionAssemblerPanel } from './MissionAssemblerPanel';
import { TelemetryTriggerMatrixPanel } from './TelemetryTriggerMatrixPanel';

export interface CampaignBuilderStudioProps {
  player: PlayerSession;
  onExit: () => void;
  onLaunchTestMission: (missionId: number) => void;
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
      <div className="relative h-full w-full bg-[var(--spa-bg-void)] text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-[var(--spa-crimson)] font-display text-xl font-bold uppercase tracking-[0.12em]">
          Studio Admin Access Required
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={onExit}
          className="rounded-none bg-[var(--spa-bg-surface)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] font-mono text-xs uppercase transition-colors duration-75 ease-linear cursor-pointer"
        >
          Command Bridge
        </Button>
      </div>
    );
  }

  const tabs: Array<{ id: BuilderPanel; label: string; count?: number; icon: React.ReactNode }> = [
    {
      id: 'cast',
      label: '1. Cast & Audio Browser',
      count: snapshot?.characters.length,
      icon: <Crown className="size-3.5" />,
    },
    {
      id: 'cutscenes',
      label: '2. Cutscene Sequencer',
      count: snapshot?.cutscenes.length,
      icon: <BookOpen className="size-3.5" />,
    },
    {
      id: 'barks',
      label: '3. Telemetry Trigger Matrix',
      count: snapshot?.barks.length,
      icon: <SlidersHorizontal className="size-3.5" />,
    },
    {
      id: 'missions',
      label: '4. Mission Assembler',
      count: snapshot?.campaigns.reduce((sum, c) => sum + c.missions.length, 0),
      icon: <Layers className="size-3.5" />,
    },
  ];

  return (
    <TooltipProvider>
      <div className="relative h-full w-full bg-transparent text-[var(--spa-text-primary)] flex flex-col overflow-hidden select-none">
        <MenuSpaceBackdrop accentTint="amber" />

        {/* Combined 4-Panel Studio Tab & Action Bar */}
        <div className="relative z-10 shrink-0 px-5 py-2 bg-[var(--spa-bg-surface)] border-b border-[var(--spa-border-subtle)]">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <Tabs value={panel} onValueChange={(v) => setPanel(v as BuilderPanel)}>
              <TabsList className="h-auto min-h-9 rounded-none flex-wrap bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] p-0.5 gap-1">
                {tabs.map((t) => (
                  <TabsTrigger
                    key={t.id}
                    value={t.id}
                    className="h-8 rounded-none px-3.5 font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-active:bg-[var(--spa-amber)]/20 data-active:text-[var(--spa-amber)] transition-colors duration-75 ease-linear cursor-pointer gap-1.5"
                  >
                    {t.icon}
                    <span>{t.label}</span>
                    {t.count !== undefined && (
                      <Badge
                        variant="outline"
                        className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] text-[var(--spa-text-secondary)] tabular-nums"
                      >
                        {t.count}
                      </Badge>
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={refreshAll}
              className="h-8 rounded-none px-3 bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-xs font-semibold text-[var(--spa-text-primary)] transition-colors duration-75 ease-linear cursor-pointer shrink-0"
            >
              <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {/* Panel Viewport */}
        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="max-w-7xl mx-auto w-full px-5 py-5 flex flex-col gap-4">
            {error && (
              <div className="p-3 rounded-none bg-[var(--spa-crimson)]/15 border border-[var(--spa-crimson)]/50 text-[var(--spa-crimson)] text-xs font-mono">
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
        </ScrollArea>
      </div>
    </TooltipProvider>
  );
};
