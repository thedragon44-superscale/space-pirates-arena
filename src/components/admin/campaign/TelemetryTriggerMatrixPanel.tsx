// src/components/admin/campaign/TelemetryTriggerMatrixPanel.tsx
// Panel 3 of Admin Campaign Builder: Toonami Broadcast Deck Telemetry Trigger Matrix.
// 100% data-driven speaker labels (zero hardcoded character fallbacks), TacticalCombobox
// (zero <datalist>), TacticalAudioStrip auditioning, and InlineConfirmArm delete safety.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Radio, Save, Volume2 } from 'lucide-react';
import { SPACommsEventSnapshot } from '../../../parsers/spacePiratesArenaCodec';
import {
  CampaignAdminSnapshot,
  NarrativeAsset,
  StudioMediaListing,
  adminDeleteTelemetryBark,
  adminListNarrativeAssets,
  adminSaveTelemetryBark,
} from '../../../services/campaignAdminService';
import {
  NarrativeCharacter,
  SEMANTIC_TRIGGER_META,
  TelemetryBark,
} from '../../../services/campaignService';
import type { PilotProfile, PilotRank } from '../../../services/pilotAdminService';
import { LoreNation } from '../../../services/spaService';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { CommsHudOverlay } from '@/components/common/CommsHudOverlay';
import { resolvePortraitPath } from '@/utils/factionStyles';
import {
  DeckButton,
  InlineConfirmArm,
  TacticalAudioStrip,
  TacticalCombobox,
  type TacticalComboboxOption,
  TacticalField,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSwitchRow,
  UnsavedChangesGuardDialog,
} from '../ui';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';

export interface TelemetryTriggerMatrixPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  fleetCommanders: PilotProfile[];
  ranks?: PilotRank[];
  nations: LoreNation[];
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const ALLY_XO_SENTINEL = '__ally_xo__';
const NO_FACTION_SENTINEL = '__no_faction__';

