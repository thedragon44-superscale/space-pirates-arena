import React, { useMemo } from 'react';
import { AlertTriangle, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ConfigHelpTrigger } from '@/components/common/VariableInfoModal';
import { DeckButton, TacticalNumberInput, TacticalSelect } from '@/components/admin/ui';
import {
  type CatalogPerk,
  type PilotAdminCatalogResponse,
  saveAdminPerk,
} from '../../../../services/pilotAdminService';
import type { SPAUnitConfig } from '../../../../services/spaService';
import {
  type buildUnitModifierRegistryMap,
  type resolveUnitModifierRegistry,
  formatPerkModifierSummary,
} from '../../../../utils/unitStatModifiers';
import { UnitStatModifiersEditor } from '../UnitStatModifiersEditor';
import {
  PERK_CATEGORIES,
  PERK_SCOPES,
  PERK_SCOPE_DESCRIPTIONS,
  type PendingConfirmDelete,
  type StatusBanner,
  emptyPerk,
  fieldLabelCls,
  formatEnumLabel,
  inputCls,
  monoInputCls,
  validatePerkDraft,
} from '../pilotCreatorUtils';

export interface PerksCatalogEditorProps {
  perks: CatalogPerk[];
  perkDraft: CatalogPerk;
  unitClasses?: SPAUnitConfig[];
  unitModifierRegistry: ReturnType<typeof resolveUnitModifierRegistry>['registry'];
  usingFallbackUnitRegistry: boolean;
  unitModifierRegistryMap: ReturnType<typeof buildUnitModifierRegistryMap>;
  busy: boolean;
  onChangeDraft: (next: CatalogPerk) => void;
  onSelectPerk?: (next: CatalogPerk) => void;
  onRequestDelete: (target: PendingConfirmDelete) => void;
  onBusyChange: (busy: boolean) => void;
  onCatalogUpdated: (next: PilotAdminCatalogResponse) => void;
  onStatus: (msg: StatusBanner | null) => void;
}

