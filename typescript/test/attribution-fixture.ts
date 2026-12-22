// Hand fixtures for slice 4.29 (docs/alg2/4-29-attribution.md): Attribution of vectors/alg2/replay.md §57,
// rebuilt from the notation that §57 prints by the hand encoders of ./hand.ts and ./policy-fixture.ts,
// and an independent model of its collection, seven indexes, coverage, table, links and retained items.
// The model reads only the three bodies below, the one published proof and §57's prose. It selects and
// orders rows itself and never calls the witness.
//
// Derivation, for the Rust export.
//   bodies    O2 is O1 with C2 for C1 and 1100 for 1000: the same 218 octets otherwise. O3 has lower 0 and
//             upper 1. Validity is lower ≤ t < upper with an absent bound open (01 §2), so O3 is valid at
//             0 and not at 1. History applies no validity. O1 and O2 have no bounds.
//   indexes   Validity belongs to the body that contains the row. The target R1 is valid at 1, which
//             does not help O3's pointers: all four citations leave every incoming answer at 1.
//             R3 stays a key at 1. Its body miss and proof miss are typed empty responses.
//   signature O1 is the only body with a proof, so K demonstrably signed O1 alone. K's receipts and
//             observations carry K's proofs too, but of their own bodies. None of those is a proof of O2.
//   row order Pointer fields in name order are context, position, ref, role, target, with None before
//             Some. Header fields are author, authored, generation, lower, profile, ref, upper. Therefore
//             location   position 0 of R2, position 0 of R1, then position 4 of R3.
//             headers    lower None before Some(0): O2 and O1 by Ref, then O3. Here that is Ref order too.
//             incoming t None 1, None 2, lab 0, lab 3. This is not the authored order 0, 1, 2, 3.
//             rt 2, 0. ct 1, 2. crt 2.
//   table     Requests sort by name, index Text, then key pair octets (14 §2): author 0, body 1–3,
//             incoming 4–7, location 8, proof 9–11. The Ref keys sort R2, R1, R3. The four incoming
//             pairs start alike. The record heads 0x81, 0x82, 0x82, 0x83 put t first and crt last, and
//             "context" (67…) and "role" (64…) in the first field name put rt before ct.
//             A pass visits 8 | 0 | 1 2 3 | 9 10 11 | 4 | 5 | 6 | 7.
//   coverage  Each q has two accepted issuers. K spoke with one complete receipt at qualification 2. J is
//             silent, which K's observation with no members establishes. The three bodies are deterministic
//             in q, the digest and the token, and so are the Ed25519 proofs: 12 q × 3 = 36.
//   sizes     A q is its key pair plus its coordinates, index and time. Time 0 takes one octet, as does
//             history's null, so every q at 0 has the size it has in history and different bytes.
//
// The questions of the brief, answered from this model:
//   Which assertion did K sign? O1. O2 and O3 name K and have no proof here.
//   Which citations of O1 remain visible at 1? None. All four are in O3, which expired at 1.
//   When can a signed report of a complete response hide an omission? While no strict response supplies
//   a body that contradicts it. K's receipt for the two-row location response is authentic. Reports
//   never sees a body, and the author response alone has no location rows to compare. With both strict,
//   O2's Header brings O2's body, whose pointer 0 belongs in the location response.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ContextColumn } from "../src/program.ts";
import {
  ar, author, AUTHOR_KEY_T, authorKey, bodyHex, bs, C1, C2, clean, COVERAGE, header, HEADER_T, hex, INCOMING_T, incomingKey, J, K, L,
  LOCATION_KEY_T, locationKey, O1_PROOF, OBSERVATION, observation, pointer, POINTER_T, PROOF_T, proofRow, qHex, rec, receipt, REF_KEY_T, refKey, response,
  row, sha, tg, tx, unhex, wrap, type BodySpec,
} from "./hand.ts";
import { basisHex, EMPTY_RECORD } from "./basis-fixture.ts";
import { rootHex, type Level } from "./invocation-fixture.ts";
import { decl, I_, opd, program, standalone } from "./policy-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { evaluationHex, replayHex } from "./replay-fixture.ts";
import { transport, verifyClaim, type Held, type Verified } from "./reproduce-fixture.ts";
import { answerItem, candidatesItem, field, pair } from "./result-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { retain, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { column, type Call, type Holdings, type Store } from "./rows-fixture.ts";
import { declared } from "./threshold-fixture.ts";

