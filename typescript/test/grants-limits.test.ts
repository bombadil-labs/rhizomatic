// Slice 3.48 (docs/alg2/3-48-program-grants.md), evidence 5: work on the full Permit of §20, on both
// the run path and the calculation of its Basis, with private lowerings; a shared rule allowance
// crossed in a later instance, a comparison crossed while indexing and a predicate crossed after a
// hit; one site on many pairs, one constant key and many misses with counts against hand bounds;
// handles, copies, direct imports and the module load order; and the 4.20 shadow probe extended to
// the item, Basis and request meters.
//
// Hand figures (the brief's work table, derived again here). The read has one key row (n) in two
// components: 2 uses. The correction visits b and then n, each in M and A: 4 uses. Six uses, two
// steps, slot positions 2 + 3 × 2 = 8. Embedded key octets: the body key pair {ref Ref} is 45 octets
// (a 9-octet record type, the 35-octet payload and the pair head); the incoming key pair
// {role negates, target Ref} is 65 (19 + 45 + 1): 2 × 45 + 4 × 65 = 350. Operand rows: the read's one
// key, then D 1, roles 1, grants 5 and headers 1: 9. Rule steps: test 0 is E 2 (field, row), F 2 per
// grant (10), the predicate 13 when the targets agree (rows 1, 2 and 3) and 8 when they differ (row
// 4, and short-circuits), and its outer leaf 1: 60. Test 1 is E 2, F 3 on one Header row, the
// predicate 6, and the outer and with its literal 2: 13. In all 73.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { ProgramWork, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { RULE_LIMITS, bindProgramRule, bindRule, RuleWork, ruleOperands, type Value } from "../src/value.ts";
import { VerifyWork } from "../src/reproduce.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { labOf, tableOf } from "./handoff-fixture.ts";
import { CalculationWork, calculationExists, calculationPair } from "../src/calculation.ts";
import { selectionOf } from "./root-fixture.ts";
import { retain, valueOf } from "./retain-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { checkProgram, programInstruction } from "../src/program.ts";
import { HEADER_T as HEADER_T_HEX } from "./hand.ts";
import {
  argHexes, ar, bs, claimOfItems, EXISTS, G_T, GRANT_EXISTS, grantsHex, JUDGE, TWICE, I_T, itemsOf, K, keyHex, n, PARAM_NAMES, PERMIT, permitInputs, R_T,
  refsHex, ROLES_HEX, b, tx, unhex, verifyOn, type Items6,
} from "./grants-fixture.ts";

