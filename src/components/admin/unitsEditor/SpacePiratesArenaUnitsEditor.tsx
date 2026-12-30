// src/components/admin/unitsEditor/SpacePiratesArenaUnitsEditor.tsx
// Master-Detail Split Workbench Orchestrator for Space Pirate's Arena units (spa_unit_configs + all 64 extended_stats).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminConfirmDialog, WorkbenchCommitBar } from '@/components/admin/ui';
import { useWorkspaceDirty } from '../../../config/shellStore';
import {
  type CatalogDoctrine,
  fetchAdminPilotCatalog,
} from '../../../services/pilotAdminService';
import {
  type SPAResource,
  type SPAUnitConfig,
  type SPAUnitExtendedStats,
  adminDeleteSPAUnit,
  adminSaveSPAUnit,
  resolveArenaUnitSizePx,
} from '../../../services/spaService';
import { UNIT_ASSET_FILENAMES } from '../../../renderer/spriteRegistry';
import { formatUnitClassName, getUnitSpriteUrl } from '../../../utils/unitFormatting';
import { useConfigFieldHighlight, useVariableInfoStore } from '../../common/VariableInfoModal';
import { UnitSizeScaleModal } from './UnitSizeScaleModal';
import {
  NO_COMPARE_VALUE,
  UNIT_FIELD_TO_TAB,
  type FleetBenchmarks,
  type RosterFilter,
  type UnitSelectOpt,
  type UnitSubTab,
  buildNewUnitFromHullClass,
  computeUnitMetrics,
  getDefaultHullWeightClass,
  getDirtyFieldIds,
  mergeExtStats,
  unitExposesField,
} from './unitsEditorUtils';
import { UnitsRosterRail } from './UnitsRosterRail';
import { UnitTelemetryHeader } from './UnitTelemetryHeader';
import { UnitIdentityTab } from './tabs/UnitIdentityTab';
import { UnitVitalsTab } from './tabs/UnitVitalsTab';
import { UnitWeaponsTab } from './tabs/UnitWeaponsTab';
import { UnitFlightTab } from './tabs/UnitFlightTab';
import { UnitSensorsTab } from './tabs/UnitSensorsTab';
import { UnitLogisticsTab } from './tabs/UnitLogisticsTab';

export interface SpacePiratesArenaUnitsEditorProps {
  units: Record<string, SPAUnitConfig>;
  resources?: Record<string, SPAResource>;
  defaultArenaMapId?: number;
  /** Set true when an external modal covers this editor to pause Ctrl+S commit hotkeys */
  dialogOpen?: boolean;
  /** Optional host container visibility (e.g. Practice Pause Dialog) used to re-sync initialSelectedUnitClass on reopen without blocking Ctrl+S */
  panelOpen?: boolean;
  initialSelectedUnitClass?: string | null;
  onSelectedUnitClassChange?: (unitClass: string | null) => void;
  onDirtyCountChange?: (count: number) => void;
  onConfigChanged: () => Promise<void>;
  onOpenGameModes?: () => void;
}

