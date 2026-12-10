package eval

import (
	"errors"
	"fmt"
)

// Registry maps schema names and body hashes to HyperSchema bodies (SPEC-2 §4.8, SPEC-3 §3).
type Registry struct {
	byName map[string]*Term
	byHash map[string]*Term
}

// NewRegistry builds a registry from HyperSchemas {name, alg, body} in the JSON profile. It
// rejects a duplicate name and an alg other than 1. It does not yet check refs or cycles.
func NewRegistry(schemas []any) (*Registry, error) {
	r := &Registry{byName: map[string]*Term{}, byHash: map[string]*Term{}}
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
	return r, nil
}

// Lookup resolves a SchemaRef to its body.
func (r *Registry) Lookup(ref SchemaRef) (*Term, error) {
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
