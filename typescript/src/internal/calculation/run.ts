// The calculation of a Basis: spec/alg2/14-basis.md §3 steps 2–4.

import { ExecutionLimit, Unimplemented } from "../../restricted.ts";
import { demandsPerRef, indexParts, partitionMisses, type PartsRanges } from "../discover.ts";
import {
  type Binding, encodeValuePair, makeValue, type RuleDisposition, setElement, setSize, type Value,
  type ValueType,
} from "../../value.ts";
import {
  projectCalculationRead, projectCalculationSource, sourceUnion,
} from "../value/basis-rule.ts";
import { pairOctets } from "../value/bytes.ts";
import {
  buildPointerUnion, citingRefs, incomingRefKeys, incomingTargetKeys, pointerPositions,
  pointersKeys, reachedNodes, reachedRefs, seedRefs,
} from "../value/discovery.ts";
import { ruleEndpointMask } from "../value/endpoint.ts";
import { calculationEvaluator } from "../value/evaluator.ts";
import { buildReports, readTextNames } from "../value/probe-report.ts";
import { sameCanonical } from "../value/row-match.ts";
import { endpointUnion } from "../value/rule-session.ts";
import { ruleNeeds } from "../value/rule.ts";
import { buildUnion, type BuiltUnion } from "../value/strict-union.ts";
import { type IndexName, keySetResponseType } from "../../request.ts";
import { runStanding } from "../standing.ts";
import { basisArgument, basisField, basisRequest, basisRequests } from "../basis.ts";
import { type BasisInputs, type InputsState, inputsState } from "../inputs.ts";
import type { CheckedLink } from "../program.ts";
import {
  CALCULATION_LIMITS, type CalculationLimits, type CalculationWork, type Counters, countsOf,
  loweredCalculation, metersOf,
} from "./work.ts";
import {
  type BasisCalculation, type CalculationState, constructCalculation, type CorrectionRun,
  type DiscoveryRun, type EndpointReadRun, type InstanceRun, type PairRun, type ProbeRun, type Ran,
  type ReadRun, type SourceReadRun,
} from "./state.ts";

// For both endpoint and source reads, invert each contributor once. A local row belongs to
// one union row. A component with no rows still has a global use number.
function indexUnion(union: BuiltUnion, first: number) {
  const unionRows = Array.from(union.sizes, (n) => new Uint32Array(n));
  const misses: number[] = [];
  for (let j = 0; j < union.sizes.length; j += 1) if (union.sizes[j] === 0) misses.push(first + j);
  for (let row = 0; row + 1 < union.starts.length; row += 1) {
    for (let i = union.starts[row]!; i < union.starts[row + 1]!; i += 1) {
      unionRows[union.demands[i]!]![union.rows[i]!] = row;
    }
  }
  return { unionRows, misses };
}

export type CalculateBasis = { readonly ok: true; readonly calculation: BasisCalculation } | { readonly ok: false };
const NEGATIVE: CalculateBasis = Object.freeze({ ok: false });

// ---------------------------------------------------------------------------------------------
// The calculation

/** A negative answer at the point the calculation stops. Never seen by a caller. */
class Negative {}
function no(): never {
  throw new Negative();
}

/** A fixed-width index key of a 32-octet Ref: one UTF-16 unit per octet. */
const refKey = (ref: Uint8Array): string => Buffer.from(ref.buffer, ref.byteOffset, ref.length).toString("latin1");

/** The rows of discover: Set(Pointer) of 04 §2. */
const DISCOVERY_T: ValueType = {
  kind: "set",
  of: {
    kind: "record",
    fields: [
      ["ref", { kind: "ref" }], ["position", { kind: "number" }], ["role", { kind: "text" }],
      ["target", { kind: "target" }], ["context", { kind: "option", of: { kind: "text" } }],
    ],
  },
};

const INDEX_CODES: Readonly<Record<IndexName, number>> = Object.freeze({
  all: 0, author: 1, body: 2, incoming: 3, location: 4, pointers: 5, proof: 6,
});

export function calculateWith(inputs: unknown, meter: unknown, requested: CalculationLimits): CalculateBasis {
  const c = countsOf(meter);
  const state = inputsState(inputs);
  const limits = requested === CALCULATION_LIMITS ? requested : loweredCalculation(requested);
  const meters = metersOf(meter as CalculationWork);
  c.calculations++;
  try {
    const calculated = calculate(inputs as BasisInputs, state, c, meters, limits);
    c.described++;
    return Object.freeze({ ok: true, calculation: constructCalculation(calculated) });
  } catch (e) {
    if (e instanceof Unimplemented) c.stops++;
    if (!(e instanceof Negative)) throw e;
    c.negatives++;
    return NEGATIVE;
  }
}

/** Unsigned octet order through the first difference, a proper prefix first; counts each octet examined. */
function compareOctets(a: Uint8Array, b: Uint8Array, c: Counters): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    c.comparedOctets++;
    const d = a[i]! - b[i]!;
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

/** The groups of distinct claimed positions in increasing numeric order, by one stable merge sort; each comparison counted. */
function sortBig(items: number[], keys: readonly bigint[], c: Counters): number[] {
  const scratch = new Array<number>(items.length);
  const sort = (lo: number, hi: number): void => {
    if (hi - lo < 2) return;
    const mid = lo + ((hi - lo) >> 1);
    sort(lo, mid);
    sort(mid, hi);
    let i = lo;
    let j = mid;
    let k = lo;
    while (i < mid && j < hi) {
      c.discoveryComparisons++;
      scratch[k++] = keys[items[i]!]! < keys[items[j]!]! ? items[i++]! : items[j++]!;
    }
    while (i < mid) scratch[k++] = items[i++]!;
    while (j < hi) scratch[k++] = items[j++]!;
    for (k = lo; k < hi; k += 1) items[k] = scratch[k]!;
  };
  sort(0, items.length);
  return items;
}

