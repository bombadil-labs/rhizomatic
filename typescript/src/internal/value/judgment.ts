// Judges one pair by a bound correction rule: spec/alg2/08-discovery.md §§3–4.

import { isUint8Array } from "node:util/types";
import { ExecutionLimit, Unimplemented } from "../../restricted.ts";
import { RULE_LIMITS } from "../limits.ts";
import { construct, NONE, type Num, open, type P, type Some, type Tgt, type Value } from "./rep.ts";
import { ExpressionWork, type ValueWork } from "./work.ts";
import type { RunBudget } from "./budget.ts";
import { element, typeEqual } from "./order.ts";
import { at } from "./inspect.ts";
import { HEADER_REF, POINTER_TY, REF, REF_VARIANT } from "./types.ts";
import { CORRELATE_SITE, EXISTS_SITE, POINTER_SITE, type Site, type SiteKind } from "./plan.ts";
import { ENDPOINTS } from "./expression.ts";
import { type Env, evaluate } from "./evaluate.ts";
import { findGroup, groupPositions } from "./group.ts";
import {
  type Bound, boundRelation, type BoundRule, MAX_GROUP_ENTRIES, MAX_GROUP_POSITION, openBound,
  type PairShape, ruleBudget, type RuleDisposition, type RuleLimits, type RulePlan, RuleWork,
  siteKind, siteRelation,
} from "./rule.ts";
import {
  type CalculationSource, openSource, type SourcePointers, type SourceState,
} from "./source.ts";

