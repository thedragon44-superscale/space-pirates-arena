// src/components/common/PilotCardThumbnail.tsx
// Compact metallic-frame Pilot Card Thumbnail shared by Fleet Docker's Flagship Grand Admiral Bay
// and ArenaSeatRosterCard's player seat portrait. Matches PilotThumbnailTile / PilotBayCard visual language.
import React, { useEffect, useMemo, useState } from 'react';
import type { PilotProfile, PilotRank } from '../../services/pilotAdminService';
import type { LoreNation } from '../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '../campaign/factionStyles';
import { getPilotRankTheme } from './PilotCcgCard';
import { RankSymbolIcon } from './RankSymbolIcon';
import {
  BAY_CARD_CLIP,
  BAY_FACTION_FALLBACK,
  bayHexToRgba,
  darkenBayHex,
  formatSnakeLabel,
} from './fleetDock/fleetDockUtils';
import { cn } from '@/lib/utils';

export interface PilotCardThumbnailProps {
  pilot: PilotProfile;
  rank?: PilotRank;
  faction?: LoreNation;
  /** Render glowing rose-red validation error frame & backdrop. */
  hasError?: boolean;
  /** Use chamfered 7px bay clip-path (true in Fleet Docker bays; false when filling an outer chamfered seat tile). */
  chamfered?: boolean;
  /** Optional custom outer frame gradient/padding override. */
  framePaddingPx?: number;
  /** Optional overlays rendered inside the card surface (e.g., ship sticker, status pips, hover actions). */
  children?: React.ReactNode;
  className?: string;
}

export const PilotCardThumbnail: React.FC<PilotCardThumbnailProps> = React.memo(
  ({
    pilot,
    rank,
    faction,
    hasError = false,
    chamfered = true,
    framePaddingPx = 2,
    children,
    className,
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

    const rankTheme = getPilotRankTheme(pilot.rankSlug);
    const framePrimary =
      (pilot.cardFrameColor || '').trim() ||
      (rank?.accentColor || '').trim() ||
      rankTheme.primary;
    const frameSecondary = (pilot.cardFrameColor || '').trim()
      ? darkenBayHex(framePrimary, 0.62)
      : (rank?.accentColorSecondary || '').trim() || rankTheme.secondary;
    const railColor =
      (pilot.cardRailColor || '').trim() ||
      (faction?.accentColor || '').trim() ||
      BAY_FACTION_FALLBACK[pilot.factionSlug] ||
      '#38bdf8';

    const resolvedFactionName =
      faction?.name || formatSnakeLabel(pilot.factionSlug) || 'Independent';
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

    const frameBackground = hasError
      ? 'linear-gradient(155deg, #f87171 0%, #be123c 55%, #f87171 100%)'
      : `linear-gradient(155deg, ${framePrimary} 0%, ${frameSecondary} 52%, ${framePrimary} 100%)`;

    const frameShadow = hasError
      ? '0 0 0 1.5px rgba(248,113,113,0.95), 0 0 18px rgba(244,63,94,0.72)'
      : rank?.isAdmiralTier || rankTheme.glow || pilot.cardFrameColor
      ? `0 0 12px ${bayHexToRgba(framePrimary, 0.34)}`
      : '0 3px 10px rgba(0,0,0,0.5)';

    return (
      <div
        style={{
          ...(chamfered ? { clipPath: BAY_CARD_CLIP } : {}),
          background: frameBackground,
          boxShadow: chamfered ? frameShadow : undefined,
          padding: `${framePaddingPx}px`,
        }}
        className={cn('relative w-full h-full select-none', className)}
      >
        <div
          className="relative w-full h-full overflow-hidden bg-[#070b14]"
          style={chamfered ? { clipPath: BAY_CARD_CLIP } : undefined}
        >
          {/* Layer 1: Card Backdrop */}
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
                  0.26
                )} 0%, rgba(12, 18, 32, 0.94) 55%, rgba(5, 8, 16, 1) 100%)`,
              }}
            />
          )}

          {/* Top/Bottom Contrast Vignette */}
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
                className="size-10 rounded-full border flex items-center justify-center font-display font-black text-sm tracking-wider"
                style={{
                  borderColor: bayHexToRgba(framePrimary, 0.45),
                  backgroundColor: 'rgba(10, 15, 28, 0.78)',
                  color: framePrimary,
                }}
              >
                {pilotInitials || 'GA'}
              </div>
            </div>
          )}

          {/* Dual Vertical Faction Conduit Rails */}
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

          {/* Top Bulkhead Nameplate + Dual Circular Medallions */}
          <div className="absolute inset-x-0 top-0 z-10 pointer-events-none">
            <div
              className="relative mx-[2px] mt-[2px] h-[22px] pl-[23px] pr-[22px] border-b flex flex-col justify-center min-w-0"
              style={{
                background: `linear-gradient(90deg, rgba(8,12,22,0.94) 0%, rgba(12,18,32,0.9) 72%, ${bayHexToRgba(
                  framePrimary,
                  0.22
                )} 100%)`,
                borderColor: bayHexToRgba(framePrimary, 0.55),
                clipPath: 'polygon(0 0, 100% 0, 100% 72%, 82% 72%, 74% 100%, 0 100%)',
              }}
            >
              <div
                className="font-display text-[8px] font-extrabold uppercase tracking-wide text-slate-50 truncate leading-none"
                style={{ textShadow: `0 1px 4px ${bayHexToRgba(framePrimary, 0.45)}` }}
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
                rankSlug={pilot.rankSlug}
                primaryColor={framePrimary}
                secondaryColor={frameSecondary}
                size={12}
                variant="medallion"
              />
            </div>
          </div>

          {children}
        </div>
      </div>
    );
  }
);
PilotCardThumbnail.displayName = 'PilotCardThumbnail';
