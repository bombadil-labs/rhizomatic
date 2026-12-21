// Hand fixtures for slice 3.60 (docs/alg2/3-60-unique.md): Unique of vectors/alg2/replay.md §44 on
// supplied relations, UniqueCite of §45 over Cite (§43) and Pointed (§39) on the two stores of §22,
// and an independent hand model of every attachment, support row and Positions stream. Every program
// item is assembled here by the hand encoders of ./hand.ts, ./policy-fixture.ts and ./calls-fixture.ts
// from the notation that §§44–45 print. The model reads only fixture data (the five asked rows of §44
// and a's four pointers of discovery §8 in seen order) and never calls witness code.
//
// Derivations recorded for the Rust export (private controls of this slice):
//
// - Unique declares asked Set({id Text, role Text, target Target}) and available, Pointed's witnesses
//   type Set({key {ref Ref}, value Pointer}). found = ["attach", ["asked"], ["available"], E, F] with
//   E = {role row.role, target row.target} and F = {role row.value.role, target row.value.target};
//   shown projects found.rows to {right row.right}. Outputs support (shown.rows) then details
//   (found.rows). 655 octets. found's result type is Set({left R, right Option(W)}).
// - The asked rows sort by id, so bit i of the left mask is asked position popcount(mask below i).
//   Available is a's four seen rows (authored 0, 1, 3, 2 in seen order) filtered by bit authored, in
//   seen order; the local number is the position among the survivors.
// - Right keys: authored 0 and 1 give (uses, Ref(f)); 2 gives (quotes, Ref(f)); 3 gives
//   (uses, Occurrence(f,0)). a asks (quotes, Ref(a)), which no right row has. b and c ask (uses,
//   Ref(f)), d (quotes, Ref(f)) and e (uses, Occurrence(f,0)).
// - Refusal: some requested key has two right rows. Only (uses, Ref(f)) can have two, from authored
//   0 and 1 together (right masks 3, 7, 11, 15: four), and only b or c request it (left masks with
//   bit 1 or 2: 32 − 8 = 24). 24 × 4 = 96 refusals; 512 − 96 = 416 successes.
// - Success: one details row per asked row in id order, right None or Some(the whole right row).
//   shown coalesces equal {right} rows: None first (01 §1 Option order), then each distinct Some in
//   witness order, which is the local (seen) order. The support count is
//   [any miss] + |distinct hit locals|.
// - Attachments over successes: Σ popcount(left) over successes. Successful left masks: the 8 masks
//   without b or c (popcount sum 8 × 1.5 = 12) give 12 × 16 = 192; the other 24 give
//   Σ popcount = 80 − 12 = 68 over 12 right masks each, 68 × 12 = 816. 192 + 816 = 1,008.
//   Some: a never hits. d hits with bit 2 (8 of 16 right masks), e with bit 3 (8 of 16), b and c
//   with exactly one of bits 0 and 1 (8 of the 12 surviving masks). d: 16 left masks with bit 3;
//   those without b, c (4) over 16 right masks and the 12 others over 12: 4 × 8 + 12 × 6 = 104
//   (bit 2 holds in 6 of the 12 masks that are not 3, 7, 11, 15). e the same, 104. b and c: 16 left
//   masks each, all with the 12 masks, 8 hits: 16 × 8 = 128 each. 104 + 104 + 128 + 128 = 464.
// - Work at (31,13): operand rows 5 + 3 (attach) + 5 (shown) = 13. Occurrences: E = record, field,
//   row, field, row = 5 per left row (25); F = record + 2 × (field, field, row) = 7 per right row (21);
//   shown = record, field, row = 3 per row (15): 61. found's nodes: type 17 (Set, record, left record
//   and three scalars, Option, W record, key record and Ref, Pointer record, Option(Text) of two,
//   four scalars), Set payload 1, five rows of 6 before the witness (row record, left record and
//   three fields, Option node), witness payloads 9 (None context) for b, c and e at authored 0 and 3,
//   10 (Some "c") for d at authored 2: 17 + 1 + 30 + 37 = 85.
// - (31,15): all 25 + 28 = 53 key occurrences run, then b finds a group of two.
// - UniqueCite: available = the union of the two selections (§43's both.rows), mask = bits of x and
//   y below 4. Refusals only at asked 31 with {x, y} = {0, 1}: (31,0,1) and (31,1,0). Attachments
//   over the 48 successes: asked 31 has 5 per run over 23 runs (115) and asked 25 has 3 over 25 (75):
//   190. Some: d with authored 2 in {x,y}, e with 3, b and c with 0 or 1 alone (not both).
// - UniqueCite at (31,0,0): operand rows 1 (keys to cite) + 12 (two Pointed children: keys argument,
//   read keys, four seen rows) + 2 (union operands) + 6 (asked and available to unique) + 6 (attach)
//   + 5 (shown) = 32; occurrences 3 (who, x, y to cite) + 2 × (2 + 44) + 25 + 7 + 15 = 142; shared
//   result nodes 18 + 30 + 9 + 9 = 66. At (31,0,1) two right keys: 3 + 92 + 25 + 14 = 134.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, bs, clean, hex, int, rec, opt, sha, tg, tx, unhex, REF_KEY_T, POINTER_T } from "./hand.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { evaluationOf, expectedSpec, handRoot, retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { answerItem, candidatesItem, refusalItem } from "./result-fixture.ts";
import { storesOf } from "./accord-fixture.ts";
import type { Vary } from "./rows-fixture.ts";
import { REF } from "./rows-fixture.ts";
import { a, CLAIMS_T, seenRows, witnessRowHex, WITNESSES_T, POINTED, type SeenRow } from "./pointed-fixture.ts";
import { CITE, CITE_PARAMS, citeInputs, argHexesOf as citeArgHexes, handEvaluation, type CiteRun } from "./cite-fixture.ts";
import type { Decision } from "../src/program.ts";

