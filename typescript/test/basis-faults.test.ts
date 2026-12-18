// Slice 4.9 (docs/alg2/4-9-basis-reader.md), evidence 4: orders of paths, ordinals, times, names
// and cutoffs at their boundaries; the two 4.5 shorter-name cases; UTF-8 against UTF-16 name
// order; malformed arities and fields; every truncation of S; and adjacent phases in conflict. All
// items come from the hand encoder of ./basis-fixture.ts. Hash work is pinned by the meter.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisComponent, basisRequest, basisRestriction, BasisWork, decodeBasis } from "../src/basis.ts";
import {
  ar, basisHex, basisItems, bs, clean, decoded, E_DIGEST, entry, hd, int, K_PUB, M64, NULL, outcome, pair, Q_ARG, rebuild,
  rec, S_SPEC, sha, T_SPEC, tx, unhex, V_SPEC, type BasisSpec, type Component4,
} from "./basis-fixture.ts";

const T53 = 1n << 53n;
const reason = (spec: BasisSpec) => outcome(basisHex(spec));
const replaced = (spec: BasisSpec, i: number, item: string) => {
  const items = basisItems(spec);
  items[i] = item;
  return ar(...items);
};
const comp = (name: string, source = "53", boundary = "50", cutoffs: Component4[3] = []): Component4 => [name, source, boundary, cutoffs];

