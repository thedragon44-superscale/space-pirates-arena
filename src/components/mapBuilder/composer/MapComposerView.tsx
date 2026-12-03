// src/components/mapBuilder/composer/MapComposerView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
} from '../../../services/mapService';
import { fetchSPAConfig } from '../../../services/spaService';
import { MapComposerCanvas } from './MapComposerCanvas';
import { MapLibraryModal } from './MapLibraryModal';
import { MapObjectsModal } from './MapObjectsModal';
import { MapPropertiesModal } from './MapPropertiesModal';
import { NewMapModal } from './NewMapModal';
import { EditorPlacement, findNextMapSpawnPoint } from './composerTypes';

export interface MapComposerViewProps {
  blueprintRevision?: number;
  onMapsChanged?: () => void;
  onMapCountChange?: (count: number) => void;
}

type ComposerWindowKey = 'properties' | 'objects';

export const MapComposerView: React.FC<MapComposerViewProps> = ({
  blueprintRevision = 0,
  onMapsChanged,
  onMapCountChange,
}) => {
  const boundsRef = useRef<HTMLDivElement | null>(null);

  const [maps, setMaps] = useState<MapDefinition[]>([]);
  const [blueprints, setBlueprints] = useState<EnvBlueprint[]>([]);
  const [brushBlueprintId, setBrushBlueprintId] = useState<number | null>(null);

  // Authoritative fixed square SPA viewport dimensions (hydrated from /api/arena/sp/config)
  const [spaArenaWidth, setSpaArenaWidth] = useState<number>(2400);
  const [spaArenaHeight, setSpaArenaHeight] = useState<number>(2400);

  // Active map draft (starts inactive with New Map presets modal open immediately)
  const [hasActiveMap, setHasActiveMap] = useState<boolean>(false);
  const [editingMapId, setEditingMapId] = useState<number | null>(null);
  const [mapType, setMapType] = useState<MapType>('theatre');
  const [mapName, setMapName] = useState<string>('New Sector');
  const [mapDescription, setMapDescription] = useState<string>('');
  const [arenaW, setArenaW] = useState<number>(12000);
  const [arenaH, setArenaH] = useState<number>(12000);
  const [placements, setPlacements] = useState<EditorPlacement[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // Modal visibility & focus stacking
  const [newMapModalOpen, setNewMapModalOpen] = useState<boolean>(true);
  const [libraryModalOpen, setLibraryModalOpen] = useState<boolean>(false);
  const [propertiesOpen, setPropertiesOpen] = useState<boolean>(true);
  const [objectsModalOpen, setObjectsModalOpen] = useState<boolean>(true);
  const [windowOrder, setWindowOrder] = useState<ComposerWindowKey[]>(['properties', 'objects']);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [mapList, bpList, spaCfg] = await Promise.all([
        fetchMaps(),
        fetchEnvBlueprints(),
        fetchSPAConfig().catch(() => null),
      ]);
      const safeMaps = mapList || [];
      const safeBps = bpList || [];
      setMaps(safeMaps);
      setBlueprints(safeBps);
      onMapCountChange?.(safeMaps.length);
      if (spaCfg?.ruleset?.arenaWidth) {
        const sq = Math.max(800, Math.round(spaCfg.ruleset.arenaWidth));
        setSpaArenaWidth(sq);
        setSpaArenaHeight(sq);
      }
      setBrushBlueprintId((prev) =>
        prev !== null && safeBps.some((b) => b.blueprintId === prev)
          ? prev
          : safeBps[0]?.blueprintId ?? null
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Map Composer data');
    } finally {
      setLoading(false);
    }
  }, [onMapCountChange]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll, blueprintRevision]);

  const handleCreateNewMap = useCallback(
    (type: MapType, width: number, height: number, defaultName = 'New Sector') => {
      const isArena = type === 'arena';
      setHasActiveMap(true);
      setEditingMapId(null);
      setMapType(type);
      setMapName(defaultName);
      setMapDescription('');
      setArenaW(isArena ? spaArenaWidth : Math.max(800, width));
      setArenaH(isArena ? spaArenaHeight : Math.max(800, height));
      setPlacements([]);
      setSelectedIdx(null);
      setNewMapModalOpen(false);
      setLibraryModalOpen(false);
      setPropertiesOpen(true);
      setObjectsModalOpen(true);
      setDirty(true);
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [spaArenaWidth, spaArenaHeight]
  );

  const loadMapIntoEditor = useCallback(async (mapId: number) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const detail = await fetchMapDetail(mapId);
      if (!detail) {
        setErrorMsg(`Map #${mapId} could not be loaded.`);
        return;
      }
      const resolvedType: MapType = detail.mapType === 'arena' ? 'arena' : 'theatre';
      setHasActiveMap(true);
      setEditingMapId(detail.id);
      setMapType(resolvedType);
      setMapName(detail.name || `Map #${detail.id}`);
      setMapDescription(detail.description || '');
      setArenaW(detail.width > 0 ? detail.width : 12000);
      setArenaH(detail.height > 0 ? detail.height : 12000);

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
      setNewMapModalOpen(false);
      setDirty(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load map detail');
    }
  }, []);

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
    const radius = bp?.boundingRadius || 100;
    const pt = findNextMapSpawnPoint(arenaW, arenaH, placements, bpById, radius);
    handlePlaceAt(pt.posX, pt.posY);
  }, [brushBlueprintId, bpById, arenaW, arenaH, placements, handlePlaceAt]);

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

  const handleSaveMap = async () => {
    const trimmedName = mapName.trim();
    if (!trimmedName) {
      setErrorMsg('Sector name is required before saving.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const keyToIndex = new Map<string, number>();
      placements.forEach((p, idx) => keyToIndex.set(p.localKey, idx));

      const payloadPlacements: MapEnvPlacement[] = placements.map((p) => {
        const parentIdx = p.parentKey ? keyToIndex.get(p.parentKey) ?? null : null;
        return {
          placementId: p.placementId,
          mapId: editingMapId || 0,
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
        id: editingMapId,
        name: trimmedName,
        description: mapDescription.trim(),
        mapType,
        width: mapType === 'arena' ? spaArenaWidth : Math.max(400, arenaW),
        height: mapType === 'arena' ? spaArenaHeight : Math.max(400, arenaH),
        placements: payloadPlacements,
      });

      const savedId = res.map.id;
      const updatedMaps = await fetchMaps();
      setMaps(updatedMaps);
      onMapCountChange?.(updatedMaps.length);
      await loadMapIntoEditor(savedId);
      setStatusMsg(
        `Saved "${res.map.name}" (#${savedId}) with ${payloadPlacements.length} object(s).`
      );
      onMapsChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save map');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMap = async (targetMapId: number) => {
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteUniversalMap(targetMapId);
      const updatedMaps = await fetchMaps();
      setMaps(updatedMaps);
      onMapCountChange?.(updatedMaps.length);
      onMapsChanged?.();

      if (editingMapId === targetMapId) {
        setHasActiveMap(false);
        setEditingMapId(null);
        setPlacements([]);
        setSelectedIdx(null);
        setDirty(false);
      }
      setStatusMsg(`Deleted map #${targetMapId}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete map');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col bg-[#03060c] overflow-hidden relative">
      <MapComposerCanvas
        hasActiveMap={hasActiveMap}
        editingMapId={editingMapId}
        mapType={mapType}
        mapName={mapName}
        arenaW={arenaW}
        arenaH={arenaH}
        savedMapCount={maps.length}
        placements={placements}
        bpById={bpById}
        brushBlueprintId={brushBlueprintId}
        selectedIdx={selectedIdx}
        saving={saving}
        dirty={dirty}
        propertiesOpen={propertiesOpen}
        objectsModalOpen={objectsModalOpen}
        boundsRef={boundsRef}
        onSelectIdx={handleSelectIdx}
        onPlaceAt={handlePlaceAt}
        onAddObject={handleAddObject}
        onPatchPlacement={handlePatchPlacement}
        onRemovePlacement={handleRemovePlacement}
        onOpenNewModal={() => {
          setLibraryModalOpen(false);
          setNewMapModalOpen(true);
        }}
        onOpenLibraryModal={() => {
          setNewMapModalOpen(false);
          setLibraryModalOpen(true);
        }}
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
            onChangeArenaSize={(w, h) => {
              if (mapType === 'arena') return;
              setArenaW(w);
              setArenaH(h);
              setDirty(true);
              setStatusMsg(null);
            }}
            onSave={handleSaveMap}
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

      {/* New Map Preset Picker Modal (Opens immediately on entering Tab 2) */}
      <NewMapModal
        isOpen={newMapModalOpen}
        savedCount={maps.length}
        spaArenaWidth={spaArenaWidth}
        spaArenaHeight={spaArenaHeight}
        onCreateMap={handleCreateNewMap}
        onOpenLibrary={() => {
          setNewMapModalOpen(false);
          setLibraryModalOpen(true);
        }}
        onClose={() => setNewMapModalOpen(false)}
      />

      {/* On-Demand Saved Maps Library Modal */}
      <MapLibraryModal
        isOpen={libraryModalOpen}
        maps={maps}
        activeMapId={editingMapId}
        loading={loading}
        onSelectMap={loadMapIntoEditor}
        onDeleteMap={handleDeleteMap}
        onOpenNewModal={() => {
          setLibraryModalOpen(false);
          setNewMapModalOpen(true);
        }}
        onClose={() => setLibraryModalOpen(false)}
      />
    </div>
  );
};
