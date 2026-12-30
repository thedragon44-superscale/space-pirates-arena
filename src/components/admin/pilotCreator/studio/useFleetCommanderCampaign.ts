// src/components/admin/pilotCreator/studio/useFleetCommanderCampaign.ts
// Lazy campaign snapshot, linked Narrative Cast expressions, and Media Library picker hook
// for the Fleet Commander Studio Expressions & Barks tab.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  PilotAdminCatalogResponse,
  PilotProfile,
} from '../../../../services/pilotAdminService';
import {
  type CampaignAdminSnapshot,
  adminDeleteExpression,
  adminFetchCampaignSnapshot,
  adminSaveCharacter,
  adminSaveExpression,
} from '../../../../services/campaignAdminService';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import type { FleetCommanderStudioTab } from './FleetCommanderStudioWindow';
import {
  CORE_EXPRESSION_TAGS,
  findLinkedCharacterForPilot,
} from './fleetCommanderStudioHelpers';

export interface UseFleetCommanderCampaignParams {
  isOpen: boolean;
  activeTab: FleetCommanderStudioTab;
  pilotDraft: PilotProfile;
  catalog: PilotAdminCatalogResponse;
}

export function useFleetCommanderCampaign({
  isOpen,
  activeTab,
  pilotDraft,
  catalog,
}: UseFleetCommanderCampaignParams) {
  const [campaignSnap, setCampaignSnap] = useState<CampaignAdminSnapshot | null>(null);
  const [campaignLoading, setCampaignLoading] = useState<boolean>(false);
  const [campaignErr, setCampaignErr] = useState<string | null>(null);
  const [narrativeBusy, setNarrativeBusy] = useState<boolean>(false);
  const [narrativeMsg, setNarrativeMsg] = useState<string | null>(null);

  const refreshCampaignSnap = useCallback(async () => {
    setCampaignLoading(true);
    setCampaignErr(null);
    try {
      const snap = await adminFetchCampaignSnapshot();
      setCampaignSnap(snap);
    } catch (e: unknown) {
      setCampaignErr(e instanceof Error ? e.message : 'Failed to load campaign narrative data');
    } finally {
      setCampaignLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && activeTab === 'narrative' && !campaignSnap && !campaignLoading && !campaignErr) {
      void refreshCampaignSnap();
    }
  }, [isOpen, activeTab, campaignSnap, campaignLoading, campaignErr, refreshCampaignSnap]);

  const linkedCharacter = useMemo(
    () => (campaignSnap ? findLinkedCharacterForPilot(pilotDraft, campaignSnap.characters) : null),
    [campaignSnap, pilotDraft]
  );

  const pilotBarks = useMemo(() => {
    if (!campaignSnap || !pilotDraft.pilotId) return [];
    return campaignSnap.barks.filter((b) => b.commanderId === pilotDraft.pilotId);
  }, [campaignSnap, pilotDraft.pilotId]);

  const expressionTags = useMemo(() => {
    const tags = new Set<string>(CORE_EXPRESSION_TAGS);
    for (const ex of linkedCharacter?.expressions ?? []) {
      if (ex.expressionTag) tags.add(ex.expressionTag);
    }
    return Array.from(tags);
  }, [linkedCharacter]);

  const ensureLinkedCharacterAndSaveExpr = useCallback(
    async (tag: string, spritePath: string) => {
      const cleanTag = tag.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
      if (!cleanTag) return;
      setNarrativeBusy(true);
      setNarrativeMsg(null);
      setCampaignErr(null);
      try {
        let charId = linkedCharacter?.id ?? 0;
        let latestSnap = campaignSnap;
        if (!charId) {
          const slug =
            (pilotDraft.slug || pilotDraft.name || `pilot_${pilotDraft.pilotId}`)
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, '_') || `pilot_${Date.now()}`;
          const matchedFaction = (catalog.factions ?? []).find(
            (f) => f.nationKey === pilotDraft.factionSlug
          );
          const created = await adminSaveCharacter({
            slug,
            name: pilotDraft.name.trim() || slug,
            factionId: matchedFaction?.nationId ?? null,
            frameStyle: 'corsair',
            voiceProfile: 'standard_radio',
            portraitBasePath: pilotDraft.portraitAssetKey || spritePath,
          });
          charId = created.id;
          latestSnap = created.snapshot;
        }
        const existingExpr = (
          latestSnap?.characters.find((c) => c.id === charId)?.expressions ?? []
        ).find((e) => e.expressionTag === cleanTag);

        const res = await adminSaveExpression({
          id: existingExpr?.id,
          characterId: charId,
          expressionTag: cleanTag,
          spritePath,
        });
        setCampaignSnap(res.snapshot);
        setNarrativeMsg(`Saved "${cleanTag}" expression sprite.`);
      } catch (e: unknown) {
        setCampaignErr(e instanceof Error ? e.message : 'Failed to save expression');
      } finally {
        setNarrativeBusy(false);
      }
    },
    [linkedCharacter, campaignSnap, pilotDraft, catalog.factions]
  );

  const openExpressionMediaPicker = useCallback(
    (tag: string, mode: 'cutout' | 'browse', currentPath?: string) => {
      useMediaLibraryStore.getState().open({
        category: 'portrait',
        lockCategory: true,
        mode,
        autoSelectOnUpload: true,
        title: `${pilotDraft.name || 'Fleet Commander'} — "${tag}" Expression`,
        currentValue: currentPath || undefined,
        defaultTags: [pilotDraft.slug || 'commander', tag].filter(Boolean),
        onSelect: (asset) => {
          void ensureLinkedCharacterAndSaveExpr(tag, asset.filePath);
        },
      });
    },
    [pilotDraft.name, pilotDraft.slug, ensureLinkedCharacterAndSaveExpr]
  );

  const handleDeleteExpression = useCallback(async (exprId: number, tag: string) => {
    setNarrativeBusy(true);
    setNarrativeMsg(null);
    setCampaignErr(null);
    try {
      const res = await adminDeleteExpression(exprId);
      setCampaignSnap(res.snapshot);
      setNarrativeMsg(`Removed "${tag}" expression.`);
    } catch (e: unknown) {
      setCampaignErr(e instanceof Error ? e.message : 'Failed to delete expression');
    } finally {
      setNarrativeBusy(false);
    }
  }, []);

  return {
    campaignSnap,
    campaignLoading,
    campaignErr,
    narrativeBusy,
    narrativeMsg,
    linkedCharacter,
    pilotBarks,
    expressionTags,
    refreshCampaignSnap,
    ensureLinkedCharacterAndSaveExpr,
    openExpressionMediaPicker,
    handleDeleteExpression,
  };
}
