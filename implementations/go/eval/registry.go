package eval

import (
	"errors"
	"fmt"
)

// Registry maps schema names and body hashes to HyperSchema bodies (SPEC-2 §4.8, SPEC-3 §3).
type Registry struct {
	byName   map[string]*Term
	byHash   map[string]*Term
	readings *Readings // the reading index that registration validated (SPEC-2 §4.5)
}

// NewRegistry builds a registry from HyperSchemas {name, alg, body} in the JSON profile. It
// refuses a duplicate name, an alg other than 1, a schema or reading reference that does not
// resolve, and a cycle of schema references (SPEC-2 §4.5, §4.8; SPEC-3 §3). readings may be
// nil when no body names a reading.
func NewRegistry(schemas []any, readings *Readings) (*Registry, error) {
	// The registry keeps its own copy of the reading index, so a later change to the argument
	// cannot change what registration validated.
	r := &Registry{byName: map[string]*Term{}, byHash: map[string]*Term{}, readings: readings.copy()}
	for i, s := range schemas {
		path := childIndex("", i)
		o, err := asObject(s, path, "a HyperSchema")
		if err != nil {
			return nil, err
		}
		if err := closed(o, path, "name", "alg", "body"); err != nil {
			return nil, err
		}
		nv, err := required(o, path, "name")
		if err != nil {
			return nil, err
		}
		name, err := asString(nv, child(path, "name"), "name")
		if err != nil {
			return nil, err
		}
		if alg, _ := o.Get("alg"); alg != 1.0 {
			return nil, fmt.Errorf("eval: schema %q has an alg that this witness does not implement", name)
		}
		bv, err := required(o, path, "body")
		if err != nil {
			return nil, err
		}
		body, err := parseTerm(bv, child(path, "body"), termSite{})
		if err != nil {
			return nil, err
		}
		if _, dup := r.byName[name]; dup {
			return nil, fmt.Errorf("eval: duplicate schema name %q", name)
		}
		r.byName[name] = body
		h, err := body.Hash()
		if err != nil {
			return nil, err
		}
		r.byHash[h] = body
	}
	if err := r.check(readings); err != nil {
		return nil, err
	}
	return r, nil
}

// refs returns the schema references and the reading references of a body.
func refs(t *Term, schemas *[]SchemaRef, readings *[]SchemaRef) {
	if t == nil {
		return
	}
	if t.Op == "expand" || t.Op == "fix" {
		*schemas = append(*schemas, t.Schema)
	}
	if t.Op == "expand" && t.HasReading {
		*readings = append(*readings, t.Reading)
	}
	for _, sub := range []*Term{t.In, t.Left, t.Right} {
		refs(sub, schemas, readings)
	}
}

// check resolves every reference of every body, then refuses a cycle by a depth-first walk.
func (r *Registry) check(readings *Readings) error {
	edges := map[*Term][]*Term{}
	for name, body := range r.byName {
		var srefs, rrefs []SchemaRef
		refs(body, &srefs, &rrefs)
		for _, ref := range srefs {
			target, err := r.lookup(ref)
			if err != nil {
				return fmt.Errorf("eval: schema %q: unresolved reference: %v", name, err)
			}
			edges[body] = append(edges[body], target)
		}
		for _, ref := range rrefs {
			if _, _, err := readings.lookup(ref); err != nil {
				return fmt.Errorf("eval: schema %q: unresolved reading: %v", name, err)
			}
		}
	}
	const (
		open = 1
		done = 2
	)
	state := map[*Term]int{}
	var visit func(t *Term) error
	visit = func(t *Term) error {
		switch state[t] {
		case open:
			return errors.New("eval: the schema references form a cycle")
		case done:
			return nil
		}
		state[t] = open
		for _, next := range edges[t] {
			if err := visit(next); err != nil {
				return err
			}
		}
		state[t] = done
		return nil
	}
	for _, name := range sortedKeysOf(r.byName) {
		if err := visit(r.byName[name]); err != nil {
			return err
		}
	}
	return nil
}

func sortedKeysOf(m map[string]*Term) []string {
	keys := map[string]bool{}
	for k := range m {
		keys[k] = true
	}
	return sortedKeys(keys)
}

// Lookup resolves a SchemaRef to a copy of its body. A change to the copy does not reach the
// registry.
func (r *Registry) Lookup(ref SchemaRef) (*Term, error) {
	b, err := r.lookup(ref)
	if err != nil {
		return nil, err
	}
	return copyTerm(b)
}

// copyTerm returns a deep copy of a parsed term: it serializes the term and parses it again.
func copyTerm(t *Term) (*Term, error) {
	j, err := JSONOf(t.Value())
	if err != nil {
		return nil, err
	}
	return ParseTerm(j)
}

// lookup resolves a SchemaRef to the registry's own body. Evaluation and checks use it.
func (r *Registry) lookup(ref SchemaRef) (*Term, error) {
	if r == nil {
		return nil, errors.New("eval: no schema registry")
	}
	if ref.Pinned != "" {
		if b, ok := r.byHash[ref.Pinned]; ok {
			return b, nil
		}
		return nil, fmt.Errorf("eval: no schema with hash %s", ref.Pinned)
	}
	if b, ok := r.byName[ref.Name]; ok {
		return b, nil
	}
	return nil, fmt.Errorf("eval: no schema named %q", ref.Name)
}

// Readings returns a copy of the reading index of the registry. A nil registry has none.
func (r *Registry) Readings() *Readings { return r.readingIndex().copy() }

// readingIndex returns the registry's own reading index, for evaluation.
func (r *Registry) readingIndex() *Readings {
	if r == nil {
		return nil
	}
	return r.readings
}
