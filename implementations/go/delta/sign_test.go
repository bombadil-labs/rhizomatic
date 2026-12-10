package delta_test

import (
	"crypto/ed25519"
	"encoding/hex"
	"testing"

	"github.com/bombadil-labs/rhizomatic/implementations/go/delta"
	"github.com/bombadil-labs/rhizomatic/implementations/go/internal/vt"
)

func loadKeys(t *testing.T) map[string][]byte {
	seeds := map[string][]byte{}
	for _, item := range vt.List(t, vt.Load(t, "keys/keys.json")) {
		k := vt.Obj(t, item)
		seed := vt.Hex(t, k, "seedHex")
		pub := ed25519.NewKeyFromSeed(seed).Public().(ed25519.PublicKey)
		if hex.EncodeToString(pub) != vt.Str(t, k, "publicKeyHex") {
			t.Errorf("%s: public key %x", vt.Str(t, k, "keyId"), pub)
		}
		if delta.AuthorOf(pub) != vt.Str(t, k, "author") {
			t.Errorf("%s: author %s", vt.Str(t, k, "keyId"), delta.AuthorOf(pub))
		}
		seeds[vt.Str(t, k, "keyId")] = seed
	}
	return seeds
}

// keys/keys.json and l0-delta/deltas-signed.json: reproduce the signature bytes, then verify.
func TestDeltasSigned(t *testing.T) {
	seeds := loadKeys(t)
	checkEnvelope(t, "l0-delta/deltas-signed.json", true)
	for _, item := range vt.List(t, vt.Load(t, "l0-delta/deltas-signed.json")) {
		c := vt.Obj(t, item)
		name := vt.Str(t, c, "name")
		raw, _ := c.Get("claims")
		claims, err := delta.ClaimsFromJSON(raw)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		d, err := delta.Sign(claims, seeds[vt.Str(t, c, "keyId")])
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if d.ID != vt.Str(t, c, "id") || d.Sig != vt.Str(t, c, "sig") {
			t.Errorf("%s: got %s %s", name, d.ID, d.Sig)
		}
		if !delta.VerifySignature(d) {
			t.Errorf("%s: does not verify", name)
		}
		// A signing API refuses claims whose author is another key (SPEC-1 §5).
		for id, seed := range seeds {
			if id != vt.Str(t, c, "keyId") {
				if _, err := delta.Sign(claims, seed); err == nil {
					t.Errorf("%s: signed under %s", name, id)
				}
			}
		}
	}
}

// l0-delta/deltas-sig-edge.json: the strict criterion of SPEC-1 §5.1. The shape is not in the
// README (GUESSES.md, G18).
func TestDeltasSigEdge(t *testing.T) {
	for _, item := range vt.List(t, vt.Load(t, "l0-delta/deltas-sig-edge.json")) {
		c := vt.Obj(t, item)
		name := vt.Str(t, c, "name")
		raw, _ := c.Get("claims")
		claims, err := delta.ClaimsFromJSON(raw)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		d, err := delta.New(claims)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if d.ID != vt.Str(t, c, "id") {
			t.Errorf("%s: id %s", name, d.ID)
		}
		d.Sig = vt.Str(t, c, "sig")
		want := vt.Str(t, c, "verdict") == "verified"
		if got := delta.VerifySignature(d); got != want {
			t.Errorf("%s: verified=%v, want %v", name, got, want)
		}
	}
}
