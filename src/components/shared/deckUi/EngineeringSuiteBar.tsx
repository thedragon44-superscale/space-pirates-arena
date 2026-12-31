// src/components/shared/deckUi/EngineeringSuiteBar.tsx
// Shared Engineering Bay backdrop (/assets/ui/engineering_bay_backdrop.webp at opacity-35)
// and role-filtered Suite Switcher Pills for SecondaryWorkbenchBar across Admin & Dev studios.
import React from 'react';
import {
  Clapperboard,
  Crosshair,
  Shield,
  SlidersHorizontal,
  UserCog,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useShellStore } from '@/config/shellStore';
import type { DeckOpsSuiteId } from '@/components/common/DeckOpsSwitcher';
import {
  isDevTesterOrAdminRole,
  isHouseAdminRole,
  isSuperAdminRole,
  type PlayerSession,
} from '@/services/walletService';

export const EngineeringBayBackdrop: React.FC = () => (
  <>
    <img
      src="/assets/ui/engineering_bay_backdrop.webp"
      alt=""
      aria-hidden="true"
      draggable={false}
      className="fixed inset-0 z-0 w-full h-full object-cover opacity-35 pointer-events-none select-none"
    />
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none bg-[linear-gradient(180deg,rgba(5,7,13,0.72)_0%,rgba(5,7,13,0.58)_45%,rgba(5,7,13,0.88)_100%)]"
    />
  </>
);

export interface EngineeringSuitePillsProps {
  player?: PlayerSession | null;
  activeSuite: DeckOpsSuiteId;
  onSelectSuite?: (suite: DeckOpsSuiteId) => void;
}

export const EngineeringSuitePills: React.FC<EngineeringSuitePillsProps> = ({
  player,
  activeSuite,
  onSelectSuite,
}) => {
  const dirtyWorkspaces = useShellStore((s) => s.dirtyWorkspaces);

  if (!__ENABLE_ADMIN_TOOLS__ || !onSelectSuite || !player) return null;

  const canDev = isDevTesterOrAdminRole(player.role);
  const canHouse = isHouseAdminRole(player.role);
  const canSuper = isSuperAdminRole(player.role);

  if (!canDev) return null;

  const hasSuiteDirty = (suiteId: DeckOpsSuiteId): boolean => {
    const keys = Object.keys(dirtyWorkspaces);
    if (suiteId === 'spa-admin') {
      return keys.some(
        (k) =>
          !k.startsWith('campaign') &&
          !k.startsWith('accounts') &&
          !k.startsWith('dev') &&
          dirtyWorkspaces[k] > 0
      );
    }
    if (suiteId === 'campaign-builder') {
      return keys.some((k) => k.startsWith('campaign') && dirtyWorkspaces[k] > 0);
    }
    if (suiteId === 'accounts-admin') {
      return keys.some((k) => k.startsWith('accounts') && dirtyWorkspaces[k] > 0);
    }
    if (suiteId === 'developer-settings') {
      return keys.some((k) => k.startsWith('dev') && dirtyWorkspaces[k] > 0);
    }
    return false;
  };

  const suites: Array<{
    id: DeckOpsSuiteId;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    accent: 'amber' | 'magenta' | 'cyan';
    visible: boolean;
  }> = [
    {
      id: 'spa-admin',
      label: canHouse ? 'SPA Admin' : 'Authoring Studio',
      shortLabel: canHouse ? 'Admin' : 'Studio',
      icon: <Shield className="size-3" />,
      accent: 'amber',
      visible: canDev,
    },
    {
      id: 'admin-practice-lab',
      label: 'Unit Lab',
      shortLabel: 'Lab',
      icon: <Crosshair className="size-3" />,
      accent: 'amber',
      visible: canDev,
    },
    {
      id: 'campaign-builder',
      label: 'Campaign Studio',
      shortLabel: 'Campaign',
      icon: <Clapperboard className="size-3" />,
      accent: 'amber',
      visible: canDev,
    },
    {
      id: 'accounts-admin',
      label: 'Accounts',
      shortLabel: 'Accounts',
      icon: <UserCog className="size-3" />,
      accent: 'magenta',
      visible: canSuper,
    },
    {
      id: 'developer-settings',
      label: 'Dev Tuning',
      shortLabel: 'Dev',
      icon: <SlidersHorizontal className="size-3" />,
      accent: 'cyan',
      visible: canDev,
    },
  ];

  const visibleSuites = suites.filter((s) => s.visible);
  if (visibleSuites.length <= 1) return null;

  return (
    <div className="hidden lg:flex items-center gap-1 shrink-0">
      {visibleSuites.map((s) => {
        const active = s.id === activeSuite;
        const dirty = hasSuiteDirty(s.id);
        const activeTextCls =
          s.accent === 'magenta'
            ? 'text-[#ff8cc0]'
            : s.accent === 'cyan'
            ? 'text-[var(--spa-cyan)]'
            : 'text-[var(--spa-amber-hot)]';
        const activePlateCls =
          s.accent === 'magenta'
            ? 'brightness-125 sepia-[0.32] saturate-160 hue-rotate-[128deg] drop-shadow-[0_0_4px_rgba(255,46,122,0.45)]'
            : s.accent === 'cyan'
            ? 'brightness-125 drop-shadow-[0_0_4px_rgba(0,229,255,0.45)]'
            : 'brightness-125 sepia-[0.28] saturate-150 -hue-rotate-15 drop-shadow-[0_0_4px_rgba(255,176,0,0.45)]';
        const underlineCls =
          s.accent === 'magenta'
            ? 'bg-[var(--spa-magenta)]'
            : s.accent === 'cyan'
            ? 'bg-[var(--spa-cyan)]'
            : 'bg-[var(--spa-amber)]';
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              if (!active) onSelectSuite(s.id);
            }}
            className={cn(
              'group/pill relative inline-flex items-center gap-1.5 h-7 px-3.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] spa-snap cursor-pointer whitespace-nowrap [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]',
              active
                ? activeTextCls
                : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'spa-nav-pill-bg spa-nav-pill-bg-sm',
                active
                  ? activePlateCls
                  : 'opacity-80 group-hover/pill:opacity-100 group-hover/pill:brightness-115'
              )}
            />
            {active && (
              <span
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute inset-x-3 bottom-0.5 z-10 h-[2px]',
                  underlineCls
                )}
              />
            )}
            <span className="relative z-10 inline-flex items-center">{s.icon}</span>
            <span className="relative z-10 hidden xl:inline">{s.label}</span>
            <span className="relative z-10 xl:hidden">{s.shortLabel}</span>
            {dirty && (
              <span
                aria-label="Unsaved changes"
                className="relative z-10 size-1.5 rounded-none shrink-0 bg-[var(--spa-amber-hot)]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
};
