// src/components/admin/spaAdmin/rulesets/RulesetEditorPanel.tsx
// Ruleset profile editor workbench: undo stack, hydration, CRUD/clone/activate/delete, and dialogs.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspaceDirty } from '../../../../config/shellStore';
import { MapDefinition } from '../../../../services/mapService';
import {
  SPAAdminConfigResponse,
  SPARuleset,
  SPATuningConfig,
  adminActivateSPARuleset,
  adminDeleteSPARuleset,
  adminUpdateSPARuleset,
} from '../../../../services/spaService';
import { useAdminAudioStore } from '../../../../stores/useAdminAudioStore';
import { TelemetryWell } from '@/components/ui/tactical';
import {
  AdminConfirmDialog,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useUndoStack,
} from '../../ui';
import {
  type SelectOpt,
  clampRulesetDraft,
  countRulesetChanges,
  normalizeRuleset,
} from '../spaAdminUtils';
import { RulesetCoreLawsSection } from './RulesetCoreLawsSection';
import { RulesetProfileBar } from './RulesetProfileBar';
import { RulesetRematchAudioSection } from './RulesetRematchAudioSection';
import { RulesetTuningSection } from './RulesetTuningSection';

export interface RulesetEditorPanelProps {
  spaAdminConfig: SPAAdminConfigResponse;
  arenaMaps: MapDefinition[];
  error: string | null;
  externalModalOpen: boolean;
  onRefreshConfig: () => Promise<void>;
  onOpenGameModes: () => void;
  onDirtyStateChange: (info: { count: number; draftName: string }) => void;
  onModalOpenChange: (open: boolean) => void;
}

