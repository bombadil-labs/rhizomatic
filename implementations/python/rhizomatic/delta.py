"""The delta (SPEC-1): claims, the JSON debug profile, canonical bytes, identity, signatures.

Two doors lead into this module:

- the native constructors (``Claims``, ``Pointer``, ``EntityRef``, ``DeltaRef``, ``Bytes``).
  They refuse a native ``int`` (SPEC-1 section 4.1, ERRATA D14).
- ``claims_from_json``: the JSON debug profile parser (SPEC-1 section 4.2). It is the one
  place where an integer token becomes a float.

Both doors refuse and never repair (SPEC-4 section 2).
"""

from __future__ import annotations

import json
import math
from typing import Optional, Union

from . import cbor, ed25519
from .blake3 import blake3_256

MULTIHASH_PREFIX = "1e20"  # BLAKE3 multicodec 0x1e, digest length 32
AUTHOR_PREFIX = "ed25519:"

_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
_B64_VALUE = {ch: i for i, ch in enumerate(_B64)}
_HEX = frozenset("0123456789abcdef")


class DeltaError(ValueError):
    """Claims that the boundary refuses."""


# --------------------------------------------------------------------------------------------
# Field checks shared by both doors
# --------------------------------------------------------------------------------------------


def _text(value, what: str, non_empty: bool) -> str:
    if not isinstance(value, str):
        raise DeltaError("%s must be a string" % what)
    if non_empty and value == "":
        raise DeltaError("%s must be non-empty" % what)
    try:
        value.encode("utf-8")
    except UnicodeEncodeError as exc:
        raise DeltaError("%s is not valid Unicode (unpaired surrogate)" % what) from exc
    return value


def _number(value, what: str) -> float:
    """A native number: a finite ``float``. A ``bool`` and an ``int`` are refused."""
    if isinstance(value, bool) or not isinstance(value, float):
        raise DeltaError("%s must be a float (a native integer is refused, SPEC-1 section 4.1)" % what)
    if math.isnan(value) or math.isinf(value):
        raise DeltaError("%s must be finite" % what)
    return 0.0 if value == 0.0 else value  # -0.0 is the same number as +0.0


def is_lower_hex(value: str, length: int) -> bool:
    return isinstance(value, str) and len(value) == length and all(ch in _HEX for ch in value)


# --------------------------------------------------------------------------------------------
# The model
# --------------------------------------------------------------------------------------------


class EntityRef:
    __slots__ = ("id", "context")

    def __init__(self, id: str, context: Optional[str] = None):
        object.__setattr__(self, "id", _text(id, "entity ref id", False))
        if context is not None:
            context = _text(context, "context", True)
        object.__setattr__(self, "context", context)

    def __setattr__(self, name, value):
        raise AttributeError("EntityRef is immutable")

    def __repr__(self):
        return "EntityRef(%r, %r)" % (self.id, self.context)


class DeltaRef:
    __slots__ = ("delta", "context")

    def __init__(self, delta: str, context: Optional[str] = None):
        object.__setattr__(self, "delta", _text(delta, "delta ref delta", False))
        if context is not None:
            context = _text(context, "context", True)
        object.__setattr__(self, "context", context)

    def __setattr__(self, name, value):
        raise AttributeError("DeltaRef is immutable")

    def __repr__(self):
        return "DeltaRef(%r, %r)" % (self.delta, self.context)


class Bytes:
    __slots__ = ("mime", "value")

    def __init__(self, mime: str, value: bytes):
        object.__setattr__(self, "mime", _text(mime, "bytes mime", True))
        if not isinstance(value, (bytes, bytearray)):
            raise DeltaError("bytes value must be bytes")
        object.__setattr__(self, "value", bytes(value))

    def __setattr__(self, name, value):
        raise AttributeError("Bytes is immutable")

    def __repr__(self):
        return "Bytes(%r, %r)" % (self.mime, self.value)


Target = Union[str, float, bool, EntityRef, DeltaRef, Bytes]


