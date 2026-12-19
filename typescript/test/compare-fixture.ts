// Hand fixtures for slice 3.52 (docs/alg2/3-52-collection-items.md), evidence 1 and 2: Compare and
// CompareSigned of vectors/alg2/replay.md §§28–29, rebuilt from the notation that §28 prints by the
// hand encoders of ./hand.ts and ./policy-fixture.ts, with §24's offers and masks
// (./prefer-fixture.ts) and an independent hand model of every pair, List, Set and position. The model
// reads only §24's offers table and the Refs of two tools §1; it orders by chapter 01 by hand (Entity
// and Ref by octets, Text by UTF-8 octets, a List or a Set element by element, a shorter prefix first)
// and never calls the witness.
//
// Derivation (§28). The self join on row.key pairs every offer with every offer at t. Its rows order
// by the whole record, left then right, so with n offers the pair (i, j) sits at i×n + j. The where
// keeps left.mapping < right.mapping by Ref octets (m 42… < n b5… < p c3…), which is offer order, so
// it keeps exactly i < j in cross order. ordered projects {key, List(Text, items)}, distinct
// {key, Set(Text, items)}, items L = left.value and R = right.value as each variant writes them. At
// mask 7 the pairs are (m,n), (m,p), (n,p): Lists [ship,block], [ship,ship], [block,ship], which sort
// [block,ship] < [ship,block] < [ship,ship], so the ordered rows of the three pairs are 1, 2, 0. The
// Sets are {block,ship}, {ship}, {block,ship}: two distinct rows, {block,ship} < {ship} at its first
// element, so the distinct rows are 0, 1, 0. In {block,ship} ship is element 1 and block element 0.

import { readFileSync } from "node:fs";
import type { Value } from "../src/value.ts";
import { ar, bs, clean, hex, sha, tx, unhex } from "./hand.ts";
import { decl, I_, opd, program, standalone, X } from "./policy-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { arrayItems, retain, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { answerItem, candidatesItem, field } from "./result-fixture.ts";
import { DEST, fld, KEY_T, keyP, maskOffers, OFFERS_T, offersHex, REFS, typedOffers, utf8, type Offer } from "./prefer-fixture.ts";
import { CONNECT } from "./connect-fixture.ts";
import { TAIL } from "./choose-fixture.ts";

export const COMPARE_BYTES = new Uint8Array(readFileSync(new URL("../../vectors/alg2/compare.cbor", import.meta.url)));
export const COMPARE_FILE = hex(COMPARE_BYTES);
export const COMPARE_OCTETS = 811;
export const COMPARE_PIN = "0b56d0316a722e6634664e88d6cf6e8a5a6e654ddd23e37e91275d57b891405d";
export const SIGNED_BYTES = new Uint8Array(readFileSync(new URL("../../vectors/alg2/compare-signed.cbor", import.meta.url)));
export const SIGNED_FILE = hex(SIGNED_BYTES);
export const SIGNED_OCTETS = 6854;
export const SIGNED_PIN = "34b15d1941155c05581c0289bb7dc5cb8f4c8dc21e359613024c4eda1b080619";

// ---------------------------------------------------------------------------------------------
// Types (05 §2): Text 02, List 0c, Set 0d, record 0e.

const rec = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t))));
export const ORDERED_ROW = rec(["key", KEY_T], ["verdicts", ar("0c", "02")]);
export const ORDERED_T = ar("0d", ORDERED_ROW);
export const DISTINCT_ROW = rec(["key", KEY_T], ["verdicts", ar("0d", "02")]);
export const DISTINCT_T = ar("0d", DISTINCT_ROW);

// ---------------------------------------------------------------------------------------------
// Program syntax (11 §§1–3)

export const side = (s: "left" | "right", n: string) => X.field(X.field(X.row, s), n);
export const L_ = side("left", "value");
export const R_ = side("right", "value");
export type Item = "L" | "R";
export const itemX = (i: Item) => (i === "L" ? L_ : R_);
/** ["list", T, items] and ["set", T, items] (11 §2): the type item, then one array of expressions. */
export const ctor = (tag: "list" | "set", type: string, items: readonly string[]) => ar(tx(tag), type, ar(...items));
export const CROSS = ar(tx("join"), opd("offers"), opd("offers"), fld("key"), fld("key"));
export const PAIRS = I_.where(opd("cross", "rows"), X.bin("lt", side("left", "mapping"), side("right", "mapping")));
export const projection = (verdicts: string, operand = opd("pairs", "rows")) =>
  I_.project(operand, X.record(["key", side("left", "key")], ["verdicts", verdicts]));
