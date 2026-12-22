// Slice 3.62 (docs/alg2/3-62-echoes.md), evidence 3: integration and failures. Discovery decisions
// allowed and denied, in a skipped call too; candidates from an unused port; K and roles from earlier
// instructions, a call port included; discovery and a correction in both orders over one shared run,
// on execution and after transport; an earlier strict read that disagrees in inventory with a later
// discovery; discovery §8's "A conflict behind an omission" through the program, with the private
// symbolic comparison only for the identity collision; handles, positions, copies, host fields,
// exceptions and fresh processes. Expected rows and requests come from the bodies, the holdings and
// §8's text.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  calculationCorrections, calculationDiscovery, calculationDiscoveryContributors, calculationDiscoveryMisses, calculationDiscoveryUse,
  calculationDiscoveryVisit, calculationIncomingUse, calculationUse, calculationUseKind, calculationUses,
} from "../src/calculation.ts";
import { runSymbolicContext } from "../src/internal/program.ts";
import {
  runCorrection, runDemandSlot, runDiscovery, runEntry, runInstanceInstruction, runSequence, runShared, runStepColumn, runStepKind, runStepPosition,
  runStepSlot, runStepSlots, type Decision, type ProgramRun,
} from "../src/program.ts";
import {
  sharedDemands, sharedDiscoveryAt, sharedDiscoveryContributors, sharedDiscoveryDemand, sharedDiscoveryMisses, sharedDiscoveryVisit, sharedEntries,
  sharedEntry, sharedStep, sharedUse, sharedUseCount, type SharedRun,
} from "../src/shared.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { itemsOf } from "./accord-fixture.ts";
import { decl, opd, program, I_, X } from "./policy-fixture.ts";
import { arg, call, imp, src } from "./calls-fixture.ts";
import { BODY, incomingAt, L0, NEG_EMPTY, NOTE1, NOTE2, offer, offerFresh, qIn, R0, REF, stipulated, withhold, type Vary } from "./rows-fixture.ts";
import {
  ar, CHAIN, chainArgs, clean, discoverOp, ECHOES, ECHOES_IFACE, ECHOES_OUTPUTS, ECHOES_PARAMS, echoes, echoInputs, echoModel, echoRun, hex, I_T, keysHex, P_T, Q_T,
  rolesHex, seedsHex, sha, tx, unhex, verifyEcho, V_T, type EchoRun,
} from "./echoes-fixture.ts";
import { pairHex, refRows } from "./echoes-paths.ts";
import { claimOfItems } from "./accord-fixture.ts";

const runOf = (p: ReturnType<typeof echoRun>): ProgramRun => {
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  return p.r.outcome.run;
};
const answersOf = (log: unknown[]) => (log as { kind: string; arg: string }[]).filter((c) => c.kind === "answer").map((c) => c.arg);
const askedAt = (log: unknown[], comp: "L" | "R", role: string, letter: string) => answersOf(log).includes(qIn(comp === "L" ? L0 : R0, role, REF[letter]!));
const echoCall = (selected: readonly string[]) =>
  call("echoes", [arg("seeds", "relation", opd("seeds")), arg("roles", "relation", opd("roles"))], [src("u", "u")], selected);

// ---------------------------------------------------------------------------------------------

