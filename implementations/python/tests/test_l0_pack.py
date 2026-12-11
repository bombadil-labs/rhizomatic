"""L0 step 9: the pack round-trip (SPEC-8), and the index checks of the pack reader."""

import unittest

from rhizomatic import cbor, pack
from rhizomatic.delta import Claims, DeltaRef, EntityRef, Pointer, canonical_bytes, claims_from_json, make_delta

from .support import load


def deltas_of(vector):
    return [make_delta(claims_from_json(d["claims"]), d.get("sig")) for d in vector["deltas"]]


class PackRoundTrip(unittest.TestCase):
    def check(self, relative):
        vector = load(relative)
        deltas = deltas_of(vector)
        data = pack.pack(deltas)
        self.assertEqual(data.hex(), vector["packHex"])
        self.assertEqual(pack.pack_id(data), vector["packId"])
        # The pinned bytes unpack to the same set, with each sig kept byte for byte.
        out = pack.unpack(bytes.fromhex(vector["packHex"]))
        expected = sorted(deltas, key=lambda d: d.id)
        self.assertEqual([d.id for d in out], [d.id for d in expected])
        self.assertEqual([d.sig for d in out], [d.sig for d in expected])
        # SPEC-8 section 4: each member rehydrates to its canonical bytes, byte for byte.
        self.assertEqual([canonical_bytes(d.claims) for d in out], [canonical_bytes(d.claims) for d in expected])
        # Order of the input does not matter.
        self.assertEqual(pack.pack(list(reversed(deltas))), data)

    def test_pack(self):
        self.check("l0-pack/pack.json")

    def test_pack_bytes(self):
        self.check("l0-pack/pack-bytes.json")

    def test_pack_far_timestamp(self):
        # SPEC-8 section 3.1: a member whose dt does not give back its timestamp is stored loose.
        self.check("l0-pack/pack-far-timestamp.json")
        value = cbor.decode(bytes.fromhex(load("l0-pack/pack-far-timestamp.json")["packHex"]))
        self.assertEqual([len(value[k]) for k in ("envelopes", "members", "loose")], [6, 1, 4])


class InvalidIndex(unittest.TestCase):
    def test_out_of_range_index_is_refused(self):
        vector = load("l0-pack/invalid-index.json")
        self.assertEqual(len(vector["cases"]), 2)
        for case in vector["cases"]:
            with self.subTest(case["name"]):
                with self.assertRaises(pack.PackError) as caught:
                    pack.unpack(bytes.fromhex(case["hex"]))
                self.assertEqual(str(caught.exception), case["error"])


def _delta(author, timestamp, pointers, valid_until=None):
    return make_delta(Claims(float(timestamp), float(timestamp), author, pointers, valid_until))


class Dehydration(unittest.TestCase):
    """Rules of SPEC-8 section 3.1 that no vector reaches (GUESSES.md G24)."""

    def setUp(self):
        self.member = _delta("alice", 100, [Pointer("name", EntityRef("x", "name")), Pointer("v", "X")])
        self.other = _delta("bob", 107, [Pointer("v", 1.5)])
        self.manifest = _delta(
            "alice",
            100,
            [Pointer("rhizomatic.txn.member", DeltaRef(self.member.id)), Pointer("rhizomatic.txn.member", DeltaRef(self.other.id))],
        )

    def test_shared_author_and_timestamp_are_omitted(self):
        data = pack.pack([self.member, self.other, self.manifest])
        value = cbor.decode(data)
        self.assertEqual(len(value["envelopes"]), 1)
        self.assertEqual(value["loose"], [])
        records = {value["strings"][int(r["i"])]: r for r in value["members"]}
        same = records[self.member.id]
        self.assertNotIn("a", same)
        self.assertNotIn("dt", same)
        diverged = records[self.other.id]
        self.assertEqual(value["strings"][int(diverged["a"])], "bob")
        self.assertEqual(diverged["dt"], 7.0)
        self.assertEqual([d.id for d in pack.unpack(data)], sorted([self.member.id, self.other.id, self.manifest.id]))

    def test_envelopes_win(self):
        outer = _delta("carol", 200, [Pointer("rhizomatic.txn.member", DeltaRef(self.manifest.id))])
        value = cbor.decode(pack.pack([self.member, self.other, self.manifest, outer]))
        self.assertEqual(len(value["envelopes"]), 2)
        self.assertEqual(len(value["members"]), 2)

    def test_a_member_role_with_a_primitive_target_is_not_a_manifest(self):
        fake = _delta("dave", 1, [Pointer("rhizomatic.txn.member", self.member.id)])
        value = cbor.decode(pack.pack([self.member, fake]))
        self.assertEqual(value["envelopes"], [])
        self.assertEqual(len(value["loose"]), 2)

    def test_unclaimed_manifest_member_absent_stays_loose(self):
        value = cbor.decode(pack.pack([self.member]))
        self.assertEqual(len(value["loose"]), 1)

    def test_dt_that_does_not_round_trip_is_stored_loose(self):
        # SPEC-8 section 3.1, ERRATA-8 P6, GUESSES.md G21.
        # The member at 1 under a manifest at 1e300: dt = -1e300, and 1e300 + dt = 0, not 1.
        near = _delta("eve", 1, [Pointer("v", "near")])
        far = _delta("eve", 1e300, [Pointer("rhizomatic.txn.member", DeltaRef(near.id))])
        data = pack.pack([far, near])
        value = cbor.decode(data)
        self.assertEqual(value["members"], [])
        self.assertEqual([value["strings"][int(r["i"])] for r in value["loose"]], [near.id])
        self.assertEqual([d.id for d in pack.unpack(data)], sorted([near.id, far.id]))
        # A dt that overflows to an infinity is stored loose too.
        top = _delta("eve", 1.7976931348623157e308, [Pointer("v", "top")])
        bottom = _delta("eve", -1.7976931348623157e308, [Pointer("rhizomatic.txn.member", DeltaRef(top.id))])
        self.assertEqual(len(cbor.decode(pack.pack([top, bottom]))["loose"]), 1)
        self.assertEqual(len(pack.unpack(pack.pack([top, bottom]))), 2)
        # The other direction round-trips: 1 + (1e300 - 1) is 1e300 in f64.
        member = _delta("eve", 1e300, [Pointer("v", "far")])
        manifest = _delta("eve", 1, [Pointer("rhizomatic.txn.member", DeltaRef(member.id))])
        self.assertEqual(len(pack.unpack(pack.pack([member, manifest]))), 2)


