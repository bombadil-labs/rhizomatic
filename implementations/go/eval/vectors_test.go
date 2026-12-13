package eval_test

import (
	"encoding/hex"
	"errors"
	"math"
	"reflect"
	"sort"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/eval"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

// fixture reads the fixture deltas of an l1-eval file. Each listed id must recompute. Most
// files hold {"deltas": [...]}; eval-time.json holds a map from a name to a delta
// (GUESSES.md, G50). The names map to ids.
func fixtureNamed(t *testing.T, f *jsonstrict.Object) (*delta.Set, map[string]string) {
	t.Helper()
	raw, ok := f.Get("fixture")
	if !ok {
		t.Fatal("no fixture")
	}
	fo := vt.Obj(t, raw)
	var items []any
	var names []string
	if list, ok := fo.Get("deltas"); ok {
		items = vt.List(t, list)
		for _, it := range items {
			n, _ := vt.Obj(t, it).Get("name")
			s, _ := n.(string)
			names = append(names, s)
		}
	} else {
		for _, k := range fo.Keys {
			v, _ := fo.Get(k)
			items, names = append(items, v), append(names, k)
		}
	}
	set := delta.NewSet()
	byName := map[string]string{}
	for i, item := range items {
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
		if id, ok := o.Get("id"); ok && id.(string) != d.ID {
			t.Fatalf("fixture delta id %s recomputes to %s", id, d.ID)
		}
		if s, ok := o.Get("sig"); ok {
			d.Sig = s.(string)
		}
		mustAdd(t, set, d)
		if names[i] != "" {
			byName[names[i]] = d.ID
		}
	}
	return set, byName
}

func fixture(t *testing.T, f *jsonstrict.Object) *delta.Set {
	t.Helper()
	set, _ := fixtureNamed(t, f)
	return set
}

func encode(t *testing.T, v cbor.Value) string {
	t.Helper()
	b, err := cbor.Encode(v)
	if err != nil {
		t.Fatal(err)
	}
	return hex.EncodeToString(b)
}

// runCases evaluates each case term over the fixture and compares expectedCanonicalHex.
// A case without "now" is a raw evaluation over all held deltas (GUESSES.md, G36).
func runCases(t *testing.T, file string) {
	f := vt.Obj(t, vt.Load(t, file))
	set, byName := fixtureNamed(t, f)
	var readings *eval.Readings
	if rs, ok := f.Get("readings"); ok {
		var err error
		if readings, err = eval.NewReadings(vt.List(t, rs)); err != nil {
			t.Fatal(err)
		}
	}
	var reg *eval.Registry
	if schemas, ok := f.Get("schemas"); ok {
		var err error
		if reg, err = eval.NewRegistry(vt.List(t, schemas), readings); err != nil {
			t.Fatal(err)
		}
	}
	cases, _ := f.Get("cases")
	for _, item := range vt.List(t, cases) {
		c := vt.Obj(t, item)
		name := vt.Str(t, c, "name")
		tv, _ := c.Get("term")
		term, err := eval.ParseTerm(tv)
		if err != nil {
			t.Errorf("%s: parse: %v", name, err)
			continue
		}
		if want, ok := c.Get("termHash"); ok {
			if h, err := term.Hash(); err != nil || h != want.(string) {
				t.Errorf("%s: termHash %s, want %s (%v)", name, h, want, err)
			}
		}
		input := set
		if names, ok := c.Get("input"); ok {
			// The case reads only the named fixture deltas (eval-time.json).
			input = delta.NewSet()
			for _, n := range vt.List(t, names) {
				d, ok := set.Get(byName[n.(string)])
				if !ok {
					t.Fatalf("%s: no fixture delta %v", name, n)
				}
				mustAdd(t, input, d)
			}
		}
		env := eval.Env{Input: input, Registry: reg}
		if want, ok := c.Get("expectedClosure"); ok {
			m := eval.FirstAliased(term)
			got, err := eval.Closure(m, env)
			var ws []string
			for _, w := range vt.List(t, want) {
				ws = append(ws, w.(string))
			}
			if err != nil || len(got) != len(ws) {
				t.Errorf("%s: closure %q, want %q (%v)", name, got, ws, err)
			} else {
				for i := range ws {
					if got[i] != ws[i] {
						t.Errorf("%s: closure %q, want %q", name, got, ws)
						break
					}
				}
			}
		}
		// A case without "root" evaluates with no root (GUESSES.md, G51, closed by issue #260).
		if root, ok := c.Get("root"); ok {
			env.Root, env.HasRoot = root.(string), true
		}
		if now, ok := c.Get("now"); ok {
			valid, err := eval.ValidAt(input, now.(float64))
			if err != nil {
				t.Fatalf("%s: %v", name, err)
			}
			env.Input = valid
		}
		r, err := eval.Eval(term, env)
		if err != nil {
			t.Errorf("%s: eval: %v", name, err)
			continue
		}
		if got := encode(t, r.Canonical()); got != vt.Str(t, c, "expectedCanonicalHex") {
			t.Errorf("%s:\n got %s\nwant %s", name, got, vt.Str(t, c, "expectedCanonicalHex"))
		}
		checkPinned(t, name, c, r)
	}
}

// checkPinned compares every other pinned output of a case: the JSON rendering ("expected",
// "expectedView"), the ids ("expectedIds") and one View leaf ("leafProp", "leafCanonicalHex").
// Review finding 8.
func checkPinned(t *testing.T, name string, c *jsonstrict.Object, r eval.Result) {
	t.Helper()
	got := eval.ViewJSON(r.Canonical())
	if want, ok := c.Get("expectedView"); ok && !eval.JSONEqual(got, want) {
		t.Errorf("%s: expectedView differs", name)
	}
	if want, ok := c.Get("expected"); ok {
		switch {
		case r.Sort == eval.SortDSet && r.Negated == nil:
			// The JSON form of a plain DSet result is {"ids": [...]} (eval-basic.json).
			got = &jsonstrict.Object{Keys: []string{"ids"}, Values: map[string]any{"ids": got}}
		case r.Sort == eval.SortHView:
			// "expected" summarizes an HView by entry ids only: {"id": ...} objects in
			// eval-hview.json, bare id strings in eval-aliased.json (GUESSES.md, G61).
			got = hviewSummary(r.HView, want)
		}
		if !eval.JSONEqual(got, want) {
			t.Errorf("%s: expected differs", name)
		}
	}
	if want, ok := c.Get("expectedIds"); ok {
		if r.Sort != eval.SortDSet {
			t.Errorf("%s: expectedIds on a %v result", name, r.Sort)
		} else if !eval.JSONEqual(ViewIDs(r), want) {
			t.Errorf("%s: expectedIds differ", name)
		}
	}
	if leaf, ok := c.Get("leafProp"); ok {
		v, found := r.View.Get(leaf.(string))
		if r.Sort != eval.SortView || !found || encode(t, v) != vt.Str(t, c, "leafCanonicalHex") {
			t.Errorf("%s: leaf %v differs", name, leaf)
		}
	} else if c.Has("leafCanonicalHex") {
		t.Errorf("%s: leafCanonicalHex without leafProp", name)
	}
}

// ViewIDs returns the ids of a DSet result as a JSON array.
func ViewIDs(r eval.Result) []any {
	var out []any
	for _, id := range r.Set.IDs() {
		out = append(out, id)
	}
	if out == nil {
		out = []any{}
	}
	return out
}

// runRejects checks that every term of rejects[] fails closed: at parse time, or with an
// evaluation error over the file's fixture (GUESSES.md, G35). A reject with "root" evaluates at
// that root. A reject with "forgedDelta" adds that delta, with its given id, to the fixture: the
// set must refuse it on insert (SPEC-2 §4.3), after the fixture deltas and before them. want is the number of rejects that the file holds,
// so that an emptied list fails.
func runRejects(t *testing.T, file string, want int) {
	f := vt.Obj(t, vt.Load(t, file))
	set := delta.NewSet()
	if f.Has("fixture") {
		set = fixture(t, f)
	}
	var readings *eval.Readings
	if rs, ok := f.Get("readings"); ok {
		var err error
		if readings, err = eval.NewReadings(vt.List(t, rs)); err != nil {
			t.Fatal(err)
		}
	}
	rejects, _ := f.Get("rejects")
	if got := len(vt.List(t, rejects)); got != want {
		t.Errorf("%s holds %d rejects, want %d", file, got, want)
	}
	for _, item := range vt.List(t, rejects) {
		c := vt.Obj(t, item)
		name := vt.Str(t, c, "name")
		// A reject carries its own schemas when it needs a registry; else the file's.
		schemas, ok := c.Get("schemas")
		if !ok {
			schemas, ok = f.Get("schemas")
		}
		var reg *eval.Registry
		if ok {
			var err error
			if reg, err = eval.NewRegistry(vt.List(t, schemas), readings); err != nil {
				t.Logf("%s: refused at registry build: %v", name, err)
				continue
			}
		}
		input := set
		if fv, ok := c.Get("forgedDelta"); ok {
			// The forged delta keeps its given id: the set, not this runner, must check it.
			fo := vt.Obj(t, fv)
			cv, _ := fo.Get("claims")
			claims, err := delta.ClaimsFromJSON(cv)
			if err != nil {
				t.Errorf("%s: the forged claims must be valid: %v", name, err)
				continue
			}
			// The set itself must refuse the forged delta on insert, not a later step
			// (SPEC-2 §4.3): after the fixture deltas and before them. A held delta stays.
			given := delta.Delta{ID: vt.Str(t, fo, "id"), Claims: claims}
			refuse := func(s *delta.Set, order string) {
				if err := s.Add(given); err != nil {
					t.Logf("%s: refused at insert %s the fixture: %v", name, order, err)
				} else {
					t.Errorf("%s: the set accepted the forged delta %s the fixture", name, order)
				}
			}
			after, before := delta.NewSet(), delta.NewSet()
			for _, d := range set.Deltas() {
				mustAdd(t, after, d)
			}
			refuse(after, "after")
			refuse(before, "before")
			for _, d := range set.Deltas() {
				mustAdd(t, before, d)
			}
			for _, got := range []*delta.Set{after, before} {
				if !reflect.DeepEqual(got.Deltas(), set.Deltas()) {
					t.Errorf("%s: the set does not hold the fixture deltas", name)
				}
			}
			continue
		}
		env := eval.Env{Input: input, Registry: reg}
		if root, ok := c.Get("root"); ok {
			env.Root, env.HasRoot = root.(string), true
		}
		tv, _ := c.Get("term")
		term, err := eval.ParseTerm(tv)
		if err != nil {
			t.Logf("%s: refused at parse: %v", name, err)
			continue
		}
		_, err = eval.Eval(term, env)
		if err == nil {
			t.Errorf("%s: parsed and evaluated", name)
			continue
		}
		t.Logf("%s: refused at evaluation: %v", name, err)
	}
}

func TestEvalBasic(t *testing.T) { runCases(t, "l1-eval/eval-basic.json") }

func TestEvalSetAlgebra(t *testing.T) {
	runCases(t, "l1-eval/eval-setalgebra.json")
	runRejects(t, "l1-eval/eval-setalgebra.json", 7)
}

func TestEvalHView(t *testing.T) { runCases(t, "l1-eval/eval-hview.json") }

func TestEvalReflective(t *testing.T) { runCases(t, "l1-eval/eval-reflective.json") }

func TestEvalHoles(t *testing.T) { runCases(t, "l1-eval/eval-holes.json") }

func TestEvalResolve(t *testing.T) {
	runCases(t, "l1-eval/eval-resolve.json")
	runRejects(t, "l1-eval/eval-resolve.json", 3)
}

func TestEvalExpand(t *testing.T) { runCases(t, "l1-eval/eval-expand.json") }
func TestEvalBytes(t *testing.T)  { runCases(t, "l1-eval/eval-bytes.json") }
func TestEvalDistinct(t *testing.T) {
	runCases(t, "l1-eval/eval-distinct.json")
	runRejects(t, "l1-eval/eval-distinct.json", 3)
}
func TestEvalRelational(t *testing.T) {
	runCases(t, "l1-eval/eval-relational.json")
	runRejects(t, "l1-eval/eval-relational.json", 3)
}

func TestEvalTime(t *testing.T) {
	runCases(t, "l1-eval/eval-time.json")
	f := vt.Obj(t, vt.Load(t, "l1-eval/eval-time.json"))
	// A non-finite now is refused (SPEC-2 §5). vectors/README.md, "Non-finite numbers": the
	// string stands for the IEEE-754 value; the runner passes the number, never the string.
	spelled := map[string]float64{"NaN": math.NaN(), "Infinity": math.Inf(1), "-Infinity": math.Inf(-1)}
	set, byName := fixtureNamed(t, f)
	rejects, _ := f.Get("rejects")
	if got := len(vt.List(t, rejects)); got != 3 {
		t.Errorf("eval-time.json holds %d rejects, want 3", got)
	}
	for _, item := range vt.List(t, rejects) {
		c := vt.Obj(t, item)
		name := vt.Str(t, c, "name")
		now, ok := spelled[vt.Str(t, c, "now")]
		if !ok {
			t.Errorf("%s: now is not a spelled non-finite number", name)
			continue
		}
		input := delta.NewSet()
		names, _ := c.Get("input")
		for _, n := range vt.List(t, names) {
			d, ok := set.Get(byName[n.(string)])
			if !ok {
				t.Fatalf("%s: no fixture delta %v", name, n)
			}
			mustAdd(t, input, d)
		}
		tv, _ := c.Get("term")
		term, err := eval.ParseTerm(tv)
		if err != nil {
			t.Errorf("%s: parse: %v", name, err)
			continue
		}
		valid, err := eval.ValidAt(input, now)
		if err == nil {
			if _, err := eval.Eval(term, eval.Env{Input: valid}); err == nil {
				t.Errorf("%s: a non-finite now was accepted", name)
				continue
			}
			t.Errorf("%s: refused, but not for its now: %v", name, err)
			continue
		}
		t.Logf("%s: refused: %v", name, err)
	}
	// A loader at now ignores a definition whose validity excludes now (SPEC-1 §6, SPEC-3 §5).
	defs, _ := f.Get("expiringDefinitions")
	for _, item := range vt.List(t, defs) {
		o := vt.Obj(t, item)
		cv, _ := o.Get("claims")
		c, err := delta.ClaimsFromJSON(cv)
		if err != nil {
			t.Fatal(err)
		}
		d, err := delta.New(c)
		if err != nil || d.ID != vt.Str(t, o, "id") {
			t.Fatalf("definition id %s, %v", d.ID, err)
		}
		vocab := eval.VocabSchema
		if vt.Str(t, o, "kind") == "hyperschema" {
			vocab = eval.VocabHyperSchema
		}
		validAt, _ := o.Get("validAt")
		expiredAt, _ := o.Get("expiredAt")
		set := mustSet(t, d)
		def, found, err := eval.LoadDefinition(set, validAt.(float64), vt.Str(t, o, "entity"), vocab)
		if err != nil || !found || def.Name != vt.Str(t, o, "expectedName") {
			t.Errorf("%s at validAt: %q %v %v", vt.Str(t, o, "entity"), def.Name, found, err)
		}
		if vocab == eval.VocabHyperSchema {
			_, err = eval.DecodeTerm(def.Bytes)
		} else {
			_, err = eval.DecodeSchema(def.Bytes)
		}
		if err != nil {
			t.Errorf("%s: decode: %v", vt.Str(t, o, "entity"), err)
		}
		if _, found, err := eval.LoadDefinition(set, expiredAt.(float64), vt.Str(t, o, "entity"), vocab); err != nil || found {
			t.Errorf("%s at expiredAt: found=%v %v", vt.Str(t, o, "entity"), found, err)
		}
	}
}

func TestEvalAliased(t *testing.T) {
	runCases(t, "l1-eval/eval-aliased.json")
	f := vt.Obj(t, vt.Load(t, "l1-eval/eval-aliased.json"))
	set, byName := fixtureNamed(t, f)
	sigs, _ := f.Get("signatures")
	for _, item := range vt.List(t, sigs) {
		c := vt.Obj(t, item)
		d, ok := set.Get(byName[vt.Str(t, c, "delta")])
		if !ok {
			t.Fatalf("%s: no fixture delta", vt.Str(t, c, "name"))
		}
		if got := encode(t, eval.RelationSignature(d)); got != vt.Str(t, c, "canonicalHex") {
			t.Errorf("%s: signature %s", vt.Str(t, c, "name"), got)
		}
	}
}

// TestEvalStrictKeys requires the parser to refuse each term (SPEC-2 §8). A refusal at
// evaluation is a refusal for another reason: an unregistered schema, an unbound hole.
func TestEvalStrictKeys(t *testing.T) {
	f := vt.Obj(t, vt.Load(t, "l1-eval/eval-strict-keys.json"))
	rejects, _ := f.Get("rejects")
	items := vt.List(t, rejects)
	if len(items) != 24 {
		t.Errorf("eval-strict-keys.json holds %d rejects, want 24", len(items))
	}
	for _, item := range items {
		c := vt.Obj(t, item)
		name := vt.Str(t, c, "name")
		tv, _ := c.Get("term")
		_, err := eval.ParseTerm(tv)
		var pe *eval.ParseError
		if !errors.As(err, &pe) {
			t.Errorf("%s: the parser must refuse it with a diagnostic, got %v", name, err)
			continue
		}
		// The pinned SPEC-2 §8 kind, and the path where one is pinned.
		ev, _ := c.Get("error")
		eo := vt.Obj(t, ev)
		if pe.Kind != vt.Str(t, eo, "kind") {
			t.Errorf("%s: kind %s, want %s", name, pe.Kind, vt.Str(t, eo, "kind"))
		}
		if eo.Has("path") && pe.Path != vt.Str(t, eo, "path") {
			t.Errorf("%s: path %q, want %q", name, pe.Path, vt.Str(t, eo, "path"))
		}
		t.Logf("%s: refused at parse: %v", name, err)
	}
}

func mustAdd(t *testing.T, s *delta.Set, d delta.Delta) {
	t.Helper()
	if err := s.Add(d); err != nil {
		t.Fatal(err)
	}
}

func mustSet(t *testing.T, ds ...delta.Delta) *delta.Set {
	t.Helper()
	s, err := delta.SetOf(ds...)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// hviewSummary renders an HView as {"id", "props": {name: [entry...]}}, each entry its delta id,
// in the entry shape that want uses: an object {"id": ...} or a bare string.
func hviewSummary(hv *eval.HView, want any) any {
	asObject := true
	if w, ok := want.(*jsonstrict.Object); ok {
		if props, ok := w.Get("props"); ok {
			if po, ok := props.(*jsonstrict.Object); ok {
				for _, k := range po.Keys {
					if list, ok := po.Values[k].([]any); ok && len(list) > 0 {
						_, isStr := list[0].(string)
						asObject = !isStr
						break
					}
				}
			}
		}
	}
	props := &jsonstrict.Object{Values: map[string]any{}}
	names := make([]string, 0, len(hv.Props))
	for n := range hv.Props {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, n := range names {
		var ids []string
		for _, e := range hv.Props[n] {
			ids = append(ids, e.Delta.ID)
		}
		sort.Strings(ids)
		list := make([]any, len(ids))
		for i, id := range ids {
			if asObject {
				list[i] = &jsonstrict.Object{Keys: []string{"id"}, Values: map[string]any{"id": id}}
			} else {
				list[i] = id
			}
		}
		props.Keys = append(props.Keys, n)
		props.Values[n] = list
	}
	return &jsonstrict.Object{Keys: []string{"id", "props"}, Values: map[string]any{"id": hv.ID, "props": props}}
}
