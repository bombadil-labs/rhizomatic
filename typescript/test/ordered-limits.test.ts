import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import type { ProgramGraph, RunProgramResult } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { checkSummary, runSummary, type ParameterDeclaration, type SummaryRun, type Value } from "../src/value.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import {
  argsOf, bs, clean, decl, fld, FIRST, itemsOf, K, KEY_T, L, O_TERMS, OFFER_ROW, OFFERS, offersHex, opd, orderOf, PARAMS, PREFER, preferInputs,
  program, requestsHex, sha, summarize, tx, ar, X, type PreferRun,
} from "./prefer-fixture.ts";
import { fits, stops } from "./helpers/programs.ts";
import { bool, list, num, record, set } from "./helpers/types.ts";
import { make } from "./helpers/values.ts";

let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(PREFER, []));
const run = (o: PreferRun, limits: Partial<ProgramLimits>, g = GRAPH(), args = argsOf(o), sel = ["choice"]): RunProgramResult =>
  runContextWith(g, args, sel, null, [], [], [], () => true, lowered({ ...PROGRAM_LIMITS, ...limits }));
const basisOf = (o: PreferRun) => itemsOf(retain(preferInputs(o))).basis;
const FINAL: PreferRun = { requests: ["t"], mask: 7, pref: "K" };

describe("Prefer at t, mask 7, K: exact fits and one below on both paths", () => {
  test("run path: 2 instructions, 5 operand rows, 69 occurrences, 47 result nodes; one below each stops", () => {
    fits(run(FINAL, { operandRows: 5, occurrences: 69, resultNodes: 47 }));
    stops(() => run(FINAL, { operandRows: 4 }));
    stops(() => run(FINAL, { occurrences: 68 }));
    stops(() => run(FINAL, { resultNodes: 46 }));
    // Mask 1: 29 occurrences; the singleton runs every term and compares nothing.
    fits(run({ ...FINAL, mask: 1 }, { occurrences: 29 }));
    stops(() => run({ ...FINAL, mask: 1 }, { occurrences: 28 }));
  });
  test("calculation: the same figures from the Basis alone", () => {
    const inputs = inputsOf(basisOf(FINAL), GRAPH());
    const base = { operandRows: 5, occurrences: 69, resultNodes: 47 };
    assert.ok(calculateLowered(inputs, base).ok);
    for (const k of Object.keys(base) as (keyof typeof base)[]) stops(() => calculateLowered(inputs, { ...base, [k]: base[k] - 1 }));
    assert.ok(calculateLowered(inputsOf(basisOf({ ...FINAL, mask: 1 }), GRAPH()), { occurrences: 29 }).ok);
    stops(() => calculateLowered(inputsOf(basisOf({ ...FINAL, mask: 1 }), GRAPH()), { occurrences: 28 }));
  });
});

const PICK_T = ar("0d", ar("0e", ar(ar(tx("key"), KEY_T), ar(tx("winner"), ar("0b", OFFER_ROW)))));
const PICK = clean(program({
  params: PARAMS, instructions: [decl.ins("board", summarize(opd("requests"), opd("offers"), fld("key"), [["winner", FIRST(orderOf(...O_TERMS))]]))],
  outputs: [decl.out("board", PICK_T, opd("board", "rows"))],
}));
const pick = (who: string) => call("pick", [arg("requests", "relation", opd("requests")), arg("offers", "relation", opd("offers")),
  arg("preferred", "value", X.literal("07", bs(who)))], [], ["board"]);
