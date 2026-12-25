package models

import (
	"encoding/json"
	"testing"
)

func TestDefaultSPADevTuningConfigIsValid(t *testing.T) {
	def := DefaultSPADevTuningConfig()
	if err := ValidateSPADevTuningConfig(def); err != nil {
		t.Fatalf("expected default dev tuning config to be valid, got: %v", err)
	}
}

func TestValidateSPADevTuningBounds(t *testing.T) {
	cases := []struct {
		name      string
		mutate    func(*SPADevTuningConfig)
		wantField string
	}{
		{
			name:      "resolutionScale step",
			mutate:    func(c *SPADevTuningConfig) { c.DisplayDefaults.ResolutionScale = 1.23 },
			wantField: "displayDefaults.resolutionScale",
		},
		{
			name:      "resolutionScale max",
			mutate:    func(c *SPADevTuningConfig) { c.DisplayDefaults.ResolutionScale = 2.05 },
			wantField: "displayDefaults.resolutionScale",
		},
		{
			name:      "dprCap min",
			mutate:    func(c *SPADevTuningConfig) { c.DisplayDefaults.DprCap = 0.7 },
			wantField: "displayDefaults.dprCap",
		},
		{
			name:      "maxCanvasPixels low",
			mutate:    func(c *SPADevTuningConfig) { c.DisplayDefaults.MaxCanvasPixels = 500000 },
			wantField: "displayDefaults.maxCanvasPixels",
		},
		{
			name:      "targetFpsCap disallowed",
			mutate:    func(c *SPADevTuningConfig) { c.DisplayDefaults.TargetFpsCap = 75 },
			wantField: "displayDefaults.targetFpsCap",
		},
		{
			name:      "upscaleSharpen step",
			mutate:    func(c *SPADevTuningConfig) { c.DisplayDefaults.UpscaleSharpen = 0.22 },
			wantField: "displayDefaults.upscaleSharpen",
		},
		{
			name:      "uiScale high",
			mutate:    func(c *SPADevTuningConfig) { c.DisplayDefaults.UiScale = 1.5 },
			wantField: "displayDefaults.uiScale",
		},
		{
			name:      "drs min > max",
			mutate:    func(c *SPADevTuningConfig) { c.DRS.MinScale = 1.5; c.DRS.MaxScale = 1.2 },
			wantField: "drs.minScale",
		},
		{
			name:      "drs cooldown low",
			mutate:    func(c *SPADevTuningConfig) { c.DRS.CooldownMs = 100 },
			wantField: "drs.cooldownMs",
		},
		{
			name:      "particleDensity step",
			mutate:    func(c *SPADevTuningConfig) { c.RenderPasses.ParticleDensity = 0.82 },
			wantField: "renderPasses.particleDensity",
		},
		{
			name:      "decalLimit high",
			mutate:    func(c *SPADevTuningConfig) { c.RenderPasses.DecalLimit = 300 },
			wantField: "renderPasses.decalLimit",
		},
		{
			name:      "maxTextureDim non power of two",
			mutate:    func(c *SPADevTuningConfig) { c.TextureBudgets.MaxTextureDim = 1500 },
			wantField: "textureBudgets.maxTextureDim",
		},
		{
			name:      "mipBias step",
			mutate:    func(c *SPADevTuningConfig) { c.TextureBudgets.MipBias = 0.1 },
			wantField: "textureBudgets.mipBias",
		},
		{
			name:      "renderDelayMs step",
			mutate:    func(c *SPADevTuningConfig) { c.Netcode.RenderDelayMs = 123 },
			wantField: "netcode.renderDelayMs",
		},
		{
			name:      "min > max renderDelayMs",
			mutate:    func(c *SPADevTuningConfig) { c.Netcode.MinRenderDelayMs = 250; c.Netcode.MaxRenderDelayMs = 200 },
			wantField: "netcode.minRenderDelayMs",
		},
		{
			name:      "maxExtrapolationMs step",
			mutate:    func(c *SPADevTuningConfig) { c.Netcode.MaxExtrapolationMs = 62 },
			wantField: "netcode.maxExtrapolationMs",
		},
		{
			name:      "simulatedRttMs high",
			mutate:    func(c *SPADevTuningConfig) { c.Netcode.SimulatedRttMs = 600 },
			wantField: "netcode.simulatedRttMs",
		},
		{
			name:      "simulatedJitterMs high",
			mutate:    func(c *SPADevTuningConfig) { c.Netcode.SimulatedJitterMs = 300 },
			wantField: "netcode.simulatedJitterMs",
		},
		{
			name:      "maxUnitsPerRoom low",
			mutate:    func(c *SPADevTuningConfig) { c.ServerRoomLimits.MaxUnitsPerRoom = 2 },
			wantField: "serverRoomLimits.maxUnitsPerRoom",
		},
		{
			name:      "maxProjectilesPerRoom high",
			mutate:    func(c *SPADevTuningConfig) { c.ServerRoomLimits.MaxProjectilesPerRoom = 300 },
			wantField: "serverRoomLimits.maxProjectilesPerRoom",
		},
		{
			name:      "broadcastHzOverride high",
			mutate:    func(c *SPADevTuningConfig) { c.ServerRoomLimits.BroadcastHzOverride = 90 },
			wantField: "serverRoomLimits.broadcastHzOverride",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			cfg := DefaultSPADevTuningConfig()
			tc.mutate(&cfg)
			err := ValidateSPADevTuningConfig(cfg)
			if err == nil {
				t.Fatalf("expected validation error for %s, got nil", tc.wantField)
			}
			if err.Field != tc.wantField {
				t.Fatalf("expected field %q, got %q (%s)", tc.wantField, err.Field, err.Message)
			}
		})
	}
}

func TestApplySPADevTuningPatchPartialMerge(t *testing.T) {
	base := DefaultSPADevTuningConfig()
	raw := []byte(`{"displayDefaults":{"resolutionScale":1.15,"targetFpsCap":0},"drs":{"enabled":true}}`)
	var patch SPADevTuningPatch
	if err := json.Unmarshal(raw, &patch); err != nil {
		t.Fatalf("unmarshal patch: %v", err)
	}
	merged := ApplySPADevTuningPatch(base, patch)
	if err := ValidateSPADevTuningConfig(merged); err != nil {
		t.Fatalf("expected merged config valid, got: %v", err)
	}
	if merged.DisplayDefaults.ResolutionScale != 1.15 {
		t.Fatalf("expected resolutionScale 1.15, got %v", merged.DisplayDefaults.ResolutionScale)
	}
	if merged.DisplayDefaults.TargetFpsCap != 0 {
		t.Fatalf("expected targetFpsCap 0, got %v", merged.DisplayDefaults.TargetFpsCap)
	}
	if !merged.DRS.Enabled {
		t.Fatalf("expected drs.enabled true")
	}
	if merged.DisplayDefaults.DprCap != base.DisplayDefaults.DprCap {
		t.Fatalf("expected untouched dprCap %v, got %v", base.DisplayDefaults.DprCap, merged.DisplayDefaults.DprCap)
	}
}
