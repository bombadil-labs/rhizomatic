package cbor_test

import (
	"bytes"
	"encoding/hex"
	"strings"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
)

// vectors/l0-delta/cbor-primitives.json: one scalar at a time, byte-exact both ways.
func TestPrimitives(t *testing.T) {
	for _, item := range vt.List(t, vt.Load(t, "l0-delta/cbor-primitives.json")) {
		c := vt.Obj(t, item)
		name, kind := vt.Str(t, c, "name"), vt.Str(t, c, "kind")
		raw, _ := c.Get("value")
		var v cbor.Value
		switch kind {
		case "float":
			v = cbor.Float(raw.(float64))
		case "tstr":
			v = cbor.Text(raw.(string))
		case "bool":
			v = cbor.Bool(raw.(bool))
		case "bstr":
			// The value is hex, by the general rule of vectors/README.md (GUESSES.md, G15).
			v = cbor.Bytes(vt.Hex(t, c, "value"))
		default:
			t.Fatalf("%s: unknown kind %q", name, kind)
		}
		got, err := cbor.Encode(v)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		want := vt.Hex(t, c, "hex")
		if !bytes.Equal(got, want) {
			t.Errorf("%s: got %x, want %x", name, got, want)
			continue
		}
		back, err := cbor.Decode(want)
		if err != nil {
			t.Errorf("%s: decode: %v", name, err)
			continue
		}
		again, _ := cbor.Encode(back)
		if !bytes.Equal(again, want) {
			t.Errorf("%s: round trip gives %x", name, again)
		}
	}
}

// vectors/l0-delta/cbor-invalid-length.json (ERRATA D17). The file is not in the README
// layout (GUESSES.md, G13).
func TestInvalidLength(t *testing.T) {
	for _, item := range vt.List(t, vt.Load(t, "l0-delta/cbor-invalid-length.json")) {
		c := vt.Obj(t, item)
		_, err := cbor.Decode(vt.Hex(t, c, "hex"))
		if err == nil || err.Error() != vt.Str(t, c, "error") {
			t.Errorf("%s: got %v, want %s", vt.Str(t, c, "name"), err, vt.Str(t, c, "error"))
		}
	}
}

// vectors/l0-delta/cbor-nesting.json (ERRATA D17).
func TestNesting(t *testing.T) {
	for _, item := range vt.List(t, vt.Load(t, "l0-delta/cbor-nesting.json")) {
		c := vt.Obj(t, item)
		r, _ := c.Get("repeat")
		input := strings.Repeat(vt.Str(t, c, "prefixHex"), int(r.(float64))) + vt.Str(t, c, "suffixHex")
		b, _ := hex.DecodeString(input)
		_, err := cbor.Decode(b)
		want := vt.Str(t, c, "expected")
		if want == "valid" {
			if err != nil {
				t.Errorf("%s: %v", vt.Str(t, c, "name"), err)
			}
		} else if err == nil || err.Error() != want {
			t.Errorf("%s: got %v, want %s", vt.Str(t, c, "name"), err, want)
		}
	}
}

// The reader refuses every form that the encoder never writes (GUESSES.md, G12). No shared
// vector pins these; they are this witness's own boundary tests.
func TestDecodeRefusesNonCanonical(t *testing.T) {
	bad := []string{
		"00",                 // integer 0
		"20",                 // negative integer
		"c0f90000",           // tag
		"f6",                 // null
		"f7",                 // undefined
		"f98000",             // -0.0
		"f97e00",             // NaN
		"f97c00",             // +Infinity
		"fa3f800000",         // 1.0 as f32: not shortest
		"fb3ff0000000000000", // 1.0 as f64
		"780161",             // "a" with a one-byte length head
		"5f4100ff",           // indefinite byte string
		"9f f5ff",            // indefinite array
		"a2616201616101",     // keys out of order (and integer values)
		"a2616af5616af4",     // repeated key
		"a1f5f5",             // a key that is not text
		"62c328",             // invalid UTF-8
		"f5f5",               // bytes after the item
		"f820",               // simple value 32
	}
	for _, h := range bad {
		b, err := hex.DecodeString(strings.ReplaceAll(h, " ", ""))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := cbor.Decode(b); err == nil {
			t.Errorf("accepted %s", h)
		}
	}
}
