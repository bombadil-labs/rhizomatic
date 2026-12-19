// Slice 3.48 (docs/alg2/3-48-program-grants.md), evidence 1 and 2: vectors/alg2/replay.md §20 run
// as a pinned program through retention, calculation and offline verification. Every expected
// figure is derived before the witness runs: Permit's bytes by the hand encoder of
// ./grants-fixture.ts, groups, hits and decisions by its hand model, the evaluation from the
// committed withdrawal file (§20's correspondence table), the invocation by the hand root encoder,
// and the remaining items from §20's published lengths and digests. Every original route is closed
// or armed during inspection and verification.
//
// Why do grants 1 and 4 together fail to authorize n? Grant 1 names n → b but lists only J; grant 4
// lists K but targets a. The predicate needs one row to meet both conjuncts, so the group [0, 1]
// has no hit and the withdrawal is ignored. Which answer does an empty seed set still require?
// The read: fix demands headers whatever D holds, so both body answers at n stay in the Basis.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationContributors, calculationRead, calculationUse, calculationCorrection, calculationCorrections, calculationExists, calculationExistsRow, calculationPair } from "../src/calculation.ts";
import { correctionJudgment, inspectCorrection } from "../src/correct.ts";
import { judgmentExists, judgmentExistsRow, judgmentSiteKind, ruleExists, ruleOperand, encodeValuePair, type Value } from "../src/value.ts";
import { checkProgram, programInstruction, runCorrection, runExistsOperand, runInstruction, runOperand, runShared } from "../src/program.ts";
import { linkPosition } from "../src/produce.ts";
import { replayRecordEntry, replayRecordProof } from "../src/retain.ts";
import { sharedEntry } from "../src/shared.ts";
import { contributorsAt, inspectStrict, strictDemand, strictMisses } from "../src/strict.ts";
import { arrayItems } from "./retain-fixture.ts";
import { evaluationHex, fileMembers, handoffFile, WITHDRAW, authenticationsHex, revisionsHex } from "./replay-fixture.ts";
import { handRoot, retain, valueOf, EMPTY_RECORD } from "./retain-fixture.ts";
import { labOf, tableOf } from "./handoff-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { answersOf } from "./reproduce-fixture.ts";
import {
  a, ar, argHexes, b, bs, claimOfItems, grantsHex, GRANT_ROWS, hex, itemsOf, J, K, model, n, PARAM_NAMES, PERMIT, PERMIT_OCTETS, PERMIT_PIN,
  permitInputs, refsHex, sha, sized, tx, unhex, verifyOn, type Items6, type PermitRun,
} from "./grants-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Published figures (§20)

const PUBLISHED = {
  answer: [60, "d49ca0ad5d81ac3a5d4f8e89dff6cc8419fc37dc3f1a2c5f908659507cef37c6"],
  candidates: [437, "cfbeae8889c1c89e58892482b07b3364630befa017659d084d860d52c16b78c0"],
  invocation: [901, "49b3c80806646f6a7a52828e5a05e0c27491e4d64174569d44df0b76a87e0fad"],
  evaluation: [3158, "9c7126cec719ea8a4e20657219628a1a459bddd72f6e5c7d1c0d8b0ec5231704"],
  basis: [2719, "3353a7bafc070b43780c5bdee6504abf9fc4c730a3130f4ca5c0a5acedeaa820"],
  replay: [98, "fbb0b5ba91ec6af358fc1e2da3b0376f28242f0fa70d5b6f3d240653abb4a61b"],
} as const;
const VARIANTS = {
  without2: { basis: [2581, "97d841347a75539be81afae8e3b5dfc35b84e9fbcb19218f627f0033b0535532"], replay: "14ea6ee0b26e2d9ee5fdd6530837914b34e655af086eb5c9f8e52c539bf47043" },
  only14: { basis: [2004, "b13c88bb97f75aad8f5c993a1ff6e8dfc681133261230dba8d16528188fdf41b"], replay: "a0c80bd17024dee58782a5bd6917c7eea12f86c7f962c0c3c2b1a79e1e44a67f" },
  emptyD: { basis: [1672, "216a8c905ac5be1f55d8336eae57bc2fbe2b062317346099feae8c9617a37598"], replay: "8052b80181556e775b4f1b06e92590a8d7866a9088e52a9b49fdeb8c14a7649e" },
  emptyNoSeen: { basis: [1444, "b1607779a1abde4ef88e6989b802a2f2798fc5f198f2f047b31f8ab51fab1d70"] },
} as const;

