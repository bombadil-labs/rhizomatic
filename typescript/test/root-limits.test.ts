// Slice 4.7 (docs/alg2/4-7-root.md), evidence 5: the 4.5 item ceilings applied to the emitted root,
// each fitted and crossed with lowered private limits, combined path ordinals, repeated cutoffs,
// repeated full pairs, a large shared type, a repeated long component, a full fraction budget once
// and twice, the Number guard on a filtered argument, an oversized root behind a denied final
// decision, and linear work as repetitions grow. Every count below is worked out by hand from the
// layout of 13 §1 and the stated inputs; the emitted bytes are the hand encoder's.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/restricted.ts";
import { makeValue, type Value, type ValueType } from "../src/value.ts";
import { decodeInvocation, identityBytes } from "../src/invocation.ts";
import { runProgram, type Decision } from "../src/program.ts";
import { compareRoot, rootBindingBytes, rootBindingLength, RootWork } from "../src/root.ts";
import { loweredRoot, ROOT_LIMITS, type RootLimits } from "../src/internal/root.ts";
import { E_SPEC, R_ARG, rootHex, int, type RootSpec } from "./invocation-fixture.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import {
  ar, bound, choiceOf, claim, clean, col, E_PARENT, FILTER, FILTER_PIN, go, hex, K_FILTER, K_FILTER_REF, outcome, pairValue, selectionOf, sha, tx,
  type ColumnSpec,
} from "./root-fixture.ts";

const lim = (o: Partial<RootLimits>): RootLimits => loweredRoot({ ...ROOT_LIMITS, ...o });
const A: ColumnSpec = { name: "A", source: "53", revision: "11", boundary: "01", choice: "07" };
const B: ColumnSpec = { name: "B", source: "52", revision: "12", boundary: "02", choice: "08" };
const C: ColumnSpec = { name: "C", source: "52", revision: "12", boundary: "03", cutoffs: [[1, -1n, false]], choice: "08" };

/** E with K's publication of Filter at [0]: every kind of count at least once. 180 octets by hand: E's 143 and one [[0], Ref] entry of 37. */
const E_PUB_SPEC: RootSpec = { ...E_SPEC, publications: [[[0], K_FILTER_REF]] };
const ePub = (limits: RootLimits, o: { meter?: RootWork; decide?: (d: Decision) => boolean } = {}) => go({
  selection: selectionOf(E_PARENT, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]), args: [["r", R()]], answers: ["keep"],
  level: "replay", clock: 0n, table: [col(A), col(B), col(C)], assignments: [["s", [0, 1]]], restrictions: [[[0], 0, [[1, 2]]]], limits,
  ...(o.meter === undefined ? {} : { meter: o.meter }), ...(o.decide === undefined ? {} : { decide: o.decide }),
});

describe("each ceiling fits exactly and crosses by one", () => {
  // By hand for E_PUB: 180 octets, 1 argument of 3 type levels and 8 nodes (Set, record, Bool; Set, two rows of one Bool),
  // 1 output and no candidate, 1 publication, 1 slot, 2 component appearances, 1 restriction, 2 path ordinals ([0] and [0]),
  // 1 retained entry and 1 cutoff (C's).
  const EXACT: Record<keyof RootLimits, number> = {
    octets: 180, arguments: 1, pairLevels: 3, pairNodes: 8, argumentNodes: 8, selections: 1, publications: 1, slots: 1, components: 2,
    restrictions: 1, pathOrdinals: 2, retained: 1, cutoffs: 1,
  };
  test("the hand item is 180 octets and passes the reader", () => {
    const h = clean(rootHex(E_PUB_SPEC));
    assert.equal(h.length / 2, 180);
    claim(h, sha(h));
  });
  for (const k of Object.keys(EXACT) as (keyof RootLimits)[]) {
    test(`${k}: ${EXACT[k]} fits, ${EXACT[k] - 1} throws ExecutionLimit with nothing written or hashed`, () => {
      const fit = bound(ePub(lim({ [k]: EXACT[k] })));
      assert.equal(hex(rootBindingBytes(fit)), clean(rootHex(E_PUB_SPEC)));
      const m = new RootWork();
      assert.throws(() => ePub(lim({ [k]: EXACT[k] - 1 }), { meter: m }), ExecutionLimit);
      assert.deepEqual([m.roots, m.hashes, m.writtenOctets], [0, 0, 0]);
      assert.equal(m.program.executed, 0);
    });
  }
  test("the counts of the fitting binding, and lowered limits that are not lowerings are refused", () => {
    const m = new RootWork();
    bound(ePub(ROOT_LIMITS, { meter: m }));
    assert.deepEqual(m.toJSON(), {
      bindings: 1, refusals: 0, roots: 1, publications: 1, importOrdinals: 1, callOrdinals: 1, arguments: 1, argumentNodes: 8, fractions: 0,
      selected: 1, designated: 0, slots: 1, components: 2, distinctComponents: 3, restrictions: 1, retained: 1, narrowings: 1, cutoffs: 1,
      sizedOctets: 180, writtenOctets: 180, hashes: 1, hashedOctets: 180, comparisons: 0, matches: 0, comparedOctets: 0,
    });
    assert.throws(() => loweredRoot({ ...ROOT_LIMITS, octets: ROOT_LIMITS.octets + 1 }), TypeError);
    assert.throws(() => loweredRoot({ ...ROOT_LIMITS, cutoffs: -1 }), TypeError);
  });
});

