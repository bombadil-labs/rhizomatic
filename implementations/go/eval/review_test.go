package eval_test

import (
	"math"
	"strings"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/eval"
)

func newDelta(t *testing.T, ts float64, author string, ptrs ...delta.Pointer) delta.Delta {
	t.Helper()
	d, err := delta.New(delta.Claims{Timestamp: ts, ValidFrom: ts, Author: author, Pointers: ptrs})
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func ptr(role string, target delta.Target) delta.Pointer {
	return delta.Pointer{Role: role, Target: target}
}

const bootHex = "a362696ea362696ea362696e65696e707574626f70646d61736b66706f6c6963796464726f70626f706673656c6563746470726564a16a686173506f696e746572a16c746172676574456e74697479a16376617264726f6f74626f706567726f7570636b65796f6279546172676574436f6e74657874"

// SPEC-3 §5: the .defines pointer itself targets the schema entity with context "definition".
// Review finding 3: role and context came from different pointers.
func TestDefinitionNeedsItsOwnDefinesPointer(t *testing.T) {
	for _, vocab := range []string{eval.VocabHyperSchema, eval.VocabSchema} {
		rest := []delta.Pointer{
			ptr(vocab+".name", delta.Str("S")), ptr(vocab+".alg", delta.Num(1)), ptr(vocab+".term", delta.Str(bootHex)),
		}
		cases := map[string][]delta.Pointer{
			"defines in another context": append([]delta.Pointer{
				ptr(vocab+".defines", delta.EntityIn("schema:x", "wrong")),
				ptr("other", delta.EntityIn("schema:x", "definition"))}, rest...),
			"defines with no context": append([]delta.Pointer{
				ptr(vocab+".defines", delta.Entity("schema:x")),
				ptr("other", delta.EntityIn("schema:x", "definition"))}, rest...),
			"defines at another entity": append([]delta.Pointer{
				ptr(vocab+".defines", delta.EntityIn("schema:y", "definition")),
				ptr("other", delta.EntityIn("schema:x", "definition"))}, rest...),
		}
		for name, ptrs := range cases {
			set := mustSet(t, newDelta(t, 1, "a", ptrs...))
			if _, found, err := eval.LoadDefinition(set, 1, "schema:x", vocab); found || err != nil {
				t.Errorf("%s, %s: found=%v err=%v", vocab, name, found, err)
			}
		}
		ok := mustSet(t, newDelta(t, 1, "a", append([]delta.Pointer{
			ptr(vocab+".defines", delta.EntityIn("schema:x", "definition"))}, rest...)...))
		if def, found, err := eval.LoadDefinition(ok, 1, "schema:x", vocab); !found || err != nil || def.Name != "S" {
			t.Errorf("%s: a true definition: found=%v err=%v", vocab, found, err)
		}
	}
}

// SPEC-2 §5: now is a required, finite number. Review finding 4.
func TestValidityReadsRefuseNonFiniteNow(t *testing.T) {
	d := newDelta(t, 1, "a", ptr("r", delta.EntityIn("e", "c")))
	set := mustSet(t, d)
	term, err := eval.ParseTerm(parseJSON(t, `{"op":"group","key":"byTargetContext","in":"input"}`))
	if err != nil {
		t.Fatal(err)
	}
	for _, now := range []float64{math.NaN(), math.Inf(1), math.Inf(-1)} {
		if _, err := eval.ValidAt(set, now); err == nil {
			t.Errorf("ValidAt accepted %v", now)
		}
		if _, _, _, err := eval.AnchoredRead(term, set, "e", now, eval.Env{}); err == nil {
			t.Errorf("AnchoredRead accepted %v", now)
		}
		for _, vocab := range []string{eval.VocabHyperSchema, eval.VocabSchema} {
			if _, _, err := eval.LoadDefinition(set, now, "e", vocab); err == nil {
				t.Errorf("LoadDefinition(%s) accepted %v", vocab, now)
			}
		}
	}
}

// SPEC-17 §§5-6: an unanchored term has no footprint-bounded read. AnchoredRead refuses it
// rather than evaluate it over an incomplete set. Review finding 5.
func TestAnchoredReadRefusesAnUnanchoredTerm(t *testing.T) {
	fact := newDelta(t, 1, "a", ptr("subject", delta.EntityIn("e", "p")))
	grant := newDelta(t, 1, "a", ptr("grant", delta.Entity("elsewhere")))
	set := mustSet(t, fact, grant)
	src := `{"op":"group","key":"byTargetContext","in":{"op":"select","pred":{"inView":{"term":{"op":"select","pred":{"match":{"field":"author","cmp":"eq","const":"a"}},"in":"input"},"field":"author","extract":{"field":"author"}}},"in":"input"}}`
	term, err := eval.ParseTerm(parseJSON(t, src))
	if err != nil {
		t.Fatal(err)
	}
	if a := eval.Analyze(term, nil); a.Anchored || a.Reason != "reflection" {
		t.Fatalf("analysis %+v", a)
	}
	_, _, _, err = eval.AnchoredRead(term, set, "e", 1, eval.Env{})
	if err == nil || !strings.Contains(err.Error(), "unanchored") {
		t.Fatalf("AnchoredRead gave %v", err)
	}
}

// SPEC-17 §§5-6: the first usable conjunct pins the inView; later pins add no anchor.
// Review finding 6.
func TestInViewTakesTheFirstUsablePin(t *testing.T) {
	src := `{"op":"group","key":"byTargetContext","in":{"op":"select","pred":{"inView":{"term":{"op":"select","pred":{"and":[{"match":{"field":"author","cmp":"eq","const":"x"}},{"and":[{"hasPointer":{"targetEntity":"A"}},{"hasPointer":{"targetEntity":"B"}}]}]},"in":"input"},"field":"author","extract":{"field":"author"}}},"in":"input"}}`
	term, err := eval.ParseTerm(parseJSON(t, src))
	if err != nil {
		t.Fatal(err)
	}
	a := eval.Analyze(term, nil)
	if !a.Anchored || len(a.Anchors) != 1 || a.Anchors[0] != "A" {
		t.Fatalf("analysis %+v, want anchors [A]", a)
	}
	// A root pin first: the anchor is dynamic, and the literal after it adds nothing.
	src = strings.Replace(src, `{"hasPointer":{"targetEntity":"A"}}`, `{"hasPointer":{"targetEntity":{"var":"root"}}}`, 1)
	term, _ = eval.ParseTerm(parseJSON(t, src))
	if a := eval.Analyze(term, nil); !a.Anchored || len(a.Anchors) != 0 {
		t.Fatalf("analysis %+v, want no static anchor", a)
	}
}

// SPEC-5 §2.1 and §3: an unexpanded reference renders as its id string, so the string folds
// count it. Review finding 7.
func TestMergeCountsARenderedReference(t *testing.T) {
	d1 := newDelta(t, 1, "a", ptr("subject", delta.EntityIn("e", "p")), ptr("value", delta.Entity("zeta")))
	d2 := newDelta(t, 2, "a", ptr("subject", delta.EntityIn("e", "p")), ptr("value", delta.Ref("1e20aa")))
	d3 := newDelta(t, 3, "a", ptr("subject", delta.EntityIn("e", "p")), ptr("value", delta.Str("mid")))
	set := mustSet(t, d1, d2, d3)
	for fn, expect := range map[string]any{
		"max":          "zeta",
		"min":          "1e20aa",
		"concatSorted": []any{"1e20aa", "mid", "zeta"},
	} {
		src := `{"op":"resolve","schema":{"default":{"merge":"` + fn + `"}},"in":{"op":"group","key":"byTargetContext","in":"input"}}`
		term, err := eval.ParseTerm(parseJSON(t, src))
		if err != nil {
			t.Fatal(err)
		}
		r, err := eval.Eval(term, eval.Env{Input: set, Root: "e", HasRoot: true})
		if err != nil {
			t.Fatal(err)
		}
		got := eval.ViewJSON(r.View)
		if !eval.JSONEqual(got, parseJSON(t, `{"p":`+jsonOf(expect)+`}`)) {
			t.Errorf("merge %s: %v", fn, got)
		}
	}
}

func jsonOf(v any) string {
	switch x := v.(type) {
	case string:
		return `"` + x + `"`
	case []any:
		parts := make([]string, len(x))
		for i, e := range x {
			parts[i] = jsonOf(e)
		}
		return "[" + strings.Join(parts, ",") + "]"
	}
	return ""
}

// SPEC-2 §4.9 and ERRATA-2 E9: an intersect operand of HView sort is an evaluation error. The
// shared reject gives no root, so group fails first (G35, issue #260). With a root, the sort
// check itself must refuse. Review finding 9.
func TestIntersectRefusesAnHViewOperand(t *testing.T) {
	set := mustSet(t, newDelta(t, 1, "a", ptr("subject", delta.EntityIn("e", "p"))))
	term, err := eval.ParseTerm(parseJSON(t, `{"op":"intersect","left":"input","right":{"op":"group","key":"byTargetContext","in":"input"}}`))
	if err != nil {
		t.Fatal(err)
	}
	_, err = eval.Eval(term, eval.Env{Input: set, Root: "e", HasRoot: true})
	if err == nil || !strings.Contains(err.Error(), "needs a delta set operand") {
		t.Fatalf("got %v, want the sort refusal", err)
	}
}

// SPEC-17 §§5-6: the first usable pin is taken per invocation. One schema reached with two
// bindings gives two anchors, and the scoped read equals the whole-set read. Re-check 1.
func TestAnchorsPerInvocation(t *testing.T) {
	reg, err := eval.NewRegistry(parseJSON(t, `[
	 {"name":"S","alg":1,"body":{"op":"group","key":"byTargetContext","in":{"op":"select","pred":{"and":[
	   {"hasPointer":{"targetEntity":{"var":"root"}}},
	   {"inView":{"term":{"op":"select","pred":{"and":[{"hasPointer":{"targetEntity":{"hole":"who"}}},{"hasPointer":{"targetEntity":"B"}}]},"in":"input"},
	              "field":"author","extract":{"field":"author"}}}]},"in":"input"}}},
	 {"name":"WA","alg":1,"body":{"op":"prune","keep":"all","in":{"op":"fix","schema":"S","entity":"x","bindings":{"who":"A"}}}},
	 {"name":"WB","alg":1,"body":{"op":"prune","keep":"all","in":{"op":"fix","schema":"S","entity":"y","bindings":{"who":"B"}}}}
	]`).([]any), nil)
	if err != nil {
		t.Fatal(err)
	}
	term, err := eval.ParseTerm(parseJSON(t, `{"op":"expand","role":{"exact":"ra"},"schema":"WA","in":
	  {"op":"expand","role":{"exact":"rb"},"schema":"WB","in":
	    {"op":"group","key":"byTargetContext","in":{"op":"select","pred":{"hasPointer":{"targetEntity":{"var":"root"}}},"in":"input"}}}}`))
	if err != nil {
		t.Fatal(err)
	}
	set := mustSet(t,
		newDelta(t, 1, "root", ptr("subject", delta.EntityIn("e", "kids")), ptr("ra", delta.Entity("c1")), ptr("rb", delta.Entity("c2"))),
		newDelta(t, 1, "u1", ptr("subject", delta.EntityIn("x", "p"))),
		newDelta(t, 1, "u2", ptr("subject", delta.EntityIn("y", "p"))),
		newDelta(t, 1, "u1", ptr("grant", delta.Entity("A")), ptr("also", delta.Entity("B"))),
		newDelta(t, 1, "u2", ptr("grant", delta.Entity("B"))),
	)
	a := eval.Analyze(term, reg)
	if !a.Anchored || strings.Join(a.Anchors, ",") != "A,B,x,y" {
		t.Fatalf("analysis %+v, want anchors A,B,x,y", a)
	}
	scoped, _, _, err := eval.AnchoredRead(term, set, "e", 1, eval.Env{Registry: reg})
	if err != nil {
		t.Fatal(err)
	}
	full, err := eval.Eval(term, eval.Env{Input: set, Root: "e", HasRoot: true, Registry: reg})
	if err != nil {
		t.Fatal(err)
	}
	if s, f := encodeHex(t, scoped), encodeHex(t, full); s != f {
		t.Fatalf("the scoped read differs from the whole-set read:\n%s\n%s", s, f)
	}
}

func encodeHex(t *testing.T, r eval.Result) string { return encode(t, r.Canonical()) }

// SPEC-2 §4.5, SPEC-3 §3: the registry holds the reading index that registration validated.
// Evaluation with the registry alone resolves the expansion through that reading. Re-check 2.
func TestRegistryHoldsItsReadings(t *testing.T) {
	readings, err := eval.NewReadings(parseJSON(t, `[{"name":"R","alg":1,"props":{},"default":{"merge":"min"}}]`).([]any))
	if err != nil {
		t.Fatal(err)
	}
	reg, err := eval.NewRegistry(parseJSON(t, `[
	 {"name":"Leaf","alg":1,"body":{"op":"group","key":"byTargetContext","in":{"op":"select","pred":{"hasPointer":{"targetEntity":{"var":"root"}}},"in":"input"}}},
	 {"name":"Top","alg":1,"body":{"op":"expand","role":{"exact":"child"},"schema":"Leaf","reading":"R","in":
	   {"op":"group","key":"byTargetContext","in":{"op":"select","pred":{"hasPointer":{"targetEntity":{"var":"root"}}},"in":"input"}}}}
	]`).([]any), readings)
	if err != nil {
		t.Fatal(err)
	}
	set := mustSet(t,
		newDelta(t, 1, "a", ptr("subject", delta.EntityIn("e", "kids")), ptr("child", delta.Entity("c"))),
		newDelta(t, 1, "a", ptr("subject", delta.EntityIn("c", "val")), ptr("v", delta.Num(5))),
		newDelta(t, 2, "a", ptr("subject", delta.EntityIn("c", "val")), ptr("v", delta.Num(3))),
	)
	term, err := eval.ParseTerm(parseJSON(t, `{"op":"resolve","schema":{"default":{"pick":{"order":"lexById"}}},"in":{"op":"fix","schema":"Top","entity":"e"}}`))
	if err != nil {
		t.Fatal(err)
	}
	r, err := eval.Eval(term, eval.Env{Input: set, Registry: reg})
	if err != nil {
		t.Fatal(err)
	}
	if got := eval.ViewJSON(r.View); !eval.JSONEqual(got, parseJSON(t, `{"kids":{"val":3}}`)) {
		t.Fatalf("view %v, want the child resolved by R = merge(min)", got)
	}
}

// SPEC-3 §5 does not settle repeated pointers in a definition (G59). Extra pointers in the
// namespace, and a repeat of an equal value, load. Re-check 4.
func TestDefinitionToleratesExtraPointers(t *testing.T) {
	v := eval.VocabHyperSchema
	base := []delta.Pointer{
		ptr(v+".defines", delta.EntityIn("schema:x", "definition")),
		ptr(v+".name", delta.Str("S")), ptr(v+".alg", delta.Num(1)), ptr(v+".term", delta.Str(bootHex)),
	}
	for name, extra := range map[string][]delta.Pointer{
		"two tag pointers":      {ptr(v+".tag", delta.Str("a")), ptr(v+".tag", delta.Str("b"))},
		"a repeated equal name": {ptr(v+".name", delta.Str("S"))},
	} {
		set := mustSet(t, newDelta(t, 1, "a", append(append([]delta.Pointer{}, base...), extra...)...))
		if def, found, err := eval.LoadDefinition(set, 1, "schema:x", v); !found || err != nil || def.Name != "S" {
			t.Errorf("%s: found=%v err=%v", name, found, err)
		}
	}
	set := mustSet(t, newDelta(t, 1, "a", append(append([]delta.Pointer{}, base...), ptr(v+".name", delta.Str("T")))...))
	if _, _, err := eval.LoadDefinition(set, 1, "schema:x", v); err == nil {
		t.Error("two different names loaded without an error")
	}
}

// The registry owns the reading index and the bodies that registration validated. A caller that
// overwrites the constructor argument, the value Readings() returns, or a body that Lookup
// returns cannot change what evaluation uses (SPEC-2 §4.5, SPEC-3 §3). Final re-check.
func TestRegistryOwnsWhatItValidated(t *testing.T) {
	const minR = `[{"name":"R","alg":1,"props":{},"default":{"merge":"min"}}]`
	const maxR = `[{"name":"R","alg":1,"props":{},"default":{"merge":"max"}}]`
	_, minSchema, err := eval.ParseReading(parseJSON(t, `{"name":"R","alg":1,"props":{},"default":{"merge":"min"}}`), "")
	if err != nil {
		t.Fatal(err)
	}
	pin, err := eval.SchemaHash(minSchema)
	if err != nil {
		t.Fatal(err)
	}
	set := mustSet(t,
		newDelta(t, 1, "a", ptr("subject", delta.EntityIn("e", "kids")), ptr("child", delta.Entity("c"))),
		newDelta(t, 1, "a", ptr("subject", delta.EntityIn("c", "val")), ptr("v", delta.Num(5))),
		newDelta(t, 2, "a", ptr("subject", delta.EntityIn("c", "val")), ptr("v", delta.Num(3))),
	)
	term, err := eval.ParseTerm(parseJSON(t, `{"op":"resolve","schema":{"default":{"pick":{"order":"lexById"}}},"in":{"op":"fix","schema":"Top","entity":"e"}}`))
	if err != nil {
		t.Fatal(err)
	}
	for _, ref := range []string{`"R"`, `{"pinned":"` + pin + `"}`} {
		build := func() (*eval.Registry, *eval.Readings) {
			readings, err := eval.NewReadings(parseJSON(t, minR).([]any))
			if err != nil {
				t.Fatal(err)
			}
			reg, err := eval.NewRegistry(parseJSON(t, `[
			 {"name":"Leaf","alg":1,"body":{"op":"group","key":"byTargetContext","in":{"op":"select","pred":{"hasPointer":{"targetEntity":{"var":"root"}}},"in":"input"}}},
			 {"name":"Top","alg":1,"body":{"op":"expand","role":{"exact":"child"},"schema":"Leaf","reading":`+ref+`,"in":
			   {"op":"group","key":"byTargetContext","in":{"op":"select","pred":{"hasPointer":{"targetEntity":{"var":"root"}}},"in":"input"}}}}
			]`).([]any), readings)
			if err != nil {
				t.Fatal(err)
			}
			return reg, readings
		}
		other, err := eval.NewReadings(parseJSON(t, maxR).([]any))
		if err != nil {
			t.Fatal(err)
		}
		check := func(what string, reg *eval.Registry) {
			t.Helper()
			r, err := eval.Eval(term, eval.Env{Input: set, Registry: reg})
			if err != nil {
				t.Errorf("reading %s, %s: %v", ref, what, err)
				return
			}
			if got := eval.ViewJSON(r.View); !eval.JSONEqual(got, parseJSON(t, `{"kids":{"val":3}}`)) {
				t.Errorf("reading %s, %s: view %v, want the validated merge(min)", ref, what, got)
			}
		}
		reg, arg := build()
		*arg = *other
		check("after an overwrite of the constructor argument", reg)
		reg, _ = build()
		*reg.Readings() = *other
		check("after an overwrite of Readings()", reg)
		reg, _ = build()
		body, err := reg.Lookup(eval.SchemaRef{Name: "Top"})
		if err != nil {
			t.Fatal(err)
		}
		*body = eval.Term{Op: "input"}
		check("after an overwrite of a body from Lookup", reg)
	}
}

// A hole with an empty name is still a hole. Lookup gives a copy with the same term hash, and
// evaluation asks for the binding instead of reading the hole as absent (G65).
func TestLookupKeepsAnEmptyHoleName(t *testing.T) {
	body := `{"op":"group","key":"byTargetContext","in":{"op":"select","pred":{"hasPointer":{"targetEntity":{"hole":""}}},"in":"input"}}`
	reg, err := eval.NewRegistry(parseJSON(t, `[{"name":"H","alg":1,"body":`+body+`}]`).([]any), nil)
	if err != nil {
		t.Fatal(err)
	}
	orig, err := eval.ParseTerm(parseJSON(t, body))
	if err != nil {
		t.Fatal(err)
	}
	cp, err := reg.Lookup(eval.SchemaRef{Name: "H"})
	if err != nil {
		t.Fatalf("Lookup: %v", err)
	}
	h1, _ := orig.Hash()
	h2, _ := cp.Hash()
	if h1 != h2 || encode(t, orig.Value()) != encode(t, cp.Value()) {
		t.Fatalf("the copy hashes to %s, the body to %s", h2, h1)
	}
	if !strings.Contains(encode(t, orig.Value()), "64686f6c6560") { // "hole": ""
		t.Fatal("the serialized body lost the empty hole")
	}
	set := mustSet(t, newDelta(t, 1, "a", ptr("subject", delta.EntityIn("e", "p"))))
	fix := func(bindings string) (eval.Result, error) {
		term, err := eval.ParseTerm(parseJSON(t, `{"op":"fix","schema":"H","entity":"e"`+bindings+`}`))
		if err != nil {
			t.Fatal(err)
		}
		return eval.Eval(term, eval.Env{Input: set, Registry: reg})
	}
	if _, err := fix(""); err == nil || !strings.Contains(err.Error(), "not bound") {
		t.Errorf("an unbound empty-named hole gave %v", err)
	}
	r, err := fix(`,"bindings":{"":"e"}`)
	if err != nil || len(r.HView.Props["p"]) != 1 {
		t.Errorf("a bound empty-named hole: %v", err)
	}
}
