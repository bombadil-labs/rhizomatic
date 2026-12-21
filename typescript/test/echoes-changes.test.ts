// Slice 3.62 (docs/alg2/3-62-echoes.md), evidence 1 continued: every change of replay §48. The
// separate holding without a in R, its substituted Basis under the original Evaluation, the omitted
// entry 7 and its withheld delivery, a's removed repeated use, the citations-only selection, the
// conditional cycle, and every static edit of Echoes standalone, resolved, at an idle spare and
// through an import. Expected figures come from §48's text and the hand model of ./echoes-fixture.ts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork, calculationDiscovery, calculationDiscoveryContributors, calculationUses } from "../src/calculation.ts";
import { checkProgram, resolveProgram, runDiscovery, runInstruction, runShared, type ProgramRun } from "../src/program.ts";
import { sharedDiscoveryContributors, sharedDiscoveryDemand, sharedDiscoveryMisses, sharedEntryFields } from "../src/shared.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { claimOfItems, itemsOf } from "./accord-fixture.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { imp, table } from "./calls-fixture.ts";
import { int, rec, tg } from "./hand.ts";
import { incomingAt, L0, qIn, R0, REF, roleKey, RT, storeOf, withhold, type Holdings, type Vary } from "./rows-fixture.ts";
import {
  ar, bs, clean, discoverOp, DISTINCT, ECHOES, ECHOES_IFACE, ECHOES_OUTPUTS, ECHOES_PARAMS, echoes, echoModel, echoRun, emptyRole, hex, I_T, P_T,
  R_T, replayHex, sha, sized, streamHex, tx, unhex, verifyEcho,
} from "./echoes-fixture.ts";
import { calculationPositions, enc, runPositions } from "./echoes-paths.ts";

const GRAPH = graphOf(ECHOES, []);
const ok = (p: ReturnType<typeof echoRun>) => {
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  return p;
};
const runOf = (p: ReturnType<typeof echoRun>): ProgramRun => {
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  return p.r.outcome.run;
};
const ORIGINAL = ok(echoRun());
const X = itemsOf(ORIGINAL);

// R without a, keeping b and d, with fresh evidence for every changed answer.
const R1: Holdings = { ...R0, holds: ["b", "d"], signs: { b: ["K"], d: ["K"] } };
const withoutA: Vary = (s) => {
  s.R = storeOf(R1);
  emptyRole(s);
};
const CHANGED = {
  answer: [202, "5f9039152dd70b4e822aa5f7ef962adba257fc9c40ffa7b2a65e7cbd083c1958"],
  candidates: [839, "39207962cafecdc2af870e58f433a98b0591c17b418db9a83577074ab17c0d6f"],
  invocation: [188, "8cf6a60af0746cb068035b90b528fa7747c21359c2fa889a351d9c3bb96f6774"],
  evaluation: [10447, "73c68aea6c560ad73eaafb590400198d6e4b7be819ebe1ab1629d500b6522788"],
  basis: [5815, "a0fa4f178220962d294630c97ec2afbc4335237c2b5bdefa7f0cade87b4ca27f"],
  replay: [98, "ef944c11d466b174195339858aa957b7fdbac4138f46f29b9e32883062ee1e21"],
} as const;
const CHANGED_POSITIONS = [56, "8851de64fc23bb1f70bc13584b4d003de9b0ecca54857c26575978504367453d"] as const;

/** Replace item i of an array item. */
const replaceItem = (h: string, i: number, x: string) => {
  const items = arrayItems(h);
  items[i] = x;
  return clean(ar(...items));
};
const removeAt = (h: string, i: number) => clean(ar(...arrayItems(h).filter((_, k) => k !== i)));

