// The traversal of a correction with endpoint and source reads: spec/alg2/08-discovery.md §§3–5.

import {
  bindKeys, buildQuestion, type KeyBinding, MAX_REQUEST_OCTETS, questionOctets,
} from "../../request.ts";
import { ExecutionLimit } from "../../restricted.ts";
import { type RuleJudgment, type SourcePointers, type Value } from "../../value.ts";
import { prepareSourceRead, sourceUnion } from "../value/basis-rule.ts";
import { incomingRefKeys, pointersKeys, seedRefs } from "../value/discovery.ts";
import { type EndpointProjection, projectEndpoints } from "../value/endpoint.ts";
import { judgmentDisposition } from "../value/judgment.ts";
import { endpointUnion, incomingPointer, type startSourceRule } from "../value/rule-session.ts";
import type { BuiltUnion } from "../value/strict-union.ts";
import { Frontier } from "../discover.ts";
import { DiscoverWork } from "../discover-work.ts";
import { CorrectWork } from "../correct-work.ts";
import { DemandsWork } from "../demands.ts";
import { ResponseWork } from "../response.ts";
import type { Limits } from "../totals.ts";
import { openResponse } from "./response.ts";
import { failedAt, type Failure, type Position } from "./position.ts";
import type { Batch, DiscoveryVisit } from "./discovery.ts";
import {
  type CorrectionPair, type CorrectionRun, type Fallback, groupPairs, latin1, type OpenPair,
  orderedPair,
} from "./correction.ts";
import type { Acquirer, BatchPart } from "../decisions.ts";

type Traverse = Acquirer["x"];

// Correction with endpoint reads (3.34): one rule, explicit S, H and P, the queue of 3.31 and one
// further batch of new endpoint reads per visit.

/** The endpoint fields in name order: 0 sourceHeader, 1 sourceSigners, 2 targetHeader, 3 targetSigners. */
const FIELD_INDEX: readonly ("body" | "proof")[] = Object.freeze(["body", "proof", "body", "proof"]);

/**
 * One distinct endpoint read: its index and Ref, its component demands first..first + width in
 * endpoint demand order, and once its batch has finished either its union and projection or a
 * failure. Two reads never share a demand, even at equal q in two columns.
 */
export interface EndpointRead {
  readonly index: "body" | "proof";
  readonly ref: Uint8Array;
  readonly first: number;
  readonly width: number;
  /** Null until the read's batch finishes, then whether every component response passed. */
  complete: boolean | null;
  union: BuiltUnion | null;
  projection: EndpointProjection | null;
}

/**
 * One distinct pointers(n) read of 3.36 in S: its Ref, its component demands first..first + width in
 * source demand order, and once its batch has finished either its one-key union and its prepared
 * input, or a failure. Indexed by the exact Ref n alone: the slot, columns, prefixes and clock are
 * fixed for the call.
 */
export interface SourceRead {
  readonly ref: Uint8Array;
  readonly first: number;
  readonly width: number;
  /** Null until the read's batch finishes, then whether every component response passed. */
  complete: boolean | null;
  union: BuiltUnion | null;
  prepared: SourcePointers | null;
}

/** The source state of a passed correction with endpoints (3.36): empty unless a pointer or correlate site requires it. */
export interface SourceRun {
  /** Every source demand in source demand order. */
  readonly positions: readonly Position[];
  readonly reads: readonly SourceRead[];
  /** By decided pair in encounter order, its source read. Empty if no site needs one. */
  readonly uses: Int32Array;
}

/** The endpoint state of a passed correction with endpoints. */
export interface EndpointRun {
  /** The global column positions of H and P, and of S, in slot order. */
  readonly slots: { readonly S: readonly number[]; readonly H: readonly number[]; readonly P: readonly number[] };
  /** Every endpoint demand in endpoint demand order. */
  readonly positions: readonly Position[];
  readonly reads: readonly EndpointRead[];
  /** By decided pair, 4 entries: the read of each endpoint field in name order, or -1. */
  readonly fields: Int32Array;
  /** Every column name in array order. */
  readonly names: readonly string[];
  /** The pointers(n) reads in S of 3.36. */
  readonly sources: SourceRun;
}

/** A witnessed pair with its open group, its four reads, -1 where unselected, and its source read or -1. */
interface WitnessedPair {
  readonly open: OpenPair;
  readonly reads: Int32Array;
  readonly source: number;
}

