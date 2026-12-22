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

const MAP_BUILDER_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'mining_barge', facingDeg: -24, sizeClassName: 'w-9 h-9' },
  {
    unitType: 'grav_extractor',
    facingDeg: -34,
    sizeClassName: 'w-6 h-6',
    positionClassName: 'absolute -left-3 -bottom-1',
  },
];

const CAMPAIGN_BUILDER_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'warp_frigate', facingDeg: -28, sizeClassName: 'w-10 h-10' },
];

const ARENA_ADMIN_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'aegis_wall', facingDeg: -26, sizeClassName: 'w-9 h-9' },
  {
    unitType: 'gun_emplacement',
    facingDeg: -32,
    sizeClassName: 'w-6 h-6',
    positionClassName: 'absolute -left-3 -bottom-1',
  },
];

const ACCOUNTS_ADMIN_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'specter_jammer', facingDeg: -28, sizeClassName: 'w-9 h-9' },
  {
    unitType: 'recon_probe',
    facingDeg: -34,
    sizeClassName: 'w-6 h-6',
    positionClassName: 'absolute -left-3 -bottom-1',
  },
];

const DEV_TUNING_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'ion_interceptor', facingDeg: -28, sizeClassName: 'w-9 h-9' },
  {
    unitType: 'plasma_skimmer',
    facingDeg: -34,
    sizeClassName: 'w-6 h-6',
    positionClassName: 'absolute -left-3 -bottom-1',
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
    if (e.target !== e.currentTarget) return;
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
        <main className="min-h-full flex flex-col justify-center">
          <div className="max-w-7xl w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* LEFT COLUMN: SPACE PIRATE'S ARENA HERO CARD */}
            <div className="lg:col-span-5 flex">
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
                headerRight={<span>60Hz FlatBuffers</span>}
                className="w-full"
                contentClassName="relative p-6 flex-1 justify-between gap-5"
              >
                {/* Static localized nebula wash inside hero */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage:
                      'radial-gradient(ellipse 75% 60% at 50% 56%, rgba(0,229,255,0.12), transparent 68%), radial-gradient(ellipse 55% 45% at 18% 16%, rgba(255,157,0,0.09), transparent 60%)',
                  }}
                />

                <div className="relative z-10 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 h-5 px-2.5 spa-chamfer-sm bg-[rgba(16,232,152,0.14)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
                      <Crown className="size-3" />
                      <span>PvE / PvP · 2–4 Seats</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 h-5 px-2.5 spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                      <span className="size-1.5 bg-[var(--spa-cyan)]" />
                      <span>60Hz Authoritative</span>
                    </span>
                  </div>

                  <div>
                    <SpaTitleLockup mode="hero" />
                    <p className="text-xs sm:text-sm text-[var(--spa-text-secondary)] leading-relaxed mt-3">
                      Command autonomous harvest convoys, custom formation squads, and capital
                      strike fleets across custom sectors. Steal dropped cargo pods, defend your
                      command base, and race to the capital goal.
                    </p>
                  </div>
                </div>

                {/* Center: High-Res Registry-Backed Ship Formation Showcase */}
                <UnitSpriteShowcase
                  mode="formation"
                  units={HERO_FORMATION}
                  ringAccent="cyan"
                  className="relative z-10 h-44 sm:h-48 w-full"
                />

                {/* Bottom: Primary CTA & Backend Uplink */}
                <div className="relative z-10 flex flex-col gap-3 pt-1">
                  <ChamferButton
                    variant="primary"
                    size="md"
                    asSpan
                    className="w-full justify-between"
                  >
                    <span>Enter Arena Lobby</span>
                    <ArrowRight className="size-4" />
                  </ChamferButton>

                  <TelemetryWell
                    tone="cyan"
                    compact
                    contentClassName="flex items-center justify-between gap-2.5 px-3 py-1.5"
                  >
                    <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
                      Backend Uplink
                    </span>
                    <span className="font-mono text-xs font-bold text-[var(--spa-cyan)] truncate">
                      {apiBaseUrl.replace(/^https?:\/\//, '')}
                    </span>
                  </TelemetryWell>
                </div>
              </TacticalFrame>
            </div>

            {/* RIGHT COLUMN: VERTICAL STACK OF WIDE, SLIM STUDIO & TOOLS STRIPS */}
            <section className="lg:col-span-7 flex flex-col justify-center gap-3">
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
                contentClassName="px-4 py-3 text-left"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="size-9 spa-surface-well spa-chamfer-sm text-[var(--spa-cyan)] flex items-center justify-center shrink-0">
                      <Orbit className="size-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)] truncate">
                          Universal Map Builder
                        </h3>
                        <span className="inline-flex items-center h-4 px-1.5 spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                          2-Tab Studio
                        </span>
                      </div>
                      <p className="text-xs text-[var(--spa-text-secondary)] leading-snug line-clamp-1 sm:line-clamp-2 mt-0.5">
                        Design multi-part celestial object blueprints with orbital moons and compose
                        PostgreSQL-backed Arena battle sectors.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="hidden sm:flex items-center gap-1.5">
                      <ChamferButton
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenMapBuilder('blueprints');
                        }}
                        onKeyDown={(e) => e.stopPropagation()}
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
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        Composer
                      </ChamferButton>
                    </div>
                    <UnitSpriteShowcase
                      mode="card"
                      units={MAP_BUILDER_UNITS}
                      showRings
                      ringAccent="cyan"
                      className="w-11 h-10 shrink-0 hidden md:flex"
                    />
                    <ArrowRight className="size-4 text-[var(--spa-cyan)] shrink-0" />
                  </div>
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
                  contentClassName="px-4 py-3 text-left"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <div className="size-9 spa-surface-well spa-chamfer-sm text-[#ff7bb6] flex items-center justify-center shrink-0">
                        <BookOpen className="size-4.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)] truncate">
                            Campaign Builder
                          </h3>
                          <span className="inline-flex items-center h-4 px-1.5 spa-chamfer-sm bg-[var(--spa-magenta-dim)] border border-[var(--spa-border-magenta)] text-[#ff8ac0] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                            Studio Admin
                          </span>
                        </div>
                        <p className="text-xs text-[var(--spa-text-secondary)] leading-snug line-clamp-1 sm:line-clamp-2 mt-0.5">
                          Author cast portraits, sequence live-preview cutscenes, tune semantic bark
                          matrices, and assemble Open Beta missions.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <UnitSpriteShowcase
                        mode="card"
                        units={CAMPAIGN_BUILDER_UNITS}
                        showRings
                        ringAccent="magenta"
                        className="w-11 h-10 shrink-0 hidden sm:flex"
                      />
                      <ArrowRight className="size-4 text-[#ff8ac0] shrink-0" />
                    </div>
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
                  contentClassName="px-4 py-3 text-left"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <div className="size-9 spa-surface-well spa-chamfer-sm text-[var(--spa-amber-hot)] flex items-center justify-center shrink-0">
                        <Crown className="size-4.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)] truncate">
                            Arena Admin Config
                          </h3>
                          <span className="inline-flex items-center h-4 px-1.5 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                            Admin
                          </span>
                        </div>
                        <p className="text-xs text-[var(--spa-text-secondary)] leading-snug line-clamp-1 sm:line-clamp-2 mt-0.5">
                          Tune Arena rulesets, resource tiers, per-map floating spawn pools, unit
                          roster stats, pilots, and Lore AI Naval Commanders.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <UnitSpriteShowcase
                        mode="card"
                        units={ARENA_ADMIN_UNITS}
                        showRings
                        ringAccent="amber"
                        className="w-11 h-10 shrink-0 hidden sm:flex"
                      />
                      <ArrowRight className="size-4 text-[var(--spa-amber-hot)] shrink-0" />
                    </div>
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
                  contentClassName="px-4 py-3 text-left"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <div className="size-9 spa-surface-well spa-chamfer-sm text-[var(--spa-danger)] flex items-center justify-center shrink-0">
                        <ShieldCheck className="size-4.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)] truncate">
                            Accounts Admin
                          </h3>
                          <span className="inline-flex items-center h-4 px-1.5 spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[#ff8aa0] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                            Super Admin
                          </span>
                        </div>
                        <p className="text-xs text-[var(--spa-text-secondary)] leading-snug line-clamp-1 sm:line-clamp-2 mt-0.5">
                          Monitor active &amp; online accounts in real time, promote dev testers or
                          admins, and suspend or restore PostgreSQL credentials.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <UnitSpriteShowcase
                        mode="card"
                        units={ACCOUNTS_ADMIN_UNITS}
                        showRings
                        ringAccent="magenta"
                        className="w-11 h-10 shrink-0 hidden sm:flex"
                      />
                      <ArrowRight className="size-4 text-[#ff8aa0] shrink-0" />
                    </div>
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
                  contentClassName="px-4 py-3 text-left"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <div className="size-9 spa-surface-well spa-chamfer-sm text-[var(--spa-cyan)] flex items-center justify-center shrink-0">
                        <SlidersHorizontal className="size-4.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)] truncate">
                            Developer Tuning
                          </h3>
                          <span className="inline-flex items-center h-4 px-1.5 spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                            {rendererMode}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--spa-text-secondary)] leading-snug line-clamp-1 sm:line-clamp-2 mt-0.5">
                          {__ENABLE_ADMIN_TOOLS__ && !isLocked
                            ? 'Configure runtime live / Raspberry Pi / local server endpoint, WebGL2 shaders, HDR bloom, DPR scaling, and debug overlays.'
                            : 'Configure WebGL2 shaders, HDR bloom, DPR scaling, interpolation delay, and debug overlays.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <UnitSpriteShowcase
                        mode="card"
                        units={DEV_TUNING_UNITS}
                        showRings
                        ringAccent="cyan"
                        className="w-11 h-10 shrink-0 hidden sm:flex"
                      />
                      <ArrowRight className="size-4 text-[var(--spa-cyan)] shrink-0" />
                    </div>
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
