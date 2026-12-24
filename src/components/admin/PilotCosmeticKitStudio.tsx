// src/components/admin/PilotCosmeticKitStudio.tsx
// Authoring studio inside Pilot Kit Creator for Pilot-Bound Signature Cosmetic Kits:
//   - Live Split Preview: embedded UnitWebGLInspect (Hull + Thruster + Shield Impact + Projectile Test)
//     paired side-by-side with live 4-layer PilotCollectorCard.
//   - Every color field wired to ColorSwatchPicker (z-[120] portal OKLCH PolarColorWheel + Harmony + WCAG).
//   - Direct save/create/update/unlink/delete via /api/admin/arena/sp/cosmetics/kits + hot cache invalidation.

import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Flame,
  Layers,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Trash2,
  Unlink,
  Zap,
} from 'lucide-react';
import type { PilotProfile, PilotRank } from '../../services/pilotAdminService';
import {
  type LoreNation,
  type SPACosmeticKit,
  createAdminSPACosmeticKit,
  deleteAdminSPACosmeticKit,
  updateAdminSPACosmeticKit,
} from '../../services/spaService';
import type {
  CardBgPreset,
  CardFramePreset,
  CardOverlayPreset,
  CosmeticKitRarity,
} from '../../renderer/webgl2/cosmeticKitLut';
import { invalidateSkinnedThumbnailCache } from '../../renderer/webgl2/shipThumbnailBaker';
import { UNIT_ASSET_FILENAMES } from '../../renderer/spriteRegistry';
import { formatUnitClassName } from '../../utils/unitFormatting';
import { ColorSwatchPicker } from '../common/color/ColorSwatchPicker';
import { UnitWebGLInspect } from '../UnitWebGLInspect';
import { PilotCollectorCard } from '../barracks/PilotCollectorCard';
import { DeckButton, DeckIconButton } from '@/components/admin/ui';

export function createDefaultCosmeticKitDraft(
  pilot: Partial<PilotProfile>
): SPACosmeticKit {
  const baseSlug = (pilot.slug || pilot.name || 'pilot')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return {
    id: 0,
    wireId: 0,
    slug: `${baseSlug || 'pilot'}_kit`,
    displayName: pilot.name ? `${pilot.name} Signature Kit` : 'Signature Cosmetic Kit',
    rarity: 'rare',
    primaryHex: '#22d3ee',
    secondaryHex: '#0f172a',
    emissiveHex: '#38bdf8',
    emissiveGain: 1.25,
    roughnessBias: 0.0,
    metallicBias: 0.0,
    finishMode: 0,
    patternType: 0,
    patternScale: 1.0,
    animSpeed: 0.0,
    wearAmount: 0.0,
    glbAssetUrl: '',
    shieldPattern: 0,
    shieldHexScale: 1.0,
    shieldPulseSpeed: 1.0,
    shieldFresnelPower: 2.4,
    shieldImpactHex: '#f8fafc',
    trailCoreHex: '#e0f2fe',
    trailOuterHex: '#22d3ee',
    trailWidthScale: 1.0,
    trailLengthScale: 1.0,
    trailStyle: 0,
    projCoreHex: '#ffffff',
    projGlowHex: '#38bdf8',
    tracerHex: '#38bdf8',
    muzzleHex: '#fbbf24',
    explosionHex: '#fb923c',
    cardBgPreset: 'nebula',
    cardBgHex1: '#0ea5e9',
    cardBgHex2: '#0f172a',
    cardOverlayPreset: 'holo_foil',
    cardFramePreset: 'rare_anodized',
    cardFoilIntensity: 0.35,
    isActive: true,
  };
}

const FINISH_MODES = [
  { value: 0, label: '0 · Satin' },
  { value: 1, label: '1 · Matte' },
  { value: 2, label: '2 · Anodized' },
  { value: 3, label: '3 · Chrome' },
  { value: 4, label: '4 · Iridescent' },
];

const PATTERN_TYPES = [
  { value: 0, label: '0 · Luma Split' },
  { value: 1, label: '1 · Racing Stripes' },
  { value: 2, label: '2 · Hazard Chevrons' },
  { value: 3, label: '3 · Splinter Camo' },
  { value: 4, label: '4 · Hex Armor' },
  { value: 5, label: '5 · Nose-to-Tail Fade' },
  { value: 6, label: '6 · Energy Veins (Anim)' },
  { value: 7, label: '7 · Holo Sheen (Anim)' },
];

