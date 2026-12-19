// Slice 3.55 (docs/alg2/3-55-rule-items.md), evidence 1 and 2 on the full case: vectors/alg2/replay.md
// §34, Reasons and its reordered edit on (L,R), uses, K and all seven grants, through execution,
// retention, transport, offline verification and calculation. Every expected figure is derived
// before the witness runs: the three programs by the hand encoder of ./reasons-fixture.ts, every
// evaluation inside the rule by its hand model (which reproduces §35's published position digests
// on its own), the invocation and evaluation by the hand encoders of ./accord-fixture.ts, and the
// Basis by substituting only the root pin in §22's published uses Basis.
//
// Which check failed at c → b? Its two combinations (0,6) and (1,5) both give the Set {false,true}.
// At (0,6) grant 6 names a, so only targetOK (item 1) is false; at (1,5) grant 5 lists J alone, so
// only signerOK (item 3) is false. The same grant 6 supports c → a: there all four items hold.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  calculationCorrelate, calculationCorrelateRow, calculationDecision, calculationExists, calculationHits, calculationIncomingUse, calculationMember,
  calculationPair, calculationSiteItems, calculationSourceRow, calculationSourceUse, calculationTestItems, type BasisCalculation,
} from "../src/calculation.ts";
import { correctionJudgment } from "../src/correct.ts";
import { runCorrection, runCorrelateOperand, runExistsOperand, type ProgramRun } from "../src/program.ts";
import {
  judgmentCorrelateRow, judgmentPair, judgmentSiteItems, judgmentSiteKind, judgmentSource, judgmentTest, judgmentTestItems, sourcePointer,
  type RuleJudgment,
} from "../src/value.ts";
import { calculated, concatenation, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, textOf } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { author } from "./hand.ts";
import { incomingAt, L0, pointersAt, qIn, qPtr, R0, stipulated, withhold, type Store } from "./rows-fixture.ts";
import {
  accordRun, ar, bs, claimOfItems, grantRow, G_ROWS, handEvaluation, handInvocation, hex, itemsOf, REF, sha, sized, tx, unhex, verifyAccord,
  type AccordRun, type Items6,
} from "./accord-fixture.ts";
import { C_FORM, EDITED, OTHER_ARM, PINS, POSITIONS, positionsModel, REASONS, REASONS_FILE, reasonsModel, TARGET_OK, SIGNER_OK, type ReasonsRun } from "./reasons-fixture.ts";
import { calculationRuleSide, checkSide, enc, inModelOrder, opened, pairLetters, runRuleSide } from "./reasons-sides.ts";
import { createHash } from "node:crypto";

const ACCORD_USES = {
  answer: [95, "606d8be447566038f422f938fd547cae50c92a71852893dd47586abf46281c93"],
  candidates: [930, "e0a3fc606b4ee3aca50fd40361cb87a75b249d28d1f2aeee613bb9ca20bc2729"],
  basis: [9905, "8f49e47219f541c211480db5a3bda14c715aa5202c4e5b05945f5c320cc58279"],
} as const;
const ACCORD_PIN = "3ff0df7215fa1ce9eb4cb8e11d1051cdd2ca9c4a5550868d292fa923ca84b190";
/** §35's level table for the original full case. */
const LEVELS = {
  answer: ["279e9a5b00ad7e7820d587555b6bfe21ce41d9063919b5d6cbcf607b4c1aa0d3", "08d71b8240013544e86dc15339dc19996728677df4bca5e8d296e4a50aa49c24"],
  candidates: ["e14cdcee104c16cc7ea9529280d86172306ef45f78e75fcc48a66b9d4b7eacda", "778c0bdef2fde8cca6663eeb30efda88ffdf05de33cb0124b4f556cb8d0d0837"],
  basis: ["2849e496aa142d794d9e56453a228d73f3bd385bd39ff4b0d0bbc13c40b8f0f8", "ce62e31989bf921e4fd43a61d42c2b532315491fefd014b15ada67011aefa34a"],
  replay: ["f744b7370d318ec974a5391f8bd5b3161d8409d6d3f30c9e79c3212e5081775b", "a8ced30e638f331bb1102d151ac38ecfb1f4bda5cf1652d3ba6c22c0337a8e2a"],
} as const;
type Level = keyof typeof LEVELS;
const PROGRAMS = { original: REASONS, edited: EDITED } as const;
type Order = keyof typeof PROGRAMS;

