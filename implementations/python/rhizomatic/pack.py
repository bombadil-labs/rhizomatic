"""The L0 pack (SPEC-8): a delta set as one canonical CBOR item, and its rehydration.

A pack is ``{version, strings, envelopes, members, loose}``. Manifests (``rhizomatic.txn``,
SPEC-1 section 9) stay hydrated in ``envelopes``. A delta that a stored manifest claims is
stored once in ``members``, dehydrated against the lexicographically first claiming manifest.
Every other delta is stored hydrated in ``loose``.

``unpack`` rebuilds each delta, checks that its id recomputes (SPEC-8 section 4), and refuses a
pack that is not the canonical pack of the set it holds (GUESSES.md G19).
"""

from __future__ import annotations

from typing import Iterable, List

from . import cbor
from .delta import (
    Bytes,
    Claims,
    Delta,
    DeltaError,
    DeltaRef,
    EntityRef,
    Pointer,
    content_address,
    delta_id,
)

VERSION = 2.0
VOCAB_PREFIX = "rhizomatic"
TXN_MEMBER = VOCAB_PREFIX + ".txn.member"


class PackError(ValueError):
    """A pack that the reader refuses, or a delta set that the packer cannot store."""


def is_manifest(delta: Delta) -> bool:
    """SPEC-8 section 3.1: at least one ``rhizomatic.txn.member`` pointer with a DeltaRef target."""
    return any(p.role == TXN_MEMBER and isinstance(p.target, DeltaRef) for p in delta.claims.pointers)


def _claimed_ids(manifest: Delta):
    return {p.target.delta for p in manifest.claims.pointers if p.role == TXN_MEMBER and isinstance(p.target, DeltaRef)}


def _utf8_key(text: str) -> bytes:
    return text.encode("utf-8")


def _deduplicate(deltas: Iterable[Delta]) -> List[Delta]:
    by_id = {}
    for delta in deltas:
        if delta_id(delta.claims) != delta.id:
            raise PackError("pack: a delta's id does not recompute from its claims")
        seen = by_id.get(delta.id)
        if seen is not None and seen.sig != delta.sig:
            # GUESSES.md G23: two copies of one delta that disagree on the signature.
            raise PackError("pack: two copies of one delta carry different signatures")
        by_id[delta.id] = delta
    return [by_id[key] for key in sorted(by_id)]


def _round_trips(member: float, manifest: float) -> bool:
    """SPEC-8 section 3.1: the reader rebuilds ``manifest + dt`` in f64. The comparison is
    numeric, so -0.0 equals 0.0, and an infinite sum never matches (GUESSES.md G21)."""
    return manifest + (member - manifest) == member


