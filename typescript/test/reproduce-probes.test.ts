// Slice 4.20 (docs/alg2/4-20-verify-replay.md), evidence 6: one named test per single fault of the
// brief. Each passes on the witness as written and fails for the intended reason when its fault is
// applied alone in a disposable copy. Expected decisions, counts and logs come from the cases of the
// other evidence files, derived there by hand.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { runReplay, RetainWork } from "../src/retain.ts";
import { VerifyWork } from "../src/reproduce.ts";
import { verifyMeter } from "../src/internal/reproduce.ts";
import { ListedWork } from "../src/internal/listed.ts";
import { matchReplayQuestion, QuestionWork } from "../src/question.ts";
import { A as A_BODY, hex, J, K, sha, unhex } from "./hand.ts";
import { C_BODY, evaluationHex, G, O_BODY, O_REF, TWO_SPEC, X, Y } from "./replay-fixture.ts";
import { H, HA_SILENCE, nineInputs, nineSpec, rColumn, rInputs, SILENCE, SILENCE_REF, X2, Z } from "./retain-cases.ts";
import { arrayItems, emptyContext, retain } from "./retain-fixture.ts";
import { claimOf, itemsOf, relayBasis, relayRecipient, relayRoot, reviewed, valueOf, type Claim } from "./question-fixture.ts";
import { member, oneRecipient, pin, WITHDRAW_PINS } from "./listed-fixture.ts";
import { entriesOf, labOf } from "./handoff-fixture.ts";
import { questionParts } from "./retain-fixture.ts";
import { pairValue } from "./root-fixture.ts";
import { Q_ARG } from "./basis-fixture.ts";
import { A_REF_KEY_FLIP, EMPTY_ARG, nineRootWith } from "./reproduce-cases.ts";
import { answersOf, collection, heldOf, nothing, verifyClaim, type Held, type Verify } from "./reproduce-fixture.ts";
import { DEFAULT_SEQUENCE_LIMITS } from "../src/internal/limits.ts";
import { LIMITS as JOINT } from "../src/internal/totals.ts";
import { ar, bs, clean, tx } from "./hand.ts";
import { ExecutionLimit } from "../src/restricted.ts";

type Order = "z,aa" | "aa,z";
const BOTH = [pin(J, K, SILENCE_REF), pin(K, J, O_REF)];
const BODIES = collection([SILENCE, O_BODY, C_BODY], (b) => sha(hex(b)));
const HA = heldOf(H, [A_BODY]);
const PROOFS = [Y, Z, X2, X].map(clean).sort();
const basisOf = (order: Order, key: boolean) =>
  hex(basisBytes(retain({ ...nineInputs(order, true, [X], [X2]), args: () => [["r", pairValue(key ? Q_ARG : EMPTY_ARG)]] }).r.basis!));
const entry = (name: string, digit: number) =>
  ({ name, index: "body", key: TWO_SPEC.requests[0]!.key, strict: digit === 1 ? "f4" : "f5", authorities: [HA_SILENCE, G] });
/** A §17 report: slot order, key, digits for aa and z, the actual Basis unless given. */
const seventeen = (order: Order, key: boolean, aa: number, z: number, basis = basisOf(order, key)): Claim => {
  const root = nineRootWith(order, key ? Q_ARG : EMPTY_ARG);
  const requests = [...(aa === 0 ? [] : [entry("aa", aa)]), ...(z === 0 ? [] : [entry("z", z)])];
  return claimOf(evaluationHex({
    invocation: sha(root), revisions: [["aa", "01"], ["z", "01"]], context: TWO_SPEC.context, requests, authentications: requests.length === 0 ? [] : PROOFS,
  }), basis, root);
};
const recipient17 = (order: Order, key: boolean) => ({ ...nineInputs(order, true, [X], [X2]), args: () => [["r", pairValue(key ? Q_ARG : EMPTY_ARG)]] as const });
const run17 = (claim: Claim, order: Order, key: boolean, x: Partial<Verify> = {}) =>
  verifyClaim(claim, recipient17(order, key), { rosters: () => BOTH, bodies: BODIES, held: () => HA, ...x });
/** Name of each position in name order. */
const heldByName = (aa: Held, z: Held) => (p: number) => (p === 0 ? aa : z);

