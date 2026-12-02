// src/components/mapBuilder/blueprints/ComponentsModal.tsx
import React, { useMemo } from 'react';
import { ClusterSlotTier, EnvComponentKind, EnvComponentSpec } from '../../../services/envService';
import { SPAResource } from '../../../services/spaService';
import { FloatingWindow } from '../../common/FloatingWindow';
import { GlassSelect, GlassSelectOption } from '../../common/GlassSelect';
import { IconPlus, IconTrash } from '../../common/TacticalIcons';
import { COMPONENT_KIND_META, PLACEMENT_COMPONENT_OPTIONS } from './componentMeta';

const TIER_COLORS: Record<string, string> = {
  common: '#d97706',
  mid: '#a855f7',
  rare: '#38bdf8',
  any: '#facc15',
};

const SLOT_TIER_OPTIONS: GlassSelectOption[] = [
  { value: 'common', label: 'Common', dotColor: TIER_COLORS.common },
  { value: 'mid', label: 'Mid', dotColor: TIER_COLORS.mid },
  { value: 'rare', label: 'Rare', dotColor: TIER_COLORS.rare },
  { value: 'any', label: 'Any', dotColor: TIER_COLORS.any },
];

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
  const resourceList = useMemo(
    () => Object.values(resources).sort((a, b) => a.enumCode - b.enumCode),
    [resources]
  );

  const selected = selectedIndex !== null ? components[selectedIndex] ?? null : null;
  const nodeCount = useMemo(() => components.filter((c) => c.is_node).length, [components]);

  const activeComponentOptions = useMemo<GlassSelectOption[]>(() => {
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

  const selectedKindOptions = useMemo<GlassSelectOption[]>(() => {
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

  const accentColor =
    selected && selected.is_node && selected.pinned_resource && resources[selected.pinned_resource]
      ? resources[selected.pinned_resource].colorHex
      : selected && selected.is_node
      ? TIER_COLORS[selected.slot_tier || 'any'] || '#facc15'
      : placementMeta.defaultColor;

  const inputClass =
    'w-full px-2 py-1 rounded-lg bg-[#040814]/85 border border-white/10 focus:border-sky-400/60 focus:outline-none text-slate-100 font-mono text-xs transition';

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
          <span
            className="px-1.5 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[9px] font-mono font-bold uppercase shrink-0"
            style={{ color: accentColor }}
          >
            Resource Node
          </span>
        ) : (
          <span
            className="px-1.5 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[9px] font-mono font-bold uppercase shrink-0"
            style={{ color: placementMeta.defaultColor }}
          >
            {placementMeta.short}
          </span>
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
          <button
            type="button"
            onClick={onDeleteComponent}
            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-mono font-bold text-[11px] uppercase tracking-wider cursor-pointer transition"
          >
            <IconTrash size={12} />
            <span>Delete Component #{selectedIndex + 1}</span>
          </button>
        ) : undefined
      }
    >
      <div className="p-3.5 flex flex-col gap-3.5 text-xs font-mono">
        {/* Section 1: Click-to-Place Brush */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Placement Type
            </span>
            <span className="text-[9px] text-slate-500">Click canvas to place</span>
          </div>

          <div className="flex items-center gap-1.5">
            <GlassSelect
              value={placementKind}
              options={PLACEMENT_COMPONENT_OPTIONS}
              onChange={(val) => onChangePlacementKind(val as EnvComponentKind)}
              accent="sky"
              size="sm"
              className="flex-1 min-w-0"
              title="Component type used for click-to-place and Add Component"
            />
            <button
              type="button"
              onClick={onAddComponent}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-sky-500/18 hover:bg-sky-500/30 border border-sky-400/45 text-sky-200 font-display text-[11px] font-bold uppercase tracking-[0.06em] cursor-pointer transition shrink-0"
              title={`Add ${placementMeta.label} to map object`}
            >
              <IconPlus size={12} />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Section 2: Active Components Dropdown (Synced with Canvas Highlight) */}
        <div className="flex flex-col gap-1.5 pt-3 border-t border-white/[0.08]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Active Components ({components.length})
            </span>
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

          <GlassSelect
            value={selectedIndex !== null ? String(selectedIndex) : ''}
            options={activeComponentOptions}
            onChange={(val) => {
              const idx = Number(val);
              if (Number.isInteger(idx) && idx >= 0 && idx < components.length) {
                onSelectIndex(idx);
              }
            }}
            placeholder="Select an active component..."
            emptyText="No components placed yet"
            accent="cyan"
            size="sm"
            className="w-full"
            title="Select an active component in this map object"
          />
        </div>

        {/* Section 3: Selected Component Inspector */}
        <div className="pt-3 border-t border-white/[0.08] flex flex-col gap-3">
          {!selected || selectedIndex === null ? (
            <div className="p-3 rounded-xl glass-recessed text-[11px] font-sans text-slate-400 leading-relaxed">
              Select a component from <span className="text-slate-200 font-semibold">Active Components</span>{' '}
              above or click one on the canvas to edit its type, position, size, or toggle{' '}
              <span className="text-amber-300 font-semibold">Resource Slot</span>.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-sky-300 font-bold">
                  Selected Component #{selectedIndex + 1}
                </span>
                <span className="text-[10px] text-slate-500">
                  ({selected.dx}, {selected.dy}) · R={selected.radius}px
                </span>
              </div>

              {/* Selected Component Type */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] text-slate-500 uppercase">Component Type</span>
                <GlassSelect
                  value={selected.kind}
                  options={selectedKindOptions}
                  onChange={(val) => onPatchComponent({ kind: val as EnvComponentKind })}
                  accent="sky"
                  size="sm"
                  className="w-full"
                  title="Change this component's type"
                />
              </div>

              {/* Position & Radius */}
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500">Offset X</span>
                  <input
                    type="number"
                    min="-2400"
                    max="2400"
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
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500">Offset Y</span>
                  <input
                    type="number"
                    min="-2400"
                    max="2400"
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
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500">Radius (px)</span>
                  <input
                    type="number"
                    min="12"
                    max="320"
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
                </label>
              </div>

              {/* Resource Slot Checkbox -> Determines Resource Node */}
              <div
                className={`flex items-center justify-between px-2.5 py-2 rounded-lg border transition ${
                  selected.is_node
                    ? 'bg-amber-500/10 border-amber-400/35'
                    : 'bg-[#040814]/70 border-white/[0.08]'
                }`}
              >
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selected.is_node}
                    onChange={(e) =>
                      onPatchComponent({
                        is_node: e.target.checked,
                        slot_tier: e.target.checked ? selected.slot_tier || 'common' : null,
                        pinned_resource: e.target.checked ? selected.pinned_resource : null,
                      })
                    }
                    className="accent-amber-400 w-4 h-4 cursor-pointer"
                  />
                  <span className="text-[11px] font-bold text-slate-100">Resource Slot</span>
                </label>
                <span
                  className={`text-[10px] font-bold uppercase ${
                    selected.is_node ? 'text-amber-300' : 'text-slate-500'
                  }`}
                >
                  {selected.is_node ? 'Resource Node' : 'Standard'}
                </span>
              </div>

              {/* Resource Node Settings */}
              {selected.is_node && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-slate-500">Slot Tier</span>
                    <GlassSelect
                      value={selected.slot_tier || 'any'}
                      options={SLOT_TIER_OPTIONS}
                      onChange={(val) => onPatchComponent({ slot_tier: val as ClusterSlotTier })}
                      accent="amber"
                      size="sm"
                      className="w-full"
                      title="Resource slot tier"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-slate-500">Pinned Resource</span>
                    <GlassSelect
                      value={selected.pinned_resource || ''}
                      options={[
                        { value: '', label: 'Roll Tier' },
                        ...resourceList.map((r) => ({
                          value: r.resourceKey,
                          label: r.displayName,
                          dotColor: r.colorHex,
                        })),
                      ]}
                      onChange={(val) => onPatchComponent({ pinned_resource: val || null })}
                      accent="emerald"
                      size="sm"
                      className="w-full"
                      align="right"
                      title="Pinned resource override"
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
