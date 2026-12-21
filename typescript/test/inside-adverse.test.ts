// Slice 3.63 (docs/alg2/3-63-inside.md), evidence 3: adverse cases. Discovery §9's conflict table through
// the program (real controls, the private symbolic comparison only for the collision) with the actual
// requests, after a failed sibling too; the cross-index inventory disagreement of 3.27 evidence 2; h
// citing Occurrence(g,0) with both consecutive position links on execution and calculation; an ordinary
// pointers read sharing replies with the discovery in both orders, a negative claimed position in the
// shared entry, both modes in one run and a computed operand; claimed positions on calculation (a
// second row at one position, 2^53 and 2^53+1, above 2^64, negative, fractional, the ordinary incoming
// control and the conditional case); the failure order of §50's edits; static faults; and the handles.
// Expected rows and requests come from §9's bodies, holdings and tables.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import {
  CalculationWork, calculationDiscovery, calculationDiscoveryContributors, calculationDiscoveryUse, calculationPartsExposed,
  calculationPartsIncoming, calculationPartsPointers, calculationPartsTarget, calculationPartsUse, calculationPartsVisit, calculationUseKind, calculationUses,
} from "../src/calculation.ts";
import { runSymbolicContext } from "../src/internal/program.ts";
import { checkProgram, resolveProgram, runDemandSlot, runDiscovery, runShared, runStepKind, type ProgramRun } from "../src/program.ts";

import {
  sharedDiscoveryAt, sharedDiscoveryContributors, sharedDiscoveryDemand, sharedDiscoveryMisses, sharedEntries, sharedPartsDemand, sharedPartsExposed,
  sharedPartsIncoming, sharedPartsPointers, sharedPartsTarget, sharedPartsVisit, sharedStep, sharedUse, sharedUseCount, type SharedRun,
} from "../src/shared.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculated, calculateLowered, inputsOf, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { claimOfItems, itemsOf } from "./accord-fixture.ts";
import { decl, I_, opd, program } from "./policy-fixture.ts";
import { imp, table } from "./calls-fixture.ts";
import { NOTE1, NOTE2, offer, offerFresh, stipulated, withhold, type Vary } from "./rows-fixture.ts";
import { ar, bs, clean, hex, int, pointer, POINTER_T, rec, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex } from "./hand.ts";
import {
  discoverOp, ECHOES_OUTPUTS, ECHOES_PARAMS, I_T, incomingResp, INSIDE, INSIDE_IFACE, inside, insideInputs, insideModel, insideRun, keysHex, L9,
  P_T, pointersResp, Q_T, qIn, qPtr, R9, REF, replayHex, RT, V_T, verifyInside, W, world, type Holdings, type InsideRun,
  rolesHex as rolesOf, seedsHex, streamHex, citationsPayload, K,
} from "./inside-fixture.ts";
import { enc, payloadOf } from "./echoes-paths.ts";
import { calculationPartsPositions, runPartsPositions } from "./inside-paths.ts";

const GRAPH = graphOf(INSIDE, []);
const runOf = (p: ReturnType<typeof insideRun>): ProgramRun => {
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  return p.r.outcome.run;
};
type Log = { kind: string; route: string; arg: string }[];
const answersOf = (log: unknown[]) => (log as Log).filter((c) => c.kind === "answer").map((c) => c.arg);
const all = (...vs: Vary[]): Vary => (s) => {
  for (const v of vs) v(s);
};
const PTR_MISS = clean(response(REF_KEY_T, POINTER_T, []));
const IN_MISS = clean(response(RT, POINTER_T, []));

// ---------------------------------------------------------------------------------------------
// Discovery §9, "Can the reader still reach a conflict at g?"

/** The two unused notes beside L's complete incoming answer for (uses, Ref(g)); their Refs collide only symbolically. */
const notesAtG = (h: Holdings = L9): Vary => (s) => {
  const x = { t: "g" as const, at: null };
  const q = qIn(W, h, "uses", x);
  offer(s.L!, q, stipulated(q, incomingResp(W, h, "uses", x)), incomingResp(W, h, "uses", x), [W.body.h!, NOTE1, NOTE2]);
};
const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(hex(NOTE2)) ? unhex(sha(hex(NOTE1))) : ref);
/** Inside followed by an ordinary read that must never run after a refusal. */
const WITH_TAIL = inside({
  params: [...ECHOES_PARAMS, decl.param("keys", "relation", Q_T)],
  after: [decl.ins("tail", I_.read("u", "incoming", opd("keys")))],
  outputs: [...ECHOES_OUTPUTS, decl.out("tail", V_T, opd("tail", "rows"))],
});
const tailKeys = keysHex(W, [["note", { t: "f", at: null }]]);
const tailArgs = (): [string, string][] => [["seeds", seedsOf(["f"])], ["roles", rolesOf(["uses"])], ["keys", tailKeys]];
const seedsOf = (xs: readonly ("f" | "a" | "g" | "h" | "j")[]) => seedsHex(W, xs);
const tailListed = (hold: Record<"L" | "R", Holdings>): Vary => (s) => {
  for (const c of ["L", "R"] as const) offerFresh(s[c]!, qIn(W, hold[c], "note", { t: "f", at: null }), IN_MISS, []);
};
const COPY_HOLD = { L: { ...L9, rev: "02" }, R: { ...R9, rev: "02", holds: ["a", "g", "j"] } } as const;
interface ConflictCase { readonly name: string; readonly copy?: boolean; readonly vary: (h: Record<"L" | "R", Holdings>) => Vary; readonly asked: readonly bigint[];
  readonly real: string; readonly symbolic: string }
