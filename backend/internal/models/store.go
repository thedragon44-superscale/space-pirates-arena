package models

import "time"

// WalletLedgerEntry mirrors public.player_wallet_ledger (Space Bucks, int64 cents, 1:1 with USD cents).
type WalletLedgerEntry struct {
	ID                int64     `json:"id"`
	PlayerID          int       `json:"playerId"`
	DeltaCents        int64     `json:"deltaCents"`
	BalanceAfterCents int64     `json:"balanceAfterCents"`
	Reason            string    `json:"reason"`
	ReferenceType     string    `json:"referenceType,omitempty"`
	ReferenceID       string    `json:"referenceId,omitempty"`
	ActorPlayerID     *int      `json:"actorPlayerId,omitempty"`
	ActorUsername     string    `json:"actorUsername,omitempty"`
	Note              string    `json:"note,omitempty"`
	CreatedAt         time.Time `json:"createdAt"`
}

// WalletSummary is returned by GET /api/wallet/me.
type WalletSummary struct {
	PlayerID      int                 `json:"playerId"`
	BalanceCents  int64               `json:"balanceCents"`
	StripeEnabled bool                `json:"stripeEnabled"`
	Ledger        []WalletLedgerEntry `json:"ledger"`
}

// SuperAdminWalletAdjustRequest lets super_admin mint, grant, or debit Space Bucks with an audit trail.
type SuperAdminWalletAdjustRequest struct {
	PlayerID   int    `json:"playerId"`
	DeltaCents int64  `json:"deltaCents"`
	Reason     string `json:"reason"`
	Note       string `json:"note"`
}

// SpaceBucksBundle mirrors public.space_bucks_bundles (super_admin regulated real-money -> Space Bucks bundles).
type SpaceBucksBundle struct {
	ID              int64     `json:"id"`
	Slug            string    `json:"slug"`
	DisplayName     string    `json:"displayName"`
	Description     string    `json:"description"`
	USDCents        int64     `json:"usdCents"`
	SpaceBucksCents int64     `json:"spaceBucksCents"`
	BonusCents      int64     `json:"bonusCents"`
	IsActive        bool      `json:"isActive"`
	SortOrder       int       `json:"sortOrder"`
	CreatedAt       time.Time `json:"createdAt"`
	UpdatedAt       time.Time `json:"updatedAt"`
}

// SpaceBucksTopupOrder mirrors public.space_bucks_topup_orders (Stripe PaymentIntent -> Space Bucks mint).
type SpaceBucksTopupOrder struct {
	ID                    int64      `json:"id"`
	PlayerID              int        `json:"playerId"`
	PlayerUsername        string     `json:"playerUsername,omitempty"`
	BundleID              *int64     `json:"bundleId,omitempty"`
	BundleSlugSnapshot    string     `json:"bundleSlugSnapshot"`
	BundleNameSnapshot    string     `json:"bundleNameSnapshot"`
	USDCents              int64      `json:"usdCents"`
	SpaceBucksCents       int64      `json:"spaceBucksCents"`
	StripePaymentIntentID string     `json:"stripePaymentIntentId"`
	Status                string     `json:"status"` // "pending_payment" | "minted" | "cancelled" | "refunded"
	CreatedAt             time.Time  `json:"createdAt"`
	MintedAt              *time.Time `json:"mintedAt,omitempty"`
}

// TopupStripeSessionRequest initiates a real-money Space Bucks bundle purchase via Stripe.
type TopupStripeSessionRequest struct {
	BundleSlug string `json:"bundleSlug"`
}

// TopupStripeSessionResponse returns the pending top-up order and Stripe PaymentIntent client secret.
type TopupStripeSessionResponse struct {
	TopupOrderID    int64  `json:"topupOrderId"`
	ClientSecret    string `json:"clientSecret"`
	USDCents        int64  `json:"usdCents"`
	SpaceBucksCents int64  `json:"spaceBucksCents"`
}

// StoreListing mirrors public.store_listings enriched with linked pilot/pack metadata.
type StoreListing struct {
	ID            int64            `json:"id"`
	SKU           string           `json:"sku"`
	ItemType      string           `json:"itemType"` // "pilot_pack" | "pilot"
	PackSlug      *string          `json:"packSlug,omitempty"`
	PilotID       *int             `json:"pilotId,omitempty"`
	Title         string           `json:"title"`
	Description   string           `json:"description"`
	Category      string           `json:"category"`
	PriceCents    int64            `json:"priceCents"` // Space Bucks cents (1:1 USD cents)
	ImageURL      string           `json:"imageUrl"`
	ThumbnailURL  string           `json:"thumbnailUrl,omitempty"`
	StockQuantity *int             `json:"stockQuantity,omitempty"` // nil = unlimited
	IsActive      bool             `json:"isActive"`
	IsFeatured    bool             `json:"isFeatured"`
	SortOrder     int              `json:"sortOrder"`
	CreatedAt     time.Time        `json:"createdAt"`
	UpdatedAt     time.Time        `json:"updatedAt"`
	PackConfig    *PilotPackConfig `json:"packConfig,omitempty"`
	Pilot         *PilotProfile    `json:"pilot,omitempty"`
	OwnedCount    int              `json:"ownedCount,omitempty"` // caller's owned copies/packs if authenticated
}

