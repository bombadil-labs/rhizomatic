// Slice 3.65 (docs/alg2/3-65-census.md), evidences 3 and 4: what a slot permits, who grants batch access
// and which omissions strict evidence exposes. The static edits of items 1–2 (modes at imports and
// calls, all on indexed slots, key schemas, skipped calls, prefixes); the grant of item 3 at every
// entry (4.7, 4.8, 4.10, 4.17, 4.18, 4.20, the older entries and conditional calculation) with its
// place after execution, root and parameter checks and before the slot decision; denied flows,
// restrictions, poisoned routes, meter reuse and module loads (item 4); the recipient's own flag on
// valid claims of Census, Survey and Ready; and the implied-row comparison across steps and calls in
// both directions, with an alias, a narrower scope and probe-only commitments. Expectations come from
// the brief, chapters 04, 09, 13 and 15 and replay §§52–55, derived before the witness runs.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { bindRoot, RootWork } from "../src/root.ts";
import { runCalls } from "../src/calls.ts";
import { runBasis } from "../src/produce.ts";
import {
  checkProgram, programImport, programInterface, resolveProgram, runProgram, runProgramContext, runProgramObserved, runProgramSlots, type Decision,
} from "../src/program.ts";
import { RetainWork } from "../src/retain.ts";
import { QuestionWork } from "../src/question.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src, table } from "./calls-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain, valueOf } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { ask, itemsOf as questionItems } from "./question-fixture.ts";
import { claimOfItems, itemsOf } from "./accord-fixture.ts";
import { offer, stipulated, type Call, type Vary } from "./rows-fixture.ts";
import { ALL_KEY, ALL_KEY_T, HEADER_T, REF_KEY_T, refKey, response, row, POINTER_T } from "./hand.ts";
import { BODY, pointerHex, pointersOf, W } from "./inside-fixture.ts";
import { ACCORD, accordInputs } from "./accord-fixture.ts";
import { echoes, echoInputs } from "./echoes-fixture.ts";
import { ar, ASK_T, askHex, C_CHECK, C_FETCH, C_REFS, CAT_T, CENSUS, CENSUS_OUTPUTS, CENSUS_PARAMS, censusInputs, censusRun, clean, H_T, headerHex, holdAt, qAll, qPtr, RPT_T, sha, storeAt, storesAt, tableOf, tx, unavailableAt, unhex, verifyCensus } from "./census-fixture.ts";
import { CHECK, D_T, FETCH, I_T, P_T, READY, READY_IFACE, READY_OUTPUTS, READY_PARAMS, readyInputs, readyRun, verifyReady, wantedHex, BAD, OK, ready } from "./ready-fixture.ts";
import { CENSUS_IFACE, DETAIL, SCAN, SURVEY, survey, surveyInputs, surveyRun, verifySurvey } from "./survey-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { column as keyedColumn } from "./rows-fixture.ts";

const standalone = (h: string) => refusal(checkProgram(unhex(h)));
const resolved = (h: string, items: readonly string[]) => refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup));
const at = (...steps: (readonly [string, number])[]) => `invalid-program ${JSON.stringify(steps)}`;
const kinds = (log: readonly unknown[]) => log.map((x) => (x as Call).kind);

// ---------------------------------------------------------------------------------------------
// Items 1 and 2: what a slot permits

