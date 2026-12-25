// src/components/admin/SPALoginSpreadPanel.tsx
// Admin Console "Login Spread" Manager for curating Hero Mechanics Slides
// and Faction & Esports Crests using the existing Narrative Media Library.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FolderOpen,
  LayoutTemplate,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspaceDirty } from '../../config/shellStore';
import type { NarrativeAsset } from '../../services/campaignAdminService';
import {
  CREST_ACCENT_SWATCHES,
  DEFAULT_LOGIN_SHOWCASE_CONFIG,
  LOGIN_FALLBACK_IMAGE_URL,
  LOGIN_SHOWCASE_LIMITS,
  type LoginCrestItem,
  type LoginHeroSlide,
  type LoginShowcaseConfig,
  adminFetchLoginShowcase,
  adminResetLoginShowcase,
  adminSaveLoginShowcase,
  resolveShowcaseAssetUrl,
  validateLoginShowcaseConfig,
} from '../../services/loginShowcaseService';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import { MediaPickerModal } from './campaign/MediaPickerModal';
import { DeckButton, DeckIconButton } from './ui';

type PickerTarget =
  | { kind: 'slide'; index: number; currentPath?: string }
  | { kind: 'crest'; index: number; currentPath?: string }
  | { kind: 'wildCardFallback'; currentPath?: string };

function charCount(value: string): number {
  return Array.from(value).length;
}

