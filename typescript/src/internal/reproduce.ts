// Whether the recipient can reproduce a prior report (spec/alg2/15-replay.md §4) under the local
// policy of docs/alg2/4-20-verify-replay.md. ../reproduce.ts holds the public export and documents
// the entry; the driver that binds, checks and executes lives in ./calls.ts, which alone holds the
// key this module checks. The meter's private parts, the limits a test lowers, the evidence supply
// and its delivery schedule never leave here.
//
// The supply replaces every route of the recipient's table after the root: one frozen object per
// column with a pin function, a lookup and an answer function. The pin function matches the
// runner's actual q in its own column against the listed entries by complete bytes and returns
// the roster the 4.19 check already compared. A miss ends the check at once. The first strict
// uses of a group all require true flags before the first delivery.
// The answer function asks the caller's function of the matched evaluation position alone. The
// lookup delivers each body the 4.19 check reached, with its recorded author proofs on the
// schedule of the brief. Nothing here reads a route, a Basis table or a claimed result.

import { encodeRequest, RequestWork, type Request } from "../request.ts";
import { registerGate } from "./acquire.ts";
import { BasisWork } from "./basis.ts";
import { requireCallsKey } from "./calls.ts";
import type { Candidates } from "./coverage.ts";
import { LISTED_LIMITS, listedEvidence, ListedWork, loweredListed, type ListedLimits } from "./listed.ts";
import { lowered, PROGRAM_LIMITS, type ProgramLimits } from "./program.ts";
import { loweredProduce, type ProduceLimits } from "./produce.ts";
import { loweredQuestion, QUESTION_LIMITS, questionEvaluation, questionRequest, QuestionWork, type QuestionLimits, type ReplayQuestion } from "./question.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest, evaluationRequests, REPLAY_LIMITS, ReplayWork } from "./replay.ts";
import { BASIS_LIMITS } from "./basis.ts";
import { loweredRetain, RetainWork, type RetainLimits } from "./retain.ts";
import { loweredRoot, ROOT_LIMITS, type RootLimits } from "./root.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "./sequence.ts";
import { sequenceBounds } from "./decisions.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private limits of one verification, one per stage, each inclusive and each only lowerable:
 * the 4.18 question allowance, the 4.19 check, the root and program of the one binding and run,
 * the run's sequence and joint totals, the Basis and the two retained items. They add no wire rule.
 */
export interface VerifyLimits {
  readonly question: QuestionLimits;
  readonly listed: ListedLimits;
  readonly root: RootLimits;
  readonly program: ProgramLimits;
  readonly sequence: SequenceLimits;
  readonly basis: ProduceLimits;
  readonly retained: RetainLimits;
}

/** The defaults, read at call time: the modules that supply them can load in any order. */
export function verifyDefaults(): VerifyLimits {
  return Object.freeze({
    question: QUESTION_LIMITS, listed: LISTED_LIMITS, root: ROOT_LIMITS, program: PROGRAM_LIMITS, sequence: DEFAULT_SEQUENCE_LIMITS,
    basis: BASIS_LIMITS, retained: REPLAY_LIMITS,
  });
}

