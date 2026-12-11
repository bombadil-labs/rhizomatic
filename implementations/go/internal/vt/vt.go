// Package vt loads the shared conformance vectors for tests. It reads every file with the
// strict JSON parser of this witness, so each vector file is also a parser test.
package vt

import (
	"encoding/hex"
	"os"
	"path/filepath"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

// Dir returns the vectors directory of the repository. It walks up from the working directory.
// The variable RHIZOMATIC_VECTORS_DIR names another copy instead; a gate check uses it to run
// the tests over a damaged scratch copy and see them fail.
func Dir(t testing.TB) string {
	t.Helper()
	if d := os.Getenv("RHIZOMATIC_VECTORS_DIR"); d != "" {
		return d
	}
	dir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	for {
		candidate := filepath.Join(dir, "vectors", "README.md")
		if _, err := os.Stat(candidate); err == nil {
			return filepath.Join(dir, "vectors")
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			t.Fatal("vt: no vectors directory above the working directory")
		}
		dir = parent
	}
}

// Load parses one vector file, given relative to the vectors directory.
func Load(t testing.TB, rel string) any {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(Dir(t), rel))
	if err != nil {
		t.Fatal(err)
	}
	v, err := jsonstrict.Parse(raw)
	if err != nil {
		t.Fatalf("%s: %v", rel, err)
	}
	return v
}

// Obj returns v as an object, or fails.
func Obj(t testing.TB, v any) *jsonstrict.Object {
	t.Helper()
	o, ok := v.(*jsonstrict.Object)
	if !ok {
		t.Fatalf("vt: want an object, have %T", v)
	}
	return o
}

// Str returns the string field key of o, or fails.
func Str(t testing.TB, o *jsonstrict.Object, key string) string {
	t.Helper()
	v, ok := o.Get(key)
	if !ok {
		t.Fatalf("vt: no field %q", key)
	}
	s, ok := v.(string)
	if !ok {
		t.Fatalf("vt: field %q is %T, not a string", key, v)
	}
	return s
}

// Hex decodes the hex string field key of o, or fails.
func Hex(t testing.TB, o *jsonstrict.Object, key string) []byte {
	t.Helper()
	b, err := hex.DecodeString(Str(t, o, key))
	if err != nil {
		t.Fatalf("vt: field %q: %v", key, err)
	}
	return b
}

// List returns v as an array, or fails.
func List(t testing.TB, v any) []any {
	t.Helper()
	a, ok := v.([]any)
	if !ok {
		t.Fatalf("vt: want an array, have %T", v)
	}
	return a
}