describe("orders at their boundaries", () => {
  test("publication paths: prefixes, reversals, duplicates and neighbours at 2^53 and 2^64", () => {
    const pubs = (...ps: (bigint | number)[][]) => reason({ ...S_SPEC, publications: ps.map((p) => [p, K_PUB] as const) });
    assert.equal(pubs([], [0], [0, 0], [1]), "decodes");
    assert.equal(pubs([0, 0], [0]), "invalid-basis");
    assert.equal(pubs([0], [0]), "invalid-basis");
    assert.equal(pubs([2], [10]), "decodes");
    assert.equal(pubs([10], [2]), "invalid-basis");
    assert.equal(pubs([T53], [T53 + 1n]), "decodes");
    assert.equal(pubs([T53 + 1n], [T53]), "invalid-basis");
    assert.equal(pubs([M64 - 1n], [M64], [M64 + 1n]), "decodes");
    assert.equal(pubs([M64], [M64 - 1n]), "invalid-basis");
    // A long common prefix decided at the last ordinal.
    const long = Array.from({ length: 300 }, (_, i) => BigInt(i));
    assert.equal(pubs(long, [...long.slice(0, -1), 300n]), "decodes");
    assert.equal(pubs([...long.slice(0, -1), 300n], long), "invalid-basis");
    assert.equal(pubs([-1]), "invalid-basis");
  });

  test("argument ordinals: sparse, duplicate and reversed around 2^53 and 2^64, any size", () => {
    const args = (...os: bigint[]) => reason({ ...S_SPEC, args: os.map((o) => [o, Q_ARG] as const) });
    assert.equal(args(T53, T53 + 1n), "decodes");
    assert.equal(args(T53 + 1n, T53 + 1n), "invalid-basis");
    assert.equal(args(T53 + 1n, T53), "invalid-basis");
    assert.equal(args(M64 - 1n, M64, M64 + 1n, 1n << 200n), "decodes");
    assert.equal(args(M64, M64), "invalid-basis");
    assert.equal(args(M64 + 1n, M64), "invalid-basis");
    assert.equal(args(-1n), "invalid-basis");
    const b = decoded(basisHex({ ...S_SPEC, args: [[T53 + 1n, Q_ARG], [M64 + 1n, Q_ARG]] }));
    assert.equal(rebuild(b), basisHex({ ...S_SPEC, args: [[T53 + 1n, Q_ARG], [M64 + 1n, Q_ARG]] }));
  });

  test("time of either sign and size; cutoffs in a component and in a narrowing", () => {
    for (const at of [0n, -1n, M64, -M64 - 1n, 1n << 100n, -(1n << 100n)]) assert.equal(reason({ ...S_SPEC, at }), "decodes", `${at}`);
    assert.equal(outcome(replaced(S_SPEC, 5, "f4")), "invalid-basis");
    assert.equal(outcome(replaced(S_SPEC, 5, tx("0"))), "invalid-basis");
    const ok: Component4[3] = [[0, M64, true], [1, -M64 - 1n, false], [1, -1, true], [1, 0, false], [1, 0, true], [4, -2, true]];
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L", "53", "50", ok)]] }), "decodes");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L", "53", "50", [[1, 0, true], [1, 0, false]])]] }), "invalid-basis");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L", "53", "50", [[1, 0, false], [1, 0, false]])]] }), "invalid-basis");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L", "53", "50", [[1, 1, false], [1, -1, false]])]] }), "invalid-basis");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L", "53", "50", [[5, 0, false]])]] }), "invalid-basis");
    const narrow = (cs: Component4[3]) => reason({ ...S_SPEC, restrictions: [[[0], 0, [[0, "C", "51", cs]]]] });
    assert.equal(narrow([[3, -M64 - 1n, false], [3, M64, true]]), "decodes");
    assert.equal(narrow([[3, M64, true], [3, -M64 - 1n, false]]), "invalid-basis");
    const b = decoded(basisHex({ ...S_SPEC, restrictions: [[[0], 0, [[0, "C", "51", [[3, -M64 - 1n, false]]]]]] }));
    assert.deepEqual(basisRestriction(b, 0).retained, [{ parent: 0n, name: "C", boundary: unhex("51"), cutoffs: [[3n, -M64 - 1n, false]] }]);
  });

  test("root names: conflicting components under one name, repeats in one slot, equal coordinates under two names", () => {
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L")], [comp("L")]] }), "decodes");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L")], [comp("L", "54")]] }), "invalid-basis");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L")], [comp("L", "53", "51")]] }), "invalid-basis");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L", "53", "50", [[0, 0, false]])], [comp("L", "53", "50", [[0, 0, true]])]] }), "invalid-basis");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L"), comp("L")]] }), "invalid-basis");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("L"), comp("M")]] }), "decodes");
    assert.equal(reason({ ...S_SPEC, slots: [[]] }), "invalid-basis");
    // Names exact: U+FEFF kept, é and e + U+0301 distinct, empty Text allowed.
    const b = decoded(basisHex({ ...S_SPEC, slots: [[comp("\u{feff}L"), comp("L"), comp("é"), comp("é"), comp("")]] }));
    assert.deepEqual([0, 1, 2, 3, 4].map((j) => basisComponent(b, 0, j).name), ["\u{feff}L", "L", "é", "é", ""]);
    // A split inside one UTF-8 sequence: é (c3 a9) and ã (c3 a3) share their first octet.
    assert.equal(reason({ ...S_SPEC, slots: [[comp("é"), comp("ã")]] }), "decodes");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("é"), comp("ã"), comp("é")]] }), "invalid-basis");
  });

  test("restrictions: path then slot, a higher slot on a shorter prefix path, names per retained list", () => {
    const r = (...rs: BasisSpec["restrictions"]) => reason({ ...S_SPEC, restrictions: rs });
    assert.equal(r([[0], 1, [[0]]], [[0, 0], 0, [[0]]]), "decodes");
    assert.equal(r([[0, 0], 0, [[0]]], [[0], 1, [[0]]]), "invalid-basis");
    assert.equal(r([[0], 0, [[0]]], [[0], 1, [[0]]]), "decodes");
    assert.equal(r([[0], 1, [[0]]], [[0], 0, [[0]]]), "invalid-basis");
    assert.equal(r([[0], 0, [[0]]], [[0], 0, [[1]]]), "invalid-basis");
    assert.equal(r([[], 0, [[0]]]), "invalid-basis");
    assert.equal(r([[0], 0, []]), "invalid-basis");
    assert.equal(r([[0], 0, [[1], [0]]]), "invalid-basis");
    assert.equal(r([[0], 0, [[0], [0]]]), "invalid-basis");
    // The same narrowing name in two lists, and against a root name: deferred.
    assert.equal(r([[0], 0, [[0, "C", "03", []]]], [[1], 0, [[0, "C", "04", []]]]), "decodes");
    assert.equal(r([[0], 0, [[0, "L", "03", []]]]), "decodes");
    assert.equal(r([[0], 0, [[0, "C", "03", []], [1, "C", "04", []]]]), "invalid-basis");
    assert.equal(r([[T53 + 1n], M64, [[M64 + 1n, "", "01", []]]]), "decodes");
  });

  test("the two shorter-name cases from the 4.5 review, with four-field components", () => {
    // "a" (61 61) is followed by the source 41 53, which spells "AS": the index stops at the name's end.
    const long = comp("aAS", "52", "01");
    const short = comp("a", "53", "01");
    const one = { ...S_SPEC, slots: [[long, short]] };
    assert.ok(basisHex(one).includes("6161" + "4153"));
    const b = decoded(basisHex(one));
    assert.deepEqual([basisComponent(b, 0, 0).name, basisComponent(b, 0, 1).name], ["aAS", "a"]);
    assert.equal(reason({ ...S_SPEC, slots: [[long], [short]] }), "decodes");
    assert.equal(reason({ ...S_SPEC, slots: [[short, short]] }), "invalid-basis");
    assert.equal(reason({ ...S_SPEC, slots: [[long], [comp("aAS", "53", "01")]] }), "invalid-basis");
    // "x" (61 78) is followed by the boundary 41 02, which spells "A" U+0002, among one list's narrowings.
    const narrowed = { ...S_SPEC, restrictions: [[[0], 0, [[0, "xA\u0002", "01", []], [1, "x", "02", []]]]] } as const satisfies BasisSpec;
    assert.ok(basisHex(narrowed).includes("6178" + "4102"));
    assert.equal(reason(narrowed), "decodes");
    assert.equal(reason({ ...S_SPEC, slots: [[comp("xA\u0002", "52", "01"), comp("x", "02", "01")]] }), "decodes");
    assert.equal(reason({ ...S_SPEC, restrictions: [[[0], 0, [[0, "x", "01", []], [1, "x", "02", []]]]] }), "invalid-basis");
  });
});

