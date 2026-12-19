// Hand fixtures for slice 3.53 (docs/alg2/3-53-panel-items.md), evidence 1 to 4: Panel and
// PanelSigned of vectors/alg2/replay.md §§30–31, rebuilt from the notation that §30 prints by the
// hand encoders of ./hand.ts and ./policy-fixture.ts, with §24's offers and masks
// (./prefer-fixture.ts) and an independent hand model of every pair, panel, grouping key, board row,
// List position, collected element and local item link. The model reads only §24's offers table,
// the keys of two tools §1 and §30's notation. It orders by chapter 01 by hand and never calls the
// witness.
//
// Derivation (§30, recorded for the later Rust export).
//
// Order by hand (01 §1). Key and Ref by octets, Text by UTF-8 octets, a List or a Set element by
// element with a shorter prefix first, a record field by field in name order. K is d75a… and L is
// fc51…, so K < L, and the Key Sets order {K} < {K,L} < {L}. Text "block" < "ship".
//
// cross. The left key Set(T, [row.key, row.key]) and the right key Set(T, [row.key]) both give {t}
// on every offer, so every offer pairs with every offer. Join rows order by the whole record, left
// then right; offers are distinct and ordered, so with n offers the pair (i, j) sits at i×n + j.
// Left items 0 and 1 both supply element 0; the right key has item 0 only.
//
// pairs. The predicate builds Set(Bool, [lt(left.mapping, right.mapping)]) and tests membership of
// true. m (42…) < n (b5…) < p (c3…) by Ref octets, which is offer order, so it keeps exactly i < j,
// in cross order, and builds {false} on every other row: at mask 7 it keeps cross 1, 2 and 5.
//
// panels. Four record expressions with key Set(Key) over Key literals: [L,K], [K,K], [K,L], [L].
// [L,K] and [K,L] give {K,L}, [K,K] gives {K} and [L] gives {L}. The rows order {K} < {K,L} < {L},
// so expression positions 0..3 give rows 1, 0, 1, 2; row 0 has contributors [1], row 1 [0,2] and
// row 2 [3]. In {K,L} K is element 0 and L element 1: [L,K] links items 0,1 to elements 1,0 and
// [K,L] to 0,1. Both items of [K,K] supply element 0.
//
// board. The grouping key Set(Key, [U, V]) with U = left.writer and V = right.writer. (m,n) is
// {K,L} with U at 0 and V at 1; (m,p) is {K} with both at 0; (n,p) is {K,L} with U (L) at 1 and
// V (K) at 0. unique collects Set(Text, [A, B]); line lists the same value ordered by
// List(Text, [A, B]) ascending, ties by the whole pair row, which is pair position. Mixed group
// {K,L}: (m,n) gives [ship,block] and (n,p) gives [block,ship]; [block,ship] < [ship,block], so the
// line takes pair 2 then pair 0 and both values are D = {block,ship}. unique is {D} with producers
// [0, 2]. In each D, ship is element 1 and block element 0: pair 0 (A ship, B block) links items to
// [1, 0], pair 2 (A block, B ship) to [0, 1]. Block in the first List position comes from item 0 of
// pair 2, in the next from item 1 of pair 0. The {K} group has line [H] and unique {H} with
// H = {ship}, both items supplying element 0. {L} has count 0 and two empty collections. Result rows
// order by the whole row, count first: {L} (0), {K} (1), {K,L} (2).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculationInstruction, type BasisCalculation } from "../src/calculation.ts";
import { runInstruction, type ProgramRun } from "../src/program.ts";
import type { OperationRun, SummaryRun, Value, ValuesRun } from "../src/value.ts";
import { ar, bs, clean, hd, hex, sha, tx, unhex } from "./hand.ts";
import { decl, I_, opd, program, standalone, X } from "./policy-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { arrayItems, retain, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { answerItem, candidatesItem, field } from "./result-fixture.ts";
import { DEST, fld, K, KEY_T, KEYS, L, maskOffers, OFFERS_T, offersHex, REFS, typedOffers, utf8, type Offer } from "./prefer-fixture.ts";
import { CONNECT } from "./connect-fixture.ts";
import { TAIL } from "./choose-fixture.ts";

