// Hand fixtures for slice 3.62 (docs/alg2/3-62-echoes.md): Echoes of vectors/alg2/replay.md §48 and
// Scopes of §49 on the two stores of §22 (discovery §8, "Two roles and two paths"), with an
// independent hand model of every visit, demand, response row, result Pointer, contributor, table
// position and Positions stream. Every program item is assembled here by the hand encoders of
// ./hand.ts, ./policy-fixture.ts and ./calls-fixture.ts from the notation that §§48–49 print. The
// model reads only fixture data (the five bodies of discovery §8, the holdings of L and R) and never
// calls witness code.
//
// Derivations recorded for the isolated Rust export (the model below computes each from the bodies):
//
// - Echoes declares seeds I = Set({ref Ref}) and roles R = Set({role Text}), one indexed slot u, no
//   imports, found = ["discover","u",["seeds"],["roles"],"whole"] and distinct = project(found.rows,
//   {ref: row.ref}); outputs citing (I, distinct.rows) and citations (P = Set(Pointer), found.rows).
//   309 octets.
// - Ref order (01 §1, octets): f = 2106… < b = 575f… < d = 66db… < a = 6f42… < c = bb16….
// - Role order (Text, UTF-8): "" < "quotes" < "uses". Encoded key pairs {role, target} compare the
//   CBOR text head first: "" (60) < "uses" (64) < "quotes" (66); then the target Ref's octets.
// - Pointer order: fields context, position, ref, role, target; None before Some; position as a Number.
// - At f with both roles over L,R: demands in visit order, then role, then slot order. Visit f: quotes
//   at L finds a at 2 (context "c"); quotes at R finds b at 0 and a at 2; uses at L and at R each find
//   a at 0 and 1. Queue: f, a, b (both found at f), then c (uses at a, L only holds c), then d (uses at
//   c in R). Visits f,a,b,c,d; 20 demands; rows 1,2,2,2 at f, c at 0 and c at 1 (uses at a and b in
//   L), d at 0 (uses at c in R): ten rows, seven distinct Pointers, thirteen misses including all four
//   at d.
// - The table (14 §2): L then R; within each, uses keys before quotes keys, each by Ref:
//   L uses f,b,d,a,c = 0–4; L quotes f,b,d,a,c = 5–9; R uses 10–14; R quotes 15–19. Demand d at visit v,
//   role i, slot j: L/R from the slot, role from the typed role list.
// - Positions part 1: reached count, then each visit's position in the typed reached Set; part 2:
//   demand count, citation count, then each demand's table position; part 3: per citation in result
//   order its citing position and copy count, then each copy's (demand, local row).
// - Work at f, both roles, L,R: two instructions (found, distinct), one step, two slot positions,
//   ten operand rows (1 seed + 2 roles + 7 found rows into distinct); reached 4 + 2 × 5 = 14 nodes,
//   found 9 + 6 × 7 + 1 (one present context) = 52, distinct 4 + 2 × 4 = 12. Five visits and ten keys
//   (two per visit). Twenty uses. Execution q octets: the 20 questions concatenate to 2,220 octets
//   (discovery §8). Calculation key octets: each key pair {role, Ref(t)} is 64 octets for quotes and
//   62 for uses; ten of each, 1,260.
// - Scopes: Echoes' parameters, keys Q = Set({role Text, target Target}) with one row (quotes, Ref(d));
//   imports echoes; end = read(u, incoming, keys); both and left = the same call; leaf, wide, narrow,
//   allHits, localHits; restriction [[2], 0, [[0]]] narrows left to L. 852 octets.
//   Uses: end 2 (entries 7 and 17), both 20 (the §48 uses), left at f, a, c with L only: 2 roles × 3
//   visits = 6. 28 uses of 20 entries, 8 reuses. q octets 224 + 2,220 + 666 = 3,110; key octets
//   128 + 1,260 + 378 = 1,766.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, author, bs, clean, hex, int, K, POINTER_T, INCOMING_T, rec, sha, tg, tx, unhex } from "./hand.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { coveredUse, evaluationOf, expectedSpec, handRoot, retain, valueOf, type RetainInputs, type Retained, type Use } from "./retain-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { answerItem, candidatesItem } from "./result-fixture.ts";
import { accordTable, COLUMNS, slotOf } from "./accord-fixture.ts";
import { I_T, R_T } from "./grants-fixture.ts";
import { L0, NEG_EMPTY, offerFresh, qIn, R0, REF, RT, roleKey, SPEC, stipulated, storeOf, type Holdings, type Store, type Vary } from "./rows-fixture.ts";
import { basisHex, type Entry } from "./basis-fixture.ts";
import { rootHex, valuePairHex, type Component } from "./invocation-fixture.ts";
import type { Decision, Restriction } from "../src/program.ts";

