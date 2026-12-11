package eval_test

import (
	"encoding/hex"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/eval"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

func termCase(t *testing.T, o *jsonstrict.Object) {
	t.Helper()
	tv, _ := o.Get("termJson")
	term, err := eval.ParseTerm(tv)
	if err != nil {
		t.Fatalf("%s: %v", vt.Str(t, o, "name"), err)
	}
	if got := encode(t, term.Value()); got != vt.Str(t, o, "canonicalCborHex") {
		t.Errorf("%s: canonical CBOR %s", vt.Str(t, o, "name"), got)
	}
	if h, _ := term.Hash(); h != vt.Str(t, o, "termHash") {
		t.Errorf("%s: termHash %s", vt.Str(t, o, "name"), h)
	}
	if _, err := eval.DecodeTerm(vt.Hex(t, o, "canonicalCborHex")); err != nil {
		t.Errorf("%s: decode: %v", vt.Str(t, o, "name"), err)
	}
}

func claimsDelta(t *testing.T, o *jsonstrict.Object) delta.Delta {
	t.Helper()
	cv, _ := o.Get("claims")
	c, err := delta.ClaimsFromJSON(cv)
	if err != nil {
		t.Fatal(err)
	}
	d, err := delta.New(c)
	if err != nil {
		t.Fatal(err)
	}
	if d.ID != vt.Str(t, o, "deltaId") {
		t.Errorf("deltaId %s", d.ID)
	}
	return d
}

// l1-eval/schema-deltas.json: the bootstrap, term hashes, the two definition loaders, and a
// pinned SchemaRef (SPEC-3 §5, §6).
func TestSchemaDeltas(t *testing.T) {
	f := vt.Obj(t, vt.Load(t, "l1-eval/schema-deltas.json"))
	boot := vt.Obj(t, mustGet(t, f, "bootstrap"))
	termCase(t, boot)
	if h, _ := eval.Bootstrap.Hash(); h != vt.Str(t, boot, "termHash") {
		t.Errorf("the built-in bootstrap hashes to %s", h)
	}
	ss := vt.Obj(t, mustGet(t, f, "schemaSchema"))
	if vt.Str(t, ss, "termHash") != vt.Str(t, boot, "termHash") {
		t.Error("SchemaSchema does not reuse the bootstrap body")
	}
	hashes := map[string]string{}
	var schemas []any
	for _, item := range vt.List(t, mustGet(t, f, "termHashes")) {
		o := vt.Obj(t, item)
		termCase(t, o)
		hashes[vt.Str(t, o, "name")] = vt.Str(t, o, "canonicalCborHex")
		tv, _ := o.Get("termJson")
		schemas = append(schemas, &jsonstrict.Object{Keys: []string{"name", "alg", "body"},
			Values: map[string]any{"name": vt.Str(t, o, "name"), "alg": 1.0, "body": tv}})
	}

	// A published HyperSchema loads and round-trips.
	pub := vt.Obj(t, mustGet(t, f, "published"))
	d := claimsDelta(t, pub)
	def, found, err := eval.LoadDefinition(mustSet(t, d), d.Claims.ValidFrom, vt.Str(t, pub, "schemaEntity"), eval.VocabHyperSchema)
	if err != nil || !found {
		t.Fatalf("loadHyperSchema: %v %v", found, err)
	}
	if _, err := eval.DecodeTerm(def.Bytes); err != nil {
		t.Errorf("published term: %v", err)
	}
	if delta.ContentAddressHex(def.Bytes) != vt.Str(t, pub, "expectedTermHash") {
		t.Errorf("published term hash %s", delta.ContentAddressHex(def.Bytes))
	}
	if hex.EncodeToString(def.Bytes) != hashes[def.Name] {
		t.Errorf("published %s does not match its termHashes entry", def.Name)
	}

	// A published resolution Schema loads and round-trips, and equals its JSON form.
	ps := vt.Obj(t, mustGet(t, f, "publishedSchema"))
	sd := claimsDelta(t, ps)
	sdef, found, err := eval.LoadDefinition(mustSet(t, sd), sd.Claims.ValidFrom, vt.Str(t, ps, "schemaEntity"), eval.VocabSchema)
	if err != nil || !found {
		t.Fatalf("loadSchema: %v %v", found, err)
	}
	schema, err := eval.DecodeSchema(sdef.Bytes)
	if err != nil {
		t.Fatalf("published Schema: %v", err)
	}
	if hex.EncodeToString(sdef.Bytes) != vt.Str(t, ps, "expectedSchemaHex") || encode(t, schema.Value()) != vt.Str(t, ps, "expectedSchemaHex") {
		t.Errorf("published Schema bytes %x", sdef.Bytes)
	}
	name, fromJSON, err := eval.ParseReading(mustGet(t, ps, "schemaJson"), "")
	if err != nil || name != sdef.Name {
		t.Fatalf("schemaJson: %s %v", name, err)
	}
	if encode(t, fromJSON.Value()) != encode(t, schema.Value()) {
		t.Error("the loaded Schema differs from schemaJson")
	}

	// fix through {pinned: hash} gives the expected hyperview. The case names no fixture; the
	// eval-expand fixture reproduces it (GUESSES.md, G53).
	pr := vt.Obj(t, mustGet(t, f, "pinnedRef"))
	// MovieWithCastRead names the reading ActorNameReading, which eval-expand.json holds.
	ex := vt.Obj(t, vt.Load(t, "l1-eval/eval-expand.json"))
	readings, err := eval.NewReadings(vt.List(t, mustGet(t, ex, "readings")))
	if err != nil {
		t.Fatal(err)
	}
	reg, err := eval.NewRegistry(schemas, readings)
	if err != nil {
		t.Fatal(err)
	}
	term, err := eval.ParseTerm(mustGet(t, pr, "term"))
	if err != nil {
		t.Fatal(err)
	}
	set := fixture(t, ex)
	r, err := eval.Eval(term, eval.Env{Input: set, Registry: reg})
	if err != nil {
		t.Fatal(err)
	}
	if got := encode(t, r.Canonical()); got != vt.Str(t, pr, "expectedCanonicalHex") {
		t.Errorf("pinnedRef: got %s", got)
	}
}

func mustGet(t *testing.T, o *jsonstrict.Object, key string) any {
	t.Helper()
	v, ok := o.Get(key)
	if !ok {
		t.Fatalf("no field %q", key)
	}
	return v
}
