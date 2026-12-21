// Hand fixtures for slice 3.59 (docs/alg2/3-59-union.md), evidence 2: Cite of
// vectors/alg2/replay.md §43, its 25 runs, the restricted case and an independent hand model of each
// child's kept witness, the union and the claims. Every program item is assembled here by the hand
// encoders of ./hand.ts, ./policy-fixture.ts and ./calls-fixture.ts from the notation that §43 prints,
// on top of §39's Pointed fixture. The model reads only fixture data (a's four pointers of discovery
// §8 in Pointer order) and never calls witness code.
//
// Derivations recorded for the Rust export (private controls of this slice):
//
// - Cite declares keys (Pointed's Set({key {ref Ref}})), who (Ref), x then y (Number), slot u
//   and imports Pointed as point with its exact interface (keys, who, at; u; claims, witnesses).
//   one = call point with keys by relation operand, who = param who, at = param x, u ↦ u, selecting
//   witnesses; two the same with y; both = ["union", ["one","witnesses"], ["two","witnesses"]];
//   shown projects both.rows to {role, target}. Outputs claims (shown.rows) and witnesses
//   (both.rows). 810 octets.
// - Each child keeps at most one seen row: authored position x (or y) for 0 ≤ x ≤ 3, at seen position
//   0, 1, 3, 2 for authored 0, 1, 2, 3; none at 4. Each contributing port has its row at position 0.
// - both merges the two one-row (or empty) witness sets in Pointer order (seen order): (0,0) one row,
//   roles one and two; (0,1) authored 0 then 1, one then two; (1,0) two then one; (0,4) one alone;
//   (4,0) two alone; (2,3) authored 3 (seen 2, context None) before 2 (seen 3, Some("c")), two then
//   one; (4,4) empty. Comparisons: one when both sides have a row, zero otherwise.
// - shown at (2,3): (quotes, Ref(f)) from both position 1 sorts before (uses, Occurrence(f,0)) from
//   both position 0 by role ("quotes" < "uses"); two distinct claims.
// - Work. Each child reads pointers(a) at L and R; its where runs 11 occurrences on each of four seen
//   rows (44) and its shown is idle. Per child: one relation argument row (keys), one key row read and
//   four seen rows filtered (6 operand rows) and two argument occurrences (param who, param x or y).
//   Then the union's two operands of one row or none, and shown's input. (0,0): 12 + 2 + 1 = 15
//   operand rows, 2 × 46 + 7 = 99 occurrences; (0,1): 12 + 2 + 2 = 16 and 92 + 14 = 106. At a
//   lowered 91 the second child's fourth predicate stops before its last param.
// - The restrictions item [[[0],0,[[0]]],[[1],0,[[1]]]] keeps L alone for one and R alone for two:
//   one use per entry, two in all.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, bs, clean, hex, int, sha, tx, unhex } from "./hand.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { evaluationOf, expectedSpec, retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { accordTable, COLUMNS, slotOf, storesOf } from "./accord-fixture.ts";
import type { Vary } from "./rows-fixture.ts";
import { rootHex, valuePairHex, type Component, type Restriction } from "./invocation-fixture.ts";
import {
  a, CLAIMS_T, KEYS_T, keysHex, PARAMS as POINTED_PARAMS, POINTED, pointedUses, seenRows, whoHex, witnessRowHex, WITNESSES_T, type SeenRow,
} from "./pointed-fixture.ts";
import type { Decision } from "../src/program.ts";

export { a, ar, bs, clean, hex, int, sha, tx, unhex, CLAIMS_T, KEYS_T, POINTED, WITNESSES_T };

export const union = (a: string, b: string) => ar(tx("union"), a, b);
const v2 = (n: string) => X.field(X.field(X.row, "value"), n);
export const SHOWN_E = X.record(["role", v2("role")], ["target", v2("target")]);

// ---------------------------------------------------------------------------------------------
// Cite (§43)

export const POINTED_PIN = sha(POINTED);
export const POINT_IFACE = iface(POINTED_PARAMS, [decl.slot("u")], [port("claims", CLAIMS_T), port("witnesses", WITNESSES_T)]);
export const CITE_PARAMS = [
  decl.param("keys", "relation", KEYS_T), decl.param("who", "value", "06"), decl.param("x", "value", "01"), decl.param("y", "value", "01"),
];
export const callOf = (at: string, selected: readonly string[] = ["witnesses"]) => call("point",
  [arg("keys", "relation", opd("keys")), arg("who", "value", X.param("who")), arg("at", "value", X.param(at))], [src("u", "u")], selected);
export interface CiteOptions {
  readonly one?: string;
  readonly two?: string;
  readonly both?: string;
  readonly shown?: string;
  readonly params?: readonly string[];
  readonly imports?: readonly string[];
  readonly after?: readonly string[];
  readonly outputs?: readonly string[];
}
export const BOTH = union(opd("one", "witnesses"), opd("two", "witnesses"));
export const CITE_OUTPUTS = [decl.out("claims", CLAIMS_T, opd("shown", "rows")), decl.out("witnesses", WITNESSES_T, opd("both", "rows"))];
export function cite(o: CiteOptions = {}): string {
  return clean(program({
    params: o.params ?? CITE_PARAMS, slots: [decl.slot("u")], imports: o.imports ?? [imp("point", POINTED_PIN, POINT_IFACE)],
    instructions: [
      decl.ins("one", o.one ?? callOf("x")),
      decl.ins("two", o.two ?? callOf("y")),
      decl.ins("both", o.both ?? BOTH),
      decl.ins("shown", o.shown ?? I_.project(opd("both", "rows"), SHOWN_E)),
      ...(o.after ?? []),
    ],
    outputs: o.outputs ?? CITE_OUTPUTS,
  }));
}
export const CITE = cite();
export const CITE_PIN = [810, "1bb7a8bb11ccbe376366a9a49750432200fcf9b20d87c43381290647b26a11f0"] as const;
export const CITE_FILE = readFileSync(new URL("../../vectors/alg2/cite.cbor", import.meta.url)).toString("hex");
/** §43's restrictions: slot 0 at call path [0] keeps component 0, at [1] component 1. */
export const RESTRICTIONS: readonly Restriction[] = [[[0], 0, [[0]]], [[1], 0, [[1]]]];

// ---------------------------------------------------------------------------------------------
// The hand model of one pair

export const PAIRS: readonly (readonly [number, number])[] = Array.from({ length: 25 }, (_, i) => [Math.floor(i / 5), i % 5] as const);
/** The seen position the child keeps for authored position n, or null. */
export function keptSeen(n: number): number | null {
  const i = seenRows().findIndex((r) => r.position === n);
  return i < 0 ? null : i;
}
export interface BothRow { readonly seen: number; readonly row: SeenRow; readonly roles: [ordinal: 0 | 1, position: number][] }
export interface CiteModel {
  readonly x: number;
  readonly y: number;
  /** Each child's kept seen position, or null. */
  readonly one: number | null;
  readonly two: number | null;
  readonly both: BothRow[];
  /** shown.rows: {role, target} in typed order with contributors in both. */
  readonly claims: { readonly role: string; readonly target: string; readonly contributors: number[] }[];
  readonly comparisons: number;
}
/** Text order of the model: UTF-8 octets. Targets compare as their pair hex here only between equal roles. */
const textOrder = (p: string, q: string) => Buffer.compare(Buffer.from(p, "utf8"), Buffer.from(q, "utf8"));
export function citeModel(x: number, y: number): CiteModel {
  const seen = seenRows();
  const one = keptSeen(x);
  const two = keptSeen(y);
  // Seen order is the witness order: merge two sorted lists of at most one seen position each.
  const both: BothRow[] = [];
  let comparisons = 0;
  if (one !== null && two !== null) {
    comparisons = 1;
    if (one === two) both.push({ seen: one, row: seen[one]!, roles: [[0, 0], [1, 0]] });
    else if (one < two) both.push({ seen: one, row: seen[one]!, roles: [[0, 0]] }, { seen: two, row: seen[two]!, roles: [[1, 0]] });
    else both.push({ seen: two, row: seen[two]!, roles: [[1, 0]] }, { seen: one, row: seen[one]!, roles: [[0, 0]] });
  } else if (one !== null) both.push({ seen: one, row: seen[one]!, roles: [[0, 0]] });
  else if (two !== null) both.push({ seen: two, row: seen[two]!, roles: [[1, 0]] });
  const claims: { role: string; target: string; contributors: number[] }[] = [];
  both.forEach((b, k) => {
    const prior = claims.find((c) => c.role === b.row.role && c.target === b.row.target);
    if (prior !== undefined) prior.contributors.push(k);
    else claims.push({ role: b.row.role, target: b.row.target, contributors: [k] });
  });
  // Records compare role, then target (01 §1). Targets here are Ref(f) and Occurrence(f, 0): a Target
  // compares its variant code first (06 Ref before 09 Occurrence); two different targets of one code
  // never meet in these runs.
  const code = (t: string) => parseInt(clean(t).slice(2, 4), 16);
  claims.sort((p, q) => textOrder(p.role, q.role) || code(p.target) - code(q.target) ||
    (p.target === q.target ? 0 : assert.fail("two targets of one code")));
  return { x, y, one, two, both, claims, comparisons };
}
export const claimsHex = (m: CiteModel) => ar(CLAIMS_T, ar(...m.claims.map((c) => ar(tx(c.role), c.target))));
export const witnessesHex = (m: CiteModel) => ar(WITNESSES_T, ar(...m.both.map((b) => witnessRowHex(b.row))));

