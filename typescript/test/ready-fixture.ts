// Hand fixtures for slice 3.64 (docs/alg2/3-64-ready.md): Ready of vectors/alg2/replay.md §52 and Split
// of §53 on the five bodies and two stores of discovery §9, with an independent hand model of every
// report, exclusion, strict demand, table entry, use, found row, contributor and Positions stream.
// Every program item is assembled by the hand encoders of ./hand.ts, ./policy-fixture.ts and
// ./calls-fixture.ts from the notation that §§52–53 print. The model reads only fixture data (the
// bodies, the holdings and the stated unavailable reports) and never calls witness code.
//
// Derivations recorded for the isolated Rust export (the model below computes each from the data):
//
// - Bodies of discovery §9 (see ./inside-fixture.ts): f (finding, Text "result"); a (uses, Ref(f),
//   context "c"), (inference, Text "narrow"). L holds f,a,h; R holds g,j. Sources ASCII L and R,
//   boundary 01, revision 04 in the original case (§52).
// - Ref order: a = 12de… < f = 2106…, so wanted {a, f} has key 0 = a, key 1 = f.
// - Ready: wanted I = Set({ref Ref}); slot u; check = probe(u, pointers, wanted); bad = where(check.rows,
//   disposition = "unavailable"); ok = match(wanted, bad.rows, row, row.key, absent); fetch =
//   read(u, pointers, ok.rows); outputs found (P = keyed pointers response), reports (D = report Set),
//   eligible (I). 478 octets, pin f7637cf7….
// - Probe demands (key order, then slot order): L,R at a,f gives d0 = L·a, d1 = R·a, d2 = L·f, d3 = R·f.
//   Reports order: component Text order, complete before unavailable, then key order (3.22): L·a, L·f,
//   R·a, then R·f (unavailable at revision 04). Result positions lead to demands 0,2,1,3.
// - bad = {R·f}; ok = {a}; fetch demands d0 = L·a, d1 = R·a. L·a has a's two pointers, R·a is a
//   complete miss. found = (a, inference at position 1, None) then (a, uses at 0, "c"): Pointer order
//   puts the None context first; both from L's local rows 0 then 1 of strict demand 0.
// - Table (14 §2): name, index, encoded key pair: L·a 0, L·f 1, R·a 2, R·f 3. Uses in execution order:
//   probes 0,2,1,3, then strict 0,2. Entries 0 and 2 are strict (rows retained), 1 a digest, 3 null.
// - Positions stream: 04 00 02 01 03 02 00 02 01 03 00 02 02 00 00 00 01.
// - Work at §52's original selection: operand rows 2 (check keys) + 4 (bad) + 2 + 1 (ok's two operands)
//   + 1 (fetch keys) = 10; four slot positions (two steps of width 2); uses 4 + 2 = 6; q octets
//   6 × 93 = 558; calculation key octets 6 × 45 = 270. Report Set nodes 8 + 4 × 6 = 32.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, author, bs, clean, hex, qHex, rec, sha, tx, unhex, POINTER_T, REF_KEY_T, refKey, response, row } from "./hand.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { handRoot, retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { evaluationHex, type Request as EvalRequest } from "./replay-fixture.ts";
import { answerItem, candidatesItem } from "./result-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { column as keyedColumn, offer, stipulated, type Call, type Holdings, type Store, type Vary } from "./rows-fixture.ts";
import { basisHex, type Entry } from "./basis-fixture.ts";
import { rootHex, valuePairHex, type Component } from "./invocation-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import type { ContextColumn, Decision, Restriction } from "../src/program.ts";
import { pointerCmp, pointersOf, pointerHex, W, type Hit, type Letter, type World } from "./inside-fixture.ts";
import { EMPTY_RECORD } from "./basis-fixture.ts";

export { ar, bs, clean, hex, sha, tx, unhex };

// ---------------------------------------------------------------------------------------------
// Types and programs

export const I_T = ar("0d", rec(["ref", "06"]));
/** The keyed pointers response: Set({key {ref Ref}, value Pointer}). */
export const P_T = ar("0d", rec(["key", REF_KEY_T], ["value", POINTER_T]));
/** The 04 §4 report Set at the key type {ref Ref}. */
export const D_T = ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", REF_KEY_T], ["qualification", "02"]));

