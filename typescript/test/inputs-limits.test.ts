// Slice 4.11 (docs/alg2/4-11-basis-inputs.md), evidence 5: the instance bound on a shared graph,
// fitted and crossed, alone and against earlier faults; repeated meters; long names and an
// inherited long source; many equal Headers; a wide Number; handles, positions, copies and direct
// imports; and the 4.10 regression tests. Every bound and count is worked out beside its test.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeBasis } from "../src/basis.ts";
import {
  BasisInputs, checkBasisInputs, INPUTS_LIMITS, inputsArgument, inputsBasis, inputsChild, inputsComponent, inputsEntry, inputsField, inputsGraph,
  inputsInstance, inputsMember, inputsPublication, inputsSlot, InputsWork, isBasisInputs,
} from "../src/inputs.ts";
import { checkInputsWith, loweredInputs, requireInputsKey } from "../src/internal/inputs.ts";
import { graphBodies, PROGRAM_LIMITS, produceRootWith } from "../src/internal/program.ts";
import { assembleBasis } from "../src/internal/produce.ts";
import { ProgramWork } from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { makeValue } from "../src/value.ts";
import { ProduceWork, runBasis } from "../src/produce.ts";
import { selectionGraph } from "../src/publication.ts";
import {
  A_REF, EMPTY_RECORD, entry, F_SPEC, L, pair, R_ARG, R_T, responseT, S_SPEC,
  type BasisSpec, type Component4,
} from "./basis-fixture.ts";
import { A_SPEC as BODY_A, ar, clean, header, HEADER_T, hex, int, REF_KEY_T, refKey, sha, unhex } from "./hand.ts";
import { described, fresh, item, record, verdict, checkLowered } from "./inputs-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { decl, OK_T, opd, program, column, store, type Call } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { A_T, produce, R_PROGRAM, rInputs, QD, site, type Inputs } from "./produce-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { pairValue, selectionOf } from "./root-fixture.ts";
import { BASIS_LIMITS } from "../src/internal/basis.ts";
import { P as P_BYTES } from "./publication-fixture.ts";
import { refusalItem } from "./result-fixture.ts";
import { CASE, bindOf as connectBind, keyOfUse, at as askAt, I as incomingOf } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";

const R_GRAPH = lazyValue(() => graphOf(R_PROGRAM, []));

// ---------------------------------------------------------------------------------------------
// A shared graph: Root calls Mid at 15 sites, Mid calls Leaf at 16. 1 + 15 + 15 × 16 = 256.

const R_PARAM = decl.param("r", "relation", OK_T);
const LEAF = clean(program({ params: [R_PARAM], outputs: [decl.out("o", OK_T, opd("r"))] }));
const leafCall = (name: string) => decl.ins(name, call("leaf", [arg("r", "relation", opd("r"))], [], ["o"]));
const LEAF_IFACE = iface([R_PARAM], [], [port("o", OK_T)]);
const MID = clean(program({
  params: [R_PARAM], imports: [imp("leaf", sha(LEAF), LEAF_IFACE)],
  instructions: Array.from({ length: 16 }, (_, k) => leafCall(`c${k}`)), outputs: [decl.out("o", OK_T, opd("c0", "o"))],
}));
const MID_IFACE = iface([R_PARAM], [], [port("o", OK_T)]);
/** Root with `mids` sites of Mid and `leaves` direct sites of Leaf, one unused slot s; o ← the first Mid site. */
const rootOf = (mids: number, leaves: number) => clean(program({
  params: [R_PARAM], slots: [decl.slot("s")],
  imports: [imp("mid", sha(MID), MID_IFACE), imp("leaf", sha(LEAF), LEAF_IFACE)],
  instructions: [
    ...Array.from({ length: mids }, (_, k) => decl.ins(`m${k}`, call("mid", [arg("r", "relation", opd("r"))], [], ["o"]))),
    ...Array.from({ length: leaves }, (_, k) => leafCall(`l${k}`)),
  ],
  outputs: [decl.out("o", OK_T, opd("m0", "o"))],
}));
const FIT = rootOf(15, 0);
const CROSS = rootOf(15, 1);
const FIT_GRAPH = lazyValue(() => graphOf(FIT, [MID, LEAF]));
const CROSS_GRAPH = lazyValue(() => graphOf(CROSS, [MID, LEAF]));
const ROWS = ar(ar("f4"), ar("f5"));
const shared = (pin: string, o: Partial<BasisSpec> = {}) => item({
  pin, publications: [], at: null, args: [[0, R_ARG]], slots: [[L]], restrictions: [], requests: [entry()],
  outputs: record([["o", R_T, ROWS]]), candidates: EMPTY_RECORD, ...o,
});
const stopped = (f: () => unknown) => assert.throws(f, (e) => e instanceof ExecutionLimit && /256 declared call instances/.test(e.message));

