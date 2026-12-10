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
