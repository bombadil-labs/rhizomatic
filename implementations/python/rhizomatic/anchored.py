"""Anchored reads (SPEC-17, PROPOSAL): the scope S(E), the static anchor analysis, discovery.

The delta source of SPEC-17 section 3 is ``Source``: ``get``, ``targets`` and ``negators``,
each answered from an index. ``scope`` builds S(E) from those three calls alone.
"""

from __future__ import annotations

from typing import Dict, Iterable, Optional

from .delta import Delta, DeltaRef, EntityRef
from .eval import evaluate
from .eval import NEGATES


class Source:
    """An indexed delta source over the deltas that the host's selection admits."""

    def __init__(self, deltas: Iterable[Delta]):
        self.by_id: Dict[str, Delta] = {}
        self._targets: Dict[str, set] = {}
        self._negators: Dict[str, set] = {}
        for delta in deltas:
            self.by_id[delta.id] = delta
            for pointer in delta.claims.pointers:
                target = pointer.target
                if isinstance(target, EntityRef):
                    self._targets.setdefault(target.id, set()).add(delta.id)
                elif pointer.role == NEGATES and isinstance(target, DeltaRef):
                    self._negators.setdefault(target.delta, set()).add(delta.id)

    def get(self, delta_id: str) -> Optional[Delta]:
        return self.by_id.get(delta_id)

    def targets(self, entity: str):
        return sorted(self._targets.get(entity, ()), key=lambda i: i.encode("utf-8"))

    def negators(self, delta_id: str):
        return sorted(self._negators.get(delta_id, ()), key=lambda i: i.encode("utf-8"))


def scope(source: Source, entities: Iterable[str]) -> Dict[str, Delta]:
    """S(E) = S0(E) and every negation chain above its members (SPEC-17 section 4)."""
    members = {}
    stack = []
    for entity in entities:
        for delta_id in source.targets(entity):
            if delta_id not in members:
                members[delta_id] = source.get(delta_id)
                stack.append(delta_id)
    while stack:  # N*: an explicit stack, so a long chain cannot exhaust the host stack
        x = stack.pop()
        for n in source.negators(x):
            if n not in members:
                members[n] = source.get(n)
                stack.append(n)
    return members


class Unanchored(Exception):
    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


_DSET = ("select", "union", "intersect", "mask")


def analyze(term, registry=None, holes=None) -> dict:
    """``{"anchored": True, "anchors": [...]}`` or ``{"anchored": False, "reason": ...}``.

    The reason words are those of eval-anchored.json (GUESSES.md G43).
    """
    try:
        if term == "input" or term.get("op") in _DSET:
            raise Unanchored("result-sort")  # a gather term yields an HView (GUESSES.md G43)
        anchors = set()
        _term(term, registry, holes or {}, anchors, set())
        return {"anchored": True, "anchors": sorted(anchors, key=lambda e: e.encode("utf-8"))}
    except Unanchored as exc:
        return {"anchored": False, "reason": exc.reason}


def _body(ref, registry):
    if registry is None:
        raise Unanchored("unknown-schema")
    body = registry.by_hash.get(ref["pinned"]) if isinstance(ref, dict) else registry.by_name.get(ref)
    if body is None:
        raise Unanchored("unknown-schema")
    return body


def _strmatch(match):
    if isinstance(match, dict) and "aliased" in match:
        raise Unanchored("aliased")


def _term(term, registry, holes, anchors, seen):
    if term == "input":
        return
    op = term["op"]
    if op == "select":
        _pred(term["pred"], registry, holes, anchors, seen)
    if op == "mask" and isinstance(term["policy"], dict):
        _pred(term["policy"]["trust"], registry, holes, anchors, seen)
    if op == "prune" and term["keep"] != "all":
        _strmatch(term["keep"])
    if op == "expand":
        _strmatch(term["role"])
        _schema(term["schema"], registry, holes, anchors, seen)
    if op == "fix":
        anchors.add(term["entity"])
        env = dict(term["bindings"]) if "bindings" in term else holes
        _schema(term["schema"], registry, env, anchors, seen)
    if op == "resolve":
        # A byPred order may hold aliased (SPEC-9 section 4), but a reading has no source:
        # ERRATA-5 R10 calls such a read unanchored (GUESSES.md G43).
        for pred in _reading_preds(term["schema"]):
            _pred(pred, registry, holes, anchors, seen)
    for key in ("in", "left", "right"):
        if key in term:
            _term(term[key], registry, holes, anchors, seen)


