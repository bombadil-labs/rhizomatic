// Slice 4.11 (docs/alg2/4-11-basis-inputs.md), evidence 3 and 4: separate variations of selections,
// demand, arguments, slots, restrictions and rows. Every program and claim here is assembled by the
// hand encoders of ./policy-fixture.ts, ./calls-fixture.ts and ./basis-fixture.ts; each expected
// verdict is written down from 09 §5, 13 §2, 14 §3 and 04 §2 beside the case, before the witness runs.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  inputsChild, inputsComponent, inputsComponents, inputsEntry, inputsField, inputsInstance, inputsInstances, inputsMember, inputsSlot, InputsWork,
} from "../src/inputs.ts";
import {
  A_REF, B_REF, EMPTY_RECORD, entry, J, K, K_PUB, L, M64, N53, O_EMPTY, pair, R_ARG, R_T, responseT, S_SPEC, type BasisSpec, type Component4,
} from "./basis-fixture.ts";
import {
  A_SPEC as BODY_A, ALL_KEY, ALL_KEY_T, ar, AUTHOR_KEY_T, authorKey, clean, ctxP, HEADER_T, header, INCOMING_T, LOCATION_KEY_T, locationKey,
  pointer, POINTER_T, PROOF_T, proofRow, REF_KEY_T, refKey, sha, tg, tx,
} from "./hand.ts";
import { described, item, record, verdict } from "./inputs-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { decl, I_, I_T, OK_FIELD, OK_T, opd, program, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, ruleOf, RX, TEST0, TEST1 } from "./handoff-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";

// ---------------------------------------------------------------------------------------------
// One parent with two sites of one child, three equal producers and an ignored argument

const CH_PARAMS = [decl.param("x", "relation", OK_T), decl.param("z", "relation", OK_T), decl.param("y", "value", "00")];
const CH_SLOTS = [decl.slot("c")];
/** The child ignores z and y: k filters x; also exports x itself. */
const CHILD = clean(program({
  params: CH_PARAMS, slots: CH_SLOTS,
  instructions: [decl.ins("k", I_.where(opd("x"), OK_FIELD))],
  outputs: [decl.out("keep", OK_T, opd("k", "rows")), decl.out("also", OK_T, opd("x"))],
}));
const CH_IFACE = iface(CH_PARAMS, CH_SLOTS, [port("keep", OK_T), port("also", OK_T)]);
/**
 * Instructions: 0 f, 1 g and 2 p are equal filters of r; 3 c1 calls the child with x ← f, z ← p,
 * y ← v and selects keep and also; 4 c2 calls the same pin with x ← r, z ← r, y ← u and selects keep.
 * Outputs: a ← c1.keep, b ← c1.also, e ← g, pz ← p, d ← r, k2 ← c2.keep. w is never mentioned.
 */
