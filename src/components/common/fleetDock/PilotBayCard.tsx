// src/components/common/fleetDock/PilotBayCard.tsx
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Crown,
  GitBranch,
  Lock,
  Plus,
  X,
} from 'lucide-react';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '../../campaign/factionStyles';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { formatUnitClassName, getUnitSpriteUrl } from '../../../utils/unitFormatting';
import {
  formatDoctrineCategoryName,
  formatDoctrineChoiceCompact,
  formatPerkStatSummary,
  sortDoctrinesByEchelon,
} from '../../../utils/pilotFleetValidation';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotProfile,
  PilotRank,
} from '../../../services/pilotAdminService';
import type { LoreNation, SPAUnitConfig } from '../../../services/spaService';
import { useSkinnedUnitThumbnail } from '../../../renderer/webgl2/shipThumbnailBaker';
import { cn } from '@/lib/utils';
import { getUnitDisplayRotationDeg } from '@/components/ui/tactical';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { getPilotRankTheme } from '../PilotCcgCard';
import { RankSymbolIcon } from '../RankSymbolIcon';
import {
  BAY_CARD_CLIP,
  BAY_FACTION_FALLBACK,
  BLUEPRINT_GRID_STYLE,
  bayHexToRgba,
  darkenBayHex,
  formatSnakeLabel,
} from './fleetDockUtils';
import { UnitTelemetryTooltipBody } from './UnitTelemetryTooltipBody';

const SkinnedBayUnitImg: React.FC<{
  unitType: string;
  kitWireId?: number;
  alt: string;
  rotationDeg: number;
  filter?: string;
  className: string;
}> = React.memo(({ unitType, kitWireId, alt, rotationDeg, filter, className }) => {
  const src = useSkinnedUnitThumbnail(unitType, kitWireId);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      style={{
        transform: `rotate(${rotationDeg}deg)`,
        ...(filter ? { filter } : {}),
      }}
      className={className}
      draggable={false}
    />
  );
});
SkinnedBayUnitImg.displayName = 'SkinnedBayUnitImg';

export interface PilotBayCardProps {
  sqId: number;
  slotIdx: number;
  unitClass?: string;
  cfg: SPAUnitConfig | null;
  pilot?: PilotProfile;
  dronePilot?: PilotProfile;
  rank?: PilotRank;
  faction?: LoreNation;
  pilotDoctrines: CatalogDoctrine[];
  pilotSkills: CatalogSkill[];
  pilotPerks: CatalogPerk[];
  droneFallbackLabel?: string | null;
  slotErr?: string;
  isSlotConflict: boolean;
  conflictReason?: string | null;
  prefMatched: boolean;
  isLeaderSlot: boolean;
  readOnly: boolean;
  overrideCosmeticKitWireId?: number;
  shieldBarPct: number;
  hullBarPct: number;
  thirdBarPct: number;
  useCargoBar: boolean;
  isDraggable: boolean;
  isDraggingSelf: boolean;
  isDropTarget: boolean;
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onOpenEnlist: () => void;
  onOpenHullDocker: () => void;
  onUndockUnit: () => void;
  onInspectPilot?: (pilotId: number) => void;
  onClearPilot?: () => void;
}

