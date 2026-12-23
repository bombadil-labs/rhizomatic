import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import type { Limits } from "../src/limits.ts";
import { checkProgram, programInstruction, type ProgramGraph } from "../src/program.ts";
import { runInstruction, runProgramContext, type RunProgramResult } from "../src/internal/program.ts";
import type { Value, ValueType } from "../src/value.ts";
import { calculateLowered, calculated, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { ar, clean, COUNT, decl, FIRST, fld, itemsOf, OFFERS_T, opd, program, sha, summarize, tx, unhex, X } from "./prefer-fixture.ts";
import { argsOf, DISTINCT_T, MEAN_T, numP, PARAMS, q, TALLY, tallyRun, type TallyRun } from "./tally-fixture.ts";
import { rec } from "./hand.ts";
import { fits, stops } from "./helpers/programs.ts";
import { bool, num, record, set } from "./helpers/types.ts";
import { make } from "./helpers/values.ts";

let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(TALLY, []));
const run = (o: TallyRun, limits?: Limits, g = GRAPH(), args = argsOf(o), sel = ["mappings", "sources"]): RunProgramResult =>
  runProgramContext(g, args, sel, null, [], [], [], () => true, limits);
const basisOf = (o: TallyRun) => itemsOf(tallyRun(o)).basis;
const FINAL: TallyRun = { requests: ["t"], mask: 7 };

describe("Tally at t, mask 7, credit 1: defaults pass and lowered limits stop on both paths", () => {
  test("run and calculation pass defaults with exact numericVisits and stop under lowered steps and runNodes", () => {
    const r = run(FINAL);
    fits(r);
    assert.ok(r.ok);
    assert.deepEqual([1, 2].map((k) => {
      const x = runInstruction(r.run, k);
      assert.ok(x.executed && x.summary !== null);
      return x.summary.numericVisits();
    }), [6, 4]);
    stops(() => run(FINAL, { steps: 30 }));
    stops(() => run(FINAL, { runNodes: 30 }));
    stops(() => checkProgram(unhex(TALLY), { steps: 5 }));
    const inputs = inputsOf(basisOf(FINAL), GRAPH());
    assert.ok(calculateLowered(inputs, {}).ok);
    stops(() => calculateLowered(inputs, { steps: 30 }));
    stops(() => calculateLowered(inputs, { runNodes: 30 }));
  });
});

const TALLY_IFACE = iface(PARAMS, [], [port("mappings", MEAN_T), port("sources", MEAN_T), port("eligible", OFFERS_T), port("evidence", DISTINCT_T)]);
const tallyCall = (credit: string) => call("tally", [arg("requests", "relation", opd("requests")), arg("offers", "relation", opd("offers")),
  arg("credit", "value", credit)], [], ["mappings", "sources"]);
const TWICE = clean(program({
  params: PARAMS.slice(0, 2), imports: [imp("tally", sha(TALLY), TALLY_IFACE)],
  instructions: [decl.ins("a", tallyCall(X.literal("01", numP(q(1))))), decl.ins("b", tallyCall(X.literal("01", numP(q(1, 2)))))],
  outputs: [decl.out("am", MEAN_T, opd("a", "mappings")), decl.out("bs", MEAN_T, opd("b", "sources"))],
}));
describe("a later child crossing", () => {
  const args = () => argsOf(FINAL).slice(0, 2);
  const TG = () => graphOf(TWICE, [TALLY]);
  test("defaults pass and lowered steps and runNodes stop on both paths", () => {
    fits(run(FINAL, undefined, TG(), args(), ["am", "bs"]));
    stops(() => run(FINAL, { runNodes: 70 }, TG(), args(), ["am", "bs"]));
    stops(() => run(FINAL, { steps: 80 }, TG(), args(), ["am", "bs"]));
    const p = retain({ selection: () => selectionOf(TWICE, [TALLY]), args, answers: ["am", "bs"], table: () => [] });
    const inputs = inputsOf(itemsOf(p).basis, TG());
    assert.ok(calculateLowered(inputs, {}).ok);
    stops(() => calculateLowered(inputs, { runNodes: 70 }));
  });
});

