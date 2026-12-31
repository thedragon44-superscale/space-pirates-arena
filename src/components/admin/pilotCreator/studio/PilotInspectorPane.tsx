import React, { useMemo } from 'react';
import { Check, Crown, Gift, RotateCcw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import {
  DeckButton,
  SpriteFramingDeck,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSwitchRow,
} from '@/components/admin/ui';
import type { LoreNation, SPACosmeticKit, SPAUnitConfig } from '../../../../services/spaService';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotAdminCatalogResponse,
  PilotFormationPlacement,
  PilotProfile,
  PilotRank,
} from '../../../../services/pilotAdminService';
import {
  type buildUnitModifierRegistryMap,
  formatPerkModifierSummary,
  formatSkillModifierSummary,
} from '../../../../utils/unitStatModifiers';
import type { defaultSpriteFraming } from '@/utils/factionStyles';
import { RankSymbolIcon } from '../../../common/RankSymbolIcon';
import { PilotCosmeticKitStudio } from '../../cosmeticKitStudio';
import { summarizeFleetCommanderConfig } from './FleetCommanderStudioWindow';
import {
  MAX_ACTIVE_PILOT_SKILLS,
  PLACEMENT_OPTIONS,
  type PendingConfirmDelete,
  type PilotInspectorTab,
  type StatusBanner,
  fieldLabelCls,
  formatCommandScopeLabel,
  formatDoctrineCategoryLabel,
  formatDoctrineLayerSummary,
  formatEnumLabel,
  getRankDoctrineCategories,
  inputCls,
  isDoctrineCompatibleWithMacro,
  monoInputCls,
  normalizeComparableField,
} from '../pilotCreatorUtils';

export interface PilotInspectorPaneProps {
  catalog: PilotAdminCatalogResponse;
  pilotDraft: PilotProfile;
  savedPilot: PilotProfile | null;
  inspectorTab: PilotInspectorTab;
  onInspectorTabChange: (tab: PilotInspectorTab) => void;
  selectedRank?: PilotRank;
  selectedFaction?: LoreNation;
  selectedRankOrder: number;
  canConfigureAux: boolean;
  effectiveFactions: LoreNation[];
  activePortraitFraming: ReturnType<typeof defaultSpriteFraming>;
  cosmeticKits: SPACosmeticKit[];
  cosmeticKitDraft: SPACosmeticKit | null;
  legalDoctrines: CatalogDoctrine[];
  legalSkills: CatalogSkill[];
  legalPerks: CatalogPerk[];
  equippedLegalDoctrineCount: number;
  equippedLegalSkillCount: number;
  equippedLegalPerkCount: number;
  unitModifierRegistryMap: ReturnType<typeof buildUnitModifierRegistryMap>;
  busy: boolean;
  fleetStudioOpen: boolean;
  stockFlagship?: SPAUnitConfig | null;
  onToggleFleetStudio: () => void;
  onCloseFleetStudio: () => void;
  onUpdateDraft: React.Dispatch<React.SetStateAction<PilotProfile>>;
  onRankChange: (nextRankSlug: string) => void;
  onUndoRankChange: () => void;
  onToggleKitId: (field: 'doctrineIds' | 'skillIds' | 'perkIds', id: number) => void;
  onGrantPilotToSelf: (pilot: PilotProfile) => void;
  onRequestDelete: (target: PendingConfirmDelete) => void;
  onChangeCosmeticDraft: (next: SPACosmeticKit | null) => void;
  onBindExistingCosmeticKit: (kit: SPACosmeticKit | null) => void;
  onCosmeticCatalogUpdated: (kits: SPACosmeticKit[], boundKit: SPACosmeticKit | null) => void;
  onStatus: (msg: StatusBanner | null) => void;
  isAdmin?: boolean;
}

