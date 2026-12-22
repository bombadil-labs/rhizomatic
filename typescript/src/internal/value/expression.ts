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
  return checkSyntax(meter, (b) => {
    const rowTy = row === undefined ? undefined : checkType(b, row, 1);
    if (rowTy !== undefined && !isRowType(rowTy)) throw new Invalid();
    const decls = declared(b, meter, parameters, false);
    const root = compile(new Compile(b, meter, rowTy, decls), syntax, 1);
    return { ok: true, expression: makeExpression(root, rowTy, decls) };
  });
}

export type InvalidProgram = { readonly ok: false; readonly reason: "invalid-program" };

/** One check under one allowance of type nodes. The first fault is invalid-program; limits and host errors propagate. */
export function checkSyntax<T>(meter: ExpressionWork, check: (b: Build) => T): T | InvalidProgram {
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    return check(b);
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/** The declarations, then the charge for every type node this check has read so far. */
export function declared(b: Build, meter: ExpressionWork, parameters: unknown, program: boolean): Declarations {
  const decls = declarations(b, meter, parameters, program);
  ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
  return decls;
}

/** The tag and length of an instruction, whose operands are still unread. */
export function instruction(item: unknown): { readonly item: readonly unknown[]; readonly tag: unknown; readonly length: number } {
  if (!Array.isArray(item)) throw new Invalid();
  const length: number = item.length;
  if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
  return { item, tag: item[0], length };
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

/**
 * One reading of expression syntax: the occurrences left and the arrays on the current path. Two
 * readers share it. Compile types an expression. Resolve first copies the syntax of a whole rule,
 * so that a rule stops at the same place as an expression would.
 */
export abstract class SyntaxReader {
  remaining = MAX_EXPRESSION_OCCURRENCES;
  readonly path = new Set<object>();
  readonly b: Build;
  readonly xm: ExpressionWork;
  /** In a program instruction, the resolvers of embedded literal pairs and type items and the
   * program's whole local namespace. */
  readonly context: ProgramState | undefined;
  constructor(b: Build, xm: ExpressionWork, context: ProgramState | undefined) {
    this.b = b;
    this.xm = xm;
    this.context = context;
  }
  /** Charges one occurrence to this reader's own counter. */
  protected abstract count(): void;

  /** A supplied count of operands, each at least one occurrence, checked before any is read. */
  requireOccurrences(count: number): void {
    if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
    if (count > this.remaining) throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_OCCURRENCES} occurrences`);
  }

  /** Begins one occurrence: level, shape, no cycle, room, tag. The caller checks the arity first and ends with path.delete. */
  enter(syntax: unknown, level: number): { readonly form: readonly unknown[]; readonly tag: unknown; readonly length: number } {
    if (level > MAX_EXPRESSION_LEVELS) throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_LEVELS} levels`);
    if (!Array.isArray(syntax)) throw new Invalid();
    if (this.path.has(syntax)) throw new Invalid(); // a cycle
    this.requireOccurrences(1);
    this.remaining--;
    this.count();
    this.path.add(syntax);
    const { tag, length } = instruction(syntax);
    return { form: syntax, tag, length };
  }

  /** A program supplies the embedded [type, payload] item, decoded only when reached. */
  literal(x: unknown): Value {
    const literal = this.context !== undefined && Array.isArray(x) ? this.context.literal(x) : x;
    if (typeof literal !== "object" || literal === null) throw new Invalid();
    if (!isChecked(literal)) {
      if (literal instanceof Value) throw new TypeError("expected a checked Value from makeValue");
      throw new Invalid();
    }
    return literal as Value;
  }

  /** A type inside an expression shares the allowance of the declarations. A program supplies the
   * type item itself, read under the strict wire rules when reached. */
  type(x: unknown): Ty {
    const input = this.context === undefined ? x : this.context.type(x);
    if (this.context !== undefined && input === null) throw new Invalid();
    const before = this.b.remaining;
    const ty = checkType(this.b, input, 1);
    ExpressionWork.declarationNodes(this.xm, before - this.b.remaining);
    return ty;
  }

  /** A sequence of operands, with room for all before any is read, each read once in order. */
  items<T>(x: unknown, read: (item: unknown) => T): T[] {
    if (!Array.isArray(x)) throw new Invalid();
    const count: number = x.length;
    this.requireOccurrences(count);
    const out: T[] = [];
    for (let i = 0; i < count; i += 1) out.push(read(x[i]));
    return out;
  }
}

