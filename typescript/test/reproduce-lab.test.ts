// Slice 4.20 (docs/alg2/4-20-verify-replay.md), evidence 4: the six lab runs, the three tool runs and
// signed W of discovery §18, repeated after transport as in the 4.17 fixtures: each success's four
// items travel as exact bytes and are decoded afresh; the recipient's holdings are its own stores
// (rosters by q, coverage bodies by Ref, answers by q), the q of each position found from the claimed
// entry's own index and key. Every expected item was accepted by the 4.17 tests at its published
// length and digest or by the hand encoder; here the published Basis digests are checked again.
// Then Window's derived name, Relay's idle restriction and unused publication, a changed premise,
// a denied idle flow, a later missing entry in a correction, 4.18's context stop before a throwing
// argument getter, and the original level guards with ordinary routes.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot, runReplay, RetainWork } from "../src/retain.ts";
import { runBasis, ProduceWork } from "../src/produce.ts";
import { rootBindingBytes } from "../src/root.ts";
import { ar, bs, hex, sha, tx, unhex } from "./hand.ts";
import { choiceOf, selectionOf } from "./root-fixture.ts";
import { JONE, PIN, POLICY, ONE as ONE_BYTES, TWO as TWO_BYTES } from "./publication-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf, labOf, tableOf as labTableOf, usesOf as labUses, type Lab, type Snapshot } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { CASE, CONNECT, bindOf as connectBind, keyOfUse, qOf, usesOf as connectUses } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { handoffFile, labFile, withdrawalContext } from "./replay-fixture.ts";
import { retain, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { claimOf, relayBasis, relayRecipient, relayRoot, reviewed, type Claim } from "./question-fixture.ts";
import { evaluationHex } from "./replay-fixture.ts";
import { answersOf, editResult, transport, verifyClaim } from "./reproduce-fixture.ts";
import { COMPARE, PARENT, WINDOW, tableOf as fiveTable, five } from "./restrictions-fixture.ts";
import { ARGS as WINDOW_ARGS, BIND as WINDOW_BIND, RESTRICT } from "./restrictions-helpers.ts";
import type { Restriction } from "../src/program.ts";
import { emptyContext } from "./retain-fixture.ts";

const sized = (h: string) => [unhex(h).length, sha(h)] as const;
const claimOfRecord = (p: ReturnType<typeof retain>): Claim => {
  assert.ok(p.r.record !== null, "the original run succeeds");
  const rec = p.r.record!;
  return {
    replay: hex(replayItemBytes(replayRecordReplay(rec))), evaluation: hex(replayItemBytes(replayRecordEvaluation(rec))),
    basis: hex(basisBytes(p.r.basis!)), invocation: hex(rootBindingBytes(replayRecordRoot(rec))),
  };
};
/** Verify a transported claim on the recipient's stores; check the roster log against the independent q, then edit each result. */
function repeat(claim: Claim, o: RetainInputs, stores: Parameters<typeof transport>[0], names: readonly string[]) {
  const t = transport(stores, names, claim.evaluation);
  const v = verifyClaim(claim, o, { rosters: t.rosters, bodies: t.bodies, held: t.held });
  assert.equal(v.r.ok, true, "the transported report verifies");
  // 4.19 asked one roster per listed entry, in evaluation order, each under its own column and q.
  assert.deepEqual(v.log.filter((x) => x[0] === "roster").map((x) => [x[1], x[2]]), t.at.map((x) => [x.column, x.q]));
  // Every position answered once.
  const asked = answersOf(v.log);
  assert.deepEqual([...asked].sort((a, b) => a - b), t.at.map((_, p) => p));
  let edits = 0;
  for (const which of ["outputs", "candidates"] as const) {
    const edited = editResult(claim.basis, which);
    if (edited === null) continue;
    edits += 1;
    const e = verifyClaim(claimOf(claim.evaluation, edited, claim.invocation), o, { rosters: t.rosters, bodies: t.bodies, held: t.held });
    assert.equal(e.r.ok, false, `edited ${which}`);
    // The run and the evaluation agree; the Basis differs.
    assert.deepEqual([e.meter.comparisons, e.meter.assemblies], [2, 3], which);
  }
  return { v, t, asked, edits };
}

// ---------------------------------------------------------------------------------------------
// The six lab runs

const PUBLICATION_PROOF = hex(handoffFile("publication-proof.cbor"));
const TWO_TERMS = "terms declares these three fields. At Time(0) reader T directly accepted the experiment report use in g, J as its roster issuer and exactly the edition in roster under rosterProof. Reader T chose O1 as the report, E by Ref as its budget and J as mapper. Reader T chose Two directly. roster is the roster body. rosterProof is the selected author proof.";
const TWO_CONTEXT = ar(
  ar("0e", ar(ar(tx("roster"), "03"), ar(tx("rosterProof"), "03"), ar(tx("terms"), "03"))),
  ar(
    ar(tx("application/cbor"), bs(hex(labFile("roster-1.cbor")))),
    ar(tx("application/cbor"), bs(hex(labFile("proof-1.cbor")))),
    ar(tx("text/plain"), bs(Buffer.from(TWO_TERMS, "ascii").toString("hex"))),
  ),
);
const labInputs = (name: "One" | "Two", lab: Lab): RetainInputs => ({
  selection: () => (name === "Two" ? selectionOf(hex(TWO_BYTES), [hex(POLICY)]) : selectionOf(hex(ONE_BYTES), [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)])),
  args: () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]],
  answers: ["verdicts"], candidates: ["support"],
  table: (log) => labTableOf(lab, log as Call[]),
  assignments: bindOf(),
  context: () => valueOf(name === "One" ? withdrawalContext(PUBLICATION_PROOF) : TWO_CONTEXT),
});
const BASES: Record<"One" | "Two", Record<Snapshot, string>> = {
  One: {
    start: "34844949d673415efa71b63d7ad77590c7ff104eb8c71eef649551537022f90c",
    withdraw: "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca",
    restore: "984b17c7c0fa4928c5b3bc9d1d2a8741ad4658e305517722471b528f1ec1ed81",
  },
  Two: {
    start: "529981f643925590e8a03bc55662a201e5cd975475986db834c39b65b780e51d",
    withdraw: "913e5a628fbcdca77b8ee34fa509cbffb367e445e5a57fa0e795997460de2c57",
    restore: "8a28b96b6f3f8c2a96b9bf64042813e585c876c6877c15c42704ff8e429fdce9",
  },
};

