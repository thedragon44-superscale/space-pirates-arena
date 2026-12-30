// src/components/spacePiratesArena/seatRoster/SeatTooltipBodies.tsx
// Telemetry tooltip bodies for AI Soldiers and Fleet Commanders in ArenaSeatRosterCard.
import React from 'react';
import { Crown } from 'lucide-react';
import { RankSymbolIcon } from '@/components/common/RankSymbolIcon';
import type { PilotProfile, PilotRank } from '@/services/pilotAdminService';
import type { LoreNation, SPAAICommander, SPAUnitConfig } from '@/services/spaService';
import { summarizeFleetCommanderConfig } from '@/utils/pilotFleetValidation';

export interface SoldierTelemetryTooltipBodyProps {
  displayName: string;
  callsign?: string;
  subtitle: string;
  accentColor: string;
  bio?: string;
  commander: SPAAICommander | null;
  footerFallback?: string;
}

export const SoldierTelemetryTooltipBody: React.FC<SoldierTelemetryTooltipBodyProps> = ({
  displayName,
  callsign,
  subtitle,
  accentColor,
  bio,
  commander,
  footerFallback = 'Host Soldier persona',
}) => {
  const squadCount = commander
    ? (commander.squads || []).filter((s) => s.units.length >= 2).length
    : 0;
  const prof = commander?.deployProfile;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-xs font-bold uppercase text-white truncate">
          {displayName}
        </span>
        {callsign && (
          <span className="text-[9px] text-amber-300 shrink-0">
            &ldquo;{callsign}&rdquo;
          </span>
        )}
      </div>
      <div className="text-[9px] uppercase font-semibold" style={{ color: accentColor }}>
        {subtitle}
      </div>
      {bio && (
        <p className="text-[10px] font-sans text-slate-300 leading-snug line-clamp-3">
          {bio}
        </p>
      )}
      {prof ? (
        <div className="pt-1 mt-0.5 border-t border-white/10 flex items-center justify-between text-[9px] text-slate-400">
          <span>
            {squadCount} Squads · {prof.minHarvesters}–{prof.maxHarvesters} Harv
          </span>
          <span className="text-cyan-300 uppercase">{prof.openingDoctrine}</span>
        </div>
      ) : (
        <div className="pt-1 mt-0.5 border-t border-white/10 text-[9px] text-cyan-300">
          {footerFallback}
        </div>
      )}
    </div>
  );
};

export function FleetCommanderTooltipBody({
  pilot,
  rank,
  faction,
  stockFlagship,
  footer,
}: {
  pilot: PilotProfile;
  rank?: PilotRank;
  faction?: LoreNation;
  stockFlagship?: SPAUnitConfig | null;
  footer?: React.ReactNode;
}) {
  const summary = summarizeFleetCommanderConfig(pilot, stockFlagship);
  const ov = pilot.fleetCommanderConfig?.flagshipOverrides;
  const movesetParts: string[] = [];
  if (summary.isTuned) {
    if (ov?.canFire === false) {
      movesetParts.push('UNARMED');
    } else if (summary.projLabel) {
      movesetParts.push(summary.projLabel);
    }
    if (ov?.weaponDeliveryType && ov.weaponDeliveryType !== 'single') {
      movesetParts.push(summary.deliveryLabel);
    }
    if (ov?.weaponPayloadType && summary.payloadLabel) {
      movesetParts.push(summary.payloadLabel);
    }
    if (
      summary.dps != null &&
      (ov?.damagePerShot != null || ov?.maxCooldown != null || ov?.burstCount != null)
    ) {
      movesetParts.push(`${summary.dps} DPS`);
    }
    if (summary.thrustDeltaPct != null && summary.thrustDeltaPct !== 0) {
      movesetParts.push(`${summary.thrustDeltaPct > 0 ? '+' : ''}${summary.thrustDeltaPct}% THRUST`);
    }
    if (ov?.shieldPenetration != null && ov.shieldPenetration > 0) {
      movesetParts.push(`${Math.round(ov.shieldPenetration * 100)}% PEN`);
    }
  }
  const movesetLine =
    movesetParts.length > 0 ? movesetParts.join(' · ') : 'Stock Flagship Chassis';
  const prof = pilot.fleetCommanderConfig?.deployProfile;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
        <div className="min-w-0">
          <div className="font-display text-xs font-bold uppercase text-white truncate flex items-center gap-1">
            <Crown className="size-3 text-amber-300 shrink-0" />
            <span className="truncate">{pilot.name}</span>
          </div>
          {pilot.callsign && (
            <div className="text-[9px] uppercase text-amber-300 truncate">
              &ldquo;{pilot.callsign}&rdquo;
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <RankSymbolIcon
            symbolKey={rank?.symbolKey}
            rankSlug={pilot.rankSlug}
            primaryColor={pilot.cardFrameColor || rank?.accentColor || '#f59e0b'}
            secondaryColor={rank?.accentColorSecondary || '#fbbf24'}
            size={14}
          />
          <span className="text-[9.5px] text-amber-200">{rank?.abbreviation ?? 'FC'}</span>
        </div>
      </div>

      <div className="text-[9px] uppercase font-semibold text-amber-300">
        Fleet Commander
        {faction?.name ? ` · ${faction.name}` : ''}
      </div>

      <div className="flex flex-col gap-0.5 text-[9.5px] border-t border-white/10 pt-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[8.5px] uppercase text-slate-400">Flagship Moveset</span>
          {(pilot.cosmeticKitWireId ?? 0) > 0 && (
            <span className="px-1 py-[0.5px] border border-cyan-400/50 bg-cyan-500/15 text-[8px] text-cyan-200 uppercase">
              Fleet Livery
            </span>
          )}
        </div>
        <div className="text-amber-100 font-semibold truncate">{movesetLine}</div>
        <div className="flex items-center justify-between text-[9px] text-slate-400 pt-0.5">
          <span>{summary.squadCount}/8 AI Squads</span>
          {prof?.openingDoctrine && (
            <span className="text-cyan-300 uppercase">{prof.openingDoctrine}</span>
          )}
        </div>
      </div>

      {footer && <div className="pt-1 border-t border-white/10 text-[9px] text-cyan-300">{footer}</div>}
    </div>
  );
}
