// src/constants/variableDocs/index.ts
// Unified SPA Admin Configuration Reference Dictionary + Search Engine.
import { CAMPAIGN_DOCS } from './campaignDocs';
import { COSMETIC_KIT_DOCS } from './cosmeticKitDocs';
import { DEV_TUNING_DOCS } from './devTuningDocs';
import { GAME_MODES_DOCS } from './gameModesDocs';
import { LORE_AI_DOCS } from './loreAiDocs';
import { PILOT_CREATOR_DOCS } from './pilotCreatorDocs';
import { RESOURCES_DOCS } from './resourcesDocs';
import { RULESETS_DOCS } from './rulesetsDocs';
import { SPAWN_POOLS_DOCS } from './spawnPoolsDocs';
import { STOREFRONT_OPS_DOCS } from './storefrontOpsDocs';
import {
  ADMIN_CONFIG_TAB_LABELS,
  type AdminConfigTab,
  type VariableDoc,
  type VariableDocOption,
} from './types';
import { UNITS_DOCS } from './unitsDocs';

export {
  ADMIN_CONFIG_TAB_LABELS,
  type AdminConfigTab,
  type VariableDoc,
  type VariableDocOption,
};

export const SPA_CONFIG_DOCS: readonly VariableDoc[] = [
  ...RULESETS_DOCS,
  ...GAME_MODES_DOCS,
  ...RESOURCES_DOCS,
  ...UNITS_DOCS,
  ...SPAWN_POOLS_DOCS,
  ...LORE_AI_DOCS,
  ...PILOT_CREATOR_DOCS,
  ...COSMETIC_KIT_DOCS,
  ...CAMPAIGN_DOCS,
  ...STOREFRONT_OPS_DOCS,
  ...DEV_TUNING_DOCS,
];

const DOC_BY_ID = new Map<string, VariableDoc>();
const DOC_BY_KEY = new Map<string, VariableDoc>();

for (const doc of SPA_CONFIG_DOCS) {
  DOC_BY_ID.set(doc.id, doc);
  if (!DOC_BY_KEY.has(doc.key)) {
    DOC_BY_KEY.set(doc.key, doc);
  }
}

export function getVariableDoc(idOrKey: string): VariableDoc | undefined {
  return DOC_BY_ID.get(idOrKey) ?? DOC_BY_KEY.get(idOrKey);
}

export function searchVariableDocs(
  query: string,
  tabFilter: AdminConfigTab | 'all' = 'all'
): VariableDoc[] {
  const pool =
    tabFilter === 'all'
      ? SPA_CONFIG_DOCS
      : SPA_CONFIG_DOCS.filter((d) => d.tab === tabFilter);

  const q = query.trim().toLowerCase();
  if (!q) return [...pool];

  const terms = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ doc: VariableDoc; score: number }> = [];

  for (const doc of pool) {
    const labelL = doc.label.toLowerCase();
    const keyL = doc.key.toLowerCase();
    const sectionL = doc.section.toLowerCase();
    const rangeL = doc.range.toLowerCase();
    const plainL = (doc.plainEnglish ?? '').toLowerCase();
    const impactL = doc.impact.toLowerCase();
    const kwL = (doc.keywords ?? []).join(' ').toLowerCase();
    const optsL = (doc.options ?? [])
      .map((o) => `${o.value} ${o.label} ${o.plainEnglish}`)
      .join(' ')
      .toLowerCase();

    const haystack = `${labelL} ${keyL} ${sectionL} ${rangeL} ${plainL} ${impactL} ${kwL} ${optsL}`;
    if (!terms.every((t) => haystack.includes(t))) continue;

    let score = 0;
    if (labelL === q || keyL === q) score += 100;
    else if (labelL.startsWith(q) || keyL.startsWith(q)) score += 60;
    else if (labelL.includes(q) || keyL.includes(q)) score += 40;
    if (plainL.includes(q)) score += 20;
    if (kwL.includes(q)) score += 15;
    if (optsL.includes(q)) score += 10;
    if (impactL.includes(q)) score += 5;

    scored.push({ doc, score });
  }

  scored.sort((a, b) => b.score - a.score || a.doc.label.localeCompare(b.doc.label));
  return scored.map((s) => s.doc);
}
