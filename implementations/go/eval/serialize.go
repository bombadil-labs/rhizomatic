package eval

import (
	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
)

// The term serializer writes the normalized JSON-profile structure of a parsed term, read in
// the generic CBOR data model (SPEC-2 §7): object to map, string to text, number to float.
// Optional fields are omitted when absent. Map keys sort under the SPEC-1 §4.1 rule.

func entry(k string, v cbor.Value) cbor.Entry { return cbor.Entry{Key: k, Value: v} }

func one(k string, v cbor.Value) cbor.Value { return cbor.Map(entry(k, v)) }

func primValue(t delta.Target) cbor.Value { return t.TargetValue() }

func (c Const) value() cbor.Value {
	switch {
	case c.Hole != "":
		return one("hole", cbor.Text(c.Hole))
	case c.IsSet:
		items := make([]cbor.Value, len(c.Set))
		for i, x := range c.Set {
			items[i] = primValue(x)
		}
		return cbor.Array(items...)
	}
	return primValue(c.Prim)
}

func (m *StrMatch) value() cbor.Value {
	if m.Arm == "aliased" {
		e := []cbor.Entry{entry("name", cbor.Text(m.Value))}
		if m.HasVia {
			e = append(e, entry("via", cbor.Text(m.Via)))
		}
		if m.Trust != nil {
			e = append(e, entry("trust", m.Trust.Value()))
		}
		return one("aliased", cbor.Map(e...))
	}
	if m.Arm == "inSet" {
		items := make([]cbor.Value, len(m.Set))
		for i, s := range m.Set {
			items[i] = cbor.Text(s)
		}
		return one("inSet", cbor.Array(items...))
	}
	return one(m.Arm, cbor.Text(m.Value))
}

func (vm *ValMatch) value() cbor.Value {
	switch vm.Arm {
	case "vcmp":
		return one("vcmp", cbor.Map(entry("cmp", cbor.Text(vm.Cmp)), entry("value", vm.Value.value())))
	case "between":
		return one("between", cbor.Array(primValue(vm.Low), primValue(vm.High)))
	}
	items := make([]cbor.Value, len(vm.Set))
	for i, x := range vm.Set {
		items[i] = primValue(x)
	}
	return one("inSet", cbor.Array(items...))
}

func (pp *PPred) value() cbor.Value {
	var e []cbor.Entry
	if pp.Role != nil {
		e = append(e, entry("role", pp.Role.value()))
	}
	switch {
	case pp.TargetEntity != nil:
		e = append(e, entry("targetEntity", cbor.Text(*pp.TargetEntity)))
	case pp.TargetEntityRoot:
		e = append(e, entry("targetEntity", one("var", cbor.Text("root"))))
	case pp.TargetEntityHole != "":
		e = append(e, entry("targetEntity", one("hole", cbor.Text(pp.TargetEntityHole))))
	}
	if pp.TargetDelta != nil {
		e = append(e, entry("targetDelta", cbor.Text(*pp.TargetDelta)))
	}
	if pp.Context != nil {
		e = append(e, entry("context", pp.Context.value()))
	}
	if pp.TargetIsPrimitive != nil {
		e = append(e, entry("targetIsPrimitive", cbor.Bool(*pp.TargetIsPrimitive)))
	}
	if pp.TargetValue != nil {
		e = append(e, entry("targetValue", pp.TargetValue.value()))
	}
	return cbor.Map(e...)
}

// Value returns the generic CBOR value of a predicate.
func (p *Pred) Value() cbor.Value {
	switch p.Arm {
	case "true", "false":
		return cbor.Text(p.Arm)
	case "match":
		return one("match", cbor.Map(entry("field", cbor.Text(p.Field)), entry("cmp", cbor.Text(p.Cmp)),
			entry("const", p.Const.value())))
	case "hasPointer":
		return one("hasPointer", p.PPred.value())
	case "and", "or":
		return one(p.Arm, cbor.Array(p.Args[0].Value(), p.Args[1].Value()))
	case "not":
		return one("not", p.Args[0].Value())
	case "actsFor":
		return one("actsFor", cbor.Map(entry("root", cbor.Text(p.ActsRoot)),
			entry("policy", cbor.Map(entry("kind", cbor.Text(p.ActsKind)), entry("scope", cbor.Text(p.ActsScope))))))
	}
	x := one("field", cbor.Text(p.XField))
	if p.XIsRole {
		x = one("role", cbor.Text(p.XRole))
	}
	return one("inView", cbor.Map(entry("term", p.View.Value()), entry("field", cbor.Text(p.Field)),
		entry("extract", x)))
}

