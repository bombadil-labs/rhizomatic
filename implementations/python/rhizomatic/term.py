"""The term and predicate JSON profile (SPEC-2 section 9) and the Schema profile (SPEC-5 section 7).

The parser checks the closed grammar and returns the normalized JSON structure of the term: every
number is a float, and nothing else changes. That structure is what evaluates and what hashes
(SPEC-2 section 7). A refusal is a ``ParseError`` with the stable ``kind`` and the RFC 6901
``path`` of SPEC-2 section 8.

Every object node is closed, except ``fix.bindings`` and a Schema's ``props`` (SPEC-2 section 8).
"""

from __future__ import annotations

import math

OPS = ("select", "union", "intersect", "mask", "group", "prune", "expand", "fix", "resolve")
DSET_OPS = ("select", "union", "intersect", "mask")  # the inView allowlist is input + these minus intersect
CMPS = ("eq", "neq", "lt", "lte", "gt", "gte", "prefix", "inSet")
FIELDS = ("author", "timestamp", "id")
MERGE_FNS = ("max", "min", "sum", "count", "and", "or", "concatSorted")


class ParseError(ValueError):
    def __init__(self, kind: str, path: str, message: str):
        super().__init__("%s at %r: %s" % (kind, path, message))
        self.kind = kind
        self.path = path
        self.message = message


def _escape(key: str) -> str:
    return key.replace("~", "~0").replace("/", "~1")


def _child(path: str, key) -> str:
    return path + "/" + _escape(str(key))


def _shape(path, message):
    return ParseError("invalid-shape", path, message)


def _closed(value, path, required, optional=()):
    """A closed record: refuse an unknown key first, then a missing required key."""
    if not isinstance(value, dict):
        raise _shape(path, "expected an object")
    for key in value:
        if key not in required and key not in optional:
            raise ParseError("unknown-key", _child(path, key), "unknown key %r" % key)
    for key in required:
        if key not in value:
            raise _shape(path, "missing key %r" % key)


def _one_of(value, path, arms):
    """A one-of node: exactly one arm. An unknown key is refused before ambiguity."""
    if not isinstance(value, dict):
        raise _shape(path, "expected an object")
    for key in value:
        if key not in arms:
            raise ParseError("unknown-key", _child(path, key), "unknown key %r" % key)
    present = [key for key in value if key in arms]
    if len(present) != 1:
        raise _shape(path, "a one-of node carries exactly one arm, found %d" % len(present))
    return present[0]


def _string(value, path):
    if not isinstance(value, str):
        raise _shape(path, "expected a string")
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        raise _shape(path, "a string holds an unpaired surrogate")
    return value


def _primitive(value, path):
    """string | number | boolean. A JSON integer token is a float spelling (SPEC-1 section 4.1)."""
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return _string(value, path)
    if isinstance(value, (int, float)):
        try:
            number = float(value)
        except OverflowError:
            raise _shape(path, "a number is not finite as an f64")
        if math.isnan(number) or math.isinf(number):
            raise _shape(path, "a number must be finite")
        return 0.0 if number == 0.0 else number
    raise _shape(path, "expected a primitive")


def _hole(value, path):
    _closed(value, path, ("hole",))
    return {"hole": _string(value["hole"], _child(path, "hole"))}


def _primitive_or_hole(value, path, holes_ok=True):
    if isinstance(value, dict) and holes_ok:
        return _hole(value, path)
    return _primitive(value, path)


# --------------------------------------------------------------------------------------------
# StrMatch, ValMatch, PPred, Pred
# --------------------------------------------------------------------------------------------


def parse_strmatch(value, path, ctx):
    arm = _one_of(value, path, ("exact", "prefix", "inSet", "aliased"))
    inner = value[arm]
    p = _child(path, arm)
    if arm in ("exact", "prefix"):
        return {arm: _string(inner, p)}
    if arm == "inSet":
        if not isinstance(inner, list):
            raise _shape(p, "inSet takes an array of strings")
        return {arm: [_string(item, _child(p, i)) for i, item in enumerate(inner)]}
    # SPEC-9 section 4: aliased(name, via?, trust?), closed under itself and under holes.
    _closed(inner, p, ("name",), ("via", "trust"))
    out = {"name": _string(inner["name"], _child(p, "name"))}
    if "via" in inner:
        out["via"] = _string(inner["via"], _child(p, "via"))
    if "trust" in inner:
        if ctx.get("in_alias_trust"):
            raise _shape(p, "aliased is not legal inside an aliased trust predicate")
        sub = dict(ctx, in_alias_trust=True, no_holes=True, no_inview=True)
        out["trust"] = parse_pred(inner["trust"], _child(p, "trust"), sub)
    return {"aliased": out}


