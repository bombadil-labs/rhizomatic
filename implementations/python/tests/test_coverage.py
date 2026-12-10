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
    "l0-pack/pack.json": "test_l0_pack",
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


if __name__ == "__main__":
    unittest.main()
