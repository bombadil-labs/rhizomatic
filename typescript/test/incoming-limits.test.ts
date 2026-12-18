// Slice 4.13 (docs/alg2/4-13-incoming.md), "Links and work" and evidence 4: each new allowance is
// fitted and crossed by one under a small private lowering, with every figure derived by hand from
// the claim beside it. Counts persist through negatives and stops; allowances reset per calculation.
//
// True 2020 by hand (Review, act true, roles d and s, one component z):
// - operand rows: |D| + |roles| = 1 + 2 = 3; one step; widths S, H, P = 1 each: 3 slot positions.
// - uses: A, then B (through B → A), then C (through C → B): 3 × |roles| × |S| = 6; seeds reserve 2.
// - key octets: each {role, target} pair is 1 + 19 (type) + 39 (payload) = 59; six uses: 354.
// - rule steps: a pair with one member evaluates test 0's site predicate eq(field(field(row, p), role),
//   literal) (5), test 0 and(param act, site) (3), test 1's site predicate (5) and test 1 (1): 14.
//   Two pairs: 28. Each step also spends a program occurrence; the program has no other expression.
// - comparison components: one Text comparison per site run: 2 sites × 2 pairs = 4.
// - pairs 2; members 1 per group; reached Set of 3 Refs: 4 + 2 × 3 = 10 nodes.
// - outputs: survivors 4 + 2 × 1 = 6, causes 8 + 4 × 3 + 1 = 21, decisions 7 + 5 × 2 = 17 nodes.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { calculateBasis, calculationCorrection, calculationPair, CalculationWork } from "../src/calculation.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculateLowered, calculated, inputsOf } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { calculationEvaluator, ExpressionWork } from "../src/value.ts";
import { RX, ruleOf } from "./handoff-fixture.ts";
import { A, AA, B, BOTH, bothClaim, gridCase, incomingEntry, REVIEW, reviewClaim, reviewModel, reviewProgram, tableOrder, Z, type Ptr, type ReviewCase } from "./incoming-fixture.ts";

const GRAPH = lazyValue(() => graphOf(REVIEW, []));
const throwsLimit = (f: () => unknown, what: RegExp) => assert.throws(f, (e: unknown) => e instanceof ExecutionLimit && what.test(e.message));
const T2020 = lazyValue(() => inputsOf(reviewClaim(gridCase(true, "2020")), GRAPH()));
const p = (source: string, target: string, role: string, over: Partial<Ptr> = {}): Ptr => ({ source, target, role, n: 0n, d: 1n, context: null, ...over });

