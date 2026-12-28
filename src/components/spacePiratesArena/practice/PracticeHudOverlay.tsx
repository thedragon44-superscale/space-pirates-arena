// src/components/spacePiratesArena/practice/PracticeHudOverlay.tsx
// Modular Practice Mode in-match HUD overlay:
//  - Left collapsible PracticeControlDrawer
//  - Right-side Practice Telemetry Readout docked directly beneath the ArenaMatchHud pill
//  - SQUAD mode: 5-slot squad cards (1-5 hot-swap + click) & 8-doctrine Squad Lead bar
//  - FULL_FLEET mode: Flagship 4 nav stance buttons, Assume Control, and Esc release to RTS
// Input Safety: NEVER binds Space or Shift; gates 1-5 & Esc when any Dialog/modal is open.
import React, { useEffect } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  Activity,
  Compass,
  Gamepad2,
  LogOut,
  Shield,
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
import type { LoreAISnapshot, SPAConfigSnapshot } from '../../../services/spaService';
import { PracticeControlDrawer } from './PracticeControlDrawer';

const SQUAD_DOCTRINES: readonly { key: string; label: string }[] = [
  { key: 'nearest_threat', label: 'Skirmish' },
  { key: 'base_defense', label: 'Defend Base' },
  { key: 'assault_base', label: 'Assault Base' },
  { key: 'defend_flagship', label: 'Defend Flag' },
  { key: 'assault_flagship', label: 'Hunt Flag' },
  { key: 'escort_harvesters', label: 'Escort Harv' },
  { key: 'raid_harvesters', label: 'Raid Harv' },
  { key: 'map_control', label: 'Map Control' },
];

const FLAGSHIP_NAV_OPTIONS: readonly { mode: FlagshipNavMode; label: string }[] = [
  { mode: FlagshipNavMode.Hold, label: 'Hold' },
  { mode: FlagshipNavMode.Advance, label: 'Advance' },
  { mode: FlagshipNavMode.Support, label: 'Support' },
  { mode: FlagshipNavMode.Evade, label: 'Evade' },
];

export interface PracticeHudOverlayProps {
  config: SPAConfigSnapshot;
  loreAI: LoreAISnapshot | null;
  telemetry: PracticeTelemetrySnapshot | null;
  mySeat: SPASeatSnapshot | null;
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  arenaWidth: number;
  arenaHeight: number;
  /** True when ArenaMatchHud pause dialog or any other modal is open */
  isDialogOpen: boolean;
  onSendCommand: (cmd: PracticeCommandInput) => void;
  onSetFlagshipNav: (mode: FlagshipNavMode) => void;
  onOpenStaging: () => void;
}

