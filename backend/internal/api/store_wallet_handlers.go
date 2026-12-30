package api

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

const (
	stripeWebhookToleranceSec = 300 // 5-minute replay window
	maxStoreJSONBytes         = 256 * 1024
)

var stripeHTTPClient = &http.Client{Timeout: 20 * time.Second}

func isStripeConfigured() bool {
	return strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY")) != "" &&
		strings.TrimSpace(os.Getenv("STRIPE_WEBHOOK_SECRET")) != ""
}

// verifyStripeWebhookSignature validates Stripe's `Stripe-Signature: t=...,v1=...` header
// using constant-time HMAC-SHA256 comparison and a 5-minute replay tolerance window (SEC-02).
func verifyStripeWebhookSignature(payload []byte, sigHeader, secret string, now time.Time) error {
	secret = strings.TrimSpace(secret)
	if secret == "" {
		return errors.New("STRIPE_WEBHOOK_SECRET not configured")
	}
	sigHeader = strings.TrimSpace(sigHeader)
	if sigHeader == "" {
		return errors.New("missing Stripe-Signature header")
	}

	var timestamp int64
	var v1Sigs []string
	for _, part := range strings.Split(sigHeader, ",") {
		part = strings.TrimSpace(part)
		kv := strings.SplitN(part, "=", 2)
		if len(kv) != 2 {
			continue
		}
		k := strings.TrimSpace(kv[0])
		v := strings.TrimSpace(kv[1])
		switch k {
		case "t":
			ts, err := strconv.ParseInt(v, 10, 64)
			if err != nil || ts <= 0 {
				return errors.New("invalid Stripe-Signature timestamp")
			}
			timestamp = ts
		case "v1":
			if v != "" {
				v1Sigs = append(v1Sigs, v)
			}
		}
	}

	if timestamp == 0 || len(v1Sigs) == 0 {
		return errors.New("incomplete Stripe-Signature header")
	}

	diff := math.Abs(float64(now.Unix() - timestamp))
	if diff > stripeWebhookToleranceSec {
		return errors.New("Stripe-Signature timestamp outside replay tolerance")
	}

	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(strconv.FormatInt(timestamp, 10)))
	mac.Write([]byte("."))
	mac.Write(payload)
	expected := mac.Sum(nil)

	for _, sigHex := range v1Sigs {
		decoded, err := hex.DecodeString(sigHex)
		if err != nil {
			continue
		}
		if hmac.Equal(decoded, expected) {
			return nil
		}
	}
	return errors.New("Stripe-Signature verification failed")
}

