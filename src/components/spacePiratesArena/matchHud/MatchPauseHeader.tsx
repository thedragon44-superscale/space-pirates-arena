// src/components/spacePiratesArena/matchHud/MatchPauseHeader.tsx
import React from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import {
  Activity,
  Clock,
  MessageSquare,
  MessageSquareOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useSettingsStore } from '../../../config/settingsStore';
import type { SPAConnectionStatus } from '../../../hooks/useSpacePiratesArenaSocket';
import { SkirmishMode } from '../../../parsers/spacePiratesArenaCodec';
import { useDiagnosticsModalStore } from '../../../services/diagnosticsCollector';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';

export interface MatchPauseHeaderProps {
  status: SPAConnectionStatus;
  hasTimeLimit: boolean;
  timerStr: string;
  timerUrgent: boolean;
  isPracticeMode: boolean;
  isAdminLabActive: boolean;
  practiceScopeLabel: string;
  activeEnemyCount: number;
  skirmishMode: SkirmishMode;
  missionLabel?: string;
  missionTitle?: string;
  roomId: string;
  roundNumber: number;
  isObserver: boolean;
  canAccessDiagnostics: boolean;
}

export const MatchPauseHeader: React.FC<MatchPauseHeaderProps> = ({
  status,
  hasTimeLimit,
  timerStr,
  timerUrgent,
  isPracticeMode,
  isAdminLabActive,
  practiceScopeLabel,
  activeEnemyCount,
  skirmishMode,
  missionLabel,
  missionTitle,
  roomId,
  roundNumber,
  isObserver,
  canAccessDiagnostics,
}) => {
  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const setSetting = useSettingsStore((s) => s.setSetting);
  const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
  const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);

  return (
    <header className="relative shrink-0 h-11 px-4 bg-[var(--spa-bg-obsidian)] flex items-center justify-between gap-2 overflow-hidden">
      <SkinChrome
        slot="hud-match-header"
        tone={timerUrgent ? 'danger' : isPracticeMode ? 'amber' : 'cyan'}
        underlay
      />

      <div className="relative z-10 flex items-center gap-2 min-w-0">
        <span
          title={`Link Status: ${status.toUpperCase()}`}
          className={`inline-block size-2 shrink-0 border border-[#06070a] ${
            status === 'connected' ? 'bg-[#22f59e]' : 'bg-[#ffb000]'
          }`}
        />
        <div
          className={`inline-flex items-center gap-1 font-mono font-extrabold text-[15px] leading-none spa-tabular shrink-0 ${
            timerUrgent
              ? 'text-[#ff3b5c]'
              : hasTimeLimit
              ? 'text-[#ffb000]'
              : 'text-[#00e5ff]'
          }`}
        >
          {hasTimeLimit && <Clock className="size-3.5 shrink-0" />}
          <span>{timerStr}</span>
        </div>

        <div className="flex items-center gap-1.5 min-w-0 pl-2 border-l border-[#2b3040]">
          <DialogPrimitive.Title className="font-display text-[11px] font-bold uppercase tracking-[0.12em] text-[#f4f5f0] truncate [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]">
            {isAdminLabActive
              ? 'ADMIN PRACTICE & UNIT CONFIG LAB'
              : isPracticeMode
              ? 'PRACTICE COMMAND DECK'
              : missionTitle
              ? `${missionLabel ? `${missionLabel} · ` : ''}${missionTitle}`
              : `ROOM ${roomId} · R${Math.max(1, roundNumber)}`}
          </DialogPrimitive.Title>

          <span className="relative h-5 px-2.5 inline-flex items-center font-mono text-[9px] font-bold uppercase shrink-0">
            <span aria-hidden="true" className="spa-nav-pill-bg spa-nav-pill-bg-sm" />
            <span
              className={cn(
                'relative z-10',
                isPracticeMode || skirmishMode === SkirmishMode.FlagshipBattle
                  ? 'text-[var(--spa-amber-hot)]'
                  : 'text-[var(--spa-cyan)]'
              )}
            >
              {isPracticeMode
                ? `${practiceScopeLabel} · ${activeEnemyCount} AI`
                : skirmishMode === SkirmishMode.FlagshipBattle
                ? 'FLAGSHIP'
                : 'BASE DEF'}
            </span>
          </span>

          {isObserver && (
            <span className="px-1.5 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold uppercase shrink-0">
              OBS
            </span>
          )}
        </div>
      </div>

      <div className="relative z-10 flex items-center gap-1.5 shrink-0">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={
                  matchDialogueEnabled
                    ? 'Disable Mid-Battle Dialogue'
                    : 'Enable Mid-Battle Dialogue'
                }
                onClick={() => setSetting('matchDialogueEnabled', !matchDialogueEnabled)}
                className={`size-7 spa-icon-bezel-btn cursor-pointer ${
                  matchDialogueEnabled
                    ? 'spa-icon-bezel-active-emerald text-[#22f59e]'
                    : 'text-[#6c7589] hover:text-[#f4f5f0]'
                }`}
              />
            }
          >
            {matchDialogueEnabled ? (
              <MessageSquare className="size-3.5" />
            ) : (
              <MessageSquareOff className="size-3.5" />
            )}
          </TooltipTrigger>
          <TooltipContent side="bottom" className="font-mono text-[10px]">
            {matchDialogueEnabled ? 'Comms Voice: ON' : 'Comms Voice: OFF'}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
                onClick={() => setSetting('audioMuted', !audioMuted)}
                className={`size-7 spa-icon-bezel-btn cursor-pointer ${
                  audioMuted
                    ? 'spa-icon-bezel-active-danger text-[#ff3b5c]'
                    : 'text-[#9aa3b5] hover:text-[#f4f5f0]'
                }`}
              />
            }
          >
            {audioMuted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
          </TooltipTrigger>
          <TooltipContent side="bottom" className="font-mono text-[10px]">
            {audioMuted ? 'Audio: MUTED' : 'Audio: ON'}
          </TooltipContent>
        </Tooltip>

        {canAccessDiagnostics && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Toggle Live Diagnostic Telemetry"
                  onClick={toggleDiagnostics}
                  className={`size-7 spa-icon-bezel-btn cursor-pointer ${
                    diagnosticsOpen
                      ? 'text-[#00e5ff] brightness-125'
                      : 'text-[#9aa3b5] hover:text-[#00e5ff]'
                  }`}
                />
              }
            >
              <Activity className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="bottom" className="font-mono text-[10px]">
              {diagnosticsOpen ? 'Hide Diagnostics' : 'Live Diagnostics'}
            </TooltipContent>
          </Tooltip>
        )}

        <DialogPrimitive.Close
          render={
            <button
              type="button"
              aria-label="Close Live Pause Menu (Shift)"
              className="size-7 spa-icon-bezel-btn spa-icon-bezel-hover-danger text-[#9aa3b5] hover:text-[#ff9bb0] cursor-pointer"
            />
          }
        >
          <X className="size-3.5" />
        </DialogPrimitive.Close>
      </div>
    </header>
  );
};
