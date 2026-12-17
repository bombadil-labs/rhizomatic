// Hand fixtures for slice 3.44 (docs/alg2/3-44-threshold.md): At1 and At2 of program bytes §12,
// made by the three stated edits to One and Two, their typed arguments, the values of §12's table,
// the ten Withdraw questions of coverage §6 that the stores must answer, and keyed routes for R, E,
// M and A. Everything here is assembled by the hand encoder and signer of ./hand.ts,
// ./policy-fixture.ts, ./calls-fixture.ts and ./computed-fixture.ts, or sliced from committed
// vector files by CBOR heads alone; no witness code builds an expected value.

import assert from "node:assert/strict";
import type { ContextColumn } from "../src/program.ts";
import type { Column } from "../src/acquire.ts";
import { section } from "./calls-fixture.ts";
import {
  CANDIDATES, fileEvidence, freshStore, headers, incomingQ, KEY_T, listed, proofs, questions, RESPONSES, withdrawStore, type Answer,
  type Evidence,
} from "./computed-fixture.ts";
import {
  ar, bs, clean, e, E, hd, hex, J, K, MA, ma, MB, mb, n, O1, o1, O1_PROOF, O1_SPEC, pointer, POINTER_T, qHex, rec, REF_KEY_T, refKey,
  response, row, sha, tg, tx, unhex,
} from "./hand.ts";
import {
  bodyResp, column, decl, gValue, hr, I_, I_T, LAB, opd, pinOf, pr, program, proofResp, qValue, standalone, store, useP, X,
  type Call, type Coords, type Store,
} from "./policy-fixture.ts";

export { ar, bs, clean, hex, sha, tx, unhex, decl, I_, I_T, opd, program, X, J, K, ma, mb, n, o1, e, MA, MB, O1, E };
export type { Call, Store, Evidence, Answer };

// ---------------------------------------------------------------------------------------------
// Program bytes §12: At1 and At2

/** Parameter 3: allow, a relation of {ref Ref}. */
export const ALLOW_PARAM = decl.param("allow", "relation", I_T);
/** The new declaration at instruction 24. */
export const STANDING = decl.ins("standing", I_.match(opd("d", "rows"), opd("allow"), X.row, X.row, "present"));

/** The three edits of §12 to One or Two, every other item copied by its exact octets. */
export function atProgram(name: "one.cbor" | "two.cbor"): string {
  const params = section(name, 3);
  const instructions = section(name, 6);
  assert.equal(instructions.length, 32);
  const from = clean(opd("standing", "survivors"));
  const to = clean(opd("standing", "rows"));
  const at25 = instructions[25]!;
  assert.equal(at25.split(from).length, 2, "the first operand of instruction 25 occurs once");
  instructions[24] = STANDING;
  instructions[25] = at25.replace(from, to);
  return clean(program({
    params: [...params, ALLOW_PARAM],
    slots: section(name, 4),
    imports: section(name, 5),
    instructions,
    outputs: section(name, 7),
  }));
}
export const AT1 = atProgram("one.cbor");
export const AT2 = atProgram("two.cbor");
export const PIN_AT1 = sha(AT1);
export const PIN_AT2 = sha(AT2);
/** One more output, `["signed",I,["d","rows"]]`, appended to a root. */
export const withSigned = (root: string): string => {
  // The root keeps eight items; its last item, the outputs array, gains one entry.
  const outputs = section("one.cbor", 7);
  const tail = clean(ar(...outputs));
  assert.ok(root.endsWith(tail));
  return root.slice(0, root.length - tail.length) + clean(ar(...outputs, decl.out("signed", I_T, opd("d", "rows"))));
};

// ---------------------------------------------------------------------------------------------
// Arguments (handoff §1, lab authority §1)

