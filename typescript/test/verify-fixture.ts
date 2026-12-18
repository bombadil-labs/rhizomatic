// Hand fixtures for slice 4.4 (docs/alg2/4-4-verify-support.md). Every expected item, digest and
// answer is assembled here or in the test from chapter 12 and the published rows by the hand
// encoders of ./support-fixture.ts and ./result-fixture.ts, never by witness code. The witness is
// called only to turn hand bytes into the handles a recipient holds (a decoded report or refusal)
// and, in the tests, to verify.

import assert from "node:assert/strict";
import { decodeResult, type PortableResult } from "../src/result.ts";
import { decodeSupport, type SupportReport } from "../src/support.ts";
import { verifySupport, VerifyWork, type ExpectedSide, type Verification } from "../src/verify.ts";
import { answerItem, candidatesItem, refusalItem } from "./result-fixture.ts";
import { rec } from "./hand.ts";
import {
  ar, bs, hex, int, obs, outcome, pinOf, reportHex, sha, sixSets, tripleRow, tx, unhex, verdictRow, type HandSide, type Part,
} from "./support-fixture.ts";

export { ar, bs, hex, int, obs, outcome, pinOf, reportHex, sha, sixSets, tripleRow, tx, unhex, verdictRow, type HandSide, type Part };

// ---------------------------------------------------------------------------------------------
// An intent: one side as the recipient establishes it, with the observation spelled structurally.

export type Status = "missing" | "withheld" | "interrupted";
export type Site = readonly (readonly [string, bigint | number])[];
export type IntentObservation =
  | { readonly level: "answer" | "candidates"; readonly digest: string }
  | { readonly reason: string; readonly site: Site }
  | Status;
export interface Intent {
  readonly expected: string;
  readonly verdict: string;
  readonly support: string;
  readonly unit: string;
  readonly actual: string | null;
  readonly obs: IntentObservation;
}

export const success = (level: "answer" | "candidates", item: string): IntentObservation => ({ level, digest: sha(item) });

/** The side record of a hand report. */
export function handSide(i: Intent): HandSide {
  const o = i.obs;
  const observation = typeof o === "string" ? obs[o]()
    : "level" in o ? obs[o.level](o.digest)
      : obs.refusal(o.reason, o.site);
  return { expected: i.expected, verdict: i.verdict, support: i.support, unit: i.unit, actual: i.actual, observation };
}

/** A received 4.2 result from a hand item. */
export const received = (h: string): PortableResult => {
  const d = decodeResult(unhex(h), unhex(sha(h)));
  assert.ok(d.ok, `a hand result decodes: ${d.ok ? "" : d.reason}`);
  return d.result;
};

/** A fresh expectation for the witness: new octets every call, a refusal as its sealed 4.2 result. */
export function expectation(i: Intent): ExpectedSide {
  const o = i.obs;
  const observation = typeof o === "string" ? o
    : "level" in o ? { level: o.level, digest: unhex(o.digest) }
      : received(refusalItem(o.reason, o.site));
  return { expectedPin: unhex(i.expected), verdictLabel: i.verdict, supportLabel: i.support, unit: i.unit, actualPin: i.actual === null ? null : unhex(i.actual), observation };
}

/** A received report from a hand item, checked against its digest. */
export const report = (h: string): SupportReport => {
  const d = decodeSupport(unhex(h), unhex(sha(h)));
  assert.ok(d.ok, `a hand report decodes: ${d.ok ? "" : d.reason}`);
  return d.report;
};

// ---------------------------------------------------------------------------------------------
// A fixed local table: digest hex to hand items, each reply fresh views, every request logged.

export interface Table {
  readonly lookup: (digest: Uint8Array) => Uint8Array[];
  /** The hex of each requested digest, in order. */
  readonly log: string[];
}
/** By default each item is filed under its own SHA-256; `under` files items under any digest. */
export function table(items: readonly string[], under: Readonly<Record<string, readonly string[]>> = {}): Table {
  const map = new Map<string, string[]>();
  for (const it of items) {
    const k = sha(it);
    map.set(k, [...(map.get(k) ?? []), it]);
  }
  for (const [k, list] of Object.entries(under)) map.set(k, [...(map.get(k) ?? []), ...list]);
  const log: string[] = [];
  return { log, lookup: (d) => { log.push(hex(d)); return (map.get(hex(d)) ?? []).map(unhex); } };
}

/** One check with fresh expectations; returns the answer and the meter. */
export function verify(r: SupportReport, b: Intent, a: Intent, t: Table, m: VerifyWork = new VerifyWork()): Verification {
  return verifySupport(r, expectation(b), expectation(a), t.lookup, m);
}

// ---------------------------------------------------------------------------------------------
// Result bytes §§2–3: JK, K, V, the zero-witness item, and the §2 refusal

