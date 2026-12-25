package models

import (
	"fmt"
	"math"
	"strings"
)

// SPADevDisplayDefaults holds server-persisted baseline display settings.
type SPADevDisplayDefaults struct {
	RendererMode          string  `json:"rendererMode"`
	ResolutionScale       float64 `json:"resolutionScale"`
	DprCap                float64 `json:"dprCap"`
	MaxCanvasPixels       int     `json:"maxCanvasPixels"`
	AutoResolutionScale   bool    `json:"autoResolutionScale"`
	TargetFpsCap          int     `json:"targetFpsCap"`
	VsyncHint             bool    `json:"vsyncHint"`
	BackgroundThrottleFps int     `json:"backgroundThrottleFps"`
	UpscaleSharpen        float64 `json:"upscaleSharpen"`
	UiScale               float64 `json:"uiScale"`
}

// SPADevDRSConfig controls Dynamic Resolution Scaling behavior.
type SPADevDRSConfig struct {
	Enabled            bool    `json:"enabled"`
	TargetFrameMs      float64 `json:"targetFrameMs"`
	MinScale           float64 `json:"minScale"`
	MaxScale           float64 `json:"maxScale"`
	StepDown           float64 `json:"stepDown"`
	StepUp             float64 `json:"stepUp"`
	CooldownMs         int     `json:"cooldownMs"`
	SampleWindowFrames int     `json:"sampleWindowFrames"`
}

// SPADevRenderPassesConfig toggles individual WebGL2 / scene render passes.
type SPADevRenderPassesConfig struct {
	PbrNormalMaps    bool    `json:"pbrNormalMaps"`
	PbrOrmMaps       bool    `json:"pbrOrmMaps"`
	BloomEnabled     bool    `json:"bloomEnabled"`
	StarfieldLayer   bool    `json:"starfieldLayer"`
	NebulaLayer      bool    `json:"nebulaLayer"`
	ParticleDensity  float64 `json:"particleDensity"`
	ProjectileTrails bool    `json:"projectileTrails"`
	ScreenShake      bool    `json:"screenShake"`
	DecalLimit       int     `json:"decalLimit"`
}

// SPADevTextureBudgetsConfig constrains GPU texture size and upload pacing.
type SPADevTextureBudgetsConfig struct {
	MaxTextureDim          int     `json:"maxTextureDim"`
	MipBias                float64 `json:"mipBias"`
	UploadBudgetPerFrameMs float64 `json:"uploadBudgetPerFrameMs"`
	AsyncDecode            bool    `json:"asyncDecode"`
	ForceWebp              bool    `json:"forceWebp"`
}

// SPADevNetcodeConfig governs interpolation render delay defaults, bounds, and simulation hooks.
type SPADevNetcodeConfig struct {
	RenderDelayMs            int  `json:"renderDelayMs"`
	AdaptiveRenderDelay      bool `json:"adaptiveRenderDelay"`
	MinRenderDelayMs         int  `json:"minRenderDelayMs"`
	MaxRenderDelayMs         int  `json:"maxRenderDelayMs"`
	MaxExtrapolationMs       int  `json:"maxExtrapolationMs"`
	SnapshotCoalesceWindowMs int  `json:"snapshotCoalesceWindowMs"`
	SimulatedRttMs           int  `json:"simulatedRttMs"`
	SimulatedJitterMs        int  `json:"simulatedJitterMs"`
}

// SPADevServerRoomLimitsConfig caps room-level entity/broadcast load.
type SPADevServerRoomLimitsConfig struct {
	MaxUnitsPerRoom       int `json:"maxUnitsPerRoom"`
	MaxProjectilesPerRoom int `json:"maxProjectilesPerRoom"`
	BroadcastHzOverride   int `json:"broadcastHzOverride"`
}

// SPADevTelemetryConfig tunes diagnostics sampling and export metadata.
type SPADevTelemetryConfig struct {
	SampleRateMs         int    `json:"sampleRateMs"`
	LongTaskThresholdMs  int    `json:"longTaskThresholdMs"`
	PresetLabel          string `json:"presetLabel"`
	ExportRingBufferSize int    `json:"exportRingBufferSize"`
}

// SPADevTuningConfig is the full admin-persisted tuning payload for GET/PATCH /api/admin/arena/sp/config.
type SPADevTuningConfig struct {
	DisplayDefaults  SPADevDisplayDefaults        `json:"displayDefaults"`
	DRS              SPADevDRSConfig              `json:"drs"`
	RenderPasses     SPADevRenderPassesConfig     `json:"renderPasses"`
	TextureBudgets   SPADevTextureBudgetsConfig   `json:"textureBudgets"`
	Netcode          SPADevNetcodeConfig          `json:"netcode"`
	ServerRoomLimits SPADevServerRoomLimitsConfig `json:"serverRoomLimits"`
	Telemetry        SPADevTelemetryConfig        `json:"telemetry"`
}