const withholdPtrA = (h: Record<"L" | "R", Holdings>): Vary => (s) => withhold(s.L!, qPtr(W, h.L, "a"), pointersResp(W, h.L, "a"), [W.body.a!]);
const onlyPosition = (at: 0 | 1) => (h: Record<"L" | "R", Holdings>): Vary => (s) => {
  const keep = at === 0 ? pointer("c", 0, REF.a!, "uses", tg.ref(REF.f!)) : pointer(null, 1, REF.a!, "inference", tg.text("narrow"));
  const resp = clean(response(REF_KEY_T, POINTER_T, [row(refKey(REF.a!), keep)]));
  offer(s.L!, qPtr(W, h.L, "a"), stipulated(qPtr(W, h.L, "a"), resp, "02"), resp, [W.body.a!]);
};
const committedMissPtrA = (h: Record<"L" | "R", Holdings>): Vary => (s) =>
  offer(s.L!, qPtr(W, h.L, "a"), stipulated(qPtr(W, h.L, "a"), PTR_MISS, "02"), PTR_MISS, [W.body.a!]);
const CASES: readonly ConflictCase[] = [
  { name: "none", vary: () => () => {}, asked: [0n, 1n], real: "ok", symbolic: "identity-conflict" },
  { name: "withhold L's pointers(a), a alongside", vary: withholdPtrA, asked: [], real: "incomplete", symbolic: "incomplete" },
  { name: "commit to and deliver an empty pointers(a)", vary: committedMissPtrA, asked: [], real: "incomplete", symbolic: "incomplete" },
  {
    // L commits to a plausible row for position 1. Its author wrote "inference" there.
    // The response fails the body check, so neither component may be asked at (a,1).
    name: "wrong role in the delivered inference", asked: [], real: "incomplete", symbolic: "incomplete",
    vary: (h) => (s) => {
      const q = qPtr(W, h.L, "a");
      const wrong = pointer(null, 1, REF.a!, "uses", tg.text("narrow"));
      const resp = clean(response(REF_KEY_T, POINTER_T, [row(refKey(REF.a!), wrong)]));
      offer(s.L!, q, stipulated(q, resp, "02"), resp, [W.body.a!]);
    },
  },
  { name: "just position 0", vary: onlyPosition(0), asked: [0n], real: "incomplete", symbolic: "incomplete" },
  { name: "just position 1", vary: onlyPosition(1), asked: [1n], real: "incomplete", symbolic: "identity-conflict" },
  {
    name: "withhold R's incoming at Occurrence(a,1), g alongside", asked: [0n, 1n], real: "incomplete", symbolic: "incomplete",
    vary: (h) => (s) => withhold(s.R!, qIn(W, h.R, "uses", { t: "a", at: 1n }), incomingResp(W, h.R, "uses", { t: "a", at: 1n }), [W.body.g!]),
  },
  {
    name: "withhold both pointers responses at g", asked: [0n, 1n], real: "incomplete", symbolic: "identity-conflict",
    vary: (h) => (s) => {
      withhold(s.L!, qPtr(W, h.L, "g"), pointersResp(W, h.L, "g"), []);
      withhold(s.R!, qPtr(W, h.R, "g"), pointersResp(W, h.R, "g"), [W.body.g!]);
    },
  },
  { name: "Copy, withhold L's pointers(a)", copy: true, vary: withholdPtrA, asked: [0n, 1n], real: "incomplete", symbolic: "identity-conflict" },
  { name: "Copy, a committed miss for L's pointers(a)", copy: true, vary: committedMissPtrA, asked: [0n, 1n], real: "incomplete", symbolic: "identity-conflict" },
];
const holdOf = (c: { copy?: boolean }) => (c.copy ? COPY_HOLD : { L: L9, R: R9 }) as Record<"L" | "R", Holdings>;
function realRun(c: ConflictCase, binding: "LR" | "RL") {
  const h = holdOf(c);
  return insideRun({ program: WITH_TAIL, answers: ["citing", "tail"], candidates: [], args: tailArgs(), hold: h, binding,
    vary: all(c.vary(h), notesAtG(h.L), tailListed(h)) });
}
function symbolicRun(c: ConflictCase, binding: "LR" | "RL") {
  const h = holdOf(c);
  const o = insideInputs({ program: WITH_TAIL, args: tailArgs(), hold: h, binding, vary: all(c.vary(h), notesAtG(h.L), tailListed(h)) });
  const r = runSymbolicContext(graphOf(WITH_TAIL, []), o.args(), ["citing", "tail"], null, o.table([]), o.assignments, [], () => true, notesCollide);
  return r.ok ? "ok" : r.reason;
}

