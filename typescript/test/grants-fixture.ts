// Hand fixtures for slice 3.48 (docs/alg2/3-48-program-grants.md): Permit of vectors/alg2/replay.md
// §20, its variations and the private controls. Every program item is assembled here by the hand
// encoders of ./hand.ts and ./policy-fixture.ts from the notation that §20 prints; no witness code
// builds an expected value. The grants, seeds, roles and keys are hand-built typed pairs.

import { ar, bs, hex, J, K, REF_KEY_T, rec, sha, tx, unhex, HEADER_T } from "./hand.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";

export { ar, bs, hex, J, K, sha, tx, unhex };

// ---------------------------------------------------------------------------------------------
// Types (§20): I, R, G, B and T in chapter 05 field order.

export const I_T = ar("0d", rec(["ref", "06"]));
export const R_T = ar("0d", rec(["role", "02"]));
export const G_ROW = rec(["ref", "06"], ["sourceSigners", ar("0d", "07")], ["target", "06"]);
export const G_T = ar("0d", G_ROW);
export const B_T = ar("0d", rec(["key", REF_KEY_T], ["value", HEADER_T]));
export const T_T = ar("0d", rec(["disposition", "02"], ["effective", "00"], ["source", "06"], ["target", "06"]));

// ---------------------------------------------------------------------------------------------
// Expressions

export const EXISTS = (A: string, E: string, F: string, predicate: string) => ar(tx("exists"), A, E, F, predicate);
export const FALSE = X.literal("00", "f4");
export const TRUE = X.literal("00", "f5");
const rowField = (name: string) => X.field(X.row, name);
const gField = (name: string) => X.field(rowField("g"), name);
const pairField = (name: string) => X.field(rowField("pair"), name);

/** Test 0's predicate: g.target = pair.target and wanted ∈ g.sourceSigners. */
export const GRANT_PREDICATE = (signer = X.param("wanted")) =>
  X.bin("and", X.bin("eq", gField("target"), pairField("target")), X.bin("member", signer, gField("sourceSigners")));
/** The first exists: A grants, E row.source, F row.ref. */
export const GRANT_EXISTS = (o: { A?: string; E?: string; F?: string; predicate?: string } = {}) =>
  EXISTS(o.A ?? opd("grants"), o.E ?? rowField("source"), o.F ?? rowField("ref"), o.predicate ?? GRANT_PREDICATE());
/** The second exists: A headers.rows, E row.source, F row.key.ref, predicate g.value.author = inspect. */
export const HEADER_EXISTS = (o: { A?: string; predicate?: string } = {}) =>
  EXISTS(o.A ?? opd("headers", "rows"), rowField("source"), X.field(rowField("key"), "ref"),
    o.predicate ?? X.bin("eq", X.field(gField("value"), "author"), X.param("inspect")));

export interface PermitOptions {
  /** Test 0's expression, in place of the first exists. */
  readonly test0?: string;
  /** The second exists, in place of the default. */
  readonly second?: string;
  /** Exchange the declarations of headers and fix. */
  readonly swap?: boolean;
  /** Instructions inserted before fix. */
  readonly before?: readonly string[];
  /** Instructions appended after fix. */
  readonly after?: readonly string[];
  /** Imports. */
  readonly imports?: readonly string[];
}

/** The rule of fix. */
export const permitRule = (o: PermitOptions = {}) => ar(
  ar(
    ar(o.test0 ?? GRANT_EXISTS(), tx("suppress")),
    ar(X.bin("and", FALSE, o.second ?? HEADER_EXISTS()), tx("dispute")),
  ),
  tx("ignore"),
);
export const correctOf = (rule: string) => ar(tx("correct"), opd("D"), tx("u"), opd("roles"), tx("u"), tx("u"), rule);
export const PARAMS = [
  decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("keys", "relation", I_T),
  decl.param("grants", "relation", G_T), decl.param("wanted", "value", "07"), decl.param("inspect", "value", "07"),
  decl.param("idle", "value", "00"),
];
export const OUTPUTS = [
  decl.out("keep", I_T, opd("fix", "survivors")), decl.out("decisions", T_T, opd("fix", "decisions")), decl.out("seen", B_T, opd("headers", "rows")),
];
export const HEADERS = decl.ins("headers", ar(tx("read"), tx("u"), tx("body"), opd("keys")));

