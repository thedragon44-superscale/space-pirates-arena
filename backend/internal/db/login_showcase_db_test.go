package db

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"space-pirates-arena-server/internal/models"
)

func TestValidateLoginShowcaseConfig_DefaultsPass(t *testing.T) {
	cfg := models.DefaultLoginShowcaseConfig()
	assetIDs, err := ValidateLoginShowcaseConfig(&cfg)
	if err != nil {
		t.Fatalf("expected default config to be valid, got error: %v", err)
	}
	if len(assetIDs) != 0 {
		t.Fatalf("expected 0 asset IDs in default config, got %v", assetIDs)
	}
	if len(cfg.HeroSlides) != 5 {
		t.Fatalf("expected 5 default hero slides, got %d", len(cfg.HeroSlides))
	}
	if len(cfg.WildCard.Crests) != 0 {
		t.Fatalf("expected 0 default crests (no hardcoded factions), got %d", len(cfg.WildCard.Crests))
	}
}

func TestValidateLoginShowcaseConfig_NormalizesAndExtractsAssetIDs(t *testing.T) {
	cfg := models.DefaultLoginShowcaseConfig()
	cfg.HeroSlides = []models.LoginHeroSlide{
		{
			ID:        "  slide-a ",
			AssetID:   " 42 ",
			TabLabel:  "  Fleet Docker ",
			SubTag:    " Bay Staging ",
			Kicker:    " MECHANIC 01 ",
			Headline:  " SLOT PILOTS ",
			Caption:   " Caption text ",
			SortOrder: 0,
			Enabled:   true,
		},
	}
	cfg.WildCard.FallbackAssetID = " 99 "
	cfg.WildCard.Crests = []models.LoginCrestItem{
		{
			ID:          " crest-a ",
			AssetID:     "7",
			Code:        " iun ",
			Name:        " Solaria-Prime ",
			Caption:     " Shield crest ",
			AccentColor: " #38BDF8 ",
			SortOrder:   0,
			Enabled:     true,
		},
		{
			ID:          "crest-b",
			AssetID:     "42",
			Code:        "nub",
			Name:        "Nebula",
			Caption:     "",
			AccentColor: "",
			SortOrder:   1,
			Enabled:     true,
		},
	}

	ids, err := ValidateLoginShowcaseConfig(&cfg)
	if err != nil {
		t.Fatalf("unexpected validation error: %v", err)
	}
	if len(ids) != 3 || ids[0] != 7 || ids[1] != 42 || ids[2] != 99 {
		t.Fatalf("expected deduplicated sorted asset IDs [7 42 99], got %v", ids)
	}
	if cfg.WildCard.FallbackAssetID != "99" {
		t.Fatalf("expected normalized fallbackAssetId \"99\", got %q", cfg.WildCard.FallbackAssetID)
	}
	if cfg.WildCard.Crests[0].Code != "IUN" {
		t.Fatalf("expected uppercase code IUN, got %q", cfg.WildCard.Crests[0].Code)
	}
	if cfg.WildCard.Crests[0].AccentColor != "#38bdf8" {
		t.Fatalf("expected lowercase hex #38bdf8, got %q", cfg.WildCard.Crests[0].AccentColor)
	}
	if cfg.WildCard.Crests[1].AccentColor != "#38bdf8" {
		t.Fatalf("expected blank accentColor to default to #38bdf8, got %q", cfg.WildCard.Crests[1].AccentColor)
	}
}

