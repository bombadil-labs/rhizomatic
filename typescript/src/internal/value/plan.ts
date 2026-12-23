// Checked plans for expressions, operations, values items and summaries: spec/alg2/07-relations.md §§1–6.

import {
  construct, open, OPTION, type P, SET, type Ty, typeNodes, type Value, type ValueType,
} from "./rep.ts";
import { Budget } from "../budget.ts";
import { compareText, typeEqual } from "./order.ts";
import { expectedType } from "./construct.ts";
import { showType } from "./inspect.ts";
import { EMPTY_SET } from "./types.ts";

export type ParameterKind = "value" | "relation";
/** One parameter declaration: a nonempty Text name, its kind and its full type. */
export type ParameterDeclaration = readonly [name: string, kind: ParameterKind, type: ValueType];
/** One supplied argument, by name. */
export type Binding = readonly [name: string, value: Value];

// Node operations.
export const X_LITERAL = 0;
export const X_ROW = 1;
export const X_PARAM = 2;
export const X_RECORD = 3; // record and tuple constructors differ only in their type
export const X_FIELD = 4;
export const X_COMPARE = 5;
export const X_MEMBER = 6;
export const X_NOT = 7;
export const X_AND = 8;
export const X_OR = 9;
export const X_IF = 10;
export const X_INJECT = 11;
export const X_IS = 12;
export const X_EXTRACT = 13;
export const X_NONE = 14;
export const X_SOME = 15;
export const X_CASE = 16;
export const X_LOCAL = 17;
export const X_MUL = 18;
export const X_ADD = 19;
export const X_SUB = 20;
export const X_DIV = 21;
/** Time minus Time: `sub` with two Time operands. */
export const X_ELAPSED = 22;
/** Precomputed Bool result of a matching, pointer, exists or correlate site. */
export const X_RULE_SITE = 23;
export const X_LIST = 24;
export const X_SET = 25;
export const X_PREFIX = 26;
export const X_OCCURRENCE = 27;
/** Occurrence component: 0 = Ref, 1 = position as exact Number. */
export const X_ADDRESS = 28;
export const X_MEDIA = 29;
export const X_OCTETS = 30;
/** Site kinds of a correction rule, in the flat site order of a plan. */
export const MATCHING_SITE = 0;
export const POINTER_SITE = 1;
export const EXISTS_SITE = 2;
export const CORRELATE_SITE = 3;

export interface Site {
  readonly kind: number;
  readonly predicate: Node;
  readonly relation: number;
  readonly left: Node | null;
  readonly right: Node | null;
}

/** One checked occurrence. Every field is fixed while checking. */
export interface Node {
  readonly op: number;
  /** The inferred result type. */
  readonly ty: Ty;
  /** Operands in evaluation order. */
  readonly kids: readonly Node[];
  /** Parameter position, payload position of a field, comparison operator index, variant code,
   * or the depth of the active binder a local reference names. */
  readonly at: number;
  /** The literal payload. */
  readonly p: P;
  /** A constructor's expanded type nodes, the Option wrapper included. */
  readonly size: number;
}

const checkedExpression = Symbol("checked expression");
export let makeExpression: (root: Node, row: Ty | undefined, decls: Declarations) => CheckedExpression;
export let openExpression: (value: unknown) => { root: Node; row: Ty | undefined; decls: Declarations };

/** Parameter declarations in ascending unsigned UTF-8 name order. A program instruction may
 * share the program's value declarations and attach its 1–2 local relation operands in `relations`. */
export interface Declarations {
  readonly names: readonly string[];
  readonly kinds: readonly ParameterKind[];
  readonly types: readonly Ty[];
  /** Pre-summed expanded type nodes of `types` for shared program declarations. */
  readonly valueTypeNodes?: number;
  readonly relations?: {
    readonly names: readonly string[];
    readonly types: readonly Ty[];
  };
}

/** Pre-checked value bindings built once per call instance, shared across instructions. */
export interface SharedBindings {
  readonly decls: Declarations;
  readonly params: readonly P[];
  readonly values: readonly Value[];
  readonly sparse: boolean;
}

