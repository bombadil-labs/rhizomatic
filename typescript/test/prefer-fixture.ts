// Hand fixtures for slice 3.50 (docs/alg2/3-50-ordered-choices.md): Prefer of vectors/alg2/replay.md
// §24, rebuilt from the notation that §24 prints by the hand encoders of ./hand.ts and
// ./policy-fixture.ts, the typed arguments of its runs and an independent hand model of every board
// and choice. The model reads only the offers table of §24 and the Refs and keys of two tools §1
// (./connect-fixture.ts); it orders by chapter 01 by hand (Bool false before true, Text by UTF-8
// octets, Entity and Ref by octets) and never calls the witness.
//
// Derivation of the ordered choice (07 §4). O compares eq(row.writer, param preferred) descending,
// so rows written by the preferred key come first, then row.value ascending ("block" < "ship" by
// octets), then the entire offer row ascending. The rows of one group share the key, so the whole
// row compares mapping Refs: m (42…) < n (b5…) < p (c3…), which is also input position order. With
// K: m and p are K's ships, so [m, p] then n's block: positions [0, 2, 1], winner m. With L: n first,
// then the ships in row order: [1, 0, 2]. With J no row matches, the first term ties everywhere and
// the second puts block first: [1, 0, 2] again, a different Basis for the same Candidates. Removing
// m (mask 6) leaves [p, n] for K, p at input position 1. The empty order of mappings keeps input
// order. Values is a Set with producers per element.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import { encodeValue, type Value } from "../src/value.ts";
import { ar, bs, clean, hd, hex, J, K, rec, sha, tx, unhex } from "./hand.ts";
import { decl, I_, opd, program, standalone, X } from "./policy-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { retain, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { L, REFS, utf8 } from "./connect-fixture.ts";

export { ar, bs, clean, hd, hex, J, K, L, REFS, sha, tx, unhex, utf8, X, decl, opd, program, I_ };

export const PREFER_BYTES = new Uint8Array(readFileSync(new URL("../../vectors/alg2/prefer.cbor", import.meta.url)));
export const PREFER_FILE = hex(PREFER_BYTES);
export const PREFER_OCTETS = 989;
export const PREFER_PIN = "f5c7d3f6f924a1d88d4dcab3b05c96dd7eec996dda2abb919bebdbe2323be81f";

// ---------------------------------------------------------------------------------------------
// Types (05 §2): Entity 05, Ref 06, Text 02, Key 07, Number 01, Option 0b, List 0c, Set 0d.

export const KEY_T = rec(["destination", "05"], ["root", "05"]);
export const REQ_ROW = rec(["key", KEY_T]);
export const REQ_T = ar("0d", REQ_ROW);
export const OFFER_ROW = rec(["key", KEY_T], ["mapping", "06"], ["source", "06"], ["value", "02"], ["writer", "07"]);
export const OFFERS_T = ar("0d", OFFER_ROW);
export const BOARD_ROW = rec(["count", "01"], ["key", KEY_T], ["mappings", ar("0c", "06")], ["values", ar("0d", "02")], ["verdicts", ar("0c", "02")],
  ["winner", ar("0b", OFFER_ROW)]);
export const BOARD_T = ar("0d", BOARD_ROW);
export const CHOICE_T = ar("0d", rec(["key", KEY_T], ["verdict", ar("0b", "02")]));

// ---------------------------------------------------------------------------------------------
// Program syntax (11 §§1–3)

export const row = X.row;
export const fld = (n: string) => X.field(X.row, n);
export const PREF_EQ = X.bin("eq", fld("writer"), X.param("preferred"));
export type Term = readonly [expression: string, direction: string];
export const orderOf = (...terms: readonly Term[]) => ar(...terms.map(([e, d]) => ar(e, tx(d))));
export const O_TERMS: readonly Term[] = [[PREF_EQ, "desc"], [fld("value"), "asc"]];
export const O = orderOf(...O_TERMS);
export const FIRST = (order: string = O) => ar(tx("first"), order);
export const LIST = (v: string, order: string = O) => ar(tx("list"), v, order);
export const COLLECT = (v: string) => ar(tx("collect"), v);
export const COUNT = ar(tx("count"));
export const entry = (name: string, reducer: string) => ar(tx(name), reducer);
/** The five reducers of board in declaration order. */
export const REDUCERS: readonly (readonly [string, string])[] = [
  ["winner", FIRST()], ["verdicts", LIST(fld("value"))], ["mappings", LIST(fld("mapping"), orderOf())], ["values", COLLECT(fld("value"))], ["count", COUNT],
];
export const summarize = (K_: string, A: string, E: string, reducers: readonly (readonly [string, string])[]) =>
  ar(tx("summarize"), K_, A, E, ar(...reducers.map(([n, r]) => entry(n, r))));
