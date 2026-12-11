"""The operator algebra (SPEC-2): evaluation of parsed terms over a delta set.

Results:

- a DSet is a ``DSet`` (a dict of id to Delta, and the annotate tags when the operand was a
  ``mask(annotate)``);
- an HView is an ``HView`` (root id, and props of name to entries keyed by delta id);
- a View is the plain resolved structure of SPEC-5 (see ``resolve.py``).

``canonical(result)`` gives the bytes that the conformance vectors compare (SPEC-2 section 5).
"""

from __future__ import annotations

import math
from typing import Dict, Iterable, Optional

from . import cbor
from .delta import Bytes, Delta, DeltaRef, EntityRef, target_to_cbor_value


class EvalError(ValueError):
    """A term that parses but cannot evaluate: a sort error, a missing root, an unknown ref."""


# --------------------------------------------------------------------------------------------
# Results
# --------------------------------------------------------------------------------------------


class DSet:
    __slots__ = ("deltas", "negated")

    def __init__(self, deltas: Dict[str, Delta], negated=None):
        self.deltas = deltas
        self.negated = negated  # a set of ids when this is a mask(annotate) result, else None

    def plain(self) -> "DSet":
        """The annotate tag channel does not survive another operator (SPEC-2 section 4.3)."""
        return DSet(self.deltas) if self.negated is not None else self


class Entry:
    """One HVEntry: the original delta, its tag, and the expansion table by pointer index."""

    __slots__ = ("delta", "negated", "expansions")

    def __init__(self, delta: Delta, negated: bool = False, expansions=None):
        self.delta = delta
        self.negated = negated
        self.expansions = expansions or {}  # pointer index -> (HView, reading hash or None)


class HView:
    __slots__ = ("id", "props")

    def __init__(self, root: str, props: Dict[str, Dict[str, Entry]]):
        self.id = root
        self.props = props


# --------------------------------------------------------------------------------------------
# The canonical order of primitives (SPEC-2 section 3)
# --------------------------------------------------------------------------------------------


def order_key(value):
    """Type rank first (bool < number < string), then value. Strings compare by UTF-8 bytes."""
    if isinstance(value, bool):
        return (0, value)
    if isinstance(value, float):
        return (1, value)
    if isinstance(value, str):
        return (2, value.encode("utf-8"))
    raise EvalError("not a primitive: %r" % (value,))


def _compare(cmp: str, left, right) -> bool:
    """``left cmp right`` over the canonical order. Cross-type eq is false."""
    if cmp == "prefix":
        return isinstance(left, str) and isinstance(right, str) and left.startswith(right)
    if cmp == "inSet":
        key = order_key(left)
        return any(order_key(item) == key for item in right)
    a, b = order_key(left), order_key(right)
    if cmp == "eq":
        return a == b
    if cmp == "neq":
        return a != b
    if cmp == "lt":
        return a < b
    if cmp == "lte":
        return a <= b
    if cmp == "gt":
        return a > b
    if cmp == "gte":
        return a >= b
    raise EvalError("unknown cmp %r" % cmp)


def is_primitive(target) -> bool:
    return isinstance(target, (bool, float, str))


# --------------------------------------------------------------------------------------------
# The evaluation context
# --------------------------------------------------------------------------------------------


class Context:
    """The ambient input, root, hole environment, registry and principal resolver."""

    def __init__(self, ambient: Dict[str, Delta], root=None, holes=None, registry=None, alias=None, trace=None):
        self.ambient = ambient
        self.root = root
        self.holes = holes or {}
        self.registry = registry
        self.alias = alias  # a function (aliased node, ambient) -> closure set, or None
        self.trace = trace  # a set that records each entity at which a schema runs (SPEC-17)

    def at(self, root, holes=None) -> "Context":
        return Context(self.ambient, root, self.holes if holes is None else holes, self.registry, self.alias,
                       self.trace)


def _bind(value, ctx: Context):
    """A Const position: a hole takes its binding from the ambient environment."""
    if isinstance(value, dict) and "hole" in value:
        name = value["hole"]
        if name not in ctx.holes:
            raise EvalError("the hole %r has no binding" % name)
        return ctx.holes[name]
    return value


# --------------------------------------------------------------------------------------------
# Predicates
# --------------------------------------------------------------------------------------------


def strmatch(match, value: str, ctx: Context) -> bool:
    if "exact" in match:
        return value == match["exact"]
    if "prefix" in match:
        return value.startswith(match["prefix"])
    if "inSet" in match:
        return value in match["inSet"]
    if "lowered" in match:
        return value in match["lowered"]
    if ctx.alias is None:
        raise EvalError("an aliased StrMatch needs the alias closure")
    return value in ctx.alias(match["aliased"], ctx)


