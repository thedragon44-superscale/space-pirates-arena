// src/components/admin/AccountsAdminDashboard.tsx
// Owner-exclusive (super_admin + Admin Release) PostgreSQL Accounts, Credentials & Password Schema Dashboard.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Gift,
  HelpCircle,
  KeyRound,
  Pencil,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  StickyNote,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useSubmodeTag } from '../../config/shellStore';
import { LoreNavalRank, fetchSPALoreAI } from '../../services/spaService';
import {
  PasswordSchema,
  PlayerProfile,
  PlayerRole,
  PlayerSession,
  adminCreatePlayer,
  adminFetchPasswordSchema,
  adminListPlayers,
  adminRotatePlayerPassword,
  adminSavePasswordSchema,
  adminUpdatePlayer,
  isSuperAdminRole,
  persistAuthToken,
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
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ChamferButton, SecondaryWorkbenchBar, TacticalFrame } from '@/components/ui/tactical';
import { formatSpaceBucks } from '../../services/storeService';
import type { DeckOpsSuiteId } from '../common/DeckOpsSwitcher';
import { AccountPilotInventoryModal } from './AccountPilotInventoryModal';
import { AccountSpaceBucksModal, SpaceBucksBundlesModal } from './AccountSpaceBucksModal';
import { EngineeringBayBackdrop, EngineeringSuitePills } from './EngineeringSuiteBar';

export interface AccountsAdminDashboardProps {
  player: PlayerSession;
  onBackToMenu: () => void;
  onSelectSuite?: (suite: DeckOpsSuiteId) => void;
}

type AssignableRole = Exclude<PlayerRole, 'super_admin'>;
type RoleFilter = 'all' | PlayerRole;
type StatusFilter = 'all' | 'online' | 'active' | 'suspended';
type SortField = 'id' | 'username' | 'presence' | 'role' | 'balance' | 'lastLogin';
type SortDir = 'asc' | 'desc';

const ROLE_SORT_WEIGHT: Record<PlayerRole, number> = {
  super_admin: 4,
  house_admin: 3,
  dev_tester: 2,
  player: 1,
};

interface IssuedCredentialNotice {
  actionLabel: string;
  username: string;
  password: string;
}

const DEFAULT_PASSWORD_SCHEMA: PasswordSchema = {
  length: 16,
  includeUppercase: true,
  includeLowercase: true,
  includeDigits: true,
  includeSymbols: true,
  excludeAmbiguous: true,
  symbols: '!@#$%^&*-_=+',
  prefix: '',
  groupSize: 4,
  groupSeparator: '-',
  customPattern: '',
};

const ROLE_LABELS: Record<PlayerRole, string> = {
  super_admin: 'Super Admin',
  house_admin: 'House Admin',
  dev_tester: 'Dev Tester',
  player: 'Player',
};

const ROLE_FILTER_ITEMS: Record<RoleFilter, string> = {
  all: 'All Roles',
  super_admin: 'Super Admin',
  house_admin: 'House Admin',
  dev_tester: 'Dev Tester',
  player: 'Player',
};

const ASSIGNABLE_ROLE_ITEMS: Record<AssignableRole, string> = {
  player: 'Player',
  dev_tester: 'Dev Tester',
  house_admin: 'House Admin',
};

const ROLE_BADGE_CLASSES: Record<PlayerRole, string> = {
  super_admin: 'bg-[var(--spa-danger)]/18 border-[var(--spa-danger)]/55 text-[var(--spa-danger)]',
  house_admin: 'bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/50 text-[var(--spa-amber)]',
  dev_tester: 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/50 text-[var(--spa-cyan)]',
  player: 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)]',
};

