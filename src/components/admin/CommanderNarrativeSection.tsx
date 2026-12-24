// src/components/admin/CommanderNarrativeSection.tsx
// Embedded Expression Sprite Uploader, Sprite Framing Editor, and Telemetry Trigger Bark Matrix
// for the AI Naval Commander Identity card in SpacePiratesArenaLoreAIEditor.
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  FlipHorizontal2,
  Image as ImageIcon,
  ImageOff,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Volume2,
} from 'lucide-react';
import { narrativeAudio } from '../../audio/narrativeAudio';
import { SPACommsEventSnapshot } from '../../parsers/spacePiratesArenaCodec';
import {
  CampaignAdminSnapshot,
  NarrativeAsset,
  StudioMediaListing,
  adminDeleteExpression,
  adminDeleteTelemetryBark,
  adminListNarrativeAssets,
  adminSaveCharacter,
  adminSaveExpression,
  adminSaveTelemetryBark,
} from '../../services/campaignAdminService';
import {
  ExpressionFramingConfig,
  NarrativeCharacter,
  NarrativeExpression,
  SEMANTIC_TRIGGER_META,
  SpriteFraming,
  TelemetryBark,
} from '../../services/campaignService';
import { LoreNation, SPAAICommander } from '../../services/spaService';
import { resolveNarrativeMediaUrl, withMediaRetryParam } from '../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { CommsHudOverlay } from '../campaign/CommsHudOverlay';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  getFactionTheme,
  mergeSpriteFraming,
  resolvePortraitPath,
} from '../campaign/factionStyles';
import { TacticalSelect, type TacticalSelectOption } from '@/components/ui/tactical';
import { MediaPickerModal } from './campaign/MediaPickerModal';
import { PortraitUploadFrame } from './PortraitUploadFrame';

export interface CommanderNarrativeSectionProps {
  commander: SPAAICommander | null;
  campaignSnapshot: CampaignAdminSnapshot | null;
  campaignLoading: boolean;
  campaignError: string | null;
  media: StudioMediaListing;
  nations: LoreNation[];
  onCampaignSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh: () => void;
}

type NarrativeSubTab = 'expressions' | 'barks';

const NO_FACTION_SENTINEL = '__no_faction__';

function findLinkedCharacter(
  commander: SPAAICommander | null,
  characters: NarrativeCharacter[]
): NarrativeCharacter | null {
  if (!commander) return null;
  const cmdNorm = commander.name.trim().toLowerCase();
  if (!cmdNorm) return null;
  const cmdSlug = cmdNorm.replace(/\s+/g, '_');
  const bySlug = characters.find((ch) => ch.slug.trim().toLowerCase() === cmdSlug);
  if (bySlug) return bySlug;
  const byName = characters.find((ch) => ch.name.toLowerCase().includes(cmdNorm));
  return byName || null;
}

function hasCustomFraming(cfg?: ExpressionFramingConfig): boolean {
  if (!cfg) return false;
  const check = (f?: Partial<SpriteFraming>) =>
    Boolean(
      f &&
        ((typeof f.scale === 'number' && Math.abs(f.scale - 1) > 0.01) ||
          (typeof f.offsetX === 'number' && Math.abs(f.offsetX) > 0) ||
          (typeof f.offsetY === 'number' && Math.abs(f.offsetY) > 0) ||
          Boolean(f.flipX))
    );
  return check(cfg.stage) || check(cfg.comms);
}

