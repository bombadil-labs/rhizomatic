"""L0 step 8: delta-set operations and the provisional set digest (ERRATA D10)."""

import itertools
import unittest

from rhizomatic.delta import claims_from_json, make_delta
from rhizomatic.deltaset import DeltaSet, set_digest

from .support import load


class SetDigest(unittest.TestCase):
    def setUp(self):
        self.deltas = [make_delta(claims_from_json(case["claims"])) for case in load("l0-delta/deltas.json")]
        self.vector = load("l0-delta/set-digest.json")

    def test_digest_of_the_deltas_file(self):
        full = DeltaSet(self.deltas)
        self.assertEqual(full.ids(), self.vector["ids"])
        self.assertEqual(full.digest(), self.vector["digest"])
        self.assertEqual(set_digest(reversed(self.vector["ids"])), self.vector["digest"])

    def test_ingestion_order_does_not_change_the_set(self):
        expected = self.vector["digest"]
        for rotation in range(len(self.deltas)):
            order = self.deltas[rotation:] + self.deltas[:rotation]
            self.assertEqual(DeltaSet(order).digest(), expected)
        self.assertEqual(DeltaSet(reversed(self.deltas)).digest(), expected)
        self.assertEqual(DeltaSet(self.deltas + self.deltas).digest(), expected)

    def test_merge_is_commutative_associative_idempotent(self):
        parts = [DeltaSet(self.deltas[0:4]), DeltaSet(self.deltas[2:7]), DeltaSet(self.deltas[5:10])]
        for a, b, c in itertools.permutations(parts):
            self.assertEqual(a.merge(b), b.merge(a))
            self.assertEqual(a.merge(b).merge(c), a.merge(b.merge(c)))
            self.assertEqual(a.merge(a), a)
        self.assertEqual(parts[0].merge(parts[1]).merge(parts[2]).digest(), self.vector["digest"])

    def test_fork_and_federate(self):
        full = DeltaSet(self.deltas)
        by_b = full.fork(lambda delta: delta.claims.author == "did:key:zAuthorB")
        self.assertEqual(len(by_b), 1)
        rest = full.fork(lambda delta: delta.claims.author != "did:key:zAuthorB")
        self.assertEqual(rest.federate(full, lambda delta: delta.claims.author == "did:key:zAuthorB"), full)
        self.assertNotEqual(rest.digest(), full.digest())


if __name__ == "__main__":
    unittest.main()
