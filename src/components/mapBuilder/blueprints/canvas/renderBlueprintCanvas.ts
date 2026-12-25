// src/components/mapBuilder/blueprints/canvas/renderBlueprintCanvas.ts
import type { EnvBlueprint, EnvComponentKind } from '../../../../services/envService';
import type { SPAResource } from '../../../../services/spaService';
import type { CanvasToolMode } from '../../shared/editorHotkeys';
import { COMPONENT_KIND_META } from '../componentMeta';
import {
  type RayPoint,
  SOLID_COLLIDER_KINDS,
  TIER_COLORS,
  drawPolygonRock,
  traceTestShot,
} from './blueprintGeometry';

export interface RenderBlueprintCanvasParams {
  canvasSize: { width: number; height: number };
  zoom: number;
  pan: { x: number; y: number };
  ox: number;
  oy: number;
  rot: number;
  tick: number;
  showShipGhost: boolean;
  showCorridorOverlay: boolean;
  previewMotion: boolean;
  testShotMode: boolean;
  testRay: { start: RayPoint; end: RayPoint } | null;
  blueprint: EnvBlueprint | null;
  allBlueprints: EnvBlueprint[];
  boundingRadius: number;
  selectedIndex: number | null;
  hoveredIndex: number | null;
  hoveredResizeHandle: boolean;
  toolMode: CanvasToolMode;
  placementKind: EnvComponentKind;
  cursorWorld: RayPoint | null;
  resources: Record<string, SPAResource>;
}

