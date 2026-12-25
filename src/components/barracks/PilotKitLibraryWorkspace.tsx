// src/components/barracks/PilotKitLibraryWorkspace.tsx
// Unified Fleet Barracks Workspace: Pilots & Kits Library
// Conforms strictly to SPA Global Parity UI (TacticalFrame, TelemetryWell, TacticalTabBar,
// ChamferButton, TacticalSelect, ToggleGroup, zero backdrop-filter, --spa-* tokens).

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  Check,
  Flame,
  GitBranch,
  PackageOpen,
  Palette,
  Recycle,
  Search,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  ChamferButton,
  TacticalFrame,
  TacticalSelect,
  TacticalTabBar,
  TelemetryWell,
  getUnitDisplayRotationDeg,
} from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { useStoreCartStore } from '../../config/storeCartStore';
import { UNIT_ASSET_FILENAMES } from '../../renderer/spriteRegistry';
import {
  normalizeSPACosmeticKitExtendedFX,
  resolveCosmeticKit,
  subscribeCosmeticKits,
} from '../../renderer/webgl2/cosmeticKitLut';
import { useSkinnedUnitThumbnail } from '../../renderer/webgl2/shipThumbnailBaker';
import type {
  PilotEvoEdge,
  PilotProfile,
  PilotRank,
} from '../../services/pilotAdminService';
import {
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  dismantlePilotDuplicates,
  evolvePilot,
  openPilotPack,
} from '../../services/pilotFleetService';
import {
  type LoreNation,
  type SPAUnitConfig,
  fetchSPACosmeticKits,
} from '../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { formatUnitClassName } from '../../utils/unitFormatting';
import {
  buildUnitModifierRegistryMap,
  formatPerkModifierSummary,
  formatSkillModifierSummary,
} from '../../utils/unitStatModifiers';
import {
  CARD_BG_PRESETS,
  CARD_FRAME_PRESETS,
  CARD_OVERLAY_PRESETS,
  DEATH_FX_STYLES,
  FINISH_MODES,
  PATTERN_TYPES,
  SHIELD_PATTERNS,
  TRAIL_STYLES,
} from '../admin/pilotCosmeticKitStudioPresets';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '../campaign/factionStyles';
import { computeUnitDps } from '../common/FleetDockCard';
import { PilotCcgCard, getPilotRankTheme } from '../common/PilotCcgCard';
import { RankSymbolIcon } from '../common/RankSymbolIcon';
import { UnitWebGLInspect } from '../UnitWebGLInspect';
import { PilotCollectorCard } from './PilotCollectorCard';

export interface PilotKitLibraryWorkspaceProps {
  catalog: PlayerPilotCatalogResponse;
  inventory: PlayerPilotInventory | null;
  units: Record<string, SPAUnitConfig>;
  slotLabelByPilotId: Map<number, string>;
  initialPilotId?: number | null;
  onInventoryUpdated: (next: PlayerPilotInventory) => void;
}

type CardViewMode = 'ccg' | 'collector';
type TelemetryDeckTab = 'brain' | 'cosmetic' | 'evo';

const BAY_CARD_CLIP =
  'polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px)';

const FACTION_COLOR_FALLBACK: Record<string, string> = {
  iun: '#38bdf8',
  voss_syndicates: '#f97316',
  cloud_leagues: '#a855f7',
  vesper_monarchy: '#fbbf24',
  independent: '#94a3b8',
};

const RARITY_BADGE_STYLE: Record<string, string> = {
  legendary: 'border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]',
  epic: 'border-purple-400/70 bg-purple-500/15 text-purple-200',
  rare: 'border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]',
  common: 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)]',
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

