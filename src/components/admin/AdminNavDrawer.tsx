// src/components/admin/AdminNavDrawer.tsx
// Unified Hamburger Navigation Drawer & Slim Bulkhead Breadcrumb Bar for SPAAdminDashboard.
// Consolidates top-level sections and nested sub-tabs into a single collapsible submenu tree.
import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  Gamepad2,
  GitBranch,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Menu,
  Mic,
  Music,
  Orbit,
  Package,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Shield,
  ShoppingBag,
  SlidersHorizontal,
  Swords,
  UserPlus,
  UserSquare2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type { AdminConfigTab } from '../../constants/variableDocs';
import { useShellStore } from '../../config/shellStore';
import type { NarrativeAssetCategory } from '../../services/campaignAdminService';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ChamferButton, TacticalKeycap } from '@/components/ui/tactical';

export type SPAAdminTab =
  | Exclude<AdminConfigTab, 'game-modes'>
  | 'media'
  | 'store'
  | 'login-spread'
  | 'ui-kits';
export type ArenaConfigSubTab = 'rulesets' | 'modes';
export type LoreAISubTab = 'commanders' | 'pilots' | 'lore';
export type PilotCreatorSubTab = 'editor' | 'evo' | 'packs' | 'catalog';

export interface AdminNavRoute {
  tab: SPAAdminTab;
  arenaConfigSubTab: ArenaConfigSubTab;
  loreSubTab: LoreAISubTab;
  pilotSubTab: PilotCreatorSubTab;
  mediaCategory: NarrativeAssetCategory;
}

const ARENA_SUB_LABELS: Record<ArenaConfigSubTab, string> = {
  rulesets: 'Global Rulesets',
  modes: 'Game Modes',
};

const LORE_SUB_LABELS: Record<LoreAISubTab, string> = {
  commanders: 'AI Naval Commanders',
  pilots: 'Pilot Library & Creator',
  lore: 'Canon Lore Hierarchy',
};

const PILOT_SUB_LABELS: Record<PilotCreatorSubTab, string> = {
  editor: 'Pilot Studio',
  evo: 'Evo Trees',
  packs: 'Requisition Packs',
  catalog: 'Ranks & Catalogs',
};

const MEDIA_CAT_LABELS: Record<NarrativeAssetCategory, string> = {
  music: 'Music (BGM)',
  sfx: 'Sound Effects',
  voice: 'Voice Clips',
  portrait: 'Portraits',
  backdrop: 'Backdrops',
};

const TOP_TAB_META: Record<
  SPAAdminTab,
  { label: string; accent: 'amber' | 'cyan'; icon: React.ReactNode }
> = {
  rulesets: {
    label: 'Rulesets & Tuning',
    accent: 'amber',
    icon: <SlidersHorizontal className="size-3.5" />,
  },
  resources: {
    label: 'Resources',
    accent: 'amber',
    icon: <Layers className="size-3.5" />,
  },
  units: {
    label: 'Units Roster',
    accent: 'amber',
    icon: <Shield className="size-3.5" />,
  },
  'spawn-pools': {
    label: 'Map Spawn Pools',
    accent: 'amber',
    icon: <Orbit className="size-3.5" />,
  },
  'lore-ai': {
    label: 'Lore, Pilots & AI',
    accent: 'amber',
    icon: <Crown className="size-3.5" />,
  },
  media: {
    label: 'Media Library',
    accent: 'cyan',
    icon: <Music className="size-3.5" />,
  },
  'login-spread': {
    label: 'Login Spread',
    accent: 'cyan',
    icon: <LayoutTemplate className="size-3.5" />,
  },
  'ui-kits': {
    label: 'UI Kits',
    accent: 'cyan',
    icon: <Palette className="size-3.5" />,
  },
  store: {
    label: 'Storefront & Promos',
    accent: 'amber',
    icon: <ShoppingBag className="size-3.5" />,
  },
};

export function getAdminBreadcrumb(route: AdminNavRoute): string[] {
  const top = TOP_TAB_META[route.tab].label;
  switch (route.tab) {
    case 'rulesets':
      return [top, ARENA_SUB_LABELS[route.arenaConfigSubTab]];
    case 'lore-ai':
      if (route.loreSubTab === 'pilots') {
        return [top, 'Pilot Creator', PILOT_SUB_LABELS[route.pilotSubTab]];
      }
      return [top, LORE_SUB_LABELS[route.loreSubTab]];
    case 'media':
      return [top, MEDIA_CAT_LABELS[route.mediaCategory]];
    default:
      return [top];
  }
}

export function getAdminSubmodeLabel(route: AdminNavRoute): string {
  const parts = getAdminBreadcrumb(route);
  if (parts.length === 1) return `Admin · ${parts[0]}`;
  return `Admin · ${parts[parts.length - 1]}`;
}

export interface AdminTopNavBarProps {
  route: AdminNavRoute;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  rightActions?: React.ReactNode;
}

export const AdminTopNavBar: React.FC<AdminTopNavBarProps> = ({
  route,
  drawerOpen,
  onToggleDrawer,
  rightActions,
}) => {
  const meta = TOP_TAB_META[route.tab];
  const crumbs = getAdminBreadcrumb(route);
  const isCyan = meta.accent === 'cyan';

  return (
    <div className="relative z-10 shrink-0 px-4 sm:px-5 py-1.5 spa-surface-bulkhead border-x-0 border-t-0 border-b border-[rgba(255,157,0,0.28)]">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Hamburger Trigger + Active Breadcrumb Trail */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onToggleDrawer}
            aria-expanded={drawerOpen}
            aria-controls="spa-admin-nav-drawer"
            aria-label={drawerOpen ? 'Close admin menu' : 'Open admin menu'}
            className={cn(
              'inline-flex items-center gap-2 h-8 px-2.5 spa-chamfer-sm border font-display text-[10px] font-bold uppercase tracking-[0.14em] spa-snap cursor-pointer shrink-0',
              drawerOpen
                ? 'bg-[rgba(255,157,0,0.2)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                : 'spa-surface-well border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] hover:border-[var(--spa-border-amber)] hover:text-[var(--spa-amber-hot)]'
            )}
          >
            {drawerOpen ? <X className="size-3.5" /> : <Menu className="size-3.5" />}
            <span>Menu</span>
          </button>

          <button
            type="button"
            onClick={onToggleDrawer}
            title="Click to switch admin section"
            className="group flex items-center gap-1.5 min-w-0 px-2 py-1 spa-chamfer-sm border border-transparent hover:border-[var(--spa-border-dim)] hover:bg-white/[0.04] spa-snap cursor-pointer text-left"
          >
            <span
              className={cn(
                'shrink-0',
                isCyan ? 'text-[var(--spa-cyan)]' : 'text-[var(--spa-amber-hot)]'
              )}
            >
              {meta.icon}
            </span>
            <ol className="flex items-center gap-1 min-w-0 font-display text-[11px] uppercase tracking-[0.1em]">
              {crumbs.map((crumb, idx) => {
                const isLast = idx === crumbs.length - 1;
                return (
                  <li key={`${crumb}-${idx}`} className="flex items-center gap-1 min-w-0">
                    {idx > 0 && (
                      <ChevronRight className="size-3 text-[var(--spa-text-muted)] shrink-0" />
                    )}
                    <span
                      className={cn(
                        'truncate',
                        isLast
                          ? cn(
                              'font-bold',
                              isCyan
                                ? 'text-[var(--spa-cyan)]'
                                : 'text-[var(--spa-amber-hot)]'
                            )
                          : 'text-[var(--spa-text-secondary)] font-semibold hidden sm:inline'
                      )}
                    >
                      {crumb}
                    </span>
                  </li>
                );
              })}
            </ol>
          </button>
        </div>

        {/* Right: Global Admin Utilities */}
        {rightActions && (
          <div className="flex items-center gap-2 shrink-0">{rightActions}</div>
        )}
      </div>
    </div>
  );
};

export interface AdminNavDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  route: AdminNavRoute;
  onSelectRoute: (patch: Partial<AdminNavRoute>) => void;
  activeRulesetName?: string;
  onOpenSearch?: () => void;
  onOpenFieldManual?: () => void;
  canOpenFieldManual?: boolean;
}

type ExpandableGroupKey = 'rulesets' | 'lore-ai' | 'lore-pilots' | 'media';

const MEDIA_ITEMS: ReadonlyArray<{
  id: NarrativeAssetCategory;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'music', label: 'Music (BGM)', icon: <Music className="size-3.5" /> },
  { id: 'sfx', label: 'Sound Effects', icon: <Volume2 className="size-3.5" /> },
  { id: 'voice', label: 'Voice Clips', icon: <Mic className="size-3.5" /> },
  { id: 'portrait', label: 'Portraits', icon: <UserSquare2 className="size-3.5" /> },
  { id: 'backdrop', label: 'Backdrops', icon: <ImageIcon className="size-3.5" /> },
];

const PILOT_ITEMS: ReadonlyArray<{
  id: PilotCreatorSubTab;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'editor', label: 'Pilot Studio', icon: <UserPlus className="size-3" /> },
  { id: 'evo', label: 'Evo Trees', icon: <GitBranch className="size-3" /> },
  { id: 'packs', label: 'Requisition Packs', icon: <Package className="size-3" /> },
  { id: 'catalog', label: 'Ranks & Catalogs', icon: <Layers className="size-3" /> },
];

