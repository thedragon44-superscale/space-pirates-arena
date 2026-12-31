// src/components/common/pilotCards/PilotCollectorCard.tsx
// Composable 4-layer Pilot Collector Card driven by SPACosmeticKit styling.
import React, { useEffect, useMemo, useState } from 'react';
import type { PilotProfile, PilotRank } from '@/services/pilotAdminService';
import type { LoreNation } from '@/services/spaService';
import { resolveNarrativeMediaUrl } from '@/utils/mediaUrl';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '@/utils/factionStyles';
import { RankSymbolIcon } from '../RankSymbolIcon';
import {
  type SPACosmeticKit,
  resolveCosmeticKit,
  subscribeCosmeticKits,
} from '@/renderer/webgl2/cosmeticKitLut';
import { cn } from '@/lib/utils';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';
import {
  buildPortraitRimFilter,
  collectorCardRgba as rgba,
  resolveCollectorCardStyle,
} from './collectorCardStyle';
import { CollectorCardBackdropLayer } from './CollectorCardBackdropLayer';
import { CollectorCardOverlayLayer } from './CollectorCardOverlayLayer';
import {
  CollectorCardCrestWatermark,
  CollectorCardFrameAccents,
  CollectorCardSponsorRibbon,
} from './CollectorCardAccents';

// --- Full Standalone 4-Layer Pilot Collector Card ---

export interface PilotCollectorCardProps {
  pilot: Partial<PilotProfile> & { name: string };
  rank?: PilotRank;
  faction?: LoreNation | null;
  /** Optional unsaved draft cosmetic kit (Pilot Kit Creator live split preview). */
  cosmeticKit?: Partial<SPACosmeticKit> | null;
  selected?: boolean;
  compact?: boolean;
  onClick?: () => void;
  className?: string;
}

const CARD_CLIP =
  'polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px)';

