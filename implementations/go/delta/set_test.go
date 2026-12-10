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
	forward := delta.NewSet(ds...)
	var reversed []delta.Delta
	for i := len(ds) - 1; i >= 0; i-- {
		reversed = append(reversed, ds[i], ds[i])
	}
	backward := delta.NewSet(reversed...)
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
