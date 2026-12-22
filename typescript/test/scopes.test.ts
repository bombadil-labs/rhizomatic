// Slice 3.62 (docs/alg2/3-62-echoes.md), evidence 2: Scopes of vectors/alg2/replay.md §49. Two calls of
// Echoes share replies but not a frontier: the bytes and pin, the level table, both call items and the
// six root items; each call port followed on execution and after transport; selections, the
// restriction, every use and callback, both refusal paths and the narrower success; the idle child;
// six uses for the narrow selection alone; and a repinned control with the read last. Expected figures
// come from §49's text, the hand model of ./echoes-fixture.ts and the hand encoders.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork, calculationDiscovery, calculationDiscoveryUse, calculationUses } from "../src/calculation.ts";
import { calculateWith, CALCULATION_LIMITS, loweredCalculation } from "../src/internal/calculation.ts";
import { runCalls, traceBytes, traceDigest, traceEntries, traceEntry } from "../src/calls.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { ProgramWork, runCall, runDiscovery, runInstruction, runShared, runSlot, type Decision, type ProgramRun } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { sharedDiscoveryDemand, sharedEntries, sharedStep, sharedUse, sharedUseCount } from "../src/shared.ts";
import { calculated, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain, valueOf } from "./retain-fixture.ts";
import { linkEntry, linkPosition } from "../src/produce.ts";
import { claimOf } from "./question-fixture.ts";
import { accordTable, claimOfItems, COLUMNS, itemsOf, type Items6 } from "./accord-fixture.ts";
import { answerItem, candidatesItem } from "./result-fixture.ts";
import { callHex, rootHex, valuePairHex, type Component } from "./invocation-fixture.ts";
import { incomingAt, L0, qIn, R0, REF, withhold, type Vary } from "./rows-fixture.ts";
import {
  ar, citationsPayload, citingPayload, clean, ECHOES, echoArgs, echoInputs, echoModel, evaluationHex, hex, I_T, keysHex, P_T, handReplay, SCOPES,
  SCOPES_FILE, SCOPES_PIN, scopes, sha, sized, storesOf, streamHex, tx, unhex, V_T, verifyEcho, type EchoModel, type EchoRun,
} from "./echoes-fixture.ts";
import { calculationPositions, pairHex, payloadOf, runPositions } from "./echoes-paths.ts";

const ITEMS = {
  answer: [381, "2ed42216d8793feb459739833c6a3845d748817a72a70a44cc7346302dc9b4dd"],
  candidates: [1402, "b8c0a3941ebd49f8c4a30d7bd8165f14916af8bab0ba4ac42c65d8bc6019b975"],
  invocation: [265, "6d4abd5c92ba0c2f28a291e88b88692d8f5d2806dc6b7c8d62c41ae1373fad5d"],
  evaluation: [10447, "c13f9e26f352945d464499f51ac8d8b8d6073e1c76e6b92b612366ac4cb23071"],
  basis: [6829, "b712113f1721b278beb16f9d56ba4f21c51704dbb2567082b0434defc714826c"],
  replay: [98, "3364ae16913c7dec6bf3586711262556d025afbdab15fa35006a46fc3ae88ca8"],
} as const;
const CALLS = [
  [140, "9cd0ecf4496ac61bd8de25410684c129547d8f5ef7498593a674b8a175b77ff4"],
  [140, "26382808be427a75a720bbe9b8ae0e6cf02ed0fd2b99e1f26161c5acee00bdf9"],
] as const;
const LEVELS = {
  answer: [265, "08b9de85a778f93077b7b5079b374ade294d3de67e34467549a8b86d1001da3d", "4176c048973fcf1dc3af39fc95fc3dec6a0235512fabbc380f2b7302bc31e512"],
  candidates: [269, "958d0351723f9752672089792408828d9c9160550cbfd7b51607cd7ecb8f274c", "c1473e61ee2c969164058d2fb4859415dced2a304ab182835b9a829743c3f77b"],
  basis: [264, "b7e09bf010cabd5e967d47ca0cc4374a477cc85aa8c2195738f12deb041014f8", "20a8a3652827cf97a770a71947be38c80bbfbc5597ecf84a40bca0b9c54bbca6"],
  replay: [265, "6d4abd5c92ba0c2f28a291e88b88692d8f5d2806dc6b7c8d62c41ae1373fad5d", "3364ae16913c7dec6bf3586711262556d025afbdab15fa35006a46fc3ae88ca8"],
} as const;
type Level = keyof typeof LEVELS;
const RESTRICTION = [[[2], 0, [[0]]]] as const;

