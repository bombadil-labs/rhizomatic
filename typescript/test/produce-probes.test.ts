// Slice 4.10 (docs/alg2/4-10-produce-basis.md), evidence 6: one small named test per fault of the
// brief, so that each disposable mutant can be run against its own test alone. Each expectation
// is a published value of vectors/alg2/basis.md or the hand encoder's item (./basis-fixture.ts).

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes, basisRequest, basisRequests, basisRestrictions } from "../src/basis.ts";
import { runDecision, type Decision } from "../src/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { makeValue, type Value } from "../src/value.ts";
import { linkEntry, linkPosition, ProduceWork } from "../src/produce.ts";
import { runBasisFor } from "../src/internal/calls.ts";
import { BASIS_LIMITS, loweredBasis } from "../src/internal/basis.ts";
import { PROGRAM_LIMITS } from "../src/internal/program.ts";
import { loweredRoot, ROOT_LIMITS } from "../src/internal/root.ts";
import { ar, clean, hex, sha, tx } from "./hand.ts";
import { decl, I_, OK_FIELD, OK_T, opd, program, X } from "./policy-fixture.ts";
import { choiceOf, col, FILTER, FILTER_PIN, K_FILTER, K_FILTER_REF, pairValue, RELAY, RELAY_LABELS, selectionOf, type Armed } from "./root-fixture.ts";
import { R_ARG } from "./invocation-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { arm, catalogStore, ctxColumn, directSelection, ECHO16, KEYS, PAIR, SCAN } from "./entered-fixture.ts";
import { JONE, PIN, POLICY, ONE as ONE_BYTES } from "./publication-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf, labOf, tableOf as labTableOf } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { COMPARE, PARENT, WINDOW, tableOf as fiveTable, five } from "./restrictions-fixture.ts";
import { ARGS as WINDOW_ARGS, BIND as WINDOW_BIND, RESTRICT } from "./restrictions-helpers.ts";
import { CASE, CONNECT, bindOf as connectBind, usesOf } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, tableOf as looseTable } from "./loose-fixture.ts";
import { basisHex, EMPTY_RECORD, inspectedSpec, KEEP_BOTH, KEEP_TRUE } from "./basis-fixture.ts";
import { A_T, aPair, againstRunner, boolPair, checkItem, GATE, lColumn, numberPair, produce, R_PROGRAM, rInputs, runOf, site, type Inputs } from "./produce-fixture.ts";
import { Q_ARG } from "./basis-fixture.ts";
import type { Call } from "./policy-fixture.ts";

const PUB = {
  s: [376, "6fe975fd5f198342307035fc62776d46d174c8376b0f204405b133621ae28844"],
  withdraw: [7480, "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca"],
  connect01: [6827, "3101311e6c12da2a21e8784b9e1a9765c12ac9dcd77eebe3fba20caea847950e"],
  relayIdle: [194, "9968e5ddc5148e2b1eda97bb42399c6cf26434eba2aee939915317848cc44a4e"],
  relay0: [249, "5642b6b590ffad5407297e4cb162493726594319ab1321dbb4cc105579977ebb"],
  relay1: [249, "b809647b190aa6366dac3427691e596cda5b46d2d342a3c70960687991eb4699"],
  windowBoth: [2336, "c5a37b72b67ff1a62cb57adeba717f6efadd4fd3237e6bab2663675c48776ca6"],
  windowOriginal: [1566, "4a27c2b73b3ad4319705f4664a16d28ff5e6e2cc14f70bf8ea02c79368f012c1"],
  pairCC: [447, "7713a2e4fee9085c48930535d8c6441b5747150981ba80d8c7977bf729a5f4ea"],
  pair11: [640, "9eeeec59e1838895677de94cbf2e15f6574b812c0d8fee5dc092a2251bdfd367"],
  gateEmpty: [120, "7c05b6379d8fd26240bd89ea3114ac6bb81af257729dee1552d982a95ec59865"],
  gateOff: [128, "5818e515c614cda78d98dbe1e03bf550060cd50cc084e502494fa8bfe9aa5253"],
  gateInput: [117, "bcb196def0d4862fdb1cecc16b1f427700e76acfd57546d56b228b440a713425"],
} as const;
const PERMUTATION = [18, 20, 19, 6, 13, 14, 7, 8, 15, 16, 10, 2, 9, 1, 17, 5, 0, 11, 3, 12, 4];