/** A pair of a sequence, such as the [name, operand] of a record field, with both items unread. */
export function operandPair(x: unknown): readonly unknown[] {
  if (!Array.isArray(x) || x.length !== 2) throw new Invalid();
  return x;
}

/** State of one check: the remaining visits and the names bound by the enclosing Some arms,
 * outermost first. */
export class Compile extends SyntaxReader {
  readonly visits: Visits = { left: MAX_CHECK_VISITS };
  binders: string[] = [];
  binderTypes: Ty[] = [];
  /** In a correction rule (11 §4), the current test's matching, pointer, exists and correlate sites
   * in tree order. Undefined outside a rule. */
  sites: Site[] | undefined = undefined;
  /** Site kinds across all tests in order, indexed by the plan's offsets. */
  readonly kinds: number[] = [];
  /** Inside an argument of a correction form, where no correction form can occur. */
  inPredicate = false;
  /** The option binders active outside the current predicate: not readable there, and reserved. */
  reserved: readonly string[] = [];
  /** Matching and pointer predicates and the correlate key E see {p Pointer, pair} with the rule's
   * resolved pair type. */
  env: Ty | undefined = undefined;
  /** In a correction rule, the resolved pair type: the current row of an exists site's key E. */
  pair: Ty | undefined = undefined;
  /** In a program rule, the Set type of each resolved exists or correlate operand in appearance
   * order. Undefined elsewhere. */
  operands: readonly Ty[] | undefined = undefined;
  readonly decls: Declarations;
  /** The current record type. A match checks its right key after its left key under the same
   * allowances, with the right row type in place of the left. */
  row: Ty | undefined;
  constructor(b: Build, xm: ExpressionWork, row: Ty | undefined, decls: Declarations, context?: ProgramState) {
    super(b, xm, context);
    this.row = row;
    this.decls = decls;
  }
  protected override count(): void { ExpressionWork.checked(this.xm); }

  /**
   * Begins the arguments of one correction form. The outer binders stay reserved but unreadable
   * inside all of them (11 §4). Returns what endArguments restores.
   */
  beginArguments(): Pick<Compile, "row" | "binders" | "binderTypes"> {
    const outer = { row: this.row, binders: this.binders, binderTypes: this.binderTypes };
    this.inPredicate = true;
    this.reserved = this.binders;
    return outer;
  }

  /** One argument, with its own row, the value parameters and no locals. */
  argument(row: Ty | undefined, x: unknown, level: number): Node {
    this.row = row;
    this.binders = [];
    this.binderTypes = [];
    return compile(this, x, level);
  }

