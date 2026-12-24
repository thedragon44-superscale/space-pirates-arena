package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"space-pirates-arena-server/internal/models"

	"github.com/lib/pq"
)

var (
	ErrInsufficientSpaceBucks = errors.New("insufficient Space Bucks balance")
	ErrStoreListingNotFound   = errors.New("store listing not found")
	ErrStoreOrderNotFound     = errors.New("store order not found")
	ErrStoreOrderForbidden    = errors.New("forbidden: you do not own this order")
	ErrBundleNotFound         = errors.New("Space Bucks bundle not found")
	ErrInvalidPromoCode       = errors.New("promo code is invalid, inactive, expired, or maxed out")
)

const (
	maxCartLineQty     = 99
	maxCheckoutLines   = 50
	minStripeUSDCents  = 50
	defaultCatalogPage = 20
	maxCatalogPage     = 60
)

// StorePriceLine represents a single validated line item for server-side cent pricing.
type StorePriceLine struct {
	UnitPriceCents int64
	Quantity       int
}

// ComputeStoreTotals calculates exact integer-cent subtotal, ROUND_HALF_UP discount,
// and final total (SEC-05 & BUG-06: strictly integer cents, zero floats, bounded qty & discount).
func ComputeStoreTotals(lines []StorePriceLine, discountPercent int16) (subtotalCents, discountCents, totalCents int64, err error) {
	if len(lines) == 0 {
		return 0, 0, 0, errors.New("cart cannot be empty")
	}
	if len(lines) > maxCheckoutLines {
		return 0, 0, 0, fmt.Errorf("too many distinct items in checkout (max %d)", maxCheckoutLines)
	}
	if discountPercent < 0 || discountPercent > 100 {
		return 0, 0, 0, fmt.Errorf("discount percent must be between 0 and 100")
	}

	for _, line := range lines {
		if line.Quantity < 1 || line.Quantity > maxCartLineQty {
			return 0, 0, 0, fmt.Errorf("item quantity must be between 1 and %d", maxCartLineQty)
		}
		if line.UnitPriceCents < 0 {
			return 0, 0, 0, errors.New("unit price cannot be negative")
		}
		qty64 := int64(line.Quantity)
		if line.UnitPriceCents > 0 && qty64 > (math.MaxInt64-subtotalCents)/line.UnitPriceCents {
			return 0, 0, 0, errors.New("checkout subtotal overflow")
		}
		subtotalCents += line.UnitPriceCents * qty64
	}

	if discountPercent > 0 && subtotalCents > 0 {
		pct := int64(discountPercent)
		if pct >= 100 {
			discountCents = subtotalCents
		} else if subtotalCents <= (math.MaxInt64-50)/pct {
			discountCents = (subtotalCents*pct + 50) / 100
		} else {
			// Safe fallback for arbitrarily huge values
			discountCents = (subtotalCents / 100) * pct
		}
		if discountCents > subtotalCents {
			discountCents = subtotalCents
		}
		if discountCents < 0 {
			discountCents = 0
		}
	}

	totalCents = subtotalCents - discountCents
	if totalCents < 0 {
		totalCents = 0
	}
	return subtotalCents, discountCents, totalCents, nil
}

// ValidatePromoRules checks promo status, expiry, and usage cap in pure Go (testable without DB).
func ValidatePromoRules(promo *models.StorePromoCode, now time.Time) (bool, string) {
	if promo == nil {
		return false, "Promo code not found."
	}
	if !promo.IsActive {
		return false, "Promo code is no longer active."
	}
	if promo.DiscountPercent <= 0 || promo.DiscountPercent > 100 {
		return false, "Promo code has an invalid discount value."
	}
	if promo.ExpiresAt != nil && now.After(*promo.ExpiresAt) {
		return false, "Promo code has expired."
	}
	if promo.MaxUses != nil && promo.UsageCount >= *promo.MaxUses {
		return false, "Promo code has reached its redemption limit."
	}
	return true, ""
}

// AggregateCartInputs merges duplicate listingId lines while validating each raw quantity >= 1.
func AggregateCartInputs(raw []models.StoreCartItemInput) ([]models.StoreCartItemInput, error) {
	if len(raw) == 0 {
		return nil, errors.New("items cannot be empty")
	}
	qtyByID := make(map[int64]int, len(raw))
	ids := make([]int64, 0, len(raw))
	for _, it := range raw {
		if it.ListingID <= 0 {
			return nil, errors.New("invalid listingId")
		}
		if it.Quantity < 1 || it.Quantity > maxCartLineQty {
			return nil, fmt.Errorf("quantity must be between 1 and %d", maxCartLineQty)
		}
		if _, exists := qtyByID[it.ListingID]; !exists {
			ids = append(ids, it.ListingID)
		}
		next := qtyByID[it.ListingID] + it.Quantity
		if next > maxCartLineQty {
			return nil, fmt.Errorf("combined quantity for listing %d exceeds max %d", it.ListingID, maxCartLineQty)
		}
		qtyByID[it.ListingID] = next
	}
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	out := make([]models.StoreCartItemInput, 0, len(ids))
	for _, id := range ids {
		out = append(out, models.StoreCartItemInput{ListingID: id, Quantity: qtyByID[id]})
	}
	return out, nil
}

