package eval

import (
	"encoding/base64"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/jsonstrict"
)

// ViewJSON renders a canonical CBOR value (a View, an HView, or a DSet result) in its JSON
// form: a byte string becomes unpadded base64url (SPEC-5 §5, SPEC-1 §4.2).
func ViewJSON(v cbor.Value) any {
	switch v.Kind {
	case cbor.KindFloat:
		return v.Float
	case cbor.KindText:
		return v.Text
	case cbor.KindBool:
		return v.Bool
	case cbor.KindBytes:
		return base64.RawURLEncoding.EncodeToString(v.Bytes)
	case cbor.KindArray:
		out := make([]any, len(v.Array))
		for i, x := range v.Array {
			out[i] = ViewJSON(x)
		}
		return out
	}
	o := &jsonstrict.Object{Values: map[string]any{}}
	for _, e := range v.Map {
		o.Keys = append(o.Keys, e.Key)
		o.Values[e.Key] = ViewJSON(e.Value)
	}
	return o
}

// JSONEqual compares two parsed JSON values. Object key order does not matter; numbers
// compare as f64.
func JSONEqual(a, b any) bool {
	switch x := a.(type) {
	case nil:
		return b == nil
	case bool, string, float64:
		return a == b
	case []any:
		y, ok := b.([]any)
		if !ok || len(x) != len(y) {
			return false
		}
		for i := range x {
			if !JSONEqual(x[i], y[i]) {
				return false
			}
		}
		return true
	case *jsonstrict.Object:
		y, ok := b.(*jsonstrict.Object)
		if !ok || x.Len() != y.Len() {
			return false
		}
		for _, k := range x.Keys {
			yv, ok := y.Get(k)
			if !ok || !JSONEqual(x.Values[k], yv) {
				return false
			}
		}
		return true
	}
	return false
}
