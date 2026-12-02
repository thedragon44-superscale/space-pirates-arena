// src/components/campaign/MissionUnlockCard.tsx
// Post-Victory Unlock Celebration Card revealing newly unlocked unit classes & Next Mission CTA.
import React from 'react';
import {
  CampaignMission,
  CompleteMissionResult,
} from '../../services/campaignService';
import { SPAConfigSnapshot } from '../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { IconArrowRight, IconCheck, IconCrown, IconShield } from '../common/TacticalIcons';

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

  const wasAlreadyUnlocked = Boolean(result && result.alreadyCompleted && result.newlyUnlockedClasses.length === 0);

  return (
    <div className="fixed inset-0 z-[70] bg-[#040814]/92 backdrop-blur-lg flex items-center justify-center p-4 select-none overflow-y-auto">
      <div className="w-full max-w-2xl glass-panel-elevated tactical-corners rounded-2xl border-2 border-amber-400/55 p-6 sm:p-8 shadow-[0_0_64px_rgba(251,191,36,0.22)] flex flex-col gap-6 animate-menu-in">
        {/* Victory Banner */}
        <div className="text-center border-b border-white/[0.08] pb-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-emerald-300 text-[10px] font-mono font-bold uppercase tracking-[0.2em]">
            <IconCheck size={12} />
            Mission 0{mission.missionOrder} Cleared
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wider text-white mt-2">
            {mission.title}
          </h2>
          {result?.score && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-xs font-mono text-slate-300">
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
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-wider text-amber-300">
              <IconCrown size={15} />
              {wasAlreadyUnlocked ? 'Mission Reward Blueprints (Owned)' : 'New Fleet Hulls Unlocked!'}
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
                    className="p-3.5 rounded-xl bg-gradient-to-br from-amber-500/12 via-[#070d1d] to-cyan-500/10 border border-amber-400/45 flex items-center gap-3.5 shadow-[0_0_24px_rgba(251,191,36,0.12)]"
                  >
                    <div className="w-14 h-14 rounded-xl bg-[#040814]/90 border border-amber-400/35 flex items-center justify-center shrink-0">
                      {sprite ? (
                        <img src={sprite} alt={cls} className="w-11 h-11 object-contain" />
                      ) : (
                        <IconShield size={24} className="text-amber-300" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-base font-extrabold uppercase tracking-wide text-white truncate">
                        {u?.displayName || formatUnitClassName(cls)}
                      </div>
                      <div className="text-[11px] font-mono text-amber-300">
                        {u ? `${u.weightClass}W · ${u.roleTag} · $${u.resourceCost}` : cls}
                      </div>
                      {u && (
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          SHD {Math.round(u.shieldBase)} · HULL {Math.round(u.hullBase)} · SPD {u.speed}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 text-xs font-mono text-slate-400 text-center">
              All Open Beta hull schematics acquired.
            </div>
          )}
        </div>

        {/* Next Mission / Return Actions */}
        <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onReturnToSelect}
            className="px-4 py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-xs font-display font-bold uppercase tracking-wider text-slate-200 cursor-pointer transition"
          >
            Campaign Map
          </button>

          {nextMission ? (
            <button
              type="button"
              onClick={onNextMission}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 font-display text-sm font-extrabold uppercase tracking-[0.12em] shadow-[0_8px_28px_rgba(52,211,153,0.3)] cursor-pointer transition"
            >
              <span>
                Next: M0{nextMission.missionOrder} · {nextMission.title}
              </span>
              <IconArrowRight size={15} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onReturnToSelect}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:brightness-110 text-slate-950 font-display text-sm font-extrabold uppercase tracking-[0.12em] cursor-pointer transition"
            >
              <IconCrown size={15} />
              <span>Open Beta Campaign Complete!</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
