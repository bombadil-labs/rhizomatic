// Slice 3.64 (docs/alg2/3-64-ready.md), evidence 3: U and R of vectors/alg2/basis.md §2 run as programs
// and calculated from the published S, T and V; the Basis §3 probe-then-read; the probe-only fork of
// replay §3; coverage §12's five Withdraw steps as one program selecting every result; a probe before
// the pointers step of Inside; a probe after a correction's strict use; and an unavailable probe
// followed by an unconditional read. Each expectation is derived from the vectors before the witness
// runs; the derivations follow.
//
// Derivations recorded for the isolated Rust export:
//
// - U = R with "probe" for "read" (135 octets, eded0cae…). Its probe row for L with the key of q,
//   unknown qualification, projected to {} gives o = {()}, whatever the disposition: T (unavailable,
//   response null) and V (complete, digest of E) both give {()}; S (R, a covered miss) gives o = ∅.
// - Again (coverage §12 as one program): parameters k0 = {b, n}, k1 = {b, a}, k2 = {n, b}, k3 = {n, a},
//   k4 = {n} of the incoming key {role "negates", target Ref}; slots MA, AM, A bound to (M, A), (A, M),
//   (A); s0 = probe(MA, k0), s1 = read(AM, k1), s2 = read(MA, k2), s3 = probe(A, k3), s4 = read(A, k4).
//   By Ref the keys sort b, a, n, so the uses ask §6 questions 13,16,14,17 | 16,13,15,12 | 13,16,14,17 |
//   15,17 | 17: fifteen uses of six entries. First uses (pins) 13,16,14,17,15,12; first strict uses
//   (answers) 16,13,15,12,14,17. Pin calls per step 4,2,0,0,0; answer calls 0,4,2,0,0. First-use numbers
//   13→0, 16→1, 14→2, 17→3, 15→4, 12→5; the canonical table (name A before M, keys b, a, n) puts
//   16,15,17,13,12,14 at positions 0–5, so first-use entry e sits at table position [3,0,5,2,1,4][e].
//   Step 0 reports A at b, n then M at b, n: local demands 1,3,0,2 (385 octets, cae7c8dc…); step 3
//   reports A at a, n (243 octets, 7108ed22…); steps 1 and 2 give N, step 4 the empty set.
// - Withhold the response at 17: step 0 keeps its commitment; refuse incomplete at instructions[2].
//   Withhold the observation proof at 13 instead: refuse at instructions[0].
// - Inside-first (Inside with check = probe(u, pointers, seeds) before found): f's pointers entries at L
//   and R are pinned by the probe and delivered by the discovery's first batch: no second pin.
// - After a correction (Accord with a later probe of incoming {uses, Ref(f)} at u): the probe hits the
//   correction's strict entries; no callback; strict stays true.
// - Unconditional read after an unavailable probe (Ready's stores, revision 04): read(u, pointers,
//   wanted) of a and f refuses incomplete at instructions[1], even with rows supplied at R·f.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest, basisRequests } from "../src/basis.ts";
import { calculationField, calculationProbeUse, calculationUseKind, calculationUses } from "../src/calculation.ts";
import { demandAt } from "../src/demands.ts";
import { inspectReports, reportAt, reportsValue } from "../src/probe.ts";
import { linkPosition } from "../src/produce.ts";
import { checkProgram, runInstanceInstruction, runProbe, runShared, runStepKind } from "../src/program.ts";
import { sharedEntryFields, sharedUse, sharedUseCount } from "../src/shared.ts";
import { encodeValue } from "../src/value.ts";
import {
  a as A_REF, ar, author, bs, clean, COVERAGE, hex, HEADER_T, INCOMING_T, J, K, M, ma, mb, N, n, observation, OBSERVATION, pointer, POINTER_T, qHex,
  rec, receipt, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex, withdrawalEvidence, wrap,
} from "./hand.ts";
import { column as policyColumn, decl, opd, pinOf, program, store, type Call as PolicyCall } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { pairValue, selectionOf } from "./root-fixture.ts";
import { checkItem, E_RESP, produce, QD, R_PROGRAM, U_PROGRAM, type Inputs } from "./produce-fixture.ts";
import { PUBLISHED, Q_ARG, S_PUBLISHED, T_PUBLISHED, V_PUBLISHED } from "./basis-fixture.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { censusInputs } from "./census-fixture.ts";
import { surveyInputs } from "./survey-fixture.ts";
import { arrayItems, retain, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { claimOfItems, itemsOf } from "./accord-fixture.ts";
import { answersOf, verifyClaim } from "./reproduce-fixture.ts";
import { rColumn, rInputs } from "./retain-cases.ts";
import { offer as rowsOffer, stipulated as rowsStipulated, type Call, type Store } from "./rows-fixture.ts";
import { holdAt, qPtr, pointersResp, readyInputs, splitInputs, storesAt, tableOf as readyTable, wantedHex, D_T, I_T as READY_I_T, P_T as READY_P_T } from "./ready-fixture.ts";
import { columnsOf as insideColumns, INSIDE_OP, insideInputs, storesOf as insideStores, tableOf as insideTable, W, qPtr as insidePtr, L9, R9 } from "./inside-fixture.ts";
import { echoes, ECHOES_PARAMS, I_T, P_T } from "./echoes-fixture.ts";
import { ACCORD_RULE, accordInputs, correctOf, OUTPUTS as ACCORD_OUTPUTS, PARAMS as ACCORD_PARAMS } from "./accord-fixture.ts";
import { L0, qIn as rowsQIn, REF as ROWS_REF } from "./rows-fixture.ts";

const UNKNOWN = "02";
const bytesOf = (v: Parameters<typeof encodeValue>[0]) => hex(encodeValue(v).bytes);

// ---------------------------------------------------------------------------------------------
// Basis §2: U and R

/** One L column for U or R at q: K's receipt (unavailable for T), J established silent, unknown qualification. */
function uColumn(form: "T" | "V") {
  return (log: unknown[]) => {
    const s = store();
    const z = wrap(K, COVERAGE, receipt(QD, UNKNOWN, form === "T" ? null : sha(E_RESP)));
    const ob = wrap(J, OBSERVATION, observation(QD, K, "32", [sha(z)]));
    const silent = wrap(K, OBSERVATION, observation(QD, J, "05", []));
    s.pins.set(QD, () => [pinOf(K, J, sha(ob)), pinOf(J, K, sha(silent))]);
    for (const body of [z, ob, silent]) s.held.set(sha(body), () => ({ bodies: [body], proofs: [author(body)] }));
    s.answers.set(QD, () => {
      throw new Error("a probe never asks for an answer");
    });
    return [declared(policyColumn("L", { source: "53", revision: "01", boundary: "50" }, s, log as PolicyCall[]))];
  };
}
const uInputs = (form: "T" | "V"): Inputs => ({
  selection: () => selectionOf(U_PROGRAM, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"], level: "basis", table: uColumn(form),
  assignments: [["s", [0]]],
});
const O_ONE = clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1") + ar("0d", ar("0e", "80")) + ar("80"));
const O_NONE = clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1") + ar("0d", ar("0e", "80")) + "80");

describe("Basis §2: U from bytes, T and V by production and calculation", () => {
  test("U checks and runs; T (unavailable) and V (complete) are produced byte for byte; no answer callback", () => {
    assert.equal(checkProgram(unhex(U_PROGRAM)).ok, true);
    for (const [form, published, digest] of [["T", T_PUBLISHED, PUBLISHED.t], ["V", V_PUBLISHED, PUBLISHED.v]] as const) {
      const p = produce(uInputs(form));
      const b = checkItem(p.r, digest.octets, digest.digest);
      void b;
      assert.equal(hex(unhex(clean(published))), clean(published));
      assert.ok(!(p.log as PolicyCall[]).some((c) => c.kind === "answer"), `${form}: a probe never reaches the answer route`);
      const req = basisRequest(b, 0);
      assert.equal(req.response.form, form === "T" ? "unavailable" : "commitment");
    }
  });
  test("calculation of S, T and V: o = ∅ for S, {()} for both T and V from different inputs; the §4 substitutions fail", () => {
    const R = graphOf(R_PROGRAM, []);
    const U = graphOf(U_PROGRAM, []);
    const s = calculated(clean(S_PUBLISHED), R);
    assert.equal(bytesOf(calculationField(s, "outputs", 0)), O_NONE);
    for (const published of [T_PUBLISHED, V_PUBLISHED]) {
      const c = calculated(clean(published), U);
      assert.equal(bytesOf(calculationField(c, "outputs", 0)), O_ONE);
      assert.equal(calculationUses(c), 1);
      assert.equal(calculationUseKind(c, 0), "probe");
    }
    assert.equal(calculationProbeUse(calculated(clean(T_PUBLISHED), U), 0).form, "unavailable");
    assert.equal(calculationProbeUse(calculated(clean(V_PUBLISHED), U), 0).form, "commitment");
    // §4: S's response field in V is surplus to a probe; V's in S cannot serve a strict use; T and V
    // under R fail too: a demanded strict read admits no digest or null.
    const field = (h: string) => arrayItems(arrayItems(arrayItems(clean(h))[9]!)[0]!)[5]!;
    const swap = (h: string, f: string) => {
      const items = arrayItems(clean(h));
      const reqs = arrayItems(items[9]!);
      const e = arrayItems(reqs[0]!);
      e[5] = f;
      reqs[0] = ar(...e);
      items[9] = ar(...reqs);
      return ar(...items);
    };
    assert.equal(stage(swap(V_PUBLISHED, field(S_PUBLISHED)), U), "fail", "the probe alone cannot justify the rows");
    assert.equal(stage(swap(S_PUBLISHED, field(V_PUBLISHED)), R), "inputs", "a strict-only program admits no digest at 4.11");
    // With the program of S changed to R but T's response kept, 4.11 refuses as before.
    assert.equal(stage(swap(S_PUBLISHED, "f6"), R), "inputs");
  });
});

// ---------------------------------------------------------------------------------------------
// Basis §3: probe first, then a strict read of the same input

const PR_PROGRAM = (select: "both" | "probe") => clean(program({
  params: [decl.param("r", "relation", ar("0d", ar("0e", ar(ar(tx("ref"), "06")))))],
  slots: [decl.slot("s")],
  instructions: [decl.ins("p", ar(tx("probe"), tx("s"), tx("body"), opd("r"))), decl.ins("x", ar(tx("read"), tx("s"), tx("body"), opd("r")))],
  outputs: select === "both"
    ? [decl.out("reports", ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", REF_KEY_T], ["qualification", "02"])), opd("p", "rows")),
      decl.out("rows", ar("0d", rec(["key", REF_KEY_T], ["value", HEADER_T])), opd("x", "rows"))]
    : [decl.out("reports", ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", REF_KEY_T], ["qualification", "02"])), opd("p", "rows")),
      decl.out("rows", ar("0d", rec(["key", REF_KEY_T], ["value", HEADER_T])), opd("x", "rows"))],
}));

/** One L column at q: K's complete receipt of E, J established silent, E in the local cache. */
function eColumn() {
  return (log: unknown[]) => {
    const s = store();
    const z = wrap(K, COVERAGE, receipt(QD, UNKNOWN, sha(E_RESP)));
    const ob = wrap(J, OBSERVATION, observation(QD, K, "32", [sha(z)]));
    s.pins.set(QD, () => [pinOf(K, J, sha(ob))]);
    for (const body of [z, ob]) s.held.set(sha(body), () => ({ bodies: [body], proofs: [author(body)] }));
    s.answers.set(QD, () => ({ response: unhex(E_RESP), candidates: [] }));
    return [declared(policyColumn("L", { source: "53", revision: "01", boundary: "50" }, s, log as PolicyCall[]))];
  };
}

describe("Basis §3: probe then strict read of the same input", () => {
  test("both selected: one entry with the pair, two uses at separate instructions; the probe gives one row, the read zero", () => {
    const o: Inputs = { selection: () => selectionOf(PR_PROGRAM("both"), []), args: () => [["r", pairValue(Q_ARG)]], answers: ["reports", "rows"], level: "basis", table: eColumn(), assignments: [["s", [0]]] };
    const p = produce(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    assert.equal(basisRequests(p.r.basis!), 1);
    assert.equal(basisRequest(p.r.basis!, 0).response.form, "rows");
    const run = p.r.outcome.run!;
    const shared = runShared(run);
    assert.deepEqual([0, 1].map((u) => [sharedUse(shared, u).step, sharedUse(shared, u).kind, sharedUse(shared, u).entry]), [[0, "probe", 0], [1, "read", 0]]);
    assert.equal(inspectReports(runProbe(run, 0).reports).rows, 1);
    const x = runInstanceInstruction(run, 0, 1);
    assert.ok(x.executed && x.read !== null);
    assert.deepEqual((p.log as PolicyCall[]).map((c) => c.kind), ["pins", "lookup", "lookup", "answer"], "pins at the probe, the answer at the read");
    assert.equal(stage(hex(encodeBasis(p.r.basis!)), graphOf(PR_PROGRAM("both"), [])), "pass");
  });
  test("the probe alone selected: the entry carries only the digest, even with E in the local cache", () => {
    const o: Inputs = { selection: () => selectionOf(PR_PROGRAM("probe"), []), args: () => [["r", pairValue(Q_ARG)]], answers: ["reports"], level: "basis", table: eColumn(), assignments: [["s", [0]]] };
    const p = produce(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const q = basisRequest(p.r.basis!, 0).response;
    assert.ok(q.form === "commitment");
    assert.equal(hex(q.commitment), sha(E_RESP));
    assert.ok(!(p.log as PolicyCall[]).some((c) => c.kind === "answer"), "never asked even though E is held");
  });
});
import { basisBytes as encodeBasisBytes } from "../src/basis.ts";
const encodeBasis = encodeBasisBytes;

// ---------------------------------------------------------------------------------------------
// Replay §3: the probe-only fork

const U_INPUTS = (table: RetainInputs["table"]): RetainInputs => ({ ...rInputs(table), selection: () => selectionOf(U_PROGRAM, []) });

describe("Replay §3: U in place of R, strict false and the digest retained", () => {
  test("the probe needs neither H nor A; a strict fork needs both; H and A under the original coverage let the read succeed", () => {
    // The probe-only claim: produced and verified with no answer at all.
    const u = retain(U_INPUTS(rColumn("L", {})));
    assert.ok(u.r.outcome.ok, refusal(u.r.outcome));
    const items = itemsOf(u);
    const req = arrayItems(arrayItems(arrayItems(items.evaluation)[6]!)[0]!);
    assert.equal(req[3], "f4", "strict false");
    assert.equal(basisRequest(u.r.basis!, 0).response.form, "commitment");
    assert.ok(!(u.log as { kind?: string }[]).some((c) => c.kind === "answer"));
    // Verification: the recipient holds only the probe's evidence (no H, no A).
    const v = verifyClaim(claimOfItems(items), U_INPUTS(rColumn("L", {})) as never, {
      rosters: (_c, q) => (q === clean(QQ()) ? ROSTER() : null), bodies: COLLECTION, held: () => { throw new Error("no delivery for a probe"); },
    });
    assert.equal(v.r.ok, true);
    assert.deepEqual(answersOf(v.log), []);
    // A fresh strict run with only the probe's evidence refuses at the strict instruction.
    const noRows = retain(rInputs(rColumnWithout()));
    assert.equal(refusal(noRows.r.outcome), 'incomplete [["instructions",0]]');
    // H and A under the original exact coverage: the strict read succeeds.
    const withRows = retain(rInputs(rColumn("L", {})));
    assert.ok(withRows.r.outcome.ok);
  });
});
// The coverage of replay §2 as rColumn lists it: the roster and the bodies, without H's delivery.
import { Q as QQ_HEX, O_REF, C_REF, O_BODY, C_BODY, Y, X } from "./replay-fixture.ts";
const QQ = () => QQ_HEX;
const ROSTER = () => [pinOf(K, J, O_REF)];
const COLLECTION = (ref: string) => (ref === O_REF ? [O_BODY] : ref === C_REF ? [C_BODY] : null);
function rColumnWithout() {
  return (log: unknown[]) => rColumn("L", {})(log).map((c) => ({
    ...c, answer: () => ({ response: null, candidates: [] }),
  }));
}
void Y;
void X;

// ---------------------------------------------------------------------------------------------
// Coverage §12: the five Withdraw steps as one program

const RT = INCOMING_T.rt;
const neg = (t: string) => ar(tx("negates"), tg.ref(t));
const NEG_EMPTY = response(RT, POINTER_T, []);
const ROW_N = row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)));
const ROW_D = row(neg(n), pointer(null, 0, ROWS_M(), "negates", tg.ref(n)));
function ROWS_M() { return MREF; }
import { m as MREF } from "./hand.ts";
const ONLY_N = response(RT, POINTER_T, [ROW_N]);
const ONLY_D = response(RT, POINTER_T, [ROW_D]);
const qW = (c: "M" | "A", t: string, rev: string) => clean(qHex(c === "M" ? "4d" : "41", rev, "01", null, "incoming", RT, neg(t)));
const SIX: Record<number, { readonly c: "M" | "A"; readonly t: string }> = {
  12: { c: "M", t: ma }, 13: { c: "M", t: mb }, 14: { c: "M", t: n }, 15: { c: "A", t: ma }, 16: { c: "A", t: mb }, 17: { c: "A", t: n },
};
const qSix = (i: number) => qW(SIX[i]!.c, SIX[i]!.t, SIX[i]!.c === "M" ? "02" : "01");
const answerSix = (i: number) => (i === 13 ? ONLY_N : NEG_EMPTY);
const FILE = withdrawalEvidence();
const USES: readonly (readonly number[])[] = [[13, 16, 14, 17], [16, 13, 15, 12], [13, 16, 14, 17], [15, 17], [17]];
const FIRST = [13, 16, 14, 17, 15, 12];
const FIRST_STRICT = [16, 13, 15, 12, 14, 17];
const CANONICAL = [16, 15, 17, 13, 12, 14];
const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const REPORT_T = ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", RT], ["qualification", "02"]));
const rel = (rows: readonly (readonly [string, string])[]) => clean(HEAD + REPORT_T + ar(...rows.map(([c, t]) => ar(tx(c), tx("complete"), neg(t), tx("none-observed")))));
const STEP0 = rel([["A", mb], ["A", n], ["M", mb], ["M", n]]);
const STEP3 = rel([["A", ma], ["A", n]]);
const Q_T = ar("0d", RT);
const V_T = ar("0d", rec(["key", RT], ["value", POINTER_T]));
const keysHex = (...ts: string[]) => ar(Q_T, ar(...[...ts].sort((x, y) => Buffer.compare(unhex(x), unhex(y))).map(neg)));
const AGAIN = clean(program({
  params: ["k0", "k1", "k2", "k3", "k4"].map((k) => decl.param(k, "relation", Q_T)),
  slots: [decl.slot("MA"), decl.slot("AM"), decl.slot("A")],
  instructions: [
    decl.ins("s0", ar(tx("probe"), tx("MA"), tx("incoming"), opd("k0"))),
    decl.ins("s1", ar(tx("read"), tx("AM"), tx("incoming"), opd("k1"))),
    decl.ins("s2", ar(tx("read"), tx("MA"), tx("incoming"), opd("k2"))),
    decl.ins("s3", ar(tx("probe"), tx("A"), tx("incoming"), opd("k3"))),
    decl.ins("s4", ar(tx("read"), tx("A"), tx("incoming"), opd("k4"))),
  ],
  outputs: [decl.out("r0", REPORT_T, opd("s0", "rows")), decl.out("r1", V_T, opd("s1", "rows")), decl.out("r2", V_T, opd("s2", "rows")),
    decl.out("r3", REPORT_T, opd("s3", "rows")), decl.out("r4", V_T, opd("s4", "rows"))],
}));

interface Withdraw { readonly withholdResponse?: number; readonly withholdProof?: number; readonly restore?: boolean }
function withdrawStores(o: Withdraw): { M: Store; A: Store } {
  const S = { M: { pins: new Map(), held: new Map(), answers: new Map() } as Store, A: { pins: new Map(), held: new Map(), answers: new Map() } as Store };
  for (const i of [12, 13, 14, 15, 16, 17]) {
    const s = SIX[i]!.c === "M" ? S.M : S.A;
    if (o.restore && SIX[i]!.c === "A") {
      const q = qW("A", SIX[i]!.t, "02");
      const resp = SIX[i]!.t === n ? ONLY_D : NEG_EMPTY;
      rowsOffer(s, q, rowsStipulated(q, resp), resp, SIX[i]!.t === n ? [M] : []);
      continue;
    }
    const q = qSix(i);
    const st = rowsStipulated(q, answerSix(i));
    const fo = FILE.observations.get(q)!;
    const fz = FILE.receipts.get(sha(st.z))!;
    s.pins.set(q, () => [{ issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(st.pin) } }]);
    s.held.set(sha(fo), () => ({ bodies: [fo], proofs: o.withholdProof === i ? [] : [FILE.proofs.get(st.pin)!] }));
    s.held.set(sha(fz), () => ({ bodies: [fz], proofs: [FILE.proofs.get(sha(st.z))!] }));
    s.answers.set(q, () => ({ response: o.withholdResponse === i ? null : unhex(answerSix(i)), candidates: i === 13 ? [N] : [] }));
  }
  return S;
}
import { column as rowsColumn, type Holdings } from "./rows-fixture.ts";
const H = (source: string, rev: string): Holdings => ({ source, rev, boundary: "01", holds: [], signs: {} });
function againInputs(o: Withdraw = {}): RetainInputs {
  const S = withdrawStores(o);
  const args: [string, string][] = [["k0", keysHex(mb, n)], ["k1", keysHex(mb, ma)], ["k2", keysHex(n, mb)], ["k3", keysHex(n, ma)], ["k4", keysHex(n)]];
  return {
    selection: () => selectionOf(AGAIN, []),
    args: () => args.map(([k, h]) => [k, valueOf(h)] as const),
    answers: ["r0", "r1", "r2", "r3", "r4"],
    candidates: [],
    table: (log) => [declared(rowsColumn("M", H("4d", "02"), S.M, log as Call[], { on: false })), declared(rowsColumn("A", H("41", o.restore ? "02" : "01"), S.A, log as Call[], { on: false }))],
    assignments: [["MA", [0, 1]], ["AM", [1, 0]], ["A", [1]]],
  };
}
const numberOf = (q: string) => Number(Object.entries(SIX).find(([, x]) => qW(x.c, x.t, x.c === "M" ? "02" : "01") === q)?.[0] ?? -1);

describe("coverage §12 as one program: fifteen uses of six entries, every result selected", () => {
  test("by hand first: the §12 checks; then the run: uses, entries, callbacks, aliases, reports and reads", () => {
    // The published concatenations, from the hand q bytes.
    assert.deepEqual([unhex(USES.flat().map(qSix).join("")).length, sha(USES.flat().map(qSix).join(""))], [1695, "e61cb6d62f7d7d917e52ee361941c62fdad2026b05b2e53b4b75e2083f54972c"]);
    assert.deepEqual([unhex(FIRST.map(qSix).join("")).length, sha(FIRST.map(qSix).join(""))], [678, "af4a655593a45c0c1849b105331971779909aa17cdf472a1cbdbeb92aab554de"]);
    assert.deepEqual([unhex(FIRST_STRICT.map(qSix).join("")).length, sha(FIRST_STRICT.map(qSix).join(""))], [678, "c5d0f8fba78eff41eb9be1213b447cadf16446997fb938d430428bda36852423"]);
    assert.deepEqual([unhex(STEP0).length, sha(STEP0)], [385, "cae7c8dc71370fbd14667272b72936c957ee6326948449985bb53d106da71c54"]);
    assert.deepEqual([unhex(STEP3).length, sha(STEP3)], [243, "7108ed22a0a16426d2e9cb73bb6f11709103aca794e41a91f7894ef36d10aa96"]);
    const p = retain(againInputs());
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const run = p.r.outcome.run;
    const shared = runShared(run);
    assert.equal(sharedUseCount(shared), 15);
    const uses: number[] = [];
    for (let u = 0; u < 15; u += 1) uses.push(numberOf(hex(encodeRequestOf(sharedEntryFields(shared, sharedUse(shared, u).entry).request))));
    assert.deepEqual(uses, USES.flat());
    assert.deepEqual([0, 1, 2, 3, 4].map((t) => runStepKind(run, t)), ["probe", "read", "read", "probe", "read"]);
    // Callbacks: pins in first-use order, answers in first-strict order, none for steps 3 and 4.
    const log = p.log as Call[];
    assert.deepEqual(log.filter((c) => c.kind === "pins").map((c) => numberOf(c.arg)), FIRST);
    assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => numberOf(c.arg)), FIRST_STRICT);
    // First-use numbers versus canonical positions.
    for (let e = 0; e < 6; e += 1) assert.equal(linkPosition(p.r.links!, e), CANONICAL.indexOf(FIRST[e]!), `entry ${e}`);
    // Step results.
    const r = itemsOf(p);
    void r;
    assert.equal(hex(encodeValue(reportsValue(runProbe(run, 0).reports)).bytes), STEP0);
    assert.equal(hex(encodeValue(reportsValue(runProbe(run, 3).reports)).bytes), STEP3);
    assert.deepEqual([0, 1, 2, 3].map((u) => reportAt(runProbe(run, 0).reports, u).demand), [1, 3, 0, 2], "result order leads to demands 1,3,0,2");
    // Step 3's first report (A at a) leads to the entry step 1 already answered strictly: a completed miss.
    const e15 = runProbe(run, 3).entries[0]!;
    assert.equal(numberOf(hex(encodeRequestOf(sharedEntryFields(shared, e15).request))), 15);
    assert.equal(sharedEntryFields(shared, e15).demand.mode, "strict", "the entry keeps its strict use");
    assert.equal(demandAt(runProbe(run, 3).demands, 0).mode, "probe", "the probe use keeps only the report");
    // Offline: the claim verifies; answers in first strict order by table position.
    const v = verifyClaim(claimOfItems(itemsOf(p)), againInputs() as never, transportAgain(itemsOf(p).evaluation));
    assert.equal(v.r.ok, true);
    assert.deepEqual(answersOf(v.log), FIRST_STRICT.map((i) => CANONICAL.indexOf(i)));
    // Calculation from the transported Basis: the same fifteen uses, probes as probe uses.
    const c = calculated(itemsOf(p).basis, graphOf(AGAIN, []));
    assert.equal(calculationUses(c), 15);
    assert.deepEqual(Array.from({ length: 15 }, (_, u) => calculationUseKind(c, u)), [..."pppp", ..."rrrr", ..."rrrr", ..."pp", "r"].map((x) => (x === "p" ? "probe" : "read")));
  });
  test("withhold the empty response at 17: step 0 keeps its commitment; incomplete at step 2; the proof at 13: refused at step 0", () => {
    assert.equal(refusal(retain(againInputs({ withholdResponse: 17 })).r.outcome), 'incomplete [["instructions",2]]');
    assert.equal(refusal(retain(againInputs({ withholdProof: 13 })).r.outcome), 'incomplete [["instructions",0]]');
  });
  test("Restore with fresh pins: step 2 has N and D, step 4 only D; step 0's reports unchanged", () => {
    const p = retain(againInputs({ restore: true }));
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const run = p.r.outcome.run;
    const v = (k: number) => {
      const x = runInstanceInstruction(run, 0, k);
      assert.ok(x.executed);
      return hex(encodeValue(x.value).bytes);
    };
    assert.equal(v(2), clean(response(RT, POINTER_T, [ROW_N, ROW_D])));
    assert.equal(v(4), clean(ONLY_D));
    assert.equal(v(0), STEP0);
  });
});
import { encodeRequest as encodeRequestOf } from "../src/request.ts";
import { transport } from "./reproduce-fixture.ts";
function transportAgain(evaluation: string) {
  const S = withdrawStores({});
  const t = transport([S.M, S.A], ["M", "A"], evaluation);
  return { rosters: t.rosters, bodies: t.bodies, held: t.held };
}

