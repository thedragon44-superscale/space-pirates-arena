// src/components/spacePiratesArena/practice/PracticeLobbyView.tsx
// Pre-match staging view for isolated single-player Practice Mode.
// Composes PracticeSectorPanel with full main-menu tactical UI parity
// (MenuSpaceBackdrop, CockpitCanopyOverlay, SecondaryWorkbenchBar, spa-rail-bottom-bg).
import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crosshair,
  FlaskConical,
  Play,
  Shield,
} from 'lucide-react';
import {
  PracticeDeployScope,
  type PracticeRoomConfigInput,
} from '../../../parsers/spacePiratesArenaCodec';
import type { MapDefinition } from '../../../services/mapService';
import type {
  PracticeSandboxBundleResponse,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
} from '../../../services/spaService';
import {
  isDevTesterOrAdminRole,
  isHouseAdminRole,
} from '../../../services/walletService';
import { useDevAuthors } from '../../shared/deckUi/LaneScopeBar';
import { MenuSpaceBackdrop } from '../../common/MenuSpaceBackdrop';
import {
  ChamferButton,
  CockpitCanopyOverlay,
  SecondaryWorkbenchBar,
} from '@/components/ui/tactical';
import { PracticeSectorPanel } from './PracticeSectorPanel';

export interface PracticeLobbyViewProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  initialArenaMaps: MapDefinition[];
  playerRole?: string;
  playerId?: number;
  playerUsername?: string;
  sandboxAuthorId?: number | null;
  onSandboxAuthorIdChange?: (next: number | null) => void;
  sandboxBundle?: PracticeSandboxBundleResponse | null;
  sandboxLoading?: boolean;
  launching?: boolean;
  launchError?: string | null;
  onBackToLobby: () => void;
  onLaunchPractice: (cfg: PracticeRoomConfigInput, selectedMap: MapDefinition | null) => void;
}

