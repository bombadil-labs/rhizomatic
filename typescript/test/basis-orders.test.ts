// Slice 4.9 (docs/alg2/4-9-basis-reader.md), evidence 3: vectors/alg2/basis.md §§7–8 and one-field
// variations of every key and response schema and of both result records. Expected items, orders,
// commitments and concatenations are built by the hand encoder of ./basis-fixture.ts and checked
// against the published values before the witness reads anything. The §8 outcomes come from a
// predicate written here from 14 §2 and 06 §2, one item at a time.
//
// Why do "z" and "aa" sort one way as targets in a key and the other way as request names? A key
// is ordered by its complete encoded pair: the Text head 61 of "z" precedes the head 62 of "aa"
// because the head carries the length. A name is ordered by its UTF-8 scalars: "aa" before "z".
// In a typed Set, the values "aa" precede "z" too; the table order is never used inside a Set.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes, basisDigest, basisField, basisFields, basisRequest, basisRequests, decodeBasis, projectBasis } from "../src/basis.ts";
import { resultBytes } from "../src/result.ts";
import { inspectValue } from "../src/value.ts";
import {
  AA_COMP, ar, basisHex, bs, candidatesOf, clean, D, decoded, E_PAIR, EIGHT, emptyResponse, entry, hex, J, K, MIXED, MIXED_ENTRIES,
  MIXED_KEYS, MIXED_SPEC, outcome, pair, rebuild, rec, responseT, S_SPEC, sha, standalone, tx, unhex, WIDE, WIDE_SPEC, Z_COMP, Z_PAIR,
  type BasisSpec, type Entry, type Issuer,
} from "./basis-fixture.ts";
import { HEADER_T, INCOMING_T, incomingKey, POINTER_T, PROOF_T, tg } from "./hand.ts";

const measure = (h: string) => [unhex(h).length, sha(h)] as const;

describe("§7 three different orders: Mixed", () => {
  test("Mixed: 2,845 octets, its digest, 13 entries in order and their 13 commitments", () => {
    const h = basisHex(MIXED_SPEC);
    assert.deepEqual(measure(h), [MIXED.octets, MIXED.digest]);
    // The orders claimed in §7, checked on the hand bytes: 3 before 4 at 61 versus 62, 5 before 6
    // at 64 versus 67 in the first field name.
    const key = (i: number) => clean(MIXED_ENTRIES[i]!.key);
    const firstDiff = (x: string, y: string) => {
      let i = 0;
      while (x.slice(i, i + 2) === y.slice(i, i + 2)) i += 2;
      return [x.slice(i, i + 2), y.slice(i, i + 2)];
    };
    assert.deepEqual(firstDiff(key(3), key(4)), ["61", "62"]);
    assert.deepEqual(firstDiff(key(5), key(6)), ["64", "67"]);
    const b = decoded(h, MIXED.digest);
    assert.equal(rebuild(b), h);
    assert.equal(basisRequests(b), 13);
    // The commitments, by hand: SHA-256 of each standalone empty response.
    const digests = MIXED_ENTRIES.map((e) => sha(standalone(e.response)));
    assert.deepEqual(measure(digests.join("")), [MIXED.digests.octets, MIXED.digests.digest]);
    for (let i = 0; i < 13; i += 1) {
      const r = basisRequest(b, i).response;
      assert.ok(r.form === "rows");
      assert.equal(hex(r.commitment), digests[i], `entry ${i}`);
    }
    // 3 and 4: different pairs, one response digest. 5 and 6: different types and digests.
    assert.notEqual(key(3), key(4));
    assert.equal(digests[3], digests[4]);
    assert.notEqual(digests[5], digests[6]);
    assert.notEqual(MIXED_ENTRIES[5]!.response, MIXED_ENTRIES[6]!.response);
    // Omitted versus None: entry 3 has no context field; entry 6 has context None.
    assert.deepEqual(inspectValue(basisRequest(b, 3).key).type, { kind: "record", fields: [["target", { kind: "target" }]] });
    assert.deepEqual((inspectValue(basisRequest(b, 6).key).value as unknown as [string, unknown][])[0], ["context", { kind: "none" }]);
    // In a typed Set of the two targets, "aa" precedes "z": the reverse of the table order.
    const set = pair(ar("0d", "0a"), ar(tg.text("aa"), tg.text("z")));
    assert.equal(outcome(basisHex({ ...S_SPEC, args: [[0, set]] })), "decodes");
    assert.equal(outcome(basisHex({ ...S_SPEC, args: [[0, pair(ar("0d", "0a"), ar(tg.text("z"), tg.text("aa")))]] })), "invalid-basis");
    // Both Mixed and Wide project to S's results.
    assert.equal(hex(resultBytes(projectBasis(b, "candidates"))), candidatesOf(S_SPEC));
  });

  test("every adjacent swap and the response of 5 copied over 6 refuse; swapping the components decodes and changes Basis", () => {
    for (let i = 0; i < 12; i += 1) {
      const swapped = [...MIXED_ENTRIES];
      [swapped[i], swapped[i + 1]] = [swapped[i + 1]!, swapped[i]!];
      assert.equal(outcome(basisHex({ ...MIXED_SPEC, requests: swapped })), "invalid-basis", `swap ${i}, ${i + 1}`);
    }
    const copied = MIXED_ENTRIES.map((e, i) => (i === 6 ? { ...e, response: MIXED_ENTRIES[5]!.response } : e));
    assert.equal(outcome(basisHex({ ...MIXED_SPEC, requests: copied })), "invalid-basis");
    const components = basisHex({ ...MIXED_SPEC, slots: [[AA_COMP, Z_COMP]] });
    const b = decoded(components);
    assert.notEqual(hex(basisDigest(b)), MIXED.digest);
  });
});

