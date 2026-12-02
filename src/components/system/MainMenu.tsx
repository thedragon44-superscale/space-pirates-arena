// src/components/system/MainMenu.tsx
// Standalone Space Pirate's Arena Command Bridge hub.
import React from 'react';
import { AppView, MapBuilderTab } from '../../App';
import { useSettingsStore } from '../../config/settingsStore';
import { useServerConfig } from '../../hooks/useServerConfig';
import { PlayerSession } from '../../services/walletService';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import {
  IconArrowRight,
  IconBook,
  IconCpu,
  IconCrown,
  IconLogout,
  IconOrbit,
  IconSliders,
} from '../common/TacticalIcons';
import dragonLogo from '../../assets/dragon_logo.png';
import flagshipImg from '../../assets/flagship.png';
import viperImg from '../../assets/viper.png';
import lancerImg from '../../assets/lancer.png';

export interface MainMenuProps {
  player: PlayerSession;
  onNavigate: (view: AppView) => void;
  onOpenMapBuilder: (tab?: MapBuilderTab) => void;
  onLogout: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  player,
  onNavigate,
  onOpenMapBuilder,
  onLogout,
}) => {
  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const resolutionScale = useSettingsStore((s) => s.resolutionScale);
  const { apiBaseUrl } = useServerConfig();
  const isAdmin = player.role === 'house_admin';
  const showStudioTools = __ENABLE_ADMIN_TOOLS__ && isAdmin;

  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#050811] text-slate-100 flex flex-col select-none">
      <MenuSpaceBackdrop accentTint="cyan" />

      {/* Top Commander Bridge Bar */}
      <header className="relative z-20 shrink-0 px-6 py-3.5 bg-[#070b15]/78 backdrop-blur-xl border-b border-white/[0.08] shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-emerald-400/55 via-cyan-400/25 to-amber-400/40" />
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          {/* Brand Crest */}
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-400/35 flex items-center justify-center shadow-[0_0_22px_rgba(52,211,153,0.18)] shrink-0">
              <img
                src={dragonLogo}
                alt="Space Pirate's Arena"
                className="w-6 h-6 object-contain drop-shadow-[0_0_8px_rgba(52,211,153,0.7)]"
              />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold uppercase tracking-[0.16em] text-white leading-none">
                Space Pirate&apos;s Arena
              </h1>
              <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-300/75 mt-1">
                Standalone Tactical Command Client
              </p>
            </div>
          </div>

          {/* Right: Live Uplink + Graphics Badge, Pilot Profile, Logout */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('developer-settings')}
              title="Open Server Uplink & Engine Tuning"
              className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] hover:border-cyan-400/35 text-[11px] font-mono text-slate-300 transition cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-slate-400 max-w-[170px] truncate">
                {apiBaseUrl.replace(/^https?:\/\//, '')}
              </span>
              <span className="text-slate-600">·</span>
              <IconCpu size={13} className="text-emerald-400" />
              <span className="uppercase">
                {rendererMode === 'webgl2' ? 'WebGL2' : 'Canvas2D'}
              </span>
              <span className="text-cyan-300 uppercase">{resolutionScale}</span>
            </button>

            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.08]">
              <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
              <span className="text-xs font-semibold text-slate-100">{player.username}</span>
              {isAdmin && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[9px] font-mono font-bold uppercase tracking-wider">
                  <IconCrown size={10} />
                  Admin
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onLogout}
              title={`Log Out (${player.username})`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/22 border border-rose-400/30 hover:border-rose-400/55 text-rose-300 hover:text-rose-100 text-xs font-semibold transition cursor-pointer"
            >
              <IconLogout size={14} />
              <span className="hidden sm:inline">Log Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Command Bridge Content */}
      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto menu-scroll">
        <div className="max-w-7xl mx-auto min-h-full px-6 py-6 flex flex-col justify-center gap-5 animate-menu-in">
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
            className="group relative overflow-hidden glass-panel-elevated tactical-corners rounded-2xl p-6 sm:p-8 cursor-pointer transition-all duration-300 hover:border-emerald-400/50 hover:shadow-[0_24px_64px_-12px_rgba(52,211,153,0.22)] focus:outline-none focus:ring-2 focus:ring-emerald-400/50"
          >
            {/* Atmospheric Hero Glow */}
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_65%_85%_at_85%_50%,rgba(52,211,153,0.14),transparent_65%),radial-gradient(ellipse_50%_70%_at_15%_15%,rgba(34,211,238,0.1),transparent_60%)] transition-opacity duration-300 group-hover:opacity-100 opacity-85" />
            <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-emerald-400/75 via-cyan-300/35 to-transparent" />

            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Left: Copy & Primary CTA */}
              <div className="lg:col-span-7 flex flex-col gap-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-mono font-bold uppercase tracking-[0.14em]">
                    <IconCrown size={12} />
                    PvE / PvP · 2–4 Seats
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/12 border border-cyan-400/30 text-cyan-300 text-[10px] font-mono font-bold uppercase tracking-[0.12em]">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                    60Hz Authoritative FlatBuffers
                  </span>
                </div>

                <div>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-[0.08em] text-white leading-tight group-hover:text-emerald-100 transition-colors">
                    Space Pirate&apos;s Arena
                  </h2>
                  <p className="text-sm text-slate-300/90 leading-relaxed mt-1.5 max-w-xl">
                    Command autonomous harvest convoys, custom formation squads, and capital strike
                    fleets across 4-corner sectors. Steal dropped cargo pods, defend your corner
                    base, and race to the capital goal.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 group-hover:from-emerald-300 group-hover:to-cyan-300 text-slate-950 font-display text-sm font-bold uppercase tracking-[0.14em] shadow-[0_8px_28px_rgba(52,211,153,0.3)] transition-all group-hover:translate-x-0.5">
                    <span>Enter Arena Lobby</span>
                    <IconArrowRight size={15} />
                  </span>

                  <div className="px-3.5 py-2 rounded-xl glass-recessed flex items-center gap-2.5">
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
                  className="absolute left-6 sm:left-10 top-5 w-14 h-14 object-contain rotate-[-35deg] opacity-85 drop-shadow-[0_0_14px_rgba(34,211,238,0.45)] transition-transform duration-500 group-hover:-translate-x-1.5 group-hover:-translate-y-1"
                />
                <img
                  src={flagshipImg}
                  alt="Space Pirate's Arena Command Ship"
                  className="relative z-10 w-36 sm:w-44 h-36 sm:h-44 object-contain rotate-[62deg] animate-ship-float drop-shadow-[0_0_28px_rgba(52,211,153,0.35)] transition-transform duration-500 group-hover:scale-105"
                />
                <img
                  src={lancerImg}
                  alt=""
                  aria-hidden="true"
                  className="absolute right-6 sm:right-10 bottom-4 w-13 h-13 object-contain rotate-[-22deg] opacity-80 drop-shadow-[0_0_14px_rgba(52,211,153,0.4)] transition-transform duration-500 group-hover:translate-x-1.5 group-hover:translate-y-1"
                />
              </div>
            </div>
          </section>

          {/* PRIMARY PLAYABLE MODES & STUDIO TOOLS DOCK */}
          <section
            className={`grid grid-cols-1 gap-4 ${
              showStudioTools ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-2'
            }`}
          >
            {/* 5-Mission Open Beta Campaign */}
            <button
              type="button"
              onClick={() => onNavigate('campaign-mode')}
              className="group relative overflow-hidden text-left glass-panel border-emerald-400/35 rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer transition-all duration-250 hover:-translate-y-0.5 hover:border-emerald-400/65 hover:bg-[#0b1a1c]/82 hover:shadow-[0_18px_44px_-12px_rgba(52,211,153,0.22)]"
            >
              <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-emerald-400/70 via-cyan-400/30 to-transparent opacity-80 group-hover:opacity-100 transition-opacity" />

              <div className="flex items-start justify-between gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                  <IconBook size={20} />
                </div>
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[9px] font-mono font-bold uppercase tracking-wider">
                  5-Mission Beta
                </span>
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
                <IconArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
              </div>
            </button>

            {/* Universal Map Builder (Studio Compile Only) */}
            {__ENABLE_ADMIN_TOOLS__ && (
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
                className="group relative overflow-hidden text-left glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer transition-all duration-250 hover:-translate-y-0.5 hover:border-sky-400/45 hover:bg-[#0d1428]/82 hover:shadow-[0_18px_44px_-12px_rgba(56,189,248,0.2)]"
              >
                <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-sky-400/60 via-indigo-400/25 to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />

                <div className="flex items-start justify-between gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-500/12 border border-sky-400/30 text-sky-300 flex items-center justify-center shrink-0">
                    <IconOrbit size={20} />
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
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenMapBuilder('blueprints');
                      }}
                      className="px-2 py-1 rounded-md bg-amber-500/14 hover:bg-amber-500/26 border border-amber-400/35 text-amber-300 text-[10px] font-mono uppercase cursor-pointer transition"
                    >
                      Blueprints
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenMapBuilder('composer');
                      }}
                      className="px-2 py-1 rounded-md bg-sky-500/14 hover:bg-sky-500/26 border border-sky-400/35 text-sky-200 text-[10px] font-mono uppercase cursor-pointer transition"
                    >
                      Composer
                    </button>
                  </div>
                  <IconArrowRight size={15} className="text-sky-300 transition-transform group-hover:translate-x-1" />
                </div>
              </div>
            )}

            {/* Campaign & Narrative Builder (Admin Compile Only) */}
            {showStudioTools && (
              <button
                type="button"
                onClick={() => onNavigate('campaign-builder')}
                className="group relative overflow-hidden text-left glass-panel border-purple-400/35 rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer transition-all duration-250 hover:-translate-y-0.5 hover:border-purple-400/65 hover:bg-[#191024]/82 hover:shadow-[0_18px_44px_-12px_rgba(168,85,247,0.22)]"
              >
                <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-purple-400/70 via-amber-400/25 to-transparent opacity-75 group-hover:opacity-100 transition-opacity" />

                <div className="flex items-start justify-between gap-3">
                  <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-400/40 text-purple-300 flex items-center justify-center shrink-0">
                    <IconBook size={20} />
                  </div>
                  <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-400/40 text-purple-200 text-[9px] font-mono font-bold uppercase tracking-wider">
                    Studio Admin
                  </span>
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
                  <IconArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
                </div>
              </button>
            )}

            {/* SPA Admin Config (Admin Compile + house_admin only) */}
            {showStudioTools && (
              <button
                type="button"
                onClick={() => onNavigate('spa-admin')}
                className="group relative overflow-hidden text-left glass-panel border-amber-400/30 rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer transition-all duration-250 hover:-translate-y-0.5 hover:border-amber-400/60 hover:bg-[#1a1410]/82 hover:shadow-[0_18px_44px_-12px_rgba(251,191,36,0.22)]"
              >
                <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-amber-400/65 via-orange-400/25 to-transparent opacity-75 group-hover:opacity-100 transition-opacity" />

                <div className="flex items-start justify-between gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                    <IconCrown size={20} />
                  </div>
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[9px] font-mono font-bold uppercase tracking-wider">
                    Admin
                  </span>
                </div>

                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-amber-300/85 mb-1">
                    PostgreSQL Live Balance
                  </div>
                  <h3 className="font-display text-xl font-bold uppercase tracking-[0.06em] text-amber-100">
                    Arena Admin Config
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed mt-1.5">
                    Tune Arena rulesets, dollar resource tiers, per-map floating spawn pools, unit
                    roster stats, and Lore AI Naval Commanders.
                  </p>
                </div>

                <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-amber-300">
                  <span>Open Admin Panel</span>
                  <IconArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
                </div>
              </button>
            )}

            {/* Developer Settings & Server Uplink */}
            <button
              type="button"
              onClick={() => onNavigate('developer-settings')}
              className="group relative overflow-hidden text-left glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer transition-all duration-250 hover:-translate-y-0.5 hover:border-emerald-400/45 hover:bg-[#101824]/82 hover:shadow-[0_18px_44px_-12px_rgba(34,211,238,0.18)]"
            >
              <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-cyan-400/60 via-emerald-400/25 to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />

              <div className="flex items-start justify-between gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shrink-0">
                  <IconSliders size={20} />
                </div>
                <span className="px-2 py-0.5 rounded bg-emerald-500/12 border border-emerald-400/30 text-emerald-300 text-[9px] font-mono font-bold uppercase tracking-wider">
                  {rendererMode}
                </span>
              </div>

              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300/85 mb-1">
                  Engine &amp; Network
                </div>
                <h3 className="font-display text-xl font-bold uppercase tracking-[0.06em] text-white">
                  Developer Tuning
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed mt-1.5">
                  Configure runtime Raspberry Pi / local server endpoint, WebGL2 shaders, HDR
                  bloom, DPR scaling, interpolation delay, and debug overlays.
                </p>
              </div>

              <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs font-display font-bold uppercase tracking-[0.12em] text-cyan-300">
                <span>Open Settings</span>
                <IconArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          </section>
        </div>
      </main>
    </div>
  );
};
