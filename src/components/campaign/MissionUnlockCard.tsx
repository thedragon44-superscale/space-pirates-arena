// src/components/campaign/MissionUnlockCard.tsx
// Post-Victory Unlock Celebration Card revealing newly unlocked unit classes & Next Mission CTA.
import React from 'react';
import { ArrowRight, Check, Crown, Shield } from 'lucide-react';
import {
  CampaignMission,
  CompleteMissionResult,
} from '../../services/campaignService';
import { SPAConfigSnapshot } from '../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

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
  const unlockedList =
    result && result.newlyUnlockedClasses.length > 0
      ? result.newlyUnlockedClasses
      : mission.rewardUnitClassIds || [];

  const wasAlreadyUnlocked = Boolean(
    result && result.alreadyCompleted && result.newlyUnlockedClasses.length === 0
  );

  return (
    <div className="fixed inset-0 z-[70] bg-[#03060d]/88 flex items-center justify-center p-4 select-none overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#070c18] rounded-none border border-amber-400/55 p-6 sm:p-8 shadow-[0_0_64px_rgba(251,191,36,0.2)] flex flex-col gap-6 animate-menu-in">
        {/* Victory Banner */}
        <div className="text-center border-b border-white/[0.08] pb-5">
          <Badge
            variant="outline"
            className="h-6 px-3 bg-emerald-500/15 border-emerald-400/45 text-emerald-300 text-[10px] font-bold tracking-[0.2em]"
          >
            <Check className="size-3" />
            <span>Mission 0{mission.missionOrder} Cleared</span>
          </Badge>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wider text-white mt-2">
            {mission.title}
          </h2>
          {result?.score && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-xs font-mono text-slate-300 tabular-nums">
              <span>
                Time:{' '}
                <strong className="text-cyan-300">
                  {Math.floor(result.score.elapsedSec / 60)}:
                  {String(result.score.elapsedSec % 60).padStart(2, '0')}
                </strong>
              </span>
              <span>
                Kills / Losses:{' '}
                <strong className="text-emerald-300">
                  {result.score.kills} / {result.score.losses}
                </strong>
              </span>
              <span>
                Harvested:{' '}
                <strong className="text-amber-300">
                  ${result.score.totalHarvested.toLocaleString()}
                </strong>
              </span>
            </div>
          )}
        </div>

        {/* Reward Unlocks */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-wider text-amber-300">
              <Crown className="size-4" />
              {wasAlreadyUnlocked
                ? 'Mission Reward Blueprints (Owned)'
                : 'New Fleet Hulls Unlocked!'}
            </span>
            <span className="text-[10px] font-mono uppercase text-slate-400">
              Saved to PostgreSQL Roster
            </span>
          </div>

          {unlockedList.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {unlockedList.map((cls) => {
                const u = config.units[cls];
                const sprite = getUnitSpriteUrl(cls);
                return (
                  <div
                    key={cls}
                    className="p-3.5 rounded-none bg-gradient-to-br from-amber-500/12 via-[#070d1d] to-cyan-500/10 border border-amber-400/45 flex items-center gap-3.5 shadow-[0_0_24px_rgba(251,191,36,0.12)]"
                  >
                    <div className="size-14 rounded-none bg-[#040814]/90 border border-amber-400/35 flex items-center justify-center shrink-0">
                      {sprite ? (
                        <img
                          src={sprite}
                          alt={cls}
                          className="size-11 object-contain"
                          draggable={false}
                        />
                      ) : (
                        <Shield className="size-6 text-amber-300" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-base font-extrabold uppercase tracking-wide text-white truncate">
                        {u?.displayName || formatUnitClassName(cls)}
                      </div>
                      <div className="text-[11px] font-mono text-amber-300 tabular-nums">
                        {u ? `${u.weightClass}W · ${u.roleTag} · $${u.resourceCost}` : cls}
                      </div>
                      {u && (
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5 tabular-nums">
                          SHD {Math.round(u.shieldBase)} · HULL {Math.round(u.hullBase)} · SPD{' '}
                          {u.speed}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-4 rounded-none bg-[#040814]/85 border border-white/10 text-xs font-mono text-slate-400 text-center">
              All Open Beta hull schematics acquired.
            </div>
          )}
        </div>

        {/* Next Mission / Return Actions */}
        <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={onReturnToSelect}
            className="h-10 px-4 bg-white/[0.07] hover:bg-white/[0.14] border-white/15 text-xs font-display font-bold uppercase tracking-wider text-slate-200 hover:text-white cursor-pointer"
          >
            Campaign Map
          </Button>

          {nextMission ? (
            <Button
              type="button"
              size="lg"
              onClick={onNextMission}
              className="h-10 px-6 bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 font-display text-sm font-extrabold uppercase tracking-[0.12em] shadow-[0_8px_28px_rgba(52,211,153,0.3)] cursor-pointer"
            >
              <span>
                Next: M0{nextMission.missionOrder} · {nextMission.title}
              </span>
              <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button
              type="button"
              size="lg"
              onClick={onReturnToSelect}
              className="h-10 px-6 bg-gradient-to-r from-amber-400 to-orange-400 hover:brightness-110 text-slate-950 font-display text-sm font-extrabold uppercase tracking-[0.12em] cursor-pointer"
            >
              <Crown className="size-4" />
              <span>Open Beta Campaign Complete!</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
