// src/audio/sfxBank.ts
// Hybrid data-driven SFX sound bank backed by MinIO/server-hosted clips
// (GET /api/arena/sp/sfx-bank). Lazily decodes & caches bound clips into a small
// LRU WebAudio AudioBuffer pool and applies subtle ±pitch jitter to prevent fatigue.
import { useEffect, useSyncExternalStore } from 'react';
import { getApiBaseUrl } from '../config';
import { resolveNarrativeMediaUrl } from '../utils/mediaUrl';

export type SfxCueGroup = 'UI' | 'Combat';

export interface SfxCueSlotMeta {
  cueKey: string;
  label: string;
  group: SfxCueGroup;
}

export const SFX_CUE_SLOTS: readonly SfxCueSlotMeta[] = [
  // Global UI cues
  { cueKey: 'ui.click', label: 'Button Click', group: 'UI' },
  { cueKey: 'ui.hover', label: 'Control Hover Tick', group: 'UI' },
  { cueKey: 'ui.confirm', label: 'Confirm / Save', group: 'UI' },
  { cueKey: 'ui.cancel', label: 'Cancel / Back', group: 'UI' },
  { cueKey: 'ui.tab', label: 'Tab Switch', group: 'UI' },
  { cueKey: 'ui.toggle.on', label: 'Toggle On', group: 'UI' },
  { cueKey: 'ui.toggle.off', label: 'Toggle Off', group: 'UI' },
  { cueKey: 'ui.modal.open', label: 'Modal Open', group: 'UI' },
  { cueKey: 'ui.modal.close', label: 'Modal Close', group: 'UI' },
  { cueKey: 'ui.error', label: 'Error / Disabled', group: 'UI' },
  // Live Arena & Campaign combat cues
  { cueKey: 'combat.laser', label: 'Laser / Rotary / Ion Fire', group: 'Combat' },
  { cueKey: 'combat.torpedo', label: 'Torpedo Launch', group: 'Combat' },
  { cueKey: 'combat.railgun', label: 'Railgun Shot', group: 'Combat' },
  { cueKey: 'combat.cryo.launch', label: 'Cryo Launch', group: 'Combat' },
  { cueKey: 'combat.cryo.detonate', label: 'Cryo Detonation', group: 'Combat' },
  { cueKey: 'combat.shield.hit', label: 'Shield Impact', group: 'Combat' },
  { cueKey: 'combat.shield.break', label: 'Shield Collapse', group: 'Combat' },
  { cueKey: 'combat.explode', label: 'Ship Explosion', group: 'Combat' },
  { cueKey: 'combat.explode.capital', label: 'Capital / Base Explosion', group: 'Combat' },
  { cueKey: 'combat.payout', label: 'Cargo / Payout Chime', group: 'Combat' },
];

export interface SfxCueBinding {
  cueKey: string;
  assetId: number;
  filePath: string;
  gain: number;
  pitchJitter: number;
  updatedAt?: string;
}

const MAX_DECODED_SFX_CACHE = 48;

let bindingsByCue = new Map<string, SfxCueBinding>();
let decodedByUrl = new Map<string, AudioBuffer>();
let failedUrls = new Set<string>();
let loadingByUrl = new Map<string, Promise<AudioBuffer | null>>();

let bankVersion = 0;
let fetchedBaseUrl = '';
let inflightFetch: Promise<void> | null = null;
let inflightBaseUrl = '';
let fetchSeq = 0;
const bankListeners = new Set<() => void>();

function notifyBankListeners(): void {
  bankVersion++;
  bankListeners.forEach((fn) => fn());
}

function subscribeSfxBank(listener: () => void): () => void {
  bankListeners.add(listener);
  return () => {
    bankListeners.delete(listener);
  };
}

function getSfxBankVersionSnapshot(): number {
  return bankVersion;
}

export function getSfxBindingsMap(): ReadonlyMap<string, SfxCueBinding> {
  return bindingsByCue;
}

export function getSfxBindingsList(): SfxCueBinding[] {
  return Array.from(bindingsByCue.values());
}

/**
 * Fetches semantic SFX cue bindings from GET /api/arena/sp/sfx-bank.
 * Safe to invoke repeatedly; deduplicates concurrent fetches.
 */