export const REPORT = standalone("06", bs(o1));
export const BUDGET = standalone("06", bs(e));
const ROSTERS = [1, 2, 3].map((i) => sha(LAB(`roster-${i}.cbor`)));
/** g at editions 01, 02 and 03: K is a member at 01 and 02 only. */
export const G: Record<1 | 2 | 3, string> = {
  1: gValue(ROSTERS[0]!, "01", [K]),
  2: gValue(ROSTERS[1]!, "02", [K]),
  3: gValue(ROSTERS[2]!, "03", []),
};
/** allow: one row per Ref, Ref order. */
export const allow = (refs: readonly string[]) => qValue(refs);

// ---------------------------------------------------------------------------------------------
// The values of §12, by hand (05 §§1–3)

const NUM = "01";
const BOOL = "00";
const REF_T = "06";
const number = (num: number, den: number) => ar(hd(0, num), hd(0, den));
/** A pointers row type: {key {ref Ref}, value Pointer}. */
export const PTR_ROW_T = rec(["key", REF_KEY_T], ["value", POINTER_T]);
/** An expanded row type for an Option of Number: {left R, value Number}. */
export const OPENED_T = rec(["left", PTR_ROW_T], ["value", NUM]);
export const MS_T = ar("0d", OPENED_T);
export const PAIR_T = ar("0d", rec(["left", OPENED_T], ["right", OPENED_T]));
export const U_T = rec(["account", "02"], ["lab", "05"], ["purpose", "02"], ["scope", "05"]);
/** x's type: {budget Ref, report Ref, use U}. */
export const X_T = rec(["budget", REF_T], ["report", REF_T], ["use", U_T]);
export const COUNTS_T = ar("0d", rec(["key", X_T], ["total", NUM]));
export const SUPPORT_T = ar("0d", rec(["question", X_T], ["verdict", BOOL], ["witness", REF_T]));
export const VERDICTS_T = ar("0d", rec(["question", X_T], ["verdict", BOOL]));
export const DOMAIN_T = ar("0d", rec(["key", X_T]));

/** The pointer rows of O1 and E (coverage §6 questions 2 and 3): key {ref}, context None. */
export const O1_AT_0 = row(refKey(o1), pointer(null, 0, o1, "observed", O1_SPEC.pointers[0]![1]));
export const O1_AT_1 = row(refKey(o1), pointer(null, 1, o1, "elapsedMs", tg.num(1000, 1)));
export const E_AT_0 = row(refKey(e), pointer(null, 0, e, "limitSeconds", tg.num(4, 5)));
/** ms and cap rows: the whole input row and the opened Number. */
export const MS_ROW = ar(O1_AT_1, number(1000, 1));
export const CAP_ROW = ar(E_AT_0, number(4, 5));
/** x = (budget = Ref(E), report = Ref(O1), use = U). */
export const X_PAYLOAD = ar(bs(e), bs(o1), useP());

export const V12 = {
  allowBAN: allow([mb, ma, n]),
  ms: standalone(MS_T, ar(MS_ROW)),
  cap: standalone(MS_T, ar(CAP_ROW)),
  over: standalone(PAIR_T, ar(ar(MS_ROW, CAP_ROW))),
  overEmpty: standalone(PAIR_T, ar()),
  counts: (total: number) => standalone(COUNTS_T, ar(ar(X_PAYLOAD, number(total, 1)))),
  /** Support rows in Ref order: b (b6…) precedes a (d3…). */
  support: (refs: readonly string[]) =>
    standalone(SUPPORT_T, ar(...refs.slice().sort().map((r) => ar(X_PAYLOAD, "f5", bs(r))))),
  verdicts: (present: boolean) => standalone(VERDICTS_T, present ? ar(ar(X_PAYLOAD, "f5")) : ar()),
  domain: standalone(DOMAIN_T, ar(ar(X_PAYLOAD))),
  signed: (refs: readonly string[]) => qValue(refs),
} as const;

