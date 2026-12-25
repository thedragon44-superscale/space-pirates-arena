// src/components/system/MainMenu.tsx
// Inside-the-Cockpit Command Bridge PLAY Hub (Phase 2.2).
// Leaves the upper ~45-50% viewport open to the space windshield & flagship showcase,
// anchoring a 4-card CoD-HQ-style Play Deck cleanly above the cockpit cowling.
// All Admin/Dev authoring studios now live exclusively inside GlobalNavHeader -> Deck Ops.
import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Globe2,
  Orbit,
  Radio,
  Swords,
} from 'lucide-react';
import type { AppView, MapBuilderTab } from '../../App';
import { useServerConfig } from '../../hooks/useServerConfig';
import { fetchCampaignRuntime } from '../../services/campaignService';
import type { PlayerSession } from '../../services/walletService';
import {
  ChamferButton,
  CockpitCanopyOverlay,
  PlayTileVignette,
  SpaTitleLockup,
  TacticalFrame,
  UnitSpriteShowcase,
  type UnitSpriteSpec,
} from '@/components/ui/tactical';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';

export interface MainMenuProps {
  player: PlayerSession;
  onNavigate: (view: AppView) => void;
  onOpenArenaBrowser: () => void;
  onOpenMapBuilder: (tab?: MapBuilderTab) => void;
  onLogout?: () => void;
}

const WINDSHIELD_FORMATION: readonly UnitSpriteSpec[] = [
  {
    unitType: 'flagship',
    facingDeg: -26,
    sizeClassName: 'w-32 sm:w-40 xl:w-44 h-32 sm:h-40 xl:h-44',
    alt: "Space Pirate's Arena Command Flagship",
  },
  {
    unitType: 'viper_interceptor',
    facingDeg: -32,
    sizeClassName: 'w-12 sm:w-14 h-12 sm:h-14',
    positionClassName: 'absolute left-2 sm:left-6 top-2',
  },
  {
    unitType: 'lancer_corvette',
    facingDeg: -20,
    sizeClassName: 'w-12 sm:w-14 h-12 sm:h-14',
    positionClassName: 'absolute right-2 sm:right-6 bottom-2',
  },
];

