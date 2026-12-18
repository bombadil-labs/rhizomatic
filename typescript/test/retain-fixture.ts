// Helpers for slice 4.17 (docs/alg2/4-17-retain-replay.md): run the Replay entry on fresh inputs,
// close every route and the decision function afterwards, and check one retained success against an
// evaluation derived independently by the hand encoder of ./replay-fixture.ts. The expected
// evaluation of each case is assembled here from fixture data alone: revisions from the column
// coordinates, requests in 14 §2 order from each question's own bytes, authorities from the roster
// each store lists and authentications from the author proofs each store holds. No witness code
// builds an expected value.

import assert from "node:assert/strict";
import { inspectCoverage } from "../src/coverage.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { basisDigest } from "../src/basis.ts";
import { linkEntry } from "../src/produce.ts";
import { requestQuestion } from "../src/request.ts";
import { rootBindingBytes, rootBindingDigest } from "../src/root.ts";
import { decodeReplayItem, evaluationAuthentication, evaluationAuthentications, evaluationRequest, evaluationRequests, replayItemBytes,
  replayItemDigest, sameReplayItem } from "../src/replay.ts";
import {
  isReplayRecord, replayRecordBasis, replayRecordEntry, replayRecordEvaluation, replayRecordLinks, replayRecordOccurrenceCount,
  replayRecordOccurrences, replayRecordProof, replayRecordReplay, replayRecordRoot, RetainWork, runReplay, type ReplayRecord, type RunReplayResult,
} from "../src/retain.ts";
import { decodeValuePair, encodeValuePair, type Value } from "../src/value.ts";
import type { Decision } from "../src/program.ts";
import type { Evidence } from "./computed-fixture.ts";
import { clean, hex, J, K, sha, unhex } from "./hand.ts";
import { EMPTY_RECORD } from "./basis-fixture.ts";
import { checkItem, type Inputs } from "./produce-fixture.ts";
import { evaluationHex, rebuild, replayHex, type Authority, type EvaluationSpec, type Request } from "./replay-fixture.ts";

export { EMPTY_RECORD };

/** A checked Value from its pair hex. */
export function valueOf(pairHex: string): Value {
  const d = decodeValuePair(unhex(clean(pairHex)));
  assert.ok(d.ok, "a fixture pair decodes");
  return d.value;
}
export const emptyContext = () => valueOf(EMPTY_RECORD);

export interface RetainInputs extends Inputs {
  /** The context pair; the empty record unless given. */
  readonly context?: () => Value;
}

export interface Retained {
  readonly r: RunReplayResult;
  readonly log: unknown[];
  readonly seen: Decision[];
  readonly meter: RetainWork;
}

/**
 * Run the Replay entry once on a fresh table. Afterwards every route and the decision function is
 * closed: a later call throws, so inspection that reached a route would fail the test.
 */
export function retain(o: RetainInputs, meter: RetainWork = new RetainWork()): Retained {
  const log: unknown[] = [];
  const seen: Decision[] = [];
  let closed = false;
  const push = log.push.bind(log);
  Object.defineProperty(log, "push", {
    value: (...xs: unknown[]) => {
      if (closed) throw new Error("a route was called after the run");
      return push(...xs);
    },
  });
  try {
    const r = runReplay(o.selection(), o.args() as never, o.answers, o.candidates ?? [], "replay", o.batch ?? false, o.clock ?? null,
      o.table(log) as never, (o.assignments ?? []) as never, (o.restrictions ?? []) as never, (d) => {
        if (closed) throw new Error("a decision was asked after the run");
        seen.push(d);
        return o.decide === undefined ? true : o.decide(d);
      }, o.context === undefined ? emptyContext() : o.context(), meter);
    return { r, log, seen, meter };
  } finally {
    closed = true;
  }
}

// ---------------------------------------------------------------------------------------------
// Independent expectations

/** The top-level items of one CBOR array, as hex, by a small test walker. */
export function arrayItems(h: string): string[] {
  const b = unhex(clean(h));
  const end = (at: number): number => {
    const x = b[at]!;
    const major = x >> 5;
    const info = x & 31;
    let n = info;
    let next = at + 1;
    if (info >= 24) {
      const w = 1 << (info - 24);
      n = 0;
      for (let i = 0; i < w; i += 1) n = n * 256 + b[next + i]!;
      next += w;
    }
    if (major === 2 || major === 3) return next + n;
    if (major === 4) {
      let y = next;
      for (let i = 0; i < n; i += 1) y = end(y);
      return y;
    }
    if (major === 6) return end(next);
    return next;
  };
  const x = b[0]!;
  assert.equal(x >> 5, 4, "an array");
  let n = x & 31;
  let at = 1;
  if (n >= 24) {
    const w = 1 << (n - 24);
    n = 0;
    for (let i = 0; i < w; i += 1) n = n * 256 + b[1 + i]!;
    at += w;
  }
  const out: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const e = end(at);
    out.push(hex(b.subarray(at, e)));
    at = e;
  }
  assert.equal(at, b.length);
  return out;
}

