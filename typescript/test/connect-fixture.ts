// Hand fixtures for slice 3.47 (docs/alg2/3-47-two-tools.md): Connect of vectors/alg2/two-tools.md.
// Bodies, proofs, questions, typed responses, coverage evidence and expected results are assembled
// from two-tools §§1–3 and chapters 02, 03, 05 and 06 with the hand encoder and signer of ./hand.ts,
// ./policy-fixture.ts and ./computed-fixture.ts. Each case's questions, in the order a run asks
// them, are written out below from §3's rules (seeds in Ref order, incoming first, then endpoint
// fields in field name order, key order then component order). The committed answers come from a
// small hand model of the three indexes over each component's holdings (06 §1): it reads only the
// bodies listed in §1. No witness code builds an expected value.

import assert from "node:assert/strict";
import { createPrivateKey, sign } from "node:crypto";
import {
  ar, bodyHex, bs, clean, hd, header, HEADER_T, hex, INCOMING_T, int, J, K, message, NULL, POINTER_T, PROOF_T, proofOf, proofRow, qHex, REF_KEY_T,
  refKey, response, row, sha, tg, tx, unhex, type BodySpec, type Ptr,
} from "./hand.ts";
import { fresh, type Evidence } from "./computed-fixture.ts";
import { column, pinOf, standalone, store, type Call, type Coords, type Store } from "./policy-fixture.ts";
import { declared, guarded } from "./threshold-fixture.ts";
import { readFileSync } from "node:fs";
import type { ContextColumn } from "../src/program.ts";
import type { Column } from "../src/acquire.ts";

export { hex, sha, unhex, ar, tx, bs, clean, J, K, type Call, type Evidence };

export const CONNECT_BYTES = new Uint8Array(readFileSync(new URL("../../vectors/alg2/connect.cbor", import.meta.url)));
export const CONNECT = hex(CONNECT_BYTES);

// ---------------------------------------------------------------------------------------------
// Signers (§1): RFC 8032 §7.1 tests 1, 2 and 3.

export const SEEDS: Record<string, string> = {
  K: "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60",
  J: "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb",
  L: "c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7",
};
export const L = "fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025";
export const KEYS: Record<string, string> = { K, J, L };
const priv = (seed: string) => createPrivateKey({ key: Buffer.from(`302e020100300506032b657004220420${seed}`, "hex"), format: "der", type: "pkcs8" });
/** A proof (03 §1) of body by signer K, J or L. */
export function proofBy(who: "K" | "J" | "L", body: Uint8Array): string {
  const key = KEYS[who]!;
  const ref = sha(body);
  return proofOf(key, ref, hex(sign(null, message(key, ref), priv(SEEDS[who]!))));
}

// ---------------------------------------------------------------------------------------------
// Bodies (§1). Every time is absent.

export const utf8 = (s: string) => Buffer.from(s, "utf8").toString("hex");
export const R_ENTITY = tg.entity(utf8("R"));
export const RELEASE = tg.entity(utf8("release"));
const T = (s: string) => tg.text(s);
const mappingPtrs = (context: string, valueRole: string): Ptr[] =>
  [["filingRole", T("subject"), null], ["context", T(context), null], ["valueRole", T(valueRole), null], ["destination", RELEASE, null]];

export const SPECS: Record<string, BodySpec> = {};
export const BODIES: Record<string, Uint8Array> = {};
export const REFS: Record<string, string> = {};
export const AUTHOR: Record<string, "K" | "J" | "L"> = {};
function def(name: string, who: "K" | "J" | "L", pointers: Ptr[]) {
  const spec: BodySpec = { author: KEYS[who]!, pointers };
  SPECS[name] = spec;
  BODIES[name] = unhex(bodyHex(spec));
  REFS[name] = sha(BODIES[name]!);
  AUTHOR[name] = who;
}
def("e", "K", [["subject", R_ENTITY, "build"], ["status", T("ship"), null]]);
def("s", "L", [["verdict", T("block"), null], ["subject", R_ENTITY, "desk"]]);
def("b", "K", [["subject", R_ENTITY, "build"], ["verdict", T("ship"), null]]);
def("t", "K", [["subject", T("R"), "build"], ["status", T("ship"), null]]);
def("r", "K", [["reviewer", R_ENTITY, "build"], ["status", T("ship"), null]]);
def("m", "J", mappingPtrs("build", "status"));
def("n", "J", mappingPtrs("desk", "verdict"));
def("w", "J", [["negates", tg.ref(REFS.n!), null]]);
def("u", "J", [["negates", tg.ref(REFS.m!), null]]);
def("d", "K", [["negates", tg.ref(REFS.n!), null]]);
def("x", "K", [["negates", tg.ref(REFS.e!), null]]);
def("p", "J", mappingPtrs("build", "status").reverse());
def("q", "J", [...mappingPtrs("build", "verdict"), ["context", T("build"), null]]);
def("z", "K", mappingPtrs("build", "verdict"));

