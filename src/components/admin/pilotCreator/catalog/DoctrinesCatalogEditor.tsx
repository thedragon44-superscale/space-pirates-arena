import React, { useMemo } from 'react';
import { AlertTriangle, Plus, Save, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ConfigHelpTrigger } from '@/components/common/VariableInfoModal';
import {
  DeckButton,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSliderField,
} from '@/components/admin/ui';
import {
  type CatalogDoctrine,
  type PilotAdminCatalogResponse,
  type PilotBrainLayer,
  type PilotFormationPlacement,
  type PilotRank,
  saveAdminDoctrine,
} from '../../../../services/pilotAdminService';
import {
  BRAIN_LAYERS,
  CORE_BASE_LOOP_SLUGS,
  CORE_MACRO_SLUGS,
  FORMATION_SHAPES,
  MACRO_OBJECTIVES,
  MACRO_RESOURCE_TIER_OPTIONS,
  PLACEMENT_OPTIONS,
  TACTICAL_MANEUVERS,
  TARGET_PRIORITIES,
  type DoctrineFilterKey,
  type PendingConfirmDelete,
  type StatusBanner,
  defaultMinRankForLayer,
  emptyDoctrine,
  fieldLabelCls,
  formatDoctrineCategoryLabel,
  formatEnumLabel,
  inputCls,
  isProtectedCoreDoctrine,
  monoInputCls,
  sanitizeDoctrineForBrainLayer,
  validateDoctrineDraft,
} from '../pilotCreatorUtils';
import type { DoctrineCounts } from './RanksCatalogEditor';

export interface DoctrinesCatalogEditorProps {
  ranks: PilotRank[];
  doctrines: CatalogDoctrine[];
  doctrineFilter: DoctrineFilterKey;
  doctrineCounts: DoctrineCounts;
  doctrineDraft: CatalogDoctrine;
  busy: boolean;
  onChangeFilter: (filter: DoctrineFilterKey) => void;
  onChangeDraft: (next: CatalogDoctrine) => void;
  onRequestDelete: (target: PendingConfirmDelete) => void;
  onBusyChange: (busy: boolean) => void;
  onCatalogUpdated: (next: PilotAdminCatalogResponse) => void;
  onStatus: (msg: StatusBanner | null) => void;
}

