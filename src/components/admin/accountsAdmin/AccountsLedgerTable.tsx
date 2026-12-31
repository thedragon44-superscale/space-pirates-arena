import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Coins,
  Gift,
  KeyRound,
  Pencil,
  Search,
  StickyNote,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { PlayerProfile } from '../../../services/walletService';
import { formatSpaceBucks } from '../../../services/storeService';
import { TacticalSegmentedControl, TacticalSelect } from '../ui';
import {
  ASSIGNABLE_ROLE_OPTIONS,
  ROLE_FILTER_OPTIONS,
  ROLE_LABELS,
  STATUS_FILTER_SEGMENTS,
  type AssignableRole,
  type RoleFilter,
  type SortDir,
  type SortField,
  type StatusFilter,
  formatCompactTimestamp,
  formatTimestamp,
} from './accountsAdminUtils';

export interface AccountsLedgerTableProps {
  players: PlayerProfile[];
  totalCount: number;
  loading: boolean;
  currentPlayerId: number;
  busyById: Record<number, boolean>;
  search: string;
  roleFilter: RoleFilter;
  statusFilter: StatusFilter;
  hasActiveFilters: boolean;
  sortField: SortField;
  sortDir: SortDir;
  onSearchChange: (value: string) => void;
  onRoleFilterChange: (value: RoleFilter) => void;
  onStatusFilterChange: (value: StatusFilter) => void;
  onResetFilters: () => void;
  onToggleSort: (field: SortField) => void;
  onQuickRoleChange: (acc: PlayerProfile, nextRole: AssignableRole) => void;
  onRequestSuspend: (acc: PlayerProfile) => void;
  onReactivate: (acc: PlayerProfile) => void;
  onOpenWallet: (acc: PlayerProfile) => void;
  onOpenInventory: (acc: PlayerProfile) => void;
  onOpenEdit: (acc: PlayerProfile) => void;
  onOpenRotate: (acc: PlayerProfile) => void;
}

