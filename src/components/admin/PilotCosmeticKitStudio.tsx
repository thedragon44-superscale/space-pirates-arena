// src/components/admin/PilotCosmeticKitStudio.tsx
// Toonami Broadcast Deck authoring studio inside Pilot Kit Creator for Pilot-Bound Signature Cosmetic Kits:
//   - Models the Map Builder: full-bleed interactive WebGL2 Hangar viewport with the shared moveable
//     FloatingWindow ("Kit Configurator") + a permanently docked 4-Layer PilotCollectorCard rail.
//   - 100% parity with src/components/admin/ui primitives (TacticalField, TacticalSelect,
//     TacticalSliderField, TacticalSwitchRow, TacticalSegmentedControl, ValidatedJsonDrawer,
//     InlineConfirmArm, DeckButton, DeckIconButton).
//   - Direct save/create/update/unlink/deactivate via /api/admin/arena/sp/cosmetics/kits + thumbnail cache invalidation.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Copy,
  Download,
  Flame,
  Layers,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Unlink,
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
import { Badge } from '@/components/ui/badge';
import { ColorSwatchPicker } from '../common/color/ColorSwatchPicker';
import { FloatingWindow } from '../common/FloatingWindow';
import { UnitWebGLInspect } from '../UnitWebGLInspect';
import {
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  TacticalField,
  TacticalSegmentedControl,
  TacticalSelect,
  type TacticalSelectOption,
  TacticalSliderField,
  TacticalSwitchRow,
  ValidatedJsonDrawer,
} from '@/components/admin/ui';
import {
  CARD_BG_PRESETS,
  CARD_FRAME_PRESETS,
  CARD_OVERLAY_PRESETS,
  type ColorHarmonyMode,
  DEATH_FX_STYLES,
  DECAL_TYPES,
  FINISH_MODES,
  MUZZLE_STYLES,
  PATTERN_CATEGORIES,
  PATTERN_TYPES,
  type PatternCategoryKey,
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
  getPatternCatalogEntry,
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
    patternKey: 'luma_split',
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

type StudioTab = 'kit' | 'hull' | 'shield' | 'trail' | 'combat' | 'card';

const STUDIO_TAB_OPTIONS: ReadonlyArray<{ value: StudioTab; label: string }> = [
  { value: 'kit', label: 'KIT' },
  { value: 'hull', label: 'HULL' },
  { value: 'shield', label: 'SHIELD' },
  { value: 'trail', label: 'TRAIL' },
  { value: 'combat', label: 'FX' },
  { value: 'card', label: 'CARD' },
];

const RARITY_SEGMENT_OPTIONS = RARITIES.map((r) => ({
  value: r,
  label: r.slice(0, 4).toUpperCase(),
  title: r.toUpperCase(),
}));

const CREST_SOURCE_SEGMENT_OPTIONS = SHIELD_CREST_SOURCES.map((s) => ({
  value: s.value,
  label: s.value === 'none' ? 'OFF' : s.value === 'faction' ? 'TEAM' : 'CUSTOM',
  title: s.label,
}));

const toNumericSelectOpts = (
  items: ReadonlyArray<{ readonly value: number; readonly label: string }>
): TacticalSelectOption[] => items.map((i) => ({ value: String(i.value), label: i.label }));

const toStringSelectOpts = (
  items: ReadonlyArray<{ readonly value: string; readonly label: string }>
): TacticalSelectOption[] => items.map((i) => ({ value: i.value, label: i.label }));

const FINISH_OPTS = toNumericSelectOpts(FINISH_MODES);
const DECAL_OPTS = toNumericSelectOpts(DECAL_TYPES);
const WEAR_TINT_OPTS = toNumericSelectOpts(WEAR_TINT_MODES);
const SHIELD_PATTERN_OPTS = toNumericSelectOpts(SHIELD_PATTERNS);
const SHIELD_IMPACT_OPTS = toNumericSelectOpts(SHIELD_IMPACT_STYLES);
const SHIELD_CREST_MODE_OPTS = toNumericSelectOpts(SHIELD_CREST_MODES);
const SHIELD_CREST_COLOR_OPTS = toNumericSelectOpts(SHIELD_CREST_COLOR_MODES);
const TRAIL_STYLE_OPTS = toNumericSelectOpts(TRAIL_STYLES);
const PROJ_STYLE_OPTS = toNumericSelectOpts(PROJ_STYLES);
const MUZZLE_STYLE_OPTS = toNumericSelectOpts(MUZZLE_STYLES);
const DEATH_FX_OPTS = toNumericSelectOpts(DEATH_FX_STYLES);
const CARD_BG_OPTS = toStringSelectOpts(CARD_BG_PRESETS);
const CARD_OVERLAY_OPTS = toStringSelectOpts(CARD_OVERLAY_PRESETS);
const CARD_FRAME_OPTS = toStringSelectOpts(CARD_FRAME_PRESETS);

const DECK_INPUT_CLS =
  'w-full h-7 px-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] font-mono text-[11px] text-[var(--spa-text-primary)] focus:outline-none focus:border-[var(--spa-cyan)] spa-snap';

interface ColorFieldRowProps {
  label: string;
  value: string;
  fallback: string;
  /** When true (optional override channels), reset clears to ''. Otherwise resets to fallback hex. */
  allowClear?: boolean;
  onChange: (hex: string) => void;
}

const ColorFieldRow: React.FC<ColorFieldRowProps> = ({
  label,
  value,
  fallback,
  allowClear = false,
  onChange,
}) => {
  const showReset = allowClear
    ? Boolean(value)
    : Boolean(value && value.trim().toLowerCase() !== fallback.trim().toLowerCase());
  return (
    <div className="flex items-center justify-between gap-2 py-1 border-b border-[var(--spa-border-dim)]/50 last:border-b-0">
      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--spa-text-secondary)] truncate">
        {label}
      </span>
      <div className="flex items-center gap-1 shrink-0">
        <ColorSwatchPicker
          value={value || fallback}
          onChange={onChange}
          title={label}
          showHexLabel
        />
        {showReset && (
          <DeckIconButton
            size="sm"
            variant="outline"
            title={allowClear ? `Clear ${label}` : `Reset ${label} to ${fallback}`}
            ariaLabel={`Reset ${label}`}
            onClick={() => onChange(allowClear ? '' : fallback)}
          >
            <RotateCcw className="size-3" />
          </DeckIconButton>
        )}
      </div>
    </div>
  );
};

