// Hand fixtures for slice 3.65 (docs/alg2/3-65-census.md): Census of vectors/alg2/replay.md §54 on the
// five bodies of discovery §9, with an independent hand model of every report, strict demand, table
// entry, use, Header copy, catalog row and Positions stream. Every program item is assembled by the
// hand encoders of ./hand.ts and ./policy-fixture.ts from the notation that §54 prints. The model reads
// only fixture data (the bodies, the holdings and the stated unavailable reports) and never calls
// witness code.
//
// Derivations recorded for the isolated Rust export (the model below computes each from the data):
//
// - Bodies of discovery §9 (see ./inside-fixture.ts): f, a, g, h, j, each authored by K with no
//   times. Ref order: g < a < f < j < h (the model sorts the SHA-256 Refs and the test asserts it).
// - Holdings by revision hex: 04 L {f,a,h}, R {g,j}; 08 adds a to R; 09 empties R; 0a empties both;
//   0b keeps 04's holdings with R unavailable for all. Every all question at each store is otherwise
//   complete with qualification 01, K's receipt and J's observation (rows-fixture stipulated).
// - The all question: key type {} (82 0e 80), key payload 80, so the key pair is 82 820e80 80
//   (five octets). Each Header row is (key {}, Header(ref, body)), and a store's rows are in Header
//   order, which is Ref order here because author, times, generation and profile agree.
// - Census: ask Set({}); slot u batch; check = probe(u, all, ask); fetch = read(u, all, ask);
//   refs = project(fetch.rows, {ref: row.value.ref}); outputs catalog (Set({ref Ref}), refs.rows),
//   reports (the 04 §4 report Set at key {}, check.rows), headers (the keyed Header Set,
//   fetch.rows). 405 octets, pin 665138f7….
// - Demands for one key and slot S: one per component in slot order. With ask empty no demand.
//   Reports order (3.22): component Text, complete before unavailable, then key.
// - Table (14 §2): by component name, then index, then key pair; uses in execution order: the
//   probe's demands, then the read's. An entry is strict when any use is strict.
// - headers is the union of the strict responses; equal Headers merge and keep each contributor
//   (demand, row) in demand order. catalog rows are in Ref order and each has one producer in
//   headers: the Header with that Ref.
// - Positions (§54): report count, each report's probe demand in result order; the table position
//   of every use in execution order; the catalog count and for each catalog row its producer
//   position in headers, the number of copies and each copy's (strict demand, row).
// - Work at the original singleton on L,R: operand rows 1 (check) + 1 (fetch) + 5 (refs) = 7;
//   occurrences 4 per catalog row (record, field, field, row) = 20; slot positions 2 + 2 = 4; uses
//   2 + 2 = 4; q 4 × 48 = 192 octets; key pairs 4 × 5 = 20 octets. The report Set has 17 nodes:
//   six type nodes (Set, record, component Text, disposition Text, key {} and qualification Text)
//   and the Set payload, then five per report (the record and its four fields, the key an empty
//   record): 7 + 2 × 5 = 17.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ALL_KEY, ALL_KEY_T, ar, author, bs, clean, HEADER_T, header, hex, J, K, qHex, rec, response, row, sha, tx, unhex } from "./hand.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { evaluationHex, type Request as EvalRequest } from "./replay-fixture.ts";
import { answerItem, candidatesItem } from "./result-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { column as keyedColumn, offer, stipulated, type Call, type Holdings, type Store, type Vary } from "./rows-fixture.ts";
import { basisHex, EMPTY_RECORD, type Entry } from "./basis-fixture.ts";
import { rootHex, valuePairHex, type Component } from "./invocation-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import type { ContextColumn, Decision, Restriction } from "../src/program.ts";
import { pointersOf, pointerHex, W, type Letter, type World } from "./inside-fixture.ts";
import { REF_KEY_T, refKey, POINTER_T } from "./hand.ts";

export { ar, bs, clean, hex, sha, tx, unhex };

// ---------------------------------------------------------------------------------------------
// Types and the program

