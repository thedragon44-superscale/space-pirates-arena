// src/renderer/webgl2/webgl2TacticalOverlay.ts
// Pass 6 crisp 2D tactical overlay renderer for WebGL2Renderer.
// Draws world-space HUD rings, chamfered ghost-HP bars, bundled font labels, beacons,
// orbit dashes, resource nodes, wrecks, radar blips, and tactical overlays with zero per-frame GC.

import {
  ENV_COMPONENT_KIND,
  ENV_OBJECT_TYPE,
  RenderableEnvObject,
  hexToRgba,
} from '../../utils/envRenderer';
import {
  getUnitHitboxRadius,
  getUnitHullOutlineSprite,
  getUnitRotationOffset,
} from '../spriteRegistry';
import type { WorldBounds } from '../viewportCamera';
import type {
  RenderBeacon,
  RenderCryoCloud,
  RenderFloatingText,
  RenderRadarBlip,
  RenderResourceNode,
  RenderUnitBar,
  RenderVortexMine,
  RenderWormhole,
  RenderWreckField,
  ViewportFrameState,
} from '../viewportRenderer';
import type { VfxEngine } from '../vfxEngine';
import { isGpuShieldRing } from './shieldShaders';

// Bundled @fontsource typography stacks (imported in src/main.tsx)
const FONT_DISPLAY = '"Chakra Petch", "Rajdhani", ui-sans-serif, sans-serif';
const FONT_COMPACT = '"Rajdhani", "Chakra Petch", ui-sans-serif, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, monospace';

interface GhostHpState {
  ghostRatio: number;
  lastRatio: number;
  holdUntil: number;
  lastSeen: number;
}

const GHOST_HOLD_MS = 350;
const GHOST_DECAY_PER_SEC = 1.35;
const GHOST_PRUNE_INTERVAL_MS = 2000;
const GHOST_STALE_MS = 3000;

export interface TacticalOverlayState {
  ghostHpMap: Map<string, GhostHpState>;
  lastGhostUpdateMs: number;
  lastGhostPruneMs: number;
}

export function createTacticalOverlayState(): TacticalOverlayState {
  return {
    ghostHpMap: new Map<string, GhostHpState>(),
    lastGhostUpdateMs: 0,
    lastGhostPruneMs: 0,
  };
}

const defaultOverlayState: TacticalOverlayState = createTacticalOverlayState();

export function resetTacticalOverlayState(state: TacticalOverlayState = defaultOverlayState): void {
  state.ghostHpMap.clear();
  state.lastGhostUpdateMs = 0;
  state.lastGhostPruneMs = 0;
}

function sampleGhostHpRatio(
  state: TacticalOverlayState,
  unitId: string,
  ratio: number,
  now: number,
  dtSec: number
): number {
  const clamped = ratio < 0 ? 0 : ratio > 1 ? 1 : ratio;
  let st = state.ghostHpMap.get(unitId);
  if (!st) {
    st = {
      ghostRatio: clamped,
      lastRatio: clamped,
      holdUntil: 0,
      lastSeen: now,
    };
    state.ghostHpMap.set(unitId, st);
    return clamped;
  }

  st.lastSeen = now;
  if (clamped >= st.ghostRatio) {
    st.ghostRatio = clamped;
    st.lastRatio = clamped;
    st.holdUntil = 0;
    return clamped;
  }

  if (clamped < st.lastRatio - 0.002) {
    st.holdUntil = now + GHOST_HOLD_MS;
    st.lastRatio = clamped;
  }

  if (now >= st.holdUntil) {
    st.ghostRatio = Math.max(clamped, st.ghostRatio - GHOST_DECAY_PER_SEC * dtSec);
    if (st.ghostRatio <= clamped + 0.001) {
      st.ghostRatio = clamped;
      st.lastRatio = clamped;
    }
  }

  return st.ghostRatio;
}

