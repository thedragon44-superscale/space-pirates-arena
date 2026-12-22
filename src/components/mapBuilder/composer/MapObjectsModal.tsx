// src/components/mapBuilder/composer/MapObjectsModal.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ARENA_SEAT_COLORS } from '../../../config/arenaSeats';
import { ENV_OBJECT_TYPE_META, EnvBlueprint } from '../../../services/envService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FloatingWindow } from '../../common/FloatingWindow';
import { MapBuilderSelect, MapBuilderSelectItem } from '../MapBuilderSelect';
import { EditorPlacement } from './composerTypes';

const NO_PARENT_SENTINEL = '__independent__';

interface BufferedNumericInputProps {
  value: number;
  min?: number;
  max?: number;
  fallback: number;
  allowNegative?: boolean;
  className?: string;
  onCommit: (next: number) => void;
}

const BufferedNumericInput: React.FC<BufferedNumericInputProps> = ({
  value,
  min,
  max,
  fallback,
  allowNegative = false,
  className,
  onCommit,
}) => {
  const [text, setText] = useState<string>(String(value));
  const [focused, setFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  const clampVal = (n: number): number => {
    let out = Number.isFinite(n) ? n : fallback;
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    return out;
  };

  return (
    <Input
      type="text"
      inputMode="decimal"
      value={focused ? text : String(value)}
      onFocus={() => {
        setFocused(true);
        setText(String(value));
      }}
      onChange={(e) => {
        const nextText = e.target.value;
        const pattern = allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/;
        if (!pattern.test(nextText)) return;
        setText(nextText);
        if (
          nextText === '' ||
          nextText === '-' ||
          nextText === '.' ||
          nextText === '-.' ||
          nextText.endsWith('.')
        ) {
          return;
        }
        const parsed = Number(nextText);
        if (!Number.isFinite(parsed)) return;
        if (
          (min === undefined || parsed >= min) &&
          (max === undefined || parsed <= max)
        ) {
          onCommit(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const trimmed = text.trim();
        if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
          setText(String(value));
          return;
        }
        const next = clampVal(Number(trimmed));
        setText(String(next));
        onCommit(next);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
};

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
  const blueprintOptions = useMemo<MapBuilderSelectItem[]>(() => {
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

  const placedObjectOptions = useMemo<MapBuilderSelectItem[]>(() => {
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

  const seatOptions = useMemo<MapBuilderSelectItem[]>(
    () =>
      [0, 1, 2, 3].map((sIdx) => ({
        value: String(sIdx),
        label: `Seat ${sIdx + 1} (S${sIdx + 1})`,
        dotColor: ARENA_SEAT_COLORS[sIdx],
        badge: `S${sIdx + 1}`,
        badgeColor: ARENA_SEAT_COLORS[sIdx],
      })),
    []
  );

  const selected = selectedIdx !== null ? placements[selectedIdx] ?? null : null;
  const selectedBp = selected ? bpById.get(selected.blueprintId) ?? null : null;
  const selectedMeta = selectedBp ? ENV_OBJECT_TYPE_META[selectedBp.objectType] : null;

  const brushBp = brushBlueprintId !== null ? bpById.get(brushBlueprintId) ?? null : null;
  const brushMeta = brushBp ? ENV_OBJECT_TYPE_META[brushBp.objectType] : null;

  const parentOptions = useMemo<MapBuilderSelectItem[]>(() => {
    const opts: MapBuilderSelectItem[] = [
      { value: NO_PARENT_SENTINEL, label: 'Independent (No Parent)' },
    ];
    const byKey = new Map<string, EditorPlacement>();
    for (const p of placements) byKey.set(p.localKey, p);

    const wouldCreateCycle = (candidateKey: string): boolean => {
      if (!selected) return false;
      let cur: string | null | undefined = candidateKey;
      const visited = new Set<string>([selected.localKey]);
      while (cur) {
        if (visited.has(cur)) return true;
        visited.add(cur);
        cur = byKey.get(cur)?.parentKey;
      }
      return false;
    };

    placements.forEach((other, oIdx) => {
      if (oIdx === selectedIdx) return;
      const obp = bpById.get(other.blueprintId);
      if (obp?.objectType === 'command_base') return;
      // Only allow root (non-parented) placements as orbital parents to match 2-pass resolution and prevent cycles
      // (preserve selected.parentKey if already set on a legacy map so it remains visible/detachable)
      const isCurrentParent = selected?.parentKey === other.localKey;
      if (!isCurrentParent && (other.parentKey || wouldCreateCycle(other.localKey))) return;
      const ometa = obp ? ENV_OBJECT_TYPE_META[obp.objectType] : null;
      opts.push({
        value: other.localKey,
        label: `Orbit #${oIdx + 1}: ${obp?.name || `BP #${other.blueprintId}`}`,
        dotColor: ometa?.color,
        badge: ometa?.short,
        badgeColor: ometa?.color,
      });
    });
    return opts;
  }, [placements, selectedIdx, selected, bpById]);

  const accentColor = selectedMeta?.color || brushMeta?.color || '#38bdf8';

  const inputClass =
    'h-7 w-full rounded-none px-2 bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] font-mono text-xs tabular-nums';

  return (
    <FloatingWindow
      title="Map Objects"
      subtitle={`${placements.length} placed on arena`}
      badge={
        selectedMeta ? (
          <Badge
            variant="outline"
            className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] shrink-0"
            style={{ color: selectedMeta.color }}
          >
            {selectedMeta.short}
          </Badge>
        ) : brushMeta ? (
          <Badge
            variant="outline"
            className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] shrink-0"
            style={{ color: brushMeta.color }}
          >
            {brushMeta.short}
          </Badge>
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
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onRemovePlacement(selectedIdx)}
            className="w-full rounded-none bg-[var(--spa-crimson)]/12 hover:bg-[var(--spa-crimson)]/25 border-[var(--spa-crimson)]/40 text-[var(--spa-crimson)] font-mono font-bold text-[11px] uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer"
          >
            <Trash2 className="size-3.5" />
            <span>Remove Object #{selectedIdx + 1}</span>
          </Button>
        ) : undefined
      }
    >
      <div className="p-3.5 flex flex-col gap-3.5 text-xs font-mono">
        {/* Section 1: Placement Blueprint Brush */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
              Placement Blueprint
            </Label>
            <span className="text-[9px] text-[var(--spa-text-muted)]">Click arena to place</span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex-1 min-w-0">
              <MapBuilderSelect
                value={brushBlueprintId !== null ? String(brushBlueprintId) : ''}
                options={blueprintOptions}
                onValueChange={(val) => onChangeBrushBlueprintId(Number(val))}
                ariaLabel="Placement Blueprint"
                placeholder="Choose blueprint..."
                emptyText="No blueprints yet — create one in Tab 1"
                disabled={blueprints.length === 0}
                title="Object blueprint used for click-to-place and Add Object"
                triggerClassName="border-[var(--spa-amber)]/40"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={brushBlueprintId === null}
              onClick={onAddObject}
              className="h-8 rounded-none px-2.5 bg-[var(--spa-cyan)]/16 hover:bg-[var(--spa-cyan)]/28 border-[var(--spa-cyan)]/50 text-[var(--spa-cyan)] font-display text-[11px] font-bold uppercase tracking-[0.08em] transition-colors duration-75 ease-linear cursor-pointer shrink-0"
              title={brushBp ? `Place ${brushBp.name} on arena` : 'Select a blueprint first'}
            >
              <Plus className="size-3.5" />
              <span>Add</span>
            </Button>
          </div>
        </div>

        {/* Section 2: Placed Objects Dropdown (Two-Way Canvas Sync) */}
        <div className="flex flex-col gap-1.5 pt-3 border-t border-[var(--spa-border-subtle)]">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
              Placed Objects ({placements.length})
            </Label>
            {selectedIdx !== null && (
              <button
                type="button"
                onClick={() => onSelectIdx(null)}
                className="text-[10px] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer transition-colors duration-75 ease-linear"
              >
                Deselect
              </button>
            )}
          </div>

          <MapBuilderSelect
            value={selectedIdx !== null ? String(selectedIdx) : ''}
            options={placedObjectOptions}
            onValueChange={(val) => {
              const idx = Number(val);
              if (Number.isInteger(idx) && idx >= 0 && idx < placements.length) {
                onSelectIdx(idx);
              }
            }}
            ariaLabel="Select Placed Map Object"
            placeholder="Select a placed object..."
            emptyText="No objects placed on this map yet"
            title="Select a placed object on the map"
            triggerClassName="border-[var(--spa-cyan)]/40"
          />
        </div>

        {/* Section 3: Selected Placement Inspector */}
        <div className="pt-3 border-t border-[var(--spa-border-subtle)] flex flex-col gap-3">
          {!selected || selectedIdx === null ? (
            <div className="p-3 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] text-[11px] font-sans text-[var(--spa-text-secondary)] leading-relaxed">
              Select a placed object from{' '}
              <span className="text-[var(--spa-text-primary)] font-semibold">Placed Objects</span> above or click
              one on the arena canvas to adjust its coordinates, scale, drift, or orbital parent
              link.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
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
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Pos X</Label>
                  <Input
                    type="number"
                    value={Math.round(selected.posX)}
                    onChange={(e) =>
                      onPatchPlacement(selectedIdx, { posX: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Pos Y</Label>
                  <Input
                    type="number"
                    value={Math.round(selected.posY)}
                    onChange={(e) =>
                      onPatchPlacement(selectedIdx, { posY: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              {selectedBp?.objectType === 'command_base' && (
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono font-bold uppercase text-[var(--spa-cyan)]">
                    Assigned Commander Seat
                  </Label>
                  <MapBuilderSelect
                    value={String(selected.seatIndex ?? 0)}
                    options={seatOptions}
                    onValueChange={(val) => {
                      const sIdx = Number(val);
                      if (Number.isInteger(sIdx) && sIdx >= 0 && sIdx < 4) {
                        onPatchPlacement(selectedIdx, { seatIndex: sIdx });
                      }
                    }}
                    ariaLabel="Assigned Commander Seat"
                    title="Assign which player/commander seat owns this Command Base"
                    triggerClassName="border-[var(--spa-cyan)]/40"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                        Proportional Scale
                      </Label>
                      <BufferedNumericInput
                        min={0.2}
                        max={4.0}
                        fallback={1}
                        value={selected.scale}
                        onCommit={(scale) => onPatchPlacement(selectedIdx, { scale })}
                        className={cn(inputClass, 'text-[var(--spa-cyan)]')}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Angle (rad)</Label>
                      <BufferedNumericInput
                        allowNegative
                        fallback={0}
                        value={Number(selected.angle.toFixed(2))}
                        onCommit={(angle) => onPatchPlacement(selectedIdx, { angle })}
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Drift Vel X</Label>
                      <BufferedNumericInput
                        allowNegative
                        fallback={0}
                        value={selected.velX}
                        onCommit={(velX) => onPatchPlacement(selectedIdx, { velX })}
                        className={inputClass}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Drift Vel Y</Label>
                      <BufferedNumericInput
                        allowNegative
                        fallback={0}
                        value={selected.velY}
                        onCommit={(velY) => onPatchPlacement(selectedIdx, { velY })}
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {/* Orbital Parent Link (never available for Command Bases) */}
                  {selectedBp?.objectType !== 'command_base' && (
                  <div className="pt-2.5 border-t border-[var(--spa-border-subtle)] flex flex-col gap-2">
                    <Label className="text-[10px] font-mono uppercase font-bold text-[var(--spa-amber)]">
                      Orbital Moon Link
                    </Label>
                    <MapBuilderSelect
                      value={selected.parentKey || NO_PARENT_SENTINEL}
                      options={parentOptions}
                      onValueChange={(val) => {
                        const key = val === NO_PARENT_SENTINEL ? null : val;
                        onPatchPlacement(selectedIdx, {
                          parentKey: key,
                          orbitRadius: key ? Math.max(120, selected.orbitRadius || 220) : 0,
                          orbitSpeed: key ? selected.orbitSpeed || 0.005 : 0,
                        });
                      }}
                      ariaLabel="Orbital Parent Placement"
                      title="Attach to orbital parent placement"
                      triggerClassName="border-[var(--spa-amber)]/40"
                    />

                    {selected.parentKey && (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="flex flex-col gap-1">
                          <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Orbit R</Label>
                          <BufferedNumericInput
                            min={60}
                            fallback={200}
                            value={selected.orbitRadius}
                            onCommit={(orbitRadius) =>
                              onPatchPlacement(selectedIdx, { orbitRadius })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Orbit Spd</Label>
                          <BufferedNumericInput
                            allowNegative
                            fallback={0}
                            value={selected.orbitSpeed}
                            onCommit={(orbitSpeed) =>
                              onPatchPlacement(selectedIdx, { orbitSpeed })
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  )}
            </>
          )}
        </div>
      </div>
    </FloatingWindow>
  );
};
