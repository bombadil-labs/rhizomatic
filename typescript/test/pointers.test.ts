// Slice 4.15 (docs/alg2/4-15-source-pointers.md), evidence 1: vectors/alg2/basis.md §§28–29. Every
// program, claim, length, digest, count and concatenation below is assembled by the hand encoders
// of ./pointers-fixture.ts and compared with the published figures before any calculation; every
// expected use, union row, contributor, hit, decision and standing comes from the hand model there.
//
// The opening questions of the brief.
// How can one read support both suppressions with different witnesses? pointers(C) is read once for
//   C → A, in z then aa, and reused for C → B. Each pair evaluates every pointer site on every row
//   of that one union with its own pair: test 0 at C → A hits union row 2 (position 0, Ref(A)), at
//   C → B union row 0 (position 1, Ref(B)). Same rows, different targets, different witnesses.
// Why does true 00 still need both answers to pointers(C)? A pointer site anywhere in the rule needs
//   pointers(n) for every candidate pair, even when no row will hit and the pair ends ignored (here
//   test 2's left arm wins regardless). Two complete empty answers are what let the reader decide
//   that P(...) is false at tests 0 and 1; an omitted answer is no answer, so the calculation
//   stops at its use (5 or 6).
// At a → f, can two hits at index 2 name different authored positions? Yes (discovery §17): the
//   matching index 2 is the third member of the incoming group in Pointer order (position 2,
//   quotes, Some "c"), while the pointer index 2 is the third row of the source union in its own
//   typed row order (0,1,3,2), position 3, Occurrence(f,0). The two domains are kept apart.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  calculateBasis, calculationCorrection, calculationEntryUses, calculationIncomingRow, calculationIncomingUse, calculationMember, calculationPair,
  calculationSite, calculationSourceContributor, calculationSourceRead, calculationSourceReads, calculationSourceRow, calculationSourceUse,
  calculationEndpointUse, calculationUse, calculationUseKind, calculationUses, calculationVertex, calculationDecision, CalculationWork,
  type BasisCalculation,
} from "../src/calculation.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import { encodeValue, type Value } from "../src/value.ts";
import { hex, sha, tx } from "./hand.ts";
import { CAUSES_T, DECISIONS_T, SEEDS_T } from "./handoff-fixture.ts";
import { calculated, concatenation, fresh } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import {
  A, atC, B, C, C_ROWS, PAIRS8, pModel, pPorts, pPositions, splitAll, splitClaim, splitPairHex, splitWorld, SPLIT, SPLIT_PIN, srcHex, unionHex,
  type PModel, type Question,
} from "./pointers-fixture.ts";

const GRAPH = lazyValue(() => graphOf(SPLIT, []));
const enc = (v: Value) => hex(encodeValue(v).bytes);
const digestOf = (h: string) => [h.length / 2, sha(h)] as const;

/** Every use's kind and table position, in global use order. */
export function trace(c: BasisCalculation): [kind: string, entry: number][] {
  return Array.from({ length: calculationUses(c) }, (_, u) => {
    const kind = calculationUseKind(c, u);
    const entry = kind === "read" ? calculationUse(c, u).entry : kind === "incoming" ? calculationIncomingUse(c, u).entry
      : kind === "endpoint" ? calculationEndpointUse(c, u).entry : calculationSourceUse(c, u).entry;
    return [kind, entry];
  });
}
const kinds = (qs: readonly Question[]) => qs.map((q) => q[0]);
const STANDALONE = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
/** The three ports of a model as standalone values, by hand. */
export const portsHex = (m: PModel) => pPorts(m).map((p, i) => STANDALONE + [SEEDS_T, CAUSES_T, DECISIONS_T][i] + p);

/** The verdict and where it stopped, by counters. */
function verdictOf(h: string) {
  const r = checkBasisInputs(fresh(h), GRAPH());
  if (!r.ok) return { stage: "inputs" } as const;
  const meter = new CalculationWork();
  const out = calculateBasis(r.inputs, meter);
  return { stage: out.ok ? "pass" : "fail", meter, calculation: out.ok ? out.calculation : null } as const;
}

