package models

import (
	"strings"
	"testing"
)

func TestUnitStatModifiersDuplicateRejectionAndProjType(t *testing.T) {
	// 1. Registry contains exactly 58 live variables and excludes removed legacy booleans.
	reg := GetUnitStatModifierRegistry()
	if len(reg) != 58 {
		t.Fatalf("expected 58 unit stat modifier variables, got %d", len(reg))
	}
	for _, removed := range []string{
		"ext.rearHullBoostScalingEnabled",
		"ext.frontQuadrantWeaponInterlock",
		"ext.aftQuadrantPropulsionPenalty",
	} {
		if _, ok := LookupUnitStatVarMeta(removed); ok {
			t.Fatalf("removed non-existent variable %q should not be in registry", removed)
		}
	}

	// 2. Duplicate varKey is rejected for both perks and skills.
	dupMods := []UnitStatModifier{
		{VarKey: "speed", Op: ModOpPercent, Value: 0.10},
		{VarKey: "speed", Op: ModOpFlat, Value: 0.5},
	}
	if _, err := ValidateAndNormalizeUnitModifiers(dupMods, "perk"); err == nil || !strings.Contains(err.Error(), "duplicate") {
		t.Fatalf("expected duplicate varKey error on perk, got err=%v", err)
	}
	if _, err := ValidateAndNormalizeUnitModifiers(dupMods, "skill"); err == nil || !strings.Contains(err.Error(), "duplicate") {
		t.Fatalf("expected duplicate varKey error on skill, got err=%v", err)
	}

	// 3. All 12 canonical projType values are accepted on perks.
	allProjTypes := []string{
		"laser", "rotary", "ion", "railgun", "torpedo", "cryo",
		"plasma", "flak", "vortex_mine", "phase_dart", "nanite_pod", "none",
	}
	for _, pt := range allProjTypes {
		out, err := ValidateAndNormalizeUnitModifiers([]UnitStatModifier{
			{VarKey: "projType", Op: ModOpEnum, StringValue: pt},
		}, "perk")
		if err != nil {
			t.Fatalf("expected perk projType=%q to be valid, got err=%v", pt, err)
		}
		if len(out) != 1 || out[0].StringValue != pt {
			t.Fatalf("unexpected normalized output for projType=%q: %+v", pt, out)
		}
	}

	// 4. projType is PerkOnly and rejected on skills.
	if _, err := ValidateAndNormalizeUnitModifiers([]UnitStatModifier{
		{VarKey: "projType", Op: ModOpEnum, StringValue: "plasma"},
	}, "skill"); err == nil || !strings.Contains(err.Error(), "only valid on perks") {
		t.Fatalf("expected projType to be rejected on skill (PerkOnly), got err=%v", err)
	}
}
