import React from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { DeckButton, TacticalSelect } from '@/components/admin/ui';
import {
  type CatalogSkill,
  type PilotAdminCatalogResponse,
  saveAdminSkill,
} from '../../../../services/pilotAdminService';
import {
  type buildUnitModifierRegistryMap,
  type resolveUnitModifierRegistry,
  formatSkillModifierSummary,
} from '../../../../utils/unitStatModifiers';
import { UnitStatModifiersEditor } from '../../UnitStatModifiersEditor';
import {
  SKILL_SCOPES,
  SKILL_TRIGGERS,
  type PendingConfirmDelete,
  type StatusBanner,
  emptySkill,
  fieldLabelCls,
  formatEnumLabel,
  inputCls,
  monoInputCls,
} from '../pilotCreatorUtils';

export interface SkillsCatalogEditorProps {
  skills: CatalogSkill[];
  skillDraft: CatalogSkill;
  unitModifierRegistry: ReturnType<typeof resolveUnitModifierRegistry>['registry'];
  usingFallbackUnitRegistry: boolean;
  unitModifierRegistryMap: ReturnType<typeof buildUnitModifierRegistryMap>;
  busy: boolean;
  onChangeDraft: (next: CatalogSkill) => void;
  onRequestDelete: (target: PendingConfirmDelete) => void;
  onBusyChange: (busy: boolean) => void;
  onCatalogUpdated: (next: PilotAdminCatalogResponse) => void;
  onStatus: (msg: StatusBanner | null) => void;
}