export interface Judged {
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

/**
 * The index of one exists or correlate site in one rule session
 * (docs/alg2/3-37-earlier-rows.md, "Run and explain", items 2 and 3) holds the borrowed rows of its bound relation G in typed order, the key F of
 * each row in the same order, and the stable grouping of 3.6 over those keys. Group i holds the G
 * positions sorted[starts[i]..starts[i + 1]) in ascending order. Built once, on the site's first
 * visit in the session, and shared by every later pair and visit of that session. A standalone
 * judgment and each new correction start a fresh session.
 */
interface ExistsIndex {
  readonly rows: readonly P[];
  readonly keys: readonly P[];
  readonly groupKeys: readonly P[];
  readonly sorted: readonly number[];
  readonly starts: readonly number[];
  /** The group of each G position, recorded once while the index is built (docs/alg2/3-55-rule-items.md,
   * "Work and storage"): a rule inspection decides membership in one read. One integer per row. */
  readonly groupOf: Int32Array;
}

/** What one judgment found at one exists site: the shared index, its own key E and the group of
 * equal F keys, or -1 for a miss. Its hits are in Judged.hits. */
export interface ExistsFound {
  readonly index: ExistsIndex;
  readonly key: P;
  readonly group: number;
}

/**
 * What one judgment found at one correlate site (docs/alg2/3-38-correlate.md): the shared index and,
 * for each source row i of the judgment's prepared input in typed order, its typed key E and its
 * equal group, or -1 for a miss. The hits of row i are the G positions
 * positions[starts[i]..starts[i + 1]), ascending. One record per site and judgment, q keys and
 * groups, q + 1 starts and one position per hit: O(q + h) beyond the shared index.
 */
export interface CorrelateFound {
  readonly index: ExistsIndex;
  readonly keys: readonly P[];
  readonly groups: Int32Array;
  readonly starts: Int32Array;
  readonly positions: Int32Array;
}

/** One rule session: one slot per site in the plan's flat order for the index of an exists or
 * correlate site. Keyed by session and site alone, never by plan, meter or syntax object. */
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

/** The outcome of one judgment, fresh on every call. */
export interface JudgmentFields {
  readonly disposition: RuleDisposition;
  /** The first true test, or null when the fallback acts. */
  readonly winner: number | null;
  /** Every test's Bool in test order. */
  readonly tests: boolean[];
  /** Group entries supplied. */
  readonly entries: number;
}

/** One site of one test: its Bool and its satisfying indices in input order, group entries for a
 * matching site, typed source rows for a pointer site, zero-based positions in G for an exists site
 * and source rows with a satisfying combination for a correlate site (judgmentSiteKind tells which;
 * judgmentExists and judgmentCorrelate add the keys, complete groups and combinations). */
export interface SiteFields {
  readonly matched: boolean;
  readonly witnesses: number[];
}

/**
 * Judges one ordered pair under a bound rule (docs/alg2/3-30-matching.md, items 5 and 6, and
 * docs/alg2/3-32-endpoints.md, "Judge a supplied pair"). The pair must be a checked Value of exactly
 * the rule's resolved pair type, even for fields no test evaluates. Each present header's ref must
 * be its own endpoint; source and target are never compared with each other. None and an empty
 * signer set are ordinary values. The caller supplies complete, verified evidence: no body or
 * proof is checked here. The group is a nonempty array of checked Pointer
 * Values, one per matching authored position across all stores, in strictly increasing position
 * order. Each entry's ref is the source, its target is Ref(target), its role is nonempty, its
 * context is None or nonempty Text, and its position is an integer from 0 to MAX_GROUP_POSITION.
 * More than MAX_GROUP_ENTRIES entries stop before any is read. The whole group is checked before
 * anything runs; a fault throws TypeError. Then for each test in order, each matching predicate
 * runs once on every entry and each exists site runs as existsSite describes, in tree order, then E
 * runs once. Every test runs. The first true test selects its disposition, or the fallback acts.
 * Each call is a fresh rule session: an exists index is built on the site's first visit and kept
 * only by this judgment (docs/alg2/3-37-earlier-rows.md). One fresh allowance per call of steps,
 * comparison components and arithmetic units, shared by every key, sort, lookup, predicate run and
 * every E. A stop throws ExecutionLimit with no judgment. Host errors propagate. A rule with a
 * pointer or correlate form throws Unimplemented right after the handle check: use judgeWithSource.
 */
export function judgeRule(
  rule: BoundRule,
  pair: Value,
  group: readonly Value[],
  meter: RuleWork = new RuleWork(),
  limits: RuleLimits = RULE_LIMITS,
): RuleJudgment {
  const bound = openBound(rule);
  // This call has no source input. A rule with a pointer or correlate site stops before the meter, the limits,
  // the pair or the group is read (docs/alg2/3-35-source-pointers.md).
  refusePointers(bound);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  return judgeResolved(bound, rule, pair, group, meter, ruleBudget(limits), null, newSession(bound.plan));
}

/** The older entry points have no source input: a rule needing one stops with Unimplemented. */
export function refusePointers(bound: Bound): void {
  if (bound.plan.pointers) {
    throw new Unimplemented("a rule with a pointer or correlate form needs a prepared source input: use judgeWithSource");
  }
}

/**
 * Judges one ordered pair as judgeRule does, with a prepared pointers(source) input
 * (docs/alg2/3-35-source-pointers.md, items 4 to 6). Pass the input exactly when the rule has a
 * pointer or correlate site, hidden ones included, and null otherwise: a missing or extra input is
 * TypeError.
 * Checks, in order: the rule handle, the meter, the limits, the input handle, the pair with its
 * headers, the input's Ref against pair.source (even for an empty input), then the whole nonempty
 * incoming group in increasing authored position order, even with no matching site. Nothing runs
 * before every check passes. Neither input is filled from the other or compared with it.
 *
 * Then for each test in order, every site of the four kinds runs in tree order. A matching site runs
 * its predicate on {p, pair} for every group entry, a pointer site for every source row in typed row
 * order, p bound to the row's Pointer. An exists site runs as existsSite describes. A correlate site
 * runs as correlateSite describes: for every source row its key E on {p, pair}, a lookup in the
 * site's index of G, and its predicate on {g, p, pair} for every member of the equal group. Every
 * satisfying index or combination is kept. An empty input or relation gives false and no hits. Then
 * E runs, reading only whether each site has a hit. Every test runs. Each call is a fresh rule
 * session. One fresh allowance per call of steps, comparison components and arithmetic units covers
 * every key, sort, lookup, predicate run of every kind and every E. A stop throws ExecutionLimit with
 * no judgment. Host errors propagate.
 */
export function judgeWithSource(
  rule: BoundRule,
  pair: Value,
  group: readonly Value[],
  source: SourcePointers | null,
  meter: RuleWork = new RuleWork(),
  limits: RuleLimits = RULE_LIMITS,
): RuleJudgment {
  const bound = openBound(rule);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  return judgeResolved(bound, rule, pair, group, meter, ruleBudget(limits), source, newSession(bound.plan));
}

// Both supplied pairs and pairs built during traversal must pass the same header and group checks.
export function judgeResolved(
  bound: Bound, rule: BoundRule, pair: Value, group: readonly Value[], meter: RuleWork, budget: RunBudget,
  source: SourcePointers | null, session: RuleSession,
): RuleJudgment {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  if (bound.plan.pointers !== (source !== null)) {
    throw new TypeError("supply a prepared source input exactly when the rule has a pointer or correlate form");
  }
  const s = source === null ? null : openSource(source);
  const p = open(pair);
  const shape = bound.plan.shape;
  if (!typeEqual(vm, shape.ty, p.type)) throw new TypeError("the pair must have exactly the rule's resolved pair type");
  // Each present header names its own endpoint. Source and target are never compared here.
  const fields = p.payload as readonly P[];
  for (const [at, end] of [[shape.sourceHeader, 0], [shape.targetHeader, shape.target]] as const) {
    if (at < 0 || fields[at] === NONE) continue;
    RuleWork.header(meter);
    const header = (fields[at] as Some).some as readonly P[];
    if (element(vm, REF, header[HEADER_REF]!, fields[end]!) !== 0) {
      throw new TypeError(`the ${ENDPOINTS[end === 0 ? 0 : 2]} ref is not the pair's ${end === 0 ? "source" : "target"}`);
    }
  }
  // The prepared input answers pointers(n) for exactly n = pair.source, even when it is empty.
  if (s !== null && element(vm, REF, s.address, fields[0]!) !== 0) {
    throw new TypeError("the source input is for another Ref than the pair's source");
  }
  return judgeGroup(bound, rule, pair, group, meter, budget, session, source, s);
}

// An incoming group determines its own pair. Standalone callers supply a pair to check against.
// Both paths check every entry before running a test. Validation never spends the expression budget.
export function judgeGroup(
  bound: Bound, rule: BoundRule, supplied: Value | null, group: unknown, meter: RuleWork, budget: RunBudget,
  session: RuleSession, source: SourcePointers | null = null, s: SourceState | null = null,
): RuleJudgment {
  const vm = ExpressionWork.valueMeter(RuleWork.expressionMeter(meter));
  const { pair, values, payloads } = readGroup(vm, meter, supplied, bound.plan.shape, group);
  const rows = s === null ? null : s.pointers;
  const { outcomes, winner, hits, exists } = judge(bound.plan, bound.params, open(pair).payload, payloads, rows, meter, budget, session);
  return makeJudgment(Object.freeze({ bound, rule, pair, group: values, source, outcomes, winner, hits, exists }));
}

/** Read and check the whole group once. Each entry is read once and kept as the caller's Value. */
function readGroup(
  vm: ValueWork,
  meter: RuleWork,
  pair: Value | null,
  shape: PairShape,
  group: unknown,
): { pair: Value; values: readonly Value[]; payloads: readonly (readonly P[])[] } {
  if (!Array.isArray(group)) throw new TypeError("the group must be an array of Pointer Values");
  const count: unknown = group.length;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) throw new TypeError("invalid array length");
  if (count > MAX_GROUP_ENTRIES) throw new ExecutionLimit(`a group exceeds ${MAX_GROUP_ENTRIES} entries`);
  if (count === 0) throw new TypeError("a matching group has at least one entry");
  // Source and target by their actual payload positions in the resolved pair.
  let endpoints: readonly P[] | null = null;
  if (pair !== null) {
    const fields = open(pair).payload as readonly P[];
    const target = fields[shape.target];
    // A wrong offset could send an Option or a signer set to the octet comparator.
    if (!isUint8Array(target)) throw new Error("the resolved target position must hold a Ref");
    endpoints = Object.freeze([fields[0]!, target]);
  }
  const values: Value[] = [];
  const payloads: (readonly P[])[] = [];
  let last = -1;
  for (let i = 0; i < count; i += 1) {
    if (!Object.hasOwn(group, i)) throw new TypeError("a group entry is missing");
    const entry: unknown = group[i];
    RuleWork.entry(meter);
    const e = open(entry);
    if (!typeEqual(vm, POINTER_TY, e.type)) throw new TypeError("a group entry must be a Pointer");
    const [context, position, ref, role, at] = e.payload as readonly P[];
    const t = at as Tgt;
    if (endpoints === null) {
      if (t.v !== REF_VARIANT) throw new TypeError("a correction must target a Ref");
      // Only an endpoint-free rule reaches here: startRule refuses any other.
      endpoints = Object.freeze([ref!, t.p]);
      pair = construct(shape.ty, endpoints);
    }
    if (element(vm, REF, ref!, endpoints[0]!) !== 0) throw new TypeError("a group entry is not from the pair's source");
    if (t.v !== REF_VARIANT || element(vm, REF, t.p, endpoints[1]!) !== 0) {
      throw new TypeError("a group entry does not target Ref(target)");
    }
    if (role === "") throw new TypeError("a group entry has an empty role");
    if (context !== NONE && (context as Some).some === "") throw new TypeError("a group entry has Some empty context");
    const n = position as Num;
    if (n.d !== 1n || n.n < 0n || n.n > BigInt(MAX_GROUP_POSITION)) {
      throw new TypeError(`a group position is not an integer from 0 to ${MAX_GROUP_POSITION}`);
    }
    const z = Number(n.n);
    if (z <= last) throw new TypeError("group positions must strictly increase");
    last = z;
    values.push(entry as Value);
    payloads.push(e.payload as readonly P[]);
  }
  return { pair: pair!, values: Object.freeze(values), payloads };
}

