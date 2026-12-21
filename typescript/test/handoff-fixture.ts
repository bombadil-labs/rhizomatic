// Hand fixtures for slice 3.46 (docs/alg2/3-46-handoff.md): the original One and Two of program
// bytes §13 at Start, Withdraw and Restore. Each snapshot's questions follow coverage §6's numbering
// (0–20) and §13's additions at Restore (21–26); each coordinate, response and candidate set is
// written from handoff §§1–2 and coverage §6 with the hand encoder of ./hand.ts. Coverage evidence
// is the withdrawal file's where the file holds the question, otherwise freshly signed as in
// handoff §4 (K's receipt with qualification 1, J's observation with token 01, deterministic
// signatures). No witness code builds an expected value.

import assert from "node:assert/strict";
import { bodyQ as mBodyQ, fileEvidence, fresh, headers, incomingQ, KEY_T, LIMITS_V, proofs, REPORTS, type Evidence } from "./computed-fixture.ts";
import {
  ar, bs, clean, e, E, file, hex, INCOMING_T, J, K, M as M_BODY, M_SPEC, m, MA, ma, MB, mb, N, N_SPEC, n, O1, o1, pointer, POINTER_T, qHex,
  REF_KEY_T, refKey, response, row, sha, tg, tx, unhex,
} from "./hand.ts";
import { bodyResp, column, hr, pinOf, pr, proofResp, store, type Call, type Coords, type Store } from "./policy-fixture.ts";
import { E_POINTERS, H_O1, P_O1, R_POINTERS, declared, guarded } from "./threshold-fixture.ts";
import type { ContextColumn } from "../src/program.ts";

export { e, E, J, K, m, ma, mb, n, o1, O1, MA, MB, N, M_BODY, hex, sha, unhex, clean, ar, bs, tx, file, type Call, type Evidence };

export type Snapshot = "start" | "withdraw" | "restore";
export const SNAPSHOTS: readonly Snapshot[] = ["start", "withdraw", "restore"];

// ---------------------------------------------------------------------------------------------
// Coordinates (handoff §§2 and 4): R and E stay at 01. M is 01 at Start and 02 after. A is 01
// until Restore, then 02.

export const R_AT: Coords = { source: "52", revision: "01", boundary: "01" };
export const E_AT: Coords = { source: "45", revision: "01", boundary: "01" };
export const M_REV: Record<Snapshot, string> = { start: "01", withdraw: "02", restore: "02" };
export const A_REV: Record<Snapshot, string> = { start: "01", withdraw: "01", restore: "02" };
export const mAt = (s: Snapshot): Coords => ({ source: "4d", revision: M_REV[s], boundary: "01" });
export const aAt = (s: Snapshot): Coords => ({ source: "41", revision: A_REV[s], boundary: "01" });

const RT = INCOMING_T.rt;
const neg = (t: string) => ar(tx("negates"), tg.ref(t));
const qOf = (c: Coords, index: string, keyT: string, key: string) => clean(qHex(c.source, c.revision, c.boundary, null, index, keyT, key));
const bodyQ = (c: Coords, r: string) => qOf(c, "body", REF_KEY_T, refKey(r));
const proofQ = (c: Coords, r: string) => qOf(c, "proof", REF_KEY_T, refKey(r));
const negQ = (c: Coords, t: string) => qOf(c, "incoming", RT, neg(t));

// Responses (coverage §6). A negates row: key {role negates, target Ref(t)}, Pointer of c at 0.
const NEG_EMPTY = clean(response(RT, POINTER_T, []));
const negBy = (c: string, t: string) => clean(response(RT, POINTER_T, [row(neg(t), pointer(null, 0, c, "negates", tg.ref(t)))]));
const PROOF_OF: Record<string, string> = { [n]: hex(file("n-proof.cbor")), [m]: hex(file("m-proof.cbor")) };
const H_EMPTY = clean(bodyResp([]));
const P_EMPTY = clean(proofResp([]));

export type Component = "R" | "E" | "M" | "A";
/** One question of one snapshot: its number, component, q, committed response and the bodies behind its rows. */
export interface Question {
  readonly number: number;
  readonly component: Component;
  readonly q: string;
  readonly resp: string;
  readonly candidates: readonly Uint8Array[];
}