export const SkillsCatalogEditor: React.FC<SkillsCatalogEditorProps> = ({
  skills,
  skillDraft,
  unitModifierRegistry,
  usingFallbackUnitRegistry,
  unitModifierRegistryMap,
  busy,
  onChangeDraft,
  onRequestDelete,
  onBusyChange,
  onCatalogUpdated,
  onStatus,
}) => {
  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
        <Button
          type="button"
          size="sm"
          onClick={() => onChangeDraft(emptySkill())}
          className="h-8 text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
        >
          <Plus className="size-3.5 mr-1" /> New Skill
        </Button>
        <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
          {skills.map((s) => (
            <button
              key={s.skillId}
              type="button"
              onClick={() =>
                onChangeDraft({
                  ...s,
                  modifiers: s.modifiers ? s.modifiers.map((m) => ({ ...m })) : [],
                })
              }
              className={`p-3 rounded-md border text-left cursor-pointer transition ${
                skillDraft.skillId === s.skillId
                  ? 'border-amber-400 bg-amber-500/15'
                  : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
              }`}
            >
              <div className="flex justify-between gap-2">
                <span className="text-sm font-semibold text-slate-100">{s.displayName}</span>
                <span className="text-xs font-mono text-cyan-300 shrink-0">
                  R{s.minRankOrder}+ · {s.cooldownSec}s
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5 truncate">
                {formatEnumLabel(s.triggerType)} ({formatEnumLabel(s.scopeType)}) →{' '}
                <span className="font-mono text-cyan-200/90">
                  {formatSkillModifierSummary(s, unitModifierRegistryMap, 3)}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-7 h-full min-h-0 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/75 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
        <div>
          <Label className={fieldLabelCls}>Slug</Label>
          <Input
            value={skillDraft.slug}
            onChange={(e) => onChangeDraft({ ...skillDraft, slug: e.target.value })}
            className={monoInputCls}
          />
        </div>
        <div>
          <Label className={fieldLabelCls}>Display Name</Label>
          <Input
            value={skillDraft.displayName}
            onChange={(e) => onChangeDraft({ ...skillDraft, displayName: e.target.value })}
            className={inputCls}
          />
        </div>
        <div className="sm:col-span-2">
          <Label className={fieldLabelCls}>Description</Label>
          <Input
            value={skillDraft.description}
            onChange={(e) => onChangeDraft({ ...skillDraft, description: e.target.value })}
            placeholder="Short tactical summary shown on pilot cards..."
            className={inputCls}
          />
        </div>
        <div>
          <Label className={fieldLabelCls}>Min Rank Order</Label>
          <Input
            type="number"
            min={1}
            max={6}
            value={skillDraft.minRankOrder}
            onChange={(e) =>
              onChangeDraft({
                ...skillDraft,
                minRankOrder: parseInt(e.target.value || '1', 10) || 1,
              })
            }
            className={monoInputCls}
          />
        </div>
        <div>
          <Label className={fieldLabelCls}>Trigger Type</Label>
          <TacticalSelect
            accent="amber"
            ariaLabel="Skill trigger type"
            value={skillDraft.triggerType}
            onValueChange={(val) => onChangeDraft({ ...skillDraft, triggerType: val })}
            options={SKILL_TRIGGERS.map((x) => ({
              value: x,
              label: formatEnumLabel(x),
            }))}
          />
        </div>
        <div>
          <Label className={fieldLabelCls}>Scope Type</Label>
          <TacticalSelect
            accent="amber"
            ariaLabel="Skill scope type"
            value={skillDraft.scopeType}
            onValueChange={(val) => onChangeDraft({ ...skillDraft, scopeType: val })}
            options={SKILL_SCOPES.map((x) => ({
              value: x,
              label: formatEnumLabel(x),
            }))}
          />
        </div>
        <div>
          <Label className={fieldLabelCls}>Cooldown (sec)</Label>
          <Input
            type="number"
            min={0}
            step="0.5"
            value={skillDraft.cooldownSec}
            onChange={(e) =>
              onChangeDraft({
                ...skillDraft,
                cooldownSec: Math.max(0, parseFloat(e.target.value || '0') || 0),
              })
            }
            className={monoInputCls}
          />
        </div>
        <div>
          <Label className={fieldLabelCls}>Duration (sec)</Label>
          <Input
            type="number"
            min={0}
            step="0.5"
            value={skillDraft.durationSec}
            onChange={(e) =>
              onChangeDraft({
                ...skillDraft,
                durationSec: Math.max(0, parseFloat(e.target.value || '0') || 0),
              })
            }
            className={monoInputCls}
          />
        </div>
        <div>
          <Label className={fieldLabelCls}>Radius (px) / Threshold %</Label>
          <div className="grid grid-cols-2 gap-2">
            <Input
              type="number"
              min={0}
              value={skillDraft.radius}
              onChange={(e) =>
                onChangeDraft({
                  ...skillDraft,
                  radius: Math.max(0, parseFloat(e.target.value || '0') || 0),
                })
              }
              className={monoInputCls}
            />
            <Input
              type="number"
              min={0}
              max={1}
              step="0.05"
              value={skillDraft.thresholdPct}
              onChange={(e) =>
                onChangeDraft({
                  ...skillDraft,
                  thresholdPct: Math.max(0, Math.min(1, parseFloat(e.target.value || '0') || 0)),
                })
              }
              className={monoInputCls}
            />
          </div>
        </div>
        <div className="sm:col-span-2 flex items-center gap-4">
          <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <Switch
              checked={skillDraft.isEnabled}
              onCheckedChange={(v) => onChangeDraft({ ...skillDraft, isEnabled: v })}
            />
            Enabled In Game
          </label>
        </div>
        <UnitStatModifiersEditor
          context="skill"
          modifiers={skillDraft.modifiers ?? []}
          registry={unitModifierRegistry}
          usingFallbackRegistry={usingFallbackUnitRegistry}
          durationSec={skillDraft.durationSec}
          onChange={(nextMods) =>
            onChangeDraft({
              ...skillDraft,
              effectType: 'unit_modifiers',
              modifiers: nextMods,
            })
          }
        />
        <div className="sm:col-span-2 flex justify-between pt-2 border-t border-slate-800">
          {skillDraft.skillId > 0 ? (
            <DeckButton
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() =>
                onRequestDelete({
                  kind: 'skill',
                  id: skillDraft.skillId,
                  name: skillDraft.displayName || skillDraft.slug,
                  slug: skillDraft.slug,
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
            disabled={busy || !skillDraft.slug.trim() || !skillDraft.displayName.trim()}
            onClick={async () => {
              if (!skillDraft.slug.trim() || !skillDraft.displayName.trim()) {
                onStatus({ kind: 'err', text: 'Skill Slug and Display Name are required.' });
                return;
              }
              onBusyChange(true);
              try {
                const res = await saveAdminSkill(skillDraft);
                onCatalogUpdated(res.catalog);
                const saved = res.catalog.skills.find((s) => s.skillId === res.skillId);
                onChangeDraft(
                  saved
                    ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
                    : { ...skillDraft, skillId: res.skillId }
                );
                onStatus({ kind: 'ok', text: `Saved skill #${res.skillId}` });
              } catch (err) {
                onStatus({
                  kind: 'err',
                  text: err instanceof Error ? err.message : String(err),
                });
              } finally {
                onBusyChange(false);
              }
            }}
            className="h-9 px-4 text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
          >
            <Save className="size-3.5 mr-1.5" /> Save Skill
          </Button>
        </div>
      </div>
    </div>
  );
};
