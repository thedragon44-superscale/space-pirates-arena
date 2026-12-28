// src/components/spacePiratesArena/practice/PracticeControlDrawer.tsx
// Collapsible left-side Practice Mode control drawer (opposite right-side telemetry HUD).
// Pure FlatBuffers mutations via sendPracticeCommand; 100% DB-driven units & encounter presets.
import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Infinity as InfinityIcon,
  PauseCircle,
  RefreshCw,
  Repeat,
  RotateCcw,
  Shield,
  Sliders,
  Swords,
  Trash2,
  Unlock,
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
} from '../../../parsers/spacePiratesArenaCodec';
import type { LoreAISnapshot, SPAConfigSnapshot } from '../../../services/spaService';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ChamferButton } from '@/components/ui/tactical';

export interface PracticeControlDrawerProps {
  config: SPAConfigSnapshot;
  loreAI: LoreAISnapshot | null;
  telemetry: PracticeTelemetrySnapshot | null;
  arenaWidth: number;
  arenaHeight: number;
  onSendCommand: (cmd: PracticeCommandInput) => void;
  onOpenStaging: () => void;
}

export const PracticeControlDrawer: React.FC<PracticeControlDrawerProps> = ({
  config,
  loreAI,
  telemetry,
  arenaWidth,
  arenaHeight,
  onSendCommand,
  onOpenStaging,
}) => {
  const [open, setOpen] = useState<boolean>(true);

  const playableUnits = useMemo(
    () =>
      Object.values(config.units || {})
        .filter((u) => u.isEnabled && !u.isBase)
        .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)),
    [config.units]
  );

  // DB-backed Quick Presets (spa_ai_commanders + spa_ai_presets)
  const quickPresets = useMemo(() => {
    const items: { id: string; label: string; subtitle: string }[] = [];
    for (const cmd of loreAI?.commanders ?? []) {
      if (!cmd.isEnabled) continue;
      const unitCount = (cmd.squads ?? []).reduce((acc, sq) => acc + sq.units.length, 0);
      if (unitCount === 0 && (!cmd.individualUnits || cmd.individualUnits.length === 0)) continue;
      items.push({
        id: `commander:${cmd.commanderId}`,
        label: cmd.rankAbbr ? `${cmd.rankAbbr}. ${cmd.name}` : cmd.name,
        subtitle: `${cmd.navyName || 'Commander'} · ${Math.min(20, unitCount || cmd.individualUnits.length)} units`,
      });
    }
    for (const preset of config.aiPresets ?? []) {
      if (!preset.isEnabled) continue;
      const unitCount = (preset.squads ?? []).reduce((acc, sq) => acc + sq.units.length, 0);
      if (unitCount === 0 && (!preset.individualUnits || preset.individualUnits.length === 0)) {
        continue;
      }
      items.push({
        id: `preset:${preset.presetKey}`,
        label: preset.displayName || preset.presetKey,
        subtitle: `Preset · ${Math.min(20, unitCount || preset.individualUnits.length)} units`,
      });
    }
    return items;
  }, [loreAI, config.aiPresets]);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [enemyUnitClass, setEnemyUnitClass] = useState<string>(
    () => playableUnits[0]?.unitClass ?? ''
  );
  const [waveCount, setWaveCount] = useState<number>(3);
  const [spawnPattern, setSpawnPattern] = useState<PracticeSpawnPattern>(
    PracticeSpawnPattern.EDGE
  );
  const [aiState, setAiState] = useState<PracticeEnemyAIState>(
    PracticeEnemyAIState.AGGRESSIVE
  );
  const [spawnX, setSpawnX] = useState<number>(() => Math.round(arenaWidth * 0.72));
  const [spawnY, setSpawnY] = useState<number>(() => Math.round(arenaHeight * 0.5));

  const effectiveUnitClass = enemyUnitClass || playableUnits[0]?.unitClass || '';
  const deployScope = telemetry?.deployScope ?? PracticeDeployScope.SOLO;
  const survivalMode = telemetry?.survivalMode ?? PracticeSurvivalMode.AUTO_RESPAWN;
  const survivalScope = telemetry?.survivalScope ?? PracticeSurvivalScope.PLAYER_ONLY;
  const infAmmo = telemetry?.infAmmo ?? false;
  const aiFrozen = telemetry?.aiFrozen ?? false;
  const waveLoopEnabled = telemetry?.waveLoopEnabled ?? false;
  const deployCapUncapped = telemetry?.deployCapUncapped ?? false;
  const activeEnemies = telemetry?.activeEnemyCount ?? 0;
  const loopCountdownMs = telemetry?.waveLoopCountdownMs ?? 0;

  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const handleSpawnCustomWave = () => {
    if (!effectiveUnitClass) return;
    onSendCommand({
      action: PracticeAction.SPAWN_WAVE,
      wave: {
        unitTemplateId: effectiveUnitClass,
        count: waveCount,
        spawnPattern,
        aiState,
        spawnX,
        spawnY,
      },
    });
  };

  const handleSpawnPresetWave = (presetId: string) => {
    if (!presetId) return;
    onSendCommand({
      action: PracticeAction.SPAWN_WAVE,
      wave: {
        presetId,
        count: 20,
        spawnPattern,
        aiState,
        spawnX,
        spawnY,
      },
    });
  };

  if (!open) {
    return (
      <div
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        onWheel={stopBubble}
        onContextMenu={stopBubble}
        className="fixed top-2.5 left-3 z-40 pointer-events-auto"
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="h-8 px-2.5 inline-flex items-center gap-1.5 bg-[#070a12]/95 border border-[#ffb000]/75 hover:bg-[#131926] text-[#ffb000] font-mono text-[10px] font-bold uppercase tracking-wider shadow-[3px_3px_0px_#000000] cursor-pointer"
        >
          <Sliders className="size-3.5" />
          <span>Practice</span>
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Practice Mode Control Drawer"
      onPointerDown={stopBubble}
      onMouseDown={stopBubble}
      onWheel={stopBubble}
      onContextMenu={stopBubble}
      className="fixed top-2.5 left-3 z-40 w-[300px] max-h-[calc(100vh-110px)] flex flex-col bg-[#070a12]/95 border border-[#2b3040] shadow-[4px_4px_0px_#000000] text-[#f4f5f0] pointer-events-auto select-none"
    >
      {/* Header */}
      <div className="shrink-0 px-3 py-2 border-b border-[#2b3040] bg-[#0b101b] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Crosshair className="size-3.5 text-[#ffb000] shrink-0" />
          <span className="font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#ffb000] truncate">
            Practice Controls
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Change Loadout / Scope / Map"
            onClick={onOpenStaging}
            className="h-6 px-1.5 bg-[#121622] border border-[#2b3040] hover:border-[#00e5ff] text-[9px] font-mono uppercase text-slate-300 hover:text-[#00e5ff] cursor-pointer"
          >
            Staging
          </button>
          <button
            type="button"
            aria-label="Collapse Practice Drawer"
            onClick={() => setOpen(false)}
            className="size-6 inline-flex items-center justify-center bg-[#121622] border border-[#2b3040] hover:border-[#ffb000] text-slate-300 cursor-pointer"
          >
            <ChevronLeft className="size-3.5" />
          </button>
        </div>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3 flex flex-col gap-3.5 text-[11px] font-mono">
          {/* SURVIVAL & SIM SECTION */}
          <section className="flex flex-col gap-2">
            <div className="text-[9px] uppercase tracking-[0.14em] text-[#00e5ff] font-bold flex items-center gap-1">
              <Shield className="size-3" />
              <span>Survival &amp; Simulation</span>
            </div>

            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() =>
                  onSendCommand({
                    action: PracticeAction.SET_SURVIVAL_MODE,
                    survivalMode: PracticeSurvivalMode.AUTO_RESPAWN,
                  })
                }
                className={`py-1.5 px-1.5 text-[10px] uppercase border cursor-pointer ${
                  survivalMode === PracticeSurvivalMode.AUTO_RESPAWN
                    ? 'bg-[#00e5ff]/20 border-[#00e5ff] text-[#00e5ff] font-bold'
                    : 'bg-black/40 border-[#2b3040] text-slate-400 hover:text-white'
                }`}
              >
                Auto-Respawn 2s
              </button>
              <button
                type="button"
                onClick={() =>
                  onSendCommand({
                    action: PracticeAction.SET_SURVIVAL_MODE,
                    survivalMode: PracticeSurvivalMode.INVINCIBLE_FLOOR,
                  })
                }
                className={`py-1.5 px-1.5 text-[10px] uppercase border cursor-pointer ${
                  survivalMode === PracticeSurvivalMode.INVINCIBLE_FLOOR
                    ? 'bg-[#22f59e]/20 border-[#22f59e] text-[#22f59e] font-bold'
                    : 'bg-black/40 border-[#2b3040] text-slate-400 hover:text-white'
                }`}
              >
                Invincible 1 HP
              </button>
            </div>

            {deployScope !== PracticeDeployScope.SOLO && (
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onSendCommand({
                      action: PracticeAction.SET_SURVIVAL_SCOPE,
                      survivalScope: PracticeSurvivalScope.PLAYER_ONLY,
                    })
                  }
                  className={`py-1 px-1.5 text-[9px] uppercase border cursor-pointer ${
                    survivalScope === PracticeSurvivalScope.PLAYER_ONLY
                      ? 'bg-[#ffb000]/20 border-[#ffb000] text-[#ffb000] font-bold'
                      : 'bg-black/40 border-[#2b3040] text-slate-400 hover:text-white'
                  }`}
                >
                  Player Ship Only
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSendCommand({
                      action: PracticeAction.SET_SURVIVAL_SCOPE,
                      survivalScope: PracticeSurvivalScope.ALL_FRIENDLY,
                    })
                  }
                  className={`py-1 px-1.5 text-[9px] uppercase border cursor-pointer ${
                    survivalScope === PracticeSurvivalScope.ALL_FRIENDLY
                      ? 'bg-[#ffb000]/20 border-[#ffb000] text-[#ffb000] font-bold'
                      : 'bg-black/40 border-[#2b3040] text-slate-400 hover:text-white'
                  }`}
                >
                  All Friendly
                </button>
              </div>
            )}

            <div className="flex flex-col gap-1.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <Label
                  htmlFor="practice-inf-ammo"
                  className="text-[10px] uppercase text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <InfinityIcon className="size-3 text-[#00e5ff]" />
                  <span>Infinite Ammo</span>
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
              </div>

              <div className="flex items-center justify-between gap-2">
                <Label
                  htmlFor="practice-freeze-ai"
                  className="text-[10px] uppercase text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <PauseCircle className="size-3 text-[#ffb000]" />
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
              </div>

              {deployScope === PracticeDeployScope.FULL_FLEET && (
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="practice-uncap-limit"
                    className="text-[10px] uppercase text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Unlock className="size-3 text-[#22f59e]" />
                    <span>Uncap 15-Unit Limit</span>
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
                </div>
              )}
            </div>

            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={() => onSendCommand({ action: PracticeAction.RESET_PLAYER })}
              className="w-full h-7 justify-center border-[#22f59e]/60 text-[#22f59e]"
            >
              <RotateCcw className="size-3" />
              <span>Instant Reset</span>
            </ChamferButton>
          </section>

          <div className="border-t border-[#2b3040]" />

          {/* ENEMY WAVE CONFIGURATOR */}
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[9px] uppercase tracking-[0.14em] text-[#ffb000] font-bold flex items-center gap-1">
                <Swords className="size-3" />
                <span>Enemy Wave Spawner</span>
              </span>
              <span className="text-[9px] text-slate-400">
                Active: <strong className="text-white">{activeEnemies}</strong>
              </span>
            </div>

            {/* DB Quick Presets */}
            {quickPresets.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-[9px] uppercase text-slate-400">
                  Quick Presets (DB Commanders)
                </span>
                <div className="flex gap-1">
                  <select
                    aria-label="Quick encounter preset"
                    value={selectedPresetId}
                    onChange={(e) => setSelectedPresetId(e.target.value)}
                    className="h-7 flex-1 min-w-0 px-1.5 bg-black/70 border border-[#2b3040] text-[10px] text-white"
                  >
                    <option value="">Select DB Preset...</option>
                    {quickPresets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} ({p.subtitle})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedPresetId}
                    onClick={() => handleSpawnPresetWave(selectedPresetId)}
                    className="h-7 px-2 bg-[#ffb000]/20 border border-[#ffb000] text-[#ffb000] text-[10px] uppercase font-bold disabled:opacity-35 cursor-pointer"
                  >
                    Drop
                  </button>
                </div>
              </div>
            )}

            {/* Custom Wave Builder */}
            <div className="flex flex-col gap-1.5 pt-1">
              <span className="text-[9px] uppercase text-slate-400">Custom Wave Builder</span>
              <select
                aria-label="Enemy ship template"
                value={effectiveUnitClass}
                onChange={(e) => setEnemyUnitClass(e.target.value)}
                className="h-7 w-full px-1.5 bg-black/70 border border-[#2b3040] text-[10px] text-white"
              >
                {playableUnits.map((u) => (
                  <option key={u.unitClass} value={u.unitClass}>
                    {u.displayName} ({u.weightClass}W)
                  </option>
                ))}
              </select>

              <div>
                <div className="flex items-center justify-between text-[10px] mb-1">
                  <span className="text-slate-400 uppercase">Count</span>
                  <strong className="text-[#00e5ff]">{waveCount}</strong>
                </div>
                <Slider
                  min={1}
                  max={20}
                  step={1}
                  value={[waveCount]}
                  onValueChange={(vals) => {
                    const next = Array.isArray(vals) ? vals[0] : vals;
                    if (typeof next === 'number') setWaveCount(next);
                  }}
                />
              </div>

              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: PracticeSpawnPattern.EDGE, label: 'Edge' },
                    { id: PracticeSpawnPattern.SURROUND, label: 'Surround' },
                    { id: PracticeSpawnPattern.FIXED_POINT, label: 'Fixed' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSpawnPattern(p.id)}
                    className={`py-1 text-[9px] uppercase border cursor-pointer ${
                      spawnPattern === p.id
                        ? 'bg-[#00e5ff]/20 border-[#00e5ff] text-[#00e5ff] font-bold'
                        : 'bg-black/40 border-[#2b3040] text-slate-400'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {spawnPattern === PracticeSpawnPattern.FIXED_POINT && (
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex items-center gap-1 text-[9px] text-slate-400">
                    <span>X</span>
                    <input
                      type="number"
                      value={spawnX}
                      onChange={(e) => setSpawnX(Number(e.target.value) || 0)}
                      className="h-6 w-full px-1 bg-black/70 border border-[#2b3040] text-[10px] text-white"
                    />
                  </label>
                  <label className="flex items-center gap-1 text-[9px] text-slate-400">
                    <span>Y</span>
                    <input
                      type="number"
                      value={spawnY}
                      onChange={(e) => setSpawnY(Number(e.target.value) || 0)}
                      className="h-6 w-full px-1 bg-black/70 border border-[#2b3040] text-[10px] text-white"
                    />
                  </label>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: PracticeEnemyAIState.PASSIVE_DUMMY, label: 'Dummy' },
                    { id: PracticeEnemyAIState.PATROL, label: 'Patrol' },
                    { id: PracticeEnemyAIState.AGGRESSIVE, label: 'Aggro' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setAiState(st.id)}
                    className={`py-1 text-[9px] uppercase border cursor-pointer ${
                      aiState === st.id
                        ? 'bg-[#ffb000]/20 border-[#ffb000] text-[#ffb000] font-bold'
                        : 'bg-black/40 border-[#2b3040] text-slate-400'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <ChamferButton
                  type="button"
                  variant="primary"
                  size="xs"
                  onClick={handleSpawnCustomWave}
                  className="h-7 justify-center"
                >
                  <RefreshCw className="size-3" />
                  <span>Spawn Wave</span>
                </ChamferButton>
                <ChamferButton
                  type="button"
                  variant="danger"
                  size="xs"
                  onClick={() => onSendCommand({ action: PracticeAction.CLEAR_ENEMIES })}
                  className="h-7 justify-center"
                >
                  <Trash2 className="size-3" />
                  <span>Clear All</span>
                </ChamferButton>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <Label
                  htmlFor="practice-wave-loop"
                  className="text-[10px] uppercase text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Repeat className="size-3 text-[#22f59e]" />
                  <span>
                    Loop Wave (3s)
                    {waveLoopEnabled && loopCountdownMs > 0
                      ? ` · ${(loopCountdownMs / 1000).toFixed(1)}s`
                      : ''}
                  </span>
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
              </div>
            </div>
          </section>
        </div>
      </ScrollArea>
    </aside>
  );
};