const TWICE = clean(program({
  params: PARAMS.slice(0, 2), imports: [imp("pick", sha(PICK), iface(PARAMS, [], [port("board", PICK_T)]))],
  instructions: [decl.ins("a", pick(K)), decl.ins("b", pick(L))],
  outputs: [decl.out("ka", PICK_T, opd("a", "board")), decl.out("lb", PICK_T, opd("b", "board"))],
}));
describe("a shared allowance crossed in the second child", () => {
  const args = () => [["requests", value(requestsHex(["t"]))], ["offers", value(offersHex(OFFERS))]] as [string, Value][];
  const TG = () => graphOf(TWICE, [PICK]);
  test("occurrences 50 and result nodes 56 fit; one below stops in the second call on both paths", () => {
    fits(run(FINAL, { occurrences: 50, resultNodes: 56 }, TG(), args(), ["ka", "lb"]));
    stops(() => run(FINAL, { occurrences: 49 }, TG(), args(), ["ka", "lb"]));
    stops(() => run(FINAL, { resultNodes: 55 }, TG(), args(), ["ka", "lb"]));
    const p = retain({ selection: () => selectionOf(TWICE, [PICK]), args, answers: ["ka", "lb"], table: () => [] });
    const inputs = inputsOf(itemsOf(p).basis, TG());
    assert.ok(calculateLowered(inputs, { occurrences: 50, resultNodes: 56 }).ok);
    stops(() => calculateLowered(inputs, { occurrences: 49 }));
    stops(() => calculateLowered(inputs, { resultNodes: 55 }));
  });
});

const N = (n: bigint | number): Target => ({ kind: "number", numerator: BigInt(n), denominator: 1n });
const B = (v: boolean): Target => ({ kind: "bool", value: v });
const ROW = record(["g", num], ["k", num]);
const KB = record(["key", num]);
const DECLS = (extra: ParameterDeclaration[] = []): ParameterDeclaration[] => [["K", "relation", set(KB)], ["A", "relation", set(ROW)], ...extra];
const rows = (n: number, group: (i: number) => number) => make(set(ROW), Array.from({ length: n }, (_, i) => [["g", N(group(i))], ["k", N(i)]]));
const keys = (ks: readonly number[]) => make(set(KB), ks.map((k) => [["key", N(k)]]));
const G: unknown[] = ["field", ["row"], "g"];
const K_: unknown[] = ["field", ["row"], "k"];
function supplied(reducers: unknown[], extra: ParameterDeclaration[], bindings: [string, Value][]): SummaryRun {
  const c = checkSummary(["summarize", ["K"], ["A"], G, reducers], DECLS(extra));
  assert.ok(c.ok);
  const r = runSummary(c.summary, bindings);
  assert.ok(r.ok);
  return r.run;
}
function suppliedStops(reducers: unknown[], extra: ParameterDeclaration[], bindings: [string, Value][]) {
  const c = checkSummary(["summarize", ["K"], ["A"], G, reducers], DECLS(extra));
  assert.ok(c.ok);
  assert.throws(() => runSummary(c.summary, bindings), ExecutionLimit);
}