export const PANEL_BYTES = new Uint8Array(readFileSync(new URL("../../vectors/alg2/panel.cbor", import.meta.url)));
export const PANEL_FILE = hex(PANEL_BYTES);
export const PANEL_OCTETS = 1329;
export const PANEL_PIN = "5466cf0c2c9ee25d756c96f678996c48f6ed012eeac2eb52bd1af4db4980bbf9";
export const SIGNED_BYTES = new Uint8Array(readFileSync(new URL("../../vectors/alg2/panel-signed.cbor", import.meta.url)));
export const SIGNED_FILE = hex(SIGNED_BYTES);
export const SIGNED_OCTETS = 7372;
export const SIGNED_PIN = "70ca04e3b8f70733ba17c44d9bd49cf5069a3b8bbffd1cdcc16cc0c9488b00bf";

// ---------------------------------------------------------------------------------------------
// Types (05 §2): Bool 00, Number 01, Text 02, Key 07, List 0c, Set 0d, record 0e.

const rec = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t))));
export const KEYSET_T = ar("0d", "07");
export const TEXTS_T = ar("0d", "02");
export const PANEL_ROW = rec(["key", KEYSET_T]);
export const PANELS_T = ar("0d", PANEL_ROW);
export const BOARD_ROW = rec(["count", "01"], ["key", KEYSET_T], ["line", ar("0c", TEXTS_T)], ["unique", ar("0d", TEXTS_T)]);
export const BOARD_T = ar("0d", BOARD_ROW);

// ---------------------------------------------------------------------------------------------
// Program syntax (11 §§1–3)

export const side = (s: "left" | "right", n: string) => X.field(X.field(X.row, s), n);
export const A_ = side("left", "value");
export const B_ = side("right", "value");
export const U_ = side("left", "writer");
export const V_ = side("right", "writer");
/** ["list", T, items] and ["set", T, items] (11 §2). */
export const ctor = (tag: "list" | "set", type: string, items: readonly string[]) => ar(tx(tag), type, ar(...items));
export const TRUE = X.literal("00", "f5");
export const keyLit = (k: "K" | "L") => X.literal("07", bs(k === "K" ? K : L));
export const LEFT_KEY = ctor("set", KEY_T, [fld("key"), fld("key")]);
export const RIGHT_KEY = ctor("set", KEY_T, [fld("key")]);
export const CROSS = (offers = opd("offers")) => ar(tx("join"), offers, offers, LEFT_KEY, RIGHT_KEY);
export const PREDICATE = X.bin("member", TRUE, ctor("set", "00", [X.bin("lt", side("left", "mapping"), side("right", "mapping"))]));
export const PAIRS = I_.where(opd("cross", "rows"), PREDICATE);
/** §30's four panels expressions in written order. */
export const PANEL_KEYS: readonly (readonly ("K" | "L")[])[] = [["L", "K"], ["K", "K"], ["K", "L"], ["L"]];
export const panelX = (keys: readonly ("K" | "L")[]) => X.record(["key", ctor("set", "07", keys.map(keyLit))]);
export const values = (rows: readonly string[]) => ar(tx("values"), PANEL_ROW, ar(...rows));
export const GROUPING = ctor("set", "07", [U_, V_]);
export const VERDICTS = () => ctor("set", "02", [A_, B_]);
export const ORDER_TERM = () => ctor("list", "02", [A_, B_]);
export type Reducer = readonly [name: string, reducer: string];
export const REDUCERS = (dir: "asc" | "desc" = "asc"): Reducer[] => [
  ["unique", ar(tx("collect"), VERDICTS())],
  ["line", ar(tx("list"), VERDICTS(), ar(ar(ORDER_TERM(), tx(dir))))],
  ["count", ar(tx("count"))],
];
export const summarize = (reducers: readonly Reducer[], grouping = GROUPING) =>
  ar(tx("summarize"), opd("panels", "rows"), opd("pairs", "rows"), grouping, ar(...reducers.map(([n, r]) => ar(tx(n), r))));
export const OUTPUTS = (eligible = opd("offers"), boardT = BOARD_T) => [
  decl.out("board", boardT, opd("board", "rows")), decl.out("eligible", OFFERS_T, eligible),
];

