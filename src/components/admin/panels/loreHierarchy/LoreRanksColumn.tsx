// src/components/admin/panels/loreHierarchy/LoreRanksColumn.tsx
// Column 4 of Lore Hierarchy Miller Browser: Naval Ranks quick-add, symbol picker, inline edit, and delete trigger.
import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  LoreAISnapshot,
  adminSaveLoreNavalRank,
} from '../../../../services/spaService';
import { cn } from '@/lib/utils';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
} from '../../../common/VariableInfoModal';
import { RANK_SYMBOL_OPTIONS, RankSymbolIcon } from '../../../common/RankSymbolIcon';
import {
  DeckButton,
  DeckIconButton,
  TacticalNumberInput,
  TacticalSelect,
} from '../../ui';
import type { LoreDeleteTarget } from '../SpacePiratesArenaLoreHierarchyPanel';

export interface LoreRanksColumnProps {
  visibleRanks: LoreAISnapshot['ranks'];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onRankCreated: (rankId: number) => void;
  onRequestDelete: (target: LoreDeleteTarget) => void;
  onSnapshotUpdated: (next: LoreAISnapshot) => void;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export const LoreRanksColumn: React.FC<LoreRanksColumnProps> = ({
  visibleRanks,
  busy,
  setBusy,
  onRankCreated,
  onRequestDelete,
  onSnapshotUpdated,
  onStatus,
  onError,
}) => {
  const [newRankTitle, setNewRankTitle] = useState<string>('');
  const [newRankAbbr, setNewRankAbbr] = useState<string>('');
  const [newRankOrder, setNewRankOrder] = useState<number>(1);
  const [newRankSymbolKey, setNewRankSymbolKey] = useState<string>('');
  const [editRank, setEditRank] = useState<{
    rankId: number;
    rankOrder: number;
    title: string;
    abbreviation: string;
    symbolKey: string;
  } | null>(null);

  const { highlightClass: ranksHighlight } = useConfigFieldHighlight('lore.ranks');

  const rankSymbolSelectOptions = useMemo(
    () => [
      { value: '__none__', label: 'No Symbol' },
      ...RANK_SYMBOL_OPTIONS.map((opt) => ({
        value: opt.key,
        label: opt.label,
      })),
    ],
    []
  );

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
      onRankCreated(res.rankId);
      onStatus('Added naval rank.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save naval rank');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-config-field="lore.ranks"
      className={cn(
        'min-h-0 rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] flex flex-col overflow-hidden',
        ranksHighlight
      )}
    >
      <div className="shrink-0 px-3 py-2 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex items-center justify-between gap-2">
        <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-magenta)]">
          4. Naval Ranks ({visibleRanks.length})
        </span>
        <ConfigHelpTrigger fieldKey="lore.ranks" />
      </div>

      <div className="shrink-0 p-2.5 border-b border-[var(--spa-border-dim)] flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <div className="w-16 shrink-0">
            <TacticalNumberInput
              min={1}
              max={99}
              step={1}
              integer
              unit="#"
              size="sm"
              ariaLabel="New rank order"
              value={newRankOrder}
              onCommit={(v) => setNewRankOrder(v)}
            />
          </div>
          <input
            type="text"
            value={newRankTitle}
            onChange={(e) => setNewRankTitle(e.target.value)}
            placeholder="Title (Admiral)"
            aria-label="New rank title"
            className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
          />
          <input
            type="text"
            value={newRankAbbr}
            onChange={(e) => setNewRankAbbr(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAddRank();
            }}
            placeholder="Adm."
            aria-label="New rank abbreviation"
            className="spa-input-deck h-7 w-16 shrink-0 px-2 font-mono text-[11px]"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <div className="flex-1 min-w-0">
            <TacticalSelect
              size="sm"
              accent="magenta"
              ariaLabel="New rank symbol key"
              value={newRankSymbolKey || '__none__'}
              onValueChange={(val) => setNewRankSymbolKey(val === '__none__' ? '' : val)}
              options={rankSymbolSelectOptions}
            />
          </div>
          <DeckButton
            type="button"
            size="sm"
            variant="magenta"
            disabled={busy || !newRankTitle.trim() || !newRankAbbr.trim()}
            onClick={() => void handleAddRank()}
          >
            <Plus className="size-3" />
            <span>Add</span>
          </DeckButton>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5">
        {visibleRanks.map((r) => {
          const isEditing = editRank?.rankId === r.rankId;
          return isEditing && editRank ? (
            <div
              key={r.rankId}
              className="p-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-magenta)] flex flex-col gap-1.5"
            >
              <div className="flex items-center gap-1.5">
                <div className="w-16 shrink-0">
                  <TacticalNumberInput
                    min={1}
                    max={99}
                    step={1}
                    integer
                    unit="#"
                    size="sm"
                    value={editRank.rankOrder}
                    onCommit={(v) => setEditRank({ ...editRank, rankOrder: v })}
                  />
                </div>
                <input
                  type="text"
                  value={editRank.title}
                  onChange={(e) => setEditRank({ ...editRank, title: e.target.value })}
                  className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
                />
                <input
                  type="text"
                  value={editRank.abbreviation}
                  onChange={(e) => setEditRank({ ...editRank, abbreviation: e.target.value })}
                  className="spa-input-deck h-7 w-16 shrink-0 px-2 font-mono text-[11px]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <RankSymbolIcon
                  symbolKey={editRank.symbolKey}
                  size="sm"
                  primaryColor="#00e5ff"
                />
                <div className="flex-1 min-w-0">
                  <TacticalSelect
                    size="sm"
                    accent="magenta"
                    ariaLabel="Rank symbol key"
                    value={editRank.symbolKey || '__none__'}
                    onValueChange={(val) =>
                      setEditRank({ ...editRank, symbolKey: val === '__none__' ? '' : val })
                    }
                    options={rankSymbolSelectOptions}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-1.5">
                <DeckButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditRank(null)}
                >
                  Cancel
                </DeckButton>
                <DeckButton
                  type="button"
                  size="sm"
                  variant="magenta"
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
                >
                  <Check className="size-3" />
                  <span>Save</span>
                </DeckButton>
              </div>
            </div>
          ) : (
            <div
              key={r.rankId}
              className="px-2.5 py-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] flex items-center justify-between gap-2 font-mono text-[11px] spa-snap"
            >
              <span className="inline-flex items-center gap-1.5 text-[var(--spa-text-primary)] spa-tabular min-w-0 truncate">
                {r.symbolKey && (
                  <RankSymbolIcon symbolKey={r.symbolKey} size="sm" primaryColor="#00e5ff" />
                )}
                <span className="text-[var(--spa-text-muted)] shrink-0">#{r.rankOrder}</span>
                <span className="font-bold truncate">{r.title}</span>
                <span className="text-[var(--spa-cyan)] shrink-0">({r.abbreviation})</span>
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <DeckIconButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  ariaLabel={`Edit rank ${r.title}`}
                  onClick={() =>
                    setEditRank({
                      rankId: r.rankId,
                      rankOrder: r.rankOrder,
                      title: r.title,
                      abbreviation: r.abbreviation,
                      symbolKey: r.symbolKey || '',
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
                  ariaLabel={`Delete rank ${r.title}`}
                  onClick={() =>
                    onRequestDelete({ kind: 'rank', id: r.rankId, name: r.title })
                  }
                >
                  <Trash2 className="size-2.5" />
                </DeckIconButton>
              </div>
            </div>
          );
        })}
        {visibleRanks.length === 0 && (
          <div className="py-8 text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
            No naval ranks match.
          </div>
        )}
      </div>
    </div>
  );
};
