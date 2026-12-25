// src/components/admin/UiLayoutLiveTunerModal.tsx
// Universal Pop-Out In-Game Live UI Editor (portaled at z-[120] on FloatingWindow).
// Supports Pick Element + 8-Handle Window Gizmo, Parent/Child Breadcrumbs, Per-Element
// Layout/Typography/Color overrides, Global --spa-* Theme Colors & @fontsource Fonts,
// Peek Original comparison, Legacy 6-Region Presets, and atomic PostgreSQL commit.
import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Palette,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Type,
} from 'lucide-react';
import {
  UI_BUNDLED_FONTS,
  UI_LAYOUT_REGION_KEYS,
  UI_LAYOUT_REGION_META,
  UI_THEME_COLOR_TOKENS,
  UI_THEME_FONT_TOKENS,
  type UiElementColSpan,
  type UiElementFontFamily,
  type UiLayoutFieldKey,
  type UiLayoutRegionKey,
  type UiThemeColorKey,
  countAllUiKitDraftDiffs,
  useUiKitStore,
} from '../../services/uiKitService';
import { isHouseAdminRole, type PlayerSession } from '../../services/walletService';
import {
  formatColor,
  parseColorToOklch,
  type OklchColor,
} from '../../utils/colorUtils';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import { FloatingWindow } from '../common/FloatingWindow';
import { ColorStudioPopover } from '../common/color/ColorStudioPopover';
import {
  DeckButton,
  TacticalSelect,
  type TacticalSelectOption,
  TacticalSliderField,
} from './ui';

export interface UiLayoutLiveTunerModalProps {
  player: PlayerSession;
  boundsRef: React.RefObject<HTMLElement | null>;
}

type EditorMainTab = 'element' | 'theme';
type ElementMicroTab = 'layout' | 'type' | 'color';

interface ActiveColorPickerState {
  id: string;
  title: string;
  anchorEl: HTMLElement;
  hexValue: string;
  allowAlpha: boolean;
  onApply: (nextHex: string) => void;
  onReset?: () => void;
}

const COL_SPAN_OPTIONS: readonly { value: UiElementColSpan; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: '4', label: '4' },
  { value: 'full', label: 'Full' },
];

const FONT_FAMILY_OPTIONS: readonly { value: UiElementFontFamily; label: string }[] = [
  { value: 'inherit', label: 'Inherit' },
  { value: 'display', label: 'Display' },
  { value: 'ui', label: 'UI' },
  { value: 'mono', label: 'Mono' },
];

const FONT_WEIGHT_OPTIONS: readonly TacticalSelectOption[] = [
  { value: 'inherit', label: 'Default Weight' },
  { value: '400', label: '400 · Regular' },
  { value: '500', label: '500 · Medium' },
  { value: '600', label: '600 · SemiBold' },
  { value: '700', label: '700 · Bold' },
  { value: '800', label: '800 · ExtraBold' },
  { value: '900', label: '900 · Black' },
];

const FALLBACK_OKLCH: OklchColor = { l: 0.72, c: 0.14, h: 205, alpha: 1 };

function collectAncestorBreadcrumbs(uiId: string | null): string[] {
  if (!uiId || typeof document === 'undefined') return [];
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(uiId)
      : uiId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const start = document.querySelector<HTMLElement>(`[data-ui-id="${escaped}"]`);
  if (!start) return [uiId];

  const chain: string[] = [];
  let cur: HTMLElement | null = start;
  while (cur) {
    const id = cur.getAttribute('data-ui-id');
    if (id && !chain.includes(id)) {
      chain.unshift(id);
    }
    cur = cur.parentElement?.closest<HTMLElement>('[data-ui-id]') ?? null;
  }
  return chain.length > 0 ? chain : [uiId];
}

function listVisibleTaggedUiIds(): string[] {
  if (typeof document === 'undefined') return [];
  const nodes = document.querySelectorAll<HTMLElement>('[data-ui-id]');
  const seen = new Set<string>();
  const out: string[] = [];
  nodes.forEach((node) => {
    const id = node.getAttribute('data-ui-id');
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  });
  return out;
}

