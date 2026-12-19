// Slice 3.56 (docs/alg2/3-56-reference-prefixes.md), evidence 2: RoleSeries of vectors/alg2/replay.md
// §37 through execution, retention, transport, offline verification and calculation. Every expected
// figure is derived before the witness runs: the program by the hand encoder of
// ./role-series-fixture.ts, every evaluation inside the rule by Reasons' hand model with the prefix role
// condition, the invocation and evaluation by the hand encoders, and the Basis by substituting the
// root pin and the role argument entry in §22's published Basis of the base case.
//
// Which signed pointers match the new stem, and who supplied the selector? Under "use" exactly the
// uses pointers match, under "quo" the quotes pointers. The caller supplies the External; no signer
// attests to it. It reaches the rule as parameter 4 of the received Basis.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  calculationArgument, calculationCorrelate, calculationDecision, calculationHits, calculationIncomingUse, calculationMember, calculationPair,
  calculationSite, calculationSiteItems, calculationSourceRow, calculationSourceUse,
} from "../src/calculation.ts";
import { correctionJudgment } from "../src/correct.ts";
import { checkProgram, resolveProgram, runArgument, runCorrection, type ProgramRun } from "../src/program.ts";
import { table } from "./calls-fixture.ts";
import { VerifyWork } from "../src/reproduce.ts";
import { encodeValuePair, judgmentPair, judgmentSiteItems, type RuleJudgment, type Value } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, textOf } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { transport, verifyClaim } from "./reproduce-fixture.ts";
import { author, hex } from "./hand.ts";
import { incomingAt, L0, pointersAt, qIn, qPtr, R0, stipulated, withhold, type Store } from "./rows-fixture.ts";
import { claimOfItems, grantsHex, REF, storesOf } from "./accord-fixture.ts";
import { calculationRuleSide, checkSide, opened, pairLetters, runRuleSide } from "./reasons-sides.ts";
import { positionsModel } from "./reasons-fixture.ts";
import {
  accordItems, ar, bs, C_FORM, handEvaluation, itemsOf, M_FORM, P_FORM, ROLE_PREFIX, ROLE_SERIES, ROLE_SERIES_FILE, ROLE_SERIES_PIN, roleBasis, roleHex,
  roleInputs, roleInvocation, roleModel, roleReplay, roleRun, roleSeries, sha, tx, unhex, verifyRole, type RoleRun,
} from "./role-series-fixture.ts";

/** §37's table: [octets, SHA-256] of Invocation, Evaluation, Basis and Replay. */
const TABLE = {
  "use v1": {
    invocation: [1044, "1bc8047e01c9e63454f3cf766090d64b87f8242a740afe767ee8e596911f81ff"],
    evaluation: [14448, "a21eba3a5306b5a171961b0b9737f31b76c25ee73d67d6951c7d72764aee0161"],
    basis: [9915, "5660531ddc9fdd88122f49f0ef4b80fc68aca78d945fe91c8cea25fbf886af3d"],
    replay: [98, "cb7d8140e4432eee304cbb530d6902d2dfac3b8e1ee74faa4ccff0beb84795b5"],
  },
  "quo v1": {
    invocation: [1044, "6613846b53729e0b3968cb39c91d5db5c0d7f3aaa4923ccce64ddfb66bb32269"],
    evaluation: [14448, "89c6e5a08a2c6a483a8d25ed5e01236d75b4d2a3f148984ce4d303a106742b94"],
    basis: [9913, "cf40acf7a4536d9699639009618abe7e1b9222936b77ca01dc9bfc3460f7da44"],
    replay: [98, "e3db485e175880c0374814eddb8d50a4c87051b23f6aa337199c85f3d42a0fac"],
  },
  "use v2": {
    invocation: [1044, "6afb20baf7700868acaaa5c497d5c2f9686ad74f199eae4bf9a0cadfdb51cb98"],
    evaluation: [14448, "bd3a503652945f1b5f78c96b021fe5d23416c83588318441cd6a6f08e3e8b8d1"],
    basis: [9915, "562991866a50aa4f311f977d339bb0337b9562319a962034f2d57998987fa530"],
    replay: [98, "bb153456a8f00a61c182a851ade40c49973b0cb34605317cc23e419007f2fec3"],
  },
} as const;
const CASES: Record<keyof typeof TABLE, RoleRun> = { "use v1": { stem: "use", version: "v1" }, "quo v1": { stem: "quo", version: "v1" }, "use v2": { stem: "use", version: "v2" } };
const sized = (h: string) => [unhex(h).length, sha(h)] as const;
const pair = (v: Value) => hex(encodeValuePair(v).bytes);

