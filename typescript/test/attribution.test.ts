// Slice 4.29 (docs/alg2/4-29-attribution.md), evidence 1 and 2: Attribution of vectors/alg2/replay.md §57
// rebuilt by hand, then run for both selections in history, at 0 and at 1 through all four levels, and
// verified offline. Every expectation comes from the model of ./attribution-fixture.ts, which reproduces
// every published pin in the first group below before any run.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { runCalls, traceEntries, traceRoot } from "../src/calls.ts";
import { observationField, observationForm, observationLabels, type Observation } from "../src/observation.ts";
import { runBasis } from "../src/produce.ts";
import { runInstruction, runObserved, runResults, type Decision, type ProgramRun } from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { rootBindingBytes } from "../src/root.ts";
import { itemsOf } from "./accord-fixture.ts";
import { concatenation } from "./calculation-fixture.ts";
import { author, O1_SPEC } from "./hand.ts";
import { ask as match, checkMatch, claimOf, itemsOf as decoded, type Claim } from "./question-fixture.ts";
import { answersOf, type Verified } from "./reproduce-fixture.ts";
import { enc, refusal } from "./restrictions-helpers.ts";
import { selectionOf } from "./root-fixture.ts";
import {
  argsBy, ask, ATTRIBUTION, ATTRIBUTION_FILE, attributionRun, BODY, callsBy, entriesAt, hex, inputsBy, invocationBy, itemsBy, LEVELS, nameOf, O1_PROOF,
  outputHex, P_OUTS, PASS, positionsOf, proofsOf, R1, R2, R3, R_OUTS, REF, SELECTIONS, sha, SPECS, storeAt, strictPasses, tableBy, tableOf, TIMES,
  verifyAttribution, visible, type At, type Call, type HandItems, type Question, type Selected, type Store,
} from "./attribution-fixture.ts";

const BOTH = ["Reports", "Full"] as const;
const sized = (h: string) => [h.length / 2, sha(h)] as const;
const SIX: readonly Question[] = BOTH.flatMap((s) => TIMES.map((at) => ask(s, at)));
const TWENTY_FOUR: readonly Question[] = SIX.flatMap((o) => LEVELS.map((level) => ({ ...o, level })));
const nameQ = (o: Question) => `${o.outputs.length === 8 ? "Reports" : "Full"} ${o.at === null ? "in history" : `at ${o.at}`}, ${o.level ?? "replay"}`;
const claimBy = (o: Question): Claim => {
  const x = itemsBy(o);
  return claimOf(x.evaluation, x.basis, x.invocation);
};

