package db

import (
	"strings"
	"testing"

	"space-pirates-arena-server/internal/models"
)

func TestDoctrineMacroCompatibilityWithCustomCompatibleMacros(t *testing.T) {
	// 1. Custom compatible_macros overrides built-in targeting compatibility:
	//    enemy_base normally contradicts combat_skirmish, but custom list allows it and rejects unlisted attack_enemy_base.
	customTargeting := []string{"combat_skirmish", "home_defense"} // includes legacy alias
	if !isCatalogDoctrineCompatibleWithMacro("targeting", "combat_skirmish", "enemy_base", "", customTargeting) {
		t.Fatalf("expected custom compatible_macros to allow targeting=enemy_base under combat_skirmish")
	}
	if !isCatalogDoctrineCompatibleWithMacro("targeting", "defend_ally_base", "enemy_base", "", customTargeting) {
		t.Fatalf("expected legacy alias home_defense in compatible_macros to match canonical defend_ally_base")
	}
	if isCatalogDoctrineCompatibleWithMacro("targeting", "attack_enemy_base", "enemy_base", "", customTargeting) {
		t.Fatalf("expected unlisted macro attack_enemy_base to be rejected when custom compatible_macros is non-empty")
	}

	// 2. Custom compatible_macros overrides built-in tactical compatibility:
	//    screen_intercept normally contradicts attack_enemy_base, but custom list allows it and rejects unlisted defend_ally_base.
	customTactical := []string{"base_siege"} // legacy alias for attack_enemy_base
	if !isCatalogDoctrineCompatibleWithMacro("tactical", "attack_enemy_base", "", "screen_intercept", customTactical) {
		t.Fatalf("expected custom compatible_macros (base_siege) to allow screen_intercept under attack_enemy_base")
	}
	if isCatalogDoctrineCompatibleWithMacro("tactical", "defend_ally_base", "", "screen_intercept", customTactical) {
		t.Fatalf("expected unlisted defend_ally_base to be rejected when custom compatible_macros is non-empty")
	}

	// 3. Empty compatible_macros falls back to built-in rules.
	if !isCatalogDoctrineCompatibleWithMacro("targeting", "attack_enemy_base", "enemy_base", "", nil) {
		t.Fatalf("expected built-in fallback to allow targeting=enemy_base under attack_enemy_base")
	}
	if isCatalogDoctrineCompatibleWithMacro("targeting", "combat_skirmish", "enemy_base", "", nil) {
		t.Fatalf("expected built-in fallback to reject targeting=enemy_base under combat_skirmish")
	}
	if !isCatalogDoctrineCompatibleWithMacro("tactical", "defend_ally_base", "", "screen_intercept", []string{}) {
		t.Fatalf("expected built-in fallback to allow screen_intercept under defend_ally_base")
	}
	if isCatalogDoctrineCompatibleWithMacro("tactical", "attack_enemy_base", "", "screen_intercept", []string{}) {
		t.Fatalf("expected built-in fallback to reject screen_intercept under attack_enemy_base")
	}
}

func TestDraftCosmeticKitForkAndMergePreservesLiveKit(t *testing.T) {
	authorID := 42
	liveKitID := 17
	liveKit := models.SPACosmeticKit{
		ID:           liveKitID,
		WireID:       7,
		Slug:         "admiral_vanguard_signature_kit_" + strings.Repeat("x", 80),
		DisplayName:  "Vanguard Signature",
		PrimaryHex:   "#112233",
		SecondaryHex: "#445566",
		IsActive:     true,
		DraftMeta:    models.DraftMeta{IsPublished: true},
	}

	// Draft edit payload targeting liveKitID must fork into an unpublished draft row (ID=0, WireID=0, BaseID=&liveKitID).
	editedPayload := liveKit
	editedPayload.PrimaryHex = "#ff00aa"
	editedPayload.DisplayName = "Vanguard Signature (Draft)"

	forked := buildDraftCosmeticKitFork(
		editedPayload,
		liveKit.ID,
		liveKit.Slug,
		&authorID,
		true,
		99,
		1735689600123456,
	)

	if forked.ID != 0 {
		t.Fatalf("expected forked draft kit ID=0 (must never overwrite live ID %d), got %d", liveKitID, forked.ID)
	}
	if forked.WireID != 0 {
		t.Fatalf("expected forked draft kit WireID=0 for fresh allocation, got %d", forked.WireID)
	}
	if forked.IsPublished {
		t.Fatalf("expected forked draft kit IsPublished=false")
	}
	if !forked.IsSandboxActive {
		t.Fatalf("expected forked draft kit to inherit IsSandboxActive=true")
	}
	if forked.BaseID == nil || *forked.BaseID != liveKitID {
		t.Fatalf("expected forked draft kit BaseID=%d, got %v", liveKitID, forked.BaseID)
	}
	if forked.AuthorID == nil || *forked.AuthorID != authorID {
		t.Fatalf("expected forked draft kit AuthorID=%d, got %v", authorID, forked.AuthorID)
	}
	if forked.Slug == liveKit.Slug || len(forked.Slug) > maxDraftCosmeticKitSlugLen {
		t.Fatalf("expected unique clamped draft slug (<=%d chars), got len=%d slug=%q", maxDraftCosmeticKitSlugLen, len(forked.Slug), forked.Slug)
	}
	if forked.PrimaryHex != "#ff00aa" {
		t.Fatalf("expected forked kit to preserve edited PrimaryHex, got %q", forked.PrimaryHex)
	}

	// Merging the draft kit back into live preserves live ID, WireID, Slug, and marks published.
	merged := mergeDraftCosmeticKitIntoLive(forked, liveKit)
	if merged.ID != liveKit.ID || merged.WireID != liveKit.WireID || merged.Slug != liveKit.Slug {
		t.Fatalf("expected merged kit to preserve live identity (id=%d wire=%d slug=%q), got (id=%d wire=%d slug=%q)",
			liveKit.ID, liveKit.WireID, liveKit.Slug, merged.ID, merged.WireID, merged.Slug)
	}
	if !merged.IsPublished || merged.IsSandboxActive || merged.BaseID != nil {
		t.Fatalf("expected merged kit IsPublished=true, IsSandboxActive=false, BaseID=nil; got pub=%v sb=%v base=%v",
			merged.IsPublished, merged.IsSandboxActive, merged.BaseID)
	}
	if merged.PrimaryHex != "#ff00aa" || merged.DisplayName != "Vanguard Signature" {
		t.Fatalf("expected merged kit to copy edited visual fields and strip (Draft) suffix, got hex=%q name=%q",
			merged.PrimaryHex, merged.DisplayName)
	}
}
