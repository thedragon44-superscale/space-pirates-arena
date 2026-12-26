// src/components/admin/accountsAdmin/AccountsAdminDashboard.tsx
// Owner-exclusive (super_admin + Admin Release) PostgreSQL Accounts, Credentials & Password Schema Dashboard.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Coins,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ChamferButton, SecondaryWorkbenchBar } from '@/components/ui/tactical';
import { useSubmodeTag } from '../../../config/shellStore';
import { type LoreNavalRank, fetchSPALoreAI } from '../../../services/spaService';
import {
  type PasswordSchema,
  type PlayerProfile,
  type PlayerSession,
  adminFetchPasswordSchema,
  adminListPlayers,
  adminUpdatePlayer,
  isSuperAdminRole,
} from '../../../services/walletService';
import type { DeckOpsSuiteId } from '../../common/DeckOpsSwitcher';
import { AccountPilotInventoryModal } from '../AccountPilotInventoryModal';
import { AccountSpaceBucksModal, SpaceBucksBundlesModal } from '../AccountSpaceBucksModal';
import { EngineeringBayBackdrop, EngineeringSuitePills } from '../EngineeringSuiteBar';
import { AdminConfirmDialog } from '../ui';
import {
  DEFAULT_PASSWORD_SCHEMA,
  ROLE_LABELS,
  ROLE_SORT_WEIGHT,
  type AccountsStats,
  type AssignableRole,
  type IssuedCredentialNotice,
  type NavalRankOption,
  type PendingAdminPromotion,
  type RoleFilter,
  type SortDir,
  type SortField,
  type StatusFilter,
} from './accountsAdminUtils';
import { AccountsKpiAndBanners } from './AccountsKpiAndBanners';
import { AccountsLedgerTable } from './AccountsLedgerTable';
import { MintAccountDialog } from './dialogs/MintAccountDialog';
import { EditAccountDialog } from './dialogs/EditAccountDialog';
import { RotatePasswordDialog } from './dialogs/RotatePasswordDialog';
import { PasswordSchemaDialog } from './dialogs/PasswordSchemaDialog';

export interface AccountsAdminDashboardProps {
  player: PlayerSession;
  onBackToMenu: () => void;
  onSelectSuite?: (suite: DeckOpsSuiteId) => void;
}