describe("item 1: batch in declarations and interfaces, each mapping checked at its call", () => {
  test("a batch slot and a batch interface slot check; plan and interface inspection keep each exact mode", () => {
    assert.equal(standalone(CENSUS), "ok");
    assert.equal(standalone(SURVEY), "ok");
    const plan = checkProgram(unhex(SURVEY));
    assert.ok(plan.ok);
    assert.deepEqual(programInterface(plan.plan).slots, [{ name: "u", mode: "batch" }]);
    assert.deepEqual([programImport(plan.plan, 0).slots, programImport(plan.plan, 1).slots], [[{ name: "u", mode: "batch" }], [{ name: "u", mode: "indexed" }]]);
    // Fresh copies: changing a returned mode changes no later inspection.
    const i = programInterface(plan.plan);
    (i.slots[0] as { mode: string }).mode = "indexed";
    assert.deepEqual(programInterface(plan.plan).slots, [{ name: "u", mode: "batch" }]);
    assert.equal(resolved(SURVEY, [CENSUS, READY]), "ok");
  });

  test("an indexed caller slot cannot supply a batch child slot: invalid-program at that call, idle or not, even when only availability is wanted", () => {
    const indexed = survey({ slot: "indexed" });
    assert.equal(standalone(indexed), at(["instructions", 0]));
    assert.equal(resolved(indexed, [CENSUS, READY]), at(["instructions", 0]));
    // A skipped faulty mapping: a third, idle call mapping an indexed slot v to Census's batch u.
    const skipped = clean(program({
      params: CENSUS_PARAMS, slots: [decl.slot("u", "batch"), decl.slot("v")],
      imports: [imp("census", sha(CENSUS), CENSUS_IFACE), imp("ready", sha(READY), READY_IFACE)],
      instructions: [decl.ins("scan", SCAN), decl.ins("detail", DETAIL), decl.ins("idle", call("census", [arg("ask", "relation", opd("ask"))], [src("u", "v")], ["catalog"]))],
      outputs: [decl.out("found", P_T, opd("detail", "found"))],
    }));
    assert.equal(standalone(skipped), at(["instructions", 2]));
    // A batch caller slot supplies either mode: v batch maps to both.
    const either = skipped.replace(clean(decl.slot("v")), clean(decl.slot("v", "batch")));
    assert.equal(standalone(either), "ok");
  });

  test("an import mode mismatch is refused at the import by the comparison; standalone, the expected interface decides", () => {
    // Survey expecting Census's u indexed: the mapping batch → indexed is legal, but Census's actual
    // interface says batch.
    const wrong = survey({ censusIface: iface(CENSUS_PARAMS, [decl.slot("u")], [port("catalog", CAT_T), port("reports", RPT_T), port("headers", H_T)]) });
    assert.equal(standalone(wrong), "ok");
    assert.equal(resolved(wrong, [CENSUS, READY]), at(["imports", 0]));
    // Survey expecting Ready's u batch: the comparison fails at imports[1].
    const readyBatch = survey({ readyIface: iface(READY_PARAMS, [decl.slot("u", "batch")], [port("found", P_T), port("reports", D_T), port("eligible", I_T)]) });
    assert.equal(standalone(readyBatch), "ok");
    assert.equal(resolved(readyBatch, [CENSUS, READY]), at(["imports", 1]));
  });

  test("§55's changed Ready: an indexed slot passed on to Census inside it is invalid at imports[1]/instructions[5], even unused", () => {
    // Ready imports Census at imports[0], appends values making the singleton empty record and a call
    // passing it as ask, mapping u to u and selecting catalog; the exports stay.
    const one = decl.ins("one", ar(tx("values"), ar("0e", "80"), ar(ar(tx("record"), "80"))));
    const inner = decl.ins("inner", call("census", [arg("ask", "relation", opd("one", "rows"))], [src("u", "u")], ["catalog"]));
    const changed = clean(program({
      params: READY_PARAMS, slots: [decl.slot("u")], imports: [imp("census", sha(CENSUS), CENSUS_IFACE)],
      instructions: [CHECK, BAD, OK, FETCH, one, inner], outputs: READY_OUTPUTS,
    }));
    assert.equal(standalone(changed), at(["instructions", 5]));
    const s = survey({ ready: changed });
    assert.equal(standalone(s), "ok", "Survey's own declarations are valid");
    assert.equal(resolved(s, [CENSUS, changed]), at(["imports", 1], ["instructions", 5]));
    // The same Ready with a batch slot is valid: the inner call then maps batch to batch.
    const fixed = changed.replace(clean(decl.slot("u")), clean(decl.slot("u", "batch")));
    assert.equal(standalone(fixed), "ok");
  });

  test("a child's static fault carries the import prefix; a declaration with no reads and an unused batch import check", () => {
    // Census whose probe names a non-empty key schema: invalid at its own instruction, prefixed in Survey.
    const badKeys = clean(program({
      params: [...CENSUS_PARAMS, decl.param("refs", "relation", CAT_T)], slots: [decl.slot("u", "batch")],
      instructions: [decl.ins("check", ar(tx("probe"), tx("u"), tx("all"), opd("refs"))), C_FETCH, C_REFS], outputs: CENSUS_OUTPUTS,
    }));
    assert.equal(standalone(badKeys), at(["instructions", 0]));
    const idle = clean(program({ params: CENSUS_PARAMS, slots: [decl.slot("u", "batch")], outputs: [decl.out("ask", ASK_T, opd("ask"))] }));
    assert.equal(standalone(idle), "ok");
    const unused = clean(program({ params: CENSUS_PARAMS, imports: [imp("census", sha(CENSUS), CENSUS_IFACE)], outputs: [decl.out("ask", ASK_T, opd("ask"))] }));
    assert.equal(standalone(unused), "ok");
    assert.equal(resolved(unused, [CENSUS]), "ok");
  });
});