describe("discovery §9: can the reader still reach a conflict at g? (through the program)", () => {
  for (const c of CASES) {
    test(`${c.name}: positions asked at a ${c.asked.join(",") || "none"}; real ${c.real}; symbolic ${c.symbolic}; both slot orders`, () => {
      const h = holdOf(c);
      for (const binding of ["LR", "RL"] as const) {
        const p = realRun(c, binding);
        assert.equal(p.r.outcome.ok ? "ok" : p.r.outcome.reason, c.real, `${binding} real`);
        if (!p.r.outcome.ok) assert.deepEqual(p.r.outcome.site, [["instructions", 0]], "at the discovery");
        assert.equal(symbolicRun(c, binding), c.symbolic, `${binding} symbolic`);
        // The actual incoming questions at a's positions, in both stores, even beside a failed sibling.
        const asked = answersOf(p.log);
        for (const at of [0n, 1n]) {
          for (const comp of ["L", "R"] as const) {
            assert.equal(asked.includes(qIn(W, h[comp], "uses", { t: "a", at })), c.asked.includes(at), `${binding} ${comp} at (a,${at})`);
          }
        }
        // Whole targets are asked even after pointers failure; no later step after a refusal.
        for (const comp of ["L", "R"] as const) assert.ok(asked.includes(qIn(W, h[comp], "uses", { t: "a", at: null })), "Ref(a) always asked");
        if (c.real !== "ok") assert.ok(!asked.some((q) => q === qIn(W, h.L, "note", { t: "f", at: null })), "the tail never runs");
      }
    });
  }

  test("with both pointers responses at g missing, Ref(g) is still asked and h followed under real addresses; L's pointers(h) alone refuses", () => {
    const c = CASES.find((x) => x.name === "withhold both pointers responses at g")!;
    const p = realRun(c, "LR");
    const asked = answersOf(p.log);
    assert.ok(asked.includes(qIn(W, L9, "uses", { t: "g", at: null })));
    assert.ok(asked.includes(qPtr(W, L9, "h")) && asked.includes(qIn(W, L9, "uses", { t: "h", at: null })), "h followed");
    assert.ok(!asked.includes(qIn(W, L9, "uses", { t: "g", at: 0n })), "no g position from the failed answers");
    const onlyH: Vary = (s) => withhold(s.L!, qPtr(W, L9, "h"), pointersResp(W, L9, "h"), [W.body.h!]);
    assert.equal(refusal(insideRun({ vary: onlyH }).r.outcome), 'incomplete [["instructions",0]]');
  });
});

// ---------------------------------------------------------------------------------------------
// 3.27 evidence 2: an inventory disagreement only a comparison across indexes exposes

describe("3.27 evidence 2 through the program: inventory across indexes", () => {
  test("L's pointers(f) at qualification 2 with fresh evidence: each request passes; together incomplete; a conflict at g still wins", () => {
    const qual2: Vary = (s) => offerFresh(s.L!, qPtr(W, L9, "f"), pointersResp(W, L9, "f"), [W.body.f!], "02", "02");
    assert.equal(refusal(insideRun({ vary: qual2 }).r.outcome), 'incomplete [["instructions",0]]');
    const c: ConflictCase = { name: "qual", vary: () => qual2, asked: [0n, 1n], real: "incomplete", symbolic: "identity-conflict" };
    assert.equal(symbolicRun(c, "LR"), "identity-conflict");
  });

  test("just f in one store and one role: pointers(f) at 2 and both incoming misses at 1 refuse; 1 throughout succeeds", () => {
    const only: Holdings = { ...L9, holds: ["f"] };
    const base = { hold: { L: only }, binding: "L" as const };
    assert.ok(insideRun(base).r.outcome.ok, "qualification 1 throughout");
    const qual2: Vary = (s) => offerFresh(s.L!, qPtr(W, only, "f"), pointersResp(W, only, "f"), [W.body.f!], "02", "02");
    const p = insideRun({ ...base, vary: qual2 });
    assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",0]]');
    // Every request passed individually: three answers, pointers(f) and incoming at Ref(f) and Occurrence(f,0).
    assert.equal(answersOf(p.log).length, 3);
  });
});

// ---------------------------------------------------------------------------------------------
// 3.27 evidence 3: h cites Occurrence(g,0)

describe("h cites Occurrence(g,0): positions at consecutive visits, on execution and calculation", () => {
  const w = world({ hTarget: "g0" });
  test("g's position 0 (exposed by R) leads to h; a's position 1 (exposed by L) leads to g; Positions on both paths", () => {
    const o: InsideRun = { world: w, args: [["seeds", seedsHex(w, ["f"])], ["roles", rolesOf(["uses"])]] };
    const p = insideRun(o);
    const run = runOf(p);
    const m = insideModel(["f"], ["uses"], "LR", { world: w });
    assert.deepEqual(m.visits, ["f", "a", "g", "h"]);
    // g from R at Occurrence(a,1) (demand 13); h from L at Occurrence(g,0) (demand 18: g's visit starts at 14).
    const copiesOf = (l: string) => m.citations.find((c) => c.hit.ref === l)!.copies;
    assert.deepEqual([copiesOf("g"), copiesOf("h"), copiesOf("a")], [[[13, 0]], [[18, 0]], [[2, 0]]]);
    const x = itemsOf(p);
    assert.equal(streamHex(runPartsPositions(run, p.r.links!, x.basis)), streamHex(m.positions));
    const calc = calculated(x.basis, GRAPH);
    assert.equal(streamHex(calculationPartsPositions(calc, 0, 1, x.basis)), streamHex(m.positions));
    // Both consecutive position links: h's copy → incoming at (g, position 0) ← R's pointers(g) row 0;
    // g's copy → incoming at (a, position 1) ← L's pointers(a) row 0.
    const shared = runShared(run);
    const d = runDiscovery(run, 0, 0);
    assert.ok(d.executed);
    for (const [letter, visit, target, exposer] of [["h", 2, 1, 15], ["g", 1, 2, 6]] as const) {
      const u = m.citations.findIndex((c) => c.hit.ref === letter);
      const [copy] = sharedDiscoveryContributors(shared, d.step, u);
      const dm = sharedPartsDemand(shared, d.step, copy!.demand);
      assert.deepEqual([dm.visit, dm.target], [visit, target], letter);
      assert.deepEqual(sharedPartsTarget(shared, d.step, visit, target).contributors, [{ demand: exposer, row: 0 }], letter);
      const [cc] = calculationDiscoveryContributors(calc, 0, u);
      const cu = calculationPartsUse(calc, cc!.use);
      assert.deepEqual([cu.visit, cu.target], [visit, target]);
      assert.deepEqual(calculationPartsTarget(calc, 0, visit, target).contributors, [{ use: exposer, row: 0 }]);
    }
  });
});


