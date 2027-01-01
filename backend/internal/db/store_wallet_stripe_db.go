package db

import (
	"database/sql"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"space-pirates-arena-server/internal/models"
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

// safeAddInt64 adds two int64 cent amounts while rejecting signed overflow/underflow.
func safeAddInt64(a, b int64) (int64, error) {
	if b > 0 && a > math.MaxInt64-b {
		return 0, fmt.Errorf("int64 overflow: balance credit exceeds maximum")
	}
	if b < 0 && a < math.MinInt64-b {
		return 0, fmt.Errorf("int64 underflow")
	}
	return a + b, nil
}

// syncPilotPackStoreListingTx keeps store_listings synchronized atomically inside a pack upsert transaction.
func syncPilotPackStoreListingTx(tx *sql.Tx, cfg models.PilotPackConfig) error {
	if tx == nil {
		return errors.New("database transaction is nil")
	}
	if strings.TrimSpace(cfg.PackSlug) == "" {
		return errors.New("packSlug is required to sync store listing")
	}
	sku := "pack:" + cfg.PackSlug
	active := cfg.IsShopListed && cfg.IsEnabled
	_, err := tx.Exec(`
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
	if err != nil {
		return fmt.Errorf("sync store_listings (%s): %w", cfg.PackSlug, err)
	}
	return nil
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
	if err := rows.Err(); err != nil {
		return nil, err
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
	reason = truncateUTF8(reason, 64)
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

	nextBalance, err := safeAddInt64(currentBalance, deltaCents)
	if err != nil {
		return 0, nil, err
	}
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
	if err := rows.Err(); err != nil {
		return nil, err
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
	if _, err := safeAddInt64(b.SpaceBucksCents, b.BonusCents); err != nil {
		return nil, err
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
	if bundle.SpaceBucksCents < 0 || bundle.BonusCents < 0 {
		return nil, errors.New("bundle Space Bucks amounts cannot be negative")
	}
	totalSB, err := safeAddInt64(bundle.SpaceBucksCents, bundle.BonusCents)
	if err != nil {
		return nil, err
	}

	var ord models.SpaceBucksTopupOrder
	var bID sql.NullInt64
	err = Conn.QueryRow(`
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
		if sbCents < 0 {
			return false, false, fmt.Errorf("invalid negative Space Bucks top-up amount: %d", sbCents)
		}
		var curBal int64
		if err := tx.QueryRow(
			`SELECT COALESCE(balance_cents, 0) FROM public.players WHERE id = $1 FOR UPDATE`,
			playerID,
		).Scan(&curBal); err != nil {
			return false, false, err
		}
		nextBal, err := safeAddInt64(curBal, sbCents)
		if err != nil {
			return false, false, err
		}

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
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

