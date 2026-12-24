// src/components/admin/campaign/TelemetryTriggerMatrixPanel.tsx
// Panel 3 of Admin Campaign Builder: Telemetry Trigger Matrix
// Map the 6 semantic combat hooks to telemetry_barks pools, tune cooldowns/priorities,
// and test live Comms-HUD popups using the real CommsHudOverlay!
import React, { useId, useMemo, useState } from 'react';
import { Pencil, Play, Plus, Radio, Save, Trash2, Volume2 } from 'lucide-react';
import { narrativeAudio } from '../../../audio/narrativeAudio';
import { SPACommsEventSnapshot } from '../../../parsers/spacePiratesArenaCodec';
import {
  CampaignAdminSnapshot,
  StudioMediaListing,
  adminDeleteTelemetryBark,
  adminSaveTelemetryBark,
} from '../../../services/campaignAdminService';
import {
  NarrativeCharacter,
  SEMANTIC_TRIGGER_META,
  TelemetryBark,
} from '../../../services/campaignService';
import { LoreNation, SPAAICommander } from '../../../services/spaService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { CommsHudOverlay } from '../../campaign/CommsHudOverlay';
import { resolvePortraitPath } from '../../campaign/factionStyles';
import { TacticalSelect, type TacticalSelectOption } from '@/components/ui/tactical';
import { MediaPickerModal } from './MediaPickerModal';

export interface TelemetryTriggerMatrixPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  commanders: SPAAICommander[];
  nations: LoreNation[];
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
}

const ALLY_XO_SENTINEL = '__ally_xo__';
const NO_FACTION_SENTINEL = '__no_faction__';

