// src/components/mapBuilder/blueprints/BlueprintStudioView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useNavigationGuard } from '../../../config/shellStore';
import { SPAResource, fetchSPAConfig } from '../../../services/spaService';
import { isHouseAdminRole, type PlayerSession } from '../../../services/walletService';
import { useCommsUiStore } from '../../../stores/useCommsUiStore';
import { useClientSettingsUiStore } from '../../common/ClientSettingsSidebar';
import {
  EnvBlueprint,
  EnvComponentKind,
  EnvComponentSpec,
  EnvObjectType,
  OrbitingChildSpec,
  cloneEnvBlueprintToDraft,
  computeEnvBoundingRadius,
  createBlankBlueprint,
  deleteEnvBlueprint,
  fetchEnvBlueprints,
  saveEnvBlueprint,
  setEnvBlueprintSandboxActive,
  setEnvBlueprintUniversal,
} from '../../../services/envService';
import {
  type LaneScope,
  type LaneSortBy,
  useDevAuthors,
} from '../../shared/deckUi';
import { ConfirmDeleteDialog } from '../shared/ConfirmDeleteDialog';
import { type CanvasToolMode } from '../shared/editorHotkeys';
import { useUndoStack } from '../shared/useUndoStack';
import { BlueprintCanvas } from './canvas';
import { BlueprintLibraryModal } from './BlueprintLibraryModal';
import { ComponentsModal } from './ComponentsModal';
import { MapObjectPropertiesModal } from './MapObjectPropertiesModal';
import {
  createComponentByKind,
  defaultPlacementKindForArchetype,
  findNextSpawnOffset,
} from './componentMeta';

export interface BlueprintStudioViewProps {
  player: PlayerSession;
  onBack?: () => void;
  embedded?: boolean;
  onBlueprintsChanged?: () => void;
}

type FloatingWindowKey = 'properties' | 'components' | 'moons';

interface BlueprintGeometryState {
  components: EnvComponentSpec[];
  orbitingChildren: OrbitingChildSpec[];
}

const ALL_EDITABLE_TYPES: EnvObjectType[] = [
  'asteroid_cluster',
  'asteroid_belt',
  'mineral_planetoid',
  'major_world',
  'gas_giant',
  'nebula_field',
  'singularity_rift',
  'moon',
  'comet',
];

const DEFAULT_BLANK_NAMES = new Set<string>(
  ALL_EDITABLE_TYPES.map((t) => createBlankBlueprint(t).name)
);

const MAX_OFFSET = 2400;

function cloneBlueprint(bp: EnvBlueprint): EnvBlueprint {
  return {
    ...bp,
    components: bp.components.map((c) => ({ ...c })),
    orbitingChildren: bp.orbitingChildren.map((ch) => ({ ...ch })),
    physicsProfile: {
      ...bp.physicsProfile,
      immune_unit_classes: [...(bp.physicsProfile.immune_unit_classes || [])],
    },
    motionProfile: { ...bp.motionProfile },
  };
}

function createEmptyDraft(objectType: EnvObjectType = 'asteroid_cluster'): EnvBlueprint {
  const fresh = createBlankBlueprint(objectType);
  return {
    ...fresh,
    components: [],
    boundingRadius: computeEnvBoundingRadius({ components: [], orbitingChildren: [] }),
  };
}

