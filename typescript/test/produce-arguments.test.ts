// Slice 4.10 (docs/alg2/4-10-produce-basis.md), evidence 2: vectors/alg2/basis.md §§9–10. Every
// expected program pin, length, digest, count and concatenation is the published one, checked on
// hand-built programs before the witness runs; each produced item is rebuilt from inspection by the
// hand encoder of ./basis-fixture.ts and both projections are compared with the local results.
// Which arguments and restrictions travel is derived here by hand from 09 §5 and 14 §1, case by case.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { basisBytes, basisRequest, basisRequests, basisRestrictions } from "../src/basis.ts";
import type { Decision, Restriction } from "../src/program.ts";
import { linkEntry } from "../src/produce.ts";
import { runShared, runStepInstance, runInstance, runStepInstruction } from "../src/program.ts";
import { sharedUses } from "../src/shared.ts";
import { ar, clean, hex, sha, tx, unhex } from "./hand.ts";
import { choiceOf, col, FILTER, FILTER_PIN, K_FILTER, K_FILTER_REF, pairValue, RELAY, RELAY_LABELS, RELAY_PIN, selectionOf } from "./root-fixture.ts";
import { R_ARG } from "./invocation-fixture.ts";
import { inspectedSpec } from "./basis-fixture.ts";
import { COMPARE, PARENT, WINDOW, tableOf as fiveTable, five } from "./restrictions-fixture.ts";
import { ARGS as WINDOW_ARGS, BIND as WINDOW_BIND, RESTRICT } from "./restrictions-helpers.ts";
import { arm, catalogStore, cases, ctxColumn, decider, directSelection, ECHO16, KEYS, LABELS, PAIR, SCAN, type PairCase } from "./entered-fixture.ts";
import { aPair, boolPair, GATE, GATE_PIN, numberPair } from "./produce-fixture.ts";
import { againstRunner, checkItem, produce, runOf, site, type Inputs } from "./produce-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Gate

const GATE_ROWS: readonly (readonly [sel: string, on: boolean, a: readonly number[], limit: number, octets: number, digest: string])[] = [
  ["kept", false, [6], 5, 128, "5818e515c614cda78d98dbe1e03bf550060cd50cc084e502494fa8bfe9aa5253"],
  ["kept", false, [6], 6, 128, "19d3cbdd057f45397ebb8366a548b40fbcff6b280c615eef381dee2b3e9a8734"],
  ["kept", true, [], 5, 120, "7c05b6379d8fd26240bd89ea3114ac6bb81af257729dee1552d982a95ec59865"],
  ["kept", true, [], 6, 120, "065e43e44f5a4fab536874e2be4068385a70a30c56e8cc0598317133783b0ba6"],
  ["input", true, [6], 5, 117, "bcb196def0d4862fdb1cecc16b1f427700e76acfd57546d56b228b440a713425"],
  ["input", true, [6], 6, 117, "bcb196def0d4862fdb1cecc16b1f427700e76acfd57546d56b228b440a713425"],
  ["kept", true, [6], 5, 128, "67d53431ff6c994c58a508fbb84e0ba260243f4eb836efaafbef3bc0e989c1de"],
  ["kept", true, [6], 6, 124, "f03b7a95d8a4337d079ca205880d5aabba0572bf4eb89d6d0bb8441dbf175307"],
];
const gate = (sel: string, on: boolean, a: readonly number[], limit: number, o: Partial<Inputs> = {}): Inputs => ({
  selection: () => selectionOf(GATE, []),
  args: () => [["on", pairValue(boolPair(on))], ["a", pairValue(aPair(a))], ["limit", pairValue(numberPair(limit))]],
  answers: [sel], level: "basis", table: () => [], ...o,
});

