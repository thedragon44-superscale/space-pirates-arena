// src/renderer/commandBasePresets.ts
// 10 Pre-Built, Strictly Aesthetic Command Base Procedural Renderers.
// Shared across WebGL2 overlay pass, Canvas2D fallback, and Map Builder canvas.
// Zero gameplay/physics impact: all 10 presets occupy the exact same circular hitbox footprint.

export type CommandBasePresetKey =
  | 'dread_sphere'
  | 'coriolis_ring'
  | 'deep_space_satellite'
  | 'asteroid_bastion'
  | 'tri_spoke_citadel'
  | 'refinery_drydock'
  | 'hex_core_fortress'
  | 'obsidian_monolith'
  | 'derelict_super_carrier'
  | 'singularity_gate';

export interface CommandBasePresetMeta {
  key: CommandBasePresetKey;
  name: string;
  tagline: string;
}

export const COMMAND_BASE_PRESETS: readonly CommandBasePresetMeta[] = [
  { key: 'dread_sphere', name: 'Dread-Sphere', tagline: 'Armored orb with charging dish & equatorial trench' },
  { key: 'coriolis_ring', name: 'Coriolis Ring', tagline: 'Rotating hollow station ring & central core' },
  { key: 'deep_space_satellite', name: 'Deep-Space Satellite', tagline: 'Octagonal core, solar wings & sweeping radar' },
  { key: 'asteroid_bastion', name: 'Asteroid Bastion', tagline: 'Fortified craggy rock with illuminated hangar' },
  { key: 'tri_spoke_citadel', name: 'Tri-Spoke Citadel', tagline: 'Y-shaped 3-arm fortress with tip pods' },
  { key: 'refinery_drydock', name: 'Refinery Drydock', tagline: 'Twin launch gantries with chasing runway lights' },
  { key: 'hex_core_fortress', name: 'Hex-Core Fortress', tagline: '6-bulwark hex core with shield-reactive vents' },
  { key: 'obsidian_monolith', name: 'Obsidian Monolith', tagline: 'Chevron spire with 3 orbiting energy pylons' },
  { key: 'derelict_super_carrier', name: 'Derelict Super-Carrier', tagline: 'Stationary armored flight deck & stern glow' },
  { key: 'singularity_gate', name: 'Singularity Gate', tagline: 'Counter-rotating rings & swirling plasma core' },
] as const;

const PRESET_SET = new Set<string>(COMMAND_BASE_PRESETS.map((p) => p.key));

