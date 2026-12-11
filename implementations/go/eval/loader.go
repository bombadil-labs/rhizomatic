package eval

import (
	"bytes"
	"encoding/hex"
	"errors"
	"fmt"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

// The two definition vocabularies. SPEC-3 §5 spells the first; the second is the same form
// for resolution Schemas, as the vectors write it (GUESSES.md, G52).
const (
	VocabHyperSchema = "rhizomatic.hyperschema"
	VocabSchema      = "rhizomatic.schema"
)

// Bootstrap is the body of rhizomatic.HyperSchemaSchema (SPEC-3 §5).
var Bootstrap = &Term{Op: "group", Key: "byTargetContext", In: &Term{Op: "select",
	Pred: &Pred{Arm: "hasPointer", PPred: &PPred{TargetEntityRoot: true}},
	In:   &Term{Op: "mask", Policy: "drop", In: &Term{Op: "input"}}}}

// Definition is one loaded definition: its name, alg and canonical term bytes.
type Definition struct {
	Name  string
	Alg   float64
	Bytes []byte
	Delta delta.Delta
}

// LoadDefinition reads the current definition at entity, at an explicit now, over all authors,
// with pick(byTimestamp desc) and the ascending-id tiebreak (SPEC-3 §5, §5.1). found is false
// when no definition survives.
func LoadDefinition(set *delta.Set, now float64, entity, vocab string) (Definition, bool, error) {
	valid, err := ValidAt(set, now)
	if err != nil {
		return Definition{}, false, err
	}
	env := Env{Input: valid, Root: entity, HasRoot: true}
	r, err := Eval(Bootstrap, env)
	if err != nil {
		return Definition{}, false, err
	}
	var entries []Entry
	// The .defines pointer itself must target the entity with context "definition". Another
	// pointer that files the delta under "definition" does not make it a definition (SPEC-3 §5).
	for _, e := range r.HView.Props["definition"] {
		for _, p := range e.Delta.Claims.Pointers {
			t := p.Target
			if p.Role == vocab+".defines" && t.Kind == delta.KindEntity && t.ID == entity &&
				t.HasContext && t.Context == "definition" {
				entries = append(entries, e)
				break
			}
		}
	}
	if len(entries) == 0 {
		return Definition{}, false, nil
	}
	cands := make([]candidate, len(entries))
	for i, e := range entries {
		cands[i] = candidate{entry: e}
	}
	res := &resolver{env: env}
	if err := res.sortBy(&Order{Arm: "byTimestamp", Desc: true}, cands); err != nil {
		return Definition{}, false, err
	}
	d := cands[0].entry.Delta
	def := Definition{Delta: d}
	var haveName, haveAlg, haveTerm bool
	// SPEC-3 §5 does not settle repeated pointers. Other pointers, and a repeat of an equal
	// value, are allowed. Two different values for .name, .alg or .term are ambiguous, and the
	// loader fails rather than pick one (GUESSES.md, G59).
	for _, p := range d.Claims.Pointers {
		switch p.Role {
		case vocab + ".name":
			if p.Target.Kind != delta.KindString || (haveName && p.Target.Str != def.Name) {
				return Definition{}, false, fmt.Errorf("eval: the definition's %s is not one string", p.Role)
			}
			def.Name, haveName = p.Target.Str, true
		case vocab + ".alg":
			if p.Target.Kind != delta.KindNumber || (haveAlg && p.Target.Num != def.Alg) {
				return Definition{}, false, fmt.Errorf("eval: the definition's %s is not one number", p.Role)
			}
			def.Alg, haveAlg = p.Target.Num, true
		case vocab + ".term":
			if p.Target.Kind != delta.KindString {
				return Definition{}, false, errors.New("eval: a definition term must be a hex string")
			}
			b, err := hex.DecodeString(p.Target.Str)
			if err != nil || hex.EncodeToString(b) != p.Target.Str {
				return Definition{}, false, errors.New("eval: a definition term must be lowercase hex")
			}
			if haveTerm && !bytes.Equal(b, def.Bytes) {
				return Definition{}, false, fmt.Errorf("eval: the definition's %s is not one term", p.Role)
			}
			def.Bytes, haveTerm = b, true
		}
	}
	if !haveName || !haveAlg || !haveTerm {
		return Definition{}, false, errors.New("eval: a malformed definition delta")
	}
	if def.Alg != 1 {
		return Definition{}, false, fmt.Errorf("eval: definition alg %v is not implemented", def.Alg)
	}
	return def, true, nil
}

// JSONOf turns a decoded CBOR value into the parsed-JSON form, so the profile parsers can read
// a term or a Schema that was stored as canonical CBOR.
func JSONOf(v cbor.Value) (any, error) {
	switch v.Kind {
	case cbor.KindFloat:
		return v.Float, nil
	case cbor.KindText:
		return v.Text, nil
	case cbor.KindBool:
		return v.Bool, nil
	case cbor.KindArray:
		out := make([]any, len(v.Array))
		for i, x := range v.Array {
			j, err := JSONOf(x)
			if err != nil {
				return nil, err
			}
			out[i] = j
		}
		return out, nil
	case cbor.KindMap:
		o := &jsonstrict.Object{Values: map[string]any{}}
		for _, e := range v.Map {
			j, err := JSONOf(e.Value)
			if err != nil {
				return nil, err
			}
			o.Keys = append(o.Keys, e.Key)
			o.Values[e.Key] = j
		}
		return o, nil
	}
	return nil, errors.New("eval: a byte string has no place in a term")
}

// DecodeTerm parses canonical term bytes, and checks that they round-trip (SPEC-3 §5).
func DecodeTerm(b []byte) (*Term, error) {
	v, err := cbor.Decode(b)
	if err != nil {
		return nil, err
	}
	j, err := JSONOf(v)
	if err != nil {
		return nil, err
	}
	t, err := ParseTerm(j)
	if err != nil {
		return nil, err
	}
	again, err := cbor.Encode(t.Value())
	if err != nil || !bytes.Equal(again, b) {
		return nil, errors.New("eval: the term does not round-trip to its stored bytes")
	}
	return t, nil
}

// DecodeSchema parses canonical Schema bytes, and checks that they round-trip.
func DecodeSchema(b []byte) (*Schema, error) {
	v, err := cbor.Decode(b)
	if err != nil {
		return nil, err
	}
	j, err := JSONOf(v)
	if err != nil {
		return nil, err
	}
	s, err := parseSchema(j, "")
	if err != nil {
		return nil, err
	}
	again, err := cbor.Encode(s.Value())
	if err != nil || !bytes.Equal(again, b) {
		return nil, errors.New("eval: the Schema does not round-trip to its stored bytes")
	}
	return s, nil
}

// SchemaHash returns the content address of a Schema's canonical CBOR.
func SchemaHash(s *Schema) (string, error) {
	b, err := cbor.Encode(s.Value())
	if err != nil {
		return "", err
	}
	return delta.ContentAddressHex(b), nil
}