export const AccountsLedgerTable: React.FC<AccountsLedgerTableProps> = ({
  players,
  totalCount,
  loading,
  currentPlayerId,
  busyById,
  search,
  roleFilter,
  statusFilter,
  hasActiveFilters,
  sortField,
  sortDir,
  onSearchChange,
  onRoleFilterChange,
  onStatusFilterChange,
  onResetFilters,
  onToggleSort,
  onQuickRoleChange,
  onRequestSuspend,
  onReactivate,
  onOpenWallet,
  onOpenInventory,
  onOpenEdit,
  onOpenRotate,
}) => {
  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="size-3 opacity-35" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="size-3 text-[var(--spa-cyan)]" />
    ) : (
      <ArrowDown className="size-3 text-[var(--spa-cyan)]" />
    );
  };

  return (
    <>
      {/* Search, Filter & Result Counter Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="relative w-60 lg:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-[var(--spa-text-muted)]" />
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search user, #ID, rank, notes..."
              className="h-8 pl-8 pr-7 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs font-mono text-[var(--spa-text-primary)] rounded-none"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div className="w-[180px]">
            <TacticalSelect
              size="md"
              accent="amber"
              value={roleFilter}
              options={ROLE_FILTER_OPTIONS}
              onValueChange={(val) => onRoleFilterChange((val as RoleFilter) || 'all')}
              ariaLabel="Filter by Role"
            />
          </div>

          {/* 4-Option Segmented Status Filter */}
          <TacticalSegmentedControl
            value={statusFilter}
            onValueChange={onStatusFilterChange}
            options={STATUS_FILTER_SEGMENTS}
            accent="cyan"
            size="md"
            ariaLabel="Filter by Account Status"
          />

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="h-7 px-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-bright)] font-mono text-[10px] uppercase tracking-wider text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] flex items-center gap-1 cursor-pointer"
            >
              <X className="size-3" />
              <span>Clear</span>
            </button>
          )}
        </div>

        <div className="font-mono text-[11px] text-[var(--spa-text-secondary)] spa-tabular shrink-0">
          Showing <strong className="text-[var(--spa-text-primary)]">{players.length}</strong> of{' '}
          <strong className="text-[var(--spa-text-primary)]">{totalCount}</strong>
        </div>
      </div>

      {/* Accounts Table (Full-Width, Zero Horizontal Scroll at >= 1024px) */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto spa-chamfer-sm bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)]">
        <table className="w-full text-left border-collapse font-mono text-xs">
          <thead className="sticky top-0 z-10 bg-[var(--spa-surface-well)] border-b border-[var(--spa-border-dim)] text-[10px] uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
            <tr>
              <th className="px-3 py-2 font-semibold">
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleSort('id')}
                    className="inline-flex items-center gap-1 hover:text-[var(--spa-text-primary)] cursor-pointer"
                    title="Sort by Player ID"
                  >
                    <span>#</span>
                    {renderSortIcon('id')}
                  </button>
                  <span className="text-[var(--spa-border-dim)]">/</span>
                  <button
                    type="button"
                    onClick={() => onToggleSort('username')}
                    className="inline-flex items-center gap-1 hover:text-[var(--spa-text-primary)] cursor-pointer"
                    title="Sort by Commander Username"
                  >
                    <span>Commander</span>
                    {renderSortIcon('username')}
                  </button>
                </div>
              </th>
              <th className="px-2.5 py-2 font-semibold whitespace-nowrap">Rank</th>
              <th className="px-2.5 py-2 font-semibold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('presence')}
                  className="inline-flex items-center gap-1 hover:text-[var(--spa-text-primary)] cursor-pointer"
                >
                  <span>Presence</span>
                  {renderSortIcon('presence')}
                </button>
              </th>
              <th className="px-2.5 py-2 font-semibold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('role')}
                  className="inline-flex items-center gap-1 hover:text-[var(--spa-text-primary)] cursor-pointer"
                >
                  <span>Role</span>
                  {renderSortIcon('role')}
                </button>
              </th>
              <th className="px-2.5 py-2 font-semibold whitespace-nowrap">Status</th>
              <th className="px-2.5 py-2 font-semibold text-right whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('balance')}
                  className="inline-flex items-center justify-end gap-1 hover:text-[var(--spa-text-primary)] cursor-pointer ml-auto"
                >
                  <span>Space Bucks</span>
                  {renderSortIcon('balance')}
                </button>
              </th>
              <th className="px-2.5 py-2 font-semibold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('lastLogin')}
                  className="inline-flex items-center gap-1 hover:text-[var(--spa-text-primary)] cursor-pointer"
                >
                  <span>Last Login</span>
                  {renderSortIcon('lastLogin')}
                </button>
              </th>
              <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--spa-border-dim)]/55 spa-tabular">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-[var(--spa-text-secondary)]">
                  Loading PostgreSQL player accounts...
                </td>
              </tr>
            ) : players.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-[var(--spa-text-muted)]">
                  No matching accounts found.
                </td>
              </tr>
            ) : (
              players.map((acc) => {
                const isSelf = acc.playerId === currentPlayerId;
                const isOtherSuperAdmin = acc.role === 'super_admin' && !isSelf;
                const lockRoleAndStatus = isSelf || acc.role === 'super_admin';
                const isBusy = !!busyById[acc.playerId];
                return (
                  <tr
                    key={acc.playerId}
                    className={`transition-colors duration-75 ${
                      !acc.isActive
                        ? 'bg-[var(--spa-danger)]/[0.06] text-[var(--spa-text-secondary)] hover:bg-[var(--spa-danger)]/[0.1]'
                        : acc.online
                        ? 'bg-[var(--spa-emerald)]/[0.05] hover:bg-[var(--spa-emerald)]/[0.09]'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    {/* Commander (#ID + Name + YOU + Note) */}
                    <td
                      className={`px-3 py-2 border-l-2 ${
                        !acc.isActive
                          ? 'border-l-[var(--spa-danger)]/75'
                          : acc.online
                          ? 'border-l-[var(--spa-emerald)]'
                          : 'border-l-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] text-[var(--spa-text-muted)] w-8 shrink-0">
                          #{acc.playerId}
                        </span>
                        <span className="font-sans font-semibold text-[13px] text-[var(--spa-text-primary)] truncate max-w-[140px] lg:max-w-[180px] xl:max-w-[220px]">
                          {acc.username}
                        </span>
                        {isSelf && (
                          <Badge size="xs" variant="danger" className="shrink-0">
                            YOU
                          </Badge>
                        )}
                        {acc.adminNotes && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <span className="inline-flex items-center gap-1 text-[10px] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-secondary)] min-w-0 cursor-help" />
                              }
                            >
                              <StickyNote className="size-3 shrink-0 text-[var(--spa-amber)]/75" />
                              <span className="hidden 2xl:inline truncate max-w-[180px]">
                                {acc.adminNotes}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="font-mono text-[11px]">
                              <div className="text-[9px] uppercase tracking-wider text-[var(--spa-amber)] mb-0.5">
                                Admin Note
                              </div>
                              <div className="whitespace-pre-wrap break-words">
                                {acc.adminNotes}
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </td>

                    {/* Naval Rank */}
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {acc.rankTitle ? (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Badge
                                size="xs"
                                variant="default"
                                className="text-[var(--spa-cyan)] cursor-default"
                              />
                            }
                          >
                            {acc.rankAbbreviation ? (
                              <>
                                <span>{acc.rankAbbreviation}</span>
                                <span className="hidden xl:inline text-[var(--spa-text-secondary)] font-normal">
                                  · {acc.rankTitle}
                                </span>
                              </>
                            ) : (
                              <span className="truncate max-w-[110px]">{acc.rankTitle}</span>
                            )}
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            {acc.rankAbbreviation ? `${acc.rankAbbreviation} · ` : ''}
                            {acc.rankTitle}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        <span className="text-[var(--spa-text-muted)]/60">—</span>
                      )}
                    </td>

                    {/* Live Presence */}
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {acc.online ? (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <div className="inline-flex items-center gap-1.5 text-[var(--spa-emerald)] max-w-[140px] cursor-default" />
                            }
                          >
                            <span className="size-2 shrink-0 bg-[var(--spa-emerald)] shadow-[0_0_8px_var(--spa-emerald)]" />
                            <span className="uppercase font-bold text-[10px] truncate">
                              {acc.currentPhase || 'connected'}
                            </span>
                            {acc.currentRoomId && (
                              <span className="hidden xl:inline text-[var(--spa-text-secondary)] text-[10px] truncate max-w-[70px]">
                                · {acc.currentRoomId}
                              </span>
                            )}
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Online · Phase: {acc.currentPhase || 'connected'}
                            {acc.currentRoomId ? ` · Room: ${acc.currentRoomId}` : ''}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[var(--spa-text-muted)] text-[11px]">
                          <span className="size-1.5 bg-[var(--spa-border-dim)]" />
                          <span>Offline</span>
                        </span>
                      )}
                    </td>

                    {/* Role */}
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {lockRoleAndStatus ? (
                        <Badge
                          size="sm"
                          variant={
                            acc.role === 'super_admin'
                              ? 'danger'
                              : acc.role === 'house_admin'
                              ? 'amber'
                              : acc.role === 'dev_tester'
                              ? 'cyan'
                              : 'muted'
                          }
                        >
                          {ROLE_LABELS[acc.role]}
                        </Badge>
                      ) : (
                        <div className="w-[132px]">
                          <TacticalSelect
                            size="sm"
                            accent={acc.role === 'house_admin' ? 'amber' : 'cyan'}
                            value={acc.role}
                            disabled={isBusy}
                            options={ASSIGNABLE_ROLE_OPTIONS}
                            ariaLabel={`Role for ${acc.username}`}
                            onValueChange={(next) => {
                              const nextRole = next as AssignableRole;
                              if (!nextRole || nextRole === acc.role) return;
                              onQuickRoleChange(acc, nextRole);
                            }}
                          />
                        </div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <Switch
                          checked={acc.isActive}
                          disabled={lockRoleAndStatus || isBusy}
                          onCheckedChange={(checked) => {
                            if (!checked) {
                              onRequestSuspend(acc);
                            } else {
                              onReactivate(acc);
                            }
                          }}
                        />
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            acc.isActive
                              ? 'text-[var(--spa-emerald)]'
                              : 'text-[var(--spa-danger)]'
                          }`}
                        >
                          {acc.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </div>
                    </td>

                    {/* Space Bucks (Dedicated Scannable Column) */}
                    <td className="px-2.5 py-2 text-right whitespace-nowrap">
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => onOpenWallet(acc)}
                              className="h-7 px-2 rounded-none bg-[var(--spa-amber)]/10 hover:bg-[var(--spa-amber)]/22 border-[var(--spa-amber)]/35 text-[var(--spa-amber-hot)] font-mono text-[11px] font-semibold cursor-pointer"
                            />
                          }
                        >
                          <Coins className="size-3 shrink-0" />
                          <span>{formatSpaceBucks(acc.balanceCents ?? 0)}</span>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="font-mono text-[10px]">
                          Mint, grant, or debit Space Bucks ledger
                        </TooltipContent>
                      </Tooltip>
                    </td>

                    {/* Last Login (Single-line + Full Audit Tooltip) */}
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <span className="text-[11px] text-[var(--spa-text-secondary)] cursor-help" />
                          }
                        >
                          {formatCompactTimestamp(acc.lastLoginAt)}
                        </TooltipTrigger>
                        <TooltipContent side="top" className="font-mono text-[10px] space-y-0.5">
                          <div>Last Login: {formatTimestamp(acc.lastLoginAt)}</div>
                          <div>PW Updated: {formatTimestamp(acc.passwordUpdatedAt)}</div>
                          <div>Created: {formatTimestamp(acc.createdAt)}</div>
                        </TooltipContent>
                      </Tooltip>
                    </td>

                    {/* Actions (Compact, Evenly Spaced, Tooltip-Backed) */}
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => onOpenInventory(acc)}
                                aria-label={`Manage pilots and packs for ${acc.username}`}
                                className="h-7 px-2 rounded-none bg-[var(--spa-emerald)]/10 hover:bg-[var(--spa-emerald)]/22 border-[var(--spa-emerald)]/38 text-[var(--spa-emerald)] font-mono text-[10px] cursor-pointer"
                              />
                            }
                          >
                            <Gift className="size-3.5" />
                            <span className="hidden xl:inline">Packs</span>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Inspect &amp; grant Pilots, Packs &amp; Crafting Stock
                          </TooltipContent>
                        </Tooltip>

                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={isOtherSuperAdmin || isBusy}
                                onClick={() => onOpenEdit(acc)}
                                aria-label={`Edit ${acc.username}`}
                                className="h-7 px-2 rounded-none bg-[var(--spa-surface-well)] hover:bg-[var(--spa-cyan)]/18 border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)]/50 text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)] font-mono text-[10px] cursor-pointer"
                              />
                            }
                          >
                            <Pencil className="size-3.5" />
                            <span className="hidden 2xl:inline">Edit</span>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Edit username, role, naval rank &amp; notes
                          </TooltipContent>
                        </Tooltip>

                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={isOtherSuperAdmin || isBusy}
                                onClick={() => onOpenRotate(acc)}
                                aria-label={`Rotate password for ${acc.username}`}
                                className="h-7 px-2 rounded-none bg-[var(--spa-amber)]/10 hover:bg-[var(--spa-amber)]/22 border-[var(--spa-amber)]/38 text-[var(--spa-amber)] font-mono text-[10px] cursor-pointer"
                              />
                            }
                          >
                            <KeyRound className="size-3.5" />
                            <span className="hidden 2xl:inline">Password</span>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Rotate password &amp; revoke prior sessions
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  );
};