export function normalizeCommandBasePreset(raw?: string | null): CommandBasePresetKey {
  if (raw && PRESET_SET.has(raw)) {
    return raw as CommandBasePresetKey;
  }
  return 'dread_sphere';
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  sides: number,
  radius: number,
  rotation = 0
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i * Math.PI * 2) / sides;
    const px = Math.cos(a) * radius;
    const py = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawGlowDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha = 0.9
): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawCommandBasePreset(
  ctx: CanvasRenderingContext2D,
  rawPreset: string,
  x: number,
  y: number,
  radius: number,
  seatColor: string,
  nowMs: number,
  shieldRatio = 1,
  angle = 0
): void {
  const preset = normalizeCommandBasePreset(rawPreset);
  const t = nowMs * 0.001;
  const r = Math.max(18, radius);
  const sh = shieldRatio < 0 ? 1 : Math.max(0, Math.min(1, shieldRatio));

  ctx.save();
  ctx.translate(x, y);

  switch (preset) {
    case 'dread_sphere': {
      // Armored sphere body
      const bodyGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.1, 0, 0, r);
      bodyGrad.addColorStop(0, '#64748b');
      bodyGrad.addColorStop(0.55, '#334155');
      bodyGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Subtle hull plating rings
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      // Equatorial trench
      ctx.fillStyle = '#020617';
      ctx.fillRect(-r * 0.95, -r * 0.08, r * 1.9, r * 0.16);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-r * 0.94, -r * 0.08);
      ctx.lineTo(r * 0.94, -r * 0.08);
      ctx.moveTo(-r * 0.94, r * 0.08);
      ctx.lineTo(r * 0.94, r * 0.08);
      ctx.stroke();

      // Faint trench lights in seat color
      for (let i = -3; i <= 3; i++) {
        const lx = i * r * 0.23;
        const flicker = 0.45 + 0.35 * Math.sin(t * 2.2 + i * 1.1);
        drawGlowDot(ctx, lx, 0, r * 0.035, seatColor, flicker);
      }

      // Recessed superlaser dish (upper-right hemisphere) charging with slow seat-colored pulse
      const dx = r * 0.3;
      const dy = -r * 0.34;
      const dr = r * 0.3;
      const pulse = 0.55 + 0.45 * Math.sin(t * 1.8);
      const dishGrad = ctx.createRadialGradient(dx, dy, dr * 0.08, dx, dy, dr);
      dishGrad.addColorStop(0, seatColor);
      dishGrad.addColorStop(0.55, '#1e293b');
      dishGrad.addColorStop(1, '#090d16');
      ctx.fillStyle = dishGrad;
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = seatColor;
      ctx.globalAlpha = 0.45 + 0.4 * pulse;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.globalAlpha = 1;
      drawGlowDot(ctx, dx, dy, r * (0.07 + 0.04 * pulse), seatColor, 0.75 + 0.25 * pulse);
      break;
    }

    case 'coriolis_ring': {
      // Slowly rotating outer ring with 6 spokes
      ctx.save();
      ctx.rotate(t * 0.22);

      // 6 radial spokes
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = Math.max(3, r * 0.11);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24);
        ctx.lineTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
        ctx.stroke();
      }

      // Hollow outer station ring
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = r * 0.26;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, r * 0.71, 0, Math.PI * 2);
      ctx.strokeStyle = seatColor;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Seat-colored rim beacons on the 6 spoke junctions
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        drawGlowDot(ctx, Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84, r * 0.045, seatColor, 0.85);
      }
      ctx.restore();

      // Central armored hub & glowing seat-colored core
      const hubGrad = ctx.createRadialGradient(-r * 0.08, -r * 0.08, r * 0.04, 0, 0, r * 0.34);
      hubGrad.addColorStop(0, '#64748b');
      hubGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = hubGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      const corePulse = 0.7 + 0.3 * Math.sin(t * 2.6);
      drawGlowDot(ctx, 0, 0, r * 0.14, seatColor, corePulse);
      break;
    }

    case 'deep_space_satellite': {
      ctx.rotate(angle * 0.25);

      // Twin wide solar-wing arrays
      const wingW = r * 0.62;
      const wingH = r * 0.36;
      for (const side of [-1, 1]) {
        const wx = side < 0 ? -r * 0.98 : r * 0.36;
        // Strut
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(side * r * 0.26, 0);
        ctx.lineTo(side * r * 0.42, 0);
        ctx.stroke();

        // Solar panel body
        ctx.fillStyle = '#0c1f3a';
        ctx.fillRect(wx, -wingH * 0.5, wingW, wingH);
        ctx.strokeStyle = '#38bdf8';
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(wx, -wingH * 0.5, wingW, wingH);

        // Panel grid lines
        ctx.beginPath();
        for (let c = 1; c < 4; c++) {
          const gx = wx + (wingW * c) / 4;
          ctx.moveTo(gx, -wingH * 0.5);
          ctx.lineTo(gx, wingH * 0.5);
        }
        ctx.moveTo(wx, 0);
        ctx.lineTo(wx + wingW, 0);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Blinking wingtip nav strobes
        const strobe = Math.sin(t * 5.0 + (side > 0 ? 0 : Math.PI)) > 0.2 ? 0.95 : 0.22;
        drawGlowDot(ctx, side * r * 0.98, -wingH * 0.5, r * 0.045, seatColor, strobe);
        drawGlowDot(ctx, side * r * 0.98, wingH * 0.5, r * 0.045, seatColor, strobe);
      }

      // Comms mast
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.34);
      ctx.lineTo(0, -r * 0.84);
      ctx.stroke();
      drawGlowDot(ctx, 0, -r * 0.86, r * 0.055, seatColor, 0.7 + 0.3 * Math.sin(t * 4));

      // Compact octagonal core
      drawPolygon(ctx, 8, r * 0.42, Math.PI / 8);
      ctx.fillStyle = '#334155';
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Rotating radar dish + sweep arc
      ctx.save();
      ctx.rotate(t * 1.1);
      ctx.strokeStyle = seatColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, -0.85, 0.85);
      ctx.stroke();
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = seatColor;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r * 0.52, -0.35, 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      drawGlowDot(ctx, 0, 0, r * 0.08, seatColor, 0.9);
      break;
    }

    case 'asteroid_bastion': {
      // Craggy hollowed-out asteroid rock silhouette
      const verts = [
        [0.92, -0.12],
        [0.74, 0.56],
        [0.24, 0.88],
        [-0.44, 0.82],
        [-0.92, 0.32],
        [-0.86, -0.44],
        [-0.36, -0.88],
        [0.36, -0.82],
        [0.84, -0.48],
      ];
      ctx.beginPath();
      verts.forEach(([vx, vy], idx) => {
        if (idx === 0) ctx.moveTo(vx * r, vy * r);
        else ctx.lineTo(vx * r, vy * r);
      });
      ctx.closePath();
      const rockGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r);
      rockGrad.addColorStop(0, '#57534e');
      rockGrad.addColorStop(0.6, '#292524');
      rockGrad.addColorStop(1, '#1c1917');
      ctx.fillStyle = rockGrad;
      ctx.fill();
      ctx.strokeStyle = '#78716c';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Bolted-on steel armor plates
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-r * 0.56, -r * 0.54, r * 0.44, r * 0.28);
      ctx.strokeRect(-r * 0.56, -r * 0.54, r * 0.44, r * 0.28);
      ctx.fillRect(r * 0.08, r * 0.24, r * 0.46, r * 0.26);
      ctx.strokeRect(r * 0.08, r * 0.24, r * 0.46, r * 0.26);

      // Protruding antennae
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, -r * 0.54);
      ctx.lineTo(-r * 0.76, -r * 0.94);
      ctx.moveTo(-r * 0.3, -r * 0.54);
      ctx.lineTo(-r * 0.46, -r * 0.98);
      ctx.stroke();
      drawGlowDot(ctx, -r * 0.76, -r * 0.94, r * 0.04, seatColor, 0.7 + 0.3 * Math.sin(t * 3.5));

      // Recessed glowing hangar mouth
      const bayPulse = 0.72 + 0.28 * Math.sin(t * 2.1);
      ctx.fillStyle = '#020617';
      ctx.beginPath();
      ctx.roundRect(-r * 0.16, -r * 0.24, r * 0.68, r * 0.36, 4);
      ctx.fill();
      ctx.strokeStyle = seatColor;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const bayGrad = ctx.createLinearGradient(-r * 0.16, 0, r * 0.52, 0);
      bayGrad.addColorStop(0, seatColor);
      bayGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.globalAlpha = 0.45 * bayPulse;
      ctx.fillStyle = bayGrad;
      ctx.fillRect(-r * 0.14, -r * 0.2, r * 0.64, r * 0.28);
      ctx.restore();
      drawGlowDot(ctx, -r * 0.02, -r * 0.06, r * 0.09, seatColor, bayPulse);
      break;
    }

    case 'tri_spoke_citadel': {
      ctx.rotate(-Math.PI / 2 + angle * 0.15);

      // 3 aggressive Y-shaped arms with heavy tip pods
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI * 2) / 3);

        // Main arm strut
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(r * 0.18, -r * 0.17);
        ctx.lineTo(r * 0.84, -r * 0.11);
        ctx.lineTo(r * 0.84, r * 0.11);
        ctx.lineTo(r * 0.18, r * 0.17);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Seat-colored conduit line along arm
        ctx.strokeStyle = seatColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(r * 0.26, 0);
        ctx.lineTo(r * 0.78, 0);
        ctx.stroke();

        // Heavy tip pod + turret hardpoint
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(r * 0.84, 0, r * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        drawGlowDot(ctx, r * 0.84, 0, r * 0.065, seatColor, 0.85);
        ctx.restore();
      }

      // Pulsing central command dome
      const domeGrad = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r * 0.38);
      domeGrad.addColorStop(0, '#475569');
      domeGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = domeGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = seatColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      const pulse = 0.65 + 0.35 * Math.sin(t * 2.8);
      drawGlowDot(ctx, 0, 0, r * 0.14, seatColor, pulse);
      break;
    }

    case 'refinery_drydock': {
      // Brutalist rectangular platform
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.8;
      ctx.fillRect(-r * 0.88, -r * 0.68, r * 1.76, r * 1.36);
      ctx.strokeRect(-r * 0.88, -r * 0.68, r * 1.76, r * 1.36);

      // Twin launch gantry trenches (top & bottom)
      for (const gy of [-r * 0.38, r * 0.38]) {
        ctx.fillStyle = '#020617';
        ctx.fillRect(-r * 0.8, gy - r * 0.16, r * 1.6, r * 0.32);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-r * 0.8, gy - r * 0.16, r * 1.6, r * 0.32);

        // Chasing runway landing-strip lights
        const numLights = 6;
        const activePhase = (t * 3.8) % numLights;
        for (let k = 0; k < numLights; k++) {
          const lx = -r * 0.66 + (k / (numLights - 1)) * r * 1.32;
          const dist = Math.min(
            Math.abs(k - activePhase),
            numLights - Math.abs(k - activePhase)
          );
          const alpha = Math.max(0.22, 1.0 - dist * 0.55);
          drawGlowDot(ctx, lx, gy, r * 0.042, seatColor, alpha);
        }
      }

      // Central industrial ore silos
      for (const sx of [-r * 0.42, 0, r * 0.42]) {
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(sx, 0, r * 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      drawGlowDot(ctx, 0, 0, r * 0.06, seatColor, 0.85);
      break;
    }

    case 'hex_core_fortress': {
      // 6 thick outer armor bulwarks framing a heavy geometric hexagon
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI * 2) / 6);
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(r * 0.56, -r * 0.24, r * 0.36, r * 0.48, 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Main hex hull
      drawPolygon(ctx, 6, r * 0.72, Math.PI / 6);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Layered inner reactor vents that dim proportionally as unified shields drop
      const ventIntensity = 0.15 + 0.85 * sh;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6 + Math.PI / 6;
        ctx.save();
        ctx.rotate(a);
        ctx.globalAlpha = ventIntensity * (0.75 + 0.25 * Math.sin(t * 2.4 + i));
        ctx.fillStyle = seatColor;
        ctx.fillRect(r * 0.26, -r * 0.06, r * 0.26, r * 0.12);
        ctx.restore();
      }

      // Inner hex core
      drawPolygon(ctx, 6, r * 0.3, Math.PI / 6);
      ctx.fillStyle = '#090d16';
      ctx.fill();
      ctx.strokeStyle = seatColor;
      ctx.globalAlpha = ventIntensity;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = 1;
      drawGlowDot(ctx, 0, 0, r * 0.13, seatColor, ventIntensity);
      break;
    }

    case 'obsidian_monolith': {
      // 3 detached orbiting pylons with thin seat-colored energy tethers
      for (let i = 0; i < 3; i++) {
        const a = t * 0.45 + (i * Math.PI * 2) / 3;
        const px = Math.cos(a) * r * 0.84;
        const py = Math.sin(a) * r * 0.84;

        // Energy tether
        ctx.save();
        ctx.strokeStyle = seatColor;
        ctx.globalAlpha = 0.48 + 0.22 * Math.sin(t * 3 + i);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.restore();

        // Floating obsidian pylon
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = seatColor;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.17);
        ctx.lineTo(r * 0.11, r * 0.12);
        ctx.lineTo(-r * 0.11, r * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Sharp dark diamond / chevron spire
      ctx.fillStyle = '#090d16';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.68);
      ctx.lineTo(r * 0.46, 0);
      ctx.lineTo(0, r * 0.68);
      ctx.lineTo(-r * 0.46, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner chevron trim in seat color
      ctx.strokeStyle = seatColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.46);
      ctx.lineTo(r * 0.28, 0);
      ctx.lineTo(0, r * 0.46);
      ctx.lineTo(-r * 0.28, 0);
      ctx.closePath();
      ctx.stroke();

      drawGlowDot(ctx, 0, 0, r * 0.13, seatColor, 0.85 + 0.15 * Math.sin(t * 2.5));
      break;
    }

    case 'derelict_super_carrier': {
      ctx.rotate(angle);

      // Exposed engine glow at the stern (left)
      const sternPulse = 0.65 + 0.35 * Math.sin(t * 4.2);
      drawGlowDot(ctx, -r * 0.88, -r * 0.22, r * 0.11, seatColor, sternPulse);
      drawGlowDot(ctx, -r * 0.88, r * 0.22, r * 0.11, seatColor, sternPulse);

      // Heavily armored flight-deck hull
      ctx.fillStyle = '#273449';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(r * 0.94, -r * 0.22);
      ctx.lineTo(r * 0.94, r * 0.22);
      ctx.lineTo(r * 0.35, r * 0.48);
      ctx.lineTo(-r * 0.84, r * 0.44);
      ctx.lineTo(-r * 0.84, -r * 0.44);
      ctx.lineTo(r * 0.35, -r * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Flight deck runway strip + seat-colored deck markings
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-r * 0.68, -r * 0.16, r * 1.48, r * 0.32);

      ctx.strokeStyle = seatColor;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([r * 0.14, r * 0.1]);
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, 0);
      ctx.lineTo(r * 0.74, 0);
      ctx.stroke();
      ctx.setLineDash([]);

      // Starboard command island
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-r * 0.18, r * 0.18, r * 0.48, r * 0.24);
      ctx.strokeRect(-r * 0.18, r * 0.18, r * 0.48, r * 0.24);
      drawGlowDot(ctx, r * 0.12, r * 0.3, r * 0.05, seatColor, 0.9);
      break;
    }

    case 'singularity_gate': {
      // Outer counter-rotating armored ring
      ctx.save();
      ctx.rotate(t * 0.35);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = r * 0.14;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = seatColor;
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const start = (i * Math.PI) / 2 + 0.15;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.86, start, start + Math.PI / 2 - 0.3);
        ctx.stroke();
      }
      ctx.restore();

      // Inner counter-rotating ring
      ctx.save();
      ctx.rotate(-t * 0.65);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = r * 0.09;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        drawGlowDot(ctx, Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.05, seatColor, 0.9);
      }
      ctx.restore();

      // Swirling suspended seat-colored plasma center
      ctx.save();
      ctx.rotate(t * 1.4);
      const coreGrad = ctx.createRadialGradient(0, 0, r * 0.04, 0, 0, r * 0.38);
      coreGrad.addColorStop(0, '#ffffff');
      coreGrad.addColorStop(0.4, seatColor);
      coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1.4;
      for (let s = 0; s < 3; s++) {
        const sa = (s * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.2, sa, sa + 1.3);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}
