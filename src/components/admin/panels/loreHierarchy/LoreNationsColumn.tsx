// src/components/admin/panels/loreHierarchy/LoreNationsColumn.tsx
// Column 2 of Lore Hierarchy Miller Browser: Nations quick-add, crest upload, selection, reparent/edit, and delete trigger.
import React, { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  LoreAISnapshot,
  adminSaveLoreNation,
} from '../../../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
} from '../../../common/VariableInfoModal';
import { ColorSwatchPicker } from '../../../common/color/ColorSwatchPicker';
import {
  DeckButton,
  DeckIconButton,
  TacticalMediaSlot,
  TacticalSelect,
} from '../../ui';
import type {
  LoreDeleteTarget,
  LoreParentOption,
} from '../SpacePiratesArenaLoreHierarchyPanel';

export interface LoreNationsColumnProps {
  visibleNations: LoreAISnapshot['nations'];
  navies: LoreAISnapshot['navies'];
  planetOptions: LoreParentOption[];
  selectedPlanetId: number | null;
  selectedPlanetName: string | null;
  selectedNationId: number | null;
  cascadeFilter: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onSelectNation: (nationId: number | null) => void;
  onNationCreated?: (nationId: number) => void;
  onRequestDelete: (target: LoreDeleteTarget) => void;
  onSnapshotUpdated: (next: LoreAISnapshot) => void;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export const LoreNationsColumn: React.FC<LoreNationsColumnProps> = ({
  visibleNations,
  navies,
  planetOptions,
  selectedPlanetId,
  selectedPlanetName,
  selectedNationId,
  cascadeFilter,
  busy,
  setBusy,
  onSelectNation,
  onNationCreated,
  onRequestDelete,
  onSnapshotUpdated,
  onStatus,
  onError,
}) => {
  const [newNationName, setNewNationName] = useState<string>('');
  const [newNationPlanetId, setNewNationPlanetId] = useState<number>(0);
  const [newNationColor, setNewNationColor] = useState<string>('#00ff88');
  const [newNationSymbolKey, setNewNationSymbolKey] = useState<string>('');
  const [showNewNationCrest, setShowNewNationCrest] = useState<boolean>(false);
  const [editNation, setEditNation] = useState<{
    nationId: number;
    planetId: number;
    nationKey: string;
    name: string;
    description: string;
    accentColor: string;
    symbolAssetKey: string;
  } | null>(null);

  const { highlightClass: nationsHighlight } = useConfigFieldHighlight('lore.nations');

  useEffect(() => {
    if (planetOptions.length > 0 && newNationPlanetId === 0) {
      setNewNationPlanetId(Number(planetOptions[0].value));
    }
  }, [planetOptions, newNationPlanetId]);

  useEffect(() => {
    if (selectedPlanetId) setNewNationPlanetId(selectedPlanetId);
  }, [selectedPlanetId]);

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
      setShowNewNationCrest(false);
      onNationCreated?.(res.nationId);
      onStatus('Added nation.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save nation');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-config-field="lore.nations"
      className={cn(
        'min-h-0 rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] flex flex-col overflow-hidden',
        nationsHighlight
      )}
    >
      <div className="shrink-0 px-3 py-2 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)] truncate">
            2. Nations ({visibleNations.length})
          </span>
          {cascadeFilter && selectedPlanetName && (
            <span className="px-1 py-0.5 bg-[var(--spa-cyan-dim)] border border-[var(--spa-cyan)] font-mono text-[8px] font-bold uppercase text-[var(--spa-cyan)] truncate max-w-[90px]">
              {selectedPlanetName}
            </span>
          )}
        </div>
        <ConfigHelpTrigger fieldKey="lore.nations" />
      </div>

      <div className="shrink-0 p-2.5 border-b border-[var(--spa-border-dim)] flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <div className="w-28 shrink-0">
            <TacticalSelect
              size="sm"
              accent="cyan"
              value={String(newNationPlanetId)}
              options={planetOptions}
              onValueChange={(val) => setNewNationPlanetId(Number(val))}
              ariaLabel="Select parent planet"
              placeholder="Planet..."
            />
          </div>
          <input
            type="text"
            value={newNationName}
            onChange={(e) => setNewNationName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAddNation();
            }}
            placeholder="New nation..."
            aria-label="New nation name"
            className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
          />
          <ColorSwatchPicker
            value={newNationColor}
            onChange={setNewNationColor}
            title="New Nation Color"
            ariaLabel="New nation accent color"
            className="h-7 rounded-none border-2"
          />
          <DeckIconButton
            type="button"
            size="sm"
            variant="emerald"
            disabled={busy || !newNationName.trim() || newNationPlanetId <= 0}
            ariaLabel="Add Nation"
            title="Add Nation"
            onClick={() => void handleAddNation()}
          >
            <Plus className="size-3.5" />
          </DeckIconButton>
        </div>
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowNewNationCrest((v) => !v)}
            className="font-mono text-[9px] font-bold uppercase text-[var(--spa-text-secondary)] hover:text-[var(--spa-emerald)] cursor-pointer"
          >
            {showNewNationCrest ? '− Hide Crest Uploader' : '+ Attach Faction Crest (MinIO)'}
          </button>
          {newNationSymbolKey && (
            <span className="font-mono text-[9px] text-[var(--spa-emerald)]">CREST READY</span>
          )}
        </div>
        {showNewNationCrest && (
          <TacticalMediaSlot
            variant="portrait"
            category="portrait"
            label="New Faction Crest"
            value={newNationSymbolKey}
            tags={[
              'faction_symbol',
              newNationName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'faction',
            ]}
            fit="contain"
            compact
            disabled={busy}
            pickerTitle="Select Faction Symbol"
            alphaCutout={{ defaultMode: 'solid_key', defaultAspect: 'square_1_1', maxDim: 512 }}
            onChange={setNewNationSymbolKey}
            onError={(msg) => onError(msg)}
          />
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5">
        {visibleNations.map((n) => {
          const isEditing = editNation?.nationId === n.nationId;
          const isSelected = selectedNationId === n.nationId;
          const navyCount = navies.filter((nv) => nv.nationId === n.nationId).length;
          return isEditing && editNation ? (
            <div
              key={n.nationId}
              className="p-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-emerald)] flex flex-col gap-1.5"
            >
              <TacticalSelect
                size="sm"
                accent="cyan"
                value={String(editNation.planetId)}
                options={planetOptions}
                onValueChange={(val) =>
                  setEditNation({ ...editNation, planetId: Number(val) })
                }
                ariaLabel="Reparent Nation to Planet"
                placeholder="Parent planet..."
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={editNation.name}
                  onChange={(e) => setEditNation({ ...editNation, name: e.target.value })}
                  className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
                />
                <ColorSwatchPicker
                  value={editNation.accentColor || '#00ff88'}
                  onChange={(hex) => setEditNation({ ...editNation, accentColor: hex })}
                  title={`Edit ${editNation.name || 'Nation'} Color`}
                  ariaLabel="Edit nation accent color"
                  className="h-7 rounded-none border-2"
                />
              </div>
              <input
                type="text"
                value={editNation.description}
                onChange={(e) => setEditNation({ ...editNation, description: e.target.value })}
                placeholder="Nation description..."
                className="spa-input-deck h-7 w-full px-2 font-mono text-[11px]"
              />
              <TacticalMediaSlot
                variant="portrait"
                category="portrait"
                label="Faction Crest (Pilot Cards)"
                value={editNation.symbolAssetKey}
                tags={['faction_symbol', editNation.nationKey || 'faction']}
                fit="contain"
                compact
                disabled={busy}
                pickerTitle={`Select Faction Symbol — ${editNation.name}`}
                alphaCutout={{ defaultMode: 'solid_key', defaultAspect: 'square_1_1', maxDim: 512 }}
                onChange={(path) => setEditNation({ ...editNation, symbolAssetKey: path })}
                onError={(msg) => onError(msg)}
              />
              <div className="flex justify-end gap-1.5">
                <DeckButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditNation(null)}
                >
                  Cancel
                </DeckButton>
                <DeckButton
                  type="button"
                  size="sm"
                  variant="emerald"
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
                >
                  <Check className="size-3" />
                  <span>Save</span>
                </DeckButton>
              </div>
            </div>
          ) : (
            <div
              key={n.nationId}
              onClick={() => onSelectNation(isSelected ? null : n.nationId)}
              className={cn(
                'px-2.5 py-2 rounded-none border-2 flex items-center justify-between gap-2 cursor-pointer spa-snap',
                isSelected
                  ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] border-l-4'
                  : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
              )}
            >
              <div className="min-w-0 flex-1 flex items-center gap-2">
                {/* Rectangular Broadcast Deck Crest Frame (zero rounded-full) */}
                <div
                  className="size-7 rounded-none border-2 flex items-center justify-center shrink-0 overflow-hidden bg-[#06070a]"
                  style={{ borderColor: n.accentColor || '#00ff88' }}
                  title={n.symbolAssetKey ? 'Faction crest assigned' : 'No crest assigned'}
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
                      className="size-2.5"
                      style={{ backgroundColor: n.accentColor || '#00ff88' }}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                      {n.name}
                    </span>
                    <span className="ml-auto font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular shrink-0">
                      {navyCount}F
                    </span>
                  </div>
                  {n.description && (
                    <div className="text-[10px] text-[var(--spa-text-secondary)] truncate">
                      {n.description}
                    </div>
                  )}
                </div>
              </div>
              <div
                className="flex items-center gap-1 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <DeckIconButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  ariaLabel={`Edit nation ${n.name}`}
                  onClick={() =>
                    setEditNation({
                      nationId: n.nationId,
                      planetId: n.planetId,
                      nationKey: n.nationKey,
                      name: n.name,
                      description: n.description || '',
                      accentColor: n.accentColor || '#00ff88',
                      symbolAssetKey: n.symbolAssetKey || '',
                    })
                  }
                >
                  <Pencil className="size-2.5" />
                </DeckIconButton>
                <DeckIconButton
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  ariaLabel={`Delete nation ${n.name}`}
                  onClick={() =>
                    onRequestDelete({ kind: 'nation', id: n.nationId, name: n.name })
                  }
                >
                  <Trash2 className="size-2.5" />
                </DeckIconButton>
              </div>
            </div>
          );
        })}
        {visibleNations.length === 0 && (
          <div className="py-8 text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
            No nations in current scope.
          </div>
        )}
      </div>
    </div>
  );
};
