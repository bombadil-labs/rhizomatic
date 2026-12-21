// Slice 3.64 (docs/alg2/3-64-ready.md), evidence 4: the static check of ["probe", S, index, K] for every
// indexed key schema, empty keys and the four incoming forms (omitted constraints versus None); faults
// standalone and in a child (arity, slot, index, all, wrong key, wrong output, idle); probe decisions
// in context runs, skipped calls and the explicit premise of earlier entries; equal coordinates under
// two names, silence and qualification; answer properties a probe-only column never reads; handles,
// positions, fresh copies, meters; and fresh module loads. Expected values come from chapters 04, 09,
// 11 and 13 and the 3.22 report type, written by hand before the witness runs.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { calculationProbe, calculationProbeReport, calculationProbeUse, CalculationWork } from "../src/calculation.ts";
import { inspectReports } from "../src/probe.ts";
import {
  checkProgram, ProgramWork, runProbe, runProgramSlots, runShared, runStepColumn, runStepKind, runStepSlot, runDemandSlot, type ProgramRun,
} from "../src/program.ts";
import { sharedDemands, sharedEntry, sharedStep } from "../src/shared.ts";
import { encodeValue } from "../src/value.ts";
import { ar, author, bs, clean, hex, INCOMING_T, J, K, observation, OBSERVATION, rec, sha, tg, tx, unhex, wrap, AUTHOR_KEY_T, LOCATION_KEY_T, REF_KEY_T, ALL_KEY_T } from "./hand.ts";
import { encodeRequest, type Request } from "../src/request.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { table } from "./calls-fixture.ts";
import { calculated } from "./calculation-fixture.ts";
import { itemsOf } from "./accord-fixture.ts";
import { arrayItems, retain, valueOf } from "./retain-fixture.ts";
import { offer, stipulated, column as keyedColumn, type Call, type Store } from "./rows-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import {
  BAD, CHECK, D_T, FETCH, I_T, OK, P_T, READY, READY_IFACE, READY_OUTPUTS, READY_PARAMS, ready, readyInputs, readyRun, SPLIT, splitInputs, splitRun,
  holdAt, qPtr, pointersResp, storesAt, wantedHex, LEFT_ONLY,
} from "./ready-fixture.ts";
import { resolveProgram } from "../src/program.ts";
import { W } from "./inside-fixture.ts";

const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const reportT = (keyT: string) => ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", keyT], ["qualification", "02"]));
const at = (...ks: number[]) => `invalid-program ${JSON.stringify(ks.map((k) => ["instructions", k]))}`;
const standalone = (h: string) => refusal(checkProgram(unhex(h)));
const closure = (h: string, items: readonly string[]) => refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup));

/** A one-probe program over keys of type Set(keyT) at index; outputs reports with the 3.22 type. */
const probeOf = (index: string, keyT: string, o: { out?: string; idle?: boolean; slot?: string } = {}) => clean(program({
  params: [decl.param("k", "relation", ar("0d", keyT))], slots: [decl.slot("s")],
  instructions: [decl.ins("p", ar(tx("probe"), tx(o.slot ?? "s"), tx(index), opd("k")))],
  outputs: [o.idle ? decl.out("o", ar("0d", keyT), opd("k")) : decl.out("o", o.out ?? reportT(keyT), opd("p", "rows"))],
}));
const SCHEMAS: readonly (readonly [string, string])[] = [
  ["author", AUTHOR_KEY_T], ["body", REF_KEY_T], ["incoming", INCOMING_T.t], ["incoming", INCOMING_T.rt], ["incoming", INCOMING_T.ct],
  ["incoming", INCOMING_T.crt], ["location", LOCATION_KEY_T], ["pointers", REF_KEY_T], ["proof", REF_KEY_T],
];

