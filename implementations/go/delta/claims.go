// Package delta holds the delta of SPEC-1: its claims, their validation at the boundary, the
// canonical CBOR encoding, the content address, and the JSON debug profile.
package delta

import (
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"unicode/utf8"

	"github.com/bombadil-labs/rhizomatic/implementations/go/blake3"
	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
)

// Kind names the kind of a pointer target.
type Kind int

// The target kinds. A primitive is a string, a number or a boolean (SPEC-1 §2).
const (
	KindString Kind = iota
	KindNumber
	KindBool
	KindEntity
	KindDelta
	KindBytes
)

// Target is a pointer target. Only the fields of its Kind are meaningful.
type Target struct {
	Kind       Kind
	Str        string  // KindString
	Num        float64 // KindNumber
	Bool       bool    // KindBool
	ID         string  // KindEntity
	Delta      string  // KindDelta: the hex id of another delta
	Context    string  // KindEntity, KindDelta
	HasContext bool    // KindEntity, KindDelta
	Mime       string  // KindBytes
	Value      []byte  // KindBytes
}

// Pointer is a role and a target.
type Pointer struct {
	Role   string
	Target Target
}

// Claims are the hashed part of a delta (SPEC-1 §2).
type Claims struct {
	Timestamp     float64
	ValidFrom     float64
	ValidUntil    float64
	HasValidUntil bool
	Author        string
	Pointers      []Pointer
}

// Delta is claims with their id, and an optional signature (lowercase hex, or "").
type Delta struct {
	ID     string
	Claims Claims
	Sig    string
}

// Str makes a string primitive target.
func Str(s string) Target { return Target{Kind: KindString, Str: s} }

// Num makes a number primitive target. The parameter type is float64, so a Go integer value
// cannot enter without an explicit conversion (ERRATA D14; GUESSES.md, G6).
func Num(f float64) Target { return Target{Kind: KindNumber, Num: f} }

// Bool makes a boolean primitive target.
func Bool(b bool) Target { return Target{Kind: KindBool, Bool: b} }

// Entity makes an entity reference without a context.
func Entity(id string) Target { return Target{Kind: KindEntity, ID: id} }

// EntityIn makes an entity reference with a context.
func EntityIn(id, context string) Target {
	return Target{Kind: KindEntity, ID: id, Context: context, HasContext: true}
}

// Ref makes a delta reference without a context.
func Ref(id string) Target { return Target{Kind: KindDelta, Delta: id} }

// RefIn makes a delta reference with a context.
func RefIn(id, context string) Target {
	return Target{Kind: KindDelta, Delta: id, Context: context, HasContext: true}
}

// BytesOf makes a bytes target.
func BytesOf(mime string, value []byte) Target {
	return Target{Kind: KindBytes, Mime: mime, Value: value}
}

// IsPrimitive reports whether the target is a string, a number or a boolean.
func (t Target) IsPrimitive() bool { return t.Kind <= KindBool }

func checkText(field, s string, nonEmpty bool) error {
	if nonEmpty && s == "" {
		return fmt.Errorf("delta: %s must be non-empty", field)
	}
	// A Go string can hold any bytes. Every text field must be valid UTF-8 (GUESSES.md, G11).
	if !utf8.ValidString(s) {
		return fmt.Errorf("delta: %s is not valid UTF-8", field)
	}
	return nil
}

func checkNumber(field string, f float64) error {
	if math.IsNaN(f) || math.IsInf(f, 0) {
		return fmt.Errorf("delta: %s must be a finite number", field)
	}
	return nil
}

// Validate checks every rule of SPEC-1 §2.1 that the Go types do not already enforce.
func (c Claims) Validate() error {
	if err := checkText("author", c.Author, true); err != nil {
		return err
	}
	if err := checkNumber("timestamp", c.Timestamp); err != nil {
		return err
	}
	if err := checkNumber("validFrom", c.ValidFrom); err != nil {
		return err
	}
	if c.HasValidUntil {
		if err := checkNumber("validUntil", c.ValidUntil); err != nil {
			return err
		}
		if !(c.ValidUntil > c.ValidFrom) {
			return errors.New("delta: validUntil must be greater than validFrom")
		}
	}
	if len(c.Pointers) == 0 {
		return errors.New("delta: a delta must contain at least one pointer")
	}
	for _, p := range c.Pointers {
		if err := checkText("role", p.Role, true); err != nil {
			return err
		}
		if err := p.Target.validate(); err != nil {
			return err
		}
	}
	return nil
}