/** §28's variants: the written List and Set items. */
export type Variant = 0 | 1 | 2 | 3;
export const VARIANTS: Record<Variant, { list: readonly Item[]; set: readonly Item[]; octets: number; pin: string }> = {
  0: { list: ["L", "R"], set: ["L", "R"], octets: 811, pin: "0b56d0316a722e6634664e88d6cf6e8a5a6e654ddd23e37e91275d57b891405d" },
  1: { list: ["R", "L"], set: ["L", "R"], octets: 811, pin: "6e76ef70c63aa6dc6711a2b52b57768a3903527932a0ab778264deefdd0df09c" },
  2: { list: ["L", "R"], set: ["R", "L"], octets: 811, pin: "58efce1ca74d84e7cc93d713725928314f06465cd5cc782cedce39acb94d0fe0" },
  3: { list: ["L", "R"], set: ["L", "R", "L"], octets: 841, pin: "73fff0a93aa0991aa89e051e1b45193641cea2d7611b16f02bff4e274e1ff01c" },
};
export const ORDERED_X = (v: Variant = 0) => ctor("list", "02", VARIANTS[v].list.map(itemX));
export const DISTINCT_X = (v: Variant = 0) => ctor("set", "02", VARIANTS[v].set.map(itemX));
export const OUTPUTS = [
  decl.out("ordered", ORDERED_T, opd("ordered", "rows")), decl.out("distinct", DISTINCT_T, opd("distinct", "rows")),
  decl.out("eligible", OFFERS_T, opd("offers")),
];
export interface CompareOptions {
  readonly variant?: Variant;
  /** The verdicts expression of 2 or 3 in place of the variant's constructor. */
  readonly ordered?: string;
  readonly distinct?: string;
  readonly after?: readonly string[];
  readonly outputs?: readonly string[];
}
/** The four instructions of §28 on a given offers operand. */
export const instructionsOf = (o: CompareOptions = {}, offers = opd("offers")) => [
  decl.ins("cross", ar(tx("join"), offers, offers, fld("key"), fld("key"))),
  decl.ins("pairs", PAIRS),
  decl.ins("ordered", projection(o.ordered ?? ORDERED_X(o.variant ?? 0))),
  decl.ins("distinct", projection(o.distinct ?? DISTINCT_X(o.variant ?? 0))),
];
/** Compare, or one edit of it. */
export const compare = (o: CompareOptions = {}) => clean(program({
  params: [decl.param("offers", "relation", OFFERS_T)],
  instructions: [...instructionsOf(o), ...(o.after ?? [])],
  outputs: o.outputs ?? OUTPUTS,
}));
export const COMPARE = compare();

/** CompareSigned: Choose (./choose-fixture.ts) through 44 without preferred, then Compare's four on offers.rows. */
export function compareSigned(o: CompareOptions = {}): string {
  const items = arrayItems(CONNECT);
  const instructions = arrayItems(items[6]!);
  const outputs = [OUTPUTS[0]!, OUTPUTS[1]!, decl.out("eligible", OFFERS_T, opd("offers", "rows"))];
  return clean(ar(items[0]!, items[1]!, items[2]!, items[3]!, items[4]!, items[5]!,
    ar(...instructions.slice(0, 39), ...TAIL.slice(0, 6), ...instructionsOf(o, opd("offers", "rows")), ...(o.after ?? [])),
    ar(...(o.outputs ?? outputs))));
}
export const SIGNED = compareSigned();

// ---------------------------------------------------------------------------------------------
// The hand model