// ---------------------------------------------------------------------------------------------
// An ordinary pointers read on the same slot, both orders; both modes; a computed operand

const PK_T = ar("0d", rec(["ref", "06"]));
const PV_T = ar("0d", rec(["key", rec(["ref", "06"])], ["value", POINTER_T]));
const READ_PTR = decl.ins("early", I_.read("u", "pointers", opd("ptrKeys")));
function withRead(order: "first" | "last"): string {
  const params = [...ECHOES_PARAMS, decl.param("ptrKeys", "relation", PK_T)];
  const outputs = [...ECHOES_OUTPUTS, decl.out("early", PV_T, opd("early", "rows"))];
  return order === "first" ? inside({ params, before: [READ_PTR], outputs }) : inside({ params, after: [READ_PTR], outputs });
}
const ptrKeys = ar(PK_T, ar(ar(bs(REF.a!))));
const readArgs = (): [string, string][] => [["seeds", seedsOf(["f"])], ["roles", rolesOf(["uses"])], ["ptrKeys", ptrKeys]];

describe("an ordinary read of pointers(a) and the discovery share both replies", () => {
  for (const order of ["first", "last"] as const) {
    test(`read ${order}: both pointers(a) replies are reused, no second answer callback; the run verifies`, () => {
      const program = withRead(order);
      const p = insideRun({ program, args: readArgs(), answers: ["citing", "early"] });
      const run = runOf(p);
      const shared = runShared(run);
      assert.deepEqual([sharedUseCount(shared), sharedEntries(shared)], [28, 26], "two read uses, the same 26 entries");
      const answers = answersOf(p.log);
      for (const c of [["L", L9], ["R", R9]] as const) assert.equal(answers.filter((q) => q === qPtr(W, c[1], "a")).length, 1, `${c[0]} once`);
      const d = runDiscovery(run, 0, order === "first" ? 1 : 0);
      assert.ok(d.executed);
      // The discovery's pointers demands at a and the read's two uses lead to the same two entries.
      const readStep = order === "first" ? 0 : 1;
      const readEntries = [0, 1].map((k) => sharedUse(shared, order === "first" ? k : 26 + k).entry);
      assert.deepEqual(readEntries, [0, 1].map((j) => sharedPartsPointers(shared, d.step, 1, j).entry));
      assert.equal(runStepKind(run, readStep), "read");
      const x = itemsOf(p);
      const graph = graphOf(program, []);
      assert.equal(stage(x.basis, graph), "pass");
      assert.equal(verifyInside(claimOfItems(x), { program, args: readArgs(), answers: ["citing", "early"] }).r.ok, true);
    });
  }

  test("a negative position in the shared entry: the ordinary read alone calculates; with the discovery the calculation fails", () => {
    const program = withRead("first");
    const graph = graphOf(program, []);
    const negative = (basis: string) => addRow(basis, (e) => e[0] === tx("L") && e[1] === tx("pointers") && e[2] === clean(ar(REF_KEY_T, refKey(REF.a!))),
      row(refKey(REF.a!), pointer(null, -1, REF.a!, "inference", tg.text("narrow"))), 0);
    const alone = itemsOf(insideRun({ program, args: readArgs(), answers: ["early"], candidates: [] }));
    const prepend = (payload: string) => ar(clean(ar(ar(bs(REF.a!)), pointer(null, -1, REF.a!, "inference", tg.text("narrow")))), ...arrayItems(payload));
    assert.equal(stage(editOutput(negative(alone.basis), 0, prepend), graph), "pass", "the read only reads; its rows need no position check");
    const both = itemsOf(insideRun({ program, args: readArgs(), answers: ["citing", "early"] }));
    // The read's own output must carry the new row too: edit it as the claimed read result.
    const withOut = editOutput(negative(both.basis), 1, prepend);
    const meter = new CalculationWork();
    assert.equal(stage(withOut, graph, meter), "fail", "the discovery defeats the calculation at the position check");
  });

  test("both modes in one run: the whole search reuses every incoming question it shares with the parts search", () => {
    const program = inside({ after: [decl.ins("whole", discoverOp(tx("u"), opd("seeds"), opd("roles"), tx("whole")))],
      outputs: [...ECHOES_OUTPUTS, decl.out("wholeHits", P_T, opd("whole", "rows"))] });
    const p = insideRun({ program, answers: ["citing", "wholeHits"], candidates: [] });
    const run = runOf(p);
    const shared = runShared(run);
    const parts = runDiscovery(run, 0, 0);
    const whole = runDiscovery(run, 0, 2);
    assert.ok(parts.executed && whole.executed);
    assert.deepEqual([parts.mode, whole.mode], ["whole-and-parts", "whole"]);
    // Whole at f finds a; at a nothing (only Occurrence(a,1) is cited): visits f, a; four uses, all hits.
    assert.deepEqual([whole.visits, whole.demands], [2, 4]);
    for (let k = 0; k < whole.demands; k += 1) {
      const dm = sharedDiscoveryDemand(shared, whole.step, k);
      const twin = sharedPartsIncoming(shared, parts.step, dm.visit, 0, dm.role, dm.component);
      assert.equal(dm.entry, twin.entry, `whole demand ${k} reuses the parts entry`);
    }
    assert.deepEqual([sharedUseCount(shared), sharedEntries(shared)], [30, 26]);
    assert.equal((p.log as Log).filter((c) => c.kind === "answer").length, 26, "no second answer");
    const x = itemsOf(p);
    const calc = calculated(x.basis, graphOf(program, []));
    assert.equal(calculationUses(calc), 30);
    assert.deepEqual([calculationDiscovery(calc, 0).mode, calculationDiscovery(calc, 1).mode], ["whole-and-parts", "whole"]);
    for (let u = 26; u < 30; u += 1) assert.equal(calculationUseKind(calc, u), "discovery");
    assert.equal(calculationDiscoveryUse(calc, 26).entry, calculationPartsIncoming(calc, 0, 0, 0, 0, 0).entry);
    assert.throws(() => calculationDiscoveryUse(calc, 0), TypeError, "a parts use");
    assert.throws(() => calculationPartsUse(calc, 26), TypeError, "a whole use");
  });

  test("a computed seed operand from an earlier port reserves at the instruction and runs the same search", () => {
    // first = Inside's distinct citing (g, a, h); again = whole-and-parts from those seeds with the same roles.
    const program = inside({ after: [decl.ins("again", discoverOp(tx("u"), opd("distinct", "rows"), opd("roles"), tx("whole-and-parts")))],
      outputs: [...ECHOES_OUTPUTS, decl.out("again", P_T, opd("again", "rows"))] });
    const p = insideRun({ program, answers: ["citing", "again"], candidates: [] });
    const run = runOf(p);
    const again = runDiscovery(run, 0, 2);
    assert.ok(again.executed);
    const m = insideModel(["g", "a", "h"], ["uses"]);
    assert.deepEqual([again.visits, again.demands], [m.visits.length, m.demands.length]);
    assert.equal(payloadOf(enc(again.value)), clean(citationsPayload(m)), "the model's citations from g, a, h");
    assert.equal((p.log as Log).filter((c) => c.kind === "answer").length, 26, "every question of the second search is a hit");
    assert.equal(stage(itemsOf(p).basis, graphOf(program, [])), "pass");
  });
});