describe("decisions: one discovery decision per declared discover, before any data", () => {
  test("Echoes asks execution, slot u, then one discovery decision with its slot and columns; a denial refuses before data", () => {
    const seen: Decision[] = [];
    runOf(echoRun({ decide: (d) => (seen.push(d), true) }));
    assert.deepEqual(seen.map((d) => d.kind), ["execution", "slot", "discovery"]);
    assert.deepEqual(seen[2], { kind: "discovery", path: [], ordinal: 0, slot: 0, columns: [0, 1] });
    assert.ok(Object.isFrozen(seen[2]) && Object.isFrozen((seen[2] as { columns: readonly number[] }).columns));
    for (const reply of [false, undefined]) {
      const p = echoRun({ decide: (d) => (d.kind === "discovery" ? (reply as never) : true) });
      assert.equal(refusal(p.r.outcome), 'invalid-binding [["instructions",0]]', String(reply));
      assert.deepEqual(p.log, []);
    }
    // Key decisions belong to reads only.
    assert.ok(echoRun({ decide: (d) => d.kind !== "key" && d.kind !== "correction" }).r.outcome.ok);
    assert.throws(() => echoRun({ decide: (d) => {
      if (d.kind === "discovery") throw new RangeError("host");
      return true;
    } }), RangeError);
    assert.throws(() => echoRun({ decide: (d) => (d.kind === "discovery" ? (1 as never) : true) }), TypeError);
  });

  test("in a skipped call the discovery is still asked; a denial there refuses with the call prefix; an unused port supplies no candidate", () => {
    const parent = clean(program({
      params: ECHOES_PARAMS, slots: [decl.slot("u")], imports: [imp("echoes", sha(ECHOES), ECHOES_IFACE)],
      instructions: [decl.ins("idle", echoCall(["citing"]))],
      outputs: [decl.out("seeds", I_T, opd("seeds")), decl.out("idleCiting", I_T, opd("idle", "citing"))],
    }));
    const go = (decide: (d: Decision) => boolean, candidates: string[] = []) =>
      retain({ ...echoInputs({ program: parent, children: [ECHOES], answers: ["seeds"], candidates }), decide });
    const seen: Decision[] = [];
    assert.ok(go((d) => (seen.push(d), true)).r.outcome.ok);
    assert.deepEqual(seen.filter((d) => d.kind === "discovery").map((d) => [d.path, d.ordinal]), [[[0], 0]]);
    const denied = go((d) => d.kind !== "discovery");
    assert.equal(refusal(denied.r.outcome), 'invalid-binding [["instructions",0],["instructions",0]]');
    assert.deepEqual(denied.log, []);
    assert.equal(refusal(go(() => true, ["idleCiting"]).r.outcome), "invalid-binding []");
  });
});

// ---------------------------------------------------------------------------------------------
// K and roles from earlier instructions, a call port included

const chainRun = (o: EchoRun = {}) => echoRun({ program: CHAIN, children: [ECHOES], answers: ["again"], candidates: [], args: chainArgs(), ...o });

describe("K and roles from earlier instructions", () => {
  test("seeds from a call port and roles from a projection: §8's uses search from b, d, a, c, all eight demands reused", () => {
    const p = chainRun();
    const run = runOf(p);
    const again = runDiscovery(run, 0, 2);
    assert.ok(again.executed);
    const m = echoModel(["b", "d", "a", "c"], ["uses"]);
    assert.deepEqual(refRows(again.seeds), m.seeds.map((l) => REF[l]));
    assert.equal(again.demands, 8);
    assert.deepEqual(m.visits, ["b", "d", "a", "c"], "nothing beyond the seeds");
    assert.deepEqual(answersOf(p.log).length, 20, "every answer was already in the shared run");
    const shared = runShared(run);
    assert.equal(sharedUseCount(shared), 28);
    for (let d = 0; d < 8; d += 1) assert.equal(sharedDiscoveryDemand(shared, again.step, d).rows, m.demands[d]!.rows.length);
    const calc = calculated(itemsOf(p).basis, graphOf(CHAIN, [ECHOES]));
    assert.equal(calculationUses(calc), 28);
    assert.equal(verifyEcho(claimOfItems(itemsOf(p)), {}, echoInputs({ program: CHAIN, children: [ECHOES], answers: ["again"], candidates: [], args: chainArgs() }) as never)
      .r.ok, true);
  });
});

// ---------------------------------------------------------------------------------------------
// Discovery and a correction in one shared run

const IGNORE = ar(ar(), tx("ignore"));
const FIX = ar(tx("correct"), opd("seeds"), tx("u"), opd("roles"), tx("u"), tx("u"), IGNORE);
const mixed = (order: "discover first" | "correct first") => clean(program({
  params: ECHOES_PARAMS, slots: [decl.slot("u")],
  instructions: order === "discover first" ? [decl.ins("found", discoverOp()), decl.ins("fix", FIX)] : [decl.ins("fix", FIX), decl.ins("found", discoverOp())],
  outputs: [decl.out("citations", P_T, opd("found", "rows")), decl.out("keep", I_T, opd("fix", "survivors"))],
}));
const mixedRun = (order: "discover first" | "correct first", o: EchoRun = {}) =>
  echoRun({ program: mixed(order), answers: ["citations", "keep"], candidates: [], ...o });