export { ar, bs, C1, C2, clean, hex, J, K, L, O1_PROOF, sha, tx, unhex };
export type { Call, Level, Store };

// ---------------------------------------------------------------------------------------------
// The collection

export type Name = "O1" | "O2" | "O3";
const version = (cid: string, ms: number): BodySpec => ({ pointers: [["observed", tg.ext("at", L, cid), null], ["elapsedMs", tg.num(ms, 1), null]] });
const O1_BODY = version(C1, 1000);
export const R1 = sha(unhex(bodyHex(O1_BODY)));
const TO_R1 = tg.ref(R1);
export const SPECS: Record<Name, BodySpec> = {
  O1: O1_BODY,
  O2: version(C2, 1100),
  O3: {
    lower: 0n, upper: 1n,
    pointers: [["cites", TO_R1, "lab"], ["checks", TO_R1, null], ["cites", TO_R1, null], ["checks", TO_R1, "lab"], ["observed", tg.ext("at", L, C1), null]],
  },
};
export const NAMES: readonly Name[] = ["O1", "O2", "O3"];
const each = <T>(f: (n: Name) => T) => Object.fromEntries(NAMES.map((n) => [n, f(n)])) as Record<Name, T>;
export const BODY = each((n) => unhex(bodyHex(SPECS[n])));
export const REF = each((n) => sha(BODY[n]));
export const R2 = REF.O2;
export const R3 = REF.O3;
export const nameOf = (ref: string): Name => NAMES.find((n) => REF[n] === ref)!;

export type At = 0n | 1n | null;
export const TIMES: readonly At[] = [null, 0n, 1n];
/** 01 §2 for the body containing a row. History admits every body. */
export const visible = (n: Name, at: At) =>
  at === null || ((SPECS[n].lower ?? null) === null || SPECS[n].lower! <= at) && ((SPECS[n].upper ?? null) === null || at < SPECS[n].upper!);

// ---------------------------------------------------------------------------------------------
// The program (11 §§1–3)

const set = (t: string) => ar("0d", t);
export type Index = "location" | "author" | "body" | "proof" | "incoming";
/** The passes' eight uses of an index: its parameter, key record type and value record type. */
interface Pass { readonly index: Index; readonly param: string; readonly keyT: string; readonly valueT: string }
export const PASS: readonly Pass[] = [
  { index: "location", param: "loc", keyT: LOCATION_KEY_T, valueT: POINTER_T },
  { index: "author", param: "writer", keyT: AUTHOR_KEY_T, valueT: HEADER_T },
  { index: "body", param: "refs", keyT: REF_KEY_T, valueT: HEADER_T },
  { index: "proof", param: "refs", keyT: REF_KEY_T, valueT: PROOF_T },
  { index: "incoming", param: "t", keyT: INCOMING_T.t, valueT: POINTER_T },
  { index: "incoming", param: "rt", keyT: INCOMING_T.rt, valueT: POINTER_T },
  { index: "incoming", param: "ct", keyT: INCOMING_T.ct, valueT: POINTER_T },
  { index: "incoming", param: "crt", keyT: INCOMING_T.crt, valueT: POINTER_T },
];
/** The key payloads of each parameter, in typed order. */
export const KEYS: Record<string, readonly string[]> = {
  loc: [locationKey(L, "at")], writer: [authorKey(K)], refs: [refKey(R2), refKey(R1), refKey(R3)],
  t: [incomingKey({ target: TO_R1 })], rt: [incomingKey({ role: "cites", target: TO_R1 })],
  ct: [incomingKey({ context: null, target: TO_R1 })], crt: [incomingKey({ context: null, role: "cites", target: TO_R1 })],
};
export const PARAMS = ["loc", "writer", "refs", "t", "rt", "ct", "crt"] as const;
const keyTOf = (param: string) => PASS.find((p) => p.param === param)!.keyT;
export const REPORT_T = (keyT: string) => set(rec(["component", "02"], ["disposition", "02"], ["key", keyT], ["qualification", "02"]));
export const ROWS_T = (p: Pass) => set(rec(["key", p.keyT], ["value", p.valueT]));
export const ATTRIBUTION = clean(program({
  params: PARAMS.map((p) => decl.param(p, "relation", set(keyTOf(p)))),
  slots: [decl.slot("s")],
  instructions: [
    ...PASS.map((p, j) => decl.ins(`p${j}`, ar(tx("probe"), tx("s"), tx(p.index), opd(p.param)))),
    ...PASS.map((p, j) => decl.ins(`r${j}`, I_.read("s", p.index, opd(p.param)))),
  ],
  outputs: [
    ...PASS.map((p, j) => decl.out(`p${j}Out`, REPORT_T(p.keyT), opd(`p${j}`, "rows"))),
    ...PASS.map((p, j) => decl.out(`r${j}Out`, ROWS_T(p), opd(`r${j}`, "rows"))),
  ],
}));
export const ATTRIBUTION_FILE = hex(new Uint8Array(readFileSync(new URL("../../vectors/alg2/attribution.cbor", import.meta.url))));