describe("request names in UTF-8 order, never UTF-16", () => {
  test("U+E000 then U+10000 is accepted and the reverse refused: 610 octets each, the published digests", () => {
    // UTF-8: ee 80 80 precedes f0 90 80 80. UTF-16: e000 follows d800 dc00.
    const items = (first: string, second: string) => basisHex({ ...S_SPEC, requests: [entry({ name: first }), entry({ name: second })] });
    const accepted = items("\u{e000}", "\u{10000}");
    const refused = items("\u{10000}", "\u{e000}");
    assert.deepEqual([unhex(accepted).length, sha(accepted)], [610, "c3f2291b319ee600155378fe04f27255abd5c707cf7bcd95e1c329dbdd16e4f9"]);
    assert.deepEqual([unhex(refused).length, sha(refused)], [610, "66897e1ff9304f64eadeb7eed3650b876f6dfd2cb858f32995b235c6bc310f95"]);
    assert.ok("\u{10000}" < "\u{e000}", "JavaScript string order reverses them");
    assert.equal(outcome(accepted), "decodes");
    assert.equal(outcome(refused), "invalid-basis");
    const b = decoded(accepted);
    assert.deepEqual([basisRequest(b, 0).name, basisRequest(b, 1).name], ["\u{e000}", "\u{10000}"]);
  });

  test("names by scalars not by length; a prefix first; empty Text first; U+FEFF and normalization kept", () => {
    const two = (a: string, b: string) => outcome(basisHex({ ...S_SPEC, requests: [entry({ name: a }), entry({ name: b })] }));
    assert.equal(two("aa", "z"), "decodes");
    assert.equal(two("z", "aa"), "invalid-basis");
    assert.equal(two("", "a"), "decodes");
    assert.equal(two("a", ""), "invalid-basis");
    assert.equal(two("a", "a\u{feff}"), "decodes");
    assert.equal(two("\u{feff}", "a"), "invalid-basis");
    assert.equal(two("é", "é"), "decodes");
    const n = "n".repeat(500);
    assert.equal(two(n + "a", n + "b"), "decodes");
    assert.equal(two(n + "b", n + "a"), "invalid-basis");
    // The index is the second key: body before proof under one name, and a repeated triple refuses
    // even with different issuers and responses.
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry(), entry({ index: "proof", response: NULL })] })), "decodes");
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry({ index: "proof", response: NULL }), entry()] })), "invalid-basis");
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry(), entry({ issuers: [[clean("d7".repeat(32)), true]], response: NULL, qualification: "00" })] })), "invalid-basis");
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry({ index: "Body" })] })), "invalid-basis");
    // An unknown index refuses on a probe too, whatever the response form.
    for (const response of [NULL, bs(E_DIGEST)]) assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry({ index: "Body", response })] })), "invalid-basis");
  });
});

