// Hand fixtures for slice 3.57 (docs/alg2/3-57-occurrences.md): Pointed of vectors/alg2/replay.md §39
// and its conjunction control, run on the two stores of §22 (./accord-fixture.ts and
// ./rows-fixture.ts), with an independent hand model of the nine questions. Every program item is
// assembled here by the hand encoders of ./hand.ts and ./policy-fixture.ts from the notation that §39
// prints. The model reads only the fixture data (a's four pointers of discovery §8) and never calls
// witness code.
//
// Derivations recorded for the Rust export (private controls of this slice):
//
// - pointers(a) at L and at R each answer all four pointers of a. The rows {key {ref a}, value
//   Pointer} compare by key (equal), then the Pointer by context, position, ref, role and target, so
//   the three context-None pointers come first by position (0, 1, 3), then the quotes pointer with
//   Some("c") at position 2: seen positions 0, 1, 2, 3 hold authored positions 0, 1, 3, 2. Each union
//   row has two copies, L then R.
// - kept keeps row i iff Some((a, i's position)) = occurrence(who, at). For who = a and at = 0, 1, 2,
//   3 exactly the seen row 0, 1, 3, 2 is kept; at = 4 and U form Some(a,4) and Some(a,U), equal to no
//   row; −1 and 3/2 form None, which never equals the always-present left Some; who = f forms
//   Some(f,0), and every left Ref is a, so no row is kept and nothing about f is asked.
// - shown projects to {role, target}: (uses, Ref(f)) for authored 0 and 1, (quotes, Ref(f)) for 2,
//   (uses, Occurrence(f,0)) for 3. Answers: four distinct (the two uses Ref rows agree, and none).
// - The conjunction control compares row.value.ref = who and then row.value.position = at with `and`.
//   For a Ref other than a the left eq is false and the right is skipped. Both predicates keep exactly
//   the same rows for every one of the nine questions, so Answer and Candidates are unchanged.
// - Work (evidence 4). Each predicate run executes eq, occurrence, field, field, row, field, field,
//   row, occurrence, param, param: 11; four rows 44. shown executes record + 2 × (field, field, row) =
//   7 per kept row. The left Some is 4 constructed nodes (two type nodes, Some, Occurrence); the right
//   is Some (4) or None (3): 32 at at = 0 or 4, 28 at −1. Each eq compares once. Option against Option:
//   one component, and when both are Some one more for the Occurrence, which compares 32 Ref octets
//   (equal Refs, every position) and charges width max(1, 1) = 1: at 0 and 4, 8 components, 128
//   octets and 4 width units; at −1, 4 components and nothing else.
// - Allowance of 43 at (a,4): rows 0–2 spend 33; row 3 spends eq, occurrence and the six of the left
//   operand (41), constructs its left Some (28 nodes in all), then occurrence (42) and param who (43);
//   param at is the 44th occurrence and stops. At 44 the right Some forms: 32 nodes.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, author, bs, clean, hex, int, J, K, sha, tg, tx, unhex } from "./hand.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { coveredUse, evaluationOf, expectedSpec, handRoot, retain, valueOf, type RetainInputs, type Retained, type Use } from "./retain-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { accordTable, COLUMNS, slotOf, storesOf } from "./accord-fixture.ts";
import { L0, pointerOrder, pointersAt, qPtr, R0, REF, SPEC, stipulated, type Holdings, type Vary } from "./rows-fixture.ts";
import { POINTER_T, REF_KEY_T } from "./hand.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";

export { ar, bs, clean, hex, int, sha, tg, tx, unhex, REF, POINTER_T, REF_KEY_T };

export const a = REF.a!;
export const f = REF.f!;
export const U = (1n << 64n) + 1n;

// ---------------------------------------------------------------------------------------------
// Pointed (§39)

