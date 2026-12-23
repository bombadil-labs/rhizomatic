// Pair judgment under a bound correction rule: spec/alg2/08-discovery.md §§3–4.

import { Budget } from "../budget.ts";
import { construct, NONE, type Num, open, type P, type Some, type Tgt, type Value } from "./rep.ts";
import { element, typeEqual } from "./order.ts";
import { HEADER_REF, POINTER_TY, REF, REF_VARIANT } from "./types.ts";
import { CORRELATE_SITE, EXISTS_SITE, POINTER_SITE, type Site } from "./plan.ts";
import { ENDPOINTS } from "./expression.ts";
import { type Env, evaluate } from "./evaluate.ts";
import { findGroup, groupPositions } from "./group.ts";
import {
  type Bound, type BoundRule,
  type PairShape, type RuleDisposition, type RulePlan,
} from "./rule.ts";
import {
  type CalculationSource, openSource, type SourcePointers, type SourceState,
} from "./source.ts";

interface Judged {
  readonly bound: Bound;
  readonly rule: BoundRule;
  readonly pair: Value;
  readonly group: readonly Value[];
  /** The prepared pointers(source) input exactly when the rule has a pointer or correlate site, else
   * null. */
  readonly source: SourcePointers | null;
  readonly outcomes: readonly boolean[];
  /** The first true test, or -1 for the fallback. */
  readonly winner: number;
  /** The satisfying indices of each site, flat in test then tree order: group entries, source rows,
   * for an exists site zero-based positions in its relation G and for a correlate site each source
   * row with at least one satisfying combination, once in ascending order. */
  readonly hits: readonly (readonly number[])[];
  /** What each exists or correlate site found, flat in the same order, or null at a matching or
   * pointer site. The plan's site kind tells which. */
  readonly exists: readonly (ExistsFound | CorrelateFound | null)[];
}

interface ExistsIndex {
  readonly rows: readonly P[];
  readonly keys: readonly P[];
  readonly groupKeys: readonly P[];
  readonly sorted: readonly number[];
  readonly starts: readonly number[];
  readonly groupOf: Int32Array;
}

/** What one judgment found at one exists site: the shared index, its own key E and the group of
 * equal F keys, or -1 for a miss. Its hits are in Judged.hits. */
export interface ExistsFound {
  readonly index: ExistsIndex;
  readonly key: P;
  readonly group: number;
}

export interface CorrelateFound {
  readonly index: ExistsIndex;
  readonly keys: readonly P[];
  readonly groups: Int32Array;
  readonly starts: Int32Array;
  readonly positions: Int32Array;
}

interface RuleSession {
  readonly indexes: (ExistsIndex | undefined)[];
}

export function newSession(plan: RulePlan): RuleSession {
  return { indexes: new Array<ExistsIndex | undefined>(plan.base[plan.base.length - 1]!) };
}

const ruleJudgment = Symbol("rule judgment");
let makeJudgment: (judged: Judged) => RuleJudgment;
export let openJudgment: (value: unknown) => Judged;

