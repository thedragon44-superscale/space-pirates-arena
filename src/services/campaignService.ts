// src/services/campaignService.ts
// Player-runtime Campaign & Dual-Mode Narrative API client (no admin CRUD endpoints).
import { getApiBaseUrl } from '../config';
import { fetchWithTimeout, readHttpError } from './httpClient';
import type { CraftingResourceBundle } from './pilotFleetService';
import type { SPAPlayerLoadout, SPASquadComp } from './spaService';
import { getAuthHeaders } from './walletService';

export const SEMANTIC_TRIGGER_META = [
  {
    key: 'first_5w_deployed',
    label: 'First 5W Deployed',
    description: 'Fires once when the first 5-weight capital hull launches in a match.',
  },
  {
    key: 'harvester_wiped',
    label: 'Harvester Wiped',
    description: 'Fires when a mining barge, plasma skimmer, or grav-extractor is destroyed.',
  },
  {
    key: 'flagship_hull_critical',
    label: 'Flagship / Citadel Critical',
    description: 'Fires when a corner command base or command ship hull drops below 35%.',
  },
  {
    key: 'quadrant_shield_broken',
    label: 'Quadrant Shield Broken',
    description: 'Fires when a ship directional shield quadrant shatters from >0 to 0.',
  },
  {
    key: 'docking_under_fire',
    label: 'Docking Under Fire',
    description: 'Fires when a returning harvester is attacked near its base offload zone.',
  },
  {
    key: 'match_timer_milestone',
    label: 'Match Timer Milestone',
    description: 'Fires at match elapsed pacing checkpoints (1:00, 2:30, 4:00).',
  },
] as const;

export type SemanticTriggerKey = (typeof SEMANTIC_TRIGGER_META)[number]['key'];

export interface SpriteFraming {
  scale: number;
  offsetX: number;
  offsetY: number;
  flipX: boolean;
}

export interface ExpressionFramingConfig {
  stage?: Partial<SpriteFraming>;
  comms?: Partial<SpriteFraming>;
}

export interface NarrativeExpression {
  id: number;
  characterId: number;
  expressionTag: string;
  spritePath: string;
  framingJson?: ExpressionFramingConfig;
}

export interface NarrativeCharacter {
  id: number;
  slug: string;
  name: string;
  factionId: number | null;
  frameStyle: string;
  voiceProfile: string;
  portraitBasePath: string;
  expressions: NarrativeExpression[];
}

export interface SpriteAuraStyle {
  mode: 'none' | 'outline' | 'aura' | 'both';
  color?: string;      // hex color; defaults to character faction accent
  thickness?: number;  // outline px (1..4, default 2)
  glowRadius?: number; // aura blur px (8..32, default 16)
}

export type CutsceneLayerEnterPreset =
  | 'none'
  | 'fade'
  | 'slide_left'
  | 'slide_right'
  | 'zoom_punch';
export type CutsceneLayerIdlePreset =
  | 'none'
  | 'hover_float'
  | 'hologram_flicker'
  | 'pulse';
export type CutsceneCameraEasing = 'ease-out' | 'ease-in-out' | 'linear';
export type CutsceneTransitionType =
  | 'cut'
  | 'fade_black'
  | 'flash_white'
  | 'scanline_wipe';

export interface CutsceneLayerFilter {
  tint?: string;
  brightness?: number; // 0 = silhouette, 1 = normal, 1.5 = bright
  blur?: number; // px
}

export interface CutsceneBottomDeckRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CutsceneCameraCue {
  zoom: number; // 1.0 = default
  panX: number; // % offset
  panY: number; // % offset
  durationMs: number; // transition duration
  easing?: CutsceneCameraEasing;
}

export interface CutsceneAtmosphereCue {
  vignette?: boolean;
  scanlines?: boolean;
  alertPulse?: boolean;
  backdropDim?: number; // 0 – 0.85
  backdropBlur?: number; // px
}

export interface CutsceneStageCue {
  mood?: string;
  radioFilter?: boolean;
  screenShake?: boolean;
  emphasis?: string;
  backdropOverride?: string;
  leftFraming?: Partial<SpriteFraming>;
  rightFraming?: Partial<SpriteFraming>;
  leftAura?: SpriteAuraStyle;
  rightAura?: SpriteAuraStyle;
  camera?: CutsceneCameraCue;
  transition?: CutsceneTransitionType;
  letterbox?: boolean;
  sfxPath?: string;
  musicOverride?: 'keep' | 'stop' | string;
  atmosphere?: CutsceneAtmosphereCue;
}

export type CutsceneLayerKind = 'character' | 'prop' | 'vfx';
export type CutsceneLayerBlendMode = 'normal' | 'screen' | 'add';
export type CutsceneBubbleStyle =
  | 'standard'
  | 'shout'
  | 'comms'
  | 'thought'
  | 'narration_tag';
export type CutsceneBottomDeckMode = 'monologue' | 'datadoc' | 'hidden';

