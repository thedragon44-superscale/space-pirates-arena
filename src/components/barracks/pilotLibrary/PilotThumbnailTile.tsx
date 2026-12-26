// src/components/barracks/pilotLibrary/PilotThumbnailTile.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { getUnitDisplayRotationDeg } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { useSkinnedUnitThumbnail } from '../../../renderer/webgl2/shipThumbnailBaker';
import type { PilotProfile, PilotRank } from '../../../services/pilotAdminService';
import type { LoreNation, SPAUnitConfig } from '../../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { formatUnitClassName } from '../../../utils/unitFormatting';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '../../campaign/factionStyles';
import { computeUnitDps } from '../../common/FleetDockCard';
import { getPilotRankTheme } from '../../common/PilotCcgCard';
import { RankSymbolIcon } from '../../common/RankSymbolIcon';
import {
  BAY_CARD_CLIP,
  FACTION_COLOR_FALLBACK,
  type UnitStatMax,
  darkenHex,
  formatSnakeLabel,
  hexToRgba,
} from './pilotLibraryUtils';

const SkinnedStickerImg: React.FC<{
  unitType: string;
  kitWireId?: number;
  alt: string;
  rotationDeg: number;
  hasKit: boolean;
}> = React.memo(({ unitType, kitWireId, alt, rotationDeg, hasKit }) => {
  const src = useSkinnedUnitThumbnail(unitType, kitWireId);
  if (!src) return null;
  const filter = hasKit
    ? 'drop-shadow(0 0 1.5px rgba(165,243,252,0.98)) drop-shadow(0 0 4px rgba(0,229,255,0.9)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))'
    : 'drop-shadow(0 0 1px rgba(248,250,252,0.95)) drop-shadow(0 0 3.5px rgba(56,189,248,0.85)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))';
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      style={{
        transform: `rotate(${rotationDeg}deg)`,
        filter,
      }}
      className="w-full h-full object-contain pointer-events-none"
    />
  );
});
SkinnedStickerImg.displayName = 'SkinnedStickerImg';

export interface PilotThumbnailTileProps {
  pilot: PilotProfile;
  rank?: PilotRank;
  faction?: LoreNation;
  preferredHull: string;
  hullCfg?: SPAUnitConfig;
  unitStatMax: UnitStatMax;
  ownedCount?: number;
  slottedLabel: string | null;
  kitResolved?: boolean;
  kitPrimaryHex?: string;
  kitDisplayName?: string;
  selected: boolean;
  onSelect: (pilotId: number) => void;
}