def pack(deltas: Iterable[Delta]) -> bytes:
    """The canonical pack bytes of a delta set."""
    ordered = _deduplicate(deltas)
    manifests = [d for d in ordered if is_manifest(d)]
    manifest_ids = [m.id for m in manifests]  # already in id order
    claimers = {}
    for manifest in manifests:
        for member in _claimed_ids(manifest):
            claimers.setdefault(member, []).append(manifest.id)
    manifest_by_id = {m.id: m for m in manifests}
    members = []
    loose = []
    for delta in ordered:
        if delta.id in manifest_ids:
            continue  # envelopes win (SPEC-8 section 3.1)
        first = min(claimers[delta.id]) if delta.id in claimers else None
        # SPEC-8 section 3.1 (ERRATA-8 P6): a member whose dt does not give back its timestamp
        # is stored loose. Only the first claiming manifest counts.
        if first is not None and _round_trips(delta.claims.timestamp, manifest_by_id[first].claims.timestamp):
            members.append((delta, first))
        else:
            loose.append(delta)

    strings = set()
    for delta in ordered:
        strings.add(delta.id)
        strings.add(delta.claims.author)
        if delta.sig is not None:
            strings.add(delta.sig)
        for pointer in delta.claims.pointers:
            strings.add(pointer.role)
            target = pointer.target
            if isinstance(target, EntityRef):
                strings.add(target.id)
            elif isinstance(target, DeltaRef):
                strings.add(target.delta)
            elif isinstance(target, Bytes):
                strings.add(target.mime)
            elif isinstance(target, str):
                strings.add(target)
            if isinstance(target, (EntityRef, DeltaRef)) and target.context is not None:
                strings.add(target.context)
    table = sorted(strings, key=_utf8_key)  # raw UTF-8 bytes, not encoded-key order (SPEC-8 section 3)
    index = {text: float(i) for i, text in enumerate(table)}
    by_id = {d.id: d for d in ordered}

    def pointers(delta):
        out = []
        for pointer in delta.claims.pointers:
            record = {"r": index[pointer.role]}
            target = pointer.target
            if isinstance(target, EntityRef):
                record["e"] = index[target.id]
            elif isinstance(target, DeltaRef):
                record["d"] = index[target.delta]
            elif isinstance(target, Bytes):
                record["m"] = index[target.mime]
                record["y"] = target.value
            elif isinstance(target, bool):  # before float: Python's bool is an int
                record["b"] = target
            elif isinstance(target, float):
                record["n"] = target
            else:
                record["s"] = index[target]
            if isinstance(target, (EntityRef, DeltaRef)) and target.context is not None:
                record["c"] = index[target.context]
            out.append(record)
        return out

    def hydrated(delta):
        claims = delta.claims
        record = {
            "a": index[claims.author],
            "i": index[delta.id],
            "t": claims.timestamp,
            "f": claims.valid_from,
            "p": pointers(delta),
        }
        if claims.valid_until is not None:
            record["u"] = claims.valid_until
        if delta.sig is not None:
            record["s"] = index[delta.sig]
        return record

    def dehydrated(delta, manifest_id):
        claims = delta.claims
        envelope = by_id[manifest_id].claims
        record = {
            "m": float(manifest_ids.index(manifest_id)),  # GUESSES.md G18
            "i": index[delta.id],
            "p": pointers(delta),
            "f": claims.valid_from,
        }
        if claims.author != envelope.author:
            record["a"] = index[claims.author]
        dt = claims.timestamp - envelope.timestamp
        if dt != 0.0:
            record["dt"] = dt
        if claims.valid_until is not None:
            record["u"] = claims.valid_until
        if delta.sig is not None:
            record["s"] = index[delta.sig]
        return record

    value = {
        "version": VERSION,
        "strings": table,
        "envelopes": [hydrated(m) for m in manifests],
        "members": [dehydrated(d, m) for d, m in members],
        "loose": [hydrated(d) for d in loose],
    }
    return cbor.encode(value)


def pack_id(data: bytes) -> str:
    return content_address(data)


# --------------------------------------------------------------------------------------------
# The reader
# --------------------------------------------------------------------------------------------


def _index(key: str, value, size: int) -> int:
    """GUESSES.md G20: a whole number in range, or the error ``pack: <key> index out of range``."""
    if isinstance(value, bool) or not isinstance(value, float) or not value.is_integer():
        raise PackError("pack: %s index out of range" % key)
    if not 0 <= value < size:
        raise PackError("pack: %s index out of range" % key)
    return int(value)


def _map(value, required, optional, what):
    if not isinstance(value, dict):
        raise PackError("pack: %s must be a map" % what)
    for key in value:
        if key not in required and key not in optional:
            raise PackError("pack: %s carries the unknown key %r" % (what, key))
    for key in required:
        if key not in value:
            raise PackError("pack: %s lacks the key %r" % (what, key))
    return value


def _number(value, key):
    if isinstance(value, bool) or not isinstance(value, float):
        raise PackError("pack: %s must be a number" % key)
    return value