describe("the bound on declared instances", () => {
  test("by hand: 256 declared on the shared graph fit, three demanded; each body sized once, every call edge followed once", () => {
    assert.equal(INPUTS_LIMITS.instances, PROGRAM_LIMITS.instances);
    const m = new InputsWork();
    const i = described(shared(sha(FIT)), FIT_GRAPH(), m);
    assert.deepEqual([m.bodiesSized, m.sizeEdges, m.instances], [3, 15 + 16, 3]);
    assert.deepEqual([0, 1, 2].map((x) => inputsInstance(i, x).path), [[], [0], [0, 0]]);
  });
  test("257 declared cross even though only three are demanded; a bad pin or path is decided first, a bad label or row is not", () => {
    const m = new InputsWork();
    stopped(() => checkBasisInputs(fresh(shared(sha(CROSS))), CROSS_GRAPH(), m));
    assert.deepEqual([m.checks, m.described, m.negatives, m.bodiesSized, m.instances], [1, 0, 0, 3, 0]);
    const bad = sha(CROSS).slice(0, -2) + (parseInt(sha(CROSS).slice(-2), 16) ^ 1).toString(16).padStart(2, "0");
    assert.equal(verdict(shared(bad), CROSS_GRAPH()), "fail");
    assert.equal(verdict(shared(sha(CROSS), { publications: [[[2], A_REF]] }), CROSS_GRAPH()), "fail");
    stopped(() => verdict(shared(sha(CROSS), { outputs: record([["p", R_T, ROWS]]) }), CROSS_GRAPH()));
    stopped(() => verdict(shared(sha(CROSS), { requests: [entry({ response: (F_SPEC.requests[0]!).response })] }), CROSS_GRAPH()));
    // The same faults on the fitting graph give a plain negative.
    assert.equal(verdict(shared(sha(FIT), { outputs: record([["p", R_T, ROWS]]) }), FIT_GRAPH()), "fail");
  });
  test("a private lower limit, at and one below the declared count; allowances are per check on a reused meter", () => {
    const s = fresh(item(S_SPEC));
    assert.ok(checkLowered(s, R_GRAPH(), 1).ok);
    assert.throws(() => checkLowered(s, R_GRAPH(), 0), ExecutionLimit);
    assert.throws(() => loweredInputs({ instances: 257 }), TypeError);
    assert.throws(() => loweredInputs({ instances: -1 }), TypeError);
    const m = new InputsWork();
    for (let k = 1; k <= 3; k += 1) {
      assert.ok(checkBasisInputs(fresh(shared(sha(FIT))), FIT_GRAPH(), m).ok);
      assert.deepEqual([m.checks, m.described, m.bodiesSized, m.instances], [k, k, 3 * k, 3 * k]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Names, sources and Headers: linear work

describe("work grows with the supplied data", () => {
  test("count copied commitments on hits, misses and stops", () => {
    for (const [spec, outcome, copies] of [
      [S_SPEC, "pass", 130], // pin, source and boundary, two issuer keys, commitment
      [{ ...S_SPEC, requests: [entry({ name: "unknown" })] }, "fail", 130],
      [{ ...S_SPEC, requests: [entry({ response: "f6" })] }, "fail", 98],
      [{ ...S_SPEC, requests: [entry({ response: "5820" + "00".repeat(32) })] }, "fail", 130],
      [{ ...S_SPEC, requests: [entry({ response: pair(responseT(REF_KEY_T, HEADER_T), ar(ar(refKey(A_REF), header(A_REF, BODY_A)))) })] }, "pass", 162],
    ] as const) {
      const m = new InputsWork();
      assert.equal(verdict(item(spec), R_GRAPH(), m), outcome);
      assert.equal(m.copiedOctets, copies);
    }
    // The accessor copies the narrowing boundary before the path check fails.
    const m = new InputsWork();
    assert.equal(verdict(item({ ...S_SPEC, restrictions: [[[0], 0, [[0, "D", "010203", []]]]] }), R_GRAPH(), m), "fail");
    assert.deepEqual([m.copiedOctets, m.entries], [32 + 2 + 3, 0]);
  });
  test("charge UTF-8 label octets and reuse checked output types", () => {
    const prefix = "a".repeat(16_384);
    const labels = [prefix + "𐀀", prefix + "\ue000", prefix];
    const g = clean(program({ params: [R_PARAM], outputs: labels.map((l) => decl.out(l, OK_T, opd("r"))) }));
    const m = new InputsWork();
    const claim = shared(sha(g), {
      slots: [], requests: [], outputs: record([[labels[2]!, R_T, ROWS], [labels[0]!, R_T, ROWS]]),
      candidates: record([[labels[1]!, R_T, ROWS]]),
    });
    const i = described(claim, graphOf(g, []), m);
    assert.deepEqual([inputsField(i, "outputs", 0), inputsField(i, "outputs", 1), inputsField(i, "candidates", 0)], [2, 0, 1]);
    assert.equal(m.labelOctets, 3 * prefix.length + 4 + 3);
    assert.equal(m.declaredLabelOctets, m.labelOctets);
    assert.ok(m.labelBranches + m.labelComparedOctets <= m.labelOctets + m.declaredLabelOctets);
    assert.equal(m.value.typeNodes, 0);
    assert.ok(m.value.typeChecks > 0);
  });
  test("late differences on long names: each octet costs one branch or one edge comparison", () => {
    const long = "n".repeat(4095);
    const comps: Component4[] = Array.from({ length: 64 }, (_, k) => [`${long}${String.fromCharCode(0x30 + k)}`, "53", "50", []]);
    const m = new InputsWork();
    // An entry whose name differs from every component in its last octet.
    assert.equal(verdict(item({ ...S_SPEC, slots: [comps], requests: [entry({ name: `${long}~` })] }), R_GRAPH(), m), "fail");
    assert.equal(m.names, 65);
    assert.ok(m.nameBranches + m.nameComparedOctets <= m.nameOctets, `${m.nameBranches} + ${m.nameComparedOctets} ≤ ${m.nameOctets}`);
    assert.equal(m.nameOctets, 65 * 4096);
  });
  test("an inherited long source is indexed once per root name and never compared again", () => {
    // Two narrowings of a 65,536-octet source to one name at two sites of one child.
    const CHILD = clean(program({ params: [R_PARAM], slots: [decl.slot("c")], outputs: [decl.out("o", OK_T, opd("r"))] }));
    const CI = iface([R_PARAM], [decl.slot("c")], [port("o", OK_T)]);
    const TWO = clean(program({
      params: [R_PARAM], slots: [decl.slot("s")], imports: [imp("ch", sha(CHILD), CI)],
      instructions: [0, 1].map((k) => decl.ins(`c${k}`, call("ch", [arg("r", "relation", opd("r"))], [src("c", "s")], ["o"]))),
      outputs: [decl.out("a", OK_T, opd("c0", "o")), decl.out("b", OK_T, opd("c1", "o"))],
    }));
    const big = "ab".repeat(65_536);
    const claim = item({
      pin: sha(TWO), publications: [], at: null, args: [[0, R_ARG]], slots: [[["A", big, "01", []]]],
      restrictions: [[[0], 0, [[0, "X", "02", []]]], [[1], 0, [[0, "X", "02", []]]]] as never, requests: [],
      outputs: record([["a", R_T, ROWS], ["b", R_T, ROWS]]), candidates: EMPTY_RECORD,
    });
    const m = new InputsWork();
    const i = described(claim, graphOf(TWO, [CHILD]), m);
    assert.equal(inputsMember(i, 1, 0, 0).component, inputsMember(i, 2, 0, 0).component);
    assert.equal(inputsComponent(i, 1).source.length, 65_536);
    // Indexed once: 65,536 octets of branch and edge work at most; the narrowings compare names and boundaries only.
    assert.ok(m.sourceBranches + m.sourceComparedOctets <= 65_536);
    assert.ok(m.comparedOctets <= 16, `${m.comparedOctets}`);
    assert.deepEqual([m.narrowings, m.componentComparisons], [2, 3]);
  });
  test("many equal Headers: one representative per Ref, one comparison per later occurrence", () => {
    const n = 200;
    const names = Array.from({ length: n }, (_, k) => `L${String(k).padStart(3, "0")}`);
    const H = pair(responseT(REF_KEY_T, HEADER_T), ar(ar(refKey(A_REF), header(A_REF, BODY_A))));
    const m = new InputsWork();
    assert.equal(verdict(item({
      ...S_SPEC, slots: [names.map((x) => [x, "53", "50", []] as Component4)], requests: names.map((name) => entry({ name, response: H })),
    }), R_GRAPH(), m), "pass");
    assert.deepEqual([m.headers, m.headerComparisons, m.entries, m.rows], [n, n - 1, n, n]);
    assert.ok(m.headerBranches + m.headerComparedOctets <= 32 * n);
  });
  test("a wide Number in two equal Headers: canonical equality, no cross product; no fraction work anywhere", () => {
    const wide = ar(int(1n << 4088n), int((1n << 8184n) + 1n));
    const H = pair(responseT(REF_KEY_T, HEADER_T), ar(ar(refKey(A_REF), header(A_REF, BODY_A, { generation: wide }))));
    const m = new InputsWork();
    assert.equal(verdict(item({ ...S_SPEC, slots: [[L, ["M", "53", "50", []]]], requests: [entry({ response: H }), entry({ name: "M", response: H })] }), R_GRAPH(), m), "pass");
    // A cross product would charge 512 × 1,024 width units; equality charges the two widths once.
    assert.ok(m.value.widths <= 2 * (512 + 1024), `${m.value.widths}`);
    assert.equal(m.value.work.fractions, 0);
  });
  test("the 4.10 fraction boundary: the 3,199-octet item passes, charging no fraction units", () => {
    const F = clean(program({ params: [decl.param("r", "relation", A_T)], outputs: [decl.out("out", A_T, opd("r")), decl.out("also", A_T, opd("r"))] }));
    const row = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } },
      [[["n", { kind: "number", numerator: 1n << 4088n, denominator: (1n << 8184n) + 1n }]]]);
    assert.ok(row.ok);
    const p = produce({ selection: () => selectionOf(F, []), args: () => [["r", row.value]], answers: ["out"], table: () => [] });
    assert.ok(p.r.basis !== null);
    const m = new InputsWork();
    assert.ok(checkBasisInputs(p.r.basis, graphOf(F, []), m).ok);
    assert.equal(m.value.work.fractions, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// Handles, positions, copies and direct imports

describe("host boundaries", () => {
  test("misuse throws TypeError first: a forged or proxied meter, item or graph, the arguments reversed", () => {
    const s = fresh(item(S_SPEC));
    const g = R_GRAPH();
    const m = new InputsWork();
    for (const [b, gr, mm] of [
      [s, g, {}], [s, g, new Proxy(m, {})], [new Proxy(s, {}), g, m], [{}, g, m], [s, new Proxy(g, {}), m], [s, {}, m], [g, s, m],
    ] as const) {
      assert.throws(() => checkBasisInputs(b as never, gr as never, mm as never), TypeError);
    }
    // Misuse is decided before any count.
    assert.deepEqual([m.checks, m.pinOctets], [0, 0]);
    // The handles still work afterwards.
    assert.ok(checkBasisInputs(s, g, m).ok);
  });
  test("forged descriptions, bad positions and wrong records; inspection copies", () => {
    const i = described(item(S_SPEC), R_GRAPH());
    assert.equal(isBasisInputs(i), true);
    assert.equal(isBasisInputs(new Proxy(i, {})), false);
    assert.throws(() => new (BasisInputs as unknown as new (t: symbol, s: object) => unknown)(Symbol("basis inputs"), {}), TypeError);
    for (const f of [() => inputsBasis({} as never), () => inputsInstance(new Proxy(i, {}) as never, 0), () => inputsField(i, "answer" as never, 0)]) {
      assert.throws(f, TypeError);
    }
    for (const f of [
      () => inputsInstance(i, 1), () => inputsInstance(i, -1), () => inputsInstance(i, 0.5), () => inputsInstance(i, "0" as never),
      () => inputsSlot(i, 0, 1), () => inputsMember(i, 0, 0, 1), () => inputsChild(i, 0, 2), () => inputsEntry(i, 1), () => inputsArgument(i, 1),
      () => inputsField(i, "candidates", 0), () => inputsPublication(i, 0), () => inputsComponent(i, 1),
    ]) {
      assert.throws(f, RangeError);
    }
    const a = inputsInstance(i, 0);
    a.marked.push(9);
    a.path.push(9);
    assert.deepEqual(inputsInstance(i, 0).marked, [0, 1]);
    const c = inputsComponent(i, 0);
    c.source.fill(0);
    c.cutoffs.push([0n, 0n, false]);
    assert.deepEqual([inputsComponent(i, 0).source, inputsComponent(i, 0).cutoffs], [Uint8Array.of(0x53), []]);
    // The item and graph are the sealed handles themselves.
    assert.equal(inputsGraph(i), R_GRAPH());
    assert.ok(decodeBasis(unhex(item(S_SPEC))).ok && inputsBasis(i) !== null);
  });
  test("direct imports confer nothing: no key opens a graph, no ceiling can be raised, independent checks give independent descriptions", () => {
    assert.throws(() => requireInputsKey(Symbol("basis inputs")), TypeError);
    assert.throws(() => graphBodies(R_GRAPH(), Symbol("basis inputs")), TypeError);
    assert.throws(() => graphBodies(R_GRAPH(), undefined), TypeError);
    assert.throws(() => checkInputsWith(fresh(item(S_SPEC)), R_GRAPH(), new InputsWork(), { instances: 300 }), TypeError);
    const s = fresh(item(S_SPEC));
    const x = described(s, R_GRAPH());
    const y = described(s, R_GRAPH());
    assert.notEqual(x, y);
    assert.equal(inputsBasis(x), inputsBasis(y));
  });
  test("counters grow on success, negative answers and stops alike", () => {
    const m = new InputsWork();
    assert.equal(verdict(item(F_SPEC), R_GRAPH(), m), "fail");
    const after = m.toJSON();
    assert.deepEqual([after.checks, after.negatives, after.entries, after.rows], [1, 1, 1, 1]);
    assert.throws(() => checkLowered(fresh(item(S_SPEC)), R_GRAPH(), 0, m), ExecutionLimit);
    assert.deepEqual([m.checks, m.negatives, m.described, m.pinOctets], [2, 1, 0, 64]);
    assert.ok(checkBasisInputs(fresh(item(S_SPEC)), R_GRAPH(), m).ok);
    assert.deepEqual([m.checks, m.described, m.entries], [3, 1, 2]);
    assert.equal(JSON.stringify(Object.keys(m.toJSON())).length > 0, true);
  });
  test("each fault stops at its own stage: the counters show the order", () => {
    // A bad pin stops before any publication, field, argument, slot or entry.
    const pin = (m: InputsWork) => [m.pinOctets, m.publications, m.fields, m.instances, m.arguments, m.slots, m.entries];
    const m1 = new InputsWork();
    verdict(item({ ...S_SPEC, pin: "00".repeat(32), outputs: record([["zz", R_T, "80"]]) }), R_GRAPH(), m1);
    assert.deepEqual(pin(m1), [1, 0, 0, 0, 0, 0, 0]);
    // A bad label stops before demand; a missing argument before slots; an excess slot before entries.
    const m2 = new InputsWork();
    verdict(item({ ...S_SPEC, outputs: record([["zz", R_T, "80"]]), args: [] }), R_GRAPH(), m2);
    assert.deepEqual(pin(m2), [32, 0, 1, 0, 0, 0, 0]);
    const m3 = new InputsWork();
    verdict(item({ ...S_SPEC, args: [], slots: [] }), R_GRAPH(), m3);
    assert.deepEqual(pin(m3), [32, 0, 1, 1, 0, 0, 0]);
    const m4 = new InputsWork();
    verdict(item({ ...S_SPEC, slots: [[L], [L]], requests: [entry({ name: "N" })] }), R_GRAPH(), m4);
    assert.deepEqual(pin(m4), [32, 0, 1, 1, 1, 0, 0]);
    const m5 = new InputsWork();
    verdict(item({ ...S_SPEC, requests: [entry({ name: "N" })] }), R_GRAPH(), m5);
    assert.deepEqual(pin(m5), [32, 0, 1, 1, 1, 1, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// 4.10 regression tests

describe("4.10 regressions", () => {
  test("the key checks of produceRootWith and assembleBasis, isolated with genuine other inputs", () => {
    const graph = selectionGraph(selectionOf(hex(P_BYTES), []));
    const pm = new ProgramWork();
    let asked = 0;
    const value = pairValue(R_ARG);
    const hook = Object.freeze({ batch: false, publications: Object.freeze([]), emit: () => null });
    assert.throws(() => produceRootWith(graph, [["r", value]], ["keep"], [], "basis", null, [], [], [], () => (asked++, true), hook, pm, PROGRAM_LIMITS,
      Symbol("calls")), (e) => e instanceof TypeError && /only the call recorder/.test(e.message));
    assert.deepEqual([asked, JSON.stringify(pm)], [0, JSON.stringify(new ProgramWork())]);
    const parts = {
      pin: unhex(sha(hex(P_BYTES))), publications: [], at: null, args: [{ ordinal: 0, value }], columns: [], slots: [], restrictions: [],
      entries: 0, entry: () => assert.fail("no entry"),
      outputs: [{ label: "keep", value }], candidates: [],
    };
    const meter = new ProduceWork();
    assert.throws(() => assembleBasis(Symbol("calls"), parts as never, BASIS_LIMITS, meter),
      (e) => e instanceof TypeError && /only the call recorder/.test(e.message));
    assert.deepEqual([meter.entries, meter.bases, meter.basis.items], [0, 0, 0]);
  });
  for (const tool of ["E", "S"] as const) test(`Loose withholding I(b) in ${tool}: the exact refusal bytes, no Basis`, () => {
    const c = CASE["01"];
    const w = new Set([keyOfUse(c, { site: 37, ask: askAt(tool, incomingOf("b")) })]);
    const o: Inputs = {
      selection: () => selectionOf(LOOSE, []), args: looseArgs, answers: ["answer"], candidates: ["contributors"], level: "replay",
      table: (log) => looseTable(labFor(c, looseUses(c), w), log as Call[]), assignments: connectBind(),
    };
    const p = produce(o);
    assert.equal(site(p.r.outcome as never), `incomplete [["instructions",37]]`);
    assert.equal(hex(resultBytes(encodeObservation(p.r.outcome.observation))), clean(refusalItem("incomplete", [["instructions", 37]])));
    assert.deepEqual([p.r.basis, p.r.links], [null, null]);
  });
  test("a route's own exception propagates unchanged, the very object", () => {
    const boom = new Error("the route failed");
    const o: Inputs = {
      ...rInputs(),
      table: (log) => {
        const s = store();
        s.pins.set(QD, () => {
          throw boom;
        });
        return [declared(column("L", { source: "53", revision: "01", boundary: "50" }, s, log as Call[]))];
      },
    };
    const log: unknown[] = [];
    assert.throws(() => runBasis(o.selection(), o.args() as never, o.answers, [], "basis", false, null, o.table(log) as never,
      [["s", [0]]] as never, [], () => true), (e) => e === boom);
  });
});