const SHIELD_PATTERNS = [
  { value: 0, label: '0 · Hex Grid' },
  { value: 1, label: '1 · Smooth Bubble' },
  { value: 2, label: '2 · Voronoi Lattice' },
  { value: 3, label: '3 · Tech Rings' },
];

const TRAIL_STYLES = [
  { value: 0, label: '0 · Ion' },
  { value: 1, label: '1 · Plasma' },
  { value: 2, label: '2 · Solar Flare' },
  { value: 3, label: '3 · Void Smoke' },
];

const CARD_BG_PRESETS: Array<{ value: CardBgPreset; label: string }> = [
  { value: 'nebula', label: 'Nebula' },
  { value: 'starfield', label: 'Starfield' },
  { value: 'hex_grid', label: 'Hex Grid' },
  { value: 'sunburst', label: 'Sunburst' },
  { value: 'vortex', label: 'Vortex' },
  { value: 'alloy', label: 'Brushed Alloy' },
];

const CARD_OVERLAY_PRESETS: Array<{ value: CardOverlayPreset; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'holo_foil', label: 'Holo Foil' },
  { value: 'scanlines', label: 'Scanlines' },
  { value: 'embers', label: 'Embers' },
  { value: 'crackle', label: 'Energy Crackle' },
  { value: 'scratched_glass', label: 'Scratched Glass' },
];

const CARD_FRAME_PRESETS: Array<{ value: CardFramePreset; label: string }> = [
  { value: 'standard', label: 'Standard' },
  { value: 'rare_anodized', label: 'Rare Anodized' },
  { value: 'epic_gilded', label: 'Epic Gilded' },
  { value: 'legendary_animated', label: 'Legendary Animated' },
];

const RARITIES: CosmeticKitRarity[] = ['common', 'rare', 'epic', 'legendary'];

interface ColorFieldRowProps {
  label: string;
  value: string;
  fallback: string;
  onChange: (hex: string) => void;
}

const ColorFieldRow: React.FC<ColorFieldRowProps> = ({
  label,
  value,
  fallback,
  onChange,
}) => (
  <div className="flex items-center justify-between gap-2 py-1 border-b border-white/5 last:border-b-0">
    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-300 truncate">
      {label}
    </span>
    <div className="flex items-center gap-1 shrink-0">
      <ColorSwatchPicker
        value={value || fallback}
        onChange={onChange}
        title={label}
        showHexLabel
      />
      {value && (
        <DeckIconButton
          size="sm"
          variant="outline"
          title={`Clear ${label}`}
          onClick={() => onChange('')}
        >
          <RotateCcw className="size-3" />
        </DeckIconButton>
      )}
    </div>
  </div>
);

interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}

