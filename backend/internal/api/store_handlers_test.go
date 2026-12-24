package api

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func signStripePayload(secret string, ts int64, payload []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(fmt.Sprintf("%d.", ts)))
	mac.Write(payload)
	return fmt.Sprintf("t=%d,v1=%s", ts, hex.EncodeToString(mac.Sum(nil)))
}

func TestVerifyStripeWebhookSignature(t *testing.T) {
	secret := "whsec_test_space_bucks_secret"
	payload := []byte(`{"id":"evt_123","type":"payment_intent.succeeded"}`)
	now := time.Unix(1766500000, 0)

	validSig := signStripePayload(secret, now.Unix(), payload)
	if err := verifyStripeWebhookSignature(payload, validSig, secret, now); err != nil {
		t.Fatalf("expected valid Stripe signature to pass, got %v", err)
	}

	// Tampered payload must fail
	if err := verifyStripeWebhookSignature([]byte(`{"id":"evt_999"}`), validSig, secret, now); err == nil {
		t.Fatal("expected tampered payload to fail signature verification")
	}

	// Expired timestamp (>5m drift) must fail
	staleSig := signStripePayload(secret, now.Add(-10*time.Minute).Unix(), payload)
	if err := verifyStripeWebhookSignature(payload, staleSig, secret, now); err == nil {
		t.Fatal("expected stale timestamp to fail replay protection")
	}

	// Missing secret must fail
	if err := verifyStripeWebhookSignature(payload, validSig, "", now); err == nil {
		t.Fatal("expected empty secret to fail")
	}
}

func TestStoreProtectedRoutesRejectUnauthenticated(t *testing.T) {
	cases := []struct {
		method  string
		path    string
		handler http.HandlerFunc
	}{
		{http.MethodGet, "/api/wallet/me", GetMyWalletHandler},
		{http.MethodPost, "/api/store/checkout", StoreCheckoutHandler},
		{http.MethodGet, "/api/store/orders", ListMyStoreOrdersHandler},
		{http.MethodGet, "/api/store/orders/1", GetStoreOrderByIDHandler},
		{http.MethodPost, "/api/admin/wallet/adjust", SuperAdminAdjustWalletHandler},
		{http.MethodPost, "/api/admin/store/listings", AdminStoreListingsHandler},
		{http.MethodPatch, "/api/admin/store/listings/featured", AdminStoreFeaturedListingHandler},
	}

	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(`{}`))
		rec := httptest.NewRecorder()
		tc.handler(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Errorf("%s %s without token: expected 401, got %d", tc.method, tc.path, rec.Code)
		}
	}
}

func TestStripeWebhookRejectsUnsignedRequest(t *testing.T) {
	t.Setenv("STRIPE_WEBHOOK_SECRET", "whsec_live_guard")
	req := httptest.NewRequest(http.MethodPost, "/api/webhooks/stripe", strings.NewReader(`{"id":"evt_1","type":"payment_intent.succeeded"}`))
	rec := httptest.NewRecorder()
	StripeWebhookHandler(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for unsigned Stripe webhook, got %d", rec.Code)
	}
}
