package eval_test

import (
	"strings"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/eval"
	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

func parseJSON(t *testing.T, s string) any {
	t.Helper()
	v, err := jsonstrict.Parse([]byte(s))
	if err != nil {
		t.Fatal(err)
	}
	return v
}

// SPEC-2 §4.8, SPEC-3 §3: registry construction rejects unresolved refs and reference cycles.
// Review finding 1.
func TestRegistryRefusesCyclesAndUnresolvedRefs(t *testing.T) {
	bad := map[string]string{
		"a self cycle": `[{"name":"loop","alg":1,"body":{"op":"prune","keep":"all","in":{"op":"fix","schema":"loop","entity":"e"}}}]`,
		"a two-step cycle": `[{"name":"A","alg":1,"body":{"op":"expand","role":{"exact":"r"},"schema":"B","in":{"op":"group","key":"byRole","in":"input"}}},
		                     {"name":"B","alg":1,"body":{"op":"prune","keep":"all","in":{"op":"fix","schema":"A","entity":"e"}}}]`,
		"an unresolved schema": `[{"name":"A","alg":1,"body":{"op":"fix","schema":"Missing","entity":"e"}}]`,
		"an unresolved pin":    `[{"name":"A","alg":1,"body":{"op":"fix","schema":{"pinned":"1e20aa"},"entity":"e"}}]`,
		"an unresolved reading": `[{"name":"B","alg":1,"body":{"op":"group","key":"byRole","in":"input"}},
		                          {"name":"A","alg":1,"body":{"op":"expand","role":{"exact":"r"},"schema":"B","reading":"NoSuchReading","in":{"op":"group","key":"byRole","in":"input"}}}]`,
		"a duplicate name": `[{"name":"A","alg":1,"body":{"op":"group","key":"byRole","in":"input"}},{"name":"A","alg":1,"body":{"op":"group","key":"byRole","in":"input"}}]`,
	}
	for name, src := range bad {
		if _, err := eval.NewRegistry(parseJSON(t, src).([]any), nil); err == nil {
			t.Errorf("%s: the registry accepted it", name)
		}
	}
	good := `[{"name":"Leaf","alg":1,"body":{"op":"group","key":"byRole","in":"input"}},
	         {"name":"Top","alg":1,"body":{"op":"expand","role":{"exact":"r"},"schema":"Leaf","in":{"op":"prune","keep":"all","in":{"op":"fix","schema":"Leaf","entity":"e"}}}}]`
	if _, err := eval.NewRegistry(parseJSON(t, good).([]any), nil); err != nil {
		t.Errorf("a DAG with two edges to one schema was refused: %v", err)
	}
	_, err := eval.NewRegistry(parseJSON(t, bad["a self cycle"]).([]any), nil)
	if err == nil || !strings.Contains(err.Error(), "cycle") {
		t.Errorf("a self cycle gives %v", err)
	}
}