/** §30's variants: the panels expressions kept, by original position. */
export type Variant = 0 | 1 | 2 | 3;
export const VARIANTS: Record<Variant, { keep: readonly number[]; octets: number; pin: string }> = {
  0: { keep: [0, 1, 2, 3], octets: 1329, pin: "5466cf0c2c9ee25d756c96f678996c48f6ed012eeac2eb52bd1af4db4980bbf9" },
  1: { keep: [1, 3], octets: 1107, pin: "21369ea94d464ac73c42c48411cfa1a5c14b47a0c751b1deefcbf4bbc93e424f" },
  2: { keep: [0], octets: 1041, pin: "db56b51e4c2c4e347468a1598ef1baa7f6e894a90034015bdcbfcadffe62a0d7" },
  3: { keep: [], octets: 930, pin: "53f7baf891459bd31def3adb111a6d4b627bd304e3499bfb05916269dfb14099" },
};
/** §30's edits of variant 0. */
export type Edit = "down" | "remove";
export const EDITS: Record<Edit, { octets: number; pin: string; basis: string; replay: string }> = {
  down: {
    octets: 1330, pin: "4c72536bfca899f8c820c324062619c8ca53a5ce161eb1fe6f83e25195026b23",
    basis: "a002f16dd62e5e99e80724f93f6ae538eb3e8defb6b744af7b7d9c4ec1a30c76", replay: "99988d217bc1a143c06b64ba4a1dbfa7a289d8389e9654910bd838f73b434aca",
  },
  remove: {
    octets: 1218, pin: "39d43c579af07b89a35d8c63099d0d92f5375704a97914087b36374f29eed4f1",
    basis: "532c09aeea05aef978c9cee2be611fb8048d87271cc65ba22cea10c16a947d5b", replay: "5b9b3381029eddb2c51f59048472641e5f131439d09e3b82aa0e57be4ddc8130",
  },
};

export interface PanelOptions {
  readonly variant?: Variant;
  readonly edit?: Edit;
  /** The panels expressions, in place of the variant's. */
  readonly panels?: readonly (readonly ("K" | "L")[])[];
  readonly reducers?: readonly Reducer[];
  readonly boardT?: string;
  readonly after?: readonly string[];
  readonly outputs?: readonly string[];
}
/** The panels expressions an option selects. */
export const panelsOf = (o: PanelOptions = {}): (readonly ("K" | "L")[])[] => {
  if (o.panels !== undefined) return [...o.panels];
  if (o.edit === "remove") return PANEL_KEYS.slice(1);
  return VARIANTS[o.variant ?? 0].keep.map((i) => PANEL_KEYS[i]!);
};
/** The four instructions of §30 on a given offers operand. */
export const instructionsOf = (o: PanelOptions = {}, offers = opd("offers")) => [
  decl.ins("cross", CROSS(offers)),
  decl.ins("pairs", PAIRS),
  decl.ins("panels", values(panelsOf(o).map(panelX))),
  decl.ins("board", summarize(o.reducers ?? REDUCERS(o.edit === "down" ? "desc" : "asc"))),
];
/** Panel, or one edit of it. */
export const panel = (o: PanelOptions = {}) => clean(program({
  params: [decl.param("offers", "relation", OFFERS_T)],
  instructions: [...instructionsOf(o), ...(o.after ?? [])],
  outputs: o.outputs ?? OUTPUTS(opd("offers"), o.boardT),
}));
export const PANEL = panel();

/** PanelSigned: CompareSigned through 44 (Choose through 44 without preferred), then Panel variant 0's four on offers.rows. */
export function panelSigned(o: PanelOptions = {}): string {
  const items = arrayItems(CONNECT);
  const instructions = arrayItems(items[6]!);
  return clean(ar(items[0]!, items[1]!, items[2]!, items[3]!, items[4]!, items[5]!,
    ar(...instructions.slice(0, 39), ...TAIL.slice(0, 6), ...instructionsOf(o, opd("offers", "rows")), ...(o.after ?? [])),
    ar(...(o.outputs ?? OUTPUTS(opd("offers", "rows"), o.boardT)))));
}
export const SIGNED = panelSigned();

// ---------------------------------------------------------------------------------------------
// The hand model