export interface PilotCosmeticKitStudioProps {
  pilot: PilotProfile;
  rank?: PilotRank;
  faction?: LoreNation | null;
  factions?: readonly LoreNation[];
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
  faction,
  factions,
  allKits,
  draftKit,
  busy = false,
  onChangeDraft,
  onBindExistingKit,
  onCatalogUpdated,
  onStatus,
}) => {
  const viewportBoundsRef = useRef<HTMLDivElement | null>(null);

  const [savingKit, setSavingKit] = useState(false);
  const [stageReady, setStageReady] = useState(false);
  const [shieldImpactSeq, setShieldImpactSeq] = useState(0);
  const [explosionSeq, setExplosionSeq] = useState(0);
  const [fetchedNations, setFetchedNations] = useState<LoreNation[]>([]);
  const nations = factions && factions.length > 0 ? factions : fetchedNations;
  const [configOpen, setConfigOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<StudioTab>('hull');
  const [patternCategory, setPatternCategory] = useState<'all' | PatternCategoryKey>('all');
  const [jsonValid, setJsonValid] = useState(true);
  const [previewUnit, setPreviewUnit] = useState<string>(() =>
    pilot.preferredUnitClass && UNIT_ASSET_FILENAMES[pilot.preferredUnitClass]
      ? pilot.preferredUnitClass
      : 'viper_interceptor'
  );

  // Let the tab shell & right-anchored FloatingWindow paint immediately before WebGL2 shader compilation
  useEffect(() => {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setStageReady(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, []);

  // Auto-sync preview hull whenever the selected pilot or preferred hull changes
  useEffect(() => {
    if (pilot.preferredUnitClass && UNIT_ASSET_FILENAMES[pilot.preferredUnitClass]) {
      setPreviewUnit(pilot.preferredUnitClass);
    } else {
      setPreviewUnit('viper_interceptor');
    }
  }, [pilot.pilotId, pilot.preferredUnitClass]);

  // Load LoreNation catalog only when not already supplied by parent (avoids redundant HTTP call on tab switch)
  useEffect(() => {
    if (factions && factions.length > 0) return;
    let active = true;
    void fetchSPALoreAI()
      .then((lore) => {
        if (active && Array.isArray(lore?.nations)) {
          setFetchedNations(lore.nations);
        }
      })
      .catch(() => {
        // Non-fatal: selector falls back gracefully
      });
    return () => {
      active = false;
    };
  }, [factions]);

  const previewUnitOptions = useMemo<TacticalSelectOption[]>(
    () =>
      Object.keys(UNIT_ASSET_FILENAMES)
        .filter((u) => !u.startsWith('base'))
        .map((u) => ({
          value: u,
          label: formatUnitClassName(u),
          metaRight: u,
        })),
    []
  );

  const kitSelectOptions = useMemo<TacticalSelectOption[]>(() => {
    const base: TacticalSelectOption[] = [
      { value: '0', label: 'No Signature Kit Bound' },
    ];
    if (draftKit && draftKit.id === 0) {
      base.push({
        value: '__draft__',
        label: draftKit.displayName?.trim() || 'Untitled Draft Kit',
        colorDot: draftKit.primaryHex || '#22d3ee',
        badge: 'DRAFT',
        metaRight: 'UNSAVED',
      });
    }
    for (const k of allKits) {
      base.push({
        value: String(k.id),
        label: k.displayName,
        colorDot: k.primaryHex || '#22d3ee',
        badge: k.rarity.toUpperCase(),
        metaRight: `#${k.wireId}${k.teamFactionKey ? ` · ${k.teamFactionKey}` : ''}`,
        searchText: `${k.slug} ${k.teamFactionKey || ''} ${k.rarity}`,
      });
    }
    return base;
  }, [allKits, draftKit]);

  const nationSelectOptions = useMemo<TacticalSelectOption[]>(() => {
    const opts: TacticalSelectOption[] = [
      { value: '', label: 'None (Unbound)' },
    ];
    for (const n of nations) {
      const iconUrl = resolveNarrativeMediaUrl(n.symbolAssetKey);
      opts.push({
        value: n.nationKey,
        label: n.name,
        colorDot: iconUrl ? undefined : n.accentColor || '#38bdf8',
        icon: iconUrl ? (
          <img
            src={iconUrl}
            alt=""
            className="size-4 object-contain shrink-0"
            draggable={false}
          />
        ) : undefined,
        metaRight: n.nationKey,
        searchText: `${n.nationKey} ${n.name}`,
      });
    }
    return opts;
  }, [nations]);

  const effectiveUnit =
    previewUnit && UNIT_ASSET_FILENAMES[previewUnit]
      ? previewUnit
      : pilot.preferredUnitClass && UNIT_ASSET_FILENAMES[pilot.preferredUnitClass]
      ? pilot.preferredUnitClass
      : 'viper_interceptor';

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

  const jsonDrawerValue = useMemo(() => {
    if (!draftKit) return {};
    return {
      schemaVersion: 2,
      ...draftKit,
      extendedFx: fx,
    };
  }, [draftKit, fx]);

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

  const activePatternEntry = useMemo(
    () => getPatternCatalogEntry(draftKit?.patternType ?? 0, draftKit?.patternKey),
    [draftKit?.patternType, draftKit?.patternKey]
  );

  const filteredPatternOptions = useMemo<TacticalSelectOption[]>(() => {
    const list =
      patternCategory === 'all'
        ? PATTERN_TYPES
        : PATTERN_TYPES.filter(
            (p) => p.category === patternCategory || p.value === activePatternEntry.value
          );
    return list.map((p) => ({
      value: String(p.value),
      label: p.label,
      metaRight: p.backend === 'atlas' ? 'ATLAS' : 'GLSL',
      searchText: `${p.key} ${p.label} ${p.category} ${p.backend}`,
    }));
  }, [patternCategory, activePatternEntry.value]);

  const handleSelectPattern = (rawVal: string) => {
    const numVal = Number(rawVal);
    const entry = getPatternCatalogEntry(numVal);
    const base = draftKit ?? createDefaultCosmeticKitDraft(pilot);
    onChangeDraft({
      ...base,
      patternType: entry.value,
      patternKey: entry.key,
    });
  };

  const handleApplyArchetype = (archetypeId: string) => {
    const arch = STARTER_KIT_ARCHETYPES.find((a) => a.id === archetypeId);
    if (!arch) return;
    const base = draftKit ?? createDefaultCosmeticKitDraft(pilot);
    const entry = getPatternCatalogEntry(
      arch.patch.patternType ?? base.patternType,
      arch.patch.patternKey
    );
    onChangeDraft({
      ...base,
      ...arch.patch,
      patternType: entry.value,
      patternKey: entry.key,
      extendedFx: {
        ...normalizeSPACosmeticKitExtendedFX(base.extendedFx),
        ...arch.patch.extendedFx,
      },
    });
    setPatternCategory(entry.category);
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
    setConfigOpen(true);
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
    onStatus?.({
      kind: 'ok',
      text: `Exported "${draftKit.displayName}" JSON (downloaded & copied).`,
    });
  };

  const handleJsonDrawerChange = useCallback(
    (parsedObj: unknown) => {
      const base = draftKit ?? createDefaultCosmeticKitDraft(pilot);
      const parsed = parseCosmeticKitJson(JSON.stringify(parsedObj), base);
      if (parsed.ok) {
        onChangeDraft(parsed.kit);
      }
    },
    [draftKit, onChangeDraft, pilot]
  );

  const handleSaveKitDirect = async () => {
    if (!draftKit || !jsonValid) return;
    if (!draftKit.displayName.trim() || !draftKit.slug.trim()) {
      onStatus?.({
        kind: 'err',
        text: 'Kit Display Name and Slug are required before saving.',
      });
      setActiveTab('kit');
      setConfigOpen(true);
      return;
    }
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

  const tabAccentColor =
    activeTab === 'hull'
      ? '#f59e0b'
      : activeTab === 'shield'
      ? '#38bdf8'
      : activeTab === 'trail'
      ? '#fb923c'
      : activeTab === 'combat'
      ? '#f43f5e'
      : activeTab === 'card'
      ? '#e879f9'
      : '#22d3ee';

  const floatingConfigurator = (
    <div
      ref={viewportBoundsRef}
      className="fixed inset-0 pointer-events-none z-[60]"
    >
      <FloatingWindow
        title="Kit Configurator"
        subtitle={
          draftKit
            ? `${draftKit.id > 0 ? `Wire #${draftKit.wireId}` : 'Unsaved Draft'} · ${draftKit.displayName || 'Untitled'}`
            : 'No signature kit active'
        }
        badge={
          draftKit ? (
            <Badge
              variant="outline"
              className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-cyan)] shrink-0"
            >
              {draftKit.rarity}
            </Badge>
          ) : undefined
        }
        accentColor={tabAccentColor}
        isOpen={configOpen}
        onClose={() => setConfigOpen(false)}
        defaultAnchor="top-right"
        defaultOffset={{ x: 20, y: 120 }}
        boundsRef={viewportBoundsRef}
        zIndex={60}
        widthClass="w-[416px]"
        maxHeightClass="max-h-[calc(100vh-140px)]"
        footer={
          draftKit ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5">
                <DeckButton
                  size="sm"
                  variant="emerald"
                  disabled={busy || savingKit || !jsonValid}
                  onClick={() => void handleSaveKitDirect()}
                  className="flex-1"
                >
                  <Save className="size-3.5" />
                  <span>
                    {savingKit
                      ? 'Saving...'
                      : draftKit.id > 0
                      ? 'Save Kit'
                      : 'Create Kit'}
                  </span>
                </DeckButton>
                <DeckIconButton
                  size="sm"
                  variant="outline"
                  disabled={busy || savingKit}
                  title="Duplicate into new draft"
                  ariaLabel="Duplicate kit"
                  onClick={handleDuplicateKit}
                >
                  <Copy className="size-3.5" />
                </DeckIconButton>
                <DeckIconButton
                  size="sm"
                  variant="outline"
                  disabled={busy || savingKit}
                  title="Export JSON (download & copy)"
                  ariaLabel="Export JSON"
                  onClick={handleExportJson}
                >
                  <Download className="size-3.5" />
                </DeckIconButton>
                <DeckIconButton
                  size="sm"
                  variant="outline"
                  disabled={busy || savingKit}
                  title="Unlink kit from pilot"
                  ariaLabel="Unlink kit"
                  onClick={() => onBindExistingKit(null)}
                >
                  <Unlink className="size-3.5" />
                </DeckIconButton>
                {draftKit.id > 0 && (
                  <InlineConfirmArm
                    disabled={busy || savingKit}
                    busy={savingKit}
                    ariaLabel="Deactivate kit"
                    confirmPrompt="DEACTIVATE?"
                    onConfirm={() => void handleDeactivateKit()}
                  />
                )}
              </div>
            </div>
          ) : undefined
        }
      >
        {!draftKit ? (
          <div className="flex flex-col items-center justify-center gap-3 p-5 text-center">
            <Palette className="size-7 text-[var(--spa-cyan)] opacity-75" />
            <p className="font-mono text-[11px] leading-relaxed text-[var(--spa-text-secondary)]">
              Select an existing signature kit in the top command bar or spin up a fresh draft
              to author hull liveries, holographic shield crests, thruster trails, combat FX,
              and collector card styling.
            </p>
            <DeckButton
              size="sm"
              variant="cyan"
              disabled={busy || savingKit}
              onClick={() => onChangeDraft(createDefaultCosmeticKitDraft(pilot))}
            >
              <Plus className="size-3.5" />
              <span>Create New Draft Kit</span>
            </DeckButton>
          </div>
        ) : (
          <div className="flex flex-col gap-3 p-3">
            {/* Section Tabs (TacticalSegmentedControl) */}
            <TacticalSegmentedControl
              value={activeTab}
              onValueChange={setActiveTab}
              options={STUDIO_TAB_OPTIONS}
              accent={
                activeTab === 'hull'
                  ? 'amber'
                  : activeTab === 'card'
                  ? 'magenta'
                  : activeTab === 'combat'
                  ? 'danger'
                  : 'cyan'
              }
              size="sm"
              fullWidth
              ariaLabel="Kit Configurator Section"
            />

            {/* TAB 1: KIT IDENTITY, TEAM FACTION, ARCHETYPES, HARMONY & JSON */}
            {activeTab === 'kit' && (
              <div className="flex flex-col gap-2.5">
                <TacticalField label="Kit Display Name">
                  <input
                    className={DECK_INPUT_CLS}
                    value={draftKit.displayName}
                    onChange={(e) => updateField('displayName', e.target.value)}
                    placeholder="Vance Crimson Ace"
                  />
                </TacticalField>

                <TacticalField label="Slug">
                  <input
                    className={DECK_INPUT_CLS}
                    value={draftKit.slug}
                    onChange={(e) => updateField('slug', e.target.value)}
                    placeholder="vance_crimson_ace"
                  />
                </TacticalField>

                <TacticalField label="Rarity Tier">
                  <TacticalSegmentedControl
                    value={draftKit.rarity}
                    onValueChange={(v) => updateField('rarity', v as CosmeticKitRarity)}
                    options={RARITY_SEGMENT_OPTIONS}
                    accent="amber"
                    size="sm"
                    fullWidth
                    ariaLabel="Kit Rarity"
                  />
                </TacticalField>

                <TacticalField
                  label="Team / Lore Faction"
                  headerRight={
                    teamCrestUrl ? (
                      <img
                        src={teamCrestUrl}
                        alt={selectedTeamNation?.name || 'Crest'}
                        className="size-4 object-contain"
                      />
                    ) : undefined
                  }
                  hint="Binds esports team / LoreNation crest automatically to shield & card."
                >
                  <TacticalSelect
                    size="sm"
                    searchable
                    accent="magenta"
                    ariaLabel="Team or Lore Faction"
                    placeholder="None (Unbound)"
                    searchPlaceholder="Filter nations & teams..."
                    value={draftKit.teamFactionKey || ''}
                    options={nationSelectOptions}
                    onValueChange={(v) => updateField('teamFactionKey', v)}
                  />
                </TacticalField>

                <TacticalField label="Optional .GLB Mesh URL">
                  <input
                    className={DECK_INPUT_CLS}
                    value={draftKit.glbAssetUrl}
                    onChange={(e) => updateField('glbAssetUrl', e.target.value)}
                    placeholder="https://.../hull.glb"
                  />
                </TacticalField>

                <TacticalField
                  label="Starter Archetypes"
                  headerRight={<Wand2 className="size-3 text-[var(--spa-amber)]" />}
                >
                  <div className="flex flex-wrap gap-1">
                    {STARTER_KIT_ARCHETYPES.map((arch) => (
                      <DeckButton
                        key={arch.id}
                        size="sm"
                        variant="outline"
                        onClick={() => handleApplyArchetype(arch.id)}
                      >
                        {arch.label}
                      </DeckButton>
                    ))}
                  </div>
                </TacticalField>

                <TacticalField
                  label="Color Harmony Auto-Fill"
                  hint={`Derives coordinated palette from Primary (${draftKit.primaryHex || '#22d3ee'}).`}
                >
                  <div className="grid grid-cols-3 gap-1">
                    {(['complementary', 'analogous', 'triadic'] as const).map((mode) => (
                      <DeckButton
                        key={mode}
                        size="sm"
                        variant="cyan"
                        onClick={() => handleApplyHarmony(mode)}
                      >
                        {mode}
                      </DeckButton>
                    ))}
                  </div>
                </TacticalField>

                <ValidatedJsonDrawer
                  label="Kit v2 JSON Import / Edit"
                  value={jsonDrawerValue}
                  onChangeValid={handleJsonDrawerChange}
                  onValidityChange={setJsonValid}
                  rows={8}
                />
              </div>
            )}

            {/* TAB 2: HULL MULTI-ZONE, PATTERN TRANSFORM, DECALS & 3-CHANNEL WEAR */}
            {activeTab === 'hull' && (
              <div className="flex flex-col gap-2.5">
                <TacticalField
                  label="Hull Paint Zones & Emissive"
                  headerRight={<Sparkles className="size-3 text-[var(--spa-amber)]" />}
                >
                  <div className="flex flex-col">
                    <ColorFieldRow
                      label="Primary (Zone 1)"
                      value={draftKit.primaryHex}
                      fallback="#22d3ee"
                      onChange={(hex) => updateField('primaryHex', hex)}
                    />
                    <ColorFieldRow
                      label="Secondary (Zone 2)"
                      value={draftKit.secondaryHex}
                      fallback="#0f172a"
                      onChange={(hex) => updateField('secondaryHex', hex)}
                    />
                    <ColorFieldRow
                      label="Tertiary Trim (Zone 3)"
                      value={fx.tertiaryHex}
                      fallback="#fbbf24"
                      allowClear
                      onChange={(hex) => updateFx('tertiaryHex', hex)}
                    />
                    <ColorFieldRow
                      label="HDR Emissive"
                      value={draftKit.emissiveHex}
                      fallback="#38bdf8"
                      onChange={(hex) => updateField('emissiveHex', hex)}
                    />
                  </div>
                </TacticalField>

                <TacticalField label="Finish (0..10)">
                  <TacticalSelect
                    size="sm"
                    accent="amber"
                    value={String(draftKit.finishMode)}
                    options={FINISH_OPTS}
                    onValueChange={(v) => updateField('finishMode', Number(v))}
                  />
                </TacticalField>

                <TacticalField
                  label="Textile / Print Pattern"
                  headerRight={
                    <span className="font-mono text-[9px] uppercase tracking-wider text-[var(--spa-cyan)]">
                      {activePatternEntry.key} · {activePatternEntry.backend === 'atlas' ? 'ATLAS' : 'GLSL'}
                    </span>
                  }
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="grid grid-cols-6 gap-1">
                      <button
                        type="button"
                        onClick={() => setPatternCategory('all')}
                        className={`h-6 px-1 border text-[9px] font-mono uppercase tracking-wider transition-colors ${
                          patternCategory === 'all'
                            ? 'border-[var(--spa-amber)] bg-[var(--spa-amber)]/15 text-[var(--spa-amber)]'
                            : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-dim)] hover:text-[var(--spa-text-primary)]'
                        }`}
                        title="All 61 Tactical, Textile & Print Patterns"
                      >
                        ALL
                      </button>
                      {PATTERN_CATEGORIES.map((cat) => (
                        <button
                          key={cat.key}
                          type="button"
                          onClick={() => setPatternCategory(cat.key)}
                          className={`h-6 px-1 border text-[9px] font-mono uppercase tracking-wider transition-colors ${
                            patternCategory === cat.key
                              ? 'border-[var(--spa-amber)] bg-[var(--spa-amber)]/15 text-[var(--spa-amber)]'
                              : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-dim)] hover:text-[var(--spa-text-primary)]'
                          }`}
                          title={cat.label}
                        >
                          {cat.shortLabel}
                        </button>
                      ))}
                    </div>
                    <TacticalSelect
                      size="sm"
                      accent="amber"
                      searchable
                      value={String(activePatternEntry.value)}
                      options={filteredPatternOptions}
                      onValueChange={handleSelectPattern}
                    />
                  </div>
                </TacticalField>

                <TacticalSliderField
                  label="Paint Opacity"
                  accent="amber"
                  value={fx.paintOpacity}
                  min={0.1}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateFx('paintOpacity', v)}
                />
                <TacticalSliderField
                  label="Clearcoat Strength"
                  accent="amber"
                  value={fx.clearcoatStrength}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateFx('clearcoatStrength', v)}
                />
                <TacticalSliderField
                  label="Emissive Gain"
                  accent="amber"
                  value={draftKit.emissiveGain}
                  min={0}
                  max={5}
                  step={0.05}
                  unit="x"
                  onChange={(v) => updateField('emissiveGain', v)}
                />
                <TacticalSliderField
                  label="Roughness Bias"
                  accent="amber"
                  value={draftKit.roughnessBias}
                  min={-0.5}
                  max={0.5}
                  step={0.02}
                  onChange={(v) => updateField('roughnessBias', v)}
                />
                <TacticalSliderField
                  label="Metallic Bias"
                  accent="amber"
                  value={draftKit.metallicBias}
                  min={-0.5}
                  max={0.5}
                  step={0.02}
                  onChange={(v) => updateField('metallicBias', v)}
                />

                {/* Pattern Transform */}
                <TacticalSliderField
                  label="Pattern Scale"
                  accent="cyan"
                  value={draftKit.patternScale}
                  min={0.25}
                  max={4}
                  step={0.05}
                  onChange={(v) => updateField('patternScale', v)}
                />
                <TacticalSliderField
                  label="Pattern Anim Speed"
                  accent="cyan"
                  value={draftKit.animSpeed}
                  min={0}
                  max={5}
                  step={0.1}
                  onChange={(v) => updateField('animSpeed', v)}
                />
                <TacticalSliderField
                  label="Pattern Angle"
                  accent="cyan"
                  value={fx.patternAngleDeg}
                  min={-180}
                  max={180}
                  step={1}
                  integer
                  unit="deg"
                  onChange={(v) => updateFx('patternAngleDeg', v)}
                />
                <TacticalSliderField
                  label="Pattern Offset X"
                  accent="cyan"
                  value={fx.patternOffsetX}
                  min={-1}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateFx('patternOffsetX', v)}
                />
                <TacticalSliderField
                  label="Pattern Offset Y"
                  accent="cyan"
                  value={fx.patternOffsetY}
                  min={-1}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateFx('patternOffsetY', v)}
                />
                <TacticalSliderField
                  label="Pattern Contrast"
                  accent="cyan"
                  value={fx.patternContrast}
                  min={0.25}
                  max={3}
                  step={0.05}
                  onChange={(v) => updateFx('patternContrast', v)}
                />
                <TacticalSwitchRow
                  label="Invert Pattern Mask"
                  size="sm"
                  accent="cyan"
                  checked={fx.patternInvert}
                  onCheckedChange={(v) => updateFx('patternInvert', v)}
                />

                {/* Procedural Decal */}
                <TacticalField label="Hull Decal Stamp (0..8)">
                  <TacticalSelect
                    size="sm"
                    accent="amber"
                    value={String(fx.decalType)}
                    options={DECAL_OPTS}
                    onValueChange={(v) => updateFx('decalType', Number(v))}
                  />
                  <div className="pt-1">
                    <ColorFieldRow
                      label="Decal Color"
                      value={fx.decalColorHex}
                      fallback={fx.tertiaryHex || '#f8fafc'}
                      allowClear
                      onChange={(hex) => updateFx('decalColorHex', hex)}
                    />
                  </div>
                </TacticalField>
                <TacticalSliderField
                  label="Decal Scale"
                  accent="amber"
                  value={fx.decalScale}
                  min={0.25}
                  max={2.5}
                  step={0.05}
                  onChange={(v) => updateFx('decalScale', v)}
                />
                <TacticalSliderField
                  label="Decal Y Offset"
                  accent="amber"
                  value={fx.decalOffsetY}
                  min={-0.4}
                  max={0.4}
                  step={0.02}
                  onChange={(v) => updateFx('decalOffsetY', v)}
                />

                {/* 3-Channel Weathering */}
                <TacticalField label="Wear Tint Mode (0..3)">
                  <TacticalSelect
                    size="sm"
                    accent="amber"
                    value={String(fx.wearTintMode)}
                    options={WEAR_TINT_OPTS}
                    onValueChange={(v) => updateFx('wearTintMode', Number(v))}
                  />
                </TacticalField>
                <TacticalSliderField
                  label="Edge Chipping"
                  accent="amber"
                  value={draftKit.wearAmount}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateField('wearAmount', v)}
                />
                <TacticalSliderField
                  label="Panel Grime"
                  accent="amber"
                  value={fx.grimeAmount}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateFx('grimeAmount', v)}
                />
                <TacticalSliderField
                  label="Battle Scorch"
                  accent="amber"
                  value={fx.scorchAmount}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateFx('scorchAmount', v)}
                />
              </div>
            )}

            {/* TAB 3: SHIELD FX & HOLOGRAPHIC CREST PROJECTOR */}
            {activeTab === 'shield' && (
              <div className="flex flex-col gap-2.5">
                <div className="px-2 py-1.5 border-2 border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] font-mono text-[10px] text-[var(--spa-cyan)] flex items-center gap-1.5">
                  <Shield className="size-3.5 shrink-0" />
                  <span>Resting shield field RGB stays locked to Faction IFF.</span>
                </div>

                <TacticalField label="Shield Pattern (0..9)">
                  <TacticalSelect
                    size="sm"
                    accent="cyan"
                    value={String(draftKit.shieldPattern)}
                    options={SHIELD_PATTERN_OPTS}
                    onValueChange={(v) => updateField('shieldPattern', Number(v))}
                  />
                </TacticalField>

                <TacticalField label="Impact Waveform (0..2)">
                  <TacticalSelect
                    size="sm"
                    accent="cyan"
                    value={String(fx.shieldImpactStyle)}
                    options={SHIELD_IMPACT_OPTS}
                    onValueChange={(v) => updateFx('shieldImpactStyle', Number(v))}
                  />
                  <div className="pt-1">
                    <ColorFieldRow
                      label="Impact Flash Tint"
                      value={draftKit.shieldImpactHex}
                      fallback="#f8fafc"
                      onChange={(hex) => updateField('shieldImpactHex', hex)}
                    />
                  </div>
                </TacticalField>

                <TacticalSliderField
                  label="Pattern Scale"
                  accent="cyan"
                  value={draftKit.shieldHexScale}
                  min={0.3}
                  max={4}
                  step={0.05}
                  onChange={(v) => updateField('shieldHexScale', v)}
                />
                <TacticalSliderField
                  label="Pulse Speed"
                  accent="cyan"
                  value={draftKit.shieldPulseSpeed}
                  min={0}
                  max={4}
                  step={0.05}
                  onChange={(v) => updateField('shieldPulseSpeed', v)}
                />
                <TacticalSliderField
                  label="Fresnel Power"
                  accent="cyan"
                  value={draftKit.shieldFresnelPower}
                  min={0.5}
                  max={6}
                  step={0.1}
                  onChange={(v) => updateField('shieldFresnelPower', v)}
                />
                <TacticalSliderField
                  label="Shield Opacity"
                  accent="cyan"
                  value={fx.shieldOpacity}
                  min={0.2}
                  max={1.5}
                  step={0.05}
                  onChange={(v) => updateFx('shieldOpacity', v)}
                />
                <TacticalSliderField
                  label="Rim Thickness"
                  accent="cyan"
                  value={fx.shieldRimThickness}
                  min={0.4}
                  max={2.5}
                  step={0.05}
                  onChange={(v) => updateFx('shieldRimThickness', v)}
                />
                <TacticalSliderField
                  label="Rotation Speed"
                  accent="cyan"
                  value={fx.shieldRotationSpeed}
                  min={-3}
                  max={3}
                  step={0.1}
                  onChange={(v) => updateFx('shieldRotationSpeed', v)}
                />

                {/* Holographic Crest Projector */}
                <TacticalField
                  label="Holographic Crest Source"
                  headerRight={<Award className="size-3 text-[var(--spa-magenta)]" />}
                >
                  <TacticalSegmentedControl
                    value={fx.shieldCrestSource}
                    onValueChange={(v) => updateFx('shieldCrestSource', v as ShieldCrestSource)}
                    options={CREST_SOURCE_SEGMENT_OPTIONS}
                    accent="magenta"
                    size="sm"
                    fullWidth
                    ariaLabel="Shield Crest Source"
                  />
                </TacticalField>

                {fx.shieldCrestSource === 'custom' && (
                  <TacticalField label="Custom Crest Asset Key / URL">
                    <input
                      className={DECK_INPUT_CLS}
                      value={fx.shieldCrestAssetKey}
                      onChange={(e) => updateFx('shieldCrestAssetKey', e.target.value)}
                      placeholder="lore/teams/my_team_crest.png"
                    />
                  </TacticalField>
                )}

                <TacticalField label="Crest Projection Mode (0..4)">
                  <TacticalSelect
                    size="sm"
                    accent="magenta"
                    value={String(fx.shieldCrestMode)}
                    options={SHIELD_CREST_MODE_OPTS}
                    onValueChange={(v) => updateFx('shieldCrestMode', Number(v))}
                  />
                </TacticalField>

                <TacticalField label="Crest Color Mode (0..2)">
                  <TacticalSelect
                    size="sm"
                    accent="magenta"
                    value={String(fx.shieldCrestColorMode)}
                    options={SHIELD_CREST_COLOR_OPTS}
                    onValueChange={(v) => updateFx('shieldCrestColorMode', Number(v))}
                  />
                </TacticalField>

                <TacticalSliderField
                  label="Crest Scale"
                  accent="magenta"
                  value={fx.shieldCrestScale}
                  min={0.2}
                  max={1.25}
                  step={0.02}
                  onChange={(v) => updateFx('shieldCrestScale', v)}
                />
                <TacticalSliderField
                  label="Crest Opacity"
                  accent="magenta"
                  value={fx.shieldCrestOpacity}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateFx('shieldCrestOpacity', v)}
                />
                <TacticalSliderField
                  label="Holo Scanlines"
                  accent="magenta"
                  value={fx.shieldCrestScanlines}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateFx('shieldCrestScanlines', v)}
                />
                <TacticalSliderField
                  label="Crest Angle"
                  accent="magenta"
                  value={fx.shieldCrestAngleDeg}
                  min={-180}
                  max={180}
                  step={1}
                  integer
                  unit="deg"
                  onChange={(v) => updateFx('shieldCrestAngleDeg', v)}
                />
              </div>
            )}

            {/* TAB 4: THRUSTER PLUME & RIBBON TRAILS */}
            {activeTab === 'trail' && (
              <div className="flex flex-col gap-2.5">
                <TacticalField
                  label="Plume Colors"
                  headerRight={<Flame className="size-3 text-orange-400" />}
                >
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
                </TacticalField>

                <TacticalField label="Ribbon Trail Style (0..9)">
                  <TacticalSelect
                    size="sm"
                    accent="amber"
                    value={String(draftKit.trailStyle)}
                    options={TRAIL_STYLE_OPTS}
                    onValueChange={(v) => updateField('trailStyle', Number(v))}
                  />
                </TacticalField>

                <TacticalSliderField
                  label="Width Scale"
                  accent="amber"
                  value={draftKit.trailWidthScale}
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  unit="x"
                  onChange={(v) => updateField('trailWidthScale', v)}
                />
                <TacticalSliderField
                  label="Length Scale"
                  accent="amber"
                  value={draftKit.trailLengthScale}
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  unit="x"
                  onChange={(v) => updateField('trailLengthScale', v)}
                />
                <TacticalSliderField
                  label="Flicker Intensity"
                  accent="amber"
                  value={fx.trailFlicker}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateFx('trailFlicker', v)}
                />
                <TacticalSliderField
                  label="Core Ratio"
                  accent="amber"
                  value={fx.trailCoreRatio}
                  min={0.15}
                  max={0.85}
                  step={0.02}
                  onChange={(v) => updateFx('trailCoreRatio', v)}
                />
              </div>
            )}

            {/* TAB 5: PROJECTILES, TRACERS, MUZZLE & SIGNATURE DEATH FX */}
            {activeTab === 'combat' && (
              <div className="flex flex-col gap-2.5">
                <TacticalField
                  label="Weapon & Explosion Palette"
                  headerRight={<Zap className="size-3 text-rose-400" />}
                >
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
                    allowClear
                    onChange={(hex) => updateFx('explosionSecondaryHex', hex)}
                  />
                </TacticalField>

                <TacticalField label="Projectile Style (0..5)">
                  <TacticalSelect
                    size="sm"
                    accent="cyan"
                    value={String(fx.projStyle)}
                    options={PROJ_STYLE_OPTS}
                    onValueChange={(v) => updateFx('projStyle', Number(v))}
                  />
                </TacticalField>

                <TacticalField label="Muzzle Style (0..3)">
                  <TacticalSelect
                    size="sm"
                    accent="amber"
                    value={String(fx.muzzleStyle)}
                    options={MUZZLE_STYLE_OPTS}
                    onValueChange={(v) => updateFx('muzzleStyle', Number(v))}
                  />
                </TacticalField>

                <TacticalField label="Signature Death FX (0..5)">
                  <TacticalSelect
                    size="sm"
                    accent="magenta"
                    value={String(fx.deathFxStyle)}
                    options={DEATH_FX_OPTS}
                    onValueChange={(v) => updateFx('deathFxStyle', Number(v))}
                  />
                </TacticalField>

                <TacticalSliderField
                  label="Projectile Scale"
                  accent="cyan"
                  value={fx.projScale}
                  min={0.5}
                  max={2}
                  step={0.05}
                  unit="x"
                  onChange={(v) => updateFx('projScale', v)}
                />
                <TacticalSliderField
                  label="Tracer Length Scale"
                  accent="cyan"
                  value={fx.tracerLengthScale}
                  min={0.4}
                  max={2.5}
                  step={0.05}
                  unit="x"
                  onChange={(v) => updateFx('tracerLengthScale', v)}
                />
              </div>
            )}

            {/* TAB 6: 4-LAYER COLLECTOR CARD V2 */}
            {activeTab === 'card' && (
              <div className="flex flex-col gap-2.5">
                <TacticalField
                  label="Layer 1 · Backdrop (12)"
                  headerRight={<Layers className="size-3 text-[var(--spa-magenta)]" />}
                >
                  <TacticalSelect
                    size="sm"
                    accent="magenta"
                    value={draftKit.cardBgPreset}
                    options={CARD_BG_OPTS}
                    onValueChange={(v) => updateField('cardBgPreset', v as CardBgPreset)}
                  />
                  <div className="pt-1">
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
                </TacticalField>

                <TacticalField label="Layer 3 · FX Overlay (10)">
                  <TacticalSelect
                    size="sm"
                    accent="magenta"
                    value={draftKit.cardOverlayPreset}
                    options={CARD_OVERLAY_OPTS}
                    onValueChange={(v) =>
                      updateField('cardOverlayPreset', v as CardOverlayPreset)
                    }
                  />
                </TacticalField>

                <TacticalField label="Layer 4 · Rarity Frame (8)">
                  <TacticalSelect
                    size="sm"
                    accent="magenta"
                    value={draftKit.cardFramePreset}
                    options={CARD_FRAME_OPTS}
                    onValueChange={(v) =>
                      updateField('cardFramePreset', v as CardFramePreset)
                    }
                  />
                </TacticalField>

                <TacticalSliderField
                  label="Overlay / Foil Intensity"
                  accent="magenta"
                  value={draftKit.cardFoilIntensity}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => updateField('cardFoilIntensity', v)}
                />

                <TacticalSwitchRow
                  label="Team Crest Watermark"
                  size="sm"
                  accent="magenta"
                  checked={fx.cardShowTeamCrest}
                  onCheckedChange={(v) => updateFx('cardShowTeamCrest', v)}
                />

                <TacticalSliderField
                  label="Crest Watermark Opacity"
                  accent="magenta"
                  value={fx.cardCrestOpacity}
                  min={0.05}
                  max={0.8}
                  step={0.02}
                  onChange={(v) => updateFx('cardCrestOpacity', v)}
                />

                <TacticalSliderField
                  label="Portrait Rim Gain"
                  accent="magenta"
                  value={fx.cardPortraitRimGain}
                  min={0}
                  max={2}
                  step={0.05}
                  unit="x"
                  onChange={(v) => updateFx('cardPortraitRimGain', v)}
                />

                <TacticalField label="Sponsor Tag Ribbon">
                  <input
                    className={DECK_INPUT_CLS}
                    value={fx.cardSponsorTag}
                    onChange={(e) => updateFx('cardSponsorTag', e.target.value)}
                    placeholder="e.g. NOVA ESPORTS"
                    maxLength={32}
                  />
                </TacticalField>
              </div>
            )}
          </div>
        )}
      </FloatingWindow>
    </div>
  );

  return (
    <div className="flex-1 min-h-0 h-full flex flex-col gap-2.5 overflow-hidden">
      {/* Top Broadcast Deck Studio Command Bar (mirrors Map Builder top toolbar) */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0 pr-1 border-r border-[var(--spa-border-dim)]">
            <Palette className="size-4 text-[var(--spa-cyan)] shrink-0" />
            <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)]">
              Cosmetic Kit Studio
            </span>
          </div>

          <div className="w-[240px] min-w-[180px]">
            <TacticalSelect
              size="sm"
              searchable
              accent="cyan"
              ariaLabel="Bound Cosmetic Kit"
              placeholder="Select bound kit..."
              searchPlaceholder="Filter kits..."
              disabled={busy || savingKit}
              value={draftKit ? (draftKit.id > 0 ? String(draftKit.id) : '__draft__') : '0'}
              options={kitSelectOptions}
              onValueChange={(val) => {
                if (val === '__draft__') return;
                const id = Number(val);
                if (id === 0) {
                  onBindExistingKit(null);
                } else {
                  const found = allKits.find((k) => k.id === id) ?? null;
                  onBindExistingKit(found ? { ...found } : null);
                  if (found) setConfigOpen(true);
                }
              }}
            />
          </div>

          <DeckButton
            size="sm"
            variant="cyan"
            disabled={busy || savingKit}
            onClick={() => {
              onChangeDraft(createDefaultCosmeticKitDraft(pilot));
              setConfigOpen(true);
            }}
          >
            <Plus className="size-3" />
            <span>New Draft</span>
          </DeckButton>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="w-[170px]">
            <TacticalSelect
              size="sm"
              searchable
              accent="amber"
              ariaLabel="Preview Ship Hull"
              placeholder="Preview hull..."
              searchPlaceholder="Filter hulls..."
              value={effectiveUnit}
              options={previewUnitOptions}
              onValueChange={setPreviewUnit}
            />
          </div>

          <DeckButton
            size="sm"
            variant="secondary"
            onClick={() => setShieldImpactSeq((n) => n + 1)}
          >
            <Zap className="size-3 text-sky-300" />
            <span>Shield Ripple</span>
          </DeckButton>

          <DeckButton
            size="sm"
            variant="secondary"
            onClick={() => setExplosionSeq((n) => n + 1)}
          >
            <Flame className="size-3 text-orange-300" />
            <span>Test Death FX</span>
          </DeckButton>

          <DeckButton
            size="sm"
            variant="cyan"
            active={configOpen}
            onClick={() => setConfigOpen((o) => !o)}
          >
            <SlidersHorizontal className="size-3" />
            <span>{configOpen ? 'Hide Config' : 'Kit Configurator'}</span>
          </DeckButton>
        </div>
      </div>

      {/* Full-Bounds Zero-Scroll WebGL2 Ship Stage */}
      <div className="relative flex-1 min-h-0 w-full border-2 border-[var(--spa-border-dim)] bg-[#060b16] overflow-hidden">
        {stageReady ? (
          <UnitWebGLInspect
            unitType={effectiveUnit}
            unitDisplayName={`${formatUnitClassName(effectiveUnit)} · ${draftKit?.displayName || 'Default'}`}
            cosmeticKit={draftKit}
            factionHex={selectedTeamNation?.accentColor || faction?.accentColor || '#22d3ee'}
            factionSymbolKey={selectedTeamNation?.symbolAssetKey || faction?.symbolAssetKey || ''}
            shieldImpactTrigger={shieldImpactSeq}
            explosionTrigger={explosionSeq}
            defaultShowProjectileTest
            className="w-full h-full border-0 rounded-none"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
            Initializing Hangar Stage...
          </div>
        )}
      </div>

      {/* Full-Viewport Portaled FloatingWindow (draggable anywhere over the entire window) */}
      {typeof document !== 'undefined' ? createPortal(floatingConfigurator, document.body) : null}
    </div>
  );
};