export function declName(decls: Declarations, at: number): string {
  const n = decls.names.length;
  return at < n ? decls.names[at]! : decls.relations!.names[at - n]!;
}

export function declType(decls: Declarations, at: number): Ty {
  const n = decls.names.length;
  return at < n ? decls.types[at]! : decls.relations!.types[at - n]!;
}

/** Builds one sorted value-parameter table and the index order mapping each slot to its source position. */
export function makeValueDeclarations(
  entries: readonly (readonly [name: string, type: ProgramType, index: number])[],
): { readonly decls: Declarations; readonly order: readonly number[] } {
  const sorted = entries.slice().sort((x, y) => compareText(x[0], y[0]));
  const names = Object.freeze(sorted.map((e) => e[0]));
  const kinds = Object.freeze(sorted.map((): ParameterKind => "value"));
  const types = Object.freeze(sorted.map((e) => openProgramType(e[1])));
  let valueTypeNodes = 0;
  for (const ty of types) valueTypeNodes += typeNodes(ty);
  const order = Object.freeze(sorted.map((e) => e[2]));
  return { decls: Object.freeze({ names, kinds, types, valueTypeNodes }), order };
}

/** Shares a program's value declarations with 1–2 local relation operands without copying value entries. */
export function withRelations(
  base: Declarations,
  relations: readonly (readonly [name: string, type: ProgramType])[],
): Declarations {
  const count = relations.length;
  const names: string[] = new Array(count);
  const types: Ty[] = new Array(count);
  if (count === 2 && compareText(relations[0]![0], relations[1]![0]) > 0) {
    names[0] = relations[1]![0];
    types[0] = openProgramType(relations[1]![1]);
    names[1] = relations[0]![0];
    types[1] = openProgramType(relations[0]![1]);
  } else {
    for (let i = 0; i < count; i += 1) {
      names[i] = relations[i]![0];
      types[i] = openProgramType(relations[i]![1]);
    }
  }
  return Object.freeze({
    names: base.names,
    kinds: base.kinds,
    types: base.types,
    ...(base.valueTypeNodes === undefined ? {} : { valueTypeNodes: base.valueTypeNodes }),
    relations: Object.freeze({ names: Object.freeze(names), types: Object.freeze(types) }),
  });
}