/** One judgment: the bound rule, its inputs, every test outcome and every site's witnesses. */
export class RuleJudgment {
  readonly #judged: Judged;
  private constructor(token: typeof ruleJudgment, judged: Judged) {
    if (token !== ruleJudgment) throw new TypeError("use judgeRule to construct a RuleJudgment");
    this.#judged = judged;
    Object.freeze(this);
  }
  static {
    makeJudgment = (judged) => new RuleJudgment(ruleJudgment, judged);
    openJudgment = (value) => {
      if (typeof value !== "object" || value === null || !(#judged in value)) {
        throw new TypeError("expected a RuleJudgment from judgeRule");
      }
      return (value as RuleJudgment).#judged;
    };
  }
}

// Both supplied pairs and pairs built during traversal must pass the same header and group checks.
export function judgeResolved(
  bound: Bound, rule: BoundRule, pair: Value, group: readonly Value[], budget: Budget,
  source: SourcePointers | null, session: RuleSession,
): RuleJudgment {
  if (bound.plan.pointers !== (source !== null)) {
    throw new TypeError("supply a prepared source input exactly when the rule has a pointer or correlate form");
  }
  const s = source === null ? null : openSource(source);
  const p = open(pair);
  const shape = bound.plan.shape;
  if (!typeEqual(shape.ty, p.type)) throw new TypeError("the pair must have exactly the rule's resolved pair type");
  // Each present header names its own endpoint. Source and target are never compared here.
  const fields = p.payload as readonly P[];
  for (const [at, end] of [[shape.sourceHeader, 0], [shape.targetHeader, shape.target]] as const) {
    if (at < 0 || fields[at] === NONE) continue;
    const header = (fields[at] as Some).some as readonly P[];
    if (element(REF, header[HEADER_REF]!, fields[end]!) !== 0) {
      throw new TypeError(`the ${ENDPOINTS[end === 0 ? 0 : 2]} ref is not the pair's ${end === 0 ? "source" : "target"}`);
    }
  }
  // The prepared input answers pointers(n) for exactly n = pair.source, even when it is empty.
  if (s !== null && element(REF, s.address, fields[0]!) !== 0) {
    throw new TypeError("the source input is for another Ref than the pair's source");
  }
  return judgeGroup(bound, rule, pair, group, budget, session, source, s);
}

function judgeGroup(
  bound: Bound, rule: BoundRule, supplied: Value | null, group: unknown, budget: Budget,
  session: RuleSession, source: SourcePointers | null = null, s: SourceState | null = null,
): RuleJudgment {
  const { pair, values, payloads } = readGroup(supplied, bound.plan.shape, group, budget);
  const rows = s === null ? null : s.pointers;
  const { outcomes, winner, hits, exists } = judge(bound.plan, bound.params, bound.relationPayloads, open(pair).payload, payloads, rows, budget, session);
  return makeJudgment(Object.freeze({ bound, rule, pair, group: values, source, outcomes, winner, hits, exists }));
}

/** Read and check the whole group once. Each entry is read once and kept as the caller's Value. */
function readGroup(
  pair: Value | null,
  shape: PairShape,
  group: unknown,
  budget: Budget,
): { pair: Value; values: readonly Value[]; payloads: readonly (readonly P[])[] } {
  if (!Array.isArray(group)) throw new TypeError("the group must be an array of Pointer Values");
  const count = group.length;
  budget.step(count);
  if (count === 0) throw new TypeError("a matching group has at least one entry");
  let endpoints: readonly P[] | null = null;
  if (pair !== null) {
    const fields = open(pair).payload as readonly P[];
    const target = fields[shape.target];
    if (!(target instanceof Uint8Array)) throw new Error("the resolved target position must hold a Ref");
    endpoints = Object.freeze([fields[0]!, target]);
  }
  const values: Value[] = [];
  const payloads: (readonly P[])[] = [];
  let last: bigint | null = null;
  for (let i = 0; i < count; i += 1) {
    const entry: unknown = group[i];
    const e = open(entry);
    if (!typeEqual(POINTER_TY, e.type)) throw new TypeError("a group entry must be a Pointer");
    const [context, position, ref, role, at] = e.payload as readonly P[];
    const t = at as Tgt;
    if (endpoints === null) {
      if (t.v !== REF_VARIANT) throw new TypeError("a correction must target a Ref");
      endpoints = Object.freeze([ref!, t.p]);
      pair = construct(shape.ty, endpoints);
    }
    if (element(REF, ref!, endpoints[0]!) !== 0) throw new TypeError("a group entry is not from the pair's source");
    if (t.v !== REF_VARIANT || element(REF, t.p, endpoints[1]!) !== 0) {
      throw new TypeError("a group entry does not target Ref(target)");
    }
    if (role === "") throw new TypeError("a group entry has an empty role");
    if (context !== NONE && (context as Some).some === "") throw new TypeError("a group entry has Some empty context");
    const n = position as Num;
    if (n.d !== 1n || n.n < 0n) {
      throw new TypeError("a group position is not a nonnegative integer");
    }
    if (last !== null && n.n <= last) throw new TypeError("group positions must strictly increase");
    last = n.n;
    values.push(entry as Value);
    payloads.push(e.payload as readonly P[]);
  }
  return { pair: pair!, values: Object.freeze(values), payloads };
}

export function judge(
  plan: RulePlan,
  params: readonly P[],
  relationPayloads: readonly P[],
  pair: P,
  entries: readonly (readonly P[])[],
  sources: readonly (readonly P[])[] | null,
  budget: Budget,
  session: RuleSession,
): {
  outcomes: readonly boolean[]; winner: number; hits: readonly (readonly number[])[];
  exists: readonly (ExistsFound | CorrelateFound | null)[];
} {
  const envs: P[] = entries.map((p): P => Object.freeze<P[]>([p, pair]));
  const rows: P[] | null = sources === null ? null : sources.map((p): P => Object.freeze<P[]>([p, pair]));
  const outcomes: boolean[] = [];
  const hits: (readonly number[])[] = [];
  const exists: (ExistsFound | CorrelateFound | null)[] = [];
  let winner = -1;
  for (let t = 0; t < plan.roots.length; t += 1) {
    const matches: boolean[] = [];
    let flat = plan.base[t]!;
    for (const site of plan.sites[t]!) {
      const k = flat++;
      if (site.kind === EXISTS_SITE) {
        const found = existsSite(plan, site, k, params, relationPayloads, pair, budget, session);
        hits.push(found.hits);
        exists.push(found.found);
        matches.push(found.hits.length > 0);
        continue;
      }
      if (site.kind === CORRELATE_SITE) {
        if (rows === null) throw new Error("a correlate site runs only with a checked source input");
        const found = correlateSite(plan, site, k, params, relationPayloads, pair, rows, budget, session);
        hits.push(found.witnesses);
        exists.push(found.found);
        matches.push(found.witnesses.length > 0);
        continue;
      }
      const pointer = site.kind === POINTER_SITE;
      if (pointer && rows === null) throw new Error("a pointer site runs only with a checked source input");
      const domain = pointer ? rows! : envs;
      const found: number[] = [];
      for (let i = 0; i < domain.length; i += 1) {
        const env: Env = { row: domain[i], params, locals: [], budget };
        if (evaluate(env, site.predicate) === true) {
          found.push(i);
        }
      }
      hits.push(Object.freeze(found));
      exists.push(null);
      matches.push(found.length > 0);
    }
    const env: Env = { row: pair, params, locals: [], budget, matches };
    const outcome = evaluate(env, plan.roots[t]!) === true;
    outcomes.push(outcome);
    if (outcome && winner < 0) winner = t;
  }
  return { outcomes: Object.freeze(outcomes), winner, hits: Object.freeze(hits), exists: Object.freeze(exists) };
}

function existsSite(
  plan: RulePlan, site: Site, k: number, params: readonly P[], relationPayloads: readonly P[], pair: P, budget: Budget, session: RuleSession,
): { hits: readonly number[]; found: ExistsFound } {
  const keyTy = site.left!.ty;
  const key = evaluate({ row: pair, params, locals: [], budget }, site.left!);
  const index = session.indexes[k] ?? buildIndex(plan, site, k, params, relationPayloads, budget, session);
  const group = findGroup(keyTy, index.groupKeys, key, budget);
  const hits: number[] = [];
  if (group >= 0) {
    for (let s = index.starts[group]!; s < index.starts[group + 1]!; s += 1) {
      const position = index.sorted[s]!;
      const env: Env = { row: Object.freeze<P[]>([index.rows[position]!, pair]), params, locals: [], budget };
      if (evaluate(env, site.predicate) === true) {
        hits.push(position);
      }
    }
  }
  return { hits: Object.freeze(hits), found: Object.freeze({ index, key, group }) };
}

function buildIndex(
  plan: RulePlan, site: Site, k: number, params: readonly P[], relationPayloads: readonly P[], budget: Budget, session: RuleSession,
): ExistsIndex {
  const n = plan.decls.names.length;
  const rows = (site.relation < n ? params[site.relation] : relationPayloads[site.relation - n]) as readonly P[];
  const keys: P[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    keys.push(evaluate({ row: rows[i]!, params, locals: [], budget }, site.right!));
  }
  const groups = groupPositions(site.left!.ty, keys, budget);
  const groupOf = new Int32Array(rows.length);
  for (let g = 0; g + 1 < groups.starts.length; g += 1) {
    for (let s = groups.starts[g]!; s < groups.starts[g + 1]!; s += 1) groupOf[groups.sorted[s]!] = g;
  }
  const index: ExistsIndex = Object.freeze({ rows, keys: Object.freeze(keys), ...groups, groupOf });
  session.indexes[k] = index;
  return index;
}

function correlateSite(
  plan: RulePlan, site: Site, k: number, params: readonly P[], relationPayloads: readonly P[], pair: P, sources: readonly P[], budget: Budget,
  session: RuleSession,
): { witnesses: readonly number[]; found: CorrelateFound } {
  const keyTy = site.left!.ty;
  let index = session.indexes[k];
  const q = sources.length;
  const keys: P[] = [];
  const groups = new Int32Array(q);
  const starts = new Int32Array(q + 1);
  const positions: number[] = [];
  const witnesses: number[] = [];
  for (let i = 0; i < q; i += 1) {
    const env = sources[i]! as readonly P[];
    const key = evaluate({ row: env, params, locals: [], budget }, site.left!);
    keys.push(key);
    if (index === undefined) index = buildIndex(plan, site, k, params, relationPayloads, budget, session);
    const group = findGroup(keyTy, index.groupKeys, key, budget);
    groups[i] = group;
    const before = positions.length;
    if (group >= 0) {
      for (let s = index.starts[group]!; s < index.starts[group + 1]!; s += 1) {
        const position = index.sorted[s]!;
        const row: P = Object.freeze<P[]>([index.rows[position]!, env[0]!, pair]);
        if (evaluate({ row, params, locals: [], budget }, site.predicate) === true) {
          positions.push(position);
        }
      }
    }
    starts[i + 1] = positions.length;
    if (positions.length > before) witnesses.push(i);
  }
  if (index === undefined) index = buildIndex(plan, site, k, params, relationPayloads, budget, session);
  return {
    witnesses: Object.freeze(witnesses),
    found: Object.freeze({ index, keys: Object.freeze(keys), groups, starts, positions: Int32Array.from(positions) }),
  };
}

/** Read the winning disposition without copying the test results. */
export function judgmentDisposition(judgment: RuleJudgment): RuleDisposition {
  const j = openJudgment(judgment);
  return j.winner < 0 ? j.bound.plan.fallback : j.bound.plan.dispositions[j.winner]!;
}

/** One judged pair of a calculation visit: its group, judgment and decision. */
export interface CalculationPair {
  /** The citing Ref n, borrowed from a response payload. Never handed to a caller. */
  readonly source: Uint8Array;
  /** The pair record {source Ref, target Ref}. */
  readonly pair: Value;
  /** The distinct Pointers under full typed equality, in chapter 01 Pointer order. */
  readonly members: readonly Value[];
  /** Member m's contributors are (responses[i], rows[i]) for starts[m] <= i < starts[m + 1], in
   * encounter order: the visit's response order, then the local row order. */
  readonly starts: Int32Array;
  readonly responses: Int32Array;
  readonly rows: Int32Array;
  /** Every test's Bool in test order. */
  readonly outcomes: readonly boolean[];
  /** The first true test, or -1 for the fallback. */
  readonly winner: number;
  readonly disposition: RuleDisposition;
  /** The member positions satisfying each site, flat in test then tree order; for an exists site the
   * positions of its hits in the operand relation, for a correlate site each source union row with a
   * hit, once and ascending. */
  readonly hits: readonly (readonly number[])[];
}

/** What a calculation visit asks of its caller while grouping and judging. */
export interface CalculationVisitHooks {
  /** Called before each new pair is inserted, in first source encounter order. */
  pair(): void;
  fields(index: number, source: Uint8Array): readonly (Value | null)[];
  source(index: number, source: Uint8Array): CalculationSource;
  /** Called after each judgment, in encounter order, before the next pair is judged. */
  decided(pair: CalculationPair, index: number): void;
}
