"""Ed25519 from RFC 8032, with the strict acceptance criterion of SPEC-1 section 5.1.

Python's standard library has no Ed25519. SHA-512 comes from ``hashlib``. Signing follows
RFC 8032 section 5.1.6 and is deterministic. Verification is the five checks of SPEC-1
section 5.1, written out one by one; it is not the verifier of RFC 8032 section 5.1.7.

This code is not constant-time. It is a conformance witness, not a production signer.
"""

from __future__ import annotations

import hashlib

P = 2**255 - 19
L = 2**252 + 27742317777372353535851937790883648493
D = (-121665 * pow(121666, P - 2, P)) % P
_SQRT_M1 = pow(2, (P - 1) // 4, P)

# Points are extended coordinates (X, Y, Z, T) with x = X/Z, y = Y/Z, x*y = T/Z.
IDENTITY = (0, 1, 1, 0)


def _recover_x(y: int, sign: int):
    """One square root x of (y^2 - 1) / (d*y^2 + 1) with the low bit ``sign``, or None."""
    x2 = (y * y - 1) * pow(D * y * y + 1, P - 2, P) % P
    if x2 == 0:
        # x = 0. RFC 8032 refuses the sign bit here; the caller's recompress check does that.
        return 0
    x = pow(x2, (P + 3) // 8, P)
    if (x * x - x2) % P != 0:
        x = x * _SQRT_M1 % P
    if (x * x - x2) % P != 0:
        return None
    if (x & 1) != sign:
        x = P - x
    return x


_BY = 4 * pow(5, P - 2, P) % P
_BX = _recover_x(_BY, 0)
BASE = (_BX, _BY, 1, _BX * _BY % P)


def point_add(p1, p2):
    """Complete addition on the twisted Edwards curve with a = -1 (RFC 8032 section 5.1.4)."""
    x1, y1, z1, t1 = p1
    x2, y2, z2, t2 = p2
    a = (y1 - x1) * (y2 - x2) % P
    b = (y1 + x1) * (y2 + x2) % P
    c = 2 * t1 * t2 * D % P
    d = 2 * z1 * z2 % P
    e = b - a
    f = d - c
    g = d + c
    h = b + a
    return (e * f % P, g * h % P, f * g % P, e * h % P)


def scalar_mult(k: int, point):
    result = IDENTITY
    addend = point
    while k > 0:
        if k & 1:
            result = point_add(result, addend)
        addend = point_add(addend, addend)
        k >>= 1
    return result


def point_equal(p1, p2) -> bool:
    x1, y1, z1, _ = p1
    x2, y2, z2, _ = p2
    return (x1 * z2 - x2 * z1) % P == 0 and (y1 * z2 - y2 * z1) % P == 0


def compress(point) -> bytes:
    x, y, z, _ = point
    z_inv = pow(z, P - 2, P)
    x = x * z_inv % P
    y = y * z_inv % P
    return (y | ((x & 1) << 255)).to_bytes(32, "little")


def decompress_lenient(encoded: bytes):
    """Any 32 bytes that name a curve point, the non-canonical spellings too. None when off-curve.

    The y coordinate is reduced modulo p, and a sign bit on x = 0 is not refused. The strict
    criterion compares the recompressed bytes with the input, and that refuses both spellings.
    """
    if len(encoded) != 32:
        return None
    value = int.from_bytes(encoded, "little")
    sign = value >> 255
    y = (value & ((1 << 255) - 1)) % P
    x = _recover_x(y, sign)
    if x is None:
        return None
    return (x, y, 1, x * y % P)


def _clamp(h: bytes) -> int:
    a = int.from_bytes(h[:32], "little")
    a &= (1 << 254) - 8
    a |= 1 << 254
    return a


def public_key(seed: bytes) -> bytes:
    """The 32-byte public key of a 32-byte seed (RFC 8032 section 5.1.5)."""
    if len(seed) != 32:
        raise ValueError("ed25519: a seed is 32 bytes")
    a = _clamp(hashlib.sha512(seed).digest())
    return compress(scalar_mult(a, BASE))


def sign(seed: bytes, message: bytes) -> bytes:
    """The deterministic 64-byte signature of RFC 8032 section 5.1.6."""
    if len(seed) != 32:
        raise ValueError("ed25519: a seed is 32 bytes")
    h = hashlib.sha512(seed).digest()
    a = _clamp(h)
    prefix = h[32:]
    public = compress(scalar_mult(a, BASE))
    r = int.from_bytes(hashlib.sha512(prefix + message).digest(), "little") % L
    r_bytes = compress(scalar_mult(r, BASE))
    k = int.from_bytes(hashlib.sha512(r_bytes + public + message).digest(), "little") % L
    s = (r + k * a) % L
    return r_bytes + s.to_bytes(32, "little")


def verify_strict(public: bytes, message: bytes, signature: bytes) -> bool:
    """SPEC-1 section 5.1: accept iff all five checks pass."""
    if len(public) != 32 or len(signature) != 64:
        return False
    r_bytes = signature[:32]
    s = int.from_bytes(signature[32:], "little")

    # 1. Canonical scalar.
    if not s < L:
        return False

    # 2. Canonical encoding of A.
    a_point = decompress_lenient(public)
    if a_point is None or compress(a_point) != public:
        return False

    # 3. Canonical encoding of R.
    r_point = decompress_lenient(r_bytes)
    if r_point is None or compress(r_point) != r_bytes:
        return False

    # 4. No small-order components.
    if point_equal(scalar_mult(8, a_point), IDENTITY):
        return False
    if point_equal(scalar_mult(8, r_point), IDENTITY):
        return False

    # 5. The cofactorless equation, exactly: [S]B = R + [k]A.
    k = int.from_bytes(hashlib.sha512(r_bytes + public + message).digest(), "little") % L
    left = scalar_mult(s, BASE)
    right = point_add(r_point, scalar_mult(k, a_point))
    return point_equal(left, right)
