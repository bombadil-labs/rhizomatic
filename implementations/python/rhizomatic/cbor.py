"""Canonical CBOR for the Rhizomatic profile (SPEC-1 section 4.1, RFC 8949 section 4.2.1).

The profile holds six kinds of item: text string, byte string, float, boolean, array, and a map
with text-string keys. It holds no integer, no tag, no null and no indefinite length.

Host types: ``str``, ``bytes``, ``float``, ``bool``, ``list`` or ``tuple``, and ``dict``.
A Python ``int`` is refused (SPEC-1 section 4.1, the host-boundary numeric policy, ERRATA D14).
"""

from __future__ import annotations

import math
import struct

# ERRATA D17: an item nested more than 256 levels below the outermost item is refused.
MAX_DEPTH = 256

ERR_EOF = "cbor: unexpected end of input"
ERR_DEPTH = "cbor: nesting depth exceeded"


class CborError(ValueError):
    """A value that the profile cannot encode, or bytes that the profile reader refuses."""


# --------------------------------------------------------------------------------------------
# Encoder
# --------------------------------------------------------------------------------------------


def _head(major: int, n: int) -> bytes:
    """The shortest head for major type ``major`` with the argument ``n``."""
    base = major << 5
    if n < 24:
        return bytes([base | n])
    if n < 0x100:
        return bytes([base | 24, n])
    if n < 0x10000:
        return bytes([base | 25]) + n.to_bytes(2, "big")
    if n < 0x100000000:
        return bytes([base | 26]) + n.to_bytes(4, "big")
    return bytes([base | 27]) + n.to_bytes(8, "big")


def encode_float(x: float) -> bytes:
    """Shortest of float16 / float32 / float64 that holds ``x`` exactly. ``-0.0`` becomes ``+0.0``."""
    if not isinstance(x, float):
        raise CborError("cbor: a number must be a float")
    if math.isnan(x) or math.isinf(x):
        raise CborError("cbor: NaN and Infinity are outside the profile")
    if x == 0.0:
        x = 0.0  # -0.0 normalizes to +0.0
    for fmt, lead in ((">e", b"\xf9"), (">f", b"\xfa")):
        try:
            packed = struct.pack(fmt, x)
        except OverflowError:
            continue
        if struct.unpack(fmt, packed)[0] == x:
            return lead + packed
    return b"\xfb" + struct.pack(">d", x)


def encode_text(s: str) -> bytes:
    if not isinstance(s, str):
        raise CborError("cbor: a text string must be a str")
    try:
        raw = s.encode("utf-8")  # strict: a lone surrogate is refused, nothing is normalized
    except UnicodeEncodeError as exc:
        raise CborError("cbor: text is not valid Unicode") from exc
    return _head(3, len(raw)) + raw


def encode(value) -> bytes:
    """Canonical bytes of ``value``."""
    out = bytearray()
    _encode_into(value, out, 0)
    return bytes(out)


def _encode_into(value, out: bytearray, depth: int) -> None:
    if depth > MAX_DEPTH:
        raise CborError(ERR_DEPTH)
    # bool first: in Python, bool is a subclass of int.
    if value is True:
        out += b"\xf5"
    elif value is False:
        out += b"\xf4"
    elif isinstance(value, float):
        out += encode_float(value)
    elif isinstance(value, str):
        out += encode_text(value)
    elif isinstance(value, (bytes, bytearray)):
        out += _head(2, len(value))
        out += value
    elif isinstance(value, (list, tuple)):
        out += _head(4, len(value))
        for item in value:
            _encode_into(item, out, depth + 1)
    elif isinstance(value, dict):
        entries = []
        for key, item in value.items():
            entries.append((encode_text(key), item))
        # RFC 8949 section 4.2.1: bytewise lexicographic order of the encoded keys.
        entries.sort(key=lambda entry: entry[0])
        out += _head(5, len(entries))
        for encoded_key, item in entries:
            out += encoded_key
            _encode_into(item, out, depth + 1)
    elif isinstance(value, int):
        raise CborError("cbor: an integer is outside the profile; numbers are floats only")
    else:
        raise CborError("cbor: %s is outside the profile" % type(value).__name__)


