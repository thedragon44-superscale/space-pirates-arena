// src/components/comms/FleetCommsModal.tsx
// Centered 3-Pane Tactical Modal shell for Fleet Comms.
// Stays mounted at z-40 (zero unmount of Arena Lobby / Map Builder) and toggles visibility via CSS.
// Uses a flat translucent scrim (zero backdrop-filter) to preserve WebGL2 canvas performance.
import React, { useEffect, useState } from 'react';
import { Radio, X } from 'lucide-react';
import type { PlayerSession } from '../../services/walletService';
import { useCommsUiStore } from '../../stores/useCommsUiStore';
import { E2EECommsView } from './E2EECommsView';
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
  const closeModal = useCommsUiStore((s) => s.closeModal);
  const openModal = useCommsUiStore((s) => s.openModal);
  const requestSearchFocus = useCommsUiStore((s) => s.requestSearchFocus);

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
        'fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 transition-opacity duration-150',
        visible
          ? 'opacity-100 pointer-events-auto visible'
          : 'opacity-0 pointer-events-none invisible'
      )}
    >
      {/* Flat translucent scrim — strictly zero backdrop-filter over WebGL2 */}
      <div
        aria-hidden="true"
        onClick={closeModal}
        className="fixed inset-0 bg-black/75"
      />

      {/* Centered Tactical Bulkhead Shell */}
      <section
        className={cn(
          'relative z-10 w-[92vw] max-w-[1140px] h-[82vh] max-h-[820px] flex flex-col overflow-hidden',
          'bg-[var(--spa-bg-obsidian)] border border-[rgba(0,229,255,0.3)]',
          'shadow-[0_24px_68px_rgba(0,0,0,0.9)] transition-transform duration-150',
          visible ? 'scale-100' : 'scale-[0.985]'
        )}
      >
        {/* Specular hairline accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[1px] bg-[linear-gradient(90deg,rgba(0,229,255,0.6)_0%,rgba(16,232,152,0.5)_50%,rgba(255,157,0,0.45)_100%)]"
        />

        {/* Compact Modal Header Bar */}
        <header className="shrink-0 h-9 px-3.5 bg-[var(--spa-bg-deck)] border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-2 select-none">
          <div className="flex items-center gap-2 min-w-0">
            <Radio className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
            <span className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--spa-text-primary)] truncate">
              Fleet Comms
            </span>
            <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[9px] font-mono uppercase tracking-wider text-[var(--spa-text-muted)] border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)]">
              Ctrl+K
            </span>
          </div>

          <button
            type="button"
            onClick={closeModal}
            aria-label="Close Fleet Comms Modal"
            className="inline-flex items-center justify-center size-6 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-danger)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] spa-snap cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </header>

        {/* Modal Body */}
        <div className="flex-1 min-h-0 overflow-hidden">
          {shouldMountBody && (
            <E2EECommsView
              player={player}
              drawerMode
              exitLabel="Close Comms"
              onExit={closeModal}
              onJoinArenaRoom={onJoinArenaRoom}
            />
          )}
        </div>
      </section>
    </div>
  );
};
