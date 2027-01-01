package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/lib/pq"
	"space-pirates-arena-server/internal/models"
)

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

// enrichStoreListingsBatch attaches PilotPackConfig, PilotProfile, and caller OwnedCount in scoped O(1) batch queries.
func enrichStoreListingsBatch(listings []models.StoreListing, playerID int) error {
	if len(listings) == 0 || Conn == nil {
		return nil
	}
	packSlugSet := make(map[string]bool)
	packSlugs := make([]string, 0)
	pilotIDSet := make(map[int]bool)
	pilotIDs := make([]int64, 0)
	for i := range listings {
		if listings[i].ItemType == "pilot_pack" && listings[i].PackSlug != nil {
			slug := strings.TrimSpace(*listings[i].PackSlug)
			if slug != "" && !packSlugSet[slug] {
				packSlugSet[slug] = true
				packSlugs = append(packSlugs, slug)
			}
		}
		if listings[i].ItemType == "pilot" && listings[i].PilotID != nil && *listings[i].PilotID > 0 {
			pid := *listings[i].PilotID
			if !pilotIDSet[pid] {
				pilotIDSet[pid] = true
				pilotIDs = append(pilotIDs, int64(pid))
			}
		}
	}

	var packsBySlug map[string]models.PilotPackConfig
	if len(packSlugs) > 0 {
		pRows, err := Conn.Query(selectPilotPackConfigCols+` WHERE pack_slug = ANY($1)`, pq.Array(packSlugs))
		if err != nil {
			return err
		}
		packsBySlug = make(map[string]models.PilotPackConfig, len(packSlugs))
		for pRows.Next() {
			pc, scanErr := scanPilotPackConfigRow(pRows)
			if scanErr != nil {
				_ = pRows.Close()
				return scanErr
			}
			packsBySlug[pc.PackSlug] = pc
		}
		if err := pRows.Err(); err != nil {
			_ = pRows.Close()
			return err
		}
		_ = pRows.Close()
	}

	var pilotsByID map[int]models.PilotProfile
	if len(pilotIDs) > 0 {
		pilotsByID = SnapshotPilotCatalog().PilotsByID
	}

	var ownedPilots map[int]int
	var ownedPacks map[string]int
	if playerID > 0 {
		if len(pilotIDs) > 0 {
			ownedPilots = make(map[int]int, len(pilotIDs))
			oRows, err := Conn.Query(`
				SELECT pilot_id, owned_count
				  FROM public.spa_player_pilots
				 WHERE player_id = $1 AND pilot_id = ANY($2) AND owned_count > 0
			`, playerID, pq.Array(pilotIDs))
			if err != nil {
				return err
			}
			for oRows.Next() {
				var pid, cnt int
				if scanErr := oRows.Scan(&pid, &cnt); scanErr != nil {
					_ = oRows.Close()
					return scanErr
				}
				ownedPilots[pid] = cnt
			}
			if err := oRows.Err(); err != nil {
				_ = oRows.Close()
				return err
			}
			_ = oRows.Close()
		}
		if len(packSlugs) > 0 {
			var packsRaw []byte
			err := Conn.QueryRow(`
				SELECT packs_json FROM public.spa_player_crafting_resources WHERE player_id = $1
			`, playerID).Scan(&packsRaw)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			if len(packsRaw) > 0 {
				ownedPacks = make(map[string]int)
				_ = json.Unmarshal(packsRaw, &ownedPacks)
			}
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
	if err := rows.Err(); err != nil {
		return nil, err
	}
	_ = rows.Close()

	hasMore := false
	if len(items) > limit {
		hasMore = true
		items = items[:limit]
	}

	if err := enrichStoreListingsBatch(items, playerID); err != nil {
		return nil, err
	}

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
	if err := rows.Err(); err != nil {
		return nil, err
	}
	_ = rows.Close()

	if err := enrichStoreListingsBatch(out, 0); err != nil {
		return nil, err
	}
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
		if err := ReloadPilotCatalogCache(); err != nil {
			return nil, fmt.Errorf("saved store listing %d, but failed to refresh PilotCatalogCache: %w", saved.ID, err)
		}
	}
	arr := []models.StoreListing{saved}
	if err := enrichStoreListingsBatch(arr, 0); err != nil {
		return nil, err
	}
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
	if err := rows.Err(); err != nil {
		return nil, err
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

