package delta_test

import (
	"math"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

// ERRATA D14: a native integer term is refused at claim construction, never coerced.
// The typed constructor delta.Num takes only float64. The untyped entry point refuses a Go
// integer (GUESSES.md, G6).
func TestNativeIntegerRefused(t *testing.T) {
	for _, v := range []any{42, int64(42), uint8(1), int32(-3), float32(1.5)} {
		if _, err := delta.TargetFromJSON(v); err == nil {
			t.Errorf("accepted the Go value %T(%v)", v, v)
		}
	}
	claims := &jsonstrict.Object{
		Keys:   []string{"timestamp", "validFrom", "author", "pointers"},
		Values: map[string]any{"timestamp": 0, "validFrom": 0.0, "author": "a", "pointers": []any{}},
	}
	if _, err := delta.ClaimsFromJSON(claims); err == nil {
		t.Error("accepted a Go int timestamp")
	}
}

// -0.0 becomes +0.0 at construction (GUESSES.md, G10), and NaN and infinities are refused.
func TestNumbers(t *testing.T) {
	negZero := math.Copysign(0, -1)
	c := delta.Claims{Timestamp: negZero, ValidFrom: negZero, Author: "a",
		Pointers: []delta.Pointer{{Role: "r", Target: delta.Num(negZero)}}}
	d, err := delta.New(c)
	if err != nil {
		t.Fatal(err)
	}
	if math.Signbit(d.Claims.Timestamp) || math.Signbit(d.Claims.Pointers[0].Target.Num) {
		t.Error("-0.0 survived construction")
	}
	for _, bad := range []float64{math.NaN(), math.Inf(1), math.Inf(-1)} {
		c.Pointers[0].Target = delta.Num(bad)
		if _, err := delta.New(c); err == nil {
			t.Errorf("accepted %v", bad)
		}
	}
	c.Pointers[0].Target = delta.Str("\xff")
	if _, err := delta.New(c); err == nil {
		t.Error("accepted invalid UTF-8 (GUESSES.md, G11)")
	}
}

// Canonical base64url only (SPEC-1 §4.2). Go's decoder skips CR and LF (GUESSES.md, G30).
func TestBase64URL(t *testing.T) {
	for _, bad := range []string{"Zg\n", "Z\ng", "Zg\r", "Zh", "Zg==", "A", "AA+A", "AA/A"} {
		if _, err := delta.DecodeB64U(bad); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
	if b, err := delta.DecodeB64U("Zg"); err != nil || string(b) != "f" {
		t.Errorf("Zg: %q %v", b, err)
	}
}