function unitSeqIdFromString(id: string): number {
  if (!id) return 0;
  const raw = id.startsWith('a') ? id.slice(1) : id;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export const PracticeHudOverlay: React.FC<PracticeHudOverlayProps> = ({
  config,
  loreAI,
  telemetry,
  mySeat,
  latestStateRef,
  arenaWidth,
  arenaHeight,
  isDialogOpen,
  onSendCommand,
  onSetFlagshipNav,
  onOpenStaging,
}) => {
  const deployScope = telemetry?.deployScope ?? PracticeDeployScope.SOLO;
  const controlledId = telemetry?.controlledEntityId ?? 0;
  const slotIds = telemetry?.squadSlotEntityIds ?? [];
  const activeDoctrine = telemetry?.activeSquadDoctrine || 'nearest_threat';
  const enforceChain = telemetry?.enforceChainOfCommand ?? false;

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
  const unitBySeqId = new Map<number, (typeof liveUnits)[number]>();
  for (let i = 0; i < liveUnits.length; i++) {
    const u = liveUnits[i];
    const seq = unitSeqIdFromString(u.id);
    if (seq > 0) unitBySeqId.set(seq, u);
  }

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
      {/* Collapsible Left-Side Practice Control Drawer */}
      <PracticeControlDrawer
        config={config}
        loreAI={loreAI}
        telemetry={telemetry}
        arenaWidth={arenaWidth}
        arenaHeight={arenaHeight}
        onSendCommand={onSendCommand}
        onOpenStaging={onOpenStaging}
      />

      {/* Right-Side Practice Telemetry Readout docked beneath ArenaMatchHud top-right pill */}
      {telemetry && (
        <div
          aria-label="Practice Combat Telemetry"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onWheel={stopBubble}
          onContextMenu={stopBubble}
          className="fixed top-12 right-3 z-20 w-[230px] bg-[#070a12]/92 border border-[#2b3040] px-2.5 py-2 shadow-[3px_3px_0px_#000000] font-mono pointer-events-auto select-none"
        >
          <div className="flex items-center justify-between text-[9px] uppercase tracking-[0.14em] text-[#ffb000] font-bold mb-1.5">
            <span className="inline-flex items-center gap-1">
              <Activity className="size-3" />
              <span>Practice Telemetry</span>
            </span>
            <span className="text-slate-400">5s WIN</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px] spa-tabular">
            <div className="bg-[#0c111d] border border-[#222a3a] px-2 py-1">
              <div className="text-[8px] uppercase text-slate-400">DPS Dealt</div>
              <div className="text-[12px] font-extrabold text-[#22f59e]">
                {telemetry.dpsDealt.toFixed(1)}
              </div>
            </div>
            <div className="bg-[#0c111d] border border-[#222a3a] px-2 py-1">
              <div className="text-[8px] uppercase text-slate-400">DPS Taken</div>
              <div className="text-[12px] font-extrabold text-[#ff3b5c]">
                {telemetry.dpsTaken.toFixed(1)}
              </div>
            </div>
            <div className="bg-[#0c111d] border border-[#222a3a] px-2 py-1">
              <div className="text-[8px] uppercase text-slate-400">Accuracy</div>
              <div className="text-[12px] font-extrabold text-[#00e5ff]">
                {telemetry.hitAccuracyPct.toFixed(1)}%
              </div>
            </div>
            <div className="bg-[#0c111d] border border-[#222a3a] px-2 py-1">
              <div className="text-[8px] uppercase text-slate-400">Last TTK</div>
              <div className="text-[12px] font-extrabold text-[#ffb000]">
                {telemetry.lastTtkMs > 0 ? `${(telemetry.lastTtkMs / 1000).toFixed(2)}s` : '—'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SQUAD MODE BOTTOM HUD: 5-Slot Hot-Swap Cards + 8-Doctrine Squad Lead Bar */}
      {deployScope === PracticeDeployScope.SQUAD && slotIds.length > 0 && (
        <div
          aria-label="Practice Squad Control Bar"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onWheel={stopBubble}
          onContextMenu={stopBubble}
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 max-w-[94vw] flex flex-col items-center gap-1.5 pointer-events-auto select-none"
        >
          {/* 8-Doctrine Bar */}
          <div className="bg-[#070a12]/94 border border-[#2b3040] px-2 py-1 shadow-[3px_3px_0px_#000000] flex flex-wrap items-center justify-center gap-1 font-mono">
            {enforceChain ? (
              <span className="px-2 py-0.5 text-[9px] uppercase tracking-wider text-[#ffb000] inline-flex items-center gap-1">
                <Shield className="size-3" />
                <span>Strict Chain-of-Command Active (Officer AI Governs Doctrines)</span>
              </span>
            ) : (
              <>
                <span className="text-[9px] uppercase tracking-wider text-[#00e5ff] px-1 font-bold">
                  Squad Lead:
                </span>
                {SQUAD_DOCTRINES.map((d) => {
                  const active = activeDoctrine === d.key;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() =>
                        onSendCommand({
                          action: PracticeAction.SET_SQUAD_DOCTRINE,
                          doctrine: d.key,
                        })
                      }
                      className={`px-2 py-0.5 text-[9px] uppercase border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#00e5ff]/25 border-[#00e5ff] text-[#00e5ff] font-bold'
                          : 'bg-black/50 border-[#2b3040] text-slate-400 hover:text-white'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </>
            )}
          </div>

          {/* 5-Slot Squad Cards (Keys 1-5 or Click) */}
          <div className="flex items-center gap-1.5">
            {slotIds.map((entityId, idx) => {
              const u = entityId > 0 ? unitBySeqId.get(entityId) : undefined;
              const isPiloted = entityId > 0 && entityId === controlledId;
              const alive = Boolean(u);
              const unitCfg = u ? config.units[u.unitType] : undefined;
              const hullPct =
                u && u.hullBase > 0
                  ? Math.max(
                      0,
                      Math.min(
                        100,
                        Math.round(
                          ((u.unifiedVitals ? u.unifiedHull : u.hull.front) / u.hullBase) * 100
                        )
                      )
                    )
                  : 0;
              const shieldPct =
                u && u.shieldBase > 0
                  ? Math.max(
                      0,
                      Math.min(
                        100,
                        Math.round(
                          ((u.unifiedVitals ? u.unifiedShield : u.shields.front) / u.shieldBase) *
                            100
                        )
                      )
                    )
                  : 0;

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!alive}
                  onClick={() => {
                    if (entityId > 0) {
                      onSendCommand({
                        action: PracticeAction.SWAP_CONTROLLED_ENTITY,
                        targetEntityId: entityId,
                      });
                    }
                  }}
                  className={`w-[122px] p-2 border text-left font-mono shadow-[3px_3px_0px_#000000] transition-colors ${
                    isPiloted
                      ? 'bg-[#1a1508]/95 border-[#ffb000] text-white cursor-pointer'
                      : alive
                        ? 'bg-[#070a12]/94 border-[#2b3040] hover:border-[#00e5ff] text-slate-200 cursor-pointer'
                        : 'bg-[#070a12]/70 border-[#ff3b5c]/40 text-slate-500 opacity-65 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[9px] font-bold">
                    <span
                      className={`px-1 py-0.5 leading-none ${
                        isPiloted
                          ? 'bg-[#ffb000] text-black'
                          : 'bg-[#121622] border border-[#2b3040] text-slate-300'
                      }`}
                    >
                      [{idx + 1}]
                    </span>
                    <span className="truncate uppercase">
                      {isPiloted ? 'PILOTING' : alive ? 'AI WING' : 'DESTROYED'}
                    </span>
                  </div>
                  <div className="mt-1 text-[10px] font-bold uppercase truncate">
                    {unitCfg?.displayName || u?.unitType || `Slot ${idx + 1}`}
                  </div>
                  <div className="mt-1.5 flex flex-col gap-0.5">
                    <div className="h-1 bg-black/70 overflow-hidden">
                      <div
                        className="h-full bg-[#00e5ff]"
                        style={{ width: `${alive ? shieldPct : 0}%` }}
                      />
                    </div>
                    <div className="h-1 bg-black/70 overflow-hidden">
                      <div
                        className="h-full bg-[#22f59e]"
                        style={{ width: `${alive ? hullPct : 0}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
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
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-2 bg-[#070a12]/94 border border-[#2b3040] px-3 py-1.5 shadow-[3px_3px_0px_#000000] font-mono pointer-events-auto select-none"
        >
          <div className="flex items-center gap-1">
            <Compass className="size-3.5 text-[#00e5ff]" />
            <span className="text-[9px] uppercase text-slate-400 mr-1">Flagship Nav:</span>
            {FLAGSHIP_NAV_OPTIONS.map((opt) => {
              const active = mySeat?.flagshipNavMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => onSetFlagshipNav(opt.mode)}
                  className={`px-2 py-0.5 text-[9px] uppercase border cursor-pointer ${
                    active
                      ? 'bg-[#00e5ff]/25 border-[#00e5ff] text-[#00e5ff] font-bold'
                      : 'bg-black/50 border-[#2b3040] text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="h-4 w-px bg-[#2b3040]" />

          {controlledId > 0 ? (
            <button
              type="button"
              onClick={() => onSendCommand({ action: PracticeAction.RELEASE_DIRECT_CONTROL })}
              className="px-2.5 py-1 bg-[#ffb000]/20 border border-[#ffb000] text-[#ffb000] text-[10px] font-bold uppercase inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="size-3" />
              <span>Release Direct Control [ESC]</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAssumeAnyFriendly}
                className="px-2.5 py-1 bg-[#22f59e]/20 border border-[#22f59e] text-[#22f59e] text-[10px] font-bold uppercase inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Gamepad2 className="size-3" />
                <span>Assume Control</span>
              </button>
              <span className="text-[9px] text-slate-400 hidden md:inline">
                Click any friendly ship to pilot · Hold RMB for Radial Deploy · Scroll to flip Bat I/II
              </span>
            </div>
          )}
        </div>
      )}
    </>
  );
};
