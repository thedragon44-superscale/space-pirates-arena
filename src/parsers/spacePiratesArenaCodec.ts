// src/parsers/spacePiratesArenaCodec.ts
import { Builder, ByteBuffer } from 'flatbuffers';
import { AIDifficulty } from '../generated/space-pirates-arena/aidifficulty';
import { ArenaEventKind } from '../generated/space-pirates-arena/arena-event-kind';
import { CardinalSeat } from '../generated/space-pirates-arena/cardinal-seat';
import { ClientActionType } from '../generated/space-pirates-arena/client-action-type';
import { CombatFxKind } from '../generated/space-pirates-arena/combat-fx-kind';
import { EliminationReason } from '../generated/space-pirates-arena/elimination-reason';
import { EnvComponentKind } from '../generated/space-pirates-arena/env-component-kind';
import { EnvObjectType } from '../generated/space-pirates-arena/env-object-type';
import { FieldKind } from '../generated/space-pirates-arena/field-kind';
import { FlagshipNavMode } from '../generated/space-pirates-arena/flagship-nav-mode';
import { Hull } from '../generated/space-pirates-arena/hull';
import { MatchPhase } from '../generated/space-pirates-arena/match-phase';
import { PayloadKind } from '../generated/space-pirates-arena/payload-kind';
import { PracticeAction } from '../generated/space-pirates-arena/practice-action';
import { PracticeCommand } from '../generated/space-pirates-arena/practice-command';
import { PracticeDeployScope } from '../generated/space-pirates-arena/practice-deploy-scope';
import { PracticeEnemyAIState } from '../generated/space-pirates-arena/practice-enemy-aistate';
import { PracticeRoomConfig } from '../generated/space-pirates-arena/practice-room-config';
import { PracticeSlotSpec } from '../generated/space-pirates-arena/practice-slot-spec';
import { PracticeSpawnPattern } from '../generated/space-pirates-arena/practice-spawn-pattern';
import { PracticeSurvivalMode } from '../generated/space-pirates-arena/practice-survival-mode';
import { PracticeSurvivalScope } from '../generated/space-pirates-arena/practice-survival-scope';
import { PracticeTelemetryDelta } from '../generated/space-pirates-arena/practice-telemetry-delta';
import { PracticeWaveSpec } from '../generated/space-pirates-arena/practice-wave-spec';
import { ProjKind } from '../generated/space-pirates-arena/proj-kind';
import { ResourceType } from '../generated/space-pirates-arena/resource-type';
import { SeatKind } from '../generated/space-pirates-arena/seat-kind';
import { Shields } from '../generated/space-pirates-arena/shields';
import { SkirmishMode } from '../generated/space-pirates-arena/skirmish-mode';
import { SnapshotKind } from '../generated/space-pirates-arena/snapshot-kind';
import { SPAArenaEvent } from '../generated/space-pirates-arena/spaarena-event';
import { SPACargoDrop } from '../generated/space-pirates-arena/spacargo-drop';
import { SPAClientAction } from '../generated/space-pirates-arena/spaclient-action';
import { SPACombatFxEvent } from '../generated/space-pirates-arena/spacombat-fx-event';
import { SPACommsEvent } from '../generated/space-pirates-arena/spacomms-event';
import { SPACompactBeam } from '../generated/space-pirates-arena/spacompact-beam';
import { SPACompactField } from '../generated/space-pirates-arena/spacompact-field';
import { SPACompactProjectile } from '../generated/space-pirates-arena/spacompact-projectile';
import { SPACompactSeat } from '../generated/space-pirates-arena/spacompact-seat';
import { SPACompactUnit } from '../generated/space-pirates-arena/spacompact-unit';
import { SPAEnvComponent } from '../generated/space-pirates-arena/spaenv-component';
import { SPAEnvObject } from '../generated/space-pirates-arena/spaenv-object';
import { SPAEnvPose } from '../generated/space-pirates-arena/spaenv-pose';
import { SPAProjectile } from '../generated/space-pirates-arena/spaprojectile';
import { SPASeatState } from '../generated/space-pirates-arena/spaseat-state';
import { SPAServerState } from '../generated/space-pirates-arena/spaserver-state';
import { SPAUnit } from '../generated/space-pirates-arena/spaunit';
import { Vec2 } from '../generated/space-pirates-arena/vec2';
import { WinReason } from '../generated/space-pirates-arena/win-reason';

export {
  AIDifficulty,
  ArenaEventKind,
  CardinalSeat,
  ClientActionType,
  CombatFxKind,
  EliminationReason,
  EnvComponentKind,
  EnvObjectType,
  FieldKind,
  FlagshipNavMode,
  MatchPhase,
  PayloadKind,
  PracticeAction,
  PracticeDeployScope,
  PracticeEnemyAIState,
  PracticeSpawnPattern,
  PracticeSurvivalMode,
  PracticeSurvivalScope,
  ProjKind,
  ResourceType,
  SeatKind,
  SkirmishMode,
  SnapshotKind,
  WinReason,
};



export interface SPAVec2 {
  x: number;
  y: number;
}

export interface SPAQuadrantVitals {
  front: number;
  rear: number;
  port: number;
  starboard: number;
}

export interface SPAUnitSnapshot {
  id: string;
  unitType: string;
  ownerId: string;
  seatIndex: number;
  isBase: boolean;
  unifiedVitals: boolean;
  isHarvester: boolean;
  isCommandShip: boolean;
  pos: SPAVec2;
  vel: SPAVec2;
  angle: number;
  shields: SPAQuadrantVitals;
  hull: SPAQuadrantVitals;
  unifiedShield: number;
  unifiedHull: number;
  shieldBase: number;
  hullBase: number;
  isFiring: boolean;
  isStealthed: boolean;
  isSquadLeader: boolean;
  squadId: number;
  battalionId: number;
  aiState: string;
  resourceType: ResourceType;
  cargoHeld: number;
  cargoCapacity: number;
  carryingStolen: boolean;
  visualPreset: string;
  cosmeticSkinId?: number;
  cosmeticLiveryId?: number;
  cosmeticTrailId?: number;
  cosmeticShieldId?: number;
  cosmeticKitId?: number;
  manualControl?: boolean;
}

export interface SPAProjectileSnapshot {
  id: string;
  ownerId: string;
  seatIndex: number;
  projType: string;
  pos: SPAVec2;
  vel: SPAVec2;
  cosmeticKitId?: number;
  payloadKind?: PayloadKind;
}

export interface SPACryoCloudSnapshot {
  id: number;
  ownerId: string;
  seatIndex: number;
  pos: SPAVec2;
  radius: number;
  remainingTicks: number;
  maxTicks: number;
}

export interface SPACompactBeamSnapshot {
  seatIndex: number;
  payloadKind: PayloadKind;
  cosmeticKitId: number;
  start: SPAVec2;
  end: SPAVec2;
  intensityQ8: number;
  flags: number;
}

export interface SPACompactFieldSnapshot {
  id: number;
  seatIndex: number;
  fieldKind: FieldKind;
  flags: number;
  pos: SPAVec2;
  radius: number;
  lifeRatio: number;
}

export interface SPACombatFxEventSnapshot {
  fxKind: CombatFxKind;
  seatIndex: number;
  cosmeticKitId: number;
  pos: SPAVec2;
  aux: SPAVec2;
}

export interface SPACargoDropSnapshot {
  id: number;
  pos: SPAVec2;
  amount: number;
  resourceType: ResourceType;
  originalSeatIndex: number;
  remainingTicks: number;
  maxTicks: number;
  colorHex: string;
}

export interface SPAEnvComponentSnapshot {
  id: number;
  kind: EnvComponentKind;
  pos: SPAVec2;
  vel: SPAVec2;
  radius: number;
  innerRadius: number;
  isNode: boolean;
  resourceType: ResourceType;
  colorHex: string;
  localDx?: number;
  localDy?: number;
}

