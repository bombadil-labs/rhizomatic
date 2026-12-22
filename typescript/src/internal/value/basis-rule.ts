// Correction rules on the supplied rows of a Basis: spec/alg2/08-discovery.md §§3–4 and 14-basis.md.

import type { StrictWork } from "../strict.ts";
import { ExecutionLimit } from "../../restricted.ts";
import { requireCalculationKey } from "../calculation.ts";
import {
  construct, NONE, open, type P, payloadNodes, SCALARS, typeNodes, type Value,
} from "./rep.ts";
import { ExpressionWork, type ValueWork } from "./work.ts";
import type { ProgramOccurrences, RunBudget } from "./budget.ts";
import { element, typeEqual } from "./order.ts";
import { at } from "./inspect.ts";
import { D_REF, POINTER_TY } from "./types.ts";
import { type Binding, CORRELATE_SITE, EXISTS_SITE, type Node } from "./plan.ts";
import { ENDPOINTS } from "./expression.ts";
import { placeBindings, presentBindings, readBindings } from "./evaluate.ts";
import { mergeSort } from "./group.ts";
import type { ItemInspection } from "./item.ts";
import { buildUnion, type BuiltUnion } from "./strict-union.ts";
import { pointersKeys } from "./discovery.ts";
import {
  type CheckedRule, ENDPOINT_TYPES, openRule, relationPayloads, ruleBudget, type RuleLimits,
  RuleWork, siteRelation,
} from "./rule.ts";
import {
  type CalculationSource, POINTERS_RESPONSE_TY, prepareSource, type SourcePointers, type SourceWork,
} from "./source.ts";
import {
  type CalculationPair, type CalculationVisitHooks, type CorrelateFound, type ExistsFound, judge,
  newSession,
} from "./judgment.ts";
import { BODY_RESPONSE_TY, PROOF_RESPONSE_TY, PROOF_SIGNER } from "./endpoint.ts";
import { copyEndpointRef } from "./rule-session.ts";
import { ruleInspectionBudget, ruleSiteRoot, ruleTestRoot, type RuleView } from "./rule-item.ts";

// ---------------------------------------------------------------------------------------------
// Correction rules on supplied incoming rows (docs/alg2/4-13-incoming.md), endpoint fields
// (docs/alg2/4-14-endpoints.md) and source pointers (docs/alg2/4-15-source-pointers.md), for the
// Basis calculation alone: calculationEvaluator checks its key before handing out this factory.
// Nothing here checks a group, a Header or a source row as judgeRule or prepareSource does: a
// calculation keeps every supplied row the 4.11 row check admitted, positions and contexts as they
// are, takes each selected field and each source union from the caller's reads.

/** What a calculation judgment found at each exists or correlate site, flat in test then tree order,
 * null at a site of another kind. Private to this module; ./internal/calculation.ts reads it through
 * calculationExistsSite, calculationCorrelateSite and their row accessors. */
const calculationFound = new WeakMap<CalculationPair, readonly (ExistsFound | CorrelateFound | null)[]>();
/** The bound parameters of a calculated pair's correction instance and the rows of its source read,
 * by reference, for the rule inspections of docs/alg2/3-55-rule-items.md. */
const calculationJudged = new WeakMap<CalculationPair, { readonly params: readonly P[]; readonly sources: readonly (readonly P[])[] | null }>();

/** Where a calculated pair sits: its correction and pair numbers and the correction's instance and instruction. */
export interface CalculationRulePlace {
  readonly correction: number;
  readonly pair: number;
  readonly instance: number;
  readonly instruction: number;
}

function calculationView(plan: CheckedRule, pair: CalculationPair, place: CalculationRulePlace): RuleView {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  const judged = calculationJudged.get(pair);
  if (found === undefined || judged === undefined) throw new TypeError("expected a calculated pair");
  const members = pair.members;
  return {
    plan: p, params: judged.params, pair: open(pair.pair).payload, members: members.length, member: (m) => open(members[m]).payload,
    sources: judged.sources, hits: pair.hits, exists: found,
    correction: place.correction, pairPosition: place.pair, instance: place.instance, instruction: place.instruction,
  };
}