/** Every stage's limits, each checked by its own lowering rule (TypeError). Absent stages keep their defaults. For tests. */
export function loweredVerify(limits: unknown): VerifyLimits {
  const d = verifyDefaults();
  if (limits === undefined) return d;
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const x = limits as Partial<Record<keyof VerifyLimits, unknown>>;
  const limit = (k: keyof VerifyLimits) => {
    const value = x[k];
    return value === undefined ? d[k] : value;
  };
  const question = loweredQuestion(limit("question"));
  const listed = loweredListed(limit("listed"));
  const root = loweredRoot(limit("root"));
  const program = lowered(limit("program"));
  const requested = x.sequence;
  let sequence = d.sequence;
  if (requested !== undefined) {
    if (typeof requested !== "object" || requested === null) throw new TypeError("limits must be an object");
    // Keep the checked values across binding and evidence callbacks, never their live source.
    const { joint, ...rest } = sequenceBounds(requested as SequenceLimits);
    sequence = Object.freeze({ ...rest, joint: Object.freeze(joint) });
  }
  const basis = loweredProduce(limit("basis"));
  const retained = loweredRetain(limit("retained"));
  return Object.freeze({ question, listed, root, program, sequence, basis, retained });
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    checks: 0, verified: 0, unverified: 0,
    questions: 0, listings: 0, executions: 0, assemblies: 0,
    comparisons: 0, comparedOctets: 0,
    indexed: 0, indexOctets: 0, keyOctets: 0,
    pins: 0, matched: 0, misses: 0, answers: 0, gates: 0, flagChecks: 0,
    lookups: 0, absent: 0, bodyDeliveries: 0, proofDeliveries: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;
let partsOf: (meter: VerifyWork) => VerifyParts;

/** The meter's private parts, for the driver alone. */
export interface VerifyParts {
  readonly counts: Counters;
  readonly question: QuestionWork;
  readonly listed: ListedWork;
  readonly retain: RetainWork;
  readonly items: ReplayWork;
  readonly bases: BasisWork;
  readonly request: RequestWork;
}

/**
 * Counts of verifications. It only accumulates; every allowance, index and schedule belongs to one
 * check, nested ones on the same meter included. The 4.18 checks count on question exactly as a
 * 4.18 meter would (its root counts the root comparison); the 4.19 check on listed; the one binding
 * and run, the Basis and both retained items on retain exactly as 4.17 counts them (binding, root,
 * execution with every logical use, reuse, both comparisons' candidates and octets, hashes and
 * signatures on retain.produce.root.program); the final comparisons on items and bases. Nothing a
 * caller reads changes a check.
 */
export class VerifyWork {
  readonly #counts = counters();
  readonly #question = new QuestionWork();
  readonly #listed = new ListedWork();
  readonly #retain = new RetainWork();
  readonly #items = new ReplayWork();
  readonly #bases = new BasisWork();
  readonly #request = new RequestWork();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a VerifyWork");
      return (meter as VerifyWork).#counts;
    };
    partsOf = (meter) => Object.freeze({
      counts: meter.#counts, question: meter.#question, listed: meter.#listed, retain: meter.#retain, items: meter.#items, bases: meter.#bases,
      request: meter.#request,
    });
  }

  /** The 4.18 checks: addresses, context, the root comparison, revisions and every listed q. */
  get question() { return this.#question; }
  /** The 4.19 check: rosters, the proof index, the probe comparison and the additional proofs. */
  get listed() { return this.#listed; }
  /** The binding and run (retain.produce.root and its program), the Basis (retain.produce) and both retained items. */
  get retain() { return this.#retain; }
  /** The final byte comparisons of the evaluation and Replay items, and of the Basis. */
  get items() { return this.#items; }
  get bases() { return this.#bases; }
  /** The canonical q bytes read to key the listed entries and each pinned q. */
  get request() { return this.#request; }
  /** Checks begun after every host argument of this entry passed; verified; unverified. */
  get checks() { return this.#counts.checks; }
  get verified() { return this.#counts.verified; }
  get unverified() { return this.#counts.unverified; }
  /** Stage starts: the 4.18 check, the 4.19 check, the one execution and each item assembly (Basis, evaluation, Replay). */
  get questions() { return this.#counts.questions; }
  get listings() { return this.#counts.listings; }
  get executions() { return this.#counts.executions; }
  get assemblies() { return this.#counts.assemblies; }
  /** Final item comparisons begun and the octets they examined, through the first difference. */
  get comparisons() { return this.#counts.comparisons; }
  get comparedOctets() { return this.#counts.comparedOctets; }
  /** Listed entries indexed by column and q, the q octets keyed, and the octets of each pinned q keyed. */
  get indexed() { return this.#counts.indexed; }
  get indexOctets() { return this.#counts.indexOctets; }
  get keyOctets() { return this.#counts.keyOctets; }
  /** Pin calls of the runner, distinct listed positions matched, and misses (no entry, or strict false at a strict use). */
  get pins() { return this.#counts.pins; }
  get matched() { return this.#counts.matched; }
  get misses() { return this.#counts.misses; }
  /** Calls of the caller's answer function. */
  get answers() { return this.#counts.answers; }
  /**
   * docs/alg2/3-64-ready.md: first strict uses checked before their group's first answer, and strict
   * flags compared with the run's actual uses after success (both counted until the first difference).
   */
  get gates() { return this.#counts.gates; }
  get flagChecks() { return this.#counts.flagChecks; }
  /** Internal lookups by Ref, those of an unreached Ref, and the bodies and proofs delivered. */
  get lookups() { return this.#counts.lookups; }
  get absent() { return this.#counts.absent; }
  get bodyDeliveries() { return this.#counts.bodyDeliveries; }
  get proofDeliveries() { return this.#counts.proofDeliveries; }

  /** An independent snapshot of this meter's own counts; each stage meter gives its own. */
  toJSON() {
    return { ...this.#counts };
  }
}

/** The meter's parts. The key guards the transition, the brand the meter. */
export function verifyMeter(key: unknown, meter: unknown): VerifyParts {
  requireCallsKey(key);
  countsOf(meter);
  return partsOf(meter as VerifyWork);
}

// ---------------------------------------------------------------------------------------------
// The evidence supply

/** A free function of one zero-based evaluation position: a 3.24 strict answer. */
export type Answer = (position: number) => unknown;

/** The private supply of one check: one frozen route object per table column, and the final count. */
export interface Supply {
  readonly objects: readonly object[];
  /** Whether the run used every listed position. */
  readonly complete: () => boolean;
}

const latin1 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");

/**
 * The supply of one check (docs/alg2/4-20-verify-replay.md, steps 4–5 and "How to supply the
 * proofs"). Index the listed entries once by recipient column and complete q; each later pin keys
 * its actual q once. Either flag serves a probe; strict true is required at each first strict use,
 * a hit on a probed entry included, checked for the whole group before its first answer
 * (docs/alg2/3-64-ready.md). The roster is the one 4.19 compared. The answer function is asked once
 * for each first strict position, in execution order, with that position only. After success every
 * position must be used and every flag must equal the run's use.
 * Each body Ref with d listed occurrences and k checked author proofs is delivered with the first
 * max(1, k − d + 1) proofs on its first lookup and the next unused proof (or its first) on each later
 * one, counted across the whole execution. A miss throws the caller's stop object.
 */
export function prepareSupply(
  key: unknown, parts: VerifyParts, description: ReplayQuestion, listed: unknown, width: number, answer: Answer, stop: object,
): Supply {
  requireCallsKey(key);
  const c = parts.counts;
  const evidence = listedEvidence(key, listed);
  const ev = questionEvaluation(description);
  const m = evaluationRequests(ev);
  const qm = new QuestionWork();

  // The listed entries, keyed by recipient column and complete q bytes. One q per (column, q).
  const index: (Map<string, number> | undefined)[] = new Array(width);
  const strict = new Uint8Array(m);
  for (let p = 0; p < m; p += 1) {
    const { column, question } = questionRequest(description, p, qm);
    const bytes = encodeRequest(question, parts.request);
    c.indexed++;
    c.indexOctets += bytes.length;
    let at = index[column];
    if (at === undefined) {
      at = new Map();
      index[column] = at;
    }
    const k = latin1(bytes);
    // The 4.16 reader rejects a repeated triple; one name, one column.
    if (at.has(k)) throw new Error("a complete q identifies one listed entry in its column");
    at.set(k, p);
    strict[p] = evaluationRequest(ev, p).strict ? 1 : 0;
  }

  // The recorded proofs in wire order, once each; the reached bodies by exact Ref.
  const n = evaluationAuthentications(ev);
  const proofs: Uint8Array[] = [];
  for (let a = 0; a < n; a += 1) proofs.push(evaluationAuthentication(ev, a).proof);
  const bodyOf = new Map<string, number>();
  evidence.bodies.forEach((b, i) => bodyOf.set(latin1(b.ref), i));
  const lookedUp = new Int32Array(evidence.bodies.length);
  const delivered = new Int32Array(evidence.bodies.length);

  const matched = new Uint8Array(m);
  const answered = new Uint8Array(m);
  /** docs/alg2/3-64-ready.md: positions the run used strictly, through the gate before any answer of their group. */
  const stricted = new Uint8Array(m);
  const pinned = new Map<Request, number>();
  let used = 0;

  const roster = (p: number) => {
    const e = evidence.entries[p]!;
    const out: { readonly issuer: Uint8Array; readonly pin: { readonly observer: Uint8Array; readonly observation: Uint8Array } }[] = [];
    for (let i = 0; i < e.count; i += 1) {
      const x = evidence.issuers[e.first + i]!;
      out.push(Object.freeze({ issuer: x.issuer, pin: Object.freeze({ observer: x.observer, observation: evidence.bodies[x.observation]!.ref }) }));
    }
    return Object.freeze(out);
  };

  const lookup = (ref: Uint8Array): Candidates | null => {
    c.lookups++;
    const b = bodyOf.get(latin1(ref));
    if (b === undefined) {
      c.absent++;
      return null;
    }
    const body = evidence.bodies[b]!;
    const k = body.authentications.length;
    const d = body.occurrences.length / 3;
    const out: Uint8Array[] = [];
    if (lookedUp[b] === 0) {
      const first = Math.min(k, Math.max(1, k - d + 1));
      for (let i = 0; i < first; i += 1) out.push(proofs[body.authentications[i]!]!);
      delivered[b] = first;
    } else if (delivered[b]! < k) {
      out.push(proofs[body.authentications[delivered[b]!]!]!);
      delivered[b] = delivered[b]! + 1;
    } else {
      out.push(proofs[body.authentications[0]!]!);
    }
    lookedUp[b] = lookedUp[b]! + 1;
    c.bodyDeliveries++;
    c.proofDeliveries += out.length;
    return Object.freeze({ bodies: Object.freeze([body.bytes]), proofs: Object.freeze(out) });
  };

  const objects: object[] = [];
  for (let j = 0; j < width; j += 1) {
    const at = index[j];
    const pins = (q: Request) => {
      c.pins++;
      const bytes = encodeRequest(q, parts.request);
      c.keyOctets += bytes.length;
      const p = at === undefined ? undefined : at.get(latin1(bytes));
      // docs/alg2/3-64-ready.md: a probe may use an entry with either flag; the gate checks a strict use.
      if (p === undefined) {
        c.misses++;
        throw stop;
      }
      // The runner asks for pins once per distinct (column, q).
      if (matched[p] === 1) throw new Error("a listed entry is pinned once");
      matched[p] = 1;
      used += 1;
      c.matched++;
      pinned.set(q, p);
      return roster(p);
    };
    // The first strict use of a matched position, new or probed before: strict true or the check
    // stops, before the runner asks for any delivery of the group (docs/alg2/3-64-ready.md).
    const gate = (q: Request) => {
      c.gates++;
      const p = pinned.get(q);
      if (p === undefined) throw new Error("a strict use follows its pins");
      if (stricted[p] === 1) throw new Error("an entry has one first strict use");
      if (strict[p] !== 1) {
        c.misses++;
        throw stop;
      }
      stricted[p] = 1;
    };
    const ask = (q: Request) => {
      const p = pinned.get(q);
      if (p === undefined) throw new Error("an answer follows its pins");
      if (stricted[p] !== 1) throw new Error("an answer follows its gate");
      if (answered[p] === 1) throw new Error("an entry is answered once");
      answered[p] = 1;
      c.answers++;
      const f = answer;
      return f(p);
    };
    const object = Object.freeze({ pins, lookup, answer: ask });
    registerGate(key, object, gate);
    objects.push(object);
  }
  // After success: every listed position used, and each flag exactly as the run used it.
  const complete = () => {
    if (used !== m) return false;
    for (let p = 0; p < m; p += 1) {
      c.flagChecks++;
      if (strict[p] !== stricted[p]) return false;
    }
    return true;
  };
  return Object.freeze({ objects: Object.freeze(objects), complete });
}