function pruneStaleGhostHp(state: TacticalOverlayState, now: number): void {
  if (now - state.lastGhostPruneMs < GHOST_PRUNE_INTERVAL_MS) return;
  state.lastGhostPruneMs = now;
  for (const [id, st] of state.ghostHpMap) {
    if (now - st.lastSeen > GHOST_STALE_MS) {
      state.ghostHpMap.delete(id);
    }
  }
}

function traceChamferRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  chamfer: number
): void {
  const c = Math.max(0, Math.min(chamfer, w * 0.45, h * 0.45));
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

function selectLabelFontStack(text: string, fontSize: number): string {
  if (text.length > 0) {
    const c0 = text.charCodeAt(0);
    // '$' (36), '★' (9733), '+' (43), '-' (45), or '0'..'9' (48..57) -> tabular JetBrains Mono
    if (c0 === 36 || c0 === 9733 || c0 === 43 || c0 === 45 || (c0 >= 48 && c0 <= 57)) {
      return FONT_MONO;
    }
  }
  return fontSize <= 11 ? FONT_COMPACT : FONT_DISPLAY;
}

export function renderTacticalOverlay2D(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  viewHeight: number,
  overlayDpr: number,
  frame: ViewportFrameState,
  envObjects: readonly RenderableEnvObject[],
  envParentById: ReadonlyMap<number, RenderableEnvObject>,
  vfxEngine: VfxEngine,
  scale: number,
  offsetX: number,
  offsetY: number,
  bounds: WorldBounds,
  state: TacticalOverlayState = defaultOverlayState
): void {
  const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, scale));
  const rawDtMs = state.lastGhostUpdateMs > 0 ? frame.now - state.lastGhostUpdateMs : 16.67;
  const dtSec = rawDtMs > 0 && rawDtMs < 500 ? rawDtMs * 0.001 : 0.01667;
  state.lastGhostUpdateMs = frame.now;

  ctx.setTransform(overlayDpr, 0, 0, overlayDpr, 0, 0);
  ctx.clearRect(0, 0, viewWidth, viewHeight);

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  if (frame.clipToWorldBounds && frame.worldWidth > 0 && frame.worldHeight > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, frame.worldWidth, frame.worldHeight);
    ctx.clip();
  }

  for (let i = 0; i < envObjects.length; i++) {
    const obj = envObjects[i];
    if (obj.parentObjectId > 0 && obj.orbitRadius > 0) {
      const parent = envParentById.get(obj.parentObjectId);
      if (parent) {
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.24)';
        ctx.lineWidth = 1.8 * zoomStrokeMult;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.arc(parent.pos.x, parent.pos.y, obj.orbitRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (obj.objectType === ENV_OBJECT_TYPE.SingularityRift) {
      for (let j = 0; j < obj.components.length; j++) {
        const c = obj.components[j];
        if (c.kind !== ENV_COMPONENT_KIND.RiftField) continue;
        for (let rIdx = 0; rIdx < 2; rIdx++) {
          const frac = (frame.now * 0.0005 + rIdx * 0.5) % 1;
          const ringR = c.innerRadius + (c.radius - c.innerRadius) * frac;
          ctx.strokeStyle = hexToRgba(c.colorHex, 0.45 * (1 - frac), '#7dd3fc');
          ctx.lineWidth = 2 * zoomStrokeMult;
          ctx.beginPath();
          ctx.arc(c.pos.x, c.pos.y, ringR, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    if (obj.objectType === ENV_OBJECT_TYPE.Comet) {
      const spd = Math.hypot(obj.vel.x, obj.vel.y);
      if (spd > 0.2) {
        const nx = obj.vel.x / spd;
        const ny = obj.vel.y / spd;
        const maxSpan = Math.hypot(frame.worldWidth, frame.worldHeight);
        ctx.save();
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
        ctx.lineWidth = 3 * zoomStrokeMult;
        ctx.setLineDash([18, 14]);
        ctx.beginPath();
        ctx.moveTo(obj.pos.x, obj.pos.y);
        ctx.lineTo(obj.pos.x + nx * maxSpan, obj.pos.y + ny * maxSpan);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  if (frame.beacons && frame.beacons.length > 0) {
    drawBeacons2D(ctx, frame.beacons, frame.now, bounds, zoomStrokeMult);
  }

  if (frame.cryoClouds && frame.cryoClouds.length > 0) {
    drawCryoClouds2D(ctx, frame.cryoClouds, frame.now, bounds);
  }

  if (frame.resourceNodes && frame.resourceNodes.length > 0) {
    drawResourceNodes2D(ctx, frame.resourceNodes, bounds, zoomStrokeMult);
  }

  if (frame.wrecks && frame.wrecks.length > 0) {
    drawWrecks2D(ctx, frame.wrecks, frame.now, bounds, zoomStrokeMult);
  }

  if (frame.vortexMines && frame.vortexMines.length > 0) {
    drawVortexMines2D(ctx, frame.vortexMines, bounds, zoomStrokeMult);
  }

  if (frame.wormholes && frame.wormholes.length > 0) {
    drawWormholes2D(ctx, frame.wormholes, frame.now, bounds, zoomStrokeMult);
  }

  // Directional segmented shield impact flash arcs
  ctx.save();
  ctx.lineCap = 'round';
  vfxEngine.forEachShieldArc(bounds, (x, y, radius, startA, endA, ratio) => {
    ctx.strokeStyle = `rgba(56, 189, 248, ${(ratio * 0.92).toFixed(3)})`;
    ctx.lineWidth = (4.2 * ratio + 1.2) * zoomStrokeMult;
    ctx.beginPath();
    ctx.arc(x, y, radius, startA, endA);
    ctx.stroke();

    ctx.strokeStyle = `rgba(224, 242, 254, ${(ratio * 0.95).toFixed(3)})`;
    ctx.lineWidth = (1.6 * ratio + 0.6) * zoomStrokeMult;
    ctx.beginPath();
    ctx.arc(x, y, radius, startA + 0.08, endA - 0.08);
    ctx.stroke();
  });
  ctx.restore();

  let lastUnitLabelFont = '';
  for (let i = 0; i < frame.units.length; i++) {
    const u = frame.units[i];
    const pad = Math.max(u.size, 120);
    if (
      !u.ranges &&
      (u.x + pad < bounds.minX ||
        u.x - pad > bounds.maxX ||
        u.y + pad < bounds.minY ||
        u.y - pad > bounds.maxY)
    ) {
      continue;
    }

    if (u.ranges && u.ranges.length > 0) {
      ctx.lineWidth = Math.max(0.75, 1 * zoomStrokeMult);
      for (let r = 0; r < u.ranges.length; r++) {
        const rc = u.ranges[r];
        ctx.save();
        ctx.globalAlpha = rc.alpha;
        ctx.strokeStyle = rc.color;
        ctx.beginPath();
        ctx.arc(u.x, u.y, rc.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (u.ring) {
      if (u.ring.fillColor && (u.ring.fillAlpha ?? 0) > 0) {
        ctx.globalAlpha = u.ring.fillAlpha!;
        ctx.fillStyle = u.ring.fillColor;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.ring.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (!isGpuShieldRing(u)) {
        ctx.globalAlpha = u.ring.strokeAlpha ?? 0.85;
        ctx.strokeStyle = u.ring.strokeColor;
        ctx.lineWidth = (u.ring.lineWidth ?? 2) * zoomStrokeMult;
        if (u.ring.dashed) ctx.setLineDash([6 * zoomStrokeMult, 5 * zoomStrokeMult]);
        const q = u.ring.quadrants;
        if (!q || (q.front && q.starboard && q.rear && q.port)) {
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.ring.radius, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const q45 = Math.PI / 4;
          const q135 = (3 * Math.PI) / 4;
          const q225 = (5 * Math.PI) / 4;
          if (q.front) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle - q45, u.angle + q45);
            ctx.stroke();
          }
          if (q.starboard) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle + q45, u.angle + q135);
            ctx.stroke();
          }
          if (q.rear) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle + q135, u.angle + q225);
            ctx.stroke();
          }
          if (q.port) {
            ctx.beginPath();
            ctx.arc(u.x, u.y, u.ring.radius, u.angle - q135, u.angle - q45);
            ctx.stroke();
          }
        }
        if (u.ring.dashed) ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
    }

    if (u.baseVisualPreset) {
      // Base hull renders in GPU Pass 4a (CommandBaseGpuRenderer); keep only broken-shield outline here.
      if (u.hullOutlineColor) {
        ctx.save();
        ctx.globalAlpha = (u.alpha ?? 1) * 0.92;
        ctx.strokeStyle = u.hullOutlineColor;
        ctx.lineWidth = 2.6 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.size * 0.48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else if (u.hullOutlineColor) {
      const outline = getUnitHullOutlineSprite(u.unitType, u.hullOutlineColor);
      if (outline) {
        const half = u.size * 0.5;
        ctx.save();
        ctx.translate(u.x, u.y);
        ctx.rotate(u.angle + getUnitRotationOffset(u.unitType));
        ctx.globalAlpha = u.alpha ?? 1;
        ctx.drawImage(outline, -half, -half, u.size, u.size);
        ctx.restore();
      }
    }

    if (u.stealthRingRadius) {
      ctx.save();
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
      ctx.lineWidth = 1.8 * zoomStrokeMult;
      ctx.setLineDash([6 * zoomStrokeMult, 6 * zoomStrokeMult]);
      ctx.beginPath();
      ctx.arc(u.x, u.y, u.stealthRingRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (u.hitbox) {
      const hitR = getUnitHitboxRadius(u.unitType);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 1.25 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(u.x, u.y, hitR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Active u.shieldArcs are rendered in HDR on GPU via ShieldBatcher (Pass 4b).

    if (u.umbrellaArc) {
      const halfArc = ((u.umbrellaArc.arcDeg * Math.PI) / 180) * 0.5;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = u.umbrellaArc.color;
      ctx.globalAlpha = 0.88;
      ctx.lineWidth = 8 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(u.x, u.y, u.umbrellaArc.radius, u.angle - halfArc, u.angle + halfArc);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2.5 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(u.x, u.y, u.umbrellaArc.radius, u.angle - halfArc, u.angle + halfArc);
      ctx.stroke();
      ctx.restore();
    }

    if (u.harvester) {
      const ringR = u.harvester.ringRadius;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 3.5 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(u.x, u.y, ringR, 0, Math.PI * 2);
      ctx.stroke();

      if (u.harvester.cargoRatio > 0.01) {
        const startA = -Math.PI / 2;
        const endA = startA + Math.PI * 2 * u.harvester.cargoRatio;
        ctx.strokeStyle = u.harvester.cargoColor;
        ctx.lineWidth = 4 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(u.x, u.y, ringR, startA, endA);
        ctx.stroke();
      }

      if (u.harvester.isHarvesting) {
        const halfR = u.size * 0.48;
        ctx.save();
        ctx.globalAlpha = 0.65 + 0.25 * Math.sin(frame.now * 0.02);
        ctx.strokeStyle = u.harvester.beamColor;
        ctx.lineWidth = 3 * zoomStrokeMult;
        ctx.beginPath();
        ctx.moveTo(u.x + Math.cos(u.angle) * halfR, u.y + Math.sin(u.angle) * halfR);
        ctx.lineTo(
          u.x + Math.cos(u.angle) * (halfR + u.harvester.beamLength),
          u.y + Math.sin(u.angle) * (halfR + u.harvester.beamLength)
        );
        ctx.stroke();
        ctx.restore();
      }
    }

    if (u.velocityVector) {
      const { vx, vy, scale: vScale, color } = u.velocityVector;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.75 * zoomStrokeMult;
      ctx.beginPath();
      ctx.moveTo(u.x, u.y);
      ctx.lineTo(u.x + vx * vScale, u.y + vy * vScale);
      ctx.stroke();
    }

    if (u.bars && u.bars.length > 0) {
      drawUnitBars2D(ctx, state, u.id, u.x, u.y, u.bars, frame.now, dtSec, zoomStrokeMult);
    }

    if (u.labels && u.labels.length > 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.lineWidth = Math.max(2.4, 2.8 * zoomStrokeMult);
      for (let l = 0; l < u.labels.length; l++) {
        const lbl = u.labels[l];
        const stack = selectLabelFontStack(lbl.text, lbl.fontSize);
        const weight = lbl.bold === false ? '500' : '700';
        const nextFont = `${weight} ${lbl.fontSize}px ${stack}`;
        if (nextFont !== lastUnitLabelFont) {
          ctx.font = nextFont;
          lastUnitLabelFont = nextFont;
        }
        const lx = Math.round(u.x);
        const ly = Math.round(u.y + lbl.yOffset);
        ctx.strokeText(lbl.text, lx, ly);
        ctx.fillStyle = lbl.color;
        ctx.fillText(lbl.text, lx, ly);
      }
    }
  }

  if (frame.ghostSprite) {
    const g = frame.ghostSprite;
    ctx.save();
    ctx.strokeStyle = g.ringColor;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 1.5 * zoomStrokeMult;
    ctx.setLineDash([6 * zoomStrokeMult, 5 * zoomStrokeMult]);
    ctx.beginPath();
    ctx.arc(g.x, g.y, g.size * 0.65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (frame.radarBlips && frame.radarBlips.length > 0) {
    drawRadarBlips2D(ctx, frame.radarBlips, frame.now, bounds, zoomStrokeMult);
  }

  // 3D Cargo Crates render in GPU Pass 4a (CommandBaseGpuRenderer) with dynamic GGX lighting.

  if (frame.floatingTexts && frame.floatingTexts.length > 0) {
    drawFloatingTexts2D(ctx, frame.floatingTexts, zoomStrokeMult);
  }

  pruneStaleGhostHp(state, frame.now);

  if (frame.clipToWorldBounds && frame.worldWidth > 0 && frame.worldHeight > 0) {
    ctx.restore();
    if (
      frame.backdrop?.kind === 'grid' &&
      frame.backdrop.borderColor &&
      (frame.backdrop.borderWidth ?? 4) > 0
    ) {
      // Draw crisp unclipped boundary frame cleanly enclosing the clipped arena bounds.
      ctx.save();
      ctx.strokeStyle = frame.backdrop.borderColor;
      ctx.lineWidth = Math.max(1.5, 2.25 / Math.max(0.15, scale));
      ctx.strokeRect(0, 0, frame.worldWidth, frame.worldHeight);
      ctx.restore();
    }
  }

  ctx.restore();
}

function drawUnitBars2D(
  ctx: CanvasRenderingContext2D,
  state: TacticalOverlayState,
  unitId: string,
  ux: number,
  uy: number,
  bars: readonly RenderUnitBar[],
  now: number,
  dtSec: number,
  zoomStrokeMult: number
): void {
  const borderW = Math.max(0.9, 1 * zoomStrokeMult);
  for (let b = 0; b < bars.length; b++) {
    const bar = bars[b];
    const w = bar.width;
    const h = bar.height;
    if (w <= 0 || h <= 0) continue;

    const bx = Math.round(ux - w * 0.5);
    const by = Math.round(uy + bar.yOffset);
    const ratio = bar.ratio < 0 ? 0 : bar.ratio > 1 ? 1 : bar.ratio;
    const ghostRatio = b === 0 ? sampleGhostHpRatio(state, unitId, ratio, now, dtSec) : ratio;
    const chamfer = Math.min(h * 0.42, 3);

    ctx.save();
    traceChamferRect(ctx, bx, by, w, h, chamfer);
    ctx.fillStyle = bar.bgColor || 'rgba(6, 12, 24, 0.88)';
    ctx.fill();

    ctx.clip();

    // Ghost-HP damage trail behind live fill
    if (b === 0 && ghostRatio > ratio + 0.004) {
      const gx = bx + w * ratio;
      const gw = w * (ghostRatio - ratio);
      ctx.fillStyle = 'rgba(254, 240, 138, 0.88)';
      ctx.fillRect(gx, by, gw, h);
    }

    // Active fill + subtle top highlight
    if (ratio > 0) {
      const fillW = w * ratio;
      ctx.fillStyle = bar.fillColor;
      ctx.fillRect(bx, by, fillW, h);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(bx, by, fillW, Math.max(1, h * 0.24));
    }

    // Tactical segment dividers
    const segCount = w >= 80 ? 10 : w >= 48 ? 5 : w >= 26 ? 4 : 0;
    if (segCount > 1) {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
      const tickW = Math.max(1, borderW * 0.9);
      for (let s = 1; s < segCount; s++) {
        const tx = bx + (w * s) / segCount - tickW * 0.5;
        ctx.fillRect(tx, by, tickW, h);
      }
    }

    ctx.restore();

    // Crisp 1px chamfered tactical frame
    traceChamferRect(ctx, bx, by, w, h, chamfer);
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.95)';
    ctx.lineWidth = borderW * 1.45;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.48)';
    ctx.lineWidth = borderW * 0.7;
    ctx.stroke();
  }
}

function drawBeacons2D(
  ctx: CanvasRenderingContext2D,
  beacons: readonly RenderBeacon[],
  now: number,
  bounds: WorldBounds,
  zoomStrokeMult: number
): void {
  const pulse = 0.86 + 0.03 * Math.sin(now * 0.004);
  const dashOffset = -(now * 0.02);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = `700 17px ${FONT_DISPLAY}`;

  for (let i = 0; i < beacons.length; i++) {
    const b = beacons[i];
    const pad = b.radius + 48;
    if (
      b.x + pad < bounds.minX ||
      b.x - pad > bounds.maxX ||
      b.y + pad < bounds.minY ||
      b.y - pad > bounds.maxY
    ) {
      continue;
    }

    const strokeCol = b.occupied ? b.color : '#64748b';

    if (b.occupied) {
      ctx.globalAlpha = 0.11;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.4 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Primary capture ring
    ctx.save();
    ctx.globalAlpha = b.occupied ? 0.92 : 0.38;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = (b.occupied ? 2.8 : 1.5) * zoomStrokeMult;
    ctx.setLineDash([14 * zoomStrokeMult, 10 * zoomStrokeMult]);
    if (b.occupied) ctx.lineDashOffset = dashOffset;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 4 Cardinal solid tactical corner brackets
    const bracketR = b.radius + 5 * zoomStrokeMult;
    const halfSpan = 0.15;
    ctx.globalAlpha = b.occupied ? 0.95 : 0.45;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = (b.occupied ? 2.6 : 1.4) * zoomStrokeMult;
    for (let k = 0; k < 4; k++) {
      const a = k * (Math.PI * 0.5) + Math.PI * 0.25;
      ctx.beginPath();
      ctx.arc(b.x, b.y, bracketR, a - halfSpan, a + halfSpan);
      ctx.stroke();
    }

    // Crisp beacon label
    ctx.globalAlpha = b.occupied ? 1 : 0.72;
    const lx = Math.round(b.x);
    const ly = Math.round(b.y + b.radius + 24);
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.lineWidth = Math.max(2.6, 3.2 * zoomStrokeMult);
    ctx.strokeText(b.label, lx, ly);
    ctx.fillStyle = b.occupied ? b.color : '#94a3b8';
    ctx.fillText(b.label, lx, ly);
  }

  ctx.restore();
}

function drawCryoClouds2D(
  ctx: CanvasRenderingContext2D,
  clouds: readonly RenderCryoCloud[],
  now: number,
  bounds: WorldBounds
): void {
  // Volumetric frost body & glowing containment rim are rendered on GPU (Mode 9);
  // keep only a crisp, subtle faction-tinted tactical boundary ring in 2D overlay.
  for (let i = 0; i < clouds.length; i++) {
    const cl = clouds[i];
    const rad = cl.radius * (0.96 + 0.04 * Math.sin(now * 0.006 + cl.id));
    if (
      cl.x + rad < bounds.minX ||
      cl.x - rad > bounds.maxX ||
      cl.y + rad < bounds.minY ||
      cl.y - rad > bounds.maxY
    ) {
      continue;
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0.12, 0.34 * cl.ratio);
    ctx.strokeStyle = cl.color || '#7dd3fc';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -(now * 0.015 + cl.id * 7);
    ctx.beginPath();
    ctx.arc(cl.x, cl.y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawResourceNodes2D(
  ctx: CanvasRenderingContext2D,
  nodes: readonly RenderResourceNode[],
  bounds: WorldBounds,
  zoomStrokeMult: number
): void {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = `700 13px ${FONT_MONO}`;

  for (let i = 0; i < nodes.length; i++) {
    const rn = nodes[i];
    if (
      rn.x + rn.radius + 32 < bounds.minX ||
      rn.x - rn.radius - 32 > bounds.maxX ||
      rn.y + rn.radius + 32 < bounds.minY ||
      rn.y - rn.radius - 32 > bounds.maxY
    ) {
      continue;
    }

    ctx.beginPath();
    ctx.arc(rn.x, rn.y, rn.radius, 0, Math.PI * 2);
    ctx.fillStyle = rn.depleted ? 'rgba(71, 85, 105, 0.14)' : hexToRgba(rn.color, 0.12, '#38bdf8');
    ctx.fill();
    ctx.strokeStyle = rn.depleted ? 'rgba(100, 116, 139, 0.55)' : rn.color;
    ctx.lineWidth = 2 * zoomStrokeMult;
    ctx.stroke();

    const lx = Math.round(rn.x);
    const ly = Math.round(rn.y);
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.lineWidth = Math.max(2.4, 2.8 * zoomStrokeMult);
    ctx.strokeText(rn.label, lx, ly);
    ctx.fillStyle = rn.depleted ? '#64748b' : rn.color;
    ctx.fillText(rn.label, lx, ly);
  }

  ctx.restore();
}

function drawWrecks2D(
  ctx: CanvasRenderingContext2D,
  wrecks: readonly RenderWreckField[],
  now: number,
  bounds: WorldBounds,
  zoomStrokeMult: number
): void {
  const pulse = 0.78 + 0.22 * Math.sin(now * 0.007);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = `700 10px ${FONT_MONO}`;

  for (let i = 0; i < wrecks.length; i++) {
    const wf = wrecks[i];
    if (
      wf.x + 32 < bounds.minX ||
      wf.x - 32 > bounds.maxX ||
      wf.y + 32 < bounds.minY ||
      wf.y - 32 > bounds.maxY
    ) {
      continue;
    }

    ctx.save();
    ctx.translate(wf.x, wf.y);
    ctx.fillStyle = wf.hasAmmo
      ? `rgba(250, 204, 21, ${(0.22 * pulse).toFixed(3)})`
      : 'rgba(100, 116, 139, 0.2)';
    ctx.strokeStyle = wf.hasAmmo ? '#facc15' : '#64748b';
    ctx.lineWidth = 1.8 * zoomStrokeMult;
    ctx.fillRect(-13, -13, 26, 26);
    ctx.strokeRect(-13, -13, 26, 26);

    ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.lineWidth = Math.max(2, 2.4 * zoomStrokeMult);
    ctx.strokeText(wf.label, 0, 0);
    ctx.fillStyle = wf.hasAmmo ? '#fde047' : '#94a3b8';
    ctx.fillText(wf.label, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

function drawVortexMines2D(
  ctx: CanvasRenderingContext2D,
  mines: readonly RenderVortexMine[],
  bounds: WorldBounds,
  zoomStrokeMult: number
): void {
  for (let i = 0; i < mines.length; i++) {
    const vm = mines[i];
    const rad = vm.triggered ? vm.radius : 18;
    if (
      vm.x + rad + 24 < bounds.minX ||
      vm.x - rad - 24 > bounds.maxX ||
      vm.y + rad + 24 < bounds.minY ||
      vm.y - rad - 24 > bounds.maxY
    ) {
      continue;
    }

    const color = vm.color || '#c084fc';
    ctx.save();
    if (vm.triggered) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 2 * zoomStrokeMult;
      ctx.setLineDash([10 * zoomStrokeMult, 8 * zoomStrokeMult]);
      ctx.beginPath();
      ctx.arc(vm.x, vm.y, vm.radius, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(192, 132, 252, 0.35)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(vm.x, vm.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawWormholes2D(
  ctx: CanvasRenderingContext2D,
  wormholes: readonly RenderWormhole[],
  now: number,
  bounds: WorldBounds,
  zoomStrokeMult: number
): void {
  const spin = now * 0.0025;
  for (let i = 0; i < wormholes.length; i++) {
    const wh = wormholes[i];
    const pad = wh.radius + 40;
    const minX = Math.min(wh.ox, wh.ex) - pad;
    const maxX = Math.max(wh.ox, wh.ex) + pad;
    const minY = Math.min(wh.oy, wh.ey) - pad;
    const maxY = Math.max(wh.oy, wh.ey) + pad;
    if (maxX < bounds.minX || minX > bounds.maxX || maxY < bounds.minY || minY > bounds.maxY) {
      continue;
    }

    const portalR = Math.max(18, wh.radius * 0.48);
    ctx.save();
    ctx.strokeStyle = wh.isTow ? 'rgba(251, 191, 36, 0.5)' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 2.6 * zoomStrokeMult;
    ctx.setLineDash([14 * zoomStrokeMult, 10 * zoomStrokeMult]);
    ctx.beginPath();
    ctx.moveTo(wh.ox, wh.oy);
    ctx.lineTo(wh.ex, wh.ey);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const [px, py] of [
      [wh.ox, wh.oy],
      [wh.ex, wh.ey],
    ]) {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
      ctx.strokeStyle = wh.color;
      ctx.lineWidth = 2.4 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(px, py, portalR * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.lineWidth = 1.5 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(px, py, portalR * 0.5, spin, spin + Math.PI * 1.25);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawRadarBlips2D(
  ctx: CanvasRenderingContext2D,
  blips: readonly RenderRadarBlip[],
  now: number,
  bounds: WorldBounds,
  zoomStrokeMult: number
): void {
  const pulseFrac = (now * 0.0012) % 1;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = `700 12px ${FONT_MONO}`;

  for (let i = 0; i < blips.length; i++) {
    const b = blips[i];
    if (
      b.x + 48 < bounds.minX ||
      b.x - 48 > bounds.maxX ||
      b.y + 48 < bounds.minY ||
      b.y - 48 > bounds.maxY
    ) {
      continue;
    }
    const color = b.color || '#f59e0b';

    ctx.strokeStyle = color;
    ctx.globalAlpha = (1 - pulseFrac) * 0.45;
    ctx.lineWidth = 1.6 * zoomStrokeMult;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 16 + pulseFrac * 24, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 * zoomStrokeMult;
    ctx.fillRect(-14, -14, 28, 28);
    ctx.strokeRect(-14, -14, 28, 28);
    ctx.restore();

    const lx = Math.round(b.x);
    const ly = Math.round(b.y);
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.lineWidth = Math.max(2.4, 2.8 * zoomStrokeMult);
    ctx.strokeText(b.label, lx, ly);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(b.label, lx, ly);
  }

  ctx.restore();
}

function drawFloatingTexts2D(
  ctx: CanvasRenderingContext2D,
  texts: readonly RenderFloatingText[],
  zoomStrokeMult: number
): void {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
  ctx.lineWidth = Math.max(2.6, 3 * zoomStrokeMult);
  let lastFloatFont = '';
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    ctx.globalAlpha = Math.max(0, Math.min(1, t.alpha));
    const stack = selectLabelFontStack(t.text, t.fontSize);
    const nextFont = `700 ${t.fontSize}px ${stack}`;
    if (nextFont !== lastFloatFont) {
      ctx.font = nextFont;
      lastFloatFont = nextFont;
    }
    const lx = Math.round(t.x);
    const ly = Math.round(t.y);
    ctx.strokeText(t.text, lx, ly);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, lx, ly);
  }
  ctx.restore();
}