export interface SPAEnvObjectSnapshot {
  id: number;
  blueprintId: number;
  objectType: EnvObjectType;
  pos: SPAVec2;
  vel: SPAVec2;
  angle: number;
  boundingRadius: number;
  parentObjectId: number;
  orbitRadius: number;
  components: SPAEnvComponentSnapshot[];
}

export interface SPASeatSnapshot {
  seatIndex: number;
  kind: SeatKind;
  occupied: boolean;
  playerId: number;
  username: string;
  aiDifficulty: AIDifficulty;
  aiPresetKey: string;
  loadoutSlot: number;
  loadoutName: string;
  resourceCurrent: number;
  resourceMax: number;
  inTransitCargo: number;
  baseShield: number;
  baseShieldMax: number;
  baseHull: number;
  baseHullMax: number;
  baseAlive: boolean;
  eliminated: boolean;
  eliminationReason: EliminationReason;
  activeUnitCount: number;
  activeHarvesterCount: number;
  minDeployCost: number;
  totalHarvested: number;
  totalStolen: number;
  kills: number;
  losses: number;
  aiCommanderId: number;
  seriesWins: number;
  characterId: number;
  anchorPos: SPAVec2;
  anchorAvailable: boolean;
  baseVisualPreset: string;
  flagshipNavMode: FlagshipNavMode;
  isReady: boolean;
  flagshipAlive: boolean;
  cosmeticSkinId?: number;
  cosmeticLiveryId?: number;
  cosmeticTrailId?: number;
  cosmeticShieldId?: number;
  cosmeticKitId?: number;
  flagshipPilotId?: number;
  teamId?: number;
  duelSlots?: Array<{ unitClass: string; pilotId: number }>;
}

export interface SPAArenaEventSnapshot {
  eventId: number;
  kind: ArenaEventKind;
  seatIndex: number;
  targetSeatIndex: number;
  pos: SPAVec2;
  amount: number;
  resourceType: ResourceType;
  label: string;
}

export interface SPACommsEventSnapshot {
  eventId: number;
  triggerKey: string;
  characterId: number;
  expressionTag: string;
  dialogueText: string;
  audioPath: string;
  priority: number;
  durationMs: number;
  characterName: string;
  frameStyle: string;
  portraitPath: string;
  side: 'ally' | 'enemy' | string;
  framingJson?: string;
}

export interface PracticeSlotSpecInput {
  unitTemplateId: string;
  pilotId?: string;
  slotIndex: number;
}

export interface PracticeWaveSpecInput {
  presetId?: string;
  unitTemplateId?: string;
  count?: number;
  spawnPattern?: PracticeSpawnPattern;
  aiState?: PracticeEnemyAIState;
  spawnX?: number;
  spawnY?: number;
}

export interface PracticeRoomConfigInput {
  mapId?: string;
  deployScope: PracticeDeployScope;
  soloUnitTemplateId?: string;
  soloPilotId?: string;
  squadSlots?: PracticeSlotSpecInput[];
  fleetPresetId?: string;
  initialControlSlotIdx?: number;
  enforceChainOfCommand?: boolean;
}

export interface PracticeCommandInput {
  action: PracticeAction;
  wave?: PracticeWaveSpecInput;
  survivalMode?: PracticeSurvivalMode;
  survivalScope?: PracticeSurvivalScope;
  flagValue?: boolean;
  targetEntityId?: number;
  doctrine?: string;
  roomConfig?: PracticeRoomConfigInput;
}

export interface PracticeTelemetrySnapshot {
  dpsDealt: number;
  dpsTaken: number;
  hitAccuracyPct: number;
  lastTtkMs: number;
  activeEnemyCount: number;
  waveLoopCountdownMs: number;
  deployScope: PracticeDeployScope;
  survivalMode: PracticeSurvivalMode;
  guestSurvivalMode: PracticeSurvivalMode;
  survivalScope: PracticeSurvivalScope;
  infAmmo: boolean;
  aiFrozen: boolean;
  waveLoopEnabled: boolean;
  deployCapUncapped: boolean;
  enforceChainOfCommand: boolean;
  controlledEntityId: number;
  activeSquadDoctrine: string;
  squadSlotEntityIds: number[];
}

export interface SPAServerStateSnapshot {
  tick: number;
  roomId: string;
  matchMode: string;
  phase: MatchPhase;
  countdownTicks: number;
  elapsedTicks: number;
  winnerSeatIndex: number;
  winnerTeamId?: number;
  winReason: WinReason;
  arenaWidth: number;
  arenaHeight: number;
  maxResourceMeter: number;
  maxActiveUnitsPerSeat: number;
  mapId: number;
  matchTimeRemainingSec: number;
  hostSeatIndex: number;
  roundNumber: number;
  allowInstantRematch: boolean;
  cornerBaseMargin: number;
  campaignMissionId: number;
  skirmishMode: SkirmishMode;
  bgmTrack: string;
  readyCountdownSec: number;
  gameModeKey: string;
  hostPlayerId: number;
  roomOpen: boolean;
  units: SPAUnitSnapshot[];
  projectiles: SPAProjectileSnapshot[];
  cryoClouds: SPACryoCloudSnapshot[];
  beams: SPACompactBeamSnapshot[];
  fields: SPACompactFieldSnapshot[];
  fxEvents: SPACombatFxEventSnapshot[];
  cargoDrops: SPACargoDropSnapshot[];
  seats: SPASeatSnapshot[];
  events: SPAArenaEventSnapshot[];
  commsEvents: SPACommsEventSnapshot[];
  envObjects: SPAEnvObjectSnapshot[];
  envVersion?: number;
  practiceTelemetry?: PracticeTelemetrySnapshot | null;
}

export interface SPAClientActionParams {
  action: ClientActionType;
  playerId?: number;
  seatIndex?: number;
  seatKind?: SeatKind;
  aiDifficulty?: AIDifficulty;
  aiPresetKey?: string;
  loadoutSlot?: number;
  unitType?: string;
  compId?: number;
  mapId?: number;
  aiCommanderId?: number;
  characterId?: number;
  skirmishMode?: SkirmishMode;
  flagshipNavMode?: FlagshipNavMode;
  ackTick?: number;
  bgmTrack?: string;
  ready?: boolean;
  gameModeKey?: string;
  roomOpen?: boolean;
  moveForward?: number;
  moveStrafe?: number;
  aimX?: number;
  aimY?: number;
  manualFire?: boolean;
  hasAim?: boolean;
  teamId?: number;
  practiceConfig?: PracticeRoomConfigInput;
  practiceCommand?: PracticeCommandInput;
  duelSlots?: PracticeSlotSpecInput[];
}

// Compact unit bitmask constants (matching backend/internal/game/spacePiratesArena/spa_types.go)
const COMPACT_FLAG_IS_BASE = 1 << 0;
const COMPACT_FLAG_UNIFIED_VITALS = 1 << 1;
const COMPACT_FLAG_IS_HARVESTER = 1 << 2;
const COMPACT_FLAG_IS_COMMAND_SHIP = 1 << 3;
const COMPACT_FLAG_IS_FIRING = 1 << 4;
const COMPACT_FLAG_IS_STEALTHED = 1 << 5;
const COMPACT_FLAG_IS_SQUAD_LEADER = 1 << 6;
const COMPACT_FLAG_CARRYING_STOLEN = 1 << 7;
const COMPACT_FLAG_IS_HARVESTING = 1 << 8;
const COMPACT_FLAG_MANUAL_CONTROL = 1 << 9;

const PROJ_KIND_STRINGS: readonly string[] = [
  'laser',
  'torpedo',
  'cryo',
  'railgun',
  'rotary',
  'ion',
  'plasma',
  'flak',
  'vortex_mine',
  'phase_dart',
  'nanite_pod',
];

/**
 * Per-socket cache of static room metadata, unitTypeTable, static seat profiles,
 * and baked envObjects so lean Delta ticks merge cleanly into SPAServerStateSnapshot.
 */
