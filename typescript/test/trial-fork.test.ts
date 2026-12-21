// Slice 4.23 (docs/alg2/4-23-fork-two.md): the fork consumer of typescript/trials/handoff against
// the vectors, evidence items 2–6. Every expectation is written from the vectors before any run
// (see ./trial-fork-fixture.ts for the derivations). Reduced files are made by the hand encoder of
// ./trial-handoff-fixture.ts and accepted only at their published lengths and digests.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { projectBasis } from "../src/basis.ts";
import { callInstruction, callParent, decodeInvocation, identityArgument, identityArguments, invocationPin } from "../src/invocation.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationContext, evaluationRequest, evaluationRequests } from "../src/replay.ts";
import { decodeResult, projectResult, resultBytes, resultFields, resultForm, resultLabels, type PortableResult } from "../src/result.ts";
import { decodeSupport, supportOutcome } from "../src/support.ts";
import { encodeValue, encodeValuePair } from "../src/value.ts";
import { decodeRequest } from "../src/request.ts";
import { T, TWO, type TwoChoices } from "../trials/handoff/choices.ts";
import { admit, argsOf, checkRoster, CheckWork, decider, Lookups, selectOne } from "../trials/handoff/check.ts";
import { checkReport, CompareWork, compareRules, expectedOf, Results, sideOf } from "../trials/handoff/compare.ts";
import { Answers } from "../trials/handoff/fresh.ts";
import { firstDifference, programDifferences } from "../trials/handoff/fork.ts";
import { selectTwo, twoContext, TwoWork, verifyItems } from "../trials/handoff/two.ts";
import { clean, hex, sha, unhex } from "./hand.ts";
import { oneChild } from "./invocation-fixture.ts";
import { CONTEXT, MEMBERS, permitted, PIN_ROWS, pinsOf, PUBLISHED, REFS, varied, vector, WITHDRAWAL, without } from "./trial-handoff-fixture.ts";
import { ARCHIVE_RECEIPT, FORK, fork, GRANTED, ONE_PROGRAM, START, TWO_PROGRAM } from "./trial-fork-fixture.ts";

const sized = (b: Uint8Array): [number, string] => [b.length, sha(b)];
const concat = (parts: readonly Uint8Array[]): Uint8Array => new Uint8Array(Buffer.concat(parts));
const FULL = fork();
const ONE = FULL.one;
const OX = ONE.explanation!;
const TWO_RUN = FULL.two.kind === "success" ? FULL.two : assert.fail("Two completes on the full file");
const TX = TWO_RUN.explanation;

/** One's actual Candidates from its verified Basis. */
const ONE_RESULT = projectBasis(ONE.items!.basis, "candidates");