/** Every question a full run of One or Two can reach at a snapshot, by number. */
export function questionsOf(s: Snapshot): ReadonlyMap<number, Question> {
  const M = mAt(s);
  const A = aAt(s);
  const list: Question[] = [
    { number: 0, component: "R", q: qOf(R_AT, "body", REF_KEY_T, refKey(o1)), resp: H_O1, candidates: [O1] },
    { number: 1, component: "R", q: qOf(R_AT, "proof", REF_KEY_T, refKey(o1)), resp: P_O1, candidates: [O1] },
    { number: 2, component: "R", q: qOf(R_AT, "pointers", REF_KEY_T, refKey(o1)), resp: R_POINTERS, candidates: [O1] },
    { number: 3, component: "E", q: qOf(E_AT, "pointers", REF_KEY_T, refKey(e)), resp: E_POINTERS, candidates: [E] },
    // 4: measurement at O1 (b at 0, a at 0); 5: budget at E (b at 1, a at 1). M holds both acts at every snapshot.
    { number: 4, component: "M", q: incomingQ(M_REV[s], 0), resp: clean(REPORTS), candidates: [MA, MB] },
    { number: 5, component: "M", q: incomingQ(M_REV[s], 1), resp: clean(LIMITS_V), candidates: [MA, MB] },
    { number: 6, component: "M", q: mBodyQ(M_REV[s], ma), resp: clean(headers([ma])), candidates: [MA] },
    { number: 7, component: "M", q: proofQ(M, ma), resp: clean(proofs([ma])), candidates: [MA] },
    { number: 8, component: "M", q: bodyQ(M, mb), resp: clean(headers([mb])), candidates: [MB] },
    { number: 9, component: "M", q: proofQ(M, mb), resp: clean(proofs([mb])), candidates: [MB] },
    // n is held by M from Withdraw on; at Start these are never asked.
    { number: 10, component: "M", q: bodyQ(M, n), resp: clean(bodyResp([hr(n, N_SPEC)])), candidates: [N] },
    { number: 11, component: "M", q: proofQ(M, n), resp: clean(proofResp([pr(n, PROOF_OF[n]!, J)])), candidates: [N] },
    { number: 12, component: "M", q: negQ(M, ma), resp: NEG_EMPTY, candidates: [] },
    // 13: at Start M holds only a and b, so nothing negates b there.
    { number: 13, component: "M", q: negQ(M, mb), resp: s === "start" ? NEG_EMPTY : negBy(n, mb), candidates: s === "start" ? [] : [N] },
    { number: 14, component: "M", q: negQ(M, n), resp: NEG_EMPTY, candidates: [] },
    { number: 15, component: "A", q: negQ(A, ma), resp: NEG_EMPTY, candidates: [] },
    { number: 16, component: "A", q: negQ(A, mb), resp: NEG_EMPTY, candidates: [] },
    // 17: at Restore A's m negates n at position 0.
    { number: 17, component: "A", q: negQ(A, n), resp: s === "restore" ? negBy(m, n) : NEG_EMPTY, candidates: s === "restore" ? [M_BODY] : [] },
    { number: 18, component: "A", q: bodyQ(A, mb), resp: H_EMPTY, candidates: [] },
    { number: 19, component: "A", q: bodyQ(A, n), resp: H_EMPTY, candidates: [] },
    { number: 20, component: "A", q: proofQ(A, n), resp: P_EMPTY, candidates: [] },
    // §13's additions at Restore: the same key shapes, context omitted on negates.
    { number: 21, component: "M", q: bodyQ(M, m), resp: H_EMPTY, candidates: [] },
    { number: 22, component: "A", q: bodyQ(A, m), resp: clean(bodyResp([hr(m, M_SPEC)])), candidates: [M_BODY] },
    { number: 23, component: "M", q: proofQ(M, m), resp: P_EMPTY, candidates: [] },
    { number: 24, component: "A", q: proofQ(A, m), resp: clean(proofResp([pr(m, PROOF_OF[m]!, J)])), candidates: [M_BODY] },
    { number: 25, component: "M", q: negQ(M, m), resp: NEG_EMPTY, candidates: [] },
    { number: 26, component: "A", q: negQ(A, m), resp: NEG_EMPTY, candidates: [] },
  ];
  return new Map(list.map((x) => [x.number, x]));
}

// ---------------------------------------------------------------------------------------------
// §13's batch table: every use in order, by question number, and the step and kind of each batch.

export interface Batch {
  readonly site: string;
  /** Zero-based step of the run. Steps 0–6 are the reads at 1/0, 1/1, 2, 7, 13, 18 and 19; 7 is the correction at 24. */
  readonly step: number;
  readonly kind: "read" | "incoming" | "endpoint";
  /** The local demand number of the batch's first use within its step and kind. */
  readonly first: number;
  readonly qs: readonly number[];
}