describe("§9 Gate: which arguments belong to the explanation?", () => {
  test("Gate by hand: 194 octets and the published pin", () => {
    assert.deepEqual([unhex(GATE).length, sha(GATE)], [194, GATE_PIN]);
  });
  test("every row: the published item; limit travels whenever kept is selected, even unused; input keeps argument 1 alone", () => {
    for (const [sel, on, a, limit, octets, digest] of GATE_ROWS) {
      const o = gate(sel, on, a, limit);
      const p = produce(o);
      const b = checkItem(p.r, octets, digest);
      againstRunner(o, p);
      const spec = inspectedSpec(b);
      // Hand rule (14 §1, 09 §5): kept demands f, which reads on and limit and operand a; input demands a alone.
      assert.deepEqual(spec.args.map(([i]) => Number(i)), sel === "kept" ? [0, 1, 2] : [1], `${sel} ${on} ${a} ${limit}`);
      assert.equal(basisRequests(b), 0);
    }
  });
  test("reversed arguments, both levels and batch true keep each item; a designation adds no demand", () => {
    for (const [sel, on, a, limit, octets, digest] of GATE_ROWS) {
      const base = gate(sel, on, a, limit);
      const reversed = { ...base, args: () => base.args().slice().reverse() };
      checkItem(produce(reversed).r, octets, digest);
      checkItem(produce({ ...base, level: "replay", batch: true }).r, octets, digest);
    }
    // Select kept and designate input: the same arguments as kept alone; only the candidate record changes.
    const designated = inspectedSpec(runOkBasis(produce({ ...gate("kept", true, [6], 5), candidates: ["input"] })));
    const alone = inspectedSpec(runOkBasis(produce(gate("kept", true, [6], 5))));
    assert.deepEqual(designated.args, alone.args);
    assert.notEqual(designated.candidates, alone.candidates);
    // Designating kept beside input alone is refused at the root: its operand is not demanded (4.1).
    assert.equal(site(produce({ ...gate("input", true, [6], 5), candidates: ["kept"] }).r.outcome as never), "invalid-binding []");
  });
});
const runOkBasis = (p: ReturnType<typeof produce>) => {
  runOf(p.r);
  return p.r.basis!;
};

// ---------------------------------------------------------------------------------------------
// Relay over the four digits of invocations §15, at Basis and Replay only

const RELAY_ROWS = {
  idle: [194, "9968e5ddc5148e2b1eda97bb42399c6cf26434eba2aee939915317848cc44a4e"],
  run0: [249, "5642b6b590ffad5407297e4cb162493726594319ab1321dbb4cc105579977ebb"],
  run1: [249, "b809647b190aa6366dac3427691e596cda5b46d2d342a3c70960687991eb4699"],
  grid: [800, 95, 178_176, "a20241004821bd11a696c01e0da318f1353231f31164a71b038bc0f2878e8e5e"],
} as const;
const Z = (b: boolean) => `8200${b ? "f5" : "f4"}`;
/** A metadata column whose routes must never be called: Relay and Filter make no request. */
const quiet = (spec: Parameters<typeof col>[0]) => {
  const never = () => {
    throw new Error(`a route of ${spec.name} was called`);
  };
  return { ...col(spec), pins: never, lookup: never, answer: never };
};
const RELAY_SEL = () => selectionOf(RELAY, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]);
const relayInputs = (digits: readonly number[], level: "basis" | "replay", batch: boolean, z: boolean, position: 0 | 1): Inputs => ({
  selection: RELAY_SEL,
  args: () => [["z", pairValue(Z(z))], ["r", pairValue(R_ARG)]],
  answers: digits.flatMap((d, k) => (d === 1 ? [RELAY_LABELS[k]!] : [])),
  candidates: digits.flatMap((d, k) => (d === 2 ? [RELAY_LABELS[k]!] : [])),
  level, batch, clock: 0n,
  table: () => [
    quiet({ name: "A", source: "53", revision: "11", boundary: "01", choice: "07" }),
    quiet({ name: "B", source: "53", revision: "11", boundary: "02", choice: "07" }),
    quiet({ name: "C", source: "53", revision: "11", boundary: "03", cutoffs: [[1, -1n, false]], choice: "07" }),
  ],
  assignments: [["s", [0, [1, 0]]]], restrictions: [[[1], 0, [[position, 2]]]],
});

