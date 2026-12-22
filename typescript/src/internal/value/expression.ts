// Checks row expressions against their declarations: spec/alg2/07-relations.md §1.

import { ExecutionLimit, Unimplemented } from "../../restricted.ts";
import { MAX_NODES, MAX_TYPE_LEVELS } from "../limits.ts";
import {
  isChecked, KINDS, LIST, NONE, type Num, open, OPTION, type P, RECORD, SCALARS, SET, TARGET, TUPLE,
  type Ty, typeLevels, typeNodes, Value, type ValueType,
} from "./rep.ts";
import { ExpressionWork, type ValueWork } from "./work.ts";
import { MAX_CHECK_VISITS } from "./budget.ts";
import { compareText, findName, typeEqual, type Visits } from "./order.ts";
import { Build, checkType, emptyRecord, Invalid, sequence } from "./construct.ts";
import { isPosition, showType } from "./inspect.ts";
import {
  BOOL, BYTES, NUMBER, OCCURRENCE, OCTETS_TY, optionOf, POINTER_TY, recordTy, REF, TEXT, TIME,
} from "./types.ts";
import {
  type CheckedExpression, CORRELATE_SITE, type Declarations, EXISTS_SITE, makeExpression,
  MATCHING_SITE, type Node, openContext, openExpression, openProgramType, type ParameterDeclaration,
  type ParameterKind, POINTER_SITE, type ProgramContext, type ProgramDeclaration, type ProgramState,
  type ProgramType, type Site, X_ADD, X_ADDRESS, X_AND, X_CASE, X_COMPARE, X_DIV, X_ELAPSED,
  X_EXTRACT, X_FIELD, X_IF, X_INJECT, X_IS, X_LIST, X_LITERAL, X_LOCAL, X_MEDIA, X_MEMBER, X_MUL,
  X_NONE, X_NOT, X_OCCURRENCE, X_OCTETS, X_OR, X_PARAM, X_PREFIX, X_RECORD, X_ROW, X_RULE_SITE,
  X_SET, X_SOME, X_SUB,
} from "./plan.ts";

// ---------------------------------------------------------------------------------------------
// Row expressions: spec/alg2/07-relations.md §1 and 11 §2 under docs/alg2/3-3-row-keys.md,
// extended by docs/alg2/3-4-target-options.md with Target variants, Options, option cases and
// local references.
//
// checkExpression checks one expression of the supported subset against an optional current record
// type and a sequence of parameter declarations, before any row exists. It compiles the caller's
// arrays into private frozen nodes and returns a reusable checked expression or invalid-program.
// runExpression binds checked Values by name, checks every binding, then evaluates. Nodes carry
// their static types, so evaluation compares, selects and constructs payloads directly. It
// never rebuilds, copies or walks a supplied value to bind it or to take a part of it.

/** Expression levels with the root at one, and expression occurrences per check, inclusive. */
export const MAX_EXPRESSION_LEVELS = 128;
export const MAX_EXPRESSION_OCCURRENCES = 65_536;
/** One allowance shared by the current record type, every parameter type and every type
 * supplied to `none`, each appearance counted, in one check. */
export const MAX_DECLARATION_NODES = 65_536;

export type CheckExpressionResult =
  | { readonly ok: true; readonly expression: CheckedExpression }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type RunExpressionResult =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly reason: "invalid-binding" };
/** The 256 exact Numbers n/1 of an octet, both widths one, zero included. Immutable and shared by
 * every selected List (docs/alg2/3-58-bytes.md, item 2). */
export const OCTET_NUMBERS: readonly Num[] = Object.freeze(Array.from({ length: 256 }, (_, i) => Object.freeze({ n: BigInt(i), d: 1n, wn: 1, wd: 1 })));

const COMPARISONS = ["eq", "ne", "lt", "le", "gt", "ge"] as const;
/** The two components of Bytes (01 §1, docs/alg2/3-58-bytes.md, item 1). */
const BYTES_COMPONENTS: readonly string[] = Object.freeze(["media", "octets"]);
/** The two components of Occurrence (01 §1, docs/alg2/3-57-occurrences.md, item 2), in payload
 * order: the selector's position is the component position. */