def _reading_preds(schema):
    policies = list(schema.get("props", {}).values()) + [schema["default"]]
    orders, preds = [], []
    while policies:
        policy = policies.pop(0)
        if "absentAs" in policy:
            policies.append(policy["absentAs"]["then"])
        for arm in ("pick", "all", "conflicts"):
            if arm in policy:
                orders.append(policy[arm]["order"])
    while orders:
        order = orders.pop(0)
        if isinstance(order, dict) and "byPred" in order:
            preds.append(order["byPred"]["pred"])
            orders.append(order["byPred"]["then"])
        if isinstance(order, dict) and "chain" in order:
            orders.extend(order["chain"])
    return preds


def _schema(ref, registry, holes, anchors, seen):
    body = _body(ref, registry)
    key = (id(body), tuple(sorted((k, repr(v)) for k, v in holes.items())))
    if key in seen:
        return
    seen.add(key)
    _term(body, registry, holes, anchors, seen)


def _pred(pred, registry, holes, anchors, seen):
    if not isinstance(pred, dict):
        return
    if "hasPointer" in pred:
        for key in ("role", "context"):
            if key in pred["hasPointer"]:
                _strmatch(pred["hasPointer"][key])
    for arm in ("and", "or"):
        if arm in pred:
            for p in pred[arm]:
                _pred(p, registry, holes, anchors, seen)
    if "not" in pred:
        _pred(pred["not"], registry, holes, anchors, seen)
    if "actsFor" in pred:
        raise Unanchored("actsFor")  # SPEC-17 section 5: "already refused by core/1" (G43)
    if "inView" in pred:
        sub = pred["inView"]["term"]
        if sub == "input" or sub["op"] != "select":
            raise Unanchored("reflection")
        pin = _first_pin(sub["pred"], holes)
        if pin is None:
            raise Unanchored("reflection")
        if pin != ("root",):
            anchors.add(pin[1])
        _term(sub, registry, holes, anchors, seen)


def _conjuncts(pred):
    if isinstance(pred, dict) and "and" in pred:
        out = []
        for p in pred["and"]:
            out.extend(_conjuncts(p))
        return out
    return [pred]


def _first_pin(pred, holes):
    """The first usable pin in conjunct order: ("static", entity) or ("root",); None if none."""
    for conjunct in _conjuncts(pred):
        if not (isinstance(conjunct, dict) and "hasPointer" in conjunct):
            continue
        target = conjunct["hasPointer"].get("targetEntity")
        if target is None:
            continue
        if isinstance(target, str):
            return ("static", target)
        if "var" in target:
            return ("root",)
        bound = holes.get(target["hole"])
        if isinstance(bound, str):
            return ("static", bound)
    return None


def anchored_read(term, source: Source, root: str, now=None, registry=None, holes=None, max_rounds=64):
    """SPEC-17 section 6: discover E*, then evaluate over S(E*). Returns (result, E*, S(E*))."""
    analysis = analyze(term, registry, holes)
    if not analysis["anchored"]:
        raise ValueError("an unanchored term has no anchored read: %s" % analysis["reason"])
    current = set(analysis["anchors"]) | {root}
    for _ in range(max_rounds):  # GUESSES.md G44: a bound on the rounds
        members = scope(source, current)
        trace = {root}
        result = evaluate(term, members.values(), now=now, root=root, registry=registry, holes=holes, trace=trace)
        if trace <= current:
            return result, sorted(current, key=lambda e: e.encode("utf-8")), members
        current |= trace
    raise ValueError("anchor discovery did not settle")