// ---------------------------------------------------------------------------------------------
// A probe before the pointers step of Inside; a probe after a correction's strict use;
// an unavailable probe followed by an unconditional read

const INSIDE_FIRST = clean(program({
  params: ECHOES_PARAMS, slots: [decl.slot("u")],
  instructions: [decl.ins("check", ar(tx("probe"), tx("u"), tx("pointers"), opd("seeds"))), decl.ins("found", INSIDE_OP),
    decl.ins("distinct", ar(tx("project"), opd("found", "rows"), ar(tx("record"), ar(ar(tx("ref"), ar(tx("field"), ar(tx("row")), tx("ref")))))))],
  outputs: [decl.out("citing", I_T, opd("distinct", "rows")), decl.out("citations", P_T, opd("found", "rows")),
    decl.out("reports", ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", REF_KEY_T], ["qualification", "02"])), opd("check", "rows"))],
}));

// Independent of work counters, count actual indexed reads through the end of each run.
// For U uses of E entries the stepper reads one entry per hit (U − E) and sealState
// reads all E. Sealing also reads the entry log three times (counts, inverse links,
// copy) and the other logs once. The strict table is read once per implied-row check.
// Split checks 2 entries then 3. Inside adds 26 strict uses to the two probes. Seeding
// both a and f adds two probes, with the same four visits and five exposed positions.
// The second seed's upgrade now has earlier strict entries it could mistakenly scan.
for (const [name, input, uses, implied] of [
  // Census upgrades both all entries. Survey then adds eight strict pointers entries
  // and checks them together with those two. Its two remaining probes never upgrade.
  ["Census", censusInputs(), 4, 2],
  ["Survey", surveyInputs(), 22, 2 + 10],
  ["Ready", readyInputs(), 6, 2],
  ["Split", splitInputs(), 10, 2 + 3],
  ["Inside-first", insideInputs({ program: INSIDE_FIRST, answers: ["citing", "reports"] }), 2 + 26, 26],
  ["Inside-both", insideInputs({ program: INSIDE_FIRST, answers: ["citing", "reports"], seeds: ["a", "f"] }), 4 + 26, 26],
] as const) {
  test(name + ": no scan of earlier uses through delivery and sealing", (t) => {
    const reads = { step: 0, kind: 0, demand: 0, entry: 0, byFirstUse: 0, byFirstStrictUse: 0 };
    const watch = (a: unknown[], name: keyof typeof reads) => new Proxy(a, {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) reads[name]++;
        return Reflect.get(target, key, receiver);
      },
    });
    // Wrap only the two Stepper records at creation. Positive counts for every array
    // below check that a change of layout cannot silently disable the guard.
    const freeze = Object.freeze;
    const guard = t.mock.method(Object, "freeze", (value: unknown) => {
      if (typeof value !== "object" || value === null) return freeze(value);
      if ("byFirstUse" in value && "byFirstStrictUse" in value &&
          Array.isArray(value.byFirstUse) && Array.isArray(value.byFirstStrictUse)) {
        return freeze({ ...value, byFirstUse: watch(value.byFirstUse, "byFirstUse"),
          byFirstStrictUse: watch(value.byFirstStrictUse, "byFirstStrictUse") });
      }
      if (!("step" in value) || !("kind" in value) || !("demand" in value) || !("entry" in value) ||
          !Array.isArray(value.step) || !Array.isArray(value.kind) ||
          !Array.isArray(value.demand) || !Array.isArray(value.entry)) return freeze(value);
      return freeze({ ...value, step: watch(value.step, "step"), kind: watch(value.kind, "kind"),
        demand: watch(value.demand, "demand"), entry: watch(value.entry, "entry") });
    });
    try {
      const p = retain(input);
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      assert.equal(sharedUseCount(runShared(p.r.outcome.run)), uses);
    } finally {
      guard.mock.restore();
    }
    assert.deepEqual(reads, {
      step: uses, kind: uses, demand: uses, entry: 3 * uses, byFirstUse: uses, byFirstStrictUse: implied,
    });
  });
}

