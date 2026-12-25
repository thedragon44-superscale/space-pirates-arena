// src/components/mapBuilder/blueprints/OrbitingMoonsWindow.tsx
import React from 'react';
import { Plus, X } from 'lucide-react';
import type { EnvBlueprint, OrbitingChildSpec } from '../../../services/envService';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { TacticalSelect } from '@/components/ui/tactical';
import { FloatingWindow } from '../../common/FloatingWindow';
import { BufferedNumberInput } from '../shared/BufferedNumberInput';

export interface OrbitingMoonsWindowProps {
  blueprint: EnvBlueprint;
  moonBlueprints: EnvBlueprint[];
  boundingRadius: number;
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLDivElement | null>;
  zIndex: number;
  onFocus: () => void;
  onChangeOrbitingChildren: (children: OrbitingChildSpec[]) => void;
}

export const OrbitingMoonsWindow: React.FC<OrbitingMoonsWindowProps> = ({
  blueprint,
  moonBlueprints,
  boundingRadius,
  isOpen,
  onClose,
  boundsRef,
  zIndex,
  onFocus,
  onChangeOrbitingChildren,
}) => {
  return (
    <FloatingWindow
      title="Orbiting Moons"
      subtitle={`${blueprint.orbitingChildren.length} attached satellite${
        blueprint.orbitingChildren.length === 1 ? '' : 's'
      }`}
      accentColor="#fbbf24"
      isOpen={isOpen}
      onClose={onClose}
      defaultAnchor="bottom-left"
      defaultOffset={{ x: 16, y: 52 }}
      boundsRef={boundsRef}
      zIndex={zIndex}
      onFocus={onFocus}
      widthClass="w-80"
      maxHeightClass="max-h-[calc(100%-64px)]"
      footer={
        <Button
          type="button"
          size="sm"
          disabled={moonBlueprints.length === 0}
          onClick={() => {
            const first = moonBlueprints[0];
            if (!first) return;
            onChangeOrbitingChildren([
              ...blueprint.orbitingChildren,
              {
                child_blueprint_id: first.blueprintId,
                orbit_radius: Math.max(160, boundingRadius + 40),
                orbit_speed: 0.004,
                start_angle: 0,
                scale: 0.85,
              },
            ]);
          }}
          className="w-full h-7 rounded-none bg-[var(--spa-amber)] hover:bg-[var(--spa-amber-hot)] text-slate-950 font-display font-bold text-xs uppercase tracking-[0.1em] transition-colors duration-75 ease-linear cursor-pointer"
        >
          <Plus className="size-3.5" />
          <span>Attach Moon</span>
        </Button>
      }
    >
      <div className="p-3 flex flex-col gap-2 text-xs">
        {moonBlueprints.length === 0 ? (
          <div className="text-[11px] text-[var(--spa-text-muted)] py-2">
            Save a Moon blueprint first to attach it as an orbiting satellite.
          </div>
        ) : blueprint.orbitingChildren.length === 0 ? (
          <div className="text-[11px] text-[var(--spa-text-muted)] py-2">
            No orbiting moons attached yet.
          </div>
        ) : (
          blueprint.orbitingChildren.map((ch, idx) => (
            <div
              key={idx}
              className="p-2.5 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex-1 min-w-0">
                  <TacticalSelect
                    value={String(ch.child_blueprint_id)}
                    options={moonBlueprints.map((m) => ({
                      value: String(m.blueprintId),
                      label: m.name,
                      meta: `R:${Math.round(m.boundingRadius)}`,
                    }))}
                    onValueChange={(val) => {
                      const next = blueprint.orbitingChildren.map((x, i) =>
                        i === idx ? { ...x, child_blueprint_id: Number(val) } : x
                      );
                      onChangeOrbitingChildren(next);
                    }}
                    ariaLabel="Select Orbiting Moon Blueprint"
                    title="Select orbiting moon blueprint"
                    triggerClassName="h-7 text-[11px] border-[var(--spa-amber)]/40"
                  />
                </div>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="outline"
                  onClick={() =>
                    onChangeOrbitingChildren(
                      blueprint.orbitingChildren.filter((_, i) => i !== idx)
                    )
                  }
                  aria-label="Detach orbiting moon"
                  className="h-7 w-7 rounded-none bg-[var(--spa-danger)]/15 hover:bg-[var(--spa-danger)]/28 border-[var(--spa-danger)]/35 text-[var(--spa-danger)] transition-colors duration-75 ease-linear cursor-pointer shrink-0"
                >
                  <X className="size-3" />
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <div className="flex flex-col gap-0.5">
                  <Label className="text-[9px] font-mono text-[var(--spa-text-muted)]">
                    Orbit R
                  </Label>
                  <BufferedNumberInput
                    min={60}
                    fallback={180}
                    value={ch.orbit_radius}
                    onCommit={(orbit_radius) => {
                      const next = blueprint.orbitingChildren.map((x, i) =>
                        i === idx ? { ...x, orbit_radius } : x
                      );
                      onChangeOrbitingChildren(next);
                    }}
                    className="h-6 rounded-none px-1.5 bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[11px] font-mono text-[var(--spa-text-primary)] tabular-nums"
                  />
                </div>
                <div className="flex flex-col gap-0.5">
                  <Label className="text-[9px] font-mono text-[var(--spa-text-muted)]">
                    Speed
                  </Label>
                  <BufferedNumberInput
                    allowNegative
                    fallback={0}
                    value={ch.orbit_speed}
                    onCommit={(orbit_speed) => {
                      const next = blueprint.orbitingChildren.map((x, i) =>
                        i === idx ? { ...x, orbit_speed } : x
                      );
                      onChangeOrbitingChildren(next);
                    }}
                    className="h-6 rounded-none px-1.5 bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[11px] font-mono text-[var(--spa-text-primary)] tabular-nums"
                  />
                </div>
                <div className="flex flex-col gap-0.5">
                  <Label className="text-[9px] font-mono text-[var(--spa-text-muted)]">
                    Scale
                  </Label>
                  <BufferedNumberInput
                    min={0.2}
                    fallback={1}
                    value={ch.scale}
                    onCommit={(scale) => {
                      const next = blueprint.orbitingChildren.map((x, i) =>
                        i === idx ? { ...x, scale } : x
                      );
                      onChangeOrbitingChildren(next);
                    }}
                    className="h-6 rounded-none px-1.5 bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[11px] font-mono text-[var(--spa-text-primary)] tabular-nums"
                  />
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </FloatingWindow>
  );
};