describe("§48: change the support", () => {
  test("without a in R: the same Answer and Candidates; each of a's positions has only its L copy; 7 copies, 14 misses; R still quotes b at f", () => {
    const p = ok(echoRun({ vary: withoutA }));
    const x = itemsOf(p);
    for (const k of Object.keys(CHANGED) as (keyof typeof CHANGED)[]) assert.deepEqual(sized(x[k]), CHANGED[k], k);
    const m = echoModel(["f"], ["quotes", "uses"], "LR", { R: R1 });
    assert.equal(m.citations.reduce((n, c) => n + c.copies.length, 0), 7);
    assert.equal(m.misses.length, 14);
    for (const c of m.citations.filter((c) => c.hit.ref === "a")) assert.deepEqual(c.copies.map(([d]) => m.demands[d]!.comp), ["L"]);
    assert.deepEqual(m.demands.slice(0, 4).map((d) => [d.role, d.comp, d.rows.map((h) => h.ref)]),
      [["quotes", "L", ["a"]], ["quotes", "R", ["b"]], ["uses", "L", ["a", "a"]], ["uses", "R", []]], "at f only R's uses reply becomes empty");
    const stream = streamHex(m.positions);
    assert.deepEqual(sized(stream), CHANGED_POSITIONS);
    assert.equal(streamHex(runPositions(runOf(p), p.r.links!, x.basis)), stream);
    assert.equal(streamHex(calculationPositions(calculated(x.basis, GRAPH))), stream);
    assert.equal(x.replay, replayHex(x.evaluation, x.basis));
    // The second holding verifies on its own evidence.
    assert.equal(verifyEcho(claimOfItems(x), { vary: withoutA }).r.ok, true);
  });

  test("the second Basis under the original Evaluation: the same results calculate; verification against the original evidence fails", () => {
    const second = itemsOf(ok(echoRun({ vary: withoutA })));
    assert.equal(verifyEcho(claimOfItems(second), { vary: withoutA }).r.ok, true, "the second holding first, independently");
    const calc = calculated(second.basis, GRAPH);
    const d = calculationDiscovery(calc, 0);
    const od = runDiscovery(runOf(ORIGINAL), 0, 0);
    assert.ok(od.executed);
    assert.equal(enc(d.value), enc(od.value), "the same citations");
    assert.equal(d.contributions, 7, "reduced support");
    const claim = { evaluation: X.evaluation, basis: second.basis, invocation: X.invocation, replay: replayHex(X.evaluation, second.basis) };
    const v = verifyEcho(claim);
    assert.equal(v.r.ok, false, "even after recomputing Replay");
    // Where the first difference is detected: one execution and all three assemblies, then the final
    // comparisons stop at the second, the Basis. The lengths differ (6,190 vs 5,815), so no Basis
    // octet is examined. All 10,447 examined octets belong to the equal evaluation.
    assert.deepEqual([v.meter.executions, v.meter.assemblies, v.meter.comparisons, v.meter.comparedOctets], [1, 3, 2, 10447]);
    assert.deepEqual([v.meter.bases.equalities, v.meter.bases.equalityOctets], [1, 0]);
    const own = verifyEcho(claimOfItems(X));
    assert.deepEqual([own.meter.bases.equalities, own.meter.bases.equalityOctets], [1, 6190]);
    assert.deepEqual([own.r.ok, own.meter.comparisons], [true, 3], "a success compares all three items");
    assert.equal(verifyEcho(claim, { vary: withoutA }).r.ok, false, "nor against the second holding's evidence");
  });

  test("entry 7 omitted: the binding checks pass, the calculation stops at use 16, the seventeenth lookup, with no projection", () => {
    const m = echoModel(["f"], ["quotes", "uses"]);
    assert.deepEqual(m.table[7], { comp: "L", role: "quotes", at: "d" });
    assert.equal(m.entryOf[16], 7);
    const requests = arrayItems(X.basis)[9]!;
    const basis = replaceItem(X.basis, 9, removeAt(requests, 7));
    const meter = new CalculationWork();
    assert.equal(stage(basis, GRAPH, meter), "fail", "inputs pass, the calculation fails");
    assert.deepEqual([meter.lookups, meter.misses, meter.discoveryUses, meter.instructions, meter.negatives], [17, 1, 16, 1, 1]);
    const claim = { ...claimOfItems(X), basis, replay: replayHex(X.evaluation, basis) };
    assert.equal(verifyEcho(claim).r.ok, false);
  });

  test("the delivery of entry 7 withheld: a fresh execution is incomplete at instructions[0] with no answer", () => {
    const q = qIn(L0, "quotes", REF.d!);
    const v: Vary = (s) => withhold(s.L!, q, incomingAt(L0, "quotes", REF.d!).resp, []);
    const p = echoRun({ vary: v });
    assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",0]]');
    assert.equal(p.r.basis, null);
    assert.equal(p.r.record, null);
    assert.equal(verifyEcho(claimOfItems(X), { vary: v }).r.ok, false, "withholding the delivery also defeats verification");
  });

  test("one of a's repeated uses removed from the Candidates: calculation and verification fail", () => {
    const cand = arrayItems(X.basis)[11]!;
    const [type, payload] = arrayItems(cand);
    const rows = arrayItems(arrayItems(payload!)[0]!);
    // Result positions 2 (a,0) and 4 (a,1) are a's two uses of f.
    const edited = ar(type!, ar(ar(...rows.filter((_, i) => i !== 4))));
    const basis = replaceItem(X.basis, 11, edited);
    assert.equal(stage(basis, GRAPH), "fail");
    assert.equal(verifyEcho({ ...claimOfItems(X), basis, replay: replayHex(X.evaluation, basis) }).r.ok, false);
  });

  test("citations alone: discovery runs and distinct stays idle; designating citing beside it is invalid-binding at the root", () => {
    const p = ok(echoRun({ answers: ["citations"], candidates: [] }));
    assert.ok(runInstruction(runOf(p), 0).executed);
    assert.deepEqual(runInstruction(runOf(p), 1), { executed: false });
    const bad = echoRun({ answers: ["citations"], candidates: ["citing"] });
    assert.equal(refusal(bad.r.outcome), "invalid-binding []");
    assert.deepEqual(bad.log, [], "before any callback");
    // Both operands of found stay demanded with either empty.
    for (const o of [{ seeds: [] as never[] }, { roles: [] as string[] }]) {
      const r = ok(echoRun({ ...o, answers: ["citations"], candidates: [] }));
      assert.equal(arrayItems(arrayItems(itemsOf(r).basis)[6]!).length, 2, JSON.stringify(o));
      assert.deepEqual(r.log, [], "nothing asked");
    }
  });
});

