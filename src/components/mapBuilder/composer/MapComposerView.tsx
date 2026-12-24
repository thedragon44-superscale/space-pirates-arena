// src/components/mapBuilder/composer/MapComposerView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigationGuard } from '../../../config/shellStore';
import {
  EnvBlueprint,
  MapEnvPlacement,
  fetchEnvBlueprints,
} from '../../../services/envService';
import {
  MapDefinition,
  MapType,
  deleteUniversalMap,
  fetchMapDetail,
  fetchMaps,
  saveUniversalMap,
  setMapUniversal,
} from '../../../services/mapService';
import { isHouseAdminRole, type PlayerSession } from '../../../services/walletService';
import {
  BASE_HITBOX_RADIUS_FACTOR,
  SPAResource,
  fetchSPAConfig,
  resolveArenaUnitSizePx,
} from '../../../services/spaService';
import { MapComposerCanvas } from './MapComposerCanvas';
import { MapLibraryModal } from './MapLibraryModal';
import { MapObjectsModal } from './MapObjectsModal';
import { MapPropertiesModal } from './MapPropertiesModal';
import { EditorPlacement, findNextMapSpawnPoint } from './composerTypes';

export interface MapComposerViewProps {
  player: PlayerSession;
  blueprintRevision?: number;
  onMapsChanged?: () => void;
  onMapCountChange?: (count: number) => void;
}

type ComposerWindowKey = 'properties' | 'objects';

