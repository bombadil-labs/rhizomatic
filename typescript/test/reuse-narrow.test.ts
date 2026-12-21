// Slice 4.25 (docs/alg2/4-25-reuse-evidence.md), evidence 4: T's narrower question afresh, from a
// verified Survey and at most one independently verified supplement (./reuse-recipient.ts runNarrow).
// T supplies its own permissions, clock (none), restriction of detail to L, context (the empty
// record), issuer and observer. The helper never sees Local's file or expected results: this test
// compares them afterwards.
//
// Sources of the expectations (derivations recorded for the later Rust export):
// - The seven questions of the narrower run (replay §55, "Narrow one child at a time"): L all and
//   R all for scan; pointers at g, a, f, j, h at L alone for detail. Survey holds six strict
//   responses among them; L's pointers(f) at 04 is only L's commitment there (entry 3).
// - Without a usable supplement: incomplete at instructions[1]/instructions[3] (files §7).
// - The refusing check of each supplement: Wide holds only the commitment at entry 1; Later's grant
//   names its own binding at 08; Split without a grant. With T's grant for Split's entry 1: the q of
//   93 octets at e202c6…, J's observation of 282 at e047d6…, the standalone response of 196 at
//   aabde2… (168 in the embedded pair); f's body, observation and receipt from Survey members 19, 8
//   and 25; the new table's entry 3; 14 uses 0 6 0 6 1 2 3 4 5 1 2 3 4 5; the call items 8ed3084f…
//   and 9ae82ef5…; found a, a, f, h with the finding at row 2; the export equal to Local's file.
// - Work (counted on paper): two member indexes; two request indexes of 12 and 4 rows; seven
//   answer calls, eight request lookups (Survey seven, Split one); eight Basis entries read by the
//   answers; six selections from Survey, one from Split.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes, basisField, basisRequest, decodeBasis } from "../src/basis.ts";
import { calculateBasis, calculationProbeUse, calculationUse, calculationUseKind, calculationUses } from "../src/calculation.ts";
import { runCalls, traceDigest, traceEntries } from "../src/calls.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import { selectionGraph } from "../src/publication.ts";
import { replayRecordBasis, replayRecordReplay } from "../src/retain.ts";
import { decodeReplayItem, evaluationRequest, replayItemBytes, replayItemDigest } from "../src/replay.ts";
import { encodeValue, inspectValue, type ValueInput } from "../src/value.ts";
import { fieldOf, Lookups } from "../trials/handoff/check.ts";
import { membersOf } from "./export-fixture.ts";
import { hex, J, K, sha, unhex } from "./hand.ts";
import { W } from "./inside-fixture.ts";
import { CALLS, choiceOf, committed, exportWith, FILES, pinsAt, policyOf, qBytes, succeed, SUPPLEMENT, type Case } from "./reuse-fixture.ts";
import {
  emptyRecord, type Grant, LIMITS, type Logged, type NarrowChoice, narrowTable, receive, ReuseWork, runNarrow, verifyReceived, type Verified,
} from "./reuse-recipient.ts";
import { exportReplay } from "../src/export.ts";

const exportOf = (x: Case): Uint8Array => {
  const r = exportWith(succeed(x).record).r;
  if (!r.ok) throw new Error(`${x} unavailable`);
  return r.bytes;
};
const FILE: Partial<Record<Case, Uint8Array>> = {};
const fileOf = (x: Case) => (FILE[x] ??= exportOf(x));

function verified(x: Exclude<Case, "local">, work: ReuseWork): Verified {
  const r = receive(x, fileOf(x), work);
  assert.ok(r.ok);
  const a = verifyReceived(r.received, choiceOf(x), work);
  assert.equal(a.stage, "verified", `${x}: ${a.reason}`);
  return a.verified!;
}

