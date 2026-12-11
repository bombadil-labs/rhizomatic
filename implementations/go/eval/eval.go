package eval

import (
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
)

// Sort names the sort of a result (SPEC-2 §2).
type Sort int

// The result sorts.
const (
	SortDSet Sort = iota
	SortHView
	SortView
)

// Result is the value of a term: a delta set, or a hyperview.
type Result struct {
	Sort    Sort
	Set     *delta.Set
	Negated map[string]bool // set only for the direct result of mask(annotate)
	HView   *HView
	View    cbor.Value
}

// HView is a hyperview: a root and its properties (SPEC-2 §2, §4.4).
type HView struct {
	ID    string
	Props map[string][]Entry
}

// Entry is one HVEntry: a delta, tagged negated when the grouped operand was mask(annotate).
type Entry struct {
	Delta    delta.Delta
	Negated  bool
	Expanded map[int]*Expansion // pointer index -> nested hyperview
}

// Env is the ambient state of an evaluation: the input set, the root, and the hole bindings.
type Env struct {
	Input    *delta.Set
	Root     string
	HasRoot  bool
	Bindings map[string]delta.Target
	Registry *Registry // holds the gather schemas and the reading index
	// Anchors, when set, records every entity at which the evaluation runs a schema: the
	// expanded children and the fix entities (SPEC-17 §5, dynamic anchors).
	Anchors map[string]bool
}

// ValidAt returns the deltas of s that are valid at now (SPEC-1 §6, SPEC-2 §5). now must be a
// finite number: it refuses NaN and both infinities.
func ValidAt(s *delta.Set, now float64) (*delta.Set, error) {
	if math.IsNaN(now) || math.IsInf(now, 0) {
		return nil, fmt.Errorf("eval: now must be a finite number, not %v", now)
	}
	return delta.Fork(s, func(d delta.Delta) bool {
		c := d.Claims
		return c.ValidFrom <= now && (!c.HasValidUntil || now < c.ValidUntil)
	}), nil
}

// Eval evaluates t over env.Input.
func Eval(t *Term, env Env) (Result, error) {
	switch t.Op {
	case "input":
		return Result{Sort: SortDSet, Set: env.Input}, nil
	case "select":
		in, err := evalSet(t.In, env)
		if err != nil {
			return Result{}, err
		}
		p, err := lower(t.Pred, env)
		if err != nil {
			return Result{}, err
		}
		return Result{Sort: SortDSet, Set: delta.Fork(in, func(d delta.Delta) bool { return p.holds(d, env) })}, nil
	case "union", "intersect":
		l, err := evalSet(t.Left, env)
		if err != nil {
			return Result{}, err
		}
		r, err := evalSet(t.Right, env)
		if err != nil {
			return Result{}, err
		}
		if t.Op == "union" {
			return Result{Sort: SortDSet, Set: delta.Merge(l, r)}, nil
		}
		return Result{Sort: SortDSet, Set: delta.Fork(l, func(d delta.Delta) bool { return r.Has(d.ID) })}, nil
	case "mask":
		in, err := evalSet(t.In, env)
		if err != nil {
			return Result{}, err
		}
		var trust *Pred
		if t.Policy == "trust" {
			if trust, err = lower(t.Trust, env); err != nil {
				return Result{}, err
			}
		}
		negated := Negated(in, func(d delta.Delta) bool { return trust == nil || trust.holds(d, env) })
		if t.Policy == "annotate" {
			return Result{Sort: SortDSet, Set: in, Negated: negated}, nil
		}
		return Result{Sort: SortDSet, Set: delta.Fork(in, func(d delta.Delta) bool { return !negated[d.ID] })}, nil
	case "group":
		in, err := Eval(t.In, env)
		if err != nil {
			return Result{}, err
		}
		if in.Sort != SortDSet {
			return Result{}, errors.New("eval: group needs a delta set")
		}
		if !env.HasRoot {
			return Result{}, errors.New("eval: group needs a root (ERRATA-2 E9)")
		}
		return Result{Sort: SortHView, HView: group(t.Key, in, env.Root)}, nil
	case "prune":
		in, err := Eval(t.In, env)
		if err != nil {
			return Result{}, err
		}
		if in.Sort != SortHView {
			return Result{}, errors.New("eval: prune needs a hyperview")
		}
		keep, err := t.Keep.expand(env)
		if err != nil {
			return Result{}, err
		}
		out := &HView{ID: in.HView.ID, Props: map[string][]Entry{}}
		for name, entries := range in.HView.Props {
			if t.KeepAll || keep.Matches(name) {
				out.Props[name] = entries
			}
		}
		return Result{Sort: SortHView, HView: out}, nil
	case "expand":
		return expand(t, env)
	case "resolve":
		if err := refuseAliasedReadings(t, env.Registry, map[string]bool{}); err != nil {
			return Result{}, err
		}
		in, err := Eval(t.In, env)
		if err != nil {
			return Result{}, err
		}
		if in.Sort != SortHView {
			return Result{}, errors.New("eval: resolve needs a hyperview")
		}
		r := &resolver{env: env, readings: env.Registry.readingIndex().byName()}
		v, err := r.resolve(t.Resolve, in.HView)
		if err != nil {
			return Result{}, err
		}
		return Result{Sort: SortView, View: v}, nil
	case "fix":
		body, err := env.Registry.lookup(t.Schema)
		if err != nil {
			return Result{}, err
		}
		inner := env
		inner.Root, inner.HasRoot = t.Entity, true
		if env.Anchors != nil {
			env.Anchors[t.Entity] = true
		}
		// A fix without bindings keeps the enclosing hole environment (GUESSES.md, G43).
		if t.HasBindings {
			inner.Bindings = t.Bindings
		}
		return Eval(body, inner)
	}
	return Result{}, fmt.Errorf("eval: unknown operator %q", t.Op)
}

