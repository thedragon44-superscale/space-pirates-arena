// src/renderer/cargoBoxVector.ts
// Shared 3D isometric vector cargo box renderer for Canvas2D and WebGL2 2D overlay.
// Leaves WebGL2 shaders/pipelines untouched while rendering crisp tinted 3D cubes at any zoom.

import { ResourceType } from '../parsers/spacePiratesArenaCodec';
import type { SPAResource } from '../services/spaService';

export const DEFAULT_CARGO_BOX_COLOR = '#22c55e';

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length !== 6) return [34, 197, 94]; // #22c55e
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [34, 197, 94];
  return [r, g, b];
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHexRgb(hex);
  if (factor >= 1) {
    const t = Math.min(1, factor - 1);
    return `rgb(${clampByte(r + (255 - r) * t)}, ${clampByte(g + (255 - g) * t)}, ${clampByte(b + (255 - b) * t)})`;
  }
  const t = Math.max(0, factor);
  return `rgb(${clampByte(r * t)}, ${clampByte(g * t)}, ${clampByte(b * t)})`;
}

/**
 * Resolves the 3D cargo box tint color:
 * 1. Explicit drop.colorHex (e.g. admin-configured Base Raid cargo box color, default green)
 * 2. Resource Tier/colorHex for destroyed-harvester drops
 * 3. Default admin-configured color (fallback #22c55e)
 */
export function resolveCargoBoxColor(
  drop: { resourceType: ResourceType; colorHex?: string },
  resColorMap: Record<number, string>,
  resources?: Record<string, SPAResource>,
  defaultHex = DEFAULT_CARGO_BOX_COLOR
): string {
  if (drop.colorHex && /^#[0-9a-fA-F]{6}$/.test(drop.colorHex.trim())) {
    return drop.colorHex.trim();
  }
  if (drop.resourceType !== ResourceType.None) {
    if (resColorMap[drop.resourceType]) {
      return resColorMap[drop.resourceType];
    }
    if (resources) {
      for (const r of Object.values(resources)) {
        if (r.enumCode === drop.resourceType && r.colorHex) {
          return r.colorHex;
        }
      }
    }
  }
  return defaultHex && /^#[0-9a-fA-F]{6}$/.test(defaultHex.trim())
    ? defaultHex.trim()
    : DEFAULT_CARGO_BOX_COLOR;
}

/**
 * Draws a crisp, gently bobbing 3D-looking isometric cargo cube at (x, y).
 */
export function drawCargoBox3D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  colorHex: string,
  now: number,
  id: number
): void {
  const bob = Math.sin(now * 0.0045 + id * 1.37) * (size * 0.14);
  const cx = x;
  const cy = y + bob;
  const w = size * 0.92; // half-width of isometric diamond
  const h = size * 0.5;  // half-height of isometric diamond
  const d = size * 0.86; // vertical extrusion depth

  const [r, g, b] = parseHexRgb(colorHex);
  const topColor = shadeHex(colorHex, 1.32);
  const leftColor = shadeHex(colorHex, 0.78);
  const rightColor = shadeHex(colorHex, 0.48);
  const edgeLight = shadeHex(colorHex, 1.65);
  const edgeDark = shadeHex(colorHex, 0.22);

  ctx.save();

  // Subtle ambient glow beacon
  const pulse = 0.28 + 0.14 * Math.sin(now * 0.006 + id);
  ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${pulse.toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(cx, cy + d * 0.15, size * 1.28, 0, Math.PI * 2);
  ctx.fill();

  // Top face
  ctx.beginPath();
  ctx.moveTo(cx, cy - h - d * 0.35);
  ctx.lineTo(cx + w, cy - d * 0.35);
  ctx.lineTo(cx, cy + h - d * 0.35);
  ctx.lineTo(cx - w, cy - d * 0.35);
  ctx.closePath();
  ctx.fillStyle = topColor;
  ctx.fill();
  ctx.strokeStyle = edgeLight;
  ctx.lineWidth = Math.max(1, size * 0.08);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Left face
  ctx.beginPath();
  ctx.moveTo(cx - w, cy - d * 0.35);
  ctx.lineTo(cx, cy + h - d * 0.35);
  ctx.lineTo(cx, cy + h + d * 0.65);
  ctx.lineTo(cx - w, cy + d * 0.65);
  ctx.closePath();
  ctx.fillStyle = leftColor;
  ctx.fill();
  ctx.strokeStyle = edgeDark;
  ctx.stroke();

  // Right face
  ctx.beginPath();
  ctx.moveTo(cx + w, cy - d * 0.35);
  ctx.lineTo(cx, cy + h - d * 0.35);
  ctx.lineTo(cx, cy + h + d * 0.65);
  ctx.lineTo(cx + w, cy + d * 0.65);
  ctx.closePath();
  ctx.fillStyle = rightColor;
  ctx.fill();
  ctx.strokeStyle = edgeDark;
  ctx.stroke();

  // Inner top recess + side containment straps
  ctx.strokeStyle = `rgba(255, 255, 255, 0.55)`;
  ctx.lineWidth = Math.max(0.8, size * 0.06);
  ctx.beginPath();
  ctx.moveTo(cx, cy - h * 0.52 - d * 0.35);
  ctx.lineTo(cx + w * 0.52, cy - d * 0.35);
  ctx.lineTo(cx, cy + h * 0.52 - d * 0.35);
  ctx.lineTo(cx - w * 0.52, cy - d * 0.35);
  ctx.closePath();
  ctx.stroke();

  ctx.strokeStyle = edgeLight;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.moveTo(cx, cy + h - d * 0.35);
  ctx.lineTo(cx, cy + h + d * 0.65);
  ctx.moveTo(cx - w * 0.5, cy + h * 0.5 - d * 0.35);
  ctx.lineTo(cx - w * 0.5, cy + h * 0.5 + d * 0.65);
  ctx.moveTo(cx + w * 0.5, cy + h * 0.5 - d * 0.35);
  ctx.lineTo(cx + w * 0.5, cy + h * 0.5 + d * 0.65);
  ctx.stroke();

  ctx.restore();
}