export class SPAClientStateCache {
  hasFullSync = false;
  roomId = '';
  matchMode = 'pve';
  arenaWidth = 3200;
  arenaHeight = 1800;
  maxResourceMeter = 5000;
  maxActiveUnitsPerSeat = 40;
  mapId = 0;
  hostSeatIndex = -1;
  roundNumber = 0;
  allowInstantRematch = true;
  cornerBaseMargin = 175;
  campaignMissionId = 0;
  skirmishMode = SkirmishMode.BaseDefense;
  bgmTrack = '';
  readyCountdownSec = 0;
  gameModeKey = 'base_defense';
  hostPlayerId = 0;
  roomOpen = true;
  unitTypeTable: string[] = [];
  seats: SPASeatSnapshot[] = [];
  envById = new Map<number, SPAEnvObjectSnapshot>();
  envArray: SPAEnvObjectSnapshot[] = [];
  envVersion = 0;

  reset(): void {
    this.hasFullSync = false;
    this.hostSeatIndex = -1;
    this.hostPlayerId = 0;
    this.roomOpen = true;
    this.bgmTrack = '';
    this.readyCountdownSec = 0;
    this.gameModeKey = 'base_defense';
    this.unitTypeTable = [];
    this.seats = [];
    this.envById.clear();
    this.envArray = [];
    this.envVersion++;
  }
}

// Reusable FlatBuffers accessor objects (zero per-frame wrapper allocations at 60Hz)
const _root = new SPAServerState();
const _peekRoot = new SPAServerState();
const _unit = new SPAUnit();
const _compactUnit = new SPACompactUnit();
const _proj = new SPAProjectile();
const _compactProj = new SPACompactProjectile();
const _compactBeam = new SPACompactBeam();
const _compactField = new SPACompactField();
const _combatFx = new SPACombatFxEvent();
const _compactSeat = new SPACompactSeat();
const _envPose = new SPAEnvPose();
const _drop = new SPACargoDrop();
const _envObj = new SPAEnvObject();
const _envComp = new SPAEnvComponent();
const _seat = new SPASeatState();
const _event = new SPAArenaEvent();
const _comms = new SPACommsEvent();
const _pos = new Vec2();
const _vel = new Vec2();
const _shields = new Shields();
const _hull = new Hull();
const _practiceTelemetry = new PracticeTelemetryDelta();
const _duelSlot = new PracticeSlotSpec();

function decodePracticeTelemetry(
  state: SPAServerState
): PracticeTelemetrySnapshot | null {
  const pt = state.practiceTelemetry(_practiceTelemetry);
  if (!pt) {
    return null;
  }
  const slotLen = pt.squadSlotEntityIdsLength();
  const squadSlotEntityIds: number[] = new Array(slotLen);
  for (let i = 0; i < slotLen; i++) {
    squadSlotEntityIds[i] = pt.squadSlotEntityIds(i) ?? 0;
  }
  return {
    dpsDealt: pt.dpsDealt(),
    dpsTaken: pt.dpsTaken(),
    hitAccuracyPct: pt.hitAccuracyPct(),
    lastTtkMs: pt.lastTtkMs(),
    activeEnemyCount: pt.activeEnemyCount(),
    waveLoopCountdownMs: pt.waveLoopCountdownMs(),
    deployScope: pt.deployScope(),
    survivalMode: pt.survivalMode(),
    guestSurvivalMode: pt.guestSurvivalMode(),
    survivalScope: pt.survivalScope(),
    infAmmo: pt.infAmmo(),
    aiFrozen: pt.aiFrozen(),
    waveLoopEnabled: pt.waveLoopEnabled(),
    deployCapUncapped: pt.deployCapUncapped(),
    enforceChainOfCommand: pt.enforceChainOfCommand(),
    controlledEntityId: pt.controlledEntityId(),
    activeSquadDoctrine: pt.activeSquadDoctrine() || '',
    squadSlotEntityIds,
  };
}

/**
 * Zero-allocation O(1) header inspection used by ws.onmessage coalescing so Full Sync
 * and env-mutation Delta frames are never silently dropped behind routine pose Deltas.
 */
export function peekSPAServerStateImportance(
  buffer: ArrayBuffer | Uint8Array
): { isFull: boolean; hasEnvMutation: boolean } {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < 8) {
    return { isFull: false, hasEnvMutation: false };
  }
  try {
    const bb = new ByteBuffer(bytes);
    const state = SPAServerState.getRootAsSPAServerState(bb, _peekRoot);
    const isFull = state.snapshotKind() === SnapshotKind.Full;
    const hasEnvMutation =
      !isFull &&
      (state.envObjectsLength() > 0 ||
        state.removedEnvIdsLength() > 0 ||
        state.eventsLength() > 0 ||
        state.commsEventsLength() > 0);
    return { isFull, hasEnvMutation };
  } catch {
    return { isFull: false, hasEnvMutation: false };
  }
}

function decodeEnvObjectsFromState(state: SPAServerState): SPAEnvObjectSnapshot[] {
  const envLen = state.envObjectsLength();
  const envObjects: SPAEnvObjectSnapshot[] = new Array(envLen);
  for (let i = 0; i < envLen; i++) {
    const eo = state.envObjects(i, _envObj)!;
    const ePos = eo.pos(_pos);
    const eVel = eo.vel(_vel);
    const ox = ePos ? ePos.x() : 0;
    const oy = ePos ? ePos.y() : 0;
    const ovx = eVel ? eVel.x() : 0;
    const ovy = eVel ? eVel.y() : 0;
    const angle = eo.angle();
    const cosNeg = Math.cos(-angle);
    const sinNeg = Math.sin(-angle);

    const cLen = eo.componentsLength();
    const components: SPAEnvComponentSnapshot[] = new Array(cLen);
    for (let j = 0; j < cLen; j++) {
      const ec = eo.components(j, _envComp)!;
      const cPos = ec.pos(_pos);
      const cVel = ec.vel(_vel);
      const cx = cPos ? cPos.x() : 0;
      const cy = cPos ? cPos.y() : 0;
      let localDx = ec.localDx();
      let localDy = ec.localDy();
      if (localDx === 0 && localDy === 0 && (cx !== ox || cy !== oy)) {
        const dx = cx - ox;
        const dy = cy - oy;
        localDx = dx * cosNeg - dy * sinNeg;
        localDy = dx * sinNeg + dy * cosNeg;
      }
      components[j] = {
        id: ec.id(),
        kind: ec.kind(),
        pos: { x: cx, y: cy },
        vel: { x: cVel ? cVel.x() : 0, y: cVel ? cVel.y() : 0 },
        radius: ec.radius(),
        innerRadius: ec.innerRadius(),
        isNode: ec.isNode(),
        resourceType: ec.resourceType(),
        colorHex: ec.colorHex() || '',
        localDx,
        localDy,
      };
    }

    envObjects[i] = {
      id: eo.id(),
      blueprintId: eo.blueprintId(),
      objectType: eo.objectType(),
      pos: { x: ox, y: oy },
      vel: { x: ovx, y: ovy },
      angle,
      boundingRadius: eo.boundingRadius(),
      parentObjectId: eo.parentObjectId(),
      orbitRadius: eo.orbitRadius(),
      components,
    };
  }
  return envObjects;
}

