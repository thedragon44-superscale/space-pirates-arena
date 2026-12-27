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
          {/* 1. Echelon Readiness Header (Fleet CoC + Echelon Perk Links + Squad Leader) */}
          <Tooltip>
            <TooltipTrigger
              render={<div className="flex flex-col gap-1 cursor-default min-w-0" />}
            >
              <div className="flex items-center justify-between gap-1.5 text-[8.5px] font-mono leading-none">
                <span
                  className={cn(
                    'uppercase font-bold shrink-0',
                    synergy.fullChainOfCommand ? 'text-emerald-300' : 'text-slate-400'
                  )}
                >
                  {synergy.fullChainOfCommand ? 'FLEET CoC: ON' : 'FLEET CoC: OFF'}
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
              {/* Echelon Link Indicators: Admiral Fleet Perk Link | Battalion Captain Link | Hull Gate */}
              <div className="flex items-center gap-1 text-[7.5px] font-mono leading-none">
                <span
                  className={cn(
                    'px-1 py-0.5 rounded-[2px] border truncate',
                    synergy.fleetPerkLinkActive
                      ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200'
                      : synergy.fleetAdmiralName
                      ? 'border-amber-500/60 bg-amber-950/50 text-amber-200'
                      : 'border-slate-800 bg-slate-950/60 text-slate-500'
                  )}
                >
                  {synergy.fleetPerkLinkActive
                    ? 'ADM LINK'
                    : synergy.fleetAdmiralName
                    ? 'NEED CDR'
                    : 'NO ADM'}
                </span>
                <span
                  className={cn(
                    'px-1 py-0.5 rounded-[2px] border truncate',
                    synergy.battalionPerkActive
                      ? 'border-cyan-500/70 bg-cyan-950/60 text-cyan-200'
                      : synergy.isAdmiralsOwnSquad
                      ? 'border-purple-500/50 bg-purple-950/40 text-purple-200'
                      : 'border-slate-800 bg-slate-950/60 text-slate-500'
                  )}
                >
                  {synergy.isAdmiralsOwnSquad
                    ? 'FLAG SQ'
                    : synergy.battalionPerkActive
                    ? 'BN CAPT'
                    : 'NO CAPT'}
                </span>
                {synergy.nonPreferredCount > 0 && (
                  <span className="px-1 py-0.5 rounded-[2px] border border-amber-500/60 bg-amber-950/50 text-amber-200 truncate">
                    {synergy.nonPreferredCount} OFF-HULL
                  </span>
                )}
              </div>
            </TooltipTrigger>
            <TooltipContent side="left" className="w-64 font-sans text-[11px] space-y-1">
              <div className="font-semibold text-white">Echelon Readiness</div>
              <div className="text-[10.5px] text-slate-200">
                <span className="text-slate-400">Macro: </span>
                {synergy.macroSourceLabel}
              </div>
              <div className="text-[10.5px] text-slate-200">
                <span className="text-slate-400">Tactical: </span>
                {synergy.tacticalSourceLabel}
              </div>
              <div className="text-[10.5px] text-slate-200">
                <span className="text-slate-400">Admiral Fleet Perks: </span>
                {synergy.fleetPerkLinkActive ? (
                  <span className="text-emerald-300">Active via Commander link</span>
                ) : synergy.fleetAdmiralName ? (
                  <span className="text-amber-300">
                    Slot a Commander in this squad to receive {synergy.fleetAdmiralName}&apos;s fleet perks
                  </span>
                ) : (
                  <span className="text-slate-400">No Admiral slotted in fleet</span>
                )}
              </div>
              <div className="text-[10.5px] text-slate-200">
                <span className="text-slate-400">Battalion Captain Perks: </span>
                {synergy.isAdmiralsOwnSquad ? (
                  <span className="text-purple-300">Detached Admiral flagship squad (Captain perks excluded)</span>
                ) : synergy.battalionPerkActive ? (
                  <span className="text-cyan-300">Active from {synergy.battalionCaptainName} (piloted units only)</span>
                ) : (
                  <span className="text-slate-400">No Captain slotted in Battalion {synergy.battalionIndex}</span>
                )}
              </div>
              <div className="text-[10.5px]">
                <span className="text-slate-400">Fleet Chain of Command: </span>
                {synergy.fullChainOfCommand ? (
                  <span className="text-emerald-300 font-medium">Active (Admiral + Captain)</span>
                ) : (
                  <span className="text-slate-400">Requires 1 Admiral + ≥1 Captain</span>
                )}
              </div>
              {synergy.nonPreferredCount > 0 && (
                <div className="text-[10px] text-amber-300 pt-0.5 border-t border-white/10">
                  {synergy.nonPreferredCount} pilot(s) in non-preferred hulls: Skills &amp; Perks inactive (Doctrines &amp; Rank remain active).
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