/** §1's table: octets and Ref of each body. */
export const PUBLISHED_BODIES: Record<string, [number, string]> = {
  m: [157, "42832e882e8103e5e8d48e5782d4aafe47a63f62bb3b41e328947aee34eb0462"],
  n: [157, "b5aa04ea7133b87ccabb6701a7de88463cfc5522d468c4a507d0676a8f9f38c8"],
  e: [106, "c960ae71460ecc1e1b5cabfdf4fc5e118668aa67ad917d2d02d97459d7809ce6"],
  s: [107, "f3c68b5fa4a7e277cc5311d46153e0ebee03c3d66a4317b16fa299097efc2f4e"],
  b: [107, "1711dcaef33b81e55d4e03db6a01bd0b8940090a1c92a4d256258fe25cc5bf1c"],
  t: [106, "e6d868660d754926e2c11a9e1771e1f9b45f937a0a967854e3f55b957093b637"],
  r: [107, "9ad27e6a93657b071d18e133d00394ccee84d087cb314b59915a855a05d368de"],
  w: [117, "32216aad091321a1d7edfbef76566b1c008b25e48eb22edc1ec51006c71daa1e"],
  u: [117, "4e0d951a6950d9c35819cefa6926981e053b1735b97a009ffc895f7cba589d1f"],
  d: [117, "a37806c74e18386e744553e764b1594da4d86609fcd77077a446ba879226e8ee"],
  x: [117, "2954bee73a47b23fd0c4a07a4fc596b0a16a8536ecfa0fb806abfc7b6887f1aa"],
  p: [157, "c3f0a7d2b5d03443a7a19ef460e5955d9b33dcc7148b69a5f6d48934be81e875"],
  q: [176, "6e7fbdbdfaf436c124b459c801d7f844bf5f089247ca1f4282339384a7f6fb23"],
  z: [158, "27df1b625fe78abbacea8bd4efdaf8f47a3b8602d89f2215be475c46beb8d166"],
};

/** The letter of a Ref. */
export const NAME_OF: Record<string, string> = Object.fromEntries(Object.entries(REFS).map(([k, v]) => [v, k]));
/** Letters in Ref order. */
export const byRef = (names: readonly string[]) => names.slice().sort((a, b) => (REFS[a]! < REFS[b]! ? -1 : REFS[a]! > REFS[b]! ? 1 : 0));

// ---------------------------------------------------------------------------------------------
// Cases (§1): C's holdings, E's revision and the proof changes.

export type CaseName = "01" | "02" | "03" | "04" | "05" | "06" | "07" | "08" | "09" | "0a" | "0b" | "09r3";
export const CASES: readonly CaseName[] = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "0a", "0b", "09r3"];
export interface Case {
  readonly name: CaseName;
  readonly cRev: string;
  readonly eRev: string;
  readonly C: readonly string[];
  readonly E: readonly string[];
  /** Proofs by body: [signer, ...]. A body with no entry has its author's single proof. */
  readonly proofs: Readonly<Record<string, readonly ("K" | "J" | "L")[]>>;
}
const caseOf = (name: CaseName, C: string[], o: { eRev?: string; E?: string[]; proofs?: Record<string, ("K" | "J" | "L")[]> } = {}): Case =>
  ({ name, cRev: name === "09r3" ? "09" : name, eRev: o.eRev ?? "01", C, E: o.E ?? ["e", "b", "t", "r"], proofs: o.proofs ?? {} });
export const CASE: Record<CaseName, Case> = {
  "01": caseOf("01", ["m", "n"]),
  "02": caseOf("02", ["m", "n", "w"]),
  "03": caseOf("03", ["m", "n", "w", "u"]),
  "04": caseOf("04", ["m", "n", "d"]),
  "05": caseOf("05", ["m", "n", "p"]),
  "06": caseOf("06", ["m", "n", "q"]),
  "07": caseOf("07", ["m", "n"], { proofs: { n: [] } }),
  "08": caseOf("08", ["m", "n", "w"], { proofs: { w: [] } }),
  "09": caseOf("09", ["m", "n"], { eRev: "02", E: ["e", "b", "t", "r", "x"] }),
  // 0a: z by K with proofs by K and J. 0b: J's proof of n replaced by K's.
  "0a": caseOf("0a", ["m", "n", "z"], { proofs: { z: ["K", "J"] } }),
  "0b": caseOf("0b", ["m", "n"], { proofs: { n: ["K"] } }),
  // The variation of 09 (§2): E at the fresh revision 03 with an empty committed proof answer for e.
  "09r3": caseOf("09r3", ["m", "n"], { eRev: "03", E: ["e", "b", "t", "r", "x"], proofs: { e: [] } }),
};
export type Component = "C" | "E" | "S";
export const holdings = (c: Case, comp: Component): readonly string[] => (comp === "C" ? c.C : comp === "E" ? c.E : ["s"]);
export const coords = (c: Case, comp: Component): Coords =>
  ({ source: utf8(`tools/${comp}`), revision: comp === "C" ? c.cRev : comp === "E" ? c.eRev : "01", boundary: "01" });
