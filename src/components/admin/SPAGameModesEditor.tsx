// src/components/admin/SPAGameModesEditor.tsx
// Admin-only Game Modes tab navigation & CRUD editor inside SPAAdminDashboard Arena Config.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { fetchMaps, type MapDefinition } from '../../services/mapService';
import {
  type SPAGameMode,
  type SPAGameModeShowcaseScene,
  type SPAUnitConfig,
  adminDeleteSPAGameMode,
  adminSaveSPAGameMode,
} from '../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { ChamferButton } from '@/components/ui/tactical';
import { useConfigFieldHighlight } from '../common/VariableInfoModal';

interface HighlightedModeFieldProps {
  fieldId?: string;
  className?: string;
  dirty?: boolean;
  deltaLabel?: string;
  onUndo?: () => void;
  children: React.ReactNode;
}

const HighlightedModeField: React.FC<HighlightedModeFieldProps> = ({
  fieldId,
  className,
  dirty,
  deltaLabel,
  onUndo,
  children,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId ?? '');
  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'relative',
        dirty && 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1 -m-1',
        className,
        fieldId ? highlightClass : undefined
      )}
    >
      {children}
      {dirty && (deltaLabel || onUndo) && (
        <div className="mt-0.5 flex items-center justify-between gap-1 text-[9px] font-mono text-amber-300 spa-tabular">
          <span className="truncate">{deltaLabel || 'MOD'}</span>
          {onUndo && (
            <button
              type="button"
              title="Undo field change"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onUndo();
              }}
              className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-amber-200 cursor-pointer shrink-0"
            >
              <RotateCcw className="size-2.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export interface SPAGameModesEditorProps {
  gameModes: SPAGameMode[];
  units: Record<string, SPAUnitConfig>;
  onModesChanged: () => Promise<void> | void;
}

function createBlankMode(nextOrder: number): SPAGameMode {
  return {
    modeKey: `custom_mode_${Date.now().toString(36).slice(-4)}`,
    displayName: 'New Arena Mode',
    description: '',
    accentColor: '#38bdf8',
    isBuiltin: false,
    isEnabled: true,
    displayOrder: nextOrder,
    requiresBaseAnchors: false,
    compatibleMapIds: [],
    minSeats: 2,
    maxSeats: 4,
    rules: {
      spawnBase: true,
      spawnFlagship: true,
      resourceHolder: 'base',
      harvesterDeliveryTarget: 'base',
      baseHealthIsResource: true,
      flagshipLossLocksDeploy: true,
      flagshipLossDefersToBase: true,
      basePointDefenseEnabled: true,
      baseSafeZoneRadius: 0,
      baseRaidDamagePerDrop: 1500,
      baseRaidCargoValue: 250,
      cargoBoxColorHex: '#22c55e',
      startingResource: 1000,
      maxResourceMeter: 5000,
      passiveCapitalPerSec: 0,
      maxActiveUnitsPerSeat: 40,
      matchTimeLimitSec: 0,
      tiebreakerMode: 'highest_capital',
    },
    winConditions: {
      enableBaseDestructionVictory: true,
      enableFlagshipEliminationVictory: false,
      enableCapitalVictory: true,
      enableBankruptcyElimination: true,
    },
    showcaseScene: 'battle',
    showcaseUnits: ['viper_interceptor', 'assault_gunship', 'mining_barge'],
  };
}

function cloneMode(m: SPAGameMode): SPAGameMode {
  return {
    ...m,
    compatibleMapIds: [...(m.compatibleMapIds ?? [])],
    rules: {
      ...m.rules,
      basePointDefenseEnabled: Boolean(m.rules.basePointDefenseEnabled),
      baseSafeZoneRadius: m.rules.baseSafeZoneRadius ?? 0,
      passiveCapitalPerSec: m.rules.passiveCapitalPerSec ?? 0,
      matchTimeLimitSec: Math.max(0, m.rules.matchTimeLimitSec ?? 0),
      tiebreakerMode: m.rules.tiebreakerMode || 'highest_capital',
    },
    winConditions: { ...m.winConditions },
    showcaseUnits: [...(m.showcaseUnits ?? [])],
  };
}

const numCls =
  'h-7 px-2 font-mono text-xs bg-slate-950/75 border-slate-700/80 text-slate-100';

export const SPAGameModesEditor: React.FC<SPAGameModesEditorProps> = ({
  gameModes,
  units,
  onModesChanged,
}) => {
  const [selectedKey, setSelectedKey] = useState<string>(() => gameModes[0]?.modeKey ?? '');
  const [draft, setDraft] = useState<SPAGameMode | null>(() =>
    gameModes[0] ? cloneMode(gameModes[0]) : null
  );
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetchMaps('arena', false)
      .then((list) => {
        if (active) setArenaMaps(list);
      })
      .catch(() => {
        if (active) setArenaMaps([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const pendingCreatedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (isCreatingNew) return;
    const pendingKey = pendingCreatedKeyRef.current;
    if (pendingKey) {
      const pendingFound = gameModes.find((m) => m.modeKey === pendingKey);
      if (!pendingFound) {
        // Parent gameModes prop has not refreshed with the newly saved mode yet; preserve draft
        return;
      }
      pendingCreatedKeyRef.current = null;
      setSelectedKey(pendingFound.modeKey);
      setDraft(cloneMode(pendingFound));
      return;
    }
    const found = gameModes.find((m) => m.modeKey === selectedKey) ?? gameModes[0] ?? null;
    if (found) {
      setSelectedKey(found.modeKey);
      setDraft(cloneMode(found));
    } else {
      setDraft(null);
    }
  }, [gameModes, selectedKey, isCreatingNew]);

  const savedSelected = useMemo(
    () => gameModes.find((m) => m.modeKey === selectedKey) ?? null,
    [gameModes, selectedKey]
  );

  const isRuleDirty = <K extends keyof SPAGameMode['rules']>(key: K): boolean =>
    Boolean(!isCreatingNew && savedSelected && draft && draft.rules[key] !== savedSelected.rules[key]);

  const isWinDirty = <K extends keyof SPAGameMode['winConditions']>(key: K): boolean =>
    Boolean(
      !isCreatingNew &&
        savedSelected &&
        draft &&
        draft.winConditions[key] !== savedSelected.winConditions[key]
    );

  const isTopDirty = <K extends keyof SPAGameMode>(key: K): boolean =>
    Boolean(!isCreatingNew && savedSelected && draft && draft[key] !== savedSelected[key]);

  const fmtNumDelta = (savedVal: number | undefined, curVal: number | undefined): string => {
    const a = savedVal ?? 0;
    const b = curVal ?? 0;
    const diff = b - a;
    return `${a} → ${b} (${diff > 0 ? `+${diff}` : diff})`;
  };

  const dirtyFieldCount = useMemo(() => {
    if (isCreatingNew || !savedSelected || !draft) return 0;
    let count = 0;
    if (draft.displayName !== savedSelected.displayName) count++;
    if (draft.description !== savedSelected.description) count++;
    if (draft.accentColor !== savedSelected.accentColor) count++;
    if (draft.displayOrder !== savedSelected.displayOrder) count++;
    if (draft.isEnabled !== savedSelected.isEnabled) count++;
    if (draft.requiresBaseAnchors !== savedSelected.requiresBaseAnchors) count++;
    if (draft.minSeats !== savedSelected.minSeats || draft.maxSeats !== savedSelected.maxSeats) count++;
    if (draft.showcaseScene !== savedSelected.showcaseScene) count++;
    if (JSON.stringify(draft.compatibleMapIds) !== JSON.stringify(savedSelected.compatibleMapIds)) count++;
    if (JSON.stringify(draft.showcaseUnits) !== JSON.stringify(savedSelected.showcaseUnits)) count++;
    for (const k of Object.keys(draft.rules) as Array<keyof SPAGameMode['rules']>) {
      if (draft.rules[k] !== savedSelected.rules[k]) count++;
    }
    for (const k of Object.keys(draft.winConditions) as Array<keyof SPAGameMode['winConditions']>) {
      if (draft.winConditions[k] !== savedSelected.winConditions[k]) count++;
    }
    return count;
  }, [isCreatingNew, savedSelected, draft]);

  const showcaseCandidates = useMemo(
    () =>
      Object.values(units)
        .filter((u) => !u.isBase || u.unitClass === 'flagship')
        .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)),
    [units]
  );

  const handleSelectMode = (modeKey: string) => {
    pendingCreatedKeyRef.current = null;
    setIsCreatingNew(false);
    setSelectedKey(modeKey);
    setStatusMsg(null);
  };

  const handleNewMode = () => {
    pendingCreatedKeyRef.current = null;
    const nextOrder =
      gameModes.reduce((max, m) => Math.max(max, m.displayOrder || 0), 0) + 10;
    const fresh = createBlankMode(nextOrder);
    setIsCreatingNew(true);
    setSelectedKey('');
    setDraft(fresh);
    setStatusMsg(null);
  };

  const handleSave = async () => {
    if (!draft) return;
    const trimmedKey = draft.modeKey.trim();
    const trimmedName = draft.displayName.trim();
    if (!trimmedKey || !trimmedName) {
      setStatusMsg({ kind: 'err', text: 'Mode Key and Display Name are required.' });
      return;
    }
    if (isCreatingNew && gameModes.some((m) => m.modeKey === trimmedKey)) {
      setStatusMsg({
        kind: 'err',
        text: `Mode Key "${trimmedKey}" already exists. Choose a unique key instead of overwriting an existing mode.`,
      });
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await adminSaveSPAGameMode({
        ...draft,
        modeKey: trimmedKey,
        displayName: trimmedName,
      });
      pendingCreatedKeyRef.current = res.mode.modeKey;
      setSelectedKey(res.mode.modeKey);
      setDraft(cloneMode(res.mode));
      await onModesChanged();
      setIsCreatingNew(false);
      setStatusMsg({ kind: 'ok', text: `Saved game mode "${res.mode.displayName}".` });
    } catch (err) {
      pendingCreatedKeyRef.current = null;
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save game mode',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!draft || draft.isBuiltin || isCreatingNew) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await adminDeleteSPAGameMode(draft.modeKey);
      setSelectedKey('');
      await onModesChanged();
      setStatusMsg({ kind: 'ok', text: `Deleted game mode "${draft.displayName}".` });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete game mode',
      });
    } finally {
      setBusy(false);
    }
  };

  const patchDraft = (patch: Partial<SPAGameMode>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };
  const patchRules = (patch: Partial<SPAGameMode['rules']>) => {
    setDraft((prev) => (prev ? { ...prev, rules: { ...prev.rules, ...patch } } : prev));
  };
  const patchWin = (patch: Partial<SPAGameMode['winConditions']>) => {
    setDraft((prev) =>
      prev ? { ...prev, winConditions: { ...prev.winConditions, ...patch } } : prev
    );
  };

  const toggleMapId = (mapId: number) => {
    if (!draft) return;
    const cur = draft.compatibleMapIds ?? [];
    patchDraft({
      compatibleMapIds: cur.includes(mapId) ? cur.filter((id) => id !== mapId) : [...cur, mapId],
    });
  };

  const toggleShowcaseUnit = (unitClass: string) => {
    if (!draft) return;
    const cur = draft.showcaseUnits ?? [];
    if (cur.includes(unitClass)) {
      patchDraft({ showcaseUnits: cur.filter((c) => c !== unitClass) });
    } else if (cur.length < 6) {
      patchDraft({ showcaseUnits: [...cur, unitClass] });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Mode Tab Navigation Bar */}
      <section className="spa-surface-telemetry spa-chamfer-sm p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {gameModes.map((m) => {
            const active = !isCreatingNew && selectedKey === m.modeKey;
            return (
              <button
                key={m.modeKey}
                type="button"
                onClick={() => handleSelectMode(m.modeKey)}
                className={cn(
                  'h-8 px-3 inline-flex items-center gap-2 border font-mono text-[11px] font-bold uppercase spa-chamfer-sm cursor-pointer transition-colors',
                  active
                    ? 'bg-cyan-500/15 border-cyan-400 text-cyan-100'
                    : 'bg-slate-950/70 border-slate-700/80 text-slate-300 hover:border-slate-500'
                )}
              >
                <span className="size-2 shrink-0" style={{ backgroundColor: m.accentColor }} />
                <span>{m.displayName}</span>
                {m.isBuiltin && (
                  <span className="px-1 py-0.5 text-[8px] bg-slate-800 border border-slate-600 text-slate-300">
                    CORE
                  </span>
                )}
                {!m.isEnabled && (
                  <span className="px-1 py-0.5 text-[8px] bg-red-950 border border-red-700 text-red-300">
                    OFF
                  </span>
                )}
              </button>
            );
          })}

          {isCreatingNew && draft && (
            <div className="h-8 px-3 inline-flex items-center gap-2 border border-amber-400 bg-amber-500/15 text-amber-100 font-mono text-[11px] font-bold uppercase spa-chamfer-sm">
              <span className="size-2 shrink-0" style={{ backgroundColor: draft.accentColor }} />
              <span>{draft.displayName || 'New Mode'} *</span>
            </div>
          )}
        </div>

        <ChamferButton type="button" variant="primary" size="xs" onClick={handleNewMode}>
          <Plus className="size-3.5" />
          <span>New Mode</span>
        </ChamferButton>
      </section>

      {statusMsg && (
        <div
          className={cn(
            'px-3 py-2 border font-mono text-xs',
            statusMsg.kind === 'ok'
              ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-200'
              : 'bg-red-950/60 border-red-500/60 text-red-200'
          )}
        >
          {statusMsg.text}
        </div>
      )}

      {draft && (
        <>
          {/* Identity & Actions */}
          <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
                  {isCreatingNew ? 'Create New Game Mode' : `Mode Settings · ${draft.displayName}`}
                </h3>
                {dirtyFieldCount > 0 && (
                  <span className="px-2 py-0.5 spa-chamfer-sm bg-amber-500/20 border border-amber-400/60 font-mono text-[10px] font-bold uppercase text-amber-200 spa-tabular">
                    {dirtyFieldCount} Modified
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!isCreatingNew && savedSelected && (
                  <ChamferButton
                    type="button"
                    variant="telemetry"
                    size="xs"
                    disabled={busy}
                    onClick={() => {
                      setDraft(cloneMode(savedSelected));
                      setStatusMsg(null);
                    }}
                  >
                    <RotateCcw className="size-3" />
                    <span>Revert</span>
                  </ChamferButton>
                )}
                {!isCreatingNew && !draft.isBuiltin && (
                  <ChamferButton
                    type="button"
                    variant="telemetry"
                    size="xs"
                    disabled={busy}
                    onClick={handleDelete}
                    className="border-red-500/60 text-red-300 hover:bg-red-950/60"
                  >
                    <Trash2 className="size-3" />
                    <span>Delete</span>
                  </ChamferButton>
                )}
                <ChamferButton
                  type="button"
                  variant="primary"
                  size="xs"
                  disabled={busy}
                  onClick={handleSave}
                >
                  <Save className="size-3" />
                  <span>{busy ? 'Saving...' : 'Save Mode'}</span>
                </ChamferButton>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              <label className="flex flex-col gap-1 md:col-span-2">
                <span className="font-mono text-[10px] uppercase text-slate-400">Display Name</span>
                <Input
                  value={draft.displayName}
                  maxLength={64}
                  onChange={(e) => patchDraft({ displayName: e.target.value })}
                  className={numCls}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-mono text-[10px] uppercase text-slate-400">
                  Mode Key (slug)
                </span>
                <Input
                  value={draft.modeKey}
                  disabled={!isCreatingNew}
                  maxLength={48}
                  onChange={(e) =>
                    patchDraft({
                      modeKey: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
                    })
                  }
                  className={cn(numCls, !isCreatingNew && 'opacity-60')}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-mono text-[10px] uppercase text-slate-400">Accent Color</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(draft.accentColor) ? draft.accentColor : '#00e5ff'}
                    onChange={(e) => patchDraft({ accentColor: e.target.value })}
                    className="h-7 w-8 shrink-0 cursor-pointer border border-slate-700 bg-transparent"
                  />
                  <Input
                    value={draft.accentColor}
                    maxLength={7}
                    onChange={(e) => patchDraft({ accentColor: e.target.value })}
                    className={numCls}
                  />
                </div>
              </label>

              <div className="flex items-end gap-3">
                <label className="flex flex-col gap-1 w-20">
                  <span className="font-mono text-[10px] uppercase text-slate-400">Order</span>
                  <Input
                    type="number"
                    value={draft.displayOrder}
                    onChange={(e) => patchDraft({ displayOrder: Number(e.target.value) || 0 })}
                    className={numCls}
                  />
                </label>
                <label className="flex items-center gap-2 pb-1">
                  <Switch
                    checked={draft.isEnabled}
                    onCheckedChange={(v) => patchDraft({ isEnabled: v })}
                  />
                  <span className="font-mono text-[10px] uppercase text-emerald-300">Enabled</span>
                </label>
              </div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] uppercase text-slate-400">Description</span>
              <textarea
                rows={2}
                value={draft.description}
                onChange={(e) => patchDraft({ description: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs bg-slate-950/75 border border-slate-700/80 text-slate-100 resize-y"
              />
            </label>
          </section>

          {/* Win Conditions & Core Spawn Rules */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
              <h4 className="font-display text-xs font-bold uppercase tracking-wider text-amber-300 border-b border-white/[0.08] pb-1.5">
                Win Conditions &amp; Elimination
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    ['enableBaseDestructionVictory', 'Base Destruction Victory'],
                    ['enableFlagshipEliminationVictory', 'Flagship Kill Eliminates'],
                    ['enableCapitalVictory', 'Capital Goal Victory'],
                    ['enableBankruptcyElimination', 'Bankruptcy Elimination'],
                  ] as const
                ).map(([key, label]) => (
                  <HighlightedModeField
                    key={key}
                    fieldId={
                      key === 'enableBaseDestructionVictory' ||
                      key === 'enableCapitalVictory' ||
                      key === 'enableBankruptcyElimination'
                        ? key
                        : undefined
                    }
                    dirty={isWinDirty(key)}
                    deltaLabel={
                      savedSelected
                        ? `${savedSelected.winConditions[key] ? 'ON' : 'OFF'} → ${draft.winConditions[key] ? 'ON' : 'OFF'}`
                        : undefined
                    }
                    onUndo={
                      savedSelected
                        ? () => patchWin({ [key]: savedSelected.winConditions[key] })
                        : undefined
                    }
                    className="flex flex-col px-2.5 py-2 border border-slate-800 bg-slate-950/60 transition-all"
                  >
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-mono text-[11px] text-slate-200">{label}</span>
                      <Switch
                        checked={draft.winConditions[key]}
                        onCheckedChange={(v) => patchWin({ [key]: v })}
                      />
                    </label>
                  </HighlightedModeField>
                ))}
              </div>
            </section>

            <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
              <h4 className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300 border-b border-white/[0.08] pb-1.5">
                Spawn &amp; Resource Holder Rules
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    ['spawnBase', 'Spawn Base'],
                    ['spawnFlagship', 'Spawn Flagship'],
                    ['basePointDefenseEnabled', 'Base Point-Defense'],
                    ['flagshipLossLocksDeploy', 'Lock Deploy on Flagship Loss'],
                    ['flagshipLossDefersToBase', 'Defer Fleet to Base on Loss'],
                  ] as const
                ).map(([key, label]) => (
                  <HighlightedModeField
                    key={key}
                    fieldId={key === 'basePointDefenseEnabled' ? key : undefined}
                    dirty={isRuleDirty(key)}
                    deltaLabel={
                      savedSelected
                        ? `${savedSelected.rules[key] ? 'ON' : 'OFF'} → ${draft.rules[key] ? 'ON' : 'OFF'}`
                        : undefined
                    }
                    onUndo={
                      savedSelected ? () => patchRules({ [key]: savedSelected.rules[key] }) : undefined
                    }
                    className="flex flex-col px-2 py-1.5 border border-slate-800 bg-slate-950/60 transition-all"
                  >
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-mono text-[10px] text-slate-200 leading-tight">
                        {label}
                      </span>
                      <Switch
                        checked={draft.rules[key]}
                        onCheckedChange={(v) => patchRules({ [key]: v })}
                      />
                    </label>
                  </HighlightedModeField>
                ))}

                <HighlightedModeField
                  dirty={isRuleDirty('resourceHolder')}
                  deltaLabel={
                    savedSelected
                      ? `${savedSelected.rules.resourceHolder} → ${draft.rules.resourceHolder}`
                      : undefined
                  }
                  onUndo={
                    savedSelected
                      ? () => patchRules({ resourceHolder: savedSelected.rules.resourceHolder })
                      : undefined
                  }
                  className="flex flex-col gap-1"
                >
                  <span className="font-mono text-[9px] uppercase text-slate-400">
                    Resource Holder
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Resource Holder"
                    className="grid grid-cols-2 gap-0.5 p-0.5 spa-chamfer-sm bg-slate-950/85 border border-slate-700/80"
                  >
                    {(['base', 'flagship'] as const).map((opt) => {
                      const active = draft.rules.resourceHolder === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => patchRules({ resourceHolder: opt })}
                          className={cn(
                            'h-6 px-1.5 spa-chamfer-sm font-mono text-[10px] uppercase spa-snap cursor-pointer',
                            active
                              ? 'bg-emerald-500/22 border border-emerald-400/60 text-emerald-200 font-bold'
                              : 'border border-transparent text-slate-400 hover:text-slate-100'
                          )}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </HighlightedModeField>

                <HighlightedModeField
                  dirty={isRuleDirty('harvesterDeliveryTarget')}
                  deltaLabel={
                    savedSelected
                      ? `${savedSelected.rules.harvesterDeliveryTarget} → ${draft.rules.harvesterDeliveryTarget}`
                      : undefined
                  }
                  onUndo={
                    savedSelected
                      ? () =>
                          patchRules({
                            harvesterDeliveryTarget: savedSelected.rules.harvesterDeliveryTarget,
                          })
                      : undefined
                  }
                  className="flex flex-col gap-1"
                >
                  <span className="font-mono text-[9px] uppercase text-slate-400">
                    Harvester Delivery
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Harvester Delivery"
                    className="grid grid-cols-2 gap-0.5 p-0.5 spa-chamfer-sm bg-slate-950/85 border border-slate-700/80"
                  >
                    {(['base', 'flagship'] as const).map((opt) => {
                      const active = draft.rules.harvesterDeliveryTarget === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => patchRules({ harvesterDeliveryTarget: opt })}
                          className={cn(
                            'h-6 px-1.5 spa-chamfer-sm font-mono text-[10px] uppercase spa-snap cursor-pointer',
                            active
                              ? 'bg-emerald-500/22 border border-emerald-400/60 text-emerald-200 font-bold'
                              : 'border border-transparent text-slate-400 hover:text-slate-100'
                          )}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </HighlightedModeField>
              </div>
            </section>
          </div>

          {/* Explicit Per-Mode Economy, Timer & Base-Raid Rules */}
          <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
            <h4 className="font-display text-xs font-bold uppercase tracking-wider text-sky-300 border-b border-white/[0.08] pb-1.5">
              Economy, Timer &amp; Base-Defense Rules
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
              <HighlightedModeField
                fieldId="startingResource"
                dirty={isRuleDirty('startingResource')}
                deltaLabel={fmtNumDelta(savedSelected?.rules.startingResource, draft.rules.startingResource)}
                onUndo={savedSelected ? () => patchRules({ startingResource: savedSelected.rules.startingResource }) : undefined}
                className="flex flex-col gap-1 transition-all"
              >
                <span className="font-mono text-[9px] uppercase text-slate-400">Start $</span>
                <Input
                  type="number"
                  min={50}
                  step={50}
                  value={draft.rules.startingResource}
                  onChange={(e) =>
                    patchRules({ startingResource: Math.max(50, Math.floor(Number(e.target.value) || 50)) })
                  }
                  className={cn(numCls, isRuleDirty('startingResource') && 'border-amber-400/80 text-amber-200')}
                />
              </HighlightedModeField>
              <HighlightedModeField
                fieldId="maxResourceMeter"
                dirty={isRuleDirty('maxResourceMeter')}
                deltaLabel={fmtNumDelta(savedSelected?.rules.maxResourceMeter, draft.rules.maxResourceMeter)}
                onUndo={savedSelected ? () => patchRules({ maxResourceMeter: savedSelected.rules.maxResourceMeter }) : undefined}
                className="flex flex-col gap-1 transition-all"
              >
                <span className="font-mono text-[9px] uppercase text-slate-400">Victory Goal $</span>
                <Input
                  type="number"
                  min={100}
                  step={100}
                  value={draft.rules.maxResourceMeter}
                  onChange={(e) =>
                    patchRules({ maxResourceMeter: Math.max(100, Math.floor(Number(e.target.value) || 100)) })
                  }
                  className={cn(numCls, isRuleDirty('maxResourceMeter') && 'border-amber-400/80 text-amber-200')}
                />
              </HighlightedModeField>
              <HighlightedModeField
                fieldId="passiveCapitalPerSec"
                dirty={isRuleDirty('passiveCapitalPerSec')}
                deltaLabel={fmtNumDelta(savedSelected?.rules.passiveCapitalPerSec, draft.rules.passiveCapitalPerSec)}
                onUndo={savedSelected ? () => patchRules({ passiveCapitalPerSec: savedSelected.rules.passiveCapitalPerSec ?? 0 }) : undefined}
                className="flex flex-col gap-1 transition-all"
              >
                <span className="font-mono text-[9px] uppercase text-slate-400">Passive $/sec</span>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  value={draft.rules.passiveCapitalPerSec ?? 0}
                  onChange={(e) =>
                    patchRules({ passiveCapitalPerSec: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                  }
                  className={cn(numCls, isRuleDirty('passiveCapitalPerSec') && 'border-amber-400/80 text-amber-200')}
                />
              </HighlightedModeField>
              <HighlightedModeField
                fieldId="maxActiveUnitsPerSeat"
                dirty={isRuleDirty('maxActiveUnitsPerSeat')}
                deltaLabel={fmtNumDelta(savedSelected?.rules.maxActiveUnitsPerSeat, draft.rules.maxActiveUnitsPerSeat)}
                onUndo={savedSelected ? () => patchRules({ maxActiveUnitsPerSeat: savedSelected.rules.maxActiveUnitsPerSeat }) : undefined}
                className="flex flex-col gap-1 transition-all"
              >
                <span className="font-mono text-[9px] uppercase text-slate-400">Unit Cap/Seat</span>
                <Input
                  type="number"
                  min={1}
                  max={120}
                  value={draft.rules.maxActiveUnitsPerSeat}
                  onChange={(e) =>
                    patchRules({
                      maxActiveUnitsPerSeat: Math.min(120, Math.max(1, Math.floor(Number(e.target.value) || 1))),
                    })
                  }
                  className={cn(numCls, isRuleDirty('maxActiveUnitsPerSeat') && 'border-amber-400/80 text-amber-200')}
                />
              </HighlightedModeField>
              <HighlightedModeField
                fieldId="matchTimeLimitSec"
                dirty={isRuleDirty('matchTimeLimitSec')}
                deltaLabel={fmtNumDelta(savedSelected?.rules.matchTimeLimitSec, draft.rules.matchTimeLimitSec)}
                onUndo={savedSelected ? () => patchRules({ matchTimeLimitSec: Math.max(0, savedSelected.rules.matchTimeLimitSec ?? 0) }) : undefined}
                className="flex flex-col gap-1 transition-all"
              >
                <span className="font-mono text-[9px] uppercase text-slate-400">
                  Time Limit (s, 0=∞)
                </span>
                <Input
                  type="number"
                  min={0}
                  step={30}
                  value={Math.max(0, draft.rules.matchTimeLimitSec ?? 0)}
                  onChange={(e) =>
                    patchRules({ matchTimeLimitSec: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                  }
                  className={cn(numCls, isRuleDirty('matchTimeLimitSec') && 'border-amber-400/80 text-amber-200')}
                />
              </HighlightedModeField>
              <HighlightedModeField
                fieldId="tiebreakerMode"
                dirty={isRuleDirty('tiebreakerMode')}
                deltaLabel={
                  savedSelected
                    ? `${savedSelected.rules.tiebreakerMode} → ${draft.rules.tiebreakerMode}`
                    : undefined
                }
                onUndo={savedSelected ? () => patchRules({ tiebreakerMode: savedSelected.rules.tiebreakerMode || 'highest_capital' }) : undefined}
                className="flex flex-col gap-1 transition-all sm:col-span-2"
              >
                <span className="font-mono text-[9px] uppercase text-slate-400">Tiebreaker</span>
                <div
                  role="radiogroup"
                  aria-label="Tiebreaker Mode"
                  className="grid grid-cols-3 gap-0.5 p-0.5 spa-chamfer-sm bg-slate-950/85 border border-slate-700/80"
                >
                  {(
                    [
                      { value: 'highest_capital', label: 'Capital $' },
                      { value: 'highest_base_hp', label: 'Base HP' },
                      { value: 'sudden_death', label: 'Sudden Death' },
                    ] as const
                  ).map((opt) => {
                    const active = (draft.rules.tiebreakerMode || 'highest_capital') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => patchRules({ tiebreakerMode: opt.value })}
                        className={cn(
                          'h-6 px-1.5 spa-chamfer-sm font-mono text-[9px] uppercase spa-snap cursor-pointer truncate',
                          active
                            ? 'bg-sky-500/22 border border-sky-400/60 text-sky-200 font-bold'
                            : 'border border-transparent text-slate-400 hover:text-slate-100'
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </HighlightedModeField>
              <HighlightedModeField
                fieldId="baseSafeZoneRadius"
                dirty={isRuleDirty('baseSafeZoneRadius')}
                deltaLabel={fmtNumDelta(savedSelected?.rules.baseSafeZoneRadius, draft.rules.baseSafeZoneRadius)}
                onUndo={savedSelected ? () => patchRules({ baseSafeZoneRadius: savedSelected.rules.baseSafeZoneRadius ?? 0 }) : undefined}
                className="flex flex-col gap-1 transition-all"
              >
                <span className="font-mono text-[9px] uppercase text-slate-400">Safe Zone (px)</span>
                <Input
                  type="number"
                  min={0}
                  step={15}
                  value={draft.rules.baseSafeZoneRadius ?? 0}
                  onChange={(e) =>
                    patchRules({ baseSafeZoneRadius: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className={cn(numCls, isRuleDirty('baseSafeZoneRadius') && 'border-amber-400/80 text-amber-200')}
                />
              </HighlightedModeField>
              <HighlightedModeField
                fieldId="baseRaidDamagePerDrop"
                dirty={isRuleDirty('baseRaidDamagePerDrop')}
                deltaLabel={fmtNumDelta(savedSelected?.rules.baseRaidDamagePerDrop, draft.rules.baseRaidDamagePerDrop)}
                onUndo={savedSelected ? () => patchRules({ baseRaidDamagePerDrop: savedSelected.rules.baseRaidDamagePerDrop }) : undefined}
                className="flex flex-col gap-1 transition-all"
              >
                <span className="font-mono text-[9px] uppercase text-slate-400">Raid Dmg/Drop</span>
                <Input
                  type="number"
                  min={0}
                  step={100}
                  value={draft.rules.baseRaidDamagePerDrop}
                  onChange={(e) =>
                    patchRules({ baseRaidDamagePerDrop: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className={cn(numCls, isRuleDirty('baseRaidDamagePerDrop') && 'border-amber-400/80 text-amber-200')}
                />
              </HighlightedModeField>
              <HighlightedModeField
                fieldId="baseRaidCargoValue"
                dirty={isRuleDirty('baseRaidCargoValue')}
                deltaLabel={fmtNumDelta(savedSelected?.rules.baseRaidCargoValue, draft.rules.baseRaidCargoValue)}
                onUndo={savedSelected ? () => patchRules({ baseRaidCargoValue: savedSelected.rules.baseRaidCargoValue }) : undefined}
                className="flex flex-col gap-1 transition-all"
              >
                <span className="font-mono text-[9px] uppercase text-slate-400">Raid Cargo $</span>
                <Input
                  type="number"
                  min={0}
                  step={25}
                  value={draft.rules.baseRaidCargoValue}
                  onChange={(e) =>
                    patchRules({ baseRaidCargoValue: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className={cn(numCls, isRuleDirty('baseRaidCargoValue') && 'border-amber-400/80 text-amber-200')}
                />
              </HighlightedModeField>
              <HighlightedModeField
                fieldId="cargoBoxColorHex"
                dirty={isRuleDirty('cargoBoxColorHex')}
                deltaLabel={savedSelected ? `${savedSelected.rules.cargoBoxColorHex} → ${draft.rules.cargoBoxColorHex}` : undefined}
                onUndo={savedSelected ? () => patchRules({ cargoBoxColorHex: savedSelected.rules.cargoBoxColorHex }) : undefined}
                className="flex flex-col gap-1 transition-all"
              >
                <span className="font-mono text-[9px] uppercase text-slate-400">Cargo Box Color</span>
                <div className="flex items-center gap-1">
                  <input
                    type="color"
                    value={
                      /^#[0-9a-fA-F]{6}$/.test(draft.rules.cargoBoxColorHex)
                        ? draft.rules.cargoBoxColorHex
                        : '#22c55e'
                    }
                    onChange={(e) => patchRules({ cargoBoxColorHex: e.target.value })}
                    className="h-7 w-7 shrink-0 cursor-pointer border border-slate-700 bg-transparent"
                  />
                  <Input
                    value={draft.rules.cargoBoxColorHex}
                    maxLength={7}
                    placeholder="#22c55e"
                    onChange={(e) => patchRules({ cargoBoxColorHex: e.target.value })}
                    className={numCls}
                  />
                </div>
              </HighlightedModeField>
            </div>
          </section>

          {/* Map Compatibility */}
          <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-1.5">
              <h4 className="font-display text-xs font-bold uppercase tracking-wider text-purple-300">
                Map Compatibility ({draft.compatibleMapIds.length === 0 ? 'All Matching Maps' : `${draft.compatibleMapIds.length} Selected`})
              </h4>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5">
                  <Switch
                    checked={draft.requiresBaseAnchors}
                    onCheckedChange={(v) => patchDraft({ requiresBaseAnchors: v })}
                  />
                  <span className="font-mono text-[10px] uppercase text-slate-300">
                    Requires Base Anchors
                  </span>
                </label>
                <HighlightedModeField
                  fieldId="minPlayersToStart"
                  className="flex items-center gap-1 transition-all"
                >
                  <span className="font-mono text-[10px] uppercase text-slate-400">Seats</span>
                  <Input
                    type="number"
                    min={1}
                    max={4}
                    value={draft.minSeats}
                    onChange={(e) => patchDraft({ minSeats: Math.max(1, Math.min(4, Number(e.target.value) || 2)) })}
                    className="h-7 w-12 px-1.5 font-mono text-xs bg-slate-950/75 border-slate-700"
                  />
                  <span className="text-slate-500">–</span>
                  <Input
                    type="number"
                    min={1}
                    max={4}
                    value={draft.maxSeats}
                    onChange={(e) => patchDraft({ maxSeats: Math.max(draft.minSeats, Math.min(4, Number(e.target.value) || 4)) })}
                    className="h-7 w-12 px-1.5 font-mono text-xs bg-slate-950/75 border-slate-700"
                  />
                </HighlightedModeField>
              </div>
            </div>
            <p className="font-mono text-[10px] text-slate-400">
              Leave all maps unchecked to allow every Arena map satisfying Base Anchor &amp; seat bounds, or click specific maps to lock this mode to an allowlist.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {arenaMaps.map((m) => {
                const selected = draft.compatibleMapIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMapId(m.id)}
                    className={cn(
                      'px-2.5 py-1 border font-mono text-[10px] cursor-pointer transition-colors',
                      selected
                        ? 'bg-purple-500/20 border-purple-400 text-purple-100'
                        : 'bg-slate-950/60 border-slate-700/80 text-slate-400 hover:border-slate-500'
                    )}
                  >
                    {m.name} ({m.baseCount ?? 0} bases)
                  </button>
                );
              })}
              {arenaMaps.length === 0 && (
                <span className="font-mono text-[10px] text-slate-500">No Arena maps found.</span>
              )}
            </div>
          </section>

          {/* Lobby Mode Card Showcase */}
          <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-1.5">
              <h4 className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
                Lobby Mode Card Vignette ({draft.showcaseUnits.length}/6 Units)
              </h4>
              <div className="flex items-center gap-2">
                <div
                  role="radiogroup"
                  aria-label="Lobby Showcase Scene"
                  className={cn(
                    'inline-flex gap-0.5 p-0.5 spa-chamfer-sm bg-slate-950/85 border',
                    isTopDirty('showcaseScene') ? 'border-amber-400/70' : 'border-slate-700/80'
                  )}
                >
                  {(
                    [
                      { value: 'battle', label: 'Battle' },
                      { value: 'logistics', label: 'Logistics' },
                      { value: 'siege', label: 'Siege' },
                    ] as const
                  ).map((opt) => {
                    const active = draft.showcaseScene === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => patchDraft({ showcaseScene: opt.value as SPAGameModeShowcaseScene })}
                        className={cn(
                          'h-6 px-2.5 spa-chamfer-sm font-mono text-[10px] uppercase spa-snap cursor-pointer',
                          active
                            ? 'bg-cyan-500/22 border border-cyan-400/60 text-cyan-200 font-bold'
                            : 'border border-transparent text-slate-400 hover:text-slate-100'
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {isTopDirty('showcaseScene') && savedSelected && (
                  <button
                    type="button"
                    title="Undo showcase scene change"
                    onClick={() => patchDraft({ showcaseScene: savedSelected.showcaseScene })}
                    className="h-6 px-1.5 spa-chamfer-sm bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-amber-200 cursor-pointer"
                  >
                    <RotateCcw className="size-3" />
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {showcaseCandidates.map((u) => {
                const active = draft.showcaseUnits.includes(u.unitClass);
                const sprite = getUnitSpriteUrl(u.unitClass);
                return (
                  <button
                    key={u.unitClass}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleShowcaseUnit(u.unitClass)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1 spa-chamfer-sm border font-mono text-[10px] cursor-pointer spa-snap',
                      active
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100 font-bold'
                        : 'bg-slate-950/60 border-slate-700/80 text-slate-400 hover:border-slate-500'
                    )}
                  >
                    {sprite && (
                      <img src={sprite} alt="" className="size-4 object-contain" draggable={false} />
                    )}
                    <span>{u.displayName || formatUnitClassName(u.unitClass)}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