def target_key(target) -> tuple:
    """A key that keeps the six target kinds apart. Python alone equates ``True`` with ``1.0``."""
    if isinstance(target, bool):
        return ("b", target)
    if isinstance(target, float):
        return ("n", target)
    if isinstance(target, str):
        return ("s", target)
    if isinstance(target, EntityRef):
        return ("e", target.id, target.context)
    if isinstance(target, DeltaRef):
        return ("d", target.delta, target.context)
    if isinstance(target, Bytes):
        return ("y", target.mime, target.value)
    raise DeltaError("not a target: %r" % (target,))


def _check_target(target):
    if isinstance(target, bool) or isinstance(target, (EntityRef, DeltaRef, Bytes)):
        return target
    if isinstance(target, str):
        return _text(target, "string primitive", False)
    if isinstance(target, float):
        return _number(target, "number primitive")
    if isinstance(target, int):
        raise DeltaError("a native integer is refused; write a float (SPEC-1 section 4.1, D14)")
    raise DeltaError("target must be string | number | boolean | EntityRef | DeltaRef | Bytes")


class Pointer:
    __slots__ = ("role", "target")

    def __init__(self, role: str, target):
        object.__setattr__(self, "role", _text(role, "role", True))
        object.__setattr__(self, "target", _check_target(target))

    def __setattr__(self, name, value):
        raise AttributeError("Pointer is immutable")

    def key(self) -> tuple:
        return (self.role,) + target_key(self.target)

    def __eq__(self, other):
        return isinstance(other, Pointer) and self.key() == other.key()

    def __hash__(self):
        return hash(self.key())

    def __repr__(self):
        return "Pointer(%r, %r)" % (self.role, self.target)


class Claims:
    __slots__ = ("timestamp", "valid_from", "valid_until", "author", "pointers")

    def __init__(self, timestamp, valid_from, author, pointers, valid_until=None):
        object.__setattr__(self, "timestamp", _number(timestamp, "timestamp"))
        object.__setattr__(self, "valid_from", _number(valid_from, "validFrom"))
        if valid_until is not None:
            valid_until = _number(valid_until, "validUntil")
            if not valid_until > self.valid_from:
                raise DeltaError("validUntil must be strictly greater than validFrom")
        object.__setattr__(self, "valid_until", valid_until)
        object.__setattr__(self, "author", _text(author, "author", True))
        if not isinstance(pointers, (list, tuple)):
            raise DeltaError("pointers must be an array")
        pointers = tuple(pointers)
        if len(pointers) == 0:
            raise DeltaError("a delta MUST contain at least one pointer")
        for pointer in pointers:
            if not isinstance(pointer, Pointer):
                raise DeltaError("each pointer must be a Pointer")
        object.__setattr__(self, "pointers", pointers)

    def __setattr__(self, name, value):
        raise AttributeError("Claims is immutable")

    def __eq__(self, other):
        return isinstance(other, Claims) and canonical_bytes(self) == canonical_bytes(other)

    def __hash__(self):
        return hash(canonical_bytes(self))

    def __repr__(self):
        return "Claims(%r)" % (claims_to_json(self),)


class Delta:
    """Claims with their content address, and an optional detached signature (hex)."""

    __slots__ = ("id", "claims", "sig")

    def __init__(self, id: str, claims: Claims, sig: Optional[str] = None):
        object.__setattr__(self, "id", id)
        object.__setattr__(self, "claims", claims)
        object.__setattr__(self, "sig", sig)

    def __setattr__(self, name, value):
        raise AttributeError("Delta is immutable")

    def __eq__(self, other):
        return isinstance(other, Delta) and self.id == other.id and self.sig == other.sig

    def __hash__(self):
        return hash((self.id, self.sig))

    def __repr__(self):
        return "Delta(%s)" % self.id


# --------------------------------------------------------------------------------------------
# Canonical bytes and identity (SPEC-1 section 4.1)
# --------------------------------------------------------------------------------------------


def target_to_cbor_value(target):
    if isinstance(target, EntityRef):
        value = {"id": target.id}
        if target.context is not None:
            value["context"] = target.context
        return value
    if isinstance(target, DeltaRef):
        value = {"delta": target.delta}
        if target.context is not None:
            value["context"] = target.context
        return value
    if isinstance(target, Bytes):
        return {"mime": target.mime, "value": target.value}
    return target


