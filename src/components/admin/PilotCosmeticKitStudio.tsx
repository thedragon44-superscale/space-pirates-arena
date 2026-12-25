// src/components/admin/PilotCosmeticKitStudio.tsx
// Authoring studio inside Pilot Kit Creator for Pilot-Bound Signature Cosmetic Kits:
//   - Live Split Preview: embedded UnitWebGLInspect (Hull + Thruster + Shield Impact + Projectile Test)
//     paired side-by-side with live 4-layer PilotCollectorCard.
//   - Every color field wired to ColorSwatchPicker (z-[120] portal OKLCH PolarColorWheel + Harmony + WCAG).
//   - Direct save/create/update/unlink/delete via /api/admin/arena/sp/cosmetics/kits + hot cache invalidation.

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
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
  Upload,
  Wand2,
  Zap,
} from 'lucide-react';
import type { PilotProfile, PilotRank } from '../../services/pilotAdminService';
import {
  type LoreNation,
  type SPACosmeticKit,
  createAdminSPACosmeticKit,
  deleteAdminSPACosmeticKit,
  fetchSPALoreAI,
  updateAdminSPACosmeticKit,
} from '../../services/spaService';
import {
  type CardBgPreset,
  type CardFramePreset,
  type CardOverlayPreset,
  type CosmeticKitRarity,
  type SPACosmeticKitExtendedFX,
  type ShieldCrestSource,
  defaultSPACosmeticKitExtendedFX,
  normalizeSPACosmeticKitExtendedFX,
} from '../../renderer/webgl2/cosmeticKitLut';
import { invalidateSkinnedThumbnailCache } from '../../renderer/webgl2/shipThumbnailBaker';
import { UNIT_ASSET_FILENAMES } from '../../renderer/spriteRegistry';
import { formatUnitClassName } from '../../utils/unitFormatting';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { ColorSwatchPicker } from '../common/color/ColorSwatchPicker';
import { UnitWebGLInspect } from '../UnitWebGLInspect';
import { PilotCollectorCard } from '../barracks/PilotCollectorCard';
import { DeckButton, DeckIconButton } from '@/components/admin/ui';
import {
  CARD_BG_PRESETS,
  CARD_FRAME_PRESETS,
  CARD_OVERLAY_PRESETS,
  type ColorHarmonyMode,
  DEATH_FX_STYLES,
  DECAL_TYPES,
  FINISH_MODES,
  MUZZLE_STYLES,
  PATTERN_TYPES,
  PROJ_STYLES,
  RARITIES,
  SHIELD_CREST_COLOR_MODES,
  SHIELD_CREST_MODES,
  SHIELD_CREST_SOURCES,
  SHIELD_IMPACT_STYLES,
  SHIELD_PATTERNS,
  STARTER_KIT_ARCHETYPES,
  TRAIL_STYLES,
  WEAR_TINT_MODES,
  buildHarmonyPatch,
  parseCosmeticKitJson,
  serializeCosmeticKitJson,
} from './pilotCosmeticKitStudioPresets';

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
    teamFactionKey: '',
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
    extendedFx: defaultSPACosmeticKitExtendedFX(),
    isActive: true,
  };
}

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
        {value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}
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
  const [explosionSeq, setExplosionSeq] = useState(0);
  const [nations, setNations] = useState<LoreNation[]>([]);
  const [showJsonImport, setShowJsonImport] = useState(false);
  const [jsonImportText, setJsonImportText] = useState('');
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

  // Load LoreNation catalog (including custom esports teams) for teamFactionKey binding
  useEffect(() => {
    let active = true;
    void fetchSPALoreAI()
      .then((lore) => {
        if (active && Array.isArray(lore?.nations)) {
          setNations(lore.nations);
        }
      })
      .catch(() => {
        // Non-fatal: selector falls back gracefully
      });
    return () => {
      active = false;
    };
  }, []);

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

  const fx = useMemo(
    () => normalizeSPACosmeticKitExtendedFX(draftKit?.extendedFx),
    [draftKit?.extendedFx]
  );

  const selectedTeamNation = useMemo(() => {
    const key = (draftKit?.teamFactionKey || '').trim().toLowerCase();
    if (!key) return null;
    return nations.find((n) => n.nationKey.toLowerCase() === key) ?? null;
  }, [nations, draftKit?.teamFactionKey]);

  const teamCrestUrl = resolveNarrativeMediaUrl(selectedTeamNation?.symbolAssetKey);

  const updateField = <K extends keyof SPACosmeticKit>(key: K, val: SPACosmeticKit[K]) => {
    const base = draftKit ?? createDefaultCosmeticKitDraft(pilot);
    onChangeDraft({ ...base, [key]: val });
  };

  const updateFx = <K extends keyof SPACosmeticKitExtendedFX>(
    key: K,
    val: SPACosmeticKitExtendedFX[K]
  ) => {
    const base = draftKit ?? createDefaultCosmeticKitDraft(pilot);
    const curFx = normalizeSPACosmeticKitExtendedFX(base.extendedFx);
    onChangeDraft({
      ...base,
      extendedFx: { ...curFx, [key]: val },
    });
  };

  const toggleSec = (k: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [k]: !prev[k] }));

  const handleApplyArchetype = (archetypeId: string) => {
    const arch = STARTER_KIT_ARCHETYPES.find((a) => a.id === archetypeId);
    if (!arch) return;
    const base = draftKit ?? createDefaultCosmeticKitDraft(pilot);
    onChangeDraft({
      ...base,
      ...arch.patch,
      extendedFx: {
        ...normalizeSPACosmeticKitExtendedFX(base.extendedFx),
        ...arch.patch.extendedFx,
      },
    });
    onStatus?.({ kind: 'ok', text: `Applied starter archetype "${arch.label}" to draft.` });
  };

  const handleApplyHarmony = (mode: ColorHarmonyMode) => {
    if (!draftKit) return;
    const patch = buildHarmonyPatch(draftKit.primaryHex || '#22d3ee', mode, draftKit.extendedFx);
    onChangeDraft({ ...draftKit, ...patch });
    onStatus?.({
      kind: 'ok',
      text: `Auto-filled ${mode} color harmony from ${draftKit.primaryHex || '#22d3ee'}.`,
    });
  };

  const handleDuplicateKit = () => {
    if (!draftKit) return;
    const baseSlug = (draftKit.slug || 'kit').replace(/_copy(_\d+)?$/, '');
    const copy: SPACosmeticKit = {
      ...draftKit,
      id: 0,
      wireId: 0,
      slug: `${baseSlug}_copy`,
      displayName: `${draftKit.displayName} (Copy)`,
      extendedFx: normalizeSPACosmeticKitExtendedFX(draftKit.extendedFx),
    };
    onChangeDraft(copy);
    onStatus?.({
      kind: 'ok',
      text: `Duplicated kit into new unsaved draft "${copy.displayName}". Click Create Kit to save.`,
    });
  };

  const handleExportJson = () => {
    if (!draftKit) return;
    const json = serializeCosmeticKitJson(draftKit);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(json).catch(() => {});
    }
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${draftKit.slug || 'cosmetic_kit'}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Clipboard copy already attempted
    }
    onStatus?.({ kind: 'ok', text: `Exported "${draftKit.displayName}" JSON (downloaded & copied).` });
  };

  const handleImportJsonApply = () => {
    const base = draftKit ?? createDefaultCosmeticKitDraft(pilot);
    const parsed = parseCosmeticKitJson(jsonImportText, base);
    if (!parsed.ok) {
      onStatus?.({ kind: 'err', text: parsed.error });
      return;
    }
    onChangeDraft(parsed.kit);
    setShowJsonImport(false);
    setJsonImportText('');
    onStatus?.({ kind: 'ok', text: `Imported JSON into draft "${parsed.kit.displayName}".` });
  };

  const handleSaveKitDirect = async () => {
    if (!draftKit) return;
    setSavingKit(true);
    try {
      const payload: SPACosmeticKit = {
        ...draftKit,
        extendedFx: normalizeSPACosmeticKitExtendedFX(draftKit.extendedFx),
      };
      const res =
        payload.id > 0
          ? await updateAdminSPACosmeticKit(payload.id, payload)
          : await createAdminSPACosmeticKit(payload);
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
            Signature Cosmetics &amp; Card Studio v2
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
                {k.teamFactionKey ? ` [${k.teamFactionKey}]` : ''}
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
            <span>New Draft</span>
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
                onClick={handleDuplicateKit}
              >
                <Copy className="size-3" />
                <span>Duplicate</span>
              </DeckButton>
              <DeckButton
                size="sm"
                variant="outline"
                disabled={busy || savingKit}
                onClick={handleExportJson}
              >
                <Download className="size-3" />
                <span>Export</span>
              </DeckButton>
              <DeckButton
                size="sm"
                variant="outline"
                disabled={busy || savingKit}
                onClick={() => setShowJsonImport((v) => !v)}
              >
                <Upload className="size-3" />
                <span>Import</span>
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

      {/* Inline JSON Import Drawer */}
      {showJsonImport && (
        <div className="flex flex-col gap-2 rounded border border-cyan-500/40 bg-slate-950/90 p-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
              Import Cosmetic Kit v2 JSON
            </span>
            <button
              type="button"
              onClick={() => setShowJsonImport(false)}
              className="font-mono text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Close
            </button>
          </div>
          <textarea
            value={jsonImportText}
            onChange={(e) => setJsonImportText(e.target.value)}
            rows={5}
            placeholder='Paste exported Cosmetic Kit JSON here...'
            className="w-full rounded border border-slate-700 bg-slate-900 p-2 font-mono text-[11px] text-slate-100 focus:outline-none focus:border-cyan-400"
          />
          <div className="flex justify-end gap-2">
            <DeckButton size="sm" variant="cyan" onClick={handleImportJsonApply}>
              <Upload className="size-3" />
              <span>Apply JSON to Draft</span>
            </DeckButton>
          </div>
        </div>
      )}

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
              <button
                type="button"
                onClick={() => setExplosionSeq((n) => n + 1)}
                className="inline-flex items-center gap-1 rounded border border-orange-500/40 bg-orange-950/50 px-2 py-0.5 font-mono text-[10px] text-orange-200 hover:border-orange-400 cursor-pointer"
              >
                <Flame className="size-3" />
                <span>Test Explosion</span>
              </button>
            </div>
          </div>
          <UnitWebGLInspect
            unitType={effectiveUnit}
            unitDisplayName={`${formatUnitClassName(effectiveUnit)} · ${draftKit?.displayName || 'Default'}`}
            cosmeticKit={draftKit}
            factionHex={selectedTeamNation?.accentColor || faction?.accentColor || '#22d3ee'}
            factionSymbolKey={selectedTeamNation?.symbolAssetKey || faction?.symbolAssetKey || ''}
            shieldImpactTrigger={shieldImpactSeq}
            explosionTrigger={explosionSeq}
            defaultShowProjectileTest
            className="h-[310px]"
          />
        </div>

        <div className="flex flex-col items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="w-full max-w-[205px]">
            <PilotCollectorCard
              pilot={pilot}
              rank={rank}
              faction={selectedTeamNation || faction}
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
          Select an existing signature kit above or click <strong className="text-cyan-300">New Draft</strong> to author pilot-bound liveries, PBR finishes, holographic shield crests, thruster plumes, combat FX, and collector card styling.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Authoring Accelerators Strip: Starter Archetypes + Color Harmony Auto-Fill */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/70 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300 flex items-center gap-1">
                <Wand2 className="size-3" />
                Starter Archetypes:
              </span>
              {STARTER_KIT_ARCHETYPES.map((arch) => (
                <button
                  key={arch.id}
                  type="button"
                  onClick={() => handleApplyArchetype(arch.id)}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-200 hover:border-amber-400/70 hover:text-amber-200 cursor-pointer"
                >
                  {arch.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                Harmony Auto-Fill:
              </span>
              {(['complementary', 'analogous', 'triadic'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleApplyHarmony(mode)}
                  className="rounded border border-cyan-500/35 bg-cyan-950/40 px-2 py-0.5 font-mono text-[10px] capitalize text-cyan-200 hover:border-cyan-400 cursor-pointer"
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {/* Kit Identity & Esports Team Faction Binding Row */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 rounded border border-slate-800 bg-slate-950/60 p-3">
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
              <span className="font-mono text-[10px] uppercase text-slate-400 flex items-center gap-1">
                <Award className="size-3 text-violet-300" />
                Team / Lore Faction
              </span>
              <div className="flex items-center gap-1.5">
                {teamCrestUrl && (
                  <img
                    src={teamCrestUrl}
                    alt={selectedTeamNation?.name || 'Team crest'}
                    className="size-7 rounded border border-slate-700 bg-slate-900 object-contain p-0.5 shrink-0"
                  />
                )}
                <select
                  className={selectCls}
                  value={draftKit.teamFactionKey || ''}
                  onChange={(e) => updateField('teamFactionKey', e.target.value)}
                >
                  <option value="">None (Unbound)</option>
                  {nations.map((n) => (
                    <option key={n.nationKey} value={n.nationKey}>
                      {n.name} ({n.nationKey})
                    </option>
                  ))}
                </select>
              </div>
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

          {/* 1. Hull Multi-Zone, Pattern Transform, Decals, PBR & 3-Channel Wear */}
          <div className="rounded border border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => toggleSec('hull')}
              className="w-full flex items-center justify-between px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-amber-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="size-3.5" />
                Hull Livery, Multi-Zone, Transform, Decals &amp; 3-Channel Wear
              </span>
              {openSections.hull ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            {openSections.hull && (
              <div className="flex flex-col gap-4 px-3 pb-3 pt-1 border-t border-slate-800/80">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1">
                    <ColorFieldRow
                      label="Primary Hull (Zone 1)"
                      value={draftKit.primaryHex}
                      fallback="#22d3ee"
                      onChange={(hex) => updateField('primaryHex', hex)}
                    />
                    <ColorFieldRow
                      label="Secondary Pattern (Zone 2)"
                      value={draftKit.secondaryHex}
                      fallback="#0f172a"
                      onChange={(hex) => updateField('secondaryHex', hex)}
                    />
                    <ColorFieldRow
                      label="Tertiary Accent / Trim (Zone 3)"
                      value={fx.tertiaryHex}
                      fallback="#fbbf24"
                      onChange={(hex) => updateFx('tertiaryHex', hex)}
                    />
                    <ColorFieldRow
                      label="HDR Emissive Conduits"
                      value={draftKit.emissiveHex}
                      fallback="#38bdf8"
                      onChange={(hex) => updateField('emissiveHex', hex)}
                    />
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      <label className="flex flex-col gap-1">
                        <span className="font-mono text-[10px] uppercase text-slate-400">Finish Mode (0..10)</span>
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
                        <span className="font-mono text-[10px] uppercase text-slate-400">Pattern (0..15)</span>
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

                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <SliderField
                        label="Paint Opacity"
                        value={fx.paintOpacity}
                        min={0.1}
                        max={1}
                        step={0.02}
                        onChange={(v) => updateFx('paintOpacity', v)}
                      />
                      <SliderField
                        label="Clearcoat"
                        value={fx.clearcoatStrength}
                        min={0}
                        max={1}
                        step={0.02}
                        onChange={(v) => updateFx('clearcoatStrength', v)}
                      />
                    </div>
                    <SliderField
                      label="Emissive Gain"
                      value={draftKit.emissiveGain}
                      min={0}
                      max={5}
                      step={0.05}
                      unit="x"
                      onChange={(v) => updateField('emissiveGain', v)}
                    />
                    <div className="grid grid-cols-2 gap-2">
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
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <SliderField
                        label="Pattern Scale"
                        value={draftKit.patternScale}
                        min={0.25}
                        max={4.0}
                        step={0.05}
                        onChange={(v) => updateField('patternScale', v)}
                      />
                      <SliderField
                        label="Anim Speed"
                        value={draftKit.animSpeed}
                        min={0}
                        max={5}
                        step={0.1}
                        onChange={(v) => updateField('animSpeed', v)}
                      />
                    </div>
                  </div>
                </div>

                {/* Pattern Transform + Procedural Decal + 3-Channel Weathering */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800/70">
                  <div className="flex flex-col gap-2 rounded border border-slate-800/80 bg-slate-900/40 p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold uppercase text-amber-200/90">
                        Pattern Transform
                      </span>
                      <label className="inline-flex items-center gap-1.5 font-mono text-[10px] text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={fx.patternInvert}
                          onChange={(e) => updateFx('patternInvert', e.target.checked)}
                          className="accent-cyan-400"
                        />
                        Invert
                      </label>
                    </div>
                    <SliderField
                      label="Angle"
                      value={fx.patternAngleDeg}
                      min={-180}
                      max={180}
                      step={1}
                      unit="°"
                      onChange={(v) => updateFx('patternAngleDeg', v)}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <SliderField
                        label="Offset X"
                        value={fx.patternOffsetX}
                        min={-1}
                        max={1}
                        step={0.02}
                        onChange={(v) => updateFx('patternOffsetX', v)}
                      />
                      <SliderField
                        label="Offset Y"
                        value={fx.patternOffsetY}
                        min={-1}
                        max={1}
                        step={0.02}
                        onChange={(v) => updateFx('patternOffsetY', v)}
                      />
                    </div>
                    <SliderField
                      label="Contrast"
                      value={fx.patternContrast}
                      min={0.25}
                      max={3.0}
                      step={0.05}
                      onChange={(v) => updateFx('patternContrast', v)}
                    />
                  </div>

                  <div className="flex flex-col gap-2 rounded border border-slate-800/80 bg-slate-900/40 p-2.5">
                    <span className="font-mono text-[10px] font-bold uppercase text-amber-200/90">
                      Hull Decal Stamp
                    </span>
                    <select
                      className={selectCls}
                      value={fx.decalType}
                      onChange={(e) => updateFx('decalType', Number(e.target.value))}
                    >
                      {DECAL_TYPES.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                    <ColorFieldRow
                      label="Decal Color"
                      value={fx.decalColorHex}
                      fallback={fx.tertiaryHex || '#f8fafc'}
                      onChange={(hex) => updateFx('decalColorHex', hex)}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <SliderField
                        label="Scale"
                        value={fx.decalScale}
                        min={0.25}
                        max={2.5}
                        step={0.05}
                        onChange={(v) => updateFx('decalScale', v)}
                      />
                      <SliderField
                        label="Y Offset"
                        value={fx.decalOffsetY}
                        min={-0.4}
                        max={0.4}
                        step={0.02}
                        onChange={(v) => updateFx('decalOffsetY', v)}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 rounded border border-slate-800/80 bg-slate-900/40 p-2.5">
                    <span className="font-mono text-[10px] font-bold uppercase text-amber-200/90">
                      3-Channel Weathering
                    </span>
                    <SliderField
                      label="Edge Chipping"
                      value={draftKit.wearAmount}
                      min={0}
                      max={1}
                      step={0.02}
                      onChange={(v) => updateField('wearAmount', v)}
                    />
                    <SliderField
                      label="Panel Grime"
                      value={fx.grimeAmount}
                      min={0}
                      max={1}
                      step={0.02}
                      onChange={(v) => updateFx('grimeAmount', v)}
                    />
                    <SliderField
                      label="Battle Scorch"
                      value={fx.scorchAmount}
                      min={0}
                      max={1}
                      step={0.02}
                      onChange={(v) => updateFx('scorchAmount', v)}
                    />
                    <select
                      className={selectCls}
                      value={fx.wearTintMode}
                      onChange={(e) => updateFx('wearTintMode', Number(e.target.value))}
                    >
                      {WEAR_TINT_MODES.map((w) => (
                        <option key={w.value} value={w.value}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 2. Shield FX & Holographic Team Crest Projector (Primary RGB Locked to Faction IFF) */}
          <div className="rounded border border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => toggleSec('shield')}
              className="w-full flex items-center justify-between px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-sky-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Shield className="size-3.5" />
                Shield FX &amp; Holographic Team Crest Projector (Resting Color Locked to Faction IFF)
              </span>
              {openSections.shield ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            {openSections.shield && (
              <div className="flex flex-col gap-3 px-3 pb-3 pt-1 border-t border-slate-800/80">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1">
                        <span className="font-mono text-[10px] uppercase text-slate-400">
                          Shield Pattern (0..9)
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
                      <label className="flex flex-col gap-1">
                        <span className="font-mono text-[10px] uppercase text-slate-400">
                          Impact Waveform
                        </span>
                        <select
                          className={selectCls}
                          value={fx.shieldImpactStyle}
                          onChange={(e) => updateFx('shieldImpactStyle', Number(e.target.value))}
                        >
                          {SHIELD_IMPACT_STYLES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <ColorFieldRow
                      label="Impact Ripple Flash Tint"
                      value={draftKit.shieldImpactHex}
                      fallback="#f8fafc"
                      onChange={(hex) => updateField('shieldImpactHex', hex)}
                    />
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <SliderField
                        label="Opacity"
                        value={fx.shieldOpacity}
                        min={0.2}
                        max={1.8}
                        step={0.05}
                        onChange={(v) => updateFx('shieldOpacity', v)}
                      />
                      <SliderField
                        label="Rim Thick"
                        value={fx.shieldRimThickness}
                        min={0.4}
                        max={2.5}
                        step={0.05}
                        onChange={(v) => updateFx('shieldRimThickness', v)}
                      />
                      <SliderField
                        label="Rot Spd"
                        value={fx.shieldRotationSpeed}
                        min={-3.0}
                        max={3.0}
                        step={0.1}
                        onChange={(v) => updateFx('shieldRotationSpeed', v)}
                      />
                    </div>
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

                {/* Holographic Team Crest Projector */}
                <div className="rounded border border-violet-500/30 bg-violet-950/15 p-2.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-violet-300 flex items-center gap-1.5">
                      <Award className="size-3.5" />
                      Holographic Shield Crest Projector
                    </span>
                    {selectedTeamNation && (
                      <span className="font-mono text-[10px] text-slate-300">
                        Team Crest: <strong className="text-violet-200">{selectedTeamNation.name}</strong>
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] uppercase text-slate-400">Crest Source</span>
                      <select
                        className={selectCls}
                        value={fx.shieldCrestSource}
                        onChange={(e) => updateFx('shieldCrestSource', e.target.value as ShieldCrestSource)}
                      >
                        {SHIELD_CREST_SOURCES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] uppercase text-slate-400">Projection Mode</span>
                      <select
                        className={selectCls}
                        value={fx.shieldCrestMode}
                        onChange={(e) => updateFx('shieldCrestMode', Number(e.target.value))}
                      >
                        {SHIELD_CREST_MODES.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] uppercase text-slate-400">Color Mode</span>
                      <select
                        className={selectCls}
                        value={fx.shieldCrestColorMode}
                        onChange={(e) => updateFx('shieldCrestColorMode', Number(e.target.value))}
                      >
                        {SHIELD_CREST_COLOR_MODES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {fx.shieldCrestSource === 'custom' && (
                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] uppercase text-slate-400">
                        Custom Crest Asset Key / URL
                      </span>
                      <input
                        className={inputCls}
                        value={fx.shieldCrestAssetKey}
                        onChange={(e) => updateFx('shieldCrestAssetKey', e.target.value)}
                        placeholder="lore/teams/my_team_crest.png"
                      />
                    </label>
                  )}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                    <SliderField
                      label="Crest Scale"
                      value={fx.shieldCrestScale}
                      min={0.2}
                      max={1.3}
                      step={0.02}
                      onChange={(v) => updateFx('shieldCrestScale', v)}
                    />
                    <SliderField
                      label="Crest Opacity"
                      value={fx.shieldCrestOpacity}
                      min={0}
                      max={1.4}
                      step={0.02}
                      onChange={(v) => updateFx('shieldCrestOpacity', v)}
                    />
                    <SliderField
                      label="Holo Scanlines"
                      value={fx.shieldCrestScanlines}
                      min={0}
                      max={1}
                      step={0.02}
                      onChange={(v) => updateFx('shieldCrestScanlines', v)}
                    />
                    <SliderField
                      label="Crest Angle"
                      value={fx.shieldCrestAngleDeg}
                      min={-180}
                      max={180}
                      step={1}
                      unit="°"
                      onChange={(v) => updateFx('shieldCrestAngleDeg', v)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 3. Thruster Plume & Ribbon Trails */}
          <div className="rounded border border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => toggleSec('trail')}
              className="w-full flex items-center justify-between px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-orange-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Flame className="size-3.5" />
                Thruster Plume &amp; Ribbon Trails (10 Styles)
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
                      Trail Style (0..9)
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
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-2 gap-2">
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
                  <div className="grid grid-cols-2 gap-2">
                    <SliderField
                      label="Flicker Intensity"
                      value={fx.trailFlicker}
                      min={0}
                      max={1}
                      step={0.02}
                      onChange={(v) => updateFx('trailFlicker', v)}
                    />
                    <SliderField
                      label="Core Ratio"
                      value={fx.trailCoreRatio}
                      min={0.12}
                      max={0.85}
                      step={0.02}
                      onChange={(v) => updateFx('trailCoreRatio', v)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 4. Projectiles, Tracers, Muzzle & Signature Death FX */}
          <div className="rounded border border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => toggleSec('combat')}
              className="w-full flex items-center justify-between px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-rose-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Zap className="size-3.5" />
                Projectiles, Tracers, Muzzle &amp; Signature Death FX
              </span>
              {openSections.combat ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            {openSections.combat && (
              <div className="flex flex-col gap-3 px-3 pb-3 pt-1 border-t border-slate-800/80">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1">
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
                    label="Explosion Primary"
                    value={draftKit.explosionHex}
                    fallback="#fb923c"
                    onChange={(hex) => updateField('explosionHex', hex)}
                  />
                  <ColorFieldRow
                    label="Explosion Secondary"
                    value={fx.explosionSecondaryHex}
                    fallback="#38bdf8"
                    onChange={(hex) => updateFx('explosionSecondaryHex', hex)}
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800/70">
                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      Projectile Style
                    </span>
                    <select
                      className={selectCls}
                      value={fx.projStyle}
                      onChange={(e) => updateFx('projStyle', Number(e.target.value))}
                    >
                      {PROJ_STYLES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      Muzzle Style
                    </span>
                    <select
                      className={selectCls}
                      value={fx.muzzleStyle}
                      onChange={(e) => updateFx('muzzleStyle', Number(e.target.value))}
                    >
                      {MUZZLE_STYLES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      Signature Death FX
                    </span>
                    <select
                      className={selectCls}
                      value={fx.deathFxStyle}
                      onChange={(e) => updateFx('deathFxStyle', Number(e.target.value))}
                    >
                      {DEATH_FX_STYLES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <SliderField
                    label="Projectile Scale"
                    value={fx.projScale}
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    unit="x"
                    onChange={(v) => updateFx('projScale', v)}
                  />
                  <SliderField
                    label="Tracer Length Scale"
                    value={fx.tracerLengthScale}
                    min={0.3}
                    max={2.5}
                    step={0.05}
                    unit="x"
                    onChange={(v) => updateFx('tracerLengthScale', v)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* 5. 4-Layer Collector Card v2 Styling */}
          <div className="rounded border border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => toggleSec('card')}
              className="w-full flex items-center justify-between px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-fuchsia-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Layers className="size-3.5" />
                4-Layer Pilot Collector Card v2 Styling
              </span>
              {openSections.card ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            {openSections.card && (
              <div className="flex flex-col gap-3 px-3 pb-3 pt-1 border-t border-slate-800/80">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] uppercase text-slate-400">
                        Layer 1 · Backdrop Preset (12)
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
                        Layer 3 · Foreground FX Overlay (10)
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
                        Layer 4 · Rarity Frame (8)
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

                {/* Card v2 Team Crest Watermark, Portrait Rim Gain & Sponsor Tag */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-800/70 items-end">
                  <label className="inline-flex items-center gap-2 h-7 font-mono text-[10px] uppercase text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fx.cardShowTeamCrest}
                      onChange={(e) => updateFx('cardShowTeamCrest', e.target.checked)}
                      className="accent-cyan-400"
                    />
                    Show Team Crest Watermark
                  </label>
                  <SliderField
                    label="Crest Opacity"
                    value={fx.cardCrestOpacity}
                    min={0.05}
                    max={0.8}
                    step={0.02}
                    onChange={(v) => updateFx('cardCrestOpacity', v)}
                  />
                  <SliderField
                    label="Portrait Rim Gain"
                    value={fx.cardPortraitRimGain}
                    min={0}
                    max={2.5}
                    step={0.05}
                    unit="x"
                    onChange={(v) => updateFx('cardPortraitRimGain', v)}
                  />
                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      Sponsor Tag Ribbon
                    </span>
                    <input
                      className={inputCls}
                      value={fx.cardSponsorTag}
                      onChange={(e) => updateFx('cardSponsorTag', e.target.value)}
                      placeholder="e.g. NOVA ESPORTS"
                      maxLength={32}
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