export const BOARD = (reducers = REDUCERS) => summarize(opd("requests"), opd("offers"), fld("key"), reducers);
export const CHOICE_EXPR = X.record(["key", fld("key")], ["verdict", X.kase(fld("winner"), X.none("02"), "pick", X.some(X.field(X.local("pick"), "value")))]);
export const CHOICE = I_.project(opd("board", "rows"), CHOICE_EXPR);
export const PARAMS = [decl.param("requests", "relation", REQ_T), decl.param("offers", "relation", OFFERS_T), decl.param("preferred", "value", "07")];
export const OUTPUTS = [
  decl.out("choice", CHOICE_T, opd("choice", "rows")), decl.out("board", BOARD_T, opd("board", "rows")), decl.out("eligible", OFFERS_T, opd("offers")),
];
export interface PreferOptions {
  readonly board?: string;
  readonly choice?: string;
  readonly after?: readonly string[];
  readonly outputs?: readonly string[];
  readonly params?: readonly string[];
}
/** Prefer, or one edit of it. */
export const prefer = (o: PreferOptions = {}) => clean(program({
  params: o.params ?? PARAMS,
  instructions: [decl.ins("board", o.board ?? BOARD()), decl.ins("choice", o.choice ?? CHOICE), ...(o.after ?? [])],
  outputs: o.outputs ?? OUTPUTS,
}));
export const PREFER = prefer();

// ---------------------------------------------------------------------------------------------
// Arguments (§24): requests, offers by mask, preferred

export type Pref = "K" | "L" | "J";
export const KEYS: Record<Pref, string> = { K, L, J };
export type Req = "t" | "z";
/** The destination Entity octets of t = (release, R) and z = (z, R). */
export const DEST: Record<Req, string> = { t: utf8("release"), z: "7a" };
export const keyP = (k: Req) => ar(bs(DEST[k]), bs(utf8("R")));
export interface Offer {
  readonly at: Req;
  readonly mapping: string;
  readonly source: string;
  readonly value: string;
  readonly writer: "K" | "L";
}
/** §24's table: bit 0 m, bit 1 n, bit 2 p, all at t. */
export const OFFERS: readonly Offer[] = [
  { at: "t", mapping: "m", source: "e", value: "ship", writer: "K" },
  { at: "t", mapping: "n", source: "s", value: "block", writer: "L" },
  { at: "t", mapping: "p", source: "e", value: "ship", writer: "K" },
];
export const maskOffers = (mask: number): Offer[] => OFFERS.filter((_, i) => (mask & (1 << i)) !== 0);
export const offerP = (o: Offer) => ar(keyP(o.at), bs(REFS[o.mapping]!), bs(REFS[o.source]!), tx(o.value), bs(KEYS[o.writer]));
const octets = (a: string, b: string) => Buffer.compare(unhex(a), unhex(b));
/** Offers in typed order: key (destination then root Entity octets), then mapping Ref octets; equal rows merge. */
export const typedOffers = (xs: readonly Offer[]): Offer[] => {
  const out = xs.slice().sort((x, y) => octets(DEST[x.at], DEST[y.at]) || octets(REFS[x.mapping]!, REFS[y.mapping]!) ||
    octets(REFS[x.source]!, REFS[y.source]!) || octets(utf8(x.value), utf8(y.value)) || octets(KEYS[x.writer], KEYS[y.writer]));
  return out.filter((o, i) => i === 0 || offerP(o) !== offerP(out[i - 1]!));
};
export const requestsHex = (keys: readonly Req[]) => standalone(REQ_T, ar(...[...keys].sort((x, y) => octets(DEST[x], DEST[y])).map((k) => ar(keyP(k)))));
export const offersHex = (xs: readonly Offer[]) => standalone(OFFERS_T, ar(...typedOffers(xs).map(offerP)));
export const preferredHex = (p: Pref) => standalone("07", bs(KEYS[p]));
export const num = (n: number) => ar(hd(0, n), "01");

// ---------------------------------------------------------------------------------------------
// The hand model

