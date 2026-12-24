// src/components/admin/EngineeringSuiteBar.tsx
// Shared Engineering Bay backdrop (/assets/ui/engineering_bay_backdrop.webp at opacity-35)
// and role-filtered Suite Switcher Pills for SecondaryWorkbenchBar across Admin & Dev studios.
import React from 'react';
import {
  Clapperboard,
  Shield,
  SlidersHorizontal,
  UserCog,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DeckOpsSuiteId } from '../common/DeckOpsSwitcher';
import {
  isDevTesterOrAdminRole,
  isHouseAdminRole,
  isSuperAdminRole,
  type PlayerSession,
} from '../../services/walletService';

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
  if (!__ENABLE_ADMIN_TOOLS__ || !onSelectSuite || !player) return null;

  const canDev = isDevTesterOrAdminRole(player.role);
  const canHouse = isHouseAdminRole(player.role);
  const canSuper = isSuperAdminRole(player.role);

  if (!canDev) return null;

  const suites: Array<{
    id: DeckOpsSuiteId;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    accent: 'amber' | 'danger' | 'cyan';
    visible: boolean;
  }> = [
    {
      id: 'spa-admin',
      label: 'SPA Admin',
      shortLabel: 'Admin',
      icon: <Shield className="size-3" />,
      accent: 'amber',
      visible: canHouse,
    },
    {
      id: 'campaign-builder',
      label: 'Campaign Studio',
      shortLabel: 'Campaign',
      icon: <Clapperboard className="size-3" />,
      accent: 'amber',
      visible: canHouse,
    },
    {
      id: 'accounts-admin',
      label: 'Accounts',
      shortLabel: 'Accounts',
      icon: <UserCog className="size-3" />,
      accent: 'danger',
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
        const activeCls =
          s.accent === 'danger'
            ? 'border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
            : s.accent === 'cyan'
            ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
            : 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]';
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              if (!active) onSelectSuite(s.id);
            }}
            className={cn(
              'inline-flex items-center gap-1 h-6 px-2 spa-chamfer-sm border font-display text-[9px] font-bold uppercase tracking-[0.1em] spa-snap cursor-pointer whitespace-nowrap',
              active
                ? activeCls
                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] hover:border-[var(--spa-border-bright)]'
            )}
          >
            {s.icon}
            <span className="hidden xl:inline">{s.label}</span>
            <span className="xl:hidden">{s.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
};