/** Compare one successful calculation with its hand model: uses, pairs, sites, reads, unions, links both ways. */
function matches(c: BasisCalculation, m: PModel, positions: readonly number[]) {
  assert.deepEqual(trace(c), m.questions.map((q, i) => [q[0], positions[i]!]));
  const k = calculationCorrection(c, 0);
  assert.deepEqual([k.pointers, k.sourceReads, k.pairs, k.visits, k.reached, k.uses], [true, m.sourceReads.length, m.pairs.length, m.visited.length,
    m.reached.length, m.questions.length]);
  m.visited.forEach((t, v) => {
    const x = calculationVertex(c, 0, v);
    assert.deepEqual([hex(x.ref), x.first, x.standing], [t, m.visitFirst[v], m.standing.get(t)]);
  });
  m.pairs.forEach((p, i) => {
    const x = calculationPair(c, 0, i);
    assert.deepEqual([hex(x.source), hex(x.target), x.tests, x.winner, x.disposition, x.effective, x.sourceRead, x.members],
      [p.source, p.target, p.tests, p.winner, p.disposition, p.effective, p.sourceRead, p.members.length]);
    assert.equal(calculationDecision(c, 0, x.decision), i, "decision row back to its pair");
    p.hits.forEach((h, s) => {
      const [test, site] = s === 0 ? [0, 0] : s === 1 ? [1, 0] : s === 2 ? [1, 1] : [2, 0];
      assert.deepEqual(calculationSite(c, 0, i, test, site), { kind: s === 1 ? "matching" : "pointer", hits: h });
    });
    // Each matching member's contributors.
    p.members.forEach((mm, j) => assert.deepEqual(calculationMember(c, 0, i, j).contributors, mm.from.map(([use, row]) => ({ use, row }))));
  });
  m.sourceReads.forEach((r, i) => {
    const x = calculationSourceRead(c, 0, i);
    const misses = r.responses.flatMap((rows, j) => (rows.length === 0 ? [r.first + j] : []));
    assert.deepEqual([hex(x.ref), x.first, x.width, x.misses, x.rows, x.pairs], [r.ref, r.first, 2, misses, r.union.length, r.pairs]);
    assert.equal(enc(x.union), unionHex(r.ref, r.union.map((u) => u.row)));
    r.union.forEach((u, row) => {
      const back = calculationSourceRow(c, 0, i, row);
      assert.equal(enc(back.pointer).slice(-srcHex(r.ref, u.row).length), srcHex(r.ref, u.row));
      assert.deepEqual(back.contributors, u.from.map(([use, rr]) => ({ use, row: rr })));
      // Each copy's address leads back to this read and union row.
      for (const [use, rr] of u.from) assert.deepEqual(calculationSourceContributor(c, use, rr), { correction: 0, read: i, unionRow: row });
    });
    for (let j = 0; j < 2; j += 1) {
      const su = calculationSourceUse(c, r.first + j);
      assert.deepEqual([su.read, su.member, su.rows, su.correction, su.slot], [i, j, r.responses[j]!.length, 0, 0]);
      assert.ok(calculationEntryUses(c, su.entry).includes(r.first + j));
    }
  });
}

describe("Split: program bytes", () => {
  test("Split is 680 octets at its pin and resolves", () => {
    assert.deepEqual(digestOf(SPLIT), [680, SPLIT_PIN]);
    GRAPH();
  });
});

// ---------------------------------------------------------------------------------------------
// §28

const PUBLISHED_28 = {
  "true 35": [4229, "f9a687c690592cbd185f2ae0ca5a1f608267929c99f6ef25a2b682629bf7b6f6"],
  "false 35": [4262, "103527fd7c570c210fc1ae6a05c45f135a0ea2d6c8c75b5485b3efd93fa87dc9"],
  "false 04": [3919, "fab212c20ac12ba3ec9f0bef86af962ecffa87e706f1643b9cff7baada5072a9"],
  "true 00": [2951, "b4e9356c0c469d04f84f9ce2be368a46d5e6432387c696cd22ce9c51c2b928b0"],
  "true 77": [4456, "24d27548e7bad8adf3035fed83f2f5e25d7d9e692935e241df2c0e55faf629ad"],
} as const;

