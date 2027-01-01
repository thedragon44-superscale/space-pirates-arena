package db

import (
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"

	"space-pirates-arena-server/internal/models"
)

func TestNarrativeDraftSlugClampsTo160(t *testing.T) {
	t.Run("short ascii slug preserves full prefix and suffix", func(t *testing.T) {
		got := buildNarrativeDraftSlug("corsair_flagship_portrait", 42, 12345)
		want := "corsair_flagship_portrait__d42_12345"
		if got != want {
			t.Fatalf("got %q, want %q", got, want)
		}
		if len(got) > maxNarrativeAssetSlugLen {
			t.Fatalf("length %d exceeds %d", len(got), maxNarrativeAssetSlugLen)
		}
	})

	t.Run("long ascii slug clamps to 160 while preserving suffix", func(t *testing.T) {
		longBase := strings.Repeat("a", 220)
		got := buildNarrativeDraftSlug(longBase, 999, 54321)
		suffix := "__d999_54321"
		if !strings.HasSuffix(got, suffix) {
			t.Fatalf("slug %q missing expected suffix %q", got, suffix)
		}
		if len(got) > maxNarrativeAssetSlugLen || utf8.RuneCountInString(got) > maxNarrativeAssetSlugLen {
			t.Fatalf("slug length bytes=%d runes=%d exceeds %d", len(got), utf8.RuneCountInString(got), maxNarrativeAssetSlugLen)
		}
	})

	t.Run("repeated draft cloning never overflows 160", func(t *testing.T) {
		slug := strings.Repeat("sector_alpha_", 12)
		for i := 0; i < 8; i++ {
			slug = buildNarrativeDraftSlug(slug, 7+i, int64(10000+i))
			suffix := fmt.Sprintf("__d%d_%d", 7+i, 10000+i)
			if len(slug) > maxNarrativeAssetSlugLen || utf8.RuneCountInString(slug) > maxNarrativeAssetSlugLen {
				t.Fatalf("iteration %d overflowed: len=%d", i, len(slug))
			}
			if !strings.HasSuffix(slug, suffix) {
				t.Fatalf("iteration %d missing suffix token %q in %q", i, suffix, slug)
			}
		}
	})

	t.Run("multi-byte UTF-8 slug clamps cleanly without splitting runes", func(t *testing.T) {
		// 3-byte CJK runes + 4-byte emoji runes well over 160 bytes
		utf8Base := strings.Repeat("星艦", 40) + strings.Repeat("🚀", 20)
		got := buildNarrativeDraftSlug(utf8Base, 123, 98765)
		suffix := "__d123_98765"
		if !utf8.ValidString(got) {
			t.Fatalf("slug is not valid UTF-8: %q", got)
		}
		if !strings.HasSuffix(got, suffix) {
			t.Fatalf("slug %q missing expected suffix %q", got, suffix)
		}
		if len(got) > maxNarrativeAssetSlugLen {
			t.Fatalf("slug byte length %d exceeds %d", len(got), maxNarrativeAssetSlugLen)
		}
		if utf8.RuneCountInString(got) > maxNarrativeAssetSlugLen {
			t.Fatalf("slug rune count %d exceeds %d", utf8.RuneCountInString(got), maxNarrativeAssetSlugLen)
		}
	})
}

func TestLoginShowcaseCacheGenGuard(t *testing.T) {
	origConn := Conn
	Conn = nil
	t.Cleanup(func() {
		Conn = origConn
		InvalidateLoginShowcaseCache()
	})

	loginShowcaseMu.RLock()
	gen0 := loginShowcaseGen
	loginShowcaseMu.RUnlock()

	InvalidateLoginShowcaseCache()

	loginShowcaseMu.RLock()
	gen1 := loginShowcaseGen
	loadedAfterInv := loginShowcaseLoaded
	cachedAssetsAfterInv := loginShowcaseAssetCached
	loginShowcaseMu.RUnlock()

	if gen1 != gen0+1 {
		t.Fatalf("InvalidateLoginShowcaseCache did not increment gen: got %d, want %d", gen1, gen0+1)
	}
	if loadedAfterInv {
		t.Fatalf("expected loginShowcaseLoaded=false after invalidation")
	}
	if cachedAssetsAfterInv == nil {
		t.Fatalf("InvalidateLoginShowcaseCache must not nil loginShowcaseAssetCached")
	}

	// Reload with Conn == nil (default fallback) and confirm non-nil assetMap.
	cfg, assets, err := ensureLoginShowcaseCacheLoaded()
	if err != nil {
		t.Fatalf("ensureLoginShowcaseCacheLoaded unexpected error: %v", err)
	}
	if assets == nil {
		t.Fatalf("ensureLoginShowcaseCacheLoaded returned nil assetMap")
	}
	if cfg.IssueLabel == "" {
		t.Fatalf("expected default IssueLabel to be populated")
	}

	// Simulate mid-flight invalidation: stale generation must not overwrite cache.
	staleGen := gen1
	InvalidateLoginShowcaseCache()
	staleCfg := models.LoginShowcaseConfig{IssueLabel: "STALE_ISSUE"}
	if committed := commitLoginShowcaseCacheIfCurrent(staleGen, staleCfg, map[int]NarrativeAssetMediaPaths{}); committed {
		t.Fatalf("stale generation %d should not have committed after invalidation", staleGen)
	}

	// Current generation commits cleanly and converts nil asset map to non-nil.
	loginShowcaseMu.RLock()
	curGen := loginShowcaseGen
	loginShowcaseMu.RUnlock()

	freshCfg := models.LoginShowcaseConfig{IssueLabel: "FRESH_ISSUE"}
	if committed := commitLoginShowcaseCacheIfCurrent(curGen, freshCfg, nil); !committed {
		t.Fatalf("current generation %d failed to commit", curGen)
	}

	gotCfg, gotAssets, err := ensureLoginShowcaseCacheLoaded()
	if err != nil {
		t.Fatalf("ensureLoginShowcaseCacheLoaded after commit error: %v", err)
	}
	if gotCfg.IssueLabel != "FRESH_ISSUE" {
		t.Fatalf("got IssueLabel %q, want FRESH_ISSUE", gotCfg.IssueLabel)
	}
	if gotAssets == nil {
		t.Fatalf("expected non-nil assetMap from cached read")
	}
}