export const TelemetryTriggerMatrixPanel: React.FC<TelemetryTriggerMatrixPanelProps> = ({
  snapshot,
  media,
  fleetCommanders,
  ranks = [],
  nations,
  onSnapshotUpdated,
  onMediaRefresh,
  onDirtyChange,
}) => {
  const ranksBySlug = useMemo(() => {
    const m = new Map<string, PilotRank>();
    for (const r of ranks) m.set(r.rankSlug, r);
    return m;
  }, [ranks]);
  const [selectedTrigger, setSelectedTrigger] = useState<string>(SEMANTIC_TRIGGER_META[0].key);
  const [filterCommander, setFilterCommander] = useState<string>('all');
  const [editingBark, setEditingBark] = useState<TelemetryBark | null>(null);
  const [pendingTrigger, setPendingTrigger] = useState<string | null>(null);
  const [testEvent, setTestEvent] = useState<SPACommsEventSnapshot | null>(null);
  const [testSeq, setTestSeq] = useState<number>(1);
  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [voiceAssets, setVoiceAssets] = useState<NarrativeAsset[]>([]);

  const loadVoiceAssets = useCallback(async () => {
    try {
      const voices = await adminListNarrativeAssets('voice');
      setVoiceAssets(voices);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void loadVoiceAssets();
  }, [loadVoiceAssets]);

  const isEditingDirty = useMemo(() => {
    if (!editingBark) return false;
    if (editingBark.id <= 0) return true;
    const orig = snapshot.barks.find((b) => b.id === editingBark.id);
    if (!orig) return true;
    return (
      orig.commanderId !== editingBark.commanderId ||
      orig.factionId !== editingBark.factionId ||
      orig.triggerKey !== editingBark.triggerKey ||
      orig.expressionTag !== editingBark.expressionTag ||
      orig.lineText !== editingBark.lineText ||
      orig.audioPath !== editingBark.audioPath ||
      orig.priority !== editingBark.priority ||
      orig.cooldownSec !== editingBark.cooldownSec ||
      orig.oncePerMatch !== editingBark.oncePerMatch
    );
  }, [editingBark, snapshot.barks]);

  useEffect(() => {
    onDirtyChange?.(isEditingDirty);
  }, [isEditingDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const countByTrigger = useMemo(() => {
    const map: Record<string, number> = {};
    for (const bk of snapshot.barks) {
      map[bk.triggerKey] = (map[bk.triggerKey] || 0) + 1;
    }
    return map;
  }, [snapshot.barks]);

  const filteredBarks = useMemo(() => {
    return snapshot.barks
      .filter((b) => b.triggerKey === selectedTrigger)
      .filter((b) => {
        if (filterCommander === 'all') return true;
        if (filterCommander === 'ally') return b.commanderId === null && b.factionId === null;
        if (filterCommander === 'faction') return b.commanderId === null && b.factionId !== null;
        return String(b.commanderId ?? '') === filterCommander;
      })
      .sort((a, b) => b.priority - a.priority || a.id - b.id);
  }, [snapshot.barks, selectedTrigger, filterCommander]);

  const resolveCharacterForBark = (bk: TelemetryBark): NarrativeCharacter | null => {
    if (bk.commanderId) {
      const fc = fleetCommanders.find((p) => p.pilotId === bk.commanderId);
      if (fc) {
        const lower = fc.name.toLowerCase().trim();
        const slug = fc.slug.toLowerCase().trim() || lower.replace(/\s+/g, '_');
        const exact = snapshot.characters.find(
          (ch) => ch.slug.toLowerCase() === slug || ch.name.toLowerCase().includes(lower)
        );
        if (exact) return exact;
        if (fc.portraitAssetKey) return null;
      }
    }
    if (bk.factionId) {
      const fac = snapshot.characters.find((ch) => ch.factionId === bk.factionId);
      if (fac) return fac;
    }
    return snapshot.characters.find((ch) => ch.factionId === null) || snapshot.characters[0] || null;
  };

  // Pure DB-driven speaker label (zero hardcoded names)
  const resolveSpeakerBadgeLabel = (bk: TelemetryBark): { label: string; isCommander: boolean } => {
    const fc = fleetCommanders.find((p) => p.pilotId === bk.commanderId);
    if (fc) {
      const rk = ranksBySlug.get(fc.rankSlug);
      return {
        label: `${rk?.abbreviation ? `${rk.abbreviation}. ` : ''}${fc.name}`,
        isCommander: true,
      };
    }
    if (bk.factionId) {
      const nation = nations.find((n) => n.nationId === bk.factionId);
      if (nation) return { label: `Faction · ${nation.name}`, isCommander: true };
    }
    const ch = resolveCharacterForBark(bk);
    if (ch) {
      return { label: `Ally · ${ch.name}`, isCommander: false };
    }
    return { label: 'Unassigned Speaker', isCommander: false };
  };

  const triggerLiveHudTest = (bk: TelemetryBark) => {
    const matchedFc = bk.commanderId
      ? fleetCommanders.find((p) => p.pilotId === bk.commanderId) || null
      : null;
    const matchedRank = matchedFc ? ranksBySlug.get(matchedFc.rankSlug) : undefined;
    const ch = resolveCharacterForBark(bk);
    const wantTag = (bk.expressionTag || 'neutral').toLowerCase().trim();
    const exprs = Array.isArray(ch?.expressions) ? ch.expressions : [];
    const matchedExpr =
      exprs.find((e) => e.expressionTag.toLowerCase().trim() === wantTag) ||
      exprs.find((e) => e.expressionTag.toLowerCase().trim() === 'neutral') ||
      exprs[0];
    let framingJson =
      matchedExpr?.framingJson && Object.keys(matchedExpr.framingJson).length > 0
        ? JSON.stringify(matchedExpr.framingJson)
        : '';
    let portraitPath = resolvePortraitPath(ch, bk.expressionTag);
    if (!portraitPath && matchedFc?.portraitAssetKey) {
      portraitPath = matchedFc.portraitAssetKey;
      if (!framingJson && matchedFc.portraitFraming) {
        framingJson = JSON.stringify(matchedFc.portraitFraming);
      }
    }
    const cmdLabel = matchedFc
      ? `${matchedRank?.abbreviation ? `${matchedRank.abbreviation}. ` : ''}${matchedFc.name}`
      : '';
    const nextId = testSeq + 1;
    setTestSeq(nextId);
    setTestEvent({
      eventId: nextId,
      triggerKey: bk.triggerKey,
      characterId: ch?.id || 0,
      expressionTag: bk.expressionTag || 'neutral',
      dialogueText: bk.lineText,
      audioPath: bk.audioPath || '',
      priority: bk.priority,
      durationMs: Math.max(3000, Math.min(7000, 2200 + bk.lineText.split(/\s+/).length * 260)),
      characterName:
        ch?.name || cmdLabel || (bk.commanderId ? `Commander #${bk.commanderId}` : 'Ally Speaker'),
      frameStyle: ch?.frameStyle || 'corsair',
      portraitPath,
      side: bk.commanderId || bk.factionId ? 'enemy' : 'ally',
      framingJson,
    });
  };

  const openNewBark = () => {
    const parsedCmdId =
      filterCommander !== 'all' && filterCommander !== 'ally' && filterCommander !== 'faction'
        ? Number(filterCommander)
        : NaN;
    const initialCommanderId = Number.isFinite(parsedCmdId) && parsedCmdId > 0 ? parsedCmdId : null;
    const initialFactionId =
      filterCommander === 'faction' ? (nations[0]?.nationId ?? null) : null;
    setEditingBark({
      id: 0,
      commanderId: initialCommanderId,
      factionId: initialFactionId,
      triggerKey: selectedTrigger,
      expressionTag: 'alert',
      lineText: '',
      audioPath: '',
      priority: 70,
      cooldownSec: 25,
      oncePerMatch: false,
    });
    setMsg(null);
    setErr(null);
  };

  const handleSaveBark = async (): Promise<boolean> => {
    if (!editingBark) return false;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const normalizedBark = {
        ...editingBark,
        // Match BarkArbiter semantics: commanderId takes precedence; factionId only applies when commanderId is null
        factionId: editingBark.commanderId ? null : editingBark.factionId,
        id: editingBark.id > 0 ? editingBark.id : undefined,
      };
      const res = await adminSaveTelemetryBark(normalizedBark);
      onSnapshotUpdated(res.snapshot);
      setEditingBark(null);
      setMsg('Saved telemetry bark to PostgreSQL.');
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save telemetry bark');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBark = async (id: number) => {
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDeleteTelemetryBark(id);
      onSnapshotUpdated(res.snapshot);
      if (editingBark?.id === id) setEditingBark(null);
      setMsg('Deleted telemetry bark.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete telemetry bark');
    } finally {
      setBusy(false);
    }
  };

  const speakerFilterOptions = useMemo(() => {
    return [
      { value: 'all', label: 'All Speakers', colorDot: '#00e5ff' },
      { value: 'ally', label: 'Ally / Global', colorDot: '#00ff88' },
      { value: 'faction', label: 'Faction-Scoped', colorDot: '#ffaa00' },
      ...fleetCommanders.map((p) => {
        const rk = ranksBySlug.get(p.rankSlug);
        return {
          value: String(p.pilotId),
          label: `${rk?.abbreviation ? `${rk.abbreviation}. ` : ''}${p.name}`,
          colorDot: p.cardFrameColor || rk?.accentColor || '#ffaa00',
        };
      }),
    ];
  }, [fleetCommanders, ranksBySlug]);

  const barkCommanderOptions = useMemo(() => {
    return [
      { value: ALLY_XO_SENTINEL, label: 'Ally / Global', colorDot: '#00ff88' },
      ...fleetCommanders.map((p) => {
        const rk = ranksBySlug.get(p.rankSlug);
        return {
          value: String(p.pilotId),
          label: `${rk?.abbreviation ? `${rk.abbreviation}. ` : ''}${p.name}`,
          colorDot: p.cardFrameColor || rk?.accentColor || '#ffaa00',
        };
      }),
    ];
  }, [fleetCommanders, ranksBySlug]);

  const barkFactionOptions = useMemo(() => {
    return [
      { value: NO_FACTION_SENTINEL, label: 'None / Match Commander', colorDot: '#7b8799' },
      ...nations.map((n) => ({
        value: String(n.nationId),
        label: n.name,
        colorDot: n.accentColor || '#00e5ff',
      })),
    ];
  }, [nations]);

  const expressionOptions = useMemo<TacticalComboboxOption[]>(() => {
    const tags = new Set<string>(['neutral', 'alert', 'smirk', 'damaged', 'victory']);
    for (const ch of snapshot.characters) {
      for (const ex of ch.expressions || []) {
        if (ex.expressionTag) tags.add(ex.expressionTag);
      }
    }
    return Array.from(tags).map((t) => ({
      value: t,
      label: t.toUpperCase(),
      dotColor: '#00e5ff',
    }));
  }, [snapshot.characters]);

  const audioComboboxOptions = useMemo<TacticalComboboxOption[]>(() => {
    const seen = new Set<string>();
    const opts: TacticalComboboxOption[] = [];
    for (const a of voiceAssets) {
      if (seen.has(a.filePath)) continue;
      seen.add(a.filePath);
      opts.push({
        value: a.filePath,
        label: a.label || a.filePath.split('/').pop() || a.filePath,
        group: 'UPLOADED VOICE',
        meta: a.filePath,
        audioPath: a.filePath,
        dotColor: '#00ff88',
      });
    }
    for (const f of media.audioFiles) {
      if (seen.has(f)) continue;
      seen.add(f);
      opts.push({
        value: f,
        label: f.split('/').pop() || f,
        group: 'BUNDLED VOICE',
        meta: f,
        audioPath: f,
        dotColor: '#00e5ff',
      });
    }
    return opts;
  }, [voiceAssets, media.audioFiles]);

  return (
    <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-3">
      {/* Semantic Trigger Matrix Selector Strip (Pinned) */}
      <section className="shrink-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {SEMANTIC_TRIGGER_META.map((t) => {
          const active = selectedTrigger === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                if (t.key === selectedTrigger) return;
                if (isEditingDirty) {
                  setPendingTrigger(t.key);
                  return;
                }
                setSelectedTrigger(t.key);
                setEditingBark(null);
              }}
              className={cn(
                'p-3 rounded-none border-2 text-left spa-snap cursor-pointer',
                active
                  ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)]'
                  : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                  {t.label}
                </span>
                <span
                  className={cn(
                    'px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase spa-tabular',
                    active
                      ? 'bg-[var(--spa-amber)] text-[#06070a]'
                      : 'bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[var(--spa-cyan)]'
                  )}
                >
                  {countByTrigger[t.key] || 0} BARKS
                </span>
              </div>
              <div className="text-[10px] font-mono text-[var(--spa-amber-hot)] mt-0.5">{t.key}</div>
              <p className="text-[11px] text-[var(--spa-text-secondary)] mt-1 leading-snug">
                {t.description}
              </p>
            </button>
          );
        })}
      </section>

      {err && (
        <div className="shrink-0 p-3 rounded-none bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] text-[var(--spa-danger)] text-xs font-mono">
          {err}
        </div>
      )}
      {msg && (
        <div className="shrink-0 p-3 rounded-none bg-[var(--spa-emerald-dim)] border-2 border-[var(--spa-emerald)] text-[var(--spa-emerald)] text-xs font-mono">
          {msg}
        </div>
      )}

      {/* Bark Pool Table & Filter Bar (Viewport-Locked Independent Scroll) */}
      <section className="flex-1 min-h-0 overflow-hidden bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3">
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
              Bark Pool: {selectedTrigger}
            </h3>
            <div className="w-56">
              <TacticalSelect
                size="sm"
                searchable
                accent="cyan"
                value={filterCommander}
                options={speakerFilterOptions}
                onValueChange={setFilterCommander}
                ariaLabel="Filter Barks by Speaker"
              />
            </div>
          </div>

          <DeckButton type="button" size="md" variant="emerald" onClick={openNewBark}>
            <Plus className="size-3.5" />
            <span>Add Bark</span>
          </DeckButton>
        </div>

        {/* Inline Bark Editor */}
        {editingBark && (
          <div className="shrink-0 p-4 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-cyan)] flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
              <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                {editingBark.id > 0 ? `Editing Bark #${editingBark.id}` : 'Create New Telemetry Bark'}
              </span>
              <div className="flex items-center gap-2">
                <DeckButton
                  type="button"
                  size="sm"
                  variant="emerald"
                  onClick={() => triggerLiveHudTest(editingBark)}
                >
                  <Radio className="size-3" />
                  <span>Test Comms-HUD</span>
                </DeckButton>
                <DeckButton
                  type="button"
                  size="sm"
                  variant="amber"
                  disabled={busy || !editingBark.lineText.trim()}
                  onClick={() => void handleSaveBark()}
                >
                  <Save className="size-3" />
                  <span>Save Bark</span>
                </DeckButton>
                <DeckButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditingBark(null)}
                >
                  Cancel
                </DeckButton>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <TacticalField
                label="Commander (empty = Ally/Global)"
                helpKey="campaign.bark.commanderId"
                className="sm:col-span-4"
              >
                <TacticalSelect
                  size="sm"
                  searchable
                  accent="cyan"
                  value={editingBark.commanderId ? String(editingBark.commanderId) : ALLY_XO_SENTINEL}
                  options={barkCommanderOptions}
                  onValueChange={(val) => {
                    const nextCmdId = val === ALLY_XO_SENTINEL ? null : Number(val);
                    setEditingBark({
                      ...editingBark,
                      commanderId: nextCmdId,
                      factionId: nextCmdId ? null : editingBark.factionId,
                    });
                  }}
                  ariaLabel="Bark Speaker Commander"
                />
              </TacticalField>

              <TacticalField
                label={
                  editingBark.commanderId
                    ? 'Faction Scope (Cleared when Commander set)'
                    : 'Faction Scope (No Commander)'
                }
                helpKey="campaign.bark.factionId"
                className="sm:col-span-4"
              >
                <TacticalSelect
                  size="sm"
                  accent="amber"
                  disabled={Boolean(editingBark.commanderId)}
                  value={
                    editingBark.commanderId
                      ? NO_FACTION_SENTINEL
                      : editingBark.factionId
                      ? String(editingBark.factionId)
                      : NO_FACTION_SENTINEL
                  }
                  options={barkFactionOptions}
                  onValueChange={(val) =>
                    setEditingBark({
                      ...editingBark,
                      commanderId: val === NO_FACTION_SENTINEL ? editingBark.commanderId : null,
                      factionId: val === NO_FACTION_SENTINEL ? null : Number(val),
                    })
                  }
                  ariaLabel="Bark Faction Override"
                />
              </TacticalField>

              <TacticalField
                label="Expression"
                helpKey="campaign.bark.expressionTag"
                className="sm:col-span-2"
              >
                <TacticalCombobox
                  value={editingBark.expressionTag}
                  onChange={(val) => setEditingBark({ ...editingBark, expressionTag: val })}
                  options={expressionOptions}
                  creatable
                  createLabelPrefix="TAG"
                  allowClear={false}
                  size="sm"
                  ariaLabel="Bark Expression Tag"
                />
              </TacticalField>

              <TacticalField
                label="Priority"
                helpKey="campaign.bark.priority"
                className="sm:col-span-2"
              >
                <TacticalNumberInput
                  min={0}
                  max={999}
                  step={5}
                  integer
                  unit="pri"
                  scrubbable
                  value={editingBark.priority}
                  onCommit={(v) => setEditingBark({ ...editingBark, priority: v })}
                />
              </TacticalField>
            </div>

            <TacticalField label="Dialogue Radio Line" helpKey="campaign.bark.lineText">
              <Textarea
                rows={2}
                value={editingBark.lineText}
                onChange={(e) => setEditingBark({ ...editingBark, lineText: e.target.value })}
                placeholder="Mid-battle radio line..."
                className="spa-input-deck min-h-[54px] w-full p-2.5 font-mono text-xs resize-y"
              />
            </TacticalField>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <TacticalField
                label="Voice Audio (.ogg / .opus / .wav / .mp3)"
                helpKey="campaign.bark.audioPath"
                className="sm:col-span-6"
              >
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0">
                    <TacticalCombobox
                      value={editingBark.audioPath}
                      onChange={(val) => setEditingBark({ ...editingBark, audioPath: val })}
                      options={audioComboboxOptions}
                      creatable
                      createLabelPrefix="CLIP"
                      size="sm"
                      placeholder="/assets/narrative/voice/bark.ogg"
                      searchPlaceholder="Search voice clips..."
                      ariaLabel="Bark Voice Audio"
                    />
                  </div>
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="magenta"
                    onClick={() =>
                      useMediaLibraryStore.getState().open({
                        category: 'voice',
                        lockCategory: false,
                        mode: 'browse',
                        title: 'Assign Bark Voice Clip',
                        currentValue: editingBark?.audioPath,
                        autoSelectOnUpload: true,
                        onSelect: (asset) => {
                          setEditingBark((prev) =>
                            prev ? { ...prev, audioPath: asset.filePath } : prev
                          );
                          void loadVoiceAssets();
                          onMediaRefresh?.();
                        },
                        onUploaded: () => {
                          void loadVoiceAssets();
                          onMediaRefresh?.();
                        },
                      })
                    }
                  >
                    <Volume2 className="size-3" />
                    <span>Library</span>
                  </DeckButton>
                </div>
              </TacticalField>

              <TacticalField
                label="Cooldown"
                helpKey="campaign.bark.cooldownSec"
                className="sm:col-span-3"
              >
                <TacticalNumberInput
                  min={0}
                  max={600}
                  step={5}
                  integer
                  unit="s"
                  scrubbable
                  value={editingBark.cooldownSec}
                  onCommit={(v) => setEditingBark({ ...editingBark, cooldownSec: v })}
                />
              </TacticalField>

              <div className="sm:col-span-3">
                <TacticalSwitchRow
                  label="Once Per Match"
                  helpKey="campaign.bark.oncePerMatch"
                  size="sm"
                  accent="magenta"
                  checked={editingBark.oncePerMatch}
                  onCheckedChange={(checked) =>
                    setEditingBark({ ...editingBark, oncePerMatch: checked })
                  }
                />
              </div>
            </div>

            {editingBark.audioPath && (
              <TacticalAudioStrip
                src={editingBark.audioPath}
                label="BARK VOICE AUDITION"
                defaultRadioFilter
              />
            )}
          </div>
        )}

        {/* Existing Bark Rows (Independent Scroll) */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
          {filteredBarks.map((bk) => {
            const speaker = resolveSpeakerBadgeLabel(bk);
            return (
              <div
                key={bk.id}
                className="p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] flex flex-col gap-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                      <span
                        className={cn(
                          'px-1.5 py-0.5 border font-bold uppercase text-[9px]',
                          speaker.isCommander
                            ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                            : 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]'
                        )}
                      >
                        {speaker.label}
                      </span>
                      <span className="px-1.5 py-0.5 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[var(--spa-cyan)] font-bold uppercase text-[9px]">
                        {bk.expressionTag}
                      </span>
                      <span className="text-[var(--spa-text-secondary)] spa-tabular">
                        PRI {bk.priority}
                      </span>
                      <span className="text-[var(--spa-text-muted)]">·</span>
                      <span className="text-[var(--spa-text-secondary)] spa-tabular">
                        CD {bk.cooldownSec}s
                      </span>
                      {bk.oncePerMatch && (
                        <span className="px-1.5 py-0.5 bg-[var(--spa-magenta-dim)] border border-[var(--spa-magenta)] text-[var(--spa-magenta)] font-bold uppercase text-[9px]">
                          ONCE
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--spa-text-primary)] mt-1">{bk.lineText}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="emerald"
                      onClick={() => triggerLiveHudTest(bk)}
                    >
                      <Radio className="size-3" />
                      <span>Live Test</span>
                    </DeckButton>
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setEditingBark({ ...bk })}
                    >
                      <Pencil className="size-2.5" />
                      <span>Edit</span>
                    </DeckButton>
                    <InlineConfirmArm
                      iconOnly
                      disabled={busy}
                      confirmPrompt="DEL?"
                      ariaLabel={`Delete bark ${bk.id}`}
                      onConfirm={() => void handleDeleteBark(bk.id)}
                    />
                  </div>
                </div>

                {bk.audioPath && (
                  <TacticalAudioStrip
                    src={bk.audioPath}
                    compact
                    defaultRadioFilter
                    showVolume={false}
                  />
                )}
              </div>
            );
          })}

          {filteredBarks.length === 0 && (
            <div className="py-8 text-center text-xs font-mono text-[var(--spa-text-muted)]">
              No barks mapped for {selectedTrigger}. Click &quot;+ Add Bark&quot; above.
            </div>
          )}
        </div>
      </section>

      {/* Live non-blocking Comms-HUD Preview (forceShow bypasses player dialogue mute toggle) */}
      <CommsHudOverlay incomingEvent={testEvent} topOffsetPx={56} forceShow />

      <UnsavedChangesGuardDialog
        open={pendingTrigger !== null}
        title="Unsaved Telemetry Bark"
        description="You have uncommitted edits in the active telemetry bark. Save or discard before switching triggers?"
        saving={busy}
        canSave={Boolean(editingBark?.lineText.trim())}
        onCancel={() => setPendingTrigger(null)}
        onDiscardAndContinue={() => {
          const next = pendingTrigger;
          setPendingTrigger(null);
          setEditingBark(null);
          if (next) setSelectedTrigger(next);
        }}
        onSaveAndContinue={async () => {
          const next = pendingTrigger;
          const ok = await handleSaveBark();
          if (ok && next) {
            setPendingTrigger(null);
            setSelectedTrigger(next);
          }
        }}
      />
    </div>
  );
};
