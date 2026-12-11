// Package pack implements the L0 pack of SPEC-8: one canonical CBOR item that stores a delta
// set with transaction members dehydrated against their manifest.
package pack

import (
	"errors"
	"fmt"
	"math"
	"sort"

	"github.com/bombadil-labs/rhizomatic/implementations/go/cbor"
	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
)

// Version is the pack format version of SPEC-8 §3 (GUESSES.md, G21).
const Version = 2

const memberRole = "rhizomatic.txn.member"

// IsManifest reports whether d counts as a manifest for the partition: at least one pointer
// with role rhizomatic.txn.member and a DeltaRef target (SPEC-8 §3.1, "Envelopes win").
func IsManifest(d delta.Delta) bool {
	for _, p := range d.Claims.Pointers {
		if p.Role == memberRole && p.Target.Kind == delta.KindDelta {
			return true
		}
	}
	return false
}

type strTable struct{ index map[string]int }

func (s *strTable) idx(str string) cbor.Value { return cbor.Float(float64(s.index[str])) }

// strings returns every string that the records of the set reference.
func collect(add func(string), d delta.Delta, withAuthor bool) {
	add(d.ID)
	if withAuthor {
		add(d.Claims.Author)
	}
	if d.Sig != "" {
		add(d.Sig)
	}
	for _, p := range d.Claims.Pointers {
		add(p.Role)
		t := p.Target
		switch t.Kind {
		case delta.KindString:
			add(t.Str)
		case delta.KindEntity:
			add(t.ID)
		case delta.KindDelta:
			add(t.Delta)
		case delta.KindBytes:
			add(t.Mime)
		}
		if t.HasContext {
			add(t.Context)
		}
	}
}

func (s *strTable) ptrs(d delta.Delta) cbor.Value {
	items := make([]cbor.Value, len(d.Claims.Pointers))
	for i, p := range d.Claims.Pointers {
		e := []cbor.Entry{{Key: "r", Value: s.idx(p.Role)}}
		t := p.Target
		switch t.Kind {
		case delta.KindString:
			e = append(e, cbor.Entry{Key: "s", Value: s.idx(t.Str)})
		case delta.KindNumber:
			e = append(e, cbor.Entry{Key: "n", Value: cbor.Float(t.Num)})
		case delta.KindBool:
			e = append(e, cbor.Entry{Key: "b", Value: cbor.Bool(t.Bool)})
		case delta.KindEntity:
			e = append(e, cbor.Entry{Key: "e", Value: s.idx(t.ID)})
		case delta.KindDelta:
			e = append(e, cbor.Entry{Key: "d", Value: s.idx(t.Delta)})
		case delta.KindBytes:
			e = append(e, cbor.Entry{Key: "m", Value: s.idx(t.Mime)},
				cbor.Entry{Key: "y", Value: cbor.Bytes(t.Value)})
		}
		if t.HasContext {
			e = append(e, cbor.Entry{Key: "c", Value: s.idx(t.Context)})
		}
		items[i] = cbor.Map(e...)
	}
	return cbor.Array(items...)
}

func (s *strTable) record(d delta.Delta) cbor.Value {
	c := d.Claims
	e := []cbor.Entry{
		{Key: "a", Value: s.idx(c.Author)},
		{Key: "i", Value: s.idx(d.ID)},
		{Key: "t", Value: cbor.Float(c.Timestamp)},
		{Key: "f", Value: cbor.Float(c.ValidFrom)},
		{Key: "p", Value: s.ptrs(d)},
	}
	if c.HasValidUntil {
		e = append(e, cbor.Entry{Key: "u", Value: cbor.Float(c.ValidUntil)})
	}
	if d.Sig != "" {
		e = append(e, cbor.Entry{Key: "s", Value: s.idx(d.Sig)})
	}
	return cbor.Map(e...)
}

type member struct {
	d        delta.Delta
	envelope int
	manifest delta.Delta
}

