// src/components/spacePiratesArena/match/ArenaTacticalMenuDialog.tsx
import React from 'react';
import { LogOut, Monitor, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import { useSettingsStore } from '../../../config/settingsStore';
import { useClientSettingsUiStore } from '../../common/ClientSettingsSidebar';

export interface ArenaTacticalMenuDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  confirmExitMenu: boolean;
  onConfirmExitMenuChange: (confirm: boolean) => void;
  roomId: string;
  roundNumber: number;
  isHost: boolean;
  matchMode: 'pve' | 'pvp';
  onRematch: () => void;
  onResetMatch: () => void;
  onOpenSettings?: () => void;
  onExitToMenu: () => void;
}

export const ArenaTacticalMenuDialog: React.FC<ArenaTacticalMenuDialogProps> = ({
  open,
  onOpenChange,
  confirmExitMenu,
  onConfirmExitMenuChange,
  roomId,
  roundNumber,
  isHost,
  matchMode,
  onRematch,
  onResetMatch,
  onOpenSettings,
  onExitToMenu,
}) => {
  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const sfxVolume = useSettingsStore((s) => s.sfxVolume);
  const musicVolume = useSettingsStore((s) => s.musicVolume);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const matchHudSide = useSettingsStore((s) => s.matchHudSide);
  const showMatchControlsRibbon = useSettingsStore((s) => s.showMatchControlsRibbon);
  const setSetting = useSettingsStore((s) => s.setSetting);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
        if (!nextOpen) {
          onConfirmExitMenuChange(false);
        }
      }}
    >
      <DialogContent className="max-w-md border-0 bg-transparent p-0 shadow-none">
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="cyan"
          contentClassName="p-6 gap-4"
        >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
              Room {roomId} · Round {Math.max(1, roundNumber)}
            </DialogDescription>
            <DialogTitle className="font-display text-xl font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Tactical Command Menu
            </DialogTitle>
          </DialogHeader>

          {/* Audio & Comms Quick Controls */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <Label
                htmlFor="spa-pause-dialogue"
                className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
              >
                Match Dialogue
              </Label>
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase text-[var(--spa-text-muted)]">
                  {matchDialogueEnabled ? 'On' : 'Off'}
                </span>
                <Switch
                  id="spa-pause-dialogue"
                  checked={matchDialogueEnabled}
                  onCheckedChange={(checked) => setSetting('matchDialogueEnabled', checked)}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Label
                htmlFor="spa-pause-audio"
                className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
              >
                Master Audio
              </Label>
              <div className="flex items-center gap-2">
                <span
                  className={`text-[10px] uppercase ${
                    audioMuted ? 'text-[#ff9bb0]' : 'text-[var(--spa-emerald)]'
                  }`}
                >
                  {audioMuted ? 'Muted' : 'Active'}
                </span>
                <Switch
                  id="spa-pause-audio"
                  checked={!audioMuted}
                  onCheckedChange={(checked) => setSetting('audioMuted', !checked)}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 border-t border-[var(--spa-border-dim)]">
              <Label className="text-[10px] uppercase text-[var(--spa-text-muted)] w-9 shrink-0">
                SFX
              </Label>
              <Slider
                aria-label="SFX Volume"
                min={0}
                max={100}
                step={5}
                value={Math.round(sfxVolume * 100)}
                onValueChange={(val) => {
                  const pct = Array.isArray(val) ? val[0] : val;
                  setSetting('sfxVolume', Math.max(0, Math.min(1, pct / 100)));
                }}
                className="flex-1"
              />
              <span className="w-9 text-right text-[10px] text-[var(--spa-text-primary)] spa-tabular shrink-0">
                {Math.round(sfxVolume * 100)}%
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Label className="text-[10px] uppercase text-[var(--spa-text-muted)] w-9 shrink-0">
                BGM
              </Label>
              <Slider
                aria-label="BGM Volume"
                min={0}
                max={100}
                step={5}
                value={Math.round(musicVolume * 100)}
                onValueChange={(val) => {
                  const pct = Array.isArray(val) ? val[0] : val;
                  setSetting('musicVolume', Math.max(0, Math.min(1, pct / 100)));
                }}
                className="flex-1"
              />
              <span className="w-9 text-right text-[10px] text-[var(--spa-text-primary)] spa-tabular shrink-0">
                {Math.round(musicVolume * 100)}%
              </span>
            </div>

            {/* Match HUD Dock Side & Controls Ribbon */}
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--spa-border-dim)]">
              <Label className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider">
                HUD Dock
              </Label>
              <div className="inline-flex border-2 border-[#2b3040] bg-[#06070a]">
                <button
                  type="button"
                  onClick={() => setSetting('matchHudSide', 'left')}
                  className={`px-2.5 py-1 font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer ${
                    matchHudSide === 'left'
                      ? 'bg-[#00e5ff] text-[#06070a]'
                      : 'text-[#9aa3b5] hover:text-[#f4f5f0]'
                  }`}
                >
                  LEFT
                </button>
                <button
                  type="button"
                  onClick={() => setSetting('matchHudSide', 'right')}
                  className={`px-2.5 py-1 font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer ${
                    matchHudSide === 'right'
                      ? 'bg-[#00e5ff] text-[#06070a]'
                      : 'text-[#9aa3b5] hover:text-[#f4f5f0]'
                  }`}
                >
                  RIGHT
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Label
                htmlFor="spa-pause-controls-ribbon"
                className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
              >
                Controls Ribbon
              </Label>
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase text-[var(--spa-text-muted)]">
                  {showMatchControlsRibbon ? 'On' : 'Off'}
                </span>
                <Switch
                  id="spa-pause-controls-ribbon"
                  checked={showMatchControlsRibbon}
                  onCheckedChange={(checked) => setSetting('showMatchControlsRibbon', checked)}
                />
              </div>
            </div>
          </TelemetryWell>

          <div className="flex flex-col gap-2">
            <ChamferButton
              type="button"
              variant="primary"
              size="md"
              onClick={() => onOpenChange(false)}
              className="w-full"
            >
              Resume Match
            </ChamferButton>

            {isHost && matchMode === 'pve' && (
              <ChamferButton
                type="button"
                variant="telemetry"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onRematch();
                }}
                className="w-full"
              >
                <RotateCcw className="size-3.5 text-[var(--spa-emerald)]" />
                <span>Restart Match (Instant Rematch)</span>
              </ChamferButton>
            )}

            {isHost && (
              <ChamferButton
                type="button"
                variant="telemetry"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onResetMatch();
                }}
                className="w-full"
              >
                Return Room to Lobby
              </ChamferButton>
            )}

            <ChamferButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                useClientSettingsUiStore.getState().openSidebar();
              }}
              className="w-full bg-[var(--spa-border-dim)]"
            >
              <Monitor className="size-3.5 text-[var(--spa-cyan)]" />
              <span>Graphics &amp; Pacing Settings</span>
            </ChamferButton>

            {onOpenSettings && (
              <ChamferButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onOpenSettings();
                }}
                className="w-full bg-[var(--spa-border-dim)]"
              >
                <SlidersHorizontal className="size-3.5 text-[var(--spa-amber-hot)]" />
                <span>Engine Settings</span>
              </ChamferButton>
            )}

            {!confirmExitMenu ? (
              <ChamferButton
                type="button"
                variant="danger"
                size="sm"
                onClick={() => onConfirmExitMenuChange(true)}
                className="w-full mt-1"
              >
                <LogOut className="size-3.5" />
                <span>
                  {isHost && matchMode === 'pvp'
                    ? 'Close Room & Exit to Main Menu'
                    : 'Leave Match & Exit to Main Menu'}
                </span>
              </ChamferButton>
            ) : (
              <TelemetryWell
                tone="danger"
                compact
                className="mt-1"
                contentClassName="px-2.5 py-2 flex items-center justify-between gap-2"
              >
                <span className="text-[11px] text-[#ffb4c2]">
                  {isHost && matchMode === 'pvp'
                    ? 'Close room for all players & exit?'
                    : 'Forfeit seat & exit?'}
                </span>
                <div className="flex items-center gap-1.5">
                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => onConfirmExitMenuChange(false)}
                    className="bg-[var(--spa-border-dim)]"
                  >
                    Cancel
                  </ChamferButton>
                  <ChamferButton
                    type="button"
                    variant="danger"
                    size="xs"
                    onClick={onExitToMenu}
                  >
                    {isHost && matchMode === 'pvp' ? 'Close & Exit' : 'Confirm Exit'}
                  </ChamferButton>
                </div>
              </TelemetryWell>
            )}
          </div>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