describe("evidence 2: Two's new items and the two programs", () => {
  test("One verifies; Two completes; root, Basis, evaluation, Replay and context at the shared cases", () => {
    assert.deepEqual([FULL.status, ONE.status, FULL.two.kind], [0, 0, "success"]);
    const b = TWO_RUN.items.bytes;
    assert.deepEqual(sized(b.root), FORK.twoRoot);
    assert.deepEqual(sized(b.basis), FORK.twoBasis);
    assert.deepEqual(sized(b.evaluation), FORK.twoEvaluation);
    assert.deepEqual(sized(b.replay), FORK.twoReplay);
    assert.equal(hex(TWO_RUN.replay), FORK.twoReplay[1]);
    assert.deepEqual(sized(encodeValuePair(evaluationContext(TWO_RUN.items.items.evaluation)).bytes), FORK.twoContext);
    assert.deepEqual(sized(TWO.terms), FORK.twoTerms);
    // The actual pin of each side comes from its own root.
    assert.deepEqual([hex(TWO_RUN.actualPin), hex(invocationPin(ONE.items!.invocation))], [FORK.two[1], hex(T.onePin)]);
  });

  test("both result projections of each rule", () => {
    assert.deepEqual(sized(resultBytes(TWO_RUN.candidates)), FORK.twoCandidates);
    assert.deepEqual(sized(resultBytes(projectResult(TWO_RUN.candidates))), FORK.twoAnswer);
    assert.deepEqual(sized(resultBytes(ONE_RESULT)), FORK.oneCandidates);
    assert.deepEqual(sized(resultBytes(projectResult(ONE_RESULT))), FORK.oneAnswer);
  });

  test("the whole programs differ in exactly one octet, 3633: 01 in One, 02 in Two", () => {
    assert.deepEqual(sized(TWO_PROGRAM), FORK.two);
    assert.deepEqual(programDifferences(ONE_PROGRAM, TWO_PROGRAM), [[3633, 0x01, 0x02]]);
    // The verified closures carry exactly these bytes.
    assert.deepEqual([hex(OX.program), hex(TX.program)], [hex(ONE_PROGRAM), hex(TWO_PROGRAM)]);
    assert.deepEqual(programDifferences(OX.program, TX.program), [[3633, 1, 2]]);
  });

  test("the two children: the same instruction and arguments, different parent commitments", () => {
    // The hand encoder of invocations §6 builds each child from the actual root digest of its run.
    const oneRoot = sha(MEMBERS[53]!);
    const twoRoot = sha(TWO_RUN.items.bytes.root);
    assert.deepEqual([oneRoot, twoRoot], [PUBLISHED.invocation[1], FORK.twoRoot[1]]);
    const children = [oneChild(oneRoot), oneChild(twoRoot)].map((h) => unhex(clean(h)));
    assert.deepEqual(sized(children[0]!), FORK.oneChild);
    assert.deepEqual(sized(children[1]!), FORK.twoChild);
    const [a, b] = children.map((x) => decodeInvocation("call", x));
    assert.ok(a!.ok && b!.ok);
    assert.equal(callInstruction(a!.identity), callInstruction(b!.identity));
    assert.equal(identityArguments(a!.identity), identityArguments(b!.identity));
    for (let i = 0; i < identityArguments(a!.identity); i += 1) {
      assert.equal(hex(encodeValue(identityArgument(a!.identity, i)).bytes), hex(encodeValue(identityArgument(b!.identity, i)).bytes));
    }
    assert.notEqual(hex(callParent(a!.identity)), hex(callParent(b!.identity)));
    // Both rules import the same policy: the child program is the same.
    assert.deepEqual([hex(T.importPin), hex(TWO.importPin)], [sha(MEMBERS[1]!), sha(MEMBERS[1]!)]);
  });

  test("Two's Replay verifies from its four encoded items and the original file's members, only under Two's choices", () => {
    const work = new CheckWork();
    const a = admit([WITHDRAWAL], CONTEXT, T, work);
    assert.ok(a.ok);
    const roster = checkRoster(T, CONTEXT.roster, CONTEXT.rosterProof);
    assert.ok(roster.ok);
    const sel = selectTwo(GRANTED, a.admitted.index, TWO_PROGRAM, new TwoWork());
    assert.ok(sel.ok);
    const two = { selection: sel.selection, args: argsOf(T, roster.g), decide: decider(GRANTED.decisions, GRANTED.grant, GRANTED.disclose), context: twoContext(GRANTED, CONTEXT) };
    const items = TWO_RUN.items.items;
    const replay = unhex(FORK.twoReplay[1]);
    assert.equal(verifyItems(a.admitted, T, replay, items, two), true);
    // The four-field context of One defeats it.
    assert.equal(verifyItems(a.admitted, T, replay, items, { ...two, context: ONE.premises!.context }), false);
    // Under One's choices Two's items fail, and One's items fail under Two's choices.
    const oneSel = selectOne(T, a.admitted.index, ONE.premises!, new Lookups());
    assert.ok(oneSel.ok);
    const one = { selection: oneSel.selection, args: argsOf(T, ONE.premises!.g), decide: decider(T.decisions, T.permissions.repeat, T.permissions.disclose), context: ONE.premises!.context };
    assert.equal(verifyItems(a.admitted, T, replay, items, one), false);
    assert.equal(verifyItems(a.admitted, T, T.replay, ONE.items!, one), true);
    assert.equal(verifyItems(a.admitted, T, T.replay, ONE.items!, two), false);
    // No new file: the admitted file is still the 54-member export.
    assert.deepEqual([a.admitted.intake.deliveries.length, a.admitted.intake.deliveries[0]!.members], [1, 54]);
  });
});

