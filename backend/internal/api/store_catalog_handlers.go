package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

// ListStoreListingsHandler serves GET /api/store/listings.
func ListStoreListingsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	playerID := 0
	if claims := optionalAuthClaims(r); claims != nil {
		playerID = claims.PlayerID
	}

	q := r.URL.Query()
	cursorID, _ := strconv.ParseInt(strings.TrimSpace(q.Get("cursor")), 10, 64)
	limit, _ := strconv.Atoi(strings.TrimSpace(q.Get("limit")))

	resp, err := db.ListStoreCatalog(
		playerID,
		q.Get("itemType"),
		q.Get("category"),
		q.Get("search"),
		cursorID,
		limit,
	)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	writeJSON(w, resp)
}

// GetStoreListingBySKUHandler serves GET /api/store/listings/{sku}.
func GetStoreListingBySKUHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	sku := strings.TrimPrefix(r.URL.Path, "/api/store/listings/")
	sku = strings.Trim(sku, "/")
	if decoded, err := url.PathUnescape(sku); err == nil {
		sku = decoded
	}
	if sku == "" {
		ListStoreListingsHandler(w, r)
		return
	}

	playerID := 0
	if claims := optionalAuthClaims(r); claims != nil {
		playerID = claims.PlayerID
	}

	listing, err := db.GetStoreListingBySKU(sku, playerID)
	if errors.Is(err, db.ErrStoreListingNotFound) {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	writeJSON(w, listing)
}

// StoreCartHandler serves GET /api/store/cart, PUT /api/store/cart/sync, POST /api/store/cart/merge.
func StoreCartHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	switch r.URL.Path {
	case "/api/store/cart":
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		items, err := db.GetPlayerStoreCart(claims.PlayerID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"items": items})

	case "/api/store/cart/sync":
		if r.Method != http.MethodPut && r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxStoreJSONBytes)
		var req struct {
			Items []models.StoreCartItemInput `json:"items"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		items, err := db.SyncPlayerStoreCart(claims.PlayerID, req.Items)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]any{"items": items})

	case "/api/store/cart/merge":
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxStoreJSONBytes)
		var req struct {
			Items []models.StoreCartItemInput `json:"items"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		items, err := db.MergePlayerStoreCart(claims.PlayerID, req.Items)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]any{"items": items})

	default:
		http.NotFound(w, r)
	}
}

// ValidateStorePromoHandler serves POST /api/store/promos/validate.
func ValidateStorePromoHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !enforceRateLimit(w, checkoutRateLimiter, rateLimitKeyForIP("promo", r)) {
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	var req struct {
		Code string `json:"code"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	res := db.ValidateStorePromo(req.Code)
	writeJSON(w, res)
}

// StoreCheckoutHandler serves POST /api/store/checkout (strictly Space Bucks purchase -> immediate delivery).
func StoreCheckoutHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}
	if !enforceRateLimit(w, checkoutRateLimiter, rateLimitKeyForPlayer("store_checkout", claims.PlayerID)) {
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxStoreJSONBytes)
	var req models.StoreCheckoutRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	res, err := db.CheckoutStoreWithSpaceBucksTx(claims.PlayerID, req)
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, db.ErrInsufficientSpaceBucks) {
			status = http.StatusPaymentRequired
		} else if errors.Is(err, db.ErrStoreListingNotFound) {
			status = http.StatusNotFound
		}
		http.Error(w, err.Error(), status)
		return
	}

	writeJSONStatus(w, http.StatusCreated, res)
}

// ListMyStoreOrdersHandler serves GET /api/store/orders (strictly caller's own orders — SEC-03).
func ListMyStoreOrdersHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	orders, err := db.ListPlayerStoreOrders(claims.PlayerID, limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"orders": orders})
}

// GetStoreOrderByIDHandler serves GET /api/store/orders/{id} (buyer or house_admin — SEC-03).
func GetStoreOrderByIDHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	idStr := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/store/orders/"), "/")
	if idStr == "" {
		ListMyStoreOrdersHandler(w, r)
		return
	}
	orderID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || orderID <= 0 {
		http.Error(w, "Valid order ID required", http.StatusBadRequest)
		return
	}

	isAdmin := db.IsHouseAdminRole(claims.Role)
	order, err := db.GetStoreOrderByID(orderID, claims.PlayerID, isAdmin)
	if errors.Is(err, db.ErrStoreOrderForbidden) {
		http.Error(w, err.Error(), http.StatusForbidden)
		return
	}
	if errors.Is(err, db.ErrStoreOrderNotFound) {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	writeJSON(w, order)
}

// ============================================================================
// Admin Storefront Management Handlers (STRICTLY requireHouseAdmin — SEC-03)
// ============================================================================

// AdminStoreListingsHandler serves GET/POST/DELETE /api/admin/store/listings.
func AdminStoreListingsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case http.MethodGet:
		listings, err := db.ListAllStoreListingsAdmin()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"listings": listings})

	case http.MethodPost, http.MethodPut, http.MethodPatch:
		r.Body = http.MaxBytesReader(w, r.Body, maxStoreJSONBytes)
		var req models.AdminStoreListingUpsertRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		saved, err := db.UpsertStoreListing(req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, saved)

	case http.MethodDelete:
		id, err := strconv.ParseInt(strings.TrimSpace(r.URL.Query().Get("id")), 10, 64)
		if err != nil || id <= 0 {
			http.Error(w, "Valid id query parameter required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteStoreListing(id); err != nil {
			if errors.Is(err, db.ErrStoreListingNotFound) {
				http.Error(w, err.Error(), http.StatusNotFound)
				return
			}
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"success": true, "id": id})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminStoreFeaturedListingHandler serves PATCH/POST /api/admin/store/listings/featured.
func AdminStoreFeaturedListingHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPatch && r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	var req struct {
		ListingID int64 `json:"listingId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.ListingID <= 0 {
		http.Error(w, "Valid listingId required", http.StatusBadRequest)
		return
	}

	saved, err := db.SetFeaturedStoreListing(req.ListingID)
	if errors.Is(err, db.ErrStoreListingNotFound) {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, saved)
}

// AdminStorePromosHandler serves GET/POST/DELETE /api/admin/store/promos.
func AdminStorePromosHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	claims, ok := requireHouseAdmin(w, r)
	if !ok {
		return
	}

	switch r.Method {
	case http.MethodGet:
		promos, err := db.ListStorePromos()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"promos": promos})

	case http.MethodPost, http.MethodPatch:
		r.Body = http.MaxBytesReader(w, r.Body, maxStoreJSONBytes)
		var req models.StorePromoCode
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		saved, err := db.UpsertStorePromo(req, claims.PlayerID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, saved)

	case http.MethodDelete:
		id, err := strconv.ParseInt(strings.TrimSpace(r.URL.Query().Get("id")), 10, 64)
		if err != nil || id <= 0 {
			http.Error(w, "Valid id query parameter required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteStorePromo(id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"success": true, "id": id})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminStoreOrdersHandler serves GET /api/admin/store/orders.
func AdminStoreOrdersHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	statusFilter := r.URL.Query().Get("status")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	orders, err := db.ListAllStoreOrdersAdmin(statusFilter, limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"orders": orders})
}