export const MapComposerView: React.FC<MapComposerViewProps> = ({
  player,
  blueprintRevision = 0,
  onMapsChanged,
  onMapCountChange,
}) => {
  const isAdmin = isHouseAdminRole(player.role);
  const boundsRef = useRef<HTMLDivElement | null>(null);

  const [maps, setMaps] = useState<MapDefinition[]>([]);
  const [blueprints, setBlueprints] = useState<EnvBlueprint[]>([]);
  const [resources, setResources] = useState<Record<string, SPAResource>>({});
  const [brushBlueprintId, setBrushBlueprintId] = useState<number | null>(null);

  // Authoritative locked widescreen SPA viewport & base geometry (hydrated from /api/arena/sp/config)
  const [spaArenaWidth, setSpaArenaWidth] = useState<number>(3200);
  const [spaArenaHeight, setSpaArenaHeight] = useState<number>(1800);
  const [baseUnitRadiusPx, setBaseUnitRadiusPx] = useState<number>(
    () => resolveArenaUnitSizePx('corner_base', undefined, true, 5) * BASE_HITBOX_RADIUS_FACTOR
  );
  const [baseOffloadRadiusPx, setBaseOffloadRadiusPx] = useState<number>(135);

  // Active Arena map draft — opens directly into the live Map Builder viewport
  const [hasActiveMap, setHasActiveMap] = useState<boolean>(true);
  const [editingMapId, setEditingMapId] = useState<number | null>(null);
  const [editingMapOwnerId, setEditingMapOwnerId] = useState<number | null>(null);
  const [editingMapOwnerUsername, setEditingMapOwnerUsername] = useState<string>('');
  const [editingMapIsUniversal, setEditingMapIsUniversal] = useState<boolean>(isAdmin);
  const [mapType] = useState<MapType>('arena');
  const [mapName, setMapName] = useState<string>('New Arena Map');
  const [mapDescription, setMapDescription] = useState<string>('');
  const [arenaW, setArenaW] = useState<number>(3200);
  const [arenaH, setArenaH] = useState<number>(1800);
  const [placements, setPlacements] = useState<EditorPlacement[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // Modal visibility & focus stacking
  const [libraryModalOpen, setLibraryModalOpen] = useState<boolean>(false);
  const [propertiesOpen, setPropertiesOpen] = useState<boolean>(true);
  const [objectsModalOpen, setObjectsModalOpen] = useState<boolean>(true);
  const [windowOrder, setWindowOrder] = useState<ComposerWindowKey[]>(['properties', 'objects']);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useNavigationGuard('map-composer', () =>
    dirty ? `You have unsaved Map Composer changes ("${mapName}").` : null
  );

  const bpById = useMemo(() => {
    const m = new Map<number, EnvBlueprint>();
    for (const b of blueprints) m.set(b.blueprintId, b);
    return m;
  }, [blueprints]);

  const bringToFront = useCallback((key: ComposerWindowKey) => {
    setWindowOrder((prev) => {
      if (prev[prev.length - 1] === key) return prev;
      return [...prev.filter((k) => k !== key), key];
    });
  }, []);

  const zIndexFor = (key: ComposerWindowKey): number => 25 + windowOrder.indexOf(key);

  const mountedRef = useRef<boolean>(true);
  const refreshSeqRef = useRef<number>(0);
  const mapLoadSeqRef = useRef<number>(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      refreshSeqRef.current++;
      mapLoadSeqRef.current++;
    };
  }, []);

  const refreshAll = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    setLoading(true);
    try {
      const [mapList, bpList, spaCfg] = await Promise.all([
        fetchMaps('arena', false, false, isAdmin),
        fetchEnvBlueprints(isAdmin),
        fetchSPAConfig(true).catch(() => null),
      ]);
      if (!mountedRef.current || refreshSeqRef.current !== seq) return;
      const safeMaps = mapList || [];
      const safeBps = bpList || [];
      setMaps(safeMaps);
      setBlueprints(safeBps);
      if (spaCfg?.resources) {
        setResources(spaCfg.resources);
      }
      onMapCountChange?.(safeMaps.length);
      if (spaCfg?.ruleset) {
        const nextW = Math.max(1200, Math.round(spaCfg.ruleset.arenaWidth || 3200));
        const nextH = Math.max(800, Math.round(spaCfg.ruleset.arenaHeight || 1800));
        setSpaArenaWidth(nextW);
        setSpaArenaHeight(nextH);
        setArenaW(nextW);
        setArenaH(nextH);
        if (spaCfg.ruleset.baseOffloadRadius > 0) {
          setBaseOffloadRadiusPx(spaCfg.ruleset.baseOffloadRadius);
        }
      }
      if (spaCfg?.units) {
        const baseCfg = spaCfg.units['corner_base'];
        const resolvedSize = resolveArenaUnitSizePx(
          'corner_base',
          baseCfg?.unitSizePx,
          true,
          baseCfg?.weightClass ?? 5
        );
        setBaseUnitRadiusPx(resolvedSize * BASE_HITBOX_RADIUS_FACTOR);
      }
      setBrushBlueprintId((prev) =>
        prev !== null && safeBps.some((b) => b.blueprintId === prev)
          ? prev
          : safeBps[0]?.blueprintId ?? null
      );
    } catch (err) {
      if (!mountedRef.current || refreshSeqRef.current !== seq) return;
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Map Composer data');
    } finally {
      if (mountedRef.current && refreshSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [isAdmin, onMapCountChange]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll, blueprintRevision]);

  useEffect(() => {
    const onConfigUpdated = () => {
      void fetchSPAConfig(true)
        .then((cfg) => {
          if (cfg?.resources) setResources(cfg.resources);
        })
        .catch(() => undefined);
    };
    window.addEventListener('spa:config-updated', onConfigUpdated);
    return () => window.removeEventListener('spa:config-updated', onConfigUpdated);
  }, []);

  const handleCreateNewMap = useCallback(
    (defaultName = 'New Arena Map') => {
      mapLoadSeqRef.current++;
      setHasActiveMap(true);
      setEditingMapId(null);
      setEditingMapOwnerId(isAdmin ? null : player.id);
      setEditingMapOwnerUsername(isAdmin ? '' : player.username);
      setEditingMapIsUniversal(isAdmin);
      setMapName(defaultName);
      setMapDescription('');
      setArenaW(spaArenaWidth);
      setArenaH(spaArenaHeight);
      setPlacements([]);
      setSelectedIdx(null);
      setLibraryModalOpen(false);
      setPropertiesOpen(true);
      setObjectsModalOpen(true);
      setDirty(false);
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [spaArenaWidth, spaArenaHeight, isAdmin, player.id, player.username]
  );

  const loadMapIntoEditor = useCallback(
    async (mapId: number) => {
      const seq = ++mapLoadSeqRef.current;
      setErrorMsg(null);
      setStatusMsg(null);
      try {
        const detail = await fetchMapDetail(mapId);
        if (!mountedRef.current || mapLoadSeqRef.current !== seq) return;
        if (!detail) {
          setErrorMsg(`Map #${mapId} could not be loaded.`);
          return;
        }
        setHasActiveMap(true);
        setEditingMapId(detail.id);
        setEditingMapOwnerId(detail.ownerPlayerId ?? null);
        setEditingMapOwnerUsername(detail.ownerUsername || '');
        setEditingMapIsUniversal(detail.isUniversal ?? true);
        setMapName(detail.name || `Map #${detail.id}`);
        setMapDescription(detail.description || '');
        setArenaW(spaArenaWidth);
        setArenaH(spaArenaHeight);

      const list = detail.placements || [];
      const idToKey = new Map<number, string>();
      list.forEach((p, idx) => idToKey.set(p.placementId, `p_${p.placementId}_${idx}`));

      const mapped: EditorPlacement[] = list.map((p, idx) => {
        const ov = p.overrides as Record<string, unknown> | undefined;
        const rawSeat = ov?.seatIndex ?? ov?.seat_index;
        const seatIndex =
          typeof rawSeat === 'number' && Number.isInteger(rawSeat) && rawSeat >= 0 && rawSeat < 4
            ? rawSeat
            : undefined;
        return {
          localKey: idToKey.get(p.placementId) || `p_${idx}`,
          placementId: p.placementId,
          blueprintId: p.blueprintId,
          posX: p.posX,
          posY: p.posY,
          scale: p.scale || 1,
          angle: p.angle || 0,
          velX: p.velX || 0,
          velY: p.velY || 0,
          parentKey: p.parentPlacementId ? idToKey.get(p.parentPlacementId) || null : null,
          orbitRadius: p.orbitRadius || 0,
          orbitSpeed: p.orbitSpeed || 0,
          seatIndex,
        };
      });
      setPlacements(mapped);
      setSelectedIdx(mapped.length > 0 ? 0 : null);
      setPropertiesOpen(true);
      setObjectsModalOpen(true);
      setLibraryModalOpen(false);
      setDirty(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load map detail');
    }
  }, [spaArenaWidth, spaArenaHeight]);

  const handleSelectIdx = useCallback(
    (idx: number | null) => {
      setSelectedIdx(idx);
      if (idx !== null && objectsModalOpen) {
        bringToFront('objects');
      }
    },
    [bringToFront, objectsModalOpen]
  );

  const handlePlaceAt = useCallback(
    (posX: number, posY: number): number | null => {
      if (brushBlueprintId === null) return null;
      const bp = bpById.get(brushBlueprintId);
      let assignedSeat: number | undefined = undefined;
      if (bp?.objectType === 'command_base') {
        const usedSeats = new Set<number>();
        for (const p of placements) {
          const pbp = bpById.get(p.blueprintId);
          if (pbp?.objectType === 'command_base' && p.seatIndex !== undefined) {
            usedSeats.add(p.seatIndex);
          }
        }
        let nextSeat = -1;
        for (let s = 0; s < 4; s++) {
          if (!usedSeats.has(s)) {
            nextSeat = s;
            break;
          }
        }
        if (nextSeat < 0) {
          setErrorMsg('Maximum 4 Command Bases (Seats 1–4) allowed per map.');
          return null;
        }
        assignedSeat = nextSeat;
      }

      const newIndex = placements.length;
      const created: EditorPlacement = {
        localKey: `new_${Date.now().toString(36)}_${newIndex}`,
        placementId: 0,
        blueprintId: brushBlueprintId,
        posX,
        posY,
        scale: 1.0,
        angle: 0,
        velX: 0,
        velY: 0,
        parentKey: null,
        orbitRadius: 0,
        orbitSpeed: 0,
        seatIndex: assignedSeat,
      };
      setPlacements((prev) => [...prev, created]);
      setSelectedIdx(newIndex);
      setDirty(true);
      setErrorMsg(null);
      setStatusMsg(null);
      if (objectsModalOpen) bringToFront('objects');
      return newIndex;
    },
    [brushBlueprintId, bpById, placements, objectsModalOpen, bringToFront]
  );

  const handleAddObject = useCallback(() => {
    if (brushBlueprintId === null) return;
    const bp = bpById.get(brushBlueprintId);
    const radius =
      bp?.objectType === 'command_base'
        ? Math.max(bp.boundingRadius || 60, baseUnitRadiusPx)
        : bp?.boundingRadius || 100;
    const pt = findNextMapSpawnPoint(arenaW, arenaH, placements, bpById, radius);
    handlePlaceAt(pt.posX, pt.posY);
  }, [brushBlueprintId, bpById, baseUnitRadiusPx, arenaW, arenaH, placements, handlePlaceAt]);

  const handlePatchPlacement = useCallback(
    (idx: number, patch: Partial<EditorPlacement>) => {
      setPlacements((prev) => {
        const current = prev[idx];
        if (!current) return prev;
        // If reassigning a command_base seatIndex, cleanly swap with any base occupying the target seat
        if (patch.seatIndex !== undefined && patch.seatIndex !== current.seatIndex) {
          const targetSeat = patch.seatIndex;
          const prevSeat = current.seatIndex;
          return prev.map((p, i) => {
            if (i === idx) return { ...p, ...patch };
            const pbp = bpById.get(p.blueprintId);
            if (pbp?.objectType === 'command_base' && p.seatIndex === targetSeat) {
              return { ...p, seatIndex: prevSeat };
            }
            return p;
          });
        }
        return prev.map((p, i) => (i === idx ? { ...p, ...patch } : p));
      });
      setDirty(true);
      setStatusMsg(null);
    },
    [bpById]
  );

  const handleRemovePlacement = useCallback((idx: number) => {
    setPlacements((prev) => {
      const target = prev[idx];
      if (!target) return prev;
      const removedKey = target.localKey;
      return prev
        .filter((_, i) => i !== idx)
        .map((p) => (p.parentKey === removedKey ? { ...p, parentKey: null, orbitRadius: 0 } : p));
    });
    setSelectedIdx((prevSel) => {
      if (prevSel === null) return null;
      if (prevSel === idx) return null;
      return prevSel > idx ? prevSel - 1 : prevSel;
    });
    setDirty(true);
    setStatusMsg(null);
  }, []);

  const canEditActiveMap =
    editingMapId === null ||
    isAdmin ||
    (!editingMapIsUniversal && editingMapOwnerId === player.id);

  const handleSaveMap = async () => {
    const trimmedName = mapName.trim();
    if (!trimmedName) {
      setErrorMsg('Sector name is required before saving.');
      return;
    }
    const savingAsCopy = editingMapId !== null && !canEditActiveMap;
    const saveSeq = mapLoadSeqRef.current;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const keyToIndex = new Map<string, number>();
      placements.forEach((p, idx) => keyToIndex.set(p.localKey, idx));

      const payloadPlacements: MapEnvPlacement[] = placements.map((p) => {
        const parentIdx = p.parentKey ? keyToIndex.get(p.parentKey) ?? null : null;
        return {
          placementId: savingAsCopy ? 0 : p.placementId,
          mapId: savingAsCopy ? 0 : editingMapId || 0,
          blueprintId: p.blueprintId,
          posX: p.posX,
          posY: p.posY,
          scale: p.scale,
          angle: p.angle,
          velX: p.velX,
          velY: p.velY,
          parentPlacementId: null,
          parentIndex: parentIdx,
          orbitRadius: p.orbitRadius,
          orbitSpeed: p.orbitSpeed,
          overrides: p.seatIndex !== undefined ? { seatIndex: p.seatIndex } : undefined,
        };
      });

      const res = await saveUniversalMap({
        id: savingAsCopy ? null : editingMapId,
        name: trimmedName,
        description: mapDescription.trim(),
        mapType: 'arena',
        width: spaArenaWidth,
        height: spaArenaHeight,
        placements: payloadPlacements,
      });

      const savedId = res.map.id;
      const updatedMaps = await fetchMaps('arena', false, true, isAdmin);
      if (!mountedRef.current) return;
      setMaps(updatedMaps);
      onMapCountChange?.(updatedMaps.length);
      if (mapLoadSeqRef.current === saveSeq) {
        await loadMapIntoEditor(savedId);
        if (!mountedRef.current) return;
      }
      setStatusMsg(
        savingAsCopy
          ? `Saved private copy "${res.map.name}" (#${savedId}) to your account.`
          : `Saved "${res.map.name}" (#${savedId}) with ${payloadPlacements.length} object(s).`
      );
      onMapsChanged?.();
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to save map');
      }
    } finally {
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  };

  const handleToggleMapUniversal = async (targetMapId: number, nextUniversal: boolean) => {
    if (!isAdmin) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await setMapUniversal(targetMapId, nextUniversal);
      const [updatedMaps, updatedBps] = await Promise.all([
        fetchMaps('arena', false, true, isAdmin),
        nextUniversal ? fetchEnvBlueprints(isAdmin) : Promise.resolve(null),
      ]);
      if (!mountedRef.current) return;
      setMaps(updatedMaps);
      if (updatedBps) setBlueprints(updatedBps);
      onMapCountChange?.(updatedMaps.length);
      if (editingMapId === targetMapId) {
        setEditingMapIsUniversal(nextUniversal);
      }
      setStatusMsg(
        nextUniversal
          ? `Map #${targetMapId} added to the main universal roster.`
          : `Map #${targetMapId} moved to private.`
      );
      onMapsChanged?.();
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update map visibility');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handleDeleteMap = async (targetMapId: number) => {
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteUniversalMap(targetMapId);
      const updatedMaps = await fetchMaps('arena', false, true, isAdmin);
      if (!mountedRef.current) return;
      setMaps(updatedMaps);
      onMapCountChange?.(updatedMaps.length);
      onMapsChanged?.();

      if (editingMapId === targetMapId) {
        mapLoadSeqRef.current++;
        setHasActiveMap(true);
        setEditingMapId(null);
        setEditingMapOwnerId(isAdmin ? null : player.id);
        setEditingMapOwnerUsername(isAdmin ? '' : player.username);
        setEditingMapIsUniversal(isAdmin);
        setMapName('New Arena Map');
        setMapDescription('');
        setArenaW(spaArenaWidth);
        setArenaH(spaArenaHeight);
        setPlacements([]);
        setSelectedIdx(null);
        setDirty(false);
      }
      setStatusMsg(`Deleted map #${targetMapId}.`);
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete map');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col bg-[var(--spa-bg-obsidian)] overflow-hidden relative">
      <MapComposerCanvas
        hasActiveMap={hasActiveMap}
        editingMapId={editingMapId}
        mapType={mapType}
        mapName={mapName}
        arenaW={arenaW}
        arenaH={arenaH}
        baseUnitRadiusPx={baseUnitRadiusPx}
        baseOffloadRadiusPx={baseOffloadRadiusPx}
        savedMapCount={maps.length}
        placements={placements}
        bpById={bpById}
        resources={resources}
        brushBlueprintId={brushBlueprintId}
        selectedIdx={selectedIdx}
        saving={saving}
        dirty={dirty}
        propertiesOpen={propertiesOpen}
        objectsModalOpen={objectsModalOpen}
        hotkeysDisabled={libraryModalOpen}
        boundsRef={boundsRef}
        onSelectIdx={handleSelectIdx}
        onPlaceAt={handlePlaceAt}
        onAddObject={handleAddObject}
        onPatchPlacement={handlePatchPlacement}
        onRemovePlacement={handleRemovePlacement}
        onOpenNewModal={() => handleCreateNewMap()}
        onOpenLibraryModal={() => setLibraryModalOpen(true)}
        onToggleProperties={() => {
          setPropertiesOpen((prev) => {
            const next = !prev;
            if (next) bringToFront('properties');
            return next;
          });
        }}
        onToggleObjectsModal={() => {
          setObjectsModalOpen((prev) => {
            const next = !prev;
            if (next) bringToFront('objects');
            return next;
          });
        }}
        onSaveMap={handleSaveMap}
      >
        {/* Draggable Map Properties Modal (Top-Right, Open by Default) */}
        {hasActiveMap && (
          <MapPropertiesModal
            isOpen={propertiesOpen}
            onClose={() => setPropertiesOpen(false)}
            boundsRef={boundsRef}
            zIndex={zIndexFor('properties')}
            onFocus={() => bringToFront('properties')}
            editingMapId={editingMapId}
            isAdmin={isAdmin}
            isUniversal={editingMapIsUniversal}
            ownerUsername={editingMapOwnerUsername}
            canEdit={canEditActiveMap}
            mapType={mapType}
            mapName={mapName}
            mapDescription={mapDescription}
            arenaW={arenaW}
            arenaH={arenaH}
            placementCount={placements.length}
            saving={saving}
            dirty={dirty}
            statusMsg={statusMsg}
            errorMsg={errorMsg}
            onChangeName={(name) => {
              setMapName(name);
              setDirty(true);
              setStatusMsg(null);
            }}
            onChangeDescription={(desc) => {
              setMapDescription(desc);
              setDirty(true);
              setStatusMsg(null);
            }}
            onSave={handleSaveMap}
            onToggleUniversal={
              isAdmin && editingMapId !== null
                ? () => handleToggleMapUniversal(editingMapId, !editingMapIsUniversal)
                : undefined
            }
            onDelete={() => {
              if (editingMapId !== null) handleDeleteMap(editingMapId);
            }}
          />
        )}

        {/* Draggable Map Objects Modal (Top-Left, Open by Default) */}
        {hasActiveMap && (
          <MapObjectsModal
            isOpen={objectsModalOpen}
            onClose={() => setObjectsModalOpen(false)}
            boundsRef={boundsRef}
            zIndex={zIndexFor('objects')}
            onFocus={() => bringToFront('objects')}
            blueprints={blueprints}
            bpById={bpById}
            brushBlueprintId={brushBlueprintId}
            placements={placements}
            selectedIdx={selectedIdx}
            onChangeBrushBlueprintId={setBrushBlueprintId}
            onAddObject={handleAddObject}
            onSelectIdx={handleSelectIdx}
            onPatchPlacement={handlePatchPlacement}
            onRemovePlacement={handleRemovePlacement}
          />
        )}
      </MapComposerCanvas>

      {/* On-Demand Saved Maps Library Modal */}
      <MapLibraryModal
        isOpen={libraryModalOpen}
        maps={maps}
        activeMapId={editingMapId}
        currentPlayerId={player.id}
        isAdmin={isAdmin}
        loading={loading}
        onSelectMap={loadMapIntoEditor}
        onDeleteMap={handleDeleteMap}
        onToggleUniversal={isAdmin ? handleToggleMapUniversal : undefined}
        onOpenNewModal={() => handleCreateNewMap()}
        onClose={() => setLibraryModalOpen(false)}
      />
    </div>
  );
};