// T's narrower question: Survey's program, arguments and labels with detail restricted to L.
const NARROW = (() => {
  const s = choiceOf("survey");
  return { pins: s.pins, args: s.args, answers: s.answers, candidates: s.candidates, batch: true, columns: s.columns, assignments: s.assignments, issuer: s.issuer, observer: s.observer };
})();
const DETAIL_L = [[[1], 0, [[0]]]] as unknown as NarrowChoice["restrictions"];
const narrowChoice = (decided: unknown[] = []): NarrowChoice => ({
  ...NARROW, restrictions: DETAIL_L, decide: (d) => { decided.push(d); return true; }, context: emptyRecord(),
});

/** T's grant for one supplement's own source and binding at a revision, for L's pointers(f). */
function grantFor(v: Verified, rev: "04" | "08"): Grant {
  const rows = JSON.parse(Buffer.from(pinsAt(rev)).toString("utf8")) as [string, string, string][];
  const q = qBytes(rev, "L", "f");
  const observation = rows.find(([n, x]) => n === "L" && x === hex(q))![2];
  return {
    source: v.replay, name: "L", binding: { source: Buffer.from("L", "ascii"), revision: unhex(rev), boundary: Uint8Array.of(1) }, q,
    issuer: unhex(K), observer: unhex(J), observation: unhex(observation),
  };
}
const answers = (log: readonly Logged[]) => log.filter((l): l is Extract<Logged, { kind: "answer" }> => l.kind === "answer");
const Q = (comp: "L" | "R", t: "all" | "g" | "a" | "f" | "j" | "h") => hex(qBytes("04", comp, t));
const QUESTIONS = [Q("L", "all"), Q("R", "all"), ...(["g", "a", "f", "j", "h"] as const).map((t) => Q("L", t))];
const F = sha(W.body.f!);

