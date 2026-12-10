"""Aliases (SPEC-9, PROPOSAL): the `aliased` StrMatch closure and relation signatures."""

from __future__ import annotations

from typing import Dict

from . import cbor
from .delta import Delta, EntityRef
from .eval import Context, holds, negated_ids

PREFIX = "rhizomatic.alias"
FRAGMENT = PREFIX + ".fragment"
SLOT = PREFIX + ".slot"
CONCEPT = PREFIX + ".concept"


def closure(node, ambient: Dict[str, Delta], ctx: Context = None) -> list:
    """SPEC-9 section 4.1: the closure of an aliased node over the ambient input, sorted."""
    ctx = ctx or Context(ambient)
    trusted = list(ambient.values())
    if "trust" in node:
        trusted = [d for d in trusted if holds(node["trust"], d, ctx)]
    by_id = {d.id: d for d in trusted}
    negated = negated_ids(by_id, trusted)
    survivors = [d for d in trusted if d.id not in negated]
    pairs = set()
    slot_concepts = set()
    for delta in survivors:
        fragments = [p.target for p in delta.claims.pointers if p.role == FRAGMENT and isinstance(p.target, str)]
        slots = [p.target.id for p in delta.claims.pointers if p.role == SLOT and isinstance(p.target, EntityRef)]
        concepts = [p.target.id for p in delta.claims.pointers if p.role == CONCEPT and isinstance(p.target, EntityRef)]
        if fragments and slots:  # a well-formed mapping claim; GUESSES.md G40 on contexts
            for f in fragments:
                for s in slots:
                    pairs.add((f, s))
        if slots and concepts:  # a slot declaration
            for s in slots:
                for c in concepts:
                    slot_concepts.add((s, c))
    if "via" in node:
        pairs = {(f, s) for f, s in pairs if (s, node["via"]) in slot_concepts}
    name = node["name"]
    sigma = {s for f, s in pairs if f == name}
    out = {name} | {f for f, s in pairs if s in sigma}
    return sorted(out, key=lambda s: s.encode("utf-8"))


def alias_hook(node, ctx: Context):
    """The evaluator's alias hook: the closure as a set, cached per node within one evaluation."""
    cache = ctx.__dict__.setdefault("_alias_cache", {}) if hasattr(ctx, "__dict__") else {}
    key = cbor.encode(node)
    if key not in cache:
        cache[key] = set(closure(node, ctx.ambient, ctx))
    return cache[key]


def relation_signature(delta: Delta) -> bytes:
    """SPEC-9 section 5: the sorted [role, context?] pairs of the EntityRef pointers, as CBOR."""
    pairs = []
    for pointer in delta.claims.pointers:
        if isinstance(pointer.target, EntityRef):
            pair = [pointer.role] if pointer.target.context is None else [pointer.role, pointer.target.context]
            pairs.append(cbor.encode(pair))
    pairs.sort()
    return cbor.encode([cbor.decode(p) for p in pairs])