def unpack(data: bytes) -> List[Delta]:
    """The deltas of a pack, in id order. Refuses a pack that is not canonical (G19)."""
    try:
        top = cbor.decode(data)
    except cbor.CborError as exc:
        raise PackError(str(exc)) from exc
    top = _map(top, ("version", "strings", "envelopes", "members", "loose"), (), "pack")
    if top["version"] != VERSION or isinstance(top["version"], bool):
        raise PackError("pack: unknown version")
    strings = top["strings"]
    if not isinstance(strings, list) or not all(isinstance(s, str) for s in strings):
        raise PackError("pack: strings must be an array of text strings")
    for section in ("envelopes", "members", "loose"):
        if not isinstance(top[section], list):
            raise PackError("pack: %s must be an array" % section)
    size = len(strings)

    def text(key, value):
        return strings[_index(key, value, size)]

    def read_pointers(value):
        if not isinstance(value, list):
            raise PackError("pack: p must be an array")
        out = []
        for item in value:
            kinds = [k for k in ("e", "d", "s", "n", "b", "y") if k in item] if isinstance(item, dict) else []
            if len(kinds) != 1:
                raise PackError("pack: a pointer record carries exactly one target kind")
            kind = kinds[0]
            if kind == "y":
                _map(item, ("r", "m", "y"), (), "pointer record")
            elif kind in ("e", "d"):
                _map(item, ("r", kind), ("c",), "pointer record")
            else:
                _map(item, ("r", kind), (), "pointer record")
            role = None
            target = None
            context = None
            for key, field in item.items():  # wire order: the checks run in map-key order (G20)
                if key == "r":
                    role = text("r", field)
                elif key == "c":
                    context = text("c", field)
                elif key in ("e", "d", "s"):
                    target = text(key, field)
                elif key == "m":
                    target = text("m", field)
                elif key == "n":
                    target = _number(field, "n")
                elif key == "b":
                    if not isinstance(field, bool):
                        raise PackError("pack: b must be a boolean")
                    target = field
            try:
                if kind == "e":
                    target = EntityRef(target, context)
                elif kind == "d":
                    target = DeltaRef(target, context)
                elif kind == "y":
                    if not isinstance(item["y"], bytes):
                        raise PackError("pack: y must be a byte string")
                    target = Bytes(target, item["y"])
                out.append(Pointer(role, target))
            except DeltaError as exc:
                raise PackError("pack: %s" % exc) from exc
        return out

    def read_fields(record, envelope=None):
        """Resolve each field in wire order. ``envelope`` is set for a MemberRecord."""
        fields = {}
        for key, value in record.items():
            if key in ("a", "i", "s"):
                fields[key] = text(key, value)
            elif key in ("t", "f", "u", "dt"):
                fields[key] = _number(value, key)
            elif key == "p":
                fields[key] = read_pointers(value)
            elif key == "m":
                fields[key] = _index("m", value, len(envelopes))
        return fields

    def build(fields, author, timestamp):
        try:
            claims = Claims(
                timestamp=timestamp,
                valid_from=fields["f"],
                valid_until=fields.get("u"),
                author=author,
                pointers=fields["p"],
            )
        except DeltaError as exc:
            raise PackError("pack: %s" % exc) from exc
        if delta_id(claims) != fields["i"]:
            raise PackError("pack: a record does not rehydrate to its id")
        return Delta(fields["i"], claims, fields.get("s"))

    envelopes = []
    for record in top["envelopes"]:
        record = _map(record, ("a", "i", "t", "f", "p"), ("u", "s"), "record")
        fields = read_fields(record)
        envelopes.append(build(fields, fields["a"], fields["t"]))
    result = list(envelopes)
    for record in top["members"]:
        record = _map(record, ("m", "i", "p", "f"), ("a", "dt", "u", "s"), "member record")
        fields = read_fields(record)
        envelope = envelopes[fields["m"]].claims
        author = fields.get("a", envelope.author)
        timestamp = envelope.timestamp + fields.get("dt", 0.0)
        result.append(build(fields, author, timestamp))
    for record in top["loose"]:
        record = _map(record, ("a", "i", "t", "f", "p"), ("u", "s"), "record")
        fields = read_fields(record)
        result.append(build(fields, fields["a"], fields["t"]))

    if pack(result) != bytes(data):
        raise PackError("pack: the bytes are not the canonical pack of the set they hold")
    return sorted(result, key=lambda d: d.id)
