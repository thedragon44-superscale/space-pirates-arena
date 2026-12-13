// src/components/admin/AccountsAdminDashboard.tsx
// Owner-exclusive (super_admin + Admin Release) PostgreSQL Accounts & Authorization Dashboard.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { useSubmodeTag } from '../../config/shellStore';
import {
  PlayerProfile,
  PlayerRole,
  PlayerSession,
  adminListPlayers,
  adminUpdatePlayer,
  isSuperAdminRole,
} from '../../services/walletService';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';

export interface AccountsAdminDashboardProps {
  player: PlayerSession;
  onBackToMenu: () => void;
}

type AssignableRole = Exclude<PlayerRole, 'super_admin'>;
type RoleFilter = 'all' | PlayerRole;
type StatusFilter = 'all' | 'online' | 'active' | 'suspended';

const ROLE_LABELS: Record<PlayerRole, string> = {
  super_admin: 'Super Admin',
  house_admin: 'House Admin',
  dev_tester: 'Dev Tester',
  player: 'Player',
};

const ROLE_BADGE_CLASSES: Record<PlayerRole, string> = {
  super_admin: 'bg-rose-500/20 border-rose-400/55 text-rose-200',
  house_admin: 'bg-amber-500/18 border-amber-400/45 text-amber-200',
  dev_tester: 'bg-cyan-500/18 border-cyan-400/45 text-cyan-200',
  player: 'bg-white/[0.06] border-white/15 text-slate-300',
};

