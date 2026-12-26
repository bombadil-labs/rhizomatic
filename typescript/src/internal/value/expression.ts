// Row expression checking: spec/alg2/07-relations.md §1.

import { Unimplemented } from "../../limits.ts";
import { Budget } from "../budget.ts";
import {
  isChecked, KINDS, LIST, NONE, type Num, open, OPTION, type P, RECORD, SCALARS, SET, TARGET, TUPLE,
  type Ty, typeLevels, typeNodes, Value,
} from "./rep.ts";
import { compareText, findName, typeEqual } from "./order.ts";
import { Build, checkType, emptyRecord, Invalid, sequence } from "./construct.ts";
import { isPosition } from "./inspect.ts";
import { fmtType, safeName, safeText, showAtom, withWhy } from "../why.ts";
import {
  BOOL, BYTES, NUMBER, OCCURRENCE, OCTETS_TY, optionOf, POINTER_TY, recordTy, REF, TEXT, TIME,
} from "./types.ts";
import {
  type CheckedExpression, CORRELATE_SITE, type Declarations, EXISTS_SITE,
  MATCHING_SITE, type Node,
  type ParameterKind, POINTER_SITE, type ProgramContext, type ProgramDeclaration, type ProgramState,
  type ProgramType, type Site, X_ADD, X_ADDRESS, X_AND, X_CASE, X_COMPARE, X_DIV, X_ELAPSED,
  X_EXTRACT, X_FIELD, X_IF, X_INJECT, X_IS, X_LIST, X_LITERAL, X_LOCAL, X_MEDIA, X_MEMBER, X_MUL,
  X_NONE, X_NOT, X_OCCURRENCE, X_OCTETS, X_OR, X_PARAM, X_PREFIX, X_RECORD, X_ROW, X_RULE_SITE,
  X_SET, X_SOME, X_SUB,
} from "./plan.ts";

type CheckExpressionResult =
  | { readonly ok: true; readonly expression: CheckedExpression }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type RunExpressionResult =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly reason: "invalid-binding" };
/** Shared immutable Numbers 0/1..255/1 for Bytes.octets. */
export const OCTET_NUMBERS: readonly Num[] = Object.freeze(Array.from({ length: 256 }, (_, i) => Object.freeze({ n: BigInt(i), d: 1n, wn: 1, wd: 1 })));

const COMPARISONS = ["eq", "ne", "lt", "le", "gt", "ge"] as const;
const BYTES_COMPONENTS: readonly string[] = Object.freeze(["media", "octets"]);
/** Payload order: index equals component position. */
const OCCURRENCE_COMPONENTS: readonly string[] = Object.freeze(["ref", "position"]);
/** Payload order: index equals component position. */
const EXTERNAL_COMPONENTS: readonly string[] = Object.freeze(["scheme", "locator", "version"]);

export function isRowType(ty: Ty): boolean {
  return ty.k === RECORD || ty.k === TUPLE;
}

type InvalidProgram = { readonly ok: false; readonly reason: "invalid-program" };

export const fmtTy = (ty: Ty): string => fmtType(ty);

/** One check under one allowance of type nodes. The first fault is invalid-program; limits and host errors propagate. */
export function checkSyntax<T>(check: (b: Build) => T, budget: Budget = new Budget()): T | InvalidProgram {
  const b = new Build(budget);
  try {
    return check(b);
  } catch (error) {
    if (error instanceof Invalid) return withWhy({ ok: false, reason: "invalid-program" }, error.why);
    throw error;
  }
}

export function declared(b: Build, parameters: unknown, program: boolean): Declarations {
  if (program && typeof parameters === "object" && parameters !== null && !Array.isArray(parameters)) {
    const decls = parameters as Declarations;
    if (decls.valueTypeNodes !== undefined) b.consumeNodes(decls.valueTypeNodes);
    if (decls.relations !== undefined) {
      for (const ty of decls.relations.types) b.consumeNodes(typeNodes(ty));
    }
    return decls;
  }
  return declarations(b, parameters, program);
}

/** The tag and length of an instruction, whose operands are still unread. */
export function instruction(item: unknown): { readonly item: readonly unknown[]; readonly tag: unknown; readonly length: number } {
  if (!Array.isArray(item)) throw new Invalid();
  const length = item.length;
  if (length < 1) throw new Invalid();
  return { item, tag: item[0], length };
}

