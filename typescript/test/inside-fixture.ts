// Hand fixtures for slice 3.63 (docs/alg2/3-63-inside.md): Inside of vectors/alg2/replay.md §50 and
// Across of §51 on the five bodies and two stores of discovery §9, with an independent hand model of
// every visit, pointers demand, exposed position, target, incoming demand, response row, result
// Pointer, contributor, table position and Positions stream. Every program item is assembled by the
// hand encoders of ./hand.ts, ./policy-fixture.ts and ./calls-fixture.ts from the notation that
// §§50–51 print. The model reads only fixture data (the bodies and holdings below) and never calls
// witness code.
//
// Derivations recorded for the isolated Rust export (the model below computes each from the bodies):
//
// - Bodies of discovery §9, each by K with absent times: f (finding, Text "result"); a (uses, Ref(f),
//   context "c"), (inference, Text "narrow"); g (uses, Occurrence(a,1)); h (uses, Ref(g)); j (uses,
//   Occurrence(a,9)). L holds f,a,h; R holds g,j. Sources ASCII L and R, revision and boundary 01.
// - Ref order (octets): g = 0417… < a = 12de… < f = 2106… < j = 7bd0… < h = 9655…
// - Inside = Echoes with mode "whole-and-parts": 319 octets.
// - Schedule (08 §2 mode whole-and-parts, 3.27 §§2–4, 3.63 §3): at each reached t in visit order,
//   pointers(t) at each component in slot order; then incoming at Ref(t), then at Occurrence(t, i)
//   for each distinct position i returned by an individually valid pointers response, in increasing
//   order; at each target every role in Text order, then every component in slot order. Only
//   incoming rows reach their citing Ref, queued on first encounter.
// - pointers(t) in a store holding t lists every authored pointer of t in Pointer order (context
//   None first, then Text, then position); otherwise a complete miss. incoming {role, target} lists
//   every pointer of a held body with exactly that role and tagged target, in Pointer order.
// - f, uses, L,R: visits f, a, g, h. f exposes 0 (L at (0,0)); a exposes 1 (L (6,0)) and 0 (L (6,1));
//   g exposes 0 (R (15,0)); h exposes 0 (L (20,0)). 26 demands: 4 visits × (2 pointers + 2 at the
//   Ref) + 5 positions × 2 = 26. Hits: 0, 2 (a at 0 via L), 6, 13 (g via R at Occurrence(a,1)), 15,
//   16 (h via L at Ref(g)), 20. Nineteen misses.
// - Table (14 §2): L then R; within each, incoming before pointers (index codes incoming 3 < pointers
//   5); within an index, by the encoded key pair.
// - Work: 26 uses, 5 positions, 9 targets, 12 reached nodes (4 + 2 × 4), 28 result nodes (9 + 6 × 3
//   + 1 context), 10 distinct nodes (4 + 2 × 3).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, author, bodyHex, bs, clean, hex, int, J, K, pointer, POINTER_T, INCOMING_T, qHex, rec, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex, type BodySpec } from "./hand.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { coveredUse, evaluationOf, expectedSpec, handRoot, retain, valueOf, type RetainInputs, type Retained, type Use } from "./retain-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { answerItem, candidatesItem } from "./result-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { column as keyedColumn, offer, stipulated, type Call, type Holdings, type Store, type Vary } from "./rows-fixture.ts";
import { basisHex, type Entry } from "./basis-fixture.ts";
import type { ContextColumn, Decision, Restriction } from "../src/program.ts";
import { DISTINCT, ECHOES_OUTPUTS, ECHOES_PARAMS, I_T, P_T, Q_T, V_T, discoverOp, echoes, R_T } from "./echoes-fixture.ts";

export { ar, bs, clean, hex, int, sha, tx, unhex, tg, I_T, P_T, Q_T, V_T, R_T, K, J };
export type { Holdings };

// ---------------------------------------------------------------------------------------------
// Discovery §9's bodies

