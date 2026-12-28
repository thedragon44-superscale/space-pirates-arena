// src/config/storeCartStore.ts
// Persistent Space Bucks Wallet & Storefront Cart Store (fixes BUG-09: safe localStorage parsing,
// guest-to-auth DB merge on login, debounced sync, and clean reset on logout).
import { create } from 'zustand';
import {
  type StoreCartItemInput,
  type StoreListing,
  type StoreOrder,
  type WalletLedgerEntry,
  checkoutStoreWithSpaceBucks,
  fetchMyWallet,
  fetchStoreCart,
  mergeStoreCart,
  syncStoreCart,
  validateStorePromo,
} from '../services/storeService';
import {
  type PlayerPilotInventory,
  fetchPlayerPilotInventory,
} from '../services/pilotFleetService';

const GUEST_CART_STORAGE_KEY = 'spa_guest_store_cart_v1';

/** Counts unopened packs strictly for enabled slugs present in packConfigs (avoids retired/disabled ghost pips). */
export function countEnabledUnopenedPacks(
  inv: Pick<PlayerPilotInventory, 'packs' | 'packConfigs'> | null | undefined
): number {
  if (!inv) return 0;
  const enabledSlugs = new Set(
    (inv.packConfigs ?? [])
      .filter((pc) => pc.isEnabled !== false)
      .map((pc) => pc.packSlug)
  );
  let total = 0;
  for (const [slug, count] of Object.entries(inv.packs ?? {})) {
    if (enabledSlugs.has(slug) && count > 0) {
      total += count;
    }
  }
  return total;
}

export interface LocalCartEntry {
  listingId: number;
  quantity: number;
  listing: StoreListing;
}

export interface AppliedPromo {
  code: string;
  discountPercent: number;
}

interface StoreCartState {
  // Wallet state
  balanceCents: number;
  stripeEnabled: boolean;
  walletLoaded: boolean;
  ledger: WalletLedgerEntry[];
  unopenedPacksCount: number;

  // Cart state
  authenticated: boolean;
  items: LocalCartEntry[];
  drawerOpen: boolean;
  walletModalOpen: boolean;
  appliedPromo: AppliedPromo | null;
  promoError: string | null;
  checkingOut: boolean;
  checkoutError: string | null;
  lastOrder: StoreOrder | null;

  // Actions
  setDrawerOpen: (open: boolean) => void;
  setWalletModalOpen: (open: boolean) => void;
  setBalanceCents: (cents: number) => void;
  setUnopenedPacksCount: (count: number) => void;
  refreshUnopenedPacks: () => Promise<void>;
  refreshWallet: () => Promise<void>;
  hydrateForPlayer: (initialBalanceCents?: number) => Promise<void>;
  resetOnLogout: () => void;

  addItem: (listing: StoreListing, quantity?: number) => void;
  buyNow: (listing: StoreListing) => void;
  setQuantity: (listingId: number, quantity: number) => void;
  removeItem: (listingId: number) => void;
  clearCart: () => void;

  applyPromo: (code: string) => Promise<boolean>;
  clearPromo: () => void;
  checkout: () => Promise<StoreOrder | null>;
}

let syncTimer: ReturnType<typeof setTimeout> | null = null;

function readGuestCartSafe(): StoreCartItemInput[] {
  try {
    const raw = localStorage.getItem(GUEST_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is StoreCartItemInput =>
          x &&
          typeof x.listingId === 'number' &&
          Number.isInteger(x.listingId) &&
          x.listingId > 0 &&
          typeof x.quantity === 'number' &&
          Number.isInteger(x.quantity) &&
          x.quantity >= 1 &&
          x.quantity <= 99
      )
      .map((x) => ({ listingId: x.listingId, quantity: x.quantity }));
  } catch {
    return [];
  }
}

function writeGuestCartSafe(items: LocalCartEntry[]): void {
  try {
    if (items.length === 0) {
      localStorage.removeItem(GUEST_CART_STORAGE_KEY);
      return;
    }
    const compact: StoreCartItemInput[] = items.map((it) => ({
      listingId: it.listingId,
      quantity: it.quantity,
    }));
    localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function scheduleServerCartSync(items: LocalCartEntry[], authenticated: boolean): void {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (!authenticated) {
    writeGuestCartSafe(items);
    return;
  }
  const payload: StoreCartItemInput[] = items.map((it) => ({
    listingId: it.listingId,
    quantity: it.quantity,
  }));
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void syncStoreCart(payload).catch(() => {
      // Non-fatal: checkout always validates authoritative items directly
    });
  }, 350);
}

