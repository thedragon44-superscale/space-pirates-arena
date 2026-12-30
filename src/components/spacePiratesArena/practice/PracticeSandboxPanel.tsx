// src/components/spacePiratesArena/practice/PracticeSandboxPanel.tsx
// Tactical Sandbox controls housed inside the Universal Practice Pause Menu.
// Pure FlatBuffers mutations via onSendCommand; 100% DB-driven units & encounter presets.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Crosshair,
  Eye,
  Infinity as InfinityIcon,
  Lock,
  PauseCircle,
  RefreshCw,
  Repeat,
  RotateCcw,
  Shield,
  Swords,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  PracticeAction,
  type PracticeCommandInput,
  PracticeDeployScope,
  PracticeEnemyAIState,
  PracticeSpawnPattern,
  PracticeSurvivalMode,
  PracticeSurvivalScope,
  type PracticeTelemetrySnapshot,
  type SPASeatSnapshot,
} from '../../../parsers/spacePiratesArenaCodec';
import {
  type PlayerPilotCatalogResponse,
  fetchPlayerPilotCatalog,
} from '../../../services/pilotFleetService';
import type { LoreAISnapshot, SPAConfigSnapshot } from '../../../services/spaService';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  ChamferButton,
  TacticalFrame,
  TacticalSelect,
  type TacticalSelectOption,
  TelemetryWell,
  UnitSpriteShowcase,
} from '@/components/ui/tactical';

export interface PracticeWaveBuilderState {
  selectedPresetId: string;
  enemyUnitClass: string;
  waveCount: number;
  spawnPattern: PracticeSpawnPattern;
  aiState: PracticeEnemyAIState;
  spawnX: number;
  spawnY: number;
}

export function createDefaultPracticeWaveState(
  config: SPAConfigSnapshot | null,
  arenaWidth: number,
  arenaHeight: number
): PracticeWaveBuilderState {
  const firstUnit = Object.values(config?.units ?? {})
    .filter((u) => u.isEnabled && !u.isBase)
    .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName))[0];
  return {
    selectedPresetId: '',
    enemyUnitClass: firstUnit?.unitClass ?? '',
    waveCount: 3,
    spawnPattern: PracticeSpawnPattern.EDGE,
    aiState: PracticeEnemyAIState.AGGRESSIVE,
    spawnX: Math.round((arenaWidth || 3200) * 0.72),
    spawnY: Math.round((arenaHeight || 1800) * 0.5),
  };
}

export interface PracticeSandboxPanelProps {
  config: SPAConfigSnapshot;
  loreAI: LoreAISnapshot | null;
  telemetry: PracticeTelemetrySnapshot | null;
  waveState: PracticeWaveBuilderState;
  onWaveStateChange: (patch: Partial<PracticeWaveBuilderState>) => void;
  showCompactDpsHud: boolean;
  onToggleCompactDpsHud: (show: boolean) => void;
  onSendCommand: (cmd: PracticeCommandInput, seatIndex?: number) => void;
  onRespawnWithLatestConfig?: () => void;
  isHost?: boolean;
  guestSeat?: SPASeatSnapshot | null;
  roomOpen?: boolean;
  onSetRoomOpen?: (open: boolean) => void;
}

const TOGGLE_ITEM_CYAN =
  'h-7 px-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[10px] font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer';

const TOGGLE_ITEM_AMBER =
  'h-7 px-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[10px] font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-amber-dim)] data-pressed:border-[var(--spa-amber)] data-pressed:text-[var(--spa-amber-hot)] spa-snap cursor-pointer';

const TOGGLE_ITEM_EMERALD =
  'h-7 px-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[10px] font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-emerald-dim)] data-pressed:border-[var(--spa-emerald)] data-pressed:text-[var(--spa-emerald)] spa-snap cursor-pointer';

