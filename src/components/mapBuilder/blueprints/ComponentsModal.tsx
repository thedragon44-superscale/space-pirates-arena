// src/components/mapBuilder/blueprints/ComponentsModal.tsx
import React, { useEffect, useId, useMemo, useState } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import {
  ClusterSlotTier,
  ENV_OBJECT_TYPE_META,
  EnvComponentKind,
  EnvComponentSpec,
  EnvObjectType,
} from '../../../services/envService';
import { SPAResource } from '../../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { formatUnitClassName } from '../../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { FloatingWindow } from '../../common/FloatingWindow';
import { ColorSwatchPicker } from '../../common/color/ColorSwatchPicker';
import { TacticalSelect, type TacticalSelectOption } from '@/components/ui/tactical';
import { COMPONENT_KIND_META, PLACEMENT_COMPONENT_OPTIONS } from './componentMeta';

const TIER_COLORS: Record<string, string> = {
  common: '#d97706',
  mid: '#a855f7',
  rare: '#38bdf8',
  any: '#facc15',
};

const SLOT_TIER_OPTIONS: readonly TacticalSelectOption[] = [
  { value: 'common', label: 'Common', dotColor: TIER_COLORS.common },
  { value: 'mid', label: 'Mid', dotColor: TIER_COLORS.mid },
  { value: 'rare', label: 'Rare', dotColor: TIER_COLORS.rare },
  { value: 'any', label: 'Any', dotColor: TIER_COLORS.any },
];

const ROLL_TIER_SENTINEL = '__roll_tier__';

interface BufferedIntInputProps {
  value: number;
  min: number;
  max: number;
  allowNegative?: boolean;
  onCommit: (next: number) => void;
  className?: string;
}

const BufferedIntInput: React.FC<BufferedIntInputProps> = ({
  value,
  min,
  max,
  allowNegative = false,
  onCommit,
  className,
}) => {
  const [text, setText] = useState<string>(String(value));
  const [focused, setFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  const commit = () => {
    const trimmed = text.trim();
    if (trimmed === '' || trimmed === '-') {
      setText(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setText(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, Math.round(parsed)));
    setText(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <Input
      type="text"
      inputMode="numeric"
      value={text}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setText(String(value));
          e.currentTarget.blur();
        }
      }}
      onChange={(e) => {
        const raw = e.target.value;
        const pattern = allowNegative ? /^-?\d*$/ : /^\d*$/;
        if (!pattern.test(raw)) return;
        setText(raw);
        if (raw === '' || raw === '-') return;
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
          onCommit(Math.round(parsed));
        }
      }}
      className={className}
    />
  );
};