/** Add one row (already in its typed place `at`) to the response of the entry matched by `pick`. */
function addRow(basis: string, pick: (e: string[]) => boolean, extra: string, at: number): string {
  const items = arrayItems(basis);
  const entries = arrayItems(items[9]!).map((h) => {
    const e = arrayItems(h);
    if (!pick(e)) return h;
    const [type, payload] = arrayItems(e[5]!);
    const rows = arrayItems(payload!);
    rows.splice(at, 0, clean(extra));
    e[5] = clean(ar(type!, ar(...rows)));
    return clean(ar(...e));
  });
  items[9] = clean(ar(...entries));
  return clean(ar(...items));
}
/** Replace field k's payload of the outputs record (item 10). */
function editOutput(basis: string, k: number, f: (payload: string) => string): string {
  const items = arrayItems(basis);
  const [type, payload] = arrayItems(items[10]!);
  const fields = arrayItems(payload!);
  fields[k] = clean(f(fields[k]!));
  items[10] = clean(ar(type!, ar(...fields)));
  return clean(ar(...items));
}
/** Replace the entries (item 9) by a function of their parsed items. */
function editEntries(basis: string, f: (entries: string[][]) => string[][]): string {
  const items = arrayItems(basis);
  const entries = f(arrayItems(items[9]!).map(arrayItems));
  items[9] = clean(ar(...entries.map((e) => clean(ar(...e)))));
  return clean(ar(...items));
}

// ---------------------------------------------------------------------------------------------
// Claimed positions on calculation (3.63, "What an offline reader can recover")

