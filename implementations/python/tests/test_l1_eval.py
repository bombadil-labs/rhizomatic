"""L1: the operator algebra over the fixture sets (SPEC-2), and the closed term profile."""

import math
import re
import unittest

from rhizomatic import cbor
from rhizomatic.delta import Delta, DeltaError, claims_from_json
from rhizomatic.deltaset import DeltaSet
from rhizomatic.eval import EvalError, canonical, evaluate
from rhizomatic.registry import Registry, term_hash
from rhizomatic.term import ParseError, parse_pred, parse_term

from .l1 import assert_view, fixture_deltas, load_l1


class EvalFiles(unittest.TestCase):
    def check(self, relative, cases, rejects=0):
        vector = load_l1(relative)
        deltas = fixture_deltas(self, vector)
        registry = Registry(vector.get("schemas", []), vector.get("readings", []))
        self.assertEqual(len(vector["cases"]), cases)
        for case in vector["cases"]:
            with self.subTest(case["name"]):
                term = parse_term(case["term"])
                if "termHash" in case:
                    self.assertEqual(term_hash(term), case["termHash"])
                result = evaluate(term, deltas, root=case.get("root"), registry=registry)
                self.assertEqual(canonical(result).hex(), case["expectedCanonicalHex"])
                if "expectedView" in case:
                    assert_view(self, result, case["expectedView"])
                if "leafProp" in case:
                    leaf = cbor.encode(result[case["leafProp"]]).hex()
                    self.assertEqual(leaf, case["leafCanonicalHex"])
        self.assertEqual(len(vector.get("rejects", [])), rejects)
        for case in vector.get("rejects", []):
            with self.subTest(case["name"]):
                if "forgedDelta" in case:
                    # The set itself must refuse the forged delta on insert, not a later step
                    # (SPEC-2 section 4.3). It keeps its given id: the set, not this runner, checks it.
                    item = case["forgedDelta"]
                    forged = Delta(item["id"], claims_from_json(item["claims"]))
                    # After the fixture deltas: the held deltas stay.
                    after = DeltaSet(deltas)
                    with self.assertRaises(DeltaError):
                        after.add(forged)
                    self.assertEqual(list(after), list(DeltaSet(deltas)))
                    # Before them: each true delta then enters, and a second copy is a duplicate.
                    before = DeltaSet()
                    with self.assertRaises(DeltaError):
                        before.add(forged)
                    self.assertEqual([before.add(d) for d in deltas], [True] * len(deltas))
                    self.assertEqual([before.add(d) for d in deltas], [False] * len(deltas))
                    continue
                with self.assertRaises((ParseError, EvalError)):
                    own = Registry(case.get("schemas", vector.get("schemas", [])),
                                   case.get("readings", vector.get("readings", [])))
                    evaluate(parse_term(case["term"]), DeltaSet(deltas), root=case.get("root"),
                             registry=own)

    def test_eval_basic(self):
        self.check("eval-basic.json", 15)

    def test_eval_hview(self):
        self.check("eval-hview.json", 10)

    def test_eval_setalgebra(self):
        self.check("eval-setalgebra.json", 4, rejects=7)

    def test_eval_reflective(self):
        self.check("eval-reflective.json", 5)

    def test_eval_expand(self):
        self.check("eval-expand.json", 8)

    def test_eval_holes(self):
        self.check("eval-holes.json", 6)

    def test_eval_resolve(self):
        self.check("eval-resolve.json", 16, rejects=3)

    def test_eval_bytes(self):
        self.check("eval-bytes.json", 6)

    def test_eval_distinct(self):
        self.check("eval-distinct.json", 7, rejects=3)

    def test_eval_relational(self):
        self.check("eval-relational.json", 9, rejects=3)

    def test_eval_aliased(self):
        self.check("eval-aliased.json", 9)

    def test_eval_aliased_closures_and_signatures(self):
        from rhizomatic.alias import closure, relation_signature
        from rhizomatic.eval import effective

        vector = load_l1("eval-aliased.json")
        deltas = fixture_deltas(self, vector)
        named = {item["name"]: d for item, d in zip(vector["fixture"]["deltas"], deltas)}

        def aliased_node(node):
            if isinstance(node, dict):
                if "aliased" in node:
                    return node["aliased"]
                children = node.values()
            elif isinstance(node, list):
                children = node
            else:
                return None
            for child in children:
                found = aliased_node(child)
                if found is not None:
                    return found
            return None

        for case in vector["cases"]:
            if "expectedClosure" not in case:
                continue
            with self.subTest(case["name"]):
                node = aliased_node(parse_term(case["term"]))
                self.assertEqual(closure(node, effective(deltas, None)), case["expectedClosure"])
        self.assertEqual(len(vector["signatures"]), 4)
        for case in vector["signatures"]:
            with self.subTest(case["name"]):
                encoded = relation_signature(named[case["delta"]])
                self.assertEqual(encoded.hex(), case["canonicalHex"])
                self.assertEqual(cbor.decode(encoded), case["signature"])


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
                with self.assertRaises(ParseError) as caught:
                    parse_term(case["term"])
                # The pinned SPEC-2 section 8 kind, and the path where one is pinned.
                self.assertEqual(caught.exception.kind, case["error"]["kind"])
                if "path" in case["error"]:
                    self.assertEqual(caught.exception.path, case["error"]["path"])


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