// syncPilotPackStoreListingBestEffort keeps store_listings synchronized when an admin edits a pack in SPAPilotPacksEditor.
func syncPilotPackStoreListingBestEffort(cfg models.PilotPackConfig) {
	if Conn == nil || strings.TrimSpace(cfg.PackSlug) == "" {
		return
	}
	sku := "pack:" + cfg.PackSlug
	active := cfg.IsShopListed && cfg.IsEnabled
	_, _ = Conn.Exec(`
		INSERT INTO public.store_listings (
			sku, item_type, pack_slug, title, description, category, price_cents, is_active, updated_at
		) VALUES ($1, 'pilot_pack', $2, $3, $4, 'packs', $5, $6, NOW())
		ON CONFLICT (pack_slug) WHERE pack_slug IS NOT NULL DO UPDATE SET
			title       = EXCLUDED.title,
			description = EXCLUDED.description,
			price_cents = EXCLUDED.price_cents,
			is_active   = EXCLUDED.is_active,
			updated_at  = NOW()
	`, sku, cfg.PackSlug, cfg.DisplayName, cfg.Description, cfg.PriceCents, active)
}

// ============================================================================
// Space Bucks Wallet & Super-Admin Regulation
// ============================================================================

func GetPlayerWalletSummary(playerID int, limit int) (*models.WalletSummary, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if limit <= 0 || limit > 100 {
		limit = 30
	}

	var balance int64
	if err := Conn.QueryRow(
		`SELECT COALESCE(balance_cents, 0) FROM public.players WHERE id = $1`,
		playerID,
	).Scan(&balance); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrPlayerNotFound
		}
		return nil, err
	}

	rows, err := Conn.Query(`
		SELECT l.id, l.player_id, l.delta_cents, l.balance_after_cents,
		       l.reason, l.reference_type, l.reference_id,
		       l.actor_player_id, COALESCE(a.username, ''), l.note, l.created_at
		  FROM public.player_wallet_ledger l
		  LEFT JOIN public.players a ON a.id = l.actor_player_id
		 WHERE l.player_id = $1
		 ORDER BY l.id DESC
		 LIMIT $2
	`, playerID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	ledger := make([]models.WalletLedgerEntry, 0)
	for rows.Next() {
		var e models.WalletLedgerEntry
		var actorID sql.NullInt64
		if err := rows.Scan(
			&e.ID, &e.PlayerID, &e.DeltaCents, &e.BalanceAfterCents,
			&e.Reason, &e.ReferenceType, &e.ReferenceID,
			&actorID, &e.ActorUsername, &e.Note, &e.CreatedAt,
		); err != nil {
			return nil, err
		}
		if actorID.Valid {
			v := int(actorID.Int64)
			e.ActorPlayerID = &v
		}
		ledger = append(ledger, e)
	}
	return &models.WalletSummary{
		PlayerID:     playerID,
		BalanceCents: balance,
		Ledger:       ledger,
	}, nil
}

// SuperAdminAdjustSpaceBucksTx mints, grants, or debits Space Bucks with row locking and immutable ledger logging.
func SuperAdminAdjustSpaceBucksTx(
	targetPlayerID int,
	deltaCents int64,
	reason string,
	note string,
	actorPlayerID int,
) (int64, *models.WalletLedgerEntry, error) {
	if Conn == nil {
		return 0, nil, errors.New("database connection not initialized")
	}
	if targetPlayerID <= 0 {
		return 0, nil, ErrPlayerNotFound
	}
	if deltaCents == 0 {
		return 0, nil, errors.New("deltaCents must be non-zero")
	}
	reason = strings.TrimSpace(reason)
	if reason == "" {
		if deltaCents > 0 {
			reason = "super_admin_mint"
		} else {
			reason = "super_admin_debit"
		}
	}
	if len(reason) > 64 {
		reason = reason[:64]
	}
	note = strings.TrimSpace(note)

	tx, err := Conn.Begin()
	if err != nil {
		return 0, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var currentBalance int64
	if err := tx.QueryRow(
		`SELECT COALESCE(balance_cents, 0) FROM public.players WHERE id = $1 FOR UPDATE`,
		targetPlayerID,
	).Scan(&currentBalance); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return 0, nil, ErrPlayerNotFound
		}
		return 0, nil, err
	}

	if deltaCents > 0 && currentBalance > math.MaxInt64-deltaCents {
		return 0, nil, errors.New("Space Bucks balance overflow")
	}
	nextBalance := currentBalance + deltaCents
	if nextBalance < 0 {
		return 0, nil, fmt.Errorf("debit of %d cents exceeds current balance (%d cents)", -deltaCents, currentBalance)
	}

	if _, err := tx.Exec(
		`UPDATE public.players SET balance_cents = $1 WHERE id = $2`,
		nextBalance, targetPlayerID,
	); err != nil {
		return 0, nil, err
	}

	var entry models.WalletLedgerEntry
	var actorArg any
	if actorPlayerID > 0 {
		actorArg = actorPlayerID
	}
	if err := tx.QueryRow(`
		INSERT INTO public.player_wallet_ledger (
			player_id, delta_cents, balance_after_cents,
			reason, reference_type, reference_id, actor_player_id, note
		) VALUES ($1, $2, $3, $4, 'super_admin', '', $5, $6)
		RETURNING id, player_id, delta_cents, balance_after_cents,
		          reason, reference_type, reference_id, note, created_at
	`, targetPlayerID, deltaCents, nextBalance, reason, actorArg, note).Scan(
		&entry.ID, &entry.PlayerID, &entry.DeltaCents, &entry.BalanceAfterCents,
		&entry.Reason, &entry.ReferenceType, &entry.ReferenceID, &entry.Note, &entry.CreatedAt,
	); err != nil {
		return 0, nil, err
	}
	if actorPlayerID > 0 {
		v := actorPlayerID
		entry.ActorPlayerID = &v
	}

	if err := tx.Commit(); err != nil {
		return 0, nil, err
	}
	return nextBalance, &entry, nil
}