describe("§9 Relay: arguments, the restriction of a demanded call and idle calls", () => {
  test("Relay's pin by hand", () => assert.equal(sha(RELAY), RELAY_PIN));
  test("the three published rows; the restriction names the chosen parent though Filter makes no request", () => {
    const idle = produce(relayInputs([1, 2, 0, 0], "basis", false, false, 0));
    checkItem(idle.r, ...RELAY_ROWS.idle);
    checkItem(produce(relayInputs([1, 2, 0, 0], "replay", true, true, 1)).r, ...RELAY_ROWS.idle);
    for (const [position, row] of [[0, RELAY_ROWS.run0], [1, RELAY_ROWS.run1]] as const) {
      const o = relayInputs([2, 1, 2, 1], "basis", false, false, position);
      const p = produce(o);
      const b = checkItem(p.r, row[0], row[1]);
      againstRunner(o, p);
      const spec = inspectedSpec(b);
      // Parameter 1 only, both root components, K's publication at [0], the restriction at [1].
      assert.deepEqual(spec.args.map(([i]) => Number(i)), [1]);
      assert.deepEqual(spec.slots.map((cs) => cs.map(([n]) => n)), [["A", "B"]]);
      assert.deepEqual(spec.publications.map(([path, ref]) => [path.map(Number), ref]), [[[0], K_FILTER_REF]]);
      assert.equal(basisRestrictions(b), 1);
      assert.equal(basisRequests(b), 0);
    }
  });
  test("the whole grid at Basis and Replay: 240 refusals, 800 successes, 95 distinct, the published concatenation", () => {
    // By hand: 65 assignments with at least one answer; 15 designate a call output without a call answer.
    const assignments: number[][] = [];
    for (let n = 0; n < 81; n += 1) {
      const d = [Math.floor(n / 27) % 3, Math.floor(n / 9) % 3, Math.floor(n / 3) % 3, n % 3];
      if (d.includes(1)) assignments.push(d);
    }
    const refuses = (d: readonly number[]) => [2, 3].some((k) => d[k] === 2) && ![2, 3].some((k) => d[k] === 1);
    const runsCall = (d: readonly number[]) => [2, 3].some((k) => d[k] === 1);
    const h = createHash("sha256");
    let octets = 0;
    let refusals = 0;
    let successes = 0;
    const distinct = new Set<string>();
    const perAssignment = new Map<string, Set<string>>();
    for (const d of assignments) for (const level of ["basis", "replay"] as const) for (const batch of [false, true]) {
      for (const z of [false, true]) for (const position of [0, 1] as const) {
        const p = produce(relayInputs(d, level, batch, z, position));
        if (refuses(d)) {
          assert.equal(site(p.r.outcome as never), "invalid-binding []");
          assert.equal(p.r.basis, null);
          refusals += 1;
          continue;
        }
        const bytes = basisBytes(runOkBasis(p));
        // The restriction travels exactly when the call runs.
        assert.equal(basisRestrictions(p.r.basis!), runsCall(d) ? 1 : 0);
        h.update(bytes);
        octets += bytes.length;
        successes += 1;
        distinct.add(hex(bytes));
        const k = d.join("");
        perAssignment.set(k, (perAssignment.get(k) ?? new Set()).add(hex(bytes)));
      }
    }
    assert.deepEqual([refusals, successes, distinct.size, octets, h.digest("hex")], [240, ...RELAY_ROWS.grid]);
    // Five valid assignments leave the call idle with one Basis each; the other 45 give two.
    const counts = [...perAssignment.entries()].map(([k, s]) => [runsCall(k.split("").map(Number)), s.size] as const);
    assert.deepEqual([counts.filter(([r, n]) => !r && n === 1).length, counts.filter(([r, n]) => r && n === 2).length, counts.length], [5, 45, 50]);
  });
});

