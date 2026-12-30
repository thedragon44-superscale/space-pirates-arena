// src/components/spacePiratesArena/ArenaHangarModal.tsx
// Interactive WebGL2 Hangar & Cosmetics Inspect Workspace + Quick-Modal Dialog.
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
import { type CosmeticInspectOption, UnitWebGLInspect } from '@/components/common/unitInspect';

export interface ArenaHangarWorkspaceProps {
  units: Record<string, SPAUnitConfig>;
  /** Controls when cosmetic catalog fetches & WebGL2 inspector mounts. */
  active?: boolean;
  /** Fill available viewport height when embedded inside Barracks FLEET tab. */
  embedded?: boolean;
}

export interface ArenaHangarModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  units: Record<string, SPAUnitConfig>;
}

const GLOBAL_SCOPE = '__global__';

export const ArenaHangarWorkspace: React.FC<ArenaHangarWorkspaceProps> = ({
  units,
  active = true,
  embedded = false,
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
    if (!active) {
      loadSeqRef.current++;
      return;
    }
    void loadCosmetics();
    return () => {
      loadSeqRef.current++;
    };
  }, [active, loadCosmetics]);

  const preserveSelectionOnNextSyncRef = useRef<boolean>(false);

  useEffect(() => {
    if (preserveSelectionOnNextSyncRef.current) {
      preserveSelectionOnNextSyncRef.current = false;
      return;
    }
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
      preserveSelectionOnNextSyncRef.current = true;
      await loadCosmetics();
      setStatusMsg({
        kind: 'ok',
        text: `Unlocked ${unownedSelected.map((u) => u.displayName).join(', ')} — ready to Equip.`,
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
    <div
      className={
        embedded
          ? 'grid grid-cols-1 lg:grid-cols-12 gap-3.5 h-full min-h-0'
          : 'grid grid-cols-1 md:grid-cols-12 gap-3 p-4 overflow-y-auto'
      }
    >
      {/* Left: Scrollable Hull Roster Picker */}
      <div
        className={
          embedded
            ? 'lg:col-span-3 flex flex-col gap-2 min-h-0'
            : 'md:col-span-4 flex flex-col gap-2 min-h-0'
        }
      >
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--spa-text-secondary)] shrink-0">
          <span>Inspect Hull ({unitList.length})</span>
          <ChamferButton
            type="button"
            variant="ghost"
            size="xs"
            disabled={loading || busy}
            onClick={() => void loadCosmetics()}
          >
            <RefreshCw className={`size-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </ChamferButton>
        </div>

        <TacticalFrame
          variant="well"
          chamfer="sm"
          accent="none"
          className={embedded ? 'flex-1 min-h-0' : 'h-[220px] md:h-[380px]'}
          contentClassName="p-1.5 min-h-0"
        >
          <ScrollArea className="h-full pr-1">
            <div className="flex flex-col gap-1">
              {unitList.map((u) => {
                const isSelected = u.unitClass === selectedUnitType;
                return (
                  <button
                    key={u.unitClass}
                    type="button"
                    onClick={() => setSelectedUnitType(u.unitClass)}
                    className={`w-full px-2.5 py-2 spa-chamfer-sm border text-left flex items-center justify-between gap-2 spa-snap cursor-pointer ${
                      isSelected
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
                    <span className="font-mono text-[10px] font-bold text-[var(--spa-amber-hot)] spa-tabular shrink-0">
                      ${u.resourceCost}
                    </span>
                  </button>
                );
              })}
            </div>
          </ScrollArea>
        </TacticalFrame>
      </div>

      {/* Right: Isolated WebGL2 Live Inspector + Equip Controls */}
      <div
        className={
          embedded
            ? 'lg:col-span-9 flex flex-col gap-3 min-h-0'
            : 'md:col-span-8 flex flex-col gap-3 min-w-0'
        }
      >
        {active && (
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
            className={embedded ? 'flex-1 min-h-[380px]' : 'min-h-[340px]'}
          />
        )}

        {items.length === 0 && !loading && (
          <div className="spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] px-3 py-2 font-mono text-[11px] text-[var(--spa-amber-hot)] shrink-0">
            No cosmetics loaded from server yet. Run migration{' '}
            <code>027_spa_cosmetics.sql</code> on PostgreSQL and restart the server to seed
            the Hangar catalog.
          </div>
        )}

        {statusMsg && (
          <div
            className={`spa-chamfer-sm border px-3 py-2 font-mono text-[11px] shrink-0 ${
              statusMsg.kind === 'ok'
                ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                : 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--spa-border-dim)]">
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
                size="sm"
                disabled={busy}
                onClick={() => void handleUnlockSelected()}
              >
                {busy ? (
                  <RefreshCw className="size-3.5 animate-spin" />
                ) : (
                  <Unlock className="size-3.5" />
                )}
                <span>Unlock Selected ({unownedSelected.length})</span>
              </ChamferButton>
            ) : (
              <ChamferButton
                type="button"
                variant="primary"
                size="sm"
                disabled={busy || items.length === 0}
                onClick={() => void handleEquip()}
              >
                {busy ? (
                  <RefreshCw className="size-3.5 animate-spin" />
                ) : items.length === 0 ? (
                  <Lock className="size-3.5" />
                ) : (
                  <Check className="size-3.5" />
                )}
                <span>Equip Loadout</span>
              </ChamferButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const ArenaHangarModal: React.FC<ArenaHangarModalProps> = ({
  open,
  onOpenChange,
  units,
}) => {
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
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                onClick={() => onOpenChange(false)}
              >
                Close
              </ChamferButton>
            </div>
          </DialogHeader>

          <ArenaHangarWorkspace units={units} active={open} embedded={false} />
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