// StoreCatalogResponse enforces BUG-04 fix: cursor pagination + separate featured slot.
type StoreCatalogResponse struct {
	Items      []StoreListing `json:"items"`
	Featured   *StoreListing  `json:"featured,omitempty"`
	NextCursor *int64         `json:"nextCursor,omitempty"`
	HasMore    bool           `json:"hasMore"`
}

// AdminStoreListingUpsertRequest creates or updates a storefront listing.
type AdminStoreListingUpsertRequest struct {
	ID            int64   `json:"id,omitempty"`
	SKU           string  `json:"sku"`
	ItemType      string  `json:"itemType"` // "pilot_pack" | "pilot"
	PackSlug      *string `json:"packSlug,omitempty"`
	PilotID       *int    `json:"pilotId,omitempty"`
	Title         string  `json:"title"`
	Description   string  `json:"description"`
	Category      string  `json:"category"`
	PriceCents    int64   `json:"priceCents"`
	ImageURL      string  `json:"imageUrl"`
	ThumbnailURL  string  `json:"thumbnailUrl"`
	StockQuantity *int    `json:"stockQuantity,omitempty"`
	IsActive      bool    `json:"isActive"`
	IsFeatured    bool    `json:"isFeatured"`
	SortOrder     int     `json:"sortOrder"`
}

// StorePromoCode mirrors public.store_promo_codes.
type StorePromoCode struct {
	ID                int64      `json:"id"`
	Code              string     `json:"code"`
	DiscountPercent   int16      `json:"discountPercent"`
	IsActive          bool       `json:"isActive"`
	UsageCount        int        `json:"usageCount"`
	MaxUses           *int       `json:"maxUses,omitempty"`
	ExpiresAt         *time.Time `json:"expiresAt,omitempty"`
	CreatedByPlayerID *int       `json:"createdByPlayerId,omitempty"`
	CreatedAt         time.Time  `json:"createdAt"`
	UpdatedAt         time.Time  `json:"updatedAt"`
}

// StorePromoValidationResponse is returned by POST /api/store/promos/validate.
type StorePromoValidationResponse struct {
	Valid           bool   `json:"valid"`
	Code            string `json:"code,omitempty"`
	DiscountPercent int16  `json:"discountPercent,omitempty"`
	Message         string `json:"message,omitempty"`
}

// StoreCartItemInput represents an incoming cart line item (from sync, merge, or checkout).
type StoreCartItemInput struct {
	ListingID int64 `json:"listingId"`
	Quantity  int   `json:"quantity"`
}

// StoreCartItem is a persisted cart row hydrated with live StoreListing data.
type StoreCartItem struct {
	ID        int64        `json:"id"`
	ListingID int64        `json:"listingId"`
	Quantity  int          `json:"quantity"`
	UpdatedAt time.Time    `json:"updatedAt"`
	Listing   StoreListing `json:"listing"`
}

// StoreOrderItem mirrors public.store_order_items.
type StoreOrderItem struct {
	ID             int64      `json:"id"`
	OrderID        int64      `json:"orderId"`
	ListingID      *int64     `json:"listingId,omitempty"`
	SKUSnapshot    string     `json:"skuSnapshot"`
	TitleSnapshot  string     `json:"titleSnapshot"`
	ItemType       string     `json:"itemType"`
	PackSlug       *string    `json:"packSlug,omitempty"`
	PilotID        *int       `json:"pilotId,omitempty"`
	UnitPriceCents int64      `json:"unitPriceCents"`
	Quantity       int        `json:"quantity"`
	FulfilledAt    *time.Time `json:"fulfilledAt,omitempty"`
}

// StoreOrder mirrors public.store_orders (strictly Space Bucks purchases).
type StoreOrder struct {
	ID                int64            `json:"id"`
	BuyerID           int              `json:"buyerId"`
	BuyerUsername     string           `json:"buyerUsername,omitempty"`
	PaymentMethod     string           `json:"paymentMethod"` // "space_bucks"
	SubtotalCents     int64            `json:"subtotalCents"`
	DiscountCents     int64            `json:"discountCents"`
	TotalCents        int64            `json:"totalCents"`
	PromoCodeID       *int64           `json:"promoCodeId,omitempty"`
	PromoCodeSnapshot string           `json:"promoCodeSnapshot,omitempty"`
	Status            string           `json:"status"` // "fulfilled" | "cancelled" | "refunded"
	CreatedAt         time.Time        `json:"createdAt"`
	PaidAt            *time.Time       `json:"paidAt,omitempty"`
	FulfilledAt       *time.Time       `json:"fulfilledAt,omitempty"`
	Items             []StoreOrderItem `json:"items"`
}

// StoreCheckoutRequest is sent to POST /api/store/checkout (pays with Space Bucks).
type StoreCheckoutRequest struct {
	Items     []StoreCartItemInput `json:"items"`
	PromoCode string               `json:"promoCode,omitempty"`
}

// StoreCheckoutResponse returns the fulfilled Space Bucks order and updated balance.
type StoreCheckoutResponse struct {
	Order        StoreOrder `json:"order"`
	BalanceCents int64      `json:"balanceCents"`
}