/** Permit of §20, or one of its variations. */
export function permit(o: PermitOptions = {}): string {
  const fix = decl.ins("fix", correctOf(permitRule(o)));
  const body = o.swap ? [fix, HEADERS] : [HEADERS, ...(o.before ?? []), fix, ...(o.after ?? [])];
  return program({ params: PARAMS, slots: [decl.slot("u")], imports: o.imports ?? [], instructions: body, outputs: OUTPUTS });
}
export const PERMIT = permit();
export const PERMIT_OCTETS = 857;
export const PERMIT_PIN = "538676713fce715cd1a188864b0f5b2e29efa0579696e591a03cef96ad09c313";

/** Two calls to the same child with independent grant relations. */
const JUDGE_PARAMS = [decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("grants", "relation", G_T), decl.param("wanted", "value", "07")];
export const JUDGE = program({
  params: JUDGE_PARAMS, slots: [decl.slot("u")],
  instructions: [decl.ins("fix", ar(tx("correct"), opd("D"), tx("u"), opd("roles"), tx("u"), tx("u"), ar(ar(ar(GRANT_EXISTS(), tx("suppress"))), tx("ignore"))))],
  outputs: [decl.out("survivors", I_T, opd("fix", "survivors"))],
});
const judgeCall = (grants: string) => call("judge",
  [arg("D", "relation", opd("D")), arg("roles", "relation", opd("roles")), arg("grants", "relation", opd(grants)), arg("wanted", "value", X.param("wanted"))],
  [src("u", "u")], ["survivors"]);
export const TWICE = program({
  params: [...JUDGE_PARAMS.slice(0, 2), decl.param("all", "relation", G_T), decl.param("some", "relation", G_T), JUDGE_PARAMS[3]!],
  slots: [decl.slot("u")],
  imports: [imp("judge", sha(JUDGE), iface(JUDGE_PARAMS, [decl.slot("u")], [port("survivors", I_T)]))],
  instructions: [decl.ins("one", judgeCall("all")), decl.ins("two", judgeCall("some"))],
  outputs: [decl.out("one", I_T, opd("one", "survivors")), decl.out("two", I_T, opd("two", "survivors"))],
});

// ---------------------------------------------------------------------------------------------
// Arguments (§20): b and n from the lab at Withdraw, the five grants in typed order, J and K.

import assert from "node:assert/strict";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { ma, mb, n, labOf, tableOf, type Lab } from "./handoff-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";

export const a = ma;
export const b = mb;
export { n };
type Signer = string;
/** The five grants of §20 by row: [ref, sourceSigners in Key order, target]. a < n by octets, J < K. */
export const GRANT_ROWS: readonly (readonly [string, readonly Signer[], string])[] = [
  [a, [K], b], [n, [J], b], [n, [J, K], b], [n, [K], b], [n, [K], a],
];
assert.ok(Buffer.compare(unhex(a), unhex(n)) < 0 && Buffer.compare(unhex(J), unhex(K)) < 0);
export const grantRow = ([ref, signers, target]: readonly [string, readonly string[], string]) => ar(bs(ref), ar(...signers.map(bs)), bs(target));
/** The pair of the grants relation holding the original rows `rows`, in their original (typed) order. */
export const grantsHex = (rows: readonly number[] = [0, 1, 2, 3, 4]) => ar(G_T, ar(...rows.map((i) => grantRow(GRANT_ROWS[i]!))));
export const refsHex = (...xs: string[]) => ar(I_T, ar(...xs.map((x) => ar(bs(x)))));
export const ROLES_HEX = ar(R_T, ar(ar(tx("negates"))));
export const keyHex = (k: string) => ar("07", bs(k));
export const boolHex = (v: boolean) => ar("00", v ? "f5" : "f4");

