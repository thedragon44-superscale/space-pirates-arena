package mathutil

import "math"

// ClampFloat restricts v to the closed interval [minV, maxV].
func ClampFloat(v, minV, maxV float64) float64 {
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}

// ClampFiniteFloat returns fallback when v is NaN/Inf, otherwise clamps v to [minV, maxV].
func ClampFiniteFloat(v, minV, maxV, fallback float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return fallback
	}
	return ClampFloat(v, minV, maxV)
}

// ClampInt restricts v to the closed interval [minV, maxV].
func ClampInt(v, minV, maxV int) int {
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}