export { ar, bs, clean, hex, int, sha, tx, unhex, I_T, R_T, REF, SPEC };
export type Letter = "f" | "a" | "b" | "c" | "d";
export type Comp = "L" | "R";
export const LETTERS: readonly Letter[] = ["f", "a", "b", "c", "d"];
export const HOLD: Readonly<Record<Comp, Holdings>> = { L: L0, R: R0 };
export const P_T = ar("0d", POINTER_T);
export const Q_T = ar("0d", INCOMING_T.rt);
export const V_T = ar("0d", rec(["key", INCOMING_T.rt], ["value", POINTER_T]));

// ---------------------------------------------------------------------------------------------
// Echoes (§48)

export const ECHOES_PARAMS = [decl.param("seeds", "relation", I_T), decl.param("roles", "relation", R_T)];
export const discoverOp = (slot = tx("u"), K = opd("seeds"), roles = opd("roles"), mode = tx("whole"), extra: readonly string[] = []) =>
  ar(tx("discover"), slot, K, roles, mode, ...extra);
export const DISTINCT = I_.project(opd("found", "rows"), X.record(["ref", X.field(X.row, "ref")]));
export const ECHOES_OUTPUTS = [decl.out("citing", I_T, opd("distinct", "rows")), decl.out("citations", P_T, opd("found", "rows"))];
export interface EchoesOptions {
  readonly params?: readonly string[];
  readonly slots?: readonly string[];
  readonly found?: string;
  readonly distinct?: string;
  readonly before?: readonly string[];
  readonly after?: readonly string[];
  readonly outputs?: readonly string[];
  readonly imports?: readonly string[];
}
export function echoes(o: EchoesOptions = {}): string {
  return clean(program({
    params: o.params ?? ECHOES_PARAMS, slots: o.slots ?? [decl.slot("u")], imports: o.imports ?? [],
    instructions: [...(o.before ?? []), decl.ins("found", o.found ?? discoverOp()), decl.ins("distinct", o.distinct ?? DISTINCT), ...(o.after ?? [])],
    outputs: o.outputs ?? ECHOES_OUTPUTS,
  }));
}
export const ECHOES = echoes();
export const ECHOES_PIN = [309, "b4af327b7e2797b53418021581cb261d131e13e3e4e9552b078dbd3e782339c5"] as const;
export const ECHOES_FILE = readFileSync(new URL("../../vectors/alg2/echoes.cbor", import.meta.url)).toString("hex");
export const ECHOES_IFACE = iface(ECHOES_PARAMS, [decl.slot("u")], [port("citing", I_T), port("citations", P_T)]);

// ---------------------------------------------------------------------------------------------
// Scopes (§49)

export const SCOPES_CALL = call("echoes", [arg("seeds", "relation", opd("seeds")), arg("roles", "relation", opd("roles"))], [src("u", "u")],
  ["citing", "citations"]);
