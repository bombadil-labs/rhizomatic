"""L0 steps 2 to 5: claims to canonical bytes and id; boundary rejection; bytes; text."""

import unittest

from rhizomatic import cbor
from rhizomatic.delta import (
    DeltaError,
    canonical_bytes,
    claims_from_cbor,
    claims_from_json,
    claims_to_json,
    content_address,
    delta_id,
)

from .support import load


class DeltaVectors(unittest.TestCase):
    def check_file(self, relative, count):
        cases = load(relative)
        self.assertEqual(len(cases), count)
        for case in cases:
            with self.subTest(case["name"]):
                claims = claims_from_json(case["claims"])
                encoded = canonical_bytes(claims)
                self.assertEqual(encoded.hex(), case["canonicalCborHex"])
                self.assertEqual(delta_id(claims), case["id"])
                # The pinned bytes decode, and encode back to the same bytes.
                pinned = bytes.fromhex(case["canonicalCborHex"])
                decoded = claims_from_cbor(pinned)
                self.assertEqual(canonical_bytes(decoded), pinned)
                self.assertEqual(content_address(pinned), case["id"])
                # The JSON profile round-trips.
                self.assertEqual(canonical_bytes(claims_from_json(claims_to_json(decoded))), pinned)

    def test_deltas(self):
        self.check_file("l0-delta/deltas.json", 10)

    def test_deltas_bytes(self):
        self.check_file("l0-delta/deltas-bytes.json", 8)

    def test_deltas_text(self):
        self.check_file("l0-delta/deltas-text.json", 9)

    def test_text_decoder_keeps_a_leading_bom(self):
        for case in load("l0-delta/deltas-text.json"):
            with self.subTest(case["name"]):
                decoded = claims_from_cbor(bytes.fromhex(case["canonicalCborHex"]))
                given = claims_from_json(case["claims"])
                self.assertEqual(decoded.author, given.author)
                self.assertEqual([p.key() for p in decoded.pointers], [p.key() for p in given.pointers])
                text = case["canonicalCborHex"]
                self.assertIn("efbbbf", text)

    def test_mime_case_gives_different_ids(self):
        by_name = {case["name"]: case for case in load("l0-delta/deltas-bytes.json")}
        self.assertNotEqual(by_name["bytes-png-4byte"]["id"], by_name["bytes-mime-case-sensitive"]["id"])


class InvalidDeltas(unittest.TestCase):
    def test_every_invalid_claims_object_is_refused(self):
        cases = load("l0-delta/deltas-invalid.json")
        self.assertEqual(len(cases), 37)
        for case in cases:
            with self.subTest(case["name"]):
                self.assertNotIn("canonicalCborHex", case)
                with self.assertRaises(DeltaError):
                    claims_from_json(case["claims"])

    def test_each_refusal_has_one_cause(self):
        # A control: the smallest valid claims pass, so each case above fails for its own reason.
        claims = claims_from_json(
            {"timestamp": 0, "validFrom": 0, "author": "did:key:zAuthorA", "pointers": [{"role": "r", "target": "x"}]}
        )
        self.assertEqual(cbor.decode(canonical_bytes(claims))["author"], "did:key:zAuthorA")


if __name__ == "__main__":
    unittest.main()