export const PracticeLobbyView: React.FC<PracticeLobbyViewProps> = ({
  config,
  loadouts,
  initialArenaMaps,
  playerRole = 'player',
  playerId = 0,
  playerUsername = '',
  sandboxAuthorId = null,
  onSandboxAuthorIdChange,
  sandboxBundle = null,
  sandboxLoading = false,
  launching = false,
  launchError = null,
  onBackToLobby,
  onLaunchPractice,
}) => {
  const isAdmin = isHouseAdminRole(playerRole);
  const canUseSandbox = isDevTesterOrAdminRole(playerRole);
  const devAuthors = useDevAuthors(isAdmin);

  const sandboxOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: 'live', label: 'Live Baseline' },
    ];
    if (isAdmin) {
      for (const a of devAuthors) {
        opts.push({
          value: String(a.id),
          label: `@${a.username}${a.id === playerId ? ' (You)' : ''}`,
        });
      }
      if (
        playerId > 0 &&
        !devAuthors.some((a) => a.id === playerId)
      ) {
        opts.push({
          value: String(playerId),
          label: `@${playerUsername || `dev_${playerId}`} (You)`,
        });
      }
    } else if (canUseSandbox && playerId > 0) {
      opts.push({
        value: String(playerId),
        label: `@${playerUsername || `dev_${playerId}`} (My Sandbox)`,
      });
    }
    return opts;
  }, [isAdmin, canUseSandbox, devAuthors, playerId, playerUsername]);

  const activeDraftCountSummary = useMemo(() => {
    const c = sandboxBundle?.activeDraftCounts;
    if (!c) return null;
    const parts: string[] = [];
    if (c.units > 0) parts.push(`${c.units}U`);
    if (c.ruleset > 0) parts.push(`${c.ruleset}R`);
    if (c.gameModes > 0) parts.push(`${c.gameModes}GM`);
    if (c.pilots > 0) parts.push(`${c.pilots}P`);
    if (c.maps > 0) parts.push(`${c.maps}M`);
    return parts.length > 0 ? parts.join(' · ') : '0 Active Drafts';
  }, [sandboxBundle]);
  const triggerLaunchRef = useRef<(() => void) | null>(null);
  const [summary, setSummary] = useState<{
    scope: PracticeDeployScope;
    squadCount: number;
    selectedMap: MapDefinition | null;
    canApply: boolean;
  }>({
    scope: PracticeDeployScope.SOLO,
    squadCount: 1,
    selectedMap: initialArenaMaps[0] ?? null,
    canApply: true,
  });

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-primary)]">
      <MenuSpaceBackdrop accentTint="amber" />
      <CockpitCanopyOverlay accent="amber" />

      <SecondaryWorkbenchBar
        accent="amber"
        left={
          <div className="flex items-center gap-2.5">
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={onBackToLobby}
              className="h-7"
            >
              <ArrowLeft className="size-3.5" />
              <span>Arena Lobby</span>
            </ChamferButton>
            <div className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-amber-hot)]">
              <Crosshair className="size-4" />
              <span>Practice Mode Staging</span>
            </div>
          </div>
        }
        right={
          <div className="flex items-center gap-2.5">
            {canUseSandbox && onSandboxAuthorIdChange ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-amber-300">
                  <FlaskConical className="size-3.5 shrink-0" />
                  <span>Sandbox Bundle</span>
                </span>
                <select
                  aria-label="Sandbox Bundle"
                  value={sandboxAuthorId && sandboxAuthorId > 0 ? String(sandboxAuthorId) : 'live'}
                  onChange={(e) => {
                    const val = e.target.value;
                    onSandboxAuthorIdChange(val === 'live' ? null : Number(val));
                  }}
                  className="h-7 px-2 bg-[#080e1a] border border-amber-400/60 text-amber-100 font-mono text-[11px] font-bold outline-none cursor-pointer"
                >
                  {sandboxOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {sandboxAuthorId != null && sandboxAuthorId > 0 && (
                  <span className="hidden lg:inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-950/75 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-200">
                    {sandboxLoading ? 'Syncing...' : activeDraftCountSummary ?? 'Active'}
                  </span>
                )}
              </div>
            ) : (
              <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                Isolated 60Hz Sandbox · All Controls Inside Live Pause Menu (SHIFT)
              </div>
            )}
          </div>
        }
      />

      <main className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden px-1.5">
        <PracticeSectorPanel
          config={config}
          loadouts={loadouts}
          initialArenaMaps={initialArenaMaps}
          sandboxPilotsOverride={
            sandboxAuthorId && sandboxAuthorId > 0 ? (sandboxBundle?.pilots ?? null) : null
          }
          sandboxMapsOverride={
            sandboxAuthorId && sandboxAuthorId > 0 && sandboxBundle?.maps?.length
              ? sandboxBundle.maps
              : null
          }
          showInlineApplyBar={false}
          busy={launching}
          errorMessage={launchError}
          onApplyConfig={onLaunchPractice}
          onDraftSummaryChange={(next) => {
            triggerLaunchRef.current = next.triggerApply;
            if (
              next.scope !== summary.scope ||
              next.squadCount !== summary.squadCount ||
              next.selectedMap?.id !== summary.selectedMap?.id ||
              next.canApply !== summary.canApply
            ) {
              setSummary({
                scope: next.scope,
                squadCount: next.squadCount,
                selectedMap: next.selectedMap,
                canApply: next.canApply,
              });
            }
          }}
        />
      </main>

      <footer className="relative z-10 shrink-0 h-14 px-5 bg-[var(--spa-bg-obsidian)] flex items-center justify-between gap-3 overflow-hidden">
        <span aria-hidden="true" className="spa-rail-bottom-bg" />

        <div className="relative z-10 flex items-center gap-2 text-[11px] font-mono text-[var(--spa-text-secondary)] min-w-0">
          {launchError ? (
            <div className="relative h-8 px-6 inline-flex items-center font-mono text-[11px] text-[var(--spa-danger)]">
              <span aria-hidden="true" className="spa-alert-bay-bg" />
              <span className="relative z-10 truncate">{launchError}</span>
            </div>
          ) : (
            <>
              <Shield className="size-3.5 text-[var(--spa-emerald)] shrink-0" />
              <span className="truncate">
                Sector:{' '}
                <strong className="text-white">{summary.selectedMap?.name ?? 'Default Arena'}</strong>{' '}
                · Scope:{' '}
                <strong className="text-[var(--spa-amber-hot)]">
                  {summary.scope === PracticeDeployScope.SOLO
                    ? 'SOLO UNIT'
                    : summary.scope === PracticeDeployScope.SQUAD
                    ? `SQUAD (${summary.squadCount})`
                    : 'FULL FLEET'}
                </strong>
              </span>
            </>
          )}
        </div>

        <ChamferButton
          type="button"
          variant="primary"
          size="md"
          disabled={!summary.canApply || launching}
          onClick={() => triggerLaunchRef.current?.()}
          className="relative z-10 shrink-0"
        >
          <Play className="size-3.5" />
          <span>{launching ? 'Launching...' : 'Launch Practice'}</span>
        </ChamferButton>
      </footer>
    </div>
  );
};