/**
 * The tests of one judgment under the caller's allowances. Each environment borrows the entry's
 * and the pair's checked payloads. Only actual hits are stored. A later instruction can pass its
 * own shared budget here, and its session, whose relation indexes outlive this judgment.
 */
export function judge(
  plan: RulePlan,
  params: readonly P[],
  pair: P,
  entries: readonly (readonly P[])[],
  sources: readonly (readonly P[])[] | null,
  meter: RuleWork,
  budget: RunBudget,
  session: RuleSession,
  counts?: CalculationVisitHooks["counts"],
): {
  outcomes: readonly boolean[]; winner: number; hits: readonly (readonly number[])[];
  exists: readonly (ExistsFound | CorrelateFound | null)[];
} {
  const xm = RuleWork.expressionMeter(meter);
  // One environment per group entry and one per source row, each built once per judgment and
  // shared by every site of its kind. A pointer site never sees the group, nor a matching site
  // the source rows. An exists site builds its own environment for each member of its group. A
  // correlate site evaluates E on the shared source row environments and builds one {g, p, pair}
  // for each combination it tests.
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
        const found = existsSite(site, k, params, pair, meter, budget, session);
        RuleWork.sites(meter, 1);
        hits.push(found.hits);
        exists.push(found.found);
        matches.push(found.hits.length > 0);
        continue;
      }
      if (site.kind === CORRELATE_SITE) {
        if (rows === null) throw new Error("a correlate site runs only with a checked source input");
        const found = correlateSite(site, k, params, pair, rows, meter, budget, session);
        RuleWork.sites(meter, 1);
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
        RuleWork.run(meter);
        if (pointer && counts) counts.pointerRuns++;
        const env: Env = { row: domain[i], params, locals: [], xm, budget, arithmetic: budget };
        if (evaluate(env, site.predicate) === true) {
          found.push(i);
          RuleWork.hit(meter);
          if (pointer && counts) counts.pointerHits++;
        }
      }
      RuleWork.sites(meter, 1);
      hits.push(Object.freeze(found));
      exists.push(null);
      matches.push(found.length > 0);
    }
    RuleWork.test(meter);
    const env: Env = { row: pair, params, locals: [], xm, budget, arithmetic: budget, matches };
    const outcome = evaluate(env, plan.roots[t]!) === true;
    outcomes.push(outcome);
    if (outcome && winner < 0) winner = t;
  }
  return { outcomes: Object.freeze(outcomes), winner, hits: Object.freeze(hits), exists: Object.freeze(exists) };
}

