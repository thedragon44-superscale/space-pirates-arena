// src/components/common/GlobalNavHeader.tsx
// Unified fixed-height (48px) inside-the-cockpit command strip shared across all non-match viewports.
// Consolidates primary navigation into 4 chamfered canopy tabs (PLAY, FLEET, ARMORY, COMMS)
// plus the role/build-flag gated Deck Ops Engineering Bay switcher.
import React, { useMemo } from 'react';
import {
  BookOpen,
  Check,
  Crosshair,
  Crown,
  Lock,
  LogOut,
  Music,
  Settings,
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
import {
  SpaTitleLockup,
  getUnitDisplayRotationDeg,
  getUnitSpriteAssetUrl,
} from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { DeckOpsSwitcher, type DeckOpsSuiteId } from './DeckOpsSwitcher';

export type GlobalNavMode = 'play' | 'fleet' | 'armory' | null;

export interface GlobalNavHeaderProps {
  player: PlayerSession;
  activeMode: GlobalNavMode;
  commsDrawerOpen: boolean;
  fieldManualOpen?: boolean;
  submodeTag: string | null;
  activeDeckOpsSuite: DeckOpsSuiteId | null;
  onNavigateHome: () => void;
  onSelectPlay: () => void;
  onOpenPlayModal?: () => void;
  onSelectFleet: () => void;
  onSelectArmory: () => void;
  onToggleComms: () => void;
  onOpenFieldManual: () => void;
  onOpenClientSettings: () => void;
  onSelectDeckOpsSuite: (suite: DeckOpsSuiteId) => void;
  onLogout: () => void;
}

export const GlobalNavHeader: React.FC<GlobalNavHeaderProps> = ({
  player,
  activeMode,
  commsDrawerOpen,
  fieldManualOpen = false,
  submodeTag,
  activeDeckOpsSuite,
  onNavigateHome,
  onSelectPlay,
  onOpenPlayModal,
  onSelectFleet,
  onSelectArmory,
  onToggleComms,
  onOpenFieldManual,
  onOpenClientSettings,
  onSelectDeckOpsSuite,
  onLogout,
}) => {
  const menuBgmTrack = useSettingsStore((s) => s.menuBgmTrack) || BGM_TRACK_NONE;
  const setSetting = useSettingsStore((s) => s.setSetting);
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
  const gunshipUrl = getUnitSpriteAssetUrl('assault_gunship');
  const gunshipRot = getUnitDisplayRotationDeg('assault_gunship', -35);
  const isHomeRoute =
    activeMode === 'play' && !submodeTag && !activeDeckOpsSuite && !commsDrawerOpen;
  const playActive = activeMode === 'play' && !commsDrawerOpen;
  const fleetActive = activeMode === 'fleet' && !commsDrawerOpen;
  const armoryActive = activeMode === 'armory' && !commsDrawerOpen;
  const commsActive = commsDrawerOpen;

  return (
    <TooltipProvider delay={150}>
      <header className="relative z-30 h-12 shrink-0 bg-transparent px-4 sm:px-6 flex items-center justify-between gap-3 select-none overflow-hidden">
        {/* 3-slice bright white-leather armored top bulkhead rail */}
        <span aria-hidden="true" className="spa-rail-top-bg" />

        {/* Left Zone: Modular Home Bezel + Static Nameplate + Dynamic Submode Breadcrumb */}
        <div className="relative z-10 flex items-center gap-2.5 min-w-0 flex-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Return to Command Bridge (PLAY Hub)"
                  aria-current={isHomeRoute ? 'page' : undefined}
                  onClick={onNavigateHome}
                  className={cn(
                    'size-8 spa-icon-bezel-btn shrink-0 cursor-pointer border-0 outline-none group',
                    isHomeRoute && 'spa-icon-bezel-active-cyan'
                  )}
                />
              }
            >
              {gunshipUrl ? (
                <img
                  src={gunshipUrl}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  style={{ transform: `rotate(${gunshipRot}deg)` }}
                  className="relative z-[5] w-6 h-6 object-contain pointer-events-none select-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] spa-snap group-hover:scale-105 group-hover:brightness-115"
                />
              ) : (
                <Crosshair
                  aria-hidden="true"
                  className="relative z-[5] size-3.5 text-[var(--spa-cyan)] pointer-events-none spa-snap group-hover:scale-105 group-hover:brightness-115"
                />
              )}
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Return to Command Bridge (PLAY Hub)
            </TooltipContent>
          </Tooltip>

          <SpaTitleLockup
            mode="compact"
            showBadge={false}
            surface="light"
            className="hidden sm:inline-flex"
          />

          {submodeTag && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[var(--spa-ink-dark-muted)] font-mono text-xs font-bold select-none">/</span>
              <span className="relative h-6 px-3.5 inline-flex items-center text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-[var(--spa-cyan)] [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] truncate">
                <span aria-hidden="true" className="spa-nav-key-plate spa-nav-key-plate-sm" />
                <span className="relative z-10 truncate">{submodeTag}</span>
              </span>
            </div>
          )}
        </div>

        {/* Center Zone: 4 Standalone Hardware Keys Mounted Directly on White-Leather Header Bar */}
        <nav
          aria-label="Primary Cockpit Navigation"
          className="relative z-10 flex items-center justify-center gap-2 shrink-0"
        >
          {/* 1. PLAY (Cyan) */}
          <button
            type="button"
            onClick={onOpenPlayModal ?? onSelectPlay}
            aria-current={playActive ? 'page' : undefined}
            className={cn(
              'relative group/nav inline-flex items-center justify-center h-8 min-w-[100px] px-4 gap-1.5 border-0 bg-transparent outline-none cursor-pointer select-none spa-snap active:translate-y-[1px] font-sans text-[11px] uppercase tracking-[0.06em] leading-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
              playActive
                ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
                : 'font-bold text-[#f4f5f0] hover:text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]'
            )}
          >
            <span
              aria-hidden="true"
              className={playActive ? 'spa-nav-key-plate-active' : 'spa-nav-key-plate'}
            />
            {playActive && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 bottom-0.5 z-10 h-[2px] bg-[var(--spa-cyan)] shadow-[0_0_6px_var(--spa-cyan)]"
              />
            )}
            <Crosshair className="relative z-10 size-3.5 shrink-0" />
            <span className="relative z-10">Play</span>
          </button>

          {/* 2. FLEET (Amber) */}
          <button
            type="button"
            onClick={onSelectFleet}
            aria-current={fleetActive ? 'page' : undefined}
            className={cn(
              'relative group/nav inline-flex items-center justify-center h-8 min-w-[100px] px-4 gap-1.5 border-0 bg-transparent outline-none cursor-pointer select-none spa-snap active:translate-y-[1px] font-sans text-[11px] uppercase tracking-[0.06em] leading-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
              fleetActive
                ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
                : 'font-bold text-[#f4f5f0] hover:text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]'
            )}
          >
            <span
              aria-hidden="true"
              className={fleetActive ? 'spa-nav-key-plate-active' : 'spa-nav-key-plate'}
            />
            {fleetActive && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 bottom-0.5 z-10 h-[2px] bg-[var(--spa-amber)] shadow-[0_0_6px_var(--spa-amber)]"
              />
            )}
            <Users className="relative z-10 size-3.5 shrink-0" />
            <span className="relative z-10">Fleet</span>
          </button>

          {/* 3. ARMORY (Amber) */}
          <button
            type="button"
            onClick={onSelectArmory}
            aria-current={armoryActive ? 'page' : undefined}
            className={cn(
              'relative group/nav inline-flex items-center justify-center h-8 min-w-[100px] px-4 gap-1.5 border-0 bg-transparent outline-none cursor-pointer select-none spa-snap active:translate-y-[1px] font-sans text-[11px] uppercase tracking-[0.06em] leading-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
              armoryActive
                ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
                : 'font-bold text-[#f4f5f0] hover:text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]'
            )}
          >
            <span
              aria-hidden="true"
              className={armoryActive ? 'spa-nav-key-plate-active' : 'spa-nav-key-plate'}
            />
            {armoryActive && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 bottom-0.5 z-10 h-[2px] bg-[var(--spa-amber)] shadow-[0_0_6px_var(--spa-amber)]"
              />
            )}
            <ShoppingBag className="relative z-10 size-3.5 shrink-0" />
            <span className="relative z-10">Armory</span>
            {cartCount > 0 && (
              <span className="relative z-10 ml-0.5 px-1.5 py-0 rounded-full bg-[var(--spa-amber)] text-[#05070d] font-mono text-[9px] font-bold leading-4 spa-tabular [text-shadow:none]">
                {cartCount}
              </span>
            )}
            {unopenedPacksCount > 0 && (
              <span
                title={`${unopenedPacksCount} unopened requisition pack${unopenedPacksCount === 1 ? '' : 's'}`}
                className="relative z-10 size-1.5 bg-[var(--spa-amber-hot)] shadow-[0_0_6px_var(--spa-amber)] shrink-0"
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
                  aria-pressed={commsActive}
                  className={cn(
                    'relative group/nav inline-flex items-center justify-center h-8 min-w-[100px] px-4 gap-1.5 border-0 bg-transparent outline-none cursor-pointer select-none spa-snap active:translate-y-[1px] font-sans text-[11px] uppercase tracking-[0.06em] leading-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
                    commsActive
                      ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
                      : 'font-bold text-[#f4f5f0] hover:text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]'
                  )}
                />
              }
            >
              <span
                aria-hidden="true"
                className={commsActive ? 'spa-nav-key-plate-active' : 'spa-nav-key-plate'}
              />
              {commsActive && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-4 bottom-0.5 z-10 h-[2px] bg-[var(--spa-emerald)] shadow-[0_0_6px_var(--spa-emerald)]"
                />
              )}
              <Lock className="relative z-10 size-3.5 shrink-0" />
              <span className="relative z-10">Comms</span>
              {commsUnread > 0 && (
                <span className="relative z-10 ml-0.5 px-1.5 py-0 rounded-full bg-[var(--spa-emerald)] text-[#05070d] font-mono text-[9px] font-bold leading-4 spa-tabular [text-shadow:none]">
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
        <div className="relative z-10 flex items-center justify-end gap-1.5 min-w-0 flex-1">
          {/* Commander Identity Well — opens right-side Account & Client Settings Sidebar */}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Open Account and Graphics Settings"
                  onClick={onOpenClientSettings}
                  className="group/nav relative inline-flex items-center gap-2 h-8 px-4 max-w-[228px] border-0 bg-transparent outline-none spa-snap cursor-pointer shrink-0 active:translate-y-[1px] [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]"
                />
              }
            >
              <span aria-hidden="true" className="spa-nav-key-plate" />
              <span className="relative z-10 size-1.5 bg-[var(--spa-emerald)] shrink-0" />
              <span className="relative z-10 hidden md:inline text-[11px] font-mono font-semibold text-[#f4f5f0] truncate">
                {player.username}
              </span>
              {isAdmin && (
                <span className="relative z-10 hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm bg-[rgba(255,176,0,0.22)] text-[var(--spa-amber-hot)] font-display text-[9px] font-bold uppercase tracking-[0.12em] leading-none shrink-0">
                  <Crown className="size-2.5" />
                  <span>Admin</span>
                </span>
              )}
              <Settings className="relative z-10 size-3.5 text-[var(--spa-cyan)] shrink-0" />
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Account &amp; Graphics Settings (Per-Device)
            </TooltipContent>
          </Tooltip>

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
                          'size-8 spa-icon-bezel-btn cursor-pointer shrink-0',
                          menuBgmActive
                            ? 'spa-icon-bezel-active-emerald text-[var(--spa-emerald)]'
                            : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)]'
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

          {/* Arena Field Manual */}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Arena Field Manual"
                  aria-pressed={fieldManualOpen}
                  onClick={onOpenFieldManual}
                  className={cn(
                    'size-8 spa-icon-bezel-btn cursor-pointer shrink-0',
                    fieldManualOpen
                      ? 'spa-icon-bezel-active-cyan text-[var(--spa-cyan)]'
                      : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)]'
                  )}
                />
              }
            >
              <BookOpen className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Field Manual — Rules, Economy &amp; Roster
            </TooltipContent>
          </Tooltip>

          {/* Fullscreen Status (Read-Only) */}
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  aria-label="Fullscreen: Locked"
                  className="relative h-8 px-3.5 inline-flex items-center gap-1.5 text-[var(--spa-cyan)] font-mono text-[10px] font-semibold uppercase tracking-[0.1em] shrink-0 cursor-default [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]"
                />
              }
            >
              <span aria-hidden="true" className="spa-nav-key-plate" />
              <Lock className="relative z-10 size-3 shrink-0" />
              <span className="relative z-10 hidden xl:inline">Fullscreen: Locked</span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Fullscreen: Locked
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
                  className="size-8 spa-icon-bezel-btn spa-icon-bezel-hover-danger text-[var(--spa-text-secondary)] hover:text-[#ff85bb] cursor-pointer shrink-0"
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
