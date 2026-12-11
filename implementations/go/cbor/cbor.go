// Package cbor implements the Rhizomatic profile of deterministic CBOR (SPEC-1 §4.1,
// RFC 8949 §4.2.1).
//
// The profile has six kinds of value: a float, a text string, a byte string, a boolean, an
// array and a map with text keys. It has no integer, no tag and no null.
package cbor

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"sort"
	"unicode/utf8"
)

// Kind names the six kinds of profile value.
type Kind int

// The six kinds.
const (
	KindFloat Kind = iota
	KindText
	KindBytes
	KindBool
	KindArray
	KindMap
)

// Value is one item of the profile. Only the field of its Kind is meaningful.
type Value struct {
	Kind  Kind
	Float float64
	Text  string
	Bytes []byte
	Bool  bool
	Array []Value
	Map   []Entry
}

// Entry is one key and value of a map.
type Entry struct {
	Key   string
	Value Value
}

// Float makes a float value.
func Float(f float64) Value { return Value{Kind: KindFloat, Float: f} }

// Text makes a text string value.
func Text(s string) Value { return Value{Kind: KindText, Text: s} }

// Bytes makes a byte string value.
func Bytes(b []byte) Value { return Value{Kind: KindBytes, Bytes: b} }

// Bool makes a boolean value.
func Bool(b bool) Value { return Value{Kind: KindBool, Bool: b} }

// Array makes an array value.
func Array(items ...Value) Value {
	if items == nil {
		items = []Value{}
	}
	return Value{Kind: KindArray, Array: items}
}

// Map makes a map value. The encoder sorts the entries.
func Map(entries ...Entry) Value { return Value{Kind: KindMap, Map: entries} }

// Get returns the value of key in a map value.
func (v Value) Get(key string) (Value, bool) {
	for _, e := range v.Map {
		if e.Key == key {
			return e.Value, true
		}
	}
	return Value{}, false
}

// The error texts below are the ones that vectors/l0-delta/cbor-invalid-length.json and
// cbor-nesting.json hold (GUESSES.md, G13).
var (
	ErrUnexpectedEnd = errors.New("cbor: unexpected end of input")
	ErrDepth         = errors.New("cbor: nesting depth exceeded")
)

// MaxDepth is the deepest item that the reader accepts, with the outermost item at depth 0
// (SPEC-1 ERRATA D17).
const MaxDepth = 256

// Encode returns the canonical bytes of v.
func Encode(v Value) ([]byte, error) {
	return appendValue(nil, v)
}

func appendHead(out []byte, major byte, n uint64) []byte {
	m := major << 5
	switch {
	case n < 24:
		return append(out, m|byte(n))
	case n <= math.MaxUint8:
		return append(out, m|24, byte(n))
	case n <= math.MaxUint16:
		return binary.BigEndian.AppendUint16(append(out, m|25), uint16(n))
	case n <= math.MaxUint32:
		return binary.BigEndian.AppendUint32(append(out, m|26), uint32(n))
	default:
		return binary.BigEndian.AppendUint64(append(out, m|27), n)
	}
}

// float16Bits returns the half-precision bits of f when f has an exact half-precision form.
// f is finite and is not negative zero.
func float16Bits(f float64) (uint16, bool) {
	bits := math.Float64bits(f)
	sign := uint16(bits>>63) << 15
	if f == 0 {
		return sign, true
	}
	biased := int(bits >> 52 & 0x7ff)
	if biased == 0 {
		return 0, false // an f64 subnormal is far below 2^-24
	}
	exp := biased - 1023
	mant := bits & (1<<52 - 1)
	switch {
	case exp >= -14 && exp <= 15:
		// A normal half: 10 mantissa bits.
		if mant&(1<<42-1) != 0 {
			return 0, false
		}
		return sign | uint16(exp+15)<<10 | uint16(mant>>42), true
	case exp >= -24 && exp <= -15:
		// A subnormal half: a multiple of 2^-24 below 2^-14.
		shift := uint(28 - exp)
		sig := uint64(1)<<52 | mant
		if sig&(1<<shift-1) != 0 {
			return 0, false
		}
		return sign | uint16(sig>>shift), true
	}
	return 0, false
}