export const PilotThumbnailTile: React.FC<PilotThumbnailTileProps> = React.memo(
  ({
    pilot,
    rank,
    faction,
    preferredHull,
    hullCfg,
    unitStatMax,
    ownedCount,
    slottedLabel,
    kitResolved,
    kitPrimaryHex,
    kitDisplayName,
    selected,
    onSelect,
  }) => {
    const [portraitBroken, setPortraitBroken] = useState(false);
    const [bgBroken, setBgBroken] = useState(false);
    const [factionIconBroken, setFactionIconBroken] = useState(false);

    const portraitUrl = resolveNarrativeMediaUrl(pilot.portraitAssetKey);
    const bgUrl = resolveNarrativeMediaUrl(pilot.backgroundAssetKey);
    const factionSymbolUrl = faction ? resolveNarrativeMediaUrl(faction.symbolAssetKey) : '';

    useEffect(() => setPortraitBroken(false), [portraitUrl]);
    useEffect(() => setBgBroken(false), [bgUrl]);
    useEffect(() => setFactionIconBroken(false), [factionSymbolUrl]);

    const portraitFraming = useMemo(
      () => mergeSpriteFraming(defaultSpriteFraming(false), pilot.portraitFraming),
      [pilot.portraitFraming]
    );

    const hasKit =
      kitResolved !== undefined ? kitResolved : Boolean(kitPrimaryHex || kitDisplayName);
    const rankTheme = getPilotRankTheme(pilot.rankSlug);
    const framePrimary =
      (kitPrimaryHex || '').trim() ||
      (pilot.cardFrameColor || '').trim() ||
      (rank?.accentColor || '').trim() ||
      rankTheme.primary;
    const frameSecondary =
      (kitPrimaryHex || '').trim() || (pilot.cardFrameColor || '').trim()
        ? darkenHex(framePrimary, 0.62)
        : (rank?.accentColorSecondary || '').trim() || rankTheme.secondary;
    const railColor =
      (pilot.cardRailColor || '').trim() ||
      (faction?.accentColor || '').trim() ||
      FACTION_COLOR_FALLBACK[pilot.factionSlug] ||
      '#38bdf8';

    const resolvedFactionName = faction?.name || formatSnakeLabel(pilot.factionSlug) || 'Independent';
    const factionInitials = resolvedFactionName
      .split(/[\s_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
    const pilotInitials = pilot.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');

    const frameBackground = selected
      ? 'linear-gradient(155deg, #fde047 0%, #f59e0b 52%, #fbbf24 100%)'
      : `linear-gradient(155deg, ${framePrimary} 0%, ${frameSecondary} 52%, ${framePrimary} 100%)`;
    const outerFilter = selected
      ? 'drop-shadow(0 0 1.5px #fbbf24) drop-shadow(0 0 7px rgba(251, 191, 36, 0.55))'
      : rank?.isAdmiralTier || rankTheme.glow || hasKit
      ? `drop-shadow(0 0 5px ${hexToRgba(framePrimary, 0.35)})`
      : 'drop-shadow(0 3px 6px rgba(0, 0, 0, 0.55))';

    const shieldBarPct = hullCfg
      ? Math.max(8, Math.min(100, Math.round((hullCfg.shieldBase / unitStatMax.maxShield) * 100)))
      : 35;
    const hullBarPct = hullCfg
      ? Math.max(8, Math.min(100, Math.round((hullCfg.hullBase / unitStatMax.maxHull) * 100)))
      : 35;
    const useCargoBar = Boolean(hullCfg?.isHarvester);
    const thirdBarPct = hullCfg
      ? useCargoBar
        ? Math.max(
            8,
            Math.min(100, Math.round((hullCfg.cargoCapacity / unitStatMax.maxCargo) * 100))
          )
        : Math.max(
            8,
            Math.min(100, Math.round((computeUnitDps(hullCfg) / unitStatMax.maxDps) * 100))
          )
      : 35;

    const spriteRotDeg = getUnitDisplayRotationDeg(preferredHull);
    const hullDisplayName = hullCfg?.displayName || formatUnitClassName(preferredHull);
    const tooltipHullLabel = pilot.preferredUnitClass ? hullDisplayName : 'Universal';

    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={() => onSelect(pilot.pilotId)}
              aria-pressed={selected}
              aria-label={`Inspect ${pilot.name}`}
              style={{ filter: outerFilter }}
              className={cn(
                'relative w-full aspect-[2/3] min-w-0 text-left select-none spa-snap cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--spa-cyan)] focus-visible:ring-offset-1 focus-visible:ring-offset-[#050811]',
                selected ? 'brightness-110 z-10' : 'hover:-translate-y-0.5 hover:brightness-110'
              )}
            />
          }
        >
          <div
            className="relative w-full h-full"
            style={{
              clipPath: BAY_CARD_CLIP,
              background: frameBackground,
              padding: selected ? '2.5px' : '2px',
            }}
          >
            <div
              className="relative w-full h-full flex flex-col overflow-hidden bg-[#070b14]"
              style={{ clipPath: BAY_CARD_CLIP }}
            >
            {/* Main Portrait Stage */}
            <div className="relative flex-1 min-h-0 w-full overflow-hidden bg-[#070b14]">
              {/* Layer 1: Backdrop */}
              {bgUrl && !bgBroken ? (
                <img
                  src={bgUrl}
                  alt=""
                  aria-hidden="true"
                  onError={() => setBgBroken(true)}
                  className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
                  draggable={false}
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: `radial-gradient(ellipse at 35% 32%, ${hexToRgba(
                      railColor,
                      0.24
                    )} 0%, rgba(12, 18, 32, 0.94) 55%, rgba(5, 8, 16, 1) 100%)`,
                  }}
                />
              )}

              {/* Contrast Vignette */}
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(6,10,18,0.55) 0%, rgba(6,10,18,0.06) 28%, rgba(6,10,18,0.06) 70%, rgba(5,8,16,0.58) 100%)',
                }}
              />

              {/* Layer 2: Full-Bleed Pilot Portrait */}
              {portraitUrl && !portraitBroken ? (
                <img
                  src={portraitUrl}
                  alt={pilot.name}
                  onError={() => setPortraitBroken(true)}
                  style={buildSpriteTransformStyle(portraitFraming)}
                  className="absolute inset-x-0 bottom-0 top-[11%] w-full h-[89%] object-contain object-bottom drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] pointer-events-none"
                  draggable={false}
                />
              ) : (
                <div className="absolute inset-x-0 top-[20%] bottom-[22%] flex items-center justify-center pointer-events-none">
                  <div
                    className="size-9 rounded-full border flex items-center justify-center font-display font-black text-xs tracking-wider"
                    style={{
                      borderColor: hexToRgba(framePrimary, 0.45),
                      backgroundColor: 'rgba(10, 15, 28, 0.78)',
                      color: framePrimary,
                    }}
                  >
                    {pilotInitials || 'PL'}
                  </div>
                </div>
              )}

              {/* Dual 2px Vertical Faction Conduit Rails */}
              <span
                aria-hidden="true"
                className="absolute left-[2px] top-[18%] bottom-[12%] w-[2px] rounded-full z-10 pointer-events-none"
                style={{
                  backgroundColor: railColor,
                  boxShadow: `0 0 6px ${hexToRgba(railColor, 0.85)}`,
                }}
              />
              <span
                aria-hidden="true"
                className="absolute right-[2px] top-[18%] bottom-[12%] w-[2px] rounded-full z-10 pointer-events-none"
                style={{
                  backgroundColor: railColor,
                  boxShadow: `0 0 6px ${hexToRgba(railColor, 0.85)}`,
                }}
              />

              {/* Compact 22px Top Bulkhead Nameplate + 20px Medallions */}
              <div className="absolute inset-x-0 top-0 z-10 pointer-events-none">
                <div
                  className="relative mx-[2px] mt-[2px] h-[22px] pl-[23px] pr-[22px] border-b flex flex-col justify-center min-w-0"
                  style={{
                    background: `linear-gradient(90deg, rgba(8,12,22,0.94) 0%, rgba(12,18,32,0.9) 72%, ${hexToRgba(
                      framePrimary,
                      0.2
                    )} 100%)`,
                    borderColor: hexToRgba(framePrimary, 0.55),
                    clipPath: 'polygon(0 0, 100% 0, 100% 72%, 82% 72%, 74% 100%, 0 100%)',
                  }}
                >
                  <div
                    className="font-display text-[8px] font-extrabold uppercase tracking-wide text-slate-50 truncate leading-none"
                    style={{ textShadow: `0 1px 4px ${hexToRgba(framePrimary, 0.45)}` }}
                  >
                    {pilot.name}
                  </div>
                  {pilot.callsign && (
                    <div
                      className="font-mono text-[6px] uppercase tracking-[0.08em] truncate leading-none mt-[1px]"
                      style={{ color: framePrimary }}
                    >
                      {pilot.callsign}
                    </div>
                  )}
                </div>

                {/* Top-Left 20px Circular Faction Medallion */}
                <div
                  className="absolute top-[2px] left-[2px] size-[20px] rounded-full flex items-center justify-center overflow-hidden border"
                  style={{
                    borderColor: railColor,
                    background: `radial-gradient(circle at 35% 30%, ${hexToRgba(
                      railColor,
                      0.38
                    )} 0%, rgba(7, 11, 20, 0.96) 72%)`,
                    boxShadow: '0 1px 6px rgba(0,0,0,0.85)',
                  }}
                >
                  {factionSymbolUrl && !factionIconBroken ? (
                    <img
                      src={factionSymbolUrl}
                      alt={resolvedFactionName}
                      onError={() => setFactionIconBroken(true)}
                      className="w-[74%] h-[74%] object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
                      draggable={false}
                    />
                  ) : (
                    <span
                      className="font-display font-black text-[7px] tracking-tight"
                      style={{ color: railColor }}
                    >
                      {factionInitials || 'IN'}
                    </span>
                  )}
                </div>

                {/* Top-Right 20px Circular Rank Symbol Medallion */}
                <div
                  className="absolute top-[2px] right-[2px] size-[20px] rounded-full border flex items-center justify-center"
                  style={{
                    borderColor: framePrimary,
                    background: `radial-gradient(circle at 32% 28%, ${hexToRgba(
                      framePrimary,
                      0.32
                    )} 0%, rgba(8, 12, 22, 0.96) 74%)`,
                    boxShadow: '0 1px 6px rgba(0,0,0,0.85)',
                  }}
                >
                  <RankSymbolIcon
                    symbolKey={rank?.symbolKey}
                    rankSlug={pilot.rankSlug}
                    primaryColor={framePrimary}
                    secondaryColor={frameSecondary}
                    size={12}
                    variant="medallion"
                  />
                </div>
              </div>

              {/* Upper-Left Micro-Pips: SLOTTED & KIT */}
              {(slottedLabel || hasKit) && (
                <div className="absolute top-[26px] left-[3px] z-20 flex flex-col gap-0.5 pointer-events-none">
                  {slottedLabel && (
                    <span className="px-1 py-[1px] bg-[rgba(8,14,24,0.92)] border border-[var(--spa-border-amber)] font-mono text-[6.5px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)] leading-none">
                      SLOTTED
                    </span>
                  )}
                  {hasKit && (
                    <span className="inline-flex items-center gap-0.5 px-1 py-[1px] bg-[rgba(6,16,26,0.92)] border border-[var(--spa-border-cyan)] font-mono text-[6.5px] font-bold uppercase tracking-wider text-[var(--spa-cyan)] leading-none w-fit">
                      <span className="size-1.5 bg-[var(--spa-cyan)] shrink-0" />
                      <span>KIT</span>
                    </span>
                  )}
                </div>
              )}

              {/* Lower-Left Compact xN Owned Badge */}
              {ownedCount !== undefined && (
                <span
                  className={cn(
                    'pointer-events-none absolute left-[4px] bottom-[4px] z-20 px-1 py-0.5 bg-[#060a14]/90 border font-mono text-[7.5px] font-bold spa-tabular leading-none',
                    ownedCount > 0
                      ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                      : 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                  )}
                >
                  x{ownedCount}
                </span>
              )}

              {/* Bottom-Right Floating Borderless Rotated Ship Sprite Sticker (42px default) */}
              <div
                data-layout-region="pilot_bay_card"
                className="pointer-events-none absolute right-[3px] bottom-[3px] z-20 size-[var(--spa-layout-pilot-bay-sticker,42px)] flex items-center justify-center"
              >
                <SkinnedStickerImg
                  unitType={preferredHull}
                  kitWireId={pilot.cosmeticKitWireId}
                  alt={hullDisplayName}
                  rotationDeg={spriteRotDeg}
                  hasKit={hasKit}
                />
              </div>
            </div>

            {/* Bottom 3px 3-Segment Micro-Telemetry Bar (Shield / Hull / DPS or Cargo) */}
            <div
              aria-hidden="true"
              className="h-[3px] shrink-0 w-full flex gap-[1px] bg-slate-950"
            >
              <div className="flex-1 h-full bg-slate-900/90 overflow-hidden">
                <div className="h-full bg-sky-400" style={{ width: `${shieldBarPct}%` }} />
              </div>
              <div className="flex-1 h-full bg-slate-900/90 overflow-hidden">
                <div className="h-full bg-emerald-400" style={{ width: `${hullBarPct}%` }} />
              </div>
              <div className="flex-1 h-full bg-slate-900/90 overflow-hidden">
                <div
                  className={cn('h-full', useCargoBar ? 'bg-amber-400' : 'bg-orange-400')}
                  style={{ width: `${thirdBarPct}%` }}
                />
              </div>
            </div>
            </div>
          </div>
        </TooltipTrigger>

        <TooltipContent side="right" className="w-56 p-2.5 font-mono text-[10px]">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
            <div className="min-w-0">
              <div className="font-display text-xs font-bold uppercase text-white truncate">
                {pilot.name}
              </div>
              {pilot.callsign && (
                <div className="text-[9px] uppercase truncate" style={{ color: framePrimary }}>
                  "{pilot.callsign}"
                </div>
              )}
            </div>
            <span className="text-[9.5px] text-[var(--spa-amber-hot)] shrink-0">
              {rank?.abbreviation ?? pilot.rankSlug}
            </span>
          </div>
          <div className="mt-1.5 flex flex-col gap-0.5 text-[10px] text-[var(--spa-text-secondary)]">
            <div>
              Faction: <span className="text-white">{resolvedFactionName}</span>
            </div>
            <div>
              Hull: <span className="text-[var(--spa-cyan)]">{tooltipHullLabel}</span>
            </div>
            {kitDisplayName && (
              <div>
                Kit: <span className="text-[var(--spa-cyan)]">{kitDisplayName}</span>
              </div>
            )}
            <div className="flex items-center justify-between pt-0.5 border-t border-white/10 mt-0.5">
              <span>{ownedCount !== undefined ? `Owned: x${ownedCount}` : 'Catalog'}</span>
              {slottedLabel && (
                <span className="text-[var(--spa-amber-hot)] font-bold">{slottedLabel}</span>
              )}
            </div>
          </div>
        </TooltipContent>
      </Tooltip>
    );
  }
);
PilotThumbnailTile.displayName = 'PilotThumbnailTile';