export const P_OUTS = PASS.map((_, j) => `p${j}Out`);
export const R_OUTS = PASS.map((_, j) => `r${j}Out`);
export const SELECTIONS = { Reports: P_OUTS, Full: [...P_OUTS, ...R_OUTS] } as const;
export type Selected = keyof typeof SELECTIONS;
export const LEVELS = ["answer", "candidates", "basis", "replay"] as const;

// ---------------------------------------------------------------------------------------------
// The indexes (04 §2)

/** One value row: its body, authored position for a Pointer, and payload. */
export interface Row { readonly name: Name; readonly position: number | null; readonly value: string }
type Hit = Row & { readonly order: readonly (string | number)[] };
const byOrder = (x: Hit, y: Hit) => {
  for (let i = 0; i < x.order.length; i += 1) {
    if (x.order[i]! < y.order[i]!) return -1;
    if (x.order[i]! > y.order[i]!) return 1;
  }
  return 0;
};
/** Every Pointer in a visible body that a test admits. Context sorts None before Some, then position, then Ref: enough here, since no two agree in all three. */
function pointers(at: At, admits: (role: string, target: string, context: string | null) => boolean): Row[] {
  const hits: Hit[] = [];
  for (const n of NAMES.filter((x) => visible(x, at))) {
    SPECS[n].pointers.forEach(([role, target, context], position) => {
      if (admits(role, target, context)) {
        hits.push({ name: n, position, value: clean(pointer(context, position, REF[n], role, target)), order: [context === null ? 0 : 1, context ?? "", position, REF[n]] });
      }
    });
  }
  return hits.sort(byOrder).map(({ name, position, value: v }) => ({ name, position, value: v }));
}
/** Headers here have equal author, authored, generation and profile: absent lower first, then lower, then Ref. */
function headers(at: At, admits: (n: Name) => boolean): Row[] {
  return NAMES.filter((n) => visible(n, at) && admits(n))
    .map((n): Hit => ({ name: n, position: null, value: clean(header(REF[n], SPECS[n])), order: [SPECS[n].lower === undefined ? 0 : 1, Number(SPECS[n].lower ?? 0n), REF[n]] }))
    .sort(byOrder).map(({ name, position, value: v }) => ({ name, position, value: v }));
}
/** An External target with scheme "at" and locator L, whatever its version. */
const locates = (target: string) => target.startsWith(ar("08", tx("at"), tx(L), tx("")).slice(0, -2));
/** The rows of use j of a pass at its key number i. */
export function rowsAt(j: number, i: number, at: At): readonly Row[] {
  const refName = (["O2", "O1", "O3"] as const)[i]!;
  switch (j) {
    case 0: return pointers(at, (_, target) => locates(target));
    case 1: return headers(at, () => true);
    case 2: return headers(at, (n) => n === refName);
    case 3: return refName === "O1" && visible("O1", at) ? [{ name: "O1", position: null, value: clean(proofRow(O1_PROOF, R1, K)) }] : [];
    case 4: return pointers(at, (_, target) => target === TO_R1);
    case 5: return pointers(at, (role, target) => target === TO_R1 && role === "cites");
    case 6: return pointers(at, (_, target, context) => target === TO_R1 && context === null);
    default: return pointers(at, (role, target, context) => target === TO_R1 && role === "cites" && context === null);
  }
}