def _valmatch(match, value, ctx: Context) -> bool:
    if "vcmp" in match:
        return _compare(match["vcmp"]["cmp"], value, _bind(match["vcmp"]["value"], ctx))
    if "between" in match:
        low, high = match["between"]
        return order_key(low) <= order_key(value) <= order_key(high)
    key = order_key(value)
    return any(order_key(item) == key for item in match["inSet"])


def _pointer_holds(pp, pointer, ctx: Context) -> bool:
    target = pointer.target
    for key, want in pp.items():
        if key == "role":
            if not strmatch(want, pointer.role, ctx):
                return False
        elif key == "targetEntity":
            if isinstance(want, dict) and "var" in want:
                if ctx.root is None:
                    return False  # a root variable with no ambient root matches nothing
                want = ctx.root
            else:
                want = _bind(want, ctx)
            if not (isinstance(target, EntityRef) and target.id == want):
                return False
        elif key == "targetDelta":
            if not (isinstance(target, DeltaRef) and target.delta == want):
                return False
        elif key == "context":
            if not isinstance(target, (EntityRef, DeltaRef)) or target.context is None:
                return False
            if not strmatch(want, target.context, ctx):
                return False
        elif key == "targetIsPrimitive":
            if is_primitive(target) != want:
                return False
        elif key == "targetValue":
            if not is_primitive(target) or not _valmatch(want, target, ctx):
                return False
    return True


def holds(pred, delta: Delta, ctx: Context) -> bool:
    if pred == "true":
        return True
    if pred == "false":
        return False
    if "match" in pred:
        m = pred["match"]
        field = m["field"]
        value = delta.claims.author if field == "author" else delta.claims.timestamp if field == "timestamp" else delta.id
        const = m["const"] if m["cmp"] == "inSet" else _bind(m["const"], ctx)
        return _compare(m["cmp"], value, const)
    if "hasPointer" in pred:
        return any(_pointer_holds(pred["hasPointer"], p, ctx) for p in delta.claims.pointers)
    if "and" in pred:
        return holds(pred["and"][0], delta, ctx) and holds(pred["and"][1], delta, ctx)
    if "or" in pred:
        return holds(pred["or"][0], delta, ctx) or holds(pred["or"][1], delta, ctx)
    if "not" in pred:
        return not holds(pred["not"], delta, ctx)
    if "lowered" in pred:
        field, members = pred["lowered"]
        value = delta.claims.author if field == "author" else delta.id
        return value in members
    if "actsFor" in pred:
        raise EvalError("actsFor needs a principal resolver (SPEC-14 section 5); none was supplied")
    raise EvalError("inView must be lowered before per-delta evaluation")


def lower(pred, ctx: Context):
    """Resolve each inView once per operator application (SPEC-2 section 3.1)."""
    if not isinstance(pred, dict):
        return pred
    if "inView" in pred:
        node = pred["inView"]
        result = evaluate_term(node["term"], ctx.ambient, ctx)
        if not isinstance(result, DSet):
            raise EvalError("inView.term must yield a DSet")
        extract = node["extract"]
        members = set()
        for delta in result.deltas.values():
            if "field" in extract:
                members.add(delta.claims.author if extract["field"] == "author" else delta.id)
            else:
                for pointer in delta.claims.pointers:
                    if pointer.role != extract["role"]:
                        continue
                    target = pointer.target
                    if isinstance(target, EntityRef):
                        members.add(target.id)
                    elif isinstance(target, DeltaRef):
                        members.add(target.delta)
                    elif isinstance(target, str):
                        members.add(target)
        return {"lowered": (node["field"], members)}
    if "and" in pred or "or" in pred:
        arm = "and" if "and" in pred else "or"
        return {arm: [lower(p, ctx) for p in pred[arm]]}
    if "not" in pred:
        return {"not": lower(pred["not"], ctx)}
    return pred


# --------------------------------------------------------------------------------------------
# mask
# --------------------------------------------------------------------------------------------

NEGATES = "negates"