function makeUniqueId(prefix: string, existing: ReadonlyArray<{ id: string }>): string {
  const taken = new Set(existing.map((it) => it.id));
  for (let i = 1; i < 999; i++) {
    const candidate = `${prefix}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${prefix}-${Date.now()}`;
}

function serializeComparable(cfg: LoginShowcaseConfig | null): string {
  if (!cfg) return '';
  return JSON.stringify({
    issueLabel: cfg.issueLabel,
    mastheadTag: cfg.mastheadTag,
    heroSlides: cfg.heroSlides.map((s, idx) => ({
      id: s.id,
      assetId: s.assetId,
      tabLabel: s.tabLabel,
      subTag: s.subTag,
      kicker: s.kicker,
      headline: s.headline,
      caption: s.caption,
      sortOrder: idx,
      enabled: s.enabled,
    })),
    wildCard: {
      title: cfg.wildCard.title,
      fallbackAssetId: cfg.wildCard.fallbackAssetId,
      crests: cfg.wildCard.crests.map((c, idx) => ({
        id: c.id,
        assetId: c.assetId,
        code: c.code,
        name: c.name,
        caption: c.caption,
        accentColor: c.accentColor,
        sortOrder: idx,
        enabled: c.enabled,
      })),
    },
  });
}

interface FieldCounterProps {
  value: string;
  max: number;
  error?: string;
}

const FieldCounter: React.FC<FieldCounterProps> = ({ value, max, error }) => {
  const count = charCount(value.trim());
  const over = count > max;
  return (
    <span
      className={cn(
        'font-mono text-[10px] tabular-nums',
        over || error ? 'text-[var(--spa-danger)] font-bold' : 'text-[var(--spa-text-muted)]'
      )}
    >
      {error ? `${error} · ` : ''}
      {count}/{max}
    </span>
  );
};

export const SPALoginSpreadPanel: React.FC = () => {
  const [savedConfig, setSavedConfig] = useState<LoginShowcaseConfig | null>(null);
  const [draft, setDraft] = useState<LoginShowcaseConfig>(DEFAULT_LOGIN_SHOWCASE_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const cfg = await adminFetchLoginShowcase();
      setSavedConfig(cfg);
      setDraft(cfg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load login spread configuration');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const validationErrors = useMemo(() => validateLoginShowcaseConfig(draft), [draft]);
  const validationErrorCount = Object.keys(validationErrors).length;

  const isDirty = useMemo(() => {
    if (!savedConfig) return false;
    return serializeComparable(draft) !== serializeComparable(savedConfig);
  }, [draft, savedConfig]);

  useWorkspaceDirty('login-spread', isDirty ? 1 : 0);

  const handleSave = async () => {
    if (validationErrorCount > 0 || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await adminSaveLoginShowcase(draft);
      setSavedConfig(updated);
      setDraft(updated);
      setNotice(`Published v${updated.version ?? 1} to Login Screen.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish login spread');
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefaults = async () => {
    if (resetting) return;
    setResetArmed(false);
    setResetting(true);
    setError(null);
    setNotice(null);
    try {
      const resetCfg = await adminResetLoginShowcase();
      setSavedConfig(resetCfg);
      setDraft(resetCfg);
      setNotice('Reset Login Spread to compiled defaults.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset login spread');
    } finally {
      setResetting(false);
    }
  };

  // --- Hero Slide Mutations ---
  const updateSlide = (index: number, patch: Partial<LoginHeroSlide>) => {
    setNotice(null);
    setDraft((prev) => ({
      ...prev,
      heroSlides: prev.heroSlides.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    }));
  };

  const addSlide = () => {
    if (draft.heroSlides.length >= LOGIN_SHOWCASE_LIMITS.maxHeroSlides) return;
    setNotice(null);
    setDraft((prev) => {
      const nextNum = prev.heroSlides.length + 1;
      const newSlide: LoginHeroSlide = {
        id: makeUniqueId('slide', prev.heroSlides),
        assetId: '',
        tabLabel: `Feature ${nextNum}`,
        subTag: 'Arena Preview',
        kicker: `MECHANIC ${String(nextNum).padStart(2, '0')} // FEATURE`,
        headline: 'NEW TACTICAL HEADLINE',
        caption: '',
        sortOrder: prev.heroSlides.length,
        enabled: true,
      };
      return { ...prev, heroSlides: [...prev.heroSlides, newSlide] };
    });
  };

  const moveSlide = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= draft.heroSlides.length) return;
    setNotice(null);
    setDraft((prev) => {
      const next = [...prev.heroSlides];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return {
        ...prev,
        heroSlides: next.map((s, idx) => ({ ...s, sortOrder: idx })),
      };
    });
  };

  const removeSlide = (index: number) => {
    setNotice(null);
    setDraft((prev) => ({
      ...prev,
      heroSlides: prev.heroSlides
        .filter((_, i) => i !== index)
        .map((s, idx) => ({ ...s, sortOrder: idx })),
    }));
  };

  // --- Wild Card Crest Mutations ---
  const updateCrest = (index: number, patch: Partial<LoginCrestItem>) => {
    setNotice(null);
    setDraft((prev) => ({
      ...prev,
      wildCard: {
        ...prev.wildCard,
        crests: prev.wildCard.crests.map((c, i) => (i === index ? { ...c, ...patch } : c)),
      },
    }));
  };

  const addCrest = () => {
    if (draft.wildCard.crests.length >= LOGIN_SHOWCASE_LIMITS.maxCrests) return;
    setNotice(null);
    setDraft((prev) => {
      const nextNum = prev.wildCard.crests.length + 1;
      const swatch = CREST_ACCENT_SWATCHES[(nextNum - 1) % CREST_ACCENT_SWATCHES.length];
      const newCrest: LoginCrestItem = {
        id: makeUniqueId('crest', prev.wildCard.crests),
        assetId: '',
        code: `SQ${nextNum}`,
        name: `Squadron ${nextNum}`,
        caption: 'Custom faction or esports team crest projected onto fleet shields.',
        accentColor: swatch.hex,
        sortOrder: prev.wildCard.crests.length,
        enabled: true,
      };
      return {
        ...prev,
        wildCard: {
          ...prev.wildCard,
          crests: [...prev.wildCard.crests, newCrest],
        },
      };
    });
  };

  const moveCrest = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= draft.wildCard.crests.length) return;
    setNotice(null);
    setDraft((prev) => {
      const next = [...prev.wildCard.crests];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return {
        ...prev,
        wildCard: {
          ...prev.wildCard,
          crests: next.map((c, idx) => ({ ...c, sortOrder: idx })),
        },
      };
    });
  };

  const removeCrest = (index: number) => {
    setNotice(null);
    setDraft((prev) => ({
      ...prev,
      wildCard: {
        ...prev.wildCard,
        crests: prev.wildCard.crests
          .filter((_, i) => i !== index)
          .map((c, idx) => ({ ...c, sortOrder: idx })),
      },
    }));
  };

  // --- Shared Media Library Asset Selection ---
  const handleAssetSelected = (asset: NarrativeAsset) => {
    if (!pickerTarget) return;
    const resolvedImage = resolveShowcaseAssetUrl(asset.filePath);
    const resolvedThumb = resolveShowcaseAssetUrl(asset.thumbnailPath || asset.filePath);

    if (pickerTarget.kind === 'slide') {
      updateSlide(pickerTarget.index, {
        assetId: String(asset.id),
        imageUrl: resolvedImage,
        thumbnailUrl: resolvedThumb,
      });
    } else if (pickerTarget.kind === 'wildCardFallback') {
      setNotice(null);
      setDraft((prev) => ({
        ...prev,
        wildCard: {
          ...prev.wildCard,
          fallbackAssetId: String(asset.id),
          fallbackImageUrl: resolvedImage,
        },
      }));
    } else {
      updateCrest(pickerTarget.index, {
        assetId: String(asset.id),
        imageUrl: resolvedImage,
        thumbnailUrl: resolvedThumb,
      });
    }
    setPickerTarget(null);
  };

  const enabledSlidesCount = draft.heroSlides.filter((s) => s.enabled).length;
  const enabledCrestsCount = draft.wildCard.crests.filter((c) => c.enabled).length;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Top Action Bar */}
      <div className="shrink-0 px-5 py-3 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <LayoutTemplate className="size-4 text-[var(--spa-cyan)] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-extrabold uppercase tracking-[0.14em] text-[var(--spa-text-primary)]">
                Login Spread Curator
              </h2>
              {draft.version && (
                <span className="px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[var(--spa-cyan)]">
                  v{draft.version}
                </span>
              )}
              {isDirty && (
                <span className="px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase bg-[var(--spa-amber)] text-[#06070a]">
                  Unsaved
                </span>
              )}
              {validationErrorCount > 0 && (
                <span className="px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase bg-[var(--spa-danger)] text-white">
                  {validationErrorCount} Error{validationErrorCount === 1 ? '' : 's'}
                </span>
              )}
            </div>
            <p className="font-mono text-[11px] text-[var(--spa-text-secondary)] truncate">
              Curates the pre-auth Editorial Hero Mechanics Spread and Faction Crest Dossier using existing Media Library assets.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <DeckButton
            type="button"
            variant="ghost"
            size="sm"
            disabled={loading || saving || resetting}
            onClick={() => void loadConfig()}
          >
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
            <span>Reload</span>
          </DeckButton>

          {resetArmed ? (
            <div className="inline-flex items-center gap-1.5">
              <DeckButton
                type="button"
                variant="danger"
                size="sm"
                disabled={loading || saving || resetting}
                onClick={() => void handleResetToDefaults()}
              >
                <RotateCcw className="size-3.5" />
                <span>{resetting ? 'Resetting...' : 'Confirm Reset'}</span>
              </DeckButton>
              <DeckButton
                type="button"
                variant="ghost"
                size="sm"
                disabled={resetting}
                onClick={() => setResetArmed(false)}
              >
                <span>Cancel</span>
              </DeckButton>
            </div>
          ) : (
            <DeckButton
              type="button"
              variant="ghost"
              size="sm"
              disabled={loading || saving || resetting}
              onClick={() => setResetArmed(true)}
            >
              <RotateCcw className="size-3.5" />
              <span>Reset to Defaults</span>
            </DeckButton>
          )}

          <DeckButton
            type="button"
            variant="primary"
            size="sm"
            disabled={loading || saving || resetting || validationErrorCount > 0 || !isDirty}
            onClick={() => void handleSave()}
          >
            <Save className="size-3.5" />
            <span>{saving ? 'Publishing...' : 'Save & Publish'}</span>
          </DeckButton>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="max-w-7xl mx-auto w-full px-5 py-5 flex flex-col gap-5">
          {error && (
            <TelemetryWell
              tone="danger"
              contentClassName="px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#ffb4c2]"
            >
              <AlertTriangle className="size-4 shrink-0 text-[var(--spa-danger)]" />
              <span>{error}</span>
            </TelemetryWell>
          )}

          {notice && (
            <TelemetryWell
              tone="emerald"
              contentClassName="px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-200"
            >
              <CheckCircle2 className="size-4 shrink-0 text-[var(--spa-emerald)]" />
              <span>{notice}</span>
            </TelemetryWell>
          )}

          {loading ? (
            <div className="py-16 text-center font-mono text-xs text-[var(--spa-text-secondary)]">
              Loading Login Spread configuration...
            </div>
          ) : (
            <>
              {/* 1. Masthead & Section Metadata */}
              <TacticalFrame
                variant="telemetry"
                chamfer="sm"
                accent="cyan"
                contentClassName="p-4 flex flex-col gap-3"
              >
                <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-2">
                  <span className="font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)]">
                    Issue Masthead &amp; Wild Card Header
                  </span>
                  <span className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                    Updated: {draft.updatedAt ? new Date(draft.updatedAt).toLocaleString() : '—'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-secondary)]">
                        Issue Stamp
                      </Label>
                      <FieldCounter
                        value={draft.issueLabel}
                        max={LOGIN_SHOWCASE_LIMITS.issueLabel}
                        error={validationErrors.issueLabel}
                      />
                    </div>
                    <Input
                      value={draft.issueLabel}
                      maxLength={LOGIN_SHOWCASE_LIMITS.issueLabel + 6}
                      onChange={(e) => {
                        setNotice(null);
                        setDraft((prev) => ({ ...prev, issueLabel: e.target.value }));
                      }}
                      placeholder="SPA // ISSUE 05"
                      className="spa-input-deck h-9 rounded-none font-mono text-xs"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-secondary)]">
                        Masthead Tag
                      </Label>
                      <FieldCounter
                        value={draft.mastheadTag}
                        max={LOGIN_SHOWCASE_LIMITS.mastheadTag}
                        error={validationErrors.mastheadTag}
                      />
                    </div>
                    <Input
                      value={draft.mastheadTag}
                      maxLength={LOGIN_SHOWCASE_LIMITS.mastheadTag + 6}
                      onChange={(e) => {
                        setNotice(null);
                        setDraft((prev) => ({ ...prev, mastheadTag: e.target.value }));
                      }}
                      placeholder="OPEN BETA DOSSIER"
                      className="spa-input-deck h-9 rounded-none font-mono text-xs"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-secondary)]">
                        Wild Card Title
                      </Label>
                      <FieldCounter
                        value={draft.wildCard.title}
                        max={LOGIN_SHOWCASE_LIMITS.wildCardTitle}
                        error={validationErrors['wildCard.title']}
                      />
                    </div>
                    <Input
                      value={draft.wildCard.title}
                      maxLength={LOGIN_SHOWCASE_LIMITS.wildCardTitle + 6}
                      onChange={(e) => {
                        setNotice(null);
                        setDraft((prev) => ({
                          ...prev,
                          wildCard: { ...prev.wildCard, title: e.target.value },
                        }));
                      }}
                      placeholder="FACTION & SQUAD CRESTS"
                      className="spa-input-deck h-9 rounded-none font-mono text-xs"
                    />
                  </div>
                </div>
              </TacticalFrame>

              {/* 2. Hero Spread Slides Section */}
              <TacticalFrame
                variant="telemetry"
                chamfer="sm"
                accent="cyan"
                contentClassName="p-4 flex flex-col gap-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Sparkles className="size-4 text-[var(--spa-cyan)]" />
                    <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-text-primary)]">
                      Hero Spread Slides
                    </h3>
                    <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                      ({draft.heroSlides.length}/{LOGIN_SHOWCASE_LIMITS.maxHeroSlides} total ·{' '}
                      {enabledSlidesCount} enabled)
                    </span>
                  </div>

                  <DeckButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={draft.heroSlides.length >= LOGIN_SHOWCASE_LIMITS.maxHeroSlides}
                    onClick={addSlide}
                  >
                    <Plus className="size-3.5" />
                    <span>Add Slide</span>
                  </DeckButton>
                </div>

                {draft.heroSlides.length === 0 ? (
                  <div className="py-8 text-center font-mono text-xs text-[var(--spa-text-muted)] border border-dashed border-[var(--spa-border-dim)]">
                    No hero slides configured. Add a slide or Reset to Defaults.
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {draft.heroSlides.map((slide, idx) => {
                      const errPrefix = `slide.${idx}`;
                      const previewUrl = slide.imageUrl || LOGIN_FALLBACK_IMAGE_URL;
                      return (
                        <div
                          key={slide.id}
                          className={cn(
                            'border-2 p-3.5 bg-[#070c17]/90 flex flex-col gap-3',
                            slide.enabled
                              ? 'border-[var(--spa-border-dim)]'
                              : 'border-[var(--spa-border-dim)]/50 opacity-70'
                          )}
                        >
                          {/* Slide Row Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)]/70 pb-2">
                            <div className="flex items-center gap-2.5">
                              <span className="px-2 py-0.5 font-mono text-[10px] font-bold bg-[var(--spa-surface-well)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
                                SLIDE {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                                id: {slide.id}
                              </span>
                              {slide.assetId ? (
                                <span className="font-mono text-[10px] text-[var(--spa-emerald)]">
                                  Asset #{slide.assetId}
                                </span>
                              ) : (
                                <span className="font-mono text-[10px] text-[var(--spa-amber-hot)]">
                                  Fallback Artwork (spa_login.webp)
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              <label className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] cursor-pointer">
                                <Switch
                                  checked={slide.enabled}
                                  onCheckedChange={(checked) =>
                                    updateSlide(idx, { enabled: Boolean(checked) })
                                  }
                                />
                                <span>{slide.enabled ? 'Enabled' : 'Hidden'}</span>
                              </label>

                              <DeckIconButton
                                type="button"
                                aria-label="Move slide up"
                                disabled={idx === 0}
                                onClick={() => moveSlide(idx, -1)}
                              >
                                <ArrowUp className="size-3.5" />
                              </DeckIconButton>
                              <DeckIconButton
                                type="button"
                                aria-label="Move slide down"
                                disabled={idx === draft.heroSlides.length - 1}
                                onClick={() => moveSlide(idx, 1)}
                              >
                                <ArrowDown className="size-3.5" />
                              </DeckIconButton>
                              <DeckIconButton
                                type="button"
                                variant="danger"
                                aria-label="Remove slide"
                                onClick={() => removeSlide(idx)}
                              >
                                <Trash2 className="size-3.5" />
                              </DeckIconButton>
                            </div>
                          </div>

                          {/* Slide Body: Asset Preview + Fields */}
                          <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-3.5">
                            {/* Single Curated Image Picker */}
                            <div className="flex flex-col gap-2">
                              <div className="relative aspect-video w-full overflow-hidden border border-[var(--spa-border-dim)] bg-[#050811]">
                                <img
                                  src={previewUrl}
                                  alt={slide.tabLabel || `Slide ${idx + 1}`}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="flex items-center gap-1.5">
                                <DeckButton
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  className="flex-1"
                                  onClick={() =>
                                    setPickerTarget({
                                      kind: 'slide',
                                      index: idx,
                                      currentPath: slide.imageUrl,
                                    })
                                  }
                                >
                                  <FolderOpen className="size-3.5" />
                                  <span>{slide.assetId ? 'Change Asset' : 'Pick Asset'}</span>
                                </DeckButton>
                                {slide.assetId && (
                                  <DeckIconButton
                                    type="button"
                                    aria-label="Clear assigned asset"
                                    onClick={() =>
                                      updateSlide(idx, {
                                        assetId: '',
                                        imageUrl: undefined,
                                        thumbnailUrl: undefined,
                                      })
                                    }
                                  >
                                    <X className="size-3.5" />
                                  </DeckIconButton>
                                )}
                              </div>
                            </div>

                            {/* Editable Metadata Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center justify-between gap-2">
                                  <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                                    Tab Label *
                                  </Label>
                                  <FieldCounter
                                    value={slide.tabLabel}
                                    max={LOGIN_SHOWCASE_LIMITS.slideTabLabel}
                                    error={validationErrors[`${errPrefix}.tabLabel`]}
                                  />
                                </div>
                                <Input
                                  value={slide.tabLabel}
                                  onChange={(e) => updateSlide(idx, { tabLabel: e.target.value })}
                                  placeholder="Fleet Docker"
                                  className="spa-input-deck h-8 rounded-none font-mono text-xs"
                                />
                              </div>

                              <div className="flex flex-col gap-1">
                                <div className="flex items-center justify-between gap-2">
                                  <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                                    Sub-Tag
                                  </Label>
                                  <FieldCounter
                                    value={slide.subTag}
                                    max={LOGIN_SHOWCASE_LIMITS.slideSubTag}
                                    error={validationErrors[`${errPrefix}.subTag`]}
                                  />
                                </div>
                                <Input
                                  value={slide.subTag}
                                  onChange={(e) => updateSlide(idx, { subTag: e.target.value })}
                                  placeholder="Bay Staging"
                                  className="spa-input-deck h-8 rounded-none font-mono text-xs"
                                />
                              </div>

                              <div className="flex flex-col gap-1 sm:col-span-2 xl:col-span-1">
                                <div className="flex items-center justify-between gap-2">
                                  <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                                    Editorial Kicker
                                  </Label>
                                  <FieldCounter
                                    value={slide.kicker}
                                    max={LOGIN_SHOWCASE_LIMITS.slideKicker}
                                    error={validationErrors[`${errPrefix}.kicker`]}
                                  />
                                </div>
                                <Input
                                  value={slide.kicker}
                                  onChange={(e) => updateSlide(idx, { kicker: e.target.value })}
                                  placeholder="MECHANIC 01 // FLEET DOCKER"
                                  className="spa-input-deck h-8 rounded-none font-mono text-xs"
                                />
                              </div>

                              <div className="flex flex-col gap-1 sm:col-span-2 xl:col-span-3">
                                <div className="flex items-center justify-between gap-2">
                                  <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                                    Display Headline *
                                  </Label>
                                  <FieldCounter
                                    value={slide.headline}
                                    max={LOGIN_SHOWCASE_LIMITS.slideHeadline}
                                    error={validationErrors[`${errPrefix}.headline`]}
                                  />
                                </div>
                                <Input
                                  value={slide.headline}
                                  onChange={(e) => updateSlide(idx, { headline: e.target.value })}
                                  placeholder="SLOT PILOTS & RESOLVE CONFLICTS"
                                  className="spa-input-deck h-8 rounded-none font-mono text-xs"
                                />
                              </div>

                              <div className="flex flex-col gap-1 sm:col-span-2 xl:col-span-3">
                                <div className="flex items-center justify-between gap-2">
                                  <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                                    Caption (collapses cleanly if empty)
                                  </Label>
                                  <FieldCounter
                                    value={slide.caption}
                                    max={LOGIN_SHOWCASE_LIMITS.slideCaption}
                                    error={validationErrors[`${errPrefix}.caption`]}
                                  />
                                </div>
                                <Textarea
                                  rows={2}
                                  value={slide.caption}
                                  onChange={(e) => updateSlide(idx, { caption: e.target.value })}
                                  placeholder="Dock ship sprites over live pilot cards and stage campaign or arena squadrons."
                                  className="spa-input-deck rounded-none font-mono text-xs min-h-[54px] resize-none"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </TacticalFrame>

              {/* 3. Wild Card Crests Section */}
              <TacticalFrame
                variant="telemetry"
                chamfer="sm"
                accent="amber"
                contentClassName="p-4 flex flex-col gap-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Shield className="size-4 text-[var(--spa-amber-hot)]" />
                    <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-text-primary)]">
                      Wild Card Faction &amp; Esports Crests
                    </h3>
                    <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                      ({draft.wildCard.crests.length}/{LOGIN_SHOWCASE_LIMITS.maxCrests} total ·{' '}
                      {enabledCrestsCount} enabled)
                    </span>
                  </div>

                  <DeckButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={draft.wildCard.crests.length >= LOGIN_SHOWCASE_LIMITS.maxCrests}
                    onClick={addCrest}
                  >
                    <Plus className="size-3.5" />
                    <span>Add Crest</span>
                  </DeckButton>
                </div>

                {/* Wild Card Empty-State Fallback Artwork Selector */}
                <div className="border border-[var(--spa-border-dim)] bg-[#070c17]/90 p-3 flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
                  <div className="relative w-full sm:w-44 aspect-video shrink-0 overflow-hidden border border-[var(--spa-border-dim)] bg-[#050811]">
                    <img
                      src={draft.wildCard.fallbackImageUrl || LOGIN_FALLBACK_IMAGE_URL}
                      alt="Wild Card fallback artwork"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                        Empty-State Fallback Artwork
                      </span>
                      {draft.wildCard.fallbackAssetId ? (
                        <span className="font-mono text-[10px] text-[var(--spa-emerald)]">
                          Asset #{draft.wildCard.fallbackAssetId}
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                          Default Artwork (spa_login.webp)
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-[var(--spa-text-secondary)] leading-snug">
                      Displayed inside the bottom-right Wild Card whenever no faction or squad crests are enabled.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <DeckButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setPickerTarget({
                          kind: 'wildCardFallback',
                          currentPath: draft.wildCard.fallbackImageUrl,
                        })
                      }
                    >
                      <FolderOpen className="size-3.5" />
                      <span>
                        {draft.wildCard.fallbackAssetId ? 'Change Fallback' : 'Pick Fallback Image'}
                      </span>
                    </DeckButton>
                    {draft.wildCard.fallbackAssetId && (
                      <DeckIconButton
                        type="button"
                        aria-label="Clear Wild Card fallback image"
                        onClick={() => {
                          setNotice(null);
                          setDraft((prev) => ({
                            ...prev,
                            wildCard: {
                              ...prev.wildCard,
                              fallbackAssetId: '',
                              fallbackImageUrl: undefined,
                            },
                          }));
                        }}
                      >
                        <X className="size-3.5" />
                      </DeckIconButton>
                    )}
                  </div>
                </div>

                {draft.wildCard.crests.length === 0 ? (
                  <div className="py-8 text-center font-mono text-xs text-[var(--spa-text-muted)] border border-dashed border-[var(--spa-border-dim)]">
                    No faction or squad crests enabled — Login Screen will display the Empty-State Fallback Artwork above.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                    {draft.wildCard.crests.map((crest, idx) => {
                      const errPrefix = `crest.${idx}`;
                      const accent = crest.accentColor || '#38bdf8';
                      return (
                        <div
                          key={crest.id}
                          style={{ borderLeftColor: accent }}
                          className={cn(
                            'border-2 border-l-4 p-3.5 bg-[#070c17]/90 flex flex-col gap-3',
                            crest.enabled
                              ? 'border-[var(--spa-border-dim)]'
                              : 'border-[var(--spa-border-dim)]/50 opacity-70'
                          )}
                        >
                          {/* Crest Card Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)]/70 pb-2">
                            <div className="flex items-center gap-2">
                              <span
                                style={{ color: accent, borderColor: `${accent}88` }}
                                className="px-2 py-0.5 font-mono text-[10px] font-bold bg-[var(--spa-surface-well)] border"
                              >
                                {crest.code || `#${idx + 1}`}
                              </span>
                              {crest.assetId ? (
                                <span className="font-mono text-[10px] text-[var(--spa-emerald)]">
                                  Asset #{crest.assetId}
                                </span>
                              ) : (
                                <span className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                                  Code Badge Fallback
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <label className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] cursor-pointer mr-1">
                                <Switch
                                  checked={crest.enabled}
                                  onCheckedChange={(checked) =>
                                    updateCrest(idx, { enabled: Boolean(checked) })
                                  }
                                />
                                <span>{crest.enabled ? 'Enabled' : 'Hidden'}</span>
                              </label>

                              <DeckIconButton
                                type="button"
                                aria-label="Move crest up"
                                disabled={idx === 0}
                                onClick={() => moveCrest(idx, -1)}
                              >
                                <ArrowUp className="size-3.5" />
                              </DeckIconButton>
                              <DeckIconButton
                                type="button"
                                aria-label="Move crest down"
                                disabled={idx === draft.wildCard.crests.length - 1}
                                onClick={() => moveCrest(idx, 1)}
                              >
                                <ArrowDown className="size-3.5" />
                              </DeckIconButton>
                              <DeckIconButton
                                type="button"
                                variant="danger"
                                aria-label="Remove crest"
                                onClick={() => removeCrest(idx)}
                              >
                                <Trash2 className="size-3.5" />
                              </DeckIconButton>
                            </div>
                          </div>

                          {/* Crest Body */}
                          <div className="grid grid-cols-1 sm:grid-cols-[120px_minmax(0,1fr)] gap-3">
                            {/* Emblem Plate Preview & Picker */}
                            <div className="flex flex-col gap-2">
                              <div className="h-[104px] w-full flex items-center justify-center border border-[var(--spa-border-dim)] bg-[#050811] p-2">
                                {crest.imageUrl ? (
                                  <img
                                    src={crest.imageUrl}
                                    alt={crest.name || crest.code}
                                    className="max-h-20 max-w-full object-contain"
                                  />
                                ) : (
                                  <div
                                    style={{
                                      borderColor: `${accent}88`,
                                      backgroundColor: `${accent}16`,
                                      color: accent,
                                    }}
                                    className="size-14 spa-chamfer-sm border-2 flex items-center justify-center font-display font-black tracking-[0.14em] text-sm"
                                  >
                                    {crest.code || '—'}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                                <DeckButton
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  className="flex-1 px-2 text-[10px]"
                                  onClick={() =>
                                    setPickerTarget({
                                      kind: 'crest',
                                      index: idx,
                                      currentPath: crest.imageUrl,
                                    })
                                  }
                                >
                                  <FolderOpen className="size-3" />
                                  <span>{crest.assetId ? 'Swap' : 'Pick'}</span>
                                </DeckButton>
                                {crest.assetId && (
                                  <DeckIconButton
                                    type="button"
                                    aria-label="Clear crest asset"
                                    onClick={() =>
                                      updateCrest(idx, {
                                        assetId: '',
                                        imageUrl: undefined,
                                        thumbnailUrl: undefined,
                                      })
                                    }
                                  >
                                    <X className="size-3" />
                                  </DeckIconButton>
                                )}
                              </div>
                            </div>

                            {/* Crest Metadata Fields */}
                            <div className="flex flex-col gap-2">
                              <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2">
                                <div className="flex flex-col gap-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                                      Code *
                                    </Label>
                                    <FieldCounter
                                      value={crest.code}
                                      max={LOGIN_SHOWCASE_LIMITS.crestCode}
                                      error={validationErrors[`${errPrefix}.code`]}
                                    />
                                  </div>
                                  <Input
                                    value={crest.code}
                                    onChange={(e) =>
                                      updateCrest(idx, { code: e.target.value.toUpperCase() })
                                    }
                                    placeholder="IUN"
                                    className="spa-input-deck h-8 rounded-none font-mono text-xs uppercase"
                                  />
                                </div>

                                <div className="flex flex-col gap-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                                      Name *
                                    </Label>
                                    <FieldCounter
                                      value={crest.name}
                                      max={LOGIN_SHOWCASE_LIMITS.crestName}
                                      error={validationErrors[`${errPrefix}.name`]}
                                    />
                                  </div>
                                  <Input
                                    value={crest.name}
                                    onChange={(e) => updateCrest(idx, { name: e.target.value })}
                                    placeholder="Solaria-Prime"
                                    className="spa-input-deck h-8 rounded-none font-mono text-xs"
                                  />
                                </div>
                              </div>

                              <div className="flex flex-col gap-1">
                                <div className="flex items-center justify-between gap-2">
                                  <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                                    Intel Strip Caption
                                  </Label>
                                  <FieldCounter
                                    value={crest.caption}
                                    max={LOGIN_SHOWCASE_LIMITS.crestCaption}
                                    error={validationErrors[`${errPrefix}.caption`]}
                                  />
                                </div>
                                <Input
                                  value={crest.caption}
                                  onChange={(e) => updateCrest(idx, { caption: e.target.value })}
                                  placeholder="Project faction and esports team crests onto ship shields."
                                  className="spa-input-deck h-8 rounded-none font-mono text-xs"
                                />
                              </div>

                              {/* Accent Color Token Swatches + Hex Input */}
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center justify-between gap-2">
                                  <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                                    Accent Color
                                  </Label>
                                  {validationErrors[`${errPrefix}.accentColor`] && (
                                    <span className="font-mono text-[10px] font-bold text-[var(--spa-danger)]">
                                      {validationErrors[`${errPrefix}.accentColor`]}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {CREST_ACCENT_SWATCHES.map((sw) => {
                                    const selected =
                                      crest.accentColor.toLowerCase() === sw.hex.toLowerCase();
                                    return (
                                      <button
                                        key={sw.hex}
                                        type="button"
                                        title={`${sw.label} (${sw.hex})`}
                                        aria-label={`Select ${sw.label}`}
                                        onClick={() => updateCrest(idx, { accentColor: sw.hex })}
                                        style={{ backgroundColor: sw.hex }}
                                        className={cn(
                                          'size-5 border cursor-pointer spa-snap',
                                          selected
                                            ? 'border-white ring-1 ring-white scale-110'
                                            : 'border-black/60 opacity-80 hover:opacity-100'
                                        )}
                                      />
                                    );
                                  })}

                                  <input
                                    type="color"
                                    aria-label="Custom accent color picker"
                                    value={
                                      /^#[0-9a-fA-F]{6}$/.test(crest.accentColor)
                                        ? crest.accentColor
                                        : '#38bdf8'
                                    }
                                    onChange={(e) =>
                                      updateCrest(idx, { accentColor: e.target.value.toLowerCase() })
                                    }
                                    className="h-6 w-7 cursor-pointer bg-transparent border border-[var(--spa-border-dim)] p-0.5"
                                  />

                                  <Input
                                    value={crest.accentColor}
                                    onChange={(e) =>
                                      updateCrest(idx, { accentColor: e.target.value })
                                    }
                                    placeholder="#38bdf8"
                                    className="spa-input-deck h-7 w-24 rounded-none font-mono text-[11px] px-2"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </TacticalFrame>
            </>
          )}
        </div>
      </ScrollArea>

      {/* Shared Existing Narrative Media Library Picker Modal */}
      <MediaPickerModal
        open={Boolean(pickerTarget)}
        initialCategory={pickerTarget?.kind === 'crest' ? 'portrait' : 'backdrop'}
        title={
          pickerTarget?.kind === 'crest'
            ? 'Select Faction / Esports Crest Emblem'
            : pickerTarget?.kind === 'wildCardFallback'
            ? 'Select Wild Card Fallback Artwork'
            : 'Select Hero Spread Slide Artwork'
        }
        currentValue={pickerTarget?.currentPath}
        onSelect={handleAssetSelected}
        onClose={() => setPickerTarget(null)}
      />
    </div>
  );
};