const OCCURRENCE_COMPONENTS: readonly string[] = Object.freeze(["ref", "position"]);
/** The three Text components of External (01 §1, docs/alg2/3-56-reference-prefixes.md, item 1), in
 * payload order: the selector's position is the payload position. */
const EXTERNAL_COMPONENTS: readonly string[] = Object.freeze(["scheme", "locator", "version"]);

/** A fresh copy of the inferred result type. */
export function expressionType(expression: CheckedExpression): ValueType {
  return showType(openExpression(expression).root.ty);
}

export function isRowType(ty: Ty): boolean {
  return ty.k === RECORD || ty.k === TUPLE;
}

/**
 * Checks a row expression, including Target and Option forms, exact arithmetic and the List and Set
 * constructors (slices 3.3, 3.4, 3.12, 3.13 and 3.52), the External components and has prefix
 * (3.56), Occurrence construction and components (3.57) and the Bytes components (3.58). checkSummary uses this compiler for each
 * reducer operand. A constructor checks its arity, then T as `none` reads its type, then the items
 * array, its length against the remaining occurrences before any entry is read, then each item left
 * to right against T by full type equality, then the inferred List(T) or Set(T) against the 3.1
 * limits, even with no items.
 * The current record type and the
 * declarations are checked first, in order, under one shared allowance of expanded type nodes
 * that each type supplied to `none` also draws on. Then the tree is checked depth first, left
 * to right, each node after its operands. A case requires an Option operand before its arms are
 * checked, and checks its binder after its None arm and before its Some arm. The first fault
 * decides: invalid-program or ExecutionLimit at a local limit. No scalar component is deferred
 * (docs/alg2/3-58-bytes.md). Every arm and every declaration is checked. Each call has its own allowance of MAX_CHECK_VISITS structural
 * type visits, whatever the meter has already counted. Host errors propagate. A non-Value object
 * whose prototype chain includes Value.prototype is a forged handle (TypeError).
 */