class ReaderIsStrict(unittest.TestCase):
    """GUESSES.md G19 and G20."""

    def setUp(self):
        self.data = bytes.fromhex(load("l0-pack/pack.json")["packHex"])
        self.value = cbor.decode(self.data)

    def test_a_member_stored_loose_is_refused(self):
        member = next(d for d in pack.unpack(self.data) if any(
            self.value["strings"][int(r["i"])] == d.id for r in self.value["members"]))
        value = cbor.decode(self.data)
        value["members"] = [r for r in value["members"] if value["strings"][int(r["i"])] != member.id]
        index = {s: float(i) for i, s in enumerate(value["strings"])}
        record = {"a": index[member.claims.author], "i": index[member.id], "t": member.claims.timestamp,
                  "f": member.claims.valid_from, "p": []}
        # Rebuild the pointer records from the member's own pointers.
        for p in member.claims.pointers:
            ptr = {"r": index[p.role]}
            t = p.target
            if isinstance(t, EntityRef):
                ptr["e"] = index[t.id]
            elif isinstance(t, DeltaRef):
                ptr["d"] = index[t.delta]
            elif isinstance(t, bool):
                ptr["b"] = t
            elif isinstance(t, float):
                ptr["n"] = t
            else:
                ptr["s"] = index[t]
            if isinstance(t, (EntityRef, DeltaRef)) and t.context is not None:
                ptr["c"] = index[t.context]
            record["p"].append(ptr)
        if member.claims.valid_until is not None:
            record["u"] = member.claims.valid_until
        if member.sig is not None:
            record["s"] = index[member.sig]
        value["loose"] = sorted(value["loose"] + [record], key=lambda r: value["strings"][int(r["i"])])
        with self.assertRaises(pack.PackError) as caught:
            pack.unpack(cbor.encode(value))
        self.assertIn("not the canonical pack", str(caught.exception))

    def test_explicit_zero_dt_is_refused(self):
        value = cbor.decode(self.data)
        envelope_t = value["envelopes"][0]["t"]
        record = value["members"][0]
        # Make the member's timestamp equal the envelope's and write dt = 0 out: not canonical.
        record["dt"] = 0.0
        with self.assertRaises(pack.PackError):
            pack.unpack(cbor.encode(value))
        self.assertIsInstance(envelope_t, float)

    def test_a_fractional_index_is_refused(self):
        value = cbor.decode(self.data)
        value["loose"][0]["a"] = value["loose"][0]["a"] + 0.5
        with self.assertRaises(pack.PackError) as caught:
            pack.unpack(cbor.encode(value))
        self.assertEqual(str(caught.exception), "pack: a index out of range")

    def test_a_record_that_does_not_rehydrate_is_refused(self):
        value = cbor.decode(self.data)
        value["loose"][0]["t"] = value["loose"][0]["t"] + 1.0
        with self.assertRaises(pack.PackError) as caught:
            pack.unpack(cbor.encode(value))
        self.assertIn("rehydrate", str(caught.exception))

    def test_unknown_version_is_refused(self):
        value = cbor.decode(self.data)
        value["version"] = 1.0
        with self.assertRaises(pack.PackError):
            pack.unpack(cbor.encode(value))


if __name__ == "__main__":
    unittest.main()
