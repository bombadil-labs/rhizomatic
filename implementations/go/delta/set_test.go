package delta_test

import (
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
)

// l0-delta/set-digest.json (ERRATA D10, provisional): the digest of the deltas.json set.
func TestSetDigest(t *testing.T) {
	f := vt.Obj(t, vt.Load(t, "l0-delta/set-digest.json"))
	var ds []delta.Delta
	for _, item := range vt.List(t, vt.Load(t, "l0-delta/deltas.json")) {
		raw, _ := vt.Obj(t, item).Get("claims")
		c, err := delta.ClaimsFromJSON(raw)
		if err != nil {
			t.Fatal(err)
		}
		d, err := delta.New(c)
		if err != nil {
			t.Fatal(err)
		}
		ds = append(ds, d)
	}
	// Ingestion order does not matter, and a repeat adds nothing (SPEC-1 §8).
	forward, err := delta.SetOf(ds...)
	if err != nil {
		t.Fatal(err)
	}
	var reversed []delta.Delta
	for i := len(ds) - 1; i >= 0; i-- {
		reversed = append(reversed, ds[i], ds[i])
	}
	backward, err := delta.SetOf(reversed...)
	if err != nil {
		t.Fatal(err)
	}
	want := vt.List(t, mustGet(t, f, "ids"))
	got := forward.IDs()
	if len(got) != len(want) {
		t.Fatalf("set has %d ids, want %d", len(got), len(want))
	}
	for i := range want {
		if got[i] != want[i].(string) {
			t.Errorf("id %d: %s, want %s", i, got[i], want[i])
		}
	}
	for _, s := range []*delta.Set{forward, backward, delta.Merge(forward, backward)} {
		if dg := delta.Digest(s.IDs()); dg != vt.Str(t, f, "digest") {
			t.Errorf("digest %s, want %s", dg, vt.Str(t, f, "digest"))
		}
	}
}

func mustGet(t *testing.T, o interface {
	Get(string) (any, bool)
}, key string) any {
	t.Helper()
	v, ok := o.Get(key)
	if !ok {
		t.Fatalf("no field %q", key)
	}
	return v
}

// SPEC-2 §4.3: "Sets verify every id on insert." A delta whose id is not the content address
// of its claims is refused. Review finding 2.
func TestSetRefusesAForgedID(t *testing.T) {
	a, _ := delta.New(delta.Claims{Author: "a", Pointers: []delta.Pointer{{Role: "r", Target: delta.Str("x")}}})
	b, _ := delta.New(delta.Claims{Author: "b", Pointers: []delta.Pointer{{Role: "r", Target: delta.Str("y")}}})
	forged := a
	forged.Claims = b.Claims
	s := delta.NewSet()
	if err := s.Add(forged); err == nil {
		t.Fatal("the set accepted claims under another delta's id")
	}
	if err := s.Add(a); err != nil || !s.Has(a.ID) {
		t.Fatalf("the set refused a true delta: %v", err)
	}
}

// The set holds its own copy: a caller that changes its slices later, or changes a delta it
// read back, does not change the held claims. Review finding 2.
func TestSetHoldsItsOwnCopy(t *testing.T) {
	d, _ := delta.New(delta.Claims{Author: "a", Pointers: []delta.Pointer{
		{Role: "r", Target: delta.Str("x")}, {Role: "b", Target: delta.BytesOf("m", []byte{1, 2})}}})
	s := delta.NewSet()
	if err := s.Add(d); err != nil {
		t.Fatal(err)
	}
	d.Claims.Pointers[0].Role = "changed"
	d.Claims.Pointers[1].Target.Value[0] = 9
	got, _ := s.Get(d.ID)
	got.Claims.Pointers[0].Target = delta.Str("changed too")
	listed := s.Deltas()
	listed[0].Claims.Pointers[0].Role = "changed by a reader"
	listed[0].Claims.Pointers[1].Target.Value[0] = 7
	for _, h := range []delta.Delta{mustGetDelta(t, s, d.ID), s.Deltas()[0]} {
		if h.Claims.Pointers[0].Role != "r" || h.Claims.Pointers[0].Target.Str != "x" || h.Claims.Pointers[1].Target.Value[0] != 1 {
			t.Fatalf("the held delta changed: %+v", h.Claims.Pointers)
		}
		if re, _ := delta.New(h.Claims); re.ID != d.ID {
			t.Fatal("the held claims no longer hash to the id")
		}
	}
}

func mustGetDelta(t *testing.T, s *delta.Set, id string) delta.Delta {
	t.Helper()
	d, ok := s.Get(id)
	if !ok {
		t.Fatal("missing")
	}
	return d
}
