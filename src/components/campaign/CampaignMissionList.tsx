// src/components/campaign/CampaignMissionList.tsx
import React from 'react';
import { ArrowRight, Check, Lock, Map as MapIcon, Shield, Star } from 'lucide-react';
import type { CampaignMission } from '../../services/campaignService';
import type { MapDefinition } from '../../services/mapService';
import type { PlayerPilotCatalogResponse } from '../../services/pilotFleetService';
import type { LoreAISnapshot, SPAConfigSnapshot } from '../../services/spaService';
import { formatUnitClassName } from '../../utils/unitFormatting';
import { ChamferButton, TacticalFrame, UnitSpriteShowcase } from '@/components/ui/tactical';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { UnitTelemetryTooltipBody } from '../common/FleetDockCard';

export interface CampaignMissionListProps {
  orderedMissions: CampaignMission[];
  completedMissionIds: Set<number>;
  isAdmin: boolean;
  arenaMaps: MapDefinition[];
  loreAI: LoreAISnapshot | null;
  pilotCatalog?: PlayerPilotCatalogResponse | null;
  config: SPAConfigSnapshot;
  onLaunchMission: (mission: CampaignMission) => void;
}

export const CampaignMissionList: React.FC<CampaignMissionListProps> = ({
  orderedMissions,
  completedMissionIds,
  isAdmin,
  arenaMaps,
  loreAI,
  pilotCatalog,
  config,
  onLaunchMission,
}) => {
  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-4">
      {orderedMissions.map((m) => {
        const completed = completedMissionIds.has(m.id);
        const prevMission = orderedMissions.find((x) => x.missionOrder === m.missionOrder - 1);
        const unlocked =
          isAdmin ||
          m.missionOrder === 1 ||
          !prevMission ||
          completedMissionIds.has(prevMission.id);
        const missionCode = String(m.missionOrder).padStart(2, '0');
        const prevMissionCode = String(Math.max(0, m.missionOrder - 1)).padStart(2, '0');
        const mapMeta = arenaMaps.find((mp) => mp.id === m.mapId) || null;
        const fcPilot = m.enemyCommanderId
          ? pilotCatalog?.pilots.find(
              (p) => p.pilotId === m.enemyCommanderId && p.isFleetCommander
            ) ?? null
          : null;
        const fcRank = fcPilot
          ? pilotCatalog?.ranks.find((r) => r.rankSlug === fcPilot.rankSlug)
          : undefined;
        const fcFaction = fcPilot
          ? pilotCatalog?.factions?.find((f) => f.nationKey === fcPilot.factionSlug)
          : undefined;
        const legacyCmd =
          !fcPilot && m.enemyCommanderId
            ? loreAI?.commanders.find((c) => c.commanderId === m.enemyCommanderId) || null
            : null;
        const enemyCmd = fcPilot
          ? {
              name: fcPilot.name,
              rankAbbr: fcRank?.abbreviation,
              navyAccentColor:
                fcPilot.cardFrameColor || fcRank?.accentColor || fcFaction?.accentColor || '#f59e0b',
            }
          : legacyCmd;
        const showcaseUnits = (
          m.rewardUnitClassIds.length > 0
            ? m.rewardUnitClassIds.slice(0, 2)
            : m.allowedUnitClassIds.slice(0, 2)
        ).map((unitType, idx) => ({
          unitType,
          facingDeg: idx === 0 ? -28 : -34,
          sizeClassName: idx === 0 ? 'w-14 h-14' : 'w-9 h-9',
          positionClassName: idx === 0 ? undefined : 'absolute -left-4 -bottom-1',
        }));

        return (
          <TacticalFrame
            key={m.id}
            variant="telemetry"
            chamfer="md"
            accent={unlocked ? (completed ? 'emerald' : 'cyan') : 'none'}
            factionColor={enemyCmd?.navyAccentColor}
            className={unlocked ? undefined : 'opacity-55'}
            contentClassName="p-5 pl-6"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-display text-[10px] font-bold uppercase tracking-[0.12em]">
                    OP-{missionCode}
                  </span>
                  {m.isDraft && (
                    <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-amber-500/20 border border-amber-400/60 text-amber-200 font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
                      [DRAFT]
                    </span>
                  )}
                  {completed && (
                    <span className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[10px] font-bold uppercase">
                      <Check className="size-2.5" />
                      <span>Completed</span>
                    </span>
                  )}
                  {!unlocked && (
                    <span className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm spa-surface-well text-[var(--spa-text-muted)] font-mono text-[10px]">
                      <Lock className="size-2.5" />
                      <span>Locked · Clear OP-{prevMissionCode}</span>
                    </span>
                  )}
                  {mapMeta && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[var(--spa-text-secondary)]">
                      <MapIcon className="size-3 text-[var(--spa-cyan)]" />
                      {mapMeta.name}
                    </span>
                  )}
                  {enemyCmd && (
                    <span className="text-[10px] font-mono text-[var(--spa-amber-hot)]">
                      vs {enemyCmd.rankAbbr ? `${enemyCmd.rankAbbr}. ` : ''}
                      {enemyCmd.name}
                    </span>
                  )}
                </div>

                <h3 className="font-display text-xl font-bold uppercase tracking-wide text-[var(--spa-text-primary)]">
                  {m.title}
                </h3>
                <p className="text-xs text-[var(--spa-text-secondary)] leading-relaxed mt-1 max-w-3xl">
                  {m.briefingText}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] font-mono">
                  <span className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm spa-surface-well text-[var(--spa-text-secondary)]">
                    <Shield className="size-3 text-[var(--spa-cyan)]" />
                    <span>Allowed Hulls: {m.allowedUnitClassIds.length}</span>
                  </span>
                  {m.rewardUnitClassIds.map((cls) => {
                    const unitCfg = config.units[cls];
                    const label = unitCfg?.displayName || formatUnitClassName(cls);

                    if (!unitCfg) {
                      return (
                        <span
                          key={cls}
                          className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[10px]"
                        >
                          <Star className="size-2.5" />
                          <span>Unlocks: {label}</span>
                        </span>
                      );
                    }

                    return (
                      <Tooltip key={cls}>
                        <TooltipTrigger
                          render={
                            <span className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[10px] cursor-default" />
                          }
                        >
                          <Star className="size-2.5" />
                          <span>Unlocks: {label}</span>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="w-56 p-2.5">
                          <UnitTelemetryTooltipBody unit={unitCfg} />
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              </div>

              <div className="shrink-0 flex items-center gap-4">
                {showcaseUnits.length > 0 && (
                  <UnitSpriteShowcase
                    mode="card"
                    units={showcaseUnits}
                    showRings
                    ringAccent={completed ? 'emerald' : 'cyan'}
                    className="hidden sm:flex w-16 h-14 shrink-0"
                  />
                )}
                <ChamferButton
                  type="button"
                  variant={completed ? 'telemetry' : 'primary'}
                  size="md"
                  disabled={!unlocked}
                  onClick={() => onLaunchMission(m)}
                >
                  <span>{completed ? 'Replay Mission' : 'Launch Mission'}</span>
                  <ArrowRight className="size-3.5" />
                </ChamferButton>
              </div>
            </div>
          </TacticalFrame>
        );
      })}
    </div>
  );
};