/**
 * One visit of one exists site (docs/alg2/3-37-earlier-rows.md, "Run and explain", items 2 and 3).
 * E runs once on the pair. On the site's first visit in this session F runs once on every row of G
 * in typed order and the rows are grouped by key with the stable merge sort and grouping of 3.6.
 * Then E's key is looked up by binary search under full typed equality. The predicate runs once on
 * every member of the equal group in G order, after a hit too, and on no other row, each on a fresh
 * record {g, pair}. Every expression, sort, grouping and lookup draws on the caller's allowances.
 */
function existsSite(
  site: Site, k: number, params: readonly P[], pair: P, meter: RuleWork, budget: RunBudget, session: RuleSession,
): { hits: readonly number[]; found: ExistsFound } {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = site.left!.ty;
  const compared = () => RuleWork.keyComparison(meter);
  RuleWork.visit(meter);
  const key = evaluate({ row: pair, params, locals: [], xm, budget, arithmetic: budget }, site.left!);
  const index = session.indexes[k] ?? buildIndex(site, k, params, meter, budget, session);
  const group = findGroup(vm, keyTy, index.groupKeys, key, budget, compared);
  RuleWork.lookup(meter);
  const hits: number[] = [];
  if (group >= 0) {
    for (let s = index.starts[group]!; s < index.starts[group + 1]!; s += 1) {
      const position = index.sorted[s]!;
      RuleWork.run(meter);
      const env: Env = { row: Object.freeze<P[]>([index.rows[position]!, pair]), params, locals: [], xm, budget, arithmetic: budget };
      if (evaluate(env, site.predicate) === true) {
        hits.push(position);
        RuleWork.hit(meter);
        RuleWork.positions(meter, 1);
      }
    }
  }
  return { hits: Object.freeze(hits), found: Object.freeze({ index, key, group }) };
}