export const READY_PARAMS = [decl.param("wanted", "relation", I_T)];
export const CHECK = decl.ins("check", ar(tx("probe"), tx("u"), tx("pointers"), opd("wanted")));
export const BAD = decl.ins("bad", ar(tx("where"), opd("check", "rows"), X.bin("eq", X.field(X.row, "disposition"), X.literal("02", tx("unavailable")))));
export const OK = decl.ins("ok", ar(tx("match"), opd("wanted"), opd("bad", "rows"), X.row, X.field(X.row, "key"), tx("absent")));
export const FETCH = decl.ins("fetch", ar(tx("read"), tx("u"), tx("pointers"), opd("ok", "rows")));
export const READY_OUTPUTS = [decl.out("found", P_T, opd("fetch", "rows")), decl.out("reports", D_T, opd("check", "rows")), decl.out("eligible", I_T, opd("ok", "rows"))];
export const ready = (o: { instructions?: readonly string[]; outputs?: readonly string[]; params?: readonly string[] } = {}) => clean(program({
  params: o.params ?? READY_PARAMS, slots: [decl.slot("u")], instructions: o.instructions ?? [CHECK, BAD, OK, FETCH], outputs: o.outputs ?? READY_OUTPUTS,
}));
export const READY = ready();
export const READY_PIN = [478, "f7637cf777291e091094ca46cc72c2e5df08294ac762fbce6433f79eed49c0e2"] as const;
export const READY_FILE = readFileSync(new URL("../../vectors/alg2/ready.cbor", import.meta.url)).toString("hex");
export const READY_IFACE = iface(READY_PARAMS, [decl.slot("u")], [port("found", P_T), port("reports", D_T), port("eligible", I_T)]);

/** Split (§53): Ready's parameter and slot, ready imported by pin with its full interface, calls both and left, six labels. */
export const SPLIT_CALL = call("ready", [arg("wanted", "relation", opd("wanted"))], [src("u", "u")], ["found", "reports", "eligible"]);
export const SPLIT_OUTPUTS = [
  decl.out("wide", P_T, opd("both", "found")), decl.out("local", P_T, opd("left", "found")),
  decl.out("wideReports", D_T, opd("both", "reports")), decl.out("localReports", D_T, opd("left", "reports")),
  decl.out("wideKeys", I_T, opd("both", "eligible")), decl.out("localKeys", I_T, opd("left", "eligible")),
];
export const split = () => clean(program({
  params: READY_PARAMS, slots: [decl.slot("u")], imports: [imp("ready", sha(READY), READY_IFACE)],
  instructions: [decl.ins("both", SPLIT_CALL), decl.ins("left", SPLIT_CALL)], outputs: SPLIT_OUTPUTS,
}));
export const SPLIT = split();
export const SPLIT_PIN = [914, "0a1a2bff452c48c6fa63fa939ad101ed734f9d7a36302e00c7b1e1dd871a378a"] as const;
export const SPLIT_FILE = readFileSync(new URL("../../vectors/alg2/split.cbor", import.meta.url)).toString("hex");
/** §53's restriction: u at path [1] (the left call) keeps parent component 0 only. */
export const LEFT_ONLY: Restriction = [[1], 0, [[0]]] as unknown as Restriction;

// ---------------------------------------------------------------------------------------------
// Stores

export type Comp = "L" | "R";
export const COMPS: readonly Comp[] = ["L", "R"];
export const KEYS: readonly Letter[] = ["a", "f"];
/** The holdings of discovery §9 at a revision (hex). */
export const holdAt = (rev: string): Record<Comp, Holdings> => ({
  L: { source: "4c", rev, boundary: "01", holds: ["f", "a", "h"], signs: {} },
  R: { source: "52", rev, boundary: "01", holds: ["g", "j"], signs: {} },
});
export const qPtr = (h: Holdings, t: Letter, w: World = W) => clean(qHex(h.source, h.rev, h.boundary, null, "pointers", REF_KEY_T, refKey(w.ref[t]!), []));
export const pointersResp = (h: Holdings, t: Letter, w: World = W) =>
  clean(response(REF_KEY_T, POINTER_T, pointersOf(w, h, t).map((p) => row(refKey(w.ref[t]!), pointerHex(w, p)))));
const bodiesOf = (h: Holdings, t: Letter, w: World) => (pointersOf(w, h, t).length === 0 ? [] : [w.body[t]!]);

