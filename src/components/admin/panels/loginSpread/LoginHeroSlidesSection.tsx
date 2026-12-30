// src/components/admin/panels/loginSpread/LoginHeroSlidesSection.tsx
import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  FolderOpen,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  LOGIN_FALLBACK_IMAGE_URL,
  LOGIN_SHOWCASE_LIMITS,
  type LoginHeroSlide,
} from '@/services/loginShowcaseService';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { TacticalFrame } from '@/components/ui/tactical';
import { DeckButton, DeckIconButton } from '../../ui';
import { FieldCounter, type PickerTarget } from './loginSpreadUtils';

export interface LoginHeroSlidesSectionProps {
  slides: LoginHeroSlide[];
  enabledSlidesCount: number;
  validationErrors: Record<string, string>;
  onAddSlide: () => void;
  onUpdateSlide: (index: number, patch: Partial<LoginHeroSlide>) => void;
  onMoveSlide: (index: number, delta: -1 | 1) => void;
  onRemoveSlide: (index: number) => void;
  onOpenAssetPicker: (target: PickerTarget) => void;
}

export const LoginHeroSlidesSection: React.FC<LoginHeroSlidesSectionProps> = ({
  slides,
  enabledSlidesCount,
  validationErrors,
  onAddSlide,
  onUpdateSlide,
  onMoveSlide,
  onRemoveSlide,
  onOpenAssetPicker,
}) => (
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
          ({slides.length}/{LOGIN_SHOWCASE_LIMITS.maxHeroSlides} total · {enabledSlidesCount}{' '}
          enabled)
        </span>
      </div>

      <DeckButton
        type="button"
        variant="secondary"
        size="sm"
        disabled={slides.length >= LOGIN_SHOWCASE_LIMITS.maxHeroSlides}
        onClick={onAddSlide}
      >
        <Plus className="size-3.5" />
        <span>Add Slide</span>
      </DeckButton>
    </div>

    {slides.length === 0 ? (
      <div className="py-8 text-center font-mono text-xs text-[var(--spa-text-muted)] border border-dashed border-[var(--spa-border-dim)]">
        No hero slides configured. Add a slide or Reset to Defaults.
      </div>
    ) : (
      <div className="flex flex-col gap-3">
        {slides.map((slide, idx) => {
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
                        onUpdateSlide(idx, { enabled: Boolean(checked) })
                      }
                    />
                    <span>{slide.enabled ? 'Enabled' : 'Hidden'}</span>
                  </label>

                  <DeckIconButton
                    type="button"
                    aria-label="Move slide up"
                    disabled={idx === 0}
                    onClick={() => onMoveSlide(idx, -1)}
                  >
                    <ArrowUp className="size-3.5" />
                  </DeckIconButton>
                  <DeckIconButton
                    type="button"
                    aria-label="Move slide down"
                    disabled={idx === slides.length - 1}
                    onClick={() => onMoveSlide(idx, 1)}
                  >
                    <ArrowDown className="size-3.5" />
                  </DeckIconButton>
                  <DeckIconButton
                    type="button"
                    variant="danger"
                    aria-label="Remove slide"
                    onClick={() => onRemoveSlide(idx)}
                  >
                    <Trash2 className="size-3.5" />
                  </DeckIconButton>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-3.5">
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
                        onOpenAssetPicker({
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
                          onUpdateSlide(idx, {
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
                      onChange={(e) => onUpdateSlide(idx, { tabLabel: e.target.value })}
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
                      onChange={(e) => onUpdateSlide(idx, { subTag: e.target.value })}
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
                      onChange={(e) => onUpdateSlide(idx, { kicker: e.target.value })}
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
                      onChange={(e) => onUpdateSlide(idx, { headline: e.target.value })}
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
                      onChange={(e) => onUpdateSlide(idx, { caption: e.target.value })}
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
);