export interface ComponentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  zIndex: number;
  onFocus: () => void;
  objectType?: EnvObjectType;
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
  objectType,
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
    () =>
      Object.values(resources).sort(
        (a, b) => (a.tierRank || 1) - (b.tierRank || 1) || a.enumCode - b.enumCode
      ),
    [resources]
  );

  const pinnedResourceOptions = useMemo<TacticalSelectOption[]>(
    () => [
      { value: ROLL_TIER_SENTINEL, label: 'Roll Tier' },
      ...resourceList.map((r) => {
        const archetypeAllowed =
          !objectType ||
          !r.allowedObjectTypes ||
          r.allowedObjectTypes.length === 0 ||
          r.allowedObjectTypes.includes(objectType);
        return {
          value: r.resourceKey,
          label: r.displayName,
          dotColor: r.colorHex,
          badge: archetypeAllowed ? undefined : 'UNLISTED',
          badgeColor: archetypeAllowed ? undefined : '#f59e0b',
          meta: formatUnitClassName(r.harvesterUnitClass),
        };
      }),
    ],
    [resourceList, objectType]
  );

  const selected = selectedIndex !== null ? components[selectedIndex] ?? null : null;
  const nodeCount = useMemo(() => components.filter((c) => c.is_node).length, [components]);

  const activeComponentOptions = useMemo<TacticalSelectOption[]>(() => {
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

  const selectedKindOptions = useMemo<TacticalSelectOption[]>(() => {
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
    'h-7 w-full rounded-none px-2 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] font-mono text-xs tabular-nums';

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
            className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] shrink-0"
            style={{ color: accentColor }}
          >
            Resource Node
          </Badge>
        ) : (
          <Badge
            variant="outline"
            className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] shrink-0"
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
            className="w-full rounded-none bg-[var(--spa-danger)]/12 hover:bg-[var(--spa-danger)]/25 border-[var(--spa-danger)]/40 text-[var(--spa-danger)] font-mono font-bold text-[11px] uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer"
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
            <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
              Placement Type
            </Label>
            <span className="text-[9px] text-[var(--spa-text-muted)]">Click canvas to place</span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex-1 min-w-0">
              <TacticalSelect
                value={placementKind}
                options={PLACEMENT_COMPONENT_OPTIONS}
                onValueChange={(val) => onChangePlacementKind(val as EnvComponentKind)}
                ariaLabel="Placement Component Type"
                title="Component type used for click-to-place and Add Component"
                triggerClassName="border-[var(--spa-cyan)]/40"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onAddComponent}
              className="h-8 rounded-none px-2.5 bg-[var(--spa-cyan)]/16 hover:bg-[var(--spa-cyan)]/28 border-[var(--spa-cyan)]/50 text-[var(--spa-cyan)] font-display text-[11px] font-bold uppercase tracking-[0.08em] transition-colors duration-75 ease-linear cursor-pointer shrink-0"
              title={`Add ${placementMeta.label} to map object`}
            >
              <Plus className="size-3.5" />
              <span>Add</span>
            </Button>
          </div>
        </div>

        {/* Section 2: Active Components Dropdown (Synced with Canvas Highlight) */}
        <div className="flex flex-col gap-1.5 pt-3 border-t border-[var(--spa-border-dim)]">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
              Active Components ({components.length})
            </Label>
            {selectedIndex !== null && (
              <button
                type="button"
                onClick={() => onSelectIndex(null)}
                className="text-[10px] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer transition-colors duration-75 ease-linear"
              >
                Deselect
              </button>
            )}
          </div>

          <TacticalSelect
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
            triggerClassName="border-[var(--spa-cyan)]/40"
          />
        </div>

        {/* Section 3: Selected Component Inspector */}
        <div className="pt-3 border-t border-[var(--spa-border-dim)] flex flex-col gap-3">
          {!selected || selectedIndex === null ? (
            <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[11px] font-sans text-[var(--spa-text-secondary)] leading-relaxed">
              Select a component from{' '}
              <span className="text-[var(--spa-text-primary)] font-semibold">Active Components</span> above or click
              one on the canvas to edit its type, position, size, or toggle{' '}
              <span className="text-[var(--spa-amber)] font-semibold">Resource Slot</span>.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--spa-cyan)] font-bold">
                  Selected Component #{selectedIndex + 1}
                </span>
                <span className="text-[10px] text-[var(--spa-text-muted)] tabular-nums">
                  ({selected.dx}, {selected.dy}) · R={selected.radius}px
                </span>
              </div>

              {/* Selected Component Type */}
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono text-[var(--spa-text-muted)] uppercase">
                  Component Type
                </Label>
                <TacticalSelect
                  value={selected.kind}
                  options={selectedKindOptions}
                  onValueChange={(val) => onPatchComponent({ kind: val as EnvComponentKind })}
                  ariaLabel="Selected Component Type"
                  title="Change this component's type"
                  triggerClassName="border-[var(--spa-cyan)]/40"
                />
              </div>

              {/* Selected Component Color */}
              {selectedMeta && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <Label className="text-[10px] font-mono text-[var(--spa-text-secondary)] uppercase font-bold">
                      Component Color
                    </Label>
                    <span className="text-[9px] font-sans text-[var(--spa-text-muted)] truncate">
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
                  <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Offset X</Label>
                  <BufferedIntInput
                    key={`dx-${selectedIndex}`}
                    value={selected.dx}
                    min={-2400}
                    max={2400}
                    allowNegative
                    onCommit={(dx) => onPatchComponent({ dx })}
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Offset Y</Label>
                  <BufferedIntInput
                    key={`dy-${selectedIndex}`}
                    value={selected.dy}
                    min={-2400}
                    max={2400}
                    allowNegative
                    onCommit={(dy) => onPatchComponent({ dy })}
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Radius (px)</Label>
                  <BufferedIntInput
                    key={`radius-${selectedIndex}`}
                    value={selected.radius}
                    min={12}
                    max={320}
                    onCommit={(radius) => onPatchComponent({ radius })}
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Resource Slot Switch -> Determines Resource Node */}
              <div
                className={cn(
                  'flex items-center justify-between px-2.5 py-2 rounded-none border transition-colors duration-75 ease-linear',
                  selected.is_node
                    ? 'bg-[var(--spa-amber)]/12 border-[var(--spa-amber)]/45'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]'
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
                    className="text-[11px] font-mono font-bold text-[var(--spa-text-primary)] cursor-pointer"
                  >
                    Resource Slot
                  </Label>
                </div>
                <Badge
                  variant="outline"
                  className={cn(
                    'h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase',
                    selected.is_node
                      ? 'bg-[var(--spa-amber)]/15 border-[var(--spa-amber)]/45 text-[var(--spa-amber)]'
                      : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                  )}
                >
                  {selected.is_node ? 'Resource Node' : 'Standard'}
                </Badge>
              </div>

              {/* Resource Node Settings */}
              {selected.is_node && (
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Slot Tier</Label>
                      <TacticalSelect
                        value={selected.slot_tier || 'any'}
                        options={SLOT_TIER_OPTIONS}
                        onValueChange={(val) => onPatchComponent({ slot_tier: val as ClusterSlotTier })}
                        ariaLabel="Resource Slot Tier"
                        title="Resource slot tier"
                        triggerClassName="border-[var(--spa-amber)]/40"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Pinned Resource</Label>
                      <TacticalSelect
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
                        triggerClassName="border-[var(--spa-emerald)]/40"
                      />
                    </div>
                  </div>

                  {selected.pinned_resource && resources[selected.pinned_resource] && (() => {
                    const pinnedRes = resources[selected.pinned_resource];
                    const iconUrl = resolveNarrativeMediaUrl(pinnedRes.imageAssetKey);
                    const archetypeAllowed =
                      !objectType ||
                      !pinnedRes.allowedObjectTypes ||
                      pinnedRes.allowedObjectTypes.length === 0 ||
                      pinnedRes.allowedObjectTypes.includes(objectType);
                    return (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2 px-2 py-1.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[10px] font-mono">
                          {iconUrl ? (
                            <img
                              src={iconUrl}
                              alt={pinnedRes.displayName}
                              className="size-5 object-contain shrink-0"
                            />
                          ) : (
                            <span
                              className="size-2.5 shrink-0"
                              style={{ backgroundColor: pinnedRes.colorHex }}
                            />
                          )}
                          <span className="font-semibold text-[var(--spa-text-primary)] truncate">
                            {pinnedRes.displayName}
                          </span>
                          <span className="text-emerald-300 shrink-0">
                            ${pinnedRes.dollarValuePerUnit}/u
                          </span>
                          <span className="text-[var(--spa-text-muted)] truncate ml-auto">
                            {formatUnitClassName(pinnedRes.harvesterUnitClass)}
                          </span>
                        </div>

                        {!archetypeAllowed && objectType && (
                          <div className="flex items-start gap-1.5 px-2 py-1.5 bg-amber-950/40 border border-amber-400/45 text-[10px] font-mono text-amber-200 leading-snug">
                            <AlertTriangle className="size-3.5 text-amber-400 shrink-0 mt-0.5" />
                            <span>
                              <strong>{ENV_OBJECT_TYPE_META[objectType]?.label || objectType}</strong> is not enabled in{' '}
                              <strong>{pinnedRes.displayName}</strong>&apos;s Allowed Celestial Archetypes (Admin → Resources). Enable it there so matches spawn this resource here.
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </FloatingWindow>
  );
};
