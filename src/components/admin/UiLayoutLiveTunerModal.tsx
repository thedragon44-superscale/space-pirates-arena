// src/components/admin/UiLayoutLiveTunerModal.tsx
// Non-blocking, draggable Admin Pop-Out Live Layout Tuner (z-[60]) built on FloatingWindow.
// Lets House Admins scrub bounded layout & dimension CSS variables over Play, Fleet, Barracks,
// or Comms in real time and commit straight to PostgreSQL `ui_kits.layout_overrides`.
import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  Eye,
  RotateCcw,
  Save,
} from 'lucide-react';
import {
  UI_LAYOUT_REGION_KEYS,
  UI_LAYOUT_REGION_META,
  type UiLayoutFieldKey,
  type UiLayoutRegionKey,
  countLayoutOverrideDiffs,
  useUiKitStore,
} from '../../services/uiKitService';
import { isHouseAdminRole, type PlayerSession } from '../../services/walletService';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import { FloatingWindow } from '../common/FloatingWindow';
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

export const UiLayoutLiveTunerModal: React.FC<UiLayoutLiveTunerModalProps> = ({
  player,
  boundsRef,
}) => {
  const activeKit = useUiKitStore((s) => s.activeKit);
  const liveTunerOpen = useUiKitStore((s) => s.liveTunerOpen);
  const highlightedRegion = useUiKitStore((s) => s.highlightedRegion);
  const draftLayoutOverrides = useUiKitStore((s) => s.draftLayoutOverrides);
  const setLiveTunerOpen = useUiKitStore((s) => s.setLiveTunerOpen);
  const setHighlightedRegion = useUiKitStore((s) => s.setHighlightedRegion);
  const patchDraftLayoutRegion = useUiKitStore((s) => s.patchDraftLayoutRegion);
  const resetDraftLayoutRegion = useUiKitStore((s) => s.resetDraftLayoutRegion);
  const discardDraftLayout = useUiKitStore((s) => s.discardDraftLayout);
  const commitDraftLayout = useUiKitStore((s) => s.commitDraftLayout);

  const [selectedRegion, setSelectedRegion] = useState<UiLayoutRegionKey>('fleet_dock');
  const [committing, setCommitting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveLayouts = draftLayoutOverrides ?? activeKit?.layoutOverrides ?? {};

  const dirtyCount = useMemo(
    () =>
      draftLayoutOverrides
        ? countLayoutOverrideDiffs(draftLayoutOverrides, activeKit?.layoutOverrides)
        : 0,
    [draftLayoutOverrides, activeKit?.layoutOverrides]
  );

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

  if (!__ENABLE_ADMIN_TOOLS__ || !isHouseAdminRole(player.role) || !liveTunerOpen) {
    return null;
  }

  const regionMeta = UI_LAYOUT_REGION_META[selectedRegion];
  const currentRegionValues = effectiveLayouts[selectedRegion] ?? {};
  const savedRegionValues = activeKit?.layoutOverrides?.[selectedRegion] ?? {};
  const regionHasAnyOverride = Object.keys(currentRegionValues).length > 0;
  const highlightActive = highlightedRegion === selectedRegion;

  const handleRegionChange = (nextVal: string) => {
    const nextRegion = nextVal as UiLayoutRegionKey;
    setSelectedRegion(nextRegion);
    if (highlightedRegion !== null) {
      setHighlightedRegion(nextRegion);
    }
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleToggleHighlight = () => {
    setHighlightedRegion(highlightActive ? null : selectedRegion);
  };

  const handleFieldChange = (fieldKey: UiLayoutFieldKey, nextVal: number) => {
    patchDraftLayoutRegion(selectedRegion, { [fieldKey]: nextVal });
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleClearField = (fieldKey: UiLayoutFieldKey) => {
    patchDraftLayoutRegion(selectedRegion, { [fieldKey]: undefined });
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleCommit = async () => {
    setCommitting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const saved = await commitDraftLayout();
      setStatusMsg(`Saved to "${saved.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to commit layout overrides');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <TooltipProvider delay={150}>
      <FloatingWindow
        title="Live Layout Tuner"
        subtitle={activeKit?.name || 'Industrial Gunmetal (Default)'}
        accentColor="#ffb000"
        isOpen={liveTunerOpen}
        onClose={() => setLiveTunerOpen(false)}
        defaultAnchor="top-right"
        defaultOffset={{ x: 16, y: 60 }}
        boundsRef={boundsRef}
        zIndex={60}
        widthClass="w-[340px]"
        maxHeightClass="max-h-[78vh]"
        badge={
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={handleToggleHighlight}
            aria-pressed={highlightActive}
            aria-label={
              highlightActive
                ? 'Disable region highlight outline'
                : 'Highlight selected region on screen'
            }
            title="Outline selected region in dashed amber"
            className={cn(
              'h-5 px-1.5 gap-1 rounded-none font-mono text-[9px] uppercase tracking-wider cursor-pointer shrink-0',
              highlightActive
                ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] hover:bg-[var(--spa-amber)] hover:text-[#06070a]'
                : 'border-white/15 bg-white/[0.04] text-slate-300 hover:bg-white/[0.12] hover:text-white'
            )}
          >
            {highlightActive ? <Crosshair className="size-3" /> : <Eye className="size-3" />}
            <span>Highlight</span>
          </Button>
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
                  discardDraftLayout();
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
        <div className="flex flex-col gap-3">
          {/* Region Selector */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                Target UI Region
              </span>
              <span className="font-mono text-[9px] text-[var(--spa-text-muted)]">
                {selectedRegion}
              </span>
            </div>
            <TacticalSelect
              size="sm"
              accent="amber"
              value={selectedRegion}
              options={regionOptions}
              onValueChange={handleRegionChange}
            />
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {regionMeta.targets.map((target) => (
                <span
                  key={target}
                  className="px-1.5 py-0.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] font-mono text-[9px] text-[var(--spa-cyan)]"
                >
                  {target}
                </span>
              ))}
            </div>
            <p className="text-[10.5px] leading-snug text-[var(--spa-text-secondary)]">
              {regionMeta.description}
            </p>
          </div>

          {/* Dynamic Scrubbable Sliders + Numeric Composites */}
          <div className="flex flex-col gap-2.5 pt-2 border-t border-[var(--spa-border-dim)]/70">
            {regionMeta.fields.map((field) => {
              const rawVal = currentRegionValues[field.key];
              const isOverridden = typeof rawVal === 'number' && Number.isFinite(rawVal);
              const displayVal = isOverridden ? (rawVal as number) : field.defaultValue;
              const savedVal = savedRegionValues[field.key];
              const savedSet = typeof savedVal === 'number' && Number.isFinite(savedVal);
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
                  onChange={(next) => handleFieldChange(field.key, next)}
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  integer={field.integer}
                  unit={field.unit}
                  accent="amber"
                  size="sm"
                  dirty={isDirty}
                  baselineLabel={isOverridden ? `def ${field.defaultValue}${field.unit}` : 'default'}
                  onUndo={isOverridden ? () => handleClearField(field.key) : undefined}
                />
              );
            })}
          </div>

          {/* Reset Region Action */}
          <div className="pt-1 border-t border-[var(--spa-border-dim)]/60 flex items-center justify-between gap-2">
            <DeckButton
              variant="ghost"
              size="sm"
              onClick={() => {
                resetDraftLayoutRegion(selectedRegion);
                setStatusMsg(null);
                setErrorMsg(null);
              }}
              disabled={!regionHasAnyOverride}
              className="h-6 px-2 text-[10px]"
            >
              <RotateCcw className="size-3" />
              <span>Reset Region to Default</span>
            </DeckButton>

            {statusMsg && (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--spa-emerald)] truncate">
                <CheckCircle2 className="size-3 shrink-0" />
                <span className="truncate">{statusMsg}</span>
              </span>
            )}
          </div>

          {errorMsg && (
            <div className="px-2 py-1.5 border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[10px] font-mono text-[#ffb4c2]">
              {errorMsg}
            </div>
          )}
        </div>
      </FloatingWindow>
    </TooltipProvider>
  );
};