export { a, ar, bs, clean, hex, int, sha, tx, unhex, WITNESSES_T, POINTED, CITE, handEvaluation as citeEvaluation };
export const f = REF.f!;

// ---------------------------------------------------------------------------------------------
// Unique (§44)

export const W_ROW = rec(["key", REF_KEY_T], ["value", POINTER_T]);
export const ASKED_ROW = rec(["id", "02"], ["role", "02"], ["target", "0a"]);
export const ASKED_T = ar("0d", ASKED_ROW);
export const SUPPORT_T = ar("0d", rec(["right", opt(W_ROW)]));
export const DETAILS_T = ar("0d", rec(["left", ASKED_ROW], ["right", opt(W_ROW)]));
const v2 = (n: string) => X.field(X.field(X.row, "value"), n);
/** E on asked's row: {role, target}. */
export const E = X.record(["role", X.field(X.row, "role")], ["target", X.field(X.row, "target")]);
/** F on available's row: Pointed's projection expression. */
export const F = X.record(["role", v2("role")], ["target", v2("target")]);
export const attach = (left: string, right: string, e: string, f: string) => ar(tx("attach"), left, right, e, f);
export const FOUND = attach(opd("asked"), opd("available"), E, F);
export const SHOWN = I_.project(opd("found", "rows"), X.record(["right", X.field(X.row, "right")]));
export const UNIQUE_PARAMS = [decl.param("asked", "relation", ASKED_T), decl.param("available", "relation", WITNESSES_T)];
export const UNIQUE_OUTPUTS = [decl.out("support", SUPPORT_T, opd("shown", "rows")), decl.out("details", DETAILS_T, opd("found", "rows"))];
export interface UniqueOptions {
  readonly found?: string;
  readonly shown?: string;
  readonly params?: readonly string[];
  readonly after?: readonly string[];
  readonly outputs?: readonly string[];
}
export function unique(o: UniqueOptions = {}): string {
  return clean(program({
    params: o.params ?? UNIQUE_PARAMS, imports: [],
    instructions: [decl.ins("found", o.found ?? FOUND), decl.ins("shown", o.shown ?? SHOWN), ...(o.after ?? [])],
    outputs: o.outputs ?? UNIQUE_OUTPUTS,
  }));
}
export const UNIQUE = unique();
export const UNIQUE_PIN = [655, "bec406b33c8249037795e77d81f3c7f40efbbfd29021bcc4924f14aa7bbd3900"] as const;
export const UNIQUE_FILE = readFileSync(new URL("../../vectors/alg2/unique.cbor", import.meta.url)).toString("hex");

