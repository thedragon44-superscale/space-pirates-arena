// src/components/common/MenuSpaceBackdrop.tsx
// Lightweight 2D deep-space parallax backdrop for menu screens.
// Reuses SpaceBackdropRenderer (nebula + 3-layer spectral stars) with zero WebGL2 context overhead.
import React, { useEffect, useRef } from 'react';
import { useSettingsStore } from '../../config/settingsStore';
import { SpaceBackdropRenderer } from '../../renderer/spaceBackdrop';
import {
  recordMenuBackdropDraw,
  recordMenuBackdropMount,
} from '../../services/diagnosticsCollector';

export type MenuBackdropTint = 'cyan' | 'amber' | 'sky' | 'neutral';

export interface MenuSpaceBackdropProps {
  accentTint?: MenuBackdropTint;
  showGrid?: boolean;
  driftSpeed?: number;
}

const TINT_OVERLAYS: Record<MenuBackdropTint, string> = {
  cyan:
    'radial-gradient(ellipse 75% 60% at 20% 15%, rgba(34, 211, 238, 0.11), transparent 65%), radial-gradient(ellipse 65% 55% at 82% 85%, rgba(56, 189, 248, 0.08), transparent 65%)',
  amber:
    'radial-gradient(ellipse 75% 60% at 18% 18%, rgba(251, 191, 36, 0.11), transparent 65%), radial-gradient(ellipse 65% 55% at 85% 80%, rgba(34, 211, 238, 0.08), transparent 65%)',
  sky:
    'radial-gradient(ellipse 75% 60% at 22% 16%, rgba(56, 189, 248, 0.11), transparent 65%), radial-gradient(ellipse 65% 55% at 80% 82%, rgba(129, 140, 248, 0.09), transparent 65%)',
  neutral:
    'radial-gradient(ellipse 70% 55% at 50% 10%, rgba(56, 189, 248, 0.07), transparent 65%), radial-gradient(ellipse 60% 50% at 80% 90%, rgba(148, 163, 184, 0.05), transparent 65%)',
};

export const MenuSpaceBackdrop: React.FC<MenuSpaceBackdropProps> = ({
  accentTint = 'cyan',
  showGrid = true,
  driftSpeed = 11,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animatedMenuBackdrop = useSettingsStore((s) => s.animatedMenuBackdrop);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const backdrop = new SpaceBackdropRenderer();
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const shouldAnimate = animatedMenuBackdrop && !reducedMotion;
    recordMenuBackdropMount(1);

    let width = 1;
    let height = 1;
    let dpr = 1;
    let destroyed = false;
    let rafId = 0;

    // Smooth camera drift + damped pointer parallax
    let camX = 420;
    let camY = 260;
    let targetMouseX = 0;
    let targetMouseY = 0;
    let curMouseX = 0;
    let curMouseY = 0;

    const drawFrame = (now: number) => {
      const drawStart = performance.now();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#050811';
      ctx.fillRect(0, 0, width, height);
      backdrop.draw(ctx, width, height, camX + curMouseX, camY + curMouseY, now);
      recordMenuBackdropDraw(performance.now() - drawStart);
    };

    const syncSize = () => {
      if (destroyed) return;
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      // Use crisp capped DPR when static; cap to 1x when animating continuously to protect WebKitGTK compositor
      dpr = shouldAnimate ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      if (!shouldAnimate) {
        drawFrame(performance.now());
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      const nx = e.clientX / Math.max(1, width) - 0.5;
      const ny = e.clientY / Math.max(1, height) - 0.5;
      targetMouseX = nx * 46;
      targetMouseY = ny * 34;
    };

    syncSize();
    window.addEventListener('resize', syncSize);

    if (!shouldAnimate) {
      return () => {
        destroyed = true;
        recordMenuBackdropMount(-1);
        window.removeEventListener('resize', syncSize);
        backdrop.destroy();
      };
    }

    window.addEventListener('mousemove', onMouseMove, { passive: true });

    let lastTime = performance.now();
    let lastDrawTime = 0;
    const ANIM_FRAME_INTERVAL_MS = 1000 / 30; // Cap optional menu animation to 30Hz

    const loop = (now: number) => {
      if (destroyed) return;
      rafId = requestAnimationFrame(loop);

      if (document.hidden) {
        lastTime = now;
        return;
      }
      if (now - lastDrawTime < ANIM_FRAME_INTERVAL_MS) {
        return;
      }
      lastDrawTime = now;

      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.1);
      lastTime = now;

      camX += driftSpeed * dt;
      camY += driftSpeed * 0.42 * dt;

      const damp = 1 - Math.exp(-4.5 * dt);
      curMouseX += (targetMouseX - curMouseX) * damp;
      curMouseY += (targetMouseY - curMouseY) * damp;

      drawFrame(now);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      destroyed = true;
      recordMenuBackdropMount(-1);
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncSize);
      window.removeEventListener('mousemove', onMouseMove);
      backdrop.destroy();
    };
  }, [driftSpeed, animatedMenuBackdrop]);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050811]"
      style={{ contain: 'strict' }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Subtle thematic nebula atmospheric wash */}
      <div
        className="absolute inset-0"
        style={{ backgroundImage: TINT_OVERLAYS[accentTint] }}
      />

      {/* Hairline tactical sector grid */}
      {showGrid && (
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148, 163, 184, 0.8) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.8) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
          }}
        />
      )}

      {/* Subtle cinematic vignette so glass panels read cleanly */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 42%, rgba(3, 6, 13, 0.72) 100%)',
        }}
      />
    </div>
  );
};