// evalSet evaluates a DSet-sort operand. A mask(annotate) tag channel ends here (SPEC-2 §4.3).
func evalSet(t *Term, env Env) (*delta.Set, error) {
	r, err := Eval(t, env)
	if err != nil {
		return nil, err
	}
	if r.Sort != SortDSet {
		return nil, fmt.Errorf("eval: %s needs a delta set operand (ERRATA-2 E9)", t.Op)
	}
	return r.Set, nil
}

// Negated returns the ids of the deltas of d that are negated within d, counting only the
// negations that trusted admits (SPEC-2 §4.3). It walks with its own stack, so a long chain
// cannot exhaust the host stack (ERRATA-2 E26). A delta met again while its answer is still
// open counts as not negated.
func Negated(d *delta.Set, trusted func(delta.Delta) bool) map[string]bool {
	return NegatedIn(d.Deltas(), trusted)
}

// NegatedIn is Negated over a list of deltas, in ascending id order. A set verifies every id,
// so a negation cycle cannot reach Negated; this form lets a test build one with forged ids.
func NegatedIn(ds []delta.Delta, trusted func(delta.Delta) bool) map[string]bool {
	held := map[string]bool{}
	var order []string
	for _, x := range ds {
		if !held[x.ID] {
			held[x.ID] = true
			order = append(order, x.ID)
		}
	}
	sort.Strings(order)
	negators := map[string][]string{} // target id -> ids of trusted negations of it
	for _, n := range ds {
		if !trusted(n) {
			continue
		}
		for _, p := range n.Claims.Pointers {
			if p.Role == "negates" && p.Target.Kind == delta.KindDelta {
				negators[p.Target.Delta] = append(negators[p.Target.Delta], n.ID)
			}
		}
	}
	const (
		open = 1
		yes  = 2
		no   = 3
	)
	state := map[string]int{}
	for _, start := range order {
		if state[start] != 0 {
			continue
		}
		state[start] = open
		stack := []string{start}
		for len(stack) > 0 {
			id := stack[len(stack)-1]
			pending := false
			result := no
			for _, n := range negators[id] {
				switch state[n] {
				case 0:
					state[n] = open
					stack = append(stack, n)
					pending = true
				case no, open:
					// A standing negator suppresses its target. A negator whose answer is still
					// open counts as not negated (SPEC-2 §4.3).
					result = yes
				}
				if pending {
					break
				}
			}
			if pending {
				continue
			}
			state[id] = result
			stack = stack[:len(stack)-1]
		}
	}
	out := map[string]bool{}
	for id, s := range state {
		if s == yes && held[id] {
			out[id] = true
		}
	}
	return out
}

// group files the deltas of in under the root (SPEC-2 §4.4).
func group(key string, in Result, root string) *HView {
	hv := &HView{ID: root, Props: map[string][]Entry{}}
	for _, d := range in.Set.Deltas() {
		filed := map[string]bool{}
		for _, p := range d.Claims.Pointers {
			if p.Target.Kind != delta.KindEntity || p.Target.ID != root {
				continue
			}
			name := p.Role
			if key == "byTargetContext" {
				if !p.Target.HasContext {
					continue
				}
				name = p.Target.Context
			}
			if filed[name] {
				continue
			}
			filed[name] = true
			hv.Props[name] = append(hv.Props[name], Entry{Delta: d, Negated: in.Negated[d.ID]})
		}
	}
	return hv
}