export interface CutsceneStageLayer {
  id: string;
  kind: CutsceneLayerKind;
  asset_url: string;
  pilot_id?: string;
  emote?: string;
  x: number; // normalized 0..100%
  y: number; // normalized 0..100%
  scale: number; // default 1.0
  rotation: number; // degrees, default 0
  flip_x: boolean;
  opacity: number; // 0..1, default 1
  z_index: number;
  blend_mode: CutsceneLayerBlendMode;
  aura?: SpriteAuraStyle;
  outline?: SpriteAuraStyle;
  locked?: boolean;
  hidden?: boolean;
  track_id?: string; // Stable cross-beat ID for Magic Move tweening & transform propagation
  enter?: CutsceneLayerEnterPreset;
  enter_delay_ms?: number;
  idle?: CutsceneLayerIdlePreset;
  filter?: CutsceneLayerFilter;
}

export interface CutsceneBubbleTail {
  enabled: boolean;
  tip_x: number; // normalized 0..100%
  tip_y: number; // normalized 0..100%
}

export interface CutsceneSpeechBubble {
  id: string;
  text: string;
  speaker_label?: string;
  x: number; // normalized 0..100%
  y: number; // normalized 0..100%
  max_width: number; // normalized %, default 28
  z_index: number;
  style: CutsceneBubbleStyle;
  tail: CutsceneBubbleTail;
  min_height?: number; // % of stage height
  font_scale?: number; // 0.6 – 2.5 (default 1.0)
  rotation?: number; // degrees
  bg_opacity?: number; // 0.1 – 1.0
  speaker_layer_id?: string; // Links bubble to a character layer for auto-highlight & tail snapping
}

export interface CutsceneBottomDeck {
  mode: CutsceneBottomDeckMode;
  header?: string;
  body?: string;
  freeform?: boolean; // false/undefined = docked bottom bar; true = draggable/resizable rect
  rect?: CutsceneBottomDeckRect; // % coordinates
  font_scale?: number;
}

export interface CutsceneBeat {
  id: number;
  cutsceneId: number;
  beatOrder: number;
  leftCharacterId: number | null;
  leftExpression: string;
  rightCharacterId: number | null;
  rightExpression: string;
  activeSide: 'left' | 'right';
  dialogueText: string;
  audioPath: string;
  stageCueJson: CutsceneStageCue | Record<string, unknown>;
  layers?: CutsceneStageLayer[];
  bubbles?: CutsceneSpeechBubble[];
  bottom_deck?: CutsceneBottomDeck;
}

export interface Cutscene {
  id: number;
  slug: string;
  title: string;
  defaultBackdropPath: string;
  musicTrack: string;
  beats: CutsceneBeat[];
  authorId?: number | null;
  authorUsername?: string;
  isPublished?: boolean;
  isSandboxActive?: boolean;
  baseId?: number | null;
}

export interface TelemetryBark {
  id: number;
  commanderId: number | null;
  factionId: number | null;
  triggerKey: string;
  expressionTag: string;
  lineText: string;
  audioPath: string;
  priority: number;
  cooldownSec: number;
  oncePerMatch: boolean;
}

export interface MissionOverrides {
  aiDifficulty?: 'recruit' | 'tactician' | 'corsair';
  startingResource?: number;
  maxResourceMeter?: number;
  matchTimeLimitSec?: number;
  enableCapitalVictory?: boolean;
  enableBaseDestructionVictory?: boolean;
  passiveCapitalPerSec?: number;
  battleMusicTrack?: string;
}

export interface CampaignMission {
  id: number;
  campaignId: number;
  missionOrder: number;
  title: string;
  briefingText: string;
  mapId: number | null;
  rulesetId: number | null;
  enemyCommanderId: number | null;
  preCutsceneId: number | null;
  postCutsceneId: number | null;
  allowedUnitClassIds: string[];
  rewardUnitClassIds: string[];
  rewardPackSlug?: string;
  rewardPackCount: number;
  rewardCraftingResources: CraftingResourceBundle;
  missionOverridesJson: MissionOverrides | Record<string, unknown>;
  isDraft?: boolean;
  authorId?: number | null;
  authorUsername?: string;
  isPublished?: boolean;
  isSandboxActive?: boolean;
  baseId?: number | null;
}

export interface Campaign {
  id: number;
  slug: string;
  title: string;
  description: string;
  isOpenBeta: boolean;
  missions: CampaignMission[];
}

export interface PlayerMissionProgress {
  playerId: number;
  missionId: number;
  completedAt: string;
  bestScoreJson: MissionBestScore | Record<string, unknown>;
}

export interface PlayerUnlockedClass {
  playerId: number;
  unitClassId: string;
  unlockedAt: string;
  sourceMissionId: number | null;
}

export interface MissionBestScore {
  elapsedSec: number;
  kills: number;
  losses: number;
  totalHarvested: number;
  totalStolen: number;
  winReason: string;
}

export interface CompleteMissionResult {
  missionId: number;
  victory: boolean;
  alreadyCompleted: boolean;
  newlyUnlockedClasses: string[];
  allUnlockedClasses: string[];
  grantedPackSlug?: string;
  grantedPackCount?: number;
  grantedResources?: CraftingResourceBundle;
  score: MissionBestScore;
}