describe("§28 which pointer counted for each target?", () => {
  test("by hand first: the five Basis items, the keyed union and the pair C → A, and the edits", () => {
    for (const [name, [octets, digest]] of Object.entries(PUBLISHED_28)) {
      const [act, digits] = name.split(" ") as [string, string];
      assert.deepEqual(digestOf(splitClaim(act === "true", digits)), [octets, digest], name);
    }
    // The union of 35: z gives positions 1,0 and aa 2,0 in typed row order; the union orders 1,2,0.
    const m = pModel(splitWorld(true, "35"));
    assert.deepEqual(m.sourceReads[0]!.responses.map((rows) => rows.map((r) => Number(r.pos))), [[1, 0], [2, 0]]);
    assert.deepEqual(m.sourceReads[0]!.union.map((u) => Number(u.row.pos)), [1, 2, 0]);
    assert.deepEqual(digestOf(unionHex(C, [C_ROWS[1]!, C_ROWS[2]!, C_ROWS[0]!])),
      [446, "3c68c1a4b8050ca1dd79e04fdf36a2d6e3fdb25a1409c4dab895792a0850ac7d"]);
    assert.deepEqual(digestOf(splitPairHex(C, [], A)), [138, "fef027997fe2fe3032a5e0a941a57e22949b2d9b9e94878ad6cbcbe86e853acd"]);
    const all = splitAll("35");
    assert.equal(all.length, 15);
    const edits: [string, string, number, string][] = [
      ["half", splitClaim(true, "35", { half: true }), 4229, "72bca0e3476d67b0414dd54fad8cff478e90fe2271c6363760d913ddf9d354a9"],
      ["drop 14", splitClaim(true, "35", { entries: all.filter((_, i) => i !== 14) }), 4083, "f0fa8fac45b3761feec48e115bd4f311f0a54949d122fa3be150c3e2d23c6c2c"],
      ["drop 13", splitClaim(true, "35", { entries: all.filter((_, i) => i !== 13) }), 3830, "4cc1efc9f4a5ba20a26f4153b71d2727e0dd2c5443739798d253699ebc2b6ef6"],
      ["drop 6", splitClaim(true, "35", { entries: all.filter((_, i) => i !== 6) }), 3828, "86c0ed60ab7983b9f356e67aec30216323633480fffbc6e14da4d50ed9bc6c8c"],
    ];
    for (const [name, h, octets, digest] of edits) assert.deepEqual(digestOf(h), [octets, digest], name);
  });

  test("true 35 traced: fifteen uses at the published table positions, one step, four slot positions, 843 key octets", () => {
    const m = pModel(splitWorld(true, "35"));
    const table = splitAll("35");
    const positions = pPositions(table, m.questions);
    assert.deepEqual(positions, [7, 0, 10, 3, 14, 13, 6, 8, 1, 11, 4, 9, 2, 12, 5]);
    assert.deepEqual(kinds(m.questions), [...Array(4).fill("incoming"), "endpoint", "source", "source", ...Array(8).fill("incoming")]);
    const meter = new CalculationWork();
    const c = calculated(splitClaim(true, "35"), GRAPH(), meter);
    matches(c, m, positions);
    // 12 × 59 octets for {role, target}, 3 × 45 for {ref Ref}.
    assert.deepEqual([meter.corrections, meter.reads, meter.widths, meter.reserved, meter.lookups, meter.keyOctets], [1, 0, 4, 15, 15, 843]);
    assert.deepEqual([meter.sourcePairs, meter.sourceReads, meter.sourceReuses, meter.sourceReserved, meter.sourceUses, meter.sourceRows, meter.sourceUnions],
      [2, 1, 1, 2, 2, 4, 1]);
    // Pointer sites 0, 2 and 3 run on three rows for each of two pairs; hits 1 + 1 + 3 per pair.
    assert.deepEqual([meter.pointerRuns, meter.pointerHits], [18, 10]);
    // The published hit table.
    const hits = [0, 1].map((p) => [[0, 0], [1, 0], [1, 1], [2, 0]].map(([t, s]) => calculationSite(c, 0, p, t!, s!).hits));
    assert.deepEqual(hits, [[[2], [0], [1], [0, 1, 2]], [[0], [], [1], [0, 1, 2]]]);
    assert.deepEqual([calculationPair(c, 0, 0).tests, calculationPair(c, 0, 1).tests], [[true, true, true], [true, false, true]]);
    // Both suppress; C stands; neither seed survives.
    assert.deepEqual(m.pairs.map((p) => p.disposition), ["suppress", "suppress"]);
    assert.deepEqual([m.survivors, m.standing.get(C)], [[], true]);
    assert.deepEqual(calculationCorrection(c, 0).ports.map(enc), portsHex(m));
  });

  test("true 35: each hit to its union row and every copy, each copy back to its read and row, matching hits to their incoming copies", () => {
    const c = calculated(splitClaim(true, "35"), GRAPH());
    // C → A: test 0 hit at union row 2 = position 0, from (5,1) and (6,1).
    const r2 = calculationSourceRow(c, 0, 0, 2);
    assert.deepEqual(r2.contributors, [{ use: 5, row: 1 }, { use: 6, row: 1 }]);
    assert.equal(enc(r2.pointer).endsWith(srcHex(C, C_ROWS[0]!)), true);
    for (const [use, row] of [[5, 1], [6, 1]] as const) assert.deepEqual(calculationSourceContributor(c, use, row), { correction: 0, read: 0, unionRow: 2 });
    // The matching hit at 0 comes from (2, 0); that incoming row belongs to pair 0's member 0.
    assert.deepEqual(calculationMember(c, 0, 0, 0).contributors, [{ use: 2, row: 0 }]);
    assert.deepEqual(calculationIncomingRow(c, 2, 0), { correction: 0, pair: 0, member: 0 });
    // C → B: test 0 hit at union row 0 = position 1, from (5,0) alone.
    assert.deepEqual(calculationSourceRow(c, 0, 0, 0).contributors, [{ use: 5, row: 0 }]);
    // Both Occurrence hits (test 1 P at row 1) use (6,0).
    assert.deepEqual(calculationSourceRow(c, 0, 0, 1).contributors, [{ use: 6, row: 0 }]);
    assert.deepEqual(calculationSourceContributor(c, 6, 0), { correction: 0, read: 0, unionRow: 1 });
    // From each pair and each decision to the one read, and from the read to both pairs in encounter order.
    assert.deepEqual([calculationPair(c, 0, 0).sourceRead, calculationPair(c, 0, 1).sourceRead, calculationSourceRead(c, 0, 0).pairs], [0, 0, [0, 1]]);
    for (const p of [0, 1]) assert.equal(calculationPair(c, 0, calculationDecision(c, 0, calculationPair(c, 0, p).decision)).sourceRead, 0);
    // The keyed union and the resolved pair C → A, by hand bytes.
    assert.equal(enc(calculationSourceRead(c, 0, 0).union), unionHex(C, [C_ROWS[1]!, C_ROWS[2]!, C_ROWS[0]!]));
    assert.equal(enc(calculationPair(c, 0, 0).pair), splitPairHex(C, [], A));
    // Position 2's role x lies outside the incoming selection; it is still a source row.
    assert.equal(calculationSourceReads(c, 0), 1);
  });

  test("false 35, false 04, true 00 and true 77 against the model; empty answers in true 00 are requested, not absent", () => {
    for (const [act, digits] of [[false, "35"], [false, "04"], [true, "00"], [true, "77"]] as const) {
      const m = pModel(splitWorld(act, digits));
      const table = splitAll(digits).filter((e) => m.visited.includes(C) || !atC(e));
      const c = calculated(splitClaim(act, digits), GRAPH());
      matches(c, m, pPositions(table, m.questions));
    }
    // false 35: dispute at A, ignore at B; both seeds survive; same requests as true 35.
    const f35 = pModel(splitWorld(false, "35"));
    assert.deepEqual([f35.pairs.map((p) => p.disposition), f35.survivors, f35.questions.length], [["dispute", "ignore"], [A, B], 15]);
    // false 04: only the Occurrence row; with z's incoming context it still disputes A.
    const f04 = pModel(splitWorld(false, "04"));
    assert.deepEqual([f04.pairs.map((p) => p.disposition), f04.sourceReads[0]!.union.map((u) => Number(u.row.pos))], [["dispute", "ignore"], [2]]);
    const c04 = calculated(splitClaim(false, "04"), GRAPH());
    assert.deepEqual([calculationSite(c04, 0, 0, 1, 0), calculationSite(c04, 0, 0, 1, 1)], [{ kind: "matching", hits: [0] }, { kind: "pointer", hits: [0] }]);
    assert.deepEqual(calculationMember(c04, 0, 0, 0).contributors, [{ use: 2, row: 0 }]);
    assert.deepEqual(calculationSourceRow(c04, 0, 0, 0).contributors, [{ use: 6, row: 0 }]);
    // true 00: both ignored, C never visited, eleven uses, and both pointers answers are completed misses.
    const t00 = pModel(splitWorld(true, "00"));
    assert.deepEqual([t00.pairs.map((p) => p.disposition), t00.visited, t00.questions.length], [["ignore", "ignore"], [A, B], 11]);
    const c00 = calculated(splitClaim(true, "00"), GRAPH());
    const read = calculationSourceRead(c00, 0, 0);
    assert.deepEqual([read.rows, read.misses, read.pairs, calculationPair(c00, 0, 0).sourceRead], [0, [5, 6], [0, 1], 0]);
    assert.deepEqual([0, 1].map((p) => [0, 2, 3].map((s) => calculationSite(c00, 0, p, s === 0 ? 0 : s === 2 ? 1 : 2, s === 2 ? 1 : 0).hits)), [[[], [], []], [[], [], []]]);
  });

  test("the edits of true 35: positions −1/2 pass with the same results; each omission fails at its use", () => {
    const half = verdictOf(splitClaim(true, "35", { half: true }));
    assert.equal(half.stage, "pass");
    const hc = half.calculation!;
    matches(hc, pModel(splitWorld(true, "35", true)), pPositions(splitAll("35", true), pModel(splitWorld(true, "35", true)).questions));
    assert.deepEqual(calculationCorrection(hc, 0).ports.map(enc), calculationCorrection(calculated(splitClaim(true, "35"), GRAPH()), 0).ports.map(enc));
    const all = splitAll("35");
    for (const [drop, use] of [[14, 4], [13, 5], [6, 6]] as const) {
      const v = verdictOf(splitClaim(true, "35", { entries: all.filter((_, i) => i !== drop) }));
      assert.equal(v.stage, "fail", `drop ${drop}`);
      assert.deepEqual([v.meter!.lookups, v.meter!.misses, v.meter!.fields, v.meter!.visits], [use + 1, 1, 0, 0], `drop ${drop}`);
    }
  });

  test("a missing entry and an extra entry, each crossed with wrong results: no output comparison on either failure", () => {
    const all = splitAll("35");
    const wrong = ["80", "80", "80"] as const;
    const missing = verdictOf(splitClaim(true, "35", { entries: all.filter((_, i) => i !== 13), claim: wrong }));
    assert.deepEqual([missing.stage, missing.meter!.lookups, missing.meter!.misses, missing.meter!.fields], ["fail", 6, 1, 0]);
    // true 00 with the four empty answers at C: an extra triple, found after execution.
    const extra = verdictOf(splitClaim(true, "00", { entries: splitAll("00"), claim: wrong }));
    assert.deepEqual([extra.stage, extra.meter!.lookups, extra.meter!.misses, extra.meter!.fields], ["fail", 11, 0, 0]);
    // The first unused entry in table order is aa's incoming (d, C) at 2.
    assert.equal(extra.meter!.visits, 3);
  });
});

