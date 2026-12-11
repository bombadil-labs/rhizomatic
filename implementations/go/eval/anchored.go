package eval

import (
	"fmt"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
)

// Scope returns S(E) over the selection d (SPEC-17 §4): every delta that points at an entity of
// E, and every delta that negates a member, transitively. It indexes d once; a store would
// answer targets and negators from its own indexes.
func Scope(d *delta.Set, entities []string) *delta.Set {
	targets := map[string][]string{}  // entity -> ids
	negators := map[string][]string{} // id -> ids of its negators
	for _, x := range d.Deltas() {
		seen := map[string]bool{}
		for _, p := range x.Claims.Pointers {
			switch {
			case p.Target.Kind == delta.KindEntity && !seen[p.Target.ID]:
				seen[p.Target.ID] = true
				targets[p.Target.ID] = append(targets[p.Target.ID], x.ID)
			case p.Role == "negates" && p.Target.Kind == delta.KindDelta:
				negators[p.Target.Delta] = append(negators[p.Target.Delta], x.ID)
			}
		}
	}
	in := map[string]bool{}
	var queue []string
	add := func(id string) {
		if !in[id] {
			in[id] = true
			queue = append(queue, id)
		}
	}
	for _, e := range entities {
		for _, id := range targets[e] {
			add(id)
		}
	}
	for len(queue) > 0 {
		id := queue[0]
		queue = queue[1:]
		for _, n := range negators[id] {
			add(n)
		}
	}
	return delta.Fork(d, func(x delta.Delta) bool { return in[x.ID] })
}

// Analysis is the static anchor check of SPEC-17 §5.
type Analysis struct {
	Anchored bool
	Anchors  []string // the static anchors, sorted, when anchored
	Reason   string   // why not, when unanchored
}

type analyzer struct {
	reg     *Registry
	anchors map[string]bool
	reason  string
	visited map[string]bool // schema body and bindings: one analysis per distinct invocation
}

func (a *analyzer) fail(reason string) {
	if a.reason == "" {
		a.reason = reason
	}
}

// Analyze decides whether a gather term is anchored, and lists its static anchors.
func Analyze(t *Term, reg *Registry) Analysis {
	a := &analyzer{reg: reg, anchors: map[string]bool{}, visited: map[string]bool{}}
	top := t
	if t.Op == "resolve" {
		top = t.In
	}
	switch top.Op {
	case "group", "prune", "expand", "fix":
	default:
		a.fail("result-sort") // a gather gives a hyperview (GUESSES.md, G57)
	}
	a.term(t, nil)
	if a.reason != "" {
		return Analysis{Reason: a.reason}
	}
	return Analysis{Anchored: true, Anchors: sortedKeys(a.anchors)}
}

func (a *analyzer) strMatch(m *StrMatch) {
	if m != nil && m.Arm == "aliased" {
		a.fail("aliased")
	}
}

func (a *analyzer) body(ref SchemaRef, bindings map[string]delta.Target) {
	if a.reg == nil {
		a.fail("unknown-schema")
		return
	}
	b, err := a.reg.lookup(ref)
	if err != nil {
		a.fail("unknown-schema")
		return
	}
	// The first usable pin is taken per invocation, so one body reached with other bindings
	// is analysed again (SPEC-17 §§5-6). The registry is acyclic; this only skips repeats.
	key := fmt.Sprintf("%p|%s", b, bindingsKey(bindings))
	if a.visited[key] {
		return
	}
	a.visited[key] = true
	a.term(b, bindings)
}

func (a *analyzer) term(t *Term, bindings map[string]delta.Target) {
	if t == nil {
		return
	}
	switch t.Op {
	case "select":
		a.pred(t.Pred, bindings)
	case "mask":
		if t.Trust != nil {
			a.pred(t.Trust, bindings)
		}
	case "prune":
		a.strMatch(t.Keep)
	case "expand":
		a.strMatch(t.Role)
		a.term(t.In, bindings)
		// Resolution applies the child's own reading. Its orders hold no alias closure (ERRATA-5
		// R11), so an aliased one makes the read unanchored, as evaluation refuses it.
		if t.HasReading && a.reg != nil {
			if name, _, err := a.reg.readingIndex().lookup(t.Reading); err == nil {
				if s, ok := a.reg.readingIndex().byName()[name]; ok {
					a.reading(s, bindings)
				}
			}
		}
		a.body(t.Schema, bindings)
		return
	case "fix":
		a.anchors[t.Entity] = true
		b := bindings
		if t.HasBindings {
			b = t.Bindings
		}
		a.body(t.Schema, b)
	case "resolve":
		if t.Resolve != nil {
			a.reading(t.Resolve, bindings)
		}
	}
	for _, sub := range []*Term{t.In, t.Left, t.Right} {
		a.term(sub, bindings)
	}
}

