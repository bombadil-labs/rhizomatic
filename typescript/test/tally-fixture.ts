// Hand fixtures for slice 3.51 (docs/alg2/3-51-program-means.md): Tally of vectors/alg2/replay.md §26,
// rebuilt from the notation that §26 prints by the hand encoders of ./hand.ts and ./policy-fixture.ts,
// with §24's requests, offers and mask (./prefer-fixture.ts), the typed arguments of its runs and an
// independent exact model of every summary. The model reads only the offers table of §24, the Refs of
// two tools §1 and §26's rule for V; it computes with BigInt fractions, orders by chapter 01 by hand
// (None before Some, Number by value, Entity and Ref by octets, Text by UTF-8 octets) and never calls
// the witness.
//
// Derivation (§26). V gives the credit c on a ship row and −1 on a block row. byMapping groups the
// offers themselves: at t its group is every selected offer in typed order (m, n, p by Ref, which is
// also bit order), so it has a = u ship terms (u the selected ship bits 0 and 2) and b block terms.
// distinct projects each offer to {key, source, value}: m and p both give (t, e, ship) and merge into
// one row whose contributors are both offers; n gives (t, s, block). So bySource has a = min(u, 1)
// ship terms. Each group has n = a + b terms; for n > 0 the total is a×c − b and the mean (a×c − b)/n,
// both Some; for n = 0 both are None. Result rows sort by avg first (None < Some, then by value), then
// key: with both keys requested and any offer at t, z's None row sorts first; otherwise t ("release",
// 72…) precedes z (7a). At t, mask 7, c = 1: byMapping (Some(1/3), t, 3, Some(1)) over [0, 1, 2];
// bySource (Some(0), t, 2, Some(0)) over [0, 1], producers [0, 2] and [1].

import { readFileSync } from "node:fs";
import type { Value } from "../src/value.ts";
import { ar, bs, clean, hex, int, sha, tx, unhex } from "./hand.ts";
import { decl, I_, opd, program, standalone, X } from "./policy-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { retain, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { answerItem, candidatesItem, field } from "./result-fixture.ts";
import {
  DEST, fld, KEY_T, keyP, maskOffers, OFFERS_T, offersHex, REFS, REQ_T, requestsHex, summarize, typedOffers, utf8, type Offer, type Req,
} from "./prefer-fixture.ts";

export const TALLY_BYTES = new Uint8Array(readFileSync(new URL("../../vectors/alg2/tally.cbor", import.meta.url)));
export const TALLY_FILE = hex(TALLY_BYTES);
export const TALLY_OCTETS = 1092;
export const TALLY_PIN = "1ede628952b771e5d12efafd30757ef3e705030064cd06d50cc4d2e28185227e";

// ---------------------------------------------------------------------------------------------
// Exact rationals

export interface Q {
  readonly n: bigint;
  readonly d: bigint;
}
const gcd = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
};
export const q = (n: bigint | number, d: bigint | number = 1n): Q => {
  let N = BigInt(n);
  let D = BigInt(d);
  if (D < 0n) [N, D] = [-N, -D];
  const g = gcd(N, D) || 1n;
  return { n: N / g, d: D / g };
};
export const qadd = (x: Q, y: Q): Q => q(x.n * y.d + y.n * x.d, x.d * y.d);
export const qmul = (x: Q, k: bigint): Q => q(x.n * k, x.d);
export const qdiv = (x: Q, k: bigint): Q => q(x.n, x.d * k);
export const qcmp = (x: Q, y: Q): number => {
  const l = x.n * y.d;
  const r = y.n * x.d;
  return l < r ? -1 : l > r ? 1 : 0;
};
export const qeq = (x: Q, y: Q) => x.n === y.n && x.d === y.d;
/** A Number payload (05 §2): [n, d] in reduced form. */
export const numP = (x: Q) => ar(int(x.n), int(x.d));
export const show = (x: Q | null) => (x === null ? "None" : `Some(${x.n}${x.d === 1n ? "" : `/${x.d}`})`);

/** §26's three credits in run order: 1, 1/2 and 1 + 2⁻⁶⁰. */
export const CREDITS: readonly Q[] = [q(1), q(1, 2), q((1n << 60n) + 1n, 1n << 60n)];
export const MINUS_ONE = q(-1);

// ---------------------------------------------------------------------------------------------
// Types (05 §2): Entity 05, Ref 06, Text 02, Number 01, Option 0b, Set 0d, record 0e.

