// Slice 4.18 (docs/alg2/4-18-replay-question.md), evidence 2: vectors/alg2/replay.md §13, the two
// equal q of §9 under both slot orders, and One at Withdraw from the committed file with §11's 21 q,
// both questions at n and every §5 edit, crossed with Two's own selection and premises. Every
// expected q is written by the hand encoder qHex of ./hand.ts or taken from the handoff fixture's
// own question list, and checked against the published lengths and digests before the witness runs.
//
// How can all three recorded questions be recovered exactly even though Relay never asks one? Each
// request names its revision position; that position's matched column has a checked prefix (source,
// revision, boundary, the whole scope after narrowing and the clock), and the entry carries its index
// and whole typed key. That is all of q: nothing depends on demand, strictness or the authority.
// Which two octets distinguish the archive's question at n from the mapper's? Offsets 32 (the source
// 41 versus 4d) and 34 (the revision 01 versus 02), counting from zero, in requests 4 and 12.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { rootBindingBytes } from "../src/root.ts";
import { replayRecordRoot } from "../src/retain.ts";
import { a as A_REF, ar, bs, clean, hd, hex, O1_PROOF, qHex, REF_KEY_T, refKey, sha, tx, unhex } from "./hand.ts";
import { EMPTY_RECORD } from "./basis-fixture.ts";
import { evaluationHex, fileMembers, FIVE, handoffFile, labFile, replayHex, TWO_REQUEST, WITHDRAW, withdrawalContext, type EvaluationSpec, X, Y } from "./replay-fixture.ts";
import { arrayItems, questionParts, retain, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { nineInputs, nineRoot, nineSpec, X2 } from "./retain-cases.ts";
import { choiceOf, selectionOf } from "./root-fixture.ts";
import { JONE, PIN, POLICY, ONE as ONE_BYTES, TWO as TWO_BYTES } from "./publication-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf, entriesOf, labOf, tableOf as labTableOf, type Lab } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import type { Call } from "./policy-fixture.ts";
import { ask, checkMatch, claimOf, itemsOf, QuestionWork, questionsOf, relayBasis, relayRecipient, relayRoot, type Claim, type Recipient } from "./question-fixture.ts";

// ---------------------------------------------------------------------------------------------
// §13 by hand

const KEY = refKey(A_REF);
const qOf = (revision: string, boundary: string, cutoffs: readonly (readonly [number, bigint, boolean])[] = []) =>
  clean(qHex("53", revision, boundary, 0n, "body", REF_KEY_T, KEY, cutoffs));
const THIRTEEN = {
  first: {
    evaluation: [565, "db7617c4812d465c6743ded9d81134047f930fbbc68eeaa8bba74db279d7df79"],
    replay: [98, "9e95605ae76f091f2af01c83e44655fde1bb7a6ae6feaafb15cd2f700af9a0f0"],
    q: [[89, "fb385c7a89633ad9af90f3df841c6d70e756be35c99e13a58f768e97f3453fa3"], [89, "da28507658a2bcbc38e7845f537da7c97cc9f7b5a8053c5c866197458445d1a3"],
      [93, "5c617c49469d5bdc6004a16ad45b739ea4d1699284602f9d78e2b20d14dfddf1"]],
    all: [271, "57f6759f6667551b6292aecf22ba2128289301b83e651de9a2541af7f6e04dba"],
  },
  second: {
    invocation: [188, "7bd540aa2cb1fb7a035a2d19cd4e8c7027c6ea5c86a0d36140009ca80d2c63b3"],
    evaluation: [565, "2471aa4f7d23d6b88dbe5ebc84a5dc1a5b842ebc1f4628ffb4b86f7d9a174601"],
    replay: [98, "afd6129e63de1fbbec29983115da415dc5f9f2537b75c7b89e597069fe81268c"],
    bq: [93, "b78457ec8faa01c0f9f357013c6acfd3e86921edef51962730fb75f3217e8974"],
    all: [275, "ab66edb7accacedd39a0fd6558b5a45e54c9e71cb4d3adff94ac2e28c2a3da3d"],
  },
  n: [[113, "0843eb4cb005c8dd3955d9481e63bf3871ba6d76a4c7f9499886ef265695e052"], [113, "ed2677def4d356ba80a19c885b119378646d3e39d4cab5a135dec7056221c023"]],
} as const;
const sized = (h: string) => [unhex(h).length, sha(h)];

const BCUT = [[1, 0n, true]] as const;
/** Three copies of §2's entry under A, B and C, B's strict false, over the given root. */
const thirteenSpec = (root: string): EvaluationSpec => ({
  invocation: sha(root), revisions: [["A", "11"], ["B", "12"], ["C", "12"]], context: EMPTY_RECORD,
  requests: (["A", "B", "C"] as const).map((name) => ({ ...TWO_REQUEST, name, strict: name === "B" ? "f4" : "f5" })), authentications: [],
});
const firstClaim = (): Claim => claimOf(evaluationHex(thirteenSpec(relayRoot({ parent: 1 }))), relayBasis(), relayRoot({ parent: 1 }));
const secondClaim = (): Claim => {
  const root = relayRoot({ parent: 1, bCutoffs: BCUT });
  return claimOf(evaluationHex(thirteenSpec(root)), relayBasis(), root);
};
const FIRST_Q = [qOf("11", "01"), qOf("12", "02"), qOf("12", "03", [[1, -1n, false]])];
const SECOND_Q = [FIRST_Q[0]!, qOf("12", "02", BCUT), FIRST_Q[2]!];
const recipient13 = (o: { bCutoffs?: typeof BCUT } = {}): Recipient => relayRecipient({ parent: 1, a: "11", b: "12", ...o });

describe("§13: which questions do the recorded entries describe?", () => {
  test("by hand: the evaluation, Replay, the three q and their concatenation; then the second table", () => {
    const c = firstClaim();
    assert.deepEqual(sized(c.evaluation), THIRTEEN.first.evaluation);
    assert.deepEqual(sized(c.replay), THIRTEEN.first.replay);
    assert.deepEqual(FIRST_Q.map(sized), THIRTEEN.first.q);
    assert.deepEqual(sized(FIRST_Q.join("")), THIRTEEN.first.all);
    const d = secondClaim();
    assert.deepEqual(sized(d.invocation), THIRTEEN.second.invocation);
    assert.deepEqual(sized(d.evaluation), THIRTEEN.second.evaluation);
    assert.deepEqual(sized(d.replay), THIRTEEN.second.replay);
    assert.deepEqual(sized(SECOND_Q[1]!), THIRTEEN.second.bq);
    assert.deepEqual(sized(SECOND_Q.join("")), THIRTEEN.second.all);
    // Appending B's cutoff to C's whole scope would add four octets.
    assert.equal(unhex(qOf("12", "03", [[1, -1n, false], [1, 0n, true]])).length, 93 + 4);
  });

  test("the binding matches and every q is recovered, strict false included, though Relay demands none of them", () => {
    const c = firstClaim();
    const items = itemsOf(c);
    const a = ask(items, recipient13());
    checkMatch(a, items, c, { columns: [0, 1, 2], requests: FIRST_Q.map((q, i) => ({ revision: i, q })) });
    assert.deepEqual([a.meter.questions, a.meter.built, a.meter.questionOctets, a.meter.request.emitted], [3, 3, 271, 271]);
  });

  test("the allowance: 271 fits, 270 stops at the third; 178 builds two and 177 one before the stop", () => {
    const items = itemsOf(firstClaim());
    for (const [room, built, ok] of [[271, 3, true], [270, 2, false], [178, 2, false], [177, 1, false]] as const) {
      const meter = new QuestionWork();
      if (ok) {
        assert.ok(ask(items, recipient13(), { limits: { questions: room }, meter }).r.ok);
      } else {
        assert.throws(() => ask(items, recipient13(), { limits: { questions: room }, meter }), ExecutionLimit);
      }
      assert.deepEqual([meter.built, meter.questions, meter.questionOctets, meter.matches], [built, ok ? 3 : built + 1, [0, 89, 178, 271][built], ok ? 1 : 0], `room ${room}`);
    }
  });

  test("B's cutoff in both the invocation and the recipient's inputs: only B's q changes; C keeps its whole scope", () => {
    const d = secondClaim();
    const items = itemsOf(d);
    const a = ask(items, recipient13({ bCutoffs: BCUT }));
    checkMatch(a, items, d, { columns: [0, 1, 2], requests: SECOND_Q.map((q, i) => ({ revision: i, q })) });
    // The recipient without B's cutoff binds a different root.
    const b = ask(items, recipient13());
    assert.deepEqual([b.r.ok, b.meter.root.roots, b.meter.root.matches], [false, 1, 0]);
  });
});

// ---------------------------------------------------------------------------------------------
// §9: two names for one question

/** §9's Basis for one slot order from the 4.17 producer; the (z, aa) one at its published digest. */
const nineBasis = (order: "z,aa" | "aa,z") => {
  const p = retain(nineInputs(order, true, [X], [X2]));
  const b = hex(basisBytes(p.r.basis!));
  if (order === "z,aa") assert.deepEqual(sized(b), [858, "2863f28a6f791962ea45eff23ecbbc0b31776b83e2ec5fbe553122169b6df0b6"]);
  assert.equal(hex(rootBindingBytes(replayRecordRoot(p.r.record!))), clean(nineRoot(order)));
  return b;
};
const RECEIPTS_Q = clean(qHex("53", "01", "50", null, "body", REF_KEY_T, KEY));

describe("§9: the same 89 octets under two names", () => {
  test("both slot orders: two entries, aa then z, each with the very same q of receipts §1; the table columns kept", () => {
    assert.equal(unhex(RECEIPTS_Q).length, 89);
    for (const order of ["z,aa", "aa,z"] as const) {
      const evaluation = evaluationHex(nineSpec(order, true, [X], [X2]));
      const c = claimOf(evaluation, nineBasis(order), nineRoot(order));
      if (order === "z,aa") assert.equal(sha(c.evaluation), "290b6f14d76acf69c6ad69e74528ae38f2611394c25793eedd0fe22204c4bac9");
      const items = itemsOf(c);
      // The table is [z, aa] in both orders; revisions read aa then z.
      const a = ask(items, nineInputs(order, true, [X], [X2]));
      const d = checkMatch(a, items, c, { columns: [1, 0], requests: [{ revision: 0, q: RECEIPTS_Q }, { revision: 1, q: RECEIPTS_Q }] });
      assert.deepEqual(questionsOf(d), [RECEIPTS_Q, RECEIPTS_Q]);
      // The other slot order is another invocation.
      const other = ask(items, nineInputs(order === "z,aa" ? "aa,z" : "z,aa", true, [X], [X2]));
      assert.deepEqual([other.r.ok, other.meter.root.roots, other.meter.root.matches], [false, 1, 0]);
    }
  });

  test("both q fit together in 178 octets; 177 crosses at the second, after one is built", () => {
    const c = claimOf(evaluationHex(nineSpec("z,aa", true, [X], [X2])), nineBasis("z,aa"), nineRoot("z,aa"));
    const items = itemsOf(c);
    assert.ok(ask(items, nineInputs("z,aa", true, [X], [X2]), { limits: { questions: 178 } }).r.ok);
    const meter = new QuestionWork();
    assert.throws(() => ask(items, nineInputs("z,aa", true, [X], [X2]), { limits: { questions: 177 }, meter }), ExecutionLimit);
    assert.deepEqual([meter.built, meter.questions, meter.questionOctets], [1, 2, 89]);
  });
});

// ---------------------------------------------------------------------------------------------
// One at Withdraw from the committed file, and Two

const ONE = hex(ONE_BYTES);
const TWO = hex(TWO_BYTES);
const PUBLICATION_PROOF = hex(handoffFile("publication-proof.cbor"));
/** The recipient's context from the files of handoff §1 and the terms line of §4, never from member 51. */
const ONE_CONTEXT = withdrawalContext(PUBLICATION_PROOF);
const TWO_TERMS = "terms declares these three fields. At Time(0) reader T directly accepted the experiment report use in g, J as its roster issuer and exactly the edition in roster under rosterProof. Reader T chose O1 as the report, E by Ref as its budget and J as mapper. Reader T chose Two directly. roster is the roster body. rosterProof is the selected author proof.";
const TWO_CONTEXT = ar(
  ar("0e", ar(ar(tx("roster"), "03"), ar(tx("rosterProof"), "03"), ar(tx("terms"), "03"))),
  ar(
    ar(tx("application/cbor"), bs(hex(labFile("roster-1.cbor")))),
    ar(tx("application/cbor"), bs(hex(labFile("proof-1.cbor")))),
    ar(tx("text/plain"), bs(Buffer.from(TWO_TERMS, "ascii").toString("hex"))),
  ),
);
const ONE_SELECTION = () => selectionOf(ONE, [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)]);
const TWO_SELECTION = () => selectionOf(TWO, [hex(POLICY)]);
const labRecipient = (selection: "One" | "Two", context: "One" | "Two", lab: Lab = labOf("withdraw")): Recipient & RetainInputs => ({
  selection: selection === "One" ? ONE_SELECTION : TWO_SELECTION,
  args: () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]],
  answers: ["verdicts"], candidates: ["support"],
  table: (log) => labTableOf(lab, log as Call[]),
  assignments: bindOf(),
  context: () => valueOf(context === "One" ? ONE_CONTEXT : TWO_CONTEXT),
});
const member = (k: keyof typeof WITHDRAW) => hex(fileMembers(handoffFile("withdrawal.cbor"))[WITHDRAW[k].member]!.member);
const ONE_CLAIM = (): Claim => ({ replay: member("replay"), evaluation: member("evaluation"), basis: member("basis"), invocation: member("invocation") });
const utf8Order = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
/** §11's 21 q from the handoff fixture's own question list: one per distinct (component, q), in 14 §2 order. */
const WITHDRAW_Q = (() => {
  const lab = labOf("withdraw");
  const seen = new Map<string, { name: string; q: string }>();
  for (const k of entriesOf("withdraw")) {
    const { component, q } = lab.questions.get(k)!;
    seen.set(`${component} ${clean(q)}`, { name: component, q: clean(q) });
  }
  return [...seen.values()].map((x) => ({ ...x, ...questionParts(x.q) }))
    .sort((a, b) => utf8Order(a.name, b.name) || utf8Order(a.index, b.index) || Buffer.compare(unhex(a.key), unhex(b.key)));
})();
/** Revisions A, E, M, R; the table R, E, M, A. */
const WITHDRAW_COLUMNS = [3, 1, 2, 0];
const revisionOf = (name: string) => ["A", "E", "M", "R"].indexOf(name);
const ELEVEN_Q = [2103, "4b947c7d84b3b1dd7615b5117062402cd91ae9df0c4c01fdc225b36799f0fca2"] as const;