function decodeSharedSparseVectors(state: SPAServerState) {
  const cryoClouds: SPACryoCloudSnapshot[] = [];

  // Active Raycast Beams (inline 24B structs)
  const beamLen = state.beamsLength();
  const beams: SPACompactBeamSnapshot[] = new Array(beamLen);
  for (let i = 0; i < beamLen; i++) {
    const bm = state.beams(i, _compactBeam)!;
    const st = bm.start(_pos);
    const en = bm.end(_vel);
    beams[i] = {
      seatIndex: bm.seatIndex(),
      payloadKind: bm.payloadKind(),
      cosmeticKitId: bm.cosmeticKitId(),
      start: { x: st ? st.x() : 0, y: st ? st.y() : 0 },
      end: { x: en ? en.x() : 0, y: en ? en.y() : 0 },
      intensityQ8: bm.intensityQ8(),
      flags: bm.flags(),
    };
  }

  // Unified Tactical Fields (inline 24B structs)
  const fieldLen = state.fieldsLength();
  const fields: SPACompactFieldSnapshot[] = new Array(fieldLen);
  for (let i = 0; i < fieldLen; i++) {
    const f = state.fields(i, _compactField)!;
    const pos = f.pos(_pos);
    fields[i] = {
      id: f.id(),
      seatIndex: f.seatIndex(),
      fieldKind: f.fieldKind(),
      flags: f.flags(),
      pos: { x: pos ? pos.x() : 0, y: pos ? pos.y() : 0 },
      radius: f.radius(),
      lifeRatio: f.lifeRatioQ16() / 65535,
    };
  }

  // Transient Combat Impact FX Events (inline 20B structs)
  const fxLen = state.fxEventsLength();
  const fxEvents: SPACombatFxEventSnapshot[] = new Array(fxLen);
  for (let i = 0; i < fxLen; i++) {
    const fx = state.fxEvents(i, _combatFx)!;
    const pos = fx.pos(_pos);
    const aux = fx.aux(_vel);
    fxEvents[i] = {
      fxKind: fx.fxKind(),
      seatIndex: fx.seatIndex(),
      cosmeticKitId: fx.cosmeticKitId(),
      pos: { x: pos ? pos.x() : 0, y: pos ? pos.y() : 0 },
      aux: { x: aux ? aux.x() : 0, y: aux ? aux.y() : 0 },
    };
  }

  // Stealable Cargo Drops
  const dropLen = state.cargoDropsLength();
  const cargoDrops: SPACargoDropSnapshot[] = new Array(dropLen);
  for (let i = 0; i < dropLen; i++) {
    const d = state.cargoDrops(i, _drop)!;
    const pos = d.pos(_pos);
    cargoDrops[i] = {
      id: d.id(),
      pos: { x: pos ? pos.x() : 0, y: pos ? pos.y() : 0 },
      amount: d.amount(),
      resourceType: d.resourceType(),
      originalSeatIndex: d.originalSeatIndex(),
      remainingTicks: d.remainingTicks(),
      maxTicks: d.maxTicks(),
      colorHex: d.colorHex() || '',
    };
  }

  // Arena Events
  const evLen = state.eventsLength();
  const events: SPAArenaEventSnapshot[] = new Array(evLen);
  for (let i = 0; i < evLen; i++) {
    const ev = state.events(i, _event)!;
    const pos = ev.pos(_pos);
    events[i] = {
      eventId: Number(ev.eventId()),
      kind: ev.kind(),
      seatIndex: ev.seatIndex(),
      targetSeatIndex: ev.targetSeatIndex(),
      pos: { x: pos ? pos.x() : 0, y: pos ? pos.y() : 0 },
      amount: ev.amount(),
      resourceType: ev.resourceType(),
      label: ev.label() || '',
    };
  }

  // Comms Events
  const commsLen = state.commsEventsLength();
  const commsEvents: SPACommsEventSnapshot[] = new Array(commsLen);
  for (let i = 0; i < commsLen; i++) {
    const ce = state.commsEvents(i, _comms)!;
    commsEvents[i] = {
      eventId: Number(ce.eventId()),
      triggerKey: ce.triggerKey() || '',
      characterId: ce.characterId(),
      expressionTag: ce.expressionTag() || 'neutral',
      dialogueText: ce.dialogueText() || '',
      audioPath: ce.audioPath() || '',
      priority: ce.priority(),
      durationMs: ce.durationMs() || 4000,
      characterName: ce.characterName() || '',
      frameStyle: ce.frameStyle() || 'corsair',
      portraitPath: ce.portraitPath() || '',
      side: ce.side() || 'ally',
      framingJson: ce.framingJson() || '',
    };
  }

  return { cryoClouds, beams, fields, fxEvents, cargoDrops, events, commsEvents };
}

export function decodeSPAServerState(
  buffer: ArrayBuffer | Uint8Array,
  cache?: SPAClientStateCache
): SPAServerStateSnapshot | null {
  try {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (bytes.byteLength < 8) {
      return null;
    }

    const bb = new ByteBuffer(bytes);
    const state = SPAServerState.getRootAsSPAServerState(bb, _root);

    if (state.snapshotKind() === SnapshotKind.Delta) {
      if (!cache || !cache.hasFullSync) {
        return null;
      }
      return decodeDeltaServerState(state, cache);
    }

    return decodeFullServerState(state, cache);
  } catch (err) {
    console.error('[SPA CODEC] Failed to decode SPAServerState:', err);
    return null;
  }
}

