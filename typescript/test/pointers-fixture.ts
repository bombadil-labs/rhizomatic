// Hand fixtures for slice 4.15 (docs/alg2/4-15-source-pointers.md): the Split program of
// vectors/alg2/basis.md §28, its claims for every act and digit pair of §§28–29, and a small hand
// model of a correction whose rule tests source pointers (08 §§3–6, 11 §4, 14 §3). The model derives
// every expected question, use, union row order, contributor, site hit, decision, standing and table
// from the text of the cases with its own typed order (01 §1). The encoders come from ./hand.ts,
// ./basis-fixture.ts, ./inputs-fixture.ts, ./handoff-fixture.ts, ./incoming-fixture.ts and
// ./headers-fixture.ts. Nothing here calls the witness to derive an expectation.

import { ar, bs, int, J, K, POINTER_T, REF_KEY_T, refKey, rec, sha, tg, tx } from "./hand.ts";
import { pair, responseT, type Component4, type Entry } from "./basis-fixture.ts";
import { item, record } from "./inputs-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { A, AA, B, C, cmp, hRef, hText, incomingEntry, ports, ptrOrder, tableOrder, Z, type HV, type Model, type Ptr } from "./incoming-fixture.ts";
import { CHECK_PARAMS, checkProgram, proofEntry, type ProofSpec } from "./headers-fixture.ts";

export { A, AA, B, C, J, K, Z };

// ---------------------------------------------------------------------------------------------
// Expression syntax beyond RX (11 §2), as hex

export const PX = {
  ...RX,
  p: RX.field(RX.row, "p"),
  pair: RX.field(RX.row, "pair"),
  pf: (name: string) => RX.field(RX.field(RX.row, "p"), name),
  pairf: (name: string) => RX.field(RX.field(RX.row, "pair"), name),
  extract: (variant: number, e: string) => ar(tx("extract"), int(variant), e),
  is: (variant: number, e: string) => ar(tx("is"), int(variant), e),
  some: (e: string) => ar(tx("some"), e),
  lit: (type: string, payload: string) => ar(tx("literal"), ar(type, payload)),
  eq: (l: string, r: string) => RX.bin("eq", l, r),
  and: (l: string, r: string) => RX.bin("and", l, r),
  or: (l: string, r: string) => RX.bin("or", l, r),
};

// ---------------------------------------------------------------------------------------------
// Split (§28): Check of §26 with just the operation of fix replaced

const T0 = PX.and(PX.param("act"), PX.pointer(PX.eq(PX.extract(6, PX.pf("target")), PX.some(PX.pairf("target")))));
const T1 = PX.and(PX.matching(PX.eq(PX.pf("context"), PX.some(PX.lit("02", tx("c"))))), PX.pointer(PX.is(9, PX.pf("target"))));
const T2 = PX.or(PX.lit("00", "f5"), PX.pointer(PX.eq(PX.pairf("sourceSigners"), PX.lit(ar("0d", "07"), "80"))));
export const SPLIT_RULE = ruleOf([[T0, "suppress"], [T1, "dispute"], [T2, "ignore"]], "ignore");
export const SPLIT = checkProgram(SPLIT_RULE);
export const SPLIT_PIN = "0d177874fc404cf24c4517fe547f0b7c809f38bc5ebf0a30f172dd8f0fb462d2";

// ---------------------------------------------------------------------------------------------
// Source rows and their typed order (01 §1): context, position, ref, role, target

/** A Target with its typed order (variant tag, then payload) and its hex payload. */
export interface Tgt {
  readonly tag: number;
  readonly hv: HV;
  readonly hex: string;
}
export const tRef = (h: string): Tgt => ({ tag: 6, hv: hRef(h), hex: tg.ref(h) });
export const tOcc = (h: string, i: number): Tgt => ({ tag: 9, hv: { k: "rec", v: [hRef(h), { k: "num", n: BigInt(i), d: 1n }] }, hex: tg.occ(h, i) });
export const tText = (s: string): Tgt => ({ tag: 2, hv: hText(s), hex: tg.text(s) });

