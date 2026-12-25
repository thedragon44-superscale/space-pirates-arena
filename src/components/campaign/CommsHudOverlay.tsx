// src/components/campaign/CommsHudOverlay.tsx
// Non-Blocking Dual-Mode Narrative Overlay (Mode 2: Live Combat Comms-HUD):
// - Positioned in a dedicated top-center banner/card slot with explicit horizontal clearance
//   from all commander/fleet status panels and completely clear of the bottom 4x5 squad dock.
// - Respects persisted match_dialogue_enabled: when disabled, immediately suppresses popup
//   rendering, voice/chirp playback, and audio ducking without blocking WebGL gameplay.
// - Strictly pointer-events-none and non-focusable: NEVER steals keyboard/mouse focus.
import React, { useEffect, useRef, useState } from 'react';
import { narrativeAudio } from '../../audio/narrativeAudio';
import { useSettingsStore } from '../../config/settingsStore';
import { SPACommsEventSnapshot } from '../../parsers/spacePiratesArenaCodec';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import {
  buildSpriteTransformStyle,
  getFactionTheme,
  parseCommsFramingJson,
} from './factionStyles';
import { TacticalFrame } from '@/components/ui/tactical';

export interface CommsHudOverlayProps {
  incomingEvent: SPACommsEventSnapshot | null;
  topOffsetPx?: number;
  bottomOffsetPx?: number; // kept optional for caller compatibility
  /** Bypass player match_dialogue_enabled setting (used by Admin Studio Live Test preview). */
  forceShow?: boolean;
}

