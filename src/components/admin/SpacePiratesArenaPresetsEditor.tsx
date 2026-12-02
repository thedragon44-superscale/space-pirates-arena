// src/components/admin/SpacePiratesArenaPresetsEditor.tsx
// Admin editor for spa_ai_presets (Starter Default loadout & curated fallback presets).
import React, { useEffect, useMemo, useState } from 'react';
import {
  SPAAIPreset,
  SPASquadComp,
  SPASquadDoctrine,
  SPASquadFormation,
  SPAUnitConfig,
  adminDeleteSPAAIPreset,
  adminSaveSPAAIPreset,
  computeSPASquadCost,
} from '../../services/spaService';
import { SQUAD_COLORS } from '../../utils/groupingColors';
import { GlassSelect, GlassSelectOption } from '../common/GlassSelect';
import { IconPlus, IconTrash } from '../common/TacticalIcons';

export interface SpacePiratesArenaPresetsEditorProps {
  presets: SPAAIPreset[];
  units: Record<string, SPAUnitConfig>;
  squadCostMultiplier: number;
  onConfigChanged: () => Promise<void>;
}

const FORMATION_OPTIONS: GlassSelectOption[] = [
  { value: 'wedge', label: 'Wedge', dotColor: '#fbbf24' },
  { value: 'line', label: 'Line', dotColor: '#38bdf8' },
  { value: 'flank', label: 'Flank', dotColor: '#a855f7' },
  { value: 'guard', label: 'Guard', dotColor: '#34d399' },
];

const DOCTRINE_OPTIONS: GlassSelectOption[] = [
  { value: 'skirmish_seek', label: 'Skirmish Seek', dotColor: '#22d3ee' },
  { value: 'raid_harvesters', label: 'Raid Harvesters', dotColor: '#fb7185' },
  { value: 'escort_harvesters', label: 'Escort Harvesters', dotColor: '#34d399' },
  { value: 'assault_base', label: 'Assault Base', dotColor: '#f97316' },
];

const SQUAD_IDS = [1, 2, 3, 4] as const;

function makeBlankSquads(): Record<number, SPASquadComp> {
  const out: Record<number, SPASquadComp> = {};
  for (const id of SQUAD_IDS) {
    out[id] = {
      id,
      name: `Squad ${id}`,
      formation: 'wedge',
      doctrine: 'skirmish_seek',
      leaderSlot: 0,
      units: [],
    };
  }
  return out;
}