/** The meter and limits of one calculation rule inspection, checked in that order before any coordinate. */
export function calculationRuleBudget(key: unknown, meter: unknown, limits: unknown): unknown {
  requireCalculationKey(key);
  return ruleInspectionBudget(meter, limits);
}

/**
 * The outer test of a calculated pair (docs/alg2/3-55-rule-items.md), for ./internal/calculation.ts
 * alone: `budget` comes from calculationRuleBudget after the handle check, the correction and pair
 * from its numbering. See judgmentTestItems.
 */
export function calculationRuleTest(
  key: unknown, plan: CheckedRule, pair: CalculationPair, place: CalculationRulePlace, budget: unknown, test: unknown,
): ItemInspection<"rule"> {
  requireCalculationKey(key);
  const b = budget as ReturnType<typeof ruleInspectionBudget>;
  return ruleTestRoot(calculationView(plan, pair, place), test, b.meter, b.limits);
}

/** One site root of a calculated pair, for ./internal/calculation.ts alone. See judgmentSiteItems. */
export function calculationRuleSite(
  key: unknown, plan: CheckedRule, pair: CalculationPair, place: CalculationRulePlace, budget: unknown,
  test: unknown, site: unknown, root: unknown, coordinates: unknown,
): ItemInspection<"rule"> | null {
  requireCalculationKey(key);
  const b = budget as ReturnType<typeof ruleInspectionBudget>;
  return ruleSiteRoot(calculationView(plan, pair, place), test, site, root, coordinates, b.meter, b.limits);
}

/**
 * One exists site of a calculated pair (docs/alg2/3-48-program-grants.md, "Follow demand in both
 * directions"): the typed key E, kept on a miss, the complete equal group and the hits, each as
 * zero-based positions in the operand relation, or null at a site of another kind. Direct
 * positional reads of what the judgment retained. Bad positions throw RangeError and a pair this
 * module did not produce TypeError.
 */
export function calculationExistsSite(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number,
): { readonly operand: number; readonly key: Value; readonly group: number[]; readonly hits: number[] } | null {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== EXISTS_SITE) return null;
  const flat = p.base[test]! + site;
  const f = found[flat] as ExistsFound;
  return {
    operand: x.relation - p.decls.names.length,
    key: construct(x.left!.ty, f.key),
    group: f.group < 0 ? [] : f.index.sorted.slice(f.index.starts[f.group]!, f.index.starts[f.group + 1]!),
    hits: [...pair.hits[flat]!],
  };
}

/** One row of an exists site's operand by position, hit, miss or never requested: the row and its
 * typed key F as the calculation computed it. A position outside the relation throws RangeError. */
export function calculationExistsRow(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== EXISTS_SITE) throw new TypeError("that site is not an exists site");
  const index = (found[p.base[test]! + site] as ExistsFound).index;
  const row = at(index.rows, position);
  return { row: construct(siteRelation(p, x.relation).row, row), key: construct(x.left!.ty, index.keys[position]!) };
}

/**
 * One correlate site of a calculated pair (docs/alg2/3-49-program-correlate.md, "One read can give
 * different witnesses"): its operand appearance, the sizes of the pair's source union and of the
 * operand, every satisfying combination [i, j] in i then j order (i a union row of the pair's source
 * read, j a zero-based position in the operand) and each source row with a hit once, ascending; or
 * null at a site of another kind. Direct reads of what the judgment retained. Bad positions throw
 * RangeError and a pair this module did not produce TypeError.
 */
export function calculationCorrelateSite(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number,
): { readonly operand: number; readonly sources: number; readonly size: number; readonly combinations: [number, number][]; readonly witnesses: number[] } | null {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== CORRELATE_SITE) return null;
  const flat = p.base[test]! + site;
  const f = found[flat] as CorrelateFound;
  const combinations: [number, number][] = [];
  for (const i of pair.hits[flat]!) {
    for (let y = f.starts[i]!; y < f.starts[i + 1]!; y += 1) combinations.push([i, f.positions[y]!]);
  }
  return {
    operand: x.relation - p.decls.names.length, sources: f.keys.length, size: f.index.rows.length, combinations,
    witnesses: [...pair.hits[flat]!],
  };
}