export const AdminNavDrawer: React.FC<AdminNavDrawerProps> = ({
  open,
  onOpenChange,
  route,
  onSelectRoute,
  activeRulesetName,
  onOpenSearch,
  onOpenFieldManual,
  canOpenFieldManual = false,
}) => {
  const [expanded, setExpanded] = useState<Record<ExpandableGroupKey, boolean>>({
    rulesets: true,
    'lore-ai': false,
    'lore-pilots': false,
    media: false,
  });

  // Auto-expand the branch containing the current route whenever the drawer opens
  useEffect(() => {
    if (!open) return;
    setExpanded((prev) => ({
      ...prev,
      rulesets: prev.rulesets || route.tab === 'rulesets',
      'lore-ai': prev['lore-ai'] || route.tab === 'lore-ai',
      'lore-pilots':
        prev['lore-pilots'] || (route.tab === 'lore-ai' && route.loreSubTab === 'pilots'),
      media: prev.media || route.tab === 'media',
    }));
  }, [open, route.tab, route.loreSubTab]);

  // Close drawer on Escape key
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  if (!open) return null;

  const toggleGroup = (key: ExpandableGroupKey) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const navigate = (patch: Partial<AdminNavRoute>) => {
    onSelectRoute(patch);
    onOpenChange(false);
  };

  return (
    <div
      id="spa-admin-nav-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Navigation Menu"
      className="fixed inset-0 z-50 flex"
    >
      {/* Backdrop Scrim */}
      <div
        aria-hidden="true"
        onClick={() => onOpenChange(false)}
        className="fixed inset-0 bg-[rgba(3,5,10,0.82)]"
      />

      {/* Left Slide-Over Tactical Panel */}
      <aside className="relative z-10 flex flex-col w-[300px] sm:w-[324px] max-w-[88vw] h-full bg-[#0a0f1a]/98 border-r border-[rgba(255,157,0,0.38)] shadow-[16px_0_48px_rgba(0,0,0,0.85)] select-none">
        {/* Specular top hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none h-[2px] w-full bg-[linear-gradient(90deg,var(--spa-amber)_0%,var(--spa-cyan)_100%)] shrink-0"
        />

        {/* Drawer Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--spa-border-dim)] bg-[#0f1624]/90 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display text-xs font-bold uppercase tracking-[0.16em] text-[var(--spa-amber-hot)]">
              Admin Workbench
            </div>
            {activeRulesetName && (
              <div className="font-mono text-[10px] text-[var(--spa-emerald)] truncate mt-0.5">
                Active: {activeRulesetName}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close navigation drawer"
            className="size-7 inline-flex items-center justify-center spa-chamfer-sm border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-amber-hot)] hover:border-[var(--spa-border-amber)] spa-snap cursor-pointer shrink-0"
          >
            <X className="size-3.5" />
          </button>
        </div>

        {/* Navigation Tree */}
        <ScrollArea className="flex-1 min-h-0">
          <nav aria-label="Admin sections" className="p-3 flex flex-col gap-1">
            {/* 1. RULESETS & TUNING (Submenu) */}
            <div>
              <button
                type="button"
                onClick={() => toggleGroup('rulesets')}
                aria-expanded={expanded.rulesets}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border text-left spa-snap cursor-pointer',
                  route.tab === 'rulesets'
                    ? 'bg-[rgba(255,157,0,0.12)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                    : 'border-transparent text-[var(--spa-text-primary)] hover:bg-white/[0.04] hover:border-[var(--spa-border-dim)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <SlidersHorizontal className="size-3.5 shrink-0 text-[var(--spa-amber-hot)]" />
                  <span className="font-display text-[11px] font-bold uppercase tracking-[0.11em] truncate">
                    Rulesets &amp; Tuning
                  </span>
                </span>
                {expanded.rulesets ? (
                  <ChevronDown className="size-3.5 text-[var(--spa-text-muted)] shrink-0" />
                ) : (
                  <ChevronRight className="size-3.5 text-[var(--spa-text-muted)] shrink-0" />
                )}
              </button>

              {expanded.rulesets && (
                <div className="mt-1 ml-3.5 pl-2.5 border-l border-[var(--spa-border-dim)] flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      navigate({ tab: 'rulesets', arenaConfigSubTab: 'rulesets' })
                    }
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm text-left font-mono text-[11px] spa-snap cursor-pointer',
                      route.tab === 'rulesets' && route.arenaConfigSubTab === 'rulesets'
                        ? 'bg-amber-500/18 text-amber-200 border border-amber-400/50'
                        : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white hover:bg-white/[0.04]'
                    )}
                  >
                    <SlidersHorizontal className="size-3 shrink-0 opacity-80" />
                    <span className="truncate">Global Rulesets</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      navigate({ tab: 'rulesets', arenaConfigSubTab: 'modes' })
                    }
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm text-left font-mono text-[11px] spa-snap cursor-pointer',
                      route.tab === 'rulesets' && route.arenaConfigSubTab === 'modes'
                        ? 'bg-cyan-500/18 text-cyan-200 border border-cyan-400/50'
                        : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white hover:bg-white/[0.04]'
                    )}
                  >
                    <Gamepad2 className="size-3 shrink-0 opacity-80" />
                    <span className="truncate">Game Modes</span>
                  </button>
                </div>
              )}
            </div>

            {/* 2. RESOURCES (Direct) */}
            <button
              type="button"
              onClick={() => navigate({ tab: 'resources' })}
              className={cn(
                'w-full flex items-center gap-2 px-2.5 py-2 spa-chamfer-sm border text-left spa-snap cursor-pointer',
                route.tab === 'resources'
                  ? 'bg-[rgba(255,157,0,0.14)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                  : 'border-transparent text-[var(--spa-text-primary)] hover:bg-white/[0.04] hover:border-[var(--spa-border-dim)]'
              )}
            >
              <Layers className="size-3.5 shrink-0 text-[var(--spa-amber-hot)]" />
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.11em] truncate">
                Resources
              </span>
            </button>

            {/* 3. UNITS ROSTER (Direct) */}
            <button
              type="button"
              onClick={() => navigate({ tab: 'units' })}
              className={cn(
                'w-full flex items-center gap-2 px-2.5 py-2 spa-chamfer-sm border text-left spa-snap cursor-pointer',
                route.tab === 'units'
                  ? 'bg-[rgba(255,157,0,0.14)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                  : 'border-transparent text-[var(--spa-text-primary)] hover:bg-white/[0.04] hover:border-[var(--spa-border-dim)]'
              )}
            >
              <Shield className="size-3.5 shrink-0 text-[var(--spa-amber-hot)]" />
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.11em] truncate">
                Units Roster
              </span>
            </button>

            {/* 4. MAP SPAWN POOLS (Direct) */}
            <button
              type="button"
              onClick={() => navigate({ tab: 'spawn-pools' })}
              className={cn(
                'w-full flex items-center gap-2 px-2.5 py-2 spa-chamfer-sm border text-left spa-snap cursor-pointer',
                route.tab === 'spawn-pools'
                  ? 'bg-[rgba(255,157,0,0.14)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                  : 'border-transparent text-[var(--spa-text-primary)] hover:bg-white/[0.04] hover:border-[var(--spa-border-dim)]'
              )}
            >
              <Orbit className="size-3.5 shrink-0 text-[var(--spa-amber-hot)]" />
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.11em] truncate">
                Map Spawn Pools
              </span>
            </button>

            {/* 5. LORE, PILOTS & AI (Submenu with nested Pilot Creator items) */}
            <div>
              <button
                type="button"
                onClick={() => toggleGroup('lore-ai')}
                aria-expanded={expanded['lore-ai']}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border text-left spa-snap cursor-pointer',
                  route.tab === 'lore-ai'
                    ? 'bg-[rgba(255,157,0,0.12)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                    : 'border-transparent text-[var(--spa-text-primary)] hover:bg-white/[0.04] hover:border-[var(--spa-border-dim)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Crown className="size-3.5 shrink-0 text-[var(--spa-amber-hot)]" />
                  <span className="font-display text-[11px] font-bold uppercase tracking-[0.11em] truncate">
                    Lore, Pilots &amp; AI
                  </span>
                </span>
                {expanded['lore-ai'] ? (
                  <ChevronDown className="size-3.5 text-[var(--spa-text-muted)] shrink-0" />
                ) : (
                  <ChevronRight className="size-3.5 text-[var(--spa-text-muted)] shrink-0" />
                )}
              </button>

              {expanded['lore-ai'] && (
                <div className="mt-1 ml-3.5 pl-2.5 border-l border-[var(--spa-border-dim)] flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      navigate({ tab: 'lore-ai', loreSubTab: 'commanders' })
                    }
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm text-left font-mono text-[11px] spa-snap cursor-pointer',
                      route.tab === 'lore-ai' && route.loreSubTab === 'commanders'
                        ? 'bg-cyan-500/18 text-cyan-200 border border-cyan-400/50'
                        : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white hover:bg-white/[0.04]'
                    )}
                  >
                    <Swords className="size-3 shrink-0 opacity-80" />
                    <span className="truncate">AI Naval Commanders</span>
                  </button>

                  {/* Nested Pilot Library & Creator subgroup */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleGroup('lore-pilots')}
                      aria-expanded={expanded['lore-pilots']}
                      className={cn(
                        'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 spa-chamfer-sm text-left font-mono text-[11px] spa-snap cursor-pointer',
                        route.tab === 'lore-ai' && route.loreSubTab === 'pilots'
                          ? 'bg-emerald-500/14 text-emerald-200 border border-emerald-400/40'
                          : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white hover:bg-white/[0.04]'
                      )}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Users className="size-3 shrink-0 opacity-80" />
                        <span className="truncate">Pilot Library &amp; Creator</span>
                      </span>
                      {expanded['lore-pilots'] ? (
                        <ChevronDown className="size-3 text-[var(--spa-text-muted)] shrink-0" />
                      ) : (
                        <ChevronRight className="size-3 text-[var(--spa-text-muted)] shrink-0" />
                      )}
                    </button>

                    {expanded['lore-pilots'] && (
                      <div className="mt-0.5 ml-3 pl-2.5 border-l border-[var(--spa-border-dim)] flex flex-col gap-0.5">
                        {PILOT_ITEMS.map((item) => {
                          const active =
                            route.tab === 'lore-ai' &&
                            route.loreSubTab === 'pilots' &&
                            route.pilotSubTab === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() =>
                                navigate({
                                  tab: 'lore-ai',
                                  loreSubTab: 'pilots',
                                  pilotSubTab: item.id,
                                })
                              }
                              className={cn(
                                'w-full flex items-center gap-2 px-2 py-1 spa-chamfer-sm text-left font-mono text-[10.5px] spa-snap cursor-pointer',
                                active
                                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/55'
                                  : 'border border-transparent text-[var(--spa-text-muted)] hover:text-slate-100 hover:bg-white/[0.04]'
                              )}
                            >
                              {item.icon}
                              <span className="truncate">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate({ tab: 'lore-ai', loreSubTab: 'lore' })}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm text-left font-mono text-[11px] spa-snap cursor-pointer',
                      route.tab === 'lore-ai' && route.loreSubTab === 'lore'
                        ? 'bg-amber-500/18 text-amber-200 border border-amber-400/50'
                        : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white hover:bg-white/[0.04]'
                    )}
                  >
                    <Crown className="size-3 shrink-0 opacity-80" />
                    <span className="truncate">Canon Lore Hierarchy</span>
                  </button>
                </div>
              )}
            </div>

            {/* 6. MEDIA LIBRARY (Submenu) */}
            <div className="pt-1 mt-1 border-t border-[var(--spa-border-dim)]/60">
              <button
                type="button"
                onClick={() => toggleGroup('media')}
                aria-expanded={expanded.media}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border text-left spa-snap cursor-pointer',
                  route.tab === 'media'
                    ? 'bg-[rgba(0,229,255,0.12)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]'
                    : 'border-transparent text-[var(--spa-text-primary)] hover:bg-white/[0.04] hover:border-[var(--spa-border-dim)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Music className="size-3.5 shrink-0 text-[var(--spa-cyan)]" />
                  <span className="font-display text-[11px] font-bold uppercase tracking-[0.11em] truncate">
                    Media Library
                  </span>
                </span>
                {expanded.media ? (
                  <ChevronDown className="size-3.5 text-[var(--spa-text-muted)] shrink-0" />
                ) : (
                  <ChevronRight className="size-3.5 text-[var(--spa-text-muted)] shrink-0" />
                )}
              </button>

              {expanded.media && (
                <div className="mt-1 ml-3.5 pl-2.5 border-l border-[var(--spa-border-dim)] flex flex-col gap-0.5">
                  {MEDIA_ITEMS.map((item) => {
                    const active =
                      route.tab === 'media' && route.mediaCategory === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          navigate({ tab: 'media', mediaCategory: item.id })
                        }
                        className={cn(
                          'w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm text-left font-mono text-[11px] spa-snap cursor-pointer',
                          active
                            ? 'bg-[rgba(0,229,255,0.16)] text-[var(--spa-cyan)] border border-[var(--spa-border-cyan)]'
                            : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white hover:bg-white/[0.04]'
                        )}
                      >
                        <span className="shrink-0 opacity-85">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 7. LOGIN SPREAD */}
            <div className="pt-1 mt-1 border-t border-[var(--spa-border-dim)]/60">
              <button
                type="button"
                onClick={() => navigate({ tab: 'login-spread' })}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border text-left spa-snap cursor-pointer',
                  route.tab === 'login-spread'
                    ? 'bg-[rgba(0,229,255,0.14)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]'
                    : 'border-transparent text-[var(--spa-text-primary)] hover:bg-white/[0.04] hover:border-[var(--spa-border-dim)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <LayoutTemplate className="size-3.5 shrink-0 text-[var(--spa-cyan)]" />
                  <span className="font-display text-[11px] font-bold uppercase tracking-[0.11em] truncate">
                    Login Spread
                  </span>
                </span>
              </button>
            </div>

            {/* 7B. MODULAR UI KITS */}
            <div className="pt-1 mt-1 border-t border-[var(--spa-border-dim)]/60">
              <button
                type="button"
                onClick={() => navigate({ tab: 'ui-kits' })}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border text-left spa-snap cursor-pointer',
                  route.tab === 'ui-kits'
                    ? 'bg-[rgba(0,229,255,0.14)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]'
                    : 'border-transparent text-[var(--spa-text-primary)] hover:bg-white/[0.04] hover:border-[var(--spa-border-dim)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Palette className="size-3.5 shrink-0 text-[var(--spa-cyan)]" />
                  <span className="font-display text-[11px] font-bold uppercase tracking-[0.11em] truncate">
                    UI Kits
                  </span>
                </span>
              </button>
            </div>

            {/* 8. STOREFRONT & PROMOS */}
            <div className="pt-1 mt-1 border-t border-[var(--spa-border-dim)]/60">
              <button
                type="button"
                onClick={() => navigate({ tab: 'store' })}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border text-left spa-snap cursor-pointer',
                  route.tab === 'store'
                    ? 'bg-[rgba(255,157,0,0.14)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                    : 'border-transparent text-[var(--spa-text-primary)] hover:bg-white/[0.04] hover:border-[var(--spa-border-dim)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <ShoppingBag className="size-3.5 shrink-0 text-[var(--spa-amber)]" />
                  <span className="font-display text-[11px] font-bold uppercase tracking-[0.11em] truncate">
                    Storefront &amp; Promos
                  </span>
                </span>
              </button>
            </div>
          </nav>
        </ScrollArea>

        {/* Drawer Footer Utilities */}
        {(onOpenSearch || onOpenFieldManual) && (
          <div className="shrink-0 p-3 border-t border-[var(--spa-border-dim)] bg-[#070b14]/90 flex flex-col gap-1.5">
            {onOpenSearch && (
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                onClick={() => {
                  onOpenChange(false);
                  onOpenSearch();
                }}
                className="w-full h-7 justify-between"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Search className="size-3 text-[var(--spa-amber-hot)]" />
                  <span>Search All Config</span>
                </span>
                <TacticalKeycap hotkey="Ctrl+K" size="xs" />
              </ChamferButton>
            )}
            {onOpenFieldManual && (
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                disabled={!canOpenFieldManual}
                onClick={() => {
                  onOpenChange(false);
                  onOpenFieldManual();
                }}
                className="w-full h-7 justify-start"
              >
                <BookOpen className="size-3 text-[var(--spa-cyan)]" />
                <span>Field Manual Preview</span>
              </ChamferButton>
            )}
          </div>
        )}
      </aside>
    </div>
  );
};

export interface AdminEngineeringRailProps {
  expanded: boolean;
  onToggleExpanded: () => void;
  route: AdminNavRoute;
  onSelectRoute: (patch: Partial<AdminNavRoute>) => void;
  dirtyWorkspaceIds?: ReadonlySet<string>;
}

interface RailWorkspaceItem {
  id: string;
  label: string;
  shortTitle: string;
  icon: React.ReactNode;
  accent: 'amber' | 'cyan';
  isActive: (route: AdminNavRoute) => boolean;
  patch: Partial<AdminNavRoute>;
}

interface RailBayGroup {
  id: string;
  title: string;
  items: RailWorkspaceItem[];
}

const RAIL_BAYS: readonly RailBayGroup[] = [
  {
    id: 'core-laws',
    title: 'Core Laws',
    items: [
      {
        id: 'rulesets',
        label: 'Global Rulesets',
        shortTitle: 'Global Rulesets',
        icon: <SlidersHorizontal className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'rulesets' && r.arenaConfigSubTab === 'rulesets',
        patch: { tab: 'rulesets', arenaConfigSubTab: 'rulesets' },
      },
      {
        id: 'modes',
        label: 'Game Modes',
        shortTitle: 'Game Modes',
        icon: <Gamepad2 className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'rulesets' && r.arenaConfigSubTab === 'modes',
        patch: { tab: 'rulesets', arenaConfigSubTab: 'modes' },
      },
    ],
  },
  {
    id: 'fleet-economy',
    title: 'Fleet & Economy',
    items: [
      {
        id: 'units',
        label: 'Units Roster',
        shortTitle: 'Units Roster',
        icon: <Shield className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'units',
        patch: { tab: 'units' },
      },
      {
        id: 'resources',
        label: 'Resources',
        shortTitle: 'Resources',
        icon: <Layers className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'resources',
        patch: { tab: 'resources' },
      },
      {
        id: 'spawn-pools',
        label: 'Map Spawn Pools',
        shortTitle: 'Map Spawn Pools',
        icon: <Orbit className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'spawn-pools',
        patch: { tab: 'spawn-pools' },
      },
    ],
  },
  {
    id: 'command-lore',
    title: 'Command & Lore',
    items: [
      {
        id: 'commanders',
        label: 'AI Naval Commanders',
        shortTitle: 'AI Commanders',
        icon: <Swords className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'lore-ai' && r.loreSubTab === 'commanders',
        patch: { tab: 'lore-ai', loreSubTab: 'commanders' },
      },
      {
        id: 'pilot-editor',
        label: 'Pilot Studio',
        shortTitle: 'Pilot Studio',
        icon: <UserPlus className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'lore-ai' && r.loreSubTab === 'pilots' && r.pilotSubTab === 'editor',
        patch: { tab: 'lore-ai', loreSubTab: 'pilots', pilotSubTab: 'editor' },
      },
      {
        id: 'pilot-evo',
        label: 'Evo Trees',
        shortTitle: 'Evo Trees',
        icon: <GitBranch className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'lore-ai' && r.loreSubTab === 'pilots' && r.pilotSubTab === 'evo',
        patch: { tab: 'lore-ai', loreSubTab: 'pilots', pilotSubTab: 'evo' },
      },
      {
        id: 'pilot-packs',
        label: 'Requisition Packs',
        shortTitle: 'Requisition Packs',
        icon: <Package className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'lore-ai' && r.loreSubTab === 'pilots' && r.pilotSubTab === 'packs',
        patch: { tab: 'lore-ai', loreSubTab: 'pilots', pilotSubTab: 'packs' },
      },
      {
        id: 'pilot-catalog',
        label: 'Ranks & Catalogs',
        shortTitle: 'Ranks & Catalogs',
        icon: <Users className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'lore-ai' && r.loreSubTab === 'pilots' && r.pilotSubTab === 'catalog',
        patch: { tab: 'lore-ai', loreSubTab: 'pilots', pilotSubTab: 'catalog' },
      },
      {
        id: 'lore-hierarchy',
        label: 'Canon Lore Hierarchy',
        shortTitle: 'Canon Lore',
        icon: <Crown className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'lore-ai' && r.loreSubTab === 'lore',
        patch: { tab: 'lore-ai', loreSubTab: 'lore' },
      },
    ],
  },
  {
    id: 'commerce',
    title: 'Commerce',
    items: [
      {
        id: 'store',
        label: 'Storefront & Promos',
        shortTitle: 'Storefront',
        icon: <ShoppingBag className="size-4" />,
        accent: 'amber',
        isActive: (r) => r.tab === 'store',
        patch: { tab: 'store' },
      },
    ],
  },
  {
    id: 'media-library',
    title: 'Media Library',
    items: [
      {
        id: 'media-music',
        label: 'Music (BGM)',
        shortTitle: 'Music',
        icon: <Music className="size-4" />,
        accent: 'cyan',
        isActive: (r) => r.tab === 'media' && r.mediaCategory === 'music',
        patch: { tab: 'media', mediaCategory: 'music' },
      },
      {
        id: 'media-sfx',
        label: 'Sound Effects',
        shortTitle: 'SFX',
        icon: <Volume2 className="size-4" />,
        accent: 'cyan',
        isActive: (r) => r.tab === 'media' && r.mediaCategory === 'sfx',
        patch: { tab: 'media', mediaCategory: 'sfx' },
      },
      {
        id: 'media-voice',
        label: 'Voice Clips',
        shortTitle: 'Voice',
        icon: <Mic className="size-4" />,
        accent: 'cyan',
        isActive: (r) => r.tab === 'media' && r.mediaCategory === 'voice',
        patch: { tab: 'media', mediaCategory: 'voice' },
      },
      {
        id: 'media-portrait',
        label: 'Portraits',
        shortTitle: 'Portraits',
        icon: <UserSquare2 className="size-4" />,
        accent: 'cyan',
        isActive: (r) => r.tab === 'media' && r.mediaCategory === 'portrait',
        patch: { tab: 'media', mediaCategory: 'portrait' },
      },
      {
        id: 'media-backdrop',
        label: 'Backdrops',
        shortTitle: 'Backdrops',
        icon: <ImageIcon className="size-4" />,
        accent: 'cyan',
        isActive: (r) => r.tab === 'media' && r.mediaCategory === 'backdrop',
        patch: { tab: 'media', mediaCategory: 'backdrop' },
      },
      {
        id: 'login-spread',
        label: 'Login Spread',
        shortTitle: 'Login Spread',
        icon: <LayoutTemplate className="size-4" />,
        accent: 'cyan',
        isActive: (r) => r.tab === 'login-spread',
        patch: { tab: 'login-spread' },
      },
      {
        id: 'ui-kits',
        label: 'UI Kits',
        shortTitle: 'UI Kits',
        icon: <Palette className="size-4" />,
        accent: 'cyan',
        isActive: (r) => r.tab === 'ui-kits',
        patch: { tab: 'ui-kits' },
      },
    ],
  },
];

/**
 * Docked 52px collapsible Engineering Rail for SPAAdminDashboard (expands to 268px grouped tree).
 * Replaces the blocking slide-over drawer on desktop viewports while preserving mobile drawer fallback.
 */
export const AdminEngineeringRail: React.FC<AdminEngineeringRailProps> = ({
  expanded,
  onToggleExpanded,
  route,
  onSelectRoute,
  dirtyWorkspaceIds,
}) => {
  const dirtyWorkspaces = useShellStore((s) => s.dirtyWorkspaces);

  const isItemDirty = (itemId: string): boolean =>
    Boolean(dirtyWorkspaceIds?.has(itemId) || (dirtyWorkspaces[itemId] ?? 0) > 0);

  return (
    <TooltipProvider delay={120}>
      <aside
        aria-label="SPA Admin Engineering Rail"
        className={cn(
          'hidden md:flex flex-col shrink-0 h-full bg-[var(--spa-bg-obsidian)] border-r-2 border-[var(--spa-border-dim)] select-none z-20 transition-[width] duration-75 ease-linear',
          expanded ? 'w-[260px]' : 'w-[52px]'
        )}
      >
        {/* Rail Header / Collapse Toggle */}
        <div
          className={cn(
            'shrink-0 h-9 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex items-center',
            expanded ? 'justify-between px-3' : 'justify-center px-1'
          )}
        >
          {expanded && (
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-amber-hot)] truncate">
              [ENGINEERING BAYS]
            </span>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onToggleExpanded}
                  aria-label={expanded ? 'Collapse Engineering Rail' : 'Expand Engineering Rail'}
                  className="size-7 inline-flex items-center justify-center rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-amber)] hover:text-[var(--spa-amber-hot)] spa-snap cursor-pointer"
                />
              }
            >
              {expanded ? (
                <PanelLeftClose className="size-3.5" />
              ) : (
                <PanelLeftOpen className="size-3.5" />
              )}
            </TooltipTrigger>
            <TooltipContent
              side="right"
              className="z-[110] rounded-none border-2 border-[var(--spa-border-bright)] bg-[var(--spa-surface-bulkhead)] shadow-[3px_3px_0px_#000000] font-mono text-[10px] font-bold uppercase"
            >
              {expanded ? 'Collapse Rail (52px)' : 'Expand Rail (260px)'}
            </TooltipContent>
          </Tooltip>
        </div>

        {/* Grouped 5-Bay Workspace Tree */}
        <ScrollArea className="flex-1 min-h-0">
          <nav className={cn('flex flex-col gap-2 py-2', expanded ? 'px-2' : 'px-1.5')}>
            {RAIL_BAYS.map((bay, bayIdx) => {
              const bayDirty = bay.items.some((it) => isItemDirty(it.id));
              return (
                <div key={bay.id} className="flex flex-col gap-0.5">
                  {expanded ? (
                    <div className="px-2 pt-1 pb-0.5 flex items-center justify-between gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
                      <span>[{bay.title}]</span>
                      {bayDirty && (
                        <span
                          aria-label={`${bay.title} has unsaved changes`}
                          className="size-1.5 rounded-none bg-[var(--spa-amber)] shrink-0"
                        />
                      )}
                    </div>
                  ) : (
                    bayIdx > 0 && (
                      <div className="relative flex items-center justify-center my-1 mx-1">
                        <div className="w-full h-[2px] bg-[var(--spa-border-dim)]" />
                        {bayDirty && (
                          <span
                            aria-label={`${bay.title} has unsaved changes`}
                            className="absolute size-1.5 rounded-none bg-[var(--spa-amber)]"
                          />
                        )}
                      </div>
                    )
                  )}

                  {bay.items.map((item) => {
                    const active = item.isActive(route);
                    const dirty = isItemDirty(item.id);
                    const activeStyles =
                      item.accent === 'cyan'
                        ? 'bg-[var(--spa-cyan)] border-[var(--spa-cyan)] text-[#06070a]'
                        : 'bg-[var(--spa-amber)] border-[var(--spa-amber)] text-[#06070a]';

                    const buttonEl = (
                      <button
                        type="button"
                        aria-label={item.label}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => onSelectRoute(item.patch)}
                        className={cn(
                          'relative flex items-center rounded-none border-2 spa-snap cursor-pointer',
                          expanded
                            ? 'h-8 px-2.5 gap-2.5 text-left w-full'
                            : 'h-8 w-9 mx-auto justify-center',
                          active
                            ? activeStyles
                            : 'border-transparent bg-transparent text-[var(--spa-text-secondary)] hover:bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-dim)] hover:text-[var(--spa-text-primary)]'
                        )}
                      >
                        <span className="shrink-0">{item.icon}</span>
                        {expanded && (
                          <span
                            className={cn(
                              'font-mono text-[11px] truncate',
                              active ? 'font-bold' : 'font-semibold'
                            )}
                          >
                            {item.label}
                          </span>
                        )}
                        {dirty && (
                          <span
                            aria-label="Unsaved changes"
                            className={cn(
                              'size-1.5 rounded-none shrink-0',
                              expanded ? 'ml-auto' : 'absolute top-1 right-1',
                              active ? 'bg-[#06070a]' : 'bg-[var(--spa-amber)]'
                            )}
                          />
                        )}
                      </button>
                    );

                    if (expanded) {
                      return <React.Fragment key={item.id}>{buttonEl}</React.Fragment>;
                    }

                    return (
                      <Tooltip key={item.id}>
                        <TooltipTrigger render={buttonEl} />
                        <TooltipContent
                          side="right"
                          className="z-[110] rounded-none border-2 border-[var(--spa-border-bright)] bg-[var(--spa-surface-bulkhead)] shadow-[3px_3px_0px_#000000] font-mono text-[10px] font-bold uppercase flex items-center gap-1.5"
                        >
                          <span>{item.label}</span>
                          {dirty && (
                            <span className="px-1 bg-[var(--spa-amber)] text-[#06070a] text-[9px]">
                              UNSAVED
                            </span>
                          )}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </ScrollArea>

        {/* Bottom Collapse Hint */}
        {expanded && (
          <div className="shrink-0 px-3 py-1.5 border-t-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex items-center justify-between text-[9px] font-mono text-[var(--spa-text-muted)]">
            <span>[15 WORKSPACES · 5 BAYS]</span>
            <ChevronLeft className="size-3" />
          </div>
        )}
      </aside>
    </TooltipProvider>
  );
};