def negated_ids(deltas: Dict[str, Delta], candidates: Iterable[Delta]):
    """The ids of ``deltas`` negated by a standing negation among ``candidates`` (SPEC-2 section 4.3).

    The walk keeps its own stack, so a long chain cannot exhaust the host stack (ERRATA-2 E26).
    A delta met again while its own answer is in progress counts as not negated.
    """
    candidate_ids = set()
    negators: Dict[str, list] = {}
    for n in candidates:
        candidate_ids.add(n.id)
        for pointer in n.claims.pointers:
            if pointer.role == NEGATES and isinstance(pointer.target, DeltaRef):
                negators.setdefault(pointer.target.delta, []).append(n.id)
    for targets in negators.values():
        targets.sort()
    memo: Dict[str, bool] = {}

    def is_negated(start: str) -> bool:
        if start in memo:
            return memo[start]
        in_progress = {start}
        stack = [(start, 0)]
        while stack:
            node, index = stack[-1]
            nodes = negators.get(node, [])
            decided = None
            while index < len(nodes):
                n = nodes[index]
                index += 1
                if n in memo:
                    if not memo[n]:
                        decided = True  # a standing negator suppresses its target
                        break
                    continue
                if n in in_progress:
                    # Revisiting an in-progress delta answers "not negated", so it stands and
                    # suppresses this target (GUESSES.md G31). Only a cycle reaches this line.
                    decided = True
                    break
                stack[-1] = (node, index - 1)  # look at n again once its answer is known
                stack.append((n, 0))
                in_progress.add(n)
                decided = "descend"
                break
            if decided == "descend":
                continue
            if decided is True:
                memo[node] = True
            else:
                memo[node] = False
            in_progress.discard(node)
            stack.pop()
        return memo[start]

    return {delta_id for delta_id in deltas if is_negated(delta_id)}


def _mask(policy, operand: DSet, ctx: Context) -> DSet:
    deltas = operand.deltas
    if isinstance(policy, dict):
        pred = lower(policy["trust"], ctx)
        candidates = [d for d in deltas.values() if holds(pred, d, ctx)]
    else:
        candidates = deltas.values()
    negated = negated_ids(deltas, candidates)
    if policy == "annotate":
        return DSet(dict(deltas), negated)
    return DSet({k: v for k, v in deltas.items() if k not in negated})


# --------------------------------------------------------------------------------------------
# Terms
# --------------------------------------------------------------------------------------------


def _dset(result, op):
    if not isinstance(result, DSet):
        raise EvalError("%s takes a DSet operand" % op)
    return result


def _hview(result, op):
    if not isinstance(result, HView):
        raise EvalError("%s takes an HView operand" % op)
    return result


def evaluate_term(term, input_set: Dict[str, Delta], ctx: Context):
    if term == "input":
        return DSet(input_set)
    op = term["op"]
    if op == "select":
        operand = _dset(evaluate_term(term["in"], input_set, ctx), op).plain()
        pred = lower(term["pred"], ctx)
        return DSet({k: d for k, d in operand.deltas.items() if holds(pred, d, ctx)})
    if op in ("union", "intersect"):
        left = _dset(evaluate_term(term["left"], input_set, ctx), op).deltas
        right = _dset(evaluate_term(term["right"], input_set, ctx), op).deltas
        if op == "union":
            merged = dict(left)
            merged.update(right)
            return DSet(merged)
        return DSet({k: d for k, d in left.items() if k in right})
    if op == "mask":
        operand = _dset(evaluate_term(term["in"], input_set, ctx), op).plain()
        return _mask(term["policy"], operand, ctx)
    if op == "group":
        operand = _dset(evaluate_term(term["in"], input_set, ctx), op)
        if ctx.root is None:
            raise EvalError("group needs an ambient root")
        return _group(term["key"], operand, ctx.root)
    if op == "prune":
        view = _hview(evaluate_term(term["in"], input_set, ctx), op)
        if term["keep"] == "all":
            return view
        return HView(view.id, {k: v for k, v in view.props.items() if strmatch(term["keep"], k, ctx)})
    if op == "expand":
        view = _hview(evaluate_term(term["in"], input_set, ctx), op)
        return _expand(term, view, ctx)
    if op == "fix":
        return fix(term["schema"], term["entity"], ctx, term.get("bindings"))
    if op == "resolve":
        from .resolve import refuse_aliased_readings, resolve_view

        refuse_aliased_readings(term, ctx.registry)
        view = _hview(evaluate_term(term["in"], input_set, ctx), op)
        return resolve_view(term["schema"], view, ctx)
    raise EvalError("unknown operator %r" % op)


def _group(key: str, operand: DSet, root: str) -> HView:
    props: Dict[str, Dict[str, Entry]] = {}
    tags = operand.negated or set()
    for delta_id, delta in operand.deltas.items():
        for pointer in delta.claims.pointers:
            target = pointer.target
            if not (isinstance(target, EntityRef) and target.id == root):
                continue  # only filing pointers file
            name = target.context if key == "byTargetContext" else pointer.role
            if name is None:
                continue  # a filing pointer without a context files nothing
            props.setdefault(name, {})[delta_id] = Entry(delta, delta_id in tags)
    return HView(root, props)


