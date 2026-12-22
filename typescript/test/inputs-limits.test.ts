import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeBasis } from "../src/basis.ts";
import {
  BasisInputs, checkBasisInputs, INPUTS_LIMITS, inputsArgument, inputsBasis, inputsChild, inputsComponent, inputsEntry, inputsField, inputsGraph,
  inputsInstance, inputsMember, inputsPublication, inputsSlot, isBasisInputs,
} from "../src/inputs.ts";
import { checkInputsWith, loweredInputs } from "../src/internal/inputs.ts";
import { PROGRAM_LIMITS } from "../src/internal/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { makeValue } from "../src/value.ts";
import { runBasis } from "../src/produce.ts";
import {
  A_REF, EMPTY_RECORD, entry, F_SPEC, L, pair, R_ARG, R_T, responseT, S_SPEC,
  type BasisSpec, type Component4,
} from "./basis-fixture.ts";
import { A_SPEC as BODY_A, ar, clean, header, HEADER_T, hex, int, REF_KEY_T, refKey, sha, unhex } from "./hand.ts";
import { described, fresh, item, record, verdict, checkLowered } from "./inputs-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { decl, OK_T, opd, program, column, store, type Call } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { A_T, produce, QD, R_GRAPH, rInputs, site, type Inputs } from "./produce-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { refusalItem } from "./result-fixture.ts";
import { CASE, bindOf as connectBind, keyOfUse, at as askAt, I as incomingOf } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";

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
  test("by hand: 256 declared on the shared graph fit, three demanded", () => {
    assert.equal(INPUTS_LIMITS.instances, PROGRAM_LIMITS.instances);
    const i = described(shared(sha(FIT)), FIT_GRAPH());
    assert.deepEqual([0, 1, 2].map((x) => inputsInstance(i, x).path), [[], [0], [0, 0]]);
  });
  test("257 declared cross even though only three are demanded; a bad pin or path is decided first, a bad label or row is not", () => {
    stopped(() => checkBasisInputs(fresh(shared(sha(CROSS))), CROSS_GRAPH()));
    const bad = sha(CROSS).slice(0, -2) + (parseInt(sha(CROSS).slice(-2), 16) ^ 1).toString(16).padStart(2, "0");
    assert.equal(verdict(shared(bad), CROSS_GRAPH()), "fail");
    assert.equal(verdict(shared(sha(CROSS), { publications: [[[2], A_REF]] }), CROSS_GRAPH()), "fail");
    stopped(() => verdict(shared(sha(CROSS), { outputs: record([["p", R_T, ROWS]]) }), CROSS_GRAPH()));
    stopped(() => verdict(shared(sha(CROSS), { requests: [entry({ response: (F_SPEC.requests[0]!).response })] }), CROSS_GRAPH()));
    // The same faults on the fitting graph give a plain negative.
    assert.equal(verdict(shared(sha(FIT), { outputs: record([["p", R_T, ROWS]]) }), FIT_GRAPH()), "fail");
  });
  test("a private lower limit, at and one below the declared count; allowances are per check", () => {
    const s = fresh(item(S_SPEC));
    assert.ok(checkLowered(s, R_GRAPH(), 1).ok);
    assert.throws(() => checkLowered(s, R_GRAPH(), 0), ExecutionLimit);
    assert.throws(() => loweredInputs({ instances: 257 }), TypeError);
    assert.throws(() => loweredInputs({ instances: -1 }), TypeError);
    for (let k = 1; k <= 3; k += 1) {
      assert.ok(checkBasisInputs(fresh(shared(sha(FIT))), FIT_GRAPH()).ok);
    }
  });
});