# --------------------------------------------------------------------------------------------
# Reader
# --------------------------------------------------------------------------------------------


def decode(data: bytes):
    """Read exactly one canonical item. Refuses every byte string that ``encode`` cannot emit."""
    if not isinstance(data, (bytes, bytearray)):
        raise CborError("cbor: input must be bytes")
    data = bytes(data)
    item, pos = _read(data, 0, 0)
    if pos != len(data):
        raise CborError("cbor: trailing bytes after the item")
    return item


def _need(data: bytes, pos: int, n: int) -> None:
    if n > len(data) - pos:
        raise CborError(ERR_EOF)


def _read_argument(data: bytes, pos: int, info: int):
    """The length argument of a string, array or map head. Returns (value, next position)."""
    if info < 24:
        return info, pos
    if info == 24:
        _need(data, pos, 1)
        n = data[pos]
        if n < 24:
            raise CborError("cbor: length head is not the shortest form")
        return n, pos + 1
    if info == 25:
        _need(data, pos, 2)
        n = int.from_bytes(data[pos : pos + 2], "big")
        if n < 0x100:
            raise CborError("cbor: length head is not the shortest form")
        return n, pos + 2
    if info == 26:
        _need(data, pos, 4)
        n = int.from_bytes(data[pos : pos + 4], "big")
        if n < 0x10000:
            raise CborError("cbor: length head is not the shortest form")
        return n, pos + 4
    if info == 27:
        _need(data, pos, 8)
        n = int.from_bytes(data[pos : pos + 8], "big")
        if n < 0x100000000:
            raise CborError("cbor: length head is not the shortest form")
        return n, pos + 8
    if info == 31:
        raise CborError("cbor: an indefinite length is outside the profile")
    raise CborError("cbor: reserved additional information")


def _read(data: bytes, pos: int, depth: int):
    if depth > MAX_DEPTH:
        raise CborError(ERR_DEPTH)
    _need(data, pos, 1)
    initial = data[pos]
    pos += 1
    major = initial >> 5
    info = initial & 0x1F

    if major == 7:
        if info == 20:
            return False, pos
        if info == 21:
            return True, pos
        if info in (25, 26, 27):
            size, fmt = {25: (2, ">e"), 26: (4, ">f"), 27: (8, ">d")}[info]
            _need(data, pos, size)
            raw = data[pos : pos + size]
            value = struct.unpack(fmt, raw)[0]
            if math.isnan(value) or math.isinf(value):
                raise CborError("cbor: NaN and Infinity are outside the profile")
            # The canonical encoder never emits -0.0 or a float that a shorter width holds.
            if encode_float(value) != data[pos - 1 : pos + size]:
                raise CborError("cbor: float is not in the canonical form")
            return value, pos + size
        raise CborError("cbor: simple value is outside the profile")

    if major in (0, 1):
        raise CborError("cbor: an integer is outside the profile; numbers are floats only")
    if major == 6:
        raise CborError("cbor: a tag is outside the profile")

    n, pos = _read_argument(data, pos, info)

    if major == 2:
        _need(data, pos, n)
        return data[pos : pos + n], pos + n

    if major == 3:
        _need(data, pos, n)
        try:
            # The strict "utf-8" codec keeps a leading U+FEFF and refuses malformed bytes
            # (ERRATA D18). It replaces nothing and normalizes nothing.
            text = data[pos : pos + n].decode("utf-8")
        except UnicodeDecodeError as exc:
            raise CborError("cbor: text string is not valid UTF-8") from exc
        return text, pos + n

    if major == 4:
        items = []
        # No reservation from the advertised count: each item is read before it is stored.
        for _ in range(n):
            item, pos = _read(data, pos, depth + 1)
            items.append(item)
        return items, pos

    # major == 5
    result = {}
    previous_key = None
    for _ in range(n):
        key_start = pos
        key, pos = _read(data, pos, depth + 1)
        if not isinstance(key, str):
            raise CborError("cbor: a map key must be a text string")
        encoded_key = data[key_start:pos]
        if previous_key is not None and not previous_key < encoded_key:
            raise CborError("cbor: map keys are not in canonical order, or a key repeats")
        previous_key = encoded_key
        value, pos = _read(data, pos, depth + 1)
        result[key] = value
    return result, pos