export const KEYS_T = ar("0d", REF_KEY_T);
export const CLAIMS_T = ar("0d", ar("0e", ar(ar(tx("role"), "02"), ar(tx("target"), "0a"))));
export const WITNESSES_T = ar("0d", ar("0e", ar(ar(tx("key"), REF_KEY_T), ar(tx("value"), POINTER_T))));
const v2 = (n: string) => X.field(X.field(X.row, "value"), n);
/** §39's where predicate. */
export const PREDICATE = X.bin("eq", X.bin("occurrence", v2("ref"), v2("position")), X.bin("occurrence", X.param("who"), X.param("at")));
/** The conjunction control: row.value.ref = who and row.value.position = at, in that order. */
export const CONJUNCTION = X.bin("and", X.bin("eq", v2("ref"), X.param("who")), X.bin("eq", v2("position"), X.param("at")));
export const PARAMS = [decl.param("keys", "relation", KEYS_T), decl.param("who", "value", "06"), decl.param("at", "value", "01")];
export interface PointedOptions { readonly predicate?: string; readonly after?: readonly string[] }
export function pointed(o: PointedOptions = {}): string {
  return clean(program({
    params: PARAMS, slots: [decl.slot("u")], imports: [],
    instructions: [
      decl.ins("seen", I_.read("u", "pointers", opd("keys"))),
      decl.ins("kept", I_.where(opd("seen", "rows"), o.predicate ?? PREDICATE)),
      decl.ins("shown", I_.project(opd("kept", "rows"), X.record(["role", v2("role")], ["target", v2("target")]))),
      ...(o.after ?? []),
    ],
    outputs: [decl.out("claims", CLAIMS_T, opd("shown", "rows")), decl.out("witnesses", WITNESSES_T, opd("kept", "rows"))],
  }));
}
export const POINTED = pointed();
export const POINTED_PIN = [510, "df020ebc2def72e4ea820b383d086e678540f0cbd2840822a61ac7a08befae29"] as const;
export const POINTED_FILE = readFileSync(new URL("../../vectors/alg2/pointed.cbor", import.meta.url)).toString("hex");
export const CONJUNCTION_PROGRAM = pointed({ predicate: CONJUNCTION });
export const CONJUNCTION_PIN = [495, "2ef527a667e0f5ece96a15a4f95e3d7c11253b51ae0ebbdc27d3d585ebde353a"] as const;

// ---------------------------------------------------------------------------------------------
// The nine questions

export interface Rat { readonly n: bigint; readonly d: bigint }
export interface Question { readonly who: "a" | "f"; readonly at: Rat }
const q = (who: "a" | "f", n: bigint | number, d: bigint | number = 1): Question => ({ who, at: { n: BigInt(n), d: BigInt(d) } });
/** §39's table in order. */
export const QUESTIONS: readonly Question[] = [q("a", 0), q("a", 1), q("a", 2), q("a", 3), q("a", 4), q("a", -1), q("a", 3, 2), q("a", U), q("f", 0)];
export const label = (x: Question) => `${x.who} ${x.at.d === 1n ? x.at.n === U ? "U" : String(x.at.n) : `${x.at.n}/${x.at.d}`}`;

export const keysHex = () => ar(KEYS_T, ar(ar(bs(a))));
export const whoHex = (who: "a" | "f") => ar("06", bs(REF[who]!));
export const atHex = (at: Rat) => ar("01", ar(int(at.n), int(at.d)));
export const argHexes = (x: Question) => [keysHex(), whoHex(x.who), atHex(x.at)];
export const PARAM_NAMES = ["keys", "who", "at"] as const;

// ---------------------------------------------------------------------------------------------
// The hand model

/** One row of pointers(a)'s union in seen order: authored position, role, target (hex) and context. */
export interface SeenRow { readonly position: number; readonly role: string; readonly target: string; readonly ctx: string | null }
export function seenRows(): SeenRow[] {
  return SPEC.a!.pointers.map(([role, target, ctx], position) => ({ position, role, target: clean(target), ctx }))
    .sort((x, y) => pointerOrder({ pos: x.position, ctx: x.ctx }, { pos: y.position, ctx: y.ctx }));
}
/** The right operand of a question: Some((who, n)) for a nonnegative integer, else None. */
export const rightOf = (x: Question): readonly [string, bigint] | null => (x.at.d === 1n && x.at.n >= 0n ? [REF[x.who]!, x.at.n] : null);
export interface PointedModel {
  readonly seen: SeenRow[];
  /** The decision on each seen row. */
  readonly decisions: boolean[];
  /** kept.rows as seen positions. */
  readonly kept: number[];
  /** shown.rows: {role, target} with the kept contributors, in typed order. */
  readonly claims: { readonly role: string; readonly target: string; readonly contributors: number[] }[];
}
export function pointedModel(x: Question): PointedModel {
  const seen = seenRows();
  const right = rightOf(x);
  const decisions = seen.map((r) => right !== null && right[0] === a && BigInt(r.position) === right[1]);
  const kept = seen.flatMap((_, i) => (decisions[i] ? [i] : []));
  const claims: { role: string; target: string; contributors: number[] }[] = [];
  kept.forEach((i, k) => {
    const r = seen[i]!;
    const prior = claims.find((c) => c.role === r.role && c.target === r.target);
    if (prior !== undefined) prior.contributors.push(k);
    else claims.push({ role: r.role, target: r.target, contributors: [k] });
  });
  return { seen, decisions, kept, claims };
}