const DEMO = clean(program({
  params: [decl.param("r", "relation", OK_T), decl.param("v", "value", "00"), decl.param("u", "value", "00"), decl.param("w", "value", "00")],
  slots: [decl.slot("s"), decl.slot("t")],
  imports: [imp("ch", sha(CHILD), CH_IFACE)],
  instructions: [
    decl.ins("f", I_.where(opd("r"), OK_FIELD)),
    decl.ins("g", I_.where(opd("r"), OK_FIELD)),
    decl.ins("p", I_.where(opd("r"), OK_FIELD)),
    decl.ins("c1", call("ch", [arg("x", "relation", opd("f", "rows")), arg("z", "relation", opd("p", "rows")), arg("y", "value", X.param("v"))],
      [src("c", "s")], ["keep", "also"])),
    decl.ins("c2", call("ch", [arg("x", "relation", opd("r")), arg("z", "relation", opd("r")), arg("y", "value", X.param("u"))], [src("c", "s")], ["keep"])),
  ],
  outputs: [
    decl.out("a", OK_T, opd("c1", "keep")), decl.out("b", OK_T, opd("c1", "also")), decl.out("e", OK_T, opd("g", "rows")),
    decl.out("pz", OK_T, opd("p", "rows")), decl.out("d", OK_T, opd("r")), decl.out("k2", OK_T, opd("c2", "keep")),
  ],
}));
const DEMO_GRAPH = lazyValue(() => graphOf(DEMO, [CHILD]));
const F = "8200f4";
const A_C: Component4 = ["A", "53", "01", []];
const B_C: Component4 = ["B", "53", "02", []];
const C_C: Component4 = ["C", "54", "03", []];
const T_C: Component4 = ["T", "55", "01", []];
const ROWS = ar(ar("f4"), ar("f5"));
/** A record of the given labels, each of type OK_T with both rows, in Text order. */
const fields = (labels: readonly string[]) => record(labels.slice().sort().map((l) => [l, R_T, ROWS] as const));
const demo = (o: Partial<BasisSpec> & { answers?: readonly string[]; designated?: readonly string[] } = {}): string => {
  const { answers = ["a"], designated = [], ...rest } = o;
  return item({
    pin: sha(DEMO), publications: [], at: null, args: [[0, R_ARG], [1, F]], slots: [[A_C, B_C, C_C], [T_C]], restrictions: [], requests: [],
    outputs: fields(answers), candidates: fields(designated), ...rest,
  });
};
const ANSWER_BOTH = { answers: ["a", "k2"], args: [[0, R_ARG], [1, F], [2, F]] } as const;

describe("selections and demand", () => {
  test("a demands c1, its argument producers f and p, and r and v; one child at 3 with both selected ports", () => {
    const i = described(demo(), DEMO_GRAPH());
    const top = inputsInstance(i, 0);
    assert.deepEqual([top.marked, top.parameters, top.children, top.requested], [[0, 2, 3], [0, 1], [[3, 1]], [0]]);
    assert.deepEqual([inputsInstances(i), inputsInstance(i, 1).requested, inputsInstance(i, 1).marked, inputsInstance(i, 1).parameters], [2, [0, 1], [0], [0]]);
    assert.deepEqual([inputsChild(i, 0, 3), inputsChild(i, 0, 4), inputsChild(i, 0, 1)], [1, -1, -1]);
    assert.deepEqual([inputsField(i, "outputs", 0)], [0]);
  });
  test("candidates: a second selected port, the producer of an ignored argument and a direct parameter pass; an idle equal producer and an idle call fail", () => {
    for (const [d, want] of [[["b"], "pass"], [["pz"], "pass"], [["d"], "pass"], [["e"], "fail"], [["k2"], "fail"], [["b", "d", "pz"], "pass"]] as const) {
      assert.equal(verdict(demo({ designated: d }), DEMO_GRAPH()), want, d.join());
    }
    // A designation adds no demand: designating b changes neither the marks nor the arguments.
    const i = described(demo({ designated: ["b"] }), DEMO_GRAPH());
    assert.deepEqual([inputsInstance(i, 0).marked, inputsField(i, "candidates", 0)], [[0, 2, 3], 1]);
  });
  test("two sites of one pin are two instances with their own paths; a and k2 together need r, v and u", () => {
    const i = described(demo(ANSWER_BOTH), DEMO_GRAPH());
    assert.deepEqual(Array.from({ length: inputsInstances(i) }, (_, x) => [inputsInstance(i, x).path, inputsInstance(i, x).body]), [[[], 0], [[3], 1], [[4], 1]]);
    assert.deepEqual(inputsInstance(i, 0).parameters, [0, 1, 2]);
  });
  test("labels and types: a changed final label, a relation of another type and an empty answer of the declared type", () => {
    assert.equal(verdict(demo({ answers: ["a", "k3"] }), DEMO_GRAPH()), "fail");
    const wrongType = item({
      pin: sha(DEMO), publications: [], at: null, args: [[0, R_ARG], [1, F]], slots: [[A_C, B_C, C_C], [T_C]], restrictions: [], requests: [],
      outputs: record([["a", ar("0d", ar("0e", ar(ar(tx("ok"), "02")))), "80"]]), candidates: EMPTY_RECORD,
    });
    assert.equal(verdict(wrongType, DEMO_GRAPH()), "fail");
    const empty = item({
      pin: sha(DEMO), publications: [], at: null, args: [[0, R_ARG], [1, F]], slots: [[A_C, B_C, C_C], [T_C]], restrictions: [], requests: [],
      outputs: record([["a", R_T, "80"]]), candidates: record([["b", R_T, "80"]]),
    });
    assert.equal(verdict(empty, DEMO_GRAPH()), "pass");
    // A candidate of another relation type fails too, even empty and correctly marked.
    const wrongCandidate = item({
      pin: sha(DEMO), publications: [], at: null, args: [[0, R_ARG], [1, F]], slots: [[A_C, B_C, C_C], [T_C]], restrictions: [], requests: [],
      outputs: record([["a", R_T, "80"]]), candidates: record([["b", ar("0d", ar("0e", ar(ar(tx("ok"), "02")))), "80"]]),
    });
    assert.equal(verdict(wrongCandidate, DEMO_GRAPH()), "fail");
  });
  test("the pin's last octet and publication paths: any Ref at a valid or idle path passes; a call ordinal or a wide ordinal fails", () => {
    const pin = sha(DEMO);
    assert.equal(verdict(demo({ pin: pin.slice(0, -2) + (parseInt(pin.slice(-2), 16) ^ 1).toString(16).padStart(2, "0") }), DEMO_GRAPH()), "fail");
    // Path [0] is the import of the child, used here or idle under d alone.
    for (const [publications, want] of [
      [[[[0], K_PUB]], "pass"], [[[[0], "00".repeat(32)]], "pass"], [[[[], K_PUB], [[0], A_REF]], "pass"],
      [[[[1], K_PUB]], "fail"], [[[[3], K_PUB]], "fail"], [[[[0, 0], K_PUB]], "fail"], [[[[N53], K_PUB]], "fail"], [[[[M64], K_PUB]], "fail"],
    ] as const) {
      assert.equal(verdict(demo({ publications: publications as never }), DEMO_GRAPH()), want, JSON.stringify(publications, (_, x) => (typeof x === "bigint" ? `${x}` : x)));
    }
    assert.equal(verdict(demo({ answers: ["d"], args: [[0, R_ARG]], publications: [[[0], K_PUB]] }), DEMO_GRAPH()), "pass");
  });
});