// SPAPublicDevTuningConfig is the sanitized subset exposed on public GET /api/arena/sp/config.
type SPAPublicDevTuningConfig struct {
	DisplayDefaults SPADevDisplayDefaults      `json:"displayDefaults"`
	DRS             SPADevDRSConfig            `json:"drs"`
	RenderPasses    SPADevRenderPassesConfig   `json:"renderPasses"`
	TextureBudgets  SPADevTextureBudgetsConfig `json:"textureBudgets"`
	Netcode         SPADevNetcodeConfig        `json:"netcode"`
	Telemetry       SPADevTelemetryConfig      `json:"telemetry"`
}

// Patch structs with pointer fields allow partial PATCH updates without clobbering omitted fields.
type SPADevDisplayDefaultsPatch struct {
	RendererMode          *string  `json:"rendererMode"`
	ResolutionScale       *float64 `json:"resolutionScale"`
	DprCap                *float64 `json:"dprCap"`
	MaxCanvasPixels       *int     `json:"maxCanvasPixels"`
	AutoResolutionScale   *bool    `json:"autoResolutionScale"`
	TargetFpsCap          *int     `json:"targetFpsCap"`
	VsyncHint             *bool    `json:"vsyncHint"`
	BackgroundThrottleFps *int     `json:"backgroundThrottleFps"`
	UpscaleSharpen        *float64 `json:"upscaleSharpen"`
	UiScale               *float64 `json:"uiScale"`
}

type SPADevDRSPatch struct {
	Enabled            *bool    `json:"enabled"`
	TargetFrameMs      *float64 `json:"targetFrameMs"`
	MinScale           *float64 `json:"minScale"`
	MaxScale           *float64 `json:"maxScale"`
	StepDown           *float64 `json:"stepDown"`
	StepUp             *float64 `json:"stepUp"`
	CooldownMs         *int     `json:"cooldownMs"`
	SampleWindowFrames *int     `json:"sampleWindowFrames"`
}

type SPADevRenderPassesPatch struct {
	PbrNormalMaps    *bool    `json:"pbrNormalMaps"`
	PbrOrmMaps       *bool    `json:"pbrOrmMaps"`
	BloomEnabled     *bool    `json:"bloomEnabled"`
	StarfieldLayer   *bool    `json:"starfieldLayer"`
	NebulaLayer      *bool    `json:"nebulaLayer"`
	ParticleDensity  *float64 `json:"particleDensity"`
	ProjectileTrails *bool    `json:"projectileTrails"`
	ScreenShake      *bool    `json:"screenShake"`
	DecalLimit       *int     `json:"decalLimit"`
}

type SPADevTextureBudgetsPatch struct {
	MaxTextureDim          *int     `json:"maxTextureDim"`
	MipBias                *float64 `json:"mipBias"`
	UploadBudgetPerFrameMs *float64 `json:"uploadBudgetPerFrameMs"`
	AsyncDecode            *bool    `json:"asyncDecode"`
	ForceWebp              *bool    `json:"forceWebp"`
}

type SPADevNetcodePatch struct {
	RenderDelayMs            *int  `json:"renderDelayMs"`
	AdaptiveRenderDelay      *bool `json:"adaptiveRenderDelay"`
	MinRenderDelayMs         *int  `json:"minRenderDelayMs"`
	MaxRenderDelayMs         *int  `json:"maxRenderDelayMs"`
	MaxExtrapolationMs       *int  `json:"maxExtrapolationMs"`
	SnapshotCoalesceWindowMs *int  `json:"snapshotCoalesceWindowMs"`
	SimulatedRttMs           *int  `json:"simulatedRttMs"`
	SimulatedJitterMs        *int  `json:"simulatedJitterMs"`
}

type SPADevServerRoomLimitsPatch struct {
	MaxUnitsPerRoom       *int `json:"maxUnitsPerRoom"`
	MaxProjectilesPerRoom *int `json:"maxProjectilesPerRoom"`
	BroadcastHzOverride   *int `json:"broadcastHzOverride"`
}

type SPADevTelemetryPatch struct {
	SampleRateMs         *int    `json:"sampleRateMs"`
	LongTaskThresholdMs  *int    `json:"longTaskThresholdMs"`
	PresetLabel          *string `json:"presetLabel"`
	ExportRingBufferSize *int    `json:"exportRingBufferSize"`
}

type SPADevTuningPatch struct {
	DisplayDefaults  *SPADevDisplayDefaultsPatch  `json:"displayDefaults"`
	DRS              *SPADevDRSPatch              `json:"drs"`
	RenderPasses     *SPADevRenderPassesPatch     `json:"renderPasses"`
	TextureBudgets   *SPADevTextureBudgetsPatch   `json:"textureBudgets"`
	Netcode          *SPADevNetcodePatch          `json:"netcode"`
	ServerRoomLimits *SPADevServerRoomLimitsPatch `json:"serverRoomLimits"`
	Telemetry        *SPADevTelemetryPatch        `json:"telemetry"`
}

// DevTuningValidationError represents a 400 Bad Request field validation failure.
type DevTuningValidationError struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

func (e *DevTuningValidationError) Error() string {
	return fmt.Sprintf("invalid %s: %s", e.Field, e.Message)
}