describe("§7 Wide: sparse paths, large ordinals, a narrowing and two slots", () => {
  test("Wide: 3,110 octets and its digest, inspected exactly", () => {
    const h = basisHex(WIDE_SPEC);
    assert.deepEqual(measure(h), [WIDE.octets, WIDE.digest]);
    const b = decoded(h, WIDE.digest);
    assert.equal(rebuild(b), h);
    assert.equal(hex(resultBytes(projectBasis(b, "candidates"))), candidatesOf(S_SPEC));
  });
  test("the second slot's boundary 51 refuses; C renamed z still decodes", () => {
    assert.equal(outcome(basisHex({ ...WIDE_SPEC, slots: [[Z_COMP, AA_COMP], [["z", "53", "51", []]]] })), "invalid-basis");
    const z = { ...WIDE_SPEC, restrictions: [[WIDE_SPEC.restrictions[0]![0], 0, [[0], [1n << 64n, "z", "50", WIDE_SPEC.restrictions[0]![2][1]![3]!]]] as const, WIDE_SPEC.restrictions[1]!] };
    assert.equal(outcome(basisHex(z as BasisSpec)), "decodes");
  });
});

// ---------------------------------------------------------------------------------------------
// §8: two entries, 9,720 items

const NAMES = ["", "aa", "z"] as const;
const keyOf = (target: string) => pair(INCOMING_T.t, incomingKey({ target: tg.text(target) }));
/** The six triples in enumeration order: each name, then the key at §7 position 3 then 4. */
const TRIPLES = NAMES.flatMap((name) => [{ name, key: keyOf("z") }, { name, key: keyOf("aa") }]);
const ISSUER_LISTS: readonly (readonly Issuer[])[] = [
  [], [[K, false]], [[K, true]], [[J, false], [K, false]], [[J, false], [K, true]], [[J, true], [K, false]], [[J, true], [K, true]],
  [[K, true], [J, false]], [[K, false], [K, true]],
];
const QUALIFICATIONS = ["00", "01", "02", "03", "f4"];
const RESPONSES = [ "f6", bs(D), Z_PAIR, bs(D.slice(0, 62)), E_PAIR, "f4"];

/**
 * 14 §2 and 06 §2 by hand: the second triple strictly after the first (the six are listed in
 * increasing order, so by index); issuers strictly increasing keys (J's 3d… precedes K's d7…) with
 * at least one true; qualification the integer 0, 1 or 2; response null, a 32-octet byte string
 * or a pair of the exact response type of an incoming target-only key (Z, not E).
 */
function accepted(first: number, second: number, issuers: number, qualification: number, response: number): boolean {
  const validIssuers = [false, false, true, false, true, true, true, false, false];
  return second > first && validIssuers[issuers]! && qualification <= 2 && response <= 2;
}

