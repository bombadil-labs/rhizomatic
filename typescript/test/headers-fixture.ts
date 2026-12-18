// Hand fixtures for slice 4.14 (docs/alg2/4-14-endpoints.md): the Check program of
// vectors/alg2/basis.md §26, its claims for every act and digit triple of §27, and a small hand
// model of the correction with endpoint fields (08 §§3–6, 11 §4) that derives every expected field,
// read, lookup sequence, decision, standing and table from the text of the cases. The encoders
// come from ./hand.ts, ./basis-fixture.ts, ./policy-fixture.ts, ./handoff-fixture.ts and
// ./incoming-fixture.ts. Nothing here calls the witness to derive an expectation.

import { ar, bs, header, HEADER_T, J, K, o1, O1_PROOF, PROOF_T, proofRow, REF_KEY_T, refKey, sha, tx } from "./hand.ts";
import { pair, responseT, type BasisSpec, type Component4, type Entry } from "./basis-fixture.ts";
import { item, record } from "./inputs-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import { A, AA, B, C, incomingEntry, ports, tableOrder, Z, type Model, type Ptr } from "./incoming-fixture.ts";

export { A, AA, B, C, Z, J, K };

// ---------------------------------------------------------------------------------------------
// Check (§26)

const sourceTest = RX.bin("and", RX.param("act"),
  RX.kase(RX.field(RX.row, "sourceHeader"), RX.bool(false), "x", RX.bin("member", RX.field(RX.local("x"), "author"), RX.field(RX.row, "sourceSigners"))));
const targetTest = RX.matching(RX.kase(RX.field(RX.field(RX.row, "pair"), "targetHeader"), RX.bool(false), "y",
  RX.bin("member", RX.field(RX.local("y"), "author"), RX.field(RX.field(RX.row, "pair"), "targetSigners"))));