/** Source row i of a correlate site of a calculated pair, hit or miss: its typed key E, the complete
 * equal group and the hits among it, as positions in the operand. Copies only this row's lists. A row
 * outside the union throws RangeError; a site of another kind TypeError. */
export function calculationCorrelatePointer(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number, index: number,
): { readonly key: Value; readonly group: number[]; readonly hits: number[] } {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== CORRELATE_SITE) throw new TypeError("that site is not a correlate site");
  const f = found[p.base[test]! + site] as CorrelateFound;
  const key = at(f.keys, index);
  const group = f.groups[index]!;
  const ix = f.index;
  return {
    key: construct(x.left!.ty, key),
    group: group < 0 ? [] : ix.sorted.slice(ix.starts[group]!, ix.starts[group + 1]!),
    hits: Array.from(f.positions.subarray(f.starts[index]!, f.starts[index + 1]!)),
  };
}

/** One row of a correlate site's operand by position, hit, miss or never requested: the row and its
 * typed key F as the calculation computed it. A position outside the relation throws RangeError, a
 * site of another kind TypeError. */
export function calculationCorrelateRow(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== CORRELATE_SITE) throw new TypeError("that site is not a correlate site");
  const index = (found[p.base[test]! + site] as CorrelateFound).index;
  const row = at(index.rows, position);
  return { row: construct(siteRelation(p, x.relation).row, row), key: construct(x.left!.ty, index.keys[position]!) };
}

/** The pairs of one visit and the place of every received row. */
export interface CalculationVisit {
  readonly pairs: readonly CalculationPair[];
  /** Row r of response k belongs to pair rowPair[rowStarts[k] + r] as its member rowMember[rowStarts[k] + r]. */
  readonly rowStarts: Int32Array;
  readonly rowPair: Int32Array;
  readonly rowMember: Int32Array;
}

/** A fixed-width index key: one UTF-16 unit per octet, so equal Refs give equal strings. */
const refIndexKey = (ref: Uint8Array): string => Buffer.from(ref.buffer, ref.byteOffset, ref.length).toString("latin1");

/**
 * The correction rules of one Basis calculation. `bind` binds a checked rule once in its own
 * instance: completely, as bindRule binds, or sparsely at the root, where a declaration may stay
 * unbound only when no node of any test or site refers to it. Nothing is filled in. It gives null
 * for a binding that fails those checks and never a BoundRule. `visit` groups the responses of one
 * target, then takes each pair in encounter order: its selected fields from the caller (a rule with
 * endpoint fields), its resolved pair of the plan's exact type within the caller's node limit, the
 * rows of its source read from the caller (a pointer or correlate site), and its judgment under the
 * bound rule on the shared allowance.
 */