interface Limited {
  program?: Partial<ProgramLimits>;
  sequence?: Partial<Omit<SequenceLimits, "joint">>;
  rule?: Partial<typeof RULE_LIMITS>;
}
const PERMIT_GRAPH = (() => {
  let g: ProgramGraph | undefined;
  return () => (g ??= graphOf(PERMIT, []));
})();
const argsOf = (): [string, Value][] => PARAM_NAMES.map((nm, i) => [nm, valueOf(argHexes()[i]!)]);
function run(o: Limited, meter = new ProgramWork(), graph: ProgramGraph = PERMIT_GRAPH(), args = argsOf(), selection = ["keep"]): RunProgramResult {
  return runContextWith(graph, args, selection, null, tableOf(labOf("withdraw"), [], { order: ["M", "A"] }), [["u", [0, 1]]], [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...o.program }), { ...DEFAULT_SEQUENCE_LIMITS, ...o.sequence, joint: { ...LIMITS } } as SequenceLimits,
    { ...RULE_LIMITS, ...o.rule });
}
const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r)}`);
const stops = (f: () => unknown) => assert.throws(f, ExecutionLimit);

let FULL: Items6 | undefined;
const full = () => (FULL ??= itemsOf(retain(permitInputs())));

describe("full Permit: fit at the hand totals and cross by one", () => {
  test("run path: two steps, eight slot positions, six uses, nine operand rows, 73 rule steps", () => {
    fits(run({ sequence: { steps: 2, widths: 8, uses: 6 }, program: { operandRows: 9 }, rule: { steps: 73 } }));
    stops(() => run({ sequence: { steps: 1 } }));
    stops(() => run({ sequence: { widths: 7 } }));
    stops(() => run({ sequence: { uses: 5 } }));
    stops(() => run({ program: { operandRows: 8 } }));
    stops(() => run({ rule: { steps: 72 } }));
  });

  test("repeated operands are charged at each appearance: or(g, g) needs 14 operand rows; 13 stops", () => {
    // The read's key 1, D 1, roles 1, grants 5 twice, headers 1.
    const twice = graphOf(permitTwice(), []);
    fits(run({ program: { operandRows: 14 } }, new ProgramWork(), twice));
    stops(() => run({ program: { operandRows: 13 } }, new ProgramWork(), twice));
  });

  test("program work counts each executed rule step once: 73 occurrences fit, 72 stop", () => {
    fits(run({ program: { occurrences: 73 } }));
    stops(() => run({ program: { occurrences: 72 } }));
  });

  test("a lookup in a one-row index costs one whole-key comparison and no build: components 0 stop at the lookup", () => {
    const only = ar(tx("correct"), opd("D"), tx("u"), opd("roles"), tx("u"), tx("u"),
      ar(ar(ar(X.bin("and", X.literal("00", "f4"), HEADER_ONLY), tx("dispute"))), tx("ignore")));
    const t1 = graphOf(programWith(only), []);
    const m = new ProgramWork();
    fits(run({}, m, t1));
    assert.deepEqual([m.demands.correct.rules.keys, m.demands.correct.rules.lookups, m.demands.correct.rules.keyComparisons], [1, 1, 1]);
    const m0 = new ProgramWork();
    stops(() => run({ rule: { components: 0 } }, m0, t1));
    assert.deepEqual([m0.demands.correct.rules.keys, m0.demands.correct.rules.predicateRuns], [1, 0]);
  });

  test("the meters: 9 operand rows; 2 exists visits, 6 F keys, 2 indexes, 3 groups, 2 lookups, 5 predicate runs, 3 hits", () => {
    const m = new ProgramWork();
    fits(run({}, m));
    assert.equal(m.operandRows, 9);
    const r = m.demands.correct.rules;
    // Groups: the grant keys a and n, the one Header key n. Positions: 5 + 1 index rows and 3 hits.
    assert.deepEqual([r.visits, r.keys, r.indexes, r.groups, r.lookups, r.predicateRuns, r.hits, r.positions], [2, 6, 2, 3, 2, 5, 3, 9]);
    // Whole-key comparisons within the 3.37 bounds: build n⌈log₂ n⌉ + n − 1 (5 grants: 19; one Header: 0), lookup ⌈log₂(g + 1)⌉ (2 and 1).
    assert.ok(r.keyComparisons <= 19 + 0 + 2 + 1, `${r.keyComparisons}`);
    // The check counts each A as an operand: keys, D, roles, grants, headers.rows and the three outputs.
    const cm = new ProgramWork();
    assert.ok(checkProgram(unhex(PERMIT), cm).ok);
    assert.equal(cm.operands, 8);
  });

  test("calculation: two reads, eight slot positions, six uses, 350 key octets, nine operand rows, 73 rule steps", () => {
    const inputs = inputsOf(full().basis, PERMIT_GRAPH());
    const base = { reads: 2, widths: 8, uses: 6, keyOctets: 350, operandRows: 9, ruleSteps: 73 };
    assert.ok(calculateLowered(inputs, base).ok);
    for (const k of Object.keys(base) as (keyof typeof base)[]) {
      stops(() => calculateLowered(inputs, { ...base, [k]: base[k] - 1 }));
    }
  });

  test("19 comparison components cover both indexes, both lookups and all predicate comparisons", () => {
    // Sorted keys [a,n,n,n,n] take 1 + (1 + 1) + 2 stable merge comparisons,
    // four adjacent comparisons and one lookup at the midpoint n. Four target tests
    // lead to three membership searches, each finding or excluding K in one comparison.
    // The singleton Header index needs just the lookup and the author comparison.
    fits(run({ rule: { components: 19 } }));
    stops(() => run({ rule: { components: 18 } }));
    const inputs = inputsOf(full().basis, PERMIT_GRAPH());
    assert.ok(calculateLowered(inputs, { ruleComponents: 19 }).ok);
    stops(() => calculateLowered(inputs, { ruleComponents: 18 }));
  });

  test("test 0 alone costs 60 steps and test 1 alone 13; a predicate after the hit at row 2 crosses at 50", () => {
    const only = (tests: string) => ar(tx("correct"), opd("D"), tx("u"), opd("roles"), tx("u"), tx("u"), ar(ar(tests), tx("ignore")));
    const t0 = graphOf(programWith(only(ar(GRANT_EXISTS(), tx("suppress")))), []);
    const t1 = graphOf(programWith(only(ar(X.bin("and", X.literal("00", "f4"), HEADER_ONLY), tx("dispute")))), []);
    fits(run({ rule: { steps: 60 } }, new ProgramWork(), t0));
    stops(() => run({ rule: { steps: 59 } }, new ProgramWork(), t0));
    fits(run({ rule: { steps: 13 } }, new ProgramWork(), t1));
    stops(() => run({ rule: { steps: 12 } }, new ProgramWork(), t1));
    // E 2 + F 10 + row 1 13 + row 2 13 (the first hit) = 38; row 3's predicate would end at 51.
    const m = new ProgramWork();
    stops(() => run({ rule: { steps: 50 } }, m, t0));
    assert.deepEqual([m.demands.correct.rules.predicateRuns, m.demands.correct.rules.hits], [3, 1]);
  });

  test("a comparison crosses while indexing: no predicate runs; a later instance crosses the shared allowance", () => {
    const m = new ProgramWork();
    stops(() => run({ rule: { components: 3 } }, m));
    assert.deepEqual([m.demands.correct.rules.keys, m.demands.correct.rules.predicateRuns, m.demands.correct.rules.indexes], [5, 0, 0]);
    // Two calls of one judge: 60 steps with all grants, then E 2 + F 4 + 13 + 8 + 1 = 28 with grants 1 and 4.
    const graph = graphOf(TWICE, [JUDGE]);
    const args = [["D", refsHex(b)], ["roles", ROLES_HEX], ["all", grantsHex()], ["some", grantsHex([1, 4])], ["wanted", keyHex(K)]] as const;
    const go = (steps: number, meter = new ProgramWork()) => run({ rule: { steps } }, meter, graph, args.map(([nm, h]) => [nm, valueOf(h)]), ["one", "two"]);
    fits(go(88));
    const m2 = new ProgramWork();
    stops(() => go(87, m2));
    // Both indexes exist before the second child runs out of steps at its outer leaf.
    assert.equal(m2.demands.correct.rules.indexes, 2);

    const recipient = {
      ...permitInputs(), selection: () => selectionOf(TWICE, [JUDGE]),
      args: () => args.map(([name, h]) => [name, valueOf(h)] as const), answers: ["one", "two"], candidates: [],
    };
    const x = itemsOf(retain(recipient));
    assert.ok(verifyOn(claimOfItems(x), recipient).r.ok);
    const inputs = inputsOf(x.basis, graph);
    const meter = new CalculationWork();
    stops(() => calculateLowered(inputs, { ruleSteps: 87 }, meter));
    assert.deepEqual([meter.rule.indexes, meter.rule.predicateRuns], [2, 6]);
    const fit = calculateLowered(inputs, { ruleSteps: 88 }, meter);
    assert.ok(fit.ok);
    assert.deepEqual([0, 1].map((c) => {
      const e = calculationExists(fit.calculation, c, 0, 0, 0)!;
      return [calculationPair(fit.calculation, c, 0).disposition, e.group, e.hits];
    }), [["suppress", [1, 2, 3, 4], [2, 3]], ["ignore", [0, 1], []]]);
    assert.deepEqual([meter.rule.indexes, meter.rule.predicateRuns], [4, 12]);
  });
});

/** Permit with test 0 or(g, g): the grants operand twice. */
function permitTwice(): string {
  return programWith(ar(tx("correct"), opd("D"), tx("u"), opd("roles"), tx("u"), tx("u"),
    ar(ar(ar(X.bin("or", GRANT_EXISTS(), GRANT_EXISTS()), tx("suppress")), ar(X.bin("and", X.literal("00", "f4"), HEADER_ONLY), tx("dispute"))), tx("ignore"))));
}

/** Permit's declarations around one correction operation. */
function programWith(fix: string): string {
  return program({
    params: [decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("keys", "relation", I_T),
      decl.param("grants", "relation", G_T), decl.param("wanted", "value", "07"), decl.param("inspect", "value", "07"), decl.param("idle", "value", "00")],
    slots: [decl.slot("u")],
    instructions: [decl.ins("headers", ar(tx("read"), tx("u"), tx("body"), opd("keys"))), decl.ins("fix", fix)],
    outputs: [decl.out("keep", I_T, opd("fix", "survivors"))],
  });
}
const HEADER_ONLY = EXISTS(opd("headers", "rows"), X.field(X.row, "source"), X.field(X.field(X.row, "key"), "ref"),
  X.bin("eq", X.field(X.field(X.field(X.row, "g"), "value"), "author"), X.param("inspect")));

// ---------------------------------------------------------------------------------------------
// One site on many pairs, a constant key and many misses: §19's five pairs as a program

import { lab as rowsLab, REF, G_ROWS } from "./rows-fixture.ts";
import { runProgramSlots } from "../src/program.ts";
import { makeValue, ValueWork, type ValueInput, type ValueType } from "../src/value.ts";

const T_SET = (of: ValueType): ValueType => ({ kind: "set", of });
const make = (type: ValueType, input: unknown): Value => {
  const r = makeValue(type, input as ValueInput, new ValueWork());
  assert.ok(r.ok);
  return r.value;
};
const { f, a: ra } = REF as Record<"f" | "a" | "b" | "c" | "d", string>;
/** §19's seven grants. */
const G19 = make(T_SET({ kind: "record", fields: [["ref", { kind: "ref" }], ["sourceSigners", T_SET({ kind: "key" })], ["target", { kind: "ref" }]] }),
  G_ROWS.map(([r, ks, t]) => [["ref", { kind: "ref", address: unhex(r) }], ["sourceSigners", ks.map((k) => ({ kind: "key", key: unhex(k) }))], ["target", { kind: "ref", address: unhex(t) }]]));
const many = (E: string) => {
  const h = program({
    params: [decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("grants", "relation", G_T)],
    slots: [decl.slot("S"), decl.slot("H"), decl.slot("P")],
    instructions: [decl.ins("fix", ar(tx("correct"), opd("D"), tx("S"), opd("roles"), tx("H"), tx("P"),
      ar(ar(ar(EXISTS(opd("grants"), E, X.field(X.row, "ref"), X.literal("00", "f5")), tx("dispute"))), tx("dispute"))))],
    outputs: [decl.out("survivors", I_T, opd("fix", "survivors"))],
  });
  const x = rowsLab();
  const m = new ProgramWork();
  const roles = make(T_SET({ kind: "record", fields: [["role", { kind: "text" }]] }), ["quotes", "uses"].map((v) => [["role", { kind: "text", value: v }]]));
  const r = runProgramSlots(graphOf(h, []), [["D", make(T_SET({ kind: "record", fields: [["ref", { kind: "ref" }]] }), [[["ref", { kind: "ref", address: unhex(f) }]]])],
    ["roles", roles], ["grants", G19]], ["survivors"], null, x.columns, [["S", x.S], ["H", x.H], ["P", x.P]], m);
  fits(r);
  return m.demands.correct.rules;
};

describe("one site, many pairs; a constant key; many misses", () => {
  test("five pairs share one index: 7 F keys, 5 lookups; comparisons within the hand bound", () => {
    // Four distinct Ref keys f, b, a, c among seven rows. Build ≤ 7·3 + 6 = 27, lookups ≤ 5·⌈log₂ 5⌉ = 15.
    const r = many(X.field(X.row, "source"));
    assert.deepEqual([r.visits, r.keys, r.indexes, r.lookups], [5, 7, 1, 5]);
    // Sources a, b, c, c, d: groups of 3, 1, 2, 2 and 0 rows: 8 predicate runs, all hits.
    assert.deepEqual([r.predicateRuns, r.hits], [8, 8]);
    assert.ok(r.keyComparisons <= 27 + 15, `${r.keyComparisons}`);
  });
  test("a constant key tests its whole group at every pair; a constant miss runs no predicate", () => {
    // E = Ref(a): group [2, 3, 4] at each of five pairs.
    const hit = many(X.literal("06", bs(ra)));
    assert.deepEqual([hit.lookups, hit.predicateRuns, hit.hits], [5, 15, 15]);
    // E = Ref(n), held by no grant: five misses, no predicate run.
    const miss = many(X.literal("06", bs(n)));
    assert.deepEqual([miss.lookups, miss.predicateRuns, miss.hits, miss.keys, miss.indexes], [5, 0, 0, 7, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// Handles, copies, imports, load order and the shadow probe

describe("handles, copies and boundaries", () => {
  test("a program rule binds only through bindProgramRule: bindRule refuses; wrong relations refuse; forged handles throw", () => {
    const r = checkProgram(unhex(PERMIT));
    assert.ok(r.ok);
    const rule = programInstruction(r.plan, 1).correct!.rule;
    assert.equal(ruleOperands(rule), 2);
    // The rule declares every value parameter of the program: wanted, inspect and idle.
    const values: [string, Value][] = [["idle", valueOf(ar("00", "f4"))], ["inspect", valueOf(keyHex(K))], ["wanted", valueOf(keyHex(K))]];
    assert.deepEqual(bindRule(rule, values), { ok: false, reason: "invalid-binding" });
    const grants = valueOf(grantsHex());
    const header = valueOf(ar(ar("0d", ar("0e", ar())), ar()));
    const headers = valueOf(ar(ar("0d", ar("0e", ar(ar(tx("key"), ar("0e", ar(ar(tx("ref"), "06")))), ar(tx("value"), HEADER_T_HEX)))), ar()));
    assert.equal(bindProgramRule(rule, values, [grants, headers], new RuleWork()).ok, true);
    assert.deepEqual(bindProgramRule(rule, values, [grants], new RuleWork()), { ok: false, reason: "invalid-binding" });
    assert.deepEqual(bindProgramRule(rule, values, [grants, grants], new RuleWork()), { ok: false, reason: "invalid-binding" });
    assert.deepEqual(bindProgramRule(rule, values, [grants, header], new RuleWork()), { ok: false, reason: "invalid-binding" });
    assert.throws(() => bindProgramRule(rule, values, [grants, {} as Value], new RuleWork()), TypeError);
    assert.throws(() => bindProgramRule({} as never, values, [], new RuleWork()), TypeError);
    assert.throws(() => bindProgramRule(rule, values, [], {} as never), TypeError);
  });

  test("each changed source module loaded first keeps the program, calculation and value boundaries", () => {
    for (const first of ["value", "internal/program", "internal/calculation", "program", "calculation"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { checkProgram, runExistsOperand } = await load("program");
        const { calculationExists, calculationExistsRow } = await load("calculation");
        const { bindProgramRule, ruleOperand } = await load("value");
        for (const f of [runExistsOperand, calculationExists, calculationExistsRow, ruleOperand]) assert.throws(() => f({}, 0, 0, 0, 0), TypeError);
        assert.throws(() => bindProgramRule({}, [], [], undefined), TypeError);
        const bytes = Uint8Array.from(Buffer.from(${JSON.stringify(PERMIT)}, "hex"));
        assert.equal(checkProgram(bytes).ok, true);
      `], { timeout: 30_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });

  test("a shadowed items, bases or request getter cannot redirect work: each own meter keeps its counts", () => {
    const x = full();
    const plain = new VerifyWork();
    assert.equal(verifyWith(x, plain), true);
    const emitted = plain.request.emitted;
    for (const part of ["items", "bases", "request"] as const) {
      class Shadow extends VerifyWork {
        override get items() { return part === "items" ? new (Object.getPrototypeOf(plain.items).constructor)() : super.items; }
        override get bases() { return part === "bases" ? new (Object.getPrototypeOf(plain.bases).constructor)() : super.bases; }
        override get request() { return part === "request" ? new (Object.getPrototypeOf(plain.request).constructor)() : super.request; }
      }
      const meter = new Shadow();
      assert.equal(verifyWith(x, meter), true, part);
      const own = (name: "items" | "bases" | "request") => Object.getOwnPropertyDescriptor(VerifyWork.prototype, name)!.get!.call(meter);
      assert.deepEqual([own("items").equalities, own("bases").equalities, own("request").emitted], [2, 1, emitted], part);
    }
  });

  test("shadowed nested meter getters cannot redirect work: two item equalities, one Basis equality, the q octets on their own meters", () => {
    const x = full();
    const plain = new VerifyWork();
    assert.equal(verifyOn(claimOfItems(x), permitInputs(), undefined, undefined).r.ok, true);
    const baseline = verifyWith(x, plain);
    assert.equal(baseline, true);
    const emitted = plain.request.emitted;
    assert.ok(emitted > 0);
    assert.deepEqual([plain.items.equalities, plain.bases.equalities], [2, 1]);
    for (const [part, key] of [["items", "equalityOctets"], ["bases", "equalityOctets"], ["request", "emitted"]] as const) {
      const meter = new VerifyWork();
      Object.defineProperty(meter[part], key, { get() { throw new Error("read a shadowed " + key); } });
      assert.equal(verifyWith(x, meter), true, `${part}.${key}`);
      const own = (name: "items" | "bases" | "request") => Object.getOwnPropertyDescriptor(VerifyWork.prototype, name)!.get!.call(meter);
      assert.deepEqual([own("items").equalities, own("bases").equalities], [2, 1]);
      if (part !== "request") assert.equal(own("request").emitted, emitted);
    }
  });
});

import { transport, verifyClaim } from "./reproduce-fixture.ts";
function verifyWith(x: Items6, meter: VerifyWork): boolean {
  const lab = labOf("withdraw");
  const claim = claimOfItems(x);
  const t = transport([lab.M, lab.A], ["M", "A"], claim.evaluation);
  return verifyClaim(claim, permitInputs(), { rosters: t.rosters, bodies: t.bodies, held: t.held, meter }).r.ok;
}