// ---------------------------------------------------------------------------------------------
// Questions, responses and coverage (04 §§2–3, 05, 06)

export const SOURCE = "53";
export const REVISION = "39";
export const BOUNDARY = "50";
export const HOLDINGS: Holdings = { source: SOURCE, rev: REVISION, boundary: BOUNDARY, holds: [], signs: {} };
export const QUALIFICATION = "02";

export interface Evidence {
  readonly receipt: Uint8Array;
  /** J's observation of K's receipt and K's observation of J's silence. */
  readonly ofK: Uint8Array;
  readonly ofJ: Uint8Array;
}
/** What §57's coverage says about one q: the digest K receipts and the token of J's observation. */
export const evidenceOf = (q: string, digest: string, token = "57"): Evidence => {
  const z = wrap(K, COVERAGE, receipt(q, QUALIFICATION, digest));
  return { receipt: z, ofK: wrap(J, OBSERVATION, observation(q, K, token, [sha(z)])), ofJ: wrap(K, OBSERVATION, observation(q, J, "58", [])) };
};

/** Replace a response under a fresh receipt, or supply specific signed evidence for one request. */
export type Change =
  | { readonly use: number; readonly rows: readonly Row[]; readonly token: string }
  | { readonly use: number; readonly evidence: Evidence };
/** §57: O2.0 omitted from the location response at 0, and the crt response from 0 delivered at 1. */
export const OMISSION: Change = { use: 0, rows: rowsAt(0, 0, 0n).filter((r) => r.name !== "O2"), token: "59" };
export const EXPIRED: Change = { use: 11, rows: rowsAt(7, 0, 0n), token: "5a" };

/** One of the twelve questions of a pass. Its `use` is its number in key order across the pass. */
export interface Entry {
  readonly use: number;
  /** The use of a pass and the key number within its parameter. */
  readonly pass: number;
  readonly key: number;
  readonly index: Index;
  readonly keyPair: string;
  readonly q: string;
  readonly rows: readonly Row[];
  readonly response: string;
  readonly digest: string;
  readonly evidence: Evidence;
}
const memo = new Map<string, readonly Entry[]>();
/** The twelve questions of one pass in use order at a time, with one response or its evidence possibly replaced. */
export function entriesAt(at: At, change: Change | null = null): readonly Entry[] {
  const k = JSON.stringify([String(at), change]);
  const prior = memo.get(k);
  if (prior !== undefined) return prior;
  let use = 0;
  const out = PASS.flatMap((p, j) => KEYS[p.param]!.map((key, i): Entry => {
    const n = use;
    use += 1;
    const edit = change?.use === n ? change : null;
    const rows = edit && "rows" in edit ? edit.rows : rowsAt(j, i, at);
    const q = clean(qHex(SOURCE, REVISION, BOUNDARY, at, p.index, p.keyT, key));
    const resp = clean(response(p.keyT, p.valueT, rows.map((r) => row(key, r.value))));
    return {
      use: n, pass: j, key: i, index: p.index, keyPair: clean(ar(p.keyT, key)), q, rows, response: resp, digest: sha(resp),
      evidence: edit && "evidence" in edit ? edit.evidence : evidenceOf(q, sha(resp), edit?.token),
    };
  }));
  memo.set(k, out);
  return out;
}
const textOrder = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
/** 14 §2: the twelve questions in table order. One component name, so index then key octets. */
export const tableOf = (es: readonly Entry[]) => [...es].sort((x, y) => textOrder(x.index, y.index) || Buffer.compare(unhex(x.keyPair), unhex(y.keyPair)));
/** The table position of each use of a pass, in use order. */
export const positionsOf = (es: readonly Entry[]) => {
  const t = tableOf(es);
  return es.map((e) => t.indexOf(e));
};

// ---------------------------------------------------------------------------------------------
// Results and the retained items of one question (12 §1, 13 §1, 14 §1, 15 §§1 and 3)

export interface Question {
  readonly at: At;
  readonly outputs: readonly string[];
  readonly level?: Level;
  readonly change?: Change | null;
}
export const ask = (selected: Selected, at: At, level: Level = "replay"): Question => ({ at, outputs: SELECTIONS[selected], level });