export function calculationRules(program: ProgramOccurrences, limits: RuleLimits) {
  const shared: RunBudget = { ...ruleBudget(limits), program };
  return Object.freeze({
    bind(plan: CheckedRule, bindings: readonly Binding[], sparse: boolean, meter: RuleWork, relations: readonly Value[] = []) {
      const p = openRule(plan);
      if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
      // Its exists and correlate sites read the actual operands of this instance
      // (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md).
      const xm = RuleWork.expressionMeter(meter);
      const supplied = readBindings(bindings, p.decls);
      if (supplied === undefined) return null;
      const values: Value[] = new Array(p.decls.names.length);
      let reads: Node[] | undefined;
      if (sparse) {
        // Every reference: each test, each site's predicate and keys, reachable or not.
        reads = [...p.roots];
        for (const test of p.sites) {
          for (const site of test) {
            reads.push(site.predicate);
            if (site.left !== null) reads.push(site.left);
            if (site.right !== null) reads.push(site.right);
          }
        }
      }
      const placed = placeBindings(ExpressionWork.valueMeter(xm), xm, p.decls, supplied, values, reads);
      if (placed === undefined) return null;
      const own = relationPayloads(ExpressionWork.valueMeter(xm), p, relations);
      if (own === undefined) return null;
      const params: readonly P[] = own.payloads.length === 0 ? placed : Object.freeze([...placed, ...own.payloads]);
      // One fresh session per bound correction instance: each site's relation index is built on the site's
      // first visit and shared by every later pair of this correction alone.
      const session = newSession(p);
      return Object.freeze({
        /** The bound parameters in name order, absent ones left out. */
        parameters: Object.freeze(presentBindings(p.decls.names, values).map((b) => Object.freeze(b) as Binding)),
        /** The first flat site of each test, then the total. */
        base: p.base,
        /**
         * Group the responses of one visit at Ref(target), then judge each pair once in encounter
         * order. Pairs follow first source encounter over the responses in order and their rows
         * in local order. Each group keeps every distinct Pointer under full typed equality,
         * ordered by one stable counted merge sort and deduplicated by adjacent comparison, with
         * every contributor in encounter order. Every test runs; a matching site evaluates every
         * member of the pair's group and a pointer site every row of its source read, p bound to
         * the row's Pointer; all hits are kept, each in its own domain.
         */
        visit(target: Uint8Array, responses: readonly Value[], hooks: CalculationVisitHooks, vm: ValueWork): CalculationVisit {
          const index = new Map<string, number>();
          const sources: Uint8Array[] = [];
          const found: number[][] = [];
          const payloads: (readonly (readonly P[])[])[] = [];
          const rowStarts = new Int32Array(responses.length + 1);
          for (let k = 0; k < responses.length; k += 1) {
            const rows = open(responses[k]!).payload as readonly (readonly P[])[];
            payloads.push(rows);
            rowStarts[k + 1] = rowStarts[k]! + rows.length;
            for (let r = 0; r < rows.length; r += 1) {
              const source = (rows[r]![1] as readonly P[])[2] as Uint8Array;
              const key = refIndexKey(source);
              let g = index.get(key);
              if (g === undefined) {
                hooks.pair();
                g = sources.length;
                index.set(key, g);
                sources.push(source);
                found.push([]);
              }
              found[g]!.push(k, r);
            }
          }
          const total = rowStarts[responses.length]!;
          const rowPair = new Int32Array(total);
          const rowMember = new Int32Array(total);
          const groups: { members: Value[]; payloads: P[]; starts: Int32Array; responses: Int32Array; rows: Int32Array }[] = [];
          for (let g = 0; g < sources.length; g += 1) {
            const f = found[g]!;
            const n = f.length >> 1;
            const pointerOf = (i: number): P => payloads[f[2 * i]!]![f[2 * i + 1]!]![1]!;
            const compare = (x: number, y: number): number => {
              hooks.counts.groupComparisons++;
              return element(vm, POINTER_TY, pointerOf(x), pointerOf(y));
            };
            const order = mergeSort(Array.from({ length: n }, (_, i) => i), compare);
            const members: Value[] = [];
            const memberPayloads: P[] = [];
            const starts: number[] = [0];
            const contributors = new Int32Array(n);
            const rows = new Int32Array(n);
            for (let t = 0; t < n; t += 1) {
              const i = order[t]!;
              if (t === 0 || compare(order[t - 1]!, i) !== 0) {
                hooks.counts.members++;
                if (members.length + 1 > hooks.members) throw new ExecutionLimit(`a matching group exceeds ${hooks.members} members`);
                members.push(construct(POINTER_TY, pointerOf(i)));
                memberPayloads.push(pointerOf(i));
                starts.push(t);
              }
              starts[members.length] = t + 1;
              const k = f[2 * i]!;
              const r = f[2 * i + 1]!;
              hooks.counts.contributors++;
              contributors[t] = k;
              rows[t] = r;
              rowPair[rowStarts[k]! + r] = g;
              rowMember[rowStarts[k]! + r] = members.length - 1;
            }
            groups.push({ members, payloads: memberPayloads, starts: Int32Array.from(starts), responses: contributors, rows });
          }
          const pairs: CalculationPair[] = [];
          const shape = p.shape;
          for (let g = 0; g < sources.length; g += 1) {
            const group = groups[g]!;
            // The resolved pair of exactly the plan's type (11 §4): the selected fields come from
            // the caller's reads of this pair, each Value borrowed as it is, in field order.
            let payload: readonly P[];
            if (shape.mask === 0) {
              payload = Object.freeze<P[]>([sources[g]!, target]);
            } else {
              const fields = hooks.fields(g, sources[g]!);
              const out: P[] = [sources[g]!];
              for (let e = 0; e < 4; e += 1) {
                if (e === 2) out.push(target);
                if ((shape.mask & (1 << e)) === 0) continue;
                const x = fields[e];
                if (x === null || x === undefined) throw new Error(`${ENDPOINTS[e]} has its Value`);
                const v = open(x);
                if (v.type !== ENDPOINT_TYPES[e] && !typeEqual(vm, ENDPOINT_TYPES[e]!, v.type)) throw new Error(`${ENDPOINTS[e]} has its field type`);
                out.push(v.payload);
              }
              payload = Object.freeze(out);
            }
            const nodes = typeNodes(shape.ty) + payloadNodes(shape.ty, payload);
            hooks.counts.pairNodes += nodes;
            if (nodes > hooks.pairNodes) throw new ExecutionLimit(`a resolved pair exceeds ${hooks.pairNodes} expanded nodes`);
            // Every source row of the pair's one read, the empty union included; never filtered.
            let rows: readonly (readonly P[])[] | null = null;
            if (p.pointers) {
              rows = sourcePayloads.get(hooks.source(g, sources[g]!)) ?? null;
              if (rows === null) throw new Error("a pointer site has its calculation source");
            }
            const judged = judge(p, params, payload, group.payloads.map((x) => x as readonly P[]), rows, meter, shared, session, hooks.counts);
            const pair: CalculationPair = Object.freeze({
              source: sources[g]!, pair: construct(shape.ty, payload), members: Object.freeze(group.members),
              starts: group.starts, responses: group.responses, rows: group.rows,
              outcomes: judged.outcomes, winner: judged.winner,
              disposition: judged.winner >= 0 ? p.dispositions[judged.winner]! : p.fallback, hits: judged.hits,
            });
            calculationFound.set(pair, judged.exists);
            calculationJudged.set(pair, Object.freeze({ params, sources: rows }));
            pairs.push(pair);
            hooks.decided(pair, g);
          }
          return Object.freeze({ pairs: Object.freeze(pairs), rowStarts, rowPair, rowMember });
        },
      });
    },
  });
}

