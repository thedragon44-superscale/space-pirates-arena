// src/components/system/MainMenu.tsx
// Standalone Space Pirate's Arena Command Bridge hub.
import React from 'react';
import {
  ArrowRight,
  BookOpen,
  Crown,
  Orbit,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { AppView, MapBuilderTab } from '../../App';
import { useSettingsStore } from '../../config/settingsStore';
import { useServerConfig } from '../../hooks/useServerConfig';
import {
  PlayerSession,
  isDevTesterOrAdminRole,
  isHouseAdminRole,
  isSuperAdminRole,
} from '../../services/walletService';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  SpaTitleLockup,
  TacticalFrame,
  TelemetryWell,
  UnitSpriteShowcase,
  type UnitSpriteSpec,
} from '@/components/ui/tactical';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';

export interface MainMenuProps {
  player: PlayerSession;
  onNavigate: (view: AppView) => void;
  onOpenMapBuilder: (tab?: MapBuilderTab) => void;
  onLogout?: () => void;
}

const HERO_FORMATION: readonly UnitSpriteSpec[] = [
  {
    unitType: 'flagship',
    facingDeg: -28,
    sizeClassName: 'w-36 sm:w-44 h-36 sm:h-44',
    alt: "Space Pirate's Arena Command Ship",
  },
  {
    unitType: 'viper_interceptor',
    facingDeg: -35,
    sizeClassName: 'w-14 h-14',
    positionClassName: 'absolute left-5 sm:left-9 top-4',
  },
  {
    unitType: 'lancer_corvette',
    facingDeg: -22,
    sizeClassName: 'w-14 h-14',
    positionClassName: 'absolute right-5 sm:right-9 bottom-3',
  },
];

const CAMPAIGN_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'torpedo_bomber', facingDeg: -28, sizeClassName: 'w-12 h-12' },
  {
    unitType: 'assault_gunship',
    facingDeg: -32,
    sizeClassName: 'w-8 h-8',
    positionClassName: 'absolute -left-4 -bottom-1',
  },
];

const BARRACKS_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'battalion_command_ship', facingDeg: -28, sizeClassName: 'w-12 h-12' },
  {
    unitType: 'command_escort',
    facingDeg: -34,
    sizeClassName: 'w-8 h-8',
    positionClassName: 'absolute -left-4 -bottom-1',
  },
];

const MAP_BUILDER_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'mining_barge', facingDeg: -24, sizeClassName: 'w-11 h-11' },
  {
    unitType: 'grav_extractor',
    facingDeg: -34,
    sizeClassName: 'w-8 h-8',
    positionClassName: 'absolute -left-4 -bottom-1',
  },
];

const CAMPAIGN_BUILDER_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'warp_frigate', facingDeg: -28, sizeClassName: 'w-12 h-12' },
];

const ARENA_ADMIN_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'aegis_wall', facingDeg: -26, sizeClassName: 'w-11 h-11' },
  {
    unitType: 'gun_emplacement',
    facingDeg: -32,
    sizeClassName: 'w-8 h-8',
    positionClassName: 'absolute -left-4 -bottom-1',
  },
];

const ACCOUNTS_ADMIN_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'specter_jammer', facingDeg: -28, sizeClassName: 'w-11 h-11' },
  {
    unitType: 'recon_probe',
    facingDeg: -34,
    sizeClassName: 'w-7 h-7',
    positionClassName: 'absolute -left-3.5 -bottom-1',
  },
];