/**
 * The index of one exists or correlate site, built once per session: F runs once on every row of G
 * in typed order, then the stable merge sort and grouping of 3.6 order the keys. Every expression
 * and comparison draws on the caller's allowances. An empty G gives an empty index with no work.
 */
function buildIndex(site: Site, k: number, params: readonly P[], meter: RuleWork, budget: RunBudget, session: RuleSession): ExistsIndex {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const rows = params[site.relation] as readonly P[];
  const keys: P[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    RuleWork.key(meter);
    keys.push(evaluate({ row: rows[i]!, params, locals: [], xm, budget, arithmetic: budget }, site.right!));
  }
  const groups = groupPositions(vm, site.left!.ty, keys, budget, () => RuleWork.keyComparison(meter));
  // One write per row, outside the counters: the group number of each G position.
  const groupOf = new Int32Array(rows.length);
  for (let g = 0; g + 1 < groups.starts.length; g += 1) {
    for (let s = groups.starts[g]!; s < groups.starts[g + 1]!; s += 1) groupOf[groups.sorted[s]!] = g;
  }
  const index: ExistsIndex = Object.freeze({ rows, keys: Object.freeze(keys), ...groups, groupOf });
  session.indexes[k] = index;
  RuleWork.index(meter, groups.groupKeys.length, rows.length);
  return index;
}

/**
 * One visit of one correlate site (docs/alg2/3-38-correlate.md, "One decision over all
 * combinations", items 2 and 3). For each source row i in the prepared input's typed order, E runs
 * once on {p, pair}. If the session has no index for this site yet, it is built right after the
 * first E, or after the loop when the input is empty. Then E's key is looked up by binary search
 * under full typed equality, and the predicate runs on {g, p, pair} for every member j of the equal
 * group in G order, after a hit too, and on no other combination. Each three-field environment is
 * built for one test and dropped. Storage grows only with charged work: one key, one group and one
 * start per source row and one position per hit. Every expression, sort, grouping and lookup draws
 * on the caller's allowances.
 */
