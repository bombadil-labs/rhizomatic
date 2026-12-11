"""Shared helpers for the L1 conformance tests."""

from rhizomatic.delta import claims_from_json, make_delta

from .support import load


def fixture_deltas(testcase, vector):
    """The fixture deltas. Each pinned id must recompute from its claims."""
    deltas = []
    for item in vector["fixture"]["deltas"]:
        delta = make_delta(claims_from_json(item["claims"]), item.get("sig"))
        if "id" in item:
            testcase.assertEqual(delta.id, item["id"], item.get("name"))
        deltas.append(delta)
    return deltas


def load_l1(relative):
    return load("l1-eval/" + relative)


def json_kinds(value):
    """A JSON value with its kinds explicit, so that True and 1, and 1 and 1.0, stay apart."""
    if isinstance(value, bool):
        return ("bool", value)
    if isinstance(value, (int, float)):
        return ("number", float(value))
    if isinstance(value, str):
        return ("string", value)
    if isinstance(value, list):
        return ("array", tuple(json_kinds(v) for v in value))
    if isinstance(value, dict):
        return ("object", tuple(sorted((k, json_kinds(v)) for k, v in value.items())))
    raise TypeError("not a JSON value: %r" % (value,))


def assert_view(testcase, view, expected):
    """SPEC-5 section 5: the JSON rendering of a View equals the pinned expectedView."""
    from rhizomatic.resolve import view_to_json

    testcase.assertEqual(json_kinds(view_to_json(view)), json_kinds(expected))