export type Letter = "f" | "a" | "g" | "h" | "j";
export const LETTERS: readonly Letter[] = ["f", "a", "g", "h", "j"];
export interface World {
  readonly spec: Readonly<Record<string, BodySpec>>;
  readonly ref: Readonly<Record<string, string>>;
  readonly body: Readonly<Record<string, Uint8Array>>;
}
/** The five bodies, rebuilt from a pointer edit of a (the default is §9's). */
export function world(edit: { aContext?: string | null; gRole?: string; hTarget?: "g" | "g0" } = {}): World {
  const spec: Record<string, BodySpec> = {};
  const ref: Record<string, string> = {};
  const body: Record<string, Uint8Array> = {};
  const put = (l: string, s: BodySpec) => {
    spec[l] = s;
    body[l] = unhex(bodyHex(s));
    ref[l] = sha(body[l]!);
  };
  put("f", { pointers: [["finding", tg.text("result"), null]] });
  put("a", { pointers: [["uses", tg.ref(ref.f!), edit.aContext === undefined ? "c" : edit.aContext], ["inference", tg.text("narrow"), null]] });
  put("g", { pointers: [[edit.gRole ?? "uses", tg.occ(ref.a!, 1), null]] });
  put("h", { pointers: [["uses", edit.hTarget === "g0" ? tg.occ(ref.g!, 0) : tg.ref(ref.g!), null]] });
  put("j", { pointers: [["uses", tg.occ(ref.a!, 9), null]] });
  return { spec, ref, body };
}
export const W = world();
export const REF = W.ref;
export const BODY = W.body;

export type Comp = "L" | "R";
/** §9: L holds f,a,h; R holds g,j. ASCII sources L (4c) and R (52), revision and boundary 01. */
export const L9: Holdings = { source: "4c", rev: "01", boundary: "01", holds: ["f", "a", "h"], signs: {} };
export const R9: Holdings = { source: "52", rev: "01", boundary: "01", holds: ["g", "j"], signs: {} };
export const HOLD: Readonly<Record<Comp, Holdings>> = { L: L9, R: R9 };

// ---------------------------------------------------------------------------------------------
// Chapter 04 §2 by hand

/** A target: the whole Ref of t or Occurrence(t, i). */
export type Target = { readonly t: Letter; readonly at: bigint | null };
export const targetHex = (w: World, x: Target) => (x.at === null ? tg.ref(w.ref[x.t]!) : tg.occ(w.ref[x.t]!, x.at));
export const RT = INCOMING_T.rt;
export const inKey = (w: World, role: string, x: Target) => ar(tx(role), targetHex(w, x));
export const qIn = (w: World, h: Holdings, role: string, x: Target) => clean(qHex(h.source, h.rev, h.boundary, null, "incoming", RT, inKey(w, role, x), []));
export const qPtr = (w: World, h: Holdings, t: Letter) => clean(qHex(h.source, h.rev, h.boundary, null, "pointers", REF_KEY_T, refKey(w.ref[t]!), []));

/** One authored pointer as a result row. */
export interface Hit {
  readonly ref: Letter;
  /** An authored position; a claimed one in an edited Basis can be a bigint. */
  readonly position: number | bigint;
  readonly context: string | null;
  readonly role: string;
  /** The target bytes (tagged Target). */
  readonly target: string;
}
const textCmp = (x: string, y: string) => Buffer.compare(Buffer.from(x, "utf8"), Buffer.from(y, "utf8"));
const refCmpOf = (w: World) => (x: Letter, y: Letter) => Buffer.compare(unhex(w.ref[x]!), unhex(w.ref[y]!));
/** 05 order of two Pointers: context (None first, then Text), position, ref, role, target bytes. */
export function pointerCmp(w: World, x: Hit, y: Hit): number {
  if ((x.context === null) !== (y.context === null)) return x.context === null ? -1 : 1;
  if (x.context !== null && y.context !== null && x.context !== y.context) return textCmp(x.context, y.context);
  const dp = BigInt(x.position) - BigInt(y.position);
  return (dp < 0n ? -1 : dp > 0n ? 1 : 0) || refCmpOf(w)(x.ref, y.ref) || textCmp(x.role, y.role) || Buffer.compare(unhex(x.target), unhex(y.target));
}
export const pointerHex = (w: World, h: Hit) => clean(pointer(h.context, h.position, w.ref[h.ref]!, h.role, h.target));
/** pointers(t) in a holding: every authored pointer of t in Pointer order, or nothing. */
export function pointersOf(w: World, hold: Holdings, t: Letter): Hit[] {
  if (!hold.holds.includes(t)) return [];
  return w.spec[t]!.pointers.map(([role, target, context], position) => ({ ref: t, position, context, role, target: clean(target) }))
    .sort((x, y) => pointerCmp(w, x, y));
}
/** incoming {role, target} in a holding: every pointer of a held body with exactly that role and tagged target. */
export function incomingOf(w: World, hold: Holdings, role: string, x: Target): Hit[] {
  const want = clean(targetHex(w, x));
  const out: Hit[] = [];
  for (const k of hold.holds as Letter[]) {
    w.spec[k]!.pointers.forEach(([r, target, context], position) => {
      if (r === role && clean(target) === want) out.push({ ref: k, position, context, role, target: clean(target) });
    });
  }
  return out.sort((p, q) => pointerCmp(w, p, q));
}
export const pointersResp = (w: World, h: Holdings, t: Letter) =>
  clean(response(REF_KEY_T, POINTER_T, pointersOf(w, h, t).map((p) => row(refKey(w.ref[t]!), pointerHex(w, p)))));