describe("crossings inside the order", () => {
  test("a comparison crossing during a tie: 1,024 tied List(Bool) terms of 1,022 flags fit, 1,025 cross; a singleton never compares", () => {
    const flags = make(list(bool), Array.from({ length: 1022 }, () => B(true)));
    const extra: ParameterDeclaration[] = [["p", "value", list(bool)]];
    const order = (t: number) => Array.from({ length: t }, () => [["param", "p"], "asc"]);
    const b = (a: Value): [string, Value][] => [["K", keys([0])], ["A", a], ["p", flags]];
    const two = rows(2, () => 0);
    const r = supplied([["f", ["first", order(1024)]]], extra, b(two));
    assert.deepEqual([r.ordering(0, 0), r.orderStorage().comparisons], [[0, 1], 1]);
    suppliedStops([["f", ["first", order(1025)]]], extra, b(two));
    // One row: the same 1,025 terms run, nothing is compared.
    assert.equal(supplied([["f", ["first", order(1025)]]], extra, b(rows(1, () => 0))).orderStorage().comparisons, 0);
  });

  test("comparison work is shared across fields: two firsts of 513 tied terms cross where 512 fit, and one alone fits", () => {
    // Per field one comparison of two rows: t × 1,023 for the tied terms and 3 for the whole row.
    // 2 + 2 × (512 × 1,023 + 3) = 1,047,560 fits; 2 + 2 × (513 × 1,023 + 3) = 1,049,606 crosses.
    const flags = make(list(bool), Array.from({ length: 1022 }, () => B(true)));
    const extra: ParameterDeclaration[] = [["p", "value", list(bool)]];
    const order = (t: number) => Array.from({ length: t }, () => [["param", "p"], "asc"]);
    const b: [string, Value][] = [["K", keys([0])], ["A", rows(2, () => 0)], ["p", flags]];
    supplied([["a", ["first", order(512)]], ["b", ["first", order(512)]]], extra, b);
    suppliedStops([["a", ["first", order(513)]], ["b", ["first", order(513)]]], extra, b);
    supplied([["a", ["first", order(513)]]], extra, b);
  });

  test("an arithmetic crossing in a later term: X(254) + 1 costs 1,024 units; 1,024 rows fit, the 1,025th crosses", () => {
    const X254 = make(num, N(256n ** 253n));
    const extra: ParameterDeclaration[] = [["x", "value", num]];
    const order = [[K_, "asc"], [["add", ["param", "x"], ["literal", make(num, N(1))]], "asc"]];
    const b = (n: number): [string, Value][] => [["K", keys([0])], ["A", rows(n, () => 0)], ["x", X254]];
    const r = supplied([["l", ["list", K_, order]]], extra, b(1024));
    assert.equal(r.ordering(0, 0).length, 1024);
    suppliedStops([["l", ["list", K_, order]]], extra, b(1025));
  });
});

describe("modest growth", () => {
  test("one large group: 4,096 rows, at most g⌈log₂ g⌉ comparisons, one position per row per written order", () => {
    const g = 4096;
    const r = supplied([["l", ["list", K_, [[K_, "desc"]]]], ["f", ["first", [[K_, "desc"]]]]], [], [["K", keys([0])], ["A", rows(g, () => 0)]]);
    const s = r.orderStorage();
    assert.ok(s.comparisons <= 2 * g * 12, String(s.comparisons));
    assert.deepEqual([s.descriptors, s.positions, r.winner(0, 1), r.listProducer(0, 0, 0)], [2, 2 * g, g - 1, g - 1]);
  });
  test("many singleton groups: 2,048 requests each of one row; nothing is compared", () => {
    const n = 2048;
    const r = supplied([["f", ["first", [[K_, "desc"]]]]], [], [["K", keys(Array.from({ length: n }, (_, i) => i))], ["A", rows(n, (i) => i)]]);
    assert.deepEqual([r.orderStorage().comparisons, r.orderStorage().positions], [0, n]);
  });
  test("many empty orders: 64 first([]) fields over one group of 2,048 rows copy and scan nothing; misses retain nothing", () => {
    const g = 2048;
    const reducers = Array.from({ length: 64 }, (_, i) => [`f${String(i).padStart(2, "0")}`, ["first", []]]);
    const r = supplied(reducers, [], [["K", keys([0, 1])], ["A", rows(g, () => 0)]]);
    assert.deepEqual(r.orderStorage(), { descriptors: 128, positions: 0, rowVisits: 0, comparisons: 0 });
    const hit = [0, 1].find((j) => r.request(j) === 0)!;
    assert.deepEqual([r.winner(hit, 0), r.winner(hit, 63), r.winner(1 - hit, 0)], [0, 0, null]);
    assert.deepEqual(r.ordering(1 - hit, 5), []);
    // With the same empty order the list still needs each row once, even beside all 64 winners.
    const mixed = supplied([...reducers, ["items", ["list", K_, []]]], [], [["K", keys([0])], ["A", rows(g, () => 0)]]);
    assert.deepEqual(mixed.orderStorage(), { descriptors: 65, positions: 0, rowVisits: g, comparisons: 0 });
    assert.equal(mixed.listProducer(0, 64, g - 1), g - 1);
  });
});
