"""The schema registry (SPEC-2 section 4.8, SPEC-3 sections 3 and 6): HyperSchemas and readings.

A HyperSchema is ``{name, alg, body}``. The registry indexes each by name and by the content
address of its body (``term_hash``). A reading is a resolution Schema, indexed by name and by
``schema_hash``. Construction refuses duplicate names, unresolved refs, unknown readings, an
``alg`` other than 1, and reference cycles.
"""

from __future__ import annotations

from . import cbor
from .delta import content_address
from .eval import EvalError
from .term import ParseError, parse_schema, parse_term

ALG = 1.0


def term_hash(term) -> str:
    """SPEC-2 section 7: the content address of the canonical CBOR of the normalized term."""
    return content_address(cbor.encode(term))


def schema_hash(schema) -> str:
    """The same multihash construction as ``term_hash``, over ``{props, default}`` only.

    ``name`` and ``alg`` do not enter the hash (GUESSES.md G31: the vector decides it).
    """
    return content_address(cbor.encode({k: schema[k] for k in ("props", "default") if k in schema}))


def _alg(value, what):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or float(value) != ALG:
        raise EvalError("%s: alg %r is not implemented (only alg 1)" % (what, value))


def _refs(term, out):
    """Every SchemaRef of a body: each expand/fix schema, and each expand reading."""
    if isinstance(term, dict):
        if term.get("op") in ("expand", "fix"):
            out.append(("schema", term["schema"]))
            if "reading" in term:
                out.append(("reading", term["reading"]))
        for key, value in term.items():
            if key in ("in", "left", "right"):
                _refs(value, out)
            elif key == "pred":
                _pred_refs(value, out)
    return out


def _pred_refs(pred, out):
    if isinstance(pred, dict):
        if "inView" in pred:
            _refs(pred["inView"]["term"], out)
        for arm in ("and", "or"):
            if arm in pred:
                for p in pred[arm]:
                    _pred_refs(p, out)
        if "not" in pred:
            _pred_refs(pred["not"], out)


def parse_reading(value, path=""):
    """A named Schema: ``{name?, alg?, props, default}`` (ERRATA-3 S6; GUESSES.md G31)."""
    if not isinstance(value, dict):
        raise ParseError("invalid-shape", path, "a Schema is an object")
    body = {k: v for k, v in value.items() if k not in ("name", "alg")}
    schema = parse_schema(body, path)
    out = {}
    if "name" in value:
        if not isinstance(value["name"], str):
            raise ParseError("invalid-shape", path + "/name", "name is a string")
        out["name"] = value["name"]
    if "alg" in value:
        _alg(value["alg"], "reading")
        out["alg"] = float(value["alg"])
    out.update(schema)
    return out


class Registry:
    def __init__(self, schemas=(), readings=()):
        self.by_name = {}
        self.by_hash = {}
        self.readings_by_name = {}
        self.readings_by_hash = {}
        for item in readings:
            reading = parse_reading(item)
            digest = schema_hash(reading)
            name = reading.get("name")
            if name is not None:
                if name in self.readings_by_name:
                    raise EvalError("duplicate reading name %r" % name)
                self.readings_by_name[name] = (digest, reading)
            self.readings_by_hash[digest] = reading
        for item in schemas:
            if not isinstance(item, dict) or set(item) != {"name", "alg", "body"}:
                raise EvalError("a HyperSchema is exactly {name, alg, body}")
            _alg(item["alg"], item["name"])
            body = parse_term(item["body"])
            name = item["name"]
            if name in self.by_name:
                raise EvalError("duplicate schema name %r" % name)
            self.by_name[name] = body
            self.by_hash[term_hash(body)] = body
        self._check()

    def _lookup(self, ref):
        if isinstance(ref, dict):
            return self.by_hash.get(ref["pinned"])
        return self.by_name.get(ref)

    def _check(self):
        """Unresolved refs, unknown readings and reference cycles fail at build (SPEC-3 section 3)."""
        graph = {}
        for name, body in self.by_name.items():
            edges = []
            for kind, ref in _refs(body, []):
                if kind == "reading":
                    self.reading_hash(ref)
                    continue
                target = self._lookup(ref)
                if target is None:
                    raise EvalError("schema %r names the unknown schema %r" % (name, ref))
                edges.append(term_hash(target))
            graph[term_hash(body)] = edges
        state = {}
        for start in graph:
            stack = [(start, iter(graph[start]))]
            state[start] = "open"
            while stack:
                node, edges = stack[-1]
                for nxt in edges:
                    if state.get(nxt) == "open":
                        raise EvalError("the schema reference graph has a cycle")
                    if nxt not in state:
                        state[nxt] = "open"
                        stack.append((nxt, iter(graph.get(nxt, []))))
                        break
                else:
                    state[node] = "done"
                    stack.pop()

    def body(self, ref):
        body = self._lookup(ref)
        if body is None:
            raise EvalError("unknown schema %r" % (ref,))
        return body

    def reading_hash(self, ref) -> str:
        if isinstance(ref, dict):
            if ref["pinned"] not in self.readings_by_hash:
                raise EvalError("unknown reading %r" % (ref,))
            return ref["pinned"]
        if ref not in self.readings_by_name:
            raise EvalError("unknown reading %r" % ref)
        return self.readings_by_name[ref][0]

    def reading(self, digest: str):
        if digest not in self.readings_by_hash:
            raise EvalError("unknown reading %s" % digest)
        return self.readings_by_hash[digest]
