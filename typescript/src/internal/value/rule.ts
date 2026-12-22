// Checks and binds one correction rule: spec/alg2/08-discovery.md §§3–4.

import { MAX_POINTERS } from "../../assertion.ts";
import { ExecutionLimit, Unimplemented, Work } from "../../restricted.ts";
import {
  MAX_ARITHMETIC_UNITS, MAX_NODES, MAX_OPERATION_COMPONENTS, MAX_OPERATION_STEPS, RULE_LIMITS,
} from "../limits.ts";
import {
  isChecked, open, type P, SCALARS, SET, type Ty, typeNodes, Value, type ValueType,
} from "./rep.ts";
import { ExpressionWork, ValueWork } from "./work.ts";
import { MAX_CONVERSION_OCTETS, type RunBudget } from "./budget.ts";
import { typeEqual } from "./order.ts";
import { Build, checkType, Invalid } from "./construct.ts";
import { at, showType } from "./inspect.ts";
import { BOOL, D_REF, HEADER_TY, optionOf, PAIR_TY, POINTER_TY, recordTy } from "./types.ts";
import {
  type Binding, CORRELATE_SITE, type Declarations, EXISTS_SITE, MATCHING_SITE, type Node,
  openContext, openProgramType, type ParameterDeclaration, POINTER_SITE, type ProgramContext,
  type ProgramDeclaration, type ProgramState, type ProgramType, type Site, SITE_KINDS,
  type SiteKind, X_PARAM,
} from "./plan.ts";
import {
  CheckedTypeInput, Compile, compile, declarations, ENDPOINTS, isRowType, MAX_EXPRESSION_LEVELS,
  MAX_EXPRESSION_OCCURRENCES, type Snap,
} from "./expression.ts";
import { placeBindings, readBindings } from "./evaluate.ts";

// ---------------------------------------------------------------------------------------------
// One correction rule on a supplied matching group: spec/alg2/08-discovery.md §§3–4, 11 §4 and
// 10 §2 under docs/alg2/3-30-matching.md, and on supplied headers and signer sets under
// docs/alg2/3-32-endpoints.md.
//
// checkRule checks [tests, fallback] once against parameter declarations, with no data. It first
// resolves the pair type of the whole rule from explicit endpoint selections: source and target,
// plus each of sourceHeader, sourceSigners, targetHeader and targetSigners that some test or
// predicate selects directly on the pair. Each test E is a Bool on that pair record, and may use
// ["matching", predicate] wherever a Bool can occur. A predicate is a Bool on {p Pointer, pair}.
// ["pointer", predicate] has the same environment and runs on the rows of a prepared pointers(source)
// input (docs/alg2/3-35-source-pointers.md). bindRule binds the checked plan to checked Values
// once. Both judgment calls check the whole incoming group. judgeWithSource also takes the
// prepared input when needed. judgeRule and the traversals refuse rules that require it.
// Before each test, run every predicate on its own input and retain all satisfying indices.
// Each reached site reads whether its list is nonempty. Run every test, even after a winner.
// Retain the bound rule, pair, inputs, test outcomes, winner or fallback and witnesses.

/** The three dispositions of a correction rule (08 §3). */
export type RuleDisposition = "ignore" | "dispute" | "suppress";
const RULE_DISPOSITIONS: readonly RuleDisposition[] = Object.freeze(["ignore", "dispute", "suppress"]);
/** Tests of one rule and entries of one supplied group, inclusive. */
export const MAX_RULE_TESTS = MAX_EXPRESSION_OCCURRENCES;
export const MAX_GROUP_ENTRIES = MAX_POINTERS;
/** The largest authored position: one below the local body ceiling of 65,536 pointers. */
export const MAX_GROUP_POSITION = MAX_POINTERS - 1;
export const ENDPOINT_TYPES: readonly Ty[] = Object.freeze([
  optionOf(HEADER_TY), Object.freeze({ k: SET, of: SCALARS[7]! }), optionOf(HEADER_TY), Object.freeze({ k: SET, of: SCALARS[7]! }),
]);

/** The fixed shape of one of the sixteen pair types (11 §4): its record, the rule predicate's
 * current row {p Pointer, pair}, the selected endpoint names in field order and payload positions. */
export interface PairShape {
  /** Endpoint weights summed: sourceHeader 1, sourceSigners 2, targetHeader 4, targetSigners 8. */
  readonly mask: number;
  readonly ty: Ty;
  readonly env: Ty;
  readonly endpoints: readonly string[];
  /** Payload positions of target, sourceHeader and targetHeader, or -1 for an absent header. */
  readonly target: number;
  readonly sourceHeader: number;
  readonly targetHeader: number;
}

/** The sixteen pair shapes, each built once. Field order is Text order: source, sourceHeader,
 * sourceSigners, target, targetHeader, targetSigners. Internal: no declaration allowance. */
const PAIR_SHAPES: readonly PairShape[] = Object.freeze(Array.from({ length: 16 }, (_, mask): PairShape => {
  const names: string[] = ["source"];
  const types: Ty[] = [D_REF];
  const endpoints: string[] = [];
  let target = -1;
  let sourceHeader = -1;
  let targetHeader = -1;
  for (let e = 0; e < 4; e += 1) {
    if (e === 2) {
      target = names.length;
      names.push("target");
      types.push(D_REF);
    }
    if ((mask & (1 << e)) === 0) continue;
    if (e === 0) sourceHeader = names.length;
    if (e === 2) targetHeader = names.length;
    names.push(ENDPOINTS[e]!);
    types.push(ENDPOINT_TYPES[e]!);
    endpoints.push(ENDPOINTS[e]!);
  }
  const ty = mask === 0 ? PAIR_TY : recordTy(names, types);
  return Object.freeze({
    mask, ty, env: recordTy(["p", "pair"], [POINTER_TY, ty]), endpoints: Object.freeze(endpoints), target, sourceHeader, targetHeader,
  });
}));