function decodeDeltaServerState(
  state: SPAServerState,
  cache: SPAClientStateCache
): SPAServerStateSnapshot {
  // 1. Merge compact seats with cached static seat metadata
  const cSeatsLen = state.compactSeatsLength();
  const seats: SPASeatSnapshot[] = new Array(Math.max(cache.seats.length, cSeatsLen));
  for (let i = 0; i < seats.length; i++) {
    const base = cache.seats[i];
    if (i < cSeatsLen) {
      const cs = state.compactSeats(i, _compactSeat)!;
      if (base) {
        seats[i] = {
          ...base,
          baseAlive: cs.baseAlive(),
          eliminated: cs.eliminated(),
          eliminationReason: cs.eliminationReason(),
          flagshipNavMode: cs.flagshipNavMode(),
          activeUnitCount: cs.activeUnitCount(),
          activeHarvesterCount: cs.activeHarvesterCount(),
          kills: cs.kills(),
          losses: cs.losses(),
          seriesWins: cs.seriesWins(),
          resourceCurrent: cs.resourceCurrent(),
          inTransitCargo: cs.inTransitCargo(),
          baseShield: cs.baseShield(),
          baseHull: cs.baseHull(),
          totalHarvested: cs.totalHarvested(),
          totalStolen: cs.totalStolen(),
        };
      } else {
        seats[i] = {
          seatIndex: cs.seatIndex(),
          kind: SeatKind.Closed,
          occupied: false,
          playerId: 0,
          username: '',
          aiDifficulty: AIDifficulty.Tactician,
          aiPresetKey: '',
          loadoutSlot: 0,
          loadoutName: '',
          resourceCurrent: cs.resourceCurrent(),
          resourceMax: cache.maxResourceMeter,
          inTransitCargo: cs.inTransitCargo(),
          baseShield: cs.baseShield(),
          baseShieldMax: 0,
          baseHull: cs.baseHull(),
          baseHullMax: 0,
          baseAlive: cs.baseAlive(),
          eliminated: cs.eliminated(),
          eliminationReason: cs.eliminationReason(),
          activeUnitCount: cs.activeUnitCount(),
          activeHarvesterCount: cs.activeHarvesterCount(),
          minDeployCost: 0,
          totalHarvested: cs.totalHarvested(),
          totalStolen: cs.totalStolen(),
          kills: cs.kills(),
          losses: cs.losses(),
          aiCommanderId: 0,
          seriesWins: cs.seriesWins(),
          characterId: 0,
          anchorPos: { x: 0, y: 0 },
          anchorAvailable: false,
          baseVisualPreset: '',
          flagshipNavMode: cs.flagshipNavMode(),
          isReady: false,
          flagshipAlive: false,
          cosmeticSkinId: 0,
          cosmeticLiveryId: 0,
          cosmeticTrailId: 0,
          cosmeticShieldId: 0,
          cosmeticKitId: 0,
        };
      }
    } else if (base) {
      seats[i] = base;
    }
  }
  cache.seats = seats;

  // 2. Compact Units (zero strings, zero vtables)
  const unitsLen = state.compactUnitsLength();
  const units: SPAUnitSnapshot[] = new Array(unitsLen);
  const typeTable = cache.unitTypeTable;
  for (let i = 0; i < unitsLen; i++) {
    const cu = state.compactUnits(i, _compactUnit)!;
    const pos = cu.pos(_pos);
    const vel = cu.vel(_vel);
    const flags = cu.flags();
    const seatIndex = cu.seatIndex();
    const isBase = (flags & COMPACT_FLAG_IS_BASE) !== 0;
    const unifiedVitals = (flags & COMPACT_FLAG_UNIFIED_VITALS) !== 0;
    const shieldBp = cu.shieldPctBp();
    const hasShield = shieldBp !== 65535;
    const hullBp = cu.hullPctBp();

    const unitType = typeTable[cu.unitTypeIdx()] || '';
    let shieldBase = hasShield ? 10000 : 0;
    let unifiedShield = hasShield ? shieldBp : 0;
    let hullBase = 10000;
    let unifiedHull = hullBp;
    let visualPreset = '';

    if (isBase && seatIndex >= 0 && seatIndex < seats.length) {
      const seat = seats[seatIndex];
      if (seat) {
        if (unitType !== 'flagship') {
          visualPreset = seat.baseVisualPreset || '';
        } else {
          if (seat.baseShieldMax > 0) {
            shieldBase = seat.baseShieldMax;
            unifiedShield = seat.baseShield;
          }
          if (seat.baseHullMax > 0) {
            hullBase = seat.baseHullMax;
            unifiedHull = seat.baseHull;
          }
        }
      }
    }

    units[i] = {
      id: `a${cu.id()}`,
      unitType,
      ownerId: '',
      seatIndex,
      isBase,
      unifiedVitals,
      isHarvester: (flags & COMPACT_FLAG_IS_HARVESTER) !== 0,
      isCommandShip: (flags & COMPACT_FLAG_IS_COMMAND_SHIP) !== 0,
      pos: { x: pos ? pos.x() : 0, y: pos ? pos.y() : 0 },
      vel: { x: vel ? vel.x() : 0, y: vel ? vel.y() : 0 },
      angle: cu.angle(),
      shields: {
        front: unifiedShield,
        rear: unifiedShield,
        port: unifiedShield,
        starboard: unifiedShield,
      },
      hull: {
        front: unifiedHull,
        rear: unifiedHull,
        port: unifiedHull,
        starboard: unifiedHull,
      },
      unifiedShield,
      unifiedHull,
      shieldBase,
      hullBase,
      isFiring: (flags & COMPACT_FLAG_IS_FIRING) !== 0,
      isStealthed: (flags & COMPACT_FLAG_IS_STEALTHED) !== 0,
      isSquadLeader: (flags & COMPACT_FLAG_IS_SQUAD_LEADER) !== 0,
      squadId: 0,
      battalionId: 0,
      aiState: (flags & COMPACT_FLAG_IS_HARVESTING) !== 0 ? 'HARVEST' : '',
      resourceType: cu.resourceType(),
      cargoHeld: cu.cargoHeld(),
      cargoCapacity: cu.cargoCapacity(),
      carryingStolen: (flags & COMPACT_FLAG_CARRYING_STOLEN) !== 0,
      visualPreset,
      cosmeticSkinId: cu.cosmeticSkinId(),
      cosmeticLiveryId: cu.cosmeticLiveryId(),
      cosmeticTrailId: cu.cosmeticTrailId(),
      cosmeticShieldId: cu.cosmeticShieldId(),
      cosmeticKitId: cu.cosmeticKitId(),
      manualControl: (flags & COMPACT_FLAG_MANUAL_CONTROL) !== 0,
    };
  }

  // 3. Compact Projectiles (inline 24 B structs)
  const projLen = state.compactProjectilesLength();
  const projectiles: SPAProjectileSnapshot[] = new Array(projLen);
  for (let i = 0; i < projLen; i++) {
    const cp = state.compactProjectiles(i, _compactProj)!;
    const pos = cp.pos(_pos);
    const vel = cp.vel(_vel);
    projectiles[i] = {
      id: '',
      ownerId: '',
      seatIndex: cp.seatIndex(),
      projType: PROJ_KIND_STRINGS[cp.projKind()] || 'laser',
      pos: { x: pos ? pos.x() : 0, y: pos ? pos.y() : 0 },
      vel: { x: vel ? vel.x() : 0, y: vel ? vel.y() : 0 },
      cosmeticKitId: cp.cosmeticKitId(),
      payloadKind: cp.payloadKind(),
    };
  }

  // 4. Incremental Env Objects: removals, newly spawned floaters, and moving poses
  // Only additions/removals change topology & GPU texture caches; routine envPoses mutate cached objects in place.
  let envTopologyDirty = false;
  const remLen = state.removedEnvIdsLength();
  if (remLen > 0) {
    for (let i = 0; i < remLen; i++) {
      const id = state.removedEnvIds(i);
      if (id !== null && cache.envById.delete(id)) {
        envTopologyDirty = true;
      }
    }
  }

  if (state.envObjectsLength() > 0) {
    const added = decodeEnvObjectsFromState(state);
    for (let i = 0; i < added.length; i++) {
      cache.envById.set(added[i].id, added[i]);
    }
    envTopologyDirty = true;
  }

  const poseLen = state.envPosesLength();
  if (poseLen > 0) {
    for (let i = 0; i < poseLen; i++) {
      const ep = state.envPoses(i, _envPose)!;
      const cached = cache.envById.get(ep.id());
      if (!cached) continue;
      const p = ep.pos(_pos);
      const v = ep.vel(_vel);
      const ox = p ? p.x() : cached.pos.x;
      const oy = p ? p.y() : cached.pos.y;
      const ovx = v ? v.x() : cached.vel.x;
      const ovy = v ? v.y() : cached.vel.y;
      const angle = ep.angle();
      cached.pos.x = ox;
      cached.pos.y = oy;
      cached.vel.x = ovx;
      cached.vel.y = ovy;
      cached.angle = angle;

      // Keep world-space component coordinates synchronized for moving objects (e.g., Singularity Rift rings)
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const comps = cached.components;
      for (let j = 0; j < comps.length; j++) {
        const c = comps[j];
        const ldx = c.localDx ?? 0;
        const ldy = c.localDy ?? 0;
        c.pos.x = ox + ldx * cosA - ldy * sinA;
        c.pos.y = oy + ldx * sinA + ldy * cosA;
        c.vel.x = ovx;
        c.vel.y = ovy;
      }
    }
  }

  if (envTopologyDirty) {
    cache.envArray = Array.from(cache.envById.values());
    cache.envVersion++;
  }

  // 5. Sparse dynamic entities & events
  const { cryoClouds, beams, fields, fxEvents, cargoDrops, events, commsEvents } =
    decodeSharedSparseVectors(state);

  return {
    tick: Number(state.tick()),
    roomId: cache.roomId,
    matchMode: cache.matchMode,
    phase: state.phase(),
    countdownTicks: state.countdownTicks(),
    elapsedTicks: Number(state.elapsedTicks()),
    winnerSeatIndex: state.winnerSeatIndex(),
    winnerTeamId: state.winnerTeamId(),
    winReason: state.winReason(),
    arenaWidth: cache.arenaWidth,
    arenaHeight: cache.arenaHeight,
    maxResourceMeter: cache.maxResourceMeter,
    maxActiveUnitsPerSeat: cache.maxActiveUnitsPerSeat,
    mapId: cache.mapId,
    matchTimeRemainingSec: state.matchTimeRemainingSec(),
    hostSeatIndex: cache.hostSeatIndex,
    roundNumber: cache.roundNumber,
    allowInstantRematch: cache.allowInstantRematch,
    cornerBaseMargin: cache.cornerBaseMargin,
    campaignMissionId: cache.campaignMissionId,
    skirmishMode: cache.skirmishMode,
    bgmTrack: cache.bgmTrack,
    readyCountdownSec: cache.readyCountdownSec,
    gameModeKey: cache.gameModeKey,
    hostPlayerId: cache.hostPlayerId,
    roomOpen: cache.roomOpen,
    units,
    projectiles,
    cryoClouds,
    beams,
    fields,
    fxEvents,
    cargoDrops,
    seats,
    events,
    commsEvents,
    envObjects: cache.envArray,
    envVersion: cache.envVersion,
    practiceTelemetry: decodePracticeTelemetry(state),
  };
}