const DEV_TUNING_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'ion_interceptor', facingDeg: -28, sizeClassName: 'w-11 h-11' },
  {
    unitType: 'plasma_skimmer',
    facingDeg: -34,
    sizeClassName: 'w-8 h-8',
    positionClassName: 'absolute -left-4 -bottom-1',
  },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  player,
  onNavigate,
  onOpenMapBuilder,
}) => {
  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const { apiBaseUrl, isLocked } = useServerConfig();
  const isAdmin = isHouseAdminRole(player.role);
  const isSuperAdmin = isSuperAdminRole(player.role);
  const canAccessDev = isDevTesterOrAdminRole(player.role);
  const showStudioTools = __ENABLE_ADMIN_TOOLS__ && isAdmin;
  const showAccountsAdmin = __ENABLE_ADMIN_TOOLS__ && isSuperAdmin;

  const activateOnKey = (e: React.KeyboardEvent, action: () => void) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      action();
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden text-[var(--spa-text-primary)] flex flex-col select-none">
      <MenuSpaceBackdrop accentTint="cyan" />

      {/* Translucent Combat Flash plasma flares & scanline texture over the starfield */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          backgroundImage: [
            'radial-gradient(circle at 14% 18%, rgba(0, 229, 255, 0.14) 0%, transparent 42%)',
            'radial-gradient(circle at 86% 22%, rgba(255, 42, 133, 0.13) 0%, transparent 45%)',
            'radial-gradient(circle at 72% 82%, rgba(255, 145, 0, 0.10) 0%, transparent 40%)',
            'repeating-linear-gradient(0deg, rgba(255,255,255,0.016) 0px, rgba(255,255,255,0.016) 1px, transparent 1px, transparent 3px)',
          ].join(', '),
        }}
      />

      {/* Main Command Bridge Content */}
      <ScrollArea className="relative z-10 flex-1 min-h-0">
        <main className="min-h-full">
          <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col justify-center gap-5">
            {/* HERO FEATURE CARD: SPACE PIRATE'S ARENA */}
            <TacticalFrame
              variant="telemetry"
              chamfer="lg"
              accent="cyan"
              microgrid
              interactive
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('space-pirates-arena')}
              onKeyDown={(e) => activateOnKey(e, () => onNavigate('space-pirates-arena'))}
              headerLeft={
                <>
                  <span className="size-1.5 bg-[var(--spa-cyan)] shrink-0" />
                  <span>Command Bridge // Sector Operations</span>
                </>
              }
              headerRight={<span>60Hz Authoritative FlatBuffers</span>}
              contentClassName="relative p-6 sm:p-8"
            >
              {/* Static localized nebula wash inside hero */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundImage:
                    'radial-gradient(ellipse 58% 85% at 84% 50%, rgba(0,229,255,0.12), transparent 65%), radial-gradient(ellipse 46% 65% at 14% 18%, rgba(255,157,0,0.09), transparent 60%)',
                }}
              />

              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                {/* Left: Metallic Title Lockup, Copy & Molten Primary CTA */}
                <div className="lg:col-span-7 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 h-5 px-2.5 spa-chamfer-sm bg-[rgba(16,232,152,0.14)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
                      <Crown className="size-3" />
                      <span>PvE / PvP · 2–4 Seats</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 h-5 px-2.5 spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                      <span className="size-1.5 bg-[var(--spa-cyan)]" />
                      <span>60Hz FlatBuffers</span>
                    </span>
                  </div>

                  <div>
                    <SpaTitleLockup mode="hero" />
                    <p className="text-sm text-[var(--spa-text-secondary)] leading-relaxed mt-3 max-w-xl">
                      Command autonomous harvest convoys, custom formation squads, and capital
                      strike fleets across custom sectors. Steal dropped cargo pods, defend your
                      command base, and race to the capital goal.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <ChamferButton variant="primary" size="md" asSpan>
                      <span>Enter Arena Lobby</span>
                      <ArrowRight className="size-4" />
                    </ChamferButton>

                    <TelemetryWell
                      tone="cyan"
                      compact
                      contentClassName="flex items-center gap-2.5 px-3 py-1.5"
                    >
                      <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
                        Backend Uplink
                      </span>
                      <span className="font-mono text-xs font-bold text-[var(--spa-cyan)]">
                        {apiBaseUrl.replace(/^https?:\/\//, '')}
                      </span>
                    </TelemetryWell>
                  </div>
                </div>

                {/* Right: High-Res Registry-Backed Ship Formation Showcase */}
                <UnitSpriteShowcase
                  mode="formation"
                  units={HERO_FORMATION}
                  ringAccent="cyan"
                  className="lg:col-span-5 h-44 sm:h-52"
                />
              </div>
            </TacticalFrame>

            {/* PRIMARY PLAYABLE MODES & STUDIO TOOLS DOCK */}
            <section
              className={`grid grid-cols-1 gap-4 ${
                showStudioTools ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'
              }`}
            >
              {/* 5-Mission Open Beta Campaign */}
              <TacticalFrame
                variant="telemetry"
                chamfer="md"
                accent="emerald"
                interactive
                role="button"
                tabIndex={0}
                onClick={() => onNavigate('campaign-mode')}
                onKeyDown={(e) => activateOnKey(e, () => onNavigate('campaign-mode'))}
                contentClassName="p-5 justify-between gap-4 text-left"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="size-10 spa-surface-well spa-chamfer-sm text-[var(--spa-emerald)] flex items-center justify-center shrink-0">
                      <BookOpen className="size-5" />
                    </div>
                    <span className="inline-flex items-center h-5 px-2 spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                      5-Mission Beta
                    </span>
                  </div>
                  <UnitSpriteShowcase
                    mode="card"
                    units={CAMPAIGN_UNITS}
                    showRings
                    ringAccent="emerald"
                    className="w-14 h-12 shrink-0"
                  />
                </div>

                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-emerald)] mb-1">
                    Story &amp; Fleet Unlocks
                  </div>
                  <h3 className="font-display text-lg font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)]">
                    Campaign Mode
                  </h3>
                  <p className="text-xs text-[var(--spa-text-secondary)] leading-relaxed mt-1.5">
                    Battle through 5 curated Open Beta sectors with full-stage briefings, live
                    battle comms, and persistent ship class unlocks.
                  </p>
                </div>

                <div className="pt-3 border-t border-[var(--spa-border-dim)] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
                  <span>Launch Campaign</span>
                  <ArrowRight className="size-4" />
                </div>
              </TacticalFrame>

              {/* Fleet Barracks — Squads, 40-Pilot Roster, CCG Library & Evolution */}
              <TacticalFrame
                variant="telemetry"
                chamfer="md"
                accent="amber"
                interactive
                role="button"
                tabIndex={0}
                onClick={() => onNavigate('barracks')}
                onKeyDown={(e) => activateOnKey(e, () => onNavigate('barracks'))}
                contentClassName="p-5 justify-between gap-4 text-left"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="size-10 spa-surface-well spa-chamfer-sm text-[var(--spa-amber-hot)] flex items-center justify-center shrink-0">
                      <Users className="size-5" />
                    </div>
                    <span className="inline-flex items-center h-5 px-2 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                      40-Pilot Command
                    </span>
                  </div>
                  <UnitSpriteShowcase
                    mode="card"
                    units={BARRACKS_UNITS}
                    showRings
                    ringAccent="amber"
                    className="w-14 h-12 shrink-0"
                  />
                </div>

                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber-hot)] mb-1">
                    Squads · Pilots · Evolution
                  </div>
                  <h3 className="font-display text-lg font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)]">
                    Fleet Barracks
                  </h3>
                  <p className="text-xs text-[var(--spa-text-secondary)] leading-relaxed mt-1.5">
                    Build your 5 saved fleet loadouts, assign unique officers across Battalions I &amp; II,
                    open campaign packs, and evolve pilots along linear promotion trees.
                  </p>
                </div>

                <div className="pt-3 border-t border-[var(--spa-border-dim)] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                  <span>Open Barracks</span>
                  <ArrowRight className="size-4" />
                </div>
              </TacticalFrame>

              {/* Universal Map Builder (Available in Player & Admin Builds) */}
              <TacticalFrame
                variant="telemetry"
                chamfer="md"
                accent="cyan"
                interactive
                role="button"
                tabIndex={0}
                onClick={() => onOpenMapBuilder('composer')}
                onKeyDown={(e) => activateOnKey(e, () => onOpenMapBuilder('composer'))}
                contentClassName="p-5 justify-between gap-4 text-left"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="size-10 spa-surface-well spa-chamfer-sm text-[var(--spa-cyan)] flex items-center justify-center shrink-0">
                    <Orbit className="size-5" />
                  </div>
                  <UnitSpriteShowcase
                    mode="card"
                    units={MAP_BUILDER_UNITS}
                    showRings
                    ringAccent="cyan"
                    className="w-14 h-12 shrink-0"
                  />
                </div>

                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)] mb-1">
                    2-Tab Authoring Studio
                  </div>
                  <h3 className="font-display text-lg font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)]">
                    Universal Map Builder
                  </h3>
                  <p className="text-xs text-[var(--spa-text-secondary)] leading-relaxed mt-1.5">
                    Design multi-part celestial object blueprints with orbital moons and compose
                    PostgreSQL-backed Arena battle sectors.
                  </p>
                </div>

                <div className="pt-3 border-t border-[var(--spa-border-dim)] flex items-center justify-between gap-2 text-xs font-display font-bold uppercase tracking-[0.1em]">
                  <div className="flex items-center gap-1.5">
                    <ChamferButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenMapBuilder('blueprints');
                      }}
                      className="bg-[var(--spa-border-amber)]"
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
                    >
                      Composer
                    </ChamferButton>
                  </div>
                  <ArrowRight className="size-4 text-[var(--spa-cyan)] shrink-0" />
                </div>
              </TacticalFrame>

              {/* Campaign & Narrative Builder (Admin Compile Only) */}
              {showStudioTools && (
                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="magenta"
                  interactive
                  role="button"
                  tabIndex={0}
                  onClick={() => onNavigate('campaign-builder')}
                  onKeyDown={(e) => activateOnKey(e, () => onNavigate('campaign-builder'))}
                  contentClassName="p-5 justify-between gap-4 text-left"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="size-10 spa-surface-well spa-chamfer-sm text-[#ff7bb6] flex items-center justify-center shrink-0">
                        <BookOpen className="size-5" />
                      </div>
                      <span className="inline-flex items-center h-5 px-2 spa-chamfer-sm bg-[var(--spa-magenta-dim)] border border-[var(--spa-border-magenta)] text-[#ff8ac0] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                        Studio Admin
                      </span>
                    </div>
                    <UnitSpriteShowcase
                      mode="card"
                      units={CAMPAIGN_BUILDER_UNITS}
                      showRings
                      ringAccent="magenta"
                      className="w-14 h-12 shrink-0"
                    />
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#ff8ac0] mb-1">
                      4-Panel Narrative Studio
                    </div>
                    <h3 className="font-display text-lg font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)]">
                      Campaign Builder
                    </h3>
                    <p className="text-xs text-[var(--spa-text-secondary)] leading-relaxed mt-1.5">
                      Author cast portraits, sequence live-preview cutscenes, tune semantic bark
                      matrices, and assemble Open Beta missions.
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--spa-border-dim)] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-[#ff8ac0]">
                    <span>Open Studio</span>
                    <ArrowRight className="size-4" />
                  </div>
                </TacticalFrame>
              )}

              {/* SPA Admin Config (Admin Compile + house_admin only) */}
              {showStudioTools && (
                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="amber"
                  interactive
                  role="button"
                  tabIndex={0}
                  onClick={() => onNavigate('spa-admin')}
                  onKeyDown={(e) => activateOnKey(e, () => onNavigate('spa-admin'))}
                  contentClassName="p-5 justify-between gap-4 text-left"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="size-10 spa-surface-well spa-chamfer-sm text-[var(--spa-amber-hot)] flex items-center justify-center shrink-0">
                        <Crown className="size-5" />
                      </div>
                      <span className="inline-flex items-center h-5 px-2 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                        Admin
                      </span>
                    </div>
                    <UnitSpriteShowcase
                      mode="card"
                      units={ARENA_ADMIN_UNITS}
                      showRings
                      ringAccent="amber"
                      className="w-14 h-12 shrink-0"
                    />
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber-hot)] mb-1">
                      PostgreSQL Live Balance
                    </div>
                    <h3 className="font-display text-lg font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)]">
                      Arena Admin Config
                    </h3>
                    <p className="text-xs text-[var(--spa-text-secondary)] leading-relaxed mt-1.5">
                      Tune Arena rulesets, dollar resource tiers, per-map floating spawn pools,
                      unit roster stats, and Lore AI Naval Commanders.
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--spa-border-dim)] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                    <span>Open Admin Panel</span>
                    <ArrowRight className="size-4" />
                  </div>
                </TacticalFrame>
              )}

              {/* Accounts & Authorization Admin (Admin Release + super_admin ONLY) */}
              {showAccountsAdmin && (
                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="magenta"
                  interactive
                  role="button"
                  tabIndex={0}
                  onClick={() => onNavigate('accounts-admin')}
                  onKeyDown={(e) => activateOnKey(e, () => onNavigate('accounts-admin'))}
                  contentClassName="p-5 justify-between gap-4 text-left"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="size-10 spa-surface-well spa-chamfer-sm text-[var(--spa-danger)] flex items-center justify-center shrink-0">
                        <ShieldCheck className="size-5" />
                      </div>
                      <span className="inline-flex items-center h-5 px-2 spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[#ff8aa0] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                        Super Admin
                      </span>
                    </div>
                    <UnitSpriteShowcase
                      mode="card"
                      units={ACCOUNTS_ADMIN_UNITS}
                      showRings
                      ringAccent="magenta"
                      className="w-14 h-12 shrink-0"
                    />
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#ff8aa0] mb-1">
                      Owner RBAC &amp; Live Presence
                    </div>
                    <h3 className="font-display text-lg font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)]">
                      Accounts Admin
                    </h3>
                    <p className="text-xs text-[var(--spa-text-secondary)] leading-relaxed mt-1.5">
                      Monitor active &amp; online accounts in real time, promote dev testers or
                      admins, and suspend or restore PostgreSQL credentials.
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--spa-border-dim)] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-[#ff8aa0]">
                    <span>Manage Accounts</span>
                    <ArrowRight className="size-4" />
                  </div>
                </TacticalFrame>
              )}

              {/* Developer Settings & Server Uplink (dev_tester / admin only) */}
              {canAccessDev && (
                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="cyan"
                  interactive
                  role="button"
                  tabIndex={0}
                  onClick={() => onNavigate('developer-settings')}
                  onKeyDown={(e) => activateOnKey(e, () => onNavigate('developer-settings'))}
                  contentClassName="p-5 justify-between gap-4 text-left"
                >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="size-10 spa-surface-well spa-chamfer-sm text-[var(--spa-cyan)] flex items-center justify-center shrink-0">
                      <SlidersHorizontal className="size-5" />
                    </div>
                    <span className="inline-flex items-center h-5 px-2 spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                      {rendererMode}
                    </span>
                  </div>
                  <UnitSpriteShowcase
                    mode="card"
                    units={DEV_TUNING_UNITS}
                    showRings
                    ringAccent="cyan"
                    className="w-14 h-12 shrink-0"
                  />
                </div>

                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)] mb-1">
                    Engine &amp; Network
                  </div>
                  <h3 className="font-display text-lg font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)]">
                    Developer Tuning
                  </h3>
                  <p className="text-xs text-[var(--spa-text-secondary)] leading-relaxed mt-1.5">
                    {__ENABLE_ADMIN_TOOLS__ && !isLocked
                      ? 'Configure runtime live / Raspberry Pi / local server endpoint, WebGL2 shaders, HDR bloom, DPR scaling, interpolation delay, and debug overlays.'
                      : 'Configure WebGL2 shaders, HDR bloom, DPR scaling, interpolation delay, and debug overlays.'}
                  </p>
                </div>

                <div className="pt-3 border-t border-[var(--spa-border-dim)] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                  <span>Open Settings</span>
                  <ArrowRight className="size-4" />
                </div>
                </TacticalFrame>
              )}
            </section>
          </div>
        </main>
      </ScrollArea>
    </div>
  );
};