export const AccountsAdminDashboard: React.FC<AccountsAdminDashboardProps> = ({
  player,
  onBackToMenu,
  onSelectSuite,
}) => {
  useSubmodeTag('Accounts Admin');
  const isSuperAdmin = isSuperAdminRole(player.role);

  const [players, setPlayers] = useState<PlayerProfile[]>([]);
  const [navalRanks, setNavalRanks] = useState<LoreNavalRank[]>([]);
  const navalRankOptions = useMemo<NavalRankOption[]>(
    () => [
      { value: '0', label: 'Unassigned', colorDot: '#7b8799' },
      ...navalRanks.map((r) => ({
        value: String(r.rankId),
        label: `${r.abbreviation} · ${r.title}`,
        colorDot: '#00e5ff',
      })),
    ],
    [navalRanks]
  );

  const [passwordSchema, setPasswordSchema] = useState<PasswordSchema>(DEFAULT_PASSWORD_SCHEMA);
  const [schemaSample, setSchemaSample] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [autoPoll, setAutoPoll] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [issuedCred, setIssuedCred] = useState<IssuedCredentialNotice | null>(null);
  const [busyById, setBusyById] = useState<Record<number, boolean>>({});

  const [search, setSearch] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortField, setSortField] = useState<SortField>('id');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const [mintOpen, setMintOpen] = useState<boolean>(false);
  const [editTarget, setEditTarget] = useState<PlayerProfile | null>(null);
  const [rotateTarget, setRotateTarget] = useState<PlayerProfile | null>(null);
  const [schemaOpen, setSchemaOpen] = useState<boolean>(false);
  const [confirmSuspendTarget, setConfirmSuspendTarget] = useState<PlayerProfile | null>(null);
  const [pendingAdminPromotion, setPendingAdminPromotion] =
    useState<PendingAdminPromotion | null>(null);
  const [promotionBusy, setPromotionBusy] = useState<boolean>(false);
  const [inventoryTarget, setInventoryTarget] = useState<PlayerProfile | null>(null);
  const [walletTarget, setWalletTarget] = useState<PlayerProfile | null>(null);
  const [bundlesModalOpen, setBundlesModalOpen] = useState(false);

  const mountedRef = useRef<boolean>(true);
  const playersVersionRef = useRef<number>(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadPlayers = useCallback(
    async (silent = false) => {
      if (!isSuperAdmin) return;
      const reqVer = ++playersVersionRef.current;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setError(null);
      }
      try {
        const list = await adminListPlayers();
        if (!mountedRef.current || playersVersionRef.current !== reqVer) return;
        setPlayers(list);
      } catch (err) {
        if (!mountedRef.current || playersVersionRef.current !== reqVer) return;
        setError(err instanceof Error ? err.message : 'Failed to load accounts');
      } finally {
        if (mountedRef.current && playersVersionRef.current === reqVer) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [isSuperAdmin]
  );

  // Initial load: players + PostgreSQL naval ranks + PostgreSQL password schema
  useEffect(() => {
    if (!isSuperAdmin) return;
    void loadPlayers(false);
    fetchSPALoreAI(false)
      .then((lore) => {
        if (mountedRef.current && lore?.ranks) {
          setNavalRanks([...lore.ranks].sort((a, b) => a.rankOrder - b.rankOrder));
        }
      })
      .catch(() => {});
    adminFetchPasswordSchema()
      .then(({ schema, sample }) => {
        if (!mountedRef.current) return;
        setPasswordSchema(schema);
        setSchemaSample(sample);
      })
      .catch(() => {});
  }, [isSuperAdmin, loadPlayers]);

  useEffect(() => {
    if (!isSuperAdmin || !autoPoll) return;
    const id = window.setInterval(() => {
      void loadPlayers(true);
    }, 10000);
    return () => window.clearInterval(id);
  }, [isSuperAdmin, autoPoll, loadPlayers]);

  const applyQuickRowUpdate = useCallback(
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
        if (!mountedRef.current) return;
        playersVersionRef.current++;
        setPlayers((prev) =>
          prev.map((row) => (row.playerId === updated.playerId ? updated : row))
        );
        setNotice(`${target.username}: ${summary}`);
      } catch (err) {
        if (!mountedRef.current) return;
        setError(err instanceof Error ? err.message : 'Failed to update account');
      } finally {
        if (mountedRef.current) {
          setBusyById((prev) => ({ ...prev, [target.playerId]: false }));
        }
      }
    },
    []
  );

  const stats = useMemo<AccountsStats>(() => {
    let active = 0;
    let suspended = 0;
    let online = 0;
    let testers = 0;
    let admins = 0;
    let totalBalanceCents = 0;
    for (const p of players) {
      if (p.isActive) active++;
      else suspended++;
      if (p.online) online++;
      if (p.role === 'dev_tester') testers++;
      if (p.role === 'house_admin' || p.role === 'super_admin') admins++;
      totalBalanceCents += p.balanceCents ?? 0;
    }
    return { total: players.length, active, suspended, online, testers, admins, totalBalanceCents };
  }, [players]);

  const toggleSort = useCallback((field: SortField) => {
    setSortField((prevField) => {
      if (prevField === field) {
        setSortDir((prevDir) => (prevDir === 'asc' ? 'desc' : 'asc'));
        return prevField;
      }
      setSortDir(
        field === 'balance' || field === 'lastLogin' || field === 'presence' || field === 'role'
          ? 'desc'
          : 'asc'
      );
      return field;
    });
  }, []);

  const hasActiveFilters = Boolean(search.trim()) || roleFilter !== 'all' || statusFilter !== 'all';

  const resetFilters = useCallback(() => {
    setSearch('');
    setRoleFilter('all');
    setStatusFilter('all');
  }, []);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = players.filter((p) => {
      if (roleFilter === 'admins') {
        if (p.role !== 'house_admin' && p.role !== 'super_admin') return false;
      } else if (roleFilter !== 'all' && p.role !== roleFilter) {
        return false;
      }
      if (statusFilter === 'online' && !p.online) return false;
      if (statusFilter === 'active' && !p.isActive) return false;
      if (statusFilter === 'suspended' && p.isActive) return false;
      if (
        q &&
        !p.username.toLowerCase().includes(q) &&
        !String(p.playerId).includes(q) &&
        !(p.adminNotes || '').toLowerCase().includes(q) &&
        !(p.rankTitle || '').toLowerCase().includes(q) &&
        !(p.rankAbbreviation || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'id':
          cmp = a.playerId - b.playerId;
          break;
        case 'username':
          cmp = a.username.localeCompare(b.username, undefined, { sensitivity: 'base' });
          break;
        case 'presence': {
          const pa = a.online ? 1 : 0;
          const pb = b.online ? 1 : 0;
          cmp = pa - pb || (a.currentPhase || '').localeCompare(b.currentPhase || '');
          break;
        }
        case 'role':
          cmp = ROLE_SORT_WEIGHT[a.role] - ROLE_SORT_WEIGHT[b.role];
          break;
        case 'balance':
          cmp = (a.balanceCents ?? 0) - (b.balanceCents ?? 0);
          break;
        case 'lastLogin': {
          const ta = a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0;
          const tb = b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : 0;
          cmp = ta - tb;
          break;
        }
      }
      return cmp !== 0 ? cmp * dir : a.playerId - b.playerId;
    });
  }, [players, search, roleFilter, statusFilter, sortField, sortDir]);

  if (!isSuperAdmin) {
    return (
      <div className="h-full w-full bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
        <ShieldAlert className="size-10 text-[var(--spa-danger)]" />
        <div className="font-display text-xl font-bold uppercase tracking-[0.12em] text-[var(--spa-danger)]">
          Super Admin Authorization Required
        </div>
        <p className="text-xs font-mono text-[var(--spa-text-secondary)] text-center max-w-md">
          Accounts &amp; Authorization Management is restricted strictly to the primary super_admin
          account verified in PostgreSQL.
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={onBackToMenu}
          className="rounded-none bg-[var(--spa-surface-bulkhead)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] transition-colors duration-75 ease-linear cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
          <span>Back to Command Bridge</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05070d] text-[var(--spa-text-primary)] flex flex-col select-none">
      <EngineeringBayBackdrop />

      {/* Standardized h-10 SecondaryWorkbenchBar */}
      <SecondaryWorkbenchBar
        accent="magenta"
        left={
          <>
            <EngineeringSuitePills
              player={player}
              activeSuite="accounts-admin"
              onSelectSuite={onSelectSuite}
            />
            <div className="hidden lg:block h-4 w-px bg-[var(--spa-border-dim)] shrink-0" />
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="size-3.5 text-[var(--spa-danger)] shrink-0" />
              <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] truncate">
                Accounts Command Ledger
              </span>
              <span className="hidden 2xl:inline text-[10px] font-mono text-[var(--spa-text-muted)] truncate">
                · RBAC · {player.username}
              </span>
            </div>
          </>
        }
        right={
          <>
            <ChamferButton
              type="button"
              variant="primary"
              size="xs"
              onClick={() => setMintOpen(true)}
              className="h-7"
            >
              <UserPlus className="size-3.5" />
              <span>Mint Account</span>
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={() => setSchemaOpen(true)}
              className="h-7"
            >
              <SlidersHorizontal className="size-3" />
              <span className="hidden sm:inline">PW Schema</span>
            </ChamferButton>
            <label className="hidden md:inline-flex items-center gap-1.5 px-1.5 text-[10px] font-mono text-[var(--spa-text-secondary)] cursor-pointer">
              <Switch checked={autoPoll} onCheckedChange={setAutoPoll} />
              <span>10s</span>
            </label>
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={() => setBundlesModalOpen(true)}
              className="h-7"
            >
              <Coins className="size-3 text-[var(--spa-amber-hot)]" />
              <span className="hidden sm:inline">Bundles</span>
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="ghost"
              size="xs"
              disabled={refreshing || loading}
              onClick={() => void loadPlayers(true)}
              className="h-7 bg-[var(--spa-border-dim)]"
              title="Refresh Accounts"
            >
              <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </ChamferButton>
          </>
        }
      />

      <TooltipProvider delay={180}>
        <div className="relative z-10 flex-1 min-h-0 overflow-hidden flex flex-col">
          <div className="w-full max-w-[1800px] mx-auto px-4 lg:px-6 py-3 flex-1 min-h-0 flex flex-col gap-2.5">
            <AccountsKpiAndBanners
              stats={stats}
              roleFilter={roleFilter}
              statusFilter={statusFilter}
              hasActiveFilters={hasActiveFilters}
              schemaSample={schemaSample}
              issuedCred={issuedCred}
              error={error}
              notice={notice}
              onResetFilters={resetFilters}
              onToggleStatusFilter={(s) => setStatusFilter((cur) => (cur === s ? 'all' : s))}
              onToggleRoleFilter={(r) => setRoleFilter((cur) => (cur === r ? 'all' : r))}
              onOpenSchemaDialog={() => setSchemaOpen(true)}
              onDismissIssuedCred={() => setIssuedCred(null)}
              onDismissError={() => setError(null)}
              onDismissNotice={() => setNotice(null)}
            />

            <AccountsLedgerTable
              players={filteredPlayers}
              totalCount={stats.total}
              loading={loading}
              currentPlayerId={player.id}
              busyById={busyById}
              search={search}
              roleFilter={roleFilter}
              statusFilter={statusFilter}
              hasActiveFilters={hasActiveFilters}
              sortField={sortField}
              sortDir={sortDir}
              onSearchChange={setSearch}
              onRoleFilterChange={setRoleFilter}
              onStatusFilterChange={setStatusFilter}
              onResetFilters={resetFilters}
              onToggleSort={toggleSort}
              onQuickRoleChange={(acc, nextRole) => {
                if (nextRole === 'house_admin' && acc.role !== 'house_admin') {
                  setPendingAdminPromotion({ kind: 'row', target: acc, nextRole });
                  return;
                }
                void applyQuickRowUpdate(
                  acc,
                  { role: nextRole },
                  `role updated to ${ROLE_LABELS[nextRole]}`
                );
              }}
              onRequestSuspend={setConfirmSuspendTarget}
              onReactivate={(acc) =>
                void applyQuickRowUpdate(acc, { isActive: true }, 'account reactivated')
              }
              onOpenWallet={setWalletTarget}
              onOpenInventory={setInventoryTarget}
              onOpenEdit={setEditTarget}
              onOpenRotate={setRotateTarget}
            />
          </div>
        </div>
      </TooltipProvider>

      {/* 1. MINT NEW ACCOUNT DIALOG */}
      <MintAccountDialog
        open={mintOpen}
        onOpenChange={setMintOpen}
        navalRankOptions={navalRankOptions}
        schemaSample={schemaSample}
        onRequestAdminPromotion={(username, runConfirmed) =>
          setPendingAdminPromotion({ kind: 'mint', username, runConfirmed })
        }
        onMinted={(created, generatedPassword) => {
          playersVersionRef.current++;
          setPlayers((prev) => [...prev, created]);
          setNotice(`Minted account "${created.username}" (#${created.playerId}).`);
          if (generatedPassword) {
            setIssuedCred({
              actionLabel: 'Minted Account Credentials (Shown Once)',
              username: created.username,
              password: generatedPassword,
            });
          }
        }}
      />

      {/* 2. EDIT ACCOUNT CREDENTIALS DIALOG */}
      <EditAccountDialog
        target={editTarget}
        currentPlayerId={player.id}
        onClose={() => setEditTarget(null)}
        navalRankOptions={navalRankOptions}
        onRequestAdminPromotion={(target, runConfirmed) =>
          setPendingAdminPromotion({ kind: 'edit', target, runConfirmed })
        }
        onUpdated={(updated) => {
          playersVersionRef.current++;
          setPlayers((prev) =>
            prev.map((row) => (row.playerId === updated.playerId ? updated : row))
          );
          setNotice(`Updated account "${updated.username}" (#${updated.playerId}).`);
        }}
      />

      {/* 3. ROTATE / SET PASSWORD DIALOG */}
      <RotatePasswordDialog
        target={rotateTarget}
        currentPlayerId={player.id}
        onClose={() => setRotateTarget(null)}
        schemaSample={schemaSample}
        onRotated={(updated, generatedPassword, refreshedSelf) => {
          playersVersionRef.current++;
          setPlayers((prev) =>
            prev.map((row) => (row.playerId === updated.playerId ? updated : row))
          );
          setNotice(
            `Rotated password for "${updated.username}" — prior sessions revoked${
              refreshedSelf ? ' (your current browser session was refreshed automatically)' : ''
            }.`
          );
          if (generatedPassword) {
            setIssuedCred({
              actionLabel: 'Rotated Password (Shown Once)',
              username: updated.username,
              password: generatedPassword,
            });
          }
        }}
      />

      {/* 4. PASSWORD SCHEMA CONFIGURATOR DIALOG */}
      <PasswordSchemaDialog
        open={schemaOpen}
        onOpenChange={setSchemaOpen}
        passwordSchema={passwordSchema}
        schemaSample={schemaSample}
        onSaved={(schema, sample) => {
          setPasswordSchema(schema);
          setSchemaSample(sample);
          setNotice('Saved PostgreSQL password generator schema.');
        }}
      />

      {/* 5. SUSPEND CONFIRMATION DIALOG */}
      <AdminConfirmDialog
        open={confirmSuspendTarget !== null}
        accent="danger"
        title={
          confirmSuspendTarget ? `Suspend ${confirmSuspendTarget.username}?` : 'Suspend Account'
        }
        description="Suspending this account immediately blocks login, WebSocket room entry, and all authenticated API calls in PostgreSQL until you reactivate it."
        impactItems={
          confirmSuspendTarget
            ? [
                {
                  label: 'Account',
                  value: `${confirmSuspendTarget.username} (#${confirmSuspendTarget.playerId})`,
                  tone: 'danger',
                },
                { label: 'Role', value: ROLE_LABELS[confirmSuspendTarget.role] },
                {
                  label: 'Live Status',
                  value: confirmSuspendTarget.online ? 'CURRENTLY ONLINE' : 'Offline',
                  tone: confirmSuspendTarget.online ? 'amber' : 'default',
                },
              ]
            : undefined
        }
        confirmLabel="Suspend Account"
        onCancel={() => setConfirmSuspendTarget(null)}
        onConfirm={() => {
          const target = confirmSuspendTarget;
          setConfirmSuspendTarget(null);
          if (target) {
            void applyQuickRowUpdate(target, { isActive: false }, 'account suspended');
          }
        }}
      />

      {/* 5B. ADMIN ROLE PROMOTION CONFIRMATION DIALOG (Magenta Security Tier) */}
      <AdminConfirmDialog
        open={pendingAdminPromotion !== null}
        accent="magenta"
        title="Confirm House Admin Elevation"
        description="Granting House Admin privileges unlocks SPA Admin rulesets, Unit/Pilot/Storefront editors, Campaign Studio, and destructive Map editing."
        impactItems={
          pendingAdminPromotion
            ? pendingAdminPromotion.kind === 'mint'
              ? [
                  { label: 'New Account', value: pendingAdminPromotion.username, tone: 'magenta' },
                  { label: 'Assigned Role', value: 'House Admin', tone: 'amber' },
                  { label: 'Access Scope', value: 'SPA Admin + Campaign Studio + Map Edit/Delete' },
                ]
              : [
                  {
                    label: 'Account',
                    value: `${pendingAdminPromotion.target.username} (#${pendingAdminPromotion.target.playerId})`,
                    tone: 'magenta',
                  },
                  {
                    label: 'Role Change',
                    value: `${ROLE_LABELS[pendingAdminPromotion.target.role]} → House Admin`,
                    tone: 'amber',
                  },
                  { label: 'Access Scope', value: 'SPA Admin + Campaign Studio + Map Edit/Delete' },
                ]
            : undefined
        }
        confirmLabel="Grant House Admin"
        busy={promotionBusy}
        onCancel={() => setPendingAdminPromotion(null)}
        onConfirm={async () => {
          const pending = pendingAdminPromotion;
          setPendingAdminPromotion(null);
          if (!pending) return;
          setPromotionBusy(true);
          try {
            if (pending.kind === 'row') {
              await applyQuickRowUpdate(
                pending.target,
                { role: pending.nextRole },
                `role updated to ${ROLE_LABELS[pending.nextRole]}`
              );
            } else {
              await pending.runConfirmed();
            }
          } finally {
            if (mountedRef.current) setPromotionBusy(false);
          }
        }}
      />

      {/* 6. ACCOUNT PILOTS & REQUISITION PACKS GRANT DIALOG */}
      <AccountPilotInventoryModal
        target={inventoryTarget}
        onClose={() => setInventoryTarget(null)}
      />

      {/* 7. SUPER-ADMIN SPACE BUCKS TREASURY DIALOGS */}
      <AccountSpaceBucksModal
        target={walletTarget}
        onClose={() => setWalletTarget(null)}
        onBalanceUpdated={(playerId, nextBalanceCents) => {
          playersVersionRef.current++;
          setPlayers((prev) =>
            prev.map((p) =>
              p.playerId === playerId ? { ...p, balanceCents: nextBalanceCents } : p
            )
          );
        }}
      />
      <SpaceBucksBundlesModal
        open={bundlesModalOpen}
        onClose={() => setBundlesModalOpen(false)}
      />
    </div>
  );
};