export const END = I_.read("u", "incoming", opd("keys"));
export const SCOPES_OUTPUTS = [
  decl.out("leaf", V_T, opd("end", "rows")), decl.out("wide", I_T, opd("both", "citing")), decl.out("narrow", I_T, opd("left", "citing")),
  decl.out("allHits", P_T, opd("both", "citations")), decl.out("localHits", P_T, opd("left", "citations")),
];
export interface ScopesOptions {
  /** The order of the three instructions; default end, both, left. */
  readonly order?: readonly ("end" | "both" | "left")[];
}
export function scopes(o: ScopesOptions = {}): string {
  const ins = { end: decl.ins("end", END), both: decl.ins("both", SCOPES_CALL), left: decl.ins("left", SCOPES_CALL) };
  return clean(program({
    params: [...ECHOES_PARAMS, decl.param("keys", "relation", Q_T)], slots: [decl.slot("u")],
    imports: [imp("echoes", sha(ECHOES), ECHOES_IFACE)],
    instructions: (o.order ?? ["end", "both", "left"]).map((n) => ins[n]), outputs: SCOPES_OUTPUTS,
  }));
}
export const SCOPES = scopes();
export const SCOPES_PIN = [852, "a46dd5f8233fff1da28b0f271e92ff9501262186961d36fe82e9247f4fbb7a8b"] as const;
export const SCOPES_FILE = readFileSync(new URL("../../vectors/alg2/scopes.cbor", import.meta.url)).toString("hex");
export const keysHex = (rows: readonly (readonly [string, Letter])[] = [["quotes", "d"]]) =>
  ar(Q_T, ar(...rows.map(([role, t]) => ar(tx(role), tg.ref(REF[t]!)))));

// ---------------------------------------------------------------------------------------------
// Chain: K from a call port of Echoes and roles projected from keys (docs/alg2/3-62-echoes.md, evidence 3)

export const CHAIN = clean(program({
  params: [...ECHOES_PARAMS, decl.param("keys", "relation", Q_T)], slots: [decl.slot("u")], imports: [imp("echoes", sha(ECHOES), ECHOES_IFACE)],
  instructions: [
    decl.ins("first", SCOPES_CALL.replace(clean(ar(tx("citing"), tx("citations"))), clean(ar(tx("citing"))))),
    decl.ins("rr", I_.project(opd("keys"), X.record(["role", X.field(X.row, "role")]))),
    decl.ins("again", discoverOp(tx("u"), opd("first", "citing"), opd("rr", "rows"))),
  ],
  outputs: [decl.out("again", P_T, opd("again", "rows"))],
}));
export const chainArgs = (): [string, string][] =>
  [["seeds", seedsHex(["f"])], ["roles", rolesHex(["quotes", "uses"])], ["keys", keysHex([["uses", "d"]])]];

// ---------------------------------------------------------------------------------------------
// Arguments and stores

const refCmp = (x: Letter, y: Letter) => Buffer.compare(unhex(REF[x]!), unhex(REF[y]!));
const textCmp = (x: string, y: string) => Buffer.compare(Buffer.from(x, "utf8"), Buffer.from(y, "utf8"));
export const typedSeeds = (xs: readonly Letter[]): Letter[] => [...new Set(xs)].sort(refCmp);
export const typedRoles = (xs: readonly string[]): string[] => [...new Set(xs)].sort(textCmp);
export const seedsHex = (xs: readonly Letter[]) => ar(I_T, ar(...typedSeeds(xs).map((x) => ar(bs(REF[x]!)))));
export const rolesHex = (xs: readonly string[]) => ar(R_T, ar(...typedRoles(xs).map((r) => ar(tx(r)))));

/** The stores of §22 with the empty Text role answered everywhere: a complete miss with fresh evidence. */
export const emptyRole: Vary = (s) => {
  for (const [name, h] of [["L", L0], ["R", R0]] as const) {
    for (const t of LETTERS) offerFresh(s[name]!, qIn(h, "", REF[t]!), NEG_EMPTY, []);
  }
};
export function storesOf(vary?: Vary): Record<Comp, Store> {
  const s: Record<string, Store> = { L: storeOf(L0), R: storeOf(R0) };
  emptyRole(s);
  vary?.(s);
  return s as Record<Comp, Store>;
}