/** One checked expression with its current record type and declarations. Immutable. */
export class CheckedExpression {
  readonly #root: Node;
  readonly #row: Ty | undefined;
  readonly #decls: Declarations;
  private constructor(token: typeof checkedExpression, root: Node, row: Ty | undefined, decls: Declarations) {
    if (token !== checkedExpression) throw new TypeError("use checkExpression to construct a CheckedExpression");
    this.#root = root;
    this.#row = row;
    this.#decls = decls;
    Object.freeze(this);
  }
  static {
    makeExpression = (root, row, decls) => new CheckedExpression(checkedExpression, root, row, decls);
    openExpression = (value) => {
      if (typeof value !== "object" || value === null || !(#root in value)) {
        throw new TypeError("expected a CheckedExpression from checkExpression");
      }
      const e = value as CheckedExpression;
      return { root: e.#root, row: e.#row, decls: e.#decls };
    };
  }
}

export type OperationKind = "where" | "project" | "match" | "join" | "attach" | "expand" | "union" | "walk";
/** What one expand opens: the constructor of the type its expression returns. */
export type ExpansionKind = "option" | "set" | "list";
/** Keep a left row with at least one matching right row, or with none. */
export type MatchMode = "present" | "absent";

const checkedOperation = Symbol("checked operation");
/** The right side of a match, join or attach: the mode of a match, the relation operand and its
 * key expression. Both keys have the type of root. */
export interface Right {
  readonly mode: MatchMode | undefined;
  /** Declaration position of the right relation operand. */
  readonly at: number;
  readonly input: Ty;
  readonly root: Node;
}
export interface Op {
  readonly kind: OperationKind;
  /** Declaration position of the (left) relation operand. */
  readonly at: number;
  readonly input: Ty;
  /** The where predicate, the project row, the left key of a match, join or attach, or the
   * expression whose Option, Set or List an expand opens. Neither union nor walk has an expression root. */
  readonly root: Node | null;
  readonly decls: Declarations;
  readonly result: Ty;
  readonly right: Right | undefined;
  /** The right operand of a union, or the edge operand A of a walk: its declaration position and
   * Set type. Neither has an expression. */
  readonly second: { readonly at: number; readonly input: Ty } | undefined;
}
/** The expression of an operation kind that has one. */
export function rootOf(op: Op): Node {
  if (op.root === null) throw new Error("a union or walk has no expression");
  return op.root;
}
/** Every checked tree of an operation: its expression, then the right key. */
export function operationNodes(op: Op): Node[] {
  return op.root === null ? [] : op.right === undefined ? [op.root] : [op.root, op.right.root];
}
export let makeOperation: (op: Op) => CheckedOperation;
export let openOperation: (value: unknown) => Op;

/** One checked where, project, match, join, attach, expand or union operation with its declarations.
 * Immutable. */
export class CheckedOperation {
  readonly #op: Op;
  private constructor(token: typeof checkedOperation, op: Op) {
    if (token !== checkedOperation) throw new TypeError("use checkOperation to construct a CheckedOperation");
    this.#op = op;
    Object.freeze(this);
  }
  static {
    makeOperation = (op) => new CheckedOperation(checkedOperation, op);
    openOperation = (value) => {
      if (typeof value !== "object" || value === null || !(#op in value)) {
        throw new TypeError("expected a CheckedOperation from checkOperation");
      }
      return (value as CheckedOperation).#op;
    };
  }
  get kind(): OperationKind { return this.#op.kind; }
  /** The relation parameter the operation reads: the left operand of a match, join or attach. */
  get operand(): string { return declName(this.#op.decls, this.#op.at); }
  /** The right relation parameter of a match, join, attach or union, or a walk's edges. It can be
   * the left one. */
  get rightOperand(): string | undefined {
    const right = this.#op.right ?? this.#op.second;
    return right === undefined ? undefined : declName(this.#op.decls, right.at);
  }
  get mode(): MatchMode | undefined { return this.#op.right?.mode; }
  /** What an expand opens: an Option, a Set or a List. */
  get opens(): ExpansionKind | undefined { return opens(this.#op); }
}

export function opens(op: Op): ExpansionKind | undefined {
  if (op.kind !== "expand") return undefined;
  const k = rootOf(op).ty.k;
  return k === OPTION ? "option" : k === SET ? "set" : "list";
}

/** The state of one program check: resolvers for embedded items and the sorted local namespace. */
export interface ProgramState {
  /** A checked Value for one embedded [type, payload] array of the decoded tree, or null. */
  readonly literal: (pair: readonly unknown[]) => Value | null;
  /** A ValueType for one type item of the decoded tree, or null. */
  readonly type: (item: unknown) => ValueType | null;
  /** Every parameter, slot, import and instruction name, later ones included, in Text order. */
  readonly names: readonly string[];
}

const programContext = Symbol("program context");
export let openContext: (value: unknown) => ProgramState;
let makeContext: (state: ProgramState) => ProgramContext;

/** The program state that checkProgramOperation passes to the shared expression compiler. */
export class ProgramContext {
  readonly #state: ProgramState;
  private constructor(token: typeof programContext, state: ProgramState) {
    if (token !== programContext) throw new TypeError("use makeProgramContext");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    openContext = (value) => {
      if (typeof value !== "object" || value === null || !(#state in value)) throw new TypeError("expected a ProgramContext");
      return (value as ProgramContext).#state;
    };
    makeContext = (state) => new ProgramContext(programContext, state);
  }
}

export function makeProgramContext(
  names: readonly string[],
  literal: (pair: readonly unknown[]) => Value | null,
  type: (item: unknown) => ValueType | null,
): ProgramContext {
  const sorted = names.slice().sort((x, y) => compareText(x, y));
  return makeContext(Object.freeze({ literal, type, names: Object.freeze(sorted) }));
}

// A projection can double the expanded size of a type with just two row expressions.
// Keep the checked tree shared between instructions. Only inspection expands an inferred
// result into a caller-owned ValueType. Ordinary operation inputs still go through checkType.
const programTypeToken = Symbol("ProgramType");
export let openProgramType: (value: unknown) => Ty;

export class ProgramType {
  readonly #type: Ty;

  private constructor(token: typeof programTypeToken, type: Ty) {
    if (token !== programTypeToken) throw new TypeError("expected a checked program type");
    this.#type = type;
    Object.freeze(this);
  }

  static {
    openProgramType = (value) => {
      if (typeof value !== "object" || value === null || !(#type in value)) throw new TypeError("expected a ProgramType");
      return value.#type;
    };
  }

  static fromType(type: ValueType, budget?: Budget): ProgramType {
    const checked = expectedType(type, budget);
    if (checked === undefined) throw new TypeError("expected a ValueType");
    return new ProgramType(programTypeToken, checked);
  }

  static ofValue(value: Value): ProgramType {
    return new ProgramType(programTypeToken, open(value).type);
  }

  static ofValues(values: CheckedValues): ProgramType {
    return new ProgramType(programTypeToken, openValues(values).result);
  }

  static ofSummary(summary: CheckedSummary, budget: Budget = new Budget()): ProgramType {
    const type = openSummary(summary).result;
    budget.checkValueNodes(typeNodes(type) + 1, "result set"); // Even the empty result needs its Set node.
    return new ProgramType(programTypeToken, type);
  }

  static ofOperation(operation: CheckedOperation, budget: Budget = new Budget()): ProgramType {
    const type = openOperation(operation).result;
    budget.checkValueNodes(typeNodes(type) + 1, "result set"); // Even the empty result needs its Set node.
    return new ProgramType(programTypeToken, type);
  }

  matches(value: Value): boolean {
    return typeEqual(this.#type, open(value).type);
  }

  /** Empty Set sharing the checked type tree without expansion; null for non-Set types. */
  emptySet(budget: Budget = new Budget()): Value | null {
    if (this.#type.k !== SET) return null;
    budget.checkValueNodes(typeNodes(this.#type) + 1, "result set"); // Include the payload even for a zero-row values item.
    return construct(this.#type, EMPTY_SET);
  }

  inspect(): ValueType { return showType(this.#type); }
}

export type ProgramDeclaration = readonly [name: string, kind: ParameterKind, type: ProgramType];

const checkedValues = Symbol("checked values");

export interface Vals {
  readonly decls: Declarations;
  /** The declared row type R. */
  readonly row: Ty;
  /** Set(R). */
  readonly result: Ty;
  /** The checked row expressions in sequence order. A repeated syntax array is checked, and
   * later evaluated, once per position. */
  readonly roots: readonly Node[];
}
export let makeValues: (vals: Vals) => CheckedValues;
export let openValues: (value: unknown) => Vals;

/** One checked values item with its declarations. Immutable and reusable across runs. */
export class CheckedValues {
  readonly #vals: Vals;
  private constructor(token: typeof checkedValues, vals: Vals) {
    if (token !== checkedValues) throw new TypeError("use checkValues to construct a CheckedValues");
    this.#vals = vals;
    Object.freeze(this);
  }
  static {
    makeValues = (vals) => new CheckedValues(checkedValues, vals);
    openValues = (value) => {
      if (typeof value !== "object" || value === null || !(#vals in value)) {
        throw new TypeError("expected a CheckedValues from checkValues");
      }
      return (value as CheckedValues).#vals;
    };
  }
  get kind(): "values" { return "values"; }
  /** The number of row expressions, repeated syntax counted per position. */
  get expressions(): number { return this.#vals.roots.length; }
}

const checkedSummary = Symbol("checked summary");

/** The reducer tags a summary checks and runs. */
export type ReducerTag = "count" | "sum" | "mean" | "collect" | "list" | "first";
/** The direction of one written order term (11 §3). */
export type OrderDirection = "asc" | "desc";

/** One checked order term: its expression on A's row and its direction. */
export interface OrderTerm {
  readonly node: Node;
  readonly desc: boolean;
}

export interface Summ {
  readonly decls: Declarations;
  /** Declaration positions of the domain K and of the grouped relation A. */
  readonly domainAt: number;
  readonly inputAt: number;
  /** The key type T, borrowed from K's declaration. */
  readonly key: Ty;
  /** The grouping expression, with A's row as the current row. */
  readonly root: Node;
  /** Reducer names in declaration order. */
  readonly reducers: readonly string[];
  /** Reducer tags in declaration order. */
  readonly tags: readonly ReducerTag[];
  /** The checked V of each sum, mean, collect or list in declaration order, A's row current.
   * Undefined for count and first. */
  readonly terms: readonly (Node | undefined)[];
  /** The written order of each list or first in declaration order, possibly empty. Undefined for
   * the other reducers. */
  readonly orders: readonly (readonly OrderTerm[] | undefined)[];
  /** The number o of list and first reducers. */
  readonly ordered: number;
  /** For each reducer in declaration order, its position among the list and first reducers, or -1. */
  readonly orderOrdinals: readonly number[];
  /** The payload position in the result row of each reducer in declaration order. */
  readonly slots: readonly number[];
  /** The number q of sum and mean reducers. */
  readonly numeric: number;
  /** The number c of collect reducers. */
  readonly collects: number;
  /** For each reducer in declaration order, its position among the collect reducers, or -1. */
  readonly ordinals: readonly number[];
  /** The payload position of key in the result row: the number of reducer names before "key". */
  readonly keyAt: number;
  /** Set of the result row: key T, a Number per count, an Option(Number) per sum or mean, a Set(U)
   * per collect of a U, a List(U) per list of a U and an Option(R) per first over rows of R, fields
   * in name order. */
  readonly result: Ty;
}
export let makeSummary: (summ: Summ) => CheckedSummary;
export let openSummary: (value: unknown) => Summ;

/** One checked summarize item with its declarations. Immutable and reusable across runs. */
export class CheckedSummary {
  readonly #summ: Summ;
  private constructor(token: typeof checkedSummary, summ: Summ) {
    if (token !== checkedSummary) throw new TypeError("use checkSummary to construct a CheckedSummary");
    this.#summ = summ;
    Object.freeze(this);
  }
  static {
    makeSummary = (summ) => new CheckedSummary(checkedSummary, summ);
    openSummary = (value) => {
      if (typeof value !== "object" || value === null || !(#summ in value)) {
        throw new TypeError("expected a CheckedSummary from checkSummary");
      }
      return (value as CheckedSummary).#summ;
    };
  }
  get kind(): "summarize" { return "summarize"; }
  /** The relation parameter that supplies the requested keys. */
  get domain(): string { return declName(this.#summ.decls, this.#summ.domainAt); }
  /** The relation parameter whose rows are grouped. It can be the domain. */
  get operand(): string { return declName(this.#summ.decls, this.#summ.inputAt); }
  /** The reducer names in declaration order, in a fresh array. Field order is in summaryType. */
  reducers(): string[] { return [...this.#summ.reducers]; }
  /** The reducer tags in declaration order, in a fresh array: one per name of reducers(). */
  reducerTags(): ReducerTag[] { return [...this.#summ.tags]; }
  /** The written directions of each list or first in declaration order, null for another reducer,
   * in fresh arrays. No implicit term appears: an empty order gives an empty array. */
  reducerDirections(): (OrderDirection[] | null)[] {
    return this.#summ.orders.map((o) => (o === undefined ? null : o.map((t): OrderDirection => (t.desc ? "desc" : "asc"))));
  }
}

export type SiteKind = "matching" | "pointer" | "exists" | "correlate";
export const SITE_KINDS: readonly SiteKind[] = Object.freeze(["matching", "pointer", "exists", "correlate"]);