describe("discovery and a correction in both orders", () => {
  for (const order of ["discover first", "correct first"] as const) {
    test(`${order}: 24 uses of 20 entries, two steps, no endpoint read, no extra pin or delivery on a hit; calculation and transport agree`, () => {
      const p = mixedRun(order);
      const run = runOf(p);
      const shared = runShared(run);
      assert.deepEqual([sharedEntries(shared), sharedUseCount(shared)], [20, 24]);
      const kinds = Array.from({ length: 24 }, (_, u) => sharedUse(shared, u).kind);
      const fix = order === "discover first" ? 1 : 0;
      assert.deepEqual([runStepKind(run, fix), runStepKind(run, 1 - fix)], ["correct", "discover"]);
      assert.equal(kinds.filter((k) => k === "incoming").length, 4, "the correction visits just f");
      assert.equal(kinds.filter((k) => k === "discovery").length, 20);
      assert.equal(kinds.filter((k) => k === "endpoint" || k === "source").length, 0);
      for (const k of ["endpoint", "source"] as const) assert.equal(sharedDemands(shared, fix, k), 0);
      const log = p.log as { kind: string }[];
      assert.equal(log.filter((c) => c.kind === "pins").length, 20);
      assert.equal(log.filter((c) => c.kind === "answer").length, 20);
      // The correction's four incoming entries are the discovery's entries at f.
      for (let d = 0; d < 4; d += 1) {
        const visitF = sharedDiscoveryDemand(shared, 1 - fix, d);
        assert.equal(visitF.visit, 0);
        assert.equal(sharedEntry(shared, fix, "incoming", d), visitF.entry, `incoming ${d}`);
      }
      const c = runCorrection(run, 0, order === "discover first" ? 1 : 0);
      assert.ok(c.executed);
      const items = itemsOf(p);
      const calc = calculated(items.basis, graphOf(mixed(order), []));
      assert.equal(calculationUses(calc), 24);
      assert.equal(calculationCorrections(calc), 1);
      const kindsAfter = Array.from({ length: 24 }, (_, u) => calculationUseKind(calc, u));
      assert.deepEqual(kindsAfter, kinds.map((k) => (k === "discovery" ? "discovery" : "incoming")));
      for (let u = 0; u < 24; u += 1) {
        if (kindsAfter[u] === "incoming") assert.throws(() => calculationDiscoveryUse(calc, u), TypeError);
        else assert.throws(() => calculationIncomingUse(calc, u), TypeError);
      }
      assert.throws(() => calculationUse(calc, 0), TypeError);
      assert.equal(verifyEcho(claimOfItems(items), {}, echoInputs({ program: mixed(order), answers: ["citations", "keep"], candidates: [] }) as never).r.ok, true);
    });
  }

  test("an earlier strict read that disagrees in inventory with a later discovery: each passes alone, together incomplete at the discovery", () => {
    // L answers (note, Ref(f)) with qualification 2: the same archive inventory as every other L answer, at 1.
    const note: Vary = (s) => offerFresh(s.L!, qIn(L0, "note", REF.f!), NEG_EMPTY, [], "01", "02");
    const params = [...ECHOES_PARAMS, decl.param("keys", "relation", Q_T)];
    const both = clean(program({
      params, slots: [decl.slot("u")],
      instructions: [decl.ins("early", I_.read("u", "incoming", opd("keys"))), decl.ins("found", discoverOp())],
      outputs: [decl.out("early", V_T, opd("early", "rows")), decl.out("citations", P_T, opd("found", "rows"))],
    }));
    const args: [string, string][] = [["seeds", seedsHex(["f"])], ["roles", rolesHex(["quotes", "uses"])], ["keys", keysHex([["note", "f"]])]];
    const go = (answers: string[]) => echoRun({ program: both, answers, candidates: [], args, vary: note, binding: "L" });
    assert.ok(go(["early"]).r.outcome.ok, "the read alone");
    assert.ok(go(["citations"]).r.outcome.ok, "the discovery alone");
    const p = go(["early", "citations"]);
    assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",1]]');
  });
});