func (s *strTable) memberRecord(m member) cbor.Value {
	c := m.d.Claims
	e := []cbor.Entry{
		{Key: "m", Value: cbor.Float(float64(m.envelope))},
		{Key: "i", Value: s.idx(m.d.ID)},
		{Key: "p", Value: s.ptrs(m.d)},
		{Key: "f", Value: cbor.Float(c.ValidFrom)},
	}
	if c.Author != m.manifest.Claims.Author {
		e = append(e, cbor.Entry{Key: "a", Value: s.idx(c.Author)})
	}
	if dt := c.Timestamp - m.manifest.Claims.Timestamp; dt != 0 {
		e = append(e, cbor.Entry{Key: "dt", Value: cbor.Float(dt)})
	}
	if c.HasValidUntil {
		e = append(e, cbor.Entry{Key: "u", Value: cbor.Float(c.ValidUntil)})
	}
	if m.d.Sig != "" {
		e = append(e, cbor.Entry{Key: "s", Value: s.idx(m.d.Sig)})
	}
	return cbor.Map(e...)
}

// Pack returns the pack bytes of a delta set (SPEC-8 §3).
func Pack(set *delta.Set) ([]byte, error) {
	all := set.Deltas() // ascending id
	var envelopes []delta.Delta
	envelopeAt := map[string]int{}
	for _, d := range all {
		if IsManifest(d) {
			envelopeAt[d.ID] = len(envelopes)
			envelopes = append(envelopes, d)
		}
	}
	var members []member
	var loose []delta.Delta
	for _, d := range all {
		if IsManifest(d) {
			continue // envelopes win
		}
		// The claiming manifest with the smallest id (GUESSES.md, G26).
		chosen := -1
		for i, env := range envelopes {
			if claims(env, d.ID) {
				chosen = i
				break
			}
		}
		if chosen >= 0 {
			env := envelopes[chosen]
			// A dt that does not give back the timestamp would fail the reader's own check:
			// store that member loose (ERRATA-8 P6; GUESSES.md, G25).
			if env.Claims.Timestamp+(d.Claims.Timestamp-env.Claims.Timestamp) == d.Claims.Timestamp {
				members = append(members, member{d: d, envelope: chosen, manifest: env})
				continue
			}
		}
		loose = append(loose, d)
	}
	// The string table: exactly the strings that the records reference, sorted by raw bytes.
	seen := map[string]bool{}
	add := func(s string) { seen[s] = true }
	for _, d := range envelopes {
		collect(add, d, true)
	}
	for _, d := range loose {
		collect(add, d, true)
	}
	for _, m := range members {
		collect(add, m.d, m.d.Claims.Author != m.manifest.Claims.Author)
	}
	strs := make([]string, 0, len(seen))
	for s := range seen {
		strs = append(strs, s)
	}
	sort.Strings(strs) // Go compares strings bytewise.
	tab := &strTable{index: map[string]int{}}
	strVals := make([]cbor.Value, len(strs))
	for i, s := range strs {
		tab.index[s] = i
		strVals[i] = cbor.Text(s)
	}
	envVals := make([]cbor.Value, len(envelopes))
	for i, d := range envelopes {
		envVals[i] = tab.record(d)
	}
	memVals := make([]cbor.Value, len(members))
	for i, m := range members {
		memVals[i] = tab.memberRecord(m)
	}
	looseVals := make([]cbor.Value, len(loose))
	for i, d := range loose {
		looseVals[i] = tab.record(d)
	}
	return cbor.Encode(cbor.Map(
		cbor.Entry{Key: "version", Value: cbor.Float(Version)},
		cbor.Entry{Key: "strings", Value: cbor.Array(strVals...)},
		cbor.Entry{Key: "envelopes", Value: cbor.Array(envVals...)},
		cbor.Entry{Key: "members", Value: cbor.Array(memVals...)},
		cbor.Entry{Key: "loose", Value: cbor.Array(looseVals...)},
	))
}

func claims(manifest delta.Delta, id string) bool {
	for _, p := range manifest.Claims.Pointers {
		if p.Role == memberRole && p.Target.Kind == delta.KindDelta && p.Target.Delta == id {
			return true
		}
	}
	return false
}

// ID returns the packId: the content address of the pack bytes.
func ID(packBytes []byte) string { return delta.ContentAddressHex(packBytes) }

type reader struct{ strs []string }

// index reads an index field: a number that is a whole, non-negative position below limit.
func index(v cbor.Value, field string, limit int) (int, error) {
	if v.Kind != cbor.KindFloat || v.Float != math.Trunc(v.Float) || v.Float < 0 || v.Float >= float64(limit) {
		return 0, fmt.Errorf("pack: %s index out of range", field)
	}
	return int(v.Float), nil
}

func (r *reader) str(rec cbor.Value, field string) (string, bool, error) {
	v, ok := rec.Get(field)
	if !ok {
		return "", false, nil
	}
	i, err := index(v, field, len(r.strs))
	if err != nil {
		return "", true, err
	}
	return r.strs[i], true, nil
}