export const CommsHudOverlay: React.FC<CommsHudOverlayProps> = ({
  incomingEvent,
  topOffsetPx = 12,
  forceShow = false,
}) => {
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const dialogueActive = forceShow || matchDialogueEnabled;
  const [activeEvent, setActiveEvent] = useState<SPACommsEventSnapshot | null>(null);
  const [visibleChars, setVisibleChars] = useState<number>(0);
  const activePriorityRef = useRef<number>(-999);
  const cancelPlaybackRef = useRef<(() => void) | null>(null);
  const lastHandledIdRef = useRef<number>(0);

  // Immediately silence & dismiss Comms-HUD when match_dialogue_enabled is toggled off
  useEffect(() => {
    if (!dialogueActive) {
      cancelPlaybackRef.current?.();
      cancelPlaybackRef.current = null;
      narrativeAudio.stop();
      activePriorityRef.current = -999;
      setActiveEvent(null);
      setVisibleChars(0);
    }
  }, [dialogueActive]);

  useEffect(() => {
    if (!incomingEvent || incomingEvent.eventId === lastHandledIdRef.current) return;

    // Mark seen even while muted/disabled so toggling dialogue back on doesn't replay stale lines
    if (!dialogueActive) {
      lastHandledIdRef.current = incomingEvent.eventId;
      return;
    }

    // Allow higher-or-equal priority events to preempt active low-priority chatter;
    // mark suppressed lower-priority events as handled so they don't replay after activeEvent finishes.
    if (activeEvent && incomingEvent.priority < activePriorityRef.current) {
      lastHandledIdRef.current = incomingEvent.eventId;
      return;
    }

    lastHandledIdRef.current = incomingEvent.eventId;
    activePriorityRef.current = incomingEvent.priority;
    cancelPlaybackRef.current?.();

    setActiveEvent(incomingEvent);
    setVisibleChars(0);

    const handle = narrativeAudio.playVoiceLine({
      audioPath: incomingEvent.audioPath,
      dialogueText: incomingEvent.dialogueText,
      fallbackDurationMs: incomingEvent.durationMs,
      radioFilter: true,
      isMatchDialogue: !forceShow,
      onComplete: () => {
        setActiveEvent((cur) => (cur?.eventId === incomingEvent.eventId ? null : cur));
        activePriorityRef.current = -999;
      },
    });
    cancelPlaybackRef.current = handle.cancel;
  }, [incomingEvent, activeEvent, dialogueActive, forceShow]);

  // Crisp rapid typewriter reveal for non-blocking comms banner
  useEffect(() => {
    if (!activeEvent || !dialogueActive) return;
    const total = activeEvent.dialogueText.length;
    if (total === 0) return;

    const start = performance.now();
    let raf = 0;
    let lastChars = 0;
    const step = (now: number) => {
      const next = Math.min(total, Math.floor(((now - start) / 1000) * 75));
      if (next !== lastChars) {
        lastChars = next;
        setVisibleChars(next);
      }
      if (next < total) {
        raf = window.requestAnimationFrame(step);
      }
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [activeEvent, dialogueActive]);

  // Ensure audio ducking releases cleanly on unmount
  useEffect(() => {
    return () => {
      cancelPlaybackRef.current?.();
      narrativeAudio.stop();
    };
  }, []);

  if (!dialogueActive || !activeEvent) return null;

  const theme = getFactionTheme(activeEvent.frameStyle);
  const isEnemy = activeEvent.side === 'enemy';
  const portraitFraming = parseCommsFramingJson(activeEvent.framingJson, isEnemy);

  return (
    <div
      aria-live="polite"
      tabIndex={-1}
      className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 w-[min(28rem,calc(100vw-2rem))] lg:w-[min(28rem,calc(100vw-36rem))] min-w-[260px] select-none"
      style={{ top: Math.max(8, topOffsetPx) }}
    >
      <TacticalFrame
        variant="bulkhead"
        chamfer="md"
        accent={isEnemy ? 'magenta' : 'cyan'}
        factionColor={theme.accentHex}
        contentClassName="bg-[rgba(10,14,24,0.95)]"
      >
        <div
          className={`flex items-stretch gap-3 p-2.5 pl-3.5 ${
            isEnemy ? 'flex-row-reverse text-right' : ''
          }`}
        >
          {/* Portrait Thumbnail */}
          <div className="relative w-14 h-16 spa-chamfer-sm overflow-hidden border border-[var(--spa-border-bright)] shrink-0 bg-[#04070d]">
            {activeEvent.portraitPath ? (
              <img
                src={resolveNarrativeMediaUrl(activeEvent.portraitPath)}
                alt={activeEvent.characterName}
                className="w-full h-full object-cover object-top"
                style={buildSpriteTransformStyle(portraitFraming)}
                draggable={false}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-[var(--spa-text-muted)]">
                COMMS
              </div>
            )}
            <span
              className="absolute bottom-0.5 right-0.5 size-2"
              style={{ backgroundColor: theme.accentHex }}
            />
          </div>

          {/* Dialogue Copy */}
          <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
            <div className={`flex items-center gap-1.5 ${isEnemy ? 'justify-end' : 'justify-start'}`}>
              <span
                className={`font-display text-xs font-extrabold uppercase tracking-wider truncate ${theme.nameClass}`}
              >
                {activeEvent.characterName || (isEnemy ? 'Hostile Commander' : 'Fleet XO')}
              </span>
              <span
                className={`h-4 px-1.5 inline-flex items-center spa-chamfer-sm border font-mono text-[9px] font-bold uppercase shrink-0 ${
                  isEnemy
                    ? 'bg-[var(--spa-magenta-dim)] border-[var(--spa-border-magenta)] text-[#ff8ac0]'
                    : 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]'
                }`}
              >
                {isEnemy ? 'HOSTILE' : 'ALLY'}
              </span>
            </div>

            <p className="text-xs text-[var(--spa-text-primary)] leading-snug font-sans mt-0.5 line-clamp-2">
              {activeEvent.dialogueText.slice(0, visibleChars)}
            </p>

            <div
              className={`mt-1 flex items-center gap-2 text-[9px] font-mono text-[var(--spa-text-muted)] ${
                isEnemy ? 'justify-end' : 'justify-start'
              }`}
            >
              <span className="inline-flex items-end gap-0.5 h-2.5">
                <span className="w-0.5 h-2" style={{ backgroundColor: theme.accentHex }} />
                <span className="w-0.5 h-2.5" style={{ backgroundColor: theme.accentHex }} />
                <span className="w-0.5 h-1.5" style={{ backgroundColor: theme.accentHex }} />
              </span>
              <span className="uppercase tracking-wider">
                {activeEvent.triggerKey.replace(/_/g, ' ')}
              </span>
            </div>
          </div>
        </div>
      </TacticalFrame>
    </div>
  );
};