def claims_to_cbor_value(claims: Claims) -> dict:
    value = {
        "author": claims.author,
        "pointers": [{"role": p.role, "target": target_to_cbor_value(p.target)} for p in claims.pointers],
        "timestamp": claims.timestamp,
        "validFrom": claims.valid_from,
    }
    if claims.valid_until is not None:
        value["validUntil"] = claims.valid_until
    return value


def canonical_bytes(claims: Claims) -> bytes:
    return cbor.encode(claims_to_cbor_value(claims))


def content_address(data: bytes) -> str:
    """The multihash of ``data`` in lowercase hex: ``1e20`` and the BLAKE3-256 digest."""
    return MULTIHASH_PREFIX + blake3_256(data).hex()


def delta_id(claims: Claims) -> str:
    return content_address(canonical_bytes(claims))


def make_delta(claims: Claims, sig: Optional[str] = None) -> Delta:
    return Delta(delta_id(claims), claims, sig)


# --------------------------------------------------------------------------------------------
# base64url, unpadded and canonical (SPEC-1 section 4.2)
# --------------------------------------------------------------------------------------------


def b64u_encode(data: bytes) -> str:
    out = []
    for i in range(0, len(data), 3):
        chunk = data[i : i + 3]
        n = int.from_bytes(chunk + bytes(3 - len(chunk)), "big")
        chars = [_B64[(n >> shift) & 63] for shift in (18, 12, 6, 0)]
        out.append("".join(chars[: len(chunk) + 1]))
    return "".join(out)


def b64u_decode(text: str) -> bytes:
    if not isinstance(text, str):
        raise DeltaError("bytes value must be a base64url string")
    if len(text) % 4 == 1:
        raise DeltaError("base64url: a length of 1 modulo 4 is impossible")
    out = bytearray()
    for i in range(0, len(text), 4):
        group = text[i : i + 4]
        n = 0
        for ch in group:
            if ch not in _B64_VALUE:
                raise DeltaError("base64url: %r is outside the alphabet (no padding)" % ch)
            n = (n << 6) | _B64_VALUE[ch]
        if len(group) == 4:
            out += n.to_bytes(3, "big")
        elif len(group) == 3:
            if n & 0b11:
                raise DeltaError("base64url: the unused low bits of the last character must be zero")
            out += (n >> 2).to_bytes(2, "big")
        else:  # 2 characters
            if n & 0b1111:
                raise DeltaError("base64url: the unused low bits of the last character must be zero")
            out += (n >> 4).to_bytes(1, "big")
    return bytes(out)


# --------------------------------------------------------------------------------------------
# The JSON debug profile (SPEC-1 section 4.2)
# --------------------------------------------------------------------------------------------


def _refuse_constant(token):
    raise DeltaError("JSON: %s is not a number of the profile" % token)


def _parse_float(token):
    value = float(token)  # CPython's float() is correctly rounded (nearest, ties to even)
    if math.isinf(value):
        raise DeltaError("JSON: the number %s is not finite as an f64" % token)
    return value


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise DeltaError("JSON: the key %r repeats" % key)
        result[key] = value
    return result


def loads_profile(text: str):
    """Parse JSON text for the profile: no NaN, no Infinity, no overflow, no repeated key."""
    try:
        return json.loads(
            text,
            parse_constant=_refuse_constant,
            parse_float=_parse_float,
            object_pairs_hook=_unique_object,
        )
    except json.JSONDecodeError as exc:
        raise DeltaError("JSON: %s" % exc) from exc
    except ValueError as exc:
        # Python's int() refuses a token longer than 4300 digits (GUESSES.md G16).
        if isinstance(exc, DeltaError):
            raise
        raise DeltaError("JSON: %s" % exc) from exc


def json_number(value, what: str) -> float:
    """A number of a parsed JSON document. An integer token is a float spelling (D14)."""
    if isinstance(value, bool):
        raise DeltaError("%s must be a number" % what)
    if isinstance(value, int):
        try:
            value = float(value)  # correctly rounded; see GUESSES.md G6
        except OverflowError as exc:
            raise DeltaError("%s is not finite as an f64" % what) from exc
    if not isinstance(value, float):
        raise DeltaError("%s must be a number" % what)
    return _number(value, what)