// ---------------------------------------------------------------------------------------------
// Window

const WINDOW_ROWS = {
  both: [6, 2336, "c5a37b72b67ff1a62cb57adeba717f6efadd4fd3237e6bab2663675c48776ca6"],
  limited: [6, 1983, "7e9b29d1fbd98e56756f81d29c45da1cd4d8c8148658a5ef2ced6f827d3ef357"],
  original: [4, 1566, "4a27c2b73b3ad4319705f4664a16d28ff5e6e2cc14f70bf8ea02c79368f012c1"],
} as const;
const windowInputs = (answers: readonly string[], restrictions: readonly Restriction[]): Inputs => ({
  selection: () => selectionOf(WINDOW, [PARENT, COMPARE]), args: WINDOW_ARGS, answers, level: "replay",
  table: () => fiveTable(five(), []), assignments: WINDOW_BIND, restrictions,
});

describe("§9 Window: three items with the restrictions in both orders", () => {
  const selections = { both: ["original", "limited"], limited: ["limited"], original: ["original"] } as const;
  test("each selection with the restrictions as given and reversed: the published entries, octets and digest", () => {
    for (const k of ["both", "limited", "original"] as const) {
      for (const rs of [RESTRICT, RESTRICT.slice().reverse()]) {
        const o = windowInputs(selections[k], rs);
        const p = produce(o);
        const [entries, octets, digest] = WINDOW_ROWS[k];
        const b = checkItem(p.r, octets, digest);
        againstRunner(o, p);
        assert.equal(basisRequests(b), entries);
        // With the call running all three restrictions travel, the unchanged M at position 1 of catalog included.
        assert.equal(basisRestrictions(b), k === "original" ? 0 : 3);
        const names = Array.from({ length: entries }, (_, i) => basisRequest(b, i).name);
        assert.deepEqual(names, k === "original" ? ["A", "A", "M", "M"] : ["A", "A", "D", "D", "M", "M"]);
      }
    }
  });
  test("the three uses of D's hit at n reach table position 3 through two derivations of D", () => {
    const p = produce(windowInputs(selections.both, RESTRICT));
    const run = runOf(p.r);
    const e = linkEntry(p.r.links!, 3);
    const shared = (() => {
      try {
        return runShared(run);
      } catch {
        return null;
      }
    })();
    const paths = shared === null
      ? (entriesUses(run, e))
      : sharedUses(shared, e).map((u) => `${runInstance(run, runStepInstance(run, u.step)).path.join("/")}/${runStepInstruction(run, u.step)}`);
    assert.deepEqual(paths.slice().sort(), ["2/0/2", "2/1/0", "2/1/2"]);
    const q = basisRequest(p.r.basis!, 3);
    assert.equal(q.name, "D");
    // D answers with a miss at b (position 2) and a hit at n (position 3).
    const rows = (i: number) => {
      const r = basisRequest(p.r.basis!, i).response;
      assert.ok(r.form === "rows");
      return r.rows;
    };
    assert.notEqual(hex(encodeValuePair(rows(2)).bytes), hex(encodeValuePair(rows(3)).bytes));
  });
  test("the impossible grandchild position fails binding under both selections, even with original alone: no Basis", () => {
    const changed: Restriction[] = [RESTRICT[0]!, RESTRICT[1]!, [[2, 1], 1, [[1, 4]]]];
    for (const answers of [selections.both, selections.original]) {
      const p = produce(windowInputs(answers, changed));
      assert.equal(site(p.r.outcome as never), `invalid-binding [["instructions",2],["instructions",1],["slots",1]]`);
      assert.deepEqual([p.r.basis, p.r.links, p.meter.bases], [null, null, 0]);
    }
  });
});

import { runEntry } from "../src/program.ts";
import { encodeValuePair } from "../src/value.ts";
import type { ProgramRun } from "../src/program.ts";
function entriesUses(run: ProgramRun, e: number): string[] {
  return runEntry(run, e).uses.map(([t]) => `${runInstance(run, runStepInstance(run, t)).path.join("/")}/${runStepInstruction(run, t)}`);
}