export const signersOf = (c: Case, name: string): readonly ("K" | "J" | "L")[] => c.proofs[name] ?? [AUTHOR[name]!];

// ---------------------------------------------------------------------------------------------
// Questions (06 §1) and their committed answers by a hand model of the indexes.

export type Index = "incoming" | "body" | "proof" | "pointers";
/** One logical question: component, index and key. `role` absent means the key type {target}. */
export interface Ask {
  readonly comp: Component;
  readonly index: Index;
  /** body, proof, pointers: the letter of the Ref. incoming: role (or null for {target}) and target. */
  readonly ref?: string;
  readonly role?: string | null;
  readonly target?: string;
}
export const DEST: Omit<Ask, "comp"> = { index: "incoming", role: "destination", target: RELEASE };
export const AT_R: Omit<Ask, "comp"> = { index: "incoming", role: null, target: R_ENTITY };
export const I = (y: string): Omit<Ask, "comp"> => ({ index: "incoming", role: "negates", target: tg.ref(REFS[y]!) });
export const F = (index: "body" | "proof" | "pointers", y: string): Omit<Ask, "comp"> => ({ index, ref: y });
export const at = (comp: Component, a: Omit<Ask, "comp">): Ask => ({ comp, ...a });

const keyTypeOf = (a: Ask) => (a.index !== "incoming" ? REF_KEY_T : a.role === null ? INCOMING_T.t : INCOMING_T.rt);
const keyOf = (a: Ask) => (a.index !== "incoming" ? refKey(REFS[a.ref!]!) : a.role === null ? ar(a.target!) : ar(tx(a.role!), a.target!));
/** The request bytes (hex) of a question in a case. */
export const qOf = (c: Case, a: Ask) => {
  const k = coords(c, a.comp);
  return clean(qHex(k.source, k.revision, k.boundary, null, a.index, keyTypeOf(a), keyOf(a)));
};

const ctxCmp = (x: string | null, y: string | null) => (x === y ? 0 : x === null ? -1 : y === null ? 1 : Buffer.compare(Buffer.from(x), Buffer.from(y)));
interface PRow { ctx: string | null; pos: number; ref: string; role: string; target: string; hex: string }
/** 01 §1 order on Pointer records: context (None first), position, ref, role. Target is never reached here. */
function sortPointers(rows: PRow[]): PRow[] {
  return rows.slice().sort((a, b) => {
    const c = ctxCmp(a.ctx, b.ctx);
    if (c !== 0) return c;
    if (a.pos !== b.pos) return a.pos - b.pos;
    if (a.ref !== b.ref) return a.ref < b.ref ? -1 : 1;
    assert.notEqual(a.role, b.role, "no tie reaches the target");
    return Buffer.compare(Buffer.from(a.role), Buffer.from(b.role));
  });
}
const pointerRows = (name: string): PRow[] =>
  SPECS[name]!.pointers.map(([role, target, ctx], pos) => ({ ctx, pos, ref: REFS[name]!, role, target, hex: "" }));

export interface Answer { readonly resp: string; readonly candidates: readonly string[] }
/** The committed answer of one question in a case: rows from the component's holdings, bodies in Ref order. */
export function answerOf(c: Case, a: Ask): Answer {
  const held = holdings(c, a.comp);
  const key = keyOf(a);
  if (a.index === "body") {
    const y = a.ref!;
    const rows = held.includes(y) ? [row(key, header(REFS[y]!, SPECS[y]!))] : [];
    return { resp: clean(response(REF_KEY_T, HEADER_T, rows)), candidates: rows.length ? [y] : [] };
  }
  if (a.index === "proof") {
    const y = a.ref!;
    // One row per proof. Bytes compare by media then octets; every proof here has the same media and
    // length, so the octets of the proof decide (the signer key is its first difference).
    const proofs = held.includes(y) ? signersOf(c, y).map((who) => [who, proofBy(who, BODIES[y]!)] as const) : [];
    const rows = proofs.slice().sort((a1, b1) => (a1[1] < b1[1] ? -1 : 1)).map(([who, p]) => row(key, proofRow(p, REFS[y]!, KEYS[who]!)));
    return { resp: clean(response(REF_KEY_T, PROOF_T, rows)), candidates: rows.length ? [y] : [] };
  }
  let rows: PRow[];
  if (a.index === "pointers") rows = held.includes(a.ref!) ? pointerRows(a.ref!) : [];
  else rows = held.flatMap(pointerRows).filter((p) => p.target === a.target && (a.role === null || p.role === a.role));
  const ordered = sortPointers(rows);
  const hexRows = ordered.map((p) => row(key, ar(p.ctx === null ? "80" : ar(tx(p.ctx)), ar(int(p.pos), "01"), bs(p.ref), tx(p.role), p.target)));
  const cands = byRef([...new Set(ordered.map((p) => NAME_OF[p.ref]!))]);
  return { resp: clean(response(keyTypeOf(a), POINTER_T, hexRows)), candidates: cands };
}

