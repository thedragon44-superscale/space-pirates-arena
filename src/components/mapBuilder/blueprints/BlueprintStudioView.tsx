// src/components/mapBuilder/blueprints/BlueprintStudioView.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useNavigationGuard } from '../../../config/shellStore';
import { SPAResource, fetchSPAConfig } from '../../../services/spaService';
import { isHouseAdminRole, type PlayerSession } from '../../../services/walletService';
import {
  EnvBlueprint,
  EnvComponentKind,
  EnvComponentSpec,
  EnvObjectType,
  OrbitingChildSpec,
  computeEnvBoundingRadius,
  createBlankBlueprint,
  deleteEnvBlueprint,
  fetchEnvBlueprints,
  saveEnvBlueprint,
  setEnvBlueprintUniversal,
} from '../../../services/envService';
import { BlueprintCanvas } from './BlueprintCanvas';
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
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [placementKind, setPlacementKind] = useState<EnvComponentKind>(
    defaultPlacementKindForArchetype('asteroid_cluster')
  );

  const [libraryModalOpen, setLibraryModalOpen] = useState<boolean>(false);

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

  useNavigationGuard('blueprint-studio', () =>
    dirty ? `You have unsaved Object Blueprint changes${draft?.name ? ` ("${draft.name}")` : ''}.` : null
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
        fetchEnvBlueprints(isAdmin),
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
          setDraft(cloneBlueprint(saved));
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
  }, [isAdmin]);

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
    setDraft(cloneBlueprint(bp));
    setPlacementKind(defaultPlacementKindForArchetype(bp.objectType));
    setSelectedIndex(bp.components.length > 0 ? 0 : null);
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
        const next = { ...prev, ...patch };
        next.boundingRadius = computeEnvBoundingRadius(next, blueprints);
        return next;
      });
      setDirty(true);
      setStatusMessage(null);
    },
    [blueprints]
  );

  const handleChangeComponents = useCallback(
    (components: EnvComponentSpec[]) => handleChangeBlueprint({ components }),
    [handleChangeBlueprint]
  );

  const handleChangeOrbitingChildren = useCallback(
    (orbitingChildren: OrbitingChildSpec[]) => handleChangeBlueprint({ orbitingChildren }),
    [handleChangeBlueprint]
  );

  const handleChangeObjectType = useCallback(
    (objectType: EnvObjectType) => {
      const moonCapable =
        objectType === 'major_world' ||
        objectType === 'gas_giant' ||
        objectType === 'mineral_planetoid';
      handleChangeBlueprint(moonCapable ? { objectType } : { objectType, orbitingChildren: [] });
      setPlacementKind(defaultPlacementKindForArchetype(objectType));
      if (!moonCapable) {
        setMoonsModalOpen(false);
      }
    },
    [handleChangeBlueprint]
  );

  const handleAddComponent = useCallback(() => {
    if (!draft) return;
    const probe = createComponentByKind(placementKind, 0, 0, draft.components.length + 1);
    const pos = findNextSpawnOffset(draft.components, probe.radius);
    const nextComp: EnvComponentSpec = { ...probe, dx: pos.dx, dy: pos.dy };
    const next = [...draft.components, nextComp];
    handleChangeComponents(next);
    setSelectedIndex(next.length - 1);
    if (componentsModalOpen) bringToFront('components');
  }, [draft, placementKind, handleChangeComponents, componentsModalOpen, bringToFront]);

  const handlePatchSelectedComponent = useCallback(
    (patch: Partial<EnvComponentSpec>) => {
      if (!draft || selectedIndex === null) return;
      handleChangeComponents(
        draft.components.map((c, i) => (i === selectedIndex ? { ...c, ...patch } : c))
      );
    },
    [draft, selectedIndex, handleChangeComponents]
  );

  const handleDeleteSelectedComponent = useCallback(() => {
    if (!draft || selectedIndex === null || draft.components.length <= 1) return;
    handleChangeComponents(draft.components.filter((_, i) => i !== selectedIndex));
    setSelectedIndex(null);
  }, [draft, selectedIndex, handleChangeComponents]);

  const canEditDraft =
    !draft ||
    draft.blueprintId <= 0 ||
    isAdmin ||
    (draft.isUniversal === false && draft.ownerPlayerId === player.id);

  const handleSave = async () => {
    if (!draft) return;
    const savingAsCopy = draft.blueprintId > 0 && !canEditDraft;
    const startDraftVersion = draftVersionRef.current;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const bpRes = await saveEnvBlueprint({
        ...draft,
        blueprintId: savingAsCopy ? 0 : draft.blueprintId,
        name: draft.name.trim(),
        isEnabled: true,
        boundingRadius: computeEnvBoundingRadius(draft, blueprints),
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
        draft?.blueprintId === target.blueprintId ? target.blueprintId : undefined,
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

  const handleDelete = async (target: EnvBlueprint) => {
    if (target.blueprintId <= 0) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      await deleteEnvBlueprint(target.blueprintId);
      if (!mountedRef.current) return;
      setStatusMessage(`Deleted "${target.name}" and refreshed EnvCache.`);
      if (draft && draft.blueprintId === target.blueprintId) {
        draftVersionRef.current++;
        setDraft(createEmptyDraft('asteroid_cluster'));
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
        blueprint={draft}
        allBlueprints={blueprints}
        resources={resources}
        selectedIndex={selectedIndex}
        placementKind={placementKind}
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
        hotkeysDisabled={libraryModalOpen}
      >
        {/* Draggable Map Object Properties Modal */}
        {draft && (
          <MapObjectPropertiesModal
            isOpen={propertiesOpen}
            onClose={() => setPropertiesOpen(false)}
            boundsRef={boundsRef}
            zIndex={zIndexFor('properties')}
            onFocus={() => bringToFront('properties')}
            blueprint={draft}
            allBlueprints={blueprints}
            isAdmin={isAdmin}
            canEdit={canEditDraft}
            saving={saving}
            dirty={dirty}
            statusMessage={statusMessage}
            errorMessage={errorMessage}
            onChangeBlueprint={handleChangeBlueprint}
            onChangeObjectType={handleChangeObjectType}
            onSave={handleSave}
            onToggleUniversal={
              isAdmin && draft.blueprintId > 0
                ? () => handleToggleUniversal(draft, draft.isUniversal === false)
                : undefined
            }
            onDelete={() => handleDelete(draft)}
          />
        )}

        {/* Draggable Components Modal (Open by default, synced with canvas selection) */}
        {draft && (
          <ComponentsModal
            isOpen={componentsModalOpen}
            onClose={() => setComponentsModalOpen(false)}
            boundsRef={boundsRef}
            zIndex={zIndexFor('components')}
            onFocus={() => bringToFront('components')}
            objectType={draft.objectType}
            components={draft.components}
            selectedIndex={selectedIndex}
            placementKind={placementKind}
            resources={resources}
            onChangePlacementKind={setPlacementKind}
            onSelectIndex={handleSelectIndex}
            onAddComponent={handleAddComponent}
            onPatchComponent={handlePatchSelectedComponent}
            onDeleteComponent={handleDeleteSelectedComponent}
          />
        )}
      </BlueprintCanvas>

      {/* On-Demand Saved Blueprints Browser Modal */}
      <BlueprintLibraryModal
        isOpen={libraryModalOpen}
        blueprints={blueprints}
        activeBlueprintId={draft?.blueprintId ?? null}
        currentPlayerId={player.id}
        isAdmin={isAdmin}
        loading={loading}
        onSelect={handleSelectBlueprint}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
        onToggleUniversal={isAdmin ? handleToggleUniversal : undefined}
        onOpenNewPicker={() => handleCreateNew()}
        onClose={() => setLibraryModalOpen(false)}
      />
    </div>
  );

  return embedded ? content : <TooltipProvider>{content}</TooltipProvider>;
};