export const UiLayoutLiveTunerModal: React.FC<UiLayoutLiveTunerModalProps> = ({
  player,
  boundsRef,
}) => {
  const activeKit = useUiKitStore((s) => s.activeKit);
  const liveTunerOpen = useUiKitStore((s) => s.liveTunerOpen);
  const highlightedRegion = useUiKitStore((s) => s.highlightedRegion);
  const pickMode = useUiKitStore((s) => s.pickMode);
  const selectedElementId = useUiKitStore((s) => s.selectedElementId);
  const peekOriginal = useUiKitStore((s) => s.peekOriginal);
  const draftLayoutOverrides = useUiKitStore((s) => s.draftLayoutOverrides);
  const draftThemeTokens = useUiKitStore((s) => s.draftThemeTokens);
  const draftElementOverrides = useUiKitStore((s) => s.draftElementOverrides);

  const setLiveTunerOpen = useUiKitStore((s) => s.setLiveTunerOpen);
  const setHighlightedRegion = useUiKitStore((s) => s.setHighlightedRegion);
  const setPickMode = useUiKitStore((s) => s.setPickMode);
  const selectElement = useUiKitStore((s) => s.selectElement);
  const setPeekOriginal = useUiKitStore((s) => s.setPeekOriginal);
  const patchDraftLayoutRegion = useUiKitStore((s) => s.patchDraftLayoutRegion);
  const resetDraftLayoutRegion = useUiKitStore((s) => s.resetDraftLayoutRegion);
  const patchDraftThemeToken = useUiKitStore((s) => s.patchDraftThemeToken);
  const resetDraftThemeTokens = useUiKitStore((s) => s.resetDraftThemeTokens);
  const patchDraftElement = useUiKitStore((s) => s.patchDraftElement);
  const resetDraftElement = useUiKitStore((s) => s.resetDraftElement);
  const discardAllDrafts = useUiKitStore((s) => s.discardAllDrafts);
  const commitAllDrafts = useUiKitStore((s) => s.commitAllDrafts);

  const [mainTab, setMainTab] = useState<EditorMainTab>('element');
  const [elementSubTab, setElementSubTab] = useState<ElementMicroTab>('layout');
  const [selectedRegion, setSelectedRegion] = useState<UiLayoutRegionKey>('fleet_dock');
  const [legacyPresetsOpen, setLegacyPresetsOpen] = useState<boolean>(false);
  const [colorPicker, setColorPicker] = useState<ActiveColorPickerState | null>(null);
  const [committing, setCommitting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Switch automatically to Picked Element tab whenever a new element is picked on screen
  useEffect(() => {
    if (selectedElementId) {
      setMainTab('element');
    }
  }, [selectedElementId]);

  // Close floating ColorStudioPopover if tuner closes
  useEffect(() => {
    if (!liveTunerOpen) {
      setColorPicker(null);
    }
  }, [liveTunerOpen]);

  const effectiveLayouts = draftLayoutOverrides ?? activeKit?.layoutOverrides ?? {};
  const effectiveTheme = draftThemeTokens ?? activeKit?.themeTokens ?? {};
  const effectiveElements = draftElementOverrides ?? activeKit?.elementOverrides ?? {};

  const dirtyCount = useMemo(
    () =>
      countAllUiKitDraftDiffs(
        activeKit,
        draftLayoutOverrides,
        draftThemeTokens,
        draftElementOverrides
      ),
    [activeKit, draftLayoutOverrides, draftThemeTokens, draftElementOverrides]
  );

  const modifiedElementCount = Object.keys(effectiveElements).length;
  const modifiedThemeCount = Object.keys(effectiveTheme).length;

  const breadcrumbs = useMemo(
    () => (liveTunerOpen ? collectAncestorBreadcrumbs(selectedElementId) : []),
    [liveTunerOpen, selectedElementId]
  );

  const elementJumpOptions = useMemo<TacticalSelectOption[]>(() => {
    if (!liveTunerOpen) return [];
    const visibleIds = listVisibleTaggedUiIds();
    const modifiedIds = Object.keys(effectiveElements).sort();
    const seen = new Set<string>();
    const opts: TacticalSelectOption[] = [];

    for (const id of modifiedIds) {
      seen.add(id);
      const ov = effectiveElements[id];
      opts.push({
        value: id,
        label: ov?.hidden ? `${id} [HIDDEN]` : id,
        dotColor: ov?.hidden ? 'var(--spa-danger)' : 'var(--spa-amber)',
        badge: ov?.hidden ? 'HID' : 'MOD',
      });
    }
    for (const id of visibleIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      opts.push({
        value: id,
        label: id,
        dotColor: 'var(--spa-cyan)',
      });
    }
    return opts;
  }, [liveTunerOpen, effectiveElements, selectedElementId]);

  const regionOptions = useMemo<TacticalSelectOption[]>(
    () =>
      UI_LAYOUT_REGION_KEYS.map((key) => {
        const meta = UI_LAYOUT_REGION_META[key];
        const hasOverrides = Boolean(
          effectiveLayouts[key] && Object.keys(effectiveLayouts[key] ?? {}).length > 0
        );
        return {
          value: key,
          label: meta.label,
          dotColor: hasOverrides ? 'var(--spa-amber)' : 'var(--spa-text-muted)',
        };
      }),
    [effectiveLayouts]
  );

  const fontSelectOptions = useMemo<TacticalSelectOption[]>(
    () => [
      { value: '__default__', label: 'Default Stack' },
      ...UI_BUNDLED_FONTS.map((f) => ({ value: f, label: f })),
    ],
    []
  );

  const mainTabItems = useMemo<readonly TacticalTabItem<EditorMainTab>[]>(
    () => [
      {
        id: 'element',
        label: 'Picked Element',
        icon: <Crosshair className="size-3" />,
        accent: 'amber',
        badge: modifiedElementCount > 0 ? modifiedElementCount : undefined,
      },
      {
        id: 'theme',
        label: 'Global Theme',
        icon: <Palette className="size-3" />,
        accent: 'cyan',
        badge: modifiedThemeCount > 0 ? modifiedThemeCount : undefined,
      },
    ],
    [modifiedElementCount, modifiedThemeCount]
  );

  if (!__ENABLE_ADMIN_TOOLS__ || !isHouseAdminRole(player.role) || !liveTunerOpen) {
    return null;
  }

  const selectedOverride = selectedElementId ? effectiveElements[selectedElementId] ?? {} : {};
  const savedSelectedOverride = selectedElementId
    ? activeKit?.elementOverrides?.[selectedElementId] ?? {}
    : {};
  const selectedHasOverrides = Object.keys(selectedOverride).length > 0;

  const regionMeta = UI_LAYOUT_REGION_META[selectedRegion];
  const currentRegionValues = effectiveLayouts[selectedRegion] ?? {};
  const savedRegionValues = activeKit?.layoutOverrides?.[selectedRegion] ?? {};
  const regionHasAnyOverride = Object.keys(currentRegionValues).length > 0;
  const regionHighlightActive = highlightedRegion === selectedRegion;

  const openColorStudio = (
    id: string,
    title: string,
    anchorEl: HTMLElement,
    hexValue: string,
    allowAlpha: boolean,
    onApply: (nextHex: string) => void,
    onReset?: () => void
  ) => {
    setColorPicker({ id, title, anchorEl, hexValue, allowAlpha, onApply, onReset });
  };

  const handleCommit = async () => {
    setCommitting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const saved = await commitAllDrafts();
      setStatusMsg(`Saved to "${saved.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to commit UI kit overrides');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <TooltipProvider delay={150}>
      <FloatingWindow
        title="Live UI Editor"
        subtitle={activeKit?.name || 'Industrial Gunmetal (Default)'}
        accentColor="#ffb000"
        isOpen={liveTunerOpen}
        onClose={() => {
          setColorPicker(null);
          setLiveTunerOpen(false);
        }}
        defaultAnchor="top-right"
        defaultOffset={{ x: 16, y: 56 }}
        boundsRef={boundsRef}
        zIndex={120}
        widthClass="w-[356px]"
        maxHeightClass="max-h-[82vh]"
        portalToBody
        tunerChrome
        badge={
          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setPickMode(!pickMode)}
              aria-pressed={pickMode}
              title="Click any highlighted UI element on screen (ESC cancels)"
              className={cn(
                'h-5 px-1.5 gap-1 rounded-none font-mono text-[9px] uppercase tracking-wider cursor-pointer shrink-0',
                pickMode
                  ? 'border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a] hover:bg-[var(--spa-amber-hot)]'
                  : 'border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/[0.12] hover:text-white'
              )}
            >
              <Crosshair className="size-3" />
              <span>{pickMode ? 'Picking' : 'Pick'}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="xs"
              onPointerDown={() => setPeekOriginal(true)}
              onPointerUp={() => setPeekOriginal(false)}
              onPointerLeave={() => setPeekOriginal(false)}
              onPointerCancel={() => setPeekOriginal(false)}
              title="Hold to peek at original un-edited baseline UI"
              className={cn(
                'h-5 px-1.5 gap-1 rounded-none font-mono text-[9px] uppercase tracking-wider cursor-pointer shrink-0',
                peekOriginal
                  ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan)] text-[#06070a]'
                  : 'border-white/15 bg-white/[0.04] text-slate-300 hover:bg-white/[0.12] hover:text-white'
              )}
            >
              <Eye className="size-3" />
              <span>Peek</span>
            </Button>
          </div>
        }
        footer={
          <div className="w-full flex items-center justify-between gap-2">
            <span
              className={cn(
                'px-1.5 py-0.5 border font-mono text-[9px] font-bold uppercase tracking-wider spa-tabular shrink-0',
                dirtyCount > 0
                  ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-muted)]'
              )}
            >
              {dirtyCount > 0 ? `${dirtyCount} Dirty` : 'Clean'}
            </span>

            <div className="flex items-center gap-1.5">
              <DeckButton
                variant="ghost"
                size="sm"
                onClick={() => {
                  discardAllDrafts();
                  setColorPicker(null);
                  setStatusMsg(null);
                  setErrorMsg(null);
                }}
                disabled={committing || dirtyCount === 0}
              >
                Discard
              </DeckButton>
              <DeckButton
                variant="primary"
                size="sm"
                onClick={() => void handleCommit()}
                disabled={committing || dirtyCount === 0}
              >
                <Save className="size-3" />
                <span>{committing ? 'Saving...' : 'COMMIT TO LIVE KIT'}</span>
              </DeckButton>
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-3 p-3">
          {/* Top Mode Tabs: Picked Element vs Global Theme */}
          <TacticalTabBar
            items={mainTabItems}
            value={mainTab}
            onChange={(next) => {
              setMainTab(next);
              setColorPicker(null);
            }}
            size="sm"
          />

          {mainTab === 'element' ? (
            <div className="flex flex-col gap-3">
              {/* Jump / Modified Elements Selector */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                    Element Target
                  </span>
                  <span className="font-mono text-[9px] text-[var(--spa-text-muted)]">
                    Alt+Shift+L
                  </span>
                </div>
                <TacticalSelect
                  size="sm"
                  accent="amber"
                  searchable
                  searchPlaceholder="Filter uiId..."
                  placeholder="Pick an element or choose uiId..."
                  value={selectedElementId ?? ''}
                  options={elementJumpOptions}
                  positionerClassName="z-[130]"
                  tunerChrome
                  onValueChange={(nextId) => {
                    selectElement(nextId || null);
                    setStatusMsg(null);
                    setErrorMsg(null);
                  }}
                />
              </div>

              {/* Ancestor Parent/Child Breadcrumb */}
              {breadcrumbs.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 px-2 py-1.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] font-mono text-[9.5px]">
                  {breadcrumbs.map((crumb, idx) => {
                    const active = crumb === selectedElementId;
                    return (
                      <React.Fragment key={crumb}>
                        {idx > 0 && (
                          <ChevronRight className="size-2.5 text-[var(--spa-text-muted)] shrink-0" />
                        )}
                        <button
                          type="button"
                          onClick={() => selectElement(crumb)}
                          className={cn(
                            'px-1 py-0.5 cursor-pointer spa-snap',
                            active
                              ? 'bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] font-bold'
                              : 'text-[var(--spa-text-secondary)] hover:text-white'
                          )}
                        >
                          {crumb}
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>
              )}

              {!selectedElementId ? (
                <div className="p-3 border border-dashed border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex flex-col items-center gap-2 text-center">
                  <Crosshair className="size-5 text-[var(--spa-amber)]" />
                  <p className="font-mono text-[10.5px] text-[var(--spa-text-secondary)] leading-relaxed">
                    Click <strong className="text-[var(--spa-amber-hot)]">Pick</strong> above to
                    select any tagged panel or grid across Play, Lobby, Barracks, Comms, or Dev
                    Tuning — then drag its 8-handle window frame directly.
                  </p>
                </div>
              ) : (
                <>
                  {/* 3 Compact Micro-Tabs: Layout | Type | Color */}
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'layout', label: 'Layout', icon: <SlidersHorizontal className="size-3" /> },
                        { id: 'type', label: 'Type', icon: <Type className="size-3" /> },
                        { id: 'color', label: 'Color', icon: <Palette className="size-3" /> },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setElementSubTab(t.id);
                          setColorPicker(null);
                        }}
                        className={cn(
                          'h-7 px-2 border font-mono text-[10px] font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1 cursor-pointer spa-snap',
                          elementSubTab === t.id
                            ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                            : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-white'
                        )}
                      >
                        {t.icon}
                        <span>{t.label}</span>
                      </button>
                    ))}
                  </div>

                  {elementSubTab === 'layout' && (
                    <div className="flex flex-col gap-2.5">
                      {/* Grid Col Span */}
                      <div className="flex flex-col gap-1">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--spa-text-secondary)]">
                          Grid Column Span
                        </span>
                        <div className="grid grid-cols-6 gap-1">
                          {COL_SPAN_OPTIONS.map((opt) => {
                            const active = (selectedOverride.colSpan ?? 'auto') === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() =>
                                  patchDraftElement(selectedElementId, {
                                    colSpan: opt.value === 'auto' ? undefined : opt.value,
                                  })
                                }
                                className={cn(
                                  'h-6 border font-mono text-[9.5px] font-bold uppercase cursor-pointer spa-snap',
                                  active
                                    ? 'border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a]'
                                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-white'
                                )}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <TacticalSliderField
                        label="Flex / Grid Order"
                        value={selectedOverride.order ?? 0}
                        onChange={(v) => patchDraftElement(selectedElementId, { order: Math.round(v) })}
                        min={-20}
                        max={40}
                        step={1}
                        integer
                        accent="amber"
                        size="sm"
                        dirty={selectedOverride.order !== savedSelectedOverride.order}
                        baselineLabel={selectedOverride.order !== undefined ? 'def 0' : 'auto'}
                        onUndo={
                          selectedOverride.order !== undefined
                            ? () => patchDraftElement(selectedElementId, { order: undefined })
                            : undefined
                        }
                      />

                      <TacticalSliderField
                        label="Width"
                        value={selectedOverride.widthPx ?? 480}
                        onChange={(v) => patchDraftElement(selectedElementId, { widthPx: Math.round(v) })}
                        min={40}
                        max={2400}
                        step={4}
                        integer
                        unit="px"
                        accent="amber"
                        size="sm"
                        dirty={selectedOverride.widthPx !== savedSelectedOverride.widthPx}
                        baselineLabel={selectedOverride.widthPx !== undefined ? 'custom' : 'auto'}
                        onUndo={
                          selectedOverride.widthPx !== undefined
                            ? () => patchDraftElement(selectedElementId, { widthPx: undefined })
                            : undefined
                        }
                      />

                      <TacticalSliderField
                        label="Max Width"
                        value={selectedOverride.maxWidthPx ?? 1280}
                        onChange={(v) => patchDraftElement(selectedElementId, { maxWidthPx: Math.round(v) })}
                        min={40}
                        max={2400}
                        step={4}
                        integer
                        unit="px"
                        accent="amber"
                        size="sm"
                        dirty={selectedOverride.maxWidthPx !== savedSelectedOverride.maxWidthPx}
                        baselineLabel={selectedOverride.maxWidthPx !== undefined ? 'custom' : 'auto'}
                        onUndo={
                          selectedOverride.maxWidthPx !== undefined
                            ? () => patchDraftElement(selectedElementId, { maxWidthPx: undefined })
                            : undefined
                        }
                      />

                      <TacticalSliderField
                        label="Min Height"
                        value={selectedOverride.minHeightPx ?? 200}
                        onChange={(v) => patchDraftElement(selectedElementId, { minHeightPx: Math.round(v) })}
                        min={24}
                        max={1600}
                        step={4}
                        integer
                        unit="px"
                        accent="amber"
                        size="sm"
                        dirty={selectedOverride.minHeightPx !== savedSelectedOverride.minHeightPx}
                        baselineLabel={selectedOverride.minHeightPx !== undefined ? 'custom' : 'auto'}
                        onUndo={
                          selectedOverride.minHeightPx !== undefined
                            ? () => patchDraftElement(selectedElementId, { minHeightPx: undefined })
                            : undefined
                        }
                      />

                      <TacticalSliderField
                        label="Padding"
                        value={selectedOverride.paddingPx ?? 12}
                        onChange={(v) => patchDraftElement(selectedElementId, { paddingPx: Math.round(v) })}
                        min={0}
                        max={64}
                        step={1}
                        integer
                        unit="px"
                        accent="amber"
                        size="sm"
                        dirty={selectedOverride.paddingPx !== savedSelectedOverride.paddingPx}
                        baselineLabel={selectedOverride.paddingPx !== undefined ? 'custom' : 'auto'}
                        onUndo={
                          selectedOverride.paddingPx !== undefined
                            ? () => patchDraftElement(selectedElementId, { paddingPx: undefined })
                            : undefined
                        }
                      />

                      <TacticalSliderField
                        label="Gap"
                        value={selectedOverride.gapPx ?? 10}
                        onChange={(v) => patchDraftElement(selectedElementId, { gapPx: Math.round(v) })}
                        min={0}
                        max={48}
                        step={1}
                        integer
                        unit="px"
                        accent="amber"
                        size="sm"
                        dirty={selectedOverride.gapPx !== savedSelectedOverride.gapPx}
                        baselineLabel={selectedOverride.gapPx !== undefined ? 'custom' : 'auto'}
                        onUndo={
                          selectedOverride.gapPx !== undefined
                            ? () => patchDraftElement(selectedElementId, { gapPx: undefined })
                            : undefined
                        }
                      />

                      <TacticalSliderField
                        label="Offset X"
                        value={selectedOverride.offsetXPx ?? 0}
                        onChange={(v) => patchDraftElement(selectedElementId, { offsetXPx: Math.round(v) })}
                        min={-400}
                        max={400}
                        step={2}
                        integer
                        unit="px"
                        accent="amber"
                        size="sm"
                        dirty={selectedOverride.offsetXPx !== savedSelectedOverride.offsetXPx}
                        baselineLabel={selectedOverride.offsetXPx !== undefined ? 'def 0px' : '0px'}
                        onUndo={
                          selectedOverride.offsetXPx !== undefined
                            ? () => patchDraftElement(selectedElementId, { offsetXPx: undefined })
                            : undefined
                        }
                      />

                      <TacticalSliderField
                        label="Offset Y"
                        value={selectedOverride.offsetYPx ?? 0}
                        onChange={(v) => patchDraftElement(selectedElementId, { offsetYPx: Math.round(v) })}
                        min={-400}
                        max={400}
                        step={2}
                        integer
                        unit="px"
                        accent="amber"
                        size="sm"
                        dirty={selectedOverride.offsetYPx !== savedSelectedOverride.offsetYPx}
                        baselineLabel={selectedOverride.offsetYPx !== undefined ? 'def 0px' : '0px'}
                        onUndo={
                          selectedOverride.offsetYPx !== undefined
                            ? () => patchDraftElement(selectedElementId, { offsetYPx: undefined })
                            : undefined
                        }
                      />

                      <TacticalSliderField
                        label="Scale"
                        value={selectedOverride.scale ?? 1.0}
                        onChange={(v) => patchDraftElement(selectedElementId, { scale: v })}
                        min={0.6}
                        max={1.5}
                        step={0.01}
                        unit="×"
                        accent="amber"
                        size="sm"
                        dirty={selectedOverride.scale !== savedSelectedOverride.scale}
                        baselineLabel={selectedOverride.scale !== undefined ? 'def 1×' : '1×'}
                        onUndo={
                          selectedOverride.scale !== undefined
                            ? () => patchDraftElement(selectedElementId, { scale: undefined })
                            : undefined
                        }
                      />

                      <div className="flex items-center justify-between px-2.5 py-2 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)]">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--spa-text-secondary)]">
                          <EyeOff className="size-3 text-[var(--spa-danger)]" />
                          <span>Hide Element</span>
                        </span>
                        <Switch
                          checked={Boolean(selectedOverride.hidden)}
                          onCheckedChange={(checked) =>
                            patchDraftElement(selectedElementId, {
                              hidden: checked ? true : undefined,
                            })
                          }
                        />
                      </div>
                    </div>
                  )}

                  {elementSubTab === 'type' && (
                    <div className="flex flex-col gap-2.5">
                      <div className="flex flex-col gap-1">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--spa-text-secondary)]">
                          Font Family
                        </span>
                        <div className="grid grid-cols-4 gap-1">
                          {FONT_FAMILY_OPTIONS.map((opt) => {
                            const active = (selectedOverride.fontFamily ?? 'inherit') === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() =>
                                  patchDraftElement(selectedElementId, {
                                    fontFamily: opt.value === 'inherit' ? undefined : opt.value,
                                  })
                                }
                                className={cn(
                                  'h-7 border font-mono text-[10px] font-bold uppercase cursor-pointer spa-snap',
                                  active
                                    ? 'border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a]'
                                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-white'
                                )}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <TacticalSliderField
                        label="Font Size"
                        value={selectedOverride.fontSizePx ?? 12}
                        onChange={(v) =>
                          patchDraftElement(selectedElementId, { fontSizePx: Math.round(v) })
                        }
                        min={9}
                        max={48}
                        step={1}
                        integer
                        unit="px"
                        accent="amber"
                        size="sm"
                        dirty={selectedOverride.fontSizePx !== savedSelectedOverride.fontSizePx}
                        baselineLabel={selectedOverride.fontSizePx !== undefined ? 'custom' : 'inherit'}
                        onUndo={
                          selectedOverride.fontSizePx !== undefined
                            ? () => patchDraftElement(selectedElementId, { fontSizePx: undefined })
                            : undefined
                        }
                      />

                      <div className="flex flex-col gap-1">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--spa-text-secondary)]">
                          Font Weight
                        </span>
                        <TacticalSelect
                          size="sm"
                          accent="amber"
                          value={
                            selectedOverride.fontWeight !== undefined
                              ? String(selectedOverride.fontWeight)
                              : 'inherit'
                          }
                          options={FONT_WEIGHT_OPTIONS}
                          positionerClassName="z-[130]"
                          tunerChrome
                          onValueChange={(next) =>
                            patchDraftElement(selectedElementId, {
                              fontWeight: next === 'inherit' ? undefined : Number(next),
                            })
                          }
                        />
                      </div>

                      <TacticalSliderField
                        label="Letter Spacing"
                        value={selectedOverride.letterSpacingEm ?? 0}
                        onChange={(v) =>
                          patchDraftElement(selectedElementId, { letterSpacingEm: v })
                        }
                        min={-0.05}
                        max={0.35}
                        step={0.01}
                        unit="em"
                        accent="amber"
                        size="sm"
                        dirty={
                          selectedOverride.letterSpacingEm !==
                          savedSelectedOverride.letterSpacingEm
                        }
                        baselineLabel={
                          selectedOverride.letterSpacingEm !== undefined ? 'custom' : 'inherit'
                        }
                        onUndo={
                          selectedOverride.letterSpacingEm !== undefined
                            ? () =>
                                patchDraftElement(selectedElementId, {
                                  letterSpacingEm: undefined,
                                })
                            : undefined
                        }
                      />
                    </div>
                  )}

                  {elementSubTab === 'color' && (
                    <div className="flex flex-col gap-2">
                      {(
                        [
                          {
                            key: 'backgroundColor',
                            label: 'Background',
                            fallback: '#12141c',
                          },
                          {
                            key: 'borderColor',
                            label: 'Border / Chamfer',
                            fallback: '#00e5ff',
                          },
                          {
                            key: 'textColor',
                            label: 'Text Color',
                            fallback: '#f4f5f0',
                          },
                        ] as const
                      ).map((c) => {
                        const val = selectedOverride[c.key];
                        return (
                          <div
                            key={c.key}
                            className="flex items-center justify-between gap-2 px-2.5 py-2 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)]"
                          >
                            <div className="min-w-0">
                              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                                {c.label}
                              </div>
                              <div className="font-mono text-[9px] text-[var(--spa-text-muted)]">
                                {val || 'Inherit'}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) =>
                                  openColorStudio(
                                    `el:${selectedElementId}:${c.key}`,
                                    `${c.label} · ${selectedElementId}`,
                                    e.currentTarget,
                                    val || c.fallback,
                                    true,
                                    (nextHex) =>
                                      patchDraftElement(selectedElementId, { [c.key]: nextHex }),
                                    () =>
                                      patchDraftElement(selectedElementId, { [c.key]: undefined })
                                  )
                                }
                                style={{ backgroundColor: val || c.fallback }}
                                className="h-6 w-10 border-2 border-[var(--spa-border-bright)] cursor-pointer shadow-[2px_2px_0px_#000000]"
                                title={`Edit ${c.label}`}
                              />
                              {val && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchDraftElement(selectedElementId, { [c.key]: undefined })
                                  }
                                  className="h-6 px-1.5 border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-white cursor-pointer"
                                  title="Clear override"
                                >
                                  <RotateCcw className="size-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Reset Picked Element */}
                  <div className="pt-1 border-t border-[var(--spa-border-dim)]/60 flex items-center justify-between gap-2">
                    <DeckButton
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        resetDraftElement(selectedElementId);
                        setColorPicker(null);
                      }}
                      disabled={!selectedHasOverrides}
                      className="h-6 px-2 text-[10px]"
                    >
                      <RotateCcw className="size-3" />
                      <span>Reset Element</span>
                    </DeckButton>
                  </div>
                </>
              )}
            </div>
          ) : (
            /* GLOBAL THEME TAB */
            <div className="flex flex-col gap-3">
              {/* Bundled Font Stack Selectors */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                    Global Font Stacks
                  </span>
                  <span className="font-mono text-[9px] text-[var(--spa-text-muted)]">
                    @fontsource
                  </span>
                </div>
                {UI_THEME_FONT_TOKENS.map((fMeta) => {
                  const currentVal = effectiveTheme[fMeta.key];
                  return (
                    <div key={fMeta.key} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[9.5px] font-mono">
                        <span className="text-[var(--spa-text-secondary)]">{fMeta.label}</span>
                        <span className="text-[var(--spa-text-muted)]">{fMeta.defaultFont}</span>
                      </div>
                      <TacticalSelect
                        size="sm"
                        accent="cyan"
                        value={currentVal || '__default__'}
                        options={fontSelectOptions}
                        positionerClassName="z-[130]"
                        tunerChrome
                        dirty={Boolean(currentVal)}
                        onValueChange={(next) =>
                          patchDraftThemeToken(
                            fMeta.key,
                            next === '__default__' ? undefined : next
                          )
                        }
                      />
                    </div>
                  );
                })}
              </div>

              {/* Global --spa-* Color Swatch Grid */}
              <div className="flex flex-col gap-2 pt-2 border-t border-[var(--spa-border-dim)]/70">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                    Global Palette Tokens
                  </span>
                  <DeckButton
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      resetDraftThemeTokens();
                      setColorPicker(null);
                    }}
                    disabled={modifiedThemeCount === 0}
                    className="h-5 px-1.5 text-[9px]"
                  >
                    <RotateCcw className="size-2.5" />
                    <span>Reset Theme</span>
                  </DeckButton>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {UI_THEME_COLOR_TOKENS.map((tok) => {
                    const customVal = effectiveTheme[tok.key];
                    const displayColor = customVal || tok.defaultHex;
                    return (
                      <div
                        key={tok.key}
                        className={cn(
                          'flex items-center gap-1.5 px-2 py-1.5 border bg-[var(--spa-surface-well)]',
                          customVal
                            ? 'border-[var(--spa-amber)]'
                            : 'border-[var(--spa-border-dim)]'
                        )}
                      >
                        <button
                          type="button"
                          onClick={(e) =>
                            openColorStudio(
                              `theme:${tok.key}`,
                              `${tok.label} (${tok.cssVar})`,
                              e.currentTarget,
                              displayColor,
                              false,
                              (nextHex) => patchDraftThemeToken(tok.key as UiThemeColorKey, nextHex),
                              () => patchDraftThemeToken(tok.key as UiThemeColorKey, undefined)
                            )
                          }
                          style={{ backgroundColor: displayColor }}
                          className="size-5 shrink-0 border border-white/30 cursor-pointer"
                          title={`Edit ${tok.cssVar}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-[9.5px] font-bold text-[var(--spa-text-primary)] truncate leading-tight">
                            {tok.label}
                          </div>
                          <div className="font-mono text-[8.5px] text-[var(--spa-text-muted)] truncate">
                            {customVal || tok.defaultHex}
                          </div>
                        </div>
                        {customVal && (
                          <button
                            type="button"
                            onClick={() => patchDraftThemeToken(tok.key, undefined)}
                            className="text-[var(--spa-text-muted)] hover:text-white cursor-pointer shrink-0"
                            title="Reset token"
                          >
                            <RotateCcw className="size-2.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Collapsible Legacy 6-Region Presets */}
              <div className="pt-2 border-t border-[var(--spa-border-dim)]/70">
                <button
                  type="button"
                  onClick={() => setLegacyPresetsOpen((o) => !o)}
                  className="w-full flex items-center justify-between py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] hover:text-white cursor-pointer"
                >
                  <span>Region Layout Presets (6)</span>
                  {legacyPresetsOpen ? (
                    <ChevronDown className="size-3.5" />
                  ) : (
                    <ChevronRight className="size-3.5" />
                  )}
                </button>

                {legacyPresetsOpen && (
                  <div className="mt-2 flex flex-col gap-2.5">
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1 min-w-0">
                        <TacticalSelect
                          size="sm"
                          accent="amber"
                          value={selectedRegion}
                          options={regionOptions}
                          positionerClassName="z-[130]"
                          tunerChrome
                          onValueChange={(nextVal) => {
                            const nextRegion = nextVal as UiLayoutRegionKey;
                            setSelectedRegion(nextRegion);
                            if (highlightedRegion !== null) {
                              setHighlightedRegion(nextRegion);
                            }
                          }}
                        />
                      </div>
                      <DeckButton
                        variant={regionHighlightActive ? 'amber' : 'outline'}
                        size="sm"
                        onClick={() =>
                          setHighlightedRegion(regionHighlightActive ? null : selectedRegion)
                        }
                        className="h-7 px-2 text-[9.5px] shrink-0"
                      >
                        <Eye className="size-3" />
                        <span>Outline</span>
                      </DeckButton>
                    </div>

                    {regionMeta.fields.map((field) => {
                      const rawVal = currentRegionValues[field.key];
                      const isOverridden =
                        typeof rawVal === 'number' && Number.isFinite(rawVal);
                      const displayVal = isOverridden
                        ? (rawVal as number)
                        : field.defaultValue;
                      const savedVal = savedRegionValues[field.key];
                      const savedSet =
                        typeof savedVal === 'number' && Number.isFinite(savedVal);
                      const isDirty =
                        isOverridden !== savedSet ||
                        (isOverridden &&
                          savedSet &&
                          Math.abs((rawVal as number) - (savedVal as number)) > 0.0005);

                      return (
                        <TacticalSliderField
                          key={`${selectedRegion}-${field.key}`}
                          label={field.label}
                          value={displayVal}
                          onChange={(next) =>
                            patchDraftLayoutRegion(selectedRegion, {
                              [field.key as UiLayoutFieldKey]: next,
                            })
                          }
                          min={field.min}
                          max={field.max}
                          step={field.step}
                          integer={field.integer}
                          unit={field.unit}
                          accent="amber"
                          size="sm"
                          dirty={isDirty}
                          baselineLabel={
                            isOverridden ? `def ${field.defaultValue}${field.unit}` : 'default'
                          }
                          onUndo={
                            isOverridden
                              ? () =>
                                  patchDraftLayoutRegion(selectedRegion, {
                                    [field.key as UiLayoutFieldKey]: undefined,
                                  })
                              : undefined
                          }
                        />
                      );
                    })}

                    <DeckButton
                      variant="ghost"
                      size="sm"
                      onClick={() => resetDraftLayoutRegion(selectedRegion)}
                      disabled={!regionHasAnyOverride}
                      className="h-6 px-2 text-[10px] self-start"
                    >
                      <RotateCcw className="size-3" />
                      <span>Reset Region to Default</span>
                    </DeckButton>
                  </div>
                )}
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="inline-flex items-center gap-1.5 px-2 py-1 border border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] font-mono text-[10px] text-[var(--spa-emerald)]">
              <CheckCircle2 className="size-3 shrink-0" />
              <span className="truncate">{statusMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="px-2 py-1.5 border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[10px] font-mono text-[#ffb4c2]">
              {errorMsg}
            </div>
          )}
        </div>
      </FloatingWindow>

      {/* Shared ColorStudioPopover portaled above tuner at z-[135] */}
      {colorPicker && (
        <ColorStudioPopover
          open
          anchorEl={colorPicker.anchorEl}
          title={colorPicker.title}
          value={parseColorToOklch(colorPicker.hexValue) ?? FALLBACK_OKLCH}
          allowAlpha={colorPicker.allowAlpha}
          zIndexClass="z-[135]"
          tunerChrome
          onChange={(nextOklch) => {
            const nextHex = formatColor(nextOklch, 'hex', colorPicker.allowAlpha);
            setColorPicker((prev) => (prev ? { ...prev, hexValue: nextHex } : null));
            colorPicker.onApply(nextHex);
          }}
          onReset={
            colorPicker.onReset
              ? () => {
                  colorPicker.onReset?.();
                  setColorPicker(null);
                }
              : undefined
          }
          onClose={() => setColorPicker(null)}
        />
      )}
    </TooltipProvider>
  );
};
