// Hand fixtures for slice 3.56 (docs/alg2/3-56-reference-prefixes.md): Series of vectors/alg2/replay.md
// §36, its static edits and valid controls, the 40 runs over masks 0–3 and ten stems, and an
// independent hand model of every row, position and decision. Every program item is assembled here by
// the hand encoders of ./hand.ts and ./policy-fixture.ts from the notation that §36 prints. The model
// orders Text by its own UTF-8 octets (Buffer.compare), tests prefixes on scalar arrays
// (Array.from), and never calls witness code.
//
// Derivations recorded for the Rust export (private controls of this slice):
//
// - refs is Set({asset External}) and External orders by scheme, locator, then version (01 §1). The
//   eight inputs of the §36 table are already in that order: "" < "lab" < "other", and under lab the
//   locators "" < "é/A" (65 cc 81) < "é/A" (c3 a9) < "é/🧪" (c3 a9 2f f0) < "🧪/A" (f0 9f).
// - parts projects to {locator, scheme, version}, ordered by locator first. At mask 3 the eight rows
//   are distinct and come from refs positions 0,1,2,3,4,7,5,6 ("é/A" under other sorts after the two
//   lab rows of é/A and before "é/🧪").
// - kept keeps a row iff scheme = "lab" and prefix(locator, stem). names projects to {locator}, so
//   equal locators coalesce: with stem "é/A" at mask 3 the kept rows are parts 3 (v1) and 4 (v2), one
//   locator with two contributors, positions 01 02 00 03 03 01 04 04.
// - Stems "e" and "é" select only the decomposed spelling (its first scalar is U+0065); "é" and
//   "é/" select the three é/… rows; "É", "🧫" and "é/AB" none; "🧪" the one 🧪/A row; "" every lab
//   row, the empty locator included.
// - Work (evidence 4). parts runs record + 3 × (field, field, row) = 10 occurrences per row; kept 9
//   per lab row (if, eq, field, row, literal, prefix, field, row, param) and 6 per other row (if, the
//   four of eq, literal); names 3 per kept row. Mask 3, stem "é/A": 8 × 10 + 6 × 9 + 2 × 6 + 2 × 3 =
//   152. Operand rows 8 + 8 + 2 = 18. Result nodes: Set(Record{3 Text}) has 5 type nodes, each row 4
//   payload nodes and the Set one more: parts 5 + 1 + 32 = 38, kept 5 + 1 + 8 = 14, names 3 + 1 + 2 =
//   6 (one coalesced row). Octets of the eight predicates: scheme "" 0, "lab" 6 × 6, "other" vs "lab"
//   o/l 1 + 1 = 38; locator against "é/A": "" 0, "é/A" e/é 1 + 2 = 3, "é/A" 2 × 4 twice, "é/🧪"
//   2 × 3 + 4 + 1 = 11, "🧪/A" 4 + 2 = 6: 36. 74 in all, 14 comparisons (8 eq, 6 prefix).

import assert from "node:assert/strict";
import { ar, bs, clean, hex, sha, tx, unhex } from "./hand.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { emptyContext, handRoot, retain, valueOf, evaluationOf, expectedSpec, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import type { Value } from "../src/value.ts";

export { ar, bs, clean, hex, sha, tx, unhex, valueOf, emptyContext };

// ---------------------------------------------------------------------------------------------
// Series (§36)

export const EXT_T = "08";
export const REFS_T = ar("0d", ar("0e", ar(ar(tx("asset"), EXT_T))));
export const TEXT_T = "02";
const field3 = ["locator", "scheme", "version"] as const;
export const PARTS_T = ar("0d", ar("0e", ar(...field3.map((n) => ar(tx(n), TEXT_T)))));
export const NAMES_T = ar("0d", ar("0e", ar(ar(tx("locator"), TEXT_T))));
export const row = X.row;
export const f1 = (n: string) => X.field(row, n);
export const asset = (n: string | number) => X.field(f1("asset"), n);
export const LAB = X.literal(TEXT_T, tx("lab"));
export const FALSE = X.literal("00", "f4");
export const TRUE = X.literal("00", "f5");
export const STEM = X.param("stem");
export const PREFIX = (e: string, f: string) => X.bin("prefix", e, f);
/** The where predicate of §36. */
export const PREDICATE = (o: { prefix?: string; scheme?: string } = {}) =>
  X.if(X.bin("eq", o.scheme ?? f1("scheme"), LAB), o.prefix ?? PREFIX(f1("locator"), STEM), FALSE);
/** parts: the record {locator, scheme, version}, each by that name from row.asset. */
export const PARTS_RECORD = (o: { locator?: string; scheme?: string; version?: string } = {}) =>
  X.record(["locator", o.locator ?? asset("locator")], ["scheme", o.scheme ?? asset("scheme")], ["version", o.version ?? asset("version")]);