function correlateSite(
  site: Site, k: number, params: readonly P[], pair: P, sources: readonly P[], meter: RuleWork, budget: RunBudget,
  session: RuleSession,
): { witnesses: readonly number[]; found: CorrelateFound } {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = site.left!.ty;
  const compared = () => RuleWork.keyComparison(meter);
  RuleWork.visit(meter);
  let index = session.indexes[k];
  const q = sources.length;
  const keys: P[] = [];
  const groups = new Int32Array(q);
  const starts = new Int32Array(q + 1);
  const positions: number[] = [];
  const witnesses: number[] = [];
  for (let i = 0; i < q; i += 1) {
    const env = sources[i]! as readonly P[];
    const key = evaluate({ row: env, params, locals: [], xm, budget, arithmetic: budget }, site.left!);
    keys.push(key);
    if (index === undefined) index = buildIndex(site, k, params, meter, budget, session);
    const group = findGroup(vm, keyTy, index.groupKeys, key, budget, compared);
    RuleWork.lookup(meter);
    groups[i] = group;
    const before = positions.length;
    if (group >= 0) {
      for (let s = index.starts[group]!; s < index.starts[group + 1]!; s += 1) {
        const position = index.sorted[s]!;
        RuleWork.run(meter);
        const row: P = Object.freeze<P[]>([index.rows[position]!, env[0]!, pair]);
        if (evaluate({ row, params, locals: [], xm, budget, arithmetic: budget }, site.predicate) === true) {
          positions.push(position);
          RuleWork.hit(meter);
          RuleWork.positions(meter, 1);
        }
      }
    }
    starts[i + 1] = positions.length;
    if (positions.length > before) witnesses.push(i);
  }
  if (index === undefined) index = buildIndex(site, k, params, meter, budget, session);
  return {
    witnesses: Object.freeze(witnesses),
    found: Object.freeze({ index, keys: Object.freeze(keys), groups, starts, positions: Int32Array.from(positions) }),
  };
}

export function inspectJudgment(judgment: RuleJudgment): JudgmentFields {
  const j = openJudgment(judgment);
  return {
    disposition: judgmentDisposition(judgment),
    winner: j.winner < 0 ? null : j.winner,
    tests: [...j.outcomes],
    entries: j.group.length,
  };
}

/** One test's Bool, without reading any other test. */
export function judgmentTest(judgment: RuleJudgment, test: number): boolean {
  return at(openJudgment(judgment).outcomes, test);
}

/**
 * One site's Bool and witnesses, by test and zero-based site of any of the four kinds in tree order:
 * satisfying group entries for a matching site, satisfying source rows for a pointer site, satisfying
 * G positions for an exists site and, for a correlate site, each source row with at least one
 * satisfying combination, once in ascending order (judgmentCorrelate lists every combination).
 */
export function judgmentSite(judgment: RuleJudgment, test: number, site: number): SiteFields {
  const { hits } = judgedSite(judgment, test, site);
  return { matched: hits.length > 0, witnesses: [...hits] };
}

/** One site with what the judgment kept there, read by direct index. Bad positions throw RangeError. */
function judgedSite(judgment: RuleJudgment, test: number, site: number) {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const x = at(at(plan.sites, test), site);
  const flat = plan.base[test]! + site;
  return { j, plan, x, found: j.exists[flat]!, hits: j.hits[flat]! };
}

/** The positions in G of one complete equal group, ascending. A miss, -1, has none. */
function groupRows(index: ExistsIndex, group: number): number[] {
  return group < 0 ? [] : index.sorted.slice(index.starts[group]!, index.starts[group + 1]!);
}