describe("§8 which pairs of requests can travel together", () => {
  test("the published counts: Z's 107 octets and D, 540 accepted of 9,720, by the predicate", () => {
    assert.deepEqual(measure(standalone(Z_PAIR)), [107, D]);
    let count = 0;
    for (let a = 0; a < 6; a += 1) for (let b = 0; b < 6; b += 1) for (let i = 0; i < 9; i += 1) for (let q = 0; q < 5; q += 1) for (let r = 0; r < 6; r += 1) {
      if (accepted(a, b, i, q, r)) count += 1;
    }
    assert.equal(count, EIGHT.accepted);
    assert.equal(6 * 6 * 9 * 5 * 6, 9720);
  });

  test("all 9,720 items, each outcome individually, and the accepted concatenation", () => {
    const accepted_: string[] = [];
    let refused = 0;
    for (let a = 0; a < 6; a += 1) for (let b = 0; b < 6; b += 1) for (let i = 0; i < 9; i += 1) for (let q = 0; q < 5; q += 1) for (let r = 0; r < 6; r += 1) {
      const first: Entry = { name: TRIPLES[a]!.name, index: "incoming", key: TRIPLES[a]!.key, issuers: [[J, false], [K, true]], qualification: "02", response: "f6" };
      const second: Entry = { name: TRIPLES[b]!.name, index: "incoming", key: TRIPLES[b]!.key, issuers: ISSUER_LISTS[i]!, qualification: QUALIFICATIONS[q]!, response: RESPONSES[r]! };
      const h = basisHex({ ...S_SPEC, requests: [first, second] });
      const want = accepted(a, b, i, q, r) ? "decodes" : "invalid-basis";
      const d = decodeBasis(unhex(h));
      const got = d.ok ? "decodes" : d.reason;
      if (got !== want) assert.fail(`item ${a},${b},${i},${q},${r}: ${got}, expected ${want}`);
      if (d.ok) {
        assert.equal(hex(basisBytes(d.basis)), h);
        accepted_.push(h);
      } else refused += 1;
    }
    assert.equal(accepted_.length, EIGHT.accepted);
    assert.equal(refused, 9720 - EIGHT.accepted);
    assert.deepEqual(measure(accepted_.join("")), [EIGHT.octets, EIGHT.digest]);
  });
});

// ---------------------------------------------------------------------------------------------
// One field at a time

/** Change field `name` of a record type item to type `to`, by hand. */
function retypeField(recordT: string, name: string, to: string): string {
  const hexName = tx(name);
  const at = recordT.indexOf("82" + hexName);
  assert.ok(at >= 0, `field ${name} in the record type`);
  const typeStart = at + 2 + hexName.length;
  // Every field type replaced here is one octet, or the one-octet Option head 82 0b plus one.
  const typeLen = recordT.slice(typeStart, typeStart + 4) === "820b" ? 6 : 2;
  return recordT.slice(0, typeStart) + to + recordT.slice(typeStart + typeLen);
}
const FIELD_TYPES: Record<string, string> = { "06": "07", "07": "06", "02": "05", "0a": "02", "820b02": "820b03", "820b04": "820b02", "01": "02", "03": "02" };