describe("claimed positions after transport", () => {
  const X = itemsOf(insideRun());
  const isLPtrA = (e: string[]) => e[0] === clean(tx("L")) && e[1] === clean(tx("pointers")) && e[2] === clean(ar(REF_KEY_T, refKey(REF.a!)));
  /** L and R entries for (uses, Occurrence(a, at)): complete misses, keyed and sorted in place by rebuilding the group order. */
  const addMisses = (basis: string, positions: readonly bigint[]) => editEntries(basis, (entries) => {
    const extra: string[][] = [];
    for (const comp of ["L", "R"]) {
      for (const at of positions) {
        const key = clean(ar(RT, ar(tx("uses"), tg.occ(REF.a!, at))));
        extra.push([clean(tx(comp)), clean(tx("incoming")), key, clean(ar(ar(bs(K), "f5"))), "01", clean(ar(ar("0d", rec(["key", RT], ["value", POINTER_T])), "80"))]);
      }
    }
    return sortEntries([...entries, ...extra]);
  });
  const withPositions = (basis: string, rows: readonly (readonly [bigint | string, string])[]) => {
    // rows: [position number payload, role], each a copy of the inference with a claimed position; inserted before row 0 (context None, lowest first).
    // Each new position exceeds 1: after the inference row (row 0), before the context Some row.
    let b = basis;
    rows.forEach(([pos, role], i) => {
      b = addRow(b, isLPtrA, row(refKey(REF.a!), pointer(null, pos as never, REF.a!, role, tg.text("narrow"))), 1 + i);
    });
    return b;
  };

  test("a distinct claimed row at the same position (its role changed): one target, both links kept", () => {
    // Insert (None, 1, a, quotes, "narrow") after the inference row: same context and position; role quotes > inference.
    const basis = addRow(X.basis, isLPtrA, row(refKey(REF.a!), pointer(null, 1, REF.a!, "quotes", tg.text("narrow"))), 1);
    assert.equal(stage(basis, GRAPH), "pass");
    const calc = calculated(basis, GRAPH);
    assert.deepEqual(calculationPartsTarget(calc, 0, 1, 2).contributors, [{ use: 6, row: 0 }, { use: 6, row: 1 }], "two links, one response");
    assert.deepEqual(calculationPartsTarget(calc, 0, 1, 1).contributors, [{ use: 6, row: 2 }]);
    assert.equal(calculationPartsExposed(calc, 6, 1).target, 2);
    assert.equal(calculationDiscovery(calc, 0).demands, 26, "no extra question");
  });

  test("positions 2^53 and 2^53 + 1 together, then above 2^64, with matching claimed keys and results: exact bigint targets", () => {
    for (const ps of [[2n ** 53n, 2n ** 53n + 1n], [2n ** 64n + 5n]] as const) {
      const basis = addMisses(withPositions(X.basis, ps.map((p) => [p, "inference"] as const)), ps);
      const meter = new CalculationWork();
      assert.equal(stage(basis, GRAPH, meter), "pass", ps.join(","));
      const calc = calculated(basis, GRAPH);
      const v = calculationPartsVisit(calc, 0, 1);
      assert.equal(v.targets, 3 + ps.length);
      const got = Array.from({ length: v.targets }, (_, t) => calculationPartsTarget(calc, 0, 1, t).position);
      assert.deepEqual(got, [null, 0n, 1n, ...ps], "exact and in increasing order; adjacent values stay distinct");
      assert.equal(calculationDiscovery(calc, 0).demands, 26 + 2 * ps.length);
    }
  });

  test("a negative or fractional generating position defeats calculation; the ordinary incoming control keeps any Number", () => {
    for (const [name, num] of [["negative", ar(int(-1), "01")], ["fractional", ar(int(1), int(2))], ["negative fraction", ar(int(-1), int(2))]] as const) {
      // Each is below 1, so it precedes the inference row in Pointer order.
      const basis = addRow(X.basis, isLPtrA, row(refKey(REF.a!), pointer(null, num, REF.a!, "inference", tg.text("narrow"))), 0);
      const meter = new CalculationWork();
      assert.equal(stage(basis, GRAPH, meter), "fail", name);
      assert.deepEqual([meter.lookups, meter.misses], [8, 0], `${name}: after the pointers batch at a, no miss`);
    }
    // The control: a returned incoming citation at position −1/2 is a Number like any other (3.62's conditional case).
    const key = ar(tx("uses"), tg.ref(REF.a!));
    const control = editEntries(X.basis, (entries) => entries.map((e) => {
      if (!(e[0] === clean(tx("L")) && e[1] === clean(tx("incoming")) && e[2] === clean(ar(RT, key)))) return e;
      const r = row(key, pointer(null, ar(int(-1), int(2)), REF.f!, "uses", tg.ref(REF.a!)));
      return [...e.slice(0, 5), clean(ar(ar("0d", rec(["key", RT], ["value", POINTER_T])), ar(r)))];
    }));
    // Results must carry f's new citation: citing gains f, citations gain the new Pointer (first: position −1/2 is lowest).
    const changed = editOutput(control, 0, (payload) => {
      const refs = arrayItems(payload);
      return ar(...[...refs, clean(ar(bs(REF.f!)))].sort((x, y) => Buffer.compare(unhex(x), unhex(y))));
    });
    const items = arrayItems(changed);
    const [ct, cp] = arrayItems(items[11]!);
    const fields = arrayItems(cp!);
    fields[0] = clean(ar(clean(pointer(null, ar(int(-1), int(2)), REF.f!, "uses", tg.ref(REF.a!))), ...arrayItems(fields[0]!)));
    items[11] = clean(ar(ct!, ar(...fields)));
    const conditional = clean(ar(...items));
    assert.equal(stage(conditional, GRAPH), "pass", "conditional calculation");
    assert.equal(verifyInside({ ...claimOfItems(X), basis: conditional, replay: replayHex(X.evaluation, conditional) }).r.ok, false, "verification fails separately");
  });

  test("§50's position −1 copy at entry 10 with entry 23 removed: stop at missing use 7 (eight lookups, one miss); restored at ten uses: no ExecutionLimit", (t) => {
    const negative = addRow(X.basis, isLPtrA, row(refKey(REF.a!), pointer(null, -1, REF.a!, "inference", tg.text("narrow"))), 0);
    const removed = editEntries(negative, (entries) => entries.filter((_, i) => i !== 23));
    const inputs1 = inputsOf(removed, GRAPH);
    const m1 = new CalculationWork();
    const r1 = calculateLowered(inputs1, {}, m1);
    assert.equal(r1.ok, false);
    assert.deepEqual([m1.lookups, m1.misses, m1.discoveryPositions], [8, 1, 1], "the batch first: the impossible position is never reached");
    // Entry 23 restored, the use limit lowered to ten: the position defeats the calculation first.
    const m2 = new CalculationWork();
    // The only three-row pointers response is the edited one. Watch its payload directly
    // after the input checks. An eager map over all three rows would hide the extra reads.
    const rows: string[] = [];
    let checking = false;
    const freeze = Object.freeze;
    const guard = t.mock.method(Object, "freeze", (x: unknown) => {
      if (Array.isArray(x) && x.length === 3 && Array.isArray(x[0]) && x[0].length === 2 &&
          Array.isArray(x[0][0]) && x[0][0].length === 1 && Array.isArray(x[0][1]) && x[0][1].length === 5) {
        return new Proxy(freeze(x), {
          get(target, key) {
            if (checking && typeof key === "string" && /^\d+$/.test(key)) rows.push(key);
            return Reflect.get(target, key);
          },
        });
      }
      return freeze(x);
    });
    try {
      const inputs = inputsOf(negative, GRAPH);
      checking = true;
      assert.equal(calculateLowered(inputs, { uses: 10 }, m2).ok, false);
      assert.deepEqual(rows, ["0"]);
    } finally {
      checking = false;
      guard.mock.restore();
    }
    assert.deepEqual([m2.lookups, m2.misses, m2.discoveryReserved, m2.discoveryPointerRows], [8, 0, 10, 2], "eight lookups, zero misses; f 4 + 2, a 4 reserved");
    // Neither case asks incoming at a: the eight lookups are f's six and a's two pointers.
    // The unedited example at ten uses: ExecutionLimit reserving four more uses for a's two positions.
    const m3 = new CalculationWork();
    assert.throws(() => calculateLowered(inputsOf(X.basis, GRAPH), { uses: 10 }, m3), ExecutionLimit);
    assert.deepEqual([m3.lookups, m3.discoveryReserved, m3.discoveryPositions], [8, 14, 3]);
  });
});