// reading walks the byPred predicates of a reading's orders: the properties in ascending name
// order, then the default (SPEC-17 §5).
func (a *analyzer) reading(s *Schema, bindings map[string]delta.Target) {
	for _, p := range readingPreds(s) {
		a.pred(p, bindings)
	}
}

func (a *analyzer) pred(p *Pred, bindings map[string]delta.Target) {
	if p == nil {
		return
	}
	switch p.Arm {
	case "hasPointer":
		a.strMatch(p.PPred.Role)
		a.strMatch(p.PPred.Context)
	case "actsFor":
		a.fail("acts-for")
	case "inView":
		a.inView(p.View, bindings)
	}
	for _, x := range p.Args {
		a.pred(x, bindings)
	}
}

// inView is anchored only when its term is a select whose predicate is a conjunction with a
// usable pin: hasPointer{targetEntity: G}, G a literal, a hole bound to a string, or the root.
func (a *analyzer) inView(t *Term, bindings map[string]delta.Target) {
	if t.Op != "select" {
		a.fail("reflection")
		return
	}
	var conj []*Pred
	var flatten func(p *Pred)
	flatten = func(p *Pred) {
		if p.Arm == "and" {
			flatten(p.Args[0])
			flatten(p.Args[1])
			return
		}
		conj = append(conj, p)
	}
	flatten(t.Pred)
	// The first usable conjunct is the pin. A later pin adds no anchor (SPEC-17 §§5-6).
	pinned := false
	for _, c := range conj {
		if c.Arm != "hasPointer" {
			continue
		}
		pp := c.PPred
		switch {
		case pp.TargetEntity != nil:
			a.anchors[*pp.TargetEntity] = true
			pinned = true
		case pp.TargetEntityRoot:
			pinned = true // a dynamic anchor: the ambient root
		case pp.TargetEntityIsHole:
			if v, ok := bindings[pp.TargetEntityHole]; ok && v.Kind == delta.KindString {
				a.anchors[v.Str] = true
				pinned = true
			}
		}
		if pinned {
			break
		}
	}
	if !pinned {
		a.fail("reflection")
	}
	a.pred(t.Pred, bindings)
	a.term(t.In, bindings)
}

// AnchoredRead evaluates a gather term at a root over the scope of the read, found by
// discovery (SPEC-17 §6). It returns the result, the scope E* sorted, and S(E*).
func AnchoredRead(t *Term, d *delta.Set, root string, now float64, env Env) (Result, []string, *delta.Set, error) {
	an := Analyze(t, env.Registry)
	if !an.Anchored {
		// An unanchored term has no bounded scope; evaluating it over S(E) could drop facts
		// (SPEC-17 §6: it keeps the full evaluation, which is not this operation).
		return Result{}, nil, nil, fmt.Errorf("eval: the term is unanchored (%s); an anchored read refuses it", an.Reason)
	}
	scope := map[string]bool{root: true}
	for _, s := range an.Anchors {
		scope[s] = true
	}
	for {
		e := sortedKeys(scope)
		members := Scope(d, e)
		inner := env
		valid, err := ValidAt(members, now)
		if err != nil {
			return Result{}, nil, nil, err
		}
		inner.Input = valid
		inner.Root, inner.HasRoot = root, true
		inner.Anchors = map[string]bool{}
		r, err := Eval(t, inner)
		if err != nil {
			return Result{}, nil, nil, err
		}
		grew := false
		for x := range inner.Anchors {
			if !scope[x] {
				scope[x], grew = true, true
			}
		}
		if !grew {
			return r, e, members, nil
		}
	}
}

// bindingsKey spells a hole environment as one string, in name order.
func bindingsKey(b map[string]delta.Target) string {
	names := make(map[string]bool, len(b))
	for n := range b {
		names[n] = true
	}
	key := ""
	for _, n := range sortedKeys(names) {
		key += fmt.Sprintf("%q=%x;", n, canon(b[n].TargetValue()))
	}
	return key
}
