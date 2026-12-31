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
import { Badge } from '@/components/ui/badge';
import { ChamferButton, SkinChrome, TacticalSelect } from '@/components/ui/tactical';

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
    <div className={cn('flex flex-col gap-1.5', className)}>
      {/* Skinned 2-Column Segmented Lane Toggle (segment_tray + white-leather segment_active) */}
      <div
        role="tablist"
        aria-label="Content Lane Scope"
        className="spa-segment-tray-shell relative grid grid-cols-2 w-full p-[5px] gap-0.5"
      >
        <SkinChrome slot="segment-tray" className="z-20" />

        <button
          type="button"
          role="tab"
          aria-selected={scope === 'live'}
          onClick={() => onScopeChange('live')}
          className={cn(
            'relative isolate z-10 flex items-center justify-center gap-1.5 px-3 rounded-none border-0 bg-transparent font-sans text-[11px] uppercase tracking-[0.06em] leading-none whitespace-nowrap spa-snap cursor-pointer outline-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
            compact ? 'h-7' : 'h-8',
            scope === 'live'
              ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
              : 'font-bold text-[var(--spa-text-secondary)] hover:text-[#f4f5f0]'
          )}
        >
          {scope === 'live' && (
            <>
              <SkinChrome slot="segment-active" size="xs" underlay />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 bottom-0 z-10 h-[2px] bg-[var(--spa-emerald)]"
              />
            </>
          )}
          <span className="relative z-10 inline-flex items-center justify-center gap-1.5 min-w-0 truncate">
            <span
              aria-hidden="true"
              className={cn(
                'size-1.5 shrink-0',
                scope === 'live' ? 'bg-emerald-600' : 'bg-[var(--spa-emerald)]/70'
              )}
            />
            {isAdmin ? (
              <Globe
                className={cn(
                  'size-3 shrink-0',
                  scope === 'live' ? 'text-emerald-700' : 'text-[var(--spa-emerald)]/80'
                )}
              />
            ) : (
              <Lock
                className={cn(
                  'size-3 shrink-0',
                  scope === 'live' ? 'text-emerald-700' : 'text-[var(--spa-emerald)]/80'
                )}
              />
            )}
            <span className="truncate">{isAdmin ? 'Live' : 'Live · Read-Only'}</span>
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={scope === 'drafts'}
          onClick={() => onScopeChange('drafts')}
          className={cn(
            'relative isolate z-10 flex items-center justify-center gap-1.5 px-3 rounded-none border-0 bg-transparent font-sans text-[11px] uppercase tracking-[0.06em] leading-none whitespace-nowrap spa-snap cursor-pointer outline-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
            compact ? 'h-7' : 'h-8',
            scope === 'drafts'
              ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
              : 'font-bold text-[var(--spa-text-secondary)] hover:text-[#f4f5f0]'
          )}
        >
          {scope === 'drafts' && (
            <>
              <SkinChrome slot="segment-active" size="xs" underlay />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 bottom-0 z-10 h-[2px] bg-[var(--spa-amber)]"
              />
            </>
          )}
          <span className="relative z-10 inline-flex items-center justify-center gap-1.5 min-w-0 truncate">
            <span
              aria-hidden="true"
              className={cn(
                'size-1.5 shrink-0',
                scope === 'drafts' ? 'bg-amber-600' : 'bg-[var(--spa-amber)]/70'
              )}
            />
            <FlaskConical
              className={cn(
                'size-3 shrink-0',
                scope === 'drafts' ? 'text-amber-700' : 'text-[var(--spa-amber)]/80'
              )}
            />
            <span className="truncate">{isAdmin ? 'Dev Drafts' : 'My Drafts'}</span>
          </span>
        </button>
      </div>

      {/* Admin Author Filter & Sort Controls (visible in Dev Drafts lane) */}
      {isAdmin && scope === 'drafts' && (
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex-1 min-w-[120px] flex items-center gap-1">
            <User className="size-3 text-amber-300/80 shrink-0" />
            <TacticalSelect
              compact
              accent="amber"
              ariaLabel="Filter drafts by dev author"
              value={authorFilter ? String(authorFilter) : '__all__'}
              onValueChange={(v) => {
                onAuthorFilterChange(v === '__all__' ? null : Number(v));
              }}
              options={[
                { value: '__all__', label: 'All Devs' },
                ...devAuthors.map((a) => ({
                  value: String(a.id),
                  label: `@${a.username}`,
                })),
              ]}
              className="flex-1 min-w-0"
            />
          </div>

          <div className="flex items-center gap-1 w-[124px] shrink-0">
            <ArrowUpDown className="size-3 text-cyan-300/80 shrink-0" />
            <TacticalSelect
              compact
              accent="cyan"
              ariaLabel="Sort drafts"
              value={sortBy}
              onValueChange={(v) => onSortChange(v as LaneSortBy)}
              options={[
                { value: 'updated_desc', label: 'Recent' },
                { value: 'name_asc', label: 'Name A–Z' },
                { value: 'author_asc', label: 'Author' },
              ]}
              className="flex-1 min-w-0"
            />
          </div>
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
        'flex flex-wrap items-center gap-2 px-2.5 py-1.5 bg-white/[0.03] font-mono text-[10px]',
        className
      )}
    >
      <Badge size="xs" variant={isPublished ? 'emerald' : 'amber'}>
        {isPublished ? (
          <>
            <Globe className="size-2.5" />
            <span>{isAdmin ? 'LIVE' : 'LIVE · READ-ONLY'}</span>
          </>
        ) : (
          <>
            <FlaskConical className="size-2.5" />
            <span>
              DRAFT{item.authorUsername ? ` · @${item.authorUsername}` : ''}
              {isClone ? ' · CLONE' : ''}
            </span>
          </>
        )}
      </Badge>

      <div className="flex flex-wrap items-center gap-1.5 ml-auto">
        {isPublished && onCloneToDraft && (
          <ChamferButton
            type="button"
            variant="telemetry"
            size="xs"
            disabled={busy}
            onClick={onCloneToDraft}
          >
            <Copy className="size-3 shrink-0 text-[var(--spa-cyan)]" />
            <span>Clone to My Drafts</span>
          </ChamferButton>
        )}

        {isPublished && isAdmin && onDeactivate && (
          <ChamferButton
            type="button"
            variant="danger"
            size="xs"
            disabled={busy}
            onClick={onDeactivate}
          >
            <PowerOff className="size-3 shrink-0" />
            <span>Deactivate</span>
          </ChamferButton>
        )}

        {!isPublished && onToggleSandbox && (
          <label className="inline-flex items-center gap-1.5 px-2 py-1 bg-white/[0.03] text-[var(--spa-amber-hot)] cursor-pointer select-none">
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
          <ChamferButton
            type="button"
            variant="primary"
            size="xs"
            disabled={busy}
            onClick={onPublish}
          >
            <Rocket className="size-3 shrink-0" />
            <span>{isClone ? 'Publish & Merge' : 'Publish Live'}</span>
          </ChamferButton>
        )}
      </div>
    </div>
  );
};