export function loadSfxBank(force = false): Promise<void> {
  if (typeof fetch === 'undefined') return Promise.resolve();
  const baseUrl = getApiBaseUrl().replace(/\/$/, '');
  if (!baseUrl) return Promise.resolve();
  if (!force && fetchedBaseUrl === baseUrl && inflightFetch === null) {
    return Promise.resolve();
  }
  if (!force && inflightFetch && inflightBaseUrl === baseUrl) {
    return inflightFetch;
  }

  const seq = ++fetchSeq;
  inflightBaseUrl = baseUrl;

  const run = (async () => {
    try {
      const res = await fetch(`${baseUrl}/api/arena/sp/sfx-bank`);
      if (!res.ok) return;
      const body = (await res.json()) as { bindings?: SfxCueBinding[] };
      if (seq !== fetchSeq || getApiBaseUrl().replace(/\/$/, '') !== baseUrl) {
        return;
      }
      const rows = Array.isArray(body?.bindings) ? body.bindings : [];
      const next = new Map<string, SfxCueBinding>();
      for (const b of rows) {
        if (b && b.cueKey && b.filePath) {
          next.set(b.cueKey, b);
        }
      }
      fetchedBaseUrl = baseUrl;
      bindingsByCue = next;
      failedUrls.clear();
      notifyBankListeners();
    } catch {
      // Non-fatal: built-in WebAudio synths remain active offline
    }
  })();

  inflightFetch = run;
  return run.finally(() => {
    if (inflightFetch === run) {
      inflightFetch = null;
      inflightBaseUrl = '';
    }
  });
}

export function useSfxBankVersion(): number {
  const version = useSyncExternalStore(
    subscribeSfxBank,
    getSfxBankVersionSnapshot,
    getSfxBankVersionSnapshot
  );
  useEffect(() => {
    void loadSfxBank(false);
  }, []);
  return version;
}

function putDecodedBuffer(url: string, buf: AudioBuffer): void {
  if (decodedByUrl.has(url)) {
    decodedByUrl.delete(url);
  } else {
    while (decodedByUrl.size >= MAX_DECODED_SFX_CACHE) {
      const oldest = decodedByUrl.keys().next().value;
      if (oldest === undefined) break;
      decodedByUrl.delete(oldest);
    }
  }
  decodedByUrl.set(url, buf);
}

function ensureDecodedBuffer(ctx: AudioContext, rawFilePath: string): AudioBuffer | null {
  const url = resolveNarrativeMediaUrl(rawFilePath);
  if (!url || failedUrls.has(url)) return null;

  const cached = decodedByUrl.get(url);
  if (cached) {
    decodedByUrl.delete(url);
    decodedByUrl.set(url, cached);
    return cached;
  }

  if (!loadingByUrl.has(url)) {
    const p = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          failedUrls.add(url);
          return null;
        }
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        putDecodedBuffer(url, decoded);
        return decoded;
      } catch {
        failedUrls.add(url);
        return null;
      }
    })();
    loadingByUrl.set(url, p);
    void p.finally(() => {
      loadingByUrl.delete(url);
    });
  }

  // First trigger while downloading returns null so built-in synth plays with 0ms latency
  return null;
}

/**
 * Attempts to play a MinIO/server-bound sample for `cueKey`.
 * Returns true if the sample played; returns false if unbound or still loading
 * (caller should fall back immediately to its zero-latency procedural synth).
 */
export function tryPlaySampledSfx(
  ctx: AudioContext,
  cueKey: string,
  connectNode: (node: AudioNode) => void,
  volumeScale = 1.0
): boolean {
  const binding = bindingsByCue.get(cueKey);
  if (!binding) return false;

  const buf = ensureDecodedBuffer(ctx, binding.filePath);
  if (!buf) return false;

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const jitter = Math.max(0, Math.min(0.25, binding.pitchJitter ?? 0.06));
  if (jitter > 0) {
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
  }

  const gain = ctx.createGain();
  const baseGain = Math.max(0.05, Math.min(2.5, binding.gain || 1.0));
  gain.gain.value = baseGain * volumeScale * 0.48;

  src.connect(gain);
  connectNode(gain);
  src.start(ctx.currentTime);
  return true;
}