// ---------------------------------------------------------------------------------------------
// Independent derivations

/**
 * The evaluation of the full case from the committed withdrawal file (member 51): §20's table maps
 * each answer to an original entry and its two proof positions. Requests and proofs keep their
 * original table and proof orders, so the subsets are already in 14 §2 and octet order. Revisions:
 * A at 01 and M at 02 (Withdraw), in UTF-8 name order. The context is the empty record.
 */
const FILE_EVALUATION = arrayItems(hex(fileMembers(handoffFile("withdrawal.cbor"))[WITHDRAW.evaluation.member]!.member));
const ENTRIES = [9, 1, 10, 2, 12, 4] as const;
const PROOFS = [[8, 39], [4, 33], [3, 29], [5, 32], [13, 22], [14, 40]] as const;
function fileEvaluation(invocation: string, entries: readonly number[] = ENTRIES, proofs: readonly (readonly number[])[] = PROOFS): string {
  const requests = arrayItems(FILE_EVALUATION[6]!);
  const auths = arrayItems(FILE_EVALUATION[7]!).map((x) => {
    // Each authentication is one Bstr: the 167 proof octets after the 58a7 head.
    assert.equal(x.slice(0, 4), "58a7");
    return x.slice(4);
  });
  const pickedRequests = [...entries].sort((x, y) => x - y).map((e) => requests[e]!);
  const pickedProofs = [...new Set(proofs.flat())].sort((x, y) => x - y).map((p) => auths[p]!);
  return ar(tx("rhizomatic.evaluation"), "02", tx("preview.1"), bs(sha(invocation)), revisionsHex([["A", "01"], ["M", "02"]]), EMPTY_RECORD,
    ar(...pickedRequests), authenticationsHex(pickedProofs));
}
/** The column metadata of M and A at Withdraw (handoff §4): ASCII names as sources, boundary 01, trust (T, 01). */
const COLUMNS = (["M", "A"] as const).map((name) => ({
  name, source: Buffer.from(name, "ascii"), boundary: Uint8Array.of(1), cutoffs: [], trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(1) },
}));
/** The invocation by the hand root encoder: all seven arguments, keep (output 0), decisions and seen (1, 2). */
const handInvocation = (o: PermitRun = {}, candidates: readonly number[] = [1, 2]) => handRoot({
  program: PERMIT, args: argHexes(o).map(valueOf), outputs: [0], candidates, at: null, columns: COLUMNS, slots: [[0, 1]],
});

let FULL: Items6 | undefined;
const full = (): Items6 => (FULL ??= itemsOf(retain(permitInputs())));

