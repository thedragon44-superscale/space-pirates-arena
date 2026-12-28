// src/components/admin/SPAGameModesEditor.tsx
// Toonami Broadcast Deck Game Modes CRUD workstation inside SPAAdminDashboard Arena Config.
// Full dirty/undo stack, OKLCH ColorSwatchPicker, TacticalChipMatrix, TacticalSegmentedControl,
// ConfigHelpTrigger coverage, WorkbenchCommitBar, UnsavedChangesGuardDialog & AdminConfirmDialog.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useWorkspaceDirty } from '../../config/shellStore';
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
import { Textarea } from '@/components/ui/textarea';
import { ColorSwatchPicker } from '../common/color/ColorSwatchPicker';
import {
  AdminConfirmDialog,
  DeckButton,
  TacticalChipMatrix,
  type TacticalChipOption,
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSwitchRow,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useUndoStack,
} from './ui';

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
    accentColor: '#00e5ff',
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
      cargoBoxColorHex: '#00ff88',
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
      baseHealthIsResource: Boolean(m.rules.baseHealthIsResource),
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

const HOLDER_OPTIONS = [
  { value: 'base', label: 'Base' },
  { value: 'flagship', label: 'Flagship' },
] as const;

const TIEBREAKER_OPTIONS = [
  { value: 'highest_capital', label: 'Capital $' },
  { value: 'highest_base_hp', label: 'Base HP' },
  { value: 'sudden_death', label: 'Sudden Death' },
] as const;

const SHOWCASE_SCENE_OPTIONS: ReadonlyArray<{
  value: SPAGameModeShowcaseScene;
  label: string;
}> = [
  { value: 'battle', label: 'Battle' },
  { value: 'logistics', label: 'Logistics' },
  { value: 'siege', label: 'Siege' },
];

type PendingNavAction = { kind: 'select'; modeKey: string } | { kind: 'new' };