/** §44's asked table: id, role, target hex, in bit (and id) order. */
export const ASKED: readonly (readonly [string, string, string])[] = [
  ["a", "quotes", tg.ref(a)], ["b", "uses", tg.ref(f)], ["c", "uses", tg.ref(f)], ["d", "quotes", tg.ref(f)], ["e", "uses", tg.occ(f, 0)],
];
export interface AskedRow { readonly bit: number; readonly id: string; readonly role: string; readonly target: string }
export const askedAt = (mask: number): AskedRow[] =>
  ASKED.flatMap(([id, role, target], bit) => (mask & (1 << bit) ? [{ bit, id, role, target: clean(target) }] : []));
export const askedRowP = (r: AskedRow) => ar(tx(r.id), tx(r.role), r.target);
export const askedHex = (rows: readonly AskedRow[]) => ar(ASKED_T, ar(...rows.map(askedRowP)));
/** Available at a mask over authored positions, in seen order. */
export const availableAt = (mask: number): SeenRow[] => seenRows().filter((r) => mask & (1 << r.position));
export const availableHex = (rows: readonly SeenRow[]) => ar(WITNESSES_T, ar(...rows.map(witnessRowHex)));

// ---------------------------------------------------------------------------------------------
// The hand model

export type UniqueModel =
  | {
    readonly ok: false;
    readonly asked: AskedRow[];
    readonly available: SeenRow[];
    /** The asked position that first meets a group of two. */
    readonly first: number;
  }
  | {
    readonly ok: true;
    readonly asked: AskedRow[];
    readonly available: SeenRow[];
    /** For each asked position, the local right position, or null. */
    readonly right: (number | null)[];
    /** support rows: null for None, else the local right position, in typed order. */
    readonly support: (number | null)[];
    /** For each asked position, its support row. */
    readonly supportRow: number[];
    readonly positions: number[];
  };
export type UniqueSuccess = Extract<UniqueModel, { readonly ok: true }>;
/** The model of a success, asserted. */
export function okModel(m: UniqueModel): UniqueSuccess {
  if (!m.ok) assert.fail("a success");
  return m;
}
const keyOf = (role: string, target: string) => `${role}|${target}`;
export function uniqueModel(left: number | readonly AskedRow[], right: number | readonly SeenRow[]): UniqueModel {
  const asked = typeof left === "number" ? askedAt(left) : [...left];
  const available = typeof right === "number" ? availableAt(right) : [...right];
  const groups = new Map<string, number[]>();
  available.forEach((r, j) => {
    const k = keyOf(r.role, r.target);
    groups.set(k, [...(groups.get(k) ?? []), j]);
  });
  const hits: (number | null)[] = [];
  for (let i = 0; i < asked.length; i += 1) {
    const g = groups.get(keyOf(asked[i]!.role, asked[i]!.target)) ?? [];
    if (g.length > 1) return { ok: false, asked, available, first: i };
    hits.push(g.length === 0 ? null : g[0]!);
  }
  const some = [...new Set(hits.filter((h): h is number => h !== null))].sort((x, y) => x - y);
  const support: (number | null)[] = [...(hits.includes(null) ? [null] : []), ...some];
  const supportRow = hits.map((h) => support.indexOf(h));
  const positions = [asked.length, available.length, support.length];
  hits.forEach((h, i) => positions.push(h === null ? 0 : 1 + h, supportRow[i]!));
  return { ok: true, asked, available, right: hits, support, supportRow, positions };
}
const optionP = (r: SeenRow | null) => (r === null ? ar() : ar(witnessRowHex(r)));
export function supportHex(m: UniqueModel): string {
  assert.ok(m.ok);
  return ar(SUPPORT_T, ar(...m.support.map((j) => ar(optionP(j === null ? null : m.available[j]!)))));
}
export function detailsHex(m: UniqueModel): string {
  assert.ok(m.ok);
  return ar(DETAILS_T, ar(...m.asked.map((r, i) => ar(askedRowP(r), optionP(m.right[i] === null ? null : m.available[m.right[i]!]!)))));
}
/** §12's Answer and Candidates items of a success, by the hand result encoder. */
export function answerHex(m: UniqueModel): string {
  return answerItem([["support", SUPPORT_T, rowsOf(supportHex(m), SUPPORT_T)]]);
}
export function candidatesHex(m: UniqueModel): string {
  return candidatesItem([["support", SUPPORT_T, rowsOf(supportHex(m), SUPPORT_T)]], [["details", DETAILS_T, rowsOf(detailsHex(m), DETAILS_T)]]);
}
/** The payload of a [type, rows] pair whose type hex is known. */
function rowsOf(pair: string, type: string): string {
  const p = clean(pair);
  const t = clean(type);
  assert.ok(p.startsWith("82" + t));
  return p.slice(2 + t.length);
}
/** The chapter 12 refusal items of §44 (64 octets) and §45 (79 octets). */
export const AMBIGUOUS_44 = refusalItem("ambiguous", [["instructions", 0]]);
export const AMBIGUOUS_45 = refusalItem("ambiguous", [["instructions", 1], ["instructions", 0]]);

