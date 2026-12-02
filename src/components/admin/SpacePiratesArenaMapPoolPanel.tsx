// src/components/casino/admin/SpacePiratesArenaMapPoolPanel.tsx
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ENV_OBJECT_TYPE_META,
  EnvBlueprint,
  MapEnvSpawnPoolEntry,
  deleteMapEnvSpawnPoolEntry,
  fetchEnvBlueprints,
  fetchMapEnvSpawnPool,
  saveMapEnvSpawnPoolEntry,
  updateMapFloatingSettings,
} from '../../services/envService';
import { MapDefinition, fetchMaps } from '../../services/mapService';
import { GlassSelect, GlassSelectOption } from '../common/GlassSelect';
import { IconPlus, IconTrash } from '../common/TacticalIcons';

export interface SpacePiratesArenaMapPoolPanelProps {
  onChanged?: () => void;
}

export const SpacePiratesArenaMapPoolPanel: React.FC<SpacePiratesArenaMapPoolPanelProps> = ({
  onChanged,
}) => {
  const [maps, setMaps] = useState<MapDefinition[]>([]);
  const [blueprints, setBlueprints] = useState<EnvBlueprint[]>([]);
  const [selectedMapId, setSelectedMapId] = useState<number>(0);
  const [poolEntries, setPoolEntries] = useState<MapEnvSpawnPoolEntry[]>([]);
  const [selectedBpId, setSelectedBpId] = useState<number>(0);

  const [maxFloat, setMaxFloat] = useState<number>(4);
  const [spawnIntervalSec, setSpawnIntervalSec] = useState<number>(18);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadBase = useCallback(async () => {
    try {
      const [arenaMaps, bps] = await Promise.all([fetchMaps('arena'), fetchEnvBlueprints()]);
      setMaps(arenaMaps);
      setBlueprints(bps.filter((b) => b.isEnabled));
      if (arenaMaps.length > 0 && selectedMapId === 0) {
        setSelectedMapId(arenaMaps[0].id);
        setMaxFloat(arenaMaps[0].maxFloatingObjects ?? 4);
        setSpawnIntervalSec(arenaMaps[0].floatSpawnIntervalSec ?? 18);
      }
      if (bps.length > 0 && selectedBpId === 0) {
        setSelectedBpId(bps[0].blueprintId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Arena maps');
    }
  }, [selectedMapId, selectedBpId]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const loadPool = useCallback(async (mapId: number) => {
    if (mapId <= 0) {
      setPoolEntries([]);
      return;
    }
    try {
      const list = await fetchMapEnvSpawnPool(mapId);
      setPoolEntries(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load map floating pool');
    }
  }, []);

  useEffect(() => {
    if (selectedMapId <= 0) return;
    const m = maps.find((item) => item.id === selectedMapId);
    if (m) {
      setMaxFloat(m.maxFloatingObjects ?? 4);
      setSpawnIntervalSec(m.floatSpawnIntervalSec ?? 18);
    }
    loadPool(selectedMapId);
  }, [selectedMapId, maps, loadPool]);

  const mapOptions = useMemo<GlassSelectOption[]>(
    () =>
      maps.map((m) => ({
        value: String(m.id),
        label: `${m.name} (${Math.round(m.width)}×${Math.round(m.height)})`,
        dotColor: '#38bdf8',
      })),
    [maps]
  );

  const blueprintOptions = useMemo<GlassSelectOption[]>(
    () =>
      blueprints.map((bp) => ({
        value: String(bp.blueprintId),
        label: bp.name,
        badge: ENV_OBJECT_TYPE_META[bp.objectType]?.short || bp.objectType,
        dotColor: ENV_OBJECT_TYPE_META[bp.objectType]?.color || '#94a3b8',
      })),
    [blueprints]
  );

  const bpById = useMemo(() => {
    const map = new Map<number, EnvBlueprint>();
    for (const bp of blueprints) map.set(bp.blueprintId, bp);
    return map;
  }, [blueprints]);

  const handleSaveFloatingSettings = async () => {
    if (selectedMapId <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updateMapFloatingSettings(selectedMapId, maxFloat, spawnIntervalSec);
      setMaps((prev) =>
        prev.map((m) =>
          m.id === selectedMapId
            ? { ...m, maxFloatingObjects: maxFloat, floatSpawnIntervalSec: spawnIntervalSec }
            : m
        )
      );
      setStatusMsg('Saved map floating cap & interval.');
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save floating settings');
    } finally {
      setBusy(false);
    }
  };

  const handleAddEntry = async () => {
    if (selectedMapId <= 0 || selectedBpId <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await saveMapEnvSpawnPoolEntry({
        mapId: selectedMapId,
        blueprintId: selectedBpId,
        spawnWeight: 10,
        maxConcurrent: 2,
        scaleOverride: null,
        speedMin: null,
        speedMax: null,
        minWraps: null,
        maxWraps: null,
        isEnabled: true,
      });
      await loadPool(selectedMapId);
      setStatusMsg('Added blueprint to map floating pool.');
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add pool entry');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateEntry = async (
    entry: MapEnvSpawnPoolEntry,
    patch: Partial<MapEnvSpawnPoolEntry>
  ) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const next = { ...entry, ...patch };
      await saveMapEnvSpawnPoolEntry({
        poolId: next.poolId,
        mapId: next.mapId,
        blueprintId: next.blueprintId,
        spawnWeight: next.spawnWeight,
        maxConcurrent: next.maxConcurrent,
        scaleOverride: next.scaleOverride,
        speedMin: next.speedMin,
        speedMax: next.speedMax,
        minWraps: next.minWraps,
        maxWraps: next.maxWraps,
        isEnabled: next.isEnabled,
      });
      await loadPool(selectedMapId);
      setStatusMsg('Updated pool entry.');
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update pool entry');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEntry = async (poolId: number) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteMapEnvSpawnPoolEntry(poolId);
      await loadPool(selectedMapId);
      setStatusMsg('Removed pool entry.');
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete pool entry');
    } finally {
      setBusy(false);
    }
  };

  const numCls =
    'h-7 px-1.5 rounded-md bg-[#040814]/90 border border-white/10 focus:border-sky-400/60 focus:outline-none text-slate-100 font-mono text-[11px]';

  if (maps.length === 0) {
    return (
      <div className="py-8 text-center text-xs font-mono text-slate-400">
        No Arena maps found. Create an Arena map in the Universal Map Builder first.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Map Selector + Floating Cap/Interval */}
      <div className="rounded-xl bg-[#040814]/60 border border-white/[0.08] p-3 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-0.5 min-w-[220px] flex-1">
          <span className="text-[9px] font-mono uppercase text-sky-300">Arena Map</span>
          <GlassSelect
            value={String(selectedMapId)}
            options={mapOptions}
            onChange={(val) => setSelectedMapId(Number(val))}
            accent="cyan"
            size="sm"
            className="w-full"
          />
        </div>

        <label className="flex flex-col gap-0.5 text-[9px]">
          <span className="font-mono uppercase text-amber-300">Max Floaters</span>
          <input
            type="number"
            min="0"
            max="30"
            value={maxFloat}
            onChange={(e) => setMaxFloat(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
            className={`${numCls} w-20 text-amber-300 font-bold`}
          />
        </label>

        <label className="flex flex-col gap-0.5 text-[9px]">
          <span className="font-mono uppercase text-slate-400">Spawn Interval (s)</span>
          <input
            type="number"
            min="1"
            max="300"
            value={spawnIntervalSec}
            onChange={(e) =>
              setSpawnIntervalSec(Math.max(1, Math.floor(Number(e.target.value) || 1)))
            }
            className={`${numCls} w-24`}
          />
        </label>

        <button
          type="button"
          disabled={busy}
          onClick={handleSaveFloatingSettings}
          className="h-7 px-3 rounded-md bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer transition"
        >
          Save Cap
        </button>
      </div>

      {/* Add Blueprint to Map Pool */}
      <div className="flex flex-wrap items-center gap-2">
        <GlassSelect
          value={String(selectedBpId)}
          options={blueprintOptions}
          onChange={(val) => setSelectedBpId(Number(val))}
          accent="cyan"
          size="sm"
          className="w-60"
        />
        <button
          type="button"
          disabled={busy || selectedBpId <= 0}
          onClick={handleAddEntry}
          className="inline-flex items-center gap-1 h-7 px-3 rounded-md bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer transition"
        >
          <IconPlus size={11} />
          <span>Add to Map Pool</span>
        </button>

        {errorMsg && <span className="text-[10px] font-mono text-rose-300 ml-auto">{errorMsg}</span>}
        {!errorMsg && statusMsg && (
          <span className="text-[10px] font-mono text-emerald-300 ml-auto">{statusMsg}</span>
        )}
      </div>

      {/* Strict Per-Map Pool Table */}
      <div className="flex flex-col gap-1.5">
        {poolEntries.length === 0 ? (
          <div className="py-6 text-center rounded-xl border border-dashed border-white/10 text-xs font-mono text-slate-500">
            No floating objects configured for this map. Only permanent landmarks will appear.
          </div>
        ) : (
          poolEntries.map((entry) => {
            const bp = entry.blueprint || bpById.get(entry.blueprintId);
            const meta = bp ? ENV_OBJECT_TYPE_META[bp.objectType] : null;
            return (
              <div
                key={entry.poolId}
                className="px-3 py-2 rounded-lg bg-white/[0.025] border border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta?.color || '#94a3b8' }}
                  />
                  <span className="font-semibold text-white truncate">
                    {bp?.name || `Blueprint #${entry.blueprintId}`}
                  </span>
                  <span className="text-[9px] font-mono uppercase text-slate-400">
                    {meta?.short || 'Object'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                  <label className="inline-flex items-center gap-1" title="Weighted spawn chance">
                    <span className="text-slate-400">Wt</span>
                    <input
                      type="number"
                      min="1"
                      max="500"
                      defaultValue={entry.spawnWeight}
                      onBlur={(e) => {
                        const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
                        if (val !== entry.spawnWeight) {
                          handleUpdateEntry(entry, { spawnWeight: val });
                        }
                      }}
                      className={`${numCls} w-14`}
                    />
                  </label>

                  <label className="inline-flex items-center gap-1" title="Max concurrent instances">
                    <span className="text-slate-400">Max</span>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      defaultValue={entry.maxConcurrent}
                      onBlur={(e) => {
                        const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
                        if (val !== entry.maxConcurrent) {
                          handleUpdateEntry(entry, { maxConcurrent: val });
                        }
                      }}
                      className={`${numCls} w-14`}
                    />
                  </label>

                  <label className="inline-flex items-center gap-1" title="Scale override (blank = blueprint default)">
                    <span className="text-slate-400">Scale</span>
                    <input
                      type="number"
                      min="0.2"
                      max="3"
                      step="0.05"
                      placeholder="auto"
                      defaultValue={entry.scaleOverride ?? ''}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const val = raw === '' ? null : Math.max(0.2, Number(raw) || 1);
                        if (val !== entry.scaleOverride) {
                          handleUpdateEntry(entry, { scaleOverride: val });
                        }
                      }}
                      className={`${numCls} w-16`}
                    />
                  </label>

                  <label className="inline-flex items-center gap-1" title="Min drift speed override">
                    <span className="text-slate-400">SpdMin</span>
                    <input
                      type="number"
                      min="0"
                      max="20"
                      step="0.1"
                      placeholder="auto"
                      defaultValue={entry.speedMin ?? ''}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const val = raw === '' ? null : Math.max(0, Number(raw) || 0);
                        if (val !== entry.speedMin) {
                          handleUpdateEntry(entry, { speedMin: val });
                        }
                      }}
                      className={`${numCls} w-16`}
                    />
                  </label>

                  <label className="inline-flex items-center gap-1" title="Max drift speed override">
                    <span className="text-slate-400">SpdMax</span>
                    <input
                      type="number"
                      min="0"
                      max="20"
                      step="0.1"
                      placeholder="auto"
                      defaultValue={entry.speedMax ?? ''}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const val = raw === '' ? null : Math.max(0, Number(raw) || 0);
                        if (val !== entry.speedMax) {
                          handleUpdateEntry(entry, { speedMax: val });
                        }
                      }}
                      className={`${numCls} w-16`}
                    />
                  </label>

                  <label className="inline-flex items-center gap-1" title="Min screen wraps before despawn">
                    <span className="text-slate-400">Wraps</span>
                    <input
                      type="number"
                      min="0"
                      max="20"
                      placeholder="min"
                      defaultValue={entry.minWraps ?? ''}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const val = raw === '' ? null : Math.max(0, Math.floor(Number(raw) || 0));
                        if (val !== entry.minWraps) {
                          handleUpdateEntry(entry, { minWraps: val });
                        }
                      }}
                      className={`${numCls} w-12`}
                    />
                    <span className="text-slate-600">–</span>
                    <input
                      type="number"
                      min="0"
                      max="20"
                      placeholder="max"
                      defaultValue={entry.maxWraps ?? ''}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const val = raw === '' ? null : Math.max(0, Math.floor(Number(raw) || 0));
                        if (val !== entry.maxWraps) {
                          handleUpdateEntry(entry, { maxWraps: val });
                        }
                      }}
                      className={`${numCls} w-12`}
                    />
                  </label>

                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={entry.isEnabled}
                      onChange={(e) => handleUpdateEntry(entry, { isEnabled: e.target.checked })}
                      className="accent-cyan-400 cursor-pointer"
                    />
                    <span className="text-slate-300">On</span>
                  </label>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDeleteEntry(entry.poolId)}
                    title="Remove from map pool"
                    className="p-1.5 rounded bg-rose-500/10 hover:bg-rose-500/25 border border-rose-400/30 text-rose-300 cursor-pointer transition"
                  >
                    <IconTrash size={11} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