export function renderBlueprintCanvas(
  ctx: CanvasRenderingContext2D,
  params: RenderBlueprintCanvasParams
): void {
  const {
    canvasSize,
    zoom,
    pan,
    ox,
    oy,
    rot,
    tick,
    showShipGhost,
    showCorridorOverlay,
    previewMotion,
    testShotMode,
    testRay,
    blueprint,
    allBlueprints,
    boundingRadius,
    selectedIndex,
    hoveredIndex,
    hoveredResizeHandle,
    toolMode,
    placementKind,
    cursorWorld,
    resources,
  } = params;

  const canvas = ctx.canvas;
  const dpr = window.devicePixelRatio || 1;
  const targetW = Math.round(canvasSize.width * dpr);
  const targetH = Math.round(canvasSize.height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#060a12';
  ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

  const cx = canvasSize.width / 2 + pan.x;
  const cy = canvasSize.height / 2 + pan.y;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);

  // Infinite Pan-Aware Grid
  const visMinX = Math.floor(-cx / zoom / 50) * 50 - 50;
  const visMaxX = Math.ceil((canvasSize.width - cx) / zoom / 50) * 50 + 50;
  const visMinY = Math.floor(-cy / zoom / 50) * 50 - 50;
  const visMaxY = Math.ceil((canvasSize.height - cy) / zoom / 50) * 50 + 50;

  ctx.lineWidth = 1 / zoom;
  for (let gx = visMinX; gx <= visMaxX; gx += 50) {
    ctx.strokeStyle =
      gx === 0
        ? 'rgba(56,189,248,0.28)'
        : gx % 100 === 0
        ? 'rgba(148,163,184,0.12)'
        : 'rgba(148,163,184,0.045)';
    ctx.beginPath();
    ctx.moveTo(gx, visMinY);
    ctx.lineTo(gx, visMaxY);
    ctx.stroke();
  }
  for (let gy = visMinY; gy <= visMaxY; gy += 50) {
    ctx.strokeStyle =
      gy === 0
        ? 'rgba(56,189,248,0.28)'
        : gy % 100 === 0
        ? 'rgba(148,163,184,0.12)'
        : 'rgba(148,163,184,0.045)';
    ctx.beginPath();
    ctx.moveTo(visMinX, gy);
    ctx.lineTo(visMaxX, gy);
    ctx.stroke();
  }

  if (blueprint) {
    // Ship Scale Reference Ghosts
    if (showShipGhost && !previewMotion) {
      const ghostX = -boundingRadius - 95;
      const ghosts = [
        { label: '1W Viper (21px)', y: -75, r: 21.5, color: 'rgba(56,189,248,0.5)' },
        { label: '3W Cruiser (28px)', y: 0, r: 28.5, color: 'rgba(251,191,36,0.5)' },
        { label: '5W Flagship (35px)', y: 80, r: 35.5, color: 'rgba(248,113,113,0.5)' },
      ];
      for (const g of ghosts) {
        ctx.save();
        ctx.translate(ghostX, g.y);
        ctx.strokeStyle = g.color;
        ctx.fillStyle = g.color.replace('0.5', '0.12');
        ctx.lineWidth = 1.5 / zoom;
        ctx.setLineDash([4 / zoom, 3 / zoom]);
        ctx.beginPath();
        ctx.arc(0, 0, g.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(226,232,240,0.7)';
        ctx.font = `${10 / zoom}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(g.label, 0, g.r + 13 / zoom);
        ctx.restore();
      }
    }

    // Rigid Object Frame
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(rot);

    // Gravity / Repulsion Physics Field Envelope
    if (blueprint.physicsProfile.gravity_radius > 0) {
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.32)';
      ctx.lineWidth = 1.5 / zoom;
      ctx.setLineDash([5 / zoom, 5 / zoom]);
      ctx.beginPath();
      ctx.arc(0, 0, blueprint.physicsProfile.gravity_radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (blueprint.physicsProfile.repulsion_radius > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.8 / zoom;
      ctx.setLineDash([6 / zoom, 4 / zoom]);
      ctx.beginPath();
      ctx.arc(0, 0, blueprint.physicsProfile.repulsion_radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Enclosing Wrap Bounding Radius
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.5 / zoom;
    ctx.setLineDash([8 / zoom, 6 / zoom]);
    ctx.beginPath();
    ctx.arc(0, 0, boundingRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw components back-to-front (largest radii first so inner cores/nodes stay visible)
    const order = blueprint.components
      .map((c, idx) => ({ c, idx }))
      .sort((a, b) => b.c.radius - a.c.radius);

    for (const { c, idx } of order) {
      const isSel = !previewMotion && idx === selectedIndex;
      const isHov = !previewMotion && idx === hoveredIndex;
      const resColor =
        c.is_node && c.pinned_resource && resources[c.pinned_resource]
          ? resources[c.pinned_resource].colorHex
          : c.is_node
          ? TIER_COLORS[c.slot_tier || 'any'] || '#facc15'
          : c.color_hex || '#64748b';

      ctx.save();
      if (c.kind === 'nebula_blob') {
        const cloudColor = c.color_hex || resColor;
        const ng = ctx.createRadialGradient(c.dx, c.dy, c.radius * 0.1, c.dx, c.dy, c.radius);
        ng.addColorStop(0, `${cloudColor}66`);
        ng.addColorStop(0.7, `${cloudColor}28`);
        ng.addColorStop(1, `${cloudColor}00`);
        ctx.fillStyle = ng;
        ctx.beginPath();
        ctx.arc(c.dx, c.dy, c.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isSel ? '#ffffff' : `${cloudColor}99`;
        ctx.lineWidth = (isSel ? 2.5 : 1.2) / zoom;
        ctx.setLineDash([5 / zoom, 4 / zoom]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (c.kind === 'gas_outer' || c.kind === 'gas_deep' || c.kind === 'gas_core') {
        const alpha = c.kind === 'gas_core' ? 'aa' : c.kind === 'gas_deep' ? '55' : '2a';
        ctx.fillStyle = `${c.color_hex || '#a855f7'}${alpha}`;
        ctx.beginPath();
        ctx.arc(c.dx, c.dy, c.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isSel ? '#ffffff' : c.color_hex || '#c084fc';
        ctx.lineWidth = (isSel ? 3 : 1.8) / zoom;
        ctx.stroke();
      } else if (c.kind === 'rift_field') {
        const fieldColor = c.color_hex || '#38bdf8';
        const rg = ctx.createRadialGradient(
          c.dx,
          c.dy,
          c.inner_radius || 20,
          c.dx,
          c.dy,
          c.radius
        );
        rg.addColorStop(0, `${fieldColor}59`);
        rg.addColorStop(1, `${fieldColor}08`);
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(c.dx, c.dy, c.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isSel ? '#ffffff' : fieldColor;
        ctx.lineWidth = (isSel ? 2.5 : 1.5) / zoom;
        ctx.stroke();
      } else if (c.kind === 'solid_core' || c.kind === 'rift_core' || c.kind === 'comet_core') {
        ctx.fillStyle = c.color_hex || '#334155';
        ctx.beginPath();
        ctx.arc(c.dx, c.dy, c.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isSel ? '#ffffff' : isHov ? '#e2e8f0' : resColor;
        ctx.lineWidth = (isSel ? 3 : 2) / zoom;
        ctx.stroke();
      } else {
        drawPolygonRock(ctx, c.dx, c.dy, c.radius, idx + 1);
        ctx.fillStyle = c.color_hex ? `${c.color_hex}55` : c.is_node ? '#1e293b' : '#334155';
        ctx.fill();
        ctx.strokeStyle = isSel
          ? '#ffffff'
          : c.is_node
          ? resColor
          : isHov
          ? '#cbd5e1'
          : c.color_hex || '#64748b';
        ctx.lineWidth = (isSel ? 3 : 1.8) / zoom;
        ctx.stroke();
      }

      if (c.is_node) {
        ctx.fillStyle = resColor;
        ctx.beginPath();
        ctx.arc(c.dx, c.dy, Math.max(6, Math.min(18, c.radius * 0.34)), 0, Math.PI * 2);
        ctx.fill();
      }

      if (isSel) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
        ctx.lineWidth = 2 / zoom;
        ctx.setLineDash([5 / zoom, 3 / zoom]);
        ctx.beginPath();
        ctx.arc(c.dx, c.dy, c.radius + 6 / zoom, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (toolMode === 'select' && !testShotMode) {
          const hx = c.dx + c.radius;
          const hy = c.dy;
          const handleR = 5.5 / zoom;
          ctx.fillStyle = hoveredResizeHandle ? '#ffffff' : '#38bdf8';
          ctx.strokeStyle = '#060a12';
          ctx.lineWidth = 1.5 / zoom;
          ctx.beginPath();
          ctx.arc(hx, hy, handleR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      const kindLabel = (COMPONENT_KIND_META[c.kind]?.short || c.kind).toUpperCase();
      ctx.fillStyle = isSel ? '#7dd3fc' : '#e2e8f0';
      ctx.font = `${isSel ? 700 : 600} ${9 / zoom}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`#${idx + 1} ${kindLabel}`, c.dx, c.dy + c.radius + 13 / zoom);
      ctx.restore();
    }

    // Place-Mode Cursor Ghost Preview
    if (toolMode === 'place' && !previewMotion && !testShotMode && cursorWorld) {
      const ghostMeta = COMPONENT_KIND_META[placementKind] || COMPONENT_KIND_META.solid_rock;
      const gr = ghostMeta.defaultRadius;
      ctx.save();
      ctx.fillStyle = `${ghostMeta.defaultColor}22`;
      ctx.strokeStyle = `${ghostMeta.defaultColor}cc`;
      ctx.lineWidth = 1.8 / zoom;
      ctx.setLineDash([6 / zoom, 4 / zoom]);
      ctx.beginPath();
      ctx.arc(cursorWorld.x, cursorWorld.y, gr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `700 ${9 / zoom}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `+ ${ghostMeta.short.toUpperCase()} (${cursorWorld.x}, ${cursorWorld.y})`,
        cursorWorld.x,
        cursorWorld.y + gr + 13 / zoom
      );
      ctx.restore();
    }

    // 1W/2W Corridor Gap Overlay
    if (showCorridorOverlay && !previewMotion) {
      const solids = blueprint.components.filter((c) => SOLID_COLLIDER_KINDS.has(c.kind));
      for (let i = 0; i < solids.length; i++) {
        for (let j = i + 1; j < solids.length; j++) {
          const a = solids[i];
          const b = solids[j];
          const centerDist = Math.hypot(b.dx - a.dx, b.dy - a.dy);
          const gap = centerDist - a.radius - b.radius;
          if (gap > 0 && gap < 140) {
            const passable1W2W = gap >= 48;
            ctx.strokeStyle = passable1W2W
              ? 'rgba(52,211,153,0.65)'
              : 'rgba(251,113,133,0.6)';
            ctx.lineWidth = 1.5 / zoom;
            ctx.setLineDash([4 / zoom, 3 / zoom]);
            ctx.beginPath();
            ctx.moveTo(a.dx, a.dy);
            ctx.lineTo(b.dx, b.dy);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = passable1W2W ? '#34d399' : '#fb7185';
            ctx.font = `700 ${9 / zoom}px ui-monospace, monospace`;
            ctx.textAlign = 'center';
            ctx.fillText(`${Math.round(gap)}px`, (a.dx + b.dx) / 2, (a.dy + b.dy) / 2);
          }
        }
      }
    }

    // Orbiting Moons Preview
    for (const ch of blueprint.orbitingChildren) {
      const childBp = allBlueprints.find((b) => b.blueprintId === ch.child_blueprint_id);
      const orbitAngle = ch.start_angle + tick * ch.orbit_speed;
      const mx = Math.cos(orbitAngle) * ch.orbit_radius;
      const my = Math.sin(orbitAngle) * ch.orbit_radius;
      const mr = (childBp ? childBp.boundingRadius * 0.65 : 34) * (ch.scale || 1);

      ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
      ctx.lineWidth = 1.3 / zoom;
      ctx.setLineDash([6 / zoom, 5 / zoom]);
      ctx.beginPath();
      ctx.arc(0, 0, ch.orbit_radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2 / zoom;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.font = `700 ${9 / zoom}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(childBp?.name || `Moon #${ch.child_blueprint_id}`, mx, my + mr + 12 / zoom);
    }

    ctx.restore(); // end object frame

    // Live Test Shot Raycaster Overlay
    if (testShotMode && testRay) {
      const traced = traceTestShot(testRay.start, testRay.end, blueprint);
      if (traced.points.length >= 2) {
        ctx.strokeStyle =
          traced.outcome === 'blocked'
            ? '#f43f5e'
            : traced.outcome === 'refracted'
            ? '#38bdf8'
            : '#4ade80';
        ctx.lineWidth = 3 / zoom;
        ctx.beginPath();
        ctx.moveTo(traced.points[0].x, traced.points[0].y);
        for (let i = 1; i < traced.points.length; i++) {
          ctx.lineTo(traced.points[i].x, traced.points[i].y);
        }
        ctx.stroke();

        const last = traced.points[traced.points.length - 1];
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.arc(last.x, last.y, 6 / zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = `800 ${11 / zoom}px ui-monospace, monospace`;
        ctx.fillText(traced.outcome.toUpperCase(), last.x + 12 / zoom, last.y - 8 / zoom);
      }
    }
  }

  ctx.restore(); // end viewport transform
  ctx.restore(); // end dpr
}
