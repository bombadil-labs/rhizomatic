// Slice 4.5 (docs/alg2/4-5-invocation-items.md), evidence 4: malformed items of both domains and
// the order of the four phases of 13 §4. Each case edits one hand-built item of
// ./invocation-fixture.ts and states the outcome that 13 §4 gives it, worked out before the
// witness ran. Hash counts come from the meter: zero through any refusal before the digest
// phase, exactly one on a digest mismatch.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeInvocation, InvocationWork } from "../src/invocation.ts";
import {
  A_DIGEST, A_PUBLISHED, A_SPEC, ar, bs, C_DIGEST, callItems, clean, COMP_A, COMP_B, component, cutoffs, D_PUBLISHED, E_SPEC, hd, hex,
  I_T, int, NINE, pair, R_ARG, rootHex, rootItems, sha, SPARSE_SPEC, tx, unhex, type RootSpec,
} from "./invocation-fixture.ts";

type Domain = "root" | "call";
const run = (domain: Domain, h: string, expected?: string) => {
  const meter = new InvocationWork();
  const d = decodeInvocation(domain, unhex(h), expected === undefined ? undefined : unhex(expected), meter);
  return { reason: d.ok ? "decodes" : d.reason, hashes: meter.hashes };
};
const reason = (domain: Domain, h: string, expected?: string) => run(domain, h, expected).reason;

/** A root with item k replaced by `item`. */
const rootWith = (k: number, item: string, s: RootSpec = E_SPEC) => {
  const items = rootItems(s);
  items[k] = item;
  return ar(...items);
};
const callWith = (k: number, item: string) => {
  const items = callItems(C_DIGEST, 0, [R_ARG]);
  items[k] = item;
  return ar(...items);
};
const compWith = (k: number, item: string) => {
  const c = [tx("A"), bs("53"), bs("01"), cutoffs([]), ar(bs("54"), bs("07"))];
  c[k] = item;
  return ar(...c);
};
const slotsOf = (...components: string[]) => ar(ar(...components));
const restrictionsOf = (...rs: string[]) => ar(...rs);