// §2 and §8.
const BODIES2 = collection([O_BODY, C_BODY], (b) => sha(hex(b)));
const twoClaim = (cProofs: readonly string[]) => {
  const p = retain(rInputs(rColumn("L", { cProofs })));
  const rec = p.r.record!;
  return claimOf(hex(replayBytes(rec, "evaluation")), hex(basisBytes(p.r.basis!)), hex(rootBytes(rec)));
};
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
const replayBytes = (rec: NonNullable<ReturnType<typeof retain>["r"]["record"]>, _k: "evaluation") => replayItemBytes(replayRecordEvaluation(rec));
const rootBytes = (rec: NonNullable<ReturnType<typeof retain>["r"]["record"]>) => rootBindingBytes(replayRecordRoot(rec));
const two = (claim: Claim, x: Partial<Verify> = {}) =>
  verifyClaim(claim, rInputs(rColumn("L")), { rosters: () => [pin(K, J, O_REF)], bodies: BODIES2, held: () => HA, ...x });

// One at Withdraw.
const LAB = labOf("withdraw");
const utf8Order = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
const ORDERED = (() => {
  const seen = new Map<string, { name: string; q: string; number: number }>();
  for (const k of entriesOf("withdraw")) {
    const { component, q } = LAB.questions.get(k)!;
    seen.set(clean(q), { name: component, q: clean(q), number: k });
  }
  return [...seen.values()].map((x) => ({ ...x, ...questionParts(x.q) }))
    .sort((a, b) => utf8Order(a.name, b.name) || utf8Order(a.index, b.index) || Buffer.compare(unhex(a.key), unhex(b.key)));
})();
const withdrawHeld = (p: number): Held => {
  const x = LAB.questions.get(ORDERED[p]!.number)!;
  return heldOf(clean(x.resp), x.candidates);
};
const ONE = (): Claim => ({ replay: member("replay"), evaluation: member("evaluation"), basis: member("basis"), invocation: member("invocation") });
const COVERAGE = collection([...LAB.evidence.values()].flatMap((e) => [e.o, e.z]), (b) => sha(hex(b)));
const withdraw = (claim: Claim, level: "answer" | "candidates" | "basis" | "replay" = "replay", x: Partial<Verify> = {}) =>
  verifyClaim(claim, { ...oneRecipient("01"), level }, { rosters: (_c, q) => [pin(K, J, WITHDRAW_PINS.get(q)!)], bodies: COVERAGE, held: withdrawHeld, ...x });
const levelClaim = (level: "answer" | "candidates" | "basis" | "replay", basis = member("basis")) => {
  const items = arrayItems(member("invocation"));
  items[8] = tx(level);
  const invocation = ar(...items);
  const ev = arrayItems(member("evaluation"));
  ev[3] = bs(sha(invocation));
  return claimOf(ar(...ev), basis, invocation);
};
const EMPTY_SUPPORT = (() => {
  const items = arrayItems(member("basis"));
  const [type] = arrayItems(items[11]!);
  items[11] = ar(type!, ar("80"));
  return ar(...items);
})();

