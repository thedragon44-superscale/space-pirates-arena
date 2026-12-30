// src/components/admin/panels/loreHierarchy/LoreNaviesColumn.tsx
// Column 3 of Lore Hierarchy Miller Browser: Navies quick-add, inline reparent/edit, and delete trigger.
import React, { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  LoreAISnapshot,
  adminSaveLoreNavy,
} from '../../../../services/spaService';
import { cn } from '@/lib/utils';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
} from '../../../common/VariableInfoModal';
import { ColorSwatchPicker } from '../../../common/color/ColorSwatchPicker';
import { DeckButton, DeckIconButton, TacticalSelect } from '../../ui';
import type {
  LoreDeleteTarget,
  LoreParentOption,
} from '../SpacePiratesArenaLoreHierarchyPanel';

export interface LoreNaviesColumnProps {
  visibleNavies: LoreAISnapshot['navies'];
  commanders: LoreAISnapshot['commanders'];
  nationOptions: LoreParentOption[];
  selectedNationId: number | null;
  selectedNationName: string | null;
  cascadeFilter: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onNavyCreated: (navyId: number) => void;
  onRequestDelete: (target: LoreDeleteTarget) => void;
  onSnapshotUpdated: (next: LoreAISnapshot) => void;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export const LoreNaviesColumn: React.FC<LoreNaviesColumnProps> = ({
  visibleNavies,
  commanders,
  nationOptions,
  selectedNationId,
  selectedNationName,
  cascadeFilter,
  busy,
  setBusy,
  onNavyCreated,
  onRequestDelete,
  onSnapshotUpdated,
  onStatus,
  onError,
}) => {
  const [newNavyName, setNewNavyName] = useState<string>('');
  const [newNavyNationId, setNewNavyNationId] = useState<number>(0);
  const [newNavyColor, setNewNavyColor] = useState<string>('#ffaa00');
  const [editNavy, setEditNavy] = useState<{
    navyId: number;
    nationId: number;
    navyKey: string;
    name: string;
    doctrineSummary: string;
    accentColor: string;
  } | null>(null);

  const { highlightClass: naviesHighlight } = useConfigFieldHighlight('lore.navies');

  useEffect(() => {
    if (nationOptions.length > 0 && newNavyNationId === 0) {
      setNewNavyNationId(Number(nationOptions[0].value));
    }
  }, [nationOptions, newNavyNationId]);

  useEffect(() => {
    if (selectedNationId) setNewNavyNationId(selectedNationId);
  }, [selectedNationId]);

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
      onNavyCreated(res.navyId);
      onStatus('Added navy.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save navy');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-config-field="lore.navies"
      className={cn(
        'min-h-0 rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] flex flex-col overflow-hidden',
        naviesHighlight
      )}
    >
      <div className="shrink-0 px-3 py-2 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)] truncate">
            3. Navies ({visibleNavies.length})
          </span>
          {cascadeFilter && selectedNationName && (
            <span className="px-1 py-0.5 bg-[var(--spa-emerald-dim)] border border-[var(--spa-emerald)] font-mono text-[8px] font-bold uppercase text-[var(--spa-emerald)] truncate max-w-[90px]">
              {selectedNationName}
            </span>
          )}
        </div>
        <ConfigHelpTrigger fieldKey="lore.navies" />
      </div>

      <div className="shrink-0 p-2.5 border-b border-[var(--spa-border-dim)] flex items-center gap-1.5">
        <div className="w-28 shrink-0">
          <TacticalSelect
            size="sm"
            accent="emerald"
            value={String(newNavyNationId)}
            options={nationOptions}
            onValueChange={(val) => setNewNavyNationId(Number(val))}
            ariaLabel="Select parent nation"
            placeholder="Nation..."
          />
        </div>
        <input
          type="text"
          value={newNavyName}
          onChange={(e) => setNewNavyName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleAddNavy();
          }}
          placeholder="New navy..."
          aria-label="New navy name"
          className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
        />
        <ColorSwatchPicker
          value={newNavyColor}
          onChange={setNewNavyColor}
          title="New Navy Color"
          ariaLabel="New navy accent color"
          className="h-7 rounded-none border-2"
        />
        <DeckIconButton
          type="button"
          size="sm"
          variant="amber"
          disabled={busy || !newNavyName.trim() || newNavyNationId <= 0}
          ariaLabel="Add Navy"
          title="Add Navy"
          onClick={() => void handleAddNavy()}
        >
          <Plus className="size-3.5" />
        </DeckIconButton>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5">
        {visibleNavies.map((nv) => {
          const isEditing = editNavy?.navyId === nv.navyId;
          const cmdCount = commanders.filter((c) => c.navyId === nv.navyId).length;
          return isEditing && editNavy ? (
            <div
              key={nv.navyId}
              className="p-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-amber)] flex flex-col gap-1.5"
            >
              <TacticalSelect
                size="sm"
                accent="emerald"
                value={String(editNavy.nationId)}
                options={nationOptions}
                onValueChange={(val) =>
                  setEditNavy({ ...editNavy, nationId: Number(val) })
                }
                ariaLabel="Reparent Navy to Nation"
                placeholder="Parent nation..."
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={editNavy.name}
                  onChange={(e) => setEditNavy({ ...editNavy, name: e.target.value })}
                  className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
                />
                <ColorSwatchPicker
                  value={editNavy.accentColor || '#ffaa00'}
                  onChange={(hex) => setEditNavy({ ...editNavy, accentColor: hex })}
                  title={`Edit ${editNavy.name || 'Navy'} Color`}
                  ariaLabel="Edit navy accent color"
                  className="h-7 rounded-none border-2"
                />
              </div>
              <input
                type="text"
                value={editNavy.doctrineSummary}
                onChange={(e) =>
                  setEditNavy({ ...editNavy, doctrineSummary: e.target.value })
                }
                placeholder="Fleet doctrine summary..."
                className="spa-input-deck h-7 w-full px-2 font-mono text-[11px]"
              />
              <div className="flex justify-end gap-1.5">
                <DeckButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditNavy(null)}
                >
                  Cancel
                </DeckButton>
                <DeckButton
                  type="button"
                  size="sm"
                  variant="amber"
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
                >
                  <Check className="size-3" />
                  <span>Save</span>
                </DeckButton>
              </div>
            </div>
          ) : (
            <div
              key={nv.navyId}
              className="px-2.5 py-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] flex items-center justify-between gap-2 spa-snap"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className="size-2.5 shrink-0"
                    style={{ backgroundColor: nv.accentColor || '#ffaa00' }}
                  />
                  <span className="font-mono text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                    {nv.name}
                  </span>
                  <span className="ml-auto font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular shrink-0">
                    {cmdCount}C
                  </span>
                </div>
                {nv.doctrineSummary && (
                  <div className="text-[10px] text-[var(--spa-text-secondary)] truncate mt-0.5">
                    {nv.doctrineSummary}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <DeckIconButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  ariaLabel={`Edit navy ${nv.name}`}
                  onClick={() =>
                    setEditNavy({
                      navyId: nv.navyId,
                      nationId: nv.nationId,
                      navyKey: nv.navyKey,
                      name: nv.name,
                      doctrineSummary: nv.doctrineSummary || '',
                      accentColor: nv.accentColor || '#ffaa00',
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
                  ariaLabel={`Delete navy ${nv.name}`}
                  onClick={() =>
                    onRequestDelete({ kind: 'navy', id: nv.navyId, name: nv.name })
                  }
                >
                  <Trash2 className="size-2.5" />
                </DeckIconButton>
              </div>
            </div>
          );
        })}
        {visibleNavies.length === 0 && (
          <div className="py-8 text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
            No navies in current scope.
          </div>
        )}
      </div>
    </div>
  );
};