/** The pointer row {key {ref a}, value Pointer} of a seen row, payload hex. */
export const witnessRowHex = (r: SeenRow) =>
  ar(ar(bs(a)), ar(r.ctx === null ? ar() : ar(tx(r.ctx)), ar(int(r.position), "01"), bs(a), tx(r.role), r.target));
export const claimsHex = (m: PointedModel) => ar(CLAIMS_T, ar(...m.claims.map((c) => ar(tx(c.role), c.target))));
export const witnessesHex = (m: PointedModel) => ar(WITNESSES_T, ar(...m.kept.map((i) => witnessRowHex(m.seen[i]!))));

// ---------------------------------------------------------------------------------------------
// Running, retaining and verifying

export interface PointedRun {
  readonly question?: Question;
  readonly program?: string;
  readonly S?: "LR" | "RL";
  readonly vary?: Vary;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export function pointedInputs(o: PointedRun = {}): RetainInputs {
  const stores = storesOf(o.vary);
  const args = argHexes(o.question ?? QUESTIONS[0]!);
  return {
    selection: () => selectionOf(o.program ?? POINTED, []),
    args: () => PARAM_NAMES.map((name, i) => [name, valueOf(args[i]!)] as const),
    answers: o.answers ?? ["claims"],
    candidates: o.candidates ?? ["witnesses"],
    table: (log) => accordTable(stores, log as never),
    assignments: [["u", slotOf(o.S)]],
  };
}
export const pointedRun = (o: PointedRun = {}): Retained => retain(pointedInputs(o));

export interface Items6 { answer: string; candidates: string; invocation: string; evaluation: string; basis: string; replay: string }
export function itemsOf(p: Retained): Items6 {
  const r = p.r;
  assert.ok(r.outcome.ok, `a success, not ${r.outcome.ok ? "" : `${r.outcome.reason} ${JSON.stringify(r.outcome.site)}`}`);
  const local = encodeObservation(r.outcome.observation);
  return {
    answer: hex(resultBytes(projectResult(local))), candidates: hex(resultBytes(local)),
    invocation: hex(rootBindingBytes(replayRecordRoot(r.record!))), evaluation: hex(replayItemBytes(replayRecordEvaluation(r.record!))),
    basis: hex(basisBytes(r.basis!)), replay: hex(replayItemBytes(replayRecordReplay(r.record!))),
  };
}
export const claimOfItems = (x: Items6): Claim => ({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation });

/** Verify with every original route closed, on the recipient's own (L,R) holdings, possibly changed. */
export function verifyPointed(claim: Claim, o: PointedRun = {}, recipient?: Recipient): Verified {
  const stores = storesOf(o.vary);
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...pointedInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}

/** The invocation by the hand root encoder: three arguments, claims (output 0), witnesses (1), slot u. */
export const handInvocation = (o: PointedRun = {}) => handRoot({
  program: o.program ?? POINTED, args: argHexes(o.question ?? QUESTIONS[0]!).map(valueOf), outputs: [0], candidates: [1], at: null, columns: COLUMNS,
  slots: [slotOf(o.S)],
});
/** The two uses every question demands: pointers(a) at L and at R, each with its stipulated evidence. */
export function pointedUses(): Use[] {
  return ([["L", L0], ["R", R0]] as [string, Holdings][]).map(([name, h]) => {
    const question = qPtr(h, a);
    const ev = stipulated(question, pointersAt(h, "a").resp);
    return coveredUse(name, question, { o: ev.o, z: ev.z, po: author(ev.o), pz: author(ev.z) } as never);
  });
}
export const handEvaluation = (invocation: string) =>
  evaluationOf(expectedSpec({ invocation: sha(invocation), revisions: [["L", "01"], ["R", "01"]], uses: pointedUses() }));
export const handReplay = (evaluation: string, basis: string) =>
  ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(evaluation)), bs(sha(basis)));

export { J, K };
/** Concatenate without framing: [octets, distinct, SHA-256]. */
export function column(items: readonly string[]): readonly [number, number, string] {
  const all = items.map(clean).join("");
  return [unhex(all).length, new Set(items.map(clean)).size, sha(all)];
}
export const sized = (h: string) => [unhex(h).length, sha(h)] as const;