// ---------------------------------------------------------------------------------------------
// Running, retaining and verifying Unique

export interface UniqueRun {
  readonly left?: number;
  readonly right?: number;
  readonly askedRows?: readonly AskedRow[];
  readonly availableRows?: readonly SeenRow[];
  readonly program?: string;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
  /** Extra argument pairs after asked and available, for edited programs. */
  readonly extra?: readonly (readonly [string, string])[];
  readonly decide?: (d: Decision) => boolean;
}
export const uniqueArgHexes = (o: UniqueRun = {}) => [
  askedHex(o.askedRows ?? askedAt(o.left ?? 31)), availableHex(o.availableRows ?? availableAt(o.right ?? 13)),
];
export function uniqueInputs(o: UniqueRun = {}): RetainInputs {
  const [l, r] = uniqueArgHexes(o);
  return {
    selection: () => selectionOf(o.program ?? UNIQUE, []),
    args: () => [["asked", valueOf(l!)], ["available", valueOf(r!)], ...(o.extra ?? []).map(([n, h]) => [n, valueOf(h)] as const)],
    answers: o.answers ?? ["support"],
    candidates: o.candidates ?? ["details"],
    table: () => [],
    assignments: [],
    ...(o.decide === undefined ? {} : { decide: o.decide }),
  };
}
export const uniqueRun = (o: UniqueRun = {}): Retained => retain(uniqueInputs(o));
/** The root by the hand root encoder: asked, available, support (0), details (1), no slots. */
export const uniqueInvocation = (o: UniqueRun = {}) => handRoot({
  program: o.program ?? UNIQUE, args: uniqueArgHexes(o).map(valueOf), outputs: [0], candidates: [1], at: null, columns: [], slots: [],
});
/** No revisions, the empty context, no requests and no authentications. */
export const uniqueEvaluation = (invocation: string) => evaluationOf(expectedSpec({ invocation: sha(invocation), revisions: [], uses: [] }));

