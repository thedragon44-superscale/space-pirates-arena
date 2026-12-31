// src/components/spacePiratesArena/practice/PracticeHudOverlay.tsx
// Minimal unobtrusive Practice Mode in-match HUD overlay with full tactical UI parity:
//  - Optional compact right-side Practice Combat Telemetry readout docked beneath ArenaMatchHud trigger
//  - SQUAD mode: 1-5 hotkeys hot-swap piloted ships without bottom flight screen boxes
//  - FULL_FLEET mode: Flagship 4 nav stance ToggleGroup, Assume Control, and Esc release to RTS
// All Practice configuration controls live inside the unified Practice Pause Menu (ArenaMatchHud).
// Input Safety: NEVER binds Space or Shift; gates 1-5 & Esc when any Dialog/modal is open.
import React, { useEffect } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  Activity,
  Compass,
  FlaskConical,
  Gamepad2,
  LogOut,
} from 'lucide-react';
import {
  FlagshipNavMode,
  PracticeAction,
  type PracticeCommandInput,
  PracticeDeployScope,
  type PracticeTelemetrySnapshot,
  type SPASeatSnapshot,
  type SPAServerStateSnapshot,
} from '../../../parsers/spacePiratesArenaCodec';
import type { SPAConfigSnapshot } from '../../../services/spaService';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  ChamferButton,
  TacticalFrame,
  TacticalKeycap,
  TelemetryWell,
} from '@/components/ui/tactical';

const FLAGSHIP_NAV_OPTIONS: readonly { mode: FlagshipNavMode; label: string }[] = [
  { mode: FlagshipNavMode.Hold, label: 'Hold' },
  { mode: FlagshipNavMode.Advance, label: 'Advance' },
  { mode: FlagshipNavMode.Support, label: 'Support' },
  { mode: FlagshipNavMode.Evade, label: 'Evade' },
];

export interface PracticeHudOverlayProps {
  config: SPAConfigSnapshot;
  telemetry: PracticeTelemetrySnapshot | null;
  mySeat: SPASeatSnapshot | null;
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  /** True when ArenaMatchHud pause dialog or any other modal is open */
  isDialogOpen: boolean;
  /** Toggle visibility of compact on-canvas DPS/Accuracy/TTK dock */
  showCompactDps?: boolean;
  /** Active Practice sandbox bundle author metadata (null/empty when Live Baseline) */
  sandboxAuthorId?: number | null;
  sandboxAuthorUsername?: string | null;
  onSendCommand: (cmd: PracticeCommandInput) => void;
  onSetFlagshipNav: (mode: FlagshipNavMode) => void;
}