// ---------------------------------------------------------------------------------------------
// The uses of each case, in order (§3, derived for 04–0b by the same rules).

export interface Use { readonly site: number; readonly ask: Ask }
const C_ = (site: number, ...xs: Omit<Ask, "comp">[]): Use[] => xs.map((x) => ({ site, ask: at("C", x) }));
/** The order of the tools union: (E, S) unless reversed. */
export type Tools = readonly ["E", "S"] | readonly ["S", "E"];
let TOOLS: Tools = ["E", "S"];
/** Tools: key order then component order, E then S for each key (or the union's order). */
const T_ = (site: number, ...xs: Omit<Ask, "comp">[]): Use[] => xs.flatMap((x) => TOOLS.map((comp) => ({ site, ask: at(comp, x) })));
/** Evaluate f with the tools union in the given order. */
export function withTools<X>(tools: Tools, f: () => X): X {
  const old = TOOLS;
  TOOLS = tools;
  try {
    return f();
  } finally {
    TOOLS = old;
  }
}
/** An endpoint batch for (source, target): body and proof of the source, then of the target. */
const ends = (src: string, tgt: string) => [F("body", src), F("proof", src), F("body", tgt), F("proof", tgt)];

/** The mapping Refs published at release in C, in Ref order (instruction 4). */
const ids = (c: Case) => byRef(c.C.filter((y) => SPECS[y]!.pointers.some(([role, target]) => role === "destination" && target === RELEASE)));

export interface Flow {
  /** Verified mapping candidates at 10, survivors at 11, records at 29 and matched sources at 36 (letters, Ref order). */
  readonly verified: readonly string[];
  readonly survivors: readonly string[];
  readonly records: readonly string[];
  readonly matched: readonly string[];
  /** The correction batches at 11 and 37, in order. */
  readonly at11: Use[];
  readonly at37: Use[];
}
/** §2's flow, by hand, for each case. */
export const FLOW_OF = (): Record<CaseName, Flow> => ({
  "01": { verified: ["m", "n"], survivors: ["m", "n"], records: ["b", "e", "s"], matched: ["e", "s"], at11: C_(11, I("m"), I("n")), at37: T_(37, I("e"), I("s")) },
  "02": {
    verified: ["m", "n"], survivors: ["m"], records: ["b", "e"], matched: ["e"],
    at11: C_(11, I("m"), I("n"), ...ends("w", "n"), I("w")), at37: T_(37, I("e")),
  },
  "03": {
    verified: ["m", "n"], survivors: [], records: [], matched: [],
    at11: C_(11, I("m"), ...ends("u", "m"), I("n"), ...ends("w", "n"), I("u"), I("w")), at37: [],
  },
  "04": {
    verified: ["m", "n"], survivors: ["m", "n"], records: ["b", "e", "s"], matched: ["e", "s"],
    at11: C_(11, I("m"), I("n"), ...ends("d", "n"), I("d")), at37: T_(37, I("e"), I("s")),
  },
  "05": { verified: ["m", "n", "p"], survivors: ["m", "n", "p"], records: ["b", "e", "s"], matched: ["e", "s"], at11: C_(11, I("m"), I("n"), I("p")), at37: T_(37, I("e"), I("s")) },
  "06": { verified: ["m", "q", "n"], survivors: ["m", "q", "n"], records: ["b", "e", "s"], matched: ["e", "s"], at11: C_(11, I("m"), I("q"), I("n")), at37: T_(37, I("e"), I("s")) },
  "07": { verified: ["m"], survivors: ["m"], records: ["b", "e"], matched: ["e"], at11: C_(11, I("m")), at37: T_(37, I("e")) },
  // 08 §3: an ignored pair records its decision but reaches no source, so w is never visited.
  "08": {
    verified: ["m", "n"], survivors: ["m", "n"], records: ["b", "e", "s"], matched: ["e", "s"],
    at11: C_(11, I("m"), I("n"), ...ends("w", "n")), at37: T_(37, I("e"), I("s")),
  },
  "09": {
    verified: ["m", "n"], survivors: ["m", "n"], records: ["b", "e", "s"], matched: ["e", "s"],
    at11: C_(11, I("m"), I("n")), at37: T_(37, I("e"), ...ends("x", "e"), I("s"), I("x")),
  },
  // As at 08, the ignored pair (x, e) does not reach x.
  "09r3": {
    verified: ["m", "n"], survivors: ["m", "n"], records: ["b", "e", "s"], matched: ["e", "s"],
    at11: C_(11, I("m"), I("n")), at37: T_(37, I("e"), ...ends("x", "e"), I("s")),
  },
  "0a": { verified: ["m", "n"], survivors: ["m", "n"], records: ["b", "e", "s"], matched: ["e", "s"], at11: C_(11, I("m"), I("n")), at37: T_(37, I("e"), I("s")) },
  "0b": { verified: ["m"], survivors: ["m"], records: ["b", "e"], matched: ["e"], at11: C_(11, I("m")), at37: T_(37, I("e")) },
});