const one = (snap: "withdraw" = "withdraw"): Inputs => ({
  selection: () => selectionOf(hex(ONE_BYTES), [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)]),
  args: () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]],
  answers: ["verdicts"], candidates: ["support"], level: "replay", table: (log) => labTableOf(labOf(snap), log as Call[]), assignments: bindOf(),
});
const pair = (c: 0 | 1 | 2, d: 0 | 1 | 2, o: Partial<Inputs> = {}): Inputs => {
  const a = arm();
  return {
    selection: () => directSelection(PAIR, [SCAN, ECHO16]), args: () => [["keys", KEYS()]], answers: ["left", "right"], level: "basis",
    table: (log) => [ctxColumn("C", c, catalogStore("C", c), log as never, a), ctxColumn("D", d, catalogStore("D", d), log as never, a)],
    assignments: [["a", [0]], ["b", [1]]], ...o,
  };
};
const gate = (sel: string, on: boolean, a: readonly number[], limit: number): Inputs => ({
  selection: () => selectionOf(GATE, []),
  args: () => [["on", pairValue(boolPair(on))], ["a", pairValue(aPair(a))], ["limit", pairValue(numberPair(limit))]], answers: [sel], level: "basis",
  table: () => [],
});
const quiet = (spec: Parameters<typeof col>[0]) => {
  const never = () => {
    throw new Error(`a route of ${spec.name} was called`);
  };
  return { ...col(spec), pins: never, lookup: never, answer: never };
};
const relayTable = () => [
  quiet({ name: "A", source: "53", revision: "11", boundary: "01", choice: "07" }),
  quiet({ name: "B", source: "53", revision: "11", boundary: "02", choice: "07" }),
  quiet({ name: "C", source: "53", revision: "11", boundary: "03", cutoffs: [[1, -1n, false]], choice: "07" }),
];
const relay = (digits: readonly number[], position: 0 | 1): Inputs => ({
  selection: () => selectionOf(RELAY, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]),
  args: () => [["z", pairValue("8200f4")], ["r", pairValue(R_ARG)]],
  answers: digits.flatMap((d, k) => (d === 1 ? [RELAY_LABELS[k]!] : [])), candidates: digits.flatMap((d, k) => (d === 2 ? [RELAY_LABELS[k]!] : [])),
  level: "basis", clock: 0n, table: relayTable, assignments: [["s", [0, [1, 0]]]], restrictions: [[[1], 0, [[position, 2]]]],
});
const windowOf = (answers: readonly string[]): Inputs => ({
  selection: () => selectionOf(WINDOW, [PARENT, COMPARE]), args: WINDOW_ARGS, answers, level: "replay", table: () => fiveTable(five(), []),
  assignments: WINDOW_BIND, restrictions: RESTRICT,
});
const connect01: Inputs = {
  selection: () => selectionOf(CONNECT, []), args: looseArgs, answers: ["answer"], candidates: ["contributors"], level: "replay",
  table: (log) => looseTable(labFor(CASE["01"], usesOf(CASE["01"])), log as Call[]), assignments: connectBind(),
};
const wide = (): Value => {
  const v = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } },
    [[["n", { kind: "number", numerator: 1n << 4088n, denominator: (1n << 8184n) + 1n }]]]);
  assert.ok(v.ok);
  return v.value;
};
const F = clean(program({ params: [decl.param("r", "relation", A_T)], outputs: [decl.out("out", A_T, opd("r")), decl.out("also", A_T, opd("r"))] }));

