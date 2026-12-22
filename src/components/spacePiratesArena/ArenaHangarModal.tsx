// src/components/spacePiratesArena/ArenaHangarModal.tsx
// Interactive WebGL2 Hangar & Cosmetics Inspect Dialog for Space Pirate's Arena.
// Hydrates PostgreSQL cosmetic catalog/entitlements, previews live GGX lighting + livery/trail/shield,
// and persists equipped uint16 loadouts into db.SPACache for 60Hz FlatBuffers streaming.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Lock, RefreshCw, Sparkles, Unlock } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import {
  type SPACosmeticItem,
  type SPACosmeticLoadout,
  type SPAUnitConfig,
  equipSPACosmeticLoadout,
  fetchMySPACosmetics,
  grantSPACosmetic,
} from '../../services/spaService';
import { type CosmeticInspectOption, UnitWebGLInspect } from '../UnitWebGLInspect';

export interface ArenaHangarModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  units: Record<string, SPAUnitConfig>;
}

const GLOBAL_SCOPE = '__global__';

export const ArenaHangarModal: React.FC<ArenaHangarModalProps> = ({
  open,
  onOpenChange,
  units,
}) => {
  const unitList = useMemo(() => {
    const arr = Object.values(units).filter((u) => u && u.isEnabled && !u.isBase);
    arr.sort((a, b) => a.resourceCost - b.resourceCost || a.displayName.localeCompare(b.displayName));
    return arr;
  }, [units]);

  const [selectedUnitType, setSelectedUnitType] = useState<string>('flagship');
  const [applyToAllHulls, setApplyToAllHulls] = useState<boolean>(true);
  const [items, setItems] = useState<SPACosmeticItem[]>([]);
  const [ownedSet, setOwnedSet] = useState<Set<number>>(new Set());
  const [loadoutsByUnit, setLoadoutsByUnit] = useState<Record<string, SPACosmeticLoadout>>({});

  const [liveryWireId, setLiveryWireId] = useState<number>(0);
  const [trailWireId, setTrailWireId] = useState<number>(0);
  const [shieldWireId, setShieldWireId] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (unitList.length === 0) return;
    if (!unitList.some((u) => u.unitClass === selectedUnitType)) {
      const preferred =
        unitList.find((u) => u.unitClass === 'flagship') ?? unitList[0];
      setSelectedUnitType(preferred.unitClass);
    }
  }, [unitList, selectedUnitType]);

  const syncSelectedFromLoadouts = useCallback(
    (map: Record<string, SPACosmeticLoadout>, unitKey: string, globalMode: boolean) => {
      const globalLo = map[GLOBAL_SCOPE];
      const unitLo = !globalMode ? map[unitKey] : undefined;
      setLiveryWireId(
        unitLo?.skinWireId ||
          unitLo?.liveryWireId ||
          globalLo?.skinWireId ||
          globalLo?.liveryWireId ||
          0
      );
      setTrailWireId(unitLo?.trailWireId || globalLo?.trailWireId || 0);
      setShieldWireId(unitLo?.shieldWireId || globalLo?.shieldWireId || 0);
    },
    []
  );

  const loadSeqRef = useRef<number>(0);

  const loadCosmetics = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setStatusMsg(null);
    try {
      const data = await fetchMySPACosmetics();
      if (loadSeqRef.current !== seq) return;
      setItems(data.items);
      setOwnedSet(new Set(data.ownedWireIds));
      setLoadoutsByUnit(data.loadoutsByUnit);
    } catch (err) {
      if (loadSeqRef.current !== seq) return;
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to load Hangar cosmetics',
      });
    } finally {
      if (loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!open) {
      loadSeqRef.current++;
      return;
    }
    void loadCosmetics();
    return () => {
      loadSeqRef.current++;
    };
  }, [open, loadCosmetics]);

  useEffect(() => {
    syncSelectedFromLoadouts(loadoutsByUnit, selectedUnitType, applyToAllHulls);
  }, [selectedUnitType, applyToAllHulls, loadoutsByUnit, syncSelectedFromLoadouts]);

  const toOption = useCallback(
    (item: SPACosmeticItem): CosmeticInspectOption => ({
      wireId: item.wireId,
      slug: item.slug,
      displayName: item.displayName,
      category: item.category,
      rarity: item.rarity,
      priceCents: item.priceCents,
      primaryHex: item.primaryHex,
      secondaryHex: item.secondaryHex,
      emissiveHex: item.emissiveHex,
      trailHex: item.trailHex,
      shieldHex: item.shieldHex,
      glbAssetUrl: item.glbAssetUrl,
      owned: ownedSet.has(item.wireId),
    }),
    [ownedSet]
  );

  const compatibleItems = useMemo(
    () => items.filter((it) => !it.unitType || it.unitType === selectedUnitType),
    [items, selectedUnitType]
  );

  const liveryOptions = useMemo(
    () =>
      compatibleItems
        .filter((it) => it.category === 'livery' || it.category === 'skin')
        .map(toOption),
    [compatibleItems, toOption]
  );
  const trailOptions = useMemo(
    () => compatibleItems.filter((it) => it.category === 'trail').map(toOption),
    [compatibleItems, toOption]
  );
  const shieldOptions = useMemo(
    () => compatibleItems.filter((it) => it.category === 'shield').map(toOption),
    [compatibleItems, toOption]
  );

  const activeUnit = units[selectedUnitType];

  const unownedSelected = useMemo(() => {
    const missing: SPACosmeticItem[] = [];
    for (const wid of [liveryWireId, trailWireId, shieldWireId]) {
      if (wid > 0 && !ownedSet.has(wid)) {
        const it = items.find((c) => c.wireId === wid);
        if (it) missing.push(it);
      }
    }
    return missing;
  }, [liveryWireId, trailWireId, shieldWireId, ownedSet, items]);

  const handleUnlockSelected = async () => {
    if (unownedSelected.length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      for (const item of unownedSelected) {
        await grantSPACosmetic(item.wireId);
      }
      await loadCosmetics();
      setStatusMsg({
        kind: 'ok',
        text: `Unlocked ${unownedSelected.map((u) => u.displayName).join(', ')}.`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to unlock cosmetic',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleEquip = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const selectedPrimaryItem = items.find((c) => c.wireId === liveryWireId);
      const isSkin = selectedPrimaryItem?.category === 'skin';
      const targetScope = applyToAllHulls ? GLOBAL_SCOPE : selectedUnitType;
      await equipSPACosmeticLoadout(targetScope, {
        skinWireId: isSkin ? liveryWireId : 0,
        liveryWireId: isSkin ? 0 : liveryWireId,
        trailWireId,
        shieldWireId,
      });
      await loadCosmetics();
      setStatusMsg({
        kind: 'ok',
        text: applyToAllHulls
          ? 'Equipped fleet-wide cosmetic loadout (live on next match/spawn).'
          : `Equipped cosmetic loadout for ${activeUnit?.displayName || selectedUnitType}.`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to equip cosmetics',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[95vw] sm:max-w-[920px] p-0 bg-transparent border-0 shadow-none ring-0 gap-0"
      >
        <TacticalFrame
          variant="telemetry"
          chamfer="lg"
          accent="cyan"
          className="w-full max-h-[88vh] flex flex-col"
          contentClassName="flex flex-col overflow-hidden"
        >
          <DialogHeader className="shrink-0 px-4 py-3 bg-[rgba(8,12,22,0.95)] border-b border-[var(--spa-border-dim)]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-[var(--spa-cyan)] flex items-center gap-2">
                  <Sparkles className="size-4 text-[var(--spa-amber-hot)]" />
                  <span>Live Hangar &amp; Cosmetics Bay</span>
                </DialogTitle>
                <DialogDescription className="text-[11px] font-mono text-[var(--spa-text-secondary)] mt-0.5">
                  Orbit hulls under live GGX lighting, preview liveries/trails/shields, and equip
                  compact uint16 loadouts.
                </DialogDescription>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <ChamferButton
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={loading || busy}
                  onClick={() => void loadCosmetics()}
                  className="bg-[var(--spa-border-dim)]"
                >
                  <RefreshCw className={`size-3 ${loading ? 'animate-spin' : ''}`} />
                  <span>Sync</span>
                </ChamferButton>
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={() => onOpenChange(false)}
                >
                  Close
                </ChamferButton>
              </div>
            </div>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 overflow-y-auto">
            {/* Left: Hull Roster Picker */}
            <div className="md:col-span-4 flex flex-col gap-2 min-h-0">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--spa-text-secondary)]">
                <span>Inspect Hull</span>
                <span>{unitList.length} Active</span>
              </div>
              <ScrollArea className="h-[220px] md:h-[380px] rounded border border-[var(--spa-border-dim)] bg-[rgba(7,11,20,0.85)] p-1.5">
                <div className="flex flex-col gap-1">
                  {unitList.map((u) => {
                    const active = u.unitClass === selectedUnitType;
                    return (
                      <button
                        key={u.unitClass}
                        type="button"
                        onClick={() => setSelectedUnitType(u.unitClass)}
                        className={`w-full px-2.5 py-2 spa-chamfer-sm border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-white'
                            : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-display text-xs font-bold uppercase truncate">
                            {u.displayName}
                          </div>
                          <div className="font-mono text-[10px] text-[var(--spa-text-muted)] truncate">
                            {u.roleTag || u.unitClass}
                          </div>
                        </div>
                        <span className="font-mono text-[10px] font-bold text-[var(--spa-amber-hot)] shrink-0">
                          ${u.resourceCost}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </ScrollArea>
            </div>

            {/* Right: Isolated WebGL2 Live Inspector + Equip Controls */}
            <div className="md:col-span-8 flex flex-col gap-3 min-w-0">
              {open && (
                <UnitWebGLInspect
                  unitType={selectedUnitType}
                  unitDisplayName={activeUnit?.displayName || selectedUnitType}
                  liveryOptions={liveryOptions}
                  trailOptions={trailOptions}
                  shieldOptions={shieldOptions}
                  selectedLiveryWireId={liveryWireId}
                  selectedTrailWireId={trailWireId}
                  selectedShieldWireId={shieldWireId}
                  onSelectLivery={setLiveryWireId}
                  onSelectTrail={setTrailWireId}
                  onSelectShield={setShieldWireId}
                  className="min-h-[340px]"
                />
              )}

              {items.length === 0 && !loading && (
                <div className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 font-mono text-[11px] text-amber-200">
                  No cosmetics loaded from server yet. Run migration{' '}
                  <code>027_spa_cosmetics.sql</code> on PostgreSQL and restart the server to seed
                  the Hangar catalog.
                </div>
              )}

              {statusMsg && (
                <div
                  className={`rounded border px-3 py-2 font-mono text-[11px] ${
                    statusMsg.kind === 'ok'
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                      : 'border-rose-500/50 bg-rose-500/10 text-rose-200'
                  }`}
                >
                  {statusMsg.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--spa-border-dim)]">
                <label className="inline-flex items-center gap-2 font-mono text-[11px] text-[var(--spa-text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyToAllHulls}
                    onChange={(e) => setApplyToAllHulls(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  <span>Apply fleet-wide (all hulls)</span>
                </label>

                <div className="flex items-center gap-2">
                  {unownedSelected.length > 0 ? (
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="xs"
                      disabled={busy}
                      onClick={() => void handleUnlockSelected()}
                    >
                      {busy ? (
                        <RefreshCw className="size-3 animate-spin" />
                      ) : (
                        <Unlock className="size-3" />
                      )}
                      <span>Unlock Selected ({unownedSelected.length})</span>
                    </ChamferButton>
                  ) : (
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="xs"
                      disabled={busy || items.length === 0}
                      onClick={() => void handleEquip()}
                    >
                      {busy ? (
                        <RefreshCw className="size-3 animate-spin" />
                      ) : items.length === 0 ? (
                        <Lock className="size-3" />
                      ) : (
                        <Check className="size-3" />
                      )}
                      <span>Equip Loadout</span>
                    </ChamferButton>
                  )}
                </div>
              </div>
            </div>
          </div>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