describe("evidence 3: uses, entries and the instruction results", () => {
  test("22 uses in order over all 21 entries; table position 7 serves uses 6 and 16; eight empty answers", () => {
    const order = [18, 20, 19, 6, 13, 14, 7, 8, 15, 16, 10, 2, 9, 1, 17, 5, 7, 0, 11, 3, 12, 4];
    assert.deepEqual(TX.uses.map((u) => u.entry), order);
    assert.deepEqual(OX.uses.map((u) => u.entry), order);
    assert.deepEqual([TX.uses[6]!.entry, TX.uses[16]!.entry], [7, 7]);
    assert.equal(new Set(order).size, 21);
    assert.deepEqual(TX.entries.filter((e) => e.empty).map((e) => e.position), [0, 1, 2, 3, 4, 5, 11, 12]);
    assert.equal(TX.entries.filter((e) => e.empty).length, 8);
  });

  test("the questions, responses, coverage, authorities and proof bytes are One's exactly", () => {
    const a = ONE.items!.evaluation;
    const b = TWO_RUN.items.items.evaluation;
    assert.equal(evaluationRequests(b), 21);
    for (let p = 0; p < 21; p += 1) {
      const x = evaluationRequest(a, p);
      const y = evaluationRequest(b, p);
      assert.deepEqual([y.name, y.index, hex(encodeValue(y.key as never).bytes)], [x.name, x.index, hex(encodeValue(x.key as never).bytes)], `entry ${p}`);
      assert.deepEqual(y.authorities.map((z) => [hex(z.issuer), hex(z.observer), hex(z.observation)]), x.authorities.map((z) => [hex(z.issuer), hex(z.observer), hex(z.observation)]));
    }
    assert.equal(evaluationAuthentications(b), 42);
    for (let i = 0; i < 42; i += 1) assert.equal(hex(evaluationAuthentication(b, i).proof), hex(evaluationAuthentication(a, i).proof));
    assert.deepEqual(TX.entries.map((e) => [hex(e.q), hex(e.response)]), OX.entries.map((e) => [hex(e.q), hex(e.response)]));
  });

  test("replay §11 columns and §16 positions recovered for Two", () => {
    const at = (l: { readonly at: readonly { readonly position: number }[] }) => l.at[0]!.position;
    assert.deepEqual(sized(concat(TX.entries.map((e) => e.q))), [2_103, "4b947c7d84b3b1dd7615b5117062402cd91ae9df0c4c01fdc225b36799f0fca2"]);
    assert.deepEqual(sized(concat(TX.entries.map((e) => MEMBERS[at(e.observation)]!))), [6_072, "e374a0b0d87ec5ac628c60e615ca810b55a072bdfb595eeabe34fa1601b1dd5e"]);
    assert.deepEqual(sized(concat(TX.entries.flatMap((e) => e.receipts.map((r) => MEMBERS[at(r.body)]!)))), [5_253, "a7b178baf7f374f21f87d4f792d4531ded2b866b896c16e1f7f8b1fea63ab0d8"]);
    assert.deepEqual(sized(concat(TX.entries.map((e) => e.response))), [5_032, "2b9588b4738e9fb6410f09c635c6eead1f0f59e445d742953c6cf5b07d15b610"]);
    const positions = TX.entries.flatMap((e) => [at(e.observation), e.observationProofs[0]!, at(e.receipts[0]!.body), e.receipts[0]!.proofs[0]!]);
    assert.deepEqual(sized(Uint8Array.from(positions)), [84, "76489d78c275fe53d790c22a491751756fa1e101e099a1ae24f507ef6d6f1d83"]);
    assert.deepEqual(positions.slice(16, 20), [21, 14, 44, 40]);
  });

  test("a and b through instruction 24 on both paths; count 1 on both; Two keeps a before the threshold", () => {
    for (const x of [OX, TX]) {
      const view = x.mappings.map((m) => [hex(m.ref), m.standing]).sort();
      assert.deepEqual(view, [[REFS.a, true], [REFS.b, false]].sort());
      assert.deepEqual([hex(x.withdrawal.source), hex(x.withdrawal.target), x.withdrawal.effective], [REFS.n, REFS.b, true]);
      assert.equal(x.count, "1");
      assert.equal(x.over, true);
    }
    // At 25 both keep exactly a; only One keeps it past the threshold.
    assert.deepEqual([OX.results[25]!.rows, TX.results[25]!.rows], [[1], [1]]);
    assert.deepEqual([OX.mappings.find((m) => hex(m.ref) === REFS.a)!.kept, TX.mappings.find((m) => hex(m.ref) === REFS.a)!.kept], [true, false]);
    assert.deepEqual([OX.enough, TX.enough], [true, false]);
  });

  test("results 0–27 are equal, empty relations included; 28–31 differ, one row against zero", () => {
    assert.equal(OX.results.length, 32);
    assert.equal(TX.results.length, 32);
    for (let i = 0; i < 28; i += 1) {
      assert.deepEqual(TX.results[i]!.values.map(hex), OX.results[i]!.values.map(hex), `instruction ${i}`);
      assert.equal(TX.results[i]!.executed, true);
    }
    assert.equal(firstDifference(OX.results, TX.results), 28);
    assert.deepEqual([28, 29, 30, 31].map((i) => [OX.results[i]!.rows, TX.results[i]!.rows]), [[[1], [0]], [[1], [0]], [[1], [0]], [[1], [0]]]);
    // Empty relations still carry their types: the zero-row results at 28–31 are encoded relations.
    assert.ok([28, 29, 30, 31].every((i) => TX.results[i]!.values.length === 1 && TX.results[i]!.values[0]!.length > 1));
  });

  test("Two's empty success is neither a false verdict nor a refusal", () => {
    const r: PortableResult = TWO_RUN.candidates;
    assert.equal(resultForm(r), "candidates");
    assert.deepEqual([resultLabels(r, "answer"), resultLabels(r, "candidates")], [["verdicts"], ["support"]]);
    assert.deepEqual([resultFields(r, "answer"), resultFields(r, "candidates")], [1, 1]);
    assert.deepEqual([TX.verdicts.length, TX.support.length], [0, 0]);
    // One emits (x, true); Two emits no row at all, so no verdict false exists either.
    assert.deepEqual(OX.verdicts.map((v) => v.verdict), [true]);
  });
});

