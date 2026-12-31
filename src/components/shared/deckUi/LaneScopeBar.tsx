// src/components/shared/deckUi/LaneScopeBar.tsx
// Editor-local lane switcher (Live vs Drafts), admin author filter/sort, and shared draft action controls.
// Strictly editor-local: never stored in global shellStore.
import React, { useEffect, useState } from 'react';
import {
  ArrowUpDown,
  Copy,
  FlaskConical,
  Globe,
  Lock,
  PowerOff,
  Rocket,
  User,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getApiBaseUrl } from '@/config';
import { getAuthHeaders, getAuthToken } from '@/services/walletService';

export type LaneScope = 'live' | 'drafts';
export type LaneSortBy = 'updated_desc' | 'name_asc' | 'author_asc';

export interface DevAuthorOption {
  id: number;
  username: string;
  role: string;
}

export interface DraftMetaFields {
  authorId?: number | null;
  authorUsername?: string;
  isPublished?: boolean;
  isSandboxActive?: boolean;
  baseId?: number | string | null;
}

export interface ContentScopeQuery {
  scope?: LaneScope;
  authorId?: number | null;
  sortBy?: LaneSortBy;
  includeSandboxAuthorId?: number | null;
}

export function appendContentScopeParams(
  params: URLSearchParams,
  query?: ContentScopeQuery
): URLSearchParams {
  if (!query) return params;
  if (query.scope) params.set('scope', query.scope);
  if (query.authorId && query.authorId > 0) params.set('author_id', String(query.authorId));
  if (query.sortBy) params.set('sort', query.sortBy);
  if (query.includeSandboxAuthorId && query.includeSandboxAuthorId > 0) {
    params.set('include_sandbox_author_id', String(query.includeSandboxAuthorId));
  }
  return params;
}

let cachedDevAuthors: DevAuthorOption[] | null = null;
let inflightDevAuthors: Promise<DevAuthorOption[]> | null = null;

export async function fetchDevAuthors(force = false): Promise<DevAuthorOption[]> {
  if (!force && cachedDevAuthors) return cachedDevAuthors;
  if (!force && inflightDevAuthors) return inflightDevAuthors;
  const token = getAuthToken();
  if (!token) return [];
  inflightDevAuthors = fetch(`${getApiBaseUrl()}/api/admin/dev-authors`, {
    headers: getAuthHeaders(),
  })
    .then(async (res) => {
      if (!res.ok) return [];
      const data = await res.json();
      const list = Array.isArray(data?.authors) ? (data.authors as DevAuthorOption[]) : [];
      cachedDevAuthors = list;
      return list;
    })
    .catch(() => [])
    .finally(() => {
      inflightDevAuthors = null;
    });
  return inflightDevAuthors;
}