describe("probes: binding, decisions and assembly", () => {
  test("probe: bind twice", () => {
    const p = produce(pair(1, 1));
    runOf(p.r);
    assert.deepEqual([p.seen.length, p.meter.root.bindings, p.meter.root.roots, p.meter.root.program.executionDecisions], [11, 1, 1, 1]);
  });
  test("probe: ask for recordCalls", () => {
    const p = produce(pair(1, 1));
    const e = p.seen[0] as Decision & { kind: "execution" };
    assert.equal(Object.hasOwn(e, "recordCalls"), false);
  });
  test("probe: skip a denial in an idle child", () => {
    const idle = (d: Decision) => !(d.kind === "argument" && JSON.stringify(d.path) === "[1]" && d.ordinal === 2);
    assert.equal(site(produce(pair(1, 1, { answers: ["left"], decide: idle })).r.outcome as never), `invalid-binding [["instructions",1],["instructions",2]]`);
  });
  test("probe: inspect the wrong level", () => {
    for (const level of ["basis", "replay"] as const) {
      const d = runDecision(runOf(produce(pair(1, 1, { level })).r), 0);
      assert.ok(d.kind === "execution");
      assert.equal(d.level, level);
    }
  });
  test("probe: read routes before the root", () => {
    const armed: Armed = { log: [] };
    const o = rInputs();
    const table = () => [col({ name: "L", source: "53", revision: "01", boundary: "50" }, armed)];
    assert.throws(() => runBasisFor(o.selection(), o.args(), o.answers, [], "basis", false, null, table(), o.assignments, [], () => true,
      new ProduceWork(), BASIS_LIMITS, loweredRoot({ ...ROOT_LIMITS, octets: 100 }), PROGRAM_LIMITS), ExecutionLimit);
    assert.deepEqual(armed.log, []);
  });
  test("probe: attempt assembly on a refusal", () => {
    const m = new ProduceWork();
    const p = produce(pair(0, 1), m);
    assert.equal(p.r.outcome.ok, false);
    assert.deepEqual([m.entries, m.bases, m.sizedOctets, m.basis.items], [0, 0, 0, 0]);
  });
  test("probe: read a store again to assemble", () => {
    const o = pair(2, 2);
    const p = produce(o);
    againstRunner(o, p);
    assert.equal(p.log.length, 2 * 4);
  });
});

