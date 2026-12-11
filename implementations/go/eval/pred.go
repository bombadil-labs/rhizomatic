package eval

import (
	"fmt"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
)

func bind(c Const, env Env) (Const, error) {
	if !c.IsHole {
		return c, nil
	}
	v, ok := env.Bindings[c.Hole]
	if !ok {
		return Const{}, fmt.Errorf("eval: the hole %q is not bound", c.Hole)
	}
	return Const{Prim: v}, nil
}

// lower returns the predicate with holes bound and each inView resolved to a constant set,
// once per operator application (SPEC-2 §3.1).
func lower(p *Pred, env Env) (*Pred, error) {
	out := *p
	var err error
	switch p.Arm {
	case "match":
		if out.Const, err = bind(p.Const, env); err != nil {
			return nil, err
		}
	case "hasPointer":
		pp := *p.PPred
		if pp.TargetEntityIsHole {
			v, ok := env.Bindings[pp.TargetEntityHole]
			if !ok {
				return nil, fmt.Errorf("eval: the hole %q is not bound", pp.TargetEntityHole)
			}
			if v.Kind != delta.KindString {
				return &Pred{Arm: "false"}, nil // a non-string binding names no entity
			}
			s := v.Str
			pp.TargetEntity, pp.TargetEntityIsHole, pp.TargetEntityHole = &s, false, ""
		}
		if pp.Role, err = pp.Role.expand(env); err != nil {
			return nil, err
		}
		if pp.Context, err = pp.Context.expand(env); err != nil {
			return nil, err
		}
		if pp.TargetValue != nil && pp.TargetValue.Arm == "vcmp" {
			vm := *pp.TargetValue
			if vm.Value, err = bind(vm.Value, env); err != nil {
				return nil, err
			}
			pp.TargetValue = &vm
		}
		out.PPred = &pp
	case "and", "or", "not":
		out.Args = nil
		for _, a := range p.Args {
			l, err := lower(a, env)
			if err != nil {
				return nil, err
			}
			out.Args = append(out.Args, l)
		}
	case "actsFor":
		// Evaluation needs an explicit principal resolver; without one it fails loudly
		// (SPEC-14 §5). This witness has none.
		return nil, fmt.Errorf("eval: actsFor needs a principal resolver, which this witness does not implement")
	case "inView":
		sub, err := evalSet(p.View, env)
		if err != nil {
			return nil, err
		}
		set := []delta.Target{}
		for _, d := range sub.Deltas() {
			switch {
			case p.XField == "author":
				set = append(set, delta.Str(d.Claims.Author))
			case p.XField == "id":
				set = append(set, delta.Str(d.ID))
			default:
				for _, ptr := range d.Claims.Pointers {
					if ptr.Role != p.XRole {
						continue
					}
					switch ptr.Target.Kind {
					case delta.KindEntity:
						set = append(set, delta.Str(ptr.Target.ID))
					case delta.KindDelta:
						set = append(set, delta.Str(ptr.Target.Delta))
					case delta.KindString:
						set = append(set, delta.Str(ptr.Target.Str))
					}
				}
			}
		}
		return &Pred{Arm: "match", Field: p.Field, Cmp: "inSet", Const: Const{IsSet: true, Set: set}}, nil
	}
	return &out, nil
}

func field(d delta.Delta, f string) delta.Target {
	switch f {
	case "author":
		return delta.Str(d.Claims.Author)
	case "timestamp":
		return delta.Num(d.Claims.Timestamp)
	}
	return delta.Str(d.ID)
}

// holds evaluates a lowered predicate against one delta.
func (p *Pred) holds(d delta.Delta, env Env) bool {
	switch p.Arm {
	case "true":
		return true
	case "false":
		return false
	case "and":
		return p.Args[0].holds(d, env) && p.Args[1].holds(d, env)
	case "or":
		return p.Args[0].holds(d, env) || p.Args[1].holds(d, env)
	case "not":
		return !p.Args[0].holds(d, env)
	case "match":
		v := field(d, p.Field)
		if p.Cmp == "inSet" {
			for _, c := range p.Const.Set {
				if Equal(v, c) {
					return true
				}
			}
			return false
		}
		return compareBy(p.Cmp, v, p.Const.Prim)
	case "hasPointer":
		for _, ptr := range d.Claims.Pointers {
			if p.PPred.holdsOn(ptr, env) {
				return true
			}
		}
	}
	return false
}

func (pp *PPred) holdsOn(ptr delta.Pointer, env Env) bool {
	t := ptr.Target
	if pp.Role != nil && !pp.Role.Matches(ptr.Role) {
		return false
	}
	if pp.TargetEntity != nil && (t.Kind != delta.KindEntity || t.ID != *pp.TargetEntity) {
		return false
	}
	if pp.TargetEntityRoot && (!env.HasRoot || t.Kind != delta.KindEntity || t.ID != env.Root) {
		return false
	}
	if pp.TargetDelta != nil && (t.Kind != delta.KindDelta || t.Delta != *pp.TargetDelta) {
		return false
	}
	if pp.Context != nil && (!t.HasContext || !pp.Context.Matches(t.Context)) {
		return false
	}
	if pp.TargetIsPrimitive != nil && t.IsPrimitive() != *pp.TargetIsPrimitive {
		return false
	}
	if pp.TargetValue != nil && (!t.IsPrimitive() || !pp.TargetValue.holds(t)) {
		return false
	}
	return true
}

func (vm *ValMatch) holds(v delta.Target) bool {
	switch vm.Arm {
	case "vcmp":
		return compareBy(vm.Cmp, v, vm.Value.Prim)
	case "between":
		return Compare(vm.Low, v) <= 0 && Compare(v, vm.High) <= 0
	}
	for _, c := range vm.Set {
		if Equal(v, c) {
			return true
		}
	}
	return false
}
