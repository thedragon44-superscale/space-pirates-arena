// src/components/common/fleetDock/SquadEmergencePanel.tsx
import React from 'react';
import { Award, Bot, Crown, Sparkles, Zap } from 'lucide-react';
import { formatUnitClassName } from '../../../utils/unitFormatting';
import {
  type evaluateSquadSynergy,
  resolveSquadDroneFallbackSummary,
} from '../../../utils/pilotFleetValidation';
import type { PlayerPilotCatalogResponse } from '../../../services/pilotFleetService';
import type { SPASquadComp, SPAUnitConfig } from '../../../services/spaService';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  FORMATION_DOT_COORDS,
  FORMATION_SLOTS,
  formatSnakeLabel,
  resolveDoctrineOption,
  resolveFormationOption,
} from './fleetDockUtils';

export interface SquadEmergencePanelProps {
  sq: SPASquadComp | undefined;
  squadUnits: string[];
  units: Record<string, SPAUnitConfig>;
  catalog: PlayerPilotCatalogResponse;
  synergy: ReturnType<typeof evaluateSquadSynergy>;
  sqTelemetry: { ehp: number; dps: number };
  maxEhp: number;
  maxDps: number;
}

export const SquadEmergencePanel: React.FC<SquadEmergencePanelProps> = ({
  sq,
  squadUnits,
  units,
  catalog,
  synergy,
  sqTelemetry,
  maxEhp,
  maxDps,
}) => {
  const behaviorLayers = synergy.layers.filter(
    (l) => l.layer !== 'base_loop' && l.summary && l.summary !== 'none'
  );
  const formationLayer = synergy.layers.find((l) => l.layer === 'formation');
  const formationOpt = resolveFormationOption(formationLayer?.summary, sq?.formation);
  const doctrineOpt = resolveDoctrineOption(
    behaviorLayers.filter((l) => l.layer !== 'formation').map((l) => l.summary),
    sq?.doctrine
  );
  const formationDots = FORMATION_DOT_COORDS[formationOpt.value];
  const ehpPct = Math.min(100, Math.round((sqTelemetry.ehp / maxEhp) * 100));
  const dpsPct = Math.min(100, Math.round((sqTelemetry.dps / maxDps) * 100));
  const auxTotalCount = synergy.auxSummaries.reduce((acc, ax) => acc + ax.count, 0);

  return (
    <div
      data-ui-id="fleet.emergence_panel"
      className="w-full sm:w-[var(--spa-layout-fleet-dock-side-w,220px)] shrink-0 flex flex-col justify-between gap-1.5 border-t sm:border-t-0 sm:border-l border-white/10 pt-1.5 sm:pt-0 sm:pl-2.5"
    >
      {squadUnits.length === 0 ? (
        <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-slate-600">
          No hulls docked
        </div>
      ) : (
        <>
          {/* 1. Chain-of-Command LED + Squad Leader */}
          <Tooltip>
            <TooltipTrigger
              render={<div className="flex flex-col gap-1 cursor-default min-w-0" />}
            >
              <div className="flex items-center justify-between gap-1.5 text-[8.5px] font-mono leading-none">
                <span className="uppercase text-slate-400 shrink-0">
                  CHAIN{' '}
                  <strong
                    className={cn(
                      'spa-tabular',
                      synergy.fullChainOfCommand ? 'text-emerald-300' : 'text-slate-200'
                    )}
                  >
                    {synergy.presentChainTiers.size}/5
                  </strong>
                </span>
                <span
                  className={cn(
                    'truncate text-right',
                    synergy.leaderName ? 'text-amber-200/95' : 'text-slate-500'
                  )}
                >
                  {synergy.leaderName || 'Unled Drones'}
                </span>
              </div>
              <div className="flex items-center gap-[2px]">
                {FORMATION_SLOTS.map((pipIdx) => {
                  const lit = pipIdx < synergy.presentChainTiers.size;
                  return (
                    <span
                      key={pipIdx}
                      className={cn(
                        'h-1.5 flex-1 rounded-[1px]',
                        lit
                          ? synergy.fullChainOfCommand
                            ? 'bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.75)]'
                            : 'bg-amber-400'
                          : 'bg-slate-800/90'
                      )}
                    />
                  );
                })}
              </div>
            </TooltipTrigger>
            <TooltipContent side="left" className="w-56 font-sans text-[11px]">
              <div className="font-semibold text-white mb-0.5">
                Chain of Command ({synergy.presentChainTiers.size}/5)
              </div>
              {synergy.leaderName ? (
                <div className="text-amber-200 text-[10.5px]">
                  Lead: {synergy.leaderName} · {formatSnakeLabel(synergy.leaderPlacementPref)}
                </div>
              ) : (
                <div className="text-slate-400 text-[10.5px]">Unled Drone Squad</div>
              )}
              {synergy.fullChainOfCommand && (
                <div className="text-emerald-300 text-[10px] mt-0.5">
                  Full 5/5 Chain of Command Active
                </div>
              )}
            </TooltipContent>
          </Tooltip>

          {/* 2. Emergent Formation + Doctrine Readout */}
          <Tooltip>
            <TooltipTrigger
              render={
                <div className="h-6 px-1.5 rounded bg-slate-950/75 border border-slate-800/90 flex items-center justify-between gap-1.5 cursor-default min-w-0" />
              }
            >
              <div className="flex items-center gap-1 min-w-0">
                <svg viewBox="0 0 28 16" className="w-6 h-3.5 shrink-0" aria-hidden="true">
                  {formationDots.map(([cx, cy], idx) => (
                    <circle
                      key={idx}
                      cx={cx}
                      cy={cy}
                      r={idx === 0 ? 1.8 : 1.4}
                      fill={
                        idx < squadUnits.length
                          ? formationOpt.dotColor
                          : 'rgba(148,163,184,0.28)'
                      }
                    />
                  ))}
                </svg>
                <span className="font-mono text-[8.5px] text-slate-200 truncate">
                  {formationOpt.label}
                </span>
              </div>
              <div className="flex items-center gap-1 min-w-0 max-w-[54%]">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full border border-black/80 shrink-0"
                  style={{ backgroundColor: doctrineOpt.dotColor }}
                />
                <span className="font-mono text-[8.5px] text-cyan-200/90 truncate">
                  {doctrineOpt.label}
                </span>
              </div>
            </TooltipTrigger>
            <TooltipContent side="left" className="w-60 font-sans text-[11px] p-2">
              <div className="font-mono text-[9.5px] uppercase text-slate-400 mb-1">
                Tactical Behavior Stack
              </div>
              {behaviorLayers.length > 0 ? (
                <div className="flex flex-col gap-1">
                  {behaviorLayers.map((l) => (
                    <div key={l.layer} className="leading-snug">
                      <span className="text-slate-400">{l.label}: </span>
                      <span
                        className={l.active ? 'text-cyan-200 font-medium' : 'text-slate-300'}
                      >
                        {formatSnakeLabel(l.summary)}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {' '}
                        ({l.active ? l.officerName : 'Drone'})
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-slate-300">
                  {formationOpt.label} · {doctrineOpt.label}
                </div>
              )}
            </TooltipContent>
          </Tooltip>

          {/* 3. Squad EHP & DPS Bars + Numeric Readouts */}
          <Tooltip>
            <TooltipTrigger
              render={<div className="flex flex-col gap-1 cursor-default min-w-0" />}
            >
              <div className="flex items-center gap-1.5">
                <span className="w-6 text-[8px] font-mono font-bold text-emerald-300/90 leading-none shrink-0">
                  EHP
                </span>
                <div className="flex-1 h-1.5 bg-slate-900/90 rounded-[1px] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-sky-400 to-emerald-400"
                    style={{ width: `${ehpPct}%` }}
                  />
                </div>
                <span className="w-11 text-right text-[8.5px] font-mono font-bold spa-tabular text-emerald-200 leading-none shrink-0">
                  {sqTelemetry.ehp.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-6 text-[8px] font-mono font-bold text-orange-300/90 leading-none shrink-0">
                  DPS
                </span>
                <div className="flex-1 h-1.5 bg-slate-900/90 rounded-[1px] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-orange-400"
                    style={{ width: `${dpsPct}%` }}
                  />
                </div>
                <span className="w-11 text-right text-[8.5px] font-mono font-bold spa-tabular text-orange-200 leading-none shrink-0">
                  {sqTelemetry.dps.toLocaleString()}/s
                </span>
              </div>
            </TooltipTrigger>
            <TooltipContent side="left" className="font-mono text-[10px]">
              <div>EHP: {sqTelemetry.ehp.toLocaleString()}</div>
              <div>DPS: {sqTelemetry.dps.toLocaleString()}/s</div>
            </TooltipContent>
          </Tooltip>

          {/* 4. 3×2 Emergence Telemetry Chips (Icon + Tag + Count) */}
          <div className="grid grid-cols-3 gap-1 shrink-0">
            {/* Affinity */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    className={cn(
                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                      synergy.activeAffinityEffects.length > 0
                        ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200'
                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                    )}
                  />
                }
              >
                <span className="inline-flex items-center gap-0.5">
                  <Award className="size-2.5 shrink-0" />
                  <span>AFF</span>
                </span>
                <span className="font-bold">{synergy.activeAffinityEffects.length}</span>
              </TooltipTrigger>
              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                <div className="font-semibold text-emerald-200 mb-0.5">
                  Hull Affinities ({synergy.activeAffinityEffects.length})
                </div>
                {synergy.activeAffinityEffects.length > 0 ? (
                  synergy.activeAffinityEffects.map((ef, i) => (
                    <div key={i} className="text-[10.5px] text-slate-200">
                      <strong>{ef.perkName}</strong> ({ef.sourceName}): {ef.statSummary}
                    </div>
                  ))
                ) : (
                  <div className="text-slate-400">No active affinity perks</div>
                )}
              </TooltipContent>
            </Tooltip>

            {/* Squad Auras */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    className={cn(
                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                      synergy.activeSquadAuras.length > 0
                        ? 'border-cyan-500/60 bg-cyan-950/60 text-cyan-200'
                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                    )}
                  />
                }
              >
                <span className="inline-flex items-center gap-0.5">
                  <Crown className="size-2.5 shrink-0" />
                  <span>AUR</span>
                </span>
                <span className="font-bold">{synergy.activeSquadAuras.length}</span>
              </TooltipTrigger>
              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                <div className="font-semibold text-cyan-200 mb-0.5">
                  Squad Auras ({synergy.activeSquadAuras.length})
                </div>
                {synergy.activeSquadAuras.length > 0 ? (
                  synergy.activeSquadAuras.map((ef, i) => (
                    <div key={i} className="text-[10.5px] text-slate-200">
                      <strong>{ef.perkName}</strong> ({ef.sourceName}): {ef.statSummary}
                    </div>
                  ))
                ) : (
                  <div className="text-slate-400">No active squad auras</div>
                )}
              </TooltipContent>
            </Tooltip>

            {/* Chain Perks */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    className={cn(
                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                      synergy.activeChainPerks.length > 0
                        ? 'border-amber-400/70 bg-amber-950/60 text-amber-200'
                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                    )}
                  />
                }
              >
                <span className="inline-flex items-center gap-0.5">
                  <Sparkles className="size-2.5 shrink-0" />
                  <span>CHN</span>
                </span>
                <span className="font-bold">{synergy.activeChainPerks.length}</span>
              </TooltipTrigger>
              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                <div className="font-semibold text-amber-200 mb-0.5">
                  Chain Perks ({synergy.activeChainPerks.length})
                </div>
                {synergy.activeChainPerks.length > 0 ? (
                  synergy.activeChainPerks.map((ef, i) => (
                    <div key={i} className="text-[10.5px] text-slate-200">
                      5/5 {ef.statSummary}
                    </div>
                  ))
                ) : (
                  <div className="text-slate-400">Requires 5/5 Chain of Command</div>
                )}
              </TooltipContent>
            </Tooltip>

            {/* Active Skills */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    className={cn(
                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                      synergy.activeSkills.length > 0
                        ? 'border-indigo-400/60 bg-indigo-950/60 text-indigo-200'
                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                    )}
                  />
                }
              >
                <span className="inline-flex items-center gap-0.5">
                  <Zap className="size-2.5 shrink-0" />
                  <span>SKL</span>
                </span>
                <span className="font-bold">{synergy.activeSkills.length}</span>
              </TooltipTrigger>
              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                <div className="font-semibold text-indigo-200 mb-0.5">
                  Active Skills ({synergy.activeSkills.length})
                </div>
                {synergy.activeSkills.length > 0 ? (
                  synergy.activeSkills.map((sk, i) => (
                    <div key={i} className="text-[10.5px] text-slate-200">
                      {sk.skillName} ({Math.round(sk.cooldownSec)}s)
                    </div>
                  ))
                ) : (
                  <div className="text-slate-400">No active pilot skills</div>
                )}
              </TooltipContent>
            </Tooltip>

            {/* Drones */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    className={cn(
                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                      synergy.droneCount > 0
                        ? 'border-slate-600 bg-slate-900/80 text-slate-200'
                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                    )}
                  />
                }
              >
                <span className="inline-flex items-center gap-0.5">
                  <Bot className="size-2.5 shrink-0" />
                  <span>DRN</span>
                </span>
                <span className="font-bold">{synergy.droneCount}</span>
              </TooltipTrigger>
              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                <div className="font-semibold text-slate-200 mb-0.5">
                  Unpiloted Drones ({synergy.droneCount})
                </div>
                <div className="text-[10.5px] text-slate-300">
                  {synergy.droneCount === 0
                    ? 'All hulls piloted'
                    : synergy.slottedCount > 0
                    ? 'Drones follow squad officer AI'
                    : resolveSquadDroneFallbackSummary(squadUnits, sq?.pilotIds, units, catalog)}
                </div>
              </TooltipContent>
            </Tooltip>

            {/* Auxiliary Craft */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    className={cn(
                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                      auxTotalCount > 0
                        ? 'border-amber-500/60 bg-amber-950/50 text-amber-200'
                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                    )}
                  />
                }
              >
                <span>AUX</span>
                <span className="font-bold">×{auxTotalCount}</span>
              </TooltipTrigger>
              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                <div className="font-semibold text-amber-200 mb-0.5">
                  Auxiliary Craft (×{auxTotalCount})
                </div>
                {synergy.auxSummaries.length > 0 ? (
                  synergy.auxSummaries.map((ax, i) => (
                    <div key={i} className="text-[10.5px] text-slate-200">
                      {ax.count}× {formatUnitClassName(ax.unitClass)}
                    </div>
                  ))
                ) : (
                  <div className="text-slate-400">No command ship auxiliaries</div>
                )}
              </TooltipContent>
            </Tooltip>
          </div>
        </>
      )}
    </div>
  );
};