export function useDevAuthors(enabled: boolean): DevAuthorOption[] {
  const [authors, setAuthors] = useState<DevAuthorOption[]>(cachedDevAuthors ?? []);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void fetchDevAuthors().then((list) => {
      if (!cancelled) setAuthors(list);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return authors;
}

export interface LaneScopeBarProps {
  scope: LaneScope;
  onScopeChange: (next: LaneScope) => void;
  authorFilter: number | null;
  onAuthorFilterChange: (next: number | null) => void;
  sortBy: LaneSortBy;
  onSortChange: (next: LaneSortBy) => void;
  devAuthors: DevAuthorOption[];
  isAdmin: boolean;
  compact?: boolean;
  className?: string;
}

export const LaneScopeBar: React.FC<LaneScopeBarProps> = ({
  scope,
  onScopeChange,
  authorFilter,
  onAuthorFilterChange,
  sortBy,
  onSortChange,
  devAuthors,
  isAdmin,
  compact = false,
  className,
}) => {
  return (
    <div
      className={cn(
        'flex flex-col gap-1.5 border border-[var(--spa-border-dim)] bg-[#080d18]/90',
        compact ? 'p-1.5' : 'p-2',
        className
      )}
    >
      {/* Segmented Lane Toggle */}
      <div
        role="tablist"
        aria-label="Content Lane Scope"
        className="flex flex-wrap gap-1 bg-[#050810] p-0.5 border border-[var(--spa-border-dim)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={scope === 'live'}
          onClick={() => onScopeChange('live')}
          className={cn(
            'flex-1 min-w-fit flex items-center justify-center gap-1 px-1.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.04em] whitespace-nowrap transition-colors cursor-pointer',
            scope === 'live'
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/60'
              : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white'
          )}
        >
          {isAdmin ? (
            <Globe className="size-3 shrink-0" />
          ) : (
            <Lock className="size-3 shrink-0 text-emerald-300/80" />
          )}
          <span>{isAdmin ? 'Live' : 'Live · Read-Only'}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={scope === 'drafts'}
          onClick={() => onScopeChange('drafts')}
          className={cn(
            'flex-1 min-w-fit flex items-center justify-center gap-1 px-1.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.04em] whitespace-nowrap transition-colors cursor-pointer',
            scope === 'drafts'
              ? 'bg-amber-500/20 text-amber-200 border border-amber-400/60'
              : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white'
          )}
        >
          <FlaskConical className="size-3 shrink-0" />
          <span>{isAdmin ? 'Dev Drafts' : 'My Drafts'}</span>
        </button>
      </div>

      {/* Admin Author Filter & Sort Controls (visible in Dev Drafts lane) */}
      {isAdmin && scope === 'drafts' && (
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex-1 min-w-[110px] flex items-center gap-1 bg-[#050810] border border-[var(--spa-border-dim)] px-1.5 py-0.5">
            <User className="size-3 text-amber-300/80 shrink-0" />
            <select
              aria-label="Filter drafts by dev author"
              value={authorFilter ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                onAuthorFilterChange(v ? Number(v) : null);
              }}
              className="w-full bg-transparent text-[10px] font-mono text-[var(--spa-text-primary)] outline-none cursor-pointer"
            >
              <option value="" className="bg-[#080d18]">
                All Devs
              </option>
              {devAuthors.map((a) => (
                <option key={a.id} value={a.id} className="bg-[#080d18]">
                  @{a.username}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1 bg-[#050810] border border-[var(--spa-border-dim)] px-1.5 py-0.5">
            <ArrowUpDown className="size-3 text-cyan-300/80 shrink-0" />
            <select
              aria-label="Sort drafts"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as LaneSortBy)}
              className="bg-transparent text-[10px] font-mono text-[var(--spa-text-primary)] outline-none cursor-pointer"
            >
              <option value="updated_desc" className="bg-[#080d18]">
                Recent
              </option>
              <option value="name_asc" className="bg-[#080d18]">
                Name A–Z
              </option>
              <option value="author_asc" className="bg-[#080d18]">
                Author
              </option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
};

export interface DraftActionBarProps {
  item: DraftMetaFields | null | undefined;
  isAdmin: boolean;
  busy?: boolean;
  onCloneToDraft?: () => void;
  onToggleSandbox?: (next: boolean) => void;
  onPublish?: () => void;
  onDeactivate?: () => void;
  className?: string;
}

/**
 * Standardized per-item action strip for Live vs Draft items:
 * - Live item: dev_tester sees Read-Only indicator + Clone to My Drafts; admin sees Clone to Draft + Deactivate.
 * - Draft item: shows author badge, Active in Sandbox toggle, and (for admin) Publish / Merge to Live button.
 */
export const DraftActionBar: React.FC<DraftActionBarProps> = ({
  item,
  isAdmin,
  busy = false,
  onCloneToDraft,
  onToggleSandbox,
  onPublish,
  onDeactivate,
  className,
}) => {
  if (!item) return null;
  const isPublished = item.isPublished !== false;
  const isClone = !isPublished && item.baseId != null && item.baseId !== '' && item.baseId !== 0;

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 px-2.5 py-1.5 border font-mono text-[10px]',
        isPublished
          ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-200'
          : 'border-amber-500/45 bg-amber-950/25 text-amber-200',
        className
      )}
    >
      <span className="inline-flex items-center gap-1 font-bold uppercase tracking-[0.08em]">
        {isPublished ? (
          <>
            <Globe className="size-3 text-emerald-300" />
            <span>{isAdmin ? 'LIVE' : 'LIVE · READ-ONLY'}</span>
          </>
        ) : (
          <>
            <FlaskConical className="size-3 text-amber-300" />
            <span>
              DRAFT{item.authorUsername ? ` · @${item.authorUsername}` : ''}
              {isClone ? ' · CLONE' : ''}
            </span>
          </>
        )}
      </span>

      <div className="flex items-center gap-1.5 ml-auto">
        {isPublished && onCloneToDraft && (
          <button
            type="button"
            disabled={busy}
            onClick={onCloneToDraft}
            className="inline-flex items-center gap-1 px-2 py-0.5 border border-cyan-400/60 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25 uppercase font-bold cursor-pointer disabled:opacity-50"
          >
            <Copy className="size-3" />
            <span>Clone to My Drafts</span>
          </button>
        )}

        {isPublished && isAdmin && onDeactivate && (
          <button
            type="button"
            disabled={busy}
            onClick={onDeactivate}
            className="inline-flex items-center gap-1 px-2 py-0.5 border border-rose-400/60 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25 uppercase font-bold cursor-pointer disabled:opacity-50"
          >
            <PowerOff className="size-3" />
            <span>Deactivate</span>
          </button>
        )}

        {!isPublished && onToggleSandbox && (
          <label className="inline-flex items-center gap-1.5 px-2 py-0.5 border border-amber-400/45 bg-black/35 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={busy}
              checked={Boolean(item.isSandboxActive)}
              onChange={(e) => onToggleSandbox(e.target.checked)}
              className="spa-checkbox-skin spa-checkbox-skin-amber"
            />
            <span className="uppercase font-bold text-[10px]">Active in Sandbox</span>
          </label>
        )}

        {!isPublished && isAdmin && onPublish && (
          <button
            type="button"
            disabled={busy}
            onClick={onPublish}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 border border-emerald-400/70 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/35 uppercase font-bold cursor-pointer disabled:opacity-50"
          >
            <Rocket className="size-3" />
            <span>{isClone ? 'Publish & Merge' : 'Publish Live'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