export function batchesOf(s: Snapshot): Batch[] {
  const out: Batch[] = [
    { site: "1/0", step: 0, kind: "read", first: 0, qs: [0] },
    { site: "1/1", step: 1, kind: "read", first: 0, qs: [1] },
    { site: "2", step: 2, kind: "read", first: 0, qs: [2] },
    { site: "7", step: 3, kind: "read", first: 0, qs: [3] },
    { site: "13", step: 4, kind: "read", first: 0, qs: [5, 4] },
    { site: "18", step: 5, kind: "read", first: 0, qs: [8, 6] },
    { site: "19", step: 6, kind: "read", first: 0, qs: [9, 7] },
    { site: "b incoming", step: 7, kind: "incoming", first: 0, qs: [13, 16] },
  ];
  if (s === "start") {
    out.push({ site: "a incoming", step: 7, kind: "incoming", first: 2, qs: [12, 15] });
    return out;
  }
  out.push(
    { site: "n → b fields", step: 7, kind: "endpoint", first: 0, qs: [10, 19, 11, 20, 8, 18] },
    { site: "a incoming", step: 7, kind: "incoming", first: 2, qs: [12, 15] },
    { site: "n incoming", step: 7, kind: "incoming", first: 4, qs: [14, 17] },
  );
  if (s === "restore") {
    out.push(
      { site: "m → n fields", step: 7, kind: "endpoint", first: 6, qs: [21, 22, 23, 24] },
      { site: "m incoming", step: 7, kind: "incoming", first: 6, qs: [25, 26] },
    );
  }
  return out;
}

/** Every use in order, and the distinct questions in first-use order: the entries. */
export const usesOf = (s: Snapshot): number[] => batchesOf(s).flatMap((b) => b.qs);
export const entriesOf = (s: Snapshot): number[] => {
  const u = usesOf(s);
  return u.filter((x, i) => u.indexOf(x) === i);
};

/** §13's entry numbers per batch, transcribed from the table (Withdraw and Restore; Start ends at a with 12,13). */
export const PUBLISHED_ENTRIES: Record<Snapshot, readonly (readonly number[])[]> = {
  start: [[0], [1], [2], [3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13]],
  withdraw: [[0], [1], [2], [3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13, 14, 15, 6, 16], [17, 18], [19, 20]],
  restore: [[0], [1], [2], [3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13, 14, 15, 6, 16], [17, 18], [19, 20], [21, 22, 23, 24], [25, 26]],
};

/** §13's concatenation table: [octets, SHA-256]. */
export const CONCATENATIONS: Record<Snapshot, { uses: [number, string]; entries: [number, string]; responses: [number, string] }> = {
  start: {
    uses: [1_430, "e6a43883313300afcd9d81865ffe9ddc1042dd06ea152f3507db524447bb4ca2"],
    entries: [1_430, "e6a43883313300afcd9d81865ffe9ddc1042dd06ea152f3507db524447bb4ca2"],
    responses: [3_708, "a7bb4d428dc382b7a77aa7356aa0edf438e6835edfe024c7260d624305e4d623"],
  },
  withdraw: {
    uses: [2_192, "c325c45e47a773667703e9cbc7b2351d6488c18b6f63b1a7466dad5e2957c818"],
    entries: [2_103, "a73f44287bc2290e1b63e4e397be14193de86c51bdfc21c0b6a785e3bb564b7e"],
    responses: [5_032, "b665358e9f0621a758b1b5b9634e690a8aa5aa5f9f1f00f4c16a5eff8d4b8f7e"],
  },
  restore: {
    uses: [2_776, "aa2d303dacc32bcab9a2be325948dfde0ade7c5ee6898f51159cb517daee3022"],
    entries: [2_687, "94e0419c05613fc215e193065da944c527561c87b57d4599a556e55acaf62e01"],
    responses: [6_226, "c3f157f044eaddf183c4c1c7290fe423fc9a00f386a23512d2e15b755a116399"],
  },
};

// ---------------------------------------------------------------------------------------------
// Evidence and stores

const FILE_QS = new Set<string>();
/** The file's evidence where it holds q, else freshly signed for the committed response (handoff §4). */
export function evidenceOf(q: string, committed: string): Evidence {
  let ev: Evidence | undefined;
  try {
    ev = fileEvidence(q);
  } catch {
    ev = undefined;
  }
  if (ev !== undefined && ev.o !== undefined && ev.z !== undefined && ev.po !== undefined && ev.pz !== undefined) {
    FILE_QS.add(q);
    return ev;
  }
  return fresh(q, committed);
}