const scopeArgs = (): [string, string][] => [...echoArgs(), ["keys", keysHex()]];
const scopeRun = (o: EchoRun & { readonly program?: string } = {}) => echoInputs({
  program: o.program ?? SCOPES, children: [ECHOES], answers: o.answers ?? ["leaf", "wide", "narrow"], candidates: o.candidates ?? ["allHits", "localHits"],
  restrictions: (o.restrictions ?? RESTRICTION) as never, args: o.args ?? scopeArgs(), ...(o.vary === undefined ? {} : { vary: o.vary }),
  ...(o.decide === undefined ? {} : { decide: o.decide }), ...(o.level === undefined ? {} : { level: o.level }),
});
const scope = (o: Parameters<typeof scopeRun>[0] = {}) => retain(scopeRun(o));
const runOf = (p: ReturnType<typeof scope>): ProgramRun => {
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  return p.r.outcome.run;
};
const ORIGINAL = scope();
const X: Items6 = itemsOf(ORIGINAL);
const RUN = runOf(ORIGINAL);
const GRAPH = graphOf(SCOPES, [ECHOES]);
const WIDE = echoModel(["f"], ["quotes", "uses"], "LR");
const NARROW = echoModel(["f"], ["quotes", "uses"], "L");
/** A narrower model's Positions with part 2 in the full table of the wide run (the same 20 entries). */
function inWideTable(m: EchoModel): number[] {
  const out = [...m.positions];
  const at = 1 + m.visits.length + 2;
  m.demands.forEach((d, k) => {
    out[at + k] = WIDE.table.findIndex((e) => e.comp === d.comp && e.role === d.role && e.at === d.at);
  });
  return out;
}