/** The rows of output p_j or r_j as a standalone typed value. */
export function outputHex(label: string, es: readonly Entry[]): string {
  const j = Number(label[1]);
  const p = PASS[j]!;
  const mine = es.filter((e) => e.pass === j);
  const keyOf = (e: Entry) => KEYS[p.param]![e.key]!;
  return clean(label[0] === "p"
    ? standalone(REPORT_T(p.keyT), ar(...mine.map((e) => ar(tx("S"), tx("complete"), keyOf(e), tx("unknown")))))
    : standalone(ROWS_T(p), ar(...mine.flatMap((e) => e.rows.map((r) => row(keyOf(e), r.value))))));
}
/** The uses whose rows are demanded: those of a selected r output. */
export const strictPasses = (o: Question) => PASS.flatMap((_, j) => (o.outputs.includes(`r${j}Out`) ? [j] : []));
export interface HandItems { readonly answer: string; readonly candidates: string; readonly invocation: string; readonly evaluation: string; readonly basis: string; readonly replay: string }
export const argPairs = PARAMS.map((p) => clean(ar(set(keyTOf(p)), ar(...KEYS[p]!))));

export const proofsOf = (e: Entry) => [e.evidence.receipt, e.evidence.ofK, e.evidence.ofJ].map((b) => hex(author(b)));
export function invocationBy(o: Question): string {
  const ordinals = [...P_OUTS, ...R_OUTS].flatMap((l, i) => (o.outputs.includes(l) ? [i] : []));
  return clean(rootHex({
    pin: sha(ATTRIBUTION), publications: [], args: argPairs, outputs: ordinals, candidates: [], level: o.level ?? "replay", at: o.at, batch: false,
    slots: [[["S", SOURCE, BOUNDARY, [], ["54", "01"]]]], restrictions: [],
  }));
}
export function itemsBy(o: Question): HandItems {
  const es = entriesAt(o.at, o.change);
  const table = tableOf(es);
  const strict = strictPasses(o);
  const outputs = [...P_OUTS, ...R_OUTS].filter((l) => o.outputs.includes(l)).map((l) => field(l, outputHex(l, es)));
  const invocation = invocationBy(o);
  const evaluation = clean(evaluationHex({
    invocation: sha(invocation), revisions: [["S", REVISION]], context: EMPTY_RECORD,
    requests: table.map((e) => ({
      name: "S", index: e.index, key: e.keyPair, strict: strict.includes(e.pass) ? "f5" : "f4",
      authorities: [[J, K, sha(e.evidence.ofJ)], [K, J, sha(e.evidence.ofK)]],
    })),
    authentications: es.flatMap(proofsOf).sort(),
  }));
  const basis = clean(basisHex({
    pin: sha(ATTRIBUTION), publications: [], at: o.at, args: argPairs.map((a, i) => [i, a] as const), slots: [[["S", SOURCE, BOUNDARY, []]]], restrictions: [],
    requests: table.map((e) => ({
      name: "S", index: e.index, key: e.keyPair, issuers: [[J, false], [K, true]], qualification: QUALIFICATION,
      response: strict.includes(e.pass) ? embedded(e.response) : bs(e.digest),
    })),
    outputs: pair(outputs), candidates: EMPTY_RECORD,
  }));
  return { answer: clean(answerItem(outputs)), candidates: clean(candidatesItem(outputs, [])), invocation, evaluation, basis, replay: replayHex(sha(evaluation), sha(basis)) };
}
/** The embedded pair of a standalone response: drop its three-item prefix. */
export const embedded = (standaloneHex: string) => "82" + standaloneHex.slice(clean(standalone("", "")).length);

// ---------------------------------------------------------------------------------------------
// The source as a caller sees it: keyed routes over the evidence of one time