/** What one exists site of a judgment found. Fresh on every call: the lists are copies. */
export interface ExistsFields {
  /** The declared relation by name and by position among the declarations in name order. A program
   * rule's exists operand has the empty name and position -1 (ruleOperand). */
  readonly relation: string;
  readonly position: number;
  /** The caller's bound Value of that relation, unchanged. */
  readonly rows: Value;
  /** The typed key E of this judgment's pair, kept on a miss. */
  readonly key: Value;
  /** The zero-based positions in G of the complete group of rows whose key F equals key, in G
   * order, and the positions among them whose predicate held, in the same order. */
  readonly group: number[];
  readonly hits: number[];
}

/**
 * One exists site of a judgment by test and zero-based site of any kind in tree order
 * (docs/alg2/3-37-earlier-rows.md, "Run and explain", item 4), or null for a site of another kind.
 * Reads what the judgment retained by direct index: no rescan, evaluation or callback. Bad positions
 * throw RangeError and a forged judgment TypeError.
 */
export function judgmentExists(judgment: RuleJudgment, test: number, site: number): ExistsFields | null {
  const { j, plan, x, found, hits } = judgedSite(judgment, test, site);
  if (x.kind !== EXISTS_SITE) return null;
  const { index, key, group } = found as ExistsFound;
  const g = siteRelation(plan, x.relation);
  return {
    relation: g.name,
    position: g.position,
    rows: boundRelation(j.bound, x.relation),
    key: construct(x.left!.ty, key),
    group: groupRows(index, group),
    hits: [...hits],
  };
}

/**
 * One row of an exists site's relation by zero-based position in G, hit, miss or never requested:
 * the original row and its typed key F as this judgment's session computed it. A position outside G
 * throws RangeError; a site of another kind TypeError.
 */
export function judgmentExistsRow(
  judgment: RuleJudgment, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  return relationRow(judgment, test, site, position, EXISTS_SITE);
}

function relationRow(
  judgment: RuleJudgment, test: number, site: number, position: number, kind: number,
): { readonly row: Value; readonly key: Value } {
  const { plan, x, found } = judgedSite(judgment, test, site);
  if (x.kind !== kind) throw new TypeError(`that site is not ${kind === EXISTS_SITE ? "an exists" : "a correlate"} site`);
  const { index } = found;
  const row = at(index.rows, position);
  const rowTy = siteRelation(plan, x.relation).row;
  return { row: construct(rowTy, row), key: construct(x.left!.ty, index.keys[position]!) };
}

/** What one correlate site of a judgment found. Fresh on every call: the list is a copy. */
export interface CorrelateFields {
  /** The declared relation G by name and by position among the declarations in name order. A program
   * rule's correlate operand has the empty name and position -1 (ruleCorrelateOperand). */
  readonly relation: string;
  readonly position: number;
  /** The caller's bound Value of G, unchanged. */
  readonly rows: Value;
  /** The prepared pointers(source) input whose typed rows the source indices address. */
  readonly source: SourcePointers;
  /** Input sizes: source rows and rows of G. */
  readonly sources: number;
  readonly size: number;
  /** Every satisfying combination [i, j] in i then j order: i a source row, j a zero-based position
   * in G. Neither counts copies in stores or offsets within a group. */
  readonly combinations: [number, number][];
}

/**
 * One correlate site of a judgment by test and zero-based site of any kind in tree order
 * (docs/alg2/3-38-correlate.md, "Evidence a reader can inspect"), or null for a site of another kind.
 * Reads what the judgment retained by direct index: no rescan, evaluation or callback. Bad positions
 * throw RangeError and a forged judgment TypeError.
 */
export function judgmentCorrelate(judgment: RuleJudgment, test: number, site: number): CorrelateFields | null {
  const { j, plan, x, found: kept, hits } = judgedSite(judgment, test, site);
  if (x.kind !== CORRELATE_SITE) return null;
  const found = kept as CorrelateFound;
  const combinations: [number, number][] = [];
  // The stored witnesses skip every miss and every group with no hits.
  for (const i of hits) {
    for (let y = found.starts[i]!; y < found.starts[i + 1]!; y += 1) combinations.push([i, found.positions[y]!]);
  }
  const g = siteRelation(plan, x.relation);
  return {
    relation: g.name,
    position: g.position,
    rows: boundRelation(j.bound, x.relation),
    source: j.source!,
    sources: found.keys.length,
    size: found.index.rows.length,
    combinations,
  };
}

