// src/utils/groupingColors.ts

export interface GroupStyle {
  bg: string;
  border: string;
  text: string;
  hexBg: string;
  hexBorder: string;
}

export interface SquadColorSpec {
  bgClass: string;
  hex: string;
  textClass: string;
  name: string;
  colorName: string;
  battalion: 1 | 2;
  hasBlackBorder: boolean;
}

export const BATTALION_1_SQUAD_IDS = [1, 2, 3, 4] as const;
export const BATTALION_2_SQUAD_IDS = [5, 6, 7, 8] as const;
export const ALL_SQUAD_IDS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

// 8 Squad Base Colors across 2 Battalions (Hotkeys 1–8):
//   Battalion I  (1–4): Red, Blue, Green, Purple
//   Battalion II (5–8): Red, Blue, Green, Purple with a crisp black border
export const SQUAD_COLORS: { [squadId: number]: SquadColorSpec } = {
  0: {
    bgClass: 'bg-cyan-500/20',
    hex: '#06b6d4',
    textClass: 'text-cyan-400',
    name: 'Unassigned',
    colorName: 'Cyan',
    battalion: 1,
    hasBlackBorder: false,
  },
  1: {
    bgClass: 'bg-red-500/20',
    hex: '#ef4444',
    textClass: 'text-red-400',
    name: 'Squad 1 (Red)',
    colorName: 'Red',
    battalion: 1,
    hasBlackBorder: false,
  },
  2: {
    bgClass: 'bg-blue-500/20',
    hex: '#3b82f6',
    textClass: 'text-blue-400',
    name: 'Squad 2 (Blue)',
    colorName: 'Blue',
    battalion: 1,
    hasBlackBorder: false,
  },
  3: {
    bgClass: 'bg-green-500/20',
    hex: '#22c55e',
    textClass: 'text-green-400',
    name: 'Squad 3 (Green)',
    colorName: 'Green',
    battalion: 1,
    hasBlackBorder: false,
  },
  4: {
    bgClass: 'bg-purple-500/20',
    hex: '#a855f7',
    textClass: 'text-purple-400',
    name: 'Squad 4 (Purple)',
    colorName: 'Purple',
    battalion: 1,
    hasBlackBorder: false,
  },
  5: {
    bgClass: 'bg-red-500/20',
    hex: '#ef4444',
    textClass: 'text-red-400',
    name: 'Squad 5 (Red · Black)',
    colorName: 'Red',
    battalion: 2,
    hasBlackBorder: true,
  },
  6: {
    bgClass: 'bg-blue-500/20',
    hex: '#3b82f6',
    textClass: 'text-blue-400',
    name: 'Squad 6 (Blue · Black)',
    colorName: 'Blue',
    battalion: 2,
    hasBlackBorder: true,
  },
  7: {
    bgClass: 'bg-green-500/20',
    hex: '#22c55e',
    textClass: 'text-green-400',
    name: 'Squad 7 (Green · Black)',
    colorName: 'Green',
    battalion: 2,
    hasBlackBorder: true,
  },
  8: {
    bgClass: 'bg-purple-500/20',
    hex: '#a855f7',
    textClass: 'text-purple-400',
    name: 'Squad 8 (Purple · Black)',
    colorName: 'Purple',
    battalion: 2,
    hasBlackBorder: true,
  },
};

// Battalion Border Colors (Command Hierarchy)
export const BATTALION_BORDERS: { [battalionId: number]: { borderClass: string; hex: string; name: string } } = {
  0: { borderClass: 'border-slate-800', hex: '#1e293b', name: 'Main Flagship' },
  1: { borderClass: 'border-amber-400', hex: '#eab308', name: 'Battalion I' },
  2: { borderClass: 'border-black', hex: '#000000', name: 'Battalion II' },
};

export const getGroupingStyle = (squadId: number = 0, battalionId: number = 0): GroupStyle => {
  const squad = SQUAD_COLORS[squadId] || SQUAD_COLORS[0];
  const resolvedBattalion = battalionId > 0 ? battalionId : squad.battalion;
  const battalion = BATTALION_BORDERS[resolvedBattalion] || BATTALION_BORDERS[0];

  return {
    bg: squad.bgClass,
    border: battalion.borderClass,
    text: squad.textClass,
    hexBg: squad.hex,
    hexBorder: battalion.hex,
  };
};