func (t Target) validate() error {
	switch t.Kind {
	case KindString:
		return checkText("a string primitive", t.Str, false)
	case KindNumber:
		return checkNumber("a number primitive", t.Num)
	case KindBool:
		return nil
	case KindEntity, KindDelta:
		// An entity id and a delta reference may be empty (GUESSES.md, G7 and G8).
		if t.Kind == KindEntity {
			if err := checkText("an entity id", t.ID, false); err != nil {
				return err
			}
		} else if err := checkText("a delta reference", t.Delta, false); err != nil {
			return err
		}
		if t.HasContext {
			return checkText("context", t.Context, true)
		}
		return nil
	case KindBytes:
		return checkText("mime", t.Mime, true)
	}
	return fmt.Errorf("delta: unknown target kind %d", t.Kind)
}

// normalizeZero replaces -0.0 with +0.0 (SPEC-1 §4.1; GUESSES.md, G10).
func normalizeZero(f float64) float64 {
	if f == 0 {
		return 0
	}
	return f
}

// Normalized returns the claims with every -0.0 replaced by +0.0.
func (c Claims) Normalized() Claims {
	out := c
	out.Timestamp = normalizeZero(c.Timestamp)
	out.ValidFrom = normalizeZero(c.ValidFrom)
	out.ValidUntil = normalizeZero(c.ValidUntil)
	out.Pointers = make([]Pointer, len(c.Pointers))
	for i, p := range c.Pointers {
		if p.Target.Kind == KindNumber {
			p.Target.Num = normalizeZero(p.Target.Num)
		}
		out.Pointers[i] = p
	}
	return out
}

// TargetValue returns the CBOR value of a target (SPEC-1 §4.1, the table of target kinds).
func (t Target) TargetValue() cbor.Value {
	switch t.Kind {
	case KindString:
		return cbor.Text(t.Str)
	case KindNumber:
		return cbor.Float(t.Num)
	case KindBool:
		return cbor.Bool(t.Bool)
	case KindEntity, KindDelta:
		key, val := "id", t.ID
		if t.Kind == KindDelta {
			key, val = "delta", t.Delta
		}
		entries := []cbor.Entry{{Key: key, Value: cbor.Text(val)}}
		if t.HasContext {
			entries = append(entries, cbor.Entry{Key: "context", Value: cbor.Text(t.Context)})
		}
		return cbor.Map(entries...)
	default:
		return cbor.Map(cbor.Entry{Key: "mime", Value: cbor.Text(t.Mime)},
			cbor.Entry{Key: "value", Value: cbor.Bytes(t.Value)})
	}
}

// Value returns the CBOR value of the claims map.
func (c Claims) Value() cbor.Value {
	ptrs := make([]cbor.Value, len(c.Pointers))
	for i, p := range c.Pointers {
		ptrs[i] = cbor.Map(cbor.Entry{Key: "role", Value: cbor.Text(p.Role)},
			cbor.Entry{Key: "target", Value: p.Target.TargetValue()})
	}
	entries := []cbor.Entry{
		{Key: "author", Value: cbor.Text(c.Author)},
		{Key: "pointers", Value: cbor.Array(ptrs...)},
		{Key: "timestamp", Value: cbor.Float(c.Timestamp)},
		{Key: "validFrom", Value: cbor.Float(c.ValidFrom)},
	}
	if c.HasValidUntil {
		entries = append(entries, cbor.Entry{Key: "validUntil", Value: cbor.Float(c.ValidUntil)})
	}
	return cbor.Map(entries...)
}

// Canonical validates the claims and returns their canonical CBOR bytes.
func (c Claims) Canonical() ([]byte, error) {
	if err := c.Validate(); err != nil {
		return nil, err
	}
	return cbor.Encode(c.Value())
}

// ContentAddress returns the multihash of b: 0x1e, 0x20, then BLAKE3-256 of b (SPEC-1 §4.1).
func ContentAddress(b []byte) []byte {
	sum := blake3.Sum256(b)
	return append([]byte{0x1e, 0x20}, sum[:]...)
}

// ContentAddressHex returns the content address of b as lowercase hex.
func ContentAddressHex(b []byte) string { return hex.EncodeToString(ContentAddress(b)) }

// New validates the claims and returns the delta with its id. It replaces -0.0 with +0.0.
func New(c Claims) (Delta, error) {
	c = c.Normalized()
	b, err := c.Canonical()
	if err != nil {
		return Delta{}, err
	}
	return Delta{ID: ContentAddressHex(b), Claims: c}, nil
}

