"""L0 steps 6 and 7: keys, pinned deterministic signatures, the strict acceptance criterion."""

import unittest

from rhizomatic import ed25519
from rhizomatic.delta import (
    Delta,
    DeltaError,
    canonical_bytes,
    claims_from_json,
    delta_id,
    sign_claims,
    signature_verifies,
    verify_delta,
)

from .support import load


class Rfc8032(unittest.TestCase):
    """RFC 8032 section 7.1, TEST 1 and TEST 2."""

    def test_rfc_vectors(self):
        cases = [
            (
                "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60",
                "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a",
                "",
                "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155"
                "5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b",
            ),
            (
                "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb",
                "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c",
                "72",
                "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da"
                "085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00",
            ),
        ]
        for seed_hex, public_hex, message_hex, signature_hex in cases:
            seed = bytes.fromhex(seed_hex)
            message = bytes.fromhex(message_hex)
            self.assertEqual(ed25519.public_key(seed).hex(), public_hex)
            self.assertEqual(ed25519.sign(seed, message).hex(), signature_hex)
            self.assertTrue(ed25519.verify_strict(bytes.fromhex(public_hex), message, bytes.fromhex(signature_hex)))
            self.assertFalse(
                ed25519.verify_strict(bytes.fromhex(public_hex), message + b"x", bytes.fromhex(signature_hex))
            )


class Keys(unittest.TestCase):
    def test_public_keys_derive_from_the_seeds(self):
        keys = load("keys/keys.json")
        self.assertEqual(len(keys), 5)
        for key in keys:
            with self.subTest(key["keyId"]):
                public = ed25519.public_key(bytes.fromhex(key["seedHex"]))
                self.assertEqual(public.hex(), key["publicKeyHex"])
                self.assertEqual("ed25519:" + public.hex(), key["author"])


class SignedDeltas(unittest.TestCase):
    def setUp(self):
        self.seeds = {key["keyId"]: bytes.fromhex(key["seedHex"]) for key in load("keys/keys.json")}

    def test_signatures_are_reproduced_and_verify(self):
        cases = load("l0-delta/deltas-signed.json")
        self.assertEqual(len(cases), 4)
        for case in cases:
            with self.subTest(case["name"]):
                claims = claims_from_json(case["claims"])
                self.assertEqual(canonical_bytes(claims).hex(), case["canonicalCborHex"])
                delta = sign_claims(claims, self.seeds[case["keyId"]])
                self.assertEqual(delta.id, case["id"])
                self.assertEqual(delta.sig, case["sig"])
                self.assertEqual(verify_delta(delta), "verified")
                # One flipped bit in the signature, and one in the id, must not verify.
                flipped = bytes.fromhex(case["sig"])
                flipped = bytes([flipped[0] ^ 1]) + flipped[1:]
                self.assertEqual(verify_delta(Delta(delta.id, claims, flipped.hex())), "invalid")

    def test_signing_refuses_an_author_that_is_not_the_key(self):
        case = load("l0-delta/deltas-signed.json")[0]
        claims = claims_from_json(case["claims"])
        with self.assertRaises(DeltaError):
            sign_claims(claims, self.seeds["test-key-2"])

    def test_a_wrong_id_is_invalid_before_the_signature_is_read(self):
        case = load("l0-delta/deltas-signed.json")[0]
        claims = claims_from_json(case["claims"])
        wrong = "1e20" + "00" * 32
        self.assertEqual(verify_delta(Delta(wrong, claims, case["sig"])), "invalid")

    def test_unsigned_delta(self):
        claims = claims_from_json(load("l0-delta/deltas.json")[0]["claims"])
        self.assertEqual(verify_delta(Delta(delta_id(claims), claims)), "unsigned")


class SignatureEdgeCases(unittest.TestCase):
    def test_strict_criterion_clause_by_clause(self):
        cases = load("l0-delta/deltas-sig-edge.json")
        self.assertEqual(len(cases), 10)
        verdicts = []
        for case in cases:
            with self.subTest(case["name"]):
                claims = claims_from_json(case["claims"])
                self.assertEqual(delta_id(claims), case["id"])
                verdict = verify_delta(Delta(case["id"], claims, case["sig"]))
                self.assertEqual(verdict, case["verdict"])
                verdicts.append(verdict)
        self.assertEqual(verdicts.count("verified"), 2)

    def test_spelling_of_author_and_signature(self):
        # GUESSES.md G13: uppercase hex and a wrong length do not name a key or a signature.
        case = load("l0-delta/deltas-sig-edge.json")[0]
        author = case["claims"]["author"]
        self.assertTrue(signature_verifies(case["id"], author, case["sig"]))
        self.assertFalse(signature_verifies(case["id"], author.upper().replace("ED25519", "ed25519"), case["sig"]))
        self.assertFalse(signature_verifies(case["id"], author, case["sig"].upper()))
        self.assertFalse(signature_verifies(case["id"], author, case["sig"][:-2]))
        self.assertFalse(signature_verifies(case["id"], "did:key:zAuthorA", case["sig"]))


if __name__ == "__main__":
    unittest.main()