func DefaultSPADevTuningConfig() SPADevTuningConfig {
	return SPADevTuningConfig{
		DisplayDefaults: SPADevDisplayDefaults{
			RendererMode:          "webgl2",
			ResolutionScale:       1.25,
			DprCap:                1.5,
			MaxCanvasPixels:       3686400,
			AutoResolutionScale:   false,
			TargetFpsCap:          60,
			VsyncHint:             true,
			BackgroundThrottleFps: 15,
			UpscaleSharpen:        0.25,
			UiScale:               1.0,
		},
		DRS: SPADevDRSConfig{
			Enabled:            false,
			TargetFrameMs:      25.0,
			MinScale:           0.75,
			MaxScale:           1.6,
			StepDown:           0.1,
			StepUp:             0.05,
			CooldownMs:         1200,
			SampleWindowFrames: 30,
		},
		RenderPasses: SPADevRenderPassesConfig{
			PbrNormalMaps:    true,
			PbrOrmMaps:       true,
			BloomEnabled:     true,
			StarfieldLayer:   true,
			NebulaLayer:      true,
			ParticleDensity:  1.0,
			ProjectileTrails: true,
			ScreenShake:      true,
			DecalLimit:       64,
		},
		TextureBudgets: SPADevTextureBudgetsConfig{
			MaxTextureDim:          2048,
			MipBias:                0.0,
			UploadBudgetPerFrameMs: 2.0,
			AsyncDecode:            true,
			ForceWebp:              true,
		},
		Netcode: SPADevNetcodeConfig{
			RenderDelayMs:            120,
			AdaptiveRenderDelay:      true,
			MinRenderDelayMs:         80,
			MaxRenderDelayMs:         220,
			MaxExtrapolationMs:       60,
			SnapshotCoalesceWindowMs: 16,
			SimulatedRttMs:           0,
			SimulatedJitterMs:        0,
		},
		ServerRoomLimits: SPADevServerRoomLimitsConfig{
			MaxUnitsPerRoom:       40,
			MaxProjectilesPerRoom: 64,
			BroadcastHzOverride:   20,
		},
		Telemetry: SPADevTelemetryConfig{
			SampleRateMs:         250,
			LongTaskThresholdMs:  50,
			PresetLabel:          "940mx-tuned-v1",
			ExportRingBufferSize: 120,
		},
	}
}

// ToPublicSPADevTuning strips server-only room limits for the public GET /api/arena/sp/config payload.
func ToPublicSPADevTuning(cfg SPADevTuningConfig) SPAPublicDevTuningConfig {
	n := NormalizeSPADevTuningConfig(cfg)
	return SPAPublicDevTuningConfig{
		DisplayDefaults: n.DisplayDefaults,
		DRS:             n.DRS,
		RenderPasses:    n.RenderPasses,
		TextureBudgets:  n.TextureBudgets,
		Netcode:         n.Netcode,
		Telemetry:       n.Telemetry,
	}
}

