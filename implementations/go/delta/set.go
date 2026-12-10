package delta

import (
	"sort"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
)

// Set is a delta set: deltas deduplicated by id (SPEC-1 §8).
type Set struct {
	byID map[string]Delta
}

// NewSet returns a set of the deltas.
func NewSet(ds ...Delta) *Set {
	s := &Set{byID: map[string]Delta{}}
	for _, d := range ds {
		s.Add(d)
	}
	return s
}

// Add puts d into the set. When the set holds d unsigned and d carries a signature, the set
// keeps the signature (GUESSES.md, G28).
func (s *Set) Add(d Delta) {
	held, ok := s.byID[d.ID]
	if !ok || (held.Sig == "" && d.Sig != "") {
		s.byID[d.ID] = d
	}
}

// Has reports whether the set holds the id.
func (s *Set) Has(id string) bool { _, ok := s.byID[id]; return ok }

// Get returns the delta of an id.
func (s *Set) Get(id string) (Delta, bool) { d, ok := s.byID[id]; return d, ok }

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

// Deltas returns the deltas in ascending id order.
func (s *Set) Deltas() []Delta {
	out := make([]Delta, 0, len(s.byID))
	for _, id := range s.IDs() {
		out = append(out, s.byID[id])
	}
	return out
}

// Merge returns the union of two sets (SPEC-1 §8).
func Merge(a, b *Set) *Set {
	out := NewSet(a.Deltas()...)
	for _, d := range b.Deltas() {
		out.Add(d)
	}
	return out
}

// Fork returns the deltas of s that satisfy keep.
func Fork(s *Set, keep func(Delta) bool) *Set {
	out := NewSet()
	for _, d := range s.Deltas() {
		if keep(d) {
			out.Add(d)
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
