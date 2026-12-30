// src/components/admin/campaign/CastAudioBrowserPanel.tsx
// Panel 1 of Admin Campaign Builder: Toonami Broadcast Deck Cast & Audio Browser.
// TacticalCombobox (zero <datalist>), TacticalSliderField framing studio, TacticalAudioStrip
// voice audition, AdminConfirmDialog for Character delete & InlineConfirmArm for Expression delete.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlipHorizontal2,
  FolderOpen,
  Image as ImageIcon,
  ImageOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  CampaignAdminSnapshot,
  NarrativeAsset,
  StudioMediaListing,
  adminDeleteCharacter,
  adminDeleteExpression,
  adminListNarrativeAssets,
  adminSaveCharacter,
  adminSaveExpression,
} from '../../../services/campaignAdminService';
import {
  ExpressionFramingConfig,
  NarrativeCharacter,
  NarrativeExpression,
  SpriteFraming,
} from '../../../services/campaignService';
import { PilotProfile, fetchAdminPilotCatalog } from '../../../services/pilotAdminService';
import { LoreNation, SPAAICommander } from '../../../services/spaService';
import { resolveNarrativeMediaUrl, withMediaRetryParam } from '../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  FACTION_FRAME_THEMES,
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  getFactionTheme,
  mergeSpriteFraming,
  resolveBackdropStyle,
  resolvePortraitPath,
} from '../../campaign/factionStyles';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  TacticalAudioStrip,
  TacticalCombobox,
  type TacticalComboboxOption,
  TacticalField,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSliderField,
  UnsavedChangesGuardDialog,
} from '../ui';
import { type MediaLibraryMode, useMediaLibraryStore } from '@/stores/useMediaLibraryStore';

export interface CastAudioBrowserPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  nations: LoreNation[];
  commanders?: SPAAICommander[];
  refreshNonce?: number;
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const FRAME_STYLES = Object.keys(FACTION_FRAME_THEMES);
const NEUTRAL_FACTION_SENTINEL = '__neutral__';

const FRAMING_VIEWPORT_OPTIONS = [
  { value: 'comms' as const, label: 'Comms-HUD Crop' },
  { value: 'stage' as const, label: 'Full-Stage Default' },
];