/** §12's value table: [name, hex, octets, SHA-256]. */
export const VALUE_TABLE = (): [string, string, number, string][] => [
  ["allow b,a,n", V12.allowBAN, 146, "114316e3e231709e063440c95b19d463d2d48fad513ebd8cca75aa516c3d3286"],
  ["ms", V12.ms, 218, "c517a89797b60b4db34108a86dfc4b9768bf3153b11bdfe82c4314650e24e87d"],
  ["cap", V12.cap, 217, "a35a8601da6590df8dc391d4d1d8102eddf937958d0dd603a12023705945a036"],
  ["over", V12.over, 420, "6bcc83470092c54efcc2cd6e091c16a65ef5060adbfa28b99ef59f9966347d45"],
  ["counts 2", V12.counts(2), 220, "893fa06d5ad5b47544af7bfa26a96ce3d55d22185b6957d3dc898c4d56f3be5d"],
  ["counts 1", V12.counts(1), 220, "8e5d693912cd39e51f7c9a3d233fc4a53dcda5b15b4e7a54828eac16f5489ac4"],
  ["counts 0", V12.counts(0), 220, "bea8cf441c2e5bb00e332a6fd9198aa66dbb7223ca5835c2119d61e941646d5d"],
  ["support b,a", V12.support([mb, ma]), 410, "39952d6ed4cd735e480d4c314afcf1a53cfc3b91084d93b834047af5a64a1559"],
  ["support a", V12.support([ma]), 269, "62cc55c9037691aab464e175f04e6a836cb4018867075b872a58fd6df2200e4b"],
  ["support b", V12.support([mb]), 269, "de8d5f1175024ffc10a12241ce1d8a1a34bb588f622f69939f3c94a5c23e6ac0"],
  ["support empty", V12.support([]), 128, "5b2340a17a13d07e72d56e351caf2dbd13503a2e53aa407e27f3bbaeca080960"],
  ["verdicts with x", V12.verdicts(true), 225, "35164e510d1faf67ba81f763b387ba220a15c9a5be97667b694ae2d117763adc"],
  ["verdicts empty", V12.verdicts(false), 118, "560c8c39c37355574306ce6d06ec187408cb3a3e0fea9d2f54d490dd22efd52c"],
];

// ---------------------------------------------------------------------------------------------
// The ten questions of §12 "What the stores must answer" (coverage §6 numbering)

export const R_AT: Coords = { source: "52", revision: "01", boundary: "01" };
export const E_AT: Coords = { source: "45", revision: "01", boundary: "01" };
export const M_AT: Coords = { source: "4d", revision: "02", boundary: "01" };
export const A_AT: Coords = { source: "41", revision: "01", boundary: "01" };
const q = (c: Coords, at: bigint | null, index: string, r: string) => clean(qHex(c.source, c.revision, c.boundary, at, index, REF_KEY_T, refKey(r)));
const incomingAt = (at: bigint | null, p: 0 | 1) => {
  const h = incomingQ("02", p);
  if (at === null) return h;
  // Replace the history clock (f6, just before the index) by the time.
  const index = tx("incoming");
  const marker = "f6" + index;
  assert.equal(h.split(marker).length, 2);
  return h.replace(marker, hd(0, at) + index);
};
/** The questions in run entry order 0–9: R body, R proof, R pointers, E pointers, M incoming 5 and 4, M body 8 and 6, M proof 9 and 7. */
export const questionsAt = (at: bigint | null): string[] => {
  const m = questions("02");
  const fix = (h: string) => {
    if (at === null) return h;
    const marker = "f6" + (h.includes(tx("body")) ? tx("body") : tx("proof"));
    assert.equal(h.split(marker).length, 2);
    return h.replace(marker, hd(0, at) + marker.slice(2));
  };
  return [
    q(R_AT, at, "body", o1), q(R_AT, at, "proof", o1), q(R_AT, at, "pointers", o1), q(E_AT, at, "pointers", e),
    incomingAt(at, 1), incomingAt(at, 0), fix(m[2]!), fix(m[3]!), fix(m[4]!), fix(m[5]!),
  ];
};
export const QS = questionsAt(null);
export const QS7 = questionsAt(7n);
/** The coverage §6 question number of each run entry. */
export const COVERAGE_NUMBERS = [0, 1, 2, 3, 5, 4, 8, 6, 9, 7];

