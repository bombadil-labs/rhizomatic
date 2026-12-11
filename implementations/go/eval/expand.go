package eval

import (
	"errors"
	"fmt"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
)

// Readings is the registry of resolution schemas that expand names (SPEC-2 §4.5).
type Readings struct {
	schemas map[string]*Schema
	hashes  map[string]string // name -> content address
	names   map[string]string // content address -> name
}

// NewReadings builds the reading registry from the vector form {name, alg, props, default}.
func NewReadings(items []any) (*Readings, error) {
	r := &Readings{schemas: map[string]*Schema{}, hashes: map[string]string{}, names: map[string]string{}}
	for i, it := range items {
		name, s, err := ParseReading(it, childIndex("", i))
		if err != nil {
			return nil, err
		}
		if _, dup := r.schemas[name]; dup {
			return nil, fmt.Errorf("eval: duplicate reading %q", name)
		}
		b, err := cbor.Encode(s.Value())
		if err != nil {
			return nil, err
		}
		h := delta.ContentAddressHex(b)
		r.schemas[name], r.hashes[name], r.names[h] = s, h, name
	}
	return r, nil
}

// copy returns a Readings with its own maps. The parsed Schemas stay shared: no caller can
// reach them, since every field of Readings is unexported.
func (r *Readings) copy() *Readings {
	if r == nil {
		return nil
	}
	out := &Readings{schemas: map[string]*Schema{}, hashes: map[string]string{}, names: map[string]string{}}
	for k, v := range r.schemas {
		out.schemas[k] = v
	}
	for k, v := range r.hashes {
		out.hashes[k] = v
	}
	for k, v := range r.names {
		out.names[k] = v
	}
	return out
}

func (r *Readings) byName() map[string]*Schema {
	if r == nil {
		return nil
	}
	return r.schemas
}

// lookup returns the name and content address of a reading reference.
func (r *Readings) lookup(ref SchemaRef) (string, string, error) {
	if r != nil {
		if ref.Pinned != "" {
			if n, ok := r.names[ref.Pinned]; ok {
				return n, ref.Pinned, nil
			}
		} else if h, ok := r.hashes[ref.Name]; ok {
			return ref.Name, h, nil
		}
	}
	return "", "", fmt.Errorf("eval: no reading for %+v", ref)
}

// Value is the canonical CBOR of an expanded target: id, props, and reading when named.
func (x *Expansion) Value() cbor.Value {
	v := x.HView.Value()
	if x.ReadingHash != "" {
		v.Map = append(v.Map, cbor.Entry{Key: "reading", Value: cbor.Text(x.ReadingHash)})
	}
	return v
}

// expand replaces each role-matching EntityRef target with the hyperview of the named program
// at that entity, over the same input (SPEC-2 §4.5).
func expand(t *Term, env Env) (Result, error) {
	in, err := Eval(t.In, env)
	if err != nil {
		return Result{}, err
	}
	if in.Sort != SortHView {
		return Result{}, errors.New("eval: expand needs a hyperview")
	}
	body, err := env.Registry.lookup(t.Schema)
	if err != nil {
		return Result{}, err
	}
	var readingName, readingHash string
	if t.HasReading {
		if readingName, readingHash, err = env.Registry.readingIndex().lookup(t.Reading); err != nil {
			return Result{}, err
		}
	}
	role, err := t.Role.expand(env)
	if err != nil {
		return Result{}, err
	}
	cache := map[string]*HView{}
	out := &HView{ID: in.HView.ID, Props: map[string][]Entry{}}
	for name, entries := range in.HView.Props {
		for _, e := range entries {
			ne := Entry{Delta: e.Delta, Negated: e.Negated, Expanded: map[int]*Expansion{}}
			for i, x := range e.Expanded {
				ne.Expanded[i] = x
			}
			for i, p := range e.Delta.Claims.Pointers {
				if p.Target.Kind != delta.KindEntity || !role.Matches(p.Role) {
					continue
				}
				if env.Anchors != nil {
					env.Anchors[p.Target.ID] = true
				}
				hv, ok := cache[p.Target.ID]
				if !ok {
					inner := env
					inner.Root, inner.HasRoot = p.Target.ID, true
					r, err := Eval(body, inner)
					if err != nil {
						return Result{}, err
					}
					if r.Sort != SortHView {
						return Result{}, errors.New("eval: an expand program must give a hyperview")
					}
					hv = r.HView
					cache[p.Target.ID] = hv
				}
				x := &Expansion{HView: hv, Reading: readingName, ReadingHash: readingHash}
				// A later expansion without a reading keeps the earlier one (ERRATA-2 E27).
				if prev, ok := ne.Expanded[i]; ok && !t.HasReading {
					x.Reading, x.ReadingHash = prev.Reading, prev.ReadingHash
				}
				ne.Expanded[i] = x
			}
			out.Props[name] = append(out.Props[name], ne)
		}
	}
	return Result{Sort: SortHView, HView: out}, nil
}
