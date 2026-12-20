// src/components/common/PilotCcgCard.tsx
// Reusable CCG-style Pilot Card shared across Admin Pilot Library and Player Barracks.
import React from 'react';
import { Anchor, Award, Crown, Shield, Sparkles, Zap } from 'lucide-react';
import type { PilotProfile, PilotRank } from '../../services/pilotAdminService';
import { formatUnitClassName } from '../../utils/unitFormatting';
import { cn } from '@/lib/utils';

export interface PilotRankVisualTheme {
  border: string;
  bg: string;
  badge: string;
  accentBar: string;
  titleColor: string;
  rarityLabel: string;
}

export function getPilotRankTheme(rankSlug: string): PilotRankVisualTheme {
  switch (rankSlug) {
    case 'grand_admiral':
      return {
        border: 'border-rose-400/80 shadow-[0_0_16px_rgba(251,113,133,0.22)]',
        bg: 'bg-gradient-to-b from-rose-950/55 via-slate-950/95 to-amber-950/35',
        badge: 'border-rose-400/70 bg-rose-500/20 text-rose-200',
        accentBar: 'bg-gradient-to-r from-rose-500 via-amber-400 to-rose-500',
        titleColor: 'text-rose-100',
        rarityLabel: 'SS · APEX',
      };
    case 'admiral':
      return {
        border: 'border-amber-400/75 shadow-[0_0_14px_rgba(251,191,36,0.18)]',
        bg: 'bg-gradient-to-b from-amber-950/45 via-slate-950/95 to-slate-950',
        badge: 'border-amber-400/70 bg-amber-500/20 text-amber-200',
        accentBar: 'bg-amber-400',
        titleColor: 'text-amber-100',
        rarityLabel: 'S · COMMAND',
      };
    case 'captain':
      return {
        border: 'border-purple-400/70 shadow-[0_0_12px_rgba(192,132,252,0.15)]',
        bg: 'bg-gradient-to-b from-purple-950/45 via-slate-950/95 to-slate-950',
        badge: 'border-purple-400/70 bg-purple-500/20 text-purple-200',
        accentBar: 'bg-purple-400',
        titleColor: 'text-purple-100',
        rarityLabel: 'A · TACTICAL',
      };
    case 'commander':
      return {
        border: 'border-sky-400/65',
        bg: 'bg-gradient-to-b from-sky-950/40 via-slate-950/95 to-slate-950',
        badge: 'border-sky-400/70 bg-sky-500/20 text-sky-200',
        accentBar: 'bg-sky-400',
        titleColor: 'text-sky-100',
        rarityLabel: 'B · TARGETING',
      };
    case 'lieutenant':
      return {
        border: 'border-emerald-400/60',
        bg: 'bg-gradient-to-b from-emerald-950/35 via-slate-950/95 to-slate-950',
        badge: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
        accentBar: 'bg-emerald-400',
        titleColor: 'text-emerald-100',
        rarityLabel: 'C · FORMATION',
      };
    default:
      return {
        border: 'border-slate-600/70',
        bg: 'bg-gradient-to-b from-slate-900/75 via-slate-950/95 to-slate-950',
        badge: 'border-slate-500/60 bg-slate-800/70 text-slate-200',
        accentBar: 'bg-slate-400',
        titleColor: 'text-slate-100',
        rarityLabel: 'D · BASE LOOP',
      };
  }
}

export interface PilotCcgCardProps {
  pilot: PilotProfile;
  rank?: PilotRank;
  factionLabel?: string;
  selected?: boolean;
  disabled?: boolean;
  disabledReason?: string | null;
  ownedCount?: number;
  slottedLabel?: string | null;
  preferredMatch?: boolean;
  compact?: boolean;
  onClick?: () => void;
  footerAction?: React.ReactNode;
}

