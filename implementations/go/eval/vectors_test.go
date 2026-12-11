package eval_test

import (
	"encoding/hex"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/eval"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

// fixture reads the fixture deltas of an l1-eval file. Each listed id must recompute.
func fixture(t *testing.T, f *jsonstrict.Object) *delta.Set {
	t.Helper()
	raw, ok := f.Get("fixture")
	if !ok {
		t.Fatal("no fixture")
	}
	list, _ := vt.Obj(t, raw).Get("deltas")
	set := delta.NewSet()
	for _, item := range vt.List(t, list) {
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
		set.Add(d)
	}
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
	set := fixture(t, f)
	var reg *eval.Registry
	if schemas, ok := f.Get("schemas"); ok {
		var err error
		if reg, err = eval.NewRegistry(vt.List(t, schemas)); err != nil {
			t.Fatal(err)
		}
	}
	var readings *eval.Readings
	if rs, ok := f.Get("readings"); ok {
		var err error
		if readings, err = eval.NewReadings(vt.List(t, rs)); err != nil {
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
		env := eval.Env{Input: set, Registry: reg, Readings: readings}
		if root, ok := c.Get("root"); ok {
			env.Root, env.HasRoot = root.(string), true
		}
		if now, ok := c.Get("now"); ok {
			env.Input = eval.ValidAt(set, now.(float64))
		}
		r, err := eval.Eval(term, env)
		if err != nil {
			t.Errorf("%s: eval: %v", name, err)
			continue
		}
		if got := encode(t, r.Canonical()); got != vt.Str(t, c, "expectedCanonicalHex") {
			t.Errorf("%s:\n got %s\nwant %s", name, got, vt.Str(t, c, "expectedCanonicalHex"))
		}
	}
}

// runRejects checks that every term of rejects[] fails closed: at parse time, or with an
// evaluation error over the file's fixture (GUESSES.md, G35).
func runRejects(t *testing.T, file string) {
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
			if reg, err = eval.NewRegistry(vt.List(t, schemas)); err != nil {
				t.Logf("%s: refused at registry build: %v", name, err)
				continue
			}
		}
		tv, _ := c.Get("term")
		term, err := eval.ParseTerm(tv)
		if err != nil {
			t.Logf("%s: refused at parse: %v", name, err)
			continue
		}
		_, err = eval.Eval(term, eval.Env{Input: set, Registry: reg, Readings: readings})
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
	runRejects(t, "l1-eval/eval-setalgebra.json")
}

func TestEvalHView(t *testing.T) { runCases(t, "l1-eval/eval-hview.json") }

func TestEvalReflective(t *testing.T) { runCases(t, "l1-eval/eval-reflective.json") }

func TestEvalHoles(t *testing.T) { runCases(t, "l1-eval/eval-holes.json") }

func TestEvalResolve(t *testing.T) {
	runCases(t, "l1-eval/eval-resolve.json")
	runRejects(t, "l1-eval/eval-resolve.json")
}

func TestEvalExpand(t *testing.T) { runCases(t, "l1-eval/eval-expand.json") }
func TestEvalBytes(t *testing.T)  { runCases(t, "l1-eval/eval-bytes.json") }
func TestEvalDistinct(t *testing.T) {
	runCases(t, "l1-eval/eval-distinct.json")
	runRejects(t, "l1-eval/eval-distinct.json")
}
func TestEvalRelational(t *testing.T) {
	runCases(t, "l1-eval/eval-relational.json")
	runRejects(t, "l1-eval/eval-relational.json")
}
