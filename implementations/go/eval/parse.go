// Package eval is the L1 evaluator: the term and predicate grammar of SPEC-2 §9, evaluation
// over a delta set (SPEC-2 §4, §5), and the canonical result encodings.
package eval

import (
	"fmt"
	"sort"
	"strings"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

// The stable parse failure kinds of SPEC-2 §8.
const (
	KindUnknownOp    = "unknown-op"
	KindUnknownKey   = "unknown-key"
	KindInvalidShape = "invalid-shape"
)

// ParseError is a machine-readable parse failure: a stable kind and an RFC 6901 JSON Pointer.
type ParseError struct {
	Kind string
	Path string
	Msg  string
}

func (e *ParseError) Error() string {
	return fmt.Sprintf("eval: %s at %q: %s", e.Kind, e.Path, e.Msg)
}

func shape(path, format string, args ...any) *ParseError {
	return &ParseError{Kind: KindInvalidShape, Path: path, Msg: fmt.Sprintf(format, args...)}
}

// child returns the JSON Pointer of a key under path (RFC 6901: "~" is "~0", "/" is "~1").
func child(path, key string) string {
	key = strings.ReplaceAll(key, "~", "~0")
	key = strings.ReplaceAll(key, "/", "~1")
	return path + "/" + key
}

func childIndex(path string, i int) string { return fmt.Sprintf("%s/%d", path, i) }

// closed refuses any key of o outside the allowed set (SPEC-2 §8, rule 2). The caller gives
// the key set, so no node can be left open by mistake.
func closed(o *jsonstrict.Object, path string, allowed ...string) error {
	for _, k := range o.Keys {
		ok := false
		for _, a := range allowed {
			ok = ok || a == k
		}
		if !ok {
			return &ParseError{Kind: KindUnknownKey, Path: child(path, k), Msg: fmt.Sprintf("unknown key %q", k)}
		}
	}
	return nil
}

// oneArm returns the single arm of a one-of node. An unknown key is unknown-key; two known arms
// are ambiguous (SPEC-2 §8, rule 3).
func oneArm(o *jsonstrict.Object, path string, arms ...string) (string, error) {
	if err := closed(o, path, arms...); err != nil {
		return "", err
	}
	if o.Len() != 1 {
		return "", shape(path, "a one-of node needs exactly one of %v", arms)
	}
	return o.Keys[0], nil
}

func asObject(v any, path, what string) (*jsonstrict.Object, error) {
	o, ok := v.(*jsonstrict.Object)
	if !ok {
		return nil, shape(path, "%s must be an object", what)
	}
	return o, nil
}

func asString(v any, path, what string) (string, error) {
	s, ok := v.(string)
	if !ok {
		return "", shape(path, "%s must be a string", what)
	}
	return s, nil
}

func required(o *jsonstrict.Object, path, key string) (any, error) {
	v, ok := o.Get(key)
	if !ok {
		return nil, shape(path, "missing %q", key)
	}
	return v, nil
}

// primitive reads a JSON scalar as a primitive. It refuses null, arrays and objects.
func primitive(v any, path string) (delta.Target, error) {
	switch x := v.(type) {
	case string:
		return delta.Str(x), nil
	case float64:
		return delta.Num(x + 0), nil // x + 0 turns -0 into +0
	case bool:
		return delta.Bool(x), nil
	}
	return delta.Target{}, shape(path, "a primitive must be a string, a number or a boolean")
}

// StrMatch is exact, prefix or inSet over strings (SPEC-2 §3).
type StrMatch struct {
	Arm   string // "exact", "prefix", "inSet", "aliased"
	Value string
	Set   []string
	// aliased (SPEC-9 §4): Value is the name.
	Via    string
	HasVia bool
	Trust  *Pred
}

func parseStrMatch(v any, path string, site predSite) (*StrMatch, error) {
	o, err := asObject(v, path, "a StrMatch")
	if err != nil {
		return nil, err
	}
	arms := []string{"exact", "prefix", "inSet", "aliased"}
	if site.noAliased {
		arms = arms[:3] // no aliased inside an aliased trust predicate (SPEC-9 §4.1)
	}
	arm, err := oneArm(o, path, arms...)
	if err != nil {
		return nil, err
	}
	raw, _ := o.Get(arm)
	p := child(path, arm)
	m := &StrMatch{Arm: arm}
	if arm == "aliased" {
		ao, err := asObject(raw, p, "aliased")
		if err != nil {
			return nil, err
		}
		if err := closed(ao, p, "name", "via", "trust"); err != nil {
			return nil, err
		}
		nv, err := required(ao, p, "name")
		if err != nil {
			return nil, err
		}
		if m.Value, err = asString(nv, child(p, "name"), "name"); err != nil {
			return nil, err
		}
		if vv, ok := ao.Get("via"); ok {
			if m.Via, err = asString(vv, child(p, "via"), "via"); err != nil {
				return nil, err
			}
			m.HasVia = true
		}
		if tv, ok := ao.Get("trust"); ok {
			// The trust predicate is closed: no inView, no hole, no nested aliased.
			if m.Trust, err = parsePred(tv, child(p, "trust"), predSite{noInView: true, noHoles: true, noAliased: true}); err != nil {
				return nil, err
			}
		}
		return m, nil
	}
	if arm == "inSet" {
		items, ok := raw.([]any)
		if !ok {
			return nil, shape(p, "inSet takes an array of strings")
		}
		for i, it := range items {
			s, err := asString(it, childIndex(p, i), "an inSet member")
			if err != nil {
				return nil, err
			}
			m.Set = append(m.Set, s)
		}
		return m, nil
	}
	if m.Value, err = asString(raw, p, arm); err != nil {
		return nil, err
	}
	return m, nil
}

// Matches applies the StrMatch to s. Strings compare byte for byte (ERRATA D16).
func (m *StrMatch) Matches(s string) bool {
	switch m.Arm {
	case "exact":
		return s == m.Value
	case "prefix":
		return strings.HasPrefix(s, m.Value)
	}
	for _, x := range m.Set {
		if x == s {
			return true
		}
	}
	return false
}

// Const is a predicate constant: a primitive, a hole, or a set of primitives.
type Const struct {
	IsHole bool   // a hole; its name may be empty (GUESSES.md, G65)
	Hole   string // the hole name
	Prim   delta.Target
	Set    []delta.Target
	IsSet  bool
}

func parseHole(o *jsonstrict.Object, path string) (string, error) {
	if err := closed(o, path, "hole"); err != nil {
		return "", err
	}
	raw, ok := o.Get("hole")
	if !ok {
		return "", shape(path, "a hole needs a name")
	}
	return asString(raw, child(path, "hole"), "a hole name")
}

func parseConst(v any, path string, set bool, site predSite) (Const, error) {
	if o, ok := v.(*jsonstrict.Object); ok {
		if site.noHoles {
			return Const{}, shape(path, "no hole is allowed here")
		}
		name, err := parseHole(o, path)
		return Const{IsHole: true, Hole: name}, err
	}
	if items, ok := v.([]any); ok {
		if !set {
			return Const{}, shape(path, "an array constant needs cmp inSet")
		}
		c := Const{IsSet: true}
		for i, it := range items {
			p, err := primitive(it, childIndex(path, i))
			if err != nil {
				return Const{}, err
			}
			c.Set = append(c.Set, p)
		}
		return c, nil
	}
	if set {
		return Const{}, shape(path, "cmp inSet needs an array constant")
	}
	p, err := primitive(v, path)
	return Const{Prim: p}, err
}

var cmps = map[string]bool{"eq": true, "neq": true, "lt": true, "lte": true, "gt": true, "gte": true, "prefix": true, "inSet": true}

// Pred is a predicate term (SPEC-2 §3, §9).
type Pred struct {
	Arm     string // "true", "false", "match", "hasPointer", "and", "or", "not", "inView"
	Field   string // match, inView
	Cmp     string // match
	Const   Const  // match
	PPred   *PPred
	Args    []*Pred // and, or (two), not (one)
	View    *Term   // inView
	XField  string  // inView extract: "author" or "id", or ""
	XRole   string  // inView extract role
	XIsRole bool
	// actsFor (SPEC-14 §5): the principal root and the scope policy.
	ActsRoot  string
	ActsKind  string
	ActsScope string
}

// PPred is a pointer predicate: every given field holds on the same pointer.
type PPred struct {
	Role               *StrMatch
	TargetEntity       *string
	TargetEntityRoot   bool
	TargetEntityIsHole bool // a hole; its name may be empty (G65)
	TargetEntityHole   string
	TargetDelta        *string
	Context            *StrMatch
	TargetIsPrimitive  *bool
	TargetValue        *ValMatch
}

// ValMatch compares a primitive target (SPEC-2 §3).
type ValMatch struct {
	Arm       string // "vcmp", "between", "inSet"
	Cmp       string
	Value     Const
	Low, High delta.Target
	Set       []delta.Target
}

// ParsePred parses a predicate of the JSON profile. The context says where it sits.
func ParsePred(v any) (*Pred, error) { return parsePred(v, "", predSite{}) }

type predSite struct {
	noInView  bool // inside an inView sub-term, or a policy predicate
	noHoles   bool // inside an aliased trust predicate
	noAliased bool // inside an aliased trust predicate
}

func parsePred(v any, path string, site predSite) (*Pred, error) {
	if s, ok := v.(string); ok {
		if s == "true" || s == "false" {
			return &Pred{Arm: s}, nil
		}
		return nil, shape(path, "unknown predicate %q", s)
	}
	o, err := asObject(v, path, "a predicate")
	if err != nil {
		return nil, err
	}
	arm, err := oneArm(o, path, "match", "hasPointer", "and", "or", "not", "inView", "actsFor")
	if err != nil {
		return nil, err
	}
	raw, _ := o.Get(arm)
	p := child(path, arm)
	switch arm {
	case "actsFor":
		return parseActsFor(raw, p)
	case "match":
		m, err := asObject(raw, p, "match")
		if err != nil {
			return nil, err
		}
		if err := closed(m, p, "field", "cmp", "const"); err != nil {
			return nil, err
		}
		fv, err := required(m, p, "field")
		if err != nil {
			return nil, err
		}
		field, err := asString(fv, child(p, "field"), "field")
		if err != nil {
			return nil, err
		}
		if field != "author" && field != "timestamp" && field != "id" {
			return nil, shape(child(p, "field"), "unknown field %q", field)
		}
		cv, err := required(m, p, "cmp")
		if err != nil {
			return nil, err
		}
		cmp, err := asString(cv, child(p, "cmp"), "cmp")
		if err != nil {
			return nil, err
		}
		if !cmps[cmp] {
			return nil, shape(child(p, "cmp"), "unknown cmp %q", cmp)
		}
		kv, err := required(m, p, "const")
		if err != nil {
			return nil, err
		}
		c, err := parseConst(kv, child(p, "const"), cmp == "inSet", site)
		if err != nil {
			return nil, err
		}
		if cmp == "prefix" && !c.IsHole && c.Prim.Kind != delta.KindString {
			return nil, shape(child(p, "const"), "prefix needs a string")
		}
		return &Pred{Arm: arm, Field: field, Cmp: cmp, Const: c}, nil
	case "hasPointer":
		pp, err := parsePPred(raw, p, site)
		if err != nil {
			return nil, err
		}
		return &Pred{Arm: arm, PPred: pp}, nil
	case "and", "or":
		items, ok := raw.([]any)
		if !ok || len(items) != 2 {
			return nil, shape(p, "%s takes exactly two predicates", arm)
		}
		out := &Pred{Arm: arm}
		for i, it := range items {
			sub, err := parsePred(it, childIndex(p, i), site)
			if err != nil {
				return nil, err
			}
			out.Args = append(out.Args, sub)
		}
		return out, nil
	case "not":
		sub, err := parsePred(raw, p, site)
		if err != nil {
			return nil, err
		}
		return &Pred{Arm: arm, Args: []*Pred{sub}}, nil
	}
	// inView (SPEC-2 §3.1).
	if site.noInView {
		return nil, shape(p, "inView is not allowed here")
	}
	iv, err := asObject(raw, p, "inView")
	if err != nil {
		return nil, err
	}
	if err := closed(iv, p, "term", "field", "extract"); err != nil {
		return nil, err
	}
	tv, err := required(iv, p, "term")
	if err != nil {
		return nil, err
	}
	sub, err := parseTerm(tv, child(p, "term"), termSite{noInView: true})
	if err != nil {
		return nil, err
	}
	switch sub.Op {
	case "input", "select", "union", "mask":
	default:
		return nil, shape(child(p, "term"), "an inView term must be input, select, union or mask")
	}
	fv, err := required(iv, p, "field")
	if err != nil {
		return nil, err
	}
	field, err := asString(fv, child(p, "field"), "field")
	if err != nil {
		return nil, err
	}
	if field != "author" && field != "id" {
		return nil, shape(child(p, "field"), "inView field must be author or id")
	}
	xv, err := required(iv, p, "extract")
	if err != nil {
		return nil, err
	}
	xp := child(p, "extract")
	xo, err := asObject(xv, xp, "extract")
	if err != nil {
		return nil, err
	}
	xarm, err := oneArm(xo, xp, "field", "role")
	if err != nil {
		return nil, err
	}
	xraw, _ := xo.Get(xarm)
	xs, err := asString(xraw, child(xp, xarm), xarm)
	if err != nil {
		return nil, err
	}
	out := &Pred{Arm: arm, Field: field, View: sub}
	if xarm == "field" {
		if xs != "author" && xs != "id" {
			return nil, shape(child(xp, xarm), "extract field must be author or id")
		}
		out.XField = xs
	} else {
		out.XRole, out.XIsRole = xs, true
	}
	return out, nil
}

func parsePPred(v any, path string, site predSite) (*PPred, error) {
	o, err := asObject(v, path, "hasPointer")
	if err != nil {
		return nil, err
	}
	if err := closed(o, path, "role", "targetEntity", "targetDelta", "context", "targetIsPrimitive", "targetValue"); err != nil {
		return nil, err
	}
	if o.Len() == 0 {
		return nil, shape(path, "an empty hasPointer")
	}
	pp := &PPred{}
	for _, k := range o.Keys {
		raw, _ := o.Get(k)
		p := child(path, k)
		switch k {
		case "role", "context":
			m, err := parseStrMatch(raw, p, site)
			if err != nil {
				return nil, err
			}
			if k == "role" {
				pp.Role = m
			} else {
				pp.Context = m
			}
		case "targetEntity":
			if s, ok := raw.(string); ok {
				pp.TargetEntity = &s
				continue
			}
			eo, err := asObject(raw, p, "targetEntity")
			if err != nil {
				return nil, err
			}
			if eo.Has("var") {
				if err := closed(eo, p, "var"); err != nil {
					return nil, err
				}
				vv, _ := eo.Get("var")
				if vv != "root" {
					return nil, shape(child(p, "var"), "the only variable is root")
				}
				pp.TargetEntityRoot = true
				continue
			}
			if site.noHoles {
				return nil, shape(p, "no hole is allowed here")
			}
			name, err := parseHole(eo, p)
			if err != nil {
				return nil, err
			}
			pp.TargetEntityIsHole, pp.TargetEntityHole = true, name
		case "targetDelta":
			s, err := asString(raw, p, "targetDelta")
			if err != nil {
				return nil, err
			}
			pp.TargetDelta = &s
		case "targetIsPrimitive":
			b, ok := raw.(bool)
			if !ok {
				return nil, shape(p, "targetIsPrimitive must be a boolean")
			}
			pp.TargetIsPrimitive = &b
		case "targetValue":
			vm, err := parseValMatch(raw, p, site)
			if err != nil {
				return nil, err
			}
			pp.TargetValue = vm
		}
	}
	return pp, nil
}

func parseValMatch(v any, path string, site predSite) (*ValMatch, error) {
	o, err := asObject(v, path, "a ValMatch")
	if err != nil {
		return nil, err
	}
	arm, err := oneArm(o, path, "vcmp", "between", "inSet")
	if err != nil {
		return nil, err
	}
	raw, _ := o.Get(arm)
	p := child(path, arm)
	vm := &ValMatch{Arm: arm}
	switch arm {
	case "vcmp":
		vo, err := asObject(raw, p, "vcmp")
		if err != nil {
			return nil, err
		}
		if err := closed(vo, p, "cmp", "value"); err != nil {
			return nil, err
		}
		cv, err := required(vo, p, "cmp")
		if err != nil {
			return nil, err
		}
		cmp, err := asString(cv, child(p, "cmp"), "cmp")
		if err != nil {
			return nil, err
		}
		// vcmp compares one primitive, so inSet has no place here (GUESSES.md, G37).
		if !cmps[cmp] || cmp == "inSet" {
			return nil, shape(child(p, "cmp"), "cmp %q is not a vcmp comparison", cmp)
		}
		val, err := required(vo, p, "value")
		if err != nil {
			return nil, err
		}
		c, err := parseConst(val, child(p, "value"), false, site)
		if err != nil {
			return nil, err
		}
		if cmp == "prefix" && !c.IsHole && c.Prim.Kind != delta.KindString {
			return nil, shape(child(p, "value"), "prefix needs a string")
		}
		vm.Cmp, vm.Value = cmp, c
	case "between":
		items, ok := raw.([]any)
		if !ok || len(items) != 2 {
			return nil, shape(p, "between takes two primitives")
		}
		if vm.Low, err = primitive(items[0], childIndex(p, 0)); err != nil {
			return nil, err
		}
		if vm.High, err = primitive(items[1], childIndex(p, 1)); err != nil {
			return nil, err
		}
	case "inSet":
		items, ok := raw.([]any)
		if !ok {
			return nil, shape(p, "inSet takes an array")
		}
		for i, it := range items {
			x, err := primitive(it, childIndex(p, i))
			if err != nil {
				return nil, err
			}
			vm.Set = append(vm.Set, x)
		}
	}
	return vm, nil
}

// Term is a term of the JSON profile (SPEC-2 §9).
type Term struct {
	Op          string // input, select, union, intersect, mask, group, prune
	Pred        *Pred
	In          *Term
	Left, Right *Term
	Policy      string // drop, annotate, trust
	Trust       *Pred
	Key         string // byTargetContext, byRole
	KeepAll     bool
	Keep        *StrMatch
	Schema      SchemaRef // fix
	Entity      string    // fix
	Bindings    map[string]delta.Target
	HasBindings bool
	Role        *StrMatch // expand
	Reading     SchemaRef // expand
	HasReading  bool      // expand: false for a legacy body
	Resolve     *Schema   // resolve
}

// SchemaRef is a schema name, or a pinned term hash (SPEC-2 §9, SPEC-3 §6).
type SchemaRef struct {
	Name   string
	Pinned string
}

func parseSchemaRef(v any, path string) (SchemaRef, error) {
	if s, ok := v.(string); ok {
		return SchemaRef{Name: s}, nil
	}
	o, err := asObject(v, path, "a SchemaRef")
	if err != nil {
		return SchemaRef{}, err
	}
	if _, err := oneArm(o, path, "pinned"); err != nil {
		return SchemaRef{}, err
	}
	raw, _ := o.Get("pinned")
	h, err := asString(raw, child(path, "pinned"), "pinned")
	return SchemaRef{Pinned: h}, err
}

type termSite struct {
	noInView bool
}

// ParseTerm parses a term of the JSON profile. It fails closed on every unknown tag and key.
func ParseTerm(v any) (*Term, error) { return parseTerm(v, "", termSite{}) }

var termKeys = map[string][]string{
	"select":    {"op", "pred", "in"},
	"union":     {"op", "left", "right"},
	"intersect": {"op", "left", "right"},
	"mask":      {"op", "policy", "in"},
	"group":     {"op", "key", "in"},
	"prune":     {"op", "keep", "in"},
	"fix":       {"op", "schema", "entity", "bindings"},
	"expand":    {"op", "role", "schema", "reading", "in"},
	"resolve":   {"op", "schema", "in"},
}

func parseTerm(v any, path string, site termSite) (*Term, error) {
	if s, ok := v.(string); ok {
		if s == "input" {
			return &Term{Op: "input"}, nil
		}
		return nil, shape(path, "the only bare term is \"input\"")
	}
	o, err := asObject(v, path, "a term")
	if err != nil {
		return nil, err
	}
	opv, ok := o.Get("op")
	op, isStr := opv.(string)
	if !ok || !isStr {
		return nil, &ParseError{Kind: KindUnknownOp, Path: child(path, "op"), Msg: "a term needs an op"}
	}
	keys, known := termKeys[op]
	if !known {
		msg := fmt.Sprintf("unknown operator %q: this term may come from a newer witness", op)
		if op == "difference" {
			msg = "the operator difference is removed: use select with not (ERRATA-2 E24)"
		}
		return nil, &ParseError{Kind: KindUnknownOp, Path: child(path, "op"), Msg: msg}
	}
	if err := closed(o, path, keys...); err != nil {
		return nil, err
	}
	t := &Term{Op: op}
	sub := func(key string) (*Term, error) {
		raw, err := required(o, path, key)
		if err != nil {
			return nil, err
		}
		return parseTerm(raw, child(path, key), site)
	}
	switch op {
	case "select":
		raw, err := required(o, path, "pred")
		if err != nil {
			return nil, err
		}
		if t.Pred, err = parsePred(raw, child(path, "pred"), predSite{noInView: site.noInView}); err != nil {
			return nil, err
		}
		t.In, err = sub("in")
		return t, err
	case "union", "intersect":
		if t.Left, err = sub("left"); err != nil {
			return nil, err
		}
		t.Right, err = sub("right")
		return t, err
	case "mask":
		raw, err := required(o, path, "policy")
		if err != nil {
			return nil, err
		}
		pp := child(path, "policy")
		switch x := raw.(type) {
		case string:
			if x != "drop" && x != "annotate" {
				return nil, shape(pp, "unknown mask policy %q", x)
			}
			t.Policy = x
		case *jsonstrict.Object:
			if err := closed(x, pp, "trust"); err != nil {
				return nil, err
			}
			tv, err := required(x, pp, "trust")
			if err != nil {
				return nil, err
			}
			if t.Trust, err = parsePred(tv, child(pp, "trust"), predSite{noInView: site.noInView}); err != nil {
				return nil, err
			}
			t.Policy = "trust"
		default:
			return nil, shape(pp, "a mask policy is drop, annotate or {trust}")
		}
		t.In, err = sub("in")
		return t, err
	case "group":
		raw, err := required(o, path, "key")
		if err != nil {
			return nil, err
		}
		kp := child(path, "key")
		if ko, ok := raw.(*jsonstrict.Object); ok {
			// The removed constant key is named first, whatever else is present (ERRATA-2 E25).
			if ko.Has("const") {
				return nil, &ParseError{Kind: KindUnknownKey, Path: child(kp, "const"),
					Msg: "the group key const is removed: use \"byTargetContext\" or \"byRole\""}
			}
			if err := closed(ko, kp); err != nil {
				return nil, err
			}
			return nil, shape(kp, "a group key is \"byTargetContext\" or \"byRole\"")
		}
		key, _ := raw.(string)
		if key != "byTargetContext" && key != "byRole" {
			return nil, shape(kp, "a group key is \"byTargetContext\" or \"byRole\"")
		}
		t.Key = key
		t.In, err = sub("in")
		return t, err
	case "prune":
		raw, err := required(o, path, "keep")
		if err != nil {
			return nil, err
		}
		if raw == "all" {
			t.KeepAll = true
		} else if t.Keep, err = parseStrMatch(raw, child(path, "keep"), predSite{}); err != nil {
			return nil, err
		}
		t.In, err = sub("in")
		return t, err
	case "expand":
		raw, err := required(o, path, "role")
		if err != nil {
			return nil, err
		}
		if t.Role, err = parseStrMatch(raw, child(path, "role"), predSite{}); err != nil {
			return nil, err
		}
		sv, err := required(o, path, "schema")
		if err != nil {
			return nil, err
		}
		if t.Schema, err = parseSchemaRef(sv, child(path, "schema")); err != nil {
			return nil, err
		}
		if rv, ok := o.Get("reading"); ok {
			if t.Reading, err = parseSchemaRef(rv, child(path, "reading")); err != nil {
				return nil, err
			}
			t.HasReading = true
		}
		t.In, err = sub("in")
		return t, err
	case "resolve":
		raw, err := required(o, path, "schema")
		if err != nil {
			return nil, err
		}
		if t.Resolve, err = parseSchema(raw, child(path, "schema")); err != nil {
			return nil, err
		}
		t.In, err = sub("in")
		return t, err
	case "fix":
		raw, err := required(o, path, "schema")
		if err != nil {
			return nil, err
		}
		if t.Schema, err = parseSchemaRef(raw, child(path, "schema")); err != nil {
			return nil, err
		}
		ev, err := required(o, path, "entity")
		if err != nil {
			return nil, err
		}
		if t.Entity, err = asString(ev, child(path, "entity"), "entity"); err != nil {
			return nil, err
		}
		if bv, ok := o.Get("bindings"); ok {
			// bindings is one of the two open nodes: its keys are hole names (SPEC-2 §8).
			bp := child(path, "bindings")
			bo, err := asObject(bv, bp, "bindings")
			if err != nil {
				return nil, err
			}
			t.Bindings, t.HasBindings = map[string]delta.Target{}, true
			for _, k := range bo.Keys {
				x, _ := bo.Get(k)
				if t.Bindings[k], err = primitive(x, child(bp, k)); err != nil {
					return nil, err
				}
			}
		}
		return t, nil
	}
	return nil, shape(path, "unhandled operator %q", op)
}

func sortedKeys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// parseActsFor reads the actsFor predicate of SPEC-14 §5. Its syntax lives with SPEC-2; its
// evaluation needs a principal resolver, which this witness does not have (GUESSES.md, G56).
func parseActsFor(v any, path string) (*Pred, error) {
	o, err := asObject(v, path, "actsFor")
	if err != nil {
		return nil, err
	}
	if err := closed(o, path, "root", "policy"); err != nil {
		return nil, err
	}
	rv, err := required(o, path, "root")
	if err != nil {
		return nil, err
	}
	root, err := asString(rv, child(path, "root"), "root")
	if err != nil {
		return nil, err
	}
	pv, err := required(o, path, "policy")
	if err != nil {
		return nil, err
	}
	pp := child(path, "policy")
	po, err := asObject(pv, pp, "policy")
	if err != nil {
		return nil, err
	}
	if err := closed(po, pp, "kind", "scope"); err != nil {
		return nil, err
	}
	kv, err := required(po, pp, "kind")
	if err != nil {
		return nil, err
	}
	kind, _ := kv.(string)
	if kind != "exact" && kind != "prefix" {
		return nil, shape(child(pp, "kind"), "an actsFor kind is exact or prefix")
	}
	sv, err := required(po, pp, "scope")
	if err != nil {
		return nil, err
	}
	scope, err := asString(sv, child(pp, "scope"), "scope")
	if err != nil {
		return nil, err
	}
	return &Pred{Arm: "actsFor", ActsRoot: root, ActsKind: kind, ActsScope: scope}, nil
}
