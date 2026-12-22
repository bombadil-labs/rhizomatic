import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, bs, clean, hex, int, rec, opt, sha, tg, tx, unhex, REF_KEY_T, POINTER_T } from "./hand.ts";
import { decl, I_, opd, program, v2, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { evaluationOf, expectedSpec, handRoot, retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { transport, verifyAlone, verifyClaim, type Verified } from "./reproduce-fixture.ts";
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

export const W_ROW = rec(["key", REF_KEY_T], ["value", POINTER_T]);
export const ASKED_ROW = rec(["id", "02"], ["role", "02"], ["target", "0a"]);
export const ASKED_T = ar("0d", ASKED_ROW);
export const SUPPORT_T = ar("0d", rec(["right", opt(W_ROW)]));
export const DETAILS_T = ar("0d", rec(["left", ASKED_ROW], ["right", opt(W_ROW)]));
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
/** The chapter 12 refusal items of §44 (64 octets) and §45 (79 octets). */
export const AMBIGUOUS_44 = refusalItem("ambiguous", [["instructions", 0]]);
export const AMBIGUOUS_45 = refusalItem("ambiguous", [["instructions", 1], ["instructions", 0]]);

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
  return verifyAlone(claim, r);
}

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
import { rowsOf } from "./reach-fixture.ts";
export type { Vary };
