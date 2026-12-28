// src/components/comms/FleetCommsModal.tsx
// Centered 3-Pane Tactical Modal shell for Fleet Comms.
// Stays mounted at z-40 (zero unmount of Arena Lobby / Map Builder) and toggles visibility via CSS.
// Uses a flat translucent scrim (zero backdrop-filter) to preserve WebGL2 canvas performance.
import React, { useEffect, useState } from 'react';
import { Hash, Lock, Radio, Shield, Users, Wifi, WifiOff, X } from 'lucide-react';
import type { PlayerSession } from '../../services/walletService';
import { useCommsRealtimeStore } from '../../services/commsSocialService';
import { useCommsUiStore } from '../../stores/useCommsUiStore';
import { E2EECommsView } from './E2EECommsView';
import { TacticalFrame } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';

export interface FleetCommsModalProps {
  player: PlayerSession;
  /** True while an active match/cutscene hides GlobalNavHeader (hideNavCount > 0). */
  disabled?: boolean;
  onJoinArenaRoom?: (roomId: string) => void;
}

function hasOpenNestedOverlay(): boolean {
  if (typeof document === 'undefined') return false;
  // Detect any open Base UI Dialog / Popover / AlertDialog other than this modal shell
  const openDialogs = document.querySelectorAll(
    '[role="dialog"]:not([data-comms-modal="true"]), [role="alertdialog"], [data-slot="popover-content"], [data-popup-open]'
  );
  for (const el of openDialogs) {
    if (el instanceof HTMLElement && el.offsetParent !== null) {
      return true;
    }
  }
  return false;
}

export const FleetCommsModal: React.FC<FleetCommsModalProps> = ({
  player,
  disabled = false,
  onJoinArenaRoom,
}) => {
  const modalOpen = useCommsUiStore((s) => s.modalOpen);
  const activeTarget = useCommsUiStore((s) => s.activeTarget);
  const closeModal = useCommsUiStore((s) => s.closeModal);
  const openModal = useCommsUiStore((s) => s.openModal);
  const requestSearchFocus = useCommsUiStore((s) => s.requestSearchFocus);
  const wsConnected = useCommsRealtimeStore((s) => s.wsConnected);

  const signalAccent: 'cyan' | 'amber' | 'emerald' =
    activeTarget?.kind === 'party'
      ? 'amber'
      : activeTarget?.kind === 'dm' && activeTarget.mode === 'e2ee'
        ? 'emerald'
        : 'cyan';

  const modeChip =
    activeTarget?.kind === 'party'
      ? {
          label: 'PARTY',
          Icon: Users,
          cls: 'border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] bg-[var(--spa-amber-dim)]',
        }
      : activeTarget?.kind === 'group'
        ? {
            label: 'GROUP TLS',
            Icon: Hash,
            cls: 'border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)] bg-[var(--spa-cyan-dim)]',
          }
        : activeTarget?.kind === 'dm' && activeTarget.mode === 'e2ee'
          ? {
              label: 'E2EE',
              Icon: Lock,
              cls: 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]',
            }
          : activeTarget?.kind === 'dm'
            ? {
                label: 'STD TLS',
                Icon: Shield,
                cls: 'border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)] bg-[var(--spa-cyan-dim)]',
              }
            : null;

  const visible = modalOpen && !disabled;
  // Lazy-mount E2EECommsView on first open for the active player, then keep mounted for instant re-open.
  const [openedForPlayerId, setOpenedForPlayerId] = useState<number | null>(
    modalOpen ? player.id : null
  );
  useEffect(() => {
    if (modalOpen && openedForPlayerId !== player.id) {
      setOpenedForPlayerId(player.id);
    }
  }, [modalOpen, player.id, openedForPlayerId]);
  const shouldMountBody = modalOpen || openedForPlayerId === player.id;

  // Global hotkeys: Escape closes modal (unless a nested Dialog/Popover is open);
  // Ctrl+K / Cmd+K opens modal and focuses Left Rail search input.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (disabled) return;

      const isModK = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k';
      if (isModK) {
        if (hasOpenNestedOverlay()) return;
        e.preventDefault();
        openModal();
        requestSearchFocus();
        return;
      }

      if (e.key === 'Escape' && modalOpen) {
        if (hasOpenNestedOverlay()) return;
        e.preventDefault();
        closeModal();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [disabled, modalOpen, openModal, closeModal, requestSearchFocus]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fleet Comms Tactical Terminal"
      aria-hidden={!visible}
      data-comms-modal="true"
      className={cn(
        'fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 spa-snap',
        visible
          ? 'opacity-100 pointer-events-auto visible'
          : 'opacity-0 pointer-events-none invisible'
      )}
    >
      {/* Flat translucent scrim — strictly zero backdrop-filter over WebGL2 */}
      <div
        aria-hidden="true"
        onClick={closeModal}
        className="fixed inset-0 bg-black/78"
      />

      {/* Centered Tactical Bulkhead Shell */}
      <TacticalFrame
        variant="bulkhead"
        chamfer="lg"
        accent={signalAccent}
        headerLeft={
          <div className="flex items-center gap-2 min-w-0 select-none">
            <Radio
              className={cn(
                'size-3.5 shrink-0',
                signalAccent === 'amber'
                  ? 'text-[var(--spa-amber)]'
                  : signalAccent === 'emerald'
                    ? 'text-[var(--spa-emerald)]'
                    : 'text-[var(--spa-cyan)]'
              )}
            />
            <span className="truncate tracking-[0.14em]">Fleet Comms</span>
            <span className="hidden sm:inline-flex spa-comms-chip px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-[var(--spa-text-secondary)]">
              Ctrl+K
            </span>
            <span
              className={cn(
                'inline-flex spa-comms-chip px-1.5 py-0.5 text-[9px] uppercase tracking-wider',
                wsConnected
                  ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                  : 'border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] bg-[var(--spa-amber-dim)]'
              )}
            >
              {wsConnected ? <Wifi className="size-2.5" /> : <WifiOff className="size-2.5" />}
              <span>{wsConnected ? 'Live' : 'Sync'}</span>
            </span>
            {modeChip && (
              <span
                className={cn(
                  'hidden md:inline-flex spa-comms-chip px-1.5 py-0.5 text-[9px] uppercase tracking-wider',
                  modeChip.cls
                )}
              >
                <modeChip.Icon className="size-2.5" />
                <span>{modeChip.label}</span>
              </span>
            )}
          </div>
        }
        headerRight={
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close Fleet Comms Modal"
            className="inline-flex items-center justify-center size-6 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-danger)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] spa-snap cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        }
        style={{
          maxWidth: 'min(var(--spa-layout-modal-max-w, 1140px), 94vw)',
          maxHeight: 'min(var(--spa-layout-modal-max-h, 820px), 86vh)',
          transform: visible ? 'scale(var(--spa-layout-modal-scale, 1))' : 'scale(0.99)',
          boxShadow: 'var(--spa-shadow-hard-lg)',
        }}
        className="relative z-10 w-[94vw] h-[84vh] spa-snap"
        contentClassName="overflow-hidden"
      >
        {/* Modal Body */}
        <div className="flex-1 min-h-0 overflow-hidden">
          {shouldMountBody && (
            <E2EECommsView
              player={player}
              drawerMode
              isVisible={visible}
              exitLabel="Close Comms"
              onExit={closeModal}
              onJoinArenaRoom={onJoinArenaRoom}
            />
          )}
        </div>
      </TacticalFrame>
    </div>
  );
};