export function checkExpression(
  syntax: unknown,
  row: ValueType | undefined,
  parameters: readonly ParameterDeclaration[],
  meter: ExpressionWork = new ExpressionWork(),
): CheckExpressionResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    let rowTy: Ty | undefined;
    if (row !== undefined) {
      rowTy = checkType(b, row, 1);
      if (!isRowType(rowTy)) throw new Invalid();
    }
    const decls = declarations(b, meter, parameters);
    ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
    const c = new Compile(b, meter, rowTy, decls);
    const root = compile(c, syntax, 1);
    return { ok: true, expression: makeExpression(root, rowTy, decls) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/** Read each declaration once, check it, then sort by name and refuse a repeated name. */
export function declarations(b: Build, xm: ExpressionWork, input: unknown, program = false): Declarations {
  // Each declaration's type takes at least one node of the shared allowance.
  const { items, count } = sequence(b, input);
  const read: { name: string; kind: ParameterKind; type: Ty }[] = [];
  for (let i = 0; i < count; i += 1) {
    const entry: unknown = items[i];
    if (!Array.isArray(entry)) throw new Invalid();
    b.enter(entry);
    if (entry.length !== 3) throw new Invalid();
    const name = b.text(entry[0]);
    if (name === "") throw new Invalid();
    const kind: unknown = entry[1];
    if (kind !== "value" && kind !== "relation") throw new Invalid();
    let type: Ty;
    if (program) {
      // A shared input still occupies its full expanded size in this operation's allowance.
      type = openProgramType(entry[2]);
      const size = typeNodes(type);
      b.requireNodes(size);
      b.remaining -= size;
    } else {
      type = checkType(b, entry[2], 1);
    }
    if (kind === "relation" && !(type.k === SET && isRowType((type as { of: Ty }).of))) throw new Invalid();
    b.leave(entry);
    read.push({ name, kind, type });
  }
  read.sort((x, y) => {
    ExpressionWork.lookup(xm);
    return compareText(b.m, x.name, y.name);
  });
  for (let i = 1; i < read.length; i += 1) {
    ExpressionWork.lookup(xm);
    if (compareText(b.m, read[i - 1]!.name, read[i]!.name) === 0) throw new Invalid();
  }
  return Object.freeze({
    names: Object.freeze(read.map((d) => d.name)),
    kinds: Object.freeze(read.map((d) => d.kind)),
    types: Object.freeze(read.map((d) => d.type)),
  });
}

/** State of one check: the remaining occurrences and visits, the arrays on the current path and
 * the names bound by the enclosing Some arms, outermost first. */
export class Compile {
  remaining = MAX_EXPRESSION_OCCURRENCES;
  readonly visits: Visits = { left: MAX_CHECK_VISITS };
  binders: string[] = [];
  binderTypes: Ty[] = [];
  /** In a correction rule (docs/alg2/3-30-matching.md), the current test's matching, pointer, exists
   * and correlate sites in tree order. Undefined outside a rule. */
  sites: Site[] | undefined = undefined;
  /** Site kinds across all tests in order, indexed by the plan's offsets. */
  readonly kinds: number[] = [];
  /** Inside an argument of a correction form, where no correction form can occur. */
  inPredicate = false;
  /** The option binders active outside the current predicate: not readable there, and reserved. */
  reserved: readonly string[] = [];
  /** Matching and pointer predicates and the correlate key E see {p Pointer, pair}
   * with the rule's resolved pair type (docs/alg2/3-32-endpoints.md). */
  env: Ty | undefined = undefined;
  /** In a correction rule, the resolved pair type: the current row of an exists site's key E. */
  pair: Ty | undefined = undefined;
  /** In a program instruction (docs/alg2/3-39-policy.md), the resolvers of embedded literal pairs
   * and type items and the program's whole local namespace. Undefined elsewhere. */
  context: ProgramState | undefined = undefined;
  /** In a program rule (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md), the Set type of
   * each resolved exists or correlate operand in appearance order. Undefined elsewhere. */
  operands: readonly Ty[] | undefined = undefined;
  readonly path = new Set<object>();
  readonly b: Build;
  readonly xm: ExpressionWork;
  readonly decls: Declarations;
  /** The current record type. A match checks its right key after its left key under the same
   * allowances, with the right row type in place of the left. */
  row: Ty | undefined;
  constructor(b: Build, xm: ExpressionWork, row: Ty | undefined, decls: Declarations) {
    this.b = b;
    this.xm = xm;
    this.row = row;
    this.decls = decls;
  }

  /** A supplied count of operands, each at least one occurrence, checked before any is read. */
  requireOccurrences(count: number): void {
    if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
    if (count > this.remaining) {
      throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_OCCURRENCES} occurrences`);
    }
  }
}

function node(op: number, ty: Ty, kids: readonly Node[], at = 0, p: P = NONE, size = 0): Node {
  return Object.freeze({ op, ty, kids: Object.freeze(kids), at, p, size });
}

/** A constructor's type, with its expanded size and levels checked against the 3.1 limits. */
function constructed(c: Compile, ty: Ty, kids: readonly Node[], op = X_RECORD, at = 0): Node {
  const size = typeNodes(ty);
  ExpressionWork.inferred(c.xm, size);
  if (size > MAX_NODES) throw new ExecutionLimit(`an inferred type exceeds ${MAX_NODES} expanded nodes`);
  if (typeLevels(ty) > MAX_TYPE_LEVELS) throw new ExecutionLimit(`an inferred type exceeds ${MAX_TYPE_LEVELS} levels`);
  return node(op, ty, kids, at, NONE, size);
}

/** A variant code 0 through 9, spelled as a tuple position is. */
function variantCode(tag: unknown): number {
  if (!isPosition(tag) || tag >= TARGET) throw new Invalid();
  return tag;
}

/** A nonempty Text binder or local name. */
function localName(c: Compile, name: unknown): string {
  if (typeof name !== "string" || name === "") throw new Invalid();
  return c.b.text(name);
}

/** The depth of the active binder with this name, or -1. One name comparison per binder scanned,
 * innermost first. At most MAX_EXPRESSION_LEVELS - 1 binders are active. */
function findBinder(c: Compile, name: string): number {
  for (let i = c.binders.length - 1; i >= 0; i -= 1) {
    ExpressionWork.lookup(c.xm);
    if (compareText(c.b.m, name, c.binders[i]!) === 0) return i;
  }
  return -1;
}

/** Whether an option binder outside the current rule predicate has this name. One name
 * comparison per reserved binder scanned. Outside a predicate there are none. */
function isReserved(c: Compile, name: string): boolean {
  for (let i = c.reserved.length - 1; i >= 0; i -= 1) {
    ExpressionWork.lookup(c.xm);
    if (compareText(c.b.m, name, c.reserved[i]!) === 0) return true;
  }
  return false;
}

/** The four endpoint fields of 11 §4 in Text order, with weights 1, 2, 4 and 8. */
export const ENDPOINTS: readonly string[] = Object.freeze(["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"]);

// A type a rule's resolution pass already read and checked, with its declaration nodes charged
// (docs/alg2/3-32-endpoints.md). Only that pass makes one, so ordinary syntax never holds one.
export class CheckedTypeInput {
  readonly #ty: Ty;
  constructor(ty: Ty) {
    this.#ty = ty;
    Object.freeze(this);
  }
  /** The checked type, or undefined for anything else. A brand check calls no host code. */
  static of(x: unknown): Ty | undefined {
    return typeof x === "object" && x !== null && #ty in x ? x.#ty : undefined;
  }
}

export function compile(c: Compile, syntax: unknown, level: number): Node {
  if (level > MAX_EXPRESSION_LEVELS) throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_LEVELS} levels`);
  if (!Array.isArray(syntax)) throw new Invalid();
  if (c.path.has(syntax)) throw new Invalid(); // a cycle
  c.requireOccurrences(1);
  c.remaining--;
  ExpressionWork.checked(c.xm);
  c.path.add(syntax);
  const length: number = syntax.length;
  if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
  const tag: unknown = syntax[0];
  const arity = (n: number) => {
    if (length !== n) throw new Invalid();
  };
  let result: Node;
  switch (tag) {
    case "literal": {
      arity(2);
      let literal: unknown = syntax[1];
      // A program supplies the embedded [type, payload] item, decoded only when reached.
      if (c.context !== undefined && Array.isArray(literal)) literal = c.context.literal(literal);
      if (typeof literal !== "object" || literal === null) throw new Invalid();
      if (!isChecked(literal)) {
        if (literal instanceof Value) throw new TypeError("expected a checked Value from makeValue");
        throw new Invalid();
      }
      const { type, payload } = open(literal);
      result = node(X_LITERAL, type, [], 0, payload);
      break;
    }
    case "row": {
      arity(1);
      if (c.row === undefined) throw new Invalid();
      result = node(X_ROW, c.row, []);
      break;
    }
    case "param": {
      arity(2);
      const name: unknown = syntax[1];
      if (typeof name !== "string") throw new Invalid();
      const at = findName(c.b.m, c.decls.names, name, c.xm);
      if (at < 0 || c.decls.kinds[at] !== "value") throw new Invalid();
      result = node(X_PARAM, c.decls.types[at]!, [], at);
      break;
    }
    case "record": {
      arity(2);
      const fields: unknown = syntax[1];
      if (!Array.isArray(fields)) throw new Invalid();
      const count: number = fields.length;
      c.requireOccurrences(count);
      const names: string[] = [];
      const kids: Node[] = [];
      for (let i = 0; i < count; i += 1) {
        const pair: unknown = fields[i];
        if (!Array.isArray(pair) || pair.length !== 2) throw new Invalid();
        const name = c.b.text(pair[0]);
        if (i > 0) {
          ExpressionWork.lookup(c.xm);
          if (compareText(c.b.m, names[i - 1]!, name) >= 0) throw new Invalid();
        }
        names.push(name);
        kids.push(compile(c, pair[1], level + 1));
      }
      const ty: Ty = count === 0
        ? emptyRecord()
        : Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(kids.map((k) => k.ty)) });
      result = constructed(c, ty, kids);
      break;
    }
    case "tuple": {
      arity(2);
      const items: unknown = syntax[1];
      if (!Array.isArray(items)) throw new Invalid();
      const count: number = items.length;
      if (count === 0) throw new Invalid();
      c.requireOccurrences(count);
      const kids: Node[] = [];
      for (let i = 0; i < count; i += 1) kids.push(compile(c, items[i], level + 1));
      result = constructed(c, Object.freeze({ k: TUPLE, types: Object.freeze(kids.map((k) => k.ty)) }), kids);
      break;
    }
    case "field": {
      arity(3);
      const of = compile(c, syntax[1], level + 1);
      const selector: unknown = syntax[2];
      // In a rule an endpoint selection on the pair was resolved before typing (11 §4).
      const ty = of.ty;
      let at: number;
      let fieldTy: Ty;
      let op = X_FIELD;
      if (ty.k === RECORD && typeof selector === "string") {
        const r = ty as Extract<Ty, { k: typeof RECORD }>;
        at = findName(c.b.m, r.names, selector, c.xm);
        if (at < 0) throw new Invalid();
        fieldTy = r.types[at]!;
      } else if (ty.k === TUPLE && isPosition(selector)) {
        const types = (ty as { types: readonly Ty[] }).types;
        if (selector >= types.length) throw new Invalid();
        at = selector;
        fieldTy = types[at]!;
      } else if (KINDS[ty.k] === "external" && typeof selector === "string" && EXTERNAL_COMPONENTS.includes(selector)) {
        // docs/alg2/3-56-reference-prefixes.md, item 1: the exact selector on an External operand
        // gives that Text component. A Target, an Option or any other type is not External.
        at = EXTERNAL_COMPONENTS.indexOf(selector);
        fieldTy = TEXT;
      } else if (ty.k === OCCURRENCE.k && typeof selector === "string" && OCCURRENCE_COMPONENTS.includes(selector)) {
        // docs/alg2/3-57-occurrences.md, item 2: ref gives the Ref and position the exact Number. A
        // Target or an Option is not an Occurrence, and the host spelling address is no selector.
        at = OCCURRENCE_COMPONENTS.indexOf(selector);
        fieldTy = at === 0 ? REF : NUMBER;
        op = X_ADDRESS;
      } else if (ty.k === BYTES.k && typeof selector === "string" && BYTES_COMPONENTS.includes(selector)) {
        // docs/alg2/3-58-bytes.md, item 1: a scalar tag check, no structural visit. media gives the
        // checked Text with no inferred node. octets gives List(Number): its two inferred type nodes
        // are counted here. A Target or an Option is not Bytes, and contents is no selector.
        result = selector === "media" ? node(X_MEDIA, TEXT, [of]) : constructed(c, OCTETS_TY, [of], X_OCTETS);
        break;
      } else {
        throw new Invalid();
      }
      result = node(op, fieldTy, [of], at);
      break;
    }
    case "eq":
    case "ne":
    case "lt":
    case "le":
    case "gt":
    case "ge": {
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (!typeEqual(c.b.m, left.ty, right.ty, c.visits)) throw new Invalid();
      result = node(X_COMPARE, BOOL, [left, right], COMPARISONS.indexOf(tag));
      break;
    }
    case "prefix": {
      // docs/alg2/3-56-reference-prefixes.md, item 2: arity, then E and F as for a comparison, then
      // both must be Text. A local stop inside either operand precedes this type check.
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (left.ty.k !== TEXT.k || right.ty.k !== TEXT.k) throw new Invalid();
      result = node(X_PREFIX, BOOL, [left, right]);
      break;
    }
    case "occurrence": {
      // docs/alg2/3-57-occurrences.md, item 1: arity, then E and F, then a Ref and a Number. A local
      // stop inside either operand precedes these tag checks, which visit no type structure. The
      // inferred Option(Occurrence) takes two nodes.
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (left.ty.k !== REF.k || right.ty.k !== NUMBER.k) throw new Invalid();
      result = constructed(c, optionOf(OCCURRENCE), [left, right], X_OCCURRENCE);
      break;
    }
    case "member": {
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (right.ty.k !== SET || !typeEqual(c.b.m, left.ty, (right.ty as { of: Ty }).of, c.visits)) throw new Invalid();
      result = node(X_MEMBER, BOOL, [left, right]);
      break;
    }
    case "not": {
      arity(2);
      const operand = compile(c, syntax[1], level + 1);
      if (operand.ty.k !== BOOL.k) throw new Invalid();
      result = node(X_NOT, BOOL, [operand]);
      break;
    }
    case "and":
    case "or": {
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (left.ty.k !== BOOL.k || right.ty.k !== BOOL.k) throw new Invalid();
      result = node(tag === "and" ? X_AND : X_OR, BOOL, [left, right]);
      break;
    }
    case "if": {
      arity(4);
      const condition = compile(c, syntax[1], level + 1);
      const then = compile(c, syntax[2], level + 1);
      const otherwise = compile(c, syntax[3], level + 1);
      if (condition.ty.k !== BOOL.k || !typeEqual(c.b.m, then.ty, otherwise.ty, c.visits)) throw new Invalid();
      result = node(X_IF, then.ty, [condition, then, otherwise]);
      break;
    }
    case "inject": {
      arity(3);
      const v = variantCode(syntax[1]);
      const payload = compile(c, syntax[2], level + 1);
      if (payload.ty.k !== v) throw new Invalid();
      result = constructed(c, SCALARS[TARGET]!, [payload], X_INJECT, v);
      break;
    }
    case "is":
    case "extract": {
      arity(3);
      const v = variantCode(syntax[1]);
      const of = compile(c, syntax[2], level + 1);
      if (of.ty.k !== TARGET) throw new Invalid();
      result = tag === "is" ? node(X_IS, BOOL, [of], v) : constructed(c, optionOf(SCALARS[v]!), [of], X_EXTRACT, v);
      break;
    }
    case "none": {
      arity(2);
      result = constructed(c, optionOf(suppliedType(c, syntax[1])), [], X_NONE);
      break;
    }
    case "some": {
      arity(2);
      const of = compile(c, syntax[1], level + 1);
      result = constructed(c, optionOf(of.ty), [of], X_SOME);
      break;
    }
    case "list":
    case "set": {
      // docs/alg2/3-52-collection-items.md, items 1 and 2: arity, then T as `none` reads its type,
      // then the items array. Room for its length comes before any entry is read. Each entry is
      // checked against T by full type equality as soon as it is checked, so the first fault wins.
      arity(3);
      const of = suppliedType(c, syntax[1]);
      const items: unknown = syntax[2];
      if (!Array.isArray(items)) throw new Invalid();
      const count: number = items.length;
      c.requireOccurrences(count);
      const kids: Node[] = [];
      for (let i = 0; i < count; i += 1) {
        const item = compile(c, items[i], level + 1);
        if (!typeEqual(c.b.m, item.ty, of, c.visits)) throw new Invalid();
        kids.push(item);
      }
      // The inferred collection type, its wrapper included, even with no items.
      const list = tag === "list";
      result = constructed(c, Object.freeze({ k: list ? LIST : SET, of }), kids, list ? X_LIST : X_SET);
      break;
    }
    case "case": {
      arity(5);
      const option = compile(c, syntax[1], level + 1);
      if (option.ty.k !== OPTION) throw new Invalid();
      const absent = compile(c, syntax[2], level + 1);
      const name = localName(c, syntax[3]);
      // A binder never shadows a parameter, used or not and of either kind, an active binder or,
      // inside a rule predicate, a binder outside it.
      if (findName(c.b.m, c.decls.names, name, c.xm) >= 0 || findBinder(c, name) >= 0 || isReserved(c, name)) {
        throw new Invalid();
      }
      // In a program a binder also avoids every parameter, slot, import and instruction name,
      // later ones included (11 §2).
      if (c.context !== undefined && findName(c.b.m, c.context.names, name, c.xm) >= 0) throw new Invalid();
      c.binders.push(name);
      c.binderTypes.push((option.ty as { of: Ty }).of);
      const present = compile(c, syntax[4], level + 1);
      c.binders.pop();
      c.binderTypes.pop();
      if (!typeEqual(c.b.m, absent.ty, present.ty, c.visits)) throw new Invalid();
      result = node(X_CASE, absent.ty, [option, absent, present]);
      break;
    }
    case "local": {
      arity(2);
      const at = findBinder(c, localName(c, syntax[1]));
      if (at < 0) throw new Invalid();
      result = node(X_LOCAL, c.binderTypes[at]!, [], at);
      break;
    }
    case "mul":
    case "add":
    case "sub":
    case "div": {
      // Only subtraction accepts two Times. Division wraps the result in Option(Number).
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (tag === "sub" && left.ty.k === TIME.k && right.ty.k === TIME.k) {
        result = node(X_ELAPSED, NUMBER, [left, right]);
        break;
      }
      if (left.ty.k !== NUMBER.k || right.ty.k !== NUMBER.k) throw new Invalid();
      // The Option result is a constructed value, counted as `some` and `extract` count theirs.
      if (tag === "div") {
        result = constructed(c, optionOf(NUMBER), [left, right], X_DIV);
      } else {
        const op = tag === "add" ? X_ADD : tag === "sub" ? X_SUB : X_MUL;
        result = node(op, NUMBER, [left, right]);
      }
      break;
    }
    case "matching":
    case "pointer": {
      // Only in a test of a rule, never inside a predicate (11 §4, docs/alg2/3-30-matching.md and
      // docs/alg2/3-35-source-pointers.md). Both see the same record {p Pointer, pair}.
      if (c.sites === undefined || c.inPredicate) throw new Invalid();
      arity(2);
      // The predicate sees the record {p, pair} and the value parameters. The outer binders stay
      // reserved but unreadable, so a local inside starts a fresh stack.
      const outer = { row: c.row, binders: c.binders, types: c.binderTypes };
      c.inPredicate = true;
      c.reserved = outer.binders;
      c.row = c.env;
      c.binders = [];
      c.binderTypes = [];
      const predicate = compile(c, syntax[1], level + 1);
      c.inPredicate = false;
      c.reserved = [];
      c.row = outer.row;
      c.binders = outer.binders;
      c.binderTypes = outer.types;
      if (predicate.ty.k !== BOOL.k) throw new Invalid();
      const kind = tag === "pointer" ? POINTER_SITE : MATCHING_SITE;
      result = node(X_RULE_SITE, BOOL, [], c.sites.length);
      c.sites.push(Object.freeze({ kind, predicate, relation: -1, left: null, right: null }));
      c.kinds.push(kind);
      break;
    }
    case "exists":
    case "correlate": {
      // Only in a test of a rule, never inside an argument of a correction form (11 §4,
      // docs/alg2/3-37-earlier-rows.md and docs/alg2/3-38-correlate.md). A is [name] for a declared
      // relation; a value parameter of the same type never supplies it. For exists E sees the pair,
      // for correlate the record {p, pair}. F sees one row of G. The predicate sees {g, pair} for
      // exists and {g, p, pair} for correlate. Each starts with the value parameters and a fresh
      // stack of locals. The outer binders stay reserved but unreadable inside all three.
      if (c.sites === undefined || c.inPredicate) throw new Invalid();
      arity(5);
      const correlate = tag === "correlate";
      let relation: number;
      let gRow: Ty;
      if (c.operands !== undefined) {
        // A program rule (docs/alg2/3-48-program-grants.md): the resolution pass resolved A and kept
        // its appearance number; it is bound after the declarations and has no name.
        const j = (syntax[1] as Snap)[0] as number;
        relation = c.decls.names.length + j;
        gRow = (c.operands[j] as { of: Ty }).of;
      } else {
        relation = relationOperand(c.b, c.xm, c.decls, syntax[1]);
        gRow = (c.decls.types[relation] as { of: Ty }).of;
      }
      const outer = { row: c.row, binders: c.binders, types: c.binderTypes };
      c.inPredicate = true;
      c.reserved = outer.binders;
      const argument = (row: Ty, x: unknown): Node => {
        c.row = row;
        c.binders = [];
        c.binderTypes = [];
        return compile(c, x, level + 1);
      };
      const left = argument(correlate ? c.env! : c.pair!, syntax[2]);
      const right = argument(gRow, syntax[3]);
      // The two keys have exactly the same type, under the rule's shared visit allowance.
      if (!typeEqual(c.b.m, left.ty, right.ty, c.visits)) throw new Invalid();
      const env = correlate ? recordTy(["g", "p", "pair"], [gRow, POINTER_TY, c.pair!]) : recordTy(["g", "pair"], [gRow, c.pair!]);
      const predicate = argument(env, syntax[4]);
      c.inPredicate = false;
      c.reserved = [];
      c.row = outer.row;
      c.binders = outer.binders;
      c.binderTypes = outer.types;
      if (predicate.ty.k !== BOOL.k) throw new Invalid();
      const kind = correlate ? CORRELATE_SITE : EXISTS_SITE;
      result = node(X_RULE_SITE, BOOL, [], c.sites.length);
      c.sites.push(Object.freeze({ kind, predicate, relation, left, right }));
      c.kinds.push(kind);
      break;
    }
    default:
      // Instruction tags and anything else are not row expressions.
      throw new Invalid();
  }
  c.path.delete(syntax);
  return result;
}

