// src/components/admin/panels/SPALoginSpreadPanel.tsx
// Admin Console "Login Spread" Manager for curating Hero Mechanics Slides
// and Faction & Esports Crests using the existing Narrative Media Library.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  LayoutTemplate,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react';
import { useWorkspaceDirty } from '../../../config/shellStore';
import type { NarrativeAsset } from '../../../services/campaignAdminService';
import {
  CREST_ACCENT_SWATCHES,
  DEFAULT_LOGIN_SHOWCASE_CONFIG,
  LOGIN_SHOWCASE_LIMITS,
  type LoginCrestItem,
  type LoginHeroSlide,
  type LoginShowcaseConfig,
  adminFetchLoginShowcase,
  adminResetLoginShowcase,
  adminSaveLoginShowcase,
  resolveShowcaseAssetUrl,
  validateLoginShowcaseConfig,
} from '../../../services/loginShowcaseService';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import { ConfigHelpTrigger } from '../../common/VariableInfoModal';
import { DeckButton } from '../ui';
import {
  FieldCounter,
  LoginHeroSlidesSection,
  LoginWildCardCrestsSection,
  type PickerTarget,
  makeUniqueId,
  serializeComparable,
} from './loginSpread';

export const SPALoginSpreadPanel: React.FC = () => {
  const [savedConfig, setSavedConfig] = useState<LoginShowcaseConfig | null>(null);
  const [draft, setDraft] = useState<LoginShowcaseConfig>(DEFAULT_LOGIN_SHOWCASE_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
  const openAssetPicker = (target: PickerTarget) => {
    const category = target.kind === 'crest' ? 'portrait' : 'backdrop';
    const title =
      target.kind === 'crest'
        ? 'Select Faction / Esports Crest Emblem'
        : target.kind === 'wildCardFallback'
        ? 'Select Wild Card Fallback Artwork'
        : 'Select Hero Spread Slide Artwork';

    useMediaLibraryStore.getState().open({
      category,
      lockCategory: false,
      mode: 'browse',
      title,
      currentValue: target.currentPath,
      autoSelectOnUpload: true,
      onSelect: (asset: NarrativeAsset) => {
        const resolvedImage = resolveShowcaseAssetUrl(asset.filePath);
        const resolvedThumb = resolveShowcaseAssetUrl(asset.thumbnailPath || asset.filePath);

        if (target.kind === 'slide') {
          updateSlide(target.index, {
            assetId: String(asset.id),
            imageUrl: resolvedImage,
            thumbnailUrl: resolvedThumb,
          });
        } else if (target.kind === 'wildCardFallback') {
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
          updateCrest(target.index, {
            assetId: String(asset.id),
            imageUrl: resolvedImage,
            thumbnailUrl: resolvedThumb,
          });
        }
      },
    });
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
                      <div className="inline-flex items-center gap-1">
                        <Label className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-secondary)]">
                          Issue Stamp
                        </Label>
                        <ConfigHelpTrigger fieldKey="login.spread.issueLabel" />
                      </div>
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
                      <div className="inline-flex items-center gap-1">
                        <Label className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-secondary)]">
                          Masthead Tag
                        </Label>
                        <ConfigHelpTrigger fieldKey="login.spread.mastheadTag" />
                      </div>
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
                      <div className="inline-flex items-center gap-1">
                        <Label className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-secondary)]">
                          Wild Card Title
                        </Label>
                        <ConfigHelpTrigger fieldKey="login.spread.wildCardTitle" />
                      </div>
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
              <LoginHeroSlidesSection
                slides={draft.heroSlides}
                enabledSlidesCount={enabledSlidesCount}
                validationErrors={validationErrors}
                onAddSlide={addSlide}
                onUpdateSlide={updateSlide}
                onMoveSlide={moveSlide}
                onRemoveSlide={removeSlide}
                onOpenAssetPicker={openAssetPicker}
              />

              {/* 3. Wild Card Crests Section */}
              <LoginWildCardCrestsSection
                wildCard={draft.wildCard}
                enabledCrestsCount={enabledCrestsCount}
                validationErrors={validationErrors}
                onAddCrest={addCrest}
                onUpdateCrest={updateCrest}
                onMoveCrest={moveCrest}
                onRemoveCrest={removeCrest}
                onClearFallbackAsset={() => {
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
                onOpenAssetPicker={openAssetPicker}
              />
            </>
          )}
        </div>
      </ScrollArea>
    </div>
  );
};
