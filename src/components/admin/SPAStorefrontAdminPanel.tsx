// src/components/admin/SPAStorefrontAdminPanel.tsx
// Admin Storefront & Promo Manager (house_admin / super_admin only; tree-shaken from player builds).
// Manages Pilot Card Pack & Individual Pilot listings (synced 1:1 with spa_pilot_pack_configs),
// single Featured Drop pin, Promo Codes, and Space Bucks Order Audit log.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Star,
  Tag,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { TacticalSelect } from '@/components/ui/tactical';
import {
  type PilotProfile,
  fetchAdminPilotCatalog,
} from '../../services/pilotAdminService';
import type { PilotPackConfig } from '../../services/pilotFleetService';
import {
  type AdminStoreListingUpsertPayload,
  type StoreListing,
  type StoreOrder,
  type StorePromoCode,
  adminDeleteStoreListing,
  adminDeleteStorePromo,
  adminListStoreListings,
  adminListStoreOrders,
  adminListStorePromos,
  adminSetFeaturedStoreListing,
  adminUpsertStoreListing,
  adminUpsertStorePromo,
  formatSpaceBucks,
} from '../../services/storeService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { MinioAssetUploadSlot } from './MinioAssetUploadSlot';
import { cn } from '@/lib/utils';

type AdminStoreSubTab = 'listings' | 'promos' | 'orders';

interface ListingDraft {
  id?: number;
  sku: string;
  itemType: 'pilot_pack' | 'pilot';
  packSlug: string;
  pilotId: string;
  title: string;
  description: string;
  category: string;
  priceDollars: string;
  imageUrl: string;
  stockText: string;
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
}

const EMPTY_LISTING_DRAFT: ListingDraft = {
  sku: '',
  itemType: 'pilot_pack',
  packSlug: '',
  pilotId: '',
  title: '',
  description: '',
  category: 'packs',
  priceDollars: '4.99',
  imageUrl: '',
  stockText: '',
  isActive: true,
  isFeatured: false,
  sortOrder: 0,
};

