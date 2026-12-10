package delta

import (
	"crypto/ed25519"
	"encoding/hex"
	"errors"
	"strings"

	"github.com/bombadil-labs/rhizomatic/implementations/go/ed25519strict"
)

// AuthorOf returns the author string of an Ed25519 public key (SPEC-1 §5).
func AuthorOf(pub []byte) string { return "ed25519:" + hex.EncodeToString(pub) }

func isLowerHex(s string, n int) bool {
	if len(s) != n {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'f') {
			return false
		}
	}
	return true
}

// Sign returns the signed delta of the claims under the 32-byte seed. It refuses claims whose
// author is not the key's author string (SPEC-1 §5).
func Sign(c Claims, seed []byte) (Delta, error) {
	if len(seed) != ed25519.SeedSize {
		return Delta{}, errors.New("delta: an Ed25519 seed has 32 bytes")
	}
	priv := ed25519.NewKeyFromSeed(seed)
	pub := priv.Public().(ed25519.PublicKey)
	if c.Author != AuthorOf(pub) {
		return Delta{}, errors.New("delta: the author is not the signing key")
	}
	d, err := New(c)
	if err != nil {
		return Delta{}, err
	}
	id, _ := hex.DecodeString(d.ID)
	// RFC 8032 signing is deterministic and the same under every acceptance criterion.
	d.Sig = hex.EncodeToString(ed25519.Sign(priv, id))
	return d, nil
}

// VerifySignature reports whether d carries a signature that passes SPEC-1 §5: the id
// recomputes from the claims, the author names an Ed25519 key, and the five checks of §5.1
// pass. An author or a sig that is not in its lowercase hex form fails (GUESSES.md, G16, G17).
func VerifySignature(d Delta) bool {
	re, err := New(d.Claims)
	if err != nil || re.ID != d.ID {
		return false
	}
	keyHex, ok := strings.CutPrefix(d.Claims.Author, "ed25519:")
	if !ok || !isLowerHex(keyHex, 64) || !isLowerHex(d.Sig, 128) {
		return false
	}
	pub, _ := hex.DecodeString(keyHex)
	sig, _ := hex.DecodeString(d.Sig)
	id, _ := hex.DecodeString(d.ID)
	return ed25519strict.Verify(pub, id, sig)
}
