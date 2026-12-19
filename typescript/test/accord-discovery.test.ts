// Slice 3.49 (docs/alg2/3-49-program-correlate.md), evidence 2: vectors/alg2/discovery.md §20 run as a
// pinned program with the three slots S, H and P of §16 and the source reads of §18. The relation
// operand ["grants"] is a relation parameter. Every expected key, group, hit and output comes from the
// hand model of ./accord-fixture.ts (restated from §20's tables) and is checked against §20's published
// digests: the four concatenations and the quotes outputs. The variations and the failure table run
// with real addresses; symbolic identity collisions stay with the supplied path of slice 3.38
// (./correlate.test.ts), as in 3.48.
//
// Approximation: §20's "local judgment before consistency checking" for the pointers(a) omissions is
// not observable on a program run, which refuses incomplete before any result; it stays with the
// supplied path of 3.38. Here the program run checks the refusal and the hand model the local hits.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { correctionJudgment, correctionSourceRead, correctionSources, inspectCorrection } from "../src/correct.ts";
import { checkProgram, runCorrection, runProgramSlots, runResults, type ProgramRun } from "../src/program.ts";
import {
  encodeValue, inspectValue, judgmentCorrelate, judgmentCorrelatePointer, judgmentCorrelateRow, judgmentPair, makeValue, sourcePointer, ValueWork,
  type CorrelateFields, type RuleJudgment, type Value, type ValueInput, type ValueType,
} from "../src/value.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { refusal } from "./restrictions-helpers.ts";
import {
  ACCORD_FORM, ar, c, clean, decisionRows, f, a, b, d, G_ROWS, G_T, hex, I_T, K, model, R_T, REF, ruleOf, sha, T_T, tx, unhex, type Model,
} from "./accord-fixture.ts";
import {
  both, BODY, causesHex, CAUSES_T, decisionsHex, lab, L0, survivorsHex, NEG_EMPTY, NOTE1, NOTE2, offer, offerFresh, pointerOrder, PTR_MISS, qIn, qPtr, R0, SPEC, stipulated, visitedAt,
  withhold, withheldLQ, type Lab, type Vary,
} from "./rows-fixture.ts";
import { pointer, POINTER_T, REF_KEY_T, refKey, response, row } from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// The program: D, roles, grants, K and role; slots S, H and P; one correction; its three ports.