export interface BoardRow {
  /** The request's position in the requests Set. */
  readonly request: number;
  readonly key: Req;
  /** Positions in the actual offers Set: the group ascending, then in O order. */
  readonly group: readonly number[];
  readonly ordered: readonly number[];
  readonly winner: number | null;
  readonly verdicts: readonly string[];
  readonly mappings: readonly string[];
  /** Distinct values in Text order and the producers of each. */
  readonly values: readonly string[];
  readonly producers: readonly (readonly number[])[];
}
export interface Model {
  readonly offers: readonly Offer[];
  readonly requests: readonly Req[];
  /** Board rows in result order. */
  readonly board: readonly BoardRow[];
  readonly boardHex: string;
  readonly choiceHex: string;
  /** The §24 position stream of this run, hex. */
  readonly stream: string;
}
export interface PreferRun {
  readonly requests?: readonly Req[];
  readonly mask?: number;
  readonly pref?: Pref;
  /** Offers in place of a mask. */
  readonly offers?: readonly Offer[];
}
/** O by hand: preferred writer first (desc of a Bool), then value octets, then the whole row, which is position. */
export function orderGroup(offers: readonly Offer[], group: readonly number[], pref: Pref, terms: "O" | "none" = "O"): number[] {
  if (terms === "none") return group.slice();
  const hit = (i: number) => (KEYS[offers[i]!.writer] === KEYS[pref] ? 0 : 1);
  return group.slice().sort((x, y) => hit(x) - hit(y) || octets(utf8(offers[x]!.value), utf8(offers[y]!.value)) || x - y);
}
export function model(o: PreferRun = {}): Model {
  const offers = typedOffers(o.offers ?? maskOffers(o.mask ?? 7));
  const pref = o.pref ?? "K";
  const requests = [...(o.requests ?? ["t"])].sort((x, y) => octets(DEST[x], DEST[y]));
  const rows: BoardRow[] = requests.map((key, request) => {
    const group = offers.map((x, i) => [x, i] as const).filter(([x]) => x.at === key).map(([, i]) => i);
    const ordered = orderGroup(offers, group, pref);
    const values = [...new Set(group.map((i) => offers[i]!.value))].sort((a, b) => octets(utf8(a), utf8(b)));
    return {
      request, key, group, ordered, winner: ordered.length === 0 ? null : ordered[0]!, verdicts: ordered.map((i) => offers[i]!.value),
      mappings: group.map((i) => offers[i]!.mapping), values, producers: values.map((v) => group.filter((i) => offers[i]!.value === v)),
    };
  });
  // Board rows by whole row: count first, then key.
  const board = rows.slice().sort((x, y) => x.group.length - y.group.length || octets(DEST[x.key], DEST[y.key]));
  const boardP = (r: BoardRow) => ar(num(r.group.length), keyP(r.key), ar(...r.mappings.map((m) => bs(REFS[m]!))), ar(...r.values.map(tx)),
    ar(...r.verdicts.map(tx)), r.winner === null ? ar() : ar(offerP(offers[r.winner]!)));
  const choiceP = (r: BoardRow) => ar(keyP(r.key), r.winner === null ? ar() : ar(tx(offers[r.winner]!.value)));
  const byte = (n: number) => n.toString(16).padStart(2, "0");
  const stream = byte(board.length) + board.map((r) => byte(r.request) + byte(r.verdicts.length) + r.ordered.map(byte).join("")).join("");
  return {
    offers, requests, board,
    boardHex: standalone(BOARD_T, ar(...board.map(boardP))),
    choiceHex: standalone(CHOICE_T, ar(...rows.map(choiceP))),
    stream,
  };
}

// ---------------------------------------------------------------------------------------------
// Runs

export const NAMES = ["requests", "offers", "preferred"] as const;
export const argsOf = (o: PreferRun = {}): [string, Value][] => [
  ["requests", value(requestsHex(o.requests ?? ["t"]))], ["offers", value(offersHex(o.offers ?? maskOffers(o.mask ?? 7)))],
  ["preferred", value(preferredHex(o.pref ?? "K"))],
];
export interface PreferInputs extends PreferRun {
  readonly program?: string;
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export const preferInputs = (o: PreferInputs = {}): RetainInputs => ({
  selection: () => selectionOf(o.program ?? PREFER, []), args: () => argsOf(o), answers: ["choice"], candidates: ["board", "eligible"], table: () => [],
});
export const preferRun = (o: PreferInputs = {}): Retained => retain(preferInputs(o));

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
export const sized = (h: string) => [unhex(h).length, sha(h)] as const;
/** Verify offline with no stores at all: Prefer has no slots, so nothing may be asked. */
export function verifyPrefer(claim: Claim, o: PreferInputs = {}): Verified {
  const never = () => assert.fail("a verification of Prefer asks nothing");
  const r: Recipient = { ...preferInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r, { rosters: never, bodies: never, held: never });
}
export const enc = (v: Value) => hex(encodeValue(v).bytes);
