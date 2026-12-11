package eval_test

import (
	"sort"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/eval"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
)

func strs(t *testing.T, v any) []string {
	var out []string
	for _, x := range vt.List(t, v) {
		out = append(out, x.(string))
	}
	return out
}

func sameSet(a, b []string) bool {
	a, b = append([]string{}, a...), append([]string{}, b...)
	sort.Strings(a)
	sort.Strings(b)
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

// l1-eval/eval-anchored.json: S(E), the anchor analysis and anchored reads (SPEC-17 proposal).
func TestEvalAnchored(t *testing.T) {
	f := vt.Obj(t, vt.Load(t, "l1-eval/eval-anchored.json"))
	set, byName := fixtureNamed(t, f)
	nameOf := map[string]string{}
	for n, id := range byName {
		nameOf[id] = n
	}
	names := func(s *delta.Set) []string {
		var out []string
		for _, id := range s.IDs() {
			out = append(out, nameOf[id])
		}
		return out
	}
	schemas, _ := f.Get("schemas")
	rs, _ := f.Get("readings")
	readings, err := eval.NewReadings(vt.List(t, rs))
	if err != nil {
		t.Fatal(err)
	}
	reg, err := eval.NewRegistry(vt.List(t, schemas), readings)
	if err != nil {
		t.Fatal(err)
	}
	sc, _ := f.Get("scopeCases")
	for _, item := range vt.List(t, sc) {
		c := vt.Obj(t, item)
		d := set
		if ex, ok := c.Get("excluded"); ok {
			drop := map[string]bool{}
			for _, n := range strs(t, ex) {
				drop[byName[n]] = true
			}
			d = delta.Fork(set, func(x delta.Delta) bool { return !drop[x.ID] })
		}
		ents, _ := c.Get("entities")
		want, _ := c.Get("expectedMembers")
		if got := names(eval.Scope(d, strs(t, ents))); !sameSet(got, strs(t, want)) {
			t.Errorf("scope %s: %v, want %v", vt.Str(t, c, "name"), got, strs(t, want))
		}
	}
	ac, _ := f.Get("analysisCases")
	if n := len(vt.List(t, ac)); n != 20 {
		t.Errorf("eval-anchored.json holds %d analysis cases, want 20", n)
	}
	for _, item := range vt.List(t, ac) {
		c := vt.Obj(t, item)
		name := vt.Str(t, c, "name")
		tv, _ := c.Get("term")
		term, err := eval.ParseTerm(tv)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		got := eval.Analyze(term, reg)
		want := vt.Obj(t, mustGet(t, vt.Obj(t, item), "expected"))
		anchored, _ := want.Get("anchored")
		if got.Anchored != anchored.(bool) {
			t.Errorf("analysis %s: anchored=%v (%s)", name, got.Anchored, got.Reason)
			continue
		}
		if got.Anchored {
			if a, _ := want.Get("anchors"); !sameSet(got.Anchors, strs(t, a)) {
				t.Errorf("analysis %s: anchors %v", name, got.Anchors)
			}
		} else if got.Reason != vt.Str(t, want, "reason") {
			t.Errorf("analysis %s: reason %s, want %s", name, got.Reason, vt.Str(t, want, "reason"))
		}
	}
	rc, _ := f.Get("readCases")
	for _, item := range vt.List(t, rc) {
		c := vt.Obj(t, item)
		name := vt.Str(t, c, "name")
		tv, _ := c.Get("term")
		term, err := eval.ParseTerm(tv)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		now := mustGet(t, c, "now").(float64)
		root := vt.Str(t, c, "root")
		env := eval.Env{Registry: reg}
		r, scope, members, err := eval.AnchoredRead(term, set, root, now, env)
		if err != nil {
			t.Errorf("read %s: %v", name, err)
			continue
		}
		if got := encode(t, r.Canonical()); got != vt.Str(t, c, "expectedCanonicalHex") {
			t.Errorf("read %s: anchored result %s", name, got)
		}
		if want := strs(t, mustGet(t, c, "expectedScope")); !sameSet(scope, want) {
			t.Errorf("read %s: scope %v, want %v", name, scope, want)
		}
		if want := strs(t, mustGet(t, c, "expectedMembers")); !sameSet(names(members), want) {
			t.Errorf("read %s: members %v, want %v", name, names(members), want)
		}
		// The same term over the whole set gives the same bytes (SPEC-17 §6, the theorem).
		valid, err := eval.ValidAt(set, now)
		if err != nil {
			t.Fatal(err)
		}
		full := eval.Env{Input: valid, Root: root, HasRoot: true, Registry: reg}
		fr, err := eval.Eval(term, full)
		if err != nil || encode(t, fr.Canonical()) != vt.Str(t, c, "expectedCanonicalHex") {
			t.Errorf("read %s: whole-set evaluation differs (%v)", name, err)
		}
	}
}
