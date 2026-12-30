// src/constants/variableDocs/types.ts
// Shared types and tab labels for the SPA Admin Configuration Reference Dictionary.

export type AdminConfigTab =
  | 'rulesets'
  | 'game-modes'
  | 'resources'
  | 'units'
  | 'spawn-pools'
  | 'lore-ai';

export interface VariableDoc {
  /** Unique lookup ID (prefixed when a DB key appears in multiple tabs) */
  id: string;
  /** Exact frontend / PostgreSQL field key */
  key: string;
  /** Displayed UI label */
  label: string;
  /** Parent SPA Admin tab */
  tab: AdminConfigTab;
  /** Human-readable tab display name */
  tabLabel: string;
  /** Section heading within the tab */
  section: string;
  /** Valid type, range, step, or enum options */
  range: string;
  /** Live gameplay impact description */
  impact: string;
  /** Optional extra search aliases */
  keywords?: string[];
}

export const ADMIN_CONFIG_TAB_LABELS: Record<AdminConfigTab, string> = {
  rulesets: 'Rulesets & Tuning',
  'game-modes': 'Game Modes',
  resources: 'Resources',
  units: 'Units Roster',
  'spawn-pools': 'Map Spawn Pools',
  'lore-ai': 'Lore & AI Commanders',
};
