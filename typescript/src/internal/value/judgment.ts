// Pair judgment under a bound correction rule: spec/alg2/08-discovery.md §§3–4.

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

export interface SiteFields {
  readonly matched: boolean;
  readonly witnesses: number[];
}

export function judgeRule(
  rule: BoundRule,
  pair: Value,
  group: readonly Value[],
  meter: RuleWork = new RuleWork(),
  limits: RuleLimits = RULE_LIMITS,
): RuleJudgment {
  const bound = openBound(rule);
  refusePointers(bound);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  return judgeResolved(bound, rule, pair, group, meter, ruleBudget(limits), null, newSession(bound.plan));
}

/** Entries without a source input stop with Unimplemented if the rule requires one. */
export function refusePointers(bound: Bound): void {
  if (bound.plan.pointers) {
    throw new Unimplemented("a rule with a pointer or correlate form needs a prepared source input: use judgeWithSource");
  }
}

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
  const groupOf = new Int32Array(rows.length);
  for (let g = 0; g + 1 < groups.starts.length; g += 1) {
    for (let s = groups.starts[g]!; s < groups.starts[g + 1]!; s += 1) groupOf[groups.sorted[s]!] = g;
  }
  const index: ExistsIndex = Object.freeze({ rows, keys: Object.freeze(keys), ...groups, groupOf });
  session.indexes[k] = index;
  RuleWork.index(meter, groups.groupKeys.length, rows.length);
  return index;
}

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
  fields(index: number, source: Uint8Array): readonly (Value | null)[];
  source(index: number, source: Uint8Array): CalculationSource;
  /** Called after each judgment, in encounter order, before the next pair is judged. */
  decided(pair: CalculationPair, index: number): void;
}