export interface PlayerCampaignLoadout {
  loadoutId: number;
  playerId: number;
  campaignId: number;
  slotIndex: number;
  name: string;
  flagshipPilotId?: number;
  squads: SPASquadComp[];
  updatedAt?: string;
}

export interface CampaignRuntimeSnapshot {
  campaigns: Campaign[];
  characters: NarrativeCharacter[];
  cutscenes: Cutscene[];
  progress: PlayerMissionProgress[];
  unlockedClasses: PlayerUnlockedClass[];
  campaignLoadouts: PlayerCampaignLoadout[];
}

export interface LaunchCampaignMissionResponse {
  success: boolean;
  roomId: string;
  mode: 'pve';
  missionId: number;
  allowedUnitClassIds: string[];
}

export function normalizeCampaignCharacters(
  raw: NarrativeCharacter[] | null | undefined
): NarrativeCharacter[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((c) => ({
    ...c,
    expressions: Array.isArray(c.expressions) ? c.expressions : [],
  }));
}

export function normalizeCampaignCutscenes(raw: Cutscene[] | null | undefined): Cutscene[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((cs) => ({
    ...cs,
    beats: Array.isArray(cs.beats) ? cs.beats : [],
  }));
}

export function normalizeCampaignList(raw: Campaign[] | null | undefined): Campaign[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((camp) => ({
    ...camp,
    missions: Array.isArray(camp.missions)
      ? camp.missions.map((m) => ({
          ...m,
          allowedUnitClassIds: Array.isArray(m.allowedUnitClassIds) ? m.allowedUnitClassIds : [],
          rewardUnitClassIds: Array.isArray(m.rewardUnitClassIds) ? m.rewardUnitClassIds : [],
          rewardPackSlug: typeof m.rewardPackSlug === 'string' ? m.rewardPackSlug : '',
          rewardPackCount:
            typeof m.rewardPackCount === 'number' && Number.isFinite(m.rewardPackCount)
              ? Math.max(0, Math.round(m.rewardPackCount))
              : 0,
          rewardCraftingResources: {
            tier1: Math.max(0, Math.round(Number(m.rewardCraftingResources?.tier1 ?? 0) || 0)),
            tier2: Math.max(0, Math.round(Number(m.rewardCraftingResources?.tier2 ?? 0) || 0)),
            tier3: Math.max(0, Math.round(Number(m.rewardCraftingResources?.tier3 ?? 0) || 0)),
          },
        }))
      : [],
  }));
}

export async function fetchCampaignRuntime(): Promise<CampaignRuntimeSnapshot> {
  const res = await fetch(`${getApiBaseUrl()}/api/campaign/runtime`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to load campaign runtime'));
  }
  const data = (await res.json()) as CampaignRuntimeSnapshot;
  return {
    campaigns: normalizeCampaignList(data.campaigns),
    characters: normalizeCampaignCharacters(data.characters),
    cutscenes: normalizeCampaignCutscenes(data.cutscenes),
    progress: Array.isArray(data.progress) ? data.progress : [],
    unlockedClasses: Array.isArray(data.unlockedClasses) ? data.unlockedClasses : [],
    campaignLoadouts: Array.isArray(data.campaignLoadouts)
      ? data.campaignLoadouts.map((l) => ({
          ...l,
          squads: Array.isArray(l.squads) ? l.squads : [],
        }))
      : [],
  };
}

export async function savePlayerCampaignLoadout(req: {
  campaignId: number;
  slotIndex: number;
  name: string;
  flagshipPilotId?: number;
  squads: SPASquadComp[];
}): Promise<{ success: boolean; loadout: PlayerCampaignLoadout }> {
  const res = await fetch(`${getApiBaseUrl()}/api/campaign/loadouts`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to save campaign loadout'));
  }
  return (await res.json()) as { success: boolean; loadout: PlayerCampaignLoadout };
}

export async function launchCampaignMission(
  missionId: number,
  loadout?: SPAPlayerLoadout | null,
  testMode = false
): Promise<LaunchCampaignMissionResponse> {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/api/campaign/missions/launch`,
    {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        missionId,
        loadout: loadout || undefined,
        testMode,
      }),
    },
    15_000,
    'Timed out launching campaign mission. Please retry.'
  );
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to launch campaign mission'));
  }
  return (await res.json()) as LaunchCampaignMissionResponse;
}

export async function fetchCampaignRoomResult(
  roomId: string
): Promise<{ ready: boolean; result: CompleteMissionResult | null }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/campaign/rooms/result?roomId=${encodeURIComponent(roomId)}`,
    { headers: getAuthHeaders() }
  );
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to fetch campaign mission result'));
  }
  const data = (await res.json()) as { ready: boolean; result: CompleteMissionResult | null };
  return {
    ready: Boolean(data?.ready),
    result: data?.result
      ? {
          ...data.result,
          newlyUnlockedClasses: Array.isArray(data.result.newlyUnlockedClasses)
            ? data.result.newlyUnlockedClasses
            : [],
          allUnlockedClasses: Array.isArray(data.result.allUnlockedClasses)
            ? data.result.allUnlockedClasses
            : [],
        }
      : null,
  };
}