describe("evidence 4: Survey alone and the three refused supplements", () => {
  test("Survey alone: seven questions, six delivered from Survey, the complete probe of L's pointers(f) and no delivery for it", () => {
    const work = new ReuseWork();
    const survey = verified("survey", work);
    const r = runNarrow(survey, null, null, narrowChoice(), work);
    assert.equal(r.kind, "refused");
    assert.deepEqual([r.kind === "refused" && r.reason, r.kind === "refused" && r.site], ["incomplete", [["instructions", 1], ["instructions", 3]]]);
    const pins = r.log.filter((l): l is Extract<Logged, { kind: "pin" }> => l.kind === "pin");
    assert.deepEqual(new Set(pins.map((p) => p.q)), new Set(QUESTIONS), "the seven questions");
    assert.ok(pins.every((p) => p.pinned !== null), "each is pinned by Survey's verified authority");
    // The probe of L's pointers(f) is complete: pinned at J's observation e047d6…, its body at Survey 8.
    const fPin = pins.find((p) => p.q === Q("L", "f"))!;
    assert.equal(fPin.pinned, SUPPLEMENT.observation04[1]);
    const a = answers(r.log);
    assert.deepEqual(a.map((x) => [x.q === Q("L", "f") ? "L·f" : x.name, x.source, x.entry]).slice(0, 2), [["L", "survey", 0], ["R", "survey", 6]]);
    const first = a.find((x) => x.source === null)!;
    assert.deepEqual([first.q, first.refused], [Q("L", "f"), "no delivery in Survey and no supplement"]);
    assert.ok(!a.some((x) => x.source === null && x.q !== Q("L", "f")), "f is the only missing delivery");
    assert.deepEqual(a.map((x) => x.q), QUESTIONS);
    assert.deepEqual(work.selections, { survey: 6, supplement: 0, refused: 0, missing: 1 });
  });

  test("with Wide, with Later, and with Split verified but reuse denied: the same refusal, each refused by its own check", () => {
    const work = new ReuseWork();
    const survey = verified("survey", work);
    const wide = verified("wide", work);
    const later = verified("later", work);
    const split = verified("split", work);
    const cases = [[wide, grantFor(wide, "04"), "the supplement holds only a commitment"], [later, grantFor(later, "08"), "the grant is for another binding"],
      [split, null, "no grant for this supplement"]] as const;
    for (const [v, g, why] of cases) {
      const r = runNarrow(survey, v, g, narrowChoice(), work);
      assert.deepEqual([r.kind, r.kind === "refused" && r.reason, r.kind === "refused" && r.site], ["refused", "incomplete", [["instructions", 1], ["instructions", 3]]], v.label);
      const f = answers(r.log).filter((x) => x.q === Q("L", "f"));
      assert.deepEqual(f.map((x) => [x.source, x.refused]), [[null, why]], v.label);
      assert.ok(answers(r.log).every((x) => x.source !== "supplement"), "no response taken from any of the three");
    }
  });

  test("a single wrong field in the Split grant stops reuse before any supplementary rows are taken", () => {
    const survey = verified("survey", new ReuseWork());
    const split = verified("split", new ReuseWork());
    const grant = grantFor(split, "04");
    // Keep the right binding and source throughout. In particular, changing
    // only q leaves the correct observation of pointers(f) in the grant.
    const cases = [
      ["q", { q: qBytes("04", "L", "a") }, "the grant is for another question"],
      ["observation", { observation: unhex(SUPPLEMENT.observation08[1]) }, "the grant's observation is not T's pin for this question"],
      ["issuer", { issuer: unhex(J) }, "the supplement's authority differs"],
      ["observer", { observer: unhex(K) }, "the supplement's authority differs"],
    ] as const;
    for (const [field, edit, reason] of cases) {
      const work = new ReuseWork();
      const r = runNarrow(survey, split, { ...grant, ...edit }, narrowChoice(), work);
      assert.equal(r.kind, "refused", field);
      assert.deepEqual([r.reason, r.site], ["incomplete", [["instructions", 1], ["instructions", 3]]], field);
      const denied = answers(r.log).filter((a) => a.source === null);
      assert.deepEqual(denied.map((a) => [a.q, a.refused, a.entry, a.octets, a.rows]),
        [[Q("L", "f"), reason, null, 0, []]], field);
      assert.deepEqual(work.selections, { survey: 6, supplement: 0, refused: 1, missing: 0 }, field);
      // Seven Survey answers. Only the authority cases reach Split's
      // evaluation, and none reads a response from Split's Basis.
      assert.equal(work.requestLookups, field === "issuer" || field === "observer" ? 8 : 7, field);
      assert.equal(work.entryReads, 7, field);
    }
  });

  test("Later outside the selection step: different question and observation, equal response bytes", () => {
    const work = new ReuseWork();
    const later = verified("later", work);
    const split = verified("split", work);
    const q08 = qBytes("08", "L", "f");
    assert.deepEqual([q08.length, sha(q08)], SUPPLEMENT.q08);
    assert.deepEqual([qBytes("04", "L", "f").length, sha(qBytes("04", "L", "f"))], SUPPLEMENT.q04);
    assert.equal(hex(grantFor(later, "08").observation), SUPPLEMENT.observation08[1]);
    const at08 = basisRequest(later.items.basis, 3);
    const at04 = basisRequest(split.items.basis, 1);
    assert.deepEqual([at08.name, at08.index, at04.name, at04.index], ["L", "pointers", "L", "pointers"]);
    assert.ok(at08.response.form === "rows" && at04.response.form === "rows");
    const b08 = encodeValue(at08.response.rows).bytes;
    const b04 = encodeValue(at04.response.rows).bytes;
    assert.deepEqual([b08.length, sha(b08)], SUPPLEMENT.response);
    assert.equal(hex(b08), hex(b04));
  });
});