export const CHECK_RULE = ruleOf([[sourceTest, "suppress"], [targetTest, "dispute"]], "ignore");
export const CHECK_PARAMS = [decl.param("idle", "value", "00"), decl.param("D", "relation", SEEDS_T), decl.param("act", "value", "00"), decl.param("roles", "relation", ROLES_T)];
export const CHECK_OUTPUTS = [
  decl.out("survivors", SEEDS_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")),
  decl.out("decisions", DECISIONS_T, opd("fix", "decisions")),
];
export const checkProgram = (rule = CHECK_RULE, slots: readonly [string, string, string] = ["u", "h", "p"]) => program({
  params: CHECK_PARAMS,
  slots: [decl.slot("u"), decl.slot("h"), decl.slot("p")],
  instructions: [decl.ins("fix", correctOp(opd("D"), slots[0], opd("roles"), slots[1], slots[2], rule))],
  outputs: CHECK_OUTPUTS,
});
export const CHECK = checkProgram();
export const CHECK_PIN = "95d6ea4f50577bf4b4a5b437ac10b6d3f0437cf0f8e32b0eb706f7e0e28c51fa";

// ---------------------------------------------------------------------------------------------
// The supplied rows of §26 for one digit triple

export const REFS = [A, B, C] as const;
export const BODY_RESP_T = responseT(REF_KEY_T, HEADER_T);
export const PROOF_RESP_T = responseT(REF_KEY_T, PROOF_T);
/** The Header of a Ref: author K, generation 2, profile preview.1, no times. */
export const headerOf = (ref: string) => header(ref, { pointers: [] });
/** One proof row: [contents octet, signer]. */
export type ProofSpec = readonly [contents: string, signer: string];
/** The proof rows of a remainder in z and aa, each in typed row order (by contents here). */
export function proofRows(rem: number): { readonly z: readonly ProofSpec[]; readonly aa: readonly ProofSpec[] } {
  switch (rem) {
    case 1: return { z: [], aa: [["01", J]] };
    case 2: return { z: [["00", K]], aa: [] };
    case 3: return { z: [["00", K], ["01", J]], aa: [["00", K], ["02", K]] };
    default: return { z: [], aa: [] };
  }
}
export const bodyEntry = (name: string, ref: string, present: boolean): Entry => ({
  name, index: "body", key: pair(REF_KEY_T, refKey(ref)), issuers: [[K, true]], qualification: "01",
  response: pair(BODY_RESP_T, ar(...(present ? [ar(refKey(ref), headerOf(ref))] : []))),
});
export const proofEntry = (name: string, ref: string, rows: readonly ProofSpec[]): Entry => ({
  name, index: "proof", key: pair(REF_KEY_T, refKey(ref)), issuers: [[K, true]], qualification: "01",
  response: pair(PROOF_RESP_T, ar(...rows.map(([c, s]) => ar(refKey(ref), proofRow(c, ref, s))))),
});
/** The two s Pointers in z: B → A at position 1, C → B at position 3. */
export const CHECK_POINTERS: readonly Ptr[] = [
  { source: B, target: A, role: "s", n: 1n, d: 1n, context: null },
  { source: C, target: B, role: "s", n: 3n, d: 1n, context: null },
];

/** The fifteen entries of a digit triple (A, B, C), in table order. */
export function fifteen(digits: string): Entry[] {
  const out: Entry[] = [];
  REFS.forEach((ref, i) => {
    const d = Number(digits[i]);
    const rows = proofRows(d % 4);
    out.push(bodyEntry("aa", ref, d >= 4), bodyEntry("z", ref, ref === B && d >= 4));
    out.push(proofEntry("z", ref, rows.z), proofEntry("aa", ref, rows.aa));
    out.push(incomingEntry("z", "s", ref, CHECK_POINTERS));
  });
  return tableOrder(out);
}

// ---------------------------------------------------------------------------------------------
// The hand model: fields, reads, lookups, decisions and standing

export type Disposition = "ignore" | "dispute" | "suppress";
/** One component question: (component name, index, Ref). */
export type Question = readonly [name: string, index: "body" | "proof" | "incoming", ref: string];
export const qKey = ([name, index, ref]: Question) => `${name} ${index} ${ref}`;

export interface CheckModel {
  readonly reached: readonly string[];
  readonly visited: readonly string[];
  readonly pairs: readonly { source: string; target: string; tests: readonly boolean[]; disposition: Disposition; effective: boolean }[];
  /** Every component question in execution order, and the endpoint reads in first-use order. */
  readonly questions: readonly Question[];
  readonly reads: readonly (readonly [index: "body" | "proof", ref: string])[];
  /** Per pair, the read numbers of its four fields in field order (all four are selected). */
  readonly fieldReads: readonly (readonly number[])[];
  readonly standing: ReadonlyMap<string, boolean>;
  readonly survivors: readonly string[];
}

/** Has a Header (digit ≥ 4); the signer set of the union of both components (sorted by octets). */
export const hasHeader = (digit: number) => digit >= 4;
export function signers(digit: number): string[] {
  const r = proofRows(digit % 4);
  return [...new Set([...r.z, ...r.aa].map(([, s]) => s))].sort((x, y) => Buffer.compare(Buffer.from(x, "hex"), Buffer.from(y, "hex")));
}
/** Header present and its author K among the signers: digits 6 and 7 only. */
export const passes = (digit: number) => hasHeader(digit) && signers(digit).includes(K);

/** Slots: u = (z), h = (aa, z), p = (z, aa), unless varied. */
export interface CheckSlots {
  readonly u: readonly string[];
  readonly h: readonly string[];
  readonly p: readonly string[];
}
export const CHECK_SLOTS: CheckSlots = { u: ["z"], h: ["aa", "z"], p: ["z", "aa"] };

/**
 * The correction of §26 by hand. At each reached t, incoming s at t in each component of u; the
 * single pair per source (here at most one); then its fields in order sourceHeader, sourceSigners,
 * targetHeader, targetSigners, each read once per (index, Ref) on first use across H then P
 * component order; the first true test or ignore; an admitted source appended on first reach.
 */
export function checkModel(act: boolean, digits: string, slots: CheckSlots = CHECK_SLOTS): CheckModel {
  const digit = (ref: string) => Number(digits[REFS.indexOf(ref as (typeof REFS)[number])]);
  const reached = [A];
  const visited: string[] = [];
  const questions: Question[] = [];
  const reads: (readonly [index: "body" | "proof", ref: string])[] = [];
  const fieldReads: number[][] = [];
  const pairs: { source: string; target: string; tests: boolean[]; disposition: Disposition; effective: boolean }[] = [];
  const read = (index: "body" | "proof", ref: string): number => {
    const at = reads.findIndex(([i, r]) => i === index && r === ref);
    if (at >= 0) return at;
    for (const name of index === "body" ? slots.h : slots.p) questions.push([name, index, ref]);
    reads.push([index, ref]);
    return reads.length - 1;
  };
  for (let i = 0; i < reached.length; i += 1) {
    const t = reached[i]!;
    visited.push(t);
    for (const name of slots.u) questions.push([name, "incoming", t]);
    const sources = CHECK_POINTERS.filter((p) => p.target === t).map((p) => p.source);
    for (const n of sources) {
      fieldReads.push([read("body", n), read("proof", n), read("body", t), read("proof", t)]);
      const tests = [act && passes(digit(n)), passes(digit(t))];
      const disposition: Disposition = tests[0] ? "suppress" : tests[1] ? "dispute" : "ignore";
      pairs.push({ source: n, target: t, tests, disposition, effective: false });
      if (disposition !== "ignore" && !reached.includes(n)) reached.push(n);
    }
  }
  // Standing by layers over the admitted edges (no cycle is possible here).
  const standing = new Map<string, boolean>();
  for (let progress = true; progress;) {
    progress = false;
    for (const t of reached) {
      if (standing.has(t)) continue;
      const incoming = pairs.filter((p) => p.target === t && p.disposition !== "ignore");
      if (!incoming.every((p) => standing.has(p.source))) continue;
      standing.set(t, !incoming.some((p) => p.disposition === "suppress" && standing.get(p.source) === true));
      progress = true;
    }
  }
  for (const p of pairs) p.effective = p.disposition !== "ignore" && standing.get(p.source) === true;
  return { reached, visited, pairs, questions, reads, fieldReads, standing, survivors: [A].filter((r) => standing.get(r) === true) };
}

/** The three ports of a model in typed order, by the encoder of ./incoming-fixture.ts. */
export const checkPorts = (m: CheckModel) => ports({
  reached: m.reached, visited: m.visited, cycle: false, standing: m.standing, survivors: m.survivors,
  pairs: m.pairs.map((p) => ({ source: p.source, target: p.target, members: [], disposition: p.disposition, effective: p.effective })),
} as Model);

// ---------------------------------------------------------------------------------------------
// One claim

export interface CheckCase {
  readonly act: boolean;
  readonly digits: string;
  /** Entries instead of the full fifteen. */
  readonly entries?: readonly Entry[];
  /** Results instead of the true ones. */
  readonly claim?: readonly [string, string, string];
  readonly program?: string;
  readonly slots?: readonly (readonly Component4[])[];
}
export const CHECK_BASIS_SLOTS: readonly (readonly Component4[])[] = [[Z], [AA, Z], [Z, AA]];
export function checkClaim(c: CheckCase): string {
  const [survivors, causes, decisions] = c.claim ?? checkPorts(checkModel(c.act, c.digits));
  return item({
    pin: sha(c.program ?? CHECK), publications: [], at: 5,
    args: [[1, pair(SEEDS_T, ar(ar(bs(A))))], [2, pair("00", c.act ? "f5" : "f4")], [3, pair(ROLES_T, ar(ar(tx("s"))))]],
    slots: c.slots ?? CHECK_BASIS_SLOTS, restrictions: [], requests: tableOrder(c.entries ?? fifteen(c.digits)),
    outputs: record([["survivors", SEEDS_T, survivors]]),
    candidates: record([["causes", CAUSES_T, causes], ["decisions", DECISIONS_T, decisions]]),
  });
}

/** The table position of each question of a model in a given table. */
export function positionsIn(entries: readonly Entry[], questions: readonly Question[]): number[] {
  const at = new Map<string, number>();
  entries.forEach((e, i) => {
    // The Ref is the last 32 octets of every key used here.
    at.set(`${e.name} ${e.index} ${e.key.slice(-64)}`, i);
  });
  return questions.map((q) => {
    const p = at.get(qKey(q));
    if (p === undefined) throw new Error(`no entry for ${qKey(q)}`);
    return p;
  });
}
/** Only the entries a model uses, in table order. */
export function usedEntries(digits: string, m: CheckModel): Entry[] {
  const all = fifteen(digits);
  const used = new Set(positionsIn(all, m.questions));
  return all.filter((_, i) => used.has(i));
}

/** The digit triples 000 .. 777 in base eight, C fastest. */
export const OCTAL = (): string[] => Array.from({ length: 512 }, (_, x) => x.toString(8).padStart(3, "0"));

// ---------------------------------------------------------------------------------------------
// §25: member 52 under One and the edits of M's proof response at n (entry 17)

/** Skip one CBOR item from `at` in a hex string; returns the hex offset after it. Definite lengths only. */
export function skipItem(h: string, at: number): number {
  const byte = (i: number) => parseInt(h.slice(i, i + 2), 16);
  const head = byte(at);
  const major = head >> 5;
  const info = head & 31;
  let n = info;
  let next = at + 2;
  if (info === 24) { n = byte(next); next += 2; } else if (info === 25) { n = parseInt(h.slice(next, next + 4), 16); next += 4; } else if (info === 26) {
    n = parseInt(h.slice(next, next + 8), 16);
    next += 8;
  } else if (info === 27) {
    n = Number(BigInt("0x" + h.slice(next, next + 16)));
    next += 16;
  }
  if (major === 2 || major === 3) return next + 2 * n;
  if (major === 4) {
    let x = next;
    for (let i = 0; i < n; i += 1) x = skipItem(h, x);
    return x;
  }
  if (major === 5) {
    let x = next;
    for (let i = 0; i < 2 * n; i += 1) x = skipItem(h, x);
    return x;
  }
  if (major === 6) return skipItem(h, next);
  return next;
}
/** The outputs and candidates record pairs of a Candidates result item (12 §1): its last two items. */
export function resultPairs(candidates: string): readonly [outputs: string, candidates: string] {
  let at = 2;
  for (let i = 0; i < 4; i += 1) at = skipItem(candidates, at);
  const mid = skipItem(candidates, at);
  if (skipItem(candidates, mid) !== candidates.length) throw new Error("six items");
  return [candidates.slice(at, mid), candidates.slice(mid)];
}

/** Replace exactly one occurrence, the last, of `from` inside `s`. */
function replaceLast(s: string, from: string, to: string): string {
  const at = s.lastIndexOf(from);
  if (at < 0 || at % 2 !== 0) throw new Error("the field occurs");
  return s.slice(0, at) + to + s.slice(at + from.length);
}
/** The §16 edits of member 52 (vectors/alg2/basis.md §16), by hand as in ./inputs-controls.test.ts. */
export function sixteenEdits(spec: BasisSpec) {
  const rq = spec.requests;
  const at = (i: number, response: string): BasisSpec => ({ ...spec, requests: rq.map((q, k) => (k === i ? { ...q, response } : q)) });
  const r20 = rq[20]!.response;
  const r10 = rq[10]!.response;
  const flipped = O1_PROOF.slice(0, -2) + (parseInt(O1_PROOF.slice(-2), 16) ^ 1).toString(16).padStart(2, "0");
  return {
    ff20: item(at(20, r20.replace(bs(O1_PROOF), bs("ff")))),
    flip20: item(at(20, r20.replace(bs(O1_PROOF), bs(flipped)))),
    signer20: item(at(20, replaceLast(r20, bs(o1) + bs(K), bs(o1) + bs(J)))),
    context10: item(at(10, replaceLast(r10, "8580", "8581" + tx("")))),
    remove4: item({ ...spec, requests: rq.filter((_, k) => k !== 4) }),
  };
}
export const SIXTEEN_PUBLISHED = {
  ff20: [7313, "4f67efee0144b812ac00553df2a8e76b0fe1af30dad053e9143fc60de88c5170"],
  flip20: [7480, "ad4799d131f45351246b320ebf3884e035bfcad8e198982f9321df8e9f957cc9"],
  signer20: [7480, "4912e2ff54d2374753bc88ff7c5b76996bc2674ed03423141974415c8f22a967"],
  context10: [7481, "cb085c67905f9cf19938d34e92eb1dab95efca43ed6ce6d67a304cb58b9456e2"],
  remove4: [7279, "24741c7646620f66047b9dcd74a14811bb81afa91e3ed2ef08780bef8844f78f"],
} as const;

// ---------------------------------------------------------------------------------------------
// A general hand world for controls: any pointers, bodies and proofs per component, any slots, a
// selection mask and a hand decision on the resolved fields. Roles are just s.

/** The resolved fields of one pair, by hand: a Header (its hex) or null, and sorted signer hex lists. */
export interface HandFields {
  readonly sourceHeader: string | null;
  readonly sourceSigners: readonly string[];
  readonly targetHeader: string | null;
  readonly targetSigners: readonly string[];
}
export interface World {
  readonly D: readonly string[];
  readonly act: boolean;
  readonly slots: CheckSlots;
  /** The incoming s rows each component of u returns, by component name. */
  readonly pointers: Readonly<Record<string, readonly Ptr[]>>;
  /** The Refs whose Header each component returns, by component name. */
  readonly bodies: Readonly<Record<string, readonly string[]>>;
  /** The proof rows each component returns per Ref, by component name, in typed row order. */
  readonly proofs: Readonly<Record<string, Readonly<Record<string, readonly ProofSpec[]>>>>;
  /** The Header of a Ref, if not headerOf. */
  readonly header?: (ref: string) => string;
  readonly mask: number;
  readonly decide: (f: HandFields) => { readonly tests: readonly boolean[]; readonly disposition: Disposition };
}
export interface WorldModel extends CheckModel {
  readonly cycle: boolean;
  readonly fields: readonly HandFields[];
}
/** Pointer order for the rows used here: None context first, then position (integers, denominator 1). */
const ptrOrder = (x: Ptr, y: Ptr) => (x.context === null ? 0 : 1) - (y.context === null ? 0 : 1) || Number(x.n * y.d - y.n * x.d);
export function worldModel(w: World): WorldModel {
  const reached = w.D.slice().sort();
  const visited: string[] = [];
  const questions: Question[] = [];
  const reads: (readonly [index: "body" | "proof", ref: string])[] = [];
  const fieldReads: number[][] = [];
  const fields: HandFields[] = [];
  const pairs: { source: string; target: string; tests: readonly boolean[]; disposition: Disposition; effective: boolean }[] = [];
  const hd = w.header ?? headerOf;
  const read = (index: "body" | "proof", ref: string): number => {
    const at = reads.findIndex(([i, r]) => i === index && r === ref);
    if (at >= 0) return at;
    for (const name of index === "body" ? w.slots.h : w.slots.p) questions.push([name, index, ref]);
    reads.push([index, ref]);
    return reads.length - 1;
  };
  const headerAt = (ref: string) => (w.slots.h.some((c) => (w.bodies[c] ?? []).includes(ref)) ? hd(ref) : null);
  const signersAt = (ref: string) => [...new Set(w.slots.p.flatMap((c) => (w.proofs[c]?.[ref] ?? []).map(([, s]) => s)))]
    .sort((x, y) => Buffer.compare(Buffer.from(x, "hex"), Buffer.from(y, "hex")));
  for (let i = 0; i < reached.length; i += 1) {
    const t = reached[i]!;
    visited.push(t);
    const order: string[] = [];
    for (const name of w.slots.u) {
      questions.push([name, "incoming", t]);
      const rows = (w.pointers[name] ?? []).filter((p) => p.target === t).sort(ptrOrder);
      for (const p of rows) if (!order.includes(p.source)) order.push(p.source);
    }
    for (const n of order) {
      const f: number[] = [];
      for (let e = 0; e < 4; e += 1) f.push((w.mask & (1 << e)) === 0 ? -1 : read(e & 1 ? "proof" : "body", e < 2 ? n : t));
      fieldReads.push(f);
      const hand: HandFields = { sourceHeader: headerAt(n), sourceSigners: signersAt(n), targetHeader: headerAt(t), targetSigners: signersAt(t) };
      fields.push(hand);
      const { tests, disposition } = w.decide(hand);
      pairs.push({ source: n, target: t, tests, disposition, effective: false });
      if (disposition !== "ignore" && !reached.includes(n)) reached.push(n);
    }
  }
  const standing = new Map<string, boolean>();
  for (let progress = true; progress;) {
    progress = false;
    for (const t of reached) {
      if (standing.has(t)) continue;
      const incoming = pairs.filter((p) => p.target === t && p.disposition !== "ignore");
      if (!incoming.every((p) => standing.has(p.source))) continue;
      standing.set(t, !incoming.some((p) => p.disposition === "suppress" && standing.get(p.source) === true));
      progress = true;
    }
  }
  for (const p of pairs) p.effective = p.disposition !== "ignore" && standing.get(p.source) === true;
  return {
    reached, visited, pairs, questions, reads, fieldReads, fields, standing, cycle: standing.size < reached.length,
    survivors: w.D.filter((r) => standing.get(r) === true),
  };
}
/** Exactly the questions of a model, as entries, in table order. */
export function worldEntries(w: World, m: WorldModel): Entry[] {
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const q of m.questions) {
    if (seen.has(qKey(q))) continue;
    seen.add(qKey(q));
    const [name, index, ref] = q;
    if (index === "incoming") out.push(incomingEntry(name, "s", ref, w.pointers[name] ?? []));
    else if (index === "body") {
      const present = (w.bodies[name] ?? []).includes(ref);
      const hd = w.header ?? headerOf;
      out.push({ ...bodyEntry(name, ref, false), response: pair(BODY_RESP_T, ar(...(present ? [ar(refKey(ref), hd(ref))] : []))) });
    } else out.push(proofEntry(name, ref, w.proofs[name]?.[ref] ?? []));
  }
  return tableOrder(out);
}
const comp4 = (name: string): Component4 => [name, "4d", "01", []];
/** A claim for a world. Pass actArg false when the rule never names act: the Basis then carries only D and roles. */
export function worldClaim(w: World, program: string, over: { entries?: readonly Entry[]; claim?: readonly [string, string, string]; actArg?: boolean } = {}): string {
  const m = worldModel(w);
  const [survivors, causes, decisions] = over.claim ?? (m.cycle ? ["80", "80", "80"] as const : checkPorts(m));
  return item({
    pin: sha(program), publications: [], at: 5,
    args: [
      [1, pair(SEEDS_T, ar(...w.D.slice().sort().map((r) => ar(bs(r)))))], ...(over.actArg === false ? [] : [[2, pair("00", w.act ? "f5" : "f4")] as const]),
      [3, pair(ROLES_T, ar(ar(tx("s"))))],
    ],
    slots: [w.slots.u.map(comp4), w.slots.h.map(comp4), w.slots.p.map(comp4)], restrictions: [],
    requests: tableOrder(over.entries ?? worldEntries(w, m)),
    outputs: record([["survivors", SEEDS_T, survivors]]),
    candidates: record([["causes", CAUSES_T, causes], ["decisions", DECISIONS_T, decisions]]),
  });
}
/** Check's two tests by hand: suppress if act and the source passes, else dispute if the target passes. */
export const checkDecide = (act: boolean) => (f: HandFields) => {
  const ok = (h: string | null, s: readonly string[]) => h !== null && s.includes(K);
  const tests = [act && ok(f.sourceHeader, f.sourceSigners), ok(f.targetHeader, f.targetSigners)];
  return { tests, disposition: (tests[0] ? "suppress" : tests[1] ? "dispute" : "ignore") as Disposition };
};
/** The resolved pair record of a mask, standalone, by hand. */
export function pairHex(mask: number, source: string, target: string, f: HandFields): string {
  const names: [string, string][] = [["source", "06"]];
  const payload: string[] = [bs(source)];
  const opt = (h: string | null) => (h === null ? "80" : ar(h));
  const set = (s: readonly string[]) => ar(...s.map(bs));
  const types = [ar("0b", HEADER_T), ar("0d", "07"), ar("0b", HEADER_T), ar("0d", "07")];
  const values = [opt(f.sourceHeader), set(f.sourceSigners), opt(f.targetHeader), set(f.targetSigners)];
  for (let e = 0; e < 4; e += 1) {
    if (e === 2) {
      names.push(["target", "06"]);
      payload.push(bs(target));
    }
    if ((mask & (1 << e)) === 0) continue;
    names.push([["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"][e]!, types[e]!]);
    payload.push(values[e]!);
  }
  return "85" + tx("rhizomatic.value") + "02" + tx("preview.1") + ar("0e", ar(...names.map(([n, t]) => ar(tx(n), t)))) + ar(...payload);
}