describe("arguments", () => {
  test("exactly the demanded parameters at their own ordinals", () => {
    for (const [args, want] of [
      [[[0, R_ARG], [1, F]], "pass"],
      [[[0, R_ARG]], "fail"], // v is mentioned by the ignored argument y of c1
      [[[1, F]], "fail"],
      [[[0, R_ARG], [1, F], [2, F]], "fail"], // u is only mentioned by the idle c2
      [[[0, R_ARG], [1, F], [3, F]], "fail"], // w is never mentioned
      [[[0, R_ARG], [2, F]], "fail"], // renumbered after a gap
      [[[0, R_ARG], [1, ar("02", tx("x"))]], "fail"], // a wrongly typed value
      [[[0, R_ARG], [N53, F]], "fail"], [[[0, R_ARG], [M64, F]], "fail"],
    ] as const) {
      assert.equal(verdict(demo({ args: args as never }), DEMO_GRAPH()), want, JSON.stringify(args, (_, x) => (typeof x === "bigint" ? `${x}` : x)));
    }
    assert.equal(verdict(demo({ answers: ["d"], args: [[0, R_ARG]] }), DEMO_GRAPH()), "pass");
    assert.equal(verdict(demo({ answers: ["d"], args: [[0, R_ARG], [1, F]] }), DEMO_GRAPH()), "fail");
  });
});