const octets = (a: string, b: string) => Buffer.compare(unhex(a), unhex(b));
const text = (a: string, b: string) => octets(utf8(a), utf8(b));
/** Lists and Sets element by element, then the shorter first. */
function seq<T>(cmp: (a: T, b: T) => number) {
  return (a: readonly T[], b: readonly T[]) => {
    for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
      const c = cmp(a[i]!, b[i]!);
      if (c !== 0) return c;
    }
    return a.length - b.length;
  };
}
const texts = seq(text);
const keyOrder = (a: "K" | "L", b: "K" | "L") => octets(KEYS[a], KEYS[b]);
const keySets = seq(keyOrder);
const textSets = seq(texts);
/** A Set by hand: distinct, then in order. */
const setOf = <T>(xs: readonly T[], cmp: (a: T, b: T) => number): T[] => {
  const out: T[] = [];
  for (const x of [...xs].sort(cmp)) if (out.length === 0 || cmp(out[out.length - 1]!, x) !== 0) out.push(x);
  return out;
};

export interface PanelExpr {
  /** The written keys and the panels row of the result. */
  readonly keys: readonly ("K" | "L")[];
  readonly set: readonly ("K" | "L")[];
  readonly row: number;
  /** The element of each written item. */
  readonly elements: readonly number[];
}
export interface Pair {
  readonly left: number;
  readonly right: number;
  readonly cross: number;
  /** The grouping key, its panels row or null when unrequested, and the elements of U and V. */
  readonly key: readonly ("K" | "L")[];
  readonly panel: number | null;
  readonly u: number;
  readonly v: number;
  /** A and B; the verdict Set; the elements of A and B in it; the order term List [A, B]. */
  readonly a: string;
  readonly b: string;
  readonly verdicts: readonly string[];
  readonly ab: readonly [number, number];
}
export interface BoardRow {
  /** The panels row of its request. */
  readonly panel: number;
  readonly key: readonly ("K" | "L")[];
  /** Pair positions of the group, ascending; then in line order. */
  readonly group: readonly number[];
  readonly line: readonly number[];
  /** unique's distinct verdict Sets and the pairs behind each, ascending. */
  readonly unique: readonly (readonly string[])[];
  readonly producers: readonly (readonly number[])[];
}
export interface Model {
  readonly offers: readonly Offer[];
  readonly crossSize: number;
  readonly exprs: readonly PanelExpr[];
  readonly panels: readonly (readonly ("K" | "L")[])[];
  readonly pairs: readonly Pair[];
  readonly board: readonly BoardRow[];
  readonly boardHex: string;
  readonly offersHex: string;
  readonly answer: string;
  readonly candidates: string;
  /** §30's positions stream of this run, hex. */
  readonly positions: string;
}
export const num = (n: number) => ar(hd(0, n), "01");
export function model(mask: number, o: PanelOptions = {}, offersIn?: readonly Offer[]): Model {
  const offers = typedOffers(offersIn ?? maskOffers(mask));
  const n = offers.length;
  const written = panelsOf(o);
  const desc = o.edit === "down";
  const panels = setOf(written.map((k) => setOf(k, keyOrder)), keySets);
  const exprs: PanelExpr[] = written.map((keys) => {
    const set = setOf(keys, keyOrder);
    return { keys, set, row: panels.findIndex((p) => keySets(p, set) === 0), elements: keys.map((k) => set.indexOf(k)) };
  });
  const pairs: Pair[] = [];
  let crossAt = -1;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const x = offers[i]!;
      const y = offers[j]!;
      // Both keys are {key}: every pair at an equal key. All offers here sit at t.
      if (octets(DEST[x.at], DEST[y.at]) !== 0) continue;
      crossAt += 1;
      if (octets(REFS[x.mapping]!, REFS[y.mapping]!) >= 0) continue;
      const key = setOf([x.writer, y.writer], keyOrder);
      const p = panels.findIndex((s) => keySets(s, key) === 0);
      const verdicts = setOf([x.value, y.value], text);
      pairs.push({
        left: i, right: j, cross: crossAt, key, panel: p < 0 ? null : p, u: key.indexOf(x.writer), v: key.indexOf(y.writer),
        a: x.value, b: y.value, verdicts, ab: [verdicts.indexOf(x.value), verdicts.indexOf(y.value)],
      });
    }
  }
  const rows: BoardRow[] = panels.map((key, panel) => {
    const group = pairs.flatMap((p, k) => (p.panel === panel ? [k] : []));
    const termOf = (k: number) => [pairs[k]!.a, pairs[k]!.b];
    const line = group.slice().sort((x, y) => (desc ? -1 : 1) * texts(termOf(x), termOf(y)) || x - y);
    const unique = setOf(group.map((k) => pairs[k]!.verdicts), texts);
    return {
      panel, key, group, line, unique,
      producers: unique.map((u) => group.filter((k) => texts(pairs[k]!.verdicts, u) === 0)),
    };
  });
  // Whole rows: count, key, line, unique.
  const board = rows.slice().sort((x, y) => x.group.length - y.group.length || keySets(x.key, y.key) ||
    textSets(x.line.map((k) => pairs[k]!.verdicts), y.line.map((k) => pairs[k]!.verdicts)) || textSets(x.unique, y.unique));
  const keyP = (key: readonly ("K" | "L")[]) => ar(...key.map((k) => bs(KEYS[k])));
  const textsP = (xs: readonly string[]) => ar(...xs.map(tx));
  const boardP = (r: BoardRow) => ar(num(r.group.length), keyP(r.key), ar(...r.line.map((k) => textsP(pairs[k]!.verdicts))), ar(...r.unique.map(textsP)));
  const boardHex = standalone(BOARD_T, ar(...board.map(boardP)));
  const oHex = offersHex(offers);
  const answers = [field("board", boardHex)];
  const byte = (x: number | null) => (x === null ? "ff" : x.toString(16).padStart(2, "0"));
  const positions = byte(exprs.length) + exprs.map((e) => byte(e.row)).join("") +
    byte(pairs.length) + pairs.map((p) => byte(p.panel) + byte(p.u) + byte(p.v)).join("") +
    byte(board.length) + board.map((r) => byte(r.panel) + byte(r.line.length) + r.line.map(byte).join("")).join("");
  return {
    offers, crossSize: crossAt + 1, exprs, panels, pairs, board, boardHex, offersHex: oHex,
    answer: answerItem(answers), candidates: candidatesItem(answers, [field("eligible", oHex)]), positions,
  };
}