/** §57's items at 0 and level Replay: [octets, SHA-256]. */
const ITEMS: Record<Selected, Record<keyof HandItems, readonly [number, string]>> = {
  Reports: {
    answer: [1363, "0cf06737738a5e8aa1d069da95119c71f0bda63610093def484cfec24304542f"],
    candidates: [1372, "94179ad7569a79ffbb2a3f92aa304ef9fa08d8cbd7e1b612e90815c6036f2325"],
    invocation: [620, "32d700cc53202b724c306a686e955a93c0a9ba9e80c1021072a3def6620bfe87"],
    evaluation: [9432, "6753a99bfc08f05a88b8cd70d65efcdd87ee7dfcfd9e43bc94591e8f3a720e86"],
    basis: [4004, "ff279d360b24d1a340e764a8b8e8144574f2bf4e89d33a4a402d824d6800fb1f"],
    replay: [98, "81ad714b4a891a8385abc6757153e633832a76f18101dbf243982def84dca03e"],
  },
  Full: {
    answer: [4913, "58ae1c7b1b9f18bd5a116ee5d21567b22dbbf6e6df008e1b69280f93c1db608a"],
    candidates: [4922, "0c27dce64c4102f8bc2c1b3f783d716d985a391df213b22fcfb1dba3137dcc8c"],
    invocation: [628, "972e11dafc8ef55dbd78ac7527caab692bb2e08110a5b884e01c3d4cde6477cb"],
    evaluation: [9432, "4aa51e45fd945b1c249eb799071dcfab4153190913305b80eabd6ab2eb823a06"],
    basis: [10960, "0dfbda086c48911072150a3e191152a00730c9a5457fcde6648802b5984c16dc"],
    replay: [98, "9c3728a6a788a85a2a472b3716dd5d3e128b6276f2a4ee13bd80d93f51a2097a"],
  },
};
/** §57's concatenations: [runs, distinct, octets, SHA-256]. */
type Column = readonly [runs: number, distinct: number, octets: number, digest: string];
const OVER_SIX: Record<keyof HandItems, Column> = {
  answer: [6, 3, 17252, "1b1b2df114756bbee916ee327240700601b2310b11f1306fa6bdb16a52db9934"],
  candidates: [6, 3, 17306, "8b8889227ab11e4712767aea3a5217941e8aafcbdc0a0ac23ed572e86ec47bec"],
  invocation: [6, 6, 3744, "1f0a090b5dec2d3d665ddc538bdba388187b091e7f0504dab6922d464b3bbc63"],
  evaluation: [6, 6, 56592, "8640ffbe97966f046b947d3155ec5718bb6bd78e14e68f1719e5b19eee2fd948"],
  basis: [6, 6, 41740, "ec0568ef644b41f50c52d27b3246b5e210e928b4863c5f66f2621748fe0d13b9"],
  replay: [6, 6, 588, "f40662b1721cecb95b27756d5fe1697f6fdbe54669a0cde051203da4157a7e23"],
};
const OVER_24 = {
  invocation: [24, 24, 14994, "1b0820311b279df562eedc9617a98684ecbf452b284c2db21c5290a2a5e01298"],
  evaluation: [24, 24, 226368, "273c474df452a191670fa65c68a7edd471f77d238f7b5c4c5fd082f377aa02ad"],
  replay: [24, 24, 2352, "4cf9280dfe107a3d14ab1489cc420e81b2bebe6a9a852207ebc78f10f1d86319"],
} as const satisfies Partial<Record<keyof HandItems, Column>>;
const columnOf = (xs: readonly string[]): Column => [xs.length, new Set(xs).size, ...concatenation(xs)] as const;

// ---------------------------------------------------------------------------------------------
// Evidence 1

