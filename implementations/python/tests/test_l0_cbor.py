"""L0 step 1: the canonical CBOR encoder and the profile reader."""

import unittest

from rhizomatic import cbor
from rhizomatic.delta import json_number

from .support import load


class JsonParser(unittest.TestCase):
    def test_parser_is_correctly_rounded(self):
        # vectors/README.md: test the JSON parser directly before anything else.
        value = load("l0-delta/cbor-primitives.json")[7]["value"]
        self.assertEqual(value, 2.0**-24)
        self.assertEqual(float("5.960464477539063e-8"), 2.0**-24)


class CborPrimitives(unittest.TestCase):
    def test_every_primitive_encodes_to_its_hex(self):
        cases = load("l0-delta/cbor-primitives.json")
        self.assertEqual(len(cases), 28)
        for case in cases:
            with self.subTest(case["name"]):
                kind = case["kind"]
                if kind == "float":
                    value = json_number(case["value"], "value")
                elif kind == "bstr":
                    value = bytes.fromhex(case["value"])
                elif kind in ("tstr", "bool"):
                    value = case["value"]
                else:
                    self.fail("unknown kind %r" % kind)
                encoded = cbor.encode(value)
                self.assertEqual(encoded.hex(), case["hex"])
                decoded = cbor.decode(encoded)
                self.assertIs(type(decoded), type(value))
                self.assertEqual(decoded, value)

    def test_negative_zero_becomes_positive_zero(self):
        self.assertEqual(cbor.encode(-0.0).hex(), "f90000")

    def test_native_integer_is_refused(self):
        with self.assertRaises(cbor.CborError):
            cbor.encode(1)
        with self.assertRaises(cbor.CborError):
            cbor.encode({"a": [0]})

    def test_non_finite_is_refused(self):
        for value in (float("nan"), float("inf"), float("-inf")):
            with self.assertRaises(cbor.CborError):
                cbor.encode(value)

    def test_map_keys_sort_by_encoded_bytes(self):
        # "validUntil" is longer than "timestamp": the length head decides first.
        encoded = cbor.encode({"validUntil": True, "b": True, "aa": True, "timestamp": True})
        self.assertEqual(list(cbor.decode(encoded)), ["b", "aa", "timestamp", "validUntil"])


class CborInvalidLength(unittest.TestCase):
    def test_advertised_length_beyond_the_input(self):
        cases = load("l0-delta/cbor-invalid-length.json")
        self.assertEqual(len(cases), 3)
        for case in cases:
            with self.subTest(case["name"]):
                with self.assertRaises(cbor.CborError) as caught:
                    cbor.decode(bytes.fromhex(case["hex"]))
                self.assertEqual(str(caught.exception), case["error"])


class CborNesting(unittest.TestCase):
    def test_reader_depth_limit(self):
        cases = load("l0-delta/cbor-nesting.json")
        self.assertEqual(len(cases), 4)
        for case in cases:
            with self.subTest(case["name"]):
                data = bytes.fromhex(case["prefixHex"]) * case["repeat"] + bytes.fromhex(case["suffixHex"])
                if case["expected"] == "valid":
                    self.assertEqual(cbor.encode(cbor.decode(data)), data)
                else:
                    with self.assertRaises(cbor.CborError) as caught:
                        cbor.decode(data)
                    self.assertEqual(str(caught.exception), case["expected"])


class CborReaderIsStrict(unittest.TestCase):
    """GUESSES.md G4: the reader accepts exactly what the encoder can emit."""

    def test_non_canonical_items_are_refused(self):
        refused = {
            "negative zero": "f98000",
            "float32 that float16 holds": "fa3f800000",
            "float64 that float16 holds": "fb3ff0000000000000",
            "NaN": "f97e00",
            "Infinity": "f97c00",
            "unsigned integer": "01",
            "negative integer": "20",
            "long length head": "780161",
            "null": "f6",
            "undefined": "f7",
            "tag": "c0f4",
            "indefinite array": "9fff",
            "indefinite text": "7f6161ff",
            "keys out of order": "a26162f46161f4",
            "repeated key": "a26161f46161f4",
            "non-text key": "a1f4f4",
            "invalid UTF-8": "62c328",
            "trailing bytes": "f4f4",
            "empty input": "",
        }
        for name, hex_text in refused.items():
            with self.subTest(name):
                with self.assertRaises(cbor.CborError):
                    cbor.decode(bytes.fromhex(hex_text))

    def test_depth_is_checked_before_the_end_of_input(self):
        # GUESSES.md G5.
        with self.assertRaises(cbor.CborError) as caught:
            cbor.decode(bytes.fromhex("81") * 257)
        self.assertEqual(str(caught.exception), "cbor: nesting depth exceeded")


if __name__ == "__main__":
    unittest.main()