// ---------------------------------------------------------------------------------------------
// A child running Check, called after a root correction of its own: two corrections in two instances.
export const KID_SLOTS = [decl.slot("u"), decl.slot("h"), decl.slot("p")];
export const KID_PORTS = [port("survivors", SEEDS_T), port("causes", CAUSES_T), port("decisions", DECISIONS_T)];
export const KID = program({
  params: CHECK_PARAMS.slice(1), slots: KID_SLOTS,
  instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "h", "p", CHECK_RULE))],
  outputs: CHECK_OUTPUTS,
});
export const HOST = (rootRule: string = CHECK_RULE, roles = "roles") => program({
  params: CHECK_PARAMS, slots: KID_SLOTS,
  imports: [imp("kid", sha(KID), iface(CHECK_PARAMS.slice(1), KID_SLOTS, KID_PORTS))],
  instructions: [
    decl.ins("fix", correctOp(opd("D"), "u", opd(roles), "h", "p", rootRule)),
    decl.ins("c", call("kid", [arg("D", "relation", opd("D")), arg("act", "value", X.param("act")), arg("roles", "relation", opd("roles"))],
      [src("u", "u"), src("h", "h"), src("p", "p")], ["survivors", "causes", "decisions"])),
  ],
  outputs: [decl.out("root", SEEDS_T, opd("fix", "survivors")), decl.out("kid", CAUSES_T, opd("c", "causes"))],
});

/** HOST over one world: the root correction and the child see the same slots and the same entries. */
export function hostClaim(w: World): string {
  const m = worldModel(w);
  const [root] = checkPorts(m);
  const [, kidCauses] = checkPorts(m);
  return item({
    pin: sha(HOST()), publications: [], at: 5,
    args: [[1, pair(SEEDS_T, ar(...w.D.slice().sort().map((r) => ar(bs(r)))))], [2, pair("00", w.act ? "f5" : "f4")], [3, pair(ROLES_T, ar(ar(tx("s"))))]],
    slots: [w.slots.u.map(comp4), w.slots.h.map(comp4), w.slots.p.map(comp4)], restrictions: [], requests: worldEntries(w, m),
    outputs: record([["kid", CAUSES_T, kidCauses], ["root", SEEDS_T, root]]), candidates: record([]),
  });
}