export type Binding = "LR" | "RL" | "L";
export const bindingOf = (b: Binding): Comp[] => (b === "LR" ? ["L", "R"] : b === "RL" ? ["R", "L"] : ["L"]);
const columnsOf = (b: Binding) => (b === "LR" ? slotOf("LR") : b === "RL" ? slotOf("RL") : [0]);

export interface EchoRun {
  readonly seeds?: readonly Letter[];
  readonly roles?: readonly string[];
  readonly binding?: Binding;
  readonly vary?: Vary;
  /** Holdings that replace L or R in the model (a separate example). */
  readonly holdings?: Partial<Record<Comp, Holdings>>;
  readonly program?: string;
  readonly children?: readonly string[];
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
  readonly decide?: (d: Decision) => boolean;
  readonly restrictions?: readonly Restriction[];
  readonly args?: readonly (readonly [string, string])[];
}
export const echoArgs = (o: EchoRun = {}): [string, string][] =>
  (o.args as [string, string][] | undefined) ?? [["seeds", seedsHex(o.seeds ?? ["f"])], ["roles", rolesHex(o.roles ?? ["quotes", "uses"])]];
export function echoInputs(o: EchoRun = {}): RetainInputs {
  const stores = storesOf(o.vary);
  const args = echoArgs(o);
  return {
    selection: () => selectionOf(o.program ?? ECHOES, o.children ?? []),
    args: () => args.map(([n, h]) => [n, valueOf(h)] as const),
    answers: o.answers ?? ["citing"],
    candidates: o.candidates ?? ["citations"],
    table: (log) => accordTable(stores, log as never),
    assignments: [["u", columnsOf(o.binding ?? "LR")]],
    ...(o.restrictions === undefined ? {} : { restrictions: o.restrictions }),
    ...(o.decide === undefined ? {} : { decide: o.decide }),
  };
}
export const echoRun = (o: EchoRun = {}): Retained => retain(echoInputs(o));
/** Verify offline: the original routes closed, the recipient's own (L, R) holdings transported. */
export function verifyEcho(claim: Claim, o: EchoRun = {}, recipient?: Recipient): Verified {
  const stores = storesOf(o.vary);
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...echoInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}

// ---------------------------------------------------------------------------------------------
// The hand model (discovery §8 and replay §48), from the bodies and holdings alone

export interface Hit {
  readonly ref: Letter;
  readonly position: number;
  readonly context: string | null;
  readonly role: string;
  readonly target: Letter;
}
/** The rows of incoming at (role, Ref(t)) in one holding: every matching pointer, in 04 row order. */
export function hitsAt(h: Holdings, role: string, t: Letter): Hit[] {
  const out: Hit[] = [];
  for (const k of h.holds as Letter[]) {
    SPEC[k]!.pointers.forEach(([r, target, context], position) => {
      if (r === role && clean(target) === clean(tg.ref(REF[t]!))) out.push({ ref: k, position, context, role, target: t });
    });
  }
  return out.sort(pointerCmp);
}
/** 05 order of two Pointers: context (None first, then Text), position, ref, role, target. */
export function pointerCmp(x: Hit, y: Hit): number {
  if ((x.context === null) !== (y.context === null)) return x.context === null ? -1 : 1;
  if (x.context !== null && y.context !== null && x.context !== y.context) return textCmp(x.context, y.context);
  return x.position - y.position || refCmp(x.ref, y.ref) || textCmp(x.role, y.role) || refCmp(x.target, y.target);
}
const sameHit = (x: Hit, y: Hit) => pointerCmp(x, y) === 0;