describe("the static check of probe", () => {
  test("every indexed key schema and all four incoming forms check, with the report type at that exact key schema", () => {
    for (const [index, keyT] of SCHEMAS) {
      assert.equal(standalone(probeOf(index, keyT)), "ok", `${index} ${keyT}`);
      // Another legal schema as the declared key type of the result is a type fault at outputs.
      const other = keyT === REF_KEY_T ? AUTHOR_KEY_T : REF_KEY_T;
      assert.equal(standalone(probeOf(index, keyT, { out: reportT(other) })), 'invalid-program [["outputs",0]]', `${index} wrong output`);
    }
    // Omitted context versus an explicit Option: two schemas, two report types.
    assert.equal(standalone(probeOf("incoming", INCOMING_T.t, { out: reportT(INCOMING_T.ct) })), 'invalid-program [["outputs",0]]');
    assert.equal(standalone(probeOf("incoming", INCOMING_T.ct, { out: reportT(INCOMING_T.t) })), 'invalid-program [["outputs",0]]');
  });
  test("faults at the instruction: arity, bad slot, unknown index, all, wrong key schema; idle ones too; a batch slot checks (3.65)", () => {
    const base = (op: string, idle = false) => clean(program({
      params: [decl.param("k", "relation", ar("0d", REF_KEY_T))], slots: [decl.slot("s")],
      instructions: [decl.ins("p", op)], outputs: [idle ? decl.out("o", ar("0d", REF_KEY_T), opd("k")) : decl.out("o", reportT(REF_KEY_T), opd("p", "rows"))],
    }));
    const faults = [
      ar(tx("probe"), tx("s"), tx("pointers")), ar(tx("probe"), tx("s"), tx("pointers"), opd("k"), opd("k")),
      ar(tx("probe"), tx("t"), tx("pointers"), opd("k")), ar(tx("probe"), opd("k"), tx("pointers"), opd("k")),
      ar(tx("probe"), tx("s"), tx("Pointers"), opd("k")), ar(tx("probe"), tx("s"), tx("all"), opd("k")),
      ar(tx("probe"), tx("s"), tx("incoming"), opd("k")), ar(tx("probe"), tx("s"), tx("author"), opd("k")),
      ar(tx("probe"), tx("s"), tx("pointers"), opd("nope")),
    ];
    for (const op of faults) {
      assert.equal(standalone(base(op)), at(0));
      assert.equal(standalone(base(op, true)), at(0), "idle");
    }
    // all on an empty-record key relation is still invalid on an indexed slot.
    assert.equal(standalone(probeOf("all", ALL_KEY_T)), at(0));
    // Superseded stop (docs/alg2/3-65-census.md): a batch slot checks and keeps every indexed probe.
    assert.equal(standalone(clean(program({ params: READY_PARAMS, slots: [decl.slot("u", "batch")], instructions: [CHECK], outputs: [READY_OUTPUTS[1]!] }))), "ok");
    // A probe counts with reads, discoveries and corrections against 16 declarations of a body.
    const many = (n: number) => clean(program({
      params: READY_PARAMS, slots: [decl.slot("u")],
      instructions: Array.from({ length: n }, (_, i) => decl.ins(`p${i}`, ar(tx("probe"), tx("u"), tx("pointers"), opd("wanted")))),
      outputs: [decl.out("o", I_T, opd("wanted"))],
    }));
    assert.equal(standalone(many(16)), "ok");
    assert.throws(() => checkProgram(unhex(many(17))), /16 reads/);
  });
  test("faults in a child: invalid-program at imports[0] then the child's instruction; the standalone parent checks", () => {
    const parentOf = (child: string) => clean(program({
      params: READY_PARAMS, slots: [decl.slot("u")], imports: [imp("ready", sha(child), READY_IFACE)],
      instructions: [decl.ins("c", call("ready", [arg("wanted", "relation", opd("wanted"))], [src("u", "u")], ["found"]))],
      outputs: [decl.out("o", P_T, opd("c", "found"))],
    }));
    const variants: [string, string, number][] = [
      ["arity", ready({ instructions: [decl.ins("check", ar(tx("probe"), tx("u"), tx("pointers"))), BAD, OK, FETCH] }), 0],
      ["slot", ready({ instructions: [decl.ins("check", ar(tx("probe"), tx("v"), tx("pointers"), opd("wanted"))), BAD, OK, FETCH] }), 0],
      ["index", ready({ instructions: [decl.ins("check", ar(tx("probe"), tx("u"), tx("bodies"), opd("wanted"))), BAD, OK, FETCH] }), 0],
      ["all", ready({ instructions: [decl.ins("check", ar(tx("probe"), tx("u"), tx("all"), opd("wanted"))), BAD, OK, FETCH] }), 0],
      ["key", ready({ instructions: [decl.ins("check", ar(tx("probe"), tx("u"), tx("incoming"), opd("wanted"))), BAD, OK, FETCH] }), 0],
      ["idle", ready({ instructions: [CHECK, BAD, OK, FETCH, decl.ins("spare", ar(tx("probe"), tx("u"), tx("location"), opd("wanted")))] }), 4],
    ];
    for (const [name, child, k] of variants) {
      assert.equal(standalone(parentOf(child)), "ok", name);
      assert.equal(closure(parentOf(child), [child]), `invalid-program [["imports",0],["instructions",${k}]]`, name);
    }
    // A wrong output: the child's report output declared at another key type is a fault at its outputs.
    const wrongOut = ready({ outputs: [READY_OUTPUTS[0]!, decl.out("reports", reportT(AUTHOR_KEY_T), opd("check", "rows")), READY_OUTPUTS[2]!] });
    assert.equal(standalone(wrongOut), 'invalid-program [["outputs",1]]');
    assert.equal(closure(SPLIT, [READY]), "ok");
  });
});