describe("§20: Permit and the full case", () => {
  test("Permit by hand: 857 octets at the published pin; it checks with operands D, roles, grants and headers.rows", () => {
    assert.deepEqual([unhex(PERMIT).length, sha(PERMIT)], [PERMIT_OCTETS, PERMIT_PIN]);
    const r = checkProgram(unhex(PERMIT));
    assert.ok(r.ok, refusal(r));
    const fix = programInstruction(r.plan, 1);
    // D and roles stay operands 0 and 1; one link per exists appearance follows in test then tree order.
    assert.deepEqual(fix.operands, [
      { kind: "parameter", parameter: 0 }, { kind: "parameter", parameter: 1 }, { kind: "parameter", parameter: 3 },
      { kind: "instruction", instruction: 0, label: "rows" },
    ]);
    // Value parameters read by the rule: wanted (4) in test 0's predicate, inspect (5) in test 1's. Never idle.
    assert.deepEqual(fix.parameters, [4, 5]);
    const rule = fix.correct!.rule;
    assert.deepEqual([ruleOperand(rule, 0, 0), ruleOperand(rule, 1, 0)], [0, 1]);
    // No declaration backs a program operand: the empty name and position -1; the key types are Ref.
    assert.deepEqual(ruleExists(rule, 0, 0), { relation: "", position: -1, key: { kind: "ref" } });
    assert.deepEqual(ruleExists(rule, 1, 0), { relation: "", position: -1, key: { kind: "ref" } });
  });

  test("the six items: the published lengths and digests; the evaluation from the file subset; the invocation by hand", () => {
    const x = full();
    for (const k of Object.keys(PUBLISHED) as (keyof typeof PUBLISHED)[]) assert.deepEqual(sized(x[k]), PUBLISHED[k], k);
    assert.equal(x.invocation, handInvocation());
    assert.equal(x.evaluation, fileEvaluation(x.invocation));
    // The Replay names the evaluation's and the Basis's digests.
    assert.equal(x.replay, ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(x.evaluation)), bs(sha(x.basis))));
    // Basis arguments 0 through 5; idle (6) is never demanded. The invocation carries all seven.
    const basisArgs = arrayItems(arrayItems(x.basis)[6]!).map((e) => arrayItems(e));
    assert.deepEqual(basisArgs.map(([o]) => o), ["00", "01", "02", "03", "04", "05"]);
    assert.deepEqual(basisArgs.map(([, p]) => p), argHexes().slice(0, 6));
  });

  test("groups, hits, decision and both sites traced to their operands and rows on the original run", () => {
    const m = model();
    // Hand model: n → b; grants group [1,2,3,4], hits [2,3]; headers group [0], hit [0]; one effective suppression.
    assert.deepEqual([m.group0, m.hits0, m.group1, m.hits1, m.disposition, m.survivors, m.visitN, m.requests],
      [[1, 2, 3, 4], [2, 3], [0], [0], "suppress", [], true, 6]);
    const p = retain(permitInputs());
    assert.ok(p.r.outcome.ok);
    const run = p.r.outcome.run;
    const c = runCorrection(run, 0, 1);
    assert.ok(c.executed);
    const fields = inspectCorrection(c.correction);
    // One decided pair; visits b, then n (queued by the suppression).
    assert.deepEqual([fields.pairs, fields.visits], [1, 2]);
    const j = correctionJudgment(c.correction, 0)!;
    assert.ok(j !== null);
    assert.equal(judgmentSiteKind(j, 0, 0), "exists");
    const grants = valueOf(grantsHex());
    const s0 = judgmentExists(j, 0, 0)!;
    assert.deepEqual([s0.relation, s0.position, hex(encodeValuePair(s0.key).bytes), s0.group, s0.hits],
      ["", -1, ar("06", bs(n)), m.group0, m.hits0]);
    assert.equal(hex(encodeValuePair(s0.rows).bytes), hex(encodeValuePair(grants).bytes));
    const s1 = judgmentExists(j, 1, 0)!;
    assert.deepEqual([s1.group, s1.hits, hex(encodeValuePair(s1.key).bytes)], [m.group1, m.hits1, ar("06", bs(n))]);
    // The site follows to its producing operand and Value in this instance.
    const o0 = runExistsOperand(run, 0, 1, 0, 0)!;
    assert.deepEqual([o0.operand, o0.link], [2, { kind: "parameter", parameter: 3 }]);
    assert.equal(o0.value, s0.rows);
    const o1 = runExistsOperand(run, 0, 1, 1, 0)!;
    assert.deepEqual([o1.operand, o1.link], [3, { kind: "instruction", instruction: 0, label: "rows" }]);
    const read = runInstruction(run, 0);
    assert.ok(read.executed && read.read !== null);
    assert.equal(o1.value, read.value);
    assert.equal(s1.rows, read.value);
    assert.equal(runOperand(run, 1, 3), read.value);
    // Every grant row and its F key, requested or not (row 0's key a was never looked up).
    for (let i = 0; i < 5; i += 1) {
      const row = judgmentExistsRow(j, 0, 0, i);
      assert.equal(hex(encodeValuePair(row.key).bytes), ar("06", bs(GRANT_ROWS[i]![0])));
    }
    assert.throws(() => judgmentExistsRow(j, 0, 0, 5), RangeError);
    // The header row: F = row.key.ref = n; its read row has one contributor, M's use (component 0).
    assert.equal(hex(encodeValuePair(judgmentExistsRow(j, 1, 0, 0).key).bytes), ar("06", bs(n)));
    assert.equal(inspectStrict(read.read!).rows, 1);
    // M is slot position 0: key 0, component 0 is demand 0; A's completed miss is demand 1.
    assert.deepEqual(contributorsAt(read.read!, 0), [{ demand: strictDemand(read.read!, 0, 0).demand, row: 0 }]);
    assert.deepEqual([strictDemand(read.read!, 0, 0).demand, strictMisses(read.read!)], [0, [1]]);
    // Entries 9 and 1 of Withdraw become 3 and 0 in Permit. The original observation
    // proofs 8 and 4 become 3 and 1, and receipt proofs 39 and 33 become 10 and 9.
    for (const [member, pos, observation, receipt] of [[0, 3, 3, 10], [1, 0, 1, 9]] as const) {
      const demand = strictDemand(read.read, 0, member).demand;
      const entry = sharedEntry(runShared(run), 0, "read", demand);
      assert.equal(linkPosition(p.r.links!, entry), pos);
      assert.equal(replayRecordEntry(p.r.record!, pos).entry, entry);
      assert.equal(replayRecordProof(p.r.record!, pos, 0, "observation", 0), observation);
      assert.equal(replayRecordProof(p.r.record!, pos, 0, "receipt", 0), receipt);
    }
    s0.group.length = 0;
    s0.hits[0] = 4;
    const again = judgmentExists(j, 0, 0)!;
    assert.deepEqual([again.group, again.hits], [m.group0, m.hits0]);
  });

  test("the calculation on the full Basis: the same groups, hits and operand links; routes closed", () => {
    const x = full();
    const graph = graphOf(PERMIT, []);
    const calc = calculated(x.basis, graph);
    assert.equal(calculationCorrections(calc), 1);
    const k = calculationCorrection(calc, 0);
    assert.equal(k.pairs, 1);
    assert.deepEqual(k.operands.slice(2), [{ kind: "parameter", parameter: 3 }, { kind: "instruction", instruction: 0, label: "rows", port: 0 }]);
    const p = calculationPair(calc, 0, 0);
    assert.deepEqual([p.tests, p.winner, p.disposition], [[true, false], 0, "suppress"]);
    const e0 = calculationExists(calc, 0, 0, 0, 0)!;
    assert.deepEqual([e0.operand, e0.group, e0.hits, hex(encodeValuePair(e0.key).bytes)], [2, [1, 2, 3, 4], [2, 3], ar("06", bs(n))]);
    assert.equal(hex(encodeValuePair(e0.rows).bytes), hex(encodeValuePair(valueOf(grantsHex())).bytes));
    const e1 = calculationExists(calc, 0, 0, 1, 0)!;
    assert.deepEqual([e1.operand, e1.group, e1.hits], [3, [0], [0]]);
    assert.equal(e1.rows, calculationRead(calc, 0).value);
    assert.deepEqual(calculationContributors(calc, 0, 0), [{ use: 0, row: 0 }]);
    assert.deepEqual([0, 1].map((u) => {
      const use = calculationUse(calc, u);
      return [use.entry, use.rows];
    }), [[3, 1], [0, 0]]);
    e0.group.pop();
    e0.hits.shift();
    const again = calculationExists(calc, 0, 0, 0, 0)!;
    assert.deepEqual([again.group, again.hits], [[1, 2, 3, 4], [2, 3]]);
    assert.equal(hex(encodeValuePair(calculationExistsRow(calc, 0, 0, 0, 0, 0).key).bytes), ar("06", bs(a)));
    assert.throws(() => calculationExistsRow(calc, 0, 0, 1, 0, 1), RangeError);
    assert.throws(() => calculationExists(calc, 0, 1, 0, 0), RangeError);
  });

  test("verification with the original routes closed: the claim verifies; every position answered once", () => {
    const x = full();
    const v = verifyOn(claimOfItems(x), permitInputs());
    assert.equal(v.r.ok, true);
    assert.deepEqual([...answersOf(v.log)].sort(), [0, 1, 2, 3, 4, 5]);
  });
});