describe("the six lab runs after transport", () => {
  test("One and Two at Start, Withdraw and Restore verify; answers asked on first use in the program's order; each result edit fails", () => {
    let edits = 0;
    for (const name of ["One", "Two"] as const) {
      for (const s of ["start", "withdraw", "restore"] as const) {
        const lab = labOf(s);
        const claim = claimOfRecord(retain(labInputs(name, lab)));
        assert.equal(sha(claim.basis), BASES[name][s], `${name} ${s}`);
        const r = repeat(claim, labInputs(name, labOf(s)), [lab.R, lab.E, lab.M, lab.A], ["R", "E", "M", "A"]);
        // The first use of each position follows the program's own use order (handoff §13).
        const position = new Map(r.t.at.map((x, p) => [x.q, p] as const));
        const firstUse = [...new Set(labUses(s).map((k) => position.get(lab.questions.get(k)!.q.replace(/\s+/g, ""))!))];
        assert.deepEqual(r.asked, firstUse, `${name} ${s}`);
        edits += r.edits;
      }
    }
    assert.ok(edits >= 6, "at least one result edited per run");
  });
});

// ---------------------------------------------------------------------------------------------
// The three tool runs

function tool(which: "connect01" | "connect05" | "loose01") {
  const c = which === "connect05" ? CASE["05"] : CASE["01"];
  const uses = which === "loose01" ? looseUses(c) : connectUses(c);
  const lab = labFor(c, uses);
  const o: RetainInputs = {
    selection: () => selectionOf(which === "loose01" ? LOOSE : CONNECT, []), args: looseArgs, answers: ["answer"], candidates: ["contributors"],
    table: (log) => looseTable(lab, log as Call[]), assignments: connectBind(),
  };
  return { o, lab, c, uses };
}
const TWELVE = {
  connect01: "3101311e6c12da2a21e8784b9e1a9765c12ac9dcd77eebe3fba20caea847950e",
  connect05: "830dfa76a8f8cd0052c60ec53919ba5a8a73e05f5ba7f44686118ec8a9ed7df1",
  loose01: "74f323b845e8a939c6f3d8e9caf06ebaa07b3dc0f55d216f56b5358c7cc71438",
} as const;

describe("the three tool runs after transport", () => {
  test("Connect at 01 and 05 and Loose at 01 verify; first uses follow the program; each result edit fails", () => {
    for (const which of ["connect01", "connect05", "loose01"] as const) {
      const { o, lab, c, uses } = tool(which);
      const claim = claimOfRecord(retain(o));
      assert.equal(sha(claim.basis), TWELVE[which], which);
      const r = repeat(claim, tool(which).o, [lab.C, lab.E, lab.S], ["C", "E", "S"]);
      const position = new Map(r.t.at.map((x, p) => [x.q, p] as const));
      const firstUse = [...new Set(uses.map((u) => position.get(qOf(c, u.ask).replace(/\s+/g, ""))!))];
      assert.deepEqual(r.asked, firstUse, which);
      void keyOfUse;
    }
  });
});

