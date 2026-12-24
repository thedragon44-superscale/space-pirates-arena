package db

import (
	"testing"
	"time"

	"space-pirates-arena-server/internal/models"
)

func TestComputeStoreTotals_ExactIntegerCents(t *testing.T) {
	// BUG-06 regression: $19.99 must equal exactly 1999 cents, never 1998.
	sub, disc, total, err := ComputeStoreTotals([]StorePriceLine{
		{UnitPriceCents: 1999, Quantity: 1},
	}, 0)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if sub != 1999 || disc != 0 || total != 1999 {
		t.Fatalf("expected 1999/0/1999, got %d/%d/%d", sub, disc, total)
	}

	// ROUND_HALF_UP check: 15% of 999 cents = 149.85 -> 150 cents discount -> 849 cents total.
	sub, disc, total, err = ComputeStoreTotals([]StorePriceLine{
		{UnitPriceCents: 999, Quantity: 1},
	}, 15)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if sub != 999 || disc != 150 || total != 849 {
		t.Fatalf("expected 999/150/849, got %d/%d/%d", sub, disc, total)
	}

	// 100% discount clamps total safely to 0 (never negative).
	sub, disc, total, err = ComputeStoreTotals([]StorePriceLine{
		{UnitPriceCents: 1250, Quantity: 2},
	}, 100)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if sub != 2500 || disc != 2500 || total != 0 {
		t.Fatalf("expected 2500/2500/0, got %d/%d/%d", sub, disc, total)
	}
}

func TestComputeStoreTotals_RejectsExploitInputs(t *testing.T) {
	// SEC-05: negative quantity, zero quantity, negative price, and >100% discount must all fail.
	cases := []struct {
		name  string
		lines []StorePriceLine
		disc  int16
	}{
		{"empty cart", nil, 0},
		{"negative qty", []StorePriceLine{{UnitPriceCents: 500, Quantity: -5}}, 0},
		{"zero qty", []StorePriceLine{{UnitPriceCents: 500, Quantity: 0}}, 0},
		{"negative price", []StorePriceLine{{UnitPriceCents: -100, Quantity: 1}}, 0},
		{"discount over 100", []StorePriceLine{{UnitPriceCents: 500, Quantity: 1}}, 120},
		{"negative discount", []StorePriceLine{{UnitPriceCents: 500, Quantity: 1}}, -10},
	}

	for _, tc := range cases {
		if _, _, _, err := ComputeStoreTotals(tc.lines, tc.disc); err == nil {
			t.Errorf("case %q: expected error, got nil", tc.name)
		}
	}
}

func TestAggregateCartInputs_MergesDuplicatesAndRejectsInvalid(t *testing.T) {
	out, err := AggregateCartInputs([]models.StoreCartItemInput{
		{ListingID: 5, Quantity: 2},
		{ListingID: 2, Quantity: 1},
		{ListingID: 5, Quantity: 3},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(out) != 2 || out[0].ListingID != 2 || out[0].Quantity != 1 || out[1].ListingID != 5 || out[1].Quantity != 5 {
		t.Fatalf("unexpected aggregated cart: %+v", out)
	}

	if _, err := AggregateCartInputs([]models.StoreCartItemInput{{ListingID: 1, Quantity: -2}}); err == nil {
		t.Fatal("expected negative quantity to be rejected")
	}
	if _, err := AggregateCartInputs([]models.StoreCartItemInput{{ListingID: 1, Quantity: 60}, {ListingID: 1, Quantity: 50}}); err == nil {
		t.Fatal("expected combined quantity > 99 to be rejected")
	}
}

func TestValidatePromoRules(t *testing.T) {
	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	past := now.Add(-1 * time.Hour)
	future := now.Add(24 * time.Hour)
	max5 := 5

	if ok, _ := ValidatePromoRules(&models.StorePromoCode{
		Code: "FLEET20", DiscountPercent: 20, IsActive: true, UsageCount: 4, MaxUses: &max5, ExpiresAt: &future,
	}, now); !ok {
		t.Fatal("expected active unexpired promo under max uses to be valid")
	}

	if ok, _ := ValidatePromoRules(&models.StorePromoCode{
		Code: "MAXED", DiscountPercent: 20, IsActive: true, UsageCount: 5, MaxUses: &max5,
	}, now); ok {
		t.Fatal("expected maxed-out promo to fail")
	}

	if ok, _ := ValidatePromoRules(&models.StorePromoCode{
		Code: "EXPIRED", DiscountPercent: 20, IsActive: true, ExpiresAt: &past,
	}, now); ok {
		t.Fatal("expected expired promo to fail")
	}

	if ok, _ := ValidatePromoRules(&models.StorePromoCode{
		Code: "OFF", DiscountPercent: 20, IsActive: false,
	}, now); ok {
		t.Fatal("expected inactive promo to fail")
	}
}
