// src/components/admin/cosmeticKitStudio/PilotCosmeticKitStudio.tsx
// Toonami Broadcast Deck authoring studio inside Pilot Kit Creator for Pilot-Bound Signature Cosmetic Kits:
//   - Models the Map Builder: full-bleed interactive WebGL2 Hangar viewport with the shared moveable
//     FloatingWindow ("Kit Configurator") + a permanently docked 4-Layer PilotCollectorCard rail.
//   - 100% parity with src/components/admin/ui primitives.
//   - Direct save/create/update/unlink/deactivate via /api/admin/arena/sp/cosmetics/kits + thumbnail cache invalidation.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Download, Palette, Plus, Save, Unlink } from 'lucide-react';
import type { PilotProfile, PilotRank } from '../../../services/pilotAdminService';
import {
  type LoreNation,
  type SPACosmeticKit,
  cloneAdminSPACosmeticKitToDraft,
  createAdminSPACosmeticKit,
  deactivateAdminSPACosmeticKit,
  deleteAdminSPACosmeticKit,
  fetchAdminSPACosmeticKits,
  fetchSPALoreAI,
  publishAdminSPACosmeticKit,
  setAdminSPACosmeticKitSandboxActive,
  updateAdminSPACosmeticKit,
} from '../../../services/spaService';
import {
  type SPACosmeticKitExtendedFX,
  normalizeSPACosmeticKitExtendedFX,
} from '../../../renderer/webgl2/cosmeticKitLut';
import { invalidateSkinnedThumbnailCache } from '../../../renderer/webgl2/shipThumbnailBaker';
import { UNIT_ASSET_FILENAMES } from '../../../renderer/spriteRegistry';
import { formatUnitClassName } from '../../../utils/unitFormatting';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { Badge } from '@/components/ui/badge';
import { FloatingWindow } from '../../common/FloatingWindow';
import { UnitWebGLInspect } from '@/components/common/unitInspect';
import {
  DeckButton,
  DeckIconButton,
  DraftActionBar,
  InlineConfirmArm,
  type LaneScope,
  LaneScopeBar,
  type LaneSortBy,
  TacticalSegmentedControl,
  type TacticalSelectOption,
  useDevAuthors,
} from '@/components/admin/ui';
import {
  type ColorHarmonyMode,
  type PatternCategoryKey,
  STARTER_KIT_ARCHETYPES,
  buildHarmonyPatch,
  getPatternCatalogEntry,
  parseCosmeticKitJson,
  serializeCosmeticKitJson,
} from '@/constants/cosmeticKitPresets';
import {
  STUDIO_TAB_OPTIONS,
  type StudioTab,
  createDefaultCosmeticKitDraft,
} from './cosmeticStudioUtils';
import { KitStudioToolbar } from './KitStudioToolbar';
import { KitIdentityTab } from './tabs/KitIdentityTab';
import { KitHullTab } from './tabs/KitHullTab';
import { KitShieldTab } from './tabs/KitShieldTab';
import { KitTrailTab } from './tabs/KitTrailTab';
import { KitCombatFxTab } from './tabs/KitCombatFxTab';
import { KitCardTab } from './tabs/KitCardTab';