function decodeFullServerState(
  state: SPAServerState,
  cache?: SPAClientStateCache
): SPAServerStateSnapshot {
  // 1. Units
  const unitsLen = state.unitsLength();
  const units: SPAUnitSnapshot[] = new Array(unitsLen);
  for (let i = 0; i < unitsLen; i++) {
    const u = state.units(i, _unit)!;
    const pos = u.pos(_pos);
    const vel = u.vel(_vel);
    const sh = u.shields(_shields);
    const hu = u.hull(_hull);

    units[i] = {
      id: u.id() || '',
      unitType: u.unitType() || '',
      ownerId: u.ownerId() || '',
      seatIndex: u.seatIndex(),
      isBase: u.isBase(),
      unifiedVitals: u.unifiedVitals(),
      isHarvester: u.isHarvester(),
      isCommandShip: u.isCommandShip(),
      pos: { x: pos ? pos.x() : 0, y: pos ? pos.y() : 0 },
      vel: { x: vel ? vel.x() : 0, y: vel ? vel.y() : 0 },
      angle: u.angle(),
      shields: {
        front: sh ? sh.front() : 0,
        rear: sh ? sh.rear() : 0,
        port: sh ? sh.port() : 0,
        starboard: sh ? sh.starboard() : 0,
      },
      hull: {
        front: hu ? hu.front() : 0,
        rear: hu ? hu.rear() : 0,
        port: hu ? hu.port() : 0,
        starboard: hu ? hu.starboard() : 0,
      },
      unifiedShield: u.unifiedShield(),
      unifiedHull: u.unifiedHull(),
      shieldBase: u.shieldBase(),
      hullBase: u.hullBase(),
      isFiring: u.isFiring(),
      isStealthed: u.isStealthed(),
      isSquadLeader: u.isSquadLeader(),
      squadId: u.squadId(),
      battalionId: u.battalionId(),
      aiState: u.aiState() || '',
      resourceType: u.resourceType(),
      cargoHeld: u.cargoHeld(),
      cargoCapacity: u.cargoCapacity(),
      carryingStolen: u.carryingStolen(),
      visualPreset: u.visualPreset() || '',
      cosmeticSkinId: u.cosmeticSkinId(),
      cosmeticLiveryId: u.cosmeticLiveryId(),
      cosmeticTrailId: u.cosmeticTrailId(),
      cosmeticShieldId: u.cosmeticShieldId(),
      cosmeticKitId: u.cosmeticKitId(),
      manualControl: u.manualControl(),
    };
  }

  // 2. Projectiles
  const projLen = state.projectilesLength();
  const projectiles: SPAProjectileSnapshot[] = new Array(projLen);
  for (let i = 0; i < projLen; i++) {
    const p = state.projectiles(i, _proj)!;
    const pos = p.pos(_pos);
    const vel = p.vel(_vel);

    projectiles[i] = {
      id: p.id() || '',
      ownerId: p.ownerId() || '',
      seatIndex: p.seatIndex(),
      projType: p.projType() || 'laser',
      pos: { x: pos ? pos.x() : 0, y: pos ? pos.y() : 0 },
      vel: { x: vel ? vel.x() : 0, y: vel ? vel.y() : 0 },
      cosmeticKitId: p.cosmeticKitId(),
    };
  }

  // 3. Sparse vectors
  const { cryoClouds, beams, fields, fxEvents, cargoDrops, events, commsEvents } =
    decodeSharedSparseVectors(state);

  // 4. Seats
  const seatsLen = state.seatsLength();
  const seats: SPASeatSnapshot[] = new Array(seatsLen);
  for (let i = 0; i < seatsLen; i++) {
    const s = state.seats(i, _seat)!;
    const anchor = s.anchorPos(_pos);
    const duelSlotsLen = s.duelSlotsLength();
    let duelSlots: Array<{ unitClass: string; pilotId: number }> | undefined;
    if (duelSlotsLen > 0) {
      duelSlots = new Array(duelSlotsLen);
      for (let j = 0; j < duelSlotsLen; j++) {
        const ds = s.duelSlots(j, _duelSlot)!;
        const rawPid = ds.pilotId();
        duelSlots[j] = {
          unitClass: ds.unitTemplateId() || '',
          pilotId: rawPid ? Number.parseInt(rawPid, 10) || 0 : 0,
        };
      }
    }
    seats[i] = {
      seatIndex: s.seatIndex(),
      kind: s.kind(),
      occupied: s.occupied(),
      playerId: s.playerId(),
      username: s.username() || '',
      aiDifficulty: s.aiDifficulty(),
      aiPresetKey: s.aiPresetKey() || '',
      loadoutSlot: s.loadoutSlot(),
      loadoutName: s.loadoutName() || '',
      resourceCurrent: s.resourceCurrent(),
      resourceMax: s.resourceMax(),
      inTransitCargo: s.inTransitCargo(),
      baseShield: s.baseShield(),
      baseShieldMax: s.baseShieldMax(),
      baseHull: s.baseHull(),
      baseHullMax: s.baseHullMax(),
      baseAlive: s.baseAlive(),
      eliminated: s.eliminated(),
      eliminationReason: s.eliminationReason(),
      activeUnitCount: s.activeUnitCount(),
      activeHarvesterCount: s.activeHarvesterCount(),
      minDeployCost: s.minDeployCost(),
      totalHarvested: s.totalHarvested(),
      totalStolen: s.totalStolen(),
      kills: s.kills(),
      losses: s.losses(),
      aiCommanderId: s.aiCommanderId(),
      seriesWins: s.seriesWins(),
      characterId: s.characterId(),
      anchorPos: { x: anchor ? anchor.x() : 0, y: anchor ? anchor.y() : 0 },
      anchorAvailable: s.anchorAvailable(),
      baseVisualPreset: s.baseVisualPreset() || '',
      flagshipNavMode: s.flagshipNavMode(),
      isReady: s.isReady(),
      flagshipAlive: s.flagshipAlive(),
      cosmeticSkinId: s.cosmeticSkinId(),
      cosmeticLiveryId: s.cosmeticLiveryId(),
      cosmeticTrailId: s.cosmeticTrailId(),
      cosmeticShieldId: s.cosmeticShieldId(),
      cosmeticKitId: s.cosmeticKitId(),
      flagshipPilotId: s.flagshipPilotId(),
      teamId: s.teamId(),
      duelSlots,
    };
  }

  // 5. Universal EnvObjects & nested EnvComponents
  const envObjects = decodeEnvObjectsFromState(state);

  const roomId = state.roomId() || '';
  const matchMode = state.matchMode() || 'pve';
  const arenaWidth = state.arenaWidth();
  const arenaHeight = state.arenaHeight();
  const maxResourceMeter = state.maxResourceMeter();
  const maxActiveUnitsPerSeat = state.maxActiveUnitsPerSeat();
  const mapId = state.mapId();
  const hostSeatIndex = state.hostSeatIndex();
  const roundNumber = state.roundNumber();
  const allowInstantRematch = state.allowInstantRematch();
  const cornerBaseMargin = state.cornerBaseMargin() || 175;
  const campaignMissionId = state.campaignMissionId() || 0;
  const skirmishMode = state.skirmishMode();
  const bgmTrack = state.bgmTrack() || '';
  const readyCountdownSec = state.readyCountdownSec() || 0;
  const gameModeKey = state.gameModeKey() || (skirmishMode === SkirmishMode.FlagshipBattle ? 'flagship_battle' : 'base_defense');
  const hostPlayerId = state.hostPlayerId() || 0;
  const roomOpen = state.roomOpen();

  let envVersion: number | undefined;
  if (cache) {
    cache.hasFullSync = true;
    cache.roomId = roomId;
    cache.matchMode = matchMode;
    cache.arenaWidth = arenaWidth;
    cache.arenaHeight = arenaHeight;
    cache.maxResourceMeter = maxResourceMeter;
    cache.maxActiveUnitsPerSeat = maxActiveUnitsPerSeat;
    cache.mapId = mapId;
    cache.hostSeatIndex = hostSeatIndex;
    cache.roundNumber = roundNumber;
    cache.allowInstantRematch = allowInstantRematch;
    cache.cornerBaseMargin = cornerBaseMargin;
    cache.campaignMissionId = campaignMissionId;
    cache.skirmishMode = skirmishMode;
    cache.bgmTrack = bgmTrack;
    cache.readyCountdownSec = readyCountdownSec;
    cache.gameModeKey = gameModeKey;
    cache.hostPlayerId = hostPlayerId;
    cache.roomOpen = roomOpen;

    const utLen = state.unitTypeTableLength();
    if (utLen > 0) {
      const table: string[] = new Array(utLen);
      for (let i = 0; i < utLen; i++) {
        table[i] = state.unitTypeTable(i) || '';
      }
      cache.unitTypeTable = table;
    }

    cache.seats = seats;
    cache.envById.clear();
    for (let i = 0; i < envObjects.length; i++) {
      cache.envById.set(envObjects[i].id, envObjects[i]);
    }
    cache.envArray = envObjects;
    cache.envVersion++;
    envVersion = cache.envVersion;
  }

  return {
    tick: Number(state.tick()),
    roomId,
    matchMode,
    phase: state.phase(),
    countdownTicks: state.countdownTicks(),
    elapsedTicks: Number(state.elapsedTicks()),
    winnerSeatIndex: state.winnerSeatIndex(),
    winnerTeamId: state.winnerTeamId(),
    winReason: state.winReason(),
    arenaWidth,
    arenaHeight,
    maxResourceMeter,
    maxActiveUnitsPerSeat,
    mapId,
    matchTimeRemainingSec: state.matchTimeRemainingSec(),
    hostSeatIndex,
    roundNumber,
    allowInstantRematch,
    cornerBaseMargin,
    campaignMissionId,
    skirmishMode,
    bgmTrack,
    readyCountdownSec,
    gameModeKey,
    hostPlayerId,
    roomOpen,
    units,
    projectiles,
    cryoClouds,
    beams,
    fields,
    fxEvents,
    cargoDrops,
    seats,
    events,
    commsEvents,
    envObjects,
    envVersion,
    practiceTelemetry: decodePracticeTelemetry(state),
  };
}