describe("each new allowance fits and crosses by one", () => {
  test("operand rows 3, one step and three slot positions", () => {
    assert.equal(calculateLowered(T2020(), { operandRows: 3, reads: 1, widths: 3 }).ok, true);
    const rows = new CalculationWork();
    throwsLimit(() => calculateLowered(T2020(), { operandRows: 2 }, rows), /2 operand rows/);
    assert.deepEqual([rows.operandRows, rows.corrections, rows.lookups], [3, 0, 0]);
    const step = new CalculationWork();
    throwsLimit(() => calculateLowered(T2020(), { reads: 0 }, step), /0 reads and corrections/);
    assert.deepEqual([step.corrections, step.widths], [1, 0]);
    // S, then H, then P: the third width crosses, even for the same slot.
    const width = new CalculationWork();
    throwsLimit(() => calculateLowered(T2020(), { widths: 2 }, width), /2 slot positions/);
    assert.deepEqual([width.widths, width.reserved, width.lookups], [3, 0, 0]);
  });

  test("uses: the seeds reserve 2 together; C's two uses cross at 5 when it is reached, after four lookups", () => {
    // Reserved when C is offered: 2 (A) + 2 (B) + 2 (C) = 6 > 5.
    assert.equal(calculateLowered(T2020(), { uses: 6 }).ok, true);
    const seeds = new CalculationWork();
    throwsLimit(() => calculateLowered(T2020(), { uses: 1 }, seeds), /1 uses/);
    assert.deepEqual([seeds.reserved, seeds.lookups, seeds.seeds], [2, 0, 0]);
    const later = new CalculationWork();
    throwsLimit(() => calculateLowered(T2020(), { uses: 5 }, later), /5 uses/);
    assert.deepEqual([later.reserved, later.lookups, later.reachedRefs, later.pairs], [6, 4, 1, 2]);
  });

  test("the reached Set: 10 nodes fit; at 8 it crosses on C before the use limit is consulted", () => {
    assert.equal(calculateLowered(T2020(), { reached: 10 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T2020(), { reached: 8, uses: 5 }, m), /reached set exceeds 8/);
    assert.deepEqual([m.reserved, m.lookups, m.reachedRefs], [4, 4, 1]);
    // The seeds' Set too: 6 nodes for A alone.
    throwsLimit(() => calculateLowered(T2020(), { reached: 5 }), /reached set exceeds 5/);
  });

  test("key octets: 354 fit; at 353 the sixth key cannot be sized in the 58 octets left, before its lookup", () => {
    assert.equal(calculateLowered(T2020(), { keyOctets: 354 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T2020(), { keyOctets: 353 }, m), /58 octets/);
    assert.deepEqual([m.keyOctets, m.lookups, m.encodedOctets], [295, 5, 295]);
  });

  test("§23 charges eight uses of four keys even when two components return the same row", () => {
    const c: ReviewCase = { act: true, D: [A], roles: ["d", "s"], slot: [Z, AA],
      components: [[p(B, A, "d")], [p(B, A, "d"), p(B, A, "s")]] };
    const inputs = inputsOf(reviewClaim(c), GRAPH());
    // A and B, two roles each, each 59-octet key used in z and aa. The last use is a miss.
    const fit = new CalculationWork();
    assert.equal(calculateLowered(inputs, { keyOctets: 472 }, fit).ok, true);
    assert.deepEqual([fit.keys, fit.lookups, fit.keyOctets], [4, 8, 472]);
    const short = new CalculationWork();
    throwsLimit(() => calculateLowered(inputs, { keyOctets: 471 }, short), /471 key octets/);
    assert.deepEqual([short.lookups, short.keyOctets], [7, 472]);
  });

  test("rule steps 28 and program occurrences 28; each crosses at 27 in the later visit", () => {
    for (const lower of [{ ruleSteps: 28 }, { occurrences: 28 }]) assert.equal(calculateLowered(T2020(), lower).ok, true, JSON.stringify(lower));
    for (const [lower, what] of [[{ ruleSteps: 27 }, /executed occurrences/], [{ occurrences: 27 }, /27 executed expression occurrences/]] as const) {
      const m = new CalculationWork();
      throwsLimit(() => calculateLowered(T2020(), lower, m), what);
      // The first pair was judged at A; the crossing is at B's pair, after its two lookups.
      assert.deepEqual([m.lookups, m.pairs, m.admissions], [4, 2, 1], JSON.stringify(lower));
    }
  });

  test("matching squares the two positions on one arithmetic allowance across visits", () => {
    // On true 2020 both s positions (1 and 5) have positive squares. Each multiplication
    // charges 1×1 + 1×1 + (1+1)×(1+1) = 6 units before reduction (3.12).
    const position = RX.field(RX.field(RX.row, "p"), "position");
    const positive = RX.matching(RX.bin("gt", RX.bin("mul", position, position), RX.num(0)));
    const rule = ruleOf([[RX.bin("and", RX.param("act"), positive), "suppress"]], "ignore");
    const program = reviewProgram("s", rule);
    const inputs = inputsOf(reviewClaim({ ...gridCase(true, "2020"), program }), graphOf(program, []));
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(inputs, { ruleUnits: 11 }, m), /arithmetic units/);
    assert.deepEqual([m.lookups, m.expression.arithmeticUnits], [4, 6]);
    assert.equal(calculateLowered(inputs, { ruleUnits: 12 }, m).ok, true);
    assert.equal(m.expression.arithmeticUnits, 6 + 12);
  });

  test("grouping work survives a stop at insertion, judgment or reservation", () => {
    // At A, true 3020 supplies d and s from B. The sort and adjacent comparison each
    // compare the Pointers once. Both precede the second insertion and the first test.
    const inputs = inputsOf(reviewClaim(gridCase(true, "3020")), GRAPH());
    for (const [limit, reason, retained] of [
      [{ members: 1 }, /1 members/, 1],
      [{ ruleSteps: 0 }, /executed occurrences/, 2],
      [{ uses: 2 }, /2 uses/, 2],
    ] as const) {
      const m = new CalculationWork();
      throwsLimit(() => calculateLowered(inputs, limit, m), reason);
      assert.deepEqual([m.incomingRows, m.pairs, m.members, m.contributors, m.groupComparisons], [2, 1, 2, retained, 2]);
    }
  });

  test("comparison components 4 fit and 3 cross; pairs 2 fit and 1 crosses at B", () => {
    assert.equal(calculateLowered(T2020(), { ruleComponents: 4 }).ok, true);
    throwsLimit(() => calculateLowered(T2020(), { ruleComponents: 3 }), /component visits/);
    assert.equal(calculateLowered(T2020(), { pairs: 2 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T2020(), { pairs: 1 }, m), /1 pairs/);
    assert.deepEqual([m.pairs, m.lookups, m.admissions], [2, 4, 1]);
  });

  test("members: §23's group of two fits at 2 and crosses at 1 before any judgment", () => {
    const c: ReviewCase = { act: true, D: [A], roles: ["d", "s"], slot: [Z, AA], components: [[p(B, A, "d")], [p(B, A, "d"), p(B, A, "s")]] };
    const inputs = inputsOf(reviewClaim(c), GRAPH());
    assert.equal(calculateLowered(inputs, { members: 2 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(inputs, { members: 1 }, m), /1 members/);
    assert.deepEqual([m.rule.tests, m.lookups], [0, 4]);
  });

  test("outputs: causes needs 21 nodes; 20 crosses after the cycle check; a cycle is negative even at 0", () => {
    assert.equal(calculateLowered(T2020(), { outputNodes: 21 }).ok, true);
    throwsLimit(() => calculateLowered(T2020(), { outputNodes: 20 }), /20 expanded nodes/);
    const cyc = inputsOf(reviewClaim(gridCase(false, "1011")), GRAPH());
    const m = new CalculationWork();
    assert.equal(calculateLowered(cyc, { outputNodes: 0 }, m).ok, false);
    assert.equal(m.cycles, 1);
  });
});

describe("allowances shared across corrections and reads", () => {
  // Both (./incoming-fixture.ts) on B → A with one d Pointer. fix1 (Review): one pair, 14 steps; fix2
  // (one test matching d): its site predicate (5) and the test (1), 6 steps. Uses: r0 1, fix1 4,
  // fix2 4, r1 1: 10 uses of 59-octet key pairs, 590 octets, repeats included.
  const both = lazyValue(() => inputsOf(bothClaim(), graphOf(BOTH, [])));
  test("rule steps: 20 fit; at 19 the sibling correction crosses after the first has finished", () => {
    assert.equal(calculateLowered(both(), { ruleSteps: 20 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(both(), { ruleSteps: 19 }, m), /executed occurrences/);
    // r0 (1), fix1 (4), then fix2 at A (2): its only pair crosses before B is reached.
    assert.deepEqual([m.corrections, m.lookups, m.pairs], [2, 7, 2]);
  });
  test("key octets are charged at every use, repeats included: 590 fit and 589 cross at the last read", () => {
    assert.equal(calculateLowered(both(), { keyOctets: 590 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(both(), { keyOctets: 589 }, m), /octets/);
    assert.deepEqual([m.lookups, m.reuses], [9, 5]);
  });
});

describe("orders of failure, reuse and growth", () => {
  const base = gridCase(true, "2020");
  const six = lazyValue(() => tableOrder(reviewModel(base).visited.flatMap((t) => base.roles.map((r) => incomingEntry("z", r, t, base.components[0]!)))));
  const without = (pos: number) => inputsOf(reviewClaim({ ...base, entries: six().filter((_, i) => i !== pos) }), GRAPH());

  test("an earlier missing entry decides before a later crossing, and an earlier crossing before a later missing entry", () => {
    // (d, A) is position 0, the first use: negative before C is reached.
    const m1 = new CalculationWork();
    assert.equal(calculateLowered(without(0), { uses: 5 }, m1).ok, false);
    assert.deepEqual([m1.misses, m1.lookups], [1, 1]);
    // (d, C) is position 2, the fifth use: the use limit crosses first, when C is reached.
    throwsLimit(() => calculateLowered(without(2), { uses: 5 }), /5 uses/);
  });

  test("a cycle with a missing leaf fails at the miss; with the leaf, at the cycle; a meter is reused after failure", () => {
    // False 1011 reaches A, B, C: dropping (s, C), C's last entry, misses before standing runs.
    const c = gridCase(false, "1011");
    const entries = tableOrder(reviewModel(c).visited.flatMap((t) => c.roles.map((r) => incomingEntry("z", r, t, c.components[0]!))));
    const meter = new CalculationWork();
    assert.equal(calculateBasis(inputsOf(reviewClaim({ ...c, entries: entries.slice(0, -1) }), GRAPH()), meter).ok, false);
    assert.deepEqual([meter.misses, meter.cycles], [1, 0]);
    assert.equal(calculateBasis(inputsOf(reviewClaim(c), GRAPH()), meter).ok, false);
    assert.deepEqual([meter.misses, meter.cycles, meter.negatives], [1, 1, 2]);
    // The same meter, a third time: allowances are fresh, counts accumulate.
    throwsLimit(() => calculateLowered(T2020(), { ruleSteps: 27 }, meter), /occurrences/);
    const r = calculateBasis(T2020(), meter);
    assert.equal(r.ok, true);
    assert.deepEqual([meter.calculations, meter.described, meter.negatives, meter.cycles], [4, 1, 2, 1]);
  });

  test("growth: a chain is linear; a shared descendant is visited once; duplicate contributions add contributors, not members", () => {
    const refOf = (i: number) => (i + 0x10).toString(16).padStart(2, "0").repeat(32);
    const chain = (L: number): ReviewCase => ({
      act: true, D: [refOf(0)], roles: ["d"], components: [Array.from({ length: L - 1 }, (_, i) => p(refOf(i + 1), refOf(i), "d"))],
    });
    const counts = [2, 4, 8].map((L) => {
      const m = new CalculationWork();
      const c = calculated(reviewClaim(chain(L)), GRAPH(), m);
      assert.equal(calculationCorrection(c, 0).reached, L);
      return [m.lookups, m.pairs, m.correctionVisits, m.standing.lookups, m.rule.predicateRuns];
    });
    assert.deepEqual(counts, [[2, 1, 2, 2, 2], [4, 3, 4, 4, 6], [8, 7, 8, 8, 14]]);
    // Shared descendant: A and B both cited by C; C is reached once and visited once.
    const shared: ReviewCase = { act: true, D: [A, B], roles: ["d"], components: [[p("0c".repeat(32), A, "d"), p("0c".repeat(32), B, "d")]] };
    const s = calculated(reviewClaim(shared), GRAPH());
    assert.deepEqual([calculationCorrection(s, 0).reached, calculationCorrection(s, 0).visits, calculationCorrection(s, 0).pairs], [3, 3, 2]);
    // Duplicates: one Pointer in four components is one member with four contributors.
    const comps = ["a", "b", "c", "e"].map((nm): [string, string, string, []] => [nm, "4d", "01", []]);
    const dup: ReviewCase = { act: true, D: [A], roles: ["d"], slot: comps, components: comps.map(() => [p(B, A, "d")]) };
    const m = new CalculationWork();
    const dc = calculated(reviewClaim(dup), GRAPH(), m);
    assert.deepEqual([calculationPair(dc, 0, 0).members, m.members, m.contributors, m.rule.predicateRuns], [1, 1, 4, 2]);
  });
});

describe("direct imports and first loads", () => {
  test("the rule factory is reached only through the keyed evaluator", () => {
    assert.throws(() => calculationEvaluator(Symbol("basis calculation"), new ExpressionWork(), 1, 1), TypeError);
  });
  test("the standing and rule modules load first in a fresh process and the calculation still runs", () => {
    for (const first of ["internal/standing", "standing", "internal/standing-work", "value", "internal/calculation", "calculation"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { calculateBasis, CalculationWork } = await load("calculation");
        if (typeof calculateBasis !== "function" || typeof CalculationWork !== "function") throw new Error("missing entry");
        new CalculationWork();
      `], { timeout: 15_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
});