export const RulesetEditorPanel: React.FC<RulesetEditorPanelProps> = ({
  spaAdminConfig,
  arenaMaps,
  error,
  externalModalOpen,
  onRefreshConfig,
  onOpenGameModes,
  onDirtyStateChange,
  onModalOpenChange,
}) => {
  const [selectedRulesetId, setSelectedRulesetId] = useState<number>(
    () => spaAdminConfig.ruleset.rulesetId
  );
  const draftStack = useUndoStack<SPARuleset | null>(null);
  const rulesetDraft = draftStack.state;

  const [clonePopoverOpen, setClonePopoverOpen] = useState<boolean>(false);
  const [cloneName, setCloneName] = useState<string>('');
  const [savingRuleset, setSavingRuleset] = useState<boolean>(false);
  const [rulesetMsg, setRulesetMsg] = useState<string | null>(null);
  const [rulesetErr, setRulesetErr] = useState<string | null>(null);
  const [pendingRulesetId, setPendingRulesetId] = useState<number | null>(null);
  const [confirmAction, setConfirmAction] = useState<'delete' | 'activate' | null>(null);

  const forceHydrateRulesetRef = useRef<boolean>(false);
  const lastHydratedRulesetRef = useRef<{ rulesetId: number; json: string } | null>(null);

  const commitDraftEdit = useCallback(
    (updater: (prev: SPARuleset) => SPARuleset) => {
      draftStack.push((prev) => (prev ? updater(prev) : prev));
      setRulesetMsg(null);
    },
    [draftStack]
  );

  const patchTuning = useCallback(
    (patch: Partial<SPATuningConfig>) => {
      commitDraftEdit((prev) => ({ ...prev, tuning: { ...prev.tuning, ...patch } }));
    },
    [commitDraftEdit]
  );

  const savedRuleset = useMemo(() => {
    if (!rulesetDraft) return null;
    const raw =
      spaAdminConfig.rulesets.find((r) => r.rulesetId === rulesetDraft.rulesetId) ?? null;
    return raw ? normalizeRuleset(raw) : null;
  }, [spaAdminConfig, rulesetDraft?.rulesetId]);

  const dirtyFieldCount = useMemo(
    () => countRulesetChanges(rulesetDraft, savedRuleset),
    [rulesetDraft, savedRuleset]
  );
  const rulesetDirty = dirtyFieldCount > 0;

  useWorkspaceDirty('rulesets', dirtyFieldCount);

  useEffect(() => {
    onDirtyStateChange({
      count: dirtyFieldCount,
      draftName: rulesetDraft?.name ?? '',
    });
  }, [dirtyFieldCount, rulesetDraft?.name, onDirtyStateChange]);

  const internalModalOpen = confirmAction !== null || pendingRulesetId !== null;
  useEffect(() => {
    onModalOpenChange(internalModalOpen);
  }, [internalModalOpen, onModalOpenChange]);

  // Stop BGM preview cleanly when leaving Rulesets tab or unmounting
  useEffect(() => {
    return () => {
      useAdminAudioStore.getState().stop();
    };
  }, []);

  // Hydrate draft from server config while preserving dirty local edits on background refresh
  useEffect(() => {
    const found =
      spaAdminConfig.rulesets.find((r) => r.rulesetId === selectedRulesetId) ||
      spaAdminConfig.ruleset;
    if (!found) return;
    if (selectedRulesetId !== found.rulesetId) {
      setSelectedRulesetId(found.rulesetId);
    }

    const normalized = normalizeRuleset(found);
    const nextJson = JSON.stringify(normalized);
    const force = forceHydrateRulesetRef.current;
    forceHydrateRulesetRef.current = false;

    const prev = draftStack.state;
    const prevBaseline = lastHydratedRulesetRef.current;
    const switchingRuleset = !prev || prev.rulesetId !== normalized.rulesetId;
    const isDirtyNow =
      prev !== null &&
      prevBaseline !== null &&
      prevBaseline.rulesetId === prev.rulesetId &&
      JSON.stringify(prev) !== prevBaseline.json;

    if (!force && !switchingRuleset && isDirtyNow) {
      if (prev.isActive !== normalized.isActive) {
        lastHydratedRulesetRef.current = { rulesetId: normalized.rulesetId, json: nextJson };
        draftStack.replace((p) => (p ? { ...p, isActive: normalized.isActive } : p));
      }
      return;
    }

    lastHydratedRulesetRef.current = { rulesetId: normalized.rulesetId, json: nextJson };
    draftStack.reset(normalized);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaAdminConfig, selectedRulesetId]);

  const rulesetOptions = useMemo<SelectOpt[]>(() => {
    return (spaAdminConfig.rulesets || []).map((r) => ({
      value: String(r.rulesetId),
      label: `${r.name}${r.isActive ? ' ★ Active' : ''}`,
      dotColor: r.isActive ? '#00ff88' : '#7b8799',
    }));
  }, [spaAdminConfig.rulesets]);

  const defaultMapOptions = useMemo<SelectOpt[]>(() => {
    const opts: SelectOpt[] = [
      { value: '0', label: 'None (Manual Pick in Lobby)', dotColor: '#7b8799' },
    ];
    for (const m of arenaMaps) {
      opts.push({
        value: String(m.id),
        label: `${m.name} (${Math.round(m.width)}×${Math.round(m.height)})`,
        dotColor: '#00e5ff',
      });
    }
    return opts;
  }, [arenaMaps]);

  const handleSaveRuleset = async (): Promise<boolean> => {
    if (!rulesetDraft) return false;
    const sanitized = clampRulesetDraft(rulesetDraft);
    draftStack.replace(sanitized);
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      await adminUpdateSPARuleset(sanitized, false);
      forceHydrateRulesetRef.current = true;
      await onRefreshConfig();
      window.dispatchEvent(new CustomEvent('spa:config-updated'));
      setRulesetMsg('Saved! Applies to new rooms & next rematch.');
      return true;
    } catch (err) {
      setRulesetErr(err instanceof Error ? err.message : 'Failed to save Arena ruleset');
      return false;
    } finally {
      setSavingRuleset(false);
    }
  };

  const handleDiscardRuleset = () => {
    if (!savedRuleset) return;
    draftStack.reset(normalizeRuleset(savedRuleset));
    setRulesetMsg(null);
    setRulesetErr(null);
  };

  const handleSelectRulesetProfile = (nextId: number) => {
    if (nextId === selectedRulesetId) return;
    if (rulesetDirty) {
      setPendingRulesetId(nextId);
      return;
    }
    setSelectedRulesetId(nextId);
    setRulesetMsg(null);
    setRulesetErr(null);
  };

  const handleCloneRuleset = async () => {
    if (!rulesetDraft) return;
    const sanitized = clampRulesetDraft(rulesetDraft);
    const targetName = cloneName.trim() || `${sanitized.name} Copy`;
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      const res = await adminUpdateSPARuleset(
        { ...sanitized, rulesetId: 0, name: targetName, isActive: false },
        false
      );
      setCloneName('');
      setClonePopoverOpen(false);
      await onRefreshConfig();
      if (res.ruleset?.rulesetId) {
        setSelectedRulesetId(res.ruleset.rulesetId);
      }
      setRulesetMsg(`Created profile "${targetName}".`);
    } catch (err) {
      setRulesetErr(err instanceof Error ? err.message : 'Failed to create ruleset profile');
    } finally {
      setSavingRuleset(false);
    }
  };

  const handleActivateRuleset = async () => {
    if (!rulesetDraft || rulesetDraft.isActive) return;
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      await adminActivateSPARuleset(rulesetDraft.rulesetId);
      setConfirmAction(null);
      await onRefreshConfig();
      window.dispatchEvent(new CustomEvent('spa:config-updated'));
      setRulesetMsg(`Activated "${rulesetDraft.name}" as live Arena ruleset.`);
    } catch (err) {
      setRulesetErr(err instanceof Error ? err.message : 'Failed to activate ruleset');
    } finally {
      setSavingRuleset(false);
    }
  };

  const handleDeleteRuleset = async () => {
    if (!rulesetDraft || rulesetDraft.isActive) return;
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      await adminDeleteSPARuleset(rulesetDraft.rulesetId);
      setConfirmAction(null);
      setSelectedRulesetId(0);
      await onRefreshConfig();
      setRulesetMsg('Deleted inactive ruleset profile.');
    } catch (err) {
      setRulesetErr(err instanceof Error ? err.message : 'Failed to delete ruleset');
    } finally {
      setSavingRuleset(false);
    }
  };

  if (!rulesetDraft) return null;

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      <RulesetProfileBar
        rulesetDraft={rulesetDraft}
        savedRuleset={savedRuleset}
        rulesetOptions={rulesetOptions}
        savingRuleset={savingRuleset}
        clonePopoverOpen={clonePopoverOpen}
        cloneName={cloneName}
        onClonePopoverOpenChange={setClonePopoverOpen}
        onCloneNameChange={setCloneName}
        onSelectProfile={handleSelectRulesetProfile}
        onNameChange={(next) => commitDraftEdit((prev) => ({ ...prev, name: next }))}
        onUndoName={
          savedRuleset
            ? () => commitDraftEdit((prev) => ({ ...prev, name: savedRuleset.name }))
            : undefined
        }
        onCloneSubmit={() => void handleCloneRuleset()}
        onRequestActivate={() => setConfirmAction('activate')}
        onRequestDelete={() => setConfirmAction('delete')}
      />

      {/* Scrollable Ruleset Deck Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
        <div className="max-w-7xl mx-auto w-full flex flex-col gap-4 pb-2">
          {error && (
            <TelemetryWell tone="danger" contentClassName="p-3 text-[#ffb4c2] text-xs">
              {error}
            </TelemetryWell>
          )}

          <RulesetCoreLawsSection
            rulesetDraft={rulesetDraft}
            savedRuleset={savedRuleset}
            onCommitEdit={commitDraftEdit}
            onOpenGameModes={onOpenGameModes}
          />

          <RulesetRematchAudioSection
            rulesetDraft={rulesetDraft}
            savedRuleset={savedRuleset}
            defaultMapOptions={defaultMapOptions}
            onCommitEdit={commitDraftEdit}
          />

          <RulesetTuningSection
            rulesetDraft={rulesetDraft}
            savedRuleset={savedRuleset}
            onPatchTuning={patchTuning}
          />
        </div>
      </div>

      {/* Docked Broadcast Deck Commit Bar */}
      <WorkbenchCommitBar
        alwaysVisible
        dirtyCount={dirtyFieldCount}
        saving={savingRuleset}
        statusMessage={rulesetMsg}
        errorMessage={rulesetErr}
        onDismissToast={() => {
          setRulesetMsg(null);
          setRulesetErr(null);
        }}
        canUndo={draftStack.canUndo}
        onUndo={() => draftStack.undo()}
        onDiscard={handleDiscardRuleset}
        onCommit={() => void handleSaveRuleset()}
        commitLabel="COMMIT RULESET"
        hotkeysDisabled={externalModalOpen || internalModalOpen || clonePopoverOpen}
      />

      <AdminConfirmDialog
        open={confirmAction === 'delete'}
        accent="danger"
        title="Delete Inactive Ruleset Profile"
        description="Permanently delete this inactive ruleset profile from PostgreSQL. Live matches will not be affected."
        impactItems={[
          { label: 'Profile Name', value: rulesetDraft.name, tone: 'danger' },
          { label: 'Ruleset ID', value: `#${rulesetDraft.rulesetId}` },
        ]}
        confirmLabel="Delete Profile"
        busy={savingRuleset}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void handleDeleteRuleset()}
      />

      <AdminConfirmDialog
        open={confirmAction === 'activate'}
        accent="amber"
        title="Activate Live Arena Ruleset"
        description="Switch the live Arena server ruleset to this profile. Applies immediately to new matches and next rematches."
        impactItems={[
          { label: 'Current Live', value: spaAdminConfig.ruleset.name },
          { label: 'New Live', value: rulesetDraft.name, tone: 'emerald' },
          ...(rulesetDirty
            ? [
                {
                  label: 'Unsaved Draft Note',
                  value: `${dirtyFieldCount} uncommitted local edits will remain in draft`,
                  tone: 'amber' as const,
                },
              ]
            : []),
        ]}
        confirmLabel="Activate Profile"
        busy={savingRuleset}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void handleActivateRuleset()}
      />

      <UnsavedChangesGuardDialog
        open={pendingRulesetId !== null}
        title="Unsaved Ruleset Changes"
        description={`Ruleset "${rulesetDraft.name || 'Profile'}" has ${dirtyFieldCount} uncommitted ${dirtyFieldCount === 1 ? 'change' : 'changes'}. Save or discard before switching profiles?`}
        saving={savingRuleset}
        onCancel={() => setPendingRulesetId(null)}
        onDiscardAndContinue={() => {
          const target = pendingRulesetId;
          setPendingRulesetId(null);
          if (target !== null) {
            setSelectedRulesetId(target);
            setRulesetMsg(null);
            setRulesetErr(null);
          }
        }}
        onSaveAndContinue={async () => {
          const target = pendingRulesetId;
          const ok = await handleSaveRuleset();
          if (ok && target !== null) {
            setPendingRulesetId(null);
            setSelectedRulesetId(target);
          }
        }}
      />
    </div>
  );
};
