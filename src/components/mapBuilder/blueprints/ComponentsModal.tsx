// src/components/mapBuilder/blueprints/ComponentsModal.tsx
import React, { useId, useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ClusterSlotTier, EnvComponentKind, EnvComponentSpec } from '../../../services/envService';
import { SPAResource } from '../../../services/spaService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { FloatingWindow } from '../../common/FloatingWindow';
import { ColorSwatchPicker } from '../../common/color/ColorSwatchPicker';
import { MapBuilderSelect, MapBuilderSelectItem } from '../MapBuilderSelect';
import { COMPONENT_KIND_META, PLACEMENT_COMPONENT_OPTIONS } from './componentMeta';

const TIER_COLORS: Record<string, string> = {
  common: '#d97706',
  mid: '#a855f7',
  rare: '#38bdf8',
  any: '#facc15',
};

const SLOT_TIER_OPTIONS: readonly MapBuilderSelectItem[] = [
  { value: 'common', label: 'Common', dotColor: TIER_COLORS.common },
  { value: 'mid', label: 'Mid', dotColor: TIER_COLORS.mid },
  { value: 'rare', label: 'Rare', dotColor: TIER_COLORS.rare },
  { value: 'any', label: 'Any', dotColor: TIER_COLORS.any },
];

const ROLL_TIER_SENTINEL = '__roll_tier__';

export interface ComponentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  zIndex: number;
  onFocus: () => void;
  components: EnvComponentSpec[];
  selectedIndex: number | null;
  placementKind: EnvComponentKind;
  resources: Record<string, SPAResource>;
  onChangePlacementKind: (kind: EnvComponentKind) => void;
  onSelectIndex: (idx: number | null) => void;
  onAddComponent: () => void;
  onPatchComponent: (patch: Partial<EnvComponentSpec>) => void;
  onDeleteComponent: () => void;
}

