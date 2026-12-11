"""Resolution (SPEC-5): a Schema collapses each HView property into a View value.

A View is ``primitive | {"mime", "value"} | list | dict``. ``ABSENT`` marks a property that
resolves to nothing; ``resolve_view`` omits it.
"""

from __future__ import annotations

import math
from functools import cmp_to_key

from . import cbor
from .delta import Bytes, DeltaRef, EntityRef
from .eval import Context, EvalError, HView, holds, order_key

ABSENT = object()

# SPEC-5 section 3, ERRATA-5 R11: a reading order has no alias closure.
ALIASED_READING_ORDER = "aliased is not allowed in a reading order (ERRATA-5 R11)"


def _order_preds(order, out):
    if isinstance(order, dict) and "byPred" in order:
        out.append(order["byPred"]["pred"])
        _order_preds(order["byPred"]["then"], out)
    elif isinstance(order, dict) and "chain" in order:
        for each in order["chain"]:
            _order_preds(each, out)


def _policy_preds(policy, out):
    if "absentAs" in policy:
        _policy_preds(policy["absentAs"]["then"], out)
    for arm in ("pick", "all", "conflicts"):
        if arm in policy:
            _order_preds(policy[arm]["order"], out)


def reading_preds(schema):
    """The byPred predicates of a reading's orders: the properties in ascending name order (UTF-8
    bytes, the canonical string order), then the default (SPEC-17 section 5)."""
    out = []
    props = schema.get("props", {})
    for name in sorted(props, key=lambda n: n.encode("utf-8")):
        _policy_preds(props[name], out)
    _policy_preds(schema["default"], out)
    return out


def _holds_aliased(pred) -> bool:
    if not isinstance(pred, dict):
        return False
    if "hasPointer" in pred:
        return any(isinstance(pred["hasPointer"].get(k), dict) and "aliased" in pred["hasPointer"][k]
                   for k in ("role", "context"))
    for arm in ("and", "or"):
        if arm in pred:
            return any(_holds_aliased(p) for p in pred[arm])
    if "not" in pred:
        return _holds_aliased(pred["not"])
    return False


def _refuse_aliased(preds):
    if any(_holds_aliased(p) for p in preds):
        raise EvalError(ALIASED_READING_ORDER)


def refuse_aliased_reading(schema):
    """The refusal depends on the reading alone, never on the entries (ERRATA-5 R11)."""
    _refuse_aliased(reading_preds(schema))


def registered_reading(registry, ref):
    """The reading that an expand names, or None when the registry does not hold it."""
    if registry is None or ref is None:
        return None
    if isinstance(ref, dict):
        return registry.readings_by_hash.get(ref["pinned"])
    found = registry.readings_by_name.get(ref)
    return None if found is None else found[1]


def refuse_aliased_readings(term, registry, seen=None):
    """Check every reading that a resolve applies, before it evaluates anything: its own, and the
    reading of each expand it reaches through the registry (ERRATA-5 R11)."""
    seen = set() if seen is None else seen
    if term == "input":
        return
    op = term["op"]
    if op == "resolve":
        refuse_aliased_reading(term["schema"])
    if op == "expand":
        reading = registered_reading(registry, term.get("reading"))
        if reading is not None:
            refuse_aliased_reading(reading)
    if op in ("expand", "fix"):
        ref = term["schema"]
        key = ("pinned", ref["pinned"]) if isinstance(ref, dict) else ("name", ref)
        body = None if registry is None else registry._lookup(ref)
        if key not in seen and body is not None:
            seen.add(key)
            refuse_aliased_readings(body, registry, seen)
    for key in ("in", "left", "right"):
        if key in term:
            refuse_aliased_readings(term[key], registry, seen)


def _render_target(entry, index, pointer, ctx: Context):
    if index in entry.expansions:
        child, reading = entry.expansions[index]
        if reading is None:
            # SPEC-5 section 4: no fallback to the parent's Schema.
            raise EvalError("this expansion names no reading; a legacy expand cannot resolve")
        return resolve_view(ctx.registry.reading(reading), child, ctx)
    target = pointer.target
    if isinstance(target, EntityRef):
        return target.id
    if isinstance(target, DeltaRef):
        return target.delta
    if isinstance(target, Bytes):
        return {"mime": target.mime, "value": target.value}
    return target


def candidate(entry, root: str, ctx: Context):
    """SPEC-5 section 2.1: the value that a policy adjudicates for one HVEntry."""
    rendered = []
    for index, pointer in enumerate(entry.delta.claims.pointers):
        target = pointer.target
        if isinstance(target, EntityRef) and target.id == root:
            continue  # a filing pointer is the edge's address, not its payload (GUESSES.md G36)
        rendered.append((pointer.role, _render_target(entry, index, pointer, ctx)))
    if not rendered:
        return True
    if len(rendered) == 1:
        return rendered[0][1]
    out = {}
    for role, value in rendered:
        if role in out:
            if isinstance(out[role], _Multi):
                out[role].append(value)
            else:
                out[role] = _Multi([out[role], value])
        else:
            out[role] = value
    return {k: (list(v) if isinstance(v, _Multi) else v) for k, v in out.items()}


class _Multi(list):
    """Values of one role repeated within one delta, in authored order."""


def _is_primitive(value) -> bool:
    return isinstance(value, (bool, float, str))