func (r *reader) need(rec cbor.Value, field string) (string, error) {
	s, ok, err := r.str(rec, field)
	if err == nil && !ok {
		err = fmt.Errorf("pack: a record lacks %q", field)
	}
	return s, err
}

func num(rec cbor.Value, field string) (float64, bool, error) {
	v, ok := rec.Get(field)
	if !ok {
		return 0, false, nil
	}
	if v.Kind != cbor.KindFloat {
		return 0, true, fmt.Errorf("pack: %s must be a number", field)
	}
	return v.Float, true, nil
}

func onlyKeys(rec cbor.Value, what string, allowed ...string) error {
	if rec.Kind != cbor.KindMap {
		return fmt.Errorf("pack: a %s must be a map", what)
	}
	for _, e := range rec.Map {
		ok := false
		for _, a := range allowed {
			ok = ok || a == e.Key
		}
		if !ok {
			return fmt.Errorf("pack: a %s has the unknown key %q", what, e.Key)
		}
	}
	return nil
}

func (r *reader) ptrs(rec cbor.Value) ([]delta.Pointer, error) {
	pv, ok := rec.Get("p")
	if !ok || pv.Kind != cbor.KindArray {
		return nil, errors.New("pack: a record needs a pointer array")
	}
	var out []delta.Pointer
	for _, p := range pv.Array {
		if err := onlyKeys(p, "pointer", "r", "e", "d", "s", "n", "b", "m", "y", "c"); err != nil {
			return nil, err
		}
		role, err := r.need(p, "r")
		if err != nil {
			return nil, err
		}
		var t delta.Target
		kinds := 0
		if s, ok, err := r.str(p, "e"); err != nil {
			return nil, err
		} else if ok {
			t, kinds = delta.Entity(s), kinds+1
		}
		if s, ok, err := r.str(p, "d"); err != nil {
			return nil, err
		} else if ok {
			t, kinds = delta.Ref(s), kinds+1
		}
		if s, ok, err := r.str(p, "s"); err != nil {
			return nil, err
		} else if ok {
			t, kinds = delta.Str(s), kinds+1
		}
		if n, ok, err := num(p, "n"); err != nil {
			return nil, err
		} else if ok {
			t, kinds = delta.Num(n), kinds+1
		}
		if b, ok := p.Get("b"); ok {
			if b.Kind != cbor.KindBool {
				return nil, errors.New("pack: b must be a boolean")
			}
			t, kinds = delta.Bool(b.Bool), kinds+1
		}
		if y, ok := p.Get("y"); ok {
			if y.Kind != cbor.KindBytes {
				return nil, errors.New("pack: y must be a byte string")
			}
			mime, err := r.need(p, "m")
			if err != nil {
				return nil, err
			}
			t, kinds = delta.BytesOf(mime, y.Bytes), kinds+1
		} else if _, ok := p.Get("m"); ok {
			return nil, errors.New("pack: m without y")
		}
		if kinds != 1 {
			return nil, errors.New("pack: a pointer needs exactly one target")
		}
		if ctx, ok, err := r.str(p, "c"); err != nil {
			return nil, err
		} else if ok {
			if t.Kind != delta.KindEntity && t.Kind != delta.KindDelta {
				return nil, errors.New("pack: only a reference carries c")
			}
			t.Context, t.HasContext = ctx, true
		}
		out = append(out, delta.Pointer{Role: role, Target: t})
	}
	return out, nil
}

// finish rebuilds the delta and checks its content address against the stored id (SPEC-8 §4).
func finish(c delta.Claims, id, sig string) (delta.Delta, error) {
	d, err := delta.New(c)
	if err != nil {
		return delta.Delta{}, fmt.Errorf("pack: record %s: %v", id, err)
	}
	if d.ID != id {
		return delta.Delta{}, fmt.Errorf("pack: record %s rehydrates to %s", id, d.ID)
	}
	d.Sig = sig
	return d, nil
}

