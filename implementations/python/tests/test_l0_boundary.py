"""Host-boundary tests that a JSON vector file cannot express (vectors/README.md, attack step 3)."""

import unittest

from rhizomatic.delta import (
    Bytes,
    Claims,
    DeltaError,
    DeltaRef,
    EntityRef,
    Pointer,
    b64u_decode,
    b64u_encode,
    canonical_bytes,
    claims_from_json,
    loads_profile,
)


def claims(target=None, **overrides):
    fields = {"timestamp": 0.0, "valid_from": 0.0, "author": "a", "pointers": [Pointer("r", "x" if target is None else target)]}
    fields.update(overrides)
    return Claims(**fields)


class NativeIntegers(unittest.TestCase):
    """SPEC-1 section 4.1, ERRATA D14: a native integer term is refused, never coerced."""

    def test_native_integer_primitive_is_refused(self):
        with self.assertRaises(DeltaError):
            Pointer("answer", 42)
        self.assertEqual(Pointer("answer", 42.0).target, 42.0)

    def test_native_integer_time_fields_are_refused(self):
        for field in ("timestamp", "valid_from", "valid_until"):
            with self.subTest(field):
                with self.assertRaises(DeltaError):
                    claims(**{field: 5})

    def test_boolean_is_not_a_number(self):
        with self.assertRaises(DeltaError):
            claims(timestamp=True)
        with self.assertRaises(DeltaError):
            claims_from_json({"timestamp": True, "validFrom": 0, "author": "a", "pointers": [{"role": "r", "target": "x"}]})

    def test_the_json_parser_is_the_one_coercion_point(self):
        as_integer = claims_from_json({"timestamp": 42, "validFrom": 42, "author": "a", "pointers": [{"role": "r", "target": 42}]})
        as_float = claims_from_json({"timestamp": 42.0, "validFrom": 42.0, "author": "a", "pointers": [{"role": "r", "target": 42.0}]})
        self.assertEqual(canonical_bytes(as_integer), canonical_bytes(as_float))

    def test_true_and_one_are_different_claims(self):
        # GUESSES.md G11: Python says True == 1.0.
        self.assertNotEqual(Pointer("r", True), Pointer("r", 1.0))
        self.assertNotEqual(canonical_bytes(claims(True)), canonical_bytes(claims(1.0)))
        self.assertEqual(len({Pointer("r", True), Pointer("r", 1.0)}), 2)

    def test_negative_zero_is_positive_zero(self):
        self.assertEqual(canonical_bytes(claims(-0.0)), canonical_bytes(claims(0.0)))


class NonFiniteNumbers(unittest.TestCase):
    def test_native_non_finite_numbers_are_refused(self):
        for value in (float("nan"), float("inf"), float("-inf")):
            with self.assertRaises(DeltaError):
                Pointer("r", value)
            with self.assertRaises(DeltaError):
                claims(timestamp=value)

    def test_json_tokens_python_would_accept(self):
        # GUESSES.md G7.
        for text in ("NaN", "Infinity", "-Infinity", "1e400", "-1e400"):
            with self.subTest(text):
                with self.assertRaises(DeltaError):
                    loads_profile('{"timestamp": %s}' % text)

    def test_integer_token_that_overflows(self):
        document = loads_profile('{"timestamp": 1%s, "validFrom": 0, "author": "a", "pointers": [{"role": "r", "target": "x"}]}' % ("0" * 400))
        with self.assertRaises(DeltaError):
            claims_from_json(document)

    def test_integer_token_past_the_host_digit_limit(self):
        # GUESSES.md G16: Python's int() stops at 4300 digits with a plain ValueError.
        with self.assertRaises(DeltaError):
            loads_profile('{"timestamp": 1%s}' % ("0" * 5000))

    def test_integer_token_beyond_2_pow_53_rounds_to_nearest(self):
        # GUESSES.md G6.
        document = loads_profile('{"timestamp": 9007199254740993, "validFrom": 0, "author": "a", "pointers": [{"role": "r", "target": "x"}]}')
        self.assertEqual(claims_from_json(document).timestamp, 9007199254740992.0)


class JsonShape(unittest.TestCase):
    def test_repeated_key_is_refused(self):
        # GUESSES.md G8.
        with self.assertRaises(DeltaError):
            loads_profile('{"role": "a", "role": "b", "target": "x"}')

    def test_unpaired_surrogate_is_refused(self):
        # GUESSES.md G9.
        document = loads_profile('{"timestamp": 0, "validFrom": 0, "author": "a", "pointers": [{"role": "\\ud800", "target": "x"}]}')
        with self.assertRaises(DeltaError):
            claims_from_json(document)
        with self.assertRaises(DeltaError):
            Pointer("r", "\ud800")

    def test_empty_entity_id_and_any_delta_string_are_admitted(self):
        # GUESSES.md G10: the spec names no rule for them.
        self.assertEqual(EntityRef("").id, "")
        self.assertEqual(DeltaRef("not-a-hash").delta, "not-a-hash")

    def test_empty_context_and_empty_mime_are_refused(self):
        with self.assertRaises(DeltaError):
            EntityRef("e", "")
        with self.assertRaises(DeltaError):
            DeltaRef("1e20", "")
        with self.assertRaises(DeltaError):
            Bytes("", b"x")

    def test_valid_until_must_follow_valid_from(self):
        with self.assertRaises(DeltaError):
            claims(valid_from=10.0, valid_until=10.0)
        self.assertEqual(claims(valid_from=10.0, valid_until=11.0).valid_until, 11.0)


class Base64Url(unittest.TestCase):
    def test_round_trip_of_every_tail_shape(self):
        for length in range(0, 10):
            data = bytes(range(250, 250 + length)) if length < 6 else bytes(range(length))
            data = bytes(b % 256 for b in data)
            self.assertEqual(b64u_decode(b64u_encode(data)), data)

    def test_known_values(self):
        self.assertEqual(b64u_encode(b"f"), "Zg")
        self.assertEqual(b64u_encode(b"fo"), "Zm8")
        self.assertEqual(b64u_encode(bytes.fromhex("89504e47")), "iVBORw")
        self.assertEqual(b64u_encode(b"\xfb\xff"), "-_8")


if __name__ == "__main__":
    unittest.main()
