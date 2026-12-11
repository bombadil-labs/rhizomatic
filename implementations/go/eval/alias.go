package eval

import (
	"sort"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
)

// The alias vocabulary of SPEC-9 §2 and §3.
const (
	aliasFragment = "rhizomatic.alias.fragment"
	aliasSlot     = "rhizomatic.alias.slot"
	aliasConcept  = "rhizomatic.alias.concept"
)

// expand lowers an aliased StrMatch to inSet(closure) over the ambient input. Other forms
// pass through. A nil StrMatch stays nil.
func (m *StrMatch) expand(env Env) (*StrMatch, error) {
	if m == nil || m.Arm != "aliased" {
		return m, nil
	}
	c, err := Closure(m, env)
	if err != nil {
		return nil, err
	}
	return &StrMatch{Arm: "inSet", Set: c}, nil
}

// Closure computes the closure of an aliased node over the ambient input, sorted (SPEC-9 §4.1).
func Closure(m *StrMatch, env Env) ([]string, error) {
	trusted := env.Input
	if m.Trust != nil {
		p, err := lower(m.Trust, env)
		if err != nil {
			return nil, err
		}
		trusted = delta.Fork(env.Input, func(d delta.Delta) bool { return p.holds(d, env) })
	}
	negated := Negated(trusted, func(delta.Delta) bool { return true })
	survivors := delta.Fork(trusted, func(d delta.Delta) bool { return !negated[d.ID] })
	type pair struct{ fragment, slot string }
	var pairs []pair
	declared := map[string]map[string]bool{} // slot -> concepts
	for _, d := range survivors.Deltas() {
		var frags, slots, concepts []string
		for _, p := range d.Claims.Pointers {
			switch {
			case p.Role == aliasFragment && p.Target.Kind == delta.KindString:
				frags = append(frags, p.Target.Str)
			case p.Role == aliasSlot && p.Target.Kind == delta.KindEntity:
				slots = append(slots, p.Target.ID)
			case p.Role == aliasConcept && p.Target.Kind == delta.KindEntity:
				concepts = append(concepts, p.Target.ID)
			}
		}
		// A well-formed mapping asserts every (fragment, slot) pair (SPEC-9 §3).
		for _, f := range frags {
			for _, s := range slots {
				pairs = append(pairs, pair{f, s})
			}
		}
		// A slot declaration: a slot pointer and a concept pointer (GUESSES.md, G55).
		for _, s := range slots {
			for _, c := range concepts {
				if declared[s] == nil {
					declared[s] = map[string]bool{}
				}
				declared[s][c] = true
			}
		}
	}
	if m.HasVia {
		var kept []pair
		for _, p := range pairs {
			if declared[p.slot][m.Via] {
				kept = append(kept, p)
			}
		}
		pairs = kept
	}
	sigma := map[string]bool{}
	for _, p := range pairs {
		if p.fragment == m.Value {
			sigma[p.slot] = true
		}
	}
	out := map[string]bool{m.Value: true}
	for _, p := range pairs {
		if sigma[p.slot] {
			out[p.fragment] = true
		}
	}
	return sortedKeys(out), nil
}

// RelationSignature is the relation signature of a delta (SPEC-9 §5): the [role, context] or
// [role] pairs of its EntityRef pointers, sorted by their canonical CBOR bytes.
func RelationSignature(d delta.Delta) cbor.Value {
	type item struct {
		v cbor.Value
		b []byte
	}
	var items []item
	for _, p := range d.Claims.Pointers {
		if p.Target.Kind != delta.KindEntity {
			continue
		}
		v := cbor.Array(cbor.Text(p.Role))
		if p.Target.HasContext {
			v = cbor.Array(cbor.Text(p.Role), cbor.Text(p.Target.Context))
		}
		items = append(items, item{v, canon(v)})
	}
	sort.SliceStable(items, func(i, j int) bool { return string(items[i].b) < string(items[j].b) })
	vals := make([]cbor.Value, len(items))
	for i, it := range items {
		vals[i] = it.v
	}
	return cbor.Array(vals...)
}

// FirstAliased returns the first aliased StrMatch of a term, in a fixed walk order, or nil.
func FirstAliased(t *Term) *StrMatch {
	var walkPred func(p *Pred) *StrMatch
	walkPred = func(p *Pred) *StrMatch {
		if p == nil {
			return nil
		}
		if p.PPred != nil {
			for _, m := range []*StrMatch{p.PPred.Role, p.PPred.Context} {
				if m != nil && m.Arm == "aliased" {
					return m
				}
			}
		}
		for _, a := range p.Args {
			if m := walkPred(a); m != nil {
				return m
			}
		}
		return nil
	}
	if t == nil {
		return nil
	}
	for _, m := range []*StrMatch{t.Keep, t.Role} {
		if m != nil && m.Arm == "aliased" {
			return m
		}
	}
	if m := walkPred(t.Pred); m != nil {
		return m
	}
	if m := walkPred(t.Trust); m != nil {
		return m
	}
	for _, sub := range []*Term{t.In, t.Left, t.Right} {
		if m := FirstAliased(sub); m != nil {
			return m
		}
	}
	return nil
}
