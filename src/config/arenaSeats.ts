// src/config/arenaSeats.ts
// Single data-driven definition for Cardinal Arena Seats (North, South, East, West).
import type { GlowColor } from '../renderer/vfxSprites';

export type CardinalSeatKey = 'north' | 'south' | 'east' | 'west';

export interface CardinalSeatDefinition {
  index: 0 | 1 | 2 | 3;
  key: CardinalSeatKey;
  shortLabel: 'N' | 'S' | 'E' | 'W';
  label: 'North' | 'South' | 'East' | 'West';
  color: string;
  plumeColor: GlowColor;
  /** Non-overlapping HUD slot positioned clear of all 4 cardinal bases and top-center Comms-HUD */
  hudPositionClass: string;
}

export const CARDINAL_SEATS: readonly CardinalSeatDefinition[] = [
  {
    index: 0,
    key: 'north',
    shortLabel: 'N',
    label: 'North',
    color: '#22d3ee', // Cyan
    plumeColor: 'cyan',
    hudPositionClass: 'top-3 left-3',
  },
  {
    index: 1,
    key: 'south',
    shortLabel: 'S',
    label: 'South',
    color: '#34d399', // Emerald
    plumeColor: 'emerald',
    hudPositionClass: 'bottom-3 right-3',
  },
  {
    index: 2,
    key: 'east',
    shortLabel: 'E',
    label: 'East',
    color: '#fbbf24', // Amber
    plumeColor: 'amber',
    hudPositionClass: 'top-3 right-3',
  },
  {
    index: 3,
    key: 'west',
    shortLabel: 'W',
    label: 'West',
    color: '#c084fc', // Violet
    plumeColor: 'violet',
    hudPositionClass: 'bottom-3 left-3',
  },
] as const;

export const ARENA_SEAT_COLORS = [
  CARDINAL_SEATS[0].color,
  CARDINAL_SEATS[1].color,
  CARDINAL_SEATS[2].color,
  CARDINAL_SEATS[3].color,
] as const;

export function getCardinalSeat(seatIndex: number): CardinalSeatDefinition {
  return CARDINAL_SEATS[seatIndex] ?? CARDINAL_SEATS[0];
}

export interface CardinalSpawnPoint {
  seat: CardinalSeatDefinition;
  x: number;
  y: number;
}

/**
 * Computes the 4 cardinal base/deployment coordinates (North, South, East, West)
 * matching backend SeatSpawnPointsWithMargin.
 */
export function getCardinalSpawnPoints(
  arenaW: number,
  arenaH: number,
  rawMargin = 175
): CardinalSpawnPoint[] {
  const margin = rawMargin >= 80 ? rawMargin : 175;
  const mx = arenaW > 0 ? Math.min(margin, arenaW * 0.35) : margin;
  const my = arenaH > 0 ? Math.min(margin, arenaH * 0.35) : margin;

  return [
    { seat: CARDINAL_SEATS[0], x: arenaW * 0.5, y: my },          // North
    { seat: CARDINAL_SEATS[1], x: arenaW * 0.5, y: arenaH - my }, // South
    { seat: CARDINAL_SEATS[2], x: arenaW - mx, y: arenaH * 0.5 }, // East
    { seat: CARDINAL_SEATS[3], x: mx, y: arenaH * 0.5 },          // West
  ];
}

/**
 * Balanced 4-corner widescreen anchor fallback matching backend DefaultWidescreenCornerAnchors
 * (Seat 0: NW, Seat 1: SE, Seat 2: NE, Seat 3: SW).
 */
export function getDefaultCornerAnchors(
  arenaW: number,
  arenaH: number,
  rawMargin = 175
): CardinalSpawnPoint[] {
  const w = arenaW > 0 ? arenaW : 3200;
  const h = arenaH > 0 ? arenaH : 1800;
  const margin = rawMargin >= 80 ? rawMargin : 175;
  const mx = Math.min(margin, w * 0.35);
  const my = Math.min(margin, h * 0.35);

  return [
    { seat: CARDINAL_SEATS[0], x: mx, y: my },           // Seat 0: NW
    { seat: CARDINAL_SEATS[1], x: w - mx, y: h - my },   // Seat 1: SE
    { seat: CARDINAL_SEATS[2], x: w - mx, y: my },       // Seat 2: NE
    { seat: CARDINAL_SEATS[3], x: mx, y: h - my },       // Seat 3: SW
  ];
}
