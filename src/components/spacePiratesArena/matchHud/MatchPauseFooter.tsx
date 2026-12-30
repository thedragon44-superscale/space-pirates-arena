// src/components/spacePiratesArena/matchHud/MatchPauseFooter.tsx
import React from 'react';
import { LogOut, RotateCcw, Trash2, Zap } from 'lucide-react';
import { ARENA_KEYCAP } from '../../../config/arenaControls';
import {
  PracticeAction,
  type PracticeCommandInput,
} from '../../../parsers/spacePiratesArenaCodec';
import { ChamferButton, TacticalKeycap } from '@/components/ui/tactical';

export interface MatchPauseFooterProps {
  retryError: string | null;
  confirmExit: boolean;
  onConfirmExitChange: (confirm: boolean) => void;
  isCampaignMode: boolean;
  isPracticeMode: boolean;
  isPracticeGuest: boolean;
  isHost: boolean;
  matchMode: 'pve' | 'pvp' | 'practice';
  retrying: boolean;
  canInstantRetry: boolean;
  onClose: () => void;
  onSendPracticeCommand?: (cmd: PracticeCommandInput, seatIndex?: number) => void;
  onRematch?: () => void;
  onResetMatch?: () => void;
  onInstantRetry?: () => Promise<void> | void;
  onRefitAndRetry?: () => void;
  onReturnToCampaignSelect?: () => void;
  onExitToMenu?: () => void;
}

export const MatchPauseFooter: React.FC<MatchPauseFooterProps> = ({
  retryError,
  confirmExit,
  onConfirmExitChange,
  isCampaignMode,
  isPracticeMode,
  isPracticeGuest,
  isHost,
  matchMode,
  retrying,
  canInstantRetry,
  onClose,
  onSendPracticeCommand,
  onRematch,
  onResetMatch,
  onInstantRetry,
  onRefitAndRetry,
  onReturnToCampaignSelect,
  onExitToMenu,
}) => (
  <footer className="relative shrink-0 px-3.5 py-2.5 bg-[var(--spa-bg-obsidian)] flex flex-col gap-1.5 overflow-hidden">
    <span aria-hidden="true" className="spa-rail-bottom-bg" />

    {retryError && (
      <div className="relative z-10 h-7 px-5 flex items-center justify-center font-mono text-[10px] text-[#ffb4c2]">
        <span aria-hidden="true" className="spa-alert-bay-bg" />
        <span className="relative z-10 truncate">{retryError}</span>
      </div>
    )}

    {confirmExit && !isCampaignMode && onExitToMenu ? (
      <div className="relative z-10 flex items-center justify-between gap-2 px-2.5 py-1 bg-[#16080d] border border-[#ff3b5c]">
        <span className="font-mono text-[10px] text-[#ffb4c2] truncate">
          {isHost && matchMode === 'pvp'
            ? 'Close room for all players & exit?'
            : isPracticeMode
            ? 'Exit Practice sandbox to Main Menu?'
            : 'Forfeit seat & exit to menu?'}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <ChamferButton
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onConfirmExitChange(false)}
          >
            Cancel
          </ChamferButton>
          <ChamferButton type="button" variant="danger" size="xs" onClick={onExitToMenu}>
            Confirm Exit
          </ChamferButton>
        </div>
      </div>
    ) : (
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-1.5">
        <ChamferButton
          type="button"
          variant="primary"
          size="xs"
          disabled={retrying}
          onClick={onClose}
        >
          <span>Resume</span>
          <TacticalKeycap hotkey={ARENA_KEYCAP.SHIFT} size="xs" tone="amber" className="ml-1" />
        </ChamferButton>

        <div className="flex flex-wrap items-center gap-1.5">
          {isPracticeMode && onSendPracticeCommand && (
            <>
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                onClick={() =>
                  onSendPracticeCommand(
                    { action: PracticeAction.RESET_PLAYER },
                    isPracticeGuest ? 2 : undefined
                  )
                }
              >
                <RotateCcw className="size-3 text-[var(--spa-emerald)]" />
                <span>Reset</span>
              </ChamferButton>
              {isHost && (
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={() =>
                    onSendPracticeCommand({ action: PracticeAction.CLEAR_ENEMIES })
                  }
                >
                  <Trash2 className="size-3 text-[var(--spa-danger)]" />
                  <span>Clear AI</span>
                </ChamferButton>
              )}
            </>
          )}

          {!isCampaignMode && isHost && matchMode === 'pve' && onRematch && (
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={() => {
                onClose();
                onRematch();
              }}
            >
              <RotateCcw className="size-3 text-[var(--spa-emerald)]" />
              <span>Rematch</span>
            </ChamferButton>
          )}

          {!isCampaignMode && isHost && onResetMatch && (
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={() => {
                onClose();
                onResetMatch();
              }}
            >
              <span>Lobby</span>
            </ChamferButton>
          )}

          {isCampaignMode && canInstantRetry && onInstantRetry && (
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              disabled={retrying}
              onClick={() => void onInstantRetry()}
            >
              <Zap className="size-3 text-[var(--spa-emerald)]" />
              <span>{retrying ? 'Restarting...' : 'Retry'}</span>
            </ChamferButton>
          )}

          {isCampaignMode && onRefitAndRetry && (
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              disabled={retrying}
              onClick={() => {
                onClose();
                onRefitAndRetry();
              }}
            >
              Refit
            </ChamferButton>
          )}

          {isCampaignMode && onReturnToCampaignSelect ? (
            <ChamferButton
              type="button"
              variant="danger"
              size="xs"
              disabled={retrying}
              onClick={() => {
                onClose();
                onReturnToCampaignSelect();
              }}
            >
              <LogOut className="size-3" />
              <span>Exit</span>
            </ChamferButton>
          ) : onExitToMenu ? (
            <ChamferButton
              type="button"
              variant="danger"
              size="xs"
              onClick={() => onConfirmExitChange(true)}
            >
              <LogOut className="size-3" />
              <span>{isHost && matchMode === 'pvp' ? 'Close' : 'Leave'}</span>
            </ChamferButton>
          ) : null}
        </div>
      </div>
    )}
  </footer>
);