func appendFloat(out []byte, f float64) ([]byte, error) {
	if math.IsNaN(f) || math.IsInf(f, 0) {
		return nil, errors.New("cbor: a number must be finite")
	}
	if f == 0 {
		f = 0 // -0.0 becomes +0.0 (SPEC-1 §4.1)
	}
	if h, ok := float16Bits(f); ok {
		return binary.BigEndian.AppendUint16(append(out, 0xf9), h), nil
	}
	if f32 := float32(f); float64(f32) == f {
		return binary.BigEndian.AppendUint32(append(out, 0xfa), math.Float32bits(f32)), nil
	}
	return binary.BigEndian.AppendUint64(append(out, 0xfb), math.Float64bits(f)), nil
}

func encodedKey(key string) ([]byte, error) {
	if !utf8.ValidString(key) {
		return nil, errors.New("cbor: a map key is not valid UTF-8")
	}
	return append(appendHead(nil, 3, uint64(len(key))), key...), nil
}

func appendValue(out []byte, v Value) ([]byte, error) {
	switch v.Kind {
	case KindFloat:
		return appendFloat(out, v.Float)
	case KindText:
		if !utf8.ValidString(v.Text) {
			return nil, errors.New("cbor: a text string is not valid UTF-8")
		}
		return append(appendHead(out, 3, uint64(len(v.Text))), v.Text...), nil
	case KindBytes:
		return append(appendHead(out, 2, uint64(len(v.Bytes))), v.Bytes...), nil
	case KindBool:
		if v.Bool {
			return append(out, 0xf5), nil
		}
		return append(out, 0xf4), nil
	case KindArray:
		out = appendHead(out, 4, uint64(len(v.Array)))
		for _, item := range v.Array {
			var err error
			if out, err = appendValue(out, item); err != nil {
				return nil, err
			}
		}
		return out, nil
	case KindMap:
		type encoded struct {
			key   []byte
			value Value
		}
		entries := make([]encoded, len(v.Map))
		for i, e := range v.Map {
			k, err := encodedKey(e.Key)
			if err != nil {
				return nil, err
			}
			entries[i] = encoded{k, e.Value}
		}
		// Keys sort by the bytes of their encoding (RFC 8949 §4.2.1).
		sort.SliceStable(entries, func(i, j int) bool { return bytes.Compare(entries[i].key, entries[j].key) < 0 })
		out = appendHead(out, 5, uint64(len(entries)))
		for i, e := range entries {
			if i > 0 && bytes.Equal(entries[i-1].key, e.key) {
				return nil, fmt.Errorf("cbor: repeated map key %q", v.Map[i].Key)
			}
			out = append(out, e.key...)
			var err error
			if out, err = appendValue(out, e.value); err != nil {
				return nil, err
			}
		}
		return out, nil
	}
	return nil, fmt.Errorf("cbor: unknown value kind %d", v.Kind)
}

// Decode reads exactly one canonical item. It refuses every form that Encode does not write
// (GUESSES.md, G12), so Encode(Decode(b)) equals b for every b that it accepts.
func Decode(b []byte) (Value, error) {
	r := &reader{src: b}
	v, err := r.readValue(0)
	if err != nil {
		return Value{}, err
	}
	if r.pos != len(r.src) {
		return Value{}, errors.New("cbor: unexpected data after the item")
	}
	return v, nil
}

type reader struct {
	src []byte
	pos int
}

func (r *reader) remaining() int { return len(r.src) - r.pos }

func (r *reader) take(n int) ([]byte, error) {
	if n < 0 || r.remaining() < n {
		return nil, ErrUnexpectedEnd
	}
	b := r.src[r.pos : r.pos+n]
	r.pos += n
	return b, nil
}

// readLength reads the argument of a head, and refuses a form that is not the shortest.
func (r *reader) readLength(info byte) (uint64, error) {
	switch {
	case info < 24:
		return uint64(info), nil
	case info == 24:
		b, err := r.take(1)
		if err != nil {
			return 0, err
		}
		if b[0] < 24 {
			return 0, errors.New("cbor: a length is not in its shortest form")
		}
		return uint64(b[0]), nil
	case info == 25:
		b, err := r.take(2)
		if err != nil {
			return 0, err
		}
		n := uint64(binary.BigEndian.Uint16(b))
		if n <= math.MaxUint8 {
			return 0, errors.New("cbor: a length is not in its shortest form")
		}
		return n, nil
	case info == 26:
		b, err := r.take(4)
		if err != nil {
			return 0, err
		}
		n := uint64(binary.BigEndian.Uint32(b))
		if n <= math.MaxUint16 {
			return 0, errors.New("cbor: a length is not in its shortest form")
		}
		return n, nil
	case info == 27:
		b, err := r.take(8)
		if err != nil {
			return 0, err
		}
		n := binary.BigEndian.Uint64(b)
		if n <= math.MaxUint32 {
			return 0, errors.New("cbor: a length is not in its shortest form")
		}
		return n, nil
	case info == 31:
		return 0, errors.New("cbor: an indefinite length is outside the profile")
	}
	return 0, errors.New("cbor: a reserved head is outside the profile")
}