const rec = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t))));
export const OPT_NUM = ar("0b", "01");
export const MEAN_ROW = rec(["avg", OPT_NUM], ["key", KEY_T], ["n", "01"], ["total", OPT_NUM]);
export const MEAN_T = ar("0d", MEAN_ROW);
export const DISTINCT_ROW = rec(["key", KEY_T], ["source", "06"], ["value", "02"]);
export const DISTINCT_T = ar("0d", DISTINCT_ROW);

// ---------------------------------------------------------------------------------------------
// Program syntax (11 §§1–3)

export const SHIP = X.literal("02", tx("ship"));
export const LIT_MINUS_ONE = X.literal("01", numP(MINUS_ONE));
/** V = if(eq(row.value, literal Text "ship"), param credit, literal Number −1). */
export const V = X.if(X.bin("eq", fld("value"), SHIP), X.param("credit"), LIT_MINUS_ONE);
export const SUM = (v: string = V) => ar(tx("sum"), v);
export const MEAN = (v: string = V) => ar(tx("mean"), v);
export const COUNT = ar(tx("count"));
/** total = sum(V), n = count, avg = mean(V), V spelled out twice. */
export const REDUCERS: readonly (readonly [string, string])[] = [["total", SUM()], ["n", COUNT], ["avg", MEAN()]];
export const DISTINCT = I_.project(opd("offers"), X.record(["key", fld("key")], ["source", fld("source")], ["value", fld("value")]));
export const BY_MAPPING = (reducers = REDUCERS) => summarize(opd("requests"), opd("offers"), fld("key"), reducers);
export const BY_SOURCE = (reducers = REDUCERS) => summarize(opd("requests"), opd("distinct", "rows"), fld("key"), reducers);
export const PARAMS = [decl.param("requests", "relation", REQ_T), decl.param("offers", "relation", OFFERS_T), decl.param("credit", "value", "01")];
export const OUTPUTS = [
  decl.out("mappings", MEAN_T, opd("byMapping", "rows")), decl.out("sources", MEAN_T, opd("bySource", "rows")),
  decl.out("eligible", OFFERS_T, opd("offers")), decl.out("evidence", DISTINCT_T, opd("distinct", "rows")),
];
export interface TallyOptions {
  readonly distinct?: string;
  readonly byMapping?: string;
  readonly bySource?: string;
  readonly before?: readonly string[];
  readonly after?: readonly string[];
  readonly outputs?: readonly string[];
  readonly params?: readonly string[];
}
/** Tally, or one edit of it. */
export const tally = (o: TallyOptions = {}) => clean(program({
  params: o.params ?? PARAMS,
  instructions: [...(o.before ?? []), decl.ins("distinct", o.distinct ?? DISTINCT), decl.ins("byMapping", o.byMapping ?? BY_MAPPING()),
    decl.ins("bySource", o.bySource ?? BY_SOURCE()), ...(o.after ?? [])],
  outputs: o.outputs ?? OUTPUTS,
}));
export const TALLY = tally();

// ---------------------------------------------------------------------------------------------
// The hand model

const octets = (a: string, b: string) => Buffer.compare(unhex(a), unhex(b));
export interface DistinctRow {
  readonly at: Req;
  readonly source: string;
  readonly value: string;
  /** Positions in the actual offers Set that project to this row, ascending. */
  readonly producers: readonly number[];
}
/** distinct by hand: whole-row order is key (destination, root Entity octets), source Ref octets, value Text octets. */
export function distinctOf(offers: readonly Offer[]): DistinctRow[] {
  const rows: DistinctRow[] = [];
  const order = (x: { at: Req; source: string; value: string }, y: { at: Req; source: string; value: string }) =>
    octets(DEST[x.at], DEST[y.at]) || octets(REFS[x.source]!, REFS[y.source]!) || octets(utf8(x.value), utf8(y.value));
  for (const [i, o] of offers.entries()) {
    const same = rows.find((r) => order(r, o) === 0);
    if (same === undefined) rows.push({ at: o.at, source: o.source, value: o.value, producers: [i] });
    else (same.producers as number[]).push(i);
  }
  return rows.sort(order);
}
export const distinctP = (r: { at: Req; source: string; value: string }) => ar(keyP(r.at), bs(REFS[r.source]!), tx(r.value));