/** Read each declaration once, check it, then sort by name and refuse a repeated name. */
function declarations(b: Build, input: unknown, program = false): Declarations {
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
      type = (entry[2] as ProgramType).type;
      b.consumeNodes(typeNodes(type));
    } else {
      type = checkType(b, entry[2], 1);
    }
    if (kind === "relation" && !(type.k === SET && isRowType((type as { of: Ty }).of))) throw new Invalid();
    b.leave(entry);
    read.push({ name, kind, type });
  }
  read.sort((x, y) => compareText(x.name, y.name));
  for (let i = 1; i < read.length; i += 1) {
    if (compareText(read[i - 1]!.name, read[i]!.name) === 0) throw new Invalid();
  }
  return {
    names: read.map((d) => d.name),
    kinds: read.map((d) => d.kind),
    types: read.map((d) => d.type),
  };
}

export abstract class SyntaxReader {
  readonly path = new Set<object>();
  readonly b: Build;
  /** In a program instruction, the resolvers of embedded literal pairs and type items and the
   * program's whole local namespace. */
  readonly context: ProgramState | undefined;
  constructor(b: Build, context: ProgramState | undefined) {
    this.b = b;
    this.context = context;
  }

  /** A supplied count of operands, each at least one step, checked before any is read. */
  requireOccurrences(count: number): void {
    if (count > this.b.budget.steps) this.b.budget.step(count);
  }