const cache = new Map<string, Items6>();
const items = (o: AccordRun = {}): Items6 => {
  const k = JSON.stringify(o);
  if (!cache.has(k)) cache.set(k, itemsOf(accordRun(o)));
  return cache.get(k)!;
};
const ranOf = (o: AccordRun): ProgramRun => {
  const p = accordRun(o);
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  return p.r.outcome.run;
};
const digest = (b: readonly number[]) => createHash("sha256").update(Buffer.from(b)).digest("hex");
/** Replace the one 32-octet Bytes holding `from` by `to`. */
const swapPin = (h: string, from: string, to: string) => {
  const parts = h.split(bs(from));
  assert.equal(parts.length, 2, "the root pin appears once");
  return parts.join(bs(to));
};
/** The node of a hand-encoded expression at an array path (11 §2). */
const atPath = (h: string, path: readonly number[]) => path.reduce((x, k) => arrayItems(x)[k]!, h);
const replayOf = (evaluation: string, basis: string) => ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(evaluation)), bs(sha(basis)));

describe("§34: the three programs by hand", () => {
  test("Reasons, the reordered edit and the other-arm control: 1,401 octets each at the published pins; Reasons is the vector file", () => {
    assert.deepEqual([unhex(REASONS).length, sha(REASONS)], PINS.reasons);
    assert.deepEqual([unhex(EDITED).length, sha(EDITED)], PINS.edited);
    assert.deepEqual([unhex(OTHER_ARM).length, sha(OTHER_ARM)], PINS.other);
    assert.equal(REASONS, REASONS_FILE);
  });
  test("the hand model alone reproduces §35's full-case position digests (325 octets each)", () => {
    for (const order of ["original", "edited"] as const) {
      const p = positionsModel({ order });
      assert.equal(p.length, 325);
      assert.equal(digest(p), POSITIONS.full[order], order);
    }
  });
});