/** The projection of one endpoint read of a calculation to its field Value, with direct links. */
export interface CalculationProjection {
  /** Option(Header) for a body read, Set(Key) of the distinct signers for a proof read. */
  readonly value: Value;
  /** Expanded type and payload nodes of value. */
  readonly nodes: number;
  /** Element g's union rows are rows[starts[g]] .. rows[starts[g + 1]], ascending; E + 1 bounds. */
  readonly starts: Uint32Array;
  readonly rows: Uint32Array;
  /** The element of each union row. */
  readonly rowElements: Uint32Array;
}

/**
 * The field Value of one complete endpoint read of a Basis calculation (docs/alg2/4-14-endpoints.md,
 * "At a visit", item 4), from its checked one-key union. A body union gives None when empty and Some
 * of the borrowed Header of its single row otherwise: 4.11 already admitted a single Header per Ref
 * across the table, so a second row is an internal fault. A proof union gives the Set(Key) of the
 * distinct signer fields in unsigned key octet order, the empty Set when empty. The rows of a typed
 * proof union follow the opaque Bytes of each proof, so their signers come in any order: one stable
 * merge sort of the row positions by signer (a logarithmic number of rounds, each comparison
 * counted), then one adjacent comparison per row after the first. Every row keeps its element and
 * every element its rows in union order. Nothing is decoded, verified or copied; the signers and the
 * Header are borrowed. Only the calculation holds the key.
 */