// ---------------------------------------------------------------------------------------------
// §10 Pair

const PAIR_ROWS: readonly (readonly [bind: "CD" | "CC", c: 0 | 1 | 2, d: 0 | 1 | 2, octets: number, digest: string])[] = [
  ["CD", 1, 1, 640, "9eeeec59e1838895677de94cbf2e15f6574b812c0d8fee5dc092a2251bdfd367"],
  ["CD", 2, 1, 761, "a69e0fb5541a88e754b778c55b42de5a3e5982794affeb1add65ad8bfca033af"],
  ["CD", 2, 2, 882, "4a94865b9bd9531f0954c80432affff3e1178295b1de8a1023c736aeaa3bf8d1"],
  ["CC", 1, 0, 447, "7713a2e4fee9085c48930535d8c6441b5747150981ba80d8c7977bf729a5f4ea"],
  ["CC", 2, 0, 568, "701c0a06b07042dc72b559b9d57c14d00e16f3811a2eab83c8251b6dccb8b8b7"],
];
const pairInputs = (k: PairCase, decide?: (d: Decision) => boolean): Inputs => {
  const a = arm();
  return {
    selection: () => directSelection(PAIR, [SCAN, ECHO16]), args: () => [["keys", KEYS()]], answers: k.sel.map((i) => LABELS[i]!),
    level: k.level as "basis" | "replay",
    table: (log) => [ctxColumn("C", k.c, catalogStore("C", k.c), log as never, a), ctxColumn("D", k.d, catalogStore("D", k.d), log as never, a)],
    assignments: [["a", [0]], ["b", [k.bind === "CD" ? 1 : 0]]],
    ...(decide === undefined ? {} : { decide: decider(a, (d) => !decide(d)).decide }),
  };
};

describe("§10 Pair: did both calls need an answer?", () => {
  test("the five published rows with both outputs; both root slots travel; keys at 0 only; one entry for C used twice", () => {
    for (const [bind, c, d, octets, digest] of PAIR_ROWS) {
      const o = pairInputs({ level: "basis", bind, sel: [0, 1], c, d });
      const p = produce(o);
      const b = checkItem(p.r, octets, digest);
      againstRunner(o, p);
      const spec = inspectedSpec(b);
      assert.deepEqual(spec.args.map(([i]) => Number(i)), [0]);
      assert.deepEqual(spec.slots.map((cs) => cs.map(([n]) => n)), [["C"], [bind === "CD" ? "D" : "C"]]);
      assert.equal(basisRequests(b), bind === "CD" ? 2 : 1);
    }
  });
  test("the enumeration at Basis and Replay: 24 refuse at 0/0, 16 at 1/0, 68 successes with 76 entries for 88 reads, the published concatenation", () => {
    const h = createHash("sha256");
    let octets = 0;
    const distinct = new Set<string>();
    let at00 = 0;
    let at10 = 0;
    let one = 0;
    let two = 0;
    let entries = 0;
    let reads = 0;
    for (const k of cases()) {
      if (k.level !== "basis" && k.level !== "replay") continue;
      const p = produce(pairInputs(k));
      if (!p.r.outcome.ok) {
        const s = site(p.r.outcome as never);
        if (s === `incomplete [["instructions",0],["instructions",0]]`) at00 += 1;
        else if (s === `incomplete [["instructions",1],["instructions",0]]`) at10 += 1;
        else assert.fail(s);
        assert.equal(p.r.basis, null);
        continue;
      }
      const b = p.r.basis!;
      const n = basisRequests(b);
      if (n === 1) one += 1;
      else if (n === 2) two += 1;
      entries += n;
      reads += k.sel.length;
      const bytes = basisBytes(b);
      h.update(bytes);
      octets += bytes.length;
      distinct.add(hex(bytes));
    }
    assert.deepEqual([at00, at10, one, two, entries, reads], [24, 16, 60, 8, 76, 88]);
    assert.deepEqual([distinct.size, octets, h.digest("hex")], [14, 33_970, "e032c653514ae8cad60c542d9745c3a47716db1ce721ff7ecc6b6a3c75c697e1"]);
  });
});