// ---------------------------------------------------------------------------------------------
// W of signed discovery §18 (the rule as program bytes, as in ./retain-handoff.test.ts)

import { bs as bsH, J as JK, tg, HEADER_T, rec } from "./hand.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import { dOf, f as F_W, lab as pointersLab, ROLES2, W, a as A_W } from "./shared-pointers-fixture.ts";
import { PX } from "./pointers-fixture.ts";

const SH = "sourceHeader", SS = "sourceSigners", TH = "targetHeader", TS = "targetSigners";
const selW = (n: string) => RX.field(RX.row, n);
const T0_16 = RX.kase(selW(SH), RX.bool(true), "s", RX.kase(selW(TH), RX.bool(true), "t", RX.not(RX.bin("member", RX.field(RX.local("s"), "author"), selW(SS)))));
const T1_16 = RX.kase(selW(SH), RX.bool(false), "s", RX.kase(selW(TH), RX.bool(false), "t", PX.eq(RX.field(RX.local("s"), "author"), RX.field(RX.local("t"), "author"))));
const QQ = PX.eq(PX.pf("role"), PX.text("quotes"));
const TEST3 = PX.or(RX.bool(true), PX.matching(PX.and(QQ, RX.bin("member", PX.lit("07", bsH(JK)), PX.pairf(TS)))));
const OW = PX.eq(PX.pf("target"), PX.lit("0a", tg.occ(F_W, 0)));
const CxW = PX.eq(PX.pf("context"), PX.lit(ar("0b", "02"), ar(tx("c"))));
const XW = PX.eq(PX.extract(6, PX.pf("target")), PX.some(PX.pairf("target")));
const TEST0 = PX.and(PX.eq(selW("source"), PX.lit("06", bsH(A_W))), RX.not(PX.and(PX.pointer(OW), PX.matching(CxW))));
const TEST5 = PX.or(RX.bool(true), PX.pointer(XW));
const RULE18 = ruleOf([[TEST0, "ignore"], [PX.eq(RX.row, RX.param("expected")), "ignore"], [T0_16, "ignore"], [T1_16, "suppress"], [TEST3, "dispute"],
  [TEST5, "dispute"]], "dispute");
const PAIR15_T = rec(["source", "06"], [SH, ar("0b", HEADER_T)], [SS, ar("0d", "07")], ["target", "06"], [TH, ar("0b", HEADER_T)], [TS, ar("0d", "07")]);
const P18 = program({
  params: [decl.param("D", "relation", SEEDS_T), decl.param("expected", "value", PAIR15_T), decl.param("roles", "relation", ROLES_T)],
  slots: [decl.slot("u"), decl.slot("h"), decl.slot("p")],
  instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "h", "p", RULE18))],
  outputs: [decl.out("survivors", SEEDS_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")),
    decl.out("decisions", DECISIONS_T, opd("fix", "decisions"))],
});
const wInputs = () => {
  const L = pointersLab();
  const o: RetainInputs = {
    selection: () => selectionOf(P18, []), args: () => [["D", dOf(F_W)], ["expected", W], ["roles", ROLES2()]],
    answers: ["survivors"], candidates: ["causes", "decisions"], table: () => L.columns.map((c) => declared(c)),
    assignments: [["u", [0, 1]], ["h", [2, 0]], ["p", [1, 0]]],
  };
  return { L, o };
};

describe("W of signed discovery §18 after transport", () => {
  test("a source read shared across targets verifies; every position answered once; each result edit fails", () => {
    const { L, o } = wInputs();
    const claim = claimOfRecord(retain(o));
    L.armed.on = true;
    const again = wInputs();
    const r = repeat(claim, again.o, ["L", "R", "E"].map((n) => again.L.stores[n]!), ["L", "R", "E"]);
    assert.ok(r.edits >= 1);
    assert.deepEqual(again.L.log, [], "no original route was called");
  });
});

// ---------------------------------------------------------------------------------------------
// A derived name, Relay, premises and flows

