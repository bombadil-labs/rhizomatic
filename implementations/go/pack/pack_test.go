package pack_test

import (
	"bytes"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
	"github.com/bombadil-labs/rhizomatic/implementations/go/pack"
)

func roundTrip(t *testing.T, file string) {
	f := vt.Obj(t, vt.Load(t, file))
	raw, _ := f.Get("deltas")
	var ds []delta.Delta
	for _, item := range vt.List(t, raw) {
		o := vt.Obj(t, item)
		cv, _ := o.Get("claims")
		c, err := delta.ClaimsFromJSON(cv)
		if err != nil {
			t.Fatal(err)
		}
		d, err := delta.New(c)
		if err != nil {
			t.Fatal(err)
		}
		if s, ok := o.Get("sig"); ok {
			d.Sig = s.(string)
		}
		ds = append(ds, d)
	}
	set, err := delta.SetOf(ds...)
	if err != nil {
		t.Fatal(err)
	}
	got, err := pack.Pack(set)
	if err != nil {
		t.Fatal(err)
	}
	want := vt.Hex(t, f, "packHex")
	if !bytes.Equal(got, want) {
		t.Fatalf("%s: pack bytes\n got %x\nwant %x", file, got, want)
	}
	if id := pack.ID(got); id != vt.Str(t, f, "packId") {
		t.Errorf("%s: packId %s", file, id)
	}
	back, err := pack.Unpack(want)
	if err != nil {
		t.Fatalf("%s: unpack: %v", file, err)
	}
	if back.Len() != set.Len() {
		t.Fatalf("%s: unpack gives %d deltas, want %d", file, back.Len(), set.Len())
	}
	for _, d := range set.Deltas() {
		b, ok := back.Get(d.ID)
		if !ok || b.Sig != d.Sig {
			t.Errorf("%s: %s lost or changed", file, d.ID)
			continue
		}
		x, _ := d.Claims.Canonical()
		y, _ := b.Claims.Canonical()
		if !bytes.Equal(x, y) {
			t.Errorf("%s: %s rehydrates to other bytes", file, d.ID)
		}
	}
}

func TestPack(t *testing.T)      { roundTrip(t, "l0-pack/pack.json") }
func TestPackBytes(t *testing.T) { roundTrip(t, "l0-pack/pack-bytes.json") }

// SPEC-8 §3.1: a member whose dt does not give back its timestamp is stored loose.
func TestPackFarTimestamp(t *testing.T) { roundTrip(t, "l0-pack/pack-far-timestamp.json") }

// l0-pack/invalid-index.json: not in the README layout (GUESSES.md, G24).
func TestInvalidIndex(t *testing.T) {
	f := vt.Obj(t, vt.Load(t, "l0-pack/invalid-index.json"))
	cases, _ := f.Get("cases")
	for _, item := range vt.List(t, cases) {
		c := vt.Obj(t, item)
		_, err := pack.Unpack(vt.Hex(t, c, "hex"))
		if err == nil || err.Error() != vt.Str(t, c, "error") {
			t.Errorf("%s: got %v, want %s", vt.Str(t, c, "name"), err, vt.Str(t, c, "error"))
		}
	}
}

// ERRATA-8 P6: a member whose dt is lossy is stored loose, so the pack reads back
// (GUESSES.md, G25; SPEC-8 §3.1). l0-pack/pack-far-timestamp.json holds more inputs.
func TestLossyDtStoredLoose(t *testing.T) {
	member, err := delta.New(delta.Claims{Timestamp: 1, ValidFrom: 1, Author: "x",
		Pointers: []delta.Pointer{{Role: "r", Target: delta.Str("v")}}})
	if err != nil {
		t.Fatal(err)
	}
	manifest, err := delta.New(delta.Claims{Timestamp: 1e300, ValidFrom: 1e300, Author: "x",
		Pointers: []delta.Pointer{{Role: "rhizomatic.txn.member", Target: delta.Ref(member.ID)}}})
	if err != nil {
		t.Fatal(err)
	}
	set, err := delta.SetOf(member, manifest)
	if err != nil {
		t.Fatal(err)
	}
	b, err := pack.Pack(set)
	if err != nil {
		t.Fatal(err)
	}
	back, err := pack.Unpack(b)
	if err != nil || back.Len() != 2 {
		t.Fatalf("unpack: %v", err)
	}
	v, err := cbor.Decode(b)
	if err != nil {
		t.Fatal(err)
	}
	members, _ := v.Get("members")
	loose, _ := v.Get("loose")
	if len(members.Array) != 0 || len(loose.Array) != 1 {
		t.Fatalf("want the member loose, have %d members and %d loose", len(members.Array), len(loose.Array))
	}
}