  /** Begins one occurrence: level, shape, no cycle, room, tag. The caller checks the arity first and ends with path.delete. */
  enter(syntax: unknown, level: number): { readonly form: readonly unknown[]; readonly tag: unknown; readonly length: number } {
    this.b.budget.checkDepth(level, "expression");
    if (!Array.isArray(syntax)) throw new Invalid();
    if (this.path.has(syntax)) throw new Invalid();
    this.b.budget.step(1);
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
    return checkType(this.b, input, 1);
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

/** State of one check: the names bound by the enclosing Some arms, outermost first. */
export class Compile extends SyntaxReader {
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
  constructor(b: Build, row: Ty | undefined, decls: Declarations, context?: ProgramState) {
    super(b, context);
    this.row = row;
    this.decls = decls;
  }

  /** Outer binders stay reserved but unreadable inside correction-form arguments (spec/alg2/11-program-bytes.md §4). */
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
  return { op, ty, kids: kids, at, p, size };
}

function constructed(ty: Ty, kids: readonly Node[], budget: Budget, op = X_RECORD, at = 0): Node {
  const size = typeNodes(ty);
  budget.checkValueNodes(size, "inferred type");
  budget.checkDepth(typeLevels(ty), "inferred type");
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
 * innermost first. At most depth - 1 binders are active. */
function findBinder(c: Compile, name: string): number {
  for (let i = c.binders.length - 1; i >= 0; i -= 1) {
    if (compareText(name, c.binders[i]!) === 0) return i;
  }
  return -1;
}

/** Whether an option binder outside the current rule predicate has this name. One name
 * comparison per reserved binder scanned. Outside a predicate there are none. */
function isReserved(c: Compile, name: string): boolean {
  for (let i = c.reserved.length - 1; i >= 0; i -= 1) {
    if (compareText(name, c.reserved[i]!) === 0) return true;
  }
  return false;
}

/** The four endpoint fields of 11 §4 in Text order, with weights 1, 2, 4 and 8. */
export const ENDPOINTS: readonly string[] = Object.freeze(["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"]);

const CHECKED_TYPE = Symbol("checked type");

export interface CheckedTypeInput {
  readonly [CHECKED_TYPE]: Ty;
}

export function checkedTypeInput(ty: Ty): CheckedTypeInput {
  return { [CHECKED_TYPE]: ty };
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
      if (c.row === undefined) throw new Invalid("row expression is not allowed without a current row");
      result = node(X_ROW, c.row, []);
      break;
    }
    case "param": {
      arity(2);
      const name: unknown = form[1];
      if (typeof name !== "string") throw new Invalid();
      const at = findName(c.decls.names, name);
      if (at < 0) {
        if (c.context?.kindOf?.(name) === "relation parameter") {
          throw new Invalid(`parameter ${safeName(name)} is a relation parameter and must be used as a relation operand`);
        }
        throw new Invalid(`unknown value parameter ${safeName(name)}`);
      }
      if (c.decls.kinds[at] !== "value") throw new Invalid(`parameter ${safeName(name)} is a relation parameter and must be used as a relation operand`);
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
          if (compareText(names.at(-1)!, name) >= 0) throw new Invalid();
        }
        names.push(name);
        return compile(c, pair[1], level + 1);
      });
      const ty: Ty = kids.length === 0
        ? emptyRecord()
        : { k: RECORD, names: names, types: kids.map((k) => k.ty) };
      result = constructed(ty, kids, c.b.budget);
      break;
    }
    case "tuple": {
      arity(2);
      const kids = c.items(form[1], (item) => compile(c, item, level + 1));
      if (kids.length === 0) throw new Invalid();
      result = constructed({ k: TUPLE, types: kids.map((k) => k.ty) }, kids, c.b.budget);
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
      if (!typeEqual(left.ty, right.ty, c.b.budget)) throw new Invalid(`${tag} operands have different types: ${fmtTy(left.ty)} and ${fmtTy(right.ty)}`);
      result = node(X_COMPARE, BOOL, [left, right], COMPARISONS.indexOf(tag));
      break;
    }
    case "prefix": {
      arity(3);
      const [left, right] = [operand(1), operand(2)];
      if (left.ty.k !== TEXT.k || right.ty.k !== TEXT.k) throw new Invalid(`prefix expects Text operands, got ${fmtTy(left.ty)} and ${fmtTy(right.ty)}`);
      result = node(X_PREFIX, BOOL, [left, right]);
      break;
    }
    case "occurrence": {
      arity(3);
      const [left, right] = [operand(1), operand(2)];
      if (left.ty.k !== REF.k || right.ty.k !== NUMBER.k) throw new Invalid(`occurrence expects (Ref, Number), got (${fmtTy(left.ty)}, ${fmtTy(right.ty)})`);
      result = constructed(optionOf(OCCURRENCE), [left, right], c.b.budget, X_OCCURRENCE);
      break;
    }
    case "member": {
      arity(3);
      const [left, right] = [operand(1), operand(2)];
      if (right.ty.k !== SET || !typeEqual(left.ty, (right.ty as { of: Ty }).of, c.b.budget)) throw new Invalid(`member expects element matching Set type, got ${fmtTy(left.ty)} in ${fmtTy(right.ty)}`);
      result = node(X_MEMBER, BOOL, [left, right]);
      break;
    }
    case "not": {
      arity(2);
      const of = operand(1);
      if (of.ty.k !== BOOL.k) throw new Invalid(`not expects Bool, got ${fmtTy(of.ty)}`);
      result = node(X_NOT, BOOL, [of]);
      break;
    }
    case "and":
    case "or": {
      arity(3);
      const [left, right] = [operand(1), operand(2)];
      if (left.ty.k !== BOOL.k || right.ty.k !== BOOL.k) throw new Invalid(`${tag} expects Bool operands, got ${fmtTy(left.ty)} and ${fmtTy(right.ty)}`);
      result = node(tag === "and" ? X_AND : X_OR, BOOL, [left, right]);
      break;
    }
    case "if": {
      arity(4);
      const [condition, then, otherwise] = [operand(1), operand(2), operand(3)];
      if (condition.ty.k !== BOOL.k) throw new Invalid(`if condition must be Bool, got ${fmtTy(condition.ty)}`);
      if (!typeEqual(then.ty, otherwise.ty, c.b.budget)) throw new Invalid(`if branches have different types: ${fmtTy(then.ty)} and ${fmtTy(otherwise.ty)}`);
      result = node(X_IF, then.ty, [condition, then, otherwise]);
      break;
    }
    case "inject": {
      arity(3);
      const v = variantCode(form[1]);
      const payload = operand(2);
      if (payload.ty.k !== v) throw new Invalid(`inject ${KINDS[v]} expects ${KINDS[v]}, got ${fmtTy(payload.ty)}`);
      result = constructed(SCALARS[TARGET]!, [payload], c.b.budget, X_INJECT, v);
      break;
    }
    case "is":
    case "extract": {
      arity(3);
      const v = variantCode(form[1]);
      const of = operand(2);
      if (of.ty.k !== TARGET) throw new Invalid(`${tag} expects Target, got ${fmtTy(of.ty)}`);
      result = tag === "is" ? node(X_IS, BOOL, [of], v) : constructed(optionOf(SCALARS[v]!), [of], c.b.budget, X_EXTRACT, v);
      break;
    }
    case "none": {
      arity(2);
      result = constructed(optionOf(suppliedType(c, form[1])), [], c.b.budget, X_NONE);
      break;
    }
    case "some": {
      arity(2);
      const of = operand(1);
      result = constructed(optionOf(of.ty), [of], c.b.budget, X_SOME);
      break;
    }
    case "list":
    case "set": {
      arity(3);
      // Each item is compared with T as soon as it is checked, so the first fault wins.
      const of = suppliedType(c, form[1]);
      const kids = c.items(form[2], (x) => {
        const item = compile(c, x, level + 1);
        if (!typeEqual(item.ty, of, c.b.budget)) throw new Invalid(`${tag} element has type ${fmtTy(item.ty)}, expected ${fmtTy(of)}`);
        return item;
      });
      // The inferred collection type, its wrapper included, even with no items.
      const list = tag === "list";
      result = constructed({ k: list ? LIST : SET, of }, kids, c.b.budget, list ? X_LIST : X_SET);
      break;
    }
    case "case": {
      arity(5);
      const option = operand(1);
      if (option.ty.k !== OPTION) throw new Invalid(`case expects Option, got ${fmtTy(option.ty)}`);
      const absent = operand(2);
      const name = localName(c, form[3]);
      // A binder never shadows a parameter, slot, import, instruction, active binder or enclosing rule binder (11 §2).
      if (findBinder(c, name) >= 0 || isReserved(c, name)) throw new Invalid(`local name ${safeName(name)} collides with enclosing local binder ${safeName(name)}`);
      if (c.context !== undefined && findName(c.context.names, name) >= 0) {
        const kind = c.context.kindOf?.(name);
        throw new Invalid(`local name ${safeName(name)} collides with ${kind === "relation parameter" ? "parameter" : kind ?? "declaration"} ${safeName(name)} in scope`);
      }
      if (findName(c.decls.names, name) >= 0 || (c.decls.relations !== undefined && findName(c.decls.relations.names, name) >= 0)) {
        throw new Invalid(`local name ${safeName(name)} collides with parameter ${safeName(name)} in scope`);
      }
      c.binders.push(name);
      c.binderTypes.push((option.ty as { of: Ty }).of);
      const present = operand(4);
      c.binders.pop();
      c.binderTypes.pop();
      if (!typeEqual(absent.ty, present.ty, c.b.budget)) throw new Invalid(`case branches have different types: ${fmtTy(absent.ty)} and ${fmtTy(present.ty)}`);
      result = node(X_CASE, absent.ty, [option, absent, present]);
      break;
    }
    case "local": {
      arity(2);
      const name = localName(c, form[1]);
      const at = findBinder(c, name);
      if (at < 0) throw new Invalid(`unknown local ${safeName(name)}`);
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
      if (left.ty.k !== NUMBER.k || right.ty.k !== NUMBER.k) throw new Invalid(`${tag} expects Number operands, got ${fmtTy(left.ty)} and ${fmtTy(right.ty)}`);
      // The Option result is a constructed value, counted as `some` and `extract` count theirs.
      if (tag === "div") {
        result = constructed(optionOf(NUMBER), [left, right], c.b.budget, X_DIV);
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
        relation = relationOperand(c.b, c.decls, form[1]);
        gRow = (c.decls.types[relation] as { of: Ty }).of;
      }
      const outer = c.beginArguments();
      const left = c.argument(correlate ? c.env : c.pair, form[2], level + 1);
      const right = c.argument(gRow, form[3], level + 1);
      // The two keys have exactly the same type, under the rule's shared visit allowance.
      if (!typeEqual(left.ty, right.ty, c.b.budget)) throw new Invalid(`${tag} keys have different types: ${fmtTy(left.ty)} and ${fmtTy(right.ty)}`);
      const env = correlate ? recordTy(["g", "p", "pair"], [gRow, POINTER_TY, c.pair!]) : recordTy(["g", "pair"], [gRow, c.pair!]);
      const predicate = c.argument(env, form[4], level + 1);
      c.endArguments(outer);
      result = siteNode(c, { kind: correlate ? CORRELATE_SITE : EXISTS_SITE, predicate, relation, left, right });
      break;
    }
    default:
      // Instruction tags and anything else are not row expressions.
      throw new Invalid(`unknown expression tag ${showAtom(tag)}`);
  }
  c.path.delete(form);
  return result;
}

