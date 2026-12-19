// Slice 3.48 (docs/alg2/3-48-program-grants.md), evidence 3: vectors/alg2/discovery.md §19 run as a
// pinned program. The relation operand ["grants"] is a relation parameter of the program; the slots
// S, H and P are bound to §16's columns. Every expected group, hit, visit order and output is the
// 3.37 hand derivation from the §§8, 11, 16 and 19 tables, restated below; the three standalone
// outputs are checked against §19's published digests. The missing-answer table runs with real
// addresses; symbolic identity collisions stay with the supplied path (./earlier-rows.test.ts).

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { correctionJudgment, correctionOccurrences, correctionRow, correctionVisit, inspectCorrection } from "../src/correct.ts";
import { checkProgram, programInstruction, runCorrection, runExistsOperand, runProgramSlots, runResults, type ProgramRun } from "../src/program.ts";
import {
  encodeValue, inspectValue, judgmentPair, type RuleJudgment, judgmentExists, judgmentExistsRow, judgmentSite, judgmentSiteKind, makeValue, rulePair, ValueWork, type Value, type ValueInput,
  type ValueType,
} from "../src/value.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { refusal } from "./restrictions-helpers.ts";
import { EXISTS, FALSE, G_T, I_T, R_T, T_T, TRUE } from "./grants-fixture.ts";
import {
  G_ROWS, ar, bs, both, causesHex, CAUSES_T, clean, decisionsHex, hex, J, K, lab, nameOf, notesAtA, proofAsked, qualLP, REF, sha, survivorsHex, tx,
  unhex, visitedAt, withheldLP, withheldLQ, type Lab, type Vary,
} from "./rows-fixture.ts";

const { f, a, b, c, d } = REF as Record<"f" | "a" | "b" | "c" | "d", string>;

// ---------------------------------------------------------------------------------------------
// The program: D, roles, grants and K; slots S, H and P; one correction; its three ports.

const rowField = (n: string) => X.field(X.row, n);
const gField = (n: string) => X.field(rowField("g"), n);
const pairField = (n: string) => X.field(rowField("pair"), n);
/** §19 test 0 and test 1's exists, each over ["grants"]. */
const EX0 = (signers = gField("sourceSigners")) =>
  EXISTS(opd("grants"), rowField("source"), rowField("ref"), X.bin("and", X.bin("eq", gField("target"), pairField("target")), X.bin("member", X.param("K"), signers)));
