// src/components/spacePiratesArena/matchHud/MatchSettingsTab.tsx
import React from 'react';
import { Activity, Monitor, SlidersHorizontal } from 'lucide-react';
import { useSettingsStore } from '../../../config/settingsStore';
import { useDiagnosticsModalStore } from '../../../services/diagnosticsCollector';
import { useClientSettingsUiStore } from '../../common/ClientSettingsSidebar';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ChamferButton, TelemetryWell } from '@/components/ui/tactical';

export interface MatchSettingsTabProps {
  canAccessDiagnostics: boolean;
  onClose: () => void;
  onOpenSettings?: () => void;
}

export const MatchSettingsTab: React.FC<MatchSettingsTabProps> = ({
  canAccessDiagnostics,
  onClose,
  onOpenSettings,
}) => {
  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const sfxVolume = useSettingsStore((s) => s.sfxVolume);
  const musicVolume = useSettingsStore((s) => s.musicVolume);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const showMatchControlsRibbon = useSettingsStore((s) => s.showMatchControlsRibbon);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
  const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3">
      <TelemetryWell contentClassName="p-3 flex flex-col gap-3 text-xs">
        <div className="flex items-center justify-between gap-3">
          <Label
            htmlFor="live-pause-dialogue"
            className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
          >
            Match Dialogue &amp; Voice Barks
          </Label>
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase text-[var(--spa-text-muted)]">
              {matchDialogueEnabled ? 'On' : 'Off'}
            </span>
            <Switch
              id="live-pause-dialogue"
              checked={matchDialogueEnabled}
              onCheckedChange={(checked) => setSetting('matchDialogueEnabled', checked)}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <Label
            htmlFor="live-pause-audio"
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
              id="live-pause-audio"
              checked={!audioMuted}
              onCheckedChange={(checked) => setSetting('audioMuted', !checked)}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-[var(--spa-border-dim)]">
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

        <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-[var(--spa-border-dim)]">
          <Label
            htmlFor="live-pause-controls-ribbon"
            className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
          >
            On-Canvas Controls Ribbon
          </Label>
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase text-[var(--spa-text-muted)]">
              {showMatchControlsRibbon ? 'On' : 'Off'}
            </span>
            <Switch
              id="live-pause-controls-ribbon"
              checked={showMatchControlsRibbon}
              onCheckedChange={(checked) => setSetting('showMatchControlsRibbon', checked)}
            />
          </div>
        </div>
      </TelemetryWell>

      <div className="flex flex-wrap items-center gap-2">
        <ChamferButton
          type="button"
          variant="telemetry"
          size="xs"
          onClick={() => {
            onClose();
            useClientSettingsUiStore.getState().openSidebar();
          }}
        >
          <Monitor className="size-3 text-[var(--spa-cyan)]" />
          <span>Graphics &amp; Pacing</span>
        </ChamferButton>

        {onOpenSettings && (
          <ChamferButton
            type="button"
            variant="telemetry"
            size="xs"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
          >
            <SlidersHorizontal className="size-3 text-[var(--spa-amber-hot)]" />
            <span>Engine Settings</span>
          </ChamferButton>
        )}

        {canAccessDiagnostics && (
          <ChamferButton
            type="button"
            variant="telemetry"
            size="xs"
            onClick={toggleDiagnostics}
          >
            <Activity className="size-3 text-[#00e5ff]" />
            <span>{diagnosticsOpen ? 'Hide Diagnostics' : 'Diagnostics'}</span>
          </ChamferButton>
        )}
      </div>
    </div>
  );
};