/** One pointers(n) row: the authored position n/d (any rational), role, target and context, of `ref` (n by default). */
export interface SrcRow {
  readonly pos: bigint;
  readonly d?: bigint;
  readonly role: string;
  readonly target: Tgt;
  readonly ctx: string | null;
  /** The containing Ref, if not the source asked about (a fault for controls only). */
  readonly ref?: string;
}
const srcHV = (n: string, r: SrcRow): HV => ({
  k: "rec", v: [
    { k: "opt", v: r.ctx === null ? null : hText(r.ctx) }, { k: "num", n: r.pos, d: r.d ?? 1n }, hRef(r.ref ?? n), hText(r.role),
    { k: "target", tag: r.target.tag, v: r.target.hv },
  ],
});
export const srcOrder = (n: string) => (x: SrcRow, y: SrcRow) => cmp(srcHV(n, x), srcHV(n, y));
export const sameSrc = (n: string, x: SrcRow, y: SrcRow) => srcOrder(n)(x, y) === 0;
export const srcHex = (n: string, r: SrcRow) =>
  ar(r.ctx === null ? "80" : ar(tx(r.ctx)), ar(int(r.pos), int(r.d ?? 1n)), bs(r.ref ?? n), tx(r.role), r.target.hex);
export const POINTERS_RESP_T = responseT(REF_KEY_T, POINTER_T);
/** A component's pointers(n) entry: its rows in typed row order, each with the whole key {ref n}. */
export function pointersEntry(name: string, n: string, rows: readonly SrcRow[]): Entry {
  const sorted = rows.slice().sort(srcOrder(n));
  return {
    name, index: "pointers", key: pair(REF_KEY_T, refKey(n)), issuers: [[K, true]], qualification: "01",
    response: pair(POINTERS_RESP_T, ar(...sorted.map((r) => ar(refKey(n), srcHex(n, r))))),
  };
}
/** The standalone keyed union of a list of rows already in union order. */
export const unionHex = (n: string, rows: readonly SrcRow[]) =>
  "85" + tx("rhizomatic.value") + "02" + tx("preview.1") + POINTERS_RESP_T + ar(...rows.map((r) => ar(refKey(n), srcHex(n, r))));

// ---------------------------------------------------------------------------------------------
// The Pointers of C in §28

/** Position 0: s → Ref(A), Some("c"); 1: d → Ref(B), None; 2: x → Occurrence(A,0), None. */
export const C_ROWS: readonly SrcRow[] = [
  { pos: 0n, role: "s", target: tRef(A), ctx: "c" },
  { pos: 1n, role: "d", target: tRef(B), ctx: null },
  { pos: 2n, role: "x", target: tOcc(A, 0), ctx: null },
];
/** A digit: position 0 for bit 1, position 1 for bit 2, position 2 for bit 4. */
export const digitRows = (digit: number, half = false): SrcRow[] =>
  C_ROWS.filter((r) => (digit & (1 << Number(r.pos))) !== 0).map((r) => (half ? { ...r, pos: -1n, d: 2n } : r));
/** The incoming rows of §28: z gives row 0 at (s, Ref(A)), aa gives row 1 at (d, Ref(B)). */
export const C_AT_A: Ptr = { source: C, target: A, role: "s", n: 0n, d: 1n, context: "c" };
export const C_AT_B: Ptr = { source: C, target: B, role: "d", n: 1n, d: 1n, context: null };

// ---------------------------------------------------------------------------------------------
// A hand model of correct with source pointers (08 §§3–6, 14 §3, docs/alg2/4-15-source-pointers.md)

export type Disposition = "ignore" | "dispute" | "suppress";
export type Question = readonly [kind: "incoming" | "endpoint" | "source", name: string, index: string, key: string];
export const qKey = (q: Question) => q.join(" ");

