// src/components/common/FullscreenGateOverlay.tsx
import React, { useEffect, useRef } from 'react';
import { AlertTriangle, LogOut, Maximize2, ShieldAlert } from 'lucide-react';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';

export interface FullscreenGateOverlayProps {
  visible: boolean;
  fsError: string | null;
  username?: string;
  onResumeFullscreen: () => Promise<boolean> | void;
  onLogout: () => Promise<void> | void;
}

export const FullscreenGateOverlay: React.FC<FullscreenGateOverlayProps> = ({
  visible,
  fsError,
  username,
  onResumeFullscreen,
  onLogout,
}) => {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const resumeBtnRef = useRef<HTMLButtonElement | null>(null);
  const logoutBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!visible) return;

    resumeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as Node | null;
      const insideOverlay = Boolean(target && overlayRef.current?.contains(target));

      if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        if (document.activeElement === resumeBtnRef.current) {
          logoutBtnRef.current?.focus();
        } else {
          resumeBtnRef.current?.focus();
        }
        return;
      }

      if ((e.key === 'Enter' || e.key === ' ') && insideOverlay) {
        return;
      }

      // Block underlying viewport/match hotkeys while gated without touching WebSocket or WebGL2 state.
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [visible]);

  if (!visible) {
    return null;
  }

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="fullscreen-gate-title"
      aria-describedby="fullscreen-gate-desc"
      className="fixed inset-0 z-[9999] bg-black/95 backdrop-blur-md pointer-events-auto flex items-center justify-center p-4 sm:p-6 select-none"
    >
      <TacticalFrame
        variant="bulkhead"
        chamfer="lg"
        accent="cyan"
        className="w-full max-w-md shadow-[0_24px_72px_rgba(0,0,0,0.92)]"
        contentClassName="p-6 sm:p-7 gap-5"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--spa-border-dim)] pb-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-[var(--spa-cyan)]">
              <ShieldAlert className="size-3.5 shrink-0" />
              <span>Display Lock Active</span>
            </div>
            <h2
              id="fullscreen-gate-title"
              className="font-display text-xl font-extrabold uppercase tracking-[0.14em] text-[var(--spa-text-primary)]"
            >
              FULLSCREEN REQUIRED
            </h2>
          </div>

          {username && (
            <span className="px-2 py-0.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.88)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] shrink-0">
              {username}
            </span>
          )}
        </div>

        <p
          id="fullscreen-gate-desc"
          className="text-xs font-mono leading-relaxed text-[var(--spa-text-secondary)]"
        >
          Space Pirates Arena requires fullscreen mode to keep the tactical HUD aligned.
        </p>

        {fsError && (
          <div
            role="alert"
            className="flex items-start gap-2 px-3.5 py-2.5 spa-chamfer-sm border border-[var(--spa-border-magenta)] bg-[rgba(42,10,24,0.85)] text-[#ffd0e2] text-xs font-mono leading-relaxed"
          >
            <AlertTriangle className="size-3.5 shrink-0 mt-0.5 text-[var(--spa-magenta)]" />
            <span>{fsError}</span>
          </div>
        )}

        <div className="flex flex-col gap-2.5 pt-1">
          <ChamferButton
            ref={resumeBtnRef}
            type="button"
            variant="primary"
            size="lg"
            onClick={() => {
              void onResumeFullscreen();
            }}
            className="w-full"
          >
            <Maximize2 className="size-4 shrink-0" />
            <span>RESUME FULLSCREEN</span>
          </ChamferButton>

          <ChamferButton
            ref={logoutBtnRef}
            type="button"
            variant="danger"
            size="md"
            onClick={() => {
              void onLogout();
            }}
            className="w-full"
          >
            <LogOut className="size-3.5 shrink-0" />
            <span>LOG OUT</span>
          </ChamferButton>
        </div>
      </TacticalFrame>
    </div>
  );
};