describe("decisions, skipped calls and the explicit premise", () => {
  test("Ready asks one probe decision with the read's fields; a denial refuses invalid-binding there before any data", () => {
    const p = readyRun();
    const probes = p.seen.filter((d) => d.kind === "probe");
    assert.deepEqual(probes, [{ kind: "probe", path: [], ordinal: 0, slot: 0, columns: [0, 1] }]);
    assert.deepEqual(Object.keys(probes[0]!), Object.keys(p.seen.find((d) => d.kind === "key")!), "the same fields in the same order");
    const denied = readyRun({ decide: (d) => d.kind !== "probe" });
    assert.equal(refusal(denied.r.outcome), at(0).replace("invalid-program", "invalid-binding"));
    assert.equal(denied.log.length, 0, "before data access");
    // An idle probe and an empty key set still ask and still refuse.
    const idle = readyRun({ answers: ["eligible"], candidates: [], decide: (d) => d.kind !== "key" });
    assert.equal(refusal(idle.r.outcome), at(3).replace("invalid-program", "invalid-binding"), "the idle read's key decision");
    const empty = readyRun({ wanted: [], decide: (d) => d.kind !== "probe" });
    assert.equal(refusal(empty.r.outcome), at(0).replace("invalid-program", "invalid-binding"));
  });
  test("Split: both calls' probes are asked with their call prefixes, the skipped left call too; a denial in left refuses at [1],[0]", () => {
    const p = splitRun({ selected: ["wide"], designated: ["wideReports", "wideKeys"] });
    assert.ok(p.r.outcome.ok);
    assert.deepEqual(p.seen.filter((d) => d.kind === "probe").map((d) => [d.path, (d as unknown as { columns: number[] }).columns]), [[[0], [0, 1]], [[1], [0]]]);
    const denied = splitRun({ decide: (d) => !(d.kind === "probe" && d.path.length === 1 && d.path[0] === 1) });
    assert.equal(refusal(denied.r.outcome), 'invalid-binding [["instructions",1],["instructions",0]]');
    assert.equal(denied.log.length, 0);
  });
  test("the explicit premise of runProgramSlots: no decision lookup; probes run on the caller's authority", () => {
    const stores = storesAt("04", [["R", "f"]]);
    const log: Call[] = [];
    const h = holdAt("04");
    const cols = [keyedColumn("L", h.L, stores.L, log, { on: false }), keyedColumn("R", h.R, stores.R, log, { on: false })];
    const g = graphOf(READY, []);
    const m = new ProgramWork();
    const r = runProgramSlots(g, [["wanted", valueOf(wantedHex(["a", "f"]))]], ["found", "reports"], null, cols, [["u", [0, 1]]], m);
    assert.ok(r.ok, refusal(r));
    assert.equal(m.probeDecisions, 0);
    assert.equal(runStepKind(r.run, 0), "probe");
  });
});