function buildPracticeSlotOffsets(
  builder: Builder,
  slots: PracticeSlotSpecInput[]
): number[] {
  const slotOffsets: number[] = [];
  for (let i = 0; i < Math.min(slots.length, 5); i++) {
    const s = slots[i];
    const uOff = s.unitTemplateId ? builder.createString(s.unitTemplateId) : 0;
    const pOff = s.pilotId ? builder.createString(s.pilotId) : 0;
    PracticeSlotSpec.startPracticeSlotSpec(builder);
    if (uOff) PracticeSlotSpec.addUnitTemplateId(builder, uOff);
    if (pOff) PracticeSlotSpec.addPilotId(builder, pOff);
    PracticeSlotSpec.addSlotIndex(builder, s.slotIndex & 0xff);
    slotOffsets.push(PracticeSlotSpec.endPracticeSlotSpec(builder));
  }
  return slotOffsets;
}

function buildPracticeRoomConfig(
  builder: Builder,
  cfg: PracticeRoomConfigInput
): number {
  const mapIdOff = cfg.mapId ? builder.createString(cfg.mapId) : 0;
  const soloUnitOff = cfg.soloUnitTemplateId
    ? builder.createString(cfg.soloUnitTemplateId)
    : 0;
  const soloPilotOff = cfg.soloPilotId ? builder.createString(cfg.soloPilotId) : 0;
  const fleetPresetOff = cfg.fleetPresetId
    ? builder.createString(cfg.fleetPresetId)
    : 0;

  let slotsVec = 0;
  if (cfg.squadSlots && cfg.squadSlots.length > 0) {
    slotsVec = PracticeRoomConfig.createSquadSlotsVector(
      builder,
      buildPracticeSlotOffsets(builder, cfg.squadSlots)
    );
  }

  PracticeRoomConfig.startPracticeRoomConfig(builder);
  if (mapIdOff) PracticeRoomConfig.addMapId(builder, mapIdOff);
  PracticeRoomConfig.addDeployScope(builder, cfg.deployScope);
  if (soloUnitOff) PracticeRoomConfig.addSoloUnitTemplateId(builder, soloUnitOff);
  if (soloPilotOff) PracticeRoomConfig.addSoloPilotId(builder, soloPilotOff);
  if (slotsVec) PracticeRoomConfig.addSquadSlots(builder, slotsVec);
  if (fleetPresetOff) PracticeRoomConfig.addFleetPresetId(builder, fleetPresetOff);
  if (cfg.initialControlSlotIdx !== undefined) {
    PracticeRoomConfig.addInitialControlSlotIdx(builder, cfg.initialControlSlotIdx);
  }
  if (cfg.enforceChainOfCommand !== undefined) {
    PracticeRoomConfig.addEnforceChainOfCommand(builder, cfg.enforceChainOfCommand);
  }
  return PracticeRoomConfig.endPracticeRoomConfig(builder);
}

function buildPracticeCommand(
  builder: Builder,
  cmd: PracticeCommandInput
): number {
  let waveOff = 0;
  if (cmd.wave) {
    const w = cmd.wave;
    const presetOff = w.presetId ? builder.createString(w.presetId) : 0;
    const unitOff = w.unitTemplateId ? builder.createString(w.unitTemplateId) : 0;
    PracticeWaveSpec.startPracticeWaveSpec(builder);
    if (presetOff) PracticeWaveSpec.addPresetId(builder, presetOff);
    if (unitOff) PracticeWaveSpec.addUnitTemplateId(builder, unitOff);
    if (w.count !== undefined) PracticeWaveSpec.addCount(builder, Math.max(1, Math.min(20, Math.round(w.count))));
    if (w.spawnPattern !== undefined) PracticeWaveSpec.addSpawnPattern(builder, w.spawnPattern);
    if (w.aiState !== undefined) PracticeWaveSpec.addAiState(builder, w.aiState);
    if (w.spawnX !== undefined) PracticeWaveSpec.addSpawnX(builder, w.spawnX);
    if (w.spawnY !== undefined) PracticeWaveSpec.addSpawnY(builder, w.spawnY);
    waveOff = PracticeWaveSpec.endPracticeWaveSpec(builder);
  }
  const docOff = cmd.doctrine ? builder.createString(cmd.doctrine) : 0;
  const cfgOff = cmd.roomConfig ? buildPracticeRoomConfig(builder, cmd.roomConfig) : 0;

  PracticeCommand.startPracticeCommand(builder);
  PracticeCommand.addAction(builder, cmd.action);
  if (waveOff) PracticeCommand.addWave(builder, waveOff);
  if (cmd.survivalMode !== undefined) PracticeCommand.addSurvivalMode(builder, cmd.survivalMode);
  if (cmd.survivalScope !== undefined) PracticeCommand.addSurvivalScope(builder, cmd.survivalScope);
  if (cmd.flagValue !== undefined) PracticeCommand.addFlagValue(builder, cmd.flagValue);
  if (cmd.targetEntityId !== undefined) PracticeCommand.addTargetEntityId(builder, cmd.targetEntityId >>> 0);
  if (docOff) PracticeCommand.addDoctrine(builder, docOff);
  if (cfgOff) PracticeCommand.addRoomConfig(builder, cfgOff);
  return PracticeCommand.endPracticeCommand(builder);
}

