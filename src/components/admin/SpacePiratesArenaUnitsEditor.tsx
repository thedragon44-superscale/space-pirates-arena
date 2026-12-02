// src/components/casino/admin/SpacePiratesArenaUnitsEditor.tsx
// Compact accordion editor for Space Pirate's Arena units (spa_unit_configs).
import React, { useMemo, useState } from 'react';
import {
  SPUnitTemplateSummary,
  SPAUnitConfig,
  SPA_AI_BEHAVIORS,
  adminDeleteSPAUnit,
  adminSaveSPAUnit,
  formatSPAAIBehaviorLabel,
} from '../../services/spaService';
import { GlassSelect, GlassSelectOption } from '../common/GlassSelect';
import { IconChevronDown, IconPlus, IconTrash } from '../common/TacticalIcons';
import {
  formatUnitClassName,
  getUnitSpriteUrl,
} from '../../utils/unitFormatting';

export interface SpacePiratesArenaUnitsEditorProps {
  units: Record<string, SPAUnitConfig>;
  unitTemplates: Record<string, SPUnitTemplateSummary>;
  onConfigChanged: () => Promise<void>;
}

const PROJ_TYPE_OPTIONS: GlassSelectOption[] = [
  { value: 'laser', label: 'Laser', dotColor: '#38bdf8' },
  { value: 'rotary', label: 'Rotary', dotColor: '#fbbf24' },
  { value: 'ion', label: 'Ion', dotColor: '#22d3ee' },
  { value: 'railgun', label: 'Railgun', dotColor: '#a78bfa' },
  { value: 'torpedo', label: 'Torpedo', dotColor: '#fb923c' },
  { value: 'cryo', label: 'Cryo AoE', dotColor: '#67e8f9' },
  { value: 'none', label: 'None', dotColor: '#64748b' },
];