function unitSeqIdFromString(id: string): number {
  if (!id) return 0;
  const raw = id.startsWith('a') ? id.slice(1) : id;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export const PracticeHudOverlay: React.FC<PracticeHudOverlayProps> = ({
  telemetry,
  mySeat,
  latestStateRef,
  isDialogOpen,
  showCompactDps = true,
  sandboxAuthorId = null,
  sandboxAuthorUsername = null,
  onSendCommand,
  onSetFlagshipNav,
}) => {
  const deployScope = telemetry?.deployScope ?? PracticeDeployScope.SOLO;
  const controlledId = telemetry?.controlledEntityId ?? 0;
  const slotIds = telemetry?.squadSlotEntityIds ?? [];

  // Keys 1-5 hot-swap piloted ship in SQUAD mode (gated when any dialog/modal/input is open)
  useHotkeys(
    '1, 2, 3, 4, 5',
    (e) => {
      if (e.repeat) return;
      const idx = Number.parseInt(e.key, 10) - 1;
      if (idx < 0 || idx >= slotIds.length) return;
      const targetId = slotIds[idx];
      if (targetId > 0) {
        e.preventDefault();
        onSendCommand({
          action: PracticeAction.SWAP_CONTROLLED_ENTITY,
          targetEntityId: targetId,
        });
      }
    },
    {
      enabled: !isDialogOpen && deployScope === PracticeDeployScope.SQUAD && slotIds.length > 0,
      enableOnFormTags: false,
    },
    [isDialogOpen, deployScope, slotIds, onSendCommand]
  );

  // Esc releases direct ship control back to RTS view in FULL_FLEET (gated when dialog is closed)
  useEffect(() => {
    if (isDialogOpen || deployScope !== PracticeDeployScope.FULL_FLEET || controlledId === 0) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      if (document.pointerLockElement) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }
      onSendCommand({ action: PracticeAction.RELEASE_DIRECT_CONTROL });
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDialogOpen, deployScope, controlledId, onSendCommand]);

  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const liveUnits = latestStateRef.current?.units ?? [];

  const handleAssumeAnyFriendly = () => {
    const mySeatIdx = mySeat?.seatIndex ?? 0;
    const friendlies = liveUnits.filter((u) => u.seatIndex === mySeatIdx);
    const flagship = friendlies.find((u) => u.isBase && u.unitType === 'flagship');
    const chosen = flagship ?? friendlies[0];
    if (!chosen) return;
    const seq = unitSeqIdFromString(chosen.id);
    if (seq > 0) {
      onSendCommand({
        action: PracticeAction.SWAP_CONTROLLED_ENTITY,
        targetEntityId: seq,
      });
    }
  };

  return (
    <>
      {/* Persistent Sandbox Bundle Indicator Pill (top-left whenever sandbox_author_id is active) */}
      {sandboxAuthorId != null && sandboxAuthorId > 0 && (
        <div
          aria-label="Active Sandbox Bundle"
          className="fixed top-3 left-3 z-30 pointer-events-none select-none"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/80 bg-amber-950/90 px-3 py-1 font-mono text-[11px] font-extrabold uppercase tracking-[0.1em] text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.35)]">
            <FlaskConical className="size-3.5 text-amber-300 shrink-0" />
            <span>
              SANDBOX: @{sandboxAuthorUsername || `dev_${sandboxAuthorId}`}
            </span>
          </div>
        </div>
      )}

      {/* Optional Compact Right-Side Practice Combat Telemetry Dock (under ArenaMatchHud trigger pill) */}
      {showCompactDps && telemetry && (
        <div
          aria-label="Practice Combat Telemetry"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onWheel={stopBubble}
          onContextMenu={stopBubble}
          className="fixed top-14 right-3 z-20 w-[238px] pointer-events-auto select-none"
        >
          <TacticalFrame
            variant="well"
            chamfer="sm"
            accent="amber"
            headerLeft={
              <span className="inline-flex items-center gap-1 text-[10px] text-[var(--spa-amber-hot)]">
                <Activity className="size-3" />
                <span>Telemetry</span>
              </span>
            }
            headerRight={<span className="text-[8px] text-[var(--spa-text-muted)]">5s WIN</span>}
            contentClassName="p-2"
          >
            <div className="grid grid-cols-2 gap-1.5">
              <TelemetryWell tone="emerald" compact label="DPS Out">
                <div className="text-[12px] font-extrabold text-[var(--spa-emerald)]">
                  {telemetry.dpsDealt.toFixed(1)}
                </div>
              </TelemetryWell>
              <TelemetryWell tone="danger" compact label="DPS In">
                <div className="text-[12px] font-extrabold text-[var(--spa-danger)]">
                  {telemetry.dpsTaken.toFixed(1)}
                </div>
              </TelemetryWell>
              <TelemetryWell tone="cyan" compact label="Accuracy">
                <div className="text-[12px] font-extrabold text-[var(--spa-cyan)]">
                  {telemetry.hitAccuracyPct.toFixed(1)}%
                </div>
              </TelemetryWell>
              <TelemetryWell tone="amber" compact label="Last TTK">
                <div className="text-[12px] font-extrabold text-[var(--spa-amber-hot)]">
                  {telemetry.lastTtkMs > 0 ? `${(telemetry.lastTtkMs / 1000).toFixed(2)}s` : '—'}
                </div>
              </TelemetryWell>
            </div>
          </TacticalFrame>
        </div>
      )}

      {/* FULL FLEET MODE BOTTOM HUD: Flagship 4 Nav Stances + Click-to-Pilot / Esc Release */}
      {deployScope === PracticeDeployScope.FULL_FLEET && (
        <div
          aria-label="Practice Full Fleet Command Bar"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onWheel={stopBubble}
          onContextMenu={stopBubble}
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 pointer-events-auto select-none"
        >
          <TacticalFrame
            variant="well"
            chamfer="sm"
            accent="cyan"
            contentClassName="px-3 py-1.5 flex flex-wrap items-center justify-center gap-2.5 font-mono"
          >
            <div className="flex items-center gap-1.5">
              <Compass className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
              <span className="text-[9px] uppercase tracking-wider text-[var(--spa-text-secondary)]">
                Flagship Nav:
              </span>
              <ToggleGroup
                multiple={false}
                spacing={1}
                value={
                  mySeat?.flagshipNavMode !== undefined ? [String(mySeat.flagshipNavMode)] : []
                }
                onValueChange={(vals) => {
                  if (vals.length === 0) return;
                  onSetFlagshipNav(Number(vals[0]) as FlagshipNavMode);
                }}
                aria-label="Flagship Navigation Stance"
                className="flex items-center gap-1"
              >
                {FLAGSHIP_NAV_OPTIONS.map((opt) => (
                  <ToggleGroupItem
                    key={opt.mode}
                    value={String(opt.mode)}
                    className="h-6 px-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[9px] font-bold uppercase text-[var(--spa-text-secondary)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                  >
                    {opt.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            <div className="h-4 w-px bg-[var(--spa-border-dim)]" />

            {controlledId > 0 ? (
              <ChamferButton
                type="button"
                variant="primary"
                size="xs"
                onClick={() => onSendCommand({ action: PracticeAction.RELEASE_DIRECT_CONTROL })}
                className="h-7"
              >
                <LogOut className="size-3" />
                <span>Release Direct Control</span>
                <TacticalKeycap hotkey="ESC" size="xs" tone="amber" className="ml-0.5" />
              </ChamferButton>
            ) : (
              <div className="flex items-center gap-2">
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={handleAssumeAnyFriendly}
                  className="h-7"
                >
                  <Gamepad2 className="size-3 text-[var(--spa-emerald)]" />
                  <span>Assume Control</span>
                </ChamferButton>
                <span className="text-[9px] text-[var(--spa-text-muted)] hidden md:inline">
                  Click any friendly ship to pilot · Hold RMB for Radial Deploy · Scroll to flip Bat I/II
                </span>
              </div>
            )}
          </TacticalFrame>
        </div>
      )}
    </>
  );
};
