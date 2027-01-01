package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"space-pirates-arena-server/internal/models"
	"github.com/lib/pq"
)

// ============================================================================
// Persistent Cart (Sync & Guest-to-Auth Merge — Fixes BUG-09)
// ============================================================================

func GetPlayerStoreCart(playerID int) ([]models.StoreCartItem, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	rows, err := Conn.Query(`
		SELECT c.id, c.listing_id, c.quantity, c.updated_at,
		       l.id, l.sku, l.item_type, l.pack_slug, l.pilot_id, l.title, l.description,
		       l.category, l.price_cents, l.image_url, l.thumbnail_url, l.stock_quantity,
		       l.is_active, l.is_featured, l.sort_order, l.created_at, l.updated_at
		  FROM public.store_cart_items c
		  JOIN public.store_listings l ON l.id = c.listing_id
		 WHERE c.player_id = $1
		   AND l.is_active = TRUE
		 ORDER BY c.id ASC
	`, playerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]models.StoreCartItem, 0)
	listings := make([]models.StoreListing, 0)
	for rows.Next() {
		var ci models.StoreCartItem
		var l models.StoreListing
		var packSlug sql.NullString
		var pilotID, stock sql.NullInt64
		if err := rows.Scan(
			&ci.ID, &ci.ListingID, &ci.Quantity, &ci.UpdatedAt,
			&l.ID, &l.SKU, &l.ItemType, &packSlug, &pilotID, &l.Title, &l.Description,
			&l.Category, &l.PriceCents, &l.ImageURL, &l.ThumbnailURL, &stock,
			&l.IsActive, &l.IsFeatured, &l.SortOrder, &l.CreatedAt, &l.UpdatedAt,
		); err != nil {
			return nil, err
		}
		if packSlug.Valid {
			v := packSlug.String
			l.PackSlug = &v
		}
		if pilotID.Valid {
			v := int(pilotID.Int64)
			l.PilotID = &v
		}
		if stock.Valid {
			v := int(stock.Int64)
			l.StockQuantity = &v
		}
		listings = append(listings, l)
		items = append(items, ci)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	_ = rows.Close()

	if err := enrichStoreListingsBatch(listings, playerID); err != nil {
		return nil, err
	}
	for i := range items {
		items[i].Listing = listings[i]
	}
	return items, nil
}