export const P1 = pinOf("01");
export const T3 = { v: ar("0d", rec(["question", "02"], ["verdict", "00"])), s: ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "02"])) };
const text = (s: string): Part => ({ key: s, hex: tx(s) });
const TRUE = { key: "1", hex: "f5" };
export const V3 = [verdictRow(text("z"), TRUE)];
export const JK_ROWS = [tripleRow(text("z"), TRUE, text("J")), tripleRow(text("z"), TRUE, text("K"))];
export const K_ROWS = [tripleRow(text("z"), TRUE, text("K"))];
const v3 = ar(...V3.map((r) => r.hex));
export const ITEM = {
  JK: candidatesItem([["v", T3.v, v3]], [["s", T3.s, ar(...JK_ROWS.map((r) => r.hex))]]),
  K: candidatesItem([["v", T3.v, v3]], [["s", T3.s, ar(...K_ROWS.map((r) => r.hex))]]),
  V: answerItem([["v", T3.v, v3]]),
  zero: candidatesItem([["v", T3.v, v3]], [["s", T3.s, ar()]]),
  inspect: refusalItem("incomplete", [["instructions", 0], ["instructions", 2]]),
};
export const SITE2: Site = [["instructions", 0], ["instructions", 2]];
export const side3 = (o: IntentObservation, over: Partial<Intent> = {}): Intent =>
  ({ expected: P1, verdict: "v", support: "s", unit: "label", actual: P1, obs: o, ...over });
export const JK = side3(success("candidates", ITEM.JK));
export const K = side3(success("candidates", ITEM.K));
export const CH3 = (sets: readonly string[]) => outcome.changes("02", "00", "02", sets);
export const SETS3 = sixSets(V3, JK_ROWS, V3, K_ROWS);
export const REPORT3 = reportHex(handSide(JK), handSide(K), CH3(SETS3));
/** A hand report from two intents and an outcome item. */
export const reportOf = (b: Intent, a: Intent, out: string) => reportHex(handSide(b), handSide(a), out);

// ---------------------------------------------------------------------------------------------
// Result bytes §9: X and Y

export const ref32 = (o: string): Part => ({ key: o.repeat(32), hex: bs(o.repeat(32)) });
const [u, x, y] = [ref32("00"), ref32("11"), ref32("22")];
const [Jk, Kk, Lk] = [ref32("33"), ref32("44"), ref32("55")];
const [hold, review, ship] = [text("hold"), text("review"), text("ship")];
export const VT9 = ar("0d", rec(["question", "06"], ["verdict", "02"]));
export const ST9 = ar("0d", rec(["question", "06"], ["verdict", "02"], ["witness", "07"]));
export const A9 = [verdictRow(x, review), verdictRow(x, hold), verdictRow(y, review)];
export const B9 = [verdictRow(x, review), verdictRow(x, ship), verdictRow(y, review)];
export const S9 = [tripleRow(x, review, Kk), tripleRow(x, hold, Jk), tripleRow(x, ship, Lk), tripleRow(u, hold, Jk)];
export const T9 = [tripleRow(x, ship, Jk), tripleRow(x, hold, Jk), tripleRow(y, review, Lk), tripleRow(u, hold, Jk)];
export const sorted = (rows: readonly { key: string; hex: string }[]) => ar(...rows.slice().sort((a, b) => (a.key < b.key ? -1 : 1)).map((r) => r.hex));
export const ITEM9 = {
  X: answerItem([["v", VT9, sorted(A9)], ["s", ST9, sorted(S9)]]),
  Y: candidatesItem([["backing", ST9, sorted(T9)]], [["decisions", VT9, sorted(B9)]]),
  refusal: refusalItem("incomplete", [["instructions", 1], ["instructions", 9007199254740993n]]),
};
export const P2 = pinOf("02");
export const X9: Intent = { expected: P1, verdict: "v", support: "s", unit: "signer Key", actual: P1, obs: success("answer", ITEM9.X) };
export const Y9: Intent = { expected: P2, verdict: "decisions", support: "backing", unit: "signer Key", actual: P2, obs: success("candidates", ITEM9.Y) };
export const CH9 = (sets: readonly string[]) => outcome.changes("06", "02", "07", sets);
export const parts9 = { u, x, y, Jk, Kk, Lk, hold, review, ship };

// ---------------------------------------------------------------------------------------------
// Result bytes §10

export const P3 = pinOf("03");
const third = { key: "a", hex: ar(int(1), int(3)) };
const half = { key: "b", hex: ar(int(1), int(2)) };
const none = { key: "0", hex: ar() };
const someOk = { key: "1ok", hex: ar(tx("ok")) };
const wAA = { key: "aa", hex: ar(tx("aa")) };
const wZ = { key: "z", hex: ar(tx("z")) };
export const VT10 = ar("0d", rec(["question", "01"], ["verdict", ar("0b", "02")]));
export const ST10 = ar("0d", rec(["question", "01"], ["verdict", ar("0b", "02")], ["witness", ar("0d", "02")]));
export const V10 = [verdictRow(third, none), verdictRow(half, someOk)];
export const T10 = [tripleRow(third, none, wAA), tripleRow(third, none, wZ), tripleRow(half, someOk, wAA), tripleRow(half, someOk, wZ)];
export const ITEM10 = {
  before: candidatesItem([["v", VT10, sorted(V10)]], [["s", ST10, ar()]]),
  after: candidatesItem([["v", VT10, sorted(V10)]], [["s", ST10, sorted(T10)]]),
};
export const B10: Intent = { expected: P3, verdict: "v", support: "s", unit: "tags", actual: P3, obs: success("candidates", ITEM10.before) };
export const A10: Intent = { ...B10, obs: success("candidates", ITEM10.after) };
export const CH10 = (sets: readonly string[]) => outcome.changes("01", ar("0b", "02"), ar("0d", "02"), sets);