export const PilotBayCard: React.FC<PilotBayCardProps> = React.memo(
  ({
    sqId,
    slotIdx,
    unitClass,
    cfg,
    pilot,
    dronePilot,
    rank,
    faction,
    pilotDoctrines,
    pilotSkills,
    pilotPerks,
    droneFallbackLabel,
    slotErr,
    isSlotConflict,
    conflictReason,
    prefMatched,
    isLeaderSlot,
    readOnly,
    overrideCosmeticKitWireId,
    shieldBarPct,
    hullBarPct,
    thirdBarPct,
    useCargoBar,
    isDraggable,
    isDraggingSelf,
    isDropTarget,
    onDragStart,
    onDragOver,
    onDragLeave,
    onDrop,
    onDragEnd,
    onOpenEnlist,
    onOpenHullDocker,
    onUndockUnit,
    onInspectPilot,
    onClearPilot,
  }) => {
    const [portraitBroken, setPortraitBroken] = useState(false);
    const [bgBroken, setBgBroken] = useState(false);
    const [factionIconBroken, setFactionIconBroken] = useState(false);

    const displayPilot = pilot ?? dronePilot;
    const isDroneCard = !pilot && Boolean(dronePilot);

    const portraitUrl = displayPilot ? resolveNarrativeMediaUrl(displayPilot.portraitAssetKey) : '';
    const bgUrl = displayPilot ? resolveNarrativeMediaUrl(displayPilot.backgroundAssetKey) : '';
    const factionSymbolUrl = faction ? resolveNarrativeMediaUrl(faction.symbolAssetKey) : '';

    useEffect(() => setPortraitBroken(false), [portraitUrl]);
    useEffect(() => setBgBroken(false), [bgUrl]);
    useEffect(() => setFactionIconBroken(false), [factionSymbolUrl]);

    const portraitFraming = useMemo(
      () => mergeSpriteFraming(defaultSpriteFraming(false), displayPilot?.portraitFraming),
      [displayPilot?.portraitFraming]
    );

    const isCmdShip = Boolean(cfg?.isCommandShip);
    const hasError = Boolean(slotErr || isSlotConflict);
    const spriteUrl = unitClass ? getUnitSpriteUrl(unitClass) : '';
    const hullDisplayName = cfg ? cfg.displayName || formatUnitClassName(unitClass || '') : '';
    const spriteRotDeg = unitClass ? getUnitDisplayRotationDeg(unitClass) : 0;

    const rankTheme = getPilotRankTheme(displayPilot?.rankSlug ?? 'ensign');
    const framePrimary =
      (displayPilot?.cardFrameColor || '').trim() ||
      (rank?.accentColor || '').trim() ||
      rankTheme.primary;
    const frameSecondary = (displayPilot?.cardFrameColor || '').trim()
      ? darkenBayHex(framePrimary, 0.62)
      : (rank?.accentColorSecondary || '').trim() || rankTheme.secondary;
    const railColor =
      (displayPilot?.cardRailColor || '').trim() ||
      (faction?.accentColor || '').trim() ||
      (displayPilot ? BAY_FACTION_FALLBACK[displayPilot.factionSlug] : undefined) ||
      '#38bdf8';

    const resolvedFactionName = faction?.name || (displayPilot ? formatSnakeLabel(displayPilot.factionSlug) : '');
    const factionInitials = resolvedFactionName
      .split(/[\s_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
    const pilotInitials = displayPilot
      ? displayPilot.name
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? '')
          .join('')
      : '';

    const frameBackground = hasError
      ? 'linear-gradient(155deg, #f87171 0%, #be123c 55%, #f87171 100%)'
      : displayPilot
      ? `linear-gradient(155deg, ${framePrimary} 0%, ${frameSecondary} 52%, ${framePrimary} 100%)`
      : isCmdShip
      ? 'linear-gradient(155deg, #f59e0b 0%, #b45309 100%)'
      : 'linear-gradient(155deg, #334155 0%, #1e293b 100%)';

    const frameShadow = hasError
      ? '0 0 0 1.5px rgba(248,113,113,0.95), 0 0 18px rgba(244,63,94,0.72)'
      : prefMatched
      ? '0 0 0 1px rgba(52,211,153,0.85), 0 2px 12px rgba(16,185,129,0.22)'
      : displayPilot && (rank?.isAdmiralTier || rankTheme.glow || displayPilot.cardFrameColor)
      ? `0 0 10px ${bayHexToRgba(framePrimary, 0.28)}`
      : '0 3px 10px rgba(0,0,0,0.5)';
    const effectiveKitWireId =
      overrideCosmeticKitWireId && overrideCosmeticKitWireId > 0
        ? overrideCosmeticKitWireId
        : pilot?.cosmeticKitWireId;
    const isNonPreferredHull = Boolean(
      pilot && !prefMatched && pilot.preferredUnitClass
    );

    const shipStickerFilter = isSlotConflict
      ? 'drop-shadow(0 0 1.5px rgba(254,202,202,0.98)) drop-shadow(0 0 4px rgba(248,113,113,0.95)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))'
      : prefMatched
      ? 'drop-shadow(0 0 1.5px rgba(167,243,208,0.98)) drop-shadow(0 0 4px rgba(52,211,153,0.95)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))'
      : 'drop-shadow(0 0 1px rgba(248,250,252,0.95)) drop-shadow(0 0 3.5px rgba(56,189,248,0.88)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))';

    return (
      <div
        draggable={isDraggable}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
        className={cn(
          'relative w-full max-w-[var(--spa-layout-pilot-bay-max-w,92px)] aspect-[2/3] min-w-0 transition-opacity select-none',
          isDraggingSelf && 'opacity-45',
          isDropTarget && 'outline outline-2 outline-cyan-400 outline-offset-1 rounded-[5px]'
        )}
      >
        {unitClass && cfg ? (
          <div
            style={{
              clipPath: BAY_CARD_CLIP,
              background: frameBackground,
              boxShadow: frameShadow,
              padding: displayPilot || hasError ? '2px' : '1.5px',
            }}
            className={cn(
              'w-full h-full transition-transform duration-150',
              !readOnly && 'hover:-translate-y-0.5 hover:brightness-110'
            )}
          >
            <div
              className="relative w-full h-full flex flex-col overflow-hidden bg-[#070b14]"
              style={{ clipPath: BAY_CARD_CLIP }}
            >
              {displayPilot ? (
                /* =========================================================
                   COMPACT 2:3 PILOT (OR CONFIGURED DRONE) CARD + STICKER SHIP SPRITE
                   ========================================================= */
                <div className="group/pbay relative flex-1 min-h-0 w-full overflow-hidden bg-[#070b14]">
                  {/* Pilot Portrait & Card Surface (Enlistment Trigger + Pilot/Drone Tooltip) */}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <div
                          role={readOnly ? undefined : 'button'}
                          tabIndex={readOnly ? undefined : 0}
                          onClick={readOnly ? undefined : onOpenEnlist}
                          onKeyDown={
                            readOnly
                              ? undefined
                              : (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onOpenEnlist();
                                  }
                                }
                          }
                          aria-label={
                            isDroneCard
                              ? `${readOnly ? 'Drone ' : 'Enlist pilot for drone '}${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                              : `${readOnly ? '' : 'Swap pilot '}${displayPilot.name} in Squad ${sqId} bay ${slotIdx + 1}`
                          }
                          className={cn(
                            'absolute inset-0 overflow-hidden bg-[#070b14]',
                            readOnly ? 'cursor-default' : 'cursor-pointer'
                          )}
                        />
                      }
                    >
                      {/* Layer 1: Card Backdrop (Glowing Red Portrait Background on invalid/ineligible slot) */}
                      {hasError ? (
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            background:
                              'radial-gradient(ellipse at 50% 45%, rgba(244,63,94,0.82) 0%, rgba(159,18,57,0.92) 55%, rgba(69,10,26,0.98) 100%)',
                            boxShadow: 'inset 0 0 22px rgba(254,202,202,0.55)',
                          }}
                        />
                      ) : bgUrl && !bgBroken ? (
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
                            background: `radial-gradient(ellipse at 35% 32%, ${bayHexToRgba(
                              railColor,
                              0.24
                            )} 0%, rgba(12, 18, 32, 0.94) 55%, rgba(5, 8, 16, 1) 100%)`,
                          }}
                        />
                      )}

                      {/* Subtle Top/Bottom Contrast Vignette */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background:
                            'linear-gradient(180deg, rgba(6,10,18,0.55) 0%, rgba(6,10,18,0.06) 28%, rgba(6,10,18,0.06) 70%, rgba(5,8,16,0.52) 100%)',
                        }}
                      />

                      {/* Layer 2: Full-Bleed Pilot Portrait */}
                      {portraitUrl && !portraitBroken ? (
                        <img
                          src={portraitUrl}
                          alt={displayPilot.name}
                          onError={() => setPortraitBroken(true)}
                          style={buildSpriteTransformStyle(portraitFraming)}
                          className="absolute inset-x-0 bottom-0 top-[11%] w-full h-[89%] object-contain object-bottom drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] pointer-events-none"
                          draggable={false}
                        />
                      ) : (
                        <div className="absolute inset-x-0 top-[20%] bottom-[22%] flex items-center justify-center pointer-events-none">
                          <div
                            className="size-10 rounded-full border flex items-center justify-center font-display font-black text-sm tracking-wider"
                            style={{
                              borderColor: bayHexToRgba(framePrimary, 0.45),
                              backgroundColor: 'rgba(10, 15, 28, 0.78)',
                              color: framePrimary,
                            }}
                          >
                            {pilotInitials || 'PL'}
                          </div>
                        </div>
                      )}

                      {/* Dual Side Faction Energy Rails */}
                      <span
                        aria-hidden="true"
                        className="absolute left-[2px] top-[18%] bottom-[12%] w-[2px] rounded-full z-10 pointer-events-none"
                        style={{
                          backgroundColor: railColor,
                          boxShadow: `0 0 6px ${bayHexToRgba(railColor, 0.85)}`,
                        }}
                      />
                      <span
                        aria-hidden="true"
                        className="absolute right-[2px] top-[18%] bottom-[12%] w-[2px] rounded-full z-10 pointer-events-none"
                        style={{
                          backgroundColor: railColor,
                          boxShadow: `0 0 6px ${bayHexToRgba(railColor, 0.85)}`,
                        }}
                      />

                      {/* Top Bulkhead Nameplate + Dual Medallions */}
                      <div className="absolute inset-x-0 top-0 z-10 pointer-events-none">
                        <div
                          className="relative mx-[2px] mt-[2px] h-[22px] pl-[23px] pr-[22px] border-b flex flex-col justify-center min-w-0"
                          style={{
                            background: `linear-gradient(90deg, rgba(8,12,22,0.94) 0%, rgba(12,18,32,0.9) 72%, ${bayHexToRgba(
                              framePrimary,
                              0.2
                            )} 100%)`,
                            borderColor: bayHexToRgba(framePrimary, 0.55),
                            clipPath: 'polygon(0 0, 100% 0, 100% 72%, 82% 72%, 74% 100%, 0 100%)',
                          }}
                        >
                          <div
                            className="font-display text-[8px] font-extrabold uppercase tracking-wide text-slate-50 truncate leading-none"
                            style={{
                              textShadow: `0 1px 4px ${bayHexToRgba(framePrimary, 0.45)}`,
                            }}
                          >
                            {displayPilot.name}
                          </div>
                          {displayPilot.callsign && (
                            <div
                              className="font-mono text-[6px] uppercase tracking-[0.08em] truncate leading-none mt-[1px]"
                              style={{ color: framePrimary }}
                            >
                              {displayPilot.callsign}
                            </div>
                          )}
                        </div>

                        {/* Top-Left Faction Medallion */}
                        <div
                          className="absolute top-[2px] left-[2px] size-[20px] rounded-full flex items-center justify-center overflow-hidden border"
                          style={{
                            borderColor: railColor,
                            background: `radial-gradient(circle at 35% 30%, ${bayHexToRgba(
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

                        {/* Top-Right Rank Symbol Medallion */}
                        <div
                          className="absolute top-[2px] right-[2px] size-[20px] rounded-full border flex items-center justify-center"
                          style={{
                            borderColor: framePrimary,
                            background: `radial-gradient(circle at 32% 28%, ${bayHexToRgba(
                              framePrimary,
                              0.32
                            )} 0%, rgba(8, 12, 22, 0.96) 74%)`,
                            boxShadow: '0 1px 6px rgba(0,0,0,0.85)',
                          }}
                        >
                          <RankSymbolIcon
                            symbolKey={rank?.symbolKey}
                            rankSlug={displayPilot.rankSlug}
                            primaryColor={framePrimary}
                            secondaryColor={frameSecondary}
                            size={12}
                            variant="medallion"
                          />
                        </div>
                      </div>

                      {/* Upper-Left Status Pips (Drone / Affinity / Non-Preferred / Leader / Slot Error) */}
                      {(isDroneCard || prefMatched || isNonPreferredHull || isLeaderSlot || hasError) && (
                        <div className="absolute top-[26px] left-[3px] z-20 flex flex-col gap-0.5 pointer-events-none">
                          {isDroneCard && (
                            <span
                              aria-label={isCmdShip ? 'Command Ship requires Admiral' : 'Drone bay'}
                              className={cn(
                                'px-1 py-0.5 rounded-sm border inline-flex items-center gap-0.5 text-[6px] font-mono font-bold uppercase leading-none shadow',
                                isCmdShip
                                  ? 'bg-amber-950/95 border-amber-400/90 text-amber-200'
                                  : 'bg-slate-950/90 border-cyan-400/75 text-cyan-200'
                              )}
                            >
                              {isCmdShip ? (
                                <>
                                  <Lock className="size-2 shrink-0" />
                                  <span>ADM REQ</span>
                                </>
                              ) : (
                                <>
                                  <Bot className="size-2 shrink-0" />
                                  <span>DRONE</span>
                                </>
                              )}
                            </span>
                          )}
                          {hasError && (
                            <span
                              aria-label="Slot validation error"
                              className="px-1 py-0.5 rounded-sm bg-rose-950/95 border border-rose-400/90 inline-flex items-center gap-0.5 text-[6.5px] font-mono font-bold uppercase text-rose-200 shadow"
                            >
                              <AlertTriangle className="size-2 shrink-0" />
                              <span>ERR</span>
                            </span>
                          )}
                          {!isDroneCard && prefMatched && (
                            <span
                              aria-hidden="true"
                              className="size-3.5 rounded-full bg-emerald-950/95 border border-emerald-400/90 flex items-center justify-center text-[8px] leading-none text-emerald-300 shadow"
                            >
                              ★
                            </span>
                          )}
                          {!isDroneCard && isNonPreferredHull && (
                            <span
                              aria-label="Non-preferred hull: skills and perks inactive"
                              className="px-1 py-0.5 rounded-sm bg-amber-950/95 border border-amber-400/80 text-[6px] font-mono font-bold uppercase text-amber-200 leading-none shadow"
                            >
                              OFF-HULL
                            </span>
                          )}
                          {!isDroneCard && isLeaderSlot && (
                            <span
                              aria-hidden="true"
                              className="size-3.5 rounded-full bg-amber-950/95 border border-amber-400/90 flex items-center justify-center text-amber-300 shadow"
                            >
                              <Crown className="size-2" />
                            </span>
                          )}
                        </div>
                      )}

                      {/* Lower-Left Compact Cost Pill */}
                      <span className="pointer-events-none absolute left-[4px] bottom-[4px] z-20 px-1 py-0.5 rounded-sm bg-[#060a14]/85 font-mono text-[7.5px] font-bold spa-tabular text-amber-300 leading-none">
                        ${cfg.resourceCost}
                      </span>
                    </TooltipTrigger>

                    <TooltipContent side="top" className="w-64 font-sans text-xs p-2.5">
                      {slotErr && (
                        <div className="mb-1.5 px-1.5 py-1 rounded bg-rose-950/90 border border-rose-400/70 text-[10px] font-mono text-rose-200">
                          {slotErr}
                        </div>
                      )}
                      {isDroneCard ? (
                        <div className="flex flex-col gap-1">
                          <div className="font-semibold text-cyan-200">
                            {isCmdShip
                              ? 'Command Ship (Admiral Required)'
                              : `Drone Bay · ${hullDisplayName}`}
                          </div>
                          {!isCmdShip && droneFallbackLabel && (
                            <div className="font-mono text-[10px] text-cyan-300/90 leading-snug">
                              {droneFallbackLabel}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-300 leading-snug">
                            {isCmdShip
                              ? readOnly
                                ? 'Command Ships require an Admiral-tier pilot (configure in Barracks).'
                                : 'Command Ships require an Admiral-tier pilot. Click to enlist.'
                              : readOnly
                              ? 'Unpiloted drones fall back to squad officer AI behavior (or class drone protocol if unled).'
                              : 'Click card to enlist a pilot · Click ship sprite to swap hull · Drag bay to reorder.'}
                          </div>
                        </div>
                      ) : pilot ? (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate flex items-center gap-1">
                              {isLeaderSlot && <Crown className="size-3 text-amber-300 shrink-0" />}
                              <span className="truncate">{pilot.name}</span>
                            </div>
                            {pilot.callsign && (
                              <div
                                className="font-mono text-[9.5px] uppercase tracking-wider truncate"
                                style={{ color: framePrimary }}
                              >
                                {pilot.callsign}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <RankSymbolIcon
                              symbolKey={rank?.symbolKey}
                              rankSlug={pilot.rankSlug}
                              primaryColor={framePrimary}
                              secondaryColor={frameSecondary}
                              size={15}
                            />
                            <span className="font-mono text-[10px] text-amber-200">
                              {rank?.displayName ?? pilot.rankSlug}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-300">
                          <span>{resolvedFactionName}</span>
                          <span className="font-mono text-[9.5px] uppercase text-slate-400">
                            {formatSnakeLabel(pilot.formationPlacementPref)}
                          </span>
                        </div>

                        <div className="text-[10.5px]">
                          {prefMatched ? (
                            <span className="text-emerald-300 font-medium">
                              ★ Preferred Hull Active ({hullDisplayName}) — Skills &amp; Perks ON
                            </span>
                          ) : pilot.preferredUnitClass ? (
                            <span className="text-amber-300 font-medium">
                              Non-preferred hull (prefers {formatUnitClassName(pilot.preferredUnitClass)}) — Skills &amp; Perks inactive; Doctrines &amp; Rank remain active
                            </span>
                          ) : (
                            <span className="text-slate-400">Universal Hull</span>
                          )}
                        </div>

                        {(rank?.isAdmiralTier || rank?.canPilotCommandShip) &&
                          pilot.commandShipAuxCap > 0 && (
                            <div className="text-[10px] font-mono text-amber-300">
                              AUX {pilot.commandShipAuxCap}×{' '}
                              {formatUnitClassName(pilot.commandShipAuxUnitClass)}
                            </div>
                          )}

                        {pilotDoctrines.length > 0 && (
                          <div className="border-t border-white/10 pt-1 flex flex-col gap-0.5 text-[10.5px] text-cyan-200">
                            {sortDoctrinesByEchelon(pilotDoctrines).map((d) => (
                              <div key={d.doctrineId} className="truncate">
                                <span className="font-mono text-[9px] uppercase text-slate-400 mr-1">
                                  {formatDoctrineCategoryName(d.brainLayer)}:
                                </span>
                                {formatDoctrineChoiceCompact(d)}
                              </div>
                            ))}
                          </div>
                        )}

                        {pilotSkills.length > 0 && (
                          <div className="text-[10.5px] text-emerald-200">
                            <span className="font-mono text-[9px] uppercase text-slate-400 mr-1">
                              Skills:
                            </span>
                            {pilotSkills
                              .map((s) => `${s.displayName} (${Math.round(s.cooldownSec)}s)`)
                              .join(', ')}
                          </div>
                        )}

                        {pilotPerks.length > 0 && (
                          <div className="flex flex-col gap-0.5 text-[10px] text-purple-200">
                            {pilotPerks.map((pk) => (
                              <div key={pk.perkId} className="truncate">
                                <span className="font-mono text-[9px] text-purple-300 mr-1">
                                  [{formatSnakeLabel(pk.perkCategory)}]
                                </span>
                                {formatPerkStatSummary(pk)}
                              </div>
                            ))}
                          </div>
                        )}

                        {!readOnly && (
                          <div className="border-t border-white/10 pt-1 text-[9.5px] text-slate-400">
                            Click card to enlist · Click ship sprite to swap hull · Drag bay to reorder
                          </div>
                        )}
                      </div>
                      ) : null}
                    </TooltipContent>
                  </Tooltip>

                  {/* Upper-Right Hover Inspect / Clear Pilot Micro-Actions (Sibling, non-nested) */}
                  {!readOnly && pilot && (onInspectPilot || onClearPilot) && (
                    <div className="absolute top-[26px] right-[3px] z-30 flex flex-col gap-0.5 opacity-0 group-hover/pbay:opacity-100 focus-within:opacity-100 transition-opacity">
                      {onInspectPilot && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectPilot(pilot.pilotId);
                          }}
                          aria-label={`Inspect ${pilot.name}`}
                          className="size-4 rounded bg-slate-950/95 border border-amber-400/75 flex items-center justify-center text-amber-300 hover:bg-amber-500 hover:text-slate-950 cursor-pointer shadow"
                        >
                          <GitBranch className="size-2.5" />
                        </button>
                      )}
                      {onClearPilot && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClearPilot();
                          }}
                          aria-label={`Unassign ${pilot.name} (revert to Drone)`}
                          className="size-4 rounded bg-slate-950/95 border border-rose-500/75 flex items-center justify-center text-rose-300 hover:bg-rose-500 hover:text-white cursor-pointer shadow"
                        >
                          <X className="size-2.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Floating Docked Ship Sprite Sticker (Borderless + Contour Glow — Sibling Tooltip) */}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <div
                          role={readOnly ? undefined : 'button'}
                          tabIndex={readOnly ? undefined : 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!readOnly) onOpenHullDocker();
                          }}
                          onKeyDown={
                            readOnly
                              ? undefined
                              : (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onOpenHullDocker();
                                  }
                                }
                          }
                          aria-label={
                            readOnly
                              ? `${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                              : `Rapid Docker: swap ${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                          }
                          className={cn(
                            'group/hull absolute right-[3px] bottom-[3px] z-30 size-[var(--spa-layout-pilot-bay-sticker,46px)] bg-transparent border-0 p-0 flex items-center justify-center transition-transform duration-150',
                            readOnly
                              ? 'cursor-default'
                              : 'cursor-pointer hover:scale-110 hover:brightness-115'
                          )}
                        />
                      }
                    >
                      {spriteUrl ? (
                        <SkinnedBayUnitImg
                          unitType={unitClass}
                          kitWireId={effectiveKitWireId}
                          alt={hullDisplayName}
                          rotationDeg={spriteRotDeg}
                          filter={shipStickerFilter}
                          className="w-full h-full object-contain pointer-events-none"
                        />
                      ) : (
                        <span className="font-mono text-[8px] font-bold uppercase text-slate-200 drop-shadow-[0_0_4px_rgba(56,189,248,0.9)]">
                          {hullDisplayName.slice(0, 3)}
                        </span>
                      )}

                      {!readOnly && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUndockUnit();
                          }}
                          aria-label={`Undock ${hullDisplayName}`}
                          className="absolute -top-0.5 -right-0.5 size-3.5 rounded-full bg-slate-950/95 border border-slate-600/80 flex items-center justify-center text-slate-300 hover:bg-rose-500 hover:border-rose-400 hover:text-white opacity-0 group-hover/hull:opacity-100 focus-visible:opacity-100 transition cursor-pointer"
                        >
                          <X className="size-2" />
                        </button>
                      )}
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="w-56 p-2.5">
                      {isSlotConflict && conflictReason && (
                        <div className="mb-1.5 px-1.5 py-1 border border-red-400/70 bg-red-600/25 font-mono text-[9px] font-bold text-red-200 leading-snug">
                          {conflictReason}
                        </div>
                      )}
                      <UnitTelemetryTooltipBody unit={cfg} />
                    </TooltipContent>
                  </Tooltip>
                </div>
              ) : (
                /* =========================================================
                   HOLO-BLUEPRINT DRONE / UNASSIGNED 2:3 BAY CARD
                   ========================================================= */
                <div className="relative flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <div
                          role={readOnly ? undefined : 'button'}
                          tabIndex={readOnly ? undefined : 0}
                          onClick={readOnly ? undefined : onOpenEnlist}
                          onKeyDown={
                            readOnly
                              ? undefined
                              : (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onOpenEnlist();
                                  }
                                }
                          }
                          aria-label={`${readOnly ? 'Drone ' : 'Enlist pilot for drone '}${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`}
                          style={BLUEPRINT_GRID_STYLE}
                          className={cn(
                            'group/pbay relative flex-1 min-h-0 w-full flex flex-col items-center justify-center overflow-hidden px-1',
                            readOnly ? 'cursor-default' : 'cursor-pointer'
                          )}
                        />
                      }
                    >
                      {/* Top Header Strip */}
                      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-1.5 pt-1 pb-1 bg-gradient-to-b from-[#050914]/90 to-transparent flex items-center justify-between gap-1">
                        <span
                          className={cn(
                            'font-mono text-[7px] font-bold uppercase tracking-wider truncate',
                            isCmdShip ? 'text-amber-300' : 'text-cyan-300/85'
                          )}
                        >
                          {isCmdShip ? 'ADM REQ' : 'DRONE'}
                        </span>
                        <span
                          aria-hidden="true"
                          className={cn(
                            'size-4 rounded-full border flex items-center justify-center shadow shrink-0',
                            isCmdShip
                              ? 'bg-amber-950/95 border-amber-400/90 text-amber-300'
                              : 'bg-slate-950/90 border-cyan-500/50 text-cyan-300/90'
                          )}
                        >
                          {isCmdShip ? <Lock className="size-2" /> : <Bot className="size-2.5" />}
                        </span>
                      </div>

                      {/* Error Badge */}
                      {hasError && (
                        <span
                          aria-label="Slot validation error"
                          className="pointer-events-none absolute top-[22px] left-[3px] z-20 px-1 py-0.5 rounded-sm bg-rose-950/95 border border-rose-400/90 inline-flex items-center gap-0.5 text-[6.5px] font-mono font-bold uppercase text-rose-200 shadow"
                        >
                          <AlertTriangle className="size-2 shrink-0" />
                          <span>ERR</span>
                        </span>
                      )}

                      {/* Centered Recognizable Ship Sprite (uses Grand Admiral override kit when active) */}
                      {spriteUrl ? (
                        overrideCosmeticKitWireId && overrideCosmeticKitWireId > 0 ? (
                          <SkinnedBayUnitImg
                            unitType={unitClass}
                            kitWireId={overrideCosmeticKitWireId}
                            alt={hullDisplayName}
                            rotationDeg={spriteRotDeg}
                            filter={shipStickerFilter}
                            className="size-11 sm:size-12 object-contain pointer-events-none"
                          />
                        ) : (
                          <img
                            src={spriteUrl}
                            alt={hullDisplayName}
                            style={{
                              transform: `rotate(${spriteRotDeg}deg)`,
                              filter: shipStickerFilter,
                            }}
                            className="size-11 sm:size-12 object-contain pointer-events-none"
                            draggable={false}
                          />
                        )
                      ) : (
                        <span className="font-mono text-[9px] font-bold uppercase text-cyan-200/80">
                          {hullDisplayName.slice(0, 3)}
                        </span>
                      )}
                    </TooltipTrigger>

                    <TooltipContent side="top" className="w-64 font-sans text-xs p-2.5">
                      {slotErr && (
                        <div className="mb-1.5 px-1.5 py-1 rounded bg-rose-950/90 border border-rose-400/70 text-[10px] font-mono text-rose-200">
                          {slotErr}
                        </div>
                      )}
                      <div className="flex flex-col gap-1">
                        <div className="font-semibold text-cyan-200">
                          {isCmdShip
                            ? 'Command Ship (Admiral Required)'
                            : `Drone Bay · ${hullDisplayName}`}
                        </div>
                        {!isCmdShip && droneFallbackLabel && (
                          <div className="font-mono text-[10px] text-cyan-300/90 leading-snug">
                            {droneFallbackLabel}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-300 leading-snug">
                          {isCmdShip
                            ? readOnly
                              ? 'Command Ships require an Admiral-tier pilot (configure in Barracks).'
                              : 'Command Ships require an Admiral-tier pilot. Click to enlist.'
                            : readOnly
                            ? 'Unpiloted drones fall back to squad officer AI behavior (or class drone protocol if unled).'
                            : 'Click blueprint to enlist a pilot · Click hull bar below to swap chassis · Drag bay to reorder.'}
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>

                  {/* Lower Hull Footer Bar (Rapid Docker Trigger for Drone Bays) */}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <div
                          role={readOnly ? undefined : 'button'}
                          tabIndex={readOnly ? undefined : 0}
                          onClick={readOnly ? undefined : onOpenHullDocker}
                          onKeyDown={
                            readOnly
                              ? undefined
                              : (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onOpenHullDocker();
                                  }
                                }
                          }
                          aria-label={
                            readOnly
                              ? `${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                              : `Rapid Docker: swap ${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                          }
                          className={cn(
                            'group/hull relative shrink-0 w-full px-1.5 py-1 border-t flex items-center justify-between gap-1 transition',
                            readOnly ? 'cursor-default' : 'cursor-pointer',
                            isSlotConflict
                              ? 'bg-red-950/80 border-red-400/60'
                              : 'bg-gradient-to-b from-slate-900/95 to-[#050810] border-cyan-500/25 hover:from-slate-800/95'
                          )}
                        />
                      }
                    >
                      <span className="font-display text-[8px] font-bold uppercase text-slate-100 truncate">
                        {hullDisplayName}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="font-mono text-[8px] font-bold spa-tabular text-amber-300/95">
                          ${cfg.resourceCost}
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUndockUnit();
                            }}
                            aria-label={`Undock ${hullDisplayName}`}
                            className="size-3.5 rounded-full bg-slate-950/90 border border-slate-700/80 flex items-center justify-center text-slate-300 hover:bg-rose-500 hover:border-rose-400 hover:text-white opacity-0 group-hover/hull:opacity-100 focus-visible:opacity-100 transition cursor-pointer"
                          >
                            <X className="size-2" />
                          </button>
                        )}
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="w-56 p-2.5">
                      {isSlotConflict && conflictReason && (
                        <div className="mb-1.5 px-1.5 py-1 border border-red-400/70 bg-red-600/25 font-mono text-[9px] font-bold text-red-200 leading-snug">
                          {conflictReason}
                        </div>
                      )}
                      <UnitTelemetryTooltipBody unit={cfg} />
                    </TooltipContent>
                  </Tooltip>
                </div>
              )}

              {/* 3-SEGMENT MICRO-TELEMETRY FOOTER (3px bars) */}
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
        ) : (
          /* =========================================================
             EMPTY HANGAR BAY SLOT (2:3 PROPORTIONS)
             ========================================================= */
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={readOnly ? undefined : onOpenHullDocker}
                  aria-label={
                    readOnly
                      ? `Empty bay ${slotIdx + 1} in Squad ${sqId}`
                      : `Rapid Docker: dock hull into Squad ${sqId} bay ${slotIdx + 1}`
                  }
                  style={{ clipPath: BAY_CARD_CLIP }}
                  className={cn(
                    'w-full h-full border border-dashed border-slate-800/90 bg-[rgba(5,9,17,0.52)] flex flex-col items-center justify-center gap-1.5 transition',
                    readOnly
                      ? 'cursor-default text-slate-700'
                      : 'cursor-pointer text-slate-500 hover:border-cyan-500/70 hover:text-cyan-300 hover:bg-cyan-950/20'
                  )}
                />
              }
            >
              {readOnly ? (
                <span className="font-mono text-[10px] text-slate-700">—</span>
              ) : (
                <>
                  <Plus className="size-4" />
                  <span className="font-mono text-[8px] uppercase tracking-wider opacity-75">
                    0{slotIdx + 1}
                  </span>
                </>
              )}
            </TooltipTrigger>
            <TooltipContent side="top" className="font-sans text-[11px]">
              {readOnly
                ? 'Empty bay (configure squads in Barracks).'
                : 'Click to dock a ship hull via Rapid Docker.'}
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    );
  }
);
PilotBayCard.displayName = 'PilotBayCard';