export const H_O1 = clean(bodyResp([hr(o1, O1_SPEC)]));
export const P_O1 = clean(proofResp([pr(o1, O1_PROOF, K)]));
export const R_POINTERS = clean(response(REF_KEY_T, POINTER_T, [clean(O1_AT_0), clean(O1_AT_1)]));
export const E_POINTERS = clean(response(REF_KEY_T, POINTER_T, [clean(E_AT_0)]));
/** The responses in entry order. */
export const RESPS = [H_O1, P_O1, R_POINTERS, E_POINTERS, ...RESPONSES];
/** One copy of each body behind the rows of each response, no extras. */
export const CANDS: readonly (readonly Uint8Array[])[] = [[O1], [O1], [O1], [E], ...CANDIDATES];
/** The route of each entry. */
export const ROUTES = ["R", "R", "R", "E", "M", "M", "M", "M", "M", "M"];
export const RESPONSE_OCTETS: readonly number[] = [251, 374, 397, 196, 382, 402, 251, 251, 374, 374];

/** §12's four concatenations: [name, hex, octets, SHA-256]. */
export const CONCATENATIONS = (): [string, string, number, string][] => [
  ["questions", QS.join(""), 978, "ba7a27c8882f7f9c5061656d0e65742b66ddc86a5c354b9350ac276b20ae29b4"],
  ["pins", QS.map((x) => sha(fileEvidence(x).o)).join(""), 320, "cbb2eb996b43086abdcd607d816839e6a1e8cd43d67fcf424474f7c1a8a97e6a"],
  ["responses", RESPS.join(""), 3_252, "b9eec251ab0d8745d911c82fa5102dc9cfd5bc02a25355fff62ee564d4e5d059"],
  ["questions at Time(7)", QS7.join(""), 978, "4578243702c92aeca60326be6c1a5e0592f69fa2e8f5934e628c70636d6d8a42"],
];

// ---------------------------------------------------------------------------------------------
// Stores at Withdraw

export interface Stores {
  readonly R: Store;
  readonly E: Store;
  readonly M: Store;
  readonly A: Store;
  /** Coverage evidence of each listed question. */
  readonly evidence: Map<string, Evidence>;
}