def fix(schema_ref, entity: str, ctx: Context, bindings=None) -> HView:
    if ctx.registry is None:
        raise EvalError("fix needs a schema registry")
    body = ctx.registry.body(schema_ref)
    # GUESSES.md G32: a fix with bindings starts a new hole environment; without, it inherits.
    holes = dict(bindings) if bindings is not None else ctx.holes
    if ctx.trace is not None:
        ctx.trace.add(entity)  # a dynamic anchor (SPEC-17 section 5)
    result = evaluate_term(body, ctx.ambient, ctx.at(entity, holes))
    return _hview(result, "fix")


def _expand(term, view: HView, ctx: Context) -> HView:
    reading = None
    if "reading" in term:
        if ctx.registry is None:
            raise EvalError("expand needs a schema registry")
        reading = ctx.registry.reading_hash(term["reading"])
    props = {}
    for name, entries in view.props.items():
        new_entries = {}
        for delta_id, entry in entries.items():
            expansions = dict(entry.expansions)
            for index, pointer in enumerate(entry.delta.claims.pointers):
                if not isinstance(pointer.target, EntityRef):
                    continue
                if not strmatch(term["role"], pointer.role, ctx):
                    continue
                child = fix(term["schema"], pointer.target.id, ctx)
                previous = expansions.get(index)
                kept_reading = reading
                if kept_reading is None and previous is not None:
                    kept_reading = previous[1]  # ERRATA-2 E27 / SPEC-2 section 4.5: an earlier reading stays
                expansions[index] = (child, kept_reading)
            new_entries[delta_id] = Entry(entry.delta, entry.negated, expansions)
        props[name] = new_entries
    return HView(view.id, props)


def effective(deltas: Iterable[Delta], now: Optional[float]) -> Dict[str, Delta]:
    """``D_now`` of SPEC-2 section 5. ``now=None`` is the distinct raw evaluation (GUESSES.md G26)."""
    out = {}
    for delta in deltas:
        claims = delta.claims
        if now is not None:
            if not claims.valid_from <= now:
                continue
            if claims.valid_until is not None and not now < claims.valid_until:
                continue
        out[delta.id] = delta
    return out


def evaluate(term, deltas: Iterable[Delta], now: Optional[float] = None, root=None, registry=None,
             holes=None, alias=None, trace=None):
    """Evaluate a parsed term. ``now=None`` is a raw evaluation over every held delta."""
    if now is not None and (isinstance(now, bool) or not isinstance(now, float) or not math.isfinite(now)):
        raise EvalError("now must be a finite float (SPEC-2 section 5)")
    input_set = effective(deltas, now)
    if alias is None:
        from .alias import alias_hook as alias  # SPEC-9: the default closure over the ambient input
    ctx = Context(input_set, root, holes, registry, alias, trace)
    return evaluate_term(term, input_set, ctx)


# --------------------------------------------------------------------------------------------
# Canonical result encodings (SPEC-2 section 5)
# --------------------------------------------------------------------------------------------


def hview_value(view: HView):
    props = {}
    for name, entries in view.props.items():
        props[name] = [entry_value(entries[k]) for k in sorted(entries)]
    return {"id": view.id, "props": props}


def entry_value(entry: Entry):
    claims = entry.delta.claims
    pointers = []
    for index, pointer in enumerate(claims.pointers):
        if index in entry.expansions:
            child, reading = entry.expansions[index]
            target = hview_value(child)
            if reading is not None:
                target["reading"] = reading
        else:
            target = target_to_cbor_value(pointer.target)
        pointers.append({"role": pointer.role, "target": target})
    value = {
        "id": entry.delta.id,
        "claims": {"author": claims.author, "pointers": pointers, "timestamp": claims.timestamp},
    }
    if entry.delta.sig is not None:
        value["sig"] = entry.delta.sig
    if entry.negated:
        value["negated"] = True
    return value


def result_value(result):
    if isinstance(result, DSet):
        ids = sorted(result.deltas)
        if result.negated is not None:
            return {"ids": ids, "negated": sorted(result.negated)}
        return ids
    if isinstance(result, HView):
        return hview_value(result)
    return result  # a View is already plain data


def canonical(result) -> bytes:
    return cbor.encode(result_value(result))


__all__ = ["DSet", "HView", "Entry", "Context", "EvalError", "evaluate", "canonical", "Bytes"]