// A correction whose rule mentions act, over no seeds.
const ACT_RULE = ruleOf([[TEST0, "ignore"], [RX.bin("and", RX.param("act"), TEST1), "suppress"]], "dispute");
const FIX = clean(program({
  params: [decl.param("D", "relation", I_T), decl.param("roles", "relation", ROLES_T), decl.param("act", "value", "00")],
  slots: [decl.slot("sources"), decl.slot("headers"), decl.slot("proofs")],
  instructions: [decl.ins("fixed", correctOp(opd("D"), "sources", opd("roles"), "headers", "proofs", ACT_RULE))],
  outputs: [
    decl.out("survivors", I_T, opd("fixed", "survivors")), decl.out("causes", CAUSES_T, opd("fixed", "causes")),
    decl.out("decisions", DECISIONS_T, opd("fixed", "decisions")),
  ],
}));
const FIX_GRAPH = lazyValue(() => graphOf(FIX, []));
const fix = (o: { args?: readonly (readonly [number, string])[]; slots?: readonly (readonly Component4[])[]; designated?: boolean } = {}) => item({
  pin: sha(FIX), publications: [], at: null,
  args: o.args ?? [[0, pair(I_T, "80")], [1, pair(ROLES_T, ar(ar(tx("negates"))))], [2, F]],
  slots: o.slots ?? [[A_C], [B_C], [C_C]], restrictions: [], requests: [],
  outputs: record([["survivors", I_T, "80"]]), candidates: o.designated === true ? record([["causes", CAUSES_T, "80"]]) : EMPTY_RECORD,
});

describe("a rule over no seeds and the ports of one correction", () => {
  test("act travels though no seed reaches the rule; without it the claim fails; a sibling port may be designated", () => {
    assert.equal(verdict(fix(), FIX_GRAPH()), "pass");
    assert.equal(verdict(fix({ args: [[0, pair(I_T, "80")], [1, pair(ROLES_T, ar(ar(tx("negates"))))]] }), FIX_GRAPH()), "fail");
    assert.equal(verdict(fix({ designated: true }), FIX_GRAPH()), "pass");
  });
  test("every root slot travels, even one that issues no request", () => {
    assert.equal(verdict(fix({ slots: [[A_C], [B_C]] }), FIX_GRAPH()), "fail");
    assert.equal(verdict(fix({ slots: [[A_C], [B_C], [C_C], [T_C]] }), FIX_GRAPH()), "fail");
    assert.equal(verdict(demo({ slots: [[A_C, B_C, C_C]] }), DEMO_GRAPH()), "fail");
  });
});

// ---------------------------------------------------------------------------------------------
// Restrictions at the two sites

type R = readonly [path: readonly (number | bigint)[], slot: number | bigint, retained: readonly unknown[]];
const both = (restrictions: readonly R[]) => demo({ ...ANSWER_BOTH, restrictions: restrictions as never });
const X05 = (p: number, b = "05", cutoffs: readonly unknown[] = []) => [p, "X", b, cutoffs] as const;