/** The row bodies a caller must supply beside a response: each containing body once (04 §4). */
export const candidatesOf = (rows: readonly Row[]) => [...new Set(rows.map((r) => r.name))].map((n) => BODY[n]);
export type Vary = (s: Store, es: readonly Entry[]) => void;
export function storeAt(at: At, change: Change | null = null, vary?: Vary): Store {
  const es = entriesAt(at, change);
  const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
  for (const e of es) {
    const { receipt: z, ofK, ofJ } = e.evidence;
    s.pins.set(e.q, () => [
      { issuer: unhex(J), pin: { observer: unhex(K), observation: unhex(sha(ofJ)) } },
      { issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(sha(ofK)) } },
    ]);
    for (const b of [z, ofK, ofJ]) s.held.set(sha(b), () => ({ bodies: [b], proofs: [author(b)] }));
    s.answers.set(e.q, () => ({ response: unhex(e.response), candidates: candidatesOf(e.rows) }));
  }
  vary?.(s, es);
  return s;
}
/** Withhold one use's response, leaving its coverage and row bodies. */
export const withhold = (use: number): Vary => (s, es) => {
  s.answers.set(es[use]!.q, () => ({ response: null, candidates: candidatesOf(es[use]!.rows) }));
};
/** Lose K's observation of J's silence for one use. */
export const loseSilence = (use: number): Vary => (s, es) => {
  s.held.set(sha(es[use]!.evidence.ofJ), () => ({ bodies: [], proofs: [] }));
};
/** Deliver another response for one use under its original coverage. */
export const deliver = (use: number, resp: string, rows: readonly Row[]): Vary => (s, es) => {
  s.answers.set(es[use]!.q, () => ({ response: unhex(resp), candidates: candidatesOf(rows) }));
};

export const tableBy = (s: Store, log: Call[]): ContextColumn[] => [declared(column("S", HOLDINGS, s, log, { on: false }))];
export const argsBy = (): [string, ReturnType<typeof value>][] =>
  PARAMS.map((p) => [p, value(clean(standalone(set(keyTOf(p)), ar(...KEYS[p]!))))]);
export const inputsBy = (o: Question, vary?: Vary, decide?: Recipient["decide"]): RetainInputs => {
  const s = storeAt(o.at, o.change, vary);
  return {
    selection: () => selectionOf(ATTRIBUTION, []), args: argsBy, answers: o.outputs, candidates: [], clock: o.at, table: (log) => tableBy(s, log as Call[]),
    assignments: [["s", [0]]], ...(decide === undefined ? {} : { decide }),
  };
};
export const attributionRun = (o: Question, vary?: Vary, decide?: Recipient["decide"]): Retained => retain(inputsBy(o, vary, decide));

/**
 * Verify offline under a recipient's own question. The recipient holds the evidence of that question's
 * time, so its rosters and deliveries are independent of the claim.
 */
export function verifyAttribution(claim: Claim, o: Question, x: { readonly vary?: Vary; readonly decide?: Recipient["decide"]; readonly held?: (p: number) => Held } = {}): Verified {
  const s = storeAt(o.at, o.change, x.vary);
  const t = transport([s], ["S"], claim.evaluation);
  const r: Recipient = { ...inputsBy(o, x.vary, x.decide), level: o.level ?? "replay" };
  return verifyClaim(claim, r, { rosters: t.rosters, bodies: t.bodies, held: x.held ?? t.held });
}

/**
 * Every callback of a run in order (04 §4, 09 §4): a new entry's pins come first for the whole step, then
 * for a strict step its answers, then each observation and receipt in roster order. J precedes K.
 * A repeated entry asks nothing but its first answer.
 */
export function callsBy(o: Question): Call[] {
  const es = entriesAt(o.at, o.change);
  const probed = new Set(P_OUTS.flatMap((l, j) => (o.outputs.includes(l) ? [j] : [])));
  const out: Call[] = [];
  const evidence = (mine: readonly Entry[]) => {
    for (const e of mine) for (const b of [e.evidence.ofJ, e.evidence.ofK, e.evidence.receipt]) out.push({ route: "S", kind: "lookup", arg: sha(b) });
  };
  for (const j of probed) {
    const mine = es.filter((e) => e.pass === j);
    for (const e of mine) out.push({ route: "S", kind: "pins", arg: e.q });
    evidence(mine);
  }
  for (const j of strictPasses(o)) {
    const mine = es.filter((e) => e.pass === j);
    assert.ok(probed.has(j), "§57 always probes before it reads");
    for (const e of mine) out.push({ route: "S", kind: "answer", arg: e.q });
  }
  return out;
}
