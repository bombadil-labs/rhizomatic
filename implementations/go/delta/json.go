package delta

import (
	"encoding/base64"
	"errors"
	"fmt"

	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

// ClaimsFromJSON reads claims from a parsed JSON value in the closed debug profile
// (SPEC-1 §4.2). It rejects and never repairs. The claims are validated and normalized.
func ClaimsFromJSON(v any) (Claims, error) {
	o, ok := v.(*jsonstrict.Object)
	if !ok {
		return Claims{}, errors.New("delta: claims must be an object")
	}
	for _, k := range o.Keys {
		switch k {
		case "timestamp", "validFrom", "validUntil", "author", "pointers":
		default:
			return Claims{}, fmt.Errorf("delta: unknown claims key %q", k)
		}
	}
	var c Claims
	var err error
	if c.Timestamp, err = jsonNumber(o, "timestamp"); err != nil {
		return Claims{}, err
	}
	if c.ValidFrom, err = jsonNumber(o, "validFrom"); err != nil {
		return Claims{}, err
	}
	if o.Has("validUntil") {
		if c.ValidUntil, err = jsonNumber(o, "validUntil"); err != nil {
			return Claims{}, err
		}
		c.HasValidUntil = true
	}
	a, _ := o.Get("author")
	author, ok := a.(string)
	if !ok {
		return Claims{}, errors.New("delta: author must be a string")
	}
	c.Author = author
	pv, _ := o.Get("pointers")
	ptrs, ok := pv.([]any)
	if !ok {
		return Claims{}, errors.New("delta: pointers must be an array")
	}
	for _, item := range ptrs {
		p, err := pointerFromJSON(item)
		if err != nil {
			return Claims{}, err
		}
		c.Pointers = append(c.Pointers, p)
	}
	c = c.Normalized()
	return c, c.Validate()
}

func jsonNumber(o *jsonstrict.Object, key string) (float64, error) {
	v, ok := o.Get(key)
	if !ok {
		return 0, fmt.Errorf("delta: %s is required", key)
	}
	f, ok := v.(float64)
	if !ok {
		return 0, fmt.Errorf("delta: %s must be a number", key)
	}
	return f, nil
}

func pointerFromJSON(v any) (Pointer, error) {
	o, ok := v.(*jsonstrict.Object)
	if !ok {
		return Pointer{}, errors.New("delta: a pointer must be an object")
	}
	if o.Len() != 2 || !o.Has("role") || !o.Has("target") {
		return Pointer{}, errors.New("delta: a pointer carries exactly role and target")
	}
	r, _ := o.Get("role")
	role, ok := r.(string)
	if !ok {
		return Pointer{}, errors.New("delta: role must be a string")
	}
	tv, _ := o.Get("target")
	t, err := TargetFromJSON(tv)
	if err != nil {
		return Pointer{}, err
	}
	return Pointer{Role: role, Target: t}, nil
}

// TargetFromJSON reads one pointer target of the JSON debug profile.
func TargetFromJSON(v any) (Target, error) {
	switch x := v.(type) {
	case string:
		return Str(x), nil
	case float64:
		return Num(normalizeZero(x)), nil
	case bool:
		return Bool(x), nil
	case nil:
		return Target{}, errors.New("delta: null is not a primitive")
	case []any:
		return Target{}, errors.New("delta: an array is not a target")
	case *jsonstrict.Object:
	default:
		// A Go int, int64 or any other host value is refused, never converted (ERRATA D14).
		return Target{}, fmt.Errorf("delta: a %T is not a target of the JSON profile", v)
	}
	o := v.(*jsonstrict.Object)
	n := 0
	for _, k := range []string{"id", "delta", "mime"} {
		if o.Has(k) {
			n++
		}
	}
	if n != 1 {
		return Target{}, errors.New("delta: a target object needs exactly one of id, delta and mime")
	}
	str := func(key string) (string, bool, error) {
		x, ok := o.Get(key)
		if !ok {
			return "", false, nil
		}
		s, ok := x.(string)
		if !ok {
			return "", true, fmt.Errorf("delta: target %s must be a string", key)
		}
		return s, true, nil
	}
	allowed := func(keys ...string) error {
		for _, k := range o.Keys {
			found := false
			for _, a := range keys {
				found = found || a == k
			}
			if !found {
				return fmt.Errorf("delta: target key %q is outside its kind", k)
			}
		}
		return nil
	}
	switch {
	case o.Has("mime"):
		if err := allowed("mime", "value"); err != nil {
			return Target{}, err
		}
		mime, _, err := str("mime")
		if err != nil {
			return Target{}, err
		}
		val, has, err := str("value")
		if err != nil {
			return Target{}, err
		}
		if !has {
			return Target{}, errors.New("delta: a bytes target requires a value")
		}
		b, err := DecodeB64U(val)
		if err != nil {
			return Target{}, err
		}
		return BytesOf(mime, b), nil
	default:
		key, kind := "id", KindEntity
		if o.Has("delta") {
			key, kind = "delta", KindDelta
		}
		if err := allowed(key, "context"); err != nil {
			return Target{}, err
		}
		id, _, err := str(key)
		if err != nil {
			return Target{}, err
		}
		ctx, has, err := str("context")
		if err != nil {
			return Target{}, err
		}
		t := Target{Kind: kind, Context: ctx, HasContext: has}
		if kind == KindEntity {
			t.ID = id
		} else {
			t.Delta = id
		}
		return t, nil
	}
}

// DecodeB64U decodes canonical unpadded base64url (SPEC-1 §4.2). Go's decoder skips '\r' and
// '\n' without a word, so the alphabet is checked here first (GUESSES.md, G30).
func DecodeB64U(s string) ([]byte, error) {
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !(c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-' || c == '_') {
			return nil, fmt.Errorf("delta: %q is outside the base64url alphabet", c)
		}
	}
	if len(s)%4 == 1 {
		return nil, errors.New("delta: a base64url length is never 1 mod 4")
	}
	// Strict refuses nonzero unused bits in the last character.
	b, err := base64.RawURLEncoding.Strict().DecodeString(s)
	if err != nil {
		return nil, fmt.Errorf("delta: base64url: %v", err)
	}
	return b, nil
}

// EncodeB64U encodes bytes as canonical unpadded base64url.
func EncodeB64U(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }
