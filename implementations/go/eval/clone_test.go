package eval

import (
	"bytes"
	"path/filepath"
	"reflect"
	"sort"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

// collectTerms gathers every value under a "term", "termJson" or "body" key of a vector file.
func collectTerms(v any, out *[]any) {
	switch x := v.(type) {
	case []any:
		for _, e := range x {
			collectTerms(e, out)
		}
	case *jsonstrict.Object:
		for _, k := range x.Keys {
			if k == "term" || k == "termJson" || k == "body" {
				*out = append(*out, x.Values[k])
			}
			collectTerms(x.Values[k], out)
		}
	}
}

// For every term and reading body in the l1-eval vectors, a structural copy serializes to the
// same canonical bytes and term hash as the original. Every registry built from a file gives
// out copies with the same hashes, and a reading index copy holds the same hashes.
func TestCopiesKeepEveryTermAndReading(t *testing.T) {
	files, err := filepath.Glob(filepath.Join(vt.Dir(t), "l1-eval", "*.json"))
	if err != nil || len(files) == 0 {
		t.Fatalf("no l1-eval files: %v", err)
	}
	terms, readings, bodies := 0, 0, 0
	for _, file := range files {
		rel, _ := filepath.Rel(vt.Dir(t), file)
		root := vt.Load(t, rel)
		var raw []any
		collectTerms(root, &raw)
		for _, r := range raw {
			term, err := ParseTerm(r)
			if err != nil {
				continue // a reject that fails at parse has no parsed value to copy
			}
			a, _ := cbor.Encode(term.Value())
			cp := term.clone()
			b, _ := cbor.Encode(cp.Value())
			if !bytes.Equal(a, b) {
				t.Errorf("%s: a term copy changes its bytes", rel)
			}
			// The copy shares nothing: change every string in it, and the original keeps its bytes.
			scribble(reflect.ValueOf(cp))
			if after, _ := cbor.Encode(term.Value()); !bytes.Equal(a, after) {
				t.Errorf("%s: a change to the copy reached the original", rel)
			}
			terms++
		}
		f, ok := root.(*jsonstrict.Object)
		if !ok {
			continue
		}
		var idx *Readings
		if rs, ok := f.Get("readings"); ok {
			if idx, err = NewReadings(rs.([]any)); err != nil {
				t.Fatal(err)
			}
			for name, s := range idx.schemas {
				h1, _ := SchemaHash(s)
				h2, _ := SchemaHash(s.clone())
				if h1 != h2 || h1 != idx.hashes[name] {
					t.Errorf("%s: reading %s: copy hash %s, hash %s", rel, name, h2, h1)
				}
				readings++
			}
		}
		schemas, ok := f.Get("schemas")
		if !ok {
			continue
		}
		reg, err := NewRegistry(schemas.([]any), idx)
		if err != nil {
			t.Fatalf("%s: %v", rel, err)
		}
		names := make([]string, 0, len(reg.byName))
		for n := range reg.byName {
			names = append(names, n)
		}
		sort.Strings(names)
		for _, n := range names {
			own, _ := reg.byName[n].Hash()
			cp, err := reg.Lookup(SchemaRef{Name: n})
			if err != nil {
				t.Errorf("%s: Lookup %s: %v", rel, n, err)
				continue
			}
			if h, _ := cp.Hash(); h != own || cp == reg.byName[n] {
				t.Errorf("%s: Lookup %s gives hash %s, want %s", rel, n, h, own)
			}
			bodies++
		}
		if idx != nil {
			cp := reg.Readings()
			for name, h := range idx.hashes {
				if cp.hashes[name] != h {
					t.Errorf("%s: Readings() copy changes reading %s", rel, name)
				}
			}
		}
	}
	if terms < 100 || readings < 2 || bodies < 10 {
		t.Fatalf("too few values checked: %d terms, %d readings, %d bodies", terms, readings, bodies)
	}
	t.Logf("checked %d terms, %d readings, %d registry bodies", terms, readings, bodies)
}

// scribble changes every string reachable from v, in place. Map values are replaced by
// changed copies, in the map that v holds.
func scribble(v reflect.Value) {
	switch v.Kind() {
	case reflect.Pointer:
		if !v.IsNil() {
			scribble(v.Elem())
		}
	case reflect.Struct:
		for i := 0; i < v.NumField(); i++ {
			if v.Field(i).CanSet() {
				scribble(v.Field(i))
			}
		}
	case reflect.Slice:
		for i := 0; i < v.Len(); i++ {
			scribble(v.Index(i))
		}
	case reflect.Map:
		for _, k := range v.MapKeys() {
			e := reflect.New(v.Type().Elem()).Elem()
			e.Set(v.MapIndex(k))
			scribble(e)
			v.SetMapIndex(k, e)
		}
	case reflect.String:
		if v.CanSet() {
			v.SetString(v.String() + "~")
		}
	}
}
