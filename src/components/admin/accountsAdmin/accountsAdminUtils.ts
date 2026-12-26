import type { PasswordSchema, PlayerProfile, PlayerRole } from '../../../services/walletService';

export type AssignableRole = Exclude<PlayerRole, 'super_admin'>;
export type RoleFilter = 'all' | 'admins' | PlayerRole;
export type StatusFilter = 'all' | 'online' | 'active' | 'suspended';
export type SortField = 'id' | 'username' | 'presence' | 'role' | 'balance' | 'lastLogin';
export type SortDir = 'asc' | 'desc';

export interface IssuedCredentialNotice {
  actionLabel: string;
  username: string;
  password: string;
}

export interface AccountsStats {
  total: number;
  active: number;
  suspended: number;
  online: number;
  testers: number;
  admins: number;
  totalBalanceCents: number;
}

export interface NavalRankOption {
  value: string;
  label: string;
  colorDot?: string;
}

export type PendingAdminPromotion =
  | { kind: 'row'; target: PlayerProfile; nextRole: AssignableRole }
  | { kind: 'edit'; target: PlayerProfile; runConfirmed: () => Promise<void> }
  | { kind: 'mint'; username: string; runConfirmed: () => Promise<void> };

export const ROLE_SORT_WEIGHT: Record<PlayerRole, number> = {
  super_admin: 4,
  house_admin: 3,
  dev_tester: 2,
  player: 1,
};

export const DEFAULT_PASSWORD_SCHEMA: PasswordSchema = {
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

export const ROLE_LABELS: Record<PlayerRole, string> = {
  super_admin: 'Super Admin',
  house_admin: 'House Admin',
  dev_tester: 'Dev Tester',
  player: 'Player',
};

export const ROLE_FILTER_OPTIONS = [
  { value: 'all', label: 'All Roles', colorDot: '#7b8799' },
  { value: 'admins', label: 'Admins (House + Super)', colorDot: '#ffaa00' },
  { value: 'super_admin', label: 'Super Admin', colorDot: '#ff3355' },
  { value: 'house_admin', label: 'House Admin', colorDot: '#ffaa00' },
  { value: 'dev_tester', label: 'Dev Tester', colorDot: '#00e5ff' },
  { value: 'player', label: 'Player', colorDot: '#7b8799' },
];

export const ASSIGNABLE_ROLE_OPTIONS = [
  { value: 'player', label: 'Player', colorDot: '#7b8799' },
  { value: 'dev_tester', label: 'Dev Tester', colorDot: '#00e5ff' },
  { value: 'house_admin', label: 'House Admin', colorDot: '#ffaa00' },
];

export const STATUS_FILTER_SEGMENTS = [
  { value: 'all' as const, label: 'All' },
  { value: 'online' as const, label: 'Online' },
  { value: 'active' as const, label: 'Active' },
  { value: 'suspended' as const, label: 'Suspended' },
];

export const ROLE_BADGE_CLASSES: Record<PlayerRole, string> = {
  super_admin: 'bg-[var(--spa-danger)]/18 border-[var(--spa-danger)]/55 text-[var(--spa-danger)]',
  house_admin: 'bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/50 text-[var(--spa-amber)]',
  dev_tester: 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/50 text-[var(--spa-cyan)]',
  player:
    'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)]',
};

export function generateDryRunPassword(schema: PasswordSchema, seed: number): string {
  const stripAmb = (s: string) => (schema.excludeAmbiguous ? s.replace(/[O0Il1]/g, '') : s);
  const upper = stripAmb('ABCDEFGHIJKLMNOPQRSTUVWXYZ') || 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = stripAmb('abcdefghijklmnopqrstuvwxyz') || 'abcdefghijkmnopqrstuvwxyz';
  const digits = stripAmb('0123456789') || '23456789';
  const symbols = stripAmb(schema.symbols || '!@#$%^&*-_=+') || '!@#$%^&*';

  let state = (seed * 1664525 + 1013904223) >>> 0;
  const pick = (pool: string): string => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return pool[state % pool.length] ?? 'X';
  };

  const prefix = schema.prefix || '';
  const pattern = (schema.customPattern || '').trim();
  if (pattern) {
    const alnum = upper + lower + digits;
    let body = '';
    for (const ch of pattern) {
      if (ch === 'U') body += pick(upper);
      else if (ch === 'L') body += pick(lower);
      else if (ch === 'd') body += pick(digits);
      else if (ch === 'S') body += pick(symbols);
      else if (ch === 'A') body += pick(alnum);
      else body += ch;
    }
    return prefix + body;
  }

  let pool = '';
  if (schema.includeUppercase) pool += upper;
  if (schema.includeLowercase) pool += lower;
  if (schema.includeDigits) pool += digits;
  if (schema.includeSymbols) pool += symbols;
  if (!pool) pool = upper + lower + digits;

  const len = Math.max(8, Math.min(64, Math.round(schema.length || 16)));
  let raw = '';
  for (let i = 0; i < len; i++) {
    raw += pick(pool);
  }
  const grp = Math.max(0, Math.min(16, Math.round(schema.groupSize || 0)));
  const sep = schema.groupSeparator ?? '-';
  if (grp > 0 && sep) {
    const chunks: string[] = [];
    for (let i = 0; i < raw.length; i += grp) {
      chunks.push(raw.slice(i, i + grp));
    }
    return prefix + chunks.join(sep);
  }
  return prefix + raw;
}

export function formatTimestamp(iso?: string | null): string {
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

export function formatCompactTimestamp(iso?: string | null): string {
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