func TestValidateLoginShowcaseConfig_EnforcesLimitsAndFormats(t *testing.T) {
	makeValid := func() models.LoginShowcaseConfig {
		cfg := models.DefaultLoginShowcaseConfig()
		cfg.WildCard.Crests = []models.LoginCrestItem{
			{
				ID:          "crest-1",
				AssetID:     "",
				Code:        "IUN",
				Name:        "Solaria-Prime",
				Caption:     "Test crest",
				AccentColor: "#38bdf8",
				SortOrder:   0,
				Enabled:     true,
			},
		}
		return cfg
	}

	cases := []struct {
		name   string
		mutate func(c *models.LoginShowcaseConfig)
	}{
		{
			name: "tabLabel over 18 chars",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.HeroSlides[0].TabLabel = strings.Repeat("A", models.MaxSlideTabLabelLen+1)
			},
		},
		{
			name: "subTag over 24 chars",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.HeroSlides[0].SubTag = strings.Repeat("B", models.MaxSlideSubTagLen+1)
			},
		},
		{
			name: "kicker over 36 chars",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.HeroSlides[0].Kicker = strings.Repeat("C", models.MaxSlideKickerLen+1)
			},
		},
		{
			name: "headline over 52 chars",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.HeroSlides[0].Headline = strings.Repeat("D", models.MaxSlideHeadlineLen+1)
			},
		},
		{
			name: "caption over 140 chars",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.HeroSlides[0].Caption = strings.Repeat("E", models.MaxSlideCaptionLen+1)
			},
		},
		{
			name: "non-numeric slide assetId",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.HeroSlides[0].AssetID = "not-a-number"
			},
		},
		{
			name: "duplicate slide id",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.HeroSlides[1].ID = c.HeroSlides[0].ID
			},
		},
		{
			name: "crest code over 6 chars",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.WildCard.Crests[0].Code = "TOOLONG"
			},
		},
		{
			name: "crest name over 28 chars",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.WildCard.Crests[0].Name = strings.Repeat("N", models.MaxCrestNameLen+1)
			},
		},
		{
			name: "crest caption over 100 chars",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.WildCard.Crests[0].Caption = strings.Repeat("X", models.MaxCrestCaptionLen+1)
			},
		},
		{
			name: "invalid hex accentColor",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.WildCard.Crests[0].AccentColor = "cyan"
			},
		},
		{
			name: "zero crest assetId",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.WildCard.Crests[0].AssetID = "0"
			},
		},
		{
			name: "invalid wildCard fallbackAssetId",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.WildCard.FallbackAssetID = "bad-id"
			},
		},
		{
			name: "too many hero slides",
			mutate: func(c *models.LoginShowcaseConfig) {
				c.HeroSlides = make([]models.LoginHeroSlide, models.MaxLoginHeroSlides+1)
				for i := range c.HeroSlides {
					c.HeroSlides[i] = models.LoginHeroSlide{
						ID:       "s" + strings.Repeat("x", i+1),
						TabLabel: "Tab",
						Headline: "Head",
					}
				}
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			cfg := makeValid()
			tc.mutate(&cfg)
			_, err := ValidateLoginShowcaseConfig(&cfg)
			if err == nil {
				t.Fatalf("expected validation error for %q, got nil", tc.name)
			}
			if !errors.Is(err, ErrLoginShowcaseValidation) {
				t.Fatalf("expected ErrLoginShowcaseValidation, got %v", err)
			}
		})
	}
}