class SchemaDeltas(unittest.TestCase):
    """schema-deltas.json: term hashes, the bootstrap, and the publish/load round-trip."""

    def setUp(self):
        self.vector = load_l1("schema-deltas.json")

    def test_bootstrap_and_term_hashes(self):
        from rhizomatic.loader import BOOTSTRAP_BODY

        boot = self.vector["bootstrap"]
        self.assertEqual(boot["name"], "rhizomatic.HyperSchemaSchema")
        term = parse_term(boot["termJson"])
        self.assertEqual(cbor.encode(term).hex(), boot["canonicalCborHex"])
        self.assertEqual(term_hash(term), boot["termHash"])
        self.assertEqual(term_hash(BOOTSTRAP_BODY), boot["termHash"])
        self.assertEqual(self.vector["schemaSchema"]["termHash"], term_hash(BOOTSTRAP_BODY))
        self.assertEqual(len(self.vector["termHashes"]), 6)
        for item in self.vector["termHashes"]:
            with self.subTest(item["name"]):
                term = parse_term(item["termJson"])
                self.assertEqual(cbor.encode(term).hex(), item["canonicalCborHex"])
                self.assertEqual(term_hash(term), item["termHash"])

    def test_published_hyperschema_round_trips(self):
        from rhizomatic.delta import claims_from_json, make_delta
        from rhizomatic.loader import HYPER, definition_claims, load_hyperschema

        published = self.vector["published"]
        delta = make_delta(claims_from_json(published["claims"]))
        self.assertEqual(delta.id, published["deltaId"])
        loaded, digest = load_hyperschema([delta], published["schemaEntity"])
        self.assertEqual(loaded["name"], "MovieWithCast")
        self.assertEqual(digest, published["expectedTermHash"])
        again = definition_claims(HYPER, published["schemaEntity"], loaded["name"], loaded["body"],
                                  delta.claims.author, delta.claims.timestamp)
        self.assertEqual(make_delta(again).id, delta.id)

    def test_published_schema_round_trips(self):
        from rhizomatic.delta import claims_from_json, make_delta
        from rhizomatic.loader import SCHEMA, definition_claims, load_schema
        from rhizomatic.registry import parse_reading, schema_hash

        published = self.vector["publishedSchema"]
        delta = make_delta(claims_from_json(published["claims"]))
        self.assertEqual(delta.id, published["deltaId"])
        loaded, digest = load_schema([delta], published["schemaEntity"])
        self.assertEqual(loaded["name"], "MovieView")
        direct = parse_reading(published["schemaJson"])
        self.assertEqual(digest, schema_hash(direct))
        blob = cbor.encode({k: loaded[k] for k in ("props", "default")}).hex()
        self.assertEqual(blob, published["expectedSchemaHex"])
        again = definition_claims(SCHEMA, published["schemaEntity"], "MovieView", direct,
                                  delta.claims.author, delta.claims.timestamp)
        self.assertEqual(make_delta(again).id, delta.id)

    def test_pinned_ref_equals_the_name(self):
        # GUESSES.md G38: the case names no fixture; it is the eval-expand fixture.
        expand = load_l1("eval-expand.json")
        deltas = fixture_deltas(self, expand)
        registry = Registry(expand["schemas"], expand["readings"])
        pinned = self.vector["pinnedRef"]
        result = evaluate(parse_term(pinned["term"]), deltas, registry=registry)
        self.assertEqual(canonical(result).hex(), pinned["expectedCanonicalHex"])


