// src/components/common/PilotCcgCard.tsx
// 4-Zone 2:3 Tactical Bulkhead Pilot CCG Card (Barracks, Collection, Pack, Evolution, Admin).
// Strictly Chassis-vs-Brain split: NEVER displays ship hull stats (HP, Shields, Speed, Weapons, Fleet Cap).
// 100% DB-driven colors, rank SVG symbols, faction insignia, portrait sprites & card backdrops.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  type CatalogDoctrine,
  type CatalogPerk,
  type CatalogSkill,
  type PilotProfile,
  type PilotRank,
  type UnitStatVarMeta,
} from '../../services/pilotAdminService';
import type { LoreNation, SPAUnitConfig } from '../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import {
  formatDoctrineCategoryName,
  formatDoctrineCategoryShortTag,
  formatDoctrineChoiceCompact,
  formatRankEchelonScope,
  sortDoctrinesByEchelon,
} from '../../utils/pilotFleetValidation';
import { formatUnitClassName } from '../../utils/unitFormatting';
import { formatPerkModifierSummary } from '../../utils/unitStatModifiers';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '../campaign/factionStyles';
import { RankSymbolIcon } from './RankSymbolIcon';
import {
  CollectorCardBackdropLayer,
  CollectorCardCrestWatermark,
  CollectorCardFrameAccents,
  CollectorCardOverlayLayer,
  CollectorCardSponsorRibbon,
  buildPortraitRimFilter,
  resolveCollectorCardStyle,
} from '../barracks/PilotCollectorCard';
import {
  type SPACosmeticKit,
  resolveCosmeticKit,
  subscribeCosmeticKits,
} from '../../renderer/webgl2/cosmeticKitLut';

export interface PilotRankVisualTheme {
  primary: string;
  secondary: string;
  glow: boolean;
  border: string;
  bg: string;
  badge: string;
  accentBar: string;
  titleColor: string;
  rarityLabel: string;
}

const RANK_FALLBACK_PALETTE: Record<string, { primary: string; secondary: string; glow: boolean }> = {
  grand_admiral: { primary: '#f43f5e', secondary: '#fbbf24', glow: true },
  admiral: { primary: '#f59e0b', secondary: '#b45309', glow: true },
  captain: { primary: '#a855f7', secondary: '#7e22ce', glow: false },
  commander: { primary: '#38bdf8', secondary: '#0284c7', glow: false },
  lieutenant: { primary: '#10b981', secondary: '#059669', glow: false },
  ensign: { primary: '#94a3b8', secondary: '#64748b', glow: false },
};

const FACTION_FALLBACK_PALETTE: Record<string, string> = {
  iun: '#38bdf8',
  voss_syndicates: '#f97316',
  cloud_leagues: '#a855f7',
  vesper_monarchy: '#fbbf24',
  independent: '#94a3b8',
};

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

function darkenHex(hex: string, factor = 0.62): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#475569';
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function getPilotRankTheme(rankSlug: string): PilotRankVisualTheme {
  const pal = RANK_FALLBACK_PALETTE[rankSlug] ?? RANK_FALLBACK_PALETTE.ensign;
  switch (rankSlug) {
    case 'grand_admiral':
      return {
        ...pal,
        border: 'border-rose-400/80',
        bg: 'bg-gradient-to-b from-rose-950/55 via-slate-950/95 to-amber-950/35',
        badge: 'border-rose-400/70 bg-rose-500/20 text-rose-200',
        accentBar: 'bg-gradient-to-r from-rose-500 via-amber-400 to-rose-500',
        titleColor: 'text-rose-100',
        rarityLabel: 'SS · APEX',
      };
    case 'admiral':
      return {
        ...pal,
        border: 'border-amber-400/75',
        bg: 'bg-gradient-to-b from-amber-950/45 via-slate-950/95 to-slate-950',
        badge: 'border-amber-400/70 bg-amber-500/20 text-amber-200',
        accentBar: 'bg-amber-400',
        titleColor: 'text-amber-100',
        rarityLabel: 'S · COMMAND',
      };
    case 'captain':
      return {
        ...pal,
        border: 'border-purple-400/70',
        bg: 'bg-gradient-to-b from-purple-950/45 via-slate-950/95 to-slate-950',
        badge: 'border-purple-400/70 bg-purple-500/20 text-purple-200',
        accentBar: 'bg-purple-400',
        titleColor: 'text-purple-100',
        rarityLabel: 'A · TACTICAL',
      };
    case 'commander':
      return {
        ...pal,
        border: 'border-sky-400/65',
        bg: 'bg-gradient-to-b from-sky-950/40 via-slate-950/95 to-slate-950',
        badge: 'border-sky-400/70 bg-sky-500/20 text-sky-200',
        accentBar: 'bg-sky-400',
        titleColor: 'text-sky-100',
        rarityLabel: 'B · TARGETING',
      };
    case 'lieutenant':
      return {
        ...pal,
        border: 'border-emerald-400/60',
        bg: 'bg-gradient-to-b from-emerald-950/35 via-slate-950/95 to-slate-950',
        badge: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
        accentBar: 'bg-emerald-400',
        titleColor: 'text-emerald-100',
        rarityLabel: 'C · FORMATION',
      };
    default:
      return {
        ...pal,
        border: 'border-slate-600/70',
        bg: 'bg-gradient-to-b from-slate-900/75 via-slate-950/95 to-slate-950',
        badge: 'border-slate-500/60 bg-slate-800/70 text-slate-200',
        accentBar: 'bg-slate-400',
        titleColor: 'text-slate-100',
        rarityLabel: 'D · BASE LOOP',
      };
  }
}