/** The index Text and key pair hex of a q of 06 §1, read from its own bytes. */
export function questionParts(q: string): { readonly index: string; readonly key: string } {
  const items = arrayItems(q);
  assert.equal(items.length, 10);
  return { index: textOf(items[8]!), key: items[9]! };
}
/** The Text of one encoded Text item. */
export function textOf(item: string): string {
  const b = unhex(item);
  assert.equal(b[0]! >> 5, 3);
  const info = b[0]! & 31;
  const skip = info < 24 ? 1 : 1 + (1 << (info - 24));
  return Buffer.from(b.subarray(skip)).toString("utf8");
}

/** One demanded use: the component name, its exact q, the accepted authorities and every accepted author proof of its bodies. */
export interface Use {
  readonly name: string;
  readonly q: string;
  readonly authorities: readonly Authority[];
  readonly proofs: readonly string[];
}

/** The signed fixtures with K speaking and J observing, one receipt each (06 §2). */
export function coveredUse(name: string, q: string, ev: Evidence): Use {
  return { name, q: clean(q), authorities: [[K, J, sha(ev.o)]], proofs: [hex(ev.po), hex(ev.pz)] };
}

const utf8Order = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
const hexOrder = (a: string, b: string) => Buffer.compare(Buffer.from(a, "hex"), Buffer.from(b, "hex"));

/**
 * The evaluation of 15 §§1–2 by hand: revisions sorted by UTF-8 name, each distinct (name, q) once
 * in 14 §2 order (name, index, then the key pair's octets), every request strict, and the set of all
 * accepted proofs ordered by their 167 octets.
 */
export function expectedSpec(o: {
  readonly invocation: string;
  readonly revisions: readonly (readonly [string, string])[];
  readonly context?: string;
  readonly uses: readonly Use[];
}): EvaluationSpec {
  const revisions = [...o.revisions].sort(([a], [b]) => utf8Order(a, b));
  const distinct = new Map<string, Use>();
  for (const u of o.uses) {
    const k = `${u.name}\u0000${clean(u.q)}`;
    const prior = distinct.get(k);
    if (prior !== undefined) {
      assert.deepEqual(prior.authorities, u.authorities, "one q, one decided roster");
      continue;
    }
    distinct.set(k, u);
  }
  const requests: Request[] = [...distinct.values()].map((u) => {
    const { index, key } = questionParts(clean(u.q));
    return { name: u.name, index, key, strict: "f5", authorities: [...u.authorities].sort(([a], [b]) => hexOrder(a, b)) };
  }).sort((a, b) => utf8Order(a.name, b.name) || utf8Order(a.index, b.index) || hexOrder(a.key, b.key));
  const proofs = [...new Set(o.uses.flatMap((u) => u.proofs.map(clean)))].sort(hexOrder);
  return { invocation: o.invocation, revisions, context: o.context ?? EMPTY_RECORD, requests, authentications: proofs };
}

// ---------------------------------------------------------------------------------------------
// Checking one retained success

export interface Expected {
  /** The whole evaluation, hex, derived before the run. */
  readonly evaluation: string;
  /** The Basis length and digest, when published or derived. */
  readonly basis?: readonly [number, string];
  /** The exact root invocation bytes, hex, when published or derived. */
  readonly invocation?: string;
}

/**
 * Every check of one retained success: the evaluation and Replay byte for byte, length and digest;
 * both read again at their expected addresses; each rebuilt by hand from inspection; the Basis and
 * its projections as in 4.10; the invocation digest named by the evaluation equal to the root's;
 * and every link followed both ways. Returns the record.
 */
export function checkRecord(p: Retained, x: Expected): ReplayRecord {
  const r = p.r;
  assert.ok(r.outcome.ok, `a success, not ${r.outcome.ok ? "" : `${r.outcome.reason} ${JSON.stringify(r.outcome.site)}`}`);
  const rec = r.record!;
  assert.ok(isReplayRecord(rec));
  assert.equal(replayRecordBasis(rec), r.basis);
  assert.equal(replayRecordLinks(rec), r.links);
  const evaluation = replayRecordEvaluation(rec);
  const replay = replayRecordReplay(rec);
  const e = clean(x.evaluation);
  assert.equal(hex(replayItemBytes(evaluation)), e, "the evaluation byte for byte");
  assert.equal(hex(replayItemDigest(evaluation)), sha(e));
  checkItem(r as never, x.basis?.[0] ?? null, x.basis?.[1] ?? null);
  const basisSha = x.basis?.[1] ?? hex(basisDigest(r.basis!));
  const expectedReplay = replayHex(sha(e), basisSha);
  assert.equal(hex(replayItemBytes(replay)), expectedReplay, "the Replay byte for byte");
  // Read both again at their expected addresses.
  for (const [kind, item, bytes] of [["evaluation", evaluation, e], ["replay", replay, expectedReplay]] as const) {
    const d = decodeReplayItem(kind, unhex(bytes), unhex(sha(bytes)));
    assert.ok(d.ok);
    assert.ok(sameReplayItem(d.item, item));
    assert.equal(rebuild(d.item), bytes, "rebuilt by hand from inspection");
  }
  const root = replayRecordRoot(rec);
  assert.equal(e.slice(72, 72 + 64), hex(rootBindingDigest(root)), "the evaluation names the root");
  if (x.invocation !== undefined) assert.equal(hex(rootBindingBytes(root)), clean(x.invocation));
  followLinks(rec);
  return rec;
}