describe("evidence 4: the comparisons of handoff §7", () => {
  const t = GRANTED;
  const one = (pin: Uint8Array | null = invocationPin(ONE.items!.invocation), result: PortableResult = ONE_RESULT) => sideOf(t, t.expect.one, pin, result);
  const two = (pin: Uint8Array | null = TWO_RUN.actualPin, result: PortableResult = TWO_RUN.candidates) => sideOf(t, t.expect.two, pin, result);
  const results = () => new Results().add(ONE_RESULT).add(TWO_RUN.candidates);
  const pinned = (x: readonly [number, string]) => ({ octets: x[0], digest: unhex(x[1]) });
  const answerOf = (rule: typeof t.expect.one, x: readonly [number, string]) => ({ ...expectedOf(t, rule), observation: { level: "answer" as const, digest: unhex(x[1]) } });

  test("row 1, One → Two: only removedVerdicts; verified and equal to T's expected report", () => {
    const k = FULL.comparison!;
    assert.deepEqual([k.outcome, k.verification, k.expected, k.checked], ["changes", "verified", true, true]);
    assert.deepEqual(sized(k.bytes), FORK.oneToTwo);
    assert.deepEqual(k.changes.map((c) => [c.name, c.rows.length]), [
      ["addedVerdicts", 0], ["removedVerdicts", 1], ["addedSupport", 0], ["removedSupport", 0], ["unmatchedBefore", 0], ["unmatchedAfter", 0],
    ]);
  });

  test("row 2, the entire sides exchanged: only addedVerdicts", () => {
    const k = compareRules(two(), one(), expectedOf(t, t.expect.two), expectedOf(t, t.expect.one), results(), pinned(FORK.twoToOne), new CompareWork());
    assert.deepEqual([k.outcome, k.verification, k.checked], ["changes", "verified", true]);
    assert.deepEqual(k.changes.map((c) => c.rows.length), [1, 0, 0, 0, 0, 0]);
    // Checking the reversed report under the original direction fails.
    const swapped = checkReport(k.report, expectedOf(t, t.expect.one), expectedOf(t, t.expect.two), results(), pinned(FORK.oneToTwo), new CompareWork());
    assert.equal(swapped.verification, "failed");
  });

  test("rows 3 and 4: Answer projections give insufficient-observation", () => {
    const oneA = projectResult(ONE_RESULT);
    const twoA = projectResult(TWO_RUN.candidates);
    const r = new Results().add(oneA).add(twoA);
    const k = compareRules(one(undefined, oneA), two(undefined, twoA), answerOf(t.expect.one, FORK.oneAnswer), answerOf(t.expect.two, FORK.twoAnswer), r, pinned(FORK.answers), new CompareWork());
    assert.deepEqual([k.outcome, k.verification, k.checked, k.changes], ["insufficient-observation", "verified", true, []]);
    const start = decodeStart();
    const startA = projectResult(start);
    const k4 = compareRules(sideOf(t, t.expect.one, t.expect.one.pin, startA), one(undefined, oneA), answerOf(t.expect.one, [0, sha(resultBytes(startA))]),
      answerOf(t.expect.one, FORK.oneAnswer), new Results().add(startA).add(oneA), pinned(FORK.startAnswers), new CompareWork());
    assert.deepEqual([k4.outcome, k4.verification, k4.checked], ["insufficient-observation", "verified", true]);
  });

  test("row 5: One from a check of the full file, Two's refusal from a separate run on the reduced evidence; two intakes", () => {
    const reduced = without(21);
    assert.deepEqual(sized(reduced), [41_542, "16f1de7eba750a85f214a4ccfb139abe292c6cce58b7ec644dd4b1ca81f93c6e"]);
    const left = fork([WITHDRAWAL]);
    const right = fork([reduced]);
    assert.deepEqual([left.work.intake.deliveries, left.work.intake.membersInspected, right.work.intake.deliveries, right.work.intake.membersInspected], [1, 54, 1, 53]);
    assert.equal(left.one.status, 0);
    assert.ok(right.two.kind === "refused" && right.two.result !== null);
    const refusal = right.two.result;
    assert.deepEqual(sized(resultBytes(refusal)), FORK.refusal);
    const work = new CompareWork();
    assert.ok(left.one.items);
    const before = projectBasis(left.one.items.basis, "candidates");
    const k = compareRules(one(invocationPin(left.one.items.invocation), before), two(unhex(sha(TWO_PROGRAM)), refusal),
      expectedOf(t, t.expect.one), { ...expectedOf(t, t.expect.two), observation: refusal }, new Results().add(before), pinned(FORK.gap), work);
    assert.deepEqual([k.outcome, k.verification, k.checked, k.changes], ["status", "verified", true, []]);
    // Status inspects no successful row: zero row and pair comparisons in the calculation.
    assert.deepEqual([work.support.rows, work.support.pairComparisons, work.support.witnessComparisons], [0, 0, 0]);
    // The gap command, by contrast, takes one intake and prints no comparison.
    assert.equal(right.comparison, null);
  });

  test("the false report: removedVerdicts cleared, all six empty; it decodes and fails recomputation", () => {
    const h = hex(FULL.comparison!.bytes);
    // The removed relation's one row (108 octets) then four empty arrays end the item.
    const falseHex = `${h.slice(0, h.length - (108 + 4) * 2)}80${"80".repeat(4)}`;
    assert.equal(h.slice(h.length - 8), "80808080");
    assert.deepEqual(sized(unhex(falseHex)), FORK.falseReport);
    const d = decodeSupport(unhex(falseHex), unhex(FORK.falseReport[1]));
    assert.ok(d.ok);
    assert.equal(supportOutcome(d.report), "changes");
    const k = checkReport(d.report, expectedOf(t, t.expect.one), expectedOf(t, t.expect.two), results(), pinned(FORK.falseReport), new CompareWork());
    assert.deepEqual([k.verification, k.checked], ["failed", false]);
    assert.ok(k.changes.every((c) => c.rows.length === 0));
  });

  test("each actual pin comes from its own root, never from T's expected pin", () => {
    // T's expectation names another pin for Two than the one Two's root carries.
    const wrong = { ...GRANTED, expect: { ...GRANTED.expect, two: { ...GRANTED.expect.two, pin: T.onePin } } };
    const r = fork([WITHDRAWAL], { t: wrong });
    assert.equal(r.status, 1);
    assert.ok(r.two.kind === "success");
    assert.equal(hex(r.two.actualPin), FORK.two[1]);
    assert.deepEqual([r.comparison?.outcome, r.comparison?.checked], ["incompatible-comparison", false]);
  });

  test("an absent actual pin and a conflicting unit", () => {
    const work = new CompareWork();
    const absent = compareRules(one(), two(null), expectedOf(t, t.expect.one), expectedOf(t, t.expect.two), results(), pinned(FORK.oneToTwo), work);
    assert.deepEqual([absent.outcome, absent.verification, absent.checked], ["insufficient-observation", "failed", false]);
    const unit = compareRules(one(), { ...two(), unit: "person" }, expectedOf(t, t.expect.one), expectedOf(t, t.expect.two), results(), pinned(FORK.oneToTwo), work);
    assert.deepEqual([unit.outcome, unit.verification, unit.checked], ["incompatible-comparison", "failed", false]);
    // A wrong expectation alone fails before any lookup.
    const before = work.lookups;
    checkReport(FULL.comparison!.report, { ...expectedOf(t, t.expect.one), unit: "person" }, expectedOf(t, t.expect.two), results(), pinned(FORK.oneToTwo), work);
    assert.equal(work.lookups, before);
  });

  test("handoff §3 from the separately supplied Start and the actual new sides; the committed reports with and without Start", () => {
    const withStart = fork([WITHDRAWAL], { start: START });
    assert.equal(withStart.status, 0);
    assert.ok(withStart.start !== null && typeof withStart.start !== "string");
    const s = withStart.start;
    assert.deepEqual([sized(s.one.bytes), s.one.checked, sized(s.two.bytes), s.two.checked], [FORK.loss, true, FORK.stop, true]);
    assert.deepEqual(s.one.changes.map((c) => c.rows.length), [0, 0, 0, 1, 0, 0]);
    assert.deepEqual(s.two.changes.map((c) => c.rows.length), [0, 1, 0, 0, 0, 0]);
    assert.deepEqual(s.one.changes[3]!.rows.map((row) => hex(((row as unknown as readonly (readonly [string, { address: Uint8Array }])[]).find(([n]) => n === "witness")![1]).address)), [REFS.b]);
    // The committed loss and stop reports, decoded and checked as received.
    const start = decodeStart();
    const startExpect = (rule: typeof t.expect.one) => expectedOf(t, rule, pinned(FORK.start));
    for (const [file, rule, after, digest] of [["loss.cbor", t.expect.one, ONE_RESULT, FORK.loss], ["stop.cbor", t.expect.two, TWO_RUN.candidates, FORK.stop]] as const) {
      const d = decodeSupport(vector(`handoff/${file}`), unhex(digest[1]));
      assert.ok(d.ok, file);
      const full = new Results().add(start).add(after);
      assert.equal(checkReport(d.report, startExpect(rule), expectedOf(t, rule), full, pinned(digest), new CompareWork()).verification, "verified", file);
      // Without Start a required success is missing.
      const missing = checkReport(d.report, startExpect(rule), expectedOf(t, rule), new Results().add(after), pinned(digest), new CompareWork());
      assert.deepEqual([missing.verification, missing.expected, missing.checked], ["unverified", true, false], file);
    }
    // Substituting one report for the other fails, even with every result available.
    const stop = decodeSupport(vector("handoff/stop.cbor"));
    assert.ok(stop.ok);
    const all = new Results().add(start).add(ONE_RESULT).add(TWO_RUN.candidates);
    assert.equal(checkReport(stop.report, startExpect(t.expect.one), expectedOf(t, t.expect.one), all, pinned(FORK.loss), new CompareWork()).verification, "failed");
    // Row 1 checked as the stop report: the same change and length, different sides.
    assert.equal(checkReport(FULL.comparison!.report, startExpect(t.expect.two), expectedOf(t, t.expect.two), all, pinned(FORK.stop), new CompareWork()).verification, "failed");
  });

  test("without Start the fork prints no Start comparison and still checks row 1", () => {
    assert.equal(FULL.start, null);
    assert.deepEqual([FULL.work.compare.reports, FULL.work.compare.verifications, FULL.work.compare.lookups], [1, 1, 2]);
  });
});