function formatPlacement(pref?: string): string {
  return (pref || 'center').replace(/_/g, ' ').toUpperCase();
}

const PERK_CATEGORY_TAG: Record<CatalogPerk['perkCategory'], string> = {
  class_affinity: '[AFFINITY]',
  personal_passive: '[PASSIVE]',
  squad_aura: '[SQUAD AURA]',
  chain_of_command: '[5/5 CHAIN]',
  fleet_perk: '[FLEET]',
};

function formatPerkEffect(
  perk: CatalogPerk,
  unitModifierRegistryMap?: Map<string, UnitStatVarMeta>
): string {
  return formatPerkModifierSummary(perk, unitModifierRegistryMap, 2);
}

interface AutoFitPilotNameProps {
  text: string;
  compact: boolean;
  hasCallsign: boolean;
  textShadow: string;
}

const AutoFitPilotName: React.FC<AutoFitPilotNameProps> = ({
  text,
  compact,
  hasCallsign,
  textShadow,
}) => {
  const maxPx = compact ? 10.5 : 12.5;
  const minSingleLinePx = compact ? 7.5 : 8.5;
  const maxWrapPx = compact ? (hasCallsign ? 7.5 : 8.5) : hasCallsign ? 9 : 10;
  const minWrapPx = compact ? 6 : 6.8;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [fit, setFit] = useState<{ fontSize: number; wrapped: boolean }>({
    fontSize: maxPx,
    wrapped: false,
  });

  useLayoutEffect(() => {
    const compute = () => {
      const container = containerRef.current;
      const measure = measureRef.current;
      if (!container || !measure) return;
      const availW = container.clientWidth;
      const naturalW = measure.scrollWidth;
      if (availW <= 0 || naturalW <= 0) return;

      if (naturalW <= availW) {
        setFit((prev) =>
          prev.fontSize === maxPx && !prev.wrapped ? prev : { fontSize: maxPx, wrapped: false }
        );
        return;
      }

      const singleScaled = Math.floor(((maxPx * availW) / naturalW) * 0.97 * 10) / 10;
      if (singleScaled >= minSingleLinePx) {
        setFit((prev) =>
          prev.fontSize === singleScaled && !prev.wrapped
            ? prev
            : { fontSize: singleScaled, wrapped: false }
        );
        return;
      }

      // Too long for one line at minSingleLinePx: wrap cleanly to next line and shrink as needed
      const twoLineBudget = availW * 1.85;
      const twoLineScaled = Math.floor(((maxPx * twoLineBudget) / naturalW) * 0.97 * 10) / 10;
      const wrapPx = Math.max(minWrapPx, Math.min(maxWrapPx, twoLineScaled));
      setFit((prev) =>
        prev.fontSize === wrapPx && prev.wrapped ? prev : { fontSize: wrapPx, wrapped: true }
      );
    };

    compute();

    const container = containerRef.current;
    let ro: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(compute);
      ro.observe(container);
    }

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) compute();
      });
    }

    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [text, compact, hasCallsign, maxPx, minSingleLinePx, maxWrapPx, minWrapPx]);

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      {/* Invisible single-line ruler at maxPx to measure exact text width without altering card layout */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap font-display font-extrabold uppercase tracking-wide"
        style={{ fontSize: `${maxPx}px` }}
      >
        {text}
      </span>
      <div
        className={cn(
          'font-display font-extrabold uppercase tracking-wide',
          fit.wrapped ? 'whitespace-normal break-words leading-[1.06]' : 'whitespace-nowrap leading-tight'
        )}
        style={{
          fontSize: `${fit.fontSize}px`,
          color: '#f8fafc',
          textShadow,
        }}
      >
        {text}
      </div>
    </div>
  );
};

export interface PilotCcgCardProps {
  pilot: PilotProfile;
  rank?: PilotRank;
  faction?: LoreNation | null;
  factionLabel?: string;
  doctrinesById?: Map<number, CatalogDoctrine>;
  skillsById?: Map<number, CatalogSkill>;
  perksById?: Map<number, CatalogPerk>;
  unitModifierRegistryMap?: Map<string, UnitStatVarMeta>;
  selected?: boolean;
  disabled?: boolean;
  disabledReason?: string | null;
  ownedCount?: number;
  slottedLabel?: string | null;
  preferredMatch?: boolean;
  compact?: boolean;
  /** Optional unsaved draft cosmetic kit override (Pilot Kit Creator live preview). */
  cosmeticKit?: Partial<SPACosmeticKit> | null;
  /** Optional stock flagship config for exact live thrust % delta & DPS readout on Fleet Commanders. */
  stockFlagship?: SPAUnitConfig | null;
  onClick?: () => void;
  footerAction?: React.ReactNode;
  className?: string;
}