export const incomingResp = (w: World, h: Holdings, role: string, x: Target) =>
  clean(response(RT, POINTER_T, incomingOf(w, h, role, x).map((p) => row(inKey(w, role, x), pointerHex(w, p)))));
const bodiesOf = (w: World, hits: readonly Hit[]) => {
  const out: Uint8Array[] = [];
  for (const p of hits) if (!out.includes(w.body[p.ref]!)) out.push(w.body[p.ref]!);
  return out;
};

/** Every question a §50 or §51 run may ask, each with fresh stipulated evidence and its bodies. */
export const ROLES_ALL = ["", "inference", "uses", "quotes"];
export function storeOf(w: World, h: Holdings, positions: readonly bigint[] = [0n, 1n, 9n]): Store {
  const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
  for (const t of LETTERS) {
    const p = pointersOf(w, h, t);
    offer(s, qPtr(w, h, t), stipulated(qPtr(w, h, t), pointersResp(w, h, t)), pointersResp(w, h, t), p.length === 0 ? [] : [w.body[t]!]);
    for (const role of ROLES_ALL) {
      for (const at of [null, ...positions]) {
        const x = { t, at };
        const hits = incomingOf(w, h, role, x);
        const q = qIn(w, h, role, x);
        offer(s, q, stipulated(q, incomingResp(w, h, role, x)), incomingResp(w, h, role, x), bodiesOf(w, hits));
      }
    }
  }
  return s;
}
export function storesOf(o: { world?: World | undefined; hold?: Partial<Record<Comp, Holdings>> | undefined; vary?: Vary | undefined } = {}): Record<Comp, Store> {
  const w = o.world ?? W;
  const hold = { ...HOLD, ...o.hold };
  const s: Record<string, Store> = { L: storeOf(w, hold.L), R: storeOf(w, hold.R) };
  o.vary?.(s);
  return s as Record<Comp, Store>;
}

// ---------------------------------------------------------------------------------------------
// Programs

/** Inside (§50): Echoes with mode "whole-and-parts". */
export const INSIDE_OP = discoverOp(tx("u"), opd("seeds"), opd("roles"), tx("whole-and-parts"));
export const inside = (o: Parameters<typeof echoes>[0] = {}) => echoes({ found: INSIDE_OP, ...o });
export const INSIDE = inside();
export const INSIDE_PIN = [319, "1b0a8ed1d6f88c87f55d0ca943ad3a885e8af0ebf07f2231db9a529467e95e8a"] as const;
export const INSIDE_FILE = readFileSync(new URL("../../vectors/alg2/inside.cbor", import.meta.url)).toString("hex");
export const INSIDE_IFACE = iface(ECHOES_PARAMS, [decl.slot("u")], [port("citing", I_T), port("citations", P_T)]);

/** Across (§51): Scopes' parameters and slot, Inside imported as inside, direct, wide, narrow, allHits, localHits. */
export const ACROSS_CALL = call("inside", [arg("seeds", "relation", opd("seeds")), arg("roles", "relation", opd("roles"))], [src("u", "u")],
  ["citing", "citations"]);
