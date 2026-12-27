// src/components/common/fleetDock/FlagshipPilotBay.tsx
// Dedicated Grand Admiral (Player-Controlled Flagship Pilot) bay rendered inside FleetDockCard.
import React from 'react';
import { AlertTriangle, Crown, GitBranch, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ChamferButton, getUnitDisplayRotationDeg } from '@/components/ui/tactical';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useSkinnedUnitThumbnail } from '../../../renderer/webgl2/shipThumbnailBaker';
import type { SPAUnitConfig } from '../../../services/spaService';
import {
  fleetSlotKey,
  formatPerkStatSummary,
} from '../../../utils/pilotFleetValidation';
import { formatUnitClassName, getUnitSpriteUrl } from '../../../utils/unitFormatting';
import { buildUnitModifierRegistryMap } from '../../../utils/unitStatModifiers';
import { PilotCardThumbnail } from '../PilotCardThumbnail';
import { RankSymbolIcon } from '../RankSymbolIcon';
import type { FleetDockPilotContext, PilotLookups } from './fleetDockTypes';
import {
  BAY_CARD_CLIP,
  BLUEPRINT_GRID_STYLE,
  formatSnakeLabel,
} from './fleetDockUtils';

const FlagshipHullSticker: React.FC<{
  kitWireId?: number;
  hasOverride: boolean;
}> = React.memo(({ kitWireId, hasOverride }) => {
  const skinnedSrc = useSkinnedUnitThumbnail('flagship', kitWireId);
  const fallbackSrc = getUnitSpriteUrl('flagship');
  const src = skinnedSrc || fallbackSrc;
  if (!src) return null;
  const rotDeg = getUnitDisplayRotationDeg('flagship');
  const filter = hasOverride
    ? 'drop-shadow(0 0 1.5px rgba(165,243,252,0.98)) drop-shadow(0 0 4px rgba(0,229,255,0.9)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))'
    : 'drop-shadow(0 0 1.5px rgba(253,230,138,0.95)) drop-shadow(0 0 4px rgba(245,158,11,0.85)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))';
  return (
    <img
      src={src}
      alt="Flagship"
      draggable={false}
      style={{ transform: `rotate(${rotDeg}deg)`, filter }}
      className="w-full h-full object-contain pointer-events-none"
    />
  );
});
FlagshipHullSticker.displayName = 'FlagshipHullSticker';

export interface FlagshipPilotBayProps {
  units: Record<string, SPAUnitConfig>;
  pilotDock: FleetDockPilotContext;
  pilotLookups: PilotLookups;
  overrideCosmeticKitWireId: number;
  readOnly: boolean;
}