describe("§34: the full case reported, transported and verified", () => {
  for (const order of ["original", "edited"] as const) {
    test(`${order}: Answer and Candidates are §22's; the Invocation, Evaluation and Replay by hand; the Basis is §22's with only the root pin replaced`, () => {
      const accord = items({ role: "uses" });
      assert.deepEqual(sized(accord.basis), ACCORD_USES.basis, "§22's published uses Basis");
      const x = items({ program: PROGRAMS[order] });
      assert.deepEqual(sized(x.answer), ACCORD_USES.answer);
      assert.deepEqual(sized(x.candidates), ACCORD_USES.candidates);
      assert.equal(x.invocation, handInvocation({ program: PROGRAMS[order] }));
      assert.equal(x.evaluation, handEvaluation(x.invocation));
      assert.equal(x.basis, swapPin(accord.basis, ACCORD_PIN, sha(PROGRAMS[order])));
      assert.equal(x.replay, replayOf(x.evaluation, x.basis));
      if (order === "original") assert.deepEqual([sha(x.invocation), sha(x.replay)], LEVELS.replay);
      // 28 strict entries and 56 authentications stay fixed.
      const ev = arrayItems(x.evaluation);
      assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [28, 56]);
    });
  }

  test("each report verifies offline with the original routes closed, only under its own pin", () => {
    for (const order of ["original", "edited"] as const) {
      const claim = claimOfItems(items({ program: PROGRAMS[order] }));
      for (const other of ["original", "edited"] as const) {
        assert.equal(verifyAccord(claim, { program: PROGRAMS[other] }).r.ok, order === other, `${order} under ${other}`);
      }
    }
  });

  test("the level table: each level's Invocation and Replay on the same Basis; each verifies at its own level only", () => {
    const x = items({ program: REASONS });
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const inv = arrayItems(x.invocation);
      assert.equal(inv[8], tx("replay"));
      inv[8] = tx(level);
      const invocation = ar(...inv);
      const ev = arrayItems(x.evaluation);
      ev[3] = bs(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.deepEqual([sha(claim.invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) {
        assert.equal(verifyAccord(claim, { program: REASONS, level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
      }
    }
  });
});

describe("§35: the positions rebuilt from the actual links of the full case", () => {
  for (const order of ["original", "edited"] as const) {
    for (const role of ["uses", "quotes"] as const) {
      test(`${order}, ${role}: every root of every pair on the run and on the calculated Basis, by the hand model`, () => {
        const o: ReasonsRun = { program: PROGRAMS[order], order, role };
        const m = reasonsModel(o);
        const run = checkSide(runRuleSide(ranOf(o)), m);
        const calc = checkSide(calculationRuleSide(calculated(items(o).basis, graphOf(PROGRAMS[order], []))), m);
        assert.deepEqual(run, positionsModel(o));
        assert.deepEqual(calc, run);
        if (role === "uses") assert.equal(digest(run), POSITIONS.full[order]);
      });
    }
  }
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: from each decisions row to the condition, source row and grant

/** Both paths of the original full case, by decisions row. */
function fullCase(o: ReasonsRun = {}) {
  const program = o.program ?? REASONS;
  const run = ranOf({ ...o, program });
  const step = runCorrection(run, 0, 0);
  assert.ok(step.executed);
  const calc = calculated(items({ ...o, program }).basis, graphOf(program, []));
  return { run, step, calc, judgment: (row: number): RuleJudgment => correctionJudgment(step.correction, row)! };
}
/** The decisions row and pair of (source, target) on each path. */
function hop(x: ReturnType<typeof fullCase>, source: string, target: string) {
  const rows = [0, 1, 2, 3, 4].filter((row) => pairLetters(judgmentPair(x.judgment(row))).join("") === source + target);
  assert.equal(rows.length, 1);
  const row = rows[0]!;
  const pair = calculationDecision(x.calc, 0, row);
  assert.deepEqual(pairLetters(calculationPair(x.calc, 0, pair).pair), [source, target]);
  return { row, j: x.judgment(row), pair };
}

describe("evidence 2: the full case followed from each decisions row", () => {
  test("decisions rows 3, 0, 4, 2, 1 are a → f, b → f, c → a, c → b, d → c; each hop names its pair, tests and site kinds first", () => {
    const x = fullCase();
    const m = reasonsModel();
    const expected = [3, 0, 4, 2, 1];
    m.forEach((p, e) => {
      const { row, j, pair } = hop(x, p.source, p.target);
      assert.equal(row, expected[e]);
      assert.equal(pair, e, "encounter order");
      assert.deepEqual([judgmentTest(j, 0), judgmentTest(j, 1)], [p.sites[0], false]);
      assert.deepEqual(calculationPair(x.calc, 0, pair).tests, [p.sites[0], false]);
      assert.deepEqual([judgmentSiteKind(j, 0, 0), judgmentSiteKind(j, 1, 0), judgmentSiteKind(j, 1, 1), judgmentSiteKind(j, 1, 2)],
        ["correlate", "matching", "pointer", "exists"]);
      assert.equal(calculationPair(x.calc, 0, pair).disposition, p.disposition);
    });
  });

  test("C and X read equal relations through separate operand appearances: 2 and 3, both parameter grants", () => {
    const x = fullCase();
    const c = runCorrelateOperand(x.run, 0, 0, 0, 0)!;
    const e = runExistsOperand(x.run, 0, 0, 1, 2)!;
    assert.deepEqual([c.operand, c.link, e.operand, e.link], [2, { kind: "parameter", parameter: 2 }, 3, { kind: "parameter", parameter: 2 }]);
    assert.equal(enc(c.value!), enc(e.value!));
    for (let pair = 0; pair < 5; pair += 1) {
      const cc = calculationCorrelate(x.calc, 0, pair, 0, 0)!;
      const xx = calculationExists(x.calc, 0, pair, 1, 2)!;
      assert.deepEqual([cc.operand, cc.link, xx.operand, xx.link], [2, { kind: "parameter", parameter: 2 }, 3, { kind: "parameter", parameter: 2 }]);
    }
  });

  test("c → b: (0,6) fails at targetOK and (1,5) at signerOK; each false item leads to its written condition, its source row and its grant", () => {
    const x = fullCase();
    const { j, pair } = hop(x, "c", "b");
    const read = calculationCorrelate(x.calc, 0, pair, 0, 0)!.read;
    const original = C_FORM("original");
    for (const [i, g, falseItem, condition] of [[0, 6, 1, TARGET_OK], [1, 5, 3, SIGNER_OK]] as const) {
      for (const ins of [opened(judgmentSiteItems(j, 0, 0, "predicate", [i, g]), "run"), opened(calculationSiteItems(x.calc, 0, pair, 0, 0, "predicate", [i, g]), "calculation")]) {
        // {false, true}: false is element 0, produced only by the failed check.
        assert.equal(ins.site(0).elements, 2);
        assert.deepEqual([ins.items(0, 0), ins.items(0, 1)], [[falseItem], [0, 1, 2, 3].filter((k) => k !== falseItem)]);
        const path = [...ins.site(0).path, 2, falseItem];
        assert.equal(atPath(original, [4, ...path]), condition, "the item at that path of the predicate root is the written condition");
      }
      // The source row and grant of this evaluation, on both paths.
      const row = calculationSourceRow(x.calc, 0, read, i);
      assert.equal(enc(row.pointer), enc(sourcePointer(judgmentSource(j)!, i)));
      assert.equal(enc(calculationCorrelateRow(x.calc, 0, pair, 0, 0, g).row), enc(judgmentCorrelateRow(j, 0, 0, g).row));
      assert.equal(arrayItems(enc(judgmentCorrelateRow(j, 0, 0, g).row))[4]!, grantRow(G_ROWS[g]!));
      // c's body is held by L alone: one copy, at slot position 0.
      assert.deepEqual(row.contributors.map(({ use }) => calculationSourceUse(x.calc, use).member), [0]);
    }
    // The Set at test 0 is {false}; C has no hit; X's grants 5 then 6 fail at items 1 then 0.
    for (const t of [judgmentTestItems(j, 0), calculationTestItems(x.calc, 0, pair, 0)]) assert.deepEqual([t.site(0).elements, t.elements(0)], [1, [0, 0]]);
    for (const [g, falseItem] of [[5, 1], [6, 0]] as const) {
      const ins = judgmentSiteItems(j, 1, 2, "predicate", [g])!;
      assert.deepEqual(ins.items(0, 0), [falseItem]);
    }
    // Neither C nor X evaluated grant 0; F still gives [Some(d)] for C and {f} for X there.
    assert.equal(judgmentSiteItems(j, 0, 0, "predicate", [0, 0]), null);
    assert.equal(judgmentSiteItems(j, 1, 2, "predicate", [0]), null);
    assert.equal(enc(judgmentSiteItems(j, 0, 0, "F", [0])!.collection(0)!), enc(calculationSiteItems(x.calc, 0, pair, 0, 0, "F", [0])!.collection(0)!));
  });

  test("c → a: (0,6) has four producers of true and no false; grant 6 is the same grant that failed c → b", () => {
    const x = fullCase();
    const { j, pair } = hop(x, "c", "a");
    for (const ins of [judgmentSiteItems(j, 0, 0, "predicate", [0, 6])!, calculationSiteItems(x.calc, 0, pair, 0, 0, "predicate", [0, 6])!]) {
      assert.deepEqual([ins.site(0).elements, ins.items(0, 0)], [1, [0, 1, 2, 3]]);
      assert.equal(ins.collection(0) !== null, true);
    }
    const cb = hop(x, "c", "b");
    assert.equal(enc(judgmentCorrelateRow(j, 0, 0, 6).row), enc(judgmentCorrelateRow(cb.j, 0, 0, 6).row));
    // One source read serves both pairs.
    assert.equal(calculationCorrelate(x.calc, 0, pair, 0, 0)!.read, calculationCorrelate(x.calc, 0, cb.pair, 0, 0)!.read);
  });

  test("a → f: each incoming member and each source row of its C hits leads to both component entries and their signed evidence", () => {
    const x = fullCase();
    const { pair } = hop(x, "a", "f");
    const basis = items({ program: REASONS }).basis;
    const table = arrayItems(arrayItems(basis)[9]!);
    const ev = arrayItems(items({ program: REASONS }).evaluation);
    const requests = arrayItems(ev[6]!);
    const proofs = new Set(arrayItems(ev[7]!));
    /** Entry e of the table: its component name, index and key match request e, whose authority names the stipulated observation. */
    const evidenceAt = (e: number, name: string, q: string, resp: string) => {
      const entry = arrayItems(table[e]!);
      const req = arrayItems(requests[e]!);
      assert.deepEqual([textOf(entry[0]!), entry[1], entry[2]], [name, req[1], req[2]]);
      const s = stipulated(q, resp);
      assert.equal(arrayItems(arrayItems(req[4]!)[0]!)[2], bs(sha(s.o)), "the observation behind the entry");
      assert.ok(proofs.has(bs(hex(author(s.o)))) && proofs.has(bs(hex(author(s.z)))), "both author proofs are authenticated");
    };
    // Members 0, 1 and 2 (authored positions 0, 1, 2): each from the incoming answers of L and R.
    for (let mm = 0; mm < 3; mm += 1) {
      const member = calculationMember(x.calc, 0, pair, mm);
      const stores = member.contributors.map(({ use }) => calculationIncomingUse(x.calc, use));
      assert.deepEqual(stores.map((u) => u.member), [0, 1], `member ${mm} in L and R`);
      for (const u of stores) {
        const [name, h] = u.member === 0 ? ["L", L0] as const : ["R", R0] as const;
        const role = mm === 2 ? "quotes" : "uses";
        evidenceAt(u.entry, name, qIn(h, role, REF.f!), incomingAt(h, role, REF.f!).resp);
      }
    }
    // The C hits (0,3), (0,4), (1,3), (1,4): rows 0 and 1, each with copies in L and R.
    const site = calculationCorrelate(x.calc, 0, pair, 0, 0)!;
    assert.deepEqual(site.combinations, [[0, 3], [0, 4], [1, 3], [1, 4]]);
    for (const i of [0, 1]) {
      const copies = calculationSourceRow(x.calc, 0, site.read, i).contributors.map(({ use }) => calculationSourceUse(x.calc, use));
      assert.deepEqual(copies.map((u) => u.member), [0, 1]);
      for (const u of copies) {
        const [name, h] = u.member === 0 ? ["L", L0] as const : ["R", R0] as const;
        evidenceAt(u.entry, name, qPtr(h, REF.a!), pointersAt(h, "a").resp);
      }
      for (const g of [3, 4]) assert.deepEqual(calculationSiteItems(x.calc, 0, pair, 0, 0, "predicate", [i, g])!.items(0, 0), [0, 1, 2, 3]);
    }
    // M hits 0 and 1, P hits 0 and 1, X hits 3 and 4 (the table's row 3).
    assert.deepEqual([calculationHits(x.calc, 0, pair, 1, 0), calculationHits(x.calc, 0, pair, 1, 1), calculationHits(x.calc, 0, pair, 1, 2)],
      [[0, 1], [0, 1], [3, 4]]);
  });

  test("quotes: at a → f M hits 2, P hits 3 and C (3,3) and (3,4), all authored position 2; at row 2 P gives [false, false] and C an E with no group", () => {
    const x = fullCase({ role: "quotes" });
    const { j, pair } = hop(x, "a", "f");
    assert.deepEqual([calculationHits(x.calc, 0, pair, 1, 0), calculationHits(x.calc, 0, pair, 1, 1), calculationCorrelate(x.calc, 0, pair, 0, 0)!.combinations],
      [[2], [3], [[3, 3], [3, 4]]]);
    const p = judgmentSiteItems(j, 1, 1, "predicate", [2])!;
    assert.deepEqual([p.site(0).elements, p.items(0, 0)], [1, [0, 1]]);
    assert.equal(enc(p.collection(0)!), enc(calculationSiteItems(x.calc, 0, pair, 1, 1, "predicate", [2])!.collection(0)!));
    const E = judgmentSiteItems(j, 0, 0, "E", [2])!;
    assert.equal(E.site(0).elements, 1);
    for (let g = 0; g < 7; g += 1) {
      assert.equal(judgmentSiteItems(j, 0, 0, "predicate", [2, g]), null);
      assert.equal(calculationSiteItems(x.calc, 0, pair, 0, 0, "predicate", [2, g]), null);
    }
  });

  test("the reordered conditions: at c → b the false positions are 3 then 1; the decisions and Sets stay fixed", () => {
    const x = fullCase({ program: EDITED });
    const { j, pair } = hop(x, "c", "b");
    assert.deepEqual([judgmentSiteItems(j, 0, 0, "predicate", [0, 6])!.items(0, 0), judgmentSiteItems(j, 0, 0, "predicate", [1, 5])!.items(0, 0)], [[3], [1]]);
    assert.deepEqual([calculationSiteItems(x.calc, 0, pair, 0, 0, "predicate", [0, 6])!.items(0, 0),
      calculationSiteItems(x.calc, 0, pair, 0, 0, "predicate", [1, 5])!.items(0, 0)], [[3], [1]]);
    const o = fullCase();
    for (let row = 0; row < 5; row += 1) {
      assert.deepEqual(calculationPair(x.calc, 0, calculationDecision(x.calc, 0, row)).disposition,
        calculationPair(o.calc, 0, calculationDecision(o.calc, 0, row)).disposition);
    }
  });
});

/** Delete the first row of the response of Basis table entries `ks` (§22's edit procedure). */
function dropFirstRow(basis: string, ks: readonly number[]): string {
  const top = arrayItems(basis);
  top[9] = ar(...arrayItems(top[9]!).map((entry, i) => {
    if (!ks.includes(i)) return entry;
    const e = arrayItems(entry);
    const [type, rows] = arrayItems(e[5]!) as [string, string];
    e[5] = ar(type, ar(...arrayItems(rows).slice(1)));
    return ar(...e);
  }));
  return ar(...top);
}

describe("§34: the copy edits and withheld answers of the full Reasons case", () => {
  test("entries 12 and 26 answer pointers(a) at L and R; entry 10 is L's completed miss for pointers(b)", () => {
    const table = arrayItems(arrayItems(items({ program: REASONS }).basis)[9]!);
    for (const [k, name, letter] of [[12, "L", "a"], [26, "R", "a"], [10, "L", "b"]] as const) {
      const e = arrayItems(table[k]!);
      assert.deepEqual([textOf(e[0]!), textOf(e[1]!)], [name, "pointers"]);
      assert.equal(e[2], ar(ar("0e", ar(ar(tx("ref"), "06"))), ar(bs(REF[letter]!))));
    }
    assert.equal(arrayItems(arrayItems(arrayItems(table[10]!)[5]!)[1]!).length, 0, "an empty answer");
  });

  test("edit 12, then 12 and 26: both calculations pass with §22's hits and copies; C at (0,3) then examines authored position 1; M is unchanged; neither verifies", () => {
    const x = items({ program: REASONS });
    const graph = graphOf(REASONS, []);
    // First the original Basis: a's row 2 is the Occurrence (uses), so P gives [true, false] there.
    assert.deepEqual(calculationSiteItems(calculated(x.basis, graph), 0, 0, 1, 1, "predicate", [2])!.elements(0), [1, 0]);
    for (const ks of [[12], [12, 26]] as const) {
      const basis = dropFirstRow(x.basis, ks);
      const calc: BasisCalculation = calculated(basis, graph);
      const site = calculationCorrelate(calc, 0, 0, 0, 0)!;
      const stores = (i: number) => calculationSourceRow(calc, 0, site.read, i).contributors.map(({ use }) => calculationSourceUse(calc, use).member);
      // The original M group of a → f: three members, positions 0, 1, 2, in L and R.
      assert.equal(calculationPair(calc, 0, 0).members, 3);
      if (ks.length === 1) {
        assert.deepEqual(site.combinations, [[0, 3], [0, 4], [1, 3], [1, 4]]);
        assert.deepEqual([stores(0), stores(1)], [[1], [0, 1]]);
      } else {
        assert.deepEqual(site.combinations, [[0, 3], [0, 4]]);
        assert.deepEqual(stores(0), [0, 1]);
        const pointer = arrayItems(arrayItems(enc(calculationSourceRow(calc, 0, site.read, 0).pointer))[4]!);
        assert.equal(pointer[1], ar("01", "01"), "authored position 1");
        // The received union is now positions 1, 3, 2: row 2 is the quotes pointer (role fails, same
        // holds) and no row 3 exists. The original row 2 (the Occurrence) would give [true, false].
        assert.deepEqual(calculationSiteItems(calc, 0, 0, 1, 1, "predicate", [2])!.elements(0), [0, 1]);
        assert.throws(() => calculationSiteItems(calc, 0, 0, 0, 0, "E", [3]), RangeError);
      }
      const ins = calculationSiteItems(calc, 0, 0, 0, 0, "predicate", [0, 3])!;
      assert.deepEqual([ins.site(0).elements, ins.items(0, 0)], [1, [0, 1, 2, 3]], "four producers of true");
      // Recomputing the Replay's Basis address cannot make the changed evidence verify.
      assert.equal(verifyAccord(claimOf(x.evaluation, basis, x.invocation), { program: REASONS }).r.ok, false);
    }
  });

  test("withhold L's pointers(a) (entry 12), then L's completed miss for pointers(b) (entry 10): verification fails and a fresh run is incomplete at instructions[0]", () => {
    const x = items({ program: REASONS });
    for (const letter of ["a", "b"]) {
      const vary = (s: Record<string, Store>) => withhold(s.L!, qPtr(L0, REF[letter]!), pointersAt(L0, letter).resp, pointersAt(L0, letter).bodies);
      assert.equal(verifyAccord(claimOfItems(x), { program: REASONS, vary }).r.ok, false, letter);
      assert.equal(refusal(accordRun({ program: REASONS, vary }).r.outcome), 'incomplete [["instructions",0]]', letter);
    }
  });
});

export { concatenation, stage, inModelOrder };
