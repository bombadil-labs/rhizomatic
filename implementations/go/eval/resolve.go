package eval

import (
	"bytes"
	"errors"
	"fmt"
	"math"
	"sort"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
)

// Expansion is a pointer target that expand replaced with a nested hyperview (SPEC-2 §4.5).
type Expansion struct {
	HView       *HView
	Reading     string // the reading's name, "" for a legacy body
	ReadingHash string // the content address of the reading Schema
}

// candidate is one rendered value, with its primitive when it is one.
type candidate struct {
	entry Entry
	value cbor.Value
	prim  *delta.Target
}

func canon(v cbor.Value) []byte {
	b, _ := cbor.Encode(v)
	return b
}

// render returns the candidate value of an entry under root (SPEC-5 §2.1).
func (r *resolver) render(e Entry, root string) (cbor.Value, *delta.Target, error) {
	type rendered struct {
		role  string
		value cbor.Value
		prim  *delta.Target
	}
	var out []rendered
	for i, p := range e.Delta.Claims.Pointers {
		t := p.Target
		if x, ok := e.Expanded[i]; ok {
			v, err := r.nested(x)
			if err != nil {
				return cbor.Value{}, nil, err
			}
			out = append(out, rendered{role: p.Role, value: v})
			continue
		}
		if t.Kind == delta.KindEntity && t.ID == root {
			continue // a filing pointer is the edge's address
		}
		switch t.Kind {
		case delta.KindEntity, delta.KindDelta:
			// An unexpanded reference renders as its id string, and that string is the
			// candidate that merge folds compare (SPEC-5 §2.1, §3; GUESSES.md, G60).
			id := t.ID
			if t.Kind == delta.KindDelta {
				id = t.Delta
			}
			prim := delta.Str(id)
			out = append(out, rendered{p.Role, cbor.Text(id), &prim})
		case delta.KindBytes:
			out = append(out, rendered{p.Role, t.TargetValue(), nil})
		default:
			prim := t
			out = append(out, rendered{p.Role, t.TargetValue(), &prim})
		}
	}
	switch len(out) {
	case 0:
		tr := delta.Bool(true)
		return cbor.Bool(true), &tr, nil
	case 1:
		return out[0].value, out[0].prim, nil
	}
	var names []string
	byRole := map[string][]cbor.Value{}
	for _, x := range out {
		if _, ok := byRole[x.role]; !ok {
			names = append(names, x.role)
		}
		byRole[x.role] = append(byRole[x.role], x.value)
	}
	entries := make([]cbor.Entry, 0, len(names))
	for _, n := range names {
		vals := byRole[n]
		if len(vals) == 1 {
			entries = append(entries, cbor.Entry{Key: n, Value: vals[0]})
		} else {
			entries = append(entries, cbor.Entry{Key: n, Value: cbor.Array(vals...)})
		}
	}
	return cbor.Map(entries...), nil, nil
}

type resolver struct {
	env      Env
	readings map[string]*Schema
}

// nested resolves an expanded child with its own reading. A legacy expansion has none and
// fails loudly (SPEC-5 §4).
func (r *resolver) nested(x *Expansion) (cbor.Value, error) {
	if x.Reading == "" {
		return cbor.Value{}, fmt.Errorf("eval: the expansion of %q names no reading; a legacy body cannot resolve", x.HView.ID)
	}
	s, ok := r.readings[x.Reading]
	if !ok {
		return cbor.Value{}, fmt.Errorf("eval: no reading named %q", x.Reading)
	}
	return r.resolve(s, x.HView)
}

// resolve applies a schema to a hyperview (SPEC-5 §2, §3).
func (r *resolver) resolve(s *Schema, hv *HView) (cbor.Value, error) {
	if err := refusePreds(readingPreds(s)); err != nil {
		return cbor.Value{}, err
	}
	names := map[string]bool{}
	for _, n := range s.Names {
		names[n] = true
	}
	for n := range hv.Props {
		names[n] = true
	}
	var out []cbor.Entry
	for _, n := range sortedKeys(names) {
		pol := s.Default
		if p, ok := s.Props[n]; ok {
			pol = p
		}
		v, present, err := r.apply(pol, hv.Props[n], hv.ID)
		if err != nil {
			return cbor.Value{}, err
		}
		if present {
			out = append(out, cbor.Entry{Key: n, Value: v})
		}
	}
	return cbor.Map(out...), nil
}

// ApplyPolicy is the pure property operation of SPEC-5 §2. present is false for absent.
func ApplyPolicy(p *Policy, candidates []Entry, root string, env Env, readings map[string]*Schema) (cbor.Value, bool, error) {
	var preds []*Pred
	policyPreds(p, &preds)
	if err := refusePreds(preds); err != nil {
		return cbor.Value{}, false, err
	}
	r := &resolver{env: env, readings: readings}
	return r.apply(p, candidates, root)
}

