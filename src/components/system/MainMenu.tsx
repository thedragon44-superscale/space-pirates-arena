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
  isHouseAdminRole,
  isSuperAdminRole,
} from '../../services/walletService';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import flagshipImg from '../../assets/flagship.png';
import viperImg from '../../assets/viper.png';
import lancerImg from '../../assets/lancer.png';

export interface MainMenuProps {
  player: PlayerSession;
  onNavigate: (view: AppView) => void;
  onOpenMapBuilder: (tab?: MapBuilderTab) => void;
  onLogout?: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  player,
  onNavigate,
  onOpenMapBuilder,
}) => {
  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const { apiBaseUrl, isLocked } = useServerConfig();
  const isAdmin = isHouseAdminRole(player.role);
  const isSuperAdmin = isSuperAdminRole(player.role);
  const showStudioTools = __ENABLE_ADMIN_TOOLS__ && isAdmin;
  const showAccountsAdmin = __ENABLE_ADMIN_TOOLS__ && isSuperAdmin;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#050811] text-slate-100 flex flex-col select-none">
      <MenuSpaceBackdrop accentTint="cyan" />

      {/* Main Command Bridge Content */}
        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="min-h-full">
            <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col justify-center gap-5 animate-menu-in">
              {/* HERO FEATURE CARD: SPACE PIRATE'S ARENA */}
              <section
                onClick={() => onNavigate('space-pirates-arena')}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onNavigate('space-pirates-arena');
                  }
                }}
                className="group relative overflow-hidden bg-[#070c18] border border-white/15 rounded-none p-6 sm:p-8 cursor-pointer transition-colors duration-200 hover:border-emerald-400/60 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-emerald-400/50"
              >
                {/* Atmospheric Hero Glow */}
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_65%_85%_at_85%_50%,rgba(52,211,153,0.14),transparent_65%),radial-gradient(ellipse_50%_70%_at_15%_15%,rgba(34,211,238,0.1),transparent_60%)] transition-opacity duration-300 group-hover:opacity-100 opacity-85" />
                <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-emerald-400/75 via-cyan-300/35 to-transparent" />

                <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  {/* Left: Copy & Primary CTA */}
                  <div className="lg:col-span-7 flex flex-col gap-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className="h-5 px-2.5 bg-emerald-500/15 border-emerald-400/40 text-emerald-300 text-[10px] font-bold tracking-[0.14em]"
                      >
                        <Crown className="size-3" />
                        <span>PvE / PvP · 2–4 Seats</span>
                      </Badge>
                      <Badge
                        variant="outline"
                        className="h-5 px-2.5 bg-cyan-500/12 border-cyan-400/35 text-cyan-300 text-[10px] font-bold tracking-[0.12em]"
                      >
                        <span className="size-1.5 rounded-none bg-cyan-400" />
                        <span>60Hz Authoritative FlatBuffers</span>
                      </Badge>
                    </div>

                    <div>
                      <h2 className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-[0.08em] text-white leading-tight group-hover:text-emerald-100 transition-colors">
                        Space Pirate&apos;s Arena
                      </h2>
                      <p className="text-sm text-slate-300/90 leading-relaxed mt-1.5 max-w-xl">
                        Command autonomous harvest convoys, custom formation squads, and capital
                        strike fleets across custom sectors. Steal dropped cargo pods, defend your
                        command base, and race to the capital goal.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-none bg-gradient-to-r from-emerald-400 to-cyan-400 group-hover:brightness-110 text-slate-950 font-display text-sm font-bold uppercase tracking-[0.14em] shadow-sm transition-transform group-hover:translate-x-0.5">
                        <span>Enter Arena Lobby</span>
                        <ArrowRight className="size-4" />
                      </span>

                      <div className="px-3.5 py-2 rounded-none bg-[#040814]/90 border border-white/[0.1] flex items-center gap-2.5">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                          Backend Uplink
                        </span>
                        <span className="font-mono text-xs font-bold text-cyan-300">
                          {apiBaseUrl.replace(/^https?:\/\//, '')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: High-Res Ship Formation Showcase */}
                  <div className="lg:col-span-5 relative h-40 sm:h-48 flex items-center justify-center">
                    <div className="pointer-events-none absolute w-44 h-44 rounded-full border border-emerald-400/15" />
                    <div className="pointer-events-none absolute w-60 h-60 rounded-full border border-dashed border-cyan-400/12" />

                    <img
                      src={viperImg}
                      alt=""
                      aria-hidden="true"
                      className="absolute left-6 sm:left-10 top-5 w-14 h-14 object-contain rotate-[-35deg] opacity-85 transition-transform duration-300 group-hover:-translate-x-1.5 group-hover:-translate-y-1"
                    />
                    <img
                      src={flagshipImg}
                      alt="Space Pirate's Arena Command Ship"
                      className="relative z-10 w-36 sm:w-44 h-36 sm:h-44 object-contain rotate-[62deg] transition-transform duration-300 group-hover:scale-105"
                    />
                    <img
                      src={lancerImg}
                      alt=""
                      aria-hidden="true"
                      className="absolute right-6 sm:right-10 bottom-4 w-13 h-13 object-contain rotate-[-22deg] opacity-80 transition-transform duration-300 group-hover:translate-x-1.5 group-hover:translate-y-1"
                    />
                  </div>
                </div>
              </section>

              {/* PRIMARY PLAYABLE MODES & STUDIO TOOLS DOCK */}
              <section
                className={`grid grid-cols-1 gap-4 ${
                  showStudioTools ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'
                }`}
              >
                {/* 5-Mission Open Beta Campaign */}
                <button
                  type="button"
                  onClick={() => onNavigate('campaign-mode')}
                  className="group relative overflow-hidden text-left bg-[#070c18] border border-emerald-400/35 rounded-none p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors duration-200 hover:-translate-y-0.5 hover:border-emerald-400/70 hover:bg-[#0b1a1c] hover:shadow-md"
                >
                  <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-emerald-400/70 via-cyan-400/30 to-transparent opacity-80 group-hover:opacity-100 transition-opacity" />

                  <div className="flex items-start justify-between gap-3">
                    <div className="size-10 rounded-none bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                      <BookOpen className="size-5" />
                    </div>
                    <Badge
                      variant="outline"
                      className="bg-emerald-500/15 border-emerald-400/40 text-emerald-300 text-[9px] font-bold"
                    >
                      5-Mission Beta
                    </Badge>
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-emerald-300/85 mb-1">
                      Story &amp; Fleet Unlocks
                    </div>
                    <h3 className="font-display text-xl font-bold uppercase tracking-[0.06em] text-white">
                      Campaign Mode
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed mt-1.5">
                      Battle through 5 curated Open Beta sectors with full-stage briefings, live
                      battle comms, and persistent ship class unlocks.
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-emerald-300">
                    <span>Launch Campaign</span>
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>

                {/* Universal Map Builder (Available in Player & Admin Builds) */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenMapBuilder('composer')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenMapBuilder('composer');
                    }
                  }}
                  className="group relative overflow-hidden text-left bg-[#070c18] border border-white/[0.12] rounded-none p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors duration-200 hover:-translate-y-0.5 hover:border-sky-400/55 hover:bg-[#0d1428] hover:shadow-md"
                >
                  <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-sky-400/60 via-indigo-400/25 to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />

                  <div className="flex items-start justify-between gap-3">
                    <div className="size-10 rounded-none bg-sky-500/12 border border-sky-400/35 text-sky-300 flex items-center justify-center shrink-0">
                      <Orbit className="size-5" />
                    </div>
                    <div className="relative w-12 h-12 flex items-center justify-center">
                      <div className="absolute inset-0 rounded-full border border-sky-400/25 group-hover:scale-110 transition-transform duration-500" />
                      <div className="absolute inset-2 rounded-full border border-dashed border-indigo-300/35" />
                      <div className="w-3.5 h-3.5 rounded-full bg-gradient-to-br from-sky-300 to-indigo-500 shadow-[0_0_14px_rgba(56,189,248,0.65)]" />
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-sky-300/85 mb-1">
                      2-Tab Authoring Studio
                    </div>
                    <h3 className="font-display text-xl font-bold uppercase tracking-[0.06em] text-white">
                      Universal Map Builder
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed mt-1.5">
                      Design multi-part celestial object blueprints with orbital moons and compose
                      PostgreSQL-backed Arena battle sectors.
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between gap-2 text-xs font-display font-bold uppercase tracking-[0.1em]">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenMapBuilder('blueprints');
                        }}
                        className="h-6 bg-amber-500/14 hover:bg-amber-500/26 border-amber-400/35 text-amber-300 text-[10px] font-mono uppercase cursor-pointer"
                      >
                        Blueprints
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenMapBuilder('composer');
                        }}
                        className="h-6 bg-sky-500/14 hover:bg-sky-500/26 border-sky-400/35 text-sky-200 text-[10px] font-mono uppercase cursor-pointer"
                      >
                        Composer
                      </Button>
                    </div>
                    <ArrowRight className="size-4 text-sky-300 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>

                {/* Campaign & Narrative Builder (Admin Compile Only) */}
                {showStudioTools && (
                  <button
                    type="button"
                    onClick={() => onNavigate('campaign-builder')}
                    className="group relative overflow-hidden text-left bg-[#070c18] border border-purple-400/35 rounded-none p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors duration-200 hover:-translate-y-0.5 hover:border-purple-400/70 hover:bg-[#191024] hover:shadow-md"
                  >
                    <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-purple-400/70 via-amber-400/25 to-transparent opacity-75 group-hover:opacity-100 transition-opacity" />

                    <div className="flex items-start justify-between gap-3">
                      <div className="size-10 rounded-none bg-purple-500/15 border border-purple-400/40 text-purple-300 flex items-center justify-center shrink-0">
                        <BookOpen className="size-5" />
                      </div>
                      <Badge
                        variant="outline"
                        className="bg-purple-500/15 border-purple-400/40 text-purple-200 text-[9px] font-bold"
                      >
                        Studio Admin
                      </Badge>
                    </div>

                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-purple-300/85 mb-1">
                        4-Panel Narrative Studio
                      </div>
                      <h3 className="font-display text-xl font-bold uppercase tracking-[0.06em] text-purple-100">
                        Campaign Builder
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed mt-1.5">
                        Author cast portraits, sequence live-preview cutscenes, tune semantic bark
                        matrices, and assemble Open Beta missions.
                      </p>
                    </div>

                    <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-purple-300">
                      <span>Open Studio</span>
                      <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                    </div>
                  </button>
                )}

                {/* SPA Admin Config (Admin Compile + house_admin only) */}
                {showStudioTools && (
                  <button
                    type="button"
                    onClick={() => onNavigate('spa-admin')}
                    className="group relative overflow-hidden text-left bg-[#070c18] border border-amber-400/35 rounded-none p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors duration-200 hover:-translate-y-0.5 hover:border-amber-400/65 hover:bg-[#1a1410] hover:shadow-md"
                  >
                    <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-amber-400/65 via-orange-400/25 to-transparent opacity-75 group-hover:opacity-100 transition-opacity" />

                    <div className="flex items-start justify-between gap-3">
                      <div className="size-10 rounded-none bg-amber-500/15 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                        <Crown className="size-5" />
                      </div>
                      <Badge
                        variant="outline"
                        className="bg-amber-500/15 border-amber-400/40 text-amber-300 text-[9px] font-bold"
                      >
                        Admin
                      </Badge>
                    </div>

                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-amber-300/85 mb-1">
                        PostgreSQL Live Balance
                      </div>
                      <h3 className="font-display text-xl font-bold uppercase tracking-[0.06em] text-amber-100">
                        Arena Admin Config
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed mt-1.5">
                        Tune Arena rulesets, dollar resource tiers, per-map floating spawn pools,
                        unit roster stats, and Lore AI Naval Commanders.
                      </p>
                    </div>

                    <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-amber-300">
                      <span>Open Admin Panel</span>
                      <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                    </div>
                  </button>
                )}

                {/* Accounts & Authorization Admin (Admin Release + super_admin ONLY) */}
                {showAccountsAdmin && (
                  <button
                    type="button"
                    onClick={() => onNavigate('accounts-admin')}
                    className="group relative overflow-hidden text-left bg-[#070c18] border border-rose-400/40 rounded-none p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors duration-200 hover:-translate-y-0.5 hover:border-rose-400/75 hover:bg-[#1f0e16] hover:shadow-md"
                  >
                    <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-rose-400/75 via-amber-400/30 to-transparent opacity-80 group-hover:opacity-100 transition-opacity" />

                    <div className="flex items-start justify-between gap-3">
                      <div className="size-10 rounded-none bg-rose-500/18 border border-rose-400/45 text-rose-300 flex items-center justify-center shrink-0">
                        <ShieldCheck className="size-5" />
                      </div>
                      <Badge
                        variant="outline"
                        className="bg-rose-500/18 border-rose-400/45 text-rose-200 text-[9px] font-bold"
                      >
                        Super Admin
                      </Badge>
                    </div>

                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-rose-300/85 mb-1">
                        Owner RBAC &amp; Live Presence
                      </div>
                      <h3 className="font-display text-xl font-bold uppercase tracking-[0.06em] text-rose-100">
                        Accounts Admin
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed mt-1.5">
                        Monitor active &amp; online accounts in real time, promote dev testers or
                        admins, and suspend or restore PostgreSQL credentials.
                      </p>
                    </div>

                    <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-rose-300">
                      <span>Manage Accounts</span>
                      <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                    </div>
                  </button>
                )}

                {/* Developer Settings & Server Uplink */}
                <button
                  type="button"
                  onClick={() => onNavigate('developer-settings')}
                  className="group relative overflow-hidden text-left bg-[#070c18] border border-white/[0.12] rounded-none p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors duration-200 hover:-translate-y-0.5 hover:border-cyan-400/55 hover:bg-[#0d1824] hover:shadow-md"
                >
                  <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-cyan-400/60 via-emerald-400/25 to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />

                  <div className="flex items-start justify-between gap-3">
                    <div className="size-10 rounded-none bg-cyan-500/10 border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0">
                      <SlidersHorizontal className="size-5" />
                    </div>
                    <Badge
                      variant="outline"
                      className="bg-emerald-500/12 border-emerald-400/35 text-emerald-300 text-[9px] font-bold"
                    >
                      {rendererMode}
                    </Badge>
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300/85 mb-1">
                      Engine &amp; Network
                    </div>
                    <h3 className="font-display text-xl font-bold uppercase tracking-[0.06em] text-white">
                      Developer Tuning
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed mt-1.5">
                      {__ENABLE_ADMIN_TOOLS__ && !isLocked
                        ? 'Configure runtime live / Raspberry Pi / local server endpoint, WebGL2 shaders, HDR bloom, DPR scaling, interpolation delay, and debug overlays.'
                        : 'Configure WebGL2 shaders, HDR bloom, DPR scaling, interpolation delay, and debug overlays.'}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-cyan-300">
                    <span>Open Settings</span>
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>
              </section>
            </div>
          </main>
        </ScrollArea>
    </div>
  );
};