describe("One at Withdraw: the file's four items under the stipulated choices", () => {
  test("by hand: the four members, the 21 q of §11, both q at n and their two differing octets", () => {
    for (const k of ["replay", "evaluation", "basis", "invocation"] as const) assert.deepEqual(sized(member(k)), [WITHDRAW[k].octets, WITHDRAW[k].digest]);
    assert.equal(WITHDRAW_Q.length, 21);
    assert.deepEqual(sized(WITHDRAW_Q.map((x) => x.q).join("")), ELEVEN_Q);
    const [q4, q12] = [WITHDRAW_Q[4]!, WITHDRAW_Q[12]!];
    assert.deepEqual([q4.name, q12.name, q4.index, q12.index], ["A", "M", "incoming", "incoming"]);
    assert.deepEqual([sized(q4.q), sized(q12.q)], THIRTEEN.n);
    const [x, y] = [unhex(q4.q), unhex(q12.q)];
    assert.deepEqual(Array.from(x.keys()).filter((i) => x[i] !== y[i]), [32, 34]);
    assert.deepEqual([x[32], y[32], x[34], y[34]], [0x41, 0x4d, 0x01, 0x02]);
  });

  test("the match: columns of A, E, M and R, all 21 q in wire order, every link by position", () => {
    const c = ONE_CLAIM();
    const items = itemsOf(c);
    const a = ask(items, labRecipient("One", "One"));
    checkMatch(a, items, c, { columns: WITHDRAW_COLUMNS, requests: WITHDRAW_Q.map((x) => ({ revision: revisionOf(x.name), q: x.q })) });
    // Four names though M sits in two slots: five appearances.
    assert.deepEqual([a.meter.appearances, a.meter.names, a.meter.built, a.meter.questionOctets], [5, 4, 21, 2103]);
  });

  test("every §5 evaluation edit: the original digest refuses each; under its own digest only the changed context loses the match", () => {
    const original = member("evaluation");
    const items8 = arrayItems(original);
    const proofs = arrayItems(items8[7]!).map((b) => b.slice(4));
    assert.equal(proofs.length, 42);
    const withAuth = (ps: readonly string[]) => ar(...items8.slice(0, 7), hd(4, ps.length) + ps.map(bs).join(""));
    const remove14 = withAuth(proofs.filter((_, i) => i !== 14));
    const at4 = original.indexOf(FIVE.pins[0].observation);
    const pin12 = original.slice(0, at4) + FIVE.pins[1].observation + original.slice(at4 + 64);
    const ff = original.replace(bs(PUBLICATION_PROOF), bs("ff"));
    const at = proofs.findIndex((p) => Buffer.compare(unhex(PUBLICATION_PROOF), unhex(p)) < 0);
    const publication = withAuth([...proofs.slice(0, at), PUBLICATION_PROOF, ...proofs.slice(at)]);
    const edits = { remove14, pin12, ff, publication };
    for (const [k, evaluation] of Object.entries(edits) as [keyof typeof FIVE.edits, string][]) {
      const want = FIVE.edits[k];
      assert.deepEqual(sized(evaluation), [want.octets, want.evaluation], k);
      const c: Claim = { replay: replayHex(want.evaluation, WITHDRAW.basis.digest), evaluation, basis: member("basis"), invocation: member("invocation") };
      assert.equal(sha(c.replay), want.replay, k);
      // The original expected digest: no edit verifies against it.
      const old = ask(itemsOf({ ...c, expected: WITHDRAW.replay.digest }), labRecipient("One", "One"));
      assert.deepEqual([old.r.ok, old.meter.digestComparisons, old.meter.bindings], [false, 1, 0], k);
      // Its own digest, independently identified.
      const items = itemsOf(c);
      const a = ask(items, labRecipient("One", "One"));
      if (k === "ff") {
        assert.deepEqual([a.r.ok, a.meter.contexts, a.meter.bindings], [false, 1, 0], k);
        continue;
      }
      // The bound question, revisions, premises and all 21 q survive; request 4 keeps A's source and revision.
      checkMatch(a, items, c, { columns: WITHDRAW_COLUMNS, requests: WITHDRAW_Q.map((x) => ({ revision: revisionOf(x.name), q: x.q })) });
    }
  });

  test("§5 indexed proof edit: only the new Replay and matching Basis recover the same 21 questions", () => {
    const original = ONE_CLAIM();
    const offset = original.basis.indexOf(O1_PROOF);
    assert.ok(offset >= 0);
    assert.equal(original.basis.lastIndexOf(O1_PROOF), offset);
    const bytes = unhex(original.basis);
    const last = (offset + O1_PROOF.length) / 2 - 1;
    bytes[last] = bytes[last]! ^ 1;
    const changed = claimOf(original.evaluation, hex(bytes), original.invocation);
    assert.deepEqual(sized(changed.basis), [7480, FIVE.flip.basis]);
    assert.deepEqual(sized(changed.replay), [98, FIVE.flip.replay]);
    const old = itemsOf(original);
    const fresh = itemsOf({ ...changed, expected: FIVE.flip.replay });
    const recipient = labRecipient("One", "One");
    for (const [items, comparisons] of [
      [{ ...fresh, expected: old.expected }, 1],
      [{ ...fresh, basis: old.basis }, 3],
      [{ ...old, basis: fresh.basis }, 3],
    ] as const) {
      const a = ask(items, recipient);
      assert.deepEqual(a.r, { ok: false });
      assert.deepEqual([a.meter.digestComparisons, a.meter.contexts, a.meter.bindings], [comparisons, 0, 0]);
    }
    checkMatch(ask(fresh, recipient), fresh, changed, {
      columns: WITHDRAW_COLUMNS, requests: WITHDRAW_Q.map((x) => ({ revision: revisionOf(x.name), q: x.q })),
    });
  });

  test("Two's own selection and premises, crossed with One's", () => {
    // Two at Withdraw (§11): its root and Basis from the 4.17 producer at the published digests; the evaluation by hand.
    const p = retain({ ...labRecipient("Two", "Two"), context: () => valueOf(TWO_CONTEXT) });
    const twoRoot = hex(rootBindingBytes(replayRecordRoot(p.r.record!)));
    const twoBasis = hex(basisBytes(p.r.basis!));
    assert.deepEqual(sized(twoRoot), [425, "a927d1408be81a67b471b1b711671af83ca7e650c11cc38e6a5f7f2324aa033a"]);
    assert.deepEqual(sized(twoBasis), [7196, "913e5a628fbcdca77b8ee34fa509cbffb367e445e5a57fa0e795997460de2c57"]);
    assert.deepEqual(sized(TWO_CONTEXT), [892, "c89d8ad734e22d28d9f72262039255c2c80105f1f4447c089dfa931f90db2c79"]);
    const one = arrayItems(member("evaluation"));
    const twoEvaluation = ar(...one.slice(0, 3), bs(sha(twoRoot)), one[4]!, clean(TWO_CONTEXT), ...one.slice(6));
    assert.deepEqual(sized(twoEvaluation), [11634, "f212393f2f84af433d99f03d9054f7a29a8ab73f501d7cde3380db7066248f23"]);
    const two = claimOf(twoEvaluation, twoBasis, twoRoot);
    assert.equal(sha(two.replay), "90bb631c77c279bf3780650447bc5c0dc96d631a795dd1ec20f7ccc2c501501d");
    const twoItems = itemsOf(two);
    const requests = WITHDRAW_Q.map((x) => ({ revision: revisionOf(x.name), q: x.q }));
    checkMatch(ask(twoItems, labRecipient("Two", "Two")), twoItems, two, { columns: WITHDRAW_COLUMNS, requests });
    const oneItems = itemsOf(ONE_CLAIM());
    // Crossed premises stop at the context; crossed selections with the claim's own premises at the root.
    for (const [items, sel, ctx, stop] of [
      [twoItems, "One", "One", "context"], [twoItems, "Two", "One", "context"], [twoItems, "One", "Two", "root"],
      [oneItems, "Two", "Two", "context"], [oneItems, "One", "Two", "context"], [oneItems, "Two", "One", "root"],
    ] as const) {
      const a = ask(items, labRecipient(sel, ctx));
      assert.equal(a.r.ok, false);
      assert.deepEqual([a.meter.bindings, a.meter.root.roots, a.meter.root.matches], stop === "context" ? [0, 0, 0] : [1, 1, 0], `${sel} ${ctx}`);
    }
  });
});