def _closed(obj: dict, allowed, what: str) -> None:
    for key in obj:
        if key not in allowed:
            raise DeltaError("%s: the key %r is outside the profile" % (what, key))


def target_from_json(value):
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return _text(value, "string primitive", False)
    if isinstance(value, (int, float)):
        return json_number(value, "number primitive")
    if isinstance(value, dict):
        kinds = [key for key in ("id", "delta", "mime") if key in value]
        if len(kinds) > 1:
            raise DeltaError("target is ambiguous: it carries more than one of id / delta / mime")
        if not kinds:
            raise DeltaError("an object target must be an EntityRef, a DeltaRef or a Bytes literal")
        kind = kinds[0]
        if kind == "mime":
            _closed(value, ("mime", "value"), "bytes target")
            if "value" not in value:
                raise DeltaError("a bytes target requires a value")
            return Bytes(value["mime"], b64u_decode(value["value"]))
        _closed(value, (kind, "context"), "ref target")
        context = None
        if "context" in value:
            # A present context must be a non-empty string. An explicit null is malformed.
            context = _text(value["context"], "context", True)
        if kind == "id":
            return EntityRef(_text(value["id"], "entity ref id", False), context)
        return DeltaRef(_text(value["delta"], "delta ref delta", False), context)
    raise DeltaError("target must be string | number | boolean | EntityRef | DeltaRef | Bytes")


def pointer_from_json(value) -> Pointer:
    if not isinstance(value, dict):
        raise DeltaError("a pointer must be an object")
    _closed(value, ("role", "target"), "pointer")
    if "role" not in value or "target" not in value:
        raise DeltaError("a pointer carries role and target")
    return Pointer(_text(value["role"], "role", True), target_from_json(value["target"]))


def claims_from_json(value) -> Claims:
    """Claims from a parsed JSON document of the debug profile. Refuses; never repairs."""
    if not isinstance(value, dict):
        raise DeltaError("claims must be an object")
    _closed(value, ("timestamp", "validFrom", "validUntil", "author", "pointers"), "claims")
    for key in ("timestamp", "validFrom", "author", "pointers"):
        if key not in value:
            raise DeltaError("claims: %s is required" % key)
    pointers = value["pointers"]
    if not isinstance(pointers, list):
        raise DeltaError("pointers must be an array")
    valid_until = None
    if "validUntil" in value:
        valid_until = json_number(value["validUntil"], "validUntil")
    return Claims(
        timestamp=json_number(value["timestamp"], "timestamp"),
        valid_from=json_number(value["validFrom"], "validFrom"),
        valid_until=valid_until,
        author=_text(value["author"], "author", True),
        pointers=[pointer_from_json(p) for p in pointers],
    )


def target_to_json(target):
    if isinstance(target, EntityRef):
        out = {"id": target.id}
        if target.context is not None:
            out["context"] = target.context
        return out
    if isinstance(target, DeltaRef):
        out = {"delta": target.delta}
        if target.context is not None:
            out["context"] = target.context
        return out
    if isinstance(target, Bytes):
        return {"mime": target.mime, "value": b64u_encode(target.value)}
    return target


def claims_to_json(claims: Claims) -> dict:
    out = {"timestamp": claims.timestamp, "validFrom": claims.valid_from}
    if claims.valid_until is not None:
        out["validUntil"] = claims.valid_until
    out["author"] = claims.author
    out["pointers"] = [{"role": p.role, "target": target_to_json(p.target)} for p in claims.pointers]
    return out


# --------------------------------------------------------------------------------------------
# Claims from canonical bytes
# --------------------------------------------------------------------------------------------


def _cbor_number(value, what: str) -> float:
    if isinstance(value, bool) or not isinstance(value, float):
        raise DeltaError("%s must be a number" % what)
    return value


def _target_from_cbor(value):
    if isinstance(value, (bool, str, float)):
        return value
    if isinstance(value, dict):
        kinds = [key for key in ("id", "delta", "mime") if key in value]
        if len(kinds) != 1:
            raise DeltaError("a map target must carry exactly one of id / delta / mime")
        kind = kinds[0]
        if kind == "mime":
            _closed(value, ("mime", "value"), "bytes target")
            if "value" not in value or not isinstance(value["value"], bytes):
                raise DeltaError("a bytes target requires a byte-string value")
            return Bytes(value["mime"], value["value"])
        _closed(value, (kind, "context"), "ref target")
        context = value.get("context")
        if "context" in value:
            context = _text(context, "context", True)
        if kind == "id":
            return EntityRef(value["id"], context)
        return DeltaRef(value["delta"], context)
    raise DeltaError("target must be string | number | boolean | EntityRef | DeltaRef | Bytes")