func SyncPlayerStoreCart(playerID int, rawItems []models.StoreCartItemInput) ([]models.StoreCartItem, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	var agg []models.StoreCartItemInput
	if len(rawItems) > 0 {
		var err error
		agg, err = AggregateCartInputs(rawItems)
		if err != nil {
			return nil, err
		}
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.Exec(`DELETE FROM public.store_cart_items WHERE player_id = $1`, playerID); err != nil {
		return nil, err
	}

	for _, it := range agg {
		if _, err := tx.Exec(`
			INSERT INTO public.store_cart_items (player_id, listing_id, quantity, updated_at)
			SELECT $1, id, $2, NOW()
			  FROM public.store_listings
			 WHERE id = $3 AND is_active = TRUE
		`, playerID, it.Quantity, it.ListingID); err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return GetPlayerStoreCart(playerID)
}

func MergePlayerStoreCart(playerID int, guestItems []models.StoreCartItemInput) ([]models.StoreCartItem, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if len(guestItems) == 0 {
		return GetPlayerStoreCart(playerID)
	}
	agg, err := AggregateCartInputs(guestItems)
	if err != nil {
		return nil, err
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	for _, it := range agg {
		if _, err := tx.Exec(`
			INSERT INTO public.store_cart_items (player_id, listing_id, quantity, updated_at)
			SELECT $1, id, $2, NOW()
			  FROM public.store_listings
			 WHERE id = $3 AND is_active = TRUE
			ON CONFLICT (player_id, listing_id) DO UPDATE SET
				quantity   = LEAST(99, public.store_cart_items.quantity + EXCLUDED.quantity),
				updated_at = NOW()
		`, playerID, it.Quantity, it.ListingID); err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return GetPlayerStoreCart(playerID)
}

// ============================================================================
// Transactional Space Bucks Checkout & Immediate Digital Fulfillment
// ============================================================================

func CheckoutStoreWithSpaceBucksTx(playerID int, req models.StoreCheckoutRequest) (*models.StoreCheckoutResponse, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	agg, err := AggregateCartInputs(req.Items)
	if err != nil {
		return nil, err
	}

	listingIDs := make([]int64, len(agg))
	qtyByID := make(map[int64]int, len(agg))
	for i, it := range agg {
		listingIDs[i] = it.ListingID
		qtyByID[it.ListingID] = it.Quantity
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	// 1. Lock listings in ascending ID order to avoid deadlocks.
	rows, err := tx.Query(`
		SELECT `+storeListingSelectCols+`
		  FROM public.store_listings
		 WHERE id = ANY($1)
		 ORDER BY id ASC
		 FOR UPDATE
	`, pq.Array(listingIDs))
	if err != nil {
		return nil, err
	}
	lockedListings := make(map[int64]models.StoreListing, len(agg))
	orderedListings := make([]models.StoreListing, 0, len(agg))
	for rows.Next() {
		l, scanErr := scanStoreListingRow(rows)
		if scanErr != nil {
			_ = rows.Close()
			return nil, scanErr
		}
		lockedListings[l.ID] = l
		orderedListings = append(orderedListings, l)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, err
	}
	if err := rows.Close(); err != nil {
		return nil, err
	}

	if len(lockedListings) != len(agg) {
		return nil, ErrStoreListingNotFound
	}

	priceLines := make([]StorePriceLine, 0, len(orderedListings))
	for _, l := range orderedListings {
		qty := qtyByID[l.ID]
		if !l.IsActive {
			return nil, fmt.Errorf("listing %q is no longer available", l.Title)
		}
		if l.StockQuantity != nil && *l.StockQuantity < qty {
			return nil, fmt.Errorf("insufficient stock for %q (remaining: %d)", l.Title, *l.StockQuantity)
		}
		priceLines = append(priceLines, StorePriceLine{
			UnitPriceCents: l.PriceCents,
			Quantity:       qty,
		})
	}

	// 2. Lock and validate optional promo code (BUG-11 & SEC-05).
	var promo *models.StorePromoCode
	var discountPct int16
	promoCodeTrim := strings.ToUpper(strings.TrimSpace(req.PromoCode))
	if promoCodeTrim != "" {
		var p models.StorePromoCode
		var maxUses sql.NullInt64
		var expires sql.NullTime
		err := tx.QueryRow(`
			SELECT id, code, discount_percent, is_active, usage_count, max_uses, expires_at
			  FROM public.store_promo_codes
			 WHERE code = $1
			 FOR UPDATE
		`, promoCodeTrim).Scan(
			&p.ID, &p.Code, &p.DiscountPercent, &p.IsActive, &p.UsageCount, &maxUses, &expires,
		)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrInvalidPromoCode
		}
		if err != nil {
			return nil, err
		}
		if maxUses.Valid {
			v := int(maxUses.Int64)
			p.MaxUses = &v
		}
		if expires.Valid {
			t := expires.Time
			p.ExpiresAt = &t
		}
		if ok, msg := ValidatePromoRules(&p, time.Now().UTC()); !ok {
			return nil, errors.New(msg)
		}
		promo = &p
		discountPct = p.DiscountPercent
	}

	// 3. Server-authoritative integer-cent totals.
	subtotalCents, discountCents, totalCents, err := ComputeStoreTotals(priceLines, discountPct)
	if err != nil {
		return nil, err
	}

	// 4. Lock player Space Bucks balance and deduct atomically.
	var curBalance int64
	if err := tx.QueryRow(
		`SELECT COALESCE(balance_cents, 0) FROM public.players WHERE id = $1 FOR UPDATE`,
		playerID,
	).Scan(&curBalance); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrPlayerNotFound
		}
		return nil, err
	}
	if curBalance < totalCents {
		return nil, ErrInsufficientSpaceBucks
	}
	nextBalance := curBalance - totalCents

	if totalCents > 0 {
		if _, err := tx.Exec(
			`UPDATE public.players SET balance_cents = $1 WHERE id = $2`,
			nextBalance, playerID,
		); err != nil {
			return nil, err
		}
	}

	// 5. Decrement limited stock & increment promo usage atomically.
	for _, l := range orderedListings {
		if l.StockQuantity != nil {
			qty := qtyByID[l.ID]
			if _, err := tx.Exec(`
				UPDATE public.store_listings
				   SET stock_quantity = stock_quantity - $1, updated_at = NOW()
				 WHERE id = $2 AND stock_quantity >= $1
			`, qty, l.ID); err != nil {
				return nil, err
			}
		}
	}
	if promo != nil {
		if _, err := tx.Exec(`
			UPDATE public.store_promo_codes
			   SET usage_count = usage_count + 1, updated_at = NOW()
			 WHERE id = $1
		`, promo.ID); err != nil {
			return nil, err
		}
	}

	// 6. Create Order & immutable OrderItems snapshots.
	var promoIDArg any
	promoSnap := ""
	if promo != nil {
		promoIDArg = promo.ID
		promoSnap = promo.Code
	}

	var order models.StoreOrder
	var paidAt, fulfilledAt time.Time
	if err := tx.QueryRow(`
		INSERT INTO public.store_orders (
			buyer_id, payment_method, subtotal_cents, discount_cents, total_cents,
			promo_code_id, promo_code_snapshot, status, paid_at, fulfilled_at
		) VALUES ($1, 'space_bucks', $2, $3, $4, $5, $6, 'fulfilled', NOW(), NOW())
		RETURNING id, buyer_id, payment_method, subtotal_cents, discount_cents, total_cents,
		          promo_code_snapshot, status, created_at, paid_at, fulfilled_at
	`, playerID, subtotalCents, discountCents, totalCents, promoIDArg, promoSnap).Scan(
		&order.ID, &order.BuyerID, &order.PaymentMethod,
		&order.SubtotalCents, &order.DiscountCents, &order.TotalCents,
		&order.PromoCodeSnapshot, &order.Status, &order.CreatedAt, &paidAt, &fulfilledAt,
	); err != nil {
		return nil, err
	}
	order.PaidAt = &paidAt
	order.FulfilledAt = &fulfilledAt
	if promo != nil {
		idCopy := promo.ID
		order.PromoCodeID = &idCopy
	}

	// Record Space Bucks debit in ledger (even 0-cent 100%-promo orders skip zero debit or log cleanly).
	if totalCents > 0 {
		if _, err := tx.Exec(`
			INSERT INTO public.player_wallet_ledger (
				player_id, delta_cents, balance_after_cents,
				reason, reference_type, reference_id, note
			) VALUES ($1, $2, $3, 'store_purchase', 'store_order', $4, $5)
		`, playerID, -totalCents, nextBalance, fmt.Sprintf("%d", order.ID),
			fmt.Sprintf("Storefront order #%d (%d item type(s))", order.ID, len(orderedListings))); err != nil {
			return nil, err
		}
	}

	// 7. Insert OrderItems & immediately fulfill digital Pilots / Card Packs inside the same TX.
	packGrants := make(map[string]int)
	order.Items = make([]models.StoreOrderItem, 0, len(orderedListings))
	for _, l := range orderedListings {
		qty := qtyByID[l.ID]
		var packArg any
		var pilotArg any
		if l.PackSlug != nil {
			packArg = *l.PackSlug
		}
		if l.PilotID != nil {
			pilotArg = *l.PilotID
		}

		var oi models.StoreOrderItem
		var itemFulfilled time.Time
		if err := tx.QueryRow(`
			INSERT INTO public.store_order_items (
				order_id, listing_id, sku_snapshot, title_snapshot, item_type,
				pack_slug, pilot_id, unit_price_cents, quantity, fulfilled_at
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
			RETURNING id, order_id, sku_snapshot, title_snapshot, item_type,
			          unit_price_cents, quantity, fulfilled_at
		`, order.ID, l.ID, l.SKU, l.Title, l.ItemType,
			packArg, pilotArg, l.PriceCents, qty).Scan(
			&oi.ID, &oi.OrderID, &oi.SKUSnapshot, &oi.TitleSnapshot, &oi.ItemType,
			&oi.UnitPriceCents, &oi.Quantity, &itemFulfilled,
		); err != nil {
			return nil, err
		}
		lidCopy := l.ID
		oi.ListingID = &lidCopy
		oi.PackSlug = l.PackSlug
		oi.PilotID = l.PilotID
		oi.FulfilledAt = &itemFulfilled
		order.Items = append(order.Items, oi)

		if l.ItemType == "pilot_pack" && l.PackSlug != nil {
			packGrants[*l.PackSlug] += qty
		} else if l.ItemType == "pilot" && l.PilotID != nil {
			if _, err := tx.Exec(`
				INSERT INTO public.spa_player_pilots (player_id, pilot_id, owned_count, updated_at)
				VALUES ($1, $2, $3, NOW())
				ON CONFLICT (player_id, pilot_id) DO UPDATE SET
					owned_count = public.spa_player_pilots.owned_count + EXCLUDED.owned_count,
					updated_at  = NOW()
			`, playerID, *l.PilotID, qty); err != nil {
				return nil, fmt.Errorf("grant purchased pilot #%d: %w", *l.PilotID, err)
			}
		}
	}

	if len(packGrants) > 0 {
		curRes, packs, err := ensurePlayerCraftingRowTx(tx, playerID)
		if err != nil {
			return nil, err
		}
		for slug, qty := range packGrants {
			packs[slug] += qty
		}
		packsJSON, _ := json.Marshal(packs)
		if _, err := tx.Exec(`
			UPDATE public.spa_player_crafting_resources
			   SET tier1_qty = $1, tier2_qty = $2, tier3_qty = $3,
			       packs_json = $4::jsonb, updated_at = NOW()
			 WHERE player_id = $5
		`, curRes.Tier1, curRes.Tier2, curRes.Tier3, string(packsJSON), playerID); err != nil {
			return nil, fmt.Errorf("grant purchased pilot packs: %w", err)
		}
	}

	// 8. Clear purchased listings from persistent cart.
	if _, err := tx.Exec(`
		DELETE FROM public.store_cart_items
		 WHERE player_id = $1 AND listing_id = ANY($2)
	`, playerID, pq.Array(listingIDs)); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}

	return &models.StoreCheckoutResponse{
		Order:        order,
		BalanceCents: nextBalance,
	}, nil
}

// ============================================================================
// Order History & RBAC-Enforced Lookups (SEC-03)
// ============================================================================

func loadOrderItemsBatch(orders []models.StoreOrder) error {
	if len(orders) == 0 || Conn == nil {
		return nil
	}
	ids := make([]int64, len(orders))
	idxByID := make(map[int64]int, len(orders))
	for i := range orders {
		ids[i] = orders[i].ID
		idxByID[orders[i].ID] = i
		orders[i].Items = make([]models.StoreOrderItem, 0)
	}

	rows, err := Conn.Query(`
		SELECT id, order_id, listing_id, sku_snapshot, title_snapshot, item_type,
		       pack_slug, pilot_id, unit_price_cents, quantity, fulfilled_at
		  FROM public.store_order_items
		 WHERE order_id = ANY($1)
		 ORDER BY id ASC
	`, pq.Array(ids))
	if err != nil {
		return err
	}
	defer rows.Close()

	for rows.Next() {
		var oi models.StoreOrderItem
		var lid sql.NullInt64
		var packSlug sql.NullString
		var pilotID sql.NullInt64
		var fulfilled sql.NullTime
		if err := rows.Scan(
			&oi.ID, &oi.OrderID, &lid, &oi.SKUSnapshot, &oi.TitleSnapshot, &oi.ItemType,
			&packSlug, &pilotID, &oi.UnitPriceCents, &oi.Quantity, &fulfilled,
		); err != nil {
			return err
		}
		if lid.Valid {
			v := lid.Int64
			oi.ListingID = &v
		}
		if packSlug.Valid {
			v := packSlug.String
			oi.PackSlug = &v
		}
		if pilotID.Valid {
			v := int(pilotID.Int64)
			oi.PilotID = &v
		}
		if fulfilled.Valid {
			t := fulfilled.Time
			oi.FulfilledAt = &t
		}
		if idx, ok := idxByID[oi.OrderID]; ok {
			orders[idx].Items = append(orders[idx].Items, oi)
		}
	}
	return rows.Err()
}

func scanStoreOrderRows(rows *sql.Rows) ([]models.StoreOrder, error) {
	out := make([]models.StoreOrder, 0)
	for rows.Next() {
		var o models.StoreOrder
		var promoID sql.NullInt64
		var paidAt, fulfilledAt sql.NullTime
		if err := rows.Scan(
			&o.ID, &o.BuyerID, &o.BuyerUsername, &o.PaymentMethod,
			&o.SubtotalCents, &o.DiscountCents, &o.TotalCents,
			&promoID, &o.PromoCodeSnapshot, &o.Status, &o.CreatedAt, &paidAt, &fulfilledAt,
		); err != nil {
			_ = rows.Close()
			return nil, err
		}
		if promoID.Valid {
			v := promoID.Int64
			o.PromoCodeID = &v
		}
		if paidAt.Valid {
			t := paidAt.Time
			o.PaidAt = &t
		}
		if fulfilledAt.Valid {
			t := fulfilledAt.Time
			o.FulfilledAt = &t
		}
		out = append(out, o)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, err
	}
	// Release the primary query connection before issuing the batched order-items query.
	_ = rows.Close()

	if err := loadOrderItemsBatch(out); err != nil {
		return nil, err
	}
	return out, nil
}

func ListPlayerStoreOrders(buyerID int, limit int) ([]models.StoreOrder, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	rows, err := Conn.Query(`
		SELECT o.id, o.buyer_id, COALESCE(p.username, ''), o.payment_method,
		       o.subtotal_cents, o.discount_cents, o.total_cents,
		       o.promo_code_id, o.promo_code_snapshot, o.status,
		       o.created_at, o.paid_at, o.fulfilled_at
		  FROM public.store_orders o
		  LEFT JOIN public.players p ON p.id = o.buyer_id
		 WHERE o.buyer_id = $1
		 ORDER BY o.id DESC
		 LIMIT $2
	`, buyerID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanStoreOrderRows(rows)
}

func ListAllStoreOrdersAdmin(statusFilter string, limit int) ([]models.StoreOrder, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	statusFilter = strings.TrimSpace(statusFilter)
	var (
		rows *sql.Rows
		err  error
	)
	if statusFilter != "" && !strings.EqualFold(statusFilter, "all") {
		rows, err = Conn.Query(`
			SELECT o.id, o.buyer_id, COALESCE(p.username, ''), o.payment_method,
			       o.subtotal_cents, o.discount_cents, o.total_cents,
			       o.promo_code_id, o.promo_code_snapshot, o.status,
			       o.created_at, o.paid_at, o.fulfilled_at
			  FROM public.store_orders o
			  LEFT JOIN public.players p ON p.id = o.buyer_id
			 WHERE o.status = $1
			 ORDER BY o.id DESC
			 LIMIT $2
		`, statusFilter, limit)
	} else {
		rows, err = Conn.Query(`
			SELECT o.id, o.buyer_id, COALESCE(p.username, ''), o.payment_method,
			       o.subtotal_cents, o.discount_cents, o.total_cents,
			       o.promo_code_id, o.promo_code_snapshot, o.status,
			       o.created_at, o.paid_at, o.fulfilled_at
			  FROM public.store_orders o
			  LEFT JOIN public.players p ON p.id = o.buyer_id
			 ORDER BY o.id DESC
			 LIMIT $1
		`, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanStoreOrderRows(rows)
}

// GetStoreOrderByID enforces SEC-03 ownership checks (requester must be buyer or admin).
func GetStoreOrderByID(orderID int64, requesterID int, isAdmin bool) (*models.StoreOrder, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	rows, err := Conn.Query(`
		SELECT o.id, o.buyer_id, COALESCE(p.username, ''), o.payment_method,
		       o.subtotal_cents, o.discount_cents, o.total_cents,
		       o.promo_code_id, o.promo_code_snapshot, o.status,
		       o.created_at, o.paid_at, o.fulfilled_at
		  FROM public.store_orders o
		  LEFT JOIN public.players p ON p.id = o.buyer_id
		 WHERE o.id = $1
	`, orderID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list, err := scanStoreOrderRows(rows)
	if err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return nil, ErrStoreOrderNotFound
	}
	if !isAdmin && list[0].BuyerID != requesterID {
		return nil, ErrStoreOrderForbidden
	}
	return &list[0], nil
}