/**
 * Counts for one phase of rule work, alongside the expression counts of `expressions`, which a
 * caller may share with other operations. Pass a fresh meter to each phase to see that phase alone.
 * The meter only accumulates: allowances are fresh in every call.
 */
export class RuleWork {
  readonly #expressions: ExpressionWork;
  #tests = 0;
  #sites = 0;
  #entries = 0;
  #runs = 0;
  #hits = 0;
  #resolved = 0;
  #headers = 0;
  #visits = 0;
  #keys = 0;
  #indexes = 0;
  #groups = 0;
  #lookups = 0;
  #keyComparisons = 0;
  #positions = 0;

  constructor(expressions: ExpressionWork = new ExpressionWork()) {
    // Check each private field now, even if a later bind refuses before doing any metered work.
    if (!(expressions instanceof ExpressionWork) || !Work.isWork(ValueWork.budget(ExpressionWork.valueMeter(expressions)))) {
      throw new TypeError("a RuleWork needs an ExpressionWork with genuine nested meters");
    }
    this.#expressions = expressions;
  }

  /** Expression occurrences checked and executed, lookups, nodes and arithmetic units. */
  get expressions() { return this.#expressions; }
  /** Tests read while checking, or tests whose expression ran while judging. */
  get tests() { return this.#tests; }
  /** Matching, pointer, exists and correlate forms checked, or sites whose predicate ran over its whole
   * input while judging: the group for matching, the source rows for pointer, the equal group for
   * exists and the equal group of every source row for correlate. */
  get sites() { return this.#sites; }
  /** Group entries read and validated. */
  get entries() { return this.#entries; }
  /** Predicate runs: one per matching site and group entry, one per pointer site and source row, one
   * per exists site and member of the group its key E found, and one per correlate combination tested:
   * a source row and a member of the group its key E found. */
  get predicateRuns() { return this.#runs; }
  /** Satisfying group, source or relation indices retained, summed over every site: one per
   * satisfying combination (i, j) at a correlate site. */
  get hits() { return this.#hits; }
  /** Syntax occurrences read by the resolution pass before typing, each shared input per
   * appearance (docs/alg2/3-32-endpoints.md). Typing counts its own checked occurrences. */
  get resolved() { return this.#resolved; }
  /** Present headers of a supplied pair checked against their own endpoint while validating. */
  get headers() { return this.#headers; }
  /** Visits of exists and correlate sites: one per site and judgment, hidden sites included
   * (docs/alg2/3-37-earlier-rows.md, 3-38-correlate.md). An exists visit evaluates its key E once, a
   * correlate visit once per source row. */
  get visits() { return this.#visits; }
  /** Evaluations of a key F: one per row of G when a session first visits the site. */
  get keys() { return this.#keys; }
  /** Indexes built: one per exists or correlate site per rule session that visits it. */
  get indexes() { return this.#indexes; }
  /** Groups of equal F keys formed in those indexes. */
  get groups() { return this.#groups; }
  /** Lookups of a key E in an index, hit or miss: one per exists visit, one per correlate source row. */
  get lookups() { return this.#lookups; }
  /** Whole-key comparisons outside expressions: the sort and grouping of each index and each lookup. */
  get keyComparisons() { return this.#keyComparisons; }
  /** G positions retained: one per row of each index built and one per hit of an exists or correlate
   * site. */
  get positions() { return this.#positions; }

  toJSON() {
    return {
      tests: this.#tests,
      sites: this.#sites,
      entries: this.#entries,
      predicateRuns: this.#runs,
      hits: this.#hits,
      resolved: this.#resolved,
      headers: this.#headers,
      visits: this.#visits,
      keys: this.#keys,
      indexes: this.#indexes,
      groups: this.#groups,
      lookups: this.#lookups,
      keyComparisons: this.#keyComparisons,
      positions: this.#positions,
      expressions: this.#expressions.toJSON(),
    };
  }

  static expressionMeter(m: RuleWork): ExpressionWork { return m.#expressions; }
  static test(m: RuleWork): void { m.#tests++; }
  static sites(m: RuleWork, n: number): void { m.#sites += n; }
  static entry(m: RuleWork): void { m.#entries++; }
  static run(m: RuleWork): void { m.#runs++; }
  static hit(m: RuleWork): void { m.#hits++; }
  static resolved(m: RuleWork): void { m.#resolved++; }
  static header(m: RuleWork): void { m.#headers++; }
  static visit(m: RuleWork): void { m.#visits++; }
  static key(m: RuleWork): void { m.#keys++; }
  static index(m: RuleWork, groups: number, positions: number): void {
    m.#indexes++;
    m.#groups += groups;
    m.#positions += positions;
  }
  static lookup(m: RuleWork): void { m.#lookups++; }
  static keyComparison(m: RuleWork): void { m.#keyComparisons++; }
  static positions(m: RuleWork, n: number): void { m.#positions += n; }
}

export type CheckRuleResult =
  | { readonly ok: true; readonly plan: CheckedRule }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type BindRuleResult =
  | { readonly ok: true; readonly rule: BoundRule }
  | { readonly ok: false; readonly reason: "invalid-binding" };

/** What a checked rule shows before any binding. Fresh on every call. */
export interface RuleFields {
  readonly tests: number;
  readonly dispositions: RuleDisposition[];
  readonly fallback: RuleDisposition;
  /** Matching, pointer, exists and correlate forms of each test, unreachable ones included. */
  readonly sites: number[];
  /** Whether any test has a matching form. A pointer form never sets it: see ruleNeeds. */
  readonly matching: boolean;
  /** The declared parameter names in name order: the positions of ruleParameter. */
  readonly parameters: string[];
}

export interface RulePlan {
  readonly decls: Declarations;
  /** Each test's E in test order. */
  readonly roots: readonly Node[];
  readonly dispositions: readonly RuleDisposition[];
  /** Each test's matching, pointer, exists and correlate sites in tree order. */
  readonly sites: readonly (readonly Site[])[];
  /** The first site of each test in the judgment's flat site array, then the total. */
  readonly base: readonly number[];
  /** The kind of each site in that flat order: MATCHING_SITE, POINTER_SITE, EXISTS_SITE or
   * CORRELATE_SITE. */
  readonly kinds: Uint8Array;
  /** Whether any site, reachable or not, is a matching form: the rule needs the incoming group. */
  readonly matching: boolean;
  /** Whether any site, reachable or not, is a pointer or correlate form: the rule needs
   * pointers(source). */
  readonly pointers: boolean;
  readonly fallback: RuleDisposition;
  /** The pair type resolved from the whole rule before typing. */
  readonly shape: PairShape;
  /** In a program rule (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md), the Set type of
   * each exists or correlate operand in one shared appearance order: test order, then tree order
   * within a test, repeats included. Appearance j is
   * bound after the declarations, at site relation decls.names.length + j, by bindProgramRule
   * alone, and has no name. Empty for a standalone rule. */
  readonly operands: readonly Ty[];
}

const checkedRule = Symbol("checked rule");
let makeRule: (plan: RulePlan) => CheckedRule;
export let openRule: (value: unknown) => RulePlan;

/** One checked correction rule with its declarations. Immutable and reusable across bindings. */
export class CheckedRule {
  readonly #plan: RulePlan;
  private constructor(token: typeof checkedRule, plan: RulePlan) {
    if (token !== checkedRule) throw new TypeError("use checkRule to construct a CheckedRule");
    this.#plan = plan;
    Object.freeze(this);
  }
  static {
    makeRule = (plan) => new CheckedRule(checkedRule, plan);
    openRule = (value) => {
      if (typeof value !== "object" || value === null || !(#plan in value)) {
        throw new TypeError("expected a CheckedRule from checkRule");
      }
      return (value as CheckedRule).#plan;
    };
  }
}

/** A primitive Text ignore, dispute or suppress. */
function ruleDisposition(b: Build, x: unknown): RuleDisposition {
  if (typeof x !== "string") throw new Invalid();
  const at = RULE_DISPOSITIONS.indexOf(b.text(x) as RuleDisposition);
  if (at < 0) throw new Invalid();
  return RULE_DISPOSITIONS[at]!;
}

/**
 * Checks one rule [tests, fallback] (docs/alg2/3-30-matching.md, "Check once, bind, then judge", and
 * docs/alg2/3-32-endpoints.md, "One pair type before checking expressions"). The declarations come
 * first, as for checkExpression. Then one resolution pass reads the rule once per appearance into a
 * private snapshot: each test [E, disposition] left to right, E before its disposition, then the
 * fallback. It inspects every test, arm and predicate, checks shapes, levels and occurrence counts,
 * reads and checks each type supplied to `none`, and throws Unimplemented at an earlier-instruction
 * operand of exists or correlate; no expression form is deferred (docs/alg2/3-58-bytes.md). It collects every explicit
 * endpoint selection: field(row, name) in a test or in the key E of an exists form, and
 * field(field(row, "pair"), name) inside any predicate and in the key E of a correlate form. The key
 * F of either form selects none. Those fields join source and target in the pair type of the whole
 * rule (11 §4). Then typing checks each test's E from the snapshot in test order: Bool on that pair,
 * each matching or pointer predicate Bool on {p Pointer, pair}; for exists, E on the pair, F on a
 * row of its relation with exactly E's type, and the predicate Bool on {g, pair}
 * (docs/alg2/3-37-earlier-rows.md); for correlate, E on {p, pair}, F the same and the predicate Bool
 * on {g, p, pair} (docs/alg2/3-38-correlate.md). No syntax is read twice.
 * One allowance per rule of MAX_EXPRESSION_OCCURRENCES occurrences,
 * MAX_DECLARATION_NODES declaration nodes and MAX_CHECK_VISITS structural visits. Internal row types
 * draw on none. Each form counts one level and each of its expressions begins at the next level,
 * under MAX_EXPRESSION_LEVELS from each E at one. The relation operand of exists or correlate is no
 * occurrence.
 * More than MAX_RULE_TESTS tests stop before any is read. A fault gives invalid-program. Local
 * limits throw ExecutionLimit. Host errors propagate. Nothing executes.
 */
export function checkRule(
  rule: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: RuleWork = new RuleWork(),
): CheckRuleResult {
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  return checkRuleIn(rule, parameters, meter, undefined);
}

/**
 * checkRule for the rule item of one correct instruction of a program (docs/alg2/3-46-handoff.md,
 * "Check the instruction from bytes", items 2 and 3). The caller declares only the program's value
 * parameters, as checked program types. The same two passes read the decoded tree: the resolution
 * pass decodes each embedded literal pair and reads each `none` type item when it reaches them,
 * once, through the program's resolvers; typing then works from that snapshot. A binder also
 * avoids the program's whole namespace, later declarations included. At an exists or correlate form
 * in a test (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md) the pass checks its arity,
 * then resolves A once through
 * `operand`, the program's resolver of a relation parameter or an earlier result by exact label,
 * then reads E, F and the predicate; the resolved Set type occupies its expanded size in the
 * declaration allowance, and the appearance is bound later by bindProgramRule after the value
 * parameters, under no name. Without a resolver either form stops locally with Unimplemented
 * before reading its operands. A fault the pass already
 * found wins; a type error that only typing could find is not yet checked. The four forms nested
 * inside a correction form, and every other fault, give invalid-program.
 */
export function checkProgramRule(
  rule: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: RuleWork,
  operand?: (A: unknown) => ProgramType | null,
): CheckRuleResult {
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  if (operand !== undefined && typeof operand !== "function") throw new TypeError("the operand resolver must be a function");
  return checkRuleIn(rule, parameters, meter, openContext(context), operand);
}

function checkRuleIn(
  rule: unknown, parameters: unknown, meter: RuleWork, context: ProgramState | undefined,
  operand?: (A: unknown) => ProgramType | null,
): CheckRuleResult {
  const xm = RuleWork.expressionMeter(meter);
  const b = new Build(ExpressionWork.valueMeter(xm));
  try {
    const decls = declarations(b, xm, parameters, context !== undefined);
    ExpressionWork.declarationNodes(xm, MAX_NODES - b.remaining);
    if (!Array.isArray(rule)) throw new Invalid();
    const length: number = rule.length;
    if (length !== 2) throw new Invalid();
    const tests: unknown = rule[0];
    if (!Array.isArray(tests)) throw new Invalid();
    const count: number = tests.length;
    if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
    if (count > MAX_RULE_TESTS) throw new ExecutionLimit(`a rule exceeds ${MAX_RULE_TESTS} tests`);
    // Resolution: one read of every appearance, before any type is checked.
    const r = new Resolve(b, xm, meter, context, operand);
    // Each test has at least one occurrence.
    r.requireOccurrences(count);
    const snapshots: Snap[] = [];
    const dispositions: RuleDisposition[] = [];
    for (let i = 0; i < count; i += 1) {
      const test: unknown = tests[i];
      if (!Array.isArray(test)) throw new Invalid();
      const arity: number = test.length;
      if (arity !== 2) throw new Invalid();
      RuleWork.test(meter);
      snapshots.push(resolve(r, test[0], 1, IN_TEST));
      dispositions.push(ruleDisposition(b, test[1]));
    }
    const fallback = ruleDisposition(b, rule[1]);
    const shape = PAIR_SHAPES[r.mask]!;
    // Typing, in test order, from the snapshot alone.
    const c = new Compile(b, xm, shape.ty, decls);
    c.env = shape.env;
    c.pair = shape.ty;
    c.context = context;
    if (context !== undefined) c.operands = r.operands;
    c.requireOccurrences(count);
    const roots: Node[] = [];
    const sites: (readonly Site[])[] = [];
    const base: number[] = [0];
    for (let i = 0; i < count; i += 1) {
      c.sites = [];
      const root = compile(c, snapshots[i], 1);
      if (root.ty.k !== BOOL.k) throw new Invalid();
      const own = Object.freeze(c.sites);
      c.sites = undefined;
      RuleWork.sites(meter, own.length);
      roots.push(root);
      sites.push(own);
      base.push(base[i]! + own.length);
    }
    // Both requirements are fixed here, by direct flags, so no later reader walks a tree again.
    const flat = Uint8Array.from(c.kinds);
    return {
      ok: true,
      plan: makeRule(Object.freeze({
        decls,
        roots: Object.freeze(roots),
        dispositions: Object.freeze(dispositions),
        sites: Object.freeze(sites),
        base: Object.freeze(base),
        kinds: flat,
        matching: flat.includes(MATCHING_SITE),
        // A correlate site needs pointers(source) too, even with an empty relation, and never the group.
        pointers: flat.includes(POINTER_SITE) || flat.includes(CORRELATE_SITE),
        fallback,
        shape,
        operands: Object.freeze(r.operands.slice()),
      })),
    };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/** State of one resolution pass over a rule: the remaining occurrences shared by every test, the
 * arrays on the active path and the endpoint selections found so far. */
class Resolve {
  remaining = MAX_EXPRESSION_OCCURRENCES;
  mask = 0;
  readonly path = new Set<object>();
  readonly b: Build;
  readonly xm: ExpressionWork;
  readonly meter: RuleWork;
  /** In a program (docs/alg2/3-46-handoff.md), its resolvers of literal pairs and type items. */
  readonly context: ProgramState | undefined;
  /** In a program (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md), the resolver of an
   * exists or correlate operand A against the program's relation parameters and earlier results,
   * null for any fault. */
  readonly operand: ((A: unknown) => ProgramType | null) | undefined;
  /** The checked Set type of each exists or correlate operand resolved so far, in appearance order. */
  readonly operands: Ty[] = [];
  constructor(
    b: Build, xm: ExpressionWork, meter: RuleWork, context: ProgramState | undefined = undefined,
    operand: ((A: unknown) => ProgramType | null) | undefined = undefined,
  ) {
    this.b = b;
    this.xm = xm;
    this.meter = meter;
    this.context = context;
    this.operand = operand;
  }
  /** A supplied count of operands, each at least one occurrence, checked before any is read. */
  requireOccurrences(count: number): void {
    if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
    if (count > this.remaining) {
      throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_OCCURRENCES} occurrences`);
    }
  }
}

/** A name, selector or variant code: copied only when primitive. Typing checks its value. */
function primitive(x: unknown): unknown {
  if ((typeof x === "object" && x !== null) || typeof x === "function") throw new Invalid();
  return x;
}

/** The endpoint weight of a selector, or 0. */
function endpointWeight(selector: unknown): number {
  if (typeof selector !== "string") return 0;
  const e = ENDPOINTS.indexOf(selector);
  return e < 0 ? 0 : 1 << e;
}

/** Where an appearance of rule syntax sits: in a test, inside a predicate of any correction form or the
 * key E of a correlate form, in the key E of an exists form or in the key F of either
 * (docs/alg2/3-37-earlier-rows.md, item 3, and docs/alg2/3-38-correlate.md, item 2). */
const IN_TEST = 0;
const IN_PREDICATE = 1;
const IN_PAIR_KEY = 2;
const IN_ROW_KEY = 3;

/**
 * Read one appearance of rule syntax into a snapshot (docs/alg2/3-32-endpoints.md, items 2 and 5,
 * and docs/alg2/3-37-earlier-rows.md, items 2 and 3). The same level, cycle, occurrence and arity
 * checks as typing, in the same order per node. Each index is read once, the relation operand of
 * exists and correlate included. No expression tag is deferred here (docs/alg2/3-57-occurrences.md).
 * Only the program path resolves earlier instruction operands. Records an explicit endpoint
 * selection on the pair: field(row, name) in a test or in an exists key E,
 * field(field(row, "pair"), name) inside any predicate or correlate key E, and none in a key F.
 */
function resolve(r: Resolve, syntax: unknown, level: number, mode: number): Snap {
  if (level > MAX_EXPRESSION_LEVELS) throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_LEVELS} levels`);
  if (!Array.isArray(syntax)) throw new Invalid();
  if (r.path.has(syntax)) throw new Invalid(); // a cycle
  r.requireOccurrences(1);
  r.remaining--;
  RuleWork.resolved(r.meter);
  r.path.add(syntax);
  const length: number = syntax.length;
  if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
  const tag: unknown = syntax[0];
  const arity = (n: number) => {
    if (length !== n) throw new Invalid();
  };
  const next = (x: unknown) => resolve(r, x, level + 1, mode);
  let out: unknown[];
  switch (tag) {
    case "literal": {
      arity(2);
      let literal: unknown = syntax[1];
      // A program supplies the embedded [type, payload] item, decoded once, here.
      if (r.context !== undefined && Array.isArray(literal)) literal = r.context.literal(literal);
      if (typeof literal !== "object" || literal === null) throw new Invalid();
      if (!isChecked(literal)) {
        if (literal instanceof Value) throw new TypeError("expected a checked Value from makeValue");
        throw new Invalid();
      }
      out = [tag, literal];
      break;
    }
    case "row":
      arity(1);
      out = [tag];
      break;
    case "param":
    case "local":
      arity(2);
      out = [tag, primitive(syntax[1])];
      break;
    case "record": {
      arity(2);
      const fields: unknown = syntax[1];
      if (!Array.isArray(fields)) throw new Invalid();
      const count: number = fields.length;
      r.requireOccurrences(count);
      const copy: Snap[] = [];
      for (let i = 0; i < count; i += 1) {
        const pair: unknown = fields[i];
        if (!Array.isArray(pair) || pair.length !== 2) throw new Invalid();
        const name = primitive(pair[0]);
        copy.push(Object.freeze([name, next(pair[1])]));
      }
      out = [tag, Object.freeze(copy)];
      break;
    }
    case "tuple": {
      arity(2);
      const items: unknown = syntax[1];
      if (!Array.isArray(items)) throw new Invalid();
      const count: number = items.length;
      if (count === 0) throw new Invalid();
      r.requireOccurrences(count);
      const copy: Snap[] = [];
      for (let i = 0; i < count; i += 1) copy.push(next(items[i]));
      out = [tag, Object.freeze(copy)];
      break;
    }
    case "field": {
      arity(3);
      const of = next(syntax[1]);
      const selector = primitive(syntax[2]);
      // Only the two literal shapes of 11 §4 select an endpoint. Aliases, parameters, constructed
      // records and other rows never do, nor any selection in the key F of a relation row.
      const onPair = mode === IN_PREDICATE
        ? of[0] === "field" && of[2] === "pair" && (of[1] as Snap)[0] === "row"
        : mode !== IN_ROW_KEY && of[0] === "row";
      if (onPair) r.mask |= endpointWeight(selector);
      out = [tag, of, selector];
      break;
    }
    case "eq":
    case "ne":
    case "lt":
    case "le":
    case "gt":
    case "ge":
    case "member":
    case "prefix":
    case "occurrence":
    case "and":
    case "or":
    case "mul":
    case "add":
    case "sub":
    case "div": {
      arity(3);
      const left = next(syntax[1]);
      out = [tag, left, next(syntax[2])];
      break;
    }
    case "not":
    case "some":
      arity(2);
      out = [tag, next(syntax[1])];
      break;
    case "if": {
      arity(4);
      const condition = next(syntax[1]);
      const then = next(syntax[2]);
      out = [tag, condition, then, next(syntax[3])];
      break;
    }
    case "inject":
    case "is":
    case "extract": {
      arity(3);
      const v = primitive(syntax[1]);
      out = [tag, v, next(syntax[2])];
      break;
    }
    case "none": {
      arity(2);
      out = [tag, resolvedType(r, syntax[1])];
      break;
    }
    case "list":
    case "set": {
      // docs/alg2/3-52-collection-items.md, item 2: T is read here once, as for `none`, then the
      // items array, with room for its length before any entry is read. Each item keeps this
      // pass's mode, so a direct endpoint selection inside an item, chosen or not, is collected.
      arity(3);
      const of = resolvedType(r, syntax[1]);
      const items: unknown = syntax[2];
      if (!Array.isArray(items)) throw new Invalid();
      const count: number = items.length;
      r.requireOccurrences(count);
      const copy: Snap[] = [];
      for (let i = 0; i < count; i += 1) copy.push(next(items[i]));
      out = [tag, of, Object.freeze(copy)];
      break;
    }
    case "case": {
      arity(5);
      const option = next(syntax[1]);
      const absent = next(syntax[2]);
      const name = primitive(syntax[3]);
      out = [tag, option, absent, name, next(syntax[4])];
      break;
    }
    case "matching":
    case "pointer":
      // Only in a test, never inside an argument of a correction form (11 §4). Both predicates see
      // the same pair.
      if (mode !== IN_TEST) throw new Invalid();
      arity(2);
      out = [tag, resolve(r, syntax[1], level + 1, IN_PREDICATE)];
      break;
    case "exists":
    case "correlate": {
      if (mode !== IN_TEST) throw new Invalid();
      // In a program both forms resolve A through the program's operand resolver
      // (docs/alg2/3-48-program-grants.md and docs/alg2/3-49-program-correlate.md, item 1). Without
      // one, either form stops locally before its operands are read.
      if (r.context !== undefined && r.operand === undefined) {
        throw new Unimplemented(`the ${tag} form of a program rule is not implemented`);
      }
      arity(5);
      const operand: unknown = syntax[1];
      let A: Snap;
      if (r.context !== undefined) {
        // docs/alg2/3-48-program-grants.md, item 2, and docs/alg2/3-49-program-correlate.md, item 1: for
        // exists and correlate alike, A names a relation parameter or one earlier result,
        // resolved once per appearance against the program before E, F and the predicate. Its
        // checked Set type occupies its full expanded size in the rule's declaration allowance, as a
        // declared relation does. The snapshot keeps only the appearance number.
        const checked = r.operand!(operand);
        if (checked === null) throw new Invalid();
        const ty = openProgramType(checked);
        if (!(ty.k === SET && isRowType((ty as { of: Ty }).of))) throw new Invalid();
        const before = r.b.remaining;
        const size = typeNodes(ty);
        r.b.requireNodes(size);
        r.b.remaining -= size;
        ExpressionWork.declarationNodes(r.xm, before - r.b.remaining);
        A = Object.freeze([r.operands.length]);
        r.operands.push(ty);
      } else {
        // The relation operand, read once: [name], or a deferred [instructionName, resultLabel] with
        // two valid nonempty names. Typing looks the name up among the declarations.
        if (!Array.isArray(operand)) throw new Invalid();
        const width: number = operand.length;
        if (width === 2) {
          if (r.b.text(operand[0]) === "" || r.b.text(operand[1]) === "") throw new Invalid();
          throw new Unimplemented("an earlier-instruction operand is not implemented");
        }
        if (width !== 1) throw new Invalid();
        A = Object.freeze([primitive(operand[0])]);
      }
      // The key E of exists sees the pair itself; the key E of correlate sees {p, pair}, so only a
      // direct selection on row.pair is an endpoint there, as in a predicate.
      const E = resolve(r, syntax[2], level + 1, tag === "exists" ? IN_PAIR_KEY : IN_PREDICATE);
      const F = resolve(r, syntax[3], level + 1, IN_ROW_KEY);
      out = [tag, A, E, F, resolve(r, syntax[4], level + 1, IN_PREDICATE)];
      break;
    }
    default:
      throw new Invalid();
  }
  r.path.delete(syntax);
  return Object.freeze(out);
}

/**
 * The type supplied to `none`, `list` or `set` in a rule, read and checked once by the resolution
 * pass. It shares the allowance of the declarations. Typing reads the checked copy. A program
 * supplies the type item itself, read under the strict wire rules once, here.
 */
function resolvedType(r: Resolve, supplied: unknown): CheckedTypeInput {
  let input = supplied;
  if (r.context !== undefined) {
    input = r.context.type(input);
    if (input === null) throw new Invalid();
  }
  const before = r.b.remaining;
  const of = checkType(r.b, input, 1);
  ExpressionWork.declarationNodes(r.xm, before - r.b.remaining);
  return new CheckedTypeInput(of);
}

/** The resolved pair of a checked rule: its exact record type and the selected endpoint names in
 * field order. Read from the plan; no syntax or test is walked again. Fresh on every call. */
export interface RulePairFields {
  readonly type: ValueType;
  readonly endpoints: string[];
}

export function rulePair(plan: CheckedRule): RulePairFields {
  const shape = openRule(plan).shape;
  return { type: showType(shape.ty), endpoints: [...shape.endpoints] };
}

/** The plan's shape, read from what checking kept. No tree is walked again. */
export function inspectRule(plan: CheckedRule): RuleFields {
  const p = openRule(plan);
  return {
    tests: p.roots.length,
    dispositions: [...p.dispositions],
    fallback: p.fallback,
    sites: p.sites.map((s) => s.length),
    matching: p.matching,
    parameters: [...p.decls.names],
  };
}

/**
 * The distinct value parameter names a checked rule reads, in Text order: every test and every
 * site's predicate and keys, reachable or not. One lookup per node visited.
 */
export function ruleParameters(plan: CheckedRule, meter: ExpressionWork): string[] {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const p = openRule(plan);
  const seen = new Uint8Array(p.decls.names.length);
  const stack: Node[] = [...p.roots];
  for (const test of p.sites) {
    for (const site of test) {
      stack.push(site.predicate);
      if (site.left !== null) stack.push(site.left);
      if (site.right !== null) stack.push(site.right);
    }
  }
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  const out: string[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i] === 1) out.push(p.decls.names[i]!);
  return out;
}

/** The two independent inputs a checked rule needs beyond its pair. Fresh on every call. */
export interface RuleNeeds {
  /** A matching site anywhere, hidden ones included: the complete incoming group. */
  readonly matching: boolean;
  /** A pointer or correlate site anywhere, hidden ones included: one prepared pointers(source) input,
   * even when the relation of a correlate site is empty. */
  readonly pointers: boolean;
}

/** Both requirements, read from two flags fixed while checking. No tree or test is walked. */
export function ruleNeeds(plan: CheckedRule): RuleNeeds {
  const p = openRule(plan);
  return { matching: p.matching, pointers: p.pointers };
}

/** The kind of one site by test and zero-based site in tree order. Bad positions throw RangeError. */
export function ruleSite(plan: CheckedRule, test: number, site: number): SiteKind {
  const p = openRule(plan);
  return siteKind(p, test, site);
}

export function siteKind(p: RulePlan, test: number, site: number): SiteKind {
  at(at(p.sites, test), site);
  return SITE_KINDS[p.kinds[p.base[test]! + site]!]!;
}

/** What a checked plan shows of one exists or correlate site. Fresh on every call. */
export interface ExistsSiteFields {
  /** The declared relation G by name, and its position among the declarations in name order. A
   * program operand has the empty name and position -1. Its appearance is available through
   * ruleOperand for exists or ruleCorrelateOperand for correlate. */
  readonly relation: string;
  readonly position: number;
  /** The common type of the keys E and F. */
  readonly key: ValueType;
}

/**
 * One exists site by test and zero-based site of any kind in tree order, read from the plan
 * (docs/alg2/3-37-earlier-rows.md, item 4), or null for a site of another kind. Bad positions
 * throw RangeError. No tree is walked.
 */
export function ruleExists(plan: CheckedRule, test: number, site: number): ExistsSiteFields | null {
  return relationSite(plan, test, site, EXISTS_SITE);
}

/**
 * One correlate site by test and zero-based site of any kind in tree order, read from the plan
 * (docs/alg2/3-38-correlate.md, item 3): its relation by name and checked position and the key type,
 * or null for a site of another kind. Bad positions throw RangeError. No tree is walked.
 */
export function ruleCorrelate(plan: CheckedRule, test: number, site: number): ExistsSiteFields | null {
  return relationSite(plan, test, site, CORRELATE_SITE);
}

function relationSite(plan: CheckedRule, test: number, site: number, kind: number): ExistsSiteFields | null {
  const p = openRule(plan);
  const x = at(at(p.sites, test), site);
  if (x.kind !== kind) return null;
  const g = siteRelation(p, x.relation);
  return { relation: g.name, position: g.position, key: showType(x.left!.ty) };
}

/** One test's disposition and site count of every kind, without reading any other test. */
export function ruleTest(plan: CheckedRule, test: number): { readonly disposition: RuleDisposition; readonly sites: number } {
  const p = openRule(plan);
  const disposition = at(p.dispositions, test);
  return { disposition, sites: p.sites[test]!.length };
}

export interface Bound {
  readonly plan: RulePlan;
  readonly handle: CheckedRule;
  /** The declarations' payloads in name order, then the payloads of the program's relation operands. */
  readonly params: readonly P[];
  /** The caller's immutable Values in declaration (name) order. */
  readonly values: readonly Value[];
  /** A program rule's relation operands in appearance order, borrowed; empty otherwise. */
  readonly relations: readonly Value[];
}

const boundRule = Symbol("bound rule");
let makeBound: (bound: Bound) => BoundRule;
export let openBound: (value: unknown) => Bound;

/** A checked rule bound to checked Values. Immutable and reusable across judgments. */
export class BoundRule {
  readonly #bound: Bound;
  private constructor(token: typeof boundRule, bound: Bound) {
    if (token !== boundRule) throw new TypeError("use bindRule to construct a BoundRule");
    this.#bound = bound;
    Object.freeze(this);
  }
  static {
    makeBound = (bound) => new BoundRule(boundRule, bound);
    openBound = (value) => {
      if (typeof value !== "object" || value === null || !(#bound in value)) {
        throw new TypeError("expected a BoundRule from bindRule");
      }
      return (value as BoundRule).#bound;
    };
  }
  /** The checked plan this binding used. */
  get plan(): CheckedRule { return this.#bound.handle; }
}

/**
 * Binds a checked rule by name, as runExpression binds (docs/alg2/3-3-row-keys.md). Every declared
 * parameter needs exactly one binding of its whole type, even when no test uses it. A missing,
 * extra, repeated, malformed or mistyped binding gives invalid-binding. More bindings than
 * declarations refuse before any entry is read. A forged Value throws TypeError. Nothing executes.
 */
export function bindRule(plan: CheckedRule, bindings: readonly Binding[], meter: RuleWork = new RuleWork()): BindRuleResult {
  const p = openRule(plan);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  const xm = RuleWork.expressionMeter(meter);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  // A program rule's relation operands have no name: only bindProgramRule supplies them.
  if (p.operands.length > 0) return refused;
  const supplied = readBindings(bindings, p.decls);
  if (supplied === undefined) return refused;
  const values: Value[] = new Array(p.decls.names.length);
  const params = placeBindings(ExpressionWork.valueMeter(xm), xm, p.decls, supplied, values);
  if (params === undefined) return refused;
  return { ok: true, rule: makeBound(Object.freeze({ plan: p, handle: plan, params, values: Object.freeze(values), relations: Object.freeze([]) })) };
}

/**
 * Binds a program rule (docs/alg2/3-48-program-grants.md, "Follow demand in both directions"): its
 * value parameters by name as bindRule binds them, then the actual Value of each exists or correlate operand in
 * appearance order, each borrowed and checked once against its checked Set type. A missing, extra
 * or mistyped relation gives invalid-binding. No relation is copied and nothing executes.
 */
export function bindProgramRule(
  plan: CheckedRule, bindings: readonly Binding[], relations: readonly Value[], meter: RuleWork,
): BindRuleResult {
  const p = openRule(plan);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  if (!Array.isArray(relations)) throw new TypeError("the relations must be an array of Values");
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, p.decls);
  if (supplied === undefined) return refused;
  const values: Value[] = new Array(p.decls.names.length);
  const params = placeBindings(vm, xm, p.decls, supplied, values);
  if (params === undefined) return refused;
  const own = relationPayloads(vm, p, relations);
  if (own === undefined) return refused;
  return {
    ok: true,
    rule: makeBound(Object.freeze({
      plan: p, handle: plan, params: Object.freeze([...params, ...own.payloads]), values: Object.freeze(values), relations: own.values,
    })),
  };
}

/** Each supplied relation operand of a program rule, read once and checked against its Set type. */
export function relationPayloads(
  vm: ValueWork, p: RulePlan, relations: readonly unknown[],
): { readonly values: readonly Value[]; readonly payloads: readonly P[] } | undefined {
  const count: number = relations.length;
  if (count !== p.operands.length) return undefined;
  const values: Value[] = [];
  const payloads: P[] = [];
  for (let j = 0; j < count; j += 1) {
    const x: unknown = relations[j];
    const opened = open(x);
    if (!typeEqual(vm, p.operands[j]!, opened.type)) return undefined;
    values.push(x as Value);
    payloads.push(opened.payload);
  }
  return { values: Object.freeze(values), payloads: Object.freeze(payloads) };
}

/** The bound Value of a site's relation: a declaration, or a program rule's relation operand. */
export function boundRelation(b: Bound, relation: number): Value {
  const n = b.plan.decls.names.length;
  return relation < n ? b.values[relation]! : b.relations[relation - n]!;
}

/** The declared name and row type of a site's relation. A program rule's relation operand has the
 * empty name, which no declaration can carry, and position -1. */
export function siteRelation(p: RulePlan, relation: number): { readonly name: string; readonly position: number; readonly row: Ty } {
  const n = p.decls.names.length;
  if (relation < n) return { name: p.decls.names[relation]!, position: relation, row: (p.decls.types[relation] as { of: Ty }).of };
  return { name: "", position: -1, row: (p.operands[relation - n] as { of: Ty }).of };
}

/**
 * The exists operand of one site of a program rule (docs/alg2/3-48-program-grants.md, item 4): its
 * appearance number in test then tree order, so operand 2 + j of its correct instruction, or null
 * for a site of another kind or a standalone rule. Bad positions throw RangeError.
 */
export function ruleOperand(plan: CheckedRule, test: number, site: number): number | null {
  return siteOperand(plan, test, site, EXISTS_SITE);
}

/**
 * The operand of one correlate site of a program rule (docs/alg2/3-49-program-correlate.md, item 3):
 * its appearance number in the same order as the exists operands, so operand 2 + j of its correct
 * instruction, or null for a site of another kind or a standalone rule. Bad positions throw RangeError.
 */
export function ruleCorrelateOperand(plan: CheckedRule, test: number, site: number): number | null {
  return siteOperand(plan, test, site, CORRELATE_SITE);
}

function siteOperand(plan: CheckedRule, test: number, site: number, kind: number): number | null {
  const p = openRule(plan);
  const x = at(at(p.sites, test), site);
  if (x.kind !== kind || x.relation < p.decls.names.length) return null;
  return x.relation - p.decls.names.length;
}

/** The number of exists and correlate operands of a program rule: 0 for a standalone rule. */
export function ruleOperands(plan: CheckedRule): number {
  return openRule(plan).operands.length;
}

/** The bound Value at one position of the checked declarations, which are in name order. */
export function ruleParameter(rule: BoundRule, position: number): Value {
  return at(openBound(rule).values, position);
}

/** The allowances of one judgment. Only tests lower them; none can be raised. */
export interface RuleLimits {
  readonly steps: number;
  readonly components: number;
  readonly units: number;
}
export { RULE_LIMITS };

export function ruleBudget(limits: unknown): RunBudget {
  if (typeof limits !== "object" || limits === null) throw new TypeError("the limits must be RuleLimits");
  const lowered = (n: unknown, max: number): number => {
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0 || n > max) {
      throw new TypeError("a private limit can only be lowered");
    }
    return n;
  };
  const l = limits as Record<string, unknown>;
  return {
    steps: lowered(l.steps, MAX_OPERATION_STEPS),
    components: lowered(l.components, MAX_OPERATION_COMPONENTS),
    units: lowered(l.units, MAX_ARITHMETIC_UNITS),
    ceiling: MAX_NODES,
    octets: MAX_CONVERSION_OCTETS,
  };
}