export const PilotCollectorCard: React.FC<PilotCollectorCardProps> = ({
  pilot,
  rank,
  faction,
  cosmeticKit,
  selected = false,
  compact = false,
  onClick,
  className,
}) => {
  const [catalogVer, setCatalogVer] = useState(0);
  const [portraitBroken, setPortraitBroken] = useState(false);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.35 });

  useEffect(() => subscribeCosmeticKits((v) => setCatalogVer(v)), []);

  const resolvedKit = useMemo(() => {
    if (cosmeticKit) return cosmeticKit;
    if (pilot.cosmeticKitWireId && pilot.cosmeticKitWireId > 0) {
      return resolveCosmeticKit(pilot.cosmeticKitWireId)?.kit ?? null;
    }
    return null;
  }, [cosmeticKit, pilot.cosmeticKitWireId, catalogVer]);

  const style = useMemo(
    () =>
      resolveCollectorCardStyle(
        resolvedKit,
        (pilot.cardFrameColor || '').trim() || rank?.accentColor || '#38bdf8',
        rank?.accentColorSecondary || '#0f172a',
        faction?.symbolAssetKey
      ),
    [resolvedKit, pilot.cardFrameColor, rank?.accentColor, rank?.accentColorSecondary, faction?.symbolAssetKey]
  );

  const portraitUrl = resolveNarrativeMediaUrl(pilot.portraitAssetKey);
  useEffect(() => setPortraitBroken(false), [portraitUrl]);

  const portraitFraming = useMemo(
    () => mergeSpriteFraming(defaultSpriteFraming(false), pilot.portraitFraming),
    [pilot.portraitFraming]
  );

  const initials = (pilot.name || 'PL')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    setHoverPos({
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    });
  };

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      style={{
        boxShadow: selected
          ? `0 0 0 2px #fbbf24, ${style.frameGlow}`
          : style.frameGlow,
      }}
      className={cn(
        'group relative w-full aspect-[2/3] select-none transition-transform duration-150',
        onClick && 'cursor-pointer hover:-translate-y-0.5',
        className
      )}
    >
      {/* Layer 4: Outer Rarity / Faction Frame */}
      <div
        className={cn(
          'absolute inset-0 p-[3.5px]',
          style.framePreset === 'legendary_animated' && 'animate-[pulse_3.2s_ease-in-out_infinite]'
        )}
        style={{
          clipPath: CARD_CLIP,
          background: style.frameGradient,
        }}
      >
        <div
          className="relative w-full h-full overflow-hidden bg-[#050811]"
          style={{ clipPath: CARD_CLIP }}
        >
          {/* Layer 1: Procedural Backdrop */}
          <CollectorCardBackdropLayer
            preset={style.bgPreset}
            hex1={style.bgHex1}
            hex2={style.bgHex2}
          />

          {/* Contrast vignette */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(5,8,17,0.62) 0%, rgba(5,8,17,0.08) 28%, rgba(5,8,17,0.14) 64%, rgba(5,8,17,0.88) 100%)',
            }}
          />

          {/* Optional Team Crest Watermark */}
          {style.showTeamCrest && (
            <CollectorCardCrestWatermark
              assetKey={style.crestAssetKey}
              opacity={style.crestOpacity}
              tintHex={style.emissiveHex}
            />
          )}

          {/* Layer 2: Character Portrait + Dynamic Emissive Rim */}
          {portraitUrl && !portraitBroken ? (
            <img
              src={portraitUrl}
              alt={pilot.name}
              onError={() => setPortraitBroken(true)}
              style={{
                ...buildSpriteTransformStyle(portraitFraming),
                filter: buildPortraitRimFilter(style.emissiveHex, style.portraitRimGain),
              }}
              className="absolute inset-x-0 bottom-0 top-[10%] w-full h-[90%] object-contain object-bottom pointer-events-none z-[10]"
              draggable={false}
            />
          ) : (
            <div className="absolute inset-x-0 top-[18%] bottom-[26%] flex items-center justify-center pointer-events-none z-[10]">
              <div
                className="rounded-full border flex items-center justify-center font-display font-black tracking-wider"
                style={{
                  width: compact ? 52 : 68,
                  height: compact ? 52 : 68,
                  borderColor: rgba(style.emissiveHex, 0.55),
                  backgroundColor: 'rgba(5, 8, 17, 0.72)',
                  color: style.emissiveHex,
                  boxShadow: `0 0 16px ${rgba(style.emissiveHex, 0.45)}`,
                  fontSize: compact ? '18px' : '24px',
                }}
              >
                {initials}
              </div>
            </div>
          )}

          {/* Layer 3: Foreground FX Overlay */}
          <CollectorCardOverlayLayer
            preset={style.overlayPreset}
            intensity={style.foilIntensity}
            accentHex={style.emissiveHex}
            hoverPos={hoverPos}
          />

          {/* Layer 4: Frame Corner Geometry */}
          <CollectorCardFrameAccents
            preset={style.framePreset}
            cornerColor={style.cornerColor}
          />
          <SkinChrome
            slot="card-outer"
            size={compact ? 'sm' : 'md'}
            tone={selected ? 'amber' : 'none'}
            className="z-[22] opacity-85"
          />

          {/* Top Header Strip (Rank + Rarity Pill) */}
          <div className="absolute top-2 inset-x-2.5 z-[24] flex items-center justify-between gap-1.5 pointer-events-none">
            <div className="flex items-center gap-1 min-w-0">
              {rank && (
                <RankSymbolIcon
                  symbolKey={rank.symbolKey}
                  rankSlug={rank.rankSlug}
                  primaryColor={style.cornerColor}
                  secondaryColor={rank.accentColorSecondary || undefined}
                  size={16}
                  className="shrink-0"
                />
              )}
              <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-200 truncate">
                {rank?.displayName || pilot.rankSlug?.replace(/_/g, ' ') || 'Pilot'}
              </span>
            </div>
            <span
              className="px-1.5 py-0.5 rounded font-mono text-[8px] font-bold uppercase tracking-widest border backdrop-blur-sm shrink-0"
              style={{
                borderColor: rgba(style.cornerColor, 0.55),
                backgroundColor: 'rgba(5, 8, 17, 0.72)',
                color: style.cornerColor,
              }}
            >
              {style.rarity}
            </span>
          </div>

          {/* Bottom Collector Identity Plate */}
          <div className="absolute bottom-2 inset-x-2.5 z-[24] pointer-events-none flex flex-col gap-1">
            {style.sponsorTag && (
              <div className="flex justify-end">
                <CollectorCardSponsorRibbon tag={style.sponsorTag} accentHex={style.cornerColor} />
              </div>
            )}
            <div
              className="rounded border px-2 py-1.5 backdrop-blur-md"
              style={{
                borderColor: rgba(style.cornerColor, 0.4),
                backgroundColor: 'rgba(5, 8, 17, 0.78)',
              }}
            >
              <div className="font-display text-xs font-black uppercase tracking-wide text-white truncate leading-tight">
                {pilot.name || 'Unnamed Pilot'}
              </div>
              <div className="flex items-center justify-between gap-1.5 mt-0.5">
                <span
                  className="font-mono text-[9px] uppercase tracking-wider truncate"
                  style={{ color: style.emissiveHex }}
                >
                  {pilot.callsign ? `"${pilot.callsign}"` : faction?.name || pilot.factionSlug || 'Independent'}
                </span>
                {resolvedKit?.displayName && (
                  <span className="font-mono text-[8px] uppercase text-slate-400 truncate max-w-[48%]">
                    {resolvedKit.displayName}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