describe("supplied data shapes", () => {
  test("commitments on hits, misses and narrowings", () => {
    for (const [spec, outcome] of [
      [S_SPEC, "pass"],
      [{ ...S_SPEC, requests: [entry({ name: "unknown" })] }, "fail"],
      [{ ...S_SPEC, requests: [entry({ response: "f6" })] }, "fail"],
      [{ ...S_SPEC, requests: [entry({ response: "5820" + "00".repeat(32) })] }, "fail"],
      [{ ...S_SPEC, requests: [entry({ response: pair(responseT(REF_KEY_T, HEADER_T), ar(ar(refKey(A_REF), header(A_REF, BODY_A)))) })] }, "pass"],
    ] as const) {
      assert.equal(verdict(item(spec), R_GRAPH()), outcome);
    }
    assert.equal(verdict(item({ ...S_SPEC, restrictions: [[[0], 0, [[0, "D", "010203", []]]]] }), R_GRAPH()), "fail");
  });
  test("long UTF-8 labels", () => {
    const prefix = "a".repeat(16_384);
    const labels = [prefix + "𐀀", prefix + "\ue000", prefix];
    const g = clean(program({ params: [R_PARAM], outputs: labels.map((l) => decl.out(l, OK_T, opd("r"))) }));
    const claim = shared(sha(g), {
      slots: [], requests: [], outputs: record([[labels[2]!, R_T, ROWS], [labels[0]!, R_T, ROWS]]),
      candidates: record([[labels[1]!, R_T, ROWS]]),
    });
    const i = described(claim, graphOf(g, []));
    assert.deepEqual([inputsField(i, "outputs", 0), inputsField(i, "outputs", 1), inputsField(i, "candidates", 0)], [2, 0, 1]);
  });
  test("late differences on long names", () => {
    const long = "n".repeat(4095);
    const comps: Component4[] = Array.from({ length: 64 }, (_, k) => [`${long}${String.fromCharCode(0x30 + k)}`, "53", "50", []]);
    // An entry whose name differs from every component in its last octet.
    assert.equal(verdict(item({ ...S_SPEC, slots: [comps], requests: [entry({ name: `${long}~` })] }), R_GRAPH()), "fail");
  });
  test("an inherited long source is shared across narrowings", () => {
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
    const i = described(claim, graphOf(TWO, [CHILD]));
    assert.equal(inputsMember(i, 1, 0, 0).component, inputsMember(i, 2, 0, 0).component);
    assert.equal(inputsComponent(i, 1).source.length, 65_536);
  });
  test("many equal Headers pass", () => {
    const n = 200;
    const names = Array.from({ length: n }, (_, k) => `L${String(k).padStart(3, "0")}`);
    const H = pair(responseT(REF_KEY_T, HEADER_T), ar(ar(refKey(A_REF), header(A_REF, BODY_A))));
    assert.equal(verdict(item({
      ...S_SPEC, slots: [names.map((x) => [x, "53", "50", []] as Component4)], requests: names.map((name) => entry({ name, response: H })),
    }), R_GRAPH()), "pass");
  });
  test("a wide Number in two equal Headers passes", () => {
    const wide = ar(int(1n << 4088n), int((1n << 8184n) + 1n));
    const H = pair(responseT(REF_KEY_T, HEADER_T), ar(ar(refKey(A_REF), header(A_REF, BODY_A, { generation: wide }))));
    assert.equal(verdict(item({ ...S_SPEC, slots: [[L, ["M", "53", "50", []]]], requests: [entry({ response: H }), entry({ name: "M", response: H })] }), R_GRAPH()), "pass");
  });
  test("the 4.10 fraction boundary: the 3,199-octet item passes", () => {
    const F = clean(program({ params: [decl.param("r", "relation", A_T)], outputs: [decl.out("out", A_T, opd("r")), decl.out("also", A_T, opd("r"))] }));
    const row = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } },
      [[["n", { kind: "number", numerator: 1n << 4088n, denominator: (1n << 8184n) + 1n }]]]);
    assert.ok(row.ok);
    const p = produce({ selection: () => selectionOf(F, []), args: () => [["r", row.value]], answers: ["out"], table: () => [] });
    assert.ok(p.r.basis !== null);
    assert.ok(checkBasisInputs(p.r.basis, graphOf(F, [])).ok);
  });
});

describe("host boundaries", () => {
  test("misuse throws TypeError first: a forged or proxied item or graph, the arguments reversed", () => {
    const s = fresh(item(S_SPEC));
    const g = R_GRAPH();
    for (const [b, gr] of [
      [new Proxy(s, {}), g], [{}, g], [s, new Proxy(g, {})], [s, {}], [g, s],
    ] as const) {
      assert.throws(() => checkBasisInputs(b as never, gr as never), TypeError);
    }
    assert.ok(checkBasisInputs(s, g).ok);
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
  test("no ceiling can be raised, independent checks give independent descriptions", () => {
    assert.throws(() => checkInputsWith(fresh(item(S_SPEC)), R_GRAPH(), { instances: 300 }), TypeError);
    const s = fresh(item(S_SPEC));
    const x = described(s, R_GRAPH());
    const y = described(s, R_GRAPH());
    assert.notEqual(x, y);
    assert.equal(inputsBasis(x), inputsBasis(y));
  });
});

describe("4.10 regressions", () => {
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
