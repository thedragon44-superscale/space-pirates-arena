// src/components/spacePiratesArena/matchHud/MatchHudTriggerDock.tsx
import React from 'react';
import { Clock, Crosshair, Menu, Radio, Wrench } from 'lucide-react';
import { ARENA_KEYCAP } from '../../../config/arenaControls';
import type { SPAConnectionStatus } from '../../../hooks/useSpacePiratesArenaSocket';
import type { SPASeatSnapshot } from '../../../parsers/spacePiratesArenaCodec';
import { cn } from '@/lib/utils';
import { ChamferButton, TacticalKeycap } from '@/components/ui/tactical';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { ArenaMatchPauseTab } from './matchHudTypes';

export interface MatchHudTriggerDockProps {
  status: SPAConnectionStatus;
  isPracticeMode: boolean;
  isAdminLabActive: boolean;
  practiceScopeLabel: string;
  activeEnemyCount: number;
  hasTimeLimit: boolean;
  timerStr: string;
  timerUrgent: boolean;
  resolvedMySeat: SPASeatSnapshot | null;
  maxActiveUnitsPerSeat: number;
  unreadComms: number;
  defaultTab: ArenaMatchPauseTab;
  onOpenToTab: (tab: ArenaMatchPauseTab) => void;
}

export const MatchHudTriggerDock: React.FC<MatchHudTriggerDockProps> = ({
  status,
  isPracticeMode,
  isAdminLabActive,
  practiceScopeLabel,
  activeEnemyCount,
  hasTimeLimit,
  timerStr,
  timerUrgent,
  resolvedMySeat,
  maxActiveUnitsPerSeat,
  unreadComms,
  defaultTab,
  onOpenToTab,
}) => (
  <div
    aria-label="Live Match HUD Trigger"
    onPointerDown={(e) => e.stopPropagation()}
    onMouseDown={(e) => e.stopPropagation()}
    onWheel={(e) => e.stopPropagation()}
    onContextMenu={(e) => e.stopPropagation()}
    className="fixed top-2 right-3 z-20 select-none p-[5px]"
  >
    <span
      aria-hidden="true"
      className={cn(
        'spa-inlet-chrome spa-inlet-chrome-compact',
        isPracticeMode ? 'spa-inlet-tone-amber' : 'spa-inlet-tone-cyan'
      )}
    />
    <div className="relative z-10 flex items-center gap-1.5 bg-[rgba(7,10,18,0.96)] px-2.5 py-1">
      <span
        title={`Link Status: ${status.toUpperCase()}`}
        className={`inline-block size-2 shrink-0 border border-[#06070a] ${
          status === 'connected' ? 'bg-[#22f59e]' : 'bg-[#ffb000]'
        }`}
      />

      {isPracticeMode ? (
        <div className="flex items-center gap-1.5 font-mono leading-none">
          <span className="relative h-5 px-2.5 inline-flex items-center text-[9px] font-display font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
            <span aria-hidden="true" className="spa-nav-pill-bg spa-nav-pill-bg-sm" />
            <span className="relative z-10">
              {isAdminLabActive ? 'UNIT LAB' : 'PRACTICE'} · {practiceScopeLabel}
            </span>
          </span>
          <span className="text-[10px] text-[var(--spa-text-secondary)] spa-tabular">
            AI <strong className="text-white">{activeEnemyCount}</strong>
          </span>
        </div>
      ) : (
        <>
          <div
            className={`inline-flex items-center gap-1 font-mono font-extrabold text-[13px] leading-none spa-tabular ${
              timerUrgent
                ? 'text-[#ff3b5c]'
                : hasTimeLimit
                ? 'text-[#ffb000]'
                : 'text-[#00e5ff]'
            }`}
          >
            {hasTimeLimit && <Clock className="size-3 shrink-0" />}
            <span>{timerStr}</span>
          </div>

          {resolvedMySeat && !resolvedMySeat.eliminated && resolvedMySeat.resourceMax > 0 && (
            <div className="flex items-center gap-1 pl-1.5 border-l border-[#2b3040] font-mono leading-none spa-tabular">
              <span className="text-[12px] font-extrabold text-[#ffb000]">
                ${resolvedMySeat.resourceCurrent.toLocaleString()}
              </span>
              {resolvedMySeat.inTransitCargo > 0 && (
                <span className="text-[9px] font-bold text-[#22f59e]">
                  +${resolvedMySeat.inTransitCargo.toLocaleString()}
                </span>
              )}
            </div>
          )}

          {resolvedMySeat && !resolvedMySeat.eliminated && (
            <span className="hidden sm:inline pl-1.5 border-l border-[#2b3040] font-mono text-[10px] text-[#9aa3b5] spa-tabular">
              <strong className="text-[#f4f5f0]">{resolvedMySeat.activeUnitCount}</strong>/
              {maxActiveUnitsPerSeat}
            </span>
          )}
        </>
      )}

      <div className="flex items-center gap-1 pl-1.5 border-l border-[#2b3040]">
        {isAdminLabActive && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Open Admin Unit Config Workbench"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenToTab('unit-config');
                  }}
                  className="size-6 spa-icon-bezel-btn spa-icon-bezel-active-amber text-[var(--spa-amber-hot)] cursor-pointer"
                />
              }
            >
              <Wrench className="size-3" />
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              Admin Unit Config Workbench
            </TooltipContent>
          </Tooltip>
        )}

        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label="Open Comms & Party in Live Pause Menu"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenToTab('comms');
                }}
                className={`relative size-6 spa-icon-bezel-btn cursor-pointer ${
                  unreadComms > 0
                    ? 'spa-icon-bezel-active-emerald text-[#22f59e]'
                    : 'text-[#9aa3b5] hover:text-[#00e5ff]'
                }`}
              />
            }
          >
            <Radio className="size-3" />
            {unreadComms > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold leading-[14px] text-center spa-tabular">
                {unreadComms > 9 ? '9+' : unreadComms}
              </span>
            )}
          </TooltipTrigger>
          <TooltipContent side="bottom" className="font-mono text-[10px]">
            Comms &amp; Party{unreadComms > 0 ? ` (${unreadComms} unread)` : ''}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <ChamferButton
                type="button"
                variant={isPracticeMode ? 'primary' : 'telemetry'}
                size="xs"
                aria-label="Open Live Pause & Configuration Menu (Shift)"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenToTab(defaultTab);
                }}
                className="h-6"
              />
            }
          >
            {isPracticeMode ? (
              <Crosshair className="size-3 shrink-0" />
            ) : (
              <Menu className="size-3 text-[#00e5ff] shrink-0" />
            )}
            <span>{isAdminLabActive ? 'LAB' : isPracticeMode ? 'PRACTICE' : 'HUD'}</span>
            <TacticalKeycap
              hotkey={ARENA_KEYCAP.SHIFT}
              size="xs"
              tone={isPracticeMode ? 'amber' : 'cyan'}
              className="ml-0.5"
            />
          </TooltipTrigger>
          <TooltipContent side="bottom" className="font-mono text-[10px]">
            {isAdminLabActive
              ? `Open Admin Practice & Unit Config Lab (${ARENA_KEYCAP.SHIFT})`
              : isPracticeMode
              ? `Open Practice Controls, Libraries & Pause Menu (${ARENA_KEYCAP.SHIFT})`
              : `Open Live Telemetry, Comms & Pause Menu (${ARENA_KEYCAP.SHIFT})`}
          </TooltipContent>
        </Tooltip>
      </div>
    </div>
  </div>
);