// ---------------------------------------------------------------------------------------------
// Runs

export const argsOf = (mask: number, offers?: readonly Offer[]): [string, Value][] => [["offers", value(offersHex(offers ?? maskOffers(mask)))]];
export interface PanelInputs {
  readonly mask?: number;
  readonly offers?: readonly Offer[];
  readonly program?: string;
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export const panelInputs = (o: PanelInputs = {}): RetainInputs => ({
  selection: () => selectionOf(o.program ?? PANEL, []), args: () => argsOf(o.mask ?? 7, o.offers), answers: ["board"],
  candidates: ["eligible"], table: () => [],
});
export const panelRun = (o: PanelInputs = {}): Retained => retain(panelInputs(o));
/** Verify offline with no stores at all: Panel has no slots, so nothing may be asked. */
export function verifyPanel(claim: Claim, o: PanelInputs = {}): Verified {
  const never = () => { throw new Error("a verification of Panel asks nothing"); };
  const r: Recipient = { ...panelInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r, { rosters: never, bodies: never, held: never });
}

// ---------------------------------------------------------------------------------------------
// Sites

/** The four instructions of one landed run, on execution or on a calculation. */
export interface Sites {
  op(k: number): OperationRun;
  vals(k: number): ValuesRun;
  sum(k: number): SummaryRun;
}
export const execSites = (r: ProgramRun, base = 0): Sites => ({
  op: (k) => {
    const e = runInstruction(r, base + k);
    assert.ok(e.executed && e.operation !== null);
    return e.operation;
  },
  vals: (k) => {
    const e = runInstruction(r, base + k);
    assert.ok(e.executed && e.values !== null);
    return e.values;
  },
  sum: (k) => {
    const e = runInstruction(r, base + k);
    assert.ok(e.executed && e.summary !== null);
    return e.summary;
  },
});
export const calcSites = (calc: BasisCalculation, base = 0): Sites => ({
  op: (k) => {
    const c = calculationInstruction(calc, 0, base + k);
    assert.ok(c.executed && (c.operation === "join" || c.operation === "where" || c.operation === "project" || c.operation === "match" || c.operation === "expand"));
    return c.run;
  },
  vals: (k) => {
    const c = calculationInstruction(calc, 0, base + k);
    assert.ok(c.executed && c.operation === "values");
    return c.run;
  },
  sum: (k) => {
    const c = calculationInstruction(calc, 0, base + k);
    assert.ok(c.executed && c.operation === "summarize");
    return c.run;
  },
});

export { sha, unhex, hex, bs, ar, tx };
