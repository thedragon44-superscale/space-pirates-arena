// src/parsers/spacePiratesArenaCodec.ts
import * as flatbuffersNS from 'flatbuffers';
import { AIDifficulty } from '../generated/space-pirates-arena/aidifficulty';
import { ArenaEventKind } from '../generated/space-pirates-arena/arena-event-kind';
import { CardinalSeat } from '../generated/space-pirates-arena/cardinal-seat';
import { ClientActionType } from '../generated/space-pirates-arena/client-action-type';
import { EliminationReason } from '../generated/space-pirates-arena/elimination-reason';
import { EnvComponentKind } from '../generated/space-pirates-arena/env-component-kind';
import { EnvObjectType } from '../generated/space-pirates-arena/env-object-type';
import { FlagshipNavMode } from '../generated/space-pirates-arena/flagship-nav-mode';
import { Hull } from '../generated/space-pirates-arena/hull';
import { MatchPhase } from '../generated/space-pirates-arena/match-phase';
import { ResourceType } from '../generated/space-pirates-arena/resource-type';
import { SeatKind } from '../generated/space-pirates-arena/seat-kind';
import { Shields } from '../generated/space-pirates-arena/shields';
import { SkirmishMode } from '../generated/space-pirates-arena/skirmish-mode';
import { SPAArenaEvent } from '../generated/space-pirates-arena/spaarena-event';
import { SPACargoDrop } from '../generated/space-pirates-arena/spacargo-drop';
import { SPAClientAction } from '../generated/space-pirates-arena/spaclient-action';
import { SPACommsEvent } from '../generated/space-pirates-arena/spacomms-event';
import { SPACryoCloud } from '../generated/space-pirates-arena/spacryo-cloud';
import { SPAEnvComponent } from '../generated/space-pirates-arena/spaenv-component';
import { SPAEnvObject } from '../generated/space-pirates-arena/spaenv-object';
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
  EliminationReason,
  EnvComponentKind,
  EnvObjectType,
  FlagshipNavMode,
  MatchPhase,
  ResourceType,
  SeatKind,
  SkirmishMode,
  WinReason,
};

// Safe interop fallback for Vite / CJS bundling of flatbuffers
const FB = (flatbuffersNS as any).Flatbuffers || flatbuffersNS;
const ByteBuffer = FB.ByteBuffer || (flatbuffersNS as any).ByteBuffer;
const Builder = FB.Builder || flatbuffersNS.Builder;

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
}

export interface SPAProjectileSnapshot {
  id: string;
  ownerId: string;
  seatIndex: number;
  projType: string;
  pos: SPAVec2;
  vel: SPAVec2;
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

export interface SPACargoDropSnapshot {
  id: number;
  pos: SPAVec2;
  amount: number;
  resourceType: ResourceType;
  originalSeatIndex: number;
  remainingTicks: number;
  maxTicks: number;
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

export interface SPAServerStateSnapshot {
  tick: number;
  roomId: string;
  matchMode: string;
  phase: MatchPhase;
  countdownTicks: number;
  elapsedTicks: number;
  winnerSeatIndex: number;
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
  units: SPAUnitSnapshot[];
  projectiles: SPAProjectileSnapshot[];
  cryoClouds: SPACryoCloudSnapshot[];
  cargoDrops: SPACargoDropSnapshot[];
  seats: SPASeatSnapshot[];
  events: SPAArenaEventSnapshot[];
  commsEvents: SPACommsEventSnapshot[];
  envObjects: SPAEnvObjectSnapshot[];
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
}

// Reusable FlatBuffers accessor objects (zero per-frame wrapper allocations at 60Hz)
const _root = new SPAServerState();
const _unit = new SPAUnit();
const _proj = new SPAProjectile();
const _cloud = new SPACryoCloud();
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

export function decodeSPAServerState(
  buffer: ArrayBuffer | Uint8Array
): SPAServerStateSnapshot | null {
  try {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (bytes.byteLength < 8) {
      return null;
    }

    const bb = new ByteBuffer(bytes);
    const state = SPAServerState.getRootAsSPAServerState(bb, _root);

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
      };
    }

