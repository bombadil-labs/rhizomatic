"""L1: the operator algebra over the fixture sets (SPEC-2), and the closed term profile."""

import unittest

from rhizomatic.eval import EvalError, canonical, evaluate
from rhizomatic.term import ParseError, parse_pred, parse_term

from .l1 import fixture_deltas, load_l1


class EvalFiles(unittest.TestCase):
    def check(self, relative, cases, rejects=0):
        vector = load_l1(relative)
        deltas = fixture_deltas(self, vector)
        self.assertEqual(len(vector["cases"]), cases)
        for case in vector["cases"]:
            with self.subTest(case["name"]):
                result = evaluate(parse_term(case["term"]), deltas, root=case.get("root"))
                self.assertEqual(canonical(result).hex(), case["expectedCanonicalHex"])
        self.assertEqual(len(vector.get("rejects", [])), rejects)
        for case in vector.get("rejects", []):
            with self.subTest(case["name"]):
                with self.assertRaises((ParseError, EvalError)):
                    evaluate(parse_term(case["term"]), deltas, root=case.get("root"))

    def test_eval_basic(self):
        self.check("eval-basic.json", 15)

    def test_eval_hview(self):
        self.check("eval-hview.json", 10)

    def test_eval_setalgebra(self):
        self.check("eval-setalgebra.json", 4, rejects=4)

    def test_eval_reflective(self):
        self.check("eval-reflective.json", 5)


class ParseFiles(unittest.TestCase):
    def test_eval_parse_errors(self):
        vector = load_l1("eval-parse-errors.json")
        self.assertEqual(len(vector["cases"]), 22)
        for case in vector["cases"]:
            with self.subTest(case["name"]):
                parse = parse_term if case["parse"] == "term" else parse_pred
                with self.assertRaises(ParseError) as caught:
                    parse(case["input"])
                expected = case["error"]
                self.assertEqual(caught.exception.kind, expected["kind"])
                self.assertIn(caught.exception.path, expected.get("paths", [expected.get("path")]))

    def test_eval_strict_keys(self):
        vector = load_l1("eval-strict-keys.json")
        self.assertEqual(len(vector["rejects"]), 24)
        for case in vector["rejects"]:
            with self.subTest(case["name"]):
                with self.assertRaises(ParseError):
                    parse_term(case["term"])


class Negation(unittest.TestCase):
    def test_a_long_chain_does_not_exhaust_the_stack(self):
        # ERRATA-2 E26: an evaluator answers for a chain of any length that it holds.
        from rhizomatic.delta import Claims, DeltaRef, Pointer, make_delta

        base = make_delta(Claims(0.0, 0.0, "a", [Pointer("v", "x")]))
        chain = [base]
        for i in range(3001):
            chain.append(make_delta(Claims(float(i + 1), 0.0, "a", [Pointer("negates", DeltaRef(chain[-1].id))])))
        result = evaluate("input", chain)
        masked = evaluate(parse_term({"op": "mask", "policy": "drop", "in": "input"}), chain)
        # 3001 negations: an odd chain suppresses the base; the survivors alternate.
        self.assertNotIn(base.id, masked.deltas)
        self.assertEqual(len(masked.deltas), len(result.deltas) // 2)


if __name__ == "__main__":
    unittest.main()
