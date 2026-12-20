// src/components/admin/SpacePiratesArenaLoreHierarchyPanel.tsx
// Sharp Canon Lore Hierarchy editor (Planets, Nations, Navies, Naval Ranks)
// plus shared Base UI <Select> helper for SPA Lore & AI Commanders.
import React, { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  LoreAISnapshot,
  adminDeleteLoreNation,
  adminDeleteLoreNavalRank,
  adminDeleteLoreNavy,
  adminDeleteLorePlanet,
  adminSaveLoreNation,
  adminSaveLoreNavalRank,
  adminSaveLoreNavy,
  adminSaveLorePlanet,
} from '../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
} from '../common/VariableInfoModal';
import { ColorSwatchPicker } from '../common/color/ColorSwatchPicker';
import { RANK_SYMBOL_OPTIONS, RankSymbolIcon } from '../common/RankSymbolIcon';
import { MinioAssetUploadSlot } from './MinioAssetUploadSlot';

export interface LoreSelectOpt {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
}

export interface SharpLoreSelectProps {
  value: string;
  options: readonly LoreSelectOpt[];
  onValueChange: (val: string) => void;
  ariaLabel: string;
  placeholder?: string;
  triggerClassName?: string;
  align?: 'start' | 'center' | 'end';
}

export const SharpLoreSelect: React.FC<SharpLoreSelectProps> = ({
  value,
  options,
  onValueChange,
  ariaLabel,
  placeholder = 'Select...',
  triggerClassName,
  align = 'start',
}) => {
  const activeOpt = options.find((o) => o.value === value);
  return (
    <Select
      value={value}
      onValueChange={(val) => {
        if (val) onValueChange(val);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={ariaLabel}
        className={cn(
          'h-7 w-full rounded-none px-2 text-[11px] font-mono bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] hover:border-[var(--spa-cyan)]/60 transition-colors duration-75 ease-linear',
          triggerClassName
        )}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {activeOpt?.dotColor && (
            <span
              className="size-1.5 rounded-none shrink-0"
              style={{ backgroundColor: activeOpt.dotColor }}
            />
          )}
          <span className="truncate">{activeOpt?.label ?? (value || placeholder)}</span>
          {activeOpt?.badge && (
            <span className="px-1 bg-[var(--spa-bg-surface)] border border-[var(--spa-border-subtle)] text-[9px] text-[var(--spa-text-secondary)] shrink-0">
              {activeOpt.badge}
            </span>
          )}
        </span>
      </SelectTrigger>
      <SelectContent align={align}>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className="font-mono text-[11px]">
            {opt.dotColor && (
              <span
                className="size-1.5 rounded-none shrink-0"
                style={{ backgroundColor: opt.dotColor }}
              />
            )}
            <span className="truncate">{opt.label}</span>
            {opt.badge && (
              <span className="ml-auto pl-2 px-1 bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] text-[9px] text-[var(--spa-text-secondary)] shrink-0">
                {opt.badge}
              </span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

export interface SpacePiratesArenaLoreHierarchyPanelProps {
  snapshot: LoreAISnapshot;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onSnapshotUpdated: (next: LoreAISnapshot) => void;
  onEnsureCommanderDefaults: (ids: { navyId?: number; rankId?: number }) => void;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export const SpacePiratesArenaLoreHierarchyPanel: React.FC<
  SpacePiratesArenaLoreHierarchyPanelProps
> = ({
  snapshot,
  busy,
  setBusy,
  onSnapshotUpdated,
  onEnsureCommanderDefaults,
  onStatus,
  onError,
}) => {
  // Quick-Add Form State
  const [newPlanetName, setNewPlanetName] = useState<string>('');
  const [newPlanetColor, setNewPlanetColor] = useState<string>('#38bdf8');
  const [newNationName, setNewNationName] = useState<string>('');
  const [newNationPlanetId, setNewNationPlanetId] = useState<number>(0);
  const [newNationColor, setNewNationColor] = useState<string>('#34d399');
  const [newNationSymbolKey, setNewNationSymbolKey] = useState<string>('');
  const [newNavyName, setNewNavyName] = useState<string>('');
  const [newNavyNationId, setNewNavyNationId] = useState<number>(0);
  const [newNavyColor, setNewNavyColor] = useState<string>('#fbbf24');
  const [newRankTitle, setNewRankTitle] = useState<string>('');
  const [newRankAbbr, setNewRankAbbr] = useState<string>('');
  const [newRankOrder, setNewRankOrder] = useState<number>(1);
  const [newRankSymbolKey, setNewRankSymbolKey] = useState<string>('');

  // Inline Edit State
  const [editPlanet, setEditPlanet] = useState<{
    planetId: number;
    planetKey: string;
    name: string;
    description: string;
    accentColor: string;
  } | null>(null);
  const [editNation, setEditNation] = useState<{
    nationId: number;
    planetId: number;
    nationKey: string;
    name: string;
    description: string;
    accentColor: string;
    symbolAssetKey: string;
  } | null>(null);
  const [editNavy, setEditNavy] = useState<{
    navyId: number;
    nationId: number;
    navyKey: string;
    name: string;
    doctrineSummary: string;
    accentColor: string;
  } | null>(null);
  const [editRank, setEditRank] = useState<{
    rankId: number;
    rankOrder: number;
    title: string;
    abbreviation: string;
    symbolKey: string;
  } | null>(null);

  const { highlightClass: planetsHighlight } = useConfigFieldHighlight('lore.planets');
  const { highlightClass: nationsHighlight } = useConfigFieldHighlight('lore.nations');
  const { highlightClass: naviesHighlight } = useConfigFieldHighlight('lore.navies');
  const { highlightClass: ranksHighlight } = useConfigFieldHighlight('lore.ranks');

  useEffect(() => {
    if (snapshot.planets.length > 0 && newNationPlanetId === 0) {
      setNewNationPlanetId(snapshot.planets[0].planetId);
    }
    if (snapshot.nations.length > 0 && newNavyNationId === 0) {
      setNewNavyNationId(snapshot.nations[0].nationId);
    }
  }, [snapshot.planets, snapshot.nations, newNationPlanetId, newNavyNationId]);

  const planetOptions = useMemo<LoreSelectOpt[]>(
    () =>
      snapshot.planets.map((p) => ({
        value: String(p.planetId),
        label: p.name,
        dotColor: p.accentColor || '#38bdf8',
      })),
    [snapshot.planets]
  );

  const nationOptions = useMemo<LoreSelectOpt[]>(
    () =>
      snapshot.nations.map((n) => ({
        value: String(n.nationId),
        label: n.name,
        dotColor: n.accentColor || '#34d399',
      })),
    [snapshot.nations]
  );

  const handleAddPlanet = async () => {
    if (!newPlanetName.trim()) return;
    setBusy(true);
    onError(null);
    try {
      const key = newPlanetName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const res = await adminSaveLorePlanet({
        planetKey: key,
        name: newPlanetName.trim(),
        description: '',
        accentColor: newPlanetColor,
      });
      onSnapshotUpdated(res.snapshot);
      setNewPlanetName('');
      if (newNationPlanetId === 0) setNewNationPlanetId(res.planetId);
      onStatus('Added planet.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save planet');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNation = async () => {
    if (!newNationName.trim() || newNationPlanetId <= 0) return;
    setBusy(true);
    onError(null);
    try {
      const key = newNationName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const res = await adminSaveLoreNation({
        planetId: newNationPlanetId,
        nationKey: key,
        name: newNationName.trim(),
        description: '',
        accentColor: newNationColor,
        symbolAssetKey: newNationSymbolKey,
      });
      onSnapshotUpdated(res.snapshot);
      setNewNationName('');
      setNewNationSymbolKey('');
      if (newNavyNationId === 0) setNewNavyNationId(res.nationId);
      onStatus('Added nation.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save nation');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNavy = async () => {
    if (!newNavyName.trim() || newNavyNationId <= 0) return;
    setBusy(true);
    onError(null);
    try {
      const key = newNavyName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const res = await adminSaveLoreNavy({
        nationId: newNavyNationId,
        navyKey: key,
        name: newNavyName.trim(),
        doctrineSummary: '',
        accentColor: newNavyColor,
      });
      onSnapshotUpdated(res.snapshot);
      setNewNavyName('');
      onEnsureCommanderDefaults({ navyId: res.navyId });
      onStatus('Added navy.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save navy');
    } finally {
      setBusy(false);
    }
  };

  const handleAddRank = async () => {
    if (!newRankTitle.trim() || !newRankAbbr.trim()) return;
    setBusy(true);
    onError(null);
    try {
      const res = await adminSaveLoreNavalRank({
        rankOrder: newRankOrder,
        title: newRankTitle.trim(),
        abbreviation: newRankAbbr.trim(),
        symbolKey: newRankSymbolKey,
      });
      onSnapshotUpdated(res.snapshot);
      setNewRankTitle('');
      setNewRankAbbr('');
      setNewRankSymbolKey('');
      setNewRankOrder((prev) => prev + 1);
      onEnsureCommanderDefaults({ rankId: res.rankId });
      onStatus('Added naval rank.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save naval rank');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'h-7 rounded-none px-2 bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] font-mono text-[11px]';

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
      {/* 1. Planets */}
      <div
        data-config-field="lore.planets"
        className={cn(
          'rounded-none bg-[var(--spa-bg-surface)] border border-[var(--spa-border-subtle)] p-3.5 flex flex-col gap-2.5 transition-all',
          planetsHighlight
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-subtle)] pb-2">
          <span className="font-display text-xs font-bold uppercase tracking-wider text-sky-300">
            1. Planets ({snapshot.planets.length})
          </span>
          <ConfigHelpTrigger fieldKey="lore.planets" />
        </div>

        <div className="flex items-center gap-1.5">
          <Input
            type="text"
            value={newPlanetName}
            onChange={(e) => setNewPlanetName(e.target.value)}
            placeholder="Planet name..."
            aria-label="New planet name"
            className={cn(inputCls, 'flex-1')}
          />
          <ColorSwatchPicker
            value={newPlanetColor}
            onChange={setNewPlanetColor}
            title="New Planet Color"
            ariaLabel="New planet accent color"
          />
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={handleAddPlanet}
            className="h-7 px-2.5 bg-sky-400 hover:bg-sky-300 text-slate-950 font-display text-[10px] font-bold uppercase cursor-pointer shrink-0"
          >
            <Plus className="size-3" />
            <span>Add</span>
          </Button>
        </div>

        <ScrollArea className="max-h-60 pr-1">
          <div className="flex flex-col gap-1">
            {snapshot.planets.map((p) => {
              const isEditing = editPlanet?.planetId === p.planetId;
              return isEditing && editPlanet ? (
                <div
                  key={p.planetId}
                  className="p-2 rounded-none bg-[var(--spa-bg-elevated)] border border-[var(--spa-cyan)]/55 flex flex-col gap-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="text"
                      value={editPlanet.name}
                      onChange={(e) => setEditPlanet({ ...editPlanet, name: e.target.value })}
                      className={cn(inputCls, 'flex-1')}
                    />
                    <ColorSwatchPicker
                      value={editPlanet.accentColor || '#38bdf8'}
                      onChange={(hex) =>
                        setEditPlanet({ ...editPlanet, accentColor: hex })
                      }
                      title={`Edit ${editPlanet.name || 'Planet'} Color`}
                      ariaLabel="Edit planet accent color"
                    />
                  </div>
                  <Input
                    type="text"
                    value={editPlanet.description}
                    onChange={(e) => setEditPlanet({ ...editPlanet, description: e.target.value })}
                    placeholder="Planet description..."
                    className={inputCls}
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setEditPlanet(null)}
                      className="border-white/12 bg-white/[0.06] text-slate-300 font-mono text-[10px] cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        onError(null);
                        try {
                          const res = await adminSaveLorePlanet(editPlanet);
                          onSnapshotUpdated(res.snapshot);
                          setEditPlanet(null);
                          onStatus(`Updated planet "${editPlanet.name}".`);
                        } catch (err) {
                          onError(err instanceof Error ? err.message : 'Failed to update planet');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="bg-sky-400 hover:bg-sky-300 text-slate-950 font-mono text-[10px] font-bold cursor-pointer"
                    >
                      <Check className="size-3" />
                      <span>Save</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  key={p.planetId}
                  className="px-2.5 py-1.5 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-slate-100 font-semibold">
                      <span
                        className="size-2 rounded-none shrink-0"
                        style={{ backgroundColor: p.accentColor || '#38bdf8' }}
                      />
                      <span className="truncate">{p.name}</span>
                    </span>
                    {p.description && (
                      <div className="text-[10px] text-slate-400 truncate">{p.description}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            onClick={() =>
                              setEditPlanet({
                                planetId: p.planetId,
                                planetKey: p.planetKey,
                                name: p.name,
                                description: p.description || '',
                                accentColor: p.accentColor || '#38bdf8',
                              })
                            }
                            aria-label={`Edit planet ${p.name}`}
                            className="border-white/10 bg-white/[0.04] hover:bg-sky-500/20 text-sky-300 cursor-pointer"
                          />
                        }
                      >
                        <Pencil className="size-2.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Edit Planet
                      </TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              onError(null);
                              try {
                                const res = await adminDeleteLorePlanet(p.planetId);
                                onSnapshotUpdated(res.snapshot);
                                onStatus(`Deleted planet "${p.name}".`);
                              } catch (err) {
                                onError(
                                  err instanceof Error ? err.message : 'Failed to delete planet'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            aria-label={`Delete planet ${p.name}`}
                            className="border-rose-400/25 bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                          />
                        }
                      >
                        <Trash2 className="size-2.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Delete Planet
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </div>

      {/* 2. Nations */}
      <div
        data-config-field="lore.nations"
        className={cn(
          'rounded-none bg-[var(--spa-bg-surface)] border border-[var(--spa-border-subtle)] p-3.5 flex flex-col gap-2.5 transition-all',
          nationsHighlight
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-subtle)] pb-2">
          <span className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300">
            2. Nations ({snapshot.nations.length})
          </span>
          <ConfigHelpTrigger fieldKey="lore.nations" />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="w-36">
            <SharpLoreSelect
              value={String(newNationPlanetId)}
              options={planetOptions}
              onValueChange={(val) => setNewNationPlanetId(Number(val))}
              ariaLabel="Select parent planet"
              placeholder="Planet..."
              triggerClassName="border-cyan-400/30"
            />
          </div>
          <Input
            type="text"
            value={newNationName}
            onChange={(e) => setNewNationName(e.target.value)}
            placeholder="Nation name..."
            aria-label="New nation name"
            className={cn(inputCls, 'flex-1 min-w-[100px]')}
          />
          <ColorSwatchPicker
            value={newNationColor}
            onChange={setNewNationColor}
            title="New Nation Color"
            ariaLabel="New nation accent color"
          />
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={handleAddNation}
            className="h-7 px-2.5 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-[10px] font-bold uppercase cursor-pointer shrink-0"
          >
            <Plus className="size-3" />
            <span>Add</span>
          </Button>
        </div>

        <MinioAssetUploadSlot
          label="New Faction Symbol (Optional — MinIO)"
          category="portrait"
          value={newNationSymbolKey}
          tags={['faction_symbol', newNationName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'faction']}
          fit="contain"
          compact
          disabled={busy}
          pickerTitle="Select Faction Symbol"
          onChange={setNewNationSymbolKey}
          onError={(msg) => onError(msg)}
        />

        <ScrollArea className="max-h-60 pr-1">
          <div className="flex flex-col gap-1">
            {snapshot.nations.map((n) => {
              const isEditing = editNation?.nationId === n.nationId;
              return isEditing && editNation ? (
                <div
                  key={n.nationId}
                  className="p-2 rounded-none bg-[var(--spa-bg-elevated)] border border-[var(--spa-emerald)]/55 flex flex-col gap-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="text"
                      value={editNation.name}
                      onChange={(e) => setEditNation({ ...editNation, name: e.target.value })}
                      className={cn(inputCls, 'flex-1')}
                    />
                    <ColorSwatchPicker
                      value={editNation.accentColor || '#34d399'}
                      onChange={(hex) =>
                        setEditNation({ ...editNation, accentColor: hex })
                      }
                      title={`Edit ${editNation.name || 'Nation'} Color`}
                      ariaLabel="Edit nation accent color"
                    />
                  </div>
                  <Input
                    type="text"
                    value={editNation.description}
                    onChange={(e) => setEditNation({ ...editNation, description: e.target.value })}
                    placeholder="Nation description..."
                    className={inputCls}
                  />
                  <MinioAssetUploadSlot
                    label="Faction Symbol / Crest (Displayed on Pilot Cards)"
                    category="portrait"
                    value={editNation.symbolAssetKey}
                    tags={['faction_symbol', editNation.nationKey || 'faction']}
                    fit="contain"
                    compact
                    disabled={busy}
                    pickerTitle={`Select Faction Symbol — ${editNation.name}`}
                    onChange={(path) =>
                      setEditNation({ ...editNation, symbolAssetKey: path })
                    }
                    onError={(msg) => onError(msg)}
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setEditNation(null)}
                      className="border-white/12 bg-white/[0.06] text-slate-300 font-mono text-[10px] cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        onError(null);
                        try {
                          const res = await adminSaveLoreNation(editNation);
                          onSnapshotUpdated(res.snapshot);
                          setEditNation(null);
                          onStatus(`Updated nation "${editNation.name}".`);
                        } catch (err) {
                          onError(err instanceof Error ? err.message : 'Failed to update nation');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-mono text-[10px] font-bold cursor-pointer"
                    >
                      <Check className="size-3" />
                      <span>Save</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  key={n.nationId}
                  className="px-2.5 py-1.5 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <div
                      className="size-7 rounded-full border flex items-center justify-center shrink-0 overflow-hidden bg-slate-950"
                      style={{ borderColor: n.accentColor || '#34d399' }}
                      title={n.symbolAssetKey ? 'Faction symbol uploaded' : 'No faction symbol yet'}
                    >
                      {n.symbolAssetKey ? (
                        <img
                          src={resolveNarrativeMediaUrl(n.symbolAssetKey)}
                          alt={n.name}
                          className="w-5 h-5 object-contain"
                          draggable={false}
                        />
                      ) : (
                        <span
                          className="size-2 rounded-none"
                          style={{ backgroundColor: n.accentColor || '#34d399' }}
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-slate-100 font-semibold">
                        <span className="truncate">{n.name}</span>
                      </span>
                      {n.description && (
                        <div className="text-[10px] text-slate-400 truncate">{n.description}</div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            onClick={() =>
                              setEditNation({
                                nationId: n.nationId,
                                planetId: n.planetId,
                                nationKey: n.nationKey,
                                name: n.name,
                                description: n.description || '',
                                accentColor: n.accentColor || '#34d399',
                                symbolAssetKey: n.symbolAssetKey || '',
                              })
                            }
                            aria-label={`Edit nation ${n.name}`}
                            className="border-white/10 bg-white/[0.04] hover:bg-emerald-500/20 text-emerald-300 cursor-pointer"
                          />
                        }
                      >
                        <Pencil className="size-2.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Edit Nation
                      </TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              onError(null);
                              try {
                                const res = await adminDeleteLoreNation(n.nationId);
                                onSnapshotUpdated(res.snapshot);
                                onStatus(`Deleted nation "${n.name}".`);
                              } catch (err) {
                                onError(
                                  err instanceof Error ? err.message : 'Failed to delete nation'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            aria-label={`Delete nation ${n.name}`}
                            className="border-rose-400/25 bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                          />
                        }
                      >
                        <Trash2 className="size-2.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Delete Nation
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </div>

      {/* 3. Navies */}
      <div
        data-config-field="lore.navies"
        className={cn(
          'rounded-none bg-[var(--spa-bg-surface)] border border-[var(--spa-border-subtle)] p-3.5 flex flex-col gap-2.5 transition-all',
          naviesHighlight
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-subtle)] pb-2">
          <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
            3. Navies ({snapshot.navies.length})
          </span>
          <ConfigHelpTrigger fieldKey="lore.navies" />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="w-36">
            <SharpLoreSelect
              value={String(newNavyNationId)}
              options={nationOptions}
              onValueChange={(val) => setNewNavyNationId(Number(val))}
              ariaLabel="Select parent nation"
              placeholder="Nation..."
              triggerClassName="border-amber-400/30"
            />
          </div>
          <Input
            type="text"
            value={newNavyName}
            onChange={(e) => setNewNavyName(e.target.value)}
            placeholder="Navy name..."
            aria-label="New navy name"
            className={cn(inputCls, 'flex-1 min-w-[100px]')}
          />
          <ColorSwatchPicker
            value={newNavyColor}
            onChange={setNewNavyColor}
            title="New Navy Color"
            ariaLabel="New navy accent color"
          />
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={handleAddNavy}
            className="h-7 px-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-[10px] font-bold uppercase cursor-pointer shrink-0"
          >
            <Plus className="size-3" />
            <span>Add</span>
          </Button>
        </div>

        <ScrollArea className="max-h-60 pr-1">
          <div className="flex flex-col gap-1">
            {snapshot.navies.map((n) => {
              const isEditing = editNavy?.navyId === n.navyId;
              return isEditing && editNavy ? (
                <div
                  key={n.navyId}
                  className="p-2 rounded-none bg-[var(--spa-bg-elevated)] border border-[var(--spa-amber)]/55 flex flex-col gap-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="text"
                      value={editNavy.name}
                      onChange={(e) => setEditNavy({ ...editNavy, name: e.target.value })}
                      className={cn(inputCls, 'flex-1')}
                    />
                    <ColorSwatchPicker
                      value={editNavy.accentColor || '#fbbf24'}
                      onChange={(hex) => setEditNavy({ ...editNavy, accentColor: hex })}
                      title={`Edit ${editNavy.name || 'Navy'} Color`}
                      ariaLabel="Edit navy accent color"
                    />
                  </div>
                  <Input
                    type="text"
                    value={editNavy.doctrineSummary}
                    onChange={(e) =>
                      setEditNavy({ ...editNavy, doctrineSummary: e.target.value })
                    }
                    placeholder="Fleet doctrine summary..."
                    className={inputCls}
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setEditNavy(null)}
                      className="border-white/12 bg-white/[0.06] text-slate-300 font-mono text-[10px] cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        onError(null);
                        try {
                          const res = await adminSaveLoreNavy(editNavy);
                          onSnapshotUpdated(res.snapshot);
                          setEditNavy(null);
                          onStatus(`Updated navy "${editNavy.name}".`);
                        } catch (err) {
                          onError(err instanceof Error ? err.message : 'Failed to update navy');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-mono text-[10px] font-bold cursor-pointer"
                    >
                      <Check className="size-3" />
                      <span>Save</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  key={n.navyId}
                  className="px-2.5 py-1.5 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-slate-100 font-semibold">
                      <span
                        className="size-2 rounded-none shrink-0"
                        style={{ backgroundColor: n.accentColor || '#fbbf24' }}
                      />
                      <span className="truncate">{n.name}</span>
                    </span>
                    {n.doctrineSummary && (
                      <div className="text-[10px] text-slate-400 truncate">
                        {n.doctrineSummary}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            onClick={() =>
                              setEditNavy({
                                navyId: n.navyId,
                                nationId: n.nationId,
                                navyKey: n.navyKey,
                                name: n.name,
                                doctrineSummary: n.doctrineSummary || '',
                                accentColor: n.accentColor || '#fbbf24',
                              })
                            }
                            aria-label={`Edit navy ${n.name}`}
                            className="border-white/10 bg-white/[0.04] hover:bg-amber-500/20 text-amber-300 cursor-pointer"
                          />
                        }
                      >
                        <Pencil className="size-2.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Edit Navy
                      </TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              onError(null);
                              try {
                                const res = await adminDeleteLoreNavy(n.navyId);
                                onSnapshotUpdated(res.snapshot);
                                onStatus(`Deleted navy "${n.name}".`);
                              } catch (err) {
                                onError(
                                  err instanceof Error ? err.message : 'Failed to delete navy'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            aria-label={`Delete navy ${n.name}`}
                            className="border-rose-400/25 bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                          />
                        }
                      >
                        <Trash2 className="size-2.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Delete Navy
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </div>

      {/* 4. Naval Ranks */}
      <div
        data-config-field="lore.ranks"
        className={cn(
          'rounded-none bg-[var(--spa-bg-surface)] border border-[var(--spa-border-subtle)] p-3.5 flex flex-col gap-2.5 transition-all',
          ranksHighlight
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-subtle)] pb-2">
          <span className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
            4. Naval Ranks ({snapshot.ranks.length})
          </span>
          <ConfigHelpTrigger fieldKey="lore.ranks" />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Input
            type="number"
            min={1}
            value={newRankOrder}
            onChange={(e) => setNewRankOrder(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
            className={cn(inputCls, 'w-14 tabular-nums')}
            title="Rank Order"
            aria-label="New rank order"
          />
          <Input
            type="text"
            value={newRankTitle}
            onChange={(e) => setNewRankTitle(e.target.value)}
            placeholder="Title (e.g. Admiral)"
            aria-label="New rank title"
            className={cn(inputCls, 'flex-1 min-w-[90px]')}
          />
          <Input
            type="text"
            value={newRankAbbr}
            onChange={(e) => setNewRankAbbr(e.target.value)}
            placeholder="Abbr (Adm.)"
            aria-label="New rank abbreviation"
            className={cn(inputCls, 'w-22')}
          />
          <select
            aria-label="New rank symbol key"
            value={newRankSymbolKey}
            onChange={(e) => setNewRankSymbolKey(e.target.value)}
            className="h-7 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] px-1.5 text-[10px] font-mono text-slate-100"
          >
            <option value="">Symbol...</option>
            {RANK_SYMBOL_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={handleAddRank}
            className="h-7 px-2.5 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display text-[10px] font-bold uppercase cursor-pointer shrink-0"
          >
            <Plus className="size-3" />
            <span>Add</span>
          </Button>
        </div>

        <ScrollArea className="max-h-60 pr-1">
          <div className="flex flex-col gap-1">
            {snapshot.ranks.map((r) => {
              const isEditing = editRank?.rankId === r.rankId;
              return isEditing && editRank ? (
                <div
                  key={r.rankId}
                  className="p-2 rounded-none bg-[var(--spa-bg-elevated)] border border-[var(--spa-cyan)]/55 flex flex-wrap items-center gap-1.5"
                >
                  <Input
                    type="number"
                    min={1}
                    value={editRank.rankOrder}
                    onChange={(e) =>
                      setEditRank({
                        ...editRank,
                        rankOrder: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                      })
                    }
                    className={cn(inputCls, 'w-14 tabular-nums')}
                  />
                  <Input
                    type="text"
                    value={editRank.title}
                    onChange={(e) => setEditRank({ ...editRank, title: e.target.value })}
                    className={cn(inputCls, 'flex-1 min-w-[90px]')}
                  />
                  <Input
                    type="text"
                    value={editRank.abbreviation}
                    onChange={(e) => setEditRank({ ...editRank, abbreviation: e.target.value })}
                    className={cn(inputCls, 'w-18')}
                  />
                  <div className="flex items-center gap-1">
                    <RankSymbolIcon symbolKey={editRank.symbolKey} size="sm" primaryColor="#38bdf8" />
                    <select
                      aria-label="Rank symbol key"
                      value={editRank.symbolKey}
                      onChange={(e) => setEditRank({ ...editRank, symbolKey: e.target.value })}
                      className="h-7 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] px-1.5 text-[10px] font-mono text-slate-100"
                    >
                      <option value="">No Symbol</option>
                      {RANK_SYMBOL_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="outline"
                    onClick={() => setEditRank(null)}
                    aria-label="Cancel rank edit"
                    className="border-white/12 bg-white/[0.06] text-slate-300 cursor-pointer"
                  >
                    <X className="size-3" />
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      onError(null);
                      try {
                        const res = await adminSaveLoreNavalRank(editRank);
                        onSnapshotUpdated(res.snapshot);
                        setEditRank(null);
                        onStatus(`Updated rank "${editRank.title}".`);
                      } catch (err) {
                        onError(err instanceof Error ? err.message : 'Failed to update rank');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-mono text-[10px] font-bold cursor-pointer"
                  >
                    <Check className="size-3" />
                    <span>Save</span>
                  </Button>
                </div>
              ) : (
                <div
                  key={r.rankId}
                  className="px-2.5 py-1.5 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] flex items-center justify-between font-mono text-[11px]"
                >
                  <span className="inline-flex items-center gap-1.5 text-slate-100 tabular-nums truncate">
                    {r.symbolKey && (
                      <RankSymbolIcon symbolKey={r.symbolKey} size="sm" primaryColor="#38bdf8" />
                    )}
                    <span className="truncate">
                      #{r.rankOrder} {r.title}{' '}
                      <span className="text-cyan-300">({r.abbreviation})</span>
                    </span>
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            onClick={() =>
                              setEditRank({
                                rankId: r.rankId,
                                rankOrder: r.rankOrder,
                                title: r.title,
                                abbreviation: r.abbreviation,
                                symbolKey: r.symbolKey || '',
                              })
                            }
                            aria-label={`Edit rank ${r.title}`}
                            className="border-white/10 bg-white/[0.04] hover:bg-cyan-500/20 text-cyan-300 cursor-pointer"
                          />
                        }
                      >
                        <Pencil className="size-2.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Edit Rank
                      </TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              onError(null);
                              try {
                                const res = await adminDeleteLoreNavalRank(r.rankId);
                                onSnapshotUpdated(res.snapshot);
                                onStatus(`Deleted rank "${r.title}".`);
                              } catch (err) {
                                onError(
                                  err instanceof Error ? err.message : 'Failed to delete rank'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            aria-label={`Delete rank ${r.title}`}
                            className="border-rose-400/25 bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                          />
                        }
                      >
                        <Trash2 className="size-2.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Delete Rank
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
};