// ---------------------------------------------------------------------------------------------
// Running, retaining and verifying

export const numHex = (n: number) => ar("01", ar(int(n), int(1)));
export interface CiteRun {
  readonly x?: number;
  readonly y?: number;
  readonly program?: string;
  readonly children?: readonly string[];
  readonly S?: "LR" | "RL";
  readonly vary?: Vary;
  readonly restrictions?: readonly Restriction[];
  readonly decide?: (d: Decision) => boolean;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export const argHexesOf = (o: CiteRun = {}) => [keysHex(), whoHex("a"), numHex(o.x ?? 0), numHex(o.y ?? 1)];
export const ARG_NAMES = ["keys", "who", "x", "y"] as const;
export function citeInputs(o: CiteRun = {}): RetainInputs {
  const stores = storesOf(o.vary);
  const args = argHexesOf(o);
  return {
    selection: () => selectionOf(o.program ?? CITE, o.children ?? [POINTED]),
    args: () => ARG_NAMES.map((name, i) => [name, valueOf(args[i]!)] as const),
    answers: o.answers ?? ["claims"],
    candidates: o.candidates ?? ["witnesses"],
    table: (log) => accordTable(stores, log as never),
    assignments: [["u", slotOf(o.S)]],
    ...(o.restrictions === undefined ? {} : { restrictions: o.restrictions as never }),
    ...(o.decide === undefined ? {} : { decide: o.decide }),
  };
}
export const citeRun = (o: CiteRun = {}): Retained => retain(citeInputs(o));

/** The invocation by the hand root encoder: four arguments, claims (0), witnesses (1), slot u, restrictions. */
export function handInvocation(o: CiteRun = {}): string {
  // No cutoffs on either column (§22).
  const comp = (j: number): Component => {
    const c = COLUMNS[j]!;
    assert.equal(c.cutoffs.length, 0);
    return [c.name, hex(c.source), hex(c.boundary), [], [hex(c.trust.authority), hex(c.trust.choice)]];
  };
  return rootHex({
    pin: sha(o.program ?? CITE), publications: [], args: argHexesOf(o).map((h) => valuePairHex(valueOf(h))), outputs: [0], candidates: [1],
    level: "replay", at: null, batch: false, slots: [slotOf(o.S).map(comp)], restrictions: o.restrictions ?? [],
  });
}
/** The two requests every run demands: pointers(a) at L and at R with their stipulated evidence. */
export const handEvaluation = (invocation: string) =>
  evaluationOf(expectedSpec({ invocation: sha(invocation), revisions: [["L", "01"], ["R", "01"]], uses: pointedUses() }));

/** Verify with every original route closed, on the recipient's own (L,R) holdings. */
export function verifyCite(claim: Claim, o: CiteRun = {}, recipient?: Recipient): Verified {
  const stores = storesOf(o.vary);
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...citeInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}

export { a as A_REF, COLUMNS, slotOf };