describe("one required field at a time", () => {
  test("each key field renamed or retyped, in each of the ten key schemas, refuses", () => {
    const swap = (i: number, e: Entry) => basisHex({ ...MIXED_SPEC, requests: MIXED_ENTRIES.map((x, j) => (j === i ? e : x)) });
    for (const [i, [index, keyT, key, rowT]] of MIXED_KEYS.entries()) {
      const names = (inspectValue(basisRequest(decoded(basisHex(MIXED_SPEC)), i).key).type as unknown as { fields: [string, unknown][] }).fields.map(([n]) => n);
      for (const name of names) {
        // Renamed: the key record and the response's key type both carry the new name.
        const renamedT = clean(keyT).replace("82" + tx(name), "82" + tx(name.toUpperCase()));
        assert.equal(outcome(swap(i, entry({ name: "aa", index, key: pair(renamedT, key), response: emptyResponse(renamedT, rowT) }))), "invalid-basis", `${index} ${i}: ${name} renamed`);
        // Retyped with a payload still valid for the new type: Ref and Key swap, Option(Text)
        // becomes Option(Bytes), and a scalar Text replaces Target with its bare Text payload.
        // A Text field (role, locator, scheme) is covered by the rename alone.
        const t = fieldType(keyT, name);
        let to: string;
        let payload = clean(key);
        if (t === "06" || t === "07") to = t === "06" ? "07" : "06";
        else if (t === "820b02") to = "820b03";
        else if (t === "0a") {
          to = "02";
          const target = tx(targetOf(key));
          assert.ok(payload.endsWith("8202" + target));
          payload = payload.slice(0, -("8202" + target).length) + target;
        } else continue;
        const retypedT = retypeField(clean(keyT), name, to);
        assert.equal(outcome(swap(i, entry({ name: "aa", index, key: pair(retypedT, payload), response: emptyResponse(retypedT, rowT) }))), "invalid-basis", `${index} ${i}: ${name} retyped`);
      }
      if (names.length > 0) {
        // The first field dropped from the key alone; the response keeps the full key type.
        const dropped = rec(...names.slice(1).map((n) => [n, fieldType(keyT, n)] as [string, string]));
        assert.equal(outcome(swap(i, entry({ name: "aa", index, key: pair(dropped, dropPayload(key)), response: emptyResponse(keyT, rowT) }))), "invalid-basis", `${index} ${i}: first field dropped`);
      } else {
        // all takes only the empty record: one field refuses even with a matching response type.
        const refT = rec(["ref", "06"]);
        assert.equal(outcome(swap(i, entry({ name: "aa", index, key: pair(refT, ar(bs("00".repeat(32)))), response: emptyResponse(refT, rowT) }))), "invalid-basis", "all with a field");
      }
    }
  });

  test("each field of each response row type renamed or retyped, and the key half alone, refuses", () => {
    for (const [i, [index, keyT, key, rowT]] of MIXED_KEYS.entries()) {
      const rowNames = rowT === HEADER_T ? ["author", "authored", "generation", "lower", "profile", "ref", "upper"]
        : rowT === POINTER_T ? ["context", "position", "ref", "role", "target"] : ["proof", "ref", "signer"];
      for (const name of rowNames) {
        const ft = fieldType(rowT, name);
        const to = FIELD_TYPES[ft] ?? "00";
        for (const changed of [clean(rowT).replace("82" + tx(name), "82" + tx(name + "s")), retypeField(clean(rowT), name, to)]) {
          const e = entry({ name: "aa", index, key: pair(keyT, key), response: emptyResponse(keyT, changed) });
          assert.equal(outcome(basisHex({ ...MIXED_SPEC, requests: MIXED_ENTRIES.map((x, j) => (j === i ? e : x)) })), "invalid-basis", `${index} ${i}: row ${name}`);
        }
      }
      // The right value type with another key schema's key half.
      const otherKeyT = keyT === INCOMING_T.t ? INCOMING_T.ct : INCOMING_T.t;
      const e = entry({ name: "aa", index, key: pair(keyT, key), response: emptyResponse(otherKeyT, rowT) });
      assert.equal(outcome(basisHex({ ...MIXED_SPEC, requests: MIXED_ENTRIES.map((x, j) => (j === i ? e : x)) })), "invalid-basis", `${index} ${i}: key half`);
    }
    // A target-only key with a context-and-target response, and the reverse (omitted versus None).
    const tOnly = entry({ name: "aa", index: "incoming", key: pair(INCOMING_T.t, incomingKey({ target: tg.text("z") })), response: emptyResponse(INCOMING_T.ct, POINTER_T) });
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [tOnly] })), "invalid-basis");
    const ctKey = entry({ name: "aa", index: "incoming", key: pair(INCOMING_T.ct, incomingKey({ context: null, target: tg.text("z") })), response: emptyResponse(INCOMING_T.t, POINTER_T) });
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [ctKey] })), "invalid-basis");
    // A scalar Text in place of Target, in the key type and its response.
    const scalarT = rec(["target", "02"]);
    const scalar = entry({ name: "aa", index: "incoming", key: pair(scalarT, ar(tx("z"))), response: emptyResponse(scalarT, POINTER_T) });
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [scalar] })), "invalid-basis");
  });

  test("row contents: a duplicate Set row and a full proof row with opaque Bytes", () => {
    const row = ar(ar(bs("11".repeat(32))), ar(ar(tx("application/cbor"), bs("ff")), bs("11".repeat(32)), bs(K)));
    const proofT = responseT(rec(["ref", "06"]), PROOF_T);
    const one = entry({ index: "proof", response: pair(proofT, ar(row)) });
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [one] })), "decodes");
    const twice = entry({ index: "proof", response: pair(proofT, ar(row, row)) });
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [twice] })), "invalid-basis");
    // A Header row with an unreduced generation fails typed validity at its last element.
    const bad = pair(responseT(rec(["ref", "06"]), HEADER_T), ar(ar(ar(bs("11".repeat(32))), ar(bs(K), "80", ar("04", "02"), "80", tx("preview.1"), bs("11".repeat(32)), "80"))));
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry({ response: bad })] })), "invalid-basis");
  });
});

