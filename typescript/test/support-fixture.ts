// Hand fixtures for slice 4.3 (docs/alg2/4-3-support.md): a hand encoder of chapter 12 §3 support
// reports and a hand model of the six relations of chapter 10 §4. Every expected item is assembled
// here from chapter 12, the hand result items of ./result-fixture.ts and the published rows; no
// witness code builds an expected value or set. The model works on rows the test spells out, each a
// list of hand payload hex strings with an explicit sort key that the test derives from chapter 01.

import assert from "node:assert/strict";
import { ar, bs, clean, hd, hex, int, sha, tx, unhex } from "./result-fixture.ts";
import { NULL } from "./hand.ts";
export { NULL } from "./hand.ts";

export { ar, bs, clean, hd, hex, int, sha, tx, unhex };

// ---------------------------------------------------------------------------------------------
// Chapter 12 §3 by hand

export const pinOf = (octet: string) => octet.repeat(32);

/** The observation item of a side record. */
export const obs = {
  answer: (digest: string) => ar(tx("answer"), bs(digest)),
  candidates: (digest: string) => ar(tx("candidates"), bs(digest)),
  refusal: (reason: string, site: readonly (readonly [string, bigint | number])[]) =>
    ar(tx("refusal"), tx(reason), ar(...site.map(([s, o]) => ar(tx(s), int(o))))),
  missing: () => ar(tx("missing")),
  withheld: () => ar(tx("withheld")),
  interrupted: () => ar(tx("interrupted")),
};

export interface HandSide {
  readonly expected: string;
  readonly verdict: string;
  readonly support: string;
  readonly unit: string;
  readonly actual: string | null;
  readonly observation: string;
}
/** [expectedPin, verdictLabel, supportLabel, unit, actualPin, observation]. */
export const sideHex = (s: HandSide) =>
  ar(bs(s.expected), tx(s.verdict), tx(s.support), tx(s.unit), s.actual === null ? NULL : bs(s.actual), s.observation);

export const outcome = {
  status: () => ar(tx("status")),
  insufficient: () => ar(tx("insufficient-observation")),
  incompatible: () => ar(tx("incompatible-comparison")),
  /** Q, V and W type items once, then the six Set payloads in wire order. */
  changes: (q: string, v: string, w: string, sets: readonly string[]) => {
    assert.equal(sets.length, 6);
    return ar(tx("changes"), q, v, w, ...sets);
  },
};

export const reportHex = (before: HandSide, after: HandSide, out: string) =>
  ar(tx("rhizomatic.support"), "02", tx("preview.1"), sideHex(before), sideHex(after), out);

/** Octets and SHA-256 of a hex item. */
export const measure = (h: string): [number, string] => [unhex(h).length, sha(h)];

// ---------------------------------------------------------------------------------------------
// The six relations by hand (10 §4)

/** A row: its payload hex and a sort key whose plain string order the test derives from chapter 01. */
export interface HandRow {
  readonly key: string;
  readonly hex: string;
}
/** A verdict (q, v) or a triple (q, v, w), each part with its own key and payload. */
export interface Part {
  readonly key: string;
  readonly hex: string;
}
export const verdictRow = (q: Part, v: Part): HandRow & { pair: string } =>
  ({ key: `${q.key}\u0000${v.key}`, pair: `${q.key}\u0000${v.key}`, hex: ar(q.hex, v.hex) });
export const tripleRow = (q: Part, v: Part, w: Part): HandRow & { pair: string } =>
  ({ key: `${q.key}\u0000${v.key}\u0000${w.key}`, pair: `${q.key}\u0000${v.key}`, hex: ar(q.hex, v.hex, w.hex) });

type Keyed = HandRow & { pair: string };
const byKey = (a: Keyed, b: Keyed) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
/** A Set payload in the order of the keys. Keys must be distinct. */
export const setHex = (rows: readonly Keyed[]) => {
  const s = rows.slice().sort(byKey);
  for (let i = 1; i < s.length; i += 1) assert.notEqual(s[i - 1]!.key, s[i]!.key, "a hand set repeats a row");
  return ar(...s.map((r) => r.hex));
};

/** The six relations of 10 §4 by set difference on the keys, each as a Set payload in wire order. */
export function sixSets(A: readonly Keyed[], S: readonly Keyed[], B: readonly Keyed[], T: readonly Keyed[]): string[] {
  const keys = (rows: readonly Keyed[]) => new Set(rows.map((r) => r.key));
  const a = keys(A);
  const b = keys(B);
  const retainedS = S.filter((t) => a.has(t.pair));
  const retainedT = T.filter((t) => b.has(t.pair));
  const both = new Set([...a].filter((k) => b.has(k)));
  const sk = keys(retainedS);
  const tk = keys(retainedT);
  return [
    setHex(B.filter((r) => !a.has(r.key))),
    setHex(A.filter((r) => !b.has(r.key))),
    setHex(retainedT.filter((t) => !sk.has(t.key) && both.has(t.pair))),
    setHex(retainedS.filter((t) => !tk.has(t.key) && both.has(t.pair))),
    setHex(S.filter((t) => !a.has(t.pair))),
    setHex(T.filter((t) => !b.has(t.pair))),
  ];
}