export function projectCalculationRead(
  key: unknown, index: "body" | "proof", union: Value, vm: ValueWork, counts: { elements: number; signerComparisons: number },
): CalculationProjection {
  requireCalculationKey(key);
  const u = open(union);
  if (!typeEqual(vm, index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, u.type)) throw new Error("an endpoint read has its response type");
  const rows = u.payload as readonly (readonly P[])[];
  const n = rows.length;
  const rowElements = new Uint32Array(n);
  let value: Value;
  let starts: Uint32Array;
  let order: Uint32Array;
  if (index === "body") {
    if (n > 1) throw new Error("4.11 admits a single Header per Ref");
    if (n === 0) {
      value = construct(ENDPOINT_TYPES[0]!, NONE);
      starts = Uint32Array.of(0);
      order = new Uint32Array(0);
    } else {
      counts.elements++;
      value = construct(ENDPOINT_TYPES[0]!, Object.freeze({ some: rows[0]![1]! }));
      starts = Uint32Array.of(0, 1);
      order = Uint32Array.of(0);
    }
  } else {
    const signerOf = (r: number): P => (rows[r]![1] as readonly P[])[PROOF_SIGNER]!;
    const compare = (a: number, b: number): number => {
      counts.signerComparisons++;
      return element(vm, SCALARS[7]!, signerOf(a), signerOf(b));
    };
    const sorted = mergeSort(Array.from({ length: n }, (_, i) => i), compare);
    const signers: P[] = [];
    const bounds: number[] = [];
    for (let t = 0; t < n; t += 1) {
      const r = sorted[t]!;
      if (t === 0 || compare(sorted[t - 1]!, r) !== 0) {
        counts.elements++;
        bounds.push(t);
        signers.push(signerOf(r));
      }
      rowElements[r] = signers.length - 1;
    }
    bounds.push(n);
    value = construct(ENDPOINT_TYPES[1]!, Object.freeze(signers));
    starts = Uint32Array.from(bounds);
    order = Uint32Array.from(sorted);
  }
  const o = open(value);
  return { value, nodes: typeNodes(o.type) + payloadNodes(o.type, o.payload), starts, rows: order, rowElements };
}

/** The pointers response type for the key {ref Ref}, with no rows. */
const POINTERS_EMPTY: Value = construct(POINTERS_RESPONSE_TY, Object.freeze([]));

/**
 * The one-key union of the c individually valid component responses of one pointers(n) read
 * (docs/alg2/3-36-acquire-pointers.md), by buildUnion over the single key {ref = Ref(address)}: the
 * same merge, links, typed row order and node limit as a strict read, without the implied-row
 * test, which the instruction runs once over all of its demands. Each response must be a checked
 * Set({key {ref Ref}, value Pointer}).
 */
export function sourceUnion(address: Uint8Array, responses: readonly Value[], width: number, meter: ValueWork, work: StrictWork): BuiltUnion {
  return buildUnion(pointersKeys(address, meter), POINTERS_EMPTY, responses, width, meter, work);
}

/**
 * The prepared input of one complete pointers(n) read: prepareSource on Ref(address) and the
 * read's checked union, the empty Set included. Each read is prepared once and shared by all its uses.
 */
export function prepareSourceRead(address: Uint8Array, union: Value, meter: SourceWork): SourcePointers {
  return prepareSource(construct(D_REF, copyEndpointRef(address)), union, meter);
}
const sourcePayloads = new WeakMap<CalculationSource, readonly (readonly P[])[]>();

/**
 * The calculation source of one checked keyed pointers(n) union: one Pointer Value per row and the
 * borrowed payloads a pointer site runs on. Nothing is checked beyond the response type: a position
 * no body could carry, a role outside the request or a row the incoming answers do not imply is
 * kept as supplied (prepareSource keeps its own checks for its own callers). Only the calculation
 * holds the key.
 */
export function projectCalculationSource(key: unknown, union: Value, vm: ValueWork): CalculationSource {
  requireCalculationKey(key);
  const u = open(union);
  if (!typeEqual(vm, POINTERS_RESPONSE_TY, u.type)) throw new Error("a source read has the pointers response type");
  const rows = u.payload as readonly (readonly P[])[];
  const payloads = Object.freeze(rows.map((r) => r[1] as readonly P[]));
  const out: CalculationSource = Object.freeze({ pointers: Object.freeze(payloads.map((p) => construct(POINTER_TY, p))) });
  sourcePayloads.set(out, payloads);
  return out;
}