/** Private limits of the endpoint run, for tests that lower them. */
export interface EndpointLimits {
  readonly joint: Limits;
  readonly rule: unknown;
  /** Expanded nodes of one resolved pair, MAX_NODES at most. */
  readonly pairNodes: number;
}

/** The inputs of one correction traversal with endpoints, checked before any callback. */
export interface EndpointPlan {
  readonly seeds: Value;
  readonly roles: Value;
  readonly r: number;
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
  /** Every column name in table order. */
  readonly names: readonly string[];
  /** The traversal meter of this correction. */
  readonly dw: DiscoverWork;
}

/**
 * The traversal of correct(D, S, roles, H, P, rule) (3.34 §§1–6 with 3.36), shared by the
 * standalone call and by a correction step of a run. At each reached t, in visit order:
 *
 * 1. the incoming batch in S (role order, then S order), three passes; a known identity
 *    conflict refuses here;
 * 2. the rows of every individually valid response grouped by source in first encounter order,
 *    even when a failed sibling blocks matching;
 * 3. for each witnessed pair, each selected field in name order finds or reserves the read of its
 *    exact (index, Ref), reserving the slot width once per new read; then, under a rule with a
 *    pointer or correlate site, the pair finds or reserves the one pointers(n) read in S of its exact source n,
 *    one use per pair whatever its sites, roles or prospects;
 * 4. one batch of the new endpoint reads' demands, in first use then slot order, followed by the
 *    new source reads' demands, in first pair encounter then S order, all built and charged before
 *    its first callback, three passes; a known identity conflict refuses here;
 * 5. each new endpoint read with every component response individually valid gets its one-key
 *    union and projection once, each such source read its one-key union and prepared input once;
 *    any failed component fails the read for good;
 * 6. each pair in encounter order is judged on its exact resolved pair, sorted group and prepared
 *    source input unless a read it uses failed or, under a rule with matching, an incoming request
 *    at t failed.
 *
 * Then any failed demand or inventory disagreement refuses incomplete. The implied-row check and
 * standing are the caller's.
 */