const SliderField: React.FC<SliderFieldProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}) => (
  <label className="flex flex-col gap-1">
    <div className="flex items-center justify-between font-mono text-[10px]">
      <span className="uppercase tracking-wider text-slate-300">{label}</span>
      <span className="text-cyan-300 tabular-nums">
        {value.toFixed(step < 0.1 ? 2 : 1)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full accent-cyan-400 cursor-pointer h-1.5"
    />
  </label>
);

export interface PilotCosmeticKitStudioProps {
  pilot: PilotProfile;
  rank?: PilotRank;
  faction?: LoreNation | null;
  allKits: readonly SPACosmeticKit[];
  draftKit: SPACosmeticKit | null;
  busy?: boolean;
  onChangeDraft: (next: SPACosmeticKit | null) => void;
  onBindExistingKit: (kit: SPACosmeticKit | null) => void;
  onCatalogUpdated: (kits: SPACosmeticKit[], boundKit: SPACosmeticKit | null) => void;
  onStatus?: (msg: { kind: 'ok' | 'err'; text: string }) => void;
}

export const PilotCosmeticKitStudio: React.FC<PilotCosmeticKitStudioProps> = ({
  pilot,
  rank,
  faction,
  allKits,
  draftKit,
  busy = false,
  onChangeDraft,
  onBindExistingKit,
  onCatalogUpdated,
  onStatus,
}) => {
  const [savingKit, setSavingKit] = useState(false);
  const [shieldImpactSeq, setShieldImpactSeq] = useState(0);
  const [previewUnit, setPreviewUnit] = useState<string>(
    () => pilot.preferredUnitClass || 'corsair_interceptor'
  );
  const [openSections, setOpenSections] = useState({
    hull: true,
    shield: true,
    trail: false,
    combat: false,
    card: true,
  });

  const previewUnitOptions = useMemo(
    () => Object.keys(UNIT_ASSET_FILENAMES).filter((u) => !u.startsWith('base')),
    []
  );

  const effectiveUnit =
    previewUnit && UNIT_ASSET_FILENAMES[previewUnit]
      ? previewUnit
      : pilot.preferredUnitClass && UNIT_ASSET_FILENAMES[pilot.preferredUnitClass]
      ? pilot.preferredUnitClass
      : 'corsair_interceptor';

  const updateField = <K extends keyof SPACosmeticKit>(key: K, val: SPACosmeticKit[K]) => {
    const base = draftKit ?? createDefaultCosmeticKitDraft(pilot);
    onChangeDraft({ ...base, [key]: val });
  };

  const toggleSec = (k: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [k]: !prev[k] }));

  const handleSaveKitDirect = async () => {
    if (!draftKit) return;
    setSavingKit(true);
    try {
      const res =
        draftKit.id > 0
          ? await updateAdminSPACosmeticKit(draftKit.id, draftKit)
          : await createAdminSPACosmeticKit(draftKit);
      invalidateSkinnedThumbnailCache();
      onCatalogUpdated(res.kits, res.kit);
      onStatus?.({
        kind: 'ok',
        text: `Saved signature kit "${res.kit.displayName}" (wire #${res.kit.wireId}) — click SAVE PILOT to bind if new.`,
      });
    } catch (err) {
      onStatus?.({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingKit(false);
    }
  };

  const handleDeactivateKit = async () => {
    if (!draftKit || draftKit.id <= 0) return;
    setSavingKit(true);
    try {
      const res = await deleteAdminSPACosmeticKit(draftKit.id, false);
      invalidateSkinnedThumbnailCache();
      onCatalogUpdated(res.kits, null);
      onStatus?.({
        kind: 'ok',
        text: `Deactivated signature kit #${draftKit.id}.`,
      });
    } catch (err) {
      onStatus?.({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingKit(false);
    }
  };

  const selectCls =
    'w-full h-7 px-2 rounded border border-slate-700 bg-slate-950 font-mono text-[11px] text-slate-100 focus:outline-none focus:border-cyan-400';
  const inputCls =
    'w-full h-7 px-2 rounded border border-slate-700 bg-slate-950 font-mono text-[11px] text-slate-100 focus:outline-none focus:border-cyan-400';

  return (
    <div className="flex flex-col gap-4">
      {/* Top Binding & Kit Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-cyan-500/30 bg-slate-950/75 p-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Palette className="size-4 text-cyan-400 shrink-0" />
          <span className="font-display text-xs font-bold uppercase tracking-wider text-cyan-200">
            Signature Cosmetics &amp; Card Studio
          </span>
          <select
            className="h-7 px-2 rounded border border-slate-700 bg-slate-900 font-mono text-[11px] text-slate-100 max-w-[240px]"
            value={draftKit?.id ?? 0}
            disabled={busy || savingKit}
            onChange={(e) => {
              const id = Number(e.target.value);
              if (id === 0) {
                onBindExistingKit(null);
              } else {
                const found = allKits.find((k) => k.id === id) ?? null;
                onBindExistingKit(found ? { ...found } : null);
              }
            }}
          >
            <option value={0}>— No Signature Kit Bound —</option>
            {allKits.map((k) => (
              <option key={k.id} value={k.id}>
                #{k.wireId} · {k.displayName} ({k.rarity})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <DeckButton
            size="sm"
            variant="cyan"
            disabled={busy || savingKit}
            onClick={() => onChangeDraft(createDefaultCosmeticKitDraft(pilot))}
          >
            <Plus className="size-3" />
            <span>New Draft Kit</span>
          </DeckButton>
          {draftKit && (
            <>
              <DeckButton
                size="sm"
                variant="emerald"
                disabled={busy || savingKit}
                onClick={() => void handleSaveKitDirect()}
              >
                <Save className="size-3" />
                <span>{draftKit.id > 0 ? 'Save Kit' : 'Create Kit'}</span>
              </DeckButton>
              <DeckButton
                size="sm"
                variant="outline"
                disabled={busy || savingKit}
                onClick={() => onBindExistingKit(null)}
              >
                <Unlink className="size-3" />
                <span>Unlink</span>
              </DeckButton>
              {draftKit.id > 0 && (
                <DeckButton
                  size="sm"
                  variant="danger"
                  disabled={busy || savingKit}
                  onClick={() => void handleDeactivateKit()}
                >
                  <Trash2 className="size-3" />
                  <span>Deactivate</span>
                </DeckButton>
              )}
            </>
          )}
        </div>
      </div>

      {/* Live Split Preview: WebGL2 Ship Hull/FX (Left) + 4-Layer Pilot Collector Card (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_230px] gap-3 items-stretch">
        <div className="flex flex-col gap-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Preview Hull
              </span>
              <select
                value={effectiveUnit}
                onChange={(e) => setPreviewUnit(e.target.value)}
                className="h-6 px-2 rounded border border-slate-700 bg-slate-950 font-mono text-[10px] text-slate-200"
              >
                {previewUnitOptions.map((u) => (
                  <option key={u} value={u}>
                    {formatUnitClassName(u)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShieldImpactSeq((n) => n + 1)}
                className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-950/50 px-2 py-0.5 font-mono text-[10px] text-sky-200 hover:border-sky-400 cursor-pointer"
              >
                <Zap className="size-3" />
                <span>Test Shield Ripple</span>
              </button>
            </div>
          </div>
          <UnitWebGLInspect
            unitType={effectiveUnit}
            unitDisplayName={`${formatUnitClassName(effectiveUnit)} · ${draftKit?.displayName || 'Default'}`}
            cosmeticKit={draftKit}
            factionHex={faction?.accentColor || '#22d3ee'}
            shieldImpactTrigger={shieldImpactSeq}
            defaultShowProjectileTest
            className="h-[310px]"
          />
        </div>

        <div className="flex flex-col items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="w-full max-w-[205px]">
            <PilotCollectorCard
              pilot={pilot}
              rank={rank}
              faction={faction}
              cosmeticKit={draftKit}
            />
          </div>
          <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
            Live 4-Layer Collector Card
          </span>
        </div>
      </div>

      {!draftKit ? (
        <div className="rounded border border-dashed border-slate-700 bg-slate-950/40 p-5 text-center font-mono text-xs text-slate-400">
          Select an existing signature kit above or click <strong className="text-cyan-300">New Draft Kit</strong> to author pilot-bound liveries, PBR finishes, shield ripples, thruster plumes, combat FX, and collector card styling.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Kit Identity Row */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 rounded border border-slate-800 bg-slate-950/60 p-3">
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] uppercase text-slate-400">Kit Name</span>
              <input
                className={inputCls}
                value={draftKit.displayName}
                onChange={(e) => updateField('displayName', e.target.value)}
                placeholder="Vance Crimson Ace"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] uppercase text-slate-400">Slug</span>
              <input
                className={inputCls}
                value={draftKit.slug}
                onChange={(e) => updateField('slug', e.target.value)}
                placeholder="vance_crimson_ace"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] uppercase text-slate-400">Rarity</span>
              <select
                className={selectCls}
                value={draftKit.rarity}
                onChange={(e) => updateField('rarity', e.target.value as CosmeticKitRarity)}
              >
                {RARITIES.map((r) => (
                  <option key={r} value={r}>
                    {r.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] uppercase text-slate-400">
                Optional .GLB URL
              </span>
              <input
                className={inputCls}
                value={draftKit.glbAssetUrl}
                onChange={(e) => updateField('glbAssetUrl', e.target.value)}
                placeholder="https://.../hull.glb"
              />
            </label>
          </div>

          {/* 1. Hull & PBR Material Overrides */}
          <div className="rounded border border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => toggleSec('hull')}
              className="w-full flex items-center justify-between px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-amber-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="size-3.5" />
                Hull Livery, Patterns &amp; PBR Finishes
              </span>
              {openSections.hull ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            {openSections.hull && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 px-3 pb-3 pt-1 border-t border-slate-800/80">
                <div className="flex flex-col gap-1">
                  <ColorFieldRow
                    label="Primary Hull"
                    value={draftKit.primaryHex}
                    fallback="#22d3ee"
                    onChange={(hex) => updateField('primaryHex', hex)}
                  />
                  <ColorFieldRow
                    label="Secondary Trim / Pattern"
                    value={draftKit.secondaryHex}
                    fallback="#0f172a"
                    onChange={(hex) => updateField('secondaryHex', hex)}
                  />
                  <ColorFieldRow
                    label="HDR Emissive Conduits"
                    value={draftKit.emissiveHex}
                    fallback="#38bdf8"
                    onChange={(hex) => updateField('emissiveHex', hex)}
                  />
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] uppercase text-slate-400">Finish Mode</span>
                      <select
                        className={selectCls}
                        value={draftKit.finishMode}
                        onChange={(e) => updateField('finishMode', Number(e.target.value))}
                      >
                        {FINISH_MODES.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] uppercase text-slate-400">Pattern</span>
                      <select
                        className={selectCls}
                        value={draftKit.patternType}
                        onChange={(e) => updateField('patternType', Number(e.target.value))}
                      >
                        {PATTERN_TYPES.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5">
                  <SliderField
                    label="Emissive Gain"
                    value={draftKit.emissiveGain}
                    min={0}
                    max={5}
                    step={0.05}
                    unit="x"
                    onChange={(v) => updateField('emissiveGain', v)}
                  />
                  <SliderField
                    label="Roughness Bias"
                    value={draftKit.roughnessBias}
                    min={-0.5}
                    max={0.5}
                    step={0.02}
                    onChange={(v) => updateField('roughnessBias', v)}
                  />
                  <SliderField
                    label="Metallic Bias"
                    value={draftKit.metallicBias}
                    min={-0.5}
                    max={0.5}
                    step={0.02}
                    onChange={(v) => updateField('metallicBias', v)}
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <SliderField
                      label="Pat Scale"
                      value={draftKit.patternScale}
                      min={0.25}
                      max={4.0}
                      step={0.05}
                      onChange={(v) => updateField('patternScale', v)}
                    />
                    <SliderField
                      label="Anim Spd"
                      value={draftKit.animSpeed}
                      min={0}
                      max={5}
                      step={0.1}
                      onChange={(v) => updateField('animSpeed', v)}
                    />
                    <SliderField
                      label="Edge Wear"
                      value={draftKit.wearAmount}
                      min={0}
                      max={1}
                      step={0.02}
                      onChange={(v) => updateField('wearAmount', v)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 2. Shield FX (Primary RGB Locked to Faction IFF) */}
          <div className="rounded border border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => toggleSec('shield')}
              className="w-full flex items-center justify-between px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-sky-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Shield className="size-3.5" />
                Shield FX (Resting Color Locked to Faction IFF)
              </span>
              {openSections.shield ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            {openSections.shield && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 px-3 pb-3 pt-1 border-t border-slate-800/80">
                <div className="flex flex-col gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      Shield Pattern
                    </span>
                    <select
                      className={selectCls}
                      value={draftKit.shieldPattern}
                      onChange={(e) => updateField('shieldPattern', Number(e.target.value))}
                    >
                      {SHIELD_PATTERNS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <ColorFieldRow
                    label="Impact Ripple Flash Tint"
                    value={draftKit.shieldImpactHex}
                    fallback="#f8fafc"
                    onChange={(hex) => updateField('shieldImpactHex', hex)}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <SliderField
                    label="Pattern Scale"
                    value={draftKit.shieldHexScale}
                    min={0.3}
                    max={4.0}
                    step={0.05}
                    onChange={(v) => updateField('shieldHexScale', v)}
                  />
                  <SliderField
                    label="Pulse Speed"
                    value={draftKit.shieldPulseSpeed}
                    min={0}
                    max={4.0}
                    step={0.05}
                    onChange={(v) => updateField('shieldPulseSpeed', v)}
                  />
                  <SliderField
                    label="Fresnel Power"
                    value={draftKit.shieldFresnelPower}
                    min={0.5}
                    max={6.0}
                    step={0.1}
                    onChange={(v) => updateField('shieldFresnelPower', v)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* 3. Thruster Plume FX */}
          <div className="rounded border border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => toggleSec('trail')}
              className="w-full flex items-center justify-between px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-orange-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Flame className="size-3.5" />
                Thruster Plume &amp; Ribbon Trails
              </span>
              {openSections.trail ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            {openSections.trail && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 px-3 pb-3 pt-1 border-t border-slate-800/80">
                <div className="flex flex-col gap-1">
                  <ColorFieldRow
                    label="Plume Core"
                    value={draftKit.trailCoreHex}
                    fallback="#e0f2fe"
                    onChange={(hex) => updateField('trailCoreHex', hex)}
                  />
                  <ColorFieldRow
                    label="Plume Outer Halo"
                    value={draftKit.trailOuterHex}
                    fallback="#22d3ee"
                    onChange={(hex) => updateField('trailOuterHex', hex)}
                  />
                  <label className="flex flex-col gap-1 pt-1">
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      Trail Style
                    </span>
                    <select
                      className={selectCls}
                      value={draftKit.trailStyle}
                      onChange={(e) => updateField('trailStyle', Number(e.target.value))}
                    >
                      {TRAIL_STYLES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="flex flex-col gap-2.5">
                  <SliderField
                    label="Width Scale"
                    value={draftKit.trailWidthScale}
                    min={0.3}
                    max={2.5}
                    step={0.05}
                    unit="x"
                    onChange={(v) => updateField('trailWidthScale', v)}
                  />
                  <SliderField
                    label="Length Scale"
                    value={draftKit.trailLengthScale}
                    min={0.3}
                    max={2.5}
                    step={0.05}
                    unit="x"
                    onChange={(v) => updateField('trailLengthScale', v)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* 4. Projectiles, Tracers & Combat FX */}
          <div className="rounded border border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => toggleSec('combat')}
              className="w-full flex items-center justify-between px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-rose-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Zap className="size-3.5" />
                Projectiles, Tracers, Muzzle &amp; Death FX
              </span>
              {openSections.combat ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            {openSections.combat && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 px-3 pb-3 pt-1 border-t border-slate-800/80">
                <ColorFieldRow
                  label="Projectile Core"
                  value={draftKit.projCoreHex}
                  fallback="#ffffff"
                  onChange={(hex) => updateField('projCoreHex', hex)}
                />
                <ColorFieldRow
                  label="Projectile Glow"
                  value={draftKit.projGlowHex}
                  fallback="#38bdf8"
                  onChange={(hex) => updateField('projGlowHex', hex)}
                />
                <ColorFieldRow
                  label="Tracer Ribbon"
                  value={draftKit.tracerHex}
                  fallback="#38bdf8"
                  onChange={(hex) => updateField('tracerHex', hex)}
                />
                <ColorFieldRow
                  label="Muzzle Flash"
                  value={draftKit.muzzleHex}
                  fallback="#fbbf24"
                  onChange={(hex) => updateField('muzzleHex', hex)}
                />
                <ColorFieldRow
                  label="Explosion / Warp Burst"
                  value={draftKit.explosionHex}
                  fallback="#fb923c"
                  onChange={(hex) => updateField('explosionHex', hex)}
                />
              </div>
            )}
          </div>

          {/* 5. 4-Layer Collector Card Styling */}
          <div className="rounded border border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => toggleSec('card')}
              className="w-full flex items-center justify-between px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-fuchsia-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Layers className="size-3.5" />
                4-Layer Pilot Collector Card Styling
              </span>
              {openSections.card ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            {openSections.card && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 px-3 pb-3 pt-1 border-t border-slate-800/80">
                <div className="flex flex-col gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      Layer 1 · Backdrop Preset
                    </span>
                    <select
                      className={selectCls}
                      value={draftKit.cardBgPreset}
                      onChange={(e) => updateField('cardBgPreset', e.target.value as CardBgPreset)}
                    >
                      {CARD_BG_PRESETS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <ColorFieldRow
                    label="Backdrop Primary"
                    value={draftKit.cardBgHex1}
                    fallback={draftKit.primaryHex || '#0ea5e9'}
                    onChange={(hex) => updateField('cardBgHex1', hex)}
                  />
                  <ColorFieldRow
                    label="Backdrop Secondary"
                    value={draftKit.cardBgHex2}
                    fallback={draftKit.secondaryHex || '#0f172a'}
                    onChange={(hex) => updateField('cardBgHex2', hex)}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      Layer 3 · Foreground FX Overlay
                    </span>
                    <select
                      className={selectCls}
                      value={draftKit.cardOverlayPreset}
                      onChange={(e) =>
                        updateField('cardOverlayPreset', e.target.value as CardOverlayPreset)
                      }
                    >
                      {CARD_OVERLAY_PRESETS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      Layer 4 · Rarity Frame
                    </span>
                    <select
                      className={selectCls}
                      value={draftKit.cardFramePreset}
                      onChange={(e) =>
                        updateField('cardFramePreset', e.target.value as CardFramePreset)
                      }
                    >
                      {CARD_FRAME_PRESETS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <SliderField
                    label="Overlay / Foil Intensity"
                    value={draftKit.cardFoilIntensity}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => updateField('cardFoilIntensity', v)}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