const EX1 = EXISTS(opd("grants"), rowField("target"), rowField("target"), X.bin("eq", gField("ref"), pairField("source")));
const ruleOf = (tests: readonly (readonly [string, string])[], fallback = "dispute") => ar(ar(...tests.map(([e, x]) => ar(e, tx(x)))), tx(fallback));
const RULE19 = ruleOf([[EX0(), "suppress"], [X.bin("and", FALSE, EX1), "ignore"]]);
const programOf = (rule: string) => clean(program({
  params: [decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("grants", "relation", G_T), decl.param("K", "value", "07")],
  slots: [decl.slot("S"), decl.slot("H"), decl.slot("P")],
  instructions: [decl.ins("fix", ar(tx("correct"), opd("D"), tx("S"), opd("roles"), tx("H"), tx("P"), rule))],
  outputs: [
    decl.out("survivors", I_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")),
    decl.out("decisions", T_T, opd("fix", "decisions")),
  ],
}));
const planOf = (h: string) => {
  const r = checkProgram(unhex(h));
  assert.ok(r.ok, refusal(r));
  return r.plan;
};

// ---------------------------------------------------------------------------------------------
// Arguments

const T_SET = (of: ValueType): ValueType => ({ kind: "set", of });
const G_TY: ValueType = T_SET({ kind: "record", fields: [["ref", { kind: "ref" }], ["sourceSigners", T_SET({ kind: "key" })], ["target", { kind: "ref" }]] });
function make(type: ValueType, input: unknown): Value {
  const r = makeValue(type, input as ValueInput, new ValueWork());
  assert.ok(r.ok, "fixture value");
  return r.value;
}
const refIn = (h: string) => ({ kind: "ref", address: unhex(h) });
const grants = (rows: readonly number[] = [0, 1, 2, 3, 4, 5, 6]) => make(G_TY, rows.map((i) => {
  const [r, ks, t] = G_ROWS[i]!;
  return [["ref", refIn(r)], ["sourceSigners", ks.map((k) => ({ kind: "key", key: unhex(k) }))], ["target", refIn(t)]];
}));
const seeds = (...refs: string[]) => make(T_SET({ kind: "record", fields: [["ref", { kind: "ref" }]] }), refs.map((h) => [["ref", refIn(h)]]));
const ROLES = () => make(T_SET({ kind: "record", fields: [["role", { kind: "text" }]] }), ["quotes", "uses"].map((x) => [["role", { kind: "text", value: x }]]));
const keyOf = (k: string) => make({ kind: "key" }, { kind: "key", key: unhex(k) });

interface Go { rule?: string; S?: number[]; vary?: Vary; D?: string[]; rows?: readonly number[]; K?: string }
function go(o: Go = {}): { r: ReturnType<typeof runProgramSlots>; x: Lab } {
  const x = lab({ ...(o.S === undefined ? {} : { S: o.S }), ...(o.vary === undefined ? {} : { vary: o.vary }) });
  const r = runProgramSlots(planOf(programOf(o.rule ?? RULE19)),
    [["D", seeds(...(o.D ?? [f]))], ["roles", ROLES()], ["grants", grants(o.rows)], ["K", keyOf(o.K ?? K)]],
    ["survivors", "causes", "decisions"], null, x.columns, [["S", x.S], ["H", x.H], ["P", x.P]]);
  return { r, x };
}
const ran = (r: ReturnType<typeof runProgramSlots>): ProgramRun => {
  assert.ok(r.ok, refusal(r));
  return r.run;
};
const outputs = (run: ProgramRun) => runResults(run).map((x) => hex(encodeValue(x.value).bytes));

// ---------------------------------------------------------------------------------------------
// Hand derivations (3.37, restated)

const TABLE: Record<string, { g0: number[]; h0: number[]; g1: number[]; h1: number[]; row: number }> = {
  "a>f": { g0: [2, 3, 4], h0: [3, 4], g1: [1, 2, 3, 4], h1: [2, 3, 4], row: 3 },
  "b>f": { g0: [1], h0: [], g1: [1, 2, 3, 4], h1: [1], row: 0 },
  "c>a": { g0: [5, 6], h0: [6], g1: [6], h1: [6], row: 4 },
  "c>b": { g0: [5, 6], h0: [], g1: [5], h1: [5], row: 2 },
  "d>c": { g0: [], h0: [], g1: [], h1: [], row: 1 },
};
/** Test 0 wins at a → f and c → a; the fallback disputes elsewhere. */
const OUT19 = [
  survivorsHex([f]),
  causesHex([[d, [], []], [a, [c], []], [f, [], [b]], [c, [], [d]], [b, [], [c]]]),
  decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [c, b, "dispute", true], [a, f, "suppress", false], [c, a, "suppress", true]]),
];
const PUBLISHED = [
  [76, "7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a"],
  [394, "b337eadc9769f94f557929ee7500de2320ad8792f4e56f2d645cf0e257062583"],
  [471, "d6891ad7d0ed66af74a90741cf767e01761a1a8ef31385f1f5ac69bb6724a131"],
] as const;
/** §11 under dispute: all five act. */
const OUT_DISPUTE = [
  survivorsHex([f]),
  causesHex([[d, [], []], [f, [], [b, a]], [c, [], [d]], [b, [], [c]], [a, [], [c]]]),
  decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [a, f, "dispute", true], [c, b, "dispute", true], [c, a, "dispute", true]]),
];
const visits = (run: ProgramRun) => {
  const c = runCorrection(run, 0, 0);
  assert.ok(c.executed);
  return Array.from({ length: inspectCorrection(c.correction).visits }, (_, i) => nameOf(hex(correctionVisit(c.correction, i))));
};
const judgmentAt = (run: ProgramRun, row: number) => {
  const c = runCorrection(run, 0, 0);
  assert.ok(c.executed);
  return correctionJudgment(c.correction, row)!;
};