export interface Demand {
  readonly visit: number;
  readonly at: Letter;
  readonly role: string;
  readonly roleIndex: number;
  readonly comp: Comp;
  readonly slot: number;
  readonly rows: readonly Hit[];
}
export interface Citation {
  readonly hit: Hit;
  /** (demand, local row) in demand order. */
  readonly copies: readonly (readonly [number, number])[];
}
/** One table entry: component name, role and target Ref, in 14 §2 order. */
export interface TableEntry { readonly comp: Comp; readonly role: string; readonly at: Letter }
export interface EchoModel {
  readonly seeds: Letter[];
  readonly roles: string[];
  readonly S: Comp[];
  readonly visits: Letter[];
  /** Reached in typed order. */
  readonly reached: Letter[];
  readonly demands: Demand[];
  readonly citations: Citation[];
  /** Distinct citing Refs in typed order. */
  readonly citing: Letter[];
  readonly table: TableEntry[];
  /** The table position of each demand. */
  readonly entryOf: number[];
  readonly misses: number[];
  readonly positions: number[];
}
export const keyHexOf = (role: string, t: Letter) => clean(roleKey(role, REF[t]!));
const entryCmp = (x: TableEntry, y: TableEntry) =>
  textCmp(x.comp, y.comp) || Buffer.compare(unhex(keyHexOf(x.role, x.at)), unhex(keyHexOf(y.role, y.at)));

export function echoModel(seedList: readonly Letter[], roleList: readonly string[], binding: Binding = "LR",
  holdings: Partial<Record<Comp, Holdings>> = {}): EchoModel {
  const seeds = typedSeeds(seedList);
  const roles = typedRoles(roleList);
  const S = bindingOf(binding);
  const hold = { ...HOLD, ...holdings };
  const visits: Letter[] = [];
  const queue: Letter[] = roles.length === 0 ? [] : [...seeds];
  const demands: Demand[] = [];
  for (let v = 0; v < queue.length; v += 1) {
    const t = queue[v]!;
    visits.push(t);
    const first = demands.length;
    roles.forEach((role, roleIndex) => S.forEach((comp, slot) => {
      demands.push({ visit: v, at: t, role, roleIndex, comp, slot, rows: hitsAt(hold[comp], role, t) });
    }));
    for (let d = first; d < demands.length; d += 1) for (const h of demands[d]!.rows) if (!queue.includes(h.ref)) queue.push(h.ref);
  }
  const reachedSet = new Set<Letter>([...seeds, ...queue]);
  const reached = LETTERS.filter((l) => reachedSet.has(l)).sort(refCmp);
  const citations: Citation[] = [];
  demands.forEach((dm, d) => dm.rows.forEach((h, row) => {
    const prior = citations.find((c) => sameHit(c.hit, h));
    if (prior !== undefined) (prior.copies as [number, number][]).push([d, row]);
    else citations.push({ hit: h, copies: [[d, row]] });
  }));
  citations.sort((x, y) => pointerCmp(x.hit, y.hit));
  const citing = typedSeeds(citations.map((c) => c.hit.ref));
  const table: TableEntry[] = [];
  for (const dm of demands) if (!table.some((e) => e.comp === dm.comp && e.role === dm.role && e.at === dm.at)) table.push({ comp: dm.comp, role: dm.role, at: dm.at });
  table.sort(entryCmp);
  const entryOf = demands.map((dm) => table.findIndex((e) => e.comp === dm.comp && e.role === dm.role && e.at === dm.at));
  const misses = demands.flatMap((dm, d) => (dm.rows.length === 0 ? [d] : []));
  const positions = [reached.length, ...visits.map((v) => reached.indexOf(v)), demands.length, citations.length, ...entryOf];
  for (const c of citations) {
    positions.push(citing.indexOf(c.hit.ref), c.copies.length);
    for (const [d, row] of c.copies) positions.push(d, row);
  }
  return { seeds, roles, S, visits, reached, demands, citations, citing, table, entryOf, misses, positions };
}
export const streamHex = (s: readonly number[]) => s.map((n) => {
  assert.ok(Number.isInteger(n) && n >= 0 && n < 256, "one octet per number");
  return n.toString(16).padStart(2, "0");
}).join("");

// ---------------------------------------------------------------------------------------------
// Items by hand

export const pointerHex = (h: Hit) => clean(ar(h.context === null ? "80" : ar(tx(h.context)), ar(int(h.position), "01"), bs(REF[h.ref]!), tx(h.role),
  tg.ref(REF[h.target]!)));
