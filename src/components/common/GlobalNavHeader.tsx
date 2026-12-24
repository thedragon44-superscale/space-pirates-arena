// src/components/common/GlobalNavHeader.tsx
// Unified fixed-height (48px) inside-the-cockpit command strip shared across all non-match viewports.
// Consolidates primary navigation into 4 chamfered canopy tabs (PLAY, FLEET, ARMORY, COMMS)
// plus the role/build-flag gated Deck Ops Engineering Bay switcher.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Crosshair,
  Crown,
  HelpCircle,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Music,
  ShoppingBag,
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
import { useStoreCartStore } from '../../config/storeCartStore';
import { useCommsBadgeStore } from '../../services/commsService';
import { formatSpaceBucks } from '../../services/storeService';
import spaIcon from '../../assets/spa_icon_128.png';
import {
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
import { DeckOpsSwitcher, type DeckOpsSuiteId } from './DeckOpsSwitcher';
import { useVariableInfoStore } from './VariableInfoModal';
import {
  getFullscreenState,
  subscribeFullscreenChange,
  toggleFullscreen,
} from '../../utils/fullscreen';

export type GlobalNavMode = 'play' | 'fleet' | 'armory' | null;

export interface GlobalNavHeaderProps {
  player: PlayerSession;
  activeMode: GlobalNavMode;
  commsDrawerOpen: boolean;
  submodeTag: string | null;
  activeDeckOpsSuite: DeckOpsSuiteId | null;
  onNavigateHome: () => void;
  onSelectPlay: () => void;
  onSelectFleet: () => void;
  onSelectArmory: () => void;
  onOpenWallet: () => void;
  onToggleComms: () => void;
  onSelectDeckOpsSuite: (suite: DeckOpsSuiteId) => void;
  onLogout: () => void;
}

export const GlobalNavHeader: React.FC<GlobalNavHeaderProps> = ({
  player,
  activeMode,
  commsDrawerOpen,
  submodeTag,
  activeDeckOpsSuite,
  onNavigateHome,
  onSelectPlay,
  onSelectFleet,
  onSelectArmory,
  onOpenWallet,
  onToggleComms,
  onSelectDeckOpsSuite,
  onLogout,
}) => {
  const openConfigHelp = useVariableInfoStore((s) => s.openSearch);
  const menuBgmTrack = useSettingsStore((s) => s.menuBgmTrack) || BGM_TRACK_NONE;
  const setSetting = useSettingsStore((s) => s.setSetting);
  const balanceCents = useStoreCartStore((s) => s.balanceCents);
  const cartCount = useStoreCartStore((s) => s.items.reduce((sum, x) => sum + x.quantity, 0));
  const unopenedPacksCount = useStoreCartStore((s) => s.unopenedPacksCount);
  const commsUnread = useCommsBadgeStore((s) => s.unreadCount);
  const isAdmin = isHouseAdminRole(player.role);

  const bgmVersion = useBgmCatalogVersion();
  const menuBgmOptions = useMemo(
    () => getBgmOptionsWithFallback(menuBgmTrack, true),
    [menuBgmTrack, bgmVersion]
  );
  const menuBgmActive = menuBgmTrack !== BGM_TRACK_NONE;
  const menuBgmLabel = getBgmTrackLabel(menuBgmTrack, BGM_TRACK_NONE);

  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    let mounted = true;
    getFullscreenState().then((full) => {
      if (mounted) setIsFullscreen(full);
    });
    const unsubscribe = subscribeFullscreenChange(setIsFullscreen);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const handleToggleFullscreen = async () => {
    const next = await toggleFullscreen();
    setIsFullscreen(next);
  };

  return (
    <TooltipProvider delay={150}>
      <header className="relative z-30 h-12 shrink-0 spa-surface-bulkhead border-x-0 border-t-0 border-b border-[rgba(0,229,255,0.26)] px-3 sm:px-4 flex items-center justify-between gap-3 select-none">
        {/* Specular top-edge cyan -> magenta -> amber tactical hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-[linear-gradient(90deg,rgba(0,229,255,0.58)_0%,rgba(255,42,133,0.38)_52%,rgba(255,157,0,0.58)_100%)]"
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
              Return to Command Bridge (PLAY Hub)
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

        {/* Center Zone: 4 Interlocking Chamfered Canopy Tabs (PLAY, FLEET, ARMORY, COMMS) */}
        <nav
          aria-label="Primary Cockpit Navigation"
          className="flex items-end gap-1 h-full pt-1.5 shrink-0"
        >
          {/* 1. PLAY (Cyan) */}
          <button
            type="button"
            onClick={onSelectPlay}
            aria-current={activeMode === 'play' && !commsDrawerOpen ? 'page' : undefined}
            className={cn(
              'relative h-full px-3.5 sm:px-5 inline-flex items-center gap-1.5 spa-chamfer-tab font-display text-[11px] font-bold uppercase tracking-[0.14em] spa-snap cursor-pointer',
              activeMode === 'play'
                ? 'bg-[rgba(0,229,255,0.14)] text-[var(--spa-cyan)] border border-[var(--spa-border-cyan)] border-b-0'
                : 'bg-[rgba(5,8,15,0.72)] text-[var(--spa-text-secondary)] border border-[var(--spa-border-dim)] border-b-0 hover:text-[var(--spa-text-primary)] hover:bg-[rgba(16,23,38,0.92)]'
            )}
          >
            {activeMode === 'play' && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--spa-cyan)]"
              />
            )}
            <Crosshair className="size-3.5" />
            <span>Play</span>
          </button>

          {/* 2. FLEET (Amber) */}
          <button
            type="button"
            onClick={onSelectFleet}
            aria-current={activeMode === 'fleet' && !commsDrawerOpen ? 'page' : undefined}
            className={cn(
              'relative h-full px-3.5 sm:px-5 inline-flex items-center gap-1.5 spa-chamfer-tab font-display text-[11px] font-bold uppercase tracking-[0.14em] spa-snap cursor-pointer',
              activeMode === 'fleet'
                ? 'bg-[rgba(255,157,0,0.16)] text-[var(--spa-amber-hot)] border border-[var(--spa-border-amber)] border-b-0'
                : 'bg-[rgba(5,8,15,0.72)] text-[var(--spa-text-secondary)] border border-[var(--spa-border-dim)] border-b-0 hover:text-[var(--spa-text-primary)] hover:bg-[rgba(16,23,38,0.92)]'
            )}
          >
            {activeMode === 'fleet' && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--spa-amber)]"
              />
            )}
            <Users className="size-3.5" />
            <span>Fleet</span>
          </button>

          {/* 3. ARMORY (Amber) */}
          <button
            type="button"
            onClick={onSelectArmory}
            aria-current={activeMode === 'armory' && !commsDrawerOpen ? 'page' : undefined}
            className={cn(
              'relative h-full px-3.5 sm:px-5 inline-flex items-center gap-1.5 spa-chamfer-tab font-display text-[11px] font-bold uppercase tracking-[0.14em] spa-snap cursor-pointer',
              activeMode === 'armory'
                ? 'bg-[rgba(255,157,0,0.16)] text-[var(--spa-amber-hot)] border border-[var(--spa-border-amber)] border-b-0'
                : 'bg-[rgba(5,8,15,0.72)] text-[var(--spa-text-secondary)] border border-[var(--spa-border-dim)] border-b-0 hover:text-[var(--spa-text-primary)] hover:bg-[rgba(16,23,38,0.92)]'
            )}
          >
            {activeMode === 'armory' && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--spa-amber)]"
              />
            )}
            <ShoppingBag className="size-3.5" />
            <span>Armory</span>
            {cartCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0 rounded-full bg-[var(--spa-amber)] text-[#05070d] font-mono text-[9px] font-bold leading-4 spa-tabular">
                {cartCount}
              </span>
            )}
            {unopenedPacksCount > 0 && (
              <span
                title={`${unopenedPacksCount} unopened requisition pack${unopenedPacksCount === 1 ? '' : 's'}`}
                className="size-1.5 bg-[var(--spa-amber-hot)] shadow-[0_0_6px_var(--spa-amber)] shrink-0"
              />
            )}
          </button>

          {/* 4. COMMS (Emerald Tactical Modal Toggle) */}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onToggleComms}
                  aria-pressed={commsDrawerOpen}
                  className={cn(
                    'relative h-full px-3.5 sm:px-5 inline-flex items-center gap-1.5 spa-chamfer-tab font-display text-[11px] font-bold uppercase tracking-[0.14em] spa-snap cursor-pointer',
                    commsDrawerOpen
                      ? 'bg-[rgba(16,232,152,0.16)] text-[var(--spa-emerald)] border border-[var(--spa-border-emerald)] border-b-0'
                      : 'bg-[rgba(5,8,15,0.72)] text-[var(--spa-text-secondary)] border border-[var(--spa-border-dim)] border-b-0 hover:text-[var(--spa-text-primary)] hover:bg-[rgba(16,23,38,0.92)]'
                  )}
                />
              }
            >
              {commsDrawerOpen && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--spa-emerald)]"
                />
              )}
              <Lock className="size-3.5" />
              <span>Comms</span>
              {commsUnread > 0 && (
                <span className="ml-0.5 px-1.5 py-0 rounded-full bg-[var(--spa-emerald)] text-[#05070d] font-mono text-[9px] font-bold leading-4 spa-tabular">
                  {commsUnread}
                </span>
              )}
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Fleet Comms Terminal (Ctrl+K)
            </TooltipContent>
          </Tooltip>
        </nav>

        {/* Right Zone: Telemetry & Utility Cluster */}
        <div className="flex items-center justify-end gap-1.5 min-w-0 flex-1">
          {/* Space Bucks Wallet Pill */}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onOpenWallet}
                  className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[rgba(255,157,0,0.12)] hover:bg-[rgba(255,157,0,0.2)] text-[var(--spa-amber-hot)] font-mono text-[11px] font-bold spa-tabular spa-snap cursor-pointer shrink-0"
                />
              }
            >
              <Coins className="size-3.5 shrink-0" />
              <span>{formatSpaceBucks(balanceCents)}</span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Space Bucks Wallet — Open Top-Up &amp; Ledger
            </TooltipContent>
          </Tooltip>

          {/* Commander Identity Well */}
          <div className="hidden md:flex items-center gap-2 h-8 px-2.5 spa-surface-well spa-chamfer-sm max-w-[210px]">
            <span className="size-1.5 bg-[var(--spa-emerald)] shrink-0" />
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

          {/* Deck Ops Trigger (Wrench — strictly gated by dev/admin role & __ENABLE_ADMIN_TOOLS__) */}
          <DeckOpsSwitcher
            player={player}
            activeSuite={activeDeckOpsSuite}
            onSelectSuite={onSelectDeckOpsSuite}
          />

          {/* Menu BGM Popover */}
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
                          'size-8 inline-flex items-center justify-center spa-chamfer-sm border spa-snap cursor-pointer shrink-0',
                          menuBgmActive
                            ? 'bg-[rgba(16,232,152,0.16)] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] hover:brightness-110'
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
                            ? 'bg-[rgba(16,232,152,0.16)] border-[var(--spa-border-emerald)] text-white'
                            : 'spa-surface-well border-transparent hover:border-[var(--spa-border-bright)] text-[var(--spa-text-primary)]'
                        )}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {isSilent ? (
                            <VolumeX className="size-3 text-[var(--spa-text-muted)] shrink-0" />
                          ) : (
                            <span
                              className="size-1.5 shrink-0"
                              style={{ backgroundColor: opt.dotColor }}
                            />
                          )}
                          <span
                            className={cn(
                              'font-mono text-[11px] truncate',
                              isMissing && 'text-[var(--spa-danger)]'
                            )}
                          >
                            {opt.label}
                          </span>
                          {opt.source === 'remote' && (
                            <Badge
                              variant="outline"
                              className="h-3.5 rounded-none px-1 text-[8px] font-mono uppercase border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)] shrink-0"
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

          {/* Config Reference (?) */}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Variable & Config Reference"
                  onClick={() => openConfigHelp('all')}
                  className="size-8 inline-flex items-center justify-center spa-chamfer-sm border bg-[rgba(8,12,22,0.86)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:bg-[var(--spa-cyan-dim)] hover:text-[var(--spa-cyan)] spa-snap cursor-pointer shrink-0"
                />
              }
            >
              <HelpCircle className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Variable &amp; Config Reference
            </TooltipContent>
          </Tooltip>

          {/* Fullscreen Toggle */}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                  aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                  aria-pressed={isFullscreen}
                  className={cn(
                    'size-8 inline-flex items-center justify-center spa-chamfer-sm border spa-snap cursor-pointer shrink-0',
                    isFullscreen
                      ? 'bg-[rgba(0,229,255,0.16)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] hover:brightness-110'
                      : 'bg-[rgba(8,12,22,0.86)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:bg-[var(--spa-cyan-dim)] hover:text-[var(--spa-cyan)]'
                  )}
                />
              }
            >
              {isFullscreen ? (
                <Minimize2 className="size-3.5" />
              ) : (
                <Maximize2 className="size-3.5" />
              )}
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              {isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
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
                  className="size-8 inline-flex items-center justify-center spa-chamfer-sm border bg-[rgba(8,12,22,0.86)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-magenta)] hover:bg-[var(--spa-magenta-dim)] hover:text-[#ff85bb] spa-snap cursor-pointer shrink-0"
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