func (r SchemaRef) value() cbor.Value {
	if r.Pinned != "" {
		return one("pinned", cbor.Text(r.Pinned))
	}
	return cbor.Text(r.Name)
}

// Value returns the generic CBOR value of a term (SPEC-2 §7).
func (t *Term) Value() cbor.Value {
	op := entry("op", cbor.Text(t.Op))
	switch t.Op {
	case "input":
		return cbor.Text("input")
	case "select":
		return cbor.Map(op, entry("pred", t.Pred.Value()), entry("in", t.In.Value()))
	case "union", "intersect":
		return cbor.Map(op, entry("left", t.Left.Value()), entry("right", t.Right.Value()))
	case "mask":
		policy := cbor.Text(t.Policy)
		if t.Policy == "trust" {
			policy = one("trust", t.Trust.Value())
		}
		return cbor.Map(op, entry("policy", policy), entry("in", t.In.Value()))
	case "group":
		return cbor.Map(op, entry("key", cbor.Text(t.Key)), entry("in", t.In.Value()))
	case "prune":
		keep := cbor.Text("all")
		if !t.KeepAll {
			keep = t.Keep.value()
		}
		return cbor.Map(op, entry("keep", keep), entry("in", t.In.Value()))
	case "expand":
		e := []cbor.Entry{op, entry("role", t.Role.value()), entry("schema", t.Schema.value()), entry("in", t.In.Value())}
		if t.HasReading {
			e = append(e, entry("reading", t.Reading.value()))
		}
		return cbor.Map(e...)
	case "resolve":
		return cbor.Map(op, entry("schema", t.Resolve.Value()), entry("in", t.In.Value()))
	}
	// fix
	e := []cbor.Entry{op, entry("schema", t.Schema.value()), entry("entity", cbor.Text(t.Entity))}
	if t.HasBindings {
		var b []cbor.Entry
		for k, v := range t.Bindings {
			b = append(b, entry(k, primValue(v)))
		}
		e = append(e, entry("bindings", cbor.Map(b...)))
	}
	return cbor.Map(e...)
}

// Hash returns the term hash: the content address of the term's canonical CBOR (SPEC-2 §7).
func (t *Term) Hash() (string, error) {
	b, err := cbor.Encode(t.Value())
	if err != nil {
		return "", err
	}
	return delta.ContentAddressHex(b), nil
}

func (o *Order) value() cbor.Value {
	switch o.Arm {
	case "lexById":
		return cbor.Text("lexById")
	case "byTimestamp", "byValidFrom":
		dir := "asc"
		if o.Desc {
			dir = "desc"
		}
		return one(o.Arm, cbor.Text(dir))
	case "byAuthorRank":
		items := make([]cbor.Value, len(o.Rank))
		for i, a := range o.Rank {
			items[i] = cbor.Text(a)
		}
		return one(o.Arm, cbor.Array(items...))
	case "byPred":
		return one(o.Arm, cbor.Map(entry("pred", o.Pred.Value()), entry("then", o.Then.value())))
	}
	items := make([]cbor.Value, len(o.Chain))
	for i, c := range o.Chain {
		items[i] = c.value()
	}
	return one("chain", cbor.Array(items...))
}

func (p *Policy) value() cbor.Value {
	switch p.Arm {
	case "merge":
		return one("merge", cbor.Text(p.Merge))
	case "absentAs":
		return one("absentAs", cbor.Map(entry("const", primValue(p.Const)), entry("then", p.Then.value())))
	case "all":
		e := []cbor.Entry{entry("order", p.Order.value())}
		if p.Distinct {
			e = append(e, entry("distinct", cbor.Bool(true)))
		}
		return one("all", cbor.Map(e...))
	}
	return one(p.Arm, cbor.Map(entry("order", p.Order.value())))
}

// Value returns the generic CBOR value of a schema: {props, default} (SPEC-5 §7).
func (s *Schema) Value() cbor.Value {
	props := make([]cbor.Entry, 0, len(s.Names))
	for _, n := range s.Names {
		props = append(props, entry(n, s.Props[n].value()))
	}
	return cbor.Map(entry("props", cbor.Map(props...)), entry("default", s.Default.value()))
}