export const SpacePiratesArenaUnitsEditor: React.FC<SpacePiratesArenaUnitsEditorProps> = ({
  units,
  resources,
  defaultArenaMapId = 0,
  dialogOpen = false,
  panelOpen,
  initialSelectedUnitClass = null,
  onSelectedUnitClassChange,
  onDirtyCountChange,
  onConfigChanged,
  onOpenGameModes,
}) => {
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [selectedUnitClass, setSelectedUnitClass] = useState<string | null>(() =>
    initialSelectedUnitClass && units[initialSelectedUnitClass]
      ? initialSelectedUnitClass
      : null
  );
  const [activeSubTab, setActiveSubTab] = useState<UnitSubTab>('identity');
  const [compareUnitClass, setCompareUnitClass] = useState<string>(NO_COMPARE_VALUE);
  const [drafts, setDrafts] = useState<Record<string, SPAUnitConfig>>({});
  const [sizeModalUnitClass, setSizeModalUnitClass] = useState<string | null>(null);
  const [pendingDeleteUnit, setPendingDeleteUnit] = useState<SPAUnitConfig | null>(null);
  const [invalidJsonMap, setInvalidJsonMap] = useState<Record<string, Record<string, boolean>>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rosterSearch, setRosterSearch] = useState<string>('');
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');
  const [droneFallbackDoctrines, setDroneFallbackDoctrines] = useState<CatalogDoctrine[]>([]);

  useEffect(() => {
    let active = true;
    fetchAdminPilotCatalog()
      .then((cat) => {
        if (!active) return;
        const baseLoops = (cat.doctrines || []).filter(
          (d) =>
            d.isEnabled &&
            d.brainLayer === 'base_loop' &&
            (d.isDroneFallback || d.isEnsignDefault)
        );
        setDroneFallbackDoctrines(baseLoops);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const droneFallbackOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string; meta?: string }> = [
      { value: '__default__', label: 'System Default (Ensign Base Loop)' },
    ];
    for (const d of droneFallbackDoctrines) {
      if (d.isEnsignDefault) continue;
      opts.push({
        value: d.slug,
        label: d.displayName,
        meta: `${d.targetPriority} · ${d.tacticalManeuver}`,
      });
    }
    return opts;
  }, [droneFallbackDoctrines]);

  const inspectorScrollRef = useRef<HTMLDivElement | null>(null);
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const selectedUnitClassRef = useRef(selectedUnitClass);
  selectedUnitClassRef.current = selectedUnitClass;

  const dirtyUnitCount = Object.keys(drafts).length;
  useWorkspaceDirty('units', dirtyUnitCount);
  useEffect(() => {
    onDirtyCountChange?.(dirtyUnitCount);
  }, [dirtyUnitCount, onDirtyCountChange]);

  useEffect(() => {
    return () => {
      onDirtyCountChange?.(0);
    };
  }, [onDirtyCountChange]);

  const handleJsonValidity = useCallback((fieldId: string, valid: boolean) => {
    const unitClass = selectedUnitClassRef.current;
    if (!unitClass) return;
    setInvalidJsonMap((prev) => {
      const unitErrors = prev[unitClass];
      if (valid) {
        if (!unitErrors || !(fieldId in unitErrors)) return prev;
        const nextUnitErrors = { ...unitErrors };
        delete nextUnitErrors[fieldId];
        const next = { ...prev };
        if (Object.keys(nextUnitErrors).length === 0) {
          delete next[unitClass];
        } else {
          next[unitClass] = nextUnitErrors;
        }
        return next;
      }
      if (unitErrors?.[fieldId] === true) return prev;
      return {
        ...prev,
        [unitClass]: { ...(unitErrors || {}), [fieldId]: true },
      };
    });
  }, []);

  const invalidJsonUnitClasses = useMemo(
    () =>
      Object.keys(invalidJsonMap).filter(
        (uc) => Object.keys(invalidJsonMap[uc] || {}).length > 0
      ),
    [invalidJsonMap]
  );
  const hasAnyInvalidJson = invalidJsonUnitClasses.length > 0;
  const activeUnitHasInvalidJson = Boolean(
    selectedUnitClass &&
      invalidJsonMap[selectedUnitClass] &&
      Object.keys(invalidJsonMap[selectedUnitClass]).length > 0
  );
  const otherUnitsInvalidJsonReason = useMemo(() => {
    if (!hasAnyInvalidJson || activeUnitHasInvalidJson) return null;
    const names = invalidJsonUnitClasses
      .map((uc) => units[uc]?.displayName || formatUnitClassName(uc))
      .join(', ');
    return `INVALID JSON ON ${names.toUpperCase()} — FIX TO SAVE ALL`;
  }, [hasAnyInvalidJson, activeUnitHasInvalidJson, invalidJsonUnitClasses, units]);

  const highlightedFieldId = useVariableInfoStore((s) => s.highlightedFieldId);
  const infoModalOpen = useVariableInfoStore((s) => s.open);
  const { highlightClass: isEnabledHighlightClass } = useConfigFieldHighlight('units.isEnabled');

  const unitList = useMemo(() => {
    return Object.values(units).sort((a, b) => {
      if (a.isBase !== b.isBase) return a.isBase ? 1 : -1;
      if (a.weightClass !== b.weightClass) return a.weightClass - b.weightClass;
      if (a.resourceCost !== b.resourceCost) return a.resourceCost - b.resourceCost;
      return a.unitClass.localeCompare(b.unitClass);
    });
  }, [units]);

  // Sync external initialSelectedUnitClass whenever it changes or the host panel reopens
  const effectivePanelOpen = panelOpen ?? dialogOpen;
  const lastInitialUnitRef = useRef<string | null>(null);
  const prevPanelOpenRef = useRef<boolean>(effectivePanelOpen);
  useEffect(() => {
    const justOpened = effectivePanelOpen && !prevPanelOpenRef.current;
    prevPanelOpenRef.current = effectivePanelOpen;
    if (!initialSelectedUnitClass) {
      lastInitialUnitRef.current = null;
      return;
    }
    if (
      units[initialSelectedUnitClass] &&
      (justOpened || initialSelectedUnitClass !== lastInitialUnitRef.current)
    ) {
      lastInitialUnitRef.current = initialSelectedUnitClass;
      setSelectedUnitClass(initialSelectedUnitClass);
      setRosterFilter('all');
      setRosterSearch('');
    }
  }, [initialSelectedUnitClass, effectivePanelOpen, units]);

  // Keep a valid unit selected whenever the roster loads or changes
  useEffect(() => {
    if (unitList.length === 0) {
      setSelectedUnitClass(null);
      return;
    }
    if (!selectedUnitClass || !units[selectedUnitClass]) {
      setSelectedUnitClass(unitList[0].unitClass);
    }
  }, [unitList, units, selectedUnitClass]);

  useEffect(() => {
    onSelectedUnitClassChange?.(selectedUnitClass);
  }, [selectedUnitClass, onSelectedUnitClassChange]);

  const filterCounts = useMemo(() => {
    let combat = 0;
    let harvesters = 0;
    let disabled = 0;
    for (const u of unitList) {
      if (u.isHarvester) harvesters++;
      else if (!u.isBase) combat++;
      if (!u.isEnabled) disabled++;
    }
    return { all: unitList.length, combat, harvesters, disabled };
  }, [unitList]);

  const filteredUnits = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return unitList.filter((u) => {
      if (rosterFilter === 'combat' && (u.isHarvester || u.isBase)) return false;
      if (rosterFilter === 'harvesters' && !u.isHarvester) return false;
      if (rosterFilter === 'disabled' && u.isEnabled) return false;
      if (!q) return true;
      const haystack = `${u.displayName} ${u.unitClass} ${u.roleTag} ${
        u.defaultBaseLoopSlug || ''
      }`.toLowerCase();
      return haystack.includes(q);
    });
  }, [unitList, rosterFilter, rosterSearch]);

  const firstNonBaseKey = useMemo(() => {
    return filteredUnits.find((u) => !u.isBase)?.unitClass ?? null;
  }, [filteredUnits]);

  // Fleet-wide ceiling benchmarks for the Live Combat Profile Index bars
  const fleetBenchmarks = useMemo<FleetBenchmarks>(() => {
    let maxDps = 100;
    let maxEhp = 1000;
    let maxMob = 100;
    let maxSns = 800;
    for (const u of unitList) {
      const m = computeUnitMetrics(drafts[u.unitClass] || u);
      if (m.burstDps > maxDps) maxDps = m.burstDps;
      if (!u.isBase && m.ehp > maxEhp) maxEhp = m.ehp;
      if (m.mobilityScore > maxMob) maxMob = m.mobilityScore;
      if (m.sensorScore > maxSns) maxSns = m.sensorScore;
    }
    return { maxDps, maxEhp, maxMob, maxSns };
  }, [unitList, drafts]);

  // Ctrl+K Search Navigation: select compatible unit, switch subsystem tab, scroll into view
  useEffect(() => {
    if (!highlightedFieldId || !highlightedFieldId.startsWith('units.') || infoModalOpen) return;

    if (highlightedFieldId === 'units.isEnabled') {
      if (!firstNonBaseKey) {
        setRosterFilter('all');
        setRosterSearch('');
      }
      let r1 = 0;
      let r2 = 0;
      r1 = window.requestAnimationFrame(() => {
        r2 = window.requestAnimationFrame(() => {
          const el = document.querySelector<HTMLElement>(
            `[data-config-field="${CSS.escape(highlightedFieldId)}"]`
          );
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      });
      return () => {
        window.cancelAnimationFrame(r1);
        window.cancelAnimationFrame(r2);
      };
    }

    const targetTab = UNIT_FIELD_TO_TAB[highlightedFieldId];
    if (targetTab) {
      setActiveSubTab(targetTab);
    }

    const currentSaved = selectedUnitClass ? units[selectedUnitClass] : undefined;
    const currentDraft = currentSaved
      ? draftsRef.current[currentSaved.unitClass] || currentSaved
      : undefined;

    if (!currentDraft || !unitExposesField(currentDraft, highlightedFieldId)) {
      const candidate =
        unitList.find((u) =>
          unitExposesField(draftsRef.current[u.unitClass] || u, highlightedFieldId)
        ) || unitList[0];
      if (candidate) {
        if (!filteredUnits.some((u) => u.unitClass === candidate.unitClass)) {
          setRosterFilter('all');
          setRosterSearch('');
        }
        setSelectedUnitClass(candidate.unitClass);
      }
    }

    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(
          `[data-config-field="${CSS.escape(highlightedFieldId)}"]`
        );
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [
    highlightedFieldId,
    infoModalOpen,
    selectedUnitClass,
    units,
    unitList,
    filteredUnits,
    firstNonBaseKey,
  ]);

  const templateOptions = useMemo<UnitSelectOpt[]>(() => {
    return Object.keys(UNIT_ASSET_FILENAMES)
      .sort()
      .map((key) => {
        const exists = Boolean(units[key]);
        const weight = units[key]?.weightClass || getDefaultHullWeightClass(key);
        return {
          value: key,
          label: formatUnitClassName(key),
          badge: `${weight}W`,
          meta: exists ? 'Added' : undefined,
        };
      });
  }, [units]);

  const activeTemplateKey = selectedTemplate || templateOptions[0]?.value || '';

  const getDraft = useCallback(
    (u: SPAUnitConfig): SPAUnitConfig => drafts[u.unitClass] || u,
    [drafts]
  );

  const patchDraft = useCallback((u: SPAUnitConfig, patch: Partial<SPAUnitConfig>) => {
    setDrafts((prev) => {
      const cur = prev[u.unitClass] || u;
      const next: SPAUnitConfig = { ...cur, ...patch };
      const dirty = getDirtyFieldIds(next, u);
      if (dirty.size === 0) {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      }
      return { ...prev, [u.unitClass]: next };
    });
    setStatusMsg(null);
  }, []);

  const patchExtDraft = useCallback(
    (u: SPAUnitConfig, extPatch: Partial<SPAUnitExtendedStats>) => {
      setDrafts((prev) => {
        const cur = prev[u.unitClass] || u;
        const next: SPAUnitConfig = {
          ...cur,
          extendedStats: {
            ...mergeExtStats(cur.extendedStats),
            ...extPatch,
          },
        };
        const dirty = getDirtyFieldIds(next, u);
        if (dirty.size === 0) {
          const copy = { ...prev };
          delete copy[u.unitClass];
          return copy;
        }
        return { ...prev, [u.unitClass]: next };
      });
      setStatusMsg(null);
    },
    []
  );

  const discardDraft = useCallback((unitClass: string) => {
    setDrafts((prev) => {
      if (!prev[unitClass]) return prev;
      const copy = { ...prev };
      delete copy[unitClass];
      return copy;
    });
    setInvalidJsonMap((prev) => {
      if (!(unitClass in prev)) return prev;
      const copy = { ...prev };
      delete copy[unitClass];
      return copy;
    });
    setStatusMsg('Discarded unsaved edits.');
  }, []);

  const handleAddUnit = async () => {
    if (!activeTemplateKey) return;
    if (units[activeTemplateKey]) {
      setRosterFilter('all');
      setRosterSearch('');
      setSelectedUnitClass(activeTemplateKey);
      setStatusMsg(`"${formatUnitClassName(activeTemplateKey)}" is already in the Arena roster.`);
      return;
    }

    const newUnit = buildNewUnitFromHullClass(activeTemplateKey);

    setBusyKey('add');
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminSaveSPAUnit(newUnit);
      await onConfigChanged();
      setRosterFilter('all');
      setRosterSearch('');
      setSelectedUnitClass(activeTemplateKey);
      setStatusMsg(`Added ${newUnit.displayName} (applies to new rooms).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add Arena unit');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleAvailable = async (u: SPAUnitConfig, nextEnabled: boolean) => {
    setBusyKey(u.unitClass);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updatedServerUnit: SPAUnitConfig = { ...u, isEnabled: nextEnabled };
      await adminSaveSPAUnit(updatedServerUnit);
      setDrafts((prev) => {
        const existingDraft = prev[u.unitClass];
        if (!existingDraft) return prev;
        const nextDraft: SPAUnitConfig = { ...existingDraft, isEnabled: nextEnabled };
        if (getDirtyFieldIds(nextDraft, updatedServerUnit).size === 0) {
          const copy = { ...prev };
          delete copy[u.unitClass];
          return copy;
        }
        return { ...prev, [u.unitClass]: nextDraft };
      });
      await onConfigChanged();
      setStatusMsg(
        `${u.displayName || formatUnitClassName(u.unitClass)} ${
          nextEnabled ? 'enabled' : 'disabled'
        } (new rooms).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle unit');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveUnit = useCallback(
    async (u: SPAUnitConfig) => {
      if (invalidJsonMap[u.unitClass] && Object.keys(invalidJsonMap[u.unitClass]).length > 0) {
        return;
      }
      const cur = draftsRef.current[u.unitClass] || u;
      setBusyKey(u.unitClass);
      setErrorMsg(null);
      setStatusMsg(null);
      try {
        await adminSaveSPAUnit(cur);
        setDrafts((prev) => {
          const copy = { ...prev };
          delete copy[u.unitClass];
          return copy;
        });
        setInvalidJsonMap((prev) => {
          if (!(u.unitClass in prev)) return prev;
          const copy = { ...prev };
          delete copy[u.unitClass];
          return copy;
        });
        await onConfigChanged();
        setStatusMsg(`Saved ${cur.displayName || formatUnitClassName(cur.unitClass)} (new rooms).`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to save unit');
      } finally {
        setBusyKey(null);
      }
    },
    [onConfigChanged, invalidJsonMap]
  );

  const handleSaveAllUnits = useCallback(async () => {
    if (hasAnyInvalidJson) return;
    const dirtyEntries = Object.values(draftsRef.current);
    if (dirtyEntries.length === 0) return;
    setBusyKey('__all__');
    setErrorMsg(null);
    setStatusMsg(null);
    let savedCount = 0;
    try {
      for (const cur of dirtyEntries) {
        await adminSaveSPAUnit(cur);
        savedCount++;
        setDrafts((prev) => {
          const copy = { ...prev };
          delete copy[cur.unitClass];
          return copy;
        });
        setInvalidJsonMap((prev) => {
          if (!(cur.unitClass in prev)) return prev;
          const copy = { ...prev };
          delete copy[cur.unitClass];
          return copy;
        });
      }
      await onConfigChanged();
      setStatusMsg(`Saved ${savedCount} modified hull(s) to PostgreSQL.`);
    } catch (err) {
      if (savedCount > 0) {
        await onConfigChanged().catch(() => {});
      }
      const detail = err instanceof Error ? err.message : 'Failed to save all units';
      setErrorMsg(
        savedCount > 0 ? `${detail} (${savedCount}/${dirtyEntries.length} saved)` : detail
      );
    } finally {
      setBusyKey(null);
    }
  }, [onConfigChanged, hasAnyInvalidJson]);

  const handleConfirmDeleteUnit = async () => {
    const u = pendingDeleteUnit;
    if (!u || u.isBase) return;
    setBusyKey(u.unitClass);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminDeleteSPAUnit(u.unitClass);
      setPendingDeleteUnit(null);
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      });
      setInvalidJsonMap((prev) => {
        if (!(u.unitClass in prev)) return prev;
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      });
      if (compareUnitClass === u.unitClass) {
        setCompareUnitClass(NO_COMPARE_VALUE);
      }
      await onConfigChanged();
      setStatusMsg(`Removed ${u.displayName || formatUnitClassName(u.unitClass)}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove unit');
    } finally {
      setBusyKey(null);
    }
  };

  const selectedUnit = selectedUnitClass ? units[selectedUnitClass] ?? null : null;
  const activeDraft = selectedUnit ? getDraft(selectedUnit) : null;
  const activeExt = activeDraft ? mergeExtStats(activeDraft.extendedStats) : null;
  const savedExt = selectedUnit ? mergeExtStats(selectedUnit.extendedStats) : null;

  const activeDirtyFields = useMemo(() => {
    if (!selectedUnit || !activeDraft) return new Set<string>();
    return getDirtyFieldIds(activeDraft, selectedUnit);
  }, [selectedUnit, activeDraft]);

  const dirtyTabs = useMemo(() => {
    const tabs = new Set<UnitSubTab>();
    for (const fid of activeDirtyFields) {
      const tab = UNIT_FIELD_TO_TAB[fid];
      if (tab) tabs.add(tab);
    }
    return tabs;
  }, [activeDirtyFields]);

  const activeIsBusy = Boolean(
    busyKey === '__all__' || (selectedUnit && busyKey === selectedUnit.unitClass)
  );

  const compareOptions = useMemo<UnitSelectOpt[]>(() => {
    const opts: UnitSelectOpt[] = [{ value: NO_COMPARE_VALUE, label: 'None', dotColor: '#64748b' }];
    for (const u of unitList) {
      if (selectedUnit && u.unitClass === selectedUnit.unitClass) continue;
      opts.push({
        value: u.unitClass,
        label: u.displayName || formatUnitClassName(u.unitClass),
        badge: `${u.weightClass}W`,
        dotColor: u.isBase ? '#fbbf24' : u.isHarvester ? '#34d399' : '#38bdf8',
      });
    }
    return opts;
  }, [unitList, selectedUnit]);

  const compareUnit =
    compareUnitClass !== NO_COMPARE_VALUE &&
    selectedUnit &&
    compareUnitClass !== selectedUnit.unitClass &&
    units[compareUnitClass]
      ? getDraft(units[compareUnitClass])
      : null;

  const activeMetrics = useMemo(
    () => (activeDraft ? computeUnitMetrics(activeDraft) : null),
    [activeDraft]
  );
  const compareMetrics = useMemo(
    () => (compareUnit ? computeUnitMetrics(compareUnit) : null),
    [compareUnit]
  );

  const activeResolvedPx = activeDraft
    ? resolveArenaUnitSizePx(
        activeDraft.unitClass,
        activeDraft.unitSizePx,
        activeDraft.isBase,
        activeDraft.weightClass
      )
    : 56;
  const savedResolvedPx = selectedUnit
    ? resolveArenaUnitSizePx(
        selectedUnit.unitClass,
        selectedUnit.unitSizePx,
        selectedUnit.isBase,
        selectedUnit.weightClass
      )
    : 56;

  const activeSprite = selectedUnit ? getUnitSpriteUrl(selectedUnit.unitClass) : null;

  return (
    <div className="flex-1 min-h-0 h-full w-full flex overflow-hidden bg-[var(--spa-bg-obsidian)]">
      {/* LEFT RAIL — ROSTER SIDEBAR */}
      <UnitsRosterRail
        unitCount={unitList.length}
        filteredUnits={filteredUnits}
        selectedUnitClass={selectedUnitClass}
        firstNonBaseKey={firstNonBaseKey}
        activeTemplateKey={activeTemplateKey}
        templateOptions={templateOptions}
        rosterSearch={rosterSearch}
        rosterFilter={rosterFilter}
        filterCounts={filterCounts}
        drafts={drafts}
        busyKey={busyKey}
        isEnabledHighlightClass={isEnabledHighlightClass}
        onSelectTemplate={setSelectedTemplate}
        onAddUnit={() => void handleAddUnit()}
        onRosterSearchChange={setRosterSearch}
        onRosterFilterChange={setRosterFilter}
        onSelectUnit={setSelectedUnitClass}
        onToggleAvailable={(u, checked) => void handleToggleAvailable(u, checked)}
        onRequestDeleteUnit={setPendingDeleteUnit}
      />

      {/* RIGHT PANE — UNIFIED UNIT INSPECTOR */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[var(--spa-bg-obsidian)]">
        {!selectedUnit || !activeDraft || !activeExt || !savedExt || !activeMetrics ? (
          <div className="flex-1 flex items-center justify-center font-mono text-xs text-[var(--spa-text-muted)]">
            Select a hull from the roster sidebar to inspect and tune its subsystems.
          </div>
        ) : (
          <>
            <UnitTelemetryHeader
              selectedUnit={selectedUnit}
              activeDraft={activeDraft}
              activeSprite={activeSprite}
              activeResolvedPx={activeResolvedPx}
              activeDirtyCount={activeDirtyFields.size}
              activeMetrics={activeMetrics}
              compareUnit={compareUnit}
              compareMetrics={compareMetrics}
              compareOptions={compareOptions}
              activeSubTab={activeSubTab}
              dirtyTabs={dirtyTabs}
              onOpenSizeModal={() => setSizeModalUnitClass(selectedUnit.unitClass)}
              onCompareUnitChange={setCompareUnitClass}
              onSelectSubTab={(tab) => {
                setActiveSubTab(tab);
                inspectorScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
              }}
            />

            {/* SCROLLABLE SUBSYSTEM BODY */}
            <div ref={inspectorScrollRef} className="flex-1 min-h-0 overflow-y-auto p-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                {activeSubTab === 'identity' && (
                  <UnitIdentityTab
                    selectedUnit={selectedUnit}
                    activeDraft={activeDraft}
                    activeExt={activeExt}
                    savedExt={savedExt}
                    patchDraft={patchDraft}
                    patchExtDraft={patchExtDraft}
                    activeResolvedPx={activeResolvedPx}
                    savedResolvedPx={savedResolvedPx}
                    droneFallbackOptions={droneFallbackOptions}
                    activeMetrics={activeMetrics}
                    fleetBenchmarks={fleetBenchmarks}
                    onOpenSizeModal={() => setSizeModalUnitClass(selectedUnit.unitClass)}
                  />
                )}

                {activeSubTab === 'vitals' && (
                  <UnitVitalsTab
                    selectedUnit={selectedUnit}
                    activeDraft={activeDraft}
                    activeExt={activeExt}
                    savedExt={savedExt}
                    patchDraft={patchDraft}
                    patchExtDraft={patchExtDraft}
                    onOpenGameModes={onOpenGameModes}
                  />
                )}

                {activeSubTab === 'weapons' && (
                  <UnitWeaponsTab
                    selectedUnit={selectedUnit}
                    activeDraft={activeDraft}
                    activeExt={activeExt}
                    savedExt={savedExt}
                    patchDraft={patchDraft}
                    patchExtDraft={patchExtDraft}
                  />
                )}

                {activeSubTab === 'flight' && (
                  <UnitFlightTab
                    selectedUnit={selectedUnit}
                    activeDraft={activeDraft}
                    activeExt={activeExt}
                    savedExt={savedExt}
                    patchDraft={patchDraft}
                    patchExtDraft={patchExtDraft}
                  />
                )}

                {activeSubTab === 'sensors' && (
                  <UnitSensorsTab
                    selectedUnit={selectedUnit}
                    activeDraft={activeDraft}
                    activeExt={activeExt}
                    savedExt={savedExt}
                    patchDraft={patchDraft}
                    patchExtDraft={patchExtDraft}
                  />
                )}

                {activeSubTab === 'logistics' && (
                  <UnitLogisticsTab
                    selectedUnit={selectedUnit}
                    activeDraft={activeDraft}
                    activeExt={activeExt}
                    savedExt={savedExt}
                    patchDraft={patchDraft}
                    patchExtDraft={patchExtDraft}
                    onJsonValidity={handleJsonValidity}
                  />
                )}
              </div>
            </div>

            {/* Bottom Chyron Commit Bar (with Save All + JSON validity lock + unified toast) */}
            <WorkbenchCommitBar
              dirtyCount={activeDirtyFields.size}
              saving={activeIsBusy}
              hasInvalidJson={hasAnyInvalidJson}
              invalidReason={otherUnitsInvalidJsonReason}
              statusMessage={statusMsg}
              errorMessage={errorMsg}
              onDismissToast={() => {
                setStatusMsg(null);
                setErrorMsg(null);
              }}
              onDiscard={() => discardDraft(selectedUnit.unitClass)}
              onCommit={() => void handleSaveUnit(selectedUnit)}
              saveAllCount={dirtyUnitCount}
              onSaveAll={() => void handleSaveAllUnits()}
              alwaysVisible
              hotkeysDisabled={
                dialogOpen ||
                Boolean(sizeModalUnitClass) ||
                infoModalOpen ||
                pendingDeleteUnit !== null
              }
            />
          </>
        )}
      </div>

      {/* Tier 2 Roster Unit Delete Confirmation */}
      <AdminConfirmDialog
        open={pendingDeleteUnit !== null}
        title="Remove Hull From Arena Roster"
        description={
          pendingDeleteUnit
            ? `Permanently remove "${
                pendingDeleteUnit.displayName || formatUnitClassName(pendingDeleteUnit.unitClass)
              }" from the SPA Arena unit catalog in PostgreSQL?`
            : ''
        }
        accent="danger"
        confirmLabel="Remove Hull"
        busy={Boolean(pendingDeleteUnit && busyKey === pendingDeleteUnit.unitClass)}
        impactItems={
          pendingDeleteUnit
            ? [
                { label: 'Unit Class', value: pendingDeleteUnit.unitClass, tone: 'danger' },
                { label: 'Weight Class', value: `${pendingDeleteUnit.weightClass}W` },
                { label: 'Resource Cost', value: `${pendingDeleteUnit.resourceCost}` },
                {
                  label: 'Active In Rooms',
                  value: pendingDeleteUnit.isEnabled ? 'YES (ENABLED)' : 'DISABLED',
                  tone: pendingDeleteUnit.isEnabled ? 'amber' : 'default',
                },
              ]
            : undefined
        }
        onCancel={() => setPendingDeleteUnit(null)}
        onConfirm={() => void handleConfirmDeleteUnit()}
      />

      {/* Map Scale Ratio Modal */}
      <UnitSizeScaleModal
        open={Boolean(sizeModalUnitClass && units[sizeModalUnitClass])}
        unit={
          sizeModalUnitClass && units[sizeModalUnitClass]
            ? getDraft(units[sizeModalUnitClass])
            : null
        }
        allUnits={units}
        resources={resources}
        defaultArenaMapId={defaultArenaMapId}
        saving={Boolean(sizeModalUnitClass && busyKey === sizeModalUnitClass)}
        onClose={() => setSizeModalUnitClass(null)}
        onApply={(nextPx) => {
          if (!sizeModalUnitClass || !units[sizeModalUnitClass]) return;
          patchDraft(units[sizeModalUnitClass], { unitSizePx: nextPx });
        }}
        onApplyAndSave={async (nextPx) => {
          if (!sizeModalUnitClass || !units[sizeModalUnitClass]) return false;
          const baseUnit = units[sizeModalUnitClass];
          if (
            invalidJsonMap[baseUnit.unitClass] &&
            Object.keys(invalidJsonMap[baseUnit.unitClass]).length > 0
          ) {
            const msg = 'Fix invalid JSON on Logistics tab before saving.';
            setErrorMsg(msg);
            throw new Error(msg);
          }
          const nextUnit: SPAUnitConfig = { ...getDraft(baseUnit), unitSizePx: nextPx };
          setBusyKey(baseUnit.unitClass);
          setErrorMsg(null);
          setStatusMsg(null);
          try {
            await adminSaveSPAUnit(nextUnit);
            setDrafts((prev) => {
              const copy = { ...prev };
              delete copy[baseUnit.unitClass];
              return copy;
            });
            setInvalidJsonMap((prev) => {
              if (!(baseUnit.unitClass in prev)) return prev;
              const copy = { ...prev };
              delete copy[baseUnit.unitClass];
              return copy;
            });
            await onConfigChanged();
            setStatusMsg(
              `Saved ${nextUnit.displayName || formatUnitClassName(baseUnit.unitClass)} size (${Math.round(nextPx)}px, new rooms).`
            );
            return true;
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Failed to save unit size';
            setErrorMsg(msg);
            throw new Error(msg);
          } finally {
            setBusyKey(null);
          }
        }}
      />
    </div>
  );
};