def _key_for(order, entry, ctx: Context, root: str):
    """A sort key for one order; ``None`` for lexById (the structural last resort)."""
    if order == "lexById":
        return (entry.delta.id,)
    if "byTimestamp" in order or "byValidFrom" in order:
        arm = "byTimestamp" if "byTimestamp" in order else "byValidFrom"
        value = entry.delta.claims.timestamp if arm == "byTimestamp" else entry.delta.claims.valid_from
        return (-value if order[arm] == "desc" else value,)
    if "byAuthorRank" in order:
        ranks = order["byAuthorRank"]
        author = entry.delta.claims.author
        return (ranks.index(author) if author in ranks else len(ranks),)
    if "byPred" in order:
        matched = holds(order["byPred"]["pred"], entry.delta, ctx.at(root))
        return (0 if matched else 1,) + _key_for(order["byPred"]["then"], entry, ctx, root)
    key = ()
    for member in order["chain"]:
        key += _key_for(member, entry, ctx, root)
    return key


def sort_entries(order, entries, ctx: Context, root: str):
    """Order the candidates; every order ends in the implicit ascending-id tiebreak."""
    return sorted(entries, key=lambda e: _key_for(order, e, ctx, root) + (e.delta.id,))


def _canonical(value) -> bytes:
    return cbor.encode(value)


def apply_policy(policy, entries, root: str, ctx: Context):
    """SPEC-5 section 2 ``applyPolicy``: one property's candidates to a View value or ABSENT."""
    preds = []
    _policy_preds(policy, preds)
    _refuse_aliased(preds)  # ERRATA-5 R11: before any entry, so also with none
    entries = list(entries)
    if "absentAs" in policy:
        inner = apply_policy(policy["absentAs"]["then"], entries, root, ctx)
        # GUESSES.md G35: absentAs fires for an empty property only.
        if not entries:
            return policy["absentAs"]["const"]
        return inner
    if "pick" in policy:
        ordered = sort_entries(policy["pick"]["order"], entries, ctx, root)
        return candidate(ordered[0], root, ctx) if ordered else ABSENT
    if "all" in policy:
        ordered = sort_entries(policy["all"]["order"], entries, ctx, root)
        values = [candidate(e, root, ctx) for e in ordered]
        if policy["all"].get("distinct"):
            values = _distinct(values)
        return values if values else ABSENT  # GUESSES.md G34
    if "conflicts" in policy:
        ordered = sort_entries(policy["conflicts"]["order"], entries, ctx, root)
        values = _distinct([candidate(e, root, ctx) for e in ordered])
        return values if len(values) >= 2 else ABSENT
    fn = policy["merge"]
    by_id = sorted(entries, key=lambda e: e.delta.id)  # the fold order is ascending delta id
    if fn == "count":
        return float(len(by_id)) if by_id else ABSENT
    values = [candidate(e, root, ctx) for e in by_id]
    if fn in ("max", "min", "concatSorted"):
        domain = [v for v in values if _is_primitive(v)]
    elif fn == "sum":
        domain = [v for v in values if isinstance(v, float) and not isinstance(v, bool)]
    else:
        domain = [v for v in values if isinstance(v, bool)]
    if not domain:
        return ABSENT
    if fn == "max":
        best = domain[0]
        for v in domain[1:]:
            if order_key(v) > order_key(best):
                best = v
        return best
    if fn == "min":
        best = domain[0]
        for v in domain[1:]:
            if order_key(v) < order_key(best):
                best = v
        return best
    if fn == "concatSorted":
        return sorted(domain, key=order_key)
    if fn == "sum":
        total = domain[0]
        for v in domain[1:]:
            total = total + v
        if not math.isfinite(total):
            return ABSENT  # finite claims can overflow: SPEC-5 section 3, ERRATA-5 R10
        return 0.0 if total == 0.0 else total
    if fn == "and":
        return all(domain)
    return any(domain)


def _distinct(values):
    """Keep the first occurrence of each value; equality is canonical View bytes (ERRATA-5 R9)."""
    seen = set()
    out = []
    for value in values:
        key = _canonical(value)
        if key not in seen:
            seen.add(key)
            out.append(value)
    return out


def resolve_view(schema, view: HView, ctx: Context):
    refuse_aliased_reading(schema)
    props = schema.get("props", {})
    out = {}
    for name, policy in props.items():
        value = apply_policy(policy, view.props.get(name, {}).values(), view.id, ctx)
        if value is not ABSENT:
            out[name] = value
    for name, entries in view.props.items():
        if name in props:
            continue
        value = apply_policy(schema["default"], entries.values(), view.id, ctx)
        if value is not ABSENT:
            out[name] = value
    return out


def view_to_json(value):
    """SPEC-5 section 5: the JSON rendering of a View, for inspection. CBOR stays normative.

    A bytes leaf renders as ``{"mime": ..., "value": <unpadded base64url>}``. Every other View is
    already JSON data: a primitive, an array or an object.
    """
    from .delta import b64u_encode

    if isinstance(value, dict):
        if set(value) == {"mime", "value"} and isinstance(value["value"], bytes):
            return {"mime": value["mime"], "value": b64u_encode(value["value"])}
        return {k: view_to_json(v) for k, v in value.items()}
    if isinstance(value, list):
        return [view_to_json(v) for v in value]
    if isinstance(value, (bytes, bytearray)):
        raise EvalError("a bare byte string is not a View")
    return value