def _parse_valmatch(value, path, ctx):
    arm = _one_of(value, path, ("vcmp", "between", "inSet"))
    inner = value[arm]
    p = _child(path, arm)
    if arm == "vcmp":
        _closed(inner, p, ("cmp", "value"))
        cmp = inner["cmp"]
        if cmp not in CMPS:
            raise _shape(_child(p, "cmp"), "unknown cmp %r" % (cmp,))
        if cmp == "inSet":
            # GUESSES.md G30: vcmp holds one value, so inSet has no operand here.
            raise _shape(_child(p, "cmp"), "vcmp does not take inSet; use the inSet arm")
        operand = _primitive_or_hole(inner["value"], _child(p, "value"), not ctx.get("no_holes"))
        if cmp == "prefix" and not (isinstance(operand, str) or isinstance(operand, dict)):
            raise _shape(_child(p, "value"), "prefix takes a string")
        return {"vcmp": {"cmp": cmp, "value": operand}}
    if arm == "between":
        if not isinstance(inner, list) or len(inner) != 2:
            raise _shape(p, "between takes two primitives")
        return {"between": [_primitive(item, _child(p, i)) for i, item in enumerate(inner)]}
    if not isinstance(inner, list):
        raise _shape(p, "inSet takes an array of primitives")
    return {"inSet": [_primitive(item, _child(p, i)) for i, item in enumerate(inner)]}


PPRED_KEYS = ("role", "targetEntity", "targetDelta", "context", "targetIsPrimitive", "targetValue")


def _parse_ppred(value, path, ctx):
    _closed(value, path, (), PPRED_KEYS)
    if not value:
        raise _shape(path, "an empty hasPointer is refused")
    out = {}
    for key in value:
        p = _child(path, key)
        item = value[key]
        if key in ("role", "context"):
            out[key] = parse_strmatch(item, p, ctx)
        elif key == "targetEntity":
            if isinstance(item, dict):
                if "var" in item:
                    _closed(item, p, ("var",))
                    if item["var"] != "root":
                        raise _shape(_child(p, "var"), "the only variable is root")
                    out[key] = {"var": "root"}
                elif ctx.get("no_holes"):
                    raise _shape(p, "a hole is not legal here")
                else:
                    out[key] = _hole(item, p)
            else:
                out[key] = _string(item, p)
        elif key == "targetDelta":
            out[key] = _string(item, p)
        elif key == "targetIsPrimitive":
            if not isinstance(item, bool):
                raise _shape(p, "expected a boolean")
            out[key] = item
        else:
            out[key] = _parse_valmatch(item, p, ctx)
    return out