func (r *reader) full(rec cbor.Value) (delta.Delta, error) {
	if err := onlyKeys(rec, "record", "a", "i", "t", "f", "u", "p", "s"); err != nil {
		return delta.Delta{}, err
	}
	var c delta.Claims
	var err error
	if c.Author, err = r.need(rec, "a"); err != nil {
		return delta.Delta{}, err
	}
	id, err := r.need(rec, "i")
	if err != nil {
		return delta.Delta{}, err
	}
	sig, _, err := r.str(rec, "s")
	if err != nil {
		return delta.Delta{}, err
	}
	t, okT, err := num(rec, "t")
	if err != nil {
		return delta.Delta{}, err
	}
	f, okF, err := num(rec, "f")
	if err != nil {
		return delta.Delta{}, err
	}
	if !okT || !okF {
		return delta.Delta{}, errors.New("pack: a record needs t and f")
	}
	c.Timestamp, c.ValidFrom = t, f
	if c.ValidUntil, c.HasValidUntil, err = num(rec, "u"); err != nil {
		return delta.Delta{}, err
	}
	if c.Pointers, err = r.ptrs(rec); err != nil {
		return delta.Delta{}, err
	}
	return finish(c, id, sig)
}

// Unpack reads pack bytes back into a delta set. Every record must rehydrate to its stored id
// (SPEC-8 §4). It checks what reading needs, not that the pack is the one Pack would write
// (GUESSES.md, G23).
func Unpack(b []byte) (*delta.Set, error) {
	v, err := cbor.Decode(b)
	if err != nil {
		return nil, err
	}
	if err := onlyKeys(v, "pack", "version", "strings", "envelopes", "members", "loose"); err != nil {
		return nil, err
	}
	section := func(key string) ([]cbor.Value, error) {
		x, ok := v.Get(key)
		if !ok || x.Kind != cbor.KindArray {
			return nil, fmt.Errorf("pack: %s must be an array", key)
		}
		return x.Array, nil
	}
	ver, ok := v.Get("version")
	if !ok || ver.Kind != cbor.KindFloat || ver.Float != Version {
		return nil, errors.New("pack: unsupported version") // GUESSES.md, G22
	}
	strVals, err := section("strings")
	if err != nil {
		return nil, err
	}
	r := &reader{}
	for _, s := range strVals {
		if s.Kind != cbor.KindText {
			return nil, errors.New("pack: strings holds a non-string")
		}
		r.strs = append(r.strs, s.Text)
	}
	out := delta.NewSet()
	envRecs, err := section("envelopes")
	if err != nil {
		return nil, err
	}
	envelopes := make([]delta.Delta, len(envRecs))
	for i, rec := range envRecs {
		if envelopes[i], err = r.full(rec); err != nil {
			return nil, err
		}
		if err := out.Add(envelopes[i]); err != nil {
			return nil, err
		}
	}
	looseRecs, err := section("loose")
	if err != nil {
		return nil, err
	}
	for _, rec := range looseRecs {
		d, err := r.full(rec)
		if err != nil {
			return nil, err
		}
		if err := out.Add(d); err != nil {
			return nil, err
		}
	}
	memRecs, err := section("members")
	if err != nil {
		return nil, err
	}
	for _, rec := range memRecs {
		if err := onlyKeys(rec, "member record", "m", "i", "p", "a", "dt", "f", "u", "s"); err != nil {
			return nil, err
		}
		mv, ok := rec.Get("m")
		if !ok {
			return nil, errors.New("pack: a member record lacks m")
		}
		mi, err := index(mv, "m", len(envelopes))
		if err != nil {
			return nil, err
		}
		env := envelopes[mi]
		id, err := r.need(rec, "i")
		if err != nil {
			return nil, err
		}
		sig, _, err := r.str(rec, "s")
		if err != nil {
			return nil, err
		}
		c := delta.Claims{Author: env.Claims.Author, Timestamp: env.Claims.Timestamp}
		if a, ok, err := r.str(rec, "a"); err != nil {
			return nil, err
		} else if ok {
			c.Author = a
		}
		if dt, ok, err := num(rec, "dt"); err != nil {
			return nil, err
		} else if ok {
			c.Timestamp = env.Claims.Timestamp + dt
		}
		f, okF, err := num(rec, "f")
		if err != nil {
			return nil, err
		}
		if !okF {
			return nil, errors.New("pack: a member record needs f")
		}
		c.ValidFrom = f
		if c.ValidUntil, c.HasValidUntil, err = num(rec, "u"); err != nil {
			return nil, err
		}
		if c.Pointers, err = r.ptrs(rec); err != nil {
			return nil, err
		}
		d, err := finish(c, id, sig)
		if err != nil {
			return nil, err
		}
		if err := out.Add(d); err != nil {
			return nil, err
		}
	}
	return out, nil
}