function formatTimestamp(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AccountsAdminDashboard: React.FC<AccountsAdminDashboardProps> = ({
  player,
  onBackToMenu,
}) => {
  useSubmodeTag('Accounts Admin');
  const isSuperAdmin = isSuperAdminRole(player.role);

  const [players, setPlayers] = useState<PlayerProfile[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [autoPoll, setAutoPoll] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyById, setBusyById] = useState<Record<number, boolean>>({});

  const [search, setSearch] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [confirmSuspendTarget, setConfirmSuspendTarget] = useState<PlayerProfile | null>(null);

  const loadPlayers = useCallback(
    async (silent = false) => {
      if (!isSuperAdmin) return;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const list = await adminListPlayers();
        setPlayers(list);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load accounts');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isSuperAdmin]
  );

  useEffect(() => {
    void loadPlayers(false);
  }, [loadPlayers]);

  useEffect(() => {
    if (!isSuperAdmin || !autoPoll) return;
    const id = window.setInterval(() => {
      void loadPlayers(true);
    }, 10000);
    return () => window.clearInterval(id);
  }, [isSuperAdmin, autoPoll, loadPlayers]);

  const applyAccountUpdate = useCallback(
    async (
      target: PlayerProfile,
      updates: { role?: AssignableRole; isActive?: boolean },
      summary: string
    ) => {
      setBusyById((prev) => ({ ...prev, [target.playerId]: true }));
      setError(null);
      setNotice(null);
      try {
        const updated = await adminUpdatePlayer(target.playerId, updates);
        setPlayers((prev) =>
          prev.map((row) => (row.playerId === updated.playerId ? updated : row))
        );
        setNotice(`${target.username}: ${summary}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update account');
      } finally {
        setBusyById((prev) => ({ ...prev, [target.playerId]: false }));
      }
    },
    []
  );

  const stats = useMemo(() => {
    let active = 0;
    let online = 0;
    let testers = 0;
    let admins = 0;
    for (const p of players) {
      if (p.isActive) active++;
      if (p.online) online++;
      if (p.role === 'dev_tester') testers++;
      if (p.role === 'house_admin' || p.role === 'super_admin') admins++;
    }
    return { total: players.length, active, online, testers, admins };
  }, [players]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (roleFilter !== 'all' && p.role !== roleFilter) return false;
      if (statusFilter === 'online' && !p.online) return false;
      if (statusFilter === 'active' && !p.isActive) return false;
      if (statusFilter === 'suspended' && p.isActive) return false;
      if (q && !p.username.toLowerCase().includes(q) && !String(p.playerId).includes(q)) {
        return false;
      }
      return true;
    });
  }, [players, search, roleFilter, statusFilter]);

  if (!isSuperAdmin) {
    return (
      <div className="h-full w-full bg-[#050811] text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
        <ShieldAlert className="size-10 text-rose-400" />
        <div className="font-display text-xl font-bold uppercase tracking-wider text-rose-200">
          Super Admin Authorization Required
        </div>
        <p className="text-xs font-mono text-slate-400 text-center max-w-md">
          Accounts &amp; Authorization Management is restricted strictly to the primary super_admin
          account verified in PostgreSQL.
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={onBackToMenu}
          className="bg-white/[0.06] border-white/15 text-slate-200 cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
          <span>Back to Command Bridge</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#050811] text-slate-100 flex flex-col select-none">
      <MenuSpaceBackdrop accentTint="amber" />

      {/* Top Workbench Bar */}
      <div className="relative z-10 shrink-0 px-5 py-3 bg-[#070b15]/95 border-b border-white/[0.09] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onBackToMenu}
            className="h-8 px-2.5 bg-white/[0.04] hover:bg-white/[0.1] border-white/15 text-slate-200 font-mono text-[11px] cursor-pointer"
          >
            <ArrowLeft className="size-3.5" />
            <span>Bridge</span>
          </Button>
          <div className="flex items-center gap-2 min-w-0">
            <div className="size-8 bg-rose-500/18 border border-rose-400/45 text-rose-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="size-4" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-extrabold uppercase tracking-[0.08em] text-white leading-tight truncate">
                Accounts &amp; Authorization Admin
              </h1>
              <div className="text-[10px] font-mono text-slate-400 truncate">
                PostgreSQL RBAC · Live WebSocket Presence · Signed in as{' '}
                <span className="text-rose-300 font-bold">{player.username}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-[11px] font-mono text-slate-300 cursor-pointer">
            <Switch checked={autoPoll} onCheckedChange={setAutoPoll} />
            <span>Live Poll (10s)</span>
          </label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshing || loading}
            onClick={() => void loadPlayers(true)}
            className="h-8 px-3 bg-cyan-500/12 hover:bg-cyan-500/22 border-cyan-400/40 text-cyan-200 font-mono text-[11px] cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      <ScrollArea className="relative z-10 flex-1 min-h-0">
        <div className="max-w-7xl mx-auto px-5 py-5 flex flex-col gap-4">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#070c18]/95 border border-white/[0.1] p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-slate-400">
                  Registered Accounts
                </div>
                <div className="font-display text-2xl font-extrabold text-white tabular-nums mt-0.5">
                  {stats.total}
                </div>
              </div>
              <Users className="size-5 text-slate-400" />
            </div>

            <div className="bg-[#070c18]/95 border border-emerald-400/30 p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-emerald-300/85">
                  Online in Arena Now
                </div>
                <div className="font-display text-2xl font-extrabold text-emerald-300 tabular-nums mt-0.5">
                  {stats.online}
                </div>
              </div>
              <Radio
                className={`size-5 text-emerald-400 ${stats.online > 0 ? 'animate-pulse' : ''}`}
              />
            </div>

            <div className="bg-[#070c18]/95 border border-cyan-400/25 p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-cyan-300/85">
                  Active / Dev Testers
                </div>
                <div className="font-display text-2xl font-extrabold text-cyan-200 tabular-nums mt-0.5">
                  {stats.active}{' '}
                  <span className="text-sm font-mono text-cyan-400/80">
                    ({stats.testers} tester{stats.testers === 1 ? '' : 's'})
                  </span>
                </div>
              </div>
              <Wrench className="size-5 text-cyan-300" />
            </div>

            <div className="bg-[#070c18]/95 border border-amber-400/25 p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-amber-300/85">
                  Admin Accounts
                </div>
                <div className="font-display text-2xl font-extrabold text-amber-200 tabular-nums mt-0.5">
                  {stats.admins}
                </div>
              </div>
              <Crown className="size-5 text-amber-300" />
            </div>
          </div>

          {/* Role Authorization Legend */}
          <div className="bg-[#070c18]/90 border border-white/[0.08] px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-mono text-slate-400">
            <span>
              <strong className="text-slate-200">Player:</strong> Arena, Campaign, Loadouts
            </span>
            <span>
              <strong className="text-cyan-300">Dev Tester:</strong> + Create &amp; save new maps
            </span>
            <span>
              <strong className="text-amber-300">House Admin:</strong> + SPA Admin, Campaign
              Builder, Edit/Delete existing maps &amp; blueprints
            </span>
            <span>
              <strong className="text-rose-300">Super Admin:</strong> + Accounts &amp; Role Control
              (owner-locked)
            </span>
          </div>

          {/* Feedback Banners */}
          {error && (
            <div className="px-3.5 py-2 bg-rose-500/15 border border-rose-400/45 text-rose-200 font-mono text-xs flex items-center gap-2">
              <ShieldAlert className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="px-3.5 py-2 bg-emerald-500/14 border border-emerald-400/40 text-emerald-200 font-mono text-xs flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search username or ID..."
                className="h-8 pl-8 bg-[#070c18] border-white/15 text-xs font-mono text-slate-100 rounded-none"
              />
            </div>

            <Select
              value={roleFilter}
              onValueChange={(val) => setRoleFilter((val as RoleFilter) || 'all')}
            >
              <SelectTrigger className="h-8 w-[155px] bg-[#070c18] border-white/15 text-xs font-mono rounded-none">
                <SelectValue placeholder="All Roles" />
              </SelectTrigger>
              <SelectContent className="bg-[#070c18] border-white/15 font-mono text-xs">
                <SelectItem value="all">All Roles</SelectItem>
                <SelectItem value="super_admin">Super Admin</SelectItem>
                <SelectItem value="house_admin">House Admin</SelectItem>
                <SelectItem value="dev_tester">Dev Tester</SelectItem>
                <SelectItem value="player">Player</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(val) => setStatusFilter((val as StatusFilter) || 'all')}
            >
              <SelectTrigger className="h-8 w-[150px] bg-[#070c18] border-white/15 text-xs font-mono rounded-none">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent className="bg-[#070c18] border-white/15 font-mono text-xs">
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="online">Online Now</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Accounts Table */}
          <div className="bg-[#070c18]/95 border border-white/[0.1] overflow-x-auto">
            <table className="w-full text-left border-collapse font-mono text-xs">
              <thead className="bg-white/[0.04] border-b border-white/[0.08] text-[10px] uppercase tracking-[0.14em] text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">ID</th>
                  <th className="px-3 py-2.5">Commander</th>
                  <th className="px-3 py-2.5">Live Presence</th>
                  <th className="px-3 py-2.5">Authorization Role</th>
                  <th className="px-3 py-2.5">Account Status</th>
                  <th className="px-3 py-2.5">Last Login</th>
                  <th className="px-3 py-2.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] tabular-nums">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      Loading PostgreSQL player accounts...
                    </td>
                  </tr>
                ) : filteredPlayers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No matching accounts found.
                    </td>
                  </tr>
                ) : (
                  filteredPlayers.map((acc) => {
                    const isSelf = acc.playerId === player.id;
                    const isProtected = isSelf || acc.role === 'super_admin';
                    const isBusy = !!busyById[acc.playerId];
                    return (
                      <tr
                        key={acc.playerId}
                        className={`${
                          !acc.isActive
                            ? 'bg-rose-950/20 text-slate-400'
                            : acc.online
                            ? 'bg-emerald-500/[0.04] hover:bg-emerald-500/[0.07]'
                            : 'hover:bg-white/[0.025]'
                        }`}
                      >
                        <td className="px-3 py-2.5 text-slate-500">#{acc.playerId}</td>

                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="font-sans font-semibold text-sm text-white">
                              {acc.username}
                            </span>
                            {isSelf && (
                              <Badge
                                variant="outline"
                                className="h-4 px-1.5 bg-rose-500/20 border-rose-400/50 text-rose-200 text-[9px] font-bold"
                              >
                                YOU
                              </Badge>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2.5">
                          {acc.online ? (
                            <div className="inline-flex items-center gap-1.5 text-emerald-300">
                              <span className="size-2 rounded-full bg-emerald-400 animate-pulse" />
                              <span className="uppercase font-bold text-[10px]">
                                {acc.currentPhase || 'connected'}
                              </span>
                              {acc.currentRoomId && (
                                <span className="text-slate-400 text-[10px]">
                                  · {acc.currentRoomId}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500 text-[11px]">Offline</span>
                          )}
                        </td>

                        <td className="px-3 py-2.5">
                          {isProtected ? (
                            <Badge
                              variant="outline"
                              className={`h-6 px-2 text-[10px] font-bold uppercase ${ROLE_BADGE_CLASSES[acc.role]}`}
                            >
                              {ROLE_LABELS[acc.role]} (Locked)
                            </Badge>
                          ) : (
                            <Select
                              value={acc.role}
                              disabled={isBusy}
                              onValueChange={(next) => {
                                const nextRole = next as AssignableRole;
                                if (!nextRole || nextRole === acc.role) return;
                                void applyAccountUpdate(
                                  acc,
                                  { role: nextRole },
                                  `role updated to ${ROLE_LABELS[nextRole]}`
                                );
                              }}
                            >
                              <SelectTrigger
                                className={`h-7 w-[142px] rounded-none border text-[11px] font-bold ${ROLE_BADGE_CLASSES[acc.role]}`}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-[#070c18] border-white/15 font-mono text-xs">
                                <SelectItem value="player">Player</SelectItem>
                                <SelectItem value="dev_tester">Dev Tester</SelectItem>
                                <SelectItem value="house_admin">House Admin</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <Switch
                              checked={acc.isActive}
                              disabled={isProtected || isBusy}
                              onCheckedChange={(checked) => {
                                if (!checked) {
                                  setConfirmSuspendTarget(acc);
                                } else {
                                  void applyAccountUpdate(
                                    acc,
                                    { isActive: true },
                                    'account reactivated'
                                  );
                                }
                              }}
                            />
                            <Badge
                              variant="outline"
                              className={
                                acc.isActive
                                  ? 'h-5 px-1.5 bg-emerald-500/15 border-emerald-400/40 text-emerald-300 text-[10px] font-bold'
                                  : 'h-5 px-1.5 bg-rose-500/18 border-rose-400/45 text-rose-300 text-[10px] font-bold'
                              }
                            >
                              {acc.isActive ? 'Active' : 'Suspended'}
                            </Badge>
                          </div>
                        </td>

                        <td className="px-3 py-2.5 text-slate-300">
                          {formatTimestamp(acc.lastLoginAt)}
                        </td>

                        <td className="px-3 py-2.5 text-slate-400">
                          {formatTimestamp(acc.createdAt)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </ScrollArea>

      {/* Suspend Confirmation Dialog */}
      <Dialog
        open={confirmSuspendTarget !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmSuspendTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md border-rose-400/40 bg-[#070c18] p-6 gap-4">
          <DialogHeader className="border-b border-white/[0.08] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-rose-300 flex items-center gap-1.5">
              <ShieldAlert className="size-3.5" />
              <span>Revoke Account Access</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-white">
              Suspend {confirmSuspendTarget?.username}?
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-300 leading-relaxed">
            Suspending this account immediately blocks login, WebSocket room entry, and all
            authenticated API calls in PostgreSQL until you reactivate it.
          </p>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmSuspendTarget(null)}
              className="bg-white/[0.05] border-white/15 text-slate-200 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                const target = confirmSuspendTarget;
                setConfirmSuspendTarget(null);
                if (target) {
                  void applyAccountUpdate(target, { isActive: false }, 'account suspended');
                }
              }}
              className="cursor-pointer"
            >
              Suspend Account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