/** Offline verification: no roster, body or answer may be asked for. */
export function verifyUnique(claim: Claim, o: UniqueRun = {}, recipient?: Recipient): Verified {
  const r: Recipient = recipient ?? { ...uniqueInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  const v = verifyClaim(claim, r, {
    rosters: () => { throw new Error("a roster was asked for"); },
    bodies: () => { throw new Error("a body was asked for"); },
    held: () => { throw new Error("an answer was asked for"); },
  });
  assert.deepEqual(v.log, [], "no store callback ran");
  return v;
}

// ---------------------------------------------------------------------------------------------
// UniqueCite (§45)

export const CITE_PIN_HEX = sha(CITE);
export const CITE_IFACE = iface(CITE_PARAMS, [decl.slot("u")], [port("claims", CLAIMS_T), port("witnesses", WITNESSES_T)]);
export const UNIQUE_IFACE = iface(UNIQUE_PARAMS, [], [port("support", SUPPORT_T), port("details", DETAILS_T)]);
export const pickedCall = (selected: readonly string[]) => call("cite", [
  arg("keys", "relation", opd("keys")), arg("who", "value", X.param("who")), arg("x", "value", X.param("x")), arg("y", "value", X.param("y")),
], [src("u", "u")], selected);
export const PICKED = call("cite", [
  arg("keys", "relation", opd("keys")), arg("who", "value", X.param("who")), arg("x", "value", X.param("x")), arg("y", "value", X.param("y")),
], [src("u", "u")], ["witnesses"]);
export const CHECKED = call("unique", [arg("asked", "relation", opd("asked")), arg("available", "relation", opd("picked", "witnesses"))], [],
  ["support", "details"]);
export const UNIQUE_CITE_OUTPUTS = [
  decl.out("support", SUPPORT_T, opd("checked", "support")), decl.out("details", DETAILS_T, opd("checked", "details")),
  decl.out("witnesses", WITNESSES_T, opd("picked", "witnesses")),
];
export interface UniqueCiteOptions {
  readonly picked?: string;
  readonly checked?: string;
  readonly uniquePin?: string;
  readonly outputs?: readonly string[];
}
export function uniqueCite(o: UniqueCiteOptions = {}): string {
  return clean(program({
    params: [...CITE_PARAMS, decl.param("asked", "relation", ASKED_T)], slots: [decl.slot("u")],
    imports: [imp("cite", CITE_PIN_HEX, CITE_IFACE), imp("unique", o.uniquePin ?? sha(UNIQUE), UNIQUE_IFACE)],
    instructions: [decl.ins("picked", o.picked ?? PICKED), decl.ins("checked", o.checked ?? CHECKED)],
    outputs: o.outputs ?? UNIQUE_CITE_OUTPUTS,
  }));
}
export const UNIQUE_CITE = uniqueCite();
export const UNIQUE_CITE_PIN = [1351, "75e08abc36fb49e89474417892d04e556d3d3bf69833b8a98b89e0c8f29b560c"] as const;
export const UNIQUE_CITE_FILE = readFileSync(new URL("../../vectors/alg2/unique-cite.cbor", import.meta.url)).toString("hex");

/** §45's run order: asked 31 then 25; within each x 0..4, within x y 0..4. */
export const TRIPLES: readonly (readonly [number, number, number])[] = [31, 25].flatMap((l) =>
  Array.from({ length: 25 }, (_, i) => [l, Math.floor(i / 5), i % 5] as const));
/** The available mask Unique sees: authored positions in {x, y} below 4. */
export const maskOf = (x: number, y: number) => (x < 4 ? 1 << x : 0) | (y < 4 ? 1 << y : 0);
export const uniqueCiteModel = (l: number, x: number, y: number) => uniqueModel(l, maskOf(x, y));

export interface UniqueCiteRun extends CiteRun { readonly left?: number }
export const uniqueCiteArgHexes = (o: UniqueCiteRun = {}) => [...citeArgHexes(o), askedHex(askedAt(o.left ?? 31))];
export function uniqueCiteInputs(o: UniqueCiteRun = {}): RetainInputs {
  const base = citeInputs({ ...o, program: o.program ?? UNIQUE_CITE, children: o.children ?? [CITE, POINTED, UNIQUE] });
  const asked = askedHex(askedAt(o.left ?? 31));
  return {
    ...base,
    args: () => [...base.args(), ["asked", valueOf(asked)] as const],
    answers: o.answers ?? ["support"],
    candidates: o.candidates ?? ["details"],
  };
}
export const uniqueCiteRun = (o: UniqueCiteRun = {}): Retained => retain(uniqueCiteInputs(o));
/** The root by the hand encoder: five arguments, support (0), details (1), slot u, any restrictions. */
export function uniqueCiteInvocation(o: UniqueCiteRun = {}): string {
  // No cutoffs on either column (§22).
  const comp = (j: number): Component => {
    const c = COLUMNS[j]!;
    assert.equal(c.cutoffs.length, 0);
    return [c.name, hex(c.source), hex(c.boundary), [], [hex(c.trust.authority), hex(c.trust.choice)]];
  };
  return rootHex({
    pin: sha(o.program ?? UNIQUE_CITE), publications: [], args: uniqueCiteArgHexes(o).map((h) => valuePairHex(valueOf(h))), outputs: [0],
    candidates: [1], level: "replay", at: null, batch: false, slots: [slotOf(o.S).map(comp)], restrictions: o.restrictions ?? [],
  });
}
export function verifyUniqueCite(claim: Claim, o: UniqueCiteRun = {}, recipient?: Recipient): Verified {
  const stores = storesOf(o.vary);
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...uniqueCiteInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}

import { rootHex, valuePairHex, type Component } from "./invocation-fixture.ts";
import { COLUMNS, slotOf } from "./accord-fixture.ts";
export type { Vary };
