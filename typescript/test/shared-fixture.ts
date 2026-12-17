// Hand fixtures for slice 3.45 (docs/alg2/3-45-shared-evidence.md): discovery §21 at Withdraw. The
// fourteen questions of coverage §6 that the four steps reach, their standalone responses, the
// file's signed coverage evidence, keyed routes for M and A, One's instruction 24 as a bound rule
// and the published outputs. Everything here is assembled by the hand encoder and signer of
// ./hand.ts, ./policy-fixture.ts and ./slots-fixture.ts, or sliced from committed vector files by
// CBOR heads alone; no witness code builds an expected value.

import assert from "node:assert/strict";
import type { Column } from "../src/acquire.ts";
import { DemandsWork } from "../src/demands.ts";
import type { SharedStep } from "../src/shared.ts";
import {
  bindRule, checkRule, makeValue, ValueWork, type BoundRule, type Value, type ValueInput, type ValueType,
} from "../src/value.ts";
import {
  ar, author, bs, clean, COVERAGE, file, hex, INCOMING_T, J, K, MA, MA_SPEC, ma, MB, MB_SPEC, mb, N, N_SPEC, n, OBSERVATION, observation,
  pointer, POINTER_T, qHex, receipt, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex, wrap,
} from "./hand.ts";
import { bodyResp, column, H_T, hr, pinOf, pr, proofResp, standalone, store, type Call, type Coords, type Store } from "./policy-fixture.ts";
import { fileEvidence, type Evidence } from "./slots-fixture.ts";

export { clean, hex, sha, unhex, ma, mb, n, J, K, MA, MB, N, H_T };

// ---------------------------------------------------------------------------------------------
// Questions 6 and 8–20 of coverage §6 (receipts §4), history mode, positions from zero.

export const M_AT: Coords = { source: "4d", revision: "02", boundary: "01" };
export const A_AT: Coords = { source: "41", revision: "01", boundary: "01" };
const RT = INCOMING_T.rt;
const neg = (t: string) => ar(tx("negates"), tg.ref(t));
const qOf = (c: Coords, index: string, keyT: string, key: string) => clean(qHex(c.source, c.revision, c.boundary, null, index, keyT, key));
export const bodyQ = (c: Coords, r: string) => qOf(c, "body", REF_KEY_T, refKey(r));
export const proofQ = (c: Coords, r: string) => qOf(c, "proof", REF_KEY_T, refKey(r));
export const negQ = (c: Coords, t: string) => qOf(c, "incoming", RT, neg(t));

export const PROOF: Record<string, string> = { [mb]: hex(file("b-proof.cbor")), [n]: hex(file("n-proof.cbor")) };
const NEG_EMPTY = clean(response(RT, POINTER_T, []));
/** 13: n's one occurrence at authored position 0, context omitted. */
const AT_B = clean(response(RT, POINTER_T, [row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)))]));

/** One question: its number, component, q, committed response and candidate bodies. */
export interface Question {
  readonly number: number;
  readonly component: "M" | "A";
  readonly q: string;
  readonly resp: string;
  readonly candidates: readonly Uint8Array[];
}
const Qs: Question[] = [
  { number: 6, component: "M", q: bodyQ(M_AT, ma), resp: clean(bodyResp([hr(ma, MA_SPEC)])), candidates: [MA] },
  { number: 8, component: "M", q: bodyQ(M_AT, mb), resp: clean(bodyResp([hr(mb, MB_SPEC)])), candidates: [MB] },
  { number: 9, component: "M", q: proofQ(M_AT, mb), resp: clean(proofResp([pr(mb, PROOF[mb]!, J)])), candidates: [MB] },
  { number: 10, component: "M", q: bodyQ(M_AT, n), resp: clean(bodyResp([hr(n, N_SPEC)])), candidates: [N] },
  { number: 11, component: "M", q: proofQ(M_AT, n), resp: clean(proofResp([pr(n, PROOF[n]!, J)])), candidates: [N] },
  { number: 12, component: "M", q: negQ(M_AT, ma), resp: NEG_EMPTY, candidates: [] },
  { number: 13, component: "M", q: negQ(M_AT, mb), resp: AT_B, candidates: [N] },
  { number: 14, component: "M", q: negQ(M_AT, n), resp: NEG_EMPTY, candidates: [] },
  { number: 15, component: "A", q: negQ(A_AT, ma), resp: NEG_EMPTY, candidates: [] },
  { number: 16, component: "A", q: negQ(A_AT, mb), resp: NEG_EMPTY, candidates: [] },
  { number: 17, component: "A", q: negQ(A_AT, n), resp: NEG_EMPTY, candidates: [] },
  { number: 18, component: "A", q: bodyQ(A_AT, mb), resp: clean(bodyResp([])), candidates: [] },
  { number: 19, component: "A", q: bodyQ(A_AT, n), resp: clean(bodyResp([])), candidates: [] },
  { number: 20, component: "A", q: proofQ(A_AT, n), resp: clean(proofResp([])), candidates: [] },
];
export const QUESTION: Record<number, Question> = Object.fromEntries(Qs.map((x) => [x.number, x]));

