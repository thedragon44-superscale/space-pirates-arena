// src/components/campaign/MissionUnlockCard.tsx
// Post-Victory Unlock Celebration Card revealing newly unlocked unit classes & Next Mission CTA.
import React from 'react';
import { ArrowRight, Check, Crown, Shield } from 'lucide-react';
import { useHideGlobalNav } from '../../config/shellStore';
import {
  CampaignMission,
  CompleteMissionResult,
} from '../../services/campaignService';
import { SPAConfigSnapshot } from '../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';

export interface MissionUnlockCardProps {
  mission: CampaignMission;
  nextMission: CampaignMission | null;
  result: CompleteMissionResult | null;
  config: SPAConfigSnapshot;
  onNextMission: () => void;
  onReturnToSelect: () => void;
}

export const MissionUnlockCard: React.FC<MissionUnlockCardProps> = ({
  mission,
  nextMission,
  result,
  config,
  onNextMission,
  onReturnToSelect,
}) => {
  useHideGlobalNav(true);

  const missionCode = String(mission.missionOrder).padStart(2, '0');
  const nextMissionCode = nextMission
    ? String(nextMission.missionOrder).padStart(2, '0')
    : '';
  const newlyUnlocked = Array.isArray(result?.newlyUnlockedClasses)
    ? result.newlyUnlockedClasses
    : [];

  const unlockedList =
    newlyUnlocked.length > 0
      ? newlyUnlocked
      : Array.isArray(mission.rewardUnitClassIds)
        ? mission.rewardUnitClassIds
        : [];

  const wasAlreadyUnlocked = Boolean(
    result && result.alreadyCompleted && newlyUnlocked.length === 0
  );

  return (
    <div className="fixed inset-0 z-[70] bg-[rgba(3,5,10,0.88)] flex items-center justify-center p-4 select-none overflow-y-auto">
      <TacticalFrame
        variant="bulkhead"
        chamfer="lg"
        accent="amber"
        microgrid
        className="w-full max-w-2xl shadow-[0_24px_64px_rgba(0,0,0,0.9)]"
        contentClassName="p-6 sm:p-8 gap-6"
      >
        {/* Victory Banner */}
        <div className="text-center border-b border-[var(--spa-border-dim)] pb-5">
          <span className="h-6 px-3 inline-flex items-center gap-1.5 spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[10px] font-bold uppercase tracking-[0.2em]">
            <Check className="size-3" />
            <span>OP-{missionCode} Cleared</span>
          </span>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wider text-[var(--spa-text-primary)] mt-2.5">
            {mission.title}
          </h2>
          {result?.score && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5 text-xs">
              <TelemetryWell compact contentClassName="px-2.5 py-1 flex items-center gap-1.5">
                <span className="text-[9px] uppercase text-[var(--spa-text-muted)]">Time</span>
                <strong className="text-[var(--spa-cyan)]">
                  {Math.floor(result.score.elapsedSec / 60)}:
                  {String(result.score.elapsedSec % 60).padStart(2, '0')}
                </strong>
              </TelemetryWell>
              <TelemetryWell compact contentClassName="px-2.5 py-1 flex items-center gap-1.5">
                <span className="text-[9px] uppercase text-[var(--spa-text-muted)]">K / L</span>
                <strong className="text-[var(--spa-emerald)]">
                  {result.score.kills} / {result.score.losses}
                </strong>
              </TelemetryWell>
              <TelemetryWell compact contentClassName="px-2.5 py-1 flex items-center gap-1.5">
                <span className="text-[9px] uppercase text-[var(--spa-text-muted)]">Harvested</span>
                <strong className="text-[var(--spa-amber-hot)]">
                  ${result.score.totalHarvested.toLocaleString()}
                </strong>
              </TelemetryWell>
            </div>
          )}
        </div>

        {/* Reward Unlocks (Prominent Unit Sprite Cartridge Bays) */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
              <Crown className="size-4" />
              {wasAlreadyUnlocked
                ? 'Mission Reward Blueprints (Owned)'
                : 'New Fleet Hulls Unlocked!'}
            </span>
            <span className="text-[10px] font-mono uppercase text-[var(--spa-text-muted)]">
              Saved to PostgreSQL Roster
            </span>
          </div>

          {unlockedList.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {unlockedList.map((cls) => {
                const u = config.units[cls];
                const sprite = getUnitSpriteUrl(cls);
                return (
                  <TelemetryWell
                    key={cls}
                    tone="amber"
                    contentClassName="p-3.5 flex items-center gap-3.5"
                  >
                    <div className="relative size-14 spa-chamfer-sm bg-[#080d18] border border-[var(--spa-border-amber)] flex items-center justify-center shrink-0">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 left-0 w-1.5 h-1.5 border-t border-l border-[var(--spa-cyan)] opacity-75"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-0 right-0 w-1.5 h-1.5 border-b border-r border-[var(--spa-cyan)] opacity-75"
                      />
                      {sprite ? (
                        <img
                          src={sprite}
                          alt={cls}
                          className="size-11 object-contain"
                          draggable={false}
                        />
                      ) : (
                        <Shield className="size-6 text-[var(--spa-amber-hot)]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-base font-extrabold uppercase tracking-wide text-[var(--spa-text-primary)] truncate">
                        {u?.displayName || formatUnitClassName(cls)}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--spa-amber-hot)] spa-tabular">
                        {u ? `${u.weightClass}W · ${u.roleTag} · $${u.resourceCost}` : cls}
                      </div>
                      {u && (
                        <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] mt-0.5 spa-tabular">
                          SHD {Math.round(u.shieldBase)} · HULL {Math.round(u.hullBase)} · SPD{' '}
                          {u.speed}
                        </div>
                      )}
                    </div>
                  </TelemetryWell>
                );
              })}
            </div>
          ) : (
            <TelemetryWell contentClassName="p-4 text-xs text-[var(--spa-text-secondary)] text-center">
              All Open Beta hull schematics acquired.
            </TelemetryWell>
          )}
        </div>

        {/* Next Mission / Return Actions */}
        <div className="pt-2 border-t border-[var(--spa-border-dim)] flex flex-wrap items-center justify-between gap-3">
          <ChamferButton
            type="button"
            variant="ghost"
            size="md"
            onClick={onReturnToSelect}
            className="bg-[var(--spa-border-dim)]"
          >
            Campaign Map
          </ChamferButton>

          {nextMission ? (
            <ChamferButton
              type="button"
              variant="primary"
              size="md"
              onClick={onNextMission}
            >
              <span>
                Next: OP-{nextMissionCode} · {nextMission.title}
              </span>
              <ArrowRight className="size-4" />
            </ChamferButton>
          ) : (
            <ChamferButton
              type="button"
              variant="primary"
              size="md"
              onClick={onReturnToSelect}
            >
              <Crown className="size-4" />
              <span>Open Beta Campaign Complete!</span>
            </ChamferButton>
          )}
        </div>
      </TacticalFrame>
    </div>
  );
};