function formatTimestamp(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCompactTimestamp(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const datePart = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const timePart = d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${datePart} · ${timePart}`;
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
  const navalRankItems = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = { '0': 'Unassigned' };
    for (const r of navalRanks) {
      map[String(r.rankId)] = `${r.abbreviation} · ${r.title}`;
    }
    return map;
  }, [navalRanks]);
  const [passwordSchema, setPasswordSchema] = useState<PasswordSchema>(DEFAULT_PASSWORD_SCHEMA);
  const [schemaSample, setSchemaSample] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [autoPoll, setAutoPoll] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [issuedCred, setIssuedCred] = useState<IssuedCredentialNotice | null>(null);
  const [copiedKey, setCopiedKey] = useState<'pw' | 'pair' | null>(null);
  const [busyById, setBusyById] = useState<Record<number, boolean>>({});

  const [search, setSearch] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortField, setSortField] = useState<SortField>('id');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [confirmSuspendTarget, setConfirmSuspendTarget] = useState<PlayerProfile | null>(null);

  // Mint Account Dialog state
  const [mintOpen, setMintOpen] = useState<boolean>(false);
  const [mintUsername, setMintUsername] = useState<string>('');
  const [mintRole, setMintRole] = useState<AssignableRole>('dev_tester');
  const [mintActive, setMintActive] = useState<boolean>(true);
  const [mintRankId, setMintRankId] = useState<string>('0');
  const [mintNotes, setMintNotes] = useState<string>('');
  const [mintGeneratePw, setMintGeneratePw] = useState<boolean>(true);
  const [mintManualPw, setMintManualPw] = useState<string>('');
  const [mintBusy, setMintBusy] = useState<boolean>(false);
  const [mintErr, setMintErr] = useState<string | null>(null);

  // Edit Account Dialog state
  const [editTarget, setEditTarget] = useState<PlayerProfile | null>(null);
  const [editUsername, setEditUsername] = useState<string>('');
  const [editRole, setEditRole] = useState<AssignableRole>('player');
  const [editActive, setEditActive] = useState<boolean>(true);
  const [editRankId, setEditRankId] = useState<string>('0');
  const [editNotes, setEditNotes] = useState<string>('');
  const [editBusy, setEditBusy] = useState<boolean>(false);
  const [editErr, setEditErr] = useState<string | null>(null);

  // Rotate Password Dialog state
  const [rotateTarget, setRotateTarget] = useState<PlayerProfile | null>(null);
  const [inventoryTarget, setInventoryTarget] = useState<PlayerProfile | null>(null);
  const [walletTarget, setWalletTarget] = useState<PlayerProfile | null>(null);
  const [bundlesModalOpen, setBundlesModalOpen] = useState(false);
  const [rotateGenerate, setRotateGenerate] = useState<boolean>(true);
  const [rotateManualPw, setRotateManualPw] = useState<string>('');
  const [rotateBusy, setRotateBusy] = useState<boolean>(false);
  const [rotateErr, setRotateErr] = useState<string | null>(null);

  // Password Schema Configurator Dialog state
  const [schemaOpen, setSchemaOpen] = useState<boolean>(false);
  const [schemaDraft, setSchemaDraft] = useState<PasswordSchema>(DEFAULT_PASSWORD_SCHEMA);
  const [schemaLengthInput, setSchemaLengthInput] = useState<string>(
    String(DEFAULT_PASSWORD_SCHEMA.length)
  );
  const [schemaGroupSizeInput, setSchemaGroupSizeInput] = useState<string>(
    String(DEFAULT_PASSWORD_SCHEMA.groupSize)
  );
  const [schemaBusy, setSchemaBusy] = useState<boolean>(false);
  const [schemaErr, setSchemaErr] = useState<string | null>(null);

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
        setSchemaDraft(schema);
        setSchemaLengthInput(String(schema.length));
        setSchemaGroupSizeInput(String(schema.groupSize));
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

  const copyText = useCallback(async (text: string, key: 'pw' | 'pair') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  }, []);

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

  const openMintDialog = () => {
    setMintUsername('');
    setMintRole('dev_tester');
    setMintActive(true);
    setMintRankId('0');
    setMintNotes('');
    setMintGeneratePw(true);
    setMintManualPw('');
    setMintErr(null);
    setMintOpen(true);
  };

  const handleMintSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMintErr(null);
    const trimmed = mintUsername.trim();
    if (trimmed.length < 3) {
      setMintErr('Username must be at least 3 characters.');
      return;
    }
    if (!mintGeneratePw && mintManualPw.length < 4) {
      setMintErr('Manual password must be at least 4 characters.');
      return;
    }

    setMintBusy(true);
    try {
      const parsedRank = Number(mintRankId);
      const { player: created, generatedPassword } = await adminCreatePlayer({
        username: trimmed,
        role: mintRole,
        isActive: mintActive,
        rankId: parsedRank > 0 ? parsedRank : null,
        adminNotes: mintNotes.trim(),
        generatePassword: mintGeneratePw,
        password: mintGeneratePw ? undefined : mintManualPw,
      });
      if (!mountedRef.current) return;
      playersVersionRef.current++;
      setPlayers((prev) => [...prev, created]);
      setMintOpen(false);
      setNotice(`Minted account "${created.username}" (#${created.playerId}).`);
      if (generatedPassword) {
        setIssuedCred({
          actionLabel: 'Minted Account Credentials (Shown Once)',
          username: created.username,
          password: generatedPassword,
        });
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setMintErr(err instanceof Error ? err.message : 'Failed to mint account');
    } finally {
      if (mountedRef.current) setMintBusy(false);
    }
  };

  const openEditDialog = (acc: PlayerProfile) => {
    setEditTarget(acc);
    setEditUsername(acc.username);
    setEditRole(acc.role === 'super_admin' ? 'house_admin' : acc.role);
    setEditActive(acc.isActive);
    setEditRankId(acc.rankId ? String(acc.rankId) : '0');
    setEditNotes(acc.adminNotes || '');
    setEditErr(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setEditErr(null);
    const trimmed = editUsername.trim();
    if (trimmed.length < 3) {
      setEditErr('Username must be at least 3 characters.');
      return;
    }

    setEditBusy(true);
    try {
      const isProtected = editTarget.role === 'super_admin' || editTarget.playerId === player.id;
      const parsedRank = Number(editRankId);
      const updated = await adminUpdatePlayer(editTarget.playerId, {
        username: trimmed,
        role: isProtected ? undefined : editRole,
        isActive: isProtected ? undefined : editActive,
        rankId: Number.isFinite(parsedRank) && parsedRank > 0 ? parsedRank : 0,
        adminNotes: editNotes.trim(),
      });
      if (!mountedRef.current) return;
      playersVersionRef.current++;
      setPlayers((prev) => prev.map((row) => (row.playerId === updated.playerId ? updated : row)));
      setEditTarget(null);
      setNotice(`Updated account "${updated.username}" (#${updated.playerId}).`);
    } catch (err) {
      if (!mountedRef.current) return;
      setEditErr(err instanceof Error ? err.message : 'Failed to update account');
    } finally {
      if (mountedRef.current) setEditBusy(false);
    }
  };

  const openRotateDialog = (acc: PlayerProfile) => {
    setRotateTarget(acc);
    setRotateGenerate(true);
    setRotateManualPw('');
    setRotateErr(null);
  };

  const handleRotateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rotateTarget) return;
    setRotateErr(null);
    if (!rotateGenerate && rotateManualPw.length < 4) {
      setRotateErr('Manual password must be at least 4 characters.');
      return;
    }

    setRotateBusy(true);
    try {
      const { player: updated, generatedPassword, refreshedToken } =
        await adminRotatePlayerPassword({
          playerId: rotateTarget.playerId,
          generatePassword: rotateGenerate,
          password: rotateGenerate ? undefined : rotateManualPw,
        });
      if (refreshedToken) {
        persistAuthToken(refreshedToken);
      }
      if (!mountedRef.current) return;
      playersVersionRef.current++;
      setPlayers((prev) => prev.map((row) => (row.playerId === updated.playerId ? updated : row)));
      setRotateTarget(null);
      setNotice(
        `Rotated password for "${updated.username}" — prior sessions revoked${
          refreshedToken ? ' (your current browser session was refreshed automatically)' : ''
        }.`
      );
      if (generatedPassword) {
        setIssuedCred({
          actionLabel: 'Rotated Password (Shown Once)',
          username: updated.username,
          password: generatedPassword,
        });
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setRotateErr(err instanceof Error ? err.message : 'Failed to rotate password');
    } finally {
      if (mountedRef.current) setRotateBusy(false);
    }
  };

  const openSchemaDialog = () => {
    setSchemaDraft(passwordSchema);
    setSchemaLengthInput(String(passwordSchema.length));
    setSchemaGroupSizeInput(String(passwordSchema.groupSize));
    setSchemaErr(null);
    setSchemaOpen(true);
  };

  const handleSaveSchema = async (e: React.FormEvent) => {
    e.preventDefault();
    setSchemaErr(null);
    const parsedLength = schemaLengthInput.trim() === '' ? NaN : Number(schemaLengthInput.trim());
    const clampedLength = Number.isFinite(parsedLength)
      ? Math.max(8, Math.min(64, Math.round(parsedLength)))
      : Math.max(8, Math.min(64, schemaDraft.length));
    const parsedGroup =
      schemaGroupSizeInput.trim() === '' ? NaN : Number(schemaGroupSizeInput.trim());
    const clampedGroup = Number.isFinite(parsedGroup)
      ? Math.max(0, Math.min(16, Math.round(parsedGroup)))
      : Math.max(0, Math.min(16, schemaDraft.groupSize));
    const payload: PasswordSchema = {
      ...schemaDraft,
      length: clampedLength,
      groupSize: clampedGroup,
    };
    setSchemaDraft(payload);
    setSchemaLengthInput(String(clampedLength));
    setSchemaGroupSizeInput(String(clampedGroup));
    setSchemaBusy(true);
    try {
      const { schema, sample } = await adminSavePasswordSchema(payload);
      if (!mountedRef.current) return;
      setPasswordSchema(schema);
      setSchemaDraft(schema);
      setSchemaLengthInput(String(schema.length));
      setSchemaGroupSizeInput(String(schema.groupSize));
      setSchemaSample(sample);
      setNotice('Saved PostgreSQL password generator schema.');
    } catch (err) {
      if (!mountedRef.current) return;
      setSchemaErr(err instanceof Error ? err.message : 'Failed to save password schema');
    } finally {
      if (mountedRef.current) setSchemaBusy(false);
    }
  };

  const stats = useMemo(() => {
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
      setSortDir(field === 'balance' || field === 'lastLogin' || field === 'presence' || field === 'role' ? 'desc' : 'asc');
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
      if (roleFilter !== 'all' && p.role !== roleFilter) return false;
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
              onClick={openMintDialog}
              className="h-7"
            >
              <UserPlus className="size-3.5" />
              <span>Mint Account</span>
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={openSchemaDialog}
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
          {/* Compact Interactive KPI Strip + RBAC Guide Popover */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={resetFilters}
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
                onClick={() =>
                  setStatusFilter((cur) => (cur === 'online' ? 'all' : 'online'))
                }
                className={`h-8 px-2.5 spa-chamfer-sm border flex items-center gap-2 font-mono text-[11px] spa-snap cursor-pointer ${
                  statusFilter === 'online'
                    ? 'bg-[var(--spa-emerald)]/18 border-[var(--spa-emerald)]/70 text-[var(--spa-emerald)]'
                    : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-emerald)]/30 text-[var(--spa-emerald)] hover:border-[var(--spa-emerald)]/55'
                }`}
                title="Filter online accounts"
              >
                <Radio className={`size-3.5 ${stats.online > 0 ? 'animate-pulse' : ''}`} />
                <span className="uppercase tracking-[0.1em] text-[10px]">Online</span>
                <span className="font-display font-extrabold text-sm spa-tabular">
                  {stats.online}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((cur) => (cur === 'active' ? 'all' : 'active'))
                }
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
                onClick={() =>
                  setStatusFilter((cur) => (cur === 'suspended' ? 'all' : 'suspended'))
                }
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
                onClick={() =>
                  setRoleFilter((cur) => (cur === 'dev_tester' ? 'all' : 'dev_tester'))
                }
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
                onClick={() =>
                  setRoleFilter((cur) => (cur === 'house_admin' ? 'all' : 'house_admin'))
                }
                className={`h-8 px-2.5 spa-chamfer-sm border flex items-center gap-2 font-mono text-[11px] spa-snap cursor-pointer ${
                  roleFilter === 'house_admin'
                    ? 'bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/70 text-[var(--spa-amber)]'
                    : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-amber)]/30 text-[var(--spa-amber)] hover:border-[var(--spa-amber)]/55'
                }`}
                title="Filter House Admins (count includes Super Admins)"
              >
                <Crown className="size-3.5" />
                <span className="uppercase tracking-[0.1em] text-[10px]">Admins</span>
                <span className="font-display font-extrabold text-sm spa-tabular">
                  {stats.admins}
                </span>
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
                        onClick={openSchemaDialog}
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
                    <strong className="text-[var(--spa-text-primary)]">
                      {issuedCred.username}
                    </strong>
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
                  {copiedKey === 'pw' ? (
                    <Check className="size-3.5" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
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
                  onClick={() => setIssuedCred(null)}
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
                onClick={() => setError(null)}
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
                onClick={() => setNotice(null)}
                className="p-0.5 text-[var(--spa-emerald)]/75 hover:text-[var(--spa-emerald)] cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {/* Search, Filter & Result Counter Toolbar */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="relative w-60 lg:w-72">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-[var(--spa-text-muted)]" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search user, #ID, rank, notes..."
                  className="h-8 pl-8 pr-7 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs font-mono text-[var(--spa-text-primary)] rounded-none"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              <Select
                items={ROLE_FILTER_ITEMS}
                value={roleFilter}
                onValueChange={(val) => setRoleFilter((val as RoleFilter) || 'all')}
              >
                <SelectTrigger className="h-8 w-[142px] bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs font-mono rounded-none">
                  <SelectValue placeholder="All Roles" />
                </SelectTrigger>
                <SelectContent className="font-mono text-xs">
                  <SelectItem value="all">All Roles</SelectItem>
                  <SelectItem value="super_admin">Super Admin</SelectItem>
                  <SelectItem value="house_admin">House Admin</SelectItem>
                  <SelectItem value="dev_tester">Dev Tester</SelectItem>
                  <SelectItem value="player">Player</SelectItem>
                </SelectContent>
              </Select>

              {/* 4-Option Segmented Status Filter */}
              <div className="inline-flex items-center spa-chamfer-sm bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] p-0.5 gap-0.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'online', label: 'Online' },
                    { id: 'active', label: 'Active' },
                    { id: 'suspended', label: 'Suspended' },
                  ] as const
                ).map((opt) => {
                  const active = statusFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatusFilter(opt.id)}
                      className={`h-7 px-2.5 spa-chamfer-sm font-mono text-[10px] uppercase tracking-wider spa-snap cursor-pointer ${
                        active
                          ? 'bg-[var(--spa-cyan)]/22 text-[var(--spa-cyan)] font-bold'
                          : 'text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="h-7 px-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-bright)] font-mono text-[10px] uppercase tracking-wider text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] flex items-center gap-1 cursor-pointer"
                >
                  <X className="size-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            <div className="font-mono text-[11px] text-[var(--spa-text-secondary)] spa-tabular shrink-0">
              Showing{' '}
              <strong className="text-[var(--spa-text-primary)]">{filteredPlayers.length}</strong>{' '}
              of <strong className="text-[var(--spa-text-primary)]">{stats.total}</strong>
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
                        onClick={() => toggleSort('id')}
                        className="inline-flex items-center gap-1 hover:text-[var(--spa-text-primary)] cursor-pointer"
                        title="Sort by Player ID"
                      >
                        <span>#</span>
                        {renderSortIcon('id')}
                      </button>
                      <span className="text-[var(--spa-border-dim)]">/</span>
                      <button
                        type="button"
                        onClick={() => toggleSort('username')}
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
                      onClick={() => toggleSort('presence')}
                      className="inline-flex items-center gap-1 hover:text-[var(--spa-text-primary)] cursor-pointer"
                    >
                      <span>Presence</span>
                      {renderSortIcon('presence')}
                    </button>
                  </th>
                  <th className="px-2.5 py-2 font-semibold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('role')}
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
                      onClick={() => toggleSort('balance')}
                      className="inline-flex items-center justify-end gap-1 hover:text-[var(--spa-text-primary)] cursor-pointer ml-auto"
                    >
                      <span>Space Bucks</span>
                      {renderSortIcon('balance')}
                    </button>
                  </th>
                  <th className="px-2.5 py-2 font-semibold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('lastLogin')}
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
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-[var(--spa-text-secondary)]"
                    >
                      Loading PostgreSQL player accounts...
                    </td>
                  </tr>
                ) : filteredPlayers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-[var(--spa-text-muted)]"
                    >
                      No matching accounts found.
                    </td>
                  </tr>
                ) : (
                  filteredPlayers.map((acc) => {
                    const isSelf = acc.playerId === player.id;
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
                              <Badge
                                variant="outline"
                                className="h-4 px-1.5 rounded-none bg-[var(--spa-danger)]/18 border-[var(--spa-danger)]/50 text-[var(--spa-danger)] text-[9px] font-bold shrink-0"
                              >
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
                                  <span className="inline-flex items-center h-5 px-1.5 border border-[var(--spa-cyan)]/35 bg-[var(--spa-cyan)]/10 text-[var(--spa-cyan)] text-[10px] font-semibold cursor-default" />
                                }
                              >
                                {acc.rankAbbreviation ? (
                                  <>
                                    <span>{acc.rankAbbreviation}</span>
                                    <span className="hidden xl:inline text-[var(--spa-text-secondary)] ml-1 font-normal">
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
                              variant="outline"
                              className={`h-6 px-2 rounded-none text-[10px] font-bold uppercase ${ROLE_BADGE_CLASSES[acc.role]}`}
                            >
                              {ROLE_LABELS[acc.role]}
                            </Badge>
                          ) : (
                            <Select
                              items={ASSIGNABLE_ROLE_ITEMS}
                              value={acc.role}
                              disabled={isBusy}
                              onValueChange={(next) => {
                                const nextRole = next as AssignableRole;
                                if (!nextRole || nextRole === acc.role) return;
                                void applyQuickRowUpdate(
                                  acc,
                                  { role: nextRole },
                                  `role updated to ${ROLE_LABELS[nextRole]}`
                                );
                              }}
                            >
                              <SelectTrigger
                                className={`h-7 w-[118px] rounded-none border text-[11px] font-bold ${ROLE_BADGE_CLASSES[acc.role]}`}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-[var(--spa-bg-obsidian)] border-[var(--spa-border-dim)] font-mono text-xs">
                                <SelectItem value="player">Player</SelectItem>
                                <SelectItem value="dev_tester">Dev Tester</SelectItem>
                                <SelectItem value="house_admin">House Admin</SelectItem>
                              </SelectContent>
                            </Select>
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
                                  setConfirmSuspendTarget(acc);
                                } else {
                                  void applyQuickRowUpdate(
                                    acc,
                                    { isActive: true },
                                    'account reactivated'
                                  );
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
                                  onClick={() => setWalletTarget(acc)}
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
                              <div>
                                PW Updated: {formatTimestamp(acc.passwordUpdatedAt)}
                              </div>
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
                                    onClick={() => setInventoryTarget(acc)}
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
                                    onClick={() => openEditDialog(acc)}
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
                                    onClick={() => openRotateDialog(acc)}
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
        </div>
      </div>
      </TooltipProvider>

      {/* 1. MINT NEW ACCOUNT DIALOG */}
      <Dialog open={mintOpen} onOpenChange={setMintOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] p-0 border-0 bg-transparent shadow-none overflow-hidden">
          <TacticalFrame
            variant="bulkhead"
            chamfer="md"
            accent="emerald"
            className="w-full max-h-[90vh]"
            contentClassName="p-6 flex flex-col gap-4 overflow-y-auto"
          >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-emerald)] flex items-center gap-1.5">
              <UserPlus className="size-3.5" />
              <span>PostgreSQL Account Provisioning</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Mint New Account
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleMintSubmit} className="flex flex-col gap-3.5 font-mono text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] uppercase text-slate-400">Username</Label>
                <Input
                  value={mintUsername}
                  onChange={(e) => setMintUsername(e.target.value)}
                  placeholder="tester01"
                  required
                  className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] uppercase text-slate-400">Authorization Role</Label>
                <Select
                  items={ASSIGNABLE_ROLE_ITEMS}
                  value={mintRole}
                  onValueChange={(v) => setMintRole((v as AssignableRole) || 'player')}
                >
                  <SelectTrigger className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-[#070c18] border-white/15 font-mono text-xs">
                    <SelectItem value="player">Player</SelectItem>
                    <SelectItem value="dev_tester">Dev Tester</SelectItem>
                    <SelectItem value="house_admin">House Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] uppercase text-slate-400">Naval Rank</Label>
                <Select
                  items={navalRankItems}
                  value={mintRankId}
                  onValueChange={(v) => setMintRankId(v || '0')}
                >
                  <SelectTrigger className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none">
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                  <SelectContent className="bg-[#070c18] border-white/15 font-mono text-xs">
                    <SelectItem value="0">Unassigned</SelectItem>
                    {navalRanks.map((r) => (
                      <SelectItem key={r.rankId} value={String(r.rankId)}>
                        {r.abbreviation} · {r.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <label className="h-8 px-2.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex items-center justify-between cursor-pointer">
                <span className="text-[11px] text-slate-300">Account Active</span>
                <Switch checked={mintActive} onCheckedChange={setMintActive} />
              </label>
            </div>

            <div className="flex flex-col gap-2 p-3 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-[11px] text-amber-200 font-bold">
                  Auto-Generate via Active Password Schema
                </span>
                <Switch checked={mintGeneratePw} onCheckedChange={setMintGeneratePw} />
              </label>
              {mintGeneratePw ? (
                <div className="text-[10px] text-slate-400">
                  Uses server <code className="text-cyan-300">crypto/rand</code> + your saved schema
                  (e.g. <code className="text-amber-200">{schemaSample || 'SPA-****'}</code>).
                  One-time password will be displayed after creation.
                </div>
              ) : (
                <Input
                  type="text"
                  value={mintManualPw}
                  onChange={(e) => setMintManualPw(e.target.value)}
                  placeholder="Enter initial password (min 4 chars)..."
                  className="h-8 bg-[#070c18] border-white/15 text-xs rounded-none"
                />
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label className="text-[10px] uppercase text-slate-400">
                Private Admin Notes (super_admin only)
              </Label>
              <Textarea
                value={mintNotes}
                onChange={(e) => setMintNotes(e.target.value)}
                rows={2}
                placeholder="e.g., Friend dev tester account"
                className="bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none"
              />
            </div>

            {mintErr && (
              <div className="px-2.5 py-1.5 bg-rose-500/15 border border-rose-400/45 text-rose-200 text-[11px]">
                {mintErr}
              </div>
            )}

            <DialogFooter className="gap-2 pt-1">
              <ChamferButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setMintOpen(false)}
                className="bg-[var(--spa-border-dim)]"
              >
                Cancel
              </ChamferButton>
              <ChamferButton
                type="submit"
                size="sm"
                variant="primary"
                disabled={mintBusy}
              >
                {mintBusy ? 'Minting...' : 'Mint Account'}
              </ChamferButton>
            </DialogFooter>
          </form>
          </TacticalFrame>
        </DialogContent>
      </Dialog>

      {/* 2. EDIT ACCOUNT CREDENTIALS DIALOG */}
      <Dialog
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[90vh] p-0 border-0 bg-transparent shadow-none overflow-hidden">
          <TacticalFrame
            variant="bulkhead"
            chamfer="md"
            accent="cyan"
            className="w-full max-h-[90vh]"
            contentClassName="p-6 flex flex-col gap-4 overflow-y-auto"
          >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)] flex items-center gap-1.5">
              <Pencil className="size-3.5" />
              <span>Account #{editTarget?.playerId}</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Edit {editTarget?.username}
            </DialogTitle>
          </DialogHeader>

          {editTarget && (
            <form onSubmit={handleEditSubmit} className="flex flex-col gap-3.5 font-mono text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-[10px] uppercase text-slate-400">Username</Label>
                  <Input
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    required
                    className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label className="text-[10px] uppercase text-slate-400">Authorization Role</Label>
                  {editTarget.role === 'super_admin' || editTarget.playerId === player.id ? (
                    <div className="h-8 px-2.5 bg-[#040814] border border-rose-400/35 text-rose-200 flex items-center text-[11px] font-bold">
                      {ROLE_LABELS[editTarget.role]} (Protected)
                    </div>
                  ) : (
                    <Select
                      items={ASSIGNABLE_ROLE_ITEMS}
                      value={editRole}
                      onValueChange={(v) => setEditRole((v as AssignableRole) || 'player')}
                    >
                      <SelectTrigger className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-[#070c18] border-white/15 font-mono text-xs">
                        <SelectItem value="player">Player</SelectItem>
                        <SelectItem value="dev_tester">Dev Tester</SelectItem>
                        <SelectItem value="house_admin">House Admin</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-[10px] uppercase text-slate-400">Naval Rank</Label>
                  <Select
                    items={navalRankItems}
                    value={editRankId}
                    onValueChange={(v) => setEditRankId(v || '0')}
                  >
                    <SelectTrigger className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none">
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                    <SelectContent className="bg-[#070c18] border-white/15 font-mono text-xs">
                      <SelectItem value="0">Unassigned</SelectItem>
                      {navalRanks.map((r) => (
                        <SelectItem key={r.rankId} value={String(r.rankId)}>
                          {r.abbreviation} · {r.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <label className="h-8 px-2.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex items-center justify-between cursor-pointer">
                  <span className="text-[11px] text-slate-300">Account Active</span>
                  <Switch
                    checked={editActive}
                    disabled={editTarget.role === 'super_admin' || editTarget.playerId === player.id}
                    onCheckedChange={setEditActive}
                  />
                </label>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] uppercase text-slate-400">
                  Private Admin Notes (super_admin only)
                </Label>
                <Textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  rows={2}
                  className="bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none"
                />
              </div>

              {editErr && (
                <div className="px-2.5 py-1.5 bg-rose-500/15 border border-rose-400/45 text-rose-200 text-[11px]">
                  {editErr}
                </div>
              )}

              <DialogFooter className="gap-2 pt-1">
                <ChamferButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditTarget(null)}
                  className="bg-[var(--spa-border-dim)]"
                >
                  Cancel
                </ChamferButton>
                <ChamferButton
                  type="submit"
                  size="sm"
                  variant="telemetry"
                  disabled={editBusy}
                >
                  {editBusy ? 'Saving...' : 'Save Credentials'}
                </ChamferButton>
              </DialogFooter>
            </form>
          )}
          </TacticalFrame>
        </DialogContent>
      </Dialog>

      {/* 3. ROTATE / SET PASSWORD DIALOG */}
      <Dialog
        open={rotateTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRotateTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md max-h-[90vh] p-0 border-0 bg-transparent shadow-none overflow-hidden">
          <TacticalFrame
            variant="bulkhead"
            chamfer="md"
            accent="amber"
            className="w-full max-h-[90vh]"
            contentClassName="p-6 flex flex-col gap-4 overflow-y-auto"
          >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber)] flex items-center gap-1.5">
              <KeyRound className="size-3.5" />
              <span>Rotate Password &amp; Revoke Prior Sessions</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              {rotateTarget?.username}
            </DialogTitle>
          </DialogHeader>

          {rotateTarget && (
            <form onSubmit={handleRotateSubmit} className="flex flex-col gap-3.5 font-mono text-xs">
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Rotating this password immediately bumps{' '}
                <code className="text-amber-200">token_version</code> in PostgreSQL, invalidating
                every existing session token for{' '}
                <strong className="text-white">{rotateTarget.username}</strong>.
                {rotateTarget.playerId === player.id && (
                  <span className="text-emerald-300">
                    {' '}
                    Your current browser session will stay logged in with a refreshed token.
                  </span>
                )}
              </p>

              <div className="flex flex-col gap-2 p-3 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[11px] text-amber-200 font-bold">
                    Generate Random via Schema
                  </span>
                  <Switch checked={rotateGenerate} onCheckedChange={setRotateGenerate} />
                </label>
                {rotateGenerate ? (
                  <div className="text-[10px] text-slate-400">
                    Server generates a fresh cryptographic password from your active PostgreSQL
                    schema (sample: <code className="text-amber-200">{schemaSample || '—'}</code>).
                  </div>
                ) : (
                  <Input
                    type="text"
                    value={rotateManualPw}
                    onChange={(e) => setRotateManualPw(e.target.value)}
                    placeholder="Enter new password (min 4 chars)..."
                    className="h-8 bg-[#070c18] border-white/15 text-xs rounded-none"
                  />
                )}
              </div>

              {rotateErr && (
                <div className="px-2.5 py-1.5 bg-rose-500/15 border border-rose-400/45 text-rose-200 text-[11px]">
                  {rotateErr}
                </div>
              )}

              <DialogFooter className="gap-2 pt-1">
                <ChamferButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setRotateTarget(null)}
                  className="bg-[var(--spa-border-dim)]"
                >
                  Cancel
                </ChamferButton>
                <ChamferButton
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={rotateBusy}
                >
                  {rotateBusy ? 'Rotating...' : 'Rotate Password'}
                </ChamferButton>
              </DialogFooter>
            </form>
          )}
          </TacticalFrame>
        </DialogContent>
      </Dialog>

      {/* 4. PASSWORD SCHEMA CONFIGURATOR DIALOG */}
      <Dialog open={schemaOpen} onOpenChange={setSchemaOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] p-0 border-0 bg-transparent shadow-none overflow-hidden">
          <TacticalFrame
            variant="bulkhead"
            chamfer="md"
            accent="amber"
            className="w-full max-h-[90vh]"
            contentClassName="p-6 flex flex-col gap-4 overflow-y-auto"
          >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber)] flex items-center gap-1.5">
              <SlidersHorizontal className="size-3.5" />
              <span>PostgreSQL admin_password_schema</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Password Generator Schema
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveSchema} className="flex flex-col gap-3.5 font-mono text-xs">
            {/* Live Sample Preview */}
            <div className="px-3 py-2.5 bg-[#040814] border border-amber-400/30 flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase text-slate-400">Live Server Preview:</span>
              <code className="text-sm font-bold text-amber-200 select-text truncate">
                {schemaSample || 'Save schema to generate preview'}
              </code>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] uppercase text-slate-400">Length (8–64)</Label>
                <Input
                  type="text"
                  inputMode="numeric"
                  value={schemaLengthInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (!/^\d*$/.test(raw)) return;
                    setSchemaLengthInput(raw);
                    if (raw === '') return;
                    const parsed = Number(raw);
                    if (Number.isFinite(parsed) && parsed >= 8 && parsed <= 64) {
                      setSchemaDraft((prev) => ({ ...prev, length: Math.round(parsed) }));
                    }
                  }}
                  onBlur={() => {
                    const trimmed = schemaLengthInput.trim();
                    if (trimmed === '') {
                      setSchemaLengthInput(String(schemaDraft.length));
                      return;
                    }
                    const parsed = Number(trimmed);
                    const clamped = Number.isFinite(parsed)
                      ? Math.max(8, Math.min(64, Math.round(parsed)))
                      : schemaDraft.length;
                    setSchemaLengthInput(String(clamped));
                    setSchemaDraft((prev) => ({ ...prev, length: clamped }));
                  }}
                  className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] uppercase text-slate-400">Group Size (0 = off)</Label>
                <Input
                  type="text"
                  inputMode="numeric"
                  value={schemaGroupSizeInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (!/^\d*$/.test(raw)) return;
                    setSchemaGroupSizeInput(raw);
                    if (raw === '') return;
                    const parsed = Number(raw);
                    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 16) {
                      setSchemaDraft((prev) => ({ ...prev, groupSize: Math.round(parsed) }));
                    }
                  }}
                  onBlur={() => {
                    const trimmed = schemaGroupSizeInput.trim();
                    if (trimmed === '') {
                      setSchemaGroupSizeInput(String(schemaDraft.groupSize));
                      return;
                    }
                    const parsed = Number(trimmed);
                    const clamped = Number.isFinite(parsed)
                      ? Math.max(0, Math.min(16, Math.round(parsed)))
                      : schemaDraft.groupSize;
                    setSchemaGroupSizeInput(String(clamped));
                    setSchemaDraft((prev) => ({ ...prev, groupSize: clamped }));
                  }}
                  className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] uppercase text-slate-400">Group Separator</Label>
                <Input
                  value={schemaDraft.groupSeparator}
                  maxLength={4}
                  onChange={(e) =>
                    setSchemaDraft((prev) => ({ ...prev, groupSeparator: e.target.value }))
                  }
                  placeholder="-"
                  className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] uppercase text-slate-400">Literal Prefix</Label>
                <Input
                  value={schemaDraft.prefix}
                  maxLength={24}
                  onChange={(e) => setSchemaDraft((prev) => ({ ...prev, prefix: e.target.value }))}
                  placeholder="Optional (e.g. SPA-)"
                  className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] uppercase text-slate-400">Allowed Symbols</Label>
                <Input
                  value={schemaDraft.symbols}
                  onChange={(e) => setSchemaDraft((prev) => ({ ...prev, symbols: e.target.value }))}
                  placeholder="!@#$%^&*-_=+"
                  className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                [
                  ['includeUppercase', 'Uppercase (A-Z)'],
                  ['includeLowercase', 'Lowercase (a-z)'],
                  ['includeDigits', 'Digits (0-9)'],
                  ['includeSymbols', 'Symbols'],
                  ['excludeAmbiguous', 'No O/0/I/l/1'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="px-2.5 py-1.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex items-center justify-between gap-2 cursor-pointer text-[11px] text-slate-300"
                >
                  <span>{label}</span>
                  <Switch
                    checked={schemaDraft[key]}
                    onCheckedChange={(v) => setSchemaDraft((prev) => ({ ...prev, [key]: v }))}
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-col gap-1">
              <Label className="text-[10px] uppercase text-slate-400">
                Custom Pattern Override (Optional — Overrides Length/Grouping When Set)
              </Label>
              <Input
                value={schemaDraft.customPattern}
                maxLength={80}
                onChange={(e) =>
                  setSchemaDraft((prev) => ({ ...prev, customPattern: e.target.value }))
                }
                placeholder="e.g. UUU-LLLL-dddd-SS (leave blank for standard length mode)"
                className="h-8 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-xs rounded-none"
              />
              <div className="text-[10px] text-slate-500">
                Tokens: <code className="text-slate-300">U</code>=upper,{' '}
                <code className="text-slate-300">L</code>=lower,{' '}
                <code className="text-slate-300">d</code>=digit,{' '}
                <code className="text-slate-300">S</code>=symbol,{' '}
                <code className="text-slate-300">A</code>=alphanumeric; other chars kept verbatim.
              </div>
            </div>

            {schemaErr && (
              <div className="px-2.5 py-1.5 bg-rose-500/15 border border-rose-400/45 text-rose-200 text-[11px]">
                {schemaErr}
              </div>
            )}

            <DialogFooter className="gap-2 pt-1">
              <ChamferButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSchemaOpen(false)}
                className="bg-[var(--spa-border-dim)]"
              >
                Close
              </ChamferButton>
              <ChamferButton
                type="submit"
                size="sm"
                variant="primary"
                disabled={schemaBusy}
              >
                {schemaBusy ? 'Saving...' : 'Save & Generate Preview'}
              </ChamferButton>
            </DialogFooter>
          </form>
          </TacticalFrame>
        </DialogContent>
      </Dialog>

      {/* 5. SUSPEND CONFIRMATION DIALOG */}
      <Dialog
        open={confirmSuspendTarget !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmSuspendTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md max-h-[90vh] p-0 border-0 bg-transparent shadow-none overflow-hidden">
          <TacticalFrame
            variant="bulkhead"
            chamfer="md"
            accent="magenta"
            className="w-full max-h-[90vh]"
            contentClassName="p-6 flex flex-col gap-4 overflow-y-auto"
          >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-danger)] flex items-center gap-1.5">
              <ShieldAlert className="size-3.5" />
              <span>Revoke Account Access</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Suspend {confirmSuspendTarget?.username}?
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-300 leading-relaxed">
            Suspending this account immediately blocks login, WebSocket room entry, and all
            authenticated API calls in PostgreSQL until you reactivate it.
          </p>
          <DialogFooter className="gap-2">
            <ChamferButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setConfirmSuspendTarget(null)}
              className="bg-[var(--spa-border-dim)]"
            >
              Cancel
            </ChamferButton>
            <ChamferButton
              type="button"
              size="sm"
              variant="danger"
              onClick={() => {
                const target = confirmSuspendTarget;
                setConfirmSuspendTarget(null);
                if (target) {
                  void applyQuickRowUpdate(target, { isActive: false }, 'account suspended');
                }
              }}
            >
              Suspend Account
            </ChamferButton>
          </DialogFooter>
          </TacticalFrame>
        </DialogContent>
      </Dialog>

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
          setPlayers((prev) =>
            prev.map((p) => (p.playerId === playerId ? { ...p, balanceCents: nextBalanceCents } : p))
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
