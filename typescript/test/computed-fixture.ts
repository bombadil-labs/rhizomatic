// Hand fixtures for slice 3.40 (docs/alg2/3-40-computed-reads.md): the §8 program of program bytes,
// its typed arguments, results, questions and responses (05 §§1–3, 06 §1), and keyed routes for
// the maps slot bound to M. Everything here is assembled by the hand encoder and signer of
// ./hand.ts and ./policy-fixture.ts or read from committed vector files; no witness code builds
// an expected value.

import assert from "node:assert/strict";
import {
  ar, author, bs, clean, COVERAGE, file, hd, hex, INCOMING_T, incomingKey, J, K, MA, MA_SPEC, MB, MB_SPEC, OBSERVATION, observation,
  pointer, POINTER_T, qHex, receipt, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex, withdrawalEvidence, wrap, e, ma, mb, o1,
} from "./hand.ts";
import {
  bodyResp, column, decl, H_T, hr, I_, I_T, offer, opd, pinOf, pr, program, proofResp, qValue, standalone, store, X,
  type Call, type Coords, type Store,
} from "./policy-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Program bytes §8: the common middle of One and Two

const V = X.field(X.row, "value");
export const REF = X.field(V, "ref");
const number = (n: number, d: number) => ar(hd(0, n), hd(0, d));
/** position and role of an incoming row, as in One's reports and limits. */
export const positionFilter = (position: number, role: string) =>
  X.bin("and", X.bin("eq", X.field(V, "position"), X.literal("01", number(position, 1))), X.bin("eq", X.field(V, "role"), X.literal("02", tx(role))));
/** One incoming key row: context None, the role, and the parameter injected as a Ref Target. */
export const keyRow = (role: string, param: string) =>
  X.record(["context", X.none("02")], ["role", X.literal("02", tx(role))], ["target", ar(tx("inject"), "06", X.param(param))]);
export const KEY_T = INCOMING_T.crt;
export const KEYS_T = ar("0d", KEY_T);

export const INSTRUCTIONS: readonly string[] = [
  decl.ins("keys", ar(tx("values"), KEY_T, ar(keyRow("measurement", "report"), keyRow("budget", "budget")))),
  decl.ins("hits", I_.read("maps", "incoming", opd("keys", "rows"))),
  decl.ins("reports", I_.where(opd("hits", "rows"), positionFilter(0, "measurement"))),
  decl.ins("limits", I_.where(opd("hits", "rows"), positionFilter(1, "budget"))),
  decl.ins("both", I_.match(opd("reports", "rows"), opd("limits", "rows"), REF, REF, "present")),
  decl.ins("ids", I_.project(opd("both", "rows"), X.record(["ref", REF]))),
  decl.ins("bodies", I_.read("maps", "body", opd("ids", "rows"))),
  decl.ins("proofs", I_.read("maps", "proof", opd("ids", "rows"))),
  decl.ins("issued", I_.where(opd("bodies", "rows"), X.bin("eq", X.field(V, "author"), X.literal("07", bs(J))))),
  decl.ins("verified", I_.match(opd("issued", "rows"), opd("proofs", "rows"),
    X.tuple(REF, X.field(V, "author")), X.tuple(REF, X.field(V, "signer")), "present")),
  decl.ins("d", I_.project(opd("verified", "rows"), X.record(["ref", REF]))),
];
export const AGAIN = decl.ins("again", I_.read("maps", "body", opd("d", "rows")));
export const PARAMS = [decl.param("report", "value", "06"), decl.param("budget", "value", "06")];
export const OUTPUTS = [
  decl.out("found", I_T, opd("ids", "rows")),
  decl.out("signed", I_T, opd("d", "rows")),
  decl.out("checked", H_T, opd("again", "rows")),
];
export const SECTION8 = program({ params: PARAMS, slots: [decl.slot("maps")], instructions: [...INSTRUCTIONS, AGAIN], outputs: OUTPUTS });

/** The octets of each item of one CBOR array, walked by heads only (02 §1). */
export function arrayItems(bytes: Uint8Array, start: number): { items: [number, number][]; end: number } {
  let at = start;
  const head = () => {
    const ib = bytes[at++]!;
    const ai = ib & 0x1f;
    let n = 0;
    if (ai < 24) n = ai;
    else for (let i = 0; i < 1 << (ai - 24); i += 1) n = n * 256 + bytes[at++]!;
    return { major: ib >> 5, n };
  };
  const skip = () => {
    let pending = 1;
    while (pending > 0) {
      pending -= 1;
      const { major, n } = head();
      if (major === 2 || major === 3) at += n;
      else if (major === 4) pending += n;
      else if (major === 6) pending += 1;
    }
  };
  const top = head();
  assert.equal(top.major, 4);
  const items: [number, number][] = [];
  for (let i = 0; i < top.n; i += 1) {
    const s = at;
    skip();
    items.push([s, at]);
  }
  return { items, end: at };
}