/** One distinct member of a matching group and its (use, row) contributors. */
export interface Member { readonly ptr: Ptr; readonly from: readonly (readonly [use: number, row: number])[] }
/** One union row of a source read and its (use, row) contributors, in use then row order. */
export interface URow { readonly row: SrcRow; readonly from: readonly (readonly [use: number, row: number])[] }
export interface PairCtx {
  readonly source: string;
  readonly target: string;
  readonly members: readonly Member[];
  /** The union rows of the pair's source read, or null for a rule with no pointer site. */
  readonly union: readonly URow[] | null;
  /** The distinct signers of proof(n) in P, sorted by octets (only when sourceSigners is selected). */
  readonly signers: readonly string[];
}
export interface Judged { readonly tests: readonly boolean[]; readonly hits: readonly (readonly number[])[] }
export interface PWorld {
  readonly D: readonly string[];
  readonly roles: readonly string[];
  readonly slots: { readonly u: readonly string[]; readonly h: readonly string[]; readonly p: readonly string[] };
  readonly incoming: Readonly<Record<string, readonly Ptr[]>>;
  /** pointers(n) rows per component and n; absent is an empty answer. */
  readonly sources: Readonly<Record<string, Readonly<Record<string, readonly SrcRow[]>>>>;
  readonly proofs?: Readonly<Record<string, Readonly<Record<string, readonly ProofSpec[]>>>>;
  /** 0 or 2 (sourceSigners) here. */
  readonly mask: number;
  readonly pointers: boolean;
  /** Flat site kinds in test then tree order, and each test's disposition, then the fallback. */
  readonly kinds: readonly ("matching" | "pointer")[];
  readonly dispositions: readonly Disposition[];
  readonly fallback: Disposition;
  readonly decide: (x: PairCtx) => Judged;
}
export interface PPair {
  readonly source: string;
  readonly target: string;
  readonly visit: number;
  readonly members: readonly Member[];
  readonly union: readonly URow[] | null;
  readonly sourceRead: number | null;
  readonly proofRead: number | null;
  readonly tests: readonly boolean[];
  readonly hits: readonly (readonly number[])[];
  readonly winner: number | null;
  readonly disposition: Disposition;
  effective: boolean;
}
export interface SourceRead {
  readonly ref: string;
  /** Its first global use; its uses are first .. first + |S|. */
  readonly first: number;
  /** Each component's rows in typed order, in slot order. */
  readonly responses: readonly (readonly SrcRow[])[];
  readonly union: readonly URow[];
  readonly pairs: number[];
}
export interface PModel {
  readonly reached: readonly string[];
  readonly visited: readonly string[];
  /** The first global use of each visit. */
  readonly visitFirst: readonly number[];
  readonly pairs: readonly PPair[];
  readonly questions: readonly Question[];
  readonly sourceReads: readonly SourceRead[];
  readonly proofReads: readonly string[];
  readonly cycle: boolean;
  readonly standing: ReadonlyMap<string, boolean>;
  readonly survivors: readonly string[];
  /** Hits at pointer sites over every pair, and predicate runs at pointer sites. */
  readonly pointerHits: number;
  readonly pointerRuns: number;
}

const refOrder = (x: string, y: string) => cmp(hRef(x), hRef(y));
const incomingQ = (name: string, role: string, t: string): Question => ["incoming", name, "incoming", `${role} ${t}`];

