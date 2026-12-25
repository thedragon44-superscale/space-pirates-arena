// src/components/system/diagnosticsTelemetry/formatters.ts

export type HealthTone = 'good' | 'warn' | 'bad' | 'muted';

export const TONE_TEXT: Record<HealthTone, string> = {
  good: 'text-emerald-300',
  warn: 'text-amber-300',
  bad: 'text-rose-300',
  muted: 'text-slate-400',
};

export const TONE_BORDER: Record<HealthTone, string> = {
  good: 'border-[var(--spa-border-emerald)] bg-[rgba(16,232,152,0.06)] spa-chamfer-sm',
  warn: 'border-[var(--spa-border-amber)] bg-[rgba(255,157,0,0.07)] spa-chamfer-sm',
  bad: 'border-[var(--spa-border-danger)] bg-[rgba(255,59,92,0.09)] spa-chamfer-sm',
  muted: 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] spa-chamfer-sm',
};

export function fmtMs(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${v.toFixed(v >= 100 ? 0 : 1)}ms`;
}

export function fmtBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function fmtUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function fmtClock(tsMs: number): string {
  const d = new Date(tsMs);
  return d.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function metricTone(val: number, warnAt: number, badAt: number): HealthTone {
  if (val >= badAt) return 'bad';
  if (val >= warnAt) return 'warn';
  return 'good';
}