export const DoctrinesCatalogEditor: React.FC<DoctrinesCatalogEditorProps> = ({
  ranks,
  doctrines,
  doctrineFilter,
  doctrineCounts,
  doctrineDraft,
  busy,
  onChangeFilter,
  onChangeDraft,
  onRequestDelete,
  onBusyChange,
  onCatalogUpdated,
  onStatus,
}) => {
  // Hide any lingering legacy drone/ensign fallback rows; display strictly Echelon doctrines
  const activeEchelonDoctrines = useMemo(
    () => doctrines.filter((d) => !d.isDroneFallback && !d.isEnsignDefault),
    [doctrines]
  );

  const filteredCatalogDoctrines = useMemo(() => {
    if (doctrineFilter === 'all') return activeEchelonDoctrines;
    return activeEchelonDoctrines.filter((d) => d.brainLayer === doctrineFilter);
  }, [activeEchelonDoctrines, doctrineFilter]);

  const doctrineValidationError = useMemo(
    () => validateDoctrineDraft(doctrineDraft, doctrines),
    [doctrineDraft, doctrines]
  );

  const activeLayer = doctrineDraft.brainLayer;
  const isProtectedCore = isProtectedCoreDoctrine(doctrineDraft);
  const eligibleRanksForLayer = useMemo(() => {
    return ranks
      .filter((r) => (r.allowedDoctrineLayers ?? []).includes(activeLayer))
      .map((r) => r.displayName);
  }, [ranks, activeLayer]);

  const layerFilterTabs: Array<{ key: DoctrineFilterKey; label: string; count: number }> = [
    { key: 'all', label: 'All', count: doctrineCounts.total },
    { key: 'macro', label: 'Macro Objective', count: doctrineCounts.byLayer.macro ?? 0 },
    { key: 'targeting', label: 'Targeting', count: doctrineCounts.byLayer.targeting ?? 0 },
    { key: 'formation', label: 'Formation', count: doctrineCounts.byLayer.formation ?? 0 },
    { key: 'tactical', label: 'Approach Tactic', count: doctrineCounts.byLayer.tactical ?? 0 },
    { key: 'base_loop', label: 'Base Loops (3 Core)', count: doctrineCounts.byLayer.base_loop ?? 0 },
  ];

  return (
    <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-3">
      {/* Echelon Doctrine Category Filter Pills */}
      <div className="shrink-0 flex flex-wrap items-center gap-1.5">
        {layerFilterTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => onChangeFilter(tab.key)}
            className={`h-7 px-2.5 rounded-md text-xs font-mono border transition cursor-pointer ${
              doctrineFilter === tab.key
                ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-slate-500'
            }`}
          >
            {tab.label} ({tab.count})
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() =>
              onChangeDraft(
                emptyDoctrine(doctrineFilter === 'all' ? 'tactical' : doctrineFilter)
              )
            }
            className="h-8 text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
          >
            <Plus className="size-3.5 mr-1" /> New Doctrine
          </Button>
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
            {filteredCatalogDoctrines.map((d) => (
              <button
                key={d.doctrineId}
                type="button"
                disabled={busy}
                onClick={() =>
                  onChangeDraft({
                    ...d,
                    compatibleMacros: [...(d.compatibleMacros ?? [])],
                    extraParams: { ...(d.extraParams ?? {}) },
                  })
                }
                className={`p-3 rounded-md border text-left cursor-pointer transition ${
                  doctrineDraft.doctrineId === d.doctrineId
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                }`}
              >
                <div className="flex justify-between gap-2 items-start">
                  <span className="text-sm font-semibold text-slate-100">{d.displayName}</span>
                  <span className="text-xs font-mono text-amber-300 shrink-0">
                    {formatDoctrineCategoryLabel(d.brainLayer)} · R{d.minRankOrder}+
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  <span className="text-xs font-mono text-slate-400">{d.slug}</span>
                  {CORE_BASE_LOOP_SLUGS.has(d.slug) && (
                    <Badge className="h-4 px-1.5 text-[10px] bg-cyan-500/20 text-cyan-200 border border-cyan-500/40">
                      Core Base Loop
                    </Badge>
                  )}
                  {CORE_MACRO_SLUGS.has(d.slug) && (
                    <Badge className="h-4 px-1.5 text-[10px] bg-amber-500/20 text-amber-200 border border-amber-500/40">
                      Unified Macro
                    </Badge>
                  )}
                  {!d.isEnabled && (
                    <Badge className="h-4 px-1.5 text-[10px] bg-slate-700/60 text-slate-300 border border-slate-600">
                      Disabled
                    </Badge>
                  )}
                </div>
              </button>
            ))}
            {filteredCatalogDoctrines.length === 0 && (
              <div className="p-4 rounded-md border border-dashed border-slate-800 text-xs text-slate-400 text-center">
                No doctrines in this category yet.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 h-full min-h-0 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/75 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
          <div data-config-field="pilot.doctrine.slug">
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <Label className={`${fieldLabelCls} mb-0`}>Slug</Label>
              <ConfigHelpTrigger fieldKey="pilot.doctrine.slug" />
            </div>
            <Input
              value={doctrineDraft.slug}
              onChange={(e) => onChangeDraft({ ...doctrineDraft, slug: e.target.value })}
              className={monoInputCls}
            />
          </div>
          <div data-config-field="pilot.doctrine.displayName">
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <Label className={`${fieldLabelCls} mb-0`}>Display Name</Label>
              <ConfigHelpTrigger fieldKey="pilot.doctrine.displayName" />
            </div>
            <Input
              value={doctrineDraft.displayName}
              onChange={(e) => onChangeDraft({ ...doctrineDraft, displayName: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2" data-config-field="pilot.doctrine.description">
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <Label className={`${fieldLabelCls} mb-0`}>Description</Label>
              <ConfigHelpTrigger fieldKey="pilot.doctrine.description" />
            </div>
            <Textarea
              rows={2}
              value={doctrineDraft.description}
              onChange={(e) => onChangeDraft({ ...doctrineDraft, description: e.target.value })}
              placeholder="Concise operational summary of this AI doctrine..."
              className="w-full rounded-md bg-slate-950/90 border border-slate-700/90 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/40"
            />
          </div>
          <div data-config-field="pilot.doctrine.brainLayer">
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <Label className={`${fieldLabelCls} mb-0`}>Doctrine Category</Label>
              <ConfigHelpTrigger fieldKey="pilot.doctrine.brainLayer" />
            </div>
            <TacticalSelect
              accent="amber"
              ariaLabel="Doctrine category"
              value={doctrineDraft.brainLayer}
              onValueChange={(val) => {
                const nextLayer = val as PilotBrainLayer;
                onChangeDraft(
                  sanitizeDoctrineForBrainLayer({
                    ...doctrineDraft,
                    brainLayer: nextLayer,
                    minRankOrder: defaultMinRankForLayer(nextLayer),
                  })
                );
              }}
              options={BRAIN_LAYERS.map((l) => ({
                value: l,
                label: formatDoctrineCategoryLabel(l),
              }))}
            />
          </div>
          <div data-config-field="pilot.doctrine.minRankOrder">
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <Label className={`${fieldLabelCls} mb-0`}>Minimum Pilot Rank (1–6)</Label>
              <ConfigHelpTrigger fieldKey="pilot.doctrine.minRankOrder" />
            </div>
            <TacticalNumberInput
              value={doctrineDraft.minRankOrder}
              min={1}
              max={6}
              integer
              fallback={defaultMinRankForLayer(activeLayer)}
              disabled={busy}
              ariaLabel="Doctrine min rank order"
              onCommit={(minRankOrder) => onChangeDraft({ ...doctrineDraft, minRankOrder })}
            />
          </div>
          <div className="sm:col-span-2 rounded-md border border-slate-800 bg-slate-900/50 px-3 py-1.5 text-[11px] font-mono text-slate-300">
            <span className="text-slate-400">Echelon Access: </span>
            {eligibleRanksForLayer.length > 0
              ? eligibleRanksForLayer.join(' · ')
              : 'No rank currently allows this layer'}
          </div>

          {/* Layer-Scoped Controls (strictly filtered to the selected brainLayer) */}
          {(activeLayer === 'targeting' || activeLayer === 'base_loop') && (
            <div data-config-field="pilot.doctrine.targetPriority">
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <Label className={`${fieldLabelCls} mb-0`}>Target Priority</Label>
                <ConfigHelpTrigger fieldKey="pilot.doctrine.targetPriority" />
              </div>
              <TacticalSelect
                accent="amber"
                ariaLabel="Target priority"
                value={doctrineDraft.targetPriority}
                onValueChange={(val) => onChangeDraft({ ...doctrineDraft, targetPriority: val })}
                options={TARGET_PRIORITIES.map((x) => ({
                  value: x,
                  label: formatEnumLabel(x),
                }))}
              />
            </div>
          )}

          {(activeLayer === 'tactical' || activeLayer === 'base_loop') && (
            <div data-config-field="pilot.doctrine.tacticalManeuver">
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <Label className={`${fieldLabelCls} mb-0`}>Approach Tactic</Label>
                <ConfigHelpTrigger fieldKey="pilot.doctrine.tacticalManeuver" />
              </div>
              <TacticalSelect
                accent="amber"
                ariaLabel="Approach tactic"
                value={doctrineDraft.tacticalManeuver}
                onValueChange={(val) => onChangeDraft({ ...doctrineDraft, tacticalManeuver: val })}
                options={TACTICAL_MANEUVERS.map((x) => ({
                  value: x,
                  label: formatEnumLabel(x),
                }))}
              />
            </div>
          )}

          {(activeLayer === 'macro' || activeLayer === 'base_loop') && (
            <>
              <div data-config-field="pilot.doctrine.macroObjective">
                <div className="flex items-center justify-between gap-1.5 mb-1">
                  <Label className={`${fieldLabelCls} mb-0`}>Macro Objective</Label>
                  <ConfigHelpTrigger fieldKey="pilot.doctrine.macroObjective" />
                </div>
                <TacticalSelect
                  accent="amber"
                  ariaLabel="Macro objective"
                  value={doctrineDraft.macroObjective}
                  onValueChange={(val) =>
                    onChangeDraft({
                      ...doctrineDraft,
                      macroObjective: val,
                      macroResourceTier:
                        val === 'gatekeep_resource_node'
                          ? (doctrineDraft.macroResourceTier ?? 0)
                          : null,
                    })
                  }
                  options={MACRO_OBJECTIVES.map((x) => ({
                    value: x,
                    label: formatEnumLabel(x),
                  }))}
                />
              </div>
              {activeLayer === 'macro' && doctrineDraft.macroObjective === 'gatekeep_resource_node' && (
                <div data-config-field="pilot.doctrine.macroResourceTier">
                  <div className="flex items-center justify-between gap-1.5 mb-1">
                    <Label className={`${fieldLabelCls} mb-0`}>Resource Tier Filter</Label>
                    <ConfigHelpTrigger fieldKey="pilot.doctrine.macroResourceTier" />
                  </div>
                  <TacticalSelect
                    accent="cyan"
                    ariaLabel="Macro resource tier"
                    value={String(doctrineDraft.macroResourceTier ?? 0)}
                    onValueChange={(val) =>
                      onChangeDraft({
                        ...doctrineDraft,
                        macroResourceTier: parseInt(val, 10),
                      })
                    }
                    options={MACRO_RESOURCE_TIER_OPTIONS.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    }))}
                  />
                </div>
              )}
            </>
          )}

          {activeLayer === 'formation' && (
            <>
              <div data-config-field="pilot.doctrine.formationShape">
                <div className="flex items-center justify-between gap-1.5 mb-1">
                  <Label className={`${fieldLabelCls} mb-0`}>Formation Shape</Label>
                  <ConfigHelpTrigger fieldKey="pilot.doctrine.formationShape" />
                </div>
                <TacticalSelect
                  accent="amber"
                  ariaLabel="Formation shape"
                  value={doctrineDraft.formationShape}
                  onValueChange={(val) => onChangeDraft({ ...doctrineDraft, formationShape: val })}
                  options={FORMATION_SHAPES.map((x) => ({
                    value: x,
                    label: formatEnumLabel(x),
                  }))}
                />
              </div>
              <div data-config-field="pilot.doctrine.formationPlacement">
                <div className="flex items-center justify-between gap-1.5 mb-1">
                  <Label className={`${fieldLabelCls} mb-0`}>Formation Placement</Label>
                  <ConfigHelpTrigger fieldKey="pilot.doctrine.formationPlacement" />
                </div>
                <TacticalSelect
                  accent="amber"
                  ariaLabel="Formation placement"
                  value={doctrineDraft.formationPlacement}
                  onValueChange={(val) =>
                    onChangeDraft({
                      ...doctrineDraft,
                      formationPlacement: val as PilotFormationPlacement,
                    })
                  }
                  options={PLACEMENT_OPTIONS.map((x) => ({
                    value: x,
                    label: formatEnumLabel(x),
                  }))}
                />
              </div>
              <TacticalSliderField
                fieldId="pilot.doctrine.spacingPx"
                helpKey="pilot.doctrine.spacingPx"
                label="Spacing"
                value={doctrineDraft.spacingPx}
                onChange={(spacingPx) => onChangeDraft({ ...doctrineDraft, spacingPx })}
                min={0}
                max={500}
                step={2}
                integer
                unit="PX"
                accent="cyan"
              />
            </>
          )}

          {activeLayer === 'tactical' && (
            <TacticalSliderField
              fieldId="pilot.doctrine.flankAngleDeg"
              helpKey="pilot.doctrine.flankAngleDeg"
              label="Flank Angle"
              value={doctrineDraft.flankAngleDeg}
              onChange={(flankAngleDeg) => onChangeDraft({ ...doctrineDraft, flankAngleDeg })}
              min={0}
              max={180}
              step={5}
              integer
              unit="DEG"
              accent="amber"
            />
          )}

          {(activeLayer === 'base_loop' || activeLayer === 'tactical') && (
            <>
              <TacticalSliderField
                fieldId="pilot.doctrine.disengageHpPct"
                helpKey="pilot.doctrine.disengageHpPct"
                label="Disengage HP %"
                value={doctrineDraft.disengageHpPct}
                onChange={(disengageHpPct) => onChangeDraft({ ...doctrineDraft, disengageHpPct })}
                min={0}
                max={1}
                step={0.05}
                accent="magenta"
              />
              <TacticalSliderField
                fieldId="pilot.doctrine.engagementRangeMult"
                helpKey="pilot.doctrine.engagementRangeMult"
                label="Engagement Range Multiplier"
                value={doctrineDraft.engagementRangeMult}
                onChange={(engagementRangeMult) =>
                  onChangeDraft({ ...doctrineDraft, engagementRangeMult })
                }
                min={0.05}
                max={3}
                step={0.05}
                unit="×"
                accent="cyan"
              />
            </>
          )}

          {/* Compatible Macros Multi-Select (Targeting & Tactical layers) */}
          {(activeLayer === 'targeting' || activeLayer === 'tactical') && (
            <div
              className="sm:col-span-2 rounded-md border border-slate-800 bg-slate-900/50 p-3 flex flex-col gap-2"
              data-config-field="pilot.doctrine.compatibleMacros"
            >
              <div className="flex items-center justify-between gap-1.5">
                <Label className={`${fieldLabelCls} mb-0`}>Compatible Macro Objectives</Label>
                <ConfigHelpTrigger fieldKey="pilot.doctrine.compatibleMacros" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MACRO_OBJECTIVES.map((macro) => {
                  const selected = (doctrineDraft.compatibleMacros ?? []).includes(macro);
                  return (
                    <button
                      key={macro}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const cur = doctrineDraft.compatibleMacros ?? [];
                        const next = selected
                          ? cur.filter((m) => m !== macro)
                          : [...cur, macro];
                        onChangeDraft({ ...doctrineDraft, compatibleMacros: next });
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-mono border transition cursor-pointer ${
                        selected
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200 font-semibold'
                          : 'bg-slate-950/75 border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                      }`}
                    >
                      {formatEnumLabel(macro)}
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] text-slate-400">
                Leave all unchecked to use default Macro Sovereignty rules.
              </span>
            </div>
          )}

          {/* Optional Maneuver Overrides (extraParams on Tactical & Base Loop layers) */}
          {(activeLayer === 'tactical' || activeLayer === 'base_loop') && (() => {
            const extra = (doctrineDraft.extraParams ?? {}) as Record<string, unknown>;
            const readExtra = (k: string): number => {
              const raw = extra[k];
              return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
            };
            const commitExtra = (k: string, val: number, minPos: number, maxPos: number) => {
              const nextExtra: Record<string, unknown> = { ...extra };
              if (!Number.isFinite(val) || val <= 0) {
                delete nextExtra[k];
              } else {
                nextExtra[k] = Math.max(minPos, Math.min(maxPos, val));
              }
              onChangeDraft({ ...doctrineDraft, extraParams: nextExtra });
            };
            return (
              <div className="sm:col-span-2 rounded-md border border-slate-800 bg-slate-900/50 p-3 flex flex-col gap-2.5">
                <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">
                  Optional Maneuver Overrides (0 = Use Ruleset Default)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div data-config-field="pilot.doctrine.extraParams.kiteFrac">
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <Label className={`${fieldLabelCls} mb-0`}>Kite Ratio Override</Label>
                      <ConfigHelpTrigger fieldKey="pilot.doctrine.extraParams.kiteFrac" />
                    </div>
                    <TacticalNumberInput
                      value={readExtra('kiteFrac')}
                      min={0}
                      max={0.95}
                      step={0.02}
                      fallback={0}
                      disabled={busy}
                      ariaLabel="Kite ratio override"
                      onCommit={(v) => commitExtra('kiteFrac', v, 0.05, 0.95)}
                    />
                  </div>
                  <div data-config-field="pilot.doctrine.extraParams.escortPeelRange">
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <Label className={`${fieldLabelCls} mb-0`}>Escort Peel Override</Label>
                      <ConfigHelpTrigger fieldKey="pilot.doctrine.extraParams.escortPeelRange" />
                    </div>
                    <TacticalNumberInput
                      value={readExtra('escortPeelRange')}
                      min={0}
                      max={2000}
                      step={25}
                      unit="px"
                      fallback={0}
                      disabled={busy}
                      ariaLabel="Escort peel range override"
                      onCommit={(v) => commitExtra('escortPeelRange', v, 50, 2000)}
                    />
                  </div>
                  <div data-config-field="pilot.doctrine.extraParams.escortOrbitRadius">
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <Label className={`${fieldLabelCls} mb-0`}>Escort Orbit Override</Label>
                      <ConfigHelpTrigger fieldKey="pilot.doctrine.extraParams.escortOrbitRadius" />
                    </div>
                    <TacticalNumberInput
                      value={readExtra('escortOrbitRadius')}
                      min={0}
                      max={800}
                      step={10}
                      unit="px"
                      fallback={0}
                      disabled={busy}
                      ariaLabel="Escort orbit radius override"
                      onCommit={(v) => commitExtra('escortOrbitRadius', v, 40, 800)}
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Squad-Local Behavioral Weights (Commander-driven in combat; Base Loop DB baseline when unled) */}
          <div className="sm:col-span-2 text-[10px] font-mono uppercase tracking-wider text-slate-400 pt-1 border-t border-slate-800/80">
            Squad-Local Behavioral Weights (Active on Commander / Base Loop Baseline)
          </div>
          <TacticalSliderField
            fieldId="pilot.doctrine.aggression"
            helpKey="pilot.doctrine.aggression"
            label="Aggression"
            value={doctrineDraft.aggression}
            onChange={(aggression) => onChangeDraft({ ...doctrineDraft, aggression })}
            min={0}
            max={1}
            step={0.05}
            accent="amber"
          />
          <TacticalSliderField
            fieldId="pilot.doctrine.caution"
            helpKey="pilot.doctrine.caution"
            label="Caution"
            value={doctrineDraft.caution}
            onChange={(caution) => onChangeDraft({ ...doctrineDraft, caution })}
            min={0}
            max={1}
            step={0.05}
            accent="cyan"
          />
          <TacticalSliderField
            fieldId="pilot.doctrine.cohesionWeight"
            helpKey="pilot.doctrine.cohesionWeight"
            label="Cohesion Weight"
            value={doctrineDraft.cohesionWeight}
            onChange={(cohesionWeight) => onChangeDraft({ ...doctrineDraft, cohesionWeight })}
            min={0}
            max={1}
            step={0.05}
            accent="emerald"
          />

          <div
            data-config-field="pilot.doctrine.isEnabled"
            className="sm:col-span-2 rounded-md border border-slate-800 bg-slate-900/55 p-3 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <Switch
                  checked={doctrineDraft.isEnabled}
                  onCheckedChange={(v) => onChangeDraft({ ...doctrineDraft, isEnabled: v })}
                />
                Enabled In Game
              </label>
              <ConfigHelpTrigger fieldKey="pilot.doctrine.isEnabled" />
            </div>
            {isProtectedCore && (
              <span className="text-[11px] font-mono text-amber-200/90">
                Core Echelon Doctrine (protected from deletion)
              </span>
            )}
          </div>

          {doctrineValidationError && (
            <div className="sm:col-span-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>{doctrineValidationError}</span>
            </div>
          )}

          <div className="sm:col-span-2 flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
            {doctrineDraft.doctrineId > 0 && !isProtectedCore ? (
              <DeckButton
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() =>
                  onRequestDelete({
                    kind: 'doctrine',
                    id: doctrineDraft.doctrineId,
                    name: doctrineDraft.displayName || doctrineDraft.slug,
                    slug: doctrineDraft.slug,
                  })
                }
              >
                <Trash2 className="size-3.5" />
                <span>Delete</span>
              </DeckButton>
            ) : (
              <div className="text-[11px] text-slate-400">
                {doctrineDraft.doctrineId > 0 && isProtectedCore
                  ? 'Protected core Echelon Base Loop / Unified Macro.'
                  : ''}
              </div>
            )}
            <Button
              type="button"
              size="sm"
              disabled={busy || Boolean(doctrineValidationError)}
              onClick={async () => {
                if (doctrineValidationError) {
                  onStatus({ kind: 'err', text: doctrineValidationError });
                  return;
                }
                onBusyChange(true);
                onStatus(null);
                try {
                  const payload = sanitizeDoctrineForBrainLayer(doctrineDraft);
                  const res = await saveAdminDoctrine(payload);
                  onCatalogUpdated(res.catalog);
                  const saved = res.catalog.doctrines.find(
                    (d) => d.doctrineId === res.doctrineId
                  );
                  onChangeDraft(
                    saved ? { ...saved } : { ...payload, doctrineId: res.doctrineId }
                  );
                  onStatus({ kind: 'ok', text: `Saved doctrine #${res.doctrineId}` });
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
              <Save className="size-3.5 mr-1.5" /> Save Doctrine
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