export function pModel(w: PWorld): PModel {
  const roles = w.roles.slice().sort((x, y) => cmp(hText(x), hText(y)));
  const reached = [...new Set(w.D)].sort(refOrder);
  const visited: string[] = [];
  const visitFirst: number[] = [];
  const questions: Question[] = [];
  const pairs: PPair[] = [];
  const sourceReads: SourceRead[] = [];
  const proofReads: string[] = [];
  let pointerHits = 0;
  let pointerRuns = 0;
  const signersAt = (n: string) => [...new Set(w.slots.p.flatMap((c) => (w.proofs?.[c]?.[n] ?? []).map(([, s]) => s)))]
    .sort((x, y) => Buffer.compare(Buffer.from(x, "hex"), Buffer.from(y, "hex")));
  const sourceRead = (n: string): number => {
    const known = sourceReads.findIndex((r) => r.ref === n);
    if (known >= 0) return known;
    const first = questions.length;
    const responses = w.slots.u.map((c) => (w.sources[c]?.[n] ?? []).slice().sort(srcOrder(n)));
    for (const c of w.slots.u) questions.push(["source", c, "pointers", n]);
    // One typed union: equal whole rows merge, every copy kept, in typed row order.
    const union: { row: SrcRow; from: [number, number][] }[] = [];
    responses.forEach((rows, j) => rows.forEach((r, i) => {
      const at = union.find((u) => sameSrc(n, u.row, r));
      if (at !== undefined) at.from.push([first + j, i]);
      else union.push({ row: r, from: [[first + j, i]] });
    }));
    union.sort((x, y) => srcOrder(n)(x.row, y.row));
    sourceReads.push({ ref: n, first, responses, union, pairs: [] });
    return sourceReads.length - 1;
  };
  for (let v = 0; roles.length > 0 && v < reached.length; v += 1) {
    const t = reached[v]!;
    visited.push(t);
    visitFirst.push(questions.length);
    const order: string[] = [];
    const groups = new Map<string, { ptr: Ptr; from: [number, number][] }[]>();
    for (const role of roles) {
      for (const comp of w.slots.u) {
        const use = questions.length;
        questions.push(incomingQ(comp, role, t));
        const rows = (w.incoming[comp] ?? []).filter((p) => p.role === role && p.target === t).sort((x, y) => cmp(ptrOrder(x), ptrOrder(y)));
        rows.forEach((p, i) => {
          if (!groups.has(p.source)) {
            groups.set(p.source, []);
            order.push(p.source);
          }
          const g = groups.get(p.source)!;
          const at = g.find((q) => cmp(ptrOrder(q.ptr), ptrOrder(p)) === 0);
          if (at !== undefined) at.from.push([use, i]);
          else g.push({ ptr: p, from: [[use, i]] });
        });
      }
    }
    for (const n of order) {
      const members = groups.get(n)!.sort((x, y) => cmp(ptrOrder(x.ptr), ptrOrder(y.ptr)));
      let proofRead: number | null = null;
      if ((w.mask & 2) !== 0) {
        proofRead = proofReads.indexOf(n);
        if (proofRead < 0) {
          for (const c of w.slots.p) questions.push(["endpoint", c, "proof", n]);
          proofReads.push(n);
          proofRead = proofReads.length - 1;
        }
      }
      let sourceAt: number | null = null;
      let union: readonly URow[] | null = null;
      if (w.pointers) {
        sourceAt = sourceRead(n);
        sourceReads[sourceAt]!.pairs.push(pairs.length);
        union = sourceReads[sourceAt]!.union;
      }
      const j = w.decide({ source: n, target: t, members, union, signers: signersAt(n) });
      w.kinds.forEach((k, s) => {
        if (k !== "pointer") return;
        pointerHits += j.hits[s]!.length;
        pointerRuns += union!.length;
      });
      const winner = j.tests.indexOf(true);
      const disposition = winner < 0 ? w.fallback : w.dispositions[winner]!;
      pairs.push({
        source: n, target: t, visit: v, members, union, sourceRead: sourceAt, proofRead, tests: j.tests, hits: j.hits,
        winner: winner < 0 ? null : winner, disposition, effective: false,
      });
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
    reached, visited, visitFirst, pairs, questions, sourceReads, proofReads, cycle: standing.size < reached.length, standing,
    survivors: [...new Set(w.D)].filter((r) => standing.get(r) === true), pointerHits, pointerRuns,
  };
}

/** The three ports of a model in typed order, by the encoder of ./incoming-fixture.ts. */
export const pPorts = (m: PModel): readonly [string, string, string] => ports({
  reached: m.reached, visited: m.visited, cycle: m.cycle, standing: m.standing, survivors: m.survivors,
  pairs: m.pairs.map((p) => ({ source: p.source, target: p.target, members: [], disposition: p.disposition, effective: p.effective })),
} as Model);

/** Exactly the questions of a model, as entries, in table order. */
export function pEntries(w: PWorld, m: PModel): Entry[] {
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const q of m.questions) {
    if (seen.has(qKey(q))) continue;
    seen.add(qKey(q));
    const [kind, name, , key] = q;
    if (kind === "incoming") {
      const [role, t] = key.split(" ") as [string, string];
      out.push(incomingEntry(name, role, t, w.incoming[name] ?? []));
    } else if (kind === "endpoint") out.push(proofEntry(name, key, w.proofs?.[name]?.[key] ?? []));
    else out.push(pointersEntry(name, key, w.sources[name]?.[key] ?? []));
  }
  return tableOrder(out);
}
/** The table position of each question in a given table. */
export function pPositions(entries: readonly Entry[], questions: readonly Question[]): number[] {
  const all = entries.map((e) => `${e.name} ${e.index} ${e.key}`);
  return questions.map((q) => {
    const [kind, name, index, key] = q;
    let k: string;
    if (kind === "incoming") {
      const [role, t] = key.split(" ") as [string, string];
      k = incomingEntry(name, role, t, []).key;
    } else k = pair(REF_KEY_T, refKey(key));
    const at = all.indexOf(`${name} ${index} ${k}`);
    if (at < 0) throw new Error(`no entry for ${qKey(q)}`);
    return at;
  });
}