describe("restrictions", () => {
  test("placement: demanded calls only, a child slot in range, ordinals compared before conversion", () => {
    for (const [rs, want] of [
      [[[[3], 0, [[0], [1]]]], "pass"],
      [[[[3], 0, [[0], [1], [2]]]], "fail"], // the entire list unchanged
      [[[[3], 0, [[3]]]], "fail"], [[[[3], 0, [[M64]]]], "fail"],
      [[[[3], 1, [[0]]]], "fail"], [[[[3], M64, [[0]]]], "fail"],
      [[[[0], 0, [[0]]]], "fail"], [[[[5], 0, [[0]]]], "fail"], [[[[N53], 0, [[0]]]], "fail"], [[[[3, 0], 0, [[0]]]], "fail"],
    ] as const) {
      assert.equal(verdict(both(rs as never), DEMO_GRAPH()), want, JSON.stringify(rs, (_, x) => (typeof x === "bigint" ? `${x}` : x)));
    }
    // An idle site takes no restriction, even an otherwise valid one.
    assert.equal(verdict(demo({ answers: ["d"], args: [[0, R_ARG]], restrictions: [[[3], 0, [[0]]]] as never }), DEMO_GRAPH()), "fail");
    assert.equal(verdict(demo({ answers: ["a"], restrictions: [[[4], 0, [[0]]]] as never }), DEMO_GRAPH()), "fail");
  });
  test("a narrowing changes its name and its boundary or cutoffs; it inherits the source", () => {
    for (const [ret, want] of [
      [[X05(0)], "pass"],
      [[X05(0, "01")], "fail"], // a rename alone: A's boundary and no cutoffs
      [[X05(0, "01", [[1, 5n, false]])], "pass"], // the cutoffs alone change
      [[[0, "A", "05", []]], "fail"], // the scope alone, under the same name
      [[[0], [1, "A", "01", []]], "fail"], // B narrowed to A's exact component beside the unchanged A
      [[[1, "A", "01", []]], "pass"], // the same narrowing alone: one A, consistent with the root
    ] as const) {
      assert.equal(verdict(both([[[3], 0, ret as never]]), DEMO_GRAPH()), want, JSON.stringify(ret, (_, x) => (typeof x === "bigint" ? `${x}` : x)));
    }
  });
  test("two derivations of X agree on source, boundary and cutoff triples; vary only one of them and the claim fails", () => {
    const pass = both([[[3], 0, [X05(0)]], [[4], 0, [X05(1)]]]);
    const i = described(pass, DEMO_GRAPH());
    // A at 0 and B at 1 share source 53: one component X, two complete parent links.
    assert.deepEqual([inputsMember(i, 1, 0, 0), inputsMember(i, 2, 0, 0)], [{ component: 4, parent: 0 }, { component: 4, parent: 1 }]);
    assert.deepEqual(inputsComponent(i, 4), {
      name: "X", source: Uint8Array.of(0x53), boundary: Uint8Array.of(0x05), cutoffs: [], origin: { kind: "restriction", restriction: 0, retained: 0 },
    });
    assert.equal(inputsComponents(i), 5);
    for (const [second, label] of [
      [X05(2), "source 54 from C"], [X05(1, "06"), "boundary"], [X05(1, "05", [[1, 5n, false]]), "cutoffs"],
    ] as const) {
      assert.equal(verdict(both([[[3], 0, [X05(0)]], [[4], 0, [second as never]]]), DEMO_GRAPH()), "fail", label);
    }
    const flag = (f: boolean) => X05(0, "05", [[1, 5n, f]]);
    assert.equal(verdict(both([[[3], 0, [flag(false)]], [[4], 0, [flag(false)]]]), DEMO_GRAPH()), "pass");
    assert.equal(verdict(both([[[3], 0, [flag(false)]], [[4], 0, [flag(true)]]]), DEMO_GRAPH()), "fail");
  });
  test("unchanged and narrowed members keep their positions; the child reaches each component through its own link", () => {
    const i = described(both([[[3], 0, [[0], X05(2)]]]), DEMO_GRAPH());
    assert.deepEqual(inputsSlot(i, 1, 0), { length: 2, caller: 0, restriction: 0 });
    assert.deepEqual([inputsMember(i, 1, 0, 0), inputsMember(i, 1, 0, 1)], [{ component: 0, parent: 0 }, { component: 4, parent: 2 }]);
    // The other site is unchanged: it shares the root list and maps i to i.
    assert.deepEqual([inputsSlot(i, 2, 0), inputsMember(i, 2, 0, 2)], [{ length: 3, caller: 0, restriction: -1 }, { component: 2, parent: 2 }]);
    assert.equal(Buffer.from(inputsComponent(i, 4).source).toString("hex"), "54");
  });
  test("exact names: empty Text, U+FEFF and scalar differences stay apart; a shorter name after a longer one", () => {
    for (const [ret, want] of [
      [[[0, "", "05", []]], "pass"], [[[0, "﻿X", "05", []], [1, "X", "06", []]], "pass"],
      [[[0, "Å", "05", []], [1, "Å", "06", []]], "pass"],
    ] as const) {
      assert.equal(verdict(both([[[3], 0, ret as never]]), DEMO_GRAPH()), want, JSON.stringify(ret));
    }
    // aAS then a, and xA, U+0002 then x: the later name spells the rest of the earlier one.
    const S53: Component4 = ["aAS", "53", "01", []];
    const i = described(demo({ slots: [[S53, ["a", "53", "02", []], C_C], [T_C]] }), DEMO_GRAPH());
    assert.deepEqual([0, 1].map((c) => inputsComponent(i, c).name), ["aAS", "a"]);
    const j = described(both([[[3], 0, [[0, "xA", "02", []]]], [[4], 0, [[0, "x", "02", []], [1, "xA\u0002", "06", []]]]]), DEMO_GRAPH());
    assert.deepEqual([inputsComponents(j), inputsComponent(j, 5).name, inputsComponent(j, 6).name], [7, "x", "xA\u0002"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Rows: each index on S

const R_GRAPH = lazyValue(() => graphOf(R_PROGRAM, []));
const H_A = header(A_REF, BODY_A);
const row = (k: string, v: string) => ar(k, v);
type One = readonly [index: string, keyT: string, key: string, rowT: string, rows: readonly string[]];
const one = ([index, keyT, key, rowT, rows]: One, name = "L") =>
  entry({ name, index, key: pair(keyT, key), response: pair(responseT(keyT, rowT), ar(...rows)) });
const rows = (...entries: readonly ReturnType<typeof one>[]) => item({ ...S_SPEC, slots: [[L, ["M", "53", "50", []]]], requests: entries, outputs: O_EMPTY });
const t = tg.text("t");
const P0 = (ref: string, role = "r", target = t, context: string | null = null, position = 0) => pointer(context, position, ref, role, target);

describe("rows: the attached key, then the value under its index", () => {
  test("body, pointers, proof, author, all and location: a match, a wrong attached key with a matching value, a matching key with a wrong value", () => {
    const cases: readonly (readonly [string, One, "pass" | "fail"])[] = [
      ["body", ["body", REF_KEY_T, refKey(A_REF), HEADER_T, [row(refKey(A_REF), H_A)]], "pass"],
      ["body key", ["body", REF_KEY_T, refKey(A_REF), HEADER_T, [row(refKey(B_REF), H_A)]], "fail"],
      ["body value", ["body", REF_KEY_T, refKey(A_REF), HEADER_T, [row(refKey(A_REF), header(B_REF, BODY_A))]], "fail"],
      ["pointers", ["pointers", REF_KEY_T, refKey(A_REF), POINTER_T, [row(refKey(A_REF), P0(A_REF))]], "pass"],
      ["pointers key", ["pointers", REF_KEY_T, refKey(A_REF), POINTER_T, [row(refKey(B_REF), P0(A_REF))]], "fail"],
      ["pointers value", ["pointers", REF_KEY_T, refKey(A_REF), POINTER_T, [row(refKey(A_REF), P0(B_REF))]], "fail"],
      ["proof", ["proof", REF_KEY_T, refKey(A_REF), PROOF_T, [row(refKey(A_REF), proofRow("ff", A_REF, K))]], "pass"],
      ["proof contents and signer", ["proof", REF_KEY_T, refKey(A_REF), PROOF_T, [row(refKey(A_REF), proofRow("", A_REF, J, "x"))]], "pass"],
      ["proof key", ["proof", REF_KEY_T, refKey(A_REF), PROOF_T, [row(refKey(B_REF), proofRow("ff", A_REF, K))]], "fail"],
      ["proof value", ["proof", REF_KEY_T, refKey(A_REF), PROOF_T, [row(refKey(A_REF), proofRow("ff", B_REF, K))]], "fail"],
      ["author", ["author", AUTHOR_KEY_T, authorKey(K), HEADER_T, [row(authorKey(K), H_A)]], "pass"],
      ["author key", ["author", AUTHOR_KEY_T, authorKey(K), HEADER_T, [row(authorKey(J), H_A)]], "fail"],
      ["author value", ["author", AUTHOR_KEY_T, authorKey(K), HEADER_T, [row(authorKey(K), header(A_REF, BODY_A, { author: J }))]], "fail"],
      ["all", ["all", ALL_KEY_T, ALL_KEY, HEADER_T, [row(ALL_KEY, H_A)]], "pass"],
      ["location v0", ["location", LOCATION_KEY_T, locationKey("l", "s"), POINTER_T, [row(locationKey("l", "s"), P0(A_REF, "r", tg.ext("s", "l", "0")))]], "pass"],
      ["location v1", ["location", LOCATION_KEY_T, locationKey("l", "s"), POINTER_T, [row(locationKey("l", "s"), P0(A_REF, "r", tg.ext("s", "l", "1")))]], "pass"],
      ["location key", ["location", LOCATION_KEY_T, locationKey("l", "s"), POINTER_T, [row(locationKey("l", "S"), P0(A_REF, "r", tg.ext("s", "l", "0")))]], "fail"],
      ["location scheme", ["location", LOCATION_KEY_T, locationKey("l", "s"), POINTER_T, [row(locationKey("l", "s"), P0(A_REF, "r", tg.ext("S", "l", "0")))]], "fail"],
      ["location locator", ["location", LOCATION_KEY_T, locationKey("l", "s"), POINTER_T, [row(locationKey("l", "s"), P0(A_REF, "r", tg.ext("s", "L", "0")))]], "fail"],
      ["location Text", ["location", LOCATION_KEY_T, locationKey("l", "s"), POINTER_T, [row(locationKey("l", "s"), P0(A_REF, "r", tg.text("l")))]], "fail"],
    ];
    for (const [label, c, want] of cases) assert.equal(verdict(rows(one(c)), R_GRAPH()), want, label);
  });
  test("location counts both UTF-8 comparisons and ignores the version", () => {
    const cost = (locator: string, version: string) => {
      const k = locationKey(locator, "s");
      const e = one(["location", LOCATION_KEY_T, k, POINTER_T, [row(k, P0(A_REF, "r", tg.ext("s", locator, version)))]]);
      const m = new InputsWork();
      assert.equal(verdict(rows(e), R_GRAPH(), m), "pass");
      return m.value.octets;
    };
    // Three extra octets on each side, once in the attached key and once in the target.
    assert.equal(cost("𐀀", "another version") - cost("x", "0"), 12);
  });
  test("incoming: Target variants, versions and contexts", () => {
    const k = (target: string, context?: string | null) => ar(...(context === undefined ? [] : [ctxP(context)]), tx("r"), target);
    const inc = (keyTarget: string, rowTarget: string, keyContext?: string | null, rowContext: string | null = null): One => {
      const keyT = keyContext === undefined ? INCOMING_T.rt : INCOMING_T.crt;
      return ["incoming", keyT, k(keyTarget, keyContext), POINTER_T, [row(k(keyTarget, keyContext), P0(A_REF, "r", rowTarget, rowContext))]];
    };
    const ref = tg.ref(A_REF);
    const entity = tg.entity(A_REF);
    for (const [label, c, want] of [
      ["same Ref", inc(ref, ref), "pass"], ["Ref against Entity of the same octets", inc(ref, entity), "fail"],
      ["Text against External", inc(tg.text("l"), tg.ext("s", "l", "0")), "fail"],
      ["External version", inc(tg.ext("s", "l", "0"), tg.ext("s", "l", "1")), "fail"],
      ["context omitted, row Some(\"\")", inc(ref, ref, undefined, ""), "pass"],
      ["context None, row Some(\"\")", inc(ref, ref, null, ""), "fail"],
      ["context Some(\"\"), row None", inc(ref, ref, "", null), "fail"],
      ["context Some(\"c\") both", inc(ref, ref, "c", "c"), "pass"],
    ] as const) {
      assert.equal(verdict(rows(one(c)), R_GRAPH()), want, label);
    }
  });
  test("a fault in the last row; each row is counted", () => {
    const m = new InputsWork();
    const two: One = ["pointers", REF_KEY_T, refKey(A_REF), POINTER_T, [row(refKey(A_REF), P0(A_REF, "r", t, null, 0)), row(refKey(A_REF), P0(B_REF, "r", t, null, 1))]];
    assert.equal(verdict(rows(one(two)), R_GRAPH(), m), "fail");
    assert.deepEqual([m.entries, m.rows], [1, 2]);
  });
  test("one complete Header per Ref across names and indexes; a time alone and two Headers in one response", () => {
    const all = (h: string): One => ["all", ALL_KEY_T, ALL_KEY, HEADER_T, [row(ALL_KEY, h)]];
    const author = (h: string): One => ["author", AUTHOR_KEY_T, authorKey(K), HEADER_T, [row(authorKey(K), h)]];
    const body = (h: string): One => ["body", REF_KEY_T, refKey(A_REF), HEADER_T, [row(refKey(A_REF), h)]];
    const m = new InputsWork();
    assert.equal(verdict(rows(one(all(H_A)), one(author(H_A)), one(body(H_A)), one(body(H_A), "M")), R_GRAPH(), m), "pass");
    assert.deepEqual([m.headers, m.headerComparisons], [4, 3]);
    const later = header(A_REF, { ...BODY_A, authored: 5n });
    assert.equal(verdict(rows(one(all(H_A)), one(author(H_A)), one(body(H_A)), one(body(later), "M")), R_GRAPH()), "fail");
    assert.equal(verdict(rows(one(all(later)), one(body(H_A))), R_GRAPH()), "fail");
    // Generation is a Number: two Headers differing only there differ.
    assert.equal(verdict(rows(one(body(H_A)), one(body(header(A_REF, BODY_A, { generation: ar("03", "01") })), "M")), R_GRAPH()), "fail");
    const conflicting: One = ["all", ALL_KEY_T, ALL_KEY, HEADER_T, [row(ALL_KEY, header(A_REF, BODY_A, { author: J })), row(ALL_KEY, H_A)]];
    assert.equal(verdict(rows(one(conflicting)), R_GRAPH()), "fail");
    // Headers at different Refs never meet.
    assert.equal(verdict(rows(one(all(H_A)), one(["body", REF_KEY_T, refKey(B_REF), HEADER_T, [row(refKey(B_REF), header(B_REF, BODY_A, { author: J }))]])), R_GRAPH()), "pass");
  });
  test("names, forms, silence and qualification: an extra entry of a known name passes; an unbound name, a digest or null fails", () => {
    assert.equal(verdict(rows(one(["author", AUTHOR_KEY_T, authorKey(K), HEADER_T, []], "L"), entry()), R_GRAPH()), "pass");
    assert.equal(verdict(rows(entry(), entry({ name: "N" })), R_GRAPH()), "fail");
    assert.equal(verdict(rows(entry({ response: "f6" })), R_GRAPH()), "fail");
    assert.equal(verdict(rows(entry({ response: "5820" + "00".repeat(32) })), R_GRAPH()), "fail");
    for (const issuers of [[[J, true], [K, true]], [[K, true]], [[J, false], [K, true]]] as const) {
      for (const qualification of ["00", "01", "02"]) {
        assert.equal(verdict(rows(entry({ issuers, qualification })), R_GRAPH()), "pass");
      }
    }
    // Qualifications that disagree across entries and keys pass here: agreement is evidence for a run.
    const other = pair(REF_KEY_T, refKey(B_REF));
    // Same-length keys: unsigned octet order of the Refs decides the table order.
    const [first, second] = [A_REF, B_REF].sort().map((r) => pair(REF_KEY_T, refKey(r))) as [string, string];
    assert.equal(verdict(rows(entry({ key: first, qualification: "00" }), entry({ key: second, qualification: "02" })), R_GRAPH()), "pass");
    assert.equal(verdict(rows(entry({ qualification: "00" }), entry({ name: "M", key: other, qualification: "02" })), R_GRAPH()), "pass");
    const i = described(rows(entry(), entry({ name: "M" })), R_GRAPH());
    assert.deepEqual([inputsEntry(i, 0), inputsEntry(i, 1)], [0, 1]);
  });
});