describe("discovery §19 as a pinned program", () => {
  test("the published outputs; every pair's groups, hits and decisions row; both S orders; the operand is the parameter", () => {
    OUT19.forEach((h, i) => assert.deepEqual([unhex(h).length, sha(h)], PUBLISHED[i]));
    for (const S of [[0, 1], [1, 0]]) {
      const run = ran(go({ S }).r);
      assert.deepEqual(outputs(run), OUT19);
      assert.deepEqual(visits(run), S[0] === 0 ? ["f", "a", "b", "c", "d"] : ["f", "b", "a", "c", "d"]);
      const G = grants();
      for (const [pair, x] of Object.entries(TABLE)) {
        const j = judgmentAt(run, x.row);
        const e0 = judgmentExists(j, 0, 0)!;
        const e1 = judgmentExists(j, 1, 0)!;
        assert.deepEqual([e0.group, e0.hits, e1.group, e1.hits], [x.g0, x.h0, x.g1, x.h1], `${pair} under S ${S}`);
        // The requested keys: source at test 0, target at test 1, kept on a miss (d and c at d → c).
        const [s, t] = pair.split(">") as [string, string];
        assert.deepEqual([hex(encodeValue(e0.key).bytes), hex(encodeValue(e1.key).bytes)],
          [s, t].map((l) => clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1") + "06" + bs(REF[l]!))));
        assert.equal(e0.rows, e1.rows);
        assert.equal(hex(encodeValue(e0.rows).bytes), hex(encodeValue(G).bytes));
      }
      const op = runExistsOperand(run, 0, 0, 1, 0)!;
      assert.deepEqual([op.operand, op.link], [3, { kind: "parameter", parameter: 2 }]);
      // Grant 0 belongs to neither lookup, yet its row and F key are recorded.
      const row0 = judgmentExistsRow(judgmentAt(run, 3), 0, 0, 0);
      assert.equal(hex(encodeValue(row0.key).bytes), clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1") + "06" + bs(f)));
    }
  });

  test("all seven occurrences and ten links in both directions, and the standalone inputs of §19", () => {
    for (const S of [[0, 1], [1, 0]]) {
      const run = ran(go({ S }).r);
      const step = runCorrection(run, 0, 0);
      assert.ok(step.executed);
      const c = step.correction;
      const { occurrences, links } = inspectCorrection(c);
      assert.deepEqual([occurrences, links], [7, 10]);
      // §11 in §19 pair order. Reversing S exchanges the two components at each role,
      // and exchanges the four-demand visit blocks of a and b.
      const reversed = S[0] === 1;
      const addresses = Object.values(TABLE).map(({ row }) =>
        correctionOccurrences(c, row).map(({ position, links }, occurrence) => [position, links.map(({ demand, row: r }) => {
          assert.deepEqual(correctionRow(c, demand, r), { decision: row, occurrence, position });
          return [demand, r];
        })]));
      assert.deepEqual(addresses, [
        [[0, [[2, 0], [3, 0]]], [1, [[2, 1], [3, 1]]], [2, reversed ? [[0, 1], [1, 0]] : [[0, 0], [1, 1]]]],
        [[0, [[reversed ? 0 : 1, 0]]]], [[0, [[reversed ? 11 : 6, 0]]]],
        [[1, [[reversed ? 7 : 10, 0]]]], [[0, [[reversed ? 14 : 15, 0]]]],
      ]);

      const encode = (v: Value) => hex(encodeValue(v).bytes);
      const check = (h: string, length: number, digest: string) => assert.deepEqual([h.length / 2, sha(h)], [length, digest]);
      const af = judgmentAt(run, 3);
      check(encode(judgmentExists(af, 0, 0)!.rows), 830, "29a11b31c1457e3ecdcc09f54567955cc1f54505db0292c2d099bd65090b337a");
      const keys = Object.values(TABLE).flatMap(({ row }) => [0, 1].map((t) => encode(judgmentExists(judgmentAt(run, row), t, 0)!.key)));
      check(keys.join(""), 640, "19814dd8ea3f05d5952a5158054aacea18726c167b92b3de4738ce4c673112f9");
      const grant = inspectValue(judgmentExistsRow(af, 0, 0, 3).row);
      const pair = inspectValue(judgmentPair(af));
      const env = make({ kind: "record", fields: [["g", grant.type], ["pair", pair.type]] }, [["g", grant.value], ["pair", pair.value]]);
      check(encode(env), 306, "4dda5a60958da3d8753ff61a81eb2f56628023783400e93ff6fe8ba099d70e53");
    }
  });

  test("losing witnesses: without row 3 the hit is [3]; without rows 3 and 4 a disputes f ineffectively", () => {
    const r3 = ran(go({ rows: [0, 1, 2, 4, 5, 6] }).r);
    assert.deepEqual(outputs(r3), OUT19);
    const e = judgmentExists(judgmentAt(r3, 3), 0, 0)!;
    assert.deepEqual([e.group, e.hits], [[2, 3], [3]]);
    const r34 = ran(go({ rows: [0, 1, 2, 5, 6] }).r);
    const out = outputs(r34);
    assert.deepEqual([out[0], out[1]], [OUT19[0], OUT19[1]]);
    // a → f now disputes; a is suppressed by c, so its dispute is ineffective. Typed order: dispute rows first, false before true.
    assert.equal(out[2], decisionsHex([[a, f, "dispute", false], [b, f, "dispute", true], [d, c, "dispute", true], [c, b, "dispute", true], [c, a, "suppress", true]]));
  });

  test("changed Key: with K bound to J, a and b suppress f, c disputes a and suppresses b; no seed survives", () => {
    const run = ran(go({ K: J }).r);
    const out = outputs(run);
    assert.equal(out[0], survivorsHex([]));
    // Effective causes: f suppressed by a (b's suppression fails with b), b suppressed by c, c disputed by d, a disputed by c.
    assert.equal(out[2], decisionsHex([
      [d, c, "dispute", true], [c, a, "dispute", true], [b, f, "suppress", false], [a, f, "suppress", true], [c, b, "suppress", true],
    ]));
    const hits = (row: number) => judgmentExists(judgmentAt(run, row), 0, 0)!.hits;
    // Rows after standing: dispute d→c 0, c→a 1, suppress b→f 2, a→f 3, c→b 4.
    assert.deepEqual([hits(3), hits(2), hits(1), hits(4)], [[2, 3], [1], [], [5]]);
  });

  test("empty G: every requested key misses; all five disputes act as in §11", () => {
    const run = ran(go({ rows: [] }).r);
    assert.deepEqual(outputs(run), OUT_DISPUTE);
    assert.deepEqual([unhex(OUT_DISPUTE[1]!).length, sha(OUT_DISPUTE[1]!)], [428, "0a780e860d775a5d9150d34d7943d1c451c92bd5aac114059375f401becfcba1"]);
    assert.deepEqual([unhex(OUT_DISPUTE[2]!).length, sha(OUT_DISPUTE[2]!)], [469, "7e8877a43a92c4cf34f7c5bee3464b1ba997c7656841cfb6c95453eee376859b"]);
    for (let row = 0; row < 5; row += 1) {
      const j = judgmentAt(run, row);
      assert.deepEqual([judgmentExists(j, 0, 0)!.group, judgmentExists(j, 1, 0)!.group], [[], []]);
    }
  });

  test("unmasked second test: b → f is ignored and b never visited; with b as a seed, c → b is judged and test 1 wins", () => {
    const rule = ruleOf([[EX0(), "suppress"], [EX1, "ignore"]]);
    const run = ran(go({ rule }).r);
    assert.deepEqual(visits(run), ["f", "a", "c", "d"]);
    const fix = runCorrection(run, 0, 0);
    assert.ok(fix.executed);
    assert.equal(inspectCorrection(fix.correction).pairs, 4);
    const withB = ran(go({ rule, D: [f, b] }).r);
    assert.ok(visits(withB).includes("b"));
    let found = false;
    const cc = runCorrection(withB, 0, 0);
    assert.ok(cc.executed);
    for (let row = 0; row < inspectCorrection(cc.correction).pairs; row += 1) {
      const j: RuleJudgment = correctionJudgment(cc.correction, row)!;
      const src = hex(encodeValue(judgmentExists(j, 0, 0)!.key).bytes).slice(-64);
      const tgt = hex(encodeValue(judgmentExists(j, 1, 0)!.key).bytes).slice(-64);
      if (src === c && tgt === b) {
        found = true;
        assert.deepEqual(judgmentSite(j, 1, 0), { matched: true, witnesses: [5] });
      }
    }
    assert.ok(found, "c → b is a candidate again");
    // At d → c neither test wins in either run: the fallback disputes.
  });
});

describe("discovery §19: which missing answer matters, with real addresses", () => {
  const PAIR_SIGNERS = ruleOf([[EX0(pairField("sourceSigners")), "suppress"], [X.bin("and", FALSE, EX1), "ignore"]]);
  const MATCH_FALSE = ruleOf([[EX0(), "suppress"], [X.bin("and", FALSE, EX1), "ignore"], [ar(tx("matching"), FALSE), "ignore"]]);
  const ROWS: { name: string; vary: Vary; rule: string; visitA: boolean; ok: boolean; proofs: boolean }[] = [
    { name: "withhold L's incoming quotes at f", vary: withheldLQ, rule: RULE19, visitA: true, ok: false, proofs: false },
    { name: "same, add a last matching(literal false) test", vary: withheldLQ, rule: MATCH_FALSE, visitA: false, ok: false, proofs: false },
    { name: "withhold L's proof at a", vary: withheldLP, rule: RULE19, visitA: true, ok: true, proofs: false },
    { name: "same, pair.sourceSigners in place of g.sourceSigners", vary: withheldLP, rule: PAIR_SIGNERS, visitA: false, ok: false, proofs: true },
    { name: "keep that replacement, L's qualification 2 for proof at a", vary: qualLP, rule: PAIR_SIGNERS, visitA: true, ok: false, proofs: true },
  ];
  for (const S of [[0, 1], [1, 0]]) {
    test(`S = ${S.map((i) => "LR"[i]).join(",")}: outcome, visit of a and proof requests`, () => {
      for (const row of ROWS) {
        const { r, x } = go({ S, vary: both(notesAtA, row.vary), rule: row.rule });
        assert.equal(refusal(r), row.ok ? "ok" : 'incomplete [["instructions",0]]', row.name);
        if (r.ok) assert.deepEqual(outputs(r.run), OUT19);
        assert.equal(visitedAt(x.log as never, "a"), row.visitA, `${row.name}: visit a`);
        assert.equal(proofAsked(x.log as never), row.proofs, `${row.name}: proofs`);
      }
    });
  }
});

describe("endpoint selections in E, F and the predicate; three hit domains in one rule", () => {
  const selections = (rule: string) => {
    const p = planOf(programOf(rule));
    return rulePair(programInstruction(p, 0).correct!.rule).endpoints;
  };
  test("E and the predicate select; F and g.* never do; only a selection asks proofs", () => {
    // E on the pair selects sourceSigners; F on the grant selects nothing.
    const inE = ruleOf([[EXISTS(opd("grants"), rowField("sourceSigners"), rowField("sourceSigners"), TRUE), "suppress"]]);
    assert.deepEqual(selections(inE), ["sourceSigners"]);
    // A constant Set(Key) E, the literal {K}, with F = row.sourceSigners on the grant: no endpoint.
    const inF = ruleOf([[EXISTS(opd("grants"), X.literal(ar("0d", "07"), ar(bs(K))), rowField("sourceSigners"), TRUE), "suppress"]]);
    assert.deepEqual(selections(inF), []);
    // Permit's g.sourceSigners in the predicate: none; pair.sourceSigners: one.
    assert.deepEqual(selections(RULE19), []);
    assert.deepEqual(selections(ruleOf([[EX0(pairField("sourceSigners")), "suppress"]])), ["sourceSigners"]);
    for (const [rule, asks] of [[inE, true], [inF, false], [RULE19, false]] as const) {
      const { r, x } = go({ rule });
      assert.ok(r.ok, refusal(r));
      assert.equal(proofAsked(x.log as never), asks);
    }
  });

  test("matching, pointer and exists in one test keep hits in their own domains", () => {
    const rule = ruleOf([[X.bin("or", X.bin("or", ar(tx("matching"), TRUE), ar(tx("pointer"), TRUE)), EX0()), "suppress"]]);
    const run = ran(go({ rule }).r);
    const j = judgmentAt(run, 0);
    assert.deepEqual([0, 1, 2].map((s) => judgmentSiteKind(j, 0, s)), ["matching", "pointer", "exists"]);
    // Every group entry, every source pointer row and the exists hits in G: three different lists.
    const m = judgmentSite(j, 0, 0).witnesses;
    const p = judgmentSite(j, 0, 1).witnesses;
    const e = judgmentSite(j, 0, 2).witnesses;
    assert.ok(m.length > 0 && p.length > 0);
    assert.deepEqual(m, Array.from({ length: m.length }, (_, i) => i));
    assert.deepEqual(p, Array.from({ length: p.length }, (_, i) => i));
    assert.deepEqual(e, judgmentExists(j, 0, 2)!.hits);
  });
});