/** The §21 use table: per step and batch, the question numbers in demand order. */
export const BATCHES: readonly { readonly step: number; readonly kind: "read" | "incoming" | "endpoint"; readonly first: number; readonly qs: readonly number[] }[] = [
  { step: 0, kind: "read", first: 0, qs: [8, 6] },
  { step: 1, kind: "incoming", first: 0, qs: [13, 16] },
  { step: 1, kind: "endpoint", first: 0, qs: [10, 19, 11, 20, 8, 18] },
  { step: 1, kind: "incoming", first: 2, qs: [12, 15] },
  { step: 1, kind: "incoming", first: 4, qs: [14, 17] },
  { step: 2, kind: "read", first: 0, qs: [9, 11] },
  { step: 3, kind: "incoming", first: 0, qs: [16, 13] },
  { step: 3, kind: "endpoint", first: 0, qs: [19, 10, 20, 11, 18, 8] },
  { step: 3, kind: "incoming", first: 2, qs: [15, 12] },
];
/** Every use in table order, and the distinct questions in first-use order: the entries. */
export const USES: readonly number[] = BATCHES.flatMap((b) => b.qs);
export const FIRST: readonly number[] = USES.filter((x, i) => USES.indexOf(x) === i);
/** The published entry numbers of each batch, transcribed from the §21 table. */
export const ENTRIES: readonly (readonly number[])[] = [[0, 1], [2, 3], [4, 5, 6, 7, 0, 8], [9, 10], [11, 12], [13, 6], [3, 2], [5, 4, 7, 6, 8, 0], [10, 9]];

// ---------------------------------------------------------------------------------------------
// Published §21 octets and digests

export const PUBLISHED: Record<string, [number, string]> = {
  "All uses": [2_560, "2846cbf0cec0c8a85acc6cd586fbda8ce2ac52cb36d44f9890c319fbb5b87413"],
  "First uses": [1_393, "6245ecfd2c346088c3672a649b9fd481dedf375659c2ff3f85fc82c7844e6597"],
  "Observation Refs": [448, "73a2ba0276ed18ae4be4a7a6117786c47f4dbea88fe1499d746dd642c3869317"],
  "Responses": [2_656, "3c58494395383eccc940555158ca74fbbdb7af271539e19b2fb06ec5f6888aff"],
  "0 body": [372, "55592ef7bcf9b9917f805eb6fb2fd90079fc719c088dcd8f4d18d641699e59ee"],
  "1 survivors": [76, "e073e3f7f8b4b663a58d540801a8f61ecf696e7e92ef93f9ca5578551f5ca0a3"],
  "1 causes": [218, "f33f8a5bf8e6c009c659dc57a42d717d49f8afb2f58c104f272415253039ae39"],
  "1 decisions": [158, "71942f52a9f3ab1ab0a2d5578654300b19f8388cd1cf60b1eea28d1da2010af4"],
  "2 proof": [666, "c9d59ab1bb05c6db078d620e3bb182ec84db8fd0f231dd657ac5eac125dba330"],
  "3 survivors": [111, "1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d"],
  "3 causes": [147, "cfe9cc117002b6da3616a6738ee8f05c51b13d1177caf91f5ac6d33c563735e3"],
  "3 decisions": [156, "f0a9742937ee72803e8e695cba24a4d0c5bdbef024b5e4cd779fb16bb74f9dd1"],
};
export function published(name: string, h: string): string {
  const [octets, digest] = PUBLISHED[name]!;
  const x = clean(h);
  assert.equal(x.length / 2, octets, `${name}: published length`);
  assert.equal(sha(x), digest, `${name}: published digest`);
  return x;
}

