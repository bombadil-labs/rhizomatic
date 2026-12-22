// Correction traversal with endpoint and source reads: spec/alg2/08-discovery.md §§3–5.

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

/** The endpoint fields in name order: 0 sourceHeader, 1 sourceSigners, 2 targetHeader, 3 targetSigners. */
const FIELD_INDEX: readonly ("body" | "proof")[] = Object.freeze(["body", "proof", "body", "proof"]);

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

export interface SourceRead {
  readonly ref: Uint8Array;
  readonly first: number;
  readonly width: number;
  /** Null until the read's batch finishes, then whether every component response passed. */
  complete: boolean | null;
  union: BuiltUnion | null;
  prepared: SourcePointers | null;
}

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

export interface EndpointLimits {
  readonly joint: Limits;
  readonly rule: unknown;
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
}

export function traverseEndpoints(
  plan: EndpointPlan,
  session: ReturnType<typeof startSourceRule>,
  acq: Acquirer,
  pairNodes: number,
): (CorrectionRun & { readonly outcome: "passed"; readonly endpoints: EndpointRun }) | { readonly outcome: Failure } {
  const { r, S, H, P } = plan;
  const xs = acq.x;
  const comparison = xs.comparison;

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
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds), () => {
    acq.target(perVisit);
  });
  let failed = false;

  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    const visit = visits.length;
    const base = visit * perVisit;

    // 1. The incoming batch: every q of this Ref, role order then S order, before its first callback.
    const binding = bindKeys("incoming", incomingRefKeys(plan.roles, t));
    if (binding === null) throw new Error("incoming keys of a Ref have an exact key schema");
    const incoming = acq.ask([{ kind: "incoming", first: base, binding, keys: r, slot: S }]);
    visits.push(Object.freeze({ ref: t, positions: Object.freeze(incoming) }));
    if (comparison.outcome(incoming) === "identity-conflict") return { outcome: "identity-conflict" };
    // Only an individual failure blocks: an inventory disagreement so far is a later inconsistency.
    const incomingFailed = incoming.some(failedAt);
    if (incomingFailed) failed = true;

    // 2. Every individually valid row, grouped by source, even when matching will block this visit.
    const groups: OpenPair[] = [];
    groupPairs(visit, base, incoming, groups);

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
        if (k === undefined) {
          const width = index === "body" ? H.length : P.length;
          acq.read(width); // the slot width once per new read, before building its questions
          k = reads.length;
          const first = reads.length === 0 ? 0 : reads[k - 1]!.first + reads[k - 1]!.width;
          reads.push({ index, ref, first, width, complete: null, union: null, projection: null });
          readIndex.set(key, k);
          fresh.push(k);
        }
        used[e] = k;
      }
      // One pointers(n) use per pair under a rule with any pointer or correlate site, hidden ones included.
      let source = -1;
      if (session.pointers) {
        const key = latin1(open.source);
        let k = sourceIndex.get(key);
        if (k === undefined) {
          acq.read(S.length); // the S width once per new read, before building its questions
          k = sources.length;
          const first = k === 0 ? 0 : sources[k - 1]!.first + sources[k - 1]!.width;
          sources.push({ ref: open.source, first, width: S.length, complete: null, union: null, prepared: null });
          sourceIndex.set(key, k);
          freshSources.push(k);
        }
        source = k;
      }
      witnessed.push({ open, reads: used, source });
    }

    if (fresh.length > 0 || freshSources.length > 0) {
      const parts: BatchPart[] = [];
      for (const k of fresh) {
        const read = reads[k]!;
        const keys = bindKeys(read.index, pointersKeys(read.ref));
        if (keys === null) throw new Error("an endpoint key has an exact key schema");
        parts.push({ kind: "endpoint", first: read.first, binding: keys, keys: 1, slot: read.index === "body" ? H : P });
      }
      for (const k of freshSources) {
        const keys = bindKeys("pointers", pointersKeys(sources[k]!.ref));
        if (keys === null) throw new Error("a pointers key has an exact key schema");
        parts.push({ kind: "source", first: sources[k]!.first, binding: keys, keys: 1, slot: S });
      }
      const asked = acq.ask(parts);
      const split = asked.length - freshSources.length * S.length;
      for (let i = 0; i < asked.length; i += 1) (i < split ? endpointPositions : sourcePositions).push(asked[i]!);
      if (comparison.outcome(asked) === "identity-conflict") return { outcome: "identity-conflict" };
      if (asked.some(failedAt)) failed = true;

      // 5. Union and projection once per complete endpoint read; a failed component fails the read for good.
      for (const k of fresh) {
        const read = reads[k]!;
        const own = endpointPositions.slice(read.first, read.first + read.width);
        if (own.some(failedAt)) {
          read.complete = false;
          continue;
        }
        const responses = own.map((p) => {
          if (p.response === null || !p.response.ok) throw new Error("a complete read holds checked responses");
          return openResponse(p.response.response).value;
        });
        const union = endpointUnion(read.index, read.ref, responses, read.width);
        read.union = union;
        read.projection = projectEndpoints(read.index, union.value, [0, union.starts.length - 1]);
        read.complete = true;
      }
      // The same for each new source read: its one-key union and one prepared input, the empty Set included.
      for (const k of freshSources) {
        const read = sources[k]!;
        const own = sourcePositions.slice(read.first, read.first + read.width);
        if (own.some(failedAt)) {
          read.complete = false;
          continue;
        }
        const responses = own.map((p) => {
          if (p.response === null || !p.response.ok) throw new Error("a complete read holds checked responses");
          return openResponse(p.response.response).value;
        });
        const union = sourceUnion(read.ref, responses, read.width);
        read.union = union;
        read.prepared = prepareSourceRead(read.ref, union.value);
        read.complete = true;
      }
    }

    // 6. Judge each eligible pair once in encounter order on its exact resolved pair and source input.
    const blockedVisit = session.matching && incomingFailed;
    for (const w of witnessed) {
      let eligible = !blockedVisit;
      for (let e = 0; e < 4 && eligible; e += 1) {
        const k = w.reads[e]!;
        if (k >= 0 && reads[k]!.complete !== true) eligible = false;
      }
      if (eligible && w.source >= 0 && sources[w.source]!.complete !== true) eligible = false;
      if (!eligible) continue;
      const pair = orderedPair(w.open);
      const pointers = pair.links.map((links) => {
        const response = incoming[links[0]! - base]!.response;
        if (!response?.ok) throw new Error("a contributor must have a valid response");
        return incomingPointer(openResponse(response.response).value, links[1]!);
      });
      const fields: (Value | null)[] = [null, null, null, null];
      for (let e = 0; e < 4; e += 1) {
        const k = w.reads[e]!;
        if (k >= 0) fields[e] = reads[k]!.projection!.values[0]!;
      }
      const resolved = session.pair(pair.source, t, fields, pairNodes);
      const prepared = w.source >= 0 ? sources[w.source]!.prepared! : null;
      const judgment = session.judge(resolved, pointers, prepared);
      const disposition = judgmentDisposition(judgment);
      const follow = disposition !== "ignore";
      judgments.push(judgment);
      dispositions.push(disposition);
      decided.push(pair);
      for (let e = 0; e < 4; e += 1) decidedReads.push(w.reads[e]!);
      if (w.source >= 0) decidedSources.push(w.source);
      if (follow) frontier.encounter(pair.source);
    }
  }
  if (failed || comparison.disagreement) return { outcome: "incomplete" };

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

export function slotBatch(x: Traverse, binding: KeyBinding, keys: number, slot: readonly number[], out: Batch): void {
  for (let j = 0; j < keys; j += 1) {
    for (const k of slot) {
      const octets = questionOctets(x.prefixes[k]!, binding, j);
      if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
      x.totals.octets(octets);
      out.questions.push(buildQuestion(x.prefixes[k]!, binding, j));
      out.columns.push(k);
    }
  }
}