export const END = decl.ins("end", ar(tx("read"), tx("u"), tx("incoming"), opd("keys")));
export const ACROSS_OUTPUTS = [
  decl.out("direct", V_T, opd("end", "rows")), decl.out("wide", I_T, opd("both", "citing")), decl.out("narrow", I_T, opd("right", "citing")),
  decl.out("allHits", P_T, opd("both", "citations")), decl.out("localHits", P_T, opd("right", "citations")),
];
export function across(o: { order?: readonly ("end" | "both" | "right")[] } = {}): string {
  const ins = { end: END, both: decl.ins("both", ACROSS_CALL), right: decl.ins("right", ACROSS_CALL) };
  return clean(program({
    params: [...ECHOES_PARAMS, decl.param("keys", "relation", Q_T)], slots: [decl.slot("u")],
    imports: [imp("inside", sha(INSIDE), INSIDE_IFACE)],
    instructions: (o.order ?? ["end", "both", "right"]).map((n) => ins[n]), outputs: ACROSS_OUTPUTS,
  }));
}
export const ACROSS = across();
export const ACROSS_PIN = [857, "5d3c8a66f413c6677451fba4f3abc2f57864a42d1a6c563c9ee171fa972a1c83"] as const;
export const ACROSS_FILE = readFileSync(new URL("../../vectors/alg2/across.cbor", import.meta.url)).toString("hex");
/** §51's restriction: only the right call (instructions[2]) keeps R, position 1 of u. */
export const RIGHT_ONLY: Restriction = [[2], 0, [[1]]] as unknown as Restriction;
export { DISTINCT, ECHOES_OUTPUTS, ECHOES_PARAMS, discoverOp, echoes };

// ---------------------------------------------------------------------------------------------
// Arguments and the run harness

export const typedSeeds = (w: World, xs: readonly Letter[]): Letter[] => [...new Set(xs)].sort(refCmpOf(w));
export const typedRoles = (xs: readonly string[]): string[] => [...new Set(xs)].sort(textCmp);
export const seedsHex = (w: World, xs: readonly Letter[]) => ar(I_T, ar(...typedSeeds(w, xs).map((x) => ar(bs(w.ref[x]!)))));
export const rolesHex = (xs: readonly string[]) => ar(R_T, ar(...typedRoles(xs).map((r) => ar(tx(r)))));
/** Keys of type Q in typed order (Text role, then tagged target octets). */
export const keysHex = (w: World, rows: readonly (readonly [string, Target])[]) => {
  const sorted = [...rows].sort((x, y) => Buffer.compare(unhex(clean(inKey(w, x[0], x[1]))), unhex(clean(inKey(w, y[0], y[1])))));
  return ar(Q_T, ar(...sorted.map(([role, x]) => ar(tx(role), targetHex(w, x)))));
};

export type Binding = "LR" | "RL" | "L" | "R";
export const bindingOf = (b: Binding): Comp[] => (b === "LR" ? ["L", "R"] : b === "RL" ? ["R", "L"] : b === "L" ? ["L"] : ["R"]);
export const columnsOf = (b: Binding) => bindingOf(b).map((c) => (c === "L" ? 0 : 1));

/** The column metadata of L and R: ASCII sources, boundary 01, no cutoffs, trust (54, 01). */
export const COLUMNS = (["L", "R"] as const).map((name) => ({
  name, source: Buffer.from(name, "ascii"), boundary: Uint8Array.of(1), cutoffs: [], trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(1) },
}));
export function tableOf(stores: Record<Comp, Store>, log: Call[], hold: Partial<Record<Comp, Holdings>> = {}, armed = { on: false }): ContextColumn[] {
  const h = { ...HOLD, ...hold };
  return [declared(keyedColumn("L", h.L, stores.L, log, armed)), declared(keyedColumn("R", h.R, stores.R, log, armed))];
}

