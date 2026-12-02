// src/components/admin/campaign/TelemetryTriggerMatrixPanel.tsx
// Panel 3 of Admin Campaign Builder: Telemetry Trigger Matrix
// Map the 6 semantic combat hooks to telemetry_barks pools, tune cooldowns/priorities,
// and test live Comms-HUD popups using the real CommsHudOverlay!
import React, { useMemo, useState } from 'react';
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
import { CommsHudOverlay } from '../../campaign/CommsHudOverlay';
import { resolvePortraitPath } from '../../campaign/factionStyles';
import { GlassSelect, GlassSelectOption } from '../../common/GlassSelect';
import { IconPlus, IconTrash } from '../../common/TacticalIcons';
import { MediaPickerModal } from './MediaPickerModal';

export interface TelemetryTriggerMatrixPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  commanders: SPAAICommander[];
  nations: LoreNation[];
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
}

export const TelemetryTriggerMatrixPanel: React.FC<TelemetryTriggerMatrixPanelProps> = ({
  snapshot,
  media,
  commanders,
  nations,
  onSnapshotUpdated,
}) => {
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
      commanderId: filterCommander !== 'all' && filterCommander !== 'ally' ? Number(filterCommander) : null,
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

  const speakerFilterOptions = useMemo<GlassSelectOption[]>(() => {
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

  const barkCommanderOptions = useMemo<GlassSelectOption[]>(() => {
    return [
      { value: '', label: 'Ally XO / Global', dotColor: '#34d399' },
      ...commanders.map((c) => ({
        value: String(c.commanderId),
        label: `${c.rankAbbr ? `${c.rankAbbr}. ` : ''}${c.name}`,
        dotColor: c.navyAccentColor || '#fbbf24',
      })),
    ];
  }, [commanders]);

  const barkFactionOptions = useMemo<GlassSelectOption[]>(() => {
    return [
      { value: '', label: 'None / Match Commander', dotColor: '#64748b' },
      ...nations.map((n) => ({
        value: String(n.nationId),
        label: n.name,
        dotColor: n.accentColor || '#38bdf8',
      })),
    ];
  }, [nations]);

  const inputCls =
    'h-8 px-2.5 rounded-lg bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-xs text-slate-100';

  return (
    <div className="flex flex-col gap-4">
      {/* Semantic Trigger Matrix Selector Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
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
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                active
                  ? 'bg-amber-500/14 border-amber-400/75 shadow-[0_0_20px_rgba(251,191,36,0.14)]'
                  : 'bg-white/[0.02] border-white/[0.08] hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
                  {t.label}
                </span>
                <span className="px-2 py-0.5 rounded bg-black/40 text-[10px] font-mono text-cyan-300">
                  {countByTrigger[t.key] || 0} barks
                </span>
              </div>
              <div className="text-[10px] font-mono text-amber-300/80 mt-0.5">{t.key}</div>
              <p className="text-[11px] text-slate-400 mt-1 leading-snug">{t.description}</p>
            </button>
          );
        })}
      </section>

      {err && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
          {err}
        </div>
      )}
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-xs font-mono">
          {msg}
        </div>
      )}

      {/* Bark Pool Table & Filter Bar */}
      <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-2.5">
          <div className="flex items-center gap-2.5">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
              Bark Pool: {selectedTrigger}
            </h3>
            <div className="w-52">
              <GlassSelect
                value={filterCommander}
                options={speakerFilterOptions}
                onChange={setFilterCommander}
                accent="cyan"
                className="w-full"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={openNewBark}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
          >
            <IconPlus size={12} /> Add Bark
          </button>
        </div>

        {/* Inline Bark Editor */}
        {editingBark && (
          <div className="p-4 rounded-xl bg-[#070d1e]/95 border-2 border-cyan-400/50 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
                {editingBark.id > 0 ? `Editing Bark #${editingBark.id}` : 'Create New Telemetry Bark'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerLiveHudTest(editingBark)}
                  className="px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[10px] font-mono font-bold uppercase cursor-pointer"
                >
                  📡 Test Comms-HUD
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveBark}
                  className="px-3.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-display text-xs font-extrabold uppercase cursor-pointer"
                >
                  Save Bark
                </button>
                <button
                  type="button"
                  onClick={() => setEditingBark(null)}
                  className="px-2.5 py-1 rounded-lg bg-white/10 text-xs font-mono text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Commander (empty = Ally XO)</span>
                <GlassSelect
                  value={editingBark.commanderId ? String(editingBark.commanderId) : ''}
                  options={barkCommanderOptions}
                  onChange={(val) =>
                    setEditingBark({
                      ...editingBark,
                      commanderId: val ? Number(val) : null,
                    })
                  }
                  accent="cyan"
                  className="w-full"
                />
              </div>

              <div className="sm:col-span-2 flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Faction Override</span>
                <GlassSelect
                  value={editingBark.factionId ? String(editingBark.factionId) : ''}
                  options={barkFactionOptions}
                  onChange={(val) =>
                    setEditingBark({
                      ...editingBark,
                      factionId: val ? Number(val) : null,
                    })
                  }
                  accent="amber"
                  className="w-full"
                />
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Expression</span>
                <input
                  value={editingBark.expressionTag}
                  onChange={(e) => setEditingBark({ ...editingBark, expressionTag: e.target.value })}
                  className={inputCls}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Priority</span>
                <input
                  type="number"
                  value={editingBark.priority}
                  onChange={(e) => setEditingBark({ ...editingBark, priority: Number(e.target.value) || 0 })}
                  className={inputCls}
                />
              </label>
            </div>

            <textarea
              rows={2}
              value={editingBark.lineText}
              onChange={(e) => setEditingBark({ ...editingBark, lineText: e.target.value })}
              placeholder="Mid-battle radio line..."
              className="w-full p-2.5 rounded-lg bg-[#040814] border border-white/10 focus:border-cyan-400/60 focus:outline-none text-xs text-slate-100"
            />

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
              <label className="sm:col-span-2 flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Voice Audio (.ogg / .opus / .wav / .mp3)</span>
                <div className="flex items-center gap-1.5">
                  <input
                    list="bark-audio-list"
                    value={editingBark.audioPath}
                    onChange={(e) => setEditingBark({ ...editingBark, audioPath: e.target.value })}
                    placeholder="/assets/narrative/voice/bark.ogg"
                    className={`${inputCls} flex-1 min-w-0`}
                  />
                  {editingBark.audioPath && (
                    <button
                      type="button"
                      onClick={() =>
                        narrativeAudio.playVoiceLine({
                          audioPath: editingBark.audioPath,
                          dialogueText: editingBark.lineText,
                          radioFilter: true,
                        })
                      }
                      title="Audition bark clip"
                      className="px-2 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[10px] font-mono cursor-pointer shrink-0"
                    >
                      ▶
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBarkAudioPickerOpen(true)}
                    className="px-2.5 h-8 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/50 text-purple-200 text-[10px] font-mono font-bold uppercase cursor-pointer shrink-0"
                  >
                    Assign Bark Audio
                  </button>
                </div>
                <datalist id="bark-audio-list">
                  {media.audioFiles.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Cooldown (sec)</span>
                <input
                  type="number"
                  min={0}
                  value={editingBark.cooldownSec}
                  onChange={(e) =>
                    setEditingBark({ ...editingBark, cooldownSec: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className={inputCls}
                />
              </label>

              <label className="flex items-center gap-2 h-8 px-3 rounded-lg bg-[#040814]/80 border border-white/10 text-xs font-mono text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingBark.oncePerMatch}
                  onChange={(e) => setEditingBark({ ...editingBark, oncePerMatch: e.target.checked })}
                />
                <span>Once / Match</span>
              </label>
            </div>
          </div>
        )}

        {/* Existing Bark Rows */}
        <div className="flex flex-col gap-2">
          {filteredBarks.map((bk) => {
            const cmd = commanders.find((c) => c.commanderId === bk.commanderId);
            return (
              <div
                key={bk.id}
                className="p-3 rounded-xl bg-[#040814]/80 border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                    <span
                      className={`px-1.5 py-0.5 rounded border font-bold uppercase ${
                        cmd
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                          : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                      }`}
                    >
                      {cmd ? `${cmd.rankAbbr ? `${cmd.rankAbbr}. ` : ''}${cmd.name}` : 'Ally XO (Mara Vey)'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-white/5 text-cyan-300 uppercase">
                      {bk.expressionTag}
                    </span>
                    <span className="text-slate-400">PRI {bk.priority}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">CD {bk.cooldownSec}s</span>
                    {bk.oncePerMatch && (
                      <span className="px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-400/35 text-purple-200">
                        ONCE
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-100 mt-1">{bk.lineText}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {bk.audioPath && (
                    <button
                      type="button"
                      onClick={() =>
                        narrativeAudio.playVoiceLine({
                          audioPath: bk.audioPath,
                          dialogueText: bk.lineText,
                          radioFilter: true,
                        })
                      }
                      title={`Audition ${bk.audioPath}`}
                      className="px-2 py-1 rounded-lg bg-purple-500/18 hover:bg-purple-500/28 border border-purple-400/45 text-purple-200 text-[10px] font-mono cursor-pointer"
                    >
                      ▶ Audio
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => triggerLiveHudTest(bk)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10px] font-mono font-bold uppercase cursor-pointer"
                  >
                    📡 Live Test
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBark({ ...bk })}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono uppercase cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDeleteBark(bk.id)}
                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 cursor-pointer"
                  >
                    <IconTrash size={11} />
                  </button>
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
