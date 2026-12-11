package eval

import (
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

// Schema is a resolution schema (SPEC-5 §3, §7): a policy per named property, and a default.
type Schema struct {
	Props   map[string]*Policy
	Names   []string // the names of Props, in authored order
	Default *Policy
}

// Policy is one policy of SPEC-5 §3.
type Policy struct {
	Arm      string // pick, all, merge, conflicts, absentAs
	Order    *Order
	Distinct bool
	Merge    string
	Const    delta.Target
	Then     *Policy
}

// Order is one order of SPEC-5 §3.
type Order struct {
	Arm   string // byTimestamp, byValidFrom, byAuthorRank, byPred, chain, lexById
	Desc  bool
	Rank  []string
	Pred  *Pred
	Then  *Order
	Chain []*Order
}

var mergeFns = map[string]bool{"max": true, "min": true, "sum": true, "count": true, "and": true, "or": true, "concatSorted": true}

// ParseSchema parses a schema of the JSON profile. extra names keys that a wrapper adds, such
// as name and alg on a reading.
func parseSchema(v any, path string, extra ...string) (*Schema, error) {
	o, err := asObject(v, path, "a Schema")
	if err != nil {
		return nil, err
	}
	if err := closed(o, path, append([]string{"props", "default"}, extra...)...); err != nil {
		return nil, err
	}
	s := &Schema{Props: map[string]*Policy{}}
	// props may be absent: eval-resolve.json writes {"default": ...} alone (GUESSES.md, G45).
	if pv, ok := o.Get("props"); ok {
		pp := child(path, "props")
		po, err := asObject(pv, pp, "props")
		if err != nil {
			return nil, err
		}
		// props is one of the two open nodes: its keys are property names (SPEC-2 §8).
		for _, k := range po.Keys {
			x, _ := po.Get(k)
			if s.Props[k], err = parsePolicy(x, child(pp, k)); err != nil {
				return nil, err
			}
			s.Names = append(s.Names, k)
		}
	}
	dv, err := required(o, path, "default")
	if err != nil {
		return nil, err
	}
	s.Default, err = parsePolicy(dv, child(path, "default"))
	return s, err
}

func parsePolicy(v any, path string) (*Policy, error) {
	o, err := asObject(v, path, "a Policy")
	if err != nil {
		return nil, err
	}
	arm, err := oneArm(o, path, "pick", "all", "merge", "conflicts", "absentAs")
	if err != nil {
		return nil, err
	}
	raw, _ := o.Get(arm)
	p := child(path, arm)
	pol := &Policy{Arm: arm}
	if arm == "merge" {
		fn, err := asString(raw, p, "merge")
		if err != nil {
			return nil, err
		}
		if !mergeFns[fn] {
			return nil, shape(p, "unknown merge function %q", fn)
		}
		pol.Merge = fn
		return pol, nil
	}
	body, err := asObject(raw, p, arm)
	if err != nil {
		return nil, err
	}
	switch arm {
	case "pick", "conflicts":
		if err := closed(body, p, "order"); err != nil {
			return nil, err
		}
	case "all":
		if err := closed(body, p, "order", "distinct"); err != nil {
			return nil, err
		}
		if dv, ok := body.Get("distinct"); ok {
			if dv != true {
				return nil, shape(child(p, "distinct"), "distinct takes only the literal true")
			}
			pol.Distinct = true
		}
	case "absentAs":
		if err := closed(body, p, "const", "then"); err != nil {
			return nil, err
		}
		cv, err := required(body, p, "const")
		if err != nil {
			return nil, err
		}
		if pol.Const, err = primitive(cv, child(p, "const")); err != nil {
			return nil, err
		}
		tv, err := required(body, p, "then")
		if err != nil {
			return nil, err
		}
		pol.Then, err = parsePolicy(tv, child(p, "then"))
		return pol, err
	}
	ov, err := required(body, p, "order")
	if err != nil {
		return nil, err
	}
	pol.Order, err = parseOrder(ov, child(p, "order"))
	return pol, err
}

func parseOrder(v any, path string) (*Order, error) {
	if s, ok := v.(string); ok {
		if s == "lexById" {
			return &Order{Arm: s}, nil
		}
		return nil, shape(path, "unknown order %q", s)
	}
	o, err := asObject(v, path, "an Order")
	if err != nil {
		return nil, err
	}
	arm, err := oneArm(o, path, "byTimestamp", "byValidFrom", "byAuthorRank", "byPred", "chain")
	if err != nil {
		return nil, err
	}
	raw, _ := o.Get(arm)
	p := child(path, arm)
	ord := &Order{Arm: arm}
	switch arm {
	case "byTimestamp", "byValidFrom":
		dir, _ := raw.(string)
		if dir != "desc" && dir != "asc" {
			return nil, shape(p, "a direction is desc or asc")
		}
		ord.Desc = dir == "desc"
	case "byAuthorRank":
		items, ok := raw.([]any)
		if !ok {
			return nil, shape(p, "byAuthorRank takes an array of authors")
		}
		for i, it := range items {
			s, err := asString(it, childIndex(p, i), "an author")
			if err != nil {
				return nil, err
			}
			ord.Rank = append(ord.Rank, s)
		}
	case "byPred":
		bo, err := asObject(raw, p, "byPred")
		if err != nil {
			return nil, err
		}
		if err := closed(bo, p, "pred", "then"); err != nil {
			return nil, err
		}
		pv, err := required(bo, p, "pred")
		if err != nil {
			return nil, err
		}
		// A policy predicate is closed: no inView (SPEC-2 §3.1).
		if ord.Pred, err = parsePred(pv, child(p, "pred"), predSite{noInView: true}); err != nil {
			return nil, err
		}
		tv, err := required(bo, p, "then")
		if err != nil {
			return nil, err
		}
		if ord.Then, err = parseOrder(tv, child(p, "then")); err != nil {
			return nil, err
		}
	case "chain":
		items, ok := raw.([]any)
		if !ok || len(items) == 0 {
			return nil, shape(p, "chain takes a non-empty array of orders")
		}
		for i, it := range items {
			sub, err := parseOrder(it, childIndex(p, i))
			if err != nil {
				return nil, err
			}
			ord.Chain = append(ord.Chain, sub)
		}
	}
	return ord, nil
}

// ParseReading parses a reading: a resolution schema with a name and an alg (vector files'
// "readings" key; GUESSES.md, G46).
func ParseReading(v any, path string) (string, *Schema, error) {
	s, err := parseSchema(v, path, "name", "alg")
	if err != nil {
		return "", nil, err
	}
	o := v.(*jsonstrict.Object)
	nv, err := required(o, path, "name")
	if err != nil {
		return "", nil, err
	}
	name, err := asString(nv, child(path, "name"), "name")
	return name, s, err
}