describe("aggregates across kinds and appearances", () => {
  test("a combined path crossing: the publication's ordinal fits alone, the restriction's then crosses", () => {
    const m = new RootWork();
    assert.throws(() => ePub(lim({ pathOrdinals: 1 }), { meter: m }), /path ordinals/);
    assert.deepEqual([m.importOrdinals, m.callOrdinals, m.restrictions], [1, 0, 1]);
  });

  test("repeated cutoffs: one column with five cutoffs in two slots and a narrowing with five more", () => {
    // Twin-like program: two unused slots s and t over one column; E's narrowing separately.
    const CUT = [[0, 1n, false], [1, 2n, false], [2, 3n, true], [3, 4n, false], [4, 5n, true]] as const;
    const twoSlots = clean(program({
      params: [decl.param("r", "relation", ar("0d", ar("0e", ar(ar(tx("ok"), "00")))))], slots: [decl.slot("s"), decl.slot("t")],
      outputs: [decl.out("keep", ar("0d", ar("0e", ar(ar(tx("ok"), "00")))), opd("r"))],
    }));
    const run = (cutoffs: number) => go({
      selection: selectionOf(twoSlots, []), args: [["r", R()]], answers: ["keep"], table: [col({ name: "Q", source: "51", cutoffs: CUT })],
      assignments: [["s", [0]], ["t", [0]]], limits: lim({ cutoffs }),
    });
    const m = new RootWork();
    assert.equal(outcome(run(10)), "ok");
    assert.throws(() => go({ selection: selectionOf(twoSlots, []), args: [["r", R()]], answers: ["keep"], table: [col({ name: "Q", source: "51", cutoffs: CUT })],
      assignments: [["s", [0]], ["t", [0]]], limits: lim({ cutoffs: 9 }), meter: m }), /cutoffs/);
    assert.deepEqual([m.components, m.distinctComponents, m.cutoffs], [2, 1, 5]);
    // E: A and B have none; C repeats five in the narrowing.
    const e = (cutoffs: number) => go({
      selection: selectionOf(E_PARENT, [FILTER]), args: [["r", R()]], answers: ["keep"], clock: 0n,
      table: [col({ ...A, cutoffs: CUT }), col(B), col({ ...C, cutoffs: CUT })], assignments: [["s", [0, 1]]], restrictions: [[[0], 0, [[1, 2]]]],
      limits: lim({ cutoffs }),
    });
    assert.equal(outcome(e(10)), "ok");
    assert.throws(() => e(9), /cutoffs/);
  });

  test("repeated full pairs: one Value in two parameters is charged twice in nodes and octets", () => {
    const T = ar("0d", ar("0e", ar(ar(tx("ok"), "00"))));
    const twin = clean(program({ params: [decl.param("r", "relation", T), decl.param("t", "relation", T)], outputs: [decl.out("keep", T, opd("r"))] }));
    const shared = R();
    const run = (limits: RootLimits, meter?: RootWork) => go({
      selection: selectionOf(twin, []), args: [["r", shared], ["t", shared]], answers: ["keep"], limits, ...(meter === undefined ? {} : { meter }),
    });
    const spec: RootSpec = { pin: sha(twin), publications: [], args: [R_ARG, R_ARG], outputs: [0], candidates: [], level: "answer", at: null, batch: false, slots: [], restrictions: [] };
    const n = clean(rootHex(spec)).length / 2;
    assert.equal(hex(rootBindingBytes(bound(run(lim({ argumentNodes: 16, octets: n }))))), clean(rootHex(spec)));
    const m = new RootWork();
    assert.throws(() => run(lim({ argumentNodes: 15 }), m), /expanded nodes/);
    assert.deepEqual([m.arguments, m.argumentNodes], [1, 8]);
    // Envelope, pin, empty publications and argument array head, then one complete pair.
    const prefix = 34 + 34 + 1 + 1;
    const pair = clean(R_ARG).length / 2;
    assert.equal(m.sizedOctets, prefix + pair);
    const crossed = new RootWork();
    assert.throws(() => run(lim({ octets: prefix + 2 * pair - 1 }), crossed), /octets/);
    assert.equal(crossed.sizedOctets, prefix + 2 * pair);
    assert.equal(crossed.writtenOctets, 0);
    assert.throws(() => run(lim({ octets: n - 1 })), /octets/);
  });

  test("a large shared type: three appearances of one 8,190-node Value; the third stops before it is measured", () => {
    // T_0 = Bool; T_k = record {a T_(k-1), b T_(k-1)}. Type nodes 2^(k+1) − 1 and as many payload nodes: 8,190 at k = 11.
    const typeOf = (k: number): ValueType => (k === 0 ? { kind: "bool" } : { kind: "record", fields: [["a", typeOf(k - 1)], ["b", typeOf(k - 1)]] });
    const typeHex = (k: number): string => (k === 0 ? "00" : ar("0e", ar(ar(tx("a"), typeHex(k - 1)), ar(tx("b"), typeHex(k - 1)))));
    const inputOf = (k: number): unknown => (k === 0 ? { kind: "bool", value: true } : [["a", inputOf(k - 1)], ["b", inputOf(k - 1)]]);
    const v = makeValue(typeOf(11), inputOf(11));
    assert.ok(v.ok);
    const T = ar("0d", ar("0e", ar(ar(tx("ok"), "00"))));
    const p = clean(program({
      params: [decl.param("x", "value", typeHex(11)), decl.param("y", "value", typeHex(11)), decl.param("w", "value", typeHex(11)), decl.param("r", "relation", T)],
      outputs: [decl.out("keep", T, opd("r"))],
    }));
    const run = (argumentNodes: number, meter?: RootWork) => go({
      selection: selectionOf(p, []), args: [["x", v.value], ["y", v.value], ["w", v.value], ["r", R()]], answers: ["keep"],
      limits: lim({ argumentNodes }), ...(meter === undefined ? {} : { meter }),
    });
    const fits = bound(run(3 * 8_190 + 8));
    const d = decodeInvocation("root", rootBindingBytes(fits));
    assert.ok(d.ok);
    const m = new RootWork();
    assert.throws(() => run(2 * 8_190 + 7, m), /expanded nodes/);
    assert.deepEqual([m.arguments, m.argumentNodes], [2, 16_380]);
    // The third pair contributes nothing. Each record encoding adds 9 octets to the
    // two child types and one to the two child payloads. A leaf costs 1 + 1.
    const pair = 1 + 10 * (2 ** 11 - 1) + 2 * 2 ** 11;
    assert.equal(m.sizedOctets, 34 + 34 + 1 + 1 + 2 * pair);
  });

  test("a repeated long component: measured once, charged at each appearance", () => {
    const T = ar("0d", ar("0e", ar(ar(tx("ok"), "00"))));
    const p = clean(program({ params: [decl.param("r", "relation", T)], slots: [decl.slot("s"), decl.slot("t"), decl.slot("u")], outputs: [decl.out("keep", T, opd("r"))] }));
    const name = "\u00e9".repeat(50_000); // 100,000 UTF-8 octets, 50,000 UTF-16 units
    const run = (octets: number, meter?: RootWork) => go({
      selection: selectionOf(p, []), args: [["r", R()]], answers: ["keep"], table: [col({ name, source: "51" })], assignments: [["s", [0]], ["t", [0]], ["u", [0]]],
      limits: lim({ octets }), ...(meter === undefined ? {} : { meter }),
    });
    const spec: RootSpec = {
      pin: sha(p), publications: [], args: [R_ARG], outputs: [0], candidates: [], level: "answer", at: null, batch: false,
      slots: [0, 1, 2].map(() => [[name, "51", "01", [], ["54", "01"]]]), restrictions: [],
    };
    const n = clean(rootHex(spec)).length / 2;
    const m = new RootWork();
    assert.equal(hex(rootBindingBytes(bound(run(n, m)))), clean(rootHex(spec)));
    assert.deepEqual([m.components, m.distinctComponents], [3, 1]);
    const stop = new RootWork();
    assert.throws(() => run(n - 1, stop), /octets/);
    assert.deepEqual([stop.components, stop.distinctComponents, stop.writtenOctets], [3, 1, 0]);
    // The UTF-16 bound stops a name that cannot fit before its UTF-8 is measured.
    const early = new RootWork();
    assert.throws(() => run(40_000, early), /octets/);
    assert.deepEqual([early.components, early.distinctComponents], [1, 0]);
  });
});