export const PilotCcgCard: React.FC<PilotCcgCardProps> = ({
  pilot,
  rank,
  faction,
  factionLabel,
  doctrinesById,
  skillsById,
  perksById,
  unitModifierRegistryMap,
  selected = false,
  disabled = false,
  disabledReason,
  ownedCount,
  slottedLabel,
  preferredMatch = false,
  compact = false,
  cosmeticKit,
  stockFlagship,
  onClick,
  footerAction,
  className,
}) => {
  const [portraitBroken, setPortraitBroken] = useState(false);
  const [bgBroken, setBgBroken] = useState(false);
  const [factionIconBroken, setFactionIconBroken] = useState(false);
  const [kitCatalogVer, setKitCatalogVer] = useState(0);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.35 });

  useEffect(() => subscribeCosmeticKits((v) => setKitCatalogVer(v)), []);

  const activeKit = useMemo(() => {
    if (cosmeticKit) return cosmeticKit;
    if (pilot.cosmeticKitWireId && pilot.cosmeticKitWireId > 0) {
      return resolveCosmeticKit(pilot.cosmeticKitWireId)?.kit ?? null;
    }
    return null;
  }, [cosmeticKit, pilot.cosmeticKitWireId, kitCatalogVer]);

  const portraitUrl = resolveNarrativeMediaUrl(pilot.portraitAssetKey);
  const portraitFraming = useMemo(
    () => mergeSpriteFraming(defaultSpriteFraming(false), pilot.portraitFraming),
    [pilot.portraitFraming]
  );
  const backgroundUrl = resolveNarrativeMediaUrl(pilot.backgroundAssetKey);
  const factionSymbolUrl = resolveNarrativeMediaUrl(faction?.symbolAssetKey);

  useEffect(() => setPortraitBroken(false), [portraitUrl]);
  useEffect(() => setBgBroken(false), [backgroundUrl]);
  useEffect(() => setFactionIconBroken(false), [factionSymbolUrl]);

  // 100% DB-driven color resolution with per-pilot Color Creator overrides
  const fallbackRankPal = RANK_FALLBACK_PALETTE[pilot.rankSlug] ?? RANK_FALLBACK_PALETTE.ensign;
  const framePrimary =
    (pilot.cardFrameColor || '').trim() ||
    (rank?.accentColor || '').trim() ||
    fallbackRankPal.primary;
  const frameSecondary =
    (pilot.cardFrameColor || '').trim()
      ? darkenHex(framePrimary, 0.62)
      : (rank?.accentColorSecondary || '').trim() || fallbackRankPal.secondary;
  const hasRankGlow = Boolean(rank?.isAdmiralTier || fallbackRankPal.glow || pilot.cardFrameColor);

  const railColor =
    (pilot.cardRailColor || '').trim() ||
    (faction?.accentColor || '').trim() ||
    FACTION_FALLBACK_PALETTE[pilot.factionSlug] ||
    '#94a3b8';

  const collectorStyle = useMemo(
    () =>
      activeKit
        ? resolveCollectorCardStyle(activeKit, framePrimary, frameSecondary, faction?.symbolAssetKey)
        : null,
    [activeKit, framePrimary, frameSecondary, faction?.symbolAssetKey]
  );

  const resolvedFactionName = faction?.name || factionLabel || pilot.factionSlug || 'Independent';
  const factionInitials = resolvedFactionName
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const pilotInitials = (pilot.name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  // Resolve Zone D kit entries from catalog maps (guard against null arrays from backend snapshots)
  const doctrineIds = Array.isArray(pilot.doctrineIds) ? pilot.doctrineIds : [];
  const skillIds = Array.isArray(pilot.skillIds) ? pilot.skillIds : [];
  const perkIds = Array.isArray(pilot.perkIds) ? pilot.perkIds : [];

  const resolvedDoctrines = useMemo(() => {
    if (!doctrinesById) return [];
    const list: CatalogDoctrine[] = [];
    for (const id of doctrineIds) {
      const d = doctrinesById.get(id);
      if (d) list.push(d);
    }
    return sortDoctrinesByEchelon(list);
  }, [doctrinesById, pilot.doctrineIds]);
  const primaryDoctrine = resolvedDoctrines[0] ?? null;
  const isFleetCommander = Boolean(pilot.isFleetCommander);

  const flagshipMovesetReadout = useMemo(() => {
    if (!isFleetCommander) return null;
    const ov = pilot.fleetCommanderConfig?.flagshipOverrides ?? null;
    const hasAnyOverride = Boolean(
      ov && Object.values(ov).some((v) => v !== undefined && v !== null)
    );
    const baseSpeed = stockFlagship?.speed ?? 2.0;
    const effSpeed = ov?.speed ?? baseSpeed;
    const thrustDeltaPct =
      ov?.speed != null && baseSpeed > 0
        ? Math.round(((effSpeed - baseSpeed) / baseSpeed) * 100)
        : null;

    const effProj = (ov?.projType ?? stockFlagship?.projType ?? '').toUpperCase();
    const effDmg = ov?.damagePerShot ?? stockFlagship?.damagePerShot ?? 0;
    const effCd = Math.max(1, ov?.maxCooldown ?? stockFlagship?.maxCooldown ?? 30);
    const effBurst = Math.max(
      1,
      ov?.burstCount ??
        Number(
          (stockFlagship?.extendedStats?.payloadConfig as Record<string, unknown> | undefined)
            ?.salvoCount ?? 1
        )
    );
    const effBurstGap =
      ov?.burstIntervalTicks != null
        ? ov.burstIntervalTicks / 60
        : Math.max(1 / 60, stockFlagship?.extendedStats?.burstSalvoCooldown ?? 4 / 60);
    const canFire = ov?.canFire ?? stockFlagship?.canFire ?? true;
    const cycleSec = effCd / 60 + Math.max(0, effBurst - 1) * effBurstGap;
    const dps =
      canFire && effDmg > 0 ? Math.round((effDmg * effBurst) / Math.max(0.05, cycleSec)) : null;

    if (!hasAnyOverride) {
      return {
        primaryText: 'Stock Flagship',
        hasLivery: Boolean(activeKit || (pilot.cosmeticKitWireId ?? 0) > 0),
      };
    }

    const parts: string[] = [];
    if (ov?.canFire === false) {
      parts.push('UNARMED');
    } else if (effProj) {
      parts.push(effProj);
    }
    if (dps !== null && (ov?.damagePerShot != null || ov?.maxCooldown != null || ov?.burstCount != null)) {
      parts.push(`${dps} DPS`);
    }
    if (thrustDeltaPct !== null && thrustDeltaPct !== 0) {
      parts.push(`${thrustDeltaPct > 0 ? '+' : ''}${thrustDeltaPct}% THRUST`);
    } else if (ov?.speed != null && !stockFlagship) {
      parts.push(`SPD ${ov.speed.toFixed(1)}`);
    }
    if (ov?.shieldPenetration != null && ov.shieldPenetration > 0) {
      parts.push(`${Math.round(ov.shieldPenetration * 100)}% PEN`);
    }
    return {
      primaryText: parts.length > 0 ? parts.join(' · ') : 'Custom Tuned',
      hasLivery: Boolean(activeKit || (pilot.cosmeticKitWireId ?? 0) > 0),
    };
  }, [isFleetCommander, pilot.fleetCommanderConfig, pilot.cosmeticKitWireId, stockFlagship, activeKit]);

  const resolvedSkills = useMemo(() => {
    if (!skillsById) return [];
    return skillIds
      .map((id) => skillsById.get(id))
      .filter((s): s is CatalogSkill => Boolean(s));
  }, [skillsById, pilot.skillIds]);

  const resolvedPerks = useMemo(() => {
    if (!perksById) return [];
    return perkIds
      .map((id) => perksById.get(id))
      .filter((p): p is CatalogPerk => Boolean(p));
  }, [perksById, pilot.perkIds]);

  const preferredHullText = pilot.preferredUnitClass
    ? formatUnitClassName(pilot.preferredUnitClass).toUpperCase()
    : 'UNIVERSAL';
  const placementText = formatPlacement(pilot.formationPlacementPref);
  const showAuxMeta =
    Boolean(rank?.isAdmiralTier || rank?.canPilotCommandShip) && pilot.commandShipAuxCap > 0;
  const auxHullText = pilot.commandShipAuxUnitClass
    ? formatUnitClassName(pilot.commandShipAuxUnitClass).toUpperCase()
    : 'AUX';

  const rankTooltipText = [
    rank?.displayName || pilot.rankSlug.replace(/_/g, ' '),
    formatRankEchelonScope(rank),
  ]
    .filter(Boolean)
    .join(' · ');

  const cardClip =
    'polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px)';
  const panelClip = 'polygon(11px 0, 100% 0, 100% 100%, 0 100%, 0 11px)';

  return (
    <div
      role={onClick && !disabled ? 'button' : undefined}
      tabIndex={onClick && !disabled ? 0 : undefined}
      onClick={!disabled ? onClick : undefined}
      onPointerMove={
        collectorStyle &&
        (collectorStyle.overlayPreset === 'holo_foil' ||
          collectorStyle.overlayPreset === 'prism_sheen')
          ? (e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width > 0 && rect.height > 0) {
                setHoverPos({
                  x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
                  y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
                });
              }
            }
          : undefined
      }
      onKeyDown={(e) => {
        if (!disabled && onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      style={{
        boxShadow: selected
          ? `0 0 0 2px #fbbf24, 0 0 22px ${hexToRgba(framePrimary, 0.45)}`
          : preferredMatch
          ? `0 0 0 1.5px #34d399, 0 0 18px rgba(16, 185, 129, 0.25)`
          : collectorStyle
          ? collectorStyle.frameGlow
          : hasRankGlow
          ? `0 0 18px ${hexToRgba(framePrimary, 0.26)}`
          : '0 6px 18px rgba(0, 0, 0, 0.55)',
      }}
      className={cn(
        'group relative w-full aspect-[2/3] select-none transition-transform duration-150',
        onClick && !disabled && 'cursor-pointer hover:-translate-y-0.5 hover:brightness-110',
        disabled && 'opacity-45 cursor-not-allowed grayscale-[35%]',
        className
      )}
    >
      {/* ZONE A — Outer Metallic Bulkhead Frame */}
      <div
        className="absolute inset-0 p-[3px]"
        style={{
          clipPath: cardClip,
          background: collectorStyle
            ? collectorStyle.frameGradient
            : `linear-gradient(155deg, ${framePrimary} 0%, ${frameSecondary} 52%, ${framePrimary} 100%)`,
        }}
      >
        {/* Inner Recessed Card Body */}
        <div
          className="relative w-full h-full overflow-hidden bg-[#070b14]"
          style={{ clipPath: cardClip }}
        >
          {/* ZONE C — Full-Bleed Background & Portrait Stage */}
          <div className="absolute inset-0 overflow-hidden">
            {/* Layer 1: Uploaded MinIO Card Backdrop, Cosmetic Kit Procedural Backdrop, or Deep-Space Bridge Gradient */}
            {backgroundUrl && !bgBroken ? (
              <img
                src={backgroundUrl}
                alt=""
                aria-hidden="true"
                onError={() => setBgBroken(true)}
                className="absolute inset-0 w-full h-full object-cover object-center"
                draggable={false}
              />
            ) : collectorStyle ? (
              <CollectorCardBackdropLayer
                preset={collectorStyle.bgPreset}
                hex1={collectorStyle.bgHex1}
                hex2={collectorStyle.bgHex2}
              />
            ) : (
              <div
                className="absolute inset-0"
                style={{
                  background: `radial-gradient(ellipse at 35% 32%, ${hexToRgba(
                    railColor,
                    0.22
                  )} 0%, rgba(12, 18, 32, 0.94) 55%, rgba(5, 8, 16, 1) 100%)`,
                }}
              />
            )}

            {/* Subtle tactical grid & contrast vignette so sprites pop cleanly */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(6,10,18,0.68) 0%, rgba(6,10,18,0.12) 26%, rgba(6,10,18,0.16) 62%, rgba(5,8,16,0.78) 100%)',
              }}
            />

            {/* Optional Team Crest Watermark */}
            {collectorStyle?.showTeamCrest && (
              <CollectorCardCrestWatermark
                assetKey={collectorStyle.crestAssetKey}
                opacity={collectorStyle.crestOpacity}
                tintHex={collectorStyle.emissiveHex}
              />
            )}

            {/* Layer 2: Full-Bleed Pilot Sprite (with optional cosmetic kit emissive rim) */}
            {portraitUrl && !portraitBroken ? (
              <img
                src={portraitUrl}
                alt={pilot.name}
                onError={() => setPortraitBroken(true)}
                style={{
                  ...buildSpriteTransformStyle(portraitFraming),
                  ...(collectorStyle
                    ? {
                        filter: buildPortraitRimFilter(
                          collectorStyle.emissiveHex,
                          collectorStyle.portraitRimGain
                        ),
                      }
                    : {}),
                }}
                className="absolute inset-x-0 bottom-0 top-[11%] w-full h-[89%] object-contain object-bottom drop-shadow-[0_6px_16px_rgba(0,0,0,0.82)] pointer-events-none"
                draggable={false}
              />
            ) : (
              <div className="absolute inset-x-0 top-[18%] bottom-[28%] flex flex-col items-center justify-center pointer-events-none">
                <div
                  className="rounded-full border flex items-center justify-center font-display font-black tracking-wider"
                  style={{
                    width: compact ? 52 : 68,
                    height: compact ? 52 : 68,
                    borderColor: hexToRgba(framePrimary, 0.4),
                    backgroundColor: 'rgba(10, 15, 28, 0.72)',
                    color: framePrimary,
                    fontSize: compact ? '18px' : '24px',
                  }}
                >
                  {pilotInitials || 'PL'}
                </div>
              </div>
            )}

            {/* Layer 3: Foreground FX Overlay (holo_foil, scanlines, embers, crackle, scratched_glass) */}
            {collectorStyle && (
              <CollectorCardOverlayLayer
                preset={collectorStyle.overlayPreset}
                intensity={collectorStyle.foilIntensity}
                accentHex={collectorStyle.emissiveHex}
                hoverPos={hoverPos}
              />
            )}
          </div>

          {/* Layer 4: Collector Frame Corner Geometry */}
          {collectorStyle && (
            <CollectorCardFrameAccents
              preset={collectorStyle.framePreset}
              cornerColor={collectorStyle.cornerColor}
            />
          )}

          {/* ZONE A (Dual-Channel) — Left & Right Side Rail Faction Energy Conduits */}
          <div
            aria-hidden="true"
            className="absolute left-[3px] top-[18%] bottom-[12%] w-[2.5px] rounded-full pointer-events-none z-10"
            style={{
              backgroundColor: railColor,
              boxShadow: `0 0 8px ${hexToRgba(railColor, 0.85)}`,
            }}
          />
          <div
            aria-hidden="true"
            className="absolute right-[3px] top-[18%] bottom-[12%] w-[2.5px] rounded-full pointer-events-none z-10"
            style={{
              backgroundColor: railColor,
              boxShadow: `0 0 8px ${hexToRgba(railColor, 0.85)}`,
            }}
          />

          {/* Bolted Corner Brackets (4 corners) */}
          <span
            aria-hidden="true"
            className="absolute top-[5px] left-[5px] size-[4px] rounded-full z-20 pointer-events-none"
            style={{ backgroundColor: framePrimary, opacity: 0.75 }}
          />
          <span
            aria-hidden="true"
            className="absolute top-[5px] right-[5px] size-[4px] rounded-full z-20 pointer-events-none"
            style={{ backgroundColor: framePrimary, opacity: 0.75 }}
          />
          <span
            aria-hidden="true"
            className="absolute bottom-[5px] left-[5px] size-[4px] rounded-full z-20 pointer-events-none"
            style={{ backgroundColor: framePrimary, opacity: 0.75 }}
          />
          <span
            aria-hidden="true"
            className="absolute bottom-[5px] right-[5px] size-[4px] rounded-full z-20 pointer-events-none"
            style={{ backgroundColor: framePrimary, opacity: 0.75 }}
          />

          {/* ZONE B — Sweeping Top Header & Dual Medallions */}
          <div className="absolute inset-x-0 top-0 z-20 pointer-events-none">
            {/* Curved Bulkhead Nameplate Plate */}
            <div
              className={cn(
                'relative mx-1 mt-1 border-b',
                compact ? 'h-[38px] pl-[40px] pr-[38px]' : 'h-[46px] pl-[48px] pr-[46px]'
              )}
              style={{
                background: `linear-gradient(90deg, rgba(8,12,22,0.94) 0%, rgba(12,18,32,0.9) 72%, ${hexToRgba(
                  framePrimary,
                  0.18
                )} 100%)`,
                borderColor: hexToRgba(framePrimary, 0.55),
                clipPath: 'polygon(0 0, 100% 0, 100% 72%, 82% 72%, 74% 100%, 0 100%)',
              }}
            >
              <div className="h-full flex flex-col justify-center min-w-0 py-0.5">
                <AutoFitPilotName
                  text={pilot.name || 'Unnamed Pilot'}
                  compact={compact}
                  hasCallsign={Boolean(pilot.callsign)}
                  textShadow={`0 1px 6px ${hexToRgba(framePrimary, 0.45)}`}
                />
                {pilot.callsign && (
                  <div
                    className={cn(
                      'font-mono uppercase tracking-[0.14em] truncate leading-tight mt-[1px]',
                      compact ? 'text-[7px]' : 'text-[8px]'
                    )}
                    style={{ color: framePrimary }}
                  >
                    {pilot.callsign}
                  </div>
                )}
              </div>
            </div>

            {/* Top-Left Faction Medallion (Uploaded Symbol or Geometric Crest Fallback) */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    className={cn(
                      'pointer-events-auto absolute top-[3px] left-[4px] rounded-full flex items-center justify-center overflow-hidden border-[2px]',
                      compact ? 'size-[34px]' : 'size-[42px]'
                    )}
                    style={{
                      borderColor: railColor,
                      background: `radial-gradient(circle at 35% 30%, ${hexToRgba(
                        railColor,
                        0.38
                      )} 0%, rgba(7, 11, 20, 0.96) 72%)`,
                      boxShadow: `0 2px 10px rgba(0,0,0,0.85), inset 0 0 0 1px rgba(255,255,255,0.16)`,
                    }}
                  />
                }
              >
                {factionSymbolUrl && !factionIconBroken ? (
                  <img
                    src={factionSymbolUrl}
                    alt={resolvedFactionName}
                    onError={() => setFactionIconBroken(true)}
                    className="w-[74%] h-[74%] object-contain drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]"
                    draggable={false}
                  />
                ) : (
                  <div className="relative flex items-center justify-center w-full h-full">
                    <svg
                      viewBox="0 0 40 40"
                      className="absolute inset-0 w-full h-full opacity-35"
                      aria-hidden="true"
                    >
                      <polygon
                        points="20,4 34,12 34,28 20,36 6,28 6,12"
                        fill="none"
                        stroke={railColor}
                        strokeWidth="1.6"
                      />
                    </svg>
                    <span
                      className={cn(
                        'font-display font-black tracking-tight relative z-10',
                        compact ? 'text-[9.5px]' : 'text-[11px]'
                      )}
                      style={{ color: railColor }}
                    >
                      {factionInitials || 'IN'}
                    </span>
                  </div>
                )}
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                Faction: {resolvedFactionName}
              </TooltipContent>
            </Tooltip>

            {/* Top-Right Rank Symbol Medallion (Zero Rank Text — Pure Metallic SVG + Portal Tooltip) */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    className={cn(
                      'pointer-events-auto absolute top-[3px] right-[4px] rounded-full flex items-center justify-center border-[2px]',
                      compact ? 'size-[32px]' : 'size-[40px]'
                    )}
                    style={{
                      borderColor: framePrimary,
                      background: `radial-gradient(circle at 32% 28%, ${hexToRgba(
                        framePrimary,
                        0.32
                      )} 0%, rgba(8, 12, 22, 0.96) 74%)`,
                      boxShadow: `0 2px 10px rgba(0,0,0,0.85), inset 0 0 0 1px rgba(255,255,255,0.16)`,
                    }}
                  />
                }
              >
                <RankSymbolIcon
                  symbolKey={rank?.symbolKey}
                  rankSlug={pilot.rankSlug}
                  primaryColor={framePrimary}
                  secondaryColor={frameSecondary}
                  size={compact ? 20 : 26}
                  variant="medallion"
                  title={rankTooltipText}
                />
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                {rankTooltipText}
              </TooltipContent>
            </Tooltip>
          </div>

          {/* Lower-Left Compact Status Pills (Barracks Owned/Slotted/Affinity — never blocks portrait center) */}
          {(ownedCount !== undefined || slottedLabel || preferredMatch) && (
            <div className="absolute left-2 bottom-2 z-20 flex flex-col items-start gap-1 pointer-events-none max-w-[28%]">
              {preferredMatch && (
                <span className="px-1.5 py-0.5 rounded-sm bg-emerald-950/90 border border-emerald-400/75 text-[8px] font-mono font-bold uppercase text-emerald-200 shadow">
                  ★ Match
                </span>
              )}
              {slottedLabel && (
                <span className="px-1.5 py-0.5 rounded-sm bg-cyan-950/90 border border-cyan-400/70 text-[8px] font-mono font-bold text-cyan-200 truncate max-w-full shadow">
                  {slottedLabel}
                </span>
              )}
              {ownedCount !== undefined && (
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-sm border text-[8.5px] font-mono font-bold shadow',
                    ownedCount > 0
                      ? 'border-emerald-400/70 bg-emerald-950/90 text-emerald-200'
                      : 'border-slate-600/80 bg-slate-950/90 text-slate-400'
                  )}
                >
                  x{ownedCount}
                </span>
              )}
            </div>
          )}

          {/* Optional Esports Sponsor Tag Ribbon (above Zone D panel) */}
          {collectorStyle?.sponsorTag && (
            <div className="absolute right-[7px] top-[52px] z-[23] pointer-events-none flex justify-end">
              <CollectorCardSponsorRibbon
                tag={collectorStyle.sponsorTag}
                accentHex={collectorStyle.cornerColor}
              />
            </div>
          )}

          {/* ZONE D — Offset Bottom-Right Smoked-Glass Tactical Panel (~70% width) */}
          <div
            className="absolute right-[5px] bottom-[5px] z-20"
            style={{ width: compact ? '73%' : '71%' }}
          >
            <div
              className="p-[1px]"
              style={{
                clipPath: panelClip,
                background: `linear-gradient(135deg, ${hexToRgba(framePrimary, 0.85)} 0%, ${hexToRgba(
                  frameSecondary,
                  0.45
                )} 100%)`,
              }}
            >
              <div
                className={cn(
                  'flex flex-col gap-[3px] text-slate-100',
                  compact ? 'px-2 py-1.5 text-[8.5px]' : 'px-2.5 py-2 text-[9.5px]'
                )}
                style={{
                  clipPath: panelClip,
                  backgroundColor: 'rgba(10, 14, 22, 0.90)',
                }}
              >
                {/* Line 1: Header Strip (Preferred Hull · Formation Placement [· AUX]) */}
                <div
                  className="font-mono font-bold uppercase tracking-wider truncate border-b pb-[3px] leading-tight"
                  style={{
                    color: framePrimary,
                    borderColor: hexToRgba(framePrimary, 0.28),
                    fontSize: compact ? '7.5px' : '8.5px',
                  }}
                >
                  {preferredHullText} · {placementText}
                  {showAuxMeta ? ` · AUX ${pilot.commandShipAuxCap}× ${auxHullText}` : ''}
                </div>

                {/* Line 2: Echelon Doctrines (reveals Macro / Targeting / Formation / Approach Tactic) */}
                {resolvedDoctrines.length > 1 ? (
                  <div
                    className="flex flex-col gap-[1px] min-w-0 leading-snug"
                    title={resolvedDoctrines
                      .map(
                        (d) =>
                          `${formatDoctrineCategoryName(d.brainLayer)}: ${formatDoctrineChoiceCompact(d)} (${d.displayName})`
                      )
                      .join(' · ')}
                  >
                    <div className="flex items-baseline gap-1 min-w-0">
                      <span className="font-mono font-bold uppercase text-cyan-300 shrink-0 text-[0.82em]">
                        {formatDoctrineCategoryShortTag(resolvedDoctrines[0].brainLayer)}:
                      </span>
                      <span className="font-sans text-slate-100 truncate">
                        {formatDoctrineChoiceCompact(resolvedDoctrines[0])}
                      </span>
                    </div>
                    <div className="font-mono text-[0.78em] text-cyan-200/90 truncate">
                      {resolvedDoctrines
                        .slice(1, 4)
                        .map(
                          (d) =>
                            `${formatDoctrineCategoryShortTag(d.brainLayer)}:${formatDoctrineChoiceCompact(d)}`
                        )
                        .join(' · ')}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-baseline gap-1 min-w-0 leading-snug">
                    <span className="font-mono font-bold uppercase text-cyan-300 shrink-0 text-[0.86em]">
                      {primaryDoctrine
                        ? `${formatDoctrineCategoryShortTag(primaryDoctrine.brainLayer)}:`
                        : 'DOCTRINE:'}
                    </span>
                    <span className="font-sans text-slate-100 truncate">
                      {primaryDoctrine
                        ? formatDoctrineChoiceCompact(primaryDoctrine)
                        : doctrineIds.length > 0
                        ? `${doctrineIds.length} Equipped`
                        : 'Base Standard'}
                    </span>
                  </div>
                )}

                {/* Line 3: Active Skill(s) */}
                <div className="flex items-baseline gap-1 min-w-0 leading-snug">
                  <span className="font-mono font-bold uppercase text-emerald-300 shrink-0 text-[0.86em]">
                    SKILL:
                  </span>
                  {resolvedSkills.length > 0 ? (
                    <span className="font-sans text-slate-100 truncate">
                      {resolvedSkills[0].displayName}{' '}
                      <span className="font-mono text-emerald-300/90 text-[0.88em]">
                        ({Math.round(resolvedSkills[0].cooldownSec)}s CD)
                      </span>
                      {resolvedSkills.length > 1 && (
                        <span className="font-mono text-slate-400 text-[0.85em]">
                          {' '}
                          +{resolvedSkills.length - 1}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="font-sans text-slate-400 truncate">
                      {skillIds.length > 0 ? `${skillIds.length} Active` : 'None'}
                    </span>
                  )}
                </div>

                {/* Lines 4-5: Fleet Commander Flagship Moveset OR Passive/Aura/Chain Perks */}
                {isFleetCommander && flagshipMovesetReadout ? (
                  <div className="flex flex-col gap-[2px] pt-[2px] border-t border-amber-400/25">
                    <div className="flex items-center justify-between gap-1 min-w-0 leading-snug">
                      <span className="font-mono font-bold uppercase text-amber-300 shrink-0 text-[0.80em] tracking-wide">
                        FLAGSHIP MOVESET
                      </span>
                      {flagshipMovesetReadout.hasLivery && (
                        <span className="px-1 py-[0.5px] border border-cyan-400/50 bg-cyan-500/15 font-mono font-bold uppercase text-cyan-200 text-[0.70em] shrink-0">
                          FLEET LIVERY
                        </span>
                      )}
                    </div>
                    <div
                      className="font-mono text-amber-100/95 truncate text-[0.84em] leading-tight"
                      title={flagshipMovesetReadout.primaryText}
                    >
                      {flagshipMovesetReadout.primaryText}
                    </div>
                  </div>
                ) : resolvedPerks.length > 0 ? (
                  <div className="flex flex-col gap-[2px] pt-[1px]">
                    {resolvedPerks.slice(0, 2).map((pk) => (
                      <div key={pk.perkId} className="flex items-baseline gap-1 min-w-0 leading-snug">
                        <span className="font-mono font-bold text-purple-300 shrink-0 text-[0.82em]">
                          {PERK_CATEGORY_TAG[pk.perkCategory] || '[PERK]'}
                        </span>
                        <span className="font-sans text-slate-200 truncate">
                          {formatPerkEffect(pk, unitModifierRegistryMap)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : perkIds.length > 0 ? (
                  <div className="flex items-baseline gap-1 min-w-0 leading-snug">
                    <span className="font-mono font-bold text-purple-300 shrink-0 text-[0.82em]">
                      [PERKS]
                    </span>
                    <span className="font-sans text-slate-300 truncate">
                      {perkIds.length} Passive{perkIds.length === 1 ? '' : 's'}
                    </span>
                  </div>
                ) : null}

                {footerAction && <div className="pt-1">{footerAction}</div>}
              </div>
            </div>
          </div>

          {/* Disabled Overlay Reason (Barracks slot picker validation) */}
          {disabledReason && (
            <div className="absolute inset-x-1.5 bottom-1.5 z-30 rounded bg-rose-950/95 border border-rose-400/70 px-2 py-1 text-[9px] font-mono text-rose-100 leading-tight shadow-lg">
              {disabledReason}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
