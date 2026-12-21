// Hand fixtures for slice 3.61 (docs/alg2/3-61-reach.md): Reach of vectors/alg2/replay.md §46 on
// supplied relations and ReachCite of §47 over Cite (§43) and Pointed (§39) on the two stores of §22,
// with an independent hand model of every reached vertex, link and Positions stream. Every program
// item is assembled here by the hand encoders of ./hand.ts, ./policy-fixture.ts and ./calls-fixture.ts
// from the notation that §§46–47 print. The model reads only fixture data (the seven vertices, the
// seven edges of §46 and a's four pointers of discovery §8) and never calls witness code.
//
// Derivations recorded for the Rust export (private controls of this slice). Rows, visits and
// expanded sizes below follow from the contract alone; comparison counts and crossings are local to
// the TypeScript algorithm and are marked "algorithm-local".
//
// - Reach declares seeds Set({vertex Target}) then edges Set({from Target, to Target}), no slots or
//   imports, one instruction closed = ["walk", ["seeds"], ["edges"]], and outputs reached
//   (closed.rows) then links (edges). 194 octets.
// - Typed order of the seven vertices (01 §1): a Target compares its variant code first, so the
//   four Text variants (code 2) precede the two Refs (code 6), which precede the Occurrence (code 9).
//   Text compares by UTF-8: b < c < d < z. The Refs compare by their 32 octets: f = 21062aae… <
//   a = 6f42211d…, so F < A. Order: b, c, d, z, F, A, O.
// - Edge rows {from, to} compare from, then to. The seven edges of §46 sort by from (b, c, d, F, F,
//   A, O), and the two edges from F by to (b before A): bit order is typed order, so the local
//   position of bit i is the popcount of the mask below i.
// - Reachability is the least closed superset of the seeds (07 §5). The model iterates "add every
//   destination of an edge whose source is in the set" to a fixed point, a different procedure from
//   the witness's queue. At (1,127): F, then b and A, then d (from b) and c (from A), then nothing
//   new (c → d and d → F close the cycles): {b, c, d, F, A}. O → A has source O outside: no
//   contribution. (2,127) adds the isolated seed z. (3,127) starts at O: O, A, c, d, F, b: all six.
//   (0,127) is empty: the cycles have no reachable entry.
// - Links at (1,127): b ← 3 (F → b); c ← 5 (A → c); d ← 0, 1; F is seed 0 and ← 2 (d → F); A ← 4.
//   Positions 01 07 05 | 00 01 03 03 | 00 01 05 04 | 00 02 00 00 01 01 | 01 01 02 02 | 00 01 04 03.
// - Over the 512 runs: Σ result size and Σ reached edges (an edge counted once per run however
//   many routes cross it) are computed by the model and compared with §46's 1,044 and 590.
// - Work at (1,127) (contract): operand rows 1 + 7 = 8; vertex visits 5 (one per reached vertex)
//   and edge visits 6 (one per edge from a reached source: bits 0 to 5); output nodes 3 type nodes
//   (Set, record, Target) + 1 Set payload + 5 × (record + Target) = 14. (3,127): 6 and 7 visits.
//   (0,127): 7 rows, no visit, 3 + 1 = 4 nodes.
// - Index (algorithm-local): N = m + 2n positions sorted by a stable top-down merge sort, then N − 1
//   adjacent comparisons. A comparison of two Targets is one component visit: the variant code and
//   then the scalar of that variant, compared as one scalar. See ./reach-limits.test.ts for the
//   exact counts on small inputs.
// - ReachCite declares Cite's keys, who, x, y, then seeds and extra (Reach's two types), slot u,
//   imports cite (Cite's pin and interface) then reach (Reach's pin and interface). picked calls cite
//   selecting witnesses; arcs projects picked.witnesses to {from row.value.target, to
//   inject(6, row.value.ref)}; given = union(extra, arcs.rows); follow calls reach with seeds and
//   given.rows selecting reached. Outputs reached (follow.reached) then links (given.rows). 977 octets.
// - §47's arcs: a's authored positions 0, 1, 2 target Ref(f) (F) and 3 targets Occurrence(f,0) (O);
//   every pointer's ref is a, so to = Ref(a) = A. Positions 0–2 give F → A (bit 4) and 3 gives
//   O → A (bit 6); 4 misses. given = mask 47 (b → d, c → d, d → F, F → b, A → c) plus those bits.
//   Only bit 4 adds A and c to {b, d, F}.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, bs, clean, hex, int, rec, sha, tg, tx, unhex } from "./hand.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { evaluationOf, expectedSpec, handRoot, retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { answerItem, candidatesItem } from "./result-fixture.ts";
import { COLUMNS, slotOf, storesOf } from "./accord-fixture.ts";
import { REF } from "./rows-fixture.ts";
import { POINTED, seenRows } from "./pointed-fixture.ts";
import { CITE, CITE_PARAMS, argHexesOf as citeArgHexes, citeInputs, citeModel, handEvaluation as citeEvaluation, type CiteRun } from "./cite-fixture.ts";
import { rootHex, valuePairHex, type Component } from "./invocation-fixture.ts";
import type { Decision } from "../src/program.ts";