export const SpacePiratesArenaUnitsEditor: React.FC<SpacePiratesArenaUnitsEditorProps> = ({
  units,
  unitTemplates,
  onConfigChanged,
}) => {
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, SPAUnitConfig>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const unitList = useMemo(() => {
    return Object.values(units).sort((a, b) => {
      if (a.isBase !== b.isBase) return a.isBase ? 1 : -1;
      if (a.weightClass !== b.weightClass) return a.weightClass - b.weightClass;
      if (a.resourceCost !== b.resourceCost) return a.resourceCost - b.resourceCost;
      return a.unitClass.localeCompare(b.unitClass);
    });
  }, [units]);

  const templateOptions = useMemo<GlassSelectOption[]>(() => {
    return Object.keys(unitTemplates)
      .sort()
      .map((key) => {
        const tmpl = unitTemplates[key];
        const exists = Boolean(units[key]);
        return {
          value: key,
          label: formatUnitClassName(key),
          badge: tmpl?.weightClass ? `${tmpl.weightClass}W` : undefined,
          meta: exists ? 'Added' : undefined,
        };
      });
  }, [unitTemplates, units]);

  const activeTemplateKey = selectedTemplate || templateOptions[0]?.value || '';

  const aiBehaviorOptions = useMemo<GlassSelectOption[]>(
    () =>
      SPA_AI_BEHAVIORS.map((b) => ({
        value: b.value,
        label: b.label,
      })),
    []
  );

  const getDraft = (u: SPAUnitConfig): SPAUnitConfig => drafts[u.unitClass] || u;

  const patchDraft = (u: SPAUnitConfig, patch: Partial<SPAUnitConfig>) => {
    const cur = getDraft(u);
    setDrafts((prev) => ({
      ...prev,
      [u.unitClass]: { ...cur, ...patch },
    }));
    setStatusMsg(null);
  };

  const handleAddUnit = async () => {
    if (!activeTemplateKey) return;
    if (units[activeTemplateKey]) {
      setExpandedKey(activeTemplateKey);
      setStatusMsg(`"${formatUnitClassName(activeTemplateKey)}" is already in the Arena roster.`);
      return;
    }

    const tmpl = unitTemplates[activeTemplateKey];
    const weight = Math.max(1, Math.min(5, Math.round(tmpl?.weightClass || 2)));
    const isHarvester =
      activeTemplateKey === 'mining_barge' ||
      activeTemplateKey === 'plasma_skimmer' ||
      activeTemplateKey === 'grav_extractor';
    const isRepair = activeTemplateKey === 'aegis_repair';
    const isCryo = activeTemplateKey === 'cryo_flak';

    const rawTurn = tmpl?.turnRate || 0.1;
    const turnRate = Number((rawTurn > 0.8 ? rawTurn / 60 : rawTurn).toFixed(3));
    const speed = Number(Math.min(4.5, Math.max(1.0, (tmpl?.speed || 1.5) * 1.6)).toFixed(2));
    const projRange = isHarvester
      ? 0
      : Math.min(900, Math.max(320, Math.round(tmpl?.projectileRange || 420)));
    const optRange = isHarvester
      ? 0
      : Math.min(
          Math.round(projRange * 0.88),
          Math.round(
            tmpl?.optimalRange && tmpl.optimalRange > 0 ? tmpl.optimalRange : projRange * 0.68
          )
        );

    const newUnit: SPAUnitConfig = {
      unitClass: activeTemplateKey,
      displayName: formatUnitClassName(activeTemplateKey),
      roleTag: isHarvester ? 'Harvester' : isRepair ? 'Field Support' : 'Combat',
      weightClass: weight,
      resourceCost: weight * 50,
      isBase: false,
      unifiedVitals: false,
      isHarvester,
      isCommandShip: activeTemplateKey === 'battalion_command_ship' || activeTemplateKey === 'flagship',
      cargoCapacity: isHarvester ? 240 : 0,
      harvestRatePerSec: isHarvester ? 35 : 0,
      aiBehavior: isHarvester
        ? 'harvester_gather_return'
        : isRepair
        ? 'aegis_repair'
        : isCryo
        ? 'cryo_support'
        : 'skirmish_seek',
      projType: isHarvester ? 'none' : isCryo ? 'cryo' : 'laser',
      canFire: !isHarvester,
      shieldBase: Math.round(tmpl?.shieldBase || weight * 75),
      hullBase: Math.round(tmpl?.hullBase || weight * 80),
      speed,
      turnRate,
      damagePerShot: isHarvester ? 0 : Math.max(12, Math.round((tmpl?.dps || 25) * 0.8)),
      maxCooldown: isHarvester ? 60 : Math.max(8, Math.round(tmpl?.maxCooldown || 14)),
      projectileSpeed: isHarvester ? 0 : Math.min(32, Math.max(12, Math.round(tmpl?.projectileSpeed || 20))),
      projectileRange: projRange,
      optimalRange: optRange,
      maxAmmo: -1,
      cryoRadius: isCryo ? 90 : 0,
      cryoDurationSeconds: isCryo ? 5.5 : 0,
      cryoSlowFactor: isCryo ? 0.45 : 0,
      rallyAuraRadius: isRepair ? 210 : 0,
      isEnabled: true,
    };

    setBusyKey('add');
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminSaveSPAUnit(newUnit);
      await onConfigChanged();
      setExpandedKey(activeTemplateKey);
      setStatusMsg(`Added ${newUnit.displayName} (applies to new rooms).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add Arena unit');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleAvailable = async (u: SPAUnitConfig, nextEnabled: boolean) => {
    setBusyKey(u.unitClass);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const cur = getDraft(u);
      await adminSaveSPAUnit({ ...cur, isEnabled: nextEnabled });
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      });
      await onConfigChanged();
      setStatusMsg(
        `${u.displayName || formatUnitClassName(u.unitClass)} ${
          nextEnabled ? 'enabled' : 'disabled'
        } (new rooms).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle unit');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveUnit = async (u: SPAUnitConfig) => {
    const cur = getDraft(u);
    setBusyKey(u.unitClass);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminSaveSPAUnit(cur);
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      });
      await onConfigChanged();
      setStatusMsg(`Saved ${cur.displayName || formatUnitClassName(cur.unitClass)} (new rooms).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save unit');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteUnit = async (u: SPAUnitConfig, e: React.MouseEvent) => {
    e.stopPropagation();
    if (u.isBase) return;
    setBusyKey(u.unitClass);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminDeleteSPAUnit(u.unitClass);
      setExpandedKey((prev) => (prev === u.unitClass ? null : prev));
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      });
      await onConfigChanged();
      setStatusMsg(`Removed ${u.displayName || formatUnitClassName(u.unitClass)}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove unit');
    } finally {
      setBusyKey(null);
    }
  };

  const numCls =
    'px-1.5 py-0.5 h-7 rounded-md bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-slate-100 font-mono text-[11px]';

  return (
    <div className="flex flex-col gap-2">
      {/* Add Hull Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-white/[0.08]">
        <GlassSelect
          value={activeTemplateKey}
          options={templateOptions}
          onChange={setSelectedTemplate}
          placeholder="Select hull..."
          accent="cyan"
          size="sm"
          className="w-52"
        />

        <button
          type="button"
          disabled={!activeTemplateKey || busyKey === 'add'}
          onClick={handleAddUnit}
          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer transition shrink-0"
        >
          <IconPlus size={11} />
          <span>{busyKey === 'add' ? 'Adding...' : 'Add Hull'}</span>
        </button>

        <span className="text-[10px] font-mono text-slate-500 ml-auto">
          Isolated spa_unit_configs · Individual deployments follow AI behavior
        </span>
      </div>

      {errorMsg && <div className="text-[10px] font-mono text-rose-300">{errorMsg}</div>}
      {!errorMsg && statusMsg && (
        <div className="text-[10px] font-mono text-emerald-300">{statusMsg}</div>
      )}

      {/* Compact Accordion Roster */}
      <div className="flex flex-col gap-1.5">
        {unitList.length === 0 ? (
          <div className="py-6 text-center text-xs font-mono text-slate-500">
            No Arena units configured.
          </div>
        ) : (
          unitList.map((u) => {
            const isExpanded = expandedKey === u.unitClass;
            const isBusy = busyKey === u.unitClass;
            const draft = getDraft(u);
            const isDirty = Boolean(drafts[u.unitClass]);
            const sprite = getUnitSpriteUrl(u.unitClass);
            const aiMeta = SPA_AI_BEHAVIORS.find((b) => b.value === draft.aiBehavior);

            return (
              <div
                key={u.unitClass}
                className={`rounded-lg border transition ${
                  !u.isEnabled
                    ? 'bg-[#040814]/55 border-white/[0.05] opacity-65'
                    : isExpanded
                    ? 'bg-white/[0.045] border-cyan-400/40'
                    : 'bg-white/[0.02] border-white/[0.07] hover:border-white/[0.16]'
                }`}
              >
                {/* Row Header */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setExpandedKey(isExpanded ? null : u.unitClass)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedKey(isExpanded ? null : u.unitClass);
                    }
                  }}
                  className="px-2.5 py-1.5 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <IconChevronDown
                      size={11}
                      className={`text-slate-400 shrink-0 transition-transform duration-150 ${
                        isExpanded ? 'rotate-180 text-cyan-300' : '-rotate-90'
                      }`}
                    />
                    {sprite && (
                      <img
                        src={sprite}
                        alt={u.displayName}
                        className="w-5 h-5 object-contain shrink-0"
                      />
                    )}
                    <span className="font-semibold text-xs text-slate-100 truncate">
                      {u.displayName || formatUnitClassName(u.unitClass)}
                    </span>
                    <span className="px-1 rounded bg-white/[0.05] border border-white/10 text-[9px] font-mono text-slate-300 shrink-0">
                      {u.weightClass}W
                    </span>
                    {u.isBase && (
                      <span className="px-1.5 rounded border bg-amber-500/15 border-amber-400/45 text-amber-300 text-[9px] font-mono font-bold uppercase shrink-0">
                        Base
                      </span>
                    )}
                    {u.isHarvester && (
                      <span className="px-1.5 rounded border bg-emerald-500/12 border-emerald-400/35 text-emerald-300 text-[9px] font-mono font-bold uppercase shrink-0">
                        Harv
                      </span>
                    )}
                    <span className="hidden sm:inline text-[10px] font-mono text-cyan-200/80 truncate">
                      {formatSPAAIBehaviorLabel(u.aiBehavior)}
                    </span>
                    {isDirty && (
                      <span className="px-1 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[8px] font-mono uppercase shrink-0">
                        *
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono font-bold text-cyan-300">
                      {u.isBase ? 'CITADEL' : `$${u.resourceCost}`}
                    </span>

                    {!u.isBase && (
                      <label
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 cursor-pointer shrink-0"
                        title={u.isEnabled ? 'Available in new rooms' : 'Disabled'}
                      >
                        <span className="relative inline-flex items-center">
                          <input
                            type="checkbox"
                            checked={u.isEnabled}
                            disabled={isBusy}
                            onChange={(e) => handleToggleAvailable(u, e.target.checked)}
                            className="sr-only peer"
                          />
                          <div className="w-7 h-4 rounded-full bg-slate-800 border border-white/10 peer-checked:bg-emerald-500/30 peer-checked:border-emerald-400/60 transition-colors" />
                          <div className="absolute left-0.5 w-3 h-3 rounded-full bg-slate-400 peer-checked:bg-emerald-300 peer-checked:translate-x-3 transition-transform" />
                        </span>
                      </label>
                    )}

                    {!u.isBase && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={(e) => handleDeleteUnit(u, e)}
                        title="Remove from Arena"
                        aria-label="Remove unit"
                        className="p-1 rounded bg-rose-500/10 hover:bg-rose-500/24 border border-rose-400/30 text-rose-300 cursor-pointer transition"
                      >
                        <IconTrash size={10} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Editor Drawer */}
                {isExpanded && (
                  <div className="px-2.5 pb-2.5 pt-2 border-t border-white/[0.07] bg-[#040814]/55 rounded-b-lg flex flex-col gap-2">
                    {/* Identity & Role Flags */}
                    <div className="flex flex-wrap items-end gap-2 text-[9px]">
                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono uppercase text-slate-400">Display Name</span>
                        <input
                          type="text"
                          maxLength={64}
                          value={draft.displayName}
                          onChange={(e) => patchDraft(u, { displayName: e.target.value })}
                          className={`${numCls} w-40 font-sans text-white`}
                        />
                      </label>

                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono uppercase text-slate-400">Role Tag</span>
                        <input
                          type="text"
                          maxLength={48}
                          value={draft.roleTag}
                          onChange={(e) => patchDraft(u, { roleTag: e.target.value })}
                          className={`${numCls} w-36 font-sans text-slate-200`}
                        />
                      </label>

                      <label className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md bg-[#040814]/90 border border-white/10 font-mono text-[10px] text-emerald-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.isHarvester}
                          disabled={u.isBase}
                          onChange={(e) => patchDraft(u, { isHarvester: e.target.checked })}
                          className="accent-emerald-400 cursor-pointer"
                        />
                        <span>Harvester</span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md bg-[#040814]/90 border border-white/10 font-mono text-[10px] text-amber-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.isCommandShip}
                          onChange={(e) => patchDraft(u, { isCommandShip: e.target.checked })}
                          className="accent-amber-400 cursor-pointer"
                        />
                        <span>Command Ship</span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md bg-[#040814]/90 border border-white/10 font-mono text-[10px] text-sky-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.unifiedVitals}
                          onChange={(e) => patchDraft(u, { unifiedVitals: e.target.checked })}
                          className="accent-sky-400 cursor-pointer"
                        />
                        <span>Unified Vitals</span>
                      </label>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSaveUnit(u)}
                        className={`h-7 px-3 rounded-md text-[10px] font-display font-bold uppercase tracking-wider cursor-pointer transition ml-auto ${
                          isDirty
                            ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                            : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-slate-200'
                        }`}
                      >
                        {isBusy ? '...' : isDirty ? 'Save*' : 'Save'}
                      </button>
                    </div>

                    {/* Economy, Role & AI Behavior */}
                    <div className="flex flex-wrap items-end gap-2 text-[9px] pt-1 border-t border-white/[0.05]">
                      {!u.isBase && (
                        <label className="flex flex-col gap-0.5">
                          <span className="font-mono uppercase text-cyan-300">Cost ($)</span>
                          <input
                            type="number"
                            min="0"
                            step="5"
                            value={draft.resourceCost}
                            onChange={(e) =>
                              patchDraft(u, {
                                resourceCost: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                              })
                            }
                            className={`${numCls} w-20 text-cyan-300 font-bold`}
                          />
                        </label>
                      )}

                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono uppercase text-slate-400">Weight</span>
                        <input
                          type="number"
                          min="1"
                          max="10"
                          value={draft.weightClass}
                          onChange={(e) =>
                            patchDraft(u, {
                              weightClass: Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                            })
                          }
                          className={`${numCls} w-14`}
                        />
                      </label>

                      <div className="flex flex-col gap-0.5">
                        <span className="font-mono uppercase text-amber-300">AI Behavior</span>
                        <GlassSelect
                          value={draft.aiBehavior}
                          options={aiBehaviorOptions}
                          onChange={(val) => patchDraft(u, { aiBehavior: val })}
                          accent="cyan"
                          size="sm"
                          className="w-44"
                        />
                      </div>

                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono uppercase text-emerald-300">Aura / Heal Rad</span>
                        <input
                          type="number"
                          min="0"
                          max="600"
                          step="10"
                          value={draft.rallyAuraRadius}
                          onChange={(e) =>
                            patchDraft(u, {
                              rallyAuraRadius: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={`${numCls} w-20`}
                        />
                      </label>

                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono uppercase text-slate-400">Max Ammo</span>
                        <input
                          type="number"
                          min="-1"
                          step="1"
                          value={draft.maxAmmo}
                          title="-1 = unlimited"
                          onChange={(e) =>
                            patchDraft(u, {
                              maxAmmo: Math.max(-1, Math.floor(Number(e.target.value) || -1)),
                            })
                          }
                          className={`${numCls} w-16`}
                        />
                      </label>
                    </div>

                    {/* Vitals, Movement & Harvester Logistics */}
                    <div className="flex flex-wrap items-end gap-2 text-[9px] pt-1 border-t border-white/[0.05]">
                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono uppercase text-cyan-300">Shield</span>
                        <input
                          type="number"
                          min="0"
                          step="10"
                          value={draft.shieldBase}
                          onChange={(e) =>
                            patchDraft(u, { shieldBase: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className={`${numCls} w-20`}
                        />
                      </label>

                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono uppercase text-cyan-300">Hull</span>
                        <input
                          type="number"
                          min="1"
                          step="10"
                          value={draft.hullBase}
                          onChange={(e) =>
                            patchDraft(u, { hullBase: Math.max(1, Number(e.target.value) || 1) })
                          }
                          className={`${numCls} w-20`}
                        />
                      </label>

                      {!u.isBase && (
                        <label className="flex flex-col gap-0.5">
                          <span className="font-mono uppercase text-slate-400">Speed</span>
                          <input
                            type="number"
                            min="0"
                            max="12"
                            step="0.1"
                            value={draft.speed}
                            onChange={(e) =>
                              patchDraft(u, { speed: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className={`${numCls} w-16`}
                          />
                        </label>
                      )}

                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono uppercase text-slate-400">Turn</span>
                        <input
                          type="number"
                          min="0.01"
                          max="0.8"
                          step="0.01"
                          value={draft.turnRate}
                          onChange={(e) =>
                            patchDraft(u, {
                              turnRate: Math.max(0.01, Number(e.target.value) || 0.05),
                            })
                          }
                          className={`${numCls} w-16`}
                        />
                      </label>

                      {draft.isHarvester && (
                        <>
                          <label className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-emerald-300">Cargo Cap</span>
                            <input
                              type="number"
                              min="0"
                              step="10"
                              value={draft.cargoCapacity}
                              onChange={(e) =>
                                patchDraft(u, {
                                  cargoCapacity: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                })
                              }
                              className={`${numCls} w-20 text-emerald-300`}
                            />
                          </label>

                          <label className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-emerald-300">Harvest/s</span>
                            <input
                              type="number"
                              min="0"
                              step="2"
                              value={draft.harvestRatePerSec}
                              onChange={(e) =>
                                patchDraft(u, {
                                  harvestRatePerSec: Math.max(
                                    0,
                                    Math.floor(Number(e.target.value) || 0)
                                  ),
                                })
                              }
                              className={`${numCls} w-18 text-emerald-300`}
                            />
                          </label>
                        </>
                      )}
                    </div>

                    {/* Weapons, Ballistics & Cryo AoE */}
                    <div className="flex flex-wrap items-end gap-2 text-[9px] pt-1 border-t border-white/[0.05]">
                      <label className="flex flex-col gap-0.5 cursor-pointer">
                        <span className="font-mono uppercase text-slate-400">Can Fire</span>
                        <span className="h-7 px-2 rounded-md bg-[#040814]/90 border border-white/10 inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-200">
                          <input
                            type="checkbox"
                            checked={draft.canFire}
                            onChange={(e) => {
                              const nextFire = e.target.checked;
                              patchDraft(u, {
                                canFire: nextFire,
                                projType: nextFire
                                  ? draft.projType && draft.projType !== 'none'
                                    ? draft.projType
                                    : 'laser'
                                  : 'none',
                              });
                            }}
                            className="accent-cyan-400 cursor-pointer"
                          />
                          <span>{draft.canFire ? 'Yes' : 'No'}</span>
                        </span>
                      </label>

                      {draft.canFire && (
                        <>
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-sky-300">Projectile</span>
                            <GlassSelect
                              value={draft.projType || 'laser'}
                              options={PROJ_TYPE_OPTIONS}
                              onChange={(val) => {
                                const patch: Partial<SPAUnitConfig> = {
                                  projType: val,
                                  canFire: val !== 'none',
                                };
                                if (val === 'cryo') {
                                  if (draft.cryoRadius <= 0) patch.cryoRadius = 90;
                                  if (draft.cryoDurationSeconds <= 0) patch.cryoDurationSeconds = 5.5;
                                  if (draft.cryoSlowFactor <= 0) patch.cryoSlowFactor = 0.45;
                                }
                                patchDraft(u, patch);
                              }}
                              accent="cyan"
                              size="sm"
                              className="w-32"
                            />
                          </div>

                          <label className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-slate-400">Dmg/Shot</span>
                            <input
                              type="number"
                              min="0"
                              value={draft.damagePerShot}
                              onChange={(e) =>
                                patchDraft(u, {
                                  damagePerShot: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className={`${numCls} w-18`}
                            />
                          </label>

                          <label className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-slate-400">Cooldown</span>
                            <input
                              type="number"
                              min="1"
                              value={draft.maxCooldown}
                              onChange={(e) =>
                                patchDraft(u, {
                                  maxCooldown: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                                })
                              }
                              className={`${numCls} w-16`}
                            />
                          </label>

                          <label className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-slate-400">Proj Spd</span>
                            <input
                              type="number"
                              min="1"
                              max="100"
                              value={draft.projectileSpeed}
                              onChange={(e) =>
                                patchDraft(u, {
                                  projectileSpeed: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className={`${numCls} w-16`}
                            />
                          </label>

                          <label className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-slate-400">Range</span>
                            <input
                              type="number"
                              min="100"
                              max="2000"
                              step="20"
                              value={draft.projectileRange}
                              onChange={(e) =>
                                patchDraft(u, {
                                  projectileRange: Math.max(100, Number(e.target.value) || 100),
                                })
                              }
                              className={`${numCls} w-16`}
                            />
                          </label>

                          <label className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-slate-400">Opt Rng</span>
                            <input
                              type="number"
                              min="50"
                              max="2000"
                              step="20"
                              value={draft.optimalRange}
                              onChange={(e) =>
                                patchDraft(u, {
                                  optimalRange: Math.max(50, Number(e.target.value) || 50),
                                })
                              }
                              className={`${numCls} w-16`}
                            />
                          </label>
                        </>
                      )}

                      {draft.canFire && draft.projType === 'cryo' && (
                        <>
                          <label className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-cyan-300">Cryo Rad</span>
                            <input
                              type="number"
                              min="10"
                              max="400"
                              step="5"
                              value={draft.cryoRadius}
                              onChange={(e) =>
                                patchDraft(u, {
                                  cryoRadius: Math.max(10, Number(e.target.value) || 10),
                                })
                              }
                              className={`${numCls} w-16`}
                            />
                          </label>

                          <label className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-cyan-300">Dur (s)</span>
                            <input
                              type="number"
                              min="0.5"
                              max="30"
                              step="0.5"
                              value={draft.cryoDurationSeconds}
                              onChange={(e) =>
                                patchDraft(u, {
                                  cryoDurationSeconds: Math.max(0.5, Number(e.target.value) || 0.5),
                                })
                              }
                              className={`${numCls} w-16`}
                            />
                          </label>

                          <label className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-cyan-300">Slow</span>
                            <input
                              type="number"
                              min="0.1"
                              max="0.95"
                              step="0.05"
                              value={draft.cryoSlowFactor}
                              onChange={(e) =>
                                patchDraft(u, {
                                  cryoSlowFactor: Math.min(
                                    0.95,
                                    Math.max(0.1, Number(e.target.value) || 0.45)
                                  ),
                                })
                              }
                              className={`${numCls} w-16`}
                            />
                          </label>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] font-mono text-slate-500 pt-1 border-t border-white/[0.05]">
                      <span>{aiMeta?.summary || 'Space Pirate’s Arena autonomous AI protocol'}</span>
                      <span>
                        {draft.weightClass}W · {draft.shieldBase}/{draft.hullBase} HP · Spd{' '}
                        {draft.speed}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
