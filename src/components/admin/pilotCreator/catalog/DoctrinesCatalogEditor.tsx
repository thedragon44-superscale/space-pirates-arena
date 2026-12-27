import React, { useMemo } from 'react';
import { AlertTriangle, Plus, Save, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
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
  FORMATION_SHAPES,
  MACRO_OBJECTIVES,
  MACRO_RESOURCE_TIER_OPTIONS,
  PLACEMENT_OPTIONS,
  TACTICAL_MANEUVERS,
  TARGET_PRIORITIES,
  type DoctrineFilterKey,
  type PendingConfirmDelete,
  type StatusBanner,
  emptyDoctrine,
  fieldLabelCls,
  formatEnumLabel,
  inputCls,
  isDegradedOfficerDefault,
  isPersonalOrOfficerDoctrine,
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
  const filteredCatalogDoctrines = useMemo(() => {
    if (doctrineFilter === 'all') return doctrines;
    if (doctrineFilter === 'degraded') return doctrines.filter(isDegradedOfficerDefault);
    if (doctrineFilter === 'drone') return doctrines.filter((d) => Boolean(d.isDroneFallback));
    if (doctrineFilter.startsWith('rank:')) {
      const rankOrd = parseInt(doctrineFilter.slice(5), 10);
      return doctrines.filter((d) => isPersonalOrOfficerDoctrine(d) && d.minRankOrder === rankOrd);
    }
    return doctrines;
  }, [doctrines, doctrineFilter]);

  const doctrineValidationError = useMemo(
    () => validateDoctrineDraft(doctrineDraft, doctrines),
    [doctrineDraft, doctrines]
  );

  const layerHasOtherEnsignDefault = useMemo(
    () =>
      doctrines.some(
        (d) =>
          d.isEnsignDefault &&
          d.brainLayer === doctrineDraft.brainLayer &&
          d.doctrineId !== doctrineDraft.doctrineId
      ),
    [doctrines, doctrineDraft.brainLayer, doctrineDraft.doctrineId]
  );

  const activeLayer = doctrineDraft.brainLayer;
  const showDroneFallbackFields = Boolean(doctrineDraft.isDroneFallback);

  return (
    <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-3">
      {/* Quick Filter Pills (100% DB-driven from spa_pilot_ranks + spa_catalog_doctrines) */}
      <div className="shrink-0 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChangeFilter('all')}
          className={`h-7 px-2.5 rounded-md text-xs font-mono border transition cursor-pointer ${
            doctrineFilter === 'all'
              ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
              : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-slate-500'
          }`}
        >
          All ({doctrineCounts.total})
        </button>
        {ranks.map((r) => {
          const key: DoctrineFilterKey = `rank:${r.rankOrder}`;
          const cnt = doctrineCounts.byRankOrder.get(r.rankOrder) ?? 0;
          return (
            <button
              key={r.rankSlug}
              type="button"
              onClick={() => onChangeFilter(key)}
              className={`h-7 px-2.5 rounded-md text-xs font-mono border transition cursor-pointer ${
                doctrineFilter === key
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                  : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-slate-500'
              }`}
            >
              {r.abbreviation} ({r.brainLayer}) · {cnt}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onChangeFilter('degraded')}
          className={`h-7 px-2.5 rounded-md text-xs font-mono border transition cursor-pointer ${
            doctrineFilter === 'degraded'
              ? 'bg-orange-500 text-slate-950 border-orange-400 font-semibold'
              : 'bg-slate-900/80 text-orange-200 border-orange-500/40 hover:border-orange-400'
          }`}
        >
          Degraded Defaults ({doctrineCounts.degraded})
        </button>
        <button
          type="button"
          onClick={() => onChangeFilter('drone')}
          className={`h-7 px-2.5 rounded-md text-xs font-mono border transition cursor-pointer ${
            doctrineFilter === 'drone'
              ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-semibold'
              : 'bg-slate-900/80 text-cyan-200 border-cyan-500/40 hover:border-cyan-400'
          }`}
        >
          Drone Fallbacks ({doctrineCounts.drone})
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => onChangeDraft(emptyDoctrine())}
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
                onClick={() => onChangeDraft({ ...d })}
                className={`p-3 rounded-md border text-left cursor-pointer transition ${
                  doctrineDraft.doctrineId === d.doctrineId
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                }`}
              >
                <div className="flex justify-between gap-2 items-start">
                  <span className="text-sm font-semibold text-slate-100">{d.displayName}</span>
                  <span className="text-xs font-mono text-amber-300 shrink-0">
                    {formatEnumLabel(d.brainLayer)} · R{d.minRankOrder}+
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  <span className="text-xs font-mono text-slate-400">{d.slug}</span>
                  {isDegradedOfficerDefault(d) && (
                    <Badge className="h-4 px-1.5 text-[10px] bg-orange-500/20 text-orange-200 border border-orange-500/40">
                      Degraded Default
                    </Badge>
                  )}
                  {d.isEnsignDefault && d.brainLayer === 'base_loop' && (
                    <Badge className="h-4 px-1.5 text-[10px] bg-sky-500/20 text-sky-200 border border-sky-500/40">
                      Default Base Loop
                    </Badge>
                  )}
                  {d.isDroneFallback && (
                    <Badge className="h-4 px-1.5 text-[10px] bg-cyan-500/20 text-cyan-200 border border-cyan-500/40">
                      Drone Fallback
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
                No doctrines match this filter.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 h-full min-h-0 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/75 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
          <div>
            <Label className={fieldLabelCls}>Slug</Label>
            <Input
              value={doctrineDraft.slug}
              onChange={(e) => onChangeDraft({ ...doctrineDraft, slug: e.target.value })}
              className={monoInputCls}
            />
          </div>
          <div>
            <Label className={fieldLabelCls}>Display Name</Label>
            <Input
              value={doctrineDraft.displayName}
              onChange={(e) => onChangeDraft({ ...doctrineDraft, displayName: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2">
            <Label className={fieldLabelCls}>Description</Label>
            <Textarea
              rows={2}
              value={doctrineDraft.description}
              onChange={(e) => onChangeDraft({ ...doctrineDraft, description: e.target.value })}
              placeholder="Concise operational summary of this AI doctrine..."
              className="w-full rounded-md bg-slate-950/90 border border-slate-700/90 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/40"
            />
          </div>
          <div>
            <Label className={fieldLabelCls}>Brain Layer</Label>
            <TacticalSelect
              accent="amber"
              ariaLabel="Doctrine brain layer"
              value={doctrineDraft.brainLayer}
              onValueChange={(val) =>
                onChangeDraft(
                  sanitizeDoctrineForBrainLayer({
                    ...doctrineDraft,
                    brainLayer: val as PilotBrainLayer,
                  })
                )
              }
              options={BRAIN_LAYERS.map((l) => ({
                value: l,
                label: formatEnumLabel(l),
              }))}
            />
          </div>
          <div>
            <Label className={fieldLabelCls}>Min Rank Order (1..6)</Label>
            <TacticalNumberInput
              value={doctrineDraft.minRankOrder}
              min={1}
              max={6}
              integer
              fallback={1}
              disabled={busy || doctrineDraft.isEnsignDefault}
              ariaLabel="Doctrine min rank order"
              onCommit={(minRankOrder) => onChangeDraft({ ...doctrineDraft, minRankOrder })}
            />
          </div>

          {/* Layer-Scoped Controls (strictly filtered to the selected brainLayer) */}
          {(activeLayer === 'targeting' || showDroneFallbackFields) && (
            <div>
              <Label className={fieldLabelCls}>Target Priority</Label>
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

          {(activeLayer === 'tactical' || showDroneFallbackFields) && (
            <div>
              <Label className={fieldLabelCls}>Tactical Maneuver</Label>
              <TacticalSelect
                accent="amber"
                ariaLabel="Tactical maneuver"
                value={doctrineDraft.tacticalManeuver}
                onValueChange={(val) => onChangeDraft({ ...doctrineDraft, tacticalManeuver: val })}
                options={TACTICAL_MANEUVERS.map((x) => ({
                  value: x,
                  label: formatEnumLabel(x),
                }))}
              />
            </div>
          )}

          {(activeLayer === 'macro' || showDroneFallbackFields) && (
            <>
              <div>
                <Label className={fieldLabelCls}>Macro Objective</Label>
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
              {doctrineDraft.macroObjective === 'gatekeep_resource_node' && (
                <div>
                  <Label className={fieldLabelCls}>Resource Tier Filter</Label>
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
            <div>
              <Label className={fieldLabelCls}>Formation Shape</Label>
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
          )}

          {(activeLayer === 'formation' || showDroneFallbackFields) && (
            <>
              <div>
                <Label className={fieldLabelCls}>Formation Placement</Label>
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

          {(activeLayer === 'tactical' || showDroneFallbackFields) && (
            <TacticalSliderField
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

          {(activeLayer === 'base_loop' ||
            activeLayer === 'tactical' ||
            showDroneFallbackFields) && (
            <>
              <TacticalSliderField
                label="Disengage HP %"
                value={doctrineDraft.disengageHpPct}
                onChange={(disengageHpPct) => onChangeDraft({ ...doctrineDraft, disengageHpPct })}
                min={0}
                max={1}
                step={0.05}
                accent="magenta"
              />
              <TacticalSliderField
                label="Engagement Range Mult"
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

          {/* Shared Behavioral Blend Weights (blended across active layers in 60Hz brain) */}
          <TacticalSliderField
            label="Aggression"
            value={doctrineDraft.aggression}
            onChange={(aggression) => onChangeDraft({ ...doctrineDraft, aggression })}
            min={0}
            max={1}
            step={0.05}
            accent="amber"
          />
          <TacticalSliderField
            label="Caution"
            value={doctrineDraft.caution}
            onChange={(caution) => onChangeDraft({ ...doctrineDraft, caution })}
            min={0}
            max={1}
            step={0.05}
            accent="cyan"
          />
          <TacticalSliderField
            label="Cohesion Weight"
            value={doctrineDraft.cohesionWeight}
            onChange={(cohesionWeight) => onChangeDraft({ ...doctrineDraft, cohesionWeight })}
            min={0}
            max={1}
            step={0.05}
            accent="emerald"
          />

          {/* Guarded System Flags */}
          <div className="sm:col-span-2 rounded-md border border-slate-800 bg-slate-900/55 p-3 flex flex-wrap items-center gap-5">
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <Switch
                checked={doctrineDraft.isEnabled}
                onCheckedChange={(v) => onChangeDraft({ ...doctrineDraft, isEnabled: v })}
              />
              Enabled
            </label>
            <label
              className={`flex items-center gap-2 text-xs ${
                Boolean(doctrineDraft.isDroneFallback) ||
                (!doctrineDraft.isEnsignDefault && layerHasOtherEnsignDefault)
                  ? 'text-slate-500 cursor-not-allowed'
                  : 'text-orange-200 cursor-pointer'
              }`}
              title={
                !doctrineDraft.isEnsignDefault && layerHasOtherEnsignDefault
                  ? `Brain layer "${doctrineDraft.brainLayer}" already has an Ensign Default`
                  : 'System fallback doctrine (unique per brain layer, minRankOrder=1)'
              }
            >
              <Switch
                checked={doctrineDraft.isEnsignDefault}
                disabled={
                  Boolean(doctrineDraft.isDroneFallback) ||
                  (!doctrineDraft.isEnsignDefault && layerHasOtherEnsignDefault)
                }
                onCheckedChange={(v) =>
                  onChangeDraft({
                    ...doctrineDraft,
                    isEnsignDefault: v,
                    minRankOrder: v ? 1 : doctrineDraft.minRankOrder,
                  })
                }
              />
              Ensign Default
            </label>
            <label
              className={`flex items-center gap-2 text-xs ${
                doctrineDraft.isEnsignDefault
                  ? 'text-slate-500 cursor-not-allowed'
                  : 'text-cyan-200 cursor-pointer'
              }`}
              title="Class-locked fallback hidden from pilot loadout pickers"
            >
              <Switch
                checked={Boolean(doctrineDraft.isDroneFallback)}
                disabled={doctrineDraft.isEnsignDefault}
                onCheckedChange={(v) =>
                  onChangeDraft({
                    ...doctrineDraft,
                    isDroneFallback: v,
                    minRankOrder: v ? 1 : doctrineDraft.minRankOrder,
                  })
                }
              />
              Drone Fallback
            </label>
          </div>

          {doctrineValidationError && (
            <div className="sm:col-span-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>{doctrineValidationError}</span>
            </div>
          )}

          <div className="sm:col-span-2 flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
            {doctrineDraft.doctrineId > 0 &&
            !doctrineDraft.isEnsignDefault &&
            !doctrineDraft.isDroneFallback ? (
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
                {doctrineDraft.doctrineId > 0 &&
                  (doctrineDraft.isEnsignDefault
                    ? 'Protected: Ensign Default fallback cannot be deleted.'
                    : doctrineDraft.isDroneFallback
                    ? 'Protected: Class-locked Drone Fallback cannot be deleted.'
                    : '')}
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