export { ar, bs, clean, hex, int, sha, tx, unhex, CITE, POINTED, citeEvaluation };
export const f = REF.f!;
export const a = REF.a!;

// ---------------------------------------------------------------------------------------------
// Vertices and edges (§46)

export type Name = "b" | "c" | "d" | "z" | "F" | "A" | "O";
/** Each vertex as Target payload hex. */
export const VERTEX: Readonly<Record<Name, string>> = {
  b: tg.text("b"), c: tg.text("c"), d: tg.text("d"), z: tg.text("z"), F: tg.ref(f), A: tg.ref(a), O: tg.occ(f, 0),
};
/** Typed order, derived in the header: Text by UTF-8, then the Refs by octets, then the Occurrence. */
export const ORDER: readonly Name[] = ["b", "c", "d", "z", "F", "A", "O"];
export const rank = (n: Name) => ORDER.indexOf(n);
/** §46's edge table in bit order. */
export const EDGE_TABLE: readonly (readonly [Name, Name])[] = [["b", "d"], ["c", "d"], ["d", "F"], ["F", "b"], ["F", "A"], ["A", "c"], ["O", "A"]];
export const SEED_SETS: readonly (readonly Name[])[] = [[], ["F"], ["z", "F"], ["O"]];
export type Edge = readonly [Name, Name];
export const edgeOrder = (p: Edge, q: Edge) => rank(p[0]) - rank(q[0]) || rank(p[1]) - rank(q[1]);
export const seedsSorted = (names: readonly Name[]): Name[] => [...new Set(names)].sort((x, y) => rank(x) - rank(y));
export const edgesSorted = (edges: readonly Edge[]): Edge[] => {
  const out: Edge[] = [];
  for (const e of [...edges].sort(edgeOrder)) if (out.length === 0 || edgeOrder(out[out.length - 1]!, e) !== 0) out.push(e);
  return out;
};
export const edgesAt = (mask: number): Edge[] => edgesSorted(EDGE_TABLE.filter((_, i) => mask & (1 << i)));

export const SEEDS_T = ar("0d", rec(["vertex", "0a"]));
export const EDGES_T = ar("0d", rec(["from", "0a"], ["to", "0a"]));
export const seedRowP = (n: Name) => ar(VERTEX[n]);
export const edgeRowP = (e: Edge) => ar(VERTEX[e[0]], VERTEX[e[1]]);
export const seedsHex = (names: readonly Name[]) => ar(SEEDS_T, ar(...seedsSorted(names).map(seedRowP)));
export const edgesHex = (edges: readonly Edge[]) => ar(EDGES_T, ar(...edgesSorted(edges).map(edgeRowP)));

// ---------------------------------------------------------------------------------------------
// The hand model