func TestBuildPublicAndAdminLoginShowcase_FilterSortAndResolve(t *testing.T) {
	cfg := models.LoginShowcaseConfig{
		IssueLabel:  "SPA // ISSUE 09",
		MastheadTag: "OPEN BETA DOSSIER",
		UpdatedAt:   "2026-12-24T00:00:00Z",
		Version:     3,
		HeroSlides: []models.LoginHeroSlide{
			{ID: "s-late", AssetID: "10", TabLabel: "Late", Headline: "H2", SortOrder: 2, Enabled: true},
			{ID: "s-off", AssetID: "11", TabLabel: "Hidden", Headline: "H0", SortOrder: 0, Enabled: false},
			{ID: "s-first", AssetID: "12", TabLabel: "First", Headline: "H1", SortOrder: 1, Enabled: true},
		},
		WildCard: models.LoginWildCardConfig{
			Title:           "CRESTS",
			FallbackAssetID: "10",
			Crests: []models.LoginCrestItem{
				{ID: "c2", AssetID: "20", Code: "NUB", Name: "Nebula", AccentColor: "#f59e0b", SortOrder: 5, Enabled: true},
				{ID: "c-off", AssetID: "20", Code: "OFF", Name: "Disabled", AccentColor: "#10b981", SortOrder: 0, Enabled: false},
				{ID: "c1", AssetID: "", Code: "IUN", Name: "Solaria", AccentColor: "#38bdf8", SortOrder: 1, Enabled: true},
			},
		},
	}

	assets := map[int]NarrativeAssetMediaPaths{
		10: {FilePath: "/assets/narrative/backdrops/late.webp", ThumbnailPath: "/assets/narrative/thumbs/late.webp", Category: "backdrop"},
		11: {FilePath: "/assets/narrative/backdrops/off.webp", ThumbnailPath: "", Category: "backdrop"},
		12: {FilePath: "/assets/narrative/backdrops/first.webp", ThumbnailPath: "", Category: "backdrop"},
		20: {FilePath: "/assets/narrative/portraits/nub.webp", ThumbnailPath: "/assets/narrative/thumbs/nub.webp", Category: "portrait"},
	}

	pub := BuildPublicLoginShowcase(cfg, assets)
	if len(pub.HeroSlides) != 2 {
		t.Fatalf("expected 2 enabled public slides, got %d", len(pub.HeroSlides))
	}
	if pub.HeroSlides[0].ID != "s-first" || pub.HeroSlides[1].ID != "s-late" {
		t.Fatalf("unexpected public slide order: %+v", pub.HeroSlides)
	}
	if pub.HeroSlides[0].ImageURL != "/assets/narrative/backdrops/first.webp" ||
		pub.HeroSlides[0].ThumbnailURL != "/assets/narrative/backdrops/first.webp" {
		t.Fatalf("expected thumbnail fallback to filePath, got image=%q thumb=%q", pub.HeroSlides[0].ImageURL, pub.HeroSlides[0].ThumbnailURL)
	}
	if pub.HeroSlides[1].ThumbnailURL != "/assets/narrative/thumbs/late.webp" {
		t.Fatalf("expected dedicated thumbnail URL, got %q", pub.HeroSlides[1].ThumbnailURL)
	}

	if len(pub.WildCard.Crests) != 2 {
		t.Fatalf("expected 2 enabled public crests, got %d", len(pub.WildCard.Crests))
	}
	if pub.WildCard.FallbackImageURL != "/assets/narrative/backdrops/late.webp" {
		t.Fatalf("expected resolved fallbackImageUrl, got %q", pub.WildCard.FallbackImageURL)
	}
	if pub.WildCard.Crests[0].Code != "IUN" || pub.WildCard.Crests[0].ImageURL != "" {
		t.Fatalf("expected IUN first with empty imageUrl, got %+v", pub.WildCard.Crests[0])
	}
	if pub.WildCard.Crests[1].Code != "NUB" || pub.WildCard.Crests[1].ImageURL != "/assets/narrative/portraits/nub.webp" {
		t.Fatalf("expected NUB second with resolved imageUrl, got %+v", pub.WildCard.Crests[1])
	}

	adm := BuildAdminLoginShowcase(cfg, assets)
	if len(adm.HeroSlides) != 3 || adm.HeroSlides[0].ID != "s-off" {
		t.Fatalf("expected admin payload to retain disabled slide sorted first, got %+v", adm.HeroSlides)
	}
	if len(adm.WildCard.Crests) != 3 || adm.WildCard.Crests[0].ID != "c-off" {
		t.Fatalf("expected admin payload to retain disabled crest sorted first, got %+v", adm.WildCard.Crests)
	}
}

func TestMigration048_IdempotentAndValidSeedJSON(t *testing.T) {
	migPath := filepath.Join("..", "..", "migrations", "048_login_showcase_config.sql")
	raw, err := os.ReadFile(migPath)
	if err != nil {
		t.Fatalf("failed to read migration %s: %v", migPath, err)
	}
	sqlText := string(raw)
	for _, needle := range []string{
		"CREATE TABLE IF NOT EXISTS public.login_showcase_config",
		"ON CONFLICT (id) DO NOTHING",
	} {
		if !strings.Contains(sqlText, needle) {
			t.Fatalf("migration missing required idempotency clause %q", needle)
		}
	}

	start := strings.Index(sqlText, "'{")
	end := strings.Index(sqlText, "}'::jsonb")
	if start < 0 || end < 0 || end <= start {
		t.Fatalf("could not locate seeded JSON literal in migration")
	}
	jsonPayload := sqlText[start+1 : end+1]
	var seeded models.LoginShowcaseConfig
	if err := json.Unmarshal([]byte(jsonPayload), &seeded); err != nil {
		t.Fatalf("seeded JSON in migration is invalid: %v", err)
	}
	if _, err := ValidateLoginShowcaseConfig(&seeded); err != nil {
		t.Fatalf("seeded JSON failed validation: %v", err)
	}
}
