// src/components/common/VariableInfoModal.tsx
// Universal SPA Admin Configuration Search Engine & `?` Field Reference Dialog.
// Powered by Zustand + Base UI <Dialog> + <Tooltip> + <ScrollArea> + lucide-react.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Database,
  HelpCircle,
  Search,
  X,
} from 'lucide-react';
import { create } from 'zustand';
import {
  ADMIN_CONFIG_TAB_LABELS,
  AdminConfigTab,
  SPA_CONFIG_DOCS,
  VariableDoc,
  getVariableDoc,
  searchVariableDocs,
} from '../../constants/variableDocs';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  TacticalFrame,
  TacticalKeycap,
  TacticalTabBar,
  TelemetryWell,
  type TacticalTabItem,
} from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface VariableInfoStore {
  open: boolean;
  selectedDocId: string | null;
  tabFilter: AdminConfigTab | 'all';
  query: string;
  highlightedFieldId: string | null;
  openDoc: (idOrKey: string) => void;
  openSearch: (initialTab?: AdminConfigTab | 'all', initialQuery?: string) => void;
  setSelectedDocId: (id: string | null) => void;
  setTabFilter: (tab: AdminConfigTab | 'all') => void;
  setQuery: (q: string) => void;
  highlightField: (id: string) => void;
  clearHighlight: () => void;
  close: () => void;
}

export const useVariableInfoStore = create<VariableInfoStore>((set) => ({
  open: false,
  selectedDocId: null,
  tabFilter: 'all',
  query: '',
  highlightedFieldId: null,
  openDoc: (idOrKey) => {
    const found = getVariableDoc(idOrKey);
    set({
      open: true,
      selectedDocId: found?.id ?? null,
      tabFilter: found?.tab ?? 'all',
      query: '',
    });
  },
  openSearch: (initialTab = 'all', initialQuery = '') => {
    set({
      open: true,
      selectedDocId: null,
      tabFilter: initialTab,
      query: initialQuery,
    });
  },
  setSelectedDocId: (id) => set({ selectedDocId: id }),
  setTabFilter: (tab) => set({ tabFilter: tab }),
  setQuery: (q) => set({ query: q }),
  highlightField: (id) => set({ highlightedFieldId: id }),
  clearHighlight: () => set({ highlightedFieldId: null }),
  close: () => set({ open: false }),
}));

/**
 * Returns highlight styling + `data-config-field` attribute when a variable is targeted
 * via the Admin Config Search Engine. Stays active until the user clicks anywhere or presses Esc.
 */
export function useConfigFieldHighlight(fieldId: string): {
  isHighlighted: boolean;
  highlightClass: string;
} {
  const isHighlighted = useVariableInfoStore((s) => s.highlightedFieldId === fieldId);
  return {
    isHighlighted,
    highlightClass: isHighlighted ? 'spa-field-highlight' : '',
  };
}

const TAB_ACCENT_CLASS: Record<AdminConfigTab, string> = {
  rulesets: 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]',
  'game-modes': 'bg-[var(--spa-magenta-dim)] border-[var(--spa-magenta)] text-[var(--spa-magenta)]',
  resources: 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]',
  units: 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]',
  'spawn-pools': 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]',
  'lore-ai': 'bg-[var(--spa-magenta-dim)] border-[var(--spa-border-magenta)] text-[var(--spa-magenta)]',
  'pilot-creator': 'bg-purple-500/15 border-purple-400 text-purple-300',
  'cosmetic-kits': 'bg-[var(--spa-magenta-dim)] border-[var(--spa-magenta)] text-[var(--spa-magenta)]',
  campaign: 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]',
  'storefront-ops': 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]',
  'dev-tuning': 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]',
};

export interface ConfigHelpTriggerProps {
  /** Variable ID or field key in SPA_CONFIG_DOCS */
  fieldKey: string;
  className?: string;
}

/**
 * Unobtrusive inline `?` trigger attached to any SPA Admin field label.
 * Hovering shows a quick viewport-aware <Tooltip>; clicking opens the full Searchable Reference <Dialog>.
 */
