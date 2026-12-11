// Package ed25519strict implements the signature acceptance criterion of SPEC-1 §5.1: five
// checks, written from the spec text and RFC 8032, with no library verifier (ERRATA D13).
//
// The arithmetic uses math/big. It is slow and plain on purpose: a reader can check each line
// against RFC 8032 §5.1.
package ed25519strict

import (
	"crypto/sha512"
	"math/big"
)

var (
	p = new(big.Int).Sub(new(big.Int).Lsh(big.NewInt(1), 255), big.NewInt(19))
	// L = 2^252 + 27742317777372353535851937790883648493.
	L = func() *big.Int {
		n, _ := new(big.Int).SetString("27742317777372353535851937790883648493", 10)
		return n.Add(n, new(big.Int).Lsh(big.NewInt(1), 252))
	}()
	// d = -121665 / 121666 mod p.
	d = func() *big.Int {
		num := new(big.Int).Sub(p, big.NewInt(121665))
		den := new(big.Int).ModInverse(big.NewInt(121666), p)
		return num.Mul(num, den).Mod(num, p)
	}()
	// sqrtM1 = 2^((p-1)/4) mod p, a square root of -1.
	sqrtM1 = new(big.Int).Exp(big.NewInt(2), new(big.Int).Rsh(new(big.Int).Sub(p, big.NewInt(1)), 2), p)
	// basepoint is B, decoded from its standard encoding (RFC 8032 §5.1).
	basepoint = func() point {
		enc := make([]byte, 32)
		enc[0] = 0x58
		for i := 1; i < 32; i++ {
			enc[i] = 0x66
		}
		pt, ok := decompress(enc)
		if !ok {
			panic("ed25519strict: the basepoint does not decode")
		}
		return pt
	}()
)

// point is a point in extended coordinates: x = X/Z, y = Y/Z, x*y = T/Z (RFC 8032 §5.1.4).
type point struct{ X, Y, Z, T *big.Int }

func mod(x *big.Int) *big.Int { return x.Mod(x, p) }

func mul(a, b *big.Int) *big.Int { return mod(new(big.Int).Mul(a, b)) }

func identity() point {
	return point{big.NewInt(0), big.NewInt(1), big.NewInt(1), big.NewInt(0)}
}

// add is the complete addition law of RFC 8032 §5.1.4. It also doubles.
func add(a, b point) point {
	A := mul(mod(new(big.Int).Sub(a.Y, a.X)), mod(new(big.Int).Sub(b.Y, b.X)))
	B := mul(mod(new(big.Int).Add(a.Y, a.X)), mod(new(big.Int).Add(b.Y, b.X)))
	C := mul(mul(mul(a.T, big.NewInt(2)), d), b.T)
	D := mul(mul(a.Z, big.NewInt(2)), b.Z)
	E := mod(new(big.Int).Sub(B, A))
	F := mod(new(big.Int).Sub(D, C))
	G := mod(new(big.Int).Add(D, C))
	H := mod(new(big.Int).Add(B, A))
	return point{mul(E, F), mul(G, H), mul(F, G), mul(E, H)}
}

// scalarMul returns [k]P by double-and-add. k is not secret here: verification only.
func scalarMul(k *big.Int, pt point) point {
	acc := identity()
	for i := k.BitLen() - 1; i >= 0; i-- {
		acc = add(acc, acc)
		if k.Bit(i) == 1 {
			acc = add(acc, pt)
		}
	}
	return acc
}

func equal(a, b point) bool {
	return mul(a.X, b.Z).Cmp(mul(b.X, a.Z)) == 0 && mul(a.Y, b.Z).Cmp(mul(b.Y, a.Z)) == 0
}

func isIdentity(a point) bool { return equal(a, identity()) }

func littleEndian(b []byte) *big.Int {
	be := make([]byte, len(b))
	for i := range b {
		be[len(b)-1-i] = b[i]
	}
	return new(big.Int).SetBytes(be)
}

// compress encodes a point: y little-endian, with the low bit of x in bit 255.
func compress(pt point) []byte {
	zInv := new(big.Int).ModInverse(pt.Z, p)
	x, y := mul(pt.X, zInv), mul(pt.Y, zInv)
	be := y.FillBytes(make([]byte, 32))
	out := make([]byte, 32)
	for i := range out {
		out[i] = be[31-i]
	}
	out[31] |= byte(x.Bit(0)) << 7
	return out
}

// decompress follows RFC 8032 §5.1.3, steps 2 to 4, but reduces y mod p and ignores the sign
// bit when x is 0. Check 2 of SPEC-1 §5.1 then refuses those inputs by re-compressing.
// It fails only when no x exists for y.
func decompress(enc []byte) (point, bool) {
	if len(enc) != 32 {
		return point{}, false
	}
	b := append([]byte{}, enc...)
	sign := uint(b[31] >> 7)
	b[31] &= 0x7f
	y := mod(littleEndian(b))
	yy := mul(y, y)
	u := mod(new(big.Int).Sub(yy, big.NewInt(1)))
	v := mod(new(big.Int).Add(mul(d, yy), big.NewInt(1)))
	// x = u v^3 (u v^7)^((p-5)/8).
	v3 := mul(mul(v, v), v)
	v7 := mul(mul(v3, v3), v)
	e := new(big.Int).Rsh(new(big.Int).Sub(p, big.NewInt(5)), 3)
	x := mul(mul(u, v3), new(big.Int).Exp(mul(u, v7), e, p))
	vxx := mul(v, mul(x, x))
	negU := mod(new(big.Int).Neg(u))
	switch {
	case vxx.Cmp(u) == 0:
	case vxx.Cmp(negU) == 0:
		x = mul(x, sqrtM1)
	default:
		return point{}, false
	}
	if x.Sign() != 0 && x.Bit(0) != sign {
		x = mod(new(big.Int).Sub(p, x))
	}
	return point{x, y, big.NewInt(1), mul(x, y)}, true
}

// canonicalPoint is checks 2 and 3: the bytes decompress, and re-compress to the same bytes.
func canonicalPoint(enc []byte) (point, bool) {
	pt, ok := decompress(enc)
	if !ok {
		return point{}, false
	}
	re := compress(pt)
	for i := range re {
		if re[i] != enc[i] {
			return point{}, false
		}
	}
	return pt, true
}

// smallOrder is check 4: [8]P is the identity.
func smallOrder(pt point) bool { return isIdentity(scalarMul(big.NewInt(8), pt)) }

// Verify reports whether the 64-byte signature sig over msg verifies against the 32-byte
// public key pub under the five checks of SPEC-1 §5.1.
func Verify(pub, msg, sig []byte) bool {
	if len(pub) != 32 || len(sig) != 64 {
		return false
	}
	rEnc, sEnc := sig[:32], sig[32:]
	// Check 1: S < L, read little-endian.
	s := littleEndian(sEnc)
	if s.Cmp(L) >= 0 {
		return false
	}
	// Checks 2 and 3.
	A, ok := canonicalPoint(pub)
	if !ok {
		return false
	}
	R, ok := canonicalPoint(rEnc)
	if !ok {
		return false
	}
	// Check 4.
	if smallOrder(A) || smallOrder(R) {
		return false
	}
	// Check 5: [S]B = R + [k]A exactly, k = SHA-512(R || A || M) mod L, read little-endian
	// (GUESSES.md, G19).
	h := sha512.New()
	h.Write(rEnc)
	h.Write(pub)
	h.Write(msg)
	k := littleEndian(h.Sum(nil))
	k.Mod(k, L)
	return equal(scalarMul(s, basepoint), add(R, scalarMul(k, A)))
}