// FromValue reads claims from a decoded CBOR value, with the same closed profile as the JSON
// reader. The caller computes the id from the canonical bytes.
func FromValue(v cbor.Value) (Claims, error) {
	if v.Kind != cbor.KindMap {
		return Claims{}, errors.New("delta: claims must be a map")
	}
	var c Claims
	seen := map[string]bool{}
	for _, e := range v.Map {
		seen[e.Key] = true
		switch e.Key {
		case "author":
			if e.Value.Kind != cbor.KindText {
				return Claims{}, errors.New("delta: author must be a string")
			}
			c.Author = e.Value.Text
		case "timestamp", "validFrom", "validUntil":
			if e.Value.Kind != cbor.KindFloat {
				return Claims{}, fmt.Errorf("delta: %s must be a number", e.Key)
			}
			switch e.Key {
			case "timestamp":
				c.Timestamp = e.Value.Float
			case "validFrom":
				c.ValidFrom = e.Value.Float
			default:
				c.ValidUntil, c.HasValidUntil = e.Value.Float, true
			}
		case "pointers":
			if e.Value.Kind != cbor.KindArray {
				return Claims{}, errors.New("delta: pointers must be an array")
			}
			for _, pv := range e.Value.Array {
				p, err := pointerFromValue(pv)
				if err != nil {
					return Claims{}, err
				}
				c.Pointers = append(c.Pointers, p)
			}
		default:
			return Claims{}, fmt.Errorf("delta: unknown claims key %q", e.Key)
		}
	}
	for _, k := range []string{"author", "pointers", "timestamp", "validFrom"} {
		if !seen[k] {
			return Claims{}, fmt.Errorf("delta: claims lack %s", k)
		}
	}
	return c, c.Validate()
}

func pointerFromValue(v cbor.Value) (Pointer, error) {
	if v.Kind != cbor.KindMap || len(v.Map) != 2 {
		return Pointer{}, errors.New("delta: a pointer must be the map {role, target}")
	}
	role, okR := v.Get("role")
	target, okT := v.Get("target")
	if !okR || !okT || role.Kind != cbor.KindText {
		return Pointer{}, errors.New("delta: a pointer must be the map {role, target}")
	}
	t, err := targetFromValue(target)
	if err != nil {
		return Pointer{}, err
	}
	return Pointer{Role: role.Text, Target: t}, nil
}

func targetFromValue(v cbor.Value) (Target, error) {
	switch v.Kind {
	case cbor.KindText:
		return Str(v.Text), nil
	case cbor.KindFloat:
		return Num(v.Float), nil
	case cbor.KindBool:
		return Bool(v.Bool), nil
	case cbor.KindMap:
	default:
		return Target{}, errors.New("delta: a target must be a primitive or a map")
	}
	text := func(key string) (string, bool, error) {
		x, ok := v.Get(key)
		if !ok {
			return "", false, nil
		}
		if x.Kind != cbor.KindText {
			return "", true, fmt.Errorf("delta: target %s must be a string", key)
		}
		return x.Text, true, nil
	}
	keys := map[string]bool{}
	for _, e := range v.Map {
		keys[e.Key] = true
	}
	only := func(allowed ...string) error {
		n := 0
		for _, a := range allowed {
			if keys[a] {
				n++
			}
		}
		if n != len(keys) {
			return errors.New("delta: a target map has a key outside its kind")
		}
		return nil
	}
	switch {
	case keys["id"] && !keys["delta"] && !keys["mime"]:
		if err := only("id", "context"); err != nil {
			return Target{}, err
		}
		id, _, err := text("id")
		if err != nil {
			return Target{}, err
		}
		ctx, has, err := text("context")
		if err != nil {
			return Target{}, err
		}
		return Target{Kind: KindEntity, ID: id, Context: ctx, HasContext: has}, nil
	case keys["delta"] && !keys["id"] && !keys["mime"]:
		if err := only("delta", "context"); err != nil {
			return Target{}, err
		}
		d, _, err := text("delta")
		if err != nil {
			return Target{}, err
		}
		ctx, has, err := text("context")
		if err != nil {
			return Target{}, err
		}
		return Target{Kind: KindDelta, Delta: d, Context: ctx, HasContext: has}, nil
	case keys["mime"] && !keys["id"] && !keys["delta"]:
		if err := only("mime", "value"); err != nil {
			return Target{}, err
		}
		mime, _, err := text("mime")
		if err != nil {
			return Target{}, err
		}
		val, ok := v.Get("value")
		if !ok || val.Kind != cbor.KindBytes {
			return Target{}, errors.New("delta: a bytes target needs a byte string value")
		}
		return BytesOf(mime, val.Bytes), nil
	}
	return Target{}, errors.New("delta: a target map must have exactly one of id, delta and mime")
}
