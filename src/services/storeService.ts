// src/services/storeService.ts
// Space Bucks Wallet, Super-Admin Treasury, and Pilot & Card Pack Storefront API Client.
// All monetary values are strictly integer cents (100 cents = 1.00 Space Bucks = $1.00 USD).
import { getApiBaseUrl } from '../config';
import { getAuthHeaders } from './walletService';
import type { PilotProfile } from './pilotAdminService';
import type { PilotPackConfig } from './pilotFleetService';

export interface WalletLedgerEntry {
  id: number;
  playerId: number;
  deltaCents: number;
  balanceAfterCents: number;
  reason: string;
  referenceType?: string;
  referenceId?: string;
  actorPlayerId?: number | null;
  actorUsername?: string;
  note?: string;
  createdAt: string;
}

export interface WalletSummary {
  playerId: number;
  balanceCents: number;
  stripeEnabled: boolean;
  ledger: WalletLedgerEntry[];
}

export interface SpaceBucksBundle {
  id: number;
  slug: string;
  displayName: string;
  description: string;
  usdCents: number;
  spaceBucksCents: number;
  bonusCents: number;
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SpaceBucksTopupOrder {
  id: number;
  playerId: number;
  playerUsername?: string;
  bundleId?: number | null;
  bundleSlugSnapshot: string;
  bundleNameSnapshot: string;
  usdCents: number;
  spaceBucksCents: number;
  stripePaymentIntentId: string;
  status: 'pending_payment' | 'minted' | 'cancelled' | 'refunded';
  createdAt: string;
  mintedAt?: string | null;
}

export interface StoreListing {
  id: number;
  sku: string;
  itemType: 'pilot_pack' | 'pilot';
  packSlug?: string | null;
  pilotId?: number | null;
  title: string;
  description: string;
  category: string;
  priceCents: number;
  imageUrl: string;
  thumbnailUrl?: string;
  stockQuantity?: number | null;
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  packConfig?: PilotPackConfig | null;
  pilot?: PilotProfile | null;
  ownedCount?: number;
}

export interface StoreCatalogResponse {
  items: StoreListing[];
  featured?: StoreListing | null;
  nextCursor?: number | null;
  hasMore: boolean;
}

export interface StorePromoCode {
  id: number;
  code: string;
  discountPercent: number;
  isActive: boolean;
  usageCount: number;
  maxUses?: number | null;
  expiresAt?: string | null;
  createdByPlayerId?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface StorePromoValidationResponse {
  valid: boolean;
  code?: string;
  discountPercent?: number;
  message?: string;
}

export interface StoreCartItemInput {
  listingId: number;
  quantity: number;
}

export interface StoreCartItem {
  id: number;
  listingId: number;
  quantity: number;
  updatedAt: string;
  listing: StoreListing;
}

export interface StoreOrderItem {
  id: number;
  orderId: number;
  listingId?: number | null;
  skuSnapshot: string;
  titleSnapshot: string;
  itemType: 'pilot_pack' | 'pilot';
  packSlug?: string | null;
  pilotId?: number | null;
  unitPriceCents: number;
  quantity: number;
  fulfilledAt?: string | null;
}

export interface StoreOrder {
  id: number;
  buyerId: number;
  buyerUsername?: string;
  paymentMethod: 'space_bucks';
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  promoCodeId?: number | null;
  promoCodeSnapshot?: string;
  status: 'fulfilled' | 'cancelled' | 'refunded';
  createdAt: string;
  paidAt?: string | null;
  fulfilledAt?: string | null;
  items: StoreOrderItem[];
}

export interface StoreCheckoutResponse {
  order: StoreOrder;
  balanceCents: number;
}

export interface AdminStoreListingUpsertPayload {
  id?: number;
  sku: string;
  itemType: 'pilot_pack' | 'pilot';
  packSlug?: string | null;
  pilotId?: number | null;
  title: string;
  description: string;
  category: string;
  priceCents: number;
  imageUrl: string;
  thumbnailUrl?: string;
  stockQuantity?: number | null;
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
}

export function formatSpaceBucks(cents: number | undefined | null): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents as number) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}${whole.toLocaleString()}.${rem.toString().padStart(2, '0')} SB`;
}

export function formatUsdCents(cents: number | undefined | null): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents as number) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}$${whole.toLocaleString()}.${rem.toString().padStart(2, '0')}`;
}