const N = (n: bigint, d: bigint = 1n): Target => ({ kind: "number", numerator: n, denominator: d });
type R = [bigint, bigint];
const W = (w: number) => 256n ** BigInt(w - 1);
const DENOM = W(256) + 1n;
const F: R = [W(1023), DENOM];
const G: R = [W(252), DENOM];
const negR = ([n, d]: R): R => [-n, d];
const VROW_T = ar("0d", rec(["id", "01"], ["v", "01"]));
const KB_T = ar("0d", rec(["key", "00"]));
const VROW = record(["id", num], ["v", num]);
const KB = make(set(record(["key", bool])), [[["key", { kind: "bool", value: true }]]]);
const vRows = (terms: readonly R[]) => make(set(VROW), terms.map((t, i) => [["id", N(BigInt(i))], ["v", N(...t)]]));
const TRUE_ = X.literal("00", "f5");
const V_ = fld("v");
const ROW_T = (fields: readonly string[]) =>
  ar("0d", rec(...[...fields, "key"].sort().map((f): [string, string] => [f, f === "key" ? "00" : ar("0b", "01")])));
function vProgram(summaries: readonly (readonly [string, string][])[]): string {
  return clean(program({
    params: [decl.param("K", "relation", KB_T), decl.param("A", "relation", VROW_T)],
    instructions: summaries.map((r, i) => decl.ins(`s${i}`, summarize(opd("K"), opd("A"), TRUE_, r))),
    outputs: summaries.map((r, i) => decl.out(`o${i}`, ROW_T(r.map(([n]) => n).sort()), opd(`s${i}`, "rows"))),
  }));
}
const vRun = (h: string, terms: readonly R[], limits?: Limits) => {
  const g = graphOf(h, []);
  const sel = graphOutputs(h);
  return { r: runProgramContext(g, [["K", KB], ["A", vRows(terms)]], sel, null, [], [], [], () => true, limits), g, sel };
};
const graphOutputs = (h: string) => (h.includes(clean(tx("o1"))) ? ["o0", "o1"] : ["o0"]);
const SUM_ = ar(tx("sum"), V_);
const MEAN_ = ar(tx("mean"), V_);
const calcOf = (h: string, terms: readonly R[]) => {
  const p = retain({ selection: () => selectionOf(h, []), args: () => [["K", KB], ["A", vRows(terms)]], answers: graphOutputs(h), table: () => [] });
  return inputsOf(itemsOf(p).basis, graphOf(h, []));
};

describe("arithmetic budget through a program", () => {
  test("[F,G]: passes under defaults and stops under lowered arithmetic", () => {
    const s = vProgram([[["total", SUM_]]]);
    fits(vRun(s, [F, G]).r);
    calculated(calcOf(s, [F, G]), null);
    stops(() => vRun(vProgram([[["avg", MEAN_]]]), [F, G], { arithmetic: 1_048_576 }).r);
    stops(() => vRun(s, [F, G, negR(G)], { arithmetic: 1_048_576 }).r);
  });
});

