// src/components/common/GlobalNavHeader.tsx
// Unified fixed-height shell navigation bar shared across all non-match viewports.
import React from 'react';
import {
  Activity,
  BookOpen,
  Crown,
  HelpCircle,
  LogOut,
  SlidersHorizontal,
  Swords,
} from 'lucide-react';
import spaIcon from '../../assets/spa_icon_128.png';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import type { PlayerSession } from '../../services/walletService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useVariableInfoStore } from './VariableInfoModal';

export type GlobalNavMode = 'arena' | 'campaign' | null;

export interface GlobalNavHeaderProps {
  player: PlayerSession;
  activeMode: GlobalNavMode;
  submodeTag: string | null;
  isSettingsActive: boolean;
  onNavigateHome: () => void;
  onSelectArena: () => void;
  onSelectCampaign: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export const GlobalNavHeader: React.FC<GlobalNavHeaderProps> = ({
  player,
  activeMode,
  submodeTag,
  isSettingsActive,
  onNavigateHome,
  onSelectArena,
  onSelectCampaign,
  onOpenSettings,
  onLogout,
}) => {
  const openConfigHelp = useVariableInfoStore((s) => s.openSearch);
  const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
  const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);
  const isAdmin = player.role === 'house_admin';

  return (
    <TooltipProvider delay={150}>
      <header className="relative z-30 h-11 shrink-0 bg-[#070b15]/96 border-b border-white/[0.1] shadow-[0_6px_20px_rgba(0,0,0,0.45)] px-3 sm:px-4 flex items-center justify-between gap-3 select-none">
        {/* Subtle top-edge tactical accent hairline */}
        <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-emerald-400/50 via-cyan-400/30 to-amber-400/35" />

        {/* Left Zone: Home Anchor + Dynamic Submode Tag */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onNavigateHome}
                  className="group inline-flex items-center gap-2 h-7 px-2 -ml-1 rounded-none hover:bg-white/[0.06] border border-transparent hover:border-white/[0.1] transition cursor-pointer shrink-0"
                />
              }
            >
              <img
                src={spaIcon}
                alt="Space Pirate's Arena"
                className="size-5 object-contain drop-shadow-[0_0_6px_rgba(52,211,153,0.55)] shrink-0"
                draggable={false}
              />
              <span className="font-display text-sm font-bold uppercase tracking-[0.12em] text-white group-hover:text-cyan-200 transition-colors hidden sm:inline whitespace-nowrap">
                Space Pirate&apos;s Arena
              </span>
              <span className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white group-hover:text-cyan-200 transition-colors sm:hidden">
                SPA
              </span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Return to Command Bridge (Main Menu)
            </TooltipContent>
          </Tooltip>

          {submodeTag && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-slate-600 font-mono text-xs select-none">/</span>
              <span className="text-[11px] font-mono font-semibold uppercase tracking-[0.12em] text-cyan-300/90 truncate">
                {submodeTag}
              </span>
            </div>
          )}
        </div>

        {/* Center Zone: Player-Accessible Modes Only (Arena / Campaign) */}
        <nav
          aria-label="Primary Game Modes"
          className="flex items-center bg-[#040814]/95 border border-white/[0.12] p-0.5 shrink-0"
        >
          <button
            type="button"
            onClick={onSelectArena}
            aria-current={activeMode === 'arena' ? 'page' : undefined}
            className={cn(
              'h-7 px-3 sm:px-3.5 inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.1em] transition cursor-pointer',
              activeMode === 'arena'
                ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/55 shadow-[0_0_12px_rgba(52,211,153,0.18)]'
                : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.04]'
            )}
          >
            <Swords className="size-3.5" />
            <span>Arena</span>
          </button>

          <button
            type="button"
            onClick={onSelectCampaign}
            aria-current={activeMode === 'campaign' ? 'page' : undefined}
            className={cn(
              'h-7 px-3 sm:px-3.5 inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.1em] transition cursor-pointer',
              activeMode === 'campaign'
                ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/55 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.04]'
            )}
          >
            <BookOpen className="size-3.5" />
            <span>Campaign</span>
          </button>
        </nav>

        {/* Right Zone: Identity Chip & Global Utilities */}
        <div className="flex items-center justify-end gap-1.5 min-w-0 flex-1">
          {/* Static Username + Admin Pill */}
          <div className="hidden md:flex items-center gap-1.5 h-7 px-2.5 rounded-none bg-white/[0.03] border border-white/[0.1] max-w-[200px]">
            <span className="size-1.5 rounded-none bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.8)] shrink-0" />
            <span className="text-[11px] font-semibold text-slate-100 truncate">
              {player.username}
            </span>
            {isAdmin && (
              <Badge
                variant="outline"
                className="h-4 px-1.5 py-0 bg-amber-500/15 border-amber-400/40 text-amber-300 text-[9px] font-bold shrink-0"
              >
                <Crown className="size-2.5" />
                <span>Admin</span>
              </Badge>
            )}
          </div>

          {/* Live Diagnostic Telemetry Floating Window */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Diagnostic Telemetry"
                  onClick={toggleDiagnostics}
                  className={cn(
                    'size-7 cursor-pointer',
                    diagnosticsOpen
                      ? 'bg-cyan-500/22 hover:bg-cyan-500/30 border-cyan-400/60 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                      : 'bg-white/[0.04] hover:bg-cyan-500/18 border-white/[0.12] hover:border-cyan-400/45 text-slate-300 hover:text-cyan-200'
                  )}
                />
              }
            >
              <Activity className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              {diagnosticsOpen ? 'Hide Diagnostic Telemetry' : 'Live Diagnostic Telemetry'}
            </TooltipContent>
          </Tooltip>

          {/* Developer Tuning / Settings */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Developer Tuning"
                  onClick={onOpenSettings}
                  className={cn(
                    'size-7 cursor-pointer',
                    isSettingsActive
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/55 text-amber-200'
                      : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.12] text-slate-300 hover:text-white'
                  )}
                />
              }
            >
              <SlidersHorizontal className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Developer Tuning
            </TooltipContent>
          </Tooltip>

          {/* Global Variable & Config Reference (?) */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Variable & Config Reference"
                  onClick={() => openConfigHelp('all')}
                  className="size-7 bg-white/[0.04] hover:bg-cyan-500/18 border-white/[0.12] hover:border-cyan-400/45 text-slate-300 hover:text-cyan-200 cursor-pointer"
                />
              }
            >
              <HelpCircle className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Variable &amp; Config Reference
            </TooltipContent>
          </Tooltip>

          {/* Logout (Far Right Edge) */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Log Out"
                  onClick={onLogout}
                  className="size-7 bg-white/[0.04] hover:bg-rose-500/20 border-white/[0.12] hover:border-rose-400/45 text-slate-300 hover:text-rose-200 cursor-pointer"
                />
              }
            >
              <LogOut className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Log Out ({player.username})
            </TooltipContent>
          </Tooltip>
        </div>
      </header>
    </TooltipProvider>
  );
};