// ---------------------------------------------------------------------------------------------
// The edits of §20

describe("§20: removing grants and emptying D", () => {
  test("remove grant 2: the second hit stays at its new position 2; both results fixed; the published Basis and Replay", () => {
    const o: PermitRun = { grants: [0, 1, 3, 4] };
    const m = model(o);
    assert.deepEqual([m.group0, m.hits0, m.disposition], [[1, 2, 3], [2], "suppress"]);
    const x = itemsOf(retain(permitInputs(o)));
    assert.deepEqual([x.answer, x.candidates], [full().answer, full().candidates]);
    assert.deepEqual(sized(x.basis), VARIANTS.without2.basis);
    assert.equal(sha(x.replay), VARIANTS.without2.replay);
    assert.equal(verifyOn(claimOfItems(x), permitInputs(o)).r.ok, true);
  });

  test("keep grants 1 and 4: one names b, one lists K, neither both; ignore with effective false; no incoming at n", () => {
    const o: PermitRun = { grants: [1, 4] };
    const m = model(o);
    assert.deepEqual([m.group0, m.hits0, m.disposition, m.survivors, m.visitN, m.requests], [[0, 1], [], "ignore", [b], false, 4]);
    const p = retain(permitInputs(o));
    const x = itemsOf(p);
    assert.deepEqual(sized(x.basis), VARIANTS.only14.basis);
    assert.equal(sha(x.replay), VARIANTS.only14.replay);
    // Four requests: the evaluation lists the file's entries 1, 2, 9 and 10 alone.
    assert.equal(x.evaluation, fileEvaluation(x.invocation, [9, 1, 10, 2], PROOFS.slice(0, 4)));
    assert.ok(p.r.outcome.ok);
    const c = runCorrection(p.r.outcome.run, 0, 1);
    assert.ok(c.executed);
    const j = correctionJudgment(c.correction, 0)!;
    const s0 = judgmentExists(j, 0, 0)!;
    assert.deepEqual([s0.group, s0.hits], [[0, 1], []]);
    assert.equal(verifyOn(claimOfItems(x), permitInputs(o)).r.ok, true);
  });

  test("empty D: no pair, the read still runs; the Answer is the original; Candidates keeps seen, no decisions", () => {
    const o: PermitRun = { D: [] };
    const x = itemsOf(retain(permitInputs(o)));
    assert.equal(x.answer, full().answer);
    assert.notEqual(x.candidates, full().candidates);
    assert.deepEqual(sized(x.basis), VARIANTS.emptyD.basis);
    assert.equal(sha(x.replay), VARIANTS.emptyD.replay);
    // Both body entries remain; no incoming request.
    assert.equal(x.evaluation, fileEvaluation(x.invocation, [9, 1], PROOFS.slice(0, 2)));
    assert.equal(verifyOn(claimOfItems(x), permitInputs(o)).r.ok, true);
    // Without seen designated: the two body entries remain.
    const o2: PermitRun = { D: [], candidates: ["decisions"] };
    const y = itemsOf(retain(permitInputs(o2)));
    assert.deepEqual(sized(y.basis), VARIANTS.emptyNoSeen.basis);
    assert.equal(y.evaluation, fileEvaluation(y.invocation, [9, 1], PROOFS.slice(0, 2)));
    assert.equal(verifyOn(claimOfItems(y), permitInputs(o2)).r.ok, true);
  });

  test("withhold A's body at n: neither Replay verifies; a fresh run is incomplete at instructions[0]; seen alone runs only the read", () => {
    // Withdraw's question 19 is A's body at n.
    for (const o of [{ D: [] }, { D: [], candidates: ["decisions"] }] as PermitRun[]) {
      const x = itemsOf(retain(permitInputs(o)));
      const lab = labOf("withdraw", { withhold: [19] });
      assert.equal(verifyOn(claimOfItems(x), permitInputs({ ...o, lab }), lab).r.ok, false);
      const fresh = retain(permitInputs({ ...o, lab }));
      assert.equal(refusal(fresh.r.outcome), 'incomplete [["instructions",0]]');
    }
    // Selecting seen alone runs just the read: two body requests and nothing else.
    const seen = retain(permitInputs({ answers: ["seen"], candidates: [] }));
    assert.ok(seen.r.outcome.ok);
    assert.equal(runCorrection(seen.r.outcome.run, 0, 1).executed, false);
    assert.equal(arrayItems(arrayItems(itemsOf(seen).evaluation)[6]!).length, 2);
    // Designating decisions then is invalid-binding at the root: fix is not demanded.
    const bad = retain(permitInputs({ answers: ["seen"], candidates: ["decisions"] }));
    assert.equal(refusal(bad.r.outcome), "invalid-binding []");
  });
});