export const TelemetryTriggerMatrixPanel: React.FC<TelemetryTriggerMatrixPanelProps> = ({
  snapshot,
  media,
  commanders,
  nations,
  onSnapshotUpdated,
}) => {
  const oncePerMatchId = useId();
  const [selectedTrigger, setSelectedTrigger] = useState<string>(SEMANTIC_TRIGGER_META[0].key);
  const [filterCommander, setFilterCommander] = useState<string>('all');
  const [editingBark, setEditingBark] = useState<TelemetryBark | null>(null);
  const [barkAudioPickerOpen, setBarkAudioPickerOpen] = useState<boolean>(false);
  const [testEvent, setTestEvent] = useState<SPACommsEventSnapshot | null>(null);
  const [testSeq, setTestSeq] = useState<number>(1);
  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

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
        return String(b.commanderId ?? '') === filterCommander;
      })
      .sort((a, b) => b.priority - a.priority || a.id - b.id);
  }, [snapshot.barks, selectedTrigger, filterCommander]);

  const resolveCharacterForBark = (bk: TelemetryBark): NarrativeCharacter | null => {
    if (bk.commanderId) {
      const cmd = commanders.find((c) => c.commanderId === bk.commanderId);
      if (cmd) {
        const lower = cmd.name.toLowerCase();
        const exact = snapshot.characters.find(
          (ch) => ch.name.toLowerCase().includes(lower) || ch.slug === lower.replace(/\s+/g, '_')
        );
        if (exact) return exact;
      }
    }
    if (bk.factionId) {
      const fac = snapshot.characters.find((ch) => ch.factionId === bk.factionId);
      if (fac) return fac;
    }
    return snapshot.characters.find((ch) => ch.factionId === null) || snapshot.characters[0] || null;
  };

  const triggerLiveHudTest = (bk: TelemetryBark) => {
    const ch = resolveCharacterForBark(bk);
    const wantTag = (bk.expressionTag || 'neutral').toLowerCase().trim();
    const matchedExpr =
      ch?.expressions.find((e) => e.expressionTag.toLowerCase().trim() === wantTag) ||
      ch?.expressions.find((e) => e.expressionTag.toLowerCase().trim() === 'neutral') ||
      ch?.expressions[0];
    const framingJson =
      matchedExpr?.framingJson && Object.keys(matchedExpr.framingJson).length > 0
        ? JSON.stringify(matchedExpr.framingJson)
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
      characterName: ch?.name || (bk.commanderId ? `Commander #${bk.commanderId}` : 'Fleet XO'),
      frameStyle: ch?.frameStyle || 'corsair',
      portraitPath: resolvePortraitPath(ch, bk.expressionTag),
      side: bk.commanderId || bk.factionId ? 'enemy' : 'ally',
      framingJson,
    });
  };

  const openNewBark = () => {
    setEditingBark({
      id: 0,
      commanderId:
        filterCommander !== 'all' && filterCommander !== 'ally' ? Number(filterCommander) : null,
      factionId: null,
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

  const handleSaveBark = async () => {
    if (!editingBark) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await adminSaveTelemetryBark({
        ...editingBark,
        id: editingBark.id > 0 ? editingBark.id : undefined,
      });
      onSnapshotUpdated(res.snapshot);
      setEditingBark(null);
      setMsg('Saved telemetry bark to PostgreSQL.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save telemetry bark');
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

  const speakerFilterOptions = useMemo<TacticalSelectOption[]>(() => {
    return [
      { value: 'all', label: 'All Speakers', dotColor: '#38bdf8' },
      { value: 'ally', label: 'Ally XO (Global)', dotColor: '#34d399' },
      ...commanders.map((c) => ({
        value: String(c.commanderId),
        label: `${c.rankAbbr ? `${c.rankAbbr}. ` : ''}${c.name}`,
        dotColor: c.navyAccentColor || '#fbbf24',
      })),
    ];
  }, [commanders]);

  const barkCommanderOptions = useMemo<TacticalSelectOption[]>(() => {
    return [
      { value: ALLY_XO_SENTINEL, label: 'Ally XO / Global', dotColor: '#34d399' },
      ...commanders.map((c) => ({
        value: String(c.commanderId),
        label: `${c.rankAbbr ? `${c.rankAbbr}. ` : ''}${c.name}`,
        dotColor: c.navyAccentColor || '#fbbf24',
      })),
    ];
  }, [commanders]);

  const barkFactionOptions = useMemo<TacticalSelectOption[]>(() => {
    return [
      { value: NO_FACTION_SENTINEL, label: 'None / Match Commander', dotColor: '#64748b' },
      ...nations.map((n) => ({
        value: String(n.nationId),
        label: n.name,
        dotColor: n.accentColor || '#38bdf8',
      })),
    ];
  }, [nations]);

  const inputCls =
    'h-8 rounded-none px-2.5 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs text-[var(--spa-text-primary)]';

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
                setSelectedTrigger(t.key);
                setEditingBark(null);
              }}
              className={cn(
                'p-3 rounded-none border text-left transition-colors duration-75 ease-linear cursor-pointer',
                active
                  ? 'bg-[var(--spa-amber)]/14 border-[var(--spa-amber)]/75 shadow-[0_0_20px_rgba(245,158,11,0.14)]'
                  : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] hover:bg-[var(--spa-surface-smoked-hover)]'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
                  {t.label}
                </span>
                <Badge
                  variant="outline"
                  className="h-4 px-1.5 py-0 text-[9px] font-mono bg-black/40 border-white/12 text-cyan-300 tabular-nums"
                >
                  {countByTrigger[t.key] || 0} barks
                </Badge>
              </div>
              <div className="text-[10px] font-mono text-amber-300/80 mt-0.5">{t.key}</div>
              <p className="text-[11px] text-slate-400 mt-1 leading-snug">{t.description}</p>
            </button>
          );
        })}
      </section>

      {err && (
        <div className="p-3 rounded-none bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
          {err}
        </div>
      )}
      {msg && (
        <div className="p-3 rounded-none bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-xs font-mono">
          {msg}
        </div>
      )}

      {/* Bark Pool Table & Filter Bar (Viewport-Locked Independent Scroll) */}
      <section className="flex-1 min-h-0 overflow-hidden bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] spa-chamfer-sm p-4 flex flex-col gap-3">
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--spa-border-dim)] pb-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
              Bark Pool: {selectedTrigger}
            </h3>
            <div className="w-56">
              <TacticalSelect accent="amber"
                value={filterCommander}
                options={speakerFilterOptions}
                onValueChange={setFilterCommander}
                ariaLabel="Filter Barks by Speaker"
                triggerClassName="border-cyan-400/35"
              />
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={openNewBark}
            className="h-8 px-3 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
          >
            <Plus className="size-3.5" />
            <span>Add Bark</span>
          </Button>
        </div>

        {/* Inline Bark Editor */}
        {editingBark && (
          <div className="p-4 rounded-none bg-[var(--spa-surface-smoked-hover)] border-2 border-[var(--spa-cyan)]/55 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
                {editingBark.id > 0 ? `Editing Bark #${editingBark.id}` : 'Create New Telemetry Bark'}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => triggerLiveHudTest(editingBark)}
                  className="bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200 font-mono text-[10px] font-bold uppercase cursor-pointer"
                >
                  <Radio className="size-3" />
                  <span>Test Comms-HUD</span>
                </Button>
                <Button
                  type="button"
                  size="xs"
                  disabled={busy}
                  onClick={handleSaveBark}
                  className="px-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-extrabold uppercase cursor-pointer"
                >
                  <Save className="size-3" />
                  <span>Save Bark</span>
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setEditingBark(null)}
                  className="bg-white/10 border-white/15 font-mono text-[10px] text-slate-300 cursor-pointer"
                >
                  Cancel
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Commander (empty = Ally XO)
                </Label>
                <TacticalSelect accent="amber"
                  value={editingBark.commanderId ? String(editingBark.commanderId) : ALLY_XO_SENTINEL}
                  options={barkCommanderOptions}
                  onValueChange={(val) =>
                    setEditingBark({
                      ...editingBark,
                      commanderId: val === ALLY_XO_SENTINEL ? null : Number(val),
                    })
                  }
                  ariaLabel="Bark Speaker Commander"
                  triggerClassName="border-cyan-400/35"
                />
              </div>

              <div className="sm:col-span-2 flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Faction Override
                </Label>
                <TacticalSelect accent="amber"
                  value={editingBark.factionId ? String(editingBark.factionId) : NO_FACTION_SENTINEL}
                  options={barkFactionOptions}
                  onValueChange={(val) =>
                    setEditingBark({
                      ...editingBark,
                      factionId: val === NO_FACTION_SENTINEL ? null : Number(val),
                    })
                  }
                  ariaLabel="Bark Faction Override"
                  triggerClassName="border-amber-400/35"
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">Expression</Label>
                <Input
                  value={editingBark.expressionTag}
                  onChange={(e) =>
                    setEditingBark({ ...editingBark, expressionTag: e.target.value })
                  }
                  className={cn(inputCls, 'font-mono')}
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">Priority</Label>
                <Input
                  type="number"
                  value={editingBark.priority}
                  onChange={(e) =>
                    setEditingBark({ ...editingBark, priority: Number(e.target.value) || 0 })
                  }
                  className={cn(inputCls, 'font-mono tabular-nums')}
                />
              </div>
            </div>

            <Textarea
              rows={2}
              value={editingBark.lineText}
              onChange={(e) => setEditingBark({ ...editingBark, lineText: e.target.value })}
              placeholder="Mid-battle radio line..."
              className="min-h-0 rounded-none p-2.5 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs text-[var(--spa-text-primary)]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Voice Audio (.ogg / .opus / .wav / .mp3)
                </Label>
                <div className="flex items-center gap-1.5">
                  <Input
                    list="bark-audio-list"
                    value={editingBark.audioPath}
                    onChange={(e) =>
                      setEditingBark({ ...editingBark, audioPath: e.target.value })
                    }
                    placeholder="/assets/narrative/voice/bark.ogg"
                    className={cn(inputCls, 'font-mono flex-1 min-w-0')}
                  />
                  {editingBark.audioPath && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            onClick={() =>
                              narrativeAudio.playVoiceLine({
                                audioPath: editingBark.audioPath,
                                dialogueText: editingBark.lineText,
                                radioFilter: true,
                              })
                            }
                            aria-label="Audition bark clip"
                            className="bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200 cursor-pointer shrink-0"
                          />
                        }
                      >
                        <Play className="size-3" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Audition Bark Clip
                      </TooltipContent>
                    </Tooltip>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setBarkAudioPickerOpen(true)}
                    className="h-8 px-2.5 bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/50 text-purple-200 font-mono text-[10px] font-bold uppercase cursor-pointer shrink-0"
                  >
                    <Volume2 className="size-3" />
                    <span>Audio</span>
                  </Button>
                </div>
                <datalist id="bark-audio-list">
                  {media.audioFiles.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Cooldown (sec)
                </Label>
                <Input
                  type="number"
                  min={0}
                  value={editingBark.cooldownSec}
                  onChange={(e) =>
                    setEditingBark({
                      ...editingBark,
                      cooldownSec: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={cn(inputCls, 'font-mono tabular-nums')}
                />
              </div>

              <div className="flex items-center justify-between gap-2 h-8 px-3 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
                <Label
                  htmlFor={oncePerMatchId}
                  className="text-xs font-mono text-slate-200 cursor-pointer"
                >
                  Once / Match
                </Label>
                <Switch
                  id={oncePerMatchId}
                  size="sm"
                  checked={editingBark.oncePerMatch}
                  onCheckedChange={(checked) =>
                    setEditingBark({ ...editingBark, oncePerMatch: checked })
                  }
                />
              </div>
            </div>
          </div>
        )}

        {/* Existing Bark Rows (Independent Scroll) */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
          {filteredBarks.map((bk) => {
            const cmd = commanders.find((c) => c.commanderId === bk.commanderId);
            return (
              <div
                key={bk.id}
                className="p-3 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                    <Badge
                      variant="outline"
                      className={cn(
                        'h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase',
                        cmd
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                          : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                      )}
                    >
                      {cmd
                        ? `${cmd.rankAbbr ? `${cmd.rankAbbr}. ` : ''}${cmd.name}`
                        : 'Ally XO (Mara Vey)'}
                    </Badge>
                    <Badge
                      variant="outline"
                      className="h-4 px-1.5 py-0 text-[9px] font-mono bg-white/[0.04] border-white/12 text-cyan-300 uppercase"
                    >
                      {bk.expressionTag}
                    </Badge>
                    <span className="text-slate-400 tabular-nums">PRI {bk.priority}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400 tabular-nums">CD {bk.cooldownSec}s</span>
                    {bk.oncePerMatch && (
                      <Badge
                        variant="outline"
                        className="h-4 px-1.5 py-0 text-[9px] font-mono bg-purple-500/15 border-purple-400/35 text-purple-200"
                      >
                        ONCE
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-100 mt-1">{bk.lineText}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {bk.audioPath && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        narrativeAudio.playVoiceLine({
                          audioPath: bk.audioPath,
                          dialogueText: bk.lineText,
                          radioFilter: true,
                        })
                      }
                      title={`Audition ${bk.audioPath}`}
                      className="bg-purple-500/18 hover:bg-purple-500/28 border-purple-400/45 text-purple-200 font-mono text-[10px] cursor-pointer"
                    >
                      <Play className="size-2.5" />
                      <span>Audio</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => triggerLiveHudTest(bk)}
                    className="bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-200 font-mono text-[10px] font-bold uppercase cursor-pointer"
                  >
                    <Radio className="size-3" />
                    <span>Live Test</span>
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setEditingBark({ ...bk })}
                    className="bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/40 text-cyan-200 font-mono text-[10px] uppercase cursor-pointer"
                  >
                    <Pencil className="size-2.5" />
                    <span>Edit</span>
                  </Button>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="outline"
                          disabled={busy}
                          onClick={() => handleDeleteBark(bk.id)}
                          aria-label={`Delete bark ${bk.id}`}
                          className="bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/35 text-rose-300 cursor-pointer"
                        />
                      }
                    >
                      <Trash2 className="size-3" />
                    </TooltipTrigger>
                    <TooltipContent side="top" className="font-mono text-[10px]">
                      Delete Bark
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
            );
          })}

          {filteredBarks.length === 0 && (
            <div className="py-8 text-center text-xs font-mono text-slate-500">
              No barks mapped for {selectedTrigger}. Click &quot;+ Add Bark&quot; above.
            </div>
          )}
        </div>
      </section>

      {/* Live non-blocking Comms-HUD Preview */}
      <CommsHudOverlay incomingEvent={testEvent} bottomOffsetPx={20} />

      {/* Voice Clip Media Picker */}
      <MediaPickerModal
        open={barkAudioPickerOpen}
        initialCategory="voice"
        title="Assign Bark Voice Clip"
        currentValue={editingBark?.audioPath}
        onSelect={(asset) => {
          setEditingBark((prev) => (prev ? { ...prev, audioPath: asset.filePath } : prev));
        }}
        onClose={() => setBarkAudioPickerOpen(false)}
      />
    </div>
  );
};