  endArguments(outer: Pick<Compile, "row" | "binders" | "binderTypes">): void {
    this.inPredicate = false;
    this.reserved = [];
    this.row = outer.row;
    this.binders = outer.binders;
    this.binderTypes = outer.binderTypes;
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

/** Types one occurrence after its operands, left to right. The first fault or local limit decides. */
export function compile(c: Compile, syntax: unknown, level: number): Node {
  const { form, tag, length } = c.enter(syntax, level);
  const arity = (n: number) => {
    if (length !== n) throw new Invalid();
  };
  const operand = (i: number) => compile(c, form[i], level + 1);
  let result: Node;
  switch (tag) {
    case "literal": {
      arity(2);
      const { type, payload } = open(c.literal(form[1]));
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
      const name: unknown = form[1];
      if (typeof name !== "string") throw new Invalid();
      const at = findName(c.b.m, c.decls.names, name, c.xm);
      if (at < 0 || c.decls.kinds[at] !== "value") throw new Invalid();
      result = node(X_PARAM, c.decls.types[at]!, [], at);
      break;
    }
    case "record": {
      arity(2);
      const names: string[] = [];
      const kids = c.items(form[1], (field) => {
        const pair = operandPair(field);
        const name = c.b.text(pair[0]);
        if (names.length > 0) {
          ExpressionWork.lookup(c.xm);
          if (compareText(c.b.m, names.at(-1)!, name) >= 0) throw new Invalid();
        }
        names.push(name);
        return compile(c, pair[1], level + 1);
      });
      const ty: Ty = kids.length === 0
        ? emptyRecord()
        : Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(kids.map((k) => k.ty)) });
      result = constructed(c, ty, kids);
      break;
    }
    case "tuple": {
      arity(2);
      const kids = c.items(form[1], (item) => compile(c, item, level + 1));
      if (kids.length === 0) throw new Invalid();
      result = constructed(c, Object.freeze({ k: TUPLE, types: Object.freeze(kids.map((k) => k.ty)) }), kids);
      break;
    }
    case "field": {
      arity(3);
      const of = operand(1);
      result = selected(c, of, form[2]);
      break;
    }
    case "eq":
    case "ne":
    case "lt":
    case "le":
    case "gt":
    case "ge": {
      arity(3);
      const [left, right] = [operand(1), operand(2)];
      if (!typeEqual(c.b.m, left.ty, right.ty, c.visits)) throw new Invalid();
      result = node(X_COMPARE, BOOL, [left, right], COMPARISONS.indexOf(tag));
      break;
    }
    case "prefix": {
      arity(3);
      const [left, right] = [operand(1), operand(2)];
      if (left.ty.k !== TEXT.k || right.ty.k !== TEXT.k) throw new Invalid();
      result = node(X_PREFIX, BOOL, [left, right]);
      break;
    }
    case "occurrence": {
      arity(3);
      const [left, right] = [operand(1), operand(2)];
      if (left.ty.k !== REF.k || right.ty.k !== NUMBER.k) throw new Invalid();
      result = constructed(c, optionOf(OCCURRENCE), [left, right], X_OCCURRENCE);
      break;
    }
    case "member": {
      arity(3);
      const [left, right] = [operand(1), operand(2)];
      if (right.ty.k !== SET || !typeEqual(c.b.m, left.ty, (right.ty as { of: Ty }).of, c.visits)) throw new Invalid();
      result = node(X_MEMBER, BOOL, [left, right]);
      break;
    }
    case "not": {
      arity(2);
      const of = operand(1);
      if (of.ty.k !== BOOL.k) throw new Invalid();
      result = node(X_NOT, BOOL, [of]);
      break;
    }
    case "and":
    case "or": {
      arity(3);
      const [left, right] = [operand(1), operand(2)];
      if (left.ty.k !== BOOL.k || right.ty.k !== BOOL.k) throw new Invalid();
      result = node(tag === "and" ? X_AND : X_OR, BOOL, [left, right]);
      break;
    }
    case "if": {
      arity(4);
      const [condition, then, otherwise] = [operand(1), operand(2), operand(3)];
      if (condition.ty.k !== BOOL.k || !typeEqual(c.b.m, then.ty, otherwise.ty, c.visits)) throw new Invalid();
      result = node(X_IF, then.ty, [condition, then, otherwise]);
      break;
    }
    case "inject": {
      arity(3);
      const v = variantCode(form[1]);
      const payload = operand(2);
      if (payload.ty.k !== v) throw new Invalid();
      result = constructed(c, SCALARS[TARGET]!, [payload], X_INJECT, v);
      break;
    }
    case "is":
    case "extract": {
      arity(3);
      const v = variantCode(form[1]);
      const of = operand(2);
      if (of.ty.k !== TARGET) throw new Invalid();
      result = tag === "is" ? node(X_IS, BOOL, [of], v) : constructed(c, optionOf(SCALARS[v]!), [of], X_EXTRACT, v);
      break;
    }
    case "none": {
      arity(2);
      result = constructed(c, optionOf(suppliedType(c, form[1])), [], X_NONE);
      break;
    }
    case "some": {
      arity(2);
      const of = operand(1);
      result = constructed(c, optionOf(of.ty), [of], X_SOME);
      break;
    }
    case "list":
    case "set": {
      arity(3);
      // Each item is compared with T as soon as it is checked, so the first fault wins.
      const of = suppliedType(c, form[1]);
      const kids = c.items(form[2], (x) => {
        const item = compile(c, x, level + 1);
        if (!typeEqual(c.b.m, item.ty, of, c.visits)) throw new Invalid();
        return item;
      });
      // The inferred collection type, its wrapper included, even with no items.
      const list = tag === "list";
      result = constructed(c, Object.freeze({ k: list ? LIST : SET, of }), kids, list ? X_LIST : X_SET);
      break;
    }
    case "case": {
      arity(5);
      const option = operand(1);
      if (option.ty.k !== OPTION) throw new Invalid();
      const absent = operand(2);
      const name = localName(c, form[3]);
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
      const present = operand(4);
      c.binders.pop();
      c.binderTypes.pop();
      if (!typeEqual(c.b.m, absent.ty, present.ty, c.visits)) throw new Invalid();
      result = node(X_CASE, absent.ty, [option, absent, present]);
      break;
    }
    case "local": {
      arity(2);
      const at = findBinder(c, localName(c, form[1]));
      if (at < 0) throw new Invalid();
      result = node(X_LOCAL, c.binderTypes[at]!, [], at);
      break;
    }
    case "mul":
    case "add":
    case "sub":
    case "div": {
      arity(3);
      // Only subtraction accepts two Times. Division wraps the result in Option(Number).
      const [left, right] = [operand(1), operand(2)];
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
      // Only in a test of a rule, never inside a predicate (11 §4). Both see the record {p Pointer, pair}.
      if (c.sites === undefined || c.inPredicate) throw new Invalid();
      arity(2);
      const outer = c.beginArguments();
      const predicate = c.argument(c.env, form[1], level + 1);
      c.endArguments(outer);
      result = siteNode(c, { kind: tag === "pointer" ? POINTER_SITE : MATCHING_SITE, predicate, relation: -1, left: null, right: null });
      break;
    }
    case "exists":
    case "correlate": {
      // Only in a test of a rule, never inside an argument of a correction form (11 §4). A is [name]
      // for a declared relation; a value parameter of the same type never supplies it. For exists E
      // sees the pair, for correlate the record {p, pair}. F sees one row of G. The predicate sees
      // {g, pair} for exists and {g, p, pair} for correlate.
      if (c.sites === undefined || c.inPredicate) throw new Invalid();
      arity(5);
      const correlate = tag === "correlate";
      let relation: number;
      let gRow: Ty;
      if (c.operands !== undefined) {
        // In a program rule the resolution pass resolved A and kept its appearance number; it is
        // bound after the declarations and has no name.
        const j = (form[1] as Snap)[0] as number;
        relation = c.decls.names.length + j;
        gRow = (c.operands[j] as { of: Ty }).of;
      } else {
        relation = relationOperand(c.b, c.xm, c.decls, form[1]);
        gRow = (c.decls.types[relation] as { of: Ty }).of;
      }
      const outer = c.beginArguments();
      const left = c.argument(correlate ? c.env : c.pair, form[2], level + 1);
      const right = c.argument(gRow, form[3], level + 1);
      // The two keys have exactly the same type, under the rule's shared visit allowance.
      if (!typeEqual(c.b.m, left.ty, right.ty, c.visits)) throw new Invalid();
      const env = correlate ? recordTy(["g", "p", "pair"], [gRow, POINTER_TY, c.pair!]) : recordTy(["g", "pair"], [gRow, c.pair!]);
      const predicate = c.argument(env, form[4], level + 1);
      c.endArguments(outer);
      result = siteNode(c, { kind: correlate ? CORRELATE_SITE : EXISTS_SITE, predicate, relation, left, right });
      break;
    }
    default:
      // Instruction tags and anything else are not row expressions.
      throw new Invalid();
  }
  c.path.delete(form);
  return result;
}