/** 14 §2 order of raw entries: name, index code (incoming before pointers), then the encoded key pair. */
function sortEntries(entries: string[][]): string[][] {
  const code = (i: string) => (i === clean(tx("incoming")) ? 3 : i === clean(tx("pointers")) ? 5 : 9);
  return [...entries].sort((x, y) => Buffer.compare(unhex(x[0]!), unhex(y[0]!)) || code(x[1]!) - code(y[1]!) || Buffer.compare(unhex(x[2]!), unhex(y[2]!)));
}

// ---------------------------------------------------------------------------------------------
// Static faults, handles, copies and fresh processes

const at = (...ks: number[]) => `invalid-program ${JSON.stringify(ks.map((k) => ["instructions", k]))}`;
const standalone = (h: string) => refusal(checkProgram(unhex(h)));
const closure = (h: string, items: readonly string[] = []) => refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup));

describe("static faults at roots, idle sites and imports", () => {
  test("a faulty whole-and-parts discovery at an idle spare and in an imported child, with full sites", () => {
    const bad = discoverOp(tx("v"), opd("seeds"), opd("roles"), tx("whole-and-parts"));
    assert.equal(standalone(inside({ after: [decl.ins("spare", bad)] })), at(2));
    const child = inside({ after: [decl.ins("spare", bad)] });
    const parent = (pin: string) => clean(program({ params: ECHOES_PARAMS, imports: [imp("inside", pin, INSIDE_IFACE)], outputs: [decl.out("o", I_T, opd("seeds"))] }));
    assert.equal(standalone(parent(sha(child))), "ok");
    assert.equal(closure(parent(sha(child)), [child]), 'invalid-program [["imports",0],["instructions",2]]');
    assert.equal(closure(parent(sha(INSIDE)), [INSIDE]), "ok");
    // A fault in a later declaration, formerly hidden by 3.62's stop, at the root.
    assert.equal(standalone(inside({ after: [decl.ins("spare", discoverOp(tx("u"), opd("roles"), opd("roles"), tx("whole")))] })), at(2));
  });
});