const cache = new Map<string, { items: ReturnType<typeof itemsOf>; run: ProgramRun }>();
function report(o: RoleRun = {}) {
  const k = JSON.stringify(o);
  if (!cache.has(k)) {
    const p = roleRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run });
  }
  return cache.get(k)!;
}
const GRAPH = graphOf(ROLE_SERIES, []);

describe("§37: RoleSeries by hand", () => {
  test("1,458 octets at the published pin; byte for byte the vector file", () => {
    assert.deepEqual([unhex(ROLE_SERIES).length, sha(ROLE_SERIES)], ROLE_SERIES_PIN);
    assert.equal(ROLE_SERIES, ROLE_SERIES_FILE);
  });
});

describe("§37: the three reports against the published figures", () => {
  for (const [name, o] of Object.entries(CASES) as [keyof typeof TABLE, RoleRun][]) {
    test(`${name}: §22's Answer and Candidates; the Invocation, Evaluation and Replay by hand; the Basis is §22's with the pin and role entry replaced; it verifies offline`, () => {
      const x = report(o).items;
      const base = accordItems(o.stem === "quo" ? "quotes" : "uses");
      for (const k of ["invocation", "evaluation", "basis", "replay"] as const) assert.deepEqual(sized(x[k]), TABLE[name][k], k);
      assert.equal(x.answer, base.answer);
      assert.equal(x.candidates, base.candidates);
      assert.equal(x.invocation, roleInvocation(o));
      assert.equal(x.evaluation, handEvaluation(x.invocation));
      assert.equal(x.basis, roleBasis(base.basis, o));
      assert.equal(x.replay, roleReplay(x.evaluation, x.basis));
      // The same 28 strict entries and 56 authentications as §22.
      const ev = arrayItems(x.evaluation);
      const bev = arrayItems(base.evaluation);
      assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [28, 56]);
      assert.deepEqual([ev[6], ev[7]], [bev[6], bev[7]]);
      assert.equal(verifyRole(claimOfItems(x), o).r.ok, true);
    });
  }

  test("use v1 at each level: only the level Text changes; 1,044, 1,048, 1,043 and 1,044 octets; each verifies at its own level only", () => {
    const x = report(CASES["use v1"]).items;
    const levels = ["answer", "candidates", "basis", "replay"] as const;
    const claims = levels.map((level, n) => {
      const inv = arrayItems(x.invocation);
      assert.equal(inv[8], tx("replay"));
      inv[8] = tx(level);
      const invocation = ar(...inv);
      assert.equal(unhex(invocation).length, [1044, 1048, 1043, 1044][n]);
      const ev = arrayItems(x.evaluation);
      ev[3] = bs(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.equal(claim.replay, roleReplay(ar(...ev), x.basis), "the new Evaluation digest, the unchanged Basis digest");
      return claim;
    });
    claims.forEach((claim, n) => {
      for (const chosen of levels) assert.equal(verifyRole(claim, { ...CASES["use v1"], level: chosen }).r.ok, chosen === levels[n], `${levels[n]} under ${chosen}`);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Positions on both paths

describe("§37: every root of every pair on both paths, by the hand model", () => {
  for (const o of [CASES["use v1"], CASES["quo v1"], { stem: "", version: "v1" }, { stem: "Use", version: "v1" }] as RoleRun[]) {
    test(`stem ${JSON.stringify(o.stem)}: the run and the calculated Basis agree with the model; every predicate item and reject`, () => {
      const m = roleModel(o);
      const { run, items } = report(o);
      const a = checkSide(runRuleSide(run), m);
      const b = checkSide(calculationRuleSide(calculated(items.basis, GRAPH)), m);
      assert.deepEqual(b, a);
      // All predicate item positions agree with the respective exact comparison of §34.
      if (o.stem === "use" || o.stem === "quo") assert.deepEqual(a, positionsModel({ role: o.stem === "use" ? "uses" : "quotes" }));
    });
  }
});

// ---------------------------------------------------------------------------------------------
// a → f, both roles

function paths(o: RoleRun) {
  const { run, items } = report(o);
  const step = runCorrection(run, 0, 0);
  assert.ok(step.executed);
  const calc = calculated(items.basis, GRAPH);
  const judgment = (s: string, t: string): RuleJudgment => {
    for (let row = 0; row < 5; row += 1) {
      const j = correctionJudgment(step.correction, row)!;
      if (pairLetters(judgmentPair(j)).join("") === s + t) return j;
    }
    throw new Error("no such pair");
  };
  const pairAt = (s: string, t: string) => {
    for (let row = 0; row < 5; row += 1) {
      const e = calculationDecision(calc, 0, row);
      if (pairLetters(calculationPair(calc, 0, e).pair).join("") === s + t) return e;
    }
    throw new Error("no such pair");
  };
  return { run, calc, items, judgment, pairAt };
}
/** Entry `entry` of a report's table is that store's signed answer to q: its observation and both author proofs. */
function evidenceOf(items: { evaluation: string; basis: string }) {
  const evaluation = arrayItems(items.evaluation);
  const requests = arrayItems(evaluation[6]!);
  const proofs = new Set(arrayItems(evaluation[7]!));
  const table = arrayItems(arrayItems(items.basis)[9]!);
  return (entry: number, name: string, q: string, resp: string) => {
    const t = arrayItems(table[entry]!);
    const req = arrayItems(requests[entry]!);
    assert.deepEqual([textOf(t[0]!), t[1], t[2]], [name, req[1], req[2]]);
    const s = stipulated(q, resp);
    assert.equal(arrayItems(arrayItems(req[4]!)[0]!)[2], bs(sha(s.o)), "the observation behind the entry");
    assert.ok(proofs.has(bs(hex(author(s.o)))) && proofs.has(bs(hex(author(s.z)))), "both author proofs are authenticated");
  };
}
const store = (member: number) => (member === 0 ? ["L", L0] as const : ["R", R0] as const);
/** The node of a hand-encoded expression at an array path (11 §2). */
const atPath = (h: string, path: readonly number[]) => path.reduce((x, k) => arrayItems(x)[k]!, h);

describe("§37: a → f under use and quo", () => {
  test("use: C hits (0,3), (0,4), (1,3), (1,4); M and P hit 0 and 1; the role item is 2 in C and 0 in M and P; both components of each hit", () => {
    const x = paths(CASES["use v1"]);
    const e = x.pairAt("a", "f");
    const j = x.judgment("a", "f");
    const c = calculationCorrelate(x.calc, 0, e, 0, 0)!;
    assert.deepEqual(c.combinations, [[0, 3], [0, 4], [1, 3], [1, 4]]);
    assert.deepEqual([calculationSite(x.calc, 0, e, 1, 0), calculationSite(x.calc, 0, e, 1, 1)],
      [{ kind: "matching", hits: [0, 1] }, { kind: "pointer", hits: [0, 1] }]);
    assert.deepEqual(calculationSite(x.calc, 0, e, 0, 0).kind, "correlate");
    // The role condition is written item 2 of C's Set and item 0 of M's and P's.
    // [form, predicate index in the form, test, site, coordinates of a hit, role item]
    const forms = [[C_FORM(), 4, 0, 0, [0, 3], 2], [M_FORM(), 1, 1, 0, [0], 0], [P_FORM(), 1, 1, 1, [0], 0]] as const;
    for (const [form, at, t, site, hit, item] of forms) {
      for (const ins of [opened(calculationSiteItems(x.calc, 0, e, t, site, "predicate", hit), "calculation"), opened(judgmentSiteItems(j, t, site, "predicate", hit), "run")]) {
        assert.deepEqual(ins.site(0).path, [1, 2]);
        assert.equal(atPath(form, [at, ...ins.site(0).path, 2, item]), ROLE_PREFIX(), "the written role condition");
        assert.deepEqual(ins.items(0, 0), Array.from({ length: ins.site(0).items }, (_, k) => k), "every item true at a hit");
      }
    }
    // Both components of each hit: the source row (with copies in L and R, each a signed answer) and the grant row.
    const evidenceAt = evidenceOf(x.items);
    for (const [i, g] of c.combinations) {
      const row = calculationSourceRow(x.calc, 0, c.read, i);
      assert.deepEqual(row.contributors.map(({ use }) => calculationSourceUse(x.calc, use).member), [0, 1]);
      for (const { use } of row.contributors) {
        const u = calculationSourceUse(x.calc, use);
        const [name, h] = store(u.member);
        evidenceAt(u.entry, name, qPtr(h, REF.a!), pointersAt(h, "a").resp);
      }
      assert.equal(arrayItems(arrayItems(pair(row.pointer))[1]!)[3], tx("uses"));
      assert.equal(arrayItems(pair(opened(calculationSiteItems(x.calc, 0, e, 0, 0, "F", [g]), "F").collection(0)!))[1], ar(ar(bs(REF.f!))));
      assert.deepEqual(judgmentSiteItems(j, 0, 0, "predicate", [i, g])!.items(0, 0), [0, 1, 2, 3]);
    }
    // Members 0 and 1 (uses, authored positions 0 and 1): each from the incoming answers of L and R.
    for (const mm of [0, 1]) {
      for (const { use } of calculationMember(x.calc, 0, e, mm).contributors) {
        const u = calculationIncomingUse(x.calc, use);
        const [name, h] = store(u.member);
        evidenceAt(u.entry, name, qIn(h, "uses", REF.f!), incomingAt(h, "uses", REF.f!).resp);
      }
    }
    // Source row 2 is the Occurrence: P gives [true, false] under use.
    assert.deepEqual(opened(calculationSiteItems(x.calc, 0, e, 1, 1, "predicate", [2]), "P").elements(0), [1, 0]);
    assert.deepEqual(opened(judgmentSiteItems(j, 1, 1, "predicate", [2]), "P").elements(0), [1, 0]);
  });

  test("quo: C hits (3,3) and (3,4), M hits member 2 and P source row 3, all authored position 2; each copy leads to its component answer", () => {
    const x = paths(CASES["quo v1"]);
    const e = x.pairAt("a", "f");
    const j = x.judgment("a", "f");
    const c = calculationCorrelate(x.calc, 0, e, 0, 0)!;
    assert.deepEqual([c.combinations, calculationHits(x.calc, 0, e, 1, 0), calculationHits(x.calc, 0, e, 1, 1)], [[[3, 3], [3, 4]], [2], [3]]);
    const position = (v: Value) => parseInt(arrayItems(arrayItems(arrayItems(pair(v))[1]!)[1]!)[0]!, 16);
    assert.equal(position(calculationSourceRow(x.calc, 0, c.read, 3).pointer), 2);
    assert.equal(position(calculationMember(x.calc, 0, e, 2).pointer), 2);
    // Each copy of source row 3 and of member 2 leads to its component's signed answer.
    const evidenceAt = evidenceOf(x.items);
    for (const { use } of calculationSourceRow(x.calc, 0, c.read, 3).contributors) {
      const u = calculationSourceUse(x.calc, use);
      const [name, h] = u.member === 0 ? ["L", L0] as const : ["R", R0] as const;
      evidenceAt(u.entry, name, qPtr(h, REF.a!), pointersAt(h, "a").resp);
    }
    for (const { use } of calculationMember(x.calc, 0, e, 2).contributors) {
      const u = calculationIncomingUse(x.calc, use);
      const [name, h] = u.member === 0 ? ["L", L0] as const : ["R", R0] as const;
      evidenceAt(u.entry, name, qIn(h, "quotes", REF.f!), incomingAt(h, "quotes", REF.f!).resp);
    }
    // Source row 2, the Occurrence: P gives [false, false] under quo.
    assert.deepEqual(opened(calculationSiteItems(x.calc, 0, e, 1, 1, "predicate", [2]), "P").elements(0), [0, 0]);
    assert.deepEqual(opened(judgmentSiteItems(j, 1, 1, "predicate", [2]), "P").items(0, 0), [0, 1]);
  });

  test("the selector traces to parameter 4 of the received Basis on the calculation and to the bound argument on the run", () => {
    const x = paths(CASES["use v1"]);
    const arg = calculationArgument(x.calc, 0, 4);
    assert.ok(arg.present);
    assert.equal(pair(arg.value), roleHex("use", "v1"));
    assert.equal(arrayItems(arrayItems(x.items.basis)[6]!)[4], ar("04", roleHex("use", "v1")));
    assert.equal(pair(runArgument(x.run, 4)), roleHex("use", "v1"));
  });
});

// ---------------------------------------------------------------------------------------------
// Substitutions, controls and withheld deliveries

describe("§37: substituted Bases", () => {
  test("the v2 Basis under the use v1 question: every result calculates; verification fails at Basis octet 1,007 after 14,448 equal evaluation octets", () => {
    const v1 = report(CASES["use v1"]).items;
    const v2 = report(CASES["use v2"]).items;
    assert.equal(stage(v2.basis, GRAPH), "pass");
    const calc = calculated(v2.basis, GRAPH);
    const m = roleModel(CASES["use v1"]);
    assert.deepEqual(checkSide(calculationRuleSide(calc), m), checkSide(runRuleSide(report(CASES["use v1"]).run), m));
    // The Basis prefix by hand: 66 octets through the arguments header, then the five entries.
    const top = arrayItems(v1.basis);
    assert.equal(1 + top.slice(0, 6).reduce((n, h) => n + unhex(h).length, 0) + 1, 66);
    const entries = arrayItems(top[6]!).map((h) => unhex(h).length);
    assert.deepEqual(entries, [50, 30, 830 - 28 + 2, 38, 19]);
    assert.equal(unhex(grantsHex()).length + 2, 804, "the grants entry: ordinal, then discovery §19's grants pair");
    // The two Bases first differ in the version's last character, at octet 1,007 counting from one.
    const [a, b] = [unhex(v1.basis), unhex(v2.basis)];
    const first = a.findIndex((x, i) => x !== b[i]);
    assert.deepEqual([first + 1, a[first], b[first]], [1007, 0x31, 0x32]);
    // Verification under the original question: two item comparisons over 14,448 + 1,007 octets.
    const meter = new VerifyWork();
    const claim = claimOf(v1.evaluation, v2.basis, v1.invocation);
    assert.equal(claim.replay, roleReplay(v1.evaluation, v2.basis));
    const t = transport([...storesPair()], ["L", "R"], claim.evaluation);
    const r = verifyClaim(claim, roleInputs(CASES["use v1"]), { rosters: t.rosters, bodies: t.bodies, held: t.held, meter });
    assert.equal(r.r.ok, false);
    assert.deepEqual([meter.comparisons, meter.comparedOctets], [2, 15455]);
  });

  test("the complete quo v1 Basis under the use v1 question: the quotes decisions and item links calculate; verification fails", () => {
    const use = report(CASES["use v1"]).items;
    const quo = report(CASES["quo v1"]).items;
    // Calculate the use Basis first: nothing of it may carry over to the quo calculation.
    const first = calculated(use.basis, GRAPH);
    assert.deepEqual([0, 1].map((s) => calculationHits(first, 0, 0, 1, s)), [[0, 1], [0, 1]]);
    const calc = calculated(quo.basis, GRAPH);
    assert.deepEqual([0, 1].map((s) => calculationHits(calc, 0, 0, 1, s)), [[2], [3]], "the quotes hits at a → f");
    assert.deepEqual(calculationCorrelate(calc, 0, 0, 0, 0)!.combinations, [[3, 3], [3, 4]]);
    const m = roleModel(CASES["quo v1"]);
    assert.deepEqual(checkSide(calculationRuleSide(calc), m), positionsModel({ role: "quotes" }));
    assert.equal(verifyRole(claimOf(use.evaluation, quo.basis, use.invocation), CASES["use v1"]).r.ok, false);
  });
});

describe("§37: the empty stem and Use", () => {
  test("v1 and the empty stem: both roles pass; at a → f each of C, M and P hits the union of the use and quo hits; X is unchanged", () => {
    const union = (xs: number[][], ys: number[][]) => [...xs, ...ys].map((p) => JSON.stringify(p)).filter((v, i, all) => all.indexOf(v) === i).map((v) => JSON.parse(v) as number[]).sort((p, q) => p[0]! - q[0]! || (p[1] ?? 0) - (q[1] ?? 0));
    const hitsOf = (o: RoleRun) => {
      const x = paths(o);
      const e = x.pairAt("a", "f");
      return {
        C: calculationCorrelate(x.calc, 0, e, 0, 0)!.combinations,
        M: calculationHits(x.calc, 0, e, 1, 0).map((h) => [h]),
        P: calculationHits(x.calc, 0, e, 1, 1).map((h) => [h]),
        X: calculationHits(x.calc, 0, e, 1, 2),
      };
    };
    /** The hits at a → f by the hand model alone: C combinations, M members, P source rows, X grants. */
    const modelHits = (o: RoleRun) => {
      const p = roleModel(o).find((x) => x.source === "a" && x.target === "f")!;
      const all = (e: { items: readonly boolean[] }) => e.items.every((b) => b);
      return { C: p.C.filter(all).map((e) => [...e.at]), M: p.M.flatMap((e, k) => (all(e) ? [[k]] : [])), P: p.P.filter(all).map((e) => [...e.at]),
        X: p.X.filter(all).map((e) => e.at[0]!) };
    };
    const four: RoleRun[] = [CASES["use v1"], CASES["quo v1"], { stem: "", version: "v1" }, { stem: "Use", version: "v1" }];
    for (const o of four) assert.deepEqual(hitsOf(o), modelHits(o), JSON.stringify(o.stem));
    assert.deepEqual(modelHits({ stem: "", version: "v1" }), { C: [[0, 3], [0, 4], [1, 3], [1, 4], [3, 3], [3, 4]], M: [[0], [1], [2]], P: [[0], [1], [3]], X: [3, 4] });
    const [use, quo, empty, upper] = four.map(hitsOf);
    for (const k of ["C", "M", "P"] as const) assert.deepEqual(empty![k], union(use![k], quo![k]), k);
    assert.deepEqual([empty!.X, upper!.X, quo!.X], [use!.X, use!.X, use!.X]);
    // "Use": no form hits anywhere.
    const x = paths({ stem: "Use", version: "v1" });
    for (let row = 0; row < 5; row += 1) {
      const e = calculationDecision(x.calc, 0, row);
      assert.deepEqual(calculationCorrelate(x.calc, 0, e, 0, 0)!.combinations, []);
      assert.deepEqual([calculationHits(x.calc, 0, e, 1, 0), calculationHits(x.calc, 0, e, 1, 1)], [[], []]);
    }
    assert.deepEqual(upper!.C, []);
  });
});

describe("§37: withheld deliveries and a wrong selector", () => {
  test("withhold L's pointers(a) or its empty pointers(b): verification breaks and a fresh run is incomplete at instructions[0]", () => {
    const x = report(CASES["use v1"]).items;
    for (const letter of ["a", "b"]) {
      const vary = (s: Record<string, Store>) => withhold(s.L!, qPtr(L0, REF[letter]!), pointersAt(L0, letter).resp, pointersAt(L0, letter).bodies);
      assert.equal(verifyRole(claimOfItems(x), { ...CASES["use v1"], vary }).r.ok, false, letter);
      assert.equal(refusal(roleRun({ ...CASES["use v1"], vary }).r.outcome), 'incomplete [["instructions",0]]', letter);
    }
  });
  test("the locator selector replaced by role: invalid-program at instructions[0] before any request, standalone and resolved", () => {
    const bad = roleSeries("role");
    assert.equal(refusal(checkProgram(unhex(bad))), 'invalid-program [["instructions",0]]');
    assert.equal(refusal(resolveProgram(unhex(sha(bad)), table([bad]).lookup)), 'invalid-program [["instructions",0]]');
    // A run cannot even select it, so no route is reached.
    assert.throws(() => roleRun({ ...CASES["use v1"], program: bad }), /invalid-program/);
  });
});

function storesPair(): Store[] {
  const s = storesOf();
  return [s.L, s.R];
}