export const PilotInspectorPane: React.FC<PilotInspectorPaneProps> = ({
  catalog,
  pilotDraft,
  savedPilot,
  inspectorTab,
  onInspectorTabChange,
  selectedRank,
  selectedFaction,
  selectedRankOrder,
  canConfigureAux,
  effectiveFactions,
  activePortraitFraming,
  cosmeticKits,
  cosmeticKitDraft,
  legalDoctrines,
  legalSkills,
  legalPerks,
  equippedLegalDoctrineCount,
  equippedLegalSkillCount,
  equippedLegalPerkCount,
  unitModifierRegistryMap,
  busy,
  fleetStudioOpen,
  stockFlagship,
  onToggleFleetStudio,
  onCloseFleetStudio,
  onUpdateDraft,
  onRankChange,
  onUndoRankChange,
  onToggleKitId,
  onGrantPilotToSelf,
  onRequestDelete,
  onChangeCosmeticDraft,
  onBindExistingCosmeticKit,
  onCosmeticCatalogUpdated,
  onStatus,
  isAdmin = true,
}) => {
  const isPilotFieldDirty = <K extends keyof PilotProfile>(key: K): boolean => {
    if (!savedPilot) return false;
    return (
      JSON.stringify(normalizeComparableField(pilotDraft, key)) !==
      JSON.stringify(normalizeComparableField(savedPilot, key))
    );
  };

  const isFleetCommander = Boolean(pilotDraft.isFleetCommander);
  const fcSummary = useMemo(
    () => (isFleetCommander ? summarizeFleetCommanderConfig(pilotDraft, stockFlagship) : null),
    [isFleetCommander, pilotDraft, stockFlagship]
  );

  const inspectorTabItems = useMemo<readonly TacticalTabItem<PilotInspectorTab>[]>(() => {
    const baseTabs: TacticalTabItem<PilotInspectorTab>[] = [
      { id: 'identity', label: 'Identity', accent: 'amber' },
      { id: 'framing', label: 'Framing', accent: 'cyan' },
      {
        id: 'cosmetics',
        label: 'Cosmetics & Card',
        badge: cosmeticKitDraft ? 1 : undefined,
        accent: 'magenta',
      },
      { id: 'combat', label: 'Combat Role', accent: 'emerald' },
      { id: 'comms', label: 'Comms', accent: 'cyan' },
      {
        id: 'doctrines',
        label: 'Doctrines',
        badge: equippedLegalDoctrineCount,
        accent: 'amber',
      },
      {
        id: 'skills',
        label: 'Skills',
        badge: equippedLegalSkillCount,
        accent: 'cyan',
      },
    ];
    if (!isFleetCommander) {
      baseTabs.push({
        id: 'perks',
        label: 'Perks',
        badge: equippedLegalPerkCount,
        accent: 'magenta',
      });
    }
    return baseTabs;
  }, [
    isFleetCommander,
    equippedLegalDoctrineCount,
    equippedLegalSkillCount,
    equippedLegalPerkCount,
    cosmeticKitDraft,
  ]);

  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] overflow-hidden">
      {/* Pilot Header & Quick Actions */}
      <div className="shrink-0 px-4 py-2.5 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <RankSymbolIcon
            symbolKey={selectedRank?.symbolKey}
            rankSlug={pilotDraft.rankSlug}
            primaryColor={pilotDraft.cardFrameColor || selectedRank?.accentColor || undefined}
            secondaryColor={selectedRank?.accentColorSecondary || undefined}
            size={22}
          />
          <div className="min-w-0">
            <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
              {pilotDraft.pilotId > 0
                ? pilotDraft.name || `Pilot #${pilotDraft.pilotId}`
                : 'Creating New Pilot'}
            </div>
            <div className="font-mono text-[10px] text-[var(--spa-text-secondary)] truncate">
              {pilotDraft.pilotId > 0 ? `#${pilotDraft.pilotId} · ` : ''}
              {selectedRank
                ? `${selectedRank.displayName} (R${selectedRank.rankOrder} · ${formatCommandScopeLabel(
                    selectedRank
                  )})`
                : pilotDraft.rankSlug}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {pilotDraft.pilotId > 0 && (
            <>
              <DeckButton
                size="sm"
                variant="emerald"
                disabled={busy}
                onClick={() => onGrantPilotToSelf(pilotDraft)}
              >
                <Gift className="size-3" />
                <span>Grant +1</span>
              </DeckButton>
              <DeckButton
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() =>
                  onRequestDelete({
                    kind: 'pilot',
                    id: pilotDraft.pilotId,
                    name: pilotDraft.name || `Pilot #${pilotDraft.pilotId}`,
                    slug: pilotDraft.slug,
                  })
                }
              >
                <Trash2 className="size-3" />
                <span>Delete</span>
              </DeckButton>
            </>
          )}
        </div>
      </div>

      {/* TacticalTabBar replacing 6 accordions */}
      <div className="shrink-0 px-3 pt-2 bg-[var(--spa-surface-well)] border-b-2 border-[var(--spa-border-dim)]">
        <TacticalTabBar
          items={inspectorTabItems}
          value={inspectorTab}
          onChange={onInspectorTabChange}
          size="sm"
          className="border-b-0"
        />
      </div>

      {/* Active Inspector Tab Body */}
      <div
        className={
          inspectorTab === 'cosmetics'
            ? 'flex-1 min-h-0 overflow-hidden p-2.5 flex flex-col'
            : 'flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4'
        }
      >
        {/* TAB: FRAMING (SpriteFramingDeck with Flip X) */}
        {inspectorTab === 'framing' && (
          <SpriteFramingDeck
            imagePath={pilotDraft.portraitAssetKey}
            framing={activePortraitFraming}
            defaultViewport="ccg"
            disabled={busy}
            alt={pilotDraft.name || 'Pilot sprite'}
            onChange={(nextFraming) =>
              onUpdateDraft((prev) => ({
                ...prev,
                portraitFraming: nextFraming,
              }))
            }
          />
        )}

        {/* TAB: SIGNATURE COSMETICS & COLLECTOR CARD STUDIO */}
        {inspectorTab === 'cosmetics' && (
          <PilotCosmeticKitStudio
            pilot={pilotDraft}
            rank={selectedRank}
            faction={selectedFaction}
            factions={effectiveFactions}
            allKits={cosmeticKits}
            draftKit={cosmeticKitDraft}
            busy={busy}
            isAdmin={isAdmin}
            onChangeDraft={onChangeCosmeticDraft}
            onBindExistingKit={onBindExistingCosmeticKit}
            onCatalogUpdated={onCosmeticCatalogUpdated}
            onStatus={onStatus}
          />
        )}

        {/* TAB: IDENTITY & LORE */}
        {inspectorTab === 'identity' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className={isPilotFieldDirty('name') ? 'spa-field-dirty p-1.5 -m-1.5' : undefined}>
              <div className="flex items-center justify-between gap-1">
                <Label className={fieldLabelCls}>Display Name *</Label>
                {isPilotFieldDirty('name') && savedPilot && (
                  <button
                    type="button"
                    title="Undo name change"
                    onClick={() => onUpdateDraft((prev) => ({ ...prev, name: savedPilot.name }))}
                    className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                  >
                    <span>MOD</span>
                    <RotateCcw className="size-2.5" />
                  </button>
                )}
              </div>
              <Input
                value={pilotDraft.name}
                onChange={(e) => onUpdateDraft((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g. Vance Kestrel"
                className={`${inputCls} ${
                  isPilotFieldDirty('name') ? 'border-amber-400/80 text-amber-200' : ''
                }`}
              />
            </div>
            <div
              className={
                isPilotFieldDirty('callsign')
                  ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5'
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-1">
                <Label className={fieldLabelCls}>Callsign</Label>
                {isPilotFieldDirty('callsign') && savedPilot && (
                  <button
                    type="button"
                    title="Undo callsign change"
                    onClick={() =>
                      onUpdateDraft((prev) => ({ ...prev, callsign: savedPilot.callsign }))
                    }
                    className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                  >
                    <span>MOD</span>
                    <RotateCcw className="size-2.5" />
                  </button>
                )}
              </div>
              <Input
                value={pilotDraft.callsign}
                onChange={(e) => onUpdateDraft((prev) => ({ ...prev, callsign: e.target.value }))}
                placeholder="e.g. IRON HAWK"
                className={`${inputCls} ${
                  isPilotFieldDirty('callsign') ? 'border-amber-400/80 text-amber-200' : ''
                }`}
              />
            </div>
            <div
              className={
                isPilotFieldDirty('rankSlug')
                  ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5'
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-1">
                <Label className={fieldLabelCls}>Rank (DB-Driven) *</Label>
                {isPilotFieldDirty('rankSlug') && savedPilot && (
                  <button
                    type="button"
                    title="Undo rank change (restores saved rank, kit bindings & aux settings)"
                    onClick={onUndoRankChange}
                    className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                  >
                    <span>
                      {savedPilot.rankSlug}→{pilotDraft.rankSlug}
                    </span>
                    <RotateCcw className="size-2.5" />
                  </button>
                )}
              </div>
              <TacticalSelect
                accent="amber"
                dirty={isPilotFieldDirty('rankSlug')}
                ariaLabel="Pilot rank"
                value={pilotDraft.rankSlug}
                onValueChange={onRankChange}
                options={catalog.ranks.map((r) => ({
                  value: r.rankSlug,
                  label: `${r.rankOrder}. ${r.displayName}`,
                  metaRight: formatCommandScopeLabel(r),
                  colorDot: r.accentColor || undefined,
                }))}
              />
            </div>
            <div
              className={
                isPilotFieldDirty('factionSlug')
                  ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5'
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-1">
                <Label className={fieldLabelCls}>Faction (Canon Lore Nation)</Label>
                {isPilotFieldDirty('factionSlug') && savedPilot && (
                  <button
                    type="button"
                    title="Undo faction change"
                    onClick={() =>
                      onUpdateDraft((prev) => ({ ...prev, factionSlug: savedPilot.factionSlug }))
                    }
                    className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                  >
                    <span>MOD</span>
                    <RotateCcw className="size-2.5" />
                  </button>
                )}
              </div>
              {effectiveFactions.length > 0 ? (
                <TacticalSelect
                  accent="amber"
                  dirty={isPilotFieldDirty('factionSlug')}
                  ariaLabel="Pilot faction"
                  value={pilotDraft.factionSlug}
                  onValueChange={(val) => onUpdateDraft((prev) => ({ ...prev, factionSlug: val }))}
                  options={[
                    { value: 'independent', label: 'Independent / Corsair' },
                    ...effectiveFactions.map((n) => ({
                      value: n.nationKey,
                      label: n.name,
                      colorDot: n.accentColor || undefined,
                    })),
                  ]}
                />
              ) : (
                <Input
                  value={pilotDraft.factionSlug}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({ ...prev, factionSlug: e.target.value }))
                  }
                  placeholder="iun / voss_syndicates / cloud_leagues / vesper_monarchy"
                  className={monoInputCls}
                />
              )}
            </div>
            <div
              className={
                isPilotFieldDirty('slug')
                  ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5'
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-1">
                <Label className={fieldLabelCls}>Unique Slug *</Label>
                {isPilotFieldDirty('slug') && savedPilot && (
                  <button
                    type="button"
                    title="Undo slug change"
                    onClick={() => onUpdateDraft((prev) => ({ ...prev, slug: savedPilot.slug }))}
                    className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                  >
                    <span>MOD</span>
                    <RotateCcw className="size-2.5" />
                  </button>
                )}
              </div>
              <Input
                value={pilotDraft.slug}
                onChange={(e) => onUpdateDraft((prev) => ({ ...prev, slug: e.target.value }))}
                placeholder="e.g. vance_kestrel_captain"
                className={`${monoInputCls} ${
                  isPilotFieldDirty('slug') ? 'border-amber-400/80 text-amber-200' : ''
                }`}
              />
            </div>
            <div
              className={
                isPilotFieldDirty('loreCharacterGroup')
                  ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5'
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-1">
                <Label className={fieldLabelCls}>Lore Character Group</Label>
                {isPilotFieldDirty('loreCharacterGroup') && savedPilot && (
                  <button
                    type="button"
                    title="Undo lore group change"
                    onClick={() =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        loreCharacterGroup: savedPilot.loreCharacterGroup,
                      }))
                    }
                    className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                  >
                    <span>MOD</span>
                    <RotateCcw className="size-2.5" />
                  </button>
                )}
              </div>
              <Input
                value={pilotDraft.loreCharacterGroup}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({ ...prev, loreCharacterGroup: e.target.value }))
                }
                placeholder="e.g. vance_kestrel (links promotions)"
                className={`${monoInputCls} ${
                  isPilotFieldDirty('loreCharacterGroup')
                    ? 'border-amber-400/80 text-amber-200'
                    : ''
                }`}
              />
            </div>
            <div
              className={`md:col-span-2 ${
                isPilotFieldDirty('bio')
                  ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <Label className={fieldLabelCls}>Bio / Tactical Lore</Label>
                {isPilotFieldDirty('bio') && savedPilot && (
                  <button
                    type="button"
                    title="Undo bio change"
                    onClick={() => onUpdateDraft((prev) => ({ ...prev, bio: savedPilot.bio }))}
                    className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                  >
                    <span>MOD</span>
                    <RotateCcw className="size-2.5" />
                  </button>
                )}
              </div>
              <Textarea
                value={pilotDraft.bio}
                onChange={(e) => onUpdateDraft((prev) => ({ ...prev, bio: e.target.value }))}
                placeholder="Background dossier shown in inspection modals..."
                rows={3}
                className={cn(
                  'spa-input-deck w-full p-2 text-xs',
                  isPilotFieldDirty('bio') && 'spa-field-dirty'
                )}
              />
            </div>

            {/* Unified Fleet Commander Role Toggle & Floating Studio Launcher */}
            <div className="md:col-span-2 border border-amber-500/35 bg-amber-500/[0.05] p-3 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <TacticalSwitchRow
                    label="Fleet Commander (Flagship Moveset + AI Fleet Seat)"
                    checked={isFleetCommander}
                    disabled={busy}
                    onCheckedChange={(checked) => {
                      if (!checked) {
                        onCloseFleetStudio();
                      }
                      onUpdateDraft((prev) => ({
                        ...prev,
                        isFleetCommander: checked,
                        perkIds: checked ? [] : prev.perkIds,
                        fleetCommanderConfig: checked
                          ? prev.fleetCommanderConfig ?? {}
                          : prev.fleetCommanderConfig,
                      }));
                    }}
                  />
                  <p className="font-mono text-[10px] text-[var(--spa-text-secondary)] mt-1">
                    Allows slotting into Flagship Bay &amp; AI seats (any rank). Replaces Perks with
                    Flagship Moveset overrides; Doctrines &amp; Skills remain active when
                    flex-slotted in squads.
                  </p>
                </div>

                {isFleetCommander && fcSummary && (
                  <DeckButton
                    type="button"
                    size="sm"
                    variant={fleetStudioOpen ? 'amber' : 'secondary'}
                    className="w-fit shrink-0"
                    onClick={onToggleFleetStudio}
                  >
                    <Crown className="size-3.5" />
                    <span>
                      {fleetStudioOpen ? 'Hide Fleet Command Studio' : 'Open Fleet Command Studio'}
                    </span>
                    <span className="ml-1.5 px-1.5 py-0.5 bg-slate-950/75 border border-amber-400/40 font-mono text-[9.5px] text-amber-200">
                      {fcSummary.isTuned ? 'Tuned' : 'Stock'} · {fcSummary.squadCount}/8 Squads
                    </span>
                    <SlidersHorizontal className="size-3 ml-0.5 opacity-80" />
                  </DeckButton>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: COMBAT ROLE & COMMAND SHIP AUXILIARIES */}
        {inspectorTab === 'combat' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label className={fieldLabelCls}>Preferred Unit Class (Affinity)</Label>
              <TacticalSelect
                compact
                searchable
                accent="amber"
                ariaLabel="Preferred unit class"
                value={pilotDraft.preferredUnitClass || '__none__'}
                onValueChange={(val) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    preferredUnitClass: val === '__none__' ? '' : val,
                  }))
                }
                options={[
                  { value: '__none__', label: 'None (Universal)' },
                  ...catalog.unitClasses.map((u) => ({
                    value: u.unitClass,
                    label: u.displayName,
                    metaRight: u.unitClass,
                  })),
                ]}
              />
            </div>
            <div>
              <Label className={fieldLabelCls}>Formation Placement Preference</Label>
              <TacticalSelect
                compact
                accent="amber"
                ariaLabel="Formation placement"
                value={pilotDraft.formationPlacementPref}
                onValueChange={(val) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    formationPlacementPref: val as PilotFormationPlacement,
                  }))
                }
                options={PLACEMENT_OPTIONS.map((p) => ({
                  value: p,
                  label: formatEnumLabel(p),
                }))}
              />
            </div>

            {/* Admiral-Tier Command Ship Auxiliaries */}
            <div
              className={cn(
                'md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-none border-2 border-[var(--spa-amber)]/50 bg-[var(--spa-surface-well)]',
                !canConfigureAux && 'spa-hazard-hatch opacity-75'
              )}
            >
              <div>
                <Label className={fieldLabelCls}>
                  Command Ship Aux Cap {!canConfigureAux && '(ADMIRAL-TIER ONLY)'}
                </Label>
                <TacticalNumberInput
                  value={pilotDraft.commandShipAuxCap}
                  min={0}
                  max={12}
                  integer
                  unit="AUX"
                  size="sm"
                  disabled={!canConfigureAux}
                  ariaLabel="Command Ship Aux Cap"
                  onCommit={(commandShipAuxCap) =>
                    onUpdateDraft((prev) => ({ ...prev, commandShipAuxCap }))
                  }
                />
              </div>
              <div>
                <Label className={fieldLabelCls}>Command Ship Aux Unit Class</Label>
                <TacticalSelect
                  compact
                  searchable
                  accent="amber"
                  ariaLabel="Command ship aux unit class"
                  disabled={!canConfigureAux}
                  value={pilotDraft.commandShipAuxUnitClass || '__none__'}
                  onValueChange={(val) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      commandShipAuxUnitClass: val === '__none__' ? '' : val,
                    }))
                  }
                  options={[
                    { value: '__none__', label: 'None' },
                    ...catalog.unitClasses.map((u) => ({
                      value: u.unitClass,
                      label: u.displayName,
                      metaRight: u.unitClass,
                    })),
                  ]}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB: COMMS & AVAILABILITY */}
        {inspectorTab === 'comms' && (
          <div className="flex flex-col gap-3">
            <div>
              <Label className={fieldLabelCls}>Comms Pack Key</Label>
              <input
                type="text"
                value={pilotDraft.commsPackKey}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({ ...prev, commsPackKey: e.target.value }))
                }
                placeholder="e.g. comms_pack_iun_01"
                className={monoInputCls}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TacticalSwitchRow
                label="Starter Roster"
                description="Included in new player starter grants"
                checked={pilotDraft.isStarter}
                onCheckedChange={(v) => onUpdateDraft((prev) => ({ ...prev, isStarter: v }))}
                size="sm"
                accent="cyan"
              />
              <TacticalSwitchRow
                label="Enabled In Game"
                description="Available for Barracks, Packs & Missions"
                checked={pilotDraft.isEnabled}
                onCheckedChange={(v) => onUpdateDraft((prev) => ({ ...prev, isEnabled: v }))}
                size="sm"
                accent="emerald"
              />
            </div>
          </div>
        )}

        {/* TAB: RANK-ELIGIBLE AI DOCTRINES (Echelon Cascade choices: 1 per category) */}
        {inspectorTab === 'doctrines' && (() => {
          const allowedCategories = getRankDoctrineCategories(selectedRank);
          const selectedMacroDoc = legalDoctrines.find(
            (d) => d.brainLayer === 'macro' && pilotDraft.doctrineIds.includes(d.doctrineId)
          );
          const echelonNote =
            selectedRank?.commandScope === 'squad'
              ? 'Squad Commander — picks Macro Objective, Targeting, Formation & Approach Tactic (Targeting & Approach Tactic cannot contradict Macro).'
              : selectedRank?.commandScope === 'battalion'
              ? 'Battalion Officer — supplies Targeting, Formation & Approach Tactic when no Commander is alive in squad (no Macro).'
              : selectedRank?.commandScope === 'squad_fallback'
              ? 'Dormant Tactical XO — supplies Targeting, Formation & Approach Tactic when no Commander or Captain is alive in squad (no Macro).'
              : selectedRank?.commandScope === 'fleet'
              ? 'AI Fleet Commander — picks Macro Objective for own Flagship Squad.'
              : 'Personal Combat Loop — squad-cohesive base behavior when unled.';

          return (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[var(--spa-text-secondary)]">
                <span>
                  [{selectedRank?.displayName ?? 'RANK'} · CHOICES:{' '}
                  {allowedCategories.map(formatDoctrineCategoryLabel).join(' · ')} (
                  {legalDoctrines.length})]
                </span>
                <span className="px-1.5 py-0.5 bg-[var(--spa-emerald)] text-[#06070a] font-bold">
                  [{equippedLegalDoctrineCount} / {allowedCategories.length} SELECTED]
                </span>
              </div>
              <div className="px-2.5 py-1.5 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[10px] text-[var(--spa-text-secondary)]">
                {echelonNote} Select up to 1 choice per category.
              </div>
              {allowedCategories.map((category) => {
                const catDocs = legalDoctrines.filter((d) => d.brainLayer === category);
                const selectedDoc = catDocs.find((d) =>
                  pilotDraft.doctrineIds.includes(d.doctrineId)
                );
                return (
                  <div key={category} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)] border-b border-[var(--spa-border-dim)] pb-1">
                      <span>
                        {formatDoctrineCategoryLabel(category)} ({catDocs.length})
                      </span>
                      <span
                        className={cn(
                          'font-normal normal-case tracking-normal text-[10px] truncate',
                          selectedDoc
                            ? 'text-[var(--spa-emerald)]'
                            : 'text-[var(--spa-text-muted)]'
                        )}
                      >
                        {selectedDoc
                          ? `Selected: ${selectedDoc.displayName}`
                          : 'None (falls back to Squad Base Loop)'}
                      </span>
                    </div>
                    {catDocs.length === 0 ? (
                      <div className="px-2.5 py-2 border border-dashed border-[var(--spa-border-dim)] font-mono text-[10px] text-[var(--spa-text-muted)]">
                        No enabled {formatDoctrineCategoryLabel(category)} doctrines in catalog yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {catDocs.map((d) => {
                          const on = pilotDraft.doctrineIds.includes(d.doctrineId);
                          const macroCompatible = isDoctrineCompatibleWithMacro(
                            d,
                            selectedMacroDoc
                          );
                          const blockedByMacro = !on && !macroCompatible;
                          return (
                            <button
                              key={d.doctrineId}
                              type="button"
                              disabled={blockedByMacro}
                              title={
                                blockedByMacro && selectedMacroDoc
                                  ? `Contradicts active Macro Objective (${selectedMacroDoc.displayName})`
                                  : undefined
                              }
                              onClick={() => onToggleKitId('doctrineIds', d.doctrineId)}
                              className={cn(
                                'p-2.5 rounded-none border-2 text-left spa-snap',
                                blockedByMacro
                                  ? 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-muted)] opacity-45 cursor-not-allowed'
                                  : on
                                  ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-text-primary)] cursor-pointer'
                                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] cursor-pointer'
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-bold truncate flex items-center gap-1.5">
                                  {on && (
                                    <Check className="size-3.5 text-[var(--spa-emerald)] shrink-0" />
                                  )}
                                  {d.displayName}
                                </span>
                                <span
                                  className={cn(
                                    'px-1 py-0.5 border font-mono text-[9px] uppercase shrink-0',
                                    blockedByMacro
                                      ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                                      : 'bg-[var(--spa-bg-deck)] border-[var(--spa-border-dim)]'
                                  )}
                                >
                                  {blockedByMacro
                                    ? 'Conflicts w/ Macro'
                                    : formatDoctrineCategoryLabel(d.brainLayer)}
                                </span>
                              </div>
                              <div className="font-mono text-[10px] text-[var(--spa-text-muted)] mt-1 truncate">
                                {formatDoctrineLayerSummary(d)}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              {allowedCategories.length === 0 && (
                <div className="font-mono text-xs text-[var(--spa-text-muted)] py-4">
                  No AI doctrine categories configured for {selectedRank?.displayName ?? 'this rank'}.
                </div>
              )}
            </div>
          );
        })()}

        {/* TAB: RANK-ELIGIBLE COMBAT SKILLS */}
        {inspectorTab === 'skills' && (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[var(--spa-text-secondary)]">
              <span>
                [{selectedRank?.displayName ?? `R${selectedRankOrder}`} · MAX{' '}
                {MAX_ACTIVE_PILOT_SKILLS} ACTIVE IN 60HZ]
              </span>
              <span
                className={cn(
                  'px-1.5 py-0.5 font-bold',
                  equippedLegalSkillCount > MAX_ACTIVE_PILOT_SKILLS
                    ? 'bg-[var(--spa-danger)] text-[#06070a]'
                    : 'bg-[var(--spa-cyan)] text-[#06070a]'
                )}
              >
                [{equippedLegalSkillCount} / {MAX_ACTIVE_PILOT_SKILLS} EQUIPPED]
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {legalSkills.map((s) => {
                const on = pilotDraft.skillIds.includes(s.skillId);
                const capBlocked = !on && equippedLegalSkillCount >= MAX_ACTIVE_PILOT_SKILLS;
                return (
                  <button
                    key={s.skillId}
                    type="button"
                    disabled={capBlocked}
                    title={
                      capBlocked
                        ? `Max ${MAX_ACTIVE_PILOT_SKILLS} active skills reached — unequip a skill first`
                        : undefined
                    }
                    onClick={() => onToggleKitId('skillIds', s.skillId)}
                    className={cn(
                      'p-2.5 rounded-none border-2 text-left spa-snap',
                      on
                        ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-text-primary)] cursor-pointer'
                        : capBlocked
                        ? 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-muted)] opacity-50 cursor-not-allowed'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] cursor-pointer'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold truncate flex items-center gap-1.5">
                        {on && <Check className="size-3.5 text-[var(--spa-cyan)] shrink-0" />}
                        {s.displayName}
                      </span>
                      <span className="px-1 py-0.5 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] font-mono text-[9px] shrink-0">
                        R{s.minRankOrder}+ · {s.cooldownSec}s CD
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-[var(--spa-text-muted)] mt-1 truncate">
                      {formatEnumLabel(s.triggerType)} ({formatEnumLabel(s.scopeType)}) →{' '}
                      <span className="text-[var(--spa-cyan)]">
                        {formatSkillModifierSummary(s, unitModifierRegistryMap, 3)}
                      </span>
                    </div>
                  </button>
                );
              })}
              {legalSkills.length === 0 && (
                <div className="col-span-full font-mono text-xs text-[var(--spa-text-muted)] py-4">
                  No enabled combat skills configured for {selectedRank?.displayName ?? 'this rank'}.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: RANK-ELIGIBLE PASSIVES, AURAS & CHAIN PERKS (hidden for Fleet Commanders) */}
        {inspectorTab === 'perks' && !isFleetCommander && (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[var(--spa-text-secondary)]">
              <span>
                {`[${selectedRank?.displayName ?? `R${selectedRankOrder}`} · PASSIVES, AURAS & CHAIN PERKS]`}
              </span>
              <span className="px-1.5 py-0.5 font-bold bg-[var(--spa-magenta)] text-[#06070a]">
                {`[${equippedLegalPerkCount} EQUIPPED]`}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {legalPerks.map((p) => {
                const on = pilotDraft.perkIds.includes(p.perkId);
                return (
                  <button
                    key={p.perkId}
                    type="button"
                    onClick={() => onToggleKitId('perkIds', p.perkId)}
                    className={cn(
                      'p-2.5 rounded-none border-2 text-left spa-snap cursor-pointer',
                      on
                        ? 'border-[var(--spa-magenta)] bg-[var(--spa-magenta-dim)] text-[var(--spa-text-primary)]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold truncate flex items-center gap-1.5">
                        {on && <Check className="size-3.5 text-[var(--spa-magenta)] shrink-0" />}
                        {p.displayName}
                      </span>
                      <span className="px-1 py-0.5 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] font-mono text-[9px] shrink-0">
                        {formatEnumLabel(p.perkCategory)} · R{p.minRankOrder}+
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-[var(--spa-text-muted)] mt-1 truncate">
                      {formatPerkModifierSummary(p, unitModifierRegistryMap, 3)} (
                      {formatEnumLabel(p.scopeType)})
                      {p.requiresPreferredClass ? ' · PrefHull' : ''}
                      {p.requiresFullChain ? ' · Fleet CoC' : ''}
                    </div>
                  </button>
                );
              })}
              {legalPerks.length === 0 && (
                <div className="col-span-full font-mono text-xs text-[var(--spa-text-muted)] py-4">
                  No enabled perks configured for {selectedRank?.displayName ?? 'this rank'}.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