describe("inspection: handles, positions, copies and refused accessors", () => {
  const p = insideRun();
  const run = runOf(p);
  const shared = runShared(run);
  const d = runDiscovery(run, 0, 0);
  assert.ok(d.executed);
  const calc = calculated(itemsOf(p).basis, GRAPH);

  test("bad positions throw RangeError, −0 included; forged handles and wrong step kinds throw TypeError", () => {
    for (const bad of [-1, -0, 0.5, 4, NaN, "0"] as unknown[]) {
      assert.throws(() => sharedPartsVisit(shared, d.step, bad as number), RangeError, `visit ${String(bad)}`);
      assert.throws(() => calculationPartsVisit(calc, 0, bad as number), RangeError, `calc visit ${String(bad)}`);
    }
    assert.throws(() => sharedPartsVisit(shared, -0, 0), RangeError, "a −0 step");
    assert.throws(() => sharedPartsTarget(shared, d.step, 0, 2), RangeError, "f has two targets");
    assert.throws(() => sharedPartsTarget(shared, d.step, 1, -0), RangeError);
    assert.throws(() => sharedPartsIncoming(shared, d.step, 1, 3, 0, 0), RangeError, "a has three targets");
    assert.throws(() => sharedPartsIncoming(shared, d.step, 1, 0, 1, 0), RangeError, "one role");
    assert.throws(() => sharedPartsPointers(shared, d.step, 1, 2), RangeError, "two components");
    assert.throws(() => sharedPartsDemand(shared, d.step, 26), RangeError);
    assert.throws(() => sharedPartsExposed(shared, d.step, 2, 0), RangeError, "an incoming demand exposes nothing");
    assert.throws(() => sharedPartsExposed(shared, d.step, 6, 2), RangeError, "two pointers rows");
    assert.throws(() => calculationPartsExposed(calc, 2, 0), RangeError);
    assert.throws(() => calculationPartsTarget(calc, 0, 1, -0), RangeError);
    assert.throws(() => calculationPartsIncoming(calc, 0, 1, 0, 0, -0), RangeError);
    assert.throws(() => calculationPartsPointers(calc, 1, 0, 0), RangeError, "one discovery");
    assert.throws(() => sharedPartsVisit({} as SharedRun, 0, 0), TypeError);
    assert.throws(() => sharedDiscoveryAt(shared, d.step, 0, 0, 0), TypeError, "a whole accessor on a parts step");
    assert.throws(() => sharedDiscoveryDemand(shared, d.step, 0), TypeError);
    assert.throws(() => calculationDiscoveryUse(calc, 0), TypeError);
    assert.throws(() => sharedDiscoveryMisses(shared, d.step, "body" as never), TypeError);
    assert.throws(() => runDemandSlot(run, d.step, "read", 0), RangeError);
    assert.deepEqual(runDemandSlot(run, d.step, "discovery", 7), { slot: 0, position: 1, column: 1, name: "R" }, "pointers demand 7 is R's");
  });

  test("fresh copies: changing a returned Ref, list or record never changes a later inspection; authored position 0n is valid", () => {
    const v = sharedPartsVisit(shared, d.step, 1);
    v.ref.fill(0);
    assert.equal(hex(sharedPartsVisit(shared, d.step, 1).ref), REF.a);
    const t = sharedPartsTarget(shared, d.step, 1, 1);
    assert.equal(t.position, 0n);
    t.contributors.length = 0;
    assert.deepEqual(sharedPartsTarget(shared, d.step, 1, 1).contributors, [{ demand: 6, row: 1 }]);
    assert.ok(t.tag.kind === "occurrence");
    t.tag.ref.fill(0);
    assert.equal(hex((sharedPartsTarget(shared, d.step, 1, 1).tag as { ref: Uint8Array }).ref), REF.a);
    assert.ok(Object.isFrozen(sharedPartsDemand(shared, d.step, 0)));
    const misses = sharedDiscoveryMisses(shared, d.step, "pointers");
    misses.length = 0;
    assert.deepEqual(sharedDiscoveryMisses(shared, d.step, "pointers"), [1, 7, 14, 21]);
    assert.deepEqual(sharedDiscoveryMisses(shared, d.step, "incoming").length, 15);
    const cv = calculationPartsVisit(calc, 0, 1);
    cv.ref.fill(0);
    assert.equal(hex(calculationPartsVisit(calc, 0, 1).ref), REF.a);
    const st = sharedStep(shared, d.step);
    assert.ok(st.kind === "discover");
    assert.deepEqual([st.mode, st.demands, st.targets], ["whole-and-parts", 26, 9]);
  });

  test("a host exception in a callback propagates; no handle returns", () => {
    const boom: Vary = (s) => s.R!.answers.set(qPtr(W, R9, "a"), () => {
      throw new RangeError("host");
    });
    assert.throws(() => insideRun({ vary: boom }), (e: unknown) => e instanceof RangeError && (e as Error).message === "host");
  });

  test("a reused meter accumulates; allowances are fresh per calculation", () => {
    const meter = new CalculationWork();
    calculated(itemsOf(p).basis, GRAPH, meter);
    const once = [meter.discoveryUses, meter.discoveryPointers, meter.discoveryPositions, meter.discoveryComparisons];
    assert.deepEqual(once, [26, 8, 5, 1], "eight pointers uses, five positions, one comparison (a's two)");
    calculated(itemsOf(p).basis, GRAPH, meter);
    assert.deepEqual([meter.discoveryUses, meter.discoveryPointers, meter.discoveryPositions, meter.discoveryComparisons], once.map((n) => 2 * n));
  });

  test("each changed module loaded first in a fresh process", () => {
    for (const mod of ["internal/discover.ts", "internal/decisions.ts", "internal/shared.ts", "internal/program.ts", "internal/program-work.ts", "internal/calculation.ts",
      "calculation.ts", "shared.ts", "program.ts", "value.ts"]) {
      const url = new URL(`../src/${mod}`, import.meta.url).href;
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(url)});`],
        { encoding: "utf8", timeout: 60_000, env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=512" } });
      assert.equal(r.status, 0, `${mod}: ${r.stderr}`);
    }
  });
});