export const comp4 = (name: string): Component4 => [name, "4d", "01", []];
/** A claim for a world under a program with the parameters of Check: idle, D, act, roles. */
export function pClaim(w: PWorld, program: string, over: { act?: boolean | undefined; entries?: readonly Entry[] | undefined; claim?: readonly [string, string, string] | undefined } = {}): string {
  const m = pModel(w);
  const [survivors, causes, decisions] = over.claim ?? (m.cycle ? ["80", "80", "80"] as const : pPorts(m));
  return item({
    pin: sha(program), publications: [], at: 5,
    args: [
      [1, pair(SEEDS_T, ar(...[...new Set(w.D)].sort(refOrder).map((r) => ar(bs(r)))))],
      ...(over.act === undefined ? [] : [[2, pair("00", over.act ? "f5" : "f4")] as const]),
      [3, pair(ROLES_T, ar(...w.roles.slice().sort((x, y) => cmp(hText(x), hText(y))).map((r) => ar(tx(r)))))],
    ],
    slots: [w.slots.u.map(comp4), w.slots.h.map(comp4), w.slots.p.map(comp4)], restrictions: [],
    requests: tableOrder(over.entries ?? pEntries(w, m)),
    outputs: record([["survivors", SEEDS_T, survivors]]),
    candidates: record([["causes", CAUSES_T, causes], ["decisions", DECISIONS_T, decisions]]),
  });
}

// ---------------------------------------------------------------------------------------------
// Split's world for one act and digit pair (§§28–29)

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Split's four sites by hand: P(extract = Some target), M(context = Some "c"), P(is Occurrence), P(sourceSigners = {}). */
export const splitDecide = (act: boolean) => (x: PairCtx): Judged => {
  const u = x.union!;
  const p0 = range(u.length).filter((i) => u[i]!.row.target.tag === 6 && u[i]!.row.target.hex === tg.ref(x.target));
  const m1 = range(x.members.length).filter((i) => x.members[i]!.ptr.context === "c");
  const p1 = range(u.length).filter((i) => u[i]!.row.target.tag === 9);
  const p2 = x.signers.length === 0 ? range(u.length) : [];
  return { tests: [act && p0.length > 0, m1.length > 0 && p1.length > 0, true], hits: [p0, m1, p1, p2] };
};
export const SPLIT_KINDS = ["pointer", "matching", "pointer", "pointer"] as const;
export const SPLIT_SLOTS = { u: ["z", "aa"], h: ["aa"], p: ["z"] } as const;
export function splitWorld(act: boolean, digits: string, half = false): PWorld {
  return {
    D: [A, B], roles: ["d", "s"], slots: SPLIT_SLOTS,
    incoming: { z: [C_AT_A], aa: [C_AT_B] },
    sources: { z: { [C]: digitRows(Number(digits[0]), half) }, aa: { [C]: digitRows(Number(digits[1]), half) } },
    proofs: { z: { [C]: [] } }, mask: 2, pointers: true, kinds: SPLIT_KINDS,
    dispositions: ["suppress", "dispute", "ignore"], fallback: "ignore", decide: splitDecide(act),
  };
}
/** Every entry §28 describes for a digit pair, in table order: incoming at A, B and C, proof(C) in z, pointers(C) in z and aa. */
export function splitAll(digits: string, half = false): Entry[] {
  const w = splitWorld(true, digits, half);
  const out: Entry[] = [];
  for (const t of [A, B, C]) for (const role of ["d", "s"]) for (const c of ["z", "aa"]) out.push(incomingEntry(c, role, t, w.incoming[c]!));
  out.push(proofEntry("z", C, []));
  for (const c of ["z", "aa"]) out.push(pointersEntry(c, C, w.sources[c]![C]!));
  return tableOrder(out);
}
/** The claim of a digit pair with exactly the model's entries (or the given ones). */
export const splitClaim = (act: boolean, digits: string, o: { entries?: readonly Entry[] | undefined; claim?: readonly [string, string, string] | undefined; half?: boolean | undefined } = {}) =>
  pClaim(splitWorld(act, digits, o.half), SPLIT, { act, entries: o.entries, claim: o.claim });
/** 00 .. 77 in base eight, aa varying faster. */
export const PAIRS8 = (): string[] => Array.from({ length: 64 }, (_, x) => x.toString(8).padStart(2, "0"));
/** The four incoming entries at C. */
export const atC = (e: Entry) => e.index === "incoming" && e.key.includes(tg.ref(C));

