package delta_test

import (
	"bytes"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
)

// checkEnvelope encodes the claims of each case and compares canonicalCborHex and id. With
// roundTrip, it also decodes the pinned bytes and encodes them again (deltas-text.json).
func checkEnvelope(t *testing.T, file string, roundTrip bool) {
	cases := vt.List(t, vt.Load(t, file))
	if len(cases) == 0 {
		t.Fatalf("%s: no cases", file)
	}
	for _, item := range cases {
		c := vt.Obj(t, item)
		name := vt.Str(t, c, "name")
		raw, _ := c.Get("claims")
		claims, err := delta.ClaimsFromJSON(raw)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		got, err := claims.Canonical()
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		want := vt.Hex(t, c, "canonicalCborHex")
		if !bytes.Equal(got, want) {
			t.Errorf("%s: canonical bytes\n got %x\nwant %x", name, got, want)
			continue
		}
		if id := delta.ContentAddressHex(got); id != vt.Str(t, c, "id") {
			t.Errorf("%s: id %s, want %s", name, id, vt.Str(t, c, "id"))
		}
		d, err := delta.New(claims)
		if err != nil || d.ID != vt.Str(t, c, "id") {
			t.Errorf("%s: New gives %s, %v", name, d.ID, err)
		}
		if roundTrip {
			v, err := cbor.Decode(want)
			if err != nil {
				t.Errorf("%s: decode: %v", name, err)
				continue
			}
			back, err := delta.FromValue(v)
			if err != nil {
				t.Errorf("%s: claims from CBOR: %v", name, err)
				continue
			}
			again, err := back.Canonical()
			if err != nil || !bytes.Equal(again, want) {
				t.Errorf("%s: round trip gives %x, %v", name, again, err)
			}
		}
	}
}

func TestDeltas(t *testing.T)      { checkEnvelope(t, "l0-delta/deltas.json", true) }
func TestDeltasBytes(t *testing.T) { checkEnvelope(t, "l0-delta/deltas-bytes.json", true) }
func TestDeltasText(t *testing.T)  { checkEnvelope(t, "l0-delta/deltas-text.json", true) }

func TestDeltasInvalid(t *testing.T) {
	for _, item := range vt.List(t, vt.Load(t, "l0-delta/deltas-invalid.json")) {
		c := vt.Obj(t, item)
		raw, _ := c.Get("claims")
		if claims, err := delta.ClaimsFromJSON(raw); err == nil {
			b, _ := claims.Canonical()
			t.Errorf("%s: accepted, bytes %x", vt.Str(t, c, "name"), b)
		}
	}
}