/** List q in s with the file's signed coverage, answering `delivered` (null withholds). */
function fromFile(s: Store, evidence: Map<string, Evidence>, x: string, delivered: string | null, candidates: readonly Uint8Array[]): void {
  const ev = fileEvidence(x);
  evidence.set(x, ev);
  s.pins.set(x, () => [pinOf(K, J, sha(ev.o))]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
  s.answers.set(x, () => ({ response: delivered === null ? null : unhex(delivered), candidates }));
}

/**
 * The Withdraw stores with the file's evidence for all ten questions. Withhold any answer by entry
 * number; A holds nothing that this run asks.
 */
export function stores(o: { withhold?: readonly number[] } = {}): Stores {
  const R = store();
  const E2 = store();
  const A = store();
  const evidence = new Map<string, Evidence>();
  const withheld = new Set(o.withhold ?? []);
  for (let i = 0; i < 4; i += 1) fromFile(i === 3 ? E2 : R, evidence, QS[i]!, withheld.has(i) ? null : RESPS[i]!, CANDS[i]!);
  const m = withdrawStore();
  for (const [x, ev] of m.evidence) evidence.set(x, ev);
  for (let i = 4; i < 10; i += 1) {
    if (!withheld.has(i)) continue;
    const x = QS[i]!;
    m.store.answers.set(x, () => ({ response: null, candidates: CANDS[i]! }));
  }
  return { R, E: E2, M: m.store, A, evidence };
}

/** Every question at Time(7) with fresh stipulated coverage of the same rows (handoff §4 shape). */
export function storesAt7(): Stores {
  const R = store();
  const E2 = store();
  const M = store();
  const evidence = new Map<string, Evidence>();
  QS7.forEach((x, i) => {
    const s = i < 3 ? R : i === 3 ? E2 : M;
    evidence.set(x, listed(s, x, RESPS[i]!, RESPS[i]!, CANDS[i]!));
  });
  return { R, E: E2, M, A: store(), evidence };
}

/** M at a fresh revision 03: fresh coverage of the six M questions, each answer as given (null withholds). */
export const M03: Coords = { source: "4d", revision: "03", boundary: "01" };
export const Q03 = questions("03");
export function freshM(answers: readonly { committed: string; delivered: string | null; candidates: readonly Uint8Array[] }[]) {
  const map = new Map<string, Answer>();
  answers.forEach((a, i) => map.set(Q03[i]!, a));
  return freshStore(map);
}
export { headers, proofs, RESPONSES, CANDIDATES, KEY_T, fileEvidence as fileEvidenceOf };

// ---------------------------------------------------------------------------------------------
// The table and its context

/** Trust (ASCII T, hex 01) of handoff §4. */
export const TRUST = { authority: "54", choice: "01" } as const;
export const declared = (c: Column): ContextColumn => ({
  ...c, generation: 2, profile: "preview.1", trust: { authority: unhex(TRUST.authority), choice: unhex(TRUST.choice) },
});
/** Every route of a column runs `guard` first, so a test can arm the routes after a run. */
export function guarded(c: Column, guard: () => void): Column {
  const { pins, lookup, answer } = c;
  return {
    ...c,
    pins: (x) => { guard(); return pins(x); },
    lookup: ((ref: Uint8Array) => { guard(); return lookup(ref); }) as Column["lookup"],
    answer: (x) => { guard(); return answer!(x); },
  };
}
/** Table R, E, M, A at positions 0 to 3. */
export function tableOf(s: Stores, log: Call[], o: { guard?: () => void; m?: Coords } = {}): ContextColumn[] {
  const g = o.guard ?? (() => {});
  return [
    declared(guarded(column("R", R_AT, s.R, log), g)),
    declared(guarded(column("E", E_AT, s.E, log), g)),
    declared(guarded(column("M", o.m ?? M_AT, s.M, log), g)),
    declared(guarded(column("A", A_AT, s.A, log), g)),
  ];
}
export const R_ = 0;
export const E_ = 1;
export const M_ = 2;
export const A_ = 3;
/** lab = R, engineering = E, maps = M, changes = (M, A). */
export const BIND: [string, number[]][] = [["lab", [R_]], ["engineering", [E_]], ["maps", [M_]], ["changes", [M_, A_]]];

/**
 * The callbacks of each new entry in demand order within its step, steps in run order: every pins,
 * every answer, then each observation and receipt lookup. Steps: 1/0, 1/1, 2, 7, 13 (two), 18 (two), 19 (two).
 */
export function callsOf(qs: readonly string[], evidence: ReadonlyMap<string, Evidence>, upTo = 10): Call[] {
  const steps = [[0], [1], [2], [3], [4, 5], [6, 7], [8, 9]];
  const out: Call[] = [];
  for (const step of steps) {
    const mine = step.filter((i) => i < upTo);
    if (mine.length === 0) break;
    for (const i of mine) out.push({ route: ROUTES[i]!, kind: "pins", arg: qs[i]! });
    for (const i of mine) out.push({ route: ROUTES[i]!, kind: "answer", arg: qs[i]! });
    for (const i of mine) {
      const ev = evidence.get(qs[i]!)!;
      out.push({ route: ROUTES[i]!, kind: "lookup", arg: sha(ev.o) }, { route: ROUTES[i]!, kind: "lookup", arg: sha(ev.z) });
    }
  }
  return out;
}