describe("malformed items", () => {
  test("arities and field types throughout", () => {
    const S = basisItems(S_SPEC);
    const cases: [string, string, string][] = [
      ["eleven items", ar(...S.slice(0, 11)), "invalid-basis"],
      ["thirteen items", ar(...S, "80"), "invalid-basis"],
      ["a 31-octet pin", replaced(S_SPEC, 3, bs("00".repeat(31))), "invalid-basis"],
      ["a 33-octet pin", replaced(S_SPEC, 3, bs("00".repeat(33))), "invalid-basis"],
      ["a Text pin", replaced(S_SPEC, 3, tx("x")), "invalid-basis"],
      ["a publication of one item", replaced(S_SPEC, 4, ar(ar(ar()))), "invalid-basis"],
      ["a 31-octet publication Ref", replaced(S_SPEC, 4, ar(ar(ar(), bs("00".repeat(31))))), "invalid-basis"],
      ["an argument of one item", replaced(S_SPEC, 6, ar(ar("00"))), "invalid-basis"],
      ["an argument of three items", replaced(S_SPEC, 6, ar(ar("00", Q_ARG, "00"))), "invalid-basis"],
      ["a bare argument pair", replaced(S_SPEC, 6, ar(Q_ARG)), "invalid-basis"],
      ["an argument with an unreduced Number", replaced(S_SPEC, 6, ar(ar("00", pair("01", ar("02", "04"))))), "invalid-basis"],
      ["a three-field component", replaced(S_SPEC, 7, ar(ar(ar(tx("L"), bs("53"), bs("50"))))), "invalid-basis"],
      ["a component with trust", replaced(S_SPEC, 7, ar(ar(ar(tx("L"), bs("53"), bs("50"), "80", ar(bs("54"), bs("01")))))), "invalid-basis"],
      ["a component with a revision", replaced(S_SPEC, 7, ar(ar(ar(tx("L"), bs("53"), bs("01"), bs("50"), "80")))), "invalid-basis"],
      ["an empty source", replaced(S_SPEC, 7, ar(ar(ar(tx("L"), bs(""), bs("50"), "80")))), "invalid-basis"],
      ["an empty boundary", replaced(S_SPEC, 7, ar(ar(ar(tx("L"), bs("53"), bs(""), "80")))), "invalid-basis"],
      ["a byte-string name", replaced(S_SPEC, 7, ar(ar(ar(bs("4c"), bs("53"), bs("50"), "80")))), "invalid-basis"],
      ["a restriction of two items", replaced(S_SPEC, 8, ar(ar(ar("00"), "00"))), "invalid-basis"],
      ["a five-item entry", replaced(S_SPEC, 9, ar(ar(tx("L"), tx("body"), clean(S_SPEC.requests[0]!.key), "02", "f6"))), "invalid-basis"],
      ["a seven-item entry", replaced(S_SPEC, 9, ar(ar(tx("L"), tx("body"), clean(S_SPEC.requests[0]!.key), ar(ar(bs("d7".repeat(32)), "f5")), "02", "f6", "f6"))), "invalid-basis"],
      ["an issuer of three items", replaced(S_SPEC, 9, ar(ar(tx("L"), tx("body"), clean(S_SPEC.requests[0]!.key), ar(ar(bs("d7".repeat(32)), "f5", "f5")), "02", "f6"))), "invalid-basis"],
      ["a 31-octet issuer key", basisHex({ ...S_SPEC, requests: [entry({ issuers: [["d7".repeat(31), true]] })] }), "invalid-basis"],
      ["an integer spoke", replaced(S_SPEC, 9, ar(ar(tx("L"), tx("body"), clean(S_SPEC.requests[0]!.key), ar(ar(bs("d7".repeat(32)), "01")), "02", "f6"))), "invalid-basis"],
      ["no issuers", basisHex({ ...S_SPEC, requests: [entry({ issuers: [] })] }), "invalid-basis"],
      ["a Boolean qualification", basisHex({ ...S_SPEC, requests: [entry({ qualification: "f5" })] }), "invalid-basis"],
      ["a negative qualification", basisHex({ ...S_SPEC, requests: [entry({ qualification: "20" })] }), "invalid-basis"],
      ["a bignum qualification", basisHex({ ...S_SPEC, requests: [entry({ qualification: int(M64) })] }), "invalid-basis"],
      ["a false response", basisHex({ ...S_SPEC, requests: [entry({ response: "f4" })] }), "invalid-basis"],
      ["a 33-octet response digest", basisHex({ ...S_SPEC, requests: [entry({ response: bs(E_DIGEST + "00") })] }), "invalid-basis"],
      ["a Text response", basisHex({ ...S_SPEC, requests: [entry({ response: tx("x") })] }), "invalid-basis"],
      ["a bare-Ref key", basisHex({ ...S_SPEC, requests: [entry({ key: pair("06", bs("e3".repeat(32))) })] }), "invalid-basis"],
      ["a key with context added", basisHex({ ...S_SPEC, requests: [entry({ key: pair(rec(["context", ar("0b", "02")], ["ref", "06"]), ar("80", bs("e3".repeat(32)))) })] }), "invalid-basis"],
      ["a key that is no pair", basisHex({ ...S_SPEC, requests: [entry({ key: ar(rec(["ref", "06"])) })] }), "invalid-basis"],
      ["an output that is no pair", replaced(S_SPEC, 10, "80"), "invalid-basis"],
      ["a candidates record of a scalar", replaced(S_SPEC, 11, pair("00", "f5")), "invalid-basis"],
      ["a Bool at", replaced(S_SPEC, 5, "f5"), "invalid-basis"],
      ["a map in place of publications", replaced(S_SPEC, 4, "a0"), "invalid-encoding"],
    ];
    for (const [what, h, want] of cases) assert.equal(outcome(h), want, what);
  });

  test("encodings, other domains, huge counts, every truncation of S and the empty input", () => {
    const S = basisHex(S_SPEC);
    assert.equal(outcome(""), "invalid-encoding");
    assert.equal(outcome("", sha("")), "invalid-encoding");
    for (const domain of ["rhizomatic.invocation", "rhizomatic.result", "rhizomatic.basis ", "Rhizomatic.basis"]) {
      assert.equal(outcome(ar(tx(domain), ...basisItems(S_SPEC).slice(1))), "invalid-encoding", domain);
    }
    assert.equal(outcome(ar("02", ...basisItems(S_SPEC).slice(1))), "invalid-encoding");
    // A declared count of 2^32 − 1 request entries on a short input fails framing.
    const items = basisItems(S_SPEC);
    assert.equal(outcome(ar(...items.slice(0, 9), hd(4, 0xffffffff), items[10]!, items[11]!)), "invalid-encoding");
    assert.equal(outcome("9bffffffffffffffff" + clean(S).slice(2)), "invalid-encoding");
    for (let n = 0; n < unhex(S).length; n += 1) assert.equal(outcome(clean(S).slice(0, 2 * n)), "invalid-encoding", `truncated at ${n}`);
    // An indefinite array head, a float and a tag are outside the restricted vocabulary.
    assert.equal(outcome("9f" + clean(S).slice(2) + "ff"), "invalid-encoding");
    assert.equal(outcome(replaced(S_SPEC, 5, "f93c00")), "invalid-encoding");
    assert.equal(outcome(replaced(S_SPEC, 5, "c100")), "invalid-encoding");
  });

  test("generation and profile, and adjacent phases in conflict", () => {
    const S = basisItems(S_SPEC);
    const gen = (g: string) => ar(S[0]!, g, ...S.slice(2));
    assert.equal(outcome(gen("03")), "unsupported");
    assert.equal(outcome(gen("f5")), "unsupported");
    assert.equal(outcome(gen(int(M64))), "unsupported");
    assert.equal(outcome(ar(S[0]!, "02", tx("preview.2"), ...S.slice(3))), "unsupported");
    assert.equal(outcome(ar(S[0]!)), "unsupported");
    assert.equal(outcome(ar(S[0]!, "02")), "unsupported");
    assert.equal(outcome(ar(S[0]!, "02", tx("preview.1"))), "invalid-basis");
    // Framing beats the domain, the domain beats the generation, the generation beats shape,
    // shape beats the digest.
    assert.equal(outcome(ar(tx("rhizomatic.result"), "03", ...S.slice(2)) + "f6"), "invalid-encoding");
    assert.equal(outcome(ar(tx("rhizomatic.result"), "03", ...S.slice(2))), "invalid-encoding");
    assert.equal(outcome(ar(S[0]!, "03", ...S.slice(2, 11))), "unsupported");
    assert.equal(outcome(ar(S[0]!, "02", tx("preview.1"), ...S.slice(3, 11)), sha("00")), "invalid-basis");
    assert.equal(outcome(basisHex(T_SPEC), sha(basisHex(V_SPEC))), "address-mismatch");
  });

  test("hash work: none before shape passes, only the outer hash on a mismatch, all commitments on success", () => {
    const S = basisHex(S_SPEC);
    const run = (h: string, expected?: string) => {
      const m = new BasisWork();
      const d = decodeBasis(unhex(h), expected === undefined ? undefined : unhex(expected), m);
      return [d.ok ? "decodes" : d.reason, m.hashes, m.hashedOctets, m.commitments] as const;
    };
    assert.deepEqual(run(S + "f6"), ["invalid-encoding", 0, 0, 0]);
    assert.deepEqual(run(ar(...basisItems(S_SPEC).slice(0, 1), "03", ...basisItems(S_SPEC).slice(2))), ["unsupported", 0, 0, 0]);
    assert.deepEqual(run(basisHex({ ...S_SPEC, args: [[0, Q_ARG], [0, Q_ARG]] })), ["invalid-basis", 0, 0, 0]);
    // A shape fault after the last entry: still nothing hashed.
    assert.deepEqual(run(basisHex({ ...S_SPEC, candidates: pair(rec(["o", ar("0d", rec())]), ar("80")) })), ["invalid-basis", 0, 0, 0]);
    const last = (parseInt(sha(S).slice(-2), 16) ^ 1).toString(16).padStart(2, "0");
    assert.deepEqual(run(S, sha(S).slice(0, -2) + last), ["address-mismatch", 1, 376, 0]);
    // S: the item, then one commitment over E's 130-octet standalone value (29 prefix octets, then
    // the pair's type and payload without its one-octet head).
    assert.deepEqual(run(S, sha(S)), ["decodes", 2, 376 + 130, 1]);
    assert.deepEqual(run(basisHex(V_SPEC)), ["decodes", 1, 309, 0]);
    assert.deepEqual(run(basisHex(T_SPEC)), ["decodes", 1, 276, 0]);
  });
});