/** The part of a record, tuple, External, Occurrence or Bytes that a selector names. No other type has parts. */
function selected(c: Compile, of: Node, selector: unknown): Node {
  const ty = of.ty;
  if (ty.k === TUPLE && isPosition(selector)) {
    const types = (ty as { types: readonly Ty[] }).types;
    if (selector >= types.length) throw new Invalid();
    return node(X_FIELD, types[selector]!, [of], selector);
  }
  if (typeof selector !== "string") throw new Invalid();
  if (ty.k === RECORD) {
    const r = ty as Extract<Ty, { k: typeof RECORD }>;
    const at = findName(c.b.m, r.names, selector, c.xm);
    if (at < 0) throw new Invalid();
    return node(X_FIELD, r.types[at]!, [of], at);
  }
  // The scalar tag alone decides, with no structural visit.
  if (KINDS[ty.k] === "external" && EXTERNAL_COMPONENTS.includes(selector)) {
    return node(X_FIELD, TEXT, [of], EXTERNAL_COMPONENTS.indexOf(selector));
  }
  if (ty.k === OCCURRENCE.k && OCCURRENCE_COMPONENTS.includes(selector)) {
    const at = OCCURRENCE_COMPONENTS.indexOf(selector);
    return node(X_ADDRESS, at === 0 ? REF : NUMBER, [of], at);
  }
  if (ty.k === BYTES.k && BYTES_COMPONENTS.includes(selector)) {
    // octets gives List(Number): its two inferred type nodes are counted here.
    return selector === "media" ? node(X_MEDIA, TEXT, [of]) : constructed(c, OCTETS_TY, [of], X_OCTETS);
  }
  throw new Invalid();
}