describe("§48: a conditional cycle", () => {
  // Entry 2 (L's uses miss at d) becomes one row: citing f, position −1/2, role uses, target Ref(d), context None.
  const key = roleKey("uses", REF.d!);
  const row = ar(key, ar("80", ar(int(-1), int(2)), bs(REF.f!), tx("uses"), tg.ref(REF.d!)));
  const response = ar(ar("0d", rec(["key", RT], ["value", rec(["context", ar("0b", "02")], ["position", "01"], ["ref", "06"], ["role", "02"], ["target", "0a"])])), ar(row));
  const entries = arrayItems(arrayItems(X.basis)[9]!);
  const e2 = arrayItems(entries[2]!);
  assert.equal(e2[2], clean(ar(RT, key)), "entry 2 is L's uses at d");
  e2[5] = clean(response);
  entries[2] = clean(ar(...e2));
  const changedRequests = clean(ar(...entries));
  const pointerNew = clean(ar("80", ar(int(-1), int(2)), bs(REF.f!), tx("uses"), tg.ref(REF.d!)));
  const withResults = (basis: string) => {
    const out = arrayItems(basis)[10]!;
    const [ot, op] = arrayItems(out);
    const citing = arrayItems(arrayItems(op!)[0]!);
    const outputs = ar(ot!, ar(ar(ar(bs(REF.f!)), ...citing)));
    const cand = arrayItems(basis)[11]!;
    const [ct, cp] = arrayItems(cand);
    const rows = arrayItems(arrayItems(cp!)[0]!);
    const candidates = ar(ct!, ar(ar(pointerNew, ...rows)));
    return replaceItem(replaceItem(basis, 10, outputs), 11, candidates);
  };
  const changed = withResults(replaceItem(X.basis, 9, changedRequests));

  test("the changed Basis calculates: f first in citing, the new Pointer first in citations, one row and one copy, no new use", () => {
    const meter = new CalculationWork();
    assert.equal(stage(changed, GRAPH, meter), "pass");
    const calc = calculated(changed, GRAPH);
    assert.equal(calculationUses(calc), 20, "the same twenty uses: f was already reached");
    const d = calculationDiscovery(calc, 0);
    assert.deepEqual([d.rows, d.contributions, d.visits], [8, 11, 5]);
    // Entry 2 answers demand 18: visit d (4), role uses (1), component L (0).
    assert.deepEqual(calculationDiscoveryContributors(calc, 0, 0), [{ use: 18, row: 0 }], "the changed miss's one row");
    assert.equal(enc(d.value).includes(clean(pointerNew)), true);
  });

  test("verification against the original evidence fails; without the changed results the calculation fails", () => {
    assert.equal(verifyEcho({ ...claimOfItems(X), basis: changed, replay: replayHex(X.evaluation, changed) }).r.ok, false);
    assert.equal(stage(replaceItem(X.basis, 9, changedRequests), GRAPH), "fail");
  });
});

// ---------------------------------------------------------------------------------------------
// Static changes