export const ComponentsModal: React.FC<ComponentsModalProps> = ({
  isOpen,
  onClose,
  boundsRef,
  zIndex,
  onFocus,
  components,
  selectedIndex,
  placementKind,
  resources,
  onChangePlacementKind,
  onSelectIndex,
  onAddComponent,
  onPatchComponent,
  onDeleteComponent,
}) => {
  const resourceSlotId = useId();

  const resourceList = useMemo(
    () => Object.values(resources).sort((a, b) => a.enumCode - b.enumCode),
    [resources]
  );

  const pinnedResourceOptions = useMemo<MapBuilderSelectItem[]>(
    () => [
      { value: ROLL_TIER_SENTINEL, label: 'Roll Tier' },
      ...resourceList.map((r) => ({
        value: r.resourceKey,
        label: r.displayName,
        dotColor: r.colorHex,
      })),
    ],
    [resourceList]
  );

  const selected = selectedIndex !== null ? components[selectedIndex] ?? null : null;
  const nodeCount = useMemo(() => components.filter((c) => c.is_node).length, [components]);

  const activeComponentOptions = useMemo<MapBuilderSelectItem[]>(() => {
    return components.map((c, idx) => {
      const meta = COMPONENT_KIND_META[c.kind] || COMPONENT_KIND_META.solid_rock;
      const nodeColor =
        c.is_node && c.pinned_resource && resources[c.pinned_resource]
          ? resources[c.pinned_resource].colorHex
          : c.is_node
          ? TIER_COLORS[c.slot_tier || 'any'] || '#facc15'
          : c.color_hex || meta.defaultColor;

      return {
        value: String(idx),
        label: `#${idx + 1} · ${meta.label}`,
        dotColor: nodeColor,
        badge: c.is_node ? 'NODE' : undefined,
        badgeColor: c.is_node ? nodeColor : undefined,
        meta: `(${c.dx},${c.dy}) R${c.radius}`,
      };
    });
  }, [components, resources]);

  const selectedKindOptions = useMemo<MapBuilderSelectItem[]>(() => {
    if (selected?.kind === 'resource_node') {
      const legacy = COMPONENT_KIND_META.resource_node;
      return [
        ...PLACEMENT_COMPONENT_OPTIONS,
        {
          value: 'resource_node',
          label: legacy.label,
          dotColor: legacy.defaultColor,
          badge: 'LEGACY',
        },
      ];
    }
    return PLACEMENT_COMPONENT_OPTIONS;
  }, [selected?.kind]);

  const placementMeta = COMPONENT_KIND_META[placementKind] || COMPONENT_KIND_META.solid_rock;
  const selectedMeta = selected
    ? COMPONENT_KIND_META[selected.kind] || COMPONENT_KIND_META.solid_rock
    : null;

  const accentColor =
    selected && selected.is_node && selected.pinned_resource && resources[selected.pinned_resource]
      ? resources[selected.pinned_resource].colorHex
      : selected && selected.is_node
      ? TIER_COLORS[selected.slot_tier || 'any'] || '#facc15'
      : selected && selectedMeta
      ? selected.color_hex || selectedMeta.defaultColor
      : placementMeta.defaultColor;

  const inputClass =
    'h-7 w-full px-2 bg-[#040814]/95 border-white/12 focus-visible:border-sky-400/70 text-slate-100 font-mono text-xs tabular-nums';

  const num = (raw: string, fallback: number): number => {
    const v = Number(raw);
    return Number.isFinite(v) ? v : fallback;
  };

  const canDelete = selected !== null && selectedIndex !== null && components.length > 1;

  return (
    <FloatingWindow
      title="Components"
      subtitle={`${components.length} active${
        nodeCount > 0 ? ` · ${nodeCount} resource node${nodeCount === 1 ? '' : 's'}` : ''
      }`}
      badge={
        selected?.is_node ? (
          <Badge
            variant="outline"
            className="h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[#040814]/90 border-white/12 shrink-0"
            style={{ color: accentColor }}
          >
            Resource Node
          </Badge>
        ) : (
          <Badge
            variant="outline"
            className="h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[#040814]/90 border-white/12 shrink-0"
            style={{ color: placementMeta.defaultColor }}
          >
            {placementMeta.short}
          </Badge>
        )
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
        canDelete && selectedIndex !== null ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onDeleteComponent}
            className="w-full bg-rose-500/12 hover:bg-rose-500/25 border-rose-500/35 text-rose-300 font-mono font-bold text-[11px] uppercase tracking-wider cursor-pointer"
          >
            <Trash2 className="size-3.5" />
            <span>Delete Component #{selectedIndex + 1}</span>
          </Button>
        ) : undefined
      }
    >
      <div className="p-3.5 flex flex-col gap-3.5 text-xs font-mono">
        {/* Section 1: Click-to-Place Brush */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Placement Type
            </Label>
            <span className="text-[9px] text-slate-500">Click canvas to place</span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex-1 min-w-0">
              <MapBuilderSelect
                value={placementKind}
                options={PLACEMENT_COMPONENT_OPTIONS}
                onValueChange={(val) => onChangePlacementKind(val as EnvComponentKind)}
                ariaLabel="Placement Component Type"
                title="Component type used for click-to-place and Add Component"
                triggerClassName="border-sky-400/35"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onAddComponent}
              className="h-8 px-2.5 bg-sky-500/18 hover:bg-sky-500/30 border-sky-400/45 text-sky-200 font-display text-[11px] font-bold uppercase tracking-[0.06em] cursor-pointer shrink-0"
              title={`Add ${placementMeta.label} to map object`}
            >
              <Plus className="size-3.5" />
              <span>Add</span>
            </Button>
          </div>
        </div>

        {/* Section 2: Active Components Dropdown (Synced with Canvas Highlight) */}
        <div className="flex flex-col gap-1.5 pt-3 border-t border-white/[0.08]">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Active Components ({components.length})
            </Label>
            {selectedIndex !== null && (
              <button
                type="button"
                onClick={() => onSelectIndex(null)}
                className="text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer transition"
              >
                Deselect
              </button>
            )}
          </div>

          <MapBuilderSelect
            value={selectedIndex !== null ? String(selectedIndex) : ''}
            options={activeComponentOptions}
            onValueChange={(val) => {
              const idx = Number(val);
              if (Number.isInteger(idx) && idx >= 0 && idx < components.length) {
                onSelectIndex(idx);
              }
            }}
            ariaLabel="Select Active Component"
            placeholder="Select an active component..."
            emptyText="No components placed yet"
            title="Select an active component in this map object"
            triggerClassName="border-cyan-400/35"
          />
        </div>

        {/* Section 3: Selected Component Inspector */}
        <div className="pt-3 border-t border-white/[0.08] flex flex-col gap-3">
          {!selected || selectedIndex === null ? (
            <div className="p-3 rounded-none bg-[#040814]/85 border border-white/[0.08] text-[11px] font-sans text-slate-400 leading-relaxed">
              Select a component from{' '}
              <span className="text-slate-200 font-semibold">Active Components</span> above or click
              one on the canvas to edit its type, position, size, or toggle{' '}
              <span className="text-amber-300 font-semibold">Resource Slot</span>.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-sky-300 font-bold">
                  Selected Component #{selectedIndex + 1}
                </span>
                <span className="text-[10px] text-slate-500 tabular-nums">
                  ({selected.dx}, {selected.dy}) · R={selected.radius}px
                </span>
              </div>

              {/* Selected Component Type */}
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono text-slate-500 uppercase">
                  Component Type
                </Label>
                <MapBuilderSelect
                  value={selected.kind}
                  options={selectedKindOptions}
                  onValueChange={(val) => onPatchComponent({ kind: val as EnvComponentKind })}
                  ariaLabel="Selected Component Type"
                  title="Change this component's type"
                  triggerClassName="border-sky-400/35"
                />
              </div>

              {/* Selected Component Color */}
              {selectedMeta && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-none bg-[#040814]/85 border border-white/10">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <Label className="text-[10px] font-mono text-slate-400 uppercase font-bold">
                      Component Color
                    </Label>
                    <span className="text-[9px] font-sans text-slate-500 truncate">
                      {selected.is_node
                        ? 'Body tint (node core uses resource color)'
                        : `Default: ${selectedMeta.defaultColor.toUpperCase()}`}
                    </span>
                  </div>
                  <ColorSwatchPicker
                    value={selected.color_hex || selectedMeta.defaultColor}
                    onChange={(hex) => onPatchComponent({ color_hex: hex })}
                    title={`Component #${selectedIndex + 1} Color`}
                    ariaLabel={`Component #${selectedIndex + 1} color`}
                    showHexLabel
                    onReset={
                      (selected.color_hex || selectedMeta.defaultColor).toLowerCase() !==
                      selectedMeta.defaultColor.toLowerCase()
                        ? () => onPatchComponent({ color_hex: selectedMeta.defaultColor })
                        : undefined
                    }
                    resetLabel={`Reset (${selectedMeta.defaultColor.toUpperCase()})`}
                  />
                </div>
              )}

              {/* Position & Radius */}
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono text-slate-500">Offset X</Label>
                  <Input
                    type="number"
                    min={-2400}
                    max={2400}
                    value={selected.dx}
                    onChange={(e) =>
                      onPatchComponent({
                        dx: Math.max(
                          -2400,
                          Math.min(2400, Math.round(num(e.target.value, selected.dx)))
                        ),
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono text-slate-500">Offset Y</Label>
                  <Input
                    type="number"
                    min={-2400}
                    max={2400}
                    value={selected.dy}
                    onChange={(e) =>
                      onPatchComponent({
                        dy: Math.max(
                          -2400,
                          Math.min(2400, Math.round(num(e.target.value, selected.dy)))
                        ),
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono text-slate-500">Radius (px)</Label>
                  <Input
                    type="number"
                    min={12}
                    max={320}
                    value={selected.radius}
                    onChange={(e) =>
                      onPatchComponent({
                        radius: Math.max(
                          12,
                          Math.min(320, Math.round(num(e.target.value, selected.radius)))
                        ),
                      })
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Resource Slot Switch -> Determines Resource Node */}
              <div
                className={cn(
                  'flex items-center justify-between px-2.5 py-2 rounded-none border transition-colors',
                  selected.is_node
                    ? 'bg-amber-500/10 border-amber-400/40'
                    : 'bg-[#040814]/85 border-white/10'
                )}
              >
                <div className="flex items-center gap-2">
                  <Switch
                    id={resourceSlotId}
                    size="sm"
                    checked={selected.is_node}
                    onCheckedChange={(checked) =>
                      onPatchComponent({
                        is_node: checked,
                        slot_tier: checked ? selected.slot_tier || 'common' : null,
                        pinned_resource: checked ? selected.pinned_resource : null,
                      })
                    }
                  />
                  <Label
                    htmlFor={resourceSlotId}
                    className="text-[11px] font-mono font-bold text-slate-100 cursor-pointer"
                  >
                    Resource Slot
                  </Label>
                </div>
                <Badge
                  variant="outline"
                  className={cn(
                    'h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase',
                    selected.is_node
                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                      : 'bg-white/[0.04] border-white/10 text-slate-500'
                  )}
                >
                  {selected.is_node ? 'Resource Node' : 'Standard'}
                </Badge>
              </div>

              {/* Resource Node Settings */}
              {selected.is_node && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <Label className="text-[10px] font-mono text-slate-500">Slot Tier</Label>
                    <MapBuilderSelect
                      value={selected.slot_tier || 'any'}
                      options={SLOT_TIER_OPTIONS}
                      onValueChange={(val) => onPatchComponent({ slot_tier: val as ClusterSlotTier })}
                      ariaLabel="Resource Slot Tier"
                      title="Resource slot tier"
                      triggerClassName="border-amber-400/35"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label className="text-[10px] font-mono text-slate-500">Pinned Resource</Label>
                    <MapBuilderSelect
                      value={selected.pinned_resource || ROLL_TIER_SENTINEL}
                      options={pinnedResourceOptions}
                      onValueChange={(val) =>
                        onPatchComponent({
                          pinned_resource: val === ROLL_TIER_SENTINEL ? null : val,
                        })
                      }
                      ariaLabel="Pinned Resource Override"
                      title="Pinned resource override"
                      align="end"
                      triggerClassName="border-emerald-400/35"
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </FloatingWindow>
  );
};