// ---------------------------------------------------------------------------------------------
// Discovery §8, "A conflict behind an omission", through the program

const committedMissAtA: Vary = (s) => offerFresh(s.L!, qIn(L0, "uses", REF.a!), NEG_EMPTY, []);
const notesAtD: Vary = (s) => offer(s.R!, qIn(R0, "quotes", REF.d!), stipulated(qIn(R0, "quotes", REF.d!), NEG_EMPTY), NEG_EMPTY, [NOTE1, NOTE2]);
const withheldAtA: Vary = (s) => withhold(s.L!, qIn(L0, "uses", REF.a!), incomingAt(L0, "uses", REF.a!).resp, [BODY.c!]);
const withheldAtB: Vary = (s) => withhold(s.L!, qIn(L0, "uses", REF.b!), incomingAt(L0, "uses", REF.b!).resp, [BODY.c!]);
const all = (...vs: Vary[]): Vary => (s) => {
  for (const v of vs) v(s);
};
/** The notes' Refs at one symbolic address: only for the identity comparison. */
const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(hex(NOTE2)) ? unhex(sha(hex(NOTE1))) : ref);
/** Echoes followed by an ordinary read that must never run after a refusal. */
const WITH_TAIL = echoes({
  params: [...ECHOES_PARAMS, decl.param("keys", "relation", Q_T)],
  after: [decl.ins("tail", I_.read("u", "incoming", opd("keys")))],
  outputs: [...ECHOES_OUTPUTS, decl.out("tail", V_T, opd("tail", "rows"))],
});
const tailArgs = (seeds: string[] = ["f"]): [string, string][] =>
  [["seeds", seedsHex(seeds as never)], ["roles", rolesHex(["quotes", "uses"])], ["keys", keysHex([["note", "f"]])]];
/** The tail's own answers are listed, so a run that wrongly passes the discovery reaches it. */
const tailListed: Vary = (s) => {
  offerFresh(s.L!, qIn(L0, "note", REF.f!), NEG_EMPTY, []);
  offerFresh(s.R!, qIn(R0, "note", REF.f!), NEG_EMPTY, []);
};
const tailRun = (vary: Vary, binding: "LR" | "RL" = "LR", seeds: string[] = ["f"]) =>
  echoRun({ program: WITH_TAIL, answers: ["citing", "tail"], candidates: [], args: tailArgs(seeds), vary: all(vary, tailListed), binding });
const symbolic = (vary: Vary, binding: "LR" | "RL" = "LR", seeds: string[] = ["f"]) => {
  const o = echoInputs({ program: WITH_TAIL, args: tailArgs(seeds), vary: all(vary, tailListed), binding });
  return runSymbolicContext(graphOf(WITH_TAIL, []), o.args(), ["citing", "tail"], null, o.table([]), o.assignments, [], () => true, notesCollide);
};

describe("discovery §8: a conflict behind an omission, through the program", () => {
  test("a committed empty answer for a at L: c (from b) and d are still asked; incomplete at instructions[0]; the tail never runs", () => {
    for (const binding of ["LR", "RL"] as const) {
      const p = tailRun(committedMissAtA, binding);
      assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",0]]', binding);
      for (const l of ["c", "d"]) assert.ok(askedAt(p.log, "L", "uses", l) && askedAt(p.log, "R", "quotes", l), `${binding}: ${l} asked`);
      assert.ok(!answersOf(p.log).some((q) => q === qIn(L0, "note", REF.f!) || q === qIn(R0, "note", REF.f!)), "no later step");
    }
  });

  test("with two unequal unused notes at R's quotes request at d: identity-conflict under the symbolic comparison, in either slot order; incomplete with real Refs", () => {
    const vary = all(committedMissAtA, notesAtD);
    for (const binding of ["LR", "RL"] as const) {
      assert.deepEqual(symbolic(vary, binding), { ok: false, reason: "identity-conflict", site: [["instructions", 0]] }, binding);
      assert.equal(refusal(tailRun(vary, binding).r.outcome), 'incomplete [["instructions",0]]', `${binding}: real distinct bodies`);
    }
    assert.deepEqual(symbolic(committedMissAtA), { ok: false, reason: "incomplete", site: [["instructions", 0]] }, "no notes, no conflict");
    // The unchanged stores pass, the tail runs on its own listed answers, and no handle returns.
    const none: Vary = () => {};
    assert.deepEqual(symbolic(none), { ok: true });
    assert.ok(tailRun(none).r.outcome.ok);
  });

  test("a withheld answer for a: the conflict stays reachable by way of b; withheld at b too, c and d are never asked; seeding c reaches it again", () => {
    assert.deepEqual(symbolic(all(withheldAtA, notesAtD)), { ok: false, reason: "identity-conflict", site: [["instructions", 0]] });
    const hidden = all(withheldAtA, withheldAtB, notesAtD);
    assert.deepEqual(symbolic(hidden), { ok: false, reason: "incomplete", site: [["instructions", 0]] });
    const p = tailRun(hidden);
    assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",0]]');
    for (const l of ["c", "d"]) for (const comp of ["L", "R"] as const) for (const role of ["quotes", "uses"]) assert.ok(!askedAt(p.log, comp, role, l), `${l} never asked`);
    // The failed answers named c as a candidate: it never joined the queue.
    assert.deepEqual(answersOf(p.log).length, 12, "f, a and b only");
    assert.deepEqual(symbolic(hidden, "LR", ["f", "c"]), { ok: false, reason: "identity-conflict", site: [["instructions", 0]] }, "c as a seed");
  });
});

