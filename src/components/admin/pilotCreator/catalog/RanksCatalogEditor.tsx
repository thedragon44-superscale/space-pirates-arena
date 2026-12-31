import React, { useMemo } from 'react';
import { AlertTriangle, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ConfigHelpTrigger } from '@/components/common/VariableInfoModal';
import { TacticalNumberInput, TacticalSelect } from '@/components/admin/ui';
import {
  type PilotAdminCatalogResponse,
  type PilotBrainLayer,
  type PilotCommandScope,
  type PilotRank,
  saveAdminPilotRank,
} from '../../../../services/pilotAdminService';
import { RANK_SYMBOL_OPTIONS, RankSymbolIcon } from '../../../common/RankSymbolIcon';
import { ColorSwatchPicker } from '../../../common/color/ColorSwatchPicker';
import {
  BRAIN_LAYERS,
  COMMAND_SCOPES,
  type DoctrineFilterKey,
  type StatusBanner,
  fieldLabelCls,
  formatCommandScopeLabel,
  formatDoctrineCategoryLabel,
  formatEnumLabel,
  inputCls,
  monoInputCls,
  validateRankDraft,
} from '../pilotCreatorUtils';

export interface DoctrineCounts {
  total: number;
  byLayer: Record<PilotBrainLayer, number>;
}

function describeRankEchelonRole(r: PilotRank): string {
  if (r.isFlagshipOnly || r.commandScope === 'flagship') {
    return 'Dedicated Flagship Slot · Fleet Cosmetic Override · No AI Doctrines';
  }
  switch (r.commandScope) {
    case 'fleet':
      return 'AI Fleet Commander (1/Fleet) · Command Ship + Aux · Own-Squad Macro Objective · Projects Fleet Perks to Commander-Led Squads';
    case 'battalion':
      return 'Battalion Officer (1/Bn · 2/Fleet) · Battalion Perks (Piloted Only) · Fallback Targeting, Formation & Approach Tactic (No Macro)';
    case 'squad':
      return 'Squad Commander (1/Sq · 4/Bn · 8/Fleet) · Macro Objective + Targeting, Formation & Approach Tactic + Behavioral Weights · Required for Fleet Perks';
    case 'squad_fallback':
      return 'Dormant Tactical XO (Unlimited) · Random Living LT Supplies Fallback Targeting, Formation & Approach Tactic (No Macro)';
    case 'self':
    default:
      return 'Personal Combat Loop (Unlimited) · Carries Active Skills & Receives Battalion / Fleet Perks';
  }
}

export interface RanksCatalogEditorProps {
  ranks: PilotRank[];
  rankDraft: PilotRank | null;
  doctrineCounts: DoctrineCounts;
  busy: boolean;
  onSelectRank: (rank: PilotRank) => void;
  onChangeRankDraft: (next: PilotRank) => void;
  onJumpToDoctrines: (filter: DoctrineFilterKey) => void;
  onBusyChange: (busy: boolean) => void;
  onCatalogUpdated: (next: PilotAdminCatalogResponse) => void;
  onStatus: (msg: StatusBanner | null) => void;
}

