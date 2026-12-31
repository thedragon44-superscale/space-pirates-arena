// src/components/admin/pilotCreator/usePilotCreatorActions.ts
// Mutation handlers, kit toggles, cosmetic draft sync callbacks, and catalog nav/save helpers
// for SPAPilotCreatorPanel.

import { useCallback } from 'react';
import {
  type SPACosmeticKit,
  type SPARuleset,
  adminFetchSPAConfig,
  adminUpdateSPARuleset,
  fetchSPACosmeticKits,
} from '../../../services/spaService';
import { normalizeSPACosmeticKitExtendedFX } from '../../../renderer/webgl2/cosmeticKitLut';
import { invalidateSkinnedThumbnailCache } from '../../../renderer/webgl2/shipThumbnailBaker';
import {
  type CatalogDoctrine,
  type CatalogPerk,
  type CatalogSkill,
  type PilotProfile,
  type PilotRank,
  adminGrantPlayerPilotInventory,
  cloneAdminPilotToDraft,
  deactivateAdminPilot,
  deleteAdminDoctrine,
  deleteAdminPerk,
  deleteAdminPilot,
  deleteAdminSkill,
  publishAdminPilot,
  saveAdminDoctrine,
  saveAdminPerk,
  saveAdminPilot,
  saveAdminPilotRank,
  saveAdminSkill,
  setAdminPilotSandboxActive,
} from '../../../services/pilotAdminService';
import { defaultSpriteFraming, mergeSpriteFraming } from '@/utils/factionStyles';
import {
  MAX_ACTIVE_PILOT_SKILLS,
  MAX_FLAGSHIP_ONLY_PERKS,
  type DoctrineFilterKey,
  emptyDoctrine,
  emptyPerk,
  emptyPilot,
  emptySkill,
  isDoctrineCompatibleWithMacro,
  isDoctrineDraftDirty,
  sanitizeDoctrineForBrainLayer,
} from './pilotCreatorUtils';
import { isFlagshipOnlyRank, prunePilotDraftForRank } from './pilotCreatorRankGating';
import {
  type CatalogViewKey,
  DRONE_PILOT_NONE_VALUE,
  type PendingCatalogNav,
  type PilotCreatorState,
} from './usePilotCreatorState';

export interface UsePilotCreatorActionsParams {
  state: PilotCreatorState;
  onConfigChanged?: () => void | Promise<void>;
}