/** An unavailable report: (component, key). */
export type Unavailable = readonly (readonly [Comp, Letter])[];
/** §52's grid exceptions per revision. */
export const GRID_UNAVAILABLE: Readonly<Record<string, Unavailable>> = {
  "04": [["R", "f"]], "05": [], "06": [["L", "a"]], "07": [["L", "a"], ["R", "a"]],
};
export const isUnavailable = (u: Unavailable, c: Comp, t: Letter) => u.some(([x, y]) => x === c && y === t);

/**
 * Each store answers pointers(a) and pointers(f) with K's complete receipt (qualification 1) observed by
 * J, or K's unavailable receipt (null digest) where listed; an unavailable question has no answer.
 */
export function storeAt(h: Holdings, comp: Comp, unav: Unavailable, w: World = W): Store {
  const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
  for (const t of KEYS) {
    const q = qPtr(h, t, w);
    const resp = pointersResp(h, t, w);
    if (isUnavailable(unav, comp, t)) offer(s, q, stipulated(q, null), null, []);
    else offer(s, q, stipulated(q, resp), resp, bodiesOf(h, t, w));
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

export const typedKeys = (xs: readonly Letter[]): Letter[] => KEYS.filter((k) => xs.includes(k));
export const wantedHex = (xs: readonly Letter[], w: World = W) => ar(I_T, ar(...typedKeys(xs).map((x) => ar(bs(w.ref[x]!)))));

export interface ReadyRun {
  readonly rev?: string;
  readonly unavailable?: Unavailable;
  readonly binding?: Binding;
  readonly wanted?: readonly Letter[];
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
  readonly vary?: Vary;
  readonly program?: string;
  readonly children?: readonly string[];
  readonly restrictions?: readonly Restriction[];
  readonly decide?: (d: Decision) => boolean;
}
export const revOf = (o: ReadyRun) => o.rev ?? "04";
export const unavOf = (o: ReadyRun) => o.unavailable ?? GRID_UNAVAILABLE[revOf(o)] ?? [];
export function readyInputs(o: ReadyRun = {}): RetainInputs {
  const stores = storesAt(revOf(o), unavOf(o), o.vary);
  const args = [["wanted", wantedHex(o.wanted ?? ["a", "f"])]] as const;
  return {
    selection: () => selectionOf(o.program ?? READY, o.children ?? []),
    args: () => args.map(([n, h]) => [n, valueOf(h)] as const),
    answers: o.answers ?? ["found"],
    candidates: o.candidates ?? ["reports", "eligible"],
    table: (log) => tableOf(stores, log as Call[], revOf(o)),
    assignments: [["u", columnsOf(o.binding ?? "LR")]],
    ...(o.restrictions === undefined ? {} : { restrictions: o.restrictions }),
    ...(o.decide === undefined ? {} : { decide: o.decide }),
  };
}
export const readyRun = (o: ReadyRun = {}): Retained => retain(readyInputs(o));
/** Verify offline: the original routes closed, the recipient's own holdings transported. */
export function verifyReady(claim: Claim, o: ReadyRun = {}, recipient?: Recipient): Verified {
  const stores = storesAt(revOf(o), unavOf(o), o.vary);
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...readyInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}

// ---------------------------------------------------------------------------------------------
// The hand model of Ready (replay §52)

export interface Report { readonly comp: Comp; readonly key: Letter; readonly unavailable: boolean; readonly demand: number }
export interface Strict { readonly comp: Comp; readonly key: Letter; readonly rows: readonly Hit[] }
export interface Found { readonly hit: Hit; readonly copies: readonly (readonly [number, number])[] }
export interface TableEntry {
  readonly comp: Comp; readonly key: Letter; readonly q: string; readonly resp: string; readonly unavailable: boolean; readonly strict: boolean;
}
export interface ReadyModel {
  readonly rev: string;
  readonly S: Comp[];
  readonly keys: Letter[];
  /** Probe demands in local order (key, then slot). */
  readonly probes: { readonly comp: Comp; readonly key: Letter; readonly unavailable: boolean }[];
  /** Reports in result order. */
  readonly reports: Report[];
  readonly ok: Letter[];
  readonly stricts: Strict[];
  readonly found: Found[];
  readonly table: TableEntry[];
  /** The table number of each use in execution order: probes first, then strict demands. */
  readonly uses: number[];
  readonly positions: number[];
}
const textCmp = (x: string, y: string) => Buffer.compare(Buffer.from(x, "utf8"), Buffer.from(y, "utf8"));

export function readyModel(o: ReadyRun = {}, w: World = W): ReadyModel {
  const rev = revOf(o);
  const unav = unavOf(o);
  const hold = holdAt(rev);
  const S = bindingOf(o.binding ?? "LR");
  const keys = typedKeys(o.wanted ?? ["a", "f"]);
  const probes = keys.flatMap((key) => S.map((comp) => ({ comp, key, unavailable: isUnavailable(unav, comp, key) })));
  const reports: Report[] = [];
  for (const comp of [...S].sort(textCmp)) {
    for (const u of [false, true]) {
      probes.forEach((p, d) => {
        if (p.comp === comp && p.unavailable === u) reports.push({ comp, key: p.key, unavailable: u, demand: d });
      });
    }
  }
  const bad = new Set(reports.filter((r) => r.unavailable).map((r) => r.key));
  const ok = keys.filter((k) => !bad.has(k));
  const stricts: Strict[] = ok.flatMap((key) => S.map((comp) => ({ comp, key, rows: pointersOf(w, hold[comp], key) })));
  // The union in typed order: rows {key, value}, key first (the Ref), then the Pointer.
  const found: Found[] = [];
  stricts.forEach((s, d) => s.rows.forEach((h, r) => {
    const prior = found.find((f) => f.hit.ref === h.ref && f.hit.position === h.position);
    if (prior !== undefined) (prior.copies as [number, number][]).push([d, r]);
    else found.push({ hit: h, copies: [[d, r]] });
  }));
  // Rows {key, value}: the key record {ref} first, then the Pointer in 05 order.
  const keyCmp = (x: Letter, y: Letter) => Buffer.compare(unhex(w.ref[x]!), unhex(w.ref[y]!));
  found.sort((x, y) => keyCmp(x.hit.ref, y.hit.ref) || pointerCmp(w, x.hit, y.hit));
  // The table: each distinct (comp, key) asked by a probe or a strict read, in name then key order.
  const entries = new Map<string, TableEntry>();
  const add = (comp: Comp, key: Letter, strict: boolean) => {
    const k = `${comp}|${key}`;
    const prior = entries.get(k);
    if (prior !== undefined) {
      if (strict && !prior.strict) entries.set(k, { ...prior, strict });
      return;
    }
    entries.set(k, { comp, key, q: qPtr(hold[comp], key, w), resp: pointersResp(hold[comp], key, w), unavailable: isUnavailable(unav, comp, key), strict });
  };
  for (const p of probes) add(p.comp, p.key, false);
  for (const s of stricts) add(s.comp, s.key, true);
  const keyPairOf = (t: Letter) => clean(ar(REF_KEY_T, refKey(w.ref[t]!)));
  const table = [...entries.values()].sort((x, y) => textCmp(x.comp, y.comp) || Buffer.compare(unhex(keyPairOf(x.key)), unhex(keyPairOf(y.key))));
  const number = (comp: Comp, key: Letter) => table.findIndex((e) => e.comp === comp && e.key === key);
  const uses = [...probes.map((p) => number(p.comp, p.key)), ...stricts.map((s) => number(s.comp, s.key))];
  const positions = [reports.length, ...reports.map((r) => r.demand), stricts.length, ...uses, found.length];
  for (const f of found) {
    assert.equal(f.copies.length, 1, "each found row has one contributor in these holdings");
    positions.push(f.copies[0]![0], f.copies[0]![1]);
  }
  return { rev, S, keys, probes, reports, ok, stricts, found, table, uses, positions };
}

export const streamHex = (s: readonly number[]) => s.map((n) => {
  assert.ok(Number.isInteger(n) && n >= 0 && n < 256, "one octet per number");
  return n.toString(16).padStart(2, "0");
}).join(" ");

// ---------------------------------------------------------------------------------------------
// Items by hand

const QUALIFICATION = "none-observed";
export const reportsPayload = (m: ReadyModel, w: World = W) =>
  ar(...m.reports.map((r) => ar(tx(r.comp), tx(r.unavailable ? "unavailable" : "complete"), ar(bs(w.ref[r.key]!)), tx(QUALIFICATION))));
export const eligiblePayload = (m: ReadyModel, w: World = W) => ar(...m.ok.map((k) => ar(bs(w.ref[k]!))));
export const foundPayload = (m: ReadyModel, w: World = W) => ar(...m.found.map((f) => ar(refKey(w.ref[f.hit.ref]!), pointerHex(w, f.hit))));
export const answerHex = (m: ReadyModel) => clean(answerItem([["found", P_T, foundPayload(m)]]));
export const candidatesHex = (m: ReadyModel) =>
  clean(candidatesItem([["found", P_T, foundPayload(m)]], [["reports", D_T, reportsPayload(m)], ["eligible", I_T, eligiblePayload(m)]]));
const comp = (c: ReturnType<typeof columnMeta>[number]): Component =>
  [c.name, hex(c.source), hex(c.boundary), [], [hex(c.trust.authority), hex(c.trust.choice)]];
/** The 13 §1 root of one Ready run at a level. */
export function invocationHex(o: ReadyRun = {}, level: "answer" | "candidates" | "basis" | "replay" = o.level ?? "replay"): string {
  const meta = columnMeta(revOf(o));
  const outputs = (o.answers ?? ["found"]).map((l) => ["found", "reports", "eligible"].indexOf(l)).sort((x, y) => x - y);
  const candidates = (o.candidates ?? ["reports", "eligible"]).map((l) => ["found", "reports", "eligible"].indexOf(l)).sort((x, y) => x - y);
  return clean(rootHex({
    pin: sha(o.program ?? READY), publications: [], args: [valuePairHex(valueOf(wantedHex(o.wanted ?? ["a", "f"])))], outputs, candidates, level,
    at: null, batch: false, slots: [columnsOf(o.binding ?? "LR").map((j) => comp(meta[j]!))], restrictions: [],
  }));
}
export interface EntryEvidence { readonly o: Uint8Array; readonly z: Uint8Array; readonly po: Uint8Array; readonly pz: Uint8Array }
export const evidenceOf = (e: TableEntry): EntryEvidence => {
  const ev = stipulated(e.q, e.unavailable ? null : e.resp);
  return { o: ev.o, z: ev.z, po: author(ev.o), pz: author(ev.z) };
};
const keyPair = (t: Letter, w: World = W) => clean(ar(REF_KEY_T, refKey(w.ref[t]!)));
/** The evaluation of 15 §§1–2 by hand: each table entry once with its strict flag, every accepted proof in octet order. */
export function evaluationOf(invocation: string, m: ReadyModel, table: readonly TableEntry[] = m.table): string {
  const comps = [...new Set(m.S)].sort(textCmp);
  const requests: EvalRequest[] = table.map((e) => {
    const ev = evidenceOf(e);
    return { name: e.comp, index: "pointers", key: keyPair(e.key), strict: e.strict ? "f5" : "f4", authorities: [[hexK(), hexJ(), sha(ev.o)]] };
  });
  const proofs = [...new Set(table.flatMap((e) => {
    const ev = evidenceOf(e);
    return [hex(ev.po), hex(ev.pz)];
  }))].sort((x, y) => Buffer.compare(unhex(x), unhex(y)));
  return clean(evaluationHex({ invocation: sha(invocation), revisions: comps.map((c) => [c, m.rev] as const), context: EMPTY_RECORD, requests, authentications: proofs }));
}
import { J, K } from "./hand.ts";
const hexK = () => K;
const hexJ = () => J;
const embedded = (standalone: string) => "82" + clean(standalone).slice(clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1")).length);
/** One Basis response item: the embedded pair for a strict entry, the digest Bstr or null for a probe-only one. */
export const responseItem = (e: TableEntry) => (e.strict ? embedded(e.resp) : e.unavailable ? "f6" : "5820" + sha(e.resp));
/** The Basis by the 14 §§1–2 encoder: wanted, slot u, one entry per table position in the form of its uses. */
export function basisOf(m: ReadyModel, o: ReadyRun = {}, table: readonly TableEntry[] = m.table, items: readonly string[] = table.map(responseItem)): string {
  const meta = columnMeta(revOf(o));
  const requests: Entry[] = table.map((e, i) => ({
    name: e.comp, index: "pointers", key: keyPair(e.key), issuers: [[K, true]], qualification: "01", response: items[i]!,
  }));
  const rec2 = (fields: readonly (readonly [string, string, string])[]) => {
    const s = [...fields].sort((x, y) => textCmp(x[0], y[0]));
    return ar(rec(...s.map(([n, t]) => [n, t] as [string, string])), ar(...s.map(([, , p]) => p)));
  };
  const answers = (o.answers ?? ["found"]);
  const all: Record<string, readonly [string, string, string]> = {
    found: ["found", P_T, foundPayload(m)], reports: ["reports", D_T, reportsPayload(m)], eligible: ["eligible", I_T, eligiblePayload(m)],
  };
  return clean(basisHex({
    pin: sha(o.program ?? READY), publications: [], at: null, args: [[0, clean(wantedHex(o.wanted ?? ["a", "f"]))]],
    slots: [columnsOf(o.binding ?? "LR").map((j) => [meta[j]!.name, hex(meta[j]!.source), "01", []] as const)], restrictions: [], requests,
    outputs: rec2(answers.map((l) => all[l]!)), candidates: rec2((o.candidates ?? ["reports", "eligible"]).map((l) => all[l]!)),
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

// ---------------------------------------------------------------------------------------------
// Split (replay §53) by hand
//
// Derivations recorded for the isolated Rust export:
//
// - Split: Ready's parameter and slot; import ready by Ready's pin and full interface; calls both
//   (instruction 0) and left (instruction 1), each passing wanted, mapping u to u and selecting found,
//   reports, eligible; outputs wide, local, wideReports, localReports, wideKeys, localKeys. 914 octets.
// - left's u is restricted at path [1] to parent component 0, so left sees L alone.
// - both = §52 (L,R): uses 0 2 1 3 0 2. left (L): probe L·a, L·f (entries 0, 1); no unavailable
//   report, so ok = {a, f}; fetch L·a, L·f (entries 0, 1). Ten uses: 0 2 1 3 0 2 0 1 0 1.
// - First strict uses in execution order: L·a (both's fetch), R·a (both's fetch), L·f (left's fetch):
//   deliveries 0, 2, 1. Entry 1 now retains the typed set; only entry 3 stays probe-only (null).
// - local = a's inference, a's uses, then f's finding (key order a < f); local row 2 is the finding
//   at authored position 0, strict demand 1 of left, component row 0, entry 1.
// - Work: ten uses, 10 × 93 = 930 q octets, 10 × 45 = 450 key octets.

export const SPLIT_LABELS = ["wide", "local", "wideReports", "localReports", "wideKeys", "localKeys"] as const;
export interface SplitRun extends ReadyRun { readonly selected?: readonly string[]; readonly designated?: readonly string[] }
export interface SplitModel {
  readonly both: ReadyModel;
  readonly left: ReadyModel;
  readonly table: TableEntry[];
  /** Table numbers of all ten uses in execution order. */
  readonly uses: number[];
  /** First strict delivery order (table numbers). */
  readonly deliveries: number[];
  /** Whether left ran (its outputs are demanded). */
  readonly leftRan: boolean;
}
export function splitModel(o: SplitRun = {}, w: World = W): SplitModel {
  const both = readyModel({ ...o, binding: "LR" }, w);
  const left = readyModel({ ...o, binding: "L" }, w);
  const labels = [...(o.selected ?? ["wide", "local"]), ...(o.designated ?? ["wideReports", "localReports", "wideKeys", "localKeys"])];
  const leftRan = labels.some((l) => l.startsWith("local"));
  const calls = leftRan ? [both, left] : [both];
  const entries = new Map<string, TableEntry>();
  for (const m of calls) {
    for (const e of m.table) {
      const k = `${e.comp}|${e.key}`;
      const prior = entries.get(k);
      entries.set(k, prior === undefined ? e : { ...prior, strict: prior.strict || e.strict });
    }
  }
  const keyPairOf = (t: Letter) => clean(ar(REF_KEY_T, refKey(w.ref[t]!)));
  const table = [...entries.values()].sort((x, y) => textCmp(x.comp, y.comp) || Buffer.compare(unhex(keyPairOf(x.key)), unhex(keyPairOf(y.key))));
  const number = (e: TableEntry) => table.findIndex((x) => x.comp === e.comp && x.key === e.key);
  const uses = calls.flatMap((m) => m.uses.map((u) => number(m.table[u]!)));
  const deliveries: number[] = [];
  for (const m of calls) {
    for (const s of m.stricts) {
      const t = table.findIndex((x) => x.comp === s.comp && x.key === s.key);
      if (!deliveries.includes(t)) deliveries.push(t);
    }
  }
  return { both, left, table, uses, deliveries, leftRan };
}
export const splitWanted = (o: SplitRun) => o.wanted ?? ["a", "f"];
export function splitInputs(o: SplitRun = {}): RetainInputs {
  return {
    ...readyInputs({ ...o, program: o.program ?? SPLIT, children: o.children ?? [READY] }),
    answers: o.selected ?? ["wide", "local"],
    candidates: o.designated ?? ["wideReports", "localReports", "wideKeys", "localKeys"],
    restrictions: o.restrictions ?? [LEFT_ONLY],
  };
}
export const splitRun = (o: SplitRun = {}): Retained => retain(splitInputs(o));
export function verifySplit(claim: Claim, o: SplitRun = {}, recipient?: Recipient): Verified {
  const stores = storesAt(revOf(o), unavOf(o), o.vary);
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...splitInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}
const splitField = (s: SplitModel, label: string, w: World = W): readonly [string, string, string] => {
  const m = label.startsWith("wide") ? s.both : s.left;
  if (label.endsWith("Reports")) return [label, D_T, reportsPayload(m, w)];
  if (label.endsWith("Keys")) return [label, I_T, eligiblePayload(m, w)];
  return [label, P_T, foundPayload(m, w)];
};
export const splitAnswerHex = (s: SplitModel, o: SplitRun = {}) => clean(answerItem((o.selected ?? ["wide", "local"]).map((l) => splitField(s, l))));
export const splitCandidatesHex = (s: SplitModel, o: SplitRun = {}) =>
  clean(candidatesItem((o.selected ?? ["wide", "local"]).map((l) => splitField(s, l)), (o.designated ?? ["wideReports", "localReports", "wideKeys", "localKeys"]).map((l) => splitField(s, l))));
export function splitInvocationHex(o: SplitRun = {}, level: "answer" | "candidates" | "basis" | "replay" = o.level ?? "replay"): string {
  const meta = columnMeta(revOf(o));
  const ord = (ls: readonly string[]) => ls.map((l) => (SPLIT_LABELS as readonly string[]).indexOf(l)).sort((x, y) => x - y);
  return clean(rootHex({
    pin: sha(SPLIT), publications: [], args: [valuePairHex(valueOf(wantedHex(splitWanted(o))))], outputs: ord(o.selected ?? ["wide", "local"]),
    candidates: ord(o.designated ?? ["wideReports", "localReports", "wideKeys", "localKeys"]), level, at: null, batch: false,
    slots: [[0, 1].map((j) => comp(meta[j]!))], restrictions: (o.restrictions ?? [LEFT_ONLY]) as never,
  }));
}
export function splitEvaluationOf(invocation: string, s: SplitModel): string {
  return evaluationOf(invocation, { ...s.both, S: ["L", "R"] }, s.table);
}
export function splitBasisOf(s: SplitModel, o: SplitRun = {}, items: readonly string[] = s.table.map(responseItem), restrictions: readonly unknown[] = o.restrictions ?? [LEFT_ONLY]): string {
  const meta = columnMeta(revOf(o));
  const requests: Entry[] = s.table.map((e, i) => ({
    name: e.comp, index: "pointers", key: keyPair(e.key), issuers: [[K, true]], qualification: "01", response: items[i]!,
  }));
  const rec2 = (labels: readonly string[]) => {
    const fs = labels.map((l) => splitField(s, l)).sort((x, y) => textCmp(x[0], y[0]));
    return ar(rec(...fs.map(([n, t]) => [n, t] as [string, string])), ar(...fs.map(([, , p]) => p)));
  };
  return clean(basisHex({
    pin: sha(SPLIT), publications: [], at: null, args: [[0, clean(wantedHex(splitWanted(o)))]],
    slots: [[0, 1].map((j) => [meta[j]!.name, hex(meta[j]!.source), "01", []] as const)], restrictions: restrictions as never, requests,
    outputs: rec2(o.selected ?? ["wide", "local"]), candidates: rec2(o.designated ?? ["wideReports", "localReports", "wideKeys", "localKeys"]),
  }));
}
export const splitCallHex = (invocation: string, instruction: number, o: SplitRun = {}) =>
  clean(callHex(sha(invocation), instruction, [valuePairHex(valueOf(wantedHex(splitWanted(o))))]));
import { callHex } from "./invocation-fixture.ts";
