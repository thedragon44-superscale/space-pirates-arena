// src/components/common/DeckOpsSwitcher.tsx
// Role- and compile-time-gated Engineering Bay popover menu ("Deck Ops") inside GlobalNavHeader.
import React, { useState } from 'react';
import {
  Activity,
  Clapperboard,
  Crosshair,
  FolderKanban,
  HelpCircle,
  Shield,
  SlidersHorizontal,
  UserCog,
  Wrench,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import { useMediaLibraryStore } from '../../stores/useMediaLibraryStore';
import { useVariableInfoStore } from './VariableInfoModal';
import {
  isDevTesterOrAdminRole,
  isHouseAdminRole,
  isSuperAdminRole,
  type PlayerSession,
} from '../../services/walletService';

export type DeckOpsSuiteId =
  | 'spa-admin'
  | 'admin-practice-lab'
  | 'campaign-builder'
  | 'accounts-admin'
  | 'developer-settings';

export interface DeckOpsSwitcherProps {
  player: PlayerSession;
  activeSuite: DeckOpsSuiteId | null;
  onSelectSuite: (suite: DeckOpsSuiteId) => void;
}

export const DeckOpsSwitcher: React.FC<DeckOpsSwitcherProps> = ({
  player,
  activeSuite,
  onSelectSuite,
}) => {
  const [open, setOpen] = useState(false);
  const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
  const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);
  const mediaLibraryOpen = useMediaLibraryStore((s) => s.isOpen);
  const variableInfoOpen = useVariableInfoStore((s) => s.open);
  const openConfigHelp = useVariableInfoStore((s) => s.openSearch);

  const canAccessDev = isDevTesterOrAdminRole(player.role);
  const canAccessHouseAdmin = isHouseAdminRole(player.role);
  const canAccessSuperAdmin = isSuperAdminRole(player.role);

  // Strictly gated by compile-time __ENABLE_ADMIN_TOOLS__ and runtime dev/admin role
  if (!__ENABLE_ADMIN_TOOLS__ || !canAccessDev) {
    return null;
  }

  const hasActiveEngineeringView =
    activeSuite !== null || diagnosticsOpen || mediaLibraryOpen || variableInfoOpen;

  const handleSelect = (suite: DeckOpsSuiteId) => {
    setOpen(false);
    onSelectSuite(suite);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <button
                  type="button"
                  aria-label="Deck Ops — Engineering Bay Suites"
                  className={cn(
                    'group/btn relative h-8 px-3.5 inline-flex items-center gap-1.5 font-display text-[10px] font-bold uppercase tracking-[0.12em] spa-snap cursor-pointer shrink-0 active:translate-y-[1px] [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]',
                    hasActiveEngineeringView || open
                      ? 'text-[#fff3d1]'
                      : 'text-[var(--spa-amber-hot)] hover:text-white'
                  )}
                />
              }
            />
          }
        >
          <span
            aria-hidden="true"
            className={cn(
              'spa-btn-plate spa-btn-plate-sm',
              hasActiveEngineeringView || open
                ? 'spa-btn-plate-primary brightness-115'
                : 'spa-btn-plate-primary opacity-90'
            )}
          />
          <Wrench className="relative z-10 size-3.5 shrink-0" />
          <span className="relative z-10 hidden lg:inline">Deck Ops</span>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="font-mono text-[10px]">
          Engineering Bay — Admin &amp; Developer Suites
        </TooltipContent>
      </Tooltip>

      <PopoverContent
        align="end"
        className="w-76 p-0 gap-0 overflow-hidden shadow-[0_18px_46px_rgba(0,0,0,0.88)]"
      >
        <PopoverHeader className="relative px-3.5 py-2.5 border-b border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.94)]">
          <PopoverTitle className="font-display text-xs font-bold uppercase tracking-[0.12em] flex items-center gap-1.5 text-[var(--spa-amber-hot)]">
            <Wrench className="size-3.5 shrink-0" />
            <span>Deck Ops · Engineering Bay</span>
          </PopoverTitle>
          <PopoverDescription className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
            Authorized suites for {player.username} ({player.role})
          </PopoverDescription>
        </PopoverHeader>

        <div className="p-2 flex flex-col gap-1">
          {canAccessHouseAdmin && (
            <>
              <button
                type="button"
                onClick={() => handleSelect('spa-admin')}
                className={cn(
                  'w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border spa-snap cursor-pointer',
                  activeSuite === 'spa-admin'
                    ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                    : 'spa-surface-well border-transparent hover:border-[var(--spa-border-amber)] text-[var(--spa-text-primary)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Shield className="size-3.5 text-[var(--spa-amber-hot)] shrink-0" />
                  <span className="flex flex-col min-w-0">
                    <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] truncate">
                      SPA Admin Dashboard
                    </span>
                    <span className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                      Rulesets, Units, Pilots &amp; Store
                    </span>
                  </span>
                </span>
                <span className="font-mono text-[9px] uppercase text-[var(--spa-amber)] shrink-0">
                  ADMIN
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelect('admin-practice-lab')}
                className={cn(
                  'w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border spa-snap cursor-pointer',
                  activeSuite === 'admin-practice-lab'
                    ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                    : 'spa-surface-well border-transparent hover:border-[var(--spa-border-amber)] text-[var(--spa-text-primary)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Crosshair className="size-3.5 text-[var(--spa-amber-hot)] shrink-0" />
                  <span className="flex flex-col min-w-0">
                    <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] truncate">
                      Practice &amp; Unit Config Lab
                    </span>
                    <span className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                      Live 60Hz Sandbox · Units, Docker &amp; Libraries
                    </span>
                  </span>
                </span>
                <span className="font-mono text-[9px] uppercase text-[var(--spa-amber)] shrink-0">
                  LAB
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelect('campaign-builder')}
                className={cn(
                  'w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border spa-snap cursor-pointer',
                  activeSuite === 'campaign-builder'
                    ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                    : 'spa-surface-well border-transparent hover:border-[var(--spa-border-amber)] text-[var(--spa-text-primary)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Clapperboard className="size-3.5 text-[var(--spa-amber-hot)] shrink-0" />
                  <span className="flex flex-col min-w-0">
                    <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] truncate">
                      Campaign Builder Studio
                    </span>
                    <span className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                      Cast, Cutscenes, Triggers &amp; Missions
                    </span>
                  </span>
                </span>
                <span className="font-mono text-[9px] uppercase text-[var(--spa-amber)] shrink-0">
                  STUDIO
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  useMediaLibraryStore.getState().open({
                    category: 'portrait',
                    lockCategory: false,
                    mode: 'browse',
                    title: 'Media Library & Uploader',
                  });
                }}
                className={cn(
                  'w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border spa-snap cursor-pointer',
                  mediaLibraryOpen
                    ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                    : 'spa-surface-well border-transparent hover:border-[var(--spa-border-cyan)] text-[var(--spa-text-primary)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <FolderKanban className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
                  <span className="flex flex-col min-w-0">
                    <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] truncate">
                      Media Library
                    </span>
                    <span className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                      Floating Library, Pre-Save Cutout &amp; Audio
                    </span>
                  </span>
                </span>
                <span
                  className={cn(
                    'px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase border shrink-0',
                    mediaLibraryOpen
                      ? 'border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                      : 'border-[var(--spa-border-dim)] text-[var(--spa-cyan)]'
                  )}
                >
                  {mediaLibraryOpen ? 'OPEN' : 'MEDIA'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  openConfigHelp('all');
                }}
                className={cn(
                  'w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border spa-snap cursor-pointer',
                  variableInfoOpen
                    ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                    : 'spa-surface-well border-transparent hover:border-[var(--spa-border-cyan)] text-[var(--spa-text-primary)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <HelpCircle className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
                  <span className="flex flex-col min-w-0">
                    <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] truncate">
                      Variable &amp; Config Reference
                    </span>
                    <span className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                      Unit, Ruleset &amp; Mode Variable Sheet
                    </span>
                  </span>
                </span>
                <span
                  className={cn(
                    'px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase border shrink-0',
                    variableInfoOpen
                      ? 'border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                      : 'border-[var(--spa-border-dim)] text-[var(--spa-cyan)]'
                  )}
                >
                  {variableInfoOpen ? 'OPEN' : 'DOCS'}
                </span>
              </button>
            </>
          )}

          {canAccessSuperAdmin && (
            <button
              type="button"
              onClick={() => handleSelect('accounts-admin')}
              className={cn(
                'w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border spa-snap cursor-pointer',
                activeSuite === 'accounts-admin'
                  ? 'bg-[var(--spa-danger-dim)] border-[var(--spa-danger)] text-[var(--spa-danger)]'
                  : 'spa-surface-well border-transparent hover:border-[var(--spa-border-danger)] text-[var(--spa-text-primary)]'
              )}
            >
              <span className="flex items-center gap-2 min-w-0">
                <UserCog className="size-3.5 text-[var(--spa-danger)] shrink-0" />
                <span className="flex flex-col min-w-0">
                  <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] truncate">
                    Accounts Admin
                  </span>
                  <span className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                    Commanders, Roles, Wallet &amp; Inventory
                  </span>
                </span>
              </span>
              <span className="font-mono text-[9px] uppercase text-[var(--spa-danger)] shrink-0">
                SUPER
              </span>
            </button>
          )}

          <div className="h-px bg-[var(--spa-border-dim)] my-1" />

          <button
            type="button"
            onClick={() => handleSelect('developer-settings')}
            className={cn(
              'w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border spa-snap cursor-pointer',
              activeSuite === 'developer-settings'
                ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                : 'spa-surface-well border-transparent hover:border-[var(--spa-border-cyan)] text-[var(--spa-text-primary)]'
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
              <span className="flex flex-col min-w-0">
                <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] truncate">
                  Developer Tuning
                </span>
                <span className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                  WebGL2, Endpoints, Netcode &amp; Debug
                </span>
              </span>
            </span>
            <span className="font-mono text-[9px] uppercase text-[var(--spa-cyan)] shrink-0">
              DEV
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              toggleDiagnostics();
              setOpen(false);
            }}
            className={cn(
              'w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 spa-chamfer-sm border spa-snap cursor-pointer',
              diagnosticsOpen
                ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]'
                : 'spa-surface-well border-transparent hover:border-[var(--spa-border-emerald)] text-[var(--spa-text-primary)]'
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Activity className="size-3.5 text-[var(--spa-emerald)] shrink-0" />
              <span className="flex flex-col min-w-0">
                <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] truncate">
                  Pop-Out Live Diagnostics
                </span>
                <span className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                  Floating Telemetry HUD (z-60)
                </span>
              </span>
            </span>
            <span
              className={cn(
                'px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase border shrink-0',
                diagnosticsOpen
                  ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                  : 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
              )}
            >
              {diagnosticsOpen ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
};