export interface InsideRun {
  readonly seeds?: readonly Letter[];
  readonly roles?: readonly string[];
  readonly binding?: Binding;
  readonly world?: World | undefined;
  readonly hold?: Partial<Record<Comp, Holdings>> | undefined;
  readonly vary?: Vary;
  readonly program?: string;
  readonly children?: readonly string[];
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
  readonly decide?: (d: Decision) => boolean;
  readonly restrictions?: readonly Restriction[];
  readonly args?: readonly (readonly [string, string])[];
}
export const insideArgs = (o: InsideRun = {}): [string, string][] =>
  (o.args as [string, string][] | undefined) ?? [["seeds", seedsHex(o.world ?? W, o.seeds ?? ["f"])], ["roles", rolesHex(o.roles ?? ["uses"])]];
export function insideInputs(o: InsideRun = {}): RetainInputs {
  const stores = storesOf({ world: o.world, hold: o.hold, vary: o.vary });
  const args = insideArgs(o);
  return {
    selection: () => selectionOf(o.program ?? INSIDE, o.children ?? []),
    args: () => args.map(([n, h]) => [n, valueOf(h)] as const),
    answers: o.answers ?? ["citing"],
    candidates: o.candidates ?? ["citations"],
    table: (log) => tableOf(stores, log as Call[], o.hold),
    assignments: [["u", columnsOf(o.binding ?? "LR")]],
    ...(o.restrictions === undefined ? {} : { restrictions: o.restrictions }),
    ...(o.decide === undefined ? {} : { decide: o.decide }),
  };
}
export const insideRun = (o: InsideRun = {}): Retained => retain(insideInputs(o));
/** Verify offline: the original routes closed, the recipient's own holdings transported. */
export function verifyInside(claim: Claim, o: InsideRun = {}, recipient?: Recipient): Verified {
  const stores = storesOf({ world: o.world, hold: o.hold, vary: o.vary });
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...insideInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}

// ---------------------------------------------------------------------------------------------
// The hand model of one whole-and-parts discovery (discovery §9, replay §50)

export interface Demand {
  readonly visit: number;
  readonly at: Letter;
  readonly index: "pointers" | "incoming";
  /** Incoming: the target; pointers: null. */
  readonly target: Target | null;
  /** Visit-local target ordinal: 0 the whole Ref, 1 + e the e-th position; null for pointers. */
  readonly targetIndex: number | null;
  readonly role: string | null;
  readonly roleIndex: number | null;
  readonly comp: Comp;
  readonly slot: number;
  readonly rows: readonly Hit[];
}
export interface Exposed {
  readonly position: bigint;
  /** (pointers demand, local row) in slot then row order. */
  readonly copies: readonly (readonly [number, number])[];
}
export interface Citation {
  readonly hit: Hit;
  /** (incoming demand, local row) in demand order. */
  readonly copies: readonly (readonly [number, number])[];
}
/** One table entry: component, index, key (Ref letter for pointers; role and target for incoming). */
export interface TableEntry { readonly comp: Comp; readonly index: "pointers" | "incoming"; readonly key: string; readonly q: string; readonly resp: string }
export interface InsideModel {
  readonly world: World;
  readonly seeds: Letter[];
  readonly roles: string[];
  readonly S: Comp[];
  readonly visits: Letter[];
  readonly exposed: Exposed[][];
  readonly reached: Letter[];
  readonly demands: Demand[];
  readonly citations: Citation[];
  readonly citing: Letter[];
  readonly table: TableEntry[];
  readonly entryOf: number[];
  readonly misses: number[];
  readonly positions: number[];
}
const qOfDemand = (w: World, hold: Record<Comp, Holdings>, d: Demand) =>
  d.index === "pointers" ? qPtr(w, hold[d.comp], d.at) : qIn(w, hold[d.comp], d.role!, d.target!);
const respOfDemand = (w: World, hold: Record<Comp, Holdings>, d: Demand) =>
  d.index === "pointers" ? pointersResp(w, hold[d.comp], d.at) : incomingResp(w, hold[d.comp], d.role!, d.target!);
const keyOfDemand = (w: World, d: Demand) => clean(d.index === "pointers" ? refKey(w.ref[d.at]!) : inKey(w, d.role!, d.target!));
/** 14 §2: name, then index code (incoming 3 < pointers 5), then the encoded key pair: [type, payload]. */
const keyPair = (index: string, key: string) => clean(ar(index === "pointers" ? REF_KEY_T : RT, key));
const entryCmp = (x: TableEntry, y: TableEntry) =>
  textCmp(x.comp, y.comp) || (x.index === y.index ? 0 : x.index === "incoming" ? -1 : 1) ||
  Buffer.compare(unhex(keyPair(x.index, x.key)), unhex(keyPair(y.index, y.key)));

