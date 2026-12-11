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