export interface SeriesOptions {
  readonly parts?: string;
  readonly predicate?: string;
  readonly after?: readonly string[];
  readonly params?: readonly string[];
  readonly imports?: readonly string[];
  readonly instructions?: readonly string[];
  readonly outputs?: readonly string[];
}
export const PARAMS = [decl.param("refs", "relation", REFS_T), decl.param("stem", "value", TEXT_T)];
export const PARTS = (o: SeriesOptions = {}) => decl.ins("parts", I_.project(opd("refs"), o.parts ?? PARTS_RECORD()));
export const KEPT = (o: SeriesOptions = {}, name = "kept") => decl.ins(name, I_.where(opd("parts", "rows"), o.predicate ?? PREDICATE()));
export const NAMES = decl.ins("names", I_.project(opd("kept", "rows"), X.record(["locator", f1("locator")])));
export const OUTPUTS = [decl.out("locators", NAMES_T, opd("names", "rows")), decl.out("versions", PARTS_T, opd("kept", "rows"))];
export function series(o: SeriesOptions = {}): string {
  return clean(program({
    params: o.params ?? PARAMS, imports: o.imports ?? [],
    instructions: o.instructions ?? [PARTS(o), KEPT(o), NAMES, ...(o.after ?? [])], outputs: o.outputs ?? OUTPUTS,
  }));
}
export const SERIES = series();
export const SERIES_PIN = [508, "5b95fa3a085a36fd50536e98d81fa33c693f5978e5726422a753f5e6a108b2a3"] as const;

// ---------------------------------------------------------------------------------------------
// Inputs, masks and stems

export const E_ACUTE = "é";
export const DECOMPOSED = "é";
export const FLASK = "\u{1F9EA}";
export const DISH = "\u{1F9EB}";
/** [scheme, locator, version, include]: "always" or the mask bit. */
export const INPUTS: readonly (readonly [string, string, string, "always" | 0 | 1])[] = [
  ["", "", "", "always"],
  ["lab", "", "", "always"],
  ["lab", `${DECOMPOSED}/A`, "v1", "always"],
  ["lab", `${E_ACUTE}/A`, "v1", 0],
  ["lab", `${E_ACUTE}/A`, "v2", 1],
  ["lab", `${E_ACUTE}/${FLASK}`, "", "always"],
  ["lab", `${FLASK}/A`, "v9", "always"],
  ["other", `${E_ACUTE}/A`, "v1", "always"],
];
export const STEMS: readonly string[] = ["", "e", DECOMPOSED, E_ACUTE, `${E_ACUTE}/`, `${E_ACUTE}/A`, `${E_ACUTE}/AB`, "É", FLASK, DISH];
export type Asset = readonly [scheme: string, locator: string, version: string];
/** The refs of a mask, renumbered from zero in table order. */
export const refsAt = (mask: number): Asset[] =>
  INPUTS.filter(([, , , inc]) => inc === "always" || (mask & (1 << inc)) !== 0).map(([s, l, v]) => [s, l, v] as const);

// The hand model's own order: unsigned UTF-8 octets, then the shorter first.
const u8 = (s: string) => Buffer.from(s, "utf8");
export const textOrder = (a: string, b: string) => Buffer.compare(u8(a), u8(b));
const tupleOrder = (a: readonly string[], b: readonly string[]) => {
  for (let i = 0; i < a.length; i += 1) {
    const c = textOrder(a[i]!, b[i]!);
    if (c !== 0) return c;
  }
  return 0;
};
/** Scalar sequence prefix: F's scalars begin E's. */
export const scalarPrefix = (e: string, f: string) => {
  const x = Array.from(e);
  const y = Array.from(f);
  return y.length <= x.length && y.every((c, i) => c === x[i]);
};

/** One supplied refs relation, its rows in External order. */
export const refsHex = (rows: readonly Asset[]) => {
  const sorted = [...rows].sort(tupleOrder);
  assert.deepEqual(sorted, rows, "the table order is the typed order");
  return ar(REFS_T, ar(...rows.map(([s, l, v]) => ar(ar(tx(s), tx(l), tx(v))))));
};
export const stemHex = (stem: string) => ar(TEXT_T, tx(stem));

// ---------------------------------------------------------------------------------------------
// The hand model of one run