interface CampaignProgressSummary {
  cleared: number;
  total: number;
  campaignTitle: string | null;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  player,
  onNavigate,
  onOpenArenaBrowser,
  onOpenMapBuilder,
}) => {
  const { apiBaseUrl } = useServerConfig();
  const [campaignProgress, setCampaignProgress] = useState<CampaignProgressSummary | null>(null);

  useEffect(() => {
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
  }, [player.id]);

  const activateOnKey = (e: React.KeyboardEvent, action: () => void) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      action();
    }
  };

  const serverHostLabel = apiBaseUrl.replace(/^https?:\/\//, '');

  return (
    <div className="relative h-full w-full overflow-hidden text-[var(--spa-text-primary)] flex flex-col select-none">
      {/* Layer z-0: Live Space Windshield Backdrop */}
      <MenuSpaceBackdrop accentTint="cyan" />

      {/* Subtle combat-flash vignette & micro scanline texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          backgroundImage: [
            'radial-gradient(circle at 18% 22%, rgba(0, 229, 255, 0.12) 0%, transparent 44%)',
            'radial-gradient(circle at 82% 24%, rgba(255, 42, 133, 0.10) 0%, transparent 44%)',
            'radial-gradient(circle at 50% 85%, rgba(255, 157, 0, 0.08) 0%, transparent 48%)',
            'repeating-linear-gradient(0deg, rgba(255,255,255,0.014) 0px, rgba(255,255,255,0.014) 1px, transparent 1px, transparent 3px)',
          ].join(', '),
        }}
      />

      {/* Layer z-[5]: Hybrid Cockpit Canopy Corner Struts, Etched HUD Rails & Bottom Cowling */}
      <CockpitCanopyOverlay accent="cyan" />

      {/* Layer z-10: Command Bridge Windshield + Bottom Play-Card Deck */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-between max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-5 overflow-y-auto">
        {/* UPPER ~45-50% VIEWPORT: Open Windshield Flagship & Telemetry Showcase */}
        <section
          data-ui-id="menu.windshield_hero"
          className="flex-1 min-h-[200px] flex flex-col items-center justify-center text-center py-3 sm:py-5 gap-3"
        >
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 h-5 px-2.5 spa-chamfer-sm bg-[rgba(4,7,13,0.82)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
              <span className="size-1.5 bg-[var(--spa-cyan)]" />
              <span>Command Bridge // Active</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5 px-2.5 spa-chamfer-sm bg-[rgba(4,7,13,0.82)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
              <Radio className="size-3" />
              <span className="spa-tabular">60Hz FlatBuffers · {serverHostLabel}</span>
            </span>
          </div>

          <div className="flex flex-col md:flex-row items-center justify-center gap-4 md:gap-8">
            <UnitSpriteShowcase
              mode="formation"
              units={WINDSHIELD_FORMATION}
              ringAccent="cyan"
              className="w-52 sm:w-64 h-36 sm:h-44 shrink-0"
            />
            <div className="flex flex-col items-center md:items-start text-center md:text-left max-w-md">
              <SpaTitleLockup mode="hero" />
              <p className="text-xs sm:text-sm text-[var(--spa-text-secondary)] leading-relaxed mt-2.5">
                Deploy custom 40-pilot battalions, hijack cargo lanes, and command flagship
                strikes across live PostgreSQL-authored sectors.
              </p>
            </div>
          </div>
        </section>

        {/* BOTTOM PLAY-CARD DECK: 4 Wide Interactive Tactical Tiles Seated Above Cowling */}
        <section
          aria-label="Play Operations"
          data-ui-id="menu.play_deck"
          data-layout-region="play_hub_cards"
          style={{
            maxWidth: 'var(--spa-layout-play-hub-max-w, 1280px)',
            gap: 'var(--spa-layout-play-hub-gap, 14px)',
            transform:
              'translate(var(--spa-layout-play-hub-ox, 0px), var(--spa-layout-play-hub-oy, 0px)) scale(var(--spa-layout-play-hub-scale, 1))',
          }}
          className="shrink-0 w-full mx-auto grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 pt-2 pb-1"
        >
          {/* 1. Arena Skirmish / Solo */}
          <TacticalFrame
            uiId="menu.tile.skirmish"
            variant="telemetry"
            chamfer="md"
            accent="cyan"
            interactive
            role="button"
            tabIndex={0}
            onClick={() => onNavigate('space-pirates-arena')}
            onKeyDown={(e) => activateOnKey(e, () => onNavigate('space-pirates-arena'))}
            className="min-h-[var(--spa-layout-play-hub-h,218px)]"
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
                  Arena Skirmish
                </h2>
                <p className="text-[11px] text-[var(--spa-text-secondary)] leading-snug mt-1">
                  Quick-launch or resume a private 2–4 seat tactical sector vs Lore AI Naval Commanders.
                </p>
              </div>
              <ChamferButton variant="primary" size="xs" asSpan className="w-full justify-between">
                <span>Enter Skirmish</span>
                <ArrowRight className="size-3.5" />
              </ChamferButton>
            </div>
          </TacticalFrame>

          {/* 2. Public PvP Lobby */}
          <TacticalFrame
            uiId="menu.tile.pvp"
            variant="telemetry"
            chamfer="md"
            accent="amber"
            interactive
            role="button"
            tabIndex={0}
            onClick={onOpenArenaBrowser}
            onKeyDown={(e) => activateOnKey(e, onOpenArenaBrowser)}
            className="min-h-[var(--spa-layout-play-hub-h,218px)]"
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
                  Public PvP Lobby
                </h2>
                <p className="text-[11px] text-[var(--spa-text-secondary)] leading-snug mt-1">
                  Browse open commander rooms, take a live fireteam seat, or host a public PvP match.
                </p>
              </div>
              <ChamferButton variant="telemetry" size="xs" asSpan className="w-full justify-between">
                <span>Room Browser</span>
                <ArrowRight className="size-3.5" />
              </ChamferButton>
            </div>
          </TacticalFrame>

          {/* 3. Campaign Operations */}
          <TacticalFrame
            uiId="menu.tile.campaign"
            variant="telemetry"
            chamfer="md"
            accent="amber"
            interactive
            role="button"
            tabIndex={0}
            onClick={() => onNavigate('campaign-mode')}
            onKeyDown={(e) => activateOnKey(e, () => onNavigate('campaign-mode'))}
            className="min-h-[var(--spa-layout-play-hub-h,218px)]"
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
                  Campaign Operations
                </h2>
                <p className="text-[11px] text-[var(--spa-text-secondary)] leading-snug mt-1">
                  {campaignProgress?.campaignTitle
                    ? `${campaignProgress.campaignTitle} — scripted briefings, hull unlocks & requisition drops.`
                    : 'Play scripted narrative operations with live comms barks and permanent hull unlocks.'}
                </p>
              </div>
              <ChamferButton variant="telemetry" size="xs" asSpan className="w-full justify-between">
                <span>Open Campaign</span>
                <ArrowRight className="size-3.5" />
              </ChamferButton>
            </div>
          </TacticalFrame>

          {/* 4. Universal Map Studio */}
          <TacticalFrame
            uiId="menu.tile.map_studio"
            variant="telemetry"
            chamfer="md"
            accent="cyan"
            interactive
            role="button"
            tabIndex={0}
            onClick={() => onOpenMapBuilder('composer')}
            onKeyDown={(e) => activateOnKey(e, () => onOpenMapBuilder('composer'))}
            className="min-h-[var(--spa-layout-play-hub-h,218px)]"
            contentClassName="relative flex flex-col justify-between"
          >
            <div className="relative h-28 w-full overflow-hidden border-b border-[var(--spa-border-dim)]">
              <PlayTileVignette variant="mapstudio" accent="cyan" />
              <span className="absolute top-2 left-2.5 inline-flex items-center gap-1 h-5 px-2 spa-chamfer-sm bg-[rgba(5,7,13,0.88)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-mono text-[9px] font-bold uppercase tracking-[0.14em]">
                <Orbit className="size-2.5" />
                <span>2-Tab Studio</span>
              </span>
            </div>

            <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
              <div>
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] group-hover:text-[var(--spa-cyan)] spa-snap">
                  Universal Map Studio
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
                    onOpenMapBuilder('blueprints');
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
                    onOpenMapBuilder('composer');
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
      </div>
    </div>
  );
};
