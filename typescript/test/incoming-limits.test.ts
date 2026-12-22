import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { calculateBasis, calculationCorrection, calculationPair } from "../src/calculation.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculateLowered, calculated, inputsOf } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { RX, ruleOf } from "./handoff-fixture.ts";
import { A, AA, B, BOTH, bothClaim, gridCase, incomingEntry, REVIEW, reviewClaim, reviewModel, reviewProgram, tableOrder, Z, type Ptr, type ReviewCase } from "./incoming-fixture.ts";

const GRAPH = lazyValue(() => graphOf(REVIEW, []));
const throwsLimit = (f: () => unknown, what: RegExp) => assert.throws(f, (e: unknown) => e instanceof ExecutionLimit && what.test(e.message));
const T2020 = lazyValue(() => inputsOf(reviewClaim(gridCase(true, "2020")), GRAPH()));
const p = (source: string, target: string, role: string, over: Partial<Ptr> = {}): Ptr => ({ source, target, role, n: 0n, d: 1n, context: null, ...over });

describe("each new allowance fits and crosses by one", () => {
  test("operand rows 3, one step and three slot positions", () => {
    assert.equal(calculateLowered(T2020(), { operandRows: 3, reads: 1, widths: 3 }).ok, true);
    throwsLimit(() => calculateLowered(T2020(), { operandRows: 2 }), /2 operand rows/);
    throwsLimit(() => calculateLowered(T2020(), { reads: 0 }), /0 reads and corrections/);
    // S, then H, then P: the third width crosses, even for the same slot.
    throwsLimit(() => calculateLowered(T2020(), { widths: 2 }), /2 slot positions/);
  });

  test("uses: the seeds reserve 2 together; C's two uses cross at 5 when it is reached", () => {
    // Reserved when C is offered: 2 (A) + 2 (B) + 2 (C) = 6 > 5.
    assert.equal(calculateLowered(T2020(), { uses: 6 }).ok, true);
    throwsLimit(() => calculateLowered(T2020(), { uses: 1 }), /1 uses/);
    throwsLimit(() => calculateLowered(T2020(), { uses: 5 }), /5 uses/);
  });

  test("the reached Set: 10 nodes fit; at 8 it crosses on C before the use limit is consulted", () => {
    assert.equal(calculateLowered(T2020(), { reached: 10 }).ok, true);
    throwsLimit(() => calculateLowered(T2020(), { reached: 8, uses: 5 }), /reached set exceeds 8/);
    // The seeds' Set too: 6 nodes for A alone.
    throwsLimit(() => calculateLowered(T2020(), { reached: 5 }), /reached set exceeds 5/);
  });

  test("key octets: 354 fit; at 353 the sixth key cannot be sized in the 58 octets left", () => {
    assert.equal(calculateLowered(T2020(), { keyOctets: 354 }).ok, true);
    throwsLimit(() => calculateLowered(T2020(), { keyOctets: 353 }), /58 octets/);
  });

  test("§23 charges eight uses of four keys even when two components return the same row", () => {
    const c: ReviewCase = { act: true, D: [A], roles: ["d", "s"], slot: [Z, AA],
      components: [[p(B, A, "d")], [p(B, A, "d"), p(B, A, "s")]] };
    const inputs = inputsOf(reviewClaim(c), GRAPH());
    // A and B, two roles each, each 59-octet key used in z and aa. The last use is a miss.
    assert.equal(calculateLowered(inputs, { keyOctets: 472 }).ok, true);
    throwsLimit(() => calculateLowered(inputs, { keyOctets: 471 }), /471 key octets/);
  });

  test("rule steps 28 and program occurrences 28; each crosses at 27 in the later visit", () => {
    for (const lower of [{ ruleSteps: 28 }, { occurrences: 28 }]) assert.equal(calculateLowered(T2020(), lower).ok, true, JSON.stringify(lower));
    for (const [lower, what] of [[{ ruleSteps: 27 }, /executed occurrences/], [{ occurrences: 27 }, /27 executed expression occurrences/]] as const) {
      throwsLimit(() => calculateLowered(T2020(), lower), what);
    }
  });

  test("matching squares the two positions on one arithmetic allowance across visits", () => {
    const position = RX.field(RX.field(RX.row, "p"), "position");
    const positive = RX.matching(RX.bin("gt", RX.bin("mul", position, position), RX.num(0)));
    const rule = ruleOf([[RX.bin("and", RX.param("act"), positive), "suppress"]], "ignore");
    const program = reviewProgram("s", rule);
    const inputs = inputsOf(reviewClaim({ ...gridCase(true, "2020"), program }), graphOf(program, []));
    throwsLimit(() => calculateLowered(inputs, { ruleUnits: 11 }), /arithmetic units/);
    assert.equal(calculateLowered(inputs, { ruleUnits: 12 }).ok, true);
  });

  test("grouping stops at member, step and use limits", () => {
    const inputs = inputsOf(reviewClaim(gridCase(true, "3020")), GRAPH());
    for (const [limit, reason] of [
      [{ members: 1 }, /1 members/],
      [{ ruleSteps: 0 }, /executed occurrences/],
      [{ uses: 2 }, /2 uses/],
    ] as const) {
      throwsLimit(() => calculateLowered(inputs, limit), reason);
    }
  });

  test("comparison components 4 fit and 3 cross; pairs 2 fit and 1 crosses at B", () => {
    assert.equal(calculateLowered(T2020(), { ruleComponents: 4 }).ok, true);
    throwsLimit(() => calculateLowered(T2020(), { ruleComponents: 3 }), /component visits/);
    assert.equal(calculateLowered(T2020(), { pairs: 2 }).ok, true);
    throwsLimit(() => calculateLowered(T2020(), { pairs: 1 }), /1 pairs/);
  });

  test("members: §23's group of two fits at 2 and crosses at 1 before any judgment", () => {
    const c: ReviewCase = { act: true, D: [A], roles: ["d", "s"], slot: [Z, AA], components: [[p(B, A, "d")], [p(B, A, "d"), p(B, A, "s")]] };
    const inputs = inputsOf(reviewClaim(c), GRAPH());
    assert.equal(calculateLowered(inputs, { members: 2 }).ok, true);
    throwsLimit(() => calculateLowered(inputs, { members: 1 }), /1 members/);
  });

  test("outputs: causes needs 21 nodes; 20 crosses after the cycle check; a cycle is negative even at 0", () => {
    assert.equal(calculateLowered(T2020(), { outputNodes: 21 }).ok, true);
    throwsLimit(() => calculateLowered(T2020(), { outputNodes: 20 }), /20 expanded nodes/);
    const cyc = inputsOf(reviewClaim(gridCase(false, "1011")), GRAPH());
    assert.equal(calculateLowered(cyc, { outputNodes: 0 }).ok, false);
  });
});

