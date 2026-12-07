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

interface TintStop {
  cx: number;
  cy: number;
  rScale: number;
  color: string;
}

const TINT_SPECS: Record<MenuBackdropTint, readonly [TintStop, TintStop]> = {
  cyan: [
    { cx: 0.2, cy: 0.15, rScale: 0.55, color: 'rgba(34, 211, 238, 0.11)' },
    { cx: 0.82, cy: 0.85, rScale: 0.5, color: 'rgba(56, 189, 248, 0.08)' },
  ],
  amber: [
    { cx: 0.18, cy: 0.18, rScale: 0.55, color: 'rgba(251, 191, 36, 0.11)' },
    { cx: 0.85, cy: 0.8, rScale: 0.5, color: 'rgba(34, 211, 238, 0.08)' },
  ],
  sky: [
    { cx: 0.22, cy: 0.16, rScale: 0.55, color: 'rgba(56, 189, 248, 0.11)' },
    { cx: 0.8, cy: 0.82, rScale: 0.5, color: 'rgba(129, 140, 248, 0.09)' },
  ],
  neutral: [
    { cx: 0.5, cy: 0.1, rScale: 0.5, color: 'rgba(56, 189, 248, 0.07)' },
    { cx: 0.8, cy: 0.9, rScale: 0.45, color: 'rgba(148, 163, 184, 0.05)' },
  ],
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

      // Bake atmospheric tint wash, tactical sector grid, and vignette directly into the 2D canvas
      // to avoid stacking 3 full-viewport translucent DOM compositor layers on WebKitGTK.
      const maxDim = Math.max(width, height);
      const stops = TINT_SPECS[accentTint];
      for (let i = 0; i < stops.length; i++) {
        const s = stops[i];
        const grad = ctx.createRadialGradient(
          width * s.cx,
          height * s.cy,
          0,
          width * s.cx,
          height * s.cy,
          maxDim * s.rScale
        );
        grad.addColorStop(0, s.color);
        grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      if (showGrid) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.028)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 64; x < width; x += 64) {
          ctx.moveTo(x + 0.5, 0);
          ctx.lineTo(x + 0.5, height);
        }
        for (let y = 64; y < height; y += 64) {
          ctx.moveTo(0, y + 0.5);
          ctx.lineTo(width, y + 0.5);
        }
        ctx.stroke();
      }

      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        maxDim * 0.25,
        width * 0.5,
        height * 0.5,
        maxDim * 0.72
      );
      vig.addColorStop(0, 'rgba(3, 6, 13, 0)');
      vig.addColorStop(1, 'rgba(3, 6, 13, 0.72)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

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
  }, [driftSpeed, animatedMenuBackdrop, accentTint, showGrid]);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050811]"
      style={{ contain: 'strict' }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};