export const SPAGameModesEditor: React.FC<SPAGameModesEditorProps> = ({
  gameModes,
  units,
  onModesChanged,
}) => {
  const [selectedKey, setSelectedKey] = useState<string>(() => gameModes[0]?.modeKey ?? '');
  const draftStack = useUndoStack<SPAGameMode | null>(
    gameModes[0] ? cloneMode(gameModes[0]) : null
  );
  const draft = draftStack.state;

  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [pendingNav, setPendingNav] = useState<PendingNavAction | null>(null);

  useEffect(() => {
    let active = true;
    const loadArenaMaps = (forceRefresh: boolean) => {
      fetchMaps('arena', false, forceRefresh, true)
        .then((list) => {
          if (active) setArenaMaps(list);
        })
        .catch(() => {
          if (active) setArenaMaps([]);
        });
    };
    loadArenaMaps(false);
    const onConfigUpdated = () => loadArenaMaps(true);
    window.addEventListener('spa:config-updated', onConfigUpdated);
    return () => {
      active = false;
      window.removeEventListener('spa:config-updated', onConfigUpdated);
    };
  }, []);

  const pendingCreatedKeyRef = useRef<string | null>(null);
  const lastSyncedKeyRef = useRef<string>(gameModes[0]?.modeKey ?? '');
  const dirtyFieldCountRef = useRef<number>(0);

  useEffect(() => {
    if (isCreatingNew) return;
    const pendingKey = pendingCreatedKeyRef.current;
    if (pendingKey) {
      const pendingFound = gameModes.find((m) => m.modeKey === pendingKey);
      if (!pendingFound) {
        return;
      }
      pendingCreatedKeyRef.current = null;
      lastSyncedKeyRef.current = pendingFound.modeKey;
      setSelectedKey(pendingFound.modeKey);
      draftStack.reset(cloneMode(pendingFound));
      return;
    }
    const exactMatch = gameModes.find((m) => m.modeKey === selectedKey) ?? null;
    const keyChanged = selectedKey !== lastSyncedKeyRef.current;
    if (exactMatch) {
      // Preserve uncommitted edits when gameModes prop refreshes for the currently selected mode
      if (!keyChanged && (dirtyFieldCountRef.current > 0 || draftStack.canUndo)) {
        return;
      }
      lastSyncedKeyRef.current = exactMatch.modeKey;
      draftStack.reset(cloneMode(exactMatch));
      return;
    }
    const fallback = gameModes[0] ?? null;
    if (fallback) {
      lastSyncedKeyRef.current = fallback.modeKey;
      setSelectedKey(fallback.modeKey);
      draftStack.reset(cloneMode(fallback));
    } else {
      lastSyncedKeyRef.current = '';
      draftStack.reset(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameModes, selectedKey, isCreatingNew]);

  const savedSelected = useMemo(
    () => (isCreatingNew ? null : gameModes.find((m) => m.modeKey === selectedKey) ?? null),
    [gameModes, selectedKey, isCreatingNew]
  );

  const isRuleDirty = <K extends keyof SPAGameMode['rules']>(key: K): boolean =>
    Boolean(savedSelected && draft && draft.rules[key] !== savedSelected.rules[key]);

  const isWinDirty = <K extends keyof SPAGameMode['winConditions']>(key: K): boolean =>
    Boolean(
      savedSelected && draft && draft.winConditions[key] !== savedSelected.winConditions[key]
    );

  const isTopDirty = <K extends keyof SPAGameMode>(key: K): boolean =>
    Boolean(savedSelected && draft && draft[key] !== savedSelected[key]);

  const fmtNumDelta = (savedVal: number | undefined, curVal: number | undefined): string => {
    const a = savedVal ?? 0;
    const b = curVal ?? 0;
    const diff = b - a;
    return `${a}→${b} (${diff > 0 ? `+${diff}` : diff})`;
  };

  const dirtyFieldCount = useMemo(() => {
    if (!draft) return 0;
    if (isCreatingNew) return 1;
    if (!savedSelected) return 0;
    let count = 0;
    if (draft.displayName !== savedSelected.displayName) count++;
    if (draft.description !== savedSelected.description) count++;
    if (draft.accentColor !== savedSelected.accentColor) count++;
    if (draft.displayOrder !== savedSelected.displayOrder) count++;
    if (draft.isEnabled !== savedSelected.isEnabled) count++;
    if (draft.requiresBaseAnchors !== savedSelected.requiresBaseAnchors) count++;
    if (draft.minSeats !== savedSelected.minSeats) count++;
    if (draft.maxSeats !== savedSelected.maxSeats) count++;
    if (draft.showcaseScene !== savedSelected.showcaseScene) count++;
    if (JSON.stringify(draft.compatibleMapIds) !== JSON.stringify(savedSelected.compatibleMapIds)) {
      count++;
    }
    if (JSON.stringify(draft.showcaseUnits) !== JSON.stringify(savedSelected.showcaseUnits)) {
      count++;
    }
    for (const k of Object.keys(draft.rules) as Array<keyof SPAGameMode['rules']>) {
      if (draft.rules[k] !== savedSelected.rules[k]) count++;
    }
    for (const k of Object.keys(draft.winConditions) as Array<keyof SPAGameMode['winConditions']>) {
      if (draft.winConditions[k] !== savedSelected.winConditions[k]) count++;
    }
    return count;
  }, [isCreatingNew, savedSelected, draft]);

  dirtyFieldCountRef.current = dirtyFieldCount;

  useWorkspaceDirty('game-modes', dirtyFieldCount);

  const patchDraft = useCallback(
    (patch: Partial<SPAGameMode>) => {
      draftStack.push((prev) => (prev ? { ...prev, ...patch } : prev));
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [draftStack]
  );

  const patchRules = useCallback(
    (patch: Partial<SPAGameMode['rules']>) => {
      draftStack.push((prev) => (prev ? { ...prev, rules: { ...prev.rules, ...patch } } : prev));
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [draftStack]
  );

  const patchWin = useCallback(
    (patch: Partial<SPAGameMode['winConditions']>) => {
      draftStack.push((prev) =>
        prev ? { ...prev, winConditions: { ...prev.winConditions, ...patch } } : prev
      );
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [draftStack]
  );

  const executeNav = (action: PendingNavAction) => {
    pendingCreatedKeyRef.current = null;
    setStatusMsg(null);
    setErrorMsg(null);
    if (action.kind === 'select') {
      const target = gameModes.find((m) => m.modeKey === action.modeKey) ?? null;
      setIsCreatingNew(false);
      setSelectedKey(action.modeKey);
      lastSyncedKeyRef.current = action.modeKey;
      draftStack.reset(target ? cloneMode(target) : null);
    } else {
      const nextOrder =
        gameModes.reduce((max, m) => Math.max(max, m.displayOrder || 0), 0) + 10;
      const fresh = createBlankMode(nextOrder);
      setIsCreatingNew(true);
      setSelectedKey('');
      lastSyncedKeyRef.current = '';
      draftStack.reset(fresh);
    }
  };

  const handleSelectMode = (modeKey: string) => {
    if (!isCreatingNew && modeKey === selectedKey) return;
    if (dirtyFieldCount > 0) {
      setPendingNav({ kind: 'select', modeKey });
      return;
    }
    executeNav({ kind: 'select', modeKey });
  };

  const handleNewMode = () => {
    if (dirtyFieldCount > 0) {
      setPendingNav({ kind: 'new' });
      return;
    }
    executeNav({ kind: 'new' });
  };

  const handleDiscard = () => {
    setStatusMsg(null);
    setErrorMsg(null);
    if (isCreatingNew) {
      const fallback = gameModes[0] ?? null;
      setIsCreatingNew(false);
      if (fallback) {
        setSelectedKey(fallback.modeKey);
        draftStack.reset(cloneMode(fallback));
      } else {
        draftStack.reset(null);
      }
      return;
    }
    if (savedSelected) {
      draftStack.reset(cloneMode(savedSelected));
    }
  };

  const handleSave = async (): Promise<boolean> => {
    if (!draft) return false;
    const trimmedKey = draft.modeKey.trim();
    const trimmedName = draft.displayName.trim();
    if (!trimmedKey || !trimmedName) {
      setErrorMsg('Mode Key and Display Name are required.');
      return false;
    }
    if (isCreatingNew && gameModes.some((m) => m.modeKey === trimmedKey)) {
      setErrorMsg(
        `Mode Key "${trimmedKey}" already exists. Choose a unique key instead of overwriting an existing mode.`
      );
      return false;
    }
    if (draft.rules.startingResource > draft.rules.maxResourceMeter) {
      setErrorMsg(
        `Starting Capital ($${draft.rules.startingResource}) cannot exceed Victory Goal ($${draft.rules.maxResourceMeter}).`
      );
      return false;
    }
    if (
      !draft.rules.spawnBase &&
      (draft.rules.resourceHolder === 'base' || draft.rules.harvesterDeliveryTarget === 'base')
    ) {
      setErrorMsg(
        'Spawn Base is disabled: Resource Holder and Harvester Delivery Target cannot be set to "Base".'
      );
      return false;
    }
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await adminSaveSPAGameMode({
        ...draft,
        modeKey: trimmedKey,
        displayName: trimmedName,
      });
      pendingCreatedKeyRef.current = res.mode.modeKey;
      setSelectedKey(res.mode.modeKey);
      draftStack.reset(cloneMode(res.mode));
      await onModesChanged();
      setIsCreatingNew(false);
      setStatusMsg(`Saved game mode "${res.mode.displayName}".`);
      return true;
    } catch (err) {
      pendingCreatedKeyRef.current = null;
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save game mode');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!draft || draft.isBuiltin || isCreatingNew) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await adminDeleteSPAGameMode(draft.modeKey);
      setDeleteDialogOpen(false);
      setSelectedKey('');
      await onModesChanged();
      setStatusMsg(`Deleted game mode "${draft.displayName}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete game mode');
    } finally {
      setBusy(false);
    }
  };

  const mapChipOptions = useMemo<TacticalChipOption[]>(
    () =>
      arenaMaps.map((m) => ({
        value: String(m.id),
        label: m.name,
        badge: `${m.baseCount ?? 0} BASES`,
        dotColor: '#00e5ff',
      })),
    [arenaMaps]
  );

  const showcaseChipOptions = useMemo<TacticalChipOption[]>(
    () =>
      Object.values(units)
        .filter((u) => !u.isBase || u.unitClass === 'flagship')
        .sort(
          (a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)
        )
        .map((u) => ({
          value: u.unitClass,
          label: u.displayName || formatUnitClassName(u.unitClass),
          badge: `W${u.weightClass}`,
          iconUrl: getUnitSpriteUrl(u.unitClass) || undefined,
        })),
    [units]
  );

  const mapsDirty = Boolean(
    savedSelected &&
      draft &&
      JSON.stringify(draft.compatibleMapIds) !== JSON.stringify(savedSelected.compatibleMapIds)
  );
  const showcaseUnitsDirty = Boolean(
    savedSelected &&
      draft &&
      JSON.stringify(draft.showcaseUnits) !== JSON.stringify(savedSelected.showcaseUnits)
  );

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      {/* Top Mode Tab Strip */}
      <div className="shrink-0 z-20 min-h-12 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {gameModes.map((m) => {
            const active = !isCreatingNew && selectedKey === m.modeKey;
            return (
              <button
                key={m.modeKey}
                type="button"
                onClick={() => handleSelectMode(m.modeKey)}
                className={cn(
                  'h-8 px-3 inline-flex items-center gap-2 rounded-none border-2 font-mono text-[11px] font-bold uppercase tracking-wide cursor-pointer spa-snap',
                  active
                    ? 'bg-[var(--spa-cyan)] border-[var(--spa-cyan)] text-[#06070a]'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-[var(--spa-text-primary)]'
                )}
              >
                <span
                  className={cn('size-2.5 shrink-0', active && 'border border-[#06070a]')}
                  style={{ backgroundColor: m.accentColor }}
                />
                <span>{m.displayName}</span>
                {m.isBuiltin && (
                  <span
                    className={cn(
                      'px-1 py-0.5 text-[8px] font-bold uppercase',
                      active
                        ? 'bg-[#06070a]/20 text-[#06070a]'
                        : 'bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                    )}
                  >
                    CORE
                  </span>
                )}
                {!m.isEnabled && (
                  <span className="px-1 py-0.5 text-[8px] font-bold uppercase bg-[var(--spa-danger-dim)] border border-[var(--spa-danger)] text-[var(--spa-danger)]">
                    OFF
                  </span>
                )}
              </button>
            );
          })}

          {isCreatingNew && draft && (
            <div className="h-8 px-3 inline-flex items-center gap-2 rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a] font-mono text-[11px] font-bold uppercase">
              <span
                className="size-2.5 shrink-0 border border-[#06070a]"
                style={{ backgroundColor: draft.accentColor }}
              />
              <span>{draft.displayName || 'NEW MODE'} *</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isCreatingNew && draft && !draft.isBuiltin && (
            <DeckButton
              type="button"
              variant="danger"
              size="md"
              disabled={busy}
              onClick={() => setDeleteDialogOpen(true)}
            >
              <Trash2 className="size-3.5" />
              <span>Delete</span>
            </DeckButton>
          )}
          <DeckButton type="button" variant="primary" size="md" onClick={handleNewMode}>
            <Plus className="size-3.5" />
            <span>New Mode</span>
          </DeckButton>
        </div>
      </div>

      {/* Scrollable Editor Deck */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
        <div className="max-w-7xl mx-auto w-full flex flex-col gap-4 pb-2">
          {!draft ? (
            <div className="py-16 text-center font-mono text-xs text-[var(--spa-text-muted)]">
              Select a Game Mode or create a new one.
            </div>
          ) : (
            <>
              {/* 1. Identity & Metadata */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                    {isCreatingNew
                      ? '1. Create New Game Mode'
                      : `1. Mode Identity · ${draft.displayName}`}
                  </h3>
                  <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-text-muted)]">
                    KEY: <span className="text-[var(--spa-text-primary)]">{draft.modeKey}</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <TacticalField
                    label="Display Name"
                    className="md:col-span-4"
                    dirty={isTopDirty('displayName')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () => patchDraft({ displayName: savedSelected.displayName })
                        : undefined
                    }
                  >
                    <input
                      type="text"
                      value={draft.displayName}
                      maxLength={64}
                      onChange={(e) => patchDraft({ displayName: e.target.value })}
                      className={cn(
                        'spa-input-deck h-8 w-full px-2.5 text-xs font-semibold',
                        isTopDirty('displayName') && 'border-l-4 border-l-[var(--spa-amber)]'
                      )}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Mode Key (Slug)"
                    className="md:col-span-3"
                    locked={!isCreatingNew}
                    lockedReason="Mode key is immutable after creation"
                  >
                    <input
                      type="text"
                      value={draft.modeKey}
                      disabled={!isCreatingNew}
                      maxLength={48}
                      onChange={(e) =>
                        patchDraft({
                          modeKey: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
                        })
                      }
                      className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs disabled:opacity-55"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Accent Color"
                    className="md:col-span-2"
                    dirty={isTopDirty('accentColor')}
                    delta={
                      savedSelected
                        ? `${savedSelected.accentColor}→${draft.accentColor}`
                        : undefined
                    }
                    onUndo={
                      savedSelected
                        ? () => patchDraft({ accentColor: savedSelected.accentColor })
                        : undefined
                    }
                  >
                    <ColorSwatchPicker
                      value={draft.accentColor}
                      onChange={(hex) => patchDraft({ accentColor: hex })}
                      title="Game Mode Accent Color"
                      ariaLabel="Game Mode Accent Color"
                      showHexLabel
                      onReset={
                        savedSelected
                          ? () => patchDraft({ accentColor: savedSelected.accentColor })
                          : undefined
                      }
                      className="h-8 w-full rounded-none border-2"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Sort Order"
                    className="md:col-span-1"
                    dirty={isTopDirty('displayOrder')}
                    delta={fmtNumDelta(savedSelected?.displayOrder, draft.displayOrder)}
                    onUndo={
                      savedSelected
                        ? () => patchDraft({ displayOrder: savedSelected.displayOrder })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={999}
                      step={5}
                      integer
                      size="md"
                      dirty={isTopDirty('displayOrder')}
                      value={draft.displayOrder}
                      onCommit={(v) => patchDraft({ displayOrder: v })}
                    />
                  </TacticalField>

                  <div className="md:col-span-2 pt-5">
                    <TacticalSwitchRow
                      label="Enabled"
                      size="sm"
                      accent="emerald"
                      checked={draft.isEnabled}
                      dirty={isTopDirty('isEnabled')}
                      baselineChecked={savedSelected?.isEnabled}
                      onCheckedChange={(v) => patchDraft({ isEnabled: v })}
                      onUndo={
                        savedSelected
                          ? () => patchDraft({ isEnabled: savedSelected.isEnabled })
                          : undefined
                      }
                    />
                  </div>
                </div>

                <TacticalField
                  label="Lobby Description"
                  dirty={isTopDirty('description')}
                  delta="MOD"
                  onUndo={
                    savedSelected
                      ? () => patchDraft({ description: savedSelected.description })
                      : undefined
                  }
                >
                  <Textarea
                    rows={2}
                    value={draft.description}
                    onChange={(e) => patchDraft({ description: e.target.value })}
                    placeholder="Concise mode briefing shown on the Arena lobby card..."
                    className={cn(
                      'spa-input-deck min-h-[58px] w-full px-2.5 py-2 font-mono text-xs resize-y',
                      isTopDirty('description') && 'border-l-4 border-l-[var(--spa-amber)]'
                    )}
                  />
                </TacticalField>
              </section>

              {/* 2. Win Conditions & Spawn Rules */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                  <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)] border-b-2 border-[var(--spa-border-dim)] pb-1.5">
                    2. Win Conditions &amp; Elimination
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        ['enableBaseDestructionVictory', 'Base Destruction Victory', 'enableBaseDestructionVictory'],
                        ['enableFlagshipEliminationVictory', 'Flagship Kill Eliminates', undefined],
                        ['enableCapitalVictory', 'Capital Goal Victory', 'enableCapitalVictory'],
                        ['enableBankruptcyElimination', 'Bankruptcy Elimination', 'enableBankruptcyElimination'],
                      ] as const
                    ).map(([key, label, helpKey]) => (
                      <TacticalSwitchRow
                        key={key}
                        fieldId={helpKey}
                        helpKey={helpKey}
                        label={label}
                        size="sm"
                        accent="amber"
                        checked={draft.winConditions[key]}
                        dirty={isWinDirty(key)}
                        baselineChecked={savedSelected?.winConditions[key]}
                        onCheckedChange={(v) => patchWin({ [key]: v })}
                        onUndo={
                          savedSelected
                            ? () => patchWin({ [key]: savedSelected.winConditions[key] })
                            : undefined
                        }
                      />
                    ))}
                  </div>
                </section>

                <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                  <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)] border-b-2 border-[var(--spa-border-dim)] pb-1.5">
                    3. Spawn &amp; Resource Holder Rules
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        ['spawnBase', 'Spawn Base', undefined],
                        ['spawnFlagship', 'Spawn Flagship', undefined],
                        ['baseHealthIsResource', 'Base Health = Held Capital', undefined],
                        ['basePointDefenseEnabled', 'Base Point-Defense', 'basePointDefenseEnabled'],
                        ['flagshipLossLocksDeploy', 'Lock Deploy on Flagship Loss', undefined],
                        ['flagshipLossDefersToBase', 'Defer Fleet to Base on Loss', undefined],
                      ] as const
                    ).map(([key, label, helpKey]) => (
                      <TacticalSwitchRow
                        key={key}
                        fieldId={helpKey}
                        helpKey={helpKey}
                        label={label}
                        size="sm"
                        accent="emerald"
                        checked={draft.rules[key]}
                        dirty={isRuleDirty(key)}
                        baselineChecked={savedSelected?.rules[key]}
                        onCheckedChange={(v) => patchRules({ [key]: v })}
                        onUndo={
                          savedSelected
                            ? () => patchRules({ [key]: savedSelected.rules[key] })
                            : undefined
                        }
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <TacticalField
                      label="Resource Holder"
                      dirty={isRuleDirty('resourceHolder')}
                      delta={
                        savedSelected
                          ? `${savedSelected.rules.resourceHolder}→${draft.rules.resourceHolder}`
                          : undefined
                      }
                      onUndo={
                        savedSelected
                          ? () => patchRules({ resourceHolder: savedSelected.rules.resourceHolder })
                          : undefined
                      }
                    >
                      <TacticalSegmentedControl
                        value={draft.rules.resourceHolder}
                        onValueChange={(next) => patchRules({ resourceHolder: next })}
                        options={HOLDER_OPTIONS}
                        accent="emerald"
                        size="sm"
                        fullWidth
                        ariaLabel="Resource Holder"
                      />
                    </TacticalField>

                    <TacticalField
                      label="Harvester Delivery Target"
                      dirty={isRuleDirty('harvesterDeliveryTarget')}
                      delta={
                        savedSelected
                          ? `${savedSelected.rules.harvesterDeliveryTarget}→${draft.rules.harvesterDeliveryTarget}`
                          : undefined
                      }
                      onUndo={
                        savedSelected
                          ? () =>
                              patchRules({
                                harvesterDeliveryTarget:
                                  savedSelected.rules.harvesterDeliveryTarget,
                              })
                          : undefined
                      }
                    >
                      <TacticalSegmentedControl
                        value={draft.rules.harvesterDeliveryTarget}
                        onValueChange={(next) => patchRules({ harvesterDeliveryTarget: next })}
                        options={HOLDER_OPTIONS}
                        accent="emerald"
                        size="sm"
                        fullWidth
                        ariaLabel="Harvester Delivery Target"
                      />
                    </TacticalField>
                  </div>
                </section>
              </div>

              {/* 4. Economy, Timer & Base-Defense Rules */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)] border-b-2 border-[var(--spa-border-dim)] pb-1.5">
                  4. Economy, Timer &amp; Base-Defense Rules
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  <TacticalField
                    fieldId="startingResource"
                    helpKey="startingResource"
                    label="Starting Capital"
                    dirty={isRuleDirty('startingResource')}
                    delta={fmtNumDelta(savedSelected?.rules.startingResource, draft.rules.startingResource)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ startingResource: savedSelected.rules.startingResource })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={50}
                      step={50}
                      integer
                      unit="$"
                      scrubbable
                      dirty={isRuleDirty('startingResource')}
                      value={draft.rules.startingResource}
                      onCommit={(v) => patchRules({ startingResource: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="maxResourceMeter"
                    helpKey="maxResourceMeter"
                    label="Victory Goal"
                    dirty={isRuleDirty('maxResourceMeter')}
                    delta={fmtNumDelta(savedSelected?.rules.maxResourceMeter, draft.rules.maxResourceMeter)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ maxResourceMeter: savedSelected.rules.maxResourceMeter })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={100}
                      step={100}
                      integer
                      unit="$"
                      scrubbable
                      dirty={isRuleDirty('maxResourceMeter')}
                      value={draft.rules.maxResourceMeter}
                      onCommit={(v) => patchRules({ maxResourceMeter: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="passiveCapitalPerSec"
                    helpKey="passiveCapitalPerSec"
                    label="Passive Income"
                    dirty={isRuleDirty('passiveCapitalPerSec')}
                    delta={fmtNumDelta(savedSelected?.rules.passiveCapitalPerSec, draft.rules.passiveCapitalPerSec)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ passiveCapitalPerSec: savedSelected.rules.passiveCapitalPerSec ?? 0 })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={1}
                      integer
                      unit="$/s"
                      scrubbable
                      dirty={isRuleDirty('passiveCapitalPerSec')}
                      value={draft.rules.passiveCapitalPerSec ?? 0}
                      onCommit={(v) => patchRules({ passiveCapitalPerSec: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="maxActiveUnitsPerSeat"
                    helpKey="maxActiveUnitsPerSeat"
                    label="Unit Cap / Seat"
                    dirty={isRuleDirty('maxActiveUnitsPerSeat')}
                    delta={fmtNumDelta(savedSelected?.rules.maxActiveUnitsPerSeat, draft.rules.maxActiveUnitsPerSeat)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ maxActiveUnitsPerSeat: savedSelected.rules.maxActiveUnitsPerSeat })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={1}
                      max={120}
                      step={1}
                      integer
                      unit="cap"
                      scrubbable
                      dirty={isRuleDirty('maxActiveUnitsPerSeat')}
                      value={draft.rules.maxActiveUnitsPerSeat}
                      onCommit={(v) => patchRules({ maxActiveUnitsPerSeat: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="matchTimeLimitSec"
                    helpKey="matchTimeLimitSec"
                    label="Time Limit (0 = ∞)"
                    dirty={isRuleDirty('matchTimeLimitSec')}
                    delta={fmtNumDelta(savedSelected?.rules.matchTimeLimitSec, draft.rules.matchTimeLimitSec)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ matchTimeLimitSec: Math.max(0, savedSelected.rules.matchTimeLimitSec ?? 0) })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={30}
                      integer
                      unit="s"
                      scrubbable
                      dirty={isRuleDirty('matchTimeLimitSec')}
                      value={Math.max(0, draft.rules.matchTimeLimitSec ?? 0)}
                      onCommit={(v) => patchRules({ matchTimeLimitSec: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="tiebreakerMode"
                    helpKey="tiebreakerMode"
                    label="Tiebreaker Rule"
                    className="col-span-2"
                    dirty={isRuleDirty('tiebreakerMode')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              tiebreakerMode: savedSelected.rules.tiebreakerMode || 'highest_capital',
                            })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.rules.tiebreakerMode || 'highest_capital'}
                      onValueChange={(next) => patchRules({ tiebreakerMode: next })}
                      options={TIEBREAKER_OPTIONS}
                      accent="cyan"
                      size="sm"
                      fullWidth
                      ariaLabel="Tiebreaker Mode"
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="baseSafeZoneRadius"
                    helpKey="baseSafeZoneRadius"
                    label="Safe Zone Radius"
                    dirty={isRuleDirty('baseSafeZoneRadius')}
                    delta={fmtNumDelta(savedSelected?.rules.baseSafeZoneRadius, draft.rules.baseSafeZoneRadius)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ baseSafeZoneRadius: savedSelected.rules.baseSafeZoneRadius ?? 0 })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={15}
                      unit="px"
                      scrubbable
                      dirty={isRuleDirty('baseSafeZoneRadius')}
                      value={draft.rules.baseSafeZoneRadius ?? 0}
                      onCommit={(v) => patchRules({ baseSafeZoneRadius: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="baseRaidDamagePerDrop"
                    helpKey="baseRaidDamagePerDrop"
                    label="Raid Dmg / Drop"
                    dirty={isRuleDirty('baseRaidDamagePerDrop')}
                    delta={fmtNumDelta(savedSelected?.rules.baseRaidDamagePerDrop, draft.rules.baseRaidDamagePerDrop)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ baseRaidDamagePerDrop: savedSelected.rules.baseRaidDamagePerDrop })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={100}
                      unit="dmg"
                      scrubbable
                      dirty={isRuleDirty('baseRaidDamagePerDrop')}
                      value={draft.rules.baseRaidDamagePerDrop}
                      onCommit={(v) => patchRules({ baseRaidDamagePerDrop: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="baseRaidCargoValue"
                    helpKey="baseRaidCargoValue"
                    label="Raid Cargo Value"
                    dirty={isRuleDirty('baseRaidCargoValue')}
                    delta={fmtNumDelta(savedSelected?.rules.baseRaidCargoValue, draft.rules.baseRaidCargoValue)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ baseRaidCargoValue: savedSelected.rules.baseRaidCargoValue })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={25}
                      unit="$"
                      scrubbable
                      dirty={isRuleDirty('baseRaidCargoValue')}
                      value={draft.rules.baseRaidCargoValue}
                      onCommit={(v) => patchRules({ baseRaidCargoValue: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="cargoBoxColorHex"
                    helpKey="cargoBoxColorHex"
                    label="Cargo Box Color"
                    dirty={isRuleDirty('cargoBoxColorHex')}
                    delta={
                      savedSelected
                        ? `${savedSelected.rules.cargoBoxColorHex}→${draft.rules.cargoBoxColorHex}`
                        : undefined
                    }
                    onUndo={
                      savedSelected
                        ? () => patchRules({ cargoBoxColorHex: savedSelected.rules.cargoBoxColorHex })
                        : undefined
                    }
                  >
                    <ColorSwatchPicker
                      value={draft.rules.cargoBoxColorHex || '#00ff88'}
                      onChange={(hex) => patchRules({ cargoBoxColorHex: hex })}
                      title="Cargo Box Color"
                      ariaLabel="Cargo Box Color"
                      showHexLabel
                      onReset={
                        savedSelected
                          ? () => patchRules({ cargoBoxColorHex: savedSelected.rules.cargoBoxColorHex })
                          : undefined
                      }
                      className="h-7 w-full rounded-none border-2"
                    />
                  </TacticalField>
                </div>
              </section>

              {/* 5. Map Compatibility */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <div className="flex items-center gap-2">
                    <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-magenta)]">
                      5. Map Compatibility
                    </h4>
                    <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                      ({draft.compatibleMapIds.length === 0 ? 'All Matching Maps' : `${draft.compatibleMapIds.length} Allowlisted`})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <TacticalSwitchRow
                      label="Requires Base Anchors"
                      size="sm"
                      accent="magenta"
                      checked={draft.requiresBaseAnchors}
                      dirty={isTopDirty('requiresBaseAnchors')}
                      baselineChecked={savedSelected?.requiresBaseAnchors}
                      onCheckedChange={(v) => patchDraft({ requiresBaseAnchors: v })}
                      onUndo={
                        savedSelected
                          ? () => patchDraft({ requiresBaseAnchors: savedSelected.requiresBaseAnchors })
                          : undefined
                      }
                    />

                    <div className="flex items-center gap-2">
                      <TacticalField
                        fieldId="minPlayersToStart"
                        helpKey="minPlayersToStart"
                        label="Min Seats"
                        className="w-24"
                        dirty={isTopDirty('minSeats')}
                        delta={fmtNumDelta(savedSelected?.minSeats, draft.minSeats)}
                        onUndo={
                          savedSelected
                            ? () => patchDraft({ minSeats: savedSelected.minSeats })
                            : undefined
                        }
                      >
                        <TacticalNumberInput
                          min={1}
                          max={4}
                          step={1}
                          integer
                          dirty={isTopDirty('minSeats')}
                          value={draft.minSeats}
                          onCommit={(v) =>
                            patchDraft({
                              minSeats: v,
                              maxSeats: Math.max(v, draft.maxSeats),
                            })
                          }
                        />
                      </TacticalField>

                      <TacticalField
                        label="Max Seats"
                        className="w-24"
                        dirty={isTopDirty('maxSeats')}
                        delta={fmtNumDelta(savedSelected?.maxSeats, draft.maxSeats)}
                        onUndo={
                          savedSelected
                            ? () => patchDraft({ maxSeats: savedSelected.maxSeats })
                            : undefined
                        }
                      >
                        <TacticalNumberInput
                          min={draft.minSeats}
                          max={4}
                          step={1}
                          integer
                          dirty={isTopDirty('maxSeats')}
                          value={draft.maxSeats}
                          onCommit={(v) => patchDraft({ maxSeats: v })}
                        />
                      </TacticalField>
                    </div>
                  </div>
                </div>

                <p className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                  Leave all maps unselected to allow every Arena map satisfying Base Anchor &amp;
                  seat bounds, or select specific maps to lock this mode to an allowlist.
                </p>

                <TacticalField
                  label="Arena Map Allowlist"
                  dirty={mapsDirty}
                  delta="MOD"
                  onUndo={
                    savedSelected
                      ? () => patchDraft({ compatibleMapIds: [...savedSelected.compatibleMapIds] })
                      : undefined
                  }
                >
                  <TacticalChipMatrix
                    label="COMPATIBLE MAPS"
                    options={mapChipOptions}
                    selectedValues={draft.compatibleMapIds.map(String)}
                    onChange={(next) =>
                      patchDraft({
                        compatibleMapIds: next
                          .map((s) => Number(s))
                          .filter((n) => Number.isFinite(n)),
                      })
                    }
                    accent="magenta"
                    columnsClassName="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                    emptyText="No Arena maps found."
                  />
                </TacticalField>
              </section>

              {/* 6. Lobby Mode Card Vignette */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                    6. Lobby Mode Card Vignette
                  </h4>
                  <TacticalField
                    label="Showcase Scene"
                    dirty={isTopDirty('showcaseScene')}
                    delta={
                      savedSelected
                        ? `${savedSelected.showcaseScene}→${draft.showcaseScene}`
                        : undefined
                    }
                    onUndo={
                      savedSelected
                        ? () => patchDraft({ showcaseScene: savedSelected.showcaseScene })
                        : undefined
                    }
                    className="min-w-[260px]"
                  >
                    <TacticalSegmentedControl
                      value={draft.showcaseScene}
                      onValueChange={(next) => patchDraft({ showcaseScene: next })}
                      options={SHOWCASE_SCENE_OPTIONS}
                      accent="cyan"
                      size="sm"
                      fullWidth
                      ariaLabel="Lobby Showcase Scene"
                    />
                  </TacticalField>
                </div>

                <TacticalField
                  label="Showcase Fleet Units"
                  dirty={showcaseUnitsDirty}
                  delta="MOD"
                  onUndo={
                    savedSelected
                      ? () => patchDraft({ showcaseUnits: [...savedSelected.showcaseUnits] })
                      : undefined
                  }
                >
                  <TacticalChipMatrix
                    label="VIGNETTE UNITS"
                    options={showcaseChipOptions}
                    selectedValues={draft.showcaseUnits}
                    onChange={(next) => patchDraft({ showcaseUnits: next })}
                    maxSelected={6}
                    accent="cyan"
                    columnsClassName="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
                    emptyText="No eligible showcase units."
                  />
                </TacticalField>
              </section>
            </>
          )}
        </div>
      </div>

      {/* Docked Commit Bar */}
      <WorkbenchCommitBar
        alwaysVisible
        dirtyCount={dirtyFieldCount}
        saving={busy}
        statusMessage={statusMsg}
        errorMessage={errorMsg}
        onDismissToast={() => {
          setStatusMsg(null);
          setErrorMsg(null);
        }}
        canUndo={draftStack.canUndo}
        onUndo={() => draftStack.undo()}
        onDiscard={handleDiscard}
        onCommit={() => void handleSave()}
        commitLabel={isCreatingNew ? 'CREATE MODE' : 'COMMIT MODE'}
        hotkeysDisabled={deleteDialogOpen || pendingNav !== null}
      />

      <AdminConfirmDialog
        open={deleteDialogOpen && Boolean(draft)}
        accent="danger"
        title="Delete Custom Game Mode"
        description="Permanently delete this custom Game Mode from PostgreSQL. Existing lobbies using this mode will fall back to default."
        impactItems={
          draft
            ? [
                { label: 'Display Name', value: draft.displayName, tone: 'danger' },
                { label: 'Mode Key', value: draft.modeKey },
              ]
            : undefined
        }
        confirmLabel="Delete Mode"
        busy={busy}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handleDelete()}
      />

      <UnsavedChangesGuardDialog
        open={pendingNav !== null}
        title="Unsaved Game Mode Changes"
        description={`Game Mode "${draft?.displayName || 'Mode'}" has ${dirtyFieldCount} uncommitted ${dirtyFieldCount === 1 ? 'change' : 'changes'}. Save or discard before switching?`}
        saving={busy}
        onCancel={() => setPendingNav(null)}
        onDiscardAndContinue={() => {
          const act = pendingNav;
          setPendingNav(null);
          if (act) executeNav(act);
        }}
        onSaveAndContinue={async () => {
          const act = pendingNav;
          const ok = await handleSave();
          if (ok && act) {
            setPendingNav(null);
            executeNav(act);
          }
        }}
      />
    </div>
  );
};