/**
 * Follow every link both ways: each request position to its run entry and original strict use, the
 * use's own authorities equal to the evaluation's, each accepted proof occurrence to its
 * authentication (the same 167 octets) and each authentication back to exactly its occurrences, in
 * order. Returns the occurrences per authentication.
 */
export function followLinks(rec: ReplayRecord): { request: number; issuer: number; role: "observation" | "receipt"; proof: number }[][] {
  const ev = replayRecordEvaluation(rec);
  const n = evaluationRequests(ev);
  const links = replayRecordLinks(rec);
  const expected: { request: number; issuer: number; role: "observation" | "receipt"; proof: number }[][] =
    Array.from({ length: evaluationAuthentications(ev) }, () => []);
  for (let p = 0; p < n; p += 1) {
    const { entry, demand } = replayRecordEntry(rec, p);
    assert.equal(entry, linkEntry(links, p));
    assert.equal(demand.mode, "strict");
    const q = evaluationRequest(ev, p);
    const { index, key } = requestQuestion(demand.request);
    assert.deepEqual([index, hex(encodeValuePair(key).bytes)], [q.index, hex(encodeValuePair(q.key).bytes)]);
    const cov = inspectCoverage(demand.coverage);
    assert.deepEqual(cov.issuers.map((i) => [hex(i.issuer), hex(i.observer), hex(i.observation.ref)]),
      q.authorities.map((a) => [hex(a.issuer), hex(a.observer), hex(a.observation)]));
    // The standalone response and each row's evidence are recoverable from the same use.
    if (demand.mode === "strict") {
      const resp = inspectResponse(demand.response);
      assert.equal(sha(resp.bytes), hex(cov.digest!));
      for (let k = 0; k < resp.rows; k += 1) rowEvidence(demand.response, k);
    }
    cov.issuers.forEach((iss, i) => {
      for (const role of ["observation", "receipt"] as const) {
        const body = role === "observation" ? iss.observation : iss.receipt;
        if (body === null) {
          assert.throws(() => replayRecordProof(rec, p, i, role, 0), RangeError);
          continue;
        }
        body.proofs.forEach((proof, k) => {
          const a = replayRecordProof(rec, p, i, role, k);
          assert.equal(hex(evaluationAuthentication(ev, a).proof), hex(proof));
          expected[a]!.push({ request: p, issuer: i, role, proof: k });
        });
        assert.throws(() => replayRecordProof(rec, p, i, role, body.proofs.length), RangeError);
      }
    });
  }
  for (let a = 0; a < expected.length; a += 1) {
    assert.ok(expected[a]!.length > 0, "every authentication has an occurrence");
    assert.deepEqual(replayRecordOccurrences(rec, a), expected[a]);
    assert.equal(replayRecordOccurrenceCount(rec, a), expected[a]!.length);
  }
  return expected;
}

/** The hex of the evaluation of a spec. */
export const evaluationOf = (s: EvaluationSpec) => evaluationHex(s);

// ---------------------------------------------------------------------------------------------
// A root by hand from the test's own inputs

import { valuePairHex, rootHex, type Component } from "./invocation-fixture.ts";

/** Column metadata as a test supplies it. */
export interface ColumnLike {
  readonly name: string;
  readonly source: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly (readonly [number, bigint, boolean])[];
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
}
/**
 * The 13 §1 root of a run with no publications and no restrictions, by the hand encoder, from the
 * program bytes, the supplied arguments in parameter order, the output ordinals, the clock and each
 * root slot's table positions.
 */
export function handRoot(o: {
  readonly program: string; readonly args: readonly Value[]; readonly outputs: readonly number[]; readonly candidates: readonly number[];
  readonly at: bigint | null; readonly batch?: boolean; readonly columns: readonly ColumnLike[]; readonly slots: readonly (readonly number[])[];
}): string {
  const comp = (c: ColumnLike): Component =>
    [c.name, hex(c.source), hex(c.boundary), c.cutoffs.map(([op, t, inc]) => [op, t, inc] as const), [hex(c.trust.authority), hex(c.trust.choice)]];
  return rootHex({
    pin: sha(o.program), publications: [], args: o.args.map(valuePairHex), outputs: o.outputs, candidates: o.candidates, level: "replay",
    at: o.at, batch: o.batch ?? false, slots: o.slots.map((s) => s.map((j) => comp(o.columns[j]!))), restrictions: [],
  });
}