export function traverseEndpoints(
  plan: EndpointPlan,
  session: ReturnType<typeof startSourceRule>,
  acq: Acquirer,
  pairNodes: number,
  meter: DemandsWork,
): (CorrectionRun & { readonly outcome: "passed"; readonly endpoints: EndpointRun }) | { readonly outcome: Failure } {
  const cw = DemandsWork.correctMeter(meter);
  CorrectWork.call(cw);
  CorrectWork.ruleCall(cw);
  CorrectWork.endpointCall(cw);
  const { r, S, H, P } = plan;
  const xs = acq.x;
  const comparison = xs.comparison;
  const vw = ResponseWork.valueMeter(xs.rw);
  const endpointMeter = CorrectWork.endpointMeter(cw);
  const sourceMeter = CorrectWork.sourceMeter(cw);
  const sw = CorrectWork.unionMeter(cw);
  const pw = CorrectWork.sourceUnionMeter(cw);
  const prep = CorrectWork.preparationMeter(cw);
  const ew = CorrectWork.fieldMeter(cw);
  const ruleMeter = CorrectWork.ruleMeter(cw);
  const refuse = (outcome: Failure) => {
    DiscoverWork.refuse(plan.dw);
    CorrectWork.refuse(cw);
    return { outcome };
  };

  const visits: DiscoveryVisit[] = [];
  const endpointPositions: Position[] = [];
  const reads: EndpointRead[] = [];
  const readIndex = new Map<string, number>(); // fixed width: one index octet and the 32-octet Ref
  const sourcePositions: Position[] = [];
  const sources: SourceRead[] = [];
  const sourceIndex = new Map<string, number>(); // fixed width: the 32-octet Ref alone
  const decided: CorrectionPair[] = [];
  const judgments: RuleJudgment[] = [];
  const dispositions: Fallback[] = [];
  const decidedReads: number[] = [];
  const decidedSources: number[] = [];
  const perVisit = r * S.length;
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds, vw), () => {
    acq.target(perVisit);
    DiscoverWork.reserve(plan.dw, perVisit);
  }, plan.dw);
  let failed = false;

  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    DiscoverWork.visit(plan.dw);
    const visit = visits.length;
    const base = visit * perVisit;

    // 1. The incoming batch: every q of this Ref, role order then S order, before its first callback.
    const binding = bindKeys("incoming", incomingRefKeys(plan.roles, t, vw), vw);
    if (binding === null) throw new Error("incoming keys of a Ref have an exact key schema");
    const incoming = acq.ask([{ kind: "incoming", first: base, binding, keys: r, slot: S, dw: plan.dw }]);
    visits.push(Object.freeze({ ref: t, positions: Object.freeze(incoming) }));
    if (comparison.outcome(incoming) === "identity-conflict") return refuse("identity-conflict");
    // Only an individual failure blocks: an inventory disagreement so far is a later inconsistency.
    const incomingFailed = incoming.some(failedAt);
    if (incomingFailed) failed = true;

    // 2. Every individually valid row, grouped by source, even when matching will block this visit.
    const groups: OpenPair[] = [];
    groupPairs(xs, cw, visit, base, incoming, groups);

    // 3. The selected fields of every witnessed pair, in encounter then name order, then its source read.
    const witnessed: WitnessedPair[] = [];
    const fresh: number[] = [];
    const freshSources: number[] = [];
    for (const open of groups) {
      const used = new Int32Array([-1, -1, -1, -1]);
      for (let e = 0; e < 4; e += 1) {
        if ((session.mask & (1 << e)) === 0) continue;
        const index = FIELD_INDEX[e]!;
        const ref = e < 2 ? open.source : t;
        const key = (index === "body" ? "b" : "p") + latin1(ref);
        let k = readIndex.get(key);
        CorrectWork.use(cw, k !== undefined);
        if (k === undefined) {
          const width = index === "body" ? H.length : P.length;
          acq.read(width); // the slot width once per new read, before building its questions
          k = reads.length;
          const first = reads.length === 0 ? 0 : reads[k - 1]!.first + reads[k - 1]!.width;
          reads.push({ index, ref, first, width, complete: null, union: null, projection: null });
          readIndex.set(key, k);
          fresh.push(k);
          CorrectWork.read(cw, width);
        }
        used[e] = k;
      }
      // One pointers(n) use per pair under a rule with any pointer or correlate site, hidden ones included.
      let source = -1;
      if (session.pointers) {
        const key = latin1(open.source);
        let k = sourceIndex.get(key);
        CorrectWork.sourceUse(cw, k !== undefined);
        if (k === undefined) {
          acq.read(S.length); // the S width once per new read, before building its questions
          k = sources.length;
          const first = k === 0 ? 0 : sources[k - 1]!.first + sources[k - 1]!.width;
          sources.push({ ref: open.source, first, width: S.length, complete: null, union: null, prepared: null });
          sourceIndex.set(key, k);
          freshSources.push(k);
          CorrectWork.sourceRead(cw, S.length);
        }
        source = k;
      }
      witnessed.push({ open, reads: used, source });
    }

    // 4. One batch of the new reads: endpoint reads in first use then slot order, then source reads
    // in first pair encounter then S order, built and charged before its first callback.
    if (fresh.length > 0 || freshSources.length > 0) {
      const parts: BatchPart[] = [];
      for (const k of fresh) {
        const read = reads[k]!;
        const keys = bindKeys(read.index, pointersKeys(read.ref, vw), vw);
        if (keys === null) throw new Error("an endpoint key has an exact key schema");
        parts.push({ kind: "endpoint", first: read.first, binding: keys, keys: 1, slot: read.index === "body" ? H : P, dw: endpointMeter });
      }
      for (const k of freshSources) {
        const keys = bindKeys("pointers", pointersKeys(sources[k]!.ref, vw), vw);
        if (keys === null) throw new Error("a pointers key has an exact key schema");
        parts.push({ kind: "source", first: sources[k]!.first, binding: keys, keys: 1, slot: S, dw: sourceMeter });
      }
      const asked = acq.ask(parts);
      const split = asked.length - freshSources.length * S.length;
      for (let i = 0; i < asked.length; i += 1) (i < split ? endpointPositions : sourcePositions).push(asked[i]!);
      if (comparison.outcome(asked) === "identity-conflict") return refuse("identity-conflict");
      if (asked.some(failedAt)) failed = true;

      // 5. Union and projection once per complete endpoint read; a failed component fails the read for good.
      for (const k of fresh) {
        const read = reads[k]!;
        const own = endpointPositions.slice(read.first, read.first + read.width);
        if (own.some(failedAt)) {
          read.complete = false;
          CorrectWork.failedRead(cw);
          continue;
        }
        const responses = own.map((p) => {
          if (p.response === null || !p.response.ok) throw new Error("a complete read holds checked responses");
          return openResponse(p.response.response).value;
        });
        const union = endpointUnion(read.index, read.ref, responses, read.width, vw, sw);
        read.union = union;
        read.projection = projectEndpoints(read.index, union.value, [0, union.starts.length - 1], ew);
        read.complete = true;
        CorrectWork.projected(cw);
      }
      // The same for each new source read: its one-key union and one prepared input, the empty Set included.
      for (const k of freshSources) {
        const read = sources[k]!;
        const own = sourcePositions.slice(read.first, read.first + read.width);
        if (own.some(failedAt)) {
          read.complete = false;
          CorrectWork.failedSourceRead(cw);
          continue;
        }
        const responses = own.map((p) => {
          if (p.response === null || !p.response.ok) throw new Error("a complete read holds checked responses");
          return openResponse(p.response.response).value;
        });
        const union = sourceUnion(read.ref, responses, read.width, vw, pw);
        read.union = union;
        read.prepared = prepareSourceRead(read.ref, union.value, prep);
        read.complete = true;
      }
    }

    // 6. Judge each eligible pair once in encounter order on its exact resolved pair and source input.
    const blockedVisit = session.matching && incomingFailed;
    if (blockedVisit) CorrectWork.block(cw);
    for (const w of witnessed) {
      let eligible = !blockedVisit;
      for (let e = 0; e < 4 && eligible; e += 1) {
        const k = w.reads[e]!;
        if (k >= 0 && reads[k]!.complete !== true) eligible = false;
      }
      if (eligible && w.source >= 0 && sources[w.source]!.complete !== true) eligible = false;
      if (!eligible) {
        CorrectWork.blockedPair(cw);
        continue;
      }
      const pair = orderedPair(w.open, xs.dw);
      const pointers = pair.links.map((links) => {
        const response = incoming[links[0]! - base]!.response;
        if (!response?.ok) throw new Error("a contributor must have a valid response");
        return incomingPointer(openResponse(response.response).value, links[1]!, vw);
      });
      const fields: (Value | null)[] = [null, null, null, null];
      for (let e = 0; e < 4; e += 1) {
        const k = w.reads[e]!;
        if (k >= 0) fields[e] = reads[k]!.projection!.values[0]!;
      }
      const resolved = session.pair(pair.source, t, fields, ew, pairNodes);
      const prepared = w.source >= 0 ? sources[w.source]!.prepared! : null;
      const judgment = session.judge(resolved, pointers, prepared, ruleMeter);
      CorrectWork.judgment(cw);
      const disposition = judgmentDisposition(judgment);
      const follow = disposition !== "ignore";
      CorrectWork.pair(cw, follow);
      judgments.push(judgment);
      dispositions.push(disposition);
      decided.push(pair);
      for (let e = 0; e < 4; e += 1) decidedReads.push(w.reads[e]!);
      if (w.source >= 0) decidedSources.push(w.source);
      if (follow) frontier.encounter(pair.source);
    }
  }
  if (failed || comparison.disagreement) return refuse("incomplete");

  return {
    outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: Object.freeze(S.map((j) => plan.names[j]!)), visits: Object.freeze(visits),
    pairs: Object.freeze(decided), fallback: session.fallback, rule: session.rule, judgments: Object.freeze(judgments),
    dispositions: Object.freeze(dispositions),
    endpoints: Object.freeze({
      slots: Object.freeze({ S, H, P }), positions: Object.freeze(endpointPositions), reads: Object.freeze(reads), fields: Int32Array.from(decidedReads),
      names: plan.names,
      sources: Object.freeze({ positions: Object.freeze(sourcePositions), reads: Object.freeze(sources), uses: Int32Array.from(decidedSources) }),
    }),
  };
}

/** Size, charge and build q for every key, then every slot column in slot order, with global column positions. */
export function slotBatch(x: Traverse, binding: KeyBinding, keys: number, slot: readonly number[], dw: DiscoverWork, out: Batch): void {
  for (let j = 0; j < keys; j += 1) {
    for (const k of slot) {
      const octets = questionOctets(x.prefixes[k]!, binding, j, x.requests);
      if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
      x.totals.octets(octets);
      out.questions.push(buildQuestion(x.prefixes[k]!, binding, j, x.requests));
      out.columns.push(k);
      out.meters.push(dw);
      DiscoverWork.question(dw, octets);
    }
  }
}