export function usePilotCreatorActions({
  state,
  onConfigChanged,
}: UsePilotCreatorActionsParams) {
  const {
    catalog,
    busy,
    setBusy,
    busyRef,
    setSavingDronePilot,
    effectiveRuleset,
    setLocalRuleset,
    currentDronePilotSlug,
    setStatusMsg,
    applyCatalogUpdate,
    inspectorTab,
    setInspectorTab,
    cosmeticKits,
    setCosmeticKits,
    cosmeticKitDraft,
    setCosmeticKitDraft,
    cosmeticKitDirty,
    setCosmeticKitDirty,
    lastSyncedKitKeyRef,
    pendingConfirmDelete,
    setPendingConfirmDelete,
    setPendingPilotSwitch,
    pilotDraft,
    setPilotDraft,
    setFleetStudioOpen,
    savedPilot,
    pilotDirtyCount,
    resetPilotDraftTo,
    ranksBySlug,
    doctrinesById,
    selectedRank,
    legalDoctrineIdSet,
    legalSkillIdSet,
    legalPerkIdSet,
    catalogView,
    setCatalogView,
    setDoctrineFilter,
    rankDraft,
    setRankDraft,
    doctrineDraft,
    setDoctrineDraft,
    skillDraft,
    setSkillDraft,
    perkDraft,
    setPerkDraft,
    setPendingCatalogNav,
    rankDraftDirty,
    doctrineDraftDirty,
    skillDraftDirty,
    perkDraftDirty,
    catalogDirtyByView,
    activeCatalogValidationError,
  } = state;

  const handleDronePilotSlugChange = useCallback(
    async (rawVal: string) => {
      const nextSlug = rawVal === DRONE_PILOT_NONE_VALUE ? '' : rawVal.trim();
      if (nextSlug === currentDronePilotSlug) return;
      let targetRuleset = effectiveRuleset;
      setSavingDronePilot(true);
      setStatusMsg(null);
      try {
        if (!targetRuleset) {
          const cfg = await adminFetchSPAConfig();
          targetRuleset = cfg.ruleset;
        }
        const updatedRuleset: SPARuleset = {
          ...targetRuleset,
          tuning: {
            ...targetRuleset.tuning,
            dronePilotSlug: nextSlug,
          },
        };
        const res = await adminUpdateSPARuleset(updatedRuleset, false);
        setLocalRuleset(res.ruleset ?? updatedRuleset);
        await onConfigChanged?.();
        window.dispatchEvent(new CustomEvent('spa:config-updated'));
        setStatusMsg({
          kind: 'ok',
          text: nextSlug
            ? `Generic Drone Pilot card set to "${nextSlug}".`
            : 'Generic Drone Pilot card cleared (Blueprint fallback).',
        });
      } catch (err) {
        setStatusMsg({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Failed to update Generic Drone Pilot',
        });
      } finally {
        setSavingDronePilot(false);
      }
    },
    [
      currentDronePilotSlug,
      effectiveRuleset,
      onConfigChanged,
      setSavingDronePilot,
      setStatusMsg,
      setLocalRuleset,
    ]
  );

  const handleRankChange = (nextRankSlug: string) => {
    const nextRank = ranksBySlug.get(nextRankSlug);
    if (
      isFlagshipOnlyRank(nextRank) &&
      (inspectorTab === 'doctrines' || inspectorTab === 'skills')
    ) {
      setInspectorTab('perks');
    }

    setPilotDraft((prev) =>
      prunePilotDraftForRank({
        prev,
        source: prev,
        nextRankSlug,
        nextRank,
        catalog,
        capFlagshipPerks: true,
      })
    );
  };

  const handleUndoRankChange = () => {
    if (!savedPilot) return;
    const savedRank = ranksBySlug.get(savedPilot.rankSlug);
    setPilotDraft((prev) =>
      prunePilotDraftForRank({
        prev,
        source: savedPilot,
        nextRankSlug: savedPilot.rankSlug,
        nextRank: savedRank,
        catalog,
        capFlagshipPerks: false,
      })
    );
  };

  const toggleId = (field: 'doctrineIds' | 'skillIds' | 'perkIds', id: number) => {
    const isFlagshipOnly = isFlagshipOnlyRank(selectedRank);
    setPilotDraft((prev) => {
      const exists = prev[field].includes(id);
      if (field === 'doctrineIds') {
        if (exists) {
          return { ...prev, doctrineIds: prev.doctrineIds.filter((x) => x !== id) };
        }
        const clicked = doctrinesById.get(id);
        const targetCategory = clicked?.brainLayer;
        const currentMacro = prev.doctrineIds
          .map((existingId) => doctrinesById.get(existingId))
          .find((d) => d?.brainLayer === 'macro');
        if (
          clicked &&
          (targetCategory === 'targeting' || targetCategory === 'tactical') &&
          currentMacro &&
          !isDoctrineCompatibleWithMacro(clicked, currentMacro)
        ) {
          return prev;
        }
        const withoutSameCategory = targetCategory
          ? prev.doctrineIds.filter((existingId) => {
              const existingDoc = doctrinesById.get(existingId);
              if (!existingDoc) return true;
              if (existingDoc.brainLayer === targetCategory) return false;
              if (
                targetCategory === 'macro' &&
                clicked &&
                (existingDoc.brainLayer === 'targeting' ||
                  existingDoc.brainLayer === 'tactical') &&
                !isDoctrineCompatibleWithMacro(existingDoc, clicked)
              ) {
                return false;
              }
              return true;
            })
          : prev.doctrineIds;
        return {
          ...prev,
          doctrineIds: [...withoutSameCategory, id],
        };
      }
      if (!exists && field === 'skillIds') {
        const activeLegalSkills = prev.skillIds.filter((sid) => legalSkillIdSet.has(sid)).length;
        if (activeLegalSkills >= MAX_ACTIVE_PILOT_SKILLS) {
          return prev;
        }
      }
      if (!exists && field === 'perkIds' && isFlagshipOnly) {
        const activeLegalPerks = prev.perkIds.filter((pid) => legalPerkIdSet.has(pid)).length;
        if (activeLegalPerks >= MAX_FLAGSHIP_ONLY_PERKS) {
          return prev;
        }
      }
      return {
        ...prev,
        [field]: exists ? prev[field].filter((x) => x !== id) : [...prev[field], id],
      };
    });
  };

  const handleSavePilot = async (): Promise<{ ok: boolean; kits?: SPACosmeticKit[] }> => {
    if (!pilotDraft.name.trim() || !pilotDraft.slug.trim()) {
      setStatusMsg({
        kind: 'err',
        text: 'Display Name and Unique Slug are required before saving.',
      });
      setInspectorTab('identity');
      return { ok: false };
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const framing = mergeSpriteFraming(defaultSpriteFraming(false), pilotDraft.portraitFraming);
      const normalizedKitPayload =
        cosmeticKitDirty && cosmeticKitDraft
          ? {
              ...cosmeticKitDraft,
              extendedFx: normalizeSPACosmeticKitExtendedFX(cosmeticKitDraft.extendedFx),
            }
          : null;
      const isNewDraftKit = Boolean(normalizedKitPayload && normalizedKitPayload.id === 0);
      const payload: PilotProfile = {
        ...pilotDraft,
        isPublished:
          pilotDraft.pilotId > 0
            ? pilotDraft.isPublished
            : state.isAdmin && state.laneScope === 'live',
        cosmeticKitId: isNewDraftKit ? 0 : pilotDraft.cosmeticKitId,
        cosmeticKitWireId: isNewDraftKit ? 0 : pilotDraft.cosmeticKitWireId,
        doctrineIds: pilotDraft.doctrineIds.filter((id) => legalDoctrineIdSet.has(id)),
        skillIds: pilotDraft.skillIds.filter((id) => legalSkillIdSet.has(id)),
        perkIds: pilotDraft.isFleetCommander
          ? []
          : pilotDraft.perkIds.filter((id) => legalPerkIdSet.has(id)),
        portraitFraming: {
          scale: Number(framing.scale.toFixed(2)),
          offsetX: Math.round(framing.offsetX),
          offsetY: Math.round(framing.offsetY),
          flipX: Boolean(framing.flipX),
        },
      };
      const res = await saveAdminPilot(payload, normalizedKitPayload, state.scopeQuery);
      applyCatalogUpdate(res.catalog);

      let latestKits = cosmeticKits;
      if (res.cosmeticKit) {
        const exists = latestKits.some((k) => k.id === res.cosmeticKit!.id);
        latestKits = exists
          ? latestKits.map((k) => (k.id === res.cosmeticKit!.id ? res.cosmeticKit! : k))
          : [...latestKits, res.cosmeticKit];
        setCosmeticKits(latestKits);
      }

      const saved = res.catalog.pilots.find((p) => p.pilotId === res.pilotId);
      if (saved) {
        const savedKitId = saved.cosmeticKitId ?? 0;
        lastSyncedKitKeyRef.current = `${saved.pilotId}:${savedKitId}`;
        setPilotDraft(saved);
        const bound =
          res.cosmeticKit ??
          (savedKitId > 0 ? latestKits.find((k) => k.id === savedKitId) ?? null : null);
        setCosmeticKitDraft(bound ? { ...bound } : null);
        setCosmeticKitDirty(false);
      }

      if (normalizedKitPayload || res.cosmeticKit) {
        try {
          const refreshed = await fetchSPACosmeticKits(true);
          latestKits = refreshed.kits;
          setCosmeticKits(refreshed.kits);
          invalidateSkinnedThumbnailCache();
        } catch {
          // Pilot and kit already committed; local state already hydrated from res.cosmeticKit
        }
      }

      setStatusMsg({ kind: 'ok', text: `Saved pilot #${res.pilotId} (${pilotDraft.name})` });
      return { ok: true, kits: latestKits };
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
      return { ok: false };
    } finally {
      setBusy(false);
    }
  };

  const executeConfirmedDelete = async () => {
    if (!pendingConfirmDelete) return;
    const target = pendingConfirmDelete;
    setBusy(true);
    setStatusMsg(null);
    try {
      if (target.kind === 'pilot') {
        const res = await deleteAdminPilot(target.id, state.scopeQuery);
        applyCatalogUpdate(res.catalog);
        if (pilotDraft.pilotId === target.id) {
          resetPilotDraftTo(emptyPilot(res.catalog.ranks[0]?.rankSlug ?? 'ensign'));
        }
        setStatusMsg({ kind: 'ok', text: `Deleted pilot "${target.name}" (#${target.id})` });
      } else if (target.kind === 'doctrine') {
        const res = await deleteAdminDoctrine(target.id);
        applyCatalogUpdate(res.catalog);
        setPilotDraft((prev) =>
          prev.doctrineIds.includes(target.id)
            ? { ...prev, doctrineIds: prev.doctrineIds.filter((id) => id !== target.id) }
            : prev
        );
        setStatusMsg({ kind: 'ok', text: `Deleted doctrine "${target.name}"` });
      } else if (target.kind === 'skill') {
        const res = await deleteAdminSkill(target.id);
        applyCatalogUpdate(res.catalog);
        setPilotDraft((prev) =>
          prev.skillIds.includes(target.id)
            ? { ...prev, skillIds: prev.skillIds.filter((id) => id !== target.id) }
            : prev
        );
        setStatusMsg({ kind: 'ok', text: `Deleted skill "${target.name}"` });
      } else if (target.kind === 'perk') {
        const res = await deleteAdminPerk(target.id);
        applyCatalogUpdate(res.catalog);
        setPilotDraft((prev) =>
          prev.perkIds.includes(target.id)
            ? { ...prev, perkIds: prev.perkIds.filter((id) => id !== target.id) }
            : prev
        );
        setStatusMsg({ kind: 'ok', text: `Deleted perk "${target.name}"` });
      }
      setPendingConfirmDelete(null);
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const requestSelectPilot = (nextPilot: PilotProfile) => {
    if (busy) return;
    if (nextPilot.pilotId > 0 && nextPilot.pilotId === pilotDraft.pilotId) return;
    setFleetStudioOpen(false);
    if (pilotDirtyCount > 0) {
      setPendingPilotSwitch(nextPilot);
      return;
    }
    resetPilotDraftTo(nextPilot);
  };

  const handleGrantPilotToSelf = async (pilot: PilotProfile) => {
    if (pilot.pilotId <= 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await adminGrantPlayerPilotInventory({
        pilotGrants: [{ pilotId: pilot.pilotId, delta: 1 }],
      });
      const nowOwned = res.inventory.ownedCounts?.[String(pilot.pilotId)] ?? 0;
      setStatusMsg({
        kind: 'ok',
        text: `Granted +1 "${pilot.name}" to your account (you now own x${nowOwned} — ready to enlist in Barracks).`,
      });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleChangeCosmeticDraft = (next: SPACosmeticKit | null) => {
    if (next && next.id === 0) {
      lastSyncedKitKeyRef.current = `${pilotDraft.pilotId}:0`;
      setPilotDraft((prev) =>
        prev.cosmeticKitId || prev.cosmeticKitWireId
          ? { ...prev, cosmeticKitId: 0, cosmeticKitWireId: 0 }
          : prev
      );
    }
    setCosmeticKitDraft(next);
    setCosmeticKitDirty(Boolean(next));
  };

  const handleBindExistingCosmeticKit = (kit: SPACosmeticKit | null) => {
    const nextKitId = kit?.id ?? 0;
    lastSyncedKitKeyRef.current = `${pilotDraft.pilotId}:${nextKitId}`;
    setCosmeticKitDraft(kit);
    setCosmeticKitDirty(false);
    setPilotDraft((prev) => ({
      ...prev,
      cosmeticKitId: nextKitId,
      cosmeticKitWireId: kit?.wireId ?? 0,
    }));
  };

  const handleCosmeticCatalogUpdated = (
    kits: SPACosmeticKit[],
    boundKit: SPACosmeticKit | null
  ) => {
    const nextKitId = boundKit?.id ?? 0;
    lastSyncedKitKeyRef.current = `${pilotDraft.pilotId}:${nextKitId}`;
    setCosmeticKits(kits);
    setCosmeticKitDraft(boundKit ? { ...boundKit } : null);
    setCosmeticKitDirty(false);
    setPilotDraft((prev) => ({
      ...prev,
      cosmeticKitId: nextKitId,
      cosmeticKitWireId: boundKit?.wireId ?? 0,
    }));
  };

  const resetCatalogViewDraft = useCallback(
    (view: CatalogViewKey) => {
      if (view === 'ranks') {
        const saved = rankDraft
          ? catalog?.ranks.find((r) => r.rankSlug === rankDraft.rankSlug) ?? catalog?.ranks[0] ?? null
          : catalog?.ranks[0] ?? null;
        setRankDraft(saved ? { ...saved } : null);
      } else if (view === 'doctrines') {
        const saved =
          doctrineDraft.doctrineId > 0
            ? catalog?.doctrines.find((d) => d.doctrineId === doctrineDraft.doctrineId) ?? null
            : null;
        setDoctrineDraft(saved ? { ...saved } : emptyDoctrine(doctrineDraft.brainLayer));
      } else if (view === 'skills') {
        const saved =
          skillDraft.skillId > 0
            ? catalog?.skills.find((s) => s.skillId === skillDraft.skillId) ?? null
            : null;
        setSkillDraft(
          saved
            ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
            : emptySkill()
        );
      } else if (view === 'perks') {
        const saved =
          perkDraft.perkId > 0
            ? catalog?.perks.find((p) => p.perkId === perkDraft.perkId) ?? null
            : null;
        setPerkDraft(
          saved
            ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
            : emptyPerk()
        );
      }
    },
    [
      catalog,
      rankDraft,
      doctrineDraft,
      skillDraft,
      perkDraft,
      setRankDraft,
      setDoctrineDraft,
      setSkillDraft,
      setPerkDraft,
    ]
  );

  const executeCatalogNav = useCallback(
    (action: PendingCatalogNav) => {
      if (action.kind === 'view') {
        setCatalogView(action.view);
      } else if (action.kind === 'jump-doctrines') {
        setDoctrineFilter(action.filter);
        setCatalogView('doctrines');
      } else if (action.kind === 'rank') {
        setRankDraft({ ...action.rank });
      } else if (action.kind === 'doctrine') {
        setDoctrineDraft({ ...action.doctrine });
      } else if (action.kind === 'skill') {
        setSkillDraft({
          ...action.skill,
          modifiers: (action.skill.modifiers ?? []).map((m) => ({ ...m })),
        });
      } else if (action.kind === 'perk') {
        setPerkDraft({
          ...action.perk,
          modifiers: (action.perk.modifiers ?? []).map((m) => ({ ...m })),
        });
      }
    },
    [
      setCatalogView,
      setDoctrineFilter,
      setRankDraft,
      setDoctrineDraft,
      setSkillDraft,
      setPerkDraft,
    ]
  );

  const requestCatalogViewChange = (nextView: CatalogViewKey) => {
    if (nextView === catalogView || busy) return;
    if (catalogDirtyByView[catalogView]) {
      setPendingCatalogNav({ kind: 'view', view: nextView });
      return;
    }
    setCatalogView(nextView);
  };

  const requestJumpToDoctrines = (filter: DoctrineFilterKey) => {
    if (busy) return;
    if (rankDraftDirty) {
      setPendingCatalogNav({ kind: 'jump-doctrines', filter });
      return;
    }
    setDoctrineFilter(filter);
    setCatalogView('doctrines');
  };

  const requestSelectRank = (nextRank: PilotRank) => {
    if (busy) return;
    if (rankDraft && nextRank.rankSlug === rankDraft.rankSlug) return;
    if (rankDraftDirty) {
      setPendingCatalogNav({ kind: 'rank', rank: nextRank });
      return;
    }
    setRankDraft({ ...nextRank });
  };

  const handleDoctrineDraftChange = (next: CatalogDoctrine) => {
    if (busyRef.current) {
      setDoctrineDraft(next);
      return;
    }
    const switchingRecord =
      next.doctrineId !== doctrineDraft.doctrineId ||
      (doctrineDraft.doctrineId === 0 &&
        next.doctrineId === 0 &&
        doctrineDraftDirty &&
        !isDoctrineDraftDirty(next, catalog?.doctrines ?? []));
    if (switchingRecord && doctrineDraftDirty) {
      setPendingCatalogNav({ kind: 'doctrine', doctrine: next });
      return;
    }
    setDoctrineDraft(next);
  };

  const requestSelectSkill = (next: CatalogSkill) => {
    if (busy) return;
    if (next.skillId > 0 && next.skillId === skillDraft.skillId) return;
    if (skillDraftDirty) {
      setPendingCatalogNav({ kind: 'skill', skill: next });
      return;
    }
    setSkillDraft({
      ...next,
      modifiers: (next.modifiers ?? []).map((m) => ({ ...m })),
    });
  };

  const requestSelectPerk = (next: CatalogPerk) => {
    if (busy) return;
    if (next.perkId > 0 && next.perkId === perkDraft.perkId) return;
    if (perkDraftDirty) {
      setPendingCatalogNav({ kind: 'perk', perk: next });
      return;
    }
    setPerkDraft({
      ...next,
      modifiers: (next.modifiers ?? []).map((m) => ({ ...m })),
    });
  };

  const handleSaveActiveCatalogDraft = async (): Promise<boolean> => {
    if (activeCatalogValidationError) {
      setStatusMsg({ kind: 'err', text: activeCatalogValidationError });
      return false;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      if (catalogView === 'ranks' && rankDraft) {
        const res = await saveAdminPilotRank(rankDraft);
        applyCatalogUpdate(res.catalog);
        const updated = res.catalog.ranks.find((r) => r.rankSlug === rankDraft.rankSlug);
        if (updated) setRankDraft({ ...updated });
        setStatusMsg({ kind: 'ok', text: `Saved rank ${rankDraft.displayName}` });
        return true;
      }
      if (catalogView === 'doctrines') {
        const payload = sanitizeDoctrineForBrainLayer(doctrineDraft);
        const res = await saveAdminDoctrine(payload);
        applyCatalogUpdate(res.catalog);
        const saved = res.catalog.doctrines.find((d) => d.doctrineId === res.doctrineId);
        setDoctrineDraft(saved ? { ...saved } : { ...payload, doctrineId: res.doctrineId });
        setStatusMsg({ kind: 'ok', text: `Saved doctrine #${res.doctrineId}` });
        return true;
      }
      if (catalogView === 'skills') {
        const res = await saveAdminSkill(skillDraft);
        applyCatalogUpdate(res.catalog);
        const saved = res.catalog.skills.find((s) => s.skillId === res.skillId);
        setSkillDraft(
          saved
            ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
            : { ...skillDraft, skillId: res.skillId }
        );
        setStatusMsg({ kind: 'ok', text: `Saved skill #${res.skillId}` });
        return true;
      }
      if (catalogView === 'perks') {
        const res = await saveAdminPerk({ ...perkDraft, requiresPreferredClass: true });
        applyCatalogUpdate(res.catalog);
        const saved = res.catalog.perks.find((p) => p.perkId === res.perkId);
        setPerkDraft(
          saved
            ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
            : { ...perkDraft, perkId: res.perkId }
        );
        setStatusMsg({ kind: 'ok', text: `Saved perk #${res.perkId}` });
        return true;
      }
      return true;
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleClonePilotToDraft = async () => {
    if (pilotDraft.pilotId <= 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await cloneAdminPilotToDraft(pilotDraft.pilotId, { scope: 'drafts' });
      state.setLaneScope('drafts');
      applyCatalogUpdate(res.catalog);
      const cloned = res.catalog.pilots.find((p) => p.pilotId === res.pilotId);
      if (cloned) resetPilotDraftTo(cloned);
      setStatusMsg({ kind: 'ok', text: `Cloned pilot into My Drafts (#${res.pilotId}).` });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePilotSandbox = async (next: boolean) => {
    if (pilotDraft.pilotId <= 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await setAdminPilotSandboxActive(pilotDraft.pilotId, next, state.scopeQuery);
      applyCatalogUpdate(res.catalog);
      const updated = res.catalog.pilots.find((p) => p.pilotId === pilotDraft.pilotId);
      if (updated) setPilotDraft(updated);
      setStatusMsg({
        kind: 'ok',
        text: next ? 'Pilot enabled in Practice Sandbox.' : 'Pilot disabled in Practice Sandbox.',
      });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handlePublishPilot = async () => {
    if (pilotDraft.pilotId <= 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await publishAdminPilot(pilotDraft.pilotId);
      await state.loadCatalog();
      await onConfigChanged?.();
      setStatusMsg({ kind: 'ok', text: 'Published pilot to Live.' });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivatePilot = async () => {
    if (pilotDraft.pilotId <= 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await deactivateAdminPilot(pilotDraft.pilotId);
      await state.loadCatalog();
      await onConfigChanged?.();
      setStatusMsg({ kind: 'ok', text: 'Deactivated pilot to Drafts.' });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return {
    handleDronePilotSlugChange,
    handleRankChange,
    handleUndoRankChange,
    toggleId,
    handleSavePilot,
    executeConfirmedDelete,
    requestSelectPilot,
    handleGrantPilotToSelf,
    handleChangeCosmeticDraft,
    handleBindExistingCosmeticKit,
    handleCosmeticCatalogUpdated,
    handleClonePilotToDraft,
    handleTogglePilotSandbox,
    handlePublishPilot,
    handleDeactivatePilot,
    resetCatalogViewDraft,
    executeCatalogNav,
    requestCatalogViewChange,
    requestJumpToDoctrines,
    requestSelectRank,
    handleDoctrineDraftChange,
    requestSelectSkill,
    requestSelectPerk,
    handleSaveActiveCatalogDraft,
  };
}
