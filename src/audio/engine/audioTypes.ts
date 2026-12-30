// src/audio/engine/audioTypes.ts
// Shared types & host interface for the modular SpacePiratesAudioEngine.

export type UiSfxCue =
  | 'ui.hover'
  | 'ui.click'
  | 'ui.confirm'
  | 'ui.cancel'
  | 'ui.tab'
  | 'ui.toggle.on'
  | 'ui.toggle.off'
  | 'ui.modal.open'
  | 'ui.modal.close'
  | 'ui.error';

export type CombatSfxCue =
  | 'combat.laser'
  | 'combat.torpedo'
  | 'combat.railgun'
  | 'combat.cryo.launch'
  | 'combat.cryo.detonate'
  | 'combat.shield.hit'
  | 'combat.shield.break'
  | 'combat.explode'
  | 'combat.explode.capital'
  | 'combat.payout';

export interface StreamingBgmDeck {
  el: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  stopTimer: number | null;
  ownerSeq: number;
}

export interface AudioEngineHost {
  readonly ctx: AudioContext | null;
  readonly noiseBuffer: AudioBuffer | null;
  readonly sfxGain: GainNode | null;
  readonly musicDuckGain: GainNode | null;
  ensureContext(): AudioContext | null;
  canPlaySfx(key: string, minGapMs: number): AudioContext | null;
  connectToSfx(ctx: AudioContext, node: AudioNode, x?: number, arenaW?: number): void;
  anchorAudioParam(param: AudioParam, now: number, minVal?: number): void;
  duckMusic(depth: number, holdSec: number, releaseSec?: number): void;
}
