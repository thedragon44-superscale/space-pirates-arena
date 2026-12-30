// src/components/admin/pilotCreator/studio/FleetCommanderStudioWindow.tsx
// Draggable, resizable FloatingWindow for authoring Unified Fleet Commander systems
// directly inside Pilot Studio with live draft sync (Save Pilot commits everything atomically).
// 4 Tabs:
//   1. Flagship Moveset (Thrust/Velocity + Weapons only — strictly ZERO Shield/Hull/Armor/Regen)
//   2. AI Fleet (8 Squads via FleetDockCard + Auto-Fill Pilots)
//   3. AI Macro & Nav (CommanderDeployProfileSection + CommanderFlagshipNavSection)
//   4. Expressions & Barks (direct useMediaLibraryStore cutout/browse uploads + bark roster)

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Brain,
  Crosshair,
  FolderOpen,
  Image as ImageIcon,
  MessageSquare,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import type {
  FlagshipUnitOverrides,
  FleetCommanderConfig,
  PilotAdminCatalogResponse,
  PilotProfile,
} from '../../../../services/pilotAdminService';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
} from '../../../../services/pilotFleetService';
import {
  type AIDeployProfile,
  type AIFlagshipNavConfig,
  type SPASquadComp,
  type SPAUnitConfig,
  defaultAIDeployProfile,
  defaultAIFlagshipNavConfig,
  normalizeAIDeployProfile,
  normalizeAIFlagshipNavConfig,
} from '../../../../services/spaService';
import {
  type CampaignAdminSnapshot,
  adminDeleteExpression,
  adminFetchCampaignSnapshot,
  adminSaveCharacter,
  adminSaveExpression,
} from '../../../../services/campaignAdminService';
import {
  type NarrativeCharacter,
  SEMANTIC_TRIGGER_META,
} from '../../../../services/campaignService';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import { resolveNarrativeMediaUrl } from '../../../../utils/mediaUrl';
import { ALL_SQUAD_IDS } from '../../../../utils/groupingColors';
import {
  type FleetCommanderSummary,
  checkCandidatePilotForSlot,
  countFlagshipOverrides,
  summarizeFleetCommanderConfig,
  validateFleetPilots,
} from '../../../../utils/pilotFleetValidation';
import { defaultSpriteFraming } from '../../../campaign/factionStyles';
import { FloatingWindow } from '../../../common/FloatingWindow';
import { FleetDockCard, buildSquadsMap } from '../../../common/FleetDockCard';
import { PilotEnlistmentModal } from '../../../common/PilotEnlistmentModal';
import { PROJ_TYPE_OPTIONS } from '../../unitsEditor/unitsEditorUtils';
import { CommanderDeployProfileSection } from '../../loreAI/CommanderDeployProfileSection';
import { CommanderFlagshipNavSection } from '../../loreAI/CommanderFlagshipNavSection';
import type { CommanderDraft, SelectOption } from '../../loreAI/loreAIUtils';
import {
  DeckButton,
  InlineConfirmArm,
  TacticalField,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSwitchRow,
} from '../../ui';

export type FleetCommanderStudioTab = 'moveset' | 'fleet' | 'macro-nav' | 'narrative';

const CORE_EXPRESSION_TAGS = ['neutral', 'alert', 'smirk', 'damaged', 'victory'] as const;

export { countFlagshipOverrides, summarizeFleetCommanderConfig, type FleetCommanderSummary };

function squadsArrayToMap(squads?: SPASquadComp[] | null): Record<number, SPASquadComp> {
  return buildSquadsMap(squads ?? []);
}

function squadsMapToArray(map: Record<number, SPASquadComp>): SPASquadComp[] {
  return ALL_SQUAD_IDS.map((id) => map[id]).filter((sq): sq is SPASquadComp => Boolean(sq));
}

function buildFleetSlotsFromSquads(squadsById: Record<number, SPASquadComp>): PlayerFleetPilotSlot[] {
  const slots: PlayerFleetPilotSlot[] = [];
  for (const sqId of ALL_SQUAD_IDS) {
    const sq = squadsById[sqId];
    if (!sq) continue;
    const battalionIndex = sqId <= 4 ? 1 : 2;
    const squadSlot = sqId <= 4 ? sqId : sqId - 4;
    sq.units.forEach((unitClass, shipIndex) => {
      const pilotId = sq.pilotIds?.[shipIndex] ?? 0;
      if (pilotId > 0) {
        slots.push({ battalionIndex, squadSlot, shipIndex, unitClass, pilotId });
      }
    });
  }
  return slots;
}