describe("evidence 4: Split's entry 1 under T's grant", () => {
  const run = () => {
    const work = new ReuseWork();
    const survey = verified("survey", work);
    const split = verified("split", work);
    const decided: unknown[] = [];
    const r = runNarrow(survey, split, grantFor(split, "04"), narrowChoice(decided), work);
    assert.equal(r.kind, "success");
    return { r: r as Extract<typeof r, { kind: "success" }>, work, survey, split, decided };
  };

  test("the pins: q 93 octets at e202c6…, J's observation of 282 at Survey 8, the response 196 octets (168 in the pair)", () => {
    const { survey, split } = run();
    const g = grantFor(split, "04");
    assert.deepEqual([g.q.length, sha(g.q)], SUPPLEMENT.q04);
    const o = survey.received.index.lookup(g.observation, new Lookups());
    assert.deepEqual([o.length, o[0]!.bytes.length, sha(o[0]!.bytes), o[0]!.at.map((l) => l.position)], [1, ...SUPPLEMENT.observation04, [8]]);
    const e = basisRequest(split.items.basis, 1);
    assert.ok(e.response.form === "rows");
    const standalone = encodeValue(e.response.rows).bytes;
    assert.deepEqual([standalone.length, sha(standalone)], SUPPLEMENT.response);
    // The embedded pair: the standalone value without its chapter 05 prefix, behind a two-item array head.
    const pair = "82" + hex(standalone).slice(2 * 29);
    assert.equal(unhex(pair).length, SUPPLEMENT.pair);
    assert.ok(hex(membersOf(fileOf("split"))[14]!).includes(pair), "the pair travels inside Split's Basis");
  });

  test("the source of every body, coverage item and response: Survey's members, Split's entry 1 for f alone", () => {
    const { r, survey } = run();
    const a = answers(r.log);
    const names = (x: (typeof a)[number]) => (x.q === Q("L", "all") ? "L·all" : x.q === Q("R", "all") ? "R·all" : `L·${"gafjh"[QUESTIONS.indexOf(x.q) - 2]}`);
    assert.deepEqual(a.map((x) => [names(x), x.source, x.entry]),
      [["L·all", "survey", 0], ["R·all", "survey", 6], ["L·g", "survey", 1], ["L·a", "survey", 2], ["L·f", "supplement", 1], ["L·j", "survey", 4], ["L·h", "survey", 5]]);
    // Every row body from Survey's file: f at 19.
    assert.deepEqual(a.map((x) => x.rows.map((row) => row.at.map((loc) => loc.position))),
      [[[32], [19], [16]], [[17], [18]], [], [[32], [32]], [[19]], [], [[16]]]);
    const f = a.find((x) => x.q === Q("L", "f"))!;
    assert.deepEqual(f.rows.map((x) => [x.ref, x.at[0]!.position]), [[F, 19]]);
    // Every coverage body from Survey: L's pointers(f) observation at 8 and its receipt at 25.
    const bodies = r.log.filter((l): l is Extract<Logged, { kind: "body" }> => l.kind === "body");
    assert.ok(bodies.every((b) => b.source === "survey" && b.at.length === 1));
    // Survey entries 0,6,1,2,3,4,5 each contribute an observation and a receipt.
    assert.deepEqual(bodies.map((b) => b.at[0]!.position).sort((a, b) => a - b),
      [4, 5, 6, 7, 8, 9, 10, 20, 21, 23, 24, 25, 26, 27]);
    const at = (ref: string) => bodies.filter((b) => b.ref === ref).map((b) => b.at[0]!.position);
    assert.deepEqual([...new Set(at(SUPPLEMENT.observation04[1]))], [8]);
    const receipt = sha(membersOf(fileOf("survey"))[25]!);
    assert.deepEqual([...new Set(at(receipt))], [25]);
    // Typed empty deliveries at L·g and L·j.
    assert.deepEqual(a.filter((x) => x.rows.length === 0).map(names), ["L·g", "L·j"]);
    assert.ok(a.filter((x) => x.rows.length === 0).every((x) => x.octets > 0));
    assert.equal(survey.received.members, FILES.survey.members);
  });

  test("the new table: entry 3 strict at L's pointers(f); 14 uses; the finding at row 2 of found", () => {
    const { r } = run();
    const basis = replayRecordBasis(r.record);
    const e3 = basisRequest(basis, 3);
    assert.deepEqual([e3.name, e3.index, e3.response.form], ["L", "pointers", "rows"]);
    const i = checkBasisInputs(basis, selectionGraph(verified("survey", new ReuseWork()).selection));
    assert.ok(i.ok);
    const c = calculateBasis(i.inputs);
    assert.ok(c.ok);
    const k = c.calculation;
    const uses = Array.from({ length: calculationUses(k) }, (_, u) => (calculationUseKind(k, u) === "probe" ? calculationProbeUse(k, u).entry : calculationUse(k, u).entry));
    assert.equal(uses.join(" "), "0 6 0 6 1 2 3 4 5 1 2 3 4 5");
    const found = basisField(basis, "outputs", 0);
    assert.equal(found.label, "found");
    const rows = inspectValue(found.value).value as readonly ValueInput[];
    const keys = rows.map((x) => hex((fieldOf(fieldOf(x, "key"), "ref") as { address: Uint8Array }).address));
    assert.deepEqual(keys, [sha(W.body.a!), sha(W.body.a!), F, sha(W.body.h!)]);
  });

  test("the call identities change: 8ed3084f… and 9ae82ef5… against Survey's c2a81f05… and 1e195883…", () => {
    const work = new ReuseWork();
    const survey = verified("survey", work);
    const split = verified("split", work);
    const run = (restrictions: NarrowChoice["restrictions"]) => {
      const table = narrowTable(survey, split, grantFor(split, "04"), narrowChoice(), work, []);
      const c = runCalls(survey.selection, NARROW.args, NARROW.answers, NARROW.candidates, "replay", true, null, table, NARROW.assignments as never, restrictions, () => true);
      assert.ok(c.outcome.ok);
      const t = c.diagnostic!;
      return Array.from({ length: traceEntries(t) }, (_, i) => hex(traceDigest(t, i)));
    };
    assert.deepEqual(run(DETAIL_L), [...CALLS.local]);
    assert.deepEqual(run([]), [...CALLS.survey]);
  });

  test("export with fresh disclosure decisions: Local's file byte for byte; it verifies again from that file alone", () => {
    const { r } = run();
    const p = policyOf();
    const x = exportReplay(r.record, p.policy);
    assert.ok(x.ok);
    assert.equal(p.asked.length, FILES.local.members);
    assert.equal(hex(x.bytes), hex(committed("local")));
    assert.equal(hex(replayItemDigest(replayRecordReplay(r.record))), hex(choiceOf("local").replay));
    // From the generated file alone, under T's choices for the narrower question.
    const work = new ReuseWork();
    const got = receive("local", x.bytes, work);
    assert.ok(got.ok);
    const a = verifyReceived(got.received, choiceOf("local"), work);
    assert.equal(a.stage, "verified", a.reason);
    assert.deepEqual(a.answers.map((y) => y.position), FILES.local.deliveries);
    // Both originals still verify.
    for (const y of ["survey", "split"] as const) assert.equal(verified(y, new ReuseWork()).label, y);
  });

  test("work: two indexes, one pass each; seven answers, eight request lookups and entry reads; no scan per question", () => {
    const { work, r } = run();
    assert.deepEqual([work.requestIndexes, work.requestRows], [2, 12 + 4]);
    // After indexing: entryReads counts the 12 + 4 index rows, the verifications' answers (10 + 3), then the run's.
    const verifying = 16 + FILES.survey.deliveries.length + FILES.split.deliveries.length;
    assert.equal(answers(r.log).length, 7);
    assert.equal(work.requestLookups, 8);
    assert.equal(work.entryReads - verifying, 8);
    assert.deepEqual(work.selections, { survey: 6, supplement: 1, refused: 0, missing: 0 });
    assert.equal(work.deliveries, 2);
    assert.equal(work.membersInspected, FILES.survey.members + FILES.split.members);
  });

  // Identify the frozen tables made by the public decoders. The two guards
  // below cover reads of the original arrays and construction of new ones.
  function requestTable(v: unknown) {
    const first = Array.isArray(v) ? v[0] : null;
    if (!first || typeof first !== "object" || !("index" in first && "key" in first && "name" in first)) return null;
    return "issuers" in first ? "basis" : "authorities" in first ? "evaluation" : null;
  }

  test("request rows after indexing: direct reads of the received tables", (t) => {
    // Watch the decoded tables themselves. This sees even a direct basisRequest
    // outside entryAt, or a scan of the parallel evaluation for the same keys.
    const reads = { survey: { basis: [] as number[], evaluation: [] as number[] },
      split: { basis: [] as number[], evaluation: [] as number[] } };
    const work = new ReuseWork();
    function watched(x: "survey" | "split") {
      const bytes = fileOf(x);
      const freeze = Object.freeze;
      const guard = t.mock.method(Object, "freeze", (v: unknown) => {
        const kind = requestTable(v);
        if (!kind) return freeze(v);
        const log = reads[x][kind];
        return new Proxy(freeze(v as unknown[]), {
          get(target, key, receiver) {
            if (typeof key === "string" && /^\d+$/.test(key)) log.push(Number(key));
            return Reflect.get(target, key, receiver);
          },
        });
      });
      const input = (() => {
        try { return receive(x, bytes, work); }
        finally { guard.mock.restore(); }
      })();
      assert.ok(input.ok);
      const v = verifyReceived(input.received, choiceOf(x), work).verified!;
      // Positive controls for both public paths before resetting the logs.
      const { basis, evaluation } = reads[x];
      basisRequest(v.items.basis, 0);
      evaluationRequest(v.items.evaluation, 0);
      assert.deepEqual([basis.at(-1), evaluation.at(-1)], [0, 0]);
      basis.length = evaluation.length = 0;
      return v;
    }
    const survey = watched("survey");
    const split = watched("split");
    assert.equal(runNarrow(survey, split, grantFor(split, "04"), narrowChoice(), work).kind, "success");
    assert.deepEqual(reads.survey.basis, [0, 6, 1, 2, 3, 4, 5], "one Survey entry per answer");
    assert.deepEqual(reads.split.basis, [1], "only the authorized response");
    assert.deepEqual(reads.survey.evaluation, Array.from({ length: 12 }, (_, i) => i), "one authority pass");
    assert.deepEqual(reads.split.evaluation, [1], "only the matching authority");
  });

  test("request rows after indexing: no fresh decode of either source table during the narrower run", (t) => {
    const work = new ReuseWork();
    const survey = verified("survey", work);
    const split = verified("split", work);
    const grant = grantFor(split, "04");
    const choice = narrowChoice();
    // A second decode from the original member bytes would evade the read
    // proxies. Watch construction too. Local's own tables have seven entries,
    // distinct from both input sizes in this trial.
    const built: [string, number][] = [];
    const freeze = Object.freeze;
    const guard = t.mock.method(Object, "freeze", (v: unknown) => {
      const kind = requestTable(v);
      if (kind && Array.isArray(v)) built.push([kind, v.length]);
      return freeze(v);
    });
    try {
      for (const { items } of [survey, split]) {
        assert.ok(decodeBasis(basisBytes(items.basis)).ok);
        assert.ok(decodeReplayItem("evaluation", replayItemBytes(items.evaluation)).ok);
      }
      assert.deepEqual(built, [["basis", 12], ["evaluation", 12], ["basis", 4], ["evaluation", 4]]);
      built.length = 0;
      assert.equal(runNarrow(survey, split, grant, choice, work).kind, "success");
      assert.deepEqual(built.filter(([, size]) => size !== 7), [], "rebuilt a source request table");
    } finally {
      guard.mock.restore();
    }
  });

  test("the input bounds: a file over 32,768 octets is refused before intake; a supplement cannot be Survey itself", () => {
    const work = new ReuseWork();
    const big = new Uint8Array(LIMITS.octets + 1);
    const r = receive("big", big, work);
    assert.deepEqual([r.ok, work.deliveries, work.membersInspected], [false, 0, 0]);
    const survey = verified("survey", work);
    assert.throws(() => runNarrow(survey, survey, null, narrowChoice(), work), /two inputs at most/);
    assert.equal(LIMITS.files, 2);
  });
});