function calculate(
  inputs: BasisInputs,
  state: InputsState,
  c: Counters,
  meters: ReturnType<typeof metersOf>,
  limits: CalculationLimits,
): CalculationState {
  const { basis, bodies } = state;
  const vm = meters.value;

  // 1. Index the supplied entries once: each (component, index) group is a contiguous run of the
  // table in encoded key order, so a lookup is one group probe and a binary search inside it.
  const n = basisRequests(basis);
  const entryKeys: Uint8Array[] = new Array(n);
  const entryRows: (Value | null)[] = new Array(n);
  /** docs/alg2/3-64-ready.md: each entry's form (0 rows, 1 commitment, 2 unavailable), qualification and whether a strict use reached it. */
  const entryForm = new Uint8Array(n);
  const entryQualification = new Uint8Array(n);
  const entryStrict = new Uint8Array(n);
  const groups = new Map<number, { readonly start: number; end: number }>();
  let current = -1;
  for (let e = 0; e < n; e += 1) {
    const q = basisRequest(basis, e);
    c.entries++;
    for (const i of q.issuers) c.copiedOctets += i.key.length;
    entryQualification[e] = q.qualification;
    if (q.response.form === "rows") {
      c.copiedOctets += q.response.commitment.length;
      entryRows[e] = q.response.rows;
    } else {
      // Only a demanded probe admits a digest or null (4.11); a strict use of either stops below.
      if (q.response.form === "commitment") c.copiedOctets += q.response.commitment.length;
      entryForm[e] = q.response.form === "commitment" ? 1 : 2;
      entryRows[e] = null;
    }
    const bytes = encodeValuePair(q.key, vm).bytes;
    c.entryOctets += bytes.length;
    entryKeys[e] = bytes;
    const g = state.entries[e]! * 8 + INDEX_CODES[q.index];
    if (g === current) {
      groups.get(g)!.end = e + 1;
      continue;
    }
    if (groups.has(g)) throw new Error("the table is ordered by name and index");
    groups.set(g, { start: e, end: e + 1 });
    c.groups++;
    current = g;
  }
  /** A strict use needs the entry's pair: a digest or null stops the calculation at this use. */
  const strictUse = (e: number): void => {
    if (entryForm[e] !== 0) no();
    entryStrict[e] = 1;
  };
  const lookup = (component: number, index: IndexName, key: Uint8Array): number => {
    c.lookups++;
    const g = groups.get(component * 8 + INDEX_CODES[index]);
    if (g === undefined) return -1;
    let lo = g.start;
    let hi = g.end;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      c.probes++;
      const order = compareOctets(key, entryKeys[mid]!, c);
      if (order === 0) return mid;
      if (order < 0) hi = mid;
      else lo = mid + 1;
    }
    return -1;
  };

  // 2. Execute every demanded instance in place, the root on its sparse arguments.
  const evaluator = calculationEvaluator(meters.expression, limits.occurrences, limits.resultNodes);
  const rules = evaluator.rules({ steps: limits.ruleSteps, components: limits.ruleComponents, units: limits.ruleUnits });
  let rows = 0;
  const chargeRows = (k: number): void => {
    c.operandRows += k;
    if (k > limits.operandRows - rows) throw new ExecutionLimit(`a calculation exceeds ${limits.operandRows} operand rows`);
    rows += k;
  };
  let reads = 0;
  let widths = 0;
  let reserved = 0;
  let keyOctets = 0;
  const readRuns: ReadRun[] = [];
  const probeRuns: ProbeRun[] = [];
  const correctionRuns: CorrectionRun[] = [];
  const discoveryRuns: DiscoveryRun[] = [];
  const useKind: number[] = [];
  const useRead: number[] = [];
  const useKey: number[] = [];
  const useRole: number[] = [];
  const useMember: number[] = [];
  const useEntry: number[] = [];
  const entryCount = new Int32Array(n);
  const runs: (InstanceRun | null)[] = new Array(state.instances.length).fill(null);

  const rootState = bodies[0]!.state;
  const rootValues: (Value | undefined)[] = new Array(rootState.parameters.length).fill(undefined);
  for (let k = 0; k < state.args.length; k += 1) rootValues[state.args[k]!] = basisArgument(basis, k).value;

  /**
   * One demanded correction (docs/alg2/4-13-incoming.md): its operand rows, one step, the widths of
   * S, H and P and every seed's uses, then the rule bound once in this instance, then the queue:
   * at each reached Ref, for every role in typed order and every component of S in slot order, one
   * charged lookup of the incoming key {role, target = Ref(t)}; then one group per source in first
   * encounter order, each pair judged once and an admitted source offered at once. Then standing
   * over the complete reached graph. Returns survivors, causes and decisions.
   */
  const correct = (
    x: number, k: number, correction: number, D: Value, roles: Value, relations: readonly Value[], bindings: readonly Binding[],
    sparse: boolean,
  ): readonly Value[] => {
    const inst = state.instances[x]!;
    const cf = bodies[inst.body]!.state.instructions[k]!.correct!;
    const ins = bodies[inst.body]!.state.instructions[k]!;
    const s = setSize(D);
    const rc = setSize(roles);
    // D, roles and every exists or correlate operand at each appearance (docs/alg2/3-48-program-grants.md,
    // 3-49-program-correlate.md).
    let operandRows = s + rc;
    for (const g of relations) operandRows += setSize(g);
    chargeRows(operandRows);
    // One of the steps shared with ordinary reads, then S, H and P in that order.
    c.corrections++;
    if (reads + 1 > limits.reads) throw new ExecutionLimit(`a calculation exceeds ${limits.reads} reads and corrections`);
    reads += 1;
    const S = inst.slots[cf.S]!.list.components;
    const H = inst.slots[cf.H]!.list.components;
    const P = inst.slots[cf.P]!.list.components;
    for (const w of [S.length, H.length, P.length]) {
      c.widths += w;
      if (w > limits.widths - widths) throw new ExecutionLimit(`a calculation exceeds ${limits.widths} slot positions`);
      widths += w;
    }
    const width = S.length;
    // Each reached Ref costs |roles| × |S| uses. The seeds: the reached Set's room, then all their
    // uses together. Every factor is bounded by checked Values and the slot ceiling.
    const perRef = rc * width;
    const reserve = (refs: number): void => {
      c.reserved += refs * perRef;
      if (refs * perRef > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
      reserved += refs * perRef;
    };
    if (reachedNodes(s) > limits.reached) throw new ExecutionLimit(`a reached set exceeds ${limits.reached} expanded nodes`);
    reserve(s);
    const bound = rules.bind(cf.rule, bindings, sparse, meters.rule, relations);
    if (bound === null) throw new Error("a checked rule refused its checked bindings");

    // Endpoint reads (docs/alg2/4-14-endpoints.md): one per (index, Ref) within this correction,
    // numbered on first use. A fresh read reserves its whole width, then charges and looks up each
    // component in slot order; a field using an existing read spends nothing again.
    const mask = ruleEndpointMask(cf.rule);
    const readOf = new Map<string, number>();
    const endpointReads: { run: Omit<EndpointReadRun, "answers">; answers: number[] }[] = [];
    const pairFields: number[] = [];
    // Set by each visit: where an endpoint use's (empty) incoming row range starts.
    let rowsAfterVisit = 0;
    const fieldRead = (f: number, ref: Uint8Array): number => {
      c.fieldUses++;
      const index = (f & 1) === 0 ? "body" : "proof";
      const key = (f & 1) + refKey(ref);
      const known = readOf.get(key);
      if (known !== undefined) return known;
      const slot = (f & 1) === 0 ? cf.H : cf.P;
      const components = (f & 1) === 0 ? H : P;
      const w = components.length;
      c.reserved += w;
      c.endpointReserved += w;
      if (w > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
      reserved += w;
      const at = endpointReads.length;
      c.endpointReads++;
      const keyValue = setElement(pointersKeys(ref, vm), 0);
      c.keys++;
      const size = pairOctets(keyValue, limits.keyOctets - keyOctets);
      let bytes: Uint8Array | null = null;
      const first = useKind.length;
      const responses: Value[] = new Array(w);
      for (let j = 0; j < w; j += 1) {
        c.keyOctets += size;
        if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
        keyOctets += size;
        if (bytes === null) {
          bytes = encodeValuePair(keyValue, vm).bytes;
          c.encodedOctets += bytes.length;
        }
        const e = lookup(components[j]!, index, bytes);
        if (e < 0) {
          c.misses++;
          no();
        }
        if (entryCount[e] === 0) c.hits++;
        else c.reuses++;
        entryCount[e] = entryCount[e]! + 1;
        strictUse(e);
        c.endpointUses++;
        useKind.push(2);
        useRead.push(correction);
        useKey.push(at);
        useRole.push(0);
        useMember.push(j);
        useEntry.push(e);
        responses[j] = entryRows[e]!;
        const rows = setSize(entryRows[e]!);
        c.endpointRows += rows;
        sizes.push(rows);
        rowStarts.push(rowsAfterVisit);
      }
      const union = endpointUnion(index, ref, responses, w, vm, meters.strict);
      c.endpointUnions++;
      c.unionNodes += union.nodes;
      if (union.nodes > limits.unionNodes) throw new ExecutionLimit(`an endpoint union exceeds ${limits.unionNodes} expanded nodes`);
      c.projections++;
      const projection = projectCalculationRead(index, union.value, vm, c);
      const { unionRows, misses } = indexUnion(union, first);
      c.endpointLinks += 2 * union.demands.length + misses.length + projection.rows.length + projection.rowElements.length + projection.starts.length;
      readOf.set(key, at);
      endpointReads.push({
        run: { index, ref: new Uint8Array(ref), slot, components, first, union, projection, unionRows, misses },
        answers: [],
      });
      return at;
    };

    // Source reads (docs/alg2/4-15-source-pointers.md): one pointers(n) in S per distinct source n
    // of this correction, numbered on first need. A fresh read reserves the whole |S|, then charges
    // and looks up each component in slot order; a later pair using the read spends nothing again.
    const pointers = ruleNeeds(cf.rule).pointers;
    const sourceOf = new Map<string, number>();
    const sourceReads: { run: Omit<SourceReadRun, "pairs">; pairs: number[] }[] = [];
    const pairSources: number[] = [];
    const sourceRead = (ref: Uint8Array): number => {
      c.sourcePairs++;
      const key = refKey(ref);
      const known = sourceOf.get(key);
      if (known !== undefined) {
        c.sourceReuses++;
        return known;
      }
      c.reserved += width;
      c.sourceReserved += width;
      if (width > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
      reserved += width;
      const at = sourceReads.length;
      c.sourceReads++;
      const keyValue = setElement(pointersKeys(ref, vm), 0);
      c.keys++;
      const size = pairOctets(keyValue, limits.keyOctets - keyOctets);
      let bytes: Uint8Array | null = null;
      const first = useKind.length;
      const responses: Value[] = new Array(width);
      for (let j = 0; j < width; j += 1) {
        c.keyOctets += size;
        if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
        keyOctets += size;
        if (bytes === null) {
          bytes = encodeValuePair(keyValue, vm).bytes;
          c.encodedOctets += bytes.length;
        }
        const e = lookup(S[j]!, "pointers", bytes);
        if (e < 0) {
          c.misses++;
          no();
        }
        if (entryCount[e] === 0) c.hits++;
        else c.reuses++;
        entryCount[e] = entryCount[e]! + 1;
        strictUse(e);
        c.sourceUses++;
        useKind.push(3);
        useRead.push(correction);
        useKey.push(at);
        useRole.push(0);
        useMember.push(j);
        useEntry.push(e);
        responses[j] = entryRows[e]!;
        const rows = setSize(entryRows[e]!);
        c.sourceRows += rows;
        sizes.push(rows);
        rowStarts.push(rowsAfterVisit);
      }
      // One typed union of the keyed responses: equal whole rows merge, every copy is kept.
      const union = sourceUnion(ref, responses, width, vm, meters.strict);
      c.sourceUnions++;
      c.sourceNodes += union.nodes;
      if (union.nodes > limits.unionNodes) throw new ExecutionLimit(`a source union exceeds ${limits.unionNodes} expanded nodes`);
      const source = projectCalculationSource(union.value, vm);
      const { unionRows, misses } = indexUnion(union, first);
      c.sourceLinks += 2 * union.demands.length + misses.length + source.pointers.length;
      sourceOf.set(key, at);
      sourceReads.push({ run: { ref: new Uint8Array(ref), first, union, source, unionRows, misses }, pairs: [] });
      return at;
    };

    const reached = seedRefs(D, vm);
    c.seeds += s;
    const vertexOf = new Map<string, number>();
    for (let v = 0; v < s; v += 1) vertexOf.set(refKey(reached[v]!), v);
    const reachedBy: number[] = new Array(s).fill(-1);
    const groups: { readonly source: Uint8Array; readonly disposition: RuleDisposition }[][] = reached.map(() => []);
    const pairs: PairRun[] = [];
    const visitPairs: number[] = [0];
    const sizes: number[] = [];
    const rowStarts: number[] = [];
    const rowPair: number[] = [];
    const rowMember: number[] = [];
    const visitFirst: number[] = [];
    const first = useKind.length;
    let visits = 0;
    let pairCount = 0;
    for (let v = 0; rc > 0 && v < reached.length; v += 1) {
      const t = reached[v]!;
      visits += 1;
      c.correctionVisits++;
      // Every lookup of the visit before any judgment; the first absent triple is a negative.
      const keys = incomingRefKeys(roles, t, vm);
      const responses: Value[] = new Array(perRef);
      const visitBase = useKind.length;
      visitFirst.push(visitBase);
      const rowBase = rowPair.length;
      let visitRows = 0;
      for (let i = 0; i < rc; i += 1) {
        const key = setElement(keys, i);
        c.keys++;
        const size = pairOctets(key, limits.keyOctets - keyOctets);
        let bytes: Uint8Array | null = null;
        for (let j = 0; j < width; j += 1) {
          c.keyOctets += size;
          if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
          keyOctets += size;
          if (bytes === null) {
            bytes = encodeValuePair(key, vm).bytes;
            c.encodedOctets += bytes.length;
          }
          const e = lookup(S[j]!, "incoming", bytes);
          if (e < 0) {
            c.misses++;
            no();
          }
          if (entryCount[e] === 0) c.hits++;
          else c.reuses++;
          entryCount[e] = entryCount[e]! + 1;
        strictUse(e);
          useKind.push(1);
          useRead.push(correction);
          useKey.push(v);
          useRole.push(i);
          useMember.push(j);
          useEntry.push(e);
          responses[i * width + j] = entryRows[e]!;
          const rows = setSize(entryRows[e]!);
          c.incomingRows += rows;
          sizes.push(rows);
          rowStarts.push(rowBase + visitRows);
          visitRows += rows;
        }
      }
      rowsAfterVisit = rowBase + visitRows;
      const visited = bound.visit(t, responses, {
        counts: c,
        members: limits.members,
        pairNodes: limits.pairNodes,
        // Each selected field in field order: sourceHeader and sourceSigners at n, then targetHeader
        // and targetSigners at t, each from its own read of H or P.
        fields: (_g, source) => {
          const p = pairs.length;
          const out: (Value | null)[] = [null, null, null, null];
          for (let f = 0; f < 4; f += 1) {
            pairFields.push(-1);
            if ((mask & (1 << f)) === 0) continue;
            const r = fieldRead(f, f < 2 ? source : t);
            pairFields[p * 4 + f] = r;
            endpointReads[r]!.answers.push(p * 4 + f);
            c.endpointLinks++;
            out[f] = endpointReads[r]!.run.projection.value;
          }
          return out;
        },
        // The pair's one source read, after its fields, assembly and size check.
        source: (_g, source) => {
          const p = pairs.length;
          const r = sourceRead(source);
          pairSources.push(r);
          sourceReads[r]!.pairs.push(p);
          c.sourceLinks++;
          return sourceReads[r]!.run.source;
        },
        pair: () => {
          c.pairs++;
          if (pairCount + 1 > limits.pairs) throw new ExecutionLimit(`a correction exceeds ${limits.pairs} pairs`);
          pairCount += 1;
        },
        decided: (judged) => {
          // An admitted source is offered at once: on first reach, the reached Set's room and its
          // uses before it joins the queue.
          let reaches = false;
          groups[v]!.push({ source: judged.source, disposition: judged.disposition });
          if (judged.disposition !== "ignore") {
            c.admissions++;
            const key = refKey(judged.source);
            if (!vertexOf.has(key)) {
              if (reachedNodes(reached.length + 1) > limits.reached) {
                throw new ExecutionLimit(`a reached set exceeds ${limits.reached} expanded nodes`);
              }
              reserve(1);
              vertexOf.set(key, reached.length);
              reachedBy.push(pairs.length);
              reached.push(new Uint8Array(judged.source));
              groups.push([]);
              c.reachedRefs++;
              reaches = true;
            }
          }
          if (mask === 0) for (let f = 0; f < 4; f += 1) pairFields.push(-1);
          if (!pointers) pairSources.push(-1);
          if (pairSources.length !== pairs.length + 1) throw new Error("each pair records its source read");
          pairs.push(Object.freeze({ visit: v, judged, uses: judged.responses.map((r) => visitBase + r), reaches }));
        },
      }, vm);
      if (visited.rowPair.length !== visitRows) throw new Error("every received row of a visit is grouped");
      const offset = visitPairs[v]!;
      for (let i = 0; i < visited.rowPair.length; i += 1) {
        rowPair.push(offset + visited.rowPair[i]!);
        rowMember.push(visited.rowMember[i]!);
      }
      visitPairs.push(pairs.length);
    }
    rowStarts.push(rowPair.length);

    // Standing over the complete reached graph, one group per reached Ref in encounter order.
    const lookupGroup = (ref: Uint8Array) => {
      const at = vertexOf.get(refKey(ref));
      if (at === undefined) throw new Error("standing reaches only reached Refs");
      return groups[at]!;
    };
    const st = runStanding(D, lookupGroup, meters.standing, { pairs: limits.pairs, nodes: limits.outputNodes });
    if (!st.ok) {
      if (st.reason !== "cycle") throw new Error("every reached Ref has its complete group");
      c.cycles++;
      no();
    }
    const j = st.judged;
    if (j.refs.length !== reached.length || j.pairTarget.length !== pairs.length) throw new Error("standing reaches the traversal's graph");
    for (let v = 0; v < reached.length; v += 1) {
      const a = j.refs[v]!;
      const b = reached[v]!;
      for (let o = 0; o < 32; o += 1) if (a[o] !== b[o]) throw new Error("standing visits in traversal order");
    }
    const v = reached.length;
    const p = pairs.length;
    const vertexCause = new Uint32Array(v);
    for (let r = 0; r < v; r += 1) vertexCause[j.causeOrder[r]!] = r;
    const pairDecision = new Uint32Array(p);
    // Fill each target's range once in typed decision order. Inspection only copies the range.
    const visitDecisions = new Uint32Array(p);
    const fill = visitPairs.slice(0, visits);
    for (let r = 0; r < p; r += 1) {
      const pair = j.decisionOrder[r]!;
      pairDecision[pair] = r;
      const target = j.pairTarget[pair]!;
      visitDecisions[fill[target]!++] = r;
    }
    const pairSource = Int32Array.from(j.pairSourceVertex);
    c.correctionLinks += 4 * v + 9 * p + j.effective.length + 2 * sizes.length + 2 * rowPair.length;
    const ports = Object.freeze([j.survivors, j.causes, j.decisions]);
    const frozenReads = endpointReads.map((r) => Object.freeze({ ...r.run, answers: Int32Array.from(r.answers) }));
    const frozenSources = sourceReads.map((r) => Object.freeze({ ...r.run, pairs: Int32Array.from(r.pairs) }));
    correctionRuns.push(Object.freeze({
      instance: x, instruction: k, operands: ins.operands, S: cf.S, H: cf.H, P: cf.P,
      components: Object.freeze([S, H, P]), seeds: D, roles, relations: Object.freeze(relations.slice()), rule: cf.rule, parameters: bound.parameters, base: bound.base,
      reached: Object.freeze(reached), seedCount: s, visits, roleCount: rc, first, visitFirst: Int32Array.from(visitFirst), mask,
      endpointReads: Object.freeze(frozenReads), pairFields: Int32Array.from(pairFields),
      pointers, sourceReads: Object.freeze(frozenSources), pairSources: Int32Array.from(pairSources),
      visitPairs: Int32Array.from(visitPairs), visitDecisions,
      pairs: Object.freeze(pairs), pairSource, reachedBy: Int32Array.from(reachedBy), sizes: Int32Array.from(sizes),
      rowStarts: Int32Array.from(rowStarts), rowPair: Int32Array.from(rowPair), rowMember: Int32Array.from(rowMember),
      ports, standing: j.standing, causeVertex: j.causeOrder, vertexCause, decisionPair: j.decisionOrder, pairDecision,
      pairEffective: j.pairEffective, effStarts: j.effStarts, split: j.split, effective: j.effective,
    }));
    return ports;
  };

  /**
   * One discovery from the received rows alone (3.62 and 3.63). Reserve the step, slot width
   * and seeds at the instruction. In parts mode first look up pointers across the entire slot
   * and form targets from the exposed positions. In either mode only incoming rows can add Refs
   * to the queue. Check room and reserve each new Ref before queueing it.
   */
  const discover = (x: number, k: number, d: number, K: Value, roles: Value): Value => {
    const inst = state.instances[x]!;
    const ins = bodies[inst.body]!.state.instructions[k]!;
    const local = ins.discover!.S;
    const mode = ins.discover!.mode;
    const s = setSize(K);
    const rc = setSize(roles);
    chargeRows(s + rc);
    c.discoveries++;
    if (reads + 1 > limits.reads) throw new ExecutionLimit(`a calculation exceeds ${limits.reads} reads, discoveries and corrections`);
    reads += 1;
    const S = inst.slots[local]!.list.components;
    const width = S.length;
    c.widths += width;
    if (width > limits.widths - widths) throw new ExecutionLimit(`a calculation exceeds ${limits.widths} slot positions`);
    widths += width;
    // Whole: r × |S| per Ref. Whole-and-parts (docs/alg2/3-63-inside.md): (1 + r) × |S| per Ref with
    // roles, zero without; then p × r × |S| more at a visit with p distinct positions.
    const perRef = demandsPerRef(mode, rc, width);
    const reserveUses = (n: number): void => {
      c.reserved += n;
      c.discoveryReserved += n;
      if (n > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
      reserved += n;
    };
    const reserve = (refs: number): void => reserveUses(refs * perRef);
    if (reachedNodes(s) > limits.reached) throw new ExecutionLimit(`a reached set exceeds ${limits.reached} expanded nodes`);
    reserve(s);
    const order = seedRefs(K, vm);
    c.seeds += s;
    const marked = new Set<string>();
    for (const t of order) marked.add(refKey(t));
    const first = useKind.length;
    // Every local demand's response; the incoming ones feed the result.
    const all: Value[] = [];
    const incoming: Value[] = [];
    const incomingDemand: number[] = [];
    let visits = 0;
    // One charged lookup of one key at every component of S in slot order: the first absent entry is a negative.
    const ask = (key: Value, index: IndexName, v: number, role: number): number[] => {
      c.keys++;
      const size = pairOctets(key, limits.keyOctets - keyOctets);
      let bytes: Uint8Array | null = null;
      const out: number[] = [];
      for (let j = 0; j < width; j += 1) {
        c.keyOctets += size;
        if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
        keyOctets += size;
        if (bytes === null) {
          bytes = encodeValuePair(key, vm).bytes;
          c.encodedOctets += bytes.length;
        }
        const e = lookup(S[j]!, index, bytes);
        if (e < 0) {
          c.misses++;
          no();
        }
        if (entryCount[e] === 0) c.hits++;
        else c.reuses++;
        entryCount[e] = entryCount[e]! + 1;
        strictUse(e);
        c.discoveryUses++;
        if (index === "pointers") c.discoveryPointers++;
        useKind.push(4);
        useRead.push(d);
        useKey.push(v);
        useRole.push(role);
        useMember.push(j);
        useEntry.push(e);
        out.push(e);
      }
      return out;
    };
    // Each new citing Ref of the given responses in order: the reached Set's room, then its uses, then the queue.
    const offer = (from: number): void => {
      for (let p = from; p < incoming.length; p += 1) {
        const refs = citingRefs(incoming[p]!, vm);
        c.discoveryRows += refs.length;
        for (const ref of refs) {
          const key = refKey(ref);
          if (marked.has(key)) continue;
          if (reachedNodes(order.length + 1) > limits.reached) throw new ExecutionLimit(`a reached set exceeds ${limits.reached} expanded nodes`);
          reserve(1);
          marked.add(key);
          order.push(ref);
          c.reachedRefs++;
        }
      }
    };
    let ranges: PartsRanges | null = null;
    if (mode === "whole") {
      for (let v = 0; rc > 0 && v < order.length; v += 1) {
        const t = order[v]!;
        visits += 1;
        c.discoveryVisits++;
        const keys = incomingRefKeys(roles, t, vm);
        const base = incoming.length;
        for (let i = 0; i < rc; i += 1) {
          for (const e of ask(setElement(keys, i), "incoming", v, i)) {
            incomingDemand.push(all.length);
            all.push(entryRows[e]!);
            incoming.push(entryRows[e]!);
          }
        }
        offer(base);
      }
    } else {
      const visitStarts: number[] = [];
      const targetStarts: number[] = [];
      const positions: (bigint | null)[] = [];
      const exposeStarts: number[] = [0];
      const exposeDemands: number[] = [];
      const exposeRows: number[] = [];
      for (let v = 0; rc > 0 && v < order.length; v += 1) {
        const t = order[v]!;
        visits += 1;
        c.discoveryVisits++;
        const firstDemand = all.length;
        visitStarts.push(firstDemand);
        targetStarts.push(positions.length);
        // The whole pointers batch in slot order, stopping at the first absent use.
        const pointers = ask(setElement(pointersKeys(t, vm), 0), "pointers", v, 0);
        for (const e of pointers) all.push(entryRows[e]!);
        // Then every claimed position in (use, row) order: a negative or fractional one defeats
        // the calculation. Distinct positions by one map probe per row, then one merge sort.
        const index = new Map<bigint, number>();
        const found: bigint[] = [];
        const groups: number[][] = [];
        for (let j = 0; j < width; j += 1) {
          let row = 0;
          for (const z of pointerPositions(all[firstDemand + j]!, vm)) {
            c.discoveryPointerRows++;
            if (z === null) no();
            let g = index.get(z);
            if (g === undefined) {
              g = found.length;
              index.set(z, g);
              found.push(z);
              groups.push([]);
            }
            groups[g]!.push(firstDemand + j, row++);
          }
        }
        const sorted = sortBig(found.map((_, g) => g), found, c);
        c.discoveryPositions += sorted.length;
        // p × r × |S| more uses, all together, before any incoming key is generated.
        reserveUses(sorted.length * rc * width);
        positions.push(null);
        exposeStarts.push(exposeDemands.length);
        for (const g of sorted) {
          positions.push(found[g]!);
          const links = groups[g]!;
          for (let i = 0; i < links.length; i += 2) {
            exposeDemands.push(links[i]!);
            exposeRows.push(links[i + 1]!);
          }
          exposeStarts.push(exposeDemands.length);
        }
        // Incoming at Ref(t), then at Occurrence(t, i) for each position in increasing order; at
        // each target every role in typed order, every component in slot order.
        const base = incoming.length;
        for (let x0 = -1; x0 < sorted.length; x0 += 1) {
          const keys = incomingTargetKeys(roles, t, x0 < 0 ? null : found[sorted[x0]!]!, vm);
          for (let i = 0; i < rc; i += 1) {
            for (const e of ask(setElement(keys, i), "incoming", v, i)) {
              incomingDemand.push(all.length);
              all.push(entryRows[e]!);
              incoming.push(entryRows[e]!);
            }
          }
        }
        offer(base);
      }
      visitStarts.push(all.length);
      targetStarts.push(positions.length);
      ranges = {
        visitStarts: Uint32Array.from(visitStarts), targetStarts: Uint32Array.from(targetStarts), positions: Object.freeze(positions),
        exposeStarts: Uint32Array.from(exposeStarts), exposeDemands: Uint32Array.from(exposeDemands), exposeRows: Uint32Array.from(exposeRows),
      };
    }
    const empty = makeValue(DISCOVERY_T, [], vm);
    if (!empty.ok) throw new Error("Set(Pointer) is a legal type");
    const union = buildPointerUnion(empty.value, incoming, vm, meters.discover);
    const reached = reachedRefs(K, order.slice(s), vm, meters.discover);
    const sizes = new Uint32Array(all.length);
    for (let p = 0; p < all.length; p += 1) sizes[p] = setSize(all[p]!);
    const parts = ranges === null ? null : indexParts(ranges, width, sizes);
    const misses: number[] = [];
    for (let p = 0; p < all.length; p += 1) if (sizes[p] === 0) misses.push(p);
    const pairDemands = union.demands.map((u) => incomingDemand[u]!);
    c.discoveryLinks += order.length + 2 * union.demands.length + union.starts.length + misses.length + all.length;
    if (parts !== null) {
      c.discoveryLinks += 2 * (visits + 1) + parts.positions.length + parts.exposeStarts.length + 2 * parts.exposeDemands.length
        + parts.rowStarts.length + parts.rowTargets.length + all.length + misses.length;
    }
    discoveryRuns.push(Object.freeze({
      instance: x, instruction: k, operands: ins.operands, S: local, components: S, seeds: K, roles, roleCount: rc,
      order: Object.freeze(order), seedCount: s, visits, first, reached, union, misses: Object.freeze(misses), sizes, pairDemands, mode, parts,
      byIndex: partitionMisses(parts, width, misses),
    }));
    return union.value;
  };

  const run = (x: number, values: readonly (Value | undefined)[]): void => {
    const inst = state.instances[x]!;
    const st = bodies[inst.body]!.state;
    const sparse = x === 0;
    c.instances++;
    const ran: (Ran | null)[] = new Array(st.instructions.length).fill(null);
    const valueOf = (link: CheckedLink): Value => {
      if (link.kind === "parameter") {
        const v = values[link.parameter];
        if (v === undefined) throw new Error("a demanded parameter is bound");
        return v;
      }
      const r = ran[link.instruction];
      if (r === null || r === undefined) throw new Error("a demanded operand ran first");
      return r.kind === "call" || r.kind === "correct" ? r.ports[link.port]! : r.value;
    };
    // Only bound value parameters: no placeholder, no invented argument.
    const valueBindings = (): (readonly [string, Value])[] => {
      const out: (readonly [string, Value])[] = [];
      for (const i of st.valueParameters) {
        const v = values[i];
        if (v !== undefined) out.push([st.parameters[i]!.name, v] as const);
      }
      return out;
    };
    for (let k = 0; k < st.instructions.length; k += 1) {
      if (inst.marked[k] !== 1) continue;
      const ins = st.instructions[k]!;
      c.instructions++;
      switch (ins.operation) {
        case "read": {
          const keys = valueOf(ins.operands[0]!);
          const kc = setSize(keys);
          chargeRows(kc);
          const members = inst.slots[ins.slot!]!.list.components;
          const w = members.length;
          // Reservations when reached, each before the work it covers.
          c.reads++;
          if (reads + 1 > limits.reads) throw new ExecutionLimit(`a calculation exceeds ${limits.reads} reads and corrections`);
          reads += 1;
          c.widths += w;
          if (w > limits.widths - widths) throw new ExecutionLimit(`a calculation exceeds ${limits.widths} slot positions`);
          widths += w;
          c.reserved += kc * w;
          if (kc * w > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
          reserved += kc * w;
          const index = ins.index!;
          const type: ValueType | null = keySetResponseType(index, keys, vm);
          if (type === null) throw new Error("a checked read has a key schema of its index");
          const empty = makeValue(type, [], vm);
          if (!empty.ok) throw new Error("a response schema is a legal type");
          const first = useRead.length;
          const r = readRuns.length;
          const responses: Value[] = new Array(kc * w);
          for (let i = 0; i < kc; i += 1) {
            const key = setElement(keys, i);
            c.keys++;
            // Sized within what is left before anything is written; charged per use before its lookup.
            const size = pairOctets(key, limits.keyOctets - keyOctets);
            let bytes: Uint8Array | null = null;
            for (let j = 0; j < w; j += 1) {
              c.keyOctets += size;
              if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
              keyOctets += size;
              if (bytes === null) {
                bytes = encodeValuePair(key, vm).bytes;
                c.encodedOctets += bytes.length;
              }
              const e = lookup(members[j]!, index, bytes);
              if (e < 0) {
                c.misses++;
                no();
              }
              if (entryCount[e] === 0) c.hits++;
              else c.reuses++;
              entryCount[e] = entryCount[e]! + 1;
        strictUse(e);
              useKind.push(0);
              useRead.push(r);
              useKey.push(i);
              useRole.push(0);
              useMember.push(j);
              useEntry.push(e);
              responses[i * w + j] = entryRows[e]!;
            }
          }
          const union = buildUnion(keys, empty.value, responses, w, vm, meters.strict);
          c.unions++;
          readRuns.push(Object.freeze({ instance: x, instruction: k, slot: ins.slot!, index, keys, members, first, union }));
          ran[k] = Object.freeze({ kind: "read", value: union.value, read: r });
          break;
        }
        case "probe": {
          // docs/alg2/3-64-ready.md, "Three response forms": the same reservations and key charges as
          // a read, then one lookup per use in key then slot order; the disposition from the entry's
          // form (a pair or a digest is complete, null unavailable), the qualification from the entry.
          // No row of any entry reaches the probe.
          const keys = valueOf(ins.operands[0]!);
          const kc = setSize(keys);
          chargeRows(kc);
          const members = inst.slots[ins.slot!]!.list.components;
          const w = members.length;
          c.reads++;
          c.probeSteps++;
          if (reads + 1 > limits.reads) throw new ExecutionLimit(`a calculation exceeds ${limits.reads} reads and corrections`);
          reads += 1;
          c.widths += w;
          if (w > limits.widths - widths) throw new ExecutionLimit(`a calculation exceeds ${limits.widths} slot positions`);
          widths += w;
          c.reserved += kc * w;
          if (kc * w > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
          reserved += kc * w;
          const index = ins.index!;
          const first = useRead.length;
          const r = probeRuns.length;
          const codes = new Uint8Array(kc * w);
          for (let i = 0; i < kc; i += 1) {
            const key = setElement(keys, i);
            c.keys++;
            const size = pairOctets(key, limits.keyOctets - keyOctets);
            let bytes: Uint8Array | null = null;
            for (let j = 0; j < w; j += 1) {
              c.keyOctets += size;
              if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
              keyOctets += size;
              if (bytes === null) {
                bytes = encodeValuePair(key, vm).bytes;
                c.encodedOctets += bytes.length;
              }
              const e = lookup(members[j]!, index, bytes);
              if (e < 0) {
                c.misses++;
                no();
              }
              if (entryCount[e] === 0) c.hits++;
              else c.reuses++;
              entryCount[e] = entryCount[e]! + 1;
              c.probeUses++;
              useKind.push(5);
              useRead.push(r);
              useKey.push(i);
              useRole.push(0);
              useMember.push(j);
              useEntry.push(e);
              codes[i * w + j] = (entryForm[e] === 2 ? 4 : 0) + entryQualification[e]!;
            }
          }
          const names = readTextNames(members.map((m) => state.components[m]!.name), vm, meters.probe);
          const built = buildReports(keys, names, codes, vm);
          c.probeReports += built.demands.length;
          c.probeNodes += built.nodes;
          const rowOf = new Uint32Array(built.demands.length);
          for (let u = 0; u < built.demands.length; u += 1) rowOf[built.demands[u]!] = u;
          c.probeLinks += 2 * built.demands.length;
          probeRuns.push(Object.freeze({
            instance: x, instruction: k, slot: ins.slot!, index, keys, members, first, value: built.value, demands: built.demands, rowOf,
          }));
          ran[k] = Object.freeze({ kind: "probe", value: built.value, probe: r });
          break;
        }
        case "call": {
          const call = ins.call!;
          let relations = 0;
          for (const link of ins.operands) relations += setSize(valueOf(link));
          chargeRows(relations);
          // Every argument once, in the imported parameter order, ignored ones included; value
          // arguments in the caller.
          const bound: Value[] = [];
          for (const a of call.arguments) {
            if (a.link !== null) {
              c.relationArguments++;
              bound.push(valueOf(a.link));
              continue;
            }
            const r = evaluator.argument(a.expression!, valueBindings(), sparse);
            if (!r.ok) throw new Error("a checked argument refused its checked bindings");
            c.valueArguments++;
            bound.push(r.value);
          }
          const child = inst.children[k]!;
          if (child < 0) throw new Error("a demanded call has its child");
          c.calls++;
          run(child, Object.freeze(bound));
          ran[k] = Object.freeze({ kind: "call", child, arguments: Object.freeze(bound), ports: runs[child]!.results });
          break;
        }
        case "values": {
          const r = evaluator.values(ins.checkedValues!, valueBindings(), sparse);
          if (!r.ok) throw new Error("a checked values item refused its checked bindings");
          ran[k] = Object.freeze({ kind: "values", value: r.run.result, run: r.run });
          break;
        }
        case "discover": {
          const discovery = discoveryRuns.length;
          const value = discover(x, k, discovery, valueOf(ins.operands[0]!), valueOf(ins.operands[1]!));
          ran[k] = Object.freeze({ kind: "discover", value, discovery });
          break;
        }
        case "correct": {
          const correction = correctionRuns.length;
          const relations: Value[] = [];
          for (let j = 2; j < ins.operands.length; j += 1) relations.push(valueOf(ins.operands[j]!));
          const ports = correct(x, k, correction, valueOf(ins.operands[0]!), valueOf(ins.operands[1]!), relations, valueBindings(), sparse);
          ran[k] = Object.freeze({ kind: "correct", correction, ports });
          break;
        }
        default: {
          // Every operand position, both roles even when one operand fills both.
          let operandRows = 0;
          for (const link of ins.operands) operandRows += setSize(valueOf(link));
          chargeRows(operandRows);
          const bindings = valueBindings();
          const self = ins.operands.length === 2 && ins.bindingNames[0] === ins.bindingNames[1];
          const count = self ? 1 : ins.operands.length;
          for (let j = 0; j < count; j += 1) bindings.push([ins.bindingNames[j]!, valueOf(ins.operands[j]!)]);
          if (ins.checkedSummary !== null) {
            const r = evaluator.summary(ins.checkedSummary, bindings, sparse);
            if (!r.ok) throw new Error("a checked summary refused its checked bindings");
            ran[k] = Object.freeze({ kind: "summarize", value: r.run.result, run: r.run });
            break;
          }
          const r = evaluator.operation(ins.checkedOperation!, bindings, sparse);
          // docs/alg2/3-60-unique.md: on these received inputs a requested key meets two distinct
          // right rows. Like an admitted cycle, that defeats the calculation: no result, no links.
          if (!r.ok && r.reason === "ambiguous") {
            c.ambiguities++;
            no();
          }
          if (!r.ok) throw new Error("a checked operation refused its checked bindings");
          const kind = ins.operation as "where" | "project" | "match" | "expand" | "join" | "attach" | "union" | "walk";
          ran[k] = Object.freeze({ kind, value: r.run.result, run: r.run });
        }
      }
    }
    // Each requested output from its own operand, even for equal values or pins.
    const results = inst.requested.map((o) => valueOf(st.outputs[o]!.operand));
    c.results += results.length;
    runs[x] = Object.freeze({ values, runs: Object.freeze(ran), results: Object.freeze(results) });
  };
  run(0, Object.freeze(rootValues));

  // 3. Every supplied entry answers some use, and a pair only an entry with a strict use
  // (docs/alg2/3-64-ready.md: a surplus pair beside probe uses alone is refused).
  for (let e = 0; e < n; e += 1) {
    c.visits++;
    if (entryCount[e] === 0) no();
    if (entryForm[e] === 0 && entryStrict[e] === 0) no();
  }

  // 4. The actual outputs, then the candidates, each record in its Text order: full typed equality.
  const top = runs[0]!;
  const rootOf = (o: number): Value => {
    const link = rootState.outputs[o]!.operand;
    if (link.kind === "parameter") {
      const v = top.values[link.parameter];
      if (v === undefined) throw new Error("a selected parameter is bound");
      return v;
    }
    const r = top.runs[link.instruction];
    if (r === null || r === undefined) throw new Error("a selected operand ran");
    return r.kind === "call" || r.kind === "correct" ? r.ports[link.port]! : r.value;
  };
  const compare = (record: "outputs" | "candidates", ordinals: readonly number[]): Value[] => {
    const out: Value[] = [];
    for (let k = 0; k < ordinals.length; k += 1) {
      const actual = rootOf(ordinals[k]!);
      c.fields++;
      if (!sameCanonical(actual, basisField(basis, record, k).value, vm)) no();
      out.push(actual);
    }
    return out;
  };
  const outputs = compare("outputs", state.outputs);
  const candidates = compare("candidates", state.candidates);

  // The per-entry use index: a counting pass, uses kept in execution order.
  const entryStarts = new Int32Array(n + 1);
  for (let e = 0; e < n; e += 1) entryStarts[e + 1] = entryStarts[e]! + entryCount[e]!;
  const fill = entryStarts.slice(0, n);
  const entryUses = new Int32Array(useEntry.length);
  for (let u = 0; u < useEntry.length; u += 1) entryUses[fill[useEntry[u]!]!++] = u;
  let links = 6 * useEntry.length + entryUses.length + readRuns.length + probeRuns.length + correctionRuns.length + discoveryRuns.length;
  for (const r of runs) links += r!.runs.length + r!.results.length;
  c.links += links;

  return Object.freeze({
    inputs,
    probes: Object.freeze(probeRuns),
    instances: Object.freeze(runs as InstanceRun[]),
    reads: Object.freeze(readRuns),
    corrections: Object.freeze(correctionRuns),
    discoveries: Object.freeze(discoveryRuns),
    useKind: Uint8Array.from(useKind),
    useRead: Int32Array.from(useRead),
    useKey: Int32Array.from(useKey),
    useRole: Int32Array.from(useRole),
    useMember: Int32Array.from(useMember),
    useEntry: Int32Array.from(useEntry),
    entryStarts,
    entryUses,
    outputs: Object.freeze(outputs),
    candidates: Object.freeze(candidates),
  });
}
