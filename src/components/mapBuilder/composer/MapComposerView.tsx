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
  cloneMapToDraft,
  deleteUniversalMap,
  fetchMapDetail,
  fetchMaps,
  fetchScopedMaps,
  saveUniversalMap,
  setMapSandboxActive,
  setMapUniversal,
} from '../../../services/mapService';
import {
  type LaneScope,
  type LaneSortBy,
  useDevAuthors,
} from '../../shared/deckUi';
import { isHouseAdminRole, type PlayerSession } from '../../../services/walletService';
import { useCommsUiStore } from '../../../stores/useCommsUiStore';
import { useClientSettingsUiStore } from '../../common/ClientSettingsSidebar';
import {
  BASE_HITBOX_RADIUS_FACTOR,
  SPAResource,
  fetchSPAConfig,
  resolveArenaUnitSizePx,
} from '../../../services/spaService';
import { ConfirmDeleteDialog } from '../shared/ConfirmDeleteDialog';
import { type CanvasToolMode } from '../shared/editorHotkeys';
import { useUndoStack } from '../shared/useUndoStack';
import { MapComposerCanvas } from './canvas';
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
  const placementsHistory = useUndoStack<EditorPlacement[]>([], 50);
  const placements = placementsHistory.state;
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [viewResetKey, setViewResetKey] = useState<number>(0);
  const [toolMode, setToolMode] = useState<CanvasToolMode>('place');
  const [snapGrid, setSnapGrid] = useState<number>(0);

  // Modal visibility & focus stacking
  const [libraryModalOpen, setLibraryModalOpen] = useState<boolean>(false);
  const [pendingDeleteMap, setPendingDeleteMap] = useState<{ id: number; name: string } | null>(
    null
  );
  const [propertiesOpen, setPropertiesOpen] = useState<boolean>(true);
  const [objectsModalOpen, setObjectsModalOpen] = useState<boolean>(true);
  const [windowOrder, setWindowOrder] = useState<ComposerWindowKey[]>(['properties', 'objects']);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (selectedIdx !== null && selectedIdx >= placements.length) {
      setSelectedIdx(placements.length > 0 ? placements.length - 1 : null);
    }
  }, [selectedIdx, placements.length]);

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
    const bpPickerQuery =
      laneScope === 'drafts'
        ? { includeSandboxAuthorId: isAdmin ? authorFilter ?? player.id : player.id }
        : { scope: 'live' as const };
    try {
      const [mapList, bpList, spaCfg] = await Promise.all([
        fetchScopedMaps(scopeQuery, 'arena', false),
        fetchEnvBlueprints(false, bpPickerQuery),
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
  }, [isAdmin, onMapCountChange, scopeQuery, laneScope, authorFilter, player.id]);

  const handleCloneMapToDraft = useCallback(
    async (mapId: number) => {
      setSaving(true);
      setErrorMsg(null);
      try {
        const res = await cloneMapToDraft(mapId);
        setLaneScope('drafts');
        setStatusMsg(`Cloned map into My Drafts (#${res.mapId}).`);
        onMapsChanged?.();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to clone map');
      } finally {
        setSaving(false);
      }
    },
    [onMapsChanged]
  );

  const handleToggleMapSandbox = useCallback(
    async (mapId: number, active: boolean) => {
      setErrorMsg(null);
      try {
        await setMapSandboxActive(mapId, active);
        setMaps((prev) =>
          prev.map((m) => (m.id === mapId ? { ...m, isSandboxActive: active } : m))
        );
        setStatusMsg(active ? 'Map enabled in Sandbox.' : 'Map disabled in Sandbox.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle sandbox');
      }
    },
    []
  );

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
      placementsHistory.reset([]);
      setViewResetKey((k) => k + 1);
      setToolMode('place');
      setSelectedIdx(null);
      setLibraryModalOpen(false);
      setPropertiesOpen(true);
      setObjectsModalOpen(true);
      setDirty(false);
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [spaArenaWidth, spaArenaHeight, isAdmin, player.id, player.username, placementsHistory.reset]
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

        const usedCommandBaseSeats = new Set<number>();
        const parsedSeats: Array<number | undefined> = list.map((p) => {
          const ov = p.overrides as Record<string, unknown> | undefined;
          const rawSeat = ov?.seatIndex ?? ov?.seat_index;
          const validSeat =
            typeof rawSeat === 'number' && Number.isInteger(rawSeat) && rawSeat >= 0 && rawSeat < 4
              ? rawSeat
              : undefined;
          const isBase =
            bpById.get(p.blueprintId)?.objectType === 'command_base' ||
            p.blueprint?.objectType === 'command_base';
          if (isBase && validSeat !== undefined) {
            usedCommandBaseSeats.add(validSeat);
          }
          return validSeat;
        });

        const mapped: EditorPlacement[] = list.map((p, idx) => {
          const isBase =
            bpById.get(p.blueprintId)?.objectType === 'command_base' ||
            p.blueprint?.objectType === 'command_base';
          let seatIndex = parsedSeats[idx];
          if (isBase && seatIndex === undefined) {
            for (let s = 0; s < 4; s++) {
              if (!usedCommandBaseSeats.has(s)) {
                seatIndex = s;
                usedCommandBaseSeats.add(s);
                break;
              }
            }
          }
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
        placementsHistory.reset(mapped);
        setViewResetKey((k) => k + 1);
        setToolMode(mapped.length > 0 ? 'select' : 'place');
        setSelectedIdx(mapped.length > 0 ? 0 : null);
        setPropertiesOpen(true);
        setObjectsModalOpen(true);
        setLibraryModalOpen(false);
        setDirty(false);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load map detail');
      }
    },
    [spaArenaWidth, spaArenaHeight, bpById, placementsHistory.reset]
  );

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
      placementsHistory.push((prev) => [...prev, created]);
      setSelectedIdx(newIndex);
      setDirty(true);
      setErrorMsg(null);
      setStatusMsg(null);
      if (objectsModalOpen) bringToFront('objects');
      return newIndex;
    },
    [brushBlueprintId, bpById, placements, placementsHistory.push, objectsModalOpen, bringToFront]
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

  const applyPlacementPatch = useCallback(
    (prev: EditorPlacement[], idx: number, patch: Partial<EditorPlacement>): EditorPlacement[] => {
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
    },
    [bpById]
  );

  const handlePatchPlacement = useCallback(
    (idx: number, patch: Partial<EditorPlacement>) => {
      placementsHistory.push((prev) => applyPlacementPatch(prev, idx, patch));
      setDirty(true);
      setStatusMsg(null);
    },
    [placementsHistory.push, applyPlacementPatch]
  );

  const handleReplacePlacement = useCallback(
    (idx: number, patch: Partial<EditorPlacement>) => {
      placementsHistory.replace((prev) => applyPlacementPatch(prev, idx, patch));
      setDirty(true);
      setStatusMsg(null);
    },
    [placementsHistory.replace, applyPlacementPatch]
  );

  const handleCommitHistorySnapshot = useCallback(() => {
    placementsHistory.push((prev) => prev.map((p) => ({ ...p })));
  }, [placementsHistory.push]);

  const handleUndo = useCallback(() => {
    if (!placementsHistory.canUndo) return;
    placementsHistory.undo();
    setDirty(true);
    setStatusMsg(null);
  }, [placementsHistory.canUndo, placementsHistory.undo]);

  const handleRedo = useCallback(() => {
    if (!placementsHistory.canRedo) return;
    placementsHistory.redo();
    setDirty(true);
    setStatusMsg(null);
  }, [placementsHistory.canRedo, placementsHistory.redo]);

  const handleRemovePlacement = useCallback(
    (idx: number) => {
      placementsHistory.push((prev) => {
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
    },
    [placementsHistory.push]
  );

  const handleDuplicateSelectedPlacement = useCallback(() => {
    if (selectedIdx === null) return;
    const src = placements[selectedIdx];
    if (!src) return;
    const bp = bpById.get(src.blueprintId);
    let assignedSeat = src.seatIndex;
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
        return;
      }
      assignedSeat = nextSeat;
    }

    const nextIdx = placements.length;
    let nextPosX = Math.max(20, Math.min(arenaW - 20, Math.round(src.posX + 40)));
    let nextPosY = Math.max(20, Math.min(arenaH - 20, Math.round(src.posY + 40)));
    let nextAngle = src.angle;
    if (src.parentKey && src.orbitRadius > 0) {
      const parent = placements.find((p) => p.localKey === src.parentKey);
      nextAngle = Number((src.angle + 0.35).toFixed(3));
      if (parent) {
        nextPosX = Math.max(
          20,
          Math.min(arenaW - 20, Math.round(parent.posX + Math.cos(nextAngle) * src.orbitRadius))
        );
        nextPosY = Math.max(
          20,
          Math.min(arenaH - 20, Math.round(parent.posY + Math.sin(nextAngle) * src.orbitRadius))
        );
      }
    }

    const clone: EditorPlacement = {
      ...src,
      localKey: `dup_${Date.now().toString(36)}_${nextIdx}`,
      placementId: 0,
      posX: nextPosX,
      posY: nextPosY,
      angle: nextAngle,
      seatIndex: assignedSeat,
    };
    placementsHistory.push((prev) => [...prev, clone]);
    setSelectedIdx(nextIdx);
    setDirty(true);
    setErrorMsg(null);
    setStatusMsg(null);
    if (objectsModalOpen) bringToFront('objects');
  }, [
    selectedIdx,
    placements,
    bpById,
    arenaW,
    arenaH,
    placementsHistory.push,
    objectsModalOpen,
    bringToFront,
  ]);

  const handleNudgeSelectedPlacement = useCallback(
    (dx: number, dy: number) => {
      if (selectedIdx === null) return;
      const src = placements[selectedIdx];
      if (!src) return;
      if (src.parentKey && src.orbitRadius > 0) {
        const parent = placements.find((p) => p.localKey === src.parentKey);
        if (parent) {
          const curX = parent.posX + Math.cos(src.angle) * src.orbitRadius;
          const curY = parent.posY + Math.sin(src.angle) * src.orbitRadius;
          const targetX = Math.max(20, Math.min(arenaW - 20, Math.round(curX + dx)));
          const targetY = Math.max(20, Math.min(arenaH - 20, Math.round(curY + dy)));
          const relX = targetX - parent.posX;
          const relY = targetY - parent.posY;
          handlePatchPlacement(selectedIdx, {
            posX: targetX,
            posY: targetY,
            orbitRadius: Math.max(20, Math.round(Math.hypot(relX, relY))),
            angle: Number(Math.atan2(relY, relX).toFixed(3)),
          });
          return;
        }
      }
      const nextX = Math.max(20, Math.min(arenaW - 20, Math.round(src.posX + dx)));
      const nextY = Math.max(20, Math.min(arenaH - 20, Math.round(src.posY + dy)));
      if (nextX === src.posX && nextY === src.posY) return;
      handlePatchPlacement(selectedIdx, { posX: nextX, posY: nextY });
    },
    [selectedIdx, placements, arenaW, arenaH, handlePatchPlacement]
  );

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
    const savedCount = placements.length;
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
      const [updatedMaps, savedDetail] = await Promise.all([
        fetchMaps('arena', false, true, isAdmin),
        res.map.placements ? Promise.resolve(res.map) : fetchMapDetail(savedId),
      ]);
      if (!mountedRef.current) return;
      setMaps(updatedMaps);
      onMapCountChange?.(updatedMaps.length);

      if (mapLoadSeqRef.current === saveSeq) {
        const metaSrc = savedDetail || res.map;
        setEditingMapId(savedId);
        setEditingMapOwnerId(metaSrc.ownerPlayerId ?? (isAdmin ? null : player.id));
        setEditingMapOwnerUsername(metaSrc.ownerUsername || (isAdmin ? '' : player.username));
        setEditingMapIsUniversal(metaSrc.isUniversal ?? isAdmin);
        setMapName(metaSrc.name || trimmedName);
        const syncedPlacements = metaSrc.placements || [];
        if (syncedPlacements.length === savedCount && savedCount > 0) {
          placementsHistory.replace((prev) =>
            prev.length === syncedPlacements.length
              ? prev.map((p, i) => ({
                  ...p,
                  placementId: syncedPlacements[i]?.placementId ?? p.placementId,
                }))
              : prev
          );
        }
        setDirty(false);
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

  const handleRequestDeleteMap = useCallback(
    (targetMapId: number) => {
      const found = maps.find((m) => m.id === targetMapId);
      const name =
        found?.name || (editingMapId === targetMapId ? mapName : `Map #${targetMapId}`);
      setPendingDeleteMap({ id: targetMapId, name });
    },
    [maps, editingMapId, mapName]
  );

  const handleConfirmDeleteMap = async () => {
    const target = pendingDeleteMap;
    if (!target) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteUniversalMap(target.id);
      const updatedMaps = await fetchMaps('arena', false, true, isAdmin);
      if (!mountedRef.current) return;
      setPendingDeleteMap(null);
      setMaps(updatedMaps);
      onMapCountChange?.(updatedMaps.length);
      onMapsChanged?.();

      if (editingMapId === target.id) {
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
        placementsHistory.reset([]);
        setViewResetKey((k) => k + 1);
        setToolMode('place');
        setSelectedIdx(null);
        setDirty(false);
      }
      setStatusMsg(`Deleted map #${target.id}.`);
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
        viewResetKey={viewResetKey}
        toolMode={toolMode}
        onChangeToolMode={setToolMode}
        snapGrid={snapGrid}
        onChangeSnapGrid={setSnapGrid}
        canUndo={placementsHistory.canUndo}
        canRedo={placementsHistory.canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onDuplicateSelected={handleDuplicateSelectedPlacement}
        onNudgeSelected={handleNudgeSelectedPlacement}
        onCommitHistorySnapshot={handleCommitHistorySnapshot}
        onReplacePlacement={handleReplacePlacement}
        saving={saving}
        dirty={dirty}
        propertiesOpen={propertiesOpen}
        objectsModalOpen={objectsModalOpen}
        hotkeysDisabled={
          libraryModalOpen ||
          pendingDeleteMap !== null ||
          commsModalOpen ||
          clientSettingsOpen
        }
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
              if (editingMapId !== null) handleRequestDeleteMap(editingMapId);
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
            onDuplicatePlacement={handleDuplicateSelectedPlacement}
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
        laneScope={laneScope}
        onLaneScopeChange={setLaneScope}
        authorFilter={authorFilter}
        onAuthorFilterChange={setAuthorFilter}
        sortBy={sortBy}
        onSortChange={setSortBy}
        devAuthors={devAuthors}
        onSelectMap={loadMapIntoEditor}
        onCloneToDraft={(id) => void handleCloneMapToDraft(id)}
        onToggleSandbox={(id, active) => void handleToggleMapSandbox(id, active)}
        onDeleteMap={handleRequestDeleteMap}
        onToggleUniversal={isAdmin ? handleToggleMapUniversal : undefined}
        onOpenNewModal={() => handleCreateNewMap()}
        onClose={() => setLibraryModalOpen(false)}
      />

      <ConfirmDeleteDialog
        open={pendingDeleteMap !== null}
        title="Delete Sector Map"
        description={
          pendingDeleteMap
            ? `Permanently delete "${pendingDeleteMap.name}" (Map #${pendingDeleteMap.id}) and all its placed objects from PostgreSQL?`
            : ''
        }
        confirmLabel="Delete Map"
        busy={saving}
        onCancel={() => setPendingDeleteMap(null)}
        onConfirm={handleConfirmDeleteMap}
      />
    </div>
  );
};
