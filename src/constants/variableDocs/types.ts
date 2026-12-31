// src/constants/variableDocs/types.ts
// Shared types and tab labels for the SPA Admin Configuration Reference Dictionary.

export type AdminConfigTab =
  | 'rulesets'
  | 'game-modes'
  | 'resources'
  | 'units'
  | 'spawn-pools'
  | 'lore-ai'
  | 'pilot-creator'
  | 'cosmetic-kits'
  | 'campaign'
  | 'storefront-ops'
  | 'dev-tuning';

export interface VariableDocOption {
  /** Exact stored enum / DB value */
  value: string;
  /** Human-readable option label */
  label: string;
  /** Plain-English explanation of what this option does in a match */
  plainEnglish: string;
}

export interface VariableDoc {
  /** Unique lookup ID (prefixed when a DB key appears in multiple tabs) */
  id: string;
  /** Exact frontend / PostgreSQL field key */
  key: string;
  /** Full, un-truncated English name (never abbreviated) */
  label: string;
  /** Parent SPA Admin tab */
  tab: AdminConfigTab;
  /** Human-readable tab display name */
  tabLabel: string;
  /** Section heading within the tab */
  section: string;
  /** Valid type, range, step, or enum options */
  range: string;
  /** Everyday layman's explanation of what this setting is (shown in hover tooltip + modal) */
  plainEnglish?: string;
  /** Concrete gameplay effect when raised/lowered or toggled */
  impact: string;
  /** Optional option-by-option breakdown for dropdowns & segmented controls */
  options?: readonly VariableDocOption[];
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
  'pilot-creator': 'Pilot Creator',
  'cosmetic-kits': 'Cosmetic Kits',
  campaign: 'Campaign Builder',
  'storefront-ops': 'Storefront & Ops',
  'dev-tuning': 'Dev Tuning',
};