/** What one source row of a correlate site found. Fresh on every call: the lists are copies. */
export interface CorrelatePointerFields {
  /** The typed key E of this source row and pair, kept on a miss. */
  readonly key: Value;
  /** The zero-based G positions of the complete group whose key F equals key, in G order, and the
   * positions among them whose predicate held on this row, in the same order. */
  readonly group: number[];
  readonly hits: number[];
}

/**
 * One source row i of one correlate site of a judgment, by zero-based typed row index of the
 * judgment's prepared input, hit or miss. Copies only this row's lists. A row outside the input
 * throws RangeError; a site of another kind TypeError.
 */
export function judgmentCorrelatePointer(judgment: RuleJudgment, test: number, site: number, index: number): CorrelatePointerFields {
  const { x, found: kept } = judgedSite(judgment, test, site);
  if (x.kind !== CORRELATE_SITE) throw new TypeError("that site is not a correlate site");
  const found = kept as CorrelateFound;
  const key = at(found.keys, index);
  return {
    key: construct(x.left!.ty, key),
    group: groupRows(found.index, found.groups[index]!),
    hits: Array.from(found.positions.subarray(found.starts[index]!, found.starts[index + 1]!)),
  };
}

/**
 * One row of a correlate site's relation by zero-based position in G, hit, miss or never requested:
 * the original row and its typed key F as this judgment's session computed it. A position outside G
 * throws RangeError; a site of another kind TypeError.
 */
export function judgmentCorrelateRow(
  judgment: RuleJudgment, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  return relationRow(judgment, test, site, position, CORRELATE_SITE);
}

/** The supplied Pointer Value at one group index, hit or miss. */
export function judgmentEntry(judgment: RuleJudgment, index: number): Value {
  return at(openJudgment(judgment).group, index);
}

/** The kind of one site by test and zero-based site in tree order, read from the plan. */
export function judgmentSiteKind(judgment: RuleJudgment, test: number, site: number): SiteKind {
  return siteKind(openJudgment(judgment).bound.plan, test, site);
}

/** The prepared source input this judgment used, or null when its rule has no pointer or correlate site. */
export function judgmentSource(judgment: RuleJudgment): SourcePointers | null {
  return openJudgment(judgment).source;
}

/** The supplied pair Value. */
export function judgmentPair(judgment: RuleJudgment): Value {
  return openJudgment(judgment).pair;
}

/** The bound rule this judgment used: its plan and, through ruleParameter, its Values. */
export function judgmentRule(judgment: RuleJudgment): BoundRule {
  return openJudgment(judgment).rule;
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
  /** Charge grouping as it happens, even when insertion or a later judgment stops; pairNodes sums
   * the expanded nodes of every assembled pair, a shared field counted at each appearance. */
  readonly counts: {
    members: number; contributors: number; groupComparisons: number; pairNodes: number;
    pointerRuns: number; pointerHits: number;
  };
  /** The distinct members one group may hold, checked before each insertion. */
  readonly members: number;
  /** The expanded nodes one resolved pair may have, checked after assembly and before judgment. */
  readonly pairNodes: number;
  /** Called before each new pair is inserted, in first source encounter order. */
  pair(): void;
  /**
   * Called once per pair in encounter order, before its assembly, only for a rule selecting an
   * endpoint field (docs/alg2/4-14-endpoints.md): one Value per selected field in field order
   * (sourceHeader, sourceSigners, targetHeader, targetSigners), null for an unselected one.
   */
  fields(index: number, source: Uint8Array): readonly (Value | null)[];
  /**
   * Called once per pair in encounter order, after its assembly and size check and before its
   * judgment, for a rule with a pointer or correlate site. Returns the rows of the caller's
   * one pointers(source) read, from projectCalculationSource.
   */
  source(index: number, source: Uint8Array): CalculationSource;
  /** Called after each judgment, in encounter order, before the next pair is judged. */
  decided(pair: CalculationPair, index: number): void;
}
