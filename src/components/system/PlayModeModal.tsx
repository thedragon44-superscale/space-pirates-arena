// src/components/system/PlayModeModal.tsx
// Global Play Operations modal opened from GlobalNavHeader -> PLAY.
// Houses the 4 core mode launch cards (Arena, Multiplayer, Campaign, Map Builder)
// so MainMenu stays an unobstructed space-backdrop viewport.
import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Crosshair,
  Globe2,
  Orbit,
  Swords,
} from 'lucide-react';
import type { AppView, MapBuilderTab } from '../../App';
import { fetchCampaignRuntime } from '../../services/campaignService';
import type { PlayerSession } from '../../services/walletService';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ChamferButton,
  PlayTileVignette,
  TacticalFrame,
} from '@/components/ui/tactical';

export interface PlayModeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  player: PlayerSession;
  onNavigate: (view: AppView) => void;
  onOpenArenaBrowser: () => void;
  onOpenMapBuilder: (tab?: MapBuilderTab) => void;
}

interface CampaignProgressSummary {
  cleared: number;
  total: number;
  campaignTitle: string | null;
}

export const PlayModeModal: React.FC<PlayModeModalProps> = ({
  open,
  onOpenChange,
  player,
  onNavigate,
  onOpenArenaBrowser,
  onOpenMapBuilder,
}) => {
  const [campaignProgress, setCampaignProgress] = useState<CampaignProgressSummary | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetchCampaignRuntime()
      .then((snap) => {
        if (!active) return;
        const primaryCampaign = snap.campaigns?.[0];
        const total = primaryCampaign?.missions?.length ?? 0;
        const clearedIds = new Set(
          (snap.progress ?? [])
            .filter((p) => Boolean(p.completedAt))
            .map((p) => p.missionId)
        );
        const cleared = primaryCampaign
          ? primaryCampaign.missions.filter((m) => clearedIds.has(m.id)).length
          : clearedIds.size;
        setCampaignProgress({
          cleared,
          total,
          campaignTitle: primaryCampaign?.title ?? null,
        });
      })
      .catch(() => {
        // Non-fatal: tile degrades cleanly to neutral telemetry badge
      });
    return () => {
      active = false;
    };
  }, [open, player.id]);

  const activateOnKey = (e: React.KeyboardEvent, action: () => void) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      action();
    }
  };

  const handleSelectArena = () => {
    onOpenChange(false);
    onNavigate('space-pirates-arena');
  };

  const handleSelectMultiplayer = () => {
    onOpenChange(false);
    onOpenArenaBrowser();
  };

  const handleSelectCampaign = () => {
    onOpenChange(false);
    onNavigate('campaign-mode');
  };

  const handleSelectMapBuilder = (tab?: MapBuilderTab) => {
    onOpenChange(false);
    onOpenMapBuilder(tab);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(96vw,960px)] max-w-[96vw] sm:max-w-[960px] border-0 bg-transparent p-0 shadow-none">
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="cyan"
          contentClassName="p-5 sm:p-6 gap-4 max-h-[90vh] overflow-y-auto"
        >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)] flex items-center gap-1.5">
              <Crosshair className="size-3.5" />
              <span>Play Operations // Select Sector</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Choose Game Mode
            </DialogTitle>
          </DialogHeader>

          <section
            aria-label="Play Operations"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
          >
            {/* 1. Arena (Arena Skirmish — PvE / Private) */}
            <TacticalFrame
              variant="telemetry"
              chamfer="md"
              accent="cyan"
              interactive
              role="button"
              tabIndex={0}
              onClick={handleSelectArena}
              onKeyDown={(e) => activateOnKey(e, handleSelectArena)}
              className="min-h-[218px]"
              contentClassName="relative flex flex-col justify-between"
            >
              <div className="relative h-28 w-full overflow-hidden border-b border-[var(--spa-border-dim)]">
                <PlayTileVignette variant="arena" accent="cyan" />
                <span className="absolute top-2 left-2.5 inline-flex items-center gap-1 h-5 px-2 spa-chamfer-sm bg-[rgba(5,7,13,0.88)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-mono text-[9px] font-bold uppercase tracking-[0.14em]">
                  <Swords className="size-2.5" />
                  <span>PvE / Private</span>
                </span>
              </div>

              <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                <div>
                  <h2 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] group-hover:text-[var(--spa-cyan)] spa-snap">
                    Arena
                  </h2>
                  <p className="text-[11px] text-[var(--spa-text-secondary)] leading-snug mt-1">
                    Arena Skirmish — quick-launch or resume a private 2–4 seat tactical sector vs Lore AI Naval Commanders.
                  </p>
                </div>
                <ChamferButton variant="primary" size="xs" asSpan className="w-full justify-between">
                  <span>Enter Skirmish</span>
                  <ArrowRight className="size-3.5" />
                </ChamferButton>
              </div>
            </TacticalFrame>

            {/* 2. Multiplayer (Public PvP Lobby / Room Browser) */}
            <TacticalFrame
              variant="telemetry"
              chamfer="md"
              accent="amber"
              interactive
              role="button"
              tabIndex={0}
              onClick={handleSelectMultiplayer}
              onKeyDown={(e) => activateOnKey(e, handleSelectMultiplayer)}
              className="min-h-[218px]"
              contentClassName="relative flex flex-col justify-between"
            >
              <div className="relative h-28 w-full overflow-hidden border-b border-[var(--spa-border-dim)]">
                <PlayTileVignette variant="arena" accent="amber" />
                <span className="absolute top-2 left-2.5 inline-flex items-center gap-1 h-5 px-2 spa-chamfer-sm bg-[rgba(5,7,13,0.88)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-mono text-[9px] font-bold uppercase tracking-[0.14em]">
                  <Globe2 className="size-2.5" />
                  <span>Live PvP Rooms</span>
                </span>
              </div>

              <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                <div>
                  <h2 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] group-hover:text-[var(--spa-amber-hot)] spa-snap">
                    Multiplayer
                  </h2>
                  <p className="text-[11px] text-[var(--spa-text-secondary)] leading-snug mt-1">
                    Public PvP Lobby — browse open commander rooms, take a live fireteam seat, or host a public PvP match.
                  </p>
                </div>
                <ChamferButton variant="telemetry" size="xs" asSpan className="w-full justify-between">
                  <span>Room Browser</span>
                  <ArrowRight className="size-3.5" />
                </ChamferButton>
              </div>
            </TacticalFrame>

            {/* 3. Campaign (Campaign Operations + cleared mission badge) */}
            <TacticalFrame
              variant="telemetry"
              chamfer="md"
              accent="amber"
              interactive
              role="button"
              tabIndex={0}
              onClick={handleSelectCampaign}
              onKeyDown={(e) => activateOnKey(e, handleSelectCampaign)}
              className="min-h-[218px]"
              contentClassName="relative flex flex-col justify-between"
            >
              <div className="relative h-28 w-full overflow-hidden border-b border-[var(--spa-border-dim)]">
                <PlayTileVignette variant="campaign" accent="amber" />
                <span className="absolute top-2 left-2.5 inline-flex items-center gap-1 h-5 px-2 spa-chamfer-sm bg-[rgba(5,7,13,0.88)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[9px] font-bold uppercase tracking-[0.12em] spa-tabular">
                  <BookOpen className="size-2.5" />
                  <span>
                    {campaignProgress && campaignProgress.total > 0
                      ? `Cleared ${campaignProgress.cleared} / ${campaignProgress.total}`
                      : 'Campaign Ops'}
                  </span>
                </span>
              </div>

              <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                <div>
                  <h2 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] group-hover:text-[var(--spa-amber-hot)] spa-snap">
                    Campaign
                  </h2>
                  <p className="text-[11px] text-[var(--spa-text-secondary)] leading-snug mt-1">
                    {campaignProgress?.campaignTitle
                      ? `${campaignProgress.campaignTitle} — scripted briefings, hull unlocks & requisition drops.`
                      : 'Campaign Operations — scripted narrative missions with live comms barks and permanent hull unlocks.'}
                  </p>
                </div>
                <ChamferButton variant="telemetry" size="xs" asSpan className="w-full justify-between">
                  <span>Open Campaign</span>
                  <ArrowRight className="size-3.5" />
                </ChamferButton>
              </div>
            </TacticalFrame>

            {/* 4. Map Builder (Universal Map Studio — Blueprints & Composer) */}
            <TacticalFrame
              variant="telemetry"
              chamfer="md"
              accent="cyan"
              interactive
              role="button"
              tabIndex={0}
              onClick={() => handleSelectMapBuilder('composer')}
              onKeyDown={(e) => activateOnKey(e, () => handleSelectMapBuilder('composer'))}
              className="min-h-[218px]"
              contentClassName="relative flex flex-col justify-between"
            >
              <div className="relative h-28 w-full overflow-hidden border-b border-[var(--spa-border-dim)]">
                <PlayTileVignette variant="mapstudio" accent="cyan" />
                <span className="absolute top-2 left-2.5 inline-flex items-center gap-1 h-5 px-2 spa-chamfer-sm bg-[rgba(5,7,13,0.88)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-mono text-[9px] font-bold uppercase tracking-[0.14em]">
                  <Orbit className="size-2.5" />
                  <span>Universal Map Studio</span>
                </span>
              </div>

              <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                <div>
                  <h2 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] group-hover:text-[var(--spa-cyan)] spa-snap">
                    Map Builder
                  </h2>
                  <p className="text-[11px] text-[var(--spa-text-secondary)] leading-snug mt-1">
                    Author celestial blueprints with orbital moons and compose custom battle sectors.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectMapBuilder('blueprints');
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="flex-1 bg-[var(--spa-border-amber)]"
                  >
                    <span className="text-[var(--spa-amber-hot)]">Blueprints</span>
                  </ChamferButton>
                  <ChamferButton
                    type="button"
                    variant="telemetry"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectMapBuilder('composer');
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="flex-1"
                  >
                    <span>Composer</span>
                  </ChamferButton>
                </div>
              </div>
            </TacticalFrame>
          </section>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
