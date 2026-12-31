import React, { useMemo } from 'react';
import { AlertTriangle, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ConfigHelpTrigger } from '@/components/common/VariableInfoModal';
import { DeckButton, TacticalNumberInput, TacticalSelect } from '@/components/admin/ui';
import {
  type CatalogSkill,
  type PilotAdminCatalogResponse,
  saveAdminSkill,
} from '../../../../services/pilotAdminService';
import type { SPAUnitConfig } from '../../../../services/spaService';
import {
  type buildUnitModifierRegistryMap,
  type resolveUnitModifierRegistry,
  formatSkillModifierSummary,
} from '../../../../utils/unitStatModifiers';
import { UnitStatModifiersEditor } from '../UnitStatModifiersEditor';
import {
  RADIUS_SKILL_SCOPES,
  SKILL_SCOPES,
  SKILL_TRIGGER_META,
  THRESHOLD_SKILL_TRIGGERS,
  type PendingConfirmDelete,
  type StatusBanner,
  emptySkill,
  fieldLabelCls,
  formatEnumLabel,
  inputCls,
  monoInputCls,
  validateSkillDraft,
} from '../pilotCreatorUtils';

export interface SkillsCatalogEditorProps {
  skills: CatalogSkill[];
  skillDraft: CatalogSkill;
  unitClasses?: SPAUnitConfig[];
  unitModifierRegistry: ReturnType<typeof resolveUnitModifierRegistry>['registry'];
  usingFallbackUnitRegistry: boolean;
  unitModifierRegistryMap: ReturnType<typeof buildUnitModifierRegistryMap>;
  busy: boolean;
  onChangeDraft: (next: CatalogSkill) => void;
  onSelectSkill?: (next: CatalogSkill) => void;
  onRequestDelete: (target: PendingConfirmDelete) => void;
  onBusyChange: (busy: boolean) => void;
  onCatalogUpdated: (next: PilotAdminCatalogResponse) => void;
  onStatus: (msg: StatusBanner | null) => void;
}