func (r *resolver) apply(p *Policy, entries []Entry, root string) (cbor.Value, bool, error) {
	if p.Arm == "absentAs" {
		v, ok, err := r.apply(p.Then, entries, root)
		if err != nil || ok {
			return v, ok, err
		}
		// GUESSES.md, G47: the constant fills an absent result, also over present entries.
		return p.Const.TargetValue(), true, nil
	}
	cands := make([]candidate, 0, len(entries))
	for _, e := range entries {
		v, prim, err := r.render(e, root)
		if err != nil {
			return cbor.Value{}, false, err
		}
		cands = append(cands, candidate{entry: e, value: v, prim: prim})
	}
	if p.Arm == "merge" {
		return merge(p.Merge, cands)
	}
	if err := r.sortBy(p.Order, cands); err != nil {
		return cbor.Value{}, false, err
	}
	switch p.Arm {
	case "pick":
		if len(cands) == 0 {
			return cbor.Value{}, false, nil
		}
		return cands[0].value, true, nil
	case "all":
		if len(cands) == 0 {
			return cbor.Value{}, false, nil // GUESSES.md, G48
		}
		var vals []cbor.Value
		var seen [][]byte
		for _, c := range cands {
			b := canon(c.value)
			if p.Distinct && containsBytes(seen, b) {
				continue
			}
			seen = append(seen, b)
			vals = append(vals, c.value)
		}
		return cbor.Array(vals...), true, nil
	}
	// conflicts: the distinct values, only when two or more survive.
	var vals []cbor.Value
	var seen [][]byte
	for _, c := range cands {
		b := canon(c.value)
		if !containsBytes(seen, b) {
			seen = append(seen, b)
			vals = append(vals, c.value)
		}
	}
	if len(vals) < 2 {
		return cbor.Value{}, false, nil
	}
	return cbor.Array(vals...), true, nil
}

func containsBytes(list [][]byte, b []byte) bool {
	for _, x := range list {
		if bytes.Equal(x, b) {
			return true
		}
	}
	return false
}

// merge folds the candidates in ascending delta-id order (SPEC-5 §3).
func merge(fn string, cands []candidate) (cbor.Value, bool, error) {
	sort.SliceStable(cands, func(i, j int) bool { return cands[i].entry.Delta.ID < cands[j].entry.Delta.ID })
	if fn == "count" {
		if len(cands) == 0 {
			return cbor.Value{}, false, nil
		}
		return cbor.Float(float64(len(cands))), true, nil
	}
	var prims []delta.Target
	for _, c := range cands {
		if c.prim == nil {
			continue
		}
		switch fn {
		case "sum":
			if c.prim.Kind != delta.KindNumber {
				continue
			}
		case "and", "or":
			if c.prim.Kind != delta.KindBool {
				continue
			}
		}
		prims = append(prims, *c.prim)
	}
	if len(prims) == 0 {
		return cbor.Value{}, false, nil
	}
	switch fn {
	case "concatSorted":
		sort.SliceStable(prims, func(i, j int) bool { return Compare(prims[i], prims[j]) < 0 })
		vals := make([]cbor.Value, len(prims))
		for i, x := range prims {
			vals[i] = x.TargetValue()
		}
		return cbor.Array(vals...), true, nil
	case "sum":
		total := 0.0
		for _, x := range prims {
			total += x.Num
		}
		// Finite claims can overflow. A View holds only finite numbers (SPEC-1 §2.1), so a sum
		// whose fold is not finite is absent (SPEC-5 §3, ERRATA-5 R10, GUESSES.md G62).
		if math.IsInf(total, 0) || math.IsNaN(total) {
			return cbor.Value{}, false, nil
		}
		return cbor.Float(total), true, nil
	case "and", "or":
		acc := fn == "and"
		for _, x := range prims {
			if fn == "and" {
				acc = acc && x.Bool
			} else {
				acc = acc || x.Bool
			}
		}
		return cbor.Bool(acc), true, nil
	}
	best := prims[0]
	for _, x := range prims[1:] {
		if c := Compare(x, best); (fn == "max" && c > 0) || (fn == "min" && c < 0) {
			best = x
		}
	}
	return best.TargetValue(), true, nil
}

// sortBy orders the candidates by the order, then by ascending id (the implicit tiebreak).
func (r *resolver) sortBy(o *Order, cands []candidate) error {
	cmp, err := r.comparator(o)
	if err != nil {
		return err
	}
	sort.SliceStable(cands, func(i, j int) bool {
		if c := cmp(cands[i].entry.Delta, cands[j].entry.Delta); c != 0 {
			return c < 0
		}
		return cands[i].entry.Delta.ID < cands[j].entry.Delta.ID
	})
	return nil
}

func cmpFloat(a, b float64) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