    // 3. Cryo Clouds
    const cloudLen = state.cryoCloudsLength();
    const cryoClouds: SPACryoCloudSnapshot[] = new Array(cloudLen);
    for (let i = 0; i < cloudLen; i++) {
      const c = state.cryoClouds(i, _cloud)!;
      const pos = c.pos(_pos);

      cryoClouds[i] = {
        id: c.id(),
        ownerId: c.ownerId() || '',
        seatIndex: c.seatIndex(),
        pos: { x: pos ? pos.x() : 0, y: pos ? pos.y() : 0 },
        radius: c.radius(),
        remainingTicks: c.remainingTicks(),
        maxTicks: c.maxTicks(),
      };
    }

    // 4. Stealable Cargo Drops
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
      };
    }

    // 5. Seats
    const seatsLen = state.seatsLength();
    const seats: SPASeatSnapshot[] = new Array(seatsLen);
    for (let i = 0; i < seatsLen; i++) {
      const s = state.seats(i, _seat)!;
      const anchor = s.anchorPos(_pos);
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
      };
    }

    // 6. Arena Events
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

    // 6b. Comms Events (Mid-Battle Narrative Barks)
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

    // 7. Universal EnvObjects & nested EnvComponents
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

      const cLen = eo.componentsLength();
      const components: SPAEnvComponentSnapshot[] = new Array(cLen);
      for (let j = 0; j < cLen; j++) {
        const ec = eo.components(j, _envComp)!;
        const cPos = ec.pos(_pos);
        const cVel = ec.vel(_vel);
        components[j] = {
          id: ec.id(),
          kind: ec.kind(),
          pos: { x: cPos ? cPos.x() : 0, y: cPos ? cPos.y() : 0 },
          vel: { x: cVel ? cVel.x() : 0, y: cVel ? cVel.y() : 0 },
          radius: ec.radius(),
          innerRadius: ec.innerRadius(),
          isNode: ec.isNode(),
          resourceType: ec.resourceType(),
          colorHex: ec.colorHex() || '',
        };
      }

      envObjects[i] = {
        id: eo.id(),
        blueprintId: eo.blueprintId(),
        objectType: eo.objectType(),
        pos: { x: ox, y: oy },
        vel: { x: ovx, y: ovy },
        angle: eo.angle(),
        boundingRadius: eo.boundingRadius(),
        parentObjectId: eo.parentObjectId(),
        orbitRadius: eo.orbitRadius(),
        components,
      };
    }

    return {
      tick: Number(state.tick()),
      roomId: state.roomId() || '',
      matchMode: state.matchMode() || 'pve',
      phase: state.phase(),
      countdownTicks: state.countdownTicks(),
      elapsedTicks: Number(state.elapsedTicks()),
      winnerSeatIndex: state.winnerSeatIndex(),
      winReason: state.winReason(),
      arenaWidth: state.arenaWidth(),
      arenaHeight: state.arenaHeight(),
      maxResourceMeter: state.maxResourceMeter(),
      maxActiveUnitsPerSeat: state.maxActiveUnitsPerSeat(),
      mapId: state.mapId(),
      matchTimeRemainingSec: state.matchTimeRemainingSec(),
      hostSeatIndex: state.hostSeatIndex(),
      roundNumber: state.roundNumber(),
      allowInstantRematch: state.allowInstantRematch(),
      cornerBaseMargin: state.cornerBaseMargin() || 175,
      campaignMissionId: state.campaignMissionId() || 0,
      skirmishMode: state.skirmishMode(),
      units,
      projectiles,
      cryoClouds,
      cargoDrops,
      seats,
      events,
      commsEvents,
      envObjects,
    };
  } catch (err) {
    console.error('[SPA CODEC] Failed to decode SPAServerState:', err);
    return null;
  }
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

export function encodeSPASetFlagshipNav(
  flagshipNavMode: FlagshipNavMode
): Uint8Array<ArrayBuffer> {
  return encodeSPAClientAction({
    action: ClientActionType.SetFlagshipNav,
    flagshipNavMode,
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
