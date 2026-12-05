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
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
    highlightClass: isHighlighted
      ? 'ring-2 ring-cyan-400 bg-cyan-500/15 shadow-[0_0_20px_rgba(34,211,238,0.28)]'
      : '',
  };
}

const TAB_ACCENT_CLASS: Record<AdminConfigTab, string> = {
  rulesets: 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300',
  resources: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300',
  units: 'bg-amber-500/15 border-amber-400/40 text-amber-300',
  'spawn-pools': 'bg-sky-500/15 border-sky-400/40 text-sky-300',
  'lore-ai': 'bg-purple-500/15 border-purple-400/40 text-purple-300',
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
                'inline-flex size-3.5 shrink-0 items-center justify-center rounded-none text-slate-500 hover:text-cyan-300 transition-colors cursor-pointer align-middle',
                className
              )}
            />
          }
        >
          <HelpCircle className="size-3" />
        </TooltipTrigger>
        <TooltipContent side="top" className="w-64 p-2.5 font-mono text-[10px]">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
              <span className="font-display text-xs font-bold uppercase text-white truncate">
                {doc.label}
              </span>
              <span className="text-[9px] text-cyan-300 shrink-0">{doc.key}</span>
            </div>
            <div className="text-[9px] text-amber-300 font-semibold">{doc.range}</div>
            <p className="font-sans text-[11px] leading-snug text-slate-300">{doc.impact}</p>
            <div className="pt-1 border-t border-white/10 text-[9px] text-slate-400">
              Click ? to open full Config Reference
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

  // Auto-scroll highlighted field into view after tab switch / modal close
  useEffect(() => {
    if (!highlightedFieldId || open) return;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        const target = document.querySelector<HTMLElement>(
          `[data-config-field="${CSS.escape(highlightedFieldId)}"]`
        );
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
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

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) close();
      }}
    >
      <DialogContent className="sm:max-w-4xl max-h-[86vh] flex flex-col border-cyan-400/40 bg-[#070c18] p-0 gap-0 overflow-hidden select-none">
        {/* Header */}
        <DialogHeader className="shrink-0 px-5 py-3.5 bg-[#040814]/95 border-b border-white/[0.08] pr-12">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-8 rounded-none bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 flex items-center justify-center shrink-0">
              <BookOpen className="size-4" />
            </div>
            <div className="min-w-0">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                SPA Admin Console · Config Search Engine ({SPA_CONFIG_DOCS.length} Variables)
              </DialogDescription>
              <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-white truncate">
                Configuration Reference &amp; Variable Lookup
              </DialogTitle>
            </div>
          </div>
        </DialogHeader>

        {/* Search Input + Tab Filter Strip */}
        <div className="shrink-0 px-5 py-3 bg-[#050914] border-b border-white/[0.08] flex flex-col gap-2.5">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 size-3.5 text-cyan-300" />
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
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  const prev = Math.max(0, highlightIdx - 1);
                  setHighlightIdx(prev);
                  if (results[prev]) setSelectedDocId(results[prev].id);
                }
              }}
              placeholder="Search variables by name, DB key, range, or effect (e.g. cryo, harvester, clinch, leash, wraps)..."
              aria-label="Search SPA Admin configuration variables"
              className="h-9 pl-8 pr-8 bg-[#040814] border-cyan-400/35 focus-visible:border-cyan-400 font-mono text-xs text-white"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                className="absolute right-2 size-5 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs
              value={tabFilter}
              onValueChange={(val) => {
                setTabFilter(val as AdminConfigTab | 'all');
                setSelectedDocId(null);
              }}
            >
              <TabsList className="h-7 bg-[#040814] border border-white/12 p-0.5 flex-wrap">
                <TabsTrigger
                  value="all"
                  className="px-2 text-[10px] font-mono uppercase data-active:bg-white/12 data-active:text-white"
                >
                  All ({SPA_CONFIG_DOCS.length})
                </TabsTrigger>
                {(Object.keys(ADMIN_CONFIG_TAB_LABELS) as AdminConfigTab[]).map((tabKey) => (
                  <TabsTrigger
                    key={tabKey}
                    value={tabKey}
                    className="px-2 text-[10px] font-mono uppercase data-active:bg-cyan-500/20 data-active:text-cyan-200"
                  >
                    {ADMIN_CONFIG_TAB_LABELS[tabKey]}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
              {results.length} match{results.length === 1 ? '' : 'es'}
            </span>
          </div>
        </div>

        {/* Split Pane: Left Ranked Search Results | Right Full Variable Detail */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
          {/* Left Results List */}
          <ScrollArea className="md:col-span-5 max-h-[52vh] border-b md:border-b-0 md:border-r border-white/[0.08] bg-[#040814]/85">
            {results.length === 0 ? (
              <div className="p-6 text-center font-mono text-xs text-slate-500">
                No variables match &ldquo;{query}&rdquo;.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {results.map((doc, idx) => {
                  const isActive = activeDoc?.id === doc.id;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setSelectedDocId(doc.id);
                        setHighlightIdx(idx);
                      }}
                      className={cn(
                        'w-full px-3.5 py-2.5 text-left transition-colors cursor-pointer flex flex-col gap-0.5',
                        isActive
                          ? 'bg-cyan-500/16 border-l-2 border-l-cyan-400'
                          : 'hover:bg-white/[0.04] border-l-2 border-l-transparent'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-bold uppercase text-white truncate">
                          {doc.label}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn('h-4 px-1 py-0 text-[8px] shrink-0', TAB_ACCENT_CLASS[doc.tab])}
                        >
                          {doc.tab}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                        <span className="text-cyan-300/90 truncate">{doc.key}</span>
                        <span className="text-slate-500 text-[9px] truncate max-w-[120px]">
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
          <ScrollArea className="md:col-span-7 max-h-[52vh] bg-[#070c18]">
            {activeDoc ? (
              <div className="p-5 flex flex-col gap-4">
                <div className="border-b border-white/[0.08] pb-3.5 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className={cn('h-5 px-2 text-[9px]', TAB_ACCENT_CLASS[activeDoc.tab])}
                    >
                      {activeDoc.tabLabel}
                    </Badge>
                    <Badge
                      variant="outline"
                      className="h-5 px-2 bg-white/[0.04] border-white/12 text-slate-300 text-[9px] normal-case"
                    >
                      {activeDoc.section}
                    </Badge>
                  </div>

                  <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-white leading-tight">
                    {activeDoc.label}
                  </h3>

                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="px-2 py-0.5 bg-[#040814] border border-cyan-400/35 text-cyan-300">
                      key: {activeDoc.key}
                    </span>
                    <span className="px-2 py-0.5 bg-[#040814] border border-amber-400/35 text-amber-300">
                      {activeDoc.range}
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-none bg-[#040814]/90 border border-white/[0.08] flex flex-col gap-1.5">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-cyan-300">
                    Live Gameplay Impact
                  </span>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-sans">
                    {activeDoc.impact}
                  </p>
                </div>

                <div className="p-3 rounded-none bg-emerald-500/8 border border-emerald-400/25 flex items-start gap-2 text-[11px] font-mono text-emerald-200/90">
                  <Database className="size-3.5 shrink-0 mt-0.5 text-emerald-300" />
                  <span>
                    Saved edits persist to PostgreSQL and apply to new rooms and (when enabled) the
                    next rematch.
                  </span>
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                  {onNavigateTab ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        highlightField(activeDoc.id);
                        onNavigateTab(activeDoc.tab);
                        close();
                      }}
                      className="bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                    >
                      <span>
                        {activeAdminTab === activeDoc.tab
                          ? 'Locate & Highlight Field'
                          : `Jump to ${activeDoc.tabLabel}`}
                      </span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  ) : (
                    <span />
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={close}
                    className="bg-white/[0.05] hover:bg-white/[0.12] border-white/15 text-slate-200 font-mono text-xs uppercase cursor-pointer"
                  >
                    Close [Esc]
                  </Button>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center font-mono text-xs text-slate-500">
                Select a configuration variable on the left to inspect its range and gameplay
                impact.
              </div>
            )}
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  );
};