describe("probes: the question, binding and coverage", () => {
  test("probe: skip the expected digest", () => {
    const alternative = { ...twoClaim([X2]), expected: sha(twoClaim([X]).replay) };
    const v = two(alternative);
    assert.equal(v.r.ok, false);
    assert.deepEqual([v.meter.question.digestComparisons, v.meter.question.contexts], [1, 0]);
  });
  test("probe: skip the context", () => {
    const v = two(twoClaim([X]), { context: valueOf(reviewed()) });
    assert.equal(v.r.ok, false);
    assert.equal(v.meter.question.bindings, 0);
  });
  test("probe: bind twice", () => {
    const claim = seventeen("z,aa", true, 2, 2);
    const v = run17(claim, "z,aa", true);
    assert.equal(v.r.ok, true);
    // The decisions of exactly one 4.7 walk: the same as a 4.18 match of the same inputs.
    const seen: unknown[] = [];
    const r = recipient17("z,aa", true);
    const items = itemsOf(claim);
    const m = matchReplayQuestion(items.expected, items.replay, items.evaluation, items.basis, items.invocation, r.selection(), r.args() as never,
      r.answers, [], "replay", false, null, r.table([]) as never, r.assignments as never, [], (d) => (seen.push(d), true), emptyContext(), new QuestionWork());
    assert.equal(m.ok, true);
    assert.deepEqual(v.seen, seen);
    assert.equal(v.meter.retain.produce.root.bindings, 1);
  });
  test("probe: promote Answer", () => {
    const v = withdraw(levelClaim("answer"), "answer");
    assert.equal(v.r.ok, true);
    assert.equal((v.seen[0] as { level?: string }).level, "answer");
  });
  test("probe: ignore an idle denial", () => {
    const root = relayRoot({ parent: 0 });
    const claim = claimOf(evaluationHex({
      invocation: sha(root), revisions: [["A", "11"], ["B", "11"], ["C", "11"]], context: ar(ar("0e", "80"), "80"), requests: [], authentications: [],
    }), relayBasis(), root);
    const never = () => assert.fail("nothing is asked");
    const v = verifyClaim(claim, relayRecipient({ parent: 0, a: "11", b: "11", decide: (d) => d.kind !== "argument" }), { rosters: never, bodies: never, held: never });
    assert.equal(v.r.ok, false);
    assert.equal(v.meter.question.refusals, 1);
  });
  test("probe: read an original route", () => {
    // The fixture arms every route property of the recipient's table to throw when read.
    assert.equal(run17(seventeen("z,aa", true, 2, 2), "z,aa", true).r.ok, true);
  });
  test("probe: consult a roster twice", () => {
    const v = run17(seventeen("z,aa", true, 2, 2), "z,aa", true);
    assert.equal(v.r.ok, true);
    assert.equal(v.log.filter((x) => x[0] === "roster").length, 2);
  });
  test("probe: skip a bad additional signature", () => {
    const xb = unhex(X);
    xb[xb.length - 1] = xb[xb.length - 1]! ^ 1;
    const both = twoClaim([X2, X]);
    const bad = claimOf(evaluationHex({ ...TWO_SPEC, authentications: [Y, X2, hex(xb)].map(clean).sort() }), both.basis, both.invocation);
    const v = two(bad);
    assert.equal(v.r.ok, false);
    assert.equal(v.meter.listed.negatives, 1);
  });
  test("probe: run after a failed coverage check", () => {
    const v = run17(seventeen("z,aa", true, 2, 2), "z,aa", true, { rosters: () => [pin(K, J, O_REF)] });
    assert.equal(v.r.ok, false);
    assert.deepEqual([v.meter.executions, v.meter.retain.produce.root.program.executed, v.meter.pins, v.meter.answers], [0, 0, 0, 0]);
  });
});