export const CommanderNarrativeSection: React.FC<CommanderNarrativeSectionProps> = ({
  commander,
  campaignSnapshot,
  campaignLoading,
  campaignError,
  media,
  nations,
  onCampaignSnapshotUpdated,
  onMediaRefresh,
}) => {
  const oncePerMatchId = useId();
  const exprListId = useId();
  const portraitDatalistId = useId();
  const barkAudioDatalistId = useId();

  const [subTab, setSubTab] = useState<NarrativeSubTab>('expressions');
  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Expression & Framing state
  const [exprTag, setExprTag] = useState<string>('neutral');
  const [exprPath, setExprPath] = useState<string>('');
  const [stageFraming, setStageFraming] = useState<SpriteFraming>(() => defaultSpriteFraming(false));
  const [commsFraming, setCommsFraming] = useState<SpriteFraming>(() => defaultSpriteFraming(false));
  const [framingTab, setFramingTab] = useState<'comms' | 'stage'>('comms');
  const [portraitPickerOpen, setPortraitPickerOpen] = useState<boolean>(false);
  const [swapTargetExpr, setSwapTargetExpr] = useState<NarrativeExpression | null>(null);
  const [portraitAssets, setPortraitAssets] = useState<NarrativeAsset[]>([]);
  const [brokenImgByKey, setBrokenImgByKey] = useState<Record<string, string>>({});
  const [imgRetryByKey, setImgRetryByKey] = useState<Record<string, number>>({});

  // Telemetry Bark Matrix state
  const [selectedTrigger, setSelectedTrigger] = useState<string>(SEMANTIC_TRIGGER_META[0].key);
  const [editingBark, setEditingBark] = useState<TelemetryBark | null>(null);
  const [barkAudioPickerOpen, setBarkAudioPickerOpen] = useState<boolean>(false);
  const [testEvent, setTestEvent] = useState<SPACommsEventSnapshot | null>(null);
  const [testSeq, setTestSeq] = useState<number>(1);

  const characters = useMemo(
    () => campaignSnapshot?.characters ?? [],
    [campaignSnapshot?.characters]
  );

  const linkedChar = useMemo<NarrativeCharacter | null>(
    () => findLinkedCharacter(commander, characters),
    [commander, characters]
  );

  const expressions = useMemo<NarrativeExpression[]>(
    () => (Array.isArray(linkedChar?.expressions) ? linkedChar.expressions : []),
    [linkedChar]
  );

  const frameStyle = linkedChar?.frameStyle || 'corsair';

  const commanderBarks = useMemo<TelemetryBark[]>(() => {
    if (!commander || !campaignSnapshot) return [];
    return campaignSnapshot.barks.filter((b) => b.commanderId === commander.commanderId);
  }, [commander, campaignSnapshot]);

  const countByTrigger = useMemo(() => {
    const map: Record<string, number> = {};
    for (const bk of commanderBarks) {
      map[bk.triggerKey] = (map[bk.triggerKey] || 0) + 1;
    }
    return map;
  }, [commanderBarks]);

  const filteredBarks = useMemo(() => {
    return commanderBarks
      .filter((b) => b.triggerKey === selectedTrigger)
      .sort((a, b) => b.priority - a.priority || a.id - b.id);
  }, [commanderBarks, selectedTrigger]);

  const uploadTags = useMemo(() => {
    const tags: string[] = ['commander'];
    if (linkedChar?.slug) {
      tags.push(linkedChar.slug);
    } else if (commander?.name) {
      const slug = commander.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      if (slug) tags.push(slug);
    }
    if (frameStyle) tags.push(frameStyle);
    return tags;
  }, [commander?.name, linkedChar?.slug, frameStyle]);

  const expressionTagSuggestions = useMemo(() => {
    const set = new Set<string>(['neutral', 'alert', 'smirk', 'damaged', 'victory']);
    for (const ex of expressions) {
      if (ex.expressionTag) set.add(ex.expressionTag);
    }
    return Array.from(set);
  }, [expressions]);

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

  const loadExpressionIntoEditor = useCallback((ex: NarrativeExpression | null) => {
    if (!ex) {
      setExprTag('neutral');
      setExprPath('');
      setStageFraming(defaultSpriteFraming(false));
      setCommsFraming(defaultSpriteFraming(false));
      return;
    }
    setExprTag(ex.expressionTag);
    setExprPath(ex.spritePath);
    const cfg = (ex.framingJson || {}) as ExpressionFramingConfig;
    setStageFraming(mergeSpriteFraming(defaultSpriteFraming(false), cfg.stage));
    setCommsFraming(mergeSpriteFraming(defaultSpriteFraming(false), cfg.comms));
  }, []);

  const loadPortraitRegistry = useCallback(async () => {
    try {
      const portraits = await adminListNarrativeAssets('portrait');
      setPortraitAssets(portraits);
    } catch {
      // non-fatal if narrative_assets table is unavailable
    }
  }, []);

  useEffect(() => {
    void loadPortraitRegistry();
  }, [loadPortraitRegistry]);

  // Reset editor drafts when switching selected commander (or when initial campaign snapshot finishes loading)
  const lastHydratedKeyRef = useRef<string>('');
  useEffect(() => {
    const key = `${commander?.commanderId ?? 0}:${campaignSnapshot ? 'ready' : 'loading'}`;
    if (lastHydratedKeyRef.current === key) return;
    lastHydratedKeyRef.current = key;

    const firstExpr = linkedChar?.expressions?.[0] || null;
    loadExpressionIntoEditor(firstExpr);
    setEditingBark(null);
    setBrokenImgByKey({});
    setImgRetryByKey({});
    setMsg(null);
    setErr(null);
  }, [commander?.commanderId, campaignSnapshot, linkedChar, loadExpressionIntoEditor]);

  useEffect(() => {
    setBrokenImgByKey({});
  }, [characters]);

  const ensureLinkedCharacterId = useCallback(async (): Promise<number> => {
    if (linkedChar) return linkedChar.id;
    if (!commander) {
      throw new Error('Save the AI Commander first before adding expressions.');
    }
    const cleanName = commander.name.trim();
    const slug = cleanName.toLowerCase().replace(/\s+/g, '_');
    const displayName = commander.rankAbbr ? `${commander.rankAbbr}. ${cleanName}` : cleanName;
    const res = await adminSaveCharacter({
      slug,
      name: displayName,
      factionId: commander.nationId && commander.nationId > 0 ? commander.nationId : null,
      frameStyle: 'corsair',
      voiceProfile: 'standard_radio',
      portraitBasePath: commander.portraitPath?.trim() || '',
    });
    onCampaignSnapshotUpdated(res.snapshot);
    return res.id;
  }, [commander, linkedChar, onCampaignSnapshotUpdated]);

  const saveExpressionRecord = async (opts: {
    tag: string;
    spritePath: string;
    stage: SpriteFraming;
    comms: SpriteFraming;
    successMessage?: string;
  }) => {
    if (!commander) return;
    const cleanTag = opts.tag.trim().toLowerCase() || 'neutral';
    const cleanPath = opts.spritePath.trim();
    if (!cleanPath) return;

    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const characterId = await ensureLinkedCharacterId();
      const res = await adminSaveExpression({
        characterId,
        expressionTag: cleanTag,
        spritePath: cleanPath,
        framingJson: {
          stage: {
            scale: Number(opts.stage.scale.toFixed(2)),
            offsetX: Math.round(opts.stage.offsetX),
            offsetY: Math.round(opts.stage.offsetY),
            flipX: Boolean(opts.stage.flipX),
          },
          comms: {
            scale: Number(opts.comms.scale.toFixed(2)),
            offsetX: Math.round(opts.comms.offsetX),
            offsetY: Math.round(opts.comms.offsetY),
            flipX: Boolean(opts.comms.flipX),
          },
        },
      });
      onCampaignSnapshotUpdated(res.snapshot);
      setExprTag(cleanTag);
      setExprPath(cleanPath);
      setMsg(
        opts.successMessage ||
          `Saved expression "${cleanTag}" with Stage & Comms-HUD framing.`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save expression');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveExpression = async () => {
    await saveExpressionRecord({
      tag: exprTag,
      spritePath: exprPath,
      stage: stageFraming,
      comms: commsFraming,
    });
  };

  const handleDeleteExpression = async (ex: NarrativeExpression) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await adminDeleteExpression(ex.id);
      onCampaignSnapshotUpdated(res.snapshot);
      const updatedChar = findLinkedCharacter(commander, res.snapshot.characters);
      const remaining = Array.isArray(updatedChar?.expressions) ? updatedChar.expressions : [];
      if (ex.expressionTag.toLowerCase().trim() === exprTag.toLowerCase().trim()) {
        loadExpressionIntoEditor(remaining[0] || null);
      }
      setMsg(`Deleted expression "${ex.expressionTag}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete expression');
    } finally {
      setBusy(false);
    }
  };

  const activeFraming = framingTab === 'comms' ? commsFraming : stageFraming;
  const setActiveFraming = (patch: Partial<SpriteFraming>) => {
    if (framingTab === 'comms') {
      setCommsFraming((prev) => ({ ...prev, ...patch }));
    } else {
      setStageFraming((prev) => ({ ...prev, ...patch }));
    }
  };

  const triggerLiveHudTest = (bk: TelemetryBark) => {
    const wantTag = (bk.expressionTag || 'neutral').toLowerCase().trim();
    const matchedExpr =
      expressions.find((e) => e.expressionTag.toLowerCase().trim() === wantTag) ||
      expressions.find((e) => e.expressionTag.toLowerCase().trim() === 'neutral') ||
      expressions[0];
    const framingJson =
      matchedExpr?.framingJson && Object.keys(matchedExpr.framingJson).length > 0
        ? JSON.stringify(matchedExpr.framingJson)
        : commander?.portraitFraming && Object.keys(commander.portraitFraming).length > 0
        ? JSON.stringify(commander.portraitFraming)
        : '';
    const portraitPath =
      resolvePortraitPath(linkedChar, bk.expressionTag) || commander?.portraitPath || '';
    const fallbackName = commander
      ? `${commander.rankAbbr ? `${commander.rankAbbr}. ` : ''}${commander.name}`
      : 'AI Commander';
    const nextId = testSeq + 1;
    setTestSeq(nextId);
    setTestEvent({
      eventId: nextId,
      triggerKey: bk.triggerKey,
      characterId: linkedChar?.id || 0,
      expressionTag: bk.expressionTag || 'neutral',
      dialogueText: bk.lineText || '(No dialogue text entered yet)',
      audioPath: bk.audioPath || '',
      priority: bk.priority,
      durationMs: Math.max(
        3000,
        Math.min(7000, 2200 + (bk.lineText || '').split(/\s+/).length * 260)
      ),
      characterName: linkedChar?.name || fallbackName,
      frameStyle,
      portraitPath,
      side: 'enemy',
      framingJson,
    });
  };

  const openNewBark = () => {
    if (!commander) return;
    setEditingBark({
      id: 0,
      commanderId: commander.commanderId,
      factionId: null,
      triggerKey: selectedTrigger,
      expressionTag: expressions[0]?.expressionTag || 'alert',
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
    if (!editingBark || !commander) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await adminSaveTelemetryBark({
        ...editingBark,
        id: editingBark.id > 0 ? editingBark.id : undefined,
        commanderId: commander.commanderId,
      });
      onCampaignSnapshotUpdated(res.snapshot);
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
    setMsg(null);
    try {
      const res = await adminDeleteTelemetryBark(id);
      onCampaignSnapshotUpdated(res.snapshot);
      if (editingBark?.id === id) setEditingBark(null);
      setMsg('Deleted telemetry bark.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete telemetry bark');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'h-7 rounded-none px-2 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] font-mono text-[11px] tabular-nums';

  if (!commander) {
    return (
      <div className="sm:col-span-4 pt-3 border-t border-white/[0.08]">
        <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border border-dashed border-white/15 text-[11px] font-mono text-slate-400">
          Click <span className="text-amber-300 font-bold">Save Commander</span> first to configure
          Expression Sprites, Sprite Framing, and Telemetry Trigger Barks for this commander.
        </div>
      </div>
    );
  }

  return (
    <div className="sm:col-span-4 pt-3 border-t border-white/[0.08] flex flex-col gap-3">
      {/* Internal 2-Tab Bar Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={subTab} onValueChange={(v) => setSubTab(v as NarrativeSubTab)}>
          <TabsList className="h-8 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] p-0.5 gap-0.5">
            <TabsTrigger
              value="expressions"
              className="rounded-none px-3 font-display text-[11px] font-bold uppercase tracking-wider text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-active:bg-[var(--spa-emerald)]/20 data-active:text-[var(--spa-emerald)] transition-colors duration-75 ease-linear cursor-pointer gap-1.5"
            >
              <span>Expressions &amp; Framing</span>
              <Badge
                variant="outline"
                className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono bg-black/40 border-white/15 text-emerald-200 tabular-nums"
              >
                {expressions.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="barks"
              className="rounded-none px-3 font-display text-[11px] font-bold uppercase tracking-wider text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-active:bg-[var(--spa-amber)]/20 data-active:text-[var(--spa-amber)] transition-colors duration-75 ease-linear cursor-pointer gap-1.5"
            >
              <span>Telemetry Barks</span>
              <Badge
                variant="outline"
                className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono bg-black/40 border-white/15 text-amber-200 tabular-nums"
              >
                {commanderBarks.length}
              </Badge>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2 text-[10px] font-mono">
          {linkedChar ? (
            <span className="text-slate-400">
              Cast Link: <span className="text-cyan-300">{linkedChar.slug}</span>
            </span>
          ) : (
            <span className="text-slate-500">
              Cast profile auto-links on first expression save
            </span>
          )}
        </div>
      </div>

      {campaignLoading && !campaignSnapshot && (
        <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[11px] font-mono text-slate-400">
          Loading narrative expressions &amp; telemetry barks...
        </div>
      )}

      {campaignError && (
        <div className="p-2.5 rounded-none bg-rose-500/15 border border-rose-400/45 text-rose-200 text-[11px] font-mono">
          {campaignError}
        </div>
      )}

      {err && (
        <div className="p-2.5 rounded-none bg-rose-500/15 border border-rose-400/45 text-rose-200 text-[11px] font-mono">
          {err}
        </div>
      )}
      {msg && (
        <div className="p-2.5 rounded-none bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-[11px] font-mono">
          {msg}
        </div>
      )}

      {/* TAB 1: EXPRESSION SPRITE UPLOADER + SPRITE FRAMING */}
      {subTab === 'expressions' && (
        <div className="flex flex-col gap-3">
          {expressions.length === 0 ? (
            <div className="p-3 rounded-none bg-[#040814]/80 border border-dashed border-white/12 text-[11px] font-mono text-slate-400">
              No expression sprites assigned yet. Click or drop an image onto either preview frame
              below (or click <span className="text-cyan-300 font-bold">Portrait</span>) to assign
              one to <span className="text-emerald-300 font-bold">{exprTag || 'neutral'}</span>.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {expressions.map((ex) => {
                const isEditing =
                  ex.expressionTag.toLowerCase().trim() === exprTag.toLowerCase().trim();
                const thumbFraming = mergeSpriteFraming(
                  defaultSpriteFraming(false),
                  ex.framingJson?.stage
                );
                const framed = hasCustomFraming(ex.framingJson);
                const exprKey = `cmd-expr-${ex.id}`;
                const exprBaseUrl = resolveNarrativeMediaUrl(ex.spritePath);
                const exprSrc = withMediaRetryParam(exprBaseUrl, imgRetryByKey[exprKey] || 0);
                const exprBrokenUrl = brokenImgByKey[exprKey];

                return (
                  <div
                    key={ex.id}
                    onClick={() => loadExpressionIntoEditor(ex)}
                    className={cn(
                      'rounded-none border p-2 flex flex-col gap-1.5 cursor-pointer transition-colors',
                      isEditing
                        ? 'bg-[var(--spa-emerald)]/12 border-[var(--spa-emerald)]/75'
                        : exprBrokenUrl
                        ? 'bg-[var(--spa-surface-well)] border-[var(--spa-danger)]/55'
                        : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <div className="relative aspect-[5/6] rounded-none overflow-hidden bg-black/40 border border-white/5">
                      {ex.spritePath && exprBrokenUrl ? (
                        <div className="w-full h-full bg-rose-950/35 p-2 flex flex-col items-center justify-center text-center gap-1">
                          <ImageOff className="size-4 text-rose-300 shrink-0" />
                          <span className="font-mono text-[9px] font-bold uppercase text-rose-200">
                            Load Failed
                          </span>
                          <span
                            title={exprBrokenUrl}
                            className="w-full font-mono text-[8px] text-rose-200/80 truncate"
                          >
                            {exprBrokenUrl}
                          </span>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              setBrokenImgByKey((prev) => {
                                const next = { ...prev };
                                delete next[exprKey];
                                return next;
                              });
                              setImgRetryByKey((prev) => ({
                                ...prev,
                                [exprKey]: (prev[exprKey] || 0) + 1,
                              }));
                            }}
                            className="mt-0.5 h-5 px-1.5 bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-100 font-mono text-[9px] uppercase cursor-pointer"
                          >
                            <RefreshCw className="size-2.5" />
                            <span>Retry</span>
                          </Button>
                        </div>
                      ) : ex.spritePath ? (
                        <img
                          src={exprSrc}
                          alt={ex.expressionTag}
                          onError={() =>
                            setBrokenImgByKey((prev) => ({
                              ...prev,
                              [exprKey]: exprBaseUrl || ex.spritePath,
                            }))
                          }
                          style={buildSpriteTransformStyle(thumbFraming)}
                          className="w-full h-full object-cover object-top"
                        />
                      ) : null}
                      {framed && (
                        <Badge
                          variant="outline"
                          className="absolute top-1 left-1 h-4 px-1.5 py-0 bg-black/80 border-cyan-400/50 text-[8px] font-mono font-bold uppercase text-cyan-200"
                        >
                          Framed
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[11px] font-bold text-cyan-200 uppercase truncate">
                        {ex.expressionTag}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="icon-xs"
                                variant="ghost"
                                disabled={busy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  loadExpressionIntoEditor(ex);
                                  setSwapTargetExpr(ex);
                                  setPortraitPickerOpen(true);
                                }}
                                aria-label={`Swap image for ${ex.expressionTag}`}
                                className="size-5 text-cyan-300 hover:text-cyan-100 hover:bg-cyan-500/20 cursor-pointer"
                              />
                            }
                          >
                            <ImageIcon className="size-3" />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Swap Portrait Image
                          </TooltipContent>
                        </Tooltip>

                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="icon-xs"
                                variant="ghost"
                                disabled={busy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteExpression(ex);
                                }}
                                aria-label={`Delete expression ${ex.expressionTag}`}
                                className="size-5 text-rose-300 hover:text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                              />
                            }
                          >
                            <Trash2 className="size-3" />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Delete Expression
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Expression Tag + Path Controls */}
          <div className="pt-2 border-t border-[var(--spa-border-dim)] grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-3 flex flex-col gap-1">
              <Label className="text-[9px] font-mono uppercase text-slate-400">
                Expression Tag
              </Label>
              <Input
                list={exprListId}
                value={exprTag}
                onChange={(e) => setExprTag(e.target.value)}
                placeholder="neutral / alert / smirk"
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-5 flex flex-col gap-1">
              <Label className="text-[9px] font-mono uppercase text-slate-400">Sprite Path</Label>
              <Input
                list={portraitDatalistId}
                value={exprPath}
                onChange={(e) => setExprPath(e.target.value)}
                placeholder="/assets/narrative/portraits/..."
                className={inputCls}
              />
              <datalist id={portraitDatalistId}>
                {portraitAssets.map((p) => (
                  <option key={p.id} value={p.filePath}>
                    {p.label}
                  </option>
                ))}
              </datalist>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSwapTargetExpr(null);
                setPortraitPickerOpen(true);
              }}
              className="sm:col-span-2 h-7 rounded-none bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-200 font-display text-[10px] font-bold uppercase cursor-pointer"
            >
              <ImageIcon className="size-3" />
              <span>Portrait</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy || !exprTag.trim() || !exprPath.trim()}
              onClick={handleSaveExpression}
              className="sm:col-span-2 h-7 rounded-none bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-[11px] font-bold uppercase cursor-pointer"
            >
              <Save className="size-3" />
              <span>Save Expr</span>
            </Button>
          </div>

          {/* Interactive Per-Sprite Framing Editor (Comms-HUD Crop + Full-Stage Default) */}
          <div className="rounded-none border border-[var(--spa-cyan)]/35 bg-[var(--spa-surface-well)] p-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
              <div>
                <div className="font-display text-xs font-bold uppercase tracking-wider text-cyan-200">
                  Sprite Framing · &quot;{exprTag || 'neutral'}&quot;
                </div>
                <div className="text-[10px] font-mono text-slate-400">
                  Click or drop an image directly onto either frame to upload/replace the sprite for
                  &quot;{exprTag || 'neutral'}&quot;.
                </div>
              </div>
              <Tabs
                value={framingTab}
                onValueChange={(v) => setFramingTab(v as 'comms' | 'stage')}
              >
                <TabsList className="h-7 rounded-none bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] p-0.5 gap-0.5">
                  <TabsTrigger
                    value="comms"
                    className="rounded-none px-2.5 font-mono text-[10px] uppercase text-slate-300 data-active:bg-emerald-400 data-active:text-slate-950 font-bold cursor-pointer"
                  >
                    Comms-HUD Crop
                  </TabsTrigger>
                  <TabsTrigger
                    value="stage"
                    className="rounded-none px-2.5 font-mono text-[10px] uppercase text-slate-300 data-active:bg-cyan-400 data-active:text-slate-950 font-bold cursor-pointer"
                  >
                    Full-Stage Default
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              {/* Live Side-by-Side Interactive Upload/Framing Previews */}
              <div className="md:col-span-5 flex flex-col gap-2">
                <div className="flex items-end justify-center gap-3 p-2.5 rounded-none bg-black/45 border border-white/10">
                  {/* Comms-HUD Corner Window Mockup */}
                  <div
                    className={cn(
                      'flex flex-col items-center gap-1 p-1.5 rounded-none border transition-colors',
                      framingTab === 'comms'
                        ? 'border-emerald-400/80 bg-emerald-500/10'
                        : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                    )}
                  >
                    <PortraitUploadFrame
                      imagePath={exprPath}
                      framing={commsFraming}
                      alt={`Comms-HUD ${exprTag || 'neutral'} sprite`}
                      tags={uploadTags}
                      emptyLabel="HUD"
                      compact
                      disabled={busy}
                      className="w-16 h-20"
                      borderClassName={getFactionTheme(frameStyle).borderClass}
                      onUploaded={(asset) => {
                        const targetTag = exprTag.trim().toLowerCase() || 'neutral';
                        setExprTag(targetTag);
                        setExprPath(asset.filePath);
                        void saveExpressionRecord({
                          tag: targetTag,
                          spritePath: asset.filePath,
                          stage: stageFraming,
                          comms: commsFraming,
                          successMessage: `Uploaded & saved portrait "${asset.label}" for expression "${targetTag}".`,
                        });
                        void loadPortraitRegistry();
                        onMediaRefresh();
                      }}
                      onError={(uploadErr) => setErr(uploadErr)}
                    />
                    <button
                      type="button"
                      onClick={() => setFramingTab('comms')}
                      className="text-[9px] font-mono uppercase text-emerald-200 hover:text-emerald-100 cursor-pointer"
                    >
                      Comms-HUD
                    </button>
                  </div>

                  {/* Full-Stage Cutscene Frame Mockup */}
                  <div
                    className={cn(
                      'flex flex-col items-center gap-1 p-1.5 rounded-none border transition-colors',
                      framingTab === 'stage'
                        ? 'border-cyan-400/80 bg-cyan-500/10'
                        : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                    )}
                  >
                    <PortraitUploadFrame
                      imagePath={exprPath}
                      framing={stageFraming}
                      alt={`Full-Stage ${exprTag || 'neutral'} sprite`}
                      tags={uploadTags}
                      emptyLabel="Upload Sprite"
                      emptySublabel="Click or Drop"
                      disabled={busy}
                      className="w-28 h-36"
                      borderClassName={getFactionTheme(frameStyle).borderClass}
                      onUploaded={(asset) => {
                        const targetTag = exprTag.trim().toLowerCase() || 'neutral';
                        setExprTag(targetTag);
                        setExprPath(asset.filePath);
                        void saveExpressionRecord({
                          tag: targetTag,
                          spritePath: asset.filePath,
                          stage: stageFraming,
                          comms: commsFraming,
                          successMessage: `Uploaded & saved portrait "${asset.label}" for expression "${targetTag}".`,
                        });
                        void loadPortraitRegistry();
                        onMediaRefresh();
                      }}
                      onError={(uploadErr) => setErr(uploadErr)}
                    />
                    <button
                      type="button"
                      onClick={() => setFramingTab('stage')}
                      className="text-[9px] font-mono uppercase text-cyan-200 hover:text-cyan-100 cursor-pointer"
                    >
                      Full-Stage
                    </button>
                  </div>
                </div>
              </div>

              {/* Sliders + Presets */}
              <div className="md:col-span-7 flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[10px] font-mono text-slate-300">
                    <span>Scale (Zoom)</span>
                    <span className="text-cyan-300 tabular-nums">
                      {activeFraming.scale.toFixed(2)}x
                    </span>
                  </div>
                  <Slider
                    min={50}
                    max={300}
                    step={5}
                    value={[Math.round(activeFraming.scale * 100)]}
                    onValueChange={(val) => {
                      const n = Array.isArray(val) ? val[0] : val;
                      setActiveFraming({ scale: n / 100 });
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-mono text-slate-300">
                      <span>X Offset</span>
                      <span className="text-cyan-300 tabular-nums">
                        {Math.round(activeFraming.offsetX)}%
                      </span>
                    </div>
                    <Slider
                      min={-100}
                      max={100}
                      step={1}
                      value={[Math.round(activeFraming.offsetX)]}
                      onValueChange={(val) => {
                        const n = Array.isArray(val) ? val[0] : val;
                        setActiveFraming({ offsetX: n });
                      }}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-mono text-slate-300">
                      <span>Y Offset</span>
                      <span className="text-cyan-300 tabular-nums">
                        {Math.round(activeFraming.offsetY)}%
                      </span>
                    </div>
                    <Slider
                      min={-100}
                      max={100}
                      step={1}
                      value={[Math.round(activeFraming.offsetY)]}
                      onValueChange={(val) => {
                        const n = Array.isArray(val) ? val[0] : val;
                        setActiveFraming({ offsetY: n });
                      }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setActiveFraming({ flipX: !activeFraming.flipX })}
                    className={cn(
                      'font-mono text-[10px] font-bold uppercase cursor-pointer',
                      activeFraming.flipX
                        ? 'bg-amber-400/20 border-amber-400/65 text-amber-200 hover:bg-amber-400/30'
                        : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                    )}
                  >
                    <FlipHorizontal2 className="size-3" />
                    <span>Flip {activeFraming.flipX ? 'ON' : 'OFF'}</span>
                  </Button>

                  {framingTab === 'comms' ? (
                    <>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          setActiveFraming({ scale: 1.9, offsetX: 0, offsetY: 34 })
                        }
                        className="bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-200 font-mono text-[10px] cursor-pointer"
                      >
                        Full-Body → Headshot
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          setActiveFraming({ scale: 1.35, offsetX: 0, offsetY: 16 })
                        }
                        className="bg-white/5 hover:bg-white/10 border-white/15 text-slate-200 font-mono text-[10px] cursor-pointer"
                      >
                        Chest Bust
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          setActiveFraming({ scale: 1.15, offsetX: 0, offsetY: 8 })
                        }
                        className="bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/40 text-cyan-200 font-mono text-[10px] cursor-pointer"
                      >
                        3/4 Standing
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          setActiveFraming({ scale: 1.45, offsetX: 0, offsetY: 22 })
                        }
                        className="bg-white/5 hover:bg-white/10 border-white/15 text-slate-200 font-mono text-[10px] cursor-pointer"
                      >
                        Dramatic Close-Up
                      </Button>
                    </>
                  )}

                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setActiveFraming(defaultSpriteFraming(false))}
                    className="bg-white/5 hover:bg-white/10 border-white/15 text-slate-400 font-mono text-[10px] cursor-pointer"
                  >
                    <RotateCcw className="size-3" />
                    <span>Reset</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TELEMETRY TRIGGER BARK MATRIX (SCOPED TO SELECTED COMMANDER) */}
      {subTab === 'barks' && (
        <div className="flex flex-col gap-3">
          {/* Semantic Trigger Matrix Selector Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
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
                    'p-2.5 rounded-none border text-left transition-colors duration-75 ease-linear cursor-pointer',
                    active
                      ? 'bg-[var(--spa-amber)]/14 border-[var(--spa-amber)]/75 shadow-[0_0_16px_rgba(245,158,11,0.12)]'
                      : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] hover:bg-[var(--spa-surface-smoked-hover)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[11px] font-bold uppercase tracking-wider text-white">
                      {t.label}
                    </span>
                    <Badge
                      variant="outline"
                      className="h-4 px-1.5 py-0 text-[9px] font-mono bg-black/40 border-white/12 text-cyan-300 tabular-nums"
                    >
                      {countByTrigger[t.key] || 0} barks
                    </Badge>
                  </div>
                  <div className="text-[9px] font-mono text-amber-300/80 mt-0.5">{t.key}</div>
                  <p className="text-[10px] text-slate-400 mt-1 leading-snug">{t.description}</p>
                </button>
              );
            })}
          </div>

          {/* Bark Pool Header + List */}
          <div className="rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] p-3 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
              <div className="flex items-center gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Bark Pool: {selectedTrigger}
                </span>
                <Badge
                  variant="outline"
                  className="h-4 px-1.5 py-0 text-[9px] font-mono bg-amber-500/15 border-amber-400/40 text-amber-200 uppercase"
                >
                  {commander.rankAbbr ? `${commander.rankAbbr}. ` : ''}
                  {commander.name}
                </Badge>
              </div>
              <Button
                type="button"
                size="xs"
                onClick={openNewBark}
                className="h-7 rounded-none px-2.5 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-[11px] font-extrabold uppercase tracking-wider cursor-pointer"
              >
                <Plus className="size-3" />
                <span>Add Bark</span>
              </Button>
            </div>

            {/* Inline Bark Editor */}
            {editingBark && (
              <div className="p-3 rounded-none bg-[var(--spa-surface-smoked-hover)] border-2 border-[var(--spa-cyan)]/55 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                    {editingBark.id > 0
                      ? `Editing Bark #${editingBark.id}`
                      : 'Create New Telemetry Bark'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => triggerLiveHudTest(editingBark)}
                      className="rounded-none bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200 font-mono text-[10px] font-bold uppercase cursor-pointer"
                    >
                      <Radio className="size-3" />
                      <span>Test Comms-HUD</span>
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      disabled={busy || !editingBark.lineText.trim()}
                      onClick={handleSaveBark}
                      className="rounded-none px-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-[11px] font-extrabold uppercase cursor-pointer"
                    >
                      <Save className="size-3" />
                      <span>Save Bark</span>
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setEditingBark(null)}
                      className="rounded-none bg-white/10 border-white/15 font-mono text-[10px] text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div className="sm:col-span-2 flex flex-col gap-1">
                    <Label className="text-[9px] font-mono uppercase text-slate-400">
                      Faction Override
                    </Label>
                    <TacticalSelect accent="amber"
                      value={
                        editingBark.factionId ? String(editingBark.factionId) : NO_FACTION_SENTINEL
                      }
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
                    <Label className="text-[9px] font-mono uppercase text-slate-400">
                      Expression
                    </Label>
                    <Input
                      list={exprListId}
                      value={editingBark.expressionTag}
                      onChange={(e) =>
                        setEditingBark({ ...editingBark, expressionTag: e.target.value })
                      }
                      className={inputCls}
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label className="text-[9px] font-mono uppercase text-slate-400">Priority</Label>
                    <Input
                      type="number"
                      value={editingBark.priority}
                      onChange={(e) =>
                        setEditingBark({ ...editingBark, priority: Number(e.target.value) || 0 })
                      }
                      className={inputCls}
                    />
                  </div>
                </div>

                <Textarea
                  rows={2}
                  value={editingBark.lineText}
                  onChange={(e) => setEditingBark({ ...editingBark, lineText: e.target.value })}
                  placeholder="Mid-battle radio line..."
                  className="min-h-0 rounded-none p-2 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs text-[var(--spa-text-primary)]"
                />

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                  <div className="sm:col-span-2 flex flex-col gap-1">
                    <Label className="text-[9px] font-mono uppercase text-slate-400">
                      Voice Audio (.ogg / .opus / .wav / .mp3)
                    </Label>
                    <div className="flex items-center gap-1.5">
                      <Input
                        list={barkAudioDatalistId}
                        value={editingBark.audioPath}
                        onChange={(e) =>
                          setEditingBark({ ...editingBark, audioPath: e.target.value })
                        }
                        placeholder="/assets/narrative/voice/bark.ogg"
                        className={cn(inputCls, 'flex-1 min-w-0')}
                      />
                      {editingBark.audioPath && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="icon-xs"
                                variant="outline"
                                onClick={() =>
                                  narrativeAudio.playVoiceLine({
                                    audioPath: editingBark.audioPath,
                                    dialogueText: editingBark.lineText,
                                    radioFilter: true,
                                  })
                                }
                                aria-label="Audition bark clip"
                                className="h-7 w-7 rounded-none bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200 cursor-pointer shrink-0"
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
                        size="xs"
                        variant="outline"
                        onClick={() => setBarkAudioPickerOpen(true)}
                        className="h-7 rounded-none px-2 bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/50 text-purple-200 font-mono text-[10px] font-bold uppercase cursor-pointer shrink-0"
                      >
                        <Volume2 className="size-3" />
                        <span>Audio</span>
                      </Button>
                    </div>
                    <datalist id={barkAudioDatalistId}>
                      {media.audioFiles.map((f) => (
                        <option key={f} value={f} />
                      ))}
                    </datalist>
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label className="text-[9px] font-mono uppercase text-slate-400">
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
                      className={inputCls}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 h-7 px-2.5 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
                    <Label
                      htmlFor={oncePerMatchId}
                      className="text-[10px] font-mono text-slate-200 cursor-pointer"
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

            {/* Existing Bark Rows */}
            <div className="flex flex-col gap-2">
              {filteredBarks.map((bk) => (
                <div
                  key={bk.id}
                  className="p-2.5 rounded-none bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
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
                        className="rounded-none bg-purple-500/18 hover:bg-purple-500/28 border-purple-400/45 text-purple-200 font-mono text-[10px] cursor-pointer"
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
                      className="rounded-none bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-200 font-mono text-[10px] font-bold uppercase cursor-pointer"
                    >
                      <Radio className="size-3" />
                      <span>Live Test</span>
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setEditingBark({ ...bk })}
                      className="rounded-none bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/40 text-cyan-200 font-mono text-[10px] uppercase cursor-pointer"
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
                            onClick={() => void handleDeleteBark(bk.id)}
                            aria-label={`Delete bark ${bk.id}`}
                            className="rounded-none bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/35 text-rose-300 cursor-pointer"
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
              ))}

              {filteredBarks.length === 0 && (
                <div className="py-6 text-center text-[11px] font-mono text-slate-500">
                  No barks mapped for {selectedTrigger} on this commander. Click &quot;+ Add
                  Bark&quot; above.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Live non-blocking Comms-HUD Preview */}
      <CommsHudOverlay incomingEvent={testEvent} bottomOffsetPx={20} />

      {/* Expression Portrait Picker */}
      <MediaPickerModal
        open={portraitPickerOpen}
        initialCategory="portrait"
        title={
          swapTargetExpr
            ? `Swap Portrait for "${swapTargetExpr.expressionTag}"`
            : 'Choose Expression Portrait Sprite'
        }
        currentValue={swapTargetExpr?.spritePath || exprPath}
        onSelect={(asset) => {
          const targetTag =
            (swapTargetExpr?.expressionTag || exprTag).trim().toLowerCase() || 'neutral';
          const cfg = (swapTargetExpr?.framingJson || {}) as ExpressionFramingConfig;
          const nextStage = swapTargetExpr
            ? mergeSpriteFraming(defaultSpriteFraming(false), cfg.stage)
            : stageFraming;
          const nextComms = swapTargetExpr
            ? mergeSpriteFraming(defaultSpriteFraming(false), cfg.comms)
            : commsFraming;
          setExprTag(targetTag);
          setExprPath(asset.filePath);
          setStageFraming(nextStage);
          setCommsFraming(nextComms);
          void saveExpressionRecord({
            tag: targetTag,
            spritePath: asset.filePath,
            stage: nextStage,
            comms: nextComms,
            successMessage: `Assigned "${asset.label}" to expression "${targetTag}".`,
          });
          setSwapTargetExpr(null);
          void loadPortraitRegistry();
        }}
        onClose={() => {
          setSwapTargetExpr(null);
          setPortraitPickerOpen(false);
        }}
      />

      {/* Bark Voice Clip Picker */}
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

      <datalist id={exprListId}>
        {expressionTagSuggestions.map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
    </div>
  );
};