export interface PartsRow { readonly locator: string; readonly scheme: string; readonly version: string; readonly refs: number }
export interface SeriesModel {
  readonly refs: Asset[];
  /** parts.rows in result order, each with its refs position (all distinct here). */
  readonly parts: PartsRow[];
  /** The where decision of each parts row. */
  readonly decisions: boolean[];
  /** kept.rows in result order as parts positions. */
  readonly kept: number[];
  /** names.rows: each locator with its contributing kept positions, ascending. */
  readonly names: { readonly locator: string; readonly contributors: number[] }[];
  /** §36's position octets of this run. */
  readonly positions: number[];
}
export function seriesModel(mask: number, stem: string, o: { reversed?: boolean } = {}): SeriesModel {
  const refs = refsAt(mask);
  const byRecord = (x: PartsRow, y: PartsRow) => tupleOrder([x.locator, x.scheme, x.version], [y.locator, y.scheme, y.version]);
  const projected = refs.map(([scheme, locator, version], i) => ({ locator, scheme, version, refs: i })).sort(byRecord);
  // No two refs give the same record here, so no row coalesces in parts.
  for (let i = 1; i < projected.length; i += 1) assert.notEqual(byRecord(projected[i - 1]!, projected[i]!), 0);
  const decisions = projected.map((p) => p.scheme === "lab" && (o.reversed ? scalarPrefix(stem, p.locator) : scalarPrefix(p.locator, stem)));
  const kept = projected.flatMap((_, i) => (decisions[i] ? [i] : []));
  const names: { locator: string; contributors: number[] }[] = [];
  kept.forEach((p, k) => {
    const locator = projected[p]!.locator;
    const prior = names.find((n) => n.locator === locator);
    if (prior !== undefined) prior.contributors.push(k);
    else names.push({ locator, contributors: [k] });
  });
  names.sort((x, y) => textOrder(x.locator, y.locator));
  const positions = [names.length];
  for (const n of names) {
    positions.push(n.contributors.length);
    for (const k of n.contributors) positions.push(k, kept[k]!, projected[kept[k]!]!.refs);
  }
  return { refs, parts: projected, decisions, kept, names, positions };
}

/** The 40 runs: masks 0–3 outermost, stems in order. */
export const RUNS: readonly (readonly [number, string])[] = [0, 1, 2, 3].flatMap((mask) => STEMS.map((stem) => [mask, stem] as const));

// ---------------------------------------------------------------------------------------------
// Running, retaining and verifying

export interface SeriesRun {
  readonly mask?: number;
  readonly stem?: string;
  readonly program?: string;
  /** Leave stem out of the arguments. */
  readonly withoutStem?: boolean;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export const argsOf = (o: SeriesRun = {}): [string, Value][] => {
  const out: [string, Value][] = [["refs", valueOf(refsHex(refsAt(o.mask ?? 3)))]];
  if (!o.withoutStem) out.push(["stem", valueOf(stemHex(o.stem ?? `${E_ACUTE}/A`))]);
  return out;
};
/** A table that fails the test if any route is touched: Series has no slots. */
export function seriesInputs(o: SeriesRun = {}): RetainInputs {
  const program = o.program ?? SERIES;
  return {
    selection: () => selectionOf(program, []),
    args: () => argsOf(o),
    answers: o.answers ?? ["locators"],
    candidates: o.candidates ?? ["versions"],
    table: () => [],
    assignments: [],
  };
}
export const seriesRun = (o: SeriesRun = {}): Retained => retain(seriesInputs(o));

/** The six items of one retained success, hex. */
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

/** The root invocation by the hand root encoder: two arguments, locators (output 0), versions (1), no slots. */
export const handInvocation = (o: SeriesRun = {}) => handRoot({
  program: o.program ?? SERIES, args: argsOf(o).map(([, v]) => v), outputs: [0], candidates: [1], at: null, columns: [], slots: [],
});
/** The evaluation by hand: no revisions, the empty context, no requests and no authentications. */
export const handEvaluation = (invocation: string) => evaluationOf(expectedSpec({ invocation: sha(invocation), revisions: [], uses: [] }));
export const handReplay = (evaluation: string, basis: string) =>
  ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(evaluation)), bs(sha(basis)));

/** Offline verification: no roster, no body and no answer may be asked for. */
export function verifySeries(claim: Claim, o: SeriesRun = {}, recipient?: Recipient): Verified {
  const r: Recipient = recipient ?? { ...seriesInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  const v = verifyClaim(claim, r, {
    rosters: () => { throw new Error("a roster was asked for"); },
    bodies: () => { throw new Error("a body was asked for"); },
    held: () => { throw new Error("an answer was asked for"); },
  });
  assert.deepEqual(v.log, [], "no store callback ran");
  return v;
}

/** Concatenate without framing: [octets, distinct, SHA-256]. */
export function column(items: readonly string[]): readonly [number, number, string] {
  const all = items.map(clean).join("");
  return [unhex(all).length, new Set(items.map(clean)).size, sha(all)];
}
export const sized = (h: string) => [unhex(h).length, sha(h)] as const;
