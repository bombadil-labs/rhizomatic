// Hand fixtures for slice 3.42 (docs/alg2/3-42-slots.md): Compare and its parent from program
// bytes §10, One's four slot declarations, the four Withdraw columns R, E, M and A, and the
// signed answers of coverage §6 at questions 8, 10, 18 and 19. Everything here is assembled by the
// hand encoder and signer of ./hand.ts, ./policy-fixture.ts and ./calls-fixture.ts, or sliced from
// committed vector files by CBOR heads alone; no witness code builds an expected value.

import { arrayItems } from "./computed-fixture.ts";
import { ar, author, clean, COVERAGE, file, hex, J, K, MB, MB_SPEC, mb, N, n, N_SPEC, OBSERVATION, observation, qHex, receipt, REF_KEY_T, refKey, sha, tx, unhex, withdrawalEvidence, wrap } from "./hand.ts";
import { bodyResp, column, decl, H_T, hr, I_, I_T, opd, pinOf, program, qValue, store, X, type Call, type Coords, type Store } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";

export { ar, clean, hex, sha, tx, unhex };

// ---------------------------------------------------------------------------------------------
// Program bytes §10

/** The hex of each entry of one section of a handoff program: 4 is the slot section. */
export function section(name: string, index: number): string[] {
  const bytes = file(name);
  const root = arrayItems(bytes, 0);
  const [s] = root.items[index]!;
  return arrayItems(bytes, s).items.map(([a, b]) => hex(bytes.subarray(a, b)));
}

/** One's slot section, in order lab, engineering, maps, changes. */
export const ONE_SLOTS = section("one.cbor", 4);
export const Q_PARAM = decl.param("q", "relation", I_T);
export const KEY = X.field(X.row, "key");
export const COMPARE = clean(program({
  params: [Q_PARAM],
  slots: [decl.slot("look"), decl.slot("check")],
  instructions: [
    decl.ins("h", I_.read("look", "body", opd("q"))),
    decl.ins("ids", I_.project(opd("h", "rows"), KEY)),
    decl.ins("v", I_.read("check", "body", opd("ids", "rows"))),
  ],
  outputs: [decl.out("seen", H_T, opd("h", "rows")), decl.out("again", H_T, opd("v", "rows"))],
}));
export const PIN_COMPARE = sha(COMPARE);
/** F: Compare's exact interface. */
export const COMPARE_IFACE = iface([Q_PARAM], [decl.slot("look"), decl.slot("check")], [port("seen", H_T), port("again", H_T)]);
export const callCompare = (look: string, check: string, selected: readonly string[], importName = "compare") =>
  call(importName, [arg("q", "relation", opd("q"))], [src("look", look), src("check", check)], selected);
export const OUT = decl.ins("out", callCompare("maps", "changes", ["again"]));
export const BACK = decl.ins("back", callCompare("changes", "maps", ["seen", "again"]));
export const PARENT_OUTPUTS = [
  decl.out("viaMaps", H_T, opd("out", "again")),
  decl.out("viaChanges", H_T, opd("back", "again")),
  decl.out("allChanges", H_T, opd("back", "seen")),
];
export const PARENT = clean(program({
  params: [Q_PARAM],
  slots: ONE_SLOTS,
  imports: [imp("compare", PIN_COMPARE, COMPARE_IFACE)],
  instructions: [OUT, BACK],
  outputs: PARENT_OUTPUTS,
}));
export const PARENT_LABELS = ["viaMaps", "viaChanges", "allChanges"] as const;

// ---------------------------------------------------------------------------------------------
// Values and questions (receipts §4, coverage §6)

/** q = {b, n}: b precedes n by Ref. */
export const Q_BN = qValue([mb, n]);
export const Q_N = qValue([n]);
export const HEADERS_BN = bodyResp([hr(mb, MB_SPEC), hr(n, N_SPEC)]);
export const HEADERS_N = bodyResp([hr(n, N_SPEC)]);
export const HEADER_B = bodyResp([hr(mb, MB_SPEC)]);
export const EMPTY_H = bodyResp([]);

export const R_AT: Coords = { source: "52", revision: "01", boundary: "01" };
export const E_AT: Coords = { source: "45", revision: "01", boundary: "01" };
export const M_AT: Coords = { source: "4d", revision: "02", boundary: "01" };
export const A_AT: Coords = { source: "41", revision: "01", boundary: "01" };
export const bodyAt = (c: Coords, r: string) => clean(qHex(c.source, c.revision, c.boundary, null, "body", REF_KEY_T, refKey(r)));
/** Questions 8, 10, 18 and 19 of coverage §6. */
export const Q8 = bodyAt(M_AT, mb);
export const Q10 = bodyAt(M_AT, n);
export const Q18 = bodyAt(A_AT, mb);
export const Q19 = bodyAt(A_AT, n);

