package eval_test

import (
	"errors"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/eval"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
)

// l1-eval/eval-parse-errors.json: the stable kind and JSON Pointer of SPEC-2 §8. A case gives
// one "path", or a list "paths" of acceptable paths (GUESSES.md, G41).
func TestEvalParseErrors(t *testing.T) {
	f := vt.Obj(t, vt.Load(t, "l1-eval/eval-parse-errors.json"))
	cases, _ := f.Get("cases")
	for _, item := range vt.List(t, cases) {
		c := vt.Obj(t, item)
		name := vt.Str(t, c, "name")
		input, _ := c.Get("input")
		var err error
		if vt.Str(t, c, "parse") == "pred" {
			_, err = eval.ParsePred(input)
		} else {
			_, err = eval.ParseTerm(input)
		}
		var pe *eval.ParseError
		if !errors.As(err, &pe) {
			t.Errorf("%s: no parse error: %v", name, err)
			continue
		}
		ev, _ := c.Get("error")
		want := vt.Obj(t, ev)
		if pe.Kind != vt.Str(t, want, "kind") {
			t.Errorf("%s: kind %s, want %s (%v)", name, pe.Kind, vt.Str(t, want, "kind"), pe)
			continue
		}
		var paths []string
		if p, ok := want.Get("path"); ok {
			paths = append(paths, p.(string))
		} else {
			ps, _ := want.Get("paths")
			for _, p := range vt.List(t, ps) {
				paths = append(paths, p.(string))
			}
		}
		ok := false
		for _, p := range paths {
			ok = ok || p == pe.Path
		}
		if !ok {
			t.Errorf("%s: path %q, want one of %q", name, pe.Path, paths)
		}
	}
}