export interface PermitRun {
  /** D's Refs: [b] unless given. */
  readonly D?: readonly string[];
  readonly wanted?: string;
  readonly inspect?: string;
  readonly idle?: boolean;
  /** The original grant rows kept, in order. */
  readonly grants?: readonly number[];
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly program?: string;
  readonly lab?: Lab;
}
/** The seven argument pairs in parameter order. */
export const argHexes = (o: PermitRun = {}): string[] => [
  refsHex(...(o.D ?? [b])), ROLES_HEX, refsHex(n), grantsHex(o.grants), keyHex(o.wanted ?? K), keyHex(o.inspect ?? J), boolHex(o.idle ?? false),
];
export const PARAM_NAMES = ["D", "roles", "keys", "grants", "wanted", "inspect", "idle"] as const;
/** §20's inputs: Permit supplied directly, u = (M, A) at Withdraw, keep selected, decisions and seen designated. */
export function permitInputs(o: PermitRun = {}): RetainInputs {
  const lab = o.lab ?? labOf("withdraw");
  const args = argHexes(o);
  return {
    selection: () => selectionOf(o.program ?? PERMIT, []),
    args: () => PARAM_NAMES.map((name, i) => [name, valueOf(args[i]!)] as const),
    answers: o.answers ?? ["keep"],
    candidates: o.candidates ?? ["decisions", "seen"],
    table: (log) => tableOf(lab, log as never, { order: ["M", "A"] }),
    assignments: [["u", [0, 1]]],
  };
}
/** The six items of one retained success, hex. */
export interface Items6 { answer: string; candidates: string; invocation: string; evaluation: string; basis: string; replay: string }
export function itemsOf(p: Retained): Items6 {
  const r = p.r;
  assert.ok(r.outcome.ok, `a success, not ${r.outcome.ok ? "" : `${r.outcome.reason} ${JSON.stringify(r.outcome.site)}`}`);
  const local = encodeObservation(r.outcome.observation);
  return {
    answer: hex(resultBytes(projectResult(local))), candidates: hex(resultBytes(local)),
    invocation: hex(rootBindingBytes(replayRecordRoot(r.record!))), evaluation: hex(replayItemBytes(replayRecordEvaluation(r.record!))),
    basis: hex(basisBytes(r.basis!)), replay: hex(replayItemBytes(replayRecordReplay(r.record!))),
  };
}
export const claimOfItems = (x: Items6): Claim => ({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation });
export const sized = (h: string) => [unhex(h).length, sha(h)] as const;
/** Verify a claim with every original route closed, on the recipient's own holdings for the lab. */
export function verifyOn(claim: Claim, recipient: Recipient, lab: Lab = labOf("withdraw"), held?: (p: number) => { response: Uint8Array | null; candidates: readonly Uint8Array[] }): Verified {
  const t = transport([lab.M, lab.A], ["M", "A"], claim.evaluation);
  return verifyClaim(claim, recipient, { rosters: t.rosters, bodies: t.bodies, held: held ?? t.held });
}

// ---------------------------------------------------------------------------------------------
// The hand model of §§20–21, from the text alone

export interface Model {
  /** Whether n → b is judged: D holds b. */
  readonly pair: boolean;
  /** Test 0: the grants group (positions in the supplied relation) and its hits. */
  readonly group0: readonly number[];
  readonly hits0: readonly number[];
  /** Test 1: the headers group and hits. */
  readonly group1: readonly number[];
  readonly hits1: readonly number[];
  readonly disposition: "suppress" | "ignore" | null;
  readonly survivors: readonly string[];
  /** Whether n is visited: an admitted (suppressing) pair queues its source. */
  readonly visitN: boolean;
  /** Distinct strict requests: body n in M and A; incoming at b, then at n, in M and A. */
  readonly requests: number;
}
/**
 * §20's rule by hand. The read always runs (fix demands headers): M holds n, A misses. With b in
 * D, M's n negates b, so the one pair is n → b. Test 0: E = n; the group is every kept grant whose
 * ref is n, in relation order; a hit also has target b and lists `wanted`. Test 1: E = n; M's one
 * Header row has key n, so the group is [0]; it hits when n's author J equals `inspect`, but the
 * literal false keeps the test false. A hit at test 0 suppresses; otherwise the fallback ignores.
 */
export function model(o: PermitRun = {}): Model {
  const pair = (o.D ?? [b]).includes(b);
  const rows = (o.grants ?? [0, 1, 2, 3, 4]).map((i) => GRANT_ROWS[i]!);
  const wanted = o.wanted ?? K;
  const group0: number[] = [];
  const hits0: number[] = [];
  rows.forEach(([ref, signers, target], i) => {
    if (ref !== n) return;
    group0.push(i);
    if (target === b && signers.includes(wanted)) hits0.push(i);
  });
  const hits1 = (o.inspect ?? J) === J ? [0] : [];
  const disposition = !pair ? null : hits0.length > 0 ? "suppress" : "ignore";
  const survivors = !pair || disposition === "suppress" ? [] : [b];
  const visitN = disposition === "suppress";
  return {
    pair, group0: pair ? group0 : [], hits0: pair ? hits0 : [], group1: pair ? [0] : [], hits1: pair ? hits1 : [], disposition,
    survivors, visitN, requests: 2 + (pair ? 2 : 0) + (visitN ? 2 : 0),
  };
}