function slugifyCastToken(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function inferFrameStyleFromFaction(raw?: string | null): string {
  const s = (raw || '').toLowerCase();
  if (s.includes('iun') || s.includes('peace')) return 'iun';
  if (s.includes('voss') || s.includes('syndicate')) return 'voss';
  if (s.includes('cloud') || s.includes('league')) return 'cloud';
  if (s.includes('vesper') || s.includes('royal')) return 'vesper';
  return 'corsair';
}

export const CastAudioBrowserPanel: React.FC<CastAudioBrowserPanelProps> = ({
  snapshot,
  media,
  nations,
  commanders = [],
  refreshNonce = 0,
  onSnapshotUpdated,
  onMediaRefresh,
  onDirtyChange,
}) => {
  const [selectedCharId, setSelectedCharId] = useState<number>(snapshot.characters[0]?.id || 0);
  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [deleteCharOpen, setDeleteCharOpen] = useState<boolean>(false);
  const [pendingSelectChar, setPendingSelectChar] = useState<
    null | { kind: 'char'; char: NarrativeCharacter | null }
  >(null);

  // Import from Pilot / Commander popover state
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const [importQuery, setImportQuery] = useState<string>('');
  const [pilotCatalog, setPilotCatalog] = useState<PilotProfile[]>([]);
  const [loadingPilots, setLoadingPilots] = useState<boolean>(false);
  const [pendingSeedPortrait, setPendingSeedPortrait] = useState<{
    spritePath: string;
    framing?: Partial<SpriteFraming>;
    sourceLabel: string;
  } | null>(null);

  const selectedChar = useMemo<NarrativeCharacter | null>(
    () => snapshot.characters.find((c) => c.id === selectedCharId) || null,
    [snapshot.characters, selectedCharId]
  );

  // Character editor fields
  const [slug, setSlug] = useState<string>(selectedChar?.slug || '');
  const [name, setName] = useState<string>(selectedChar?.name || '');
  const [factionId, setFactionId] = useState<string>(
    selectedChar?.factionId ? String(selectedChar.factionId) : ''
  );
  const [frameStyle, setFrameStyle] = useState<string>(selectedChar?.frameStyle || 'corsair');
  const [voiceProfile, setVoiceProfile] = useState<string>(
    selectedChar?.voiceProfile || 'standard_radio'
  );
  const [portraitBasePath, setPortraitBasePath] = useState<string>(
    selectedChar?.portraitBasePath || ''
  );

  // Expression editor fields
  const [exprTag, setExprTag] = useState<string>(
    selectedChar?.expressions?.[0]?.expressionTag || 'neutral'
  );
  const [exprPath, setExprPath] = useState<string>(
    selectedChar?.expressions?.[0]?.spritePath || ''
  );
  const [stageFraming, setStageFraming] = useState<SpriteFraming>(() =>
    mergeSpriteFraming(
      defaultSpriteFraming(false),
      selectedChar?.expressions?.[0]?.framingJson?.stage
    )
  );
  const [commsFraming, setCommsFraming] = useState<SpriteFraming>(() =>
    mergeSpriteFraming(
      defaultSpriteFraming(false),
      selectedChar?.expressions?.[0]?.framingJson?.comms
    )
  );
  const [framingTab, setFramingTab] = useState<'comms' | 'stage'>('comms');
  const [portraitAssets, setPortraitAssets] = useState<NarrativeAsset[]>([]);
  const [voiceAssets, setVoiceAssets] = useState<NarrativeAsset[]>([]);
  const [brokenImgByKey, setBrokenImgByKey] = useState<Record<string, string>>({});
  const [imgRetryByKey, setImgRetryByKey] = useState<Record<string, number>>({});
  const [previewImgErrorUrl, setPreviewImgErrorUrl] = useState<string | null>(null);
  const [previewRetryNonce, setPreviewRetryNonce] = useState<number>(0);

  useEffect(() => {
    setPreviewImgErrorUrl(null);
    setPreviewRetryNonce(0);
  }, [exprPath]);

  useEffect(() => {
    setBrokenImgByKey({});
  }, [snapshot.characters]);

  const isCharDirty = useMemo(() => {
    if (!selectedChar) {
      return Boolean(slug.trim() || name.trim() || portraitBasePath.trim());
    }
    return (
      slug !== selectedChar.slug ||
      name !== selectedChar.name ||
      factionId !== (selectedChar.factionId ? String(selectedChar.factionId) : '') ||
      frameStyle !== (selectedChar.frameStyle || 'corsair') ||
      voiceProfile !== (selectedChar.voiceProfile || 'standard_radio') ||
      portraitBasePath !== (selectedChar.portraitBasePath || '')
    );
  }, [selectedChar, slug, name, factionId, frameStyle, voiceProfile, portraitBasePath]);

  const isExprDirty = useMemo(() => {
    if (!selectedChar) return false;
    const cleanTag = exprTag.trim().toLowerCase();
    const exprs = Array.isArray(selectedChar.expressions) ? selectedChar.expressions : [];
    const savedExpr = exprs.find((e) => e.expressionTag.toLowerCase().trim() === cleanTag) || null;
    if (!savedExpr) {
      return Boolean(exprPath.trim());
    }
    const baseStage = mergeSpriteFraming(defaultSpriteFraming(false), savedExpr.framingJson?.stage);
    const baseComms = mergeSpriteFraming(defaultSpriteFraming(false), savedExpr.framingJson?.comms);
    const sameFraming = (a: SpriteFraming, b: SpriteFraming) =>
      Math.abs(a.scale - b.scale) < 0.005 &&
      Math.round(a.offsetX) === Math.round(b.offsetX) &&
      Math.round(a.offsetY) === Math.round(b.offsetY) &&
      Boolean(a.flipX) === Boolean(b.flipX);
    return (
      exprPath.trim() !== (savedExpr.spritePath || '').trim() ||
      !sameFraming(stageFraming, baseStage) ||
      !sameFraming(commsFraming, baseComms)
    );
  }, [selectedChar, exprTag, exprPath, stageFraming, commsFraming]);

  const isDirty = isCharDirty || isExprDirty;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  useEffect(() => {
    if (selectedCharId > 0 && !selectedChar) {
      const fallback = snapshot.characters[0] || null;
      selectCharacter(fallback);
      return;
    }
    if (!selectedChar) return;
    setSlug(selectedChar.slug);
    setName(selectedChar.name);
    setFactionId(selectedChar.factionId ? String(selectedChar.factionId) : '');
    setFrameStyle(selectedChar.frameStyle || 'corsair');
    setVoiceProfile(selectedChar.voiceProfile || 'standard_radio');
    setPortraitBasePath(selectedChar.portraitBasePath || '');
    // Re-sync currently selected expression on explicit DB refresh
    if (refreshNonce > 0) {
      const exprs = Array.isArray(selectedChar.expressions) ? selectedChar.expressions : [];
      const cur =
        exprs.find((e) => e.expressionTag.toLowerCase().trim() === exprTag.toLowerCase().trim()) ||
        exprs[0] ||
        null;
      loadExpressionIntoEditor(cur);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChar, refreshNonce]);

  const loadRegistryAssets = useCallback(async () => {
    try {
      const [portraits, voices] = await Promise.all([
        adminListNarrativeAssets('portrait'),
        adminListNarrativeAssets('voice'),
      ]);
      setPortraitAssets(portraits);
      setVoiceAssets(voices);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void loadRegistryAssets();
  }, [loadRegistryAssets]);

  useEffect(() => {
    if (!importOpen || pilotCatalog.length > 0 || loadingPilots) return;
    let active = true;
    setLoadingPilots(true);
    void fetchAdminPilotCatalog()
      .then((res) => {
        if (!active) return;
        setPilotCatalog(Array.isArray(res.pilots) ? res.pilots : []);
      })
      .catch(() => {
        // non-fatal
      })
      .finally(() => {
        if (active) setLoadingPilots(false);
      });
    return () => {
      active = false;
    };
  }, [importOpen, pilotCatalog.length, loadingPilots]);

  const applyImportedCastSource = (opts: {
    slug: string;
    name: string;
    factionId: string;
    frameStyle: string;
    portraitPath: string;
    framing?: Partial<SpriteFraming>;
    sourceLabel: string;
  }) => {
    setSelectedCharId(0);
    setSlug(opts.slug);
    setName(opts.name);
    setFactionId(opts.factionId);
    setFrameStyle(opts.frameStyle);
    setVoiceProfile('standard_radio');
    setPortraitBasePath(opts.portraitPath);
    setExprTag('neutral');
    setExprPath(opts.portraitPath);
    setStageFraming(mergeSpriteFraming(defaultSpriteFraming(false), opts.framing));
    setCommsFraming(mergeSpriteFraming(defaultSpriteFraming(false), opts.framing));
    setPendingSeedPortrait(
      opts.portraitPath
        ? {
            spritePath: opts.portraitPath,
            framing: opts.framing,
            sourceLabel: opts.sourceLabel,
          }
        : null
    );
    setImportOpen(false);
    setImportQuery('');
    setErr(null);
    setMsg(
      opts.portraitPath
        ? `Pre-filled from ${opts.sourceLabel}. Click Save Character to create and seed the "neutral" expression.`
        : `Pre-filled from ${opts.sourceLabel}. Click Save Character to create.`
    );
  };

  const handleImportPilot = (pilot: PilotProfile) => {
    const matchedNation = nations.find(
      (n) =>
        n.nationKey.toLowerCase() === (pilot.factionSlug || '').toLowerCase() ||
        n.name.toLowerCase() === (pilot.factionSlug || '').toLowerCase()
    );
    const derivedSlug = slugifyCastToken(pilot.slug || pilot.callsign || pilot.name);
    applyImportedCastSource({
      slug: derivedSlug,
      name: pilot.name || pilot.callsign,
      factionId: matchedNation ? String(matchedNation.nationId) : '',
      frameStyle: inferFrameStyleFromFaction(pilot.factionSlug || matchedNation?.nationKey || matchedNation?.name),
      portraitPath: (pilot.portraitAssetKey || '').trim(),
      framing: pilot.portraitFraming,
      sourceLabel: `Pilot "${pilot.name}"`,
    });
  };

  const handleImportCommander = (cmd: SPAAICommander) => {
    const matchedNation =
      (cmd.nationId ? nations.find((n) => n.nationId === cmd.nationId) : null) ||
      nations.find(
        (n) => n.name.toLowerCase() === (cmd.nationName || '').toLowerCase()
      ) ||
      null;
    const derivedSlug = slugifyCastToken(cmd.callsign || cmd.name);
    applyImportedCastSource({
      slug: derivedSlug,
      name: cmd.name,
      factionId: matchedNation ? String(matchedNation.nationId) : cmd.nationId ? String(cmd.nationId) : '',
      frameStyle: inferFrameStyleFromFaction(matchedNation?.nationKey || cmd.nationName || cmd.navyName),
      portraitPath: (cmd.portraitPath || '').trim(),
      framing: cmd.portraitFraming,
      sourceLabel: `Commander "${cmd.name}"`,
    });
  };

  const loadExpressionIntoEditor = (ex: NarrativeExpression | null) => {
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
  };

  const selectCharacter = (c: NarrativeCharacter | null) => {
    setPendingSeedPortrait(null);
    if (!c) {
      setSelectedCharId(0);
      setSlug('');
      setName('');
      setFactionId('');
      setFrameStyle('corsair');
      setVoiceProfile('standard_radio');
      setPortraitBasePath('');
      loadExpressionIntoEditor(null);
      return;
    }
    const exprs = Array.isArray(c.expressions) ? c.expressions : [];
    setSelectedCharId(c.id);
    setSlug(c.slug);
    setName(c.name);
    setFactionId(c.factionId ? String(c.factionId) : '');
    setFrameStyle(c.frameStyle || 'corsair');
    setVoiceProfile(c.voiceProfile || 'standard_radio');
    setPortraitBasePath(c.portraitBasePath || '');
    loadExpressionIntoEditor(exprs[0] || null);
    setMsg(null);
    setErr(null);
  };

  const requestSelectCharacter = (c: NarrativeCharacter | null) => {
    if ((c?.id || 0) === selectedCharId) return;
    if (isDirty) {
      setPendingSelectChar({ kind: 'char', char: c });
      return;
    }
    selectCharacter(c);
  };

  const handleSaveCharacter = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await adminSaveCharacter({
        id: selectedCharId > 0 ? selectedCharId : undefined,
        slug: slug.trim().toLowerCase(),
        name: name.trim(),
        factionId: factionId ? Number(factionId) : null,
        frameStyle,
        voiceProfile: voiceProfile.trim() || 'standard_radio',
        portraitBasePath: portraitBasePath.trim(),
      });
      let finalSnapshot = res.snapshot;
      let seededNeutral = false;
      if (selectedCharId <= 0 && pendingSeedPortrait?.spritePath) {
        try {
          const seededFraming = mergeSpriteFraming(
            defaultSpriteFraming(false),
            pendingSeedPortrait.framing
          );
          const exprRes = await adminSaveExpression({
            characterId: res.id,
            expressionTag: 'neutral',
            spritePath: pendingSeedPortrait.spritePath,
            framingJson: {
              stage: {
                scale: Number(seededFraming.scale.toFixed(2)),
                offsetX: Math.round(seededFraming.offsetX),
                offsetY: Math.round(seededFraming.offsetY),
                flipX: Boolean(seededFraming.flipX),
              },
              comms: {
                scale: Number(seededFraming.scale.toFixed(2)),
                offsetX: Math.round(seededFraming.offsetX),
                offsetY: Math.round(seededFraming.offsetY),
                flipX: Boolean(seededFraming.flipX),
              },
            },
          });
          finalSnapshot = exprRes.snapshot;
          seededNeutral = true;
        } catch {
          // Character saved cleanly even if optional neutral seed fails
        }
      }
      setPendingSeedPortrait(null);
      onSnapshotUpdated(finalSnapshot);
      setSelectedCharId(res.id);
      setMsg(
        seededNeutral
          ? `Saved character "${name.trim()}" and seeded "neutral" portrait.`
          : `Saved character "${name.trim()}".`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save character');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteCharacter = async () => {
    if (selectedCharId <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDeleteCharacter(selectedCharId);
      setDeleteCharOpen(false);
      onSnapshotUpdated(res.snapshot);
      selectCharacter(res.snapshot.characters[0] || null);
      setMsg('Deleted character.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete character');
    } finally {
      setBusy(false);
    }
  };

  const saveExpressionRecord = async (opts: {
    tag: string;
    spritePath: string;
    stage: SpriteFraming;
    comms: SpriteFraming;
    successMessage?: string;
  }) => {
    if (!selectedChar) return;
    const cleanTag = opts.tag.trim().toLowerCase() || 'neutral';
    const cleanPath = opts.spritePath.trim();
    if (!cleanPath) return;

    setBusy(true);
    setErr(null);
    try {
      const res = await adminSaveExpression({
        characterId: selectedChar.id,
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
      onSnapshotUpdated(res.snapshot);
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

  const handleAddExpression = async () => {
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
      onSnapshotUpdated(res.snapshot);
      const updatedChar = res.snapshot.characters.find((c) => c.id === selectedCharId) || null;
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

  const hasCustomFraming = (cfg?: ExpressionFramingConfig): boolean => {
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
  };

  const factionOptions = useMemo(() => {
    return [
      { value: NEUTRAL_FACTION_SENTINEL, label: 'Free Corsair / Neutral', colorDot: '#00ff88' },
      ...nations.map((n) => ({
        value: String(n.nationId),
        label: n.name,
        colorDot: n.accentColor || '#00e5ff',
      })),
    ];
  }, [nations]);

  const frameStyleOptions = useMemo(() => {
    return FRAME_STYLES.map((st) => ({
      value: st,
      label: `${FACTION_FRAME_THEMES[st].label} (${st})`,
      colorDot: FACTION_FRAME_THEMES[st].accentHex,
    }));
  }, []);

  const expressionTagOptions = useMemo<TacticalComboboxOption[]>(() => {
    const tags = new Set<string>(['neutral', 'alert', 'smirk', 'damaged', 'victory']);
    for (const ex of selectedChar?.expressions || []) {
      if (ex.expressionTag) tags.add(ex.expressionTag);
    }
    return Array.from(tags).map((t) => ({
      value: t,
      label: t.toUpperCase(),
      dotColor: '#00ff88',
    }));
  }, [selectedChar?.expressions]);

  const portraitComboboxOptions = useMemo<TacticalComboboxOption[]>(() => {
    return portraitAssets.map((p) => ({
      value: p.filePath,
      label: p.label || p.filePath.split('/').pop() || p.filePath,
      group: 'PORTRAITS',
      meta: p.filePath,
      thumbnailPath: p.thumbnailPath || p.filePath,
    }));
  }, [portraitAssets]);

  const bundledAudioFiles = useMemo(() => {
    const uploadedPaths = new Set(voiceAssets.map((a) => a.filePath));
    return media.audioFiles.filter((f) => !uploadedPaths.has(f));
  }, [voiceAssets, media.audioFiles]);

  const filteredImportPilots = useMemo(() => {
    const q = importQuery.trim().toLowerCase();
    if (!q) return pilotCatalog;
    return pilotCatalog.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.callsign.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.factionSlug.toLowerCase().includes(q)
    );
  }, [pilotCatalog, importQuery]);

  const filteredImportCommanders = useMemo(() => {
    const q = importQuery.trim().toLowerCase();
    if (!q) return commanders;
    return commanders.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.callsign.toLowerCase().includes(q) ||
        (c.nationName || '').toLowerCase().includes(q) ||
        (c.navyName || '').toLowerCase().includes(q)
    );
  }, [commanders, importQuery]);

  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Cast Roster (Independent Scroll) */}
      <div className="lg:col-span-4 min-h-0 bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
          <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)] truncate">
            Narrative Cast ({snapshot.characters.length})
          </h3>
          <div className="inline-flex items-center gap-1.5 shrink-0">
            <Popover open={importOpen} onOpenChange={setImportOpen}>
              <PopoverTrigger
                render={
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    title="Import from existing Pilot or Lore AI Commander"
                  />
                }
              >
                <UserPlus className="size-3 text-[var(--spa-cyan)]" />
                <span>Import</span>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80">
                <div className="p-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-1.5">
                    <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                      Import Pilot / Commander
                    </span>
                    <span className="font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular">
                      {pilotCatalog.length}P · {commanders.length}C
                    </span>
                  </div>

                  <div className="relative">
                    <Search className="size-3 text-[var(--spa-text-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={importQuery}
                      onChange={(e) => setImportQuery(e.target.value)}
                      placeholder="Search pilots or commanders..."
                      className="spa-input-deck h-7 w-full pl-7 pr-2 text-xs font-mono"
                    />
                  </div>

                  <div className="max-h-72 overflow-y-auto pr-0.5 flex flex-col gap-2 menu-scroll">
                    {/* Lore AI Commanders */}
                    <div className="flex flex-col gap-1">
                      <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                        Lore AI Commanders ({filteredImportCommanders.length})
                      </span>
                      {filteredImportCommanders.length === 0 ? (
                        <span className="text-[10px] font-mono text-[var(--spa-text-muted)] px-1">
                          No matching commanders
                        </span>
                      ) : (
                        filteredImportCommanders.map((cmd) => {
                          const thumb = cmd.portraitPath
                            ? resolveNarrativeMediaUrl(cmd.portraitPath)
                            : '';
                          return (
                            <button
                              key={`cmd-${cmd.commanderId}`}
                              type="button"
                              onClick={() => handleImportCommander(cmd)}
                              className="p-1.5 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-amber)] text-left flex items-center gap-2 spa-snap cursor-pointer"
                            >
                              <div className="w-7 h-8 bg-[#06070a] border border-[var(--spa-border-dim)] shrink-0 overflow-hidden flex items-end justify-center">
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt={cmd.name}
                                    className="w-full h-full object-contain object-bottom"
                                  />
                                ) : (
                                  <span className="text-[9px] font-mono text-[var(--spa-text-muted)] self-center">
                                    AI
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                                  {cmd.name}
                                </div>
                                <div className="font-mono text-[9px] text-[var(--spa-text-secondary)] truncate">
                                  {cmd.callsign || cmd.rankTitle || 'Commander'}
                                  {cmd.nationName ? ` · ${cmd.nationName}` : ''}
                                </div>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {/* Pilots */}
                    <div className="flex flex-col gap-1 pt-1 border-t border-[var(--spa-border-dim)]">
                      <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                        Pilots ({filteredImportPilots.length})
                      </span>
                      {loadingPilots ? (
                        <span className="text-[10px] font-mono text-[var(--spa-text-muted)] px-1">
                          Loading pilot catalog...
                        </span>
                      ) : filteredImportPilots.length === 0 ? (
                        <span className="text-[10px] font-mono text-[var(--spa-text-muted)] px-1">
                          No matching pilots
                        </span>
                      ) : (
                        filteredImportPilots.map((pilot) => {
                          const thumb = pilot.portraitAssetKey
                            ? resolveNarrativeMediaUrl(pilot.portraitAssetKey)
                            : '';
                          return (
                            <button
                              key={`pilot-${pilot.pilotId}`}
                              type="button"
                              onClick={() => handleImportPilot(pilot)}
                              className="p-1.5 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-emerald)] text-left flex items-center gap-2 spa-snap cursor-pointer"
                            >
                              <div className="w-7 h-8 bg-[#06070a] border border-[var(--spa-border-dim)] shrink-0 overflow-hidden flex items-end justify-center">
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt={pilot.name}
                                    className="w-full h-full object-contain object-bottom"
                                  />
                                ) : (
                                  <span className="text-[9px] font-mono text-[var(--spa-text-muted)] self-center">
                                    PL
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                                  {pilot.name}
                                </div>
                                <div className="font-mono text-[9px] text-[var(--spa-text-secondary)] truncate">
                                  {pilot.callsign || pilot.slug}
                                  {pilot.factionSlug ? ` · ${pilot.factionSlug}` : ''}
                                </div>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </PopoverContent>
            </Popover>

            <DeckButton
              type="button"
              size="sm"
              variant="emerald"
              onClick={() => requestSelectCharacter(null)}
            >
              <Plus className="size-3" />
              <span>New</span>
            </DeckButton>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
          {snapshot.characters.map((c) => {
            const theme = getFactionTheme(c.frameStyle);
            const active = c.id === selectedCharId;
            const thumb = resolvePortraitPath(c, 'neutral');
            const rosterKey = `char-${c.id}`;
            const rosterBroken = Boolean(brokenImgByKey[rosterKey]);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => requestSelectCharacter(c)}
                className={cn(
                  'p-2.5 rounded-none border-2 text-left flex items-center gap-3 spa-snap cursor-pointer',
                  active
                    ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] border-l-4'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                )}
              >
                <div
                  className={cn(
                    'w-11 h-12 rounded-none overflow-hidden border-2 shrink-0 bg-[#06070a]',
                    rosterBroken ? 'border-[var(--spa-danger)] bg-[var(--spa-danger-dim)]' : theme.borderClass
                  )}
                >
                  {thumb && !rosterBroken ? (
                    <img
                      src={thumb}
                      alt={c.name}
                      onError={() =>
                        setBrokenImgByKey((prev) => ({ ...prev, [rosterKey]: thumb }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : rosterBroken ? (
                    <div
                      title={`Image failed to load: ${brokenImgByKey[rosterKey]}`}
                      className="w-full h-full flex items-center justify-center text-[var(--spa-danger)]"
                    >
                      <ImageOff className="size-4" />
                    </div>
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-display text-xs font-extrabold uppercase text-[var(--spa-text-muted)]">
                      {(c.name.trim().split(/\s+/).slice(-1)[0] || c.slug || '?').slice(0, 2)}
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm font-bold uppercase text-[var(--spa-text-primary)] truncate">
                    {c.name}
                  </div>
                  <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate">
                    {c.slug} · {theme.label} · {(c.expressions || []).length} expr
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Character & Expressions Editor + Audio Browser (Independent Scroll) */}
      <div className="lg:col-span-8 min-h-0 overflow-y-auto pr-1 flex flex-col gap-4">
        {err && (
          <div className="p-3 rounded-none bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] text-[var(--spa-danger)] text-xs font-mono">
            {err}
          </div>
        )}
        {msg && (
          <div className="p-3 rounded-none bg-[var(--spa-emerald-dim)] border-2 border-[var(--spa-emerald)] text-[var(--spa-emerald)] text-xs font-mono">
            {msg}
          </div>
        )}

        {/* Character Form */}
        <section className="bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b-2 border-[var(--spa-border-dim)] pb-2">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
              {selectedCharId > 0 ? `Edit Character #${selectedCharId}` : 'Create New Character'}
            </h3>
            <div className="flex items-center gap-2">
              {selectedCharId > 0 && (
                <DeckButton
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => setDeleteCharOpen(true)}
                >
                  <Trash2 className="size-3" />
                  <span>Delete</span>
                </DeckButton>
              )}
              <DeckButton
                type="button"
                size="md"
                variant="primary"
                disabled={busy || !slug.trim() || !name.trim()}
                onClick={() => void handleSaveCharacter()}
              >
                <Save className="size-3.5" />
                <span>Save Character</span>
              </DeckButton>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <TacticalField label="Slug">
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="character_slug"
                className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs"
              />
            </TacticalField>

            <TacticalField label="Display Name">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Display Name"
                className="spa-input-deck h-8 w-full px-2.5 text-xs"
              />
            </TacticalField>

            <TacticalField label="Faction (Lore Nation)">
              <TacticalSelect
                size="md"
                accent="amber"
                value={factionId || NEUTRAL_FACTION_SENTINEL}
                options={factionOptions}
                onValueChange={(val) => setFactionId(val === NEUTRAL_FACTION_SENTINEL ? '' : val)}
                ariaLabel="Character Faction"
              />
            </TacticalField>

            <TacticalField label="Frame Style">
              <TacticalSelect
                size="md"
                accent="amber"
                value={frameStyle}
                options={frameStyleOptions}
                onValueChange={setFrameStyle}
                ariaLabel="Character Frame Style"
              />
            </TacticalField>

            <TacticalField label="Voice Profile">
              <input
                type="text"
                value={voiceProfile}
                onChange={(e) => setVoiceProfile(e.target.value)}
                placeholder="tactical_xo_calm"
                className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs"
              />
            </TacticalField>

            <TacticalField label="Portrait Base Path (Optional)">
              <input
                type="text"
                value={portraitBasePath}
                onChange={(e) => setPortraitBasePath(e.target.value)}
                placeholder="Optional (leave blank for uploaded sprites)"
                className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs"
              />
            </TacticalField>
          </div>
        </section>

        {/* Expression Sprites */}
        {selectedChar && (
          <section className="bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-3">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)] border-b-2 border-[var(--spa-border-dim)] pb-2">
              Expression Sprites ({(selectedChar.expressions || []).length})
            </h3>

            {(selectedChar.expressions || []).length === 0 ? (
              <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-dashed border-[var(--spa-border-dim)] text-[11px] font-mono text-[var(--spa-text-secondary)]">
                No expression sprites assigned yet. Upload a portrait below or click{' '}
                <span className="text-[var(--spa-cyan)] font-bold">Library</span> to assign one to{' '}
                <span className="text-[var(--spa-emerald)] font-bold">{exprTag || 'neutral'}</span>.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(selectedChar.expressions || []).map((ex) => {
                  const isEditing =
                    ex.expressionTag.toLowerCase().trim() === exprTag.toLowerCase().trim();
                  const thumbFraming = mergeSpriteFraming(
                    defaultSpriteFraming(false),
                    ex.framingJson?.stage
                  );
                  const framed = hasCustomFraming(ex.framingJson);
                  const exprKey = `expr-${ex.id}`;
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
                              const nextStage = mergeSpriteFraming(
                                defaultSpriteFraming(false),
                                cfg.stage
                              );
                              const nextComms = mergeSpriteFraming(
                                defaultSpriteFraming(false),
                                cfg.comms
                              );
                              const targetTag = ex.expressionTag.trim().toLowerCase() || 'neutral';
                              useMediaLibraryStore.getState().open({
                                category: 'portrait',
                                lockCategory: false,
                                mode: 'browse',
                                title: `Swap Portrait for "${ex.expressionTag}"`,
                                currentValue: ex.spritePath,
                                defaultTags: selectedChar
                                  ? [selectedChar.slug, selectedChar.frameStyle]
                                  : undefined,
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
                                  void loadRegistryAssets();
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

            {/* Expression Tag + Path Comboboxes (zero <datalist>) */}
            <div className="pt-2 border-t-2 border-[var(--spa-border-dim)] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <TacticalField label="Expression Tag" className="sm:col-span-3">
                <TacticalCombobox
                  value={exprTag}
                  onChange={setExprTag}
                  options={expressionTagOptions}
                  creatable
                  createLabelPrefix="TAG"
                  allowClear={false}
                  size="sm"
                  ariaLabel="Expression Tag"
                />
              </TacticalField>

              <TacticalField label="Sprite Path" className="sm:col-span-5">
                <TacticalCombobox
                  value={exprPath}
                  onChange={setExprPath}
                  options={portraitComboboxOptions}
                  creatable
                  createLabelPrefix="PATH"
                  size="sm"
                  placeholder="/assets/narrative/portraits/..."
                  searchPlaceholder="Search portraits..."
                  ariaLabel="Expression Sprite Path"
                />
              </TacticalField>

              <div className="sm:col-span-2">
                <DeckButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                    const targetTag = exprTag.trim().toLowerCase() || 'neutral';
                    useMediaLibraryStore.getState().open({
                      category: 'portrait',
                      lockCategory: false,
                      mode: 'browse',
                      title: 'Choose Character Portrait Sprite',
                      currentValue: exprPath,
                      defaultTags: selectedChar
                        ? [selectedChar.slug, selectedChar.frameStyle]
                        : undefined,
                      autoSelectOnUpload: true,
                      onSelect: (asset) => {
                        setExprTag(targetTag);
                        setExprPath(asset.filePath);
                        void saveExpressionRecord({
                          tag: targetTag,
                          spritePath: asset.filePath,
                          stage: stageFraming,
                          comms: commsFraming,
                          successMessage: `Assigned "${asset.label}" to expression "${targetTag}".`,
                        });
                        void loadRegistryAssets();
                        onMediaRefresh();
                      },
                    });
                  }}
                >
                  <ImageIcon className="size-3" />
                  <span>Library</span>
                </DeckButton>
              </div>

              <div className="sm:col-span-2">
                <DeckButton
                  type="button"
                  size="sm"
                  variant="emerald"
                  className="w-full"
                  disabled={busy || !exprTag.trim() || !exprPath.trim()}
                  onClick={() => void handleAddExpression()}
                >
                  <Save className="size-3" />
                  <span>Save Expr</span>
                </DeckButton>
              </div>
            </div>

            {/* Interactive Per-Sprite Framing Editor */}
            <div className="rounded-none border-2 border-[var(--spa-cyan)]/45 bg-[var(--spa-surface-well)] p-3.5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                <div>
                  <div className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                    Sprite Framing · &quot;{exprTag || 'neutral'}&quot;
                  </div>
                  <div className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                    Frame head-and-shoulders for Comms-HUD or full-body default for Cutscenes.
                  </div>
                </div>
                <TacticalSegmentedControl
                  value={framingTab}
                  onValueChange={setFramingTab}
                  options={FRAMING_VIEWPORT_OPTIONS}
                  accent={framingTab === 'comms' ? 'emerald' : 'cyan'}
                  size="sm"
                  ariaLabel="Sprite Framing Viewport"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-center">
                {/* Live Side-by-Side Previews */}
                <div className="md:col-span-5 flex flex-col gap-2">
                  <div className="flex items-end justify-center gap-3 p-3 rounded-none bg-[#06070a] border-2 border-[var(--spa-border-dim)]">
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
                          'w-16 h-20 rounded-none overflow-hidden border bg-[#06070a]',
                          previewImgErrorUrl
                            ? 'border-[var(--spa-danger)] bg-[var(--spa-danger-dim)]'
                            : getFactionTheme(frameStyle).borderClass
                        )}
                      >
                        {exprPath && previewImgErrorUrl ? (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-[var(--spa-danger)]">
                            <ImageOff className="size-4" />
                            <span className="text-[8px] font-mono uppercase">ERR</span>
                          </div>
                        ) : exprPath ? (
                          <img
                            src={withMediaRetryParam(
                              resolveNarrativeMediaUrl(exprPath),
                              previewRetryNonce
                            )}
                            alt="Comms-HUD framing preview"
                            onError={() =>
                              setPreviewImgErrorUrl(resolveNarrativeMediaUrl(exprPath) || exprPath)
                            }
                            style={buildSpriteTransformStyle(commsFraming)}
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[9px] font-mono text-[var(--spa-text-muted)]">
                            HUD
                          </div>
                        )}
                      </div>
                      <span className="text-[9px] font-mono font-bold uppercase text-[var(--spa-emerald)]">
                        COMMS-HUD
                      </span>
                    </button>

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
                          'w-28 h-36 rounded-none overflow-hidden border-0 flex items-end justify-center',
                          previewImgErrorUrl ? 'bg-[var(--spa-danger-dim)]' : 'bg-transparent'
                        )}
                        style={
                          previewImgErrorUrl
                            ? undefined
                            : { background: resolveBackdropStyle('nebula_cyan') }
                        }
                      >
                        {exprPath && previewImgErrorUrl ? (
                          <div className="w-full h-full p-2 flex flex-col items-center justify-center text-center gap-1 text-[var(--spa-danger)]">
                            <ImageOff className="size-5" />
                            <span className="text-[9px] font-mono font-bold uppercase">LOAD ERR</span>
                          </div>
                        ) : exprPath ? (
                          <img
                            src={withMediaRetryParam(
                              resolveNarrativeMediaUrl(exprPath),
                              previewRetryNonce
                            )}
                            alt="Full-Stage framing preview"
                            onError={() =>
                              setPreviewImgErrorUrl(resolveNarrativeMediaUrl(exprPath) || exprPath)
                            }
                            style={buildSpriteTransformStyle(stageFraming)}
                            className="w-full h-full object-contain object-bottom bg-transparent border-0"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[9px] font-mono text-[var(--spa-text-muted)]">
                            STAGE
                          </div>
                        )}
                      </div>
                      <span className="text-[9px] font-mono font-bold uppercase text-[var(--spa-cyan)]">
                        FULL-STAGE
                      </span>
                    </button>
                  </div>

                  {previewImgErrorUrl && (
                    <div className="p-2 rounded-none bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--spa-danger)]">
                      <span className="truncate">{previewImgErrorUrl}</span>
                      <DeckButton
                        type="button"
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          setPreviewImgErrorUrl(null);
                          setPreviewRetryNonce((n) => n + 1);
                        }}
                      >
                        <RefreshCw className="size-2.5" />
                        <span>Retry</span>
                      </DeckButton>
                    </div>
                  )}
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

            <div className="pt-2 border-t-2 border-[var(--spa-border-dim)] flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                Upload a new expression sprite through the unified Pre-Save Cutout Studio:
              </span>
              <DeckButton
                type="button"
                size="sm"
                variant="primary"
                disabled={busy}
                onClick={() => {
                  const targetTag = exprTag.trim().toLowerCase() || 'neutral';
                  useMediaLibraryStore.getState().open({
                    category: 'portrait',
                    lockCategory: false,
                    mode: 'cutout' as MediaLibraryMode,
                    title: `Snip & Upload Expression Sprite ("${targetTag}")`,
                    currentValue: exprPath,
                    defaultTags: selectedChar
                      ? [selectedChar.slug, selectedChar.frameStyle]
                      : undefined,
                    autoSelectOnUpload: true,
                    onSelect: (asset) => {
                      setExprTag(targetTag);
                      setExprPath(asset.filePath);
                      void saveExpressionRecord({
                        tag: targetTag,
                        spritePath: asset.filePath,
                        stage: stageFraming,
                        comms: commsFraming,
                        successMessage: `Uploaded & saved portrait "${asset.label}" for expression "${targetTag}".`,
                      });
                      void loadRegistryAssets();
                      onMediaRefresh();
                    },
                  });
                }}
              >
                <ImageIcon className="size-3" />
                <span>Snip &amp; Upload Expression Sprite</span>
              </DeckButton>
            </div>
          </section>
        )}

        {/* Voice Audio Library via TacticalAudioStrip */}
        <section className="bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
            <div>
              <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-magenta)]">
                Voice &amp; Audio Registry ({voiceAssets.length} uploaded · {bundledAudioFiles.length}{' '}
                bundled)
              </h3>
              <p className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                Upload .ogg / .opus / .wav / .mp3 voice clips via the floating Media Library and
                audition clean or with tactical radio bandpass.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <DeckButton
                type="button"
                size="sm"
                variant="primary"
                onClick={() =>
                  useMediaLibraryStore.getState().open({
                    category: 'voice',
                    lockCategory: false,
                    mode: 'upload',
                    title: 'Upload Voice Clips',
                    defaultTags: selectedChar
                      ? [selectedChar.slug, selectedChar.frameStyle]
                      : undefined,
                    onUploaded: (uploaded) => {
                      void loadRegistryAssets();
                      onMediaRefresh();
                      setMsg(`Uploaded ${uploaded.length} voice clip(s) to narrative registry.`);
                    },
                  })
                }
              >
                <span>Batch Upload</span>
              </DeckButton>
              <DeckButton
                type="button"
                size="sm"
                variant="magenta"
                onClick={() =>
                  useMediaLibraryStore.getState().open({
                    category: 'voice',
                    lockCategory: false,
                    mode: 'browse',
                    title: 'Browse Voice Clips',
                    defaultTags: selectedChar
                      ? [selectedChar.slug, selectedChar.frameStyle]
                      : undefined,
                    onUploaded: () => {
                      void loadRegistryAssets();
                      onMediaRefresh();
                    },
                  })
                }
              >
                <FolderOpen className="size-3" />
                <span>Media Library</span>
              </DeckButton>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto pr-1 grid grid-cols-1 md:grid-cols-2 gap-2">
            {voiceAssets.map((asset) => (
              <TacticalAudioStrip
                key={`reg-${asset.id}`}
                src={asset.filePath}
                label={asset.label}
                compact
                showRadioToggle
                showVolume={false}
              />
            ))}
            {bundledAudioFiles.map((file) => (
              <TacticalAudioStrip
                key={file}
                src={file}
                label={file.split('/').pop() || file}
                compact
                showRadioToggle
                showVolume={false}
              />
            ))}
          </div>
        </section>
      </div>

      <UnsavedChangesGuardDialog
        open={pendingSelectChar !== null}
        title="Unsaved Character Changes"
        description="You have uncommitted edits to the active character or expression framing. Discard changes and switch?"
        saving={busy}
        onCancel={() => setPendingSelectChar(null)}
        onDiscardAndContinue={() => {
          const next = pendingSelectChar;
          setPendingSelectChar(null);
          if (next) selectCharacter(next.char);
        }}
      />

      <AdminConfirmDialog
        open={deleteCharOpen && Boolean(selectedChar)}
        accent="danger"
        title="Delete Narrative Character"
        description="Permanently delete this character and all linked expression sprites from PostgreSQL."
        impactItems={
          selectedChar
            ? [
                { label: 'Character', value: selectedChar.name, tone: 'danger' },
                { label: 'Slug', value: selectedChar.slug },
                { label: 'Expressions', value: String((selectedChar.expressions || []).length), tone: 'amber' },
              ]
            : undefined
        }
        confirmLabel="Delete Character"
        busy={busy}
        onCancel={() => setDeleteCharOpen(false)}
        onConfirm={() => void handleConfirmDeleteCharacter()}
      />
    </div>
  );
};