// Outputs by hand (05 §§1–3). Each Set's rows are in octet order of their encodings, which is the
// typed order for these fixed layouts; the record fields are in name order.
const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const setT = (t: string) => ar("0d", t);
const rec = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([nm, t]) => ar(tx(nm), t))));
const SURVIVORS_T = setT(rec(["ref", "06"]));
const CAUSES_T = setT(rec(["disputes", setT("06")], ["suppressors", setT("06")], ["target", "06"]));
const DECISIONS_T = setT(rec(["disposition", "02"], ["effective", "00"], ["source", "06"], ["target", "06"]));
const sortedRows = (rows: string[]) => rows.map(clean).sort();
export const survivorsHex = (refs: string[]) => clean(HEAD + SURVIVORS_T + ar(...sortedRows(refs.map((r) => ar(bs(r))))));
/** [target, suppressors, disputes]; each inner set already in Ref order. */
export const causesHex = (rows: [string, string[], string[]][]) =>
  clean(HEAD + CAUSES_T + ar(...sortedRows(rows.map(([t, s, d]) => ar(ar(...d.map(bs)), ar(...s.map(bs)), bs(t))))));
/** [source, target, disposition, effective]. */
export const decisionsHex = (rows: [string, string, string, boolean][]) =>
  clean(HEAD + DECISIONS_T + ar(...sortedRows(rows.map(([s, t, d, e]) => ar(tx(d), e ? "f5" : "f4", bs(s), bs(t))))));
const P_T = ar("0d", rec(["key", REF_KEY_T], ["value", rec(["proof", "03"], ["ref", "06"], ["signer", "07"])]));
export const BODY0 = clean(standalone(H_T, ar(...sortedRows([hr(mb, MB_SPEC), hr(ma, MA_SPEC)]))));
export const PROOF2 = clean(standalone(P_T, ar(...sortedRows([pr(mb, PROOF[mb]!, J), pr(n, PROOF[n]!, J)]))));
export const OUT1 = {
  survivors: survivorsHex([ma]),
  causes: causesHex([[mb, [n], []], [ma, [], []], [n, [], []]]),
  decisions: decisionsHex([[n, mb, "suppress", true]]),
};
export const OUT3 = {
  survivors: survivorsHex([mb, ma]),
  causes: causesHex([[mb, [], []], [ma, [], []]]),
  decisions: decisionsHex([[n, mb, "ignore", false]]),
};

// ---------------------------------------------------------------------------------------------
// Routes

export interface Answer { readonly delivered: string | null; readonly candidates: readonly Uint8Array[] }