const at = (...ks: number[]) => `invalid-program ${JSON.stringify(ks.map((k) => ["instructions", k]))}`;
const standalone = (h: string) => refusal(checkProgram(unhex(h)));
const closure = (h: string, items: readonly string[] = []) => refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup));
const both = (h: string) => {
  const s = standalone(h);
  assert.equal(closure(h), s, "the closure agrees with the standalone check");
  return s;
};
const K = opd("seeds");
const RO = opd("roles");
/** [name, edited discover form]: each fails at instructions[0]. */
const FORM_EDITS: readonly (readonly [string, string])[] = [
  ["omit the mode", ar(tx("discover"), tx("u"), K, RO)],
  ["a sixth item", discoverOp(tx("u"), K, RO, tx("whole"), [tx("whole")])],
  ["a non-Text mode", discoverOp(tx("u"), K, RO, "01")],
  ["Whole", discoverOp(tx("u"), K, RO, tx("Whole"))],
  ["parts", discoverOp(tx("u"), K, RO, tx("parts"))],
  ["whole with a space", discoverOp(tx("u"), K, RO, tx("whole "))],
  ["the slot as [u]", discoverOp(ar(tx("u")))],
  ["an unknown slot", discoverOp(tx("v"))],
  ["a parameter name as the slot", discoverOp(tx("seeds"))],
  ...(["K", "roles"] as const).flatMap((which) => {
    const put = (x: string) => (which === "K" ? discoverOp(tx("u"), x, RO) : discoverOp(tx("u"), K, x));
    return [
      [`${which}: a bare name`, put(tx(which === "K" ? "seeds" : "roles"))],
      [`${which}: the other operand`, put(which === "K" ? RO : K)],
      [`${which}: found.rows`, put(opd("found", "rows"))],
      [`${which}: distinct.rows`, put(opd("distinct", "rows"))],
      [`${which}: an undeclared parameter`, put(opd("nope"))],
    ] as [string, string][];
  }),
];
const withParams = (seeds: string, roles: string, kinds: readonly [string, string] = ["relation", "relation"]) =>
  [decl.param("seeds", kinds[0], seeds), decl.param("roles", kinds[1], roles)];
/** [name, parameters]: each fails at instructions[0]. */
const PARAM_EDITS: readonly (readonly [string, readonly string[]])[] = [
  ["seeds as a value of I", withParams(I_T, R_T, ["value", "relation"])],
  ["roles as a value of R", withParams(I_T, R_T, ["relation", "value"])],
  ["the seed field target", withParams(ar("0d", rec(["target", "06"])), R_T)],
  ["the seed field a Target", withParams(ar("0d", rec(["ref", "0a"])), R_T)],
  ["the seed field Option(Ref)", withParams(ar("0d", rec(["ref", ar("0b", "06")])), R_T)],
  ["one more seed field", withParams(ar("0d", rec(["ref", "06"], ["x", "00"])), R_T)],
  ["the role field roles", withParams(I_T, ar("0d", rec(["roles", "02"])))],
  ["the role field Option(Text)", withParams(I_T, ar("0d", rec(["role", ar("0b", "02")])))],
  ["a one-field tuple role row", withParams(I_T, ar("0d", ar("0f", ar("02"))))],
];

