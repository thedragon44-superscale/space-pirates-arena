// src/components/ui/tactical/UnitSpriteShowcase.tsx
// Registry-backed ship sprite display primitive for hero formations, menu cards,
// campaign briefings, and field manual dossiers. Zero idle animations.
import React from 'react';
import { cn } from '@/lib/utils';
import {
  SPRITE_MANIFEST,
  UNIT_ASSET_FILENAMES,
  UNIT_ROTATION_OFFSETS,
} from '@/renderer/spriteRegistry';

export function getUnitSpriteAssetUrl(unitType: string): string | null {
  const filename = UNIT_ASSET_FILENAMES[unitType];
  if (!filename) return null;
  return SPRITE_MANIFEST[filename]?.url ?? null;
}

/**
 * Computes total CSS rotation (deg) to orient a ship PNG from its source art facing
 * to the requested display angle (0 deg = facing right, -30 deg = up-right, etc.).
 */
export function getUnitDisplayRotationDeg(unitType: string, facingDeg = -28): number {
  const baseRad = UNIT_ROTATION_OFFSETS[unitType] ?? 0;
  const baseDeg = (baseRad * 180) / Math.PI;
  return Math.round(baseDeg + facingDeg);
}

export interface UnitSpriteSpec {
  unitType: string;
  /** Desired nose facing angle in degrees (0 = right, -30 = up-right, -150 = up-left). */
  facingDeg?: number;
  sizeClassName?: string;
  positionClassName?: string;
  opacityClassName?: string;
  alt?: string;
}

export interface UnitSpriteShowcaseProps {
  mode: 'formation' | 'card' | 'single';
  units: readonly UnitSpriteSpec[];
  showRings?: boolean;
  ringAccent?: 'cyan' | 'amber' | 'magenta' | 'emerald';
  className?: string;
}

const RING_COLOR: Record<'cyan' | 'amber' | 'magenta' | 'emerald', string> = {
  cyan: 'border-[rgba(0,229,255,0.22)]',
  amber: 'border-[rgba(255,157,0,0.24)]',
  magenta: 'border-[rgba(255,42,133,0.24)]',
  emerald: 'border-[rgba(16,232,152,0.22)]',
};

const RING_DASH_COLOR: Record<'cyan' | 'amber' | 'magenta' | 'emerald', string> = {
  cyan: 'border-[rgba(0,229,255,0.14)]',
  amber: 'border-[rgba(255,157,0,0.14)]',
  magenta: 'border-[rgba(255,42,133,0.14)]',
  emerald: 'border-[rgba(16,232,152,0.14)]',
};