export interface PilotCosmeticKitStudioProps {
  pilot: PilotProfile;
  rank?: PilotRank;
  faction?: LoreNation | null;
  factions?: readonly LoreNation[];
  allKits: readonly SPACosmeticKit[];
  draftKit: SPACosmeticKit | null;
  busy?: boolean;
  isAdmin?: boolean;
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
  isAdmin = true,
  onChangeDraft,
  onBindExistingKit,
  onCatalogUpdated,
  onStatus,
}) => {
  const viewportBoundsRef = useRef<HTMLDivElement | null>(null);

  const [kitLaneScope, setKitLaneScope] = useState<LaneScope>(isAdmin ? 'live' : 'drafts');
  const [kitAuthorFilter, setKitAuthorFilter] = useState<number | null>(null);
  const [kitSortBy, setKitSortBy] = useState<LaneSortBy>('updated_desc');
  const [scopedKits, setScopedKits] = useState<SPACosmeticKit[] | null>(null);
  const devAuthors = useDevAuthors(isAdmin);
  const kitScopeQuery = useMemo(
    () => ({ scope: kitLaneScope, authorId: isAdmin ? kitAuthorFilter : null, sortBy: kitSortBy }),
    [kitLaneScope, isAdmin, kitAuthorFilter, kitSortBy]
  );

  const refreshScopedKits = useCallback(async () => {
    try {
      const res = await fetchAdminSPACosmeticKits(kitScopeQuery);
      setScopedKits(res.kits);
    } catch {
      // keep existing list
    }
  }, [kitScopeQuery]);

  useEffect(() => {
    void refreshScopedKits();
  }, [refreshScopedKits]);

  const effectiveKits = scopedKits ?? allKits;
  const isReadOnlyLiveKit = Boolean(
    !isAdmin && draftKit && draftKit.id > 0 && draftKit.isPublished !== false
  );

  const [savingKit, setSavingKit] = useState(false);
  const [stageReady, setStageReady] = useState(false);
  const [shieldImpactSeq, setShieldImpactSeq] = useState(0);
  const [explosionSeq, setExplosionSeq] = useState(0);
  const [fetchedNations, setFetchedNations] = useState<LoreNation[]>([]);
  const nations = factions && factions.length > 0 ? factions : fetchedNations;
  const [configOpen, setConfigOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<StudioTab>('hull');
  const [pendingPatternCategory, setPendingPatternCategory] =
    useState<PatternCategoryKey | null>(null);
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
    for (const k of effectiveKits) {
      base.push({
        value: String(k.id),
        label: k.displayName,
        colorDot: k.primaryHex || '#22d3ee',
        badge: k.isPublished === false ? (k.isSandboxActive ? 'SANDBOX' : 'DRAFT') : k.rarity.toUpperCase(),
        metaRight: `#${k.wireId}${k.authorUsername ? ` · @${k.authorUsername}` : k.teamFactionKey ? ` · ${k.teamFactionKey}` : ''}`,
        searchText: `${k.slug} ${k.teamFactionKey || ''} ${k.rarity} ${k.authorUsername || ''}`,
      });
    }
    return base;
  }, [effectiveKits, draftKit]);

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

  const handleSelectPattern = (patternType: number, patternKey: string) => {
    const base = draftKit ?? createDefaultCosmeticKitDraft(pilot);
    onChangeDraft({
      ...base,
      patternType,
      patternKey,
    });
  };

  const handlePatternCategorySynced = useCallback(() => {
    setPendingPatternCategory(null);
  }, []);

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
    setPendingPatternCategory(entry.category);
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
    if (!draftKit || !jsonValid || isReadOnlyLiveKit) return;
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
        isPublished: draftKit.id > 0 ? draftKit.isPublished : isAdmin && kitLaneScope === 'live',
        extendedFx: normalizeSPACosmeticKitExtendedFX(draftKit.extendedFx),
      };
      const res =
        payload.id > 0
          ? await updateAdminSPACosmeticKit(payload.id, payload, kitScopeQuery)
          : await createAdminSPACosmeticKit(payload, kitScopeQuery);
      invalidateSkinnedThumbnailCache();
      setScopedKits(res.kits);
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
    if (!draftKit || draftKit.id <= 0 || isReadOnlyLiveKit) return;
    setSavingKit(true);
    try {
      const res = await deleteAdminSPACosmeticKit(draftKit.id, false, kitScopeQuery);
      invalidateSkinnedThumbnailCache();
      setScopedKits(res.kits);
      onCatalogUpdated(res.kits, null);
      onStatus?.({
        kind: 'ok',
        text: `Deleted signature kit #${draftKit.id}.`,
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

  const handleCloneKitToDraft = async () => {
    if (!draftKit || draftKit.id <= 0) return;
    setSavingKit(true);
    try {
      const res = await cloneAdminSPACosmeticKitToDraft(draftKit.id, { scope: 'drafts' });
      setKitLaneScope('drafts');
      setScopedKits(res.kits);
      onCatalogUpdated(res.kits, res.kit);
      onStatus?.({ kind: 'ok', text: `Cloned kit into My Drafts ("${res.kit.displayName}").` });
    } catch (err) {
      onStatus?.({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingKit(false);
    }
  };

  const handleToggleKitSandbox = async (next: boolean) => {
    if (!draftKit || draftKit.id <= 0) return;
    setSavingKit(true);
    try {
      const res = await setAdminSPACosmeticKitSandboxActive(draftKit.id, next, kitScopeQuery);
      setScopedKits(res.kits);
      const updated = res.kits.find((k) => k.id === draftKit.id) ?? { ...draftKit, isSandboxActive: next };
      onChangeDraft(updated);
      onStatus?.({ kind: 'ok', text: next ? 'Kit active in Sandbox.' : 'Kit disabled in Sandbox.' });
    } catch (err) {
      onStatus?.({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingKit(false);
    }
  };

  const handlePublishKit = async () => {
    if (!draftKit || draftKit.id <= 0) return;
    setSavingKit(true);
    try {
      const res = await publishAdminSPACosmeticKit(draftKit.id);
      invalidateSkinnedThumbnailCache();
      await refreshScopedKits();
      onChangeDraft(res.kit);
      onStatus?.({ kind: 'ok', text: `Published kit "${res.kit.displayName}" to Live.` });
    } catch (err) {
      onStatus?.({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingKit(false);
    }
  };

  const handleUnpublishKit = async () => {
    if (!draftKit || draftKit.id <= 0) return;
    setSavingKit(true);
    try {
      await deactivateAdminSPACosmeticKit(draftKit.id);
      invalidateSkinnedThumbnailCache();
      await refreshScopedKits();
      onStatus?.({ kind: 'ok', text: `Deactivated kit #${draftKit.id} to Drafts.` });
    } catch (err) {
      onStatus?.({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingKit(false);
    }
  };

  const handleSelectKitValue = (val: string) => {
    if (val === '__draft__') return;
    const id = Number(val);
    if (id === 0) {
      onBindExistingKit(null);
    } else {
      const found = effectiveKits.find((k) => k.id === id) ?? allKits.find((k) => k.id === id) ?? null;
      onBindExistingKit(found ? { ...found } : null);
      if (found) setConfigOpen(true);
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
                  disabled={busy || savingKit || !jsonValid || isReadOnlyLiveKit}
                  onClick={() => void handleSaveKitDirect()}
                  className="flex-1"
                >
                  <Save className="size-3.5" />
                  <span>
                    {isReadOnlyLiveKit
                      ? 'Read-Only'
                      : savingKit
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
                {draftKit.id > 0 && !isReadOnlyLiveKit && (
                  <InlineConfirmArm
                    disabled={busy || savingKit}
                    busy={savingKit}
                    ariaLabel="Delete kit"
                    confirmPrompt="DELETE?"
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
            <LaneScopeBar
              compact
              scope={kitLaneScope}
              onScopeChange={setKitLaneScope}
              authorFilter={kitAuthorFilter}
              onAuthorFilterChange={setKitAuthorFilter}
              sortBy={kitSortBy}
              onSortChange={setKitSortBy}
              devAuthors={devAuthors}
              isAdmin={isAdmin}
            />
            {draftKit.id > 0 && (
              <DraftActionBar
                item={draftKit}
                isAdmin={isAdmin}
                busy={busy || savingKit}
                onCloneToDraft={() => void handleCloneKitToDraft()}
                onToggleSandbox={(next) => void handleToggleKitSandbox(next)}
                onPublish={isAdmin ? () => void handlePublishKit() : undefined}
                onDeactivate={isAdmin ? () => void handleUnpublishKit() : undefined}
              />
            )}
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

            {activeTab === 'kit' && (
              <KitIdentityTab
                draftKit={draftKit}
                fx={fx}
                updateField={updateField}
                updateFx={updateFx}
                nationSelectOptions={nationSelectOptions}
                selectedTeamNation={selectedTeamNation}
                teamCrestUrl={teamCrestUrl}
                jsonDrawerValue={jsonDrawerValue}
                onApplyArchetype={handleApplyArchetype}
                onApplyHarmony={handleApplyHarmony}
                onJsonDrawerChange={handleJsonDrawerChange}
                onJsonValidityChange={setJsonValid}
              />
            )}

            {activeTab === 'hull' && (
              <KitHullTab
                draftKit={draftKit}
                fx={fx}
                updateField={updateField}
                updateFx={updateFx}
                onSelectPattern={handleSelectPattern}
                syncedPatternCategory={pendingPatternCategory}
                onPatternCategorySynced={handlePatternCategorySynced}
              />
            )}

            {activeTab === 'shield' && (
              <KitShieldTab
                draftKit={draftKit}
                fx={fx}
                updateField={updateField}
                updateFx={updateFx}
              />
            )}

            {activeTab === 'trail' && (
              <KitTrailTab
                draftKit={draftKit}
                fx={fx}
                updateField={updateField}
                updateFx={updateFx}
              />
            )}

            {activeTab === 'combat' && (
              <KitCombatFxTab
                draftKit={draftKit}
                fx={fx}
                updateField={updateField}
                updateFx={updateFx}
              />
            )}

            {activeTab === 'card' && (
              <KitCardTab
                draftKit={draftKit}
                fx={fx}
                updateField={updateField}
                updateFx={updateFx}
              />
            )}
          </div>
        )}
      </FloatingWindow>
    </div>
  );

  return (
    <div className="flex-1 min-h-0 h-full flex flex-col gap-2.5 overflow-hidden">
      <KitStudioToolbar
        draftKit={draftKit}
        kitSelectOptions={kitSelectOptions}
        previewUnitOptions={previewUnitOptions}
        effectiveUnit={effectiveUnit}
        busy={busy}
        savingKit={savingKit}
        configOpen={configOpen}
        onSelectKitValue={handleSelectKitValue}
        onNewDraft={() => {
          onChangeDraft(createDefaultCosmeticKitDraft(pilot));
          setConfigOpen(true);
        }}
        onChangePreviewUnit={setPreviewUnit}
        onTriggerShieldImpact={() => setShieldImpactSeq((n) => n + 1)}
        onTriggerExplosion={() => setExplosionSeq((n) => n + 1)}
        onToggleConfig={() => setConfigOpen((o) => !o)}
      />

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