describe("arity and field types in both domains", () => {
  test("a root needs exactly 13 items and a call exactly 6", () => {
    const items = rootItems(E_SPEC);
    assert.equal(reason("root", ar(...items.slice(0, 12))), "invalid-invocation");
    assert.equal(reason("root", ar(...items, "80")), "invalid-invocation");
    assert.equal(reason("root", ar(...items.slice(0, 3))), "invalid-invocation");
    const call = callItems(C_DIGEST, 0, [R_ARG]);
    assert.equal(reason("call", ar(...call.slice(0, 5))), "invalid-invocation");
    assert.equal(reason("call", ar(...call, "80")), "invalid-invocation");
    assert.equal(reason("call", ar(...call.slice(0, 3))), "invalid-invocation");
    assert.equal(reason("root", rootHex(E_SPEC)), "decodes");
  });

  test("each root field of the wrong type", () => {
    const wrong: [number, string][] = [
      [3, tx("pin")], [3, bs("00".repeat(31))], [3, bs("00".repeat(33))], [3, "80"],
      [4, "f6"], [4, ar(ar(ar()))], [4, ar(ar(ar(), bs("00".repeat(31))))], [4, ar(ar(ar(tx("0")), bs("00".repeat(32))))],
      [4, ar(ar(bs("00"), bs("00".repeat(32))))], [4, ar(ar(ar(), bs("00".repeat(32)), "80"))],
      [5, "f6"], [5, ar("80")], [5, ar(ar("00", "f5", "f5"))], [5, ar(ar("10", "00"))],
      [6, "00"], [6, ar("f4")], [6, ar(tx("0"))], [6, ar(int(-1))],
      [7, "f6"], [7, ar("f5")],
      [8, "00"], [8, tx("Replay")], [8, tx("ANSWER")], [8, tx("answer ")], [8, tx("result")], [8, tx("")], [8, "f6"],
      [9, "f4"], [9, "f5"], [9, tx("0")], [9, ar()],
      [10, "00"], [10, "01"], [10, "f6"],
      [11, "f6"], [11, ar("80")], [11, ar(ar(ar()))],
      [12, "f6"], [12, ar(ar(ar("00"), "00"))], [12, ar(ar(ar("00"), "00", ar(ar("00")), "80"))],
    ];
    for (const [k, item] of wrong) assert.equal(reason("root", rootWith(k, item)), "invalid-invocation", `item ${k} = ${item}`);
  });

  test("each call field of the wrong type", () => {
    for (const [k, item] of [[3, tx("p")], [3, bs("00".repeat(31))], [3, "f6"], [4, "f4"], [4, int(-1)], [4, tx("0")], [5, "f6"], [5, ar("00")]] as const) {
      assert.equal(reason("call", callWith(k, item)), "invalid-invocation", `item ${k} = ${item}`);
    }
    assert.equal(reason("call", callWith(5, "80")), "decodes");
  });

  test("components: exact arity, Text name, nonempty byte fields, trust pair, no revision", () => {
    const ok = compWith(0, tx("A"));
    assert.equal(reason("root", rootWith(11, slotsOf(ok))), "decodes");
    // Empty Text is a name.
    assert.equal(reason("root", rootWith(11, slotsOf(compWith(0, tx(""))))), "decodes");
    const bad: string[] = [
      compWith(0, bs("41")), compWith(0, "00"),
      compWith(1, bs("")), compWith(1, tx("S")),
      compWith(2, bs("")), compWith(2, "f6"),
      compWith(3, "f6"), compWith(3, ar(ar("00", "00"))),
      compWith(4, ar(bs(""), bs("07"))), compWith(4, ar(bs("54"), bs(""))), compWith(4, ar(bs("54"))),
      compWith(4, ar(bs("54"), bs("07"), bs("01"))), compWith(4, bs("5407")),
      // A revision field after the boundary, as in a request, or appended.
      ar(tx("A"), bs("53"), bs("11"), bs("01"), cutoffs([]), ar(bs("54"), bs("07"))),
      ar(tx("A"), bs("53"), bs("01"), cutoffs([]), ar(bs("54"), bs("07")), bs("11")),
      ar(tx("A"), bs("53"), bs("01"), cutoffs([])),
    ];
    for (const c of bad) assert.equal(reason("root", rootWith(11, slotsOf(c))), "invalid-invocation", c);
  });

  test("cutoffs: [op, time, includeUntimed] with an integer op 0–4 and time, and a Bool flag", () => {
    const withCut = (cut: string) => rootWith(11, slotsOf(compWith(3, ar(cut))));
    assert.equal(reason("root", withCut(ar("00", "00", "f4"))), "decodes");
    assert.equal(reason("root", withCut(ar("04", int(-(1n << 70n)), "f5"))), "decodes");
    for (const cut of [
      ar("05", "00", "f4"), ar(int(-1), "00", "f4"), ar("f4", "00", "f4"), ar("00", "f4", "f4"), ar("00", "00", "00"),
      ar("00", "00", "01"), ar("00", "00"), ar("00", "00", "f4", "f4"), ar("00", "f6", "f4"), ar(int(1n << 64n), "00", "f4"), "00",
    ]) {
      assert.equal(reason("root", withCut(cut)), "invalid-invocation", cut);
    }
  });

  test("restrictions and retained entries: exact forms, nonempty paths and lists, no extra fields", () => {
    const r = (path: string, slot: string, retained: string) => rootWith(12, restrictionsOf(ar(path, slot, retained)));
    assert.equal(reason("root", r(ar("00"), "00", ar(ar("01")))), "decodes");
    assert.equal(reason("root", r(ar("00"), "00", ar(ar("01", tx("C"), bs("03"), "80")))), "decodes");
    for (const [path, slot, retained] of [
      [ar(), "00", ar(ar("01"))],
      [ar("00"), "00", ar()],
      [ar("00"), int(-1), ar(ar("01"))],
      [ar("00"), "f4", ar(ar("01"))],
      [ar(int(-1)), "00", ar(ar("01"))],
      [ar("00"), "00", ar(ar())],
      [ar("00"), "00", ar(ar("01", tx("C")))],
      [ar("00"), "00", ar(ar("01", tx("C"), bs("03")))],
      [ar("00"), "00", ar(ar("01", tx("C"), bs("03"), "80", "80"))],
      // An extra source or trust inside a narrowing.
      [ar("00"), "00", ar(ar("01", tx("C"), bs("52"), bs("03"), "80"))],
      [ar("00"), "00", ar(ar("01", tx("C"), bs("03"), "80", ar(bs("54"), bs("08"))))],
      [ar("00"), "00", ar(ar("01", bs("43"), bs("03"), "80"))],
      [ar("00"), "00", ar(ar("01", tx("C"), bs(""), "80"))],
      [ar("00"), "00", ar(ar("01", tx("C"), bs("03"), "f6"))],
      [ar("00"), "00", ar(ar(int(-1)))],
      [ar("00"), "00", ar(ar("f4"))],
      [ar("00"), "00", ar(ar("00"), ar("00"))],
      [ar("00"), "00", ar(ar("01", tx("C"), bs("03"), ar(ar("01", "00", "f5"), ar("01", "00", "f4"))))],
    ] as const) {
      assert.equal(reason("root", r(path, slot, retained)), "invalid-invocation", `${path} ${slot} ${retained}`);
    }
  });

  test("names in a narrowing list are distinct per list, not across lists or against root names", () => {
    const narrow = (n: string) => ar("00", tx(n), bs("03"), "80");
    const two = (a: string, b: string) => ar(ar("00", tx(a), bs("03"), "80"), ar("01", tx(b), bs("04"), "80"));
    assert.equal(reason("root", rootWith(12, restrictionsOf(ar(ar("00"), "00", two("C", "C"))))), "invalid-invocation");
    assert.equal(reason("root", rootWith(12, restrictionsOf(ar(ar("00"), "00", two("C", "D"))))), "decodes");
    // The same name in two different restrictions, and a narrowing named like a root component.
    assert.equal(reason("root", rootWith(12, restrictionsOf(ar(ar("00"), "00", ar(narrow("C"))), ar(ar("00"), "01", ar(narrow("C")))))), "decodes");
    assert.equal(reason("root", rootWith(12, restrictionsOf(ar(ar("00"), "00", ar(narrow("A")))))), "decodes");
    // An unchanged entry has no name to compare.
    assert.equal(reason("root", rootWith(12, restrictionsOf(ar(ar("00"), "00", ar(ar("00"), ar("01", tx("A"), bs("03"), "80")))))), "decodes");
  });
});