describe("evidence 5: independent choices, grants and evidence", () => {
  const two = (r: ReturnType<typeof fork>) => r.two;
  const failing = (r: ReturnType<typeof fork>) => assert.equal(r.status, 1);

  test("without a Two grant its run is never entered", () => {
    const r = fork([WITHDRAWAL], { t: TWO });
    assert.deepEqual([r.status, two(r).kind, r.comparison], [1, "not-authorized", null]);
    const w = r.work.two;
    assert.deepEqual([w.lookups.digests, w.route.programs, w.route.pins, w.route.coverage, w.answersIndexed, w.proofsIndexed], [0, 0, 0, 0, 0, 0]);
    assert.equal(r.one.status, 0);
  });

  test("denying repetition of One alone still exercises Two", () => {
    const r = fork([WITHDRAWAL], { c: permitted({ repeat: false }) });
    failing(r);
    assert.deepEqual([r.one.ended?.stage, two(r).kind, r.comparison], ["verification", "success", null]);
  });

  test("each disclosure decision applies only to its own rule", () => {
    const noOne = fork([WITHDRAWAL], { c: permitted({ disclose: false }) });
    assert.deepEqual([noOne.status, noOne.one.status, noOne.two.kind, noOne.comparison], [1, 1, "success", null]);
    const noTwo = fork([WITHDRAWAL], { t: { ...GRANTED, disclose: false } });
    assert.deepEqual([noTwo.status, noTwo.one.status, noTwo.work.two.route.answers], [1, 0, 0]);
    assert.ok(noTwo.two.kind === "refused");
    assert.deepEqual([noTwo.two.reason, noTwo.two.site], ["invalid-binding", []]);
  });

  test("a different mapper is rejected on both paths, with repetition denied or evidence missing", () => {
    for (const file of [WITHDRAWAL, without(21)]) {
      for (const repeat of [true, false]) {
        const r = fork([file], { c: { ...permitted({ repeat }), mapper: T.coverageIssuer } });
        failing(r);
        assert.deepEqual([r.one.ended?.stage, two(r).kind, two(r).kind === "not-started" ? (two(r) as { stage: string }).stage : null], ["mapper", "not-started", "mapper"]);
        assert.equal(r.work.two.route.programs, 0);
      }
    }
  });

  test("only the publisher changed: One's premise fails and Two still succeeds", () => {
    const r = fork([WITHDRAWAL], { c: varied({ publisher: T.coverageIssuer }) });
    failing(r);
    assert.deepEqual([r.one.ended?.stage, two(r).kind], ["publication", "success"]);
    assert.ok(two(r).kind === "success" && hex((two(r) as { replay: Uint8Array }).replay) === FORK.twoReplay[1]);
  });

  test("only the observer changed: neither reaches success", () => {
    const r = fork([WITHDRAWAL], { c: varied({ observer: T.coverageIssuer }) });
    failing(r);
    assert.deepEqual([r.one.status, r.one.ended?.stage], [1, "verification"]);
    assert.ok(r.two.kind === "refused");
    // The observer mismatch is visible on the first request in the imported policy.
    assert.deepEqual([r.two.phase, r.two.reason, r.two.site, r.two.absent],
      ["run", "incomplete", [["instructions", 1], ["instructions", 0]], []]);
  });

  test("only the roster issuer changed: neither reaches success", () => {
    const r = fork([WITHDRAWAL], { c: varied({ rosterIssuer: T.coverageIssuer }) });
    failing(r);
    assert.deepEqual([r.one.ended?.stage, two(r).kind, (two(r) as { stage?: string }).stage], ["roster", "not-started", "roster"]);
  });

  test("a changed roster proof is rejected at the premise check before either execution, with no site", () => {
    const proof = new Uint8Array(CONTEXT.rosterProof);
    proof[proof.length - 1]! ^= 1;
    const r = fork([WITHDRAWAL], { context: { ...CONTEXT, rosterProof: proof } });
    failing(r);
    assert.deepEqual([r.one.ended?.stage, r.one.verifyWork, two(r).kind, (two(r) as { stage?: string }).stage], ["roster", null, "not-started", "roster"]);
    assert.equal("site" in two(r), false);
    assert.equal(r.work.two.route.programs, 0);
  });

  test("invocations §11: One's publication body withheld; Two still succeeds", () => {
    // The publication is member 5 (handoff §6: "leave its publication at 5").
    assert.equal(sha(MEMBERS[5]!), hex(T.publication));
    const r = fork([without(5)]);
    failing(r);
    assert.deepEqual([r.one.ended?.stage, two(r).kind], ["publication", "success"]);
  });

  test("invocations §11: the imported policy omitted; One unverified, Two refuses invalid-program at imports[0]", () => {
    const r = fork([without(1)]);
    failing(r);
    assert.equal(r.one.status, 1);
    const x = two(r);
    assert.ok(x.kind === "refused");
    assert.deepEqual([x.phase, x.reason, x.site, x.result], ["selection", "invalid-program", [["imports", 0]], null]);
  });

  test("Two's grant kept, its decide authorizing only One's execution decision: invalid-binding at the root", () => {
    const oneExecution = T.decisions[0]!;
    assert.match(oneExecution, /"publications":\[\{"path":\[\],"ref":"ff3e561d/);
    const t: TwoChoices = { ...GRANTED, decisions: [oneExecution, ...GRANTED.decisions.slice(1)] };
    const r = fork([WITHDRAWAL], { t });
    failing(r);
    const x = two(r);
    assert.ok(x.kind === "refused");
    assert.deepEqual([x.phase, x.reason, x.site], ["run", "invalid-binding", []]);
    // One verified and Two has a portable outcome, so a comparison exists: status, not T's expected report.
    assert.deepEqual([r.one.status, r.comparison?.outcome, r.comparison?.checked], [0, "status", false]);
  });

  test("the archive pin at entry 4 changed to M's at 12: incomplete at instructions[24], the gap's 66 octets", () => {
    const swapped = PIN_ROWS.map((row, i) => (i === 4 ? [row[0], row[1], PIN_ROWS[12]![2]] as [string, string, string] : row));
    const r = fork([WITHDRAWAL], { context: { ...CONTEXT, pins: pinsOf(swapped) } });
    failing(r);
    const x = two(r);
    assert.ok(x.kind === "refused" && x.result !== null);
    assert.deepEqual([x.reason, x.site, sized(resultBytes(x.result))], ["incomplete", [["instructions", 24]], [...FORK.refusal]]);
    // The evidence was complete: no body was missing. The refusal came from the actual coverage of A.
    assert.deepEqual([x.absent, r.work.two.route.missing], [[], 0]);
    // Distinct from a completed empty response: entry 4 itself is an empty Set in the complete run.
    assert.equal(TX.entries[4]!.empty, true);
  });

  test("a successful control: T's pin table rows reversed; Two reproduces the same Replay", () => {
    const r = fork([WITHDRAWAL], { context: { ...CONTEXT, pins: pinsOf([...PIN_ROWS].reverse()) } });
    assert.equal(r.status, 0);
    assert.ok(r.two.kind === "success");
    assert.equal(hex(r.two.replay), FORK.twoReplay[1]);
  });

  test("Two's program must be T's exact choice: a changed or truncated program never runs", () => {
    const changed = new Uint8Array(TWO_PROGRAM);
    changed[3633] = 0x03;
    for (const p of [changed, TWO_PROGRAM.subarray(0, 4310), ONE_PROGRAM]) {
      const r = fork([WITHDRAWAL], { two: p });
      failing(r);
      assert.deepEqual([two(r).kind, (two(r) as { stage?: string }).stage, r.work.two.route.programs], ["not-started", "program", 0]);
    }
  });
});

describe("evidence 6: the work of the routes", () => {
  test("the complete run: 21 pin and 21 answer questions, 42 coverage lookups, 15 row pairs, 2 program lookups", () => {
    const w = FULL.work.two;
    assert.deepEqual([w.route.pins, w.route.answers, w.route.coverage, w.route.rows, w.route.programs, w.route.missing, w.route.unanswered], [21, 21, 42, 15, 2, 0, 0]);
    assert.deepEqual([w.answersIndexed, w.proofsIndexed, w.route.answerKeys], [21, 42, 21]);
    // 4 offered items + the policy + 42 coverage + 15 row pairs; questions 21 pins + 21 answers.
    assert.deepEqual({ ...w.lookups }, { digests: 62, candidates: 62, questions: 42 });
    // One's check is 4.22's, unchanged.
    assert.deepEqual({ ...FULL.work.intake.check }, { digests: 64, candidates: 64, questions: 21 });
    assert.equal(new Set(w.route.reads).size, 42);
  });

  test("the gap: all 42 questions; 41 coverage lookups, the last the missing observation; its receipt never requested", () => {
    const r = fork([without(21)]);
    const w = r.work.two;
    assert.deepEqual([w.route.pins, w.route.answers, w.route.coverage, w.route.missing], [21, 21, 41, 1]);
    assert.equal(w.route.reads.at(-1), REFS.archiveObservation);
    assert.ok(!w.route.reads.some((x) => x.startsWith(ARCHIVE_RECEIPT)));
    assert.ok(FULL.work.two.route.reads.some((x) => x.startsWith(ARCHIVE_RECEIPT)), "the complete run does request it");
    assert.equal(r.work.intake.deliveries, 1);
  });

  test("the fresh answer table: one q at two column names keeps distinct rows; a second q for one name", () => {
    const [, qa] = PIN_ROWS[4]!;
    const [, qb] = PIN_ROWS[12]!;
    const table = Answers.of([["left", unhex(qa), 4], ["right", unhex(qa), 12], ["left", unhex(qb), 7]]);
    assert.ok(table !== null);
    const a = decodeRequest(unhex(qa));
    const b = decodeRequest(unhex(qb));
    assert.ok(a.ok && b.ok);
    assert.deepEqual([table.at("left", a.request), table.at("right", a.request), table.at("left", b.request), table.at("right", b.request), table.at("other", a.request)],
      [4, 12, 7, undefined, undefined]);
    // Each lookup touches one key, whatever the table's size.
    assert.equal(table.touched, 5);
    // A repeated (name, q) has no winner.
    assert.equal(Answers.of([["left", unhex(qa), 4], ["left", unhex(qa), 5]]), null);
  });

  test("answer lookups read only the requested key even if a scan skips the counter", () => {
    const [, qa] = PIN_ROWS[4]!;
    const q = decodeRequest(unhex(qa));
    assert.ok(q.ok);
    // Wrap only maps created while constructing this table. After construction,
    // record actual gets and reject iteration, including keys(), spread and forEach.
    const reads: string[] = [];
    const Original = globalThis.Map;
    let table: Answers | null;
    let armed = false;
    try {
      globalThis.Map = new Proxy(Original, {
        construct(target, args) {
          const map = Reflect.construct(target, args) as Map<string, number>;
          return new Proxy(map, {
            get(m, prop) {
              if (armed) {
                if (prop !== "get") throw new Error(`unexpected answer table access ${String(prop)}`);
                return (key: string) => { reads.push(key); return m.get(key); };
              }
              return Reflect.get(m, prop, m).bind(m);
            },
          });
        },
      });
      table = Answers.of([["left", unhex(qa), 4], ["right", unhex(qa), 12]]);
    } finally {
      globalThis.Map = Original;
    }
    assert.ok(table);
    armed = true;
    assert.equal(table.at("missing", q.request), undefined);
    assert.equal(table.at("right", q.request), 12);
    assert.deepEqual(reads, [`missing\u0000${qa}`, `right\u0000${qa}`]);
  });

  test("an unrelated file alongside changes only intake and index work", () => {
    const filter = vector("files/filter.cbor");
    const r = fork([WITHDRAWAL, filter]);
    assert.equal(r.status, 0);
    assert.deepEqual([r.work.intake.deliveries, r.work.intake.membersInspected, r.work.intake.indexEntries], [2, 59, 59]);
    assert.deepEqual({ ...r.work.intake.check }, { ...FULL.work.intake.check });
    assert.deepEqual({ ...r.work.two.lookups }, { ...FULL.work.two.lookups });
    const route = (x: typeof r) => ({ ...x.work.two.route, reads: x.work.two.route.reads.join() });
    assert.deepEqual(route(r), route(FULL));
    assert.deepEqual([r.work.compare.lookups, r.work.compare.views], [FULL.work.compare.lookups, FULL.work.compare.views]);
  });

  test("after intake the deliveries are not read again by either path", () => {
    const d = new Uint8Array(WITHDRAWAL);
    const r = fork([d], { o: { afterIntake: () => { d.buffer.transfer(); } } });
    assert.equal(d.byteLength, 0);
    assert.equal(r.status, 0);
    assert.deepEqual({ ...r.work.two.lookups }, { ...FULL.work.two.lookups });
  });
});

/** Start Candidates, decoded at T's expected digest. */
function decodeStart(): PortableResult {
  const d = decodeResult(START, unhex(FORK.start[1]));
  assert.ok(d.ok);
  return d.result;
}
