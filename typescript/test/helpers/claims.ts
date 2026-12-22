// Replay claims: result items, column totals and pair encodings.

import assert from "node:assert/strict";
import { basisBytes } from "../../src/basis.ts";
import { replayItemBytes } from "../../src/replay.ts";
import { encodeObservation, projectResult, resultBytes } from "../../src/result.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../../src/retain.ts";
import { rootBindingBytes } from "../../src/root.ts";
import { encodeValuePair, type OperationRun, type Value } from "../../src/value.ts";
import { ar, author, bs, clean, hex, sha, tx, unhex } from "../hand.ts";
import type { Component } from "../invocation-fixture.ts";
import { X } from "../policy-fixture.ts";
import { claimOf, type Claim } from "../question-fixture.ts";
import { arrayItems, type Retained } from "../retain-fixture.ts";
import { stipulated } from "./columns.ts";
import { concatenation } from "../calculation-fixture.ts";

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
export const enc = (v: Value) => hex(encodeValuePair(v).bytes);
/** The payload of a pair, after the pair head and the type. */
export const payloadOf = (pair: string) => arrayItems(pair)[1]!;

/** citing position of each found row, from the project operation's own contributor links. */
export function citingOf(distinct: OperationRun, rows: number): number[] {
  const links = distinct.links();
  assert.ok(links.kind === "project");
  const out = new Array<number>(rows).fill(-1);
  links.contributors.forEach((ks, q) => {
    for (const k of ks) {
      assert.equal(out[k], -1, "each found row projects once");
      out[k] = q;
    }
  });
  assert.ok(out.every((q) => q >= 0));
  return out;
}

/** Concatenate without framing: [distinct, octets, SHA-256]. */
export function column(items: readonly string[]): readonly [number, number, string] {
  const all = items.map(clean).join("");
  return [new Set(items.map(clean)).size, unhex(all).length, sha(all)];
}
/** The rows of a standalone Set. */
export const rowsOf = (standalone: string) => arrayItems(arrayItems(standalone)[4]!);
export const sized = (h: string) => [unhex(h).length, sha(h)] as const;
/** The stipulated evidence of one entry of ./rows-fixture.ts with its two deterministic author proofs. */
export const evidenceOf = (q: string, resp: string) => {
  const ev = stipulated(q, resp);
  return { o: ev.o, z: ev.z, po: author(ev.o), pz: author(ev.z) };
};
export const streamHex = (s: readonly number[]) => s.map((n) => {
  assert.ok(Number.isInteger(n) && n >= 0 && n < 256, "one octet per number");
  return n.toString(16).padStart(2, "0");
}).join("");
export const replayHex = (evaluation: string, basis: string) =>
  clean(ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(evaluation)), bs(sha(basis))));
export const claimOfItems = (x: Items6): Claim => ({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation });
export const handReplay = (evaluation: string, basis: string) =>
  ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(evaluation)), bs(sha(basis)));
export const measure = (h: string) => [unhex(h).length, sha(h)] as const;
export const columnMeta = (rev: string) => (["L", "R"] as const).map((name) => ({
  name, source: Buffer.from(name, "ascii"), boundary: Uint8Array.of(1), cutoffs: [], trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(1) },
  revision: unhex(rev),
}));
export const comp = (c: ReturnType<typeof columnMeta>[number]): Component =>
  [c.name, hex(c.source), hex(c.boundary), [], [hex(c.trust.authority), hex(c.trust.choice)]];
export const v2 = (n: string) => X.field(X.field(X.row, "value"), n);
export type Letter = "f" | "a" | "b" | "c" | "d";
export const LETTERS: readonly Letter[] = ["f", "a", "b", "c", "d"];
export const OPT_REF = ar("0b", "06");
export const textCmp = (x: string, y: string) => Buffer.compare(Buffer.from(x, "utf8"), Buffer.from(y, "utf8"));

/** Each item's distinct count and the octets and digest of its concatenation over all runs. */
export function checkConcatenations<K extends string>(items: readonly Readonly<Record<K, string>>[], table: Readonly<Record<K, readonly [number, number, string]>>) {
  for (const k of Object.keys(table) as K[]) {
    const list = items.map((x) => x[k]);
    const [distinct, octets, digest] = table[k];
    assert.equal(new Set(list).size, distinct, k);
    assert.deepEqual(concatenation(list), [octets, digest], k);
  }
}

/** The invocation at another level: only the level Text changes (13 §1). */
export const invocationAt = (invocation: string, level: string) => {
  const it = arrayItems(invocation);
  assert.equal(it[8], tx("replay"));
  it[8] = tx(level);
  return ar(...it);
};

/** The claim at each level on one Basis, checked against the published invocation and Replay digests. */
export function levelClaims<L extends string>(x: Items6, table: Readonly<Record<L, readonly string[]>>): Map<L, Claim> {
  const claims = new Map<L, Claim>();
  for (const level of Object.keys(table) as L[]) {
    const invocation = invocationAt(x.invocation, level);
    const ev = arrayItems(x.evaluation);
    ev[3] = bs(sha(invocation));
    const claim = claimOf(ar(...ev), x.basis, invocation);
    assert.deepEqual([sha(claim.invocation), sha(claim.replay)], table[level], level);
    claims.set(level, claim);
  }
  return claims;
}

/** As levelClaims, with the invocation's length in the table too. */
export function sizedLevelClaims<L extends string>(x: Items6, table: Readonly<Record<L, readonly (number | string)[]>>): Map<L, Claim> {
  const claims = new Map<L, Claim>();
  for (const level of Object.keys(table) as L[]) {
    const invocation = invocationAt(x.invocation, level);
    const ev = arrayItems(x.evaluation);
    ev[3] = bs(sha(invocation));
    const claim = claimOf(ar(...ev), x.basis, invocation);
    assert.deepEqual([unhex(claim.invocation).length, sha(claim.invocation), sha(claim.replay)], table[level], level);
    claims.set(level, claim);
  }
  return claims;
}
