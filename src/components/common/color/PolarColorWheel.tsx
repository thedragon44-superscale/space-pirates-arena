import { useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import {
  MAX_CHROMA,
  formatColor,
  getHarmonyAngles,
  getMaxSrgbChroma,
  isInSrgbGamut,
  oklchToSrgbBytes,
  type HarmonyMode,
  type OklchColor,
} from '../../../utils/colorUtils';

const WHEEL_SIZE = 184;
const WHEEL_CENTER = WHEEL_SIZE / 2;
const WHEEL_RADIUS = WHEEL_SIZE / 2 - 4;
const L_BAR_WIDTH = 22;
const L_BAR_HEIGHT = WHEEL_SIZE;
const FINE_SCALE = 0.2;

export interface PolarColorWheelProps {
  value: OklchColor;
  onChange: (next: OklchColor) => void;
  harmony?: HarmonyMode;
  showAlpha?: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function polarToCanvasPos(c: number, h: number): { x: number; y: number } {
  const rad = (h * Math.PI) / 180;
  const r = (clamp(c, 0, MAX_CHROMA) / MAX_CHROMA) * WHEEL_RADIUS;
  return {
    x: WHEEL_CENTER + r * Math.cos(rad),
    y: WHEEL_CENTER + r * Math.sin(rad),
  };
}

export function PolarColorWheel({
  value,
  onChange,
  harmony = 'none',
  showAlpha = false,
}: PolarColorWheelProps) {
  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lightnessCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const wheelDragRef = useRef<{
    active: boolean;
    lastX: number;
    lastY: number;
    curX: number;
    curY: number;
  }>({ active: false, lastX: 0, lastY: 0, curX: 0, curY: 0 });

  const lDragRef = useRef<{
    active: boolean;
    lastY: number;
    curL: number;
  }>({ active: false, lastY: 0, curL: value.l });

  const alphaDragRef = useRef<{
    active: boolean;
    lastX: number;
    curAlpha: number;
  }>({ active: false, lastX: 0, curAlpha: value.alpha });

  const solidHex = useMemo(
    () => formatColor({ ...value, alpha: 1 }, 'hex', false),
    [value.l, value.c, value.h]
  );

  const inGamut = useMemo(
    () => isInSrgbGamut(value.l, value.c, value.h),
    [value.l, value.c, value.h]
  );

  const harmonyAngles = useMemo(() => getHarmonyAngles(value.h, harmony), [value.h, harmony]);

  // Render Polar Hue × Chroma wheel at active Lightness slice
  useEffect(() => {
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxSize = Math.round(WHEEL_SIZE * dpr);
    if (canvas.width !== pxSize || canvas.height !== pxSize) {
      canvas.width = pxSize;
      canvas.height = pxSize;
    }

    const img = ctx.createImageData(pxSize, pxSize);
    const data = img.data;
    const centerPx = pxSize / 2;
    const radiusPx = WHEEL_RADIUS * dpr;
    const l = value.l;

    for (let py = 0; py < pxSize; py++) {
      const dy = py + 0.5 - centerPx;
      for (let px = 0; px < pxSize; px++) {
        const dx = px + 0.5 - centerPx;
        const dist = Math.hypot(dx, dy);
        const idx = (py * pxSize + px) * 4;

        if (dist > radiusPx + 0.5) {
          data[idx + 3] = 0;
          continue;
        }

        const c = (Math.min(dist, radiusPx) / radiusPx) * MAX_CHROMA;
        let h = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (h < 0) h += 360;

        const { r, g, b, inGamut: pixelInGamut } = oklchToSrgbBytes(l, c, h);
        const edgeAlpha = clamp(radiusPx + 0.5 - dist, 0, 1);

        if (pixelInGamut) {
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = Math.round(255 * edgeAlpha);
        } else {
          // Dim & desaturate out-of-sRGB-gamut pixels against deep-space backdrop
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const desatR = r * 0.45 + lum * 0.55;
          const desatG = g * 0.45 + lum * 0.55;
          const desatB = b * 0.45 + lum * 0.55;
          data[idx] = Math.round(desatR * 0.34 + 15 * 0.66);
          data[idx + 1] = Math.round(desatG * 0.34 + 23 * 0.66);
          data[idx + 2] = Math.round(desatB * 0.34 + 42 * 0.66);
          data[idx + 3] = Math.round(255 * edgeAlpha);
        }
      }
    }

    ctx.putImageData(img, 0, 0);

    // Draw crisp 1px sRGB gamut boundary contour
    ctx.save();
    ctx.scale(dpr, dpr);

    // Outer subtle wheel ring
    ctx.beginPath();
    ctx.arc(WHEEL_CENTER, WHEEL_CENTER, WHEEL_RADIUS, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (l > 0.002 && l < 0.998) {
      ctx.beginPath();
      for (let deg = 0; deg <= 360; deg += 2) {
        const maxC = getMaxSrgbChroma(l, deg);
        const rad = (deg * Math.PI) / 180;
        const r = (maxC / MAX_CHROMA) * WHEEL_RADIUS;
        const x = WHEEL_CENTER + r * Math.cos(rad);
        const y = WHEEL_CENTER + r * Math.sin(rad);
        if (deg === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.72)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.restore();
  }, [value.l]);

  // Render vertical Lightness (L) bar at active (C, H)
  useEffect(() => {
    const canvas = lightnessCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.round(L_BAR_WIDTH * dpr);
    const pxH = Math.round(L_BAR_HEIGHT * dpr);
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }

    const img = ctx.createImageData(pxW, pxH);
    const data = img.data;

    for (let py = 0; py < pxH; py++) {
      const l = 1 - py / Math.max(1, pxH - 1);
      const { r, g, b } = oklchToSrgbBytes(l, value.c, value.h);
      for (let px = 0; px < pxW; px++) {
        const idx = (py * pxW + px) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
  }, [value.c, value.h]);

  const emitWheelFromOffset = (dx: number, dy: number) => {
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, WHEEL_RADIUS);
    const c = (clampedDist / WHEEL_RADIUS) * MAX_CHROMA;
    let h = valueRef.current.h;
    if (dist > 0.5) {
      h = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    }
    onChange({
      ...valueRef.current,
      c: Number(c.toFixed(4)),
      h: Number(h.toFixed(1)),
    });
  };

  const handleWheelPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - rect.left - WHEEL_CENTER;
    const dy = e.clientY - rect.top - WHEEL_CENTER;
    const dist = Math.hypot(dx, dy);
    const scale = dist > WHEEL_RADIUS ? WHEEL_RADIUS / dist : 1;
    const curX = dx * scale;
    const curY = dy * scale;

    wheelDragRef.current = {
      active: true,
      lastX: e.clientX,
      lastY: e.clientY,
      curX,
      curY,
    };
    emitWheelFromOffset(curX, curY);
  };

  const handleWheelPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = wheelDragRef.current;
    if (!drag.active) return;

    let nextX: number;
    let nextY: number;
    if (e.shiftKey) {
      nextX = drag.curX + (e.clientX - drag.lastX) * FINE_SCALE;
      nextY = drag.curY + (e.clientY - drag.lastY) * FINE_SCALE;
    } else {
      const rect = e.currentTarget.getBoundingClientRect();
      nextX = e.clientX - rect.left - WHEEL_CENTER;
      nextY = e.clientY - rect.top - WHEEL_CENTER;
    }

    const dist = Math.hypot(nextX, nextY);
    if (dist > WHEEL_RADIUS) {
      const scale = WHEEL_RADIUS / dist;
      nextX *= scale;
      nextY *= scale;
    }

    drag.curX = nextX;
    drag.curY = nextY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    emitWheelFromOffset(nextX, nextY);
  };

  const handleWheelPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (wheelDragRef.current.active) {
      wheelDragRef.current.active = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleLightnessPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const l = clamp(1 - (e.clientY - rect.top) / rect.height, 0, 1);
    lDragRef.current = { active: true, lastY: e.clientY, curL: l };
    onChange({ ...valueRef.current, l: Number(l.toFixed(4)) });
  };

  const handleLightnessPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = lDragRef.current;
    if (!drag.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    let nextL: number;
    if (e.shiftKey) {
      const deltaL = -((e.clientY - drag.lastY) / rect.height) * FINE_SCALE;
      nextL = clamp(drag.curL + deltaL, 0, 1);
    } else {
      nextL = clamp(1 - (e.clientY - rect.top) / rect.height, 0, 1);
    }
    drag.curL = nextL;
    drag.lastY = e.clientY;
    onChange({ ...valueRef.current, l: Number(nextL.toFixed(4)) });
  };

  const handleLightnessPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (lDragRef.current.active) {
      lDragRef.current.active = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleAlphaPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const alpha = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    alphaDragRef.current = { active: true, lastX: e.clientX, curAlpha: alpha };
    onChange({ ...valueRef.current, alpha: Number(alpha.toFixed(3)) });
  };

  const handleAlphaPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = alphaDragRef.current;
    if (!drag.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    let nextAlpha: number;
    if (e.shiftKey) {
      const deltaA = ((e.clientX - drag.lastX) / rect.width) * FINE_SCALE;
      nextAlpha = clamp(drag.curAlpha + deltaA, 0, 1);
    } else {
      nextAlpha = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    }
    drag.curAlpha = nextAlpha;
    drag.lastX = e.clientX;
    onChange({ ...valueRef.current, alpha: Number(nextAlpha.toFixed(3)) });
  };

  const handleAlphaPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (alphaDragRef.current.active) {
      alphaDragRef.current.active = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handlePos = polarToCanvasPos(value.c, value.h);
  const lightnessThumbTop = (1 - clamp(value.l, 0, 1)) * 100;
  const alphaThumbLeft = clamp(value.alpha, 0, 1) * 100;

  return (
    <div className="flex flex-col gap-2 select-none">
      {/* Polar Hue/Chroma Wheel + Vertical Lightness Bar */}
      <div className="flex items-center justify-between gap-2.5">
        <div
          className="relative shrink-0 cursor-crosshair touch-none"
          style={{ width: WHEEL_SIZE, height: WHEEL_SIZE }}
          onPointerDown={handleWheelPointerDown}
          onPointerMove={handleWheelPointerMove}
          onPointerUp={handleWheelPointerUp}
          onPointerCancel={handleWheelPointerUp}
          title="Drag to adjust Hue & Chroma (hold Shift for fine control)"
        >
          <canvas
            ref={wheelCanvasRef}
            style={{ width: WHEEL_SIZE, height: WHEEL_SIZE }}
            className="block rounded-full"
          />

          {/* Harmony spokes & center reference */}
          {harmonyAngles.length > 0 && (
            <svg
              width={WHEEL_SIZE}
              height={WHEEL_SIZE}
              className="pointer-events-none absolute inset-0"
            >
              <line
                x1={WHEEL_CENTER}
                y1={WHEEL_CENTER}
                x2={handlePos.x}
                y2={handlePos.y}
                stroke="rgba(248, 250, 252, 0.55)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              {harmonyAngles.map((angle) => {
                const pos = polarToCanvasPos(value.c, angle);
                return (
                  <line
                    key={`spoke-${angle}`}
                    x1={WHEEL_CENTER}
                    y1={WHEEL_CENTER}
                    x2={pos.x}
                    y2={pos.y}
                    stroke="rgba(248, 250, 252, 0.45)"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                );
              })}
            </svg>
          )}

          {/* Clickable harmony marker dots */}
          {harmonyAngles.map((angle) => {
            const pos = polarToCanvasPos(value.c, angle);
            const dotHex = formatColor({ ...value, h: angle, alpha: 1 }, 'hex', false);
            return (
              <button
                key={`harmony-${angle}`}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange({ ...value, h: Number(angle.toFixed(1)) });
                }}
                style={{
                  left: pos.x,
                  top: pos.y,
                  backgroundColor: dotHex,
                }}
                className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-white shadow-[0_0_0_1px_rgba(2,6,23,0.8)] transition-transform hover:scale-125 cursor-pointer"
                title={`Jump to harmony hue ${Math.round(angle)}°`}
                aria-label={`Harmony hue ${Math.round(angle)} degrees`}
              />
            );
          })}

          {/* Active (H, C) crosshair handle */}
          <div
            style={{
              left: handlePos.x,
              top: handlePos.y,
              backgroundColor: solidHex,
            }}
            className={`pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-[0_0_0_1.5px_rgba(2,6,23,0.9)] ${
              inGamut ? 'border-white' : 'border-amber-300'
            }`}
          />

          {/* Out-of-gamut micro badge */}
          {!inGamut && (
            <span
              className="pointer-events-none absolute bottom-0.5 right-0.5 rounded-none bg-amber-500/20 px-1 py-0.5 font-mono text-[9px] font-semibold text-amber-300"
              title="Color exceeds sRGB gamut; will clamp on sRGB displays"
            >
              P3
            </span>
          )}
        </div>

        {/* Vertical Lightness (L) Bar */}
        <div className="flex flex-col items-center gap-1">
          <div
            className="relative cursor-ns-resize touch-none overflow-visible rounded-none border border-white/15"
            style={{ width: L_BAR_WIDTH, height: L_BAR_HEIGHT }}
            onPointerDown={handleLightnessPointerDown}
            onPointerMove={handleLightnessPointerMove}
            onPointerUp={handleLightnessPointerUp}
            onPointerCancel={handleLightnessPointerUp}
            title="Drag to adjust Lightness (hold Shift for fine control)"
          >
            <canvas
              ref={lightnessCanvasRef}
              style={{ width: L_BAR_WIDTH, height: L_BAR_HEIGHT }}
              className="block"
            />
            <div
              style={{ top: `${lightnessThumbTop}%` }}
              className="pointer-events-none absolute -left-1 -right-1 h-2 -translate-y-1/2 rounded-none border-2 border-white bg-slate-950/30 shadow-[0_0_0_1px_rgba(2,6,23,0.9)]"
            />
          </div>
        </div>
      </div>

      {/* Optional Horizontal Alpha (A) Bar */}
      {showAlpha && (
        <div className="flex items-center gap-2">
          <span className="w-4 shrink-0 font-mono text-[10px] text-slate-400">A</span>
          <div
            className="relative h-4 flex-1 cursor-ew-resize touch-none rounded-none border border-white/15"
            style={{
              backgroundImage:
                'linear-gradient(45deg, #334155 25%, transparent 25%), linear-gradient(-45deg, #334155 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #334155 75%), linear-gradient(-45deg, transparent 75%, #334155 75%)',
              backgroundSize: '8px 8px',
              backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
              backgroundColor: '#0f172a',
            }}
            onPointerDown={handleAlphaPointerDown}
            onPointerMove={handleAlphaPointerMove}
            onPointerUp={handleAlphaPointerUp}
            onPointerCancel={handleAlphaPointerUp}
            title="Drag to adjust Alpha (hold Shift for fine control)"
          >
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: `linear-gradient(to right, transparent, ${solidHex})`,
              }}
            />
            <div
              style={{ left: `${alphaThumbLeft}%` }}
              className="pointer-events-none absolute -bottom-0.5 -top-0.5 w-2 -translate-x-1/2 rounded-none border-2 border-white bg-slate-950/40 shadow-[0_0_0_1px_rgba(2,6,23,0.9)]"
            />
          </div>
          <span className="w-8 shrink-0 text-right font-mono text-[10px] text-slate-300 tabular-nums">
            {Math.round(value.alpha * 100)}%
          </span>
        </div>
      )}
    </div>
  );
}