function computeAutoFillFleetPilots(params: {
  catalog: PilotAdminCatalogResponse;
  squadsById: Record<number, SPASquadComp>;
  unitsByClass: Record<string, SPAUnitConfig>;
  factionSlug: string;
  excludePilotId?: number;
}): { nextSquads: Record<number, SPASquadComp>; filled: number } {
  const { catalog, squadsById, unitsByClass, factionSlug, excludePilotId } = params;
  const validationCatalog: PlayerPilotCatalogResponse = {
    ranks: catalog.ranks,
    doctrines: catalog.doctrines,
    skills: catalog.skills,
    perks: catalog.perks,
    pilots: catalog.pilots,
    evoEdges: catalog.evoEdges,
    ensignDefaultsByLayer: Object.fromEntries(
      catalog.doctrines.filter((d) => d.isEnsignDefault).map((d) => [d.brainLayer, d])
    ),
  };

  const nextSquads: Record<number, SPASquadComp> = {};
  for (const id of ALL_SQUAD_IDS) {
    const sq = squadsById[id];
    if (sq) {
      nextSquads[id] = {
        ...sq,
        units: [...sq.units],
        pilotIds: Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0),
      };
    }
  }

  const workingSlots = buildFleetSlotsFromSquads(nextSquads);
  const ranksBySlug = new Map(catalog.ranks.map((r) => [r.rankSlug, r]));
  let filled = 0;

  const targets: Array<{
    sqId: number;
    b: number;
    q: number;
    sIdx: number;
    unitClass: string;
    isCmd: boolean;
  }> = [];
  for (const sqId of ALL_SQUAD_IDS) {
    const sq = nextSquads[sqId];
    if (!sq) continue;
    const b = sqId <= 4 ? 1 : 2;
    const q = sqId <= 4 ? sqId : sqId - 4;
    sq.units.forEach((cls, sIdx) => {
      if ((sq.pilotIds?.[sIdx] ?? 0) > 0) return;
      targets.push({
        sqId,
        b,
        q,
        sIdx,
        unitClass: cls,
        isCmd: Boolean(unitsByClass[cls]?.isCommandShip),
      });
    });
  }
  targets.sort((a, b) => Number(b.isCmd) - Number(a.isCmd));

  for (const t of targets) {
    const candidates = catalog.pilots
      .filter((p) => p.isEnabled && p.pilotId !== excludePilotId)
      .map((p) => {
        const block = checkCandidatePilotForSlot(
          p,
          { battalionIndex: t.b, squadSlot: t.q, shipIndex: t.sIdx, unitClass: t.unitClass },
          workingSlots,
          validationCatalog,
          unitsByClass
        );
        if (block) return null;
        let score = 0;
        if (factionSlug && p.factionSlug === factionSlug) score += 100;
        if (p.preferredUnitClass === t.unitClass) score += 40;
        score += (ranksBySlug.get(p.rankSlug)?.rankOrder ?? 0) * 5;
        return { pilot: p, score };
      })
      .filter((x): x is { pilot: PilotProfile; score: number } => x !== null)
      .sort((a, b) => b.score - a.score);

    if (candidates.length > 0) {
      const chosen = candidates[0].pilot;
      nextSquads[t.sqId].pilotIds![t.sIdx] = chosen.pilotId;
      workingSlots.push({
        battalionIndex: t.b,
        squadSlot: t.q,
        shipIndex: t.sIdx,
        unitClass: t.unitClass,
        pilotId: chosen.pilotId,
      });
      filled++;
    }
  }

  return { nextSquads, filled };
}

function findLinkedCharacterForPilot(
  pilot: PilotProfile,
  characters: NarrativeCharacter[]
): NarrativeCharacter | null {
  const slugNorm = pilot.slug.trim().toLowerCase();
  const nameNorm = pilot.name.trim().toLowerCase();
  if (slugNorm) {
    const bySlug = characters.find((c) => c.slug.trim().toLowerCase() === slugNorm);
    if (bySlug) return bySlug;
  }
  if (nameNorm) {
    const nameAsSlug = nameNorm.replace(/\s+/g, '_');
    const byNameSlug = characters.find((c) => c.slug.trim().toLowerCase() === nameAsSlug);
    if (byNameSlug) return byNameSlug;
    const byName = characters.find((c) => c.name.trim().toLowerCase() === nameNorm);
    if (byName) return byName;
  }
  return null;
}

function formatNumDelta(base: number, curr: number | null | undefined, suffix = ''): string | null {
  if (curr == null || Math.abs(curr - base) < 0.0001) return null;
  const diff = curr - base;
  const sign = diff > 0 ? '+' : '';
  const rounded = Math.abs(diff) >= 10 ? diff.toFixed(0) : diff.toFixed(2).replace(/\.?0+$/, '');
  return `${sign}${rounded}${suffix}`;
}

export interface FleetCommanderStudioWindowProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  pilotDraft: PilotProfile;
  savedBaseline?: PilotProfile | null;
  onUpdateDraft: (updater: (prev: PilotProfile) => PilotProfile) => void;
  catalog: PilotAdminCatalogResponse;
  unitsByClass: Record<string, SPAUnitConfig>;
}