// ---------------------------------------------------------------------------------------------
// Basis edits, withheld responses and extras on the full case

/** The Basis with item k replaced. */
const editBasis = (basis: string, k: number, f: (item: string) => string) => {
  const items = arrayItems(basis);
  items[k] = f(items[k]!);
  return ar(...items);
};
const ARGS = 6;
const TABLE = 9;
const OUTPUTS = 10;

describe("§20 evidence 2: the demanded arguments, the table and the results", () => {
  test("omit each of arguments 0–5, or add 6, and 4.11 refuses; the actual Basis passes", () => {
    const graph = graphOf(PERMIT, []);
    const x = full();
    assert.equal(stage(x.basis, graph), "pass");
    for (let k = 0; k < 6; k += 1) {
      const omitted = editBasis(x.basis, ARGS, (args) => ar(...arrayItems(args).filter((_, i) => i !== k)));
      assert.equal(stage(omitted, graph), "inputs", `omit ${PARAM_NAMES[k]}`);
    }
    const added = editBasis(x.basis, ARGS, (args) => ar(...arrayItems(args), ar("06", argHexes()[6]!)));
    assert.equal(stage(added, graph), "inputs", "add idle");
  });

  test("drop the hidden read's entries, change its row, remove a grant hit, substitute stale results", () => {
    const graph = graphOf(PERMIT, []);
    const x = full();
    const table = arrayItems(arrayItems(x.basis)[TABLE]!);
    // 14 §2 order: name A first, then M; within a name body before incoming. The body entries are 0 (A) and 3 (M).
    const names = table.map((e) => arrayItems(e).slice(0, 2).map((t) => Buffer.from(unhex(t).subarray(1)).toString("utf8")).join(" "));
    assert.deepEqual(names, ["A body", "A incoming", "A incoming", "M body", "M incoming", "M incoming"]);
    // Dropping either body entry: the read misses its triple.
    for (const k of [0, 3]) assert.equal(stage(editBasis(x.basis, TABLE, () => ar(...table.filter((_, i) => i !== k))), graph), "fail");
    // Change M's Header row (n's author J to K): seen changes with it, so the claimed candidates are
    // false unless edited alike.
    const mBody = arrayItems(table[3]!);
    const response = mBody[5]!;
    assert.ok(response.includes(J));
    const rowOnly = editBasis(x.basis, TABLE, () => ar(...table.map((e, i) => (i === 3 ? ar(...mBody.slice(0, 5), response.replace(J, K)) : e))));
    assert.equal(stage(rowOnly, graph), "fail");
    // With seen edited alike, the hidden test 1 loses its hit while test 0 still wins: a changed Basis
    // whose results are correct for its own table passes the calculation, at another digest. It is
    // still no evidence: the changed response no longer matches the signed coverage.
    const candidates = arrayItems(x.basis)[OUTPUTS + 1]!;
    assert.ok(candidates.includes(J));
    const changed = editBasis(rowOnly, OUTPUTS + 1, () => candidates.replace(J, K));
    assert.notEqual(sha(changed), sha(x.basis));
    assert.equal(stage(changed, graph), "pass");
    assert.equal(verifyOn(claimOf(x.evaluation, changed, x.invocation), permitInputs()).r.ok, false);
    // Remove one grant hit (row 3): row 2 still suppresses, so the results stay correct.
    const without3 = editBasis(x.basis, ARGS, (args) => ar(...arrayItems(args).map((e, i) => (i === 3 ? ar("03", grantsHex([0, 1, 2, 4])) : e))));
    assert.equal(stage(without3, graph), "pass");
    // Remove both hits (rows 2 and 3): the withdrawal is ignored, the claimed results are false.
    const without23 = editBasis(x.basis, ARGS, (args) => ar(...arrayItems(args).map((e, i) => (i === 3 ? ar("03", grantsHex([0, 1, 4])) : e))));
    assert.equal(stage(without23, graph), "fail");
    // A false decision alone: the claimed candidates say dispute where the calculation suppresses.
    const claimedCandidates = arrayItems(x.basis)[OUTPUTS + 1]!;
    assert.ok(claimedCandidates.includes(tx("suppress")));
    assert.equal(stage(editBasis(x.basis, OUTPUTS + 1, () => claimedCandidates.replace(tx("suppress"), tx("dispute"))), graph), "fail");
    // Stale results: keep and decisions from the grants 1 and 4 run in the full Basis.
    const stale = itemsOf(retain(permitInputs({ grants: [1, 4] })));
    const staleBasis = editBasis(editBasis(x.basis, OUTPUTS, () => arrayItems(stale.basis)[OUTPUTS]!), OUTPUTS + 1, () => arrayItems(stale.basis)[OUTPUTS + 1]!);
    assert.equal(stage(staleBasis, graph), "fail");
  });

  test("withhold each of the six responses in turn: verification fails; a fresh run is incomplete at the read (body) or fix (incoming)", () => {
    // Withdraw question numbers: M body n 10, A body n 19, M incoming b 13, A incoming b 16, M incoming n 14, A incoming n 17.
    const x = full();
    for (const [q, site] of [[10, 0], [19, 0], [13, 1], [16, 1], [14, 1], [17, 1]] as const) {
      const lab = labOf("withdraw", { withhold: [q] });
      assert.equal(verifyOn(claimOfItems(x), permitInputs({ lab }), lab).r.ok, false, `withhold ${q}`);
      assert.equal(refusal(retain(permitInputs({ lab })).r.outcome), `incomplete [["instructions",${site}]]`, `fresh ${q}`);
    }
  });

  test("one extra authenticated entry after an actual demand (M proof n): the check fails, with no answer for the extra", () => {
    const x = full();
    const lab = labOf("withdraw");
    // The extra is the file's entry 17 (M proof n), which the hand order places after M incoming at n.
    const requests = arrayItems(FILE_EVALUATION[6]!);
    const extra = requests[17]!;
    const items = arrayItems(x.evaluation);
    const listed = arrayItems(items[6]!);
    // After M incoming at n by name, index ("incoming" < "proof") and key.
    items[6] = ar(...listed, extra);
    // Its two author proofs (question 11 of Withdraw), merged into the authentications in octet order.
    const ev = lab.evidence.get(11)!;
    const auths = arrayItems(items[7]!).map((h) => h.slice(4));
    items[7] = authenticationsHex([...auths, hex(ev.po), hex(ev.pz)].sort());
    const evaluation = ar(...items);
    const claim = claimOf(evaluation, x.basis, x.invocation);
    const v = verifyOn(claim, permitInputs(), lab);
    assert.equal(v.r.ok, false);
    assert.ok(!answersOf(v.log).includes(6), "no answer for the extra");
  });
});