export interface Lab {
  readonly snapshot: Snapshot;
  readonly R: Store;
  readonly E: Store;
  readonly M: Store;
  readonly A: Store;
  readonly questions: ReadonlyMap<number, Question>;
  readonly evidence: ReadonlyMap<number, Evidence>;
}

/**
 * The four stores at a snapshot, every reachable question listed with its evidence. Withhold an
 * answer by question number: the store then delivers no response and no candidates, with its
 * coverage evidence still listed. `skipEvidence` omits the observation of a question instead. `extra` adds unrelated holdings that no run of these programs asks.
 * `stipulated` signs every question's coverage afresh (handoff §4) and reads no withdrawal file.
 */
export function labOf(s: Snapshot, o: { withhold?: readonly number[]; skipEvidence?: readonly number[]; extra?: boolean; stipulated?: boolean } = {}): Lab {
  const stores: Record<Component, Store> = { R: store(), E: store(), M: store(), A: store() };
  const questions = questionsOf(s);
  const evidence = new Map<number, Evidence>();
  for (const x of questions.values()) {
    const target = stores[x.component];
    // stipulated: every observation and receipt freshly signed from the stipulated holdings (handoff
    // §4), no evidence read from the withdrawal file.
    const ev = o.stipulated === true ? fresh(x.q, x.resp) : evidenceOf(x.q, x.resp);
    evidence.set(x.number, ev);
    if (o.skipEvidence?.includes(x.number)) {
      // The observation is omitted: the store pins no observation for q.
      target.pins.set(x.q, () => []);
    } else {
      target.pins.set(x.q, () => [pinOf(K, J, sha(ev.o))]);
      target.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
      target.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
    }
    const withheld = o.withhold?.includes(x.number) === true;
    target.answers.set(x.q, () => ({ response: withheld ? null : unhex(x.resp), candidates: withheld ? [] : x.candidates }));
  }
  if (o.extra === true) {
    // Unreachable holdings: questions no run asks (a different Ref under each index), never called.
    for (const c of ["M", "A"] as const) {
      const at = c === "M" ? mAt(s) : aAt(s);
      for (const q of [bodyQ(at, o1), proofQ(at, e), negQ(at, o1)]) {
        stores[c].pins.set(q, () => { throw new Error("an unreachable holding was asked"); });
        stores[c].answers.set(q, () => { throw new Error("an unreachable holding was asked"); });
      }
    }
  }
  return { snapshot: s, ...stores, questions, evidence };
}

/** Table R, E, M, A at positions 0 to 3 (or in the order given), each route logging to `log`. */
export function tableOf(lab: Lab, log: Call[], o: { guard?: () => void; order?: readonly Component[] } = {}): ContextColumn[] {
  const g = o.guard ?? (() => {});
  const at: Record<Component, Coords> = { R: R_AT, E: E_AT, M: mAt(lab.snapshot), A: aAt(lab.snapshot) };
  return (o.order ?? ["R", "E", "M", "A"]).map((c) => declared(guarded(column(c, at[c], lab[c], log), g)));
}

/** Positions of R, E, M and A in a table order. */
export const positionsOf = (order: readonly Component[] = ["R", "E", "M", "A"]) =>
  Object.fromEntries(order.map((c, i) => [c, i])) as Record<Component, number>;

/** lab = R, engineering = E, maps = M, changes = (M, A), for any table order. */
export const bindOf = (order: readonly Component[] = ["R", "E", "M", "A"]): [string, number[]][] => {
  const p = positionsOf(order);
  return [["lab", [p.R]], ["engineering", [p.E]], ["maps", [p.M]], ["changes", [p.M, p.A]]];
};

/** The callbacks of a batch's new questions in order: every pins, every answer, then each observation and receipt lookup. */
export function callsOf(lab: Lab, qs: readonly number[]): Call[] {
  const x = (k: number) => lab.questions.get(k)!;
  return [
    ...qs.map((k): Call => ({ route: x(k).component, kind: "pins", arg: x(k).q })),
    ...qs.map((k): Call => ({ route: x(k).component, kind: "answer", arg: x(k).q })),
    ...qs.flatMap((k): Call[] => {
      const ev = lab.evidence.get(k)!;
      return [{ route: x(k).component, kind: "lookup", arg: sha(ev.o) }, { route: x(k).component, kind: "lookup", arg: sha(ev.z) }];
    }),
  ];
}

/** Every callback of a full run, batch by batch, new entries only. */
export function allCallsOf(lab: Lab): Call[] {
  const seen = new Set<number>();
  const out: Call[] = [];
  for (const b of batchesOf(lab.snapshot)) {
    const fresh = b.qs.filter((k) => !seen.has(k));
    for (const k of fresh) seen.add(k);
    out.push(...callsOf(lab, fresh));
  }
  return out;
}