export interface ReachModel {
  readonly seeds: Name[];
  readonly edges: Edge[];
  /** Reached vertices in typed order. */
  readonly reached: Name[];
  /** Per result position: its seed position or null. */
  readonly seed: (number | null)[];
  /** Per result position: incoming edge positions with a reached source, ascending. */
  readonly incoming: number[][];
  /** Per edge position: [source, destination] result positions, or null for an unreached source. */
  readonly ends: ([number, number] | null)[];
  /** Per seed position: its result position. */
  readonly seedResult: number[];
  readonly positions: number[];
  /** Edges whose source was reached: the contract's edge visits. */
  readonly reachedEdges: number;
}
/** The least closed superset by fixed-point iteration over the whole edge list. */
export function reachModel(seedNames: readonly Name[], edgeList: readonly Edge[]): ReachModel {
  const seeds = seedsSorted(seedNames);
  const edges = edgesSorted(edgeList);
  const inSet = new Set<Name>(seeds);
  for (let changed = true; changed;) {
    changed = false;
    for (const [s, d] of edges) {
      if (inSet.has(s) && !inSet.has(d)) {
        inSet.add(d);
        changed = true;
      }
    }
  }
  const reached = ORDER.filter((n) => inSet.has(n));
  const seed = reached.map((n) => (seeds.includes(n) ? seeds.indexOf(n) : null));
  const incoming = reached.map((n) => edges.flatMap(([s, d], e) => (d === n && inSet.has(s) ? [e] : [])));
  const ends = edges.map(([s, d]) => (inSet.has(s) ? [reached.indexOf(s), reached.indexOf(d)] as [number, number] : null));
  const seedResult = seeds.map((n) => reached.indexOf(n));
  const positions = [seeds.length, edges.length, reached.length];
  reached.forEach((_, j) => {
    positions.push(seed[j] === null ? 0 : seed[j]! + 1, incoming[j]!.length);
    for (const e of incoming[j]!) positions.push(e, ends[e]![0]);
  });
  return { seeds, edges, reached, seed, incoming, ends, seedResult, positions, reachedEdges: ends.filter((x) => x !== null).length };
}
export const reachedHex = (m: ReachModel) => ar(SEEDS_T, ar(...m.reached.map(seedRowP)));
export const linksHex = (m: ReachModel) => ar(EDGES_T, ar(...m.edges.map(edgeRowP)));
/** The payload of a [type, rows] pair whose type hex is known. */
export function rowsOf(pair: string, type: string): string {
  const p = clean(pair);
  const t = clean(type);
  assert.ok(p.startsWith("82" + t));
  return p.slice(2 + t.length);
}
export const answerHex = (m: ReachModel) => answerItem([["reached", SEEDS_T, rowsOf(reachedHex(m), SEEDS_T)]]);
export const candidatesHex = (m: ReachModel) =>
  candidatesItem([["reached", SEEDS_T, rowsOf(reachedHex(m), SEEDS_T)]], [["links", EDGES_T, rowsOf(linksHex(m), EDGES_T)]]);
export const streamHex = (s: readonly number[]) => s.map((n) => {
  assert.ok(Number.isInteger(n) && n >= 0 && n < 256, "one octet per number");
  return n.toString(16).padStart(2, "0");
}).join("");

// ---------------------------------------------------------------------------------------------
// Reach (§46)

export const walk = (k: string, e: string) => ar(tx("walk"), k, e);
export const REACH_PARAMS = [decl.param("seeds", "relation", SEEDS_T), decl.param("edges", "relation", EDGES_T)];
export const CLOSED = walk(opd("seeds"), opd("edges"));
export const REACH_OUTPUTS = [decl.out("reached", SEEDS_T, opd("closed", "rows")), decl.out("links", EDGES_T, opd("edges"))];
export interface ReachOptions {
  readonly closed?: string;
  readonly params?: readonly string[];
  readonly before?: readonly string[];
  readonly after?: readonly string[];
  readonly outputs?: readonly string[];
}
export function reach(o: ReachOptions = {}): string {
  return clean(program({
    params: o.params ?? REACH_PARAMS, imports: [],
    instructions: [...(o.before ?? []), decl.ins("closed", o.closed ?? CLOSED), ...(o.after ?? [])],
    outputs: o.outputs ?? REACH_OUTPUTS,
  }));
}
export const REACH = reach();
export const REACH_PIN = [194, "9d8b798967c49ec6d7296d7fd26dd83c7e8132cdc456357581e4d8da3c200169"] as const;
export const REACH_FILE = readFileSync(new URL("../../vectors/alg2/reach.cbor", import.meta.url)).toString("hex");