describe("item 2: all on batch slots only, at the exact key schema Set({})", () => {
  test("all on an indexed slot, a nonempty key schema, an unknown index: invalid at the instruction for read and probe, idle or not", () => {
    for (const op of ["probe", "read"]) {
      const withOp = (slot: string, keys: string, idle: boolean, index = "all") => clean(program({
        params: [...CENSUS_PARAMS, decl.param("refs", "relation", CAT_T)], slots: [decl.slot("u", slot)],
        instructions: [decl.ins("x", ar(tx(op), tx("u"), tx(index), opd(keys)))],
        outputs: [idle ? decl.out("o", ASK_T, opd("ask")) : decl.out("o", op === "read" ? H_T : RPT_T, opd("x", "rows"))],
      }));
      for (const idle of [false, true]) {
        assert.equal(standalone(withOp("batch", "ask", idle)), "ok", `${op} batch`);
        assert.equal(standalone(withOp("indexed", "ask", idle)), at(["instructions", 0]), `${op} on indexed`);
        assert.equal(standalone(withOp("batch", "refs", idle)), at(["instructions", 0]), `${op} nonempty schema`);
        // The mode is checked at the index, before the key operand: an indexed slot with a bad operand
        // gives the same fault at the same site.
        assert.equal(standalone(withOp("indexed", "nope", idle)), at(["instructions", 0]));
        // Every indexed operation stays available on a batch slot.
        assert.equal(standalone(withOp("batch", "refs", idle, "pointers")), idle ? "ok" : at(["outputs", 0]));
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Item 3: explicit permission

describe("item 3: the grant at every entry", () => {
  test("4.7 bindRoot: batch false refuses at slots[0] before the slot decision; true binds and records the flag", () => {
    const i = censusInputs();
    const seen: Decision[] = [];
    const no = bindRoot(i.selection(), i.args() as never, i.answers, i.candidates ?? [], "replay", false, null, i.table([]) as never,
      i.assignments as never, [], (d) => (seen.push(d), true), new RootWork());
    assert.equal(refusal(no as never), 'invalid-binding [["slots",0]]');
    assert.deepEqual(seen.map((d) => d.kind), ["execution"]);
    const yes = bindRoot(i.selection(), i.args() as never, i.answers, i.candidates ?? [], "replay", true, null, i.table([]) as never,
      i.assignments as never, [], () => true, new RootWork());
    assert.ok(yes.ok);
  });

  test("4.8 runCalls and 4.10 runBasis refuse at slots[0] without the grant, before any callback", () => {
    const i = censusInputs();
    const log: Call[] = [];
    const c = runCalls(i.selection(), i.args() as never, i.answers, i.candidates ?? [], "replay", false, null, i.table(log) as never,
      i.assignments as never, [], () => true);
    assert.equal(refusal(c.outcome), 'invalid-binding [["slots",0]]');
    const b = runBasis(i.selection(), i.args() as never, i.answers, i.candidates ?? [], "replay", false, null, i.table(log) as never,
      i.assignments as never, [], () => true);
    assert.equal(refusal(b.outcome), 'invalid-binding [["slots",0]]');
    assert.equal(log.length, 0);
  });

  test("the older entries have no batch input: runProgram, runProgramSlots, runProgramContext and runProgramObserved refuse at slots[0]", () => {
    const g = graphOf(CENSUS, []);
    const args = [["ask", valueOf(askHex(true))]] as const;
    const log: Call[] = [];
    const t = () => tableOf(storesAt("04", unavailableAt("04")), log);
    assert.equal(refusal(runProgram(g, args, ["catalog"], null, t() as never)), 'invalid-binding [["slots",0]]');
    assert.equal(refusal(runProgramSlots(g, args, ["catalog"], null, t() as never, [["u", [0, 1]]])), 'invalid-binding [["slots",0]]');
    assert.equal(refusal(runProgramContext(g, args, ["catalog"], null, t(), [["u", [0, 1]]], [], () => true)), 'invalid-binding [["slots",0]]');
    assert.equal(refusal(runProgramObserved(g, args, ["catalog"], "candidates", null, t(), [["u", [0, 1]]], [], () => true, ["headers"]) as never),
      'invalid-binding [["slots",0]]');
    // Even with no use at all: a program whose batch slot is never read.
    const idle = clean(program({ params: CENSUS_PARAMS, slots: [decl.slot("u", "batch")], outputs: [decl.out("ask", ASK_T, opd("ask"))] }));
    assert.equal(refusal(runProgramContext(graphOf(idle, []), args, ["ask"], null, t(), [["u", [0]]], [], () => true)), 'invalid-binding [["slots",0]]');
    assert.equal(log.length, 0);
  });

  test("4.17: no use, no key or only indexed steps still need the grant; a caller may set it with only indexed slots", () => {
    assert.equal(refusal(censusRun({ batch: false, singleton: false }).r.outcome), 'invalid-binding [["slots",0]]');
    // No use at all: a batch slot that no instruction or call reads.
    const idle = clean(program({ params: CENSUS_PARAMS, slots: [decl.slot("u", "batch")], outputs: [decl.out("ask", ASK_T, opd("ask"))] }));
    const unused = (batch: boolean) => retain({ ...censusInputs({ program: idle, batch }), answers: ["ask"], candidates: [] });
    assert.equal(refusal(unused(false).r.outcome), 'invalid-binding [["slots",0]]', "no use");
    assert.equal(refusal(unused(true).r.outcome), "ok");
    const indexedOnBatch = ready().replace(clean(decl.slot("u")), clean(decl.slot("u", "batch")));
    const p = retain({ ...readyInputs({ program: indexedOnBatch }), batch: false });
    assert.equal(refusal(p.r.outcome), 'invalid-binding [["slots",0]]', "only indexed steps on a batch slot");
    const q = retain({ ...readyInputs({ program: indexedOnBatch }), batch: true });
    assert.equal(refusal(q.r.outcome), "ok");
    // True with only indexed slots: Ready runs; the flag is recorded but grants nothing new.
    const r = retain({ ...readyInputs(), batch: true });
    assert.equal(refusal(r.r.outcome), "ok");
  });

  test("order: the execution decision, root faults and parameter checks come first; then a missing grant at its slot in declaration order", () => {
    // An execution denial wins over a missing grant.
    const denied = censusRun({ batch: false, decide: (d) => d.kind !== "execution" });
    assert.equal(refusal(denied.r.outcome), "invalid-binding []");
    // A root fault (an unknown selected label) wins.
    assert.equal(refusal(censusRun({ batch: false, answers: ["nope"] }).r.outcome), "invalid-binding []");
    // A parameter fault wins: ask missing.
    const i = censusInputs({ batch: false });
    const noAsk = retain({ ...i, args: () => [] });
    assert.equal(refusal(noAsk.r.outcome), 'invalid-binding [["parameters",0]]');
    // Two root slots with only the second batch: the first slot's decision, then the refusal at slots[1].
    const two = clean(program({
      params: CENSUS_PARAMS, slots: [decl.slot("a"), decl.slot("u", "batch")], instructions: [C_CHECK, C_FETCH, C_REFS], outputs: CENSUS_OUTPUTS,
    }));
    const p = retain({ ...censusInputs({ program: two, batch: false }), assignments: [["a", [0]], ["u", [0, 1]]] });
    assert.equal(refusal(p.r.outcome), 'invalid-binding [["slots",1]]');
    assert.deepEqual(p.seen.map((d) => `${d.kind}${"ordinal" in d ? d.ordinal : ""}`), ["execution", "slot0"]);
    assert.equal(p.log.length, 0);
    const ok = retain({ ...censusInputs({ program: two, batch: true }), assignments: [["a", [0]], ["u", [0, 1]]] });
    assert.equal(refusal(ok.r.outcome), "ok");
  });

  test("a true flag grants no flow: a denied idle read, a denied argument and a bad restriction still refuse at their sites", () => {
    // fetch is idle when only reports are selected; its key decision is still asked.
    const idle = censusRun({ answers: ["reports"], candidates: [], decide: (d) => d.kind !== "key" });
    assert.equal(refusal(idle.r.outcome), 'invalid-binding [["instructions",1]]');
    assert.equal(idle.log.length, 0);
    const arg0 = surveyRun({ decide: (d) => !(d.kind === "argument" && d.ordinal === 1) });
    assert.equal(refusal(arg0.r.outcome), 'invalid-binding [["instructions",1]]');
    const empty = surveyRun({ restrictions: [[[0], 0, []] as never] });
    assert.equal(refusal(empty.r.outcome), 'invalid-binding [["instructions",0],["slots",0]]');
    const override = surveyRun({ restrictions: [[[0], 0, [[0]], null] as never] });
    assert.equal(refusal(override.r.outcome), 'invalid-binding [["instructions",0],["slots",0]]');
    // A slot denial at the root: after the grant.
    assert.equal(refusal(censusRun({ decide: (d) => d.kind !== "slot" }).r.outcome), 'invalid-binding [["slots",0]]');
    assert.equal(refusal(surveyRun({ decide: (d) => !(d.kind === "slot" && d.path.length === 1 && d.path[0] === 0) }).r.outcome),
      'invalid-binding [["instructions",0],["slots",0]]');
  });

  test("poisoned routes: a refusal for a missing grant reads no route getter", () => {
    const i = censusInputs({ batch: false });
    const poisoned = (log: unknown[]) => (i.table(log) as object[]).map((c) => {
      const out: Record<string, unknown> = { ...c };
      for (const k of ["pins", "lookup", "answer"]) {
        delete out[k];
        Object.defineProperty(out, k, { get() { throw new Error(`the ${k} route was read`); } });
      }
      return out;
    });
    const p = retain({ ...i, table: poisoned });
    assert.equal(refusal(p.r.outcome), 'invalid-binding [["slots",0]]');
  });

  test("meter reuse: two runs on one meter count twice and agree; a refusal for a missing grant counts a binding refusal", () => {
    const m = new RetainWork();
    const a = retain(censusInputs(), m);
    const b = retain(censusInputs(), m);
    assert.deepEqual(itemsOf(a), itemsOf(b));
    assert.equal(m.executions, 2);
    assert.deepEqual([m.produce.root.program.demands.sequence.uses, m.produce.root.program.demands.sequence.useOctets], [8, 384]);
    const before = m.produce.root.refusals;
    retain(censusInputs({ batch: false }), m);
    assert.equal(m.produce.root.refusals, before + 1);
  });

  test("conditional calculation admits batch slots and all with no grant input", () => {
    const x = itemsOf(censusRun());
    assert.equal(stage(x.basis, graphOf(CENSUS, [])), "pass");
    const y = itemsOf(surveyRun());
    assert.equal(stage(y.basis, graphOf(SURVEY, [CENSUS, READY])), "pass");
    assert.ok(calculated(y.basis, graphOf(SURVEY, [CENSUS, READY])) !== null);
  });

  test("fresh module loads: each changed module can be imported first in a fresh process", () => {
    const root = fileURLToPath(new URL("..", import.meta.url));
    for (const m of ["src/program.ts", "src/internal/program.ts", "src/root.ts", "src/calls.ts", "src/retain.ts", "src/reproduce.ts", "src/calculation.ts"]) {
      const out = execFileSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(root + m)}); console.log("ok");`],
        { timeout: 60_000, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=256" } });
      assert.equal(out.trim(), "ok", m);
    }
  });
});

describe("item 3: the recipient's own flag on valid claims (replay §54, “Who supplied permission?”)", () => {
  test("Ready with batch true: a different Invocation, Evaluation and Replay; the same Basis, Answer, Candidates and questions", () => {
    const off = itemsOf(readyRun());
    const on = itemsOf(retain({ ...readyInputs(), batch: true }));
    assert.equal(sha(on.invocation), "f0193a84f5328ed24f3875169f24d342e8029d6968a761709bc4bc5ae0215e22");
    assert.notEqual(on.evaluation, off.evaluation);
    assert.notEqual(on.replay, off.replay);
    assert.deepEqual([on.basis, on.answer, on.candidates], [off.basis, off.answer, off.candidates]);
    // The questions: every evaluation item but the invocation address is unchanged, requests included.
    const on8 = arrayItems(on.evaluation);
    const off8 = arrayItems(off.evaluation);
    assert.deepEqual([on8[3], off8[3]], ["5820" + sha(on.invocation), "5820" + sha(off.invocation)]);
    assert.deepEqual(on8.filter((_, i) => i !== 3), off8.filter((_, i) => i !== 3));
  });

  test("4.18: Census and Survey with the recipient's flag false stop at binding at slots[0] before comparing Invocation bytes", () => {
    for (const [name, items, inputs] of [
      ["Census", itemsOf(censusRun()), censusInputs({ batch: false })],
      ["Survey", itemsOf(surveyRun()), surveyInputs({ batch: false })],
    ] as const) {
      const meter = new QuestionWork();
      const a = ask(questionItems(claimOfItems(items)), inputs as never, { meter });
      assert.deepEqual(Object.keys(a.r), ["ok"], name);
      assert.equal(a.r.ok, false, name);
      assert.deepEqual([meter.bindings, meter.refusals, meter.root.comparisons, meter.root.comparedOctets], [1, 1, 0, 0], name);
      assert.deepEqual(a.seen.map((d) => d.kind), ["execution"], `${name}: the execution decision, then the refusal`);
      assert.equal(a.seen[0]!.kind === "execution" && a.seen[0]!.batch, false);
      const v = verifyCensusOrSurvey(name, items, false);
      assert.deepEqual(Object.keys(v.r), ["ok"]);
      assert.equal(v.r.ok, false, `${name}: verification returns only a negative answer`);
      assert.deepEqual(v.log, [], `${name}: no roster, resolve or answer`);
    }
  });

  test("4.18: Ready with the recipient's flag true passes binding; the 196-octet Invocations first differ at octet 167", () => {
    const items = itemsOf(readyRun());
    const meter = new QuestionWork();
    const a = ask(questionItems(claimOfItems(items)), { ...readyInputs(), batch: true } as never, { meter });
    assert.equal(a.r.ok, false);
    assert.deepEqual([meter.bindings, meter.refusals, meter.root.comparisons], [1, 0, 1]);
    assert.equal(meter.root.comparedOctets, 167, "equal through octet 166, the first difference at octet 167 counting from one");
    const mine = unhex(clean(retainInvocation(true)));
    const theirs = unhex(items.invocation);
    assert.deepEqual([mine.length, theirs.length], [196, 196]);
    let first = 0;
    while (mine[first] === theirs[first]) first += 1;
    assert.equal(first + 1, 167);
    const v = verifyReady(claimOfItems(items), {}, { ...readyInputs(), batch: true } as never);
    assert.deepEqual(Object.keys(v.r), ["ok"]);
    assert.equal(v.r.ok, false);
    assert.deepEqual(v.log, []);
  });
});

function verifyCensusOrSurvey(name: string, items: ReturnType<typeof itemsOf>, batch: boolean) {
  return name === "Census"
    ? verifyCensus(claimOfItems(items), {}, { ...censusInputs({ batch }) } as never)
    : verifySurvey(claimOfItems(items), {}, { ...surveyInputs({ batch }) } as never);
}
function retainInvocation(batch: boolean): string {
  return itemsOf(retain({ ...readyInputs(), batch })).invocation;
}

// ---------------------------------------------------------------------------------------------
// A batch slot through every indexed operation

describe("item 2: every indexed operation on a batch slot", () => {
  const toBatch = (h: string) => {
    const from = clean(decl.slot("u"));
    assert.equal(h.split(from).length, 2, "one slot declaration u");
    return h.replace(from, clean(decl.slot("u", "batch")));
  };
  test("read and probe (Ready), discovery (Echoes) and correction (Accord) give the same Answer and Candidates on a batch slot", () => {
    const cases = [
      ["Ready", readyInputs()],
      ["Echoes", echoInputs()],
      ["Accord", accordInputs()],
    ] as const;
    for (const [name, i] of cases) {
      const base = retain(i);
      assert.ok(base.r.outcome.ok, `${name}: ${refusal(base.r.outcome)}`);
      const programHex = name === "Ready" ? READY : name === "Echoes" ? echoes() : ACCORD;
      const batch = toBatch(programHex);
      assert.equal(standalone(batch), "ok", name);
      const run = retain({ ...i, selection: () => selectionOf(batch, []), batch: true });
      assert.ok(run.r.outcome.ok, `${name} on a batch slot: ${refusal(run.r.outcome)}`);
      const x = itemsOf(base);
      const y = itemsOf(run);
      assert.deepEqual([y.answer, y.candidates], [x.answer, x.candidates], name);
      // The same callbacks in the same order.
      assert.deepEqual(kinds(run.log), kinds(base.log), name);
      assert.equal(refusal(retain({ ...i, selection: () => selectionOf(batch, []), batch: false }).r.outcome), 'invalid-binding [["slots",0]]', name);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: implied rows in both directions

describe("evidence 3: implied rows across steps and calls, both directions", () => {
  test("Survey at 04: L's pointers for a omit one implied pointer under a matching commitment: incomplete at detail's fetch", () => {
    const L = holdAt("04").L;
    const kept = pointersOf(W, L, "a").slice(0, 1);
    const short = clean(response(REF_KEY_T, POINTER_T, kept.map((p) => row(refKey(W.ref.a!), pointerHex(W, p)))));
    const vary: Vary = (s) => offer(s.L!, qPtr(L, "a"), stipulated(qPtr(L, "a"), short, "02"), short, [BODY.a!]);
    assert.equal(refusal(surveyRun({ vary }).r.outcome), 'incomplete [["instructions",1],["instructions",3]]');
    // The same omission at R's a (where R holds nothing) cannot arise: R's empty answer is implied empty.
    // Census alone does not ask pointers: it passes.
    assert.equal(refusal(censusRun({ vary }).r.outcome), "ok");
  });

  // Reverse: pointers on independently supplied keys first, then the strict all of the batch slot.
  const REVERSE = clean(program({
    params: [decl.param("wanted", "relation", I_T), ...CENSUS_PARAMS], slots: [decl.slot("u", "batch")],
    instructions: [
      decl.ins("ptr", ar(tx("read"), tx("u"), tx("pointers"), opd("wanted"))),
      decl.ins("hdr", ar(tx("read"), tx("u"), tx("all"), opd("ask"))),
      decl.ins("seen", ar(tx("probe"), tx("u"), tx("all"), opd("ask"))),
    ],
    outputs: [decl.out("ptrs", P_T, opd("ptr", "rows")), decl.out("headers", H_T, opd("hdr", "rows")), decl.out("reports", RPT_T, opd("seen", "rows"))],
  }));
  const R8 = holdAt("08").R;
  const omitted = clean(response(ALL_KEY_T, HEADER_T, (["g", "j"] as const).map((t) => row(ALL_KEY, headerHex(t)))));
  const omitA: Vary = (s) => offer(s.R!, qAll(R8), stipulated(qAll(R8), omitted, "02"), omitted, [BODY.g!, BODY.j!]);
  function reverse(o: { answers: string[]; vary?: Vary; columns?: (log: Call[]) => unknown[]; assignments?: [string, number[]][]; rev?: string }) {
    const rev = o.rev ?? "08";
    const stores = storesAt(rev, unavailableAt(rev), o.vary);
    return retain({
      selection: () => selectionOf(REVERSE, []),
      args: () => [["wanted", valueOf(wantedHex(["a"]))], ["ask", valueOf(askHex(true))]] as const,
      answers: o.answers, candidates: [], batch: true,
      table: (log) => (o.columns ?? ((l: Call[]) => tableOf(stores, l, rev)))(log as Call[]),
      assignments: o.assignments ?? [["u", [0, 1]]],
    });
  }
  test("pointers first: the later strict all catches R's omitted Header for a at instructions[1]", () => {
    assert.equal(refusal(reverse({ answers: ["ptrs", "headers"] }).r.outcome), "ok", "the honest store passes");
    assert.equal(refusal(reverse({ answers: ["ptrs", "headers"], vary: omitA }).r.outcome), 'incomplete [["instructions",1]]');
    // The all alone (no pointers delivery at R): nothing implies a there.
    assert.equal(refusal(reverse({ answers: ["headers"], vary: omitA }).r.outcome), "ok");
  });

  test("probe-only commitments alone cannot expose an omission", () => {
    // The omitted all only probed, beside the strict pointers: no rows to compare, so it passes.
    assert.equal(refusal(reverse({ answers: ["ptrs", "reports"], vary: omitA }).r.outcome), "ok");
  });

  test("an alias at equal source coordinates is compared; a narrower scope is not", () => {
    // Two slots: p (indexed) reads pointers at R; u (batch) reads all at A. A holds g and j at R's
    // source and revision. At boundary 01 A is an alias of R: R's delivered body a implies a's Header in
    // A's strict all, so A's answer without it is an omission at the all, instructions[1]. At boundary
    // 02 A's scope is narrower and different: nothing in R's scope implies a row there.
    const TWO = clean(program({
      params: [decl.param("wanted", "relation", I_T), ...CENSUS_PARAMS], slots: [decl.slot("p"), decl.slot("u", "batch")],
      instructions: [decl.ins("ptr", ar(tx("read"), tx("p"), tx("pointers"), opd("wanted"))), decl.ins("hdr", ar(tx("read"), tx("u"), tx("all"), opd("ask")))],
      outputs: [decl.out("ptrs", P_T, opd("ptr", "rows")), decl.out("headers", H_T, opd("hdr", "rows"))],
    }));
    const run = (boundary: string, holds: readonly string[]) => {
      const R = holdAt("08").R;
      const A = { ...R, boundary, holds: [...holds] };
      return retain({
        selection: () => selectionOf(TWO, []),
        args: () => [["wanted", valueOf(wantedHex(["a"]))], ["ask", valueOf(askHex(true))]] as const,
        answers: ["ptrs", "headers"], candidates: [], batch: true,
        table: (log) => [declared(keyedColumn("R", R, storeAt(R, "R", []), log as Call[], { on: false })),
          declared(keyedColumn("A", A, storeAt(A, "R", []), log as Call[], { on: false }))],
        assignments: [["p", [0]], ["u", [1]]],
      });
    };
    assert.equal(refusal(run("01", ["g", "j", "a"]).r.outcome), "ok", "an honest alias");
    assert.equal(refusal(run("01", ["g", "j"]).r.outcome), 'incomplete [["instructions",1]]', "the alias omits a's Header");
    assert.equal(refusal(run("02", ["g", "j"]).r.outcome), "ok", "a narrower scope is not compared");
  });
});