/** The delivered octets of one entry: q, both evidence bodies and their proofs, the response and candidates. */
export function deliveredOf(lab: Lab, k: number): number {
  const x = lab.questions.get(k)!;
  const ev = lab.evidence.get(k)!;
  return unhex(x.q).length + ev.o.length + ev.po.length + ev.z.length + ev.pz.length + unhex(x.resp).length +
    x.candidates.reduce((t, c) => t + c.length, 0);
}

/** Whether the file supplied the evidence of q (for the derivation tests). */
export const fromFile = (q: string) => FILE_QS.has(q);

assert.equal(sha(M_BODY), m);

// ---------------------------------------------------------------------------------------------
// Program syntax for small correction programs (11 §§3–4), by hand

/** Expression and rule syntax as hex. */
export const RX = {
  row: ar(tx("row")),
  field: (e: string, s: string) => ar(tx("field"), e, tx(s)),
  local: (nm: string) => ar(tx("local"), tx(nm)),
  param: (nm: string) => ar(tx("param"), tx(nm)),
  bool: (b: boolean) => ar(tx("literal"), ar("00", b ? "f5" : "f4")),
  text: (t: string) => ar(tx("literal"), ar("02", tx(t))),
  num: (z: number) => ar(tx("literal"), ar("01", ar(z < 24 ? z.toString(16).padStart(2, "0") : "18" + z.toString(16).padStart(2, "0"), "01"))),
  kase: (o: string, a: string, nm: string, p: string) => ar(tx("case"), o, a, tx(nm), p),
  bin: (tag: string, l: string, r: string) => ar(tx(tag), l, r),
  not: (e: string) => ar(tx("not"), e),
  matching: (p: string) => ar(tx("matching"), p),
  pointer: (p: string) => ar(tx("pointer"), p),
};
/** One's two tests (verified self-retraction, 08 §4), as in instruction 24. */
export const TEST0 = RX.bin("or",
  RX.not(RX.kase(RX.field(RX.row, "sourceHeader"), RX.bool(false), "s", RX.bin("member", RX.field(RX.local("s"), "author"), RX.field(RX.row, "sourceSigners")))),
  RX.kase(RX.field(RX.row, "targetHeader"), RX.bool(true), "t", RX.bool(false)));
export const TEST1 = RX.kase(RX.field(RX.row, "sourceHeader"), RX.bool(false), "s",
  RX.kase(RX.field(RX.row, "targetHeader"), RX.bool(false), "t", RX.bin("eq", RX.field(RX.local("s"), "author"), RX.field(RX.local("t"), "author"))));
/** A rule [tests, fallback]. */
export const ruleOf = (tests: readonly (readonly [string, string])[], fallback: string) => ar(ar(...tests.map(([e, d]) => ar(e, tx(d)))), tx(fallback));
export const ONE_RULE = ruleOf([[TEST0, "ignore"], [TEST1, "suppress"]], "dispute");
/** ["correct", D, S, roles, H, P, rule]: D and roles are relation operands, S, H and P slot names. */
export const correctOp = (D: string, S: string, roles: string, H: string, P: string, rule: string) =>
  ar(tx("correct"), D, tx(S), roles, tx(H), tx(P), rule);
/** The 08 §6 types and the two operand types. */
export const SEEDS_T = ar("0d", ar("0e", ar(ar(tx("ref"), "06"))));
export const ROLES_T = ar("0d", ar("0e", ar(ar(tx("role"), "02"))));
export const CAUSES_T = ar("0d", ar("0e", ar(ar(tx("disputes"), ar("0d", "06")), ar(tx("suppressors"), ar("0d", "06")), ar(tx("target"), "06"))));
export const DECISIONS_T = ar("0d", ar("0e", ar(ar(tx("disposition"), "02"), ar(tx("effective"), "00"), ar(tx("source"), "06"), ar(tx("target"), "06"))));

/** List q in a store with fresh evidence of its committed response (handoff §4). */
export function listFresh(s: Store, q: string, resp: string, candidates: readonly Uint8Array[], deliver = true): Evidence {
  const ev = fresh(q, resp);
  s.pins.set(q, () => [pinOf(K, J, sha(ev.o))]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
  s.answers.set(q, () => ({ response: deliver ? unhex(resp) : null, candidates: deliver ? candidates : [] }));
  return ev;
}
export { negQ as negQuestion, bodyQ as bodyQuestion, proofQ as proofQuestion, qOf as questionOf, NEG_EMPTY, negBy, H_EMPTY, P_EMPTY };