/** Instructions 12 through 22 of a 4,311-octet handoff program, each as hex. */
export function middle(name: string): string[] {
  const bytes = file(name);
  const root = arrayItems(bytes, 0);
  const [s, end] = root.items[6]!;
  const ins = arrayItems(bytes, s);
  assert.equal(ins.end, end);
  return ins.items.slice(12, 23).map(([a, b]) => hex(bytes.subarray(a, b)));
}

// ---------------------------------------------------------------------------------------------
// Values (05 §§1–3)

export const ref = (r: string) => standalone("06", bs(r));
/** The key payload of role at the Ref target. */
export const key = (role: string, target: string) => incomingKey({ context: null, role, target: tg.ref(target) });
export const KEYS = standalone(KEYS_T, ar(key("budget", e), key("measurement", o1)));
const HIT_T = ar("0d", ar("0e", ar(ar(tx("key"), KEY_T), ar(tx("value"), POINTER_T))));
/** The incoming row of mapping m at position p: role measurement at O1 for 0, budget at E for 1. */
export const hit = (m: string, p: 0 | 1) =>
  row(key(p === 0 ? "measurement" : "budget", p === 0 ? o1 : e), pointer(null, p, m, p === 0 ? "measurement" : "budget", tg.ref(p === 0 ? o1 : e)));
/** Rows of one key in Ref order: b precedes a. */
const byRef = (refs: readonly string[]) => refs.slice().sort();
export const incomingResp = (p: 0 | 1, refs: readonly string[]) => response(KEY_T, POINTER_T, byRef(refs).map((r) => clean(hit(r, p))));
export const HITS = standalone(HIT_T, ar(...[1, 0].flatMap((p) => byRef([ma, mb]).map((r) => clean(hit(r, p as 0 | 1))))));
export const REPORTS = incomingResp(0, [ma, mb]);
export const LIMITS_V = incomingResp(1, [ma, mb]);
export const IDS = qValue([ma, mb]);
export const SPEC: Record<string, typeof MA_SPEC> = { [ma]: MA_SPEC, [mb]: MB_SPEC };
export const BODY: Record<string, Uint8Array> = { [ma]: MA, [mb]: MB };
export const PROOF: Record<string, string> = { [ma]: hex(file("a-proof.cbor")), [mb]: hex(file("b-proof.cbor")) };
export const headers = (refs: readonly string[]) => bodyResp(refs.map((r) => hr(r, SPEC[r]!)));
export const proofs = (refs: readonly string[]) => proofResp(refs.map((r) => pr(r, PROOF[r]!, J)));
export const HEADERS = headers([ma, mb]);
export const PROOFS = proofs([ma, mb]);

// ---------------------------------------------------------------------------------------------
// Questions (receipts §4) and evidence at Withdraw (coverage §6)

export const M_AT = (revision: string): Coords => ({ source: "4d", revision, boundary: "01" });
export const incomingQ = (revision: string, p: 0 | 1) =>
  clean(qHex("4d", revision, "01", null, "incoming", KEY_T, key(p === 0 ? "measurement" : "budget", p === 0 ? o1 : e)));
export const bodyQ = (revision: string, r: string) => clean(qHex("4d", revision, "01", null, "body", REF_KEY_T, refKey(r)));
export const proofQ = (revision: string, r: string) => clean(qHex("4d", revision, "01", null, "proof", REF_KEY_T, refKey(r)));

/** Request numbers 0–5 at a revision: budget at E, measurement at O1, body b, body a, proof b, proof a. */
export const questions = (revision: string) =>
  [incomingQ(revision, 1), incomingQ(revision, 0), bodyQ(revision, mb), bodyQ(revision, ma), proofQ(revision, mb), proofQ(revision, ma)];
export const Q = questions("02");
/** Responses in the same order, as committed at Withdraw. */
export const RESPONSES = [LIMITS_V, REPORTS, headers([mb]), headers([ma]), proofs([mb]), proofs([ma])].map(clean);
/** Each answer carries one copy of each body its rows need, and no extras. */
export const CANDIDATES: readonly (readonly Uint8Array[])[] = [[MA, MB], [MA, MB], [MB], [MA], [MB], [MA]];