// ---------------------------------------------------------------------------------------------
// Handles, positions, copies and refused accessors

describe("inspection: handles, positions, copies and refused accessors", () => {
  const p = echoRun();
  const run = runOf(p);
  const shared = runShared(run);
  const d = runDiscovery(run, 0, 0);
  assert.ok(d.executed);

  test("the discovery accessors check the step, the positions and the handle", () => {
    assert.throws(() => sharedDiscoveryVisit({} as SharedRun, 0, 0), TypeError);
    assert.throws(() => sharedDiscoveryVisit(shared, 1, 0), RangeError);
    assert.throws(() => sharedDiscoveryVisit(shared, 0, 5), RangeError);
    assert.throws(() => sharedDiscoveryVisit(shared, 0, -1), RangeError);
    assert.throws(() => sharedDiscoveryVisit(shared, 0, 0.5), RangeError);
    assert.throws(() => sharedDiscoveryAt(shared, 0, 0, 2, 0), RangeError);
    assert.throws(() => sharedDiscoveryAt(shared, 0, 0, 0, 2), RangeError);
    assert.throws(() => sharedDiscoveryDemand(shared, 0, 20), RangeError);
    assert.throws(() => sharedDiscoveryContributors(shared, 0, 7), RangeError);
    assert.throws(() => sharedEntry(shared, 0, "incoming", 0), RangeError);
    assert.throws(() => sharedEntry(shared, 0, "other" as never, 0), TypeError);
    assert.throws(() => runDiscovery(run, 0, 1), RangeError, "distinct is not a discovery");
    assert.throws(() => runDiscovery(run, 1, 0), RangeError);
    assert.throws(() => runDiscovery({} as ProgramRun, 0, 0), TypeError);
    // The read-only and correction accessors refuse a discovery step explicitly.
    for (const f of [() => runStepSlot(run, 0), () => runStepColumn(run, 0, 0), () => runStepPosition(run, 0, 0), () => runStepSlots(run, 0),
      () => runSequence(run), () => runEntry(run, 0)]) assert.throws(f, TypeError);
    assert.throws(() => runCorrection(run, 0, 0), RangeError);
    assert.deepEqual(runDemandSlot(run, 0, "discovery", 3), { slot: 0, position: 1, column: 1, name: "R" });
    assert.throws(() => runDemandSlot(run, 0, "incoming", 0), RangeError);
    assert.throws(() => runDemandSlot(run, 0, "discovery", 20), RangeError);
    // runInstanceInstruction still gives the rows with the step.
    const x = runInstanceInstruction(run, 0, 0);
    assert.ok(x.executed);
    assert.deepEqual([x.step, x.read, pairHex(x.value)], [d.step, null, pairHex(d.value)]);
  });

  test("copies: every returned array and Ref is fresh; demand and use are consistent in both directions", () => {
    const v = sharedDiscoveryVisit(shared, 0, 0);
    v[0] = v[0]! ^ 0xff;
    assert.equal(hex(sharedDiscoveryVisit(shared, 0, 0)), REF.f);
    const c = sharedDiscoveryContributors(shared, 0, 2);
    (c as { demand: number }[]).push({ demand: 99 });
    assert.equal(sharedDiscoveryContributors(shared, 0, 2).length, 2);
    const misses = sharedDiscoveryMisses(shared, 0);
    misses.length = 0;
    assert.equal(sharedDiscoveryMisses(shared, 0).length, 13);
    const cols = d.columns;
    cols.push(7);
    const again = runDiscovery(run, 0, 0);
    assert.ok(again.executed);
    assert.deepEqual(again.columns, [0, 1]);
    for (let k = 0; k < 20; k += 1) {
      const dm = sharedDiscoveryDemand(shared, 0, k);
      assert.deepEqual(sharedDiscoveryAt(shared, 0, dm.visit, dm.role, dm.component), dm);
      const u = sharedUse(shared, dm.use);
      assert.deepEqual([u.step, u.kind, u.demand, u.entry], [0, "discovery", k, dm.entry]);
      assert.equal(sharedEntry(shared, 0, "discovery", k), dm.entry);
    }
    const st = sharedStep(shared, 0);
    assert.ok(st.kind === "discover");
    st.S.push(9);
    const st2 = sharedStep(shared, 0);
    assert.ok(st2.kind === "discover");
    assert.deepEqual(st2.S, [0, 1]);
    // The calculation's copies too.
    const calc = calculated(itemsOf(p).basis, graphOf(ECHOES, []));
    const ref = calculationDiscoveryVisit(calc, 0, 1);
    ref.fill(0);
    assert.equal(hex(calculationDiscoveryVisit(calc, 0, 1)), REF.a);
    assert.throws(() => calculationDiscoveryVisit(calc, 0, 5), RangeError);
    assert.throws(() => calculationDiscovery(calc, 1), RangeError);
    assert.throws(() => calculationDiscoveryContributors(calc, 0, 7), RangeError);
    assert.throws(() => calculationDiscoveryUse(calc, 20), RangeError);
    assert.throws(() => calculationDiscovery({} as never, 0), TypeError);
    const ms = calculationDiscoveryMisses(calc, 0);
    ms.pop();
    assert.equal(calculationDiscoveryMisses(calc, 0).length, 13);
    assert.deepEqual(calculationDiscovery(calc, 0).components, [0, 1]);
  });

  test("a host exception from an answer callback propagates unchanged, with no result", () => {
    const boom: Vary = (s) => s.R!.answers.set(clean(qIn(R0, "uses", REF.c!)), () => {
      throw new SyntaxError("store");
    });
    assert.throws(() => echoRun({ vary: boom }), SyntaxError);
  });

  test("one read per host field: every own property of each table column is read once, then never again", () => {
    const reads = new Map<string, number>();
    const o = echoInputs();
    const table = (log: unknown[]) => (o.table(log) as Record<string, unknown>[]).map((c, j) => {
      const out = {};
      for (const k of Object.keys(c)) {
        Object.defineProperty(out, k, {
          enumerable: true,
          get() {
            reads.set(`${j}.${k}`, (reads.get(`${j}.${k}`) ?? 0) + 1);
            return c[k];
          },
        });
      }
      return out;
    });
    const p = retain({ ...o, table });
    assert.ok(p.r.outcome.ok);
    assert.ok(reads.size >= 2 * 8, "both columns' fields were read");
    for (const [k, n] of reads) assert.equal(n, 1, k);
  });

  test("a fresh process loads each changed module first", () => {
    const here = fileURLToPath(new URL(".", import.meta.url));
    for (const m of ["../src/internal/shared.ts", "../src/internal/decisions.ts", "../src/internal/calculation.ts", "../src/internal/program.ts",
      "../src/internal/sequence-work.ts", "../src/internal/program-work.ts", "../src/shared.ts", "../src/program.ts", "../src/calculation.ts"]) {
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(new URL(m, `file://${here}`).href)});`], {
        encoding: "utf8", timeout: 60_000,
      });
      assert.equal(r.status, 0, `${m}: ${r.stderr}`);
    }
  });
});
