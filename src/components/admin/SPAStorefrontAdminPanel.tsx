// src/components/admin/SPAStorefrontAdminPanel.tsx
// Toonami Broadcast Deck Storefront & Promo Manager (house_admin / super_admin only).
// Integer-cents TacticalCurrencyInput pricing, TacticalDateTimePicker (zero datetime-local),
// exposed SKU & sortOrder, click-to-edit Promos, searchable/paginated Orders audit,
// and Tier 1/2 delete confirmations.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Tag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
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
import { cn } from '@/lib/utils';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  TacticalCurrencyInput,
  TacticalDateTimePicker,
  TacticalField,
  TacticalMediaSlot,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSwitch,
  TacticalSwitchRow,
} from './ui';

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
  priceCents: number;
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
  priceCents: 499,
  imageUrl: '',
  stockText: '',
  isActive: true,
  isFeatured: false,
  sortOrder: 0,
};

const ITEM_TYPE_SEGMENTS = [
  { value: 'pilot_pack', label: 'Pilot Card Pack' },
  { value: 'pilot', label: 'Individual Pilot' },
] as const;

const ORDERS_PER_PAGE = 15;

export const SPAStorefrontAdminPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<AdminStoreSubTab>('listings');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [listings, setListings] = useState<StoreListing[]>([]);
  const [promos, setPromos] = useState<StorePromoCode[]>([]);
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [orderFetchLimit, setOrderFetchLimit] = useState<number>(120);
  const [packConfigs, setPackConfigs] = useState<PilotPackConfig[]>([]);
  const [pilots, setPilots] = useState<PilotProfile[]>([]);

  const [listingSearch, setListingSearch] = useState('');
  const [draft, setDraft] = useState<ListingDraft>(EMPTY_LISTING_DRAFT);
  const [deleteListingTarget, setDeleteListingTarget] = useState<StoreListing | null>(null);

  // Promo form (click-to-edit enabled)
  const [editingPromoId, setEditingPromoId] = useState<number | null>(null);
  const [promoCode, setPromoCode] = useState('');
  const [promoPct, setPromoPct] = useState<number>(15);
  const [promoMaxUses, setPromoMaxUses] = useState('');
  const [promoExpires, setPromoExpires] = useState('');
  const [promoActive, setPromoActive] = useState(true);

  // Orders search, filter & pagination
  const [orderQuery, setOrderQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [orderPage, setOrderPage] = useState<number>(1);

  const loadAll = useCallback(async (limitOverride?: number) => {
    setLoading(true);
    const lim = limitOverride ?? orderFetchLimit;
    try {
      const [ls, pr, ords, pilotCat] = await Promise.all([
        adminListStoreListings(),
        adminListStorePromos(),
        adminListStoreOrders('all', lim),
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
  }, [orderFetchLimit]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const sortedPilots = useMemo(
    () => [...pilots].sort((a, b) => a.name.localeCompare(b.name)),
    [pilots]
  );

  const filteredListings = useMemo(() => {
    const q = listingSearch.trim().toLowerCase();
    return [...listings]
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id)
      .filter(
        (l) =>
          !q ||
          l.title.toLowerCase().includes(q) ||
          l.sku.toLowerCase().includes(q) ||
          l.category.toLowerCase().includes(q)
      );
  }, [listings, listingSearch]);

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
      priceCents: Math.max(0, Math.trunc(l.priceCents ?? 0)),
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
        priceCents: pc ? Math.max(0, Math.trunc(pc.priceCents ?? 0)) : prev.priceCents,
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
        priceCents: Math.max(0, Math.trunc(draft.priceCents)),
        imageUrl: draft.imageUrl.trim(),
        stockQuantity: stockNum,
        isActive: draft.isActive,
        isFeatured: draft.isFeatured,
        sortOrder: Number.isFinite(draft.sortOrder) ? Math.trunc(draft.sortOrder) : 0,
      };

      const saved = await adminUpsertStoreListing(payload);
      await loadAll();
      selectListingForEdit(saved);
      setNotice({
        kind: 'ok',
        text: `Saved listing "${saved.title}" (${formatSpaceBucks(saved.priceCents)}).`,
      });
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

  const handleConfirmDeleteListing = async () => {
    if (!deleteListingTarget) return;
    const l = deleteListingTarget;
    setSaving(true);
    setNotice(null);
    try {
      await adminDeleteStoreListing(l.id);
      setDeleteListingTarget(null);
      if (draft.id === l.id) setDraft(EMPTY_LISTING_DRAFT);
      await loadAll();
      setNotice({ kind: 'ok', text: `Deleted listing "${l.title}".` });
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to delete listing.' });
    } finally {
      setSaving(false);
    }
  };

  const selectPromoForEdit = (p: StorePromoCode) => {
    setEditingPromoId(p.id);
    setPromoCode(p.code);
    setPromoPct(p.discountPercent);
    setPromoMaxUses(p.maxUses != null ? String(p.maxUses) : '');
    setPromoExpires(p.expiresAt ? new Date(p.expiresAt).toISOString() : '');
    setPromoActive(p.isActive);
    setNotice(null);
  };

  const resetPromoForm = () => {
    setEditingPromoId(null);
    setPromoCode('');
    setPromoPct(15);
    setPromoMaxUses('');
    setPromoExpires('');
    setPromoActive(true);
  };

  const handleSavePromo = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const pct = Math.trunc(promoPct);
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
      resetPromoForm();
      await loadAll();
      setNotice({
        kind: 'ok',
        text: `Saved promo code ${saved.code} (${saved.discountPercent}% OFF).`,
      });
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
      if (editingPromoId === p.id) resetPromoForm();
      await loadAll();
      setNotice({ kind: 'ok', text: `Deleted promo code ${p.code}.` });
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to delete promo.' });
    } finally {
      setSaving(false);
    }
  };

  // Orders filtering & pagination
  const orderStatuses = useMemo(() => {
    const set = new Set<string>(['completed']);
    for (const o of orders) {
      if (o.status) set.add(o.status.toLowerCase());
    }
    return [
      { value: 'all', label: `All (${orders.length})` },
      ...Array.from(set).map((s) => ({
        value: s,
        label: s.toUpperCase(),
      })),
    ];
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = orderQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status.toLowerCase() !== orderStatusFilter) {
        return false;
      }
      if (!q) return true;
      const inItems = o.items.some((it) => it.titleSnapshot.toLowerCase().includes(q));
      return (
        String(o.id).includes(q) ||
        (o.buyerUsername || '').toLowerCase().includes(q) ||
        (o.promoCodeSnapshot || '').toLowerCase().includes(q) ||
        inItems
      );
    });
  }, [orders, orderQuery, orderStatusFilter]);

  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PER_PAGE));
  const clampedOrderPage = Math.min(orderPage, totalOrderPages);
  const pagedOrders = useMemo(() => {
    const start = (clampedOrderPage - 1) * ORDERS_PER_PAGE;
    return filteredOrders.slice(start, start + ORDERS_PER_PAGE);
  }, [filteredOrders, clampedOrderPage]);

  useEffect(() => {
    setOrderPage(1);
  }, [orderQuery, orderStatusFilter]);

  const storeTabItems = useMemo<TacticalTabItem<AdminStoreSubTab>[]>(
    () => [
      {
        id: 'listings',
        label: 'Listings',
        icon: <Package className="size-3.5" />,
        badge: listings.length,
        accent: 'amber',
      },
      {
        id: 'promos',
        label: 'Promos',
        icon: <Tag className="size-3.5" />,
        badge: promos.length,
        accent: 'emerald',
      },
      {
        id: 'orders',
        label: 'Orders Audit',
        icon: <Receipt className="size-3.5" />,
        badge: orders.length,
        accent: 'cyan',
      },
    ],
    [listings.length, promos.length, orders.length]
  );

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      {/* Sticky Broadcast Deck Header & Tab Bar */}
      <div className="shrink-0 z-20 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-4 pt-2.5 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <ShoppingBag className="size-4 text-[var(--spa-amber-hot)]" />
            <div>
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)]">
                Storefront &amp; Promo Manager
              </h2>
              <p className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                Pilot Card Packs (2-way synced with Requisition Packs) &amp; Individual Pilot
                Listings · Integer-Cents Space Bucks
              </p>
            </div>
          </div>

          <DeckButton
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void loadAll()}
          >
            <RefreshCw className={cn('size-3', loading && 'animate-spin')} />
            <span>Reload</span>
          </DeckButton>
        </div>

        <TacticalTabBar
          items={storeTabItems}
          value={subTab}
          onChange={setSubTab}
          size="sm"
          className="-mx-4 px-4"
        />
      </div>

      {/* Notice Banner */}
      {notice && (
        <div
          className={cn(
            'shrink-0 px-4 py-2 border-b-2 font-mono text-xs flex items-center justify-between gap-2',
            notice.kind === 'ok'
              ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]'
              : 'bg-[var(--spa-danger-dim)] border-[var(--spa-danger)] text-[var(--spa-danger)]'
          )}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: LISTINGS */}
      {subTab === 'listings' && (
        <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-0">
          {/* Left: Catalog List */}
          <div className="lg:col-span-5 min-h-0 flex flex-col border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)]">
            <div className="shrink-0 p-3 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={listingSearch}
                  onChange={(e) => setListingSearch(e.target.value)}
                  placeholder="Filter listings by title, SKU..."
                  className="spa-input-deck h-7 w-full pl-8 pr-7 font-mono text-[11px]"
                />
                {listingSearch && (
                  <button
                    type="button"
                    onClick={() => setListingSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
              <DeckButton
                type="button"
                size="sm"
                variant="primary"
                onClick={() => setDraft(EMPTY_LISTING_DRAFT)}
              >
                <Plus className="size-3" />
                <span>New</span>
              </DeckButton>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-2">
              {filteredListings.map((l) => {
                const selected = draft.id === l.id;
                const thumb = resolveNarrativeMediaUrl(
                  l.thumbnailUrl || l.imageUrl || l.pilot?.portraitAssetKey || ''
                );
                return (
                  <div
                    key={l.id}
                    onClick={() => selectListingForEdit(l)}
                    className={cn(
                      'p-2.5 rounded-none border-2 flex items-center gap-2.5 cursor-pointer spa-snap',
                      selected
                        ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] border-l-4'
                        : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <div className="size-11 rounded-none bg-[#06070a] border-2 border-[var(--spa-border-dim)] flex items-center justify-center overflow-hidden shrink-0">
                      {thumb ? (
                        <img src={thumb} alt={l.title} className="w-full h-full object-contain" />
                      ) : l.itemType === 'pilot_pack' ? (
                        <Package className="size-5 text-[var(--spa-cyan)]" />
                      ) : (
                        <UserCheck className="size-5 text-[var(--spa-magenta)]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-[var(--spa-text-primary)] truncate">
                          {l.title}
                        </span>
                        {l.isFeatured && (
                          <span className="px-1 py-0.5 bg-[var(--spa-amber)] text-[#06070a] font-mono text-[8px] font-bold uppercase inline-flex items-center gap-0.5 shrink-0">
                            <Sparkles className="size-2.5" />
                            FEATURED
                          </span>
                        )}
                        {!l.isActive && (
                          <span className="px-1 py-0.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] font-mono text-[8px] font-bold uppercase text-[var(--spa-text-muted)] shrink-0">
                            HIDDEN
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] flex flex-wrap items-center gap-1.5 mt-0.5 spa-tabular">
                        <span className="text-[var(--spa-amber-hot)] font-bold">
                          {formatSpaceBucks(l.priceCents)}
                        </span>
                        <span>· {l.itemType === 'pilot_pack' ? 'PACK' : 'PILOT'}</span>
                        <span>· #{l.sortOrder ?? 0}</span>
                        <span>· {l.stockQuantity != null ? `${l.stockQuantity} left` : '∞'}</span>
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <DeckIconButton
                        type="button"
                        size="sm"
                        variant={l.isFeatured ? 'amber' : 'secondary'}
                        disabled={saving || l.isFeatured}
                        ariaLabel="Pin as Featured Drop"
                        title="Pin as Featured Drop"
                        onClick={() => void handleSetFeatured(l.id)}
                      >
                        <Star className="size-3" />
                      </DeckIconButton>
                      <DeckIconButton
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={saving}
                        ariaLabel={`Delete listing ${l.title}`}
                        title="Delete Listing"
                        onClick={() => setDeleteListingTarget(l)}
                      >
                        <Trash2 className="size-3" />
                      </DeckIconButton>
                    </div>
                  </div>
                );
              })}
              {filteredListings.length === 0 && !loading && (
                <div className="text-xs font-mono text-[var(--spa-text-muted)] py-8 text-center border-2 border-dashed border-[var(--spa-border-dim)]">
                  No storefront listings match. Create one on the right.
                </div>
              )}
            </div>
          </div>

          {/* Right: Listing Editor Form */}
          <div className="lg:col-span-7 min-h-0 overflow-y-auto p-4 bg-[var(--spa-bg-obsidian)]">
            <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                  {draft.id ? `Edit Listing #${draft.id}` : 'Create New Storefront Listing'}
                </span>
                {draft.id && (
                  <span className="px-2 py-0.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] font-mono text-[10px] text-[var(--spa-cyan)] select-text">
                    SKU: {draft.sku}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TacticalField
                  label="Item Type"
                  locked={Boolean(draft.id)}
                  lockedReason="Item type is immutable after creation"
                >
                  <TacticalSegmentedControl
                    value={draft.itemType}
                    disabled={Boolean(draft.id)}
                    onValueChange={(next) =>
                      setDraft({
                        ...draft,
                        itemType: next,
                        packSlug: '',
                        pilotId: '',
                        category: next === 'pilot' ? 'pilots' : 'packs',
                      })
                    }
                    options={ITEM_TYPE_SEGMENTS}
                    accent="amber"
                    size="sm"
                    fullWidth
                    ariaLabel="Listing Item Type"
                  />
                </TacticalField>

                <TacticalField
                  label={draft.itemType === 'pilot_pack' ? 'Linked Requisition Pack' : 'Linked Pilot'}
                  locked={Boolean(draft.id)}
                >
                  {draft.itemType === 'pilot_pack' ? (
                    <TacticalSelect
                      size="sm"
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
                      size="sm"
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
                </TacticalField>

                <TacticalField label="Display Title">
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs"
                  />
                </TacticalField>

                <TacticalField
                  label="SKU Identifier"
                  locked={Boolean(draft.id)}
                  lockedReason="SKU is locked on existing listings"
                >
                  <input
                    type="text"
                    disabled={Boolean(draft.id)}
                    value={draft.sku}
                    onChange={(e) => setDraft({ ...draft, sku: e.target.value })}
                    placeholder="pack:starter_pack or pilot:12"
                    className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs disabled:opacity-55"
                  />
                </TacticalField>

                <TacticalField label="Price (Space Bucks · Exact Integer Cents)">
                  <TacticalCurrencyInput
                    valueCents={draft.priceCents}
                    onCommitCents={(cents) => setDraft({ ...draft, priceCents: cents })}
                    minCents={0}
                    size="md"
                    quickIncrementsCents={[100, 500, 1000]}
                    ariaLabel="Listing Price in Space Bucks"
                  />
                </TacticalField>

                <div className="grid grid-cols-2 gap-2.5">
                  <TacticalField label="Stock (Blank = ∞)">
                    <input
                      type="number"
                      min="0"
                      placeholder="Unlimited"
                      value={draft.stockText}
                      onChange={(e) => setDraft({ ...draft, stockText: e.target.value })}
                      className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs spa-tabular"
                    />
                  </TacticalField>

                  <TacticalField label="Sort Order">
                    <TacticalNumberInput
                      min={0}
                      max={999}
                      step={1}
                      integer
                      unit="#"
                      size="md"
                      scrubbable
                      value={draft.sortOrder}
                      onCommit={(v) => setDraft({ ...draft, sortOrder: v })}
                    />
                  </TacticalField>
                </div>

                <TacticalField label="Category" className="sm:col-span-2">
                  <input
                    type="text"
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                    className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs"
                  />
                </TacticalField>
              </div>

              <TacticalField label="Description">
                <Textarea
                  rows={2}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  className="spa-input-deck min-h-[56px] w-full p-2 font-mono text-xs resize-y"
                />
              </TacticalField>

              <TacticalMediaSlot
                variant="portrait"
                category="portrait"
                label="Storefront Card Artwork (MinIO WebP Pipeline)"
                compact
                value={draft.imageUrl}
                tags={['storefront', draft.itemType]}
                alphaCutout={{ defaultMode: 'ai', defaultAspect: 'portrait_3_4', maxDim: 1024 }}
                onChange={(nextPath) => setDraft({ ...draft, imageUrl: nextPath })}
                onError={(msg) => setNotice({ kind: 'err', text: msg })}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <TacticalSwitchRow
                  label="Active in Storefront"
                  size="sm"
                  accent="emerald"
                  checked={draft.isActive}
                  onCheckedChange={(v) => setDraft({ ...draft, isActive: v })}
                />
                <TacticalSwitchRow
                  label="Pin as Featured Drop"
                  size="sm"
                  accent="amber"
                  checked={draft.isFeatured}
                  onCheckedChange={(v) => setDraft({ ...draft, isFeatured: v })}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t-2 border-[var(--spa-border-dim)]">
                {draft.id && (
                  <DeckButton
                    type="button"
                    size="md"
                    variant="ghost"
                    onClick={() => setDraft(EMPTY_LISTING_DRAFT)}
                  >
                    Cancel Edit
                  </DeckButton>
                )}
                <DeckButton
                  type="button"
                  size="md"
                  variant="amber"
                  disabled={saving}
                  onClick={() => void handleSaveListing()}
                >
                  <Check className="size-3.5" />
                  <span>{saving ? 'Saving...' : draft.id ? 'Update Listing' : 'Publish Listing'}</span>
                </DeckButton>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PROMO CODES */}
      {subTab === 'promos' && (
        <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-0">
          {/* Left: Promo Form */}
          <div className="lg:col-span-5 min-h-0 overflow-y-auto p-4 border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)]">
            <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between border-b-2 border-[var(--spa-border-dim)] pb-2">
                <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
                  {editingPromoId ? `Edit Promo: ${promoCode}` : 'Create Promo Code'}
                </span>
                {editingPromoId && (
                  <DeckButton type="button" size="sm" variant="ghost" onClick={resetPromoForm}>
                    New Promo
                  </DeckButton>
                )}
              </div>

              <TacticalField label="Promo Code">
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="FLEET20"
                  className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs font-bold uppercase"
                />
              </TacticalField>

              <div className="grid grid-cols-2 gap-2.5">
                <TacticalField label="Discount % (1–100)">
                  <TacticalNumberInput
                    min={1}
                    max={100}
                    step={5}
                    integer
                    unit="%"
                    size="md"
                    scrubbable
                    value={promoPct}
                    onCommit={(v) => setPromoPct(v)}
                  />
                </TacticalField>

                <TacticalField label="Max Uses (Blank = ∞)">
                  <input
                    type="number"
                    min="1"
                    value={promoMaxUses}
                    onChange={(e) => setPromoMaxUses(e.target.value)}
                    placeholder="Unlimited"
                    className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs spa-tabular"
                  />
                </TacticalField>
              </div>

              <TacticalField label="Expires At (Optional · UTC)">
                <TacticalDateTimePicker
                  value={promoExpires}
                  onChange={setPromoExpires}
                  size="md"
                  placeholder="NO EXPIRY"
                  ariaLabel="Promo Code Expiration"
                />
              </TacticalField>

              <TacticalSwitchRow
                label="Promo Active"
                size="sm"
                accent="emerald"
                checked={promoActive}
                onCheckedChange={setPromoActive}
              />

              <DeckButton
                type="button"
                size="md"
                variant="emerald"
                disabled={saving || !promoCode.trim()}
                onClick={() => void handleSavePromo()}
                className="w-full"
              >
                <Check className="size-3.5" />
                <span>{editingPromoId ? 'Update Promo Code' : 'Save Promo Code'}</span>
              </DeckButton>
            </div>
          </div>

          {/* Right: Click-to-Edit Promo List */}
          <div className="lg:col-span-7 min-h-0 overflow-y-auto p-4 flex flex-col gap-2">
            {promos.map((p) => {
              const isSelected = editingPromoId === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => selectPromoForEdit(p)}
                  className={cn(
                    'p-3 rounded-none border-2 flex items-center justify-between gap-3 cursor-pointer spa-snap',
                    isSelected
                      ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] border-l-4'
                      : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[var(--spa-amber-hot)] select-text">
                        {p.code}
                      </span>
                      <span className="px-1.5 py-0.5 bg-[var(--spa-emerald-dim)] border border-[var(--spa-emerald)] font-mono text-[10px] font-bold text-[var(--spa-emerald)]">
                        {p.discountPercent}% OFF
                      </span>
                      {!p.isActive && (
                        <span className="px-1.5 py-0.5 bg-[var(--spa-danger-dim)] border border-[var(--spa-danger)] font-mono text-[10px] font-bold uppercase text-[var(--spa-danger)]">
                          INACTIVE
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--spa-text-secondary)] mt-0.5 spa-tabular">
                      Used {p.usageCount}
                      {p.maxUses != null ? ` / ${p.maxUses}` : ' / ∞'}
                      {p.expiresAt ? ` · Expires ${new Date(p.expiresAt).toLocaleString()}` : ' · No Expiry'}
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <TacticalSwitch
                      size="sm"
                      accent="emerald"
                      checked={p.isActive}
                      onCheckedChange={() => void handleTogglePromo(p)}
                      ariaLabel={`Toggle promo ${p.code}`}
                    />
                    <InlineConfirmArm
                      iconOnly
                      disabled={saving}
                      confirmPrompt="DEL?"
                      ariaLabel={`Delete promo ${p.code}`}
                      onConfirm={() => void handleDeletePromo(p)}
                    />
                  </div>
                </div>
              );
            })}
            {promos.length === 0 && (
              <div className="text-xs font-mono text-[var(--spa-text-muted)] py-10 text-center border-2 border-dashed border-[var(--spa-border-dim)]">
                No promo codes created yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ORDERS AUDIT (Searchable, Filterable & Paginated) */}
      {subTab === 'orders' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Orders Filter Bar */}
          <div className="shrink-0 px-4 py-2.5 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={orderQuery}
                onChange={(e) => setOrderQuery(e.target.value)}
                placeholder="Search order #, buyer, item, or promo code..."
                className="spa-input-deck h-7 w-full pl-8 pr-7 font-mono text-[11px]"
              />
              {orderQuery && (
                <button
                  type="button"
                  onClick={() => setOrderQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <TacticalSegmentedControl
                value={orderStatusFilter}
                onValueChange={setOrderStatusFilter}
                options={orderStatuses}
                accent="cyan"
                size="sm"
                ariaLabel="Order Status Filter"
              />
              {orders.length >= orderFetchLimit && (
                <DeckButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={loading}
                  onClick={() => {
                    const nextLimit = orderFetchLimit + 100;
                    setOrderFetchLimit(nextLimit);
                    void loadAll(nextLimit);
                  }}
                >
                  Load More ({orderFetchLimit}+)
                </DeckButton>
              )}
            </div>
          </div>

          {/* Scrollable Order Rows */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-2">
            {pagedOrders.map((o) => (
              <div
                key={o.id}
                className="p-3 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col gap-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[var(--spa-text-primary)] select-text">
                      Order #{o.id}
                    </span>
                    <span className="text-[var(--spa-cyan)] select-text">
                      {o.buyerUsername || `Player #${o.buyerId}`}
                    </span>
                    <span className="px-1.5 py-0.5 bg-[var(--spa-emerald-dim)] border border-[var(--spa-emerald)] text-[10px] font-bold text-[var(--spa-emerald)] uppercase">
                      {o.status}
                    </span>
                  </div>
                  <span className="font-bold text-[var(--spa-amber-hot)] spa-tabular">
                    {formatSpaceBucks(o.totalCents)}
                  </span>
                </div>
                <div className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                  {new Date(o.createdAt).toLocaleString()}
                  {o.promoCodeSnapshot
                    ? ` · Promo ${o.promoCodeSnapshot} (-${formatSpaceBucks(o.discountCents)})`
                    : ''}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {o.items.map((it) => (
                    <span
                      key={it.id}
                      className="px-2 py-0.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] font-mono text-[10px] text-[var(--spa-text-primary)] spa-tabular"
                    >
                      {it.quantity}x {it.titleSnapshot} ({formatSpaceBucks(it.unitPriceCents)})
                    </span>
                  ))}
                </div>
              </div>
            ))}
            {pagedOrders.length === 0 && (
              <div className="text-xs font-mono text-[var(--spa-text-muted)] py-10 text-center border-2 border-dashed border-[var(--spa-border-dim)]">
                No storefront orders match current filters.
              </div>
            )}
          </div>

          {/* Pagination Footer */}
          <div className="shrink-0 px-4 py-2 border-t-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex items-center justify-between font-mono text-[11px] text-[var(--spa-text-secondary)] spa-tabular">
            <span>
              Showing {pagedOrders.length} of {filteredOrders.length} matching orders
            </span>
            <div className="flex items-center gap-1.5">
              <DeckIconButton
                type="button"
                size="sm"
                variant="secondary"
                disabled={clampedOrderPage <= 1}
                ariaLabel="Previous page"
                onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-3.5" />
              </DeckIconButton>
              <span className="px-2 font-bold text-[var(--spa-text-primary)]">
                PAGE {clampedOrderPage} / {totalOrderPages}
              </span>
              <DeckIconButton
                type="button"
                size="sm"
                variant="secondary"
                disabled={clampedOrderPage >= totalOrderPages}
                ariaLabel="Next page"
                onClick={() => setOrderPage((p) => Math.min(totalOrderPages, p + 1))}
              >
                <ChevronRight className="size-3.5" />
              </DeckIconButton>
            </div>
          </div>
        </div>
      )}

      {/* Tier 2 Listing Delete Confirmation */}
      <AdminConfirmDialog
        open={deleteListingTarget !== null}
        accent="danger"
        title="Delete Storefront Listing"
        description="Permanently remove this listing from the player Storefront. Existing player purchases and order audit rows remain intact."
        impactItems={
          deleteListingTarget
            ? [
                { label: 'Title', value: deleteListingTarget.title, tone: 'danger' },
                { label: 'SKU', value: deleteListingTarget.sku },
                { label: 'Price', value: formatSpaceBucks(deleteListingTarget.priceCents), tone: 'amber' },
                ...(deleteListingTarget.isFeatured
                  ? [{ label: 'Featured Pin', value: 'CURRENTLY FEATURED', tone: 'danger' as const }]
                  : []),
              ]
            : undefined
        }
        confirmLabel="Delete Listing"
        busy={saving}
        onCancel={() => setDeleteListingTarget(null)}
        onConfirm={() => void handleConfirmDeleteListing()}
      />
    </div>
  );
};