describe("§57 rebuilt by hand, before any run", () => {
  test("the three bodies, their Refs and order, and the one proof", () => {
    assert.deepEqual([BODY.O1.length, BODY.O2.length, BODY.O3.length], [218, 218, 384]);
    assert.deepEqual(REF, {
      O1: "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827",
      O2: "45320c5935381eb58f165f9d7d1e351d70ef561decbf7f0f286f2b0a6b472c4f",
      O3: "efcea5bc1ff341b943b636be1f27fb82ca1190de63f5a95aea1a5978138dc267",
    });
    assert.deepEqual([R2, R1, R3], [R1, R2, R3].sort());
    assert.deepEqual(SPECS.O1, O1_SPEC, "the body of at-references §1");
    // The published octets, and the same octets signed again by K's public test key over O1's Ref.
    assert.deepEqual(sized(O1_PROOF), [167, "b8e2e50434277e7076c9e40a2446d4e0d79278597995c9ec7f7166bd8bd30b64"]);
    assert.equal(hex(author(BODY.O1)), O1_PROOF);
    const published = readFileSync(new URL("../../vectors/alg2/at-references.md", import.meta.url), "utf8").replace(/\s+/g, "");
    assert.ok(published.includes(O1_PROOF), "the 167 octets as at-references §1 prints them");
    assert.deepEqual(TIMES.map((at) => (["O1", "O2", "O3"] as const).filter((n) => visible(n, at))), [["O1", "O2", "O3"], ["O1", "O2", "O3"], ["O1", "O2"]]);
  });
  test("the notation encodes to exactly attribution.cbor", () => {
    assert.deepEqual([sized(ATTRIBUTION), ATTRIBUTION], [[2194, "1572f7ee0d3634e0eb938972ce82c9cf1683298b8655ec3939a035ba95e817ab"], ATTRIBUTION_FILE]);
  });
  test("§57's table of rows, table positions and key and question sizes", () => {
    const rows = (at: At) => PASS.map((_, j) => entriesAt(at).filter((e) => e.pass === j).flatMap((e) => e.rows.map((r) => (r.position === null ? r.name : `${r.name}.${r.position}`))).join(" "));
    const early = ["O2.0 O1.0 O3.4", "O2 O1 O3", "O2 O1 O3", "O1", "O3.1 O3.2 O3.0 O3.3", "O3.2 O3.0", "O3.1 O3.2", "O3.2"];
    assert.deepEqual(TIMES.map(rows), [early, early, ["O2.0 O1.0", "O2 O1", "O2 O1", "O1", "", "", "", ""]]);
    for (const at of TIMES) {
      const es = entriesAt(at);
      assert.deepEqual(positionsOf(es), [8, 0, 1, 2, 3, 9, 10, 11, 4, 5, 6, 7]);
      assert.deepEqual(es.map((e) => e.keyPair.length / 2), [79, 48, 45, 45, 45, 45, 45, 45, 50, 63, 63, 76]);
    }
    assert.deepEqual(entriesAt(0n).map((e) => e.q.length / 2), [127, 94, 89, 89, 89, 90, 90, 90, 98, 111, 111, 124]);
    assert.deepEqual(entriesAt(0n).filter((e) => e.index === "proof").map((e) => [nameOf([R2, R1, R3][e.key]!), e.rows.length]), [["O2", 0], ["O1", 1], ["O3", 0]]);
  });
  test("history and 0 share every response and no question; at 1 seven are empty, four of them distinct incoming misses", () => {
    const [history, zero, one] = TIMES.map((at) => entriesAt(at)) as [ReturnType<typeof entriesAt>, ReturnType<typeof entriesAt>, ReturnType<typeof entriesAt>];
    assert.deepEqual(history.map((e) => e.response), zero.map((e) => e.response));
    assert.equal(new Set([...history, ...zero, ...one].map((e) => e.q)).size, 36);
    assert.equal(one.filter((e) => e.rows.length === 0).length, 7);
    assert.equal(new Set(one.slice(8).map((e) => e.digest)).size, 4);
    // Three issuer statements and three proofs for each q; O1's proof is not one of them.
    for (const es of [history, zero, one]) {
      const proofs = es.flatMap(proofsOf);
      assert.deepEqual([proofs.length, new Set(proofs).size, proofs.includes(O1_PROOF)], [36, 36, false]);
    }
  });
  test("every example item and every concatenation, from the model alone", () => {
    for (const s of BOTH) {
      const x = itemsBy(ask(s, 0n));
      for (const k of Object.keys(ITEMS[s]) as (keyof HandItems)[]) assert.deepEqual(sized(x[k]), ITEMS[s][k], `${s} ${k}`);
    }
    const six = SIX.map(itemsBy);
    for (const k of Object.keys(OVER_SIX) as (keyof HandItems)[]) assert.deepEqual(columnOf(six.map((x) => x[k])), OVER_SIX[k], k);
    const all = TWENTY_FOUR.map(itemsBy);
    for (const k of Object.keys(OVER_24) as (keyof typeof OVER_24)[]) assert.deepEqual(columnOf(all.map((x) => x[k])), OVER_24[k], `${k} over 24`);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: what each level runs and discloses

/** 09 §4: execution, then the slot, then every declared key flow in instruction order, demanded or not. */
const decisionsOf = (o: Question, calls: boolean): unknown[] => [
  {
    kind: "execution", path: [], pin: sha(ATTRIBUTION), selection: o.outputs, level: o.level ?? "replay", candidates: [], batch: false, publications: [],
    ...(calls ? { recordCalls: true } : {}),
  },
  { kind: "slot", path: [], ordinal: 0, columns: [0], parents: null },
  ...PASS.map((_, j) => ({ kind: "probe", path: [], ordinal: j, slot: 0, columns: [0] })),
  ...PASS.map((_, j) => ({ kind: "key", path: [], ordinal: PASS.length + j, slot: 0, columns: [0] })),
];
/** Reports must never ask for rows: every answer callback throws. */
const throwing = (o: Question) => (s: Store) => {
  if (strictPasses(o).length === 0) for (const q of s.answers.keys()) s.answers.set(q, () => { throw new Error("a commitment asked for its rows"); });
};
function checkRun(run: ProgramRun, observation: Observation, o: Question, discloses: boolean) {
  const es = entriesAt(o.at);
  const x = itemsBy(o);
  const what = nameQ(o);
  assert.deepEqual(runResults(run).map((r) => [r.label, r.output, enc(r.value)]), o.outputs.map((l, i) => [l, i, outputHex(l, es)]), what);
  assert.deepEqual(runObserved(run), { level: discloses ? "candidates" : "answer", answer: [...o.outputs], candidates: [] }, what);
  assert.equal(observationForm(observation), discloses ? "candidates" : "answer", what);
  const labels = observationLabels(observation, "answer");
  assert.deepEqual(labels, [...o.outputs].sort(), `${what}: labels in Text order`);
  labels.forEach((l, i) => assert.equal(enc(observationField(observation, "answer", i).value), outputHex(l, es), `${what} ${l}`));
  if (discloses) assert.deepEqual(observationLabels(observation, "candidates"), [], what);
  else assert.throws(() => observationLabels(observation, "candidates"), TypeError, what);
  assert.equal(hex(resultBytes(encodeObservation(observation))), discloses ? x.candidates : x.answer, what);
  assert.deepEqual(Array.from({ length: 16 }, (_, k) => runInstruction(run, k).executed), [...P_OUTS, ...R_OUTS].map((l) => o.outputs.includes(l)), `${what}: demanded instructions`);
}

describe("§57 through each interface", () => {
  for (const o of SIX) {
    const s = o.outputs.length === 8 ? "Reports" : "Full";
    test(`${s} ${o.at === null ? "in history" : `at ${o.at}`}: Answer and Candidates run directly, Basis at Basis and Replay at Replay`, () => {
      for (const level of ["answer", "candidates"] as const) {
        const mine = { ...o, level };
        const seen: Decision[] = [];
        const log: Call[] = [];
        const r = runCalls(selectionOf(ATTRIBUTION, []), argsBy(), o.outputs, [], level, false, o.at, tableBy(storeAt(o.at, null, throwing(o)), log), [["s", [0]]], [], (d) => (seen.push(d), true));
        assert.ok(r.outcome.ok, refusal(r.outcome));
        assert.deepEqual(seen, decisionsOf(mine, true));
        checkRun(r.outcome.run, r.outcome.observation, mine, level === "candidates");
        assert.equal(hex(rootBindingBytes(traceRoot(r.diagnostic!))), invocationBy(mine));
        assert.equal(traceEntries(r.diagnostic!), 0, "no call is entered");
        assert.deepEqual(log, callsBy(o));
      }
      const seen: Decision[] = [];
      const log: Call[] = [];
      const b = runBasis(selectionOf(ATTRIBUTION, []), argsBy(), o.outputs, [], "basis", false, o.at, tableBy(storeAt(o.at, null, throwing(o)), log), [["s", [0]]], [], (d) => (seen.push(d), true));
      assert.ok(b.outcome.ok, refusal(b.outcome));
      assert.deepEqual(seen, decisionsOf({ ...o, level: "basis" }, false));
      checkRun(b.outcome.run, b.outcome.observation, { ...o, level: "basis" }, true);
      const p = attributionRun(o, throwing(o));
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      assert.deepEqual(p.seen, decisionsOf(o, false));
      checkRun(p.r.outcome.run, p.r.outcome.observation, o, true);
      assert.deepEqual({ ...itemsOf(p) }, { ...itemsBy(o) }, "all six items byte for byte");
      assert.equal(hex(basisBytes(b.basis!)), hex(basisBytes(p.r.basis!)), "one Basis at both levels");
      assert.deepEqual([log, p.log], [callsBy(o), callsBy(o)]);
      assert.equal(log.filter((c) => c.kind === "answer").length, s === "Reports" ? 0 : 12);
    });
  }

  test("a denied execution grant, slot or key flow is invalid-binding at its own site before any callback", () => {
    const cases: readonly (readonly [(d: Decision) => boolean, string])[] = [
      [(d) => d.kind !== "execution", "invalid-binding []"],
      [(d) => d.kind !== "slot", 'invalid-binding [["slots",0]]'],
      [(d) => d.kind !== "probe" || d.ordinal !== 3, 'invalid-binding [["instructions",3]]'],
      // r7 is not demanded by Reports. Its key flow is still authorized at binding.
      [(d) => d.kind !== "key" || d.ordinal !== 15, 'invalid-binding [["instructions",15]]'],
    ];
    for (const s of BOTH) {
      const o = ask(s, 0n);
      const claim = claimBy(o);
      for (const [decide, site] of cases) {
        const p = attributionRun(o, undefined, decide);
        assert.deepEqual([refusal(p.r.outcome), p.r.basis, p.r.record, p.log], [site, null, null, []]);
        assert.equal("run" in p.r.outcome, false);
        const v = verifyAttribution(claim, o, { decide });
        assert.deepEqual([v.r.ok, v.meter.question.refusals, v.meter.executions, v.log], [false, 1, 0, []], site);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: offline

/** The received root differs from the recipient's: one comparison after binding, then nothing. */
function failsBeforeExecution(v: Verified, what: string) {
  assert.equal(v.r.ok, false, what);
  const m = v.meter;
  assert.deepEqual([m.question.bindings, m.question.refusals, m.listings, m.executions, m.assemblies, m.comparisons], [1, 0, 0, 0, 0, 0], what);
  assert.deepEqual([m.question.root.comparisons, m.question.root.matches, m.question.revisionComparisons], [1, 0, 0], what);
  assert.deepEqual([m.retain.produce.root.program.steps, v.log], [0, []], what);
}
function passes(v: Verified, o: Question) {
  const what = nameQ(o);
  assert.equal(v.r.ok, true, what);
  const m = v.meter;
  assert.deepEqual([m.verified, m.listings, m.executions, m.assemblies, m.comparisons], [1, 1, 1, 3, 3], what);
  // The caller delivers each strict position once, at its first use, whatever the claim's level.
  const es = entriesAt(o.at, o.change);
  const order = positionsOf(es).filter((_, u) => strictPasses(o).includes(es[u]!.pass));
  assert.deepEqual(answersOf(v.log), order, what);
}

describe("§57 verified offline", () => {
  test("each of the 24 roots is bound from the recipient's own choices, with its twelve exact questions", () => {
    for (const o of TWENTY_FOUR) {
      const claim = claimBy(o);
      const items = decoded(claim);
      const a = match(items, { ...inputsBy(o), level: o.level! });
      const d = checkMatch(a, items, claim, { columns: [0], requests: tableOf(entriesAt(o.at)).map((e) => ({ revision: 0, q: e.q })) });
      assert.ok(d);
    }
  });
  test("24 claims under 24 questions: each passes under its own alone; another selection, time or level fails before execution", () => {
    let passed = 0;
    for (const mine of TWENTY_FOUR) {
      const claim = claimBy(mine);
      // Every recipient may inspect all the evidence. A claim bound at Answer passes too (§19).
      const held = strictPasses(mine).length > 0 ? undefined : () => { throw new Error("Reports needs no delivery"); };
      for (const other of TWENTY_FOUR) {
        const v = verifyAttribution(claim, other, held === undefined ? {} : { held });
        if (other === mine) {
          passes(v, mine);
          passed += 1;
        } else failsBeforeExecution(v, `${nameQ(mine)} under ${nameQ(other)}`);
        assert.deepEqual(v.seen, decisionsOf(other, false));
      }
    }
    assert.equal(passed, 24);
  });
  test("history and 0 give equal results from different questions, and the evidence for one cannot answer the other", () => {
    for (const s of BOTH) {
      const [history, zero, one] = TIMES.map((at) => itemsBy(ask(s, at))) as [HandItems, HandItems, HandItems];
      assert.deepEqual([history.answer, history.candidates], [zero.answer, zero.candidates]);
      assert.notEqual(history.evaluation, zero.evaluation);
      assert.equal(one.answer === zero.answer, s === "Reports", "Reports discloses no change at 1");
      assert.notEqual(one.basis, zero.basis);
      // Even with the claim's own root for 0, evidence gathered for history leaves nothing to accept.
      const p = inputsBy(ask(s, 0n));
      const history0 = storeAt(null);
      const log: Call[] = [];
      assert.throws(() => runBasis(p.selection(), argsBy(), p.answers, [], "basis", false, 0n, tableBy(history0, log), [["s", [0]]], [], () => true), /unlisted q at S's pins/);
      assert.deepEqual(log, [{ route: "S", kind: "pins", arg: entriesAt(0n)[0]!.q }]);
    }
  });
});