describe("fractions and the Number guard", () => {
  // 2^8184 and 2^8184 + 1 have 1,024 octets each: 1,048,576 units, the whole budget, for one fraction.
  const big = 1n << 8184n;
  const heavyHex = ar("01", ar(int(big), int(big + 1n)));
  const T = ar("0d", ar("0e", ar(ar(tx("ok"), "00"))));
  const ONE_NUM = clean(program({ params: [decl.param("x", "value", "01"), decl.param("r", "relation", T)], outputs: [decl.out("keep", T, opd("r"))] }));
  const TWO_NUM = clean(program({
    params: [decl.param("x", "value", "01"), decl.param("y", "value", "01"), decl.param("r", "relation", T)], outputs: [decl.out("keep", T, opd("r"))],
  }));
  test("a full budget once fits and a fresh reader accepts it; twice crosses, as one Value or two, in either order", () => {
    const heavy = pairValue(heavyHex);
    const light = pairValue(ar("01", ar("01", "01")));
    // Two Numbers: the same Value twice, two equal Values, and the budget spent first by one unit.
    for (const [x, y] of [[heavy, heavy], [heavy, pairValue(heavyHex)], [light, heavy], [heavy, light]] as const) {
      const stop = new RootWork();
      assert.throws(() => go({ selection: selectionOf(TWO_NUM, []), args: [["x", x], ["y", y], ["r", R()]], answers: ["keep"], meter: stop }), /fraction/);
      assert.deepEqual([stop.roots, stop.hashes], [0, 0]);
    }
    const m = new RootWork();
    const b = bound(go({ selection: selectionOf(ONE_NUM, []), args: [["x", heavy], ["r", R()]], answers: ["keep"], meter: m }));
    assert.equal(m.fractions, 1_048_576);
    const spec: RootSpec = { pin: sha(ONE_NUM), publications: [], args: [heavyHex, R_ARG], outputs: [0], candidates: [], level: "answer", at: null, batch: false, slots: [], restrictions: [] };
    assert.equal(hex(rootBindingBytes(b)), clean(rootHex(spec)));
    const d = decodeInvocation("root", rootBindingBytes(b));
    assert.ok(d.ok);
    assert.ok(compareRoot(b, d.identity));
    // A second binding on the same meter has a fresh budget.
    bound(go({ selection: selectionOf(ONE_NUM, []), args: [["x", heavy], ["r", R()]], answers: ["keep"], meter: m }));
    assert.equal(m.fractions, 2 * 1_048_576);
  });

  test("the Number guard: a filtered Set whose new neighbours compare beyond the width limit stops; a near case fits", () => {
    // Rows (keep, n): the small and large values each compare cheaply with 1. Filtering 1 out makes them neighbours.
    const ROW = ar("0e", ar(ar(tx("n"), "01"), ar(tx("z"), "00")));
    const ST = ar("0d", ROW);
    const filter = clean(program({
      params: [decl.param("r", "relation", ST)], instructions: [decl.ins("f", I_.where(opd("r"), X.field(X.row, "z")))],
      outputs: [decl.out("kept", ST, opd("f", "rows")), decl.out("all", ST, opd("r"))],
    }));
    const filtered = (bigNumerator: bigint): Value => {
      // Ordered by n first: 1/2^8184, then 1 (filtered out), then the large value.
      const rows = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }], ["z", { kind: "bool" }]] } }, [
        [["n", { kind: "number", numerator: 1n, denominator: 1n << 8184n }], ["z", { kind: "bool", value: true }]],
        [["n", { kind: "number", numerator: 1n, denominator: 1n }], ["z", { kind: "bool", value: false }]],
        [["n", { kind: "number", numerator: bigNumerator, denominator: 1n }], ["z", { kind: "bool", value: true }]],
      ]);
      assert.ok(rows.ok);
      const sel = selectionOf(filter, []);
      const r = runProgram(selectionGraphOf(sel), [["r", rows.value]], ["kept"], null, []);
      assert.ok(r.ok);
      return r.run ? runResultsOf(r.run)[0]!.value : (undefined as never);
    };
    const bind = (v: Value, meter?: RootWork) => go({ selection: selectionOf(filter, []), args: [["r", v]], answers: ["kept"], ...(meter === undefined ? {} : { meter }) });
    // 1/2^8184 against 2^8184: 1,024 × 1,024 width units, within the guard.
    const near = bound(bind(filtered(1n << 8184n)));
    assert.ok(decodeInvocation("root", rootBindingBytes(near)).ok);
    // Against 2^8192: 1,025 × 1,024 crosses.
    const m = new RootWork();
    assert.throws(() => bind(filtered(1n << 8192n), m), /Number comparison exceeds/);
    assert.deepEqual([m.roots, m.writtenOctets], [0, 0]);
    assert.ok(m.value.comparisons >= 1);
  });
});

