// src/components/admin/panels/loreHierarchy/LorePlanetsColumn.tsx
// Column 1 of Lore Hierarchy Miller Browser: Planets quick-add, selection, inline edit, and delete trigger.
import React, { useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  LoreAISnapshot,
  adminSaveLorePlanet,
} from '../../../../services/spaService';
import { cn } from '@/lib/utils';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
} from '../../../common/VariableInfoModal';
import { ColorSwatchPicker } from '../../../common/color/ColorSwatchPicker';
import { DeckButton, DeckIconButton } from '../../ui';
import type { LoreDeleteTarget } from '../SpacePiratesArenaLoreHierarchyPanel';

export interface LorePlanetsColumnProps {
  visiblePlanets: LoreAISnapshot['planets'];
  nations: LoreAISnapshot['nations'];
  selectedPlanetId: number | null;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onSelectPlanet: (planetId: number | null) => void;
  onPlanetCreated?: (planetId: number) => void;
  onRequestDelete: (target: LoreDeleteTarget) => void;
  onSnapshotUpdated: (next: LoreAISnapshot) => void;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export const LorePlanetsColumn: React.FC<LorePlanetsColumnProps> = ({
  visiblePlanets,
  nations,
  selectedPlanetId,
  busy,
  setBusy,
  onSelectPlanet,
  onPlanetCreated,
  onRequestDelete,
  onSnapshotUpdated,
  onStatus,
  onError,
}) => {
  const [newPlanetName, setNewPlanetName] = useState<string>('');
  const [newPlanetColor, setNewPlanetColor] = useState<string>('#00e5ff');
  const [editPlanet, setEditPlanet] = useState<{
    planetId: number;
    planetKey: string;
    name: string;
    description: string;
    accentColor: string;
  } | null>(null);

  const { highlightClass: planetsHighlight } = useConfigFieldHighlight('lore.planets');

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
      onPlanetCreated?.(res.planetId);
      onStatus('Added planet.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save planet');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-config-field="lore.planets"
      className={cn(
        'min-h-0 rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] flex flex-col overflow-hidden',
        planetsHighlight
      )}
    >
      <div className="shrink-0 px-3 py-2 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex items-center justify-between gap-2">
        <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
          1. Planets ({visiblePlanets.length})
        </span>
        <ConfigHelpTrigger fieldKey="lore.planets" />
      </div>

      <div className="shrink-0 p-2.5 border-b border-[var(--spa-border-dim)] flex items-center gap-1.5">
        <input
          type="text"
          value={newPlanetName}
          onChange={(e) => setNewPlanetName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleAddPlanet();
          }}
          placeholder="New planet..."
          aria-label="New planet name"
          className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
        />
        <ColorSwatchPicker
          value={newPlanetColor}
          onChange={setNewPlanetColor}
          title="New Planet Color"
          ariaLabel="New planet accent color"
          className="h-7 rounded-none border-2"
        />
        <DeckIconButton
          type="button"
          size="sm"
          variant="primary"
          disabled={busy || !newPlanetName.trim()}
          ariaLabel="Add Planet"
          title="Add Planet"
          onClick={() => void handleAddPlanet()}
        >
          <Plus className="size-3.5" />
        </DeckIconButton>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5">
        {visiblePlanets.map((p) => {
          const isEditing = editPlanet?.planetId === p.planetId;
          const isSelected = selectedPlanetId === p.planetId;
          const nationCount = nations.filter((n) => n.planetId === p.planetId).length;
          return isEditing && editPlanet ? (
            <div
              key={p.planetId}
              className="p-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-cyan)] flex flex-col gap-1.5"
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={editPlanet.name}
                  onChange={(e) => setEditPlanet({ ...editPlanet, name: e.target.value })}
                  className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
                />
                <ColorSwatchPicker
                  value={editPlanet.accentColor || '#00e5ff'}
                  onChange={(hex) => setEditPlanet({ ...editPlanet, accentColor: hex })}
                  title={`Edit ${editPlanet.name || 'Planet'} Color`}
                  ariaLabel="Edit planet accent color"
                  className="h-7 rounded-none border-2"
                />
              </div>
              <input
                type="text"
                value={editPlanet.description}
                onChange={(e) => setEditPlanet({ ...editPlanet, description: e.target.value })}
                placeholder="Planet description..."
                className="spa-input-deck h-7 w-full px-2 font-mono text-[11px]"
              />
              <div className="flex justify-end gap-1.5">
                <DeckButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditPlanet(null)}
                >
                  Cancel
                </DeckButton>
                <DeckButton
                  type="button"
                  size="sm"
                  variant="primary"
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
                >
                  <Check className="size-3" />
                  <span>Save</span>
                </DeckButton>
              </div>
            </div>
          ) : (
            <div
              key={p.planetId}
              onClick={() => onSelectPlanet(isSelected ? null : p.planetId)}
              className={cn(
                'px-2.5 py-2 rounded-none border-2 flex items-center justify-between gap-2 cursor-pointer spa-snap',
                isSelected
                  ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] border-l-4'
                  : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className="size-2.5 shrink-0"
                    style={{ backgroundColor: p.accentColor || '#00e5ff' }}
                  />
                  <span className="font-mono text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                    {p.name}
                  </span>
                  <span className="ml-auto font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular shrink-0">
                    {nationCount}N
                  </span>
                </div>
                {p.description && (
                  <div className="text-[10px] text-[var(--spa-text-secondary)] truncate mt-0.5">
                    {p.description}
                  </div>
                )}
              </div>
              <div
                className="flex items-center gap-1 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <DeckIconButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  ariaLabel={`Edit planet ${p.name}`}
                  onClick={() =>
                    setEditPlanet({
                      planetId: p.planetId,
                      planetKey: p.planetKey,
                      name: p.name,
                      description: p.description || '',
                      accentColor: p.accentColor || '#00e5ff',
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
                  ariaLabel={`Delete planet ${p.name}`}
                  onClick={() =>
                    onRequestDelete({ kind: 'planet', id: p.planetId, name: p.name })
                  }
                >
                  <Trash2 className="size-2.5" />
                </DeckIconButton>
              </div>
            </div>
          );
        })}
        {visiblePlanets.length === 0 && (
          <div className="py-8 text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
            No planets match.
          </div>
        )}
      </div>
    </div>
  );
};