export interface MeanRow {
  /** The request's position in the requests Set. */
  readonly request: number;
  readonly key: Req;
  /** Positions in this summary's A, ascending. */
  readonly group: readonly number[];
  /** The term of each group row in group order. */
  readonly terms: readonly Q[];
  readonly total: Q | null;
  readonly avg: Q | null;
}
export interface Summary {
  /** Rows in result order. */
  readonly rows: readonly MeanRow[];
  readonly hex: string;
}
export interface Model {
  readonly offers: readonly Offer[];
  readonly distinct: readonly DistinctRow[];
  readonly requests: readonly Req[];
  readonly mappings: Summary;
  readonly sources: Summary;
  readonly offersHex: string;
  readonly distinctHex: string;
  readonly answer: string;
  readonly candidates: string;
}
export interface TallyRun {
  readonly requests?: readonly Req[];
  readonly mask?: number;
  readonly credit?: Q;
  /** Offers in place of a mask. */
  readonly offers?: readonly Offer[];
}
const optP = (x: Q | null) => (x === null ? ar() : ar(numP(x)));
const optCmp = (x: Q | null, y: Q | null) => (x === null ? (y === null ? 0 : -1) : y === null ? 1 : qcmp(x, y));
/** The term of one row: the credit for a ship, −1 for anything else. */
export const termOf = (value: string, credit: Q) => (value === "ship" ? credit : MINUS_ONE);
/** Sum seeded with the first term, each later term added at once; mean divides by the exact count once. */
export function reduce(terms: readonly Q[]): { total: Q | null; avg: Q | null } {
  if (terms.length === 0) return { total: null, avg: null };
  let total = terms[0]!;
  for (const t of terms.slice(1)) total = qadd(total, t);
  return { total, avg: qdiv(total, BigInt(terms.length)) };
}
function summaryOf(requests: readonly Req[], rowsA: readonly { at: Req; value: string }[], credit: Q): Summary {
  const rows: MeanRow[] = requests.map((key, request) => {
    const group = rowsA.map((x, i) => [x, i] as const).filter(([x]) => x.at === key).map(([, i]) => i);
    const terms = group.map((i) => termOf(rowsA[i]!.value, credit));
    return { request, key, group, terms, ...reduce(terms) };
  });
  // Whole-row order: avg, key, n, total.
  rows.sort((x, y) => optCmp(x.avg, y.avg) || octets(DEST[x.key], DEST[y.key]) || x.group.length - y.group.length || optCmp(x.total, y.total));
  const rowP = (r: MeanRow) => ar(optP(r.avg), keyP(r.key), numP(q(r.group.length)), optP(r.total));
  return { rows, hex: standalone(MEAN_T, ar(...rows.map(rowP))) };
}
export function model(o: TallyRun = {}): Model {
  const offers = typedOffers(o.offers ?? maskOffers(o.mask ?? 7));
  const credit = o.credit ?? CREDITS[0]!;
  const requests = [...(o.requests ?? ["t"])].sort((x, y) => octets(DEST[x], DEST[y]));
  const distinct = distinctOf(offers);
  const mappings = summaryOf(requests, offers, credit);
  const sources = summaryOf(requests, distinct, credit);
  const oHex = offersHex(offers);
  const dHex = standalone(DISTINCT_T, ar(...distinct.map(distinctP)));
  const answers = [field("mappings", mappings.hex), field("sources", sources.hex)];
  return {
    offers, distinct, requests, mappings, sources, offersHex: oHex, distinctHex: dHex,
    answer: answerItem(answers),
    candidates: candidatesItem(answers, [field("eligible", oHex), field("evidence", dHex)]),
  };
}

// ---------------------------------------------------------------------------------------------
// Runs

export const creditHex = (c: Q) => standalone("01", numP(c));
export const argsOf = (o: TallyRun = {}): [string, Value][] => [
  ["requests", value(requestsHex(o.requests ?? ["t"]))], ["offers", value(offersHex(o.offers ?? maskOffers(o.mask ?? 7)))],
  ["credit", value(creditHex(o.credit ?? CREDITS[0]!))],
];
export interface TallyInputs extends TallyRun {
  readonly program?: string;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export const tallyInputs = (o: TallyInputs = {}): RetainInputs => ({
  selection: () => selectionOf(o.program ?? TALLY, []), args: () => argsOf(o), answers: o.answers ?? ["mappings", "sources"],
  candidates: o.candidates ?? ["eligible", "evidence"], table: () => [],
});
export const tallyRun = (o: TallyInputs = {}): Retained => retain(tallyInputs(o));
/** Verify offline with no stores at all: Tally has no slots, so nothing may be asked. */
export function verifyTally(claim: Claim, o: TallyInputs = {}): Verified {
  const never = () => { throw new Error("a verification of Tally asks nothing"); };
  const r: Recipient = { ...tallyInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r, { rosters: never, bodies: never, held: never });
}
export { sha, unhex, hex };
