// src/components/common/UnitCcgCard.tsx
// 4-Zone 2:3 Tactical Bulkhead Unit Collector Card (Rapid Docker & Admin Unit Roster).
// Mirrors PilotCcgCard layout (Zones A–D) without rank or faction display areas.
// Zone D displays the canonical unit telemetry description shown in UnitTelemetryTooltipBody.
import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import type { SPAUnitConfig } from '../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { useSkinnedUnitThumbnail } from '../../renderer/webgl2/shipThumbnailBaker';
import { cn } from '@/lib/utils';

interface UnitCardPalette {
  primary: string;
  secondary: string;
  rail: string;
  glow: boolean;
}

function parseHexRgb(raw?: string | null): [number, number, number] | null {
  const s = (raw || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return [
      parseInt(s[0] + s[0], 16),
      parseInt(s[1] + s[1], 16),
      parseInt(s[2] + s[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(s)) {
    return [
      parseInt(s.slice(0, 2), 16),
      parseInt(s.slice(2, 4), 16),
      parseInt(s.slice(4, 6), 16),
    ];
  }
  return null;
}

function hexToRgba(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return `rgba(148, 163, 184, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function resolveUnitCardPalette(unit: SPAUnitConfig): UnitCardPalette {
  if (unit.isBase || unit.isCommandShip) {
    return { primary: '#f59e0b', secondary: '#b45309', rail: '#fbbf24', glow: true };
  }
  if (unit.isHarvester) {
    return { primary: '#10b981', secondary: '#047857', rail: '#34d399', glow: false };
  }
  if ((unit.healRatePerSec ?? 0) > 0) {
    return { primary: '#14b8a6', secondary: '#0f766e', rail: '#2dd4bf', glow: false };
  }
  if (unit.weightClass >= 5) {
    return { primary: '#f43f5e', secondary: '#9f1239', rail: '#fb7185', glow: true };
  }
  if (unit.weightClass === 4) {
    return { primary: '#a855f7', secondary: '#7e22ce', rail: '#c084fc', glow: false };
  }
  if (unit.weightClass === 3) {
    return { primary: '#38bdf8', secondary: '#0284c7', rail: '#22d3ee', glow: false };
  }
  if (unit.weightClass === 2) {
    return { primary: '#60a5fa', secondary: '#1d4ed8', rail: '#38bdf8', glow: false };
  }
  return { primary: '#94a3b8', secondary: '#475569', rail: '#cbd5e1', glow: false };
}

function computeCardDps(unit: SPAUnitConfig): number {
  if (!unit.canFire || unit.maxCooldown <= 0 || unit.damagePerShot <= 0) return 0;
  return Math.round((unit.damagePerShot * 60) / unit.maxCooldown);
}

export interface UnitCcgCardProps {
  unit: SPAUnitConfig;
  selected?: boolean;
  /** Non-interactive disabled state (blocks clicks). */
  disabled?: boolean;
  /** Visual dim state while keeping the card interactive (e.g., disabled unit in Admin Roster). */
  muted?: boolean;
  /** Highlights card as the currently slotted unit being replaced in Rapid Docker. */
  isCurrent?: boolean;
  /** Shows an unsaved-edit indicator pill in Admin Roster. */
  isDirty?: boolean;
  compact?: boolean;
  cosmeticKitWireId?: number;
  onClick?: () => void;
  footerAction?: React.ReactNode;
  className?: string;
}

export const UnitCcgCard: React.FC<UnitCcgCardProps> = ({
  unit,
  selected = false,
  disabled = false,
  muted = false,
  isCurrent = false,
  isDirty = false,
  compact = false,
  cosmeticKitWireId,
  onClick,
  footerAction,
  className,
}) => {
  const [spriteBroken, setSpriteBroken] = useState(false);

  const skinnedSpriteUrl = useSkinnedUnitThumbnail(unit.unitClass, cosmeticKitWireId);
  const spriteUrl = skinnedSpriteUrl || getUnitSpriteUrl(unit.unitClass);
  useEffect(() => setSpriteBroken(false), [spriteUrl]);

  const palette = resolveUnitCardPalette(unit);
  const displayName = unit.displayName || formatUnitClassName(unit.unitClass);
  const isStationaryBase = unit.isBase && unit.unitClass !== 'flagship';
  const dps = computeCardDps(unit);
  const armorPct = Math.round(
    Math.min(0.95, Math.max(0, unit.extendedStats?.armorMitigation ?? 0)) * 100
  );
  const penPct = Math.round(
    Math.min(1, Math.max(0, unit.extendedStats?.shieldPenetrationFactor ?? 0)) * 100
  );
  const regenRate = unit.shieldRegenRate ?? 0;
  const healRate = unit.healRatePerSec ?? 0;
  const hasCombatTraits = armorPct > 0 || penPct > 0 || regenRate > 0 || healRate > 0;

  const cardClip =
    'polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px)';
  const headerClip = 'polygon(0 0, 100% 0, 100% 78%, 88% 78%, 80% 100%, 0 100%)';
  const panelClip = 'polygon(11px 0, 100% 0, 100% 100%, 0 100%, 0 11px)';

  return (
    <div
      role={onClick && !disabled ? 'button' : undefined}
      tabIndex={onClick && !disabled ? 0 : undefined}
      onClick={!disabled ? onClick : undefined}
      onKeyDown={(e) => {
        if (!disabled && onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      style={{
        boxShadow: selected
          ? `0 0 0 2px #fbbf24, 0 0 20px ${hexToRgba(palette.primary, 0.45)}`
          : isCurrent
          ? '0 0 0 1.5px #fbbf24, 0 0 16px rgba(251, 191, 36, 0.28)'
          : palette.glow
          ? `0 0 16px ${hexToRgba(palette.primary, 0.24)}`
          : '0 6px 18px rgba(0, 0, 0, 0.55)',
      }}
      className={cn(
        'group relative w-full aspect-[2/3] select-none transition-transform duration-150',
        onClick && !disabled && 'cursor-pointer hover:-translate-y-0.5 hover:brightness-110',
        disabled && 'opacity-45 cursor-not-allowed grayscale-[35%]',
        !disabled && muted && 'opacity-65 hover:opacity-95',
        className
      )}
    >
      {/* ZONE A — Outer Metallic Bulkhead Frame */}
      <div
        className="absolute inset-0 p-[3px]"
        style={{
          clipPath: cardClip,
          background: `linear-gradient(155deg, ${palette.primary} 0%, ${palette.secondary} 52%, ${palette.primary} 100%)`,
        }}
      >
        {/* Inner Recessed Card Body */}
        <div
          className="relative w-full h-full overflow-hidden bg-[#070b14]"
          style={{ clipPath: cardClip }}
        >
          {/* ZONE C — Full-Bleed Backdrop & Ship Sprite Stage */}
          <div className="absolute inset-0 overflow-hidden">
            {/* Deep-space radial backdrop */}
            <div
              className="absolute inset-0"
              style={{
                background: `radial-gradient(ellipse at 42% 34%, ${hexToRgba(
                  palette.rail,
                  0.24
                )} 0%, rgba(12, 18, 32, 0.94) 56%, rgba(5, 8, 16, 1) 100%)`,
              }}
            />

            {/* Subtle contrast vignette so sprites and telemetry pop cleanly */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(6,10,18,0.68) 0%, rgba(6,10,18,0.10) 26%, rgba(6,10,18,0.16) 58%, rgba(5,8,16,0.82) 100%)',
              }}
            />

            {/* Subtle tactical reticle behind ship chassis */}
            <div
              aria-hidden="true"
              className={cn(
                'absolute inset-x-0 flex items-center justify-center pointer-events-none',
                footerAction ? 'top-[14%] bottom-[46%]' : 'top-[16%] bottom-[38%]'
              )}
            >
              <div
                className={cn(
                  'rounded-full border border-dashed opacity-25',
                  compact ? 'size-[84px]' : 'size-[116px]'
                )}
                style={{ borderColor: palette.primary }}
              />
            </div>

            {/* Ship Chassis Sprite (staged cleanly above Zone D) */}
            <div
              className={cn(
                'absolute inset-x-3 flex items-center justify-center pointer-events-none',
                footerAction ? 'top-[14%] bottom-[46%]' : 'top-[16%] bottom-[38%]'
              )}
            >
              {spriteUrl && !spriteBroken ? (
                <img
                  src={spriteUrl}
                  alt={displayName}
                  onError={() => setSpriteBroken(true)}
                  className="max-w-[82%] max-h-[86%] object-contain drop-shadow-[0_6px_16px_rgba(0,0,0,0.88)]"
                  draggable={false}
                />
              ) : (
                <div
                  className="rounded-full border flex items-center justify-center"
                  style={{
                    width: compact ? 48 : 64,
                    height: compact ? 48 : 64,
                    borderColor: hexToRgba(palette.primary, 0.4),
                    backgroundColor: 'rgba(10, 15, 28, 0.72)',
                    color: palette.primary,
                  }}
                >
                  <Shield className={compact ? 'size-5' : 'size-7'} />
                </div>
              )}
            </div>
          </div>

          {/* ZONE A — Left & Right Energy Conduit Rails */}
          <div
            aria-hidden="true"
            className="absolute left-[3px] top-[18%] bottom-[12%] w-[2.5px] rounded-full pointer-events-none z-10"
            style={{
              backgroundColor: palette.rail,
              boxShadow: `0 0 8px ${hexToRgba(palette.rail, 0.8)}`,
            }}
          />
          <div
            aria-hidden="true"
            className="absolute right-[3px] top-[18%] bottom-[12%] w-[2.5px] rounded-full pointer-events-none z-10"
            style={{
              backgroundColor: palette.rail,
              boxShadow: `0 0 8px ${hexToRgba(palette.rail, 0.8)}`,
            }}
          />

          {/* Bolted Corner Brackets (4 corners) */}
          <span
            aria-hidden="true"
            className="absolute top-[5px] left-[5px] size-[4px] rounded-full z-20 pointer-events-none"
            style={{ backgroundColor: palette.primary, opacity: 0.75 }}
          />
          <span
            aria-hidden="true"
            className="absolute top-[5px] right-[5px] size-[4px] rounded-full z-20 pointer-events-none"
            style={{ backgroundColor: palette.primary, opacity: 0.75 }}
          />
          <span
            aria-hidden="true"
            className="absolute bottom-[5px] left-[5px] size-[4px] rounded-full z-20 pointer-events-none"
            style={{ backgroundColor: palette.primary, opacity: 0.75 }}
          />
          <span
            aria-hidden="true"
            className="absolute bottom-[5px] right-[5px] size-[4px] rounded-full z-20 pointer-events-none"
            style={{ backgroundColor: palette.primary, opacity: 0.75 }}
          />

          {/* ZONE B — Sweeping Top Header Plate (No Rank or Faction Medallions) */}
          <div className="absolute inset-x-0 top-0 z-20 pointer-events-none">
            <div
              className={cn(
                'relative mx-1 mt-1 border-b',
                compact ? 'h-[36px] px-2.5' : 'h-[44px] px-3'
              )}
              style={{
                background: `linear-gradient(90deg, rgba(8,12,22,0.94) 0%, rgba(12,18,32,0.9) 72%, ${hexToRgba(
                  palette.primary,
                  0.2
                )} 100%)`,
                borderColor: hexToRgba(palette.primary, 0.55),
                clipPath: headerClip,
              }}
            >
              <div className="h-full flex items-start justify-between gap-1.5 pt-[4px] min-w-0">
                <div className="min-w-0 flex-1">
                  <div
                    className={cn(
                      'font-display font-extrabold uppercase tracking-wide truncate leading-tight',
                      compact ? 'text-[10px]' : 'text-[12px]'
                    )}
                    style={{
                      color: '#f8fafc',
                      textShadow: `0 1px 6px ${hexToRgba(palette.primary, 0.45)}`,
                    }}
                  >
                    {displayName}
                  </div>
                  <div
                    className={cn(
                      'font-mono uppercase tracking-[0.1em] truncate leading-tight mt-[1px]',
                      compact ? 'text-[7.5px]' : 'text-[8.5px]'
                    )}
                    style={{ color: palette.primary }}
                  >
                    {unit.roleTag || 'Combat Craft'} · {unit.weightClass}W
                  </div>
                </div>
                <span
                  className={cn(
                    'font-mono font-bold tabular-nums shrink-0 leading-tight',
                    compact ? 'text-[10px]' : 'text-[11.5px]',
                    unit.isBase ? 'text-amber-300' : 'text-amber-300'
                  )}
                >
                  {unit.isBase ? 'HQ' : `$${unit.resourceCost}`}
                </span>
              </div>
            </div>
          </div>

          {/* Lower-Left Compact Status Pills */}
          {(isCurrent || isDirty || unit.isBase || unit.isHarvester || unit.isCommandShip || muted) && (
            <div className="absolute left-[7px] bottom-[6px] z-20 flex flex-col items-start gap-1 pointer-events-none max-w-[22%]">
              {isCurrent && (
                <span className="px-1 py-0.5 rounded-sm bg-amber-950/95 border border-amber-400/80 text-[7px] font-mono font-bold uppercase text-amber-200 shadow leading-none">
                  CUR
                </span>
              )}
              {isDirty && (
                <span
                  title="Unsaved changes"
                  className="px-1 py-0.5 rounded-sm bg-amber-950/95 border border-amber-400/80 text-[8px] font-mono font-bold text-amber-200 shadow leading-none"
                >
                  *
                </span>
              )}
              {unit.isBase && (
                <span className="px-1 py-0.5 rounded-sm bg-amber-950/95 border border-amber-400/70 text-[7px] font-mono font-bold uppercase text-amber-200 shadow leading-none">
                  {unit.unitClass === 'flagship' ? 'FLG' : 'HQ'}
                </span>
              )}
              {!unit.isBase && unit.isCommandShip && (
                <span className="px-1 py-0.5 rounded-sm bg-amber-950/95 border border-amber-400/70 text-[7px] font-mono font-bold uppercase text-amber-200 shadow leading-none">
                  CMD
                </span>
              )}
              {unit.isHarvester && (
                <span className="px-1 py-0.5 rounded-sm bg-emerald-950/95 border border-emerald-400/70 text-[7px] font-mono font-bold uppercase text-emerald-200 shadow leading-none">
                  HRV
                </span>
              )}
              {muted && (
                <span className="px-1 py-0.5 rounded-sm bg-rose-950/95 border border-rose-400/70 text-[7px] font-mono font-bold uppercase text-rose-200 shadow leading-none">
                  OFF
                </span>
              )}
            </div>
          )}

          {/* ZONE D — Offset Bottom-Right Smoked-Glass Telemetry Description Box */}
          <div
            className="absolute right-[5px] bottom-[5px] z-20"
            style={{ width: compact ? '79%' : '74%' }}
          >
            <div
              className="p-[1px]"
              style={{
                clipPath: panelClip,
                background: `linear-gradient(135deg, ${hexToRgba(
                  palette.primary,
                  0.85
                )} 0%, ${hexToRgba(palette.secondary, 0.45)} 100%)`,
              }}
            >
              <div
                className={cn(
                  'flex flex-col gap-[4px] font-mono text-slate-100',
                  compact ? 'px-2 py-1.5 text-[8px]' : 'px-2.5 py-2 text-[9px]'
                )}
                style={{
                  clipPath: panelClip,
                  backgroundColor: 'rgba(10, 14, 22, 0.92)',
                }}
              >
                {/* Line 1: Header Strip (mirrors UnitTelemetryTooltipBody subtitle) */}
                <div
                  className="font-mono font-bold uppercase tracking-wider truncate border-b pb-[3px] leading-tight"
                  style={{
                    color: palette.primary,
                    borderColor: hexToRgba(palette.primary, 0.28),
                    fontSize: compact ? '7px' : '8px',
                  }}
                >
                  {unit.roleTag || 'Combat Craft'} · {unit.weightClass}W
                  {unit.isHarvester ? ' · HARV' : ''}
                </div>

                {/* Core Vitals & Firepower Strip (mirrors UnitTelemetryTooltipBody) */}
                {isStationaryBase ? (
                  <div className="grid grid-cols-2 gap-1 tabular-nums leading-tight">
                    <div>
                      <div className="text-slate-500 uppercase text-[7px]">Health</div>
                      <div className="text-emerald-300 font-bold">BANK HP</div>
                    </div>
                    <div>
                      <div className="text-slate-500 uppercase text-[7px]">DPS</div>
                      <div className="text-orange-300 font-bold">
                        {dps > 0 ? `${dps}/s` : '—'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1 tabular-nums leading-tight">
                    <div>
                      <div className="text-slate-500 uppercase text-[7px]">Shield</div>
                      <div className="text-sky-300 font-bold">{Math.round(unit.shieldBase)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500 uppercase text-[7px]">Hull</div>
                      <div className="text-emerald-300 font-bold">{Math.round(unit.hullBase)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500 uppercase text-[7px]">DPS</div>
                      <div className="text-orange-300 font-bold">
                        {dps > 0 ? `${dps}/s` : '—'}
                      </div>
                    </div>
                  </div>
                )}

                {/* Conditional Combat Traits (mirrors UnitTelemetryTooltipBody) */}
                {hasCombatTraits && (
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[7.5px] tabular-nums border-t border-white/10 pt-[3px] leading-tight">
                    {armorPct > 0 && <span className="text-cyan-300">ARM {armorPct}%</span>}
                    {penPct > 0 && <span className="text-amber-300">PEN {penPct}%</span>}
                    {regenRate > 0 && (
                      <span className="text-sky-300">+{Math.round(regenRate)} SH/s</span>
                    )}
                    {healRate > 0 && (
                      <span className="text-emerald-300">HEAL {Math.round(healRate)}/s</span>
                    )}
                  </div>
                )}

                {/* Bottom Mobility & Cargo/Range Row (mirrors UnitTelemetryTooltipBody) */}
                <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-[3px] text-[7.5px] text-slate-400 tabular-nums leading-tight">
                  <span className="shrink-0">
                    Spd{' '}
                    <strong className="text-slate-200">{Math.round(unit.speed)}</strong>
                  </span>
                  {unit.isHarvester ? (
                    <span className="truncate text-right">
                      <strong className="text-amber-300">${unit.cargoCapacity}</strong> ·{' '}
                      <strong className="text-emerald-300">{unit.harvestRatePerSec}/s</strong>
                    </span>
                  ) : (
                    <span className="truncate text-right">
                      Rng{' '}
                      <strong className="text-cyan-300">
                        {Math.round(unit.projectileRange)}px
                      </strong>
                    </span>
                  )}
                </div>

                {footerAction && (
                  <div className="border-t border-white/10 pt-1">{footerAction}</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