describe("probes: matching, answers and rows", () => {
  test("probe: match by q alone", () => {
    // aa listed and true, z missing: z's own q must not match aa's entry.
    const v = run17(seventeen("z,aa", true, 2, 0), "z,aa", true);
    assert.equal(v.r.ok, false);
    assert.deepEqual([v.meter.misses, v.meter.matched], [1, 0]);
  });
  test("probe: use the revision ordinal as column", async () => {
    // Table [z, aa], revisions [aa, z]: the columns and revision ordinals cross. At §18's revision 02
    // the two q differ, so each must be found under its own column.
    const { eighteenClaim, eighteenRun } = await import("./reproduce-eighteen.ts");
    const v = eighteenRun(eighteenClaim("02"), "02");
    assert.equal(v.r.ok, true);
    assert.equal(v.meter.misses, 0);
  });
  test("probe: match a key by its first octets", () => {
    const root = nineRootWith("z,aa", A_REF_KEY_FLIP);
    const claim = claimOf(evaluationHex({ ...nineSpec("z,aa", true, [X], [X2]), invocation: sha(root) }), basisOf("z,aa", true), root);
    const v = verifyClaim(claim, { ...nineInputs("z,aa", true, [X], [X2]), args: () => [["r", pairValue(A_REF_KEY_FLIP)]] },
      { rosters: () => BOTH, bodies: BODIES, held: () => assert.fail("no answer") });
    assert.equal(v.r.ok, false);
    assert.deepEqual([v.meter.misses, v.meter.answers], [1, 0]);
  });
  test("probe: accept strict false", () => {
    const v = run17(seventeen("z,aa", true, 1, 2), "z,aa", true);
    assert.equal(v.r.ok, false);
    assert.deepEqual([v.meter.pins, v.meter.misses, v.meter.answers], [2, 1, 0]);
  });
  test("probe: ask for every listed response", () => {
    const v = run17(seventeen("z,aa", false, 2, 2), "z,aa", false, { held: () => assert.fail("no answer without a key") });
    assert.equal(v.r.ok, false);
    assert.deepEqual(answersOf(v.log), []);
  });
  test("probe: use slot position as evaluation position", () => {
    for (const order of ["z,aa", "aa,z"] as const) {
      const v = run17(seventeen(order, true, 2, 2), order, true);
      assert.equal(v.r.ok, true);
      assert.deepEqual(answersOf(v.log), order === "z,aa" ? [1, 0] : [0, 1]);
    }
  });
  test("probe: borrow the other name's row body", () => {
    const v = run17(seventeen("z,aa", true, 2, 2), "z,aa", true, { held: heldByName(heldOf(H), HA) });
    assert.equal(v.r.ok, false);
  });
  test("probe: substitute the claimed response for an absent one", () => {
    // A completed miss: no row body, so only its response is missing.
    const p0 = ORDERED.findIndex((_, p) => withdrawHeld(p).candidates.length === 0);
    assert.ok(p0 >= 0);
    const v = withdraw(ONE(), "replay", { held: (p) => (p === p0 ? nothing : withdrawHeld(p)) });
    assert.equal(v.r.ok, false);
  });
  test("probe: ask again on reuse", () => {
    const v = withdraw(ONE());
    assert.equal(v.r.ok, true);
    assert.equal(v.meter.answers, 21);
  });
  test("probe: skip the implied-row check", async () => {
    // §18 at revision 01: z's body implies the Header missing from aa.
    const { eighteenClaim, eighteenRun, separateReads } = await import("./reproduce-eighteen.ts");
    assert.equal(eighteenRun(eighteenClaim("01"), "01").r.ok, false);
    assert.equal(eighteenRun(eighteenClaim("02"), "02").r.ok, true);
    for (const missFirst of [false, true]) {
      for (const rev of ["02", "01"] as const) {
        const v = separateReads(rev, missFirst);
        assert.deepEqual(answersOf(v.log), missFirst ? [0, 1] : [1, 0]);
        assert.equal(v.r.ok, rev === "02", "the second instruction compares both answers across reads");
        assert.equal(v.meter.assemblies, rev === "02" ? 3 : 0);
      }
    }
  });
});

