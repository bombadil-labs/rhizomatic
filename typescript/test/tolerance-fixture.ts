// Hand fixtures for slice 4.28 (docs/alg2/4-28-tolerance.md): Tolerance of vectors/alg2/replay.md §56
// and its Set edit, rebuilt from the notation that §56 prints by the hand encoders of ./hand.ts and
// ./policy-fixture.ts, and an independent exact model of every intermediate row, decision, position
// and retained item. The model reads only §19's table of relations.md and §56's prose. It computes
// with BigInt fractions, orders by chapter 01 by hand (Text by UTF-8 octets, Number by value, None
// before Some) and never calls the witness.
//
// Derivation, for the Rust export. u = 1/50, ε = 2⁻⁶⁰, T = 2⁶⁴ µs.
//   raw      id order a…i at 0…8. a–h: (T, T + 1000·ms, Number(seconds)); i: (T, T + 10⁶, Text "1").
//            Time is an exact integer, so T is the bignum c2 49 01 00…00 and end − start is 1000·ms.
//   numeric  is(Number) holds at 0…7 and fails at 8. Kept [0…7]: i never reaches an extract.
//   opened   extract gives Some at all eight, one row each: ranges [j, j+1].
//   readings (end − start)/1000 = ms. §19's Input, one row from each opened row in id order.
//   diff     B = ms/1000 is 1 for a–e, 0 for f and g, 2 for h. D = seconds − B: a −u, b 0, c u, d u+ε,
//            e −u−ε, f 0, g 1, h 2u (51/25 − 2 = 1/25). margin = B/50: u, 0 or 2u. relative = D/B:
//            None exactly when B = 0 (f and g); b Some(0); h Some(u).
//            Order by delta, then id: e, a, b, f, c, d, h, g from readings [4, 0, 1, 5, 2, 3, 7, 6].
//   kept     Inclusive 0 < M, −M ≤ D ≤ M: a, b, c, h at diff [1, 2, 4, 6]. Strict 0 < M, −M < D < M: b at [2].
//            f fails the first gate in both although D = 0, since M = 0. a, c and h are the boundary.
//   shown    by id: (a, true), (b, false), (c, true), (h, true), or (b, false). In kept order those are
//            already the id orders, so shown j comes from kept j.
//   Set edit every V is the reading's own Number, so Set(Number, [V, V]) has one element from items 0
//            and 1 and the expansion has the same eight rows; the 0/1 arm of V is never chosen.
//
// Occurrences per input row, counting every visited node:
//   numeric  is, field 2, field sample, row: 4.
//   opened   extract, field 2, field sample, row: 4. Set edit: set 1 + 2 × (case 1 + those 4 + local 1) = 13.
//   readings record 1; id field field row 3; ms: mul, sub, 2 × (field, field, field, row), literal 11;
//            seconds field row 2: 17.
//   diff     B is mul, field, row, literal: 4. D is sub, field, row, B: 7. record 1, delta 7, id 2,
//            margin mul, B, literal 6, relative div, D, B 12: 28.
//   kept     and, gt, field, row, literal: 5 on every row. With M > 0 (six rows): if, param, and, the
//            comparison, add, 2 × (field, row), literal: 10. When the lower bound holds: comparison,
//            2 × (field, row): 5.
//            Inclusive a, b, c, d, h pass the lower bound: 8·5 + 6·10 + 5·5 = 125. Strict drops a: 120.
//   shown    record 1, id field row 2, ne, field, row, literal 4: 7.
// Totals Inclusive 9·4 + 8·4 + 8·17 + 8·28 + 125 + 4·7 = 581; Strict … + 120 + 1·7 = 555. The Set edit adds
// 8 × 9 = 72. Operand rows 9 + 8 + 8 + 8 + 8 + (4 or 1) = 45 or 42.