func (r *resolver) comparator(o *Order) (func(a, b delta.Delta) int, error) {
	switch o.Arm {
	case "lexById":
		return func(a, b delta.Delta) int { return cmpString(a.ID, b.ID) }, nil
	case "byTimestamp", "byValidFrom":
		key := func(d delta.Delta) float64 {
			if o.Arm == "byTimestamp" {
				return d.Claims.Timestamp
			}
			return d.Claims.ValidFrom
		}
		return func(a, b delta.Delta) int {
			c := cmpFloat(key(a), key(b))
			if o.Desc {
				return -c
			}
			return c
		}, nil
	case "byAuthorRank":
		rank := func(d delta.Delta) int {
			for i, a := range o.Rank {
				if a == d.Claims.Author {
					return i
				}
			}
			return len(o.Rank) // unlisted authors rank last, and tie
		}
		return func(a, b delta.Delta) int { return rank(a) - rank(b) }, nil
	case "byPred":
		p, err := lower(o.Pred, r.env)
		if err != nil {
			return nil, err
		}
		then, err := r.comparator(o.Then)
		if err != nil {
			return nil, err
		}
		return func(a, b delta.Delta) int {
			ma, mb := p.holds(a, r.env), p.holds(b, r.env)
			switch {
			case ma && !mb:
				return -1
			case mb && !ma:
				return 1
			}
			return then(a, b)
		}, nil
	}
	var subs []func(a, b delta.Delta) int
	for _, s := range o.Chain {
		c, err := r.comparator(s)
		if err != nil {
			return nil, err
		}
		subs = append(subs, c)
	}
	return func(a, b delta.Delta) int {
		for _, c := range subs {
			if x := c(a, b); x != 0 {
				return x
			}
		}
		return 0
	}, nil
}

func cmpString(a, b string) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

// errAliasedReadingOrder is the refusal of SPEC-5 §3: a reading order has no alias closure
// (ERRATA-5 R11).
var errAliasedReadingOrder = errors.New("aliased is not allowed in a reading order (ERRATA-5 R11)")

// readingPreds lists the byPred predicates of a reading's orders: the properties in ascending
// name order (the canonical string order, bytewise), then the default (SPEC-17 §5).
func readingPreds(s *Schema) []*Pred {
	var out []*Pred
	names := make([]string, 0, len(s.Props))
	for n := range s.Props {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, n := range names {
		policyPreds(s.Props[n], &out)
	}
	policyPreds(s.Default, &out)
	return out
}

func policyPreds(p *Policy, out *[]*Pred) {
	for ; p != nil; p = p.Then {
		if p.Order != nil {
			orderPreds(p.Order, out)
		}
	}
}

func orderPreds(o *Order, out *[]*Pred) {
	if o == nil {
		return
	}
	if o.Arm == "byPred" {
		*out = append(*out, o.Pred)
		orderPreds(o.Then, out)
	}
	for _, c := range o.Chain {
		orderPreds(c, out)
	}
}

// holdsAliased reports an aliased match anywhere in a predicate.
func holdsAliased(p *Pred) bool {
	if p == nil {
		return false
	}
	if p.Arm == "hasPointer" && p.PPred != nil {
		for _, m := range []*StrMatch{p.PPred.Role, p.PPred.Context} {
			if m != nil && m.Arm == "aliased" {
				return true
			}
		}
	}
	if p.Arm == "and" || p.Arm == "or" || p.Arm == "not" {
		for _, a := range p.Args {
			if holdsAliased(a) {
				return true
			}
		}
	}
	return false
}

func refusePreds(preds []*Pred) error {
	for _, p := range preds {
		if holdsAliased(p) {
			return errAliasedReadingOrder
		}
	}
	return nil
}

// refuseAliasedReadings checks every reading that a resolve applies before it evaluates anything:
// its own, and the reading of each expand it reaches through the registry. The refusal depends on
// the term alone, never on the entries (ERRATA-5 R11).
func refuseAliasedReadings(t *Term, reg *Registry, seen map[string]bool) error {
	if t == nil {
		return nil
	}
	switch t.Op {
	case "resolve":
		if t.Resolve != nil {
			if err := refusePreds(readingPreds(t.Resolve)); err != nil {
				return err
			}
		}
	case "expand":
		if t.HasReading {
			if name, _, err := reg.readingIndex().lookup(t.Reading); err == nil {
				if s, ok := reg.readingIndex().byName()[name]; ok {
					if err := refusePreds(readingPreds(s)); err != nil {
						return err
					}
				}
			}
		}
	}
	if t.Op == "expand" || t.Op == "fix" {
		key := t.Schema.Name + "|" + t.Schema.Pinned
		if !seen[key] {
			seen[key] = true
			if body, err := reg.lookup(t.Schema); err == nil {
				if err := refuseAliasedReadings(body, reg, seen); err != nil {
					return err
				}
			}
		}
	}
	for _, sub := range []*Term{t.In, t.Left, t.Right} {
		if err := refuseAliasedReadings(sub, reg, seen); err != nil {
			return err
		}
	}
	return nil
}