def parse_pred(value, path="", ctx=None):
    ctx = ctx or {}
    if value == "true" or value == "false":
        return value
    arm = _one_of(value, path, ("match", "hasPointer", "and", "or", "not", "inView", "actsFor"))
    inner = value[arm]
    p = _child(path, arm)
    if arm == "match":
        _closed(inner, p, ("field", "cmp", "const"))
        field, cmp = inner["field"], inner["cmp"]
        if field not in FIELDS:
            raise _shape(_child(p, "field"), "unknown field %r" % (field,))
        if cmp not in CMPS:
            raise _shape(_child(p, "cmp"), "unknown cmp %r" % (cmp,))
        const = inner["const"]
        cp = _child(p, "const")
        holes_ok = not ctx.get("no_holes")
        if cmp == "inSet":
            if not isinstance(const, list):
                raise _shape(cp, "match with inSet takes an array const")
            const = [_primitive(item, _child(cp, i)) for i, item in enumerate(const)]
        else:
            if isinstance(const, list):
                raise _shape(cp, "an array const is legal only with inSet")
            const = _primitive_or_hole(const, cp, holes_ok)
            if cmp == "prefix" and not isinstance(const, (str, dict)):
                raise _shape(cp, "prefix takes a string")
        return {"match": {"field": field, "cmp": cmp, "const": const}}
    if arm == "hasPointer":
        return {"hasPointer": _parse_ppred(inner, p, ctx)}
    if arm in ("and", "or"):
        if not isinstance(inner, list) or len(inner) != 2:
            raise _shape(p, "%s takes exactly two operands" % arm)
        return {arm: [parse_pred(item, _child(p, i), ctx) for i, item in enumerate(inner)]}
    if arm == "not":
        return {"not": parse_pred(inner, p, ctx)}
    if arm == "inView":
        if ctx.get("no_inview"):
            raise _shape(p, "inView is not legal here")
        _closed(inner, p, ("term", "field", "extract"))
        field = inner["field"]
        if field not in ("author", "id"):
            raise _shape(_child(p, "field"), "inView field is author or id")
        ep = _child(p, "extract")
        extract_arm = _one_of(inner["extract"], ep, ("field", "role"))
        extract_value = inner["extract"][extract_arm]
        if extract_arm == "field":
            if extract_value not in ("author", "id"):
                raise _shape(_child(ep, "field"), "extract field is author or id")
            extract = {"field": extract_value}
        else:
            extract = {"role": _string(extract_value, _child(ep, "role"))}
        sub = dict(ctx, no_inview=True, inview_term=True)
        term = parse_term(inner["term"], _child(p, "term"), sub)
        return {"inView": {"term": term, "field": field, "extract": extract}}
    # actsFor (SPEC-14 section 5): parsed only; evaluation needs a principal resolver.
    _closed(inner, p, ("root", "policy"))
    root = _string(inner["root"], _child(p, "root"))
    pp = _child(p, "policy")
    _closed(inner["policy"], pp, ("kind", "scope"))
    kind = inner["policy"]["kind"]
    if kind not in ("exact", "prefix"):
        raise _shape(_child(pp, "kind"), "actsFor policy kind is exact or prefix")
    scope = _string(inner["policy"]["scope"], _child(pp, "scope"))
    return {"actsFor": {"root": root, "policy": {"kind": kind, "scope": scope}}}


# --------------------------------------------------------------------------------------------
# Schema (SPEC-5 section 7)
# --------------------------------------------------------------------------------------------


def _parse_order(value, path, ctx):
    if value == "lexById":
        return value
    if isinstance(value, str):
        raise _shape(path, "unknown order %r" % value)
    arm = _one_of(value, path, ("byTimestamp", "byValidFrom", "byAuthorRank", "byPred", "chain"))
    inner = value[arm]
    p = _child(path, arm)
    if arm in ("byTimestamp", "byValidFrom"):
        if inner not in ("desc", "asc"):
            raise _shape(p, "direction is desc or asc")
        return {arm: inner}
    if arm == "byAuthorRank":
        if not isinstance(inner, list):
            raise _shape(p, "byAuthorRank takes an array of authors")
        return {arm: [_string(item, _child(p, i)) for i, item in enumerate(inner)]}
    if arm == "byPred":
        _closed(inner, p, ("pred", "then"))
        sub = dict(ctx, no_inview=True, no_holes=True)
        return {arm: {"pred": parse_pred(inner["pred"], _child(p, "pred"), sub),
                      "then": _parse_order(inner["then"], _child(p, "then"), ctx)}}
    if not isinstance(inner, list) or not inner:
        raise _shape(p, "chain takes a non-empty array of orders")
    return {arm: [_parse_order(item, _child(p, i), ctx) for i, item in enumerate(inner)]}


def parse_policy(value, path="", ctx=None):
    ctx = ctx or {}
    arm = _one_of(value, path, ("pick", "all", "merge", "conflicts", "absentAs"))
    inner = value[arm]
    p = _child(path, arm)
    if arm in ("pick", "conflicts"):
        _closed(inner, p, ("order",))
        return {arm: {"order": _parse_order(inner["order"], _child(p, "order"), ctx)}}
    if arm == "all":
        _closed(inner, p, ("order",), ("distinct",))
        out = {"order": _parse_order(inner["order"], _child(p, "order"), ctx)}
        if "distinct" in inner:
            if inner["distinct"] is not True:
                raise _shape(_child(p, "distinct"), "distinct is the literal true or absent")
            out["distinct"] = True
        return {arm: out}
    if arm == "merge":
        if inner not in MERGE_FNS:
            raise _shape(p, "unknown merge function %r" % (inner,))
        return {arm: inner}
    _closed(inner, p, ("const", "then"))
    return {arm: {"const": _primitive(inner["const"], _child(p, "const")),
                  "then": parse_policy(inner["then"], _child(p, "then"), ctx)}}