describe("probes: arguments and restrictions", () => {
  test("probe: include an unused argument", () => {
    checkItem(produce(gate("input", true, [6], 5)).r, ...PUB.gateInput);
  });
  test("probe: renumber after a gap", () => {
    const b = checkItem(produce(relay([2, 1, 2, 1], 0)).r, ...PUB.relay0);
    assert.deepEqual(inspectedSpec(b).args.map(([i]) => Number(i)), [1]);
  });
  test("probe: drop a direct export's argument", () => {
    const DIRECT = clean(program({ params: [decl.param("r", "relation", OK_T)], outputs: [decl.out("keep", OK_T, opd("r"))] }));
    const both = ar(OK_T, ar(ar("f4"), ar("f5")));
    const want = basisHex({ pin: sha(DIRECT), publications: [], at: null, args: [[0, both]], slots: [], restrictions: [], requests: [], outputs: KEEP_BOTH,
      candidates: EMPTY_RECORD });
    checkItem(produce({ selection: () => selectionOf(DIRECT, []), args: () => [["r", pairValue(both)]], answers: ["keep"], table: () => [] }).r,
      want.length / 2, sha(want));
  });
  test("probe: require dynamic use of a value parameter", () => {
    checkItem(produce(gate("kept", true, [], 5)).r, ...PUB.gateEmpty);
    checkItem(produce(gate("kept", false, [6], 5)).r, ...PUB.gateOff);
  });
  test("probe: drop an ignored call argument dependency", () => {
    const CHILD = clean(program({
      params: [decl.param("r", "relation", OK_T), decl.param("g", "value", "00")],
      instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD))], outputs: [decl.out("keep", OK_T, opd("f", "rows"))],
    }));
    const PARENT_V = clean(program({
      params: [decl.param("r", "relation", OK_T), decl.param("v", "value", "00")],
      imports: [imp("p", sha(CHILD), iface([decl.param("r", "relation", OK_T), decl.param("g", "value", "00")], [], [port("keep", OK_T)]))],
      instructions: [decl.ins("c", call("p", [arg("r", "relation", opd("r")), arg("g", "value", X.param("v"))], [], ["keep"]))],
      outputs: [decl.out("keep", OK_T, opd("c", "keep"))],
    }));
    const both = ar(OK_T, ar(ar("f4"), ar("f5")));
    const want = basisHex({ pin: sha(PARENT_V), publications: [], at: null, args: [[0, both], [1, "8200f4"]], slots: [], restrictions: [], requests: [],
      outputs: KEEP_TRUE, candidates: EMPTY_RECORD });
    checkItem(produce({ selection: () => selectionOf(PARENT_V, [CHILD]), args: () => [["r", pairValue(both)], ["v", pairValue("8200f4")]], answers: ["keep"],
      table: () => [] }).r, want.length / 2, sha(want));
  });
  test("probe: drop an unused publication", () => {
    checkItem(produce(relay([1, 2, 0, 0], 0)).r, ...PUB.relayIdle);
  });
  test("probe: emit trust", () => {
    checkItem(produce(rInputs()).r, ...PUB.s);
  });
  test("probe: omit an unused root slot", () => {
    const b = runOf(produce(pair(1, 1, { answers: ["left"] })).r) && produce(pair(1, 1, { answers: ["left"] })).r.basis!;
    assert.deepEqual(inspectedSpec(b).slots.map((cs) => cs.map(([n]) => n)), [["C"], ["D"]]);
  });
  test("probe: include idle restrictions", () => {
    assert.equal(basisRestrictions(checkItem(produce(relay([1, 2, 0, 0], 0)).r, ...PUB.relayIdle)), 0);
  });
  test("probe: drop a restriction on a child with no reads", () => {
    assert.equal(basisRestrictions(checkItem(produce(relay([2, 1, 2, 1], 0)).r, ...PUB.relay0)), 1);
  });
  test("probe: substitute a different permitted parent", () => {
    checkItem(produce(relay([2, 1, 2, 1], 1)).r, ...PUB.relay1);
  });
  test("probe: keep a restriction with original alone", () => {
    assert.equal(basisRestrictions(checkItem(produce(windowOf(["original"])).r, ...PUB.windowOriginal)), 0);
  });
  test("probe: take D's entry from its parent M", () => {
    const b = checkItem(produce(windowOf(["original", "limited"])).r, ...PUB.windowBoth);
    assert.deepEqual(Array.from({ length: 6 }, (_, i) => basisRequest(b, i).name), ["A", "A", "D", "D", "M", "M"]);
  });
});