// ---------------------------------------------------------------------------------------------
// §29

describe("§29 when does the reader need the four misses at C?", () => {
  test("256 items: concatenations, verdicts, decisions and counts by hand, then every calculation against the model", () => {
    const items: string[] = [];
    const passing: string[] = [];
    const patterns: Record<string, number> = {};
    let followed = { false: 0, true: 0 };
    let uses = 0;
    let sourceUses = 0;
    let emptySource = 0;
    let rows = 0;
    let unionRows = 0;
    let hits = 0;
    const expected: { h: string; m: PModel; pass: boolean; missing: boolean; act: boolean; digits: string; entries: ReturnType<typeof splitAll> }[] = [];
    for (const act of [false, true]) {
      for (const digits of PAIRS8()) {
        const m = pModel(splitWorld(act, digits));
        const visitsC = m.visited.includes(C);
        if (visitsC) followed = { ...followed, [String(act)]: followed[String(act) as "false"] + 1 };
        if (act) {
          const key = m.pairs.map((p) => p.disposition).join(",");
          patterns[key] = (patterns[key] ?? 0) + 1;
        }
        for (const supplied of [false, true]) {
          const entries = splitAll(digits).filter((e) => supplied || !atC(e));
          const h = splitClaim(act, digits, { entries });
          items.push(h);
          const pass = supplied === visitsC;
          expected.push({ h, m, pass, missing: !supplied && visitsC, act, digits, entries });
          if (!pass) continue;
          passing.push(h);
          uses += m.questions.length;
          for (const r of m.sourceReads) {
            sourceUses += r.responses.length;
            emptySource += r.responses.filter((x) => x.length === 0).length;
            rows += r.responses.reduce((t, x) => t + x.length, 0);
            unionRows += r.union.length;
          }
          hits += m.pointerHits;
        }
      }
    }
    // The published figures, by hand.
    assert.deepEqual([followed.false, followed.true], [48, 63]);
    assert.deepEqual(patterns, {
      "suppress,suppress": 36, "suppress,ignore": 12, "dispute,suppress": 9, "dispute,ignore": 3, "ignore,suppress": 3, "ignore,ignore": 1,
    });
    assert.deepEqual([items.length, passing.length, expected.filter((x) => x.missing).length, expected.filter((x) => !x.pass && !x.missing).length], [256, 128, 111, 17]);
    assert.deepEqual([uses, sourceUses, emptySource, rows, unionRows, hits], [1852, 256, 32, 384, 288, 960]);
    assert.deepEqual(concatenation(items), [955710, "e2d3045664cfe6f95c0bbf78e1a085f97414ba13c42dfe86af41798ddac06319"]);
    assert.deepEqual(concatenation(passing), [514609, "d65b6b7d44cc5745608ae10fc8e9c64db72fd51ec9f3f1b59a45cdb6910a3ee8"]);
    // Now the witness.
    const totals = new CalculationWork();
    for (const x of expected) {
      const r = checkBasisInputs(fresh(x.h), GRAPH());
      assert.ok(r.ok, "every item passes the input check");
      const meter = new CalculationWork();
      const out = calculateBasis(r.inputs, meter);
      calculateBasis(r.inputs, totals);
      assert.equal(out.ok, x.pass, `${x.act} ${x.digits}`);
      if (x.missing) {
        // Missing at use 11, the first lookup at C: twelve lookups, one miss, no entry check.
        assert.deepEqual([meter.lookups, meter.misses, meter.visits, meter.fields], [12, 1, 0, 0]);
      } else if (!x.pass) {
        // Four extras: eleven lookups, no miss, the entry check stops at aa's incoming (d, C) at 2.
        assert.deepEqual([meter.lookups, meter.misses, meter.visits, meter.fields], [11, 0, 3, 0]);
      } else {
        matches(out.ok ? out.calculation : (null as never), x.m, pPositions(x.entries, x.m.questions));
        assert.equal(meter.pointerHits, x.m.pointerHits);
      }
    }
    assert.deepEqual([totals.described, totals.negatives], [128, 128]);
    // Every item judges both pairs before it can fail (at C or at the entry check): 512 source uses.
    assert.deepEqual([totals.sourceUses, totals.sourceRows, totals.pointerHits], [512, rowsOf(expected), hitsOf(expected)]);
  });
});

/** Rows received by the source reads of these items. */
function rowsOf(xs: readonly { m: PModel }[]): number {
  return xs.reduce((t, x) => t + x.m.sourceReads.reduce((u, r) => u + r.responses.reduce((v, y) => v + y.length, 0), 0), 0);
}
/** Pointer hits of these items. */
function hitsOf(xs: readonly { m: PModel }[]): number {
  return xs.reduce((t, x) => t + x.m.pointerHits, 0);
}
void B;
