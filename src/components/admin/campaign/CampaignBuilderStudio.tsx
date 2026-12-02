// src/components/admin/campaign/CampaignBuilderStudio.tsx
// Internal Studio 4-Panel Campaign Builder (strictly gated behind __ENABLE_ADMIN_TOOLS__ + house_admin).
// Panels: 1. Cast & Audio Browser | 2. Cutscene Sequencer | 3. Telemetry Trigger Matrix | 4. Mission Assembler
import React, { useCallback, useEffect, useState } from 'react';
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
import { PlayerSession } from '../../../services/walletService';
import { MenuHeader } from '../../common/MenuHeader';
import { MenuSpaceBackdrop } from '../../common/MenuSpaceBackdrop';
import {
  IconBook,
  IconCrown,
  IconLayers,
  IconRefresh,
  IconSliders,
} from '../../common/TacticalIcons';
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

export const CampaignBuilderStudio: React.FC<CampaignBuilderStudioProps> = ({
  player,
  onExit,
  onLaunchTestMission,
}) => {
  const [panel, setPanel] = useState<BuilderPanel>('missions');
  const [snapshot, setSnapshot] = useState<CampaignAdminSnapshot | null>(null);
  const [media, setMedia] = useState<StudioMediaListing>({ portraits: [], audioFiles: [] });
  const [spaConfig, setSpaConfig] = useState<SPAAdminConfigResponse | null>(null);
  const [loreAI, setLoreAI] = useState<LoreAISnapshot | null>(null);
  const [maps, setMaps] = useState<MapDefinition[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = player.role === 'house_admin';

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
      <div className="fixed inset-0 bg-[#050811] text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-rose-300 font-display text-xl font-bold uppercase">
          Studio Admin Access Required
        </div>
        <button
          type="button"
          onClick={onExit}
          className="px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-mono uppercase cursor-pointer"
        >
          Command Bridge
        </button>
      </div>
    );
  }

  const tabs: Array<{ id: BuilderPanel; label: string; count?: number; icon: React.ReactNode }> = [
    {
      id: 'cast',
      label: '1. Cast & Audio Browser',
      count: snapshot?.characters.length,
      icon: <IconCrown size={13} />,
    },
    {
      id: 'cutscenes',
      label: '2. Cutscene Sequencer',
      count: snapshot?.cutscenes.length,
      icon: <IconBook size={13} />,
    },
    {
      id: 'barks',
      label: '3. Telemetry Trigger Matrix',
      count: snapshot?.barks.length,
      icon: <IconSliders size={13} />,
    },
    {
      id: 'missions',
      label: '4. Mission Assembler',
      count: snapshot?.campaigns.reduce((sum, c) => sum + c.missions.length, 0),
      icon: <IconLayers size={13} />,
    },
  ];

  return (
    <div className="fixed inset-0 w-screen h-screen bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
      <MenuSpaceBackdrop accentTint="amber" />

      <MenuHeader
        title="Campaign & Narrative Builder"
        subtitle="Internal Studio Tool · Dual-Mode Cutscenes, Telemetry Barks & 5-Mission Open Beta"
        accent="amber"
        icon={<IconBook size={18} />}
        backLabel="Command Bridge"
        onBack={onExit}
        compact
        rightSlot={
          <button
            type="button"
            onClick={refreshAll}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            <IconRefresh size={12} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      {/* 4-Panel Tab Bar */}
      <div className="relative z-10 shrink-0 px-5 pt-3 pb-2 bg-[#070b15]/80 border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center gap-2">
          {tabs.map((t) => {
            const active = panel === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setPanel(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-display text-xs font-bold uppercase tracking-[0.09em] border transition cursor-pointer ${
                  active
                    ? 'bg-amber-400/18 border-amber-400/75 text-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.16)]'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-slate-100 hover:bg-white/[0.06]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span className="px-1.5 py-0.25 rounded bg-black/35 text-[10px] font-mono text-slate-300">
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Panel Viewport */}
      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto casino-scroll">
        <div className="max-w-7xl mx-auto w-full px-5 py-5 flex flex-col gap-4 animate-menu-in">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
              {error}
            </div>
          )}

          {!snapshot ? (
            <div className="py-16 text-center text-xs font-mono text-slate-400">
              {loading ? 'Loading Campaign & Narrative PostgreSQL tables...' : 'No campaign data loaded.'}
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
        </div>
      </main>
    </div>
  );
};