const octets = (a: string, b: string) => Buffer.compare(unhex(a), unhex(b));
const text = (a: string, b: string) => octets(utf8(a), utf8(b));
/** Lists and Sets of Text: element by element, then the shorter first. */
const texts = (a: readonly string[], b: readonly string[]) => {
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    const c = text(a[i]!, b[i]!);
    if (c !== 0) return c;
  }
  return a.length - b.length;
};
export interface Pair {
  /** Positions of the two offers in the offers Set. */
  readonly left: number;
  readonly right: number;
  /** Position of the pair in the join. */
  readonly cross: number;
  readonly list: readonly string[];
  /** Written Set items' values. */
  readonly items: readonly string[];
  /** The distinct elements of the Set in order. */
  readonly set: readonly string[];
  /** Element position of each written Set item. */
  readonly elements: readonly number[];
  /** Result positions in ordered and distinct. */
  readonly ordered: number;
  readonly distinct: number;
}
export interface Model {
  readonly offers: readonly Offer[];
  readonly pairs: readonly Pair[];
  /** Result rows: their Lists or Sets, and the pairs behind each, ascending. */
  readonly orderedRows: readonly { readonly list: readonly string[]; readonly pairs: readonly number[] }[];
  readonly distinctRows: readonly { readonly set: readonly string[]; readonly pairs: readonly number[] }[];
  readonly orderedHex: string;
  readonly distinctHex: string;
  readonly offersHex: string;
  readonly answer: string;
  readonly candidates: string;
  /** §28's positions record of this run, hex. */
  readonly positions: string;
}
export function model(mask: number, variant: Variant = 0, offersIn?: readonly Offer[]): Model {
  const offers = typedOffers(offersIn ?? maskOffers(mask));
  const n = offers.length;
  const v = VARIANTS[variant];
  const raw: Omit<Pair, "ordered" | "distinct">[] = [];
  // Offers are in typed order, key first, so the join's pairs in whole-row order are (i, j) with
  // equal keys in lexicographic order. Count them as they come.
  let crossAt = -1;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const a = offers[i]!;
      const b = offers[j]!;
      if (octets(DEST[a.at], DEST[b.at]) !== 0) continue; // a self join on key: equal keys only
      crossAt += 1;
      if (octets(REFS[a.mapping]!, REFS[b.mapping]!) >= 0) continue; // left.mapping < right.mapping
      const val = (x: Item) => (x === "L" ? a.value : b.value);
      const list = v.list.map(val);
      const items = v.set.map(val);
      const set = [...new Set(items)].sort(text);
      raw.push({ left: i, right: j, cross: crossAt, list, items, set, elements: items.map((x) => set.indexOf(x)) });
    }
  }
  // All keys are t here, so whole-row order is the verdicts order.
  const orderedLists: string[][] = [];
  for (const p of raw) if (!orderedLists.some((l) => texts(l, p.list) === 0)) orderedLists.push([...p.list]);
  orderedLists.sort(texts);
  const distinctSets: string[][] = [];
  for (const p of raw) if (!distinctSets.some((s) => texts(s, p.set) === 0)) distinctSets.push([...p.set]);
  distinctSets.sort(texts);
  const pairs: Pair[] = raw.map((p) => ({
    ...p, ordered: orderedLists.findIndex((l) => texts(l, p.list) === 0), distinct: distinctSets.findIndex((s) => texts(s, p.set) === 0),
  }));
  const rowP = (xs: readonly string[]) => ar(keyP("t"), ar(...xs.map(tx)));
  const orderedHex = standalone(ORDERED_T, ar(...orderedLists.map(rowP)));
  const distinctHex = standalone(DISTINCT_T, ar(...distinctSets.map(rowP)));
  const oHex = offersHex(offers);
  const answers = [field("ordered", orderedHex), field("distinct", distinctHex)];
  const byte = (x: number) => x.toString(16).padStart(2, "0");
  const positions = byte(pairs.length) + byte(orderedLists.length) + byte(distinctSets.length) +
    pairs.map((p) => [p.left, p.right, p.ordered, p.distinct, ...p.elements].map(byte).join("")).join("");
  return {
    offers, pairs,
    orderedRows: orderedLists.map((list, r) => ({ list, pairs: pairs.flatMap((p, k) => (p.ordered === r ? [k] : [])) })),
    distinctRows: distinctSets.map((set, r) => ({ set, pairs: pairs.flatMap((p, k) => (p.distinct === r ? [k] : [])) })),
    orderedHex, distinctHex, offersHex: oHex,
    answer: answerItem(answers),
    candidates: candidatesItem(answers, [field("eligible", oHex)]),
    positions,
  };
}

// ---------------------------------------------------------------------------------------------
// Runs

export const argsOf = (mask: number, offers?: readonly Offer[]): [string, Value][] => [["offers", value(offersHex(offers ?? maskOffers(mask)))]];
export interface CompareInputs {
  readonly mask?: number;
  readonly offers?: readonly Offer[];
  readonly program?: string;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export const compareInputs = (o: CompareInputs = {}): RetainInputs => ({
  selection: () => selectionOf(o.program ?? COMPARE, []), args: () => argsOf(o.mask ?? 7, o.offers), answers: o.answers ?? ["ordered", "distinct"],
  candidates: o.candidates ?? ["eligible"], table: () => [],
});
export const compareRun = (o: CompareInputs = {}): Retained => retain(compareInputs(o));
/** Verify offline with no stores at all: Compare has no slots, so nothing may be asked. */
export function verifyCompare(claim: Claim, o: CompareInputs = {}): Verified {
  const never = () => { throw new Error("a verification of Compare asks nothing"); };
  const r: Recipient = { ...compareInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r, { rosters: never, bodies: never, held: never });
}
export { sha, unhex, hex, bs };
