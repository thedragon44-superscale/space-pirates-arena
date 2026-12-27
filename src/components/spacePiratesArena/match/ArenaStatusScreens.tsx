// src/components/spacePiratesArena/match/ArenaStatusScreens.tsx
import React from 'react';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';

export interface ArenaRoomClosedScreenProps {
  reason: string;
  onReturnToPrivateLobby: () => void;
  onExitToMenu: () => void;
}

export const ArenaRoomClosedScreen: React.FC<ArenaRoomClosedScreenProps> = ({
  reason,
  onReturnToPrivateLobby,
  onExitToMenu,
}) => (
  <div className="h-full w-full spa-backdrop-combat-flash text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
    <TacticalFrame
      variant="bulkhead"
      chamfer="lg"
      accent="amber"
      className="w-full max-w-md"
      contentClassName="p-6 flex flex-col items-center gap-4 text-center"
    >
      <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--spa-amber-hot)]">
        Room Closed
      </div>
      <p className="text-xs leading-relaxed text-[var(--spa-text-secondary)]">
        {reason}
      </p>
      <div className="flex items-center gap-3 pt-1">
        <ChamferButton
          type="button"
          variant="primary"
          size="sm"
          onClick={onReturnToPrivateLobby}
        >
          Return to Private Lobby
        </ChamferButton>
        <ChamferButton
          type="button"
          variant="ghost"
          size="sm"
          onClick={onExitToMenu}
          className="bg-[var(--spa-border-dim)]"
        >
          Main Menu
        </ChamferButton>
      </div>
    </TacticalFrame>
  </div>
);

export interface ArenaBootErrorScreenProps {
  error: string;
  onRetry: () => void;
  onExitToMenu: () => void;
}

export const ArenaBootErrorScreen: React.FC<ArenaBootErrorScreenProps> = ({
  error,
  onRetry,
  onExitToMenu,
}) => (
  <div className="h-full w-full spa-backdrop-combat-flash text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
    <TelemetryWell
      tone="danger"
      className="w-full max-w-lg"
      contentClassName="max-h-60 overflow-y-auto px-4 py-3 text-[#ffb4c2] text-xs leading-relaxed break-words text-center"
    >
      {error}
    </TelemetryWell>
    <div className="flex items-center gap-3">
      <ChamferButton
        type="button"
        variant="telemetry"
        size="sm"
        onClick={onRetry}
      >
        Retry
      </ChamferButton>
      <ChamferButton
        type="button"
        variant="ghost"
        size="sm"
        onClick={onExitToMenu}
        className="bg-[var(--spa-border-dim)]"
      >
        Back to Main Menu
      </ChamferButton>
    </div>
  </div>
);

export const ArenaLoadingScreen: React.FC = () => (
  <div className="h-full w-full spa-backdrop-combat-flash text-[var(--spa-cyan)] font-mono text-xs uppercase tracking-[0.2em] flex items-center justify-center">
    Loading Space Pirate&apos;s Arena...
  </div>
);

export interface ArenaCountdownOverlayProps {
  roundNumber: number;
  countdownSec: number;
  mapName?: string | null;
}

export const ArenaCountdownOverlay: React.FC<ArenaCountdownOverlayProps> = ({
  roundNumber,
  countdownSec,
  mapName,
}) => (
  <div className="absolute inset-0 flex items-center justify-center">
    <TacticalFrame
      variant="bulkhead"
      chamfer="lg"
      accent="cyan"
      microgrid
      contentClassName="px-10 py-6 text-center"
    >
      <div className="text-xs font-mono uppercase tracking-[0.22em] text-[var(--spa-cyan)]">
        {roundNumber > 1
          ? `Rematch · Round ${roundNumber} Launching In`
          : 'Arena Launching In'}
      </div>
      <div className="font-display text-6xl font-extrabold text-[var(--spa-text-primary)] mt-1 spa-tabular">
        {countdownSec}
      </div>
      {mapName && (
        <div className="text-[11px] font-mono text-[var(--spa-text-secondary)] mt-1.5">
          Sector: <strong className="text-[var(--spa-text-primary)]">{mapName}</strong>
        </div>
      )}
    </TacticalFrame>
  </div>
);