def claims_from_cbor_value(value) -> Claims:
    if not isinstance(value, dict):
        raise DeltaError("claims must be a map")
    _closed(value, ("timestamp", "validFrom", "validUntil", "author", "pointers"), "claims")
    for key in ("timestamp", "validFrom", "author", "pointers"):
        if key not in value:
            raise DeltaError("claims: %s is required" % key)
    if not isinstance(value["pointers"], list):
        raise DeltaError("pointers must be an array")
    pointers = []
    for item in value["pointers"]:
        if not isinstance(item, dict):
            raise DeltaError("a pointer must be a map")
        _closed(item, ("role", "target"), "pointer")
        if "role" not in item or "target" not in item:
            raise DeltaError("a pointer carries role and target")
        pointers.append(Pointer(item["role"], _target_from_cbor(item["target"])))
    valid_until = None
    if "validUntil" in value:
        valid_until = _cbor_number(value["validUntil"], "validUntil")
    return Claims(
        timestamp=_cbor_number(value["timestamp"], "timestamp"),
        valid_from=_cbor_number(value["validFrom"], "validFrom"),
        valid_until=valid_until,
        author=value["author"],
        pointers=pointers,
    )


def claims_from_cbor(data: bytes) -> Claims:
    """Claims from their canonical bytes. The reader refuses every non-canonical spelling."""
    try:
        value = cbor.decode(data)
    except cbor.CborError as exc:
        raise DeltaError(str(exc)) from exc
    return claims_from_cbor_value(value)


# --------------------------------------------------------------------------------------------
# Signatures (SPEC-1 section 5)
# --------------------------------------------------------------------------------------------


def author_for_key(public: bytes) -> str:
    return AUTHOR_PREFIX + public.hex()


def author_public_key(author: str) -> Optional[bytes]:
    """The 32 key bytes that a signed author names, or None when the spelling is not exact."""
    if not author.startswith(AUTHOR_PREFIX):
        return None
    hex_part = author[len(AUTHOR_PREFIX) :]
    if not is_lower_hex(hex_part, 64):
        return None
    return bytes.fromhex(hex_part)


def sign_claims(claims: Claims, seed: bytes) -> Delta:
    """Sign the 34 raw id bytes. Refuses claims whose author is not the signing key."""
    public = ed25519.public_key(seed)
    if claims.author != author_for_key(public):
        raise DeltaError("refusing to sign: the author does not match the signing key")
    identity = delta_id(claims)
    signature = ed25519.sign(seed, bytes.fromhex(identity))
    return Delta(identity, claims, signature.hex())


def signature_verifies(identity: str, author: str, sig: str) -> bool:
    """The strict criterion over the raw id bytes, against the key that ``author`` names."""
    public = author_public_key(author)
    if public is None or not is_lower_hex(sig, 128) or not is_lower_hex(identity, 68):
        return False
    return ed25519.verify_strict(public, bytes.fromhex(identity), bytes.fromhex(sig))


def verify_delta(delta: Delta) -> str:
    """``"unsigned"``, ``"verified"`` or ``"invalid"``. The id is checked first (SPEC-1 section 5)."""
    if delta_id(delta.claims) != delta.id:
        return "invalid"
    if delta.sig is None:
        return "unsigned"
    return "verified" if signature_verifies(delta.id, delta.claims.author, delta.sig) else "invalid"


def admit(identity: str, claims: Claims, sig: Optional[str] = None) -> Delta:
    """The L1 validation of SPEC-4 section 2: the id recomputes, and a present signature verifies."""
    if delta_id(claims) != identity:
        raise DeltaError("the content address does not recompute from the claims")
    if sig is not None and not signature_verifies(identity, claims.author, sig):
        raise DeltaError("the signature does not verify")
    return Delta(identity, claims, sig)