export const FILE = withdrawalEvidence();
export const receiptOf = (ob: Uint8Array) => FILE.receipts.get(hex(ob.subarray(ob.length - 33, ob.length - 1)))!;

/** One question's coverage evidence: J's observation, K's receipt and their author proofs. */
export interface Evidence { readonly o: Uint8Array; readonly z: Uint8Array; readonly po: Uint8Array; readonly pz: Uint8Array }
export const fileEvidence = (q: string): Evidence => {
  const o = FILE.observations.get(q)!;
  const z = receiptOf(o);
  return { o, z, po: FILE.proofs.get(sha(o))!, pz: FILE.proofs.get(sha(z))! };
};

/** One answer: what the answer function delivers (null withholds it) and the candidate bodies. */
export interface Answer { readonly delivered: string | null; readonly candidates: readonly Uint8Array[] }

/** List q in a store with the file's signed coverage evidence at Withdraw. */
export function fromFile(s: Store, q: string, a: Answer): Evidence {
  const ev = fileEvidence(q);
  s.pins.set(q, () => [pinOf(K, J, sha(ev.o))]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
  s.answers.set(q, () => ({ response: a.delivered === null ? null : unhex(a.delivered), candidates: a.candidates }));
  return ev;
}

/** List q with fresh stipulated evidence committing to `committed` (handoff §4 shape). */
export function fresh(s: Store, q: string, committed: string, a: Answer): Evidence {
  const z = wrap(K, COVERAGE, receipt(q, "01", sha(committed)));
  const o = wrap(J, OBSERVATION, observation(q, K, "01", [sha(z)]));
  const ev = { o, z, po: author(o), pz: author(z) };
  s.pins.set(q, () => [pinOf(K, J, sha(o))]);
  s.held.set(sha(o), () => ({ bodies: [o], proofs: [ev.po] }));
  s.held.set(sha(z), () => ({ bodies: [z], proofs: [ev.pz] }));
  s.answers.set(q, () => ({ response: a.delivered === null ? null : unhex(a.delivered), candidates: a.candidates }));
  return ev;
}

export interface Withdraw {
  readonly M: Store;
  readonly A: Store;
  readonly R: Store;
  readonly E: Store;
  readonly evidence: Map<string, Evidence>;
}

/** M at revision 02 holds b and n; A at 01 holds neither. Withhold one answer by question. */
export function withdraw(o: { withhold?: string } = {}): Withdraw {
  const M = store();
  const A = store();
  const evidence = new Map<string, Evidence>();
  const put = (s: Store, q: string, delivered: string, candidates: readonly Uint8Array[]) =>
    evidence.set(q, fromFile(s, q, { delivered: o.withhold === q ? null : delivered, candidates }));
  put(M, Q8, HEADER_B, [MB]);
  put(M, Q10, bodyResp([hr(n, N_SPEC)]), [N]);
  put(A, Q18, EMPTY_H, []);
  put(A, Q19, EMPTY_H, []);
  return { M, A, R: store(), E: store(), evidence };
}

/** The four columns R, E, M and A at Withdraw, in that table order unless reordered. */
export function columnsOf(w: Withdraw, log: Call[], armed = false) {
  return {
    R: column("R", R_AT, w.R, log, armed),
    E: column("E", E_AT, w.E, log, armed),
    M: column("M", M_AT, w.M, log, armed),
    A: column("A", A_AT, w.A, log, armed),
  };
}

/**
 * The callbacks of one step's new entries, each [route, q] in demand order: every pins, every
 * answer, then each observation and receipt lookup.
 */
export function callsFor(news: readonly (readonly [route: string, q: string])[], evidence: ReadonlyMap<string, Evidence>): Call[] {
  return [
    ...news.map(([route, q]): Call => ({ route, kind: "pins", arg: q })),
    ...news.map(([route, q]): Call => ({ route, kind: "answer", arg: q })),
    ...news.flatMap(([route, q]): Call[] => {
      const ev = evidence.get(q)!;
      return [{ route, kind: "lookup", arg: sha(ev.o) }, { route, kind: "lookup", arg: sha(ev.z) }];
    }),
  ];
}

export { column, decl, H_T, I_, I_T, opd, program, store, X, iface, imp, port, src, call, arg, type Call, type Coords, type Store };
export { mb, n, MB, N, MB_SPEC, N_SPEC };