describe("names, idle sites, premises and flows", () => {
  test("Window: the same evidence under the derived name D verifies, with and without the call's outputs", () => {
    for (const answers of [["original", "limited"], ["original"]] as const) {
      for (const rs of [RESTRICT, RESTRICT.slice().reverse()] as Restriction[][]) {
        const f = five();
        const o: RetainInputs = {
          selection: () => selectionOf(WINDOW, [PARENT, COMPARE]), args: WINDOW_ARGS, answers: [...answers], table: (log) => fiveTable(f, log as Call[]),
          assignments: WINDOW_BIND, restrictions: rs,
        };
        const claim = claimOfRecord(retain(o));
        const g = five();
        const r = repeat(claim, { ...o, table: (log) => fiveTable(g, log as Call[]) }, [g.R, g.E, g.A, g.M, g.D], ["R", "E", "A", "M", "D"]);
        // With both outputs the run reads D twice; with original alone, never.
        assert.equal(r.t.at.some((x) => x.column === 4), answers.length === 2);
      }
    }
  });

  test("Relay at 1200: the idle restriction and selected unused publication verify; a changed premise or a denied idle flow does not", () => {
    const recipient = (context?: string, decide?: (d: { kind: string }) => boolean | undefined) =>
      relayRecipient({ parent: 0, a: "11", b: "11", ...(context === undefined ? {} : { context }), ...(decide === undefined ? {} : { decide: decide as never }) });
    const root = relayRoot({ parent: 0 });
    const ev = (context?: string) => evaluationHex({
      invocation: sha(root), revisions: [["A", "11"], ["B", "11"], ["C", "11"]], context: context ?? ar(ar("0e", "80"), "80"), requests: [], authentications: [],
    });
    const never = () => assert.fail("Relay asks nothing");
    const x = { rosters: never, bodies: never, held: never };
    const plain = claimOf(ev(), relayBasis(), root);
    assert.deepEqual(sized(plain.evaluation), [91, "51bbd88eb284a627ca4ae1308116181ddd8185c1fb617bad60c44854fe1645fb"]);
    const v = verifyClaim(plain, recipient(), x);
    assert.equal(v.r.ok, true);
    assert.deepEqual([v.meter.indexed, v.meter.pins, v.meter.answers, v.meter.lookups], [0, 0, 0, 0]);
    const premise = claimOf(ev(reviewed()), relayBasis(), root);
    assert.deepEqual(sized(premise.evaluation), [153, "3bbc45c902e06c9b14f67e8b435e9763e6a7f4697dadc5c181c439ac89ee0849"]);
    assert.equal(verifyClaim(premise, recipient(reviewed()), x).r.ok, true);
    // A changed premise: the recipient accepts the other record.
    assert.equal(verifyClaim(premise, recipient(), x).r.ok, false);
    assert.equal(verifyClaim(plain, recipient(reviewed("checked external grant")), x).r.ok, false);
    // The idle argument flow to Filter denied: binding refuses.
    const denied = verifyClaim(plain, recipient(undefined, (d) => d.kind !== "argument"), x);
    assert.equal(denied.r.ok, false);
    assert.deepEqual([denied.meter.question.refusals, denied.meter.listings], [1, 0]);
  });

  test("4.18's context mismatch stops before a throwing argument getter", () => {
    const root = relayRoot({ parent: 0 });
    const claim = claimOf(evaluationHex({
      invocation: sha(root), revisions: [["A", "11"], ["B", "11"], ["C", "11"]], context: reviewed(), requests: [], authentications: [],
    }), relayBasis(), root);
    const base = relayRecipient({ parent: 0, a: "11", b: "11" });
    const armed = () => new Proxy([], {
      get(t, k) {
        if (k === "length") throw new Error("an argument was read");
        return Reflect.get(t, k);
      },
    }) as never;
    const never = () => assert.fail("nothing is asked");
    const v = verifyClaim(claim, { ...base, args: armed }, { rosters: never, bodies: never, held: never, context: emptyContext() });
    assert.equal(v.r.ok, false);
    assert.deepEqual([v.meter.question.contexts, v.meter.question.negatives, v.meter.question.bindings], [1, 1, 0]);
    // With the matching context the argument getter is reached and its exception propagates unchanged.
    assert.throws(() => verifyClaim(claim, { ...base, args: armed }, { rosters: never, bodies: never, held: never, context: valueOf(reviewed()) }),
      /an argument was read/);
  });

  test("the original level guards stand, and 4.10 and 4.17 still run on ordinary routes", () => {
    const { o } = tool("connect01");
    const log: unknown[] = [];
    const call = (level: string, f: "basis" | "replay") => () => f === "basis"
      ? runBasis(o.selection(), o.args() as never, o.answers, o.candidates ?? [], level as never, false, null, o.table(log) as never,
        (o.assignments ?? []) as never, [], () => true, new ProduceWork())
      : runReplay(o.selection(), o.args() as never, o.answers, o.candidates ?? [], level as never, false, null, o.table(log) as never,
        (o.assignments ?? []) as never, [], () => true, emptyContext(), new RetainWork());
    for (const level of ["answer", "candidates"]) assert.throws(call(level, "basis"), TypeError, level);
    for (const level of ["answer", "candidates", "basis"]) assert.throws(call(level, "replay"), TypeError, level);
    assert.equal(call("basis", "basis")().outcome.ok, true);
    assert.equal(call("replay", "replay")().outcome.ok, true);
  });
});