describe("probes: the request table and links", () => {
  test("probe: emit in first-use order", () => {
    checkItem(produce(one()).r, ...PUB.withdraw);
  });
  test("probe: compare names as UTF-16", () => {
    const e000 = "\u{E000}";
    const tenk = "\u{10000}";
    const table = (log: unknown[]) => [tenk, e000].flatMap((n) => lColumn({ name: n })(log));
    const p = produce({ selection: () => selectionOf(R_PROGRAM, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"], table, assignments: [["s", [0, 1]]] });
    const b = runOf(p.r) && p.r.basis!;
    assert.deepEqual([basisRequest(b, 0).name, basisRequest(b, 1).name], [e000, tenk]);
  });
  test("probe: compare keys by typed value", () => {
    checkItem(produce(connect01).r, ...PUB.connect01);
    checkItem(produce(one()).r, ...PUB.withdraw);
  });
  test("probe: collapse two equal empty responses", () => {
    assert.equal(basisRequests(checkItem(produce(one()).r, ...PUB.withdraw)), 21);
  });
  test("probe: repeat an entry on reuse", () => {
    checkItem(produce(pair(1, 0, { assignments: [["a", [0]], ["b", [0]]] })).r, ...PUB.pairCC);
  });
  test("probe: drop a silent issuer", () => {
    checkItem(produce(rInputs()).r, ...PUB.s);
  });
  test("probe: fix qualification at 1", () => {
    checkItem(produce(rInputs()).r, ...PUB.s);
  });
  test("probe: drop a proof", () => {
    checkItem(produce(one()).r, ...PUB.withdraw);
  });
  test("probe: omit an endpoint entry", () => {
    const p = produce(one());
    checkItem(p.r, ...PUB.withdraw);
    assert.equal(linkEntry(p.r.links!, 7), 6);
  });
  test("probe: swap the links of two misses", () => {
    const p = produce(one());
    runOf(p.r);
    assert.deepEqual(PERMUTATION.map((_, e) => linkPosition(p.r.links!, e)), PERMUTATION);
    assert.deepEqual(PERMUTATION.map((pos) => linkEntry(p.r.links!, pos)), PERMUTATION.map((_, e) => e));
  });
  test("probe: discard a designated field", () => {
    checkItem(produce(one()).r, ...PUB.withdraw);
  });
});

describe("probes: sizing and lookups", () => {
  test("probe: count a shared pair once", () => {
    const m = new ProduceWork();
    assert.throws(() => produce({ selection: () => selectionOf(F, []), args: () => [["r", wide()]], answers: ["out"], candidates: ["also"], table: () => [] }, m),
      ExecutionLimit);
    assert.deepEqual([m.writtenOctets, m.bases], [0, 0]);
  });
  test("probe: reset fractions at the result", () => {
    const m = new ProduceWork();
    assert.throws(() => produce({ selection: () => selectionOf(F, []), args: () => [["r", wide()]], answers: ["out"], candidates: ["also"], table: () => [] }, m),
      ExecutionLimit);
    assert.deepEqual([m.writtenOctets, m.bases], [0, 0]);
  });
  test("probe: leave out the envelope when sizing", () => {
    const m = new ProduceWork();
    const o = pair(1, 1);
    assert.throws(() => runBasisFor(o.selection(), o.args(), o.answers, [], "basis", false, null, o.table([]), o.assignments, [], () => true, m,
      loweredBasis({ ...BASIS_LIMITS, octets: PUB.pair11[0] - 1 }), ROOT_LIMITS, PROGRAM_LIMITS), ExecutionLimit);
    assert.deepEqual([m.writtenOctets, m.bases], [0, 0]);
  });
  test("probe: skip the neighbour check on a result", () => {
    const ROW = ar("0e", ar(ar(tx("n"), "01"), ar(tx("z"), "00")));
    const ST = ar("0d", ROW);
    const FILTERED = clean(program({
      params: [decl.param("r", "relation", ST)], instructions: [decl.ins("f", I_.where(opd("r"), X.field(X.row, "z")))], outputs: [decl.out("o", ST, opd("f", "rows"))],
    }));
    const v = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }], ["z", { kind: "bool" }]] } }, [
      [["n", { kind: "number", numerator: 1n, denominator: 1n << 8184n }], ["z", { kind: "bool", value: true }]],
      [["n", { kind: "number", numerator: 1n, denominator: 1n }], ["z", { kind: "bool", value: false }]],
      [["n", { kind: "number", numerator: 1n << 8192n, denominator: 1n }], ["z", { kind: "bool", value: true }]],
    ]);
    assert.ok(v.ok);
    const m = new ProduceWork();
    assert.throws(() => produce({ selection: () => selectionOf(FILTERED, []), args: () => [["r", v.value]], answers: ["o"], table: () => [] }, m),
      /Number comparison exceeds/);
    assert.deepEqual([m.writtenOctets, m.bases], [0, 0]);
  });
  test("probe: scan all entries for each lookup", () => {
    const p = produce(one());
    runOf(p.r);
    const m = new ProduceWork();
    for (let e = 0; e < 21; e += 1) linkEntry(p.r.links!, linkPosition(p.r.links!, e, m), m);
    assert.deepEqual([m.lookups, m.positions], [42, 42]);
  });
});

void basisBytes;
void lColumn;