/** The part of a record, tuple, External, Occurrence or Bytes that a selector names. No other type has parts. */
function selected(c: Compile, of: Node, selector: unknown): Node {
  const ty = of.ty;
  if (ty.k === TUPLE && isPosition(selector)) {
    const types = (ty as { types: readonly Ty[] }).types;
    if (selector >= types.length) throw new Invalid(`tuple position ${selector} out of range (length ${types.length})`);
    return node(X_FIELD, types[selector]!, [of], selector);
  }
  if (typeof selector !== "string") throw new Invalid(`selector ${showAtom(selector)} is not valid for type ${fmtTy(ty)}`);
  if (ty.k === RECORD) {
    const r = ty as Extract<Ty, { k: typeof RECORD }>;
    const at = findName(r.names, selector);
    if (at < 0) throw new Invalid(`unknown field ${safeName(selector)} on record {${r.names.slice(0, 16).map((n) => safeText(n)).join(", ")}${r.names.length > 16 ? ", …" : ""}}`);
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
    return selector === "media" ? node(X_MEDIA, TEXT, [of]) : constructed(OCTETS_TY, [of], c.b.budget, X_OCTETS);
  }
  throw new Invalid(`unknown field ${safeName(selector)} on type ${fmtTy(ty)}`);
}

/** One correction form, whose predicate must be Bool, as the next site of the current test. */
function siteNode(c: Compile, site: Site): Node {
  if (site.predicate.ty.k !== BOOL.k) throw new Invalid(`rule predicate must be Bool, got ${fmtTy(site.predicate.ty)}`);
  const result = node(X_RULE_SITE, BOOL, [], c.sites!.length);
  c.sites!.push(site);
  c.kinds.push(site.kind);
  return result;
}

