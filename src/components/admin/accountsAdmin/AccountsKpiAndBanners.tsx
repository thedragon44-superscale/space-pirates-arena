import React, { useCallback, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  HelpCircle,
  KeyRound,
  Radio,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatSpaceBucks } from '../../../services/storeService';
import type {
  AccountsStats,
  IssuedCredentialNotice,
  RoleFilter,
  StatusFilter,
} from './accountsAdminUtils';

export interface AccountsKpiAndBannersProps {
  stats: AccountsStats;
  roleFilter: RoleFilter;
  statusFilter: StatusFilter;
  hasActiveFilters: boolean;
  schemaSample: string;
  issuedCred: IssuedCredentialNotice | null;
  error: string | null;
  notice: string | null;
  onResetFilters: () => void;
  onToggleStatusFilter: (status: StatusFilter) => void;
  onToggleRoleFilter: (role: RoleFilter) => void;
  onOpenSchemaDialog: () => void;
  onDismissIssuedCred: () => void;
  onDismissError: () => void;
  onDismissNotice: () => void;
}

export const AccountsKpiAndBanners: React.FC<AccountsKpiAndBannersProps> = ({
  stats,
  roleFilter,
  statusFilter,
  hasActiveFilters,
  schemaSample,
  issuedCred,
  error,
  notice,
  onResetFilters,
  onToggleStatusFilter,
  onToggleRoleFilter,
  onOpenSchemaDialog,
  onDismissIssuedCred,
  onDismissError,
  onDismissNotice,
}) => {
  const [copiedKey, setCopiedKey] = useState<'pw' | 'pair' | null>(null);

  const copyText = useCallback(async (text: string, key: 'pw' | 'pair') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  }, []);

  return (
    <>
      {/* Compact Interactive KPI Strip + RBAC Guide Popover */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onResetFilters}
            className={`h-8 px-2.5 spa-chamfer-sm border flex items-center gap-2 font-mono text-[11px] spa-snap cursor-pointer ${
              !hasActiveFilters
                ? 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-bright)] text-[var(--spa-text-primary)]'
                : 'bg-[var(--spa-surface-bulkhead)]/80 border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
            }`}
            title="Show all registered accounts"
          >
            <Users className="size-3.5 text-[var(--spa-text-muted)]" />
            <span className="uppercase tracking-[0.1em] text-[10px] text-[var(--spa-text-secondary)]">
              Total
            </span>
            <span className="font-display font-extrabold text-sm text-[var(--spa-text-primary)] spa-tabular">
              {stats.total}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onToggleStatusFilter('online')}
            className={`h-8 px-2.5 spa-chamfer-sm border flex items-center gap-2 font-mono text-[11px] spa-snap cursor-pointer ${
              statusFilter === 'online'
                ? 'bg-[var(--spa-emerald)]/18 border-[var(--spa-emerald)]/70 text-[var(--spa-emerald)]'
                : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-emerald)]/30 text-[var(--spa-emerald)] hover:border-[var(--spa-emerald)]/55'
            }`}
            title="Filter online accounts"
          >
            <Radio className="size-3.5" />
            <span className="uppercase tracking-[0.1em] text-[10px]">Online</span>
            <span className="font-display font-extrabold text-sm spa-tabular">{stats.online}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleStatusFilter('active')}
            className={`h-8 px-2.5 spa-chamfer-sm border flex items-center gap-2 font-mono text-[11px] spa-snap cursor-pointer ${
              statusFilter === 'active'
                ? 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/70 text-[var(--spa-cyan)]'
                : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-cyan)]/45'
            }`}
            title="Filter active accounts"
          >
            <CheckCircle2 className="size-3.5 text-[var(--spa-cyan)]" />
            <span className="uppercase tracking-[0.1em] text-[10px]">Active</span>
            <span className="font-display font-extrabold text-sm text-[var(--spa-cyan)] spa-tabular">
              {stats.active}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onToggleStatusFilter('suspended')}
            className={`h-8 px-2.5 spa-chamfer-sm border flex items-center gap-2 font-mono text-[11px] spa-snap cursor-pointer ${
              statusFilter === 'suspended'
                ? 'bg-[var(--spa-danger)]/18 border-[var(--spa-danger)]/70 text-[var(--spa-danger)]'
                : stats.suspended > 0
                ? 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-danger)]/35 text-[var(--spa-danger)] hover:border-[var(--spa-danger)]/60'
                : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:border-[var(--spa-border-bright)]'
            }`}
            title="Filter suspended accounts"
          >
            <ShieldAlert className="size-3.5" />
            <span className="uppercase tracking-[0.1em] text-[10px]">Suspended</span>
            <span className="font-display font-extrabold text-sm spa-tabular">
              {stats.suspended}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onToggleRoleFilter('dev_tester')}
            className={`h-8 px-2.5 spa-chamfer-sm border flex items-center gap-2 font-mono text-[11px] spa-snap cursor-pointer ${
              roleFilter === 'dev_tester'
                ? 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/70 text-[var(--spa-cyan)]'
                : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-cyan)]/45'
            }`}
            title="Filter Dev Testers"
          >
            <Wrench className="size-3.5 text-[var(--spa-cyan)]" />
            <span className="uppercase tracking-[0.1em] text-[10px]">Testers</span>
            <span className="font-display font-extrabold text-sm text-[var(--spa-cyan)] spa-tabular">
              {stats.testers}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onToggleRoleFilter('admins')}
            className={`h-8 px-2.5 spa-chamfer-sm border flex items-center gap-2 font-mono text-[11px] spa-snap cursor-pointer ${
              roleFilter === 'admins'
                ? 'bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/70 text-[var(--spa-amber)]'
                : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-amber)]/30 text-[var(--spa-amber)] hover:border-[var(--spa-amber)]/55'
            }`}
            title="Filter all Admins (House Admin + Super Admin)"
          >
            <Crown className="size-3.5" />
            <span className="uppercase tracking-[0.1em] text-[10px]">Admins</span>
            <span className="font-display font-extrabold text-sm spa-tabular">{stats.admins}</span>
          </button>

          <div
            className="hidden xl:flex h-8 px-2.5 spa-chamfer-sm border border-[var(--spa-amber)]/25 bg-[var(--spa-surface-well)] items-center gap-2 font-mono text-[11px]"
            title="Combined Space Bucks across all registered accounts"
          >
            <Coins className="size-3.5 text-[var(--spa-amber-hot)]" />
            <span className="uppercase tracking-[0.1em] text-[10px] text-[var(--spa-text-secondary)]">
              Treasury
            </span>
            <span className="font-display font-bold text-xs text-[var(--spa-amber-hot)] spa-tabular">
              {formatSpaceBucks(stats.totalBalanceCents)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {schemaSample && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onOpenSchemaDialog}
                    className="hidden lg:inline-flex items-center gap-1.5 h-8 px-2.5 spa-chamfer-sm border border-[var(--spa-amber)]/30 bg-[var(--spa-surface-well)] hover:border-[var(--spa-amber)]/60 font-mono text-[10px] text-[var(--spa-amber)] spa-snap cursor-pointer"
                  />
                }
              >
                <SlidersHorizontal className="size-3 shrink-0" />
                <span className="text-[var(--spa-text-secondary)] uppercase">Schema:</span>
                <code className="font-bold max-w-[140px] truncate">{schemaSample}</code>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                Active password generator preview — click to configure
              </TooltipContent>
            </Tooltip>
          )}

          <Popover>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] hover:border-[var(--spa-border-bright)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] font-mono text-[10px] uppercase tracking-[0.1em] spa-snap cursor-pointer"
                />
              }
            >
              <HelpCircle className="size-3.5 text-[var(--spa-cyan)]" />
              <span>RBAC Guide</span>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 font-mono text-[11px]">
              <PopoverHeader className="border-b border-[var(--spa-border-dim)] pb-2">
                <PopoverTitle className="text-xs text-[var(--spa-cyan)]">
                  Role Authorization Tiers
                </PopoverTitle>
                <PopoverDescription className="text-[10px]">
                  Permissions enforced server-side in PostgreSQL.
                </PopoverDescription>
              </PopoverHeader>
              <div className="flex flex-col gap-2 text-[11px] leading-snug">
                <div>
                  <strong className="text-[var(--spa-text-primary)]">Player:</strong>{' '}
                  <span className="text-[var(--spa-text-secondary)]">
                    Arena, Campaign, Loadouts
                  </span>
                </div>
                <div>
                  <strong className="text-[var(--spa-cyan)]">Dev Tester:</strong>{' '}
                  <span className="text-[var(--spa-text-secondary)]">
                    + Create &amp; save new maps, Dev Tuning
                  </span>
                </div>
                <div>
                  <strong className="text-[var(--spa-amber)]">House Admin:</strong>{' '}
                  <span className="text-[var(--spa-text-secondary)]">
                    + SPA Admin, Campaign Studio, Edit/Delete maps
                  </span>
                </div>
                <div>
                  <strong className="text-[var(--spa-danger)]">Super Admin:</strong>{' '}
                  <span className="text-[var(--spa-text-secondary)]">
                    + Accounts Ledger, Password Rotation, Treasury
                  </span>
                </div>
              </div>
              {schemaSample && (
                <div className="pt-2 border-t border-[var(--spa-border-dim)] flex items-center justify-between gap-2 text-[10px]">
                  <span className="text-[var(--spa-text-muted)]">PW Sample:</span>
                  <code className="text-[var(--spa-amber)] truncate">{schemaSample}</code>
                </div>
              )}
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* One-Time Generated Password Reveal Card (Pinned when present) */}
      {issuedCred && (
        <div className="shrink-0 spa-chamfer-sm bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-emerald)]/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_0_24px_rgba(16,185,129,0.16)]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-emerald)] flex items-center gap-1.5">
              <KeyRound className="size-3.5" />
              <span>{issuedCred.actionLabel}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs select-text">
              <span className="text-[var(--spa-text-secondary)]">
                User:{' '}
                <strong className="text-[var(--spa-text-primary)]">{issuedCred.username}</strong>
              </span>
              <span className="text-[var(--spa-text-secondary)]">
                Password:{' '}
                <code className="px-2 py-0.5 bg-[var(--spa-bg-obsidian)] border border-[var(--spa-emerald)]/45 text-[var(--spa-emerald)] font-bold">
                  {issuedCred.password}
                </code>
              </span>
            </div>
            <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
              Bcrypt hash only in DB — copy before dismissing.
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void copyText(issuedCred.password, 'pw')}
              className="h-7 rounded-none px-2.5 bg-[var(--spa-emerald)]/18 hover:bg-[var(--spa-emerald)]/28 border-[var(--spa-emerald)]/45 text-[var(--spa-emerald)] font-mono text-[11px] transition-colors duration-75 ease-linear cursor-pointer"
            >
              {copiedKey === 'pw' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              <span>{copiedKey === 'pw' ? 'Copied' : 'Copy PW'}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void copyText(
                  `Username: ${issuedCred.username}\nPassword: ${issuedCred.password}`,
                  'pair'
                )
              }
              className="h-7 rounded-none px-2.5 bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] font-mono text-[11px] transition-colors duration-75 ease-linear cursor-pointer"
            >
              {copiedKey === 'pair' ? (
                <Check className="size-3.5" />
              ) : (
                <Copy className="size-3.5" />
              )}
              <span>{copiedKey === 'pair' ? 'Copied Pair' : 'Copy Pair'}</span>
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Dismiss credentials banner"
              onClick={onDismissIssuedCred}
              className="size-7 rounded-none bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
            >
              <X className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Feedback Banners (Slim & Dismissible) */}
      {error && (
        <div className="shrink-0 px-3 py-1.5 spa-chamfer-sm bg-[var(--spa-danger)]/15 border border-[var(--spa-danger)]/50 text-[var(--spa-danger)] font-mono text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="size-3.5 shrink-0" />
            <span className="truncate">{error}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={onDismissError}
            className="p-0.5 text-[var(--spa-danger)]/75 hover:text-[var(--spa-danger)] cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}
      {notice && (
        <div className="shrink-0 px-3 py-1.5 spa-chamfer-sm bg-[var(--spa-emerald)]/14 border border-[var(--spa-emerald)]/45 text-[var(--spa-emerald)] font-mono text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="size-3.5 shrink-0" />
            <span className="truncate">{notice}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={onDismissNotice}
            className="p-0.5 text-[var(--spa-emerald)]/75 hover:text-[var(--spa-emerald)] cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