describe("§49: Scopes by hand", () => {
  test("852 octets at the published pin, byte for byte the vector file; Echoes imported once", () => {
    assert.deepEqual([unhex(SCOPES).length, sha(SCOPES)], SCOPES_PIN);
    assert.equal(SCOPES, SCOPES_FILE);
    assert.equal(arrayItems(arrayItems(SCOPES)[5]!).length, 1);
  });

  test("the six root items at the published sizes: Answer, Candidates, invocation, evaluation and Replay by hand", () => {
    for (const k of Object.keys(ITEMS) as (keyof Items6)[]) assert.deepEqual(sized(X[k]), ITEMS[k], k);
    const empty = "80";
    assert.equal(X.answer, clean(answerItem([["leaf", V_T, empty], ["wide", I_T, citingPayload(WIDE)], ["narrow", I_T, citingPayload(NARROW)]])));
    assert.equal(X.candidates, clean(candidatesItem([["leaf", V_T, empty], ["wide", I_T, citingPayload(WIDE)], ["narrow", I_T, citingPayload(NARROW)]],
      [["allHits", P_T, citationsPayload(WIDE)], ["localHits", P_T, citationsPayload(NARROW)]])));
    const comp = (j: number): Component => {
      const c = COLUMNS[j]!;
      return [c.name, hex(c.source), hex(c.boundary), [], [hex(c.trust.authority), hex(c.trust.choice)]];
    };
    const inv = rootHex({
      pin: sha(SCOPES), publications: [], args: scopeArgs().map(([, h]) => valuePairHex(valueOf(h))), outputs: [0, 1, 2], candidates: [3, 4],
      level: "replay", at: null, batch: false, slots: [[comp(0), comp(1)]], restrictions: RESTRICTION as never,
    });
    assert.equal(X.invocation, clean(inv));
    assert.equal(X.evaluation, evaluationHex(X.invocation, WIDE), "the same 20 entries and 40 authentications as §48");
    assert.equal(X.replay, handReplay(X.evaluation, X.basis));
  });

  test("the level table: each claim verifies offline only under its own level", () => {
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const inv = arrayItems(X.invocation);
      inv[8] = tx(level);
      const invocation = ar(...inv);
      const ev = arrayItems(X.evaluation);
      ev[3] = "5820" + sha(invocation);
      const claim = claimOf(ar(...ev), X.basis, invocation);
      assert.deepEqual([unhex(invocation).length, sha(invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) {
        assert.equal(verifyEcho(claim, {}, { ...scopeRun(), level: chosen } as never).r.ok, chosen === level, `${level} under ${chosen}`);
      }
    }
  });

  test("both call items by hand: the same arguments, distinct digests by instruction", () => {
    const o = scopeRun();
    const r = runCalls(o.selection(), o.args(), ["leaf", "wide", "narrow"], ["allHits", "localHits"], "replay", false, null, o.table([]) as never,
      o.assignments as never, RESTRICTION as never, () => true);
    assert.ok(r.outcome.ok, refusal(r.outcome));
    const t = r.diagnostic!;
    assert.equal(traceEntries(t), 2);
    const root = sha(X.invocation);
    const args = echoArgs().map(([, h]) => valuePairHex(valueOf(h)));
    for (let i = 0; i < 2; i += 1) {
      const item = callHex(root, i + 1, args);
      assert.deepEqual(sized(item), CALLS[i], `call ${i + 1}`);
      assert.equal(hex(traceBytes(t, i)), clean(item));
      assert.equal(hex(traceDigest(t, i)), sha(item));
      assert.deepEqual(traceEntry(t, i), { parent: null, instruction: i + 1, path: [i + 1], length: 140 });
    }
  });
});

describe("§49: two searches, one set of replies, two frontiers", () => {
  test("execution: the restriction narrows left to L; each child its own frontier and links; 28 uses of 20 entries", () => {
    assert.deepEqual(runSlot(RUN, 1, 0).components, [0, 1]);
    assert.deepEqual(runSlot(RUN, 2, 0).components, [0], "left receives L");
    const shared = runShared(RUN);
    assert.deepEqual([sharedUseCount(shared), sharedEntries(shared)], [28, 20]);
    const entryOfUse = Array.from({ length: 28 }, (_, u) => sharedUse(shared, u).entry);
    assert.deepEqual([entryOfUse[0], entryOfUse[1], entryOfUse[18], entryOfUse[19]], [7, 17, 7, 17].map((p) => entryAt(p)));
    assert.deepEqual(entryOfUse.slice(22).map((e) => tablePosition(e)), [5, 0, 8, 3, 9, 4]);
    // Uses by step then demand: the read (2), the wide search (20), the narrow search (6).
    assert.deepEqual(Array.from({ length: 28 }, (_, u) => sharedUse(shared, u).kind),
      [...new Array(2).fill("read"), ...new Array(26).fill("discovery")]);
    const both = runDiscovery(RUN, 1, 0);
    const left = runDiscovery(RUN, 2, 0);
    assert.ok(both.executed && left.executed);
    assert.deepEqual([both.demands, both.visits, left.demands, left.visits], [20, 5, 6, 3]);
    assert.deepEqual(left.columns, [0]);
    // Alternate queries to the two children: neither answer changes.
    const views = () => [streamHex(runPositions(RUN, ORIGINAL.r.links!, X.basis, 1)), streamHex(runPositions(RUN, ORIGINAL.r.links!, X.basis, 2))];
    const first = views();
    const second = [streamHex(runPositions(RUN, ORIGINAL.r.links!, X.basis, 2)), streamHex(runPositions(RUN, ORIGINAL.r.links!, X.basis, 1))];
    assert.deepEqual([second[1], second[0]], first);
    assert.equal(first[0], streamHex(WIDE.positions), "the wide call is §48's example");
    assert.equal(first[1], streamHex(inWideTable(NARROW)), "the narrow call is L alone, in the full table");
    // For a's three pointers the narrow search can use only L.
    const st = sharedStep(shared, left.step);
    assert.ok(st.kind === "discover");
    for (let d = 0; d < left.demands; d += 1) assert.equal(sharedDiscoveryDemand(shared, left.step, d).component, 0);
  });

  test("each local demand leads to its own run use even when two calls share an entry", () => {
    const shared = runShared(RUN);
    // §49 numbers the read first (two uses), then the wide call (20), then the narrow call (six).
    for (const [step, first, count] of [[1, 2, 20], [2, 22, 6]] as const) {
      for (let demand = 0; demand < count; demand++) {
        const dm = sharedDiscoveryDemand(shared, step, demand);
        assert.equal(dm.use, first + demand, `step ${step} demand ${demand}`);
        assert.deepEqual(sharedUse(shared, dm.use), { step, kind: "discovery", demand, entry: dm.entry });
      }
    }
  });

  test("after transport: the same two frontiers, both call ports followed from the received Basis", () => {
    const calc = calculated(X.basis, GRAPH);
    assert.equal(calculationUses(calc), 28);
    const wide = calculationDiscovery(calc, 0);
    const narrow = calculationDiscovery(calc, 1);
    assert.deepEqual([wide.instance, narrow.instance, wide.first, narrow.first], [1, 2, 2, 22]);
    assert.equal(streamHex(calculationPositions(calc, 0)), streamHex(WIDE.positions));
    assert.equal(streamHex(calculationPositions(calc, 1)), streamHex(inWideTable(NARROW)));
    assert.deepEqual(Array.from({ length: 6 }, (_, k) => calculationDiscoveryUse(calc, 22 + k).entry), [5, 0, 8, 3, 9, 4]);
    assert.equal(verifyEcho(claimOfItems(X), {}, scopeRun() as never).r.ok, true, "verifies offline");
  });

  test("callbacks: the first read completes two misses, the wide search adds 18 entries, the narrow search asks nothing", () => {
    const answers = (ORIGINAL.log as { kind: string; route: string; arg: string }[]).filter((c) => c.kind === "answer");
    assert.equal(answers.length, 20);
    assert.deepEqual(answers.slice(0, 2).map((c) => c.arg), [qIn(L0, "quotes", REF.d!), qIn(R0, "quotes", REF.d!)]);
    const wideAsks = WIDE.demands.map((d) => qIn(d.comp === "L" ? L0 : R0, d.role, REF[d.at]!)).filter((q) => !answers.slice(0, 2).some((c) => c.arg === q));
    assert.deepEqual(answers.slice(2).map((c) => c.arg), wideAsks, "d's two quotes replies are reused even though d is reached after c");
    const leaf = runInstruction(RUN, 0);
    assert.ok(leaf.executed);
    assert.equal(payloadOf(pairHex(leaf.value)), "80", "the leaf is empty: d has no quotes citation");
  });

  test("withheld L quotes at d: the read refuses at instructions[0]; without leaf the wide call refuses at [1, 0]; narrow alone succeeds", () => {
    const v: Vary = (s) => withhold(s.L!, qIn(L0, "quotes", REF.d!), incomingAt(L0, "quotes", REF.d!).resp, []);
    assert.equal(refusal(scope({ vary: v }).r.outcome), 'incomplete [["instructions",0]]');
    assert.equal(refusal(scope({ vary: v, answers: ["wide", "narrow"] }).r.outcome), 'incomplete [["instructions",1],["instructions",0]]');
    const all = scope({ answers: ["wide", "narrow"] });
    const shared = runShared(runOf(all));
    assert.deepEqual([sharedEntries(shared), sharedUseCount(shared)], [20, 26]);
    const narrow = scope({ vary: v, answers: ["narrow"], candidates: ["localHits"] });
    const run = runOf(narrow);
    assert.deepEqual(runCall(run, 0, 1), { executed: false }, "only the second call runs");
    assert.deepEqual(runInstruction(run, 0), { executed: false });
    assert.equal(sharedEntries(runShared(run)), 6);
    assert.equal(verifyEcho(claimOfItems(itemsOf(narrow)), { vary: v }, scopeRun({ vary: v, answers: ["narrow"], candidates: ["localHits"] }) as never).r.ok,
      true, "verifies without that delivery");
  });

  test("an idle child is checked and authorized but runs no step", () => {
    const seen: Decision[] = [];
    const narrow = scope({ answers: ["narrow"], candidates: ["localHits"], decide: (d) => {
      seen.push(d);
      return true;
    } });
    runOf(narrow);
    const discoveries = seen.filter((d) => d.kind === "discovery");
    assert.deepEqual(discoveries.map((d) => [d.path, d.ordinal, d.kind === "discovery" ? [d.slot, d.columns] : null]),
      [[[1], 0, [0, [0, 1]]], [[2], 0, [0, [0]]]], "both declared discoveries, the idle one included, each with its effective columns");
    const denied = scope({ answers: ["narrow"], candidates: ["localHits"], decide: (d) => !(d.kind === "discovery" && d.path[0] === 1) });
    assert.equal(refusal(denied.r.outcome), 'invalid-binding [["instructions",1],["instructions",0]]', "a denied idle child refuses");
    assert.deepEqual(denied.log, [], "before any data callback");
  });

  test("narrow and localHits alone under a six-use limit: both paths fit; the idle read and wide call reserve nothing", () => {
    const seq = (uses: number) => ({ ...DEFAULT_SEQUENCE_LIMITS, uses }) as SequenceLimits;
    const go = (uses: number) => runContextWith(GRAPH, scopeArgs().map(([n, h]) => [n, valueOf(h)] as const) as never, ["narrow"], null,
      accordTable(storesOf(), []), [["u", [0, 1]]], RESTRICTION as never, () => true, new ProgramWork(), lowered(PROGRAM_LIMITS), seq(uses));
    assert.ok(go(6).ok);
    assert.throws(() => go(5), ExecutionLimit);
    const narrow = itemsOf(scope({ answers: ["narrow"], candidates: ["localHits"] }));
    const inputs = inputsOf(narrow.basis, GRAPH);
    assert.ok(calculateWith(inputs, new CalculationWork(), loweredCalculation({ ...CALCULATION_LIMITS, uses: 6 })).ok);
    assert.throws(() => calculateWith(inputs, new CalculationWork(), loweredCalculation({ ...CALCULATION_LIMITS, uses: 5 })), ExecutionLimit);
  });

  test("the repinned control: read after both searches, the same entries and evidence; the ordinary read reuses both misses", () => {
    const late = scopes({ order: ["both", "left", "end"] });
    assert.notEqual(sha(late), sha(SCOPES));
    // left is now instruction 1: the restriction follows it.
    const restrictions = [[[1], 0, [[0]]]] as never;
    const p = scope({ program: late, restrictions });
    const run = runOf(p);
    const items = itemsOf(p);
    const shared = runShared(run);
    assert.deepEqual([sharedEntries(shared), sharedUseCount(shared)], [20, 28]);
    // The last two uses are the read's: both are hits on completed misses of the wide search.
    assert.deepEqual([sharedUse(shared, 26).kind, sharedUse(shared, 27).kind], ["read", "read"]);
    assert.deepEqual([26, 27].map((u) => linkPosition(p.r.links!, sharedUse(shared, u).entry)), [7, 17]);
    const answers = (p.log as { kind: string }[]).filter((c) => c.kind === "answer");
    assert.equal(answers.length, 20, "no new answer for the read");
    // The same 20 entries with the same evidence: only the invocation digest differs in the evaluation.
    const a = arrayItems(items.evaluation);
    const b = arrayItems(X.evaluation);
    assert.deepEqual([a[6], a[7]], [b[6], b[7]]);
    assert.equal(verifyEcho(claimOfItems(items), {}, scopeRun({ program: late, restrictions }) as never).r.ok, true);
  });
});

/** The run entry behind a table position of the original Scopes Basis, and the inverse. */
function entryAt(position: number): number {
  return linkEntry(ORIGINAL.r.links!, position);
}
function tablePosition(entry: number): number {
  return linkPosition(ORIGINAL.r.links!, entry);
}