void ar;
void tx;
void clean;

// ---------------------------------------------------------------------------------------------
// Separate variations and argument dependencies, each expected item assembled by the hand encoder

import { basisHex, EMPTY_RECORD, KEEP_TRUE, KEEP_BOTH, P_PIN, R_T } from "./basis-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { decl, I_, OK_FIELD, OK_T, opd, program, X } from "./policy-fixture.ts";

describe("separate variations of one Relay success: publication, trust choice, revision, effective time, slot order", () => {
  const base = (o: { direct?: boolean; choice?: string; revision?: string; clock?: bigint | null; ba?: boolean } = {}): Inputs => {
    const r = relayInputs([2, 1, 2, 1], "basis", false, false, o.ba === true ? 1 : 0);
    const spec = (name: string, boundary: string, cutoffs?: readonly (readonly [number, bigint, boolean])[]) =>
      quiet({ name, source: "53", revision: o.revision ?? "11", boundary, choice: o.choice ?? "07", ...(cutoffs === undefined ? {} : { cutoffs }) });
    return {
      ...r,
      selection: o.direct === true ? () => selectionOf(RELAY, [FILTER]) : RELAY_SEL,
      clock: o.clock === undefined ? 0n : o.clock,
      table: () => [spec("A", "01"), spec("B", "02"), spec("C", "03", [[1, -1n, false]])],
      assignments: [["s", o.ba === true ? [1, 0] : [0, [1, 0]]]],
    };
  };
  test("trust choice and revision leave the Basis fixed; publication, time and slot order change it", () => {
    const first = hex(basisBytes(runOkBasis(produce(base()))));
    assert.equal(sha(first), RELAY_ROWS.run0[1]);
    assert.equal(hex(basisBytes(runOkBasis(produce(base({ choice: "08" }))))), first, "trust choice");
    assert.equal(hex(basisBytes(runOkBasis(produce(base({ revision: "12" }))))), first, "revision");
    for (const o of [{ direct: true }, { clock: null }, { clock: 1n }, { ba: true }] as const) {
      assert.notEqual(hex(basisBytes(runOkBasis(produce(base(o))))), first, JSON.stringify(o, (_, v) => (typeof v === "bigint" ? `${v}` : v)));
    }
    // The slot order (B, A), still through A now at position 1: the hand encoder's item.
    const ba = inspectedSpec(runOkBasis(produce(base({ ba: true }))));
    assert.deepEqual(ba.slots.map((cs) => cs.map(([n]) => n)), [["B", "A"]]);
    const big = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? Number(v) : v));
    assert.equal(big(ba.restrictions), big([[[1], 0, [[1, "C", "03", [[1, -1, false]]]]]]));
  });
});

