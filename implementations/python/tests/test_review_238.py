"""Boundary tests from the review of PR #238. Each failed before its fix."""

import unittest

from rhizomatic.delta import Claims, Delta, DeltaError, EntityRef, Pointer, make_delta
from rhizomatic.deltaset import DeltaSet
from rhizomatic.eval import EvalError, evaluate
from rhizomatic.loader import BOOTSTRAP_BODY, HYPER, SCHEMA, definition_claims, load_hyperschema, load_schema
from rhizomatic.term import parse_term


class DeltaSetVerifiesIds(unittest.TestCase):
    """Finding 1. SPEC-2 section 4.3: "Sets verify every id on insert"."""

    def test_claims_under_another_id_are_refused(self):
        good = make_delta(Claims(1.0, 1.0, "a", [Pointer("v", "real")]))
        forged = Delta(good.id, Claims(1.0, 1.0, "a", [Pointer("v", "wrong")]))
        bystander = make_delta(Claims(2.0, 2.0, "a", [Pointer("v", "other")]))
        deltas = DeltaSet([bystander])
        with self.assertRaises(DeltaError):
            deltas.add(forged)
        self.assertNotIn(good.id, deltas)
        self.assertTrue(deltas.add(good))
        self.assertEqual(deltas.get(good.id).claims.pointers[0].target, "real")
        self.assertEqual(deltas.ids(), sorted([good.id, bystander.id]))

    def test_the_constructor_verifies_too(self):
        good = make_delta(Claims(1.0, 1.0, "a", [Pointer("v", "real")]))
        with self.assertRaises(DeltaError):
            DeltaSet([Delta(good.id, Claims(1.0, 1.0, "a", [Pointer("v", "wrong")]))])


class LoaderChecksTheDefinesPointer(unittest.TestCase):
    """Finding 2. SPEC-3 section 5: `.defines` targets EntityRef(schemaEntity, context "definition")."""

    def forged(self, prefix, body):
        claims = definition_claims(prefix, "other", "X", body, "a", 1.0)
        extra = Pointer("unrelated", EntityRef("queried", "definition"))
        return make_delta(Claims(1.0, 1.0, "a", list(claims.pointers) + [extra]))

    def test_hyperschema_for_another_entity_is_not_loaded(self):
        delta = self.forged(HYPER, BOOTSTRAP_BODY)
        self.assertIsNone(load_hyperschema([delta], "queried"))
        self.assertEqual(load_hyperschema([delta], "other")[0]["name"], "X")

    def test_schema_for_another_entity_is_not_loaded(self):
        reading = {"default": {"pick": {"order": "lexById"}}}
        delta = self.forged(SCHEMA, reading)
        self.assertIsNone(load_schema([delta], "queried"))
        self.assertEqual(load_schema([delta], "other")[0]["name"], "X")

    def test_defines_with_another_context_is_not_a_definition(self):
        # GUESSES.md G46.
        claims = definition_claims(HYPER, "e", "X", BOOTSTRAP_BODY, "a", 1.0)
        pointers = list(claims.pointers)
        pointers[0] = Pointer(HYPER + ".defines", EntityRef("e", "notes"))
        pointers.append(Pointer("filing", EntityRef("e", "definition")))
        self.assertIsNone(load_hyperschema([make_delta(Claims(1.0, 1.0, "a", pointers))], "e"))


class NowIsFinite(unittest.TestCase):
    """Finding 3. SPEC-2 section 5: `now` is a required, finite, caller-supplied number."""

    def test_non_finite_now_is_refused(self):
        delta = make_delta(Claims(1.0, 1.0, "a", [Pointer("v", "x")]))
        for now in (float("nan"), float("inf"), float("-inf")):
            with self.subTest(now=now):
                with self.assertRaises(EvalError):
                    evaluate("input", [delta], now=now)
        self.assertEqual(len(evaluate("input", [delta], now=1.0).deltas), 1)

    def test_the_loaders_refuse_it_too(self):
        delta = make_delta(definition_claims(HYPER, "e", "X", BOOTSTRAP_BODY, "a", 1.0))
        with self.assertRaises(EvalError):
            load_hyperschema([delta], "e", now=float("inf"))


class IntersectRefusesAnHView(unittest.TestCase):
    """Finding 4, the witness's own case: a rooted group is an HView, and intersect refuses it."""

    def test_rooted_hview_operand(self):
        delta = make_delta(Claims(1.0, 1.0, "a", [Pointer("s", EntityRef("e", "p"))]))
        group = {"op": "group", "key": "byTargetContext", "in": "input"}
        for term in ({"op": "intersect", "left": "input", "right": group},
                     {"op": "intersect", "left": group, "right": "input"}):
            with self.subTest(term=term):
                with self.assertRaises(EvalError) as caught:
                    evaluate(parse_term(term), [delta], root="e")
                self.assertIn("intersect takes a DSet operand", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