// ApplySPADevTuningPatch merges a partial patch onto an existing config without mutating the base.
func ApplySPADevTuningPatch(base SPADevTuningConfig, patch SPADevTuningPatch) SPADevTuningConfig {
	out := base
	if p := patch.DisplayDefaults; p != nil {
		if p.RendererMode != nil {
			out.DisplayDefaults.RendererMode = strings.ToLower(strings.TrimSpace(*p.RendererMode))
		}
		if p.ResolutionScale != nil {
			out.DisplayDefaults.ResolutionScale = *p.ResolutionScale
		}
		if p.DprCap != nil {
			out.DisplayDefaults.DprCap = *p.DprCap
		}
		if p.MaxCanvasPixels != nil {
			out.DisplayDefaults.MaxCanvasPixels = *p.MaxCanvasPixels
		}
		if p.AutoResolutionScale != nil {
			out.DisplayDefaults.AutoResolutionScale = *p.AutoResolutionScale
		}
		if p.TargetFpsCap != nil {
			out.DisplayDefaults.TargetFpsCap = *p.TargetFpsCap
		}
		if p.VsyncHint != nil {
			out.DisplayDefaults.VsyncHint = *p.VsyncHint
		}
		if p.BackgroundThrottleFps != nil {
			out.DisplayDefaults.BackgroundThrottleFps = *p.BackgroundThrottleFps
		}
		if p.UpscaleSharpen != nil {
			out.DisplayDefaults.UpscaleSharpen = *p.UpscaleSharpen
		}
		if p.UiScale != nil {
			out.DisplayDefaults.UiScale = *p.UiScale
		}
	}
	if p := patch.DRS; p != nil {
		if p.Enabled != nil {
			out.DRS.Enabled = *p.Enabled
		}
		if p.TargetFrameMs != nil {
			out.DRS.TargetFrameMs = *p.TargetFrameMs
		}
		if p.MinScale != nil {
			out.DRS.MinScale = *p.MinScale
		}
		if p.MaxScale != nil {
			out.DRS.MaxScale = *p.MaxScale
		}
		if p.StepDown != nil {
			out.DRS.StepDown = *p.StepDown
		}
		if p.StepUp != nil {
			out.DRS.StepUp = *p.StepUp
		}
		if p.CooldownMs != nil {
			out.DRS.CooldownMs = *p.CooldownMs
		}
		if p.SampleWindowFrames != nil {
			out.DRS.SampleWindowFrames = *p.SampleWindowFrames
		}
	}
	if p := patch.RenderPasses; p != nil {
		if p.PbrNormalMaps != nil {
			out.RenderPasses.PbrNormalMaps = *p.PbrNormalMaps
		}
		if p.PbrOrmMaps != nil {
			out.RenderPasses.PbrOrmMaps = *p.PbrOrmMaps
		}
		if p.BloomEnabled != nil {
			out.RenderPasses.BloomEnabled = *p.BloomEnabled
		}
		if p.StarfieldLayer != nil {
			out.RenderPasses.StarfieldLayer = *p.StarfieldLayer
		}
		if p.NebulaLayer != nil {
			out.RenderPasses.NebulaLayer = *p.NebulaLayer
		}
		if p.ParticleDensity != nil {
			out.RenderPasses.ParticleDensity = *p.ParticleDensity
		}
		if p.ProjectileTrails != nil {
			out.RenderPasses.ProjectileTrails = *p.ProjectileTrails
		}
		if p.ScreenShake != nil {
			out.RenderPasses.ScreenShake = *p.ScreenShake
		}
		if p.DecalLimit != nil {
			out.RenderPasses.DecalLimit = *p.DecalLimit
		}
	}
	if p := patch.TextureBudgets; p != nil {
		if p.MaxTextureDim != nil {
			out.TextureBudgets.MaxTextureDim = *p.MaxTextureDim
		}
		if p.MipBias != nil {
			out.TextureBudgets.MipBias = *p.MipBias
		}
		if p.UploadBudgetPerFrameMs != nil {
			out.TextureBudgets.UploadBudgetPerFrameMs = *p.UploadBudgetPerFrameMs
		}
		if p.AsyncDecode != nil {
			out.TextureBudgets.AsyncDecode = *p.AsyncDecode
		}
		if p.ForceWebp != nil {
			out.TextureBudgets.ForceWebp = *p.ForceWebp
		}
	}
	if p := patch.Netcode; p != nil {
		if p.RenderDelayMs != nil {
			out.Netcode.RenderDelayMs = *p.RenderDelayMs
		}
		if p.AdaptiveRenderDelay != nil {
			out.Netcode.AdaptiveRenderDelay = *p.AdaptiveRenderDelay
		}
		if p.MinRenderDelayMs != nil {
			out.Netcode.MinRenderDelayMs = *p.MinRenderDelayMs
		}
		if p.MaxRenderDelayMs != nil {
			out.Netcode.MaxRenderDelayMs = *p.MaxRenderDelayMs
		}
		if p.MaxExtrapolationMs != nil {
			out.Netcode.MaxExtrapolationMs = *p.MaxExtrapolationMs
		}
		if p.SnapshotCoalesceWindowMs != nil {
			out.Netcode.SnapshotCoalesceWindowMs = *p.SnapshotCoalesceWindowMs
		}
		if p.SimulatedRttMs != nil {
			out.Netcode.SimulatedRttMs = *p.SimulatedRttMs
		}
		if p.SimulatedJitterMs != nil {
			out.Netcode.SimulatedJitterMs = *p.SimulatedJitterMs
		}
	}
	if p := patch.ServerRoomLimits; p != nil {
		if p.MaxUnitsPerRoom != nil {
			out.ServerRoomLimits.MaxUnitsPerRoom = *p.MaxUnitsPerRoom
		}
		if p.MaxProjectilesPerRoom != nil {
			out.ServerRoomLimits.MaxProjectilesPerRoom = *p.MaxProjectilesPerRoom
		}
		if p.BroadcastHzOverride != nil {
			out.ServerRoomLimits.BroadcastHzOverride = *p.BroadcastHzOverride
		}
	}
	if p := patch.Telemetry; p != nil {
		if p.SampleRateMs != nil {
			out.Telemetry.SampleRateMs = *p.SampleRateMs
		}
		if p.LongTaskThresholdMs != nil {
			out.Telemetry.LongTaskThresholdMs = *p.LongTaskThresholdMs
		}
		if p.PresetLabel != nil {
			out.Telemetry.PresetLabel = strings.TrimSpace(*p.PresetLabel)
		}
		if p.ExportRingBufferSize != nil {
			out.Telemetry.ExportRingBufferSize = *p.ExportRingBufferSize
		}
	}
	return out
}

func isFiniteFloat(v float64) bool {
	return !math.IsNaN(v) && !math.IsInf(v, 0)
}

func isFloatStepAligned(v, step float64) bool {
	if !isFiniteFloat(v) || step <= 0 {
		return false
	}
	q := v / step
	return math.Abs(q-math.Round(q)) <= 1e-6
}

func isPowerOfTwoInt(n int) bool {
	return n > 0 && (n&(n-1)) == 0
}

func isAllowedTargetFpsCap(v int) bool {
	switch v {
	case 0, 30, 45, 60, 120:
		return true
	default:
		return false
	}
}