export const SkillsCatalogEditor: React.FC<SkillsCatalogEditorProps> = ({
  skills,
  skillDraft,
  unitClasses,
  unitModifierRegistry,
  usingFallbackUnitRegistry,
  unitModifierRegistryMap,
  busy,
  onChangeDraft,
  onSelectSkill,
  onRequestDelete,
  onBusyChange,
  onCatalogUpdated,
  onStatus,
}) => {
  const selectSkill = onSelectSkill ?? onChangeDraft;
  const skillValidationError = useMemo(() => validateSkillDraft(skillDraft), [skillDraft]);
  const selectedTriggerMeta = useMemo(
    () => SKILL_TRIGGER_META.find((m) => m.value === skillDraft.triggerType) ?? null,
    [skillDraft.triggerType]
  );
  const showThresholdField = THRESHOLD_SKILL_TRIGGERS.has(skillDraft.triggerType);
  const showRadiusField = RADIUS_SKILL_SCOPES.has(skillDraft.scopeType);
  const baselineSkillModifiers = useMemo(() => {
    if (skillDraft.skillId <= 0) return emptySkill().modifiers ?? [];
    const saved = skills.find((s) => s.skillId === skillDraft.skillId);
    return (saved?.modifiers ?? []).map((m) => ({ ...m }));
  }, [skills, skillDraft.skillId]);

  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => selectSkill(emptySkill())}
          className="h-8 text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
        >
          <Plus className="size-3.5 mr-1" /> New Skill
        </Button>
        <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
          {skills.map((s) => (
            <button
              key={s.skillId}
              type="button"
              disabled={busy}
              onClick={() =>
                selectSkill({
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
        <div data-config-field="pilot.skill.slug">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Slug</Label>
            <ConfigHelpTrigger fieldKey="pilot.skill.slug" />
          </div>
          <Input
            value={skillDraft.slug}
            onChange={(e) => onChangeDraft({ ...skillDraft, slug: e.target.value })}
            className={monoInputCls}
          />
        </div>
        <div data-config-field="pilot.skill.displayName">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Display Name</Label>
            <ConfigHelpTrigger fieldKey="pilot.skill.displayName" />
          </div>
          <Input
            value={skillDraft.displayName}
            onChange={(e) => onChangeDraft({ ...skillDraft, displayName: e.target.value })}
            className={inputCls}
          />
        </div>
        <div className="sm:col-span-2" data-config-field="pilot.skill.description">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Description</Label>
            <ConfigHelpTrigger fieldKey="pilot.skill.description" />
          </div>
          <Input
            value={skillDraft.description}
            onChange={(e) => onChangeDraft({ ...skillDraft, description: e.target.value })}
            placeholder="Short tactical summary shown on pilot cards..."
            className={inputCls}
          />
        </div>
        <div className="sm:col-span-2 rounded-md border border-cyan-500/35 bg-cyan-950/25 px-3 py-2 text-[11px] font-mono text-cyan-200">
          Echelon Rule: Skills are strictly trigger-dependent (max 4/pilot) and activate ONLY when the pilot flies their Preferred Unit Class (inactive while piloting the player Flagship).
        </div>
        <div data-config-field="pilot.skill.minRankOrder">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Minimum Pilot Rank (1–6)</Label>
            <ConfigHelpTrigger fieldKey="pilot.skill.minRankOrder" />
          </div>
          <TacticalNumberInput
            value={skillDraft.minRankOrder}
            min={1}
            max={6}
            integer
            fallback={1}
            disabled={busy}
            ariaLabel="Skill min rank order"
            onCommit={(minRankOrder) => onChangeDraft({ ...skillDraft, minRankOrder })}
          />
        </div>
        <div data-config-field="pilot.skill.triggerType">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Trigger Type (19 Server-Authoritative)</Label>
            <ConfigHelpTrigger fieldKey="pilot.skill.triggerType" />
          </div>
          <TacticalSelect
            accent="amber"
            searchable
            ariaLabel="Skill trigger type"
            value={skillDraft.triggerType}
            onValueChange={(val) =>
              onChangeDraft({
                ...skillDraft,
                triggerType: val,
                thresholdPct: THRESHOLD_SKILL_TRIGGERS.has(val)
                  ? skillDraft.thresholdPct || 0.35
                  : 0,
              })
            }
            options={SKILL_TRIGGER_META.map((m) => ({
              value: m.value,
              label: m.label,
              metaRight: m.group === 'Arena Telemetry Event' ? 'TELEMETRY' : 'UNIT/SQ',
            }))}
          />
          {selectedTriggerMeta && (
            <div className="text-[10.5px] text-slate-400 mt-1 leading-snug">
              [{selectedTriggerMeta.group}] {selectedTriggerMeta.hint}
            </div>
          )}
        </div>
        <div data-config-field="pilot.skill.scopeType">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Scope Type</Label>
            <ConfigHelpTrigger fieldKey="pilot.skill.scopeType" />
          </div>
          <TacticalSelect
            accent="amber"
            ariaLabel="Skill scope type"
            value={skillDraft.scopeType}
            onValueChange={(val) =>
              onChangeDraft({
                ...skillDraft,
                scopeType: val,
                radius:
                  val === 'radius_allies' || val === 'radius_enemies'
                    ? skillDraft.radius > 0
                      ? skillDraft.radius
                      : 180
                    : RADIUS_SKILL_SCOPES.has(val)
                    ? skillDraft.radius
                    : 0,
              })
            }
            options={SKILL_SCOPES.map((x) => ({
              value: x,
              label: formatEnumLabel(x),
            }))}
          />
        </div>
        <div data-config-field="pilot.skill.cooldownSec">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Cooldown (sec)</Label>
            <ConfigHelpTrigger fieldKey="pilot.skill.cooldownSec" />
          </div>
          <TacticalNumberInput
            value={skillDraft.cooldownSec}
            min={0}
            step={0.5}
            fallback={0}
            unit="S"
            disabled={busy}
            ariaLabel="Skill cooldown seconds"
            onCommit={(cooldownSec) => onChangeDraft({ ...skillDraft, cooldownSec })}
          />
        </div>
        <div data-config-field="pilot.skill.durationSec">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <Label className={`${fieldLabelCls} mb-0`}>Duration (sec)</Label>
            <ConfigHelpTrigger fieldKey="pilot.skill.durationSec" />
          </div>
          <TacticalNumberInput
            value={skillDraft.durationSec}
            min={0}
            step={0.5}
            fallback={0}
            unit="S"
            disabled={busy}
            ariaLabel="Skill duration seconds"
            onCommit={(durationSec) => onChangeDraft({ ...skillDraft, durationSec })}
          />
        </div>
        {showRadiusField && (
          <div data-config-field="pilot.skill.radius">
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <Label className={`${fieldLabelCls} mb-0`}>Effect Radius (px)</Label>
              <ConfigHelpTrigger fieldKey="pilot.skill.radius" />
            </div>
            <TacticalNumberInput
              value={skillDraft.radius}
              min={0}
              step={10}
              fallback={0}
              unit="PX"
              disabled={busy}
              ariaLabel="Skill radius pixels"
              onCommit={(radius) => onChangeDraft({ ...skillDraft, radius })}
            />
          </div>
        )}
        {showThresholdField && (
          <div data-config-field="pilot.skill.thresholdPct">
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <Label className={`${fieldLabelCls} mb-0`}>Trigger Threshold (0..1)</Label>
              <ConfigHelpTrigger fieldKey="pilot.skill.thresholdPct" />
            </div>
            <TacticalNumberInput
              value={skillDraft.thresholdPct}
              min={0}
              max={1}
              step={0.05}
              fallback={0.35}
              disabled={busy}
              ariaLabel="Skill threshold fraction"
              onCommit={(thresholdPct) => onChangeDraft({ ...skillDraft, thresholdPct })}
            />
          </div>
        )}
        <div
          data-config-field="pilot.skill.isEnabled"
          className="sm:col-span-2 flex items-center gap-2"
        >
          <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <Switch
              checked={skillDraft.isEnabled}
              onCheckedChange={(v) => onChangeDraft({ ...skillDraft, isEnabled: v })}
            />
            Enabled In Game
          </label>
          <ConfigHelpTrigger fieldKey="pilot.skill.isEnabled" />
        </div>
        <UnitStatModifiersEditor
          key={skillDraft.skillId || 'new'}
          context="skill"
          modifiers={skillDraft.modifiers ?? []}
          baselineModifiers={baselineSkillModifiers}
          registry={unitModifierRegistry}
          usingFallbackRegistry={usingFallbackUnitRegistry}
          durationSec={skillDraft.durationSec}
          unitClasses={unitClasses}
          onChange={(nextMods) =>
            onChangeDraft({
              ...skillDraft,
              effectType: 'unit_modifiers',
              modifiers: nextMods,
            })
          }
        />
        {skillValidationError && (
          <div className="sm:col-span-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>{skillValidationError}</span>
          </div>
        )}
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
            disabled={busy || Boolean(skillValidationError)}
            onClick={async () => {
              if (skillValidationError) {
                onStatus({ kind: 'err', text: skillValidationError });
                return;
              }
              onBusyChange(true);
              onStatus(null);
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