/** Every use of a full run with both outputs, in order. */
export function usesOf(c: Case): Use[] {
  const f = FLOW_OF()[c.name];
  const keys = ids(c);
  return [
    ...C_(3, DEST),
    ...C_(5, ...keys.map((y) => F("body", y))),
    ...C_(6, ...keys.map((y) => F("proof", y))),
    ...f.at11,
    ...C_(12, ...f.survivors.map((y) => F("pointers", y))),
    ...T_(27, AT_R),
    ...T_(30, ...f.records.map((y) => F("pointers", y))),
    ...f.at37,
  ];
}

/** Distinct questions in first-use order: the entries. */
export function entriesOf(c: Case): Use[] {
  const seen = new Set<string>();
  const out: Use[] = [];
  for (const u of usesOf(c)) {
    const k = `${u.ask.comp}:${qOf(c, u.ask)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(u);
  }
  return out;
}
export const keyOfUse = (c: Case, u: Use) => `${u.ask.comp}:${qOf(c, u.ask)}`;

/** The batches of callbacks: one per read step, one per incoming key and one per endpoint pair at a correction. */
export function batchesOf(c: Case): Use[][] {
  const f = FLOW_OF()[c.name];
  const batches: Use[][] = [];
  const reads = usesOf(c).filter((u) => u.site !== 11 && u.site !== 37);
  for (const site of [3, 5, 6]) batches.push(reads.filter((u) => u.site === site));
  const corr = (list: Use[]) => {
    // Incoming questions are one batch per key (all components); four endpoint fields form one batch per pair.
    const per = list[0]?.ask.comp === "C" ? 1 : 2;
    let i = 0;
    while (i < list.length) {
      const first = list[i]!.ask;
      if (first.index === "incoming") {
        batches.push(list.slice(i, i + per));
        i += per;
      } else {
        batches.push(list.slice(i, i + 4 * per));
        i += 4 * per;
      }
    }
  };
  corr(f.at11);
  for (const site of [12, 27, 30]) batches.push(reads.filter((u) => u.site === site));
  corr(f.at37);
  return batches.filter((b) => b.length > 0);
}

// ---------------------------------------------------------------------------------------------
// Stores and table

export interface Lab {
  readonly c: Case;
  readonly C: Store;
  readonly E: Store;
  readonly S: Store;
  /** Evidence and answer of each reachable question, by `${comp}:${q}`. */
  readonly evidence: ReadonlyMap<string, Evidence>;
  readonly answers: ReadonlyMap<string, Answer>;
}

/**
 * The three stores of a case: every question the case can reach, listed with fresh coverage of
 * its committed answer (06, K's receipt with qualification 1 and J's observation with token 01).
 * `withhold` names questions (`${comp}:${q}`) whose answer delivers no response and no candidates,
 * the coverage evidence kept. `extra` adds unrelated holdings no run asks.
 */
export function labOf(c: Case, o: { withhold?: ReadonlySet<string>; extra?: boolean; reverseCandidates?: boolean } = {}): Lab {
  const stores: Record<Component, Store> = { C: store(), E: store(), S: store() };
  const evidence = new Map<string, Evidence>();
  const answers = new Map<string, Answer>();
  for (const u of entriesOf(c)) {
    const k = keyOfUse(c, u);
    const q = qOf(c, u.ask);
    const a = answerOf(c, u.ask);
    const ev = fresh(q, a.resp);
    evidence.set(k, ev);
    answers.set(k, a);
    const s = stores[u.ask.comp];
    s.pins.set(q, () => [pinOf(K, J, sha(ev.o))]);
    s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
    s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
    const withheld = o.withhold?.has(k) === true;
    const bodies = a.candidates.map((y) => BODIES[y]!);
    if (o.reverseCandidates === true) bodies.reverse();
    s.answers.set(q, () => ({ response: withheld ? null : unhex(a.resp), candidates: withheld ? [] : bodies }));
  }
  if (o.extra === true) {
    // Unreachable holdings: questions no run of Connect asks, armed to fail.
    const never = () => { throw new Error("an unreachable holding was asked"); };
    for (const comp of ["C", "E", "S"] as const) {
      for (const a of [F("body", "t"), F("pointers", "r"), I("t")]) {
        const q = qOf(c, at(comp, a));
        stores[comp].pins.set(q, never);
        stores[comp].answers.set(q, never);
      }
    }
  }
  return { c, ...stores, evidence, answers };
}

/** Table C, E, S at positions 0 to 2 (or in the order given), each route logging to `log`. */
export function tableOf(lab: Lab, log: Call[], o: { guard?: () => void; order?: readonly Component[] } = {}): ContextColumn[] {
  return plainTableOf(lab, log, o).map(declared);
}
/** The same columns without the context fields, for runProgramSlots. */
export function plainTableOf(lab: Lab, log: Call[], o: { guard?: () => void; order?: readonly Component[] } = {}): Column[] {
  const g = o.guard ?? (() => {});
  return (o.order ?? ["C", "E", "S"]).map((comp) => guarded(column(comp, coords(lab.c, comp), lab[comp], log), g));
}
export const positionsOf = (order: readonly Component[] = ["C", "E", "S"]) =>
  Object.fromEntries(order.map((comp, i) => [comp, i])) as Record<Component, number>;
/** catalog = C and tools = (E, S), or (S, E) when reversed. */
export const bindOf = (order: readonly Component[] = ["C", "E", "S"], reversed = false): [string, number[]][] => {
  const p = positionsOf(order);
  return [["catalog", [p.C]], ["tools", reversed ? [p.S, p.E] : [p.E, p.S]]];
};

/** The callbacks of a batch's new entries: every pins, every answer, then each observation and receipt lookup. */
export function callsOf(lab: Lab, uses: readonly Use[]): Call[] {
  const qs = uses.map((u) => ({ comp: u.ask.comp, q: qOf(lab.c, u.ask), ev: lab.evidence.get(keyOfUse(lab.c, u))! }));
  return [
    ...qs.map((x): Call => ({ route: x.comp, kind: "pins", arg: x.q })),
    ...qs.map((x): Call => ({ route: x.comp, kind: "answer", arg: x.q })),
    ...qs.flatMap((x): Call[] => [{ route: x.comp, kind: "lookup", arg: sha(x.ev.o) }, { route: x.comp, kind: "lookup", arg: sha(x.ev.z) }]),
  ];
}
export function allCallsOf(lab: Lab): Call[] {
  const seen = new Set<string>();
  const out: Call[] = [];
  for (const b of batchesOf(lab.c)) {
    const fresh2 = b.filter((u) => {
      const k = keyOfUse(lab.c, u);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    out.push(...callsOf(lab, fresh2));
  }
  return out;
}

/** Delivered octets of one entry: q, both evidence bodies and their proofs, the response and the candidates. */
export function deliveredOf(lab: Lab, u: Use): number {
  const k = keyOfUse(lab.c, u);
  const ev = lab.evidence.get(k)!;
  const a = lab.answers.get(k)!;
  return unhex(qOf(lab.c, u.ask)).length + ev.o.length + ev.po.length + ev.z.length + ev.pz.length + unhex(a.resp).length +
    a.candidates.reduce((t, y) => t + BODIES[y]!.length, 0);
}

// ---------------------------------------------------------------------------------------------
// Arguments and results (§§1–2, 05 §§1–3)

export const ENTITY_ARG = standalone("05", bs(utf8("R")));
export const DEST_ARG = standalone("05", bs(utf8("release")));
export const CURATOR_ARG = standalone("07", bs(J));
const num = (n: number) => ar(hd(0, n), "01");
export const ANSWER_T = ar("0d", ar("0e", ar(
  ar(tx("count"), "01"), ar(tx("key"), ar("0e", ar(ar(tx("destination"), "05"), ar(tx("root"), "05")))), ar(tx("values"), ar("0d", "02")))));
export const CONTRIBUTORS_T = ar("0d", ar("0e", ar(
  ar(tx("destination"), "05"), ar(tx("filingPosition"), "01"), ar(tx("mapping"), "06"), ar(tx("root"), "05"), ar(tx("source"), "06"),
  ar(tx("value"), "02"), ar(tx("valuePosition"), "01"))));
/** A contributor: mapping, source, value and both positions (§2's table). */
export interface Contributor { readonly mapping: string; readonly source: string; readonly value: string; readonly filing: number; readonly at: number }
export const ROWS: Record<string, Contributor> = {
  m: { mapping: "m", source: "e", value: "ship", filing: 0, at: 1 },
  p: { mapping: "p", source: "e", value: "ship", filing: 0, at: 1 },
  n: { mapping: "n", source: "s", value: "block", filing: 1, at: 0 },
};
/** Contributor rows in field order destination, filingPosition, mapping, …: by filing position, then mapping Ref. */
export const orderContributors = (mappings: readonly string[]) =>
  mappings.map((x) => ROWS[x]!).sort((a, b) => a.filing - b.filing || (REFS[a.mapping]! < REFS[b.mapping]! ? -1 : 1));
export const contributorsHex = (mappings: readonly string[]) => standalone(CONTRIBUTORS_T, ar(...orderContributors(mappings).map((r) =>
  ar(bs(utf8("release")), num(r.filing), bs(REFS[r.mapping]!), bs(utf8("R")), bs(REFS[r.source]!), tx(r.value), num(r.at)))));
/** One answer row: count of contributor rows, the requested key and the distinct values in Text order. */
export const answerHex = (mappings: readonly string[]) => {
  const rows = orderContributors(mappings);
  const values = [...new Set(rows.map((r) => r.value))].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  return standalone(ANSWER_T, ar(ar(num(rows.length), ar(bs(utf8("release")), bs(utf8("R"))), ar(...values.map(tx)))));
};
/** §1's last table: contributing mappings in output order per case. */
export const CONTRIBUTING: Record<CaseName, readonly string[]> = {
  "01": ["m", "n"], "02": ["m"], "03": [], "04": ["m", "n"], "05": ["m", "p", "n"], "06": ["m", "n"], "07": ["m"], "08": ["m", "n"],
  "09": ["n"], "09r3": ["m", "n"], "0a": ["m", "n"], "0b": ["m"],
};
/** §2's typed-set table. */
export const PUBLISHED_RESULTS: Record<string, { answer: [number, string]; contributors: [number, string] }> = {
  "m,n": {
    answer: [110, "5908ec3ca1b63be159f3910f5fd70a38ed34264e83c82cdab7eb9cbaed4c7b02"],
    contributors: [297, "420c6ca9c9e921152ec7a175781c5f8e68bd53bec37ae5d4f402ed328d6e4ffc"],
  },
  m: {
    answer: [104, "ea429cca4ffce15d12fd5fe6a0230519df74a0318d598c8fd0b703862b2998f2"],
    contributors: [206, "328abc99ca9b2e8713576a6317ccdbe6c0c446b8689c4f0dd00e2524355f263b"],
  },
  "": {
    answer: [99, "f6ccf80e4d8836cd4fcf2cc72cdb8dc2d9adb70646270b46e1e94c24222a266c"],
    contributors: [116, "839d86667d5d06555e359762c9b88f1b7c814fa2d6a5850479dba0eb40ce5a39"],
  },
  "m,p,n": {
    answer: [110, "59498728bd2c2a7f1c0d93472c18a3a0606dd298256b4db8ca33ad4c9af2f980"],
    contributors: [387, "ccd8faedc0ab0629c52dc218dd62043d5dbf8a0accab69ffcdc9e8709ddb7772"],
  },
  n: {
    answer: [105, "d0c73f51ef80a8e5939f8cff8edfb0c2657fa9082298c5516666f077c8ce01b8"],
    contributors: [207, "bd44315ec0451e47a8535f899bf29ea8bf48a32dc3fe5c1a00d2ce1c09a38003"],
  },
};
/** §3's concatenation table: requests, observation Refs and responses of each first use. */
export const PUBLISHED_CONCAT: Record<"01" | "02" | "03", Record<"requests" | "observations" | "responses", [number, string]>> = {
  "01": {
    requests: [2129, "e6a06b89224fb6e5de23b61f68edcdd1a5f7988687064c43e453f08c22a2ba71"],
    observations: [672, "0099524efe42a2369858569c9c3e88f6ff889dfb7c476d03cdd9273d78d7b41f"],
    responses: [4820, "30ae4f36e736c480bee27b6c96adefde8e4f785624222425faff88351b43f6f3"],
  },
  "02": {
    requests: [1904, "345aef075498803cb2aa50b28e8740aa6553077e7809d067ab69628d7b6d8feb"],
    observations: [608, "24fcfad992d1d4fa27f5b012d88dcac237191f8ae6c5af6483aadfa5acc2bd5c"],
    responses: [4587, "ddaecfd6009d8e3b4344c7cf1d106c4db415b468236d67e75b879712ded735f4"],
  },
  "03": {
    requests: [1481, "9a8f45ef9b6e24fec2f8cd42b3a91ffb8b7a46e3e9eb9adda4e68dc7a34557cf"],
    observations: [480, "25564b9da9b27f7996f25a27a7114870478413c0d416f0184bf7630216505ec3"],
    responses: [3964, "e2e42c79e2476b9193911ce136dae9c79f9323226a9fd76dc23f188db4bb4660"],
  },
};
export { NULL };

// ---------------------------------------------------------------------------------------------
// Exploration of one correction under failed requests (08 §§3–5, 3.45 "Read and correct"): visit
// seeds in Ref order and append newly admitted sources; at each visit ask incoming at Ref(t) in
// every component, then for each witnessed pair (n, t) the four endpoint fields of Connect's rule
// in field name order, each in every component. A failed incoming component supplies no rows; a
// failed endpoint field leaves its pair undecided, so it reaches nothing. Exploration finishes
// before the step refuses. The rule: suppress when both claimed authors hold proofs and agree;
// dispute when both hold proofs; otherwise ignore. Only suppress and dispute reach the source.

export function exploreOf(c: Case, site: 11 | 37, seeds: readonly string[], failed: ReadonlySet<string> = new Set()): Use[] {
  const comps: readonly Component[] = site === 11 ? ["C"] : TOOLS;
  const uses: Use[] = [];
  const ask = (x: Omit<Ask, "comp">) => {
    const list = comps.map((comp) => ({ site, ask: at(comp, x) }));
    uses.push(...list);
    return list.some((u) => failed.has(keyOfUse(c, u)));
  };
  const queue = byRef(seeds);
  const reached = new Set(queue);
  for (let i = 0; i < queue.length; i += 1) {
    const t = queue[i]!;
    const lost = new Set<Component>();
    for (const comp of comps) if (failed.has(keyOfUse(c, { site, ask: at(comp, I(t)) }))) lost.add(comp);
    ask(I(t));
    const sources = byRef([...new Set(comps.filter((comp) => !lost.has(comp)).flatMap((comp) =>
      holdings(c, comp).filter((y) => SPECS[y]!.pointers.some(([role, target]) => role === "negates" && target === tg.ref(REFS[t]!)))))]);
    for (const n of sources) {
      const bad = [ask(F("body", n)), ask(F("proof", n)), ask(F("body", t)), ask(F("proof", t))].some((x) => x);
      if (bad) continue;
      const signers = (y: string) => comps.flatMap((comp) => (holdings(c, comp).includes(y) ? signersOf(c, y).map((s) => KEYS[s]!) : []));
      const held = (y: string) => comps.some((comp) => holdings(c, comp).includes(y));
      const sa = KEYS[AUTHOR[n]!]!;
      const ta = KEYS[AUTHOR[t]!]!;
      const both = held(n) && held(t) && signers(n).includes(sa) && signers(t).includes(ta);
      if (both && !reached.has(n)) {
        reached.add(n);
        queue.push(n);
      }
    }
  }
  return uses;
}

/** Split a correction's uses into callback batches: one per incoming key, one per endpoint pair. */
function correctionBatches(list: readonly Use[]): Use[][] {
  const per = list[0]?.ask.comp === "C" ? 1 : 2;
  const out: Use[][] = [];
  let i = 0;
  while (i < list.length) {
    const n = list[i]!.ask.index === "incoming" ? per : 4 * per;
    out.push(list.slice(i, i + n));
    i += n;
  }
  return out;
}

/**
 * Every callback of a run that withholds one entry: each step before the failing one as in a full
 * run, then the failing step (a read's one batch, or a correction's exploration under the failure),
 * then nothing. New entries only, each batch's pins, answers and lookups in order.
 */
export function withheldCallsOf(lab: Lab, key: string): { site: number; calls: Call[] } {
  const c = lab.c;
  const f = FLOW_OF()[c.name];
  const failed = new Set([key]);
  const site = entriesOf(c).find((u) => keyOfUse(c, u) === key)!.site;
  const reads = usesOf(c).filter((u) => u.site !== 11 && u.site !== 37);
  const seen = new Set<string>();
  const calls: Call[] = [];
  const emit = (b: readonly Use[]) => {
    const fresh2 = b.filter((u) => {
      const k = keyOfUse(c, u);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    calls.push(...callsOf(lab, fresh2));
  };
  for (const s of [3, 5, 6, 11, 12, 27, 30, 37]) {
    if (s === 11 || s === 37) {
      const seeds = s === 11 ? f.verified : f.matched;
      for (const b of correctionBatches(exploreOf(c, s, seeds, s === site ? failed : new Set()))) emit(b);
    } else {
      emit(reads.filter((u) => u.site === s));
    }
    if (s === site) break;
  }
  return { site, calls };
}
