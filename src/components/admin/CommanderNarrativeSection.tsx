// src/components/admin/CommanderNarrativeSection.tsx
// Broadcast Deck Expression Sprite Uploader, Sprite Framing Editor, and Telemetry Trigger Bark Matrix
// for Fleet Commander narrative assets (expressions, framing, and telemetry barks).
// Zero <datalist> leaks (all TacticalCombobox), h-7 aligned controls, TacticalAudioStrip, InlineConfirmArm.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlipHorizontal2,
  Image as ImageIcon,
  ImageOff,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Volume2,
} from 'lucide-react';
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
import { Textarea } from '@/components/ui/textarea';
import { CommsHudOverlay } from '../campaign/CommsHudOverlay';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  getFactionTheme,
  mergeSpriteFraming,
  resolvePortraitPath,
} from '../campaign/factionStyles';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import {
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  TacticalAudioStrip,
  TacticalCombobox,
  type TacticalComboboxOption,
  TacticalField,
  TacticalMediaSlot,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSliderField,
  TacticalSwitchRow,
} from './ui';

export interface CommanderNarrativeSectionProps {
  commander: SPAAICommander | null;
  campaignSnapshot: CampaignAdminSnapshot | null;
  campaignLoading: boolean;
  campaignError: string | null;
  media: StudioMediaListing;
  nations: LoreNation[];
  /** When controlled by the parent 5-tab Dossier bar, renders only the active section with zero nested tabs */
  activeMode?: 'expressions' | 'barks';
  onCampaignSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh: () => void;
}

type NarrativeSubTab = 'expressions' | 'barks';

const NO_FACTION_SENTINEL = '__no_faction__';