export const PilotCcgCard: React.FC<PilotCcgCardProps> = ({
  pilot,
  rank,
  factionLabel,
  selected = false,
  disabled = false,
  disabledReason,
  ownedCount,
  slottedLabel,
  preferredMatch = false,
  compact = false,
  onClick,
  footerAction,
}) => {
  const theme = getPilotRankTheme(pilot.rankSlug);
  const initials = pilot.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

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
      className={cn(
        'relative rounded-md border overflow-hidden flex flex-col justify-between transition select-none font-mono',
        theme.bg,
        theme.border,
        selected && 'ring-2 ring-amber-400 border-amber-300',
        preferredMatch && !selected && 'ring-1 ring-emerald-400/70',
        onClick && !disabled && 'cursor-pointer hover:brightness-115 hover:-translate-y-0.5',
        disabled && 'opacity-45 cursor-not-allowed grayscale-[30%]',
        compact ? 'p-2 gap-1.5' : 'p-2.5 gap-2'
      )}
    >
      {/* Top Rarity Accent Bar */}
      <div className={cn('absolute inset-x-0 top-0 h-[3px]', theme.accentBar)} />

      {/* Top Row: Rank Badge + Rarity / Owned */}
      <div className="flex items-center justify-between gap-1 pt-0.5">
        <span
          className={cn(
            'inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider',
            theme.badge
          )}
        >
          {rank?.isAdmiralTier ? <Crown className="size-2.5" /> : <Shield className="size-2.5" />}
          {rank?.abbreviation ?? pilot.rankSlug}
        </span>

        <div className="flex items-center gap-1">
          {preferredMatch && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/60 text-[8px] font-bold uppercase text-emerald-200">
              ★ Affinity
            </span>
          )}
          {ownedCount !== undefined && (
            <span
              className={cn(
                'px-1.5 py-0.5 rounded border text-[9px] font-bold',
                ownedCount > 0
                  ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-500'
              )}
            >
              x{ownedCount}
            </span>
          )}
          {ownedCount === undefined && (
            <span className="text-[8px] uppercase tracking-wider text-slate-400">
              {theme.rarityLabel}
            </span>
          )}
        </div>
      </div>

      {/* Center Emblem + Identity */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="size-9 rounded border border-white/15 bg-slate-900/90 flex items-center justify-center shrink-0 overflow-hidden">
          {pilot.portraitAssetKey ? (
            <img
              src={pilot.portraitAssetKey}
              alt={pilot.name}
              className="size-full object-cover"
              draggable={false}
            />
          ) : (
            <span className={cn('text-xs font-black tracking-tight', theme.titleColor)}>
              {initials || 'PL'}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className={cn('text-xs font-bold truncate leading-tight', theme.titleColor)}>
            {pilot.name}
          </div>
          <div className="text-[9px] text-slate-400 truncate mt-0.5">
            {factionLabel || pilot.factionSlug} · {pilot.formationPlacementPref}
          </div>
        </div>
      </div>

      {/* Preferred Hull & Aux Strip */}
      <div className="flex flex-wrap items-center gap-1 text-[9px]">
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-700/80 text-slate-200 truncate max-w-full">
          <Award className="size-2.5 text-cyan-400 shrink-0" />
          <span className="truncate">
            {pilot.preferredUnitClass
              ? formatUnitClassName(pilot.preferredUnitClass)
              : 'Universal Hull'}
          </span>
        </span>
        {pilot.commandShipAuxCap > 0 && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-amber-200">
            <Anchor className="size-2.5" />+{pilot.commandShipAuxCap} Aux
          </span>
        )}
      </div>

      {/* Kit Pips + Slotted / Disabled State */}
      <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/[0.08] text-[9px] text-slate-400">
        <div className="flex items-center gap-1.5">
          <span title="Doctrines" className="inline-flex items-center gap-0.5 text-cyan-300">
            <Shield className="size-2.5" />
            {pilot.doctrineIds.length}
          </span>
          <span title="Skills" className="inline-flex items-center gap-0.5 text-emerald-300">
            <Zap className="size-2.5" />
            {pilot.skillIds.length}
          </span>
          <span title="Perks" className="inline-flex items-center gap-0.5 text-purple-300">
            <Sparkles className="size-2.5" />
            {pilot.perkIds.length}
          </span>
        </div>

        <div className="flex items-center gap-1 min-w-0">
          {slottedLabel && (
            <span className="px-1 py-0.25 rounded bg-cyan-500/15 border border-cyan-500/40 text-[8px] text-cyan-200 truncate">
              {slottedLabel}
            </span>
          )}
          {footerAction}
        </div>
      </div>

      {disabledReason && (
        <div className="text-[9px] text-rose-300 leading-tight border-t border-rose-500/20 pt-1">
          {disabledReason}
        </div>
      )}
    </div>
  );
};