export const citingPayload = (m: EchoModel) => ar(...m.citing.map((l) => ar(bs(REF[l]!))));
export const citationsPayload = (m: EchoModel) => ar(...m.citations.map((c) => pointerHex(c.hit)));
export const answerHex = (m: EchoModel) => clean(answerItem([["citing", I_T, citingPayload(m)]]));
export const candidatesHex = (m: EchoModel) =>
  clean(candidatesItem([["citing", I_T, citingPayload(m)]], [["citations", P_T, citationsPayload(m)]]));
const comp = (j: number): Component => {
  const c = COLUMNS[j]!;
  return [c.name, hex(c.source), hex(c.boundary), [], [hex(c.trust.authority), hex(c.trust.choice)]];
};
export const invocationHex = (o: EchoRun = {}) => clean(handRoot({
  program: o.program ?? ECHOES, args: echoArgs(o).map(([, h]) => valueOf(h)), outputs: [0], candidates: [1], at: null, columns: COLUMNS,
  slots: [columnsOf(o.binding ?? "LR")],
}));
/** The stipulated evidence of one incoming answer with its two author proofs. */
const evidenceOf = (q: string, resp: string) => {
  const ev = stipulated(q, resp);
  return { o: ev.o, z: ev.z, po: author(ev.o), pz: author(ev.z) };
};
export const responseHex = (h: Holdings, role: string, t: Letter) => {
  const rows = hitsAt(h, role, t);
  return clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1") + ar("0d", rec(["key", RT], ["value", POINTER_T])) +
    ar(...rows.map((x) => ar(roleKey(role, REF[t]!), pointerHex(x)))));
};
export function echoUses(m: EchoModel): Use[] {
  return m.table.map((e) => {
    const q = qIn(HOLD[e.comp], e.role, REF[e.at]!);
    return coveredUse(e.comp, q, evidenceOf(q, responseHex(HOLD[e.comp], e.role, e.at)));
  });
}
export const evaluationHex = (invocation: string, m: EchoModel) =>
  clean(evaluationOf(expectedSpec({ invocation: sha(invocation), revisions: m.S.map((c) => [c, "01"] as const), uses: echoUses(m) })));
/** The Basis by the 14 §§1–2 encoder: both arguments, slot u, one strict entry per table position. */
export function basisHexOf(m: EchoModel, o: EchoRun = {}): string {
  const embedded = (standalone: string) => "82" + clean(standalone).slice(clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1")).length);
  const requests: Entry[] = m.table.map((e) => ({
    name: e.comp, index: "incoming", key: ar(RT, roleKey(e.role, REF[e.at]!)), issuers: [[K, true]],
    qualification: "01", response: embedded(responseHex(HOLD[e.comp], e.role, e.at)),
  }));
  const args = echoArgs(o).map(([, h], i) => [i, clean(h)] as const);
  const rec2 = (fields: readonly (readonly [string, string, string])[]) => ar(rec(...fields.map(([n, t]) => [n, t] as [string, string])), ar(...fields.map(([, , p]) => p)));
  return clean(basisHex({
    pin: sha(o.program ?? ECHOES), publications: [], at: null, args,
    slots: [m.S.map((c) => [c, hex(Buffer.from(c, "ascii")), "01", []] as const)], restrictions: [], requests,
    outputs: rec2([["citing", I_T, citingPayload(m)]]), candidates: rec2([["citations", P_T, citationsPayload(m)]]),
  }));
}
export const replayHex = (evaluation: string, basis: string) =>
  clean(ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(evaluation)), bs(sha(basis))));

/** Concatenate without framing: [distinct, octets, SHA-256]. */
export function column(items: readonly string[]): readonly [number, number, string] {
  const all = items.map(clean).join("");
  return [new Set(items.map(clean)).size, unhex(all).length, sha(all)];
}
export const sized = (h: string) => [unhex(h).length, sha(h)] as const;
export { rootHex, valuePairHex, transport };