describe("allowances shared across corrections and reads", () => {
  const both = lazyValue(() => inputsOf(bothClaim(), graphOf(BOTH, [])));
  test("rule steps: 20 fit; at 19 the sibling correction crosses after the first has finished", () => {
    assert.equal(calculateLowered(both(), { ruleSteps: 20 }).ok, true);
    throwsLimit(() => calculateLowered(both(), { ruleSteps: 19 }), /executed occurrences/);
  });
  test("key octets are charged at every use, repeats included: 590 fit and 589 cross at the last read", () => {
    assert.equal(calculateLowered(both(), { keyOctets: 590 }).ok, true);
    throwsLimit(() => calculateLowered(both(), { keyOctets: 589 }), /octets/);
  });
});

describe("orders of failure, reuse and growth", () => {
  const base = gridCase(true, "2020");
  const six = lazyValue(() => tableOrder(reviewModel(base).visited.flatMap((t) => base.roles.map((r) => incomingEntry("z", r, t, base.components[0]!)))));
  const without = (pos: number) => inputsOf(reviewClaim({ ...base, entries: six().filter((_, i) => i !== pos) }), GRAPH());

  test("an earlier missing entry decides before a later crossing, and an earlier crossing before a later missing entry", () => {
    // (d, A) is position 0, the first use: negative before C is reached.
    assert.equal(calculateLowered(without(0), { uses: 5 }).ok, false);
    // (d, C) is position 2, the fifth use: the use limit crosses first, when C is reached.
    throwsLimit(() => calculateLowered(without(2), { uses: 5 }), /5 uses/);
  });

  test("a cycle with a missing leaf fails at the miss; with the leaf, at the cycle; fresh allowances after failure", () => {
    // False 1011 reaches A, B, C: dropping (s, C), C's last entry, misses before standing runs.
    const c = gridCase(false, "1011");
    const entries = tableOrder(reviewModel(c).visited.flatMap((t) => c.roles.map((r) => incomingEntry("z", r, t, c.components[0]!))));
    assert.equal(calculateBasis(inputsOf(reviewClaim({ ...c, entries: entries.slice(0, -1) }), GRAPH())).ok, false);
    assert.equal(calculateBasis(inputsOf(reviewClaim(c), GRAPH())).ok, false);
    throwsLimit(() => calculateLowered(T2020(), { ruleSteps: 27 }), /occurrences/);
    assert.equal(calculateBasis(T2020()).ok, true);
  });

  test("growth: a chain reaches L; a shared descendant is visited once; duplicate contributions add one member", () => {
    const refOf = (i: number) => (i + 0x10).toString(16).padStart(2, "0").repeat(32);
    const chain = (L: number): ReviewCase => ({
      act: true, D: [refOf(0)], roles: ["d"], components: [Array.from({ length: L - 1 }, (_, i) => p(refOf(i + 1), refOf(i), "d"))],
    });
    for (const L of [2, 4, 8]) {
      const c = calculated(reviewClaim(chain(L)), GRAPH());
      assert.equal(calculationCorrection(c, 0).reached, L);
    }
    // Shared descendant: A and B both cited by C; C is reached once and visited once.
    const shared: ReviewCase = { act: true, D: [A, B], roles: ["d"], components: [[p("0c".repeat(32), A, "d"), p("0c".repeat(32), B, "d")]] };
    const s = calculated(reviewClaim(shared), GRAPH());
    assert.deepEqual([calculationCorrection(s, 0).reached, calculationCorrection(s, 0).visits, calculationCorrection(s, 0).pairs], [3, 3, 2]);
    // Duplicates: one Pointer in four components is one member.
    const comps = ["a", "b", "c", "e"].map((nm): [string, string, string, []] => [nm, "4d", "01", []]);
    const dup: ReviewCase = { act: true, D: [A], roles: ["d"], slot: comps, components: comps.map(() => [p(B, A, "d")]) };
    const dc = calculated(reviewClaim(dup), GRAPH());
    assert.equal(calculationPair(dc, 0, 0).members, 1);
  });
});

describe("first loads", () => {
  test("the standing and rule modules load first in a fresh process and the calculation still runs", () => {
    for (const first of ["internal/standing", "standing", "value", "internal/calculation", "calculation"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { calculateBasis } = await load("calculation");
        if (typeof calculateBasis !== "function") throw new Error("missing entry");
      `], { timeout: 15_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
});