function suppliedType(c: Compile, supplied: unknown): Ty {
  if (typeof supplied === "object" && supplied !== null && CHECKED_TYPE in supplied) {
    return (supplied as CheckedTypeInput)[CHECKED_TYPE];
  }
  return c.type(supplied);
}

export function checkProgramExpression(
  syntax: unknown,
  parameters: readonly ProgramDeclaration[] | Declarations,
  context: ProgramContext,
  budget: Budget = new Budget(),
): CheckExpressionResult {
  return checkSyntax((b) => {
    const decls = declared(b, parameters, true);
    const root = compile(new Compile(b, undefined, decls, context), syntax, 1);
    return { ok: true, expression: { root, row: undefined, decls } };
  }, budget);
}

/** Whether a checked expression has exactly a checked program type, sharing both trees. */
export function expressionHasType(expression: CheckedExpression, type: ProgramType): boolean {
  return typeEqual(expression.root.ty, type.type);
}

/** The distinct value parameter names a checked expression reads, in Text order. */
export function expressionParameters(expression: CheckedExpression): string[] {
  return parametersRead(expression.decls, [expression.root]);
}

/** The distinct value parameter names the given trees read, in Text order. */
export function parametersRead(decls: Declarations, roots: readonly Node[]): string[] {
  const seen = new Set<number>();
  const stack: Node[] = [...roots];
  while (stack.length > 0) {
    const n = stack.pop()!;
    if (n.op === X_PARAM) seen.add(n.at);
    for (const k of n.kids) stack.push(k);
  }
  if (seen.size === 0) return [];
  const positions = [...seen].sort((a, b) => a - b);
  return positions.map((i) => decls.names[i]!);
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
export function relationOperand(b: Build, decls: Declarations, operand: unknown): number {
  const name = b.text(relationName(b, operand));
  if (name === "") throw new Invalid();
  if (decls.relations !== undefined) {
    const rel = findName(decls.relations.names, name);
    if (rel >= 0) return decls.names.length + rel;
    throw new Invalid();
  }
  const at = findName(decls.names, name);
  // A value parameter never supplies a relation operand, even when its type is Set(R).
  if (at < 0 || decls.kinds[at] !== "relation") throw new Invalid();
  return at;
}

/** One appearance of rule syntax as the resolution pass read it: a frozen private array in the
 * caller's shape. Literals keep their checked handles. A `none` holds its checked type. */
export type Snap = readonly unknown[];