export const FleetCommanderStudioWindow: React.FC<FleetCommanderStudioWindowProps> = ({
  isOpen,
  onClose,
  boundsRef,
  pilotDraft,
  savedBaseline,
  onUpdateDraft,
  catalog,
  unitsByClass,
}) => {
  const [activeTab, setActiveTab] = useState<FleetCommanderStudioTab>('moveset');
  const [fleetStatusToast, setFleetStatusToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [enlistTarget, setEnlistTarget] = useState<{
    squadId: number;
    battalionIndex: number;
    squadSlot: number;
    shipIndex: number;
    unitClass: string;
  } | null>(null);

  // Expressions & Barks state
  const [campaignSnap, setCampaignSnap] = useState<CampaignAdminSnapshot | null>(null);
  const [campaignLoading, setCampaignLoading] = useState<boolean>(false);
  const [campaignErr, setCampaignErr] = useState<string | null>(null);
  const [narrativeBusy, setNarrativeBusy] = useState<boolean>(false);
  const [narrativeMsg, setNarrativeMsg] = useState<string | null>(null);
  const [customTagInput, setCustomTagInput] = useState<string>('');

  const stockFlagship = unitsByClass['flagship'] ?? null;

  const fcConfig: FleetCommanderConfig = useMemo(
    () => pilotDraft.fleetCommanderConfig ?? {},
    [pilotDraft.fleetCommanderConfig]
  );

  const overrides: FlagshipUnitOverrides = useMemo(
    () => fcConfig.flagshipOverrides ?? {},
    [fcConfig.flagshipOverrides]
  );

  const deployProfile: AIDeployProfile = useMemo(
    () => normalizeAIDeployProfile(fcConfig.deployProfile ?? defaultAIDeployProfile()),
    [fcConfig.deployProfile]
  );

  const flagshipNavConfig: AIFlagshipNavConfig = useMemo(
    () => normalizeAIFlagshipNavConfig(fcConfig.flagshipNavConfig ?? defaultAIFlagshipNavConfig()),
    [fcConfig.flagshipNavConfig]
  );

  const squadsById = useMemo(() => squadsArrayToMap(fcConfig.squads), [fcConfig.squads]);

  const summary = useMemo(
    () => summarizeFleetCommanderConfig(pilotDraft, stockFlagship),
    [pilotDraft, stockFlagship]
  );

  const patchFcConfig = useCallback(
    (updater: (prev: FleetCommanderConfig) => FleetCommanderConfig) => {
      onUpdateDraft((prev) => ({
        ...prev,
        fleetCommanderConfig: updater(prev.fleetCommanderConfig ?? {}),
      }));
    },
    [onUpdateDraft]
  );

  const patchFlagshipOverrides = useCallback(
    (patch: Partial<FlagshipUnitOverrides>) => {
      patchFcConfig((prev) => {
        const next: FlagshipUnitOverrides = { ...(prev.flagshipOverrides ?? {}), ...patch };
        for (const k of Object.keys(next) as Array<keyof FlagshipUnitOverrides>) {
          if (next[k] === undefined || next[k] === null) {
            delete next[k];
          }
        }
        return {
          ...prev,
          flagshipOverrides: Object.keys(next).length > 0 ? next : undefined,
        };
      });
    },
    [patchFcConfig]
  );

  const resetAllFlagshipOverrides = useCallback(() => {
    patchFcConfig((prev) => ({
      ...prev,
      flagshipOverrides: undefined,
    }));
  }, [patchFcConfig]);

  // AI Fleet helpers
  const deployableUnits = useMemo(
    () =>
      Object.values(unitsByClass)
        .filter((u) => u.isEnabled && !u.isBase && u.unitClass !== 'flagship')
        .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)),
    [unitsByClass]
  );

  const playerCatalogShim: PlayerPilotCatalogResponse = useMemo(
    () => ({
      ranks: catalog.ranks,
      doctrines: catalog.doctrines,
      skills: catalog.skills,
      perks: catalog.perks,
      pilots: catalog.pilots,
      evoEdges: catalog.evoEdges,
      ensignDefaultsByLayer: Object.fromEntries(
        catalog.doctrines.filter((d) => d.isEnsignDefault).map((d) => [d.brainLayer, d])
      ),
    }),
    [catalog]
  );

  const currentFleetSlots = useMemo(() => buildFleetSlotsFromSquads(squadsById), [squadsById]);

  const fleetValidation = useMemo(
    () => validateFleetPilots(currentFleetSlots, playerCatalogShim, unitsByClass),
    [currentFleetSlots, playerCatalogShim, unitsByClass]
  );

  const handleUpdateSquad = useCallback(
    (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => {
      patchFcConfig((prev) => {
        const map = squadsArrayToMap(prev.squads);
        const existing = map[squadId];
        if (!existing) return prev;
        const nextMap = { ...map, [squadId]: updater(existing) };
        return { ...prev, squads: squadsMapToArray(nextMap) };
      });
    },
    [patchFcConfig]
  );

  const handleAutoFillPilots = useCallback(() => {
    const { nextSquads, filled } = computeAutoFillFleetPilots({
      catalog,
      squadsById,
      unitsByClass,
      factionSlug: pilotDraft.factionSlug,
      excludePilotId: pilotDraft.pilotId || undefined,
    });
    patchFcConfig((prev) => ({ ...prev, squads: squadsMapToArray(nextSquads) }));
    setFleetStatusToast({
      kind: 'ok',
      text:
        filled > 0
          ? `Auto-filled ${filled} empty pilot bay${filled === 1 ? '' : 's'} (faction-prioritized).`
          : 'No empty bays eligible for auto-fill.',
    });
  }, [catalog, squadsById, unitsByClass, pilotDraft.factionSlug, pilotDraft.pilotId, patchFcConfig]);

  const handleClearAllSquads = useCallback(() => {
    patchFcConfig((prev) => ({ ...prev, squads: squadsMapToArray(buildSquadsMap([])) }));
    setFleetStatusToast({ kind: 'ok', text: 'Cleared all 8 AI fleet squads.' });
  }, [patchFcConfig]);

  // AI Macro & Nav adapter for existing CommanderDeployProfileSection & CommanderFlagshipNavSection
  const commanderDraftShim: CommanderDraft = useMemo(
    () => ({
      commanderId: pilotDraft.pilotId,
      name: pilotDraft.name,
      callsign: pilotDraft.callsign,
      bio: pilotDraft.bio,
      portraitPath: pilotDraft.portraitAssetKey,
      portraitFraming: defaultSpriteFraming(false),
      navyId: 0,
      rankId: 0,
      isEnabled: pilotDraft.isEnabled,
      deployProfile,
      flagshipNavConfig,
      squadsById,
    }),
    [pilotDraft, deployProfile, flagshipNavConfig, squadsById]
  );

  const savedBaselineShim: CommanderDraft | null = useMemo(() => {
    if (!savedBaseline) return null;
    const baseCfg = savedBaseline.fleetCommanderConfig ?? {};
    return {
      commanderId: savedBaseline.pilotId,
      name: savedBaseline.name,
      callsign: savedBaseline.callsign,
      bio: savedBaseline.bio,
      portraitPath: savedBaseline.portraitAssetKey,
      portraitFraming: defaultSpriteFraming(false),
      navyId: 0,
      rankId: 0,
      isEnabled: savedBaseline.isEnabled,
      deployProfile: normalizeAIDeployProfile(baseCfg.deployProfile ?? defaultAIDeployProfile()),
      flagshipNavConfig: normalizeAIFlagshipNavConfig(
        baseCfg.flagshipNavConfig ?? defaultAIFlagshipNavConfig()
      ),
      squadsById: squadsArrayToMap(baseCfg.squads),
    };
  }, [savedBaseline]);

  const roleSquadOptions: SelectOption[] = useMemo(() => {
    const opts: SelectOption[] = [{ value: '0', label: 'Auto-Detect by Composition' }];
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = squadsById[sqId];
      const count = sq?.units?.length ?? 0;
      const nm = sq?.name?.trim() || `Squad ${sqId}`;
      opts.push({
        value: String(sqId),
        label: `Sq ${sqId}: ${nm} (${count} ships)`,
      });
    }
    return opts;
  }, [squadsById]);

  const handlePatchProfile = useCallback(
    (patch: Partial<AIDeployProfile>) => {
      patchFcConfig((prev) => ({
        ...prev,
        deployProfile: normalizeAIDeployProfile({
          ...(prev.deployProfile ?? defaultAIDeployProfile()),
          ...patch,
        }),
      }));
    },
    [patchFcConfig]
  );

  const handleAppendOpeningSquad = useCallback(
    (sqId: number) => {
      patchFcConfig((prev) => {
        const cur = normalizeAIDeployProfile(prev.deployProfile ?? defaultAIDeployProfile());
        const seq = [...(cur.openingSequence ?? []), sqId].slice(0, 6);
        return { ...prev, deployProfile: { ...cur, openingSequence: seq } };
      });
    },
    [patchFcConfig]
  );

  const handleRemoveOpeningStep = useCallback(
    (idx: number) => {
      patchFcConfig((prev) => {
        const cur = normalizeAIDeployProfile(prev.deployProfile ?? defaultAIDeployProfile());
        const seq = (cur.openingSequence ?? []).filter((_, i) => i !== idx);
        return { ...prev, deployProfile: { ...cur, openingSequence: seq } };
      });
    },
    [patchFcConfig]
  );

  const handlePatchNav = useCallback(
    (patch: Partial<AIFlagshipNavConfig>) => {
      patchFcConfig((prev) => ({
        ...prev,
        flagshipNavConfig: normalizeAIFlagshipNavConfig({
          ...(prev.flagshipNavConfig ?? defaultAIFlagshipNavConfig()),
          ...patch,
        }),
      }));
    },
    [patchFcConfig]
  );

  // Lazily load campaign snapshot when narrative tab is opened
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
    if (isOpen && activeTab === 'narrative' && !campaignSnap && !campaignLoading) {
      void refreshCampaignSnap();
    }
  }, [isOpen, activeTab, campaignSnap, campaignLoading, refreshCampaignSnap]);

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

  // Stock Flagship baseline values for live deltas
  const baseSpeed = stockFlagship?.speed ?? 2.0;
  const baseTurnRate = stockFlagship?.turnRate ?? 0.05;
  const baseAccel = stockFlagship?.extendedStats?.accelerationCurve ?? 1.0;
  const baseCanFire = stockFlagship?.canFire ?? true;
  const baseProjType = stockFlagship?.projType ?? 'laser';
  const baseDamage = stockFlagship?.damagePerShot ?? 60;
  const baseCooldown = stockFlagship?.maxCooldown ?? 30;
  const baseRange = stockFlagship?.projectileRange ?? 650;
  const baseProjSpeed = stockFlagship?.projectileSpeed ?? 12;
  const baseBurstCount = Math.max(
    1,
    Number(
      (stockFlagship?.extendedStats?.payloadConfig as Record<string, unknown> | undefined)
        ?.salvoCount ?? 1
    )
  );
  const baseBurstInterval = Math.round(
    (stockFlagship?.extendedStats?.burstSalvoCooldown ?? 4 / 60) * 60
  );
  const baseSpreadDeg = stockFlagship?.extendedStats?.weaponDispersionBloom ?? 0;
  const baseShieldPen = stockFlagship?.extendedStats?.shieldPenetrationFactor ?? 0;
  const baseCryoRadius = stockFlagship?.cryoRadius ?? 90;
  const baseCryoSlow = stockFlagship?.cryoSlowFactor ?? 0.5;
  const baseCryoDur = stockFlagship?.cryoDurationSeconds ?? 3;

  const effCanFire = overrides.canFire ?? baseCanFire;
  const effProjType = overrides.projType ?? baseProjType;
  const showCryoFields =
    effProjType === 'cryo' ||
    overrides.cryoRadius != null ||
    overrides.cryoSlowFactor != null ||
    overrides.cryoDurationSeconds != null;

  const tabs: Array<{ id: FleetCommanderStudioTab; label: string; icon: React.ReactNode }> = [
    { id: 'moveset', label: 'Flagship Moveset', icon: <Crosshair className="w-3.5 h-3.5" /> },
    { id: 'fleet', label: `AI Fleet (${summary.squadCount}/8)`, icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'macro-nav', label: 'AI Macro & Nav', icon: <Brain className="w-3.5 h-3.5" /> },
    { id: 'narrative', label: 'Expressions & Barks', icon: <MessageSquare className="w-3.5 h-3.5" /> },
  ];

  return (
    <>
      <FloatingWindow
        title={`Fleet Command Studio — ${pilotDraft.name || 'New Pilot'}`}
        subtitle="Live-synced to Pilot Draft · Click Save Pilot in Pilot Studio to commit"
        badge={
          <span className="font-mono text-[10px] px-1.5 py-0.5 border border-amber-400/50 bg-amber-500/15 text-amber-300 uppercase tracking-wider">
            {summary.isTuned ? `${summary.overrideCount} Overrides` : 'Stock Flagship'} ·{' '}
            {summary.squadCount}/8 Squads
          </span>
        }
        accentColor="#f59e0b"
        isOpen={isOpen}
        onClose={onClose}
        boundsRef={boundsRef}
        portalToBody
        resizable
        collapsible
        defaultAnchor="top-right"
        defaultOffset={{ x: 24, y: 56 }}
        zIndex={55}
        widthClass="w-[920px]"
        maxHeightClass="max-h-[84vh]"
        minWidth={720}
        minHeight={520}
        maxWidth={1280}
        maxHeight={920}
      >
        <div className="flex flex-col gap-3">
          {/* 4-Tab Studio Bar */}
          <div className="flex flex-wrap items-center gap-1 border-b border-[var(--spa-border-dim)] pb-2">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider border transition-colors',
                    active
                      ? 'border-amber-400 bg-amber-500/15 text-amber-200 font-bold'
                      : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-panel)] text-[var(--spa-text-secondary)] hover:text-white hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: FLAGSHIP MOVESET */}
          {activeTab === 'moveset' && (
            <div className="flex flex-col gap-3">
              {/* Live Telemetry Strip + Reset Button */}
              <div className="flex flex-wrap items-center justify-between gap-2 border border-amber-400/35 bg-slate-950/80 px-3 py-2">
                <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
                  <div>
                    <span className="text-[var(--spa-text-muted)] text-[9px] uppercase block">
                      Payload
                    </span>
                    <span className="text-amber-300 font-bold">{summary.projLabel}</span>
                  </div>
                  <div>
                    <span className="text-[var(--spa-text-muted)] text-[9px] uppercase block">
                      Est. DPS
                    </span>
                    <span className="text-cyan-300 font-bold">{summary.dps ?? 0}/s</span>
                  </div>
                  <div>
                    <span className="text-[var(--spa-text-muted)] text-[9px] uppercase block">
                      Thrust Speed
                    </span>
                    <span className="text-emerald-300 font-bold">
                      {(overrides.speed ?? baseSpeed).toFixed(2)}
                      {summary.thrustDeltaPct != null && summary.thrustDeltaPct !== 0
                        ? ` (${summary.thrustDeltaPct > 0 ? '+' : ''}${summary.thrustDeltaPct}%)`
                        : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-400 border-l border-slate-700 pl-3">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Vitals (Shield / Hull / Armor / Regen) locked to stock Flagship.</span>
                  </div>
                </div>
                <DeckButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={summary.overrideCount === 0}
                  onClick={resetAllFlagshipOverrides}
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-1" />
                  Reset to Stock Flagship
                </DeckButton>
              </div>

              {/* Thrust & Velocity */}
              <section className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 flex flex-col gap-3">
                <div className="font-display text-[11px] font-bold uppercase tracking-[0.12em] text-cyan-300 border-b border-[var(--spa-border-dim)] pb-1.5">
                  Thrust &amp; Maneuvering (Fighting-Game Mobility)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <TacticalField
                    label={`Max Speed (stock ${baseSpeed})`}
                    dirty={overrides.speed != null}
                    delta={formatNumDelta(baseSpeed, overrides.speed) ?? undefined}
                    onUndo={
                      overrides.speed != null
                        ? () => patchFlagshipOverrides({ speed: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.2}
                      max={12}
                      step={0.05}
                      scrubbable
                      dirty={overrides.speed != null}
                      value={overrides.speed ?? baseSpeed}
                      onCommit={(v) => patchFlagshipOverrides({ speed: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Turn Rate (stock ${baseTurnRate})`}
                    dirty={overrides.turnRate != null}
                    delta={formatNumDelta(baseTurnRate, overrides.turnRate) ?? undefined}
                    onUndo={
                      overrides.turnRate != null
                        ? () => patchFlagshipOverrides({ turnRate: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.01}
                      max={0.5}
                      step={0.005}
                      scrubbable
                      dirty={overrides.turnRate != null}
                      value={overrides.turnRate ?? baseTurnRate}
                      onCommit={(v) => patchFlagshipOverrides({ turnRate: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Acceleration Curve (stock ${baseAccel})`}
                    dirty={overrides.acceleration != null}
                    delta={formatNumDelta(baseAccel, overrides.acceleration) ?? undefined}
                    onUndo={
                      overrides.acceleration != null
                        ? () => patchFlagshipOverrides({ acceleration: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.1}
                      max={5}
                      step={0.05}
                      scrubbable
                      dirty={overrides.acceleration != null}
                      value={overrides.acceleration ?? baseAccel}
                      onCommit={(v) => patchFlagshipOverrides({ acceleration: v })}
                    />
                  </TacticalField>
                </div>
              </section>

              {/* Weapons & Ballistics */}
              <section className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 flex flex-col gap-3">
                <div className="font-display text-[11px] font-bold uppercase tracking-[0.12em] text-amber-300 border-b border-[var(--spa-border-dim)] pb-1.5">
                  Primary Armament &amp; Ballistics (UnitWeaponsTab Parity)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                  <TacticalSwitchRow
                    label="Weapons Active (canFire)"
                    checked={effCanFire}
                    onCheckedChange={(checked) => patchFlagshipOverrides({ canFire: checked })}
                  />

                  <TacticalField
                    label={`Projectile Archetype (stock ${baseProjType})`}
                    dirty={overrides.projType != null}
                    delta={overrides.projType != null ? overrides.projType.toUpperCase() : undefined}
                    onUndo={
                      overrides.projType != null
                        ? () => patchFlagshipOverrides({ projType: null })
                        : undefined
                    }
                  >
                    <TacticalSelect
                      size="sm"
                      accent="amber"
                      dirty={overrides.projType != null}
                      value={effProjType}
                      options={PROJ_TYPE_OPTIONS}
                      onValueChange={(val) => patchFlagshipOverrides({ projType: val })}
                      ariaLabel="Flagship Projectile Type"
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Damage / Shot (stock ${baseDamage})`}
                    dirty={overrides.damagePerShot != null}
                    delta={formatNumDelta(baseDamage, overrides.damagePerShot) ?? undefined}
                    onUndo={
                      overrides.damagePerShot != null
                        ? () => patchFlagshipOverrides({ damagePerShot: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={2000}
                      step={5}
                      scrubbable
                      dirty={overrides.damagePerShot != null}
                      value={overrides.damagePerShot ?? baseDamage}
                      onCommit={(v) => patchFlagshipOverrides({ damagePerShot: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Fire Cooldown Ticks (stock ${baseCooldown})`}
                    dirty={overrides.maxCooldown != null}
                    delta={formatNumDelta(baseCooldown, overrides.maxCooldown, 't') ?? undefined}
                    onUndo={
                      overrides.maxCooldown != null
                        ? () => patchFlagshipOverrides({ maxCooldown: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={1}
                      max={300}
                      step={1}
                      unit="t"
                      scrubbable
                      dirty={overrides.maxCooldown != null}
                      value={overrides.maxCooldown ?? baseCooldown}
                      onCommit={(v) => patchFlagshipOverrides({ maxCooldown: Math.round(v) })}
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Range (stock ${baseRange}px)`}
                    dirty={overrides.projectileRange != null}
                    delta={formatNumDelta(baseRange, overrides.projectileRange, 'px') ?? undefined}
                    onUndo={
                      overrides.projectileRange != null
                        ? () => patchFlagshipOverrides({ projectileRange: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={100}
                      max={2400}
                      step={25}
                      unit="px"
                      scrubbable
                      dirty={overrides.projectileRange != null}
                      value={overrides.projectileRange ?? baseRange}
                      onCommit={(v) => patchFlagshipOverrides({ projectileRange: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Proj Speed (stock ${baseProjSpeed})`}
                    dirty={overrides.projectileSpeed != null}
                    delta={formatNumDelta(baseProjSpeed, overrides.projectileSpeed) ?? undefined}
                    onUndo={
                      overrides.projectileSpeed != null
                        ? () => patchFlagshipOverrides({ projectileSpeed: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={2}
                      max={40}
                      step={0.5}
                      scrubbable
                      dirty={overrides.projectileSpeed != null}
                      value={overrides.projectileSpeed ?? baseProjSpeed}
                      onCommit={(v) => patchFlagshipOverrides({ projectileSpeed: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Burst Count (stock ${baseBurstCount})`}
                    dirty={overrides.burstCount != null}
                    delta={formatNumDelta(baseBurstCount, overrides.burstCount) ?? undefined}
                    onUndo={
                      overrides.burstCount != null
                        ? () => patchFlagshipOverrides({ burstCount: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={1}
                      max={12}
                      step={1}
                      scrubbable
                      dirty={overrides.burstCount != null}
                      value={overrides.burstCount ?? baseBurstCount}
                      onCommit={(v) => patchFlagshipOverrides({ burstCount: Math.max(1, Math.round(v)) })}
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Burst Interval Ticks (stock ${baseBurstInterval})`}
                    dirty={overrides.burstIntervalTicks != null}
                    delta={
                      formatNumDelta(baseBurstInterval, overrides.burstIntervalTicks, 't') ??
                      undefined
                    }
                    onUndo={
                      overrides.burstIntervalTicks != null
                        ? () => patchFlagshipOverrides({ burstIntervalTicks: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={1}
                      max={60}
                      step={1}
                      unit="t"
                      scrubbable
                      dirty={overrides.burstIntervalTicks != null}
                      value={overrides.burstIntervalTicks ?? baseBurstInterval}
                      onCommit={(v) =>
                        patchFlagshipOverrides({ burstIntervalTicks: Math.max(1, Math.round(v)) })
                      }
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Spread / Bloom (stock ${baseSpreadDeg})`}
                    dirty={overrides.spreadDeg != null}
                    delta={formatNumDelta(baseSpreadDeg, overrides.spreadDeg, '°') ?? undefined}
                    onUndo={
                      overrides.spreadDeg != null
                        ? () => patchFlagshipOverrides({ spreadDeg: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={15}
                      step={0.25}
                      unit="°"
                      scrubbable
                      dirty={overrides.spreadDeg != null}
                      value={overrides.spreadDeg ?? baseSpreadDeg}
                      onCommit={(v) => patchFlagshipOverrides({ spreadDeg: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Shield Penetration (stock ${Math.round(baseShieldPen * 100)}%)`}
                    dirty={overrides.shieldPenetration != null}
                    delta={
                      overrides.shieldPenetration != null
                        ? `${Math.round(overrides.shieldPenetration * 100)}%`
                        : undefined
                    }
                    onUndo={
                      overrides.shieldPenetration != null
                        ? () => patchFlagshipOverrides({ shieldPenetration: null })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={1}
                      step={0.05}
                      scrubbable
                      dirty={overrides.shieldPenetration != null}
                      value={overrides.shieldPenetration ?? baseShieldPen}
                      onCommit={(v) =>
                        patchFlagshipOverrides({ shieldPenetration: Math.max(0, Math.min(1, v)) })
                      }
                    />
                  </TacticalField>
                </div>

                {showCryoFields && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-cyan-500/30 pt-3 mt-1">
                    <TacticalField
                      label={`Cryo Radius (stock ${baseCryoRadius}px)`}
                      dirty={overrides.cryoRadius != null}
                      delta={formatNumDelta(baseCryoRadius, overrides.cryoRadius, 'px') ?? undefined}
                      onUndo={
                        overrides.cryoRadius != null
                          ? () => patchFlagshipOverrides({ cryoRadius: null })
                          : undefined
                      }
                    >
                      <TacticalNumberInput
                        min={20}
                        max={400}
                        step={5}
                        unit="px"
                        scrubbable
                        dirty={overrides.cryoRadius != null}
                        value={overrides.cryoRadius ?? baseCryoRadius}
                        onCommit={(v) => patchFlagshipOverrides({ cryoRadius: v })}
                      />
                    </TacticalField>

                    <TacticalField
                      label={`Cryo Slow Factor (stock ${baseCryoSlow})`}
                      dirty={overrides.cryoSlowFactor != null}
                      delta={formatNumDelta(baseCryoSlow, overrides.cryoSlowFactor) ?? undefined}
                      onUndo={
                        overrides.cryoSlowFactor != null
                          ? () => patchFlagshipOverrides({ cryoSlowFactor: null })
                          : undefined
                      }
                    >
                      <TacticalNumberInput
                        min={0.05}
                        max={0.95}
                        step={0.05}
                        scrubbable
                        dirty={overrides.cryoSlowFactor != null}
                        value={overrides.cryoSlowFactor ?? baseCryoSlow}
                        onCommit={(v) => patchFlagshipOverrides({ cryoSlowFactor: v })}
                      />
                    </TacticalField>

                    <TacticalField
                      label={`Cryo Duration (stock ${baseCryoDur}s)`}
                      dirty={overrides.cryoDurationSeconds != null}
                      delta={
                        formatNumDelta(baseCryoDur, overrides.cryoDurationSeconds, 's') ?? undefined
                      }
                      onUndo={
                        overrides.cryoDurationSeconds != null
                          ? () => patchFlagshipOverrides({ cryoDurationSeconds: null })
                          : undefined
                      }
                    >
                      <TacticalNumberInput
                        min={0.5}
                        max={15}
                        step={0.25}
                        unit="s"
                        scrubbable
                        dirty={overrides.cryoDurationSeconds != null}
                        value={overrides.cryoDurationSeconds ?? baseCryoDur}
                        onCommit={(v) => patchFlagshipOverrides({ cryoDurationSeconds: v })}
                      />
                    </TacticalField>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: AI FLEET (8 SQUADS) */}
          {activeTab === 'fleet' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-panel)] px-3 py-2">
                <span className="font-mono text-[11px] text-[var(--spa-text-secondary)]">
                  Admin-configured 8-squad fleet deployed when this Fleet Commander occupies an AI
                  seat (PvE / Duel / Campaign).
                </span>
                <div className="flex items-center gap-2">
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleAutoFillPilots}
                  >
                    <Wand2 className="w-3.5 h-3.5 mr-1" />
                    Auto-Fill Pilots
                  </DeckButton>
                  <InlineConfirmArm
                    label="Clear 8 Squads"
                    confirmPrompt="CLEAR ALL?"
                    iconOnly={false}
                    onConfirm={handleClearAllSquads}
                  />
                </div>
              </div>

              <FleetDockCard
                title={`${pilotDraft.name || 'Fleet Commander'} — AI Battalions I & II`}
                units={unitsByClass}
                deployableUnits={deployableUnits}
                squadCostMultiplier={1.0}
                squadsById={squadsById}
                onUpdateSquad={handleUpdateSquad}
                statusToast={fleetStatusToast}
                onDismissStatus={() => setFleetStatusToast(null)}
                resetKey={pilotDraft.pilotId || pilotDraft.slug}
                pilotDock={{
                  catalog: playerCatalogShim,
                  slotErrors: fleetValidation.slotErrors,
                  showFlagshipBay: false,
                  onOpenPilotEnlistment: (target) => setEnlistTarget(target),
                  onClearPilot: (sqId, shipIdx) => {
                    handleUpdateSquad(sqId, (sq) => {
                      const nextPids = Array.from(
                        { length: sq.units.length },
                        (_, i) => sq.pilotIds?.[i] ?? 0
                      );
                      nextPids[shipIdx] = 0;
                      return { ...sq, pilotIds: nextPids };
                    });
                  },
                }}
              />
            </div>
          )}

          {/* TAB 3: AI MACRO & NAV */}
          {activeTab === 'macro-nav' && (
            <div className="flex flex-col gap-3">
              <CommanderDeployProfileSection
                draft={commanderDraftShim}
                savedBaseline={savedBaselineShim}
                roleSquadOptions={roleSquadOptions}
                openingSeqHighlight=""
                onPatchProfile={handlePatchProfile}
                onAppendOpeningSquad={handleAppendOpeningSquad}
                onRemoveOpeningStep={handleRemoveOpeningStep}
              />
              <CommanderFlagshipNavSection
                draft={commanderDraftShim}
                savedBaseline={savedBaselineShim}
                onPatchNav={handlePatchNav}
              />
            </div>
          )}

          {/* TAB 4: EXPRESSIONS & BARKS */}
          {activeTab === 'narrative' && (
            <div className="flex flex-col gap-3">
              {campaignErr && (
                <div className="border border-rose-500/60 bg-rose-950/50 px-3 py-2 font-mono text-[11px] text-rose-200">
                  {campaignErr}
                </div>
              )}
              {narrativeMsg && (
                <div className="border border-emerald-500/50 bg-emerald-950/40 px-3 py-2 font-mono text-[11px] text-emerald-200">
                  {narrativeMsg}
                </div>
              )}

              {/* Expression Sprites with Direct Media Library Upload/Cutout */}
              <section className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                  <div>
                    <div className="font-display text-xs font-bold uppercase tracking-[0.12em] text-cyan-300 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5" />
                      Expression Sprites
                    </div>
                    <div className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                      {linkedCharacter
                        ? `Linked Narrative Cast: ${linkedCharacter.name} (${linkedCharacter.slug})`
                        : 'Uploading any expression auto-provisions a linked Narrative Cast entry for this commander.'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={campaignLoading || narrativeBusy}
                      onClick={() => void refreshCampaignSnap()}
                    >
                      <RefreshCw className={cn('w-3.5 h-3.5 mr-1', campaignLoading && 'animate-spin')} />
                      Refresh
                    </DeckButton>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {expressionTags.map((tag) => {
                    const expr = (linkedCharacter?.expressions ?? []).find(
                      (e) => e.expressionTag === tag
                    );
                    const imgUrl = expr?.spritePath
                      ? resolveNarrativeMediaUrl(expr.spritePath)
                      : '';
                    return (
                      <div
                        key={tag}
                        className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-panel)] p-2 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                            {tag}
                          </span>
                          {expr ? (
                            <span className="font-mono text-[9px] text-emerald-400 uppercase">
                              Assigned
                            </span>
                          ) : (
                            <span className="font-mono text-[9px] text-slate-500 uppercase">
                              Empty
                            </span>
                          )}
                        </div>
                        <div className="h-24 w-full bg-slate-950/90 border border-slate-800 flex items-center justify-center overflow-hidden">
                          {imgUrl ? (
                            <img
                              src={imgUrl}
                              alt={`${pilotDraft.name} ${tag}`}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <span className="font-mono text-[10px] text-slate-600">
                              No sprite assigned
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <DeckButton
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="flex-1"
                            disabled={narrativeBusy}
                            onClick={() => openExpressionMediaPicker(tag, 'cutout', expr?.spritePath)}
                          >
                            <Upload className="w-3 h-3 mr-1" />
                            Upload
                          </DeckButton>
                          <DeckButton
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="flex-1"
                            disabled={narrativeBusy}
                            onClick={() => openExpressionMediaPicker(tag, 'browse', expr?.spritePath)}
                          >
                            <FolderOpen className="w-3 h-3 mr-1" />
                            Library
                          </DeckButton>
                          {expr && (
                            <button
                              type="button"
                              title={`Remove ${tag} expression`}
                              disabled={narrativeBusy}
                              onClick={() => void handleDeleteExpression(expr.id, tag)}
                              className="p-1.5 border border-rose-500/40 bg-rose-950/40 text-rose-300 hover:bg-rose-900/60"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Add Custom Expression Tag */}
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--spa-border-dim)] pt-2.5">
                  <Input
                    value={customTagInput}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      setCustomTagInput(e.target.value)
                    }
                    placeholder="Custom expression tag (e.g. enraged, comms_glitch)"
                    className="h-8 max-w-xs bg-[var(--spa-surface-well)] font-mono text-xs"
                  />
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!customTagInput.trim() || narrativeBusy}
                    onClick={() => {
                      const clean = customTagInput.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
                      if (!clean) return;
                      setCustomTagInput('');
                      openExpressionMediaPicker(clean, 'cutout');
                    }}
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Upload Custom Tag
                  </DeckButton>
                </div>
              </section>

              {/* Assigned Telemetry Barks (Compact Read/Link View) */}
              <section className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-1.5">
                  <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-amber-300 flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5" />
                    Assigned Telemetry Barks ({pilotBarks.length})
                  </span>
                  <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                    Edit bark triggers &amp; voice lines in Campaign Studio → Telemetry Barks
                  </span>
                </div>

                {!pilotDraft.pilotId ? (
                  <div className="font-mono text-[11px] text-slate-400 py-2">
                    Save this pilot first to bind telemetry barks to their pilot ID.
                  </div>
                ) : pilotBarks.length === 0 ? (
                  <div className="font-mono text-[11px] text-slate-400 py-2">
                    No telemetry barks assigned to pilot #{pilotDraft.pilotId} yet.
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1">
                    {pilotBarks.map((bark) => {
                      const meta = SEMANTIC_TRIGGER_META.find((m) => m.key === bark.triggerKey);
                      return (
                        <div
                          key={bark.id}
                          className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-panel)] px-2.5 py-1.5 flex items-start justify-between gap-2 font-mono text-[11px]"
                        >
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-cyan-300 font-bold">
                                {meta?.label ?? bark.triggerKey}
                              </span>
                              <span className="text-[10px] px-1 border border-amber-400/40 text-amber-300 uppercase">
                                {bark.expressionTag}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                P{bark.priority} · CD {bark.cooldownSec}s
                              </span>
                            </div>
                            <p className="text-slate-200 text-[11px] truncate">{bark.lineText}</p>
                          </div>
                          {bark.audioPath && (
                            <span className="text-[9px] text-emerald-400 uppercase shrink-0">
                              <Sparkles className="w-3 h-3 inline mr-0.5" />
                              VO
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </FloatingWindow>

      {/* Manual Pilot Enlistment Modal for AI Fleet Squad Bays */}
      <PilotEnlistmentModal
        target={enlistTarget}
        currentAssignedPilotId={
          enlistTarget
            ? squadsById[enlistTarget.squadId]?.pilotIds?.[enlistTarget.shipIndex] ?? 0
            : 0
        }
        catalog={playerCatalogShim}
        units={unitsByClass}
        activePilotSlots={currentFleetSlots}
        onClose={() => setEnlistTarget(null)}
        onAssign={(target, pilotId) => {
          handleUpdateSquad(target.squadId, (sq) => {
            const nextPids = Array.from(
              { length: sq.units.length },
              (_, i) => sq.pilotIds?.[i] ?? 0
            );
            nextPids[target.shipIndex] = pilotId;
            return { ...sq, pilotIds: nextPids };
          });
          setEnlistTarget(null);
        }}
        onRevertToDrone={(target) => {
          handleUpdateSquad(target.squadId, (sq) => {
            const nextPids = Array.from(
              { length: sq.units.length },
              (_, i) => sq.pilotIds?.[i] ?? 0
            );
            nextPids[target.shipIndex] = 0;
            return { ...sq, pilotIds: nextPids };
          });
          setEnlistTarget(null);
        }}
      />
    </>
  );
};