export function computeClientTotals(
  items: Array<{ priceCents: number; quantity: number }>,
  discountPercent = 0
): { subtotalCents: number; discountCents: number; totalCents: number } {
  const subtotalCents = items.reduce(
    (sum, it) => sum + Math.max(0, Math.trunc(it.priceCents)) * Math.max(0, Math.trunc(it.quantity)),
    0
  );
  const pct = Math.max(0, Math.min(100, Math.trunc(discountPercent)));
  const discountCents =
    pct >= 100 ? subtotalCents : Math.floor((subtotalCents * pct + 50) / 100);
  return {
    subtotalCents,
    discountCents,
    totalCents: Math.max(0, subtotalCents - discountCents),
  };
}

async function readErrMessage(res: Response, fallback: string): Promise<string> {
  const txt = (await res.text()).trim();
  return txt || `${fallback} (HTTP ${res.status})`;
}

// --- Space Bucks Wallet ---

export async function fetchMyWallet(limit = 30): Promise<WalletSummary> {
  const res = await fetch(`${getApiBaseUrl()}/api/wallet/me?limit=${limit}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to fetch wallet'));
  return res.json();
}

export async function fetchSpaceBucksBundles(): Promise<{
  bundles: SpaceBucksBundle[];
  stripeEnabled: boolean;
  publishableKey?: string;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/wallet/bundles`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to fetch Space Bucks bundles'));
  return res.json();
}

export async function fetchMyTopupOrders(limit = 20): Promise<SpaceBucksTopupOrder[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/wallet/topups?limit=${limit}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to fetch top-up orders'));
  const data = await res.json();
  return Array.isArray(data?.orders) ? data.orders : [];
}

export async function createSpaceBucksStripeSession(bundleSlug: string): Promise<{
  topupOrderId: number;
  clientSecret: string;
  usdCents: number;
  spaceBucksCents: number;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/wallet/topup/stripe-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ bundleSlug }),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to initiate Space Bucks top-up'));
  return res.json();
}

// --- Storefront Catalog, Cart, Promos & Checkout ---

export async function fetchStoreCatalog(
  params: {
    itemType?: 'all' | 'pilot_pack' | 'pilot';
    category?: string;
    search?: string;
    cursor?: number | null;
    limit?: number;
  } = {},
  signal?: AbortSignal
): Promise<StoreCatalogResponse> {
  const q = new URLSearchParams();
  if (params.itemType && params.itemType !== 'all') q.set('itemType', params.itemType);
  if (params.category && params.category !== 'all') q.set('category', params.category);
  if (params.search && params.search.trim()) q.set('search', params.search.trim());
  if (params.cursor && params.cursor > 0) q.set('cursor', String(params.cursor));
  if (params.limit && params.limit > 0) q.set('limit', String(params.limit));

  const qs = q.toString();
  const res = await fetch(`${getApiBaseUrl()}/api/store/listings${qs ? `?${qs}` : ''}`, {
    headers: getAuthHeaders(),
    signal,
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to load storefront catalog'));
  return res.json();
}

export async function fetchStoreCart(): Promise<StoreCartItem[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/store/cart`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to load cart'));
  const data = await res.json();
  return Array.isArray(data?.items) ? data.items : [];
}

export async function syncStoreCart(items: StoreCartItemInput[]): Promise<StoreCartItem[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/store/cart/sync`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to sync cart'));
  const data = await res.json();
  return Array.isArray(data?.items) ? data.items : [];
}

export async function mergeStoreCart(items: StoreCartItemInput[]): Promise<StoreCartItem[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/store/cart/merge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to merge cart'));
  const data = await res.json();
  return Array.isArray(data?.items) ? data.items : [];
}

export async function validateStorePromo(code: string): Promise<StorePromoValidationResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/store/promos/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ code }),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to validate promo code'));
  return res.json();
}