export const SpacePiratesArenaPresetsEditor: React.FC<SpacePiratesArenaPresetsEditorProps> = ({
  presets,
  units,
  squadCostMultiplier,
  onConfigChanged,
}) => {
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [presetKey, setPresetKey] = useState<string>('');
  const [displayName, setDisplayName] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [isStarterDefault, setIsStarterDefault] = useState<boolean>(false);
  const [isEnabled, setIsEnabled] = useState<boolean>(true);
  const [indivUnits, setIndivUnits] = useState<string[]>([]);
  const [squadsById, setSquadsById] = useState<Record<number, SPASquadComp>>(makeBlankSquads());
  const [addUnitToSquad, setAddUnitToSquad] = useState<Record<number, string>>({});

  const [busy, setBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const deployableUnits = useMemo(
    () =>
      Object.values(units)
        .filter((u) => u.isEnabled && !u.isBase)
        .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost),
    [units]
  );

  const unitOptions = useMemo<GlassSelectOption[]>(
    () =>
      deployableUnits.map((u) => ({
        value: u.unitClass,
        label: `${u.displayName} ($${u.resourceCost})`,
        badge: `${u.weightClass}W`,
      })),
    [deployableUnits]
  );

  const hydrate = (p: SPAAIPreset | null) => {
    if (!p) {
      setSelectedKey('__new__');
      setPresetKey('');
      setDisplayName('');
      setDescription('');
      setIsStarterDefault(false);
      setIsEnabled(true);
      const firstHarv = deployableUnits.find((u) => u.isHarvester)?.unitClass;
      setIndivUnits(firstHarv ? [firstHarv] : []);
      setSquadsById(makeBlankSquads());
      return;
    }
    setSelectedKey(p.presetKey);
    setPresetKey(p.presetKey);
    setDisplayName(p.displayName);
    setDescription(p.description || '');
    setIsStarterDefault(p.isStarterDefault);
    setIsEnabled(p.isEnabled);
    setIndivUnits([...(p.individualUnits || [])]);
    const sqMap = makeBlankSquads();
    for (const sqId of SQUAD_IDS) {
      const found = (p.squads || []).find((s) => s.id === sqId);
      if (found) sqMap[sqId] = { ...found, units: [...found.units] };
    }
    setSquadsById(sqMap);
  };

  useEffect(() => {
    if (!selectedKey && presets.length > 0) {
      hydrate(presets[0]);
    } else if (selectedKey && selectedKey !== '__new__') {
      const found = presets.find((p) => p.presetKey === selectedKey);
      if (found) hydrate(found);
    }
  }, [presets]);

  const presetOptions = useMemo<GlassSelectOption[]>(() => {
    const opts: GlassSelectOption[] = [
      { value: '__new__', label: '+ Create New Preset', dotColor: '#34d399' },
    ];
    for (const p of presets) {
      opts.push({
        value: p.presetKey,
        label: `${p.displayName}${p.isStarterDefault ? ' ★ Starter' : ''}${p.isEnabled ? '' : ' (Off)'}`,
        dotColor: p.isStarterDefault ? '#fbbf24' : '#38bdf8',
      });
    }
    return opts;
  }, [presets]);

  const toggleIndivUnit = (cls: string) => {
    setIndivUnits((prev) =>
      prev.includes(cls) ? prev.filter((x) => x !== cls) : prev.length < 8 ? [...prev, cls] : prev
    );
  };

  const handleSave = async () => {
    if (!displayName.trim()) {
      setErrorMsg('Display name is required.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const validSquads = SQUAD_IDS.map((id) => squadsById[id])
        .filter((sq): sq is SPASquadComp => !!sq && sq.units.length >= 2)
        .map((sq, i) => ({ ...sq, id: i + 1, name: sq.name.trim() || `Squad ${i + 1}` }));

      const res = await adminSaveSPAAIPreset({
        presetKey: selectedKey === '__new__' ? presetKey.trim() : selectedKey,
        displayName: displayName.trim(),
        description: description.trim(),
        isStarterDefault,
        isEnabled,
        individualUnits: indivUnits,
        squads: validSquads,
        battalions: [],
      });
      await onConfigChanged();
      setSelectedKey(res.preset.presetKey);
      setStatusMsg(`Saved preset "${res.preset.displayName}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save preset');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedKey || selectedKey === '__new__') return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminDeleteSPAAIPreset(selectedKey);
      await onConfigChanged();
      setSelectedKey('');
      setStatusMsg('Deleted preset.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete preset');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'h-8 px-2.5 rounded-md bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-slate-100 text-xs';

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl bg-[#040814]/55 border border-white/[0.08] p-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1 min-w-[240px]">
          <span className="text-[10px] font-mono uppercase text-cyan-300">Select Preset</span>
          <GlassSelect
            value={selectedKey || '__new__'}
            options={presetOptions}
            onChange={(val) => {
              setStatusMsg(null);
              setErrorMsg(null);
              if (val === '__new__') {
                hydrate(null);
              } else {
                const found = presets.find((p) => p.presetKey === val) || null;
                hydrate(found);
              }
            }}
            accent="cyan"
            size="sm"
          />
        </div>

        <label className="flex flex-col gap-1 flex-1 min-w-[180px]">
          <span className="text-[10px] font-mono uppercase text-slate-400">Display Name</span>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Corsair Vanguard"
            className={inputCls}
          />
        </label>

        {selectedKey === '__new__' && (
          <label className="flex flex-col gap-1 w-44">
            <span className="text-[10px] font-mono uppercase text-slate-400">Preset Key</span>
            <input
              type="text"
              value={presetKey}
              onChange={(e) => setPresetKey(e.target.value)}
              placeholder="auto-from-name"
              className={`${inputCls} font-mono`}
            />
          </label>
        )}

        <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md bg-[#040814]/90 border border-amber-400/35 text-xs font-mono text-amber-300 cursor-pointer">
          <input
            type="checkbox"
            checked={isStarterDefault}
            onChange={(e) => setIsStarterDefault(e.target.checked)}
            className="accent-amber-400 cursor-pointer"
          />
          <span>Starter Default</span>
        </label>

        <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md bg-[#040814]/90 border border-white/10 text-xs font-mono text-emerald-300 cursor-pointer">
          <input
            type="checkbox"
            checked={isEnabled}
            onChange={(e) => setIsEnabled(e.target.checked)}
            className="accent-emerald-400 cursor-pointer"
          />
          <span>Enabled</span>
        </label>

        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            disabled={busy}
            onClick={handleSave}
            className="h-8 px-4 rounded-md bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-slate-950 font-display text-xs font-bold uppercase tracking-wider cursor-pointer transition"
          >
            {busy ? 'Saving...' : 'Save Preset'}
          </button>
          {selectedKey && selectedKey !== '__new__' && !isStarterDefault && (
            <button
              type="button"
              disabled={busy}
              onClick={handleDelete}
              className="h-8 px-2.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-300 cursor-pointer transition"
              title="Delete Preset"
            >
              <IconTrash size={13} />
            </button>
          )}
        </div>
      </div>

      {errorMsg && <div className="text-xs font-mono text-rose-300">{errorMsg}</div>}
      {!errorMsg && statusMsg && <div className="text-xs font-mono text-emerald-300">{statusMsg}</div>}

      <div className="rounded-xl bg-[#040814]/55 border border-white/[0.08] p-4 flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Description</span>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe this starter / fallback fleet..."
            className={inputCls}
          />
        </label>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-mono uppercase text-cyan-300">
              Individual Units ({indivUnits.length}/8)
            </span>
            <span className="text-[10px] font-mono text-slate-500">
              Include at least 1 harvester for starter loadouts
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {deployableUnits.map((u) => {
              const active = indivUnits.includes(u.unitClass);
              return (
                <button
                  key={u.unitClass}
                  type="button"
                  onClick={() => toggleIndivUnit(u.unitClass)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border cursor-pointer transition ${
                    active
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                      : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {u.displayName} (${u.resourceCost})
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4 Squad Comps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {SQUAD_IDS.map((sqId) => {
          const sq = squadsById[sqId];
          const color = SQUAD_COLORS[sqId];
          const cost = computeSPASquadCost(sq, units, squadCostMultiplier);
          const pickCls = addUnitToSquad[sqId] || deployableUnits[0]?.unitClass || '';

          return (
            <div
              key={sqId}
              className="rounded-xl bg-[#040814]/65 border border-white/[0.08] p-3 flex flex-col gap-2.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-slate-950"
                  style={{ backgroundColor: color.hex }}
                >
                  S{sqId}
                </span>
                <input
                  type="text"
                  value={sq.name}
                  onChange={(e) =>
                    setSquadsById((prev) => ({
                      ...prev,
                      [sqId]: { ...prev[sqId], name: e.target.value },
                    }))
                  }
                  className="h-7 px-2 rounded bg-[#070c18] border border-white/10 text-xs text-white flex-1 min-w-[110px]"
                />
                <GlassSelect
                  value={sq.formation}
                  options={FORMATION_OPTIONS}
                  onChange={(val) =>
                    setSquadsById((prev) => ({
                      ...prev,
                      [sqId]: { ...prev[sqId], formation: val as SPASquadFormation },
                    }))
                  }
                  accent="amber"
                  size="xs"
                  className="w-24"
                />
                <GlassSelect
                  value={sq.doctrine}
                  options={DOCTRINE_OPTIONS}
                  onChange={(val) =>
                    setSquadsById((prev) => ({
                      ...prev,
                      [sqId]: { ...prev[sqId], doctrine: val as SPASquadDoctrine },
                    }))
                  }
                  accent="cyan"
                  size="xs"
                  className="w-36"
                />
                {cost > 0 && (
                  <span className="text-[11px] font-mono font-bold text-amber-300">${cost}</span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 min-h-[30px]">
                {sq.units.length === 0 ? (
                  <span className="text-[11px] font-mono text-slate-500">
                    Empty squad (needs 2–5 ships to save)
                  </span>
                ) : (
                  sq.units.map((cls, i) => (
                    <span
                      key={`${cls}-${i}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[11px] font-mono text-slate-200"
                    >
                      <span>{units[cls]?.displayName || cls}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setSquadsById((prev) => ({
                            ...prev,
                            [sqId]: {
                              ...prev[sqId],
                              units: prev[sqId].units.filter((_, idx) => idx !== i),
                            },
                          }))
                        }
                        className="text-rose-300 hover:text-rose-200 cursor-pointer ml-0.5"
                      >
                        ✕
                      </button>
                    </span>
                  ))
                )}
              </div>

              {sq.units.length < 5 && (
                <div className="flex items-center gap-1.5 pt-1 border-t border-white/[0.06]">
                  <GlassSelect
                    value={pickCls}
                    options={unitOptions}
                    onChange={(val) => setAddUnitToSquad((prev) => ({ ...prev, [sqId]: val }))}
                    accent="cyan"
                    size="xs"
                    className="flex-1"
                  />
                  <button
                    type="button"
                    disabled={!pickCls}
                    onClick={() =>
                      setSquadsById((prev) => ({
                        ...prev,
                        [sqId]: { ...prev[sqId], units: [...prev[sqId].units, pickCls] },
                      }))
                    }
                    className="h-7 px-2.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                  >
                    <IconPlus size={10} /> Add Ship
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