def parse_schema(value, path="", ctx=None):
    # GUESSES.md G33: the vectors omit "props"; it is optional and kept only when authored.
    _closed(value, path, ("default",), ("props",))
    out = {}
    if "props" in value:
        props_path = _child(path, "props")
        if not isinstance(value["props"], dict):
            raise _shape(props_path, "props is an object")
        props = {}
        for name, policy in value["props"].items():  # open: property names are data
            props[_string(name, props_path)] = parse_policy(policy, _child(props_path, name), ctx)
        out["props"] = props
    out["default"] = parse_policy(value["default"], _child(path, "default"), ctx)
    return out


# --------------------------------------------------------------------------------------------
# Terms
# --------------------------------------------------------------------------------------------


def parse_schemaref(value, path):
    if isinstance(value, str):
        return value
    _closed(value, path, ("pinned",))
    return {"pinned": _string(value["pinned"], _child(path, "pinned"))}


_TERM_KEYS = {
    "select": (("pred", "in"), ()),
    "union": (("left", "right"), ()),
    "intersect": (("left", "right"), ()),
    "mask": (("policy", "in"), ()),
    "group": (("key", "in"), ()),
    "prune": (("keep", "in"), ()),
    "expand": (("role", "schema", "in"), ("reading",)),
    "fix": (("schema", "entity"), ("bindings",)),
    "resolve": (("schema", "in"), ()),
}

_REMOVED = {
    "difference": "the operator difference was removed (issue #202); write select with "
    "{\"and\": [p, {\"not\": q}]}",
}


def parse_term(value, path="", ctx=None):
    ctx = ctx or {}
    if value == "input":
        return value
    if not isinstance(value, dict):
        raise _shape(path, "a term is \"input\" or an object with op")
    if "op" not in value:
        raise ParseError("unknown-op", _child(path, "op"), "a term object needs op")
    op = value["op"]
    if op not in OPS:
        message = _REMOVED.get(op) if isinstance(op, str) else None
        raise ParseError(
            "unknown-op",
            _child(path, "op"),
            message or "unknown operator %r; this term may come from a newer witness" % (op,),
        )
    if ctx.get("inview_term") and op not in ("select", "union", "mask"):
        raise _shape(path, "inView.term is input, select, union or mask")
    required, optional = _TERM_KEYS[op]
    _closed(value, path, ("op",) + required, optional)
    out = {"op": op}
    for key in value:
        if key == "op":
            continue
        p = _child(path, key)
        item = value[key]
        if key in ("in", "left", "right"):
            out[key] = parse_term(item, p, ctx)
        elif key == "pred":
            out[key] = parse_pred(item, p, ctx)
        elif key == "policy":
            if item in ("drop", "annotate"):
                out[key] = item
            elif isinstance(item, dict):
                _closed(item, p, ("trust",))
                out[key] = {"trust": parse_pred(item["trust"], _child(p, "trust"), ctx)}
            else:
                raise _shape(p, "a mask policy is drop, annotate or {trust}")
        elif key == "key":
            if item in ("byTargetContext", "byRole"):
                out[key] = item
            elif isinstance(item, dict):
                if "const" in item:  # GUESSES.md G27: the removed key is reported first
                    raise ParseError(
                        "unknown-key",
                        _child(p, "const"),
                        "the group key const was removed (issue #202); use byTargetContext or byRole",
                    )
                _closed(item, p, ())
                raise _shape(p, "a group key is byTargetContext or byRole")
            else:
                raise _shape(p, "a group key is byTargetContext or byRole")
        elif key == "keep":
            out[key] = "all" if item == "all" else parse_strmatch(item, p, ctx)
        elif key == "role":
            out[key] = parse_strmatch(item, p, ctx)
        elif key in ("schema", "reading"):
            if op == "resolve":
                out[key] = parse_schema(item, p, ctx)
            else:
                out[key] = parse_schemaref(item, p)
        elif key == "entity":
            out[key] = _string(item, p)
        elif key == "bindings":
            if not isinstance(item, dict):
                raise _shape(p, "bindings is an object")
            out[key] = {_string(name, p): _primitive(v, _child(p, name)) for name, v in item.items()}
    return out