export const ConfigHelpTrigger: React.FC<ConfigHelpTriggerProps> = React.memo(
  ({ fieldKey, className }) => {
    const openDoc = useVariableInfoStore((s) => s.openDoc);
    const doc = getVariableDoc(fieldKey);
    if (!doc) return null;

    const hoverSummary = doc.plainEnglish || doc.impact;

    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label={`Help for ${doc.label}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openDoc(doc.id);
              }}
              className={cn(
                'inline-flex size-4 shrink-0 items-center justify-center rounded-none text-[var(--spa-text-muted)] hover:text-[var(--spa-cyan)] spa-snap cursor-pointer align-middle',
                className
              )}
            />
          }
        >
          <HelpCircle className="size-3" />
        </TooltipTrigger>
        <TooltipContent
          side="top"
          className="z-[110] w-72 p-2.5 rounded-none border-2 border-[var(--spa-border-bright)] bg-[var(--spa-surface-bulkhead)] shadow-[3px_3px_0px_#000000] font-mono text-[10px]"
        >
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-1">
              <span className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                {doc.label}
              </span>
              <span className="text-[9px] text-[var(--spa-cyan)] shrink-0">{doc.key}</span>
            </div>
            <div className="text-[9px] text-[var(--spa-amber-hot)] font-bold">{doc.range}</div>
            <p className="font-sans text-[11px] leading-snug text-[var(--spa-text-secondary)]">
              {hoverSummary}
            </p>
            <div className="pt-1 border-t border-[var(--spa-border-dim)] text-[9px] text-[var(--spa-text-muted)]">
              Click ? for gameplay impact{doc.options?.length ? ' & option list' : ''}
            </div>
          </div>
        </TooltipContent>
      </Tooltip>
    );
  }
);

export interface VariableInfoModalProps {
  /** Optional callback so clicking "Jump to Tab" switches the SPA Admin Workbench tab directly */
  onNavigateTab?: (tab: AdminConfigTab) => void;
  /** Optional active tab indicator */
  activeAdminTab?: AdminConfigTab;
}

export const VariableInfoModal: React.FC<VariableInfoModalProps> = ({
  onNavigateTab,
  activeAdminTab,
}) => {
  const {
    open,
    selectedDocId,
    tabFilter,
    query,
    highlightedFieldId,
    setSelectedDocId,
    setTabFilter,
    setQuery,
    highlightField,
    clearHighlight,
    close,
  } = useVariableInfoStore();

  // Auto-scroll highlighted field into view after tab/suite switch & async mount
  useEffect(() => {
    if (!highlightedFieldId || open) return;
    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let retryTimer = 0;
    let attempts = 0;
    const selector = `[data-config-field="${CSS.escape(highlightedFieldId)}"]`;

    const tryScroll = () => {
      if (cancelled) return;
      const target = document.querySelector<HTMLElement>(selector);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      if (attempts < 8) {
        attempts++;
        retryTimer = window.setTimeout(tryScroll, 100);
      }
    };

    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(tryScroll);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.clearTimeout(retryTimer);
    };
  }, [highlightedFieldId, activeAdminTab, open]);

  // Browser/editor style: clicking anywhere on the page or pressing Escape deactivates the highlight
  useEffect(() => {
    if (!highlightedFieldId || open) return;
    let armed = false;
    const armTimer = window.setTimeout(() => {
      armed = true;
    }, 60);

    const handlePointerDown = () => {
      if (!armed) return;
      clearHighlight();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearHighlight();
      }
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(armTimer);
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [highlightedFieldId, open, clearHighlight]);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const resultRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [highlightIdx, setHighlightIdx] = useState<number>(0);

  const results = useMemo<VariableDoc[]>(
    () => searchVariableDocs(query, tabFilter),
    [query, tabFilter]
  );

  // Focus search input when opening into browser/search mode
  useEffect(() => {
    if (open && !selectedDocId) {
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [open, selectedDocId]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, tabFilter]);

  const activeDoc = useMemo<VariableDoc | null>(() => {
    if (selectedDocId) {
      const inResults = results.find((r) => r.id === selectedDocId);
      if (inResults) return inResults;
      const direct = getVariableDoc(selectedDocId);
      if (direct && !query.trim()) return direct;
    }
    return results[highlightIdx] || results[0] || null;
  }, [selectedDocId, results, highlightIdx, query]);

  const filterTabs = useMemo<readonly TacticalTabItem<AdminConfigTab | 'all'>[]>(
    () => [
      { id: 'all', label: 'All', badge: SPA_CONFIG_DOCS.length, accent: 'cyan' },
      ...(Object.keys(ADMIN_CONFIG_TAB_LABELS) as AdminConfigTab[]).map((tabKey) => ({
        id: tabKey as AdminConfigTab | 'all',
        label: ADMIN_CONFIG_TAB_LABELS[tabKey],
        accent: 'cyan' as const,
      })),
    ],
    []
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) close();
      }}
    >
      <DialogContent className="sm:max-w-4xl h-[82vh] max-h-[82vh] flex flex-col border-0 bg-transparent p-0 shadow-none select-none">
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="cyan"
          className="flex-1 min-h-0 max-h-[82vh] shadow-[4px_4px_0px_#000000]"
          contentClassName="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          {/* Header */}
          <DialogHeader className="shrink-0 px-5 py-3.5 bg-[rgba(8,12,22,0.95)] border-b border-[var(--spa-border-dim)] pr-12">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-8 spa-surface-well spa-chamfer-sm text-[var(--spa-cyan)] flex items-center justify-center shrink-0">
                <BookOpen className="size-4" />
              </div>
              <div className="min-w-0">
                <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
                  SPA Admin Console · Config Search Engine ({SPA_CONFIG_DOCS.length} Variables)
                </DialogDescription>
                <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                  Configuration Reference &amp; Variable Lookup
                </DialogTitle>
              </div>
            </div>
          </DialogHeader>

          {/* Search Input + Tab Filter Strip */}
          <div className="shrink-0 px-5 pt-3 pb-0 bg-[rgba(6,10,18,0.95)] border-b border-[var(--spa-border-dim)] flex flex-col gap-2.5">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 size-3.5 text-[var(--spa-cyan)]" />
              <Input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedDocId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    const next = Math.min(results.length - 1, highlightIdx + 1);
                    setHighlightIdx(next);
                    if (results[next]) setSelectedDocId(results[next].id);
                    resultRefs.current[next]?.scrollIntoView({ block: 'nearest' });
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    const prev = Math.max(0, highlightIdx - 1);
                    setHighlightIdx(prev);
                    if (results[prev]) setSelectedDocId(results[prev].id);
                    resultRefs.current[prev]?.scrollIntoView({ block: 'nearest' });
                  } else if (e.key === 'Enter' && activeDoc && onNavigateTab) {
                    e.preventDefault();
                    highlightField(activeDoc.id);
                    onNavigateTab(activeDoc.tab);
                    close();
                  }
                }}
                placeholder="Search variables by name, DB key, range, or effect (e.g. cryo, payload, harvester, clinch, leash)..."
                aria-label="Search SPA Admin configuration variables"
                className="h-8 pl-8 pr-8 rounded-none border-2 border-[var(--spa-border-cyan)] bg-[var(--spa-surface-well)] focus-visible:border-[var(--spa-cyan)] font-mono text-xs text-[var(--spa-text-primary)]"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2 size-5 flex items-center justify-center text-[var(--spa-text-secondary)] hover:text-white cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-end justify-between gap-2">
              <TacticalTabBar
                items={filterTabs}
                value={tabFilter}
                onChange={(val) => {
                  setTabFilter(val);
                  setSelectedDocId(null);
                }}
                size="sm"
                className="border-b-0"
              />

              <span className="pb-1.5 text-[10px] font-mono text-[var(--spa-text-muted)] spa-tabular">
                {results.length} match{results.length === 1 ? '' : 'es'}
              </span>
            </div>
          </div>

          {/* Split Pane: Left Ranked Search Results | Right Full Variable Detail */}
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
            {/* Left Results List */}
            <ScrollArea className="md:col-span-5 flex-1 min-h-0 h-full border-b-2 md:border-b-0 md:border-r-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)]">
              {results.length === 0 ? (
                <div className="p-6 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                  No variables match &ldquo;{query}&rdquo;.
                </div>
              ) : (
                <div className="divide-y divide-[var(--spa-border-dim)]">
                  {results.map((doc, idx) => {
                    const isActive = activeDoc?.id === doc.id;
                    return (
                      <button
                        key={doc.id}
                        ref={(el) => {
                          resultRefs.current[idx] = el;
                        }}
                        type="button"
                        onClick={() => {
                          setSelectedDocId(doc.id);
                          setHighlightIdx(idx);
                        }}
                        className={cn(
                          'w-full px-3.5 py-2.5 text-left spa-snap cursor-pointer flex flex-col gap-0.5',
                          isActive
                            ? 'bg-[var(--spa-cyan-dim)] border-l-4 border-l-[var(--spa-cyan)]'
                            : 'hover:bg-[var(--spa-bg-deck)] border-l-4 border-l-transparent'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                            {doc.label}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn(
                              'h-4 rounded-none px-1 py-0 text-[8px] font-mono font-bold uppercase shrink-0',
                              TAB_ACCENT_CLASS[doc.tab]
                            )}
                          >
                            {doc.tab}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                          <span className="text-[var(--spa-cyan)] truncate">{doc.key}</span>
                          <span className="text-[var(--spa-text-muted)] text-[9px] truncate max-w-[120px]">
                            {doc.range}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>

            {/* Right Variable Inspector */}
            <ScrollArea className="md:col-span-7 flex-1 min-h-0 h-full bg-[var(--spa-bg-deck)]">
              {activeDoc ? (
                <div className="p-5 flex flex-col gap-4">
                  <div className="border-b border-[var(--spa-border-dim)] pb-3.5 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={cn('h-5 px-2 text-[9px]', TAB_ACCENT_CLASS[activeDoc.tab])}
                      >
                        {activeDoc.tabLabel}
                      </Badge>
                      <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm spa-surface-well text-[var(--spa-text-secondary)] font-mono text-[9px]">
                        {activeDoc.section}
                      </span>
                    </div>

                    <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-[var(--spa-text-primary)] leading-tight">
                      {activeDoc.label}
                    </h3>

                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="px-2 py-0.5 spa-chamfer-sm spa-surface-well border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
                        key: {activeDoc.key}
                      </span>
                      <span className="px-2 py-0.5 spa-chamfer-sm spa-surface-well border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]">
                        {activeDoc.range}
                      </span>
                    </div>
                  </div>

                  {activeDoc.plainEnglish && (
                    <TelemetryWell contentClassName="p-4 flex flex-col gap-1.5 font-sans">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                        What It Is (Plain English)
                      </span>
                      <p className="text-xs sm:text-sm text-[var(--spa-text-primary)] leading-relaxed">
                        {activeDoc.plainEnglish}
                      </p>
                    </TelemetryWell>
                  )}

                  <TelemetryWell contentClassName="p-4 flex flex-col gap-1.5 font-sans">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                      How It Affects Gameplay
                    </span>
                    <p className="text-xs sm:text-sm text-[var(--spa-text-primary)] leading-relaxed">
                      {activeDoc.impact}
                    </p>
                  </TelemetryWell>

                  {activeDoc.options && activeDoc.options.length > 0 && (
                    <TelemetryWell contentClassName="p-4 flex flex-col gap-2 font-sans">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--spa-magenta)]">
                        Available Options ({activeDoc.options.length})
                      </span>
                      <div className="flex flex-col divide-y divide-[var(--spa-border-dim)]">
                        {activeDoc.options.map((opt) => (
                          <div key={opt.value} className="py-2 first:pt-0 last:pb-0 flex flex-col gap-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)]">
                                {opt.label}
                              </span>
                              <span className="font-mono text-[10px] text-[var(--spa-cyan)]">
                                {opt.value || 'none'}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--spa-text-secondary)] leading-snug">
                              {opt.plainEnglish}
                            </p>
                          </div>
                        ))}
                      </div>
                    </TelemetryWell>
                  )}

                  <TelemetryWell
                    tone="emerald"
                    contentClassName="p-3 flex items-start gap-2 text-[11px] text-[var(--spa-emerald)]"
                  >
                    <Database className="size-3.5 shrink-0 mt-0.5 text-[var(--spa-emerald)]" />
                    <span>
                      Saved edits persist to PostgreSQL and apply to new rooms and (when enabled)
                      the next rematch.
                    </span>
                  </TelemetryWell>

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    {onNavigateTab ? (
                      <ChamferButton
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          highlightField(activeDoc.id);
                          onNavigateTab(activeDoc.tab);
                          close();
                        }}
                      >
                        <span>
                          {activeAdminTab === activeDoc.tab
                            ? 'Locate & Highlight Field'
                            : `Jump to ${activeDoc.tabLabel}`}
                        </span>
                        <ArrowRight className="size-3.5" />
                      </ChamferButton>
                    ) : (
                      <span />
                    )}

                    <ChamferButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={close}
                      className="bg-[var(--spa-border-dim)]"
                    >
                      <span>Close</span>
                      <TacticalKeycap hotkey="ESC" size="xs" />
                    </ChamferButton>
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                  Select a configuration variable on the left to inspect its range and gameplay
                  impact.
                </div>
              )}
            </ScrollArea>
          </div>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