describe("argument dependencies: a direct relation, two equal relations, a value an ignoring child receives, a value used only in collect", () => {
  const OKP = (rows: string[]) => ar(OK_T, ar(...rows.map((b) => ar(b))));
  test("two equal relations with only one demanded: only that ordinal travels", () => {
    const TWIN = clean(program({
      params: [decl.param("r", "relation", OK_T), decl.param("s", "relation", OK_T)],
      instructions: [decl.ins("f", I_.where(opd("s"), OK_FIELD))],
      outputs: [decl.out("keep", OK_T, opd("f", "rows"))],
    }));
    const both = OKP(["f4", "f5"]);
    const p = produce({
      selection: () => selectionOf(TWIN, []), args: () => [["r", pairValue(both)], ["s", pairValue(both)]], answers: ["keep"], table: () => [],
    });
    const want = basisHex({
      pin: sha(TWIN), publications: [], at: null, args: [[1, both]], slots: [], restrictions: [], requests: [], outputs: KEEP_TRUE, candidates: EMPTY_RECORD,
    });
    checkItem(p.r, unhex(want).length, sha(want));
    assert.equal(R_T, OK_T);
  });
  test("a direct relation parameter selected as an output travels; P's own item at Basis", () => {
    const DIRECT = clean(program({ params: [decl.param("r", "relation", OK_T)], outputs: [decl.out("keep", OK_T, opd("r"))] }));
    const both = OKP(["f4", "f5"]);
    const p = produce({ selection: () => selectionOf(DIRECT, []), args: () => [["r", pairValue(both)]], answers: ["keep"], table: () => [] });
    const want = basisHex({ pin: sha(DIRECT), publications: [], at: null, args: [[0, both]], slots: [], restrictions: [], requests: [],
      outputs: KEEP_BOTH, candidates: EMPTY_RECORD });
    checkItem(p.r, unhex(want).length, sha(want));
    assert.equal(sha(DIRECT), "de327d8f8290231eea2d7e6fa87205d2af580f420c783423cb66738e07715183");
    assert.equal(P_PIN.length, 64);
  });
  test("a value argument the child ignores still travels; an unused value parameter does not", () => {
    const CHILD = clean(program({
      params: [decl.param("r", "relation", OK_T), decl.param("g", "value", "00")],
      instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD))],
      outputs: [decl.out("keep", OK_T, opd("f", "rows"))],
    }));
    const PARENT_V = clean(program({
      params: [decl.param("r", "relation", OK_T), decl.param("v", "value", "00"), decl.param("w", "value", "00")],
      imports: [imp("p", sha(CHILD), iface([decl.param("r", "relation", OK_T), decl.param("g", "value", "00")], [], [port("keep", OK_T)]))],
      instructions: [decl.ins("c", call("p", [arg("r", "relation", opd("r")), arg("g", "value", X.param("v"))], [], ["keep"]))],
      outputs: [decl.out("keep", OK_T, opd("c", "keep"))],
    }));
    const both = OKP(["f4", "f5"]);
    const p = produce({
      selection: () => selectionOf(PARENT_V, [CHILD]),
      args: () => [["r", pairValue(both)], ["v", pairValue("8200f4")], ["w", pairValue("8200f5")]], answers: ["keep"], table: () => [],
    });
    const want = basisHex({ pin: sha(PARENT_V), publications: [], at: null, args: [[0, both], [1, "8200f4"]], slots: [], restrictions: [], requests: [],
      outputs: KEEP_TRUE, candidates: EMPTY_RECORD });
    checkItem(p.r, unhex(want).length, sha(want));
  });
  test("a value parameter used only in a collect reducer travels, even over zero input rows", () => {
    const K_T = ar("0d", ar("0e", ar(ar(tx("key"), "00"))));
    const COLLECT = clean(program({
      params: [decl.param("k", "relation", K_T), decl.param("a", "relation", ar("0d", ar("0e", ar(ar(tx("n"), "01"))))), decl.param("v", "value", "01")],
      instructions: [decl.ins("s", ar(tx("summarize"), opd("k"), opd("a"), X.literal("00", "f5"), ar(ar(tx("vals"), ar(tx("collect"), X.param("v"))))))],
      outputs: [decl.out("out", ar("0d", ar("0e", ar(ar(tx("key"), "00"), ar(tx("vals"), ar("0d", "01"))))), opd("s", "rows"))],
    }));
    const kOne = ar(K_T, ar(ar("f5")));
    for (const rows of [[], [6]] as const) {
      const p = produce({
        selection: () => selectionOf(COLLECT, []),
        args: () => [["k", pairValue(kOne)], ["a", pairValue(aPair(rows))], ["v", pairValue(numberPair(2))]], answers: ["out"], table: () => [],
      });
      const b = checkItem(p.r, null, null);
      assert.deepEqual(inspectedSpec(b).args.map(([i]) => Number(i)), [0, 1, 2], `${rows.length} rows`);
    }
  });
});