export const PracticeSandboxPanel: React.FC<PracticeSandboxPanelProps> = ({
  config,
  loreAI,
  telemetry,
  waveState,
  onWaveStateChange,
  showCompactDpsHud,
  onToggleCompactDpsHud,
  onSendCommand,
  onRespawnWithLatestConfig,
  isHost = true,
  guestSeat = null,
  roomOpen = true,
  onSetRoomOpen,
}) => {
  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetchPlayerPilotCatalog(true)
      .then((cat) => {
        if (active) setPilotCatalog(cat);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const playableUnits = useMemo(
    () =>
      Object.values(config.units || {})
        .filter((u) => u.isEnabled && !u.isBase)
        .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)),
    [config.units]
  );

  const unitOptions = useMemo<TacticalSelectOption[]>(
    () =>
      playableUnits.map((u) => ({
        value: u.unitClass,
        label: u.displayName || u.unitClass,
        badge: `${u.weightClass}W`,
        badgeColor: u.isHarvester ? '#22f59e' : '#ffb000',
        metaRight: `H:${Math.round(u.hullBase)} S:${Math.round(u.shieldBase)}`,
        searchText: `${u.unitClass} ${u.displayName}`,
      })),
    [playableUnits]
  );

  const presetOptions = useMemo<TacticalSelectOption[]>(() => {
    const items: TacticalSelectOption[] = [];
    const seenCmdIds = new Set<number>();
    const rankBySlug = new Map((pilotCatalog?.ranks ?? []).map((r) => [r.rankSlug, r]));
    const factionByKey = new Map((pilotCatalog?.factions ?? []).map((f) => [f.nationKey, f]));

    for (const pilot of pilotCatalog?.pilots ?? []) {
      if (!pilot.isEnabled || !pilot.isFleetCommander) continue;
      const squads = pilot.fleetCommanderConfig?.squads ?? [];
      const unitCount = squads.reduce((acc, sq) => acc + (sq.units?.length ?? 0), 0);
      const total = Math.min(20, unitCount);
      if (total === 0) continue;
      seenCmdIds.add(pilot.pilotId);
      const rank = rankBySlug.get(pilot.rankSlug);
      const faction = factionByKey.get(pilot.factionSlug);
      items.push({
        value: `commander:${pilot.pilotId}`,
        label: rank?.abbreviation ? `${rank.abbreviation}. ${pilot.name}` : pilot.name,
        badge: faction?.name || 'FC',
        badgeColor: pilot.cardFrameColor || rank?.accentColor || '#ffb000',
        metaRight: `${total}u`,
        searchText: `${pilot.name} ${pilot.callsign || ''} ${faction?.name || ''}`,
      });
    }
    for (const cmd of loreAI?.commanders ?? []) {
      if (!cmd.isEnabled || seenCmdIds.has(cmd.commanderId)) continue;
      const unitCount = (cmd.squads ?? []).reduce((acc, sq) => acc + sq.units.length, 0);
      const total = Math.min(20, unitCount || cmd.individualUnits?.length || 0);
      if (total === 0) continue;
      items.push({
        value: `commander:${cmd.commanderId}`,
        label: cmd.rankAbbr ? `${cmd.rankAbbr}. ${cmd.name}` : cmd.name,
        badge: cmd.navyName || 'CMD',
        badgeColor: '#ffb000',
        metaRight: `${total}u`,
        searchText: `${cmd.name} ${cmd.navyName || ''}`,
      });
    }
    for (const preset of config.aiPresets ?? []) {
      if (!preset.isEnabled) continue;
      const unitCount = (preset.squads ?? []).reduce(
        (acc, sq) => acc + (Array.isArray(sq.units) ? sq.units.length : 0),
        0
      );
      const total = Math.min(20, unitCount || preset.individualUnits?.length || 0);
      if (total === 0) continue;
      items.push({
        value: `preset:${preset.presetKey}`,
        label: preset.displayName || preset.presetKey,
        badge: 'PRESET',
        badgeColor: '#00e5ff',
        metaRight: `${total}u`,
        searchText: `${preset.presetKey} ${preset.displayName}`,
      });
    }
    return items;
  }, [pilotCatalog, loreAI, config.aiPresets]);

  const effectiveUnitClass = waveState.enemyUnitClass || playableUnits[0]?.unitClass || '';
  const selectedEnemyUnit = effectiveUnitClass ? config.units[effectiveUnitClass] : undefined;

  const deployScope = telemetry?.deployScope ?? PracticeDeployScope.SOLO;
  const survivalMode = telemetry?.survivalMode ?? PracticeSurvivalMode.AUTO_RESPAWN;
  const guestSurvivalMode = telemetry?.guestSurvivalMode ?? PracticeSurvivalMode.AUTO_RESPAWN;
  const survivalScope = telemetry?.survivalScope ?? PracticeSurvivalScope.PLAYER_ONLY;
  const infAmmo = telemetry?.infAmmo ?? false;
  const aiFrozen = telemetry?.aiFrozen ?? false;
  const waveLoopEnabled = telemetry?.waveLoopEnabled ?? false;
  const deployCapUncapped = telemetry?.deployCapUncapped ?? false;
  const activeEnemies = telemetry?.activeEnemyCount ?? 0;
  const loopCountdownMs = telemetry?.waveLoopCountdownMs ?? 0;

  const handleSpawnCustomWave = () => {
    if (!effectiveUnitClass) return;
    onSendCommand({
      action: PracticeAction.SPAWN_WAVE,
      wave: {
        unitTemplateId: effectiveUnitClass,
        count: waveState.waveCount,
        spawnPattern: waveState.spawnPattern,
        aiState: waveState.aiState,
        spawnX: waveState.spawnX,
        spawnY: waveState.spawnY,
      },
    });
  };

  const handleSpawnPresetWave = () => {
    if (!waveState.selectedPresetId) return;
    onSendCommand({
      action: PracticeAction.SPAWN_WAVE,
      wave: {
        presetId: waveState.selectedPresetId,
        count: 20,
        spawnPattern: waveState.spawnPattern,
        aiState: waveState.aiState,
        spawnX: waveState.spawnX,
        spawnY: waveState.spawnY,
      },
    });
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-3">
      <div className="max-w-5xl w-full mx-auto flex flex-col gap-2.5">
        {/* LIVE PRACTICE COMBAT TELEMETRY (Compact Top Strip) */}
        {telemetry && (
          <TacticalFrame
            variant="well"
            chamfer="sm"
            accent="amber"
            headerLeft={
              <span className="inline-flex items-center gap-1.5 text-[var(--spa-amber-hot)]">
                <Activity className="size-3.5" />
                <span>Combat Telemetry</span>
              </span>
            }
            headerRight={
              <span className="inline-flex items-center gap-2 text-[9px]">
                <span className="text-[var(--spa-text-muted)]">5s ROLLING</span>
                <span className="px-1.5 py-0.5 bg-[rgba(255,176,0,0.16)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-bold spa-tabular">
                  {activeEnemies} HOSTILES
                </span>
              </span>
            }
            contentClassName="p-2"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] gap-1.5 items-stretch">
              <TelemetryWell tone="emerald" compact label="DPS Dealt">
                <div className="text-sm font-extrabold text-[var(--spa-emerald)]">
                  {telemetry.dpsDealt.toFixed(1)}
                </div>
              </TelemetryWell>
              <TelemetryWell tone="danger" compact label="DPS Taken">
                <div className="text-sm font-extrabold text-[var(--spa-danger)]">
                  {telemetry.dpsTaken.toFixed(1)}
                </div>
              </TelemetryWell>
              <TelemetryWell tone="cyan" compact label="Accuracy">
                <div className="text-sm font-extrabold text-[var(--spa-cyan)]">
                  {telemetry.hitAccuracyPct.toFixed(1)}%
                </div>
              </TelemetryWell>
              <TelemetryWell tone="amber" compact label="Last TTK">
                <div className="text-sm font-extrabold text-[var(--spa-amber-hot)]">
                  {telemetry.lastTtkMs > 0 ? `${(telemetry.lastTtkMs / 1000).toFixed(2)}s` : '—'}
                </div>
              </TelemetryWell>

              <TelemetryWell
                compact
                tone={showCompactDpsHud ? 'cyan' : 'default'}
                className="col-span-2 sm:col-span-4 lg:col-span-1 flex items-center"
                contentClassName="px-2.5 py-1.5 w-full flex items-center justify-between gap-2.5"
              >
                <Label
                  htmlFor="practice-compact-dps-hud"
                  className="text-[10px] font-mono uppercase text-[var(--spa-text-secondary)] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Eye className="size-3 text-[var(--spa-cyan)] shrink-0" />
                  <span>Pin DPS HUD</span>
                </Label>
                <Switch
                  id="practice-compact-dps-hud"
                  checked={showCompactDpsHud}
                  onCheckedChange={onToggleCompactDpsHud}
                />
              </TelemetryWell>
            </div>
          </TacticalFrame>
        )}

        {/* MULTIPLAYER DUEL / GUEST CONTROL GROUP (Host Only, Compact Intrinsic Width) */}
        {isHost && (
          <TacticalFrame
            variant="well"
            chamfer="sm"
            accent="emerald"
            headerLeft={
              <span className="inline-flex items-center gap-1.5 text-[var(--spa-emerald)]">
                <Users className="size-3.5" />
                <span>Multiplayer Duel / Guest</span>
              </span>
            }
            headerRight={
              <span className="text-[9px] font-mono uppercase text-[var(--spa-text-muted)]">
                SEAT 3 · TEAM 2
              </span>
            }
            contentClassName="p-2 flex flex-wrap items-center gap-2"
          >
            <TelemetryWell
              compact
              tone={roomOpen ? 'emerald' : 'danger'}
              className="w-fit"
              contentClassName="px-2.5 py-1 flex items-center gap-2"
            >
              <Label
                htmlFor="practice-room-open"
                className="text-[10px] font-mono uppercase text-[var(--spa-text-primary)] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {roomOpen ? (
                  <Unlock className="size-3 text-[var(--spa-emerald)] shrink-0" />
                ) : (
                  <Lock className="size-3 text-[var(--spa-danger)] shrink-0" />
                )}
                <span>{roomOpen ? 'Open for Invite' : 'Locked'}</span>
              </Label>
              <Switch
                id="practice-room-open"
                checked={roomOpen}
                onCheckedChange={(checked) => onSetRoomOpen?.(checked)}
              />
            </TelemetryWell>

            <TelemetryWell
              compact
              tone={guestSeat ? 'emerald' : 'default'}
              className="w-fit max-w-[260px]"
              contentClassName="px-2.5 py-1 flex items-center gap-1.5 font-mono text-[10px]"
            >
              <span
                className={cn(
                  'inline-block size-1.5 shrink-0',
                  guestSeat ? 'bg-[var(--spa-emerald)]' : 'bg-[var(--spa-text-muted)]'
                )}
              />
              <span
                className={cn(
                  'uppercase truncate',
                  guestSeat ? 'text-[var(--spa-emerald)] font-bold' : 'text-[var(--spa-text-muted)]'
                )}
              >
                {guestSeat
                  ? `Guest: ${guestSeat.username || `Player #${guestSeat.playerId}`}`
                  : 'No Guest Connected'}
              </span>
            </TelemetryWell>

            <div className="flex flex-wrap items-center gap-1.5 w-fit">
              <span className="text-[9px] font-mono uppercase text-[var(--spa-text-muted)] whitespace-nowrap">
                Guest Survival
              </span>
              <ToggleGroup
                multiple={false}
                spacing={1}
                value={[String(guestSurvivalMode)]}
                onValueChange={(vals) => {
                  if (vals.length === 0) return;
                  const next = Number(vals[0]) as PracticeSurvivalMode;
                  onSendCommand(
                    {
                      action: PracticeAction.SET_SURVIVAL_MODE,
                      survivalMode: next,
                    },
                    2
                  );
                }}
                aria-label="Guest Survival Mode"
                className="w-[220px] grid grid-cols-2 gap-1 shrink-0"
              >
                <ToggleGroupItem
                  value={String(PracticeSurvivalMode.AUTO_RESPAWN)}
                  className={TOGGLE_ITEM_CYAN}
                >
                  Auto-Respawn 2s
                </ToggleGroupItem>
                <ToggleGroupItem
                  value={String(PracticeSurvivalMode.INVINCIBLE_FLOOR)}
                  className={TOGGLE_ITEM_EMERALD}
                >
                  Invincible 1 HP
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </TacticalFrame>
        )}

        {/* MAIN 2-COLUMN SANDBOX CONTROLS */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
          {/* LEFT: SURVIVAL & SIMULATION RULES (5 cols) */}
          <TacticalFrame
            variant="well"
            chamfer="sm"
            accent="cyan"
            className="lg:col-span-5"
            headerLeft={
              <span className="inline-flex items-center gap-1.5 text-[var(--spa-cyan)]">
                <Shield className="size-3.5" />
                <span>Survival &amp; Simulation</span>
              </span>
            }
            headerRight={
              <span className="text-[9px] text-[var(--spa-text-muted)] uppercase">
                {deployScope === PracticeDeployScope.SOLO
                  ? 'SOLO'
                  : deployScope === PracticeDeployScope.SQUAD
                  ? 'SQUAD'
                  : 'FULL FLEET'}
              </span>
            }
            contentClassName="p-2 flex flex-col gap-2"
          >
            <ToggleGroup
              multiple={false}
              spacing={1}
              value={[String(survivalMode)]}
              onValueChange={(vals) => {
                if (vals.length === 0) return;
                const next = Number(vals[0]) as PracticeSurvivalMode;
                onSendCommand({
                  action: PracticeAction.SET_SURVIVAL_MODE,
                  survivalMode: next,
                });
              }}
              aria-label="Practice Survival Mode"
              className="w-full max-w-[300px] grid grid-cols-2 gap-1.5"
            >
              <ToggleGroupItem
                value={String(PracticeSurvivalMode.AUTO_RESPAWN)}
                className={TOGGLE_ITEM_CYAN}
              >
                Auto-Respawn 2s
              </ToggleGroupItem>
              <ToggleGroupItem
                value={String(PracticeSurvivalMode.INVINCIBLE_FLOOR)}
                className={TOGGLE_ITEM_EMERALD}
              >
                Invincible 1 HP
              </ToggleGroupItem>
            </ToggleGroup>

            {deployScope !== PracticeDeployScope.SOLO && (
              <ToggleGroup
                multiple={false}
                spacing={1}
                value={[String(survivalScope)]}
                onValueChange={(vals) => {
                  if (vals.length === 0) return;
                  const next = Number(vals[0]) as PracticeSurvivalScope;
                  onSendCommand({
                    action: PracticeAction.SET_SURVIVAL_SCOPE,
                    survivalScope: next,
                  });
                }}
                aria-label="Practice Survival Scope"
                className="w-full max-w-[300px] grid grid-cols-2 gap-1.5"
              >
                <ToggleGroupItem
                  value={String(PracticeSurvivalScope.PLAYER_ONLY)}
                  className={TOGGLE_ITEM_AMBER}
                >
                  Player Ship Only
                </ToggleGroupItem>
                <ToggleGroupItem
                  value={String(PracticeSurvivalScope.ALL_FRIENDLY)}
                  className={TOGGLE_ITEM_AMBER}
                >
                  All Friendly Ships
                </ToggleGroupItem>
              </ToggleGroup>
            )}

            <div className="flex flex-col gap-1.5 max-w-[300px]">
              <TelemetryWell
                compact
                tone={infAmmo ? 'cyan' : 'default'}
                contentClassName="px-2 py-1.5 flex items-center justify-between gap-2"
              >
                <Label
                  htmlFor="practice-inf-ammo"
                  className="text-[10px] font-mono uppercase text-[var(--spa-text-primary)] flex items-center gap-1.5 cursor-pointer"
                >
                  <InfinityIcon className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
                  <span>Infinite Ammo &amp; Zero Reload</span>
                </Label>
                <Switch
                  id="practice-inf-ammo"
                  checked={infAmmo}
                  onCheckedChange={(checked) =>
                    onSendCommand({
                      action: PracticeAction.SET_INF_AMMO,
                      flagValue: checked,
                    })
                  }
                />
              </TelemetryWell>

              <TelemetryWell
                compact
                tone={aiFrozen ? 'amber' : 'default'}
                contentClassName="px-2 py-1.5 flex items-center justify-between gap-2"
              >
                <Label
                  htmlFor="practice-freeze-ai"
                  className="text-[10px] font-mono uppercase text-[var(--spa-text-primary)] flex items-center gap-1.5 cursor-pointer"
                >
                  <PauseCircle className="size-3.5 text-[var(--spa-amber-hot)] shrink-0" />
                  <span>Freeze Enemy AI</span>
                </Label>
                <Switch
                  id="practice-freeze-ai"
                  checked={aiFrozen}
                  onCheckedChange={(checked) =>
                    onSendCommand({
                      action: PracticeAction.TOGGLE_AI_FREEZE,
                      flagValue: checked,
                    })
                  }
                />
              </TelemetryWell>

              {deployScope === PracticeDeployScope.FULL_FLEET && (
                <TelemetryWell
                  compact
                  tone={deployCapUncapped ? 'emerald' : 'default'}
                  contentClassName="px-2 py-1.5 flex items-center justify-between gap-2"
                >
                  <Label
                    htmlFor="practice-uncap-limit"
                    className="text-[10px] font-mono uppercase text-[var(--spa-text-primary)] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Unlock className="size-3.5 text-[var(--spa-emerald)] shrink-0" />
                    <span>Uncap Fleet Unit Limit (200)</span>
                  </Label>
                  <Switch
                    id="practice-uncap-limit"
                    checked={deployCapUncapped}
                    onCheckedChange={(checked) =>
                      onSendCommand({
                        action: PracticeAction.TOGGLE_DEPLOY_CAP,
                        flagValue: checked,
                      })
                    }
                  />
                </TelemetryWell>
              )}
            </div>

            <div
              className={cn(
                'grid gap-1.5 pt-0.5 max-w-[300px]',
                onRespawnWithLatestConfig ? 'grid-cols-2' : 'grid-cols-1'
              )}
            >
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                onClick={() => onSendCommand({ action: PracticeAction.RESET_PLAYER })}
                className="w-full h-7 justify-center"
              >
                <RotateCcw className="size-3 text-[var(--spa-emerald)]" />
                <span>Instant Reset</span>
              </ChamferButton>
              {onRespawnWithLatestConfig && (
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={onRespawnWithLatestConfig}
                  className="w-full h-7 justify-center"
                >
                  <Crosshair className="size-3 text-[var(--spa-amber-hot)]" />
                  <span>Reload &amp; Respawn</span>
                </ChamferButton>
              )}
            </div>
          </TacticalFrame>

          {/* RIGHT: ENEMY WAVE SPAWNER (7 cols) */}
          <TacticalFrame
            variant="well"
            chamfer="sm"
            accent="amber"
            className="lg:col-span-7"
            headerLeft={
              <span className="inline-flex items-center gap-1.5 text-[var(--spa-amber-hot)]">
                <Swords className="size-3.5" />
                <span>Enemy Wave Spawner</span>
              </span>
            }
            headerRight={
              <span className="font-mono text-[9px] spa-tabular">
                ACTIVE <strong className="text-white">{activeEnemies}</strong>
              </span>
            }
            contentClassName="p-2 flex flex-col gap-2"
          >
            {/* DB Quick Presets */}
            {presetOptions.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-[9px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
                  Quick Presets (DB Commanders &amp; Formations)
                </span>
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0">
                    <TacticalSelect
                      compact
                      searchable
                      accent="amber"
                      value={waveState.selectedPresetId}
                      onValueChange={(v) => onWaveStateChange({ selectedPresetId: v })}
                      options={presetOptions}
                      placeholder="Select DB Commander / Preset..."
                      searchPlaceholder="Search commanders & presets..."
                      ariaLabel="Quick encounter preset"
                    />
                  </div>
                  <ChamferButton
                    type="button"
                    variant="primary"
                    size="xs"
                    disabled={!waveState.selectedPresetId}
                    onClick={handleSpawnPresetWave}
                    className="h-7 px-3 shrink-0"
                  >
                    <span>Drop</span>
                  </ChamferButton>
                </div>
              </div>
            )}

            {/* Custom Wave Builder */}
            <div className="flex flex-col gap-2 pt-1.5 border-t border-[var(--spa-border-dim)]">
              <span className="text-[9px] font-mono uppercase tracking-[0.14em] text-[var(--spa-cyan)]">
                Custom Wave Builder
              </span>

              {/* Chassis Selector + Compact Wave Count Slider */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <div className="sm:col-span-7 flex items-center gap-1.5 min-w-0">
                  <div className="flex-1 min-w-0">
                    <TacticalSelect
                      compact
                      searchable
                      accent="cyan"
                      value={effectiveUnitClass}
                      onValueChange={(v) => onWaveStateChange({ enemyUnitClass: v })}
                      options={unitOptions}
                      placeholder="Select enemy ship chassis..."
                      searchPlaceholder="Filter unit templates..."
                      ariaLabel="Enemy ship template"
                    />
                  </div>
                  {selectedEnemyUnit && (
                    <TelemetryWell
                      compact
                      tone="cyan"
                      className="shrink-0"
                      contentClassName="px-1.5 py-0.5 flex items-center gap-1"
                    >
                      <UnitSpriteShowcase
                        mode="single"
                        units={[
                          {
                            unitType: selectedEnemyUnit.unitClass,
                            facingDeg: -24,
                            sizeClassName: 'w-5 h-5',
                          },
                        ]}
                      />
                      <span className="font-mono text-[9px] text-[var(--spa-text-secondary)] spa-tabular">
                        {selectedEnemyUnit.weightClass}W
                      </span>
                    </TelemetryWell>
                  )}
                </div>

                <TelemetryWell
                  compact
                  className="sm:col-span-5"
                  contentClassName="px-2.5 py-1.5 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-[var(--spa-text-secondary)] uppercase">Count</span>
                    <strong className="text-[var(--spa-cyan)] spa-tabular">
                      {waveState.waveCount} {waveState.waveCount === 1 ? 'Ship' : 'Ships'}
                    </strong>
                  </div>
                  <Slider
                    aria-label="Enemy wave count"
                    min={1}
                    max={20}
                    step={1}
                    value={[waveState.waveCount]}
                    onValueChange={(vals) => {
                      const next = Array.isArray(vals) ? vals[0] : vals;
                      if (typeof next === 'number') onWaveStateChange({ waveCount: next });
                    }}
                  />
                </TelemetryWell>
              </div>

              {/* Spawn Pattern + Hostile AI Posture Side-by-Side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <span className="text-[9px] font-mono uppercase text-[var(--spa-text-muted)]">
                    Spawn Pattern
                  </span>
                  <ToggleGroup
                    multiple={false}
                    spacing={1}
                    value={[String(waveState.spawnPattern)]}
                    onValueChange={(vals) => {
                      if (vals.length === 0) return;
                      onWaveStateChange({ spawnPattern: Number(vals[0]) as PracticeSpawnPattern });
                    }}
                    aria-label="Enemy spawn pattern"
                    className="w-full max-w-[260px] grid grid-cols-3 gap-1"
                  >
                    <ToggleGroupItem
                      value={String(PracticeSpawnPattern.EDGE)}
                      className={TOGGLE_ITEM_CYAN}
                    >
                      Edge
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value={String(PracticeSpawnPattern.SURROUND)}
                      className={TOGGLE_ITEM_CYAN}
                    >
                      Surround
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value={String(PracticeSpawnPattern.FIXED_POINT)}
                      className={TOGGLE_ITEM_CYAN}
                    >
                      Fixed
                    </ToggleGroupItem>
                  </ToggleGroup>

                  {waveState.spawnPattern === PracticeSpawnPattern.FIXED_POINT && (
                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                      <label className="flex items-center gap-1 font-mono text-[10px] text-[var(--spa-text-secondary)]">
                        <span className="shrink-0">X</span>
                        <input
                          type="number"
                          value={waveState.spawnX}
                          onChange={(e) =>
                            onWaveStateChange({ spawnX: Number(e.target.value) || 0 })
                          }
                          className="spa-input-deck h-6 w-full px-1.5 font-mono text-[11px]"
                        />
                      </label>
                      <label className="flex items-center gap-1 font-mono text-[10px] text-[var(--spa-text-secondary)]">
                        <span className="shrink-0">Y</span>
                        <input
                          type="number"
                          value={waveState.spawnY}
                          onChange={(e) =>
                            onWaveStateChange({ spawnY: Number(e.target.value) || 0 })
                          }
                          className="spa-input-deck h-6 w-full px-1.5 font-mono text-[11px]"
                        />
                      </label>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[9px] font-mono uppercase text-[var(--spa-text-muted)]">
                    Hostile AI Posture
                  </span>
                  <ToggleGroup
                    multiple={false}
                    spacing={1}
                    value={[String(waveState.aiState)]}
                    onValueChange={(vals) => {
                      if (vals.length === 0) return;
                      onWaveStateChange({ aiState: Number(vals[0]) as PracticeEnemyAIState });
                    }}
                    aria-label="Hostile AI state"
                    className="w-full max-w-[260px] grid grid-cols-3 gap-1"
                  >
                    <ToggleGroupItem
                      value={String(PracticeEnemyAIState.PASSIVE_DUMMY)}
                      className={TOGGLE_ITEM_AMBER}
                    >
                      Dummy
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value={String(PracticeEnemyAIState.PATROL)}
                      className={TOGGLE_ITEM_AMBER}
                    >
                      Patrol
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value={String(PracticeEnemyAIState.AGGRESSIVE)}
                      className={TOGGLE_ITEM_AMBER}
                    >
                      Aggro
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
              </div>

              {/* Compact Action Bar: Spawn / Clear / Auto-Loop */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--spa-border-dim)]">
                <ChamferButton
                  type="button"
                  variant="primary"
                  size="xs"
                  disabled={!effectiveUnitClass}
                  onClick={handleSpawnCustomWave}
                  className="h-7 px-3 justify-center"
                >
                  <RefreshCw className="size-3" />
                  <span>Spawn Wave</span>
                </ChamferButton>
                <ChamferButton
                  type="button"
                  variant="danger"
                  size="xs"
                  onClick={() => onSendCommand({ action: PracticeAction.CLEAR_ENEMIES })}
                  className="h-7 px-3 justify-center"
                >
                  <Trash2 className="size-3" />
                  <span>Clear All</span>
                </ChamferButton>

                <TelemetryWell
                  compact
                  tone={waveLoopEnabled ? 'emerald' : 'default'}
                  className="ml-auto"
                  contentClassName="px-2 py-1 flex items-center gap-2"
                >
                  <Label
                    htmlFor="practice-wave-loop"
                    className="text-[10px] font-mono uppercase text-[var(--spa-text-primary)] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Repeat className="size-3 text-[var(--spa-emerald)] shrink-0" />
                    <span>Auto-Loop (3s)</span>
                  </Label>
                  <Switch
                    id="practice-wave-loop"
                    checked={waveLoopEnabled}
                    onCheckedChange={(checked) =>
                      onSendCommand({
                        action: PracticeAction.TOGGLE_WAVE_LOOP,
                        flagValue: checked,
                      })
                    }
                  />
                </TelemetryWell>
              </div>

              {waveLoopEnabled && loopCountdownMs > 0 && (
                <div className="relative h-6 px-4 flex items-center justify-center font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-emerald)] spa-tabular">
                  <span aria-hidden="true" className="spa-alert-bay-bg" />
                  <span className="relative z-10">
                    Next Wave Inbound · {(loopCountdownMs / 1000).toFixed(1)}s
                  </span>
                </div>
              )}
            </div>
          </TacticalFrame>
        </div>
      </div>
    </div>
  );
};