/** Set({}): the ask parameter and the key relation of every all question. */
export const ASK_T = ar("0d", rec());
/** Set({ref Ref}): the catalog. */
export const CAT_T = ar("0d", rec(["ref", "06"]));
/** The keyed Header Set: Set({key {}, value Header}). */
export const H_T = ar("0d", rec(["key", ALL_KEY_T], ["value", HEADER_T]));
/** The 04 §4 report Set at key type {}. */
export const RPT_T = ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", ALL_KEY_T], ["qualification", "02"]));

export const CENSUS_PARAMS = [decl.param("ask", "relation", ASK_T)];
export const C_CHECK = decl.ins("check", ar(tx("probe"), tx("u"), tx("all"), opd("ask")));
export const C_FETCH = decl.ins("fetch", ar(tx("read"), tx("u"), tx("all"), opd("ask")));
export const C_REFS = decl.ins("refs", ar(tx("project"), opd("fetch", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")])));
export const CENSUS_OUTPUTS = [decl.out("catalog", CAT_T, opd("refs", "rows")), decl.out("reports", RPT_T, opd("check", "rows")), decl.out("headers", H_T, opd("fetch", "rows"))];
export const census = (o: { slot?: string; instructions?: readonly string[] } = {}) => clean(program({
  params: CENSUS_PARAMS, slots: [decl.slot("u", o.slot ?? "batch")], instructions: o.instructions ?? [C_CHECK, C_FETCH, C_REFS], outputs: CENSUS_OUTPUTS,
}));
export const CENSUS = census();
export const CENSUS_PIN = [405, "665138f7647d731e9b2fe80fea1e44ca59379012f13f5449b54df3b341eb4023"] as const;
export const CENSUS_FILE = readFileSync(new URL("../../vectors/alg2/census.cbor", import.meta.url)).toString("hex");

// ---------------------------------------------------------------------------------------------
// Stores

export type Comp = "L" | "R";
export const LETTERS: readonly Letter[] = ["f", "a", "g", "h", "j"];
/** Refs in typed (octet) order. */
export const refOrder = (w: World = W): Letter[] => [...LETTERS].sort((x, y) => Buffer.compare(unhex(w.ref[x]!), unhex(w.ref[y]!)));

/** The holdings of §54 at a revision hex. */
export function holdAt(rev: string): Record<Comp, Holdings> {
  const L: Letter[] = rev === "0a" ? [] : ["f", "a", "h"];
  const R: Letter[] = rev === "08" ? ["g", "j", "a"] : rev === "09" || rev === "0a" ? [] : ["g", "j"];
  return {
    L: { source: "4c", rev, boundary: "01", holds: L, signs: {} },
    R: { source: "52", rev, boundary: "01", holds: R, signs: {} },
  };
}
export const ALL_KEY_PAIR = clean(ar(ALL_KEY_T, ALL_KEY));
export const qAll = (h: Holdings) => clean(qHex(h.source, h.rev, h.boundary, null, "all", ALL_KEY_T, ALL_KEY, []));
export const qPtr = (h: Holdings, t: Letter, w: World = W) => clean(qHex(h.source, h.rev, h.boundary, null, "pointers", REF_KEY_T, refKey(w.ref[t]!), []));
/** The held letters in Ref order. */
export const heldInOrder = (h: Holdings, w: World = W): Letter[] => refOrder(w).filter((t) => h.holds.includes(t));
export const headerHex = (t: Letter, w: World = W) => clean(header(w.ref[t]!, w.spec[t]!));
export const allResp = (h: Holdings, w: World = W) => clean(response(ALL_KEY_T, HEADER_T, heldInOrder(h, w).map((t) => row(ALL_KEY, headerHex(t, w)))));
export const allBodies = (h: Holdings, w: World = W) => heldInOrder(h, w).map((t) => w.body[t]!);
export const pointersResp = (h: Holdings, t: Letter, w: World = W) =>
  clean(response(REF_KEY_T, POINTER_T, pointersOf(w, h, t).map((p) => row(refKey(w.ref[t]!), pointerHex(w, p)))));
const ptrBodies = (h: Holdings, t: Letter, w: World) => (pointersOf(w, h, t).length === 0 ? [] : [w.body[t]!]);

/** Unavailable reports: [component, "all" or a pointers key]. */
export type Unavailable = readonly (readonly [Comp, "all" | Letter])[];
export const isUnavailable = (u: Unavailable, c: Comp, x: "all" | Letter) => u.some(([p, q]) => p === c && q === x);
/** §54 at 04 keeps §52's unavailable pointers(f) at R; 0b also reports unavailable for all at R; 08, 09 and 0a report everything complete. */
export const unavailableAt = (rev: string): Unavailable => (rev === "04" ? [["R", "f"]] : rev === "0b" ? [["R", "all"], ["R", "f"]] : []);

/** One store: K's receipt and J's observation for its all question and for pointers at each letter. */
export function storeAt(h: Holdings, comp: Comp, unav: Unavailable, w: World = W): Store {
  const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
  const q = qAll(h);
  if (isUnavailable(unav, comp, "all")) offer(s, q, stipulated(q, null), null, []);
  else offer(s, q, stipulated(q, allResp(h, w)), allResp(h, w), allBodies(h, w));
  for (const t of LETTERS) {
    const p = qPtr(h, t, w);
    const resp = pointersResp(h, t, w);
    if (isUnavailable(unav, comp, t)) offer(s, p, stipulated(p, null), null, []);
    else offer(s, p, stipulated(p, resp), resp, ptrBodies(h, t, w));
  }
  return s;
}
export interface Stores { readonly L: Store; readonly R: Store }
export function storesAt(rev: string, unav: Unavailable, vary?: Vary, w: World = W): Stores {
  const h = holdAt(rev);
  const s: Record<string, Store> = { L: storeAt(h.L, "L", unav, w), R: storeAt(h.R, "R", unav, w) };
  vary?.(s);
  return s as unknown as Stores;
}

// ---------------------------------------------------------------------------------------------
// Runs

export type Binding = "LR" | "RL" | "L" | "R";
export const bindingOf = (b: Binding): Comp[] => (b === "LR" ? ["L", "R"] : b === "RL" ? ["R", "L"] : b === "L" ? ["L"] : ["R"]);
export const columnsOf = (b: Binding) => bindingOf(b).map((c) => (c === "L" ? 0 : 1));
export const columnMeta = (rev: string) => (["L", "R"] as const).map((name) => ({
  name, source: Buffer.from(name, "ascii"), boundary: Uint8Array.of(1), cutoffs: [], trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(1) },
  revision: unhex(rev),
}));
export function tableOf(stores: Stores, log: Call[], rev = "04"): ContextColumn[] {
  const h = holdAt(rev);
  const armed = { on: false };
  return [declared(keyedColumn("L", h.L, stores.L, log, armed)), declared(keyedColumn("R", h.R, stores.R, log, armed))];
}
/** The ask argument: the empty Set({}) or the singleton empty record. */
export const askHex = (singleton: boolean) => clean(ar(ASK_T, singleton ? ar(ar()) : ar()));

export interface CensusRun {
  readonly rev?: string;
  readonly unavailable?: Unavailable;
  readonly binding?: Binding;
  /** The singleton empty record (default) or the empty relation. */
  readonly singleton?: boolean;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
  readonly batch?: boolean;
  readonly vary?: Vary;
  readonly program?: string;
  readonly children?: readonly string[];
  readonly restrictions?: readonly Restriction[];
  readonly decide?: (d: Decision) => boolean;
}
export const revOf = (o: CensusRun) => o.rev ?? "04";
export const unavOf = (o: CensusRun) => o.unavailable ?? unavailableAt(revOf(o));
export const singletonOf = (o: CensusRun) => o.singleton ?? true;
export function censusInputs(o: CensusRun = {}): RetainInputs {
  const stores = storesAt(revOf(o), unavOf(o), o.vary);
  const ask = askHex(singletonOf(o));
  return {
    selection: () => selectionOf(o.program ?? CENSUS, o.children ?? []),
    args: () => [["ask", valueOf(ask)]] as const,
    answers: o.answers ?? ["catalog", "reports"],
    candidates: o.candidates ?? ["headers"],
    batch: o.batch ?? true,
    table: (log) => tableOf(stores, log as Call[], revOf(o)),
    assignments: [["u", columnsOf(o.binding ?? "LR")]],
    ...(o.restrictions === undefined ? {} : { restrictions: o.restrictions }),
    ...(o.decide === undefined ? {} : { decide: o.decide }),
  };
}
export const censusRun = (o: CensusRun = {}): Retained => retain(censusInputs(o));
/** Verify offline: the original routes closed, the recipient's own holdings transported. */
export function verifyCensus(claim: Claim, o: CensusRun = {}, recipient?: Recipient): Verified {
  const stores = storesAt(revOf(o), unavOf(o), o.vary);
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...censusInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}

// ---------------------------------------------------------------------------------------------
// The hand model of Census (replay §54)

/** `qualification` is the reported Text, none-observed unless a §58 fixture states another. */
export interface Report { readonly comp: Comp; readonly unavailable: boolean; readonly demand: number; readonly qualification?: string }
/** One strict demand: its component and its rows (letters in Ref order). */
export interface Strict { readonly comp: Comp; readonly rows: readonly Letter[] }
/** One Header of the union: its letter and every (strict demand, row) copy in demand order. */
export interface HeaderRow { readonly t: Letter; readonly copies: readonly (readonly [number, number])[] }
/** One stated receipt: its qualification octet and the identifier of J's observation. Unstated entries use 01 and 01. */
export interface Statement { readonly qual: string; readonly token: string }
export interface TableEntry {
  readonly comp: Comp; readonly index: "all" | "pointers"; readonly key: Letter | null; readonly q: string; readonly resp: string;
  readonly unavailable: boolean; readonly strict: boolean; readonly statement?: Statement;
}
export interface CensusModel {
  readonly rev: string;
  readonly S: Comp[];
  readonly keys: number;
  readonly probes: { readonly comp: Comp; readonly unavailable: boolean }[];
  readonly reports: Report[];
  readonly stricts: Strict[];
  readonly headers: HeaderRow[];
  /** The catalog in Ref order: each row's letter and producer position in headers. */
  readonly catalog: { readonly t: Letter; readonly producer: number }[];
  readonly table: TableEntry[];
  readonly uses: number[];
  readonly positions: number[];
}
export const textCmp = (x: string, y: string) => Buffer.compare(Buffer.from(x, "utf8"), Buffer.from(y, "utf8"));

/** The model. `probeOnly` drops the read (only reports selected); `readFirst` swaps check and fetch. */
export function censusModel(o: CensusRun & { probeOnly?: boolean; readFirst?: boolean } = {}, w: World = W): CensusModel {
  const rev = revOf(o);
  const unav = unavOf(o);
  const hold = holdAt(rev);
  const S = bindingOf(o.binding ?? "LR");
  const keys = singletonOf(o) ? 1 : 0;
  const probes = Array.from({ length: keys }, () => S.map((comp) => ({ comp, unavailable: isUnavailable(unav, comp, "all") }))).flat();
  const reports: Report[] = [];
  for (const comp of [...S].sort(textCmp)) {
    for (const u of [false, true]) probes.forEach((p, d) => { if (p.comp === comp && p.unavailable === u) reports.push({ comp, unavailable: u, demand: d }); });
  }
  const stricts: Strict[] = o.probeOnly ? [] : Array.from({ length: keys }, () => S.map((comp) => ({ comp, rows: heldInOrder(hold[comp], w) }))).flat();
  const byRef = new Map<Letter, [number, number][]>();
  stricts.forEach((s, d) => s.rows.forEach((t, r) => {
    const l = byRef.get(t) ?? [];
    l.push([d, r]);
    byRef.set(t, l);
  }));
  // Header order equals Ref order: every other field agrees (asserted by the tests on the bodies).
  const headers: HeaderRow[] = refOrder(w).filter((t) => byRef.has(t)).map((t) => ({ t, copies: byRef.get(t)! }));
  const catalog = headers.map((h, i) => ({ t: h.t, producer: i }));
  const entries = new Map<Comp, TableEntry>();
  const add = (comp: Comp, strict: boolean) => {
    const prior = entries.get(comp);
    if (prior !== undefined) {
      if (strict && !prior.strict) entries.set(comp, { ...prior, strict });
      return;
    }
    entries.set(comp, { comp, index: "all", key: null, q: qAll(hold[comp]), resp: allResp(hold[comp], w), unavailable: isUnavailable(unav, comp, "all"), strict });
  };
  const order = o.readFirst ? (["read", "probe"] as const) : (["probe", "read"] as const);
  for (const kind of order) {
    if (kind === "probe") for (const p of probes) add(p.comp, false);
    else for (const s of stricts) add(s.comp, true);
  }
  const table = [...entries.values()].sort((x, y) => textCmp(x.comp, y.comp));
  const number = (comp: Comp) => table.findIndex((e) => e.comp === comp);
  const uses = order.flatMap((kind) => (kind === "probe" ? probes.map((p) => number(p.comp)) : stricts.map((s) => number(s.comp))));
  const positions = [reports.length, ...reports.map((r) => r.demand), ...uses, catalog.length];
  for (const c of catalog) {
    const h = headers[c.producer]!;
    positions.push(c.producer, h.copies.length, ...h.copies.flat());
  }
  return { rev, S, keys, probes, reports, stricts, headers, catalog, table, uses, positions };
}

export const streamHex = (s: readonly number[]) => s.map((n) => {
  assert.ok(Number.isInteger(n) && n >= 0 && n < 256, "one octet per number");
  return n.toString(16).padStart(2, "0");
}).join(" ");

// ---------------------------------------------------------------------------------------------
// Items by hand

const QUALIFICATION = "none-observed";
export const reportsPayload = (m: CensusModel) =>
  ar(...m.reports.map((r) => ar(tx(r.comp), tx(r.unavailable ? "unavailable" : "complete"), ALL_KEY, tx(r.qualification ?? QUALIFICATION))));
export const catalogPayload = (m: CensusModel, w: World = W) => ar(...m.catalog.map((c) => ar(bs(w.ref[c.t]!))));
export const headersPayload = (m: CensusModel, w: World = W) => ar(...m.headers.map((h) => ar(ALL_KEY, headerHex(h.t, w))));
export const CENSUS_LABELS = ["catalog", "reports", "headers"] as const;
export type CensusLabel = (typeof CENSUS_LABELS)[number];
export const censusField = (m: CensusModel, label: string, w: World = W): readonly [string, string, string] =>
  label === "catalog" ? ["catalog", CAT_T, catalogPayload(m, w)] : label === "reports" ? ["reports", RPT_T, reportsPayload(m)] : ["headers", H_T, headersPayload(m, w)];
export const answerHex = (m: CensusModel, o: CensusRun = {}) => clean(answerItem((o.answers ?? ["catalog", "reports"]).map((l) => censusField(m, l))));
export const candidatesHex = (m: CensusModel, o: CensusRun = {}) =>
  clean(candidatesItem((o.answers ?? ["catalog", "reports"]).map((l) => censusField(m, l)), (o.candidates ?? ["headers"]).map((l) => censusField(m, l))));
const comp = (c: ReturnType<typeof columnMeta>[number]): Component =>
  [c.name, hex(c.source), hex(c.boundary), [], [hex(c.trust.authority), hex(c.trust.choice)]];
const ordinals = (labels: readonly string[], all: readonly string[]) => labels.map((l) => all.indexOf(l)).sort((x, y) => x - y);
/** The 13 §1 root of one Census run at a level, batch true unless stated. */
export function invocationHex(o: CensusRun = {}, level: "answer" | "candidates" | "basis" | "replay" = o.level ?? "replay"): string {
  const meta = columnMeta(revOf(o));
  return clean(rootHex({
    pin: sha(o.program ?? CENSUS), publications: [], args: [valuePairHex(valueOf(askHex(singletonOf(o))))],
    outputs: ordinals(o.answers ?? ["catalog", "reports"], CENSUS_LABELS), candidates: ordinals(o.candidates ?? ["headers"], CENSUS_LABELS), level,
    at: null, batch: o.batch ?? true, slots: [columnsOf(o.binding ?? "LR").map((j) => comp(meta[j]!))], restrictions: [],
  }));
}
export interface EntryEvidence { readonly o: Uint8Array; readonly z: Uint8Array; readonly po: Uint8Array; readonly pz: Uint8Array }
export const evidenceOf = (e: TableEntry): EntryEvidence => {
  const ev = stipulated(e.q, e.unavailable ? null : e.resp, e.statement?.token, e.statement?.qual);
  return { o: ev.o, z: ev.z, po: author(ev.o), pz: author(ev.z) };
};
export const keyPairOf = (e: { readonly index: "all" | "pointers"; readonly key: Letter | null }, w: World = W) =>
  e.index === "all" ? ALL_KEY_PAIR : clean(ar(REF_KEY_T, refKey(w.ref[e.key!]!)));
/** The evaluation of 15 §§1–2 by hand: each table entry once with its strict flag, every accepted proof in octet order. */
export function evaluationOf(invocation: string, rev: string, S: readonly Comp[], table: readonly TableEntry[], w: World = W): string {
  const comps = [...new Set(S)].sort(textCmp);
  const requests: EvalRequest[] = table.map((e) => {
    const ev = evidenceOf(e);
    return { name: e.comp, index: e.index, key: keyPairOf(e, w), strict: e.strict ? "f5" : "f4", authorities: [[K, J, sha(ev.o)]] };
  });
  const proofs = [...new Set(table.flatMap((e) => {
    const ev = evidenceOf(e);
    return [hex(ev.po), hex(ev.pz)];
  }))].sort((x, y) => Buffer.compare(unhex(x), unhex(y)));
  return clean(evaluationHex({ invocation: sha(invocation), revisions: comps.map((c) => [c, rev] as const), context: EMPTY_RECORD, requests, authentications: proofs }));
}
const embedded = (standalone: string) => "82" + clean(standalone).slice(clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1")).length);
/** One Basis response item: the embedded pair for a strict entry, the digest Bstr or null for a probe-only one. */
export const responseItem = (e: TableEntry) => (e.strict ? embedded(e.resp) : e.unavailable ? "f6" : "5820" + sha(e.resp));
export const rec2 = (fields: readonly (readonly [string, string, string])[]) => {
  const s = [...fields].sort((x, y) => textCmp(x[0], y[0]));
  return ar(rec(...s.map(([n, t]) => [n, t] as [string, string])), ar(...s.map(([, , p]) => p)));
};
export const basisEntries = (table: readonly TableEntry[], items: readonly string[] = table.map(responseItem), w: World = W): Entry[] =>
  table.map((e, i) => ({ name: e.comp, index: e.index, key: keyPairOf(e, w), issuers: [[K, true]], qualification: e.statement?.qual ?? "01", response: items[i]! }));
/** The Basis by the 14 §§1–2 encoder: ask, slot u, one entry per table position in the form of its uses. */
export function basisOf(m: CensusModel, o: CensusRun = {}, table: readonly TableEntry[] = m.table, items?: readonly string[]): string {
  const meta = columnMeta(revOf(o));
  return clean(basisHex({
    pin: sha(o.program ?? CENSUS), publications: [], at: null, args: [[0, askHex(singletonOf(o))]],
    slots: [columnsOf(o.binding ?? "LR").map((j) => [meta[j]!.name, hex(meta[j]!.source), "01", []] as const)], restrictions: [],
    requests: basisEntries(table, items),
    outputs: rec2((o.answers ?? ["catalog", "reports"]).map((l) => censusField(m, l))), candidates: rec2((o.candidates ?? ["headers"]).map((l) => censusField(m, l))),
  }));
}
export const replayHex = (evaluation: string, basis: string) =>
  clean(ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(evaluation)), bs(sha(basis))));
export const sized = (h: string) => [unhex(h).length, sha(h)] as const;
/** Concatenate without framing: [distinct, octets, SHA-256]. */
export function column(items: readonly string[]): readonly [number, number, string] {
  const all = items.map(clean).join("");
  return [new Set(items.map(clean)).size, unhex(all).length, sha(all)];
}
