// src/components/admin/panels/storefrontAdmin/storefrontAdminTypes.ts
export type AdminStoreSubTab = 'listings' | 'promos' | 'orders';

export interface ListingDraft {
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

export const EMPTY_LISTING_DRAFT: ListingDraft = {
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

export const ITEM_TYPE_SEGMENTS = [
  { value: 'pilot_pack', label: 'Pilot Card Pack' },
  { value: 'pilot', label: 'Individual Pilot' },
] as const;

export const ORDERS_PER_PAGE = 15;
