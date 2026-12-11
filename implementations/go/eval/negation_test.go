package eval_test

import (
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/eval"
)

func negator(id, target string) delta.Delta {
	return delta.Delta{ID: id, Claims: delta.Claims{Author: "x",
		Pointers: []delta.Pointer{{Role: "negates", Target: delta.Ref(target)}}}}
}

// A cycle cannot be built with true content addresses, so this test forges ids. SPEC-2 §4.3:
// "On revisiting an in-progress delta, both evaluators return 'not negated'." The walk starts
// at the smallest id, so "a" is revisited while open and counts as standing.
func TestNegationCycleRevisitIsNotNegated(t *testing.T) {
	s := delta.NewSet(negator("a", "b"), negator("b", "a"))
	got := eval.Negated(s, func(delta.Delta) bool { return true })
	if got["a"] || !got["b"] {
		t.Fatalf("got %v, want only b negated", got)
	}
}

// A long chain does not exhaust the stack (ERRATA-2 E26). 100000 links, odd length: the head
// is negated. The set is in memory only.
func TestNegationLongChain(t *testing.T) {
	const n = 100000
	ids := make([]string, n+1)
	for i := range ids {
		ids[i] = string(rune('A'+i%26)) + itoa(i)
	}
	s := delta.NewSet(delta.Delta{ID: ids[0], Claims: delta.Claims{Author: "x",
		Pointers: []delta.Pointer{{Role: "r", Target: delta.Str("v")}}}})
	for i := 1; i <= n; i++ {
		s.Add(negator(ids[i], ids[i-1]))
	}
	got := eval.Negated(s, func(delta.Delta) bool { return true })
	if got[ids[0]] != (n%2 == 1) {
		t.Fatalf("head negated=%v for a chain of %d negations", got[ids[0]], n)
	}
}

func itoa(i int) string {
	if i == 0 {
		return "0"
	}
	var b []byte
	for ; i > 0; i /= 10 {
		b = append([]byte{byte('0' + i%10)}, b...)
	}
	return string(b)
}