/** List q with the file's signed coverage evidence at Withdraw. */
export function fromFile(s: Store, q: string, a: Answer): Evidence {
  const ev = fileEvidence(q);
  assert.ok(ev.o !== undefined && ev.z !== undefined && ev.po !== undefined && ev.pz !== undefined, `the file holds evidence for ${q}`);
  s.pins.set(q, () => [pinOf(K, J, sha(ev.o))]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
  s.answers.set(q, () => ({ response: a.delivered === null ? null : unhex(a.delivered), candidates: a.candidates }));
  return ev;
}

/** List q with fresh stipulated evidence committing to `committed` under `qual` (handoff §4 shape). */
export function fresh(s: Store, q: string, committed: string | null, a: Answer, qual = "01", token = "01"): Evidence {
  const z = wrap(K, COVERAGE, receipt(q, qual, committed === null ? null : sha(committed)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  const ev = { o, z, po: author(o), pz: author(z) };
  s.pins.set(q, () => [pinOf(K, J, sha(o))]);
  s.held.set(sha(o), () => ({ bodies: [o], proofs: [ev.po] }));
  s.held.set(sha(z), () => ({ bodies: [z], proofs: [ev.pz] }));
  s.answers.set(q, () => ({ response: a.delivered === null ? null : unhex(a.delivered), candidates: a.candidates }));
  return ev;
}

export interface Lab {
  readonly M: Store;
  readonly A: Store;
  readonly evidence: Map<string, Evidence>;
}

/** M and A at Withdraw with every §21 question listed from the file. Withhold answers by question number. */
export function withdraw(o: { withhold?: readonly number[]; vary?: (lab: Lab) => void } = {}): Lab {
  const lab: Lab = { M: store(), A: store(), evidence: new Map() };
  for (const x of Qs) {
    const delivered = o.withhold?.includes(x.number) ? null : x.resp;
    lab.evidence.set(x.q, fromFile(x.component === "M" ? lab.M : lab.A, x.q, { delivered, candidates: x.candidates }));
  }
  o.vary?.(lab);
  return lab;
}

/** Columns in table order; the default table is M, A. Each route logs to one log. */
export function columnsOf(lab: Lab, log: Call[], order: readonly ("M" | "A" | string)[] = ["M", "A"], extra: Record<string, { at: Coords; s: Store }> = {}, armed = false): Column[] {
  return order.map((name) => {
    if (name === "M") return column("M", M_AT, lab.M, log, armed);
    if (name === "A") return column("A", A_AT, lab.A, log, armed);
    const x = extra[name]!;
    return column(name, x.at, x.s, log, armed);
  });
}

// ---------------------------------------------------------------------------------------------
// Values and One's instruction 24

const SEEDS_T: ValueType = { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } };
const ROLES_T: ValueType = { kind: "set", of: { kind: "record", fields: [["role", { kind: "text" }]] } };
export function dOf(...refs: string[]): Value {
  const r = makeValue(SEEDS_T, refs.map((h): ValueInput => [["ref", { kind: "ref", address: unhex(h) }]]), new ValueWork());
  assert.ok(r.ok, "fixture D");
  return r.value;
}
export function rolesOf(...roles: string[]): Value {
  const r = makeValue(ROLES_T, roles.map((x): ValueInput => [["role", { kind: "text", value: x }]]), new ValueWork());
  assert.ok(r.ok, "fixture roles");
  return r.value;
}
export function keysOf(refs: string[]): Value {
  const t: ValueType = { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } };
  const r = makeValue(t, refs.map((h): ValueInput => [["ref", { kind: "ref", address: unhex(h) }]]), new ValueWork());
  assert.ok(r.ok, "fixture keys");
  return r.value;
}

const bool = (b: boolean) => {
  const r = makeValue({ kind: "bool" }, { kind: "bool", value: b }, new ValueWork());
  assert.ok(r.ok);
  return r.value;
};
const lit = (v: Value) => ["literal", v];
const ROW = ["row"];
const field = (e: unknown, s: string) => ["field", e, s];
const local = (name: string) => ["local", name];
const caseOf = (o: unknown, absent: unknown, name: string, present: unknown) => ["case", o, absent, name, present];
/**
 * One's two tests at instruction 24, transcribed from the bytes (checked below by hand encoding):
 * test 0 ignores unless the source header is present and its author signed; or when the target
 * header is absent. Test 1 compares the two authors. The fallback is dispute.
 */
export const TEST0 = ["or",
  ["not", caseOf(field(ROW, "sourceHeader"), lit(bool(false)), "s", ["member", field(local("s"), "author"), field(ROW, "sourceSigners")])],
  caseOf(field(ROW, "targetHeader"), lit(bool(true)), "t", lit(bool(false)))];
export const TEST1 = caseOf(field(ROW, "sourceHeader"), lit(bool(false)), "s",
  caseOf(field(ROW, "targetHeader"), lit(bool(false)), "t", ["eq", field(local("s"), "author"), field(local("t"), "author")]));
export function ruleOf(second: "suppress" | "ignore", fallback = "dispute", tests: [unknown, string][] = [[TEST0, "ignore"], [TEST1, second]]): BoundRule {
  const c = checkRule([tests, fallback], []);
  assert.ok(c.ok, "One's rule checks");
  const b = bindRule(c.plan, []);
  assert.ok(b.ok, "One's rule binds");
  return b.rule;
}
export const ONE = ruleOf("suppress");
export const CHANGED = ruleOf("ignore");

/** The hand CBOR of instruction 24 with the given second disposition (11 §4). */
export function instruction24(second = "suppress"): string {
  const X = {
    row: ar(tx("row")),
    field: (e: string, s: string) => ar(tx("field"), e, tx(s)),
    local: (nm: string) => ar(tx("local"), tx(nm)),
    lit: (b: boolean) => ar(tx("literal"), ar("00", b ? "f5" : "f4")),
    caseOf: (o: string, a: string, nm: string, p: string) => ar(tx("case"), o, a, tx(nm), p),
  };
  const t0 = ar(tx("or"),
    ar(tx("not"), X.caseOf(X.field(X.row, "sourceHeader"), X.lit(false), "s", ar(tx("member"), X.field(X.local("s"), "author"), X.field(X.row, "sourceSigners")))),
    X.caseOf(X.field(X.row, "targetHeader"), X.lit(true), "t", X.lit(false)));
  const t1 = X.caseOf(X.field(X.row, "sourceHeader"), X.lit(false), "s",
    X.caseOf(X.field(X.row, "targetHeader"), X.lit(false), "t", ar(tx("eq"), X.field(X.local("s"), "author"), X.field(X.local("t"), "author"))));
  // correct(D, S, roles, H, P, rule): D and roles are the rows of instructions d and roles; S, H and P are changes.
  const op = ar(tx("correct"), ar(tx("d"), tx("rows")), tx("changes"), ar(tx("roles"), tx("rows")), tx("changes"), tx("changes"),
    ar(ar(ar(t0, tx("ignore")), ar(t1, tx(second))), tx("dispute")));
  return clean(ar(tx("standing"), op));
}

// ---------------------------------------------------------------------------------------------
// The four steps of §21

/** Steps 0–3 over a table with M and A at the given positions. */
export function fourSteps(m = 0, a = 1): SharedStep[] {
  return [
    { kind: "read", index: "body", keys: keysOf([mb, ma]), slot: [m] },
    { kind: "correct", candidates: dOf(mb, ma), roles: rolesOf("negates"), rule: ONE, S: [m, a], H: [m, a], P: [m, a] },
    { kind: "read", index: "proof", keys: keysOf([mb, n]), slot: [m] },
    { kind: "correct", candidates: dOf(mb, ma), roles: rolesOf("negates"), rule: CHANGED, S: [a, m], H: [a, m], P: [a, m] },
  ];
}

/** The callbacks of a batch's new questions in demand order: every pins, every answer, then each observation and receipt lookup. */
export function callsFor(qs: readonly number[], evidence: ReadonlyMap<string, Evidence>, M = "M", A = "A"): Call[] {
  const route = (x: number) => (QUESTION[x]!.component === "M" ? M : A);
  return [
    ...qs.map((x): Call => ({ route: route(x), kind: "pins", arg: QUESTION[x]!.q })),
    ...qs.map((x): Call => ({ route: route(x), kind: "answer", arg: QUESTION[x]!.q })),
    ...qs.flatMap((x): Call[] => {
      const ev = evidence.get(QUESTION[x]!.q)!;
      return [{ route: route(x), kind: "lookup", arg: sha(ev.o) }, { route: route(x), kind: "lookup", arg: sha(ev.z) }];
    }),
  ];
}

/** The delivered octets of one entry from the file: q, both evidence bodies, their proofs, the response and candidates. */
export function deliveredOf(x: Question, ev: Evidence): number {
  return unhex(x.q).length + ev.o.length + ev.po.length + ev.z.length + ev.pz.length + unhex(x.resp).length +
    x.candidates.reduce((s, c) => s + c.length, 0);
}

export const meter = () => new DemandsWork();
export { store, type Call, type Coords, type Store, type Evidence };