export const RanksCatalogEditor: React.FC<RanksCatalogEditorProps> = ({
  ranks,
  rankDraft,
  doctrineCounts,
  busy,
  onSelectRank,
  onChangeRankDraft,
  onJumpToDoctrines,
  onBusyChange,
  onCatalogUpdated,
  onStatus,
}) => {
  const rankValidationError = useMemo(
    () => (rankDraft ? validateRankDraft(rankDraft) : null),
    [rankDraft]
  );

  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 h-full min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
        {ranks.map((r) => {
          const allowedLayers = r.allowedDoctrineLayers ?? [];
          return (
            <div
              key={r.rankSlug}
              role="button"
              tabIndex={busy ? -1 : 0}
              aria-disabled={busy}
              onClick={() => {
                if (!busy) onSelectRank({ ...r });
              }}
              onKeyDown={(e) => {
                if (busy) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectRank({ ...r });
                }
              }}
              className={`p-3 rounded-lg border text-left transition cursor-pointer flex items-center gap-3 ${
                rankDraft?.rankSlug === r.rankSlug
                  ? 'border-amber-400 bg-amber-500/15'
                  : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
              }`}
            >
              <div
                className="size-10 rounded-full border-2 flex items-center justify-center shrink-0 bg-slate-950"
                style={{ borderColor: r.accentColor || '#64748b' }}
              >
                <RankSymbolIcon
                  symbolKey={r.symbolKey}
                  rankSlug={r.rankSlug}
                  primaryColor={r.accentColor || undefined}
                  secondaryColor={r.accentColorSecondary || undefined}
                  size={24}
                  variant="medallion"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-100 truncate">
                    {r.rankOrder}. {r.displayName} ({r.abbreviation})
                  </span>
                  <span className="text-xs font-mono text-amber-300 shrink-0">
                    {formatCommandScopeLabel(r)}
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-0.5 font-mono whitespace-normal break-words leading-snug">
                  Squad {r.maxPerSquad === 0 ? '∞' : r.maxPerSquad} · Battalion{' '}
                  {r.maxPerBattalion == null || r.maxPerBattalion === 0 ? '∞' : r.maxPerBattalion} ·
                  Fleet {r.maxPerFleet == null || r.maxPerFleet === 0 ? '∞' : r.maxPerFleet}
                  {r.isFlagshipOnly ? ' · Flagship Slot' : r.canPilotCommandShip ? ' · Command Ship' : ''}
                </div>
                <div className="text-[10.5px] text-slate-400/90 mt-1 leading-snug">
                  {describeRankEchelonRole(r)}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {allowedLayers.length > 0 ? (
                    allowedLayers.map((layer) => (
                      <button
                        key={layer}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToDoctrines(layer);
                        }}
                        className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-mono font-medium bg-amber-500/15 text-amber-200 border border-amber-500/35 hover:bg-amber-500/25 transition cursor-pointer"
                        title={`View ${formatDoctrineCategoryLabel(layer)} doctrines in Catalog`}
                      >
                        {formatDoctrineCategoryLabel(layer)} ({doctrineCounts.byLayer[layer] ?? 0})
                      </button>
                    ))
                  ) : (
                    <span className="inline-flex items-center rounded px-2 py-0.5 text-[10.5px] font-mono bg-purple-500/15 text-purple-200 border border-purple-500/35">
                      Flagship-Only · 3 Perks · No AI Doctrines
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        <div className="text-[11px] font-mono text-slate-400 px-1 pt-1 flex items-center justify-between">
          <span>Active echelon doctrines: {doctrineCounts.total}</span>
          <button
            type="button"
            onClick={() => onJumpToDoctrines('all')}
            className="text-amber-300 hover:text-amber-200 underline cursor-pointer"
          >
            View all →
          </button>
        </div>
      </div>

      {rankDraft && (
        <div className="lg:col-span-7 h-full min-h-0 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/75 p-5 flex flex-col gap-4">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
            <div
              className="size-12 rounded-full border-2 flex items-center justify-center shrink-0 bg-slate-950"
              style={{ borderColor: rankDraft.accentColor || '#64748b' }}
            >
              <RankSymbolIcon
                symbolKey={rankDraft.symbolKey}
                rankSlug={rankDraft.rankSlug}
                primaryColor={rankDraft.accentColor || undefined}
                secondaryColor={rankDraft.accentColorSecondary || undefined}
                size={30}
                variant="medallion"
              />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-100">
                {rankDraft.displayName} ({rankDraft.rankSlug})
              </div>
              <div className="text-xs text-slate-400">
                Configure global SVG rank insignia, metallic card colors, and roster caps
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div data-config-field="pilot.rank.displayName">
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <Label className={`${fieldLabelCls} mb-0`}>Display Name</Label>
                <ConfigHelpTrigger fieldKey="pilot.rank.displayName" />
              </div>
              <Input
                value={rankDraft.displayName}
                onChange={(e) => onChangeRankDraft({ ...rankDraft, displayName: e.target.value })}
                className={inputCls}
              />
            </div>
            <div data-config-field="pilot.rank.symbolKey">
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <Label className={`${fieldLabelCls} mb-0`}>Rank Symbol SVG</Label>
                <ConfigHelpTrigger fieldKey="pilot.rank.symbolKey" />
              </div>
              <TacticalSelect
                accent="amber"
                ariaLabel="Rank symbol SVG"
                value={rankDraft.symbolKey || '__default__'}
                onValueChange={(val) =>
                  onChangeRankDraft({
                    ...rankDraft,
                    symbolKey: val === '__default__' ? '' : val,
                  })
                }
                options={[
                  { value: '__default__', label: 'Default / Fallback' },
                  ...RANK_SYMBOL_OPTIONS.map((opt) => ({
                    value: opt.key,
                    label: opt.label,
                    metaRight: opt.key,
                  })),
                ]}
              />
            </div>

            {/* Metallic Rank Colors via Color Creator */}
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-md border border-slate-800 bg-slate-900/60 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-200">Primary Metallic Color</div>
                  <div className="text-[11px] text-slate-400">
                    Card frame highlight &amp; rank SVG top
                  </div>
                </div>
                <ColorSwatchPicker
                  value={rankDraft.accentColor || '#94a3b8'}
                  onChange={(hex) => onChangeRankDraft({ ...rankDraft, accentColor: hex })}
                  title={`${rankDraft.displayName} Primary Color`}
                  showHexLabel
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Secondary Metallic Color
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Gradient shadow / dual-tone trim
                  </div>
                </div>
                <ColorSwatchPicker
                  value={rankDraft.accentColorSecondary || '#64748b'}
                  onChange={(hex) =>
                    onChangeRankDraft({ ...rankDraft, accentColorSecondary: hex })
                  }
                  title={`${rankDraft.displayName} Secondary Color`}
                  showHexLabel
                />
              </div>
            </div>

            <div data-config-field="pilot.rank.commandScope">
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <Label className={`${fieldLabelCls} mb-0`}>Command Scope</Label>
                <ConfigHelpTrigger fieldKey="pilot.rank.commandScope" />
              </div>
              <TacticalSelect
                accent="amber"
                ariaLabel="Command scope"
                value={rankDraft.commandScope || 'self'}
                onValueChange={(val) =>
                  onChangeRankDraft({
                    ...rankDraft,
                    commandScope: val as PilotCommandScope,
                  })
                }
                options={COMMAND_SCOPES.map((s) => ({
                  value: s,
                  label: formatEnumLabel(s),
                }))}
              />
            </div>

            <div data-config-field="pilot.rank.maxPerSquad">
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <Label className={`${fieldLabelCls} mb-0`}>Max / Squad (0 = ∞)</Label>
                <ConfigHelpTrigger fieldKey="pilot.rank.maxPerSquad" />
              </div>
              <TacticalNumberInput
                value={rankDraft.maxPerSquad}
                min={0}
                max={5}
                integer
                fallback={0}
                disabled={busy}
                ariaLabel="Max per squad"
                onCommit={(maxPerSquad) => onChangeRankDraft({ ...rankDraft, maxPerSquad })}
              />
            </div>

            <div className="sm:col-span-2" data-config-field="pilot.rank.allowedDoctrineLayers">
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <Label className={`${fieldLabelCls} mb-0`}>Allowed Doctrine Categories</Label>
                <ConfigHelpTrigger fieldKey="pilot.rank.allowedDoctrineLayers" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BRAIN_LAYERS.map((layer: PilotBrainLayer) => {
                  const cur = rankDraft.allowedDoctrineLayers ?? [];
                  const active = cur.includes(layer);
                  return (
                    <button
                      key={layer}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const next = active
                          ? cur.filter((x) => x !== layer)
                          : [...cur, layer];
                        onChangeRankDraft({
                          ...rankDraft,
                          allowedDoctrineLayers: next,
                        });
                      }}
                      className={`h-7 px-2.5 rounded border text-xs font-mono transition cursor-pointer ${
                        active
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                          : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:border-slate-500'
                      }`}
                    >
                      {formatDoctrineCategoryLabel(layer)}
                    </button>
                  );
                })}
                {(rankDraft.allowedDoctrineLayers ?? []).length === 0 && (
                  <span className="text-[11px] font-mono text-slate-500 self-center ml-1">
                    No AI doctrines (player-controlled)
                  </span>
                )}
              </div>
            </div>
            <div data-config-field="pilot.rank.maxPerBattalion">
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <Label className={`${fieldLabelCls} mb-0`}>Max / Battalion (blank = ∞)</Label>
                <ConfigHelpTrigger fieldKey="pilot.rank.maxPerBattalion" />
              </div>
              <Input
                type="text"
                inputMode="numeric"
                placeholder="∞"
                disabled={busy}
                value={rankDraft.maxPerBattalion ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  if (raw === '') {
                    onChangeRankDraft({ ...rankDraft, maxPerBattalion: null });
                  } else if (/^\d+$/.test(raw)) {
                    onChangeRankDraft({ ...rankDraft, maxPerBattalion: parseInt(raw, 10) });
                  }
                }}
                className={monoInputCls}
              />
            </div>
            <div data-config-field="pilot.rank.maxPerFleet">
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <Label className={`${fieldLabelCls} mb-0`}>Max / Fleet (blank = ∞)</Label>
                <ConfigHelpTrigger fieldKey="pilot.rank.maxPerFleet" />
              </div>
              <Input
                type="text"
                inputMode="numeric"
                placeholder="∞"
                disabled={busy}
                value={rankDraft.maxPerFleet ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  if (raw === '') {
                    onChangeRankDraft({ ...rankDraft, maxPerFleet: null });
                  } else if (/^\d+$/.test(raw)) {
                    onChangeRankDraft({ ...rankDraft, maxPerFleet: parseInt(raw, 10) });
                  }
                }}
                className={monoInputCls}
              />
            </div>
            <div className="sm:col-span-2 flex flex-wrap gap-5 items-center">
              <div data-config-field="pilot.rank.canPilotCommandShip" className="flex items-center gap-1.5">
                <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                  <Switch
                    checked={rankDraft.canPilotCommandShip}
                    onCheckedChange={(v) =>
                      onChangeRankDraft({ ...rankDraft, canPilotCommandShip: v })
                    }
                  />
                  Can Pilot Command Ship
                </label>
                <ConfigHelpTrigger fieldKey="pilot.rank.canPilotCommandShip" />
              </div>
              <div data-config-field="pilot.rank.isAdmiralTier" className="flex items-center gap-1.5">
                <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                  <Switch
                    checked={rankDraft.isAdmiralTier}
                    onCheckedChange={(v) =>
                      onChangeRankDraft({ ...rankDraft, isAdmiralTier: v })
                    }
                  />
                  Admiral Tier (Fleet Chain of Command)
                </label>
                <ConfigHelpTrigger fieldKey="pilot.rank.isAdmiralTier" />
              </div>
              <div data-config-field="pilot.rank.isFlagshipOnly" className="flex items-center gap-1.5">
                <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                  <Switch
                    checked={Boolean(rankDraft.isFlagshipOnly)}
                    onCheckedChange={(v) =>
                      onChangeRankDraft({ ...rankDraft, isFlagshipOnly: v })
                    }
                  />
                  Flagship-Only (Dedicated Slot)
                </label>
                <ConfigHelpTrigger fieldKey="pilot.rank.isFlagshipOnly" />
              </div>
              <div data-config-field="pilot.rank.canEvolveInto" className="flex items-center gap-1.5">
                <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                  <Switch
                    checked={rankDraft.canEvolveInto}
                    onCheckedChange={(v) => onChangeRankDraft({ ...rankDraft, canEvolveInto: v })}
                  />
                  Can Evolve Into
                </label>
                <ConfigHelpTrigger fieldKey="pilot.rank.canEvolveInto" />
              </div>
            </div>
          </div>

          {rankValidationError && (
            <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>{rankValidationError}</span>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-slate-800">
            <Button
              type="button"
              size="sm"
              disabled={busy || Boolean(rankValidationError)}
              onClick={async () => {
                if (rankValidationError) {
                  onStatus({ kind: 'err', text: rankValidationError });
                  return;
                }
                onBusyChange(true);
                onStatus(null);
                try {
                  const res = await saveAdminPilotRank(rankDraft);
                  onCatalogUpdated(res.catalog);
                  const updated = res.catalog.ranks.find(
                    (r) => r.rankSlug === rankDraft.rankSlug
                  );
                  if (updated) onChangeRankDraft({ ...updated });
                  onStatus({ kind: 'ok', text: `Saved rank ${rankDraft.displayName}` });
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
              <Save className="size-3.5 mr-1.5" />
              Save Rank Config
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
