package delta

import (
	"fmt"
	"sort"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
)

// Set is a delta set: deltas deduplicated by id (SPEC-1 §8). It verifies every id on insert
// (SPEC-2 §4.3) and holds its own copies, so no caller can change a held delta later.
type Set struct {
	byID map[string]Delta
}

// NewSet returns an empty set.
func NewSet() *Set { return &Set{byID: map[string]Delta{}} }

// SetOf returns a set of the deltas. It refuses a delta whose id does not recompute.
func SetOf(ds ...Delta) (*Set, error) {
	s := NewSet()
	for _, d := range ds {
		if err := s.Add(d); err != nil {
			return nil, err
		}
	}
	return s, nil
}

// clone returns a copy of d that shares no slice with it.
func clone(d Delta) Delta {
	out := d
	out.Claims.Pointers = make([]Pointer, len(d.Claims.Pointers))
	for i, p := range d.Claims.Pointers {
		if p.Target.Kind == KindBytes {
			p.Target.Value = append([]byte{}, p.Target.Value...)
		}
		out.Claims.Pointers[i] = p
	}
	return out
}

// Add puts a copy of d into the set. It refuses d when d.ID is not the content address of
// d.Claims (SPEC-2 §4.3, SPEC-1 §4). When the set holds d unsigned and d carries a signature,
// the set keeps the signature (GUESSES.md, G28).
func (s *Set) Add(d Delta) error {
	re, err := New(d.Claims)
	if err != nil {
		return err
	}
	if re.ID != d.ID {
		return fmt.Errorf("delta: the claims hash to %s, not to the given id %s", re.ID, d.ID)
	}
	re.Sig = d.Sig
	s.put(clone(re))
	return nil
}

// put stores a delta that is already verified and owned by the set.
func (s *Set) put(d Delta) {
	held, ok := s.byID[d.ID]
	if !ok || (held.Sig == "" && d.Sig != "") {
		s.byID[d.ID] = d
	}
}

// Has reports whether the set holds the id.
func (s *Set) Has(id string) bool { _, ok := s.byID[id]; return ok }

// Get returns a copy of the delta of an id.
func (s *Set) Get(id string) (Delta, bool) {
	d, ok := s.byID[id]
	if !ok {
		return Delta{}, false
	}
	return clone(d), true
}

// Len returns the number of deltas.
func (s *Set) Len() int { return len(s.byID) }

// IDs returns the ids in ascending order.
func (s *Set) IDs() []string {
	ids := make([]string, 0, len(s.byID))
	for id := range s.byID {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	return ids
}

// Deltas returns copies of the deltas in ascending id order.
func (s *Set) Deltas() []Delta {
	out := make([]Delta, 0, len(s.byID))
	for _, id := range s.IDs() {
		out = append(out, clone(s.byID[id]))
	}
	return out
}

// Merge returns the union of two sets (SPEC-1 §8).
func Merge(a, b *Set) *Set {
	out := NewSet()
	for _, d := range a.byID {
		out.put(d)
	}
	for _, d := range b.byID {
		out.put(d)
	}
	return out
}

// Fork returns the deltas of s that satisfy keep. keep receives a copy.
func Fork(s *Set, keep func(Delta) bool) *Set {
	out := NewSet()
	for _, id := range s.IDs() {
		d := s.byID[id]
		if keep(clone(d)) {
			out.put(d)
		}
	}
	return out
}

// Digest is the provisional set digest of ERRATA D10: the content address of the canonical
// CBOR array of the hex ids as text strings, sorted (GUESSES.md, G20).
func Digest(ids []string) string {
	sorted := append([]string{}, ids...)
	sort.Strings(sorted)
	items := make([]cbor.Value, len(sorted))
	for i, id := range sorted {
		items[i] = cbor.Text(id)
	}
	b, _ := cbor.Encode(cbor.Array(items...))
	return ContentAddressHex(b)
}
