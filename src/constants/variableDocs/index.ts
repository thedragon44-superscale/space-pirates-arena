// src/constants/variableDocs/index.ts
// Authoritative SPA Admin Configuration Reference Dictionary (synced 1:1 with src/context_docs/config_reference.md).
// Powers inline `?` tooltips, the universal VariableInfoModal, and the Admin Console Search Engine.
import { LORE_AI_DOCS } from './loreAiDocs';
import { RESOURCES_DOCS } from './resourcesDocs';
import { RULESETS_DOCS } from './rulesetsDocs';
import { SPAWN_POOLS_DOCS } from './spawnPoolsDocs';
import { type AdminConfigTab, type VariableDoc } from './types';
import { UNITS_DOCS } from './unitsDocs';

export { ADMIN_CONFIG_TAB_LABELS, type AdminConfigTab, type VariableDoc } from './types';

export const SPA_CONFIG_DOCS: readonly VariableDoc[] = [
  ...RULESETS_DOCS,
  ...RESOURCES_DOCS,
  ...UNITS_DOCS,
  ...SPAWN_POOLS_DOCS,
  ...LORE_AI_DOCS,
];

export const VARIABLE_DOCS: Record<string, VariableDoc> = Object.fromEntries(
  SPA_CONFIG_DOCS.map((doc) => [doc.id, doc])
);

export function getVariableDoc(idOrKey: string): VariableDoc | null {
  if (VARIABLE_DOCS[idOrKey]) return VARIABLE_DOCS[idOrKey];
  return SPA_CONFIG_DOCS.find((d) => d.key === idOrKey) || null;
}

/**
 * Instant ranked search engine across all SPA Admin configuration variables.
 * Scores exact key/label hits highest, followed by prefix, substring, and impact matches.
 */
export function searchVariableDocs(
  query: string,
  tabFilter: AdminConfigTab | 'all' = 'all'
): VariableDoc[] {
  const pool =
    tabFilter === 'all'
      ? SPA_CONFIG_DOCS
      : SPA_CONFIG_DOCS.filter((doc) => doc.tab === tabFilter);

  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [...pool];

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const scored: Array<{ doc: VariableDoc; score: number }> = [];

  for (const doc of pool) {
    const keyLow = doc.key.toLowerCase();
    const labelLow = doc.label.toLowerCase();
    const sectionLow = doc.section.toLowerCase();
    const tabLow = doc.tabLabel.toLowerCase();
    const rangeLow = doc.range.toLowerCase();
    const impactLow = doc.impact.toLowerCase();
    const keywordsLow = (doc.keywords || []).join(' ').toLowerCase();
    const combined = `${keyLow} ${labelLow} ${sectionLow} ${tabLow} ${rangeLow} ${impactLow} ${keywordsLow}`;

    // Every whitespace token must appear somewhere in the variable's metadata
    let allMatch = true;
    let score = 0;

    for (const tok of tokens) {
      if (!combined.includes(tok)) {
        allMatch = false;
        break;
      }
      if (keyLow === tok || labelLow === tok) score += 100;
      else if (keyLow.startsWith(tok) || labelLow.startsWith(tok)) score += 60;
      else if (labelLow.includes(tok)) score += 40;
      else if (keyLow.includes(tok)) score += 35;
      else if (keywordsLow.includes(tok)) score += 25;
      else if (sectionLow.includes(tok) || tabLow.includes(tok)) score += 15;
      else if (rangeLow.includes(tok)) score += 10;
      else score += 5;
    }

    if (allMatch) {
      scored.push({ doc, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.doc.label.localeCompare(b.doc.label));
  return scored.map((s) => s.doc);
}