export const BlueprintStudioView: React.FC<BlueprintStudioViewProps> = ({
  player,
  embedded = false,
  onBlueprintsChanged,
}) => {
  const isAdmin = isHouseAdminRole(player.role);
  const [laneScope, setLaneScope] = useState<LaneScope>(isAdmin ? 'live' : 'drafts');
  const [authorFilter, setAuthorFilter] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<LaneSortBy>('updated_desc');
  const devAuthors = useDevAuthors(isAdmin);
  const scopeQuery = useMemo(
    () => ({ scope: laneScope, authorId: isAdmin ? authorFilter : player.id, sortBy }),
    [laneScope, isAdmin, authorFilter, player.id, sortBy]
  );
  const commsModalOpen = useCommsUiStore((s) => s.modalOpen);
  const clientSettingsOpen = useClientSettingsUiStore((s) => s.open);
  const boundsRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef<boolean>(true);
  const librarySeqRef = useRef<number>(0);
  const draftVersionRef = useRef<number>(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [blueprints, setBlueprints] = useState<EnvBlueprint[]>([]);
  const [resources, setResources] = useState<Record<string, SPAResource>>({});

  // Open directly into an empty live blueprint draft on the canvas
  const [draft, setDraft] = useState<EnvBlueprint | null>(() =>
    createEmptyDraft('asteroid_cluster')
  );
  const geometryHistory = useUndoStack<BlueprintGeometryState>(
    { components: [], orbitingChildren: [] },
    50
  );
  const [viewResetKey, setViewResetKey] = useState<number>(0);
  const [toolMode, setToolMode] = useState<CanvasToolMode>('place');
  const [snapGrid, setSnapGrid] = useState<number>(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [placementKind, setPlacementKind] = useState<EnvComponentKind>(
    defaultPlacementKindForArchetype('asteroid_cluster')
  );

  const [libraryModalOpen, setLibraryModalOpen] = useState<boolean>(false);
  const [pendingDeleteBlueprint, setPendingDeleteBlueprint] = useState<EnvBlueprint | null>(null);

  // Both Map Object Properties and Components are open by default
  const [propertiesOpen, setPropertiesOpen] = useState<boolean>(true);
  const [componentsModalOpen, setComponentsModalOpen] = useState<boolean>(true);
  const [moonsModalOpen, setMoonsModalOpen] = useState<boolean>(false);
  const [windowOrder, setWindowOrder] = useState<FloatingWindowKey[]>([
    'moons',
    'properties',
    'components',
  ]);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeDraft = useMemo<EnvBlueprint | null>(() => {
    if (!draft) return null;
    const merged: EnvBlueprint = {
      ...draft,
      components: geometryHistory.state.components,
      orbitingChildren: geometryHistory.state.orbitingChildren,
    };
    return {
      ...merged,
      boundingRadius: computeEnvBoundingRadius(merged, blueprints),
    };
  }, [draft, geometryHistory.state, blueprints]);

  useEffect(() => {
    const count = geometryHistory.state.components.length;
    if (selectedIndex !== null && selectedIndex >= count) {
      setSelectedIndex(count > 0 ? count - 1 : null);
    }
  }, [selectedIndex, geometryHistory.state.components.length]);

  useNavigationGuard('blueprint-studio', () =>
    dirty ? `You have unsaved Object Blueprint changes${activeDraft?.name ? ` ("${activeDraft.name}")` : ''}.` : null
  );

  const bringToFront = useCallback((key: FloatingWindowKey) => {
    setWindowOrder((prev) => {
      if (prev[prev.length - 1] === key) return prev;
      return [...prev.filter((k) => k !== key), key];
    });
  }, []);

  const zIndexFor = (key: FloatingWindowKey): number => 25 + windowOrder.indexOf(key);

  const loadLibrary = useCallback(async (syncDraftId?: number, expectedDraftVersion?: number) => {
    const seq = ++librarySeqRef.current;
    setLoading(true);
    setErrorMessage(null);
    try {
      const [spaCfg, bpList] = await Promise.all([
        fetchSPAConfig(true).catch(() => null),
        fetchEnvBlueprints(false, scopeQuery),
      ]);
      if (!mountedRef.current || librarySeqRef.current !== seq) return;
      if (spaCfg?.resources) {
        setResources(spaCfg.resources);
      }
      setBlueprints(bpList);

      if (
        syncDraftId !== undefined &&
        (expectedDraftVersion === undefined || draftVersionRef.current === expectedDraftVersion)
      ) {
        const saved = bpList.find((b) => b.blueprintId === syncDraftId);
        if (saved) {
          setDraft((prev) => {
            const cloned = cloneBlueprint(saved);
            if (!prev) return cloned;
            return {
              ...prev,
              blueprintId: cloned.blueprintId,
              isUniversal: cloned.isUniversal,
              ownerPlayerId: cloned.ownerPlayerId,
              ownerUsername: cloned.ownerUsername,
              isEnabled: cloned.isEnabled,
              boundingRadius: cloned.boundingRadius,
            };
          });
          setDirty(false);
        }
      }
    } catch (err) {
      if (!mountedRef.current || librarySeqRef.current !== seq) return;
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load blueprints');
    } finally {
      if (mountedRef.current && librarySeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [isAdmin, scopeQuery]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  useEffect(() => {
    const onConfigUpdated = () => {
      void fetchSPAConfig(true)
        .then((cfg) => {
          if (mountedRef.current && cfg?.resources) setResources(cfg.resources);
        })
        .catch(() => undefined);
    };
    window.addEventListener('spa:config-updated', onConfigUpdated);
    return () => window.removeEventListener('spa:config-updated', onConfigUpdated);
  }, []);

  const handleSelectBlueprint = (bp: EnvBlueprint) => {
    draftVersionRef.current++;
    const cloned = cloneBlueprint(bp);
    setDraft(cloned);
    geometryHistory.reset({
      components: cloned.components,
      orbitingChildren: cloned.orbitingChildren,
    });
    setViewResetKey((k) => k + 1);
    setToolMode(cloned.components.length > 0 ? 'select' : 'place');
    setPlacementKind(defaultPlacementKindForArchetype(bp.objectType));
    setSelectedIndex(cloned.components.length > 0 ? 0 : null);
    setComponentsModalOpen(true);
    setPropertiesOpen(true);
    setMoonsModalOpen(false);
    setLibraryModalOpen(false);
    setDirty(false);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const handleCreateNew = (objectType: EnvObjectType = 'asteroid_cluster') => {
    draftVersionRef.current++;
    const fresh = createEmptyDraft(objectType);
    setDraft(fresh);
    geometryHistory.reset({ components: [], orbitingChildren: [] });
    setViewResetKey((k) => k + 1);
    setToolMode('place');
    setPlacementKind(defaultPlacementKindForArchetype(objectType));
    setSelectedIndex(null);
    setComponentsModalOpen(true);
    setPropertiesOpen(true);
    setMoonsModalOpen(false);
    setLibraryModalOpen(false);
    setDirty(false);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const handleDuplicate = (bp: EnvBlueprint) => {
    draftVersionRef.current++;
    const copy: EnvBlueprint = {
      ...cloneBlueprint(bp),
      blueprintId: 0,
      name: `${bp.name} Copy`,
      isEnabled: true,
    };
    setDraft(copy);
    geometryHistory.reset({
      components: copy.components,
      orbitingChildren: copy.orbitingChildren,
    });
    setViewResetKey((k) => k + 1);
    setToolMode(copy.components.length > 0 ? 'select' : 'place');
    setPlacementKind(defaultPlacementKindForArchetype(bp.objectType));
    setSelectedIndex(copy.components.length > 0 ? 0 : null);
    setComponentsModalOpen(true);
    setPropertiesOpen(true);
    setMoonsModalOpen(false);
    setLibraryModalOpen(false);
    setDirty(true);
    setStatusMessage('Duplicated into unsaved draft.');
    setErrorMessage(null);
  };

  const handleSelectIndex = useCallback(
    (idx: number | null) => {
      setSelectedIndex(idx);
      if (idx !== null && componentsModalOpen) {
        bringToFront('components');
      }
    },
    [bringToFront, componentsModalOpen]
  );

  const handleChangeBlueprint = useCallback(
    (patch: Partial<EnvBlueprint>) => {
      draftVersionRef.current++;
      setDraft((prev) => {
        if (!prev) return prev;
        return { ...prev, ...patch };
      });
      setDirty(true);
      setStatusMessage(null);
    },
    []
  );

  const handleChangeComponents = useCallback(
    (components: EnvComponentSpec[]) => {
      draftVersionRef.current++;
      geometryHistory.push((prev) => ({
        ...prev,
        components: components.map((c) => ({ ...c })),
      }));
      setDirty(true);
      setStatusMessage(null);
    },
    [geometryHistory.push]
  );

  const handleReplaceComponents = useCallback(
    (components: EnvComponentSpec[]) => {
      draftVersionRef.current++;
      geometryHistory.replace((prev) => ({
        ...prev,
        components: components.map((c) => ({ ...c })),
      }));
      setDirty(true);
      setStatusMessage(null);
    },
    [geometryHistory.replace]
  );

  const handleCommitHistorySnapshot = useCallback(() => {
    geometryHistory.push((prev) => ({
      components: prev.components.map((c) => ({ ...c })),
      orbitingChildren: prev.orbitingChildren.map((ch) => ({ ...ch })),
    }));
  }, [geometryHistory.push]);

  const handleChangeOrbitingChildren = useCallback(
    (orbitingChildren: OrbitingChildSpec[]) => {
      draftVersionRef.current++;
      geometryHistory.push((prev) => ({
        ...prev,
        orbitingChildren: orbitingChildren.map((ch) => ({ ...ch })),
      }));
      setDirty(true);
      setStatusMessage(null);
    },
    [geometryHistory.push]
  );

  const handleUndo = useCallback(() => {
    if (!geometryHistory.canUndo) return;
    draftVersionRef.current++;
    geometryHistory.undo();
    setDirty(true);
    setStatusMessage(null);
  }, [geometryHistory.canUndo, geometryHistory.undo]);

  const handleRedo = useCallback(() => {
    if (!geometryHistory.canRedo) return;
    draftVersionRef.current++;
    geometryHistory.redo();
    setDirty(true);
    setStatusMessage(null);
  }, [geometryHistory.canRedo, geometryHistory.redo]);

  const handleChangeObjectType = useCallback(
    (objectType: EnvObjectType) => {
      const moonCapable =
        objectType === 'major_world' ||
        objectType === 'gas_giant' ||
        objectType === 'mineral_planetoid';
      const patch: Partial<EnvBlueprint> = { objectType };
      if (activeDraft && activeDraft.blueprintId <= 0) {
        const defaults = createBlankBlueprint(objectType);
        patch.physicsProfile = {
          ...defaults.physicsProfile,
          immune_unit_classes: [...(defaults.physicsProfile.immune_unit_classes || [])],
        };
        patch.motionProfile = { ...defaults.motionProfile };
        if (!activeDraft.name.trim() || DEFAULT_BLANK_NAMES.has(activeDraft.name)) {
          patch.name = defaults.name;
        }
      }
      handleChangeBlueprint(patch);
      if (!moonCapable && geometryHistory.state.orbitingChildren.length > 0) {
        geometryHistory.push((prev) => ({ ...prev, orbitingChildren: [] }));
      }
      setPlacementKind(defaultPlacementKindForArchetype(objectType));
      if (!moonCapable) {
        setMoonsModalOpen(false);
      }
    },
    [activeDraft, geometryHistory.state.orbitingChildren.length, geometryHistory.push, handleChangeBlueprint]
  );

  const handleApplyArchetypeDefaults = useCallback(() => {
    if (!activeDraft) return;
    const defaults = createBlankBlueprint(activeDraft.objectType);
    handleChangeBlueprint({
      physicsProfile: {
        ...defaults.physicsProfile,
        immune_unit_classes: [...(defaults.physicsProfile.immune_unit_classes || [])],
      },
      motionProfile: { ...defaults.motionProfile },
    });
    setStatusMessage('Reset physics & motion to archetype defaults.');
  }, [activeDraft, handleChangeBlueprint]);

  const handleAddComponent = useCallback(() => {
    if (!activeDraft) return;
    const probe = createComponentByKind(placementKind, 0, 0, activeDraft.components.length + 1);
    const pos = findNextSpawnOffset(activeDraft.components, probe.radius);
    const nextComp: EnvComponentSpec = { ...probe, dx: pos.dx, dy: pos.dy };
    const next = [...activeDraft.components, nextComp];
    handleChangeComponents(next);
    setSelectedIndex(next.length - 1);
    if (componentsModalOpen) bringToFront('components');
  }, [activeDraft, placementKind, handleChangeComponents, componentsModalOpen, bringToFront]);

  const handlePatchSelectedComponent = useCallback(
    (patch: Partial<EnvComponentSpec>) => {
      if (!activeDraft || selectedIndex === null) return;
      handleChangeComponents(
        activeDraft.components.map((c, i) => (i === selectedIndex ? { ...c, ...patch } : c))
      );
    },
    [activeDraft, selectedIndex, handleChangeComponents]
  );

  const handleDeleteSelectedComponent = useCallback(() => {
    if (!activeDraft || selectedIndex === null || activeDraft.components.length === 0) return;
    handleChangeComponents(activeDraft.components.filter((_, i) => i !== selectedIndex));
    setSelectedIndex(null);
  }, [activeDraft, selectedIndex, handleChangeComponents]);

  const handleDuplicateSelectedComponent = useCallback(() => {
    if (!activeDraft || selectedIndex === null) return;
    const src = activeDraft.components[selectedIndex];
    if (!src) return;
    const clone: EnvComponentSpec = {
      ...src,
      dx: Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, src.dx + 24)),
      dy: Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, src.dy + 24)),
    };
    const next = [...activeDraft.components, clone];
    handleChangeComponents(next);
    setSelectedIndex(next.length - 1);
    if (componentsModalOpen) bringToFront('components');
  }, [activeDraft, selectedIndex, handleChangeComponents, componentsModalOpen, bringToFront]);

  const handleNudgeSelectedComponent = useCallback(
    (dx: number, dy: number) => {
      if (!activeDraft || selectedIndex === null) return;
      const src = activeDraft.components[selectedIndex];
      if (!src) return;
      const nextDx = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, src.dx + dx));
      const nextDy = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, src.dy + dy));
      if (nextDx === src.dx && nextDy === src.dy) return;
      handleChangeComponents(
        activeDraft.components.map((c, i) =>
          i === selectedIndex ? { ...c, dx: nextDx, dy: nextDy } : c
        )
      );
    },
    [activeDraft, selectedIndex, handleChangeComponents]
  );

  const canEditDraft =
    !activeDraft ||
    activeDraft.blueprintId <= 0 ||
    isAdmin ||
    (activeDraft.isUniversal === false && activeDraft.ownerPlayerId === player.id);

  const handleSave = async () => {
    if (!activeDraft) return;
    const savingAsCopy = activeDraft.blueprintId > 0 && !canEditDraft;
    const startDraftVersion = draftVersionRef.current;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const bpRes = await saveEnvBlueprint({
        ...activeDraft,
        blueprintId: savingAsCopy ? 0 : activeDraft.blueprintId,
        name: activeDraft.name.trim(),
        isEnabled: true,
        boundingRadius: computeEnvBoundingRadius(activeDraft, blueprints),
      });
      if (!mountedRef.current) return;
      setStatusMessage(
        savingAsCopy
          ? `Saved private copy #${bpRes.blueprintId} to your account.`
          : `Saved blueprint #${bpRes.blueprintId} (Wrap R: ${bpRes.boundingRadius}px) to PostgreSQL.`
      );
      await loadLibrary(bpRes.blueprintId, startDraftVersion);
      if (!mountedRef.current) return;
      onBlueprintsChanged?.();
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save blueprint');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handleToggleUniversal = async (target: EnvBlueprint, nextUniversal: boolean) => {
    if (!isAdmin || target.blueprintId <= 0) return;
    const startDraftVersion = draftVersionRef.current;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await setEnvBlueprintUniversal(target.blueprintId, nextUniversal);
      if (!mountedRef.current) return;
      setStatusMessage(
        nextUniversal
          ? `"${target.name}" added to the main universal roster.`
          : `"${target.name}" moved to private.`
      );
      await loadLibrary(
        activeDraft?.blueprintId === target.blueprintId ? target.blueprintId : undefined,
        startDraftVersion
      );
      if (!mountedRef.current) return;
      onBlueprintsChanged?.();
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update object visibility');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handleRequestDelete = (target: EnvBlueprint) => {
    if (target.blueprintId <= 0) return;
    setPendingDeleteBlueprint(target);
  };

  const handleConfirmDelete = async () => {
    const target = pendingDeleteBlueprint;
    if (!target || target.blueprintId <= 0) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      await deleteEnvBlueprint(target.blueprintId);
      if (!mountedRef.current) return;
      setPendingDeleteBlueprint(null);
      setStatusMessage(`Deleted "${target.name}" and refreshed EnvCache.`);
      if (activeDraft && activeDraft.blueprintId === target.blueprintId) {
        draftVersionRef.current++;
        setDraft(createEmptyDraft('asteroid_cluster'));
        geometryHistory.reset({ components: [], orbitingChildren: [] });
        setViewResetKey((k) => k + 1);
        setToolMode('place');
        setPlacementKind(defaultPlacementKindForArchetype('asteroid_cluster'));
        setSelectedIndex(null);
        setMoonsModalOpen(false);
        setDirty(false);
      }
      await loadLibrary();
      if (!mountedRef.current) return;
      onBlueprintsChanged?.();
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMessage(err instanceof Error ? err.message : 'Failed to delete blueprint');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const content = (
    <div
      className={
        embedded
          ? 'flex-1 min-h-0 w-full flex flex-col bg-[var(--spa-bg-obsidian)] overflow-hidden relative'
          : 'relative h-full w-full flex flex-col bg-[var(--spa-bg-obsidian)] overflow-hidden'
      }
    >
      <BlueprintCanvas
        blueprint={activeDraft}
        allBlueprints={blueprints}
        resources={resources}
        selectedIndex={selectedIndex}
        placementKind={placementKind}
        viewResetKey={viewResetKey}
        toolMode={toolMode}
        onChangeToolMode={setToolMode}
        snapGrid={snapGrid}
        onChangeSnapGrid={setSnapGrid}
        canUndo={geometryHistory.canUndo}
        canRedo={geometryHistory.canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onDuplicateSelected={handleDuplicateSelectedComponent}
        onNudgeSelected={handleNudgeSelectedComponent}
        onCommitHistorySnapshot={handleCommitHistorySnapshot}
        onReplaceComponents={handleReplaceComponents}
        saving={saving}
        dirty={dirty}
        propertiesOpen={propertiesOpen}
        componentsModalOpen={componentsModalOpen}
        moonsModalOpen={moonsModalOpen}
        moonsZIndex={zIndexFor('moons')}
        boundsRef={boundsRef}
        onSelectIndex={handleSelectIndex}
        onAddComponent={handleAddComponent}
        onChangeComponents={handleChangeComponents}
        onChangeOrbitingChildren={handleChangeOrbitingChildren}
        onOpenNewModal={() => handleCreateNew()}
        onOpenLibraryModal={() => setLibraryModalOpen(true)}
        onToggleProperties={() => {
          setPropertiesOpen((prev) => {
            const next = !prev;
            if (next) bringToFront('properties');
            return next;
          });
        }}
        onToggleComponentsModal={() => {
          setComponentsModalOpen((prev) => {
            const next = !prev;
            if (next) bringToFront('components');
            return next;
          });
        }}
        onToggleMoonsModal={() => {
          setMoonsModalOpen((prev) => {
            const next = !prev;
            if (next) bringToFront('moons');
            return next;
          });
        }}
        onFocusMoonsModal={() => bringToFront('moons')}
        onSave={handleSave}
        hotkeysDisabled={
          libraryModalOpen ||
          pendingDeleteBlueprint !== null ||
          commsModalOpen ||
          clientSettingsOpen
        }
      >
        {/* Draggable Map Object Properties Modal */}
        {activeDraft && (
          <MapObjectPropertiesModal
            isOpen={propertiesOpen}
            onClose={() => setPropertiesOpen(false)}
            boundsRef={boundsRef}
            zIndex={zIndexFor('properties')}
            onFocus={() => bringToFront('properties')}
            blueprint={activeDraft}
            allBlueprints={blueprints}
            isAdmin={isAdmin}
            canEdit={canEditDraft}
            saving={saving}
            dirty={dirty}
            statusMessage={statusMessage}
            errorMessage={errorMessage}
            onChangeBlueprint={handleChangeBlueprint}
            onChangeObjectType={handleChangeObjectType}
            onApplyArchetypeDefaults={handleApplyArchetypeDefaults}
            onSave={handleSave}
            onToggleUniversal={
              isAdmin && activeDraft.blueprintId > 0
                ? () => handleToggleUniversal(activeDraft, activeDraft.isUniversal === false)
                : undefined
            }
            onDelete={() => handleRequestDelete(activeDraft)}
          />
        )}

        {/* Draggable Components Modal (Open by default, synced with canvas selection) */}
        {activeDraft && (
          <ComponentsModal
            isOpen={componentsModalOpen}
            onClose={() => setComponentsModalOpen(false)}
            boundsRef={boundsRef}
            zIndex={zIndexFor('components')}
            onFocus={() => bringToFront('components')}
            objectType={activeDraft.objectType}
            components={activeDraft.components}
            selectedIndex={selectedIndex}
            placementKind={placementKind}
            resources={resources}
            onChangePlacementKind={setPlacementKind}
            onSelectIndex={handleSelectIndex}
            onAddComponent={handleAddComponent}
            onPatchComponent={handlePatchSelectedComponent}
            onDuplicateComponent={handleDuplicateSelectedComponent}
            onDeleteComponent={handleDeleteSelectedComponent}
          />
        )}
      </BlueprintCanvas>

      {/* On-Demand Saved Blueprints Browser Modal */}
      <BlueprintLibraryModal
        isOpen={libraryModalOpen}
        blueprints={blueprints}
        activeBlueprintId={activeDraft?.blueprintId ?? null}
        currentPlayerId={player.id}
        isAdmin={isAdmin}
        loading={loading}
        laneScope={laneScope}
        onLaneScopeChange={setLaneScope}
        authorFilter={authorFilter}
        onAuthorFilterChange={setAuthorFilter}
        sortBy={sortBy}
        onSortChange={setSortBy}
        devAuthors={devAuthors}
        onSelect={handleSelectBlueprint}
        onDuplicate={handleDuplicate}
        onCloneToDraft={(bp) => {
          void cloneEnvBlueprintToDraft(bp.blueprintId)
            .then(() => {
              setLaneScope('drafts');
              setStatusMessage(`Cloned "${bp.name}" into My Drafts.`);
              onBlueprintsChanged?.();
            })
            .catch((e) => setErrorMessage(e instanceof Error ? e.message : String(e)));
        }}
        onToggleSandbox={(bp, active) => {
          void setEnvBlueprintSandboxActive(bp.blueprintId, active)
            .then(() => {
              setBlueprints((prev) =>
                prev.map((x) =>
                  x.blueprintId === bp.blueprintId ? { ...x, isSandboxActive: active } : x
                )
              );
              setStatusMessage(active ? 'Blueprint enabled in Sandbox.' : 'Blueprint disabled in Sandbox.');
            })
            .catch((e) => setErrorMessage(e instanceof Error ? e.message : String(e)));
        }}
        onDelete={handleRequestDelete}
        onToggleUniversal={isAdmin ? handleToggleUniversal : undefined}
        onOpenNewPicker={() => handleCreateNew()}
        onClose={() => setLibraryModalOpen(false)}
      />

      <ConfirmDeleteDialog
        open={pendingDeleteBlueprint !== null}
        title="Delete Blueprint"
        description={
          pendingDeleteBlueprint
            ? `Permanently delete "${pendingDeleteBlueprint.name}" (Blueprint #${pendingDeleteBlueprint.blueprintId}) from PostgreSQL? Any maps referencing this object will lose it.`
            : ''
        }
        confirmLabel="Delete Blueprint"
        busy={saving}
        onCancel={() => setPendingDeleteBlueprint(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );

  return embedded ? content : <TooltipProvider>{content}</TooltipProvider>;
};