import { selectionGraph as selectionGraphOf } from "../src/publication.ts";
import { runResults as runResultsOf } from "../src/program.ts";
import { R } from "./helpers/inputs.ts";

describe("an oversized root behind the final decision, and linear work", () => {
  test("deny the last binding decision: invalid-binding; allow it: ExecutionLimit; neither writes or hashes a root", () => {
    const last = (d: Decision) => !(d.kind === "slot" && d.path.length === 1);
    // Far too small: even the envelope, pin, publication and argument (34 + 34 + 38 + 26 octets) cross it.
    for (const octets of [179, 100, 60]) {
      const m = new RootWork();
      assert.equal(outcome(ePub(lim({ octets }), { meter: m, decide: last })), `invalid-binding [["instructions",0],["slots",0]]`);
      assert.deepEqual([m.sizedOctets, m.roots, m.hashes, m.writtenOctets], [0, 0, 0, 0]);
      const n = new RootWork();
      assert.throws(() => ePub(lim({ octets }), { meter: n }), ExecutionLimit);
      assert.deepEqual([n.roots, n.hashes, n.writtenOctets], [0, 0, 0]);
      assert.ok(n.sizedOctets > octets && n.sizedOctets <= 180);
    }
  });

  test("components, restrictions and argument rows grow linearly in the work counted", () => {
    const T = ar("0d", ar("0e", ar(ar(tx("ok"), "00"))));
    const p = clean(program({ params: [decl.param("r", "relation", T)], slots: [decl.slot("s")], outputs: [decl.out("keep", T, opd("r"))] }));
    const at = (k: number) => {
      const m = new RootWork();
      const names = Array.from({ length: k }, (_, i) => `c${i.toString().padStart(3, "0")}`);
      bound(go({
        selection: selectionOf(p, []), args: [["r", R()]], answers: ["keep"], table: names.map((n) => col({ name: n, source: "51" })),
        assignments: [["s", names.map((_, i) => i)]], meter: m,
      }));
      return m;
    };
    const counts = [1, 2, 4, 8, 16, 32, 64].map(at);
    // Each component costs 1 + 5 (name) + 2 (source) + 3 (boundary and empty cutoffs) + 5 (trust) = 16 octets.
    for (let i = 1; i < counts.length; i += 1) {
      const k = 2 ** i;
      assert.equal(counts[i]!.components, k);
      assert.equal(counts[i]!.distinctComponents, k);
      assert.equal(counts[i]!.sizedOctets - counts[0]!.sizedOctets, 16 * (k - 1) + (k >= 24 ? 1 : 0));
      assert.equal(counts[i]!.program.bindingVisits, counts[0]!.program.bindingVisits);
      assert.equal(counts[i]!.program.executed, 0);
    }
  });
});

void [identityBytes, ROOT_LIMITS];