export const UnitSpriteShowcase: React.FC<UnitSpriteShowcaseProps> = ({
  mode,
  units,
  showRings = mode === 'formation',
  ringAccent = 'cyan',
  className,
}) => {
  if (mode === 'single') {
    const unit = units[0];
    if (!unit) return null;
    const url = getUnitSpriteAssetUrl(unit.unitType);
    if (!url) return null;
    const rotDeg = getUnitDisplayRotationDeg(unit.unitType, unit.facingDeg ?? -28);

    return (
      <div
        className={cn(
          'relative inline-flex items-center justify-center select-none pointer-events-none',
          className
        )}
      >
        <img
          src={url}
          alt={unit.alt ?? ''}
          aria-hidden={!unit.alt}
          draggable={false}
          style={{ transform: `rotate(${rotDeg}deg)` }}
          className={cn(
            'object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.75)] spa-snap',
            unit.sizeClassName ?? 'w-14 h-14',
            unit.opacityClassName ?? 'opacity-95'
          )}
        />
      </div>
    );
  }

  if (mode === 'card') {
    const primary = units[0];
    const secondary = units[1];
    const primaryUrl = primary ? getUnitSpriteAssetUrl(primary.unitType) : null;
    const secondaryUrl = secondary ? getUnitSpriteAssetUrl(secondary.unitType) : null;

    return (
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none select-none relative flex items-center justify-center overflow-visible',
          className
        )}
      >
        {showRings && (
          <span
            className={cn(
              'absolute w-14 h-14 rounded-full border border-dashed',
              RING_DASH_COLOR[ringAccent]
            )}
          />
        )}

        {secondary && secondaryUrl && (
          <img
            src={secondaryUrl}
            alt=""
            draggable={false}
            style={{
              transform: `rotate(${getUnitDisplayRotationDeg(
                secondary.unitType,
                secondary.facingDeg ?? -35
              )}deg)`,
            }}
            className={cn(
              'object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.72)] spa-snap',
              secondary.positionClassName ?? 'absolute -left-4 -bottom-1',
              secondary.sizeClassName ?? 'w-8 h-8',
              secondary.opacityClassName ?? 'opacity-70 group-hover:opacity-95'
            )}
          />
        )}

        {primary && primaryUrl && (
          <img
            src={primaryUrl}
            alt=""
            draggable={false}
            style={{
              transform: `rotate(${getUnitDisplayRotationDeg(
                primary.unitType,
                primary.facingDeg ?? -28
              )}deg)`,
            }}
            className={cn(
              'relative z-10 object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)] spa-snap',
              primary.positionClassName,
              primary.sizeClassName ?? 'w-12 h-12',
              primary.opacityClassName ?? 'opacity-90 group-hover:opacity-100'
            )}
          />
        )}
      </div>
    );
  }

  // mode === 'formation' (Hero multi-ship cluster)
  const lead = units[0];
  const escorts = units.slice(1);
  const leadUrl = lead ? getUnitSpriteAssetUrl(lead.unitType) : null;

  return (
    <div
      className={cn(
        'relative flex items-center justify-center select-none pointer-events-none',
        className
      )}
    >
      {showRings && (
        <>
          <span
            aria-hidden="true"
            className={cn(
              'absolute w-44 h-44 rounded-full border',
              RING_COLOR[ringAccent]
            )}
          />
          <span
            aria-hidden="true"
            className={cn(
              'absolute w-60 h-60 rounded-full border border-dashed',
              RING_DASH_COLOR[ringAccent]
            )}
          />
          {/* Static tactical crosshair ticks */}
          <span
            aria-hidden="true"
            className="absolute w-64 h-[1px] bg-[linear-gradient(90deg,transparent_0%,rgba(0,229,255,0.16)_20%,transparent_45%,transparent_55%,rgba(0,229,255,0.16)_80%,transparent_100%)]"
          />
          <span
            aria-hidden="true"
            className="absolute h-48 w-[1px] bg-[linear-gradient(180deg,transparent_0%,rgba(0,229,255,0.16)_20%,transparent_45%,transparent_55%,rgba(0,229,255,0.16)_80%,transparent_100%)]"
          />
        </>
      )}

      {escorts.map((unit, idx) => {
        const url = getUnitSpriteAssetUrl(unit.unitType);
        if (!url) return null;
        const defaultPos =
          idx === 0
            ? 'absolute left-5 sm:left-8 top-4'
            : idx === 1
            ? 'absolute right-5 sm:right-8 bottom-3'
            : 'absolute right-8 top-5';

        return (
          <img
            key={`${unit.unitType}-${idx}`}
            src={url}
            alt={unit.alt ?? ''}
            aria-hidden={!unit.alt}
            draggable={false}
            style={{
              transform: `rotate(${getUnitDisplayRotationDeg(
                unit.unitType,
                unit.facingDeg ?? -28
              )}deg)`,
            }}
            className={cn(
              'object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.8)] spa-snap',
              unit.positionClassName ?? defaultPos,
              unit.sizeClassName ?? 'w-14 h-14',
              unit.opacityClassName ?? 'opacity-85 group-hover:opacity-100'
            )}
          />
        );
      })}

      {lead && leadUrl && (
        <img
          src={leadUrl}
          alt={lead.alt ?? "Space Pirate's Arena Command Ship"}
          draggable={false}
          style={{
            transform: `rotate(${getUnitDisplayRotationDeg(
              lead.unitType,
              lead.facingDeg ?? -28
            )}deg)`,
          }}
          className={cn(
            'relative z-10 object-contain drop-shadow-[0_8px_22px_rgba(0,0,0,0.85)] spa-snap',
            lead.positionClassName,
            lead.sizeClassName ?? 'w-36 sm:w-44 h-36 sm:h-44',
            lead.opacityClassName ?? 'opacity-95 group-hover:opacity-100'
          )}
        />
      )}
    </div>
  );
};