describe("typed argument pairs", () => {
  const args = (...ps: string[]) => rootHex({ ...A_SPEC, args: ps });
  const callArgs = (...ps: string[]) => ar(...callItems(C_DIGEST, 0, ps));
  const BAD = [
    ar("00", "f5", "f5"), ar("10", "00"), ar("01", ar("02", "04")), ar("01", ar("01", "00")), ar("05", bs("")), ar("06", bs("00".repeat(31))),
    ar(ar("0d", "01"), ar(ar("01", "02"), ar("01", "03"))), // {1/2, 1/3}: byte order, not typed order
    ar(ar("0d", ar("0d", "01")), ar(ar(ar("01", "02")), ar(ar("01", "03")))), // nested Sets out of typed order
    ar(ar("0e", ar(ar(tx("b"), "00"), ar(tx("a"), "00"))), ar("f4", "f4")),
    ar(ar("0d", ar("0e", ar(ar(tx("ok"), "00")))), ar(ar("f5"), ar("f4"))),
    "00",
  ];
  test("a malformed pair in the first or a later position, root or call", () => {
    for (const b of BAD) {
      assert.equal(reason("root", args(b)), "invalid-invocation", `first ${b}`);
      assert.equal(reason("root", args(R_ARG, R_ARG, b)), "invalid-invocation", `third ${b}`);
      assert.equal(reason("call", callArgs(b)), "invalid-invocation", `call first ${b}`);
      assert.equal(reason("call", callArgs(R_ARG, b)), "invalid-invocation", `call second ${b}`);
    }
  });
  test("typed order of nested Sets, an unreduced fraction, a valid unused argument of another type", () => {
    // {1/3, 1/2} in typed order; {{1/3}, {1/2}} likewise one level down.
    assert.equal(reason("root", args(ar(ar("0d", "01"), ar(ar("01", "03"), ar("01", "02"))))), "decodes");
    assert.equal(reason("root", args(ar(ar("0d", ar("0d", "01")), ar(ar(ar("01", "03")), ar(ar("01", "02")))))), "decodes");
    assert.equal(reason("root", args(pair("01", ar("02", "04")))), "invalid-invocation");
    assert.equal(reason("root", args(pair("01", ar("01", "02")))), "decodes");
    // P takes one relation; a second argument of another type and a different first type decode.
    assert.equal(reason("root", args(R_ARG, pair("02", tx("extra")))), "decodes");
    assert.equal(reason("root", args(pair("00", "f5"))), "decodes");
    // An empty relation keeps its whole type; a repeated argument stays.
    assert.equal(reason("root", args(pair(I_T, "80"), pair(I_T, "80"))), "decodes");
  });
});