describe("equal coordinates, silence, qualifications and answer properties", () => {
  /** L and Mirror at identical coordinates with their own stores; Mirror's qualification and disposition as given. */
  function twoNames(o: { mirrorQual?: string; mirrorUnavailable?: boolean } = {}) {
    const log: Call[] = [];
    const h = holdAt("04");
    const L: Store = { pins: new Map(), held: new Map(), answers: new Map() };
    const Mi: Store = { pins: new Map(), held: new Map(), answers: new Map() };
    for (const t of ["a", "f"] as const) {
      const q = qPtr(h.L, t);
      const resp = pointersResp(h.L, t);
      offer(L, q, stipulated(q, resp), resp, [W.body[t]!]);
      offer(Mi, q, stipulated(q, o.mirrorUnavailable ? null : resp, "02", o.mirrorQual ?? "01"), resp, [W.body[t]!]);
    }
    const armed = { on: false };
    return { log, cols: [keyedColumn("L", h.L, L, log, armed), keyedColumn("Mirror", h.L, Mi, log, armed)] };
  }
  const reportsOnly = clean(program({ params: READY_PARAMS, slots: [decl.slot("u")], instructions: [CHECK], outputs: [READY_OUTPUTS[1]!] }));
  const run = (cols: unknown[]) => runProgramSlots(graphOf(reportsOnly, []), [["wanted", valueOf(wantedHex(["a", "f"]))]], ["reports"], null, cols as never, [["u", [0, 1]]]);
  test("two names at equal q stay separate entries and reports; a disposition disagreement is two reports; a qualification disagreement is incomplete", () => {
    const same = run(twoNames().cols);
    assert.ok(same.ok, refusal(same));
    assert.equal(inspectReports(runProbe(same.run, 0).reports).rows, 4);
    const shared = runShared(same.run);
    assert.notEqual(sharedEntry(shared, 0, "probe", 0), sharedEntry(shared, 0, "probe", 1), "distinct names, distinct entries at equal q");
    const split = run(twoNames({ mirrorUnavailable: true }).cols);
    assert.ok(split.ok, refusal(split));
    const v = hex(encodeValue(inspectReports(runProbe(split.run, 0).reports).value).bytes);
    assert.ok(v.includes(clean(tx("unavailable"))));
    assert.equal(refusal(run(twoNames({ mirrorQual: "02" }).cols)), at(0).replace("invalid-program", "incomplete"));
    assert.equal(refusal(run(twoNames({ mirrorQual: "00" }).cols)), at(0).replace("invalid-program", "incomplete"));
  });
  test("the late implied check: probe Mirror, read L, read Mirror refuses at the upgrade (coverage §12, probe E, H, E)", () => {
    // L and Mirror share coordinates. L's pointers(a) answer carries a's body as the witness of two
    // rows; Mirror's complete answer is empty. Once Mirror's probed entry becomes strict at step 2,
    // a's body implies both rows there: incomplete at instructions[2]. Without the first probe the
    // same omission appears at the same step as a fresh entry.
    const keys = clean(wantedHex(["a"]));
    const prog = (probeFirst: boolean) => clean(program({
      params: READY_PARAMS, slots: [decl.slot("L"), decl.slot("M")],
      instructions: [
        ...(probeFirst ? [decl.ins("p0", ar(tx("probe"), tx("M"), tx("pointers"), opd("wanted")))] : []),
        decl.ins("r1", ar(tx("read"), tx("L"), tx("pointers"), opd("wanted"))),
        decl.ins("r2", ar(tx("read"), tx("M"), tx("pointers"), opd("wanted"))),
      ],
      outputs: [decl.out("o1", P_T, opd("r1", "rows")), decl.out("o2", P_T, opd("r2", "rows")),
        ...(probeFirst ? [decl.out("o0", reportT(REF_KEY_T), opd("p0", "rows"))] : [])],
    }));
    const log: Call[] = [];
    const h = holdAt("04");
    const L: Store = { pins: new Map(), held: new Map(), answers: new Map() };
    const Mi: Store = { pins: new Map(), held: new Map(), answers: new Map() };
    const q = qPtr(h.L, "a");
    const resp = pointersResp(h.L, "a");
    const empty = pointersResp(h.R, "a");
    offer(L, q, stipulated(q, resp), resp, [W.body.a!]);
    offer(Mi, q, stipulated(q, empty, "02"), empty, []);
    const cols = [keyedColumn("L", h.L, L, log, { on: false }), keyedColumn("Mirror", h.L, Mi, log, { on: false })];
    const runOf = (probeFirst: boolean) => runProgramSlots(graphOf(prog(probeFirst), []), [["wanted", valueOf(keys)]], probeFirst ? ["o0", "o1", "o2"] : ["o1", "o2"],
      null, cols, [["L", [0]], ["M", [1]]]);
    assert.equal(refusal(runOf(true)), at(2).replace("invalid-program", "incomplete"));
    // The probe ran first and Mirror's entry was pinned there: no second pin at step 2.
    assert.equal(log.filter((c) => c.route === "Mirror" && c.kind === "pins").length, 1);
    assert.equal(refusal(runOf(false)), at(1).replace("invalid-program", "incomplete"));
  });
  test("a probe-only column is never asked for its answer property; a poisoned getter is harmless; silence is not unavailability", () => {
    const { cols } = twoNames();
    const poisoned = cols.map((c) => {
      const out: Record<string, unknown> = { ...c };
      delete out.answer;
      Object.defineProperty(out, "answer", { get() { throw new Error("the answer property was read"); } });
      return out;
    });
    const r = run(poisoned);
    assert.ok(r.ok, refusal(r));
    // Single reads: each route property of each column is read once; the answer property never.
    const reads: Record<string, number> = {};
    const counted = twoNames().cols.map((c) => {
      const out: Record<string, unknown> = { ...c };
      for (const k of ["pins", "lookup", "answer"]) {
        const f = (c as unknown as Record<string, unknown>)[k];
        delete out[k];
        Object.defineProperty(out, k, { get() { reads[`${c.name}.${k}`] = (reads[`${c.name}.${k}`] ?? 0) + 1; return f; } });
      }
      return out;
    });
    assert.ok(run(counted).ok);
    assert.deepEqual(reads, { "L.pins": 1, "L.lookup": 1, "Mirror.pins": 1, "Mirror.lookup": 1 });
    // Missing evidence is incomplete: K's pin without any listed observation body.
    const { cols: c2 } = twoNames();
    const missing = c2.map((c, j) => (j === 1 ? { ...c, lookup: () => ({ bodies: [], proofs: [] }) } : c));
    assert.equal(refusal(run(missing)), at(0).replace("invalid-program", "incomplete"));
    // Established silence alone is incomplete too, never an unavailable report: Mirror's only pinned
    // issuer is J, whose observer K lists no receipt for q.
    const { cols: c3 } = twoNames();
    const silentObs = (q: string) => wrap(K, OBSERVATION, observation(q, J, "05", []));
    const silent = c3.map((c, j) => (j === 1 ? {
      ...c,
      pins: (q: Request) => [{ issuer: unhex(J), pin: { observer: unhex(K), observation: unhex(sha(silentObs(hex(encodeRequest(q))))) } }],
      lookup: (ref: Uint8Array) => {
        for (const t of ["a", "f"] as const) {
          const o = silentObs(qPtr(holdAt("04").L, t));
          if (hex(ref) === sha(o)) return { bodies: [o], proofs: [author(o)] };
        }
        return null;
      },
    } : c));
    assert.equal(refusal(run(silent)), at(0).replace("invalid-program", "incomplete"));
    // Mirror alone, so no other name's qualification can disagree: still incomplete, never a report.
    assert.equal(refusal(runProgramSlots(graphOf(reportsOnly, []), [["wanted", valueOf(wantedHex(["a", "f"]))]], ["reports"], null, silent as never, [["u", [1]]])),
      at(0).replace("invalid-program", "incomplete"));
  });
});