export function insideModel(seedList: readonly Letter[], roleList: readonly string[], binding: Binding = "LR",
  o: { world?: World; hold?: Partial<Record<Comp, Holdings>> } = {}): InsideModel {
  const w = o.world ?? W;
  const hold = { ...HOLD, ...o.hold } as Record<Comp, Holdings>;
  const seeds = typedSeeds(w, seedList);
  const roles = typedRoles(roleList);
  const S = bindingOf(binding);
  const queue: Letter[] = roles.length === 0 ? [] : [...seeds];
  const demands: Demand[] = [];
  const exposedAll: Exposed[][] = [];
  for (let v = 0; v < queue.length; v += 1) {
    const t = queue[v]!;
    // Batch 1: pointers at t in slot order.
    const first = demands.length;
    S.forEach((comp, slot) => demands.push({
      visit: v, at: t, index: "pointers", target: null, targetIndex: null, role: null, roleIndex: null, comp, slot, rows: pointersOf(w, hold[comp], t),
    }));
    // The distinct positions, increasing, with every (demand, row) in slot then row order.
    const byPos = new Map<number, [number, number][]>();
    for (let d = first; d < demands.length; d += 1) {
      demands[d]!.rows.forEach((p, r) => {
        const at = Number(p.position);
        if (!byPos.has(at)) byPos.set(at, []);
        byPos.get(at)!.push([d, r]);
      });
    }
    const exposed = [...byPos.keys()].sort((x, y) => x - y).map((p) => ({ position: BigInt(p), copies: byPos.get(p)! }));
    exposedAll.push(exposed);
    // Batch 2: incoming at Ref(t), then each position; roles in Text order, components in slot order.
    const targets: Target[] = [{ t, at: null }, ...exposed.map((e) => ({ t, at: e.position }))];
    const second = demands.length;
    targets.forEach((x, ti) => roles.forEach((role, roleIndex) => S.forEach((comp, slot) => demands.push({
      visit: v, at: t, index: "incoming", target: x, targetIndex: ti, role, roleIndex, comp, slot, rows: incomingOf(w, hold[comp], role, x),
    }))));
    for (let d = second; d < demands.length; d += 1) for (const h of demands[d]!.rows) if (!queue.includes(h.ref)) queue.push(h.ref);
  }
  const visits = queue.slice(0, roles.length === 0 ? 0 : queue.length);
  const reached = [...new Set<Letter>([...seeds, ...queue])].sort(refCmpOf(w));
  const citations: Citation[] = [];
  demands.forEach((dm, d) => {
    if (dm.index !== "incoming") return;
    dm.rows.forEach((h, r) => {
      const prior = citations.find((c) => pointerCmp(w, c.hit, h) === 0);
      if (prior !== undefined) (prior.copies as [number, number][]).push([d, r]);
      else citations.push({ hit: h, copies: [[d, r]] });
    });
  });
  citations.sort((x, y) => pointerCmp(w, x.hit, y.hit));
  const citing = typedSeeds(w, citations.map((c) => c.hit.ref));
  const table: TableEntry[] = [];
  const keyOf = (d: Demand) => `${d.comp}|${d.index}|${keyOfDemand(w, d)}`;
  const seen = new Map<string, TableEntry>();
  for (const dm of demands) {
    const k = keyOf(dm);
    if (seen.has(k)) continue;
    const e = { comp: dm.comp, index: dm.index, key: keyOfDemand(w, dm), q: qOfDemand(w, hold, dm), resp: respOfDemand(w, hold, dm) };
    seen.set(k, e);
    table.push(e);
  }
  table.sort(entryCmp);
  const entryOf = demands.map((dm) => table.indexOf(seen.get(keyOf(dm))!));
  const misses = demands.flatMap((dm, d) => (dm.rows.length === 0 ? [d] : []));
  // §50's four parts.
  const positions = [reached.length, ...visits.map((v) => reached.indexOf(v))];
  for (const ex of exposedAll) {
    positions.push(ex.length);
    for (const e of ex) {
      positions.push(Number(e.position), e.copies.length);
      for (const [d, r] of e.copies) positions.push(d, r);
    }
  }
  positions.push(demands.length, citations.length, ...entryOf);
  for (const c of citations) {
    positions.push(citing.indexOf(c.hit.ref), c.copies.length);
    for (const [d, r] of c.copies) positions.push(d, r);
  }
  return { world: w, seeds, roles, S, visits, exposed: exposedAll, reached, demands, citations, citing, table, entryOf, misses, positions };
}
export const streamHex = (s: readonly number[]) => s.map((n) => {
  assert.ok(Number.isInteger(n) && n >= 0 && n < 256, "one octet per number");
  return n.toString(16).padStart(2, "0");
}).join("");