const FALSE = X.literal("00", "f4");
const RULE20 = ruleOf([[ACCORD_FORM(), "suppress"]], "dispute");
const programOf = (rule: string) => clean(program({
  params: [decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("grants", "relation", G_T), decl.param("K", "value", "07"),
    decl.param("role", "value", "02")],
  slots: [decl.slot("S"), decl.slot("H"), decl.slot("P")],
  instructions: [decl.ins("fix", ar(tx("correct"), opd("D"), tx("S"), opd("roles"), tx("H"), tx("P"), rule))],
  outputs: [decl.out("survivors", I_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")), decl.out("decisions", T_T, opd("fix", "decisions"))],
}));
const planOf = (h: string) => {
  const r = checkProgram(unhex(h));
  assert.ok(r.ok, refusal(r));
  return r.plan;
};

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
const rolesOf = (rs: readonly string[] = ["quotes", "uses"]) => make(T_SET({ kind: "record", fields: [["role", { kind: "text" }]] }), rs.map((x) => [["role", { kind: "text", value: x }]]));
const keyOf = (k: string) => make({ kind: "key" }, { kind: "key", key: unhex(k) });
const textOf = (t: string) => make({ kind: "text" }, { kind: "text", value: t });

interface Go { rule?: string; S?: number[]; vary?: Vary; D?: string[]; rows?: readonly number[]; role?: string; roles?: readonly string[] }
function go(o: Go = {}): { r: ReturnType<typeof runProgramSlots>; x: Lab } {
  const x = lab({ ...(o.S === undefined ? {} : { S: o.S }), ...(o.vary === undefined ? {} : { vary: o.vary }) });
  const r = runProgramSlots(planOf(programOf(o.rule ?? RULE20)),
    [["D", seeds(...(o.D ?? [f]))], ["roles", rolesOf(o.roles)], ["grants", grants(o.rows)], ["K", keyOf(K)], ["role", textOf(o.role ?? "uses")]],
    ["survivors", "causes", "decisions"], null, x.columns, [["S", x.S], ["H", x.H], ["P", x.P]]);
  return { r, x };
}
const ran = (r: ReturnType<typeof runProgramSlots>): ProgramRun => {
  assert.ok(r.ok, refusal(r));
  return r.run;
};
const outputs = (run: ProgramRun) => runResults(run).map((x) => hex(encodeValue(x.value).bytes));
const standalone = (v: Value) => hex(encodeValue(v).bytes);
const check = (h: string, length: number, digest: string) => assert.deepEqual([h.length / 2, sha(h)], [length, digest]);

/** The hand model's judgments by pair, on a run: model pairs in encounter order, judgment by decisions row. */
const judgments = (run: ProgramRun, m: Model) => {
  const step = runCorrection(run, 0, 0);
  assert.ok(step.executed);
  return decisionRows(m).map((row) => correctionJudgment(step.correction, row)!);
};

describe("discovery §20 as a pinned program", () => {
  test("two witnesses at each of two positions: every row's key, group and hits; both bindings; both S orders", () => {
    for (const role of ["uses", "quotes"] as const) {
      for (const S of [[0, 1], [1, 0]]) {
        const m = model({ role, S: S[0] === 0 ? "LR" : "RL" });
        const run = ran(go({ role, S }).r);
        assert.deepEqual(outputs(run), [m.survivors, m.causes, m.decisions], `${role} ${S}`);
        judgments(run, m).forEach((j, e) => {
          const p = m.pairs[e]!;
          assert.deepEqual(judgmentCorrelate(j, 0, 0)!.combinations, p.combinations);
          p.rows.forEach((x, i) => {
            const at = judgmentCorrelatePointer(j, 0, 0, i);
            assert.deepEqual([at.group, at.hits], [x.group, x.hits]);
          });
        });
        const step = runCorrection(run, 0, 0);
        assert.ok(step.executed);
        // Four source reads: a, b, c, d (b, a, c, d reversed); c's read serves both pairs from c.
        assert.equal(correctionSources(step.correction)!.reads, 4);
        assert.deepEqual([0, 1, 2, 3].map((r) => hex(correctionSourceRead(step.correction, r).ref)), m.reads.map((l) => REF[l]!));
      }
    }
  });

  test("§20's table restated: at a → f keep (0,3), (0,4), (1,3), (1,4); row 2 is None; d → c keeps its key on a miss", () => {
    const m = model();
    const af = m.pairs[0]!;
    assert.deepEqual(af.rows.map((r) => [r.position, r.key, r.group, r.hits]), [
      [0, "f", [1, 2, 3, 4], [3, 4]], [1, "f", [1, 2, 3, 4], [3, 4]], [3, null, [], []], [2, "f", [1, 2, 3, 4], []],
    ]);
    assert.deepEqual(m.pairs.map((p) => [p.source, p.target, p.rows.map((r) => r.key)]), [
      ["a", "f", ["f", "f", null, "f"]], ["b", "f", ["f"]], ["c", "a", ["a", "b"]], ["c", "b", ["a", "b"]], ["d", "c", ["c"]],
    ]);
    assert.deepEqual(m.pairs[4]!.rows[0]!.group, []);
    // Both suppressions, three disputes and their effects give §19's three outputs.
    const OUT19 = [
      survivorsHex([f]),
      causesHex([[d, [], []], [a, [c], []], [f, [], [b]], [c, [], [d]], [b, [], [c]]]),
      decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [c, b, "dispute", true], [a, f, "suppress", false], [c, a, "suppress", true]]),
    ];
    assert.deepEqual([m.survivors, m.causes, m.decisions], OUT19);
    // §19's published digests of those outputs, and the uses run gives them.
    check(OUT19[0]!, 76, "7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a");
    check(OUT19[1]!, 394, "b337eadc9769f94f557929ee7500de2320ad8792f4e56f2d645cf0e257062583");
    check(OUT19[2]!, 471, "d6891ad7d0ed66af74a90741cf767e01761a1a8ef31385f1f5ac69bb6724a131");
    assert.deepEqual(outputs(ran(go().r)), OUT19);
  });

  test("the four concatenations agree between both bindings; the quotes outputs at the published digests", () => {
    for (const role of ["uses", "quotes"] as const) {
      const m = model({ role });
      const run = ran(go({ role }).r);
      const js = judgments(run, m);
      // Seven F keys, one per grant row in order, row 0 included (from any judgment's session).
      const F = [0, 1, 2, 3, 4, 5, 6].map((jj) => standalone(judgmentCorrelateRow(js[0]!, 0, 0, jj).key)).join("");
      check(F, 469, "a2781b1e471b10d4fb484594f875d3e0e6b88670e7d4970d4d8a20d972438f3c");
      const E: string[] = [];
      const inputs: string[] = [];
      const predicates: string[] = [];
      js.forEach((j, e) => {
        const site = judgmentCorrelate(j, 0, 0)!;
        const pair = inspectValue(judgmentPair(j));
        m.pairs[e]!.rows.forEach((x, i) => {
          E.push(standalone(judgmentCorrelatePointer(j, 0, 0, i).key));
          const p = inspectValue(sourcePointer(site.source, i));
          inputs.push(standalone(make({ kind: "record", fields: [["p", p.type], ["pair", pair.type]] }, [["p", p.value], ["pair", pair.value]])));
          for (const jj of x.group) {
            const g = inspectValue(judgmentCorrelateRow(j, 0, 0, jj).row);
            predicates.push(standalone(make({ kind: "record", fields: [["g", g.type], ["p", p.type], ["pair", pair.type]] },
              [["g", g.value], ["p", p.value], ["pair", pair.value]])));
          }
        });
      });
      assert.deepEqual([E.length, inputs.length, predicates.length], [10, 10, 20]);
      check(E.join(""), 636, "6578b0d5cb8edbc58a52596aadc6b4b685fc60a14656bc7c78adb86d2316a7f3");
      check(inputs.join(""), 2607, "2ee66c3bc66c2ed1e72c8167047666931002f21a40af34d6d3c5b82e3dbbc170");
      check(predicates.join(""), 8220, "813a09c1595bb3b93561a63928f483c98973631f98f5d698e3c9fbc5a0bf6a0e");
      if (role === "quotes") {
        const out = outputs(run);
        check(out[0]!, 41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b");
        check(out[1]!, 428, "68fb34810c64f828a79d44e22204d526e8d21d65cbf30d93879eb76097cc9c49");
        check(out[2]!, 470, "f94c9d9e93e27d5dab4cbf16759283527fdcbc8e8bc2d4729f1fcc37dc788272");
        assert.deepEqual(out, [m.survivors, m.causes, m.decisions]);
      }
    }
  });
});

describe("discovery §20: one grant, one pointer or one copy fewer", () => {
  /** A fresh complete pointers(a) answer omitting position 0 only. */
  const omitA0 = (s: Record<string, import("./rows-fixture.ts").Store>, who: "L" | "R") => {
    const h = who === "L" ? L0 : R0;
    const rows = SPEC.a!.pointers.map(([role, tgt, ctx], pos) => ({ role, tgt, ctx, pos })).filter((x) => x.pos !== 0).sort(pointerOrder)
      .map((x) => row(refKey(a), pointer(x.ctx, x.pos, a, x.role, x.tgt)));
    offerFresh(s[who]!, qPtr(h, a), response(REF_KEY_T, POINTER_T, rows), [BODY.a!], "02", "02");
  };
  test("remove grant 3: the former grant 4 moves to 3; (0,3) and (1,3) remain; outputs fixed", () => {
    const m = model({ grants: [0, 1, 2, 4, 5, 6] });
    assert.deepEqual(m.pairs[0]!.combinations, [[0, 3], [1, 3]]);
    const run = ran(go({ rows: [0, 1, 2, 4, 5, 6] }).r);
    assert.deepEqual(outputs(run), outputs(ran(go().r)));
    assert.deepEqual(judgmentCorrelate(judgments(run, m)[0]!, 0, 0)!.combinations, [[0, 3], [1, 3]]);
  });
  test("pointers(a) without position 0 at both stores, or at L alone: each refuses incomplete (the omission contradicts a body)", () => {
    // The hand model of the local judgment: without position 0 the union is 1, 3, 2 and the hits (0,3), (0,4).
    const rest = SPEC.a!.pointers.map((_, pos) => pos).filter((pos) => pos !== 0);
    assert.deepEqual(rest, [1, 2, 3]);
    for (const vary of [both((s) => omitA0(s, "L"), (s) => omitA0(s, "R")), (s: Record<string, import("./rows-fixture.ts").Store>) => omitA0(s, "L")] as Vary[]) {
      assert.equal(refusal(go({ vary }).r), 'incomplete [["instructions",0]]');
    }
  });
  test("empty G: all eight source questions are still asked; every key misses; all five disputes act as in §11", () => {
    const { r, x } = go({ rows: [] });
    const run = ran(r);
    const m = model({ grants: [] });
    assert.equal(m.tested, 0);
    assert.deepEqual(outputs(run), [m.survivors, m.causes, m.decisions]);
    assert.equal(outputs(run)[1], causesHex([[d, [], []], [f, [], [b, a]], [c, [], [d]], [b, [], [c]], [a, [], [c]]]));
    for (const letter of ["a", "b", "c", "d"]) {
      for (const h of [L0, R0]) assert.ok(x.log.some((e) => e.kind === "answer" && e.arg === qPtr(h, REF[letter]!)), `pointers(${letter})`);
    }
    const step = runCorrection(run, 0, 0);
    assert.ok(step.executed);
    for (let row = 0; row < 5; row += 1) {
      const j: RuleJudgment = correctionJudgment(step.correction, row)!;
      const site: CorrelateFields = judgmentCorrelate(j, 0, 0)!;
      assert.equal(site.size, 0);
      for (let i = 0; i < site.sources; i += 1) assert.deepEqual(judgmentCorrelatePointer(j, 0, 0, i).group, []);
    }
  });
  test("only quotes incoming, role still uses: a → f and b → f alone; the four hits at a → f still suppress f", () => {
    const run = ran(go({ roles: ["quotes"] }).r);
    const step = runCorrection(run, 0, 0);
    assert.ok(step.executed);
    assert.equal(inspectCorrection(step.correction).pairs, 2);
    assert.equal(outputs(run)[0], survivorsHex([]));
    let found = false;
    for (let row = 0; row < 2; row += 1) {
      const site: CorrelateFields = judgmentCorrelate(correctionJudgment(step.correction, row)!, 0, 0)!;
      if (site.combinations.length > 0) {
        found = true;
        assert.deepEqual(site.combinations, [[0, 3], [0, 4], [1, 3], [1, 4]]);
      }
    }
    assert.ok(found);
  });
});

describe("discovery §20: which failure hides the conflict? (real addresses)", () => {
  const notesAtC: Vary = (s) => offer(s.R!, qIn(R0, "quotes", c), stipulated(qIn(R0, "quotes", c), NEG_EMPTY), NEG_EMPTY, [NOTE1, NOTE2]);
  const withheldRc: Vary = (s) => withhold(s.R!, qPtr(R0, c), PTR_MISS);
  const qualLc: Vary = (s) => offerFresh(s.L!, qPtr(L0, c), pointersOf("c", [0, 1]), [BODY.c!], "02", "02");
  const MATCH_FALSE = ruleOf([[ACCORD_FORM(), "suppress"], [ar(tx("matching"), FALSE), "ignore"]], "dispute");
  /** L's pointers(c) answer holding only the given authored positions. */
  function pointersOf(letter: string, keep: readonly number[]): string {
    const r = REF[letter]!;
    const rows = SPEC[letter]!.pointers.map(([role, tgt, ctx], pos) => ({ role, tgt, ctx, pos })).filter((x) => keep.includes(x.pos)).sort(pointerOrder)
      .map((x) => row(refKey(r), pointer(x.ctx, x.pos, r, x.role, x.tgt)));
    return response(REF_KEY_T, POINTER_T, rows);
  }
  const ROWS: { name: string; vary: Vary; rule?: string; D?: string[]; visitC: boolean }[] = [
    { name: "withhold L's incoming quotes at f", vary: withheldLQ, visitC: true },
    { name: "same, add a last matching(literal false) test", vary: withheldLQ, rule: MATCH_FALSE, visitC: false },
    { name: "withhold R's empty pointers(c)", vary: withheldRc, visitC: false },
    { name: "same, also seed c", vary: withheldRc, D: [f, c], visitC: true },
    { name: "L's qualification 2 only at pointers(c)", vary: qualLc, visitC: true },
  ];
  for (const S of [[0, 1], [1, 0]]) {
    test(`S = ${S.map((i) => "LR"[i]).join(",")}: each change refuses incomplete; c is visited exactly as stated`, () => {
      for (const x of ROWS) {
        const { r, x: l } = go({ S, vary: both(notesAtC, x.vary), ...(x.rule === undefined ? {} : { rule: x.rule }), ...(x.D === undefined ? {} : { D: x.D }) });
        assert.equal(refusal(r), 'incomplete [["instructions",0]]', x.name);
        assert.equal(visitedAt(l.log as never, "c"), x.visitC, `${x.name}: visit c`);
      }
      // Even when the matching test blocks judgment, the pointers of a and b are asked.
      const { x: l } = go({ S, vary: both(notesAtC, withheldLQ), rule: MATCH_FALSE });
      for (const letter of ["a", "b"]) assert.ok(l.log.some((e) => e.kind === "answer" && [qPtr(L0, REF[letter]!), qPtr(R0, REF[letter]!)].includes(e.arg)), letter);
    });
  }

  test("seed a alone, ignore on the form, otherwise suppress: c → a ignored and the run succeeds; three changes reach or block c", () => {
    const rule = ruleOf([[ACCORD_FORM(), "ignore"]], "suppress");
    const full = go({ D: [a], rule, vary: notesAtC });
    assert.equal(refusal(full.r), "ok");
    assert.equal(visitedAt(full.x.log as never, "c"), false);
    // L commits to omitting only position 0 at pointers(c): the remaining row points to b; c → a is suppressed and c visited.
    const omit: Vary = (s) => offerFresh(s.L!, qPtr(L0, c), pointersOf("c", [1]), [BODY.c!]);
    const empty: Vary = (s) => offerFresh(s.L!, qPtr(L0, c), PTR_MISS, []);
    for (const [name, vary, visit] of [["omit position 0", omit, true], ["commit to empty", empty, true], ["withhold R's empty", withheldRc, false]] as const) {
      const { r, x } = go({ D: [a], rule, vary: both(notesAtC, vary) });
      assert.equal(refusal(r), 'incomplete [["instructions",0]]', name);
      assert.equal(visitedAt(x.log as never, "c"), visit, `${name}: visit c`);
    }
  });
});

describe("hand model controls", () => {
  test("the pointer order of a's union: 0, 1, 3, 2 (context None first, then context, then position)", () => {
    const order = SPEC.a!.pointers.map(([, , ctx], pos) => ({ pos, ctx })).sort(pointerOrder).map((x) => x.pos);
    assert.deepEqual(order, [0, 1, 3, 2]);
    assert.deepEqual(model().pairs[0]!.rows.map((r) => r.position), [0, 1, 3, 2]);
  });
});