describe("probes: proofs, extras and the final comparisons", () => {
  test("probe: drop a second proof", () => {
    const v = two(twoClaim([X2, X]));
    assert.equal(v.r.ok, true);
    assert.equal(v.meter.proofDeliveries, 3);
  });
  test("probe: deliver all proofs at every lookup", () => {
    const v = run17(seventeen("z,aa", true, 2, 2), "z,aa", true);
    assert.equal(v.r.ok, true);
    assert.deepEqual([v.meter.bodyDeliveries, v.meter.proofDeliveries], [6, 6]);
  });
  test("probe: reset the schedule at each column", () => {
    // C has d = 2, k = 2: X′ on its first lookup (z), X on its second (aa).
    assert.equal(run17(seventeen("z,aa", true, 2, 2), "z,aa", true).r.ok, true);
  });
  test("probe: carry the first-lookup mark across runs", () => {
    const claim = twoClaim([X2, X]);
    assert.equal(two(claim).r.ok, true);
    assert.equal(two(claim).r.ok, true);
  });
  test("probe: omit a completed miss", () => {
    assert.equal(withdraw(ONE()).r.ok, true);
  });
  test("probe: ignore extra entries", async () => {
    const v = run17(seventeen("z,aa", false, 2, 2), "z,aa", false);
    assert.equal(v.r.ok, false);
    assert.deepEqual([v.meter.assemblies, v.meter.comparisons], [0, 0]);

    // Designate just a. The signed entry for b sorts before or after the one actual demand.
    const { separateReads } = await import("./reproduce-eighteen.ts");
    for (const missFirst of [false, true]) {
      const exact = separateReads("02", missFirst, "first");
      assert.equal(exact.r.ok, true);
      assert.deepEqual(answersOf(exact.log), [0]);
      const extra = separateReads("02", missFirst, "first with extra");
      const m = extra.meter;
      assert.equal(extra.r.ok, false);
      assert.deepEqual([m.question.matches, m.listed.rosterCalls, m.listed.passes], [1, 2, 1]);
      assert.deepEqual([m.executions, m.matched, m.answers], [1, 1, 1]);
      assert.deepEqual(answersOf(extra.log), [missFirst ? 0 : 1]);
      assert.deepEqual([m.assemblies, m.comparisons], [0, 0]);
    }
  });
  test("probe: use the claimed candidates", () => {
    assert.equal(withdraw(levelClaim("answer", EMPTY_SUPPORT), "answer").r.ok, false);
  });
  test("probe: compare only the Answer", () => {
    const v = withdraw(levelClaim("answer", EMPTY_SUPPORT), "answer");
    assert.equal(v.r.ok, false);
    assert.deepEqual([v.meter.comparisons, v.meter.verified], [2, 0]);
  });
  test("probe: skip the evaluation comparison", () => {
    const claim = seventeen("z,aa", true, 2, 2);
    const v = run17(claim, "z,aa", true);
    assert.equal(v.r.ok, true);
    assert.deepEqual([v.meter.comparisons, v.meter.comparedOctets], [3, (claim.evaluation.length + claim.basis.length + claim.replay.length) / 2]);
  });
  test("probe: skip the Basis comparison", () => {
    const v = withdraw(levelClaim("replay", EMPTY_SUPPORT));
    assert.equal(v.r.ok, false);
    // The evaluation agrees (11,856 octets); the Basis lengths differ (7,480 against 7,339), so its comparison examines no octet and stops.
    assert.deepEqual([v.meter.comparisons, v.meter.comparedOctets], [2, 11856]);
  });
  test("probe: skip the Replay comparison", () => {
    const claim = seventeen("z,aa", true, 2, 2);
    const v = run17(claim, "z,aa", true);
    assert.equal(v.r.ok, true);
    assert.deepEqual([v.meter.comparisons, v.meter.items.equalities], [3, 2]);
  });
});

describe("probes: totals, meters, keys and the ordinary entry", () => {
  test("probe: reset joint totals inside a correction", () => {
    const joint = (candidates: number) => ({ sequence: { ...DEFAULT_SEQUENCE_LIMITS, joint: { ...JOINT, candidates } } });
    assert.equal(withdraw(ONE(), "replay", { limits: joint(99) }).r.ok, true);
    assert.throws(() => withdraw(ONE(), "replay", { limits: joint(98) }), ExecutionLimit);
  });
  test("probe: let a shadowed property redirect work", () => {
    class Shadow extends VerifyWork {
      override get listed() { return new ListedWork(); }
      override get retain() { return new RetainWork(); }
      override get question() { return new QuestionWork(); }
    }
    const meter = new Shadow();
    assert.equal(run17(seventeen("z,aa", true, 2, 2), "z,aa", true, { meter }).r.ok, true);
    const own = (name: "listed" | "retain" | "question") => Object.getOwnPropertyDescriptor(VerifyWork.prototype, name)!.get!.call(meter);
    const produce = own("retain").produce;
    assert.deepEqual([produce.root.bindings, produce.executions, produce.bases], [1, 1, 1]);
    assert.deepEqual([own("listed").passes, own("question").matches, own("retain").records], [1, 1, 1]);
  });
  test("probe: accept a forged transition key", () => {
    assert.throws(() => verifyMeter(Symbol("calls"), new VerifyWork()), TypeError);
  });
  test("probe: allow the ordinary 4.17 entry to retain Answer", () => {
    const o = rInputs(rColumn("L"));
    assert.throws(() => runReplay(o.selection(), o.args() as never, o.answers, [], "answer" as never, false, null, o.table([]) as never,
      (o.assignments ?? []) as never, [], () => true, emptyContext(), new RetainWork()), { name: "TypeError", message: "a Replay is retained for a \"replay\" request only" });
  });
});
