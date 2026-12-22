// src/components/mapBuilder/blueprints/BlueprintCanvas.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Layers,
  Play,
  Plus,
  Save,
  SlidersHorizontal,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useHotkeys } from 'react-hotkeys-hook';
import { SPAResource } from '../../../services/spaService';
import {
  ENV_OBJECT_TYPE_META,
  EnvBlueprint,
  EnvComponentKind,
  EnvComponentSpec,
  OrbitingChildSpec,
  computeEnvBoundingRadius,
} from '../../../services/envService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { FloatingWindow } from '../../common/FloatingWindow';
import { MapBuilderSelect } from '../MapBuilderSelect';
import { COMPONENT_KIND_META, createComponentByKind } from './componentMeta';

export interface BlueprintCanvasProps {
  blueprint: EnvBlueprint | null;
  allBlueprints: EnvBlueprint[];
  resources: Record<string, SPAResource>;
  selectedIndex: number | null;
  placementKind: EnvComponentKind;
  saving: boolean;
  dirty: boolean;
  propertiesOpen: boolean;
  componentsModalOpen: boolean;
  moonsModalOpen: boolean;
  moonsZIndex: number;
  boundsRef: React.RefObject<HTMLDivElement | null>;
  onSelectIndex: (idx: number | null) => void;
  onAddComponent: () => void;
  onChangeComponents: (components: EnvComponentSpec[]) => void;
  onChangeOrbitingChildren: (children: OrbitingChildSpec[]) => void;
  onOpenNewModal: () => void;
  onOpenLibraryModal: () => void;
  onToggleProperties: () => void;
  onToggleComponentsModal: () => void;
  onToggleMoonsModal: () => void;
  onFocusMoonsModal: () => void;
  onSave: () => void;
  hotkeysDisabled?: boolean;
  children?: React.ReactNode;
}

function isInteractiveControlTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      'button, a, input, textarea, select, [role="button"], [role="switch"], [role="combobox"], [role="dialog"]'
    )
  );
}

interface BufferedMoonNumInputProps {
  value: number;
  min?: number;
  fallback: number;
  allowNegative?: boolean;
  className?: string;
  onCommit: (next: number) => void;
}