/** One correction form, whose predicate must be Bool, as the next site of the current test. */
function siteNode(c: Compile, site: Site): Node {
  if (site.predicate.ty.k !== BOOL.k) throw new Invalid();
  const result = node(X_RULE_SITE, BOOL, [], c.sites!.length);
  c.sites!.push(Object.freeze(site));
  c.kinds.push(site.kind);
  return result;
}

/** The type supplied to `none`, `list` or `set`. In a rule the resolution pass has already read and charged it. */
function suppliedType(c: Compile, supplied: unknown): Ty {
  return CheckedTypeInput.of(supplied) ?? c.type(supplied);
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
  return checkSyntax(meter, (b) => {
    const decls = declared(b, meter, parameters, true);
    const root = compile(new Compile(b, meter, undefined, decls, state), syntax, 1);
    return { ok: true, expression: makeExpression(root, undefined, decls) };
  });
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

/** The unread name of `[parameterName]`. `[instructionName, resultLabel]` is deferred. */
export function relationName(b: Build, operand: unknown): unknown {
  if (!Array.isArray(operand)) throw new Invalid();
  const length: number = operand.length;
  if (length === 2) {
    if (b.text(operand[0]) === "" || b.text(operand[1]) === "") throw new Invalid();
    throw new Unimplemented("an earlier-instruction operand is not implemented");
  }
  if (length !== 1) throw new Invalid();
  return operand[0];
}

/** The position of the relation parameter that an operand names. */
export function relationOperand(b: Build, xm: ExpressionWork, decls: Declarations, operand: unknown): number {
  const name = b.text(relationName(b, operand));
  if (name === "") throw new Invalid();
  const at = findName(b.m, decls.names, name, xm);
  // A value parameter never supplies a relation operand, even when its type is Set(R).
  if (at < 0 || decls.kinds[at] !== "relation") throw new Invalid();
  return at;
}

/** One appearance of rule syntax as the resolution pass read it: a frozen private array in the
 * caller's shape. Literals keep their checked handles. A `none` holds its checked type. */
export type Snap = readonly unknown[];