// ValidateSPADevTuningConfig strictly enforces Section 3 validation bounds for PATCH /api/admin/arena/sp/config.
func ValidateSPADevTuningConfig(c SPADevTuningConfig) *DevTuningValidationError {
	// displayDefaults
	dd := c.DisplayDefaults
	if dd.RendererMode != "webgl2" && dd.RendererMode != "canvas2d" {
		return &DevTuningValidationError{
			Field:   "displayDefaults.rendererMode",
			Message: "must be 'webgl2' or 'canvas2d'",
		}
	}
	if !isFiniteFloat(dd.ResolutionScale) || dd.ResolutionScale < 0.5 || dd.ResolutionScale > 2.0 || !isFloatStepAligned(dd.ResolutionScale, 0.05) {
		return &DevTuningValidationError{
			Field:   "displayDefaults.resolutionScale",
			Message: "must be between 0.5 and 2.0 in increments of 0.05",
		}
	}
	if !isFiniteFloat(dd.DprCap) || dd.DprCap < 0.75 || dd.DprCap > 2.0 || !isFloatStepAligned(dd.DprCap, 0.05) {
		return &DevTuningValidationError{
			Field:   "displayDefaults.dprCap",
			Message: "must be between 0.75 and 2.0 in increments of 0.05",
		}
	}
	if dd.MaxCanvasPixels < 921600 || dd.MaxCanvasPixels > 8294400 {
		return &DevTuningValidationError{
			Field:   "displayDefaults.maxCanvasPixels",
			Message: "must be between 921600 (1280x720) and 8294400 (4K)",
		}
	}
	if dd.TargetFpsCap < 0 || dd.TargetFpsCap > 240 || !isAllowedTargetFpsCap(dd.TargetFpsCap) {
		return &DevTuningValidationError{
			Field:   "displayDefaults.targetFpsCap",
			Message: "must be one of 0 (uncapped), 30, 45, 60, or 120",
		}
	}
	if dd.BackgroundThrottleFps < 1 || dd.BackgroundThrottleFps > 60 {
		return &DevTuningValidationError{
			Field:   "displayDefaults.backgroundThrottleFps",
			Message: "must be between 1 and 60",
		}
	}
	if !isFiniteFloat(dd.UpscaleSharpen) || dd.UpscaleSharpen < 0.0 || dd.UpscaleSharpen > 1.0 || !isFloatStepAligned(dd.UpscaleSharpen, 0.05) {
		return &DevTuningValidationError{
			Field:   "displayDefaults.upscaleSharpen",
			Message: "must be between 0.0 and 1.0 in increments of 0.05",
		}
	}
	if !isFiniteFloat(dd.UiScale) || dd.UiScale < 0.8 || dd.UiScale > 1.4 || !isFloatStepAligned(dd.UiScale, 0.05) {
		return &DevTuningValidationError{
			Field:   "displayDefaults.uiScale",
			Message: "must be between 0.8 and 1.4 in increments of 0.05",
		}
	}

	// drs
	drs := c.DRS
	if !isFiniteFloat(drs.TargetFrameMs) || drs.TargetFrameMs < 8.0 || drs.TargetFrameMs > 50.0 {
		return &DevTuningValidationError{
			Field:   "drs.targetFrameMs",
			Message: "must be between 8.0 and 50.0",
		}
	}
	if !isFiniteFloat(drs.MinScale) || drs.MinScale < 0.5 || drs.MinScale > 2.0 {
		return &DevTuningValidationError{
			Field:   "drs.minScale",
			Message: "must be between 0.5 and 2.0",
		}
	}
	if !isFiniteFloat(drs.MaxScale) || drs.MaxScale < 0.5 || drs.MaxScale > 2.0 {
		return &DevTuningValidationError{
			Field:   "drs.maxScale",
			Message: "must be between 0.5 and 2.0",
		}
	}
	if drs.MinScale > drs.MaxScale {
		return &DevTuningValidationError{
			Field:   "drs.minScale",
			Message: "must be less than or equal to drs.maxScale",
		}
	}
	if !isFiniteFloat(drs.StepDown) || drs.StepDown < 0.02 || drs.StepDown > 0.25 {
		return &DevTuningValidationError{
			Field:   "drs.stepDown",
			Message: "must be between 0.02 and 0.25",
		}
	}
	if !isFiniteFloat(drs.StepUp) || drs.StepUp < 0.02 || drs.StepUp > 0.25 {
		return &DevTuningValidationError{
			Field:   "drs.stepUp",
			Message: "must be between 0.02 and 0.25",
		}
	}
	if drs.CooldownMs < 250 || drs.CooldownMs > 10000 {
		return &DevTuningValidationError{
			Field:   "drs.cooldownMs",
			Message: "must be between 250 and 10000",
		}
	}
	if drs.SampleWindowFrames < 5 || drs.SampleWindowFrames > 300 {
		return &DevTuningValidationError{
			Field:   "drs.sampleWindowFrames",
			Message: "must be between 5 and 300",
		}
	}

	// renderPasses
	rp := c.RenderPasses
	if !isFiniteFloat(rp.ParticleDensity) || rp.ParticleDensity < 0.0 || rp.ParticleDensity > 1.5 || !isFloatStepAligned(rp.ParticleDensity, 0.05) {
		return &DevTuningValidationError{
			Field:   "renderPasses.particleDensity",
			Message: "must be between 0.0 and 1.5 in increments of 0.05",
		}
	}
	if rp.DecalLimit < 0 || rp.DecalLimit > 256 {
		return &DevTuningValidationError{
			Field:   "renderPasses.decalLimit",
			Message: "must be between 0 and 256",
		}
	}

	// textureBudgets
	tb := c.TextureBudgets
	if tb.MaxTextureDim < 256 || tb.MaxTextureDim > 4096 || !isPowerOfTwoInt(tb.MaxTextureDim) {
		return &DevTuningValidationError{
			Field:   "textureBudgets.maxTextureDim",
			Message: "must be a power of 2 between 256 and 4096",
		}
	}
	if !isFiniteFloat(tb.MipBias) || tb.MipBias < -1.0 || tb.MipBias > 3.0 || !isFloatStepAligned(tb.MipBias, 0.25) {
		return &DevTuningValidationError{
			Field:   "textureBudgets.mipBias",
			Message: "must be between -1.0 and 3.0 in increments of 0.25",
		}
	}
	if !isFiniteFloat(tb.UploadBudgetPerFrameMs) || tb.UploadBudgetPerFrameMs < 0.5 || tb.UploadBudgetPerFrameMs > 16.0 {
		return &DevTuningValidationError{
			Field:   "textureBudgets.uploadBudgetPerFrameMs",
			Message: "must be between 0.5 and 16.0",
		}
	}

	// netcode
	nc := c.Netcode
	if nc.RenderDelayMs < 40 || nc.RenderDelayMs > 300 || nc.RenderDelayMs%5 != 0 {
		return &DevTuningValidationError{
			Field:   "netcode.renderDelayMs",
			Message: "must be between 40 and 300 in increments of 5",
		}
	}
	if nc.MinRenderDelayMs < 40 || nc.MinRenderDelayMs > 400 {
		return &DevTuningValidationError{
			Field:   "netcode.minRenderDelayMs",
			Message: "must be between 40 and 400",
		}
	}
	if nc.MaxRenderDelayMs < 40 || nc.MaxRenderDelayMs > 400 {
		return &DevTuningValidationError{
			Field:   "netcode.maxRenderDelayMs",
			Message: "must be between 40 and 400",
		}
	}
	if nc.MinRenderDelayMs > nc.MaxRenderDelayMs {
		return &DevTuningValidationError{
			Field:   "netcode.minRenderDelayMs",
			Message: "must be less than or equal to netcode.maxRenderDelayMs",
		}
	}
	if nc.MaxExtrapolationMs < 0 || nc.MaxExtrapolationMs > 150 || nc.MaxExtrapolationMs%5 != 0 {
		return &DevTuningValidationError{
			Field:   "netcode.maxExtrapolationMs",
			Message: "must be between 0 and 150 in increments of 5",
		}
	}
	if nc.SnapshotCoalesceWindowMs < 0 || nc.SnapshotCoalesceWindowMs > 100 {
		return &DevTuningValidationError{
			Field:   "netcode.snapshotCoalesceWindowMs",
			Message: "must be between 0 and 100",
		}
	}
	if nc.SimulatedRttMs < 0 || nc.SimulatedRttMs > 500 {
		return &DevTuningValidationError{
			Field:   "netcode.simulatedRttMs",
			Message: "must be between 0 and 500",
		}
	}
	if nc.SimulatedJitterMs < 0 || nc.SimulatedJitterMs > 250 {
		return &DevTuningValidationError{
			Field:   "netcode.simulatedJitterMs",
			Message: "must be between 0 and 250",
		}
	}

	// serverRoomLimits
	srl := c.ServerRoomLimits
	if srl.MaxUnitsPerRoom < 4 || srl.MaxUnitsPerRoom > 100 {
		return &DevTuningValidationError{
			Field:   "serverRoomLimits.maxUnitsPerRoom",
			Message: "must be between 4 and 100",
		}
	}
	if srl.MaxProjectilesPerRoom < 8 || srl.MaxProjectilesPerRoom > 256 {
		return &DevTuningValidationError{
			Field:   "serverRoomLimits.maxProjectilesPerRoom",
			Message: "must be between 8 and 256",
		}
	}
	if srl.BroadcastHzOverride < 10 || srl.BroadcastHzOverride > 60 {
		return &DevTuningValidationError{
			Field:   "serverRoomLimits.broadcastHzOverride",
			Message: "must be between 10 and 60",
		}
	}

	// telemetry
	tm := c.Telemetry
	if tm.SampleRateMs < 50 || tm.SampleRateMs > 5000 {
		return &DevTuningValidationError{
			Field:   "telemetry.sampleRateMs",
			Message: "must be between 50 and 5000",
		}
	}
	if tm.LongTaskThresholdMs < 16 || tm.LongTaskThresholdMs > 500 {
		return &DevTuningValidationError{
			Field:   "telemetry.longTaskThresholdMs",
			Message: "must be between 16 and 500",
		}
	}
	label := strings.TrimSpace(tm.PresetLabel)
	if label == "" || len(label) > 64 || strings.ContainsAny(label, "\r\n\x00") {
		return &DevTuningValidationError{
			Field:   "telemetry.presetLabel",
			Message: "must be a non-empty string up to 64 characters",
		}
	}
	if tm.ExportRingBufferSize < 16 || tm.ExportRingBufferSize > 1000 {
		return &DevTuningValidationError{
			Field:   "telemetry.exportRingBufferSize",
			Message: "must be between 16 and 1000",
		}
	}

	return nil
}

