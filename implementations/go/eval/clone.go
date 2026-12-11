package eval

import "github.com/bombadil-labs/rhizomatic/implementations/go/delta"

// The clone methods make a structural deep copy of a parsed term. They copy each field, so no
// zero or empty value can be lost, and the copy shares no map, slice or pointer with the
// original. A primitive Target holds no slice, so it copies by value.

func cloneStrings(s []string) []string {
	if s == nil {
		return nil
	}
	return append(make([]string, 0, len(s)), s...)
}

func cloneTargets(s []delta.Target) []delta.Target {
	if s == nil {
		return nil
	}
	return append(make([]delta.Target, 0, len(s)), s...)
}

func (t *Term) clone() *Term {
	if t == nil {
		return nil
	}
	c := *t
	c.Pred, c.Trust = t.Pred.clone(), t.Trust.clone()
	c.In, c.Left, c.Right = t.In.clone(), t.Left.clone(), t.Right.clone()
	c.Keep, c.Role = t.Keep.clone(), t.Role.clone()
	c.Resolve = t.Resolve.clone()
	if t.Bindings != nil {
		c.Bindings = make(map[string]delta.Target, len(t.Bindings))
		for k, v := range t.Bindings {
			c.Bindings[k] = v
		}
	}
	return &c
}

func (c Const) clone() Const {
	c.Set = cloneTargets(c.Set)
	return c
}

func (p *Pred) clone() *Pred {
	if p == nil {
		return nil
	}
	c := *p
	c.Const = p.Const.clone()
	c.PPred = p.PPred.clone()
	c.View = p.View.clone()
	if p.Args != nil {
		c.Args = make([]*Pred, len(p.Args))
		for i, a := range p.Args {
			c.Args[i] = a.clone()
		}
	}
	return &c
}

func (pp *PPred) clone() *PPred {
	if pp == nil {
		return nil
	}
	c := *pp
	c.Role, c.Context = pp.Role.clone(), pp.Context.clone()
	if pp.TargetEntity != nil {
		s := *pp.TargetEntity
		c.TargetEntity = &s
	}
	if pp.TargetDelta != nil {
		s := *pp.TargetDelta
		c.TargetDelta = &s
	}
	if pp.TargetIsPrimitive != nil {
		b := *pp.TargetIsPrimitive
		c.TargetIsPrimitive = &b
	}
	c.TargetValue = pp.TargetValue.clone()
	return &c
}

func (m *StrMatch) clone() *StrMatch {
	if m == nil {
		return nil
	}
	c := *m
	c.Set = cloneStrings(m.Set)
	c.Trust = m.Trust.clone()
	return &c
}

func (vm *ValMatch) clone() *ValMatch {
	if vm == nil {
		return nil
	}
	c := *vm
	c.Value = vm.Value.clone()
	c.Set = cloneTargets(vm.Set)
	return &c
}

func (s *Schema) clone() *Schema {
	if s == nil {
		return nil
	}
	c := *s
	c.Names = cloneStrings(s.Names)
	if s.Props != nil {
		c.Props = make(map[string]*Policy, len(s.Props))
		for k, v := range s.Props {
			c.Props[k] = v.clone()
		}
	}
	c.Default = s.Default.clone()
	return &c
}

func (p *Policy) clone() *Policy {
	if p == nil {
		return nil
	}
	c := *p
	c.Order, c.Then = p.Order.clone(), p.Then.clone()
	return &c
}

func (o *Order) clone() *Order {
	if o == nil {
		return nil
	}
	c := *o
	c.Rank = cloneStrings(o.Rank)
	c.Pred, c.Then = o.Pred.clone(), o.Then.clone()
	if o.Chain != nil {
		c.Chain = make([]*Order, len(o.Chain))
		for i, x := range o.Chain {
			c.Chain[i] = x.clone()
		}
	}
	return &c
}