describe("declared type costs", () => {
  test("a compact program distinguishes the last Option from the empty Set payload at lowered valueNodes 65,536", () => {
    const k = ar("0d", rec(["key", "01"]));
    const pad = ar("0f", ar(...Array<string>(804).fill("00")));
    const a = ar("0d", rec(["g", "01"], ["pad", pad], ["v", "01"]));
    const check = (counts: number, last: string) => {
      const fields: [string, string][] = Array.from({ length: 81 }, (_, i) => ["f" + i, FIRST(ar())]);
      for (let i = 0; i < counts; i++) fields.push(["n" + i, COUNT]);
      fields.push(["last", last]);
      const h = program({
        params: [decl.param("K", "relation", k), decl.param("A", "relation", a)],
        instructions: [decl.ins("idle", summarize(opd("K"), opd("A"), fld("g"), fields))],
        outputs: [decl.out("out", k, opd("K"))],
      });
      return checkProgram(unhex(clean(h)), { valueNodes: 65_536 });
    };
    for (const tag of ["sum", "mean"]) {
      const valid = ar(tx(tag), V_);
      const bad = ar(tx(tag), fld("absent"));
      assert.ok(check(1, valid).ok);
      assert.throws(() => check(2, valid), { name: "ExecutionLimit" });
      assert.equal(refusal(check(2, bad)), `invalid-program [["instructions",0]]`);
      assert.equal(refusal(check(3, ar(tx(tag)))), `invalid-program [["instructions",0]]`);
      for (const term of [valid, bad]) {
        assert.throws(() => check(3, term), { name: "ExecutionLimit" });
      }
    }
  });

  test("each numeric field adds one Option node beyond the reserved node: Tally's result rows cost 10 type nodes", () => {
    const nodes = (t: ValueType): number => t.kind === "option" || t.kind === "set" || t.kind === "list" ? 1 + nodes(t.of)
      : t.kind === "record" ? 1 + t.fields.reduce((n, [, f]) => n + nodes(f), 0) : t.kind === "tuple" ? 1 + t.items.reduce((n, f) => n + nodes(f), 0) : 1;
    const r = checkProgram(unhex(TALLY));
    assert.ok(r.ok);
    for (const k of [1, 2]) assert.equal(nodes(programInstruction(r.plan, k).result), 10);
    const counts = clean(program({ params: PARAMS, instructions: [decl.ins("c", summarize(opd("requests"), opd("offers"), fld("key"),
      [["total", ar(tx("count"))], ["n", ar(tx("count"))], ["avg", ar(tx("count"))]]))], outputs: [decl.out("eligible", OFFERS_T, opd("offers"))] }));
    const rc = checkProgram(unhex(counts));
    assert.ok(rc.ok);
    assert.equal(nodes(programInstruction(rc.plan, 0).result), 8);
  });
});

const G_ROWS = (n: number, group: (i: number) => number) => make(set(record(["g", num], ["v", num])), Array.from({ length: n }, (_, i) =>
  [["g", N(BigInt(group(i)))], ["v", N(BigInt(i))]]));
const GKEYS = (ks: readonly number[]) => make(set(record(["key", num])), ks.map((k) => [["key", N(BigInt(k))]]));
const GROW_P = clean(program({
  params: [decl.param("K", "relation", ar("0d", rec(["key", "01"]))), decl.param("A", "relation", ar("0d", rec(["g", "01"], ["v", "01"])))],
  instructions: [decl.ins("s", summarize(opd("K"), opd("A"), fld("g"), [["n", ar(tx("count"))], ["total", SUM_], ["avg", MEAN_]]))],
  outputs: [decl.out("o", ar("0d", rec(["avg", ar("0b", "01")], ["key", "01"], ["n", "01"], ["total", ar("0b", "01")])), opd("s", "rows"))],
}));
describe("modest growth: numeric row visits", () => {
  const go = (k: Value, a: Value) => {
    const r = runProgramContext(graphOf(GROW_P, []), [["K", k], ["A", a]], ["o"], null, [], [], [], () => true);
    assert.ok(r.ok);
    const s = runInstruction(r.run, 0);
    assert.ok(s.executed && s.summary !== null);
    return s.summary;
  };
  test("one large group of 4,096 rows: exactly s × q = 8,192 visits", () => {
    const s = go(GKEYS([0]), G_ROWS(4096, () => 0));
    assert.equal(s.numericVisits(), 2 * 4096);
  });
  test("2,048 singleton groups requested, 2,048 more unrequested, 512 empty requests: visits only requested rows", () => {
    const k = GKEYS([...Array.from({ length: 2048 }, (_, i) => 2 * i), ...Array.from({ length: 512 }, (_, i) => 10_000 + i)]);
    const s = go(k, G_ROWS(4096, (i) => i));
    assert.equal(s.numericVisits(), 2 * 2048);
    const none = go(GKEYS(Array.from({ length: 512 }, (_, i) => 10_000 + i)), G_ROWS(4096, (i) => i));
    assert.equal(none.numericVisits(), 0);
  });
});