// Read on first use, never at module load: a module that only imports this one reads no file.
let withdrawalFile: ReturnType<typeof withdrawalEvidence> | undefined;
const FILE = { get receipts() { return (withdrawalFile ??= withdrawalEvidence()).receipts; },
  get observations() { return (withdrawalFile ??= withdrawalEvidence()).observations; },
  get proofs() { return (withdrawalFile ??= withdrawalEvidence()).proofs; } };
export const receiptOf = (ob: Uint8Array) => FILE.receipts.get(hex(ob.subarray(ob.length - 33, ob.length - 1)))!;

/** One question's coverage evidence: J's observation, K's receipt and their author proofs. */
export interface Evidence { readonly o: Uint8Array; readonly z: Uint8Array; readonly po: Uint8Array; readonly pz: Uint8Array }
export const fileEvidence = (q: string): Evidence => {
  const o = FILE.observations.get(q)!;
  const z = receiptOf(o);
  return { o, z, po: FILE.proofs.get(sha(o))!, pz: FILE.proofs.get(sha(z))! };
};

/** M at Withdraw from the file: the stipulated pins, the file's bodies and proofs, the §6 answers. */
export function withdrawStore(over: { answers?: Map<string, () => unknown> } = {}): { store: Store; evidence: Map<string, Evidence> } {
  const s = store();
  const evidence = new Map<string, Evidence>();
  Q.forEach((q, i) => {
    const ev = fileEvidence(q);
    evidence.set(q, ev);
    s.pins.set(q, () => [pinOf(K, J, sha(ev.o))]);
    s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
    s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
    s.answers.set(q, over.answers?.get(q) ?? (() => ({ response: unhex(RESPONSES[i]!), candidates: CANDIDATES[i]! })));
  });
  return { store: s, evidence };
}

/** Stipulated fresh evidence at q for a committed response (handoff §4 shape), K's receipt and J's observation. */
export function fresh(q: string, committed: string): Evidence {
  const z = wrap(K, COVERAGE, receipt(q, "01", sha(committed)));
  const o = wrap(J, OBSERVATION, observation(q, K, "01", [sha(z)]));
  return { o, z, po: unhex(signed(o)), pz: unhex(signed(z)) };
}
const signed = (body: Uint8Array) => hex(author(body));

/** List q in a store with fresh stipulated evidence of `committed` under qualification `qual`. */
export function listed(s: Store, q: string, committed: string, delivered: string | null, candidates: readonly Uint8Array[], qual = "01"): Evidence {
  const z = wrap(K, COVERAGE, receipt(q, qual, sha(committed)));
  const o = wrap(J, OBSERVATION, observation(q, K, "01", [sha(z)]));
  const ev = { o, z, po: author(o), pz: author(z) };
  s.pins.set(q, () => [pinOf(K, J, sha(o))]);
  s.held.set(sha(o), () => ({ bodies: [o], proofs: [ev.po] }));
  s.held.set(sha(z), () => ({ bodies: [z], proofs: [ev.pz] }));
  s.answers.set(q, () => ({ response: delivered === null ? null : unhex(delivered), candidates }));
  return ev;
}

/** One answer of a fresh store: what coverage commits to and what the answer function delivers. */
export interface Answer { readonly committed: string; readonly delivered: string | null; readonly candidates: readonly Uint8Array[] }

/** A store at a fresh revision, each question listed with fresh stipulated evidence. */
export function freshStore(answers: ReadonlyMap<string, Answer>): { store: Store; evidence: Map<string, Evidence> } {
  const s = store();
  const evidence = new Map<string, Evidence>();
  for (const [q, a] of answers) {
    const ev = fresh(q, a.committed);
    evidence.set(q, ev);
    s.pins.set(q, () => [pinOf(K, J, sha(ev.o))]);
    s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
    s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
    s.answers.set(q, () => ({ response: a.delivered === null ? null : unhex(a.delivered), candidates: a.candidates }));
  }
  return { store: s, evidence };
}

/** The callbacks of one step's new entries in demand order: every pins, every answer, then each observation and receipt lookup. */
export function callsFor(route: string, qs: readonly string[], evidence: ReadonlyMap<string, Evidence>): Call[] {
  return [
    ...qs.map((q): Call => ({ route, kind: "pins", arg: q })),
    ...qs.map((q): Call => ({ route, kind: "answer", arg: q })),
    ...qs.flatMap((q): Call[] => {
      const ev = evidence.get(q)!;
      return [{ route, kind: "lookup", arg: sha(ev.o) }, { route, kind: "lookup", arg: sha(ev.z) }];
    }),
  ];
}

export { column, offer, type Call, type Store };