describe("the two result records", () => {
  const setOf = (fields: [string, string][]) => ar("0d", rec(...fields));
  test("bad labels in either record, a shared label, a designated empty relation, an empty candidate record", () => {
    const o = (label: string) => pair(rec([label, setOf([])]), ar("80"));
    const two = (a: string, b: string) => pair(rec([a, setOf([])], [b, setOf([])]), ar("80", "80"));
    const cases: [string, Partial<BasisSpec>, string][] = [
      ["empty output label", { outputs: o("") }, "invalid-basis"],
      ["empty candidate label", { candidates: o("") }, "invalid-basis"],
      ["descending outputs", { outputs: two("z", "aa") }, "invalid-basis"],
      ["descending candidates", { candidates: two("z", "aa") }, "invalid-basis"],
      ["repeated in outputs", { outputs: two("o", "o") }, "invalid-basis"],
      ["repeated in candidates", { candidates: two("c", "c") }, "invalid-basis"],
      ["shared between records", { candidates: o("o") }, "invalid-basis"],
      ["no output field", { outputs: pair(rec(), "80") }, "invalid-basis"],
      ["a scalar Set as a field", { outputs: pair(rec(["o", ar("0d", "00")]), ar("80")) }, "invalid-basis"],
      ["U+FEFF and a prefix label", { outputs: two("o", "o\u{feff}") }, "decodes"],
    ];
    for (const [what, over, want] of cases) assert.equal(outcome(basisHex({ ...S_SPEC, ...over })), want, what);
  });

  test("a designated empty relation is kept, distinct from an empty candidate record", () => {
    const o = (label: string) => pair(rec([label, setOf([])]), ar("80"));
    // The designated empty relation travels in Candidates; the empty record does not.
    const designated = decoded(basisHex({ ...S_SPEC, candidates: o("c") }));
    assert.equal(basisFields(designated, "candidates"), 1);
    assert.equal(basisField(designated, "candidates", 0).label, "c");
    assert.equal(rebuild(designated), basisHex({ ...S_SPEC, candidates: o("c") }));
    assert.equal(hex(resultBytes(projectBasis(designated, "candidates"))), candidatesOf({ outputs: S_SPEC.outputs, candidates: o("c") }));
    assert.notEqual(candidatesOf({ outputs: S_SPEC.outputs, candidates: o("c") }), candidatesOf(S_SPEC));
  });

  test("a nested Set whose typed order reverses byte order, in an output record", () => {
    // {o: Set({s: Set(Text)})} with one row s = {"aa", "z"}: typed order aa, z; encoded 62… after 61….
    const nested = (xs: string[]) => pair(rec(["o", setOf([["s", ar("0d", "02")]])]), ar(ar(ar(ar(...xs.map(tx))))));
    assert.equal(outcome(basisHex({ ...S_SPEC, outputs: nested(["aa", "z"]) })), "decodes");
    assert.equal(outcome(basisHex({ ...S_SPEC, outputs: nested(["z", "aa"]) })), "invalid-basis");
  });
});

/** The type item of field `name` in a hand record type. */
function fieldType(recordT: string, name: string): string {
  const c = clean(recordT);
  const at = c.indexOf("82" + tx(name)) + 2 + tx(name).length;
  return c.slice(at, at + (c.slice(at, at + 4) === "820b" ? 6 : 2));
}
/** The key payload without its first field. */
function dropPayload(key: string): string {
  const b = unhex(key);
  const n = b[0]! & 31;
  let at = 1;
  // Skip one item with the fixture's walker.
  const skip = lengthOf(b, at);
  at += skip;
  return hex(Uint8Array.of(0x80 | (n - 1))) + hex(b.subarray(at));
}
function lengthOf(b: Uint8Array, at: number): number {
  let i = at;
  let outstanding = 1;
  while (outstanding > 0) {
    outstanding -= 1;
    const major = b[i]! >> 5;
    const info = b[i]! & 31;
    i += 1;
    let arg = info;
    if (info >= 24) {
      const w = 1 << (info - 24);
      arg = 0;
      for (let k = 0; k < w; k += 1) arg = arg * 256 + b[i + k]!;
      i += w;
    }
    if (major === 2 || major === 3) i += arg;
    else if (major === 4) outstanding += arg;
  }
  return i - at;
}
/** The Text of an incoming key's Target. */
function targetOf(key: string): string {
  const m = /8202(6[0-9a-f])((?:[0-9a-f]{2})*)$/.exec(clean(key));
  assert.ok(m);
  return Buffer.from(m[2]!, "hex").toString("utf8");
}