const FRAMING_VIEWPORT_OPTIONS = [
  { value: 'comms', label: 'Comms-HUD Crop' },
  { value: 'stage', label: 'Full-Stage Default' },
] as const;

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
  activeMode,
  onCampaignSnapshotUpdated,
  onMediaRefresh,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<NarrativeSubTab>('expressions');
  const subTab: NarrativeSubTab = activeMode ?? internalSubTab;

  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Expression & Framing state
  const [exprTag, setExprTag] = useState<string>('neutral');
  const [exprPath, setExprPath] = useState<string>('');
  const [stageFraming, setStageFraming] = useState<SpriteFraming>(() => defaultSpriteFraming(false));
  const [commsFraming, setCommsFraming] = useState<SpriteFraming>(() => defaultSpriteFraming(false));
  const [framingTab, setFramingTab] = useState<'comms' | 'stage'>('comms');
  const [portraitAssets, setPortraitAssets] = useState<NarrativeAsset[]>([]);
  const [brokenImgByKey, setBrokenImgByKey] = useState<Record<string, string>>({});
  const [imgRetryByKey, setImgRetryByKey] = useState<Record<string, number>>({});

  // Telemetry Bark Matrix state
  const [selectedTrigger, setSelectedTrigger] = useState<string>(SEMANTIC_TRIGGER_META[0].key);
  const [editingBark, setEditingBark] = useState<TelemetryBark | null>(null);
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

  const expressionTagOptions = useMemo<TacticalComboboxOption[]>(() => {
    const set = new Set<string>(['neutral', 'alert', 'smirk', 'damaged', 'victory']);
    for (const ex of expressions) {
      if (ex.expressionTag) set.add(ex.expressionTag);
    }
    return Array.from(set).map((tag) => {
      const hasSprite = expressions.some(
        (e) => e.expressionTag.toLowerCase() === tag.toLowerCase()
      );
      return {
        value: tag,
        label: tag.toUpperCase(),
        group: hasSprite ? 'ASSIGNED EXPRESSIONS' : 'STANDARD TAGS',
        badge: hasSprite ? 'MAPPED' : undefined,
        dotColor: hasSprite ? '#00ff88' : '#7b8799',
      };
    });
  }, [expressions]);

  const portraitComboboxOptions = useMemo<TacticalComboboxOption[]>(() => {
    const opts: TacticalComboboxOption[] = portraitAssets.map((p) => ({
      value: p.filePath,
      label: p.label || p.filePath.split('/').pop() || p.filePath,
      group: 'PORTRAIT LIBRARY',
      meta: p.filePath,
      thumbnailPath: p.filePath,
    }));
    for (const p of media.portraits) {
      if (!opts.some((o) => o.value === p)) {
        opts.push({
          value: p,
          label: p.split('/').pop() || p,
          group: 'STUDIO PORTRAITS',
          meta: p,
          thumbnailPath: p,
        });
      }
    }
    return opts;
  }, [portraitAssets, media.portraits]);

  const barkAudioComboboxOptions = useMemo<TacticalComboboxOption[]>(() => {
    return media.audioFiles.map((file) => ({
      value: file,
      label: file.split('/').pop() || file,
      group: 'VOICE CLIPS',
      meta: file,
      audioPath: file,
      dotColor: '#00e5ff',
    }));
  }, [media.audioFiles]);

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

  // Reset editor drafts when switching selected commander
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

  if (!commander) {
    return (
      <div className="p-4 rounded-none bg-[var(--spa-surface-well)] border-2 border-dashed border-[var(--spa-border-dim)] text-xs font-mono text-[var(--spa-text-secondary)]">
        Click <span className="text-[var(--spa-amber-hot)] font-bold">COMMIT COMMANDER</span> first
        to configure Expression Sprites, Sprite Framing, and Telemetry Trigger Barks for this
        commander.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Standalone Header (only shows switcher when not controlled by parent 5-tab bar) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b-2 border-[var(--spa-border-dim)]">
        {!activeMode ? (
          <TacticalSegmentedControl
            value={subTab}
            onValueChange={(v) => setInternalSubTab(v as NarrativeSubTab)}
            options={[
              { value: 'expressions', label: `Expressions (${expressions.length})` },
              { value: 'barks', label: `Telemetry Barks (${commanderBarks.length})` },
            ]}
            accent="emerald"
            size="sm"
            ariaLabel="Commander Narrative View"
          />
        ) : (
          <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
            {subTab === 'expressions'
              ? `Expression Sprites & Framing (${expressions.length})`
              : `Telemetry Trigger Bark Matrix (${commanderBarks.length})`}
          </span>
        )}

        <div className="flex items-center gap-2 font-mono text-[10px]">
          {linkedChar ? (
            <span className="text-[var(--spa-text-secondary)]">
              CAST LINK: <span className="text-[var(--spa-cyan)] font-bold">{linkedChar.slug}</span>
            </span>
          ) : (
            <span className="text-[var(--spa-text-muted)]">
              Cast profile auto-links on first expression save
            </span>
          )}
        </div>
      </div>

      {campaignLoading && !campaignSnapshot && (
        <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] text-[11px] font-mono text-[var(--spa-text-secondary)]">
          Loading narrative expressions &amp; telemetry barks...
        </div>
      )}

      {(campaignError || err) && (
        <div className="p-2.5 rounded-none bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] text-[var(--spa-danger)] text-[11px] font-mono">
          {err || campaignError}
        </div>
      )}
      {msg && (
        <div className="p-2.5 rounded-none bg-[var(--spa-emerald-dim)] border-2 border-[var(--spa-emerald)] text-[var(--spa-emerald)] text-[11px] font-mono">
          {msg}
        </div>
      )}

      {/* MODE 1: EXPRESSION SPRITE UPLOADER + SPRITE FRAMING */}
      {subTab === 'expressions' && (
        <div className="flex flex-col gap-3.5">
          {expressions.length === 0 ? (
            <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-dashed border-[var(--spa-border-dim)] text-[11px] font-mono text-[var(--spa-text-secondary)]">
              No expression sprites assigned yet. Click or drop an image onto either preview frame
              below (or click <span className="text-[var(--spa-cyan)] font-bold">Portrait</span>) to
              assign one to{' '}
              <span className="text-[var(--spa-emerald)] font-bold">{exprTag || 'neutral'}</span>.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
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
                      'rounded-none border-2 p-2 flex flex-col gap-1.5 cursor-pointer spa-snap',
                      isEditing
                        ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)]'
                        : exprBrokenUrl
                        ? 'bg-[var(--spa-surface-well)] border-[var(--spa-danger)]'
                        : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <div className="relative aspect-[5/6] rounded-none overflow-hidden bg-[#06070a] border border-[var(--spa-border-dim)]">
                      {ex.spritePath && exprBrokenUrl ? (
                        <div className="w-full h-full bg-[var(--spa-danger-dim)] p-2 flex flex-col items-center justify-center text-center gap-1">
                          <ImageOff className="size-4 text-[var(--spa-danger)] shrink-0" />
                          <span className="font-mono text-[9px] font-bold uppercase text-[var(--spa-danger)]">
                            LOAD FAILED
                          </span>
                          <span
                            title={exprBrokenUrl}
                            className="w-full font-mono text-[8px] text-[var(--spa-text-secondary)] truncate"
                          >
                            {exprBrokenUrl}
                          </span>
                          <DeckButton
                            type="button"
                            size="sm"
                            variant="danger"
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
                          >
                            <RefreshCw className="size-2.5" />
                            <span>Retry</span>
                          </DeckButton>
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
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 bg-[#06070a] border border-[var(--spa-cyan)] text-[8px] font-mono font-bold uppercase text-[var(--spa-cyan)]">
                          FRAMED
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[11px] font-bold text-[var(--spa-cyan)] uppercase truncate">
                        {ex.expressionTag}
                      </span>
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DeckIconButton
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          ariaLabel={`Swap image for ${ex.expressionTag}`}
                          title="Swap Portrait Image"
                          onClick={() => {
                            loadExpressionIntoEditor(ex);
                            const cfg = (ex.framingJson || {}) as ExpressionFramingConfig;
                            const nextStage = mergeSpriteFraming(defaultSpriteFraming(false), cfg.stage);
                            const nextComms = mergeSpriteFraming(defaultSpriteFraming(false), cfg.comms);
                            const targetTag = ex.expressionTag.trim().toLowerCase() || 'neutral';
                            useMediaLibraryStore.getState().open({
                              category: 'portrait',
                              lockCategory: false,
                              mode: 'browse',
                              title: `Swap Portrait for "${ex.expressionTag}"`,
                              currentValue: ex.spritePath,
                              defaultTags: uploadTags,
                              autoSelectOnUpload: true,
                              onSelect: (asset) => {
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
                                void loadPortraitRegistry();
                                onMediaRefresh();
                              },
                            });
                          }}
                        >
                          <ImageIcon className="size-3" />
                        </DeckIconButton>
                        <InlineConfirmArm
                          iconOnly
                          disabled={busy}
                          confirmPrompt="DEL?"
                          ariaLabel={`Delete expression ${ex.expressionTag}`}
                          onConfirm={() => void handleDeleteExpression(ex)}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Expression Tag + Path Controls (Zero <datalist> — TacticalCombobox) */}
          <div className="pt-2 border-t-2 border-[var(--spa-border-dim)] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <TacticalField label="Expression Tag" className="sm:col-span-3">
              <TacticalCombobox
                value={exprTag}
                onChange={(val) => setExprTag(val)}
                options={expressionTagOptions}
                creatable
                createLabelPrefix="TAG"
                allowClear={false}
                size="sm"
                placeholder="neutral / alert / smirk"
                searchPlaceholder="Filter or create tag..."
                ariaLabel="Expression Tag"
              />
            </TacticalField>

            <TacticalField label="Sprite Path" className="sm:col-span-7">
              <TacticalCombobox
                value={exprPath}
                onChange={(val) => setExprPath(val)}
                options={portraitComboboxOptions}
                creatable
                createLabelPrefix="PATH"
                size="sm"
                placeholder="/assets/narrative/portraits/..."
                searchPlaceholder="Search portrait assets or type path..."
                ariaLabel="Expression Sprite Path"
              />
            </TacticalField>

            <div className="sm:col-span-2">
              <DeckButton
                type="button"
                size="sm"
                variant="emerald"
                className="w-full"
                disabled={busy || !exprTag.trim() || !exprPath.trim()}
                onClick={() => void handleSaveExpression()}
              >
                <Save className="size-3" />
                <span>Save Expr</span>
              </DeckButton>
            </div>
          </div>

          {/* Interactive Per-Sprite Framing Editor (Comms-HUD Crop + Full-Stage Default) */}
          <div className="rounded-none border-2 border-[var(--spa-cyan)]/45 bg-[var(--spa-surface-well)] p-3.5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
              <div>
                <div className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                  Sprite Asset &amp; Framing · &quot;{exprTag || 'neutral'}&quot;
                </div>
                <div className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                  Upload, pick from Library, or refine Alpha Cutout below; click either mockup to tune framing.
                </div>
              </div>
              <TacticalSegmentedControl
                value={framingTab}
                onValueChange={(v) => setFramingTab(v)}
                options={FRAMING_VIEWPORT_OPTIONS}
                accent={framingTab === 'comms' ? 'emerald' : 'cyan'}
                size="sm"
                ariaLabel="Sprite Framing Viewport"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
              {/* Unified Media Slot + Live Side-by-Side Framing Mockups */}
              <div className="md:col-span-5 flex flex-col gap-2.5">
                <TacticalMediaSlot
                  variant="portrait"
                  category="portrait"
                  label={`Expression · ${exprTag || 'neutral'}`}
                  value={exprPath}
                  framing={activeFraming}
                  tags={uploadTags}
                  compact
                  disabled={busy}
                  pickerTitle={`Select Portrait for "${exprTag || 'neutral'}"`}
                  borderClassName={getFactionTheme(frameStyle).borderClass}
                  alphaCutout={{
                    enabled: true,
                    defaultMode: 'solid_key',
                    defaultAspect: 'portrait_3_4',
                    maxDim: 1024,
                  }}
                  onChange={(nextPath) => setExprPath(nextPath)}
                  onUploaded={(asset) => {
                    const targetTag = exprTag.trim().toLowerCase() || 'neutral';
                    setExprTag(targetTag);
                    setExprPath(asset.filePath);
                    void saveExpressionRecord({
                      tag: targetTag,
                      spritePath: asset.filePath,
                      stage: stageFraming,
                      comms: commsFraming,
                      successMessage: `Assigned portrait "${asset.label}" for expression "${targetTag}".`,
                    });
                    void loadPortraitRegistry();
                    onMediaRefresh();
                  }}
                  onError={(uploadErr) => setErr(uploadErr)}
                />

                <div className="flex items-end justify-center gap-3 p-2.5 rounded-none bg-[#06070a] border-2 border-[var(--spa-border-dim)]">
                  {/* Comms-HUD Corner Window Mockup */}
                  <button
                    type="button"
                    onClick={() => setFramingTab('comms')}
                    className={cn(
                      'flex flex-col items-center gap-1 p-1.5 rounded-none border-2 spa-snap cursor-pointer',
                      framingTab === 'comms'
                        ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <div
                      className={cn(
                        'w-16 h-20 overflow-hidden bg-slate-950 border flex items-center justify-center',
                        getFactionTheme(frameStyle).borderClass
                      )}
                    >
                      {resolveNarrativeMediaUrl(exprPath) ? (
                        <img
                          src={resolveNarrativeMediaUrl(exprPath)}
                          alt={`Comms-HUD ${exprTag || 'neutral'} sprite`}
                          style={buildSpriteTransformStyle(commsFraming)}
                          className="w-full h-full object-contain pointer-events-none select-none"
                        />
                      ) : (
                        <span className="font-mono text-[9px] uppercase text-[var(--spa-text-muted)]">
                          HUD
                        </span>
                      )}
                    </div>
                    <span className="text-[9px] font-mono font-bold uppercase text-[var(--spa-emerald)]">
                      COMMS-HUD
                    </span>
                  </button>

                  {/* Full-Stage Cutscene Frame Mockup */}
                  <button
                    type="button"
                    onClick={() => setFramingTab('stage')}
                    className={cn(
                      'flex flex-col items-center gap-1 p-1.5 rounded-none border-2 spa-snap cursor-pointer',
                      framingTab === 'stage'
                        ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <div
                      className={cn(
                        'w-24 h-32 overflow-hidden bg-slate-950 border flex items-center justify-center',
                        getFactionTheme(frameStyle).borderClass
                      )}
                    >
                      {resolveNarrativeMediaUrl(exprPath) ? (
                        <img
                          src={resolveNarrativeMediaUrl(exprPath)}
                          alt={`Full-Stage ${exprTag || 'neutral'} sprite`}
                          style={buildSpriteTransformStyle(stageFraming)}
                          className="w-full h-full object-contain pointer-events-none select-none"
                        />
                      ) : (
                        <span className="font-mono text-[9px] uppercase text-[var(--spa-text-muted)]">
                          STAGE
                        </span>
                      )}
                    </div>
                    <span className="text-[9px] font-mono font-bold uppercase text-[var(--spa-cyan)]">
                      FULL-STAGE
                    </span>
                  </button>
                </div>
              </div>

              {/* Broadcast Deck Sliders + Presets */}
              <div className="md:col-span-7 flex flex-col gap-2.5">
                <TacticalSliderField
                  label="Scale (Zoom)"
                  min={50}
                  max={300}
                  step={5}
                  integer
                  unit="%"
                  accent={framingTab === 'comms' ? 'emerald' : 'cyan'}
                  value={Math.round(activeFraming.scale * 100)}
                  onChange={(pct) => setActiveFraming({ scale: pct / 100 })}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <TacticalSliderField
                    label="X Offset"
                    min={-100}
                    max={100}
                    step={1}
                    integer
                    unit="%"
                    accent={framingTab === 'comms' ? 'emerald' : 'cyan'}
                    value={Math.round(activeFraming.offsetX)}
                    onChange={(v) => setActiveFraming({ offsetX: v })}
                  />

                  <TacticalSliderField
                    label="Y Offset"
                    min={-100}
                    max={100}
                    step={1}
                    integer
                    unit="%"
                    accent={framingTab === 'comms' ? 'emerald' : 'cyan'}
                    value={Math.round(activeFraming.offsetY)}
                    onChange={(v) => setActiveFraming({ offsetY: v })}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <DeckButton
                    type="button"
                    size="sm"
                    variant={activeFraming.flipX ? 'amber' : 'secondary'}
                    onClick={() => setActiveFraming({ flipX: !activeFraming.flipX })}
                  >
                    <FlipHorizontal2 className="size-3" />
                    <span>Flip X: {activeFraming.flipX ? 'ON' : 'OFF'}</span>
                  </DeckButton>

                  {framingTab === 'comms' ? (
                    <>
                      <DeckButton
                        type="button"
                        size="sm"
                        variant="emerald"
                        onClick={() => setActiveFraming({ scale: 1.9, offsetX: 0, offsetY: 34 })}
                      >
                        Headshot
                      </DeckButton>
                      <DeckButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setActiveFraming({ scale: 1.35, offsetX: 0, offsetY: 16 })}
                      >
                        Chest Bust
                      </DeckButton>
                    </>
                  ) : (
                    <>
                      <DeckButton
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() => setActiveFraming({ scale: 1.15, offsetX: 0, offsetY: 8 })}
                      >
                        3/4 Standing
                      </DeckButton>
                      <DeckButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setActiveFraming({ scale: 1.45, offsetX: 0, offsetY: 22 })}
                      >
                        Close-Up
                      </DeckButton>
                    </>
                  )}

                  <DeckButton
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setActiveFraming(defaultSpriteFraming(false))}
                  >
                    <RotateCcw className="size-3" />
                    <span>Reset</span>
                  </DeckButton>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: TELEMETRY TRIGGER BARK MATRIX (SCOPED TO SELECTED COMMANDER) */}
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
                    'p-2.5 rounded-none border-2 text-left spa-snap cursor-pointer',
                    active
                      ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)]'
                      : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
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
                  <div className="text-[9px] font-mono text-[var(--spa-amber-hot)] mt-0.5">
                    {t.key}
                  </div>
                  <p className="text-[10px] text-[var(--spa-text-secondary)] mt-1 leading-snug">
                    {t.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Bark Pool Header + List */}
          <div className="rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] p-3.5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
              <div className="flex items-center gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                  Bark Pool: {selectedTrigger}
                </span>
                <span className="px-2 py-0.5 rounded-none border border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] font-mono text-[9px] font-bold uppercase text-[var(--spa-amber-hot)]">
                  {commander.rankAbbr ? `${commander.rankAbbr}. ` : ''}
                  {commander.name}
                </span>
              </div>
              <DeckButton type="button" size="sm" variant="emerald" onClick={openNewBark}>
                <Plus className="size-3" />
                <span>Add Bark</span>
              </DeckButton>
            </div>

            {/* Inline Bark Editor (All h-7 aligned controls) */}
            {editingBark && (
              <div className="p-3.5 rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-cyan)] flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                    {editingBark.id > 0
                      ? `Editing Bark #${editingBark.id}`
                      : 'Create New Telemetry Bark'}
                  </span>
                  <div className="flex items-center gap-1.5">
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

                {/* Row 1: Aligned h-7 controls */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <TacticalField label="Faction Override" className="sm:col-span-5">
                    <TacticalSelect
                      size="sm"
                      accent="amber"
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
                    />
                  </TacticalField>

                  <TacticalField label="Expression" className="sm:col-span-4">
                    <TacticalCombobox
                      value={editingBark.expressionTag}
                      onChange={(val) => setEditingBark({ ...editingBark, expressionTag: val })}
                      options={expressionTagOptions}
                      creatable
                      createLabelPrefix="TAG"
                      allowClear={false}
                      size="sm"
                      placeholder="alert"
                      ariaLabel="Bark Expression Tag"
                    />
                  </TacticalField>

                  <TacticalField label="Priority" className="sm:col-span-3">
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

                <TacticalField label="Dialogue Radio Line">
                  <Textarea
                    rows={2}
                    value={editingBark.lineText}
                    onChange={(e) => setEditingBark({ ...editingBark, lineText: e.target.value })}
                    placeholder="Mid-battle radio line..."
                    className="spa-input-deck min-h-[54px] w-full p-2 font-mono text-xs resize-y"
                  />
                </TacticalField>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <TacticalField
                    label="Voice Audio (.ogg / .opus / .wav / .mp3)"
                    className="sm:col-span-6"
                  >
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1 min-w-0">
                        <TacticalCombobox
                          value={editingBark.audioPath}
                          onChange={(val) => setEditingBark({ ...editingBark, audioPath: val })}
                          options={barkAudioComboboxOptions}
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
                            },
                          })
                        }
                      >
                        <Volume2 className="size-3" />
                        <span>Library</span>
                      </DeckButton>
                    </div>
                  </TacticalField>

                  <TacticalField label="Cooldown" className="sm:col-span-3">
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
                      label="Once / Match"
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

            {/* Existing Bark Rows */}
            <div className="flex flex-col gap-2">
              {filteredBarks.map((bk) => (
                <div
                  key={bk.id}
                  className="p-2.5 rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] flex flex-col gap-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                        <span className="px-1.5 py-0.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[var(--spa-cyan)] font-bold uppercase">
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
              ))}

              {filteredBarks.length === 0 && (
                <div className="py-6 text-center text-[11px] font-mono text-[var(--spa-text-muted)]">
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
    </div>
  );
};