describe("§48: static changes to Echoes, standalone, resolved and before any data access", () => {
  test("each form edit: invalid-program at instructions[0]", () => {
    for (const [name, edited] of FORM_EDITS) assert.equal(both(echoes({ found: edited })), at(0), name);
  });

  test("each parameter edit: invalid-program at instructions[0]; unused beside a valid program, it checks", () => {
    for (const [name, params] of PARAM_EDITS) assert.equal(both(echoes({ params })), at(0), name);
  });

  test("distinct reads found.reached: instructions[1]; citations declared as I: outputs[1]", () => {
    const reached = DISTINCT.replace(clean(opd("found", "rows")), clean(opd("found", "reached")));
    assert.notEqual(reached, DISTINCT);
    assert.equal(both(echoes({ distinct: reached })), at(1));
    const outputs = [ECHOES_OUTPUTS[0]!, decl.out("citations", I_T, opd("found", "rows"))];
    assert.equal(both(echoes({ outputs })), 'invalid-program [["outputs",1]]');
  });

  test("a faulty discovery at an idle spare is still checked: instructions[2], even when nothing selects it", () => {
    for (const [name, edited] of FORM_EDITS) {
      const spare = edited.replace(clean(opd("found", "rows")), clean(opd("spare", "rows")));
      // After distinct, its rows are an earlier result of exactly I: a valid K there, but never valid roles.
      const want = name === "K: distinct.rows" ? "ok" : at(2);
      assert.equal(both(echoes({ after: [decl.ins("spare", spare)] })), want, name);
    }
    assert.equal(both(echoes({ after: [decl.ins("spare", discoverOp())] })), "ok", "an unchanged spare checks");
  });

  test("an imported child with a faulty spare: invalid-program at imports[0], instructions[2]; the standalone parent checks", () => {
    const child = echoes({ after: [decl.ins("spare", discoverOp(tx("v")))] });
    const parent = (pin: string) => clean(program({
      params: ECHOES_PARAMS, imports: [imp("echoes", pin, ECHOES_IFACE)], outputs: [decl.out("o", I_T, opd("seeds"))],
    }));
    assert.equal(standalone(parent(sha(child))), "ok");
    assert.equal(closure(parent(sha(child)), [child]), 'invalid-program [["imports",0],["instructions",2]]');
    assert.equal(closure(parent(sha(ECHOES)), [ECHOES]), "ok");
  });

  test("whole-and-parts is a valid mode (3.63 replaces 3.62's local stop): it checks in full, so a later fault is no longer hidden", () => {
    // docs/alg2/3-63-inside.md §1: the same arity, slot and operand checks; the exact mode is kept.
    const wp = discoverOp(tx("u"), K, RO, tx("whole-and-parts"));
    assert.equal(both(echoes({ found: wp })), "ok");
    // The fault in a later declaration, formerly behind the stop, is now found: instructions[2].
    assert.equal(both(echoes({ found: wp, after: [decl.ins("spare", discoverOp(tx("v")))] })), at(2));
    for (const bad of [discoverOp(tx("v"), K, RO, tx("whole-and-parts")), discoverOp(tx("u"), RO, RO, tx("whole-and-parts")),
      discoverOp(tx("u"), K, K, tx("whole-and-parts")), discoverOp(tx("u"), K, RO, tx("whole-and-parts"), [tx("whole")]),
      discoverOp(tx("u"), K, RO, tx("Whole-and-parts")), discoverOp(tx("u"), K, RO, tx("whole-and-parts "))]) {
      assert.equal(both(echoes({ found: bad })), at(0));
    }
    // An earlier fault still wins.
    assert.equal(both(echoes({ before: [decl.ins("early", discoverOp(tx("v")))], found: wp })), at(0));
    // Both modes in one program check.
    assert.equal(both(echoes({ after: [decl.ins("spare", wp.replace(clean(K), clean(opd("distinct", "rows"))))] })), "ok");
    // Batch slots were deferred until slice 3.65 (docs/alg2/3-65-census.md): a discovery keeps every
    // indexed operation on a batch slot, so the same program checks. Slice 3.64 (docs/alg2/3-64-ready.md)
    // checks probe: a short probe is a fault at its own declaration, after the discovery checks.
    assert.equal(both(echoes({ slots: [decl.slot("u", "batch")] })), "ok");
    assert.equal(both(echoes({ after: [decl.ins("p", ar(tx("probe"), tx("u")))] })), at(2));
  });

  test("edited programs are refused by the static check alone: the root pin is the only lookup and no route is touched", () => {
    for (const [name, edited] of FORM_EDITS) {
      const h = echoes({ found: edited });
      const t = table([h]);
      assert.equal(refusal(resolveProgram(unhex(sha(h)), t.lookup)), at(0), name);
      assert.deepEqual(t.log, [sha(h)]);
    }
    // P is the Pointer Set of 04 §2.
    assert.equal(clean(P_T), clean(ar("0d", rec(["context", ar("0b", "02")], ["position", "01"], ["ref", "06"], ["role", "02"], ["target", "0a"]))));
  });
});

describe("§48: links into the misses at d after the change", () => {
  test("execution: the misses at d are the last four demands, each a strict entry with one use", () => {
    const run = runOf(ORIGINAL);
    const d = runDiscovery(run, 0, 0);
    assert.ok(d.executed);
    const shared = runShared(run);
    for (const k of sharedDiscoveryMisses(shared, d.step).slice(-4)) {
      const dm = sharedDiscoveryDemand(shared, d.step, k);
      assert.equal(dm.visit, 4);
      assert.ok(sharedEntryFields(shared, dm.entry).demand.mode === "strict");
    }
    assert.deepEqual(sharedDiscoveryContributors(shared, d.step, 1), [{ demand: 15, row: 0 }], "d,0 from R's uses at c");
  });
});