function formatSnakeLabel(val?: string | null): string {
  if (!val) return '';
  return val
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function findPresetLabel<T extends string | number>(
  list: ReadonlyArray<{ value: T; label: string }>,
  val: T
): string {
  const found = list.find((item) => item.value === val);
  if (!found) return String(val);
  return found.label.replace(/^\d+\s*·\s*/, '');
}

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

interface PilotThumbnailTileProps {
  pilot: PilotProfile;
  rank?: PilotRank;
  faction?: LoreNation;
  preferredHull: string;
  hullCfg?: SPAUnitConfig;
  unitStatMax: { maxShield: number; maxHull: number; maxDps: number; maxCargo: number };
  ownedCount?: number;
  slottedLabel: string | null;
  kitPrimaryHex?: string;
  kitDisplayName?: string;
  selected: boolean;
  onSelect: () => void;
}

const PilotThumbnailTile: React.FC<PilotThumbnailTileProps> = React.memo(
  ({
    pilot,
    rank,
    faction,
    preferredHull,
    hullCfg,
    unitStatMax,
    ownedCount,
    slottedLabel,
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

    const hasKit = (pilot.cosmeticKitWireId ?? 0) > 0;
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

    const frameBackground = `linear-gradient(155deg, ${framePrimary} 0%, ${frameSecondary} 52%, ${framePrimary} 100%)`;
    const outerShadow = selected
      ? '0 0 0 2px #fbbf24, 0 0 14px rgba(251, 191, 36, 0.45)'
      : rank?.isAdmiralTier || rankTheme.glow || hasKit
      ? `0 0 10px ${hexToRgba(framePrimary, 0.28)}`
      : '0 3px 10px rgba(0, 0, 0, 0.5)';

    const shieldBarPct = hullCfg
      ? Math.max(8, Math.min(100, Math.round((hullCfg.shieldBase / unitStatMax.maxShield) * 100)))
      : 35;
    const hullBarPct = hullCfg
      ? Math.max(8, Math.min(100, Math.round((hullCfg.hullBase / unitStatMax.maxHull) * 100)))
      : 35;
    const useCargoBar = Boolean(hullCfg?.isHarvester);
    const thirdBarPct = hullCfg
      ? useCargoBar
        ? Math.max(8, Math.min(100, Math.round((hullCfg.cargoCapacity / unitStatMax.maxCargo) * 100)))
        : Math.max(8, Math.min(100, Math.round((computeUnitDps(hullCfg) / unitStatMax.maxDps) * 100)))
      : 35;

    const spriteRotDeg = getUnitDisplayRotationDeg(preferredHull);
    const hullDisplayName = hullCfg?.displayName || formatUnitClassName(preferredHull);

    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={onSelect}
              aria-pressed={selected}
              aria-label={`Inspect ${pilot.name}`}
              style={{
                boxShadow: outerShadow,
                clipPath: BAY_CARD_CLIP,
                background: frameBackground,
                padding: '2px',
              }}
              className={cn(
                'relative w-full aspect-[2/3] min-w-0 text-left select-none spa-snap cursor-pointer focus-visible:outline-none',
                selected ? 'brightness-110 z-10' : 'hover:-translate-y-0.5 hover:brightness-110'
              )}
            />
          }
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
            <div>Faction: <span className="text-white">{resolvedFactionName}</span></div>
            <div>Hull: <span className="text-[var(--spa-cyan)]">{hullDisplayName}</span></div>
            {kitDisplayName && (
              <div>Kit: <span className="text-[var(--spa-cyan)]">{kitDisplayName}</span></div>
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

export const PilotKitLibraryWorkspace: React.FC<PilotKitLibraryWorkspaceProps> = ({
  catalog,
  inventory,
  units,
  slotLabelByPilotId,
  initialPilotId,
  onInventoryUpdated,
}) => {
  const [cosmeticVer, setCosmeticVer] = useState<number>(0);

  useEffect(() => {
    void fetchSPACosmeticKits();
    return subscribeCosmeticKits((v) => setCosmeticVer(v));
  }, []);

  const fallbackUnitClass = useMemo(() => {
    if (units['viper_interceptor']?.isEnabled && !units['viper_interceptor'].isBase) {
      return 'viper_interceptor';
    }
    const first = Object.values(units).find((u) => u && u.isEnabled && !u.isBase);
    return first?.unitClass || 'viper_interceptor';
  }, [units]);

  const [selectedPilotId, setSelectedPilotId] = useState<number>(
    initialPilotId ?? catalog.pilots[0]?.pilotId ?? 0
  );
  const [previewUnitClass, setPreviewUnitClass] = useState<string>(fallbackUnitClass);
  const [cardMode, setCardMode] = useState<CardViewMode>('ccg');
  const [deckTab, setDeckTab] = useState<TelemetryDeckTab>('brain');
  const [shieldImpactSeq, setShieldImpactSeq] = useState<number>(0);
  const [explosionSeq, setExplosionSeq] = useState<number>(0);

  // Library Filter State
  const [search, setSearch] = useState<string>('');
  const [rankFilter, setRankFilter] = useState<string>('all');
  const [factionFilter, setFactionFilter] = useState<string>('all');
  const [ownedOnly, setOwnedOnly] = useState<boolean>(false);
  const [brokenCrests, setBrokenCrests] = useState<Record<string, boolean>>({});

  // Evolution / Dismantle / Packs State
  const [dismantleQty, setDismantleQty] = useState<number>(1);
  const [busy, setBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [lastPulledIds, setLastPulledIds] = useState<number[]>([]);

  const pilotsById = useMemo(
    () => new Map(catalog.pilots.map((p) => [p.pilotId, p])),
    [catalog.pilots]
  );
  const ranksBySlug = useMemo(
    () => new Map(catalog.ranks.map((r) => [r.rankSlug, r])),
    [catalog.ranks]
  );
  const factionsByKey = useMemo(
    () => new Map((catalog.factions ?? []).map((f) => [f.nationKey, f])),
    [catalog.factions]
  );
  const doctrinesById = useMemo(
    () => new Map(catalog.doctrines.map((d) => [d.doctrineId, d])),
    [catalog.doctrines]
  );
  const skillsById = useMemo(
    () => new Map(catalog.skills.map((s) => [s.skillId, s])),
    [catalog.skills]
  );
  const perksById = useMemo(
    () => new Map(catalog.perks.map((p) => [p.perkId, p])),
    [catalog.perks]
  );
  const unitModifierRegistryMap = useMemo(
    () => buildUnitModifierRegistryMap(catalog.unitModifierRegistry),
    [catalog.unitModifierRegistry]
  );

  // Sync external initialPilotId changes (e.g. clicking inspect from Loadouts & Docking)
  useEffect(() => {
    if (initialPilotId && pilotsById.has(initialPilotId)) {
      setSelectedPilotId(initialPilotId);
    }
  }, [initialPilotId, pilotsById]);

  // Ensure selectedPilotId stays valid if catalog refreshes
  useEffect(() => {
    if (!pilotsById.has(selectedPilotId) && catalog.pilots[0]) {
      setSelectedPilotId(catalog.pilots[0].pilotId);
    }
  }, [catalog.pilots, pilotsById, selectedPilotId]);

  const selectedPilot = pilotsById.get(selectedPilotId) ?? catalog.pilots[0] ?? null;

  // Auto-sync preview hull when switching pilots
  useEffect(() => {
    const pref = selectedPilot?.preferredUnitClass;
    if (pref && UNIT_ASSET_FILENAMES[pref] && !pref.startsWith('base')) {
      setPreviewUnitClass(pref);
    } else {
      setPreviewUnitClass(fallbackUnitClass);
    }
    setDismantleQty(1);
  }, [selectedPilot?.pilotId, selectedPilot?.preferredUnitClass, fallbackUnitClass]);

  const previewHullOptions = useMemo(() => {
    return Object.keys(UNIT_ASSET_FILENAMES)
      .filter((u) => !u.startsWith('base'))
      .sort((a, b) => formatUnitClassName(a).localeCompare(formatUnitClassName(b)))
      .map((u) => {
        const cfg = units[u];
        return {
          value: u,
          label: cfg?.displayName || formatUnitClassName(u),
          badge: cfg?.roleTag || undefined,
          metaRight: cfg ? `$${cfg.resourceCost}` : undefined,
        };
      });
  }, [units]);

  const unitStatMax = useMemo(() => {
    let maxShield = 1;
    let maxHull = 1;
    let maxDps = 1;
    let maxCargo = 1;
    for (const u of Object.values(units)) {
      if (!u || !u.isEnabled || u.isBase) continue;
      if (u.shieldBase > maxShield) maxShield = u.shieldBase;
      if (u.hullBase > maxHull) maxHull = u.hullBase;
      const dps = computeUnitDps(u);
      if (dps > maxDps) maxDps = dps;
      if (u.cargoCapacity > maxCargo) maxCargo = u.cargoCapacity;
    }
    return { maxShield, maxHull, maxDps, maxCargo };
  }, [units]);

  const getOwnedCount = (pilotId: number): number | undefined =>
    inventory ? inventory.ownedCounts?.[String(pilotId)] ?? 0 : undefined;

  const libraryFactions = useMemo(() => {
    const s = new Set<string>();
    for (const p of catalog.pilots) {
      if (p.factionSlug) s.add(p.factionSlug);
    }
    return Array.from(s).sort();
  }, [catalog.pilots]);

  const filteredPilots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.pilots
      .filter((p) => {
        if (rankFilter !== 'all' && p.rankSlug !== rankFilter) return false;
        if (factionFilter !== 'all' && p.factionSlug !== factionFilter) return false;
        const owned = inventory ? inventory.ownedCounts?.[String(p.pilotId)] ?? 0 : undefined;
        if (ownedOnly && owned !== undefined && owned < 1) return false;
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !(p.callsign || '').toLowerCase().includes(q) &&
          !p.slug.toLowerCase().includes(q) &&
          !p.factionSlug.toLowerCase().includes(q) &&
          !(p.preferredUnitClass || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ra = ranksBySlug.get(a.rankSlug)?.rankOrder ?? 0;
        const rb = ranksBySlug.get(b.rankSlug)?.rankOrder ?? 0;
        if (ra !== rb) return rb - ra;
        return a.name.localeCompare(b.name);
      });
  }, [catalog.pilots, search, rankFilter, factionFilter, ownedOnly, inventory, ranksBySlug]);

  const selectedRank = selectedPilot ? ranksBySlug.get(selectedPilot.rankSlug) : undefined;
  const selectedFaction = selectedPilot ? factionsByKey.get(selectedPilot.factionSlug) : undefined;
  const activeKit = useMemo(() => {
    if (!selectedPilot?.cosmeticKitWireId || selectedPilot.cosmeticKitWireId <= 0) return null;
    return resolveCosmeticKit(selectedPilot.cosmeticKitWireId)?.kit ?? null;
  }, [selectedPilot?.cosmeticKitWireId, cosmeticVer]);

  const activeKitFx = useMemo(
    () => (activeKit ? normalizeSPACosmeticKitExtendedFX(activeKit.extendedFx) : null),
    [activeKit]
  );

  const effectiveUnit = previewUnitClass || fallbackUnitClass;
  const selectedOwnedCount = selectedPilot ? getOwnedCount(selectedPilot.pilotId) : undefined;
  const selectedSlottedLabel = selectedPilot ? slotLabelByPilotId.get(selectedPilot.pilotId) ?? null : null;

  // Linear evolution chain containing selectedPilot (root -> ... -> apex)
  const linearChain = useMemo(() => {
    if (!selectedPilot) return { nodes: [] as PilotProfile[], edges: [] as PilotEvoEdge[] };
    const bySource = new Map<number, PilotEvoEdge>();
    const byTarget = new Map<number, PilotEvoEdge>();
    for (const e of catalog.evoEdges) {
      bySource.set(e.sourcePilotId, e);
      byTarget.set(e.targetPilotId, e);
    }

    let rootId = selectedPilot.pilotId;
    const backGuard = new Set<number>([rootId]);
    while (byTarget.has(rootId)) {
      const prevId = byTarget.get(rootId)!.sourcePilotId;
      if (backGuard.has(prevId) || !pilotsById.has(prevId)) break;
      backGuard.add(prevId);
      rootId = prevId;
    }

    const nodes: PilotProfile[] = [pilotsById.get(rootId)!];
    const edges: PilotEvoEdge[] = [];
    let curId = rootId;
    const fwdGuard = new Set<number>([curId]);
    while (bySource.has(curId)) {
      const edge = bySource.get(curId)!;
      const next = pilotsById.get(edge.targetPilotId);
      if (!next || fwdGuard.has(next.pilotId)) break;
      fwdGuard.add(next.pilotId);
      edges.push(edge);
      nodes.push(next);
      curId = next.pilotId;
    }
    return { nodes, edges };
  }, [catalog.evoEdges, pilotsById, selectedPilot]);

  const slottedSet = useMemo(
    () => new Set(inventory?.slottedPilotIds ?? []),
    [inventory?.slottedPilotIds]
  );
  const ownedNumeric = selectedOwnedCount ?? 0;
  const excessCount = Math.max(0, ownedNumeric - 1);
  const isSlotted = Boolean(
    selectedPilot && (slottedSet.has(selectedPilot.pilotId) || slotLabelByPilotId.has(selectedPilot.pilotId))
  );

  const outgoingEdge = selectedPilot
    ? catalog.evoEdges.find((e) => e.sourcePilotId === selectedPilot.pilotId)
    : undefined;
  const evoTarget = outgoingEdge ? pilotsById.get(outgoingEdge.targetPilotId) : undefined;
  const evoTargetRank = evoTarget ? ranksBySlug.get(evoTarget.rankSlug) : undefined;

  const needT1 = outgoingEdge?.resourceCosts?.tier1 ?? 0;
  const needT2 = outgoingEdge?.resourceCosts?.tier2 ?? 0;
  const needT3 = outgoingEdge?.resourceCosts?.tier3 ?? 0;
  const minCopiesToEvolve = outgoingEdge
    ? isSlotted
      ? outgoingEdge.dupeCost + 1
      : outgoingEdge.dupeCost
    : 0;

  const canEvolve =
    Boolean(inventory && selectedPilot && outgoingEdge && evoTarget && evoTargetRank?.canEvolveInto) &&
    evoTarget?.rankSlug !== 'grand_admiral' &&
    ownedNumeric >= minCopiesToEvolve &&
    (inventory?.resources.tier1 ?? 0) >= needT1 &&
    (inventory?.resources.tier2 ?? 0) >= needT2 &&
    (inventory?.resources.tier3 ?? 0) >= needT3;

  const dismantleYield =
    selectedPilot && inventory ? inventory.dismantleYields?.[selectedPilot.rankSlug] : undefined;

  const totalPacksOwned = useMemo(
    () =>
      inventory
        ? Object.values(inventory.packs ?? {}).reduce((a, b) => a + (b > 0 ? b : 0), 0)
        : 0,
    [inventory]
  );

  const syncInventoryAndStore = (nextInv: PlayerPilotInventory) => {
    onInventoryUpdated(nextInv);
    const packsTotal = Object.values(nextInv.packs ?? {}).reduce(
      (a, b) => a + (b > 0 ? b : 0),
      0
    );
    useStoreCartStore.getState().setUnopenedPacksCount(packsTotal);
  };

  const handleOpenPack = async (packSlug: string) => {
    setBusy(true);
    setBanner(null);
    setLastPulledIds([]);
    try {
      const res = await openPilotPack(packSlug);
      syncInventoryAndStore(res.inventory);
      setLastPulledIds(res.pulledPilotIds);
      const pulledNames = res.pulledPilotIds
        .map((id) => pilotsById.get(id)?.name ?? `#${id}`)
        .join(', ');
      setBanner({
        kind: 'ok',
        text: `Opened ${packSlug}: Pulled ${pulledNames} (+T1:${res.bonusResources.tier1} T2:${res.bonusResources.tier2} T3:${res.bonusResources.tier3})`,
      });
      if (res.pulledPilotIds[0]) {
        setSelectedPilotId(res.pulledPilotIds[0]);
      }
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleEvolve = async () => {
    if (!selectedPilot || !outgoingEdge) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await evolvePilot(selectedPilot.pilotId);
      syncInventoryAndStore(res.inventory);
      const tgtName = pilotsById.get(res.targetPilotId)?.name ?? `#${res.targetPilotId}`;
      setBanner({
        kind: 'ok',
        text: `Evolved! Minted ${tgtName} (now x${res.newTargetCount}). Remaining ${selectedPilot.name} copies: x${res.remainingSourceCount}.`,
      });
      setSelectedPilotId(res.targetPilotId);
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDismantle = async () => {
    if (!selectedPilot) return;
    const qty = Math.max(1, Math.min(excessCount, dismantleQty));
    setBusy(true);
    setBanner(null);
    try {
      const res = await dismantlePilotDuplicates(selectedPilot.pilotId, qty);
      syncInventoryAndStore(res.inventory);
      setDismantleQty(1);
      setBanner({
        kind: 'ok',
        text: `Dismantled x${res.quantity} ${selectedPilot.name} → +T1:${res.grantedResources.tier1} T2:${res.grantedResources.tier2} T3:${res.grantedResources.tier3} (x${res.remainingCount} remaining).`,
      });
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const deckTabItems = useMemo(
    () => [
      {
        id: 'brain' as const,
        label: 'Kit & Brain',
        icon: <Brain className="size-3" />,
        accent: 'cyan' as const,
      },
      {
        id: 'cosmetic' as const,
        label: 'Cosmetic Specs',
        icon: <Palette className="size-3" />,
        accent: 'magenta' as const,
        badge: activeKit ? `#${activeKit.wireId}` : undefined,
      },
      {
        id: 'evo' as const,
        label: 'Evolution & Packs',
        icon: <GitBranch className="size-3" />,
        accent: 'amber' as const,
        badge: totalPacksOwned > 0 ? `${totalPacksOwned}P` : undefined,
      },
    ],
    [activeKit, totalPacksOwned]
  );

  const cosmeticSwatches = useMemo(() => {
    if (!activeKit || !activeKitFx) return [];
    return [
      { label: 'Primary', hex: activeKit.primaryHex },
      { label: 'Secondary', hex: activeKit.secondaryHex },
      { label: 'Tertiary', hex: activeKitFx.tertiaryHex || activeKit.primaryHex },
      { label: 'Emissive', hex: activeKit.emissiveHex },
      { label: 'Trail Core', hex: activeKit.trailCoreHex },
      { label: 'Trail Outer', hex: activeKit.trailOuterHex },
      { label: 'Shield Impact', hex: activeKit.shieldImpactHex },
      { label: 'Explosion', hex: activeKit.explosionHex },
    ];
  }, [activeKit, activeKitFx]);

  return (
    <div
      data-ui-id="barracks.workspace"
      data-layout-region="barracks_workspace"
      className="flex-1 min-h-0 flex flex-col lg:flex-row gap-[var(--spa-layout-barracks-gap,10px)] overflow-hidden"
    >
      {/* LEFT COLUMN: Compact Pilot Thumbnail Library */}
      <TacticalFrame
        uiId="barracks.roster_rail"
        variant="telemetry"
        chamfer="md"
        accent="amber"
        className="w-full lg:w-[var(--spa-layout-barracks-rail-w,368px)] shrink-0 h-[38vh] lg:h-full min-h-0"
        headerLeft={<span>Pilot Roster</span>}
        headerRight={
          <span className="spa-tabular">
            {filteredPilots.length} / {catalog.pilots.length}
          </span>
        }
        contentClassName="p-2.5 gap-2 flex flex-col min-h-0 overflow-hidden"
      >
        {/* Filter Strip */}
        <div className="flex flex-col gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search pilot, callsign, hull, faction..."
                className="h-7 rounded-none pl-7 text-[11px] font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
              />
            </div>
            <label className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[var(--spa-text-secondary)] cursor-pointer shrink-0">
              <Switch checked={ownedOnly} onCheckedChange={setOwnedOnly} />
              <span>Owned</span>
            </label>
          </div>

          {/* Visual Faction Crest Filter Chips */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setFactionFilter('all')}
              className={cn(
                'px-1.5 py-0.5 spa-chamfer-sm border text-[9.5px] font-mono uppercase spa-snap cursor-pointer',
                factionFilter === 'all'
                  ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              All
            </button>
            {libraryFactions.map((fKey) => {
              const faction = factionsByKey.get(fKey);
              const name = faction?.name ?? formatSnakeLabel(fKey);
              const crestUrl = resolveNarrativeMediaUrl(faction?.symbolAssetKey);
              const accent = faction?.accentColor || FACTION_COLOR_FALLBACK[fKey] || '#00e5ff';
              const active = factionFilter === fKey;
              return (
                <button
                  key={fKey}
                  type="button"
                  onClick={() => setFactionFilter(fKey)}
                  title={name}
                  className={cn(
                    'inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border text-[9.5px] font-mono spa-snap cursor-pointer',
                    active
                      ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-white'
                      : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                  )}
                >
                  {crestUrl && !brokenCrests[fKey] ? (
                    <img
                      src={crestUrl}
                      alt=""
                      onError={() => setBrokenCrests((prev) => ({ ...prev, [fKey]: true }))}
                      className="size-3 object-contain shrink-0"
                      draggable={false}
                    />
                  ) : (
                    <span className="size-2 shrink-0" style={{ backgroundColor: accent }} />
                  )}
                  <span className="truncate max-w-[78px]">{name}</span>
                </button>
              );
            })}
          </div>

          {/* Visual RankSymbolIcon Filter Chips */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setRankFilter('all')}
              className={cn(
                'px-1.5 py-0.5 spa-chamfer-sm border text-[9.5px] font-mono uppercase spa-snap cursor-pointer',
                rankFilter === 'all'
                  ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              All
            </button>
            {catalog.ranks.map((r) => (
              <button
                key={r.rankSlug}
                type="button"
                onClick={() => setRankFilter(r.rankSlug)}
                title={r.displayName}
                className={cn(
                  'inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border text-[9.5px] font-mono uppercase spa-snap cursor-pointer',
                  rankFilter === r.rankSlug
                    ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                )}
              >
                <RankSymbolIcon
                  symbolKey={r.symbolKey}
                  rankSlug={r.rankSlug}
                  primaryColor={r.accentColor || undefined}
                  secondaryColor={r.accentColorSecondary || undefined}
                  size={10}
                />
                <span>{r.abbreviation}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 3-Column Compact Pilot Thumbnail Grid */}
        <ScrollArea className="flex-1 min-h-0 pr-1.5">
          <div className="grid grid-cols-3 gap-2 pb-2 pt-0.5 px-0.5">
            {filteredPilots.map((pilot) => {
              const kit =
                pilot.cosmeticKitWireId && pilot.cosmeticKitWireId > 0
                  ? resolveCosmeticKit(pilot.cosmeticKitWireId)?.kit
                  : undefined;
              const preferredHull =
                pilot.preferredUnitClass &&
                UNIT_ASSET_FILENAMES[pilot.preferredUnitClass] &&
                !pilot.preferredUnitClass.startsWith('base')
                  ? pilot.preferredUnitClass
                  : fallbackUnitClass;
              return (
                <PilotThumbnailTile
                  key={pilot.pilotId}
                  pilot={pilot}
                  rank={ranksBySlug.get(pilot.rankSlug)}
                  faction={factionsByKey.get(pilot.factionSlug)}
                  preferredHull={preferredHull}
                  hullCfg={units[preferredHull]}
                  unitStatMax={unitStatMax}
                  ownedCount={getOwnedCount(pilot.pilotId)}
                  slottedLabel={slotLabelByPilotId.get(pilot.pilotId) ?? null}
                  kitPrimaryHex={kit?.primaryHex}
                  kitDisplayName={kit?.displayName}
                  selected={selectedPilot?.pilotId === pilot.pilotId}
                  onSelect={() => setSelectedPilotId(pilot.pilotId)}
                />
              );
            })}
            {filteredPilots.length === 0 && (
              <div className="col-span-3 py-12 text-center font-mono text-[11px] text-[var(--spa-text-muted)]">
                No pilots match this filter.
              </div>
            )}
          </div>
        </ScrollArea>
      </TacticalFrame>

      {/* RIGHT COLUMN: Ship 3D View + Full-Scale Pilot Card (Top) & Telemetry Deck (Bottom) */}
      <div
        data-ui-id="barracks.right_column"
        className="flex-1 min-w-0 flex flex-col gap-[var(--spa-layout-barracks-gap,10px)] min-h-0 overflow-hidden"
      >
        {!selectedPilot ? (
          <TacticalFrame
            variant="telemetry"
            chamfer="md"
            accent="cyan"
            className="flex-1 min-h-0"
            contentClassName="items-center justify-center p-6 font-mono text-xs text-[var(--spa-text-muted)]"
          >
            Select a pilot from the roster to inspect hull livery, pilot card, and evolution path.
          </TacticalFrame>
        ) : (
          <>
            {/* TOP ROW: Ship Unit View (Left) + Full-Scale 2:3 Pilot Card (Right) */}
            <div
              data-ui-id="barracks.top_row"
              style={{ height: 'var(--spa-layout-barracks-top-h, 52%)' }}
              className="flex flex-col md:flex-row gap-[var(--spa-layout-barracks-gap,10px)] min-h-[290px] max-h-[430px] shrink-0"
            >
              {/* Ship Unit View */}
              <TacticalFrame
                uiId="barracks.ship_bay"
                variant="telemetry"
                chamfer="md"
                accent="cyan"
                className="flex-1 min-w-0 min-h-0"
                headerLeft={
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="truncate hidden sm:inline">Ship Bay</span>
                    <TacticalSelect
                      compact
                      searchable
                      accent="cyan"
                      ariaLabel="Select preview hull"
                      searchPlaceholder="Filter hulls..."
                      value={effectiveUnit}
                      onValueChange={setPreviewUnitClass}
                      options={previewHullOptions}
                      className="w-[155px] sm:w-[190px]"
                    />
                  </div>
                }
                headerRight={
                  <div className="flex items-center gap-1">
                    <ChamferButton
                      type="button"
                      variant="telemetry"
                      size="xs"
                      onClick={() => setShieldImpactSeq((n) => n + 1)}
                    >
                      <Zap className="size-3 text-[var(--spa-cyan)]" />
                      <span className="hidden sm:inline">Shield Ripple</span>
                      <span className="sm:hidden">Ripple</span>
                    </ChamferButton>
                    <ChamferButton
                      type="button"
                      variant="danger"
                      size="xs"
                      onClick={() => setExplosionSeq((n) => n + 1)}
                    >
                      <Flame className="size-3" />
                      <span className="hidden sm:inline">Test Death FX</span>
                      <span className="sm:hidden">Death FX</span>
                    </ChamferButton>
                  </div>
                }
                contentClassName="flex-1 min-h-0 overflow-hidden bg-[#050811]"
              >
                <UnitWebGLInspect
                  unitType={effectiveUnit}
                  unitDisplayName={`${formatUnitClassName(effectiveUnit)} · ${
                    activeKit?.displayName || 'Standard Issue'
                  }`}
                  cosmeticKitWireId={selectedPilot.cosmeticKitWireId}
                  factionHex={selectedFaction?.accentColor || '#22d3ee'}
                  factionSymbolKey={selectedFaction?.symbolAssetKey || ''}
                  shieldImpactTrigger={shieldImpactSeq}
                  explosionTrigger={explosionSeq}
                  defaultShowProjectileTest={false}
                  className="w-full h-full border-0 rounded-none"
                />
              </TacticalFrame>

              {/* Full-Scale 2:3 Pilot Card */}
              <TacticalFrame
                uiId="barracks.pilot_card"
                variant="bulkhead"
                chamfer="md"
                accent="amber"
                className="w-full md:w-[var(--spa-layout-barracks-card-w,256px)] shrink-0 min-h-0"
                headerLeft={<span className="truncate">Pilot Card</span>}
                headerRight={
                  <ToggleGroup
                    value={[cardMode]}
                    onValueChange={(vals) => {
                      const next = vals[0] as CardViewMode | undefined;
                      if (next === 'ccg' || next === 'collector') setCardMode(next);
                    }}
                    variant="outline"
                    size="xs"
                    aria-label="Pilot card view mode"
                  >
                    <ToggleGroupItem
                      value="ccg"
                      className="h-5 px-2 font-display text-[9px] font-bold uppercase tracking-wider data-pressed:border-[var(--spa-amber)] data-pressed:bg-[var(--spa-amber-dim)] data-pressed:text-[var(--spa-amber-hot)]"
                    >
                      CCG
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="collector"
                      className="h-5 px-2 font-display text-[9px] font-bold uppercase tracking-wider data-pressed:border-[var(--spa-cyan)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:text-[var(--spa-cyan)]"
                    >
                      ART
                    </ToggleGroupItem>
                  </ToggleGroup>
                }
                contentClassName="flex-1 min-h-0 items-center justify-center p-2 bg-[#060912]"
              >
                <div className="h-full aspect-[2/3] max-w-[260px] max-h-full flex items-center justify-center">
                  {cardMode === 'ccg' ? (
                    <PilotCcgCard
                      pilot={selectedPilot}
                      rank={selectedRank}
                      faction={selectedFaction}
                      doctrinesById={doctrinesById}
                      skillsById={skillsById}
                      perksById={perksById}
                      unitModifierRegistryMap={unitModifierRegistryMap}
                      ownedCount={selectedOwnedCount}
                      slottedLabel={selectedSlottedLabel}
                      className="h-full w-full"
                    />
                  ) : (
                    <PilotCollectorCard
                      pilot={selectedPilot}
                      rank={selectedRank}
                      faction={selectedFaction}
                      className="h-full w-full"
                    />
                  )}
                </div>
              </TacticalFrame>
            </div>

            {/* BOTTOM ROW: Descriptions & Telemetry Deck */}
            <TacticalFrame
              variant="telemetry"
              chamfer="md"
              accent="amber"
              className="flex-1 min-h-0"
              contentClassName="flex flex-col min-h-0 overflow-hidden"
            >
              {/* Deck Header with Canonical TacticalTabBar */}
              <div className="shrink-0 px-3 pt-2 bg-[rgba(14,19,30,0.92)] border-b border-[var(--spa-border-dim)] flex flex-wrap items-end justify-between gap-2">
                <TacticalTabBar
                  items={deckTabItems}
                  value={deckTab}
                  onChange={setDeckTab}
                  size="sm"
                  className="border-b-0"
                />
                <div className="hidden sm:flex items-center gap-1.5 pb-1.5 font-mono text-[10px] text-[var(--spa-text-secondary)] spa-tabular">
                  <span className="text-[var(--spa-text-muted)]">ID #{selectedPilot.pilotId}</span>
                  <span>·</span>
                  <span className="text-[var(--spa-amber-hot)] font-bold">
                    {selectedRank?.displayName ?? selectedPilot.rankSlug}
                  </span>
                </div>
              </div>

              {/* Inline Status Feedback Banner */}
              {banner && (
                <div
                  className={cn(
                    'shrink-0 mx-3 mt-2 px-3 py-1.5 spa-chamfer-sm border text-xs font-mono flex items-center gap-2',
                    banner.kind === 'ok'
                      ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                      : 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
                  )}
                >
                  {banner.kind === 'ok' ? (
                    <Check className="size-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="size-3.5 shrink-0" />
                  )}
                  <span className="min-w-0 truncate">{banner.text}</span>
                </div>
              )}

              {/* Scrollable Deck Body */}
              <ScrollArea className="flex-1 min-h-0 px-3 py-2.5">
                {deckTab === 'brain' && (
                  <div className="flex flex-col gap-2.5 pb-2 font-mono text-xs">
                    {/* Identity Strip */}
                    <TelemetryWell
                      tone="default"
                      chamfer="sm"
                      pipColor={selectedFaction?.accentColor || 'var(--spa-amber)'}
                      contentClassName="flex flex-col gap-1.5 px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <Shield className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
                          <span className="font-display text-sm font-bold uppercase tracking-wide text-[var(--spa-text-primary)]">
                            {selectedPilot.name}
                          </span>
                          {selectedPilot.callsign && (
                            <span className="text-[11px] uppercase text-[var(--spa-amber-hot)]">
                              "{selectedPilot.callsign}"
                            </span>
                          )}
                          <Badge
                            variant="outline"
                            className="rounded-none text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] inline-flex items-center gap-1"
                          >
                            <RankSymbolIcon
                              symbolKey={selectedRank?.symbolKey}
                              rankSlug={selectedPilot.rankSlug}
                              primaryColor={selectedRank?.accentColor || undefined}
                              secondaryColor={selectedRank?.accentColorSecondary || undefined}
                              size={11}
                            />
                            <span>{selectedRank?.displayName ?? selectedPilot.rankSlug}</span>
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {selectedSlottedLabel && (
                            <Badge
                              variant="outline"
                              className="rounded-none text-[10px] border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]"
                            >
                              SLOTTED {selectedSlottedLabel}
                            </Badge>
                          )}
                          {selectedOwnedCount !== undefined && (
                            <Badge
                              variant="outline"
                              className={cn(
                                'rounded-none text-[10px]',
                                selectedOwnedCount > 0
                                  ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                                  : 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                              )}
                            >
                              Owned: x{selectedOwnedCount}
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[var(--spa-text-secondary)]">
                        <span>
                          Faction:{' '}
                          <strong className="text-[var(--spa-text-primary)]">
                            {selectedFaction?.name ?? formatSnakeLabel(selectedPilot.factionSlug)}
                          </strong>
                        </span>
                        <span>
                          Preferred Hull:{' '}
                          <strong className="text-[var(--spa-cyan)]">
                            {selectedPilot.preferredUnitClass
                              ? formatUnitClassName(selectedPilot.preferredUnitClass)
                              : 'Universal'}
                          </strong>
                        </span>
                        <span>
                          Formation Placement:{' '}
                          <strong className="text-[var(--spa-text-primary)]">
                            {formatSnakeLabel(selectedPilot.formationPlacementPref)}
                          </strong>
                        </span>
                      </div>

                      {selectedPilot.bio && (
                        <p className="font-sans text-xs text-[var(--spa-text-secondary)] leading-relaxed border-t border-[var(--spa-border-dim)] pt-1.5 mt-0.5">
                          {selectedPilot.bio}
                        </p>
                      )}
                    </TelemetryWell>

                    {/* Command Ship Auxiliaries Banner */}
                    {selectedPilot.commandShipAuxCap > 0 && (
                      <TelemetryWell
                        tone="amber"
                        chamfer="sm"
                        compact
                        contentClassName="px-3 py-1.5 text-[11px] text-[var(--spa-amber-hot)] flex items-center gap-2"
                      >
                        <Sparkles className="size-3.5 shrink-0" />
                        <span>
                          Command Ship Auxiliaries: up to{' '}
                          <strong>{selectedPilot.commandShipAuxCap}</strong>{' '}
                          {formatUnitClassName(selectedPilot.commandShipAuxUnitClass)} (persist
                          across Command Ship deaths)
                        </span>
                      </TelemetryWell>
                    )}

                    {/* 3-Column Doctrines / Active Skills / Passives & Perks */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      {/* Doctrines */}
                      <TelemetryWell
                        tone="cyan"
                        chamfer="sm"
                        label="Doctrines"
                        unit={`${selectedPilot.doctrineIds?.length ?? 0}`}
                        contentClassName="flex flex-col gap-1.5 px-2.5 py-2"
                      >
                        {(selectedPilot.doctrineIds ?? []).length === 0 ? (
                          <div className="text-[11px] text-[var(--spa-text-muted)]">
                            Ensign default brain layer.
                          </div>
                        ) : (
                          selectedPilot.doctrineIds.map((id) => {
                            const d = doctrinesById.get(id);
                            return (
                              <div
                                key={id}
                                className="p-2 border border-[var(--spa-border-dim)] bg-[rgba(10,16,28,0.85)] flex flex-col gap-1"
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-display text-[11px] font-bold uppercase text-[var(--spa-cyan)] truncate">
                                    {d?.displayName ?? `Doctrine #${id}`}
                                  </span>
                                  {d?.brainLayer && (
                                    <Badge
                                      variant="outline"
                                      className="rounded-none text-[9px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] shrink-0"
                                    >
                                      {formatSnakeLabel(d.brainLayer)}
                                    </Badge>
                                  )}
                                </div>
                                {d?.description && (
                                  <p className="font-sans text-[11px] text-[var(--spa-text-secondary)] leading-snug">
                                    {d.description}
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </TelemetryWell>

                      {/* Active Skills */}
                      <TelemetryWell
                        tone="emerald"
                        chamfer="sm"
                        label="Active Skills"
                        unit={`${selectedPilot.skillIds?.length ?? 0}`}
                        contentClassName="flex flex-col gap-1.5 px-2.5 py-2"
                      >
                        {(selectedPilot.skillIds ?? []).length === 0 ? (
                          <div className="text-[11px] text-[var(--spa-text-muted)]">
                            No active combat skills assigned.
                          </div>
                        ) : (
                          selectedPilot.skillIds.map((id) => {
                            const s = skillsById.get(id);
                            const summary = s
                              ? formatSkillModifierSummary(s, unitModifierRegistryMap)
                              : '';
                            return (
                              <div
                                key={id}
                                className="p-2 border border-[var(--spa-border-dim)] bg-[rgba(10,16,28,0.85)] flex flex-col gap-1"
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-display text-[11px] font-bold uppercase text-[var(--spa-emerald)] truncate">
                                    {s?.displayName ?? `Skill #${id}`}
                                  </span>
                                  {s && (
                                    <Badge
                                      variant="outline"
                                      className="rounded-none text-[9px] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] shrink-0 spa-tabular"
                                    >
                                      {s.cooldownSec}s CD
                                    </Badge>
                                  )}
                                </div>
                                {summary && (
                                  <div className="text-[10px] text-[var(--spa-text-primary)]">
                                    {summary}
                                  </div>
                                )}
                                {s?.description && (
                                  <p className="font-sans text-[11px] text-[var(--spa-text-secondary)] leading-snug">
                                    {s.description}
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </TelemetryWell>

                      {/* Passives & Perks */}
                      <TelemetryWell
                        tone="magenta"
                        chamfer="sm"
                        label="Passives & Perks"
                        unit={`${selectedPilot.perkIds?.length ?? 0}`}
                        contentClassName="flex flex-col gap-1.5 px-2.5 py-2"
                      >
                        {(selectedPilot.perkIds ?? []).length === 0 ? (
                          <div className="text-[11px] text-[var(--spa-text-muted)]">
                            No passive perks assigned.
                          </div>
                        ) : (
                          selectedPilot.perkIds.map((id) => {
                            const p = perksById.get(id);
                            const summary = p
                              ? formatPerkModifierSummary(p, unitModifierRegistryMap)
                              : '';
                            return (
                              <div
                                key={id}
                                className="p-2 border border-[var(--spa-border-dim)] bg-[rgba(10,16,28,0.85)] flex flex-col gap-1"
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-display text-[11px] font-bold uppercase text-[#ff7bb6] truncate">
                                    {p?.displayName ?? `Perk #${id}`}
                                  </span>
                                  {p?.perkCategory && (
                                    <Badge
                                      variant="outline"
                                      className="rounded-none text-[9px] border-[var(--spa-border-magenta)] text-[#ff7bb6] shrink-0"
                                    >
                                      {formatSnakeLabel(p.perkCategory)}
                                    </Badge>
                                  )}
                                </div>
                                {summary && (
                                  <div className="text-[10px] text-[var(--spa-text-primary)]">
                                    {summary}
                                  </div>
                                )}
                                {p?.description && (
                                  <p className="font-sans text-[11px] text-[var(--spa-text-secondary)] leading-snug">
                                    {p.description}
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </TelemetryWell>
                    </div>
                  </div>
                )}

                {deckTab === 'cosmetic' && (
                  <div className="flex flex-col gap-2.5 pb-2 font-mono text-xs">
                    {activeKit && activeKitFx ? (
                      <>
                        {/* Kit Summary Header */}
                        <TelemetryWell
                          tone="cyan"
                          chamfer="sm"
                          pipColor={activeKit.primaryHex}
                          contentClassName="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <Sparkles className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
                            <span className="font-display text-sm font-bold uppercase text-white">
                              {activeKit.displayName}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                'rounded-none text-[10px] uppercase',
                                RARITY_BADGE_STYLE[activeKit.rarity] ?? RARITY_BADGE_STYLE.common
                              )}
                            >
                              {activeKit.rarity}
                            </Badge>
                            <Badge
                              variant="outline"
                              className="rounded-none text-[10px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] spa-tabular"
                            >
                              Wire #{activeKit.wireId}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-[var(--spa-text-secondary)]">
                            <span>
                              Team Binding:{' '}
                              <strong className="text-[var(--spa-text-primary)]">
                                {activeKit.teamFactionKey
                                  ? factionsByKey.get(activeKit.teamFactionKey)?.name ??
                                    formatSnakeLabel(activeKit.teamFactionKey)
                                  : 'Pilot Bound'}
                              </strong>
                            </span>
                            {activeKitFx.cardSponsorTag && (
                              <Badge
                                variant="outline"
                                className="rounded-none text-[9.5px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]"
                              >
                                {activeKitFx.cardSponsorTag}
                              </Badge>
                            )}
                          </div>
                        </TelemetryWell>

                        {/* 8-Color Palette Swatch Strip */}
                        <TelemetryWell
                          tone="default"
                          chamfer="sm"
                          label="Livery & FX Palette"
                          unit="8 Channels"
                          contentClassName="px-2.5 py-2"
                        >
                          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-1.5">
                            {cosmeticSwatches.map((sw) => (
                              <div
                                key={sw.label}
                                className="border border-[var(--spa-border-dim)] bg-[rgba(10,14,24,0.9)] p-1.5 flex items-center gap-2 min-w-0"
                              >
                                <span
                                  className="size-5 shrink-0 border border-white/25"
                                  style={{ backgroundColor: sw.hex || '#334155' }}
                                />
                                <div className="min-w-0">
                                  <div className="text-[9px] uppercase text-[var(--spa-text-muted)] truncate">
                                    {sw.label}
                                  </div>
                                  <div className="text-[10px] font-bold text-[var(--spa-text-primary)] uppercase spa-tabular truncate">
                                    {sw.hex || '—'}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </TelemetryWell>

                        {/* Shader / FX / Collector Card Presets Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <TelemetryWell
                            tone="default"
                            chamfer="sm"
                            compact
                            label="Hull Finish"
                            unit={`Wear ${Math.round(activeKit.wearAmount * 100)}%`}
                          >
                            <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                              {findPresetLabel(FINISH_MODES, activeKit.finishMode)}
                            </div>
                          </TelemetryWell>

                          <TelemetryWell
                            tone="default"
                            chamfer="sm"
                            compact
                            label="Hull Pattern"
                            unit={`×${activeKit.patternScale.toFixed(2)}`}
                          >
                            <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                              {findPresetLabel(PATTERN_TYPES, activeKit.patternType)}
                            </div>
                          </TelemetryWell>

                          <TelemetryWell
                            tone="cyan"
                            chamfer="sm"
                            compact
                            label="Shield Lattice"
                            unit={`F:${activeKit.shieldFresnelPower.toFixed(1)}`}
                          >
                            <div className="font-display text-xs font-bold uppercase text-[var(--spa-cyan)] truncate">
                              {findPresetLabel(SHIELD_PATTERNS, activeKit.shieldPattern)}
                            </div>
                          </TelemetryWell>

                          <TelemetryWell
                            tone="amber"
                            chamfer="sm"
                            compact
                            label="Thruster Trail"
                            unit={`W:${activeKit.trailWidthScale.toFixed(2)}`}
                          >
                            <div className="font-display text-xs font-bold uppercase text-[var(--spa-amber-hot)] truncate">
                              {findPresetLabel(TRAIL_STYLES, activeKit.trailStyle)}
                            </div>
                          </TelemetryWell>

                          <TelemetryWell
                            tone="danger"
                            chamfer="sm"
                            compact
                            label="Death FX"
                            unit={`Gain ${activeKit.emissiveGain.toFixed(2)}`}
                          >
                            <div className="font-display text-xs font-bold uppercase text-[var(--spa-danger)] truncate">
                              {findPresetLabel(DEATH_FX_STYLES, activeKitFx.deathFxStyle)}
                            </div>
                          </TelemetryWell>

                          <TelemetryWell
                            tone="default"
                            chamfer="sm"
                            compact
                            label="Card Backdrop"
                          >
                            <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                              {findPresetLabel(CARD_BG_PRESETS, activeKit.cardBgPreset)}
                            </div>
                          </TelemetryWell>

                          <TelemetryWell
                            tone="default"
                            chamfer="sm"
                            compact
                            label="Card Overlay"
                            unit={`Foil ${Math.round(activeKit.cardFoilIntensity * 100)}%`}
                          >
                            <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                              {findPresetLabel(CARD_OVERLAY_PRESETS, activeKit.cardOverlayPreset)}
                            </div>
                          </TelemetryWell>

                          <TelemetryWell
                            tone="magenta"
                            chamfer="sm"
                            compact
                            label="Card Frame"
                          >
                            <div className="font-display text-xs font-bold uppercase text-[#ff7bb6] truncate">
                              {findPresetLabel(CARD_FRAME_PRESETS, activeKit.cardFramePreset)}
                            </div>
                          </TelemetryWell>
                        </div>
                      </>
                    ) : (
                      <TelemetryWell
                        tone="default"
                        chamfer="sm"
                        contentClassName="p-6 flex flex-col items-center justify-center text-center gap-1.5"
                      >
                        <Palette className="size-5 text-[var(--spa-text-muted)]" />
                        <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                          Standard Faction Hull Livery
                        </div>
                        <p className="font-sans text-xs text-[var(--spa-text-secondary)] max-w-md">
                          {selectedPilot.name} does not have a bespoke Cosmetic Kit bound and
                          deploys with standard{' '}
                          {selectedFaction?.name ?? formatSnakeLabel(selectedPilot.factionSlug)}{' '}
                          hull paint, ion thrusters, and faction-locked shield geometry.
                        </p>
                      </TelemetryWell>
                    )}
                  </div>
                )}

                {deckTab === 'evo' && (
                  <div className="flex flex-col gap-3 pb-2 font-mono text-xs">
                    {/* Linear Evolution Chain (root -> ... -> apex) */}
                    <TelemetryWell
                      tone="default"
                      chamfer="sm"
                      label="Linear Evolution Chain"
                      unit={`${linearChain.nodes.length} Tier${linearChain.nodes.length === 1 ? '' : 's'}`}
                      contentClassName="p-2.5 flex flex-wrap items-center gap-2"
                    >
                      {linearChain.nodes.map((node, idx) => {
                        const nodeRank = ranksBySlug.get(node.rankSlug);
                        const nodeOwned = getOwnedCount(node.pilotId) ?? 0;
                        const isCurrent = node.pilotId === selectedPilot.pilotId;
                        const edge = linearChain.edges[idx];
                        return (
                          <React.Fragment key={node.pilotId}>
                            <button
                              type="button"
                              onClick={() => setSelectedPilotId(node.pilotId)}
                              className={cn(
                                'px-2.5 py-1.5 spa-chamfer-sm border text-left font-mono spa-snap min-w-[132px] cursor-pointer',
                                isCurrent
                                  ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)]'
                              )}
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px]">
                                <span className="inline-flex items-center gap-1 text-[var(--spa-amber-hot)] font-semibold">
                                  <RankSymbolIcon
                                    symbolKey={nodeRank?.symbolKey}
                                    rankSlug={node.rankSlug}
                                    primaryColor={nodeRank?.accentColor || undefined}
                                    secondaryColor={nodeRank?.accentColorSecondary || undefined}
                                    size="xs"
                                  />
                                  <span>{nodeRank?.displayName ?? node.rankSlug}</span>
                                </span>
                                <span
                                  className={
                                    nodeOwned > 0
                                      ? 'text-[var(--spa-emerald)]'
                                      : 'text-[var(--spa-text-muted)]'
                                  }
                                >
                                  x{nodeOwned}
                                </span>
                              </div>
                              <div className="text-xs font-semibold mt-0.5 truncate text-[var(--spa-text-primary)]">
                                {node.name}
                              </div>
                              <div className="text-[9px] text-[var(--spa-text-muted)] truncate">
                                #{node.pilotId} · {nodeRank?.brainLayer ?? ''}
                              </div>
                            </button>

                            {edge && (
                              <div className="flex flex-col items-center text-[10px] font-mono text-[var(--spa-cyan)] px-1">
                                <ArrowRight className="size-3.5" />
                                <span>{edge.dupeCost}x dupes</span>
                                <span className="text-[9px] text-[var(--spa-text-muted)] spa-tabular">
                                  T1:{edge.resourceCosts?.tier1 ?? 0} T2:
                                  {edge.resourceCosts?.tier2 ?? 0} T3:
                                  {edge.resourceCosts?.tier3 ?? 0}
                                </span>
                              </div>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </TelemetryWell>

                    {!inventory ? (
                      <TelemetryWell
                        tone="default"
                        chamfer="sm"
                        contentClassName="p-4 text-center text-[11px] text-[var(--spa-text-muted)]"
                      >
                        Pilot inventory data is unavailable. Reload Barracks to enable Evolution,
                        Dismantle, and Campaign Requisition Packs.
                      </TelemetryWell>
                    ) : (
                      <>
                        {/* Evolution & Dismantle Action Row */}
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                          {/* Permanent Evolution */}
                          <TelemetryWell
                            tone="amber"
                            chamfer="sm"
                            contentClassName="p-3 flex flex-col justify-between gap-2"
                          >
                            <div className="flex flex-col gap-1.5">
                              <div className="text-xs font-display uppercase font-bold tracking-[0.08em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
                                <Sparkles className="size-3.5" />
                                <span>Permanent Evolution</span>
                              </div>
                              {outgoingEdge && evoTarget ? (
                                <>
                                  <div className="text-[11px] text-[var(--spa-text-primary)]">
                                    Promote → <strong>{evoTarget.name}</strong> (
                                    {evoTargetRank?.displayName ?? evoTarget.rankSlug})
                                  </div>
                                  <div className="text-[10px] text-[var(--spa-text-secondary)] spa-tabular">
                                    Cost: <strong>{outgoingEdge.dupeCost}x</strong>{' '}
                                    {selectedPilot.name} copies · T1:{needT1} T2:{needT2} T3:{needT3}
                                  </div>
                                  <div className="text-[10px] text-[var(--spa-emerald)]">
                                    Remaining playable copies after evolution:{' '}
                                    <strong>
                                      x{Math.max(0, ownedNumeric - outgoingEdge.dupeCost)}
                                    </strong>
                                    {isSlotted ? ' (slotted: requires ≥1 remaining copy)' : ''}
                                  </div>
                                </>
                              ) : (
                                <div className="text-[11px] text-[var(--spa-text-secondary)]">
                                  {selectedPilot.rankSlug === 'grand_admiral'
                                    ? 'Grand Admiral is an SS-Tier apex rank and cannot be obtained via evolution.'
                                    : 'No further evolution tier configured for this pilot.'}
                                </div>
                              )}
                            </div>

                            {outgoingEdge && evoTarget && (
                              <ChamferButton
                                type="button"
                                size="sm"
                                variant="primary"
                                disabled={busy || !canEvolve}
                                onClick={() => void handleEvolve()}
                                className="w-full"
                              >
                                <Sparkles className="size-3.5" />
                                <span>
                                  Evolve &amp; Mint {evoTargetRank?.abbreviation ?? 'Promoted'}
                                </span>
                              </ChamferButton>
                            )}
                          </TelemetryWell>

                          {/* Dismantle Excess Duplicates */}
                          <TelemetryWell
                            tone="cyan"
                            chamfer="sm"
                            contentClassName="p-3 flex flex-col justify-between gap-2"
                          >
                            <div className="flex flex-col gap-1.5">
                              <div className="text-xs font-display uppercase font-bold tracking-[0.08em] text-[var(--spa-cyan)] flex items-center gap-1.5">
                                <Recycle className="size-3.5" />
                                <span>Dismantle Excess Duplicates</span>
                              </div>
                              <div className="text-[10px] text-[var(--spa-text-secondary)]">
                                Excess copies available: <strong>{excessCount}</strong> (1 playable
                                copy always retained)
                              </div>
                              {dismantleYield && (
                                <div className="text-[10px] text-[var(--spa-cyan)] spa-tabular">
                                  Yield per copy: T1:+{dismantleYield.tier1Yield} · T2:+
                                  {dismantleYield.tier2Yield} · T3:+{dismantleYield.tier3Yield}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              <Input
                                type="number"
                                min={1}
                                max={Math.max(1, excessCount)}
                                disabled={excessCount < 1}
                                value={dismantleQty}
                                onChange={(e) =>
                                  setDismantleQty(
                                    Math.max(
                                      1,
                                      Math.min(
                                        Math.max(1, excessCount),
                                        parseInt(e.target.value || '1', 10) || 1
                                      )
                                    )
                                  )
                                }
                                className="h-8 w-20 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
                              />
                              <ChamferButton
                                type="button"
                                size="sm"
                                variant="telemetry"
                                disabled={busy || excessCount < 1}
                                onClick={() => void handleDismantle()}
                                className="flex-1"
                              >
                                <Recycle className="size-3.5" />
                                <span>Dismantle Excess</span>
                              </ChamferButton>
                            </div>
                          </TelemetryWell>
                        </div>

                        {/* Campaign Requisition Packs Strip */}
                        <TelemetryWell
                          tone="default"
                          chamfer="sm"
                          contentClassName="p-3 flex flex-col gap-2"
                        >
                          <div className="text-xs font-display font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)] flex items-center gap-1.5">
                            <PackageOpen className="size-3.5" />
                            <span>Campaign Requisition Packs ({totalPacksOwned} unopened)</span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                            {inventory.packConfigs.map((pc) => {
                              const qty = inventory.packs?.[pc.packSlug] ?? 0;
                              return (
                                <div
                                  key={pc.packSlug}
                                  className="spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[rgba(10,14,24,0.92)] p-2.5 flex flex-col justify-between gap-2 font-mono text-xs"
                                >
                                  <div>
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="font-semibold text-[var(--spa-amber-hot)] truncate">
                                        {pc.displayName}
                                      </span>
                                      <Badge
                                        variant="outline"
                                        className={
                                          qty > 0
                                            ? 'rounded-none text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                                            : 'rounded-none text-[10px] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                                        }
                                      >
                                        x{qty}
                                      </Badge>
                                    </div>
                                    <div className="text-[10px] text-[var(--spa-text-secondary)] mt-0.5 spa-tabular">
                                      {pc.packMode === 'curated'
                                        ? `${pc.guaranteedPilotIds?.length ?? 0} curated`
                                        : pc.packMode === 'hybrid'
                                        ? `${pc.guaranteedPilotIds?.length ?? 0} fixed + ${pc.cardsPerPack} random`
                                        : `${pc.cardsPerPack} random`}{' '}
                                      · +T1:{pc.tier1Grant} T2:{pc.tier2Grant} T3:{pc.tier3Grant}
                                    </div>
                                    {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0 && (
                                      <div className="text-[9px] text-[var(--spa-amber-hot)] mt-0.5">
                                        ★ {pc.guaranteedRankCount}x{' '}
                                        {ranksBySlug.get(pc.guaranteedRankSlug)?.abbreviation ??
                                          pc.guaranteedRankSlug}
                                        {pc.guaranteedRankExact ? '' : '+'}
                                      </div>
                                    )}
                                  </div>
                                  <ChamferButton
                                    type="button"
                                    size="xs"
                                    variant="primary"
                                    disabled={busy || qty < 1}
                                    onClick={() => void handleOpenPack(pc.packSlug)}
                                    className="w-full"
                                  >
                                    Open Pack
                                  </ChamferButton>
                                </div>
                              );
                            })}
                          </div>

                          {lastPulledIds.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] font-mono">
                              <span className="text-[var(--spa-emerald)]">Pulled:</span>
                              {lastPulledIds.map((pid, idx) => {
                                const pp = pilotsById.get(pid);
                                return (
                                  <button
                                    key={`${pid}-${idx}`}
                                    type="button"
                                    onClick={() => setSelectedPilotId(pid)}
                                    className="px-2 py-0.5 spa-chamfer-sm border border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)] hover:brightness-110 cursor-pointer spa-snap"
                                  >
                                    {pp ? `${pp.name} (${pp.rankSlug})` : `#${pid}`}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </TelemetryWell>
                      </>
                    )}
                  </div>
                )}
              </ScrollArea>
            </TacticalFrame>
          </>
        )}
      </div>
    </div>
  );
};
