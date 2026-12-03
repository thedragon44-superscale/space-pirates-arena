// src/components/casino/admin/SpacePiratesArenaLoreAIEditor.tsx
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AI_FLAGSHIP_NAV_ARCHETYPES,
  AIDeployProfile,
  AIDeployTempo,
  AIFlagshipNavConfig,
  AIFlagshipNavStance,
  AIOpeningDoctrine,
  AISquadRotation,
  LoreAISnapshot,
  SPAAICommander,
  SPASquadComp,
  SPASquadDoctrine,
  SPASquadFormation,
  SPAUnitConfig,
  adminDeleteLoreNation,
  adminDeleteLoreNavalRank,
  adminDeleteLoreNavy,
  adminDeleteLorePlanet,
  adminDeleteSPAAICommander,
  adminSaveLoreNation,
  adminSaveLoreNavalRank,
  adminSaveLoreNavy,
  adminSaveLorePlanet,
  adminSaveSPAAICommander,
  computeSPASquadCost,
  defaultAIDeployProfile,
  defaultAIFlagshipNavConfig,
  fetchSPALoreAI,
  normalizeAIDeployProfile,
  normalizeAIFlagshipNavConfig,
} from '../../services/spaService';
import {
  ALL_SQUAD_IDS,
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../utils/groupingColors';
import { GlassSelect, GlassSelectOption } from '../common/GlassSelect';
import { IconPlus, IconTrash } from '../common/TacticalIcons';

export interface SpacePiratesArenaLoreAIEditorProps {
  units: Record<string, SPAUnitConfig>;
  squadCostMultiplier: number;
  onChanged?: () => void;
}

type EditorTab = 'commanders' | 'lore';

const FORMATION_SLOTS = [0, 1, 2, 3, 4] as const;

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

const TEMPO_OPTIONS: GlassSelectOption[] = [
  { value: 'adaptive', label: 'Adaptive', dotColor: '#38bdf8' },
  { value: 'swarm_stream', label: 'Swarm Stream', dotColor: '#34d399' },
  { value: 'wave_hoarder', label: 'Wave Hoarder', dotColor: '#fbbf24' },
];

const OPENING_OPTIONS: GlassSelectOption[] = [
  { value: 'balanced', label: 'Balanced', dotColor: '#38bdf8' },
  { value: 'eco_boom', label: 'Eco Boom', dotColor: '#34d399' },
  { value: 'early_raider', label: 'Early Raider', dotColor: '#fb7185' },
];

const ROTATION_OPTIONS: GlassSelectOption[] = [
  { value: 'situational', label: 'Situational', dotColor: '#38bdf8' },
  { value: 'sequential', label: 'Sequential', dotColor: '#fbbf24' },
  { value: 'weighted_random', label: 'Weighted Random', dotColor: '#a855f7' },
];

function makeBlankSquads(): Record<number, SPASquadComp> {
  const out: Record<number, SPASquadComp> = {};
  for (const id of ALL_SQUAD_IDS) {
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

export const SpacePiratesArenaLoreAIEditor: React.FC<SpacePiratesArenaLoreAIEditorProps> = ({
  units,
  squadCostMultiplier,
  onChanged,
}) => {
  const [tab, setTab] = useState<EditorTab>('commanders');
  const [snapshot, setSnapshot] = useState<LoreAISnapshot>({
    planets: [],
    nations: [],
    navies: [],
    ranks: [],
    commanders: [],
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Selected Commander Draft State
  const [selectedCmdId, setSelectedCmdId] = useState<number>(0); // 0 = new commander
  const [cmdName, setCmdName] = useState<string>('');
  const [cmdCallsign, setCmdCallsign] = useState<string>('');
  const [cmdBio, setCmdBio] = useState<string>('');
  const [cmdNavyId, setCmdNavyId] = useState<number>(0);
  const [cmdRankId, setCmdRankId] = useState<number>(0);
  const [cmdEnabled, setCmdEnabled] = useState<boolean>(true);
  const [cmdProfile, setCmdProfile] = useState<AIDeployProfile>(defaultAIDeployProfile());
  const [cmdFlagshipNav, setCmdFlagshipNav] = useState<AIFlagshipNavConfig>(
    defaultAIFlagshipNavConfig()
  );
  const [squadsById, setSquadsById] = useState<Record<number, SPASquadComp>>(makeBlankSquads());
  const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
  const [pickerTarget, setPickerTarget] = useState<{ squadId: number; slotIdx: number } | null>(
    null
  );

  // Lore Quick-Add Form State
  const [newPlanetName, setNewPlanetName] = useState<string>('');
  const [newPlanetColor, setNewPlanetColor] = useState<string>('#38bdf8');
  const [newNationName, setNewNationName] = useState<string>('');
  const [newNationPlanetId, setNewNationPlanetId] = useState<number>(0);
  const [newNavyName, setNewNavyName] = useState<string>('');
  const [newNavyNationId, setNewNavyNationId] = useState<number>(0);
  const [newNavyColor, setNewNavyColor] = useState<string>('#fbbf24');
  const [newRankTitle, setNewRankTitle] = useState<string>('');
  const [newRankAbbr, setNewRankAbbr] = useState<string>('');
  const [newRankOrder, setNewRankOrder] = useState<number>(1);

  // Inline Lore Edit State
  const [editPlanet, setEditPlanet] = useState<{
    planetId: number;
    planetKey: string;
    name: string;
    description: string;
    accentColor: string;
  } | null>(null);
  const [editNation, setEditNation] = useState<{
    nationId: number;
    planetId: number;
    nationKey: string;
    name: string;
    description: string;
    accentColor: string;
  } | null>(null);
  const [editNavy, setEditNavy] = useState<{
    navyId: number;
    nationId: number;
    navyKey: string;
    name: string;
    doctrineSummary: string;
    accentColor: string;
  } | null>(null);
  const [editRank, setEditRank] = useState<{
    rankId: number;
    rankOrder: number;
    title: string;
    abbreviation: string;
  } | null>(null);

  const deployableUnits = useMemo<SPAUnitConfig[]>(() => {
    return Object.values(units)
      .filter((u) => u.isEnabled && !u.isBase)
      .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost);
  }, [units]);

  const defaultHarvester = useMemo(() => {
    return deployableUnits.find((u) => u.isHarvester)?.unitClass || 'mining_barge';
  }, [deployableUnits]);

  const hydrateCommanderDraft = useCallback(
    (cmd: SPAAICommander | null, snap: LoreAISnapshot) => {
      if (!cmd) {
        setSelectedCmdId(0);
        setCmdName('');
        setCmdCallsign('');
        setCmdBio('');
        setCmdNavyId(snap.navies[0]?.navyId || 0);
        setCmdRankId(snap.ranks[0]?.rankId || 0);
        setCmdEnabled(true);
        setCmdProfile(defaultAIDeployProfile());
        setCmdFlagshipNav(defaultAIFlagshipNavConfig());
        setSquadsById(makeBlankSquads());
        return;
      }

      setSelectedCmdId(cmd.commanderId);
      setCmdName(cmd.name);
      setCmdCallsign(cmd.callsign || '');
      setCmdBio(cmd.bio || '');
      setCmdNavyId(cmd.navyId);
      setCmdRankId(cmd.rankId);
      setCmdEnabled(cmd.isEnabled);
      setCmdProfile(normalizeAIDeployProfile(cmd.deployProfile));
      setCmdFlagshipNav(normalizeAIFlagshipNavConfig(cmd.flagshipNavConfig));

      const nextSquads = makeBlankSquads();
      for (const sqId of ALL_SQUAD_IDS) {
        const found = (cmd.squads || []).find((s) => s.id === sqId);
        if (found) {
          nextSquads[sqId] = { ...found, units: [...found.units] };
        }
      }
      setSquadsById(nextSquads);
    },
    []
  );

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchSPALoreAI(true);
      setSnapshot(data);
      if (data.planets.length > 0 && newNationPlanetId === 0) {
        setNewNationPlanetId(data.planets[0].planetId);
      }
      if (data.nations.length > 0 && newNavyNationId === 0) {
        setNewNavyNationId(data.nations[0].nationId);
      }
      if (data.commanders.length > 0) {
        hydrateCommanderDraft(data.commanders[0], data);
      } else {
        hydrateCommanderDraft(null, data);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Lore & AI Commanders');
    } finally {
      setLoading(false);
    }
  }, [hydrateCommanderDraft, newNationPlanetId, newNavyNationId]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  const commanderOptions = useMemo<GlassSelectOption[]>(() => {
    const opts: GlassSelectOption[] = [
      { value: '0', label: '+ New AI Naval Commander', dotColor: '#34d399' },
    ];
    for (const c of snapshot.commanders) {
      const prefix = c.rankAbbr ? `${c.rankAbbr} ` : '';
      opts.push({
        value: String(c.commanderId),
        label: `${prefix}${c.name}${c.isEnabled ? '' : ' (Disabled)'}`,
        badge: c.navyName || undefined,
        dotColor: c.navyAccentColor || '#38bdf8',
      });
    }
    return opts;
  }, [snapshot.commanders]);

  const navyOptions = useMemo<GlassSelectOption[]>(
    () =>
      snapshot.navies.map((n) => ({
        value: String(n.navyId),
        label: n.name,
        dotColor: n.accentColor || '#fbbf24',
      })),
    [snapshot.navies]
  );

  const rankOptions = useMemo<GlassSelectOption[]>(
    () =>
      snapshot.ranks.map((r) => ({
        value: String(r.rankId),
        label: `${r.title} (${r.abbreviation})`,
      })),
    [snapshot.ranks]
  );

  const planetOptions = useMemo<GlassSelectOption[]>(
    () =>
      snapshot.planets.map((p) => ({
        value: String(p.planetId),
        label: p.name,
        dotColor: p.accentColor || '#38bdf8',
      })),
    [snapshot.planets]
  );

  const nationOptions = useMemo<GlassSelectOption[]>(
    () =>
      snapshot.nations.map((n) => ({
        value: String(n.nationId),
        label: n.name,
        dotColor: n.accentColor || '#34d399',
      })),
    [snapshot.nations]
  );

  const visibleSquadIds =
    activeBattalion === 1 ? BATTALION_1_SQUAD_IDS : BATTALION_2_SQUAD_IDS;

  const battalionCounts = useMemo(() => {
    let b1 = 0;
    let b2 = 0;
    for (const id of BATTALION_1_SQUAD_IDS) {
      if ((squadsById[id]?.units.length ?? 0) > 0) b1++;
    }
    for (const id of BATTALION_2_SQUAD_IDS) {
      if ((squadsById[id]?.units.length ?? 0) > 0) b2++;
    }
    return { b1, b2 };
  }, [squadsById]);

  const roleSquadOptions = useMemo<GlassSelectOption[]>(() => {
    const opts: GlassSelectOption[] = [{ value: '0', label: 'Auto (By Role)', dotColor: '#94a3b8' }];
    for (const id of ALL_SQUAD_IDS) {
      const sq = squadsById[id];
      const count = sq?.units.length ?? 0;
      const col = SQUAD_COLORS[id] || SQUAD_COLORS[0];
      opts.push({
        value: String(id),
        label: `[${id}] ${sq?.name || `Squad ${id}`}${count > 0 ? ` (${count})` : ' · Empty'}`,
        dotColor: col.hex,
      });
    }
    return opts;
  }, [squadsById]);

  const handleSetSquadWeight = (sqId: number, weight: number) => {
    const clamped = Math.max(0, Math.min(100, Math.floor(weight)));
    setCmdProfile((p) => {
      const next = [...p.squadWeights];
      next[sqId - 1] = clamped;
      return { ...p, squadWeights: next };
    });
  };

  const handleSetSquadCooldown = (sqId: number, cdSec: number) => {
    const clamped = Math.max(0, Math.min(60, cdSec));
    setCmdProfile((p) => {
      const next = [...p.squadCooldownsSec];
      next[sqId - 1] = clamped;
      return { ...p, squadCooldownsSec: next };
    });
  };

  const handleAppendOpeningSquad = (sqId: number) => {
    setCmdProfile((p) => {
      if (p.openingSequence.length >= 6) return p;
      return { ...p, openingSequence: [...p.openingSequence, sqId] };
    });
  };

  const handleRemoveOpeningStep = (idx: number) => {
    setCmdProfile((p) => ({
      ...p,
      openingSequence: p.openingSequence.filter((_, i) => i !== idx),
    }));
  };

  // Squad docking handlers (mirrors ArenaDockingCard.tsx)
  const handleUpdateSquadMeta = (
    squadId: number,
    patch: Partial<Pick<SPASquadComp, 'name' | 'formation' | 'doctrine'>>
  ) => {
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq) return prev;
      return { ...prev, [squadId]: { ...sq, ...patch } };
    });
  };

  const handleDockUnit = (unitClass: string) => {
    if (!pickerTarget) return;
    const { squadId } = pickerTarget;
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq || sq.units.length >= 5) return prev;
      return { ...prev, [squadId]: { ...sq, units: [...sq.units, unitClass] } };
    });
    setPickerTarget(null);
  };

  const handleUndockSquadUnit = (squadId: number, slotIdx: number) => {
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq) return prev;
      const nextUnits = sq.units.filter((_, i) => i !== slotIdx);
      const nextLeader =
        sq.leaderSlot === slotIdx
          ? 0
          : sq.leaderSlot > slotIdx
          ? sq.leaderSlot - 1
          : sq.leaderSlot;
      return {
        ...prev,
        [squadId]: { ...sq, units: nextUnits, leaderSlot: Math.max(0, nextLeader) },
      };
    });
  };

  const handleSetSquadLeader = (squadId: number, slotIdx: number) => {
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq) return prev;
      return { ...prev, [squadId]: { ...sq, leaderSlot: slotIdx } };
    });
  };

  const handleSaveCommander = async () => {
    if (!cmdName.trim()) {
      setErrorMsg('Commander name is required.');
      return;
    }
    if (cmdNavyId <= 0 || cmdRankId <= 0) {
      setErrorMsg('Select both a Navy and a Naval Rank (create them in the Lore tab first if empty).');
      return;
    }

    const validSquads = ALL_SQUAD_IDS.map((id) => squadsById[id])
      .filter((sq): sq is SPASquadComp => !!sq && sq.units.length >= 1)
      .map((sq) => ({
        ...sq,
        id: sq.id,
        name: sq.name.trim() || `Squad ${sq.id}`,
      }));

    if (validSquads.length === 0) {
      setErrorMsg('Dock at least 1 squad (1–5 ships) for this AI commander.');
      return;
    }

    const indivSet = new Set<string>();
    for (const sq of validSquads) {
      for (const cls of sq.units) {
        indivSet.add(cls);
      }
    }
    if (indivSet.size === 0 && defaultHarvester) {
      indivSet.add(defaultHarvester);
    }

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await adminSaveSPAAICommander({
        commanderId: selectedCmdId > 0 ? selectedCmdId : undefined,
        navyId: cmdNavyId,
        rankId: cmdRankId,
        name: cmdName.trim(),
        callsign: cmdCallsign.trim(),
        bio: cmdBio.trim(),
        individualUnits: Array.from(indivSet),
        squads: validSquads,
        deployProfile: cmdProfile,
        flagshipNavConfig: cmdFlagshipNav,
        isEnabled: cmdEnabled,
      });
      setSnapshot(res.snapshot);
      const saved = res.snapshot.commanders.find((c) => c.commanderId === res.commanderId) || null;
      hydrateCommanderDraft(saved, res.snapshot);
      setStatusMsg(`Saved AI Commander "${cmdName.trim()}".`);
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save AI commander');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCommander = async () => {
    if (selectedCmdId <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await adminDeleteSPAAICommander(selectedCmdId);
      setSnapshot(res.snapshot);
      hydrateCommanderDraft(res.snapshot.commanders[0] || null, res.snapshot);
      setStatusMsg('Deleted AI Commander.');
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete AI commander');
    } finally {
      setBusy(false);
    }
  };

  // Lore CRUD handlers
  const handleAddPlanet = async () => {
    if (!newPlanetName.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const key = newPlanetName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const res = await adminSaveLorePlanet({
        planetKey: key,
        name: newPlanetName.trim(),
        description: '',
        accentColor: newPlanetColor,
      });
      setSnapshot(res.snapshot);
      setNewPlanetName('');
      if (newNationPlanetId === 0) setNewNationPlanetId(res.planetId);
      setStatusMsg('Added planet.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save planet');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNation = async () => {
    if (!newNationName.trim() || newNationPlanetId <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const key = newNationName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const res = await adminSaveLoreNation({
        planetId: newNationPlanetId,
        nationKey: key,
        name: newNationName.trim(),
        description: '',
        accentColor: '#34d399',
      });
      setSnapshot(res.snapshot);
      setNewNationName('');
      if (newNavyNationId === 0) setNewNavyNationId(res.nationId);
      setStatusMsg('Added nation.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save nation');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNavy = async () => {
    if (!newNavyName.trim() || newNavyNationId <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const key = newNavyName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const res = await adminSaveLoreNavy({
        nationId: newNavyNationId,
        navyKey: key,
        name: newNavyName.trim(),
        doctrineSummary: '',
        accentColor: newNavyColor,
      });
      setSnapshot(res.snapshot);
      setNewNavyName('');
      if (cmdNavyId === 0) setCmdNavyId(res.navyId);
      setStatusMsg('Added navy.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save navy');
    } finally {
      setBusy(false);
    }
  };

  const handleAddRank = async () => {
    if (!newRankTitle.trim() || !newRankAbbr.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await adminSaveLoreNavalRank({
        rankOrder: newRankOrder,
        title: newRankTitle.trim(),
        abbreviation: newRankAbbr.trim(),
      });
      setSnapshot(res.snapshot);
      setNewRankTitle('');
      setNewRankAbbr('');
      setNewRankOrder((prev) => prev + 1);
      if (cmdRankId === 0) setCmdRankId(res.rankId);
      setStatusMsg('Added naval rank.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save naval rank');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'h-7 px-2 rounded-md bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-slate-100 font-mono text-[11px]';

  if (loading) {
    return (
      <div className="py-8 text-center text-xs font-mono text-slate-400">
        Loading Lore &amp; AI Naval Commanders...
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('commanders')}
            className={`h-7 px-3 rounded-lg font-display text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition ${
              tab === 'commanders'
                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            AI Naval Commanders ({snapshot.commanders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('lore')}
            className={`h-7 px-3 rounded-lg font-display text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition ${
              tab === 'lore'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            Canon Lore Hierarchy
          </button>
        </div>

        <div className="text-[10px] font-mono">
          {errorMsg && <span className="text-rose-300">{errorMsg}</span>}
          {!errorMsg && statusMsg && <span className="text-emerald-300">{statusMsg}</span>}
        </div>
      </div>

      {/* TAB 1: AI NAVAL COMMANDER STUDIO */}
      {tab === 'commanders' && (
        <div className="flex flex-col gap-3">
          {/* Commander Selector Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <GlassSelect
              value={String(selectedCmdId)}
              options={commanderOptions}
              onChange={(val) => {
                const id = Number(val);
                const found = snapshot.commanders.find((c) => c.commanderId === id) || null;
                hydrateCommanderDraft(found, snapshot);
              }}
              accent="cyan"
              size="sm"
              className="w-64"
            />

            <label className="inline-flex items-center gap-1.5 text-[10px] font-mono text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={cmdEnabled}
                onChange={(e) => setCmdEnabled(e.target.checked)}
                className="accent-emerald-400 cursor-pointer"
              />
              <span>Enabled</span>
            </label>

            <div className="ml-auto flex items-center gap-1.5">
              {selectedCmdId > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDeleteCommander}
                  className="h-7 px-2.5 rounded-md bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-[10px] font-display font-bold uppercase cursor-pointer transition"
                >
                  Delete
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveCommander}
                className="h-7 px-3.5 rounded-md bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer transition"
              >
                {busy ? 'Saving...' : 'Save Commander'}
              </button>
            </div>
          </div>

          {/* Identity & Lore Assignment */}
          <div className="rounded-xl bg-[#040814]/55 border border-white/[0.08] p-3 grid grid-cols-1 sm:grid-cols-4 gap-2 text-[9px]">
            <label className="flex flex-col gap-0.5">
              <span className="font-mono uppercase text-cyan-300">Commander Name</span>
              <input
                type="text"
                value={cmdName}
                onChange={(e) => setCmdName(e.target.value)}
                placeholder="e.g. Vexara Solis"
                className={inputCls}
              />
            </label>

            <label className="flex flex-col gap-0.5">
              <span className="font-mono uppercase text-slate-400">Callsign</span>
              <input
                type="text"
                value={cmdCallsign}
                onChange={(e) => setCmdCallsign(e.target.value)}
                placeholder="e.g. Iron Tide"
                className={inputCls}
              />
            </label>

            <div className="flex flex-col gap-0.5">
              <span className="font-mono uppercase text-amber-300">Navy</span>
              <GlassSelect
                value={String(cmdNavyId)}
                options={navyOptions}
                onChange={(val) => setCmdNavyId(Number(val))}
                placeholder="Select navy..."
                accent="amber"
                size="sm"
                className="w-full"
              />
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-mono uppercase text-sky-300">Naval Rank</span>
              <GlassSelect
                value={String(cmdRankId)}
                options={rankOptions}
                onChange={(val) => setCmdRankId(Number(val))}
                placeholder="Select rank..."
                accent="cyan"
                size="sm"
                className="w-full"
              />
            </div>

            <label className="sm:col-span-4 flex flex-col gap-0.5">
              <span className="font-mono uppercase text-slate-400">Lore Bio / Tactical Notes</span>
              <input
                type="text"
                value={cmdBio}
                onChange={(e) => setCmdBio(e.target.value)}
                placeholder="Short lore biography or fleet doctrine summary..."
                className={inputCls}
              />
            </label>
          </div>

          {/* Expanded AI Strategic Deploy Profile (Squad-Only) */}
          <div className="rounded-xl bg-[#040814]/55 border border-white/[0.08] p-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-1.5">
              <span className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-300">
                AI Strategic Deploy Profile (Squad-Only Macro Brain)
              </span>
              <span className="text-[9px] font-mono text-slate-400">
                All actions deploy configured squads from Battalions I &amp; II (1–8)
              </span>
            </div>

            {/* Row 1: Core Tempo, Opening, Rotation & Economy Pacing */}
            <div className="flex flex-wrap items-end gap-2 text-[9px]">
              <div className="flex flex-col gap-0.5">
                <span className="font-mono uppercase text-slate-400">Deploy Tempo</span>
                <GlassSelect
                  value={cmdProfile.deployTempo}
                  options={TEMPO_OPTIONS}
                  onChange={(val) =>
                    setCmdProfile((p) => ({ ...p, deployTempo: val as AIDeployTempo }))
                  }
                  accent="cyan"
                  size="sm"
                  className="w-36"
                />
              </div>

              <div className="flex flex-col gap-0.5">
                <span className="font-mono uppercase text-slate-400">Opening Style</span>
                <GlassSelect
                  value={cmdProfile.openingDoctrine}
                  options={OPENING_OPTIONS}
                  onChange={(val) =>
                    setCmdProfile((p) => ({ ...p, openingDoctrine: val as AIOpeningDoctrine }))
                  }
                  accent="amber"
                  size="sm"
                  className="w-32"
                />
              </div>

              <div className="flex flex-col gap-0.5">
                <span className="font-mono uppercase text-slate-400">Squad Rotation</span>
                <GlassSelect
                  value={cmdProfile.squadRotation}
                  options={ROTATION_OPTIONS}
                  onChange={(val) =>
                    setCmdProfile((p) => ({ ...p, squadRotation: val as AISquadRotation }))
                  }
                  accent="cyan"
                  size="sm"
                  className="w-36"
                />
              </div>

              <label className="flex flex-col gap-0.5" title="Seconds between AI macro decisions">
                <span className="font-mono uppercase text-slate-400">Cadence (s)</span>
                <input
                  type="number"
                  min="0.25"
                  max="15"
                  step="0.25"
                  value={cmdProfile.decisionIntervalSec}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      decisionIntervalSec: Number.isFinite(n)
                        ? Math.min(15, Math.max(0.25, n))
                        : 2.0,
                    }));
                  }}
                  className={`${inputCls} w-16`}
                />
              </label>

              <label
                className="flex flex-col gap-0.5"
                title="Opening phase duration in seconds (0 = ruleset default)"
              >
                <span className="font-mono uppercase text-slate-400">Open Win (s)</span>
                <input
                  type="number"
                  min="0"
                  max="180"
                  step="5"
                  value={cmdProfile.openingWindowSec}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      openingWindowSec: Number.isFinite(n)
                        ? Math.min(180, Math.max(0, Math.floor(n)))
                        : 0,
                    }));
                  }}
                  className={`${inputCls} w-16`}
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="font-mono uppercase text-emerald-300">Min Harv</span>
                <input
                  type="number"
                  min="0"
                  max="8"
                  value={cmdProfile.minHarvesters}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    const nextMin = Number.isFinite(n) ? Math.min(8, Math.max(0, Math.floor(n))) : 0;
                    setCmdProfile((p) => ({
                      ...p,
                      minHarvesters: nextMin,
                      maxHarvesters: Math.max(p.maxHarvesters, nextMin),
                    }));
                  }}
                  className={`${inputCls} w-16`}
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="font-mono uppercase text-emerald-300">Max Harv</span>
                <input
                  type="number"
                  min="0"
                  max="12"
                  value={cmdProfile.maxHarvesters}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    const nextMax = Number.isFinite(n) ? Math.min(12, Math.max(0, Math.floor(n))) : 0;
                    setCmdProfile((p) => ({
                      ...p,
                      maxHarvesters: Math.max(p.minHarvesters, nextMax),
                    }));
                  }}
                  className={`${inputCls} w-16`}
                />
              </label>

              <label className="flex flex-col gap-0.5" title="Minimum $ held back for economy/harvester recovery">
                <span className="font-mono uppercase text-amber-300">Reserve ($)</span>
                <input
                  type="number"
                  min="0"
                  step="25"
                  value={cmdProfile.emergencyReserveDollars}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      emergencyReserveDollars: Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0,
                    }));
                  }}
                  className={`${inputCls} w-20 text-amber-300`}
                />
              </label>

              <label
                className="flex flex-col gap-0.5"
                title="For Wave Hoarder tempo: save until this war chest ($) before burst-deploying squads (0 = auto)"
              >
                <span className="font-mono uppercase text-amber-300">Wave Goal ($)</span>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={cmdProfile.waveTargetDollars}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      waveTargetDollars: Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0,
                    }));
                  }}
                  className={`${inputCls} w-20 text-amber-300`}
                />
              </label>

              <label
                className="flex flex-col gap-0.5"
                title="Target % of Max Fleet Cap before stopping normal recruitment (25–100%)"
              >
                <span className="font-mono uppercase text-cyan-300">Fleet Cap (%)</span>
                <input
                  type="number"
                  min="25"
                  max="100"
                  step="5"
                  value={cmdProfile.fleetCapTargetPct}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      fleetCapTargetPct: Number.isFinite(n)
                        ? Math.min(100, Math.max(25, Math.floor(n)))
                        : 100,
                    }));
                  }}
                  className={`${inputCls} w-16`}
                />
              </label>

              <label
                className="flex flex-col gap-0.5"
                title="Stop spending and race to win at this % of Victory Meter (0 = ruleset default, 100 = never hold)"
              >
                <span className="font-mono uppercase text-cyan-300">Clinch Hold (%)</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  value={cmdProfile.capitalClinchHoldPct}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      capitalClinchHoldPct: Number.isFinite(n)
                        ? Math.min(100, Math.max(0, Math.floor(n)))
                        : 0,
                    }));
                  }}
                  className={`${inputCls} w-16`}
                />
              </label>

              <label className="flex flex-col gap-0.5" title="Base HP % below which Defense Squad overrides queue">
                <span className="font-mono uppercase text-slate-400">Base Def (%)</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={cmdProfile.baseDefenseTriggerPct}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      baseDefenseTriggerPct: Number.isFinite(n)
                        ? Math.min(100, Math.max(0, Math.floor(n)))
                        : 0,
                    }));
                  }}
                  className={`${inputCls} w-16`}
                />
              </label>

              <label className="flex flex-col gap-0.5" title="Rival win-meter % that triggers Raid/Siege focus">
                <span className="font-mono uppercase text-slate-400">Leader Supp (%)</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={cmdProfile.leaderSuppressionPct}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      leaderSuppressionPct: Number.isFinite(n)
                        ? Math.min(100, Math.max(0, Math.floor(n)))
                        : 0,
                    }));
                  }}
                  className={`${inputCls} w-16`}
                />
              </label>
            </div>

            {/* Row 2: Role-to-Squad Bindings */}
            <div className="pt-2 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[9px]">
              <div className="flex flex-col gap-0.5">
                <span className="font-mono uppercase text-emerald-300">Economy / Harvester Squad</span>
                <GlassSelect
                  value={String(cmdProfile.economySquadId || 0)}
                  options={roleSquadOptions}
                  onChange={(val) =>
                    setCmdProfile((p) => ({ ...p, economySquadId: Number(val) || 0 }))
                  }
                  accent="emerald"
                  size="xs"
                />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-mono uppercase text-cyan-300">Emergency Defense Squad</span>
                <GlassSelect
                  value={String(cmdProfile.defenseSquadId || 0)}
                  options={roleSquadOptions}
                  onChange={(val) =>
                    setCmdProfile((p) => ({ ...p, defenseSquadId: Number(val) || 0 }))
                  }
                  accent="cyan"
                  size="xs"
                />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-mono uppercase text-rose-300">Leader-Raid Squad</span>
                <GlassSelect
                  value={String(cmdProfile.raidSquadId || 0)}
                  options={roleSquadOptions}
                  onChange={(val) =>
                    setCmdProfile((p) => ({ ...p, raidSquadId: Number(val) || 0 }))
                  }
                  accent="amber"
                  size="xs"
                />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-mono uppercase text-amber-300">Heavy Push / Siege Squad</span>
                <GlassSelect
                  value={String(cmdProfile.siegeSquadId || 0)}
                  options={roleSquadOptions}
                  onChange={(val) =>
                    setCmdProfile((p) => ({ ...p, siegeSquadId: Number(val) || 0 }))
                  }
                  accent="amber"
                  size="xs"
                />
              </div>
            </div>

            {/* Row 3: Scripted Opening Build Sequence */}
            <div className="pt-2 border-t border-white/[0.06] flex flex-col gap-1.5 text-[9px] font-mono">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="uppercase font-bold text-amber-300">
                    Opening Build Sequence (Optional · Max 6 Steps)
                  </span>
                  <span className="ml-2 text-slate-400">
                    Exact squad order deployed at match start before reactive mid-game logic begins.
                  </span>
                </div>
                {cmdProfile.openingSequence.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCmdProfile((p) => ({ ...p, openingSequence: [] }))}
                    className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/30 text-rose-300 uppercase cursor-pointer"
                  >
                    Clear Queue
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 uppercase">Add:</span>
                {ALL_SQUAD_IDS.map((sqId) => {
                  const col = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                  const hasUnits = (squadsById[sqId]?.units.length ?? 0) > 0;
                  return (
                    <button
                      key={sqId}
                      type="button"
                      disabled={!hasUnits || cmdProfile.openingSequence.length >= 6}
                      onClick={() => handleAppendOpeningSquad(sqId)}
                      title={
                        hasUnits
                          ? `Append Squad ${sqId} (${squadsById[sqId]?.name}) to opening build`
                          : `Squad ${sqId} is empty`
                      }
                      className={`px-2 py-0.5 rounded font-bold text-slate-950 transition cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed ${
                        col.hasBlackBorder ? 'border-2 border-black ring-1 ring-white/40' : ''
                      }`}
                      style={{ backgroundColor: col.hex }}
                    >
                      +S{sqId}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 min-h-[26px] px-2 py-1 rounded bg-[#070b15] border border-white/[0.06]">
                {cmdProfile.openingSequence.length === 0 ? (
                  <span className="text-slate-500 italic">
                    No scripted opening — bot starts immediately with reactive mid-game logic.
                  </span>
                ) : (
                  cmdProfile.openingSequence.map((sqId, idx) => {
                    const col = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                    return (
                      <React.Fragment key={`${sqId}-${idx}`}>
                        {idx > 0 && <span className="text-slate-600">→</span>}
                        <button
                          type="button"
                          onClick={() => handleRemoveOpeningStep(idx)}
                          title="Click to remove this opening step"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-slate-950 font-extrabold cursor-pointer hover:brightness-110 ${
                            col.hasBlackBorder ? 'border-2 border-black ring-1 ring-white/40' : ''
                          }`}
                          style={{ backgroundColor: col.hex }}
                        >
                          <span>
                            #{idx + 1}: S{sqId}
                          </span>
                          <span className="opacity-70">×</span>
                        </button>
                      </React.Fragment>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Flagship Battle · AI Nav Telemetry Triggers */}
          <div className="p-3 bg-[#101521] rounded-xl border border-cyan-500/25 flex flex-col gap-2.5 text-[10px] font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  Flagship Battle · Nav Telemetry Triggers (HOLD / ADVANCE / SUPPORT / EVADE)
                </div>
                <div className="text-[9px] text-slate-400 mt-0.5">
                  Priority order: EVADE (immediate survival) → SUPPORT (harvesters/escorts) →
                  ADVANCE (offense) → HOLD Guard → Default Stance.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[9px] text-slate-500 uppercase mr-0.5">Preset:</span>
                {Object.entries(AI_FLAGSHIP_NAV_ARCHETYPES).map(([key, item]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCmdFlagshipNav({ ...item.config })}
                    className="px-2 py-0.5 rounded bg-cyan-500/12 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 text-[9px] font-bold uppercase cursor-pointer transition"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Row 1: Default Stance, Nav Eval Cadence, Min Hold Hysteresis, HOLD Guard */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[9px] uppercase text-slate-400">Default Stance</span>
                <GlassSelect
                  value={cmdFlagshipNav.defaultStance}
                  onChange={(val) =>
                    setCmdFlagshipNav((c) => ({
                      ...c,
                      defaultStance: val as AIFlagshipNavStance,
                    }))
                  }
                  options={[
                    { value: 'hold', label: 'HOLD', dotColor: '#38bdf8' },
                    { value: 'advance', label: 'ADVANCE', dotColor: '#f97316' },
                    { value: 'support', label: 'SUPPORT', dotColor: '#34d399' },
                    { value: 'evade', label: 'EVADE', dotColor: '#c084fc' },
                  ]}
                  size="sm"
                  accent="cyan"
                />
              </label>

              <label
                className="flex flex-col gap-1"
                title="How often (seconds) this AI evaluates Flagship nav telemetry (0.25–10s). Emergency EVADE interrupts immediately."
              >
                <span className="text-[9px] uppercase text-cyan-300">Nav Eval Cadence (s)</span>
                <input
                  type="number"
                  min={0.25}
                  max={10}
                  step={0.05}
                  value={cmdFlagshipNav.evalIntervalSec}
                  onChange={(e) =>
                    setCmdFlagshipNav((c) => ({
                      ...c,
                      evalIntervalSec: Math.max(0.25, Math.min(10, Number(e.target.value) || 0.5)),
                    }))
                  }
                  className="px-2 py-1 rounded bg-[#070b15] border border-white/10 text-cyan-200"
                />
              </label>

              <label
                className="flex flex-col gap-1"
                title="Minimum seconds to hold a stance before switching (prevents flapping; emergency EVADE bypasses)"
              >
                <span className="text-[9px] uppercase text-slate-400">Min Hold Cooldown (s)</span>
                <input
                  type="number"
                  min={0.5}
                  max={15}
                  step={0.5}
                  value={cmdFlagshipNav.minHoldSec}
                  onChange={(e) =>
                    setCmdFlagshipNav((c) => ({
                      ...c,
                      minHoldSec: Math.max(0.5, Math.min(15, Number(e.target.value) || 2.5)),
                    }))
                  }
                  className="px-2 py-1 rounded bg-[#070b15] border border-white/10 text-slate-200"
                />
              </label>

              <label className="flex items-center gap-2 pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cmdFlagshipNav.holdWhenEnemyInRange}
                  onChange={(e) =>
                    setCmdFlagshipNav((c) => ({
                      ...c,
                      holdWhenEnemyInRange: e.target.checked,
                    }))
                  }
                  className="accent-sky-400"
                />
                <span className="text-[9px] uppercase text-sky-300">
                  HOLD When Enemy In Range
                </span>
              </label>
            </div>

            {/* Row 2: EVADE (Survival) & SUPPORT (Harvesters / Escorts) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1 border-t border-white/[0.06]">
              <div className="p-2 rounded-lg bg-violet-500/[0.06] border border-violet-400/25 flex flex-col gap-1.5">
                <div className="text-[9px] font-bold uppercase tracking-wider text-violet-300">
                  1. EVADE Triggers (Cover / Shield Regen)
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <label className="flex flex-col gap-0.5" title="Enter EVADE when Shield % <= value (0 = off)">
                    <span className="text-[8px] text-slate-400">Shield ≤ %</span>
                    <input
                      type="number"
                      min={0}
                      max={95}
                      value={cmdFlagshipNav.evadeShieldPct}
                      onChange={(e) =>
                        setCmdFlagshipNav((c) => ({
                          ...c,
                          evadeShieldPct: Math.max(0, Math.min(95, Number(e.target.value) || 0)),
                        }))
                      }
                      className="px-1.5 py-1 rounded bg-[#070b15] border border-white/10 text-violet-200"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5" title="Enter EVADE when Hull % <= value (0 = off)">
                    <span className="text-[8px] text-slate-400">Hull ≤ %</span>
                    <input
                      type="number"
                      min={0}
                      max={95}
                      value={cmdFlagshipNav.evadeHullPct}
                      onChange={(e) =>
                        setCmdFlagshipNav((c) => ({
                          ...c,
                          evadeHullPct: Math.max(0, Math.min(95, Number(e.target.value) || 0)),
                        }))
                      }
                      className="px-1.5 py-1 rounded bg-[#070b15] border border-white/10 text-violet-200"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5" title="Stay in EVADE until Shield % >= value">
                    <span className="text-[8px] text-slate-400">Re-engage SH ≥ %</span>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      value={cmdFlagshipNav.reengageShieldPct}
                      onChange={(e) =>
                        setCmdFlagshipNav((c) => ({
                          ...c,
                          reengageShieldPct: Math.max(10, Math.min(100, Number(e.target.value) || 65)),
                        }))
                      }
                      className="px-1.5 py-1 rounded bg-[#070b15] border border-white/10 text-emerald-200"
                    />
                  </label>
                </div>
              </div>

              <div className="p-2 rounded-lg bg-emerald-500/[0.06] border border-emerald-400/25 flex flex-col gap-1.5">
                <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                  2. SUPPORT Triggers (Harvesters &amp; Escorts)
                </div>
                <div className="grid grid-cols-2 gap-2 items-center">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cmdFlagshipNav.supportHarvesterUnderFire}
                      onChange={(e) =>
                        setCmdFlagshipNav((c) => ({
                          ...c,
                          supportHarvesterUnderFire: e.target.checked,
                        }))
                      }
                      className="accent-emerald-400"
                    />
                    <span className="text-[9px] text-slate-200">Harvester Under Fire</span>
                  </label>
                  <label
                    className="flex flex-col gap-0.5"
                    title="Switch to SUPPORT when nearby friendly combat escorts < N (0 = disabled)"
                  >
                    <span className="text-[8px] text-slate-400">Nearby Escorts &lt; N (0=off)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={cmdFlagshipNav.supportMinFriendlyEscorts}
                      onChange={(e) =>
                        setCmdFlagshipNav((c) => ({
                          ...c,
                          supportMinFriendlyEscorts: Math.max(
                            0,
                            Math.min(10, Number(e.target.value) || 0)
                          ),
                        }))
                      }
                      className="px-1.5 py-1 rounded bg-[#070b15] border border-white/10 text-emerald-200"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Row 3: ADVANCE (Offense) */}
            <div className="p-2 rounded-lg bg-amber-500/[0.06] border border-amber-400/25 flex flex-col gap-1.5">
              <div className="text-[9px] font-bold uppercase tracking-wider text-amber-300">
                3. ADVANCE Triggers (Offensive Push)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label
                  className="flex flex-col gap-0.5"
                  title="Push ADVANCE when friendly/enemy combat fleet weight ratio >= value (0 = off)"
                >
                  <span className="text-[8px] text-slate-400">Fleet Power Ratio ≥ (0=off)</span>
                  <input
                    type="number"
                    min={0}
                    max={3}
                    step={0.05}
                    value={cmdFlagshipNav.advanceFleetPowerRatio}
                    onChange={(e) =>
                      setCmdFlagshipNav((c) => ({
                        ...c,
                        advanceFleetPowerRatio: Math.max(0, Math.min(3, Number(e.target.value) || 0)),
                      }))
                    }
                    className="px-1.5 py-1 rounded bg-[#070b15] border border-white/10 text-amber-200"
                  />
                </label>
                <label
                  className="flex flex-col gap-0.5"
                  title="Push ADVANCE to finish when enemy flagship hull % <= value (0 = off)"
                >
                  <span className="text-[8px] text-slate-400">Enemy Flagship Hull ≤ % (0=off)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={cmdFlagshipNav.advanceEnemyFlagshipHullPct}
                    onChange={(e) =>
                      setCmdFlagshipNav((c) => ({
                        ...c,
                        advanceEnemyFlagshipHullPct: Math.max(
                          0,
                          Math.min(100, Number(e.target.value) || 0)
                        ),
                      }))
                    }
                    className="px-1.5 py-1 rounded bg-[#070b15] border border-white/10 text-amber-200"
                  />
                </label>
                <label
                  className="flex flex-col gap-0.5"
                  title="Push ADVANCE once match elapsed seconds >= value (0 = off)"
                >
                  <span className="text-[8px] text-slate-400">Match Elapsed ≥ Sec (0=off)</span>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    step={15}
                    value={cmdFlagshipNav.advanceAfterMatchSec}
                    onChange={(e) =>
                      setCmdFlagshipNav((c) => ({
                        ...c,
                        advanceAfterMatchSec: Math.max(0, Math.min(600, Number(e.target.value) || 0)),
                      }))
                    }
                    className="px-1.5 py-1 rounded bg-[#070b15] border border-white/10 text-amber-200"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* AI Commander Fleet Docking Bays (2 Battalions × 4 Squads × 5 Units) */}
          <div
            className={`flex flex-col gap-2 p-3 bg-[#161922] rounded-xl border-2 transition-colors ${
              activeBattalion === 2 ? 'border-black ring-1 ring-white/15' : 'border-amber-500/35'
            }`}
          >
            <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveBattalion(1)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-black uppercase tracking-wider border transition cursor-pointer flex items-center gap-1.5 ${
                    activeBattalion === 1
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-[#0f1115] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <span>Battalion I · Squads 1–4</span>
                  <span className="px-1 rounded bg-black/40 text-[9px]">{battalionCounts.b1}/4</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveBattalion(2)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-black uppercase tracking-wider border-2 transition cursor-pointer flex items-center gap-1.5 ${
                    activeBattalion === 2
                      ? 'bg-slate-200/15 border-black ring-1 ring-white/45 text-white'
                      : 'bg-[#0f1115] border-black/80 ring-1 ring-slate-700/60 text-slate-400 hover:text-white'
                  }`}
                >
                  <span>Battalion II · Squads 5–8</span>
                  <span className="px-1 rounded bg-black/60 text-[9px]">{battalionCounts.b2}/4</span>
                </button>
              </div>
              <span className="text-[9px] font-mono text-slate-400">
                1–5 ships/squad · Weight (0–100) &amp; Cooldown (s) per squad
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {visibleSquadIds.map((sqId) => {
                const sqStyle = SQUAD_COLORS[sqId];
                const sq = squadsById[sqId];
                const squadUnits = sq?.units || [];
                const cost = sq ? computeSPASquadCost(sq, units, squadCostMultiplier) : 0;
                const sqWeight = cmdProfile.squadWeights[sqId - 1] ?? 25;
                const sqCooldown = cmdProfile.squadCooldownsSec[sqId - 1] ?? 0;

                return (
                  <div
                    key={sqId}
                    className={`p-2 rounded-lg flex flex-col gap-1.5 ${
                      sqStyle.hasBlackBorder
                        ? 'border-2 border-black ring-1 ring-white/15'
                        : 'border border-slate-800/80'
                    }`}
                    style={{ backgroundColor: sqStyle.hex + '14' }}
                  >
                    <div className="flex flex-wrap justify-between items-center gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div
                          className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                            sqStyle.hasBlackBorder ? 'border-2 border-black ring-1 ring-white/40' : ''
                          }`}
                          style={{ backgroundColor: sqStyle.hex }}
                        />
                        <span
                          className="text-[9px] font-mono font-black uppercase shrink-0"
                          style={{ color: sqStyle.hex }}
                        >
                          [{sqId}]
                        </span>
                        <input
                          type="text"
                          maxLength={32}
                          value={sq?.name ?? `Squad ${sqId}`}
                          onChange={(e) => handleUpdateSquadMeta(sqId, { name: e.target.value })}
                          className="px-1.5 py-0.5 rounded bg-[#0f1115]/80 border border-slate-800 focus:border-cyan-400 focus:outline-none text-[9px] font-mono font-black text-white w-28"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[8px] font-mono font-bold uppercase">
                        <GlassSelect
                          value={sq?.formation ?? 'wedge'}
                          options={FORMATION_OPTIONS}
                          onChange={(val) =>
                            handleUpdateSquadMeta(sqId, { formation: val as SPASquadFormation })
                          }
                          accent="amber"
                          size="xs"
                          className="w-24"
                        />
                        <GlassSelect
                          value={sq?.doctrine ?? 'skirmish_seek'}
                          options={DOCTRINE_OPTIONS}
                          onChange={(val) =>
                            handleUpdateSquadMeta(sqId, { doctrine: val as SPASquadDoctrine })
                          }
                          accent="cyan"
                          size="xs"
                          align="right"
                          className="w-36"
                        />
                        <label
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0f1115]/90 border border-slate-800 text-slate-300"
                          title="Relative rotation priority weight (0 = only via Opening Sequence or Role Binding)"
                        >
                          <span className="text-slate-500">WT</span>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="5"
                            value={sqWeight}
                            onChange={(e) => handleSetSquadWeight(sqId, Number(e.target.value) || 0)}
                            className="w-10 bg-transparent text-cyan-300 text-right focus:outline-none"
                          />
                        </label>
                        <label
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0f1115]/90 border border-slate-800 text-slate-300"
                          title="Optional per-squad cooldown in seconds (0–60)"
                        >
                          <span className="text-slate-500">CD</span>
                          <input
                            type="number"
                            min="0"
                            max="60"
                            step="1"
                            value={sqCooldown}
                            onChange={(e) => handleSetSquadCooldown(sqId, Number(e.target.value) || 0)}
                            className="w-9 bg-transparent text-amber-300 text-right focus:outline-none"
                          />
                          <span className="text-slate-500">s</span>
                        </label>
                        {cost > 0 && <span className="text-amber-300">${cost}</span>}
                        <span className="text-slate-400">
                          {squadUnits.length}/{FORMATION_SLOTS.length}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-5 gap-1">
                      {FORMATION_SLOTS.map((slotIdx) => {
                        const unitClass = squadUnits[slotIdx];
                        const cfg = unitClass ? units[unitClass] : null;
                        const isLeader = (sq?.leaderSlot ?? 0) === slotIdx;

                        if (unitClass && cfg) {
                          return (
                            <div
                              key={slotIdx}
                              className="bg-[#0f1115] border rounded p-1 flex flex-col justify-between"
                              style={{ borderColor: sqStyle.hex }}
                            >
                              <div className="flex justify-between items-center gap-0.5">
                                <span className="text-[8px] font-mono font-black truncate text-white">
                                  {cfg.displayName}
                                </span>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleSetSquadLeader(sqId, slotIdx)}
                                    className={`text-[7px] font-mono font-black px-1 rounded cursor-pointer ${
                                      isLeader
                                        ? 'bg-amber-400 text-slate-950'
                                        : 'bg-slate-800 text-slate-400 hover:text-white'
                                    }`}
                                  >
                                    {isLeader ? 'LDR' : 'SET'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleUndockSquadUnit(sqId, slotIdx)}
                                    className="text-[7px] bg-red-500/20 hover:bg-red-500 text-red-400 hover:text-white font-black px-1 rounded cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </div>
                              </div>
                              <span className="text-[7px] font-mono text-amber-300 font-bold">
                                ${cfg.resourceCost}
                              </span>
                            </div>
                          );
                        }

                        return (
                          <button
                            key={slotIdx}
                            type="button"
                            onClick={() => setPickerTarget({ squadId: sqId, slotIdx })}
                            className="bg-[#0f1115]/50 border border-dashed border-slate-800/80 rounded p-1 text-[8px] font-mono font-bold text-slate-500 hover:border-cyan-400 hover:text-cyan-400 flex items-center justify-center min-h-[32px] cursor-pointer"
                          >
                            + Dock
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CANON LORE HIERARCHY */}
      {tab === 'lore' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {/* Planets */}
          <div className="rounded-xl bg-[#040814]/55 border border-white/[0.08] p-3 flex flex-col gap-2">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-sky-300">
              1. Planets ({snapshot.planets.length})
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newPlanetName}
                onChange={(e) => setNewPlanetName(e.target.value)}
                placeholder="Planet name..."
                className={`${inputCls} flex-1`}
              />
              <input
                type="color"
                value={newPlanetColor}
                onChange={(e) => setNewPlanetColor(e.target.value)}
                className="w-7 h-7 rounded bg-transparent border border-white/10 cursor-pointer"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleAddPlanet}
                className="h-7 px-2.5 rounded-md bg-sky-400 text-slate-950 font-display text-[10px] font-bold uppercase cursor-pointer inline-flex items-center gap-1"
              >
                <IconPlus size={10} /> Add
              </button>
            </div>
            <div className="flex flex-col gap-1 max-h-56 overflow-y-auto">
              {snapshot.planets.map((p) => {
                const isEditing = editPlanet?.planetId === p.planetId;
                return isEditing && editPlanet ? (
                  <div
                    key={p.planetId}
                    className="p-2 rounded bg-[#070c18] border border-sky-400/50 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editPlanet.name}
                        onChange={(e) => setEditPlanet({ ...editPlanet, name: e.target.value })}
                        className={`${inputCls} flex-1`}
                      />
                      <input
                        type="color"
                        value={editPlanet.accentColor || '#38bdf8'}
                        onChange={(e) => setEditPlanet({ ...editPlanet, accentColor: e.target.value })}
                        className="w-7 h-7 rounded bg-transparent border border-white/10 cursor-pointer"
                      />
                    </div>
                    <input
                      type="text"
                      value={editPlanet.description}
                      onChange={(e) => setEditPlanet({ ...editPlanet, description: e.target.value })}
                      placeholder="Planet description..."
                      className={inputCls}
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditPlanet(null)}
                        className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-mono text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await adminSaveLorePlanet(editPlanet);
                            setSnapshot(res.snapshot);
                            setEditPlanet(null);
                            setStatusMsg(`Updated planet "${editPlanet.name}".`);
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : 'Failed to update planet');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-0.5 rounded bg-sky-400 text-slate-950 text-[10px] font-mono font-bold cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    key={p.planetId}
                    className="px-2 py-1.5 rounded bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-slate-100 font-semibold">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: p.accentColor || '#38bdf8' }}
                        />
                        {p.name}
                      </span>
                      {p.description && (
                        <div className="text-[10px] text-slate-400 truncate">{p.description}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setEditPlanet({
                            planetId: p.planetId,
                            planetKey: p.planetKey,
                            name: p.name,
                            description: p.description || '',
                            accentColor: p.accentColor || '#38bdf8',
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-sky-500/20 text-[9px] font-mono text-sky-300 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const res = await adminDeleteLorePlanet(p.planetId);
                          setSnapshot(res.snapshot);
                        }}
                        className="p-1 text-rose-300 hover:text-rose-200 cursor-pointer"
                      >
                        <IconTrash size={10} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Nations */}
          <div className="rounded-xl bg-[#040814]/55 border border-white/[0.08] p-3 flex flex-col gap-2">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300">
              2. Nations ({snapshot.nations.length})
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <GlassSelect
                value={String(newNationPlanetId)}
                options={planetOptions}
                onChange={(val) => setNewNationPlanetId(Number(val))}
                placeholder="Planet..."
                accent="cyan"
                size="sm"
                className="w-32"
              />
              <input
                type="text"
                value={newNationName}
                onChange={(e) => setNewNationName(e.target.value)}
                placeholder="Nation name..."
                className={`${inputCls} flex-1 min-w-[100px]`}
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleAddNation}
                className="h-7 px-2.5 rounded-md bg-emerald-400 text-slate-950 font-display text-[10px] font-bold uppercase cursor-pointer inline-flex items-center gap-1"
              >
                <IconPlus size={10} /> Add
              </button>
            </div>
            <div className="flex flex-col gap-1 max-h-56 overflow-y-auto">
              {snapshot.nations.map((n) => {
                const isEditing = editNation?.nationId === n.nationId;
                return isEditing && editNation ? (
                  <div
                    key={n.nationId}
                    className="p-2 rounded bg-[#070c18] border border-emerald-400/50 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editNation.name}
                        onChange={(e) => setEditNation({ ...editNation, name: e.target.value })}
                        className={`${inputCls} flex-1`}
                      />
                      <input
                        type="color"
                        value={editNation.accentColor || '#34d399'}
                        onChange={(e) => setEditNation({ ...editNation, accentColor: e.target.value })}
                        className="w-7 h-7 rounded bg-transparent border border-white/10 cursor-pointer"
                      />
                    </div>
                    <input
                      type="text"
                      value={editNation.description}
                      onChange={(e) => setEditNation({ ...editNation, description: e.target.value })}
                      placeholder="Nation description..."
                      className={inputCls}
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditNation(null)}
                        className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-mono text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await adminSaveLoreNation(editNation);
                            setSnapshot(res.snapshot);
                            setEditNation(null);
                            setStatusMsg(`Updated nation "${editNation.name}".`);
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : 'Failed to update nation');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-0.5 rounded bg-emerald-400 text-slate-950 text-[10px] font-mono font-bold cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    key={n.nationId}
                    className="px-2 py-1.5 rounded bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="text-slate-100 font-semibold truncate block">{n.name}</span>
                      {n.description && (
                        <div className="text-[10px] text-slate-400 truncate">{n.description}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setEditNation({
                            nationId: n.nationId,
                            planetId: n.planetId,
                            nationKey: n.nationKey,
                            name: n.name,
                            description: n.description || '',
                            accentColor: n.accentColor || '#34d399',
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-emerald-500/20 text-[9px] font-mono text-emerald-300 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const res = await adminDeleteLoreNation(n.nationId);
                          setSnapshot(res.snapshot);
                        }}
                        className="p-1 text-rose-300 hover:text-rose-200 cursor-pointer"
                      >
                        <IconTrash size={10} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Navies */}
          <div className="rounded-xl bg-[#040814]/55 border border-white/[0.08] p-3 flex flex-col gap-2">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
              3. Navies ({snapshot.navies.length})
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <GlassSelect
                value={String(newNavyNationId)}
                options={nationOptions}
                onChange={(val) => setNewNavyNationId(Number(val))}
                placeholder="Nation..."
                accent="amber"
                size="sm"
                className="w-32"
              />
              <input
                type="text"
                value={newNavyName}
                onChange={(e) => setNewNavyName(e.target.value)}
                placeholder="Navy name..."
                className={`${inputCls} flex-1 min-w-[100px]`}
              />
              <input
                type="color"
                value={newNavyColor}
                onChange={(e) => setNewNavyColor(e.target.value)}
                className="w-7 h-7 rounded bg-transparent border border-white/10 cursor-pointer"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleAddNavy}
                className="h-7 px-2.5 rounded-md bg-amber-400 text-slate-950 font-display text-[10px] font-bold uppercase cursor-pointer inline-flex items-center gap-1"
              >
                <IconPlus size={10} /> Add
              </button>
            </div>
            <div className="flex flex-col gap-1 max-h-56 overflow-y-auto">
              {snapshot.navies.map((n) => {
                const isEditing = editNavy?.navyId === n.navyId;
                return isEditing && editNavy ? (
                  <div
                    key={n.navyId}
                    className="p-2 rounded bg-[#070c18] border border-amber-400/50 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editNavy.name}
                        onChange={(e) => setEditNavy({ ...editNavy, name: e.target.value })}
                        className={`${inputCls} flex-1`}
                      />
                      <input
                        type="color"
                        value={editNavy.accentColor || '#fbbf24'}
                        onChange={(e) => setEditNavy({ ...editNavy, accentColor: e.target.value })}
                        className="w-7 h-7 rounded bg-transparent border border-white/10 cursor-pointer"
                      />
                    </div>
                    <input
                      type="text"
                      value={editNavy.doctrineSummary}
                      onChange={(e) =>
                        setEditNavy({ ...editNavy, doctrineSummary: e.target.value })
                      }
                      placeholder="Fleet doctrine summary..."
                      className={inputCls}
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditNavy(null)}
                        className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-mono text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await adminSaveLoreNavy(editNavy);
                            setSnapshot(res.snapshot);
                            setEditNavy(null);
                            setStatusMsg(`Updated navy "${editNavy.name}".`);
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : 'Failed to update navy');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-mono font-bold cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    key={n.navyId}
                    className="px-2 py-1.5 rounded bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-slate-100 font-semibold truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: n.accentColor || '#fbbf24' }}
                        />
                        {n.name}
                      </span>
                      {n.doctrineSummary && (
                        <div className="text-[10px] text-slate-400 truncate">
                          {n.doctrineSummary}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setEditNavy({
                            navyId: n.navyId,
                            nationId: n.nationId,
                            navyKey: n.navyKey,
                            name: n.name,
                            doctrineSummary: n.doctrineSummary || '',
                            accentColor: n.accentColor || '#fbbf24',
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-amber-500/20 text-[9px] font-mono text-amber-300 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const res = await adminDeleteLoreNavy(n.navyId);
                          setSnapshot(res.snapshot);
                        }}
                        className="p-1 text-rose-300 hover:text-rose-200 cursor-pointer"
                      >
                        <IconTrash size={10} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Naval Ranks */}
          <div className="rounded-xl bg-[#040814]/55 border border-white/[0.08] p-3 flex flex-col gap-2">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
              4. Naval Ranks ({snapshot.ranks.length})
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="number"
                min="1"
                value={newRankOrder}
                onChange={(e) => setNewRankOrder(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                className={`${inputCls} w-12`}
                title="Rank Order"
              />
              <input
                type="text"
                value={newRankTitle}
                onChange={(e) => setNewRankTitle(e.target.value)}
                placeholder="Title (e.g. Admiral)"
                className={`${inputCls} flex-1 min-w-[90px]`}
              />
              <input
                type="text"
                value={newRankAbbr}
                onChange={(e) => setNewRankAbbr(e.target.value)}
                placeholder="Abbr (Adm.)"
                className={`${inputCls} w-20`}
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleAddRank}
                className="h-7 px-2.5 rounded-md bg-cyan-400 text-slate-950 font-display text-[10px] font-bold uppercase cursor-pointer inline-flex items-center gap-1"
              >
                <IconPlus size={10} /> Add
              </button>
            </div>
            <div className="flex flex-col gap-1 max-h-56 overflow-y-auto">
              {snapshot.ranks.map((r) => {
                const isEditing = editRank?.rankId === r.rankId;
                return isEditing && editRank ? (
                  <div
                    key={r.rankId}
                    className="p-2 rounded bg-[#070c18] border border-cyan-400/50 flex flex-wrap items-center gap-1.5"
                  >
                    <input
                      type="number"
                      min="1"
                      value={editRank.rankOrder}
                      onChange={(e) =>
                        setEditRank({
                          ...editRank,
                          rankOrder: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                        })
                      }
                      className={`${inputCls} w-12`}
                    />
                    <input
                      type="text"
                      value={editRank.title}
                      onChange={(e) => setEditRank({ ...editRank, title: e.target.value })}
                      className={`${inputCls} flex-1 min-w-[90px]`}
                    />
                    <input
                      type="text"
                      value={editRank.abbreviation}
                      onChange={(e) => setEditRank({ ...editRank, abbreviation: e.target.value })}
                      className={`${inputCls} w-16`}
                    />
                    <button
                      type="button"
                      onClick={() => setEditRank(null)}
                      className="px-2 py-1 rounded bg-white/10 text-[10px] font-mono text-slate-300 cursor-pointer"
                    >
                      ✕
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await adminSaveLoreNavalRank(editRank);
                          setSnapshot(res.snapshot);
                          setEditRank(null);
                          setStatusMsg(`Updated rank "${editRank.title}".`);
                        } catch (err) {
                          setErrorMsg(err instanceof Error ? err.message : 'Failed to update rank');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-2.5 py-1 rounded bg-cyan-400 text-slate-950 text-[10px] font-mono font-bold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div
                    key={r.rankId}
                    className="px-2 py-1 rounded bg-white/[0.03] border border-white/[0.06] flex items-center justify-between font-mono text-[11px]"
                  >
                    <span className="text-slate-100">
                      #{r.rankOrder} {r.title}{' '}
                      <span className="text-cyan-300">({r.abbreviation})</span>
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setEditRank({
                            rankId: r.rankId,
                            rankOrder: r.rankOrder,
                            title: r.title,
                            abbreviation: r.abbreviation,
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-cyan-500/20 text-[9px] font-mono text-cyan-300 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const res = await adminDeleteLoreNavalRank(r.rankId);
                          setSnapshot(res.snapshot);
                        }}
                        className="p-1 text-rose-300 hover:text-rose-200 cursor-pointer"
                      >
                        <IconTrash size={10} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Quick Dock Picker Modal */}
      {pickerTarget && (
        <div
          onClick={() => setPickerTarget(null)}
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[60] flex justify-center items-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#0f1115] border border-cyan-400 rounded-xl p-3 flex flex-col gap-2 shadow-2xl"
          >
            <div className="flex justify-between items-center border-b border-slate-800 pb-1.5">
              <span className="text-[10px] font-mono font-black text-cyan-400 uppercase tracking-wider">
                Dock Unit into Squad [{pickerTarget.squadId}]
              </span>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
                className="text-red-400 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
              {deployableUnits.map((unit) => (
                <button
                  key={unit.unitClass}
                  type="button"
                  onClick={() => handleDockUnit(unit.unitClass)}
                  className="w-full bg-[#161922] border border-slate-800 hover:border-cyan-400 rounded p-1.5 flex justify-between items-center text-left transition-all cursor-pointer"
                >
                  <div>
                    <span className="text-[10px] font-mono font-bold text-white">
                      {unit.displayName}
                    </span>
                    <span className="ml-2 text-[8px] font-mono text-slate-400 uppercase">
                      {unit.weightClass}W{unit.isHarvester ? ' · HARV' : ''}
                    </span>
                  </div>
                  <span className="text-[9px] font-mono font-bold text-amber-300">
                    ${unit.resourceCost}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