function parseDollarsToCents(raw: string): number {
  const num = Number.parseFloat(raw.trim());
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export const SPAStorefrontAdminPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<AdminStoreSubTab>('listings');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [listings, setListings] = useState<StoreListing[]>([]);
  const [promos, setPromos] = useState<StorePromoCode[]>([]);
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [packConfigs, setPackConfigs] = useState<PilotPackConfig[]>([]);
  const [pilots, setPilots] = useState<PilotProfile[]>([]);

  const [draft, setDraft] = useState<ListingDraft>(EMPTY_LISTING_DRAFT);

  // Promo form
  const [promoCode, setPromoCode] = useState('');
  const [promoPct, setPromoPct] = useState('15');
  const [promoMaxUses, setPromoMaxUses] = useState('');
  const [promoExpires, setPromoExpires] = useState('');
  const [promoActive, setPromoActive] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ls, pr, ords, pilotCat] = await Promise.all([
        adminListStoreListings(),
        adminListStorePromos(),
        adminListStoreOrders('all', 60),
        fetchAdminPilotCatalog().catch(() => null),
      ]);
      setListings(ls);
      setPromos(pr);
      setOrders(ords);
      if (pilotCat) {
        setPackConfigs(pilotCat.packConfigs ?? []);
        setPilots(pilotCat.pilots ?? []);
      }
    } catch (e) {
      setNotice({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Failed to load Storefront admin data.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const sortedPilots = useMemo(
    () => [...pilots].sort((a, b) => a.name.localeCompare(b.name)),
    [pilots]
  );

  const selectListingForEdit = (l: StoreListing) => {
    setDraft({
      id: l.id,
      sku: l.sku,
      itemType: l.itemType,
      packSlug: l.packSlug ?? '',
      pilotId: l.pilotId ? String(l.pilotId) : '',
      title: l.title,
      description: l.description,
      category: l.category || (l.itemType === 'pilot' ? 'pilots' : 'packs'),
      priceDollars: (l.priceCents / 100).toFixed(2),
      imageUrl: l.imageUrl || '',
      stockText: l.stockQuantity != null ? String(l.stockQuantity) : '',
      isActive: l.isActive,
      isFeatured: l.isFeatured,
      sortOrder: l.sortOrder ?? 0,
    });
    setNotice(null);
  };

  const handleTargetSelection = (itemType: 'pilot_pack' | 'pilot', targetVal: string) => {
    if (itemType === 'pilot_pack') {
      const pc = packConfigs.find((x) => x.packSlug === targetVal);
      setDraft((prev) => ({
        ...prev,
        itemType,
        packSlug: targetVal,
        pilotId: '',
        sku: prev.id ? prev.sku : targetVal ? `pack:${targetVal}` : '',
        title: pc?.displayName || prev.title,
        description: pc?.description || prev.description,
        category: 'packs',
        priceDollars: pc ? ((pc.priceCents ?? 0) / 100).toFixed(2) : prev.priceDollars,
      }));
    } else {
      const pid = Number.parseInt(targetVal, 10);
      const p = pilots.find((x) => x.pilotId === pid);
      setDraft((prev) => ({
        ...prev,
        itemType,
        pilotId: targetVal,
        packSlug: '',
        sku: prev.id ? prev.sku : pid > 0 ? `pilot:${pid}` : '',
        title: p ? `${p.name}${p.callsign ? ` "${p.callsign}"` : ''}` : prev.title,
        description: p?.bio || prev.description,
        category: 'pilots',
        imageUrl: p?.portraitAssetKey || prev.imageUrl,
      }));
    }
  };

  const handleSaveListing = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const stockNum = draft.stockText.trim() === '' ? null : Number.parseInt(draft.stockText, 10);
      if (stockNum !== null && (!Number.isInteger(stockNum) || stockNum < 0)) {
        throw new Error('Stock quantity must be blank (unlimited) or a non-negative integer.');
      }

      const payload: AdminStoreListingUpsertPayload = {
        id: draft.id,
        sku: draft.sku.trim(),
        itemType: draft.itemType,
        packSlug: draft.itemType === 'pilot_pack' ? draft.packSlug.trim() || null : null,
        pilotId:
          draft.itemType === 'pilot' && draft.pilotId
            ? Number.parseInt(draft.pilotId, 10)
            : null,
        title: draft.title.trim(),
        description: draft.description.trim(),
        category: draft.category.trim() || (draft.itemType === 'pilot' ? 'pilots' : 'packs'),
        priceCents: parseDollarsToCents(draft.priceDollars),
        imageUrl: draft.imageUrl.trim(),
        stockQuantity: stockNum,
        isActive: draft.isActive,
        isFeatured: draft.isFeatured,
        sortOrder: Number.isFinite(draft.sortOrder) ? Math.trunc(draft.sortOrder) : 0,
      };

      const saved = await adminUpsertStoreListing(payload);
      await loadAll();
      selectListingForEdit(saved);
      setNotice({ kind: 'ok', text: `Saved listing "${saved.title}" (${formatSpaceBucks(saved.priceCents)}).` });
    } catch (e) {
      setNotice({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Failed to save listing.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSetFeatured = async (listingId: number) => {
    setSaving(true);
    setNotice(null);
    try {
      const saved = await adminSetFeaturedStoreListing(listingId);
      await loadAll();
      setNotice({ kind: 'ok', text: `Pinned "${saved.title}" as Featured Drop.` });
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to feature listing.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteListing = async (l: StoreListing) => {
    setSaving(true);
    setNotice(null);
    try {
      await adminDeleteStoreListing(l.id);
      if (draft.id === l.id) setDraft(EMPTY_LISTING_DRAFT);
      await loadAll();
      setNotice({ kind: 'ok', text: `Deleted listing "${l.title}".` });
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to delete listing.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSavePromo = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const pct = Number.parseInt(promoPct, 10);
      if (!Number.isInteger(pct) || pct < 1 || pct > 100) {
        throw new Error('Discount percent must be between 1 and 100.');
      }
      const maxUses = promoMaxUses.trim() === '' ? null : Number.parseInt(promoMaxUses, 10);
      if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) {
        throw new Error('Max uses must be blank or >= 1.');
      }
      const expiresAt = promoExpires.trim() ? new Date(promoExpires).toISOString() : null;
      const saved = await adminUpsertStorePromo({
        code: promoCode.trim().toUpperCase(),
        discountPercent: pct,
        isActive: promoActive,
        maxUses,
        expiresAt,
      });
      setPromoCode('');
      setPromoMaxUses('');
      setPromoExpires('');
      await loadAll();
      setNotice({ kind: 'ok', text: `Saved promo code ${saved.code} (${saved.discountPercent}% OFF).` });
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to save promo code.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePromo = async (p: StorePromoCode) => {
    setSaving(true);
    try {
      await adminUpsertStorePromo({
        code: p.code,
        discountPercent: p.discountPercent,
        isActive: !p.isActive,
        maxUses: p.maxUses ?? null,
        expiresAt: p.expiresAt ?? null,
      });
      await loadAll();
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to toggle promo.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePromo = async (p: StorePromoCode) => {
    setSaving(true);
    try {
      await adminDeleteStorePromo(p.id);
      await loadAll();
      setNotice({ kind: 'ok', text: `Deleted promo code ${p.code}.` });
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to delete promo.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--spa-border-dim)] pb-3">
        <div className="flex items-center gap-2">
          <ShoppingBag className="size-4 text-[var(--spa-amber-hot)]" />
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-slate-100">
              Storefront &amp; Promo Manager
            </h2>
            <p className="text-[11px] font-mono text-slate-400">
              Pilot Card Packs (two-way synced with Requisition Packs) &amp; Individual Pilot Listings · Priced in Space Bucks
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'listings', label: `Listings (${listings.length})`, icon: <Package className="size-3.5" /> },
              { id: 'promos', label: `Promos (${promos.length})`, icon: <Tag className="size-3.5" /> },
              { id: 'orders', label: `Orders (${orders.length})`, icon: <Receipt className="size-3.5" /> },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={cn(
                'h-8 px-3 spa-chamfer-sm border font-mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer spa-snap',
                subTab === t.id
                  ? 'bg-amber-500/18 border-amber-400/60 text-amber-200'
                  : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-100'
              )}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="h-8 w-8 border-slate-700 bg-slate-950/70"
            onClick={() => void loadAll()}
          >
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {notice && (
        <div
          className={cn(
            'px-3 py-2 rounded border font-mono text-xs',
            notice.kind === 'ok'
              ? 'bg-emerald-950/40 border-emerald-500/45 text-emerald-200'
              : 'bg-rose-950/40 border-rose-500/45 text-rose-200'
          )}
        >
          {notice.text}
        </div>
      )}

      {/* TAB 1: LISTINGS */}
      {subTab === 'listings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Existing Listings List */}
          <div className="lg:col-span-5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Catalog Items
              </span>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => setDraft(EMPTY_LISTING_DRAFT)}
                className="h-7 px-2 border-cyan-500/45 text-cyan-200 font-mono text-[10px] cursor-pointer"
              >
                <Plus className="size-3" />
                <span>New Listing</span>
              </Button>
            </div>

            <ScrollArea className="max-h-[540px] pr-2">
              <div className="flex flex-col gap-2">
                {listings.map((l) => {
                  const selected = draft.id === l.id;
                  const thumb = resolveNarrativeMediaUrl(l.thumbnailUrl || l.imageUrl || l.pilot?.portraitAssetKey || '');
                  return (
                    <div
                      key={l.id}
                      onClick={() => selectListingForEdit(l)}
                      className={cn(
                        'p-2.5 spa-chamfer-sm border flex items-center gap-2.5 cursor-pointer spa-snap',
                        selected
                          ? 'bg-amber-500/12 border-amber-400/60'
                          : 'bg-slate-950/75 border-slate-800 hover:border-slate-700'
                      )}
                    >
                      <div className="size-11 rounded bg-slate-900 border border-slate-800 flex items-center justify-center overflow-hidden shrink-0">
                        {thumb ? (
                          <img src={thumb} alt={l.title} className="w-full h-full object-contain" />
                        ) : l.itemType === 'pilot_pack' ? (
                          <Package className="size-5 text-cyan-400/70" />
                        ) : (
                          <UserCheck className="size-5 text-fuchsia-400/70" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-100 truncate">
                            {l.title}
                          </span>
                          {l.isFeatured && (
                            <Badge variant="outline" className="text-[9px] px-1 py-0 border-amber-400/60 text-amber-300">
                              <Sparkles className="size-2.5 mr-0.5" />
                              Featured
                            </Badge>
                          )}
                          {!l.isActive && (
                            <Badge variant="outline" className="text-[9px] px-1 py-0 border-slate-600 text-slate-400">
                              Hidden
                            </Badge>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 flex items-center gap-2 mt-0.5">
                          <span className="text-amber-300 font-bold">{formatSpaceBucks(l.priceCents)}</span>
                          <span>· {l.itemType === 'pilot_pack' ? 'Pack' : 'Pilot'}</span>
                          <span>· {l.stockQuantity != null ? `${l.stockQuantity} left` : '∞'}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Pin as Featured Drop"
                          disabled={saving || l.isFeatured}
                          onClick={() => void handleSetFeatured(l.id)}
                          className={cn(
                            'size-7 cursor-pointer',
                            l.isFeatured ? 'text-amber-400' : 'text-slate-500 hover:text-amber-300'
                          )}
                        >
                          <Star className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Delete Listing"
                          disabled={saving}
                          onClick={() => void handleDeleteListing(l)}
                          className="size-7 text-rose-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
                {listings.length === 0 && !loading && (
                  <div className="text-xs font-mono text-slate-500 py-8 text-center border border-dashed border-slate-800 rounded">
                    No storefront listings yet. Create one on the right.
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>

          {/* Listing Editor Form */}
          <div className="lg:col-span-7 bg-slate-950/75 border border-slate-800 spa-chamfer-sm p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-200">
                {draft.id ? `Edit Listing #${draft.id}` : 'Create New Storefront Listing'}
              </span>
              {draft.id && (
                <span className="font-mono text-[10px] text-slate-500">{draft.sku}</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">Item Type</Label>
                <div
                  role="radiogroup"
                  aria-label="Listing Item Type"
                  className={cn(
                    'grid grid-cols-2 gap-0.5 p-0.5 spa-chamfer-sm bg-slate-900 border border-slate-700',
                    Boolean(draft.id) && 'opacity-65 pointer-events-none'
                  )}
                >
                  {(
                    [
                      { value: 'pilot_pack', label: 'Pilot Card Pack' },
                      { value: 'pilot', label: 'Individual Pilot' },
                    ] as const
                  ).map((opt) => {
                    const active = draft.itemType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={Boolean(draft.id)}
                        onClick={() =>
                          setDraft({
                            ...draft,
                            itemType: opt.value,
                            packSlug: '',
                            pilotId: '',
                            category: opt.value === 'pilot' ? 'pilots' : 'packs',
                          })
                        }
                        className={cn(
                          'h-7 px-2 spa-chamfer-sm font-mono text-[10px] uppercase tracking-wider spa-snap cursor-pointer',
                          active
                            ? 'bg-amber-500/22 border border-amber-400/60 text-amber-200 font-bold'
                            : 'border border-transparent text-slate-400 hover:text-slate-100'
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  {draft.itemType === 'pilot_pack' ? 'Linked Requisition Pack' : 'Linked Pilot'}
                </Label>
                {draft.itemType === 'pilot_pack' ? (
                  <TacticalSelect
                    searchable
                    accent="amber"
                    ariaLabel="Linked Requisition Pack"
                    value={draft.packSlug}
                    placeholder="-- Select Pack --"
                    disabled={Boolean(draft.id)}
                    onValueChange={(val) => handleTargetSelection('pilot_pack', val)}
                    options={packConfigs.map((pc) => ({
                      value: pc.packSlug,
                      label: pc.displayName,
                      metaRight: pc.packSlug,
                    }))}
                  />
                ) : (
                  <TacticalSelect
                    searchable
                    accent="amber"
                    ariaLabel="Linked Pilot"
                    value={draft.pilotId}
                    placeholder="-- Select Pilot --"
                    disabled={Boolean(draft.id)}
                    onValueChange={(val) => handleTargetSelection('pilot', val)}
                    options={sortedPilots.map((p) => ({
                      value: String(p.pilotId),
                      label: p.name,
                      badge: p.rankSlug,
                    }))}
                  />
                )}
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">Display Title</Label>
                <Input
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="h-8 text-xs font-mono bg-slate-900 border-slate-700"
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Price (Space Bucks, 1:1 USD)
                </Label>
                <div className="relative">
                  <Coins className="size-3.5 text-amber-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.priceDollars}
                    onChange={(e) => setDraft({ ...draft, priceDollars: e.target.value })}
                    className="h-8 pl-8 text-xs font-mono bg-slate-900 border-slate-700"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Stock Limit (Blank = Unlimited)
                </Label>
                <Input
                  type="number"
                  min="0"
                  placeholder="Unlimited"
                  value={draft.stockText}
                  onChange={(e) => setDraft({ ...draft, stockText: e.target.value })}
                  className="h-8 text-xs font-mono bg-slate-900 border-slate-700"
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">Category</Label>
                <Input
                  value={draft.category}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  className="h-8 text-xs font-mono bg-slate-900 border-slate-700"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">Description</Label>
              <Textarea
                rows={2}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                className="text-xs font-mono bg-slate-900 border-slate-700"
              />
            </div>

            <MinioAssetUploadSlot
              label="Storefront Card Artwork (MinIO WebP Pipeline)"
              category="portrait"
              compact
              value={draft.imageUrl}
              tags={['storefront', draft.itemType]}
              onChange={(nextPath) => setDraft({ ...draft, imageUrl: nextPath })}
              onError={(msg) => setNotice({ kind: 'err', text: msg })}
            />

            <div className="flex flex-wrap items-center gap-5 pt-1">
              <label className="flex items-center gap-2 text-xs font-mono text-slate-200 cursor-pointer">
                <Switch
                  checked={draft.isActive}
                  onCheckedChange={(v) => setDraft({ ...draft, isActive: v })}
                />
                <span>Active in Storefront</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-mono text-amber-200 cursor-pointer">
                <Switch
                  checked={draft.isFeatured}
                  onCheckedChange={(v) => setDraft({ ...draft, isFeatured: v })}
                />
                <span>Pin as Featured Drop</span>
              </label>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <Button
                type="button"
                size="sm"
                disabled={saving}
                onClick={() => void handleSaveListing()}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-mono text-xs font-bold cursor-pointer"
              >
                <Check className="size-3.5" />
                <span>{saving ? 'Saving...' : draft.id ? 'Update Listing' : 'Publish Listing'}</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PROMO CODES */}
      {subTab === 'promos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-slate-950/75 border border-slate-800 rounded p-4 flex flex-col gap-3">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-amber-200 border-b border-slate-800 pb-2">
              Create / Update Promo Code
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">Code</Label>
              <Input
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="FLEET20"
                className="h-8 text-xs font-mono uppercase bg-slate-900 border-slate-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">Discount % (1–100)</Label>
                <Input
                  type="number"
                  min="1"
                  max="100"
                  value={promoPct}
                  onChange={(e) => setPromoPct(e.target.value)}
                  className="h-8 text-xs font-mono bg-slate-900 border-slate-700"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">Max Uses (Blank = ∞)</Label>
                <Input
                  type="number"
                  min="1"
                  value={promoMaxUses}
                  onChange={(e) => setPromoMaxUses(e.target.value)}
                  placeholder="Unlimited"
                  className="h-8 text-xs font-mono bg-slate-900 border-slate-700"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">Expires At (Optional)</Label>
              <Input
                type="datetime-local"
                value={promoExpires}
                onChange={(e) => setPromoExpires(e.target.value)}
                className="h-8 text-xs font-mono bg-slate-900 border-slate-700"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-mono text-slate-200 cursor-pointer">
              <Switch checked={promoActive} onCheckedChange={setPromoActive} />
              <span>Active</span>
            </label>
            <Button
              type="button"
              size="sm"
              disabled={saving || !promoCode.trim()}
              onClick={() => void handleSavePromo()}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-mono text-xs font-bold cursor-pointer"
            >
              Save Promo Code
            </Button>
          </div>

          <div className="lg:col-span-7 flex flex-col gap-2">
            {promos.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded border border-slate-800 bg-slate-950/75 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-amber-200">{p.code}</span>
                    <Badge variant="outline" className="font-mono text-[10px] border-emerald-500/50 text-emerald-300">
                      {p.discountPercent}% OFF
                    </Badge>
                    {!p.isActive && (
                      <Badge variant="outline" className="font-mono text-[10px] border-rose-500/50 text-rose-300">
                        Inactive
                      </Badge>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    Used {p.usageCount}
                    {p.maxUses != null ? ` / ${p.maxUses}` : ' / ∞'}
                    {p.expiresAt ? ` · Expires ${new Date(p.expiresAt).toLocaleString()}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={p.isActive} onCheckedChange={() => void handleTogglePromo(p)} />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => void handleDeletePromo(p)}
                    className="size-7 text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
            {promos.length === 0 && (
              <div className="text-xs font-mono text-slate-500 py-8 text-center border border-dashed border-slate-800 rounded">
                No promo codes created yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ORDERS AUDIT */}
      {subTab === 'orders' && (
        <ScrollArea className="max-h-[540px]">
          <div className="flex flex-col gap-2">
            {orders.map((o) => (
              <div
                key={o.id}
                className="p-3 rounded border border-slate-800 bg-slate-950/75 flex flex-col gap-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-100">Order #{o.id}</span>
                    <span className="text-cyan-300">{o.buyerUsername || `Player #${o.buyerId}`}</span>
                    <Badge variant="outline" className="text-[10px] border-emerald-500/45 text-emerald-300 uppercase">
                      {o.status}
                    </Badge>
                  </div>
                  <span className="font-bold text-amber-300">{formatSpaceBucks(o.totalCents)}</span>
                </div>
                <div className="text-[10px] font-mono text-slate-400">
                  {new Date(o.createdAt).toLocaleString()}
                  {o.promoCodeSnapshot ? ` · Promo ${o.promoCodeSnapshot} (-${formatSpaceBucks(o.discountCents)})` : ''}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {o.items.map((it) => (
                    <Badge key={it.id} variant="outline" className="font-mono text-[10px] border-slate-700 text-slate-300">
                      {it.quantity}x {it.titleSnapshot} ({formatSpaceBucks(it.unitPriceCents)})
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
            {orders.length === 0 && (
              <div className="text-xs font-mono text-slate-500 py-8 text-center border border-dashed border-slate-800 rounded">
                No storefront orders recorded yet.
              </div>
            )}
          </div>
        </ScrollArea>
      )}
    </div>
  );
};