export const PerksCatalogEditor: React.FC<PerksCatalogEditorProps> = ({
  perks,
  perkDraft,
  unitClasses,
  unitModifierRegistry,
  usingFallbackUnitRegistry,
  unitModifierRegistryMap,
  busy,
  onChangeDraft,
  onSelectPerk,
  onRequestDelete,
  onBusyChange,
  onCatalogUpdated,
  onStatus,
}) => {
  const selectPerk = onSelectPerk ?? onChangeDraft;
  const perkValidationError = useMemo(() => validatePerkDraft(perkDraft), [perkDraft]);
  const baselinePerkModifiers = useMemo(() => {
    if (perkDraft.perkId <= 0) return emptyPerk().modifiers ?? [];
    const saved = perks.find((p) => p.perkId === perkDraft.perkId);
    return (saved?.modifiers ?? []).map((m) => ({ ...m }));
  }, [perks, perkDraft.perkId]);

  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => selectPerk(emptyPerk())}
          className="h-8 text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
        >
          <Plus className="size-3.5 mr-1" /> New Perk
        </Button>
        <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
          {perks.map((p) => (
            <button
              key={p.perkId}
              type="button"
              disabled={busy}
              onClick={() =>
                selectPerk({
                  ...p,
                  modifiers: p.modifiers ? p.modifiers.map((m) => ({ ...m })) : [],
                })
              }
              className={`p-3 rounded-md border text-left cursor-pointer transition ${
                perkDraft.perkId === p.perkId
                  ? 'border-amber-400 bg-amber-500/15'
                  : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
              }`}
            >
              <div className="flex justify-between gap-2">
                <span className="text-sm font-semibold text-slate-100">{p.displayName}</span>
                <span className="text-xs font-mono text-purple-300 shrink-0">
                  {formatEnumLabel(p.perkCategory)} · R{p.minRankOrder}+
                </span>
              </div>
              <div className="text-xs font-mono text-slate-400 mt-0.5 truncate">
                {formatPerkModifierSummary(p, unitModifierRegistryMap, 3)} (
                {formatEnumLabel(p.scopeType)})
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-7 h-full min-h-0 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/75 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
        <div data-config-field="pilot.perk.slug">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Slug</Label>
            <ConfigHelpTrigger fieldKey="pilot.perk.slug" />
          </div>
          <Input
            value={perkDraft.slug}
            onChange={(e) => onChangeDraft({ ...perkDraft, slug: e.target.value })}
            className={monoInputCls}
          />
        </div>
        <div data-config-field="pilot.perk.displayName">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Display Name</Label>
            <ConfigHelpTrigger fieldKey="pilot.perk.displayName" />
          </div>
          <Input
            value={perkDraft.displayName}
            onChange={(e) => onChangeDraft({ ...perkDraft, displayName: e.target.value })}
            className={inputCls}
          />
        </div>
        <div className="sm:col-span-2" data-config-field="pilot.perk.description">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Description</Label>
            <ConfigHelpTrigger fieldKey="pilot.perk.description" />
          </div>
          <Input
            value={perkDraft.description}
            onChange={(e) => onChangeDraft({ ...perkDraft, description: e.target.value })}
            placeholder="Short passive description shown on pilot cards..."
            className={inputCls}
          />
        </div>
        <div data-config-field="pilot.perk.perkCategory">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Category</Label>
            <ConfigHelpTrigger fieldKey="pilot.perk.perkCategory" />
          </div>
          <TacticalSelect
            accent="amber"
            ariaLabel="Perk category"
            value={perkDraft.perkCategory}
            onValueChange={(val) =>
              onChangeDraft({
                ...perkDraft,
                perkCategory: val as CatalogPerk['perkCategory'],
              })
            }
            options={PERK_CATEGORIES.map((c) => ({
              value: c,
              label: formatEnumLabel(c),
            }))}
          />
        </div>
        <div data-config-field="pilot.perk.minRankOrder">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Minimum Pilot Rank (1–6)</Label>
            <ConfigHelpTrigger fieldKey="pilot.perk.minRankOrder" />
          </div>
          <TacticalNumberInput
            value={perkDraft.minRankOrder}
            min={1}
            max={6}
            integer
            fallback={1}
            disabled={busy}
            ariaLabel="Perk min rank order"
            onCommit={(minRankOrder) => onChangeDraft({ ...perkDraft, minRankOrder })}
          />
        </div>
        <div className="sm:col-span-2 rounded-md border border-purple-500/35 bg-purple-950/25 px-3 py-2 text-[11px] font-mono text-purple-200 leading-snug">
          Echelon Rule: All Perks are passive, require the emitting/owning pilot to fly their Preferred Unit Class (Fleet Commanders use Flagship Moveset overrides instead of perks), and NEVER affect unpiloted drones.
        </div>
        <div data-config-field="pilot.perk.scopeType">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Scope Type</Label>
            <ConfigHelpTrigger fieldKey="pilot.perk.scopeType" />
          </div>
          <TacticalSelect
            accent="amber"
            ariaLabel="Perk scope"
            value={perkDraft.scopeType}
            onValueChange={(val) =>
              onChangeDraft({
                ...perkDraft,
                scopeType: val as CatalogPerk['scopeType'],
              })
            }
            options={PERK_SCOPES.map((s) => ({
              value: s,
              label: formatEnumLabel(s),
            }))}
          />
          <div className="text-[10.5px] text-slate-400 mt-1 leading-snug">
            {PERK_SCOPE_DESCRIPTIONS[perkDraft.scopeType]}
          </div>
        </div>
        <div className="flex flex-col gap-2.5 justify-center">
          <label
            className="flex items-center gap-2.5 text-sm text-slate-300 cursor-not-allowed"
            title="Under Echelon rules, all Pilot Perks require the emitting/owning pilot to fly their Preferred Unit Class"
          >
            <Switch
              checked={true}
              disabled
              onCheckedChange={() => undefined}
            />
            Preferred Hull Gate (Always Active)
          </label>
          <div data-config-field="pilot.perk.requiresFullChain" className="flex items-center gap-2">
            <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
              <Switch
                checked={perkDraft.requiresFullChain}
                onCheckedChange={(v) => onChangeDraft({ ...perkDraft, requiresFullChain: v })}
              />
              Requires Fleet Chain of Command (Admiral + ≥1 Captain)
            </label>
            <ConfigHelpTrigger fieldKey="pilot.perk.requiresFullChain" />
          </div>
          <div data-config-field="pilot.perk.isEnabled" className="flex items-center gap-2">
            <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
              <Switch
                checked={perkDraft.isEnabled}
                onCheckedChange={(v) => onChangeDraft({ ...perkDraft, isEnabled: v })}
              />
              Enabled In Game
            </label>
            <ConfigHelpTrigger fieldKey="pilot.perk.isEnabled" />
          </div>
        </div>
        <UnitStatModifiersEditor
          key={perkDraft.perkId || 'new'}
          context="perk"
          modifiers={perkDraft.modifiers ?? []}
          baselineModifiers={baselinePerkModifiers}
          registry={unitModifierRegistry}
          usingFallbackRegistry={usingFallbackUnitRegistry}
          unitClasses={unitClasses}
          onChange={(nextMods) =>
            onChangeDraft({
              ...perkDraft,
              statKey: 'unit_modifiers',
              modifiers: nextMods,
            })
          }
        />
        {perkValidationError && (
          <div className="sm:col-span-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>{perkValidationError}</span>
          </div>
        )}
        <div className="sm:col-span-2 flex justify-between pt-2 border-t border-slate-800">
          {perkDraft.perkId > 0 ? (
            <DeckButton
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() =>
                onRequestDelete({
                  kind: 'perk',
                  id: perkDraft.perkId,
                  name: perkDraft.displayName || perkDraft.slug,
                  slug: perkDraft.slug,
                })
              }
            >
              <Trash2 className="size-3.5" />
              <span>Delete</span>
            </DeckButton>
          ) : (
            <div />
          )}
          <Button
            type="button"
            size="sm"
            disabled={busy || Boolean(perkValidationError)}
            onClick={async () => {
              if (perkValidationError) {
                onStatus({ kind: 'err', text: perkValidationError });
                return;
              }
              onBusyChange(true);
              onStatus(null);
              try {
                const res = await saveAdminPerk({
                  ...perkDraft,
                  requiresPreferredClass: true,
                });
                onCatalogUpdated(res.catalog);
                const saved = res.catalog.perks.find((p) => p.perkId === res.perkId);
                onChangeDraft(
                  saved
                    ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
                    : { ...perkDraft, perkId: res.perkId }
                );
                onStatus({ kind: 'ok', text: `Saved perk #${res.perkId}` });
              } catch (err) {
                onStatus({
                  kind: 'err',
                  text: err instanceof Error ? err.message : String(err),
                });
              } finally {
                onBusyChange(false);
              }
            }}
            className="h-8 px-4 rounded-none text-xs font-mono font-bold uppercase bg-[var(--spa-emerald)] text-[#06070a] hover:brightness-110 cursor-pointer"
          >
            <Save className="size-3.5 mr-1.5" /> Save Perk
          </Button>
        </div>
      </div>
    </div>
  );
};