import { readFileSync } from "node:fs";
import type { Value } from "../src/value.ts";
import { ar, clean, hex, int, opt, rec, sha, tg, tx, unhex } from "./hand.ts";
import { basisHex, EMPTY_RECORD } from "./basis-fixture.ts";
import { rootHex, type Level } from "./invocation-fixture.ts";
import { decl, I_, opd, program, standalone, X } from "./policy-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { evaluationHex, replayHex } from "./replay-fixture.ts";
import { verifyClaim, type Verified } from "./reproduce-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { answerItem, candidatesItem, field, pair } from "./result-fixture.ts";
import { retain, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { numP, q, qadd, qcmp, type Q } from "./tally-fixture.ts";

export const TOLERANCE_FILE = hex(new Uint8Array(readFileSync(new URL("../../vectors/alg2/tolerance.cbor", import.meta.url))));
export const TOLERANCE_PIN = "fc4e672222af5fce34baa10d1793ee13da4f3968e21ab39567ac90b281e6a7dc";
export const EDIT_PIN = "5b4f4b3d2957fc2168eda4ee0c656a5115d3c84afc1d55fca39ef791666bd3fe";

// ---------------------------------------------------------------------------------------------
// Types and program syntax (05 §2, 11 §§1–3)

const set = (t: string) => ar("0d", t);
/** {id Text, sample (Time, Time, Target)} */
export const RAW_ROW = rec(["id", "02"], ["sample", ar("0f", ar("04", "04", "0a"))]);
export const RAW_T = set(RAW_ROW);
export const OPENED_T = set(rec(["left", RAW_ROW], ["value", "01"]));
export const READINGS_T = set(rec(["id", "02"], ["ms", "01"], ["seconds", "01"]));
export const DIFF_T = set(rec(["delta", "01"], ["id", "02"], ["margin", "01"], ["relative", opt("01")]));
export const SHOWN_T = set(rec(["id", "02"], ["offset", "00"]));

const num = (n: bigint | number, d: bigint | number = 1) => X.literal("01", numP(q(n, d)));
const at = (...path: (string | number)[]) => path.reduce<string>((e, s) => X.field(e, s), X.row);
const is1 = (e: string) => ar(tx("is"), "01", e);
const extract1 = (e: string) => ar(tx("extract"), "01", e);
const expand = (a: string, e: string) => ar(tx("expand"), a, e);
const sample2 = at("sample", 2);
const THOUSANDTH = num(1, 1000);
const B = X.bin("mul", at("ms"), THOUSANDTH);
const D = X.bin("sub", at("seconds"), B);
const M = at("margin");
const DX = at("delta");
const SUM = X.bin("add", DX, M);
/** V of the Set edit: case(extract(1, row.sample.2), 0, v, v). */
const V = X.kase(extract1(sample2), num(0), "v", X.local("v"));
export const EDIT_EXPANSION = ar(tx("set"), "01", ar(V, V));

export const programWith = (expansion: string) => clean(program({
  params: [decl.param("raw", "relation", RAW_T), decl.param("strict", "value", "00")],
  instructions: [
    decl.ins("numeric", I_.where(opd("raw"), is1(sample2))),
    decl.ins("opened", expand(opd("numeric", "rows"), expansion)),
    decl.ins("readings", I_.project(opd("opened", "rows"), X.record(
      ["id", at("left", "id")], ["ms", X.bin("mul", X.bin("sub", at("left", "sample", 1), at("left", "sample", 0)), THOUSANDTH)], ["seconds", at("value")],
    ))),
    decl.ins("diff", I_.project(opd("readings", "rows"), X.record(
      ["delta", D], ["id", at("id")], ["margin", X.bin("mul", B, num(1, 50))], ["relative", X.bin("div", D, B)],
    ))),
    decl.ins("kept", I_.where(opd("diff", "rows"), X.bin("and", X.bin("gt", M, num(0)), X.if(X.param("strict"),
      X.bin("and", X.bin("gt", SUM, num(0)), X.bin("lt", DX, M)), X.bin("and", X.bin("ge", SUM, num(0)), X.bin("le", DX, M)))))),
    decl.ins("shown", I_.project(opd("kept", "rows"), X.record(["id", at("id")], ["offset", X.bin("ne", DX, num(0))]))),
  ],
  outputs: [decl.out("within", SHOWN_T, opd("shown", "rows")), decl.out("differences", DIFF_T, opd("diff", "rows"))],
}));
export const TOLERANCE = programWith(extract1(sample2));
export const EDIT = programWith(EDIT_EXPANSION);
export const PROGRAMS = { original: TOLERANCE, edit: EDIT } as const;
export type Which = keyof typeof PROGRAMS;
export const POLICIES = { Inclusive: false, Strict: true } as const;
export type Policy = keyof typeof POLICIES;
export const LEVELS = ["answer", "candidates", "basis", "replay"] as const;

// ---------------------------------------------------------------------------------------------
// Supplied readings

export interface Raw {
  readonly id: string;
  readonly start: bigint;
  readonly end: bigint;
  /** A Number report, or the Text of a report that is not one. */
  readonly report: Q | string;
}
const T64 = 1n << 64n;
const EPSILON = q(1, 1n << 60n);
const NEG_EPSILON = q(-1, 1n << 60n);
const reading = (id: string, ms: number, seconds: Q): Raw => ({ id, start: T64, end: T64 + 1000n * BigInt(ms), report: seconds });
/** Rows a through h of relations §19, in id order. */
export const READINGS: readonly Raw[] = [
  reading("a", 1000, q(49, 50)), reading("b", 1000, q(1)), reading("c", 1000, q(51, 50)), reading("d", 1000, qadd(q(51, 50), EPSILON)),
  reading("e", 1000, qadd(q(49, 50), NEG_EPSILON)), reading("f", 0, q(0)), reading("g", 0, q(1)), reading("h", 2000, q(51, 25)),
];
export const iWith = (report: Q | string): Raw => ({ id: "i", start: T64, end: T64 + 1_000_000n, report });
export const SUPPLIED: readonly Raw[] = [...READINGS, iWith("1")];
/** §56's Changed: only i's Text. */
export const CHANGED: readonly Raw[] = [...READINGS, iWith("2")];

// ---------------------------------------------------------------------------------------------
// The model

const qmul = (x: Q, y: Q): Q => q(x.n * y.n, x.d * y.d);
const qneg = (x: Q): Q => q(-x.n, x.d);
const qdiv = (x: Q, y: Q): Q | null => (y.n === 0n ? null : q(x.n * y.d, x.d * y.n));
const ZERO = q(0);
const textOrder = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

export const rawP = (r: Raw) => ar(tx(r.id), ar(int(r.start), int(r.end), typeof r.report === "string" ? tg.text(r.report) : ar("01", int(r.report.n), int(r.report.d))));
/** One relation as a standalone value from its row payloads, in the order given. */
export const relation = (type: string, rows: readonly string[]) => clean(standalone(type, ar(...rows)));

export interface Diff { readonly delta: Q; readonly id: string; readonly margin: Q; readonly relative: Q | null }
const diffP = (r: Diff) => ar(numP(r.delta), tx(r.id), numP(r.margin), r.relative === null ? "80" : ar(numP(r.relative)));
export const diffRelation = (rows: readonly Diff[]) => relation(DIFF_T, rows.map(diffP));

/** One instruction: its rows' payloads in result order and the input position behind each one. */
export interface Step { readonly type: string; readonly rows: readonly string[]; readonly from: readonly number[]; readonly hex: string }
export interface Model {
  readonly raw: { readonly rows: readonly string[]; readonly hex: string };
  readonly numeric: Step & { readonly decisions: readonly boolean[] };
  readonly opened: Step;
  readonly readings: Step;
  readonly diff: Step & { readonly values: readonly Diff[] };
  readonly kept: Step & { readonly decisions: readonly boolean[] };
  readonly shown: Step;
  readonly occurrences: readonly number[];
  readonly operandRows: number;
}
const step = (type: string, rows: readonly string[], from: readonly number[]): Step => ({ type, rows: rows.map(clean), from, hex: relation(type, rows) });

export function model(supplied: readonly Raw[], policy: Policy, which: Which = "original"): Model {
  // Form the Set: one row per distinct reading. Ids are distinct here, so id order is row order.
  const raw = [...new Map(supplied.map((r) => [rawP(r), r])).values()].sort((x, y) => textOrder(x.id, y.id));
  if (new Set(raw.map((r) => r.id)).size !== raw.length) throw new Error("the model orders by id alone");
  const eligible = raw.map((r) => typeof r.report !== "string");
  const from = eligible.flatMap((ok, i) => (ok ? [i] : []));
  const n = from.map((i) => raw[i]!);
  const readings = n.map((r) => ({ id: r.id, ms: q(r.end - r.start, 1000), seconds: r.report as Q }));
  const diffs = readings.map((r, i) => {
    const b = qmul(r.ms, q(1, 1000));
    const delta = qadd(r.seconds, qneg(b));
    return { i, delta, id: r.id, margin: qmul(b, q(1, 50)), relative: qdiv(delta, b) };
  }).sort((x, y) => qcmp(x.delta, y.delta) || textOrder(x.id, y.id));
  const positive = diffs.map((d) => qcmp(d.margin, ZERO) > 0);
  const lower = diffs.map((d, k) => positive[k]! && (POLICIES[policy] ? qcmp(d.delta, qneg(d.margin)) > 0 : qcmp(d.delta, qneg(d.margin)) >= 0));
  const decisions = diffs.map((d, k) => lower[k]! && (POLICIES[policy] ? qcmp(d.delta, d.margin) < 0 : qcmp(d.delta, d.margin) <= 0));
  const keptFrom = decisions.flatMap((ok, k) => (ok ? [k] : []));
  const shown = keptFrom.map((k, i) => ({ i, id: diffs[k]!.id, offset: diffs[k]!.delta.n !== 0n })).sort((x, y) => textOrder(x.id, y.id));
  const count = (xs: readonly boolean[]) => xs.filter(Boolean).length;
  const each = n.map((_, i) => i);
  return {
    raw: { rows: raw.map((r) => clean(rawP(r))), hex: relation(RAW_T, raw.map(rawP)) },
    numeric: { ...step(RAW_T, n.map(rawP), from), decisions: eligible },
    opened: step(OPENED_T, n.map((r) => ar(rawP(r), numP(r.report as Q))), each),
    readings: step(READINGS_T, readings.map((r) => ar(tx(r.id), numP(r.ms), numP(r.seconds))), each),
    diff: { ...step(DIFF_T, diffs.map(diffP), diffs.map((d) => d.i)), values: diffs.map(({ delta, id, margin, relative }) => ({ delta, id, margin, relative })) },
    kept: { ...step(DIFF_T, keptFrom.map((k) => diffP(diffs[k]!)), keptFrom), decisions },
    shown: step(SHOWN_T, shown.map((r) => ar(tx(r.id), r.offset ? "f5" : "f4")), shown.map((r) => r.i)),
    occurrences: [4 * raw.length, (which === "edit" ? 1 + 2 * 6 : 4) * n.length, 17 * n.length, 28 * n.length,
      5 * n.length + 10 * count(positive) + 5 * count(lower), 7 * shown.length],
    operandRows: raw.length + 4 * n.length + shown.length,
  };
}

// ---------------------------------------------------------------------------------------------
// The retained items of one question, by hand (12 §1, 13 §1, 14 §1, 15 §§1 and 3)

export interface Question {
  readonly which?: Which;
  readonly policy: Policy;
  readonly supplied?: readonly Raw[];
  readonly level?: Level;
}
export interface HandItems { readonly answer: string; readonly candidates: string; readonly invocation: string; readonly evaluation: string; readonly basis: string; readonly replay: string }
/** The embedded [type, payload] pair of a relation or of strict. */
const relationPair = (type: string, rows: readonly string[]) => ar(type, ar(...rows));
export const strictPair = (p: Policy) => ar("00", POLICIES[p] ? "f5" : "f4");

export function itemsBy(o: Question): HandItems {
  const m = model(o.supplied ?? SUPPLIED, o.policy, o.which);
  const pin = sha(PROGRAMS[o.which ?? "original"]);
  const args = [relationPair(RAW_T, m.raw.rows), strictPair(o.policy)];
  const within = [field("within", m.shown.hex)];
  const differences = [field("differences", m.diff.hex)];
  const invocation = clean(rootHex({
    pin, publications: [], args, outputs: [0], candidates: [1], level: o.level ?? "replay", at: null, batch: false, slots: [], restrictions: [],
  }));
  const evaluation = clean(evaluationHex({ invocation: sha(invocation), revisions: [], context: EMPTY_RECORD, requests: [], authentications: [] }));
  const basis = clean(basisHex({
    pin, publications: [], at: null, args: args.map((a, i) => [i, a] as const), slots: [], restrictions: [], requests: [], outputs: pair(within), candidates: pair(differences),
  }));
  return { answer: answerItem(within), candidates: candidatesItem(within, differences), invocation, evaluation, basis, replay: replayHex(sha(evaluation), sha(basis)) };
}

// ---------------------------------------------------------------------------------------------
// Runs

export const argsOf = (o: Question): [string, Value][] => [
  ["raw", value(model(o.supplied ?? SUPPLIED, o.policy).raw.hex)], ["strict", value(clean(standalone("00", POLICIES[o.policy] ? "f5" : "f4")))],
];
export const inputsBy = (o: Question): RetainInputs => ({
  selection: () => selectionOf(PROGRAMS[o.which ?? "original"], []), args: () => argsOf(o), answers: ["within"], candidates: ["differences"], table: () => [],
});
export const toleranceRun = (o: Question): Retained => retain(inputsBy(o));
/** Verify offline: Tolerance has no slots, so nothing may be asked. */
export function verifyTolerance(claim: Claim, o: Question, decide?: Recipient["decide"]): Verified {
  const never = () => { throw new Error("a verification of Tolerance asks nothing"); };
  const r: Recipient = { ...inputsBy(o), level: o.level ?? "replay", ...(decide === undefined ? {} : { decide }) };
  return verifyClaim(claim, r, { rosters: never, bodies: never, held: never });
}
export { clean, hex, sha, unhex };
