"""The green gate loads every vector file of each level that witness.json declares."""

import json
import unittest
from pathlib import Path

from .support import VECTORS

# Each file, and the test module that loads it.
L0_FILES = {
    "keys/keys.json": "test_l0_signatures",
    "l0-delta/cbor-invalid-length.json": "test_l0_cbor",
    "l0-delta/cbor-nesting.json": "test_l0_cbor",
    "l0-delta/cbor-primitives.json": "test_l0_cbor",
    "l0-delta/deltas-bytes.json": "test_l0_deltas",
    "l0-delta/deltas-invalid.json": "test_l0_deltas",
    "l0-delta/deltas-sig-edge.json": "test_l0_signatures",
    "l0-delta/deltas-signed.json": "test_l0_signatures",
    "l0-delta/deltas-text.json": "test_l0_deltas",
    "l0-delta/deltas.json": "test_l0_deltas",
    "l0-delta/set-digest.json": "test_l0_set",
    "l0-pack/invalid-index.json": "test_l0_pack",
    "l0-pack/pack-bytes.json": "test_l0_pack",
    "l0-pack/pack-far-timestamp.json": "test_l0_pack",
    "l0-pack/pack.json": "test_l0_pack",
}

# Level 1: every file of l1-eval/, each loaded by test_l1_eval.
L1_FILES = {
    "l1-eval/" + name: "test_l1_eval"
    for name in (
        "eval-aliased.json", "eval-anchored.json", "eval-basic.json", "eval-bytes.json",
        "eval-distinct.json", "eval-expand.json", "eval-holes.json", "eval-hview.json",
        "eval-parse-errors.json", "eval-reflective.json", "eval-relational.json",
        "eval-resolve.json", "eval-setalgebra.json", "eval-strict-keys.json", "eval-time.json",
        "schema-deltas.json",
    )
}

TESTS = Path(__file__).resolve().parent


class Coverage(unittest.TestCase):
    def test_every_l0_vector_file_has_a_test(self):
        witness = json.loads((TESTS.parent / "witness.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(witness["conformanceLevel"], 0)
        present = {
            str(path.relative_to(VECTORS))
            for folder in ("keys", "l0-delta", "l0-pack")
            for path in (VECTORS / folder).glob("*.json")
        }
        self.assertEqual(present, set(L0_FILES))
        for relative, module in L0_FILES.items():
            with self.subTest(relative):
                self.assertIn(relative, (TESTS / (module + ".py")).read_text(encoding="utf-8"))

    def test_every_l1_vector_file_has_a_test(self):
        witness = json.loads((TESTS.parent / "witness.json").read_text(encoding="utf-8"))
        if witness["conformanceLevel"] < 1:
            self.skipTest("Level 1 is not declared")
        present = {str(path.relative_to(VECTORS)) for path in (VECTORS / "l1-eval").glob("*.json")}
        self.assertEqual(present, set(L1_FILES))
        source = (TESTS / "test_l1_eval.py").read_text(encoding="utf-8")
        for relative in L1_FILES:
            with self.subTest(relative):
                self.assertIn('"%s"' % relative.split("/", 1)[1], source)


if __name__ == "__main__":
    unittest.main()
