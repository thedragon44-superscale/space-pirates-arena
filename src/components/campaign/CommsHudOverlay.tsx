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
import { Badge } from '@/components/ui/badge';

export interface CommsHudOverlayProps {
  incomingEvent: SPACommsEventSnapshot | null;
  topOffsetPx?: number;
  bottomOffsetPx?: number; // kept optional for caller compatibility
}

export const CommsHudOverlay: React.FC<CommsHudOverlayProps> = ({
  incomingEvent,
  topOffsetPx = 12,
}) => {
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const [activeEvent, setActiveEvent] = useState<SPACommsEventSnapshot | null>(null);
  const [visibleChars, setVisibleChars] = useState<number>(0);
  const activePriorityRef = useRef<number>(-999);
  const cancelPlaybackRef = useRef<(() => void) | null>(null);
  const lastHandledIdRef = useRef<number>(0);

  // Immediately silence & dismiss Comms-HUD when match_dialogue_enabled is toggled off
  useEffect(() => {
    if (!matchDialogueEnabled) {
      cancelPlaybackRef.current?.();
      cancelPlaybackRef.current = null;
      narrativeAudio.stop();
      activePriorityRef.current = -999;
      setActiveEvent(null);
      setVisibleChars(0);
    }
  }, [matchDialogueEnabled]);

  useEffect(() => {
    if (!incomingEvent || incomingEvent.eventId === lastHandledIdRef.current) return;

    // Mark seen even while muted/disabled so toggling dialogue back on doesn't replay stale lines
    if (!matchDialogueEnabled) {
      lastHandledIdRef.current = incomingEvent.eventId;
      return;
    }

    // Allow higher-or-equal priority events to preempt active low-priority chatter
    if (activeEvent && incomingEvent.priority < activePriorityRef.current) {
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
      onComplete: () => {
        setActiveEvent((cur) => (cur?.eventId === incomingEvent.eventId ? null : cur));
        activePriorityRef.current = -999;
      },
    });
    cancelPlaybackRef.current = handle.cancel;
  }, [incomingEvent, activeEvent, matchDialogueEnabled]);

  // Crisp rapid typewriter reveal for non-blocking comms banner
  useEffect(() => {
    if (!activeEvent || !matchDialogueEnabled) return;
    const total = activeEvent.dialogueText.length;
    if (total === 0) return;

    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const next = Math.min(total, Math.floor(((now - start) / 1000) * 75));
      setVisibleChars(next);
      if (next < total) {
        raf = window.requestAnimationFrame(step);
      }
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [activeEvent, matchDialogueEnabled]);

  // Ensure audio ducking releases cleanly on unmount
  useEffect(() => {
    return () => {
      cancelPlaybackRef.current?.();
      narrativeAudio.stop();
    };
  }, []);

  if (!matchDialogueEnabled || !activeEvent) return null;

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
      <div
        className={`relative rounded-none bg-[#060b17]/95 border-2 ${theme.borderClass} overflow-hidden shadow-2xl animate-menu-in`}
        style={{ boxShadow: theme.glowStyle }}
      >
        <div className={`h-0.5 w-full bg-gradient-to-r ${theme.barGradient}`} />

        <div className={`flex items-stretch gap-3 p-2.5 ${isEnemy ? 'flex-row-reverse text-right' : ''}`}>
          {/* Portrait Thumbnail */}
          <div
            className={`relative w-14 h-16 rounded-none overflow-hidden border shrink-0 bg-[#040814] ${theme.borderClass}`}
          >
            {activeEvent.portraitPath ? (
              <img
                src={resolveNarrativeMediaUrl(activeEvent.portraitPath)}
                alt={activeEvent.characterName}
                className="w-full h-full object-cover object-top"
                style={buildSpriteTransformStyle(portraitFraming)}
                draggable={false}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-slate-400">
                COMMS
              </div>
            )}
            <span
              className="absolute bottom-0.5 right-0.5 size-2 rounded-none animate-pulse"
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
              <Badge
                variant="outline"
                className={`h-4 px-1.5 py-0 text-[9px] shrink-0 ${theme.badgeClass}`}
              >
                {isEnemy ? 'HOSTILE' : 'ALLY'}
              </Badge>
            </div>

            <p className="text-xs text-slate-100 leading-snug font-sans mt-0.5 line-clamp-2">
              {activeEvent.dialogueText.slice(0, visibleChars)}
            </p>

            <div
              className={`mt-1 flex items-center gap-2 text-[9px] font-mono text-slate-400 ${
                isEnemy ? 'justify-end' : 'justify-start'
              }`}
            >
              <span className="inline-flex items-end gap-0.5 h-2.5">
                <span
                  className="w-0.5 h-2 rounded-none animate-pulse"
                  style={{ backgroundColor: theme.accentHex }}
                />
                <span
                  className="w-0.5 h-2.5 rounded-none animate-pulse"
                  style={{ backgroundColor: theme.accentHex, animationDelay: '120ms' }}
                />
                <span
                  className="w-0.5 h-1.5 rounded-none animate-pulse"
                  style={{ backgroundColor: theme.accentHex, animationDelay: '240ms' }}
                />
              </span>
              <span className="uppercase tracking-wider">
                {activeEvent.triggerKey.replace(/_/g, ' ')}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
