// src/components/mapBuilder/composer/MapObjectsModal.tsx
import React, { useMemo } from 'react';
import { ARENA_SEAT_COLORS } from '../../../config/arenaSeats';
import { ENV_OBJECT_TYPE_META, EnvBlueprint } from '../../../services/envService';
import { FloatingWindow } from '../../common/FloatingWindow';
import { GlassSelect, GlassSelectOption } from '../../common/GlassSelect';
import { IconPlus, IconTrash } from '../../common/TacticalIcons';
import { EditorPlacement } from './composerTypes';

export interface MapObjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  zIndex: number;
  onFocus: () => void;
  blueprints: EnvBlueprint[];
  bpById: Map<number, EnvBlueprint>;
  brushBlueprintId: number | null;
  placements: EditorPlacement[];
  selectedIdx: number | null;
  onChangeBrushBlueprintId: (bpId: number) => void;
  onAddObject: () => void;
  onSelectIdx: (idx: number | null) => void;
  onPatchPlacement: (idx: number, patch: Partial<EditorPlacement>) => void;
  onRemovePlacement: (idx: number) => void;
}

export const MapObjectsModal: React.FC<MapObjectsModalProps> = ({
  isOpen,
  onClose,
  boundsRef,
  zIndex,
  onFocus,
  blueprints,
  bpById,
  brushBlueprintId,
  placements,
  selectedIdx,
  onChangeBrushBlueprintId,
  onAddObject,
  onSelectIdx,
  onPatchPlacement,
  onRemovePlacement,
}) => {
  const blueprintOptions = useMemo<GlassSelectOption[]>(() => {
    return blueprints.map((bp) => {
      const meta = ENV_OBJECT_TYPE_META[bp.objectType];
      return {
        value: String(bp.blueprintId),
        label: bp.name,
        dotColor: meta.color,
        badge: meta.short,
        badgeColor: meta.color,
        meta: `R:${Math.round(bp.boundingRadius)}`,
      };
    });
  }, [blueprints]);

  const placedObjectOptions = useMemo<GlassSelectOption[]>(() => {
    return placements.map((p, idx) => {
      const bp = bpById.get(p.blueprintId);
      const meta = bp ? ENV_OBJECT_TYPE_META[bp.objectType] : null;
      const isBase = bp?.objectType === 'command_base';
      const seatColor =
        isBase && p.seatIndex !== undefined ? ARENA_SEAT_COLORS[p.seatIndex] : undefined;
      return {
        value: String(idx),
        label: `#${idx + 1} · ${bp?.name || `BP #${p.blueprintId}`}`,
        dotColor: seatColor || meta?.color || '#38bdf8',
        badge:
          isBase && p.seatIndex !== undefined
            ? `S${p.seatIndex + 1}`
            : p.parentKey
            ? 'ORBIT'
            : meta?.short,
        badgeColor: seatColor || (p.parentKey ? '#fbbf24' : meta?.color),
        meta: `(${Math.round(p.posX)},${Math.round(p.posY)})`,
      };
    });
  }, [placements, bpById]);

  const selected = selectedIdx !== null ? placements[selectedIdx] ?? null : null;
  const selectedBp = selected ? bpById.get(selected.blueprintId) ?? null : null;
  const selectedMeta = selectedBp ? ENV_OBJECT_TYPE_META[selectedBp.objectType] : null;

  const brushBp = brushBlueprintId !== null ? bpById.get(brushBlueprintId) ?? null : null;
  const brushMeta = brushBp ? ENV_OBJECT_TYPE_META[brushBp.objectType] : null;

  const accentColor = selectedMeta?.color || brushMeta?.color || '#38bdf8';

  const inputClass =
    'w-full px-2 py-1 rounded-lg bg-[#040814]/85 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-slate-100 font-mono text-xs transition';

  return (
    <FloatingWindow
      title="Map Objects"
      subtitle={`${placements.length} placed on arena`}
      badge={
        selectedMeta ? (
          <span
            className="px-1.5 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[9px] font-mono font-bold uppercase shrink-0"
            style={{ color: selectedMeta.color }}
          >
            {selectedMeta.short}
          </span>
        ) : brushMeta ? (
          <span
            className="px-1.5 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[9px] font-mono font-bold uppercase shrink-0"
            style={{ color: brushMeta.color }}
          >
            {brushMeta.short}
          </span>
        ) : undefined
      }
      accentColor={accentColor}
      isOpen={isOpen}
      onClose={onClose}
      defaultAnchor="top-left"
      defaultOffset={{ x: 16, y: 16 }}
      boundsRef={boundsRef}
      zIndex={zIndex}
      onFocus={onFocus}
      widthClass="w-[340px]"
      maxHeightClass="max-h-[calc(100%-32px)]"
      footer={
        selected && selectedIdx !== null ? (
          <button
            type="button"
            onClick={() => onRemovePlacement(selectedIdx)}
            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-mono font-bold text-[11px] uppercase tracking-wider cursor-pointer transition"
          >
            <IconTrash size={12} />
            <span>Remove Object #{selectedIdx + 1}</span>
          </button>
        ) : undefined
      }
    >
      <div className="p-3.5 flex flex-col gap-3.5 text-xs font-mono">
        {/* Section 1: Placement Blueprint Brush */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Placement Blueprint
            </span>
            <span className="text-[9px] text-slate-500">Click arena to place</span>
          </div>

          <div className="flex items-center gap-1.5">
            <GlassSelect
              value={brushBlueprintId !== null ? String(brushBlueprintId) : ''}
              options={blueprintOptions}
              onChange={(val) => onChangeBrushBlueprintId(Number(val))}
              placeholder="Choose blueprint..."
              emptyText="No blueprints yet — create one in Tab 1"
              disabled={blueprints.length === 0}
              accent="amber"
              size="sm"
              className="flex-1 min-w-0"
              title="Object blueprint used for click-to-place and Add Object"
            />
            <button
              type="button"
              disabled={brushBlueprintId === null}
              onClick={onAddObject}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-cyan-500/18 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-200 font-display text-[11px] font-bold uppercase tracking-[0.06em] cursor-pointer disabled:opacity-40 transition shrink-0"
              title={brushBp ? `Place ${brushBp.name} on arena` : 'Select a blueprint first'}
            >
              <IconPlus size={12} />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Section 2: Placed Objects Dropdown (Two-Way Canvas Sync) */}
        <div className="flex flex-col gap-1.5 pt-3 border-t border-white/[0.08]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Placed Objects ({placements.length})
            </span>
            {selectedIdx !== null && (
              <button
                type="button"
                onClick={() => onSelectIdx(null)}
                className="text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer transition"
              >
                Deselect
              </button>
            )}
          </div>

          <GlassSelect
            value={selectedIdx !== null ? String(selectedIdx) : ''}
            options={placedObjectOptions}
            onChange={(val) => {
              const idx = Number(val);
              if (Number.isInteger(idx) && idx >= 0 && idx < placements.length) {
                onSelectIdx(idx);
              }
            }}
            placeholder="Select a placed object..."
            emptyText="No objects placed on this map yet"
            accent="cyan"
            size="sm"
            className="w-full"
            title="Select a placed object on the map"
          />
        </div>

        {/* Section 3: Selected Placement Inspector */}
        <div className="pt-3 border-t border-white/[0.08] flex flex-col gap-3">
          {!selected || selectedIdx === null ? (
            <div className="p-3 rounded-xl glass-recessed text-[11px] font-sans text-slate-400 leading-relaxed">
              Select a placed object from <span className="text-slate-200 font-semibold">Placed Objects</span>{' '}
              above or click one on the arena canvas to adjust its coordinates, scale, drift, or
              orbital parent link.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-100 truncate">
                  #{selectedIdx + 1} · {selectedBp?.name || `Blueprint #${selected.blueprintId}`}
                </span>
                {selectedMeta && (
                  <span
                    className="text-[9px] font-bold uppercase shrink-0"
                    style={{ color: selectedMeta.color }}
                  >
                    {selectedMeta.label}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500">Pos X</span>
                  <input
                    type="number"
                    value={Math.round(selected.posX)}
                    onChange={(e) =>
                      onPatchPlacement(selectedIdx, { posX: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500">Pos Y</span>
                  <input
                    type="number"
                    value={Math.round(selected.posY)}
                    onChange={(e) =>
                      onPatchPlacement(selectedIdx, { posY: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                </label>
              </div>

              {selectedBp?.objectType === 'command_base' ? (
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase text-cyan-300">
                      Assigned Commander Seat
                    </span>
                    <GlassSelect
                      value={String(selected.seatIndex ?? 0)}
                      options={[0, 1, 2, 3].map((sIdx) => ({
                        value: String(sIdx),
                        label: `Seat ${sIdx + 1} (S${sIdx + 1})`,
                        dotColor: ARENA_SEAT_COLORS[sIdx],
                        badge: `S${sIdx + 1}`,
                        badgeColor: ARENA_SEAT_COLORS[sIdx],
                      }))}
                      onChange={(val) => {
                        const sIdx = Number(val);
                        if (Number.isInteger(sIdx) && sIdx >= 0 && sIdx < 4) {
                          onPatchPlacement(selectedIdx, { seatIndex: sIdx });
                        }
                      }}
                      accent="cyan"
                      size="sm"
                      className="w-full"
                      title="Assign which player/commander seat owns this Command Base"
                    />
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-slate-500">Orientation Angle (rad)</span>
                    <input
                      type="number"
                      step="0.1"
                      value={Number(selected.angle.toFixed(2))}
                      onChange={(e) =>
                        onPatchPlacement(selectedIdx, { angle: Number(e.target.value) || 0 })
                      }
                      className={inputClass}
                    />
                  </label>

                  <div className="p-2 rounded-lg bg-cyan-500/8 border border-cyan-400/20 text-[10px] font-sans text-slate-300 leading-relaxed">
                    <strong className="text-cyan-200">Locked Aesthetic Preset:</strong> Uniform
                    hitbox, vitals &amp; offload radius in Base Defense. Also defines the spawn
                    anchor for <strong className="text-amber-200">Flagship Battle</strong>.
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-slate-500">Proportional Scale</span>
                      <input
                        type="number"
                        step="0.05"
                        min="0.2"
                        max="4.0"
                        value={selected.scale}
                        onChange={(e) =>
                          onPatchPlacement(selectedIdx, {
                            scale: Math.max(0.2, Math.min(4.0, Number(e.target.value) || 1)),
                          })
                        }
                        className={`${inputClass} text-sky-300`}
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-slate-500">Angle (rad)</span>
                      <input
                        type="number"
                        step="0.1"
                        value={Number(selected.angle.toFixed(2))}
                        onChange={(e) =>
                          onPatchPlacement(selectedIdx, { angle: Number(e.target.value) || 0 })
                        }
                        className={inputClass}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-slate-500">Drift Vel X</span>
                      <input
                        type="number"
                        step="0.1"
                        value={selected.velX}
                        onChange={(e) =>
                          onPatchPlacement(selectedIdx, { velX: Number(e.target.value) || 0 })
                        }
                        className={inputClass}
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-slate-500">Drift Vel Y</span>
                      <input
                        type="number"
                        step="0.1"
                        value={selected.velY}
                        onChange={(e) =>
                          onPatchPlacement(selectedIdx, { velY: Number(e.target.value) || 0 })
                        }
                        className={inputClass}
                      />
                    </label>
                  </div>

                  {/* Orbital Parent Link */}
                  <div className="pt-2.5 border-t border-white/[0.08] flex flex-col gap-2">
                    <span className="text-[10px] uppercase font-bold text-amber-300">
                      Orbital Moon Link
                    </span>
                    <GlassSelect
                      value={selected.parentKey || ''}
                      options={[
                        { value: '', label: 'Independent (No Parent)' },
                        ...placements
                          .map((other, oIdx) => {
                            if (oIdx === selectedIdx) return null;
                            const obp = bpById.get(other.blueprintId);
                            if (obp?.objectType === 'command_base') return null;
                            const ometa = obp ? ENV_OBJECT_TYPE_META[obp.objectType] : null;
                            return {
                              value: other.localKey,
                              label: `Orbit #${oIdx + 1}: ${obp?.name || `BP #${other.blueprintId}`}`,
                              dotColor: ometa?.color,
                              badge: ometa?.short,
                              badgeColor: ometa?.color,
                            };
                          })
                          .filter((opt): opt is NonNullable<typeof opt> => opt !== null),
                      ]}
                      onChange={(val) => {
                        const key = val || null;
                        onPatchPlacement(selectedIdx, {
                          parentKey: key,
                          orbitRadius: key ? Math.max(120, selected.orbitRadius || 220) : 0,
                          orbitSpeed: key ? selected.orbitSpeed || 0.005 : 0,
                        });
                      }}
                      accent="amber"
                      size="sm"
                      className="w-full"
                      title="Attach to orbital parent placement"
                    />

                    {selected.parentKey && (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] text-slate-500">Orbit R</span>
                          <input
                            type="number"
                            min="60"
                            value={selected.orbitRadius}
                            onChange={(e) =>
                              onPatchPlacement(selectedIdx, {
                                orbitRadius: Math.max(60, Number(e.target.value) || 200),
                              })
                            }
                            className={inputClass}
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] text-slate-500">Orbit Spd</span>
                          <input
                            type="number"
                            step="0.001"
                            value={selected.orbitSpeed}
                            onChange={(e) =>
                              onPatchPlacement(selectedIdx, {
                                orbitSpeed: Number(e.target.value) || 0,
                              })
                            }
                            className={inputClass}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </FloatingWindow>
  );
};