class EvalTime(unittest.TestCase):
    """eval-time.json: validity is a read-time filter at an explicit now (SPEC-2 section 5)."""

    def test_cases_and_expiring_definitions(self):
        from rhizomatic.delta import make_delta
        from rhizomatic.loader import load_hyperschema, load_schema

        vector = load_l1("eval-time.json")
        fixture = {}
        for name, item in vector["fixture"].items():
            fixture[name] = make_delta(claims_from_json(item["claims"]))
            self.assertEqual(fixture[name].id, item["id"])
        # GUESSES.md G37, closed by issue #260: a grouped case names its root.
        self.assertEqual(len(vector["cases"]), 13)
        for case in vector["cases"]:
            with self.subTest(case["name"]):
                deltas = [fixture[name] for name in case["input"]]
                result = evaluate(parse_term(case["term"]), deltas, now=float(case["now"]), root=case.get("root"))
                self.assertEqual(canonical(result).hex(), case["expectedCanonicalHex"])
                if "expectedIds" in case:
                    self.assertEqual(sorted(result.deltas), case["expectedIds"])
                if "expectedView" in case:
                    assert_view(self, result, case["expectedView"])
        # vectors/README.md, "Non-finite numbers": the string stands for the IEEE-754 value.
        # Any other string is a fault of the vector or the runner, never a value to pass on.
        spelled = {"NaN": math.nan, "Infinity": math.inf, "-Infinity": -math.inf}
        self.assertEqual([(c["name"], c["now"]) for c in vector["rejects"]], [
            ("now-nan-rejected", "NaN"),
            ("now-positive-infinity-rejected", "Infinity"),
            ("now-negative-infinity-rejected", "-Infinity"),
        ])
        for case in vector["rejects"]:
            with self.subTest(case["name"]):
                self.assertIn(case["now"], spelled)
                now = spelled[case["now"]]
                deltas = [fixture[name] for name in case["input"]]
                with self.assertRaisesRegex(EvalError, "finite"):
                    evaluate(parse_term(case["term"]), deltas, now=now, root=case.get("root"))
        self.assertEqual(len(vector["expiringDefinitions"]), 2)
        for item in vector["expiringDefinitions"]:
            with self.subTest(item["kind"]):
                delta = make_delta(claims_from_json(item["claims"]))
                self.assertEqual(delta.id, item["id"])
                load = load_hyperschema if item["kind"] == "hyperschema" else load_schema
                loaded = load([delta], item["entity"], now=float(item["validAt"]))
                self.assertEqual(loaded[0]["name"], item["expectedName"])
                self.assertIsNone(load([delta], item["entity"], now=float(item["expiredAt"])))



class Anchored(unittest.TestCase):
    """eval-anchored.json (SPEC-17): S(E), the anchor analysis, and anchored reads."""

    def setUp(self):
        from rhizomatic.anchored import Source

        self.vector = load_l1("eval-anchored.json")
        self.deltas = fixture_deltas(self, self.vector)
        self.named = {item["name"]: d for item, d in zip(self.vector["fixture"]["deltas"], self.deltas)}
        self.name_of = {d.id: name for name, d in self.named.items()}
        self.registry = Registry(self.vector["schemas"], self.vector["readings"])
        self.Source = Source

    def names(self, members):
        return [self.name_of[i] for i in sorted(members)]

    def test_scope_cases(self):
        from rhizomatic.anchored import scope

        self.assertEqual(len(self.vector["scopeCases"]), 6)
        for case in self.vector["scopeCases"]:
            with self.subTest(case["name"]):
                excluded = set(case.get("excluded", []))
                source = self.Source(d for name, d in self.named.items() if name not in excluded)
                self.assertEqual(self.names(scope(source, case["entities"])), case["expectedMembers"])

    def test_analysis_cases(self):
        from rhizomatic.anchored import analyze

        self.assertEqual(len(self.vector["analysisCases"]), 20)
        for case in self.vector["analysisCases"]:
            with self.subTest(case["name"]):
                self.assertEqual(analyze(parse_term(case["term"]), self.registry), case["expected"])

    def test_read_cases(self):
        from rhizomatic.anchored import anchored_read

        self.assertEqual(len(self.vector["readCases"]), 8)
        for case in self.vector["readCases"]:
            with self.subTest(case["name"]):
                term = parse_term(case["term"])
                now = float(case["now"])
                result, found, members = anchored_read(term, self.Source(self.deltas), case["root"], now=now,
                                                       registry=self.registry)
                self.assertEqual(found, case["expectedScope"])
                self.assertEqual(self.names(members), case["expectedMembers"])
                self.assertEqual(canonical(result).hex(), case["expectedCanonicalHex"])
                whole = evaluate(term, self.deltas, now=now, root=case["root"], registry=self.registry)
                self.assertEqual(canonical(whole).hex(), case["expectedCanonicalHex"])


class AliasedPolicy(unittest.TestCase):
    """Issue #258: a direct policy call refuses an aliased order before any entry, also with none."""

    def test_apply_policy_with_no_entry(self):
        from rhizomatic.resolve import ALIASED_READING_ORDER, apply_policy
        from rhizomatic.term import parse_policy

        def policy(match):
            pred = {"or": ["true", {"not": {"hasPointer": {"context": match}}}]}
            order = {"byPred": {"pred": pred, "then": "lexById"}}
            return parse_policy({"absentAs": {"const": "fallback", "then": {"conflicts": {"order": order}}}})

        self.assertEqual(apply_policy(policy({"exact": "value"}), [], "e:1", None), "fallback")
        with self.assertRaisesRegex(EvalError, re.escape(ALIASED_READING_ORDER)):
            apply_policy(policy({"aliased": {"name": "value"}}), [], "e:1", None)


if __name__ == "__main__":
    unittest.main()