describe("sparse arguments", () => {
  test("an unused parameter beside wanted stays out of the Basis; only wanted is recorded", () => {
    const sparse = ready({ params: [...READY_PARAMS, decl.param("spare", "relation", I_T)] });
    const base = readyInputs({ program: sparse });
    const p = retain({ ...base, args: () => [...base.args(), ["spare", valueOf(wantedHex(["f"]))] as const] });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const args = arrayItems(arrayItems(itemsOf(p).basis)[6]!);
    assert.equal(args.length, 1);
    assert.equal(arrayItems(args[0]!)[0], "00", "parameter 0, wanted");
    assert.equal(calculated(itemsOf(p).basis, graphOf(sparse, [])) !== null, true);
  });
});

describe("handles, positions, copies, meters and module loads", () => {
  test("runProbe and the probe accessors: forged handles, other steps and bad positions; fresh copies", () => {
    const p = readyRun();
    assert.ok(p.r.outcome.ok);
    const run: ProgramRun = p.r.outcome.run;
    assert.throws(() => runProbe({} as ProgramRun, 0), TypeError);
    assert.throws(() => runProbe(run, 1), TypeError, "a read step");
    assert.throws(() => runProbe(run, 2), RangeError);
    assert.throws(() => runProbe(run, -0.5), RangeError);
    const a = runProbe(run, 0);
    a.columns.push(9);
    a.names.push("x");
    a.entries.push(9);
    // Run entries by first use: the probe's demands L·a, R·a, L·f, R·f are entries 0, 1, 2, 3.
    assert.deepEqual([runProbe(run, 0).columns, runProbe(run, 0).names, runProbe(run, 0).entries], [[0, 1], ["L", "R"], [0, 1, 2, 3]]);
    assert.deepEqual([runStepSlot(run, 0), runStepColumn(run, 0, 1), runDemandSlot(run, 0, "probe", 3)], [0, 1, { slot: 0, position: 1, column: 1, name: "R" }]);
    assert.throws(() => runDemandSlot(run, 0, "read", 0), RangeError);
    assert.throws(() => runDemandSlot(run, 1, "probe", 0), RangeError);
    const shared = runShared(run);
    assert.equal(sharedStep(shared, 0).kind, "probe");
    assert.deepEqual([sharedDemands(shared, 0, "probe"), sharedDemands(shared, 0, "read"), sharedDemands(shared, 1, "probe")], [4, 0, 0]);
    assert.throws(() => sharedEntry(shared, 1, "probe", 0), RangeError);
    assert.throws(() => sharedEntry(shared, 0, "probe", 4), RangeError);
    const calc = calculated(itemsOf(p).basis, graphOf(READY, []));
    assert.throws(() => runProbe(run, -0), RangeError);
    for (const [step, demand] of [[-0, 0], [0, -0]] as const) {
      assert.throws(() => runDemandSlot(run, step, "probe", demand), RangeError);
      assert.throws(() => sharedEntry(shared, step, "probe", demand), RangeError);
      assert.throws(() => calculationProbeReport(calc, step, demand), RangeError);
    }
    assert.throws(() => calculationProbe(calc, -0), RangeError);
    assert.throws(() => calculationProbeUse(calc, -0), RangeError);
    assert.throws(() => calculationProbe(calc, 1), RangeError);
    assert.throws(() => calculationProbeUse(calc, 4), TypeError, "a read use");
    assert.throws(() => calculationProbeUse(calc, 6), RangeError);
  });
  test("meters: probe decisions, probe uses within read uses, calculation and verification counts", () => {
    const p = readyRun();
    const m = p.meter.produce.root.program;
    assert.equal(m.probeDecisions, 1);
    assert.deepEqual([m.demands.sequence.probeUses, m.demands.sequence.readUses], [4, 6], "readUses keeps every ordinary use, probes included");
    const c = new CalculationWork();
    calculated(itemsOf(p).basis, graphOf(READY, []), c);
    assert.deepEqual([c.probeSteps, c.probeUses, c.probeReports, c.probeNodes, c.probeLinks, c.reads], [1, 4, 4, 32, 8, 2]);
  });
  test("fresh module loads: each changed module can be imported first in a fresh process", () => {
    const root = fileURLToPath(new URL("..", import.meta.url));
    for (const m of ["src/acquire.ts", "src/internal/acquire.ts", "src/probe.ts", "src/shared.ts", "src/internal/shared.ts", "src/calculation.ts", "src/reproduce.ts",
      "src/internal/reproduce.ts", "src/program.ts", "src/demands.ts", "src/internal/sequence-work.ts", "src/inputs.ts", "src/produce.ts", "src/retain.ts"]) {
      const out = execFileSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(root + m)}); console.log("ok");`],
        { timeout: 60_000, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=256" } });
      assert.equal(out.trim(), "ok", m);
    }
  });
});
void [K, J, bs, tg, D_T, splitInputs, readyInputs, LEFT_ONLY, HEAD];
