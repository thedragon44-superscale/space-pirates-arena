// src/components/admin/panels/loginSpread/LoginWildCardCrestsSection.tsx
import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  FolderOpen,
  Plus,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  CREST_ACCENT_SWATCHES,
  LOGIN_FALLBACK_IMAGE_URL,
  LOGIN_SHOWCASE_LIMITS,
  type LoginCrestItem,
  type LoginShowcaseConfig,
} from '@/services/loginShowcaseService';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { TacticalFrame } from '@/components/ui/tactical';
import { DeckButton, DeckIconButton } from '../../ui';
import { FieldCounter, type PickerTarget } from './loginSpreadUtils';

export interface LoginWildCardCrestsSectionProps {
  wildCard: LoginShowcaseConfig['wildCard'];
  enabledCrestsCount: number;
  validationErrors: Record<string, string>;
  onAddCrest: () => void;
  onUpdateCrest: (index: number, patch: Partial<LoginCrestItem>) => void;
  onMoveCrest: (index: number, delta: -1 | 1) => void;
  onRemoveCrest: (index: number) => void;
  onClearFallbackAsset: () => void;
  onOpenAssetPicker: (target: PickerTarget) => void;
}

export const LoginWildCardCrestsSection: React.FC<LoginWildCardCrestsSectionProps> = ({
  wildCard,
  enabledCrestsCount,
  validationErrors,
  onAddCrest,
  onUpdateCrest,
  onMoveCrest,
  onRemoveCrest,
  onClearFallbackAsset,
  onOpenAssetPicker,
}) => (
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
          ({wildCard.crests.length}/{LOGIN_SHOWCASE_LIMITS.maxCrests} total · {enabledCrestsCount}{' '}
          enabled)
        </span>
      </div>

      <DeckButton
        type="button"
        variant="secondary"
        size="sm"
        disabled={wildCard.crests.length >= LOGIN_SHOWCASE_LIMITS.maxCrests}
        onClick={onAddCrest}
      >
        <Plus className="size-3.5" />
        <span>Add Crest</span>
      </DeckButton>
    </div>

    <div className="border border-[var(--spa-border-dim)] bg-[#070c17]/90 p-3 flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
      <div className="relative w-full sm:w-44 aspect-video shrink-0 overflow-hidden border border-[var(--spa-border-dim)] bg-[#050811]">
        <img
          src={wildCard.fallbackImageUrl || LOGIN_FALLBACK_IMAGE_URL}
          alt="Wild Card fallback artwork"
          className="w-full h-full object-cover"
        />
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-display text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
            Empty-State Fallback Artwork
          </span>
          {wildCard.fallbackAssetId ? (
            <span className="font-mono text-[10px] text-[var(--spa-emerald)]">
              Asset #{wildCard.fallbackAssetId}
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
            onOpenAssetPicker({
              kind: 'wildCardFallback',
              currentPath: wildCard.fallbackImageUrl,
            })
          }
        >
          <FolderOpen className="size-3.5" />
          <span>{wildCard.fallbackAssetId ? 'Change Fallback' : 'Pick Fallback Image'}</span>
        </DeckButton>
        {wildCard.fallbackAssetId && (
          <DeckIconButton
            type="button"
            aria-label="Clear Wild Card fallback image"
            onClick={onClearFallbackAsset}
          >
            <X className="size-3.5" />
          </DeckIconButton>
        )}
      </div>
    </div>

    {wildCard.crests.length === 0 ? (
      <div className="py-8 text-center font-mono text-xs text-[var(--spa-text-muted)] border border-dashed border-[var(--spa-border-dim)]">
        No faction or squad crests enabled — Login Screen will display the Empty-State Fallback Artwork above.
      </div>
    ) : (
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {wildCard.crests.map((crest, idx) => {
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
                        onUpdateCrest(idx, { enabled: Boolean(checked) })
                      }
                    />
                    <span>{crest.enabled ? 'Enabled' : 'Hidden'}</span>
                  </label>

                  <DeckIconButton
                    type="button"
                    aria-label="Move crest up"
                    disabled={idx === 0}
                    onClick={() => onMoveCrest(idx, -1)}
                  >
                    <ArrowUp className="size-3.5" />
                  </DeckIconButton>
                  <DeckIconButton
                    type="button"
                    aria-label="Move crest down"
                    disabled={idx === wildCard.crests.length - 1}
                    onClick={() => onMoveCrest(idx, 1)}
                  >
                    <ArrowDown className="size-3.5" />
                  </DeckIconButton>
                  <DeckIconButton
                    type="button"
                    variant="danger"
                    aria-label="Remove crest"
                    onClick={() => onRemoveCrest(idx)}
                  >
                    <Trash2 className="size-3.5" />
                  </DeckIconButton>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[120px_minmax(0,1fr)] gap-3">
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
                        onOpenAssetPicker({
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
                          onUpdateCrest(idx, {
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
                          onUpdateCrest(idx, { code: e.target.value.toUpperCase() })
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
                        onChange={(e) => onUpdateCrest(idx, { name: e.target.value })}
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
                      onChange={(e) => onUpdateCrest(idx, { caption: e.target.value })}
                      placeholder="Project faction and esports team crests onto ship shields."
                      className="spa-input-deck h-8 rounded-none font-mono text-xs"
                    />
                  </div>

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
                            onClick={() => onUpdateCrest(idx, { accentColor: sw.hex })}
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
                          onUpdateCrest(idx, { accentColor: e.target.value.toLowerCase() })
                        }
                        className="h-6 w-7 cursor-pointer bg-transparent border border-[var(--spa-border-dim)] p-0.5"
                      />

                      <Input
                        value={crest.accentColor}
                        onChange={(e) => onUpdateCrest(idx, { accentColor: e.target.value })}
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
);