func clampFloat(v, minV, maxV, fallback float64) float64 {
	if !isFiniteFloat(v) {
		return fallback
	}
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}

func snapFloatStep(v, step float64) float64 {
	return math.Round(v/step) * step
}

func clampInt(v, minV, maxV int) int {
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}

// NormalizeSPADevTuningConfig coerces any out-of-range DB values safely into valid bounds.
func NormalizeSPADevTuningConfig(c SPADevTuningConfig) SPADevTuningConfig {
	def := DefaultSPADevTuningConfig()

	// displayDefaults
	if c.DisplayDefaults.RendererMode != "webgl2" && c.DisplayDefaults.RendererMode != "canvas2d" {
		c.DisplayDefaults.RendererMode = def.DisplayDefaults.RendererMode
	}
	if c.DisplayDefaults.ResolutionScale <= 0 {
		c.DisplayDefaults.ResolutionScale = def.DisplayDefaults.ResolutionScale
	}
	c.DisplayDefaults.ResolutionScale = math.Round(snapFloatStep(clampFloat(c.DisplayDefaults.ResolutionScale, 0.5, 2.0, def.DisplayDefaults.ResolutionScale), 0.05)*100) / 100
	if c.DisplayDefaults.DprCap <= 0 {
		c.DisplayDefaults.DprCap = def.DisplayDefaults.DprCap
	}
	c.DisplayDefaults.DprCap = math.Round(snapFloatStep(clampFloat(c.DisplayDefaults.DprCap, 0.75, 2.0, def.DisplayDefaults.DprCap), 0.05)*100) / 100
	if c.DisplayDefaults.MaxCanvasPixels <= 0 {
		c.DisplayDefaults.MaxCanvasPixels = def.DisplayDefaults.MaxCanvasPixels
	}
	c.DisplayDefaults.MaxCanvasPixels = clampInt(c.DisplayDefaults.MaxCanvasPixels, 921600, 8294400)
	if !isAllowedTargetFpsCap(c.DisplayDefaults.TargetFpsCap) {
		c.DisplayDefaults.TargetFpsCap = def.DisplayDefaults.TargetFpsCap
	}
	if c.DisplayDefaults.BackgroundThrottleFps <= 0 {
		c.DisplayDefaults.BackgroundThrottleFps = def.DisplayDefaults.BackgroundThrottleFps
	}
	c.DisplayDefaults.BackgroundThrottleFps = clampInt(c.DisplayDefaults.BackgroundThrottleFps, 1, 60)
	c.DisplayDefaults.UpscaleSharpen = math.Round(snapFloatStep(clampFloat(c.DisplayDefaults.UpscaleSharpen, 0.0, 1.0, def.DisplayDefaults.UpscaleSharpen), 0.05)*100) / 100
	if c.DisplayDefaults.UiScale <= 0 {
		c.DisplayDefaults.UiScale = def.DisplayDefaults.UiScale
	}
	c.DisplayDefaults.UiScale = math.Round(snapFloatStep(clampFloat(c.DisplayDefaults.UiScale, 0.8, 1.4, def.DisplayDefaults.UiScale), 0.05)*100) / 100

	// drs
	if c.DRS.TargetFrameMs <= 0 {
		c.DRS.TargetFrameMs = def.DRS.TargetFrameMs
	}
	c.DRS.TargetFrameMs = clampFloat(c.DRS.TargetFrameMs, 8.0, 50.0, def.DRS.TargetFrameMs)
	if c.DRS.MinScale <= 0 {
		c.DRS.MinScale = def.DRS.MinScale
	}
	c.DRS.MinScale = clampFloat(c.DRS.MinScale, 0.5, 2.0, def.DRS.MinScale)
	if c.DRS.MaxScale <= 0 {
		c.DRS.MaxScale = def.DRS.MaxScale
	}
	c.DRS.MaxScale = clampFloat(c.DRS.MaxScale, 0.5, 2.0, def.DRS.MaxScale)
	if c.DRS.MinScale > c.DRS.MaxScale {
		c.DRS.MaxScale = c.DRS.MinScale
	}
	if c.DRS.StepDown <= 0 {
		c.DRS.StepDown = def.DRS.StepDown
	}
	c.DRS.StepDown = clampFloat(c.DRS.StepDown, 0.02, 0.25, def.DRS.StepDown)
	if c.DRS.StepUp <= 0 {
		c.DRS.StepUp = def.DRS.StepUp
	}
	c.DRS.StepUp = clampFloat(c.DRS.StepUp, 0.02, 0.25, def.DRS.StepUp)
	if c.DRS.CooldownMs <= 0 {
		c.DRS.CooldownMs = def.DRS.CooldownMs
	}
	c.DRS.CooldownMs = clampInt(c.DRS.CooldownMs, 250, 10000)
	if c.DRS.SampleWindowFrames <= 0 {
		c.DRS.SampleWindowFrames = def.DRS.SampleWindowFrames
	}
	c.DRS.SampleWindowFrames = clampInt(c.DRS.SampleWindowFrames, 5, 300)

	// renderPasses
	c.RenderPasses.ParticleDensity = math.Round(snapFloatStep(clampFloat(c.RenderPasses.ParticleDensity, 0.0, 1.5, def.RenderPasses.ParticleDensity), 0.05)*100) / 100
	c.RenderPasses.DecalLimit = clampInt(c.RenderPasses.DecalLimit, 0, 256)

	// textureBudgets
	if c.TextureBudgets.MaxTextureDim < 256 || c.TextureBudgets.MaxTextureDim > 4096 || !isPowerOfTwoInt(c.TextureBudgets.MaxTextureDim) {
		c.TextureBudgets.MaxTextureDim = def.TextureBudgets.MaxTextureDim
	}
	c.TextureBudgets.MipBias = math.Round(snapFloatStep(clampFloat(c.TextureBudgets.MipBias, -1.0, 3.0, def.TextureBudgets.MipBias), 0.25)*100) / 100
	if c.TextureBudgets.UploadBudgetPerFrameMs <= 0 {
		c.TextureBudgets.UploadBudgetPerFrameMs = def.TextureBudgets.UploadBudgetPerFrameMs
	}
	c.TextureBudgets.UploadBudgetPerFrameMs = clampFloat(c.TextureBudgets.UploadBudgetPerFrameMs, 0.5, 16.0, def.TextureBudgets.UploadBudgetPerFrameMs)

	// netcode
	if c.Netcode.RenderDelayMs <= 0 {
		c.Netcode.RenderDelayMs = def.Netcode.RenderDelayMs
	}
	c.Netcode.RenderDelayMs = clampInt((c.Netcode.RenderDelayMs/5)*5, 40, 300)
	if c.Netcode.MinRenderDelayMs <= 0 {
		c.Netcode.MinRenderDelayMs = def.Netcode.MinRenderDelayMs
	}
	c.Netcode.MinRenderDelayMs = clampInt(c.Netcode.MinRenderDelayMs, 40, 400)
	if c.Netcode.MaxRenderDelayMs <= 0 {
		c.Netcode.MaxRenderDelayMs = def.Netcode.MaxRenderDelayMs
	}
	c.Netcode.MaxRenderDelayMs = clampInt(c.Netcode.MaxRenderDelayMs, 40, 400)
	if c.Netcode.MinRenderDelayMs > c.Netcode.MaxRenderDelayMs {
		c.Netcode.MaxRenderDelayMs = c.Netcode.MinRenderDelayMs
	}
	c.Netcode.MaxExtrapolationMs = clampInt((c.Netcode.MaxExtrapolationMs/5)*5, 0, 150)
	c.Netcode.SnapshotCoalesceWindowMs = clampInt(c.Netcode.SnapshotCoalesceWindowMs, 0, 100)
	c.Netcode.SimulatedRttMs = clampInt(c.Netcode.SimulatedRttMs, 0, 500)
	c.Netcode.SimulatedJitterMs = clampInt(c.Netcode.SimulatedJitterMs, 0, 250)

	// serverRoomLimits
	if c.ServerRoomLimits.MaxUnitsPerRoom <= 0 {
		c.ServerRoomLimits.MaxUnitsPerRoom = def.ServerRoomLimits.MaxUnitsPerRoom
	}
	c.ServerRoomLimits.MaxUnitsPerRoom = clampInt(c.ServerRoomLimits.MaxUnitsPerRoom, 4, 100)
	if c.ServerRoomLimits.MaxProjectilesPerRoom <= 0 {
		c.ServerRoomLimits.MaxProjectilesPerRoom = def.ServerRoomLimits.MaxProjectilesPerRoom
	}
	c.ServerRoomLimits.MaxProjectilesPerRoom = clampInt(c.ServerRoomLimits.MaxProjectilesPerRoom, 8, 256)
	if c.ServerRoomLimits.BroadcastHzOverride <= 0 {
		c.ServerRoomLimits.BroadcastHzOverride = def.ServerRoomLimits.BroadcastHzOverride
	}
	c.ServerRoomLimits.BroadcastHzOverride = clampInt(c.ServerRoomLimits.BroadcastHzOverride, 10, 60)

	// telemetry
	if c.Telemetry.SampleRateMs <= 0 {
		c.Telemetry.SampleRateMs = def.Telemetry.SampleRateMs
	}
	c.Telemetry.SampleRateMs = clampInt(c.Telemetry.SampleRateMs, 50, 5000)
	if c.Telemetry.LongTaskThresholdMs <= 0 {
		c.Telemetry.LongTaskThresholdMs = def.Telemetry.LongTaskThresholdMs
	}
	c.Telemetry.LongTaskThresholdMs = clampInt(c.Telemetry.LongTaskThresholdMs, 16, 500)
	c.Telemetry.PresetLabel = strings.TrimSpace(c.Telemetry.PresetLabel)
	if c.Telemetry.PresetLabel == "" || len(c.Telemetry.PresetLabel) > 64 {
		c.Telemetry.PresetLabel = def.Telemetry.PresetLabel
	}
	if c.Telemetry.ExportRingBufferSize <= 0 {
		c.Telemetry.ExportRingBufferSize = def.Telemetry.ExportRingBufferSize
	}
	c.Telemetry.ExportRingBufferSize = clampInt(c.Telemetry.ExportRingBufferSize, 16, 1000)

	return c
}