// ============================================================================
// Space Bucks Top-Up Bundles & Stripe Webhook Minting
// ============================================================================

func ListSpaceBucksBundles(includeInactive bool) ([]models.SpaceBucksBundle, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	q := `
		SELECT id, slug, display_name, description, usd_cents, space_bucks_cents,
		       bonus_cents, is_active, sort_order, created_at, updated_at
		  FROM public.space_bucks_bundles
	`
	if !includeInactive {
		q += ` WHERE is_active = TRUE`
	}
	q += ` ORDER BY sort_order ASC, usd_cents ASC, id ASC`

	rows, err := Conn.Query(q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.SpaceBucksBundle, 0)
	for rows.Next() {
		var b models.SpaceBucksBundle
		if err := rows.Scan(
			&b.ID, &b.Slug, &b.DisplayName, &b.Description, &b.USDCents,
			&b.SpaceBucksCents, &b.BonusCents, &b.IsActive, &b.SortOrder,
			&b.CreatedAt, &b.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, nil
}

func GetSpaceBucksBundleBySlug(slug string) (*models.SpaceBucksBundle, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	slug = strings.TrimSpace(slug)
	var b models.SpaceBucksBundle
	err := Conn.QueryRow(`
		SELECT id, slug, display_name, description, usd_cents, space_bucks_cents,
		       bonus_cents, is_active, sort_order, created_at, updated_at
		  FROM public.space_bucks_bundles
		 WHERE slug = $1
	`, slug).Scan(
		&b.ID, &b.Slug, &b.DisplayName, &b.Description, &b.USDCents,
		&b.SpaceBucksCents, &b.BonusCents, &b.IsActive, &b.SortOrder,
		&b.CreatedAt, &b.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrBundleNotFound
	}
	if err != nil {
		return nil, err
	}
	return &b, nil
}

func UpsertSpaceBucksBundle(b models.SpaceBucksBundle) (*models.SpaceBucksBundle, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	b.Slug = strings.ToLower(strings.TrimSpace(b.Slug))
	b.DisplayName = strings.TrimSpace(b.DisplayName)
	b.Description = strings.TrimSpace(b.Description)
	if b.Slug == "" || len(b.Slug) > 64 {
		return nil, errors.New("bundle slug must be 1..64 characters")
	}
	if b.DisplayName == "" || len(b.DisplayName) > 120 {
		return nil, errors.New("bundle displayName must be 1..120 characters")
	}
	if b.USDCents < minStripeUSDCents {
		return nil, fmt.Errorf("usdCents must be >= %d ($0.50 Stripe minimum)", minStripeUSDCents)
	}
	if b.SpaceBucksCents <= 0 {
		// Default strictly 1:1 with USD cents
		b.SpaceBucksCents = b.USDCents
	}
	if b.SpaceBucksCents < minStripeUSDCents {
		return nil, fmt.Errorf("spaceBucksCents must be >= %d", minStripeUSDCents)
	}
	if b.BonusCents < 0 {
		return nil, errors.New("bonusCents cannot be negative")
	}

	var saved models.SpaceBucksBundle
	err := Conn.QueryRow(`
		INSERT INTO public.space_bucks_bundles (
			slug, display_name, description, usd_cents, space_bucks_cents,
			bonus_cents, is_active, sort_order, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
		ON CONFLICT (slug) DO UPDATE SET
			display_name      = EXCLUDED.display_name,
			description       = EXCLUDED.description,
			usd_cents         = EXCLUDED.usd_cents,
			space_bucks_cents = EXCLUDED.space_bucks_cents,
			bonus_cents       = EXCLUDED.bonus_cents,
			is_active         = EXCLUDED.is_active,
			sort_order        = EXCLUDED.sort_order,
			updated_at        = NOW()
		RETURNING id, slug, display_name, description, usd_cents, space_bucks_cents,
		          bonus_cents, is_active, sort_order, created_at, updated_at
	`, b.Slug, b.DisplayName, b.Description, b.USDCents, b.SpaceBucksCents,
		b.BonusCents, b.IsActive, b.SortOrder).Scan(
		&saved.ID, &saved.Slug, &saved.DisplayName, &saved.Description, &saved.USDCents,
		&saved.SpaceBucksCents, &saved.BonusCents, &saved.IsActive, &saved.SortOrder,
		&saved.CreatedAt, &saved.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &saved, nil
}

func DeleteSpaceBucksBundle(slug string) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	res, err := Conn.Exec(`DELETE FROM public.space_bucks_bundles WHERE slug = $1`, strings.TrimSpace(slug))
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrBundleNotFound
	}
	return nil
}

// CreatePendingSpaceBucksTopupTx creates a pending Stripe top-up order bound to a Stripe PaymentIntent.
func CreatePendingSpaceBucksTopupTx(
	playerID int,
	bundle *models.SpaceBucksBundle,
	paymentIntentID string,
) (*models.SpaceBucksTopupOrder, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if bundle == nil || !bundle.IsActive {
		return nil, ErrBundleNotFound
	}
	paymentIntentID = strings.TrimSpace(paymentIntentID)
	if paymentIntentID == "" {
		return nil, errors.New("stripe payment intent ID required")
	}
	totalSB := bundle.SpaceBucksCents + bundle.BonusCents

	var ord models.SpaceBucksTopupOrder
	var bID sql.NullInt64
	err := Conn.QueryRow(`
		INSERT INTO public.space_bucks_topup_orders (
			player_id, bundle_id, bundle_slug_snapshot, bundle_name_snapshot,
			usd_cents, space_bucks_cents, stripe_payment_intent_id, status
		) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending_payment')
		RETURNING id, player_id, bundle_id, bundle_slug_snapshot, bundle_name_snapshot,
		          usd_cents, space_bucks_cents, stripe_payment_intent_id, status, created_at
	`, playerID, bundle.ID, bundle.Slug, bundle.DisplayName,
		bundle.USDCents, totalSB, paymentIntentID).Scan(
		&ord.ID, &ord.PlayerID, &bID, &ord.BundleSlugSnapshot, &ord.BundleNameSnapshot,
		&ord.USDCents, &ord.SpaceBucksCents, &ord.StripePaymentIntentID, &ord.Status, &ord.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	if bID.Valid {
		v := bID.Int64
		ord.BundleID = &v
	}
	return &ord, nil
}

// FinalizeSpaceBucksTopupWebhookTx idempotently mints Space Bucks on Stripe payment_intent.succeeded (SEC-02).
func FinalizeSpaceBucksTopupWebhookTx(eventID, eventType, paymentIntentID string) (alreadyProcessed bool, minted bool, err error) {
	if Conn == nil {
		return false, false, errors.New("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return false, false, err
	}
	defer func() { _ = tx.Rollback() }()

	res, err := tx.Exec(`
		INSERT INTO public.processed_webhook_events (event_id, event_type)
		VALUES ($1, $2)
		ON CONFLICT (event_id) DO NOTHING
	`, eventID, eventType)
	if err != nil {
		return false, false, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return true, false, nil
	}

	var orderID int64
	var playerID int
	var sbCents int64
	var status, bundleName string
	err = tx.QueryRow(`
		SELECT id, player_id, space_bucks_cents, status, bundle_name_snapshot
		  FROM public.space_bucks_topup_orders
		 WHERE stripe_payment_intent_id = $1
		 FOR UPDATE
	`, paymentIntentID).Scan(&orderID, &playerID, &sbCents, &status, &bundleName)
	if errors.Is(err, sql.ErrNoRows) {
		// Unrelated PaymentIntent — still record webhook event so Stripe stops retrying.
		if err := tx.Commit(); err != nil {
			return false, false, err
		}
		return false, false, nil
	}
	if err != nil {
		return false, false, err
	}

	if status == "pending_payment" {
		var curBal int64
		if err := tx.QueryRow(
			`SELECT COALESCE(balance_cents, 0) FROM public.players WHERE id = $1 FOR UPDATE`,
			playerID,
		).Scan(&curBal); err != nil {
			return false, false, err
		}
		nextBal := curBal + sbCents

		if _, err := tx.Exec(
			`UPDATE public.players SET balance_cents = $1 WHERE id = $2`,
			nextBal, playerID,
		); err != nil {
			return false, false, err
		}
		if _, err := tx.Exec(`
			UPDATE public.space_bucks_topup_orders
			   SET status = 'minted', minted_at = NOW()
			 WHERE id = $1
		`, orderID); err != nil {
			return false, false, err
		}
		if _, err := tx.Exec(`
			INSERT INTO public.player_wallet_ledger (
				player_id, delta_cents, balance_after_cents,
				reason, reference_type, reference_id, note
			) VALUES ($1, $2, $3, 'stripe_topup', 'topup_order', $4, $5)
		`, playerID, sbCents, nextBal, fmt.Sprintf("%d", orderID), "Stripe Space Bucks top-up: "+bundleName); err != nil {
			return false, false, err
		}
		minted = true
	}

	if err := tx.Commit(); err != nil {
		return false, false, err
	}
	return false, minted, nil
}

// CancelSpaceBucksTopupWebhookTx marks a pending Stripe top-up cancelled on payment failure/cancellation.
func CancelSpaceBucksTopupWebhookTx(eventID, eventType, paymentIntentID string) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	res, err := tx.Exec(`
		INSERT INTO public.processed_webhook_events (event_id, event_type)
		VALUES ($1, $2)
		ON CONFLICT (event_id) DO NOTHING
	`, eventID, eventType)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil
	}

	_, err = tx.Exec(`
		UPDATE public.space_bucks_topup_orders
		   SET status = 'cancelled'
		 WHERE stripe_payment_intent_id = $1
		   AND status = 'pending_payment'
	`, paymentIntentID)
	if err != nil {
		return err
	}
	return tx.Commit()
}

func ListPlayerTopupOrders(playerID int, limit int) ([]models.SpaceBucksTopupOrder, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	rows, err := Conn.Query(`
		SELECT o.id, o.player_id, COALESCE(p.username, ''), o.bundle_id,
		       o.bundle_slug_snapshot, o.bundle_name_snapshot,
		       o.usd_cents, o.space_bucks_cents, o.stripe_payment_intent_id,
		       o.status, o.created_at, o.minted_at
		  FROM public.space_bucks_topup_orders o
		  LEFT JOIN public.players p ON p.id = o.player_id
		 WHERE o.player_id = $1
		 ORDER BY o.id DESC
		 LIMIT $2
	`, playerID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanTopupOrderRows(rows)
}

func ListAllTopupOrdersAdmin(limit int) ([]models.SpaceBucksTopupOrder, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	rows, err := Conn.Query(`
		SELECT o.id, o.player_id, COALESCE(p.username, ''), o.bundle_id,
		       o.bundle_slug_snapshot, o.bundle_name_snapshot,
		       o.usd_cents, o.space_bucks_cents, o.stripe_payment_intent_id,
		       o.status, o.created_at, o.minted_at
		  FROM public.space_bucks_topup_orders o
		  LEFT JOIN public.players p ON p.id = o.player_id
		 ORDER BY o.id DESC
		 LIMIT $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanTopupOrderRows(rows)
}

func scanTopupOrderRows(rows *sql.Rows) ([]models.SpaceBucksTopupOrder, error) {
	out := make([]models.SpaceBucksTopupOrder, 0)
	for rows.Next() {
		var o models.SpaceBucksTopupOrder
		var bID sql.NullInt64
		var minted sql.NullTime
		if err := rows.Scan(
			&o.ID, &o.PlayerID, &o.PlayerUsername, &bID,
			&o.BundleSlugSnapshot, &o.BundleNameSnapshot,
			&o.USDCents, &o.SpaceBucksCents, &o.StripePaymentIntentID,
			&o.Status, &o.CreatedAt, &minted,
		); err != nil {
			return nil, err
		}
		if bID.Valid {
			v := bID.Int64
			o.BundleID = &v
		}
		if minted.Valid {
			t := minted.Time
			o.MintedAt = &t
		}
		out = append(out, o)
	}
	return out, nil
}

// ============================================================================
// Storefront Catalog & Admin CRUD (Pilots & Pilot Card Packs)
// ============================================================================

const storeListingSelectCols = `
	id, sku, item_type, pack_slug, pilot_id, title, description, category,
	price_cents, image_url, thumbnail_url, stock_quantity,
	is_active, is_featured, sort_order, created_at, updated_at
`

func scanStoreListingRow(scanner interface{ Scan(...any) error }) (models.StoreListing, error) {
	var l models.StoreListing
	var packSlug sql.NullString
	var pilotID sql.NullInt64
	var stock sql.NullInt64
	err := scanner.Scan(
		&l.ID, &l.SKU, &l.ItemType, &packSlug, &pilotID, &l.Title, &l.Description, &l.Category,
		&l.PriceCents, &l.ImageURL, &l.ThumbnailURL, &stock,
		&l.IsActive, &l.IsFeatured, &l.SortOrder, &l.CreatedAt, &l.UpdatedAt,
	)
	if err != nil {
		return l, err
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
	return l, nil
}

// enrichStoreListingsBatch attaches PilotPackConfig, PilotProfile, and caller OwnedCount in O(1) queries.
func enrichStoreListingsBatch(listings []models.StoreListing, playerID int) error {
	if len(listings) == 0 || Conn == nil {
		return nil
	}
	needPacks := false
	needPilots := false
	for i := range listings {
		if listings[i].ItemType == "pilot_pack" && listings[i].PackSlug != nil {
			needPacks = true
		}
		if listings[i].ItemType == "pilot" && listings[i].PilotID != nil {
			needPilots = true
		}
	}

	var packsBySlug map[string]models.PilotPackConfig
	if needPacks {
		allPacks, _, err := queryPackConfigsAndYields(true)
		if err == nil {
			packsBySlug = make(map[string]models.PilotPackConfig, len(allPacks))
			for _, pc := range allPacks {
				packsBySlug[pc.PackSlug] = pc
			}
		}
	}

	var pilotsByID map[int]models.PilotProfile
	if needPilots {
		pilotsByID = SnapshotPilotCatalog().PilotsByID
	}

	var ownedPilots map[int]int
	var ownedPacks map[string]int
	if playerID > 0 {
		if inv, err := GetPlayerPilotInventory(playerID); err == nil {
			ownedPilots = inv.OwnedCounts
			ownedPacks = inv.Packs
		}
	}

	for i := range listings {
		l := &listings[i]
		if l.ItemType == "pilot_pack" && l.PackSlug != nil {
			if pc, ok := packsBySlug[*l.PackSlug]; ok {
				copyPC := pc
				l.PackConfig = &copyPC
			}
			if ownedPacks != nil {
				l.OwnedCount = ownedPacks[*l.PackSlug]
			}
		} else if l.ItemType == "pilot" && l.PilotID != nil {
			if p, ok := pilotsByID[*l.PilotID]; ok {
				copyP := p
				l.Pilot = &copyP
				if l.ImageURL == "" && p.PortraitAssetKey != "" {
					l.ImageURL = p.PortraitAssetKey
				}
			}
			if ownedPilots != nil {
				l.OwnedCount = ownedPilots[*l.PilotID]
			}
		}
	}
	return nil
}

// ListStoreCatalog returns cursor-paginated active listings + a separate Featured hero slot (BUG-04 & PERF-04).
func ListStoreCatalog(
	playerID int,
	itemType string,
	category string,
	search string,
	cursorID int64,
	limit int,
) (*models.StoreCatalogResponse, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	if limit <= 0 {
		limit = defaultCatalogPage
	}
	if limit > maxCatalogPage {
		limit = maxCatalogPage
	}

	itemType = strings.TrimSpace(itemType)
	category = strings.TrimSpace(category)
	search = strings.TrimSpace(search)

	var featured *models.StoreListing
	if cursorID <= 0 && search == "" {
		fRow, err := scanStoreListingRow(Conn.QueryRow(`
			SELECT `+storeListingSelectCols+`
			  FROM public.store_listings
			 WHERE is_active = TRUE AND is_featured = TRUE
			 LIMIT 1
		`))
		if err == nil {
			tmp := []models.StoreListing{fRow}
			_ = enrichStoreListingsBatch(tmp, playerID)
			featured = &tmp[0]
		}
	}

	conds := []string{"is_active = TRUE"}
	args := make([]any, 0, 5)
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}

	if itemType == "pilot_pack" || itemType == "pilot" {
		conds = append(conds, "item_type = "+addArg(itemType))
	}
	if category != "" && !strings.EqualFold(category, "all") {
		conds = append(conds, "LOWER(category) = LOWER("+addArg(category)+")")
	}
	if search != "" {
		p := addArg("%" + search + "%")
		conds = append(conds, fmt.Sprintf("(title ILIKE %s OR description ILIKE %s OR sku ILIKE %s)", p, p, p))
	}
	if cursorID > 0 {
		conds = append(conds, "id < "+addArg(cursorID))
	}

	limitArg := addArg(limit + 1)
	query := `SELECT ` + storeListingSelectCols + `
		FROM public.store_listings
		WHERE ` + strings.Join(conds, " AND ") + `
		ORDER BY id DESC
		LIMIT ` + limitArg

	rows, err := Conn.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]models.StoreListing, 0, limit+1)
	for rows.Next() {
		l, err := scanStoreListingRow(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, l)
	}

	hasMore := false
	if len(items) > limit {
		hasMore = true
		items = items[:limit]
	}

	_ = enrichStoreListingsBatch(items, playerID)

	var nextCursor *int64
	if hasMore && len(items) > 0 {
		lastID := items[len(items)-1].ID
		nextCursor = &lastID
	}

	return &models.StoreCatalogResponse{
		Items:      items,
		Featured:   featured,
		NextCursor: nextCursor,
		HasMore:    hasMore,
	}, nil
}

func GetStoreListingBySKU(sku string, playerID int) (*models.StoreListing, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	l, err := scanStoreListingRow(Conn.QueryRow(`
		SELECT `+storeListingSelectCols+`
		  FROM public.store_listings
		 WHERE sku = $1
	`, strings.TrimSpace(sku)))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrStoreListingNotFound
	}
	if err != nil {
		return nil, err
	}
	arr := []models.StoreListing{l}
	_ = enrichStoreListingsBatch(arr, playerID)
	return &arr[0], nil
}

func ListAllStoreListingsAdmin() ([]models.StoreListing, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	rows, err := Conn.Query(`
		SELECT ` + storeListingSelectCols + `
		  FROM public.store_listings
		 ORDER BY is_featured DESC, sort_order ASC, id DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.StoreListing, 0)
	for rows.Next() {
		l, err := scanStoreListingRow(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	_ = enrichStoreListingsBatch(out, 0)
	return out, nil
}

// UpsertStoreListing creates or updates a storefront listing and syncs pack pricing back to spa_pilot_pack_configs.
func UpsertStoreListing(req models.AdminStoreListingUpsertRequest) (*models.StoreListing, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	req.SKU = strings.TrimSpace(req.SKU)
	req.ItemType = strings.TrimSpace(req.ItemType)
	req.Title = strings.TrimSpace(req.Title)
	req.Description = strings.TrimSpace(req.Description)
	req.Category = strings.TrimSpace(req.Category)
	if req.ItemType != "pilot_pack" && req.ItemType != "pilot" {
		return nil, errors.New("itemType must be 'pilot_pack' or 'pilot'")
	}
	if req.PriceCents < 0 {
		return nil, errors.New("priceCents cannot be negative")
	}
	if req.StockQuantity != nil && *req.StockQuantity < 0 {
		return nil, errors.New("stockQuantity cannot be negative")
	}

	var packSlugArg any
	var pilotIDArg any
	if req.ItemType == "pilot_pack" {
		if req.PackSlug == nil || strings.TrimSpace(*req.PackSlug) == "" {
			return nil, errors.New("packSlug is required for pilot_pack listings")
		}
		slug := strings.TrimSpace(*req.PackSlug)
		packSlugArg = slug
		if req.SKU == "" {
			req.SKU = "pack:" + slug
		}
		if req.Category == "" {
			req.Category = "packs"
		}
	} else {
		if req.PilotID == nil || *req.PilotID <= 0 {
			return nil, errors.New("pilotId is required for pilot listings")
		}
		pid := *req.PilotID
		pilotIDArg = pid
		if req.SKU == "" {
			req.SKU = fmt.Sprintf("pilot:%d", pid)
		}
		if req.Category == "" {
			req.Category = "pilots"
		}
	}
	if req.Title == "" {
		return nil, errors.New("title is required")
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if req.IsFeatured {
		if _, err := tx.Exec(`UPDATE public.store_listings SET is_featured = FALSE WHERE is_featured = TRUE`); err != nil {
			return nil, err
		}
	}

	var stockArg any
	if req.StockQuantity != nil {
		stockArg = *req.StockQuantity
	}

	var saved models.StoreListing
	if req.ID > 0 {
		saved, err = scanStoreListingRow(tx.QueryRow(`
			UPDATE public.store_listings
			   SET sku            = $1,
			       item_type      = $2,
			       pack_slug      = $3,
			       pilot_id       = $4,
			       title          = $5,
			       description    = $6,
			       category       = $7,
			       price_cents    = $8,
			       image_url      = $9,
			       thumbnail_url  = $10,
			       stock_quantity = $11,
			       is_active      = $12,
			       is_featured    = $13,
			       sort_order     = $14,
			       updated_at     = NOW()
			 WHERE id = $15
			RETURNING `+storeListingSelectCols,
			req.SKU, req.ItemType, packSlugArg, pilotIDArg, req.Title, req.Description,
			req.Category, req.PriceCents, req.ImageURL, req.ThumbnailURL, stockArg,
			req.IsActive, req.IsFeatured, req.SortOrder, req.ID,
		))
	} else {
		saved, err = scanStoreListingRow(tx.QueryRow(`
			INSERT INTO public.store_listings (
				sku, item_type, pack_slug, pilot_id, title, description, category,
				price_cents, image_url, thumbnail_url, stock_quantity,
				is_active, is_featured, sort_order, updated_at
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW())
			ON CONFLICT (sku) DO UPDATE SET
				title          = EXCLUDED.title,
				description    = EXCLUDED.description,
				category       = EXCLUDED.category,
				price_cents    = EXCLUDED.price_cents,
				image_url      = EXCLUDED.image_url,
				thumbnail_url  = EXCLUDED.thumbnail_url,
				stock_quantity = EXCLUDED.stock_quantity,
				is_active      = EXCLUDED.is_active,
				is_featured    = EXCLUDED.is_featured,
				sort_order     = EXCLUDED.sort_order,
				updated_at     = NOW()
			RETURNING `+storeListingSelectCols,
			req.SKU, req.ItemType, packSlugArg, pilotIDArg, req.Title, req.Description,
			req.Category, req.PriceCents, req.ImageURL, req.ThumbnailURL, stockArg,
			req.IsActive, req.IsFeatured, req.SortOrder,
		))
	}
	if err != nil {
		return nil, err
	}

	// Two-way parity: sync price_cents & is_shop_listed back to spa_pilot_pack_configs.
	if saved.ItemType == "pilot_pack" && saved.PackSlug != nil {
		if _, err := tx.Exec(`
			UPDATE public.spa_pilot_pack_configs
			   SET price_cents = $1, is_shop_listed = $2, updated_at = NOW()
			 WHERE pack_slug = $3
		`, saved.PriceCents, saved.IsActive, *saved.PackSlug); err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	if saved.ItemType == "pilot_pack" {
		_ = ReloadPilotCatalogCache()
	}
	arr := []models.StoreListing{saved}
	_ = enrichStoreListingsBatch(arr, 0)
	return &arr[0], nil
}

func SetFeaturedStoreListing(listingID int64) (*models.StoreListing, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.Exec(`UPDATE public.store_listings SET is_featured = FALSE WHERE is_featured = TRUE`); err != nil {
		return nil, err
	}
	saved, err := scanStoreListingRow(tx.QueryRow(`
		UPDATE public.store_listings
		   SET is_featured = TRUE, updated_at = NOW()
		 WHERE id = $1
		RETURNING `+storeListingSelectCols,
		listingID,
	))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrStoreListingNotFound
	}
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &saved, nil
}

func DeleteStoreListing(listingID int64) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	res, err := Conn.Exec(`DELETE FROM public.store_listings WHERE id = $1`, listingID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrStoreListingNotFound
	}
	return nil
}

// ============================================================================
// Promo Codes
// ============================================================================

func GetStorePromoByCode(code string) (*models.StorePromoCode, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	norm := strings.ToUpper(strings.TrimSpace(code))
	if norm == "" {
		return nil, ErrInvalidPromoCode
	}
	var p models.StorePromoCode
	var maxUses sql.NullInt64
	var expires sql.NullTime
	var createdBy sql.NullInt64
	err := Conn.QueryRow(`
		SELECT id, code, discount_percent, is_active, usage_count, max_uses,
		       expires_at, created_by_player_id, created_at, updated_at
		  FROM public.store_promo_codes
		 WHERE code = $1
	`, norm).Scan(
		&p.ID, &p.Code, &p.DiscountPercent, &p.IsActive, &p.UsageCount,
		&maxUses, &expires, &createdBy, &p.CreatedAt, &p.UpdatedAt,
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
	if createdBy.Valid {
		v := int(createdBy.Int64)
		p.CreatedByPlayerID = &v
	}
	return &p, nil
}

func ValidateStorePromo(code string) models.StorePromoValidationResponse {
	p, err := GetStorePromoByCode(code)
	if err != nil {
		return models.StorePromoValidationResponse{Valid: false, Message: "Promo code not found."}
	}
	ok, msg := ValidatePromoRules(p, time.Now().UTC())
	if !ok {
		return models.StorePromoValidationResponse{Valid: false, Message: msg}
	}
	return models.StorePromoValidationResponse{
		Valid:           true,
		Code:            p.Code,
		DiscountPercent: p.DiscountPercent,
	}
}

func ListStorePromos() ([]models.StorePromoCode, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	rows, err := Conn.Query(`
		SELECT id, code, discount_percent, is_active, usage_count, max_uses,
		       expires_at, created_by_player_id, created_at, updated_at
		  FROM public.store_promo_codes
		 ORDER BY id DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.StorePromoCode, 0)
	for rows.Next() {
		var p models.StorePromoCode
		var maxUses sql.NullInt64
		var expires sql.NullTime
		var createdBy sql.NullInt64
		if err := rows.Scan(
			&p.ID, &p.Code, &p.DiscountPercent, &p.IsActive, &p.UsageCount,
			&maxUses, &expires, &createdBy, &p.CreatedAt, &p.UpdatedAt,
		); err != nil {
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
		if createdBy.Valid {
			v := int(createdBy.Int64)
			p.CreatedByPlayerID = &v
		}
		out = append(out, p)
	}
	return out, nil
}

func UpsertStorePromo(p models.StorePromoCode, actorID int) (*models.StorePromoCode, error) {
	if Conn == nil {
		return nil, errors.New("database connection not initialized")
	}
	p.Code = strings.ToUpper(strings.TrimSpace(p.Code))
	if len(p.Code) < 2 || len(p.Code) > 32 {
		return nil, errors.New("promo code must be 2..32 characters")
	}
	if p.DiscountPercent <= 0 || p.DiscountPercent > 100 {
		return nil, errors.New("discountPercent must be between 1 and 100")
	}
	if p.MaxUses != nil && *p.MaxUses < 1 {
		return nil, errors.New("maxUses must be >= 1 when specified")
	}

	var maxUsesArg any
	if p.MaxUses != nil {
		maxUsesArg = *p.MaxUses
	}
	var expiresArg any
	if p.ExpiresAt != nil {
		expiresArg = *p.ExpiresAt
	}
	var actorArg any
	if actorID > 0 {
		actorArg = actorID
	}

	var saved models.StorePromoCode
	var maxUses sql.NullInt64
	var expires sql.NullTime
	var createdBy sql.NullInt64
	err := Conn.QueryRow(`
		INSERT INTO public.store_promo_codes (
			code, discount_percent, is_active, max_uses, expires_at, created_by_player_id, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, NOW())
		ON CONFLICT (code) DO UPDATE SET
			discount_percent = EXCLUDED.discount_percent,
			is_active        = EXCLUDED.is_active,
			max_uses         = EXCLUDED.max_uses,
			expires_at       = EXCLUDED.expires_at,
			updated_at       = NOW()
		RETURNING id, code, discount_percent, is_active, usage_count, max_uses,
		          expires_at, created_by_player_id, created_at, updated_at
	`, p.Code, p.DiscountPercent, p.IsActive, maxUsesArg, expiresArg, actorArg).Scan(
		&saved.ID, &saved.Code, &saved.DiscountPercent, &saved.IsActive, &saved.UsageCount,
		&maxUses, &expires, &createdBy, &saved.CreatedAt, &saved.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	if maxUses.Valid {
		v := int(maxUses.Int64)
		saved.MaxUses = &v
	}
	if expires.Valid {
		t := expires.Time
		saved.ExpiresAt = &t
	}
	if createdBy.Valid {
		v := int(createdBy.Int64)
		saved.CreatedByPlayerID = &v
	}
	return &saved, nil
}

func DeleteStorePromo(id int64) error {
	if Conn == nil {
		return errors.New("database connection not initialized")
	}
	_, err := Conn.Exec(`DELETE FROM public.store_promo_codes WHERE id = $1`, id)
	return err
}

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
	_ = enrichStoreListingsBatch(listings, playerID)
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
	_ = rows.Close()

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
	return nil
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
