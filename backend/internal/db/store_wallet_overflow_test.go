package db

import (
	"math"
	"testing"
)

func TestSafeAddInt64OverflowGuard(t *testing.T) {
	cases := []struct {
		name    string
		a       int64
		b       int64
		want    int64
		wantErr bool
	}{
		{name: "normal positive cent addition", a: 12500, b: 4999, want: 17499},
		{name: "zero plus zero", a: 0, b: 0, want: 0},
		{name: "max plus zero", a: math.MaxInt64, b: 0, want: math.MaxInt64},
		{name: "min plus zero", a: math.MinInt64, b: 0, want: math.MinInt64},
		{name: "exact max boundary", a: math.MaxInt64 - 10, b: 10, want: math.MaxInt64},
		{name: "exact min boundary", a: math.MinInt64 + 10, b: -10, want: math.MinInt64},
		{name: "max plus negative one", a: math.MaxInt64, b: -1, want: math.MaxInt64 - 1},
		{name: "min plus positive one", a: math.MinInt64, b: 1, want: math.MinInt64 + 1},
		{name: "normal debit", a: 5000, b: -1200, want: 3800},
		{name: "overflow max plus one", a: math.MaxInt64, b: 1, wantErr: true},
		{name: "overflow max minus 10 plus 20", a: math.MaxInt64 - 10, b: 20, wantErr: true},
		{name: "overflow max plus max", a: math.MaxInt64, b: math.MaxInt64, wantErr: true},
		{name: "underflow min minus one", a: math.MinInt64, b: -1, wantErr: true},
		{name: "underflow min plus 10 minus 20", a: math.MinInt64 + 10, b: -20, wantErr: true},
		{name: "underflow min plus min", a: math.MinInt64, b: math.MinInt64, wantErr: true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := safeAddInt64(tc.a, tc.b)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("safeAddInt64(%d, %d) = (%d, nil), expected error", tc.a, tc.b, got)
				}
				if got != 0 {
					t.Fatalf("safeAddInt64(%d, %d) returned non-zero value %d on error", tc.a, tc.b, got)
				}
				return
			}
			if err != nil {
				t.Fatalf("safeAddInt64(%d, %d) unexpected error: %v", tc.a, tc.b, err)
			}
			if got != tc.want {
				t.Fatalf("safeAddInt64(%d, %d) = %d, want %d", tc.a, tc.b, got, tc.want)
			}
		})
	}
}