// ---------------------------------------------------------------------------------------------
// Items by hand

export const citingPayload = (m: InsideModel) => ar(...m.citing.map((l) => ar(bs(m.world.ref[l]!))));
export const citationsPayload = (m: InsideModel) => ar(...m.citations.map((c) => pointerHex(m.world, c.hit)));
export const answerHex = (m: InsideModel) => clean(answerItem([["citing", I_T, citingPayload(m)]]));
export const candidatesHex = (m: InsideModel) =>
  clean(candidatesItem([["citing", I_T, citingPayload(m)]], [["citations", P_T, citationsPayload(m)]]));
export const invocationHex = (o: InsideRun = {}) => clean(handRoot({
  program: o.program ?? INSIDE, args: insideArgs(o).map(([, h]) => valueOf(h)), outputs: [0], candidates: [1], at: null, columns: COLUMNS,
  slots: [columnsOf(o.binding ?? "LR")],
}));
const evidenceOf = (q: string, resp: string) => {
  const ev = stipulated(q, resp);
  return { o: ev.o, z: ev.z, po: author(ev.o), pz: author(ev.z) };
};
export function insideUses(m: InsideModel): Use[] {
  return m.table.map((e) => coveredUse(e.comp, e.q, evidenceOf(e.q, e.resp)));
}
export const evaluationHex = (invocation: string, m: InsideModel, revisions: readonly (readonly [string, string])[] = m.S.map((c) => [c, "01"] as const)) =>
  clean(evaluationOf(expectedSpec({ invocation: sha(invocation), revisions, uses: insideUses(m) })));
const embedded = (standalone: string) => "82" + clean(standalone).slice(clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1")).length);
/** The Basis by the 14 §§1–2 encoder: both arguments, slot u, one strict entry per table position. */
export function basisHexOf(m: InsideModel, o: InsideRun = {}): string {
  return basisFrom(m.table, citingPayload(m), citationsPayload(m), m.S, o);
}
/**
 * A Basis from explicit (claimed) entries, sorted here into 14 §2 order, and explicit output
 * payloads: the tool for edited Bases. Nothing is checked against a store or a body.
 */
export function basisFrom(table: readonly Omit<TableEntry, "q">[], citing: string, citations: string, S: readonly Comp[] = ["L", "R"], o: InsideRun = {}): string {
  const sorted = [...table].sort((x, y) => entryCmp(x as TableEntry, y as TableEntry));
  const requests: Entry[] = sorted.map((e) => ({
    name: e.comp, index: e.index, key: keyPair(e.index, e.key), issuers: [[K, true]], qualification: "01", response: embedded(e.resp),
  }));
  const args = insideArgs(o).map(([, h], i) => [i, clean(h)] as const);
  const rec2 = (fields: readonly (readonly [string, string, string])[]) => ar(rec(...fields.map(([n, t]) => [n, t] as [string, string])), ar(...fields.map(([, , p]) => p)));
  return clean(basisHex({
    pin: sha(o.program ?? INSIDE), publications: [], at: null, args,
    slots: [S.map((c) => [c, hex(Buffer.from(c, "ascii")), "01", []] as const)], restrictions: [], requests,
    outputs: rec2([["citing", I_T, citing]]), candidates: rec2([["citations", P_T, citations]]),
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
export { transport, keyPair, entryCmp, embedded };
