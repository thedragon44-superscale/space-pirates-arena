// src/components/common/GlobalNavHeader.tsx
// Unified fixed-height bulkhead command strip shared across all non-match viewports.
import React, { useMemo } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  Crown,
  HelpCircle,
  LogOut,
  Music,
  SlidersHorizontal,
  Swords,
  Users,
  VolumeX,
} from 'lucide-react';
import {
  BGM_TRACK_NONE,
  getBgmOptionsWithFallback,
  getBgmTrackLabel,
  useBgmCatalogVersion,
} from '../../audio/bgmCatalog';
import { spAudio } from '../../audio/spacePiratesAudio';
import { useSettingsStore } from '../../config/settingsStore';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import spaIcon from '../../assets/spa_icon_128.png';
import {
  isDevTesterOrAdminRole,
  isHouseAdminRole,
  type PlayerSession,
} from '../../services/walletService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SpaTitleLockup } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useVariableInfoStore } from './VariableInfoModal';

export type GlobalNavMode = 'arena' | 'barracks' | 'campaign' | null;

export interface GlobalNavHeaderProps {
  player: PlayerSession;
  activeMode: GlobalNavMode;
  submodeTag: string | null;
  isSettingsActive: boolean;
  onNavigateHome: () => void;
  onSelectArena: () => void;
  onSelectBarracks: () => void;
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
  onSelectBarracks,
  onSelectCampaign,
  onOpenSettings,
  onLogout,
}) => {
  const openConfigHelp = useVariableInfoStore((s) => s.openSearch);
  const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
  const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);
  const menuBgmTrack = useSettingsStore((s) => s.menuBgmTrack) || BGM_TRACK_NONE;
  const setSetting = useSettingsStore((s) => s.setSetting);
  const isAdmin = isHouseAdminRole(player.role);
  const canAccessDev = isDevTesterOrAdminRole(player.role);

  const bgmVersion = useBgmCatalogVersion();
  const menuBgmOptions = useMemo(
    () => getBgmOptionsWithFallback(menuBgmTrack, true),
    [menuBgmTrack, bgmVersion]
  );
  const menuBgmActive = menuBgmTrack !== BGM_TRACK_NONE;
  const menuBgmLabel = getBgmTrackLabel(menuBgmTrack, BGM_TRACK_NONE);

  return (
    <TooltipProvider delay={150}>
      <header className="relative z-30 h-12 shrink-0 spa-surface-bulkhead border-x-0 border-t-0 border-b border-[rgba(0,229,255,0.26)] px-3 sm:px-4 flex items-center justify-between gap-3 select-none">
        {/* Specular top-edge cyan/magenta/amber tactical hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-[linear-gradient(90deg,rgba(0,229,255,0.55)_0%,rgba(255,42,133,0.35)_52%,rgba(255,157,0,0.55)_100%)]"
        />

        {/* Left Zone: Home Lockup Anchor + Dynamic Submode Breadcrumb */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onNavigateHome}
                  className="group inline-flex items-center gap-2 h-8 px-2 -ml-1 spa-chamfer-sm border border-transparent hover:border-[var(--spa-border-cyan)] hover:bg-[rgba(0,229,255,0.08)] spa-snap cursor-pointer shrink-0"
                />
              }
            >
              <img
                src={spaIcon}
                alt="Space Pirate's Arena"
                className="size-6 object-contain shrink-0"
                draggable={false}
              />
              <span className="hidden sm:inline-flex">
                <SpaTitleLockup mode="compact" />
              </span>
              <span className="sm:hidden spa-logo-badge spa-chamfer-sm px-2 py-0.5 text-[11px] leading-none">
                SPA
              </span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Return to Command Bridge (Main Menu)
            </TooltipContent>
          </Tooltip>

          {submodeTag && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[var(--spa-text-muted)] font-mono text-xs select-none">/</span>
              <span className="spa-surface-well spa-chamfer-sm px-2 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-[var(--spa-cyan)] truncate">
                {submodeTag}
              </span>
            </div>
          )}
        </div>

        {/* Center Zone: Interlocking Chamfered Primary Game Mode Tabs */}
        <nav
          aria-label="Primary Game Modes"
          className="flex items-end gap-1 h-full pt-1.5 shrink-0"
        >
          <button
            type="button"
            onClick={onSelectArena}
            aria-current={activeMode === 'arena' ? 'page' : undefined}
            className={cn(
              'relative h-full px-3.5 sm:px-4 inline-flex items-center gap-1.5 spa-chamfer-tab font-display text-[11px] font-bold uppercase tracking-[0.13em] spa-snap cursor-pointer',
              activeMode === 'arena'
                ? 'bg-[rgba(0,229,255,0.14)] text-[var(--spa-cyan)] border border-[var(--spa-border-cyan)] border-b-0'
                : 'bg-[rgba(5,8,15,0.72)] text-[var(--spa-text-secondary)] border border-[var(--spa-border-dim)] border-b-0 hover:text-[var(--spa-text-primary)] hover:bg-[rgba(16,23,38,0.92)]'
            )}
          >
            {activeMode === 'arena' && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--spa-cyan)]"
              />
            )}
            <Swords className="size-3.5" />
            <span>Arena</span>
          </button>

          <button
            type="button"
            onClick={onSelectBarracks}
            aria-current={activeMode === 'barracks' ? 'page' : undefined}
            className={cn(
              'relative h-full px-3.5 sm:px-4 inline-flex items-center gap-1.5 spa-chamfer-tab font-display text-[11px] font-bold uppercase tracking-[0.13em] spa-snap cursor-pointer',
              activeMode === 'barracks'
                ? 'bg-[rgba(255,157,0,0.16)] text-[var(--spa-amber-hot)] border border-[var(--spa-border-amber)] border-b-0'
                : 'bg-[rgba(5,8,15,0.72)] text-[var(--spa-text-secondary)] border border-[var(--spa-border-dim)] border-b-0 hover:text-[var(--spa-text-primary)] hover:bg-[rgba(16,23,38,0.92)]'
            )}
          >
            {activeMode === 'barracks' && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--spa-amber)]"
              />
            )}
            <Users className="size-3.5" />
            <span>Barracks</span>
          </button>

          <button
            type="button"
            onClick={onSelectCampaign}
            aria-current={activeMode === 'campaign' ? 'page' : undefined}
            className={cn(
              'relative h-full px-3.5 sm:px-4 inline-flex items-center gap-1.5 spa-chamfer-tab font-display text-[11px] font-bold uppercase tracking-[0.13em] spa-snap cursor-pointer',
              activeMode === 'campaign'
                ? 'bg-[rgba(0,229,255,0.14)] text-[var(--spa-cyan)] border border-[var(--spa-border-cyan)] border-b-0'
                : 'bg-[rgba(5,8,15,0.72)] text-[var(--spa-text-secondary)] border border-[var(--spa-border-dim)] border-b-0 hover:text-[var(--spa-text-primary)] hover:bg-[rgba(16,23,38,0.92)]'
            )}
          >
            {activeMode === 'campaign' && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--spa-cyan)]"
              />
            )}
            <BookOpen className="size-3.5" />
            <span>Campaign</span>
          </button>
        </nav>

        {/* Right Zone: Identity Telemetry Well & Global Utilities */}
        <div className="flex items-center justify-end gap-1.5 min-w-0 flex-1">
          {/* Static Username + Riveted Admin Chip */}
          <div className="hidden md:flex items-center gap-2 h-8 px-2.5 spa-surface-well spa-chamfer-sm max-w-[220px]">
            <span className="size-1.5 bg-[var(--spa-cyan)] shrink-0" />
            <span className="text-[11px] font-mono font-semibold text-[var(--spa-text-primary)] truncate">
              {player.username}
            </span>
            {isAdmin && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm bg-[rgba(255,157,0,0.18)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-display text-[9px] font-bold uppercase tracking-[0.12em] leading-none shrink-0">
                <Crown className="size-2.5" />
                <span>Admin</span>
              </span>
            )}
          </div>

          {/* Live Diagnostic Telemetry & Developer Tuning (dev_tester / admin only) */}
          {canAccessDev && (
            <>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label="Diagnostic Telemetry"
                      onClick={toggleDiagnostics}
                      className={cn(
                        'size-8 inline-flex items-center justify-center spa-chamfer-sm border spa-snap cursor-pointer',
                        diagnosticsOpen
                          ? 'bg-[rgba(0,229,255,0.2)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                          : 'bg-[rgba(8,12,22,0.86)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:bg-[var(--spa-cyan-dim)] hover:text-[var(--spa-cyan)]'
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

              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label="Developer Tuning"
                      onClick={onOpenSettings}
                      className={cn(
                        'size-8 inline-flex items-center justify-center spa-chamfer-sm border spa-snap cursor-pointer',
                        isSettingsActive
                          ? 'bg-[rgba(255,157,0,0.2)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                          : 'bg-[rgba(8,12,22,0.86)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:bg-[rgba(16,23,38,0.92)] hover:text-[var(--spa-text-primary)]'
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
            </>
          )}

          {/* Global Menu BGM Selector (per-session, available to all players) */}
          <Popover>
            <Tooltip>
              <TooltipTrigger
                render={
                  <PopoverTrigger
                    render={
                      <button
                        type="button"
                        aria-label="Menu Background Music"
                        className={cn(
                          'size-8 inline-flex items-center justify-center spa-chamfer-sm border spa-snap cursor-pointer',
                          menuBgmActive
                            ? 'bg-[rgba(16,185,129,0.18)] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] hover:brightness-110'
                            : 'bg-[rgba(8,12,22,0.86)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:bg-[var(--spa-cyan-dim)] hover:text-[var(--spa-cyan)]'
                        )}
                      />
                    }
                  />
                }
              >
                <Music className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                Menu BGM: {menuBgmLabel} — Click to change
              </TooltipContent>
            </Tooltip>
            <PopoverContent align="end" className="w-72 p-0 gap-0 overflow-hidden border border-[var(--spa-border-cyan)]">
              <PopoverHeader className="px-3.5 py-2.5 border-b border-[var(--spa-border-dim)]">
                <PopoverTitle className="text-xs flex items-center gap-1.5 text-[var(--spa-text-primary)]">
                  <Music className="size-3.5 text-[var(--spa-emerald)]" />
                  <span>Menu Background Music</span>
                </PopoverTitle>
                <PopoverDescription className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                  Plays across menus for your session only.
                </PopoverDescription>
              </PopoverHeader>
              <ScrollArea className="max-h-64">
                <div className="p-2 flex flex-col gap-1">
                  {menuBgmOptions.map((opt) => {
                    const isSelected = opt.value === menuBgmTrack;
                    const isSilent = opt.value === BGM_TRACK_NONE;
                    const isMissing = opt.source === 'missing';
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          if (opt.value !== BGM_TRACK_NONE) {
                            spAudio.unlock();
                          }
                          setSetting('menuBgmTrack', opt.value);
                        }}
                        className={cn(
                          'w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 spa-chamfer-sm border spa-snap cursor-pointer',
                          isSelected
                            ? 'bg-[rgba(16,185,129,0.16)] border-[var(--spa-border-emerald)] text-white'
                            : 'spa-surface-well border-transparent hover:border-[var(--spa-border-bright)] text-[var(--spa-text-primary)]'
                        )}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {isSilent ? (
                            <VolumeX className="size-3 text-slate-400 shrink-0" />
                          ) : (
                            <span
                              className="size-1.5 shrink-0"
                              style={{ backgroundColor: opt.dotColor }}
                            />
                          )}
                          <span
                            className={cn(
                              'font-mono text-[11px] truncate',
                              isMissing && 'text-rose-300'
                            )}
                          >
                            {opt.label}
                          </span>
                          {opt.source === 'remote' && (
                            <Badge
                              variant="outline"
                              className="h-3.5 px-1 text-[8px] font-mono uppercase border-cyan-400/35 bg-cyan-500/10 text-cyan-200 shrink-0"
                            >
                              {opt.mimeType?.includes('ogg') || opt.mimeType?.includes('opus')
                                ? 'OPUS'
                                : 'CLOUD'}
                            </Badge>
                          )}
                        </span>
                        {isSelected && (
                          <Check className="size-3.5 text-[var(--spa-emerald)] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </ScrollArea>
            </PopoverContent>
          </Popover>

          {/* Global Variable & Config Reference (?) */}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Variable & Config Reference"
                  onClick={() => openConfigHelp('all')}
                  className="size-8 inline-flex items-center justify-center spa-chamfer-sm border bg-[rgba(8,12,22,0.86)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:bg-[var(--spa-cyan-dim)] hover:text-[var(--spa-cyan)] spa-snap cursor-pointer"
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
                <button
                  type="button"
                  aria-label="Log Out"
                  onClick={onLogout}
                  className="size-8 inline-flex items-center justify-center spa-chamfer-sm border bg-[rgba(8,12,22,0.86)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-magenta)] hover:bg-[var(--spa-magenta-dim)] hover:text-[#ff85bb] spa-snap cursor-pointer"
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