export const FlagshipPilotBay: React.FC<FlagshipPilotBayProps> = React.memo(
  ({ units, pilotDock, pilotLookups, overrideCosmeticKitWireId, readOnly }) => {
    const flagshipPilotId = pilotDock.flagshipPilotId ?? 0;
    const pilot = flagshipPilotId > 0 ? pilotLookups.pilotsById.get(flagshipPilotId) : undefined;
    const rank = pilot ? pilotLookups.ranksBySlug.get(pilot.rankSlug) : undefined;
    const faction = pilot ? pilotLookups.factionsByKey.get(pilot.factionSlug) : undefined;
    const slotKey = fleetSlotKey(0, 0, 0);
    const slotErr = pilotDock.slotErrors.get(slotKey);
    const hasError = Boolean(slotErr);

    const flagshipCfg = units['flagship'];
    const registryMap = buildUnitModifierRegistryMap(pilotDock.catalog.unitModifierRegistry);
    const pilotPerks =
      pilot && Array.isArray(pilot.perkIds)
        ? pilot.perkIds
            .map((id) => pilotLookups.perksById.get(id))
            .filter((p): p is NonNullable<typeof p> => Boolean(p && p.isEnabled))
        : [];
    const resolvedFactionName =
      faction?.name || (pilot ? formatSnakeLabel(pilot.factionSlug) : '');

    const canClickBay = !readOnly && Boolean(pilotDock.onOpenFlagshipEnlistment);

    return (
      <div
        className={cn(
          'relative z-10 flex items-center gap-3 pl-3 pr-2.5 py-2 border spa-snap',
          hasError
            ? 'border-rose-400 bg-rose-950/65 shadow-[0_0_16px_rgba(244,63,94,0.45)]'
            : pilot
            ? 'border-[var(--spa-border-amber)] bg-[linear-gradient(90deg,rgba(28,16,8,0.82)_0%,rgba(10,14,26,0.82)_58%,rgba(8,12,22,0.86)_100%)]'
            : 'border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.78)]'
        )}
      >
        {/* Left-Edge Sovereign Accent Bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
          style={{
            background: hasError
              ? '#fb7185'
              : 'linear-gradient(180deg, #f43f5e 0%, #fbbf24 55%, #f59e0b 100%)',
          }}
        />

        {/* Compact 2:3 Grand Admiral Card Bay */}
        <div className="relative w-[68px] sm:w-[74px] aspect-[2/3] shrink-0">
          {pilot ? (
            <div className="group/fbay relative w-full h-full">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <div
                      role={canClickBay ? 'button' : undefined}
                      tabIndex={canClickBay ? 0 : undefined}
                      onClick={canClickBay ? pilotDock.onOpenFlagshipEnlistment : undefined}
                      onKeyDown={
                        canClickBay
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                pilotDock.onOpenFlagshipEnlistment?.();
                              }
                            }
                          : undefined
                      }
                      aria-label={
                        canClickBay
                          ? `Swap Grand Admiral ${pilot.name} in Flagship Pilot Bay`
                          : `Grand Admiral ${pilot.name} in Flagship Pilot Bay`
                      }
                      className={cn(
                        'w-full h-full transition-transform duration-150',
                        canClickBay
                          ? 'cursor-pointer hover:-translate-y-0.5 hover:brightness-110'
                          : 'cursor-default'
                      )}
                    />
                  }
                >
                  <PilotCardThumbnail
                    pilot={pilot}
                    rank={rank}
                    faction={faction}
                    hasError={hasError}
                    chamfered
                  >
                    {hasError && (
                      <span
                        aria-label="Flagship slot validation error"
                        className="pointer-events-none absolute top-[26px] left-[3px] z-20 px-1 py-0.5 rounded-sm bg-rose-950/95 border border-rose-400/90 inline-flex items-center gap-0.5 text-[6.5px] font-mono font-bold uppercase text-rose-200 shadow"
                      >
                        <AlertTriangle className="size-2 shrink-0" />
                        <span>ERR</span>
                      </span>
                    )}

                    {/* Bottom-Right Floating Flagship Hull Sticker */}
                    <div className="pointer-events-none absolute right-[2px] bottom-[2px] z-20 size-[34px] flex items-center justify-center">
                      <FlagshipHullSticker
                        kitWireId={pilot.cosmeticKitWireId}
                        hasOverride={overrideCosmeticKitWireId > 0}
                      />
                    </div>
                  </PilotCardThumbnail>
                </TooltipTrigger>

                <TooltipContent side="top" className="w-64 font-sans text-xs p-2.5">
                  {slotErr && (
                    <div className="mb-1.5 px-1.5 py-1 rounded bg-rose-950/90 border border-rose-400/70 text-[10px] font-mono text-rose-200">
                      {slotErr}
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate flex items-center gap-1">
                          <Crown className="size-3 text-amber-300 shrink-0" />
                          <span className="truncate">{pilot.name}</span>
                        </div>
                        {pilot.callsign && (
                          <div className="font-mono text-[9.5px] uppercase tracking-wider text-rose-300 truncate">
                            {pilot.callsign}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <RankSymbolIcon
                          symbolKey={rank?.symbolKey}
                          rankSlug={pilot.rankSlug}
                          primaryColor={rank?.accentColor || '#f43f5e'}
                          secondaryColor={rank?.accentColorSecondary || '#fbbf24'}
                          size={15}
                        />
                        <span className="font-mono text-[10px] text-amber-200">
                          {rank?.displayName ?? 'Grand Admiral'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1 text-[10.5px] text-slate-300">
                      <span>{resolvedFactionName}</span>
                      <span className="font-mono text-[9.5px] uppercase text-amber-300">
                        {flagshipCfg?.displayName || formatUnitClassName('flagship')}
                      </span>
                    </div>

                    {pilotPerks.length > 0 && (
                      <div className="border-t border-white/10 pt-1 flex flex-col gap-0.5 text-[10px] text-purple-200">
                        {pilotPerks.map((pk) => (
                          <div key={pk.perkId} className="truncate">
                            <span className="font-mono text-[9px] text-amber-300 mr-1">
                              {pk.displayName}:
                            </span>
                            {formatPerkStatSummary(pk, registryMap)}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="border-t border-white/10 pt-1 text-[9.5px] text-slate-400">
                      Displays in your Arena seat portrait · Applies Flagship perks &amp; fleet cosmetic override.
                    </div>
                  </div>
                </TooltipContent>
              </Tooltip>

              {!readOnly && (pilotDock.onInspectPilot || pilotDock.onClearFlagshipPilot) && (
                <div className="absolute top-[25px] right-[3px] z-30 flex flex-col gap-0.5 opacity-0 group-hover/fbay:opacity-100 focus-within:opacity-100 transition-opacity">
                  {pilotDock.onInspectPilot && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        pilotDock.onInspectPilot?.(pilot.pilotId);
                      }}
                      aria-label={`Inspect ${pilot.name}`}
                      className="size-4 rounded bg-slate-950/95 border border-amber-400/75 flex items-center justify-center text-amber-300 hover:bg-amber-500 hover:text-slate-950 cursor-pointer shadow"
                    >
                      <GitBranch className="size-2.5" />
                    </button>
                  )}
                  {pilotDock.onClearFlagshipPilot && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        pilotDock.onClearFlagshipPilot?.();
                      }}
                      aria-label={`Unassign Grand Admiral ${pilot.name}`}
                      className="size-4 rounded bg-slate-950/95 border border-rose-500/75 flex items-center justify-center text-rose-300 hover:bg-rose-500 hover:text-white cursor-pointer shadow"
                    >
                      <X className="size-2.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Empty Flagship Grand Admiral Blueprint Bay */
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    disabled={!canClickBay}
                    onClick={canClickBay ? pilotDock.onOpenFlagshipEnlistment : undefined}
                    aria-label={
                      canClickBay
                        ? 'Enlist Grand Admiral for Flagship Pilot Bay'
                        : 'No Grand Admiral assigned to Flagship Pilot Bay'
                    }
                    style={{
                      ...BLUEPRINT_GRID_STYLE,
                      clipPath: BAY_CARD_CLIP,
                    }}
                    className={cn(
                      'relative w-full h-full border border-dashed flex flex-col items-center justify-center gap-1 px-1 transition',
                      canClickBay
                        ? 'border-amber-400/65 text-amber-300 hover:border-amber-300 hover:bg-amber-950/25 cursor-pointer'
                        : 'border-slate-700/80 text-slate-500 cursor-default'
                    )}
                  />
                }
              >
                <span className="pointer-events-none absolute top-1 left-1.5 font-mono text-[6.5px] font-bold uppercase tracking-wider text-amber-300/90">
                  GADM
                </span>
                <Crown className="size-4 opacity-85" />
                <div className="size-7 flex items-center justify-center opacity-75">
                  <FlagshipHullSticker hasOverride={false} />
                </div>
                <span className="font-mono text-[6.5px] uppercase tracking-wider opacity-85">
                  {canClickBay ? 'Enlist' : 'Empty'}
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" className="w-60 font-sans text-[11px] p-2.5">
                {canClickBay
                  ? 'Click to assign a Grand Admiral to pilot your player-controlled Flagship.'
                  : 'No Grand Admiral assigned to this loadout (assign in Barracks).'}
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* Center Info & Emergent Flagship Perks */}
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <Crown className="size-3.5 text-[var(--spa-amber-hot)] shrink-0" />
            <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--spa-amber-hot)] truncate">
              Grand Admiral · Flagship Pilot
            </span>
            {pilot && (
              <Badge
                variant="outline"
                className="rounded-none h-4 px-1.5 font-mono text-[8.5px] border-rose-400/60 bg-rose-500/15 text-rose-200"
              >
                {rank?.abbreviation ?? 'GADM'} · {pilotPerks.length}/3 Perks
              </Badge>
            )}
            {overrideCosmeticKitWireId > 0 && (
              <Badge
                variant="outline"
                className="rounded-none h-4 px-1.5 font-mono text-[8.5px] border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]"
              >
                <Sparkles className="size-2.5 mr-0.5" />
                FLEET KIT OVERRIDE
              </Badge>
            )}
          </div>

          {hasError ? (
            <div className="text-[10px] font-mono text-rose-200 font-semibold flex items-center gap-1">
              <AlertTriangle className="size-3 shrink-0 text-rose-300" />
              <span className="truncate">{slotErr}</span>
            </div>
          ) : pilot ? (
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-baseline gap-1.5 text-[11px] min-w-0">
                <span className="font-sans font-bold text-[var(--spa-text-primary)] truncate">
                  {pilot.name}
                </span>
                {pilot.callsign && (
                  <span className="font-mono text-[9.5px] uppercase text-rose-300/90 truncate">
                    &ldquo;{pilot.callsign}&rdquo;
                  </span>
                )}
                <span className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                  · {resolvedFactionName} · Active Seat Portrait
                </span>
              </div>

              {pilotPerks.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {pilotPerks.slice(0, 3).map((pk) => (
                    <Tooltip key={pk.perkId}>
                      <TooltipTrigger
                        render={
                          <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm border border-amber-400/40 bg-amber-950/45 font-mono text-[8.5px] text-amber-100 max-w-[180px] truncate cursor-default" />
                        }
                      >
                        {pk.displayName}
                      </TooltipTrigger>
                      <TooltipContent side="top" className="w-60 font-sans text-[11px] p-2">
                        <div className="font-semibold text-amber-200">{pk.displayName}</div>
                        <div className="text-slate-300 mt-0.5">
                          {formatPerkStatSummary(pk, registryMap)}
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  ))}
                </div>
              ) : (
                <div className="text-[9.5px] font-mono text-[var(--spa-text-muted)]">
                  Player-controlled Flagship pilot (zero AI doctrines; zero CoC cap impact).
                </div>
              )}
            </div>
          ) : (
            <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] leading-snug">
              Player-controlled Flagship bay — assign a Grand Admiral for Flagship perks, fleet cosmetic override, and Arena seat portrait.
            </div>
          )}
        </div>

        {/* Right-Side Controls (Editable Mode Only) */}
        {!readOnly && pilotDock.onOpenFlagshipEnlistment && (
          <div className="flex items-center gap-1 shrink-0">
            <ChamferButton
              type="button"
              size="xs"
              variant={pilot ? 'telemetry' : 'primary'}
              onClick={pilotDock.onOpenFlagshipEnlistment}
            >
              <Crown className="size-3" />
              <span>{pilot ? 'Swap' : 'Assign'}</span>
            </ChamferButton>
            {pilot && pilotDock.onClearFlagshipPilot && (
              <ChamferButton
                type="button"
                size="xs"
                variant="ghost"
                onClick={pilotDock.onClearFlagshipPilot}
                aria-label="Unassign Grand Admiral"
                title="Unassign Grand Admiral"
                className="w-6 px-0 text-[var(--spa-text-muted)] hover:text-[var(--spa-danger)]"
              >
                <X className="size-3.5" />
              </ChamferButton>
            )}
          </div>
        )}
      </div>
    );
  }
);
FlagshipPilotBay.displayName = 'FlagshipPilotBay';