/** The standalone pair {source, sourceSigners, target} of Split. */
export const splitPairHex = (source: string, signers: readonly string[], target: string) =>
  "85" + tx("rhizomatic.value") + "02" + tx("preview.1") + rec(["source", "06"], ["sourceSigners", ar("0d", "07")], ["target", "06"]) +
  ar(bs(source), ar(...signers.map(bs)), bs(target));

// ---------------------------------------------------------------------------------------------
// One pointers entry shared by an ordinary read, two root corrections and a restricted child
// running Split: r0 reads pointers(C) in u = (z, aa); fix1 and fix2 run Split at the root; the
// child kid runs Split with u restricted to the parent's position 1 (aa).

const KID_PARAMS = CHECK_PARAMS.slice(1);
const KID_SLOTS = [decl.slot("u"), decl.slot("h"), decl.slot("p")];
const KID_PORTS = [port("survivors", SEEDS_T), port("causes", CAUSES_T), port("decisions", DECISIONS_T)];
export const KID = program({
  params: KID_PARAMS, slots: KID_SLOTS,
  instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "h", "p", SPLIT_RULE))],
  outputs: [decl.out("survivors", SEEDS_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")), decl.out("decisions", DECISIONS_T, opd("fix", "decisions"))],
});
const KEYS_T = ar("0d", ar("0e", ar(ar(tx("ref"), "06"))));
export const HOST = program({
  params: [decl.param("D", "relation", SEEDS_T), decl.param("act", "value", "00"), decl.param("keys", "relation", KEYS_T), decl.param("roles", "relation", ROLES_T)],
  slots: KID_SLOTS,
  imports: [imp("kid", sha(KID), iface(KID_PARAMS, KID_SLOTS, KID_PORTS))],
  instructions: [
    decl.ins("r0", I_.read("u", "pointers", opd("keys"))),
    decl.ins("fix1", correctOp(opd("D"), "u", opd("roles"), "h", "p", SPLIT_RULE)),
    decl.ins("fix2", correctOp(opd("D"), "u", opd("roles"), "h", "p", SPLIT_RULE)),
    decl.ins("c", call("kid", [arg("D", "relation", opd("D")), arg("act", "value", X.param("act")), arg("roles", "relation", opd("roles"))],
      [src("u", "u"), src("h", "h"), src("p", "p")], ["survivors", "causes", "decisions"])),
  ],
  outputs: [
    decl.out("a", SEEDS_T, opd("fix1", "survivors")), decl.out("b", CAUSES_T, opd("fix2", "causes")), decl.out("k", CAUSES_T, opd("c", "causes")),
    decl.out("r", POINTERS_RESP_T, opd("r0", "rows")),
  ],
});


/** HOST's claim for true 35 with exactly the entries of the root and child models, and those models. */
export function hostClaim() {
  const root = splitWorld(true, "35");
  const kid: PWorld = { ...root, slots: { u: ["aa"], h: ["aa"], p: ["z"] } };
  const mr = pModel(root);
  const mk = pModel(kid);
  const byKey = new Map<string, Entry>();
  for (const e of [...pEntries(root, mr), ...pEntries(kid, mk)]) byKey.set(`${e.name} ${e.index} ${e.key}`, e);
  const table = tableOrder([...byKey.values()]);
  const [rs, rc] = pPorts(mr);
  const [, kc] = pPorts(mk);
  const STANDALONE = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
  const union = unionHex(C, [C_ROWS[1]!, C_ROWS[2]!, C_ROWS[0]!]).slice(STANDALONE.length + POINTERS_RESP_T.length);
  const claim = item({
    pin: sha(HOST), publications: [], at: 5,
    args: [[0, pair(SEEDS_T, ar(ar(bs(A)), ar(bs(B))))], [1, pair("00", "f5")], [2, pair(KEYS_T, ar(ar(bs(C))))], [3, pair(ROLES_T, ar(ar(tx("d")), ar(tx("s"))))]],
    slots: [[Z, AA], [AA], [Z]], restrictions: [[[3], 0, [[1]]]], requests: table,
    outputs: record([["a", SEEDS_T, rs], ["b", CAUSES_T, rc], ["k", CAUSES_T, kc], ["r", POINTERS_RESP_T, union]]), candidates: record([]),
  });
  return { claim, table, mr, mk };
}