export function encodeSPAClientAction(
  params: SPAClientActionParams
): Uint8Array<ArrayBuffer> {
  const builder = new Builder(192);
  const aiPresetOffset = params.aiPresetKey
    ? builder.createString(params.aiPresetKey)
    : 0;
  const unitTypeOffset = params.unitType
    ? builder.createString(params.unitType)
    : 0;
  const bgmTrackOffset = params.bgmTrack
    ? builder.createString(params.bgmTrack)
    : 0;
  const gameModeKeyOffset = params.gameModeKey
    ? builder.createString(params.gameModeKey)
    : 0;
  const practiceConfigOffset = params.practiceConfig
    ? buildPracticeRoomConfig(builder, params.practiceConfig)
    : 0;
  const practiceCommandOffset = params.practiceCommand
    ? buildPracticeCommand(builder, params.practiceCommand)
    : 0;
  const duelSlotsVec =
    params.duelSlots && params.duelSlots.length > 0
      ? SPAClientAction.createDuelSlotsVector(
          builder,
          buildPracticeSlotOffsets(builder, params.duelSlots)
        )
      : 0;

  SPAClientAction.startSPAClientAction(builder);
  SPAClientAction.addAction(builder, params.action);
  if (params.playerId !== undefined) {
    SPAClientAction.addPlayerId(builder, params.playerId);
  }
  if (params.seatIndex !== undefined) {
    SPAClientAction.addSeatIndex(builder, params.seatIndex);
  }
  if (params.seatKind !== undefined) {
    SPAClientAction.addSeatKind(builder, params.seatKind);
  }
  if (params.aiDifficulty !== undefined) {
    SPAClientAction.addAiDifficulty(builder, params.aiDifficulty);
  }
  if (aiPresetOffset) {
    SPAClientAction.addAiPresetKey(builder, aiPresetOffset);
  }
  if (params.loadoutSlot !== undefined) {
    SPAClientAction.addLoadoutSlot(builder, params.loadoutSlot);
  }
  if (unitTypeOffset) {
    SPAClientAction.addUnitType(builder, unitTypeOffset);
  }
  if (params.compId !== undefined) {
    SPAClientAction.addCompId(builder, params.compId);
  }
  if (params.mapId !== undefined) {
    SPAClientAction.addMapId(builder, params.mapId);
  }
  if (params.aiCommanderId !== undefined) {
    SPAClientAction.addAiCommanderId(builder, params.aiCommanderId);
  }
  if (params.characterId !== undefined) {
    SPAClientAction.addCharacterId(builder, params.characterId);
  }
  if (params.skirmishMode !== undefined) {
    SPAClientAction.addSkirmishMode(builder, params.skirmishMode);
  }
  if (params.flagshipNavMode !== undefined) {
    SPAClientAction.addFlagshipNavMode(builder, params.flagshipNavMode);
  }
  if (params.ackTick !== undefined) {
    SPAClientAction.addAckTick(builder, BigInt(Math.max(0, Math.floor(params.ackTick))));
  }
  if (bgmTrackOffset) {
    SPAClientAction.addBgmTrack(builder, bgmTrackOffset);
  }
  if (params.ready !== undefined) {
    SPAClientAction.addReady(builder, params.ready);
  }
  if (gameModeKeyOffset) {
    SPAClientAction.addGameModeKey(builder, gameModeKeyOffset);
  }
  if (params.roomOpen !== undefined) {
    SPAClientAction.addRoomOpen(builder, params.roomOpen);
  }
  if (params.moveForward !== undefined) {
    SPAClientAction.addMoveForward(builder, params.moveForward);
  }
  if (params.moveStrafe !== undefined) {
    SPAClientAction.addMoveStrafe(builder, params.moveStrafe);
  }
  if (params.aimX !== undefined) {
    SPAClientAction.addAimX(builder, params.aimX);
  }
  if (params.aimY !== undefined) {
    SPAClientAction.addAimY(builder, params.aimY);
  }
  if (params.manualFire !== undefined) {
    SPAClientAction.addManualFire(builder, params.manualFire);
  }
  if (params.hasAim !== undefined) {
    SPAClientAction.addHasAim(builder, params.hasAim);
  }
  if (params.teamId !== undefined) {
    SPAClientAction.addTeamId(builder, params.teamId);
  }
  if (practiceConfigOffset) {
    SPAClientAction.addPracticeConfig(builder, practiceConfigOffset);
  }
  if (practiceCommandOffset) {
    SPAClientAction.addPracticeCommand(builder, practiceCommandOffset);
  }
  if (duelSlotsVec) {
    SPAClientAction.addDuelSlots(builder, duelSlotsVec);
  }

  const root = SPAClientAction.endSPAClientAction(builder);
  builder.finish(root);
  return builder.asUint8Array() as Uint8Array<ArrayBuffer>;
}

export function encodeSPAJoinSeat(
  playerId: number,
  seatIndex = -1,
  loadoutSlot = 0
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.JoinSeat,
    playerId,
    seatIndex,
    loadoutSlot,
  });
}

export function encodeSPALeaveSeat(): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.LeaveSeat,
  });
}

export function encodeSPAConfigureSeat(
  seatIndex: number,
  seatKind: SeatKind,
  aiDifficulty: AIDifficulty = AIDifficulty.Tactician,
  aiPresetKey = '',
  aiCommanderId = 0,
  characterId = 0
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.ConfigureSeat,
    seatIndex,
    seatKind,
    aiDifficulty,
    aiPresetKey,
    aiCommanderId,
    characterId,
  });
}

export function encodeSPASetMap(mapId: number): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetMap,
    mapId,
  });
}

export function encodeSPASetSkirmishMode(
  skirmishMode: SkirmishMode
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetSkirmishMode,
    skirmishMode,
  });
}

export function encodeSPASetBgmTrack(bgmTrack: string): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetBgmTrack,
    bgmTrack,
  });
}

export function encodeSPASetReady(ready: boolean): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetReady,
    ready,
  });
}

export function encodeSPAStartReadyTimer(): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.StartReadyTimer,
  });
}

export function encodeSPASetGameMode(gameModeKey: string): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetGameMode,
    gameModeKey,
  });
}

export function encodeSPASetSeatTeam(
  seatIndex: number,
  teamId: number
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetSeatTeam,
    seatIndex,
    teamId,
  });
}

export function encodeSPACloseRoom(): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.CloseRoom,
  });
}

export function encodeSPASetRoomOpen(roomOpen: boolean): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetRoomOpen,
    roomOpen,
  });
}

export function encodeSPASetFlagshipNav(
  flagshipNavMode: FlagshipNavMode
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetFlagshipNav,
    flagshipNavMode,
  });
}

export function encodeSPASetFlagshipInput(
  moveForward: number,
  moveStrafe: number,
  aimX: number,
  aimY: number,
  hasAim: boolean,
  manualFire: boolean
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetFlagshipInput,
    moveForward,
    moveStrafe,
    aimX,
    aimY,
    hasAim,
    manualFire,
  });
}

export function encodeSPASelectLoadout(
  loadoutSlot: number
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SelectLoadout,
    loadoutSlot,
  });
}

export function encodeSPAStartMatch(): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.StartMatch,
  });
}

export function encodeSPAResetMatch(): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.ResetMatch,
  });
}

export function encodeSPARematch(): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.Rematch,
  });
}

export function encodeSPADeployUnit(unitType: string): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.DeployUnit,
    unitType,
  });
}

export function encodeSPADeploySquad(compId: number): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.DeploySquad,
    compId,
  });
}

export function encodeSPADeployBattalion(
  compId: number
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.DeployBattalion,
    compId,
  });
}

export function encodeSPASyncAck(ackTick: number): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SyncAck,
    ackTick,
  });
}

export function encodeSPAPracticeInit(
  practiceConfig: PracticeRoomConfigInput
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.PracticeInit,
    practiceConfig,
  });
}

export function encodeSPAPracticeCommand(
  practiceCommand: PracticeCommandInput,
  seatIndex = -1
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.PracticeCommand,
    seatIndex,
    practiceCommand,
  });
}

export function encodeSPASetLobbyDuelLoadout(
  duelSlots: PracticeSlotSpecInput[],
  seatIndex = -1
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetLobbyDuelLoadout,
    seatIndex,
    duelSlots,
  });
}