func (r *reader) readValue(depth int) (Value, error) {
	if depth > MaxDepth {
		return Value{}, ErrDepth
	}
	head, err := r.take(1)
	if err != nil {
		return Value{}, err
	}
	major, info := head[0]>>5, head[0]&0x1f
	switch major {
	case 0, 1:
		return Value{}, errors.New("cbor: an integer is outside the profile")
	case 2, 3:
		n, err := r.readLength(info)
		if err != nil {
			return Value{}, err
		}
		if n > uint64(r.remaining()) {
			return Value{}, ErrUnexpectedEnd
		}
		b, _ := r.take(int(n))
		if major == 2 {
			return Bytes(append([]byte{}, b...)), nil
		}
		if !utf8.Valid(b) {
			return Value{}, errors.New("cbor: a text string is not valid UTF-8")
		}
		// Every code point stays, a leading U+FEFF too (ERRATA D18).
		return Text(string(b)), nil
	case 4:
		n, err := r.readLength(info)
		if err != nil {
			return Value{}, err
		}
		// Each item takes at least one byte, so a larger count can never be satisfied.
		if n > uint64(r.remaining()) {
			return Value{}, ErrUnexpectedEnd
		}
		items := make([]Value, 0, n)
		for i := uint64(0); i < n; i++ {
			item, err := r.readValue(depth + 1)
			if err != nil {
				return Value{}, err
			}
			items = append(items, item)
		}
		return Value{Kind: KindArray, Array: items}, nil
	case 5:
		n, err := r.readLength(info)
		if err != nil {
			return Value{}, err
		}
		// Each entry takes at least two bytes.
		if n > uint64(r.remaining())/2 {
			return Value{}, ErrUnexpectedEnd
		}
		entries := make([]Entry, 0, n)
		var prevKey []byte
		for i := uint64(0); i < n; i++ {
			keyStart := r.pos
			key, err := r.readValue(depth + 1)
			if err != nil {
				return Value{}, err
			}
			if key.Kind != KindText {
				return Value{}, errors.New("cbor: a map key is not a text string")
			}
			keyBytes := r.src[keyStart:r.pos]
			if i > 0 && bytes.Compare(prevKey, keyBytes) >= 0 {
				return Value{}, errors.New("cbor: map keys are not in ascending order")
			}
			prevKey = keyBytes
			value, err := r.readValue(depth + 1)
			if err != nil {
				return Value{}, err
			}
			entries = append(entries, Entry{Key: key.Text, Value: value})
		}
		return Value{Kind: KindMap, Map: entries}, nil
	case 6:
		return Value{}, errors.New("cbor: a tag is outside the profile")
	}
	// Major type 7.
	switch info {
	case 20:
		return Bool(false), nil
	case 21:
		return Bool(true), nil
	case 25, 26, 27:
		size := 2 << (info - 25)
		b, err := r.take(size)
		if err != nil {
			return Value{}, err
		}
		var f float64
		switch info {
		case 25:
			f = float16ToFloat64(binary.BigEndian.Uint16(b))
		case 26:
			f = float64(math.Float32frombits(binary.BigEndian.Uint32(b)))
		default:
			f = math.Float64frombits(binary.BigEndian.Uint64(b))
		}
		if math.IsNaN(f) || math.IsInf(f, 0) {
			return Value{}, errors.New("cbor: a number must be finite")
		}
		// The bytes must be the ones that the encoder writes for this number. That refuses a
		// float that is not in its shortest form, and negative zero.
		canonical, _ := appendFloat(nil, f)
		if !bytes.Equal(canonical, r.src[r.pos-size-1:r.pos]) {
			return Value{}, errors.New("cbor: a float is not in its canonical form")
		}
		return Float(f), nil
	}
	return Value{}, errors.New("cbor: a simple value other than true and false is outside the profile")
}

func float16ToFloat64(h uint16) float64 {
	sign := 1.0
	if h&0x8000 != 0 {
		sign = -1.0
	}
	exp := int(h >> 10 & 0x1f)
	mant := float64(h & 0x3ff)
	switch exp {
	case 0:
		return sign * math.Ldexp(mant, -24)
	case 31:
		if mant == 0 {
			return sign * math.Inf(1)
		}
		return math.NaN()
	}
	return sign * math.Ldexp(1024+mant, exp-25)
}