func createStripePaymentIntent(
	ctx context.Context,
	playerID int,
	bundle *models.SpaceBucksBundle,
) (intentID string, clientSecret string, err error) {
	secretKey := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	if secretKey == "" {
		return "", "", errors.New("Stripe is not configured on this server")
	}

	form := url.Values{}
	form.Set("amount", strconv.FormatInt(bundle.USDCents, 10))
	form.Set("currency", "usd")
	form.Set("automatic_payment_methods[enabled]", "true")
	form.Set("description", fmt.Sprintf("Space Bucks Top-Up: %s", bundle.DisplayName))
	form.Set("metadata[player_id]", strconv.Itoa(playerID))
	form.Set("metadata[bundle_slug]", bundle.Slug)
	form.Set("metadata[space_bucks_cents]", strconv.FormatInt(bundle.SpaceBucksCents+bundle.BonusCents, 10))

	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		"https://api.stripe.com/v1/payment_intents",
		strings.NewReader(form.Encode()),
	)
	if err != nil {
		return "", "", err
	}
	req.Header.Set("Authorization", "Bearer "+secretKey)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := stripeHTTPClient.Do(req)
	if err != nil {
		return "", "", fmt.Errorf("stripe request failed: %w", err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", "", fmt.Errorf("stripe API error (HTTP %d): %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var parsed struct {
		ID           string `json:"id"`
		ClientSecret string `json:"client_secret"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil || parsed.ID == "" || parsed.ClientSecret == "" {
		return "", "", errors.New("malformed PaymentIntent response from Stripe")
	}
	return parsed.ID, parsed.ClientSecret, nil
}

// ============================================================================
// Space Bucks Wallet & Stripe Top-Up Handlers
// ============================================================================

// GetMyWalletHandler serves GET /api/wallet/me.
func GetMyWalletHandler(w http.ResponseWriter, r *http.Request) {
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
	summary, err := db.GetPlayerWalletSummary(claims.PlayerID, limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	summary.StripeEnabled = isStripeConfigured()

	writeJSON(w, summary)
}

// GetSpaceBucksBundlesHandler serves GET /api/wallet/bundles.
func GetSpaceBucksBundlesHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	bundles, err := db.ListSpaceBucksBundles(false)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"bundles":       bundles,
		"stripeEnabled": isStripeConfigured(),
		"publishableKey": strings.TrimSpace(os.Getenv("STRIPE_PUBLISHABLE_KEY")),
	})
}

// GetMyTopupOrdersHandler serves GET /api/wallet/topups.
func GetMyTopupOrdersHandler(w http.ResponseWriter, r *http.Request) {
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
	orders, err := db.ListPlayerTopupOrders(claims.PlayerID, limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"orders": orders})
}

// CreateSpaceBucksStripeSessionHandler serves POST /api/wallet/topup/stripe-session.
func CreateSpaceBucksStripeSessionHandler(w http.ResponseWriter, r *http.Request) {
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
	if !enforceRateLimit(w, checkoutRateLimiter, rateLimitKeyForPlayer("topup", claims.PlayerID)) {
		return
	}
	if !isStripeConfigured() {
		http.Error(w, "Stripe real-money Space Bucks top-ups are not enabled on this server yet", http.StatusServiceUnavailable)
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxStoreJSONBytes)
	var req models.TopupStripeSessionRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	bundle, err := db.GetSpaceBucksBundleBySlug(req.BundleSlug)
	if errors.Is(err, db.ErrBundleNotFound) || !bundle.IsActive {
		http.Error(w, "Selected Space Bucks bundle is not available", http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	piID, clientSecret, err := createStripePaymentIntent(r.Context(), claims.PlayerID, bundle)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}

	ord, err := db.CreatePendingSpaceBucksTopupTx(claims.PlayerID, bundle, piID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(models.TopupStripeSessionResponse{
		TopupOrderID:    ord.ID,
		ClientSecret:    clientSecret,
		USDCents:        ord.USDCents,
		SpaceBucksCents: ord.SpaceBucksCents,
	})
}

// StripeWebhookHandler serves POST /api/webhooks/stripe (SEC-02: authoritative Space Bucks minting).
func StripeWebhookHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 512*1024)
	payload, err := io.ReadAll(r.Body)
	if err != nil {
		http.Error(w, "Failed to read webhook body", http.StatusBadRequest)
		return
	}

	secret := strings.TrimSpace(os.Getenv("STRIPE_WEBHOOK_SECRET"))
	if err := verifyStripeWebhookSignature(payload, r.Header.Get("Stripe-Signature"), secret, time.Now()); err != nil {
		http.Error(w, "Invalid Stripe signature: "+err.Error(), http.StatusBadRequest)
		return
	}

	var event struct {
		ID   string `json:"id"`
		Type string `json:"type"`
		Data struct {
			Object struct {
				ID string `json:"id"`
			} `json:"object"`
		} `json:"data"`
	}
	if err := json.Unmarshal(payload, &event); err != nil || event.ID == "" || event.Type == "" {
		http.Error(w, "Malformed Stripe event payload", http.StatusBadRequest)
		return
	}

	switch event.Type {
	case "payment_intent.succeeded":
		if event.Data.Object.ID != "" {
			if _, _, err := db.FinalizeSpaceBucksTopupWebhookTx(event.ID, event.Type, event.Data.Object.ID); err != nil {
				http.Error(w, "Failed to finalize Space Bucks top-up: "+err.Error(), http.StatusInternalServerError)
				return
			}
		}
	case "payment_intent.payment_failed", "payment_intent.canceled":
		if event.Data.Object.ID != "" {
			if err := db.CancelSpaceBucksTopupWebhookTx(event.ID, event.Type, event.Data.Object.ID); err != nil {
				http.Error(w, "Failed to cancel top-up: "+err.Error(), http.StatusInternalServerError)
				return
			}
		}
	}

	writeJSON(w, map[string]any{"received": true})
}

// ============================================================================
// Super-Admin Space Bucks Regulation Handlers (STRICTLY requireSuperAdmin)
// ============================================================================

// SuperAdminAdjustWalletHandler serves POST /api/admin/wallet/adjust.
func SuperAdminAdjustWalletHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireSuperAdmin(w, r)
	if !ok {
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxStoreJSONBytes)
	var req models.SuperAdminWalletAdjustRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	nextBal, entry, err := db.SuperAdminAdjustSpaceBucksTx(
		req.PlayerID, req.DeltaCents, req.Reason, req.Note, claims.PlayerID,
	)
	if errors.Is(err, db.ErrPlayerNotFound) {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"success":      true,
		"playerId":     req.PlayerID,
		"balanceCents": nextBal,
		"entry":        entry,
	})
}

// SuperAdminPlayerWalletHandler serves GET /api/admin/wallet/player?playerId=...
func SuperAdminPlayerWalletHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireSuperAdmin(w, r); !ok {
		return
	}

	pid, err := strconv.Atoi(strings.TrimSpace(r.URL.Query().Get("playerId")))
	if err != nil || pid <= 0 {
		http.Error(w, "Valid playerId query parameter required", http.StatusBadRequest)
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	summary, err := db.GetPlayerWalletSummary(pid, limit)
	if errors.Is(err, db.ErrPlayerNotFound) {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	summary.StripeEnabled = isStripeConfigured()

	writeJSON(w, summary)
}

// SuperAdminSpaceBucksBundlesHandler serves GET/POST/DELETE /api/admin/wallet/bundles.
func SuperAdminSpaceBucksBundlesHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireSuperAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case http.MethodGet:
		bundles, err := db.ListSpaceBucksBundles(true)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"bundles":       bundles,
			"stripeEnabled": isStripeConfigured(),
		})

	case http.MethodPost:
		r.Body = http.MaxBytesReader(w, r.Body, maxStoreJSONBytes)
		var req models.SpaceBucksBundle
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		saved, err := db.UpsertSpaceBucksBundle(req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, saved)

	case http.MethodDelete:
		slug := strings.TrimSpace(r.URL.Query().Get("slug"))
		if slug == "" {
			http.Error(w, "slug query parameter required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteSpaceBucksBundle(slug); err != nil {
			if errors.Is(err, db.ErrBundleNotFound) {
				http.Error(w, err.Error(), http.StatusNotFound)
				return
			}
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"success": true, "slug": slug})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// SuperAdminTopupOrdersHandler serves GET /api/admin/wallet/topups.
func SuperAdminTopupOrdersHandler(w http.ResponseWriter, r *http.Request) {
	enableCORSForRequest(w, r)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireSuperAdmin(w, r); !ok {
		return
	}

	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	orders, err := db.ListAllTopupOrdersAdmin(limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"orders": orders})
}

// ============================================================================
// Storefront Public / Player Handlers (Pilots & Pilot Card Packs)
// ============================================================================