export const useStoreCartStore = create<StoreCartState>((set, get) => ({
  balanceCents: 0,
  stripeEnabled: false,
  walletLoaded: false,
  ledger: [],
  unopenedPacksCount: 0,

  authenticated: false,
  items: [],
  drawerOpen: false,
  walletModalOpen: false,
  appliedPromo: null,
  promoError: null,
  checkingOut: false,
  checkoutError: null,
  lastOrder: null,

  setDrawerOpen: (open) =>
    set((state) => ({
      drawerOpen: open,
      checkoutError: open ? null : state.checkoutError,
      lastOrder: open ? state.lastOrder : null,
    })),
  setWalletModalOpen: (open) => set({ walletModalOpen: open }),
  setBalanceCents: (cents) => set({ balanceCents: Math.max(0, Math.trunc(cents)) }),
  setUnopenedPacksCount: (count) => set({ unopenedPacksCount: Math.max(0, Math.trunc(count)) }),

  refreshUnopenedPacks: async () => {
    try {
      const inv = await fetchPlayerPilotInventory();
      set({ unopenedPacksCount: countEnabledUnopenedPacks(inv) });
    } catch {
      // Non-fatal
    }
  },

  refreshWallet: async () => {
    try {
      const summary = await fetchMyWallet(30);
      set({
        balanceCents: summary.balanceCents,
        stripeEnabled: summary.stripeEnabled,
        ledger: summary.ledger ?? [],
        walletLoaded: true,
      });
    } catch {
      // Graceful fallback when migration 037 isn't applied yet
    }
  },

  hydrateForPlayer: async (initialBalanceCents?: number) => {
    if (typeof initialBalanceCents === 'number' && Number.isFinite(initialBalanceCents)) {
      set({ balanceCents: Math.max(0, Math.trunc(initialBalanceCents)) });
    }
    set({ authenticated: true, checkoutError: null });

    // 1. Hydrate wallet summary & unopened packs count in background
    void get().refreshWallet();
    void get().refreshUnopenedPacks();

    // 2. Merge any guest cart items into DB without clobbering existing DB cart (BUG-09)
    try {
      const guestItems = readGuestCartSafe();
      const serverCart =
        guestItems.length > 0 ? await mergeStoreCart(guestItems) : await fetchStoreCart();
      try {
        localStorage.removeItem(GUEST_CART_STORAGE_KEY);
      } catch {
        // ignore
      }
      set({
        items: serverCart.map((ci) => ({
          listingId: ci.listingId,
          quantity: ci.quantity,
          listing: ci.listing,
        })),
      });
    } catch {
      // Non-fatal
    }
  },

  resetOnLogout: () => {
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    try {
      localStorage.removeItem(GUEST_CART_STORAGE_KEY);
    } catch {
      // ignore
    }
    set({
      balanceCents: 0,
      stripeEnabled: false,
      walletLoaded: false,
      ledger: [],
      unopenedPacksCount: 0,
      authenticated: false,
      items: [],
      drawerOpen: false,
      walletModalOpen: false,
      appliedPromo: null,
      promoError: null,
      checkingOut: false,
      checkoutError: null,
      lastOrder: null,
    });
  },

  addItem: (listing, quantity = 1) => {
    const qty = Math.max(1, Math.min(99, Math.trunc(quantity)));
    const maxStock = listing.stockQuantity != null ? listing.stockQuantity : 99;
    if (maxStock <= 0) return;
    const cur = get().items;
    const idx = cur.findIndex((x) => x.listingId === listing.id);
    let next: LocalCartEntry[];
    if (idx >= 0) {
      const existing = cur[idx];
      const clamped = Math.min(99, maxStock, existing.quantity + qty);
      next = cur.map((x, i) => (i === idx ? { ...x, listing, quantity: Math.max(1, clamped) } : x));
    } else {
      const clamped = Math.max(1, Math.min(99, maxStock, qty));
      next = [...cur, { listingId: listing.id, quantity: clamped, listing }];
    }
    set({ items: next, checkoutError: null, lastOrder: null });
    scheduleServerCartSync(next, get().authenticated);
  },

  buyNow: (listing) => {
    get().addItem(listing, 1);
    set({ drawerOpen: true, checkoutError: null, lastOrder: null });
  },

  setQuantity: (listingId, quantity) => {
    const qty = Math.trunc(quantity);
    if (qty <= 0) {
      get().removeItem(listingId);
      return;
    }
    const next = get().items.map((x) => {
      if (x.listingId !== listingId) return x;
      const maxStock = x.listing.stockQuantity != null ? x.listing.stockQuantity : 99;
      return { ...x, quantity: Math.max(1, Math.min(99, maxStock, qty)) };
    });
    set({ items: next, checkoutError: null });
    scheduleServerCartSync(next, get().authenticated);
  },

  removeItem: (listingId) => {
    const next = get().items.filter((x) => x.listingId !== listingId);
    set({ items: next, checkoutError: null });
    scheduleServerCartSync(next, get().authenticated);
  },

  clearCart: () => {
    set({ items: [], appliedPromo: null, promoError: null, checkoutError: null });
    scheduleServerCartSync([], get().authenticated);
  },

  applyPromo: async (rawCode) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      set({ appliedPromo: null, promoError: null });
      return false;
    }
    try {
      const res = await validateStorePromo(code);
      if (!res.valid || !res.code || !res.discountPercent) {
        set({ appliedPromo: null, promoError: res.message || 'Invalid promo code.' });
        return false;
      }
      set({
        appliedPromo: { code: res.code, discountPercent: res.discountPercent },
        promoError: null,
      });
      return true;
    } catch (e) {
      set({
        appliedPromo: null,
        promoError: e instanceof Error ? e.message : 'Failed to validate promo code.',
      });
      return false;
    }
  },

  clearPromo: () => set({ appliedPromo: null, promoError: null }),

  checkout: async () => {
    const { items, appliedPromo, checkingOut } = get();
    if (checkingOut || items.length === 0) return null;
    set({ checkingOut: true, checkoutError: null });
    try {
      const res = await checkoutStoreWithSpaceBucks(
        items.map((x) => ({ listingId: x.listingId, quantity: x.quantity })),
        appliedPromo?.code
      );
      set({
        items: [],
        appliedPromo: null,
        promoError: null,
        balanceCents: res.balanceCents,
        lastOrder: res.order,
        checkingOut: false,
      });
      void get().refreshWallet();
      void get().refreshUnopenedPacks();
      return res.order;
    } catch (e) {
      set({
        checkingOut: false,
        checkoutError: e instanceof Error ? e.message : 'Checkout failed.',
      });
      return null;
    }
  },
}));