/** §46's 512 runs: seed set 0..3, within each edge mask 0..127. */
export const RUNS: readonly (readonly [number, number])[] = Array.from({ length: 512 }, (_, i) => [i >> 7, i & 127] as const);
export const modelAt = (s: number, mask: number) => reachModel(SEED_SETS[s]!, edgesAt(mask));

export interface ReachRun {
  readonly seeds?: readonly Name[];
  readonly edges?: readonly Edge[];
  /** A seed set and edge mask of §46 instead. */
  readonly at?: readonly [number, number];
  readonly program?: string;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
  /** Leave out one argument. */
  readonly without?: "seeds" | "edges";
  readonly extra?: readonly (readonly [string, string])[];
  readonly decide?: (d: Decision) => boolean;
}
const seedsOf = (o: ReachRun) => o.seeds ?? SEED_SETS[o.at?.[0] ?? 1]!;
const edgesOf = (o: ReachRun) => o.edges ?? edgesAt(o.at?.[1] ?? 127);
export const reachArgHexes = (o: ReachRun = {}): [string, string][] => {
  const out: [string, string][] = [];
  if (o.without !== "seeds") out.push(["seeds", seedsHex(seedsOf(o))]);
  if (o.without !== "edges") out.push(["edges", edgesHex(edgesOf(o))]);
  return [...out, ...(o.extra ?? []).map(([n, h]) => [n, h] as [string, string])];
};
/** Reach has no slots: a table that any route touch would fail. */
export function reachInputs(o: ReachRun = {}): RetainInputs {
  return {
    selection: () => selectionOf(o.program ?? REACH, []),
    args: () => reachArgHexes(o).map(([n, h]) => [n, valueOf(h)] as const),
    answers: o.answers ?? ["reached"],
    candidates: o.candidates ?? ["links"],
    table: () => [],
    assignments: [],
    ...(o.decide === undefined ? {} : { decide: o.decide }),
  };
}
export const reachRun = (o: ReachRun = {}): Retained => retain(reachInputs(o));
/** The root by the hand root encoder: seeds, edges, reached (0), links (1), no slots. */
export const reachInvocation = (o: ReachRun = {}) => handRoot({
  program: o.program ?? REACH, args: reachArgHexes(o).map(([, h]) => valueOf(h)), outputs: [0], candidates: [1], at: null, columns: [], slots: [],
});
/** No revisions, the empty context, no requests and no authentications. */
export const reachEvaluation = (invocation: string) => evaluationOf(expectedSpec({ invocation: sha(invocation), revisions: [], uses: [] }));
/** Offline verification: no roster, body or answer may be asked for. */
export function verifyReach(claim: Claim, o: ReachRun = {}, recipient?: Recipient): Verified {
  const r: Recipient = recipient ?? { ...reachInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  const v = verifyClaim(claim, r, {
    rosters: () => { throw new Error("a roster was asked for"); },
    bodies: () => { throw new Error("a body was asked for"); },
    held: () => { throw new Error("an answer was asked for"); },
  });
  assert.deepEqual(v.log, [], "no store callback ran");
  return v;
}

// ---------------------------------------------------------------------------------------------
// One child called twice

export const TWICE_PARAMS = [
  decl.param("first", "relation", SEEDS_T), decl.param("second", "relation", SEEDS_T), decl.param("edges", "relation", EDGES_T),
];
export const followCall = (from: string, selected: readonly string[]) =>
  call("reach", [arg("seeds", "relation", opd(from)), arg("edges", "relation", opd("edges"))], [], selected);
/** Reach called twice with seeds first and second and the same edges (docs/alg2/3-61-reach.md,
 * "Work and limits"); optionally an unused value parameter note, and two ports of the second call. */
export const twice = (o: { note?: boolean; twoPorts?: boolean } = {}) => clean(program({
  params: [...TWICE_PARAMS, ...(o.note ? [decl.param("note", "value", "02")] : [])],
  imports: [imp("reach", sha(REACH), REACH_IFACE)],
  instructions: [decl.ins("one", followCall("first", ["reached"])), decl.ins("two", followCall("second", o.twoPorts ? ["reached", "links"] : ["reached"]))],
  outputs: [
    decl.out("one", SEEDS_T, opd("one", "reached")), decl.out("two", SEEDS_T, opd("two", "reached")),
    ...(o.twoPorts ? [decl.out("links", EDGES_T, opd("two", "links"))] : []),
  ],
}));

// ---------------------------------------------------------------------------------------------
// ReachCite (§47)

export const union = (l: string, r: string) => ar(tx("union"), l, r);
const v2 = (n: string) => X.field(X.field(X.row, "value"), n);
export const ARCS_E = X.record(["from", v2("target")], ["to", ar(tx("inject"), "06", v2("ref"))]);
export const CITE_IFACE = iface(CITE_PARAMS, [decl.slot("u")], [
  port("claims", ar("0d", ar("0e", ar(ar(tx("role"), "02"), ar(tx("target"), "0a"))))),
  port("witnesses", ar("0d", ar("0e", ar(ar(tx("key"), rec(["ref", "06"])), ar(tx("value"),
    rec(["context", ar("0b", "02")], ["position", "01"], ["ref", "06"], ["role", "02"], ["target", "0a"])))))),
]);
export const REACH_IFACE = iface(REACH_PARAMS, [], [port("reached", SEEDS_T), port("links", EDGES_T)]);
export const PICKED = call("cite", [
  arg("keys", "relation", opd("keys")), arg("who", "value", X.param("who")), arg("x", "value", X.param("x")), arg("y", "value", X.param("y")),
], [src("u", "u")], ["witnesses"]);
export const ARCS = I_.project(opd("picked", "witnesses"), ARCS_E);
export const GIVEN = union(opd("extra"), opd("arcs", "rows"));
export const FOLLOW = call("reach", [arg("seeds", "relation", opd("seeds")), arg("edges", "relation", opd("given", "rows"))], [], ["reached"]);
export const REACH_CITE_PARAMS = [...CITE_PARAMS, decl.param("seeds", "relation", SEEDS_T), decl.param("extra", "relation", EDGES_T)];
export const REACH_CITE_OUTPUTS = [decl.out("reached", SEEDS_T, opd("follow", "reached")), decl.out("links", EDGES_T, opd("given", "rows"))];
export interface ReachCiteOptions {
  readonly reachPin?: string;
  readonly follow?: string;
  readonly outputs?: readonly string[];
}
export function reachCite(o: ReachCiteOptions = {}): string {
  return clean(program({
    params: REACH_CITE_PARAMS, slots: [decl.slot("u")],
    imports: [imp("cite", sha(CITE), CITE_IFACE), imp("reach", o.reachPin ?? sha(REACH), REACH_IFACE)],
    instructions: [decl.ins("picked", PICKED), decl.ins("arcs", ARCS), decl.ins("given", GIVEN), decl.ins("follow", o.follow ?? FOLLOW)],
    outputs: o.outputs ?? REACH_CITE_OUTPUTS,
  }));
}
export const REACH_CITE = reachCite();
export const REACH_CITE_PIN = [977, "f9f40c6971bb89b24881fbe812a4580607981f8a2d4bcceed83659ccd53a8565"] as const;
export const REACH_CITE_FILE = readFileSync(new URL("../../vectors/alg2/reach-cite.cbor", import.meta.url)).toString("hex");
export const PAIRS: readonly (readonly [number, number])[] = Array.from({ length: 25 }, (_, i) => [Math.floor(i / 5), i % 5] as const);
export const EXTRA_MASK = 47;

/** The edge one selected pointer of a contributes: its target to A. */
export function arcOf(authored: number): Edge {
  const target = clean(seenRows().find((r) => r.position === authored)!.target);
  const from: Name = target === clean(VERTEX.F) ? "F" : target === clean(VERTEX.O) ? "O" : assert.fail("a target of f");
  return [from, "A"];
}
export interface GivenRow { readonly edge: Edge; readonly extra: boolean; readonly witnesses: { readonly authored: number; readonly mask: number }[] }
export interface ReachCiteModel {
  readonly x: number;
  readonly y: number;
  /** picked.witnesses in order: authored position and call-role mask. */
  readonly picked: { readonly authored: number; readonly mask: number }[];
  /** arcs.rows: each distinct edge and its contributing picked positions. */
  readonly arcs: { readonly edge: Edge; readonly contributors: number[] }[];
  readonly given: GivenRow[];
  readonly reach: ReachModel;
  readonly positions: number[];
}
export function reachCiteModel(x: number, y: number, extra: readonly Edge[] = edgesAt(EXTRA_MASK), seeds: readonly Name[] = ["F"]): ReachCiteModel {
  const cm = citeModel(x, y);
  const picked = cm.both.map((b) => ({ authored: b.row.position, mask: b.roles.reduce((m, [o]) => m | (1 << o), 0) }));
  const arcs: { edge: Edge; contributors: number[] }[] = [];
  picked.forEach((p, k) => {
    const e = arcOf(p.authored);
    const prior = arcs.find((r) => edgeOrder(r.edge, e) === 0);
    if (prior !== undefined) prior.contributors.push(k);
    else arcs.push({ edge: e, contributors: [k] });
  });
  arcs.sort((p, q) => edgeOrder(p.edge, q.edge));
  const all = edgesSorted([...extra, ...arcs.map((r) => r.edge)]);
  const given: GivenRow[] = all.map((e) => {
    const arc = arcs.find((r) => edgeOrder(r.edge, e) === 0);
    return {
      edge: e, extra: extra.some((q) => edgeOrder(q, e) === 0),
      witnesses: arc === undefined ? [] : arc.contributors.map((k) => picked[k]!),
    };
  });
  const r = reachModel(seeds, all);
  const positions = [...r.positions];
  for (const g of given) {
    positions.push(g.extra ? 1 : 0, g.witnesses.length);
    for (const w of g.witnesses) positions.push(w.authored, w.mask);
  }
  return { x, y, picked, arcs, given, reach: r, positions };
}

export interface ReachCiteRun extends CiteRun {
  readonly seeds?: readonly Name[];
  readonly extra?: readonly Edge[];
}
export const reachCiteArgHexes = (o: ReachCiteRun = {}) => [
  ...citeArgHexes(o), seedsHex(o.seeds ?? ["F"]), edgesHex(o.extra ?? edgesAt(EXTRA_MASK)),
];
export const REACH_CITE_ARGS = ["keys", "who", "x", "y", "seeds", "extra"] as const;
export function reachCiteInputs(o: ReachCiteRun = {}): RetainInputs {
  const base = citeInputs({ ...o, program: o.program ?? REACH_CITE, children: o.children ?? [CITE, POINTED, REACH] });
  const hexes = reachCiteArgHexes(o);
  return {
    ...base,
    args: () => REACH_CITE_ARGS.map((name, i) => [name, valueOf(hexes[i]!)] as const),
    answers: o.answers ?? ["reached"],
    candidates: o.candidates ?? ["links"],
  };
}
export const reachCiteRun = (o: ReachCiteRun = {}): Retained => retain(reachCiteInputs(o));
/** The root by the hand encoder: six arguments, reached (0), links (1), slot u, any restrictions. */
export function reachCiteInvocation(o: ReachCiteRun = {}): string {
  const comp = (j: number): Component => {
    const c = COLUMNS[j]!;
    assert.equal(c.cutoffs.length, 0, "no cutoffs (§22)");
    return [c.name, hex(c.source), hex(c.boundary), [], [hex(c.trust.authority), hex(c.trust.choice)]];
  };
  return rootHex({
    pin: sha(o.program ?? REACH_CITE), publications: [], args: reachCiteArgHexes(o).map((h) => valuePairHex(valueOf(h))), outputs: [0],
    candidates: [1], level: "replay", at: null, batch: false, slots: [slotOf(o.S).map(comp)], restrictions: o.restrictions ?? [],
  });
}
export function verifyReachCite(claim: Claim, o: ReachCiteRun = {}, recipient?: Recipient): Verified {
  const stores = storesOf(o.vary);
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...reachCiteInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}
