"""Schemas stored as deltas (SPEC-3 section 5, ERRATA-3 S3 and S6): publish and load.

A definition delta carries ``<prefix>.defines`` (to the schema entity, context ``definition``),
``<prefix>.name``, ``<prefix>.alg`` and ``<prefix>.term``: the hex of the canonical CBOR of the
body. The prefix is ``rhizomatic.hyperschema`` for a HyperSchema and ``rhizomatic.schema`` for a
resolution Schema.
"""

from __future__ import annotations

from typing import Iterable, Optional

from . import cbor
from .delta import Claims, Delta, EntityRef, Pointer, make_delta
from .eval import EvalError, evaluate
from .registry import parse_reading, schema_hash, term_hash
from .term import parse_term

VOCAB_PREFIX = "rhizomatic"
HYPER = VOCAB_PREFIX + ".hyperschema"
SCHEMA = VOCAB_PREFIX + ".schema"

# SPEC-3 section 5: the one hand-specified schema, and its S6 twin (the same gather idiom).
BOOTSTRAP_BODY = parse_term(
    {
        "op": "group",
        "key": "byTargetContext",
        "in": {
            "op": "select",
            "pred": {"hasPointer": {"targetEntity": {"var": "root"}}},
            "in": {"op": "mask", "policy": "drop", "in": "input"},
        },
    }
)
HYPERSCHEMA_SCHEMA = VOCAB_PREFIX + ".HyperSchemaSchema"
SCHEMA_SCHEMA = VOCAB_PREFIX + ".SchemaSchema"


def definition_claims(prefix: str, entity: str, name: str, body, author: str, timestamp: float) -> Claims:
    if prefix == SCHEMA:
        blob = cbor.encode({k: body[k] for k in ("props", "default") if k in body})  # G31
    else:
        blob = cbor.encode(body)
    return Claims(
        timestamp,
        timestamp,
        author,
        [
            Pointer(prefix + ".defines", EntityRef(entity, "definition")),
            Pointer(prefix + ".name", name),
            Pointer(prefix + ".alg", 1.0),
            Pointer(prefix + ".term", blob.hex()),
        ],
    )


def _fields(delta: Delta, prefix: str):
    """The name, alg and term blob of a definition delta. Each role exactly once (G39)."""
    found = {}
    for pointer in delta.claims.pointers:
        for field in ("name", "alg", "term"):
            if pointer.role == prefix + "." + field:
                if field in found:
                    raise EvalError("a definition repeats %s.%s" % (prefix, field))
                found[field] = pointer.target
    if set(found) != {"name", "alg", "term"}:
        raise EvalError("a definition lacks a name, an alg or a term")
    if found["alg"] != 1.0 or isinstance(found["alg"], bool):
        raise EvalError("a definition names an alg other than 1")
    if not isinstance(found["name"], str) or not isinstance(found["term"], str):
        raise EvalError("a definition's name and term are strings")
    return found


def _load(prefix: str, deltas: Iterable[Delta], entity: str, now: Optional[float]):
    view = evaluate(BOOTSTRAP_BODY, deltas, now=now, root=entity)
    entries = list(view.props.get("definition", {}).values())
    # ERRATA-3 S3: the latest by claimed timestamp; equal timestamps take the ascending id.
    # SPEC-3 section 5: the .defines pointer itself targets the entity, context "definition" (G46).
    entries = [e for e in entries if any(
        p.role == prefix + ".defines" and isinstance(p.target, EntityRef)
        and p.target.id == entity and p.target.context == "definition"
        for p in e.delta.claims.pointers)]
    if not entries:
        return None
    entries.sort(key=lambda e: (-e.delta.claims.timestamp, e.delta.id))
    chosen = entries[0].delta
    found = _fields(chosen, prefix)
    try:
        blob = bytes.fromhex(found["term"])
    except ValueError as exc:
        raise EvalError("a definition's term is not hex") from exc
    if blob.hex() != found["term"]:
        raise EvalError("a definition's term is not lowercase hex")
    value = cbor.decode(blob)  # the strict reader refuses every non-canonical spelling
    return found["name"], value, chosen


def load_hyperschema(deltas: Iterable[Delta], entity: str, now: Optional[float] = None):
    """``{name, alg, body}`` and the body's term hash, or None when no definition survives."""
    loaded = _load(HYPER, deltas, entity, now)
    if loaded is None:
        return None
    name, value, _ = loaded
    body = parse_term(value)
    if cbor.encode(body) != cbor.encode(value):
        raise EvalError("the stored term is not in normal form")
    return {"name": name, "alg": 1.0, "body": body}, term_hash(body)


def load_schema(deltas: Iterable[Delta], entity: str, now: Optional[float] = None):
    """A resolution Schema ``{name, alg, props?, default}`` and its hash, or None."""
    loaded = _load(SCHEMA, deltas, entity, now)
    if loaded is None:
        return None
    name, value, _ = loaded
    if not isinstance(value, dict) or "name" in value or "alg" in value:
        raise EvalError("a stored Schema blob holds props and default only")
    schema = parse_reading(value)
    schema = dict(schema, name=name, alg=1.0)
    return schema, schema_hash(schema)