/**
 * The type supplied to `none`, `list` or `set`. It shares the allowance of the row type and the
 * declarations. A rule's resolution pass has already read, checked and charged it.
 */
function suppliedType(c: Compile, supplied: unknown): Ty {
  let input = supplied;
  let of = CheckedTypeInput.of(input);
  if (of !== undefined) return of;
  if (c.context !== undefined) {
    // A program supplies the type item itself, read under the strict wire rules when reached.
    input = c.context.type(input);
    if (input === null) throw new Invalid();
  }
  const before = c.b.remaining;
  of = checkType(c.b, input, 1);
  ExpressionWork.declarationNodes(c.xm, before - c.b.remaining);
  return of;
}

/**
 * checkExpression for one value argument of a call in a program (docs/alg2/3-41-calls.md): no
 * current row, only the caller's value parameters declared, the program's resolvers and whole local
 * namespace, under the landed standalone allowances of one expression check. Invalid-program, or a
 * checked expression whose type the caller compares with the formal's.
 */
export function checkProgramExpression(
  syntax: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: ExpressionWork,
): CheckExpressionResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const state = openContext(context);
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    const decls = declarations(b, meter, parameters, true);
    ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
    const c = new Compile(b, meter, undefined, decls);
    c.context = state;
    const root = compile(c, syntax, 1);
    return { ok: true, expression: makeExpression(root, undefined, decls) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/** Whether a checked expression has exactly a checked program type, sharing both trees. */
export function expressionHasType(expression: CheckedExpression, type: ProgramType, meter: ValueWork): boolean {
  return typeEqual(meter, openExpression(expression).root.ty, openProgramType(type));
}

/** The distinct value parameter names a checked expression reads, in Text order. */
export function expressionParameters(expression: CheckedExpression, meter: ExpressionWork): string[] {
  const x = openExpression(expression);
  return parametersRead(x.decls, [x.root], meter);
}

/** The distinct value parameter names the given trees read, in Text order. One lookup per node visited. */
export function parametersRead(decls: Declarations, roots: readonly Node[], meter: ExpressionWork): string[] {
  const seen = new Uint8Array(decls.names.length);
  const stack: Node[] = [...roots];
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  return decls.names.filter((_, i) => seen[i] === 1);
}

/** `[parameterName]` naming a relation parameter. `[instructionName, resultLabel]` is deferred. */
export function relationOperand(b: Build, xm: ExpressionWork, decls: Declarations, operand: unknown): number {
  if (!Array.isArray(operand)) throw new Invalid();
  const length: number = operand.length;
  if (length === 2) {
    if (b.text(operand[0]) === "" || b.text(operand[1]) === "") throw new Invalid();
    throw new Unimplemented("an earlier-instruction operand is not implemented");
  }
  if (length !== 1) throw new Invalid();
  const name = b.text(operand[0]);
  if (name === "") throw new Invalid();
  const at = findName(b.m, decls.names, name, xm);
  // A value parameter never supplies a relation operand, even when its type is Set(R).
  if (at < 0 || decls.kinds[at] !== "relation") throw new Invalid();
  return at;
}

/** One appearance of rule syntax as the resolution pass read it: a frozen private array in the
 * caller's shape. Literals keep their checked handles. A `none` holds its checked type. */
export type Snap = readonly unknown[];