// Canonical returns the canonical CBOR value of a result (SPEC-2 §5).
func (r Result) Canonical() cbor.Value {
	switch r.Sort {
	case SortHView:
		return r.HView.Value()
	case SortView:
		return r.View
	}
	ids := r.Set.IDs()
	if r.Negated == nil {
		return textArray(ids)
	}
	var neg []string
	for _, id := range ids {
		if r.Negated[id] {
			neg = append(neg, id)
		}
	}
	return cbor.Map(cbor.Entry{Key: "ids", Value: textArray(ids)},
		cbor.Entry{Key: "negated", Value: textArray(neg)})
}

func textArray(items []string) cbor.Value {
	vals := make([]cbor.Value, len(items))
	for i, s := range items {
		vals[i] = cbor.Text(s)
	}
	return cbor.Array(vals...)
}

// Value returns the canonical CBOR value of a hyperview.
func (h *HView) Value() cbor.Value {
	names := make([]string, 0, len(h.Props))
	for n := range h.Props {
		names = append(names, n)
	}
	sort.Strings(names)
	props := make([]cbor.Entry, 0, len(names))
	for _, n := range names {
		entries := append([]Entry{}, h.Props[n]...)
		sort.Slice(entries, func(i, j int) bool { return entries[i].Delta.ID < entries[j].Delta.ID })
		vals := make([]cbor.Value, len(entries))
		for i, e := range entries {
			vals[i] = e.Value()
		}
		props = append(props, cbor.Entry{Key: n, Value: cbor.Array(vals...)})
	}
	return cbor.Map(cbor.Entry{Key: "id", Value: cbor.Text(h.ID)},
		cbor.Entry{Key: "props", Value: cbor.Map(props...)})
}

// Value returns the canonical HVEntry: id, the three-key claims map, sig, negated (ERRATA-2 E27).
func (e Entry) Value() cbor.Value {
	c := e.Delta.Claims
	ptrs := make([]cbor.Value, len(c.Pointers))
	for i, p := range c.Pointers {
		target := p.Target.TargetValue()
		if x, ok := e.Expanded[i]; ok {
			target = x.Value()
		}
		ptrs[i] = cbor.Map(cbor.Entry{Key: "role", Value: cbor.Text(p.Role)},
			cbor.Entry{Key: "target", Value: target})
	}
	claims := cbor.Map(
		cbor.Entry{Key: "author", Value: cbor.Text(c.Author)},
		cbor.Entry{Key: "pointers", Value: cbor.Array(ptrs...)},
		cbor.Entry{Key: "timestamp", Value: cbor.Float(c.Timestamp)})
	entries := []cbor.Entry{{Key: "id", Value: cbor.Text(e.Delta.ID)}, {Key: "claims", Value: claims}}
	if e.Delta.Sig != "" {
		entries = append(entries, cbor.Entry{Key: "sig", Value: cbor.Text(e.Delta.Sig)})
	}
	if e.Negated {
		entries = append(entries, cbor.Entry{Key: "negated", Value: cbor.Bool(true)})
	}
	return cbor.Map(entries...)
}

// rank is the type rank of the canonical order: bool < number < string (SPEC-2 §3).
func rank(t delta.Target) int {
	switch t.Kind {
	case delta.KindBool:
		return 0
	case delta.KindNumber:
		return 1
	}
	return 2
}

// Compare orders two primitives in the canonical total order of SPEC-2 §3.
func Compare(a, b delta.Target) int {
	if ra, rb := rank(a), rank(b); ra != rb {
		return ra - rb
	}
	switch a.Kind {
	case delta.KindBool:
		switch {
		case a.Bool == b.Bool:
			return 0
		case !a.Bool:
			return -1
		}
		return 1
	case delta.KindNumber:
		switch {
		case a.Num < b.Num:
			return -1
		case a.Num > b.Num:
			return 1
		}
		return 0
	}
	return strings.Compare(a.Str, b.Str) // Go compares the UTF-8 bytes
}

// Equal is canonical equality: cross-type eq is always false.
func Equal(a, b delta.Target) bool { return rank(a) == rank(b) && Compare(a, b) == 0 }

func compareBy(cmp string, v, c delta.Target) bool {
	switch cmp {
	case "eq":
		return Equal(v, c)
	case "neq":
		return !Equal(v, c)
	case "lt":
		return Compare(v, c) < 0
	case "lte":
		return Compare(v, c) <= 0
	case "gt":
		return Compare(v, c) > 0
	case "gte":
		return Compare(v, c) >= 0
	case "prefix":
		return v.Kind == delta.KindString && c.Kind == delta.KindString && strings.HasPrefix(v.Str, c.Str)
	}
	return false
}