describe("the four phases in order", () => {
  const A = clean(A_PUBLISHED);
  const GEN3 = (h: string) => h.replace(/^(8d757268697a6f6d617469632e696e766f636174696f6e)02/, "$103");
  test("framing before domain, domain before generation, generation before shape, shape before digest", () => {
    // Truncated with the wrong domain: still framing.
    assert.equal(reason("call", A.slice(0, -2)), "invalid-encoding");
    // Wrong domain with a wrong generation: invalid-encoding.
    assert.equal(reason("call", GEN3(A)), "invalid-encoding");
    // Wrong generation, shape faults after it: unsupported.
    assert.equal(reason("root", GEN3(rootHex({ ...A_SPEC, outputs: [], level: "Replay" as never }))), "unsupported");
    // Wrong profile under a shape fault.
    assert.equal(reason("root", rootHex({ ...A_SPEC, outputs: [] }).replace(tx("preview.1"), tx("preview.2"))), "unsupported");
    // Shape fault with a wrong digest: the shape fault, no hash.
    assert.deepEqual(run("root", rootHex({ ...A_SPEC, outputs: [] }), "00".repeat(32)), { reason: "invalid-invocation", hashes: 0 });
    // A digest mismatch hashes once; a match hashes once.
    assert.deepEqual(run("root", A, "00".repeat(32)), { reason: "address-mismatch", hashes: 1 });
    assert.deepEqual(run("root", A, A_DIGEST), { reason: "decodes", hashes: 1 });
    for (const h of [A.slice(0, -2), GEN3(A), rootHex({ ...A_SPEC, outputs: [] })]) assert.equal(run("root", h, A_DIGEST).hashes, 0);
  });

  test("an expected digest differing in any single octet, the first or the last, is a mismatch", () => {
    for (const i of [0, 15, 31]) {
      const d = unhex(A_DIGEST);
      d[i] = d[i]! ^ 0x80;
      assert.deepEqual(run("root", A, hex(d)), { reason: "address-mismatch", hashes: 1 }, `octet ${i}`);
    }
  });

  test("generation and profile: missing, mistyped or different", () => {
    const head = tx("rhizomatic.invocation");
    for (const h of [
      ar(head), ar(head, "02"), ar(head, "03", tx("preview.1")), ar(head, tx("2"), tx("preview.1")), ar(head, "02", tx("preview.2")),
      ar(head, "02", "02"), ar(head, int(1n << 64n), tx("preview.1")), ar(head, "22", tx("preview.1")),
    ]) {
      assert.equal(reason("root", h), "unsupported", h);
    }
    assert.equal(reason("root", ar(head, "02", tx("preview.1"))), "invalid-invocation");
    assert.equal(reason("root", ar()), "invalid-encoding");
    assert.equal(reason("root", ar(tx("rhizomatic.call"), "02", tx("preview.1"))), "invalid-encoding");
    assert.equal(reason("root", tx("rhizomatic.invocation")), "invalid-encoding");
    assert.equal(reason("root", ar(tx("Rhizomatic.invocation"), "02", tx("preview.1"))), "invalid-encoding");
  });

  test("every truncation of A, D and the sparse root is invalid-encoding with no hash", () => {
    for (const [domain, h] of [["root", A], ["call", clean(D_PUBLISHED)], ["root", rootHex(SPARSE_SPEC)]] as const) {
      for (let n = 0; n < h.length / 2; n += 1) {
        assert.deepEqual(run(domain, h.slice(0, 2 * n)), { reason: "invalid-encoding", hashes: 0 }, `${domain} prefix ${n}`);
      }
    }
  });

  test("an empty input with its own digest, trailing bytes and an enormous declared count", () => {
    assert.deepEqual(run("root", "", sha("")), { reason: "invalid-encoding", hashes: 0 });
    assert.equal(reason("root", `${A}f6`), "invalid-encoding");
    assert.equal(reason("root", `${A}00`), "invalid-encoding");
    assert.equal(reason("root", `${A}${A}`), "invalid-encoding");
    // A publications head declaring 2^64 - 1 entries inside a short item.
    const items = rootItems(A_SPEC);
    items[4] = "9bffffffffffffffff";
    assert.deepEqual(run("root", ar(...items)), { reason: "invalid-encoding", hashes: 0 });
    // The root array itself declaring 2^32 items.
    assert.equal(reason("root", `9a00000000${A.slice(2)}`), "invalid-encoding");
    // A sparse root's digest with D's bytes: domain first.
    assert.equal(reason("root", clean(D_PUBLISHED), NINE.root.digest), "invalid-encoding");
  });

  test("non-shortest heads, indefinite lengths, maps, floats and other tags are framing faults", () => {
    for (const h of [
      A.replace("8d7572", "98 0d 7572".replace(/ /g, "")),
      `9f${A.slice(2)}ff`,
      rootWith(9, "fb0000000000000000", A_SPEC),
      rootWith(9, "a0", A_SPEC),
      rootWith(9, "c100", A_SPEC),
      rootWith(9, "f7", A_SPEC),
      rootWith(9, hd(0, 5).replace("05", "1805"), A_SPEC),
    ]) {
      assert.equal(reason("root", h), "invalid-encoding", h);
    }
  });
});

describe("root slots against each other", () => {
  test("an empty slot, a repeated name in one slot, a repeated name with any field changed", () => {
    assert.equal(reason("root", rootHex({ ...E_SPEC, slots: [[COMP_A], []] })), "invalid-invocation");
    assert.equal(reason("root", rootHex({ ...E_SPEC, slots: [[COMP_A, COMP_A]] })), "invalid-invocation");
    assert.equal(reason("root", rootHex({ ...E_SPEC, slots: [[COMP_A], [COMP_A]] })), "decodes");
    assert.equal(reason("root", rootHex({ ...E_SPEC, slots: [[COMP_A, COMP_B], [COMP_B, COMP_A]] })), "decodes");
    assert.equal(reason("root", rootHex({ ...E_SPEC, slots: [[COMP_A], [COMP_B], [COMP_A, COMP_B, COMP_A]] })), "invalid-invocation");
    // Any slot count and no slots at all.
    assert.equal(reason("root", rootHex({ ...E_SPEC, slots: [] })), "decodes");
    assert.equal(component(COMP_A), ar(tx("A"), bs("53"), bs("01"), "80", ar(bs("54"), bs("07"))));
  });
});