const BufferedMoonNumInput: React.FC<BufferedMoonNumInputProps> = ({
  value,
  min,
  fallback,
  allowNegative = false,
  className,
  onCommit,
}) => {
  const [text, setText] = useState<string>(String(value));
  const [focused, setFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  return (
    <Input
      type="text"
      inputMode="decimal"
      value={focused ? text : String(value)}
      onFocus={() => {
        setFocused(true);
        setText(String(value));
      }}
      onChange={(e) => {
        const nextText = e.target.value;
        const pattern = allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/;
        if (!pattern.test(nextText)) return;
        setText(nextText);
        if (
          nextText === '' ||
          nextText === '-' ||
          nextText === '.' ||
          nextText === '-.' ||
          nextText.endsWith('.')
        ) {
          return;
        }
        const parsed = Number(nextText);
        if (!Number.isFinite(parsed)) return;
        if (min === undefined || parsed >= min) {
          onCommit(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const trimmed = text.trim();
        if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
          setText(String(value));
          return;
        }
        const parsed = Number(trimmed);
        let next = Number.isFinite(parsed) ? parsed : fallback;
        if (min !== undefined) next = Math.max(min, next);
        setText(String(next));
        onCommit(next);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className={className}
    />
  );
};

const TIER_COLORS: Record<string, string> = {
  common: '#d97706',
  mid: '#a855f7',
  rare: '#38bdf8',
  any: '#facc15',
};

const MAX_OFFSET = 2400;
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.5;

function drawPolygonRock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  seed: number
) {
  const verts = 11;
  ctx.beginPath();
  for (let i = 0; i < verts; i++) {
    const a = (i / verts) * Math.PI * 2;
    const jitter = 0.87 + 0.13 * Math.sin(seed * 3.1 + i * 2.2) * Math.cos(seed * 1.7 - i * 1.1);
    const r = radius * jitter;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

interface RayPoint {
  x: number;
  y: number;
}

/** Traces a live Test Shot ray against solid cover & Singularity Rift refraction fields. */
function traceTestShot(
  start: RayPoint,
  target: RayPoint,
  bp: EnvBlueprint
): { points: RayPoint[]; outcome: 'clear' | 'blocked' | 'refracted' } {
  const dx = target.x - start.x;
  const dy = target.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return { points: [start], outcome: 'clear' };

  let vx = (dx / dist) * 6;
  let vy = (dy / dist) * 6;
  let x = start.x;
  let y = start.y;
  let refracted = false;
  let outcome: 'clear' | 'blocked' | 'refracted' = 'clear';
  const points: RayPoint[] = [{ x, y }];

  for (let step = 0; step < 180; step++) {
    x += vx;
    y += vy;

    if (
      !refracted &&
      bp.physicsProfile.projectile_behavior === 'refract' &&
      bp.physicsProfile.refract_angle_rad !== 0
    ) {
      const rField = bp.components.find((c) => c.kind === 'rift_field');
      const rRad = rField ? rField.radius : bp.physicsProfile.repulsion_radius;
      const fx = rField ? rField.dx : 0;
      const fy = rField ? rField.dy : 0;
      if (rRad > 0 && Math.hypot(x - fx, y - fy) <= rRad) {
        const cross = (x - fx) * vy - (y - fy) * vx;
        const sign = cross >= 0 ? 1 : -1;
        const ang = Math.atan2(vy, vx) + sign * bp.physicsProfile.refract_angle_rad;
        const spd = Math.hypot(vx, vy);
        vx = Math.cos(ang) * spd;
        vy = Math.sin(ang) * spd;
        refracted = true;
        outcome = 'refracted';
        points.push({ x, y });
      }
    }

    if (bp.physicsProfile.projectile_behavior === 'block') {
      let hit = false;
      for (const c of bp.components) {
        if (
          c.kind === 'solid_rock' ||
          c.kind === 'solid_core' ||
          c.kind === 'resource_node' ||
          c.kind === 'crater_node' ||
          c.kind === 'cave_mouth'
        ) {
          if (Math.hypot(x - c.dx, y - c.dy) <= c.radius) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        points.push({ x, y });
        return { points, outcome: 'blocked' };
      }
    }

    if (step % 4 === 0) points.push({ x, y });
  }
  points.push({ x, y });
  return { points, outcome };
}

export const BlueprintCanvas: React.FC<BlueprintCanvasProps> = ({
  blueprint,
  allBlueprints,
  resources,
  selectedIndex,
  placementKind,
  saving,
  dirty,
  propertiesOpen,
  componentsModalOpen,
  moonsModalOpen,
  moonsZIndex,
  boundsRef,
  onSelectIndex,
  onAddComponent,
  onChangeComponents,
  onChangeOrbitingChildren,
  onOpenNewModal,
  onOpenLibraryModal,
  onToggleProperties,
  onToggleComponentsModal,
  onToggleMoonsModal,
  onFocusMoonsModal,
  onSave,
  hotkeysDisabled = false,
  children,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 1024, height: 640 });
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [spaceDown, setSpaceDown] = useState<boolean>(false);
  const [showShipGhost, setShowShipGhost] = useState<boolean>(true);
  const [showCorridorOverlay, setShowCorridorOverlay] = useState<boolean>(false);
  const [previewMotion, setPreviewMotion] = useState<boolean>(false);
  const [testShotMode, setTestShotMode] = useState<boolean>(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const [testRay, setTestRay] = useState<{ start: RayPoint; end: RayPoint } | null>(null);
  const testRayDraggingRef = useRef<boolean>(false);

  const draggingIndexRef = useRef<number | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const panningRef = useRef<{
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const previewRef = useRef({ x: 0, y: 0, angle: 0, tick: 0, vx: 0.6, vy: 0.25 });

  const boundingRadius = useMemo(
    () => (blueprint ? computeEnvBoundingRadius(blueprint, allBlueprints) : 0),
    [blueprint, allBlueprints]
  );

  const moonBlueprints = useMemo(
    () =>
      blueprint
        ? allBlueprints.filter(
            (b) => b.objectType === 'moon' && b.blueprintId !== blueprint.blueprintId
          )
        : [],
    [allBlueprints, blueprint]
  );

  const canAttachMoons =
    blueprint !== null &&
    (blueprint.objectType === 'major_world' ||
      blueprint.objectType === 'gas_giant' ||
      blueprint.objectType === 'mineral_planetoid');

  const nodeCount = useMemo(
    () => (blueprint ? blueprint.components.filter((c) => c.is_node).length : 0),
    [blueprint]
  );

  // Sync canvas dimensions to full workspace container
  useEffect(() => {
    const el = boundsRef.current;
    if (!el) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setCanvasSize({ width: Math.floor(r.width), height: Math.floor(r.height) });
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [boundsRef]);

  // Reset motion preview & test ray when switching blueprint
  useEffect(() => {
    setPreviewMotion(false);
    setTestShotMode(false);
    setTestRay(null);
    setPan({ x: 0, y: 0 });
    setZoom(1.0);
  }, [blueprint?.blueprintId, blueprint?.objectType]);

  // Preview motion initialization
  useEffect(() => {
    if (!previewMotion || !blueprint) {
      previewRef.current = { x: 0, y: 0, angle: 0, tick: 0, vx: 0, vy: 0 };
      return;
    }
    const mot = blueprint.motionProfile;
    const avgSpd = Math.max(0.15, (mot.speed_min + mot.speed_max) / 2);
    const boost = mot.mode === 'transient_transit' ? 1.0 : 1.7;
    previewRef.current = {
      x: 0,
      y: 0,
      angle: 0,
      tick: 0,
      vx: Math.cos(0.35) * avgSpd * boost,
      vy: Math.sin(0.35) * avgSpd * boost,
    };
  }, [previewMotion, blueprint]);

  // Clear Space hold-to-pan on window blur or when a modal disables hotkeys
  useEffect(() => {
    if (hotkeysDisabled) setSpaceDown(false);
  }, [hotkeysDisabled]);

  useEffect(() => {
    const handleBlur = () => setSpaceDown(false);
    window.addEventListener('blur', handleBlur);
    return () => window.removeEventListener('blur', handleBlur);
  }, []);

  // Keyboard shortcuts: Spacebar hold-to-pan (split keydown/keyup hooks so react-hotkeys-hook fires both)
  // + Delete/Backspace to remove the selected blueprint component
  useHotkeys(
    'space',
    (e) => {
      if (!e.repeat) setSpaceDown(true);
    },
    {
      enabled: !hotkeysDisabled,
      preventDefault: true,
      keydown: true,
      keyup: false,
      ignoreEventWhen: (e) => isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'space',
    () => setSpaceDown(false),
    {
      enabled: !hotkeysDisabled,
      keydown: false,
      keyup: true,
      enableOnFormTags: true,
    }
  );

  const canDeleteSelectedComponent = Boolean(
    !hotkeysDisabled &&
      blueprint &&
      !previewMotion &&
      !testShotMode &&
      selectedIndex !== null &&
      blueprint.components.length > 1
  );
  useHotkeys(
    'delete, backspace',
    () => {
      if (!blueprint || selectedIndex === null || blueprint.components.length <= 1) return;
      onChangeComponents(blueprint.components.filter((_, i) => i !== selectedIndex));
      onSelectIndex(null);
    },
    {
      enabled: canDeleteSelectedComponent,
      preventDefault: true,
      ignoreEventWhen: (e) => e.repeat || isInteractiveControlTarget(e.target),
    }
  );

  const screenToLocal = useCallback(
    (clientX: number, clientY: number): RayPoint => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left - (canvasSize.width / 2 + pan.x)) / zoom,
        y: (clientY - rect.top - (canvasSize.height / 2 + pan.y)) / zoom,
      };
    },
    [canvasSize.width, canvasSize.height, pan.x, pan.y, zoom]
  );

  // Hit-test smallest/topmost component first so inner cores/nodes stay clickable
  const hitTestComponent = useCallback(
    (lx: number, ly: number): number | null => {
      if (!blueprint) return null;
      let bestIdx: number | null = null;
      let bestRad = Infinity;
      blueprint.components.forEach((c, idx) => {
        const d = Math.hypot(lx - c.dx, ly - c.dy);
        if (d <= c.radius + 4 && c.radius < bestRad) {
          bestRad = c.radius;
          bestIdx = idx;
        }
      });
      return bestIdx;
    },
    [blueprint]
  );

  const patchComponent = useCallback(
    (idx: number, patch: Partial<EnvComponentSpec>) => {
      if (!blueprint) return;
      onChangeComponents(blueprint.components.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
    },
    [blueprint, onChangeComponents]
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Middle-click or Space+left-click pans the canvas
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      e.preventDefault();
      panningRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: pan.x,
        originY: pan.y,
      };
      return;
    }

    if (!blueprint || previewMotion) return;
    const local = screenToLocal(e.clientX, e.clientY);

    if (testShotMode) {
      if (e.button === 0) {
        testRayDraggingRef.current = true;
        setTestRay({ start: local, end: local });
      }
      return;
    }

    if (e.button === 2) {
      const hit = hitTestComponent(local.x, local.y);
      if (hit !== null && blueprint.components.length > 1) {
        onChangeComponents(blueprint.components.filter((_, i) => i !== hit));
        if (selectedIndex === hit) {
          onSelectIndex(null);
        } else if (selectedIndex !== null && selectedIndex > hit) {
          onSelectIndex(selectedIndex - 1);
        }
      }
      return;
    }
    if (e.button !== 0) return;

    const hit = hitTestComponent(local.x, local.y);
    if (hit !== null) {
      draggingIndexRef.current = hit;
      dragOffsetRef.current = {
        x: local.x - blueprint.components[hit].dx,
        y: local.y - blueprint.components[hit].dy,
      };
      onSelectIndex(hit);
    } else {
      const clampedX = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, Math.round(local.x)));
      const clampedY = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, Math.round(local.y)));
      const nextComp = createComponentByKind(
        placementKind,
        clampedX,
        clampedY,
        blueprint.components.length + 1
      );
      const next = [...blueprint.components, nextComp];
      onChangeComponents(next);
      onSelectIndex(next.length - 1);
      draggingIndexRef.current = next.length - 1;
      dragOffsetRef.current = { x: 0, y: 0 };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (panningRef.current) {
      const st = panningRef.current;
      setPan({
        x: Math.round(st.originX + (e.clientX - st.startClientX)),
        y: Math.round(st.originY + (e.clientY - st.startClientY)),
      });
      return;
    }

    if (!blueprint || previewMotion) return;
    const local = screenToLocal(e.clientX, e.clientY);

    if (testShotMode) {
      if (testRayDraggingRef.current) {
        setTestRay((prev) => (prev ? { ...prev, end: local } : null));
      }
      return;
    }

    if (draggingIndexRef.current !== null) {
      const idx = draggingIndexRef.current;
      const clampedX = Math.max(
        -MAX_OFFSET,
        Math.min(MAX_OFFSET, Math.round(local.x - dragOffsetRef.current.x))
      );
      const clampedY = Math.max(
        -MAX_OFFSET,
        Math.min(MAX_OFFSET, Math.round(local.y - dragOffsetRef.current.y))
      );
      patchComponent(idx, { dx: clampedX, dy: clampedY });
      return;
    }

    setHoveredIndex(hitTestComponent(local.x, local.y));
  };

  const handleMouseUp = () => {
    panningRef.current = null;
    draggingIndexRef.current = null;
    testRayDraggingRef.current = false;
  };

  const handleWheelRef = useRef<(e: WheelEvent) => void>(() => {});
  handleWheelRef.current = (e: WheelEvent) => {
    e.preventDefault();
    if (!blueprint || previewMotion || testShotMode) return;
    const local = screenToLocal(e.clientX, e.clientY);
    const hovered = hitTestComponent(local.x, local.y);
    if (hovered !== null && blueprint.components[hovered]) {
      const delta = e.deltaY < 0 ? 4 : -4;
      const nextR = Math.max(
        12,
        Math.min(320, Math.round(blueprint.components[hovered].radius + delta))
      );
      patchComponent(hovered, { radius: nextR });
      if (selectedIndex !== hovered) onSelectIndex(hovered);
    } else {
      setZoom((z) =>
        Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((z * (e.deltaY < 0 ? 1.1 : 0.9)).toFixed(2))))
      );
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => handleWheelRef.current(e);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  // Render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const draw = () => {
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

      let ox = 0;
      let oy = 0;
      let rot = 0;
      let tick = 0;

      if (previewMotion && blueprint) {
        const st = previewRef.current;
        st.tick++;
        st.x += st.vx;
        st.y += st.vy;
        st.angle += blueprint.motionProfile.spin_rate;
        const halfW = canvasSize.width / (2 * zoom) + boundingRadius;
        const halfH = canvasSize.height / (2 * zoom) + boundingRadius;
        if (st.x > halfW) st.x = -halfW;
        if (st.x < -halfW) st.x = halfW;
        if (st.y > halfH) st.y = -halfH;
        if (st.y < -halfH) st.y = halfH;
        ox = st.x;
        oy = st.y;
        rot = st.angle;
        tick = st.tick;
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(zoom, zoom);

      // Infinite Pan-Aware Grid
      const visMinX = Math.floor((-cx / zoom) / 50) * 50 - 50;
      const visMaxX = Math.ceil(((canvasSize.width - cx) / zoom) / 50) * 50 + 50;
      const visMinY = Math.floor((-cy / zoom) / 50) * 50 - 50;
      const visMaxY = Math.ceil(((canvasSize.height - cy) / zoom) / 50) * 50 + 50;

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
          }

          const kindLabel = (COMPONENT_KIND_META[c.kind]?.short || c.kind).toUpperCase();
          ctx.fillStyle = isSel ? '#7dd3fc' : '#e2e8f0';
          ctx.font = `${isSel ? 700 : 600} ${9 / zoom}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.fillText(`#${idx + 1} ${kindLabel}`, c.dx, c.dy + c.radius + 13 / zoom);
          ctx.restore();
        }

        // 1W/2W Corridor Gap Overlay
        if (showCorridorOverlay && !previewMotion) {
          const solids = blueprint.components.filter(
            (c) => c.kind === 'solid_rock' || c.kind === 'resource_node'
          );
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

      if (previewMotion && blueprint) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    canvasSize,
    zoom,
    pan,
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
    resources,
  ]);

  const meta = blueprint ? ENV_OBJECT_TYPE_META[blueprint.objectType] : null;
  const placementMeta = COMPONENT_KIND_META[placementKind] || COMPONENT_KIND_META.solid_rock;

  return (
    <div className="relative flex flex-col flex-1 min-h-0 w-full bg-[var(--spa-bg-void)] select-none overflow-hidden font-mono">
      {/* Unified Canvas-First Top Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[var(--spa-bg-surface)] border-b border-[var(--spa-border-subtle)] text-xs text-[var(--spa-text-secondary)] z-20">
        {/* Left: Primary Blueprint Actions & Active Object Identity */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Button
            type="button"
            size="sm"
            onClick={onOpenNewModal}
            className="h-7 rounded-none px-3 bg-[var(--spa-amber)] hover:bg-[var(--spa-amber-hi)] text-slate-950 font-display text-xs font-bold uppercase tracking-[0.1em] transition-colors duration-75 ease-linear cursor-pointer shrink-0"
          >
            <Plus className="size-3.5" />
            <span>New Celestial Blueprint</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onOpenLibraryModal}
            className="h-7 rounded-none px-2.5 bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] font-mono text-[11px] font-semibold transition-colors duration-75 ease-linear cursor-pointer shrink-0"
          >
            <Layers className="size-3.5" />
            <span>Load ({allBlueprints.length})</span>
          </Button>

          {blueprint && meta && (
            <>
              <div className="h-4 w-px bg-[var(--spa-border-subtle)] mx-0.5 hidden sm:block" />

              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="size-2 rounded-none shrink-0"
                  style={{ backgroundColor: meta.color }}
                />
                <span className="font-display text-sm font-bold text-[var(--spa-text-primary)] truncate max-w-[200px]">
                  {blueprint.name || 'Untitled Blueprint'}
                </span>
                <Badge
                  variant="outline"
                  className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] shrink-0"
                  style={{ color: meta.color }}
                >
                  {meta.short}
                </Badge>
                <span className="text-[10px] text-[var(--spa-text-secondary)] hidden lg:inline shrink-0 tabular-nums">
                  {blueprint.components.length} parts
                  {nodeCount > 0 ? ` · ${nodeCount} nodes` : ''} · R:{boundingRadius}px
                </span>
              </div>

              <Button
                type="button"
                size="sm"
                variant={dirty ? 'default' : 'outline'}
                disabled={saving || !blueprint.name.trim() || blueprint.components.length === 0}
                onClick={onSave}
                className={cn(
                  'h-7 rounded-none px-2.5 font-display text-xs font-bold uppercase tracking-[0.1em] transition-colors duration-75 ease-linear cursor-pointer shrink-0',
                  dirty
                    ? 'bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hi)] text-slate-950'
                    : 'bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)]'
                )}
              >
                <Save className="size-3" />
                <span>{saving ? 'Saving...' : dirty ? 'Save*' : 'Save'}</span>
              </Button>
            </>
          )}
        </div>

        {/* Right: Building Controls, Floating Modal Toggles & Viewport Tools */}
        {blueprint && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={previewMotion}
              onClick={onAddComponent}
              className="h-7 rounded-none px-2.5 bg-[var(--spa-cyan)]/14 hover:bg-[var(--spa-cyan)]/26 border-[var(--spa-cyan)]/45 text-[var(--spa-cyan)] font-mono font-semibold text-[11px] transition-colors duration-75 ease-linear cursor-pointer"
              title={`Add ${placementMeta.label} to this map object (unlimited)`}
            >
              <Plus className="size-3" />
              <span>Add Component</span>
            </Button>

            <div className="h-4 w-px bg-[var(--spa-border-subtle)] mx-0.5" />

            {/* Floating Modal Toggles */}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onToggleProperties}
              className={cn(
                'h-7 rounded-none px-2.5 font-mono text-[11px] font-semibold transition-colors duration-75 ease-linear cursor-pointer',
                propertiesOpen
                  ? 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/65 text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan)]/28'
                  : 'bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-secondary)]'
              )}
              title="Toggle Map Object Properties window"
            >
              <SlidersHorizontal className="size-3" />
              <span>Properties</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onToggleComponentsModal}
              className={cn(
                'h-7 rounded-none px-2.5 font-mono text-[11px] font-semibold transition-colors duration-75 ease-linear cursor-pointer',
                componentsModalOpen
                  ? 'bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/65 text-[var(--spa-amber)] hover:bg-[var(--spa-amber)]/28'
                  : 'bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-secondary)]'
              )}
              title="Toggle Components window"
            >
              <span>Components</span>
            </Button>

            {canAttachMoons && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onToggleMoonsModal}
                className={cn(
                  'h-7 rounded-none px-2.5 font-mono text-[11px] font-semibold transition-colors duration-75 ease-linear cursor-pointer',
                  moonsModalOpen
                    ? 'bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/65 text-[var(--spa-amber)] hover:bg-[var(--spa-amber)]/28'
                    : 'bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-secondary)]'
                )}
              >
                Moons ({blueprint.orbitingChildren.length})
              </Button>
            )}

            <div className="h-4 w-px bg-[var(--spa-border-subtle)] mx-0.5 hidden md:block" />

            {/* Zoom Controls */}
            <div className="inline-flex items-center">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="outline"
                      onClick={() =>
                        setZoom((z) => Math.max(MIN_ZOOM, Number((z - 0.15).toFixed(2))))
                      }
                      aria-label="Zoom out"
                      className="h-7 w-7 rounded-none bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] transition-colors duration-75 ease-linear cursor-pointer"
                    />
                  }
                >
                  <ZoomOut className="size-3.5" />
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  Zoom Out
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setZoom(1.0);
                        setPan({ x: 0, y: 0 });
                      }}
                      className="h-7 rounded-none px-2 -mx-px bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] font-mono text-[11px] tabular-nums transition-colors duration-75 ease-linear cursor-pointer"
                    />
                  }
                >
                  {Math.round(zoom * 100)}%
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  Reset Zoom &amp; Pan
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="outline"
                      onClick={() =>
                        setZoom((z) => Math.min(MAX_ZOOM, Number((z + 0.15).toFixed(2))))
                      }
                      aria-label="Zoom in"
                      className="h-7 w-7 rounded-none bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] transition-colors duration-75 ease-linear cursor-pointer"
                    />
                  }
                >
                  <ZoomIn className="size-3.5" />
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  Zoom In
                </TooltipContent>
              </Tooltip>
            </div>

            {/* Visual Helpers & Simulation Toggles */}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowShipGhost((v) => !v)}
              className={cn(
                'h-7 rounded-none px-2 font-mono text-[11px] transition-colors duration-75 ease-linear cursor-pointer',
                showShipGhost
                  ? 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/60 text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan)]/28'
                  : 'bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              Scale Ghost
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowCorridorOverlay((v) => !v)}
              className={cn(
                'h-7 rounded-none px-2 font-mono text-[11px] transition-colors duration-75 ease-linear cursor-pointer',
                showCorridorOverlay
                  ? 'bg-[var(--spa-emerald)]/18 border-[var(--spa-emerald)]/60 text-[var(--spa-emerald)] hover:bg-[var(--spa-emerald)]/28'
                  : 'bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              1W/2W Gaps
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setTestShotMode((v) => !v);
                setPreviewMotion(false);
              }}
              className={cn(
                'h-7 rounded-none px-2.5 font-mono font-bold text-[11px] transition-colors duration-75 ease-linear cursor-pointer',
                testShotMode
                  ? 'bg-[var(--spa-crimson)]/18 border-[var(--spa-crimson)] text-[var(--spa-crimson)] hover:bg-[var(--spa-crimson)]/28'
                  : 'bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] hover:bg-[var(--spa-bg-elevated)]'
              )}
            >
              <Crosshair className="size-3" />
              <span>{testShotMode ? 'Exit Shot' : 'Test Shot'}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setPreviewMotion((v) => !v);
                setTestShotMode(false);
              }}
              className={cn(
                'h-7 rounded-none px-2.5 font-mono font-bold text-[11px] transition-colors duration-75 ease-linear cursor-pointer',
                previewMotion
                  ? 'bg-[var(--spa-emerald)]/18 border-[var(--spa-emerald)] text-[var(--spa-emerald)] hover:bg-[var(--spa-emerald)]/28'
                  : 'bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] hover:bg-[var(--spa-bg-elevated)]'
              )}
            >
              {previewMotion ? <Square className="size-3" /> : <Play className="size-3" />}
              <span>{previewMotion ? 'Stop Motion' : 'Preview'}</span>
            </Button>
          </div>
        )}
      </div>

      {/* Full-Bleed Canvas Viewport & Floating Modals Bounds */}
      <div ref={boundsRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          style={{ width: canvasSize.width, height: canvasSize.height }}
          className={`block ${
            spaceDown
              ? 'cursor-grab active:cursor-grabbing'
              : !blueprint || previewMotion
              ? 'cursor-default'
              : testShotMode
              ? 'cursor-crosshair'
              : hoveredIndex !== null
              ? 'cursor-grab'
              : 'cursor-crosshair'
          }`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onContextMenu={(e) => e.preventDefault()}
        />

        {/* Draggable Orbiting Moons FloatingWindow */}
        {blueprint && canAttachMoons && (
          <FloatingWindow
            title="Orbiting Moons"
            subtitle={`${blueprint.orbitingChildren.length} attached satellite${
              blueprint.orbitingChildren.length === 1 ? '' : 's'
            }`}
            accentColor="#fbbf24"
            isOpen={moonsModalOpen}
            onClose={onToggleMoonsModal}
            defaultAnchor="bottom-left"
            defaultOffset={{ x: 16, y: 52 }}
            boundsRef={boundsRef}
            zIndex={moonsZIndex}
            onFocus={onFocusMoonsModal}
            widthClass="w-80"
            maxHeightClass="max-h-[calc(100%-64px)]"
            footer={
              <Button
                type="button"
                size="sm"
                disabled={moonBlueprints.length === 0}
                onClick={() => {
                  const first = moonBlueprints[0];
                  if (!first) return;
                  onChangeOrbitingChildren([
                    ...blueprint.orbitingChildren,
                    {
                      child_blueprint_id: first.blueprintId,
                      orbit_radius: Math.max(160, boundingRadius + 40),
                      orbit_speed: 0.004,
                      start_angle: 0,
                      scale: 0.85,
                    },
                  ]);
                }}
                className="w-full h-7 rounded-none bg-[var(--spa-amber)] hover:bg-[var(--spa-amber-hi)] text-slate-950 font-display font-bold text-xs uppercase tracking-[0.1em] transition-colors duration-75 ease-linear cursor-pointer"
              >
                <Plus className="size-3.5" />
                <span>Attach Moon</span>
              </Button>
            }
          >
            <div className="p-3 flex flex-col gap-2 text-xs">
              {moonBlueprints.length === 0 ? (
                <div className="text-[11px] text-[var(--spa-text-muted)] py-2">
                  Save a Moon blueprint first to attach it as an orbiting satellite.
                </div>
              ) : blueprint.orbitingChildren.length === 0 ? (
                <div className="text-[11px] text-[var(--spa-text-muted)] py-2">No orbiting moons attached yet.</div>
              ) : (
                blueprint.orbitingChildren.map((ch, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex-1 min-w-0">
                        <MapBuilderSelect
                          value={String(ch.child_blueprint_id)}
                          options={moonBlueprints.map((m) => ({
                            value: String(m.blueprintId),
                            label: m.name,
                            meta: `R:${Math.round(m.boundingRadius)}`,
                          }))}
                          onValueChange={(val) => {
                            const next = blueprint.orbitingChildren.map((x, i) =>
                              i === idx ? { ...x, child_blueprint_id: Number(val) } : x
                            );
                            onChangeOrbitingChildren(next);
                          }}
                          ariaLabel="Select Orbiting Moon Blueprint"
                          title="Select orbiting moon blueprint"
                          triggerClassName="h-7 text-[11px] border-[var(--spa-amber)]/40"
                        />
                      </div>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="outline"
                        onClick={() =>
                          onChangeOrbitingChildren(
                            blueprint.orbitingChildren.filter((_, i) => i !== idx)
                          )
                        }
                        aria-label="Detach orbiting moon"
                        className="h-7 w-7 rounded-none bg-[var(--spa-crimson)]/15 hover:bg-[var(--spa-crimson)]/28 border-[var(--spa-crimson)]/35 text-[var(--spa-crimson)] transition-colors duration-75 ease-linear cursor-pointer shrink-0"
                      >
                        <X className="size-3" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                      <div className="flex flex-col gap-0.5">
                        <Label className="text-[9px] font-mono text-[var(--spa-text-muted)]">Orbit R</Label>
                        <BufferedMoonNumInput
                          min={60}
                          fallback={180}
                          value={ch.orbit_radius}
                          onCommit={(orbit_radius) => {
                            const next = blueprint.orbitingChildren.map((x, i) =>
                              i === idx ? { ...x, orbit_radius } : x
                            );
                            onChangeOrbitingChildren(next);
                          }}
                          className="h-6 rounded-none px-1.5 bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] text-[11px] font-mono text-[var(--spa-text-primary)] tabular-nums"
                        />
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <Label className="text-[9px] font-mono text-[var(--spa-text-muted)]">Speed</Label>
                        <BufferedMoonNumInput
                          allowNegative
                          fallback={0}
                          value={ch.orbit_speed}
                          onCommit={(orbit_speed) => {
                            const next = blueprint.orbitingChildren.map((x, i) =>
                              i === idx ? { ...x, orbit_speed } : x
                            );
                            onChangeOrbitingChildren(next);
                          }}
                          className="h-6 rounded-none px-1.5 bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] text-[11px] font-mono text-[var(--spa-text-primary)] tabular-nums"
                        />
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <Label className="text-[9px] font-mono text-[var(--spa-text-muted)]">Scale</Label>
                        <BufferedMoonNumInput
                          min={0.2}
                          fallback={1}
                          value={ch.scale}
                          onCommit={(scale) => {
                            const next = blueprint.orbitingChildren.map((x, i) =>
                              i === idx ? { ...x, scale } : x
                            );
                            onChangeOrbitingChildren(next);
                          }}
                          className="h-6 rounded-none px-1.5 bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] text-[11px] font-mono text-[var(--spa-text-primary)] tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </FloatingWindow>
        )}

        {/* Draggable Studio Modals mounted inside canvas bounds */}
        {children}

        {/* Hint bar */}
        {blueprint && (
          <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1.5 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] text-[11px] text-[var(--spa-text-secondary)] z-10">
            {testShotMode
              ? 'Test Shot Mode: Click & drag from outside the object to trace cover blocking or Rift refraction'
              : previewMotion
              ? 'Live rigid drift, spin & orbiting moon preview'
              : `Click empty space to place ${placementMeta.label} · Drag to move · Scroll to resize · Space/Middle-drag to pan · Right-click or Del to remove`}
          </div>
        )}
      </div>
    </div>
  );
};