describe("a probe before Inside's pointers step, a probe after a correction, an unconditional read after unavailable", () => {
  test("Inside-first: f's pointers entries are pinned by the probe and delivered by the discovery's first batch, never pinned again", () => {
    // A designated output must be marked by the answer's demand, so reports is an answer here.
    const o = { ...insideInputs({ program: INSIDE_FIRST, answers: ["citing", "reports"], candidates: ["citations"] }) };
    const p = retain(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const log = p.log as Call[];
    const pf = [insidePtr(W, L9, "f"), insidePtr(W, R9, "f")];
    assert.deepEqual(log.filter((c) => pf.includes(c.arg)).map((c) => `${c.route} ${c.kind}`), ["L pins", "R pins", "L answer", "R answer"]);
    const items = itemsOf(p);
    // Both entries strict: the discovery's use is strict.
    const reqs = arrayItems(arrayItems(items.evaluation)[6]!).map((q) => arrayItems(q)[3]);
    assert.ok(reqs.every((f) => f === "f5"));
    assert.equal(stage(items.basis, graphOf(INSIDE_FIRST, [])), "pass");
    assert.equal(verifyClaim(claimOfItems(items), o as never, transportInside(items.evaluation)).r.ok, true);
    // Inside a discovery a strict use still needs its pair: each entry's pair replaced by its digest
    // (an incoming miss and f's pointers entry at L, which the probe also used) fails the calculation.
    const count = arrayItems(arrayItems(items.basis)[9]!).length;
    const edit = (i: number) => {
      const all = arrayItems(items.basis);
      const rs = arrayItems(all[9]!);
      const e = arrayItems(rs[i]!);
      // The digest of the standalone response this embedded pair carries.
      const standaloneHex = clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1")) + e[5]!.slice(2);
      e[5] = "5820" + sha(standaloneHex);
      rs[i] = ar(...e);
      all[9] = ar(...rs);
      return ar(...all);
    };
    for (const i of [0, count - 1]) assert.equal(stage(edit(i), graphOf(INSIDE_FIRST, [])), "fail", `entry ${i}`);
  });
  test("after a correction: the probe hits the correction's strict incoming entries; no callback, strict stays true", () => {
    const keys = ar(Q_T, ar(ar(tx("uses"), tg.ref(ROWS_REF.f!))));
    const prog = clean(program({
      params: [...ACCORD_PARAMS(), decl.param("keys", "relation", Q_T)], slots: [decl.slot("u")],
      instructions: [decl.ins("fix", correctOf(ACCORD_RULE())), decl.ins("seen", ar(tx("probe"), tx("u"), tx("incoming"), opd("keys")))],
      outputs: [...ACCORD_OUTPUTS, decl.out("seen", REPORT_Q_T, opd("seen", "rows"))],
    }));
    const base = accordInputs({ program: prog });
    const o: RetainInputs = { ...base, args: () => [...base.args(), ["keys", valueOf(keys)] as const], answers: ["keep", "seen"], candidates: ["causes", "decisions"] };
    const p = retain(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const log = p.log as Call[];
    const q = [rowsQIn(L0, "uses", ROWS_REF.f!)];
    assert.equal(log.filter((c) => q.includes(c.arg) && c.kind === "pins").length, 1, "pinned once, by the correction");
    const run = p.r.outcome.run;
    const t = [0, 1].find((s) => runStepKind(run, s) === "probe")!;
    const pr = runProbe(run, t);
    assert.equal(inspectReports(pr.reports).rows, 2);
    const shared = runShared(run);
    assert.equal(sharedEntryFields(shared, pr.entries[0]!).demand.mode, "strict");
    const items = itemsOf(p);
    assert.ok(arrayItems(arrayItems(items.evaluation)[6]!).every((x) => arrayItems(x)[3] === "f5"));
    assert.equal(stage(items.basis, graphOf(prog, [])), "pass");
  });
  test("unconditional read after an unavailable probe: incomplete at instructions[1], even with rows supplied at R·f", () => {
    const prog = clean(program({
      params: [decl.param("wanted", "relation", READY_I_T)], slots: [decl.slot("u")],
      instructions: [decl.ins("check", ar(tx("probe"), tx("u"), tx("pointers"), opd("wanted"))), decl.ins("fetch", ar(tx("read"), tx("u"), tx("pointers"), opd("wanted")))],
      outputs: [decl.out("found", READY_P_T, opd("fetch", "rows")), decl.out("reports", D_T, opd("check", "rows"))],
    }));
    const R4 = holdAt("04").R;
    const vary = (s: Record<string, Store>) => {
      // R's evidence at f still reports unavailable, but an answer with rows is on offer.
      const q = qPtr(R4, "f");
      const ev = rowsStipulated(q, null);
      rowsOffer(s.R!, q, ev, pointersResp(holdAt("04").L, "f"), []);
    };
    const p = retain({ ...readyInputs({ program: prog, vary }), answers: ["found", "reports"], candidates: [] });
    assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",1]]');
    void storesAt;
    void readyTable;
    void wantedHex;
  });
});
const REPORT_Q_T = ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", RT], ["qualification", "02"]));
function transportInside(evaluation: string) {
  const s = insideStores();
  const t = transport([s.L, s.R], ["L", "R"], evaluation);
  return { rosters: t.rosters, bodies: t.bodies, held: t.held };
}
void insideColumns;
void insideTable;
void echoes;
void A_REF;
void bs;