export async function checkoutStoreWithSpaceBucks(
  items: StoreCartItemInput[],
  promoCode?: string
): Promise<StoreCheckoutResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/store/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ items, promoCode: promoCode?.trim() || undefined }),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Checkout failed'));
  return res.json();
}

export async function fetchMyStoreOrders(limit = 30): Promise<StoreOrder[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/store/orders?limit=${limit}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to load orders'));
  const data = await res.json();
  return Array.isArray(data?.orders) ? data.orders : [];
}

// --- Super-Admin Space Bucks Treasury ---

export async function superAdminAdjustSpaceBucks(payload: {
  playerId: number;
  deltaCents: number;
  reason?: string;
  note?: string;
}): Promise<{ success: boolean; playerId: number; balanceCents: number; entry: WalletLedgerEntry }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/wallet/adjust`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to adjust Space Bucks'));
  return res.json();
}

export async function superAdminFetchPlayerWallet(
  playerId: number,
  limit = 30
): Promise<WalletSummary> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/wallet/player?playerId=${playerId}&limit=${limit}`,
    { headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to load player wallet'));
  return res.json();
}

export async function superAdminListSpaceBucksBundles(): Promise<{
  bundles: SpaceBucksBundle[];
  stripeEnabled: boolean;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/wallet/bundles`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to load bundles'));
  return res.json();
}

export async function superAdminUpsertSpaceBucksBundle(
  bundle: Partial<SpaceBucksBundle> & {
    slug: string;
    displayName: string;
    usdCents: number;
    spaceBucksCents: number;
  }
): Promise<SpaceBucksBundle> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/wallet/bundles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(bundle),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to save bundle'));
  return res.json();
}

export async function superAdminDeleteSpaceBucksBundle(slug: string): Promise<void> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/wallet/bundles?slug=${encodeURIComponent(slug)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to delete bundle'));
}

// --- Admin Storefront CRUD (house_admin / super_admin) ---

export async function adminListStoreListings(): Promise<StoreListing[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/store/listings`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to load store listings'));
  const data = await res.json();
  return Array.isArray(data?.listings) ? data.listings : [];
}

export async function adminUpsertStoreListing(
  payload: AdminStoreListingUpsertPayload
): Promise<StoreListing> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/store/listings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to save store listing'));
  return res.json();
}

export async function adminDeleteStoreListing(id: number): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/store/listings?id=${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to delete store listing'));
}

export async function adminSetFeaturedStoreListing(listingId: number): Promise<StoreListing> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/store/listings/featured`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ listingId }),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to set featured listing'));
  return res.json();
}

export async function adminListStorePromos(): Promise<StorePromoCode[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/store/promos`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to load promo codes'));
  const data = await res.json();
  return Array.isArray(data?.promos) ? data.promos : [];
}

export async function adminUpsertStorePromo(payload: {
  code: string;
  discountPercent: number;
  isActive: boolean;
  maxUses?: number | null;
  expiresAt?: string | null;
}): Promise<StorePromoCode> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/store/promos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to save promo code'));
  return res.json();
}

export async function adminDeleteStorePromo(id: number): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/store/promos?id=${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to delete promo code'));
}

export async function adminListStoreOrders(status = 'all', limit = 50): Promise<StoreOrder[]> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/store/orders?status=${encodeURIComponent(status)}&limit=${limit}`,
    { headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readErrMessage(res, 'Failed to load store orders'));
  const data = await res.json();
  return Array.isArray(data?.orders) ? data.orders : [];
}
